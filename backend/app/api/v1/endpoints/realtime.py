"""
BaaS — Real-Time WebSocket & Push Notification Endpoints
WebSocket endpoint: /api/v1/realtime/ws?token=<jwt_access_token>
Channels:
  - 'all'                           — Global system notifications
  - 'station:{id}'                  — Live availability and slot changes for a station
  - 'battery:{id_or_uid}'           — Live SOC, voltage, temperature, and charging updates
  - 'user:{user_id}'                — Personal reservation status and swap completion receipts
  - 'safety.alerts'                 — Safety alerts and thermal/electrical warnings
"""
import json
import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, HTTPException, status
from pydantic import BaseModel, Field

from app.core.security import decode_token
from app.core.websocket import manager
from app.core.database import SessionLocal
from app.api.v1.deps import get_current_user
from app.models.user import User, UserRole
from app.models.battery import Battery
from app.models.station import StationSlot, SlotStatus
from app.models.reservation import SwapHistory

router = APIRouter()
log = logging.getLogger("baas.realtime")


def _is_channel_authorized(channel: str, user_id: int, role: str) -> bool:
    """
    Validate whether a connected client has authorization to subscribe to a topic.
    - OPERATOR and ADMIN can subscribe to any topic.
    - CUSTOMER can subscribe to:
        - 'all', 'safety.alerts'
        - 'station:{id}' (public station availability)
        - 'user:{user_id}' (strictly their own private user channel)
        - 'battery:{id_or_uid}' (only if battery is in station rack inventory or associated with user's vehicle/swap)
    """
    if role in ("OPERATOR", "ADMIN"):
        return True

    ch = channel.strip()
    if ch in ("all", "safety.alerts") or ch.startswith("station:"):
        return True

    if ch.startswith("user:"):
        return ch == f"user:{user_id}"

    if ch.startswith("battery:"):
        identifier = ch.split(":", 1)[1].strip()
        db = SessionLocal()
        try:
            if identifier.isdigit():
                battery = db.get(Battery, int(identifier))
            else:
                battery = db.query(Battery).filter(Battery.battery_uid == identifier).first()

            if not battery:
                return False

            # Check if battery was swapped to this user
            swapped = (
                db.query(SwapHistory.id)
                .filter(
                    SwapHistory.customer_id == user_id,
                    (SwapHistory.battery_given_id == battery.id) | (SwapHistory.battery_returned_id == battery.id),
                )
                .first()
            )
            if swapped:
                return True

            # Check if battery is currently located in a station slot (AVAILABLE, CHARGING, RESERVED)
            slot = (
                db.query(StationSlot.id)
                .filter(
                    StationSlot.battery_id == battery.id,
                    StationSlot.status.in_([SlotStatus.AVAILABLE, SlotStatus.CHARGING, SlotStatus.RESERVED]),
                )
                .first()
            )
            return slot is not None
        finally:
            db.close()

    return False


class BroadcastRequest(BaseModel):
    event_type: str = Field(..., json_schema_extra={"example": "battery.telemetry.updated"})
    channel: str = Field("all", json_schema_extra={"example": "station:1"})
    data: dict[str, Any] = Field(default_factory=dict)


class WebSocketStatsOut(BaseModel):
    active_connections: int
    connected_users: int
    timestamp: datetime


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str | None = Query(None, description="JWT access token for authentication"),
):
    """
    Real-time WebSocket endpoint.
    Clients connect with a valid JWT token via query parameter ?token=<access_token>.
    Supports real-time subscriptions, heartbeats, and live event streaming.
    """
    # 1. Validate JWT Token
    if not token:
        # Check subprotocols or Authorization header fallback
        auth_header = websocket.headers.get("authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1]

    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Authentication token required")
        return

    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid token type")
            return
        user_id = int(payload.get("sub"))
        role = payload.get("role", "CUSTOMER")
    except Exception as e:
        log.warning(f"WebSocket auth failed: {e}")
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Invalid or expired token")
        return

    # 2. Register connection
    await manager.connect(websocket, user_id=user_id, role=role)

    # 3. Handle incoming client messages
    try:
        while True:
            text = await websocket.receive_text()
            try:
                msg = json.loads(text)
            except Exception:
                await websocket.send_text(json.dumps({"type": "error", "message": "Malformed JSON payload"}))
                continue

            action = msg.get("action")
            if action == "ping":
                await websocket.send_text(
                    json.dumps({
                        "type": "pong",
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    })
                )
            elif action == "subscribe":
                channels = msg.get("channels", [])
                if isinstance(channels, list):
                    # Enforce granular channel authorization for customers
                    allowed_channels = [
                        str(ch).strip() for ch in channels
                        if _is_channel_authorized(str(ch), user_id=user_id, role=role)
                    ]
                    await manager.subscribe(websocket, allowed_channels)
                else:
                    await websocket.send_text(json.dumps({"type": "error", "message": "'channels' must be a list"}))
            elif action == "unsubscribe":
                channels = msg.get("channels", [])
                if isinstance(channels, list):
                    await manager.unsubscribe(websocket, [str(c).strip() for c in channels])
            else:
                await websocket.send_text(
                    json.dumps({
                        "type": "error",
                        "message": f"Unknown action '{action}'. Supported actions: ping, subscribe, unsubscribe",
                    })
                )
    except WebSocketDisconnect:
        await manager.disconnect(websocket)
    except Exception as e:
        log.error(f"WebSocket unhandled error: {e}")
        await manager.disconnect(websocket)


@router.get("/stats", response_model=WebSocketStatsOut)
def get_websocket_stats(
    _: User = Depends(get_current_user),
):
    """View active WebSocket connection metrics."""
    return WebSocketStatsOut(
        active_connections=len(manager.active_connections),
        connected_users=len(manager.user_connections),
        timestamp=datetime.now(timezone.utc),
    )


@router.post("/broadcast", status_code=status.HTTP_200_OK)
async def broadcast_event(
    body: BroadcastRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Publish an event over WebSockets (strictly reserved for operators and administrators).
    """
    if current_user.role not in (UserRole.OPERATOR, UserRole.ADMIN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Only operators and administrators are permitted to broadcast events directly.",
        )

    delivered = await manager.broadcast(
        event_type=body.event_type,
        channel=body.channel,
        data=body.data,
    )
    return {
        "status": "published",
        "event_type": body.event_type,
        "channel": body.channel,
        "delivered_to": delivered,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

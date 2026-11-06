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
from app.api.v1.deps import get_current_user
from app.models.user import User, UserRole

router = APIRouter()
log = logging.getLogger("baas.realtime")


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
                    # Customer authorization check: customers cannot subscribe to other private user channels
                    allowed_channels = []
                    for ch in channels:
                        ch_str = str(ch).strip()
                        if ch_str.startswith("user:") and role == "CUSTOMER":
                            if ch_str != f"user:{user_id}":
                                continue  # Reject subscription to other users' private channels
                        allowed_channels.append(ch_str)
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
    Manually publish an event over WebSockets (available to operators, admins, or for simulated events).
    """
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

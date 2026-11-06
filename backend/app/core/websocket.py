"""
BaaS Backend — Real-Time WebSocket Manager
Handles client connections, channel subscriptions, authentication, and event broadcasting.
Zero external broker dependencies (pure asyncio, MCA-appropriate).
"""
import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Set

from fastapi import WebSocket, WebSocketDisconnect

log = logging.getLogger("baas.websocket")


class ConnectionManager:
    """
    Manages active WebSocket connections and topic/channel-based routing.
    Supported channels:
      - 'all': global platform broadcast
      - 'station:{station_id}': station availability and rack slot updates
      - 'battery:{battery_id_or_uid}': telemetry and health updates for a battery
      - 'user:{user_id}': private customer events (reservation updates, swap receipts)
      - 'safety.alerts': platform-wide safety alerts
    """

    def __init__(self):
        # Set of all active WebSockets
        self.active_connections: Set[WebSocket] = set()
        # Mapping: websocket -> set of subscribed channel names
        self.subscriptions: Dict[WebSocket, Set[str]] = {}
        # Mapping: user_id -> set of websockets belonging to that user
        self.user_connections: Dict[int, Set[WebSocket]] = {}
        # Mapping: websocket -> user metadata
        self.connection_meta: Dict[WebSocket, Dict[str, Any]] = {}
        # Lock for thread-safe modifications
        self._lock = asyncio.Lock()
        # Reference to the running asyncio loop for thread-safe external dispatch
        self.loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop):
        self.loop = loop

    async def connect(self, websocket: WebSocket, user_id: int, role: str) -> None:
        """Accept WebSocket connection, register default channels, and send welcome payload."""
        await websocket.accept()
        async with self._lock:
            self.active_connections.add(websocket)
            default_channels = {"all", f"user:{user_id}", "safety.alerts"}
            self.subscriptions[websocket] = default_channels
            if user_id not in self.user_connections:
                self.user_connections[user_id] = set()
            self.user_connections[user_id].add(websocket)
            self.connection_meta[websocket] = {
                "user_id": user_id,
                "role": role,
                "connected_at": datetime.now(timezone.utc),
            }

        welcome_msg = {
            "type": "connection.accepted",
            "user_id": user_id,
            "role": role,
            "channels": list(default_channels),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        await websocket.send_text(json.dumps(welcome_msg))
        log.info(f"WebSocket client connected: user_id={user_id}, role={role}. Total: {len(self.active_connections)}")

    async def disconnect(self, websocket: WebSocket) -> None:
        """Remove a disconnected WebSocket from all registries."""
        async with self._lock:
            if websocket in self.active_connections:
                self.active_connections.remove(websocket)
            self.subscriptions.pop(websocket, None)
            meta = self.connection_meta.pop(websocket, None)
            if meta:
                uid = meta.get("user_id")
                if uid and uid in self.user_connections:
                    self.user_connections[uid].discard(websocket)
                    if not self.user_connections[uid]:
                        del self.user_connections[uid]
        log.info(f"WebSocket client disconnected. Total active: {len(self.active_connections)}")

    async def subscribe(self, websocket: WebSocket, channels: list[str]) -> list[str]:
        """Subscribe an active connection to additional channels."""
        async with self._lock:
            if websocket not in self.subscriptions:
                self.subscriptions[websocket] = set()
            for ch in channels:
                clean_ch = str(ch).strip()
                if clean_ch:
                    self.subscriptions[websocket].add(clean_ch)
            current_channels = list(self.subscriptions[websocket])

        ack = {
            "type": "subscription.updated",
            "action": "subscribe",
            "channels": current_channels,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        await websocket.send_text(json.dumps(ack))
        return current_channels

    async def unsubscribe(self, websocket: WebSocket, channels: list[str]) -> list[str]:
        """Unsubscribe an active connection from specified channels."""
        async with self._lock:
            if websocket in self.subscriptions:
                for ch in channels:
                    self.subscriptions[websocket].discard(str(ch).strip())
            current_channels = list(self.subscriptions.get(websocket, set()))

        ack = {
            "type": "subscription.updated",
            "action": "unsubscribe",
            "channels": current_channels,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        await websocket.send_text(json.dumps(ack))
        return current_channels

    async def broadcast(self, event_type: str, data: dict[str, Any], channel: str = "all") -> int:
        """
        Broadcast a message to all connected clients subscribed to `channel`.
        Returns the count of clients the message was delivered to.
        """
        payload = {
            "type": event_type,
            "channel": channel,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        serialized = json.dumps(payload, default=str)

        # Snapshot active targets to avoid modifying dict during iteration
        async with self._lock:
            targets = []
            for ws in self.active_connections:
                sub_channels = self.subscriptions.get(ws, set())
                if channel == "all" or channel in sub_channels or "all" in sub_channels:
                    targets.append(ws)

        dead_sockets = []
        sent_count = 0
        for ws in targets:
            try:
                await ws.send_text(serialized)
                sent_count += 1
            except Exception:
                dead_sockets.append(ws)

        for ws in dead_sockets:
            await self.disconnect(ws)

        return sent_count

    async def send_to_user(self, user_id: int, event_type: str, data: dict[str, Any]) -> int:
        """Send an event directly to all active connections belonging to a specific user."""
        payload = {
            "type": event_type,
            "channel": f"user:{user_id}",
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        serialized = json.dumps(payload, default=str)

        async with self._lock:
            sockets = list(self.user_connections.get(user_id, set()))

        dead_sockets = []
        sent_count = 0
        for ws in sockets:
            try:
                await ws.send_text(serialized)
                sent_count += 1
            except Exception:
                dead_sockets.append(ws)

        for ws in dead_sockets:
            await self.disconnect(ws)

        return sent_count


# Global singleton ConnectionManager instance
manager = ConnectionManager()


def emit_event(event_type: str, data: dict[str, Any], channel: str = "all") -> None:
    """
    Thread-safe synchronous bridge for emitting WebSocket events from anywhere:
    FastAPI endpoints, background tasks, or the simulator loop.
    """
    try:
        loop = manager.loop or asyncio.get_event_loop()
        if loop.is_running():
            asyncio.run_coroutine_threadsafe(manager.broadcast(event_type, data, channel), loop)
        else:
            loop.run_until_complete(manager.broadcast(event_type, data, channel))
    except RuntimeError:
        # If no loop is active in this thread (e.g. standalone simulator process),
        # create a quick one-shot event loop to deliver to any local listeners or log
        try:
            asyncio.run(manager.broadcast(event_type, data, channel))
        except Exception as e:
            log.debug(f"emit_event fallback failed: {e}")

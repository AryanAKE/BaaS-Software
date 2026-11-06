"""
BaaS Backend — FastAPI Application Entry Point
"""
import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, Query
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.websocket import manager
from app.api.v1.router import api_router
from app.api.v1.endpoints.realtime import websocket_endpoint


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Register active event loop with ConnectionManager for thread-safe cross-module broadcasts
    try:
        manager.set_loop(asyncio.get_running_loop())
    except RuntimeError:
        pass
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    # CORS — allow Expo dev client and local web
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.get_allowed_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Include versioned API router
    app.include_router(api_router, prefix="/api/v1")

    # Root /ws alias for convenience
    @app.websocket("/ws")
    async def root_websocket(
        websocket: WebSocket,
        token: str | None = Query(None),
    ):
        await websocket_endpoint(websocket, token=token)

    @app.get("/health", tags=["System"])
    def health_check():
        return {"status": "ok", "version": settings.APP_VERSION, "service": settings.APP_NAME}

    return app


app = create_app()

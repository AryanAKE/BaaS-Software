"""
BaaS Backend — FastAPI Application Entry Point
"""
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request, WebSocket, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import settings
from app.core.database import Base, engine
from app.core.websocket import manager
from app.api.v1.router import api_router
from app.api.v1.endpoints.realtime import websocket_endpoint
import app.models  # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure any newly added ORM tables (e.g. service_requests) exist
    Base.metadata.create_all(bind=engine)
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

    # CORS — allow Expo dev client, mobile apps and web
    origins = settings.get_allowed_origins()
    if "*" in origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origin_regex=".*",
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    else:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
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

    operator_dir = Path(__file__).resolve().parent.parent.parent / "operator-dashboard"
    if operator_dir.exists():
        @app.get("/", include_in_schema=False)
        def root_redirect():
            return RedirectResponse(url="/operator/")

        @app.middleware("http")
        async def disable_operator_cache(request: Request, call_next):
            response = await call_next(request)
            if request.url.path.startswith("/operator"):
                response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
                response.headers["Pragma"] = "no-cache"
            return response

        app.mount("/operator", StaticFiles(directory=str(operator_dir), html=True), name="operator-dashboard")

    return app


app = create_app()
    
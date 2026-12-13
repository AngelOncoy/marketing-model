"""FastAPI endpoints and the same-origin web demo."""

import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from secrets import compare_digest
from threading import Event, Lock, Thread
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from marketing_model.schema import Pieza

from .image import IMAGE_MODEL, illustrate, load_images
from .live import Cancelled
from .model import BASE, RELEASE, CudaModel, PromptTooLong
from .service import ROOT, analyze, load_demo_inputs

logger = logging.getLogger("uvicorn.error")


class ReportRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    report: str = Field(min_length=1, max_length=8000)


class PieceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    piece: Pieza


def create_app(model_factory=CudaModel, image_factory=load_images):
    @asynccontextmanager
    async def lifespan(app):
        app.state.instruction, app.state.kit, app.state.examples = load_demo_inputs()
        app.state.palette = json.loads((ROOT / "brand/brand.json").read_text(encoding="utf-8"))["paleta"]
        app.state.model = model_factory()
        app.state.images = image_factory()
        app.state.token = os.getenv("DEMO_API_TOKEN", "")
        yield
        del app.state.model, app.state.images

    app = FastAPI(title="CorAll · Marketing v5", lifespan=lifespan)
    gpu = Lock()
    web = ROOT / "web"
    app.mount("/static", StaticFiles(directory=web), name="static")

    def authorize(authorization: str = Header(default="")):
        token = app.state.token
        if token and not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
            raise HTTPException(401, "Clave de acceso requerida.", headers={"WWW-Authenticate": "Bearer"})

    @app.exception_handler(RequestValidationError)
    async def invalid_body(_request, _error):
        return JSONResponse({"detail": "Envía un reporte de entre 1 y 8000 caracteres."}, status_code=422)

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(web / "index.html")

    @app.get("/api/health")
    def health():
        return {
            "status": "ready", "model": BASE, "adapter": RELEASE,
            "image_model": IMAGE_MODEL if app.state.images else None,
            "requires_token": bool(app.state.token), "brand_color": app.state.palette["rojo"], "palette": app.state.palette,
        }

    @app.get("/api/examples")
    def examples():
        return app.state.examples

    @app.post("/api/generate", dependencies=[Depends(authorize)])
    def generate(body: ReportRequest):
        if not gpu.acquire(blocking=False):
            raise HTTPException(429, "La GPU está ocupada. Intenta nuevamente.")
        try:
            result = analyze(app.state.model, app.state.instruction, app.state.kit, body.report)
        except PromptTooLong as error:
            raise HTTPException(422, str(error)) from error
        finally:
            gpu.release()
        return {"request_id": str(uuid4()), "model": BASE, "adapter": RELEASE, **result}

    @app.post("/api/generate/stream", dependencies=[Depends(authorize)])
    async def generate_stream(body: ReportRequest, request: Request):
        """Same analysis as /api/generate, as NDJSON events. Closing the connection stops the GPU."""
        if not gpu.acquire(blocking=False):
            raise HTTPException(429, "La GPU está ocupada. Intenta nuevamente.")
        loop, events, stopped = asyncio.get_running_loop(), asyncio.Queue(), Event()

        def emit(event):
            if stopped.is_set():
                raise Cancelled
            loop.call_soon_threadsafe(events.put_nowait, event)

        def work():
            last = {"type": "error", "detail": "No se pudo analizar el reporte. Intenta nuevamente."}
            try:
                result = analyze(app.state.model, app.state.instruction, app.state.kit, body.report, emit)
                image = None
                if app.state.images and result["result"] and result["result"]["propuesta"]:
                    image, trace = illustrate(app.state.images, result["result"]["propuesta"]["pieza"], emit)
                    result["traces"].append(trace)
                last = {"type": "result", "data": {
                    "request_id": str(uuid4()), "model": BASE, "adapter": RELEASE, "image": image, **result,
                }}
            except PromptTooLong as error:
                last = {"type": "error", "detail": str(error)}
            except Cancelled:
                last = None
            except Exception:
                logger.exception("Streaming generation failed")
            finally:
                gpu.release()
                loop.call_soon_threadsafe(events.put_nowait, last)
                loop.call_soon_threadsafe(events.put_nowait, None)

        async def stream():
            try:
                while True:
                    try:
                        event = await asyncio.wait_for(events.get(), timeout=0.5)
                    except asyncio.TimeoutError:
                        if await request.is_disconnected():
                            return
                        continue
                    if event is None:
                        return
                    yield json.dumps(event, ensure_ascii=False) + "\n"
            finally:
                stopped.set()

        Thread(target=work, daemon=True).start()
        return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store"})

    @app.post("/api/image", dependencies=[Depends(authorize)])
    def another_image(body: PieceRequest):
        """Draw a different picture for a proposal that is already on screen."""
        if not app.state.images:
            raise HTTPException(503, "El modelo de imágenes no está disponible.")
        if not gpu.acquire(blocking=False):
            raise HTTPException(429, "La GPU está ocupada. Intenta nuevamente.")
        try:
            image, _ = illustrate(app.state.images, body.piece.model_dump())
        finally:
            gpu.release()
        if not image:
            raise HTTPException(500, "No se pudo generar la imagen. Intenta nuevamente.")
        return image

    return app


app = create_app()

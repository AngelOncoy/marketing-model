"""FastAPI endpoints and the same-origin web demo."""

import json
import os
from contextlib import asynccontextmanager
from secrets import compare_digest
from threading import Lock
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from .model import BASE, RELEASE, CudaModel, PromptTooLong
from .service import ROOT, analyze, load_demo_inputs


class ReportRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    report: str = Field(min_length=1, max_length=8000)


def create_app(model_factory=CudaModel):
    @asynccontextmanager
    async def lifespan(app):
        app.state.instruction, app.state.kit, app.state.examples = load_demo_inputs()
        app.state.brand_color = json.loads((ROOT / "brand/brand.json").read_text(encoding="utf-8"))["paleta"]["rojo"]
        app.state.model = model_factory()
        app.state.token = os.getenv("DEMO_API_TOKEN", "")
        yield
        del app.state.model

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
            "requires_token": bool(app.state.token), "brand_color": app.state.brand_color,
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

    return app


app = create_app()

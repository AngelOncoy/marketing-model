"""Background picture for the graphic piece, from the prompt the language model wrote (optional step)."""

import base64
import io
import logging
import os
import re
from importlib.util import find_spec
from secrets import randbelow
from time import perf_counter

from .live import Cancelled

IMAGE_MODEL = "stabilityai/sd-turbo"
REVISION = "b261bac6fd2cf515557d5d0707481eafa0485ec2"
# The composer draws palette, texts and layout; this model only needs the scene (CLIP reads 77 tokens).
LAYOUT = re.compile(r"^(no text|brand palette|clean, professional|.*\bbackground (with|fading)|photographic background)", re.I)

logger = logging.getLogger("uvicorn.error")


def scene(prompt):
    """Keep what must be drawn and drop layout, palette and «no text» instructions."""
    prompt = re.sub(r"^use the attached.*?build around it:\s*", "", prompt, flags=re.I)
    parts = [part for part in re.split(r"(?<=\.)\s+", prompt) if not LAYOUT.match(part)]
    return re.sub(r"\s*#[0-9A-Fa-f]{6}", "", " ".join(parts) or prompt)


def size(piece):
    """Shape of the area the picture fills in web/piece.js."""
    full = piece["estilo"]["fondo"].startswith("foto")
    if piece["ratio"] == "4:5":
        return (512, 640) if full else (640, 448)
    if piece["ratio"] == "1:1":
        return (512, 512) if full else (448, 640)
    return (704, 384) if full else (512, 512)


class TurboImages:
    """SD-Turbo waits in RAM and visits the GPU only to draw, so it fits next to the language model."""

    def __init__(self):
        import torch
        from diffusers import AutoPipelineForText2Image

        self.torch = torch
        self.pipe = AutoPipelineForText2Image.from_pretrained(
            IMAGE_MODEL, revision=REVISION, torch_dtype=torch.float16, variant="fp16",
        )
        self.pipe.set_progress_bar_config(disable=True)

    def draw(self, prompt, width, height, seed):
        torch = self.torch
        torch.cuda.empty_cache()
        try:
            self.pipe.to("cuda")
            image = self.pipe(
                prompt, width=width, height=height, num_inference_steps=4, guidance_scale=0.0,
                generator=torch.Generator("cuda").manual_seed(seed),
            ).images[0]
        finally:
            self.pipe.to("cpu")
            torch.cuda.empty_cache()
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=92)
        return buffer.getvalue()


def load_images():
    """None when the optional step is off or not installed: the demo then works with text only."""
    if os.getenv("DEMO_IMAGES", "1") == "0" or not find_spec("diffusers"):
        return None
    try:
        return TurboImages()
    except Exception:
        logger.exception("Image model unavailable; continuing without it")
        return None


def illustrate(images, piece, emit=None):
    """Return ({"src", "model", "seed"} or None, trace). A failure never loses the written proposal."""
    start, image = perf_counter(), None
    if emit:
        emit({"type": "image_start"})
    try:
        seed = randbelow(2**31)
        data = images.draw(scene(piece["prompt_imagen"]), *size(piece), seed)
        image = {"src": "data:image/jpeg;base64," + base64.b64encode(data).decode(), "model": IMAGE_MODEL, "seed": seed}
    except Cancelled:
        raise
    except Exception:
        logger.exception("Image generation failed")
    trace = {"stage": "imagen", "ms": round((perf_counter() - start) * 1000), "image_ok": image is not None}
    if emit:
        emit({"type": "trace", **trace})
    return image, trace

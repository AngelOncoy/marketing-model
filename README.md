# marketing-model

Proyecto integrador del curso ISIA-119 Modelos Generativos de IA (UPAO, 2026-II), sobre un caso
real de **CorAll** (software y tecnología, Trujillo).

El sistema recibe los reportes diarios de los desarrolladores y decide si hay algo publicable. Si
lo hay, genera una propuesta de marketing para LinkedIn, Facebook, Instagram y TikTok: copy,
hashtags, guion de video y brief de diseño, además de la infografía final. Marketing decide si la
usa (humano en el bucle).

Arquitectura híbrida:
- un LLM ajustado con QLoRA genera la propuesta en JSON;
- un modelo de difusión genera solo el visual (la demo usa SD-Turbo; el plan original proponía FLUX.1-schnell);
- un compositor coloca los textos exactos y los colores de marca (el logo oficial está pendiente).

## Estado

- Dataset sintético v0.3 listo: 500 filas limpias y validadas, equilibradas por área, con splits train/val/test fijos.
- Lo que falta y cómo continuar está en **[docs/siguientes-pasos.md](docs/siguientes-pasos.md)**.

## Inicio rápido

```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
PYTHONPATH=src .venv/Scripts/python.exe -m marketing_model.generate.build_synthetic --n 500 --seed 42
PYTHONPATH=src .venv/Scripts/python.exe -m marketing_model.generate.check_dataset data/synthetic/synthetic_v0.3.raw.jsonl
```

## Demo

Necesita una GPU NVIDIA con unos 7 GB de VRAM libres (probada en una RTX 4070 de 12 GB) e internet al
arrancar, para descargar el adaptador v5 de la Release.

```bash
.venv/Scripts/python.exe -m pip install -r requirements-api.txt
.venv/Scripts/python.exe -m pip install -r requirements-image.txt  # opcional: imagen con SD-Turbo
.venv/Scripts/python.exe -m uvicorn --app-dir src marketing_model.api.main:app --host 127.0.0.1 --port 8000
```

Después, abrir http://127.0.0.1:8000. Una propuesta tarda unos 2 o 3 minutos en la RTX 4070; un descarte, menos de 1.

- Las trazas se ven en tiempo real. El texto para redes solo aparece después de pasar los validadores.
- `DEMO_IMAGES=0` desactiva la generación de imágenes; sin `diffusers`, la demo funciona solo con texto.
- Usar solo reportes sintéticos o anonimizados. El modelo puede añadir detalles que no están en el
  reporte, así que toda propuesta necesita revisión humana.
- El uso comercial de SD-Turbo depende de la [licencia de Stability AI](https://stability.ai/license).

## Documentos

| Documento | Contenido |
|---|---|
| [docs/siguientes-pasos.md](docs/siguientes-pasos.md) | Estado, tareas pendientes y reglas del equipo |
| [docs/plan.md](docs/plan.md) | Arquitectura, stack, fases y métricas |
| [docs/estudio-marketing.md](docs/estudio-marketing.md) | Estudio de marketing y línea base (Propuestas IA) |
| [docs/ficha-dataset.md](docs/ficha-dataset.md) | Ficha del dataset: método, distribución, sesgo y limitaciones |
| [CLAUDE.md](CLAUDE.md) | Reglas del curso y decisiones tomadas |

## Estructura

```
brand/brand.json                 kit de marca (colores, tipografías, eslóganes)
data/synthetic/                  dataset sintético y su ficha
src/marketing_model/schema.py    esquema de la propuesta (Pydantic)
src/marketing_model/validators.py validadores usados como filtro y como métricas
src/marketing_model/generate/    generador del dataset y banco de tareas
src/marketing_model/api/         API de la demo: inferencia, trazas en vivo e imagen
web/                             interfaz de la demo y compositor de la pieza
```

## Equipo (Grupo 6)

Oncoy Patricio, Angel · Alcántara Lopez, Alain · Ulco Lazo, Fabricio · Cisneros Bartra, Adrián

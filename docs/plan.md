# Plan del proyecto: arquitectura, stack y fases

Estado: **aprobado** el enfoque híbrido (14/11/2026). Sustentación: martes 8/12/2026.
Contexto de negocio y marca: `docs/estudio-marketing.md`.

## 1. Justificación de negocio

CorAll ya genera propuestas con prompting a modelos externos ("Propuestas IA" en corall-app). Un
modelo propio especializado aporta:
- **Costo**: sin saldo ni cuotas por minuto de APIs comerciales; el modelo corre en hardware propio.
- **Privacidad**: los reportes no se envían a proveedores de LLM de terceros (Ley 29733).
- **Marca integrada**: el modelo aprende el formato, el tono y las reglas de marca sin un prompt enorme,
  y el compositor garantiza logo, colores y tipografías oficiales.

## 2. Arquitectura (híbrida: autorregresiva + difusión)

```
Reporte diario (.md)
  │ 1. Anonimizador (reglas): clientes, personas, rutas, issues/PR, teléfonos, correos
  ▼
LLM ajustado con QLoRA ──► JSON: decisión + ideas evaluadas + copy por red + hashtags + brief
  │ 2. Validadores: esquema, cifras, fugas, exageraciones, hashtags
  ▼
Brief de diseño
  ├─► 3a. Difusión (FLUX.1-schnell): solo el visual, sin texto ni logos
  └─► 3b. Compositor de marca (HTML/CSS → PNG): layout, textos exactos, logo real, fuentes, colores
  ▼
Infografía PNG / carrusel (PNG + PDF) + copy por red ──► revisión humana (aprobar / editar / rechazar)
```

El copy se entrega en 3 variantes (muestreo en inferencia) para que Marketing elija.

Por qué híbrida:
- El manual de marca prohíbe alterar el logo; los modelos de difusión deforman logos y escriben mal en
  español. La difusión genera el visual y el compositor coloca texto y logo exactos.
- Variedad: el LLM elige familia de layout, footer, posición del logo, fondo y composición. Con ~6
  familias y sus variantes hay cientos de combinaciones, no una plantilla fija.
- Dos familias justificadas por requisitos distintos: texto estructurado (autorregresiva) e imagen
  (difusión).

Fuera de alcance: motion graphics y video renderizado (TikTok recibe guion y prompt).
Opcional si sobra tiempo: LoRA de estilo CorAll sobre el modelo de difusión.

**Kit de marca como dato (decidido).** La marca vive en `brand/brand.json` (paleta, fuentes, logos,
eslóganes, tono, temas prohibidos, plataformas). El compositor lo lee mediante variables y cada
ejemplo del dataset incluye una versión corta del kit en la entrada. Para CorAll el resultado es el
mismo; el formato queda listo para otras marcas sin rehacer el dataset. Se entrena una sola variante
(no se comparan dos). Con un único kit, el modelo no aprende a seguir marcas distintas: eso es
trabajo futuro (sección 8).

## 3. Entrenamiento y demo (sin despliegue)

Según el ingeniero de CorAll, **el despliegue no es requisito**: basta una demo en vivo. Esto quita
la restricción de modelos que imponía Cloudflare y abre la lista de candidatos de la matriz A–E.

- **Entrenamiento local** en una RTX 4070 (12 GB), recomendado por el ingeniero. El curso exige que
  el modelo sea **viable en Colab T4**: QLoRA de 7B usó ~6,3 GiB de VRAM en bf16, así que cabe en
  una T4 cambiando bf16 por fp16 (la T4 no admite bf16). Se documenta y, si hay tiempo, se hace una
  corrida corta en Colab como prueba.
- **Demo local**: inferencia con `transformers` + `peft` (adaptador sin fusionar, ~7 tok/s en la
  4070) o fusionado en bf16 para ir más rápido. Plan de contingencia: propuestas ya generadas y video.
- **Imagen local**: FLUX.1-schnell completo probablemente no entra en 12 GB; hay que cuantizarlo o
  elegir un modelo de difusión más ligero. Se decide en la matriz A–E de difusión.
- **Compositor HTML → PNG**: corre en Python con Playwright.

**Trabajo futuro: Cloudflare Workers AI** (revisado el 14/11/2026). Permite subir adaptadores LoRA
propios, en beta, solo sobre Mistral-7B-Instruct-v0.2, Gemma 2B/7B-it y Llama-2-7B-chat, con rank
limitado y archivo < 300 MB. Ofrece FLUX.1-schnell para imagen. corall-app ya usa Cloudflare como
proveedor de IA, así que integrarlo sería añadir el parámetro `lora` a la llamada existente.

## 4. Stack

| Parte | Herramientas |
|---|---|
| Lenguaje | Python 3.11 |
| LLM candidatos | Mistral-7B-Instruct-v0.2 (ya entrenado, QLoRA v3) y un segundo candidato a definir en la matriz A–E (p. ej. Qwen3, Gemma 3 o Llama 3.x) |
| Ajuste fino | `transformers`, `peft` (QLoRA), `trl` (SFT), `bitsandbytes`; local en RTX 4070, viable en Colab T4 |
| Difusión | Local con `diffusers`; FLUX.1-schnell cuantizado u otro modelo más ligero (a definir) |
| Compositor | Plantillas HTML/CSS + Playwright → PNG / PDF |
| Esquema y validación | Pydantic; validadores del ERP portados a Python |
| Demo | Gradio; video de respaldo |
| Reproducibilidad | `requirements.txt`, semillas, revisión exacta de cada modelo; MLflow o W&B opcional |

## 5. Estructura del repositorio

```
marketing-model/
  CLAUDE.md  README.md  requirements.txt  .env.example
  docs/        estudio-marketing.md, plan.md, matriz-modelos.md, eice.md, informe/
  brand/       logos y fuentes (ver nota de licencias)
  data/
    real/      reportes reales anonimizados (test)     [privado hasta anonimizar]
    synthetic/ reports/*.md, targets.jsonl
    dataset/   train.jsonl, val.jsonl, test.jsonl
    manifest.csv
  src/marketing_model/
    schema.py  anonymize.py  validators.py
    generate/  (herramientas del dataset)
    compose/   templates/ (familias de layout), render.py
    image/     (difusión local)
    inference/ (modelo base + LoRA en local)
  notebooks/   train_qlora.ipynb, eval.ipynb
  app/         gradio_app.py
  tests/
```

Nota de licencias: la fuente Artegra Soft Condensed y Zapf Calligraphic son comerciales y los logos
son de CorAll. Si el repositorio es público, no subirlos: documentar cómo obtenerlos y cargarlos
desde una carpeta ignorada por git. Pedir autorización a CorAll para publicar el logo en ejemplos.

## 6. Fases

Las fases se gestionan por orden y entregable, sin fechas por fase.

| Fase | Entregable |
|---|---|
| 0. Bases | Repo con estructura, `requirements.txt`, esquema JSON, taxonomía (área × pilar × tipo de proyecto), matriz A–E (LLM y difusión) |
| 1. Dataset | ~21 reportes reales anonimizados con propuestas de referencia (test); 500 sintéticos por lotes de ~25, validados, sin duplicados, balanceados por área; splits sin fugas (variantes de un reporte en el mismo split); ficha del dataset con filas eliminadas por motivo; métrica de sesgo "antes" |
| 2. Compositor e imagen | 6 familias de layout, difusión local, carruseles |
| 3. Entrenamiento | QLoRA local (RTX 4070), viable en Colab T4; evaluación de líneas base (modelo sin ajustar y Propuestas IA actual) |
| 4. Evaluación y ética | Métricas, sesgo "después", Matriz EICE, análisis de fallos |
| 5. Cierre | Demo Gradio, informe IEEE, diapositivas, video de contingencia, ensayo con el equipo |

Las fases 1 y 2 pueden avanzar en paralelo si otro integrante toma el compositor.

## 7. Métricas

- Validez del JSON y campos completos (%).
- Fuga confidencial sobre el test (objetivo 0).
- Exactitud de la decisión publicar / descartar.
- Validadores: cifras verificadas, exageraciones, hashtags por red.
- Calidad del copy: rúbrica 1-5 con evaluación humana ciega frente a las líneas base.
- Tasa de contenido que necesita corrección: % de propuestas que la revisión humana edita o rechaza.
- Diversidad de diseño: variedad de combinaciones de layout entre propuestas.
- Sesgo (D1): paridad de selección entre áreas (software, hardware, IA, innovación) y entre proyectos
  internos y de clientes, antes y después de balancear.
- Latencia por propuesta en local.

## 8. Trabajo futuro

- **Multiempresa**: entrenar con varios kits de marca para que el modelo siga el kit que recibe;
  onboarding para subir logos, fuentes y paleta (con chequeo de contraste); extracción automática del
  kit desde el manual de marca y ejemplos de estilo desde posts anteriores (few-shot / RAG); LoRA por
  cliente como opción para empresas con mucho historial.
- Entradas genéricas además de reportes: PDF, Markdown y prompt libre.
- LoRA de estilo visual por marca sobre el modelo de difusión.
- Motion graphics y video renderizado.
- Despliegue en Cloudflare Workers AI (ver sección 3) e integración en corall-app.

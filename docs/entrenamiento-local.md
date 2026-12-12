# Entrenamiento local en RTX 4070: configuración, adaptación y problemas

Cómo se entrena la QLoRA de Mistral-7B en un PC con Windows y una RTX 4070 de 12 GB, qué se cambió respecto al notebook de Colab y qué problemas aparecieron. Los resultados están en [reporte-v5-local.md](reporte-v5-local.md).

## 1. Equipo y entorno
| Componente | Valor |
|---|---|
| GPU | NVIDIA GeForce RTX 4070, 12 GB (arquitectura Ada, tensor cores de 4.ª generación) |
| Sistema | Windows 11, controlador de pantalla WDDM |
| Python | 3.11.9, entorno virtual creado con `uv` |
| PyTorch | 2.7.1 + CUDA 12.8 (incluye cuDNN y cuBLAS; no hay que instalar el CUDA Toolkit) |
| Hugging Face | transformers 4.53.3 · peft 0.16.0 · accelerate 1.9.0 |
| Cuantización | bitsandbytes 0.49.0 |
| Ejecución | papermill, con el kernel de Jupyter `genai-rtx4070` |
| Modelo base | `mistralai/Mistral-7B-Instruct-v0.2`, revisión `f34bdf28eac2f42ef39caa783a0790ca99ba9bc8` |

Versiones fijadas en `requirements-rtx4070.txt`. No se usó `torch.compile`, porque no tiene soporte oficial en Windows para este caso.

### Instalación
```powershell
uv venv .venv --python 3.11
```
```powershell
uv pip install --python .venv/Scripts/python.exe --index-strategy unsafe-best-match --extra-index-url https://download.pytorch.org/whl/cu128 -r requirements-rtx4070.txt
```
```powershell
.venv\Scripts\python.exe -m ipykernel install --user --name genai-rtx4070 --display-name "Python 3.11 (.venv RTX4070)"
```
`uv` descarga en paralelo y reutiliza su caché, así que recrear el entorno es mucho más rápido que con `pip`.

El modelo base (unos 14,5 GB) se descarga una sola vez y después se trabaja sin conexión con `HF_HUB_OFFLINE=1`:
```powershell
$env:HF_HOME="E:\hf-cache"; $env:HF_HUB_DISABLE_XET="1"; .venv\Scripts\python.exe -c "from huggingface_hub import snapshot_download as d; d('mistralai/Mistral-7B-Instruct-v0.2', revision='f34bdf28eac2f42ef39caa783a0790ca99ba9bc8', allow_patterns=['*.json','*.safetensors','tokenizer*','*.model','*.jinja'])"
```

### Ejecución
El notebook busca un clon de este repositorio en `external/marketing-model`, dentro de la carpeta desde la que se lanza, y la corrida de la v4 en `runs/` para poder compararla.
```powershell
$env:HF_HOME="E:\hf-cache"; $env:HF_HUB_OFFLINE="1"; .venv\Scripts\python.exe -m papermill Marketing_Model_QLoRA_v5_RTX4070.ipynb Marketing_Model_QLoRA_v5_RTX4070.ipynb -k genai-rtx4070 --log-output
```
Con papermill, las salidas quedan guardadas en las celdas y hay un log completo para seguir la corrida.

**Qué ajustar en otro equipo:** `HF_HOME` (primera celda de código) y `V4_RUN` (celda de configuración). Sin el adaptador de la v4, quitar `('v4', …)` de la celda del test.

## 2. Cómo cabe un modelo de 7 000 millones de parámetros en 12 GB
| Técnica | Qué aporta |
|---|---|
| Cuantización NF4 de 4 bits con doble cuantización | el modelo base ocupa unos 3,9 GiB en lugar de unos 14 |
| LoRA r=16, α=32 en las 7 proyecciones | se entrenan 41,9 M de parámetros (0,58 %); el adaptador pesa 168 MB |
| *Gradient checkpointing* | recalcula activaciones en vez de guardarlas: menos memoria a cambio de tiempo |
| Batch 1 con acumulación de 8 pasos | equivale a un batch de 8 sin su coste de memoria |
| AdamW paginado de 8 bits | reduce la memoria del optimizador |

Resultado: **7,0 GiB de VRAM pico** al entrenar con secuencias de hasta 3072 tokens.

## 3. Aprovechamiento del hardware NVIDIA
| Área | Colab T4 | RTX 4070 | Por qué |
|---|---|---|---|
| Precisión | fp16 con escalado de pérdida | **bf16** | Ada lo admite de forma nativa; tiene el rango de fp32 y evita el escalado |
| Multiplicación de matrices fp32 | precisión completa | **TF32** en cuBLAS y cuDNN | lleva esas operaciones a los tensor cores |
| cuDNN | por defecto | `cudnn.benchmark=True` | elige el algoritmo más rápido; su efecto aquí es pequeño, porque el modelo casi no usa convoluciones |
| Atención | SDPA | SDPA | núcleos optimizados de PyTorch, sin dependencias extra |
| Carga de datos | por defecto | `pin_memory`, 0 procesos auxiliares | los procesos auxiliares dan problemas en Windows con Jupyter |
| Generación | un caso cada vez | **lotes de 8** con relleno a la izquierda | aprovecha la GPU; en las pruebas de la v4, unas 4 veces más rápida |

No se midió cada ajuste por separado: la tabla explica la razón de cada uno, no una ganancia individual.

## 4. Cambios en el notebook respecto a Colab
- **Sin agrupar por longitud** (`group_by_length=False`). Los descartes son cortos y los publicables largos: agruparlos da pasos de casi una sola clase. En la v2 hizo que el modelo respondiera siempre lo mismo.
- **Entrenar y generar por separado.** El entrenamiento solo calcula la pérdida y guarda checkpoints. Después se carga el modelo limpio y se evalúa cada candidato generando respuestas reales.
- **Selección con `bacc + all_checks − eval_loss`**, siempre en validación.
- **LoRA dropout 0,10** (0,05 en Colab).
- **Best-of-3 como parte de la inferencia.** Primero se exige el esquema Pydantic y después los validadores. Si ninguna variante cumple, el caso va a revisión humana.
- **Reproducibilidad.** Semilla 42, commit del repositorio, revisión del modelo y versiones quedan en `manifest.json`.

## 5. Desafíos y problemas
| Versión | Síntoma | Causa | Solución |
|---|---|---|---|
| v1 | la descarga del modelo se detenía hacia los 200 MB | el protocolo Xet de Hugging Face fallaba en esta red | `HF_HUB_DISABLE_XET=1` |
| v1 | `chat_template is not set` | el filtro de descarga excluía `chat_template.jinja` | añadir `*.jinja` |
| v1 | buena accuracy, pero nunca descartaba | el test tenía un solo caso negativo | más negativos en validación y test |
| v2 | respondía siempre `sin_contenido` | agrupar por longitud y elegir por pérdida | muestreo aleatorio y métrica de decisión |
| v4 | la evaluación no terminaba en más de 20 min, sin ningún error | ver abajo | entrenar y generar por separado |
| v4 | lotes de evaluación lentos | respuestas de unos 1400 tokens en lotes de 12 | lotes de 8 |
| v4 | el modelo añadía detalles que el reporte no da | los validadores no lo detectan y las referencias también añaden detalles | dataset v0.3, instrucción reforzada y métrica orientativa de fidelidad |
| v5 | la pérdida de validación sube desde la época 1 | sobreajuste | elegir el checkpoint con generación real, sin asumir que el último es el mejor |

### El problema más costoso: el desborde silencioso de VRAM
En Windows, cuando se llena la VRAM no siempre aparece un error de memoria: el controlador WDDM pasa datos a la RAM compartida y todo se vuelve lentísimo. Generar texto dentro del entrenamiento sumaba el modelo, el optimizador, la capa de salida en fp32 y la caché de atención (unos 131 KB por token y por respuesta), y superaba los 10 GB libres. Dos intentos de la v4 se detuvieron así. Reducir el lote de 16 a 8 no bastó; separar las fases sí.

**Cómo detectarlo:** mirar «Memoria de GPU compartida» en el Administrador de tareas. Si crece durante la generación, hay desborde.

## 6. Recomendaciones para la próxima corrida
1. Cerrar las aplicaciones que usen la GPU: en esta máquina el escritorio llegó a ocupar más de 2 GB.
2. Hacer antes una prueba en miniatura de todo el notebook, con pocos casos y respuestas cortas. Tarda unos 5 minutos y evita descubrir un fallo después de horas.
3. No generar texto dentro del bucle de entrenamiento.
4. Comprobar las longitudes en tokens antes de entrenar, para no recortar respuestas.

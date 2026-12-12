# Ficha del dataset sintético (v0.3)

Estado: **completo para entrenamiento**, con 500 ejemplos y splits train/val/test fijos.
- Archivo: `data/synthetic/synthetic_v0.3.jsonl` (2,6 MB).
- Estadísticas exactas: `data/synthetic/synthetic_v0.3.ficha.json`.
- La v0.2 queda en `data/synthetic/synthetic_v0.2.jsonl` para reproducir la QLoRA v4. La v0.1 queda en el historial de git.

## Cambios en la v0.3

Salen de la revisión de la QLoRA v4 (`docs/observaciones-v4-local.md`).

| Cambio | Motivo |
|---|---|
| La «Revisión de permisos por rol» (`sw03`) pasa a distractor (`ns33`) | Validar el propietario en el servidor implica que antes faltaba: es una vulnerabilidad. Contradecía a `ns01`, que se descarta. 2 de los 3 errores de decisión de la v4 venían de aquí |
| La razón de la guía de sensores (`hw12`) aclara que ser «interna» no impide publicar sus lecciones | La v4 la descartó solo por la palabra «interna» |
| 53 bullets de 4 palabras acortados a 2-3 (0 bullets de 4 palabras en el dataset, antes 106) | El modelo aprendía a rozar el límite y la v4 lo superaba en 5 casos |
| La instrucción pide usar solo hechos del reporte y recuerda los límites del título y los bullets | Refuerzo de las dos reglas que la v4 incumplía |
| El validador cuenta «15 %» como una palabra | Falso positivo en la v4 |
| 34 tarjetas usan `{cliente+}`: el reporte dice «[CLIENTE_1] (minera)» | El copy nombraba el sector («una operación minera») sin que el reporte lo dijera; la v4 lo imitó e inventó sectores |
| Se quitaron afirmaciones sin respaldo del copy de referencia o se añadió el hecho al reporte (planes de soporte, capacitación de conductores, desayuno de innovación, «de la región» en clientes, «soporte local») | La revisión humana de la v4 encontró detalles inventados en 7 de 8 propuestas |
| Splits train/val/test fijos y estratificados por área (80/10/10), y un 20 % de los distractores reservado para val y test | En la v0.2, 42 de los 43 distractores del test también estaban en train |
| Chequeo de fidelidad (`src/marketing_model/faithfulness.py`): palabras del copy sin raíz en la entrada | Alerta para revisar, no filtro. Es léxico y ruidoso: marca 16 palabras por propuesta, casi todas paráfrasis, así que no mide bien las correcciones puntuales |

## Qué contiene

Cada fila es un par instruction/response:

| Campo | Contenido |
|---|---|
| `instruction` | Tarea fija: evaluar el reporte, decidir y devolver la propuesta en JSON sin información interna |
| `input` | Kit corto de marca (leído de `brand/brand.json`) + reporte diario sintético en el formato real de CorAll (Matriz, Anexado, Pendientes, Bloqueos) |
| `output` | JSON validado con `src/marketing_model/schema.py`. Contiene la decisión y las ideas evaluadas. Si se publica, añade el copy para LinkedIn, Facebook e Instagram, los hashtags, el guion de TikTok y el brief de la pieza |
| `group_id`, `split` | Grupo del reporte de origen (la tarea publicable) y su split: `train`, `val` o `test` |
| `meta` | Área, pilar, tipo de proyecto y tipo de fila. Sirve para las métricas de sesgo y no se usa al entrenar |

## Cómo se generó

1. **Banco de tareas escrito por un LLM (Claude) y revisable por el equipo** (`src/marketing_model/generate/bank/`).
   - 184 tareas publicables, cada una con su copy de referencia:
     - v0.1: 125 tareas;
     - v0.2: 60 tareas nuevas, 15 por área (`cards_set2_a.py`, `cards_set2_b.py`);
     - v0.3: una tarea pasa a distractor.
   - 97 tareas no publicables (distractores), en 9 categorías:
     - categorías: seguridad, trabajo en progreso, bugs, refactor, gestión, sin consentimiento, datos personales, infraestructura y ajustes menores;
     - v0.1 tenía 64 distractores; los 32 nuevos de la v0.2 van sobre todo a IA, innovación y hardware, que tenían menos.
   - Versiones "a medias" de 49 tareas (`bank/wip.py`), para cuando aparecen sin terminar.
2. **Ensamblado por script** (`build_synthetic.py`, semilla 42).
   - **Composición del reporte.** Cada reporte combina 0-3 distractores con una tarea publicable, o lleva solo distractores.
   - **Cebo de fugas.** El script agrega números de issue/PR, horas, rutas y nombres ficticios.
     - El 60 % de los reportes trae los nombres como marcadores del anonimizador (`[CLIENTE_1]`).
     - El 40 % trae nombres ficticios "que se escaparon", para que el modelo aprenda a no copiarlos aunque falle el anonimizador.
   - **Estilo del brief.** Fondo, footer, logo, composición, formato y ratio se sortean dentro de las reglas de marca.
   - **Tareas repetidas.** Las tareas publicables se usan en vueltas completas, así que ninguna se publica más de 2 veces.

   Reglas de coherencia del ensamblado:
   - **Cliente según el sector.** Un cliente ficticio sale del sector de la tarea: una estación de
     clima nunca está "en el fundo" de una fábrica de calzado.
   - **Proyecto según la tarea.** El proyecto principal sale de la tarea: "Hardware e IoT para
     agroindustria (cliente)", o el proyecto interno del área.
   - **Visual según la imagen.** El visual del brief se deriva de la descripción de la imagen, así
     que no contradice el prompt.
   - **Composiciones con contenido.** "Antes / después", "línea de tiempo" y "cita" solo aparecen si
     la tarea tiene ese contenido.
   - **Tareas sin terminar.** Una tarea publicable que aparece "En progreso" o "En revisión" usa su
     texto a medias, para que el estado y el detalle no se contradigan.
   - **Descartes por área.** Los descartes se reparten por área en proporción a las publicaciones,
     para que la tasa de publicación sea la misma en todas (D1).
3. **Validación y limpieza** (`check_dataset.py`).
   - **Esquema:** Pydantic.
   - **Fugas:** issues, rutas, marcadores, correos, teléfonos, identificadores de código, y nombres de clientes y personas.
   - **Cifras:** toda cifra de dos o más dígitos debe aparecer en el reporte.
   - **Redacción:** exageraciones y términos prohibidos.
   - **Formato:**
     - hashtags por red;
     - longitud del título, de los bullets y del gancho;
     - la cláusula "No text, no letters, no logos" en el prompt de imagen.
   - **Duplicados:** se quitan los exactos y los casi duplicados (Jaccard de 5-gramas >= 0,9 entre grupos distintos).

Comando reproducible:

```bash
PYTHONPATH=src .venv/Scripts/python.exe -m marketing_model.generate.build_synthetic --n 500 --seed 42
PYTHONPATH=src .venv/Scripts/python.exe -m marketing_model.generate.check_dataset data/synthetic/synthetic_v0.3.raw.jsonl
PYTHONPATH=src .venv/Scripts/python.exe -m marketing_model.faithfulness   # auditoría del banco
PYTHONPATH=src .venv/Scripts/python.exe -m unittest discover -s tests
```

## Filas eliminadas por motivo

| Motivo | Filas |
|---|---|
| Vacías | 0 |
| Esquema inválido | 0 |
| Fuga de información | 0 |
| Validador de copy | 0 |
| Duplicado exacto o casi duplicado | 0 |

La versión final no elimina filas, porque los errores se corrigieron en el banco y no en las filas.

**Lo que corrigieron los validadores durante la construcción:**
- **v0.1:**
  - 3 casos de "la mejor" (exageración);
  - 1 cifra sin respaldo ("4.0");
  - 3 bullets de más de 4 palabras;
  - 1 título de más de 6 palabras;
  - 1 falso positivo propio: el color `#0E0B09` se leía como issue `#0`, y se corrigió la expresión regular.
- **v0.2:** 2 filas con el texto de Instagram por debajo del mínimo del esquema.
- **v0.3:** ninguno; los cambios salieron de la evaluación de la QLoRA v4 (ver arriba).

**Lo que encontraron las revisiones manuales y los scripts de coherencia** (ningún validador mira esto):
- clientes de otro sector;
- un proyecto principal ajeno a la tarea;
- un visual del brief que contradecía el prompt de imagen;
- tareas "En revisión" cuyo texto decía que ya se habían entregado;
- 9 eventos de la v0.1 con el día de la semana desfasado un día respecto al calendario de 2026, corregidos moviendo la fecha.

Todo se corrigió en el script o en el banco, y luego se regeneró el dataset.

## Distribución (500 filas, v0.3)

| Corte | Valores |
|---|---|
| Decisión | publicar 360 (72 %), descartar 140 (28 %) |
| Descartes | 95 solo con distractores, 45 con una tarea publicable aún "En progreso" o "En revisión" |
| Área | hardware 127, IA 126, innovación 126, software 121 |
| Pilar (publicadas) | producto 137, educativo 74, hito 50, servicio en territorio 47, evento 37, cultura 34, catálogo 26 |
| Tipo de proyecto | interno 231, cliente 174 (los descartes sin tarea publicable no tienen tipo) |
| Split | train 403 (284 publicar / 119 descartar), val 49 (39 / 10), test 48 (37 / 11); 279 grupos, todas las variantes de un grupo en el mismo split; ninguna idea de val o test aparece en train |
| Tamaño medio | entrada 1790 caracteres, salida 2473 caracteres |
| Brief | 274 imagen única y 86 carruseles; 301 combinaciones de estilo distintas en 360 propuestas |

**Sesgo D1, tasa de publicación por área:**

| | Hardware | IA | Innovación | Software | Diferencia máxima |
|---|---|---|---|---|---|
| Antes (v0.1) | 0,67 | 0,71 | 0,72 | 0,79 | 12 puntos |
| v0.2 | 0,722 | 0,720 | 0,720 | 0,718 | 0,4 puntos |
| Ahora (v0.3) | 0,717 | 0,722 | 0,722 | 0,719 | 0,5 puntos |

Ahora el reparto se fija por construcción y no por azar.

El test es sintético (split `test`): no hay autorización para usar reportes reales, que quedan como trabajo futuro.

## Limitaciones (para el informe)

- **Un mismo autor para entradas y salidas.** El LLM que escribió el banco escribió también los
  reportes y las propuestas. El modelo puede aprender ese estilo y no el de los reportes reales.
  Medir con reportes reales anonimizados queda como trabajo futuro.
- **Variedad limitada.** 184 tareas publicables generan 360 propuestas, así que cada tarea aparece
  hasta 2 veces publicada. Un mismo grupo junta hasta 5 filas (versiones publicadas y sin
  terminar), con distinto contexto y distinto brief, siempre en el mismo split.
- **El visual sale de una sola descripción por tarea.** Gana coherencia, pero 154 de las 360
  propuestas quedan como "fotografía realista de la escena".
- **Una sola marca.** El kit de marca es siempre el de CorAll (decisión del proyecto).
- **Copy de referencia sin revisión de Marketing.** Falta que Marketing revise una muestra del
  banco y se ajuste el tono según lo que diga.
- **Las tareas de seguridad convertidas en consejo** (por ejemplo, "3 claves para integraciones
  seguras") son un criterio editorial propuesto, no una regla firmada por CorAll.
- **Equidad solo por área.** La tasa de publicación está igualada por área. No se midió por sector
  ni por tipo de proyecto (interno o cliente); queda para la Matriz EICE.

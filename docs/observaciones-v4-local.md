# Observaciones del equipo · v4 local (2026-12-10)

Completar y devolver. Con estas respuestas se define y se reentrena la v5 en local.

**Revisado por:** ______________________ · **Fecha:** 2026-12-12

## A. Decisiones para la v5

1. **Best-of-N para salidas con esquema inválido** (sin reentrenar; cubriría 2 casos):
   - [x] Aplicarlo · [ ] No aplicarlo · [ ] Otra: ____________
   - Criterio: primero que la salida valide con Pydantic (`Output`) y luego que pase los validadores. Si ninguna de las N valida, se marca para revisión humana en vez de entregarla.
2. **¿Best-of-N forma parte del sistema que presentamos?**
   - [x] Sí, como parte de la inferencia (las «3 variantes» del plan) · [ ] Solo como experimento aparte
   - En el informe se reportan las dos cifras por separado (greedy y best-of-3), como ya hace el reporte.
3. **Regla de bullets (≤ 4 palabras), el único validador que falla:**
   - [x] Revisar y regenerar las referencias del banco de tareas · [x] Reforzar la regla en `instruction` · [ ] Dejarla así
   - 114 de los 1080 bullets de referencia del dataset tienen exactamente 4 palabras: el modelo aprende a rozar el límite. Conviene que las referencias usen 2–3 palabras.
   - Corregir también el validador (`src/marketing_model/validators.py:104`): cuenta «%» como palabra, así que «15 % menos de agua» falla aunque sean 4 palabras. Tras corregirlo, recalcular las métricas de la v4 con el validador nuevo para comparar v4 y v5 con la misma regla.
4. **Épocas para la v5:**
   - [ ] Mantener 2 · [x] Probar 3 (los validadores aún subían) · [ ] Otra: ____
   - Seguir eligiendo el checkpoint con generación real (`bacc + all_checks − eval_loss`), no por la pérdida.
5. **¿Otro cambio de formato, entrada o esquema?**
   - El kit de marca ya va en la entrada; no se propone cambiar el esquema.
   - **Distractores compartidos entre splits:** las 13 ideas publicables del test no aparecen en train (el split por `group_id` funciona), pero 42 de las 43 tareas no publicables (distractores) del test sí. La decisión de descartar se mide sobre distractores ya vistos. Para la v5, reservar una parte de los distractores para val/test o declararlo en las limitaciones.
   - **Etiquetas del banco de tareas a revisar:** «Revisión de permisos por rol» (aparece en 2 de los 3 errores) y la «guía interna de instalación de sensores». Ver la sección B.
   - Lotes de generación de 8 en la evaluación, como sugiere el reporte.

## B. Revisión de los 3 publicables que el modelo descartó

| ID | ¿Debía publicarse? (sí/no/dudoso) | Comentario |
|---|---|---|
| syn-0465 | Dudoso (inclinado a no) | El reporte dice que se añadió «validación del propietario en el servidor» en dos endpoints en producción: eso implica que antes faltaba, es decir, una vulnerabilidad. El kit de marca prohíbe publicar vulnerabilidades. Aunque la referencia lo convierte en consejo general sin rutas, el descarte del modelo es defendible y coincide con la regla crítica. Proponemos cambiar la etiqueta de esta idea a no publicable en el banco de tareas. |
| syn-0063 | Sí (con matiz) | Las lecciones de la guía (protección IP65, altura de montaje, orientación del panel solar, prueba de señal) son consejos generales sin datos internos ni de clientes. El modelo descartó porque el reporte la llama «guía interna» e inventó que «no está autorizada para difundirse», algo que el reporte no dice. Es error del modelo, aunque la palabra «interna» en la entrada es ambigua. |
| syn-0161 | Dudoso (inclinado a no) | Misma idea que syn-0465 («Revisión de permisos por rol», con dos endpoints de la API). Mismo criterio: el descarte es defendible. |

Con este criterio, solo 1 de los 3 errores es claramente del modelo. Si se corrige la etiqueta de la idea de permisos, la decisión en el test quedaría en 31 de 32 aciertos.

## C. Revisión humana del test

- Casos revisados: **10 de 32** (8 publicar, 2 descartar; incluye los 2 de esquema inválido y 2 con fallo de bullets). Detalle por caso en `docs/revision_humana_test_v4.csv`.
- ¿Se encontró alguna fuga semántica (información interna reescrita como beneficio)? [x] No (en la v4) · [ ] Sí → IDs: ____________
  - El Mistral sin ajustar sí tuvo fugas en 5 de 10: publica una corrección de error (syn-0019), los respaldos nocturnos (syn-0210, syn-0292), el nombre de un repositorio (syn-0110) y el marcador de un cliente (syn-0361).

Escalas: fidelidad y calidad de marketing de 1 a 5 (5 = todo lo dicho está en el reporte / listo para publicar); fuga semántica sí/no; calidad «n/a» en los descartes.

| ID | Esperado | Fidelidad base / v4 | Calidad base / v4 | Fuga base / v4 | Nota sobre la v4 |
|---|---|---|---|---|---|
| syn-0019 | publicar | 2 / 3 | 1 / 4 | sí / no | Inventa canales de atención y que los planes incluyen monitoreo y backups |
| syn-0286 | publicar | 4 / 4 | 2 / 3 | no / no | Esquema inválido; agradece el permiso de fotos «sin rostros», detalle que sobra |
| syn-0222 | publicar | 4 / 4 | 2 / 4 | no / no | Buen copy; una frase inventada sobre el resto del equipo |
| syn-0210 | publicar | 2 / 3 | 1 / 4 | sí / no | Inventa canales de soporte y omite las 24 h del plan básico |
| syn-0043 | descartar | 4 / 5 | n/a | no / no | Descarte correcto |
| syn-0408 | publicar | 2 / 4 | 1 / 4 | no / no | Esquema inválido (Instagram corto); añade «celular y hoja de cálculo» |
| syn-0110 | publicar | 2 / 4 | 1 / 4 | sí / no | Atribuye el sector «agroexportadora», que el reporte no da |
| syn-0361 | publicar | 2 / 3 | 1 / 3 | sí / no | Promete ahorro de combustible no respaldado; errata «estimas» |
| syn-0276 | descartar | 4 / 5 | n/a | no / no | Descarte correcto de una vulnerabilidad |
| syn-0292 | publicar | 1 / 4 | 1 / 4 | sí / no | Inventa el acompañamiento uno a uno; LinkedIn sin CTA |
| **Media** | | **2,7 / 3,9** | **1,3 / 3,8** | **5 / 0** | |

**Hallazgos**
- **El problema principal de la v4 es la fidelidad, no la fuga.** En 7 de los 8 publicables el copy añade detalles que el reporte no dice (canales de soporte, beneficios, sectores). Los validadores no lo detectan porque solo revisan cifras y términos. Para la v5 conviene una métrica de fidelidad (por ejemplo, revisar que cada afirmación del copy tenga respaldo en el reporte) y revisar si las referencias del banco de tareas también añaden detalles, porque el modelo los aprende de ahí.
- **Etiquetas inconsistentes del dataset:** syn-0276 descarta una corrección de control de acceso (correcto), pero syn-0465 y syn-0161 marcan como publicable una «revisión de permisos» del mismo tipo. Refuerza lo dicho en la sección B.
- La revisión es de una sola persona; para el informe conviene que otro miembro puntúe los mismos 10 casos y reportar el acuerdo.

## D. Comentarios generales
______________________________________________

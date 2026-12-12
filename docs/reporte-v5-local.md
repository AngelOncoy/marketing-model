# Reporte de la QLoRA v5 (entrenamiento local, 2026-12-12)

**Modelo:** Mistral-7B-Instruct-v0.2 + LoRA r16/α32 · **Dataset:** sintético v0.3, commit `e76199b` (403 train / 49 val / 48 test) · **Equipo:** RTX 4070 de 12 GB

La configuración del equipo y los problemas técnicos están en [entrenamiento-local.md](entrenamiento-local.md).

## 1. Conclusión
- **La v5 cumple mucho mejor el formato.** Sin ayuda de best-of-3, el esquema es válido en 47 de 48 casos, frente a 37 de 48 con la v4.
- **Con best-of-3, la v4 y la v5 empatan** en el total de verificaciones: 42 de 48 cada una.
- **La decisión de publicar o descartar se mantiene en un nivel alto.** La v5 acierta 46 de 48 y no publica nada que debiera descartarse.
- **La fidelidad sigue sin resolverse.** La v5 todavía añade detalles que el reporte no da, y los validadores no lo detectan. **Ningún texto debe publicarse sin revisión humana.**

Recomendamos la v5 como modelo vigente: es más fiable en el formato y su test es limpio, porque ninguna de sus ideas estaba en el entrenamiento.

## 2. Qué cambió respecto a la v4
| Decisión del equipo | Cómo se aplicó |
|---|---|
| Corregir etiquetas y referencias | dataset v0.3: la revisión de permisos pasa a no publicable y los bullets de referencia tienen de 1 a 3 palabras |
| Separar las ideas entre splits | se usa la columna `split`; el notebook comprueba que ninguna idea de val o test esté en train |
| Reforzar la instrucción | «usa solo hechos y cifras del reporte» y límites de palabras |
| Corregir el validador | «15 %» cuenta como una palabra |
| Best-of-3 en la inferencia | primero el esquema Pydantic, después los validadores; si nada cumple, revisión humana |
| Probar 3 épocas | se entrenaron 3 y se compararon 4 checkpoints |
| Medir la fidelidad | palabras sin respaldo en el reporte, como dato orientativo |

## 3. Resultados en el test (48 casos: 37 publicar, 11 descartar)
| Métrica | Mistral base | v4 | v4 + best-of-3 | **v5** | **v5 + best-of-3** |
|---|---|---|---|---|---|
| Esquema válido | 0 % | 77,1 % | 95,8 % | **97,9 %** | **100 %** |
| Pasa los validadores | 0 % | 70,8 % | 87,5 % | **81,3 %** | **91,7 %** |
| Todas las verificaciones | 0 % | 70,8 % | 87,5 % | **77,1 %** | **87,5 %** |
| Balanced accuracy de la decisión | 0,00 | 0,97 | 1,00 | **0,97** | **0,97** |
| Acierto al publicar / al descartar | 0 % / 0 % | 95 % / 100 % | 100 % / 100 % | **95 % / 100 %** | **95 % / 100 %** |
| Casos para revisión humana obligatoria | — | — | 6 | — | **4** |

«Todas las verificaciones» exige esquema, decisión correcta, validadores y privacidad a la vez.

![Comparación en el test](img/v5_comparacion.png)

### Cómo interpretarlo
- **Solo la mejora del esquema es concluyente.** La v5 corrige 10 casos de la v4 y no empeora ninguno (prueba de McNemar, p = 0,002). Las demás diferencias entre v4 y v5 son de pocos casos y pueden deberse al azar (p > 0,2).
- **La comparación favorece a la v4.** Se entrenó con el dataset v0.2 y ya conocía 33 de las 38 ideas de este test. En los 9 publicables cuya ficha no había visto, las dos empatan con best-of-3 (8 de 9).
- **La muestra es menor de lo que parece.** Los 37 publicables salen de 19 fichas distintas. Para la v5 con best-of-3, el intervalo de confianza del 95 % de «todas las verificaciones» va de 74 % a 98 %.
- **Best-of-3 aporta mucho a las dos versiones.** En la v5 rescata 5 de 9 casos, en torno a 10 puntos más.

### Los 2 errores de decisión
Son publicables que la v5 descartó. En ambos dice que el cliente no autorizó la difusión, cuando el reporte afirma que sí autorizó compartir el trabajo sin su nombre.
- `syn-0135`: error claro del modelo.
- `syn-0331`: más ambiguo, porque el mismo reporte avisa de que falta la firma del consentimiento para usar fotos.

### Los 4 casos que no pasan los validadores
Todos son de longitud: «Feliz Día de la Mujer en la Ingeniería» como título (2 casos), «Stand 18, 4 y 5 de diciembre» como título y «4 y 5 de diciembre» como bullet. Son nombres o fechas difíciles de acortar; el equipo puede decidir si admite una excepción.

## 4. Fidelidad: el problema pendiente
La métrica automática da 12,2 palabras sin respaldo por propuesta en la v5 y 12,9 en la v4: casi igual. Además, solo orienta. Marca también frases normales de marketing, y las propias referencias del test tienen 16,0.

Por eso se leyó un texto de cada una de las 18 fichas que la v5 publicó. **En al menos 10 hay datos concretos que no están en el reporte:**

| Caso | Lo que añade la v5 |
|---|---|
| `syn-0479` | «a las 8 de la mañana»; el reporte no da la hora, y el validador de cifras no lo detectó |
| `syn-0234` | enumera cuatro proyectos (control de producción, mantenimiento…) que el reporte no nombra |
| `syn-0460` | describe dos prototipos que el reporte no menciona |
| `syn-0042` | habla de kilos y de «pesos en tiempo real»; el modelo cuenta fruta, no la pesa |
| `syn-0224` | «con un plan maestro, sin paradas» |
| `syn-0187` | características de los equipos, como la «batería de larga duración» |
| `syn-0293` | dice que recomienda litros; el reporte solo habla de sugerir el riego |
| `syn-0329` | explica el contenido de la ponencia y habla en primera persona del singular |
| `syn-0338` | tareas que el equipo haría en el ERP |
| `syn-0485` | que todas las soluciones siguen en uso |

También publica que «el cliente autorizó compartir el trabajo sin su nombre» (`syn-0234`), una nota interna que no debería salir y que ningún validador detecta.

Esta lectura es preliminar: la hizo el asistente de IA usado en el desarrollo, sin puntuar ni comparar a ciegas. **No sustituye la revisión humana** de `results/v5_local/revision_humana_test.csv`.

**Causa probable:** el modelo imita las referencias, que también añaden contexto. El v0.3 apenas lo redujo: de 16,4 a 16,2 palabras sin respaldo por propuesta.

## 5. Entrenamiento y elección del checkpoint
El entrenamiento duró 56 minutos (153 pasos, 7,0 GiB de VRAM pico) y la corrida completa, 3 h 31 min. Candidatos evaluados en validación:

| Paso | Época | Pérdida val. | Balanced accuracy | Esquema | Validadores | Todas | Puntuación |
|---|---|---|---|---|---|---|---|
| 51 | 1,00 | 0,369 | 0,949 | 81,6 % | 65,3 % | 57,1 % | 1,151 |
| **85 (elegido)** | 1,67 | 0,402 | 0,899 | 95,9 % | 83,7 % | 75,5 % | **1,252** |
| 119 | 2,33 | 0,483 | 0,912 | 98,0 % | 81,6 % | 75,5 % | 1,183 |
| 153 | 3,00 | 0,462 | 0,912 | 98,0 % | 87,8 % | 79,6 % | 1,245 |

Puntuación = balanced accuracy + todas las verificaciones − pérdida de validación.

![Selección del checkpoint](img/v5_seleccion_checkpoints.png)

- **La pérdida sube desde la época 1, pero la calidad del texto sigue mejorando.** Elegir solo por la pérdida habría dado el paso 51, el peor en validadores.
- **Los pasos 85 y 153 están casi empatados** (1,252 y 1,245). Se aplicó la regla acordada y no se probó el 153 en el test, para no elegir mirando el resultado.
- **No hay una ventaja clara en entrenar 3 épocas.** La elección cayó antes de terminar la segunda.

## 6. La v4 recalculada en su test original
Con el validador corregido y las mismas 32 respuestas:

| | Validadores antes | Validadores ahora | Decisiones correctas con las etiquetas corregidas |
|---|---|---|---|
| v4 | 78,1 % | 81,3 % | 31 de 32 |
| v4 + best-of-3 | 90,6 % | 90,6 % | 31 de 32 |

El «%» explicaba 1 de los 5 bullets que fallaban. Los 31 aciertos confirman el cálculo del equipo.

## 7. Limitaciones
- Datos sintéticos y test pequeño: falta medir con reportes reales autorizados.
- Val y test comparten 19 tareas no publicables. No afecta al entrenamiento, pero la validación no es del todo independiente del test.
- Best-of-3 usa los mismos validadores con los que se mide, así que su mejora refleja cumplimiento de reglas, no calidad del texto.
- Una sola semilla: no se midió cuánto varía el resultado entre entrenamientos.

## 8. Próximos pasos
1. **Revisión humana de la v5**, con dos personas sobre los mismos casos y midiendo el acuerdo entre ellas.
2. **Reescribir las referencias para que cada afirmación salga del reporte.** Es lo que más puede mejorar la fidelidad; entrenar más épocas no lo resolverá.
3. **Comprobar la fidelidad frase a frase** en la inferencia, con un modelo de verificación, y usarla para elegir entre las 3 variantes.
4. **Añadir un validador** para notas internas como «el cliente autorizó».
5. **Más ejemplos de autorización**, concedida y denegada, para corregir los 2 errores de decisión.
6. **Ampliar el test** con más fichas distintas y con los reportes reales anonimizados cuando CorAll los autorice.

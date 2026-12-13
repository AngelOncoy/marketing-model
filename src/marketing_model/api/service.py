"""Model I/O contract and observable best-of-3 selection."""

import json
from pathlib import Path
from time import perf_counter

from pydantic import ValidationError

from marketing_model.api.live import LiveParser
from marketing_model.schema import Output
from marketing_model.validators import validate

ROOT = Path(__file__).resolve().parents[3]
REPORT_MARKER = "\n\n## Reporte\n"
EXAMPLE_IDS = {"syn-0041": "Publicable", "syn-0486": "Descartable"}


def load_demo_inputs():
    examples = {}
    with (ROOT / "data/synthetic/synthetic_v0.3.jsonl").open(encoding="utf-8") as file:
        first = json.loads(next(file))
        kit = first["input"].split(REPORT_MARKER, 1)[0]
        for line in file:
            row = json.loads(line)
            if row["id"] in EXAMPLE_IDS:
                examples[row["id"]] = row["input"].split(REPORT_MARKER, 1)[1]
    return first["instruction"], kit, [
        {"label": label, "report": examples[key]} for key, label in EXAMPLE_IDS.items()
    ]


def analyze(engine, instruction, kit, report, emit=None):
    """Best-of-3 selection. `emit`, if given, receives progress events while the model writes."""
    start = perf_counter()
    traces = []

    def trace(stage, since, **data):
        traces.append({"stage": stage, "ms": round((perf_counter() - since) * 1000), **data})
        if emit:
            emit({"type": "trace", **traces[-1]})

    encoded, input_tokens = engine.encode(instruction + "\n\n" + kit + REPORT_MARKER + report)
    trace("tokenización", start, input_tokens=input_tokens)
    best_rank = (False, False, False)
    best = None
    original_decision = None
    generated = []
    for attempt in range(1, 5):
        step = perf_counter()
        live = {"on_text": LiveParser(report, emit, attempt).feed} if emit else {}
        raw, tokens, truncated = engine.generate(encoded, sample=attempt > 1, **live)
        generated.append(tokens)
        trace("inferencia", step, attempt=attempt, output_tokens=tokens, token_limit=truncated)
        step = perf_counter()
        try:
            obj = json.loads(raw)
            json_ok = True
        except ValueError:
            obj, json_ok = None, False
        decision = obj.get("decision") if isinstance(obj, dict) else None
        if attempt == 1 and decision in ("publicar", "descartar"):
            original_decision = decision
        try:
            proposal = Output.model_validate(obj).model_dump()
        except ValidationError:
            proposal = None
        issues = validate(report, proposal) if proposal is not None else []
        privacy_ok = proposal is not None and not any(issue.startswith("leak") for issue in issues)
        accepted_decision = original_decision is None or decision == original_decision
        rank = (privacy_ok, proposal is not None, proposal is not None and not issues)
        trace(
            "validación", step, attempt=attempt, json_ok=json_ok, schema_ok=proposal is not None,
            privacy_ok=privacy_ok, warnings=len(issues), decision_preserved=accepted_decision,
        )
        if accepted_decision and rank > best_rank:
            best = (proposal, attempt, tokens, privacy_ok, len(issues))
            best_rank = rank
        if best_rank == (True, True, True):
            break

    step = perf_counter()
    result = best[0] if best and best[3] else None
    selected_attempt = best[1] if result is not None else None
    trace("selección", step, selected_attempt=selected_attempt, blocked=best is not None and not best[3])
    return {
        "result": result,
        "status": "ok" if result is not None and not best[4] else "review_required",
        "message": (
            "La salida no se muestra porque contiene posibles datos internos." if best and not best[3]
            else "No se obtuvo una salida válida. Prueba otro reporte." if result is None
            else "La propuesta tiene advertencias de validación." if best[4]
            else None
        ),
        "tokens": {
            "input": input_tokens,
            "output": best[2] if result is not None else 0,
            "total": input_tokens + (best[2] if result is not None else 0),
            "all_attempts_output": sum(generated),
            "all_attempts_total": input_tokens * len(generated) + sum(generated),
        },
        "duration_ms": round((perf_counter() - start) * 1000),
        "traces": traces,
    }

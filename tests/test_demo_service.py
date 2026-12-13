import io
import json
import unittest
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from zipfile import ZipFile

from marketing_model.api import model
from marketing_model.api.image import illustrate, scene
from marketing_model.api.live import LiveParser
from marketing_model.api.service import ROOT, analyze, load_demo_inputs


class StubEngine:
    def __init__(self, *answers):
        self.answers = iter(answers)
        self.calls = []

    def encode(self, prompt):
        self.prompt = prompt
        return None, 80

    def generate(self, encoded, *, sample):
        self.calls.append(sample)
        return next(self.answers), 20, False


class DemoServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.instruction, cls.kit, cls.examples = load_demo_inputs()
        ids = {"syn-0041", "syn-0486"}
        with (ROOT / "data/synthetic/synthetic_v0.3.jsonl").open(encoding="utf-8") as file:
            cls.outputs = {row["id"]: row["output"] for row in map(json.loads, file) if row["id"] in ids}

    def test_publish(self):
        engine = StubEngine(self.outputs["syn-0041"])
        report = self.examples[0]["report"]
        data = analyze(engine, self.instruction, self.kit, report)
        self.assertTrue(engine.prompt.endswith("\n\n## Reporte\n" + report))
        self.assertEqual(data["result"]["decision"], "publicar")
        self.assertEqual(data["status"], "ok")
        self.assertEqual(engine.calls, [False])
        self.assertEqual(data["tokens"]["total"], 100)

    def test_retry_keeps_first_readable_decision(self):
        engine = StubEngine(
            '{"decision":"descartar"}', self.outputs["syn-0041"], self.outputs["syn-0486"],
        )
        data = analyze(engine, self.instruction, self.kit, self.examples[1]["report"])
        self.assertEqual(data["result"]["decision"], "descartar")
        self.assertEqual(engine.calls, [False, True, True])
        self.assertEqual(data["tokens"]["all_attempts_total"], 300)
        self.assertEqual(data["traces"][-1]["selected_attempt"], 3)

    def test_invalid_output_is_not_shown(self):
        engine = StubEngine(*(["texto sin JSON"] * 4))
        data = analyze(engine, self.instruction, self.kit, self.examples[0]["report"])
        self.assertEqual(data["status"], "review_required")
        self.assertIsNone(data["result"])
        self.assertEqual(data["tokens"]["all_attempts_output"], 80)

    def test_possible_leak_is_not_shown(self):
        output = json.loads(self.outputs["syn-0486"])
        output["motivo_descarte"] += " Correo: prueba@example.org."
        engine = StubEngine(*([json.dumps(output)] * 4))
        data = analyze(engine, self.instruction, self.kit, self.examples[1]["report"])
        self.assertIsNone(data["result"])
        self.assertTrue(data["traces"][-1]["blocked"])
        self.assertNotIn("prueba@example.org", json.dumps(data))

    def test_live_events_follow_the_generation(self):
        raw = json.dumps(json.loads(self.outputs["syn-0041"]), ensure_ascii=False)
        order = ("ideas_evaluadas", "decision", "motivo_descarte", "propuesta")
        raw = json.dumps({key: json.loads(raw)[key] for key in order}, ensure_ascii=False)
        events = []
        parser = LiveParser(self.examples[0]["report"], events.append, 1)
        for size in range(1, len(raw) + 1, 7):
            parser.feed(raw[:size], size)
        ideas = [event for event in events if event["type"] == "idea"]
        self.assertEqual([idea["fuente"] for idea in ideas], [idea["fuente"] for idea in json.loads(raw)["ideas_evaluadas"]])
        self.assertEqual([event["decision"] for event in events if event["type"] == "decision"], ["publicar"])
        sections = list(dict.fromkeys(event["section"] for event in events if event["type"] == "progress"))
        self.assertEqual(sections[-8:], ["ideas", "decision", "linkedin", "facebook", "instagram", "hashtags", "tiktok", "pieza"])
        self.assertNotIn(json.loads(raw)["propuesta"]["copys"]["facebook"], json.dumps(events, ensure_ascii=False))

    def test_live_idea_hides_internal_tokens(self):
        events = []
        idea = {"fuente": "Cambio #240", "valor": 1, "riesgo": 5, "publicable": False, "razon": "Es una tarea interna."}
        LiveParser("Se cerró #240", events.append, 1).feed(json.dumps({"ideas_evaluadas": [idea]}), 9)
        self.assertEqual(events[0]["type"], "idea")
        self.assertNotIn("#240", json.dumps(events))

    def test_image_prompt_keeps_only_the_scene(self):
        prompt = ("Use the attached campo photo as the main subject without altering it; build around it: Fruit packing "
                  "plant interior. photographic background with a translucent red overlay. Brand palette: deep red #BF1820. "
                  "Clean, professional composition with empty space. No text, no letters, no logos.")
        self.assertEqual(scene(prompt), "Fruit packing plant interior.")

    def test_image_failure_keeps_the_proposal(self):
        class Broken:
            def draw(self, *_args):
                raise RuntimeError("out of memory")
        piece = json.loads(self.outputs["syn-0041"])["propuesta"]["pieza"]
        with self.assertLogs("uvicorn.error"):
            image, trace = illustrate(Broken(), piece)
        self.assertIsNone(image)
        self.assertFalse(trace["image_ok"])

    def test_download_checks_digest_and_extracts_expected_files(self):
        buffer = io.BytesIO()
        with ZipFile(buffer, "w") as archive:
            for filename in model.FILES:
                archive.writestr(f"{model.ADAPTER}/{filename}", b"example")
            archive.writestr("../not-an-adapter-file", b"example")
        payload = buffer.getvalue()
        with TemporaryDirectory() as temp, patch.object(model, "urlopen", return_value=io.BytesIO(payload)):
            with self.assertRaisesRegex(RuntimeError, "SHA-256"):
                model.download_adapter(Path(temp))
        with TemporaryDirectory() as temp, patch.object(model, "urlopen", return_value=io.BytesIO(payload)):
            with patch.object(model, "SHA256", sha256(payload).hexdigest()):
                adapter = model.download_adapter(Path(temp))
            self.assertEqual({file.name for file in adapter.iterdir()}, set(model.FILES))

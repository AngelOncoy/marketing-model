"""Turn the JSON being generated into progress events, without exposing unvalidated public copy."""

import json
import re

from marketing_model.validators import leaks

# Order in which the model writes each part; a section starts when its key appears.
SECTIONS = (
    ("ideas", re.compile(r'"ideas_evaluadas"\s*:')),
    ("decision", re.compile(r'"decision"\s*:')),
    ("linkedin", re.compile(r'"copys"\s*:')),
    ("facebook", re.compile(r'"facebook"\s*:\s*"')),
    ("instagram", re.compile(r'"instagram"\s*:\s*"')),
    ("hashtags", re.compile(r'"hashtags"\s*:')),
    ("tiktok", re.compile(r'"guion_tiktok"\s*:')),
    ("pieza", re.compile(r'"pieza"\s*:')),
)
DECISION = re.compile(r'"decision"\s*:\s*"(publicar|descartar)"')
IDEA_FIELDS = ("fuente", "valor", "riesgo", "publicable", "razon")


class Cancelled(Exception):
    """The client stopped the generation."""


class LiveParser:
    """Feed it the text generated so far; it emits what is new since the previous call."""

    def __init__(self, report, emit, attempt):
        self.report, self.emit, self.attempt = report, emit, attempt
        self.section = None
        self.next_section = 0
        self.ideas_at = None
        self.ideas = 0
        self.decided = False
        self.decoder = json.JSONDecoder()

    def feed(self, text, tokens):
        self._advance(text)
        self._ideas(text)
        if not self.decided and (match := DECISION.search(text)):
            self.decided = True
            self.emit({"type": "decision", "attempt": self.attempt, "decision": match[1]})
        self.emit({"type": "progress", "attempt": self.attempt, "tokens": tokens, "section": self.section})

    def _advance(self, text):
        for index in range(self.next_section, len(SECTIONS)):
            name, pattern = SECTIONS[index]
            if match := pattern.search(text):
                self.section, self.next_section = name, index + 1
                if name == "ideas":
                    self.ideas_at = match.end()

    def _ideas(self, text):
        if self.ideas_at is None or self.decided:
            return
        while True:
            rest = text[self.ideas_at:]
            start = re.match(r"[\s,\[]*(?=\{)", rest)
            if not start:
                return
            try:
                idea, end = self.decoder.raw_decode(rest, start.end())
            except ValueError:
                return
            self.ideas_at += end
            self.ideas += 1
            shown = {key: idea.get(key) for key in IDEA_FIELDS}
            # Same privacy rule as the final answer: internal tokens are never sent to the page.
            if leaks(self.report, {key: shown[key] for key in ("fuente", "razon")}):
                shown["fuente"], shown["razon"] = None, None
            self.emit({"type": "idea", "attempt": self.attempt, "index": self.ideas, **shown})

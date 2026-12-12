"""Lexical faithfulness check: content words of the public text that have no support in the report.

It is a screening aid, not a verdict: a flagged word may be a fair paraphrase. Words are compared by a
short accent-free stem, and marketing glue (calls to action, pronouns, generic verbs) is ignored.

Usage (bank audit): python -m marketing_model.faithfulness
"""

from __future__ import annotations

import re
import unicodedata

from marketing_model.validators import public_text

WORD = re.compile(r"[a-záéíóúüñ0-9]+", re.IGNORECASE)
STEM = 5

STOPWORDS = set("""
a al algo ante antes asi aun aunque bajo bien cada como con contra cual cuales cuando cuanto de del
desde donde dos durante e el ella ellas ellos en entre era es esa ese eso esta este esto estos estas
fue ha hace hacia han hasta hay la las le les lo los mas me mi mis mucho muy nada ni no nos nuestra
nuestras nuestro nuestros o otra otro para pero poco por porque que quien se sea segun ser si sin
sobre solo su sus tambien tan tanto te ti tiene tienen todo todos toda todas tu tus un una uno unos
unas y ya yo hoy aqui asi cual vez veces mismo misma cosa cosas tres cuatro cinco uno
""".split())

# Words any post may use without the report backing them: CTAs, brand, glue verbs and nouns.
GLUE = set("""
corall conversemos escribenos cuentanos conoce conocer mas quieres quiere puedes puede pueden
saber hacer hacemos hicimos tenemos tener logramos ayudamos ayuda entregamos desarrollamos
creamos presentamos compartimos lanzamos implementamos equipo empresa empresas negocio negocios
cliente clientes trabajo dia dias semana semanas mes meses ano anos nuevo nueva nuevos nuevas
mejor mejora mejorar menos mas gran grande facil rapido simple claro clave claves forma manera
paso pasos caso casos idea ideas proyecto proyectos solucion soluciones tecnologia innovacion
resultado resultados dato datos tiempo listo lista ahora siempre real reales primera primer
tuyo tuya suyo suya cual cuales pregunta preguntas cuenta mensaje directo region
""".split())


def plain(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in nfkd if not unicodedata.combining(c))


def stems(text: str) -> set[str]:
    return {w[:STEM] for w in WORD.findall(plain(text)) if w not in STOPWORDS and w not in GLUE}


def unsupported(report: str, texts: list[str]) -> list[str]:
    """Content words of `texts` whose stem never appears in `report`, in order of first use."""
    src = stems(report)
    seen, out = set(), []
    for t in texts:
        for w in WORD.findall(plain(t)):
            if w in STOPWORDS or w in GLUE or len(w) < 3 or w.isdigit():
                continue
            s = w[:STEM]
            if s not in src and s not in seen:
                seen.add(s)
                out.append(w)
    return out


def unsupported_in_proposal(source: str, proposal: dict) -> list[str]:
    """`source` is the whole model input (brand kit + report): the kit backs claims about CorAll."""
    return unsupported(source, public_text(proposal))


def card_texts(card: dict) -> list[str]:
    out = [card["li"], card["fb"], card["ig"], card["tit"], card.get("dato") or ""]
    out += [v for _, v in card["tt"]]
    out += [f"{a} {b}" for a, b in card["bul"]]
    return out


def main() -> None:
    import sys

    from marketing_model.brand import load_brand, short_kit
    from marketing_model.generate.bank import CARDS

    sys.stdout.reconfigure(encoding="utf-8")
    kit = short_kit(load_brand())
    total = 0
    for card in CARDS:
        words = unsupported(card["det"] + "\n" + kit, card_texts(card))
        total += len(words)
        print(f"{card['id']}\t{len(words)}\t{' '.join(words)}")
    print(f"# {len(CARDS)} cards, {total / len(CARDS):.1f} unsupported words per card")


if __name__ == "__main__":
    main()

"""Locate charts by printed labels, then compare complete PDF pages at 144 dpi."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

evidence = Path(sys.argv[1])
charts = [
    ("runtime", "Agent loop runtime", "fa:fa-robot Agent loop runtime", "f544 f07c f0ae f061 f02d f121 f492 f059 f071 f00c f05e f187 f201"),
    ("review", "Merge / deploy", "fa:fa-user-gear Architects", "f4fe f24e f544 f492 e13c f4fc f135"),
    ("validation", "Merge eligible", "fa:fa-code Agent change", "f121 e2ca f126 f0c3 f390 f3ed f058"),
    ("topology", "Refactor agent", "fa:fa-inbox Backlog", "f01c f121 f0c3 f51a f02d f132 f492 f4fc"),
    ("sequence", "Async review / governance", "sequenceDiagram", ""),
]


def pages(pdf):
    return subprocess.check_output(["pdftotext", "-layout", pdf, "-"]).decode().rstrip("\f").split("\f")


def locate(texts, anchor):
    hits = [i for i, text in enumerate(texts, 1) if anchor in text]
    if len(hits) != 1:
        raise ValueError(f"{anchor!r} appears on pages {hits}")
    return hits[0]


def glyphs(text):
    return [f"{ord(c):x}" for c in text if 0xe000 <= ord(c) <= 0xf8ff]


def sample(pdf, number, label):
    base = ["pdftoppm", "-r", "144", "-f", str(number), "-l", str(number), "-singlefile"]
    pixels = subprocess.check_output([*base, pdf])
    subprocess.run([*base, "-png", pdf, evidence / label], check=True)
    return hashlib.sha256(pixels).hexdigest()


historical = sample(Path(__file__).with_name("ready-page-3.pdf"), 1, "historical")
result = {}
for theme in ["light", "dark"]:
    conditions = ["ordinary-ready", "candidate-immediate", "ordinary-immediate"]
    pdfs = [evidence / f"{theme}-{condition}.pdf" for condition in conditions]
    ready, candidate, ordinary = map(pages, pdfs)
    if len(ready) != len(candidate):
        raise ValueError(f"{theme} page counts differ: {len(ready)} vs {len(candidate)}")
    for chart, anchor, fallback, expected in charts:
        locations = [locate(ready, anchor), locate(candidate, anchor), locate(ordinary, fallback)]
        rasters = [sample(pdf, page, f"{theme}-{chart}-{condition}") for pdf, page, condition in zip(pdfs, locations, conditions)]
        icons = [glyphs(texts[n-1]) for texts, n in zip([ready, candidate, ordinary], locations)]
        match = (locations[0] == locations[1] and rasters[0] == rasters[1] != rasters[2]
                 and icons[0] == icons[1] == expected.split() and not icons[2])
        if theme == "light" and chart == "runtime":
            match = match and rasters[0] == historical
        result[f"{theme}-{chart}"] = dict(pages=locations, raster=rasters, icons=icons, match=match)

(evidence / "comparison.json").write_text(json.dumps(result, indent=2))
summary = {key: {"pages": r["pages"], "icons": len(r["icons"][1]), "match": r["match"]} for key, r in result.items()}
print("::notice title=Hosted chart PDF matrix::" + json.dumps(summary))
sys.exit(0 if all(r["match"] for r in result.values()) else 1)

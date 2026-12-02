"""Render the same chart page from each PDF with one Poppler installation."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

evidence = Path(sys.argv[1])
reference = Path(__file__).with_name("ready-page-3.pdf")
samples = {}
for name, pdf, page in [
    ("historical", reference, "1"),
    ("ordinary-ready", evidence / "ordinary-ready.pdf", "3"),
    ("ordinary-immediate", evidence / "ordinary-immediate.pdf", "3"),
    ("candidate-immediate", evidence / "candidate-immediate.pdf", "3"),
]:
    subprocess.run(["pdftoppm", "-r", "144", "-f", page, "-l", page, "-singlefile",
                    str(pdf), str(evidence / name)], check=True)
    raster = (evidence / (name + ".ppm")).read_bytes()
    text = subprocess.check_output(["pdftotext", "-f", page, "-l", page, str(pdf), "-"]).decode()
    icons = [hex(ord(c)) for c in text if 0xe000 <= ord(c) <= 0xf8ff]
    samples[name] = {"raster": hashlib.sha256(raster).hexdigest(), "icons": icons}
    subprocess.run(["pdftoppm", "-png", "-r", "144", "-f", page, "-l", page, "-singlefile",
                    str(pdf), str(evidence / name)], check=True)
result = {"samples": samples, "match": samples["candidate-immediate"] == samples["historical"] == samples["ordinary-ready"]
          and len(samples["historical"]["icons"]) == 13}
(evidence / "comparison.json").write_text(json.dumps(result, indent=2))
print("::notice title=Hosted chart PDF comparison::" + json.dumps(result))

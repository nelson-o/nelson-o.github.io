"""Check observations against a separately written dispatch sheet, never the page code."""
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

if not __debug__:
    raise RuntimeError("Run without -O so assertions are enabled")

before = {"A17": "Expected 9 Jan 2027", "B42": "Expected 10 Jan 2027"}
after = {"B42": "Expected 11 Jan 2027", "A17": "Delivered 9 Jan 2027"}
# After Refresh, which accessible facts should the interventions have corrupted?
faults = {
    "plain": set(), "split": set(), "short": {"A17"}, "status": {"A17"},
    "date": {"B42"}, "conflict": {"A17"}, "crossed": {"A17", "B42"}, "visible": {"A17"},
}
counts = defaultdict(Counter)
order = []
fact_pattern = re.compile(r"(Expected|Delivered) (\d{1,2}) Jan 2027")


def read_rows(observation, expected):
    assert [r["id"] for r in observation["rows"]] == list(expected)
    assert re.fullmatch("[a-f0-9]{64}", observation["rgb"])
    return {r["id"]: r for r in observation["rows"]}


def correct(row, parcel, expected):
    # This fixture allows either placement. It promises one unambiguous fact.
    label = "Track " + parcel
    if row["role"] != "button" or not row["name"].startswith(label):
        return False
    supplied = [s.strip() for s in [row["name"][len(label):], row["description"]] if s.strip()]
    if len(supplied) != 1:
        return False
    parsed = fact_pattern.fullmatch(supplied[0])
    return bool(parsed and parsed.groups() == fact_pattern.fullmatch(expected).groups())


def shown(row, parcel, fact):
    return row["visible"].splitlines() == ["Track " + parcel, fact]


def score(rule, passed, healthy):
    outcome = ("pass" if passed else "false failure") if healthy else (
        "false pass" if passed else "reject")
    counts[rule][outcome] += 1


assert len(sys.argv) == 3
for replay, path in enumerate(sys.argv[1:]):
    records = [json.loads(line) for line in Path(path).read_text().splitlines()]
    sequence = [(r["round"], r["mode"]) for r in records]
    assert Counter(sequence) == Counter((i, mode) for i in range(4) for mode in faults)
    if replay:
        assert sequence == order[::-1]
    order = sequence
    for r in records:
        assert r["replay"] is bool(replay)
        assert r["versions"] == dict(node="v24.19.0", playwright="1.59.1",
                                    chromium="147.0.7727.15", sharp="0.34.5")
        assert r["viewport"] == dict(width=390, height=700)
        for parcel, row in read_rows(r["before"], before).items():
            assert correct(row, parcel, before[parcel]) and shown(row, parcel, before[parcel])
        mode = r["mode"]
        healthy = mode in ("plain", "split")
        rows = read_rows(r["after"], after)
        control = next(c["after"] for c in records
                       if c["round"] == r["round"] and c["mode"] == "plain")
        pixels = all(control[k] == r["after"][k] for k in ("size", "rgb"))
        visible = all(shown(rows[k], k, v) for k, v in after.items())
        assert pixels == visible == (mode != "visible")
        full = {k: rows[k]["name"] + " " + rows[k]["description"] for k in rows}
        wrong = {k for k, v in after.items() if not correct(rows[k], k, v)}
        assert wrong == faults[mode], (mode, wrong)
        score("same pixels", pixels, healthy)
        score("visible fields", visible, healthy)
        score("both named", all(x["name"].strip() for x in rows.values()), healthy)
        score("both facts anywhere", all(v in " ".join(full.values()) for v in after.values()), healthy)
        score("full name only", all(rows[k]["name"] == "Track " + k + " " + v
                                   for k, v in after.items()), healthy)
        score("fact present per ID", all(v in full[k] for k, v in after.items()), healthy)
        score("one exact fact per ID", not wrong, healthy)

for name, row in counts.items():
    print(name, *(f"{key}={row[key]}" for key in ("pass", "reject", "false pass", "false failure")))

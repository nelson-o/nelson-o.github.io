"""Score against the planted variants, never against a class on the fixture."""
import json
import sys
from collections import Counter, defaultdict
from itertools import pairwise

if not __debug__:
    raise RuntimeError("Run without -O so assertions are active")

variants = {"seat", "tint", "wrapper", "still", "script", "cached", "late"}
expected = {(r, mode, path) for r in range(5)
            for mode in variants for path in ["startup", "switch"]}
expected.update((r, "still", "normal") for r in range(5))
header, *records = map(json.loads, open(sys.argv[1]))
print(header)
assert len(records) == len(expected)
assert {(x["round"], x["mode"], x["path"]) for x in records} == expected
scores = defaultdict(Counter)
counts = Counter()
gaps, sizes, late = [], [], []
for x in records:
    mode, path = x["mode"], x["path"]
    assert x["trusted"] and x["initial"] == (path == "startup")
    assert x["reduce"] == (path != "normal")
    assert (x["marked"], x["status"], x["color"]) == (["B7"], "Your seat is B7", "rgb(255, 215, 0)")
    frames = x["frames"]
    sizes.append(len(frames))
    times = [0] + [frame[0] for frame in frames]
    assert times[-2] < 900 <= times[-1]
    intervals = [b-a for a, b in pairwise(times)]
    assert min(intervals) >= 0
    gaps.extend(intervals)
    excursion = [abs(top-x["before"]) for _, top, _, _ in frames]
    if max(intervals) > 50:
        print("inconclusive", x["round"], mode, path, round(max(intervals), 1))
        counts["skipped " + path] += 1
        continue
    counts[mode + "/" + path] += 1
    if path == "normal":
        assert 31.99 <= max(excursion) <= 32.01 and excursion[-1] <= 0.5
        continue
    good = mode in {"tint", "still"} or (mode == "cached" and path == "startup")
    counts["healthy" if good else "faulty"] += 1
    if mode == "late":
        late.append(next(t for (t, *_), d in zip(frames, excursion) if d > 0.5))
    checks = {
        "preference and seat": x["reduce"],
        "last position": excursion[-1] <= 0.5,
        "no CSS animation name on B7": all(f[2] == "none" for f in frames),
        "empty document animation list": all(f[3] == 0 for f in frames),
        "first 300 ms": all(d <= 0.5 for (t, *_), d in zip(frames, excursion) if t <= 300),
        "whole trace": max(excursion) <= 0.5,
    }
    for key, passes in checks.items():
        scores[key]["false pass" if passes else "false fail"] += int(passes != good)
    if not good:
        assert 31.99 <= max(excursion) <= 32.01, "missing positive motion control"
    else:
        assert max(excursion) < 0.01, "unexpected motion"
assert all(counts[m + "/" + p] >= 2 for _, m, p in expected), "insufficient repeated controls"
print(counts)
for key, score in scores.items():
    print(key, "false passes", score["false pass"], "false failures", score["false fail"])
print("samples per visit", min(sizes), max(sizes), "largest gap ms", round(max(gaps), 1))
print("late first crossing ms", min(late), max(late))

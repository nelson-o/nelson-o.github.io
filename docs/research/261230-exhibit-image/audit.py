"""Score first visits against the gallery design. Report warm behavior separately."""
from collections import Counter
import json
import sys

if not __debug__:
    raise RuntimeError("Assertions are required")
header, *records = map(json.loads, open(sys.argv[1]))
files = header["manifest"]
small, wide = "/small.png", "/wide.png"
print(header)
assert set(files) == {small, wide}
assert files[small]["bytes"] < files[wide]["bytes"]
for path, size in [(small, (320, 180)), (wide, (1280, 720))]:
    assert (files[path]["width"], files[path]["height"]) == size

# Declare the permitted body sequence separately from the producer. The two wide
# controls prevent a rule like "reject any use of wide.png" from looking good.
narrow = {"plain", "matched", "wrong", "fixed", "picture", "extra"}
pairs = {(390, mode) for mode in narrow} | {(1360, "picture"), (1360, "extra")}
assert len(records) == 64
assert {(r["round"], r["width"], r["mode"]) for r in records} == {
    (n, w, m) for n in range(8) for w, m in pairs
}
truth = Counter()
errors = Counter()
summary = Counter()
warm = Counter()
for record in records:
    w, mode = record["width"], record["mode"]
    target = wide if w == 1360 else small
    healthy = w == 1360 or mode in {"plain", "matched", "picture"}
    truth["healthy" if healthy else "faulty"] += 1
    assert [v["phase"] for v in record["visits"]] == ["cold", "warm"]
    for v in record["visits"]:
        assert v["dpr"] == 1 and v["current"] in files
        image = files[target]
        shape = v["box"] == [image["width"], image["height"]]
        pixels = v["rgb"] == image["rgb"]
        paths = sorted(e["path"] for e in v["entries"])
        assert paths and v["current"] in paths
        assert paths == sorted(e["path"] for e in v["responses"])
        for e in v["responses"]:
            assert e["status"] == 200 and e["bytes"] == files[e["path"]]["bytes"]
        for e in v["entries"]:
            assert e["encoded"] == files[e["path"]]["bytes"]
        sent = sorted(e["path"] for e in v["sent"])
        for e in v["sent"]:
            source = files[e["path"]]
            assert e["status"] == 200 and e["sha256"] == source["sha256"] and e["bytes"] == source["bytes"]
        summary[w, mode, v["phase"], v["current"], tuple(paths), sum(e["bytes"] for e in v["sent"])] += 1
        if v["phase"] == "warm":
            warm["pages"] += 1
            warm["entries"] += len(paths)
            warm["with wide entry"] += wide in paths
            warm["new image bodies"] += len(sent)
            assert shape and pixels and not sent
            assert all(e["transfer"] == 0 and e["delivery"] == "cache" for e in v["entries"])
            continue
        assert paths == sent
        assert all(e["transfer"] == e["encoded"] + 300 for e in v["entries"])
        checks = {
            "box": shape,
            "exact pixels": pixels,
            "currentSrc": v["current"] == target,
            "img initiator only": sorted(e["path"] for e in v["entries"] if e["initiator"] == "img") == [target],
            "never wide": wide not in paths,
            "all image responses": paths == [target],
        }
        for key, passed in checks.items():
            errors[key, "false pass" if passed else "false failure"] += int(passed != healthy)
        # A browser selecting differently may change the result. Print that
        # observation instead of asserting that a planted fault must reproduce.
for key, count in sorted(summary.items()):
    print(key, count)
print("cold", truth)
for key in checks:
    print(key, errors[key, "false pass"], errors[key, "false failure"])
print("warm", warm)

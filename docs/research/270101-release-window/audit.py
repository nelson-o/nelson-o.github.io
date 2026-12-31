"""Score the evidence without reading the schedule or server log in the rules."""
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

base = Path(__file__).parent
manifest = json.loads((base / 'manifest.json').read_text())
files = json.loads((base / 'editions.json').read_text())
paths = ['/build.json', '/', '/rooms.mjs', '/build.json']
for path in set(paths):
    assert len({manifest[v][path] for v in 'ABC'}) == 3
    for v in 'ABC':
        assert manifest[v][path] == hashlib.sha256(files[v][path].encode()).hexdigest()

# Independent labels for each scheduled visit and expected visible output.
cases = {
    'BBBB': ('target', 'Studio 7'),
    'BBBC': ('target', 'Studio 7'),
    'BAAB': ('other', 'Studio 4'),
    'BCCB': ('other', 'Studio 7'),
    'BABB': ('mixed', 'Studio 7'),
    'BBAB': ('mixed', 'Studio 4'),
    'BBCB': ('mixed', 'Studio 7'),
}


def checks(r):
    first = r['first'][:2] == [200, 'B']
    room = r['room'] == 'Studio 7'
    return {
        'before': first,
        'both probes': first and r['last'][:2] == [200, 'B'],
        'room': room,
        'page marker + room': r['meta'] == 'B' and room,
        'both bodies + room': r['html'] == manifest['B']['/']
        and r['code'] == manifest['B']['/rooms.mjs'] and room,
    }


def audit(path):
    header, *rows = map(json.loads, Path(path).read_text().splitlines())
    print(path, header)
    assert Counter((r['round'], r['plan']) for r in rows) == Counter(
        (i, p) for i in range(5) for p in cases)
    counts = Counter()
    scores = {}
    for row in rows:
        plan = row['plan']
        kind, room = cases[plan]
        counts[kind] += 1
        assert row['origin'] == [[p, v, manifest[v][p]] for p, v in zip(paths, plan)]
        assert row['responses'] == paths[1:3] and row['statuses'] == [200, 200]
        assert row['first'] == [200, plan[0], manifest[plan[0]][paths[0]]]
        assert row['last'] == [200, plan[3], manifest[plan[3]][paths[3]]]
        assert row['html'] == manifest[plan[1]]['/'] and row['meta'] == plan[1]
        assert row['code'] == manifest[plan[2]]['/rooms.mjs']
        assert row['room'] == room
        for rule, accepts in checks(row).items():
            score = scores.setdefault(rule, [0, 0])
            score[0] += accepts and kind != 'target'
            score[1] += not accepts and kind == 'target'
    print('controls', dict(counts))
    print('false attribution, missed target', scores)
    return scores


if __name__ == '__main__':
    assert sys.argv[1:] and __debug__
    results = [audit(arg) for arg in sys.argv[1:]]
    assert all(result == results[0] for result in results)

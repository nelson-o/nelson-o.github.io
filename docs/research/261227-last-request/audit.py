"""Audit JSONL only. Expected traffic is specified independently of the page."""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

if not __debug__:
    raise RuntimeError('Run with assertions enabled')

# POST bodies for the only optional path, before the click and after confirmation.
expected = {
    'fast': (['map-open', 'map-ready'], []),
    'guard': (['map-open'], []),
    'queued': (['map-open'], ['map-ready']),
    'repeat': (['map-open'], ['map-open']),
    'listener': (['map-open'], ['legend']),
}
rows = [json.loads(line) for line in Path(sys.argv[1]).read_text().splitlines()]
assert Counter((row['round'], row['mode']) for row in rows) == Counter(
    (n, mode) for n in range(6) for mode in expected)
scores = defaultdict(Counter)
for row in rows:
    mode, t = row['mode'], row['timeline']
    assert row['versions'] == dict(node='v24.19.0', chromium='147.0.7727.15', playwright='1.59.1')
    assert row['viewport'] == dict(width=390, height=640)
    before, after = expected[mode]
    healthy = not after

    def phase(tag):
        i, = [n for n, e in enumerate(t) if e[0] == tag]
        return i

    def score(rule, ok):
        key = ('pass' if healthy else 'miss') if ok else ('false alarm' if healthy else 'reject')
        scores[rule][key] += 1

    click, off, ready, legend, reload = map(phase, ['before-click', 'off', 'map-ready',
                                                  'legend-ready', 'reloaded'])
    assert t[0:2] == [['fresh', False, None, 'Off'], ['enabled', True, 'on', 'On']]
    assert 1 < click < off < ready < legend < reload == len(t) - 1
    assert t[off] == ['off', False, 'off', 'Saved off']
    assert t[reload] == ['reloaded', False, 'off', 'Off']
    issued = [(i, *e[1:]) for i, e in enumerate(t) if e[0] == 'issued']
    assert [item[1] for item in issued] == list(range(1, len(issued) + 1))
    assert all(method == 'POST' for _, _, method, _, _ in issued)
    # Compare server receipts in windows, never order two observers' callbacks by clock.
    for start, stop, plan in [(1, click, [('/stats', x) for x in before]),
                              (click, off, [('/choice', 'off')]),
                              (off, legend, [('/stats', x) for x in after]),
                              (legend, len(t), [])]:
        assert [(path, body) for i, _, _, path, body in issued if start < i < stop] == plan
        assert [(e[1], e[2]) for e in t[start+1:stop] if e[0] == 'received'] == plan
    assert sum(e[0] == 'response' for e in t) == sum(e[0] == 'finished' for e in t) == len(issued)
    finishes = []
    for i, rid, _, path, body in issued:
        response = t.index(['response', rid, 200])
        end = t.index(['finished', rid])
        assert i < response < end < legend
        if path == '/stats':
            finishes.append(end)
            if i < click:
                if mode == 'fast':
                    assert end < click
                else:
                    assert off < phase('release') < response
            else:
                assert phase('release') < i
                assert (i > ready) == (mode == 'listener')
    pre = [b for i, _, _, path, b in issued if path == '/stats' and i < click]
    post = [(i, b) for i, _, _, path, b in issued if path == '/stats' and i > off]
    score('UI and stored off', not t[off][1] and t[reload][2] == 'off')
    score('no POST from click', not any(i > click for i, *_ in issued))
    score('no optional finish after off', not any(i > off for i in finishes))
    score('no unfamiliar optional body after off', all(b in pre for _, b in post))
    score('no optional start through map ready', not any(i < ready for i, _ in post))
    score('no optional start through reload', not post)

for rule, counts in scores.items():
    print(rule, *(f'{k}={counts[k]}' for k in ['pass', 'reject', 'miss', 'false alarm']))

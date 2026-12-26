"""Recompute the verdicts without importing the driver or page."""
from collections import Counter, defaultdict
from itertools import product
from pathlib import Path
import json
import re
import sys

if not __debug__:
    raise RuntimeError('Assertions must be enabled')

# Authored test plan. A fixed width and height work at the initial size.
good = {'small': {'wrap', 'stack', 'wide', 'short', 'tail'}, 'large': {'wrap', 'stack'}}
modes = ['wrap', 'stack', 'wide', 'short', 'tail', 'cover']
leads = {'en': 'Last entry at', 'fr': 'Dernière entrée à'}
scores = defaultdict(Counter)


def contains(outer, inner):
    a, b, c, d = outer
    x, y, xx, yy = inner
    return a <= x < xx <= c and b <= y < yy <= d


def score(rule, result, expected):
    scores[rule]['accept' if result and expected else 'miss' if result else
                 'reject' if not expected else 'false alarm'] += 1


records = [json.loads(line) for line in Path(sys.argv[1]).read_text().splitlines()]
assert Counter((r['round'], r['key']) for r in records) == Counter(
    (n, mode + '-' + lang) for n, mode, lang in product(range(3), modes, leads))
for r in records:
    assert r['versions'] == {'node': 'v24.19.0', 'playwright': '1.59.1',
                             'sharp': '0.34.5', 'chromium': '147.0.7727.15'}
    assert r['viewport'] == {'width': 390, 'height': 480}
    mode, lang = r['key'].split('-')
    for state, size in [('small', '16px'), ('large', '32px')]:
        obs = r[state]
        expected = mode in good[state]
        assert obs['lead'] == leads[lang] and obs['time'] == '18:45' and obs['font'] == size
        assert obs['fragments'] and all(contains([0, 0, 390, 480], f) for f in obs['fragments'])
        own = all(contains(obs['box'], f) for f in obs['fragments'])
        fits = all(contains(box, f) for _, box in obs['clips'] for f in obs['fragments'])
        actual, reference = obs['pixels']
        assert 0 <= actual <= reference and reference > 0
        a, b = obs['hashes']
        assert all(re.fullmatch('[0-9a-f]{64}', h) for h in [a, b])
        painted = (a == b and actual == reference)
        assert painted == expected, (r['key'], state, actual, reference)
        score('page width', obs['page'][0] <= obs['page'][1], expected)
        score('visible and exact DOM time', obs['visible'] and obs['time'] == '18:45', expected)
        score('range inside time box', own, expected)
        score('range inside all clipping boxes', fits, expected)
        score('matching pixel masks', painted, expected)

for rule, counts in scores.items():
    print(rule, *(f'{k}={counts[k]}' for k in ['accept', 'reject', 'miss', 'false alarm']))

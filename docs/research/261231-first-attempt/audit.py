"""Independent expectations for the two launches of each policy."""
import json
import sys
from collections import Counter, defaultdict

expected = {
    'plain': (200, False, 'BUTTON', True),
    'slow': (200, False, 'BUTTON', True),
    'busy': (503, True, 'BUTTON', False),
    'locked': (200, True, 'BUTTON', False),
    'cover': (200, False, 'DIV', False),
}
retry, failure = 'on-first-retry', 'retain-on-failure'
records = defaultdict(list)
for line in open(sys.argv[1]):
    row = json.loads(line)
    records[row['batch'], row['policy'], row['case']].append(row)
assert len(records) == 60
for batch in [1, 2]:
    for policy in [retry, failure]:
        counts = Counter()
        for n in range(3):
            for mode in expected:
                visits = records[batch, policy, f'{n}-{mode}']
                healthy = expected[mode][-1]
                assert len(visits) == (1 if healthy else 2)
                assert len({v['worker'] for v in visits}) == len(visits)
                counts['first pass' if healthy else 'recovered'] += 1
                for i, v in enumerate(visits):
                    status, disabled, hit, success = expected['plain' if i else mode]
                    assert v['attempt'] == i and not v['errors']
                    assert v['outcome'] == ('expected' if healthy else 'flaky')
                    assert v['status'] == ('passed' if success else 'failed')
                    assert v['events'] == ['request', status, 'requestfinished']
                    assert v['before']['text'] == ''
                    assert v['after'] == dict(disabled=disabled, center=hit,
                                             text='Gallery 14' if success else '')
                    if success:
                        assert v['click'] == 'returned'
                    else:
                        assert 'locator.click: Timeout 1000ms exceeded' in v['click']
                        assert v['before'] == v['after']
                    keep = i == 1 if policy == retry else not success
                    if keep:
                        hints = [] if success else ['element is not enabled' if disabled
                                                    else '<div></div> intercepts pointer events']
                        assert v['trace'] == dict(statuses=[status], clickError=not success, hints=hints)
                        counts['retry trace' if i else 'first failure trace'] += 1
                        counts['503 in trace'] += status == 503
                    else:
                        assert v['trace'] is None
                    counts['503 observed'] += status == 503
                    counts['attempts'] += 1
        print(batch, policy, dict(counts))

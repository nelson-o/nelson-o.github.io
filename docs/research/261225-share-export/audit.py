"""Audit completed downloads without loading the producer or driver."""
import base64
import csv
import hashlib
import io
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

if not __debug__:
    raise RuntimeError("Run without -O. This audit uses assertions.")

# Independent acceptance examples. ID is text, money is integer cents.
TRAIN = ('01', '2027-02-03', 'A', 'train', 18000, 4500)
FERRY = ('02', '2027-02-03', 'A', 'ferry', 18000, 9000)
BUS = ('03', '2027-02-17', 'B', 'bus', 6000, 3000)
METRO = ('04', '2027-03-02', 'B', 'metro', 8000, 4000)
EXPECTED = [TRAIN, FERRY, BUS, METRO]
HEADER = ['id', 'day', 'payer', 'item', 'cost_cents', 'share_cents']
# Confirm the intervention actually reached the bytes. Never feed this to the checks.
CHANGES = {
    'original': ([], []), 'reordered': ([], []),
    'drop': ([METRO], []),
    'month': ([TRAIN], [('01', '2027-03-03', 'A', 'train', 18000, 4500)]),
    'swap': ([TRAIN, FERRY], [('01', '2027-02-03', 'A', 'train', 18000, 9000),
                            ('02', '2027-02-03', 'A', 'ferry', 18000, 4500)]),
    'day': ([TRAIN], [('01', '2027-02-04', 'A', 'train', 18000, 4500)]),
    'duplicate': ([FERRY], [('01', '2027-02-03', 'A', 'ferry', 18000, 9000)]),
    'item': ([TRAIN], [('01', '2027-02-03', 'A', 'bus', 18000, 4500)])
}


def parse(data):
    reader = csv.reader(io.StringIO(data.decode('utf-8'), newline=''), strict=True)
    if next(reader, None) != HEADER:
        raise ValueError('Unexpected header')
    rows = []
    for key, day, payer, item, cost, share in reader:
        if date.fromisoformat(day).isoformat() != day:
            raise ValueError('Expected YYYY-MM-DD')
        if not all(re.fullmatch('[0-9]+', x) for x in (cost, share)):
            raise ValueError('Expected nonnegative integer cents')
        rows.append((key, day, payer, item, int(cost), int(share)))
    return rows


def totals(rows, group):
    sums = {}
    for row in rows:
        key = group(row)
        cost, share = sums.get(key, (0, 0))
        sums[key] = cost + row[4], share + row[5]
    return sums


def decisions(record, data, rows, snapshot):
    groups = {'file': lambda r: None, 'month+payer': lambda r: (r[1][:7], r[2])}
    checks = {'event': record['events'] > 0}
    for name, group in groups.items():
        checks[name] = totals(rows, group) == totals(EXPECTED, group)
    unique = len({r[0] for r in rows}) == len(rows)
    checks['ID+money'] = unique and Counter((r[0], *r[4:]) for r in rows) == Counter(
        (r[0], *r[4:]) for r in EXPECTED)
    checks['snapshot'] = data == snapshot
    checks['all fields'] = unique and Counter(rows) == Counter(EXPECTED)
    return checks


def audit(path):
    records = [json.loads(line) for line in Path(path).read_text().splitlines()]
    assert len(records) == 64
    # A deliberately order-sensitive alternative, frozen from the first healthy file.
    snapshot = base64.b64decode(json.loads(Path(__file__).with_name('first.jsonl')
                                          .read_text().splitlines()[0])['base64'])
    assert parse(snapshot) == EXPECTED
    seen = set()
    errors = {}
    for index, record in enumerate(records):
        name = record['scenario']
        assert not record.get('inconclusive') and record['failure'] is None
        assert record['file'] == 'outings.csv' and record['events'] == 1
        assert (record['round'], record['position']) == divmod(index, 8)
        seen.add((record['round'], name))
        seen.add((name, record['position']))
        data = base64.b64decode(record['base64'], validate=True)
        assert len(data) == record['length']
        assert hashlib.sha256(data).hexdigest() == record['sha256']
        rows = parse(data)
        removed, added = CHANGES[name]
        assert Counter(EXPECTED) - Counter(rows) == Counter(removed)
        assert Counter(rows) - Counter(EXPECTED) == Counter(added)
        if name == 'reordered':
            assert rows == EXPECTED[::-1]
        good = name in ('original', 'reordered')
        for rule, passed in decisions(record, data, rows, snapshot).items():
            misses = errors.setdefault(rule, [Counter(), Counter()])
            if passed != good:
                misses[int(good)][name] += 1
    assert len(seen) == 128
    print(path, 'false passes / 48, false failures / 16')
    for rule, (fp, ff) in errors.items():
        print(rule, fp.total(), ff.total(), dict(fp), dict(ff))


if __name__ == '__main__':
    for filename in sys.argv[1:] or ['first.jsonl', 'replay.jsonl']:
        audit(filename)

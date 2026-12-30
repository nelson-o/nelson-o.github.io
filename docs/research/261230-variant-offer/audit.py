"""Small, independent contract for the two public test URLs. No network or JS imports."""
from collections import Counter
from decimal import Decimal
from hashlib import sha256
from html.parser import HTMLParser
import json
import sys

if not __debug__:
    raise RuntimeError("Assertions must be enabled")

# Separately specified by URL. Amounts are exact decimals in major currency units.
catalog = {
    '/lantern?size=small': ('LN-S', 'Small', '38.00', 'USD', 'In stock', 'InStock'),
    '/lantern?size=large': ('LN-L', 'Large', '67.50', 'CAD', 'Out of stock', 'OutOfStock'),
}
good = {'plain', 'reordered'}
swaps = {'sku', 'offers', 'price', 'priceCurrency', 'availability'}
modes = good | swaps | {'repair', 'regress', 'missing', 'malformed'}


class Source(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.active = False
        self.blocks = []
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag == 'script' and dict(attrs).get('type') == 'application/ld+json':
            self.active = True
            self.blocks.append('')

    def handle_data(self, data):
        if self.active:
            self.blocks[-1] += data

    def handle_endtag(self, tag):
        if tag == 'script':
            self.active = False


def extract(blocks):
    if not blocks:
        return 'missing', []
    assert len(blocks) == 1
    try:
        group = json.loads(blocks[0], parse_float=Decimal)
    except json.JSONDecodeError:
        return 'malformed', []
    # A local shape test, deliberately not a general JSON-LD processor.
    assert group['@context'] == 'https://schema.org' and group['@type'] == 'ProductGroup'
    assert group['productGroupID'] == 'DUNE' and len(group['hasVariant']) == 2
    rows = []
    for product in group['hasVariant']:
        offer = product['offers']
        assert product['@type'] == 'Product' and offer['@type'] == 'Offer'
        row = (product['sku'], product['size'], offer['url'], Decimal(offer['price']),
               offer['priceCurrency'], offer['availability'])
        assert all(row)
        rows.append(row)
    return 'shaped', rows


def columns(rows):
    return [Counter(col) for col in zip(*rows)]


def exact(rows, target):
    return [row for row in rows if row[0] == target[0]] == [target]


def audit(filename):
    header, *data = map(json.loads, open(filename))
    origin = header['origin']
    expected = {p: (sku, size, origin+p, Decimal(price), currency, 'https://schema.org/'+stock)
                for p, (sku, size, price, currency, _, stock) in catalog.items()}
    bodies = {d['sha256']: d['body'] for d in data if 'sha256' in d}
    for key, value in bodies.items():
        assert sha256(value.encode()).hexdigest() == key
    results = [d for d in data if 'round' in d]
    assert len(results) == 110
    assert {(r['mode'], r['path'], r['round']) for r in results} == {
        (m, p, i) for m in modes for p in catalog for i in range(5)}
    totals, errors = Counter(), Counter()
    for r in results:
        mode, path = r['mode'], r['path']
        target = expected[path]
        sku, size, amount, currency, label, _ = catalog[path]
        ui = r['ui'] == dict(title='Dune Lantern', size=size, href=path,
                             lines=[sku, currency+' '+amount, label])
        source, before = extract(Source(bodies[r['html']]).blocks)
        dom, after = extract([bodies[h] for h in r['dom']])
        correct = mode in good
        a, b = exact(before, target), exact(after, target)
        # Independent mutation checks. Preserve the identity of every planted difference.
        assert ui and source == dom == (mode if mode in {'missing','malformed'} else 'shaped')
        assert a == (correct or mode == 'regress') and b == (correct or mode == 'repair')
        if source == 'shaped':
            for rows, ok in [(before, a), (after, b)]:
                assert columns(rows) == columns(expected.values())
                by_size = next(row for row in rows if row[1] == size)
                diff = {i for i in range(6) if by_size[i] != target[i]}
                assert diff == (set() if ok else {'sku': {0}, 'price': {3}, 'priceCurrency': {4},
                    'availability': {5}}.get(mode, {2, 3, 4, 5}))
        totals['healthy' if correct else 'faulty'] += 1
        totals[source] += 1
        checks = {
            'visible only': ui,
            'both shaped': source == dom == 'shaped',
            'same values per field': columns(before) == columns(after) == columns(expected.values()),
            'first product in both': before[:1] == after[:1] == [target],
            'exact source': a,
            'exact final': b,
            'exact both plus visible': a and b and ui,
        }
        for rule, accepted in checks.items():
            errors[rule, 'false pass' if accepted else 'false failure'] += int(accepted != correct)
    print(filename, totals)
    for rule in checks:
        print(rule, errors[rule, 'false pass'], errors[rule, 'false failure'])


for file in sys.argv[1:]:
    audit(file)

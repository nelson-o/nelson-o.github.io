"""Keep attempt evidence, excluding absolute paths, port numbers and image data."""
import base64
import json
import sys
from urllib.parse import urlsplit
from zipfile import ZipFile


def inspect(path):
    with ZipFile(path) as trace:
        def entries(suffix):
            return [json.loads(line) for name in trace.namelist() if name.endswith(suffix)
                    for line in trace.read(name).splitlines()]
        statuses = [event['snapshot']['response']['status'] for event in entries('.network')
                    if event['type'] == 'resource-snapshot'
                    and urlsplit(event['snapshot']['request']['url']).path == '/guide']
        actions = entries('-trace.trace')
        call, = [e['callId'] for e in actions if e.get('method') == 'click' and e['type'] == 'before']
        end, = [e for e in actions if e['type'] == 'after' and e['callId'] == call]
        lines = [e['message'].strip() for e in actions if e['type'] == 'log'
                 and e['callId'] == call]
        hints = sorted({line for line in lines if 'is not enabled' in line
                        or 'intercepts pointer events' in line})
        return dict(statuses=statuses, clickError=bool(end.get('error')), hints=hints)


report = json.load(open(sys.argv[1]))
assert not report['errors']
for spec in report['suites'][0]['specs']:
    test, = spec['tests']
    for result in test['results']:
        files = {a['name']: a for a in result['attachments']}
        event = json.loads(base64.b64decode(files['observed']['body']))
        trace = inspect(files['trace']['path']) if 'trace' in files else None
        print(json.dumps(dict(batch=int(sys.argv[2]), policy=sys.argv[3], case=spec['title'],
                              outcome=test['status'], attempt=result['retry'], status=result['status'],
                              worker=result['workerIndex'], ms=result['duration'], trace=trace, **event)))

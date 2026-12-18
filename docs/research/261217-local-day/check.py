"""Cross-check the fixture's hand-written 2024 offsets with Python's zoneinfo."""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

record = json.loads(Path("browser-17.json").read_text())
zones = [ZoneInfo(name) for name in record["zones"]]
for stamp, i, expected in record["controls"]:
    assert datetime.fromisoformat(stamp).astimezone(zones[i]).date().isoformat() == expected
start = datetime(2024, 1, 1, tzinfo=timezone.utc)
spring = datetime(2024, 3, 10, 7, tzinfo=timezone.utc)
fall = datetime(2024, 11, 3, 6, tzinfo=timezone.utc)
for width in [1, 4]:
    for k in range(4096):
        instant = start + timedelta(milliseconds=k * 366 * 86400000 // 4096)
        i = k % width
        minutes = [-240 if spring <= instant < fall else -300, 480, 345, 840][i]
        local = instant.astimezone(zones[i])
        assert local.utcoffset() == timedelta(minutes=minutes)
        assert local.date() == (instant + timedelta(minutes=minutes)).date()
print("17 controls and 8192 row positions agree")

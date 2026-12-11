"""An in-memory release pointer. Run with python3 check.py. No network or credentials."""
import hashlib
import sqlite3
from dataclasses import dataclass

def digest(data):
    return hashlib.sha256(data).hexdigest()

@dataclass(frozen=True)
class Approval:
    target: str
    producer: str
    subject: str
    predecessor: str
    generation: int

bundle = b"staging-approved bundle"
approval = Approval("storefront/prod", "build-417/1", digest(bundle), digest(b"old"), 9)

def target():
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE live (name TEXT PRIMARY KEY, subject TEXT, generation INTEGER)")
    db.execute("INSERT INTO live VALUES (?, ?, ?)", (approval.target, approval.predecessor, 9))
    return db

def promote(db, destination, producer, data):
    # The approval and producer identity are trusted fixture inputs, not attestations.
    if destination != approval.target or producer != approval.producer:
        return "identity mismatch"
    if data is None or digest(data) != approval.subject:
        return "bundle unavailable or changed"
    with db:
        changed = db.execute(
            "UPDATE live SET subject=?, generation=generation+1 "
            "WHERE name=? AND subject=? AND generation=?",
            (approval.subject, destination, approval.predecessor, approval.generation),
        ).rowcount
        if changed:
            return "applied"
        current = db.execute("SELECT subject FROM live WHERE name=?", (destination,)).fetchone()
        if current == (approval.subject,):
            return "reconcile receipt and check health"
        return "stop and reconcile target"

def attempt(db, **overrides):
    args = dict(destination=approval.target, producer=approval.producer, data=bundle)
    return promote(db, **(args | overrides))

def state(db):
    return db.execute("SELECT * FROM live").fetchall()

db = target()
assert attempt(db) == "applied"  # Discard this reply to model a lost acknowledgement.
after = state(db)
assert attempt(db) == "reconcile receipt and check health" and state(db) == after
print("Applied once; lost acknowledgement and retry preserved generation 10.")
for args in (dict(data=None), dict(data=b"rebuilt"), dict(producer="build-417/2"),
             dict(destination="storefront/test")):
    db = target()
    before = state(db)
    assert attempt(db, **args) in ("identity mismatch", "bundle unavailable or changed")
    assert before == state(db)
db = target()
for change in ("UPDATE live SET subject='another',generation=10",
               "DELETE FROM live"):
    db.execute(change)
    before = state(db)
    assert attempt(db) == "stop and reconcile target" and state(db) == before
print("Missing/changed bytes, wrong producer/target, intervening release and absent target all stopped.")

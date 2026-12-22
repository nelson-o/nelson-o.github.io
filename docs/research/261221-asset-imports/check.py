"""Run with Python 3.12, Node 24 and the isolated packages in README.md."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

modules = Path(sys.argv[1]).resolve()
deno = modules / "@deno/linux-x64-glibc/deno"
compilers = {"7.0.2": modules / "ts70/bin/tsc", "7.1.2": modules / "ts71/bin/tsc"}
env = dict(os.environ, NO_COLOR="1", DENO_NO_UPDATE_CHECK="1")
plain = 'declare module "*.txt" { const x: string; export default x; }'
qualified = """declare module "*.txt" with { type: "text" } {
  const x: string;
  export default x;
}
declare module "*.txt" with { type: "bytes" } {
  const x: Uint8Array;
  export default x;
}"""
options = {"target": "es2022", "module": "esnext", "moduleResolution": "bundler",
           "types": [], "strict": True, "noEmitOnError": True, "outDir": "dist"}
config = {"compilerOptions": options, "files": ["assets.d.ts", "main.ts"]}
text = "Café"
octets = "[67,97,102,195,169,10]"
trim = "item.trim()"
read_bytes = "JSON.stringify(Array.from(item.subarray(0)))"
# name, file, type, consumer, ordinary diagnostic, qualified diagnostic, Deno outcome
cases = [
    ("text", "card", "text", trim, None, None, text),
    ("bytes", "card", "bytes", read_bytes, "TS2339", None, octets),
    ("misuse", "card", "bytes", trim, None, "TS2339", "item.trim is not a function"),
    ("omitted", "card", "", trim, None, "TS2307", "Unknown module"),
    ("wrong", "card", "image", trim, None, "TS2307", 'type of "image" is unsupported'),
    ("typo", "crad", "text", trim, None, None, "Module not found"),
]


def run(cmd, cwd):
    r = subprocess.run(cmd, cwd=cwd, env=env, text=True, capture_output=True, timeout=45)
    return r.returncode, (r.stdout + r.stderr).strip().replace(cwd.as_uri(), "file:///fixture")


def load(root, entry, raw, expected):
    cmd = [deno, "run", "--no-check", "--no-config", "--cached-only"]
    if raw:
        cmd.append("--unstable-raw-imports")
    code, message = run([*cmd, entry], root)
    if expected in (text, octets):
        assert code == 0 and message == expected, (entry, code, message)
    else:
        assert code == 1 and expected in message, (entry, code, message)
    print("deno", entry, "raw" if raw else "default", code, message.splitlines()[0])


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp).resolve()
    env["DENO_DIR"] = str(root / "cache")
    for version, exe in compilers.items():
        assert run(["node", exe, "--version"], root) == (0, "Version " + version)
    code, version = run([deno, "--version"], root)
    assert code == 0 and version.startswith("deno 2.9.9 ")
    print(version)
    print("tsc", *compilers)
    (root / "tsconfig.json").write_text(json.dumps(config))
    asset = root / "card.txt"
    asset.write_bytes(b"Caf\xc3\xa9\n")
    variants = [("plain", plain), ("qualified", qualified), ("both", qualified + "\n" + plain)]
    for case, name, attr, expr, ordinary, exact, outcome in cases:
        suffix = ' with { type: "' + attr + '" }' if attr else ""
        source = f'import item from "./{name}.txt"{suffix};\nconsole.log({expr});\n'
        (root / "main.ts").write_text(source)
        print("\n" + case, source.strip().replace("\n", " "))
        for label, declaration in variants:
            (root / "assets.d.ts").write_text(declaration)
            for v, exe in compilers.items():
                if v == "7.0.2" and label == "both":
                    continue
                want = ordinary if label == "plain" else exact
                if label == "both" and case in ("omitted", "wrong"):
                    want = None
                if v == "7.0.2" and label == "qualified":
                    want = "TS1005"
                code, msg = run(["node", exe, "-p", ".", "--noEmit", "--pretty", "false"], root)
                diagnostics = re.findall(r"error (TS\d+):", msg)
                if want:
                    assert code != 0 and diagnostics and set(diagnostics) == {want}, msg
                    assert msg.startswith("assets.d.ts" if want == "TS1005" else "main.ts"), msg
                else:
                    assert code == 0 and not msg, msg
                print(v, label, code, msg.splitlines()[0] if msg else "OK")
        default = 'type of "bytes" is unsupported' if attr == "bytes" else outcome
        load(root, "main.ts", False, default)
        load(root, "main.ts", True, outcome)
        if case == "text":
            (root / "assets.d.ts").write_text(qualified)
            assert run(["node", compilers["7.1.2"], "-p", "."], root) == (0, "")
            dist = root / "dist"
            js = dist / "main.js"
            assert list(dist.iterdir()) == [js]
            before = js.read_bytes()
            print("emitted", js.name, hashlib.sha256(before).hexdigest())
            load(root, "dist/main.js", False, "Module not found")
            shutil.copyfile(asset, dist / asset.name)
            load(root, "dist/main.js", False, text)
            assert js.read_bytes() == before
            shutil.rmtree(dist)

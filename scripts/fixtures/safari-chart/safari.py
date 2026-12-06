"""One native Safari session, serving the two verified exports on loopback."""
import base64
import functools
import json
import os
import platform
import subprocess
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen

OUT = Path("safari-evidence")
OUT.mkdir(exist_ok=True)
ELEMENT = "element-6066-11e4-a52e-4f735466cecf"
measure = Path(__file__).with_name("measure.webdriver").read_text()
report = {"head": os.environ.get("PR_HEAD"), "base": os.environ.get("PR_BASE"),
          "architecture": platform.machine(), "image": os.environ.get("ImageVersion"),
          "driver": subprocess.check_output(["safaridriver", "--version"], text=True).strip(),
          "observations": {}}


def command(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    request = Request("http://127.0.0.1:4456" + path, data=data, method=method,
                      headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=45) as response:
        return json.load(response)["value"]


def until(check, message):
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        value = check()
        if value:
            return value
        time.sleep(0.2)
    raise RuntimeError(message)


def run(session):
    def post(path, data):
        return command("POST", "/session/" + session + path, data)

    def execute(script):
        return post("/execute/sync", {"script": script, "args": []})

    def element(selector):
        return post("/element", {"using": "css selector", "value": selector})[ELEMENT]

    def click(selector):
        post("/element/" + element(selector) + "/click", {})

    post("/window/rect", {"width": 900, "height": 1000})
    for variant, port in [("base", 4871), ("trial", 4872)]:
        root = Path("pair", variant)
        # Safari has a minimum desktop window width. Give the real route its own
        # 390px browsing context; record both actual viewports.
        (root / "diagnostic-frame.html").write_text(
            '<!doctype html><iframe style="border:0;width:390px;height:844px" '
            'src="/ja/ideas/agent-loops/"></iframe>')
        handler = functools.partial(SimpleHTTPRequestHandler, directory=str(root))
        server = ThreadingHTTPServer(("127.0.0.1", port), handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            post("/url", {"url": f"http://127.0.0.1:{port}/diagnostic-frame.html"})
            report["outerViewport"] = execute("return [innerWidth, innerHeight]")
            post("/frame", {"id": {ELEMENT: element("iframe")}})
            until(lambda: execute("return document.fonts.status === 'loaded' && "
                                  "document.querySelectorAll('[data-mermaid-chart] svg').length === 5"),
                  "Article did not render all five diagrams")
            previous = None
            for theme in ["light", "dark"]:
                click("button.theme-toggle")
                radio = element(f'input[value="{theme}"]')
                label = post("/execute/sync", {"script": "return arguments[0].closest('label')",
                                               "args": [{ELEMENT: radio}]})
                post("/element/" + label[ELEMENT] + "/click", {})
                if execute("return document.querySelector('button.theme-toggle').getAttribute('aria-expanded') === 'true'"):
                    click("button.theme-toggle")
                def ready():
                    obs = execute(measure)
                    if not obs or "theme-" + theme not in obs["theme"]:
                        return None
                    if previous and previous["paint"] == obs["paint"]:
                        return None
                    return obs
                obs = until(ready, "Requested diagram palette did not appear")
                key = variant + "-" + theme
                report["observations"][key] = obs
                assert obs["viewport"][0] == 390 and obs["staticChart"] == (variant == "trial")
                fig = execute("const e=document.querySelectorAll('[data-mermaid-chart]')[1];"
                              "e.scrollIntoView({block:'center'});return e")[ELEMENT]
                png = command("GET", "/session/" + session + "/element/" + fig + "/screenshot")
                (OUT / (key + ".png")).write_bytes(base64.b64decode(png))
                previous = obs
        finally:
            server.shutdown()
            server.server_close()
    for theme in ["light", "dark"]:
        base, trial = (report["observations"][v + "-" + theme] for v in ["base", "trial"])
        for obs in [base, trial]:
            icons = [i for label in obs["labels"] for i in label["icons"]]
            assert len(icons) == 7 and all(i["width"] > 0 for i in icons)
            assert obs["ends"] == [True] * 6
        def signature(obs):
            return [(l["text"], l["lines"], [i["glyph"] for i in l["icons"]]) for l in obs["labels"]]
        assert signature(base) == signature(trial)
        # Keep every signed measurement in the artifact, including any
        # candidate increase in overhang; a raster delta alone isn't clipping.
        report[theme + "MaxOverhang"] = [max(l["overhang"] for l in o["labels"]) for o in [base, trial]]


driver = subprocess.Popen(["/usr/bin/safaridriver", "--port", "4456"])
sid = None
try:
    def listening():
        try:
            return command("GET", "/status")
        except OSError:
            return None
    until(listening, "SafariDriver did not listen")
    session = command("POST", "/session", {"capabilities": {"alwaysMatch": {"browserName": "safari"}}})
    sid = session["sessionId"]
    report["capabilities"] = session["capabilities"]
    run(sid)
finally:
    (OUT / "session.json").write_text(json.dumps(report, indent=2))
    try:
        if sid:
            command("DELETE", "/session/" + sid)
    finally:
        driver.terminate()
        driver.wait(timeout=10)

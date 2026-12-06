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
from urllib.error import HTTPError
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
    try:
        with urlopen(request, timeout=45) as response:
            return json.load(response)["value"]
    except HTTPError as exc:
        raw = exc.read().decode(errors="replace")
        try:
            detail = json.loads(raw)
        except ValueError:
            detail = raw
        error = {"method": method, "endpoint": path, "status": exc.code, "detail": detail}
        report.setdefault("driverErrors", []).append(error)
        raise RuntimeError(json.dumps(error, ensure_ascii=False)) from exc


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
        post("/execute/sync", {"script": """
            const button = document.querySelector(arguments[0]);
            if (!button?.checkVisibility() || button.disabled) throw Error('Settings button unavailable');
            button.click();
        """, "args": [selector]})

    post("/window/rect", {"width": 900, "height": 1000})
    def visit(variant, port, capture):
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
            post("/frame", {"id": None})
            post("/url", {"url": f"http://127.0.0.1:{port}/diagnostic-frame.html"})
            report["outerViewport"] = execute("return [innerWidth, innerHeight]")
            post("/frame", {"id": {ELEMENT: element("iframe")}})
            until(lambda: execute("return document.fonts.status === 'loaded' && "
                                  "document.querySelectorAll('[data-mermaid-chart] svg').length === 5"),
                  "Article did not render all five diagrams")
            previous = None
            for theme in ["light", "dark"]:
                # Static SVGs can be present before Settings is interactive.
                # Observe the dialog state after activation before selecting a radio.
                def open_settings():
                    if execute("return !!document.querySelector('button.theme-toggle[aria-expanded=true]')"):
                        return True
                    click("button.theme-toggle")
                    return execute("return !!document.querySelector('button.theme-toggle[aria-expanded=true]')")
                try:
                    until(open_settings, "Settings did not open")
                except RuntimeError:
                    print("Settings state", execute("""
                        return {url:location.href,ready:document.readyState,
                          buttons:[...document.querySelectorAll('button.theme-toggle')].map(b=>({
                            html:b.outerHTML.slice(0,450),visible:b.checkVisibility()})),
                          figures:document.querySelectorAll('[data-static-chart]').length,
                          dialogs:[...document.querySelectorAll('[role=dialog]')].map(d=>d.ariaHidden)}
                    """), flush=True)
                    raise
                selector = f'[role=dialog][aria-hidden=false] input[name=theme-preference][value={theme}]'
                # Use the visible label in the active dialog. WebDriver element
                # coordinates inside the nested browsing context are unreliable.
                post("/execute/sync", {"script": """
                    const radio = document.querySelector(arguments[0]);
                    const label = radio?.closest('label');
                    if (!label || !label.checkVisibility() || radio.disabled)
                        throw Error('Theme option is unavailable');
                    label.click();
                """, "args": [selector]})
                until(lambda: execute("return document.documentElement.dataset.themePreference") == theme,
                      "Settings did not apply the requested preference")
                click("button.theme-toggle")
                def ready():
                    obs = execute(measure)
                    if not obs or "theme-" + theme not in obs["theme"]:
                        return None
                    if capture and obs["paint"] != report["observations"][variant + "-" + theme]["paint"]:
                        return None
                    if previous and previous["paint"] == obs["paint"]:
                        return None
                    return obs
                obs = until(ready, "Requested diagram palette did not appear")
                key = variant + "-" + theme
                assert obs["viewport"][0] == 390 and obs["staticChart"] == (variant == "trial")
                if capture:
                    execute("document.querySelectorAll('[data-mermaid-chart]')[1]"
                            ".scrollIntoView({block:'center', behavior:'instant'})")
                    post("/frame", {"id": None})
                    images = report.setdefault("screenshots", {}).setdefault(key, {})
                    for edge in ["left", "right"]:
                        rect = post("/execute/sync", {"script": """
                            const frame = document.querySelector('iframe');
                            const f = frame.getBoundingClientRect();
                            const figure = frame.contentDocument.querySelectorAll('[data-mermaid-chart]')[1];
                            const port = figure.querySelector('[tabindex="0"]');
                            port.scrollLeft = arguments[0] === 'right' ? port.scrollWidth : 0;
                            const box = port.getBoundingClientRect();
                            const svg = figure.querySelector('svg').getBoundingClientRect();
                            const x = f.left + box.left, y = f.top + box.top;
                            return {x, y, width:box.width, height:box.height, svgWidth:svg.width,
                              scrollLeft:port.scrollLeft, maxScroll:port.scrollWidth-port.clientWidth,
                              dpr:devicePixelRatio, viewport:[innerWidth,innerHeight],
                              visible:box.width>0 && svg.height>0 && svg.bottom<=box.bottom &&
                                svg.top>=box.top && svg.right>box.left && svg.left<box.right &&
                                box.left>=0 && box.right<=frame.clientWidth+1 && box.top>=0 &&
                                box.bottom<=frame.clientHeight+1 && x>=0 && y>=0 &&
                                x+box.width<=innerWidth+1 && y+box.height<=innerHeight+1};
                        """, "args": [edge]})
                        images[edge] = rect
                        expected = rect["maxScroll"] if edge == "right" else 0
                        if not rect["visible"] or abs(rect["scrollLeft"] - expected) > 1:
                            raise RuntimeError(f"{key}-{edge}: chart scrollport not in view: {rect}")
                        png = base64.b64decode(command("GET", "/session/" + session + "/screenshot"), validate=True)
                        if not png.startswith(b"\x89PNG\r\n\x1a\n"):
                            raise ValueError(f"{key}-{edge}: invalid PNG")
                        (OUT / (key + "-" + edge + ".png")).write_bytes(png)
                    post("/frame", {"id": {ELEMENT: element("iframe")}})
                else:
                    report["observations"][key] = obs
                    print(key, json.dumps(obs, ensure_ascii=False), flush=True)
                previous = obs
        finally:
            server.shutdown()
            server.server_close()
    variants = [("base", 4871), ("trial", 4872)]
    for variant, port in variants:
        visit(variant, port, capture=False)
    for variant, port in variants:
        visit(variant, port, capture=True)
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
    print("Safari session", json.dumps(report["capabilities"]), report["driver"], flush=True)
    run(sid)
finally:
    (OUT / "session.json").write_text(json.dumps(report, indent=2))
    try:
        if sid:
            command("DELETE", "/session/" + sid)
    finally:
        driver.terminate()
        driver.wait(timeout=10)

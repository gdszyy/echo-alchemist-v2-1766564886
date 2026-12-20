"""4x true peaks on 1,024 live player transitions in Chrome OfflineAudioContext."""
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
from urllib.error import URLError
from urllib.request import urlopen

from scipy.signal import firwin

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tests"))
from gpu_chrome import launch_gpu_chrome, sync_playwright

PATHS = (("combat", "boss_calm"), ("boss_calm", "boss_rage"),
         ("combat", "boss_rage"), ("boss_rage", "combat"))
BASE = "http://127.0.0.1:3002"
MODULE = "/tools/astra_bgm_composer/transition_probe.mjs"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=ROOT)

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    request_queue_size = 128


@contextmanager
def origin():
    try:
        with urlopen(BASE + MODULE, timeout=3) as response:
            if response.read() != (ROOT / MODULE[1:]).read_bytes():
                raise RuntimeError("Port 3002 is serving another checkout")
    except URLError as error:
        if getattr(error, "code", None):
            raise
        with Server(("127.0.0.1", 3002), Handler) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                yield
            finally:
                server.shutdown()
    else:
        yield


def init(page):
    page.goto(BASE + "/assets/audio/astra_ost/manifest.json")
    taps = 4*firwin(81, .25, window=("kaiser", 5.))
    phases = [[float(taps[40+phase-4*j]) for j in range(-9, 11)] for phase in range(4)]
    page.evaluate("""async ([path, phases]) => {
        window.probe = await import(path);
        await probe.load(phases);
    }""", [MODULE, phases])


def sweep(page, source, target, level, beats):
    data = page.evaluate("options => probe.run(options)",
                         {"from": source, "to": target, "level": level, "beats": beats})
    assert [r["beat"] for r in data] == beats
    return data


def audit():
    report = {}
    with origin(), sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, headless=True)
        try:
            page = browser.new_page()
            init(page)
            for source, target in PATHS:
                for level in (3, 5):
                    key = f"{source} -> {target} L{level}"
                    rows = sweep(page, source, target, level, list(range(128)))
                    report[key] = rows
                    worst = {k: round(max(row[k] for row in rows), 3)
                             for k in ("dry", "dryWithTail", "sum", "output", "wet")}
                    beat = max(rows, key=lambda row: row["output"])["beat"]
                    print(key, worst, "output worst beat (zero-based)", beat, flush=True)
        finally:
            browser.close()
    folder = ROOT / "tmp/codex/REQ-20261220-astra-ost-v21"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "transitions.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    points = [row for rows in report.values() for row in rows]
    assert len(points) == 1024
    for name in ("dry", "dryWithTail", "sum", "output"):
        peak = max(row[name] for row in points)
        assert peak <= -1, (name, peak)
    print("PASS 1024/1024 with cathedral return, 4x true peak <= -1 dBTP")


if __name__ == "__main__":
    audit()

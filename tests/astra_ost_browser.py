"""Cold entry from the real game and from the studio, using the project GPU gate."""
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.request import urlopen
from urllib.parse import urlsplit

from gpu_chrome import launch_gpu_chrome, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def origin():
    base = "http://127.0.0.1:3002"
    try:
        with urlopen(base + "/src/core.js", timeout=2) as response:
            if response.read() != Path("src/core.js").read_bytes():
                raise RuntimeError("Port 3002 is not serving this checkout")
    except OSError:
        with ThreadingHTTPServer(("127.0.0.1", 3002), Handler) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                yield base
            finally:
                server.shutdown()
    else:
        yield base


def game(page, base, requests):
    page.goto(base + "/")
    # The game's module graph has top-level await. The load event alone
    # doesn't guarantee the first-interaction listener is installed.
    page.wait_for_function("Boolean(window.game)")
    page.evaluate("""async () => {
        const {MusicEngine} = await import('/src/music_engine.js');
        const original = MusicEngine.prototype.start;
        window.synthStarts = 0;
        MusicEngine.prototype.start = function () {
            window.synthStarts++;
            return original.call(this);
        };
        addEventListener('keydown', () => window.triggered = performance.now(), {capture:true, once:true});
    }""")
    page.keyboard.press("a")
    elapsed = page.evaluate("""async () => {
        const music = window.__music;
        const meter = music.sm.ctx.createAnalyser();
        music.sm.bgmToneBus.connect(meter);
        const wave = new Float32Array(meter.fftSize);
        try {
            while (performance.now() - triggered < 8000) {
                meter.getFloatTimeDomainData(wave);
                if (wave.some(x => Math.abs(x) > .0001)) return performance.now() - triggered;
                await new Promise(requestAnimationFrame);
            }
            throw Error('Silent opening');
        } finally {
            music.sm.bgmToneBus.disconnect(meter);
        }
    }""")
    print(f"Game BGM bus first signal {elapsed:.0f} ms", flush=True)
    assert page.evaluate("__music.getMultiStemStatus().trackKey") == "sanctuary"
    page.wait_for_timeout(8100)
    assert page.evaluate("window.synthStarts") == 0
    assert page.evaluate("__music.getMultiStemStatus().disconnectedGroups") == 0
    assert sum("/astra_ost/" in path for path in requests) == 5
    for event, detail, scene in [
        ("phase:change", {"to": "combat"}, "combat"),
        ("boss:spawned", {"bossId": "mikro"}, "boss_calm"),
        ("boss:phase_change", {}, "boss_rage"),
        ("boss:defeated", {}, "combat"),
    ]:
        page.evaluate("async ([e,d]) => (await import('/src/core.js')).eventBus.emit(e,d)", [event, detail])
        page.wait_for_function("scene => __music.getMultiStemStatus().trackKey === scene", arg=scene, timeout=8000)
        page.wait_for_function("() => !__music.getMultiStemStatus().fadingCount", timeout=4000)
        page.wait_for_function("() => __music.stems.reverbSend.gain.value < .0001", timeout=3000)
        assert page.evaluate("__music.stems.sceneFilter.frequency.value") == 18000
    assert page.evaluate("window.synthStarts") == 0
    assert sum("/astra_ost/" in path for path in requests) == 17
    assert any("/sfx/" in path for path in requests)
    print("PASS game 8s opening, 4 live groups in sequence, synth starts=0, SFX retained")


def studio(page, base):
    page.goto(base + "/docs/architecture/music_processing/multi_stem_studio_demo.html")
    for scene in ("boss_rage", "boss_calm", "combat", "sanctuary"):
        page.click(f'[data-scene="{scene}"]')
        page.wait_for_function("s => __multiStemStudio.music.getMultiStemStatus().trackKey === s",
                               arg=scene, timeout=8000)
    for level in range(6):
        page.click(f'[data-lv="{level}"]')
        assert page.evaluate("__multiStemStudio.music.getMultiStemStatus().intensityLevel") == level
    for name in ("drums", "bass", "vocals", "other"):
        page.click("#solo-"+name)
        assert page.evaluate("k => __multiStemStudio.music.getMultiStemStatus().stems[k].solo", name)
        page.click("#mute-"+name)
        assert page.evaluate("k => __multiStemStudio.music.getMultiStemStatus().stems[k].gain", name) == 0
        page.click("#btnReset")
    page.click("#btnVeil")
    assert page.evaluate("__multiStemStudio.music.getMultiStemStatus().pauseVeil")
    page.click("#btnStop")
    page.wait_for_function("() => !__multiStemStudio.music.getMultiStemStatus().fadingCount")
    assert not page.evaluate("__multiStemStudio.music.getMultiStemStatus().active")
    print("PASS studio one-click cold Boss Rage, scenes, levels, Solo/Mute, veil and stop")


with origin() as base, sync_playwright() as pw:
    browser = launch_gpu_chrome(pw.chromium, headless=True)
    try:
        page = browser.new_page()
        errors, requests = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: requests.append(urlsplit(request.url).path))
        page.route("https://**", lambda route: route.abort())
        game(page, base, requests)
        studio(page, base)
        assert not errors, errors
        old = [path for path in requests if path.endswith(".mp3") or "/bgm_samples/" in path or "/multi_stems/" in path]
        assert not old, old
        print("PASS production and studio legacy audio requests=0")
    finally:
        browser.close()


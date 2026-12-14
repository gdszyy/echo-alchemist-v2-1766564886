// The browser runs the production graph. Python owns only HTTP, PCM transfer and analysis.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const python = String.raw`C:\Users\Administrator\AppData\Local\Python\pythoncore-3.14-64\python.exe`;
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const args = process.argv.slice(2);
const capture = args.includes('--capture-legacy');
const quick = args.includes('--quick');
const quickDir = quick ? 'v2_quick_' + Date.now() : null;
if (quick && capture) throw Error('Quick renders cannot replace the legacy capture');
const extra = args.includes('--auxiliary');
const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const legacyHash = 'c4ee08de47093557064f83f40bb44ba0c0552d14a34fe750440857df188852e1';
const scenes = ['sanctuary', 'combat', 'boss_calm', 'boss_rage'];
if (capture && digest('src/music_engine.js') !== legacyHash)
    throw Error('Refusing to replace the original synth with another revision');
if (args.includes('--sample-rate') && args[args.indexOf('--sample-rate') + 1] !== '48000')
    throw Error('48 kHz required');
if (args.includes('--scenes') && args[args.indexOf('--scenes') + 1] !== scenes.join(','))
    throw Error('All four scenes required');

// Compare resolved engine state, not a copy of the presets in the test.
function settings(engine) {
    return {
        scene: engine.director.profile.scene,
        intensity: engine._baseIntensity,
        level: engine.director.level,
        bpm: engine.transport.getPosition().bpm,
        rootHz: engine.director.profile.rootHz,
        seed: engine.voices.seed,
        scoreSeed: engine.director.planner.scoreSeed,
        textureVersion: engine.director.textureVersion,
        quality: engine.voices.quality,
        rate: engine.ctx.sampleRate,
        origin: engine.transport.timeAtBeat(0),
    };
}

async function render({ capture, quick, scenes, extra }, readSettings) {
    const { SoundManager } = await import('/src/audio.js');
    const { MusicEngine } = await import('/src/music_engine.js');
    const { normalizeMidiEvents } = await import('/src/audio/bgm_midi_adapter.js');
    const { StemBgmPlayer, HybridMusicController } = await import('/src/audio/stem_bgm_player.js');
    const manifest = await (await fetch('/assets/audio/manifest.json')).json();
    const rate = 48000;
    const origin = 0.08;
    const roles = ['bass', 'cello', 'strings', 'pluck', 'bell', 'brass', 'choir', 'perc'];
    const seed = 12086;
    function resetSeed() {
        let state = seed;
        Math.random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
    }
    async function save(name, buffer) {
        const stereo = new Float32Array(buffer.length * 2);
        for (let ch = 0; ch < 2; ch++) {
            const data = buffer.getChannelData(ch);
            for (let i = 0; i < data.length; i++) stereo[2 * i + ch] = data[i];
        }
        const response = await fetch('/pcm/' + name, { method: 'POST', body: stereo });
        if (!response.ok) throw Error('PCM transfer ' + name);
    }
    function graph(seconds, master = false) {
        resetSeed();
        const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
        const sm = new SoundManager({ ctx, autoLoadManifest: false, offline: true });
        if (!master) {
            sm.masterGain.disconnect();
            sm.bgmGain.disconnect();
            sm.bgmGain.connect(ctx.destination);
        }
        return { ctx, sm };
    }
    async function verifyGrid() {
        // Left records the first 10 ms of each actual downbeat oscillator,
        // right records only the transition return. Neither includes master latency.
        const bpm = 144,
            beatSec = 60 / bpm;
        const { ctx, sm } = graph(origin + 38 * beatSec);
        sm.bgmGain.disconnect();
        const merger = ctx.createChannelMerger(2);
        merger.connect(ctx.destination);
        const engine = new MusicEngine(sm, { offline: true, seed });
        engine.setSceneMode('boss');
        engine.setRage(true);
        engine.setBpm(bpm);
        engine.setIntensityLevel(5, { immediate: true });
        await engine.ready;
        engine.mix.transitionReturn.connect(merger, 0, 1);
        const { transport, director, voices } = engine;
        const observed = [],
            restored = [];
        const original = voices.scheduleNote.bind(voices);
        voices.scheduleNote = (note, options) => {
            const voice = original(note, options);
            if (!voice) return voice;
            const isFixedRoot = note.role === 'bass' && note.fixed;
            if (voice.part === 'kick' || isFixedRoot) {
                const beat = Math.round(((options.when - origin) / beatSec) * 4) / 4;
                const landing = beat === 28 || beat === 32;
                if (voice.part === 'kick' && landing) {
                    if (!note.critical) throw Error('Double impact at ' + beat);
                } else if (!isFixedRoot || landing) return voice;
                const gate = ctx.createGain();
                gate.gain.setValueAtTime(0, options.when + 0.01);
                const oscillator = voice.nodes.find((n) => n instanceof OscillatorNode);
                oscillator.connect(gate).connect(merger, 0, 0);
                observed.push({ beat: Math.round(beat), id: note.id });
            }
            return voice;
        };
        transport.start({ atTime: origin, manual: true });
        for (let cycle = 0; cycle < 6; cycle++) {
            const off = 4 * (cycle + 1);
            transport.schedule(
                { id: 'in' + cycle, callback: (when) => director.pauseVeil(true, when) },
                { beat: off - 2 }
            );
            transport.schedule(
                {
                    id: 'out' + cycle,
                    callback: (when) => {
                        director.pauseVeil(false, when);
                        restored.push(transport.getPosition(when).absoluteSlot);
                    },
                },
                { beat: off }
            );
        }
        const checkpoints = Array.from({ length: 9 }, (_, i) => ctx.suspend((i + 1) * 4 * beatSec));
        // Offline rendering can outrun JS before the first suspension. Arm bar zero first.
        while (transport.nextSlot < 16) transport.dispatch();
        const result = ctx.startRendering();
        for (let bar = 1; bar < 10; bar++) {
            await checkpoints[bar - 1];
            if (bar === 6) {
                engine.emitMusicEvent('roomClear');
                transport.dispatch();
                engine.emitMusicEvent('dropTrigger');
            }
            while (transport.nextSlot < (bar + 1) * 16) transport.dispatch();
            await ctx.resume();
        }
        const audio = await result;
        const markers = audio.getChannelData(0),
            wet = audio.getChannelData(1);
        let maxError = 0;
        for (let bar = 0; bar < 10; bar++) {
            const expected = Math.round((origin + bar * 4 * beatSec) * rate);
            let first = expected - 240;
            while (first < expected + 240 && Math.abs(markers[first]) < 1e-7) first++;
            // The first sample of a sine is zero. Recover its start from the
            // zero crossing, not the first sample above the noise floor.
            const slope = markers[first + 1] - markers[first];
            if (!(slope > 0)) throw Error('Missing oscillator at bar ' + bar);
            const onset = first - Math.round(markers[first] / slope);
            maxError = Math.max(maxError, Math.abs(onset - expected));
        }
        const errors = director.transitions.history.map(({ id, beat, when, end, stop }, i) => {
            const expected = [28, 32][i],
                limit = [2, 4][i];
            const start = Math.round(when * rate),
                last = Math.round(stop * rate);
            const onsetError = Math.abs(start - Math.round((origin + expected * beatSec) * rate));
            const audible = wet.subarray(start, last).some((s) => Math.abs(s) > 1e-5);
            const leak = wet.subarray(last + 1, last + 4800).some((s) => Math.abs(s) > 1e-7);
            return (
                beat !== expected ||
                onsetError > 1 ||
                end - beat !== limit ||
                leak ||
                !audible ||
                id !== ['fx.dropTrigger', 'fx.roomClearTail'][i]
            );
        });
        if (
            observed.length !== 10 ||
            maxError > 1 ||
            errors.length !== 2 ||
            errors.some(Boolean) ||
            restored.length !== 6 ||
            restored.some((slot, i) => slot !== (i + 1) * 16)
        ) {
            throw Error('Grid/onset/return failure ' + JSON.stringify({ observed, maxError, restored, errors }));
        }
        console.log('G15/G19/G22/G23', maxError);
        await save('timing', audio);
        engine.dispose();
        return maxError;
    }
    async function stress(name) {
        const { ctx, sm } = graph(4, true);
        const engine = new MusicEngine(sm, { offline: true, seed });
        const music = new HybridMusicController(sm, engine, { initialMode: 'synth' });
        await music.ready;
        if (!music.getMusicDiagnostics().truePeakProtection) throw Error('Both limiters required');
        if (name === 'P4_max') sm.masterGain.gain.value = 1;
        if (name.startsWith('stress')) {
            sm.masterGain.disconnect();
            sm.dcBlocker.connect(ctx.destination);
            if (name === 'stress_sfx') sm.bgmGain.disconnect();
            else sm.sfxGlueComp.disconnect();
        }
        music.setSceneMode('boss');
        music.setRage(true);
        engine.syncProfile();
        music.setIntensityLevel(5, { immediate: true });
        engine.setBpm(144);
        engine.transport.start({ manual: true, atTime: origin });
        engine.emitMusicEvent('dropTrigger');
        while (engine.transport.nextSlot < 36) engine.transport.dispatch();
        const suspended = ctx.suspend(1);
        const result = ctx.startRendering();
        await suspended;
        // Pause only the offline renderer so the unmodified SFX entry can use currentTime.
        sm._ensureContextActive = () => {};
        for (let i = 0; i < 12; i++) music.guard.observe({ id: i, when: ctx.currentTime });
        sm.playBossTelegraphCue('ignis', 'volley');
        if (name.startsWith('P4')) for (let i = 0; i < 12; i++) sm.playEnemyHit('pyro', { isCrit: true });
        const resume = ctx.suspend(1.5);
        await ctx.resume();
        await resume;
        music.guard.update(ctx.currentTime);
        await ctx.resume();
        await save(name, await result);
        await music.dispose();
    }
    async function solos(scene) {
        for (const [index, role] of roles.entries()) {
            if (role === 'brass' && scene === 'sanctuary') continue;
            // Give the G12 onset detector two full runs of distinct note IDs.
            // The percussion and pluck tests have the same duration and spacing.
            const attackRole = scene === 'sanctuary' ? 'pluck' : 'perc';
            const notes = role === attackRole ? 48 : 24;
            const { ctx, sm } = graph(notes * 0.5);
            const engine = new MusicEngine(sm, { offline: true, seed });
            engine.setSceneMode(scene.startsWith('boss') ? 'boss' : scene);
            engine.setRage(scene === 'boss_rage');
            await engine.ready;
            if (index === 0) await save(scene + '_IR', engine.mix.impulse);
            for (let i = 0; i < notes; i++) {
                const midi = [38, 50, 62, 69, 74, 57, 62, 36][index];
                const handle = engine.voices.scheduleNote(
                    { role, midi, velocity: 100, id: role + i },
                    { when: origin + i * 0.48, durationSec: 0.26, profile: engine.director.profile }
                );
                if (!handle) throw Error('Missing solo ' + scene + ' ' + role + ' ' + i);
            }
            await save(scene + '_solo_' + role, await ctx.startRendering());
            engine.dispose();
        }
    }
    if (!capture && !quick) {
        await verifyGrid();
        if (extra === 'timing') return;
        for (const name of ['P4_default', 'P4_max', 'stress_sfx', 'stress_bgm']) await stress(name);
        await Promise.all(scenes.map(solos));
        if (extra) return;
    }
    const fixtures = {};
    const ignisText = await (
        await fetch('/docs/architecture/music_processing/ignis_midi_through_engine.html')
    ).text();
    const ignis = JSON.parse(ignisText.match(/window\.IGNIS_MIDI = (.*);/)[1]).demo2;
    fixtures.ignis = Object.entries(ignis.stems).flatMap(([key, track]) =>
        track.notes
            .map(([sec, midi, duration, velocity]) => ({
                role: { Bass: 'bass', Drums: 'perc', Synth: 'pluck', FX: 'bell', Percussion: 'perc' }[key],
                midi,
                duration,
                velocity,
                time: sec - (32 * 240) / 148,
            }))
            .filter((n) => n.time >= 0 && n.time < (8 * 240) / 148)
    );
    if (fixtures.ignis.length !== 270) throw Error('Ignis events ' + fixtures.ignis.length);
    fixtures.sweep = roles.flatMap((role, i) =>
        Array.from({ length: 8 }, (_, j) => ({
            role,
            midi: [38, 50, 62, 69, 74, 57, 62, 36][i],
            velocity: [32, 64, 96, 127][j % 4],
            time: i * 8 + j,
            duration: j < 4 ? 0.12 : 0.72,
        }))
    );
    async function renderScene(scene, index, soloId) {
        const { url, bpm, gain } = manifest.stems[scene];
        const bar = 240 / bpm;
        const seconds = origin + 18 * bar + 3;
        const report = await (
            await fetch('/docs/architecture/music_processing/reports/' + scene + '_report.json')
        ).json();
        const tracks = report.files[0].tracks;
        fixtures[scene + '_phrase'] = Array.from({ length: 4 }, (_, b) =>
            tracks.slice(1, 4).flatMap((track, i) => {
                const clips = track.clip_bricks;
                return clips[b % clips.length].events.map(({ s, p }, j) => ({
                    role: i === 0 ? 'bass' : i === 2 ? 'perc' : ['strings', 'pluck', 'choir', 'bell'][j % 4],
                    midi: i === 0 ? 38 + p : i === 2 ? p : 62 + p,
                    time: (b + s / 16) * bar,
                    velocity: [
                        [74, 82, 88],
                        [93, 82, 96],
                        [87, 93, 99],
                        [89, 81, 97],
                    ][index][i],
                    duration: i === 1 ? 0.27 : 0.1,
                }));
            })
        ).flat();
        if (!quick) {
            const { ctx, sm } = graph(seconds);
            const stem = new StemBgmPlayer(sm);
            const source = ctx.createBufferSource();
            source.buffer = await ctx.decodeAudioData(await (await fetch('/' + url)).arrayBuffer());
            const fader = ctx.createGain();
            fader.gain.value = gain;
            source.connect(fader).connect(stem.subHpf);
            source.start(origin);
            source.stop(origin + 18 * bar);
            await save(scene + '_P1', await ctx.startRendering());
        }
        const { ctx, sm } = graph(seconds);
        const engine = new MusicEngine(sm, { offline: true, seed });
        engine.setSceneMode(scene.startsWith('boss') ? 'boss' : scene);
        engine.setRage(scene === 'boss_rage');
        engine.setBpm(bpm);
        engine.setIntensity([0.3, 0.58, 0.85, 1][index]);
        if (capture) {
            // Offline contexts are suspended until startRendering. Bypass only the device guard.
            engine._isContextSuspended = () => false;
            engine.playing = true;
            engine._startDrone();
            engine._startApproach();
            engine._applyThreatToDrone();
            for (let b = 0; b < 18; b++) {
                engine._bar = b;
                engine._onBarStart(origin + b * bar);
                for (let s = 0; s < 16; s++) {
                    engine._step = s;
                    engine._scheduleStep(s, origin + (b + s / 16) * bar);
                }
            }
            engine.musicGain.gain.setTargetAtTime(0.0001, origin + 18 * bar, 0.12);
        } else {
            await engine.ready;
            if (!engine.mix.truePeakProtection) throw Error('Limiter inactive');
            engine.setIntensityLevel(soloId ? 5 : [1, 3, 4, 5][index], { immediate: true });
            if (soloId) engine.setTextureSolo([soloId]);
            // Precompute all bar boundaries. Flush ended nodes between blocks;
            // no wall-clock timer participates in offline sequencing.
            const checkpoints = Array.from({ length: 17 }, (_, i) => ctx.suspend((i + 1) * bar));
            engine.transport.start({ atTime: origin, manual: true });
            const resolved = readSettings(engine);
            for (let i = 0; i < 16; i++) engine.transport.dispatch();
            const renderDone = ctx.startRendering();
            for (const checkpoint of checkpoints) {
                await checkpoint;
                for (let i = 0; i < 16; i++) engine.transport.dispatch();
                await ctx.resume();
            }
            // A quick verification must never replace the full report's source WAV.
            await save(soloId ? 'texture_' + soloId : scene + (quick ? '_quick_P3' : '_P3'), await renderDone);
            engine.dispose();
            return resolved;
        }
        await save(scene + (capture ? '_P2' : '_P3'), await ctx.startRendering());
        engine.dispose?.();
    }
    if (quick) {
        const parameters = await Promise.all(scenes.map((scene, index) => renderScene(scene, index)));
        if (extra === 'replay') return parameters;
        for (const pair of [['counterA', 'counterB'], ['celloBow', 'violaInner'], ['ostinato', 'metalSync']]) {
            await Promise.all(pair.map(id => renderScene('combat', 1, id)));
        }
        for (const name of ['P4_default', 'P4_max', 'stress_sfx', 'stress_bgm']) await stress(name);
        await Promise.all(scenes.map(solos));
        return parameters;
    }
    for (const [index, scene] of scenes.entries()) await renderScene(scene, index);
    for (const [name, notes] of Object.entries(fixtures)) {
        notes.sort((a, b) => a.time - b.time);
        const { ctx, sm } = graph(notes.at(-1).time + 3);
        const engine = new MusicEngine(sm, { offline: true, seed });
        engine.setSceneMode(
            name.startsWith('sanctuary') ? 'sanctuary' : name.startsWith('boss') ? 'boss' : 'combat'
        );
        engine.setRage(name.startsWith('boss_rage'));
        engine.setIntensity(0.85);
        if (capture) engine._isContextSuspended = () => false;
        else await engine.ready;
        const score = capture
            ? notes
            : normalizeMidiEvents(
                  notes.map((note, i) => ({
                      ...note,
                      id: name + i,
                      startBeat: note.time * 2,
                      durationBeats: note.duration * 2,
                  })),
                  { bpm: 120, seed }
              );
        for (const note of score) {
            const { midi, velocity, role, duration } = note;
            const when = origin + note.time,
                hz = 440 * 2 ** ((midi - 69) / 12),
                amp = velocity / 127;
            if (!capture) {
                engine.voices.scheduleNote(note, {
                    when: origin + note.startBeat / 2,
                    durationSec: note.durationBeats / 2,
                    profile: engine.director.profile,
                });
            } else if (role === 'bass' || role === 'cello') engine.playBass(when, hz, duration);
            else if (role === 'strings' || role === 'choir') engine.playOoh(when, hz, duration);
            else if (role === 'brass') engine.playScreech(when, hz, duration);
            else if (role === 'bell') engine.playGlassHarmonica(when, hz, duration, amp * 0.2);
            else if (role === 'perc' && midi === 36) engine.playKick(when, amp);
            else if (role === 'perc') engine.playAnvilRim(when, amp * 0.22);
            else engine.playHarpsichordPluck(when, hz, amp * 0.28, duration);
        }
        await save(name + (capture ? '_P2' : '_P3'), await ctx.startRendering());
        engine.dispose?.();
    }
    return Object.fromEntries(Object.entries(fixtures).map(([name, notes]) => [name, notes.length]));
}
// __RENDER_END__

const bridge = String.raw`
import sys, json, threading, re, hashlib, io
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import numpy as np, soundfile as sf
sys.path.insert(0,str(Path("tests").resolve()))
from gpu_chrome import launch_gpu_chrome, sync_playwright
config = json.loads(sys.stdin.read())
demo_render = config.pop("demoRender")
out = Path("scratch/bgm_alignment_audio")
out.mkdir(exist_ok=True)
renders = out / config['quickDir'] if config['quick'] else out
if config['quick']:
    renders.mkdir()
    print('v2 captures:', renders, flush=True)
hashes = {}
prefix = ''
class RenderHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path == '/':
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'<link rel="icon" href="data:,">')
        else:
            super().do_GET()
    def do_POST(self):
        assert re.fullmatch(r'/pcm/[a-zA-Z0-9_]+', self.path)
        name = prefix + self.path[5:]
        wav = renders/(name+'.wav')
        if name.endswith('_P2') and wav.exists():
            raise ValueError('Legacy render already captured')
        data = np.frombuffer(self.rfile.read(int(self.headers['Content-Length'])),dtype='<f4').reshape(-1,2)
        assert np.isfinite(data).all() and np.max(np.abs(data))>1e-6, name
        encoded = io.BytesIO()
        sf.write(encoded,data,48000,subtype='FLOAT',format='WAV')
        wav.write_bytes(encoded.getbuffer())
        hashes[name] = hashlib.sha256(encoded.getbuffer()).hexdigest()
        print(name, len(data), float(np.max(np.abs(data))), flush=True)
        self.send_response(200)
        self.end_headers()
with ThreadingHTTPServer(('127.0.0.1',0),RenderHandler) as httpd, sync_playwright() as pw:
    threading.Thread(target=httpd.serve_forever,daemon=True).start()
    browser = launch_gpu_chrome(pw.chromium, headless=True)
    try:
        page = browser.new_page()
        page.on("console",lambda msg: print(msg.text,flush=True) if msg.text.startswith('G15') else None)
        page.goto('http://127.0.0.1:%d/'%httpd.server_port)
        render = config.pop("render")
        counts = page.evaluate(render,config)
        if config['quick']:
            for scene, fixed in zip(config['scenes'], counts, strict=True):
                page.goto('http://127.0.0.1:%d/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html'%httpd.server_port)
                page.wait_for_function('window.bgmLab !== undefined')
                actual = page.evaluate(demo_render, scene)
                if actual != fixed or actual['scene'] != scene:
                    raise ValueError(f'{scene}: Demo {actual} differs from fixed P3 {fixed}')
                print('Demo layered = fixed P3:', actual, flush=True)
            # Never infer equivalence from directory names or a prior 60/60.
            files = [Path('src/music_engine.js'), Path('src/audio.js'),
                     Path('assets/audio/manifest.json'), Path('tests/validate_v17x_bgm_offline_dsp.mjs'),
                     *sorted(Path('src/audio').glob('*.js'))]
            inputs = {p.as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
            signature = dict(settings=counts, chrome=browser.version, inputs=inputs)
            reference = None
            for candidate in sorted(out.glob('v2_quick_*/v2_render.json'),reverse=True):
                if candidate.parent >= renders or not (candidate.parent/'metrics_quick.json').is_file():
                    continue
                if json.loads(candidate.read_bytes())['signature'] == signature:
                    reference = candidate.parent.name
                    break
            if reference is None:
                # First capture of this configuration: obtain an independent
                # four-mix reference, not a self-comparison or an implicit skip.
                print('New configuration: capturing P3 reference in a second Chrome',flush=True)
                browser.close()
                browser = launch_gpu_chrome(pw.chromium, headless=True)
                page = browser.new_page()
                page.goto('http://127.0.0.1:%d/'%httpd.server_port)
                prefix = 'reference_'
                replay = page.evaluate(render,dict(config, extra='replay'))
                if replay != counts or browser.version != signature['chrome']:
                    raise ValueError('P3 replay configuration changed')
            receipt = dict(signature=signature, reference=reference, hashes=hashes)
            (renders/'v2_render.json').write_text(json.dumps(receipt,indent=2),encoding='utf8')
        if config['capture']:
            (out/'legacy.json').write_text(json.dumps(dict(config,fixtures=counts,hashes=hashes),indent=2))
        else:
            baseline = json.loads((out/'legacy.json').read_text())
            assert baseline['legacyHash'] == config['legacyHash']
            assert {k[:-3] for k in baseline['hashes'] if k.endswith('_P2')} == set(config['scenes']) | set(baseline['fixtures'])
            if not config['quick'] and not config['extra']: assert baseline['fixtures'] == counts
            for name, checksum in baseline['hashes'].items():
                if name.endswith('_P2'):
                    assert hashlib.sha256((out/(name+'.wav')).read_bytes()).hexdigest() == checksum
    finally:
        browser.close()
        httpd.shutdown()
`;

// Exercise the real Demo entry and controller rather than duplicating their
// scene setup. Only the audio clock is adapted for deterministic offline render.
async function checkDemoScene(scene, readSettings) {
    const lab = window.bgmLab;
    if (!lab) throw Error('Demo entry did not initialize');
    const rate = 48000, origin = 0.08, bar = 240 / 96;
    const ctx = new OfflineAudioContext(2, Math.ceil((origin + 18 * bar + 3) * rate), rate);
    const nativeResume = ctx.resume.bind(ctx);
    let rendering = false;
    ctx.resume = () => rendering ? nativeResume() : Promise.resolve();
    window.AudioContext = function () { return ctx; };
    let randomState = 12086;
    Math.random = () => (randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0) / 4294967296;
    const arrangement = document.querySelector('[data-control="arrangement"]');
    arrangement.value = 'layered';
    arrangement.dispatchEvent(new Event('change'));
    await lab.selectScene(scene);
    await lab.start();
    await lab.music.ready;
    const loadDeadline = performance.now() + 30000;
    while (!lab.music.stems.manifest.loaded && performance.now() < loadDeadline)
        await new Promise((resolve) => setTimeout(resolve, 20));
    if (!lab.music.stems.manifest.loaded) throw Error('Demo manifest did not load');
    await Promise.all([...lab.music.stems.loadPromises.values()]);
    // Allow the controller's load-complete reconciliation to finish before
    // advancing the offline clock, just as it does during normal Demo startup.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!lab.music.getMusicDiagnostics().truePeakProtection) throw Error('Demo limiter inactive');
    if (lab.music.arrangement !== 'layered') throw Error('Demo did not enter layered mode');
    const resolved = readSettings(lab.synth);
    if (scene !== 'sanctuary') {
        await lab.music.dispose();
        return resolved;
    }
    // Capture the same BGM bus as the fixed render, before the master chain.
    lab.sm.masterGain.disconnect();
    lab.sm.bgmGain.disconnect();
    lab.sm.bgmGain.connect(ctx.destination);
    clearInterval(lab.synth.transport.timer);
    lab.synth.transport.timer = null;
    lab.synth.offline = true;
    lab.synth.voices.offline = true;
    const checkpoints = Array.from({ length: 17 }, (_, i) => ctx.suspend((i + 1) * bar));
    for (let i = 0; i < 16; i++) lab.synth.transport.dispatch();
    rendering = true;
    const done = ctx.startRendering();
    for (const checkpoint of checkpoints) {
        await checkpoint;
        for (let i = 0; i < 16; i++) lab.synth.transport.dispatch();
        await ctx.resume();
    }
    const buffer = await done;
    const stereo = new Float32Array(buffer.length * 2);
    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < data.length; i++) stereo[2 * i + ch] = data[i];
    }
    const response = await fetch('/pcm/sanctuary_quick_demo', { method: 'POST', body: stereo });
    if (!response.ok) throw Error('Demo PCM transfer failed');
    await lab.dispose();
    return resolved;
}

const inPage = (job) => `args => (${job})(args, ${settings})`;
const result = spawnSync(python, ['-B', '-c', bridge], {
    input: JSON.stringify({
        render: inPage(render),
        demoRender: inPage(checkDemoScene),
        quickDir,
        capture,
        quick,
        scenes,
        legacyHash,
        extra: args.includes('--timing') ? 'timing' : extra,
    }),
    stdio: ['pipe', 'inherit', 'inherit'],
});
if (result.status !== 0 || capture || args.includes('--render-only')) process.exit(result.status ?? 1);
const analysis = spawnSync(python, ['-B', 'tests/bgm_offline_dsp.py', ...(quick ? ['--quick', '--quick-dir', quickDir] : [])], {
    stdio: 'inherit',
});
process.exitCode = analysis.status ?? 1;

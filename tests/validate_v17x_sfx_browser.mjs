// GPU-backed browser assertions shared by the standalone and full SFX suites.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

async function auditionProbe() {
    const lab = window.sfxLab;
    await lab.ready;
    const sm = await lab.start();
    const ctx = sm.ctx;
    const check = (ok, detail) => { if (!ok) throw Error(detail); };
    // Exercise the ordinary constructor path separately from the audition
    // page's explicit full-load request. Count through response body reads.
    const initial = { files:0, bytes:0, requests:0, decodes:0 };
    let requests = 0, decodes = 0;
    const decode = ctx.decodeAudioData.bind(ctx);
    ctx.decodeAudioData = async data => {
        initial.decodes = Math.max(initial.decodes,++decodes);
        try { return await decode(data); } finally { decodes--; }
    };
    const auto = new sm.constructor({
        ctx, manifestUrl:'/assets/audio/manifest.json',
        fetchImpl:async (url,options) => {
            initial.requests = Math.max(initial.requests,++requests);
            try {
                const response = await fetch('/'+url,options);
                const data = await response.arrayBuffer();
                initial.files++;
                initial.bytes += data.byteLength;
                return {ok:response.ok,arrayBuffer:()=>data};
            } finally { requests--; }
        },
    });
    try {
        await auto.packReady;
        check(auto.packBuffers.size===48 && initial.files===48 && initial.bytes<=1063500, 'automatic preload budget');
        check(initial.requests>0 && initial.requests<=4 && initial.decodes>0 && initial.decodes<=2,'Chrome concurrency');
    } finally {
        auto.dispose();
        delete ctx.decodeAudioData;
    }
    const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
    const click = selector => document.querySelector(selector).click();
    const decoded = new Map([...sm.packBuffers].map(([url,b])=>[b,url]));
    check(decoded.size===144 && lab.rows.size===40, 'incomplete lab');
    const out = ctx.createAnalyser();
    out.fftSize = 1024;
    sm.sfxGlueComp.connect(out);
    const waveform = new Float32Array(out.fftSize);
    function peak(meter) {
        meter.getFloatTimeDomainData(waveform);
        let value = 0;
        for (const sample of waveform) value = Math.max(value,Math.abs(sample));
        return value;
    }
    // Tap each started take, not a lingering reverb tail from a previous row.
    const played = [];
    const proto = AudioBufferSourceNode.prototype;
    const nativeStart = proto.start;
    proto.start = function(...args) {
        const url = decoded.get(this.buffer);
        if (url) {
            const meter = ctx.createAnalyser();
            meter.fftSize = 1024;
            this.connect(meter);
            played.push({url,meter});
        }
        return nativeStart.apply(this,args);
    };
    let slots = 0, minInput = Infinity, minOutput = Infinity;
    const variants = new Set();
    async function listen(button,urls) {
        lab.stop();
        await wait(24);
        const before = played.length;
        button.click();
        let input=0, output=0;
        const end = performance.now()+1200;
        while (performance.now()<end && (input<1e-5 || output<1e-5)) {
            await wait(8);
            const hit = played[before];
            if (hit) {
                input = Math.max(input,peak(hit.meter));
                output = Math.max(output,peak(out));
            }
        }
        const hit = played[before];
        check(played.length===before+1 && urls.includes(hit.url), 'wrong start '+urls[0]+' '+hit?.url);
        check(input>=1e-5 && output>=1e-5, 'silent '+hit.url+' '+input+' '+output);
        minInput = Math.min(minInput,input);
        minOutput = Math.min(minOutput,output);
        return hit.url;
    }
    try {
        for (const {row,takes} of lab.rows.values()) {
            row.click();
            check(/0\.\d+/.test(document.querySelector('#correlation').textContent),'correlation missing');
            check(document.querySelectorAll('#credits p').length===takes.length, 'source credits');
            await listen(document.querySelector('[data-mode=hybrid]'),takes.map(t=>t.url));
            slots++;
            const buttons = [...document.querySelectorAll('.take')];
            check(buttons.length===takes.length,'missing variants');
            for (const [i,btn] of buttons.entries()) {
                check(['LUFS400','dBTP','CC0',' ms',' B'].every(unit=>btn.textContent.includes(unit)), 'metrics');
                variants.add(await listen(btn,[takes[i].url]));
            }
        }
        lab.stop();
        const ui = lab.rows.get('ui_brass_click');
        ui.row.click();
        const before = played.length;
        await wait(80);
        click('[data-mode=synth]');
        await wait(18);
        check(played.length===before && [...sm._voiceReleases.keys()].some(n=>n instanceof OscillatorNode),'synth A/B');
        click('#cycle');
        await wait(ui.takes.reduce((ms,t)=>ms+130+t.measurements.durationMs,300));
        check(played.slice(before).map(t=>t.url).join()===ui.takes.map(t=>t.url).join(),'cycle order');
        click('#blind');
        await wait(80);
        check(played.length===before+ui.takes.length+1,'blind');
        lab.stop();
        click('[data-mode=hybrid]');
        await wait(100);
        const n = played.length;
        click('#burst');
        await wait(360);
        click('#stop');
        check(played.length>=n+2,'burst');
        check(slots===40 && variants.size===144,'coverage');
        return {slots,takes:variants.size,minInput,minOutput,initial,decodedBytes:sm.getAudioPackStatus().sfx.decodedBytes};
    } finally {
        proto.start = nativeStart;
        sm.sfxGlueComp.disconnect(out);
        lab.dispose();
        lab.dispose();
    }
}

async function warningProbe() {
    const { SoundManager } = await import('/src/audio.js');
    const { MusicEngine } = await import('/src/music_engine.js');
    const { HybridMusicController } = await import('/src/audio/stem_bgm_player.js');
    // A constant pilot enters the production SFX bus. No musical content is
    // playing here, so neither compression from the score nor tails mask a leak.
    const pilotCtx = new OfflineAudioContext(2,38400,48000);
    const pilotSm = new SoundManager({ctx:pilotCtx,autoLoadManifest:false,offline:true});
    const pilotEngine = new MusicEngine(pilotSm,{offline:true,seed:12086});
    const pilotMusic = new HybridMusicController(pilotSm,pilotEngine,{initialMode:'synth'});
    await Promise.all([pilotSm.masterReady,pilotEngine.ready]);
    const tone = pilotCtx.createOscillator(), level = pilotCtx.createGain();
    tone.frequency.value = 1000;
    level.gain.value = 0.025;
    tone.connect(level).connect(pilotSm.sfxGain);
    tone.start(0);
    tone.stop(0.79);
    const pause = pilotCtx.suspend(0.4);
    const audio = pilotCtx.startRendering();
    await pause;
    for(let i=0;i<12;i++) pilotMusic.guard.observe({id:i,when:pilotCtx.currentTime});
    if (pilotMusic.guard.state.db!==-4.5) throw Error('pilot guard not engaged');
    await pilotCtx.resume();
    const samples = (await audio).getChannelData(0);
    const rms = start => Math.sqrt(samples.subarray(start,start+4800).reduce((s,x)=>s+x*x,0)/4800);
    const before = rms(12000), during = rms(20640);
    if (!(before>1e-5 && during>1e-5)) throw Error('silent pilot');
    const guardDeltaDb = 20*Math.log10(during/before);
    tone.disconnect();
    level.disconnect();
    await pilotMusic.dispose();
    pilotSm.dispose();
    const pack = await (await fetch('/assets/audio/manifest.json')).json();
    const ctx = new OfflineAudioContext(4,72000,48000);
    const sm = new SoundManager({ctx,autoLoadManifest:false,offline:true,audioPackMode:'hybrid',
        fetchImpl:url=>fetch('/'+url)});
    await sm.applyProductionAudioPack({sfx:{boss_warning:pack.sfx.boss_warning}});
    const engine = new MusicEngine(sm,{offline:true,seed:12086});
    const music = new HybridMusicController(sm,engine,{initialMode:'synth'});
    await Promise.all([sm.masterReady,engine.ready]);
    // Preserve stereo for both buses in the same render, before master summing.
    sm.masterGain.disconnect();
    const merger = ctx.createChannelMerger(4);
    merger.connect(ctx.destination);
    for (const [index,node] of [sm.sfxGlueComp,sm.bgmToneBus].entries()) {
        const split = ctx.createChannelSplitter(2);
        node.connect(split);
        for (const ch of [0,1]) split.connect(merger,ch,index*2+ch);
    }
    music.setSceneMode('boss');
    music.setRage(true);
    engine.syncProfile();
    music.setIntensityLevel(5,{immediate:true});
    engine.setBpm(144);
    engine.transport.start({manual:true,atTime:0.08});
    engine.emitMusicEvent('dropTrigger');
    while(engine.transport.nextSlot<36) engine.transport.dispatch();
    const suspended = ctx.suspend(1);
    const rendered = ctx.startRendering();
    await suspended;
    for(let i=0;i<12;i++) music.guard.observe({id:i,when:ctx.currentTime});
    sm.playBossTelegraphCue('ignis','volley');
    if (!sm.packRoundRobin.boss_warning) throw Error('warning Foley missing');
    await ctx.resume();
    const result = await rendered;
    await music.dispose();
    sm.dispose();
    return {guardDeltaDb, channels:[0,1,2,3].map(i=>Array.from(result.getChannelData(i).subarray(43200,52800)))};
}

export function python(args,input) {
    const run = spawnSync('python',['-X','utf8','-B',...args],{
        cwd:fileURLToPath(new URL('..', import.meta.url)),
        input,encoding:'utf8',timeout:180000,env:{...process.env,OPENBLAS_NUM_THREADS:'1'}
    });
    if(run.error) throw run.error;
    assert.equal(run.status,0,run.stderr+'\n'+run.stdout);
    return run.stdout.trim();
}

export function runSfxBrowser(pass) {
    const program = 'audition='+JSON.stringify('('+auditionProbe+')')+'\nwarning='+JSON.stringify('('+warningProbe+')')+'\n';
    const browser = JSON.parse(python(['-'],program+String.raw`
import os, sys, threading, json
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
import numpy as np
from scipy import signal
sys.path.insert(0,'tests')
from gpu_chrome import launch_gpu_chrome

class Handler(SimpleHTTPRequestHandler):
    def log_request(self,*args): pass

class Server(ThreadingHTTPServer):
    request_queue_size = 32

# Chromium net::kRestrictedPorts, https://chromium.googlesource.com/chromium/src/+/main/net/base/port_util.cc
CHROMIUM_RESTRICTED_PORTS = frozenset({
    0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77,
    79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135,
    137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531,
    532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720,
    1723, 2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668,
    6669, 6697, 10080,
})
# Additional exclusions requested for this project's loopback harness.
EXCLUDED_PORTS = CHROMIUM_RESTRICTED_PORTS | {138, 445, 547, 873, 992, 994, 999}

def bind_safe_server():
    preferred = int(os.environ.get('SFX_BROWSER_PORT', '0'))
    rejected = []
    for attempt in range(20):
        port = preferred if attempt == 0 else 0
        try:
            candidate = Server(('127.0.0.1', port), Handler)
        except OSError:
            if attempt == 0 and preferred:
                continue
            raise
        if candidate.server_port not in EXCLUDED_PORTS:
            return candidate, rejected
        rejected.append(candidate.server_port)
        candidate.server_close()
    raise RuntimeError(f'No safe Chrome loopback port after 20 attempts: {rejected}')

server, rejected = bind_safe_server()
with server, sync_playwright() as pw:
    thread = threading.Thread(target=server.serve_forever,daemon=True)
    thread.start()
    try:
        browser = launch_gpu_chrome(pw.chromium,headless=True,executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                                   args=['--autoplay-policy=no-user-gesture-required'])
        try:
            page = browser.new_page(viewport={'width':1360,'height':900})
            errors = dict(console=[],pageerror=[],unhandled=[],http=[],network=[])
            page.on('console',lambda msg: errors['console'].append(msg.text) if msg.type=='error' else None)
            page.on('pageerror',lambda e: errors['pageerror'].append(str(e)))
            page.on('response',lambda r: errors['http'].append([r.status,r.url]) if r.status>=400 else None)
            page.on('requestfailed',lambda r: errors['network'].append(r.url))
            page.add_init_script("window.rejections=[]; addEventListener('unhandledrejection',e=>rejections.push(String(e.reason)))")
            page.goto(f'http://127.0.0.1:{server.server_port}/docs/architecture/music_processing/dark_alchemy_sfx_audition.html')
            page.evaluate('async()=>{ await sfxLab.ready; await sfxLab.start(); }')
            Path('scratch/sfx_pipeline_logs').mkdir(parents=True, exist_ok=True)
            page.screenshot(path=f'scratch/sfx_pipeline_logs/t11d_audition_{server.server_port}.png')
            for width in (375,390,1360):
                page.set_viewport_size({'width':width,'height':900})
                if page.evaluate('document.documentElement.scrollWidth > innerWidth'):
                    raise RuntimeError(f'workbench overflow {width}')
            result = page.evaluate(audition)
            result['chrome'] = browser.version
            result['port'] = server.server_port
            result['rejectedPorts'] = rejected
            probe = page.evaluate(warning)
            result['guardDeltaDb'] = probe['guardDeltaDb']
            data = np.array(probe['channels'])
            sos = signal.butter(4,(2000,6000),btype='bandpass',fs=48000,output='sos')
            band = signal.sosfilt(sos,data,axis=1)[:,4800:]
            rms = np.sqrt(np.mean(band.reshape(2,2,4800)**2,axis=(1,2)))
            if not np.isfinite(rms).all() or min(rms)<1e-8: raise RuntimeError('invalid G21 tracks')
            result['warningDb'] = float(20*np.log10(rms[0]/rms[1]))
            errors['unhandled'] = page.evaluate('rejections')
            if any(errors.values()): raise RuntimeError(str(errors))
            result['errors'] = {key:len(entries) for key,entries in errors.items()}
            result['404'] = sum(s==404 for s,_ in errors['http'])
            print(json.dumps(result))
        finally:
            browser.close()
    finally:
        server.shutdown()
        thread.join()
    `));
    console.log('Chrome',JSON.stringify(browser));
    assert(browser.warningDb>=3,'warning margin '+browser.warningDb+' dB');
    assert(Number.isFinite(browser.guardDeltaDb) && Math.abs(browser.guardDeltaDb)<=0.1,'SFX pilot drift');
    pass(14,'guard 4/7/12, SFX pilot Δ '+browser.guardDeltaDb.toFixed(5)+' dB, warning 2–6 kHz '+browser.warningDb.toFixed(3)+' dB');
    assert.equal(browser.takes,144);
    pass(4,'144 unique OggS decoded and played over HTTP');
    assert.equal(browser.slots,40);
    assert(Object.values(browser.errors).every(n=>n===0));
    pass(15,'GPU Chrome 40 public calls, 144 individual buttons, synth, sequence, blind and burst');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const checks = [];
    runSfxBrowser((id, detail) => {
        checks.push(id);
        console.log('PASS SFX' + String(id).padStart(2, '0'), detail);
    });
    assert.deepEqual(checks.sort((a,b) => a-b), [4,14,15]);
    console.log('SFX browser 3/3 skipped=0');
}

#!/usr/bin/env node
// Short, real-time texture probe. No offline context or simulated transport.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

async function probe(quality) {
    const { SoundManager } = await import('/src/audio.js');
    const { MusicEngine } = await import('/src/music_engine.js');
    const { HybridMusicController } = await import('/src/audio/stem_bgm_player.js');
    const ctx = new AudioContext({ sampleRate:48000 });
    await ctx.resume();
    const sm = new SoundManager({ctx, autoLoadManifest:false});
    await sm.masterReady;
    const synth = new MusicEngine(sm, {quality});
    const music = new HybridMusicController(sm,synth,{initialMode:'hybrid'});
    await music.ready;
    const manifest = await (await fetch('/assets/audio/manifest.json')).json();
    await music.loadManifest({...manifest,loaded:true});
    await Promise.all([...music.stems.loadPromises.values()]);
    const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
    const meter = source => {
        const tap = ctx.createAnalyser();
        tap.fftSize = 2048;
        source.connect(tap);
        const wave = new Float32Array(tap.fftSize);
        return () => {
            tap.getFloatTimeDomainData(wave);
            let sum = 0;
            for (const v of wave) sum += v*v;
            return sum / wave.length;
        };
    };
    const busPower = meter(sm.bgmGain);
    const synthPower = meter(synth.mix.fx);
    const samples = [];
    const notes = [];
    const unsubscribe = music.subscribeTexture(event => {
        if (event.type==='bgm:note' && event.played) notes.push(event);
    });
    const windows = [];
    const mark = async (name, ms) => {
        const first = samples.length;
        const from = ctx.currentTime;
        await delay(ms);
        const slice = samples.slice(first).filter(x => x.t > from + .3);
        const rms = key => Math.sqrt(slice.reduce((sum,x)=>sum+x[key],0)/slice.length);
        const ids = new Set(notes.filter(x=>x.when>=from+.2 && x.when<ctx.currentTime).map(x=>x.textureId));
        windows.push({name, count:slice.length, bus:rms('bus'), synth:rms('synth'), ids:[...ids],
            version:music.getTextureDiagnostics().textureVersion, stem:music.stems.isStemActive()});
    };
    music.setSceneMode('combat');
    music.setIntensityLevel(5,{immediate:true});
    const start = ctx.currentTime;
    const timer = setInterval(()=>{
        const d = music.getMusicDiagnostics();
        samples.push({t:ctx.currentTime, nodes:d.ownedNodes, osc:d.activeOscillators,
            buffers:d.activeBufferSources, bus:busPower(), synth:synthPower()});
    },20);
    try {
        music.start();
        await delay(1800);
        await mark('Hybrid v2',4200);
        music.setTextureVersion(1);
        await mark('Hybrid v1',2300);
        music.setTextureVersion(2);
        music.setTextureSolo(['ostinato']);
        await mark('Hybrid solo',2500);
        music.setTextureSolo([]);
        music.setArrangement('layered');
        await delay(2300);
        await mark('Layered v2',4200);
        music.setTextureVersion(1);
        await mark('Layered v1',2300);
        music.setTextureVersion(2);
        music.setTextureSolo(['ostinato']);
        await mark('Layered solo',2600);
        music.setTextureSolo([]);
        music.setTextureMuted(['ostinato']);
        await mark('Layered muted',2300);
        music.setTextureMuted([]);
        const d = music.getMusicDiagnostics();
        const summary = (key,instant) => {
            const sorted = samples.map(x=>x[key]).sort((a,b)=>a-b);
            return {p95:sorted[Math.ceil(.95*sorted.length)-1], samplePeak:sorted.at(-1),
                peak:Math.max(sorted.at(-1),instant)};
        };
        return {quality, seconds:ctx.currentTime-start, windows, samples,
            nodes:summary('nodes',d.peakNodes), osc:summary('osc',d.peakActiveOscillators),
            buffers:summary('buffers',d.peakBuffers), late:d.lateSlots, duplicate:d.duplicateSlots,
            nextSlot:music.transport.nextSlot, rate:ctx.sampleRate};
    } finally {
        clearInterval(timer);
        unsubscribe();
        await music.dispose();
        await ctx.close();
    }
}

async function demoProbe() {
    const {music,sm} = window.bgmLab;
    const ctx = sm.ctx;
    const tap = ctx.createAnalyser();
    const wave = new Float32Array(tap.fftSize);
    sm.bgmGain.connect(tap);
    const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
    const events = [];
    const off = music.subscribeTexture(e=>{
        if (e.type==='bgm:note' && e.played) events.push(e);
    });
    const rms = () => {
        tap.getFloatTimeDomainData(wave);
        return Math.sqrt(wave.reduce((sum,v)=>sum+v*v,0)/wave.length);
    };
    const click = selector => {
        const button = document.querySelector(selector);
        if (!button || button.disabled) throw Error('Inaccessible control: '+selector);
        button.click();
    };
    const versions = [];
    const solos = [];
    await music.ready;
    await wait(1800);
    for (const id of ['v1','v2']) {
        click('[data-version="'+id+'"]');
        await wait(2350);
        versions.push({version:music.getTextureDiagnostics().textureVersion, rms:rms()});
    }
    for (const id of ['ostinato','metalSync','celloBow','violaInner','counterA','counterB']) {
        click('[data-solo="'+id+'"]');
        const start = ctx.currentTime;
        const after = () => events.filter(e=>e.when>start+1.5 && e.when<ctx.currentTime-.04);
        for (let i=0;i<230 && after().length===0;i++) await wait(80);
        const notes = after();
        const level = rms();
        click('[data-mute="'+id+'"]');
        const muteStart = ctx.currentTime;
        await wait(1200);
        const during = events.filter(e=>e.when>muteStart+.15 && e.when<ctx.currentTime);
        solos.push({id, rms:level, played:notes.length, only:notes.every(e=>e.textureId===id),
            muted:during.length>0 && during.every(e=>e.textureId!==id)});
        click('[data-mute="'+id+'"]');
    }
    const flavor = document.querySelector('[data-control="flavor"]');
    flavor.value = 'boss.crucible';
    flavor.dispatchEvent(new Event('change'));
    const signature = document.getElementById('bossSignature');
    for (let i=0;i<100 && !signature.textContent.includes('760 Hz');i++) await wait(100);
    await wait(700);
    const diagnostics = music.getMusicDiagnostics();
    off();
    sm.bgmGain.disconnect(tap);
    return {versions, solos, signature:signature.textContent, phrase:document.getElementById('phraseNow').textContent,
        active:document.getElementById('textureActive').textContent, errors:document.getElementById('errorText').textContent,
        late:diagnostics.lateSlots, duplicate:diagnostics.duplicateSlots};
}

const program = String.raw`
import json, sys, threading, datetime
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
sys.path.insert(0, str(Path("tests").resolve()))
from gpu_chrome import launch_gpu_chrome, sync_playwright

class Files(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path == '/':
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'<!doctype html><link rel="icon" href="data:,">')
        else:
            super().do_GET()

root = Path.cwd()
config = json.load(sys.stdin)
stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
out = root / 'scratch' / 'bgm_alignment_audio' / ('tx_browser_'+stamp+'.json')
report = {'tiers':[], 'errors':[], 'checks':{}}
def check(key, ok):
    report['checks'][key]=bool(ok)
    print('PASS' if ok else 'FAIL',key,flush=True)
def record():
    out.write_text(json.dumps(report,indent=2,ensure_ascii=False,allow_nan=False),encoding='utf8')
def errors(page):
    page.on('pageerror',lambda error: report['errors'].append(['pageerror',str(error)]))
    page.on('console',lambda msg: report['errors'].append(['console',msg.text]) if msg.type=='error' else None)
    page.on('response',lambda r: report['errors'].append(['http',r.status,r.url]) if r.status>=400 else None)
    page.on('requestfailed',lambda r:report['errors'].append(['resource',r.url,r.failure]))
    page.add_init_script("addEventListener('unhandledrejection',e=>console.error('unhandledrejection',String(e.reason)))")

with ThreadingHTTPServer(('127.0.0.1',0),Files) as server, sync_playwright() as pw:
    origin='http://127.0.0.1:'+str(server.server_port)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=launch_gpu_chrome(pw.chromium,headless=True,args=['--autoplay-policy=no-user-gesture-required'])
    report['chrome']=browser.version
    try:
        tiers=[('high',(360,84,18)),('medium',(260,64,12)),('low',(180,44,8))]
        for tier,limits in ([] if config['demoOnly'] else tiers):
            page=browser.new_page()
            errors(page)
            page.goto(origin+'/')
            v=page.evaluate(config['probe'],tier)
            report['tiers'].append(v)
            print(tier,round(v['seconds'],3),len(v['samples']),v['nodes'],v['osc'],v['buffers'],flush=True)
            check('TX13 '+tier, v['nextSlot']>100 and v['late']==v['duplicate']==0)
            check('TX17 '+tier,len(v['samples'])>=500 and all(0<v[k]['p95']<=v[k]['peak']<=cap
                for k,cap in zip(['nodes','osc','buffers'],limits)))
            for w in v['windows']:
                name=w['name']
                ok=(w['count']>20 and w['bus']>1e-6 and w['synth']>1e-6 and
                    w['stem']==name.startswith('Hybrid') and w['version']==(1 if name.endswith('v1') else 2))
                if name.endswith('solo'): ok=ok and w['ids']==['ostinato']
                if name.endswith('muted'): ok=ok and len(w['ids'])>=4 and 'ostinato' not in w['ids']
                if name.endswith('v2'): ok=ok and 'ostinato' in w['ids'] and len(w['ids'])>=8
                if name.endswith('v1'): ok=ok and not w['ids']
                check('TX20 '+tier+' '+name,ok)
            page.close()
            record()
        page=browser.new_page(viewport={'width':1440,'height':1050})
        errors(page)
        page.goto(origin+'/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html')
        page.wait_for_function('!!window.bgmLab')
        page.locator('[data-control=arrangement]').select_option('layered')
        page.locator('[data-control=scene]').select_option('combat')
        page.locator('#intensity').fill('5')
        page.locator('[data-action=start]').click()
        demo=page.evaluate(config['demo'])
        report['demo']=demo
        print('Demo',demo,flush=True)
        check('TX13 demo',demo['late']==demo['duplicate']==0)
        check('TX20 versions',[x['version'] for x in demo['versions']]==[1,2] and all(x['rms']>1e-6 for x in demo['versions']))
        for s in demo['solos']:
            check('TX20 '+s['id'],s['played']>0 and s['only'] and s['muted'] and s['rms']>1e-6)
        check('TX20 panel','760 Hz' in demo['signature'] and '/ 16' in demo['phrase'] and demo['active']!='—' and not demo['errors'])
        page.locator('.texture-panel').screenshot(path=str(out.with_suffix('.png')))
        page.set_viewport_size({'width':375,'height':812})
        check('TX20 mobile width',page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        report['release'] = page.evaluate("""async () => {
            const lab = window.bgmLab;
            const depth = lab.synth.mix.depth;
            const echo = [];
            for (const on of [true, false]) {
                lab.pauseVeil(on);
                await new Promise(resolve => setTimeout(resolve, 350));
                echo.push(depth.echo.gain.value);
            }
            const closed = [];
            for (let i = 0; i < 3; i++) {
                await lab.dispose();
                closed.push(lab.music.disposed && lab.sm.ctx.state === 'closed');
            }
            return {echo, closed};
        }""")
        r = report['release']
        print('Demo release',r,flush=True)
        check('Demo veil and triple dispose',r['echo'][0]<.001 and abs(r['echo'][1]-.15)<.001
              and r['closed']==[True,True,True])
        page.close()
        check('browser resources and errors',not report['errors'])
    finally:
        browser.close()
        server.shutdown()
        record()
        print(out,flush=True)
sys.exit(0 if report['checks'] and all(report['checks'].values()) and not report['errors'] else 1)
`;

const root = fileURLToPath(new URL('../', import.meta.url));
const python = 'C:\\Users\\Administrator\\AppData\\Local\\Python\\pythoncore-3.14-64\\python.exe';
const result = spawnSync(python, ['-B','-u','-c',program], {
    cwd:root, stdio:['pipe','inherit','inherit'],
    input:JSON.stringify({probe:probe.toString(),demo:demoProbe.toString(),demoOnly:process.argv.includes('--demo-only')}),
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

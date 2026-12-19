// Independent production-entry expectations and Web Audio node ledger.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { python, runSfxBrowser } from './validate_v17x_sfx_browser.mjs';
import { fileURLToPath } from 'node:url';
import { setImmediate as tick } from 'node:timers/promises';
import {
    DARK_ALCHEMY_SFX_SLOTS as base, EXTENDED_ALCHEMY_SFX_SLOTS as extended,
    normalizeAudioPackManifest, _resetManifestCacheForTests,
} from '../src/audio/audio_pack_manifest.js';
import { SoundManager } from '../src/audio.js';
import { rig } from './bgm_node_rig.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const read = name => JSON.parse(readFileSync(name, 'utf8'));
const pack = read('assets/audio/manifest.json');
const ledger = read('tools/sfx_pipeline/sfx_source_license_manifest.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const ids = Object.keys(pack.sfx);
const recipe = id => ledger.outputs.find(t => t.slotId === id);
const passed = new Set();
function pass(id, detail) {
    assert(!passed.has(id));
    passed.add(id);
    console.log('PASS SFX' + String(id).padStart(2, '0'), detail);
}
const calls = {
    gacha_shaker_clink: ['playGachaShakerClink'], gacha_gate_open: ['playGachaGateOpen'],
    gacha_wheel_open: ['playGachaWheelSlot', 'open'], gacha_wheel_locked: ['playGachaWheelSlot', 'locked'],
    gacha_rare_slowmo: ['playGachaRareSlowMo'], gacha_golden_reveal: ['playGachaGoldenReveal'],
    forge_peg_hit: ['playFusionPeg', 5, 1], forge_slot_land: ['playFusionSlotLand', 1],
    forge_orb_showcase: ['playFusionOrbShowcase'], forge_fever_start: ['playPlinkoFeverStart'],
    forge_evolve_burst: ['playFusionBurst'], fusion_charge: ['playFusionCharge'],
    anvil_strike: ['playAnvilStrike', 2], refine_quench_ok: ['playRefineOutcome', true],
    refine_crack: ['playRefineOutcome', false], peg_hit_normal: ['playHit', 'normal'],
    peg_hit_bounce: ['playHit', 'bounce'], combat_shoot: ['playShoot'],
    combat_hit_normal: ['playEnemyHit', 'normal'], combat_hit_critical: ['playEnemyHit', 'normal', { isCrit: true }],
    combat_hit_pyro: ['playEnemyHit', 'pyro'], combat_hit_cryo: ['playEnemyHit', 'cryo'],
    combat_hit_venom: ['playEnemyHit', 'venom'], combat_hit_lightning: ['playLightning'],
    combat_explosion: ['playExplosion'], combat_slash: ['playSlash'],
    combat_split: ['playEffect', 'split'], combat_shatter: ['playEffect', 'shatter'],
    pickup_collect: ['playCollect'], pickup_powerup: ['playPowerup'],
    boss_entrance: ['playBossEntrance'], boss_break: ['playBossBreak'],
    boss_enrage: ['playBossEnrage'], boss_defeat: ['playBossDefeat'],
    boss_warning: ['playBossTelegraphCue', 'crucible', 'volley'],
    shop_merchant_arrival: ['playMerchantArrival'], shop_purchase: ['playShopPurchase'],
    ui_brass_click: ['playUiClick'], crystal_parry: ['playCrystalParry'], danger_heartbeat: ['playDangerHeartbeat'],
};

function assets() {
    const { sfx, instruments, ...unchanged } = pack;
    assert.equal(instruments.entry, 'assets/audio/bgm_samples/bgm_samples_manifest.json');
    assert.match(instruments.packHash, /^[a-f0-9]{64}$/);
    assert.equal(sha(readFileSync(instruments.entry)), instruments.manifestSha256);
    const entry = read(instruments.entry);
    const root = 'assets/audio/bgm_samples/packs/' + instruments.packHash;
    assert.equal(entry.manifest, root + '/bgm_samples_manifest.json');
    assert.equal(sha(readFileSync(entry.manifest)), entry.manifestSha256);
    const version = read(entry.manifest);
    assert([1,2].includes(version.version));
    assert.equal(instruments.version, version.version);
    const count = version.version === 2 ? 144 : 124;
    const counts = {bass:12,cello:16,strings:22,pluck:11,bell:10,brass:18,choir:19,perc:version.version===2?36:16};
    for (const file of [instruments,entry,version]) {
        assert.equal(file.packHash, instruments.packHash);
        assert.equal(file.fileCount, count);
        assert.deepEqual(file.roles, counts);
    }
    assert.equal(version.zones.length,count);
    for (const [role,count] of Object.entries(counts)) {
        const dir = root + '/' + role;
        const oggs = readdirSync(dir).filter(f => f.endsWith('.ogg')).map(f => dir + '/' + f);
        assert.equal(oggs.length,count);
        assert.deepEqual(oggs.sort(),version.zones.filter(z => z.role === role).map(z => z.url).sort());
    }
    assert.equal(sha(JSON.stringify(unchanged)), 'cbc4d90aeb1d147425fbf5be4eddbc56923c88e10bfddcdbf91887539657ebfe', 'non-SFX manifest drift');
    assert.equal(Object.keys(base).length, 18);
    assert.equal(Object.keys(extended).length, 22);
    for (const id of ['anvil_strike','forge_slot_land','forge_fever_start','fusion_charge']) assert(id in extended);
    assert.deepEqual(new Set(ids), new Set(Object.keys(calls)));
    assert.deepEqual(new Set(ids), new Set(Object.keys({...base, ...extended})));
    const urls = new Set();
    let total = 0, basic = 0, files = 0, fours = 0;
    for (const id of ids) {
        const slot = sfx[id], ref = recipe(id);
        assert.equal(id in base, ref.slotNumber <= 18, id);
        assert([3,4].includes(slot.urls.length));
        if (slot.urls.length === 4) fours++;
        assert.equal(slot.bus, ref.bus, id);
        assert.equal(slot.mixMode, ref.mixMode, id);
        assert(Math.abs(20*Math.log10(slot.gain)-ref.gainDb) <= 0.1, id);
        for (const i of [0,1]) assert(Math.abs(slot.rateRange[i]-2**(ref.rateSemitones[i]/12)) < 1e-6, id);
        for (const [i,url] of slot.urls.entries()) {
            assert.equal(url, 'assets/audio/sfx/'+id+'_v'+(i+1)+'.ogg');
            const data = readFileSync(url);
            assert.equal(data.toString('ascii',0,4), 'OggS', url);
            assert(data.length > 1000 && data.length < 266240, url);
            const take = ledger.outputs.find(t => t.url === url);
            assert.equal(sha(data), take.sha256, url);
            assert.equal(take.layers.length, 3);
            assert(take.layers.every(l => l.license === 'CC0-1.0'));
            total += data.length;
            if (id in base) { basic += data.length; files++; }
            urls.add(url);
        }
    }
    assert.equal(fours,24);
    assert.equal(urls.size,144);
    assert.equal(readdirSync('assets/audio/sfx').filter(n=>/\.ogg$/i.test(n)).length,144);
    pass(1, '18 + 4 + 18 slots, 16x3 + 24x4; non-SFX unchanged');
    assert.equal(ledger.sources.length,112);
    assert.equal(new Set(ledger.sources.map(s=>s.sha256)).size,112);
    assert.doesNotMatch(JSON.stringify([pack.sfx,ledger]), /sci[-_ ]?fi|8[-_ ]?bit/i);
    pass(3, 'CC0 432 layer links, forbidden=0');
    assert(files>=36 && basic<2097152 && total<=3500000);
    pass(6, {files,basic,total});
}

function reachable(root, target, seen = new Set()) {
    if (root === target) return true;
    if (seen.has(root)) return false;
    seen.add(root);
    return [...root.edges ?? []].some(n => reachable(n,target,seen));
}
let clock = 10000;
const foley = ctx => [...ctx.sources].filter(n => n.buffer?.url);
function finish(sm) {
    for (const n of sm.ctx.sources) n.stop();
    sm.ctx.advance(sm.ctx.currentTime+0.01);
    assert.equal(sm._activeVoices,0);
    assert.equal(sm._voiceReleases.size,0);
}
function fire(sm,id,args=calls[id]) {
    const [name,...params] = args;
    sm[name](...params);
    return foley(sm.ctx);
}
function routes(sm) {
    const buses = { peg:[sm.pegDryGain,sm.pegWetGain], hall:[sm.sfxGain,sm.hallWetGain], master:[sm.sfxGain] };
    const multipliers = {forge_peg_hit:1.008, forge_orb_showcase:0.94, anvil_strike:0.99};
    let starts = 0, maxDb = 0;
    for (const id of ids) {
        const ref = recipe(id), urls = pack.sfx[id].urls;
        const previous = sm.ctx.live.size;
        for (let j=0;j<3*urls.length;j++) {
            clock += 1000;
            const sources = fire(sm,id);
            assert.equal(sources.length,1,id+' Foley count');
            const [src] = sources;
            assert.equal(src.buffer.url,urls[j%urls.length], id);
            assert.equal(sm.ctx.sources.size>1,ref.mixMode==='layer', id+' layer');
            const [gain] = src.edges;
            const pan = [...gain.edges].find(n=>n.kind==='StereoPanner');
            if (pan) assert(Math.abs(pan.pan.value)<=0.85);
            const edges = (pan??gain).edges;
            assert(edges.size===buses[ref.bus].length && buses[ref.bus].every(n=>edges.has(n)),id+' bus');
            const db = Math.abs(20*Math.log10(gain.gain.value)-ref.gainDb);
            assert(db<=0.1, id+' gain error dB='+db);
            maxDb = Math.max(maxDb,db);
            const rate = src.playbackRate.value/(multipliers[id]??1);
            assert(rate>=pack.sfx[id].rateRange[0]-1e-7 && rate<=pack.sfx[id].rateRange[1]+1e-7, id+' rate '+rate);
            starts++;
            finish(sm);
            assert.equal(sm.ctx.live.size,previous,id+' leaked edges');
        }
    }
    assert.equal(starts,432);
    pass(11,{slots:40,starts,maxDb});
}
function limits(sm) {
    const attempt = (id,ms,expected,args) => {
        clock += ms;
        assert.equal(fire(sm,id,args).length,expected,id+' after '+ms+'ms');
        finish(sm);
    };
    for (const id of ids) {
        for (const cd of [].concat(recipe(id).cooldownMs)) {
            const args = id==='danger_heartbeat' ? ['playDangerHeartbeat',cd===720?1:0.5] : calls[id];
            attempt(id,1000,1,args);
            if (cd) attempt(id,cd-1,0,args);
            attempt(id,cd?1:0,1,args);
            attempt(id,cd+1,1,args);
        }
    }
    for (const [id,ms] of [['peg_hit_normal',32],['combat_hit_normal',40]]) {
        attempt(id,1000,1);
        for (let j=0;j<35;j++) attempt(id,0,0);
        clock+=ms;
        const [src] = fire(sm,id);
        const boost = [...src.edges][0].gain.value/pack.sfx[id].gain;
        assert(boost>1.37 && boost<=1.38);
        finish(sm);
    }
    clock+=1000;
    sm.playHit('normal',5,0,{eventId:'same'});
    sm.playEnemyHit('normal',{eventId:'same',isCrit:true});
    assert.equal(foley(sm.ctx).length,1);
    finish(sm);
    for (let j=0;j<30;j++) sm._playFoleySlot('refine_quench_ok');
    assert.equal(sm._activeNormalVoices,20);
    for (let j=0;j<12;j++) sm._playFoleySlot('boss_warning',{priority:'high'});
    assert.equal(sm._activeVoices,28);
    assert.equal(foley(sm.ctx).length,28);
    finish(sm);
    pass(13,'40 CD boundaries (CD=0 immediate), merge 32/40 cap 1.38; 20+8 -> 0');
}

async function checkSlotIsolation(ctx, fetchImpl, requests) {
    const originalFetch = globalThis.fetch;
    const frequentlyUsed = ledger.outputs.filter(t => t.variant === 1 &&
        ((t.slotNumber >= 23 && t.slotNumber <= 31) || [36,39,40].includes(t.slotNumber)));
    const invalid = ['http://[', 'javascript:alert(1)', 'data:audio/ogg;base64,AAAA',
        'ftp://host/sample.ogg', 'bad\nname.ogg', '\tfile.ogg', 'bad\u007f.ogg', '   '];
    const valid = ['./a.ogg', '/b.ogg', 'https://cdn.example/c.ogg', 'http://localhost/d.ogg'];
    const probe = normalizeAudioPackManifest({sfx:{refine_crack:{urls:[...invalid,...valid]}}});
    assert.deepEqual(probe.sfx.refine_crack.urls,valid);
    for (const id of Object.keys(extended)) {
        const empty = normalizeAudioPackManifest({sfx:{[id]:[]}});
        assert.ok(Object.hasOwn(empty.sfx,id),id+' extension dropped');
        assert.deepEqual(empty.sfx[id].urls,[]);
    }
    let cases = 0, neighborStarts = 0, fallbacks = 0;
    let numericCases = 0, numericNeighborStarts = 0;
    try {
        for (const bad of ['refine_crack','forge_fever_start','peg_hit_normal']) {
            const [first,second] = pack.sfx[bad].urls;
            const casesForSlot = [null, {}, 7, 'file.ogg', [first], {urls:[]}, {urls:['http://[']},
                {urls:invalid}, {urls:[first,'http://[',second]}];
            const numericOverrides = [
                {gain:{toString:null}},
                {rateRange:[1,{toString:0}]},
                {rateRange:[{toString:null},1]},
            ];
            const matrix = casesForSlot.map(entry => ({entry}));
            for (const override of numericOverrides) {
                matrix.push({entry:{...pack.sfx[bad],...override}, field:Object.keys(override)[0]});
            }
            for (const {entry,field} of matrix) {
                const mixed = !field && entry?.urls?.[0] === first;
                const candidate = {...pack,sfx:{...pack.sfx,[bad]:entry}};
                const expected = id => id === bad && !field ? (mixed ? [first,second] : []) : pack.sfx[id].urls;
                const direct = normalizeAudioPackManifest(candidate);
                assert.ok(direct.sfx[bad],bad+' must retain a slot object');
                const defaults = base[bad] ?? extended[bad];
                if (field) assert.deepEqual(direct.sfx[bad][field],defaults[field],bad+' '+field);
                else if (!mixed) assert.equal(direct.sfx[bad].urls.length,0,bad);
                if (bad in extended) assert.ok(Object.hasOwn(direct.sfx,bad),'missing extension '+bad);
                assert.deepEqual(direct.sfx[bad].urls,expected(bad),bad);
                const manifestUrl = '/isolation-'+cases+'.json';
                const manifestRequests = [];
                globalThis.fetch = async url => {
                    manifestRequests.push(url);
                    return {ok:true,json:async()=>candidate};
                };
                const start = requests.length;
                const sm = new SoundManager({ctx,fetchImpl,manifestUrl,audioPackMode:'hybrid'});
                try {
                    await sm.packReady;
                    assert.deepEqual(manifestRequests,[manifestUrl]);
                    assert(sm.getAudioPackStatus().manifestLoaded);
                    const count = mixed || field ? 40 : 39;
                    assert.equal(sm.getAudioPackStatus().sfx.configuredSlots,count);
                    if (field) assert.deepEqual(sm.audioPackManifest.sfx[bad][field],defaults[field]);
                    const initial = [...Object.keys(base).flatMap(id=>expected(id).slice(0,2)),
                        ...frequentlyUsed.flatMap(t=>expected(t.slotId).slice(0,1))];
                    assert.deepEqual(requests.slice(start),initial,bad+' preload');
                    await sm.applyProductionAudioPack(candidate);
                    if (field) assert.deepEqual(sm.audioPackManifest.sfx[bad][field],defaults[field]);
                    const all = ids.flatMap(expected);
                    const status = sm.getAudioPackStatus().sfx;
                    assert.deepEqual([status.configuredSlots,status.loadedSlots,status.loadedFiles],[count,count,all.length]);
                    for (const id of ids) {
                        const ready = expected(id);
                        for (const url of ready.length ? [...ready,ready[0]] : [null]) {
                            clock += 1000;
                            const hits = fire(sm,id);
                            if (url) {
                                assert.deepEqual(hits.map(n=>n.buffer.url),[url],id+' rotation');
                                if (id !== bad) neighborStarts++;
                                if (field && id !== bad) numericNeighborStarts++;
                            } else {
                                assert.equal(hits.length,0,bad);
                                assert([...ctx.sources].some(n=>n.kind==='Oscillator'),bad+' immediate synth');
                                fallbacks++;
                            }
                            finish(sm);
                        }
                    }
                    await tick();
                    assert.deepEqual(requests.slice(start).sort(),all.sort(),bad+' unexpected fetch');
                    cases++;
                    if (field) numericCases++;
                } finally {
                    sm.dispose();
                }
            }
        }
    } finally {
        globalThis.fetch = originalFetch;
        _resetManifestCacheForTests();
    }
    assert.equal(cases-numericCases,27);
    assert.equal(numericCases,9);
    assert.equal(cases,36);
    assert(numericNeighborStarts >= numericCases*39);
    console.log('SFX12 numeric isolation', {numericCases,configured:40,numericNeighborStarts});
    assert.equal(fallbacks,24);
    console.log('SFX12 full manifest', {cases,neighbors:39,neighborStarts,fallbacks,mixed:3,invalidFetch:0});
}

async function checkAnvilCooldown(create) {
    for (const fallback of [false,true]) {
        const test = create();
        try {
            const peg = pack.sfx.forge_peg_hit;
            const anvil = fallback ? null : pack.sfx.anvil_strike;
            await test.applyProductionAudioPack({sfx:{anvil_strike:anvil,forge_peg_hit:peg}});
            clock += 1000;
            test.playAnvilStrike();
            const first = foley(test.ctx);
            assert.equal(first.length,1);
            assert.equal(first[0].buffer.url,(anvil || peg).urls[0]);
            clock += 10;
            test.ctx.advance(test.ctx.currentTime+0.010);
            test.playFusionPeg();
            const hits = foley(test.ctx);
            console.log('SFX12 anvil +10ms peg', {fallback, starts:hits.length, urls:hits.map(n=>n.buffer.url)});
            assert.equal(hits.length,2,'real peg suppressed after anvil fallback='+fallback);
            assert.equal(hits[1].buffer.url,peg.urls[fallback ? 1 : 0]);
        } finally {
            finish(test);
            test.dispose();
        }
    }
}

async function nodeChecks() {
    const {ctx,sm:initial,music,synth,cleanup} = rig();
    assert(synth.reverbSend && !reachable(initial.sfxGain,synth.reverbSend));
    const baseline = initial.sfxGain.gain.value;
    for (let i=1;i<=12;i++) {
        const state = music.guard.observe({id:i});
        assert.equal(state.db,i>=12?-4.5:i>=7?-3:i>=4?-1.5:0);
        assert.equal(initial.sfxGain.gain.value,baseline);
    }
    await cleanup();
    initial.dispose();
    ctx.advance(ctx.currentTime+1);
    assert.equal(ctx.live.size,0);
    let network=0, decoding=0, fetchPeak=0, decodePeak=0;
    const urls = [];
    const fetchImpl = async url => {
        urls.push(url);
        fetchPeak = Math.max(fetchPeak,++network);
        await tick();
        network--;
        return {ok:true, arrayBuffer:async()=>url};
    };
    const failed = new Set();
    ctx.decodeAudioData = async url => {
        decodePeak = Math.max(decodePeak,++decoding);
        await tick();
        decoding--;
        if (failed.has(url)) throw Error('controlled decoding failure');
        return {url,duration:0.1,length:4800,numberOfChannels:1};
    };
    const create = onSfxEvent => new SoundManager({ctx,autoLoadManifest:false,fetchImpl,audioPackMode:'hybrid',onSfxEvent});
    const sm = create();
    await sm.applyProductionAudioPack(pack,{preload:'critical'});
    assert.equal(urls.length,48);
    assert.equal(sm.packBuffers.size,48);
    assert.equal(urls.slice(0,36).filter(url=>/v[12]\.ogg$/.test(url)).length,36);
    const bytes = urls.reduce((s,u)=>s+readFileSync(u).length,0);
    assert(bytes<=1063500);
    for (const id of Object.keys(base)) assert(pack.sfx[id].urls.slice(0,2).every(u=>sm.packBuffers.has(u)));
    const pending = pack.sfx.boss_enrage.urls[0];
    assert.equal(sm._loadPackAudioUrl(pending),sm._loadPackAudioUrl(pending));
    await sm.applyProductionAudioPack(pack);
    assert.equal(urls.length,144);
    assert.equal(sm.packBuffers.size,144);
    assert(fetchPeak>0 && fetchPeak<=4 && decodePeak>0 && decodePeak<=2);
    console.log('preload', {files:48,bytes,fetchPeak,decodePeak,explicit:urls.length});
    routes(sm);
    limits(sm);
    const expectSynth = () => {
        clock+=1000;
        assert.equal(fire(sm,'refine_crack').length,0);
        assert([...ctx.sources].some(n=>n.kind==='Oscillator'));
        finish(sm);
    };
    sm.setAudioPackMode('synth',{persist:false});
    expectSynth();
    sm.setAudioPackMode('hybrid',{persist:false});
    sm.muted = true;
    for (const id of ids) {
        clock += 1000;
        fire(sm,id);
        assert.equal(ctx.sources.size,0,id+' mute');
    }
    sm.muted = false;
    const start = ctx.createBufferSource;
    const cursor = sm.packRoundRobin.refine_crack;
    ctx.createBufferSource = () => ({...start(),start(){throw Error('controlled start failure');}});
    assert.equal(sm._playFoleySlot('refine_crack'),false);
    assert.equal(sm.packRoundRobin.refine_crack,cursor);
    assert.equal(sm._activeVoices,0);
    ctx.createBufferSource = start;
    const crack = pack.sfx.refine_crack;
    const mini = {sfx:{refine_crack:crack}};
    const stale = sm.applyProductionAudioPack(mini);
    await tick();
    await sm.applyProductionAudioPack({sfx:{}});
    await stale;
    assert.equal(sm.packBuffers.size,0);
    expectSynth();
    for (const url of crack.urls) failed.add(url);
    const loading = sm.applyProductionAudioPack(mini);
    expectSynth();
    await loading;
    assert.equal(sm.packFailedUrls.size,4);
    const attempts = urls.length;
    expectSynth();
    await tick();
    assert.equal(urls.length,attempts);
    failed.clear();
    failed.add(crack.urls[1]);
    await sm.applyProductionAudioPack({...mini,packName:'partial'});
    for (const i of [0,2,3,0]) {
        assert.equal(fire(sm,'refine_crack')[0].buffer.url,crack.urls[i]);
        finish(sm);
    }
    sm.dispose();
    failed.clear();
    await checkAnvilCooldown(create);
    await checkSlotIsolation(ctx,fetchImpl,urls);
    pass(12,'432 starts, adjacent repeats=0; missing/pending/failed/synth/muted/partial/stale/start failure');
    for(let i=0;i<100;i++){
        const events = [];
        const test = create(event=>events.push(event.type));
        await test.applyProductionAudioPack(mini);
        test.playRefineOutcome(false);
        test.playHit('bounce');
        test.triggerMicroDuck('fx:test',{targetGain:0.6,durationMs:300});
        assert(foley(ctx).length && ctx.sources.size>1);
        assert(events.includes('ready') && events.includes('play') && test._microDuckTimers.size===1);
        test.dispose();
        test.dispose();
        ctx.advance(ctx.currentTime+1);
        for (const set of [ctx.live,ctx.sources,test._voiceReleases,test._microDuckTimers,test.packBuffers,test.packLoadPromises])
            assert.equal(set.size,0,'iteration '+i+' leaked '+[...set].map(n=>n.kind));
        assert.equal(test._activeVoices,0);
        assert(!test._onSfxEvent && !test._fallbackDucks?.size);
    }
    pass(16,'100 double dispose, graph/sources/timers/promises/voices=0 (legacy regressions run separately)');
}

assets();
const original = Object.getOwnPropertyDescriptor(globalThis,'performance');
Object.defineProperty(globalThis,'performance',{value:{now:()=>clock},configurable:true});
try { await nodeChecks(); }
finally { Object.defineProperty(globalThis,'performance',original); }

runSfxBrowser(pass);
const auditArgs = ['tools/sfx_pipeline/audit_sfx_pack.py','--strict','--manifest','assets/audio/manifest.json'];
console.log('python -X utf8 -B', ...auditArgs);
const audit = python(auditArgs);
console.log(audit);
assert.match(audit,/STRICT rebuilt=144\/144/);
assert.match(audit,/PASS slots=40 decoded=144\/144 .*sources=112\/112 forbidden=0 pairs=192 .*duplicates=0/);
for (const [id,detail] of [[2,'112 source hashes'],[5,'Vorbis 44.1k mono'],[7,'4x true peak, DC, clipping'],
    [8,'duration, edges and silence'],[9,'LUFS400 and spread'],[10,'192 pairs and unique PCM']]) pass(id,detail);
assert.deepEqual([...passed].sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i+1));
console.log('SFX 16/16 skipped=0');

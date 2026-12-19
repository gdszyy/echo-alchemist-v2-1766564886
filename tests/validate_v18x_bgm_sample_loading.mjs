import assert from 'node:assert/strict';
import {fixture, index, roles, sha, turn} from './bgm_sample_fixture.mjs';
import {normalizeAudioPackManifest,safeFiniteNumber} from '../src/audio/audio_pack_manifest.js';
import {rig} from './bgm_node_rig.mjs';

for (const bad of [NaN,Infinity,null,[],{},false,Symbol('x'),{toString:null},{valueOf(){throw Error()}}])
    assert.ok(Number.isNaN(safeFiniteNumber(bad)));
const healthy = fixture();
const stages = [];
healthy.bank.subscribe(s => stages.push(s));
const d = await healthy.bank.load(healthy.manifest);
assert.equal(d.loaded,144);
assert.equal(d.bytes,index.zones.reduce((sum,z)=>sum+z.bytes,0));
assert.equal(d.bytes,healthy.manifest.instruments.audioBytes);
assert.equal(healthy.calls.length,146);
assert.equal(new Set(healthy.calls).size,146);
assert.deepEqual(healthy.peak,{fetch:4,decode:2});
assert.ok(stages[0].loaded>0 && stages[0].loaded<=24 && stages[0].bytes<=1100000);
console.log('PASS P0',stages[0].loaded,stages[0].bytes,'fetch/decode',healthy.peak,'bytes',d.bytes);
healthy.bank.dispose();

// Replay Chromium's decoded dimensions against the actual pack and its hashes.
const zonesByHash = new Map(index.zones.map(z=>[z.sha256,z]));
function decodedFixture(rate, lengths) {
    const io = fixture();
    const {bank} = io;
    bank.ctx.sampleRate = rate;
    bank.ctx.decodeAudioData = async data => {
        const z = zonesByHash.get(sha(new Uint8Array(data)));
        const frames = lengths.get(z.id) ?? Math.round(z.frames*rate/z.sampleRate);
        return bank.ctx.createBuffer(z.channels,frames,rate);
    };
    return io;
}
const shortShots = ['perc_hatClosed_054_v1','perc_hatClosed_054_v2','perc_shaker_056_v1','perc_shaker_056_v2'];
for (const [rate,lengths] of [[44100,[6144,6046,3456,3400]],[48000,[6687,6580,3761,3700]]]) {
    const {bank,manifest} = decodedFixture(rate,new Map(shortShots.map((id,i)=>[id,lengths[i]])));
    const status = await bank.load(manifest,{full:true});
    assert.deepEqual(status.invalidRoles,[],JSON.stringify(status.errors));
    assert.ok(status.fullScanVerified && status.loaded===144 && status.readyRoles.length===8);
    const player = rig();
    player.synth.voices.sampler = bank;
    player.synth.syncProfile({stem:false});
    player.director.setScene('combat',{},0);
    for (const [i,id] of shortShots.entries()) {
        const {articulation,keyLo:midi,variant} = index.zones.find(z=>z.id===id);
        const note = {role:'perc',id,midi,articulation,variant,strictSample:true,velocity:96};
        const voice = player.synth.voices.scheduleNote(note,{when:player.ctx.currentTime+.02,durationSec:.125});
        assert.equal(voice?.zoneId,id);
        assert.equal(voice.voiceSource,'sample');
        assert.equal(voice.stopAt,voice.startedAt+lengths[i]/rate);
        player.ctx.advance(voice.stopAt);
    }
    console.log('PASS Vorbis short tails',rate,lengths,'144/144, four natural stops');
    await player.cleanup();
    bank.dispose();
}

// At 48 kHz the short side allows ceil(128*48000/44100)+4 = 144 frames.
const loopZone = index.zones.find(z=>z.loop);
for (const [id,delta,valid] of [[shortShots[1],-144,true],[shortShots[1],-145,false],
    [shortShots[1],2,true],[shortShots[1],3,false],[loopZone.id,-3,false],[loopZone.id,3,false]]) {
    const target = index.zones.find(z=>z.id===id);
    const rate = target.loop ? target.sampleRate : 48000;
    const {bank,manifest} = decodedFixture(rate,new Map([[id,target.frames*rate/target.sampleRate+delta]]));
    const status = await bank.load(manifest);
    assert.deepEqual(status.invalidRoles,valid ? [] : [target.role],id+' '+delta);
    if (!valid) assert.ok(status.errors.some(e=>e.id===id && e.reason==='decoded dimensions'));
    bank.dispose();
}
console.log('PASS Vorbis boundaries: one-shot -144/+2 accepted, -145/+3 and loop +/-3 rejected');

const notes = {bass:36,strings:62,cello:43,brass:52,perc:36,bell:72,choir:55,pluck:60};
const r = rig();
r.synth.syncProfile({stem:false});
r.director.setScene('combat',{},0);
for (const role of roles) {
    const target = index.zones.find(z => z.role===role);
    for (const fault of [
        {badFetch:url => url===target.url},
        {badDecode:z => z.id===target.id},
        {mutate:zones => zones.splice(zones.findIndex(z => z.id===target.id),1)},
        {mutate:zones => zones.find(z => z.id===target.id).url='../outside.ogg'},
        {mutate:zones => zones.find(z => z.id===target.id).tuneCents={toString:null}},
        {mutate:zones => zones.find(z => z.id===target.id).sha256='0'.repeat(64)},
    ]) {
        const {bank,manifest,calls} = fixture(fault);
        const result = await bank.load(manifest);
        assert.deepEqual(result.invalidRoles,[role]);
        assert.equal(result.readyRoles.length,7);
        assert.ok(!calls.includes('../outside.ogg'));
        r.synth.voices.sampler = bank;
        for (const other of roles) {
            const voice = r.synth.voices.scheduleNote({role:other,midi:notes[other],id:other},
                {when:r.ctx.currentTime+0.02,durationSec:0.4});
            assert.equal(voice?.voiceSource,role===other?'synth':'sample',role+' / '+other);
        }
        r.ctx.advance(r.ctx.currentTime+2);
        bank.dispose();
    }
}
await r.cleanup();
for (const patch of [{loopEnd:100},{tuneCents:35},{url:'https://example.invalid/a'},{url:'/outside'}]) {
    const {bank,manifest} = fixture({mutate:zones=>Object.assign(zones[0],patch)});
    assert.deepEqual((await bank.load(manifest)).invalidRoles,['bass']);
    bank.dispose();
}
console.log('PASS isolation 8 x 6 faults, unaffected voices 336/336; bad loop, pitch and paths rejected');
for (const [label,bad,mutate,mutateEntry] of [
    ['roles.bass=null','bass',null],
    ['entry.roles.bass=null','bass',null,entry => {entry.roles.bass=null;}],
    ['version.roles.bass=null','bass',(_,version) => {version.roles.bass=null;}],
    ['bass borrows cello id','bass',zones => {
        const {id,url,licenseId} = zones.find(z => z.role==='cello');
        Object.assign(zones.find(z => z.role==='bass'),{id,url,licenseId});
    }],
    ['pluck keyHi=48','pluck',zones => {zones.find(z => z.id==='pluck_pluck_048_v1').keyHi=48;}],
]) {
    const {bank,manifest} = fixture({mutate,mutateEntry});
    if (!mutate && !mutateEntry) manifest.instruments.roles = {...manifest.instruments.roles,bass:null};
    const status = await bank.load(normalizeAudioPackManifest(manifest));
    assert.deepEqual(status.invalidRoles,[bad]);
    assert.deepEqual(status.readyRoles,roles.filter(r => r!==bad));
    assert.equal(bank.isRoleReady(bad),false);
    assert.ok(bank.getVoiceBuffer('cello',43));
    assert.equal(bank.getVoiceBuffer(bad,bad==='pluck'?49:36),null);
    console.log('PASS',label,'ready='+status.readyRoles.length,'failed='+status.invalidRoles,'cello='+bank.isRoleReady('cello'));
    bank.dispose();
}
const small = fixture({maxDecodedBytes:28*2**20});
await small.bank.load(small.manifest);
assert.ok(small.bank.pcmBytes<=28*2**20 && small.bank.cache.size===128);
for (const z of index.zones.filter(z => z.loop && z.keyHi>=48 || z.loop && z.role!=='choir')) {
    const {buffer} = small.bank.cache.get(z.id);
    assert.equal(buffer.sampleRate,22050);
    assert.ok(Math.abs(buffer.duration-z.frames/z.sampleRate) <= 1/buffer.sampleRate);
    const voice = small.bank.getVoiceBuffer(z.role,z.rootMidi,z.articulation);
    assert.equal(voice.id,z.id);
    assert.equal(voice.playbackRate,2**(z.tuneCents/1200));
    assert.equal(voice.loopStart,z.loopStart);
    assert.equal(voice.loopEnd,z.loopEnd);
    assert.ok(voice.loopEnd<=buffer.duration);
}
small.bank.dispose();
// Independent decode counter so resetting the bank statistics cannot hide
// a second round of native decode calls. Include a pin across the reload.
for (const mib of [72,48,28]) {
    const decoded = [];
    const {bank,manifest,calls} = fixture({maxDecodedBytes:mib*2**20,waitDecode:z=>decoded.push(z.id)});
    const first = bank.load(manifest);
    const joined = bank.load(structuredClone(manifest));
    const status = await first;
    assert.deepEqual(await joined,status);
    const expected = {72:144,48:141,28:128}[mib];
    assert.deepEqual([status.residentTarget,status.loaded,status.verifiedCount,status.readyForPerformance],
        [expected,expected,expected,true]);
    const snapshot = () => [calls.length,decoded.length,new Set(decoded).size,bank.requested];
    const load1 = snapshot();
    assert.deepEqual(load1,[expected+2,expected,expected,expected]);
    const pinned = bank.getVoiceBuffer('bass',36);
    pinned.pin();
    const entry = bank.cache.get(pinned.id);
    const load2 = await bank.load(normalizeAudioPackManifest(manifest));
    assert.deepEqual(snapshot(),load1);
    assert.deepEqual(load2,status);
    assert.equal(bank.cache.get(pinned.id),entry);
    assert.equal(entry.pins,1);
    pinned.unpin();
    assert.equal(entry.pins,0);
    console.log('PASS same pack',mib,'MiB requests/decodes/unique/requested load1='+load1+' load2='+snapshot());
    const scan = await bank.load(manifest,{full:true});
    assert.deepEqual(snapshot(),[146,144,144,144]);
    assert.deepEqual([scan.loaded,scan.verifiedCount,scan.fullScanVerified,scan.evictions],[expected,144,true,0]);
    assert.ok(scan.peakManagedPcmBytes>=scan.pcmBytes && scan.peakManagedPcmBytes<=mib*2**20);
    await bank.load(manifest,{full:true});
    assert.deepEqual(snapshot(),[146,144,144,144]);
    const changed = structuredClone(manifest);
    changed.instruments.packHash = 'a'.repeat(64);
    const pending = bank.load(changed);
    assert.equal(bank.generation,status.generation+1);
    assert.equal(bank.cache.size,0);
    assert.ok((await pending).failed);
    bank.dispose();
}
for (let i=0;i<100;i++) {
    let release;
    const delayed = new Promise(resolve=>{release=resolve;});
    let waiting = false;
    const {bank,manifest} = fixture({waitDecode:async()=>{waiting=true;await delayed;}});
    const old = bank.load(manifest);
    for (let j=0;j<5000 && !waiting;j++) await turn();
    assert.ok(waiting);
    if (i%2) await bank.load(null);
    else bank.dispose();
    release();
    assert.equal((await old).stale,true);
    const end = bank.getDiagnostics();
    assert.deepEqual([end.loaded,end.bytes,end.inFlight,end.pcmBytes],[0,0,0,0]);
    bank.dispose();
}
console.log('PASS cache eviction and 100 delayed decodes across reload/dispose, stale writes=0');

// Match core.js ordering: the SFX loader is not awaited before the music reload.
for (const replacement of [{},{instruments:{}},{instruments:{entry:'../bad'}}]) {
    const {sm,music,synth,ctx,cleanup} = rig();
    let release, blocked = false;
    const gate = new Promise(resolve => { release = resolve; });
    let decoded = 0;
    const io = fixture({waitDecode:async () => {
        if (++decoded<=24) return;
        blocked=true;
        await gate;
    }});
    const bank = synth.sampler;
    bank.fetchImpl = io.bank.fetchImpl;
    ctx.decodeAudioData = io.bank.ctx.decodeAudioData;
    const apply = async input => {
        await Promise.all([sm.applyProductionAudioPack(input),music.loadManifest(input)]);
        return music.samplesReady;
    };
    const prior = apply(io.manifest);
    for (let n=0;n<5000 && !blocked;n++) await turn();
    assert.ok(blocked);
    const generation = bank.generation;
    assert.equal(bank.getDiagnostics().loaded,24);
    assert.equal(synth.mix.sampleBalance,true);
    await music.loadManifest({stems:{}});
    await music.loadManifest(io.manifest,{samples:false});
    assert.equal(bank.generation,generation);
    await apply(replacement);
    const snapshot = label => {
        const status = bank.getDiagnostics();
        assert.ok(status.generation>generation);
        assert.deepEqual([status.loaded,status.inFlight,status.pcmBytes,synth.mix.sampleBalance],[0,0,0,false]);
        assert.equal(bank.getVoiceBuffer('bass',36),null);
        console.log('PASS production',JSON.stringify(replacement),label,
            'generation='+generation+'->'+status.generation,'loadedCount='+status.loaded,'sampleBalance='+synth.mix.sampleBalance);
    };
    snapshot('reset');
    release();
    assert.equal((await prior).stale,true);
    snapshot('settled');
    const voice = synth.voices.scheduleNote({role:'bass',midi:36},{when:.1});
    assert.equal(voice.voiceSource,'synth');
    io.bank.dispose();
    await cleanup();
}

for (const explicit of [true,false]) {
    const {synth,music,ctx,cleanup} = rig();
    const {bank,manifest} = fixture();
    synth.sampler.fetchImpl = bank.fetchImpl;
    ctx.decodeAudioData = bank.ctx.decodeAudioData;
    await music.loadSamples(manifest);
    assert.equal(synth.mix.sampleBalance,true);
    const gen = synth.sampler.generation;
    if (explicit) await music.loadManifest({instruments:null},{samples:true});
    else await music.loadSamples({});
    assert.equal(synth.sampler.generation,gen+1);
    assert.equal(synth.sampler.cache.size,0);
    assert.equal(synth.mix.sampleBalance,false);
    bank.dispose();
    await cleanup();
}
console.log('PASS explicit reset paths: 144 -> 0');

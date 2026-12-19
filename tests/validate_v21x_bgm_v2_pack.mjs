import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import {index, pack} from './bgm_sample_fixture.mjs';
import {verifyV2Identity} from './bgm_v2_identity.mjs';
import {rig} from './bgm_node_rig.mjs';
import {getDrumKit, getSampleLoadPlan, selectDrumVariant} from '../src/audio/bgm_drum_kit.js';
import {installPeakLimiter} from '../src/audio/bgm_mix.js';
import {BGM_PROFILES} from '../src/audio/bgm_profiles.js';
import {LEITMOTIF_RANGES, gateLimit} from '../src/audio/bgm_leitmotif.js';

const raw = path => readFileSync(resolve(import.meta.dirname,'..',path));
const kit = getDrumKit(2);
assert.equal(Object.keys(getDrumKit(1)).length,8);
assert.equal(Object.keys(kit).length,18);
const {drums,plucks,rows,probes} = verifyV2Identity();

const sourceCents = [], residual = [];
for (const z of plucks) {
    const pitch = probes.get(z.id).pitch;
    const measured = 1200*Math.log2(pitch.hz/440)-(z.rootMidi-69)*100;
    assert(Math.abs(measured-pitch.cents)<.01 && Math.abs(measured)<=15);
    sourceCents.push(measured);
    residual.push(Math.abs(rows.get(z.id).measurements.pitch.cents+z.tuneCents));
}
assert(Math.max(...residual)<=15);
for (let key=48;key<=88;key++) assert(plucks.some(z=>key>=z.keyLo && key<=z.keyHi));
console.log('pluck 11/11 MIDI 48..88 cents',Math.min(...sourceCents),Math.max(...sourceCents),'residual',Math.max(...residual));

// Read actual Vorbis channel counts and final granules, independent of zone
// metadata. Allocate the corresponding 48 kHz Float32 planes in the Node rig.
// The strict offline audit, not this scheduling rig, decodes the signal.
function allocate(ctx,data) {
    const bytes = Buffer.from(data);
    const header = bytes.indexOf('\x01vorbis');
    const last = bytes.lastIndexOf('OggS');
    assert(header>0 && last>header && (bytes[last+5]&4));
    const frames = Number(bytes.readBigInt64LE(last+6));
    const rate = bytes.readUInt32LE(header+12);
    return ctx.createBuffer(bytes[header+11],Math.ceil(frames*ctx.sampleRate/rate),ctx.sampleRate);
}

// v2 equivalent of the v1 289 x 4 playable-zone matrix, with twenty more
// trigger/variant pairs. Reduced tiers route absent second takes to RR1.
function testPlayable(bank,quality) {
    assert(!bank.inspectVoiceZone('perc',54,'hatOpen').valid);
    assert(!bank.inspectVoiceZone('perc',37,'kick',{note:{variant:3}}).valid);
    const ids = new Set();
    let count = 0;
    function check(role,midi,articulation,variant) {
        const limit = Math.min(2,gateLimit({role,articulation}));
        const release = {strings:.12,pluck:.12,bell:.56,brass:.16,perc:.13}[role] ?? .15;
        for (const gateSec of [.05,limit]) for (const releaseSec of [undefined,release]) {
            const note = {role,midi,articulation,variant,releaseSec};
            const z = bank.inspectVoiceZone(role,midi,articulation,{note,gateSec,durationSec:gateSec});
            assert(z.valid && z.resident && z.articulation===articulation,JSON.stringify([note,z]));
            ids.add(z.zoneId);
            count++;
        }
    }
    for (const [role,[lo,hi]] of Object.entries(LEITMOTIF_RANGES)) {
        if (role==='perc') continue;
        const kinds = new Set(index.zones.filter(z=>z.role===role).map(z=>z.articulation));
        for (const kind of kinds) for (let key=lo;key<=hi;key++) {
            if ((kind==='vowel' && key>59) || (kind==='tubular' && key>78) || (kind==='hand' && key<79)) continue;
            check(role,key,kind);
        }
    }
    for (const [kind,{midi}] of Object.entries(kit)) for (const rr of [1,2]) check('perc',midi,kind,rr);
    assert.equal(count,309*4);
    assert(ids.size>={high:122,medium:119,low:110}[quality]);
    console.log(quality,'playable',count,'zone IDs',ids.size);
}

function testKit({synth,ctx,director}) {
    synth.syncProfile({stem:false});
    director.setScene('combat',{},0);
    const voices = synth.voices;
    const play = (z,when,generation=1) => {
        const note = {role:'perc',id:z.id,articulation:z.articulation,midi:z.keyLo,variant:z.variant,
            strictSample:true,velocity:96,generation};
        const voice = voices.scheduleNote(note,{when,durationSec:.125});
        assert.equal(voice?.zoneId,z.id);
        const [src] = [...ctx.sources].filter(node=>voice.nodes.includes(node));
        assert.equal(src.kind,'BufferSource');
        assert.equal(src.buffer,synth.sampler.cache.get(z.id).buffer);
        assert.equal(voice.playbackMode,'oneShot');
        assert.equal(voice.osc,0);
        assert(!src.loop);
        assert.equal(src.end,voice.stopAt);
        assert.equal(src.end,src.startAt+src.buffer.duration/src.playbackRate.value);
        return voice;
    };
    const tails = [];
    for (const z of drums) {
        const voice = play(z,ctx.currentTime+.02);
        const seconds = voice.stopAt-voice.startedAt;
        const {minSec,maxSec} = kit[z.articulation];
        assert(seconds>=minSec-1e-6 && seconds<=maxSec+1/ctx.sampleRate);
        if (['crash','gong'].includes(z.articulation)) {
            assert(seconds>=2.5);
            tails.push(seconds.toFixed(3));
        }
        ctx.advance(voice.stopAt-.001);
        assert.equal(voices.allocator.tickets.size,1);
        ctx.advance(voice.stopAt);
        assert.equal(voices.allocator.tickets.size,0);
    }
    assert.deepEqual([voices.sampleHits,voices.fallbacks,voices.peakOsc],[24,0,0]);
    assert.equal(tails.length,4);
    console.log('oneShot 24/24 osc=0 fallbacks=0 Crash/Gong seconds',tails);
    const t = ctx.currentTime+.03;
    const hat = kind => drums.find(z=>z.articulation===kind);
    const open = play(hat('hatOpen'),t);
    const future = play(hat('hatOpen'),t+.30);
    const initial = open.stopAt;
    const live = ctx.live.size;
    const closed = play(hat('hatClosed'),t+.1);
    assert.equal(ctx.live.size-live,closed.nodes.length);
    assert.equal(future.stopAt,future.audibleEnd);
    assert.equal(voices.hatChokes,1);
    const ms = (open.stopAt-closed.startedAt)*1000;
    assert(ms>=6 && ms<=8 && open.stopAt<initial);
    assert(open.env.gain.events.some(([v,time])=>time===closed.startedAt && v<=.0001));
    ctx.advance(open.stopAt-.0001);
    assert.equal(voices.allocator.tickets.size,3);
    ctx.advance(open.stopAt);
    assert.equal(voices.allocator.tickets.size,2);
    ctx.advance(future.stopAt);
    assert.equal(voices.allocator.tickets.size,0);
    const later = ctx.currentTime+.02;
    const stale = play(hat('hatOpen'),later,2);
    play(hat('hatClosed'),later+.05,3);
    assert.equal(stale.stopAt,stale.audibleEnd);
    ctx.advance(stale.stopAt);
    assert.equal(voices.allocator.tickets.size,0);
    console.log('Hat choke',ms.toFixed(3),'ms extra nodes=0 tickets 3->2->0 future open preserved');
}

async function testRoom({ctx,base,music,synth}) {
    // Count the Stage and limiter as live nodes, as in the modern mix rig.
    const processors = new Map();
    for (const file of ['stage','peak_limiter']) {
        runInNewContext(raw('src/audio/bgm_'+file+'.worklet.js').toString(),{
            AudioWorkletProcessor:class {},sampleRate:ctx.sampleRate,
            registerProcessor:(name,type)=>processors.set(name,type),
        });
    }
    music.setArrangement('layered');
    music.setScoreMode('leitmotif');
    const mix = synth.mix;
    ctx.audioWorklet = {async addModule() {}};
    globalThis.AudioWorkletNode = class {
        constructor(ctx,name) {
            const node = ctx.createGain();
            node.parameters = new Map(processors.get(name).parameterDescriptors.map(p=>[p.name,new node.gain.constructor()]));
            node.port = {postMessage(){},close(){}};
            return node;
        }
    };
    try {
        await mix.depth.installStage();
        mix.limiter = mix.own(await installPeakLimiter(ctx,mix.userGain,mix.output));
        assert(mix.depth.stage && mix.limiter);
    } finally { delete globalThis.AudioWorkletNode; }
    music.requestMusicalScene({scene:'sanctuary',level:0});
    music.start();
    const strike = critical => synth.voices.scheduleNote({id:'full'+ctx.sources.size,
        role:'strings',midi:60,priority:90,critical},{when:.1,durationSec:1});
    while (ctx.sources.size<22) assert(strike(false));
    for (let i=0;i<6;i++) assert(strike(true));
    assert.equal(strike(true),null);
    const live = () => {
        const count = ctx.live.size-base.size;
        const d = music.getMusicDiagnostics();
        assert.equal(ctx.sources.size,28);
        assert.equal(d.activeBufferSources,28);
        assert.equal(d.activeOscillators,0);
        assert.equal(d.ownedNodes,count);
        assert.equal(d.peakNodes,count);
        assert(count<=176);
        return count;
    };
    const before = live();
    mix.setScene(BGM_PROFILES.combat,.1);
    assert.equal(live(),before+2);
    console.log('Low 22+6 FX room',before,'->',live(),'/180');
}

for (const [quality,count,cap] of [['high',144,72],['medium',141,48],['low',128,28]]) {
    const r = rig(quality);
    const bank = r.synth.sampler;
    bank.fetchImpl = async url => new Response(raw(url));
    r.ctx.decodeAudioData = async data => allocate(r.ctx,data);
    const d = await bank.load(pack,{full:true});
    assert.deepEqual(d.errors,[]);
    assert(d.readyForPerformance && d.fullScanVerified);
    assert.equal(d.verifiedCount,144);
    assert.equal(d.residentCount,count);
    const plan = getSampleLoadPlan({quality,packVersion:2,zones:index.zones});
    const preview = getSampleLoadPlan({quality,packVersion:2,scene:'combat'});
    assert.deepEqual(new Set(preview.requiredZoneIds),new Set(plan.requiredZoneIds));
    assert.equal(preview.estimatedPcmBytes,plan.estimatedPcmBytes);
    assert.deepEqual(new Set(bank.cache.keys()),new Set(plan.requiredZoneIds));
    let bytes = 0;
    for (const {buffer} of bank.cache.values()) {
        for (let c=0;c<buffer.numberOfChannels;c++) bytes += buffer.getChannelData(c).byteLength;
    }
    assert.equal(bytes,d.pcmBytes);
    assert.equal(bytes,plan.estimatedPcmBytes);
    assert(bytes<=d.peakManagedPcmBytes && d.peakManagedPcmBytes<=cap*2**20);
    assert.equal(d.conversionScratchBytes+d.inFlightDecodedBytes,0);
    for (const [articulation,variants] of Object.entries(plan.variantsByArticulation)) {
        const sequence = () => [0,1,2,3].map(strokeIndex=>
            selectDrumVariant({articulation,strokeIndex,velocity:strokeIndex%2?110:72},{quality,packVersion:2,seed:67}));
        assert.deepEqual(sequence(),sequence());
        assert.deepEqual(new Set(sequence()),new Set(variants));
        if (variants.length===2) {
            const rr = sequence();
            assert(rr.every((n,i)=>!i || n!==rr[i-1]));
        }
        for (const variant of [1,2]) {
            const selected = bank.getVoiceBuffer('perc',kit[articulation].midi,articulation,{note:{variant}});
            assert.equal(selected.variant,variants.includes(variant)?variant:1);
        }
    }
    console.log(quality,'resident',count,'PCM bytes',bytes,'MiB',(bytes/2**20).toFixed(5),
        'peak incl. decoder',(d.peakManagedPcmBytes/2**20).toFixed(5));
    testPlayable(bank,quality);
    if (quality==='high') testKit(r);
    if (quality==='low') await testRoom(r);
    await r.cleanup();
}
console.log('PASS v2 pack, working sets and percussion lifecycle');

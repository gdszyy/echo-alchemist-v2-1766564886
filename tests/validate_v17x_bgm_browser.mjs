#!/usr/bin/env node
/** Real Chrome BGM exercise. Python Playwright is used so no Node packages are required. */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const python = 'C:\\Users\\Administrator\\AppData\\Local\\Python\\pythoncore-3.14-64\\python.exe';

const program = String.raw`
import argparse
import array
import base64
import bisect
import contextlib
import datetime
import functools
import json
import math
import os
from pathlib import Path
import re
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import URLError
from urllib.parse import urlparse
from urllib.request import urlopen

ROOT = Path.cwd()
PROGRAM_START = time.monotonic()
PROGRAM_STARTED_AT = datetime.datetime.now(datetime.timezone.utc).isoformat()
sys.path.insert(0, str(ROOT / 'tests'))
from gpu_chrome import launch_gpu_chrome
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://localhost:3002/docs/architecture/music_processing/dark_alchemy_music_layer_demo.html')
parser.add_argument('--minutes', type=float, default=30)
parser.add_argument('--switches', type=int, default=240)
parser.add_argument('--lifecycles', type=int, default=100)
parser.add_argument('--smoke', action='store_true')
parser.add_argument('--functional-only', action='store_true', help='run full functional scenarios with independently reviewed PCM, without endurance')
parser.add_argument('--regression', action='store_true', help='run short browser scenarios, hybrid, guard and lifecycle checks without endurance')
parser.add_argument('--scenarios-only', help='comma-separated S1,S2,S3,S4; runs only those real button scenarios')
parser.add_argument('--click-only', action='store_true', help='run deterministic offline click-control fixtures only')
parser.add_argument('--timing-only', action='store_true', help='rerun production offline grid/transition timing assertions in memory')
parser.add_argument('--stream-only', action='store_true', help='test bounded live PCM evidence delivery')
parser.add_argument('--frame-only', action='store_true', help='inspect frame-clock anomalies against a known continuous oscillator')
parser.add_argument('--review-report', help='independently recompute stored operation PCM candidates from a JSON report')
parser.add_argument('--review-selftest', action='store_true', help='validate the independent candidate classifier with known controls')
parser.add_argument('--report')
args = parser.parse_args()
if args.minutes <= 0 or args.switches < 0 or args.lifecycles < 1:
    parser.error('minutes and lifecycles must be positive and switches nonnegative')
if sum(bool(x) for x in (args.smoke, args.functional_only, args.regression, args.scenarios_only, args.click_only, args.timing_only, args.stream_only, args.frame_only, args.review_report, args.review_selftest)) > 1:
    parser.error('short-test and review options are mutually exclusive')
selected_scenarios = [s.strip().upper() for s in args.scenarios_only.split(',')] if args.scenarios_only else []
if selected_scenarios and (not all(s in ('S1','S2','S3','S4') for s in selected_scenarios) or len(set(selected_scenarios)) != len(selected_scenarios)):
    parser.error('--scenarios-only accepts unique S1,S2,S3,S4 entries')
if (args.functional_only or args.regression or args.click_only or args.timing_only or args.stream_only or args.frame_only or
    args.review_report or args.review_selftest or selected_scenarios) and sys.platform == 'win32':
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x00004000)
if args.report:
    report_path = Path(args.report).resolve()
    allowed = [(ROOT / 'scratch' / 'bgm_alignment_audio').resolve(), Path(os.environ['TEMP']).resolve()]
    if report_path.suffix.lower() != '.json' or not any(report_path.is_relative_to(p) for p in allowed):
        parser.error('report must be a JSON file in system TEMP or scratch/bgm_alignment_audio')
else:
    timestamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    report_path = (ROOT / 'scratch' / 'bgm_alignment_audio' / ('browser_' + timestamp + '.json')).resolve()

# Install before any page code constructs the audio context. Records contain IDs,
# not node references, so the observer cannot itself retain an audio graph.
OBSERVER = r'''(() => {
    // A short PCM excerpt cannot initialise the limiter's 80 ms release or
    // its stereo energy history. Observe the real processor before each block.
    // Only a test-side copy of the module gains this read-only observer.
    const addModule = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = async function(url, options) {
        if (!String(url).endsWith('/bgm_peak_limiter.worklet.js')) return addModule.call(this, url, options);
        const response = await fetch(url);
        if (!response.ok) throw Error('Missing limiter module');
        const observe = [
            'const render = TruePeak.prototype.process;',
            'TruePeak.prototype.process = function(inputs, outputs) {',
            '    const lane = this.deClick ? "synth" : "master";',
            '    if (!this.closed) globalThis.__peakReaders?.[lane]?.(this);',
            '    return render.call(this, inputs, outputs);',
            '};'
        ].join('\n');
        const blob = new Blob([await response.text(), '\n', observe], {type: 'text/javascript'});
        const local = URL.createObjectURL(blob);
        try { return await addModule.call(this, local, options); }
        finally { URL.revokeObjectURL(local); }
    };
    const state = {group: 0, nextId: 1, records: new Map(), timers: new Map(), contexts: 0, referenceStarts:[],
        suspendedCreations: [], rejections: [], errors: []};
    const ids = new WeakMap();
    const nodeItems = new WeakMap();
    const bufferIds = new WeakMap();
    let nextBufferId = 1;
    const record = (node, kind) => {
        if (!node || ids.has(node)) return node;
        const id = state.nextId++;
        ids.set(node, id);
        const item = {id, group: state.group, kind, edges: [], started: false,
            stopped: false, ended: false, loop: false};
        nodeItems.set(node, item);
        state.records.set(id, item);
        if ((kind === 'Oscillator' || kind === 'BufferSource') && node.context.state === 'suspended') {
            state.suspendedCreations.push({id, group: item.group, kind});
        }
        if (typeof node.addEventListener === 'function' &&
            (kind === 'Oscillator' || kind === 'BufferSource')) {
            node.addEventListener('ended', () => {
                item.ended = true;
                if (item.group === 0 && !item.edges.length) state.records.delete(item.id);
            }, {once: true});
        }
        return node;
    };
    const destinationId = node => {
        if (!ids.has(node)) ids.set(node, state.nextId++);
        return ids.get(node);
    };
    for (const name of ['AudioContext', 'webkitAudioContext']) {
        const Original = window[name];
        if (!Original) continue;
        window[name] = new Proxy(Original, {construct(target, args, newTarget) {
            state.contexts++;
            return Reflect.construct(target, args, newTarget);
        }});
    }
    const methods = ['Oscillator', 'BufferSource', 'Gain', 'BiquadFilter', 'StereoPanner',
        'Delay', 'Convolver', 'DynamicsCompressor', 'WaveShaper', 'ChannelSplitter',
        'ChannelMerger', 'Analyser', 'ScriptProcessor', 'ConstantSource'];
    for (const kind of methods) {
        const name = 'create' + kind;
        const original = BaseAudioContext.prototype[name];
        if (original) BaseAudioContext.prototype[name] = function(...args) {
            return record(original.apply(this, args), kind);
        };
    }
    if (window.AudioWorkletNode) {
        const Original = window.AudioWorkletNode;
        window.AudioWorkletNode = new Proxy(Original, {construct(target, args, newTarget) {
            return record(Reflect.construct(target, args, newTarget), 'AudioWorklet');
        }});
    }
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(destination, ...args) {
        const result = connect.call(this, destination, ...args);
        const item = nodeItems.get(this);
        if (item) {
            state.records.set(item.id, item);
            const edge = {destination: destinationId(destination), output: args[0] || 0, input: args[1] || 0};
            if (!item.edges.some(e => e.destination === edge.destination && e.output === edge.output && e.input === edge.input)) item.edges.push(edge);
        }
        return result;
    };
    const disconnect = AudioNode.prototype.disconnect;
    AudioNode.prototype.disconnect = function(...args) {
        const result = disconnect.apply(this, args);
        const item = nodeItems.get(this);
        if (item) {
            if (!args.length) item.edges = [];
            else if (typeof args[0] === 'number') item.edges = item.edges.filter(e => e.output !== args[0]);
            else {
                const id = ids.get(args[0]);
                item.edges = item.edges.filter(e => !(e.destination === id &&
                    (args.length < 2 || e.output === args[1]) && (args.length < 3 || e.input === args[2])));
            }
            if (item.group === 0 && !item.edges.length &&
                (!(item.kind === 'Oscillator' || item.kind === 'BufferSource') || item.ended)) {
                state.records.delete(item.id);
            }
        }
        return result;
    };
    for (const type of [window.OscillatorNode, window.AudioBufferSourceNode, window.ConstantSourceNode]) {
        if (!type) continue;
        for (const action of ['start', 'stop']) {
            const original = type.prototype[action];
            if (!original) continue;
            type.prototype[action] = function(...args) {
                const result = original.apply(this, args);
                const item = nodeItems.get(this);
                if (item) { item[action === 'start' ? 'started' : 'stopped'] = true; item.loop = !!this.loop; }
                if(action === 'start' && item?.kind === 'BufferSource' && this.buffer && window.bgmLab?.sm?.bgmToneBus) {
                    const target=ids.get(window.bgmLab.sm.bgmToneBus);
                    const reference=item.edges.some(edge=>state.records.get(edge.destination)?.edges.some(next=>next.destination===target));
                    if(reference) {
                        if(!bufferIds.has(this.buffer)) bufferIds.set(this.buffer,nextBufferId++);
                        state.referenceStarts.push({id:item.id,bufferId:bufferIds.get(this.buffer),duration:this.buffer.duration,
                            when:args[0] ?? 0,offset:args[1] ?? 0,loopStart:this.loopStart,loopEnd:this.loopEnd});
                    }
                }
                return result;
            };
        }
    }
    for (const repeat of [false, true]) {
        const setName = repeat ? 'setInterval' : 'setTimeout';
        const clearName = repeat ? 'clearInterval' : 'clearTimeout';
        const nativeSet = window[setName], nativeClear = window[clearName];
        window[setName] = function(callback, delay, ...args) {
            if (typeof callback !== 'function') return nativeSet(callback, delay, ...args);
            const group = state.group;
            let id;
            const wrapped = (...values) => {
                if (!repeat) state.timers.delete(id);
                const previous = state.group; state.group = group;
                try { return callback(...values); } finally { state.group = previous; }
            };
            id = nativeSet(wrapped, delay, ...args);
            if (group) state.timers.set(id, {group, repeat});
            return id;
        };
        window[clearName] = function(id) { state.timers.delete(id); return nativeClear(id); };
    }
    addEventListener('unhandledrejection', e => state.rejections.push(String(e.reason?.stack || e.reason)));
    window.__audioObserver = {
        state,
        begin(group) { state.group = group; },
        connected(source, destination) {
            const target = ids.get(destination), start = ids.get(source);
            if (!target || !start) return false;
            const pending = [start], visited = new Set();
            while (pending.length) {
                const id = pending.shift();
                if (id === target) return true;
                if (visited.has(id)) continue;
                visited.add(id);
                for (const edge of state.records.get(id)?.edges || []) pending.push(edge.destination);
            }
            return false;
        },
        snapshot(group) {
            const items = [...state.records.values()].filter(r => r.group === group);
            const sources = items.filter(r => r.kind === 'Oscillator' || r.kind === 'BufferSource');
            return {created: items.length, connections: items.reduce((n, r) => n + r.edges.length, 0),
                pendingTimers: [...state.timers.values()].filter(t => t.group === group).length,
                runningSources: sources.filter(r => r.started && !r.ended).map(r => ({...r})),
                unconnectedStops: sources.filter(r => r.started && r.loop && !r.stopped).map(r => r.id),
                residual: items.filter(r => r.edges.length).map(r => ({id: r.id, kind: r.kind, edges: r.edges}))};
        },
        since(id) {
            const items=[...state.records.values()].filter(r=>r.id>=id);
            return {connections:items.reduce((n,r)=>n+r.edges.length,0),
                runningSources:items.filter(r=>(r.kind==='Oscillator'||r.kind==='BufferSource') && r.started && !r.ended),
                residual:items.filter(r=>r.edges.length).map(r=>({id:r.id,group:r.group,kind:r.kind,edges:r.edges}))};
        }
    };
})();'''

CALIBRATE = r'''async () => {
    const ctx=window.bgmLab.sm.ctx;
    const source=ctx.createBufferSource(), buffer=ctx.createBuffer(1,128,ctx.sampleRate);
    const processor=ctx.createScriptProcessor(2048,2,2), mute=ctx.createGain();
    mute.gain.value=0; buffer.getChannelData(0)[0]=.8; source.buffer=buffer;
    source.connect(processor); processor.connect(mute); mute.connect(ctx.destination);
    const scheduled=ctx.currentTime+.3;
    const latency=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('PCM probe calibration did not observe the scheduled pulse')),3000);
        processor.onaudioprocess=event=>{
            const data=event.inputBuffer.getChannelData(0);
            for(let i=0;i<data.length;i++) if(Math.abs(data[i])>.4) {
                clearTimeout(timeout); resolve(event.playbackTime+i/ctx.sampleRate-scheduled); break;
            }
        };
        source.start(scheduled);
    });
    source.disconnect(); processor.disconnect(); mute.disconnect();
    window.__probeLatency=latency;
    return {latencySeconds:latency,sampleRate:ctx.sampleRate,scheduled};
}'''

PROBES = r'''() => {
    const lab = window.bgmLab, ctx = lab.sm.ctx;
    function probe(input, label) {
        const processor = ctx.createScriptProcessor(2048, 2, 2);
        const silence = ctx.createGain(); silence.gain.value = 0;
        const result = {label, sampleRate: ctx.sampleRate, samples: 0, sumSquares: 0, peak: 0, origin:null,
            clipped: 0, nonfinite: 0, maxDifference: 0, dangerousWindows: 0, effectiveWindows: 0,
            minCorrelation: 1, dangerousDetails:[], callbackCount: 0, lastL: 0, lastR: 0, chunks: [],
            candidateCount:0, candidates:[], milliseconds:[], millisecond:{n:0,power:0,diffPower:0,peak:0,diff:0},
            marks:[], markCursor:0, timingGaps:[], chunk: {n:0, x:0, y:0, xx:0, yy:0, xy:0}};
        const ringLength=Math.ceil(ctx.sampleRate*1.0), ringL=new Float32Array(ringLength), ringR=new Float32Array(ringLength);
        const chunkSize = Math.round(ctx.sampleRate * .01);
        const msSize = Math.round(ctx.sampleRate * .001);
        processor.onaudioprocess = event => {
            const a = event.inputBuffer.getChannelData(0);
            const b = event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : a;
            const actualStart=event.playbackTime-window.__probeLatency;
            if(result.origin===null) result.origin=actualStart;
            else {
                const delta=actualStart-(result.origin+result.samples/ctx.sampleRate);
                if(Math.abs(delta)>2/ctx.sampleRate) result.timingGaps.push({sample:result.samples,seconds:delta});
            }
            result.callbackCount++;
            for (let i = 0; i < a.length; i++) {
                const x = a[i], y = b[i], c = result.chunk;
                if (!Number.isFinite(x) || !Number.isFinite(y)) { result.nonfinite++; continue; }
                ringL[result.samples%ringLength]=x; ringR[result.samples%ringLength]=y;
                result.samples++;
                result.sumSquares += (x*x + y*y) / 2;
                result.peak = Math.max(result.peak, Math.abs(x), Math.abs(y));
                if (Math.abs(x) >= 1 || Math.abs(y) >= 1) result.clipped++;
                const dx=x-result.lastL, dy=y-result.lastR, maxDiff=Math.max(Math.abs(dx),Math.abs(dy));
                result.maxDifference = Math.max(result.maxDifference,maxDiff);
                const ms=result.millisecond;
                ms.n++; ms.power+=(x*x+y*y)/2; ms.diffPower+=(dx*dx+dy*dy)/2;
                ms.peak=Math.max(ms.peak,Math.abs(x),Math.abs(y)); ms.diff=Math.max(ms.diff,maxDiff);
                result.lastL = x; result.lastR = y;
                if(ms.n>=msSize) {
                    result.milliseconds.push(ms); result.millisecond={n:0,power:0,diffPower:0,peak:0,diff:0};
                    if(result.milliseconds.length>41) result.milliseconds.shift();
                    if(result.milliseconds.length===41) {
                        const m=result.milliseconds, center=m[20];
                        let before=0,after=0,diffPower=0,n=0;
                        for(let k=0;k<41;k++) if(k!==20) {
                            if(k<20) before+=m[k].power; else after+=m[k].power;
                            diffPower+=m[k].diffPower; n+=m[k].n;
                        }
                        const rms=Math.sqrt((before+after)/n), diffRms=Math.sqrt(diffPower/n);
                        const preRms=Math.sqrt(before/(20*msSize)), postRms=Math.sqrt(after/(20*msSize));
                        const impulse=(center.diff>=.35 && center.diff>8*diffRms) || (rms>1e-6 && center.peak/rms>=Math.pow(10,18/20));
                        const jump=Math.min(preRms,postRms)>1e-6 && Math.max(preRms,postRms)/Math.min(preRms,postRms)>=Math.pow(10,6/20);
                        if(impulse||jump) {
                            result.candidateCount++;
                            const time=actualStart+(i+1)/ctx.sampleRate-.020;
                            // Preserve the actual worklet samples even when the
                            // independent main-thread probe observes a callback
                            // seam rather than an audio discontinuity.
                            const trace=window.__traces?.[label==='combined BGM before sm.bgmGain'?'synth':
                                label==='master limiter'?'master':''];
                            trace?.retainCandidate(time,impulse,jump);
                            const previous=result.candidates.at(-1);
                            if(previous && time>=previous.start && time-previous.end<=.0015) {
                                previous.end=Math.max(previous.end,time); previous.windows++; previous.impulse ||= impulse; previous.jump ||= jump;
                                previous.peak=Math.max(previous.peak,center.peak); previous.difference=Math.max(previous.difference,center.diff);
                            } else result.candidates.push({id:result.candidates.length+1,start:time,end:time,windows:1,
                                impulse,jump,peak:center.peak,difference:center.diff,rms,diffRms,preRms,postRms});
                        }
                    }
                }
                c.n++; c.x+=x; c.y+=y; c.xx+=x*x; c.yy+=y*y; c.xy+=x*y;
                if (c.n >= chunkSize) {
                    result.chunks.push(c);
                    if (result.chunks.length > 20) result.chunks.shift();
                    result.chunk = {n:0, x:0, y:0, xx:0, yy:0, xy:0};
                    if (result.chunks.length === 20) {
                        const s = result.chunks.reduce((p,v) => { for(const k of Object.keys(p)) p[k]+=v[k]; return p; },
                            {n:0,x:0,y:0,xx:0,yy:0,xy:0});
                        const vx=s.xx-s.x*s.x/s.n, vy=s.yy-s.y*s.y/s.n;
                        if (vx/s.n > 1e-10 && vy/s.n > 1e-10) {
                            const corr=(s.xy-s.x*s.y/s.n)/Math.sqrt(vx*vy);
                            result.effectiveWindows++;
                            result.minCorrelation=Math.min(result.minCorrelation,corr);
                            if (corr < -.20) {
                                result.dangerousWindows++;
                                const music=window.bgmLab?.music;
                                const startTime=result.origin+result.samples/ctx.sampleRate-.2;
                                const endTime=result.origin+result.samples/ctx.sampleRate;
                                const rms=Math.sqrt((s.xx+s.yy)/(2*s.n));
                                const previous=result.dangerousDetails.at(-1);
                                if(previous && startTime<=previous.endTime) {
                                    previous.endTime=endTime; previous.windows++; previous.minimumCorrelation=Math.min(previous.minimumCorrelation,corr);
                                    previous.minRms=Math.min(previous.minRms,rms); previous.maxRms=Math.max(previous.maxRms,rms);
                                    previous.lastStatus=music?.getStatus?.(); previous.lastDiagnostics=music?.getMusicDiagnostics?.();
                                } else result.dangerousDetails.push({startTime,endTime,windows:1,minimumCorrelation:corr,minRms:rms,maxRms:rms,
                                    firstStatus:music?.getStatus?.(),firstDiagnostics:music?.getMusicDiagnostics?.()});
                            }
                        }
                    }
                }
            }
            while(result.markCursor<result.marks.length && result.origin!==null &&
                result.origin+result.samples/ctx.sampleRate>=result.marks[result.markCursor].time+.07) {
                const mark=result.marks[result.markCursor++];
                const start=Math.round((mark.time-.07-result.origin)*ctx.sampleRate);
                const end=Math.round((mark.time+.07-result.origin)*ctx.sampleRate);
                if(start<0 || start<result.samples-ringLength || end>result.samples) {
                    mark.status='window_lost'; continue;
                }
                mark.candidateIds=result.candidates.filter(candidate=>candidate.start<=mark.time+.05 && candidate.end>=mark.time-.05).map(candidate=>candidate.id);
                const pcm=new Float32Array((end-start)*2);
                for(let frame=start;frame<end;frame++) {
                    pcm[(frame-start)*2]=ringL[frame%ringLength]; pcm[(frame-start)*2+1]=ringR[frame%ringLength];
                }
                const bytes=new Uint8Array(pcm.buffer);
                mark.pcmBase64=btoa(String.fromCharCode(...bytes));
                mark.pcmStartTime=result.origin+start/ctx.sampleRate;
                mark.frames=end-start; mark.status=mark.candidateIds.length?'review_required':'no_candidate';
            }
        };
        input.connect(processor); processor.connect(silence); silence.connect(ctx.destination);
        return {result, mark(kind,details) {result.marks.push({kind,details,time:ctx.currentTime,status:'pending'});},
            close() { input.disconnect(processor); processor.disconnect(); silence.disconnect(); }};
    }
    if (!lab.synth?.mix?.output) throw Error('Production synth.mix.output is missing');
    const finalOutput = lab.sm.masterLimiter || lab.sm.compressor;
    if (!lab.synth.mix.overlay) throw Error('Production synth.mix.overlay is missing');
    window.__probes = {synth: probe(lab.synth.mix.output, 'combined BGM before sm.bgmGain'),
        overlay: probe(lab.synth.mix.overlay, 'isolated synth overlay before master summing'),
        master: probe(finalOutput, finalOutput === lab.sm.compressor ? 'compressor (pre-limiter if present)' : 'master limiter')};
    window.__probeFactory=probe;
    window.__probeRead = key => {
        const r=window.__probes[key].result;
        return {label:r.label, sampleRate:r.sampleRate, samples:r.samples, seconds:r.samples/r.sampleRate,
            rms:Math.sqrt(r.sumSquares/Math.max(1,r.samples)), peak:r.peak, clipped:r.clipped,
            nonfinite:r.nonfinite, maxDifference:r.maxDifference, dangerousWindows:r.dangerousWindows,
            effectiveWindows:r.effectiveWindows, minCorrelation:r.effectiveWindows ? r.minCorrelation : null,
            dangerousDetails:r.dangerousDetails,callbackCount:r.callbackCount, candidateCount:r.candidateCount,candidates:r.candidates,
            timingGaps:r.timingGaps,marks:r.marks.map(({pcmBase64,...rest})=>rest)};
    };
    window.__probeOperationEvidence=key=>window.__probes[key].result.marks;
}'''

TRACE_WORKLET = r'''async () => {
    const ctx=window.bgmLab.sm.ctx;
    const code=[
        'class OperationTrace extends AudioWorkletProcessor {',
        '  constructor(options) { super(); this.size=Math.ceil(sampleRate*2); this.data=Array.from({length:6},()=>new Float32Array(this.size));',
        '    this.lane=options.processorOptions?.lane;',
        '    if(this.lane){',
        '      this.states=Array.from({length:1024},()=>new Float64Array(134));',
        '      this.index=-1; globalThis.__peakReaders ??= {};',
        '      this.readState=p=>{const state=this.states[++this.index & 1023];',
        '        state[0]=p.midEnergy;state[1]=p.sideEnergy;state[2]=p.sideGain;',
        '        state[3]=p.gain;state[4]=p.target;state[5]=p.hold;',
        '        for(let i=0;i<64;i++){const j=(p.cursor+i-64)&1023;',
        '          state[6+i]=p.ring[0][j];state[70+i]=p.ring[1][j];}};',
        '      globalThis.__peakReaders[this.lane]=this.readState;',
        '    }',
        '    this.pending=[];this.next=null;this.anchor=null;this.previousReportedEnd=null;this.history=[];this.gaps=[];',
        '    this.previousBlock=null;this.blockBuffers=null;this.blockIndex=0;this.pendingClock=null;',
        '    this.clockCount=0;this.clockOverflow=0;this.shiftOnce=0;this.syntheticRecovery=false;this.captureUntil=Infinity;',
        '    this.monitor={sampleRate,samples:0,sumSquares:0,peak:0,clipped:0,nonfinite:0,effectiveWindows:0,',
        '      maxDifference:0,differencesOver035:0,energyContrastOver6dB:0,',
        '      dangerousWindows:0,minCorrelation:1,dangerousDetails:[]};this.correlationChunks=[];',
        '    this.correlationChunk={n:0,x:0,y:0,xx:0,yy:0,xy:0};',
        '    this.lastL=0;this.lastR=0;this.lastAuto=-Infinity;this.ms=[];this.block={n:0,power:0,peak:0};',
        '    this.totalAuto=0;this.overflow=0;this.preRollIgnored=0;this.port.onmessage=e=>{',
        '      if(e.data.close){if(this.lane && globalThis.__peakReaders[this.lane]===this.readState)',
        '        delete globalThis.__peakReaders[this.lane];return;}',
        '      if(e.data.disableCandidates){this.candidatesDisabled=true;return;}',
        '      if(e.data.testClockShift!==undefined){this.shiftOnce=e.data.testClockShift;return;}',
        '      if(e.data.captureUntil!==undefined){this.captureUntil=e.data.captureUntil;return;}',
        '      if(e.data.monitorSnapshot!==undefined){this.port.postMessage({monitorSnapshot:e.data.monitorSnapshot,monitor:this.monitor});return;}',
        '      const requested=e.data.frame, matches=this.history.filter(h=>requested>=h.reported && requested<h.reported+h.n);',
        '      const last=this.history[this.history.length-1];let logical=requested,ambiguous=false,mappingSpread=0,arrivalDeviation=null;',
        '      if(last){const mapped=matches.map(h=>h.logical+requested-h.reported);',
        '        ambiguous=new Set(mapped).size>1;mappingSpread=mapped.length?Math.max(...mapped)-Math.min(...mapped):0;',
        '        logical=mapped.length?mapped[mapped.length-1]:last.logical+requested-last.reported;',
        '        arrivalDeviation=(logical-(last.logical+last.n))-(requested-(last.reported+last.n));}',
        '      this.pending.push({...e.data,frame:logical,requestedFrame:requested,ambiguous,mappingSpread,arrivalDeviation});}; }',
        '  candidate(frame,reportedFrame,kind) { if(this.candidatesDisabled || reportedFrame>this.captureUntil) return;',
        '    if(frame<this.anchor+Math.round(.08*sampleRate)){this.preRollIgnored++;',
        '      this.port.postMessage({preRollIgnored:this.preRollIgnored,preRollFrame:reportedFrame});return;}',
        '    if(frame-this.lastAuto<Math.round(.035*sampleRate)) return;',
        '    this.lastAuto=frame; this.totalAuto++; if(this.totalAuto>5000){this.overflow++;',
        '      if(this.overflow===1 || this.overflow%100===0)this.port.postMessage({overflowOnly:this.overflow});return;}',
        '    const id="auto-"+this.totalAuto, mark={id,frame,requestedFrame:reportedFrame,kind,arrivalDeviation:0,ambiguous:false,mappingSpread:0};',
        '    this.pending.push(mark);this.port.postMessage({auto:true,id,frame:reportedFrame,logicalFrame:frame,kind}); }',
        '  process(inputs,outputs) { const input=inputs[0]||[],upstream=inputs[1]||[],source=inputs[2]||[],witness=inputs[3]||[],n=outputs[0][0].length;',
        '    const injected=this.shiftOnce!==0,synthetic=injected||this.syntheticRecovery,reported=currentFrame+this.shiftOnce;',
        '    this.shiftOnce=0;this.syntheticRecovery=injected;',
        '    if(this.next===null){this.anchor=currentFrame;this.next=currentFrame;this.port.postMessage({anchorFrame:this.anchor});}',
        '    if(!this.blockBuffers || this.blockBuffers[0].length!==n*7)',
        '      this.blockBuffers=[new Float32Array(n*7),new Float32Array(n*7)];',
        '    const logical=this.next,block=this.blockBuffers[this.blockIndex];this.blockIndex=1-this.blockIndex;',
        '    for(let i=0;i<n;i++){const frame=logical+i,at=frame%this.size;',
        '      const l=input[0]?.[i]??0,r=input[1]?.[i]??l,ul=upstream[0]?.[i]??0,ur=upstream[1]?.[i]??ul;',
        '      const sl=source[0]?.[i]??0,sr=source[1]?.[i]??sl;',
        '      block[i*7]=l;block[i*7+1]=r;block[i*7+2]=ul;block[i*7+3]=ur;',
        '      block[i*7+4]=sl;block[i*7+5]=sr;block[i*7+6]=witness[0]?.[i]??0;',
        '      this.data[0][at]=l;this.data[1][at]=r;this.data[2][at]=ul;this.data[3][at]=ur;',
        '      this.data[4][at]=sl;this.data[5][at]=sr;',
        '      const d=Math.max(Math.abs(l-this.lastL),Math.abs(r-this.lastR));this.lastL=l;this.lastR=r;',
        '      if(reported+i<=this.captureUntil){const m=this.monitor,c=this.correlationChunk;',
        '        m.maxDifference=Math.max(m.maxDifference,d);if(d>.35)m.differencesOver035++;',
        '        m.samples++;if(!Number.isFinite(l)||!Number.isFinite(r))m.nonfinite++;',
        '        m.sumSquares+=(l*l+r*r)/2;m.peak=Math.max(m.peak,Math.abs(l),Math.abs(r));',
        '        if(Math.abs(l)>=1||Math.abs(r)>=1)m.clipped++;',
        '        c.n++;c.x+=l;c.y+=r;c.xx+=l*l;c.yy+=r*r;c.xy+=l*r;',
        '        if(c.n>=Math.round(sampleRate*.01)){this.correlationChunks.push(c);',
        '          if(this.correlationChunks.length>20)this.correlationChunks.shift();',
        '          this.correlationChunk={n:0,x:0,y:0,xx:0,yy:0,xy:0};',
        '          if(this.correlationChunks.length===20){const s={n:0,x:0,y:0,xx:0,yy:0,xy:0};',
        '            for(const chunk of this.correlationChunks)for(const key of Object.keys(s))s[key]+=chunk[key];',
        '            const vx=s.xx-s.x*s.x/s.n,vy=s.yy-s.y*s.y/s.n;',
        '            if(vx/s.n>1e-10&&vy/s.n>1e-10){const corr=(s.xy-s.x*s.y/s.n)/Math.sqrt(vx*vy);',
        '              m.effectiveWindows++;m.minCorrelation=Math.min(m.minCorrelation,corr);if(corr<-.2){',
        '                m.dangerousWindows++;const end=frame+1,start=end-Math.round(.2*sampleRate),',
        '                  previous=m.dangerousDetails[m.dangerousDetails.length-1];',
        '                if(previous&&start<=previous.endFrame){previous.endFrame=end;previous.windows++;',
        '                  previous.minimumCorrelation=Math.min(previous.minimumCorrelation,corr);}',
        '                else m.dangerousDetails.push({startFrame:start,endFrame:end,windows:1,minimumCorrelation:corr});',
        '                this.candidate(end-Math.round(.1*sampleRate),reported+i-Math.round(.1*sampleRate),"negative-correlation");',
        '              }}}}}',
        '      if(d>=.35)this.candidate(frame,reported+i,"sample-difference");',
        '      this.block.n++;this.block.power+=(l*l+r*r)/2;this.block.peak=Math.max(this.block.peak,Math.abs(l),Math.abs(r));',
        '      if(this.block.n>=Math.round(sampleRate*.001)){this.ms.push(this.block);this.block={n:0,power:0,peak:0};',
        '        if(this.ms.length>41)this.ms.shift();if(this.ms.length===41){let power=0,count=0,before=0,after=0,beforeN=0,afterN=0;',
        '          for(let k=0;k<41;k++)if(k!==20){power+=this.ms[k].power;count+=this.ms[k].n;',
        '            if(k<20){before+=this.ms[k].power;beforeN+=this.ms[k].n;}else{after+=this.ms[k].power;afterN+=this.ms[k].n;}}',
        '          const rms=Math.sqrt(power/Math.max(1,count));if(this.ms[20].peak>0 && (rms===0 || this.ms[20].peak>=Math.pow(10,18/20)*rms))',
        '            this.candidate(frame-Math.round(.020*sampleRate),reported+i-Math.round(.020*sampleRate),"1ms-peak");',
        '          const a=Math.sqrt(before/Math.max(1,beforeN)),b=Math.sqrt(after/Math.max(1,afterN));',
        // Raw 20 ms energy contrasts include musical attacks. Report them separately
        // from instantaneous steps confirmed by independent sample-level replay.
        '          if(reported+i<=this.captureUntil && Math.max(a,b)>Math.min(a,b)*Math.pow(10,6/20))',
        '            this.monitor.energyContrastOver6dB++;',
        '          if(Math.max(a,b)>0 && (Math.min(a,b)===0 || Math.max(a,b)/Math.min(a,b)>=Math.pow(10,5/20)))',
        '            this.candidate(frame-Math.round(.020*sampleRate),reported+i-Math.round(.020*sampleRate),"6db-change");}}}',
        '    if(this.pendingClock){const c=this.pendingClock;this.pendingClock=null;',
        '      const pcm=new Float32Array(c.previous.length+c.current.length+block.length);',
        '      pcm.set(c.previous);pcm.set(c.current,c.previous.length);pcm.set(block,c.previous.length+c.current.length);',
        '      this.port.postMessage({clockEvent:{...c.meta,nextReported:reported,pcm}},[pcm.buffer]);}',
        '    if(this.previousReportedEnd!==null && reported!==this.previousReportedEnd){',
        '      const meta={id:++this.clockCount,expected:this.previousReportedEnd,actual:reported,logicalFrame:logical,',
        '        blockFrames:n,blockChannels:7,synthetic,anchor:this.anchor};this.gaps.push(meta);',
        '      if(this.clockCount<=4096 && this.previousBlock && this.previousBlock.length===block.length)',
        '        this.pendingClock={meta,previous:this.previousBlock.slice(),current:block.slice()};',
        '      else {this.clockOverflow++;this.port.postMessage({clockOverflow:this.clockOverflow});}}',
        '    this.previousBlock=block;this.previousReportedEnd=reported+n;this.next=logical+n;',
        '    this.history.push({reported,logical,n,index:this.index});while(this.history.length && this.history[0].logical<this.next-this.size)this.history.shift();',
        '    const now=this.next,remaining=[];',
        '    for(const mark of this.pending){const start=mark.frame-Math.round(.08*sampleRate),end=mark.frame+Math.round(.08*sampleRate);',
        '      const relevant=this.gaps.filter(g=>g.logicalFrame>=start-n && g.logicalFrame<end+n);',
        '      if(now<end+n){remaining.push(mark);continue;} if(start<this.anchor || start<now-this.size){',
        '        this.port.postMessage({id:mark.id,status:"window_lost",start,end,gaps:relevant,outsideWindowGaps:this.gaps.length-relevant.length});continue;}',
        '      const pcm=new Float32Array((end-start)*6); for(let f=start;f<end;f++){',
        '        const at=f%this.size; for(let ch=0;ch<6;ch++)pcm[(f-start)*6+ch]=this.data[ch][at];}',
        '      const h=this.history.find(item=>item.logical>=start && item.index>=0);',
        '      const checkpoint=h && this.index-h.index<1024 ? {offset:h.logical-start,values:Array.from(this.states[h.index&1023])} : null;',
        '      this.port.postMessage({id:mark.id,status:"captured",start,end,gaps:relevant,sequenceCapture:true,checkpoint,',
        '        requestedFrame:mark.requestedFrame,arrivalDeviation:mark.arrivalDeviation,ambiguous:mark.ambiguous,mappingSpread:mark.mappingSpread,',
        '        outsideWindowGaps:this.gaps.length-relevant.length,overflow:this.overflow,pcm},[pcm.buffer]);}',
        '    this.pending=remaining;while(this.gaps.length && this.gaps[0].logicalFrame<now-this.size)this.gaps.shift();return true; }',
        '}',
        'registerProcessor("ea-operation-trace",OperationTrace);'
    ].join(String.fromCharCode(10));
    const moduleUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    try {await ctx.audioWorklet.addModule(moduleUrl);} finally {URL.revokeObjectURL(moduleUrl);}
    function classify(pcm) {
        const rate=ctx.sampleRate,frames=pcm.length/6,center=frames/2,near=Math.round(rate*.02),one=Math.round(rate*.001);
        const first=center-Math.round(rate*.053),last=center+Math.round(rate*.053), candidates=[]; let candidateCount=0;
        let diffPower=0,diffCount=0;
        for(let i=first-near+1;i<first;i++) for(let ch=0;ch<2;ch++) {diffPower+=(pcm[i*6+ch]-pcm[(i-1)*6+ch])**2;diffCount++;}
        for(let i=last+1;i<last+near;i++) for(let ch=0;ch<2;ch++) {diffPower+=(pcm[i*6+ch]-pcm[(i-1)*6+ch])**2;diffCount++;}
        const diffRms=Math.sqrt(diffPower/Math.max(1,diffCount));
        const windowRms=(start,end)=>{let sum=0,n=0;for(let i=start;i<end;i++) for(let ch=0;ch<2;ch++) {sum+=pcm[i*6+ch]**2;n++;}return Math.sqrt(sum/Math.max(1,n));};
        for(let i=first;i<last;i++) for(let ch=0;ch<2;ch++) {
            const d=Math.abs(pcm[i*6+ch]-pcm[(i-1)*6+ch]);
            if(d>=.35 && d>8*diffRms) {candidateCount++;
                if(candidates.length<200) candidates.push({kind:'sample-difference',offsetSeconds:(i-center)/rate,channel:ch,difference:d,neighborDiffRms:diffRms});}
        }
        for(let p=first;p<last;p+=one) {
            let peak=0; for(let i=p;i<Math.min(p+one,last);i++) peak=Math.max(peak,Math.abs(pcm[i*6]),Math.abs(pcm[i*6+1]));
            const before=windowRms(p-near,p),after=windowRms(p+one,p+one+near),adjacent=Math.sqrt((before*before+after*after)/2);
            const impulse=peak>0 && (adjacent===0 || peak>=Math.pow(10,18/20)*adjacent);
            const jump=Math.max(before,after)>0 && (Math.min(before,after)===0 ||
                Math.max(before,after)/Math.min(before,after)>=Math.pow(10,6/20));
            if(impulse||jump) {candidateCount++;
                if(candidates.length<200) candidates.push({kind:impulse?'1ms-peak':'6db-change',offsetSeconds:(p-center)/rate,peak,before,after,adjacent});}
        }
        return {candidateCount,candidates};
    }
    function makeTrace(input,label,upstream=null,source=null,lane=null) {
        const node=new AudioWorkletNode(ctx,'ea-operation-trace',{numberOfInputs:4,numberOfOutputs:1,outputChannelCount:[2],
            processorOptions:{lane:lane?.replace('main_','')}});
        const mute=ctx.createGain(); mute.gain.value=0; input.connect(node,0,0); if(upstream) upstream.connect(node,0,1);
        if(source) source.connect(node,0,2);
        const witness=ctx.createOscillator(); witness.frequency.value=440; witness.connect(node,0,3); witness.start();
        node.connect(mute); mute.connect(ctx.destination);
        const marks=[], byId=new Map(), snapshots=new Map(), state={overflow:0,clockOverflow:0,clockEvents:[],preRollIgnored:0,anchorFrame:null,recordMarks:true};
        node.port.onmessage=event=>{
            const data=event.data;
            if(data.monitorSnapshot!==undefined) {const resolve=snapshots.get(data.monitorSnapshot);snapshots.delete(data.monitorSnapshot);resolve?.(data.monitor);return;}
            if(data.anchorFrame!==undefined) {state.anchorFrame=data.anchorFrame;return;}
            if(data.preRollIgnored) {state.preRollIgnored=data.preRollIgnored;state.lastPreRollFrame=data.preRollFrame;return;}
            if(data.overflowOnly) {state.overflow=data.overflowOnly;return;}
            if(data.clockOverflow) {state.clockOverflow=data.clockOverflow;return;}
            if(data.clockEvent) {
                const clock=data.clockEvent,bytes=new Uint8Array(clock.pcm.buffer);let binary='';
                for(let i=0;i<bytes.length;i+=8190) binary+=String.fromCharCode(...bytes.subarray(i,i+8190));
                delete clock.pcm;clock.pcmBase64=btoa(binary);state.clockEvents.push(clock);return;
            }
            if(data.auto) {const mark={id:data.id,kind:'continuous-'+data.kind,details:{},time:data.frame/ctx.sampleRate,
                frame:data.frame,logicalFrame:data.logicalFrame,status:'pending'};marks.push(mark);byId.set(data.id,mark);return;}
            const mark=byId.get(data.id); if(!mark) return;
            mark.status=data.status; mark.gaps=data.gaps; mark.outsideWindowGaps=data.outsideWindowGaps;
            mark.sequenceCapture=data.sequenceCapture;mark.requestedFrame=data.requestedFrame;
            mark.arrivalDeviation=data.arrivalDeviation;mark.mappingAmbiguous=data.ambiguous;mark.mappingSpread=data.mappingSpread;
            mark.overflow=data.overflow ?? 0;
            mark.startFrame=data.start; mark.endFrame=data.end;
            if(data.pcm) {
                const classified=classify(data.pcm);
                mark.candidates=classified.candidates; mark.candidateCount=classified.candidateCount;
                mark.status=mark.candidateCount?'review_required':'no_candidate';
                // Keep the main thread available to the 25 ms scheduler during
                // collision storms. Avoid expanding each PCM byte into a JS
                // argument on every probe and across every overlapping mark.
                const bytes=new Uint8Array(data.pcm.buffer);
                mark.pcmBase64=bytes.toBase64();
                mark.frames=data.pcm.length/6;
                mark.checkpoint=data.checkpoint;
                if(lane && typeof window.__deliverTrace==='function') {
                    mark.delivery='pending'; window.__pendingTraceDeliveries++;
                    window.__deliverTrace({lane,mark}).then(()=>{
                        delete mark.pcmBase64; delete mark.checkpoint; mark.delivery='persisted';
                    }).catch(error=>{mark.delivery='failed';mark.deliveryError=String(error);})
                      .finally(()=>window.__pendingTraceDeliveries--);
                }
            }
        };
        return {marks,state,retainCandidate(time,impulse,jump) {
            if(state.anchorFrame===null || time*ctx.sampleRate<state.anchorFrame+Math.round(.08*ctx.sampleRate))return;
            if(time>state.captureUntil || marks.slice(-64).some(mark=>Math.abs(mark.time-time)<.035))return;
            this.mark('independent-screen',{impulse,jump},time);
        },mark(kind,details,time=ctx.currentTime) {if(!state.recordMarks)return;const id=marks.length+1;
            const mark={id,kind,details,time,frame:Math.round(time*ctx.sampleRate),status:'pending'};
            marks.push(mark);byId.set(id,mark);node.port.postMessage({id,frame:mark.frame});},
            injectClockShiftForTest(frames) {node.port.postMessage({testClockShift:frames});},
            disableCandidateCapture() {state.recordMarks=false;node.port.postMessage({disableCandidates:true});},
            finish(cutoffTime) {state.captureUntil=cutoffTime;node.port.postMessage({captureUntil:Math.round(cutoffTime*ctx.sampleRate)});},
            snapshot() {const id=Math.random();return new Promise(resolve=>{snapshots.set(id,resolve);node.port.postMessage({monitorSnapshot:id});});},
            close() {node.port.postMessage({close:true});witness.stop();witness.disconnect();input.disconnect(node);if(upstream) upstream.disconnect(node,0,1);
                if(source) source.disconnect(node,0,2);
                node.disconnect();mute.disconnect();node.port.close();}};
    }
    window.__pendingTraceDeliveries=0;
    window.__traceFactory=makeTrace;
    const prefix=window.__traceLanePrefix || '';
    window.__traces={synth:makeTrace(window.bgmLab.synth.mix.output,'combined BGM',window.bgmLab.synth.mix.userGain,
            window.bgmLab.synth.mix.input,prefix+'synth'),
        master:makeTrace(window.bgmLab.sm.masterLimiter||window.bgmLab.sm.compressor,'master',window.bgmLab.sm.compressor,
            window.bgmLab.sm.compressor,prefix+'master')};
    window.__traceEvents=[]; window.__traceEventsOverflow=0;
    const voices=window.bgmLab.synth.voices, scheduleNote=voices.scheduleNote;
    voices.scheduleNote=function(note,options={}) {
        const voice=scheduleNote.call(this,note,options);
        if(voice) {
            if(window.__traceEvents.length<200000) window.__traceEvents.push({kind:'music-note',time:options.when,
                role:note.role,part:voice.part??null,midi:note.midi,velocity:note.velocity,gain:note.gain,id:note.id,duration:options.durationSec});
            else window.__traceEventsOverflow++;
        }
        return voice;
    };
    window.__markOperation=(kind,details)=>{for(const trace of Object.values(window.__traces)) trace.mark(kind,details);};
    window.__restoreTraceControls=[];
    for(const name of ['start','stop','setAudioMode','setArrangement','setSceneMode','setRage','setBossProfile',
                       'clearBossProfile','setIntensityLevel','pauseVeil','setPlayerDanger','acquireCeremonyDuck',
                       'releaseCeremonyDuck','emitMusicEvent','setVolume']) {
        const music=window.bgmLab.music, original=music[name];
        if(typeof original!=='function') continue;
        const wrapper=function(...args) {window.__markOperation('control:'+name,{args});return original.apply(this,args);};
        music[name]=wrapper;
        window.__restoreTraceControls.push(()=>{if(music[name]===wrapper) music[name]=original;});
    }
    for(const name of ['playHit','playEnemyHit']) {
        const sm=window.bgmLab.sm, original=sm[name];
        if(typeof original!=='function') continue;
        const wrapper=function(...args) {window.__markOperation('sfx:'+name,{args});return original.apply(this,args);};
        sm[name]=wrapper;
        window.__restoreTraceControls.push(()=>{if(sm[name]===wrapper) sm[name]=original;});
    }
    window.__traceEvidence=()=>Object.fromEntries(Object.entries(window.__traces).map(([key,trace])=>
        [key,trace.marks.map(({pcmBase64,...rest})=>rest)]));
    window.__traceClockEvidence=()=>Object.fromEntries(Object.entries(window.__traces).map(([key,trace])=>
        [key,{events:trace.state.clockEvents,overflow:trace.state.clockOverflow}]));
    window.__traceWindowEvidence=()=>Object.fromEntries(Object.entries(window.__traces).map(([key,trace])=>
        [key,{anchorFrame:trace.state.anchorFrame,effectiveFromFrame:trace.state.anchorFrame+Math.round(.08*ctx.sampleRate),
            preRollIgnored:trace.state.preRollIgnored,lastPreRollFrame:trace.state.lastPreRollFrame??null,
            captureUntilSeconds:trace.state.captureUntil??null}]));
    window.__traceMonitorEvidence=async()=>Object.fromEntries(await Promise.all(Object.entries(window.__traces).map(async ([key,trace])=>
        [key,await trace.snapshot()])));
}'''

REPLAY_CALIBRATION = r'''async () => {
    const rate=48000,length=Math.round(.24*rate);
    async function render() {
        const ctx=new OfflineAudioContext(2,length,rate);
        await ctx.audioWorklet.addModule('/src/audio/bgm_peak_limiter.worklet.js');
        const buffer=ctx.createBuffer(2,length,rate);
        for(let channel=0;channel<2;channel++) {
            const data=buffer.getChannelData(channel);
            for(let i=0;i<length;i++) data[i]=.18*Math.sin(2*Math.PI*(channel?331:440)*i/rate);
            data[Math.round(.12*rate)]+=.6;
        }
        const source=ctx.createBufferSource(),limiter=new AudioWorkletNode(ctx,'ea-bgm-true-peak',
            {outputChannelCount:[2],processorOptions:{ceiling:.7,deClick:true}});
        source.buffer=buffer;source.connect(limiter);limiter.connect(ctx.destination);source.start();
        const result=await ctx.startRendering();return [result.getChannelData(0),result.getChannelData(1)];
    }
    const [a,b]=await Promise.all([render(),render()]);let peak=0,sum=0;
    const fixture=new Float32Array(length*6);
    for(let channel=0;channel<2;channel++)for(let i=0;i<length;i++) {
        const difference=Math.abs(a[channel][i]-b[channel][i]);peak=Math.max(peak,difference);sum+=difference*difference;
        let input=.18*Math.sin(2*Math.PI*(channel?331:440)*i/rate);
        if(i===Math.round(.12*rate))input+=.6;
        fixture[i*6+channel]=a[channel][i];fixture[i*6+channel+2]=input;fixture[i*6+channel+4]=input;
    }
    const bytes=new Uint8Array(fixture.buffer);let binary='';
    for(let i=0;i<bytes.length;i+=8190)binary+=String.fromCharCode(...bytes.subarray(i,i+8190));
    return {samples:length*2,peakDifference:peak,rmsDifference:Math.sqrt(sum/(length*2)),
        fixturePcmBase64:btoa(binary),sampleRate:rate,frames:length,
        method:'two fresh OfflineAudioContexts with the same production Worklet and identical deterministic stereo input'};
}'''

SWITCH_PROBE = r'''() => {
    const {music,sm,synth}=window.bgmLab, transport=music.transport;
    const originalSchedule=transport.schedule, originalCancel=transport.cancel, originalSync=synth.syncProfile,
        originalSlot=music.director.slot;
    const owners=new WeakMap();
    const stats={requested:0,cancelled:0,completed:0,noChange:0,unresolved:0,events:[]};
    let pending=null, confirmed=music.effectiveProfile, callbackOwner=null, executingRequest=null;
    const record=(type,request,details={})=>stats.events.push({type,id:request.id,target:request.target,
        audioTime:sm.ctx.currentTime,...details});
    function finishPending(reason) {
        if(!pending) return;
        if(pending.when===null && pending.removed>0 && pending.callbacks===0) {
            stats.cancelled++; record('cancelled',pending,{reason:'queued profile removed before its callback'});
        } else {
            stats.unresolved++; record('unresolved',pending,{reason,landingTime:pending.when});
        }
        pending=null;
    }
    function poll() {
        if(!pending) return;
        if(sm.ctx.currentTime-pending.requestedAt>22) {
            finishPending('landing not verified within 22 audio seconds');
            return;
        }
        if(pending.when===null || pending.slotTime===null || sm.ctx.currentTime<pending.when ||
           sm.ctx.currentTime<pending.slotTime) return;
        const actual=music.effectiveProfile, director=music.director.profile.id;
        if(sm.ctx.state!=='running' || !music.playing || actual!==pending.target || director!==pending.target) return;
        if(confirmed===actual) {
            stats.noChange++; record('no_change',pending,{actual,landingTime:pending.when,slotTime:pending.slotTime});
        } else {
            stats.completed++; record('completed',pending,{from:confirmed,actual,landingTime:pending.when,slotTime:pending.slotTime});
            confirmed=actual;
        }
        pending=null;
    }
    transport.schedule=function(event,boundary) {
        const owner=pending, tracked=owner && (event.id==='profile' || event.id==='rageBuild');
        const wrapped=tracked ? {...event,callback:(...args)=>{
            const previous=callbackOwner;callbackOwner=owner;
            try {return event.callback(...args);} finally {callbackOwner=previous;}
        }} : event;
        const result=originalSchedule.call(this,wrapped,boundary);
        if(tracked && result) {
            const queued=this.queue.get(event.id);
            if(queued) owners.set(queued,owner);
            owner.scheduled++;
            record('scheduled',owner,{eventId:event.id,landingTime:boundary.when,beat:boundary.beat});
        }
        return result;
    };
    transport.cancel=function(id) {
        const queued=this.queue.get(id), owner=queued && owners.get(queued);
        const removed=originalCancel.call(this,id);
        if(removed && owner) {owner.removed++;record('queue_removed',owner);}
        return removed;
    };
    synth.syncProfile=function(options,when) {
        const profile=originalSync.call(this,options,when);
        const owner=callbackOwner || executingRequest;
        if(owner) {
            owner.callbacks++;
            record('profile_callback',owner,{actual:profile.id,landingTime:when});
            if(pending===owner && profile.id===owner.target && Number.isFinite(when)) owner.when=when;
        }
        return profile;
    };
    music.director.slot=function(slot,when) {
        const result=originalSlot.call(this,slot,when);
        if(pending && pending.when!==null && pending.slotTime===null && when>=pending.when &&
           this.profile.id===pending.target) {
            pending.slotTime=when;record('profile_slot',pending,{slot,slotTime:when,actual:this.profile.id});
        }
        return result;
    };
    window.__stressSwitchProbe={
        request(target,action) {
            poll();
            const previous=pending;
            pending={id:++stats.requested,target,requestedAt:sm.ctx.currentTime,when:null,slotTime:null,
                removed:0,callbacks:0,scheduled:0};
            record('requested',pending);
            executingRequest=pending;
            try {action();} finally {
                executingRequest=null;
                const current=pending;
                if(previous) {pending=previous;finishPending('superseded before verified landing');pending=current;}
                poll();
                if(pending===current && current.scheduled===0 && current.when===null &&
                   sm.ctx.state==='running' && music.playing && music.effectiveProfile===target &&
                   music.director.profile.id===target) {
                    stats.noChange++;record('no_change',current,{actual:target,landingTime:null});pending=null;
                }
            }
        },
        poll,
        isPending() {return pending!==null;},
        finish() {poll();finishPending('capture ended before verified landing');},
        snapshot() {return {...stats,pending:pending && {...pending},events:stats.events.slice()};},
        restore() {
            if(transport.schedule!==originalSchedule) transport.schedule=originalSchedule;
            if(transport.cancel!==originalCancel) transport.cancel=originalCancel;
            if(synth.syncProfile!==originalSync) synth.syncProfile=originalSync;
            if(music.director.slot!==originalSlot) music.director.slot=originalSlot;
        }
    };
}'''

STRESS = r'''(duration) => {
    const {music,sm}=window.bgmLab, start=performance.now(), startAudio=sm.ctx.currentTime;
    const stats={start,duration,requestedSwitches:0,rises:0,pauseCycles:0,bursts:0,steps:0,
        errors:[],samples:[],scenes:{},schedulerFaults:0,hiddenSamples:0,finished:false};
    const next=[0,0,0,0,0,0], idx=[0,0,0,0,0,0];
    function scene(key) {
        window.__stressSwitchProbe.request(key,()=>{
            if(key==='sanctuary'||key==='combat') music.setSceneMode(key);
            else {music.setSceneMode('boss'); music.setRage(key==='boss_rage');}
        });
        stats.requestedSwitches++; stats.scenes[key]=(stats.scenes[key]||0)+1;
    }
    function tick() {
        window.__stressSwitchProbe.poll();
        const elapsed=performance.now()-start;
        if(elapsed>=duration && (sm.ctx.currentTime-startAudio)*1000>=duration) {
            clearInterval(window.__stressTimer);
            stats.elapsedSeconds=elapsed/1000;
            stats.audioSeconds=sm.ctx.currentTime-startAudio;
            // Sample the live transport at the actual end of the run. Exporting
            // 500 diagnostics through Playwright can stall the scheduler itself.
            stats.finalDiagnostics=music.getMusicDiagnostics();
            window.__stressSwitchProbe.finish();
            stats.switchEvidence=window.__stressSwitchProbe.snapshot();
            window.__stressSwitchProbe.restore();
            music.stop();
            for(const restore of window.__restoreTraceControls) restore();
            const cutoff=sm.ctx.currentTime+.1;
            for(const trace of Object.values(window.__traces)) trace.finish(cutoff);
            stats.finished=true;
            return;
        }
        const phase=Math.min(5,Math.floor(elapsed/(duration/6)));
        if(elapsed<next[phase]) return;
        if((phase===0 || phase===5) && window.__stressSwitchProbe.isPending()) return;
        const n=idx[phase]++;
        try {
            if(phase===0) {scene(n%2?'combat':'sanctuary'); next[phase]=elapsed+25;}
            if(phase===1) {scene(n%2?'boss_rage':'boss_calm'); next[phase]=elapsed+20000;}
            if(phase===2) {const k=n%10,level=k<=5?k:10-k;
                music.setIntensityLevel(level,{immediate:true});
                if(k===0 && n>0) stats.rises++; next[phase]=elapsed+1300;}
            if(phase===3) {music.pauseVeil(n%2===0); music.setPlayerDanger(n%2?.9:.1);
                if(n%2) music.releaseCeremonyDuck('browser-stress');
                else music.acquireCeremonyDuck('browser-stress',{targetGain:.55,cutoffHz:2400});
                if(n%2) stats.pauseCycles++; next[phase]=elapsed+3000;}
            if(phase===4) {for(let j=0;j<12;j++) setTimeout(()=>{
                    if(window.__traceEvents.length<200000) window.__traceEvents.push({kind:'sfx-hit',time:sm.ctx.currentTime,burst:n,hit:j});
                    else window.__traceEventsOverflow++;
                    sm.playEnemyHit('pyro',{x:20,width:390,isCrit:true});
                },j*10);
                stats.bursts++; next[phase]=elapsed+2900;}
            if(phase===5) {scene(['sanctuary','boss_calm','combat','boss_rage'][n%4]);
                if(n%8===0) {const arrangement=n%16?'layered':'auto';music.setArrangement(arrangement);}
                next[phase]=elapsed+25;}
            stats.steps++;
            const diag=music.getMusicDiagnostics();
            if(diag.lateSlots!==0 || diag.duplicateSlots!==0) stats.schedulerFaults++;
            if(document.visibilityState!=='visible') stats.hiddenSamples++;
            if(stats.samples.length===500) stats.samples.shift();
            stats.samples.push({elapsed,phase,diagnostics:diag});
        } catch(e) {stats.errors.push(String(e?.stack||e));}
    }
    window.__stress=stats; window.__stressTimer=setInterval(tick,25); tick();
}'''

FRAME_FORENSIC = r'''async () => {
    const {sm,music,synth}=window.bgmLab,ctx=sm.ctx;
    music.stop();
    await new Promise(r=>setTimeout(r,500));
    const source=[
        'class FrameWitness extends AudioWorkletProcessor {',
        ' constructor(){super();this.previous=null;this.pending=[];this.count=0;}',
        ' process(inputs,outputs){const input=inputs[0]||[],n=outputs[0][0].length;',
        '  const direct=Float32Array.from(input[0]||new Float32Array(n));',
        '  const processed=Float32Array.from((inputs[1]||[])[0]||new Float32Array(n));',
        '  const block={frame:currentFrame,direct,processed};this.count++;',
        '  for(const event of this.pending)event.following.push(block);',
        '  const done=this.pending.filter(e=>e.following.length>=2);',
        '  for(const event of done)this.port.postMessage({event,count:this.count});',
        '  this.pending=this.pending.filter(e=>e.following.length<2);',
        '  if(this.previous && currentFrame!==this.previous.frame+n)',
        '    this.pending.push({expected:this.previous.frame+n,actual:currentFrame,previous:this.previous,current:block,following:[]});',
        '  this.previous=block;return true;}',
        '}',
        'registerProcessor("ea-frame-witness",FrameWitness);'
    ].join(String.fromCharCode(10));
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    try {await ctx.audioWorklet.addModule(url);} finally {URL.revokeObjectURL(url);}
    const oscillator=ctx.createOscillator(),gain=ctx.createGain(),mute=ctx.createGain();
    oscillator.frequency.value=440;gain.gain.value=.2;mute.gain.value=0;
    oscillator.connect(gain);gain.connect(synth.mix.input);
    const witness=new AudioWorkletNode(ctx,'ea-frame-witness',{numberOfInputs:2,numberOfOutputs:1,outputChannelCount:[2]});
    gain.connect(witness,0,0);synth.mix.output.connect(witness,0,1);witness.connect(mute);mute.connect(ctx.destination);
    const observed=[];
    witness.port.onmessage=message=>observed.push(message.data);
    oscillator.start();
    for(let i=0;i<80;i++) {
        music.pauseVeil(i%2===0);music.setPlayerDanger(i%2?.8:0);
        await new Promise(r=>setTimeout(r,250));
    }
    await new Promise(r=>setTimeout(r,400));
    oscillator.stop();oscillator.disconnect();gain.disconnect();synth.mix.output.disconnect(witness);witness.disconnect();mute.disconnect();witness.port.close();
    const omega=2*Math.PI*440/ctx.sampleRate;
    const events=observed.map(({event,count})=>{
        const before=event.previous.direct,after=event.current.direct;
        const expected=2*Math.cos(omega)*before[before.length-1]-before[before.length-2];
        const continuityError=Math.abs(after[0]-expected);
        let duplicateMax=0;for(let i=0;i<before.length;i++) duplicateMax=Math.max(duplicateMax,Math.abs(before[i]-after[i]));
        const convert=block=>({frame:block.frame,direct:Array.from(block.direct),processed:Array.from(block.processed)});
        return {expectedFrame:event.expected,actualFrame:event.actual,continuityError,duplicateMax,count,
            previous:convert(event.previous),current:convert(event.current),following:event.following.map(convert)};
    });
    return {sampleRate:ctx.sampleRate,frequency:440,events};
}'''

OFFLINE_CLICK = r'''async () => {
    const {SoundManager}=await import('/src/audio.js');
    const {MusicEngine}=await import('/src/music_engine.js');
    const rate=48000, duration=4, eventAt=2, seed=12086;
    const operations=['veil','profile','danger','guard','duck','volume'];
    const originalRandom=Math.random;
    function resetRandom() {
        let value=seed;
        Math.random=()=>((value=(Math.imul(value,1664525)+1013904223)>>>0)/4294967296);
    }
    async function render(fixture,operation) {
        resetRandom();
        const ctx=new OfflineAudioContext(2,rate*duration,rate);
        const sm=new SoundManager({ctx,autoLoadManifest:false,offline:true});
        const engine=new MusicEngine(sm,{offline:true,seed});
        await Promise.all([sm.masterReady,engine.ready]);
        if(!sm.masterLimiter || !engine.mix.truePeakProtection) throw Error('Production limiters unavailable');
        engine.setSceneMode('combat');
        const onsets=[], parameters=[], nodeSpecs=[];
        if(fixture==='fixed') {
            const oscillator=ctx.createOscillator(), amplitude=ctx.createGain();
            oscillator.type='sine'; oscillator.frequency.value=440; amplitude.gain.value=.4;
            oscillator.connect(amplitude); amplitude.connect(engine.mix.fixed);
            oscillator.start(.1); oscillator.stop(duration-.05);
        } else {
            const allNotes=[
                {role:'strings',midi:62,time:.2,duration:3.3},
                {role:'choir',midi:69,time:.35,duration:3.2},
                {role:'bass',midi:38,time:.65,duration:2.7},
                {role:'pluck',midi:74,time:1.5,duration:.3},
                {role:'perc',midi:36,time:1.995,duration:.14},
                {role:'pluck',midi:69,time:2.35,duration:.25}
            ];
            const notes=fixture==='normal-percussion' ? allNotes : allNotes.filter(note=>note.role===fixture.slice(6)).slice(0,1);
            const methods=['setValueAtTime','linearRampToValueAtTime','exponentialRampToValueAtTime','setTargetAtTime'];
            const previous=new Map();
            const valueProperty=Object.getOwnPropertyDescriptor(AudioParam.prototype,'value');
            const createPeriodicWave=ctx.createPeriodicWave;
            try {
                for(const name of methods) {
                    const original=AudioParam.prototype[name]; previous.set(name,original);
                    AudioParam.prototype[name]=function(...args) {parameters.push([name,...args]);return original.apply(this,args);};
                }
                if(valueProperty?.configurable) Object.defineProperty(AudioParam.prototype,'value',{...valueProperty,
                    set(value) {parameters.push(['value',value]);valueProperty.set.call(this,value);}});
                ctx.createPeriodicWave=function(real,imag,options) {
                    parameters.push(['periodicWave',Array.from(real),Array.from(imag),options ?? null]);
                    return createPeriodicWave.call(this,real,imag,options);
                };
                for(const [index,note] of notes.entries()) {
                    const id='same-event-'+index;
                    const handle=engine.voices.scheduleNote({id,role:note.role,midi:note.midi,velocity:100},
                        {when:note.time,durationSec:note.duration,profile:engine.director.profile,seed});
                    if(!handle) throw Error('Fixture voice missing: '+note.role);
                    onsets.push({id,role:note.role,midi:note.midi,velocity:100,time:note.time,duration:note.duration,seed});
                    nodeSpecs.push(handle.nodes.map(node=>({kind:node.constructor.name,type:node.type ?? null,
                        channels:node.channelCount,channelMode:node.channelCountMode,loop:node.loop ?? null,
                        frequency:node.frequency?.value ?? null,detune:node.detune?.value ?? null,
                        gain:node.gain?.value ?? null,pan:node.pan?.value ?? null,Q:node.Q?.value ?? null})));
                }
            } finally {
                for(const [name,original] of previous) AudioParam.prototype[name]=original;
                if(valueProperty?.configurable) Object.defineProperty(AudioParam.prototype,'value',valueProperty);
                ctx.createPeriodicWave=createPeriodicWave;
            }
        }
        const signature=buffer=>{
            if(!buffer) return null;
            const data=buffer.getChannelData(0);
            return [100,1000,10000,30000].map(i=>data[Math.min(i,data.length-1)]);
        };
        const inputs={voices:signature(engine.voices.noise),soundManager:signature(sm.noiseBuffer),
            musicReverb:signature(engine.bgmReverb?.buffer),sfxReverb:signature(sm.pegReverbNode?.buffer)};
        const copy=buffer=>buffer ? Array.from({length:buffer.numberOfChannels},(_,ch)=>Float32Array.from(buffer.getChannelData(ch))) : null;
        const buffers={voices:copy(engine.voices.noise),soundManager:copy(sm.noiseBuffer),
            musicReverb:copy(engine.bgmReverb?.buffer),sfxReverb:copy(sm.pegReverbNode?.buffer),impulse:copy(engine.mix.impulse)};
        const initialProfile=JSON.stringify(engine.director.profile);
        const paused=ctx.suspend(eventAt);
        const rendering=ctx.startRendering();
        await paused;
        const actual=ctx.currentTime;
        if(operation==='veil') engine.pauseVeil(true);
        if(operation==='profile') engine.setSceneMode('boss');
        if(operation==='danger') engine.setPlayerDanger(.9);
        if(operation==='guard') for(let id=0;id<12;id++) engine.director.guard.observe({id,type:'collision',when:actual});
        if(operation==='duck') engine.mix.setDuck('comparison',{gain:.4,cutoffHz:2400,when:actual,tau:.05});
        if(operation==='volume') engine.setVolume(.2);
        await ctx.resume();
        const audio=await rendering;
        const channels=[Float32Array.from(audio.getChannelData(0)),Float32Array.from(audio.getChannelData(1))];
        Math.random=originalRandom;
        return {channels,actual,onsets,parameters,nodeSpecs,profile:initialProfile,inputs,buffers};
    }
    function sameInputs(a,b) {
        if(JSON.stringify(a.onsets)!==JSON.stringify(b.onsets) || JSON.stringify(a.parameters)!==JSON.stringify(b.parameters) ||
           JSON.stringify(a.nodeSpecs)!==JSON.stringify(b.nodeSpecs) || a.profile!==b.profile) return false;
        for(const name of Object.keys(a.buffers)) {
            const left=a.buffers[name],right=b.buffers[name];
            if(!left || !right) {if(left!==right) return false; continue;}
            if(left.length!==right.length) return false;
            for(let ch=0;ch<left.length;ch++) {
                if(left[ch].length!==right[ch].length) return false;
                for(let i=0;i<left[ch].length;i++) if(left[ch][i]!==right[ch][i]) return false;
            }
        }
        return true;
    }
    function rms(data,start,end) {
        let power=0,n=0;
        for(const channel of data) for(let i=Math.max(0,start);i<Math.min(channel.length,end);i++) {
            power+=channel[i]*channel[i]; n++;
        }
        return Math.sqrt(power/Math.max(1,n));
    }
    function difference(a,b,start,end) {
        let power=0,n=0,max=0;
        for(let ch=0;ch<2;ch++) for(let i=start;i<end;i++) {
            const d=a[ch][i]-b[ch][i]; power+=d*d; n++; max=Math.max(max,Math.abs(d));
        }
        return {rms:Math.sqrt(power/Math.max(1,n)),max};
    }
    function spectrum(data,start,size=2048) {
        const result={};
        for(const hz of [250,1000,3000,6000]) {
            let real=0,imag=0;
            for(let i=0;i<size;i++) {
                const x=(data[0][start+i]+data[1][start+i])*.5*(.5-.5*Math.cos(2*Math.PI*i/(size-1)));
                const phase=2*Math.PI*hz*i/rate;
                real+=x*Math.cos(phase); imag-=x*Math.sin(phase);
            }
            result[hz]=Math.hypot(real,imag)/size;
        }
        return result;
    }
    function evaluate(reference,changed,actual) {
        const center=Math.round(actual*rate), span=Math.round(.05*rate), near=Math.round(.02*rate), one=Math.round(.001*rate);
        const start=center-span, end=center+span, candidates=[];
        const residual=[new Float32Array(reference[0].length),new Float32Array(reference[1].length)];
        for(let ch=0;ch<2;ch++) for(let i=start-near-1;i<end+near+1;i++) residual[ch][i]=changed[ch][i]-reference[ch][i];
        let diffPower=0,diffCount=0;
        for(const channel of reference) for(let i=start-near;i<start;i++) {diffPower+=(channel[i]-channel[i-1])**2;diffCount++;}
        for(const channel of reference) for(let i=end;i<end+near;i++) {diffPower+=(channel[i]-channel[i-1])**2;diffCount++;}
        const diffRms=Math.sqrt(diffPower/Math.max(1,diffCount));
        const referenceRms=Math.sqrt((rms(reference,start-near,start)**2+rms(reference,end,end+near)**2)/2);
        let maxResidualDiff=0,maxChangedDiff=0;
        for(let ch=0;ch<2;ch++) for(let i=start;i<end;i++) {
            const rd=Math.abs(residual[ch][i]-residual[ch][i-1]);
            const od=Math.abs(changed[ch][i]-changed[ch][i-1]);
            const bd=Math.abs(reference[ch][i]-reference[ch][i-1]);
            maxResidualDiff=Math.max(maxResidualDiff,rd); maxChangedDiff=Math.max(maxChangedDiff,od);
            if((od>=.35 && od>8*diffRms && (bd<.35 || rd>=.35)) ||
               (referenceRms>1e-6 && rd>=referenceRms*(Math.pow(10,6/20)-1))) {
                if(candidates.length<200) candidates.push({kind:'sample-difference',channel:ch,time:i/rate,
                    changedDiff:od,referenceDiff:bd,residualDiff:rd,neighborDiffRms:diffRms,referenceRms});
            }
        }
        for(let p=start;p<end;p+=one) {
            let peak=0,basePeak=0,residualPeak=0;
            for(let ch=0;ch<2;ch++) for(let i=p;i<Math.min(end,p+one);i++) {
                peak=Math.max(peak,Math.abs(changed[ch][i]));
                basePeak=Math.max(basePeak,Math.abs(reference[ch][i]));
                residualPeak=Math.max(residualPeak,Math.abs(residual[ch][i]));
            }
            const adjacent=Math.sqrt((rms(changed,p-near,p)**2+rms(changed,p+one,p+one+near)**2)/2);
            const baseAdjacent=Math.sqrt((rms(reference,p-near,p)**2+rms(reference,p+one,p+one+near)**2)/2);
            const residualAdjacent=Math.sqrt((rms(residual,p-near,p)**2+rms(residual,p+one,p+one+near)**2)/2);
            const threshold=Math.pow(10,18/20);
            const hit=adjacent>1e-6 && peak>=threshold*adjacent;
            const base=baseAdjacent>1e-6 && basePeak>=threshold*baseAdjacent;
            const distinct=residualAdjacent>1e-8 && residualPeak>=threshold*residualAdjacent;
            if(hit && (!base || distinct) && candidates.length<200) candidates.push({kind:'1ms-peak',time:p/rate,
                peak,adjacent,basePeak,baseAdjacent,residualPeak,residualAdjacent});
        }
        return {window:[start/rate,end/rate],referenceRms,maxResidualDiff,maxChangedDiff,neighborDiffRms:diffRms,
            response:difference(changed,reference,center+Math.round(.05*rate),center+Math.round(.25*rate)),
            referenceSpectrum:spectrum(reference,center-1024),changedSpectrum:spectrum(changed,center-1024),
            residualSpectrum:spectrum(residual,center-1024),candidates};
    }
    try {
        const results=[];
        for(const fixture of ['fixed','normal-percussion']) {
            const reference=await render(fixture,'none');
            const repeat=await render(fixture,'none');
            const reproducibility=difference(reference.channels,repeat.channels,0,reference.channels[0].length);
            const repeatedWindows={};
            for(const [label,start,end] of [['early',.2,.8],['preEvent',1.5,1.9],['event',1.95,2.05],
                ['postEvent',2.05,2.25],['late',3,3.5]]) {
                repeatedWindows[label]=difference(reference.channels,repeat.channels,Math.floor(start*rate),Math.floor(end*rate));
            }
            const isolated=[];
            if(fixture==='normal-percussion' && reproducibility.rms>1e-7) {
                for(const role of ['strings','choir','bass','pluck','perc']) {
                    const a=await render('voice-'+role,'none'), b=await render('voice-'+role,'none');
                    isolated.push({role,difference:difference(a.channels,b.channels,0,a.channels[0].length),
                        sameInputs:sameInputs(a,b),inputs:[a.inputs,b.inputs]});
                }
            }
            const poisoned=reference.channels.map(channel=>Float32Array.from(channel));
            poisoned[0][Math.round(reference.actual*rate)]+=.9;
            const negative=evaluate(reference.channels,poisoned,reference.actual);
            const tests=[];
            for(const operation of operations) {
                const changed=await render(fixture,operation);
                const analysis=evaluate(reference.channels,changed.channels,reference.actual);
                tests.push({operation,eventAt:changed.actual,sameInputs:sameInputs(reference,changed),analysis});
            }
            results.push({fixture,seed,onsets:reference.onsets,reproducibility,repeatedWindows,isolated,
                sameInputs:sameInputs(reference,repeat),parameterCount:reference.parameters.length,
                negativeControlDetected:negative.candidates.length>0,negativeControl:negative,tests});
        }
        return {sampleRate:rate,duration,position:'production SoundManager final master output',results};
    } finally { Math.random=originalRandom; }
}'''

def extract_render(source):
    filename = 'validate_v17x_bgm_offline_dsp.mjs'
    headers = list(re.finditer(r'^async function render\(', source, re.MULTILINE))
    first = source.count('\n', 0, headers[0].start()) + 1 if headers else 1
    if len(headers) != 1:
        raise ValueError(f'{filename}:{first}: expected one render declaration, found {len(headers)}')
    start = headers[0].start()
    markers = list(re.finditer(r'^// __RENDER_END__[ \t]*$', source, re.MULTILINE))
    if len(markers) != 1 or markers[0].start() <= start:
        raise ValueError(f'{filename}:{first}: expected a unique // __RENDER_END__ after render')
    end = markers[0].start()
    render = source[start:end].strip()
    lines = render.splitlines()
    last = first + len(lines) - 1
    if not render.endswith('}'):
        raise ValueError(f'{filename}:{last}: render must end with a closing brace')
    declarations = re.findall(r'^(?:export[ \t]+(?:default[ \t]+)?)?(?:async[ \t]+)?function\b', render, re.MULTILINE)
    if len(declarations) != 1:
        raise ValueError(f'{filename}:{first}-{last}: expected one top-level function, found {len(declarations)}')

    # Parse the exact expression sent to Playwright. Character counting would
    # treat delimiters in JavaScript comments, strings and regexes as code.
    expression = '(' + render + '\n)'
    parsed = subprocess.run(['node', '--check'], input=expression, capture_output=True,
                            text=True, encoding='utf-8')
    if parsed.returncode:
        match = re.search(r'\[stdin\]:(\d+)', parsed.stderr)
        line = min(last, first + int(match[1]) - 1) if match else first
        reason = next((s for s in parsed.stderr.splitlines() if 'SyntaxError:' in s), parsed.stderr.strip())
        raise ValueError(f'{filename}:{line}: invalid render expression or unbalanced delimiters: {reason}')
    return expression, {'firstLine':first, 'lastLine':last, 'characters':len(render),
                        'topLevelFunctions':len(declarations), 'balanced':True,
                        'head':lines[:3], 'tail':lines[-3:]}

def verify_timing(page):
    source = (ROOT / 'tests' / 'validate_v17x_bgm_offline_dsp.mjs').read_text(encoding='utf-8')
    expression, details = extract_render(source)
    print('render slice', json.dumps(details), flush=True)
    evidence = {'renderSlice':details,'messages':[],'pcmBytes':0,'pcmFrames':0,'nonfinite':0,'peak':0}
    def on_console(message):
        if message.text.startswith('G15/G19/G22/G23'):
            evidence['messages'].append(message.text)
    def capture(route):
        raw = route.request.post_data_buffer or b''
        evidence['pcmBytes'] = len(raw)
        if len(raw)%8:
            route.fulfill(status=400,body='incomplete stereo PCM')
            return
        values = array.array('f')
        values.frombytes(raw)
        if sys.byteorder!='little': values.byteswap()
        evidence['pcmFrames'] = len(values)//2
        evidence['nonfinite'] = sum(not math.isfinite(v) for v in values)
        evidence['peak'] = max((abs(v) for v in values if math.isfinite(v)),default=0)
        route.fulfill(status=200,body='captured in memory')
    page.on('console',on_console)
    page.route('**/pcm/timing',capture)
    try:
        page.evaluate(expression,{'capture':False,'quick':False,
            'scenes':['sanctuary','combat','boss_calm','boss_rage'],'extra':'timing'})
    finally:
        page.unroute('**/pcm/timing',capture)
        page.remove_listener('console',on_console)
    errors=[]
    for message in evidence['messages']:
        try: errors.append(int(message.rsplit(' ',1)[1]))
        except ValueError: pass
    passed=bool(errors) and max(errors)<=1 and evidence['pcmFrames']>0 and evidence['nonfinite']==0 and evidence['peak']>1e-6
    return passed,evidence

class TraceSink:
    """Write bounded JSON batches during capture rather than returning one huge CDP value."""
    def __init__(self, destination):
        self.directory=destination.parent
        self.prefix=destination.stem
        self.pending={'synth':[],'master':[],'main_synth':[],'main_master':[]}
        self.counts={lane:0 for lane in self.pending}
        self.chunks=[]
        self.errors=[]
        self.directory.mkdir(parents=True,exist_ok=True)

    def receive(self, _source, payload):
        lane=payload['lane']
        mark=payload['mark']
        if lane not in self.pending or not mark.get('pcmBase64'):
            raise ValueError('invalid trace delivery')
        self.pending[lane].append(mark)
        self.counts[lane]+=1
        if len(self.pending[lane])>=12:
            self.flush_lane(lane)
        return True

    def flush_lane(self,lane):
        marks=self.pending[lane]
        if not marks: return
        number=sum(chunk['lane']==lane for chunk in self.chunks)+1
        path=self.directory / f'{self.prefix}_pcm_{lane}_{number:05d}.json'
        with path.open('x',encoding='utf-8') as stream:
            json.dump({'lane':lane,'marks':marks},stream,ensure_ascii=False,separators=(',',':'))
        self.chunks.append({'lane':lane,'path':str(path),'count':len(marks),
            'firstFrame':marks[0]['frame'],'lastFrame':marks[-1]['frame']})
        self.pending[lane]=[]

    def flush(self):
        for lane in self.pending: self.flush_lane(lane)

def inspect_clock_evidence(record, rate):
    """Inspect sequential samples around clock deviations, including a known oscillator witness."""
    findings=[]
    for event in record.get('events',[]):
        try:
            frames=int(event['blockFrames'])
            raw=base64.b64decode(event['pcmBase64'],validate=True)
            block_channels=int(event.get('blockChannels',5))
            if block_channels not in (5,7) or frames<=0 or len(raw)!=frames*3*block_channels*4:
                raise ValueError('three complete signal and witness blocks are required')
            data=[value[0] for value in struct.iter_unpack('<f',raw)]
            if not all(math.isfinite(value) for value in data):
                raise ValueError('nonfinite clock evidence')
            witness=data[block_channels-1::block_channels]
            witness_rms=math.sqrt(sum(value*value for value in witness)/len(witness))
            coefficient=2*math.cos(2*math.pi*440/rate)
            errors=[]
            for boundary in (frames,frames*2):
                errors.append(abs(witness[boundary]-coefficient*witness[boundary-1]+witness[boundary-2]))
            duplicate=max(abs(witness[i]-witness[frames+i]) for i in range(frames))
            seams=[]
            for boundary in (frames,frames*2):
                seams.append([abs(data[boundary*block_channels+channel]-data[(boundary-1)*block_channels+channel])
                              for channel in range(block_channels-1)])
            valid=witness_rms>.1 and max(errors)<.0001 and duplicate>1e-5
            findings.append({'id':event['id'],'expected':event['expected'],'actual':event['actual'],
                'logicalFrame':event['logicalFrame'],'synthetic':bool(event.get('synthetic')),
                'witnessRms':witness_rms,'witnessRecurrenceErrors':errors,
                'previousCurrentWitnessMaxDifference':duplicate,'signalBoundaryDifferences':seams,
                'result':'PASS' if valid else 'FAIL'})
        except Exception as error:
            findings.append({'id':event.get('id'),'result':'FAIL','error':repr(error)})
    return {'result':'PASS' if not record.get('overflow') and all(item['result']=='PASS' for item in findings) else 'FAIL',
            'overflow':record.get('overflow',0),'events':findings}

def assess_switch_evidence(evidence, required=240):
    if not isinstance(evidence,dict) or not isinstance(evidence.get('events'),list):
        return {'result':'INSUFFICIENT','reason':'capture has no per-request landing evidence'}
    events=evidence['events']
    requested=[event for event in events if event.get('type')=='requested']
    outcomes=[event for event in events if event.get('type') in ('completed','cancelled','no_change','unresolved')]
    counts={name:sum(event.get('type')==kind for event in outcomes) for name,kind in
            [('completed','completed'),('cancelled','cancelled'),('noChange','no_change'),('unresolved','unresolved')]}
    by_id={event.get('id'):event for event in requested}
    consistent=(len(by_id)==len(requested)==evidence.get('requested') and not evidence.get('pending') and
                len(outcomes)==len(requested) and len({event.get('id') for event in outcomes})==len(outcomes) and
                all(counts[name]==evidence.get(name) for name in counts) and
                all(event.get('id') in by_id and event.get('target')==by_id[event['id']].get('target') for event in outcomes))
    for event in outcomes:
        if event.get('type')!='completed':
            continue
        callbacks=[entry for entry in events if entry.get('type')=='profile_callback' and entry.get('id')==event.get('id') and
                   entry.get('actual')==event.get('target') and entry.get('landingTime')==event.get('landingTime')]
        slots=[entry for entry in events if entry.get('type')=='profile_slot' and entry.get('id')==event.get('id') and
               entry.get('actual')==event.get('target') and entry.get('slotTime')==event.get('slotTime')]
        landing=event.get('landingTime')
        slot_time=event.get('slotTime')
        observed=event.get('audioTime')
        if (not callbacks or not slots or not isinstance(landing,(int,float)) or not isinstance(slot_time,(int,float)) or
                not isinstance(observed,(int,float)) or not math.isfinite(landing) or not math.isfinite(slot_time) or
                not math.isfinite(observed) or slot_time<landing or observed<slot_time or
                event.get('actual')!=event.get('target') or event.get('from')==event.get('actual')):
            consistent=False
    return {'result':'PASS' if consistent and counts['completed']>=required else 'FAIL',
            'required':required,'consistent':consistent,**counts,'requested':len(requested)}

def mapping_assessment(mark):
    spread=mark.get('mappingSpread')
    deviation=mark.get('arrivalDeviation')
    ambiguous=mark.get('mappingAmbiguous')
    numeric=lambda value:isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)
    if (not mark.get('sequenceCapture') or not isinstance(ambiguous,bool) or
            not numeric(spread) or spread<0 or not numeric(deviation) or abs(deviation)>128 or spread>128):
        return 'unlocatable'
    if ambiguous:
        return 'within_quantum' if spread>0 else 'unlocatable'
    return 'unambiguous' if spread==0 else 'unlocatable'

def summarize_mappings(marks):
    counts={category:sum(mapping_assessment(mark)==category for mark in marks)
            for category in ('unambiguous','within_quantum','unlocatable')}
    counts['rawAmbiguous']=sum(mark.get('mappingAmbiguous') is True for mark in marks)
    return counts

def inspect_sequential_marks(marks, clock_record):
    clock_ids={event['id'] for event in clock_record.get('events',[])}
    issues=[]
    for mark in marks:
        if mark.get('status') not in ('no_candidate','review_required'):
            issues.append({'id':mark.get('id'),'reason':'window was not captured'})
            continue
        spread=mark.get('mappingSpread')
        if mapping_assessment(mark)=='unlocatable':
            issues.append({'id':mark.get('id'),'reason':'frame mapping is absent or spans more than one audio quantum','spread':spread})
        deviation=mark.get('arrivalDeviation')
        if not isinstance(deviation,(int,float)) or not math.isfinite(deviation) or abs(deviation)>128:
            issues.append({'id':mark.get('id'),'reason':'corrected frame deviation exceeds one audio quantum','value':deviation})
        missing=[gap['id'] for gap in mark.get('gaps',[]) if gap['id'] not in clock_ids]
        if missing:
            issues.append({'id':mark.get('id'),'reason':'clock deviation lacks adjacent PCM evidence','clockIds':missing})
    return issues

def verify_clock_overlap(raw, mark, channels, clock_record, allowed_ids):
    by_id={event['id']:event for event in clock_record.get('events',[])}
    for gap in mark.get('gaps',[]):
        event=by_id[gap['id']]
        if gap['id'] not in allowed_ids or any(gap[key]!=event[key] for key in ('expected','actual','logicalFrame')):
            raise ValueError('clock deviation lacks validated evidence')
        clock_pcm=base64.b64decode(event['pcmBase64'],validate=True)
        block_frames=event['blockFrames']
        clock_start=event['logicalFrame']-block_frames
        overlap_start=max(mark['startFrame'],clock_start)
        overlap_end=min(mark['endFrame'],clock_start+3*block_frames)
        if overlap_start>=overlap_end:
            raise ValueError('clock evidence does not overlap its PCM window')
        for frame in range(overlap_start,overlap_end):
            offset=(frame-mark['startFrame'])*channels*4
            clock_channels=event.get('blockChannels',5)
            clock_offset=(frame-clock_start)*clock_channels*4
            if clock_channels!=channels+1 or raw[offset:offset+channels*4]!=clock_pcm[clock_offset:clock_offset+channels*4]:
                raise ValueError('window differs from independently retained adjacent PCM')

def locate_probe_group(mark, raw, recording, previous, rate, radius):
    """Recover a retrospective analyser timestamp from the audio itself.

    A repeated currentFrame can give one ScriptProcessor callback multiple
    clock coordinates. Only the independent screen has a second measurement
    of the same samples. Never move a scheduled operation or guess its time.
    """
    import numpy as np
    if (mark.get('kind') != 'independent-screen' or not mark.get('mappingAmbiguous')
            or not mark.get('gaps') or not mark.get('sequenceCapture')
            or mark.get('mappingSpread',0) <= 128 or not previous):
        raise ValueError('unverifiable sequential frame mapping')
    anchor, anchor_pcm = previous
    if (anchor.get('mappingSpread') != 0 or anchor.get('arrivalDeviation') != 0
            or anchor.get('logicalFrame') != anchor['startFrame'] + anchor['frames']//2):
        raise ValueError('missing unambiguous worklet anchor')
    step = round(rate*.001)
    near = round(rate*.020)
    groups = [g for g in recording['candidates'] if
              g['start']-.5/rate <= mark['time'] <= g['end']+.5/rate]
    if len(groups) != 1:
        raise ValueError('probe timestamp has no unique candidate group')
    group = groups[0]
    span = (group['windows']-1)*step
    if round((group['end']-group['start'])*rate) != span:
        raise ValueError('non-contiguous independent probe group')
    # The probe labels the end of its 1 ms bin. Recompute its two 20 ms
    # flanks and differential energy at every possible frame, not just
    # the nearest reported quantum. A silent or periodic tie must fail.
    stereo = np.frombuffer(raw, dtype='<f4').reshape(-1,6)[:,:2].astype(np.float64)
    def sliding_rms(data):
        power = np.mean(data**2,axis=1)
        return np.sqrt(np.convolve(power,np.ones(near)/near,'valid'))
    power = sliding_rms(stereo)
    diff = sliding_rms(np.diff(stereo,axis=0,prepend=stereo[:1]))
    right = np.arange(near+step+1,len(stereo)-near-span+1)
    left = right-step-near
    errors = np.maximum.reduce([np.abs(power[left]-group['preRms']),
        np.abs(power[right]-group['postRms']),
        np.abs(np.sqrt((diff[left]**2+diff[right]**2)/2)-group['diffRms'])])
    hits = np.flatnonzero(errors < 1e-10)
    if len(hits) != 1:
        raise ValueError('independent RMS signature missing or ambiguous')
    first = int(right[hits[0]])
    last = first+span
    peak = np.max(np.abs(stereo[first-step:last]))
    delta = np.max(np.abs(np.diff(stereo[first-step-1:last],axis=0)))
    if peak != group['peak'] or delta != group['difference']:
        raise ValueError('independent group extrema mismatch')
    # Verify all six channels against a separate auto-triggered window.
    # Both original windows still have to pass their complete replay.
    offset = mark['startFrame']-anchor['startFrame']
    overlap = anchor['endFrame']-mark['startFrame']
    if (offset < 0 or overlap < 2*round(.05*rate) or last >= overlap
            or anchor_pcm[offset*24:] != raw[:overlap*24]):
        raise ValueError('adjacent six-channel PCM does not corroborate the group')
    start = mark['startFrame']+first
    end = mark['startFrame']+last
    a,b = anchor['logicalFrame'],mark['startFrame']+mark['frames']//2
    half = round(radius*rate)
    if a+half < b-half or start-round(.05*rate) < a-half or end+round(.05*rate) > b+half:
        raise ValueError('replay does not cover the full group plus both 50 ms flanks')
    return {'probeGroup':group['id'],'firstFrame':start,'lastFrame':end,
        'rmsError':float(errors[hits[0]]),'uniqueMatches':len(hits),
        'anchor':anchor['id'],'overlapFrames':overlap,
        'reportedSpread':mark['mappingSpread'],'arrivalDeviation':mark['arrivalDeviation']}

def inspect_continuous_coverage(reading, marks, window, rate):
    """Ensure every independent continuous-screen interval has retained PCM nearby."""
    if window.get('effectiveFromFrame') is None or window.get('captureUntilSeconds') is None:
        return {'result':'FAIL','reason':'capture window boundary is unavailable'}
    first=window['effectiveFromFrame']/rate
    last=window['captureUntilSeconds']
    ranges=[]
    for mark in sorted(marks,key=lambda value:value['time']):
        if mark.get('status') not in ('no_candidate','review_required'):
            continue
        start,end=mark['time']-.047,mark['time']+.047
        if ranges and start<=ranges[-1][1]:
            ranges[-1][1]=max(ranges[-1][1],end)
        else:
            ranges.append([start,end])
    missing=[];excluded_before=0;excluded_after=0;included=0;cursor=0
    for group in sorted(reading.get('candidates',[]),key=lambda item:item['start']):
        if group['end']<first:
            excluded_before+=1;continue
        if group['start']>last:
            excluded_after+=1;continue
        included+=1
        start,end=max(group['start'],first),min(group['end'],last)
        while cursor<len(ranges) and ranges[cursor][1]<start:
            cursor+=1
        if cursor==len(ranges) or ranges[cursor][0]>start or ranges[cursor][1]<end:
            missing.append({'start':start,'end':end,'impulse':group.get('impulse'),'jump':group.get('jump')})
    return {'result':'PASS' if not missing else 'FAIL','includedGroups':included,'missingGroups':missing,
            'excludedBeforeCapture':excluded_before,'excludedAfterCapture':excluded_after,
            'firstSeconds':first,'lastSeconds':last,'coverageRadiusSeconds':.047}

def test_limiter_replay(source, options, calibration):
    with subprocess.Popen(['node','-e',REPLAY_NODE],stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL,text=True,encoding='utf-8',bufsize=1) as replay:
        def call(value):
            replay.stdin.write(json.dumps(value,separators=(',',':'))+'\n')
            replay.stdin.flush()
            result=json.loads(replay.stdout.readline())
            if result.get('error'):
                raise RuntimeError('production limiter replay fixture: '+result['error'])
            return result
        ready=call({'init':True,'source':source,'rate':calibration['sampleRate'],'options':options})
        if not ready.get('ready'):
            raise RuntimeError('production limiter replay fixture failed to initialize')
        normal=call({'lane':'synth','pcm':calibration['fixturePcmBase64']})
        altered=bytearray(base64.b64decode(calibration['fixturePcmBase64'],validate=True))
        offset=(calibration['frames']//2)*24
        value=struct.unpack_from('<f',altered,offset)[0]
        struct.pack_into('<f',altered,offset,value+.5)
        negative=call({'lane':'synth','pcm':base64.b64encode(altered).decode('ascii')})
        replay.stdin.close()
        replay.wait(timeout=30)
    tolerance=max(8*2**-23,2*calibration['peakDifference'])
    return {'normal':normal,'negative':negative,'tolerance':tolerance,
            'passed':normal['peakResidual']<=tolerance and negative['peakResidual']>=.35}

def run_lifecycle_check(page, check, report, cycles):
    # The short and formal paths share exactly the same independent graph checks.
    page.evaluate('''async () => {
        await window.bgmLab.dispose();
        const {SoundManager}=await import('/src/audio.js');
        const {MusicEngine}=await import('/src/music_engine.js');
        const {HybridMusicController}=await import('/src/audio/stem_bgm_player.js');
        window.__audioObserver.begin(0);
        const sm=new SoundManager({autoLoadManifest:false}); await sm.ctx.resume(); await sm.masterReady;
        window.__life={sm,MusicEngine,HybridMusicController};
    }''')
    batch = page.evaluate('''async count => {
        const {sm,MusicEngine,HybridMusicController}=window.__life;
        const observer=window.__audioObserver, pending=[], starts=[], checkpoint=observer.state.nextId;
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        for(let generation=1;generation<=count;generation++) {
            const started=performance.now(); starts.push(started);
            observer.begin(generation);
            const synth=new MusicEngine(sm), music=new HybridMusicController(sm,synth);
            sm.music=music; await music.ready;
            const same=synth.ctx===sm.ctx && music.sm.ctx===sm.ctx;
            music.setArrangement('layered'); music.start();
            observer.begin(0);
            await sleep(200);
            observer.begin(generation);
            await music.dispose({fadeSec:.05,releaseBuffers:true});
            observer.begin(0);
            pending.push((async () => {
                await sleep(3000);
                const first=music.getMusicDiagnostics();
                observer.begin(generation);
                await music.dispose({fadeSec:.05,releaseBuffers:true});
                observer.begin(0);
                const second=music.getMusicDiagnostics();
                return {generation,same,first,second,independent:observer.snapshot(generation),contextState:sm.ctx.state};
            })());
            await sleep(Math.max(0,300-(performance.now()-started)));
        }
        const results=await Promise.all(pending);
        return {results,starts,afterAll:observer.since(checkpoint)};
    }''', cycles)
    results = batch['results']
    report['evidence']['lifecycles'] = results
    report['evidence']['lifecycleAfterAll'] = batch['afterAll']
    fields = ['activeOscillators','ownedNodes','connectedNodes','activeBufferSources','pendingTimers','pendingLoads',
              'scheduledEvents','activeTransitions','activeVoiceGroups']
    def clean(item):
        return (item['same'] and item['contextState'] == 'running' and
            all(item['first'].get(k) == 0 and item['second'].get(k) == 0 for k in fields) and
            item['independent']['connections'] == 0 and item['independent']['pendingTimers'] == 0 and
            not item['independent']['runningSources'] and not item['independent']['unconnectedStops'])
    starts = batch['starts']
    minimum = 2 if args.smoke or args.regression else 100
    check('lifecycle_independent', len(results) == cycles and len(results) >= minimum and all(map(clean, results)) and
          batch['afterAll']['connections'] == 0 and not batch['afterAll']['runningSources'],
          {'count':len(results),'fields':fields,'unclean':[x['generation'] for x in results if not clean(x)],
           'intervalsMs':[b-a for a,b in zip(starts,starts[1:])]})

def run():
    report = {'mode': 'regression' if args.regression else ('functional-only' if args.functional_only else ('frame-only' if args.frame_only else ('stream-only' if args.stream_only else ('timing-only' if args.timing_only else ('click-only' if args.click_only else ('scenarios-only' if selected_scenarios else ('smoke' if args.smoke else 'formal'))))))), 'checks': {}, 'errors': [],
              'failedResources': [], 'httpFailures': [], 'evidence': {}, 'insufficient': []}
    server = None
    parsed = urlparse(args.url)
    if parsed.hostname in ('localhost', '127.0.0.1') and (parsed.port or 80) == 3002:
        try:
            with socket.create_connection(('127.0.0.1', 3002), timeout=1):
                pass
        except OSError:
            class Quiet(SimpleHTTPRequestHandler):
                def log_message(self, *unused):
                    pass
            server = ThreadingHTTPServer(('127.0.0.1', 3002), functools.partial(Quiet, directory=str(ROOT)))
            threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with urlopen('http://localhost:3002/src/music_engine.js', timeout=5) as response:
                if b'class MusicEngine' not in response.read():
                    raise RuntimeError('port 3002 does not serve this project')
        except URLError as exc:
            raise RuntimeError('port 3002 cannot serve the project') from exc

    def check(name, condition, detail=None):
        status = 'INSUFFICIENT' if condition is None else ('PASS' if condition else 'FAIL')
        report['checks'][name] = {'result': status, 'detail': detail}
        # The final clock evidence can contain thousands of three-block
        # witness captures. Flush this immutable record once in finally.
        if 'operationPcm' not in report['evidence']:
            save()

    def save():
        if report_path:
            report_path.parent.mkdir(parents=True, exist_ok=True)
            # In the short run, each checkpoint includes all preceding scenario
            # snapshots. Preserve every checkpoint and field, but avoid re-indenting
            # the growing trace in Python on every check.
            indent = None if args.regression else 2
            report_path.write_text(json.dumps(report, ensure_ascii=False, indent=indent) + '\n', encoding='utf-8')

    try:
        with sync_playwright() as playwright:
            receipt_fd, receipt_path = tempfile.mkstemp(suffix='.json', prefix='echo_bgm_gpu_')
            os.close(receipt_fd)
            os.environ['ECHO_GPU_RECEIPT'] = receipt_path
            try:
                browser = launch_gpu_chrome(playwright.chromium, headless=True)
                report['evidence']['gpu'] = json.loads(Path(receipt_path).read_text(encoding='utf-8'))
            finally:
                Path(receipt_path).unlink(missing_ok=True)
                os.environ.pop('ECHO_GPU_RECEIPT', None)
            context = browser.new_context()
            page = context.new_page()
            is_formal = not (args.smoke or args.functional_only or args.regression or args.click_only or args.timing_only or args.stream_only or args.frame_only or selected_scenarios)
            is_capture = is_formal or args.functional_only
            trace_sink = TraceSink(report_path) if args.stream_only or is_capture else None
            stream_test_sink = trace_sink if args.stream_only else None
            if trace_sink:
                page.expose_binding('__deliverTrace',trace_sink.receive)
            report['evidence']['chrome'] = browser.version
            page.on('console', lambda msg: report['errors'].append({'kind':'console.error','text':msg.text}) if msg.type == 'error' else None)
            page.on('pageerror', lambda error: report['errors'].append({'kind':'pageerror','text':str(error)}))
            page.on('requestfailed', lambda req: report['failedResources'].append({'url':req.url,'error':req.failure}))
            page.on('response', lambda response: report['httpFailures'].append({'url':response.url,'status':response.status}) if response.status >= 400 else None)
            page.add_init_script(script=OBSERVER)
            page.goto(args.url, wait_until='load', timeout=30000)
            page.wait_for_function('window.bgmLab && document.querySelector(\'button[data-action="start"]\')')
            if trace_sink:
                report['evidence']['limiterSource']=page.evaluate('''async () => {
                    const response=await fetch('/src/audio/bgm_peak_limiter.worklet.js',{cache:'no-store'});
                    if(!response.ok) throw Error('Unable to read the production limiter source');return await response.text();}''')
                report['evidence']['limiterOptions']={'synth':{'ceiling':.7,'deClick':True},'master':{}}
                calibration=page.evaluate(REPLAY_CALIBRATION)
                replay_fixture=test_limiter_replay(report['evidence']['limiterSource'],report['evidence']['limiterOptions'],calibration)
                report['evidence']['limiterReplayCalibration']=calibration
                report['evidence']['limiterReplayFixture']=replay_fixture
                check('limiter_replay_calibration',calibration['samples']>0 and
                    math.isfinite(calibration['peakDifference']) and calibration['peakDifference']<=1e-5 and replay_fixture['passed'],
                    {'repeatRender':{k:v for k,v in calibration.items() if k!='fixturePcmBase64'},'replayFixture':replay_fixture})
                if calibration['peakDifference']>1e-5 or not replay_fixture['passed']:
                    raise RuntimeError('Production limiter repeat-render calibration is not reproducible')
            if args.timing_only:
                timing_passed,timing_evidence = verify_timing(page)
                check('offline_transport_transition_timing',timing_passed,timing_evidence)
                check('browser_errors', not report['errors'], report['errors'])
                check('required_resources', not report['failedResources'] and not report['httpFailures'],
                      {'failed':report['failedResources'],'http':report['httpFailures']})
                context.close()
                browser.close()
                return report
            if args.click_only or (not args.smoke and not args.functional_only and not args.regression and not selected_scenarios and not args.frame_only and not args.stream_only):
                offline_click = page.evaluate(OFFLINE_CLICK)
                report['evidence']['offlineClickControl'] = offline_click
                fixtures = offline_click['results']
                valid = all(x['negativeControlDetected'] and x['sameInputs'] and
                    len(x['tests']) == 6 and all(t['analysis']['referenceRms'] > 1e-6 and
                    t['sameInputs'] and t['analysis']['response']['rms'] > 1e-8 and not t['analysis']['candidates'] for t in x['tests']) for x in fixtures)
                valid = valid and any(any(n['role']=='perc' and abs(n['time']-2)<.05 for n in x['onsets'])
                                      for x in fixtures if x['fixture']=='normal-percussion')
                check('offline_click_control', valid, {'fixtures':len(fixtures),'operations':6,
                    'negativeControls':[x['negativeControlDetected'] for x in fixtures],
                    'identicalInputs':[x['sameInputs'] for x in fixtures],
                    'candidateCounts':{x['fixture']:{t['operation']:len(t['analysis']['candidates']) for t in x['tests']} for x in fixtures}})
                if args.click_only:
                    report['insufficient'].append('This short test does not classify every continuous music, MP3 or transition candidate')
                    report['errors'] += [{'kind':'unhandledrejection','text':s} for s in page.evaluate('() => window.__audioObserver.state.rejections')]
                    check('browser_errors', not report['errors'], report['errors'])
                    check('required_resources', not report['failedResources'] and not report['httpFailures'],
                          {'failed':report['failedResources'],'http':report['httpFailures']})
                    context.close()
                    browser.close()
                    return report
                if not valid:
                    raise RuntimeError('Offline click-control preflight failed; endurance was not started')
                timing_passed,timing_evidence = verify_timing(page)
                check('offline_transport_transition_timing',timing_passed,timing_evidence)
                if not timing_passed:
                    raise RuntimeError('Offline timing preflight failed; endurance was not started')
            page.click('button[data-action="start"]')
            page.wait_for_function('window.bgmLab?.music && window.bgmLab?.sm?.ctx?.state === "running"', timeout=30000)
            page.evaluate('async () => { await window.bgmLab.music.ready; }')
            if args.frame_only:
                forensic=page.evaluate(FRAME_FORENSIC)
                report['evidence']['frameForensics']=forensic
                events=forensic['events']
                check('frame_clock_witness', all(e['continuityError']<=1e-4 and e['duplicateMax']>1e-7 for e in events) if events else None,
                    {'events':len(events),'continuousSine':sum(e['continuityError']<=1e-4 for e in events),
                     'repeatedBlocks':sum(e['duplicateMax']<=1e-7 for e in events),
                     'discontinuousSine':sum(e['continuityError']>1e-4 for e in events)})
                if not events: report['insufficient'].append('No frame-clock anomaly occurred during the witness run')
                check('browser_errors',not report['errors'],report['errors'])
                context.close();browser.close()
                return report
            report['evidence']['probeCalibration'] = page.evaluate(CALIBRATE)
            page.evaluate(PROBES)
            if is_capture:
                page.evaluate('() => {window.__traceLanePrefix="main_";}')
            page.evaluate(TRACE_WORKLET)
            trace_test = page.evaluate('''async () => {
                const ctx=window.bgmLab.sm.ctx, input=ctx.createGain(), probe=window.__traceFactory(input,'selftest');
                await new Promise(r=>setTimeout(r,300));
                probe.injectClockShiftForTest(-128); await new Promise(r=>setTimeout(r,200));
                probe.mark('silent',{}); await new Promise(r=>setTimeout(r,200));
                const buffer=ctx.createBuffer(1,128,ctx.sampleRate); buffer.getChannelData(0)[0]=.8;
                const source=ctx.createBufferSource(); source.buffer=buffer; source.connect(input);
                probe.mark('impulse',{}); source.start(ctx.currentTime+.02);
                await new Promise(r=>setTimeout(r,250));
                const tone=ctx.createOscillator(), step=ctx.createGain();
                tone.frequency.value=440;step.gain.value=.1;tone.connect(step);step.connect(input);tone.start();
                await new Promise(r=>setTimeout(r,250));
                probe.mark('6db-step',{}); step.gain.setValueAtTime(.24,ctx.currentTime+.02);
                const deadline=performance.now()+3000;
                while(probe.marks.some(mark=>mark.status==='pending') && performance.now()<deadline)
                    await new Promise(r=>setTimeout(r,20));
                const positiveMonitor=await probe.snapshot();
                const result={marks:probe.marks.filter(mark=>['silent','impulse','6db-step'].includes(mark.kind)),
                    automatic:probe.marks.filter(mark=>mark.kind.startsWith('continuous-')),overflow:probe.state.overflow,
                    clockEvidence:{events:probe.state.clockEvents,overflow:probe.state.clockOverflow},positiveMonitor};
                tone.stop();tone.disconnect();step.disconnect();source.disconnect();probe.close();input.disconnect();
                const negativeInput=ctx.createGain(),negativeProbe=window.__traceFactory(negativeInput,'negative-correlation-selftest');
                const length=Math.round(ctx.sampleRate*.4),negativeBuffer=ctx.createBuffer(2,length,ctx.sampleRate);
                const left=negativeBuffer.getChannelData(0),right=negativeBuffer.getChannelData(1);
                for(let i=0;i<length;i++){left[i]=.25*Math.sin(2*Math.PI*440*i/ctx.sampleRate);right[i]=-left[i];}
                const negativeSource=ctx.createBufferSource();negativeSource.buffer=negativeBuffer;negativeSource.connect(negativeInput);negativeSource.start();
                await new Promise(r=>setTimeout(r,500));result.negativeMonitor=await negativeProbe.snapshot();
                negativeSource.disconnect();negativeProbe.close();negativeInput.disconnect();return result;
            }''')
            trace_marks = trace_test['marks']
            trace_valid = len(trace_marks)==3 and trace_marks[0]['status']=='no_candidate' and trace_marks[1]['status']=='review_required' and trace_marks[2]['status']=='review_required'
            if trace_valid:
                raw = base64.b64decode(trace_marks[1].get('pcmBase64',''), validate=True)
                values = [abs(value[0]) for value in struct.iter_unpack('<f',raw)]
                peak = max(values, default=0)
                sample_rate=report['evidence']['probeCalibration']['sampleRate']
                peak_offset = (values.index(peak)//6)/sample_rate-.08 if values else None
                trace_valid = len(raw)==trace_marks[1]['frames']*24 and peak>.7 and abs(peak_offset-.02)<=129/sample_rate
                trace_valid = trace_valid and bool(trace_test['automatic']) and trace_test['overflow']==0
                trace_valid = trace_valid and trace_test['positiveMonitor']['effectiveWindows']>0 and trace_test['positiveMonitor']['dangerousWindows']==0
                trace_valid = trace_valid and trace_test['negativeMonitor']['dangerousWindows']>0 and trace_test['negativeMonitor']['minCorrelation']<-.99
                trace_valid = trace_valid and all(mark.get('sequenceCapture') and mark.get('mappingSpread',129)<=128 and
                    mark.get('arrivalDeviation') is not None and abs(mark['arrivalDeviation'])<=128 for mark in trace_marks)
                trace_test['observedImpulseOffset'] = peak_offset
                clock_findings=inspect_clock_evidence(trace_test['clockEvidence'],sample_rate)
                synthetic=[item for item in clock_findings['events'] if item.get('synthetic')]
                trace_test['clockFindings']=clock_findings
                trace_valid = trace_valid and clock_findings['result']=='PASS' and len(synthetic)==2 and \
                    [item['actual']-item['expected'] for item in synthetic]==[-128,128]
                trace_valid = trace_valid and not inspect_sequential_marks(trace_marks,trace_test['clockEvidence'])
                allowed_ids={item['id'] for item in clock_findings['events'] if item['result']=='PASS'}
                for mark in trace_marks:
                    mark_raw=base64.b64decode(mark['pcmBase64'],validate=True)
                    verify_clock_overlap(mark_raw,mark,6,trace_test['clockEvidence'],allowed_ids)
            check('operation_trace_selftest', trace_valid, trace_test)
            if not trace_valid:
                raise RuntimeError('Operation PCM trace preflight failed; endurance was not started')
            if args.regression:
                # Keep live meter snapshots and note events without retaining
                # long-run candidate PCM in this explicitly short regression.
                page.evaluate('() => { for(const trace of Object.values(window.__traces)) trace.disableCandidateCapture(); }')
            initial = page.evaluate('''() => {
                const {sm,synth,music}=window.bgmLab;
                return {state:sm.ctx.state, sampleRate:sm.ctx.sampleRate, baseLatency:sm.ctx.baseLatency,
                    outputLatency:sm.ctx.outputLatency ?? null, contexts:window.__audioObserver.state.contexts,
                    shared:synth.ctx===sm.ctx && music.sm===sm && music.synth===synth,
                    status:music.getStatus(), diagnostics:music.getMusicDiagnostics()};
            }''')
            report['evidence']['initial'] = initial
            check('shared_running_context', initial['shared'] and initial['state'] == 'running' and initial['contexts'] == 1, initial)
            check('true_peak_worklet', initial['diagnostics'].get('truePeakProtection') is True, initial['diagnostics'].get('truePeakProtection'))
            if args.stream_only:
                page.evaluate('''async () => { const {music,sm}=window.bgmLab;
                    const actions=[()=>music.pauseVeil(true),()=>music.pauseVeil(false),()=>music.setPlayerDanger(.8),
                        ()=>music.setPlayerDanger(0),()=>music.setSceneMode('boss'),()=>music.setRage(true),
                        ()=>music.setSceneMode('combat'),()=>music.setIntensityLevel(4,{immediate:true}),
                        ()=>{for(let j=0;j<4;j++)sm.playEnemyHit('pyro',{x:20,width:390,isCrit:true});}];
                    for(let i=0;i<18;i++) {
                    window.__markOperation('stream-selftest',{index:i});actions[i%actions.length]();await new Promise(r=>setTimeout(r,160));
                }}''')
                page.evaluate('''() => {window.bgmLab.music.stop();const cutoff=window.bgmLab.sm.ctx.currentTime+.1;
                    for(const trace of Object.values(window.__traces)) trace.finish(cutoff);}''')
                page.wait_for_timeout(3200)
                page.wait_for_function('''() => window.__pendingTraceDeliveries===0 &&
                    Object.values(window.__traces).every(trace=>trace.marks.every(mark=>mark.status!=="pending" && mark.delivery!=="pending"))''',timeout=30000)
                metadata=page.evaluate('() => window.__traceEvidence()')
                clock_records=page.evaluate('() => window.__traceClockEvidence()')
                window_records=page.evaluate('() => window.__traceWindowEvidence()')
                stream_readings=page.evaluate('() => ({synth:window.__probeRead("synth"),master:window.__probeRead("master")})')
                report['evidence']['streamPcm']=stream_readings
                stream_events=page.evaluate('() => ({events:window.__traceEvents,overflow:window.__traceEventsOverflow})')
                stream_test_sink.flush()
                try:
                    stream_test_sink.receive(None,{'lane':'invalid','mark':{'pcmBase64':'x'}})
                    rejected=False
                except ValueError:
                    rejected=True
                check('streamed_pcm_delivery', rejected and all(stream_test_sink.counts[key]==len(metadata[key]) and
                    stream_test_sink.counts[key]>=13 and all(mark.get('delivery')=='persisted' for mark in metadata[key])
                    for key in ('synth','master')), {'counts':stream_test_sink.counts,'chunks':stream_test_sink.chunks,'negativeRejected':rejected,
                        'metadataCounts':{key:len(value) for key,value in metadata.items()},
                        'nonPersisted':{key:[{'id':mark['id'],'status':mark['status'],'delivery':mark.get('delivery')}
                            for mark in value if mark.get('delivery')!='persisted'] for key,value in metadata.items()}})
                stream_coverage={key:inspect_continuous_coverage(stream_readings[key],metadata[key],window_records[key],initial['sampleRate'])
                    for key in ('synth','master')}
                check('continuous_candidate_coverage',all(item['result']=='PASS' for item in stream_coverage.values()),stream_coverage)
                report['evidence']['operationPcm']={'format':'little-endian interleaved float32, output L/R, limiter input L/R, source L/R, base64',
                    'windowSeconds':[-.08,.08], 'analysisRadiusSeconds':.053, 'chunks':stream_test_sink.chunks,'counts':stream_test_sink.counts,
                    'clockEventsByLane':clock_records,'captureWindowByLane':window_records,
                    'plannedEventsByLane':{'synth':stream_events,'master':stream_events}}
                check('browser_errors',not report['errors'],report['errors'])
                context.close(); browser.close()
                return report

            # The endurance graph runs in its own foreground Chrome instance so the
            # functional scenarios cannot overwrite its controls or measurements.
            stress_browser = stress_context = stress_page = None
            if not args.smoke and not args.functional_only and not args.regression and not selected_scenarios:
                stress_browser = launch_gpu_chrome(playwright.chromium, headless=True)
                stress_context = stress_browser.new_context()
                stress_page = stress_context.new_page()
                stress_page.expose_binding('__deliverTrace',trace_sink.receive)
                stress_page.on('console', lambda msg: report['errors'].append({'kind':'stress.console.error','text':msg.text}) if msg.type == 'error' else None)
                stress_page.on('pageerror', lambda error: report['errors'].append({'kind':'stress.pageerror','text':str(error)}))
                stress_page.on('requestfailed', lambda req: report['failedResources'].append({'url':req.url,'error':req.failure}))
                stress_page.on('response', lambda response: report['httpFailures'].append({'url':response.url,'status':response.status}) if response.status >= 400 else None)
                stress_page.add_init_script(script=OBSERVER)
                stress_page.goto(args.url, wait_until='load', timeout=30000)
                stress_page.wait_for_function('window.bgmLab && document.querySelector(\'button[data-action="start"]\')')
                stress_page.click('button[data-action="start"]')
                stress_page.wait_for_function('window.bgmLab?.music && window.bgmLab?.sm?.ctx?.state === "running"', timeout=30000)
                stress_page.evaluate('async () => await window.bgmLab.music.ready')
                report['evidence']['stressProbeCalibration'] = stress_page.evaluate(CALIBRATE)
                stress_page.evaluate(PROBES)
                stress_page.evaluate(TRACE_WORKLET)
                stress_page.evaluate(SWITCH_PROBE)
                stress_shared = stress_page.evaluate('''() => { const {sm,synth,music}=window.bgmLab;
                    return synth.ctx===sm.ctx && music.sm.ctx===sm.ctx && window.__audioObserver.state.contexts===1; }''')
                check('endurance_shared_context', stress_shared)
                stress_page.wait_for_timeout(250)
                stress_page.evaluate(STRESS, int(args.minutes*60000))

            if args.regression:
                # Observe only automation accepted by Chrome. Replay it on unity
                # signals to measure the two gains independent of programme PCM.
                page.wait_for_function("""() => {
                    const s=window.bgmLab.music.stems;
                    return ['sanctuary','combat'].every(k=>s.buffers.has(s.manifest.stems[k]?.url));
                }""", timeout=20000)
                fades = page.evaluate('''async () => {
                    const {SoundManager}=await import('/src/audio.js');
                    const {MusicEngine}=await import('/src/music_engine.js');
                    const {HybridMusicController}=await import('/src/audio/stem_bgm_player.js');
                    const loaded=window.bgmLab.music.stems;
                    async function probe(reason) {
                        const ctx=new AudioContext({sampleRate:48000});
                        const sm=new SoundManager({ctx,autoLoadManifest:false});
                        sm.masterGain.gain.value=0;
                        const synth=new MusicEngine(sm);
                        const music=new HybridMusicController(sm,synth,{initialMode:'hybrid',fetchImpl:async()=>({ok:false})});
                        try {
                            await ctx.resume();
                            await music.ready;
                            const {stems}=music;
                            stems.manifest=structuredClone(loaded.manifest);
                            stems.buffers=new Map(loaded.buffers);
                            music.start();
                            await new Promise(resolve=>setTimeout(resolve,2800));
                            const old=stems.activeVoice, url=stems.manifest.stems.combat.url;
                            if(reason==='missing-entry') delete stems.manifest.stems.combat;
                            if(reason==='failed-url') stems.failedUrls.add(url);
                            if(reason==='pending-decode') stems.buffers.delete(url);
                            const curves=[];
                            for(const param of [old.gainNode.gain,synth.bedGain.gain]) {
                                const native=param.setValueCurveAtTime.bind(param);
                                param.setValueCurveAtTime=(values,start,duration)=>{
                                    const result=native(values,start,duration);
                                    curves.push({values,start,duration});
                                    return result;
                                };
                            }
                            const overlay=synth.mix.overlay.gain, target=overlay.setTargetAtTime.bind(overlay);
                            let overlayTime;
                            overlay.setTargetAtTime=(value,time,tau)=>{
                                const result=target(value,time,tau);
                                overlayTime=time;
                                return result;
                            };
                            const request=ctx.currentTime, rate=ctx.sampleRate;
                            music.setSceneMode('combat');
                            const pending=stems.loadPromises.has(url), source=music.getStatus().activeSource;
                            if(curves.length!==2) throw Error(reason+' expected both native gain ramps');
                            const [stem,bed]=curves;
                            const end=Math.max(stem.start+stem.duration,bed.start+bed.duration);
                            const offline=new OfflineAudioContext(2,Math.ceil((end+.01)*rate),rate);
                            const merger=offline.createChannelMerger(2);
                            merger.connect(offline.destination);
                            curves.forEach(({values,start,duration},channel)=>{
                                const one=offline.createConstantSource(), gain=offline.createGain();
                                gain.gain.setValueAtTime(values[0],0);
                                gain.gain.setValueCurveAtTime(values,start,duration);
                                one.connect(gain).connect(merger,0,channel);
                                one.start();
                            });
                            const pcm=await offline.startRendering();
                            const a=pcm.getChannelData(0), b=pcm.getChannelData(1);
                            const power=i=>(a[i]/old.targetGain)**2+b[i]**2;
                            let min=Infinity, max=0, frames=0;
                            for(let i=Math.floor(request*rate);i<=Math.ceil(end*rate);i++) {
                                const p=power(i);
                                min=Math.min(min,p); max=Math.max(max,p); frames++;
                            }
                            return {reason,request,source,pending,stem:stem.start,bed:bed.start,overlayTime,
                                duration:stem.duration,bedDuration:bed.duration,deltaFrames:Math.abs(stem.start-bed.start)*rate,
                                rate,frames,min,max,midpoint:power(Math.round((stem.start+stem.duration/2)*rate))};
                        } finally {
                            await music.dispose();
                            await ctx.close();
                        }
                    }
                    return Promise.all(['missing-entry','failed-url','pending-decode'].map(probe));
                }''')
                check('fallback_absolute_power', len(fades)==3 and all(
                    f['source']=='synth-fallback' and f['pending']==(f['reason']=='pending-decode') and
                    f['request']<f['stem']==f['overlayTime'] and f['deltaFrames']<=1 and
                    f['duration']==f['bedDuration']>=1.2 and f['frames']>=f['duration']*f['rate'] and
                    .92<=f['min']<=f['max']<=1.08 and abs(f['midpoint']-1)<.08 for f in fades), fades)

            # Check the actual buttons and wait for the promised scenario, not a synthetic UI status.
            sources = []
            for source in ['A', 'B', 'C']:
                before = page.evaluate('() => window.__audioObserver.state.referenceStarts.length')
                page.click(f'[data-source="{source}"]')
                if source != 'C':
                    page.wait_for_function('(n) => window.__audioObserver.state.referenceStarts.length > n', arg=before)
                page.wait_for_timeout(1500)
                reading = page.evaluate('''async source => {
                    const {sm}=window.bgmLab, reference=window.__audioObserver.state.referenceStarts.at(-1);
                    const monitor=window.__traces.master;
                    const a=await monitor.snapshot();
                    await new Promise(resolve=>setTimeout(resolve,350));
                    const b=await monitor.snapshot();
                    return {source, frames:b.samples-a.samples, liveGain:sm.bgmGain.gain.value,
                        rms:Math.sqrt((b.sumSquares-a.sumSquares)/(b.samples-a.samples)),
                        selected:document.querySelector('[data-source="'+source+'"]').getAttribute('aria-pressed'),
                        bufferId:source==='C'?null:reference.bufferId};
                }''',source)
                sources.append(reading)
            check('source_buttons', sources[0]['bufferId']!=sources[1]['bufferId'] and
                  all(x['selected']=='true' and x['frames']>0 and x['rms']>1e-6 and
                      (x['liveGain']>0 if x['source']=='C' else abs(x['liveGain'])<1e-4) for x in sources),sources)
            page.click('[data-source="C"]')
            if args.regression:
                # Exercise the same landing observer as the endurance run, on
                # two real changes. This is not a shortened G34 pass.
                page.evaluate(SWITCH_PROBE)
                switches = page.evaluate('''async () => {
                    const probe=window.__stressSwitchProbe, {music}=window.bgmLab;
                    try {
                        for(const target of ['combat','sanctuary']) {
                            probe.request(target,()=>music.setSceneMode(target));
                            const deadline=performance.now()+6000;
                            while(probe.isPending() && performance.now()<deadline) {
                                await new Promise(resolve=>setTimeout(resolve,25));
                                probe.poll();
                            }
                        }
                        probe.finish();
                        return probe.snapshot();
                    } finally {probe.restore();}
                }''')
                assessment = assess_switch_evidence(switches, required=2)
                check('short_switch_landings', assessment['result']=='PASS' and assessment['requested']==2,
                      {'assessment':assessment,'events':switches['events']})
            if selected_scenarios:
                page.select_option('[data-control="scene"]', 'sanctuary')
                page.select_option('[data-control="comparison"]', 'scene_fixed')
                page.wait_for_timeout(1600)
                aligned = []
                for source in ['A','B','C']:
                    before = page.evaluate('() => window.__audioObserver.state.referenceStarts.length')
                    page.click(f'[data-source="{source}"]')
                    page.wait_for_function('(n) => window.__audioObserver.state.referenceStarts.length > n', arg=before, timeout=30000)
                    entry = page.evaluate('() => window.__audioObserver.state.referenceStarts.at(-1)')
                    aligned.append({'source':source, **entry})
                    page.wait_for_timeout(250)
                loop = aligned[0]['loopEnd'] - aligned[0]['loopStart']
                phases = [x['offset']-x['loopStart']-x['when'] for x in aligned]
                errors = [abs((phase-phases[0]+loop/2) % loop-loop/2) for phase in phases[1:]] if loop > 0 else []
                check('abc_scene_phase_alignment', loop > 0 and len(errors) == 2 and max(errors) <= .03 and
                      aligned[1]['bufferId'] != aligned[2]['bufferId'],
                      {'starts':aligned,'phaseErrorsSeconds':errors,'toleranceSeconds':.03})

                # Delay the first real B decode while C is requested, to expose an
                # expired asynchronous load that might incorrectly restart B.
                scene_start_count = page.evaluate('() => window.__audioObserver.state.referenceStarts.length')
                page.select_option('[data-control="scene"]', 'combat')
                page.wait_for_function('(n) => window.__audioObserver.state.referenceStarts.length > n', arg=scene_start_count, timeout=30000)
                page.evaluate('''() => {
                    const original=window.fetch.bind(window); window.__delayedB={requests:0,original};
                    window.fetch=(url,...args) => {
                        if(String(url).includes('/combat_P2.wav')) {
                            window.__delayedB.requests++;
                            return new Promise(resolve=>setTimeout(resolve,1200)).then(()=>original(url,...args));
                        }
                        return original(url,...args);
                    };
                }''')
                before = page.evaluate('() => window.__audioObserver.state.referenceStarts.length')
                page.click('[data-source="B"]')
                page.wait_for_timeout(80)
                page.click('[data-source="C"]')
                page.wait_for_timeout(2200)
                delayed = page.evaluate('''n => {const log=window.__audioObserver.state.referenceStarts.slice(n);
                    const result={requests:window.__delayedB.requests,starts:log,
                        selectedC:document.querySelector('[data-source="C"]').getAttribute('aria-pressed')};
                    window.fetch=window.__delayedB.original; return result;}''', before)
                check('rapid_source_switch_ignores_late_b', delayed['requests'] == 1 and len(delayed['starts']) == 1 and
                      delayed['selectedC'] == 'true', delayed)
                page.select_option('[data-control="comparison"]', 'scene')
                page.click('[data-source="C"]')
            if args.smoke:
                report['insufficient'].append('S1-S4 full scenarios and formal endurance are not executed in smoke mode')
            else:
                for scenario in selected_scenarios or ['S1', 'S2', 'S3', 'S4']:
                    page.evaluate('''() => {
                        const music=window.bgmLab.music, synth=window.bgmLab.synth, sm=window.bgmLab.sm;
                        const log=[]; window.__scenarioAudit={log,restores:[],arrangement:music.arrangement,
                            historyBaseline:new Set(music.director.transitions.history)};
                        for(const name of ['setIntensityLevel','pauseVeil','emitMusicEvent','setSceneMode','setRage','setBossProfile']) {
                            if(typeof music[name]!=='function') continue;
                            const original=music[name];
                            music[name]=function(...args) {log.push({name,args,at:performance.now(),audioTime:music.sm.ctx.currentTime});
                                return original.apply(this,args);};
                            window.__scenarioAudit.restores.push(()=>music[name]=original);
                        }
                        const original=synth.start;
                        synth.start=function(...args) {if(!this.isPlaying()) log.push({name:'synth.start',at:performance.now(),audioTime:music.sm.ctx.currentTime});
                            return original.apply(this,args);};
                        window.__scenarioAudit.restores.push(()=>synth.start=original);
                        const stop=synth.stop;
                        synth.stop=function(...args) {
                            log.push({name:'synth.stop',audioTime:sm.ctx.currentTime});
                            return stop.apply(this,args);
                        };
                        window.__scenarioAudit.restores.push(()=>synth.stop=stop);
                        for(const name of ['playHit','playEnemyHit']) {
                            const original=sm[name];
                            sm[name]=function(...args) {log.push({name,args,at:performance.now(),audioTime:sm.ctx.currentTime});
                                return original.apply(this,args);};
                            window.__scenarioAudit.restores.push(()=>sm[name]=original);
                        }
                    }''')
                    page.click(f'[data-scenario="{scenario}"]')
                    page.wait_for_function('(id) => window.bgmLab.scenario?.id === id && window.bgmLab.scenario.running', arg=scenario, timeout=5000)
                    deadline = min(time.monotonic()+300, PROGRAM_START+285) if args.regression else time.monotonic()+300
                    snapshots = []
                    while time.monotonic() < deadline:
                        state = page.evaluate('''() => ({scenario:window.bgmLab.scenario, context:window.bgmLab.sm.ctx.state,
                            audioTime:window.bgmLab.sm.ctx.currentTime, playing:window.bgmLab.synth.isPlaying(),
                            cutoff:window.bgmLab.synth.mix.veilFilter.frequency.value,
                            wet:window.bgmLab.synth.mix.veilSend.gain.value,
                            diagnostics:window.bgmLab.music.getMusicDiagnostics(),status:window.bgmLab.music.getStatus()})''')
                        snapshots.append(state)
                        if state['scenario'].get('completed') and not state['scenario'].get('running'):
                            break
                        page.wait_for_timeout(250)
                    if not snapshots or not snapshots[-1]['scenario'].get('completed'):
                        raise RuntimeError(f'{scenario} did not complete within the browser test deadline')
                    page.evaluate('async () => await window.bgmLab.scenarioPromise')
                    audit_result = page.evaluate('''() => { const audit=window.__scenarioAudit, music=window.bgmLab.music;
                        for(const restore of audit.restores) restore();
                        return {calls:audit.log,arrangementBefore:audit.arrangement,arrangementAfter:music.arrangement,
                            transitions:music.director.transitions.history.filter(item=>!audit.historyBaseline.has(item))}; }''')
                    audit = audit_result['calls']
                    observed = {'snapshots':snapshots, **audit_result}
                    done = snapshots and snapshots[-1]['scenario'].get('completed') is True
                    calls = lambda name: [x for x in audit if x['name'] == name]
                    if scenario == 'S1':
                        levels = [x['args'][0] for x in calls('setIntensityLevel')]
                        done = done and all(level in levels for level in range(6)) and not calls('synth.start')
                        done = done and levels.index(0) < levels.index(5) and levels[-1] < 5
                    elif scenario == 'S2':
                        veils = [x['args'][0] for x in calls('pauseVeil')]
                        slots = [x['diagnostics'].get('position',{}).get('absoluteSlot') for x in snapshots]
                        done = done and veils.count(True) >= 6 and veils.count(False) >= 6
                        done = done and all(x['context'] == 'running' and x['playing'] for x in snapshots)
                        done = done and not calls('synth.start') and not calls('synth.stop')
                        switches = calls('pauseVeil')
                        cycles = []
                        for enter,leave in zip(switches,switches[1:]):
                            if not enter['args'][0] or leave['args'][0]:
                                continue
                            held=[x for x in snapshots if enter['audioTime']+.8<=x['audioTime']<leave['audioTime']]
                            resumed=[x for x in snapshots if x['audioTime']>=leave['audioTime']+.6]
                            if not held or not resumed:
                                done=False
                                continue
                            before,after=held[-1],resumed[0]
                            advance=after['diagnostics']['position']['absoluteSlot']-before['diagnostics']['position']['absoluteSlot']
                            cycles.append({'cutoff':before['cutoff'],'wet':before['wet'],'advance':advance,
                                           'resumedCutoff':after['cutoff'],'resumedWet':after['wet']})
                            done = done and abs(before['cutoff']-680)<1 and abs(before['wet']-.65)<.005
                            done = done and advance>0 and after['cutoff']>680 and after['wet']<.05
                        observed['veilCycles']=cycles
                        done = done and len(cycles)>=6
                        done = done and all(isinstance(s,(int,float)) for s in slots) and all(a<=b for a,b in zip(slots,slots[1:])) and slots[-1]>slots[0]
                    elif scenario == 'S3':
                        events = [x['args'][0] for x in calls('emitMusicEvent')]
                        done = done and 'roomClear' in events and 'dropTrigger' in events
                        room = [x for x in audit_result['transitions'] if x['id'] == 'fx.roomClearTail']
                        drop = [x for x in audit_result['transitions'] if x['id'] == 'fx.dropTrigger']
                        done = done and bool(room) and bool(drop) and room[-1]['beat'] % 32 == 0 and drop[-1]['beat'] % 4 == 0
                        done = done and drop[-1]['beat'] >= room[-1]['beat'] + 4 and bool(calls('playEnemyHit'))
                        done = done and snapshots[-1]['audioTime'] >= max(room[-1]['when'],drop[-1]['when'])
                    elif scenario == 'S4':
                        rage = [x['args'][0] for x in calls('setRage')]
                        bosses = [x['args'][0] for x in calls('setBossProfile')]
                        done = done and True in rage and False in rage and len(set(str(x) for x in bosses if x)) >= 3
                        done = done and audit_result['arrangementBefore'] == audit_result['arrangementAfter']
                        profiles=[]
                        for sample in snapshots:
                            profile=sample['diagnostics']['effectiveProfile']
                            if not profiles or profiles[-1]!=profile:
                                profiles.append(profile)
                        observed['actualProfiles']=profiles
                        expected=['boss_calm','boss_rage','boss_calm','boss.crucible','boss.venom','boss.abyssRite']
                        done = done and profiles[-len(expected):]==expected
                        history = audit_result['transitions']
                        pairs = [(riser, drop) for riser in history if riser['id'] == 'fx.4barRiser'
                                 for drop in history if drop['id'] == 'fx.dropTrigger'
                                 and riser.get('end') == drop.get('beat')]
                        observed['riserDropPairs'] = [{'riser':riser,'drop':drop,
                            'landed':snapshots[-1]['audioTime'] >= drop['when']}
                            for riser,drop in pairs]
                        done = done and any(riser['end']-riser['beat'] == 16 and
                            drop['when'] > riser['when'] and snapshots[-1]['audioTime'] >= drop['when']
                            for riser,drop in pairs)
                    check('scenario_' + scenario, bool(done), observed)
                    if scenario == 'S4':
                        page.evaluate('() => window.bgmLab.music.clearBossProfile()')
                if selected_scenarios and 'S3' in selected_scenarios:
                    timing_passed,timing_evidence = verify_timing(page)
                    check('offline_transport_transition_timing',timing_passed,timing_evidence)
            if selected_scenarios:
                report['errors'] += [{'kind':'unhandledrejection','text':s} for s in page.evaluate('() => window.__audioObserver.state.rejections')]
                check('browser_errors', not report['errors'], report['errors'])
                check('required_resources', not report['failedResources'] and not report['httpFailures'],
                      {'failed':report['failedResources'],'http':report['httpFailures']})
                page.evaluate('() => { for(const probe of Object.values(window.__probes)) probe.close(); }')
                page.evaluate('async () => await window.bgmLab.dispose()')
                context.close()
                browser.close()
                return report

            # The four actual production scenes must all produce samples.
            page.evaluate('''() => {const music=window.bgmLab.music;
                music.setAudioMode('synth',{persist:false}); music.setArrangement('layered');
                if (!music.isPlaying()) music.start();}''')
            scenes = []
            for scene in ['sanctuary','combat','boss_calm','boss_rage']:
                page.evaluate('''key => { const music=window.bgmLab.music;
                    if(key==='sanctuary'||key==='combat') music.setSceneMode(key);
                    else {music.setSceneMode('boss'); music.setRage(key==='boss_rage');} }''', scene)
                try:
                    page.wait_for_function('(key) => window.bgmLab.music.getMusicDiagnostics().profileId === key', arg=scene, polling=100, timeout=12000)
                    settled = True
                except Exception:
                    settled = False
                before = page.evaluate('() => window.__probeRead("synth")')
                page.wait_for_timeout(2500 if not args.smoke else 250)
                after = page.evaluate('''() => ({pcm:window.__probeRead('synth'),diag:window.bgmLab.music.getMusicDiagnostics(),status:window.bgmLab.music.getStatus()})''')
                count=after['pcm']['samples']-before['samples']
                power=after['pcm']['rms']**2*after['pcm']['samples']-before['rms']**2*before['samples']
                scenes.append({'scene':scene,'settled':settled,'samples':count,'rms':(max(0,power)/count)**.5 if count else None,
                               'diagnostics':after['diag'],'status':after['status']})
            report['evidence']['scenes'] = scenes
            check('four_scenes_non_silent', all(x['settled'] and x['samples'] and x['rms'] is not None and x['rms'] > 1e-6
                  and x['status'].get('canonicalStemKey') == x['scene'] and x['diagnostics'].get('profileId') == x['scene'] for x in scenes), scenes)

            # Hybrid takeover is measured while the real MP3 is active, at an isolated
            # synth output tap. Role counters come from live engine diagnostics.
            page.evaluate('''async () => {
                const {music,sm}=window.bgmLab;
                music.setAudioMode('hybrid', {persist:false}); music.setArrangement('auto');
                music.setSceneMode('combat');
                const manifest=await (await fetch('/assets/audio/manifest.json')).json();
                for(const entry of [...Object.values(manifest.stems||{}),...Object.values(manifest.bossThemes||{})]) {
                    if(entry.url && !entry.url.startsWith('/') && !entry.url.startsWith('http:') && !entry.url.startsWith('https:')) entry.url='/'+entry.url;
                }
                await music.loadManifest({...manifest, loaded:true});
                if (!music.isPlaying()) music.start();
                window.__synthStarts=0;
                const original=music.synth.start.bind(music.synth);
                music.synth.start=(...args)=>{if(!music.synth.isPlaying()) window.__synthStarts++; return original(...args);};
            }''')
            try:
                page.wait_for_function('''() => {
                    const music=window.bgmLab.music, status=music.getStatus();
                    return status.stems?.isStemActive && status.stems.activeScene==='combat' &&
                        music.getMusicDiagnostics().profileId==='combat' && Math.abs(window.bgmLab.synth.mix.overlay.gain.value-.035)<=.001;
                }''', polling=100, timeout=15000)
            except Exception:
                report['evidence']['hybridTakeoverTimeout']=page.evaluate('''() => ({status:window.bgmLab.music.getStatus(),
                    diagnostics:window.bgmLab.music.getMusicDiagnostics(),overlay:window.bgmLab.synth.mix.overlay.gain.value,
                    context:window.bgmLab.sm.ctx.state})''')
                save()
                raise
            page.wait_for_timeout(800)
            level_data = []
            for level in range(6):
                before = page.evaluate('() => window.__probeRead("overlay")')
                level_start=page.evaluate('''(level) => {const lab=window.bgmLab;
                    lab.music.setIntensityLevel(level,{immediate:true});return lab.sm.ctx.currentTime;}''', level)
                role_peaks = {}
                for sample in range(10 if not args.smoke else 1):
                    page.wait_for_timeout(500 if not args.smoke else 250)
                    roles = page.evaluate('() => window.bgmLab.music.getMusicDiagnostics().roles') or {}
                    for name, value in roles.items():
                        if isinstance(value, (int,float)):
                            role_peaks[name] = max(value, role_peaks.get(name, 0))
                after = page.evaluate('''() => ({pcm:window.__probeRead('overlay'),
                    diag:window.bgmLab.music.getMusicDiagnostics(), status:window.bgmLab.music.getStatus(),
                    connected:window.__audioObserver.connected(window.bgmLab.synth.mix.overlay,window.bgmLab.sm.bgmGain),
                    synthStarts:window.__synthStarts,windowEnd:window.bgmLab.sm.ctx.currentTime})''')
                scheduled=page.evaluate('''({start,end}) => window.__traceEvents.filter(event => event.kind==='music-note' &&
                    event.time>=start+.12 && event.time<end)''',{'start':level_start,'end':after['windowEnd']})
                count = after['pcm']['samples'] - before['samples']
                total_after = after['pcm']['rms'] ** 2 * after['pcm']['samples']
                total_before = before['rms'] ** 2 * before['samples']
                after['windowRms'] = ((max(0, total_after-total_before) / count) ** .5) if count else None
                after['windowSamples'] = count
                after['requestedLevel'] = level
                after['rolePeaks'] = role_peaks
                after['scheduledVoices']=scheduled
                after['windowStart']=level_start
                after['windowStartBeat']=page.evaluate('(time) => window.bgmLab.music.transport.beatAtTime(time)',level_start)
                after['windowEndBeat']=after['diag']['position']['beat']
                after['measuredBeats']=(after['windowEnd']-level_start-.12)*after['diag']['position']['bpm']/60
                level_data.append(after)
            report['evidence']['hybridLevels'] = level_data
            takeover = all(x['status'].get('stems', {}).get('isStemActive') for x in level_data)
            check('hybrid_mp3_takeover', takeover, [x['status'] for x in level_data])
            check('hybrid_live_overlay', all(x['windowSamples'] and x['windowRms'] is not None and x['windowRms'] > 1e-6 and x['connected'] for x in level_data),
                  [x['windowRms'] for x in level_data])
            check('levels_do_not_restart_synth', all(x['synthStarts'] == 0 for x in level_data),
                  [x['synthStarts'] for x in level_data])
            if args.smoke:
                report['insufficient'].append('Adjacent intensity levels need complete windows for audible role/density comparison')
            else:
                role_sets = [set(event.get('part') or event.get('role') for event in x['scheduledVoices']
                                 if event.get('part') or event.get('role'))
                             for x in level_data]
                distinct = sum(1 for a,b in zip(role_sets,role_sets[1:]) if len(b)>len(a) and b-a)
                check('five_role_increases', distinct == 5 and all(x['measuredBeats']>=4 for x in level_data),
                      {'roleSets':[sorted(s) for s in role_sets], 'increases':distinct,
                       'roleCounts':[len(s) for s in role_sets],
                       'measuredBeats':[x['measuredBeats'] for x in level_data]})

                # Compare actual overlay windows at the same eight-bar phase. The
                # earlier consecutive windows are retained above, not interpreted
                # as a controlled level comparison.
                phase_compare = page.evaluate('''async () => {
                    const {music,sm,synth}=window.bgmLab, ctx=sm.ctx, transport=music.transport;
                    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
                    music.setIntensityLevel(0,{immediate:true});
                    // Use the rendering thread's sample index, not delivery times of
                    // ScriptProcessor callbacks. The two four-beat windows are eight bars apart.
                    function registerMeter() {
                        class PhaseMeter extends AudioWorkletProcessor {
                            constructor(options) {
                                super();
                                this.windows=options.processorOptions.windows;
                            }
                            process([input]) {
                                const left=input[0], right=input[1]||left;
                                for(const w of this.windows) {
                                    if(!left || currentFrame>=w.last || currentFrame+left.length<=w.first) continue;
                                    for(let i=Math.max(0,w.first-currentFrame);i<Math.min(left.length,w.last-currentFrame);i++) {
                                        const a=left[i], b=right[i];
                                        w.frames++;
                                        w.power+=(a*a+b*b)/2;
                                        w.peak=Math.max(w.peak,Math.abs(a),Math.abs(b));
                                    }
                                }
                                if(currentFrame<this.windows[1].last) return true;
                                this.port.postMessage(this.windows);
                                return false;
                            }
                        }
                        registerProcessor('ea-phase-meter',PhaseMeter);
                    }
                    const url=URL.createObjectURL(new Blob(['('+registerMeter.toString()+')()'],{type:'text/javascript'}));
                    try {await ctx.audioWorklet.addModule(url);} finally {URL.revokeObjectURL(url);}
                    // Both suspended and darkStable use chord 0 on these bars.
                    let bar=Math.ceil((transport.beatAtTime(ctx.currentTime)+1)/4)+2;
                    while(![0,4,6].includes(bar%8)) bar++;
                    const firstBeat=bar*4;
                    const windows=[0,1].map((level,index)=>{
                        const startBeat=firstBeat+index*32, endBeat=startBeat+4;
                        return {level,startBeat,endBeat,startTime:transport.timeAtBeat(startBeat),
                            endTime:transport.timeAtBeat(endBeat),frames:0,power:0,peak:0,
                            first:Math.ceil(transport.timeAtBeat(startBeat)*ctx.sampleRate),
                            last:Math.ceil(transport.timeAtBeat(endBeat)*ctx.sampleRate)};
                    });
                    const processor=new AudioWorkletNode(ctx,'ea-phase-meter',{processorOptions:{windows}});
                    const mute=ctx.createGain();
                    mute.gain.value=0;
                    const measured=new Promise(resolve=>{processor.port.onmessage=event=>resolve(event.data);});
                    synth.mix.overlay.connect(processor);processor.connect(mute);mute.connect(ctx.destination);
                    while(ctx.currentTime<windows[0].endTime) await sleep(15);
                    const levelChangeTime=ctx.currentTime;
                    music.setIntensityLevel(1,{immediate:true});
                    const captured=await Promise.race([measured,sleep(25000).then(()=>null)]);
                    synth.mix.overlay.disconnect(processor);processor.disconnect();mute.disconnect();
                    if(!captured) throw Error('No complete same-phase overlay capture');
                    windows.splice(0,windows.length,...captured);
                    for(const sample of windows) {
                        sample.rms=Math.sqrt(sample.power/Math.max(1,sample.frames));
                        sample.expectedFrames=sample.last-sample.first;
                        sample.notes=window.__traceEvents.filter(event=>event.kind==='music-note' &&
                            event.time>=sample.startTime && event.time<sample.endTime);
                        sample.parts=[...new Set(sample.notes.map(event=>event.part||event.role).filter(Boolean))].sort();
                        delete sample.power;
                    }
                    return {windows,levelChangeTime,sampleRate:ctx.sampleRate,
                        profile:music.getMusicDiagnostics().profileId,traceOverflow:window.__traceEventsOverflow};
                }''')
                report['evidence']['samePhaseOverlay'] = phase_compare
                pair = phase_compare['windows']
                check('same_phase_level_0_1_overlay', len(pair)==2 and phase_compare['traceOverflow']==0 and
                    all(w['frames']==w['expectedFrames']>0 and w['rms']>1e-6 for w in pair) and
                    set(pair[0]['parts']) < set(pair[1]['parts']) and {'kick','pluck'} <= set(pair[1]['parts']) and
                    all(w['endBeat']-w['startBeat']==4 and w['startBeat']%4==0 for w in pair) and
                    pair[0]['startBeat']%32 == pair[1]['startBeat']%32 and
                    phase_compare['levelChangeTime'] < pair[1]['startTime'],
                    {'windows':pair,'levelChangeTime':phase_compare['levelChangeTime'],
                     'uncontrolledPreviousWindows':[{'rms':item['windowRms'],
                         'startBeat':item['windowStartBeat'],'endBeat':item['windowEndBeat'],
                         'notes':len(item['scheduledVoices']),'parts':sorted(roles)}
                         for item,roles in zip(level_data[:2],role_sets[:2])],
                     'samePhaseRatio':pair[1]['rms']/pair[0]['rms'] if pair[0]['rms'] else None})

            # The production SFX entry contributes one observation per logical hit.
            guard_results = page.evaluate('''async () => {
                const {music,sm}=window.bgmLab, results=[];
                music.setIntensityLevel(5,{immediate:true});
                for (const [count,target] of [[4,-1.5],[7,-3],[12,-4.5]]) {
                    await new Promise(r=>setTimeout(r,700));
                    let last=0;
                    for(let i=0;i<count;i++) {
                        last=performance.now();
                        sm.playEnemyHit('pyro',{x:20,width:390,isCrit:true});
                        if(i+1<count) await new Promise(r=>setTimeout(r,8));
                    }
                    let db=music.getMusicDiagnostics().guard?.db;
                    while((!Number.isFinite(db)||db>target) && performance.now()-last<25) {
                        await new Promise(r=>setTimeout(r,2)); db=music.getMusicDiagnostics().guard?.db;
                    }
                    results.push({count,target,db,latencyMs:performance.now()-last});
                }
                return results;
            }''')
            check('transient_guard_thresholds', all(isinstance(x['db'],(int,float)) and abs(x['db']-x['target'])<=1e-6
                  and x['latencyMs']<=25 for x in guard_results), guard_results)

            # The identical production SFX call is captured at the SFX bus in
            # each state, before that bus is combined with changing music.
            guard_sfx = page.evaluate('''async () => {
                const {music,sm}=window.bgmLab, ctx=sm.ctx, guard=music.guard;
                const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
                const processor=ctx.createScriptProcessor(2048,2,2), mute=ctx.createGain();
                mute.gain.value=0;sm.sfxGain.connect(processor);processor.connect(mute);mute.connect(ctx.destination);
                let capture=null;
                processor.onaudioprocess=event=>{
                    if(!capture) return;
                    const left=event.inputBuffer.getChannelData(0);
                    const right=event.inputBuffer.numberOfChannels>1?event.inputBuffer.getChannelData(1):left;
                    for(let i=0;i<left.length;i++) {
                        capture.peak=Math.max(capture.peak,Math.abs(left[i]),Math.abs(right[i]));
                        capture.samples++;
                    }
                };
                const results=[];
                for(const [count,target] of [[0,0],[4,-1.5],[7,-3],[12,-4.5]]) {
                    guard.reset();await sleep(700);
                    for(let i=0;i<count;i++) guard.observe({id:'sfx-ab-'+count+'-'+i,type:'collision',when:ctx.currentTime});
                    const state=guard.state.db;
                    capture={count,target,guardDb:state,peak:0,samples:0};
                    sm.playTone(700,'sine',.2,.3);
                    await sleep(500);results.push(capture);capture=null;
                }
                sm.sfxGain.disconnect(processor);processor.disconnect();mute.disconnect();guard.reset();
                return {input:{method:'playTone',frequency:700,type:'sine',volume:.2,duration:.3},results};
            }''')
            before_sfx = guard_sfx['results'][0]
            for result in guard_sfx['results']:
                result['deltaDb'] = (20*math.log10(result['peak']/before_sfx['peak'])
                    if before_sfx['peak']>0 and result['peak']>0 else None)
            report['evidence']['guardSfxAB'] = guard_sfx
            check('guard_same_input_sfx_peak', len(guard_sfx['results'])==4 and
                  all(item['guardDb']==item['target'] and item['samples']>0 and item['peak']>1e-6 and
                      item['deltaDb'] is not None and abs(item['deltaDb'])<=.1 for item in guard_sfx['results']), guard_sfx)

            if args.regression:
                page.evaluate('() => { for(const trace of Object.values(window.__traces)) trace.close(); }')
                page.evaluate('() => { for(const probe of Object.values(window.__probes)) probe.close(); }')
                run_lifecycle_check(page, check, report, 2)
                page.evaluate('async () => await window.__life.sm.ctx.close()')
                report['errors'] += [{'kind':'unhandledrejection','text':s} for s in page.evaluate('() => window.__audioObserver.state.rejections')]
                check('browser_errors', not report['errors'], report['errors'])
                check('required_resources', not report['failedResources'] and not report['httpFailures'],
                      {'failed':report['failedResources'],'http':report['httpFailures']})
                report['scope'] = 'Short regression only; endurance and continuous PCM classification are not run.'
                context.close(); browser.close()
                return report

            # Device suspension is distinct from the gameplay veil.
            suspended = page.evaluate('''async () => {
                const {sm,music}=window.bgmLab;
                const before=window.__audioObserver.state.suspendedCreations.length;
                await sm.ctx.suspend(); await new Promise(r=>setTimeout(r,500));
                const during=window.__audioObserver.state.suspendedCreations.length-before;
                const state=sm.ctx.state; await sm.ctx.resume();
                return {state,during,resumed:sm.ctx.state,diagnostics:music.getMusicDiagnostics()};
            }''')
            check('device_suspend_resume', suspended['state'] == 'suspended' and suspended['resumed'] == 'running' and suspended['during'] == 0, suspended)
            # A real second tab backgrounds the measured page without inventing a visibility event.
            page.evaluate('''() => {
                window.__visibilityEvidence=[]; window.__focusEvidence=[];
                document.addEventListener('visibilitychange',()=>window.__visibilityEvidence.push({
                    state:document.visibilityState,time:window.bgmLab.sm.ctx.currentTime,
                    slot:window.bgmLab.music.getMusicDiagnostics().position.absoluteSlot}));
                for(const kind of ['blur','focus']) window.addEventListener(kind,()=>window.__focusEvidence.push({
                    kind,focused:document.hasFocus(),visibility:document.visibilityState,time:window.bgmLab.sm.ctx.currentTime,
                    slot:window.bgmLab.music.getMusicDiagnostics().position.absoluteSlot}));
            }''')
            before_background = page.evaluate('() => ({t:window.bgmLab.sm.ctx.currentTime,slot:window.bgmLab.music.getMusicDiagnostics().position.absoluteSlot,focus:document.hasFocus()})')
            other = context.new_page()
            other.goto('about:blank')
            lifecycle_cdp = context.new_cdp_session(page)
            other_cdp = context.new_cdp_session(other)
            lifecycle_cdp.send('Emulation.setFocusEmulationEnabled', {'enabled':False})
            original_target = lifecycle_cdp.send('Target.getTargetInfo')['targetInfo']['targetId']
            other_target = other_cdp.send('Target.getTargetInfo')['targetInfo']['targetId']
            lifecycle_cdp.send('Target.activateTarget', {'targetId':other_target})
            other.bring_to_front()
            page.wait_for_timeout(2000)
            hidden = page.evaluate('() => document.visibilityState')
            after_background = page.evaluate('() => ({t:window.bgmLab.sm.ctx.currentTime,slot:window.bgmLab.music.getMusicDiagnostics().position.absoluteSlot,focus:document.hasFocus()})')
            lifecycle_cdp.send('Target.activateTarget', {'targetId':original_target})
            page.bring_to_front()
            other.close()
            focus_returned = page.evaluate('() => document.hasFocus()')
            freeze_before = page.evaluate('''() => ({time:window.bgmLab.sm.ctx.currentTime,
                position:window.bgmLab.music.getMusicDiagnostics().position.absoluteSlot})''')
            lifecycle_cdp.send('Page.setWebLifecycleState', {'state':'frozen'})
            time.sleep(2)
            lifecycle_cdp.send('Page.setWebLifecycleState', {'state':'active'})
            page.wait_for_timeout(500)
            freeze_after = page.evaluate('''() => ({state:window.bgmLab.sm.ctx.state,time:window.bgmLab.sm.ctx.currentTime,
                position:window.bgmLab.music.getMusicDiagnostics().position.absoluteSlot,
                visibility:document.visibilityState, diagnostics:window.bgmLab.music.getMusicDiagnostics()})''')
            check('lifecycle_freeze_resume', freeze_after['state']=='running' and freeze_after['time']>=freeze_before['time'] and
                  freeze_after['position']>=freeze_before['position'], {'before':freeze_before,'after':freeze_after,
                  'method':'CDP frozen/active, not a hidden visibility change'})
            visibility_events = page.evaluate('() => window.__visibilityEvidence')
            focus_events = page.evaluate('() => window.__focusEvidence')
            hidden_events = [event for event in visibility_events if event['state']=='hidden']
            resumed_events = [event for event in visibility_events if event['state']=='visible']
            blur = [event for event in focus_events if event['kind']=='blur' and not event['focused']]
            focus = [event for event in focus_events if event['kind']=='focus' and event['focused']]
            check('background_unfocus_resume', before_background['focus'] and not after_background['focus'] and focus_returned and
                  bool(blur) and bool(focus) and after_background['t'] > before_background['t'] and
                  after_background['slot'] > before_background['slot'],
                  {'before':before_background,'background':after_background,'focusReturned':focus_returned,
                   'focusEvents':focus_events,'visibilityDuring':hidden,'visibilityEvents':visibility_events})
            report['evidence']['hiddenVisibility'] = {'observed':hidden == 'hidden' or bool(hidden_events),
                'events':visibility_events,'resumedEvents':resumed_events}

            # The same uninterrupted oscillator and production bus are captured
            # first without operations, then through the real controls, without drums.
            fixed_tone = page.evaluate('''async () => {
                const {music,sm,synth}=window.bgmLab, ctx=sm.ctx;
                music.setArrangement('layered'); music.stop();
                await new Promise(r=>setTimeout(r,3200));
                music.setSceneMode('combat'); music.pauseVeil(false);
                music.setPlayerDanger(0); music.releaseCeremonyDuck('fixed-tone');
                const source=ctx.createOscillator(), gain=ctx.createGain();
                source.type='sine'; source.frequency.value=440;
                gain.gain.setValueAtTime(0,ctx.currentTime);
                gain.gain.linearRampToValueAtTime(.5,ctx.currentTime+.12);
                source.connect(gain); gain.connect(synth.mix.fixed); source.start();
                const node=sm.masterLimiter || sm.compressor, trace=window.__traceFactory(node,'fixed-tone');
                await new Promise(r=>setTimeout(r,1600));
                async function capture(operations) {
                    const first=trace.marks.length;
                    const actions=[
                        ()=>music.pauseVeil(true), ()=>music.pauseVeil(false),
                        ()=>music.setSceneMode('boss'),
                        ()=>{music.setPlayerDanger(.85); music.acquireCeremonyDuck('fixed-tone',{targetGain:.55,cutoffHz:2400});},
                        ()=>{music.setPlayerDanger(0); music.releaseCeremonyDuck('fixed-tone');},
                        ()=>music.setSceneMode('combat')];
                    for(let i=0;i<actions.length;i++) {
                        await new Promise(r=>setTimeout(r,900));
                        trace.mark(operations?'operation':'reference',{operation:i});
                        if(operations) actions[i]();
                    }
                    const deadline=performance.now()+3000;
                    while(trace.marks.slice(first).some(mark=>mark.status==='pending') && performance.now()<deadline)
                        await new Promise(r=>setTimeout(r,20));
                    return trace.marks.slice(first);
                }
                const reference=await capture(false);
                const operated=await capture(true);
                const clockEvidence={events:trace.state.clockEvents,overflow:trace.state.clockOverflow};
                trace.close();
                gain.gain.setTargetAtTime(0,ctx.currentTime,.04);
                await new Promise(r=>setTimeout(r,700));
                source.stop(); source.disconnect(); gain.disconnect();
                return {signal:'continuous 440 Hz sine, identical oscillator and graph, no percussion', seed:'not applicable to a deterministic oscillator',
                    sampleRate:ctx.sampleRate, reference, operated,clockEvidence};
            }''')
            report['evidence']['fixedToneControl'] = fixed_tone
            fixed_marks = fixed_tone['reference']+fixed_tone['operated']
            fixed_clock=inspect_clock_evidence(fixed_tone['clockEvidence'],fixed_tone['sampleRate'])
            fixed_valid = sum(mark['kind']=='reference' for mark in fixed_tone['reference'])==6 and sum(mark['kind']=='operation' for mark in fixed_tone['operated'])==6
            for mark in fixed_marks:
                raw = base64.b64decode(mark.get('pcmBase64',''),validate=True)
                values = [value[0] for value in struct.iter_unpack('<f',raw)]
                signal_rms = math.sqrt(sum(value*value for value in values)/max(1,len(values)))
                fixed_valid = fixed_valid and len(raw)==mark.get('frames',0)*24 and signal_rms>1e-6 and mark['status']=='no_candidate'
                verify_clock_overlap(raw,mark,6,fixed_tone['clockEvidence'],
                    {item['id'] for item in fixed_clock['events'] if item['result']=='PASS' and not item['synthetic']})
            fixed_valid = fixed_valid and fixed_clock['result']=='PASS' and not inspect_sequential_marks(fixed_marks,fixed_tone['clockEvidence'])
            check('fixed_tone_no_percussion', fixed_valid, fixed_tone)

            readings = page.evaluate('() => ({synth:window.__probeRead("synth"), master:window.__probeRead("master")})')
            main_monitors=page.evaluate('async () => await window.__traceMonitorEvidence()')
            main_clock_initial=page.evaluate('() => window.__traceClockEvidence()')
            main_clock_findings={key:inspect_clock_evidence(record,initial['sampleRate']) for key,record in main_clock_initial.items()}
            report['evidence']['pcm'] = readings
            report['evidence']['functionalWorkletPcm']=main_monitors
            check('pcm_non_silent', all(v['samples'] > 0 and math.sqrt(v['sumSquares']/v['samples']) > 1e-6 and
                  v['nonfinite'] == 0 for v in main_monitors.values()), main_monitors)
            check('functional_pcm_continuity', all(v['result']=='PASS' for v in main_clock_findings.values()),
                  {'workletClockWitness':main_clock_findings,
                   'scriptProcessorTimingGapCounts':{key:len(value['timingGaps']) for key,value in readings.items()}})
            check('dangerous_correlation_windows', all(v['effectiveWindows'] > 0 and v['dangerousWindows'] == 0 for v in main_monitors.values()), main_monitors)
            check('sample_clipping', all(v['clipped'] == 0 for v in main_monitors.values()), main_monitors)
            if any(v['candidateCount'] for v in readings.values()):
                report['insufficient'].append('Continuous music candidate peaks require onset-matched control and residual classification')
            else:
                check('continuous_click_screen', True, 'No candidate across the captured signal at either probe')
            report['evidence']['truePeakMethod'] = 'Sample peak only; 4x reconstructed true peak is measured by the independent DSP test.'
            main_trace_summary = {}
            main_planned_events = {'events':[],'overflow':0}
            main_clock_records = {}
            main_window_records = {}
            if is_capture:
                page.evaluate('''() => {window.bgmLab.music.stop();for(const restore of window.__restoreTraceControls) restore();
                    const cutoff=window.bgmLab.sm.ctx.currentTime+.1;for(const trace of Object.values(window.__traces)) trace.finish(cutoff);}''')
                page.wait_for_timeout(3200)
                try:
                    page.wait_for_function('''() => window.__pendingTraceDeliveries===0 &&
                        Object.values(window.__traces).every(trace=>trace.marks.every(mark=>mark.status!=="pending" && mark.delivery!=="pending"))''',timeout=30000)
                except Exception:
                    pass
                main_metadata=page.evaluate('() => window.__traceEvidence()')
                main_overflow=page.evaluate('() => Object.fromEntries(Object.entries(window.__traces).map(([key,trace])=>[key,trace.state.overflow]))')
                main_clock_records={'main_'+key:value for key,value in page.evaluate('() => window.__traceClockEvidence()').items()}
                main_window_records={'main_'+key:value for key,value in page.evaluate('() => window.__traceWindowEvidence()').items()}
                final_main_readings=page.evaluate('() => ({synth:window.__probeRead("synth"),master:window.__probeRead("master")})')
                report['evidence']['functionalFinalPcm']=final_main_readings
                main_planned_events=page.evaluate('() => ({events:window.__traceEvents,overflow:window.__traceEventsOverflow})')
                trace_sink.flush()
                for key,marks in main_metadata.items():
                    lane='main_'+key
                    clock=inspect_clock_evidence(main_clock_records[lane],report['evidence']['probeCalibration']['sampleRate'])
                    main_trace_summary[lane]={'marks':len(marks),
                        'pending':sum(mark['status']=='pending' or mark.get('delivery')=='pending' for mark in marks),
                        'windowLost':sum(mark['status']=='window_lost' for mark in marks),
                        'deliveryFailed':sum(mark.get('delivery')=='failed' for mark in marks),
                        'pcmPresent':all(mark.get('delivery')=='persisted' for mark in marks if mark['status'] in ('no_candidate','review_required')),
                        'clockContinuity':clock,
                        'mappingSummary':summarize_mappings(marks),
                        'mappingIssues':inspect_sequential_marks(marks,main_clock_records[lane]),
                        'overflow':main_overflow[key], 'written':trace_sink.counts[lane]}
                check('functional_pcm_trace', all(v['marks']>0 and not v['pending'] and not v['windowLost'] and
                      not v['deliveryFailed'] and v['pcmPresent'] and v['written']==v['marks'] and
                      v['clockContinuity']['result']=='PASS' and not v['mappingIssues'] and not v['overflow'] and
                      not any(event['synthetic'] for event in v['clockContinuity']['events']) for v in main_trace_summary.values())
                      and main_planned_events['overflow']==0,main_trace_summary)
                main_coverage={key:inspect_continuous_coverage(final_main_readings[key],main_metadata[key],
                    main_window_records['main_'+key],initial['sampleRate']) for key in ('synth','master')}
                check('functional_candidate_coverage',all(item['result']=='PASS' for item in main_coverage.values()),main_coverage)
            page.evaluate('() => { for(const trace of Object.values(window.__traces)) trace.close(); }')
            page.evaluate('() => { for(const probe of Object.values(window.__probes)) probe.close(); }')
            if args.functional_only:
                report['evidence']['operationPcm']={'format':'little-endian interleaved float32, output L/R, limiter input L/R, source L/R, base64',
                    'windowSeconds':[-.08,.08], 'analysisRadiusSeconds':.053,
                    'timing':'PCM in callback order, anchored to the first currentFrame; reported frame deviations and adjacent signal/witness blocks are retained',
                    'plannedEventsByLane':{'main_synth':main_planned_events,'main_master':main_planned_events},
                    'clockEventsByLane':main_clock_records,'captureWindowByLane':main_window_records,
                    'chunks':trace_sink.chunks,'counts':trace_sink.counts}
                report['errors'] += [{'kind':'unhandledrejection','text':s} for s in page.evaluate('() => window.__audioObserver.state.rejections')]
                check('browser_errors',not report['errors'],report['errors'])
                check('required_resources',not report['failedResources'] and not report['httpFailures'],
                      {'failed':report['failedResources'],'http':report['httpFailures']})
                page.evaluate('async () => await window.bgmLab.dispose()')
                context.close();browser.close()
                return report

            # Rebuild on one SoundManager/context. The observer independently tracks
            # source state and graph edges per generation, including feedback loops.
            cycles = 2 if args.smoke else args.lifecycles
            run_lifecycle_check(page, check, report, cycles)
            if not args.smoke:
                budgets = page.evaluate('''async () => {
                    const {sm,MusicEngine,HybridMusicController}=window.__life, results=[], observer=window.__audioObserver;
                    let group=1000;
                    for(const quality of ['high','medium','low']) {
                        observer.begin(group);
                        const synth=new MusicEngine(sm,{quality}), music=new HybridMusicController(sm,synth);
                        sm.music=music; await music.ready;
                        music.setAudioMode('synth',{persist:false}); music.setArrangement('layered');
                        music.setSceneMode('boss'); music.setIntensityLevel(5,{immediate:true}); music.start();
                        observer.begin(0);
                        const samples=[], observed=[];
                        for(let i=0;i<30;i++) {
                            await new Promise(r=>setTimeout(r,200));
                            samples.push(music.getMusicDiagnostics());
                            const snapshot=observer.snapshot(group);
                            observed.push({nodes:snapshot.residual.length,
                                oscillators:snapshot.runningSources.filter(s=>s.kind==='Oscillator').length,
                                buffers:snapshot.runningSources.filter(s=>s.kind==='BufferSource').length});
                        }
                        observer.begin(group);
                        await music.dispose();
                        observer.begin(0);
                        await new Promise(r=>setTimeout(r,3000));
                        results.push({quality,samples,observed,postDispose:music.getMusicDiagnostics(),shared:synth.ctx===sm.ctx});
                        group++;
                    }
                    return results;
                }''')
                limits = {'high':(360,84,18),'medium':(260,64,12),'low':(180,44,8)}
                budget_summary = []
                for test in budgets:
                    maximum = {'nodes':max(s.get('peakNodes',0) for s in test['samples']),
                               'oscillators':max(s.get('peakActiveOscillators',0) for s in test['samples']),
                               'buffers':max(s.get('peakBuffers',0) for s in test['samples'])}
                    independent = {key:max(s[key] for s in test['observed']) for key in ('nodes','oscillators','buffers')}
                    limit = limits[test['quality']]
                    ok = (test['shared'] and len(test['samples']) == 30 and maximum['oscillators'] > 0 and
                          independent['oscillators'] > 0 and maximum['nodes'] <= limit[0] and maximum['oscillators'] <= limit[1] and
                          maximum['buffers'] <= limit[2] and independent['nodes'] <= limit[0] and
                          independent['oscillators'] <= limit[1] and independent['buffers'] <= limit[2])
                    budget_summary.append({'quality':test['quality'],'pass':ok,'maximum':maximum,'independent':independent,'limits':limit})
                report['evidence']['qualityBudgets'] = budgets
                check('quality_budgets', all(x['pass'] for x in budget_summary), budget_summary)
            sfx = page.evaluate('''async () => {
                const sm=window.__life.sm, ctx=sm.ctx, analyzer=ctx.createAnalyser();
                sm.sfxGain.connect(analyzer); sm.playTone(700,'sine',.2,.3);
                await new Promise(r=>setTimeout(r,120)); const samples=new Float32Array(analyzer.fftSize);
                analyzer.getFloatTimeDomainData(samples); sm.sfxGain.disconnect(analyzer);
                const peak=Math.max(...samples.map(Math.abs)); analyzer.disconnect();
                return {state:ctx.state,peak};
            }''')
            check('shared_context_sfx_after_dispose', sfx['state'] == 'running' and sfx['peak'] > 1e-6, sfx)
            if not args.smoke:
                deadline = time.monotonic() + args.minutes * 60 + 60
                while time.monotonic() < deadline:
                    progress = stress_page.evaluate('''() => {
                        const {events,...switchCounts}=window.__stressSwitchProbe.snapshot();
                        return {finished:window.__stress.finished, requestedSwitches:window.__stress.requestedSwitches,
                            switchEvidence:switchCounts, steps:window.__stress.steps, rises:window.__stress.rises,
                            pauseCycles:window.__stress.pauseCycles, bursts:window.__stress.bursts,
                            schedulerFaults:window.__stress.schedulerFaults};
                    }''')
                    report['progress'] = progress
                    # Do not rewrite the multi-megabyte PCM evidence every
                    # 15 seconds while Playwright is receiving fresh samples.
                    report_path.with_suffix('.progress.json').write_text(json.dumps(progress),encoding='utf-8')
                    print('[BGM stress] ' + json.dumps(progress), file=sys.stderr, flush=True)
                    if progress['finished']:
                        break
                    stress_page.wait_for_timeout(15000)
                stress = stress_page.evaluate('() => window.__stress')
                stress_final = stress.pop('finalDiagnostics', {})
                report['evidence']['stress'] = stress
                switch_evidence = stress.get('switchEvidence',{})
                switch_evidence['required']=max(240,args.switches)
                switch_assessment=assess_switch_evidence(switch_evidence,switch_evidence['required'])
                check('endurance', stress['finished'] and args.minutes >= 30 and
                      switch_assessment['result']=='PASS' and
                      switch_evidence.get('requested') == stress['requestedSwitches'] and
                      stress['rises'] >= 20 and stress['pauseCycles'] >= 40 and stress['bursts'] >= 100
                      and stress['hiddenSamples'] == 0 and not stress['errors'],
                      {**{k:v for k,v in stress.items() if k not in ('samples','errors','switchEvidence')},
                       'switchAssessment':switch_assessment})
                samples = stress['samples']
                check('scheduler_counters', bool(samples) and stress['schedulerFaults'] == 0 and
                      stress_final.get('lateSlots') == 0 and stress_final.get('duplicateSlots') == 0,
                      {'samples':len(samples),'faults':stress['schedulerFaults'],'last':samples[-1] if samples else None,'final':stress_final})
                stress_page.wait_for_timeout(3200)
                try:
                    stress_page.wait_for_function('''() => window.__pendingTraceDeliveries===0 &&
                        Object.values(window.__traces).every(trace=>trace.marks.every(mark=>mark.status!=="pending" && mark.delivery!=="pending"))''', timeout=30000)
                except Exception:
                    pass
                stress_pcm = stress_page.evaluate('() => ({synth:window.__probeRead("synth"),master:window.__probeRead("master")})')
                stress_monitors=stress_page.evaluate('async () => await window.__traceMonitorEvidence()')
                report['evidence']['stressPcm'] = stress_pcm
                report['evidence']['stressWorkletPcm']=stress_monitors
                operation_pcm = stress_page.evaluate('() => window.__traceEvidence()')
                trace_overflow = stress_page.evaluate('() => Object.fromEntries(Object.entries(window.__traces).map(([key,trace])=>[key,trace.state.overflow]))')
                clock_records = stress_page.evaluate('() => window.__traceClockEvidence()')
                window_records = stress_page.evaluate('() => window.__traceWindowEvidence()')
                planned_events = stress_page.evaluate('() => ({events:window.__traceEvents,overflow:window.__traceEventsOverflow})')
                trace_sink.flush()
                report['evidence']['operationPcm'] = {'format':'little-endian interleaved float32, output L/R, limiter input L/R, source L/R, base64',
                    'windowSeconds':[-.08,.08], 'analysisRadiusSeconds':.053,
                    'timing':'PCM in callback order, anchored to the first currentFrame; reported frame deviations and adjacent signal/witness blocks are retained',
                    'plannedEventsByLane':{'synth':planned_events,'master':planned_events,
                        'main_synth':main_planned_events,'main_master':main_planned_events},
                    'clockEventsByLane':{**clock_records,**main_clock_records},
                    'captureWindowByLane':{**window_records,**main_window_records},
                    'chunks':trace_sink.chunks, 'counts':trace_sink.counts}
                trace_summary={}
                for key,marks in operation_pcm.items():
                    counts={status:sum(mark['status']==status for mark in marks) for status in ('pending','window_lost','no_candidate','review_required')}
                    trace_summary[key]={'marks':len(marks),'status':counts,
                        'pcmPresent':all(mark.get('delivery')=='persisted' for mark in marks if mark['status'] in ('no_candidate','review_required')),
                        'clockContinuity':inspect_clock_evidence(clock_records[key],report['evidence']['stressProbeCalibration']['sampleRate']),
                        'mappingSummary':summarize_mappings(marks),
                        'mappingIssues':inspect_sequential_marks(marks,clock_records[key]),
                        'overflow':max(trace_overflow[key],max((mark.get('overflow',0) for mark in marks),default=0))}
                check('operation_pcm_trace', all(v['marks']>0 and not v['status']['pending'] and not v['status']['window_lost']
                      and v['pcmPresent'] and trace_sink.counts[key]==v['marks'] and v['clockContinuity']['result']=='PASS'
                      and not v['mappingIssues'] and not v['overflow'] and
                      not any(event['synthetic'] for event in v['clockContinuity']['events'])
                      for key,v in trace_summary.items())
                      and planned_events['overflow']==0, trace_summary)
                stress_coverage={key:inspect_continuous_coverage(stress_pcm[key],operation_pcm[key],window_records[key],
                    report['evidence']['stressProbeCalibration']['sampleRate']) for key in ('synth','master')}
                check('endurance_candidate_coverage',all(item['result']=='PASS' for item in stress_coverage.values()),stress_coverage)
                check('endurance_pcm', all(v['samples']/v['sampleRate'] >= args.minutes*60 and
                      math.sqrt(v['sumSquares']/v['samples']) > 1e-6 and v['nonfinite'] == 0 and v['clipped'] == 0 and
                      v['effectiveWindows'] > 0 and v['dangerousWindows'] == 0 for v in stress_monitors.values()), stress_monitors)
                if any(v['candidateCount'] for v in stress_pcm.values()):
                    report['insufficient'].append('Endurance music candidate peaks require onset-matched control and residual classification')
                else:
                    check('endurance_click_screen', True, 'No candidate across the endurance signal at either probe')
                report['errors'] += [{'kind':'stress.unhandledrejection','text':s} for s in stress_page.evaluate('() => window.__audioObserver.state.rejections')]
                stress_context.close()
                stress_browser.close()
            report['errors'] += [{'kind':'unhandledrejection','text':s} for s in page.evaluate('() => window.__audioObserver.state.rejections')]
            check('browser_errors', not report['errors'], report['errors'])
            check('required_resources', not report['failedResources'] and not report['httpFailures'],
                  {'failed':report['failedResources'],'http':report['httpFailures']})
            page.evaluate('() => window.__life.sm.ctx.close()')
            context.close()
            browser.close()
    except Exception as error:
        report['errors'].append({'kind':'fatal','text':repr(error)})
        raise
    finally:
        if server:
            server.shutdown()
            server.server_close()
        report['captureFinishedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat()
        report['captureDurationSeconds']=time.monotonic()-PROGRAM_START
        if args.regression:
            report['checks']['regression_under_5_minutes'] = {
                'result':'PASS' if report['captureDurationSeconds'] < 300 else 'FAIL',
                'detail':{'elapsedSeconds':report['captureDurationSeconds'],'limitSeconds':300}}
        report['captureExitCode']=int(bool(report['errors']) or result_requires_failure(report))
        save()
    return report

def adjacent_envelope_ratio(signal, rate, first, last):
    import numpy as np
    one=max(1,round(.001*rate))
    spectrum=np.fft.fft(signal)
    multiplier=np.zeros(len(signal));multiplier[0]=1
    multiplier[1:(len(signal)+1)//2]=2
    if len(signal)%2==0: multiplier[len(signal)//2]=1
    envelope=np.abs(np.fft.ifft(spectrum*multiplier))
    envelope=np.convolve(envelope,np.ones(one)/one,mode='same')
    before=envelope[first:last-one];after=envelope[first+one:last]
    low=np.minimum(before,after);high=np.maximum(before,after)
    if not len(low) or float(np.min(low))<=float(np.max(high))*1e-6:
        return None
    return float(np.max(high/low))

def classify_pair(raw,rate,candidate_count,kind,nearby_events,candidate_offsets=None,mark_time=None,start_frame=None,analysis_radius=.05,channels=4):
    import numpy as np
    data=np.frombuffer(raw,dtype='<f4').reshape(-1,channels).astype(np.float64)
    if not np.isfinite(data).all(): return {'classification':'invalid','reason':'nonfinite PCM'}
    if not candidate_count: return {'classification':'no_candidate'}
    upstream=data[:,2:4].mean(axis=1)
    output=data[:,:2].mean(axis=1)
    center=len(output)//2
    first,last=center-round(analysis_radius*rate),center+round(analysis_radius*rate)
    isolated_candidates=[]
    for channel in (0,1):
        signal=data[:,channel]
        differences=np.diff(signal)
        surrounding=np.concatenate((differences[first-round(.02*rate):first],differences[last:last+round(.02*rate)]))
        noise=float(np.sqrt(np.mean(surrounding*surrounding))) if len(surrounding) else 0
        for index in np.flatnonzero((np.abs(differences[first:last])>=.35) &
                                    (np.abs(differences[first:last])>8*noise))+first:
            before=float(np.median(signal[index-6:index-3]));after=float(np.median(signal[index+3:index+6]))
            delta=float(differences[index]);excursion=float(np.max(np.abs(signal[index-2:index+3]-(before+after)/2)))
            if abs(before-after)<=.35*abs(delta) and excursion>=.5*abs(delta):
                absolute_frame=start_frame+int(index)+1 if start_frame is not None else None
                isolated_candidates.append({'channel':channel,'index':int(index),'difference':delta,
                    'neighborDifferenceRms':noise,'excursion':excursion,'before':before,'after':after,
                    'absoluteFrame':absolute_frame,'frameModulo128':absolute_frame%128 if absolute_frame is not None else None,
                    'offsetSeconds':(int(index)-center)/rate})
    margin=round(.018*rate)
    target=output[margin:len(output)-margin]
    target_norm=float(np.linalg.norm(target))
    best=(-1.0,0,0.0)
    for lag in range(0,round(.015*rate)+1,4):
        x=upstream[margin-lag:len(output)-margin-lag]
        norm=float(np.linalg.norm(x))
        if norm<=1e-10 or target_norm<=1e-10: continue
        signed=float(np.dot(target,x)/(norm*target_norm))
        if abs(signed)>best[0]: best=(abs(signed),lag,signed)
    if best[0]<0:
        difference=np.abs(np.diff(output))
        local=difference[first:last]
        background=np.concatenate((difference[first-round(.02*rate):first],difference[last:last+round(.02*rate)]))
        noise=float(np.sqrt(np.mean(background*background))) if len(background) else 0
        peak=float(np.max(local)) if len(local) else 0
        if peak>=.35 and peak>8*noise:
            return {'classification':'defect','reason':'unmatched high-threshold sample discontinuity',
                    'residualDifference':peak,'neighborDifferenceRms':noise}
        return {'classification':'unclassified','reason':'upstream signal has insufficient energy'}
    corr,lag,signed=best
    shifted=np.zeros_like(upstream)
    if lag: shifted[lag:]=upstream[:-lag]
    else: shifted[:]=upstream
    section=shifted[margin:len(output)-margin]
    gain=float(np.dot(target,section)/max(float(np.dot(section,section)),1e-20))
    residual=output-gain*shifted
    residual_diff=np.abs(np.diff(residual))
    local=residual_diff[first:last]
    background=np.concatenate((residual_diff[first-round(.02*rate):first],residual_diff[last:last+round(.02*rate)]))
    noise=float(np.sqrt(np.mean(background*background))) if len(background) else 0
    peak=float(np.max(local)) if len(local) else 0
    evidence={'correlation':corr,'signedCorrelation':signed,'lagSamples':lag,'fittedGain':gain,
              'residualDifference':peak,'neighborDifferenceRms':noise,'nearbyEvents':nearby_events}
    unresolved_isolated=[]
    for candidate in isolated_candidates:
        source=data[:,candidate['channel']+2]
        source_differences=np.abs(np.diff(source))
        position=candidate['index']-lag
        start=max(0,position-5);end=min(len(source_differences),position+6)
        source_index=start+int(np.argmax(source_differences[start:end])) if end>start else 0
        source_peak=float(source_differences[source_index]) if end>start else 0
        source_frame=start_frame+source_index+1 if start_frame is not None else None
        detail={**candidate,'sourceDifference':source_peak,'sourceAbsoluteFrame':source_frame,
                'sourceFrameModulo128':source_frame%128 if source_frame is not None else None}
        if channels==6:
            raw_differences=np.abs(np.diff(data[:,candidate['channel']+4]))
            raw_start=max(0,position-32);raw_end=min(len(raw_differences),position+33)
            raw_index=raw_start+int(np.argmax(raw_differences[raw_start:raw_end])) if raw_end>raw_start else 0
            raw_peak=float(raw_differences[raw_index]) if raw_end>raw_start else 0
            raw_frame=start_frame+raw_index+1 if start_frame is not None else None
            detail.update({'originalSourceDifference':raw_peak,'originalSourceAbsoluteFrame':raw_frame,
                           'originalSourceFrameModulo128':raw_frame%128 if raw_frame is not None else None})
        else:
            raw_peak,raw_frame=source_peak,source_frame
        if raw_peak>=.35 and raw_frame is not None and raw_frame%128==32:
            return {'classification':'defect','reason':'isolated output discontinuity at the confirmed source-block transient',**detail,**evidence}
        if source_peak<.35:
            source_shifted=np.zeros_like(source)
            if lag: source_shifted[lag:]=source[:-lag]
            else: source_shifted[:]=source
            output_channel=data[:,candidate['channel']]
            reference=source_shifted[margin:len(output)-margin]
            target_channel=output_channel[margin:len(output)-margin]
            channel_gain=float(np.dot(reference,target_channel)/max(float(np.dot(reference,reference)),1e-20))
            channel_residual=output_channel-channel_gain*source_shifted
            left=max(1,candidate['index']-4);right=min(len(channel_residual)-1,candidate['index']+6)
            residual_index=left+int(np.argmax(np.abs(channel_residual[left:right])))
            residual_peak=abs(float(channel_residual[residual_index]))
            adjacent=max(abs(float(channel_residual[residual_index-1])),abs(float(channel_residual[residual_index+1])))
            detail.update({'isolatedResidualPeak':residual_peak,'adjacentResidualPeak':adjacent})
            if residual_peak>=.35 and adjacent<.2*residual_peak:
                return {'classification':'defect','reason':'single-sample output spike without a matching source transient',**detail,**evidence}
        unresolved_isolated.append(detail)
    if unresolved_isolated:
        return {'classification':'unclassified','reason':'isolated output and source transients require matched no-operation evidence',
                'isolatedChanges':unresolved_isolated,**evidence}
    if corr>=.8 and peak>=.35 and peak>8*noise:
        index=first+int(np.argmax(local))
        source_differences=np.abs(np.diff(shifted))
        source_peak=float(np.max(source_differences[max(0,index-4):min(len(source_differences),index+5)]))
        if source_peak>=.35:
            return {'classification':'unclassified','reason':'output transient overlaps a source transient; matched no-operation evidence is required',
                    'sourceDifference':source_peak,**evidence}
        return {'classification':'unclassified','reason':'high-threshold output residual requires matched no-operation evidence',
                'sourceDifference':source_peak,**evidence}
    one=max(1,round(.001*rate)); near=max(1,round(.02*rate))
    if corr>=.8:
        for index in range(first,last,one):
            local_peak=float(np.max(np.abs(residual[index:min(index+one,last)])))
            before=residual[index-near:index]; after=residual[index+one:index+one+near]
            surroundings=np.concatenate((before,after))
            neighbor=float(np.sqrt(np.mean(surroundings*surroundings))) if len(surroundings) else 0
            if local_peak>0 and (neighbor==0 or local_peak>=10**(18/20)*neighbor):
                return {'classification':'unclassified','reason':'high-crest 1ms residual requires matched no-operation evidence',
                        'peak':local_peak,'neighborRms':neighbor,'offsetSeconds':(index-center)/rate,**evidence}
    half=max(1,round(.0005*rate))
    def local_gain(start,end):
        x=shifted[start:end]; y=output[start:end]; power=float(np.dot(x,x))
        return None if power<len(x)*1e-10 else float(np.dot(x,y)/power)
    for index in range(first+2*half,last-2*half,half) if corr>=.8 else []:
        before=[local_gain(index-2*half,index-half),local_gain(index-half,index)]
        after=[local_gain(index,index+half),local_gain(index+half,index+2*half)]
        if any(value is None for value in before+after): continue
        a,b=sum(before)/2,sum(after)/2
        if a*b<=0 or min(abs(a),abs(b))<.01: continue
        ratio=max(abs(a),abs(b))/min(abs(a),abs(b))
        stable_before=abs(before[0]-before[1])<=.25*max(abs(a),.01)
        stable_after=abs(after[0]-after[1])<=.25*max(abs(b),.01)
        if ratio>=10**(6/20) and stable_before and stable_after:
            return {'classification':'defect','reason':'unplanned instantaneous gain step',
                    'gainBefore':a,'gainAfter':b,'stepOffsetSeconds':(index-center)/rate,**evidence}
    # A click can already be present upstream of both probes. Correlation
    # alone therefore cannot clear an abrupt discontinuity in that source.
    indices=np.arange(first-1,last-1)
    radius=max(4,round(.0005*rate))
    abrupt=[]
    for channel in (0,1):
        differences=np.diff(data[:,channel])
        prefix=np.concatenate(([0.0],np.cumsum(differences*differences)))
        left=np.maximum(indices-radius,0); right=np.minimum(indices+radius+1,len(differences))
        excluded_left=np.maximum(indices-2,0); excluded_right=np.minimum(indices+3,len(differences))
        power=(prefix[excluded_left]-prefix[left])+(prefix[right]-prefix[excluded_right])
        count=np.maximum(1,(excluded_left-left)+(right-excluded_right))
        local_rms=np.sqrt(np.maximum(0,power)/count)
        changes=np.abs(differences[indices])
        suspicious=np.flatnonzero((changes>0) & (changes>8*local_rms))
        if len(suspicious):
            worst=suspicious[np.argmax(changes[suspicious]/np.maximum(local_rms[suspicious],1e-30))]
            index=int(indices[worst]); delta=float(differences[index]); neighbor=float(local_rms[worst])
            following=float(differences[index+1]) if index+1<len(differences) else 0
            preceding=float(differences[index-1]) if index else 0
            isolated=abs(delta)>=.35 and ((delta*following<0 and abs(following)>=.5*abs(delta)) or
                                         (delta*preceding<0 and abs(preceding)>=.5*abs(delta)))
            detail={'channel':channel,'change':delta,'localDifferenceRms':neighbor,'offsetSeconds':(index-center)/rate}
            if isolated:
                source=data[:,channel+2]
                shifted_source=np.zeros_like(source)
                if lag: shifted_source[lag:]=source[:-lag]
                else: shifted_source[:]=source
                source_differences=np.abs(np.diff(shifted_source))
                source_peak=float(np.max(source_differences[max(0,index-4):min(len(source_differences),index+5)]))
                verdict='unclassified' if source_peak>=.35 else 'defect'
                return {'classification':verdict,'reason':'isolated output spike overlaps a source transient' if verdict=='unclassified'
                        else 'isolated output spike without a matching source transient',
                        'sourceDifference':source_peak,**detail,**evidence}
            abrupt.append(detail)
    if abrupt:
        return {'classification':'unclassified','reason':'abrupt shared-source change requires matched no-operation evidence',
                'abruptChanges':abrupt,**evidence}
    for channel in (0,1):
        curvature=np.diff(data[:,channel],n=2)
        prefix=np.concatenate(([0.0],np.cumsum(curvature*curvature)))
        left=np.maximum(indices-radius,0);right=np.minimum(indices+radius+1,len(curvature))
        excluded_left=np.maximum(indices-2,0);excluded_right=np.minimum(indices+3,len(curvature))
        power=(prefix[excluded_left]-prefix[left])+(prefix[right]-prefix[excluded_right])
        count=np.maximum(1,(excluded_left-left)+(right-excluded_right))
        local_rms=np.sqrt(np.maximum(0,power)/count)
        changes=np.abs(curvature[indices])
        suspicious=np.flatnonzero((changes>0) & (changes>8*local_rms))
        if len(suspicious):
            worst=suspicious[np.argmax(changes[suspicious]/np.maximum(local_rms[suspicious],1e-30))]
            return {'classification':'unclassified','reason':'abrupt shared-source slope change requires matched no-operation evidence',
                    'channel':channel,'secondDifference':float(changes[worst]),'localSecondDifferenceRms':float(local_rms[worst]),
                    'offsetSeconds':(int(indices[worst])-center)/rate,**evidence}
    for channel in (0,1):
        signal=data[:,channel]
        for index in range(first,last,one):
            block=signal[index:min(index+one,last)]
            peak_value=float(np.max(np.abs(block))) if len(block) else 0
            surrounding=np.concatenate((signal[index-near:index],signal[index+one:index+one+near]))
            surrounding_rms=float(np.sqrt(np.mean(surrounding*surrounding))) if len(surrounding) else 0
            if peak_value>0 and (surrounding_rms==0 or peak_value>=10**(18/20)*surrounding_rms):
                return {'classification':'unclassified','reason':'shared-source short crest requires matched no-operation evidence',
                        'channel':channel,'peak':peak_value,'neighborRms':surrounding_rms,'offsetSeconds':(index-center)/rate,**evidence}
    # Compare adjacent 1 ms analytic envelopes. A broad 20 ms energy change
    # can clear only if both channels evolve smoothly, including around zero crossings.
    envelope_ratios=[]
    for channel in (0,1):
        ratio=adjacent_envelope_ratio(data[:,channel],rate,first,last)
        if ratio is None:
            return {'classification':'unclassified','reason':'near-silence prevents an envelope continuity determination',
                    'channel':channel,**evidence}
        envelope_ratios.append(ratio)
    evidence['maximumAdjacentMillisecondEnvelopeRatio']=envelope_ratios
    if max(envelope_ratios)>1.05:
        return {'classification':'unclassified','reason':'rapid envelope change requires matched no-operation evidence',**evidence}
    planned_operation=kind in ('scene','intensity','veil-danger-ceremony','collision-burst','arrangement','stop') or kind.startswith(('control:','sfx:'))
    if candidate_offsets is None:
        covered=bool(nearby_events or planned_operation)
    else:
        event_times=[event['time'] for event in nearby_events]
        def has_near_event(offset):
            target=mark_time+offset-lag/rate
            index=bisect.bisect_left(event_times,target)
            return ((index<len(event_times) and abs(event_times[index]-target)<=.05) or
                    (index>0 and abs(event_times[index-1]-target)<=.05))
        covered=planned_operation or all(has_near_event(offset) for offset in set(candidate_offsets))
        evidence['candidateEventsCovered']=covered
    if corr>=.95 and (covered or kind=='continuous-6db-change'):
        return {'classification':'event_nearby_continuous' if nearby_events else 'waveform_continuous',
                'reason':'upstream waveform and adjacent 1 ms envelopes are continuous; a nearby event is not a same-event control',
                'sameEventNoOperationControl':'unavailable',**evidence}
    return {'classification':'unclassified','reason':'candidate lacks a sufficiently matched planned upstream event',**evidence}

def result_requires_failure(result):
    if any(check.get('result')!='PASS' for check in result.get('checks',{}).values()):
        return True
    return result.get('mode') in ('formal','formal-assessment','functional-only','functional-assessment','review') and bool(result.get('insufficient'))

REPLAY_NODE = r'''const vm=require('vm'),readline=require('readline');
let Processor,rate,optionsByLane;
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
input.on('line',line=>{try {
  const request=JSON.parse(line);
  if(request.init){rate=request.rate;optionsByLane=request.options;
    const sandbox={sampleRate:rate,AudioWorkletProcessor:class {constructor(){this.port={};}},
      registerProcessor:(name,constructor)=>{Processor=constructor;}};
    vm.runInNewContext(request.source,sandbox,{timeout:1000});
    if(!Processor)throw Error('Production processor was not registered');
    process.stdout.write(JSON.stringify({ready:true})+'\n');return;}
  const raw=Buffer.from(request.pcm,'base64'),frames=raw.length/24;
  if(!Number.isInteger(frames))throw Error('invalid six-channel PCM');
  const processor=new Processor({processorOptions:optionsByLane[request.lane.replace('main_','')]||{}});
  // Only 64 samples of preceding input are needed for FIR and transient
  // detection. The 27 ms pre-roll also fills the complete 5 ms delay line.
  let offset=0;
  if(request.checkpoint){
    const values=request.checkpoint.values;
    offset=request.checkpoint.offset;
    if(!Number.isInteger(offset)||offset<0||offset>=128||values.length!==134||!values.every(Number.isFinite))
      throw Error('Invalid limiter checkpoint');
    [processor.midEnergy,processor.sideEnergy,processor.sideGain,processor.gain,processor.target,processor.hold]=values;
    processor.ring[0].set(values.slice(6,70),960);
    processor.ring[1].set(values.slice(70),960);
  }
  const left=new Float32Array(128),right=new Float32Array(128),outL=new Float32Array(128),outR=new Float32Array(128);
  const start=Math.max(0,Math.floor(frames/2-.053*rate)),end=Math.min(frames,Math.ceil(frames/2+.053*rate));
  let sum=0,peak=0,count=0,worstFrame=0;
  for(let base=offset;base<frames;base+=128){
    left.fill(0);right.fill(0);outL.fill(0);outR.fill(0);
    const n=Math.min(128,frames-base);
    for(let i=0;i<n;i++){left[i]=raw.readFloatLE((base+i)*24+8);right[i]=raw.readFloatLE((base+i)*24+12);}
    processor.process([[left,right]],[[outL,outR]]);
    for(let i=0;i<n;i++){const frame=base+i;if(frame<start||frame>=end)continue;
      for(let ch=0;ch<2;ch++){const actual=raw.readFloatLE(frame*24+ch*4),replayed=ch?outR[i]:outL[i],d=Math.abs(actual-replayed);
        sum+=d*d;count++;if(d>peak){peak=d;worstFrame=frame;}}}}
  process.stdout.write(JSON.stringify({frames,peakResidual:peak,rmsResidual:Math.sqrt(sum/Math.max(1,count)),
    worstOffsetSeconds:(worstFrame-frames/2)/rate,initialState:request.checkpoint?'observed block state':'reset at retained window start'})+'\n');
 } catch(error){process.stdout.write(JSON.stringify({error:String(error?.stack||error)})+'\n');}});
'''

def inspect_replayed_signal(raw, rate, radius, events, channels=6):
    """Check the source *as well as* the exact stereo replay.

    The 20 ms energy ratio screens for a possible level step. It also
    triggers on ordinary attacks, releases, beats and very quiet tails.
    A step has a boundary in the waveform (or its slope at a zero crossing).
    Test both channels at every sample, not just the centre of a mark.
    """
    import numpy as np
    data=np.frombuffer(raw,dtype='<f4').reshape(-1,channels).astype(np.float64)
    center=len(data)//2
    first,last=center-round(radius*rate),center+round(radius*rate)
    indices=np.arange(first,last)
    y=data[:,:2]
    flank=round(.020*rate)
    one=round(.001*rate)
    peak=float(np.max(np.abs(y[first:last])))
    evidence={'peak':peak,'eventCount':len(events),'framesInspected':last-first}
    def finding(verdict,reason,i,**detail):
        return {'classification':verdict,'reason':reason,'offsetSeconds':(int(i)-center)/rate,**evidence,**detail}
    # Check the short-crest branch separately. Exact reproduction at the
    # limiter does not excuse an upstream impulse. Use the same stereo power
    # and 1 ms bins as the independent screen, including its last partial bin.
    starts=indices[::one]
    # Direct sums keep quiet decays next to a loud note. Subtracting two
    # prefix sums can turn an actual low-level tail into exactly zero.
    power=np.sum(y*y,axis=1)/2
    windows=np.lib.stride_tricks.sliding_window_view(power,flank)
    adjacent=(windows[starts-flank].mean(axis=1)+windows[starts+one].mean(axis=1))/2
    maxima=np.maximum.reduceat(np.max(np.abs(y[first:last]),axis=1),starts-first)
    spikes=np.flatnonzero((maxima>0)&(maxima**2>=10**1.8*np.maximum(0,adjacent)))
    if len(spikes):
        k=spikes[0]
        return finding('unclassified','short crest on reproduced output',starts[k],
                       localPeak=float(maxima[k]),rms=float(np.sqrt(max(0,adjacent[k]))))
    d=np.diff(y,axis=0,prepend=y[:1])
    slope=np.diff(d,axis=0,prepend=d[:1])
    # Exclude the centre interval from the two local reference flanks.
    def outliers(signal):
        width=round(.0005*rate)
        power=np.vstack((np.zeros(2),np.cumsum(signal*signal,axis=0)))
        energy=(power[indices-2]-power[indices-width]+power[indices+width+1]-power[indices+3])
        reference=np.maximum(energy/(2*width-4),0)
        return (signal[indices]**2>64*reference)&(signal[indices]!=0)
    jumps=outliers(d)
    isolated=np.argwhere(jumps&(np.abs(d[indices])>=.35))
    if len(isolated):
        k,ch=isolated[0]
        return finding('defect','isolated sample discontinuity in the reproduced signal',indices[k],
                       difference=float(d[indices[k],ch]),channel=int(ch))
    # At a true instantaneous gain step the extrapolated value or the
    # local slope changes multiplicatively, unlike a continuous fade.
    innovation=np.diff(slope,n=3,axis=0,prepend=np.tile(slope[:1],(3,1)))
    edges=np.argwhere(jumps|outliers(slope)|outliers(innovation))
    evidence['testedEdges']=len(edges)
    evidence['maxSampleDifference']=float(np.max(np.abs(d[indices])))
    if len(edges):
        # Check +/- one sample too: a step at zero is most evident in d2
        # on the following sample. Fit a common amplitude change to the
        # neighbouring waveform and slope, without dividing by a zero sample.
        k,ch=edges.T
        i=(indices[k,None]+np.arange(-4,2)).reshape(-1)
        ch=np.repeat(ch,6)
        # Extrapolate one sample from each side, then compare predictions
        # at the same two instants. Sixth-order interpolation resolves
        # phase at a zero crossing without dividing by a single sample.
        a=y[i-1,ch]
        def extrapolate(at, direction):
            return sum(weight*y[at+direction*k,ch] for k,weight in enumerate((6,-15,20,-15,6,-1)))
        b=extrapolate(i,1)
        left=extrapolate(i-1,-1)
        right=y[i,ch]
        norm_before=np.hypot(a,left)
        norm_after=np.hypot(b,right)
        big=np.maximum(norm_before,norm_after)
        small=np.minimum(norm_before,norm_after)
        dot=a*b+left*right
        # A real gain change scales the local value and derivative together.
        # Retain sudden polarity inversions and abrupt cuts into silence too.
        aligned=np.abs(dot)>=.98*big*small
        change=(big>=10**(.3)*small)|(dot<0)
        # Require the fitted jump to dominate the prediction error over
        # both neighbouring half-millisecond flanks, not just two samples.
        error=np.diff(innovation,axis=0,prepend=innovation[:1])
        span=round(.0005*rate)
        energy=np.vstack((np.zeros(2),np.cumsum(error**2,axis=0)))
        left_error=energy[i,ch]-energy[i-span,ch]
        right_error=energy[i+6+span,ch]-energy[i+6,ch]
        prediction_error=np.sqrt(np.maximum(0,(left_error+right_error)/(2*span)))
        # Predicting across two unrelated transients can overshoot the
        # measured waveform by orders of magnitude. Confirm the gain on
        # a second pair of samples, using independent cubic estimates
        # on each flank. A gain step must scale both sides consistently.
        prev=4*a-6*y[i-2,ch]+4*y[i-3,ch]-y[i-4,ch]
        nxt=4*right-6*y[i+1,ch]+4*y[i+2,ch]-y[i+3,ch]
        error_before=np.abs(prev-left)
        error_after=np.abs(nxt-b)
        reliable=(error_before<=.1*norm_before)&(error_after<=.1*norm_after)
        abrupt=reliable & aligned & change & ((big-small>8*prediction_error) | ((dot<0)&(big>8*prediction_error)))
        # Chrome flushes float32 subnormals to zero at the end of a tail.
        # Report those edges explicitly rather than treating the last
        # representable sample as a user gain curve cutting to zero.
        flushed=(small==0)&(np.maximum(np.abs(a),np.abs(right))<=2*np.finfo(np.float32).tiny)
        evidence['subnormalTailEdges']=int(np.count_nonzero(abrupt&flushed))
        abrupt &= ~flushed
        if np.any(abrupt):
            pos=int(np.flatnonzero(abrupt)[0])
            return finding('unclassified','instantaneous shared waveform edge',i[pos],channel=int(ch[pos]),
                           before=float(norm_before[pos]),after=float(norm_after[pos]))
    return {'classification':'event_nearby_continuous' if events else 'waveform_continuous',
            'reason':'waveform passes continuity screening; nearby events do not establish a same-event no-operation comparison',
            'sameEventNoOperationControl':'unavailable',**evidence}

def review_selftest():
    import numpy as np
    rate=48000; frames=round(.14*rate); center=frames//2
    t=np.arange(frames)/rate
    source=.2*np.sin(2*np.pi*440*t)
    attack=np.arange(frames-center)/rate
    source[center:]+=.5*np.sin(2*np.pi*1600*attack)*np.exp(-attack/.008)
    planned=np.column_stack((source*.5,source*.5,source,source)).astype('<f4')
    spike=planned.copy(); spike[center+120,0]+=.9; spike[center+120,1]+=.9
    shared_spike=planned.copy(); shared_spike[center+120,:2]+=.9; shared_spike[center+120,2:]+=1.8
    opposite_spike=planned.copy();opposite_spike[center+120,0]+=.9;opposite_spike[center+120,1]-=.9
    crest=planned.copy()
    envelope=(.2*np.sin(np.linspace(0,np.pi,round(.001*rate),endpoint=False))).astype(np.float32)
    crest[center+240:center+240+len(envelope),0]+=envelope; crest[center+240:center+240+len(envelope),1]+=envelope
    tone=.2*np.sin(2*np.pi*440*t)
    step=np.column_stack((tone*.4,tone*.4,tone,tone)).astype('<f4')
    step[center:,:2]*=2
    shared_step=np.column_stack((tone*.4,tone*.4,tone,tone)).astype('<f4')
    shared_step[center:,:]*=2
    quiet_shared_step=shared_step*.0001
    polarity=.1*np.sin(2*np.pi*100*t);polarity[center:]*=-1
    shared_polarity=np.column_stack((polarity,polarity,polarity*2,polarity*2)).astype('<f4')
    smooth_gain=np.ones(frames,dtype=np.float64)
    smooth_length=round(.04*rate)
    smooth_gain[center:center+smooth_length]=np.linspace(1,2,smooth_length)
    smooth_gain[center+smooth_length:]=2
    smooth_step=np.column_stack((tone*.4*smooth_gain,tone*.4*smooth_gain,tone*smooth_gain,tone*smooth_gain)).astype('<f4')
    sparse=.005*np.sin(2*np.pi*440*t)
    crest_attack=np.sin(np.linspace(0,np.pi,round(.001*rate),endpoint=False))*.3
    sparse[center+240:center+240+len(crest_attack)]+=crest_attack
    shared_crest=np.column_stack((sparse*.5,sparse*.5,sparse,sparse)).astype('<f4')
    events=[{'kind':'music-note','time':2,'role':'perc'}]
    results={name:classify_pair(data.tobytes(),rate,1,'continuous-sample-difference',events)
        for name,data in [('planned',planned),('spike',spike),('shared-spike',shared_spike),('opposite-spike',opposite_spike),
                          ('1ms-crest',crest),('6db-step',step),('shared-6db-step',shared_step),
                          ('shared-1ms-crest',shared_crest),('smooth-6db-ramp',smooth_step),
                          ('quiet-shared-6db-step',quiet_shared_step),('shared-polarity-flip',shared_polarity)]}
    block_origin=(32-(center+120)%128)%128
    block_control=classify_pair(shared_spike.tobytes(),rate,1,'continuous-sample-difference',events,start_frame=block_origin)
    corrected=shared_spike.copy();corrected[center+120,:2]=planned[center+120,:2]
    corrected_control=classify_pair(corrected.tobytes(),rate,0,'continuous-sample-difference',events,start_frame=block_origin)
    passed=(results['planned']['classification'] in ('event_nearby_continuous','unclassified') and
            results['spike']['classification']=='defect' and results['1ms-crest']['classification'] in ('defect','unclassified') and
            results['6db-step']['classification']=='defect' and results['shared-spike']['classification'] in ('defect','unclassified') and
            results['opposite-spike']['classification']=='defect' and
            results['shared-6db-step']['classification'] in ('defect','unclassified') and
            results['quiet-shared-6db-step']['classification'] in ('defect','unclassified') and
            results['shared-polarity-flip']['classification'] in ('defect','unclassified') and
            results['shared-1ms-crest']['classification'] in ('defect','unclassified') and
            results['smooth-6db-ramp']['classification']=='event_nearby_continuous' and
            block_control['classification']=='defect' and block_control.get('sourceFrameModulo128')==32 and
            corrected_control['classification']=='no_candidate')
    results['known-block-spike']=block_control
    results['corrected-output-with-upstream-spike']=corrected_control
    block_frames=128
    witness=np.sin(2*np.pi*440*np.arange(3*block_frames)/rate).astype('<f4')
    blocks=np.zeros((3*block_frames,5),dtype='<f4');blocks[:,4]=witness
    repeated=blocks.copy();repeated[block_frames:2*block_frames,4]=repeated[:block_frames,4]
    def clock_control(data):
        event={'id':1,'blockFrames':block_frames,'expected':128,'actual':0,'logicalFrame':128,
               'pcmBase64':base64.b64encode(data.tobytes()).decode('ascii')}
        return inspect_clock_evidence({'events':[event],'overflow':0},rate)
    clock_controls={'continuous':clock_control(blocks),'repeated':clock_control(repeated),
                    'truncated':clock_control(blocks[:-1])}
    clock_passed=(clock_controls['continuous']['result']=='PASS' and clock_controls['repeated']['result']=='FAIL' and
                  clock_controls['truncated']['result']=='FAIL')
    exit_controls={name:result_requires_failure({'mode':mode,'checks':{'gate':{'result':status}},'insufficient':items})
        for name,mode,status,items in [('pass','review','PASS',[]),('review_insufficient','review','INSUFFICIENT',[]),
            ('formal_insufficient','formal-assessment','INSUFFICIENT',[]),('failed','review','FAIL',[]),
            ('unresolved','formal-assessment','PASS',['missing evidence'])]}
    exit_passed=exit_controls=={'pass':False,'review_insufficient':True,'formal_insufficient':True,'failed':True,'unresolved':True}
    bounded_mark={'id':'bounded','status':'no_candidate','sequenceCapture':True,'mappingAmbiguous':True,
                  'mappingSpread':128,'arrivalDeviation':128,'gaps':[]}
    unbounded_mark={**bounded_mark,'id':'unbounded','mappingSpread':129}
    unambiguous_mark={**bounded_mark,'id':'unambiguous','mappingAmbiguous':False,'mappingSpread':0,'arrivalDeviation':0}
    missing_mark={**bounded_mark,'id':'missing','mappingSpread':None}
    mapping_passed=(mapping_assessment(unambiguous_mark)=='unambiguous' and
                    mapping_assessment(bounded_mark)=='within_quantum' and
                    mapping_assessment(unbounded_mark)=='unlocatable' and
                    mapping_assessment(missing_mark)=='unlocatable' and
                    not inspect_sequential_marks([bounded_mark],{'events':[]}) and
                    bool(inspect_sequential_marks([unbounded_mark],{'events':[]})) and
                    .053>=.05+128/rate and .08-.053>=.021)
    envelope_controls=[]
    replay_steps=[]
    for frequency in (20,50,110,220,440,1000,2000):
        for phase in np.linspace(0,2*np.pi,17)[:-1]:
            base=.1*np.sin(2*np.pi*frequency*t+phase)
            stepped=base.copy();stepped[center:]*=2
            waveform=np.tile(stepped[:,None],(1,6)).astype('<f4')
            replay_steps.append(inspect_replayed_signal(waveform.tobytes(),rate,.05,events)['classification'])
            envelope_controls.append(adjacent_envelope_ratio(stepped,rate,center-round(.05*rate),center+round(.05*rate)))
    envelope_passed=all(ratio is None or ratio>1.05 for ratio in envelope_controls)
    replay_controls={name:inspect_replayed_signal(data.tobytes(),rate,.05,events,4)['classification']
        for name,data in [('shared-spike',shared_spike),('shared-polarity-flip',shared_polarity),
                          ('shared-1ms-crest',shared_crest),('quiet-shared-6db-step',quiet_shared_step),
                          ('smooth-ramp',smooth_step)]}
    no_event_control=inspect_replayed_signal(smooth_step.tobytes(),rate,.05,[],4)['classification']
    rejected=sum(verdict not in ('event_nearby_continuous','waveform_continuous') for verdict in replay_steps)
    replay_passed=(rejected==112 and replay_controls['smooth-ramp']=='event_nearby_continuous'
                   and no_event_control=='waveform_continuous'
                   and all(value not in ('event_nearby_continuous','waveform_continuous')
                           for key,value in replay_controls.items() if key!='smooth-ramp'))
    switch_fixture=r'''
const install = ''' + SWITCH_PROBE + r''';
const ctx={currentTime:0,state:'running'};
const transport={queue:new Map(),schedule(event,boundary){
    if(this.queue.has(event.id))return null;this.queue.set(event.id,event);return {id:event.id};
},cancel(id){return this.queue.delete(id);},dispatch(when){
    const event=this.queue.get('profile');this.cancel('profile');event.callback(when,0);music.director.slot(0,when);
}};
const synth={target:'sanctuary',syncProfile(){return {id:this.target};}};
const music={transport,director:{profile:{id:'sanctuary'},slot(){}},effectiveProfile:'sanctuary',playing:true};
globalThis.window={bgmLab:{music,synth,sm:{ctx}}};install();
const probe=window.__stressSwitchProbe;
function request(target,when){probe.request(target,()=>{
    transport.cancel('profile');synth.target=target;
    transport.schedule({id:'profile',callback(t){const p=synth.syncProfile({},t);
        music.effectiveProfile=p.id;music.director.profile.id=p.id;}},{when,beat:0});
});}
request('combat',1);ctx.currentTime=.9;transport.dispatch(1);probe.poll();
const premature=probe.snapshot().completed;ctx.currentTime=1;probe.poll();
request('sanctuary',2);ctx.currentTime=1.1;request('boss_calm',2);
ctx.currentTime=1.9;transport.dispatch(2);probe.poll();ctx.currentTime=2;probe.poll();
request('boss_rage',3);synth.target='unexpected';ctx.currentTime=2.9;transport.dispatch(3);
ctx.currentTime=3;probe.poll();probe.finish();
const evidence=probe.snapshot();
for(let i=0;i<300;i++)request(i%2?'combat':'sanctuary',ctx.currentTime+1);
probe.finish();const retained=probe.snapshot();probe.restore();
process.stdout.write(JSON.stringify({premature,evidence,retainedEvents:retained.events.length,
    retainedRequests:retained.events.filter(e=>e.type==='requested').length,requested:retained.requested}));
'''
    switch_run=subprocess.run(['node','-e',switch_fixture],capture_output=True,text=True,encoding='utf-8',timeout=20)
    if switch_run.returncode:
        raise RuntimeError('switch probe selftest failed: '+switch_run.stderr)
    switch_control=json.loads(switch_run.stdout)
    switch_assessment=assess_switch_evidence(switch_control['evidence'],2)
    forged=json.loads(json.dumps(switch_control['evidence']))
    next(event for event in forged['events'] if event['type']=='completed')['audioTime']=0
    missing_slot=json.loads(json.dumps(switch_control['evidence']))
    missing_slot['events']=[event for event in missing_slot['events'] if event['type']!='profile_slot']
    switch_passed=(switch_control['premature']==0 and switch_assessment['result']=='PASS' and
                   switch_assessment['requested']==4 and switch_assessment['completed']==2 and
                   switch_assessment['cancelled']==1 and switch_assessment['unresolved']==1 and
                   assess_switch_evidence(forged,2)['result']=='FAIL' and
                   assess_switch_evidence(missing_slot,2)['result']=='FAIL' and
                   assess_switch_evidence(switch_control['evidence'],3)['result']=='FAIL' and
                   assess_switch_evidence(None)['result']=='INSUFFICIENT' and
                   switch_control['retainedEvents']>500 and
                   switch_control['retainedRequests']==switch_control['requested'])
    report={'mode':'review-selftest','checks':{
        'switch_landing_controls':{'result':'PASS' if switch_passed else 'FAIL',
            'detail':{'counts':switch_assessment,'premature':switch_control['premature'],
                      'retainedEvents':switch_control['retainedEvents'],'retainedRequests':switch_control['retainedRequests']}},
        'replay_continuity_controls':{'result':'PASS' if replay_passed else 'FAIL',
            'detail':{'rejectedSteps':rejected,'cases':replay_controls,'noEvent':no_event_control}},
        'candidate_classifier_controls':{'result':'PASS' if passed else 'FAIL','detail':results},
        'clock_witness_controls':{'result':'PASS' if clock_passed else 'FAIL','detail':clock_controls},
        'bounded_mapping_controls':{'result':'PASS' if mapping_passed else 'FAIL',
            'detail':{'unambiguous':mapping_assessment(unambiguous_mark),'withinQuantum':mapping_assessment(bounded_mark),
                      'unlocatable':mapping_assessment(unbounded_mark),'missing':mapping_assessment(missing_mark),
                      'maximumSpreadFrames':128,'analysisRadiusSeconds':.053,'captureRadiusSeconds':.08}},
        'envelope_step_phase_controls':{'result':'PASS' if envelope_passed else 'FAIL',
            'detail':{'cases':len(envelope_controls),'minimumRatio':min(ratio for ratio in envelope_controls if ratio is not None)}},
        'exit_status_controls':{'result':'PASS' if exit_passed else 'FAIL','detail':exit_controls}},'insufficient':[]}
    if report_path:
        report_path.parent.mkdir(parents=True,exist_ok=True)
        report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return report

def review_report(path,destination=None):
    import numpy as np
    source = Path(path).resolve()
    allowed = [(ROOT / 'scratch' / 'bgm_alignment_audio').resolve(), Path(os.environ['TEMP']).resolve()]
    if source.suffix.lower() != '.json' or not any(source.is_relative_to(p) for p in allowed):
        raise ValueError('review source must be a JSON report in system TEMP or scratch/bgm_alignment_audio')
    original = json.loads(source.read_text(encoding='utf-8'))
    pcm = original.get('evidence',{}).get('operationPcm')
    chunks = []
    events = []
    events_by_lane = {}
    if pcm:
        chunks = pcm.get('chunks',[])
        groups = {key:pcm.get(key,[]) for key in ('synth','master')} if not chunks else {}
        events = sorted((event for event in pcm.get('plannedEvents',{}).get('events',[])
                         if isinstance(event.get('time'),(int,float))),key=lambda event:event['time'])
        for lane,record in pcm.get('plannedEventsByLane',{}).items():
            events_by_lane[lane]=sorted((event for event in record.get('events',[]) if isinstance(event.get('time'),(int,float))),key=lambda event:event['time'])
        calibration=pcm.get('calibration') or original.get('evidence',{}).get('stressProbeCalibration') or original.get('evidence',{}).get('probeCalibration')
        if not calibration or not calibration.get('sampleRate'): raise ValueError('missing measured sample rate')
        rate = int(calibration['sampleRate'])
    else:
        marks = original.get('checks',{}).get('operation_trace_selftest',{}).get('detail',{}).get('marks')
        if marks is None:
            raise ValueError('report contains no stored operation PCM')
        groups = {'selftest':marks}
        rate = int(original['evidence']['probeCalibration']['sampleRate'])
    def iter_marks():
        for group,marks in groups.items():
            for mark in marks: yield group,mark
        for chunk in chunks:
            chunk_path=Path(chunk['path']).resolve()
            if not any(chunk_path.is_relative_to(p) for p in allowed): raise ValueError('trace chunk outside allowed directories')
            data=json.loads(chunk_path.read_text(encoding='utf-8'))
            if data['lane']!=chunk['lane'] or len(data['marks'])!=chunk['count']:
                raise ValueError('trace chunk metadata mismatch')
            for mark in data['marks']: yield data['lane'],mark
    event_times=[event['time'] for event in events]
    times_by_lane={lane:[event['time'] for event in items] for lane,items in events_by_lane.items()}
    clock_records=pcm.get('clockEventsByLane',{}) if pcm else {}
    clock_findings={lane:inspect_clock_evidence(record,rate) for lane,record in clock_records.items()}
    clock_failures=[lane for lane,detail in clock_findings.items() if detail['result']!='PASS' or
                    any(event.get('synthetic') for event in detail['events'])]
    results = []
    coverage_marks={}
    anchors={}
    resolved={}
    observed_issues={}
    limiter_source=original.get('evidence',{}).get('limiterSource')
    replay=None
    if limiter_source:
        replay=subprocess.Popen(['node','-e',REPLAY_NODE],stdin=subprocess.PIPE,stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,text=True,encoding='utf-8',bufsize=1)
        replay.stdin.write(json.dumps({'init':True,'source':limiter_source,'rate':rate,
            'options':original['evidence']['limiterOptions']},separators=(',',':'))+'\n')
        replay.stdin.flush()
        ready=json.loads(replay.stdout.readline())
        if not ready.get('ready'):
            raise RuntimeError('production limiter replay initialization failed: '+repr(ready))
    for group,mark in iter_marks():
            coverage_marks.setdefault(group,[]).append({'time':mark.get('time'),'status':mark.get('status')})
            result = {'group':group,'id':mark.get('id'),'kind':mark.get('kind'),'time':mark.get('time'),
                      'sourceStatus':mark.get('status'),'mapping':mapping_assessment(mark),
                      'rawMappingAmbiguous':mark.get('mappingAmbiguous'),
                      'mappingSpread':mark.get('mappingSpread'),'arrivalDeviation':mark.get('arrivalDeviation')}
            try:
                raw = base64.b64decode(mark.get('pcmBase64',''),validate=True)
                frames = int(mark['frames'])
                channels = len(raw)//(frames*4) if frames else 0
                expected_frames=round(sum(abs(value) for value in pcm.get('windowSeconds',[-.07,.07]))*rate) if pcm else frames
                if channels not in (2,4,6) or len(raw) != frames*channels*4 or frames != expected_frames:
                    raise ValueError('incomplete PCM window or audio-frame gap')
                if mark.get('sequenceCapture'):
                    issues=inspect_sequential_marks([mark],clock_records[group])
                    valid_ids={event['id'] for event in clock_findings[group]['events'] if event['result']=='PASS' and not event['synthetic']}
                    verify_clock_overlap(raw,mark,channels,clock_records[group],valid_ids)
                    if issues:
                        observed_issues.setdefault(group,[]).extend(issues)
                        if (group not in ('master','synth') or channels!=6 or
                                mark.get('status')!='review_required' or not mark.get('candidateCount') or
                                not isinstance(mark.get('arrivalDeviation'),(float,int))):
                            raise ValueError('unverifiable sequential frame mapping')
                        alignment=locate_probe_group(mark,raw,original['evidence']['stressPcm'][group],
                            anchors.get(group),rate,pcm['analysisRadiusSeconds'])
                        result['probeAlignment']=alignment
                        resolved.setdefault(group,[]).append({'id':mark['id'],**alignment})
                    elif str(mark['id']).startswith('auto-') and mark['status']=='review_required':
                        anchors[group]=(mark,raw)
                elif mark.get('gaps'):
                    raise ValueError('legacy currentFrame-indexed PCM has an audio-frame gap')
                samples=np.frombuffer(raw,dtype='<f4').reshape(-1,channels).astype(np.float64)
                if not np.isfinite(samples).all():
                    raise ValueError('nonfinite PCM sample')
                center = frames//2
                analysis_radius=pcm.get('analysisRadiusSeconds',.05) if pcm else (.053 if frames==round(.16*rate) else .05)
                first,last = center-round(analysis_radius*rate),center+round(analysis_radius*rate)
                near,one = round(.02*rate),round(.001*rate)
                output=samples[:,:2]
                powers=np.sum(output*output,axis=1)/2
                def window_rms(start,end):
                    return math.sqrt(float(np.mean(powers[start:end])))
                delta=np.abs(np.diff(output,axis=0,prepend=output[:1]))
                neighbors=np.vstack((delta[first-near+1:first],delta[last+1:last+near]))
                diff_rms=math.sqrt(float(np.mean(neighbors**2)))
                count = 0
                examples = []
                candidate_offsets=[]
                changes=delta[first:last]
                for k,channel in np.argwhere((changes>=.35)&(changes>8*diff_rms)):
                    frame=first+int(k)
                    count += 1
                    candidate_offsets.append((frame-center)/rate)
                    if len(examples)<10: examples.append({'kind':'sample-difference','offsetSeconds':(frame-center)/rate,
                        'channel':int(channel),'difference':float(changes[k,channel])})
                for frame in range(first,last,one):
                    peak = float(np.max(np.abs(output[frame:min(last,frame+one)])))
                    before,after = window_rms(frame-near,frame),window_rms(frame+one,frame+one+near)
                    adjacent = math.sqrt((before*before+after*after)/2)
                    impulse = peak>0 and (adjacent==0 or peak >= 10**(18/20)*adjacent)
                    jump = max(before,after)>0 and (min(before,after)==0 or max(before,after)/min(before,after) >= 10**(6/20))
                    if impulse or jump:
                        count += 1
                        candidate_offsets.append((frame-center)/rate)
                        if len(examples)<10: examples.append({'kind':'1ms-peak' if impulse else '6db-change',
                            'offsetSeconds':(frame-center)/rate,'peak':peak,'before':before,'after':after})
                recorded = mark.get('candidateCount')
                lane_events=events_by_lane.get(group,events)
                lane_times=times_by_lane.get(group,event_times)
                start=bisect.bisect_left(lane_times,mark['time']-.115)
                end=bisect.bisect_right(lane_times,mark['time']+.1)
                nearby=lane_events[start:end]
                classification={'classification':'no_candidate'}
                if count and channels==4:
                    classification=classify_pair(raw,rate,count,mark.get('kind'),nearby,candidate_offsets,
                                                 mark['time'],mark.get('startFrame'),analysis_radius,channels)
                elif count and channels!=6:
                    classification={'classification':'unclassified','reason':'pre-control PCM was not recorded'}
                if channels==6 and count:
                    if replay is None:
                        raise ValueError('production limiter replay source is unavailable')
                    replay.stdin.write(json.dumps({'lane':group,'pcm':mark['pcmBase64'],'checkpoint':mark.get('checkpoint')},separators=(',',':'))+'\n')
                    replay.stdin.flush()
                    replay_result=json.loads(replay.stdout.readline())
                    if replay_result.get('error'):
                        raise ValueError('production limiter replay failed: '+replay_result['error'])
                    calibration=original.get('evidence',{}).get('limiterReplayCalibration')
                    if not calibration or calibration.get('samples',0)<=0:
                        raise ValueError('production limiter repeat-render calibration is unavailable')
                    replay_result['tolerance']=max(8*2**-23,2*calibration['peakDifference'])
                    replay_result['matched']=replay_result['peakResidual']<=replay_result['tolerance']
                    result['limiterReplay']=replay_result
                    classification=inspect_replayed_signal(raw,rate,analysis_radius,nearby)
                    if classification['classification'] in ('event_nearby_continuous','waveform_continuous') and not replay_result['matched']:
                        classification={**classification,'classification':'unclassified',
                            'reason':'production replay mismatch with observed limiter input'}
                result.update({'status':'review_required' if count else 'no_candidate','candidateCount':count,
                    'recordedCandidateCount':recorded,'screenMatches':recorded==count,'examples':examples,
                    'classification':classification})
            except Exception as error:
                result.update({'status':'invalid','error':repr(error)})
            results.append(result)
    if replay:
        replay.stdin.close()
        replay.wait(timeout=30)
    invalid = [x for x in results if x['status']=='invalid' or not x.get('screenMatches',False)]
    pending = [x for x in results if x.get('classification',{}).get('classification')=='unclassified']
    defects = [x for x in results if x.get('classification',{}).get('classification')=='defect']
    planned = [x for x in results if x.get('classification',{}).get('classification')=='planned_matched']
    event_nearby = [x for x in results if x.get('classification',{}).get('classification')=='event_nearby_continuous']
    continuous = [x for x in results if x.get('classification',{}).get('classification')=='waveform_continuous']
    unresolved_candidates = pending + event_nearby + continuous
    mapping_counts={category:sum(x['mapping']==category for x in results)
                    for category in ('unambiguous','within_quantum','unlocatable')}
    mapping_counts['rawAmbiguous']=sum(x.get('rawMappingAmbiguous') is True for x in results)
    mapping_counts['independentlyResolved']=sum(len(items) for items in resolved.values())
    mapping_counts['unresolvedAfterAlignment']=sum(x['mapping']=='unlocatable' and not x.get('probeAlignment') for x in results)
    expected_counts = pcm.get('counts',{}) if pcm else {}
    actual_counts = {lane:sum(result['group']==lane for result in results) for lane in expected_counts}
    chunks_complete = not expected_counts or expected_counts==actual_counts
    coverage={}
    if pcm and 'captureWindowByLane' in pcm:
        evidence=original.get('evidence',{})
        for lane,window in pcm['captureWindowByLane'].items():
            key=lane.removeprefix('main_')
            readings=(evidence.get('functionalFinalPcm') if lane.startswith('main_') else
                      evidence.get('stressPcm') or evidence.get('streamPcm'))
            if not readings or key not in readings:
                coverage[lane]={'result':'FAIL','reason':'independent continuous-screen data unavailable'}
            else:
                coverage[lane]=inspect_continuous_coverage(readings[key],coverage_marks.get(lane,[]),window,rate)
    coverage_failures=[lane for lane,detail in coverage.items() if detail['result']!='PASS']
    report = {'mode':'review','source':str(source),'checks':{
        'independent_recompute':{'result':'FAIL' if not results or invalid or not chunks_complete or clock_failures or coverage_failures
            else ('INSUFFICIENT' if mapping_counts['unresolvedAfterAlignment'] else 'PASS'),
            'detail':{'marks':len(results),'invalid':len(invalid),'plannedMatched':len(planned),
                      'mapping':mapping_counts,'eventNearbyContinuous':len(event_nearby),
                      'waveformContinuousWithoutNearbyEvent':len(continuous),
                      'defects':len(defects),'unclassified':len(pending),'clockFailures':clock_failures,
                      'clockEvidence':clock_findings,'continuousCoverage':coverage,'coverageFailures':coverage_failures,
                      'expectedCounts':expected_counts,'actualCounts':actual_counts}},
        'candidate_classification':{'result':'FAIL' if defects else ('INSUFFICIENT' if unresolved_candidates else 'PASS'),
            'detail':{'plannedMatched':len(planned),'eventNearbyContinuous':len(event_nearby),
                      'waveformContinuousWithoutNearbyEvent':len(continuous),
                      'defects':len(defects),'unclassified':len(pending),
                      'note':'Temporal proximity and continuity are not a same-event no-operation comparison.'}}},
        'results':results,'insufficient':[]}
    if original.get('mode')=='formal':
        # Recompute the *entire* capture gate. An ambiguous analyser timestamp
        # must be corroborated by the actual recording before release. Keep the
        # original failure and all its metadata in the raw capture report.
        trace=original['checks']['operation_pcm_trace']
        lanes=trace['detail']
        recorded={lane:v['mappingIssues'] for lane,v in lanes.items() if v['mappingIssues']}
        trace_valid=(set(lanes)=={'synth','master'} and recorded==observed_issues
            and (trace['result']=='PASS' or bool(resolved))
            and all(v['marks']>0 and not v['status']['pending'] and not v['status']['window_lost']
                and v['pcmPresent'] and expected_counts[lane]==v['marks']==actual_counts[lane]
                and not v['overflow'] and v['clockContinuity']['result']=='PASS'
                and lane not in clock_failures and not pcm['plannedEventsByLane'][lane]['overflow']
                and {item['id'] for item in v['mappingIssues']}=={item['id'] for item in resolved.get(lane,[])}
                for lane,v in lanes.items()))
        if resolved:
            trace_valid=(trace_valid and report['checks']['independent_recompute']['result']=='PASS'
                and report['checks']['candidate_classification']['result']=='PASS')
        trace_result={'result':'PASS' if trace_valid else 'FAIL','detail':{
            'rawResult':trace['result'],'originalIssues':recorded,'independentAlignment':resolved}}
        report['checks']['operation_pcm_trace']=trace_result
        trace_ok=trace_valid and all(original.get('checks',{}).get(name,{}).get('result')=='PASS' for name in
            ('functional_pcm_trace','functional_candidate_coverage','endurance_candidate_coverage'))
        final='FAIL' if defects else ('INSUFFICIENT' if unresolved_candidates or invalid or clock_failures or coverage_failures or
            mapping_counts['unresolvedAfterAlignment'] or not trace_ok else 'PASS')
        report['checks']['continuous_click_classification']={'result':final,'detail':{
            'traceComplete':trace_ok,'plannedMatched':len(planned),'eventNearbyContinuous':len(event_nearby),
            'waveformContinuousWithoutNearbyEvent':len(continuous),'defects':len(defects),'unclassified':len(pending)}}
        if args.review_report:
            # A standalone review must carry the capture's other checks too.
            report['checks']={**original['checks'],**report['checks']}
            historical=original.get('evidence',{}).get('stress',{}).get('switchEvidence')
            required=max(240,historical.get('required',240)) if isinstance(historical,dict) else 240
            switch_assessment=assess_switch_evidence(historical,required)
            original_endurance=original.get('checks',{}).get('endurance',{'result':'INSUFFICIENT'})
            report['checks']['endurance']={'result':original_endurance['result'] if switch_assessment['result']=='PASS'
                else ('FAIL' if original_endurance['result']=='FAIL' else switch_assessment['result']),
                'detail':{'originalCapture':original_endurance,'switchAssessment':switch_assessment}}
            for item in original['insufficient']:
                if final!='PASS' or item not in (
                    'Continuous music candidate peaks require onset-matched control and residual classification',
                    'Endurance music candidate peaks require onset-matched control and residual classification'):
                    report['insufficient'].append(item)
    if unresolved_candidates:
        report['insufficient'].append('Candidate PCM windows are preserved, but still require matching no-operation controls and classification')
    target=destination or report_path
    if target:
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    return report

try:
    result = review_selftest() if args.review_selftest else (review_report(args.review_report) if args.review_report else run())
    if result['mode']=='functional-only':
        raw_result=result
        review_path=report_path.with_name(report_path.stem+'_review.json')
        assessment_path=report_path.with_name(report_path.stem+'_assessment.json')
        try:
            review=review_report(report_path,review_path)
            combined_checks={**raw_result['checks'],'independent_recompute':review['checks']['independent_recompute'],
                'candidate_classification':review['checks']['candidate_classification']}
            insufficient=list(raw_result['insufficient'])
            if review['checks']['candidate_classification']['result']=='PASS':
                insufficient=[item for item in insufficient if item !=
                    'Continuous music candidate peaks require onset-matched control and residual classification']
        except Exception as error:
            combined_checks={**raw_result['checks'],'independent_recompute':{'result':'FAIL','detail':repr(error)}}
            insufficient=list(raw_result['insufficient'])+['Independent PCM review did not complete']
        result={'mode':'functional-assessment','rawReport':str(report_path),'reviewReport':str(review_path),
            'checks':combined_checks,'insufficient':insufficient,'startedAt':PROGRAM_STARTED_AT,
            'captureExitCode':raw_result['captureExitCode'],'captureDurationSeconds':raw_result['captureDurationSeconds'],
            'captureFinishedAt':raw_result['captureFinishedAt'],'durationSeconds':time.monotonic()-PROGRAM_START}
        result['exitCode']=int(result_requires_failure(result))
        assessment_path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        report_path=assessment_path
    if result['mode']=='formal':
        raw_result=result
        review_path=report_path.with_name(report_path.stem+'_review.json')
        assessment_path=report_path.with_name(report_path.stem+'_assessment.json')
        try:
            review=review_report(report_path,review_path)
            verdict=review['checks'].get('continuous_click_classification',{'result':'INSUFFICIENT'})
            combined_checks={**raw_result['checks'],'independent_recompute':review['checks']['independent_recompute'],
                'operation_pcm_trace':review['checks']['operation_pcm_trace'],
                'continuous_click_classification':verdict}
            insufficient=list(raw_result['insufficient'])
            if verdict['result']=='PASS':
                insufficient=[item for item in insufficient if item not in (
                    'Continuous music candidate peaks require onset-matched control and residual classification',
                    'Endurance music candidate peaks require onset-matched control and residual classification')]
        except Exception as error:
            combined_checks={**raw_result['checks'],'independent_recompute':{'result':'FAIL','detail':repr(error)}}
            insufficient=list(raw_result['insufficient'])+['Independent PCM review did not complete']
        result={'mode':'formal-assessment','rawReport':str(report_path),'reviewReport':str(review_path),
            'checks':combined_checks,'insufficient':insufficient,'startedAt':PROGRAM_STARTED_AT,
            'captureExitCode':raw_result['captureExitCode'],'captureDurationSeconds':raw_result['captureDurationSeconds'],
            'captureFinishedAt':raw_result['captureFinishedAt'],'durationSeconds':time.monotonic()-PROGRAM_START}
        result['exitCode']=int(result_requires_failure(result))
        assessment_path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        report_path=assessment_path
    if report_path:
        print(json.dumps({'mode':result['mode'],'report':str(report_path),
            'checks':{name:value['result'] for name,value in result['checks'].items()},
            'insufficient':result['insufficient']}, ensure_ascii=False, indent=2))
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    sys.exit(1 if result_requires_failure(result) else 0)
except Exception as error:
    print('[BGM browser] ' + repr(error), file=sys.stderr, flush=True)
    raise
`;

const result = spawnSync(python, ['-B', '-', ...process.argv.slice(2)], {
    cwd: root,
    input: program,
    stdio: ['pipe', 'inherit', 'inherit'],
    windowsHide: true,
});
if (result.error) {
    console.error(`Unable to launch Python: ${result.error.message}`);
    process.exitCode = 1;
} else {
    process.exitCode = result.status ?? 1;
}

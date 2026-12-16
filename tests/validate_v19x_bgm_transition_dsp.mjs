import { spawnSync } from 'node:child_process';

// The v18 harness provides a guarded loopback server, native Chrome and PCM uploads.
// No sample, DSP constant or score is duplicated in the browser.
async function render() {
    const { SoundManager }=await import('/src/audio.js');
    const { MusicEngine }=await import('/src/music_engine.js');
    const { HybridMusicController }=await import('/src/audio/stem_bgm_player.js');
    const { createBgmSampler }=await import('/src/audio/bgm_sampler.js');
    const manifest=await (await fetch('/assets/audio/manifest.json')).json();
    const rate=48000;
    const bank=createBgmSampler(new OfflineAudioContext(2,128,rate));
    const status=await bank.load(manifest,{full:true});
    if (status.loaded!==124) throw Error(JSON.stringify(status));
    const levels={sanctuary:1,combat:3,boss_calm:4,boss_rage:5};
    const scenes=Object.keys(levels), results=[];
    // Run this clock-sensitive gate without concurrent renders. A missed
    // deadline still fails; host load is never subtracted from lateSlots.
    async function live(quality,nodeCap,bufferCap,cacheMiB) {
        const ctx=new AudioContext({sampleRate:48000});
        const sm=new SoundManager({ctx,autoLoadManifest:false});
        const engine=new MusicEngine(sm,{quality,voiceEngine:'sample'});
        const music=new HybridMusicController(sm,engine,{scoreMode:'leitmotif',arrangement:'layered'});
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const physical=new Set();
        let peak=0,power=0,polls=0,leads=0,settled=0,landed=0,errors=0;
        try {
            await ctx.resume();
            await music.ready;
            const loaded=await music.loadSamples(manifest);
            if (loaded.readyRoles.length!==8 || loaded.pcmBytes>cacheMiB*2**20) throw Error('Cache '+quality);
            const create=ctx.createBufferSource.bind(ctx);
            ctx.createBufferSource=()=>{
                const src=create();
                physical.add(src);
                src.addEventListener('ended',()=>physical.delete(src),{once:true});
                peak=Math.max(peak,physical.size);
                return src;
            };
            const tap=ctx.createAnalyser();
            sm.bgmGain.connect(tap);
            const samples=new Float32Array(tap.fftSize);
            music.requestMusicalScene({scene:'combat',level:5});
            music.subscribeTexture(e=>{
                if (e.type==='bgm:note' && e.motifLead && e.played && e.voiceSource==='sample') leads++;
            });
            music.subscribeTransition(e=>{
                if (e.type==='bgm:transitionLanded') landed++;
                if (e.type==='bgm:transitionSettled') settled++;
            });
            music.start();
            const start=ctx.currentTime;
            let switched=false;
            while (ctx.currentTime-start<8) {
                await sleep(20);
                if (!switched && ctx.currentTime-start>=1) {
                    // These public calls must coalesce into one audible landing.
                    music.setSceneMode('boss');
                    music.setBossProfile('boss.abyssRite',{section:'calm'});
                    music.setRage(true);
                    switched=true;
                }
                const d=music.getMusicDiagnostics();
                if (physical.size!==d.activeBufferSources || d.sampleTickets!==d.sampleSources ||
                    d.activeOscillators!==0 || d.ownedNodes>nodeCap) errors++;
                tap.getFloatTimeDomainData(samples);
                for (const x of samples) power+=x*x;
                polls++;
            }
            sm.bgmGain.disconnect(tap);
            const d=music.getMusicDiagnostics();
            const rms=Math.sqrt(power/(polls*samples.length));
            const info={quality,peak,nodes:d.peakNodes,leads,landed,settled,errors,polls,rms,
                drops:music.director.drops,late:d.lateSlots,dup:d.duplicateSlots,fallbacks:d.sampleFallbacks};
            console.info('SM13 TR06 live '+JSON.stringify(info));
            if (!(peak>0 && peak<=bufferCap && d.peakNodes<=nodeCap && rms>.01 && leads>8 &&
                errors===0 && info.drops===0 && info.fallbacks===0 && info.late===0 && info.dup===0 &&
                landed===1 && settled===1 && music.director.profile.scene==='boss_rage' &&
                music.director.profile.id==='boss.abyssRite')) throw Error(JSON.stringify(info));
        } finally {
            await music.dispose();
            await ctx.close();
        }
    }
    await live('high',360,36,72);
    await live('medium',260,34,48);
    await live('low',180,28,28);
    async function take(from,to,seed,startBeat) {
        const key=from+'_to_'+to+'_'+seed;
        const ctx=new OfflineAudioContext(9,rate*16,rate);
        const sm=new SoundManager({ctx,autoLoadManifest:false,offline:true});
        const synth=new MusicEngine(sm,{offline:true,scoreSeed:seed,seed:seed===12087?12087:12086,
            sampler:bank,voiceEngine:'sample'});
        const music=new HybridMusicController(sm,synth,{initialMode:'synth',arrangement:'layered',scoreMode:'leitmotif'});
        await music.ready;
        if (!music.getMusicDiagnostics().truePeakProtection) throw Error('Missing limiter');
        const merge=ctx.createChannelMerger(9);
        const melody=ctx.createGain(), backing=ctx.createGain();
        sm.masterLimiter.disconnect(ctx.destination);
        for (const [bus,offset] of [[sm.bgmGain,0],[sm.masterLimiter,2],[melody,4],[backing,6]]) {
            const split=ctx.createChannelSplitter(2);
            bus.connect(split);
            split.connect(merge,0,offset);
            split.connect(merge,1,offset+1);
        }
        merge.connect(ctx.destination);
        const starts=[], drumStarts=[], leads=[];
        const schedule=synth.voices.scheduleNote.bind(synth.voices);
        synth.voices.scheduleNote=(n,options)=>{
            const v=schedule(n,options);
            if (!v || v.voiceSource!=='sample' || v.foldedMidi!==n.midi || v.osc ||
                !(v.nodes[0] instanceof AudioBufferSourceNode)) throw Error(key+' missing sample '+n.id);
            const src=v.nodes[0];
            const z=bank.zones.find(zone=>zone.id===v.zoneId);
            // Percussion is a key switch (null root), never a tuned oscillator.
            const actual=z.role==='perc' ? z.keyLo : z.rootMidi+12*Math.log2(src.playbackRate.value)-z.tuneCents/100;
            const wrongKey=z.role==='perc' && (src.playbackRate.value!==1 || z.articulation!==n.articulation);
            if (wrongKey || Math.abs(actual-n.midi)>1e-4 || (!src.loop && v.startedAt+src.buffer.duration/src.playbackRate.value<v.stopAt))
                throw Error(key+' rate/length '+n.id);
            starts.push(v.startedAt+z.leadMs/1000/src.playbackRate.value);
            if (z.role==='perc') drumStarts.push(starts.at(-1));
            if (n.motifLead) leads.push([n.startBeat,actual,n.id]);
            if (n.motifLead) v.env.connect(melody);
            else if (n.role!=='perc') v.env.connect(backing);
            return v;
        };
        music.requestMusicalScene({scene:from,level:levels[from]});
        const t=music.transport;
        t.start({manual:true,atTime:.08,startBeat});
        while (t.nextSlot<(startBeat+8)*4) t.dispatch();
        const plan=music.requestMusicalScene({scene:to,level:levels[to]});
        const T=plan.landingBeat;
        if (T!==startBeat+12) throw Error('Incorrect landing '+JSON.stringify(plan));
        while (t.nextSlot<(T+12)*4) t.dispatch();
        if (!leads.length || !leads.some(([beat])=>beat===T)) throw Error('Missing melodic relay '+key);
        const markers=[];
        const pulse=ctx.createBuffer(1,16,rate);
        pulse.getChannelData(0).fill(1);
        for (let b=T-4;b<T+10;b+=.25) {
            const marker=ctx.createBufferSource();
            marker.buffer=pulse;
            marker.connect(merge,0,8);
            marker.start(t.timeAtBeat(b));
            markers.push(t.timeAtBeat(b)*rate);
        }
        const buffer=await ctx.startRendering();
        const channel=buffer.getChannelData(8);
        const markerError=Math.max(...markers.map(frame=>{
            const n=Math.round(frame);
            for (let i=n-1;i<=n+1;i++) if (channel[i]>.49) return Math.abs(i-frame);
            return Infinity;
        }));
        if (markerError>1 || synth.director.profile.scene!==to) throw Error(key+' timing '+markerError);
        const start=Math.round(t.timeAtBeat(T-8)*rate), end=Math.round(t.timeAtBeat(T+12)*rate);
        for (let k=0;k<4;k++) {
            // Two 6 ms Web Audio compressor lookaheads and two 5 ms limiters.
            const offset=[.011,.022,0,0][k]*rate;
            const pcm=new Float32Array((end-start)*2);
            for (let c=0;c<2;c++) {
                const data=buffer.getChannelData(k*2+c);
                for (let i=start;i<end;i++) pcm[(i-start)*2+c]=data[i+offset];
            }
            const response=await fetch('/pcm/'+key+'_'+k,{method:'POST',body:pcm});
            if (!response.ok) throw Error('PCM upload failed');
        }
        results.push({key,markerError,starts:starts.map(s=>s-start/rate),frames:end-start,
            drumStarts:drumStarts.map(s=>s-start/rate),
            landing:t.timeAtBeat(T)-start/rate,leads,attacks:starts.length});
        await music.dispose();
        console.info('SM13 rendered '+key);
    }
    for (const [i,seed] of [12086,42,12087].entries()) {
        for (const from of scenes) await Promise.all(scenes.filter(to=>to!==from).map(to=>take(from,to,seed,i*16)));
    }
    bank.dispose();
    return results;
}

const verify = String.raw`
import runpy, sys, json, math, time
from pathlib import Path
import numpy as np
from scipy import signal, ndimage
sys.path.insert(0,'tests')
import bgm_offline_dsp as dsp
rate=48000

def power(x,ms,step):
    return dsp.windows_mean(np.sum(x*x,axis=1),ms*48,step*48)

def jumps(p):
    return float(np.max(np.abs(np.diff(dsp.loudness_db(p)))))

def quiet(x):
    db=dsp.loudness_db(power(x,10,5)/2)
    gap=(db < -65) & (db < ndimage.maximum_filter1d(db,201)-30)
    if np.any(np.convolve(gap.astype(int),np.ones(5),mode='valid')>=5):
        return True
    # Test every possible 30 ms interval, not just multiples of the 5 ms hop.
    frames=rate*30//1000
    sums=np.r_[0.,np.cumsum(np.mean(x*x,axis=1),dtype=np.float64)]
    energy=(sums[frames:]-sums[:-frames])/frames
    near=np.flatnonzero(energy<10**(-6.5))
    if not len(near): return False
    local=ndimage.maximum_filter1d(db,201)
    floor=local[np.minimum(len(db)-1,(near+frames//2)//240)]-30
    return bool(np.any((energy[near]<=1e-14) | (energy[near]<10**(floor/10))))

def centroid(x):
    length=9600
    weights=np.hanning(length)
    bands=np.fft.rfftfreq(length,1/rate)
    keep=(bands>=80)&(bands<=12000)
    centers=[]
    for i in range(0,len(x)-length+1,2400):
        magnitude=np.abs(np.fft.rfft(x[i:i+length]*weights[:,None],axis=0))[keep].sum(axis=1)
        if not magnitude.sum()>1e-10: raise ValueError('invalid centroid window')
        centers.append(np.dot(bands[keep],magnitude)/magnitude.sum())
    return float(np.max(np.abs(np.diff(np.log2(centers)))))

def clicks(x,starts):
    diff=np.abs(np.diff(x,axis=0))
    worst=float(diff.max())
    suspicious=0
    for i,c in zip(*np.where(diff>.08)):
        # A single-sample outlier cannot be excused by a nearby note.
        if diff[i,c]>8*np.percentile(diff[max(0,i-2400):i+2400,c],99):
            suspicious+=1
    return worst,suspicious

def impulse_share(channel,start):
    # A one/two-frame pulse occupies at most four second differences.
    # Include 1 ms on each side so the 5 ms block edge cannot split it.
    local=channel[max(0,start-48):start+240+48]
    energy=np.diff(local,n=2)**2
    total=energy.sum()
    if not total: return 0.
    return float(np.convolve(energy,np.ones(4),mode='valid').max()/total)

def high_band(bus,bed,starts,drum_starts):
    # Save individual candidates (not an automatic exemption for drum hits).
    filt=signal.butter(4,[2000,12000],fs=rate,btype='bandpass',output='sos')
    def local_db(x):
        band=signal.sosfilt(filt,x,axis=0)
        blocks=band[:len(band)//240*240].reshape(-1,240,2)
        power=np.mean(blocks**2,axis=1)
        ref=ndimage.median_filter(power,size=(9,1),mode='nearest')
        return 10*np.log10((power+1e-16)/(ref+1e-16))
    hf,backing=local_db(bus),local_db(bed)
    candidates=[]
    for i,c in zip(*np.where(hf>12)):
        at=(i+.5)*.005
        steps=abs(np.diff(bus[i*240:i*240+241,c]))
        peak=(i*240+np.argmax(steps)+1)/rate
        # A clean backing track cannot rule out corruption on the bus alone.
        # Reject isolated impulses even during an actual percussion attack.
        causal=bool(np.any((drum_starts<=peak)&(drum_starts>=peak-.015)))
        share=impulse_share(bus[:,c],i*240)
        explained=causal and backing[i,c]<min(12,hf[i,c]-6) and share<.5
        candidates.append(dict(channel=int(c),sec=at,dB=hf[i,c],backingDb=backing[i,c],
            impulseShare=share,
            nearestAttackMs=float(np.min(abs(starts-at))*1000),step=float(steps.max()),explained=bool(explained)))
    return candidates

def analyze(row,pcm):
    bus,master,melody,bed=[pcm[row['key']+'_'+str(i)].astype(float) for i in range(4)]
    for x in [bus,master,melody,bed]:
        if len(x)!=row['frames'] or not np.isfinite(x).all() or np.mean(x*x)<1e-12:
            raise ValueError('empty or invalid track '+row['key'])
    starts=np.asarray(row['starts'])
    k=signal.lfilter(dsp.SHELF_B,dsp.SHELF_A,bus,axis=0)
    k=signal.lfilter(dsp.HP_B,dsp.HP_A,k,axis=0)
    lf=signal.sosfilt(signal.butter(4,[20,120],fs=rate,btype='bandpass',output='sos'),bus,axis=0)
    peak=max(dsp.peak_stats(x)['true_peak_dbtp'] for x in (bus,master))
    diffs=[clicks(x,starts) for x in (bus,master)]
    row['hfCandidates']=high_band(bus,bed,starts,np.asarray(row.get('drumStarts',[])))
    return dict(marker=row['markerError'],silent=int(quiet(bus)),jump=max(d[0] for d in diffs),
        abnormal=sum(d[1] for d in diffs),tp=peak,clips=sum(int((abs(x)>=1).sum()) for x in (bus,master)),
        LU=jumps(power(k,400,100)),oct=centroid(bus),backing=jumps(power(bed,100,50)),low=jumps(power(lf,400,100)))

limits=dict(marker=1,silent=0,jump=.35,abnormal=0,tp=-1,clips=0,LU=2.5,oct=.5,backing=3,low=4)
def violations(row,run):
    bad=[k for k,v in row.items() if not math.isfinite(v) or v>limits[k]]
    if any(not e['explained'] for e in run['hfCandidates']):
        bad.append('unexplained high band transient')
    return bad

def drum_controls():
    import soundfile as sf
    def decode(path):
        pcm,sr=sf.read(path,always_2d=True)
        return signal.resample_poly(pcm.mean(axis=1),rate,sr)[:rate]
    paths=sorted(Path('assets/audio/bgm_samples/packs').glob('*/perc/perc_*.ogg'))
    if len(paths)!=16: raise ValueError('Incomplete percussion controls')
    drum=decode(next(p for p in paths if p.name=='perc_bassDrum_036_v1.ogg'))
    t=np.arange(2*rate)/rate
    # Steady, band-limited accompaniment keeps the other gates independent.
    rng=np.random.default_rng(141)
    pad=signal.sosfilt(signal.butter(6,750,fs=rate,output='sos'),rng.normal(size=len(t)+rate))[rate:]
    bed=np.repeat((.13*np.sin(2*np.pi*60*t)+.09*pad/pad.std()+.26*np.sin(2*np.pi*660*t))[:,None],2,axis=1)
    def probe(name,bus,backing,onset,*,corrupted=False):
        run=dict(key='control',starts=[onset],drumStarts=[onset],frames=len(t),markerError=0)
        row=analyze(run,{'control_0':bus,'control_1':bus,'control_2':bed,'control_3':backing})
        bad=violations(row,run)
        hf=run['hfCandidates']
        event=max(hf,key=lambda e:e['dB'],default=None)
        detail='' if not event else 'hf={dB:.2f} backing={backingDb:.2f} step={step:.5f} share={impulseShare:.4f} explained={explained}'.format(**event)
        print('TR03',name,detail,'abnormal',row['abnormal'],bad,'FAIL (expected)' if bad else 'PASS',flush=True)
        if not corrupted:
            if bad: raise ValueError('Rejected clean drum: '+name)
            return
        if bad!=['unexplained high band transient'] or not event or event['explained']:
            raise ValueError('HF control not independently rejected: '+name)
        if name=='unplanned 8kHz' and event['step']>=.08:
            raise ValueError('Burst no longer exercises the sub-threshold step')
        return event
    counts={amp:{'bus':0,'bed+bus':0} for amp in (.15,.22)}
    delays=(0,3,8.5,14,20)
    for delay in delays:
        onset=1-delay/1000
        pos=round(onset*rate)
        clean=bed.copy()
        clean[pos:pos+len(drum)]+=.12*drum[:,None]
        probe('clean drum '+str(delay),clean,bed,onset)
        for amp,totals in counts.items():
            for width in (1,2):
                bus=clean.copy()
                bus[rate:rate+width,0]+=amp
                polluted=bed.copy()
                polluted[rate:rate+width,0]+=amp
                for kind,backing in [('bus',bed),('bed+bus',polluted)]:
                    name=f'{kind} {delay}ms {width}f {amp}FS'
                    event=probe(name,bus,backing,onset,corrupted=True)
                    if event['impulseShare']<.5: raise ValueError('Missed impulse shape: '+name)
                    totals[kind]+=1
    for amp,totals in counts.items():
        print(f"TR03 {amp}FS clean {len(delays)}/5 PASS, bus {totals['bus']}/10 bed+bus {totals['bed+bus']}/10 FAIL (expected)")

    # Exercise the shape test directly even when the real attack stays below
    # +12 dB. Use a wider midrange pad for the full mix with cymbals/crashes.
    mid=signal.sosfilt(signal.butter(6,1800,fs=rate,output='sos'),rng.normal(size=len(t)+rate))[rate:]
    backing=bed+.055*(mid/mid.std())[:,None]
    shares=[]
    for path in paths:
        sound=decode(path)
        attack=np.pad(sound,(48,0))
        share=max(impulse_share(attack,48+offset) for offset in range(0,720,240))
        if share>=.5: raise ValueError(f'Clean attack classified as impulse: {path.name} {share}')
        shares.append(share)
        clean=backing.copy()
        clean[rate:rate+len(sound)]+=.12*sound[:,None]
        probe(path.stem,clean,backing,1.)
    print(f'TR03 clean percussion {len(shares)}/16 PASS max impulseShare={max(shares):.4f}')
    burst=bed.copy()
    burst[48000:48120,0]+=.055*np.hanning(120)*np.sin(2*np.pi*8000*np.arange(120)/rate)
    probe('unplanned 8kHz',burst,bed,.5135,corrupted=True)

def detector_controls():
    t=np.arange(2*rate)/rate
    dry=np.repeat((.05*np.sin(2*np.pi*220*t))[:,None],2,axis=1)
    starts=np.array([.2,1.011])
    gap=dry.copy()
    gap[48120:49656]=0
    spike=dry.copy()
    spike[48000,0]+=.22
    rows=[]
    for label,track in [('unaligned 32ms silence',gap),('unplanned 0.22FS spike',spike)]:
        row=dict(key='probe',starts=starts,frames=len(t),markerError=0)
        out=analyze(row,{'probe_0':track,'probe_1':track,'probe_2':dry,'probe_3':dry})
        failed=out['silent'] if track is gap else out['abnormal']
        print('TR03',label,'silent',out['silent'],'jump',out['jump'],'abnormal',out['abnormal'],
              'candidates',row['hfCandidates'][:1],'FAIL (expected)' if failed else 'MISSED',flush=True)
        rows.append(failed)
    if not all(rows): raise ValueError('TR03 detector failed a negative control')
    for ms in (30,32):
        for phase in (0,1,119,120,239):
            gap=dry.copy()
            gap[rate+phase:rate+phase+48*ms]=0
            if not quiet(gap): raise ValueError(f'Missed {ms}ms gap at phase {phase}')
        print(f'TR03 {ms}ms silence 5/5 phases FAIL (expected)')
    drum_controls()

if __name__=='__main__':
    detector_controls()
    sys.argv=['tests/bgm_sample_chrome.py','transition']
    result=runpy.run_path(sys.argv[0],run_name='__main__')
    data=result['DATA']
    runs=result['result']
    if len(runs)!=36: raise ValueError('incomplete matrix')
    broken=data[runs[0]['key']+'_0'].copy()
    broken[48000:49920]=0
    if not quiet(broken): raise ValueError('missed 40 ms gap')
    print('FAIL (expected) 40ms silence')
    broken[49000]=.5
    if clicks(broken,np.array([0]))[0]<=.35: raise ValueError('missed step')
    print('FAIL (expected) 0.5FS discontinuity')
    stats={}
    failed=[]
    for run in sorted(runs,key=lambda r:r['key']):
        key=run['key']
        row=stats[key]=analyze(run,data)
        bad=violations(row,run)
        if bad: failed.append([key,bad])
        print(key,' '.join(f'{k}={v:.5f}' for k,v in row.items()),bad,flush=True)
    out=Path('scratch/bgm_sample_audit')/('tr03_'+str(time.time_ns())+'.json')
    out.write_text(json.dumps(stats,indent=2),encoding='utf8')
    out.with_suffix('.events.json').write_text(json.dumps(runs,indent=2),encoding='utf8')
    print('TR04 native BufferSource checks',sum(r['attacks'] for r in runs),'HF candidates',
          sum(len(r['hfCandidates']) for r in runs))
    print('TR03',len(stats)-len(failed),'/',len(stats),'report',out,'failures',len(failed))
    if failed: sys.exit(1)
`;

const result=spawnSync('python',['-B','-X','utf8','-c',verify],{
    input:'('+render.toString()+'\n)()',stdio:['pipe','inherit','inherit'],timeout:780000,
});
if (result.error) throw result.error;
if (result.status!==0) process.exitCode=result.status ?? 1;
else await import('./validate_v19x_bgm_leitmotif_dsp.mjs');

"""Phase 8. All acoustic decisions use freshly rendered, matched stereo samples."""
from collections import Counter
from hashlib import sha256
from itertools import combinations
import json
from pathlib import Path
import runpy
import sys
import time

import numpy as np
from scipy import signal, ndimage

import bgm_offline_dsp as dsp
from bgm_modern_mix_metrics import RATE, PRESETS, bands, filtered, tbr95
from bgm_sample_metrics import rms, OUT

PACK = 'a6e180fba77054a9fd530c6f5b17a3c6bfc2948c140e2e5aea334ccbfe592b98'
ROOT = Path(__file__).resolve().parents[1]
DRUMS = {'kick','snare','snareGhost','hatClosed','hatOpen','shaker','tomHigh','tomMid','tomLow','taiko','crash','gong'}
LOW = {'kick','timpani','bassDrum','taiko'}
FILLS = {
    4:'12S86 14H96 15L108', 8:'10S78 11S86 12H94 13M100 14L108 15K114',
    12:'12H91 13M99 14S107 15L114', 16:'8S76 9S84 10H91 11H97 12M104 13L110 14T119',
    60:'0S106 1S107 2S108 3H109 4S110 5S111 6H112 7M113 8S114 9S115 10H116 11M117 12M118 13L119 14T120',
    64:'8S88 9H95 10H99 11M104 12M108 13L114 14T120 14K112'}
CODE = dict(snare='S',tomHigh='H',tomMid='M',tomLow='L',kick='K',taiko='T')
SECTIONS = ['Exposition','Drive','Climax','Breakdown','Build','Drop']


def require(ok, label):
    if not ok:
        raise ValueError(label)


def manifest():
    path = ROOT / 'assets/audio/bgm_samples/packs' / PACK / 'bgm_samples_manifest.json'
    raw = json.loads(path.read_text('utf8'))
    zones = {z['id']:z for z in raw['zones']}
    require(len(zones)==len(raw['zones'])==144 and raw['packHash']==PACK, 'PF01 identity')
    return zones


def verify_file(z):
    require(sha256((ROOT/z['url']).read_bytes()).hexdigest()==z['sha256'], 'PF01 SHA')


def budget(ids, size, tier, *, ledger=None):
    # The offline decoder and the live rig share the residency check. Count
    # distinct, buffer-backed IDs, not the loader's advertised total.
    nodes, buffers, count, mib = [(360,36,144,72),(260,34,141,48),(180,28,128,28)][tier]
    require(len(set(ids))==len(ids)==count and 0 < size <= mib*2**20, 'PF08 residency')
    if ledger is not None:
        require(0 < ledger['owned']==ledger['actual']<=nodes and 0 < ledger['buffers']<=buffers, 'PF08 physical')


def decoded(ids, zones):
    require(len(ids)==144 and set(ids)==set(zones), 'PF01 buffers')


def db(x):
    require(x.size and np.isfinite(x).all(), 'invalid PCM')
    return 20*np.log10(max(rms(x),1e-12))


def energy(x):
    require(len(x)>0 and db(x)>-55,'PF03 silence')


def eq(filters):
    require(len(filters)==4 and all(g>=-4 and (g>=0 or q>=3.5)
            for hz,q,g in filters if hz>=2000), 'PF02 EQ')


def pick_share(x):
    require(db(x)>-90, 'PF02 silent root')
    x=x.astype(float)/rms(x)
    power=np.mean(abs(np.fft.rfft(x*np.hanning(len(x))[:,None],axis=0))**2,axis=1)
    f=np.fft.rfftfreq(len(x),1/RATE)
    return power[(f>=3500)&(f<=10000)].sum()/power[(f>=150)&(f<=16000)].sum()


def resonance_bins(body, midi):
    f, p = signal.welch(body, fs=RATE, nperseg=4096, axis=0)
    power = 10*np.log10(p.mean(axis=1)+1e-20)
    hz = 440*2**((midi-69)/12)
    # A shoulder of a neighbouring harmonic is not a fixed peak. Only a
    # local maximum in the same FFT bin can vote for a shared resonance.
    maxima = np.zeros(len(f), dtype=bool)
    maxima[signal.find_peaks(power)[0]] = True
    nonharmonic = abs(f-np.round(f/hz)*hz)>24
    return maxima & nonharmonic & (f>=2500) & (f<=10000) & (power-ndimage.median_filter(power,31)>12)


def check_resonances(peaks):
    require(len(peaks)==11 and np.max(np.sum(peaks,axis=0))<=5,'PF02 fixed peak')


def roots(stats, data, zones):
    eq(stats['pick']['filters'])
    keys=sorted(stats['pairs'])
    plucks=[z for z in zones.values() if z['role']=='pluck']
    require(len(keys)==11 and keys==sorted(z['rootMidi'] for z in plucks) and
            all(z['leadMs']<=2 for z in plucks) and all(any(z['keyLo']<=k<=z['keyHi']
            and abs(z['rootMidi']-k)<=3 for z in plucks) for k in range(48,89)), 'PF02 coverage')
    ratios=[]
    peaks=[]
    for k in keys:
        a,b=[data[f'pick{version}_{k}'] for version in (1,2)]
        require(a.shape==b.shape==(16800,2),'PF02 window')
        ratios.append([10*np.log10(pick_share(b[s])/pick_share(a[s]))
                       for s in (slice(0,3840),slice(3840,None))])
        peaks.append(resonance_bins(b[3840:],k))
    check_resonances(peaks)
    delta=np.asarray(ratios)[:,0]
    print('PF02 attack/body dB',dict(zip(keys,np.round(ratios,3).tolist())), 'median',np.median(delta))
    require(np.median(delta)>=3 and (delta>=2).sum()>=8,'PF02 pick')
    return dict(zip(keys,ratios))


def duration(kind, sec, natural):
    require(sec>=.95*natural and (kind not in ('gong','crash') or sec>=2.5),'PF03 tail')


def choke(before, after):
    require(db(before)>-65 and db(before)-db(after)>=35, 'PF03 choke')
    return db(before)-db(after)


def kit(stats, data, zones):
    items=stats['drums']
    require(len(items)==24 and {i['id'] for i in items}==
            {z['id'] for z in zones.values() if z['articulation'] in DRUMS}, 'PF03 variants')
    x=data['kit']
    for n in items:
        part=x[round(n['when']*RATE):round(n['end']*RATE)]
        energy(part)
        duration(n['kind'],len(part)/RATE,n['duration'])
        n['rmsDb']=db(part)
        if n['kind'] in ('crash','gong'):
            require(db(part[72000:])>-90,'PF03 missing resonance')
    event=stats['choke']
    t=round(event['at']*RATE)
    loss=choke(x[t-960:t],x[t+576:t+1536])
    require(.006-1/RATE<=event['openEnd']-event['at']<=.008+1/RATE,'PF03 choke timing')
    print('PF03 drums',len(items),'min dBFS',min(n['rmsDb'] for n in items),'choke dB',loss)
    return loss


def section(bar):
    return SECTIONS[sum(bar>=b for b in (17,33,49,57,61))]


def span(notes, first, last):
    return [n for n in notes if 4*(first-1)<=n['beat']<4*last]


def drums(part):
    return [n for n in part if n['role']=='perc']


def grids(part, kinds):
    return {n['beat']%64 for n in drums(part) if n['kind'] in kinds}


def vector(part):
    hits=drums(part)
    kinds=Counter(n['kind'] for n in hits)
    def short(role):
        seq=[v for v in part if v['role']==role and not v['lead'] and not v['theme']]
        return sum(v['art']=='spiccato' for v in seq)/max(len(seq),1)
    return dict(low=len(grids(part,LOW)),mid=sum(kinds[k] for k in ['snare','snareGhost','frameDrum','rim']),
                high=sum(kinds[k] for k in ['shaker','hatOpen','hatClosed','cymbal','crash']),
                kicks=kinds['kick'],snares=kinds['snare'],toms=sum(kinds[k] for k in kinds if k.startswith('tom')),
                strings=short('strings'),bass=short('bass'),lanes=len({n['lane'] for n in part}),
                silence=1-len({n['beat'] for n in hits})/256,
                fill=[(n['beat']%64,n['kind']) for n in hits if n.get('fill')])


def variation(vectors, differences):
    require(len(vectors)==4 and all(sum(a[k]!=b[k] for k in a)>=differences
            for a,b in combinations(vectors,2)), 'PF05 repeated score')


def check_fill(b, part):
    hits=drums(part)
    seq=[n for n in hits if n.get('fill')]
    actual=' '.join(str(n['slot'])+CODE.get(n['art'],'?')+str(n['velocity']) for n in seq)
    require(actual==FILLS[b] and all(n.get('fill') or n['slot']<seq[0]['slot'] for n in hits)
            and (b<60 or all(n['slot']!=15 for n in hits)),f'PF06 F{b}')


def bow(share):
    require(share>=.8,'PF07 bow')


def dynamics(values, minimum):
    require(len(values)>1 and np.std(values)>=minimum,'PF07 velocity')
    return np.std(values)


def motif(notes):
    require(notes==[62,63,62,57],'PF09 semitone')


def action(notes):
    middle=span(notes,17,48)
    v=vector(middle)
    bow(v['strings'])
    marks=[n for n in middle if n.get('intent')=='marcato']
    require(v['bass']>=.70 and marks and all(n['art']=='staccato' for n in marks),'PF07 action')
    for name,hits,lo,hi in [('ghost',[n for n in drums(notes) if n['kind']=='snareGhost'],38,52),
            ('accent',[n for n in drums(notes) if n['accent'] and not n.get('fill') and not n['build']],105,122)]:
        require(hits and all(lo<=n['velocity']<=hi for n in hits),'PF07 '+name)
    return {r:dynamics([n['velocity'] for n in notes if ('lead' if n['lead'] else n['role'])==r],
                       10 if r=='lead' else 8) for r in ('strings','bass','pluck','lead')}


def safety(x, gr):
    require(len(gr)>0 and np.isfinite(gr).all() and np.isfinite(x).all(),'PF04 invalid')
    peak=dsp.peak_stats(x)
    row=dict(tp=peak['true_peak_dbtp'],clips=peak['clip_samples'],step=np.abs(np.diff(x,axis=0)).max(),
             gr95=np.percentile(gr,95),heavy=np.mean(np.asarray(gr)>4))
    require(row['tp']<=-1 and not row['clips'] and row['gr95']<=3 and row['step']<=.35,'PF04 '+str(row))
    return row


def analyze(key,take,data,zones):
    x,stem=data[key],data[key+'_stem']
    bar=240/take['bpm']
    def clip(a,b,pcm=x):
        return pcm[round((.08+(a-1)*bar)*RATE):round((.08+b*bar)*RATE)]
    require(x.shape==stem.shape and len(x)>=round((.08+take['bars']*bar)*RATE),'PF05 missing frames')
    part=clip(3,10)
    lufs=dsp.loudness(part)['lufs']
    spectrum=bands(part)
    # Measure before judging. A failed GR or section contrast must not hide
    # the punch readings. Short preset takes have no 64-bar section contrast.
    loud=None
    if key not in PRESETS:
        loud=[dsp.loudness(clip(a,b))['lufs'] for a,b in [(41,48),(49,56),(61,64)]]
    segment=part if key in PRESETS else clip(17,48)
    full=tbr95(segment)
    low=tbr95(filtered(segment,35,140))
    summary=dict(lufs=lufs,harsh=spectrum['pct']['harsh'],contrast=loud,
                 tbr95=dict(full=full,low=low,bars=[3,10] if key in PRESETS else [17,48]))
    try:
        report=safety(x,take['gr'])
    except ValueError as error:
        # PF04 includes tp/clips/step/gr95 in the exception itself.
        print(key,'metrics',error,json.dumps(summary,default=lambda v:v.item()),flush=True)
        raise
    print(key,'metrics',json.dumps({**report,**summary},default=lambda v:v.item(),allow_nan=False),flush=True)
    report.update(lufs=lufs,bands=spectrum)
    notes=take['voices']
    for n in notes:
        z=zones[n['zone']]
        require(z['role']==n['role'] and z['keyLo']<=n['midi']<=z['keyHi'] and n['end']>n['start'],'PF07 zone')
        n['art']=z['articulation']
        if n['role']=='perc':
            require(n['art']==n['kind'],'PF06 wrong drum')
    if key in PRESETS:
        energy(clip(3,10,stem))
        require(report['bands']['pct']['harsh']<=3.2,'PF02 harsh')
        return report
    require(take['form']==[[i%64+1,section(i%64+1),i*4] for i in range(66)],'PF05 phase')
    lead=[n for n in notes if n['lead']]
    motif([n['structural'] for n in lead[:4]])
    require(any(n['beat']==256 and n['structural']==62 for n in lead),'PF05 seam')
    t=round((.08+64*bar)*RATE)
    seam=x[t-9600:t+9600]
    require(np.min(dsp.windows_mean((seam**2).mean(axis=1),1440,1))>1e-10,'PF05 seam gap')
    parts=[span(notes,i+1,i+16) for i in range(0,64,16)]
    vectors=[vector(p) for p in parts]
    combat=take['scene']=='combat'
    variation(vectors,3 if combat or take['scene']=='boss_rage' else 1)
    for i,row in enumerate(vectors):
        row['lufs']=dsp.loudness(clip(16*i+1,16*i+16))['lufs']
    report['cycles']=vectors
    report['sections']={name:dict(lufs=dsp.loudness(clip(a,b))['lufs'],bands=bands(clip(a,b)))
                        for name,a,b in zip(SECTIONS,[1,17,33,49,57,61],[16,32,48,56,60,64])}
    if combat:
        patterns=[{(n['art'],n['beat']%64) for n in drums(p)} for p in parts]
        j=[len(a&b)/len(a|b) for a,b in zip(patterns,patterns[1:])]
        require(max(j)<.85 and 1-vectors[2]['silence']>=1.25*(1-vectors[0]['silence']),'PF05 grids')
        added={n['lane'] for n in parts[2]}-{n['lane'] for n in parts[0]}
        require(len(added)>=2,'PF05 lanes')
        heavy,thin=[len(grids(span(notes,a,a+7),LOW)) for a in (41,49)]
        build=[len({n['beat'] for n in drums(span(notes,b,b))}) for b in (57,58,59,60)]
        require(heavy>0 and thin<=.4*heavy and 0<build[0]*1.5<=build[-1],'PF05 density')
        report.update(jaccard=j,build=build,heavyGrids=[heavy,thin],contrast=loud,added=sorted(added))
        require(min(loud[0],loud[2])-loud[1]>=2,'PF05 LU '+str(loud))
    if key=='combat_5':
        for b in FILLS:
            check_fill(b,span(notes,b,b))
            energy(clip(b,b,stem)[round((min(n['slot'] for n in drums(span(notes,b,b))
                                                if n.get('fill'))/16)*bar*RATE):])
        for b in [61,65]:
            require(any(n['art']=='crash' and n['slot']==0 for n in span(notes,b,b)),'PF06 crash')
    if key in ('combat_5','boss_rage_5'):
        report['std']=action(span(notes,1,64))
    if key!='sanctuary_1':
        energy(clip(17,48,stem))
        report.update(full=full,low=low)
        print(key,'PF04 TBR95',full,low,'PF05 cycles',vectors,flush=True)
        if combat:
            require(2.3<=full<=3.2 and 2.5<=low<=3.5,'PF04 combat')
        elif key=='boss_rage_5':
            require(2.4<=full<=3.3 and 2.8<=low<=3.8,'PF04 rage')
        else:
            require(3<=low<=4,'PF04 calm')
    return report


def control_picks(zones):
    # A broadband attack over a harmonic bed, plus an independent reference.
    keys=sorted(z['rootMidi'] for z in zones.values() if z['role']=='pluck')
    stats=dict(pairs=keys,pick=dict(filters=[[330,1,-2],[1900,.9,.8],[4050,3.6,-3.9],[4950,1,0]]))
    data={}
    rng=np.random.default_rng(186)
    t=np.arange(16800)/RATE
    for k in keys:
        body=.06*np.sin(2*np.pi*440*2**((k-69)/12)*t[:,None])
        noise=.03*rng.standard_normal((16800,2))
        data[f'pick1_{k}']=body+.1*noise
        data[f'pick2_{k}']=body+noise
    return stats,data


def control_kit(zones):
    hits=[]
    cursor=0
    for z in zones.values():
        if z['articulation'] not in DRUMS:
            continue
        samples=round(z['frames']*RATE/z['sampleRate'])
        hits.append(dict(id=z['id'],kind=z['articulation'],when=cursor/RATE,
                         end=(cursor+samples)/RATE,duration=samples/RATE))
        cursor+=samples
    stats=dict(drums=hits,choke=dict(at=cursor/RATE,openEnd=cursor/RATE+.007))
    x=np.zeros((cursor+1800,2),dtype=np.float32)
    x[:cursor]=.08*np.sin(2*np.pi*300*np.arange(cursor)/RATE)[:,None]
    return stats,dict(kit=x)


def control_take(zones):
    # Smallest complete 66-bar take with three seconds in the four-bar Drop.
    bar=.75
    form=[[i%64+1,section(i%64+1),4*i] for i in range(66)]
    notes=[]
    def add(b,slot,role,art,velocity,**extra):
        z=next(z for z in zones.values() if z['role']==role and z['articulation']==art)
        beat=4*(b-1)+slot/4
        start=.08+beat*bar/4
        n=dict(beat=beat,slot=slot,role=role,kind=art,zone=z['id'],midi=z['keyLo'],
               velocity=velocity,lane=art,start=start,end=start+.06,accent=False,build=False,
               lead=False,theme=False)
        n.update(extra)
        notes.append(n)

    for b in range(1,67):
        for slot,midi,v in zip((0,4,8,12),(62,63,62,57),(105,64,90,78)):
            add(b,slot,'cello','sustain',v,lead=True,structural=midi)
        if b<=16:
            add(b,0,'perc','kick',110,accent=True)
        elif b<=48:
            for slot in ([2,6] if b<=32 else [1,4,8,12]):
                add(b,slot,'perc','snareGhost' if slot==2 else 'kick',45 if slot==2 else 110)
            if b>32:
                add(b,3,'perc','shaker',70)
                add(b,9,'brass','staccato',80,intent='marcato',lane='brass')
            for role in ('strings','bass','pluck'):
                add(b,0,role,'pluck' if role=='pluck' else 'spiccato',64 if b%2 else 96)
        elif 57<=b<60:
            add(b,0,'perc','snare',90,build=True)
        if b in (61,65):
            add(b,0,'perc','crash',110)
        for token in FILLS.get(b,'').split():
            code=next(c for c in token if c.isalpha())
            slot,v=token.split(code)
            kind=next(k for k,c in CODE.items() if c==code)
            add(b,int(slot),'perc',kind,int(v),fill='F'+str(b))
    take=dict(bpm=240/bar,scene='combat',bars=66,voices=notes,form=form,gr=[1.0])
    t=np.arange(round((.08+66*bar)*RATE))/RATE
    tone=.045*np.sin(2*np.pi*75*t)+.012*np.sin(2*np.pi*450*t)
    tone[(t>=.08+48*bar)&(t<.08+56*bar)]*=.5
    # Retain the old percussion bed when muting the added kit. Its RMS is
    # nonzero, so only the real mix TBR can reject the missing attacks.
    bed=np.repeat(tone[:,None],2,axis=1).astype(np.float32)
    hits=bed*(.30*np.sin(2*np.pi*12.5*t[:,None])).astype(np.float32)
    data=dict(combat_5=bed+hits,combat_5_stem=.16*bed+hits)
    muted=dict(combat_5=bed,combat_5_stem=.16*bed)
    return take,data,muted


def negative_controls():
    from contextlib import redirect_stdout
    from io import StringIO
    rejected=[]

    def evaluate(fn,*args):
        with redirect_stdout(StringIO()):
            return fn(*args)

    def reject(label,fn,*args):
        try:
            evaluate(fn,*args)
        except ValueError as error:
            if str(error)!=label and not str(error).startswith(label+' '):
                raise
            rejected.append(label)
            print('FAIL (expected)',label)
            return
        raise RuntimeError('PF12 false pass: '+label)

    zones=manifest()
    ids=list(zones)
    loaded=dict(loaded=144,ids=ids,pcmBytes=73289648)
    decoded(ids,zones)
    budget(ids,loaded['pcmBytes'],0,ledger=dict(owned=238,actual=238,buffers=36))
    missing={**loaded,'ids':ids[1:]}
    reject('PF01 buffers',decoded,missing['ids'],zones)
    reject('PF08 residency',budget,missing['ids'],missing['pcmBytes'],0)
    print('PF12 loaded=144 missing buffer: PF01 + PF08 rejected')
    def low_budget(resident,size,actual):
        budget(resident,size,2,ledger=dict(owned=176,actual=actual,buffers=28))
    low_budget(ids[:128],26000000,176)
    reject('PF08 physical',low_budget,ids[:128],26000000,177)
    reject('PF08 residency',low_budget,ids,70000000,176)
    verify_file(zones[ids[0]])
    reject('PF01 SHA',verify_file,dict(zones[ids[0]],sha256='0'*64))

    picks,pick_data=control_picks(zones)
    evaluate(roots,picks,pick_data,zones)
    old=dict(filters=[[330,1,-2],[1900,.9,.8],[2795,9,-10.2],[4950,0,-11]])
    reject('PF02 EQ',roots,dict(picks,pick=old),pick_data,zones)
    spike=np.sin(2*np.pi*427*np.arange(12960)/4096)
    for k in picks['pairs']:
        pick_data[f'pick2_{k}'][3840:]+=spike[:,None]
    reject('PF02 fixed peak',roots,picks,pick_data,zones)

    drums_meta,drum_data=control_kit(zones)
    evaluate(kit,drums_meta,drum_data,zones)
    truncated=[dict(n,end=n['when']+.24) if n['kind']=='crash' else n for n in drums_meta['drums']]
    reject('PF03 tail',kit,dict(drums_meta,drums=truncated),drum_data,zones)
    ringing=drum_data['kit'].copy()
    at=round(drums_meta['choke']['at']*RATE)
    ringing[at:]=ringing[at-1800:at]
    reject('PF03 choke',kit,drums_meta,dict(kit=ringing),zones)

    take,data,muted=control_take(zones)
    key='combat_5'
    reject('PF04',safety,data[key][:4800],[5.])
    evaluate(analyze,key,take,data,zones)
    reject('PF03 silence',kit,drums_meta,dict(kit=np.zeros_like(ringing)),zones)
    reject('PF04 combat',analyze,key,take,muted,zones)
    print('PF12 new drums removed: PF03 + PF04 rejected')

    notes=take['voices']
    repeated=[dict(n,beat=n['beat']+64*i) for i in range(4) for n in span(notes,1,16)]
    sustain=next(z for z in zones.values() if z['role']=='strings' and z['articulation']=='sustain')
    faults={
        'PF05 repeated score':repeated+span(notes,65,66),
        'PF06 F64':[n for n in notes if n.get('fill')!='F64'],
        'PF07 bow':[dict(n,zone=sustain['id'],midi=sustain['rootMidi']) if n['role']=='strings' else n for n in notes],
        'PF07 velocity':[dict(n,velocity=76) if n['role']!='perc' else n for n in notes],
        'PF09 semitone':[dict(n,structural=64) if n['lead'] and n['beat']==1 else n for n in notes],
    }
    for label,voices in faults.items():
        reject(label,analyze,key,dict(take,voices=voices),data,zones)
    # The two paired faults each reject twice. The additional GR fault proves
    # the safety entry point itself cannot silently turn into a no-op.
    require(len(rejected)==14+2+1,'PF12 incomplete controls')
    print('PF12 controls',len(rejected)-3,'rejected, both paired gates and safety verified',
          len(rejected),'rejections')


def main():
    negative_controls()
    if sys.argv[1:]==['--self-test']:
        return
    zones=manifest()
    for z in zones.values():
        verify_file(z)
    sys.argv=['tests/bgm_sample_chrome.py','punch']
    run=runpy.run_path(sys.argv[0],run_name='__main__')
    stats,data=run['result'],run['DATA']
    require(run['browser'].version.startswith('159.') and stats['hash']==PACK,'PF01 capture identity')
    decoded(stats['ids'],zones)
    budget(stats['ids'],stats['pcmBytes'],0)
    require(0<stats['pcmBytes']<=72*2**20,'PF08 High PCM')
    keys={'sanctuary_1','combat_3','combat_5','boss_calm_4','boss_rage_5',*PRESETS}
    require(keys==set(stats['takes']),'PF05 missing take')
    OUT.mkdir(parents=True,exist_ok=True)
    out=OUT/('pf_'+str(time.time_ns())+'.json')
    report=dict(capture=stats,metrics={},failures=[])
    for key,fn in [('roots',lambda:roots(stats,data,zones)),('kit',lambda:kit(stats,data,zones)),
                   *((k,lambda k=k:analyze(k,stats['takes'][k],data,zones)) for k in sorted(keys))]:
        try:
            report['metrics'][key]=fn()
        except ValueError as error:
            report['failures'].append([key,str(error)])
            print('FAIL',key,error,flush=True)
    if all(k in report['metrics'] for k in PRESETS):
        spread=np.ptp([report['metrics'][k]['lufs'] for k in PRESETS])
        if spread>1:
            report['failures'].append(['PF02 LUFS spread',spread])
    out.write_text(json.dumps(report,ensure_ascii=False,default=lambda v:v.item(),allow_nan=False),encoding='utf8')
    print(out,'failures',report['failures'])
    if report['failures']:
        raise SystemExit(1)


if __name__=='__main__':
    main()

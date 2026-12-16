"""T15b: compare paired, freshly decoded stereo taps from the production graph."""
import json
import math
import runpy
import sys
import time

import numpy as np
from scipy import signal
import soundfile as sf

import bgm_offline_dsp as dsp
from bgm_sample_metrics import ABSOLUTE, measure, rms

RATE = dsp.RATE
SCENES = ('sanctuary', 'combat', 'boss_calm', 'boss_rage')
PRESETS = ('relay', 'harpsichord_bell', 'glass_bell', 'organ_choir', 'warm_cello', 'dark_brass')
MODES = ('classic', 'modern')
EDGES = (20, 60, 150, 400, 1000, 3500, 7000, 12000, 18000)
BANDS = ('sub', 'bass', 'lowMid', 'body', 'presence', 'harsh', 'brilliance', 'air')
RANGES = (
    ((3.5,10),(27,36),(27,36),(18,26),(3.5,8),(.07,.40),(.008,.060),(.001,.012)),
    ((4.5,10),(38,48),(21,31),(12,20),(5,9),(1.3,2.3),(.45,1.30),(.035,.30)),
    ((1.8,5),(17,26),(15,24),(22,32),(21,30),(2,3.5),(.22,.90),(.015,.24)),
    ((5.5,11),(45,56),(11,19),(13,21),(6,11),(1.3,2.3),(.40,1.35),(.030,.27)),
)
PEAKS = {'harpsichord_bell':(2795,4), 'glass_bell':(3803,3), 'dark_brass':(2742,4)}


def check_pcm(x, frames):
    if x is None or x.shape != (frames,2) or not np.isfinite(x).all() or rms(x) <= 1e-8:
        raise ValueError('missing, silent or invalid stereo PCM')


def spectrum(x):
    f, p = signal.welch(x.astype(float), fs=RATE, nperseg=8192, noverlap=4096, axis=0)
    return f, p.mean(axis=1)


def bands(x):
    f, p = spectrum(x)
    valid = (f>=20) & (f<=18000)
    total = p[valid].sum()
    if total <= 0:
        raise ValueError('no in-band power')
    return dict(pct={name:100*p[(f>=lo)&(f<hi)].sum()/total
                     for name,lo,hi in zip(BANDS,EDGES,EDGES[1:])},
                centroid=(f[valid] @ p[valid])/total)


def filtered(x, lo, hi=None):
    sos = signal.butter(4, lo if hi is None else [lo,hi],
                        btype='highpass' if hi is None else 'bandpass',fs=RATE,output='sos')
    return signal.sosfilt(sos,x,axis=0)


def pocket(lead, acc, active):
    # T15a masking_metrics integrates the two-channel Welch power in [1k,3.5k).
    # A Butterworth RMS ratio includes adjacent partials and weights the edges
    # differently. Keep it for comparison and for the discontinuous activity mask.
    f, pl = spectrum(lead)
    _, pa = spectrum(acc)
    band = (f >= 1000) & (f < 3500)
    lead_power, acc_power = pl[band].sum(), pa[band].sum()
    if min(lead_power, acc_power) <= 0:
        raise ValueError('missing Lead or Acc presence power')
    lp = filtered(lead,1000,3500)
    ap = filtered(acc,1000,3500)
    def ratio(a,b):
        return 20*math.log10(rms(a)/rms(b))
    return dict(leadDb=dsp.db20(rms(lead)), accDb=dsp.db20(rms(acc)),
                overall=ratio(lead,acc), presence=10*math.log10(lead_power/acc_power),
                filteredPresence=ratio(lp,ap),
                activeOverall=ratio(lead[active],acc[active]), activePresence=ratio(lp[active],ap[active]),
                activeFrames=int(active.sum()))


def tbr95(x):
    # Same mono sum, rectangular windows, padding and activity mask as T15a.
    sq = x.astype(float).mean(axis=1)**2
    fast,slow = [np.sqrt(np.convolve(sq,np.ones(w)/w,mode='same')+1e-16) for w in (240,3840)]
    active = slow > 10**(-50/20)
    if active.sum()<100:
        raise ValueError('TBR insufficient activity')
    return np.percentile(20*np.log10(fast[active]/slow[active]),95)


def analyze(name, meta, data):
    bpm, bars = meta['bpm'], meta['bars']
    start = round((.08+480/bpm)*RATE)
    frames = round((bars-2)*240/bpm*RATE)
    section = slice(start,start+frames)
    def read(pair):
        x = data.get(name+'_'+pair)
        if x is None:
            raise ValueError(name+' missing '+pair)
        y = x[section]
        check_pcm(y,frames)
        return y
    mix = read('mix')
    out = bands(mix)
    out['lufs'] = dsp.loudness(mix.astype(float))['lufs']
    if meta['mode']=='reference':
        return out
    active = np.zeros(frames,dtype=bool)
    voices = meta['voices']
    if not voices or not meta['gr'] or not np.isfinite(meta['gr']).all():
        raise ValueError(name+' no voices/GR')
    for v in voices:
        if v['lead']:
            active[max(0,round(v['when']*RATE)-start):max(0,round(v['until']*RATE)-start)] = True
    lead = read('lead')
    out['pre'] = pocket(read('rawLead'),read('rawAcc'),active)
    out['post'] = pocket(lead,read('acc'),active)
    out['leadLU'] = dsp.loudness(lead.astype(float))['lufs']
    out['hits'] = meta['hits']
    out['velocity'] = {role:sorted(set(v['velocity'] for v in voices if v['role']==role))
                       for role in sorted(set(v['role'] for v in voices))}
    out['pathsDb'] = {p:dsp.db20(rms(read(p))) for p in ('master','delay','cathedral','hall')}
    f,p = spectrum(lead)
    out['boxPct'] = 100*p[(f>=250)&(f<=500)].sum()/p[(f>=20)&(f<=18000)].sum()
    if meta['preset'] in PEAKS:
        hz = PEAKS[meta['preset']][0]
        out['peakDb'] = dsp.db10(p[np.abs(f-hz)<=15].max()/np.median(p[(f>=2500)&(f<=6000)]))
    if meta['preset']:
        out['tp'] = dsp.peak_stats(data[name+'_mix'])['true_peak_dbtp']
        return out
    wet = read('hall')
    out['wet'] = dict(**bands(wet),relativeDb=dsp.db20(rms(wet)/rms(mix)))
    summed = wet.astype(float)+read('cathedral')+read('delay')
    out['combinedWet'] = dict(**bands(summed),relativeDb=dsp.db20(rms(summed)/rms(mix)))
    out['corrLowMid'] = np.corrcoef(filtered(mix,120,500).T)[0,1]
    out['corrHigh'] = np.corrcoef(filtered(mix,3500).T)[0,1]
    out['tbr95'] = tbr95(mix)
    out['gr95'] = np.percentile(meta['gr'],95)
    out['heavy'] = float(np.mean(np.array(meta['gr'])>4))
    out['step'] = float(np.max(np.abs(np.diff(data[name+'_mix'],axis=0))))
    out['lrDb'] = {}
    for seat in ('cello','strings','choirL','choirR'):
        if any((v['role'] if seat in ('strings','cello') else v['seat'])==seat and not v['lead'] for v in voices):
            group = read(seat)
            out['lrDb'][seat] = dsp.db20(rms(group[:,1])/rms(group[:,0]))
    return out


def verify(stats,data,folder,report):
    failures = report['failures']
    results = report['takes']
    def gate(label,ok,value):
        if not ok:
            failures.append([label,value])
            print('FAIL',label,value,flush=True)

    expected = {mode+'_'+item for mode in MODES for item in SCENES+PRESETS}
    expected.update('reference_'+s for s in SCENES)
    if (stats['skipped'] or stats['rate']!=RATE or stats['loaded']!=124 or set(stats['takes'])!=expected):
        raise ValueError('missing take, skipped render or incomplete bank')
    for key in sorted(expected):
        results[key] = analyze(key,stats['takes'][key],data)
    solos = {}
    for role in ('pluck','perc'):
        path = folder/(role+'.wav')
        sf.write(path,data[role],RATE,subtype='FLOAT')
        solos[role] = dsp.solo_metrics(path,role,96 if role=='pluck' else 120,True)
    print('Scene / take     LUFS   Sub Bass LowMid Body Pres Harsh Brill Air (%)   L/A dB (overall, presence)')
    pans = {}
    for i,scene in enumerate(SCENES):
        key = 'modern_'+scene
        m,c = results[key],results['classic_'+scene]
        info = stats['takes'][key]
        for mode in ('reference',*MODES):
            name = mode+'_'+scene
            r = results[name]
            print(scene,mode,round(r['lufs'],4),' '.join(f'{x:.7g}' for x in r['pct'].values()),
                  [round(r['post'][k],4) for k in ('overall','presence')] if mode!='reference' else '-')
        for v in info['voices']:
            if v['port'] is None:
                gate('MM06 missing Stage port',False,v)
            if not v['lead'] and v['role']=='strings':
                pans.setdefault('allStrings',[]).append(v['pan'])
            pans.setdefault(v['seat'],[]).append(v['pan'])
        gap = m['post']['presence']-c['post']['presence']
        m['improvementDb'] = gap
        for field,bounds in [('overall',((-7,-4),(-6.5,-3.5),(-8,-4.5),(-8.5,-5))),
                             ('presence',((-8,-3),(-4.5,-1),(-4.5,-1),(-5,-1.5)))]:
            val = m['post'][field]
            gate('MM01 '+scene+' '+field,bounds[i][0]<=val<=bounds[i][1],val)
        # Erratum E1 (#167): Calm's Classic reference is post-envelope, not
        # the pre-filter panner. Require both a post-to-post gain and direct
        # evidence of separation across Modern Stage on the same take.
        gate('MM01 '+scene+' presence improvement',gap>=(6,1.5,.25,2)[i],gap)
        if scene == 'boss_calm':
            stage_gap = m['post']['presence'] - m['pre']['presence']
            m['stageImprovementDb'] = stage_gap
            gate('MM01 boss_calm Stage improvement',stage_gap >= 1.0,stage_gap)
        for band,(lo,hi) in zip(BANDS,RANGES[i]):
            val = m['pct'][band]
            gate('MM02 '+scene+' '+band,lo<=val<=hi,val)
        for label in ('reference','classic','modern'):
            row = results[label+'_'+scene]
            measured = measure(data[label+'_'+scene+'_mix'],info['bpm'],True)
            row['legacyBands'] = measured['bands']
            row['stereo'] = measured['stereo']
            row['tp'] = measured['full_capture_true_peak_dbtp']
            row['crest'] = measured['crest_db']
            row['lra'] = measured['lra']
            row['onsets'] = {k:measured['percussive_transients'][k] for k in
                             ('count','attack_median_ms','punch_median_db')}
            if label=='reference':
                ref = measured
        st = m['stereo']
        values = [m['lufs'],st['correlation'],st['side_mid_db'],m['crest']]
        gate('Table 6-3 '+scene,all(a<=x<=b for x,(a,b) in zip(values,ABSOLUTE[scene])),values)
        corr = ((.42,.62),(.48,.68),(.45,.65),(.56,.76))[i]
        side = ((-6,-4),(-6.8,-4.6),(-6.3,-4),(-7.9,-5.5))[i]
        gate('MM03 '+scene,corr[0]<=values[1]<=corr[1] and side[0]<=values[2]<=side[1]
             and m['corrLowMid']>=(.20,.25,.35,.25)[i] and m['corrHigh']>=(.10,.15,.20,.15)[i]
             and st['mono_loss_db']['250-4000']<=2.5,values+[m['corrLowMid'],m['corrHigh'],st['mono_loss_db']])
        wet = m['wet']
        w = wet['pct']
        lo,hi = ((-28,-22),(-30,-24),(-27,-21),(-29,-23))[i]
        gate('MM04 '+scene,lo<=wet['relativeDb']<=hi and 25<=w['body']<=60 and 20<=w['presence']<=60
             and w['sub']+w['bass']<=3 and w['lowMid']<=18 and 1<=w['harsh']<=12 and 850<=wet['centroid']<=2100,wet)
        ir = data[key+'_ir']
        path = folder/(scene+'_ir.wav')
        sf.write(path,ir,RATE,subtype='FLOAT')
        m['ir'] = dsp.ir_metrics(path,scene)
        # Matched filter on the emitted reflection pulse. Merely counting
        # arbitrary local peaks would also accept a diffuse noise tail.
        kernel = np.array([.27,.38,.25,.08,-.09,-.21,-.29,-.26,-.13])
        for channel in ir.T:
            early = channel[719:2650].astype(float)
            dot = np.correlate(early,kernel,'valid')
            norm = np.sqrt(np.convolve(early**2,np.ones(len(kernel)),mode='valid')*(kernel@kernel))
            peaks = signal.find_peaks(dot/np.maximum(norm,.10),distance=120,height=.75)[0]
            wet.setdefault('er',[]).append(((719+peaks)/48).tolist())
            gate('MM04 '+scene+' ER',len(peaks)>=4,wet['er'][-1])
        gates = dsp.evaluate_scene(scene,{'P1':ref,'P3':measured,'IR':m['ir'],'solo':solos},True)
        m['legacyChecks'] = {k:gates[k] for k in ('G03','G04','G05','G06','G07','G08','G09','G10','G11','G12','G13','G14')}
        for k,g in m['legacyChecks'].items():
            gate(scene+' '+k,g['status']=='PASS',g['detail'])
        lo,hi = ((2.1,2.9),(2.1,2.8),(1.6,2.3),(2.3,3))[i]
        gate('MM08 '+scene,lo<=m['tbr95']<=hi and m['gr95']<=3 and m['heavy']<.01 and m['step']<=.35,
             [m['tbr95'],m['gr95'],m['heavy'],m['step']])
        print(scene,'phase',values,'wet dB',wet['relativeDb'],'TBR95',m['tbr95'],'GR95',m['gr95'])
    mean = {k:float(np.mean(v)) for k,v in pans.items()}
    report['panMean'] = mean
    for k in ('bass','kick','lead','allStrings','cello','choirL','choirR','pluck','bell','brass'):
        if k not in mean:
            raise ValueError('no pan evidence for '+k)
    gate('MM06',max(abs(x) for x in pans['bass']+pans['kick'])<=.01 and max(map(abs,pans['lead']))<=.05
         and mean['allStrings']<=-.18 and mean['cello']>=.25 and mean['cello']-mean['allStrings']>=.46
         and mean['pluck']<=-.15 and mean['bell']>=.18 and mean['brass']>=.20 and mean['choirR']-mean['choirL']>=.75,mean)
    for seat in ('strings','cello','choirL','choirR'):
        evidence = [results['modern_'+s]['lrDb'][seat] for s in SCENES if seat in results['modern_'+s]['lrDb']]
        gate('MM06 PCM '+seat,bool(evidence) and np.mean(evidence)*(1 if seat in ('cello','choirR') else -1)>0,evidence)
    rows = [results['modern_'+k] for k in PRESETS]
    center = np.median([v['lufs'] for v in rows])
    lead = np.median([v['post']['leadDb'] for v in rows])
    lead_lu = np.median([v['leadLU'] for v in rows])
    for preset,r in zip(PRESETS,rows):
        c = results['classic_'+preset]
        print('preset',preset,'Classic/Modern LUFS',c['lufs'],r['lufs'],'lead',r['post']['leadDb'],'harsh',r['pct']['harsh'])
        gate('MM05 '+preset,abs(r['lufs']-center)<=1 and abs(r['post']['leadDb']-lead)<=2
             and abs(r['leadLU']-lead_lu)<=1.5 and r['post']['presence']>=-7 and r['post']['overall']>=-7
             and r['pct']['harsh']<=3.2 and r['tp']<=-1,[r['lufs'],r['leadLU'],r['post'],r['pct']['harsh'],r['tp']])
        if preset in PEAKS:
            change = c['peakDb']-r['peakDb']
            gate('MM05 '+preset+' narrow',change>=PEAKS[preset][1],change)
        if preset in ('organ_choir','harpsichord_bell'):
            gate('MM05 '+preset+' box',r['boxPct']<=(60 if preset=='organ_choir' else 45),r['boxPct'])
    for item in SCENES+PRESETS:
        name = 'modern_'+item
        a,b = (data[mode+'_'+item+'_mix'] for mode in MODES)
        if stats['takes']['classic_'+item]['voices'] and not stats['takes'][name]['voices']:
            raise ValueError('unrendered Modern '+item)
        score = lambda mode: [(v['id'],v['when'],v['until']) for v in stats['takes'][mode+'_'+item]['voices']]
        gate('A/B score '+item,score('classic')==score('modern'),'same physical notes and timing required')
        diff = dsp.db20(rms(a-b))
        results[name]['differenceDb'] = diff
        gate('A/B '+item,diff is not None and diff>-45,diff)


def main():
    for label,x in [('silent',np.zeros((4800,2))),('unrendered',None)]:
        try:
            check_pcm(x,4800)
        except ValueError:
            print('NEGATIVE',label,'FAIL (expected)')
        else:
            raise AssertionError(label+' accepted')
    root = dsp.ROOT/'scratch'/'bgm_sample_audit'
    folder = root/('mm_dsp_'+str(time.time_ns()))
    folder.mkdir(parents=True)
    report = dict(takes={},failures=[],scope='T15b MM01-06, MM08. MM06 velocity and MM07 are T15c.')
    path = folder.with_suffix('.json')
    try:
        sys.argv = ['tests/bgm_sample_chrome.py','modern']
        run = runpy.run_path(sys.argv[0],run_name='__main__')
        report['capture'] = run['result']
        verify(run['result'],run['DATA'],folder,report)
    except Exception as exc:
        report['failures'].append(['INSUFFICIENT',str(exc)])
        raise
    finally:
        path.write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,default=lambda v:v.item(),indent=2),
                        encoding='utf8')
        print(path,'failures',len(report['failures']))
    if report['failures']:
        raise SystemExit(1)


if __name__=='__main__':
    main()

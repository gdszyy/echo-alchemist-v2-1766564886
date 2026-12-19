"""Independent gates for actual Chrome captures; share the v17x measurement math."""
import json
import math
import time
from itertools import combinations
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import soundfile as sf
from scipy import signal
import bgm_offline_dsp as dsp

RATE = dsp.RATE
OUT = dsp.ROOT / 'scratch' / 'bgm_sample_audit'
# Spec table 6-3, in order: integrated LUFS, correlation, S/M, crest.
ABSOLUTE = {
    'sanctuary': ((-16.37,-13.37),(.37,.67),(-6.5,-3.5),(11.68,14.68)),
    'combat': ((-15.08,-12.08),(.43,.73),(-7.2,-4.2),(10.46,13.46)),
    'boss_calm': ((-14.60,-11.60),(.37,.67),(-6.6,-3.6),(11.14,14.14)),
    'boss_rage': ((-13.87,-10.87),(.50,.80),(-8.2,-5.2),(9.80,12.80)),
}


def rms(x):
    return float(np.sqrt(np.mean(np.square(x, dtype=np.float64))))


def measure(x, bpm, attacks):
    bar = 240/bpm
    start = round((.08+2*bar)*RATE)
    data = x[start:start+round(16*bar*RATE)].astype(float)
    if len(data) != round(16*bar*RATE) or not np.isfinite(x).all():
        raise ValueError('Incomplete or invalid capture')
    full = dsp.peak_stats(x)
    stereo = dsp.stereo(data)
    stereo.pop('windows')
    result = dict(**dsp.loudness(data), **dsp.peak_stats(data), stereo=stereo, bands=dsp.spectrum(data),
                  low=rms(signal.sosfilt(signal.butter(4,[20,120],fs=RATE,btype='bandpass',output='sos'),data,axis=0)),
                  full_capture_true_peak_dbtp=full['true_peak_dbtp'],full_capture_clip_samples=full['clip_samples'])
    if attacks:
        result['percussive_transients'] = dsp.percussive_transients(data,bpm)
    return result


def verify(stats, data):
    folder = OUT / ('sample_' + str(time.time_ns()))
    folder.mkdir(parents=True)
    print(folder,flush=True)
    def save(key):
        audio = data[key]
        if not np.isfinite(audio).all() or rms(audio) <= 1e-8:
            raise ValueError('Silent/invalid '+key)
        if key in dsp.ROLES or key.endswith(('_IR','_overlay')) or key.startswith('stress_'):
            sf.write(folder/(key+'.wav'),audio,RATE,subtype='FLOAT')
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(save,data))
    (folder/'captures.json').write_text(json.dumps(stats), encoding='utf8')
    audit(stats,data,folder)


def mix_link(overlay_pcm, delta_pcm):
    """Match both channels at one causal lag through EQ, compressor and limiter."""
    if (not isinstance(delta_pcm,np.ndarray) or delta_pcm.shape != overlay_pcm.shape
            or delta_pcm.ndim != 2 or delta_pcm.shape[1] != 2 or len(delta_pcm) < RATE
            or not np.isfinite(delta_pcm).all() or not np.isfinite(overlay_pcm).all()):
        return None
    # A common 0-25 ms delay accounts for compressor lookahead, oversampling
    # and the 5 ms output limiter. No independent channel or bar alignment.
    last = round(.025*RATE)
    x = overlay_pcm[:-last].astype(float)
    y = delta_pcm.astype(float)
    x -= x.mean(axis=0)
    # The centered reference is orthogonal to a constant offset at every lag.
    per_channel = [signal.correlate(y[:,i],x[:,i],mode='valid',method='fft') for i in (0,1)]
    dots = sum(per_channel)
    lag = int(np.argmax(dots))
    aligned = y[lag:lag+len(x)]
    aligned -= aligned.mean(axis=0)
    # Exclude both unmatched edges from *all* transfer measurements.
    delta_level, tap_level = rms(aligned), rms(x)
    if min(delta_level,tap_level) <= 1e-6:
        return None
    norm = np.linalg.norm(x)*np.linalg.norm(aligned)
    if not norm:
        return None
    channels = {}
    for i, side in enumerate(('left','right')):
        tap = rms(x[:,i])
        delta = rms(aligned[:,i])
        denom = np.linalg.norm(x[:,i])*np.linalg.norm(aligned[:,i])
        if min(tap,delta) <= 1e-6 or not denom:
            return None
        channels[side] = dict(correlation=float(per_channel[i][lag]/denom),rmsRatio=delta/tap)
    return dict(lagFrames=lag,correlation=float(dots[lag]/norm),rmsRatio=delta_level/tap_level,
                channels=channels)


def hybrid_gate(p, m, h, overlay_pcm, delta_pcm=None):
    overlay = h.get('overlay',0)
    if (not isinstance(overlay_pcm,np.ndarray) or not isinstance(overlay,(int,float))
            or not math.isfinite(overlay) or overlay <= 0):
        return False
    link = mix_link(overlay_pcm,delta_pcm)
    # Keep the existing stereo gate. The weakest of eight measured channels
    # was Combat L (0.464); require >=20% shared energy on *each* side too.
    return (link is not None and link['correlation'] >= .5 and .5 <= link['rmsRatio'] <= 8
            and all(side['correlation'] >= .45 and .5 <= side['rmsRatio'] <= 8
                    for side in link['channels'].values())
            and abs(h['lufs']-p['lufs']) <= .5
            and abs(dsp.db20(h['low']/p['low'])) <= .75
            and all(v['full_capture_true_peak_dbtp'] <= -1 and v['full_capture_clip_samples'] == 0
                    for v in (h,m)) and m['rms_dbfs'] > -40)


def is_macro_v2(stats, record):
    # Phase 8 Erratum E3 (#183): a v2 bank alone is not a macro64 render.
    bank = stats.get('loaded', {})
    return (bank.get('packVersion') == 2 and bank.get('fullScanVerified') is True
            and stats.get('scoreMode') == 'leitmotif'
            and all(record.get(take, {}).get('formMode') == 'macro64' for take in ('M', 'M2', 'M3')))


def absolute_bounds(scene, macro_v2):
    bounds = ABSOLUTE[scene]
    if not macro_v2:
        return bounds
    # Table 6-3 uses the same crest allowance as G11 (+1.5 -> +2.5 dB).
    lo, hi = bounds[3]
    return (*bounds[:3], (lo, hi + 1.0))


def check_repeats(scene, captures, measures, failures, *, macro_v2=False):
    bounds = absolute_bounds(scene, macro_v2)
    for take, v in measures.items():
        actual = (v['lufs'], v['stereo']['correlation'], v['stereo']['side_mid_db'], v['crest_db'])
        if take == 'M':
            print('Table 6-3', scene, *(f'{k}={x:.5f}{interval}' for k,x,interval in
                  zip(('LUFS','corr','S/M','crest'),actual,bounds)),flush=True)
        if not all(a <= x <= b for x,(a,b) in zip(actual,bounds)):
            failures.append(scene+' '+take+' table 6-3')
        if v['full_capture_true_peak_dbtp'] > -1 or v['full_capture_clip_samples']:
            failures.append(scene+' '+take+' peak/clip')
    results = []
    for left,right in combinations(captures,2):
        a,b = captures[left], captures[right]
        diff = float(np.max(np.abs(a-b)))
        corr = float(np.corrcoef(a.ravel(),b.ravel())[0,1])
        lu = abs(measures[left]['lufs']-measures[right]['lufs'])
        results.append(dict(pair=[left,right],maxDiff=diff,correlation=corr,deltaLU=lu))
        if not (diff <= .02 and corr >= .9999 and lu <= .05):
            failures.append(scene+' repeat '+left+'/'+right)
    print(scene,'3 renders maxDiff',max(x['maxDiff'] for x in results),
          'minCorr',min(x['correlation'] for x in results),'maxLU',max(x['deltaLU'] for x in results),flush=True)
    return results


def audit(stats,data,folder):
    directory = lambda key: folder/(key+'.wav')
    failures = []
    metrics = {}
    isolation = {}
    for role in dsp.ROLES:
        level = dsp.db20(rms(data[role][int(.08*RATE):int(.48*RATE)]))
        print(role,round(level,2),'dBFS',stats['solos'][role],'samples',flush=True)
        if level <= -55:
            failures.append(role+' below -55 dBFS')
        isolation[role] = dsp.solo_metrics(directory(role),role,96 if role=='pluck' else 120,role in ('perc','pluck'))
    for scene in dsp.SCENES:
        rec = stats['scenes'][scene]
        bpm = rec['bpm']
        prefix = scene+'_'
        with ThreadPoolExecutor(3) as pool:
            values = list(pool.map(lambda key:measure(data[prefix+key],bpm,key in ('P1','M')),['P1','S','M','H']))
        p,s,m,h = values
        h['overlay'] = rec['overlay']
        captures = {take:data[prefix+take] for take in ('M','M2','M3')}
        measures = {'M':m}
        for take in ('M2','M3'):
            measures[take] = measure(captures[take],bpm,False)
            if rec[take] != rec['M']:
                failures.append(scene+' '+take+' voice ledger drift')
        macro_v2 = is_macro_v2(stats,rec)
        repeats = check_repeats(scene,captures,measures,failures,macro_v2=macro_v2)
        raw = json.loads((dsp.ROOT/'assets/audio/manifest.json').read_text(encoding='utf8'))['stems'][scene]
        pcm,_ = dsp.decode_mp3(dsp.ROOT/raw['url'])
        gates = dsp.evaluate_scene(scene,{'P0':dsp.loudness(pcm[:16*RATE]),'P1':p,'P2':s,'P3':m,
            'solo':isolation,'IR':dsp.ir_metrics(directory(prefix+'IR'),scene)},True,macro_v2=macro_v2)
        begin = round((.08+480/bpm)*RATE)
        window = slice(begin,begin+round(16*240/bpm*RATE))
        stem = data[prefix+'P1'][window]
        delta_pcm = data[prefix+'H'][window]-stem
        delta = rms(delta_pcm)
        overlay = data[prefix+'overlay'][window]
        if overlay.shape != data[prefix+'H'][window].shape:
            raise ValueError('incomplete overlay capture')
        lu = h['lufs']-p['lufs']
        low = dsp.db20(h['low']/p['low'])
        tp = h['full_capture_true_peak_dbtp']
        print(scene,'P1/S/M/H',*[round(v['lufs'],3) for v in values], 'M RMS',round(m['rms_dbfs'],3),
              'overlay',rec['overlay'],'overlay PCM RMS',rms(overlay),'difference RMS',delta,
              'LU',lu,'low dB',low,'dBTP',tp,rec['M'],flush=True)
        # Negative control: substituting pure Stem for H must fail even
        # though the loudness and low-frequency differences are both zero.
        silent = np.zeros_like(overlay)
        pure = {**p,'overlay':rec['overlay']}
        unchanged = stem-stem
        if hybrid_gate(p,m,pure,silent,unchanged):
            raise AssertionError('gate accepted a muted overlay')
        if rms(overlay)<=1e-6 or hybrid_gate(p,m,pure,overlay,unchanged):
            raise AssertionError('gate accepted disconnected overlay')
        print(scene,'NEGATIVE tap live H===P1 deltaRms=0 => FAIL (expected)',flush=True)
        drift = data[prefix+'P1']*1.001
        changed = measure(drift,bpm,False)
        changed['overlay'] = 0
        drift_pcm = drift[window]-stem
        drift_rms = rms(drift_pcm)
        if (drift_rms <= 1e-6 or hybrid_gate(p,m,changed,silent,drift_pcm)
                or hybrid_gate(p,m,changed,overlay,drift_pcm)
                or hybrid_gate(p,m,{**changed,'overlay':rec['overlay']},overlay,drift_pcm)):
            raise AssertionError('gate accepted Stem drift in place of overlay')
        print(scene,'NEGATIVE overlay=0 PCM=0 Stem*1.001 deltaRms=',drift_rms,'=> FAIL (expected)',flush=True)
        print(scene,'NEGATIVE tap live Stem*1.001 => FAIL (expected)',flush=True)
        link = mix_link(overlay,delta_pcm)
        print(scene,'H-P1 vs overlay',link,flush=True)
        drop_right = delta_pcm.copy()
        drop_right[:,1] = 0
        if rms(drop_right[:,0])<=1e-6 or hybrid_gate(p,m,h,overlay,drop_right):
            raise AssertionError(scene+' missing right overlay was not detected')
        print(scene,'NEGATIVE drop-right => FAIL (expected)',flush=True)
        for invalid in (math.nan,math.inf,-math.inf):
            if hybrid_gate(p,m,{**h,'overlay':invalid},overlay,delta_pcm):
                raise AssertionError(scene+' non-finite overlay gain accepted')
        print(scene,'NEGATIVE overlay NaN/Inf => FAIL (expected)',flush=True)
        # A high-energy unmatched tail must not rescue a quarter-scale mix.
        reference = np.random.default_rng(109).normal(0,.001,(RATE,2))
        boosted = .25*reference
        tail = round(.025*RATE)
        boosted[-tail:] = 20*reference[-tail:]
        weak = mix_link(reference,boosted)
        whole = rms(boosted)/rms(reference)
        if (not weak or weak['lagFrames'] != 0 or not .5 <= whole <= 8 or
                any(abs(v['rmsRatio']-.25)>1e-6 for v in [weak,*weak['channels'].values()]) or
                hybrid_gate(p,m,h,reference,boosted)):
            raise AssertionError(scene+' unmatched tail inflated transfer ratio')
        print(scene,'NEGATIVE last 25ms x20 whole',whole,'aligned',weak['rmsRatio'],'=> FAIL (expected)',flush=True)
        if not hybrid_gate(p,m,h,overlay,delta_pcm):
            failures.append(scene+' hybrid/level')
        for key, result in gates.items():
            if result['status']!='PASS':
                failures.append(scene+' '+key+' '+result['status'])
                print(scene,key,result['status'],result['detail'],flush=True)
        metrics[scene] = dict(zip(['P1','S','M','H'],values),gates=gates,overlayRms=rms(overlay),
                              mixDeltaRms=delta,mixLink=link,lu=lu,low=low,repeats=repeats,
                              macro64V2=macro_v2,absolute=absolute_bounds(scene,macro_v2),
                              M2=measures['M2'],M3=measures['M3'])
    peaks = [dsp.peak_stats(data[name]) for name in ['P4_default','P4_max']]
    ratio = dsp.stress_metrics(folder)['sfx_over_bgm_db']
    extra = {'G02':all(t['status']=='PASS' for t in dsp.midi_reports().values()),
             'G13':all(t['true_peak_dbtp']<=-1 for t in peaks),
             'G14':all(t['clip_samples']==0 for t in peaks),'G21':ratio>=3}
    failures.extend(k for k,v in extra.items() if not v)
    passed = sum(g['status']=='PASS' for s in metrics.values() for g in s['gates'].values())+sum(extra.values())
    report = dict(metrics=metrics,extra=extra,failures=failures,passed=passed,ratio=ratio,peaks=peaks)
    (folder/'metrics.json').write_text(json.dumps(report,indent=2,allow_nan=False),encoding='utf8')
    print('DSP',passed,'/60 G21',ratio, 'failures',failures,flush=True)
    if failures or passed != 60:
        raise SystemExit(1)

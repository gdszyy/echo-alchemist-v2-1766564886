"""Offline equal-power loop editing and independent decoded signal measurements."""
import io
import math
import subprocess

import numpy as np
import soundfile as sf
from scipy import fft, signal

SR = 44100


def frames(ms):
    return round(ms * SR / 1000)


def db(amplitude):
    return 20 * np.log10(np.maximum(amplitude, 1e-14))


def rms(x, axis=None):
    return np.sqrt(np.mean(np.square(x), axis=axis))


def windows(x, length, hop):
    return np.lib.stride_tricks.sliding_window_view(x, length)[::hop]


def envelope(x, ms=40, hop=10):
    p = np.mean(x*x, axis=1)
    acc = np.concatenate(([0.], np.cumsum(p)))
    n = min(frames(ms),len(x))  # v2 shaker can be shorter than the 100 ms RMS window
    return np.sqrt(np.maximum(0, (acc[n:] - acc[:-n])[::frames(hop)] / n))


def frequency(midi):
    return 440 * 2**((midi-69)/12)


def subbin(matrix, indices):
    rows = np.arange(len(indices))
    left, center, right = (matrix[rows, indices+i] for i in (-1, 0, 1))
    return indices + np.clip(.5*(left-right)/(left-2*center+right+1e-30), -.5, .5)


def weighted_median(x, weights):
    order = np.argsort(x)
    cdf = np.cumsum(weights[order])
    return x[order[np.searchsorted(cdf, cdf[-1]/2)]]


def pitch(x, zone, *, length=None):
    """Normalized autocorrelation and interpolated harmonic peaks, independent of file names."""
    freq = frequency(zone['rootMidi'])
    art, role = zone['articulation'], zone['role']
    n = length or (8192 if role in ('bass', 'pluck', 'bell') else 4096)
    y = x.mean(axis=1)
    if len(y) < n:
        raise ValueError("no complete pitch window")
    # Tubular bells have a virtual fundamental. Track the octave partial,
    # not the often louder nonharmonic modes near 1.23, 2.94 and 4.06.
    if art == 'tubular':
        y = signal.sosfiltfilt(signal.butter(4, [1.83*freq, 2.17*freq], 'bandpass', fs=SR, output='sos'), y)
    chunks = windows(y, n, n//8)
    chunks = chunks - chunks.mean(axis=1, keepdims=True)
    power = np.cumsum(chunks**2, axis=1)
    ac = fft.irfft(abs(fft.rfft(chunks, 2*n))**2)[:, :n]
    period = SR/freq
    lag = np.arange(max(2, int(period*.88)), int(period*1.14)+2)
    denom = np.sqrt(np.maximum(power[:, -lag-1]*(power[:, -1:] - power[:, lag-1]), 1e-30))
    corr = ac[:, lag]/denom
    best = 1 + corr[:, 1:-1].argmax(axis=1)
    strength = corr[np.arange(len(best)), best]
    ac_hz = SR / (lag[0]+subbin(corr, best))
    spectrum = abs(fft.rfft(chunks*np.hanning(n), n*2))
    log_spectrum = np.log(spectrum+1e-20)
    bin_hz = SR/(2*n)
    estimates, weights = [], []
    for h in ([2] if art == 'tubular' else range(1, min(11, int(15000/freq)+1))):
        low = max(1, round(freq*h*.90/bin_hz))
        high = round(freq*h*1.12/bin_hz)+1
        region = spectrum[:, low:high]
        peak = region.argmax(axis=1) + low
        f = subbin(log_spectrum, peak)*bin_hz/h
        amp = spectrum[np.arange(len(peak)), peak]
        # Reject spectral leakage between adjacent harmonics.
        weight = amp**2 * (abs(1200*np.log2(f/ac_hz)) < 65)
        estimates.append(f)
        weights.append(weight)
    weights = np.stack(weights)
    f_fft = np.sum(np.stack(estimates)*weights, axis=0)/np.maximum(weights.sum(axis=0), 1e-30)
    delta = 1200*np.log2(ac_hz/freq)
    check = 1200*np.log2(np.maximum(f_fft, 1e-20)/freq)
    energy = power[:, -1]
    active = energy > energy.max()*.008
    valid = active & (strength > .27) & (abs(delta-check) <= 20) & (abs(delta)<200)
    if not np.any(valid):
        raise ValueError(f'no pitched frames (acf={np.median(delta):.2f}c fft={np.median(check):.2f}c)')
    confidence = strength[valid]*np.sqrt(energy[valid])
    centers = (delta[valid]+check[valid])/2
    cents = weighted_median(centers, confidence)
    p10, p90 = np.percentile(centers, [10,90])
    summary = dict(hz=freq*2**(cents/1200), cents=cents, p10=p10, p90=p90,
                   validFraction=valid.sum()/active.sum(), validFrames=int(valid.sum()),
                   acfCents=weighted_median(delta[valid],confidence),
                   fftCents=weighted_median(check[valid],confidence))
    return summary, (np.arange(len(chunks))* (n//8)+n//2, (delta+check)/2, valid)


def tone_window(x, zone):
    start = zone.get('edit',{}).get('pitchStartMs',160 if zone['loop'] else 18)
    if zone['loop']:
        return x[frames(start):min(len(x)-frames(140),frames(2250))]
    stop = min(len(x)-frames(20), frames(520 if zone['role'] in ('pluck','bell') else max(start+260,320)))
    return x[frames(start):max(stop,frames(220))]


def center(x,zone):
    region = tone_window(x,zone)
    result = pitch(region,zone)[0]
    if zone['role'] in ('pluck','bell'):
        shorter = pitch(region,zone,length=4096)[0]
        result['secondWindowCents'] = shorter['cents']
    return result


def band(x, low, high, rate=SR):
    return signal.sosfilt(signal.butter(3,[low,high],btype='bandpass',fs=rate,output='sos'),x,axis=0)


def fold_loss(x, upper):
    if x.shape[1] == 1:
        return 0.
    b = band(x,250,upper)
    active = np.max(np.abs(b),axis=1) > np.max(abs(b))*.001
    return float(db(rms(b[active]))-db(rms(b[active].mean(axis=1))))


def preset(z):
    art = z['articulation']
    if 'digestType' in z:
        return art
    if z['role']=='choir':
        return art
    if z['role']=='perc':
        if art in ('bassDrum','timpani'):
            return 'drum'
        return 'ghost' if art=='frameDrum' else 'metal'
    return z['role']


def lead_frame(x):
    peak = abs(x).max()
    hit = np.flatnonzero(np.max(abs(x), axis=1) >= max(peak*.01, 1e-6))
    if not len(hit):
        raise ValueError('silence')
    return int(hit[0])


def prepare(raw, zone, recipes):
    if recipes['recipeVersion']=='bgm-multi-v2':
        return prepare_one_shot(raw,zone,recipes)
    name = preset(zone)
    settings = recipes['filters'][name]
    x, sr = sf.read(io.BytesIO(raw), always_2d=True, dtype='float64')
    if not np.isfinite(x).all() or x.shape[1] not in (1,2):
        raise ValueError('invalid input WAV')
    source = dict(rate=sr, channels=x.shape[1], frames=len(x), peak=abs(x).max())
    edit = zone.get('edit',{})
    x = x[:sr*5]
    if sr!=SR:
        divisor = math.gcd(sr,SR)
        x = signal.resample_poly(x,SR//divisor,sr//divisor,axis=0)
    x -= np.mean(x,axis=0)
    x = band(x,settings['highpassHz'],settings['lowpassHz'])
    # Ignore the initial noise floor, but keep the quiet start of the attack.
    width = .0 if name=='bass' else 1.
    mid = x.mean(axis=1,keepdims=True)
    if name=='bass':
        x = mid
    else:
        loss = max(fold_loss(x,3000),fold_loss(x,4000))
        if loss>1.55:
            width = np.sqrt((10**.15-1)/(10**(loss/10)-1))
            x = mid + width*(x-mid)
    start = max(0,lead_frame(x)-frames(2))
    x = x[start:start+frames(edit.get('trimEndMs',5000))]
    source.update(startFrame44100=start,sideScale=width)
    if zone['rootMidi'] is not None:
        source['pitch'] = center(x,zone)
    if zone['articulation']=='timpani':
        segment = x[frames(60):frames(750)].mean(axis=1)
        fftamp = abs(fft.rfft(segment*np.hanning(len(segment)),65536))
        axis = fft.rfftfreq(65536,1/SR)
        candidates = np.arange(45,115,.05)
        scores = sum(np.interp(candidates*h,axis,fftamp) for h in (2,3,4))
        source['observedMidi'] = 69 + 12*np.log2(candidates[scores.argmax()]/440)
    return x, source


def loop_edit(x, z, params):
    """Pick a stable pair on the pitch track, then refine the lag at sample resolution."""
    n = frames(params['crossfadeMs'])
    floor = frames(params['searchMs'])
    ceiling = min(len(x)-n-frames(25),frames(params['durationMs'])-n-frames(360))
    env = db(envelope(x,40,10))
    _, (times, cents, voiced) = pitch(x[:ceiling+n+frames(25)],z)
    grid = np.arange(floor,ceiling,frames(10))
    level = np.interp(grid+n/2,np.arange(len(env))*441+882,env)
    curve = np.interp(grid+n/2,times[voiced],cents[voiced])
    start, end = np.triu_indices(len(grid),1)
    duration = grid[end]-grid[start]
    drift = abs(curve[start]-curve[end])
    jump = abs(level[start]-level[end])
    ok = ((duration >= frames(params['minMs'])+frames(17)) &
          (duration <= frames(params['maxMs'])-frames(17)) &
          (jump <= 1.5) & (drift < 15) & (np.minimum(level[start],level[end])>level.max()-12))
    pairs = np.flatnonzero(ok)
    if not len(pairs):
        raise ValueError('no stable loop candidate')
    rank = jump + drift/15 + .3*(1-duration/frames(params['maxMs']))
    best = None
    mid = x.mean(axis=1)
    energy = np.vstack((np.zeros(x.shape[1]),np.cumsum(x*x,axis=0)))
    for i in pairs[np.argsort(rank[pairs])[:40]]:
        a = int(grid[start[i]])
        period = SR/(frequency(z['rootMidi'])*2**(curve[start[i]]/1200))
        lag = round(round(duration[i]/period)*period)
        span = math.ceil(period/2)
        head = mid[a:a+n]
        tail = mid[a+lag-span:a+lag+span+n]
        corr = signal.correlate(tail,head,mode='valid',method='fft')
        lag += int(corr.argmax())-span
        tail = mid[a+lag:a+lag+n]
        rho = np.mean(head*tail)/(rms(head)*rms(tail)+1e-30)
        mag = abs(fft.rfft(np.stack((head,tail))*np.hanning(n)))
        spectral = np.linalg.norm(mag[0]-mag[1])/(np.linalg.norm(mag[0])+1e-30)
        slope = rms(np.diff(head-tail))/(rms(np.diff(head))+1e-30)
        # The two sides of the final seam lie in the same head. Avoid points
        # where either stereo channel swells rapidly through the splice.
        probes = a+n+np.arange(frames(55),frames(290),frames(5))
        left = energy[probes]-energy[probes-frames(50)]
        right = energy[probes+frames(50)]-energy[probes]
        balance = np.min(np.max(abs(10*np.log10(left/right)),axis=1))
        score = .4*(1-rho)+.25*jump[i]/1.5+.2*spectral+.1*slope+.05*drift[i]/15+balance
        if best is None or score<best[0]:
            best = score,a,lag,rho,i
    _, a, lag, rho, i = best
    angle = np.linspace(0,np.pi/2,n)[:,None]
    mixed = x[a+lag:a+lag+n]*np.cos(angle)+x[a:a+n]*np.sin(angle)
    mixed /= np.sqrt(1+max(0,rho)*np.sin(2*angle))
    # Extend the continuous head beyond the splice so the codec gets real context.
    body = np.vstack((x[a+n:a+lag],mixed))
    length = frames(params['durationMs'])
    y = np.vstack((x[:a+n],np.tile(body,(1+length//lag,1))))[:length]
    return y, dict(head=a,lag=lag,overlap=n,correlation=rho,localDriftCents=drift[i],localDeltaDb=jump[i])


def seam(x,z,a,b):
    m = frames(50)
    before,after = x[b-m:b], x[a:a+m]
    step = after[0]-before[-1]
    diff = np.vstack((np.diff(before,axis=0),np.diff(after,axis=0)))
    threshold = 2*np.percentile(abs(diff),99,axis=0)+.001
    slope = np.max(abs(np.stack((step-diff[m-2],diff[m-1]-step))))
    context = frames(140)
    # Independent pitch centers on either side, with no circular extension.
    pre = x[b-context:b]
    post = x[a:a+context]
    win = 4096
    p = abs(pitch(pre,z,length=win)[0]['cents']-pitch(post,z,length=win)[0]['cents'])
    high = band(np.vstack((before,after)),4000,16000)
    w = frames(5)
    excess = db(rms(high[m-w:m+w]))-db(rms(np.vstack((high[w:m-w],high[m+w:]))))
    return dict(step=np.max(abs(step)), p99Limit=np.min(threshold),p99Margin=np.min(threshold-abs(step)),
                slope=slope,rmsDeltaDb=np.max(abs(db(rms(before,0))-db(rms(after,0)))),
                pitchDeltaCents=p,highExcessDb=excess)


def seam_pass(s):
    return (s['step']<=.015 and s['p99Margin']>=0 and s['slope']<=.02 and
            s['rmsDeltaDb']<=.75 and s['pitchDeltaCents']<=8 and s['highExcessDb']<=3)


def select_seam(x,z,edit):
    # Move both boundaries by the same amount within the duplicate context.
    base = edit['head']+edit['overlap']
    lag = edit['lag']
    search = frames(z.get('edit',{}).get('seamSearchMs',300))
    a = np.arange(base+frames(8),min(base+search,len(x)-lag-frames(45)))
    b = a+lag
    step = x[a]-x[b-1]
    slope = np.maximum(abs(step-x[a+1]+x[a]), abs(step-x[b-1]+x[b-2]))
    m = frames(50)
    power = np.vstack((np.zeros(x.shape[1]),np.cumsum(x*x,axis=0)))
    delta = np.max(abs(10*np.log10((power[a+m]-power[a])/(power[b]-power[b-m]))),axis=1)
    # Favor a flat waveform through the adjacent frames for resampling at 48 kHz.
    grad = np.max(abs(np.diff(x,axis=0)),axis=1)
    near = np.maximum.reduce([grad[a+j] for j in (-2,-1,0,1)])
    score = (np.max(abs(step)+slope,axis=1)+near+.009*delta)
    tried = []
    for idx in np.argsort(score):
        pos = int(a[idx])
        if any(abs(pos-t)<frames(3) for t in tried):
            continue
        tried.append(pos)
        try:
            s = seam(x,z,pos,pos+lag)
        except ValueError:
            continue
        if seam_pass(s):
            return pos,pos+lag
    raise ValueError(f'no decoded seam in {len(a)} frames, best score={score.min():.5g}')


def level(x,z,loop):
    if loop:
        return db(np.median(envelope(x[loop[0]:loop[1]])))
    return db(envelope(x,100,1).max())


def encode(x,ffmpeg,quality,page_us):
    args = [str(ffmpeg),'-hide_banner','-loglevel','error','-f','f32le','-ar',str(SR),
            '-ac',str(x.shape[1]),'-i','pipe:0','-map_metadata','-1','-c:a','libvorbis',
            '-q:a',str(quality),'-fflags','+bitexact','-flags:a','+bitexact',
            '-page_duration',str(page_us),'-f','ogg','pipe:1']
    p = subprocess.run(args,input=x.astype('<f4').tobytes(),capture_output=True,check=True)
    return p.stdout


def decode(data):
    with sf.SoundFile(io.BytesIO(data)) as f:
        if f.format!='OGG' or f.subtype!='VORBIS' or f.samplerate!=SR or f.channels not in (1,2):
            raise ValueError('invalid Vorbis format')
        x = f.read(dtype='float64',always_2d=True)
        if not np.isfinite(x).all() or len(x)!=len(f):
            raise ValueError('nonfinite or truncated PCM')
    return x


def true_peak(x):
    return db(np.max(abs(signal.resample_poly(x,4,1,axis=0,window=('kaiser',9)))))


def measure(x,z,loop):
    lead = lead_frame(x)
    hit = np.flatnonzero(np.max(abs(x),axis=1)>=abs(x).max()*.9)[0]
    # 44.1 kHz BS.1770 K filters. Short-window value, not gated programme loudness.
    k = signal.sosfilt([[1.53084123,-2.65097999,1.16907908,1,-1.66365511,.71259543],
                        [1,-2,1,1,-1.98916967,.98919904]],x,axis=0)
    result = dict(frames=len(x),channels=x.shape[1],truePeakDbtp=true_peak(x),clipCount=int((abs(x)>=1).sum()),
                  dc=np.max(abs(x.mean(axis=0))),leadMs=lead*1000/SR,attackMs=(int(hit)-lead)*1000/SR,
                  rmsDb=level(x,z,loop),k100Db=db(envelope(k,100,1).max()*np.sqrt(x.shape[1]))-.691,
                  fold3000Db=fold_loss(x,3000),fold4000Db=fold_loss(x,4000))
    if preset(z)=='drum':
        result['first200Db']=db(rms(x[:frames(200)]))
    if z['rootMidi'] is not None:
        result['pitch']=center(x,z)
    if loop:
        result['seam']=seam(x,z,*loop)
    if 'digestType' in z:
        result.update(one_shot_features(x,z))
    return result


def one_shot_features(x,z):
    active = x[lead_frame(x):]
    if len(active)<frames(25):
        raise ValueError('insufficient active sound')
    # Use the same active RMS reference on the source and on decoded Vorbis.
    attack = db(abs(active[:frames(20)]).max()) - level(active,z,None)
    head = active[:frames(80)]
    power = np.sum(abs(fft.rfft(head*np.hanning(len(head))[:,None],axis=0))**2,axis=1)
    freq = fft.rfftfreq(len(head),1/SR)
    bands = (20,80,250,1000,3500,10000,18000)
    energy = {f'{lo}-{hi}':power[(freq>=lo)&(freq<hi)].sum()/max(1e-25,power.sum())
              for lo,hi in zip(bands,bands[1:])}
    result = dict(attackToBodyDb=attack,first80msBands=energy,
                  centroid80Hz=np.dot(freq,power)/max(1e-25,power.sum()),
                  peakDbfs=db(abs(x).max()),tail5msPeak=abs(x[-frames(5):]).max())
    if z['articulation'] in ('tomHigh','tomMid','tomLow','kick','taiko'):
        body = active[frames(80):frames(300)]
        if len(body)<frames(215) or rms(body)<1e-7:
            raise ValueError('missing drum resonance')
        spec = np.sum(abs(fft.rfft(body*np.hanning(len(body))[:,None],65536,axis=0))**2,axis=1)
        bins = fft.rfftfreq(65536,1/SR)
        lo,hi = np.searchsorted(bins,[35,300])
        peak = lo+spec[lo:hi].argmax()
        result['resonanceHz'] = subbin(np.log(spec[None,:]+1e-30),np.array([peak]))[0]*SR/65536
    return result


def pluck_pitch(x,z):
    # The narrow ACF search alone could lock to the second partial of an octave error.
    pitch_info = center(x,z)
    region = tone_window(x,z)
    wave = region.mean(axis=1)
    spectrum = abs(fft.rfft(wave*np.hanning(len(wave)),65536))
    bins = fft.rfftfreq(65536,1/SR)
    def partial(n):
        f = pitch_info['hz']*n
        return spectrum[abs(bins-f)<max(4,.02*f)].max()
    fundamental = partial(1)
    if (pitch_info['validFraction']<.7 or abs(pitch_info['acfCents']-pitch_info['fftCents'])>20
            or abs(pitch_info['cents'])>100 or partial(.5)>fundamental or
            max(partial(n) for n in (1,3,5))<.05*partial(2)):
        raise ValueError(f"review pluck root {z['rootMidi']} / octave / confidence: {pitch_info}")
    return pitch_info


def peak_eq(x,hz,gain,q):
    amplitude = 10**(gain/40)
    omega = 2*math.pi*hz/SR
    alpha = math.sin(omega)/(2*q)
    middle = -2*math.cos(omega)
    return signal.lfilter([1+alpha*amplitude,middle,1-alpha*amplitude],
                          [1+alpha/amplitude,middle,1-alpha/amplitude],x,axis=0)


def prepare_one_shot(raw,z,recipes):
    cfg = recipes['filters'][preset(z)]
    with sf.SoundFile(io.BytesIO(raw)) as wav:
        if wav.format not in ('WAV','WAVEX','RF64') or wav.channels not in (1,2):
            raise ValueError('expected mono/stereo WAV')
        sr = wav.samplerate
        x = wav.read(always_2d=True,dtype='float64')
        if len(x)!=len(wav) or not np.isfinite(x).all():
            raise ValueError('invalid WAV frames')
    source = dict(rate=sr,channels=x.shape[1],frames=len(x),durationSec=len(x)/sr,peak=abs(x).max())
    if sr!=SR:
        divisor = math.gcd(sr,SR)
        x = signal.resample_poly(x,SR//divisor,sr//divisor,axis=0)
    x -= np.median(x,axis=0)
    onset = lead_frame(x)
    source.update(startFrame44100=onset,leadMs=onset*1000/SR)
    x = x[max(0,onset-frames(2)):onset+frames(4200)]
    source.update(one_shot_features(x,z))
    if z['rootMidi'] is not None:
        source['pitch'] = pluck_pitch(x,z)
    dry = x
    x = band(x,cfg['highpassHz'],cfg['lowpassHz'])
    for hz,gain in cfg['eq']:
        x = peak_eq(x,hz,gain,cfg['eqQ'])
    if 'dynamicHz' in cfg:
        # Blend into a narrow cut only while the metallic band dominates.
        hz = cfg['dynamicHz']
        bright = band(x,hz*.8,hz*1.2)
        def power(y):
            return signal.lfilter([.004],[1,-.996],np.mean(y*y,axis=1))
        amount = np.clip((power(bright)/(power(x)+1e-12)-.22)*3,0,1)
        x += (peak_eq(x,hz,-cfg['maxCutDb'],2)-x)*amount[:,None]
    if 'directAttackMs' in cfg:
        # Keep the beater before the causal filters rotate its phase. Fade
        # the body EQ in only after the direct hit, with room for de-clicking.
        end = lead_frame(dry)+frames(cfg['directAttackMs'])
        blend = frames(cfg['attackBlendMs'])
        wet = np.linspace(0,1,blend)[:,None]
        x[:end] = dry[:end]
        x[end:end+blend] = dry[end:end+blend]*(1-wet)+x[end:end+blend]*wet
        x = np.pad(x,((frames(cfg['preRollMs']),0),(0,0)))
    loss = max(fold_loss(x,3000),fold_loss(x,4000))
    if loss>1.55:
        width = np.sqrt((10**.15-1)/(10**(loss/10)-1))
        mid = x.mean(axis=1,keepdims=True)
        x = mid + width*(x-mid)
        source['sideScale'] = width
    return x[max(0,lead_frame(x)-frames(.35)):],source


def tune_one_shot(master,cents,cfg):
    if not cents:
        return master.copy()
    length = round(len(master)*2**(-cents/1200))
    # Pad the resampler only, never the finished sound. Prevent cyclic pre-echo.
    x = signal.resample(np.pad(master,((0,frames(50)),(0,0))),
                        round((len(master)+frames(50))*2**(-cents/1200)),axis=0)[:length]
    if 'preserveMs' in cfg:
        start = frames(cfg['preserveMs']) + lead_frame(master)
        end = start+frames(8)
        blend = np.linspace(0,1,end-start)[:,None]
        x[:start] = master[:start]
        x[start:end] = master[start:end]*(1-blend) + x[start:end]*blend
    return x


def render_one_shot(raw,z,recipes,ffmpeg):
    master,source = prepare_one_shot(raw,z,recipes)
    cfg = recipes['filters'][preset(z)]
    cents = -100*z['edit'].get('dropSemitones',0)
    if 'pitch' in source:
        cents = -source['pitch']['cents']
    for trial in range(3):
        x = tune_one_shot(master,cents,cfg)[:frames(z['edit']['durationMs'])]
        fade_in, fade_out = frames(cfg['fadeInMs']), frames(cfg['fadeOutMs'])
        if len(x)<fade_in+fade_out:
            raise ValueError('source shorter than fades')
        x[:fade_in] *= np.linspace(0,1,fade_in)[:,None]
        x[-fade_out:] *= np.linspace(1,0,fade_out)[:,None]
        # Preserve the attack-to-body contrast. No fast broadband compressor.
        attack_end = lead_frame(x)+frames(20)
        correction = max(0,source['attackToBodyDb']-one_shot_features(x,z)['attackToBodyDb'])
        correction = min(correction,4.)
        ceiling = math.inf
        for attempt in range(5):
            y = x.copy()
            weight = np.clip((attack_end+frames(15)-np.arange(len(x)))/frames(15),0,1)
            y *= 10**(weight[:,None]*correction/20)
            gain = min(cfg['rmsDb']-level(y,z,None),-1.85-true_peak(y),ceiling)
            data = encode(y*10**(gain/20),ffmpeg,cfg['quality'],recipes['pageUs'])
            pcm = decode(data)
            m = measure(pcm,z,None)
            deficit = source['attackToBodyDb']-m['attackToBodyDb']
            if m['truePeakDbtp']<=-1.5 and deficit<=1:
                break
            ceiling = gain - max(0,m['truePeakDbtp']+1.8)
            if deficit>1:
                correction = min(4.,correction+deficit-.4)
        else:
            raise ValueError(f"attack loss {deficit:.3f} dB / peak {m['truePeakDbtp']:.3f} dBTP")
        info = dict(sourceProbe=source,filters=cfg,edit=z['edit'],offlineCents=cents,
                    attackCompensationDb=correction,masterGainDb=gain,loopFrames=None)
        if 'pitch' not in m or abs(m['pitch']['cents'])<=12:
            if 'pitch' in m:
                pluck_pitch(pcm,z)
            return data,pcm,info,m
        cents -= m['pitch']['cents']
    raise ValueError('unresolved pluck calibration')


def render(raw,z,recipes,ffmpeg):
    if recipes['recipeVersion']=='bgm-multi-v2':
        return render_one_shot(raw,z,recipes,ffmpeg)
    master, source = prepare(raw,z,recipes)
    name = preset(z)
    settings = recipes['filters'][name]
    cents = source.get('pitch',{}).get('cents',0.)
    if abs(cents)>100:
        raise ValueError(f'pitch requires manual root review: {cents}c')
    offset = -cents if abs(cents)>4 else 0.
    for trial in range(3):
        x = signal.resample(master,round(len(master)*2**(-offset/1200)),axis=0) if offset else master.copy()
        info = dict(sourceProbe=source,offlineCents=offset,filters=settings,edit=z.get('edit'))
        provisional = edit = None
        if z['loop']:
            x,edit = loop_edit(x,z,recipes['sustained'][name])
            info['splice']=edit
            first = edit['head']+edit['overlap']
            provisional = (first,first+edit['lag'])
            fade_in,fade_out = 1,36
        else:
            key = z['articulation'] if name in ('metal','ghost') else name
            profile = recipes['transient'][key]
            x = x[:frames(profile['durationMs'])]
            fade_in,fade_out=profile['fadeInMs'],profile['fadeOutMs']
        x[:frames(fade_in)] *= np.linspace(0,1,frames(fade_in))[:,None]
        x[-frames(fade_out):] *= np.linspace(1,0,frames(fade_out))[:,None]
        # Repeating a short region can change the M/S ratio of an ensemble.
        loss = max(fold_loss(x,3000),fold_loss(x,4000))
        if loss>1.55:
            scale = np.sqrt((10**.15-1)/(10**(loss/10)-1))
            mid = x.mean(axis=1,keepdims=True)
            x = mid + scale*(x-mid)
            info['loopSideScale'] = scale
        gain = settings['rmsDb']-level(x,z,provisional)
        for attempt in range(4):
            y = x*10**(gain/20)
            # Stereo-linked soft knee only on peaks. Always start with the lossless edit.
            amp = np.max(abs(y),axis=1,keepdims=True)
            limit = .72-.035*attempt
            knee = limit*.71
            y *= np.minimum(1,(knee+(limit-knee)*np.tanh(np.maximum(amp-knee,0)/(limit-knee)))/np.maximum(amp,1e-12))
            data = encode(y,ffmpeg,recipes['quality'],recipes['pageUs'])
            pcm = decode(data)
            loop = select_seam(pcm,z,edit) if edit else None
            measured = measure(pcm,z,loop)
            change = settings['rmsDb']-measured['rmsDb']
            if measured['truePeakDbtp']<=-1.5 and abs(change)<.35:
                break
            gain += min(change,-1.8-measured['truePeakDbtp']) if measured['truePeakDbtp']> -1.5 else change
        info.update(masterGainDb=gain,limit=limit,loopFrames=loop)
        residual = measured.get('pitch',{}).get('cents',0.)
        if abs(residual)<=12:
            return data,pcm,info,measured
        offset -= residual
    raise ValueError(f'pitch unresolved after offline tuning: {residual}c')

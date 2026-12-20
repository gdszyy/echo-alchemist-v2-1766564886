"""Circular orchestral rooms, independent channel strips and post-codec EBU R128."""
from functools import lru_cache
import hashlib
import re
import subprocess

import imageio_ffmpeg
import numpy as np
from scipy import ndimage, signal
import soundfile as sf

from instruments import BUSES, RATE, ROOT, ease, rms

OUT = ROOT / "assets/audio/astra_ost"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
BANDS = (20, 120, 350, 2000, 6000, 20000)
# Stem RMS relative to other, in manifest order.
BALANCE = {
    "sanctuary": (-21, -8, -13, 0),
    "combat": (-4, -4, -12, 0),
    "boss_calm": (-6, -6, -3.7, 0),
    "boss_rage": (-3.2, -8, -3.9, 0),
}
# First wall in ms, decay rate, wet return. Separate positions even within other.
SEATS = {
    "lead": (31, 4.4, .15), "other": (21, 3.6, .34), "brass": (12, 2.7, .44),
    "vocals": (15, 2.5, .51), "bass": (25, 4, .06), "drums": (24, 4.6, .22),
}


def db(value):
    return 20*np.log10(max(value, 1e-12))


def circular_filter(x, freq, kind, order=2):
    sos = signal.butter(order, freq, kind, fs=RATE, output="sos")
    return signal.sosfilt(sos, np.concatenate((x[-RATE:], x)), axis=0)[RATE:]


@lru_cache(None)
def hall(bus, channel):
    delay, decay, _ = SEATS[bus]
    rng = np.random.default_rng(1708 + 2*delay + channel)
    t = np.arange(2*RATE)/RATE
    noise = rng.normal(size=len(t))
    low = signal.sosfilt(signal.butter(2, 4300, fs=RATE, output="sos"), noise)
    tail = low*np.exp(-t*decay) + (noise-low)*.43*np.exp(-t*decay*1.8)
    tail *= ease((t-delay/1000-.014)/.029)
    tail /= np.linalg.norm(tail)
    for ms, level in zip((0, 9, 21, 34, 57), (.43, -.31, .24, .19, -.12)):
        tail[round((delay+ms+rng.uniform(-2, 2))*RATE/1000)] += level
    return signal.sosfilt(signal.butter(2, 220, "highpass", fs=RATE, output="sos"), tail)


def space(bus, x):
    # Stereo crossfeed into opposite walls. Preserve the section's original location.
    out = x.copy()
    for ch in (0, 1):
        feed = .82*x[:, ch] + .32*x[:, 1-ch]
        wet = signal.oaconvolve(feed, hall(bus, ch))
        wet[:len(wet)-len(x)] += wet[len(x):]
        wet = wet[:len(x)]
        out[:, ch] += wet*SEATS[bus][2]*rms(feed)/max(rms(wet), 1e-10)
    return out


def presence(x):
    return circular_filter(x, [800, 4000], "bandpass", 4)


def spotlight(desk):
    lead, backing = desk.audio["lead"], desk.audio["other"]
    # One side-chain envelope, never stack reductions on neighbouring notes.
    t = np.arange(-round(.034*RATE), round(.235*RATE))
    curve = ease((t/RATE+.034)/.034)*ease((.235-t/RATE)/.15)
    duck = np.zeros(len(lead))
    for _, start in desk.leads:
        idx = (start+t) % len(lead)
        duck[idx] = np.maximum(duck[idx], curve)
    backing *= 10**(-3.5*duck[:, None]/20)

    # Ride the cello and accompaniment together, splitting the correction between
    # the two faders. The ride is flat through the attack and glides between bows.
    front, rear = presence(lead), presence(backing)
    window = round(.080*RATE)
    ride = np.zeros(len(lead))
    before = round(.052*RATE)
    after = round(.19*RATE)
    offsets = np.arange(-before, window+after)
    weight = ease(1+offsets/before)*ease(1+(window-offsets)/after)
    for voice, start in desk.leads:
        if voice != "cello":
            continue
        part = slice(start, start+window)
        difference = db(rms(front[part])) - db(rms(rear[part]))
        # Correct only a fraction of the imbalance. Preserve natural changes
        # between attacks rather than making every bow hit the same target.
        correction = np.clip(.20*(4.5-difference), -2.25, 2.25)
        idx = (start+offsets) % len(ride)
        ride[idx] = ride[idx]*(1-weight) + correction*weight
    lead *= 10**(ride[:, None]/20)
    backing *= 10**(-ride[:, None]/20)
    return dict(rideDb=[float(ride.min()), float(ride.max())],
                duckDb=float(-3.5*duck.max()))


def prepare(desk, scene):
    for bus, dry in desk.audio.items():
        if bus == "vocals":
            # Reduce the vowel's first formant and keep breath and consonant edges.
            dry -= .69*circular_filter(dry, [480, 1000], "bandpass", 1)
            dry += 1.38*circular_filter(dry, 1900, "highpass", 1)
        if bus == "drums":
            contact = .67 if scene == "boss_rage" else .48
            dry += contact*circular_filter(dry, [2000, 6500], "bandpass", 1)
            if scene == "combat":
                dry = circular_filter(dry, 6700, "lowpass", 2)
        if bus in ("lead", "other") and scene == "combat":
            dry += .69*circular_filter(dry, 5200, "highpass", 1)
        if bus in ("brass", "other") and scene == "boss_calm":
            dry += .68*circular_filter(dry, 2300, "highpass", 1)
        desk.audio[bus] = space(bus, dry)
    if scene == "sanctuary":
        return spotlight(desk)


def strip(bus, x, trim):
    cutoff = {"drums": 39, "bass": 31, "other": 105, "vocals": 112}[bus]
    x = circular_filter(x, cutoff, "highpass")
    x -= .17*circular_filter(x, [220, 480], "bandpass", 1)
    mid = x.mean(axis=1)
    side = circular_filter((x[:, 0]-x[:, 1])*.5, 213, "highpass", 4)
    side = circular_filter(side[::-1], 213, "highpass", 4)[::-1]
    x = np.column_stack((mid+side, mid-side))
    x = np.roll(x, round(.046*RATE), axis=0)
    join = np.arange(-96, 96)
    weight = np.cos(np.pi*(join+.5)/192)**2
    x[join] += (x[[-1,0]].mean(axis=0)-x[join])*weight[:, None]
    return x * (10**(trim/20)/rms(x))


def protect(stems):
    # One linked look-ahead pass on exceptional sums only. The moving maximum
    # surrounds the entire smoothing kernel, including across the loop seam.
    mix = sum(stems.values())
    loudness, _ = meter(mix)
    target = 10**((-13.65-loudness)/20)
    peak = abs(mix).max(axis=1)
    for x in stems.values():
        np.maximum(peak, abs(x).max(axis=1), out=peak)
    peak = ndimage.maximum_filter1d(peak, 641, mode="wrap")
    gain = np.minimum(target, .758/np.maximum(peak, 1e-10))
    gain = ndimage.uniform_filter1d(gain, 599, mode="wrap")
    for x in stems.values():
        x *= gain[:, None]


def ffmpeg(x, *args):
    cmd = [FFMPEG, "-hide_banner", "-nostats", "-f", "f64le", "-ar", str(RATE),
           "-ac", "2", "-i", "pipe:0", *map(str, args)]
    result = subprocess.run(cmd, input=x.astype("<f8", copy=False).tobytes(),
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    log = result.stderr.decode(errors="replace")
    if result.returncode:
        raise RuntimeError(log[-1500:])
    return log


def meter(x):
    log = ffmpeg(x, "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-")
    summary = log.split("Summary:")[-1]
    loudness = float(re.search(r"I:\s+(-?[\d.]+) LUFS", summary)[1])
    peak = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", summary)[1])
    return loudness, peak


def seam(x):
    return round(float(db(np.max(abs(x[0]-x[-1])))), 2)


def measure(folder, frames):
    mix = np.zeros((frames, 2))
    stems = {}
    for bus in BUSES:
        path = folder / f"{bus}.ogg"
        data = path.read_bytes()
        x, rate = sf.read(path, always_2d=True)
        if rate != RATE or x.shape != mix.shape or not np.isfinite(x).all() or rms(x) < .001:
            raise ValueError(f"Invalid or silent stem: {path}, {x.shape}")
        mix += x
        stems[bus] = dict(url=(OUT/folder.name/path.name).relative_to(ROOT).as_posix(), bytes=len(data),
                          sha256=hashlib.sha256(data).hexdigest(), rmsDb=round(float(db(rms(x))), 2),
                          seamDb=seam(x))
    loudness, peak = meter(mix)
    f, p = signal.welch(mix, RATE, nperseg=8192, axis=0)
    energy = np.array([p[(f>=lo) & (f<hi)].sum() for lo, hi in zip(BANDS, BANDS[1:])])
    metrics = dict(lufs=loudness, truePeakDbtp=peak, stereoCorrelation=round(float(np.corrcoef(mix.T)[0, 1]), 4),
                   seamDb=seam(mix), bandPercent=np.round(100*energy/energy.sum(), 2).tolist())
    return stems, metrics


def render(scene, desk, stage):
    folder = stage / scene
    folder.mkdir(parents=True, exist_ok=True)
    prepare(desk, scene)
    for part in ("lead", "brass"):
        if part in desk.audio:
            desk.audio["other"] += desk.audio.pop(part)
    for bus, trim in zip(BUSES, BALANCE[scene]):
        desk.audio[bus] = strip(bus, desk.audio[bus], trim)
    protect(desk.audio)
    for bus, x in desk.audio.items():
        ffmpeg(x, "-c:a", "libvorbis", "-b:a", "192k",
               "-minrate", "192k", "-maxrate", "192k", "-y", folder/f"{bus}.ogg")
    stems, metrics = measure(folder, desk.frames)
    print(scene, metrics, {k:(v["rmsDb"], v["seamDb"]) for k,v in stems.items()}, flush=True)
    if not (-14.5 <= metrics["lufs"] <= -13 and metrics["truePeakDbtp"] <= -1
            and metrics["stereoCorrelation"] > .35 and metrics["seamDb"] < -45
            and all(s["seamDb"] < -45 for s in stems.values())):
        raise ValueError(f"{scene} failed post-encode checks: {metrics}")
    return dict(bpm=round(15/desk.step), bars=32, frames=desk.frames, durationSec=desk.frames/RATE,
                gain=.82, stems=stems, dsp=metrics)


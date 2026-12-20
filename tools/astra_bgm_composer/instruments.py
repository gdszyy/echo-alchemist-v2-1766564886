"""Offline CC0 sample desk. Positions and note lengths are sixteenths."""
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
import re

import numpy as np
import soundfile as sf
from scipy import ndimage, signal

from score import note

ROOT = Path(__file__).resolve().parents[2]
POOL = ROOT / "scratch/bgm_cc0_sources/pool"
RATE = 44100
BUSES = ("drums", "bass", "vocals", "other")
STRINGS = POOL / "vsco2/Strings"
PERC = POOL / "vsco2/Percussion"
VCSL = POOL / "vcsl"
SKINS = VCSL / "Membranophones/Struck Membranophones"
METAL = VCSL / "Idiophones/Struck Idiophones"
VOWELS = POOL / "vocal/Samples"

# VSCO section names use C3 for middle C, solo arco and harp C4,
# the vocal recordings C5. Do not infer the octave from the vendor alone.
PATCHES = {
    "violin": (STRINGS/"Violin Section/susVib", 12),
    "solo": (STRINGS/"Solo Violin/Arco Vib", 0),
    "viola": (STRINGS/"Viola Section/susvib", 12),
    "cello": (STRINGS/"Cello Section/susvib", 12),
    "bass": (STRINGS/"Solo Contrabass/SusVib", 12),
    "vln_spic": (STRINGS/"Violin Section/Spic", 12),
    "vla_spic": (STRINGS/"Viola Section/spic", 12),
    "vc_spic": (STRINGS/"Cello Section/spic", 12),
    "cb_spic": (STRINGS/"Solo Contrabass/Spic", 12),
    "treble_trem": (STRINGS/"Violin Section/Trem", 12),
    "low_trem": (STRINGS/"Cello Section/trem", 12),
    "pizz": (STRINGS/"Cello Section/pizzT", 12),
    "harp": (VCSL/"Chordophones/Composite Chordophones/Concert Harp", 0),
    "organ": (VCSL/"Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet", 12),
    "chant": (VOWELS/"vowel_sustain/a", -12),
    "syllable": (VOWELS/"vowel_short/a", -12),
}
for name, folder in [("horn", "F Horn"), ("bone", "Tenor Trombone"), ("trumpet", "Trumpet")]:
    for suffix, articulation in [("", "sus"), ("_stac", "stac")]:
        PATCHES[name+suffix] = (POOL/"vsco2/Brass"/folder/articulation, 12)

# Directory, selector, natural decay cap in seconds.
KITS = {
    "kick": (POOL/"robj", "**/kick_*", .32),
    "big": (PERC, "BDrumNewhit_*", .72),
    "skin": (SKINS/"Frame Drum", "*", .47),
    "snare": (PERC, "Snare2-HitSN_*", .38),
    "march": (POOL/"vsco2/VSCO 1 Percussion/drums/snare/drum3_marching", "snare3_f_*", .36),
    "rim": (SKINS/"Snare Drum, Modern 3", "*", .24),
    "tap": (PERC, "Snare2-taps_*", .19),
    "tom": (SKINS/"Tom 2/Stick", "*", .41),
    "hat": (METAL/"Hi-Hat Cymbal", "HiHat_HitC*", .17),
    "shaker": (METAL/"Shaker, Small", "*", .28),
    "splash": (PERC, "susCymb1-hit_*", 2.1),
    "crash": (PERC, "cymbal-crash1_*", 1.4),
    "timp": (PERC/"Timpani", "Timpani3_Hit_*", .84),
    "roll": (PERC/"Timpani/Rolls", "Timpani3_Roll_*", 1.3),
}


def layer(path):
    match = re.search(r"_v(\d+)", path.stem)
    if match:
        return int(match[1])
    for i, mark in enumerate(("pp", "p", "mp", "mf", "mf1", "f", "f1", "ff", "fff")):
        if mark in path.stem.split("_"):
            return i
    return 0


def bank():
    result = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for name, (folder, transpose) in PATCHES.items():
        for path in sorted(folder.glob("*.wav")):
            pitch = re.search(r"_([A-Ga-g][#b]?\d)(?:_|$)", path.stem)[1]
            root = note(pitch.capitalize()) + transpose
            result[name][root][layer(path)].append(path)
    for name, (folder, pattern, _) in KITS.items():
        for path in sorted(folder.glob(pattern+".wav")):
            result[name][0][layer(path)].append(path)
    missing = (PATCHES.keys() | KITS.keys()) - result.keys()
    if missing:
        raise FileNotFoundError(f"Missing WAV patches in {POOL}: {sorted(missing)}")
    return result


BANK = bank()


def rms(x):
    return np.sqrt(np.mean(np.square(x)))


def ease(x):
    return .5 - .5*np.cos(np.pi*np.clip(x, 0, 1))


def vocal_offset(wave, root):
    # The singer tends to settle flat. Correct the centre, keep the actual slide.
    body = wave[round(.05*RATE):round(.8*RATE)]
    corr = signal.correlate(body, body, mode="full", method="fft")[len(body)-1:]
    period = RATE/(440*2**((root-69)/12))
    lo, hi = round(period*.95), round(period*1.05)
    lag = lo + corr[lo:hi].argmax()
    return 12*np.log2(period/lag)


@lru_cache(maxsize=512)
def sample(path, root):
    audio, rate = sf.read(path, always_2d=True)
    wave = audio.mean(axis=1)
    if rate != RATE:
        wave = signal.resample_poly(wave, RATE, rate)
    size = round(.002*RATE)
    env = np.sqrt(np.mean(wave[:len(wave)//size*size].reshape(-1, size)**2, axis=1))
    peak = int(env.argmax())
    onset = int(np.argmax(env >= .10*env[peak]))
    # Normalize against sounding frames, not the length of the recorded room tail.
    wave /= max(np.percentile(env[env >= .15*env[peak]], 80), .35*env[peak])
    fine = vocal_offset(wave, root) if VOWELS in path.parents else 0
    # Keep the longest scored note plus pre-roll and transposition headroom.
    data = ndimage.spline_filter1d(wave[:onset*size+4*RATE])
    return data, onset*size, peak*size + size//2, fine


class Desk:
    def __init__(self, bpm, seed):
        self.rng = np.random.default_rng(seed)
        self.step = 15 / bpm
        self.frames = round(512*self.step*RATE)
        self.audio = defaultdict(lambda: np.zeros((self.frames, 2)))
        self.cursor = defaultdict(int)
        self.last = {}
        self.leads = []
        self.articulations = []
        self.brass = []

    def take(self, voice, pitch, velocity):
        roots = BANK[voice]
        for root in sorted(roots, key=lambda key: abs(key-pitch)):
            layers = roots[root]
            keys = sorted(layers)
            index = min(len(keys)-1, int(np.clip(velocity, 0, 1)*len(keys)))
            paths = layers[keys[index]]
            key = (voice, root, keys[index])
            path = paths[self.cursor[key] % len(paths)]
            # A few single-take sustains need the neighbouring sampled root.
            if path == self.last.get(voice) and len(roots) > 1:
                continue
            self.last[voice] = path
            self.cursor[key] += 1
            return sample(path, root), root
        raise ValueError(voice)

    def mix(self, bus, start, wave, gain, pan):
        offset = round(start*RATE) % self.frames
        n = min(self.frames-offset, len(wave))
        stereo = wave[:, None] * (gain*np.sqrt([1-pan, 1+pan]))
        self.audio[bus][offset:offset+n] += stereo[:n]
        if n < len(wave):
            self.audio[bus][:len(wave)-n] += stereo[n:]

    def play(self, bus, voice, pitch, pos, length, level, pan=0, *, velocity=.68):
        (data, onset, peak, fine), root = self.take(voice, pitch, velocity)
        bowed = voice.endswith(("_spic", "_stac"))
        plucked = voice in ("harp", "pizz", "syllable")
        lead = bus == "lead"
        seconds = self.step*length
        speed = 2**((pitch-root-fine+self.rng.normal(0, .026))/12)
        skip = onset
        start = pos*self.step
        if bowed:
            # Align the actual attack, reserving space for the release even at 139 BPM.
            seconds *= .81
            skip = max(onset, peak-min(.052, .41*seconds)*RATE*speed)
            release = min(.053, .31*seconds)
        elif plucked:
            release = min(.135, seconds*.27)
        else:
            # Avoid jumping to a late crescendo on a long bow.
            skip += min(.12*RATE, max(0, peak-onset-.055*RATE))
            start -= .015 if lead else .009
            release = min(.095 if lead else .17, seconds*.29)
            seconds += release
        start += self.rng.uniform(-.003, .003) if lead or bowed else self.rng.uniform(-.009, .009)
        t = np.arange(round(seconds*RATE))/RATE
        if lead and not bowed and seconds > .24:
            drift = 4*np.sin(2*np.pi*self.rng.uniform(4.7, 5.5)*t)*ease((t-.1)/.24)
            drift -= 9*np.exp(-t/.039)
            index = skip + np.cumsum(speed*2**(drift/1200))
        else:
            index = skip + t*RATE*speed
        if speed > 1.2:
            data = signal.sosfilt(signal.butter(6, .9/speed, output="sos"), data)
        wave = ndimage.map_coordinates(data, [index], order=3, prefilter=False)
        attack = .002 if bowed or plucked else min(.027 if lead else .071, seconds*.18)
        wave *= ease(t/attack)*ease((seconds-t)/release)*ease((len(data)-index)/900)
        if not (bowed or plucked):
            pressure = np.sin(np.pi*(t/seconds)**self.rng.uniform(.78, 1.34))
            wave *= .81 + .34*pressure
        if lead:
            self.leads.append((voice, round(pos*self.step*RATE)))
        if bowed and length == 1:
            self.articulations.append((voice, start-pos*self.step, wave))
        if bus == "brass" and not bowed:
            self.brass.append((voice, pitch, wave))
        self.mix(bus, start, wave, level*self.rng.uniform(.96, 1.04), pan)

    def hit(self, kit, pos, level, pan=0, shift=0, duration=None):
        (data, onset, _, _), _ = self.take(kit, 0, level)
        speed = 2**((shift+self.rng.normal(0, .055))/12)
        seconds = duration if duration else KITS[kit][2]
        index = np.arange(max(0, onset-48), min(len(data), onset+seconds*RATE*speed), speed)
        wave = ndimage.map_coordinates(data, [index], order=3, prefilter=False)
        t = np.arange(len(wave))/RATE
        wave *= ease(t/.0008)*ease((t[-1]-t)/min(.16, seconds*.25))
        if kit == "roll":
            wave *= ease(t/seconds)
        self.mix("drums", pos*self.step+self.rng.uniform(-.003, .003), wave, level, pan)


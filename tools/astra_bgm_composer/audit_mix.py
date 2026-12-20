"""Decode L3 playback and compare the four arrangements in the auditor's bands."""
import argparse
import json
from pathlib import Path
import subprocess

import numpy as np
import soundfile as sf
from scipy import signal

from mastering import OUT, RATE, ROOT, meter

EDGES = (20, 60, 120, 250, 500, 1000, 2000, 4000, 6000, 10000, 20000)


def spectrum(x):
    f, p = signal.welch(x, RATE, nperseg=8192, axis=0)
    return f, p.mean(axis=1)


def correlation(x, cutoff, kind):
    y = signal.sosfilt(signal.butter(6, cutoff, kind, fs=RATE, output="sos"), x, axis=0)
    return np.corrcoef(y.T)[0, 1]


def momentary(mix):
    """BS.1770 K-weighted 400 ms windows at every frame, stereo at 44.1 kHz."""
    assert RATE == 44100
    stages = [
        [1.5308412300503476, -2.650979995154729, 1.1690790799215869,
         1, -1.6636551132560204, .7125954280732254],
        [1, -2, 1, 1, -1.9891696736297957, .9891990357870394],
    ]
    weighted = signal.sosfilt(stages, mix, axis=0)
    power = np.cumsum(np.r_[0., (weighted**2).sum(axis=1)])
    size = round(.4*RATE)
    return -.691 + 10*np.log10(np.maximum((power[size:]-power[:-size])/size, 1e-15))


def breakdown(mix):
    bars = np.array_split(mix, 32)
    blocks = np.array_split(mix, 8)
    quiet, return_level = [meter(blocks[i])[0] for i in (4, 5)]
    start = round(len(mix)*16/32)
    end = round(len(mix)*20/32)
    size = round(.4*RATE)
    # Include windows straddling the entrance to the breakdown and the loop seam.
    windows = momentary(np.concatenate((mix, mix[:size-1])))
    return dict(bars17_20_vs21_24=[quiet, return_level],
                bars17_20=[meter(bar)[0] for bar in bars[16:20]],
                breakdownMin400ms=round(float(windows[start:end-size+1].min()), 2),
                min400ms=round(float(windows.min()), 2),
                contrast=round(return_level-quiet, 2))


def analyse(folder, scene, track, beat, listen=None):
    js = """import { resolveMultiStemMix } from './src/audio/bgm_multi_stem.js';
    console.log(JSON.stringify(resolveMultiStemMix(process.argv[1], 3, 'four_masters').gains));"""
    gains = json.loads(subprocess.check_output(
        ["node", "--no-warnings", "--input-type=module", "-e", js, scene], cwd=ROOT))
    mix = np.zeros((track["frames"], 2))
    air = {}
    stats = {}
    for name in track["stems"]:
        x, rate = sf.read(folder / scene / f"{name}.ogg", always_2d=True)
        assert rate == RATE
        x *= track["gain"] * gains[name]
        mix += x
        f, p = spectrum(x)
        def band(lo, hi):
            return p[(f >= lo) & (f < hi)].sum()
        air[name] = band(6000, 20000)
        total = band(20, 20000)
        if name == "drums":
            grid = np.array([np.mean(w**2) for w in np.array_split(np.roll(x, -round(beat*RATE), axis=0), 512)])
            stats.update(bodyDb=10*np.log10(band(50, 100)/band(2000, 8000)),
                         lagPower=np.corrcoef(grid[64:], grid[:-64])[0, 1],
                         lagRms=np.corrcoef(np.sqrt(grid[64:]), np.sqrt(grid[:-64]))[0, 1],
                         crest=10*np.log10(np.max(abs(x))**2/np.mean(x**2)))
        if name == "vocals":
            stats.update(midPct=100*band(500, 1000)/total, presencePct=100*band(2000, 20000)/total)
        if name == "other":
            stats["other2to8Pct"] = 100*band(2000, 8000)/total
    f, p = spectrum(mix)
    parts = np.histogram(f, EDGES, weights=p)[0]
    if listen:
        # Preserve the 46 ms pickup and the actual L3 game gain in the audition.
        assert np.max(abs(mix)) < 1
        listen.mkdir(parents=True, exist_ok=True)
        path = listen / f"{scene}.flac"
        sf.write(path, mix, RATE, subtype="PCM_24")
        decoded, rate = sf.read(path)
        assert rate == RATE and sf.info(path).subtype == "PCM_24"
        assert np.max(abs(decoded-mix)) < 2e-7
    mix = np.roll(mix, -round(beat*RATE), axis=0)
    sections = [meter(w)[0] for w in np.array_split(mix, 4)]
    stats.update(airDrumPct=100*air["drums"]/sum(air.values()),
                 airOtherPct=100*air["other"]/sum(air.values()),
                 r95=f[np.searchsorted(p.cumsum(), .95*p.sum())],
                 sub=correlation(mix, 150, "lowpass"),
                 field=correlation(mix, [800, 4000], "bandpass"),
                 spanLU=np.ptp(sections))
    result = {k: round(float(v), 4) for k, v in stats.items()}
    result["sections"] = sections
    result["bands"] = np.round(100*parts/parts.sum(), 4).tolist()
    if scene == "boss_rage":
        result.update(breakdown(mix))
    return result


def audit(folder, listen=None):
    manifest = json.loads((folder/"manifest.json").read_text(encoding="utf8"))
    report = {}
    for scene, track in manifest["tracks"].items():
        report[scene] = analyse(folder, scene, track, manifest["firstBeatSec"], listen)
        print(scene, json.dumps(report[scene]), flush=True)
    tv = np.abs(np.subtract(report["combat"]["bands"], report["boss_rage"]["bands"])).sum()/2
    print("Ten-band TV (pp)", round(float(tv), 3))
    if folder == OUT:
        assert all(row["sub"] >= .98 for row in report.values())
        for name in ("combat", "boss_rage"):
            row = report[name]
            assert abs(row["bodyDb"]) <= 5.5 and row["field"] <= .78, name
            assert .22 <= row["lagRms"] <= .48 and 16 <= row["crest"] <= 22, name
        rage = report["boss_rage"]
        assert rage["spanLU"] >= 2 and tv > 6.35
        assert all(-26 <= bar <= -24 for bar in rage["bars17_20"][:3])
        assert -21 <= rage["bars17_20"][3] <= -19 and rage["min400ms"] >= -30
        assert 9 <= rage["contrast"] <= 11 and abs(rage["bars17_20_vs21_24"][1]+13.4) <= .5


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", nargs="?", type=Path, default=OUT)
    parser.add_argument("--listen", type=Path, help="Also export L3 stereo FLACs")
    args = parser.parse_args()
    audit(args.folder.resolve(), args.listen)

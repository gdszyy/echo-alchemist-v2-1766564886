"""Read back delivery bytes, without importing the composer or its meters."""
import json
from pathlib import Path
import re
import struct
import subprocess

import imageio_ffmpeg
import numpy as np
from scipy import signal
import soundfile as sf


ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / "assets/audio/astra_ost/manifest.json").read_text(encoding="utf8"))
rate = 44100


def seam(samples):
    jump = abs(samples[0]-samples[-1]).max()
    return 20*np.log10(max(1e-12, jump))


for scene, track in manifest["tracks"].items():
    frames = round(128 * 60 * rate / track["bpm"])
    assert track["frames"] == frames and abs(track["durationSec"]-frames/rate) < 1e-7
    mix = np.zeros((frames, 2))
    for name, stem in track["stems"].items():
        path = ROOT / stem["url"]
        data = path.read_bytes()
        assert struct.unpack_from("<i", data, data.index(b"vorbis")+19)[0] == 192000
        assert 189000 < 8*len(data)*rate/frames < 198000
        assert sf.info(path).subtype == "VORBIS"
        x, sr = sf.read(path, always_2d=True)
        assert sr == rate and x.shape == mix.shape and np.isfinite(x).all(), path
        rms_db = 10*np.log10(np.mean(x**2))
        assert -50 < rms_db < -6 and abs(rms_db-stem["rmsDb"]) < .02, path
        assert max(abs(x.min()), x.max()) < 1 and seam(x) < -45, path
        assert abs(seam(x)-stem["seamDb"]) < .03
        if name == "bass":
            low = signal.sosfilt(signal.butter(8, 140, fs=rate, output="sos"), x, axis=0)
            assert np.corrcoef(low.T)[0,1] > .99
        mix += x
    # No silent passages on the full mix, including the join.
    windows = np.array_split(mix, round(frames/rate*10))
    assert all(np.mean(window**2) > 1e-6 for window in windows)
    result = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-nostats", "-f", "f64le",
                             "-ar", str(rate), "-ac", "2", "-i", "pipe:0", "-af",
                             "ebur128=peak=true:framelog=verbose", "-f", "null", "-"],
                            input=mix.tobytes(), stderr=subprocess.PIPE, check=True)
    summary = result.stderr.decode().split("Summary:")[-1]
    lufs = float(re.search(r"I:\s+(-?[\d.]+) LUFS", summary)[1])
    peak = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", summary)[1])
    corr = np.corrcoef(mix.T)[0, 1]
    report = track["dsp"]
    assert -14.5 <= lufs <= -13 and peak <= -1 and corr > .35 and seam(mix) < -45, scene
    assert lufs == report["lufs"] and peak == report["truePeakDbtp"]
    assert abs(corr-report["stereoCorrelation"]) < .001 and abs(seam(mix)-report["seamDb"]) < .02
    print(f"PASS {scene} {frames} frames, {lufs} LUFS, {peak} dBTP, r={corr:.3f}, join={seam(mix):.2f} dBFS")


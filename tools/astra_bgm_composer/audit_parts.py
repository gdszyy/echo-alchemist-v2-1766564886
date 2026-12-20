"""Measure isolated parts before stem processing; no conclusions from note gates alone."""
import numpy as np
from scipy import signal

from instruments import RATE, rms
from mastering import db


def brass_ratio(pitch, wave):
    f, p = signal.periodogram(wave, RATE, window="hann")
    fundamental = 440*2**((pitch-69)/12)
    harmonics = []
    for n in range(1, 17):
        center = n*fundamental
        width = min(.42*fundamental, max(9, .026*center))
        harmonics.append(p[np.abs(f-center) < width].sum())
    return 10*np.log10(sum(harmonics[7:])/sum(harmonics[:4]))


def inspect_parts(scene, desk):
    stats = {}
    if scene == "sanctuary":
        # Measure each cello attack in the first 80 ms of the written note,
        # with the complete accompaniment (including pad and room returns).
        sos = signal.butter(6, [800, 4000], fs=RATE, btype="bandpass", output="sos")
        solo, backing = (signal.sosfilt(sos, desk.audio[k], axis=0) for k in ("lead", "other"))
        delta = []
        for voice, start in desk.leads:
            if voice == "cello":
                span = slice(start, start+round(.08*RATE))
                delta.append(db(rms(solo[span])) - db(rms(backing[span])))
        stats["cello"] = dict(notes=len(delta), medianDb=round(float(np.median(delta)), 3),
                              rangeDb=np.round([min(delta), max(delta)], 3).tolist(),
                              inRange=int(sum(3 <= x <= 6 for x in delta)))
    else:
        peaks, residual, lengths = [], [], []
        size = round(.002*RATE)
        for voice, offset, wave in desk.articulations:
            block = wave[:len(wave)//size*size].reshape(-1, size)
            peak = np.argmax(np.mean(block**2, axis=1))
            peaks.append(offset+(peak+.5)*size/RATE)
            tail = wave[round((desk.step-offset)*RATE):]
            residual.append(np.sum(tail**2)/np.sum(wave**2))
            lengths.append(len(wave)/RATE/desk.step)
        stats["short"] = dict(notes=len(peaks), late=int(sum(t >= desk.step for t in peaks)),
                              peakMs=round(float(np.median(peaks)*1000), 2),
                              residualPct=float(np.median(residual)*100),
                              gate=[round(min(lengths), 3), round(max(lengths), 3)])
        for name in sorted({v for v, _, _ in desk.brass}):
            ratios = [brass_ratio(k, w) for voice, k, w in desk.brass if voice == name]
            stats[name] = round(float(np.median(ratios)), 2)
    print(scene, stats, flush=True)
    if scene == "sanctuary":
        # V2.1 allows individual bows to float. Check the phrase balance and
        # the actual fader excursion separately, not a fixed per-note ratio.
        assert len(delta) == 73 and 3 <= np.median(delta) <= 6
    else:
        assert len(peaks) == 15 and stats["short"]["late"] <= 1
        assert stats["short"]["residualPct"] < 15 and .65 <= min(lengths) <= max(lengths) <= .85
        if scene == "boss_calm":
            assert all(stats[name] > -40 for name in ("bone", "horn", "trumpet"))
    return stats


if __name__ == "__main__":
    from compose_echo_ost import TEMPO, arrange
    from mastering import prepare
    import sys
    for name in sys.argv[1:] or TEMPO:
        orchestra = arrange(name)
        if name == "sanctuary":
            levels = prepare(orchestra, name)
            print("Measured cello ride and accompaniment duck:", levels)
            assert max(map(abs, levels["rideDb"])) <= 2.5
            assert -4 <= levels["duckDb"] <= -3
        inspect_parts(name, orchestra)
        del orchestra

"""Render the four native arrangements of Canticle of Ash; no sequencer import."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
sys.dont_write_bytecode = True

from instruments import BUSES, Desk, RATE, ROOT
from mastering import BANDS, OUT, render
from percussion import percussion
from score import DYNAMICS, RESPONSES, bars

TEMPO = {"sanctuary": 114, "combat": 114, "boss_calm": 128, "boss_rage": 139}


def sanctuary(desk, bar, low, h, melody, answer, d):
    first = 16*bar
    cello = bar < 8 or bar >= 24
    for at, key, span in melody:
        desk.play("lead", "cello" if cello else "solo", key-12 if cello else key,
                  first+at, span*.91, d*(.9 if span == 1 else 1), -.04,
                  velocity=.34 if bar < 4 or bar >= 28 else .63)
    # Pedal changes on the bass line, a broken upper triad, then a rest.
    harp = [(0, h[0]), (4, h[2]), (10, h[1])] if bar%2 else [(2, h[1]), (7, h[3]), (12, h[2])]
    if 16 <= bar < 23:
        harp = [(0, h[0]), (3, h[2]), (6, h[3]), (10, h[1]), (13, h[2])]
    for at, key in harp:
        if bar in (7, 15, 23, 31) and at > 5:
            break
        desk.play("other", "harp", key, first+at, 3.8, .45*d, -.71, velocity=.57 if 16 <= bar < 23 else .35)
    desk.play("other", "pizz", low+12, first, 3, .36*d, .59, velocity=.35)
    for at, key, span in answer:
        if not any(start <= at < start+n for start, _, n in melody):
            desk.play("other", "pizz", key, first+at, min(span, 3), .38*d, .54, velocity=.44)
    for voice, pitch, pan in [("viola", h[0], .74), ("violin", h[3], -.64)]:
        desk.play("other", voice, pitch, first+.08, 14.8, .26*d, pan, velocity=.29)
    if bar in (3, 7, 15, 31):
        return
    desk.play("vocals", "chant", h[1]-12, first+1, 12, .73*d, -.48)
    if bar >= 8:
        desk.play("vocals", "chant", h[3], first+3.1, 10, .42*d, .56)


def combat(desk, bar, low, h, melody, answer, d):
    first = 16*bar
    for at, key, span in melody:
        if span <= 3:
            desk.play("other", "vln_spic", key, first+at, span, 1.06*d, -.69, velocity=.81)
        else:
            desk.play("lead", "solo", key, first+at, span*.86, .93*d, -.08)
        if span >= 4 and bar >= 8:
            desk.play("other", "cello", key-12, first+at, span*.82, .56*d, .74)
    for at, key, span in answer:
        if span >= 2:
            desk.play("other", "vc_spic", key, first+at, min(2.6, span), .71*d, .81)
    # Leave the snare's answer uncovered in the second half of each phrase.
    bow = [(0, 3, 6, 10, 14), (2, 5, 9), (0, 4, 7, 11), (2, 6),
           (0, 3, 8, 11, 14), (2, 5, 8, 10), (0, 3, 6, 9, 12), (0, 4)]
    for i, at in enumerate(bow[bar%8]):
        pitch = h[(i+bar)%4]
        desk.play("other", "vla_spic", pitch, first+at, 1.85, .65*d, .73,
                  velocity=.48 if i%2 else .78)
        if at < 9 or 16 <= bar < 23:
            desk.play("other", "vc_spic", low+12, first+at, 1.8, .61*d, -.78)
    if bar not in (7, 15, 23, 31):
        desk.play("vocals", "chant", h[0]-12, first+2, 9, d, -.59)
        desk.play("vocals", "chant", h[2], first+6, 7, .63*d, .62)


def procession(desk, bar, low, h, melody, d):
    first = 16*bar
    response = bar in RESPONSES
    if response:
        for at, key, span in melody:
            if span < 2:
                continue
            desk.play("vocals", "chant", key-12, first+at, span*.83, d, .55)
            desk.play("vocals", "chant", key-24, first+at+.09, span*.76, .72*d, -.57)
        desk.play("other", "viola", h[1], first, 12, .48*d, .76)
        if bar in (7, 15, 23, 31):
            desk.play("brass", "bone_stac", low+12, first, 3, d, .57, velocity=.93)
    else:
        # Brass states the call in broad values. Strings carry the ornaments.
        for at, key, span in melody:
            if span < 3:
                continue
            desk.play("brass", "horn", key-12, first+at, span*.90, d, -.54, velocity=.94)
            desk.play("brass", "bone", key-24, first+at+.04, span*.87, .78*d, .66, velocity=.95)
            desk.play("brass", "trumpet", key, first+at, span*.8, .57*d, .24, velocity=.98)
        desk.play("brass", "horn_stac", h[0], first, 3, .72*d, -.4, velocity=.94)
        desk.play("vocals", "chant", h[3]-12, first+8, 5.5, .49*d, .38)
    for at, key, span in melody:
        if span < 3:
            desk.play("other", "vln_spic", key, first+at, span, .74*d, -.72)
    if bar not in (15, 31):
        desk.play("vocals", "organ", h[0], first, 12, .105*d)
        desk.play("other", "violin", h[3]+12, first+2, 10, .39*d, -.69)


def rupture(desk, bar, low, h, melody, d):
    first = 16*bar
    if 16 <= bar < 20:
        for at, key, span in melody:
            desk.play("vocals", "chant", key, first+at, span*.88, d, -.23)
        # Keep the pulse audible under Foley. The two inner voices breathe on
        # different beats so that the chant can rest without emptying the hall.
        desk.play("other", "low_trem", h[0], first, 16, .82*d, -.5, velocity=.33)
        desk.play("vocals", "chant", h[2]-12, first, 15.7, .68*d, .55)
        for at, weight in ((0, .9), (4, .57), (8, .77), (12, .62)):
            desk.play("other", "vc_spic", low+12, first+at, 3.3, weight*d, .32, velocity=.44)
        if bar == 19:
            desk.play("other", "low_trem", h[1], first+8, 7.6, d, .57)
        return
    for at, key, span in melody:
        if span <= 2:
            desk.play("other", "vln_spic", key, first+at, span, 1.11*d, -.74, velocity=.94)
        else:
            desk.play("lead", "violin", key, first+at, span*.87, .93*d, -.12, velocity=.93)
        if span >= 3 and (at < 6 or bar >= 20):
            register = key-12 if bar >= 20 else key
            desk.play("brass", "trumpet_stac", register, first+at, min(3, span), .88*d, .70, velocity=.99)
            desk.play("brass", "bone_stac", register-12, first+at, min(3, span), .79*d, -.68, velocity=.96)
            if span >= 5:
                desk.play("brass", "horn", register-12, first+at, span*.78, .75*d, -.54, velocity=.96)
    stop = 6 if bar == 15 else 11 if bar in (7, 23, 31) else 15
    desk.play("other", "treble_trem", h[3]+12, first, stop, .67*d, -.82, velocity=.92)
    if bar == 15:
        # Answer the cutoff on beat three. A3 is common to Dm(add9) and Fmaj9.
        desk.play("other", "low_trem", h[0], first+8, 8, .68*d, .48, velocity=.33)
    else:
        desk.play("other", "low_trem", h[1], first+.11, stop-.1, .64*d, .83, velocity=.85)
    shouts = [(0, 6, 11), (3, 9), (0, 5, 8, 14), (2, 7, 10), (0, 3, 9), (5, 11, 14), (0, 6, 9, 12), (0, 3)]
    for at in shouts[bar%8]:
        desk.play("vocals", "syllable", h[0]-12, first+at, 2.24, .84*d, -.78)
        desk.play("vocals", "syllable", h[3], first+at+.06, 2.15, d, .81)
        desk.play("vocals", "syllable", h[1], first+at+.11, 2.08, .71*d, -.36)
    if bar in (6, 10, 14, 20, 22, 26, 28, 30):
        desk.play("vocals", "chant", h[2], first+3, 10, .68*d, .39)


def arrange(scene):
    desk = Desk(TEMPO[scene], 7041 + list(TEMPO).index(scene))
    for bar, (low, harmony, melody, answer) in enumerate(bars(scene)):
        d = DYNAMICS[scene][bar//8]*(.97, .9, 1.03, .88, 1, 1.04, 1.12, .86)[bar%8]
        breakdown = scene == "boss_rage" and 16 <= bar < 20
        if breakdown:
            d *= (.435, .47, .395, .655)[bar-16]
        if scene == "sanctuary":
            sanctuary(desk, bar, low, harmony, melody, answer, d)
        elif scene == "combat":
            combat(desk, bar, low, harmony, melody, answer, d)
        elif scene == "boss_calm":
            procession(desk, bar, low, harmony, melody, d)
        else:
            rupture(desk, bar, low, harmony, melody, d)
        hold = 6 if scene == "boss_rage" and bar == 15 else 15
        desk.play("bass", "bass", low, bar*16, hold, d, velocity=.33 if scene == "sanctuary" else .86)
        if scene in ("combat", "boss_rage") and not breakdown:
            for at in ([0, 6, 11] if scene == "combat" else [0, 3, 9, 12]):
                if at < hold:
                    desk.play("bass", "cb_spic", low, bar*16+at, 2.4, .74*d)
        percussion(desk, scene, bar, d, low)
    return desk


def build(stage):
    tracks = {scene: render(scene, arrange(scene), stage) for scene in TEMPO}
    manifest = dict(schemaVersion=1, title="灰烬圣咏 / Canticle of Ash", composer="Astra 6.3",
                    defaultLayout="four_masters", stemNames=BUSES, sampleRate=RATE, channels=2,
                    codec="Vorbis", nominalKbps=192, firstBeatSec=.046, bandEdgesHz=BANDS, totalFiles=16,
                    totalBytes=sum(s["bytes"] for t in tracks.values() for s in t["stems"].values()),
                    tracks=tracks)
    (stage/"manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n", encoding="utf8")


def main():
    # A failed encode or rejected scene must not replace the working score.
    staging = ROOT / "tmp" / "codex" / "REQ-20261220-astra-ost"
    staging.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=staging) as directory:
        stage = Path(directory)
        build(stage)
        files = [Path(scene, f"{bus}.ogg") for scene in TEMPO for bus in BUSES]
        files.append(Path("manifest.json"))
        replaced = []
        try:
            for name in files:
                target = OUT / name
                target.parent.mkdir(parents=True, exist_ok=True)
                backup = stage / "previous" / name
                if target.exists():
                    backup.parent.mkdir(parents=True, exist_ok=True)
                    target.replace(backup)
                replaced.append(name)
                (stage / name).replace(target)
        except BaseException:
            for name in reversed(replaced):
                backup = stage / "previous" / name
                if backup.exists():
                    backup.replace(OUT / name)
                else:
                    (OUT / name).unlink(missing_ok=True)
            raise


if __name__ == "__main__":
    main()


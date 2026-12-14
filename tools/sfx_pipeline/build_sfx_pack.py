"""Offline Foley pack. Stage and decode every variant before publishing."""
import argparse
import csv
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from scipy import ndimage, signal
import soundfile as sf

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "scratch/sfx_cc0_sources"
POOL = SOURCES / "local_pool"
CATALOG = SOURCES / "robj_meta/CATALOG.csv"
NOTES = SOURCES / "robj_meta/LICENSE-NOTES.md"
SPEC = ROOT / "scratch/sfx_upgrade_spec_v1.md"
PACK = ROOT / "assets/audio/sfx"
LEDGER = Path(__file__).with_name("sfx_source_license_manifest.json")
FFMPEG = Path(sys.base_prefix) / "Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe"
SR = 44100
SEED = 12086
SELECTION_SHA = "54523c74c3869061b48011b06471b78b737875daf46b1476fc117e87bc9ac6e0"
BANNED = re.compile(r"sci[\s_-]*fi|8[\s_-]*bit|chiptune|laser|glitch|arcade|preview|example.mix|voice.over|music.loop", re.I)
CATEGORIES = {"kenney-impactsounds", "kenney-interfacesounds", "100-cc0-wood-metal-sfx", "kenney-rpgaudio"}

# Spec §1.6, §2.4. 1-based slot number is part of the take rotation.
# slot, takes, T/B/A groups, preset, loudness class, nominal ms, bus, mode, dB, semitones, cooldown
ROWS = """
gacha_shaker_clink    4 01 05 18 peg      pin     114 peg    R -12   1.0 58
gacha_gate_open       3 19 09 16 latch    hit     208 peg    R -9    0.6 0
gacha_wheel_open      4 05 22 15 latch    pin     151 peg    R -12   0.8 40
gacha_wheel_locked    4 07 19 16 latch    pin     184 peg    R -9.5  0.7 40
gacha_rare_slowmo     3 03 08 21 ritual   climax  840 hall   R -8    0.3 260
gacha_golden_reveal   3 04 08 10 ritual   climax  962 hall   R -7    0.2 0
forge_peg_hit         4 01 05 10 peg      pin     122 peg    R -12.5 1.1 24
forge_orb_showcase    3 04 03 27 pickup   notice  340 hall   R -10   0.5 0
forge_evolve_burst    3 17 09 08 ritual   climax  765 hall   R -6.5  0.3 0
refine_quench_ok      4 17 28 27 element  climax  361 hall   R -7.5  0.4 0
refine_crack          4 02 23 01 crystal  crush   289 peg    R -9    0.8 0
combat_shoot          4 06 22 16 hit      hit     169 master L -11   0.8 38
combat_hit_pyro       4 23 13 27 element  element 337 hall   L -11   0.9 40
combat_hit_cryo       4 01 02 03 crystal  element 254 hall   L -11.5 0.8 40
combat_hit_lightning  4 15 21 05 cut      element 226 hall   L -11   0.7 75
combat_hit_venom      4 14 28 27 element  element 329 master L -12   0.9 40
combat_explosion      3 17 11 21 ritual   climax  594 hall   L -8    0.8 90
ui_brass_click        4 05 14 15 ui       ui       84 peg    R -15   0.5 35
anvil_strike          4 17 20 09 heavy    crush   380 hall   R -7.5  0.7 30
forge_slot_land       4 06 16 03 pickup   notice  252 hall   R -10   0.6 35
forge_fever_start     3 20 08 21 ritual   climax  778 hall   R -7.5  0.3 220
fusion_charge         3 04 28 21 ritual   notice  667 hall   R -9    0.4 0
peg_hit_normal        4 05 24 14 peg      pin     102 peg    L -16   1.2 32
peg_hit_bounce        4 06 22 10 peg      pin     124 peg    L -14   1.0 32
combat_hit_normal     4 24 12 14 hit      hit     173 master L -12   1.0 40
combat_hit_critical   4 20 11 09 heavy    crush   333 master L -9    0.7 0
combat_slash          4 25 27 21 cut      hit     235 master L -11   0.9 58
combat_split          4 01 15 04 cut      hit     202 peg    L -12   0.8 48
combat_shatter        4 02 23 03 crystal  crush   357 hall   L -10   1.1 65
pickup_collect        4 04 26 18 pickup   hit     157 peg    L -14   0.6 45
pickup_powerup        4 01 10 08 pickup   notice  325 hall   L -11   0.5 48
boss_entrance         3 17 09 08 ritual   climax  988 hall   L -7.5  0.4 300
boss_break            3 07 23 21 ritual   climax  657 hall   L -8    0.7 140
boss_enrage           3 20 11 28 ritual   climax  812 hall   L -8    0.4 240
boss_defeat           3 17 09 08 ritual   climax 1020 hall   L -7    0.4 260
boss_warning          3 05 08 10 ritual   danger  540 hall   L -8.5  0.15 260
shop_merchant_arrival 3 18 26 16 pickup   notice  347 hall   L -11   0.4 240
shop_purchase         3 26 05 14 ui       ui      103 peg    L -13   0.5 80
crystal_parry         4 02 20 03 crystal  danger  342 hall   L -9    0.6 110
danger_heartbeat      3 14 13 27 heart    heart   214 master L -16   0.3 720-820
"""
# §3.2  T/B/A gain, onset delay, valid duration interval.
PRESETS = {
    "ui": ((-1, 0, -18), (0, 3, 12), (45, 120)),
    "peg": ((-2, 0, -15), (0, 4, 14), (65, 160)),
    "latch": ((-2, 0, -13), (0, 6, 22), (90, 240)),
    "hit": ((-2.5, 0, -13), (0, 6, 18), (110, 240)),
    "heavy": ((-1.5, 0, -9), (0, 5, 25), (200, 480)),
    "cut": ((-1, 0, -11), (0, 8, 24), (140, 300)),
    "crystal": ((-2, 0, -9), (0, 5, 26), (180, 460)),
    "element": ((-4, 0, -9), (0, 9, 30), (200, 450)),
    "pickup": ((-2, 0, -12), (0, 5, 24), (100, 400)),
    "ritual": ((-3, 0, -7), (0, 10, 38), (420, 1150)),
    "heart": ((-8, 0, -18), (0, 4, 22), (120, 260)),
}
# §3.6 LUFS400 and reconstructed peak, both checked after encoding.
LIMITS = {
    "ui": (-25, -21, -6, -3), "pin": (-23, -19, -5, -2.5),
    "hit": (-20, -16, -4, -2), "element": (-19, -15, -4, -2),
    "crush": (-17, -13, -3, -1.5), "notice": (-20, -16, -4, -2),
    "climax": (-16, -12, -2.5, -1.5), "danger": (-18, -14, -3, -1.5),
    "heart": (-25, -20, -7, -3),
}
VARIANTS = [
    ((0, 0, 0), 0, 1, 0), ((1, -.4, -2), .35, .94, 2),
    ((-1.2, .5, .8), -.45, 1.07, 3), ((-.5, 0, 1.5), .1, 1.19, 1),
]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check_names(text):
    match = BANNED.search(text)
    if match:
        raise ValueError(f"禁止来源 {match.group()!r}，拒绝制作")


def load_sources(pool=POOL, catalog=CATALOG):
    """Resolve the approved ordered list by content, not by renamed local filenames."""
    section = SPEC.read_text(encoding="utf-8").split("### DOWNLOAD_MANIFEST_JSON\n")[-1]
    paths = json.loads(section.split("```json")[1].split("```")[0])
    if len(paths) != 112 or sha(("\n".join(paths) + "\n").encode()) != SELECTION_SHA:
        raise ValueError("原始 28 组精选路径或顺序与 §2.2 不符")
    notes = NOTES.read_bytes()
    if not all(label in notes for label in (b"lavender-cc0-sounds", b"CC0 1.0", b"Kenney packs", b"numbered packs")):
        raise ValueError("缺少 CC0 授权说明")
    with catalog.open(encoding="utf-8-sig", newline="") as f:
        rows = {r["path"]: r for r in csv.DictReader(f) if r["path"] in paths}
    if len(rows) != 112 or len({r["sha256"] for r in rows.values()}) != 112:
        raise ValueError("CATALOG 必须精确命中 112 条且哈希唯一")
    pool = pool.resolve()
    files = {}
    for path in sorted(pool.rglob("*.ogg")):
        if path.is_symlink() or not path.resolve().is_relative_to(pool):
            raise ValueError(f"素材越界 {path}")
        files.setdefault(sha(path.read_bytes()), path)
    entries, sounds = [], []
    for index, key in enumerate(paths):
        row = rows[key]
        digest = row["sha256"]
        if digest not in files:
            raise ValueError(f"{key} 缺少同 SHA-256 实体，预期 {digest}")
        file = files[digest]
        relative = file.relative_to(pool).as_posix()
        check_names(" ".join([key, row["source"], row["category"], relative]))
        if row["source"] != "lavender-cc0-sounds" or row["category"] not in CATEGORIES or row["format"] != "vorbis":
            raise ValueError(f"{key} 来源或格式不在许可范围")
        raw = file.read_bytes()
        if sha(raw) != digest:
            raise ValueError(f"{file} 预期 SHA-256 {digest} 实测 {sha(raw)}")
        with sf.SoundFile(io.BytesIO(raw)) as f:
            if (f.format, f.subtype) != ("OGG", "VORBIS") or f.samplerate not in (44100, 48000) or f.channels not in (1, 2):
                raise ValueError(f"{file} 编码规格不符")
            if not .10 <= f.frames / f.samplerate <= 1.8 or (int(row["sample_rate"]), int(row["channels"])) != (f.samplerate, f.channels):
                raise ValueError(f"{file} 原录音规格与目录不符")
            x, rate = f.read(always_2d=True), f.samplerate
        if not np.isfinite(x).all() or np.max(abs(x)) < 1e-6:
            raise ValueError(f"{file} 无效录音")
        mono = x.mean(axis=1)
        loss = 10 * np.log10(np.mean(x*x) / max(1e-20, np.mean(mono**2)))
        fold = {"method": "mono" if x.shape[1] == 1 else "mean", "lossDb": round(float(loss), 6)}
        if x.shape[1] == 2:
            side = (x[:, 0] - x[:, 1]) / 2
            fold["correlation"] = round(float(np.corrcoef(x.T)[0, 1]), 6)
            fold["sideMidDb"] = round(float(10*np.log10(max(1e-20, np.mean(side**2)) / max(1e-20, np.mean(mono**2)))), 6)
            if loss > 3:
                best = int(np.argmax(np.mean(x*x, axis=0)))
                mono, fold["method"] = x[:, best], ("left", "right")[best]
        entries.append(dict(group=index//4+1, take=index%4+1, catalogPath=key, source=row["source"],
                            category=row["category"], license="CC0-1.0", sha256=digest, path=relative,
                            localPath=(POOL.relative_to(ROOT) / relative).as_posix(),
                            credit="Kenney" if row["category"].startswith("kenney") else "100 CC0 Wood & Metal (collection notice)",
                            fold=fold))
        sounds.append(signal.resample_poly(mono, 147, 160) if rate == 48000 else mono)
    return entries, sounds


def recipes(sources, slots=()):
    for i, line in enumerate(ROWS.strip().splitlines(), 1):
        name, count, t, b, a, preset, level, ms, bus, mode, gain, pitch, cd = line.split()
        if slots and name not in slots:
            continue
        gains, delays, _ = PRESETS[preset]
        for v in range(1, int(count)+1):
            adjust, shift, factor, tail = VARIANTS[v-1]
            picks = ((i+v-2)%4, (3*i+v-2)%4, (i+tail)%4)
            layers = []
            for j, (group, take) in enumerate(zip((t, b, a), picks)):
                index = (int(group)-1)*4+take
                src = sources[index]
                layer = {k: src[k] for k in ("path", "localPath", "catalogPath", "sha256", "source", "license", "category")}
                layer.update(role=("transient", "body", "air")[j], sourceIndex=index,
                             offsetMs=delays[j]+(4 if j == 1 and v == 4 else 0),
                             gainDb=gains[j]+adjust[j]-(2 if j == 2 and bus == "peg" else 0))
                layers.append(layer)
            yield dict(slotId=name, slotNumber=i, variant=v, url=f"assets/audio/sfx/{name}_v{v}.ogg",
                       recipeVersion="sfx-v1", seed=SEED,
                       preset=preset, loudnessClass=level, lengthMs=round(int(ms)*factor, 2),
                       pitchShift=shift, layers=layers, bus=bus, mixMode="layer" if mode == "L" else "replace",
                       gainDb=float(gain), rateSemitones=[-float(pitch), float(pitch)],
                       cooldownMs=[int(n) for n in cd.split("-")] if "-" in cd else int(cd))


def samples(ms):
    return round(ms*SR/1000)


def eq(x, frequency, db, q=1.):
    """Peaking EQ, constant Q."""
    a, w = 10**(db/40), 2*np.pi*frequency/SR
    c, s = -2*np.cos(w), np.sin(w)/(2*q)
    return signal.lfilter([1+s*a, c, 1-s*a], [1+s/a, c, 1-s/a], x)


def compress(x, threshold, ratio, attack, release, cap):
    # Envelope follower in 1 ms blocks with sample-interpolated gain.
    step = samples(1)
    powers = np.mean(np.pad(x*x, (0, (-len(x)) % step)).reshape(-1, step), axis=1)
    reduction = np.clip((10*np.log10(powers+1e-16)-threshold)*(1-1/ratio), 0, cap)
    state = 0.
    rise, fall = 1-math.exp(-1/attack), 1-math.exp(-1/release)
    for k, target in enumerate(reduction):
        state += (target-state)*(rise if target > state else fall)
        reduction[k] = state
    return x * np.interp(np.arange(len(x)), np.arange(len(reduction))*step, 10**(-reduction/20))


def sustain(x, size, rng):
    """Extend the recorded resonance only, with crossfaded grains, never a second attack."""
    if len(x) >= size:
        return x[:size].copy()
    y = np.zeros(size)
    y[:len(x)] = x
    pos = len(x)
    width = min(samples(64), len(x)//3)
    if width < 16:
        raise ValueError("主体素材过短")
    cross = np.sin(np.linspace(0, np.pi/2, width//2))**2
    while pos < size:
        start = rng.integers(len(x)//3, len(x)-width+1)
        chunk = x[start:start+width]
        i = pos-len(cross)
        y[i:pos] += (chunk[:len(cross)]-y[i:pos])*cross
        end = min(size, i+width)
        y[pos:end] = chunk[len(cross):end-i]
        pos = end
    return y


def shape_layer(source, record, j, n, rng):
    slot, v, preset = record["slotId"], record["variant"], record["preset"]
    dark = slot in {"gacha_wheel_locked", "combat_explosion", "boss_enrage", "boss_defeat", "danger_heartbeat"}
    shift = record["pitchShift"]
    x = signal.resample(source, round(len(source)/2**(shift/12))) if shift else source
    # Light edge / heavy centre use opposite ends of each material's EQ range.
    hp, lp = [
        [(260, 11200), (420, 14000), (180, 9000), (310, 12300)],
        [(70, 6300), (130, 9000), (45, 4500), (85, 7500)],
        [(460, 8100), (900, 11000), (350, 5500), (590, 9800)],
    ][j][v-1]
    if dark:
        lp = max((9000, 4500, 5500)[j], lp*.8)
    if j == 2 and slot == "refine_quench_ok":
        hp = 850
    x = signal.sosfilt(signal.butter(2, [hp, lp], fs=SR, btype="bandpass", output="sos"), x)
    bands = [((2850, 1.8, .9), (6500, -2, 1.8)), ((265, 1.8 if dark else 1., .8), (910, -1 if dark else 1, 1)),
             ((2100, -2, 1), (7200, -1, 1))][j]
    for band in bands:
        x = eq(x, *band)
    active = np.flatnonzero(abs(x) > np.max(abs(x))*.04)
    x = x[active[0]:min(len(x), active[-1]+samples(4))]
    if j == 0:
        # Keep only the contact; the object's decay belongs to the other takes.
        n = min(n, len(x), samples(32 if preset in ("ui", "peg") else 82))
    y = sustain(x, n, rng)
    if np.max(abs(y)) < 1e-8:
        raise ValueError(f"{slot} 第 {j+1} 层无有效内容")
    y = y / np.max(abs(y))
    y = compress(y, *[(-18, 1.6, 8, 45, 2.5), (-20, 2.2, 12, 90, 4), (-24, 1.5, 18, 140, 3)][j])
    t = np.linspace(0, 1, len(y))
    if j == 2 and slot in ("gacha_rare_slowmo", "fusion_charge", "boss_enrage"):
        y = y[::-1] * (.38 + .62*t**1.6)
    else:
        y *= np.exp(-t*(3.2, 1.55 if dark else 1.2, .85)[j])
    if j == 1 and slot == "gacha_rare_slowmo":
        y = np.roll(y, n//6)
        y[:n//6] = 0
    if j == 1 and slot == "fusion_charge":
        # Let the vessel speak before its rising, reversed ring.
        y = .55*y + y[::-1] * (.45 + .55*t)
    if j == 1 and slot in ("boss_enrage", "boss_defeat"):
        y *= (1 + .36*np.sin(2*np.pi*(4*t+4*t*t))) if slot == "boss_enrage" else np.exp(-2.2*t)
    if j == 2 and slot == "boss_entrance":
        y *= .15 + .85*np.minimum(1., t*6)
    if (j == 0 and slot in ("combat_split", "combat_shatter", "crystal_parry", "boss_break", "boss_defeat")) or (
            j == 0 and v == 4 and preset not in ("ui", "heart")):
        # Fractures progress outwards; the last take has a looser secondary contact.
        offset = samples(31 if slot == "combat_split" else 18+3*v)
        if offset < len(y):
            y[offset:] += .48*y[:-offset]
    if j == 1 and slot == "danger_heartbeat":
        delay = round(n*.44)
        y[delay:] += .68*y[:-delay]
    if j == 0:
        y *= np.minimum(1., (1-t)*5)
    else:
        ramp = min(samples(1 if j == 1 else 4), len(y))
        y[:ramp] *= np.sin(np.linspace(0, np.pi/2, ramp))**2
    return y


def mix(record, sounds):
    n = samples(record["lengthMs"])
    y = np.zeros(n)
    rng = np.random.default_rng([SEED, record["slotNumber"], record["variant"]])
    for j, layer in enumerate(record["layers"]):
        offset = samples(layer["offsetMs"])
        part = shape_layer(sounds[layer["sourceIndex"]], record, j, n-offset, rng)
        y[offset:offset+len(part)] += part * 10**(layer["gainDb"]/20)
    for f, gain in [(), ((3200, 1),), ((320, 1.2), (4000, -.8)), ((1400, -1),)][record["variant"]-1]:
        y = eq(y, f, gain)
    # Separate material damping from the take's pitch/length. A bright contact
    # releases early; the heavier and loose takes retain the full decay.
    damping = (.955, .885, 1., 1.)[record["variant"]-1]
    y = y[:round(n*damping)]
    n = len(y)
    preset = record["preset"]
    attack = samples(1.1 if preset in ("ui", "peg", "latch", "hit") else 1.8)
    fade = samples({"ui": 8, "peg": 10, "latch": 12, "heavy": 30, "ritual": 38}.get(preset, 18))
    window = np.ones(n)
    window[:attack] = np.sin(np.linspace(0, np.pi/2, attack))**2
    window[-fade:] = np.cos(np.linspace(0, np.pi/2, fade))**2
    return y, window


def master(y, window, target, ceiling, tail_ms):
    """Ride the envelope first, then smooth peaks. Match event loudness and crest independently."""
    from audit_sfx_pack import levels, peak
    hp = signal.butter(2, 35, "highpass", fs=SR, output="sos")
    x = signal.sosfilt(hp, y)
    x /= np.max(abs(x))
    local = ndimage.uniform_filter1d(ndimage.maximum_filter1d(abs(x), samples(5)), samples(4))
    lo, hi = -1.8, 2.6
    for _ in range(10):
        strength = (lo+hi)/2
        shaped = x / (local+.035)**min(strength, 1.)
        if strength > 1:
            drive = 10**((strength-1)*.9)-1
            shaped = np.tanh(shaped*drive)/drive
        z = signal.sosfilt(hp, shaped)*window
        z -= window*(z.sum()/window.sum())
        # The initial Vorbis short block must not straddle the attack.
        z = np.pad(z, (samples(3), samples(tail_ms)))
        lu = levels(z)["lufs400"]
        error = peak(z) - lu - (ceiling-target)
        if abs(error) < .03:
            break
        if error > 0:
            lo = strength
        else:
            hi = strength
    return z * 10**((target-lu)/20)


def encode(pcm, encoder, quality):
    args = [str(encoder), "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", str(SR),
            "-ac", "1", "-i", "pipe:0", "-map_metadata", "-1", "-c:a", "libvorbis",
            "-q:a", str(quality), "-fflags", "+bitexact", "-flags:a", "+bitexact", "-f", "ogg", "pipe:1"]
    proc = subprocess.run(args, input=pcm.astype("<f4").tobytes(), capture_output=True)
    if proc.returncode:
        raise ValueError(proc.stderr.decode(errors="replace"))
    return proc.stdout


def encoder_version(path):
    return subprocess.check_output([str(path), "-version"], text=True).splitlines()[0]


def render(record, sounds, encoder, quality):
    from audit_sfx_pack import measure, quality as check
    y, window = mix(record, sounds)
    low, high, pmin, pmax = LIMITS[record["loudnessClass"]]
    target, wanted = (low+high)/2, (pmin+pmax)/2
    ceiling, tail_ms = wanted, 6
    for _ in range(7):
        pcm = master(y, window, target, ceiling, tail_ms)
        data = encode(pcm, encoder, quality)
        m, _ = measure(data)
        if not check(record, m) and abs(m["lufs400"]-target) < .55 and m["truePeakDbtp"] <= -1.7:
            break
        # Vorbis overlap can bleed past the fade. Move the final window away
        # from that energy instead of changing the impact's dynamics.
        if abs(m["last"]) > .005 and tail_ms < 12:
            tail_ms += 1
        elif m["tailMs"] > 20 and tail_ms > 2:
            tail_ms -= 2
        if not pmin <= m["truePeakDbtp"] <= min(pmax, -1.7):
            ceiling += np.clip(wanted-m["truePeakDbtp"], -2, 2)
    return data, {**record, "sha256": sha(data), "measurements": m}


def replace_inheriting(source, target):
    # NTFS moves retain the staging directory's DACL, even across directories.
    os.replace(source, target)
    if os.name == "nt":
        subprocess.run(["icacls", str(target), "/reset"], check=True, capture_output=True)


def write_changed(path, data):
    if path.is_symlink():
        raise ValueError(f"拒绝写入链接 {path}")
    if not path.exists() or path.read_bytes() != data:
        with TemporaryDirectory(dir=path.parent) as tmp:
            pending = Path(tmp) / path.name
            pending.write_bytes(data)
            replace_inheriting(pending, path)


def publish_pack(stage, directory, provenance, expected):
    """Commit an audited stage on the target volume. The ledger is the last replacement."""
    directory.mkdir(parents=True, exist_ok=True)
    destinations = [directory / name for name in sorted(expected)] + [provenance]
    if any(p.is_symlink() or p.parent.stat().st_dev != stage.stat().st_dev for p in destinations):
        raise ValueError("拒绝链接或跨卷发布")
    lock = stage.parent / (directory.name + ".publish.lock")
    with lock.open("x"):
        pass
    try:
        extras = {p.relative_to(directory).as_posix() for p in directory.rglob("*.ogg")} - expected
        if extras:
            raise ValueError(f"目标目录存在未登记音效，拒绝覆盖 {sorted(extras)}")
        old = {p: p.read_bytes() if p.exists() else None for p in destinations}
        changes = [p for p in destinations if old[p] != (stage / p.name).read_bytes()]
        if not changes:
            return

        # Keep a complete recoverable snapshot outside the served audio directory.
        if any(data is not None for data in old.values()):
            root = ROOT / "scratch/sfx_pipeline_logs" if directory == PACK else directory.parent
            root.mkdir(parents=True, exist_ok=True)
            # Only expose a durable backup once all old files and rollback copies are ready.
            with TemporaryDirectory(prefix="sfx_pending_", dir=root) as tmp:
                pending_backup = Path(tmp) / "snapshot"
                pending_backup.mkdir()
                for path, data in old.items():
                    if data is not None:
                        saved = pending_backup / path.name
                        saved.write_bytes(data)
                        if saved.read_bytes() != data:
                            raise OSError(f"备份校验失败 {saved}")
                        if path in changes:
                            (stage / (path.name + ".old")).write_bytes(data)
                backup = root / Path(tmp).name.replace("sfx_pending_", "sfx_backup_", 1)
                pending_backup.rename(backup)
            print(f"旧版备份 {backup}", flush=True)

        attempted = []
        try:
            for path in changes:
                pending = stage / path.name
                digest = sha(pending.read_bytes())
                attempted.append(path)
                replace_inheriting(pending, path)
                if sha(path.read_bytes()) != digest:
                    raise OSError(f"发布校验失败 {path}")
        except BaseException as cause:
            failures = []
            for path in reversed(attempted):
                try:
                    if old[path] is None:
                        if path.exists():
                            os.replace(path, stage / path.name)
                    elif not path.exists() or path.read_bytes() != old[path]:
                        replace_inheriting(stage / (path.name + ".old"), path)
                    if (path.read_bytes() if path.exists() else None) != old[path]:
                        raise OSError(f"回滚校验失败 {path}")
                except (OSError, subprocess.SubprocessError) as exc:
                    failures.append(str(exc))
            if failures:
                raise OSError(f"回滚失败，保留备份供恢复 {failures}") from cause
            raise
    finally:
        lock.unlink()


def main():
    from audit_sfx_pack import audit
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pool", type=Path, default=POOL)
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--ffmpeg", type=Path, default=FFMPEG)
    parser.add_argument("--quality", type=int, default=4, choices=(3, 4, 5))
    parser.add_argument("--slot", action="append", default=[])
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--offline", action="store_true", help="Always offline")
    parser.add_argument("--verify-existing", action="store_true")
    parser.add_argument("--publish", action="store_true", help="Publish the fully verified pack (default unless --output)")
    parser.add_argument("--output", type=Path, help="Separate staging pack; includes its own provenance file")
    args = parser.parse_args()
    if args.output and (args.publish or args.output.resolve() == PACK.resolve()):
        parser.error("使用 --publish 更新正式包，--output 仅供独立暂存")
    if args.slot and not args.output:
        parser.error("小样必须指定独立 --output 目录")
    directory = args.output or PACK
    provenance = directory / LEDGER.name if args.output else LEDGER
    if args.verify_existing:
        audit(directory, provenance, args.pool, args.catalog, args.slot)
        return
    sources, sounds = load_sources(args.pool, args.catalog)
    plan = list(recipes(sources, args.slot))
    if args.slot and set(args.slot) != {r["slotId"] for r in plan}:
        parser.error("未知槽名")
    print(f"SHA-256 112/112 计划 {len(plan)} OGG，使用 {len({l['sha256'] for r in plan for l in r['layers']})} 条录音")
    if args.dry_run:
        return
    version = encoder_version(args.ffmpeg)
    staging_root = directory.parent if args.output else ROOT / ".codex_tmp"
    staging_root.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="alchemy_foley_", dir=staging_root) as tmp:
        stage = Path(tmp)
        manifest = dict(schemaVersion=1, recipeVersion="sfx-v1", seed=SEED, sampleRate=SR,
                        encoder=version, quality=args.quality, selectionSha256=SELECTION_SHA,
                        pool="scratch/sfx_cc0_sources/local_pool", licenseNotes=NOTES.relative_to(ROOT).as_posix(),
                        licenseNotesSha256=sha(NOTES.read_bytes()), sources=sources, outputs=[])
        with ThreadPoolExecutor(max_workers=4) as workers:
            jobs = workers.map(lambda r: render(r, sounds, args.ffmpeg, args.quality), plan)
            for data, record in jobs:
                (stage / Path(record["url"]).name).write_bytes(data)
                record.update(sampleRate=SR, quality=args.quality, encoder=version)
                manifest["outputs"].append(record)
        ledger = (json.dumps(manifest, ensure_ascii=False, indent=2, allow_nan=False)+"\n").encode()
        (stage / LEDGER.name).write_bytes(ledger)
        audit(stage, stage / LEDGER.name, args.pool, args.catalog, args.slot)
        expected = {Path(r["url"]).name for r in plan}
        publish_pack(stage, directory, provenance, expected)
        print(f"已核验并写入 {directory}，台账 SHA-256 {sha(ledger)}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        sys.exit(f"BUILD FAIL {exc}")

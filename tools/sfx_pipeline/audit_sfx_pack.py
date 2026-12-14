"""Decode and verify the dark alchemy pack. Exit nonzero on any missing observation."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import io
from itertools import combinations
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from time import perf_counter

import numpy as np
import soundfile as sf
from scipy import signal, ndimage

sys.dont_write_bytecode = True
import build_sfx_pack as build

SR = build.SR
MANIFEST = build.ROOT / "assets/audio/manifest.json"
BLOCK = round(.4 * SR)
# BS.1770 pre-filter and RLB high pass at 44.1 kHz (not 48 kHz).
K_SOS = np.array([
    [1.5308412300503475, -2.650979995154729, 1.169079079921587,
     1., -1.6636551132560204, .7125954280732254],
    [1., -2., 1., 1., -1.9891696736297957, .9891990357870394],
])


def levels(x):
    """LUFS400 starts at frame 0. Integrated uses 75% overlap and two gates."""
    weighted = signal.sosfilt(K_SOS, np.pad(x, (0, max(0, BLOCK-len(x)))))
    power = np.r_[0., np.cumsum(weighted**2)]
    energy = (power[BLOCK:] - power[:-BLOCK]) / BLOCK

    def loudness(e):
        return float(-.691 + 10*np.log10(max(1e-30, e)))

    values = {"lufs400": loudness(energy[0]), "max400": loudness(energy.max())}
    if len(x) >= BLOCK:
        blocks = energy[::BLOCK//4]
        gated = blocks[blocks >= 10**((-70+.691)/10)]
        if not gated.size:
            raise ValueError("Integrated LUFS 无有效观测")
        values["integrated"] = loudness(gated[gated >= .1*gated.mean()].mean())
    return values


def peak(x):
    return float(20*np.log10(np.max(abs(signal.resample_poly(x, 4, 1, window=("kaiser", 8.6))))))


def measure(raw):
    if raw[:4] != b"OggS":
        raise ValueError(f"预期 OggS 文件头，实测 {raw[:4]!r}")
    with sf.SoundFile(io.BytesIO(raw)) as f:
        if (f.format, f.subtype, f.samplerate, f.channels) != ("OGG", "VORBIS", SR, 1):
            raise ValueError(f"预期 OGG/VORBIS {SR} Hz Mono，实测 {f.format}/{f.subtype} {f.samplerate} Hz {f.channels} ch")
        x = f.read(dtype="float64")
        if len(x) != f.frames or not len(x) or not np.isfinite(x).all():
            raise ValueError(f"解码不完整或非有限值，解码 {len(x)}/{f.frames} 帧")
    threshold = np.max(abs(x)) * 10**(-50/20)
    rms2 = ndimage.uniform_filter1d(x*x, round(.001*SR), mode="constant")
    active = np.flatnonzero((abs(x) > threshold) & (rms2 > threshold**2))
    if not active.size:
        raise ValueError("预期有效非静音样本，实测 0")
    start, end = int(active[0]), int(active[-1])+1
    region = x[start:end]
    spectrum = abs(np.fft.rfft(region * np.hanning(len(region))))
    if not spectrum.sum():
        raise ValueError("频谱无有效能量")
    # Do not let separated single impulses count the silent interval as material.
    occupied = int(np.count_nonzero(rms2[start:end] > threshold**2))
    m = dict(sampleRate=SR, channels=1, frames=len(x), bytes=len(raw), durationMs=1000*len(x)/SR,
             occupiedMs=1000*occupied/SR,
             effectiveMs=1000*(end-start)/SR, leadMs=start*1000/SR, tailMs=(len(x)-end)*1000/SR,
             first=float(x[0]), last=float(x[-1]), truePeakDbtp=peak(x), dcOffset=float(x.mean()),
             clippedSamples=int(np.count_nonzero(abs(x) >= 1)), pcmSha256=build.sha(x.astype("<f4").tobytes()),
             centroidHz=float(np.sum(spectrum*np.fft.rfftfreq(len(region), 1/SR))/spectrum.sum()),
             earlyPct=float(100*np.sum(x[:round(.08*SR)]**2)/np.sum(x*x)), **levels(x))
    return m, region


def quality(record, m):
    low, high, pmin, pmax = build.LIMITS[record["loudnessClass"]]
    shortest, longest = build.PRESETS[record["preset"]][2]
    checks = [
        ("bytes", 1000 < m["bytes"] < 266240, "(1000,266240)"),
        ("effectiveMs", shortest <= m["effectiveMs"] <= longest, f"[{shortest},{longest}]"),
        ("occupiedMs", m["occupiedMs"] >= shortest, f">={shortest}"),
        ("truePeakDbtp", pmin <= m["truePeakDbtp"] <= pmax and m["truePeakDbtp"] <= -1.5, f"[{pmin},{pmax}]"),
        ("lufs400", low <= m["lufs400"] <= high, f"[{low},{high}]"),
        ("dcOffset", abs(m["dcOffset"]) < .005, "abs <0.005"),
        ("clippedSamples", m["clippedSamples"] == 0, "0"),
        ("leadMs", m["leadMs"] <= 4, "<=4"),
        ("tailMs", m["tailMs"] <= 20, "<=20"),
        ("first", abs(m["first"]) <= .005, "abs <=0.005"),
        ("last", abs(m["last"]) <= .005, "abs <=0.005"),
    ]
    return [f"{key} 预期 {expected} 实测 {m[key]:.7g}" for key, ok, expected in checks if not ok]


def correlation(a, b):
    """Peak absolute cross-correlation, normalizing just the overlapping samples at each lag."""
    a, b = a-a.mean(), b-b.mean()
    limit = round(.020 * SR)
    lag = np.arange(-limit, limit+1)
    i, j = np.maximum(lag, 0), np.maximum(-lag, 0)
    n = np.minimum(len(a)-i, len(b)-j)
    valid = n >= .7*min(len(a), len(b))
    i, j, n = i[valid], j[valid], n[valid]
    xy = signal.correlate(a, b, "full", method="fft")[lag[valid]+len(b)-1]
    aa, bb = np.r_[0., np.cumsum(a*a)], np.r_[0., np.cumsum(b*b)]
    denom = np.sqrt((aa[i+n]-aa[i]) * (bb[j+n]-bb[j]))
    if not len(denom) or np.any(denom <= 0):
        raise ValueError("有效重叠区没有可比较的能量")
    return float(np.max(abs(xy)/denom))


def differences(a, b):
    def percent(k):
        return 100*abs(a[k]-b[k])/max(a[k], b[k])
    return percent("centroidHz"), percent("effectiveMs"), abs(a["earlyPct"]-b["earlyPct"])


def check_manifest(path, recipes, partial):
    """Join the ordered production URLs to the same canonical takes as the ledger and disk."""
    raw = json.loads(path.read_text(encoding="utf-8-sig"))
    sfx = raw.get("sfx") if isinstance(raw, dict) else None
    if not isinstance(sfx, dict):
        raise ValueError(f"{path} 缺少 sfx 对象")
    grouped = defaultdict(list)
    for recipe in recipes:
        grouped[recipe["slotId"]].append(recipe["url"])
    if not partial and set(sfx) != set(grouped):
        raise ValueError(f"manifest 槽位预期 {len(grouped)} 实测 {len(sfx)}，差异 {sorted(set(sfx)^set(grouped))}")
    for slot, urls in grouped.items():
        entry = sfx.get(slot)
        actual = entry.get("urls") if isinstance(entry, dict) else None
        if actual != urls:
            raise ValueError(f"manifest {slot} URL 预期 {urls} 实测 {actual}")
    print(f"manifest slots={len(grouped)} urls={len(recipes)}")


def check_identity(meta, recipes, actual):
    quality_level = meta.get("quality")
    if type(quality_level) is not int or quality_level not in (3, 4, 5):
        raise ValueError(f"台账 quality 预期 3/4/5 实测 {quality_level}")
    identity = dict(recipeVersion="sfx-v1", seed=build.SEED, sampleRate=SR,
                    quality=quality_level, encoder=build.encoder_version(build.FFMPEG))
    for field, value in dict(schemaVersion=1, **identity).items():
        if type(meta.get(field)) is not type(value) or meta[field] != value:
            raise ValueError(f"台账 {field} 预期 {value} 实测 {meta.get(field)}")
    for recipe in recipes:
        url = recipe["url"]
        row = actual.get(url, {})
        for field, value in {**recipe, **identity}.items():
            if type(row.get(field)) is not type(value) or row[field] != value:
                raise ValueError(f"{url} 构建身份 {field} 缺失或与配方不符")


def verify_renders(recipes, sounds, quality_level, actual, disk):
    # Never trust a digest copied along with the measurements. Recreate each
    # take from the verified pool and canonical recipe, without publishing it.
    start = perf_counter()
    def rebuild(recipe):
        data, _ = build.render(recipe, sounds, build.FFMPEG, quality_level)
        return build.sha(data)

    mismatches = []
    with ThreadPoolExecutor(max_workers=4) as workers:
        for recipe, digest in zip(recipes, workers.map(rebuild, recipes)):
            url = recipe["url"]
            if digest != disk[url] or digest != actual[url]["sha256"]:
                mismatches.append(f"{url} 配方重建 SHA-256 {digest} 磁盘 {disk[url]} 台账 {actual[url]['sha256']}")
    print(f"STRICT rebuilt={len(recipes)-len(mismatches)}/{len(recipes)} elapsed={perf_counter()-start:.3f}s")
    if mismatches:
        raise ValueError("\n".join(mismatches))


def audit(folder, provenance, pool=build.POOL, catalog=build.CATALOG, slots=(), *,
          manifest=MANIFEST, strict=False):
    sources, sounds = build.load_sources(pool, catalog)
    expected = list(build.recipes(sources, slots))
    if not expected or (slots and set(slots) != {r["slotId"] for r in expected}):
        raise ValueError("无有效配方或未知槽位")
    check_manifest(manifest, expected, bool(slots))
    errors, measurements, regions, pairs = [], {}, {}, []
    groups = defaultdict(list)
    raw = provenance.read_text(encoding="utf-8")
    meta = json.loads(raw)
    build.check_names(json.dumps(meta, ensure_ascii=False))
    if (meta["sources"] != sources or meta["licenseNotesSha256"] != build.sha(build.NOTES.read_bytes())
            or meta["pool"] != build.POOL.relative_to(build.ROOT).as_posix()
            or meta["licenseNotes"] != build.NOTES.relative_to(build.ROOT).as_posix()
            or meta["selectionSha256"] != build.SELECTION_SHA):
        errors.append("授权与来源台账和 112 条本机/目录复算结果不一致")
    actual = {r["url"]: r for r in meta["outputs"]}
    if strict:
        check_identity(meta, expected, actual)
    urls = {r["url"] for r in expected}
    if set(actual) != urls or len(actual) != len(meta["outputs"]):
        errors.append(f"台账 URL 预期 {len(expected)} 条且唯一，实测 {len(meta['outputs'])} 条，差异 {sorted(set(actual)^urls)}")
    files = sorted(p for p in folder.rglob("*") if p.suffix.lower() == ".ogg")
    paths = {p.relative_to(folder).as_posix() for p in files}
    names = {Path(u).name for u in urls}
    if paths != names:
        errors.append(f"OGG 清单预期 {len(names)} 实测 {len(paths)}，差异 {sorted(paths^names)}")
    seen_pcm, seen_files, total, base, base_count = {}, {}, 0, 0, 0
    disk = {}
    for recipe in expected:
        url, slot = recipe["url"], recipe["slotId"]
        name = Path(url).name
        row = actual.get(url, {})
        for key, value in recipe.items():
            if row.get(key) != value:
                errors.append(f"{name} {key} 与固定配方/源哈希不符，预期 {value} 实测 {row.get(key)}")
        try:
            path = folder / name
            if path.is_symlink():
                raise ValueError("不允许输出链接")
            data = path.read_bytes()
            total += len(data)
            if recipe["slotNumber"] <= 18:
                base_count += 1
                base += len(data)
            digest = build.sha(data)
            disk[url] = digest
            if digest != row.get("sha256"):
                errors.append(f"{name} 文件 SHA-256 预期 {row.get('sha256')} 实测 {digest}")
            m, region = measure(data)
            for field, value in m.items():
                stored = row.get("measurements", {}).get(field)
                if stored != value and not (isinstance(stored, (float, int)) and isinstance(value, float)
                                            and np.isclose(stored, value, rtol=1e-9, atol=1e-10)):
                    errors.append(f"{name} {field} 台账 {stored} 实测 {value}")
            errors.extend(f"{name} {problem}" for problem in quality(recipe, m))
            for kind, seen, key in [("PCM", seen_pcm, m["pcmSha256"]), ("OGG", seen_files, digest)]:
                if key in seen:
                    errors.append(f"{name} {kind} 哈希应唯一，实测重复 {seen[key]}")
                seen[key] = name
            measurements[name], regions[name] = m, region
            groups[slot].append(name)
        except (OSError, ValueError, sf.LibsndfileError) as exc:
            errors.append(f"{slot} {name} 解码/测量失败 {exc}")
    if not slots:
        referenced = {l["sha256"] for r in actual.values() for l in r["layers"]}
        if referenced != {s["sha256"] for s in sources}:
            errors.append(f"预期实际使用全部 112 条精选来源，实测 {len(referenced)}")
        sizes = Counter(map(len, groups.values()))
        if len(groups) != 40 or sizes != {3: 16, 4: 24} or len(files) != 144:
            errors.append(f"预期 40 槽 16×3+24×4=144，实测 {len(groups)} 槽 {sizes}，{len(files)} 文件")
        if base_count != 66 or base >= 2097152 or total > 3500000:
            errors.append(f"预期基础 66 个 <2097152 B、总包 <=3500000 B，实测 {base_count} 个 {base} B / {total} B")
    spreads = {}
    for slot, group in groups.items():
        body = {r["layers"][1]["sha256"] for r in expected if r["slotId"] == slot}
        if len(body) < 3:
            errors.append(f"{slot} 预期 >=3 种主体素材，实测 {len(body)}")
        lu = [measurements[k]["lufs400"] for k in group]
        spreads[slot] = max(lu)-min(lu)
        if spreads[slot] > 1.5:
            errors.append(f"{slot} 响度差预期 <=1.5 LU 实测 {spreads[slot]:.5f}")
        for a, b in combinations(group, 2):
            corr = correlation(regions[a], regions[b])
            cen, dur, early = differences(measurements[a], measurements[b])
            pairs.append((corr, a, b, cen, dur, early))
            if corr >= .90 or not (cen >= 6 or dur >= 8 or early >= 6):
                errors.append(f"{a} / {b} 预期 |r|<.90 且质心>=6% 或时长>=8% 或起音>=6pp，"
                              f"实测 {corr:.6f}, {cen:.4f}%, {dur:.4f}%, {early:.4f}pp")
    if not slots and len(pairs) != 192:
        errors.append(f"预期 192 对，实测 {len(pairs)}")
    if errors:
        raise ValueError("\n".join(errors))
    if strict:
        verify_renders(expected, sounds, meta["quality"], actual, disk)
    print(f"{'样板' if slots else '全包'} PASS slots={len(groups)} decoded={len(measurements)}/{len(expected)} "
          f"bytes={total} base={base_count}/{base} sources=112/112 forbidden=0 "
          f"pairs={len(pairs)} maxCorr={max(pairs)[0]:.7f} duplicates=0 maxSpread={max(spreads.values()):.5f} LU")
    for metric in ("bytes", "durationMs", "effectiveMs", "occupiedMs", "lufs400", "truePeakDbtp",
                   "clippedSamples", "dcOffset", "leadMs", "tailMs", "first", "last"):
        values = [m[metric] for m in measurements.values()]
        print(f"{metric} [{min(values):.8g}, {max(values):.8g}]")
    return meta, measurements, groups, pairs, spreads


PACK_LABELS = {
    "kenney-impactsounds": "Impact", "kenney-interfacesounds": "Interface",
    "100-cc0-wood-metal-sfx": "Wood & Metal", "kenney-rpgaudio": "RPG",
}
CLASS_NAMES = {
    "ui": "轻触 UI", "pin": "高频碰钉", "hit": "普通命中", "element": "元素反馈",
    "crush": "暴击与破碎", "notice": "商人、强化", "climax": "进化与 Boss",
    "danger": "危险预警", "heart": "心跳",
}


def report(meta, measurements, groups, pairs, spreads):
    """Produce tables only after the complete on-disk audit has passed."""
    rows = {Path(r["url"]).name: r for r in meta["outputs"]}
    names = sorted(rows)
    base = [k for k in names if rows[k]["slotNumber"] <= 18]
    total = sum(m["bytes"] for m in measurements.values())
    base_size = sum(measurements[k]["bytes"] for k in base)
    smallest, largest = sorted(names, key=lambda k: measurements[k]["bytes"])[::len(names)-1]
    worst = max(pairs)
    signature = build.sha("".join(f"{rows[k]['sha256']}  {k}\n" for k in names).encode())

    def span(files, key, digits=2):
        values = [measurements[k][key] for k in files]
        return f"{min(values):.{digits}f} 至 {max(values):.{digits}f}"

    def maximum(key):
        return max(abs(m[key]) for m in measurements.values())

    def labels(files):
        return "、".join(sorted({PACK_LABELS[l["category"]] for k in files for l in rows[k]["layers"]}))

    lines = [
        "# 暗黑炼金 SFX / Foley 离线审计",
        "",
        f"**通过**。重新解码 {len(names)} 个 Ogg Vorbis 文件，覆盖 {len(groups)} 槽。"
        "基础 18 槽和既有扩展 4 槽已重做，另有 18 个新槽。24 槽各 4 个变体，16 槽各 3 个变体。",
        "",
        "## 预算与母带",
        "",
        "| 项目 | 实测 | 要求 |",
        "|---|---|---|",
        f"| 全包 | {total:,} B | ≤3,500,000 B |",
        f"| 基础 18 槽 | {len(base)} 个，{base_size:,} B | ≥36 个，<2,097,152 B |",
        f"| 单文件 | {measurements[smallest]['bytes']:,} B（{smallest}）至 {measurements[largest]['bytes']:,} B（{largest}） | >1,000 且 <266,240 B |",
        f"| 解码 | {len(names)}/{len(names)}，44,100 Hz 单声道，无空帧文件或非有限值 | 全部有效 |",
        f"| 4× 真峰 / 满幅采样 | {max(m['truePeakDbtp'] for m in measurements.values()):.5f} dBTP / 0 | ≤−1.5 dBTP / 0 |",
        f"| 最大绝对 DC | {maximum('dcOffset'):.8f} | <0.005 |",
        f"| 前导 / 尾静音最大值 | {maximum('leadMs'):.3f} / {maximum('tailMs'):.3f} ms | ≤4 / ≤20 ms |",
        f"| 首 / 末采样绝对值最大值 | {maximum('first'):.8f} / {maximum('last'):.8f} | 均 ≤0.005 |",
        f"| 有效跨度 / 有声时长 | {span(names,'effectiveMs')} / {span(names,'occupiedMs')} ms | 按 §3.2 分类检查 |",
        f"| 同槽最大响度差 | {max(spreads.values()):.5f} LU（{max(spreads, key=spreads.get)}） | ≤1.5 LU |",
        "",
        "有效跨度用相对峰值 −50 dB 和 1 ms RMS 确定首尾，再单独累计超过同一门限的有声时长，排除内部静音。"
        "真峰由解码波形经 4 倍多相 FIR 插值测得。削波按采样绝对值 ≥1 计。",
        "",
        "原空壳的有效跨度分别为 " + "、".join(
            f"{k} {measurements[k]['effectiveMs']:.2f} ms" for k in
            ["gacha_wheel_open_v2.ogg", "ui_brass_click_v1.ogg", "ui_brass_click_v2.ogg"]) + "。",
        "",
        "## 分类响度",
        "",
        "LUFS400 从第 0 帧起取 400 ms，不足补零，按 44.1 kHz 的 BS.1770 K 加权计算。"
        "长音另列最大滑窗和积分响度，积分按 400 ms 窗、100 ms 步长、−70 LUFS 绝对门及 −10 LU 相对门计算。短音不列积分值。",
        "",
        "| §3.6 分类 | 文件 | LUFS400 要求 | 实测 | 真峰要求 dBTP | 实测 dBTP |",
        "|---|---:|---|---|---|---|",
    ]
    for key, (low, high, pmin, pmax) in build.LIMITS.items():
        files = [k for k in names if rows[k]["loudnessClass"] == key]
        lines.append(f"| {CLASS_NAMES[key]} | {len(files)} | {low} 至 {high} | {span(files,'lufs400')} | "
                     f"{pmin} 至 {pmax} | {span(files,'truePeakDbtp',3)} |")
    lines += [
        "", "## 变体差异", "",
        f"共 {len(pairs)} 对同槽组合，全部通过，失败 0 对。最高绝对相关为 {worst[0]:.8f}（{worst[1]} 与 {worst[2]}），"
        f"这对的谱质心差 {worst[3]:.2f}%，有效跨度差 {worst[4]:.2f}%，前 80 ms 能量占比差 {worst[5]:.2f} 个百分点。"
        "成品文件和解码后单声道 float32 PCM 的重复 SHA-256 均为 0。",
        "",
        "对有效段去直流，在 ±20 ms 内逐采样偏移搜索，重叠不得短于较短段的 70%，按重叠区双方能量归一。"
        "每对均要求最大绝对值 <0.90。谱质心差 ≥6%、有效跨度差 ≥8%、前 80 ms 能量占比差 ≥6 个百分点至少一项成立。"
        "相对差取两值中较大者作分母，质心基于有效段 Hann 窗幅度谱。",
        "",
        f"达到三种差异条件的对数依次为 {sum(p[3]>=6 for p in pairs)}、{sum(p[4]>=8 for p in pairs)}、"
        f"{sum(p[5]>=6 for p in pairs)}，同一对可满足多项。",
        "", "## 录音来源与局限", "",
        "按 Spec §2.4 的 28 个材质组，分别取瞬态、主体和空气尾音。每个变体更换三层录音，"
        "分层调整滤波、压缩、起始时间和衰减。明亮版缩短材质余振，厚重版保留延音，松散版推迟主体。"
        "没有使用旧包音频作为原料。",
        "",
        "| CATALOG 分类 | 表内简称 | 独立源文件 | 三层引用次数 | 涉及成品数 |",
        "|---|---|---:|---:|---:|",
    ]
    for category, short in PACK_LABELS.items():
        count = sum(s["category"] == category for s in meta["sources"])
        uses = [sum(l["category"] == category for l in r["layers"]) for r in rows.values()]
        lines.append(f"| {category} | {short} | {count} | {sum(uses)} | {sum(n>0 for n in uses)} |")
    lines += [
        "",
        "成品可跨包。112 个目录项均有同 SHA-256 本机实体，432 项分层引用均可回查，禁用来源命中 0。"
        "108 条双声道录音按折叠损失选取声道，另有 4 条原生单声道。授权依据为本机 "
        "`scratch/sfx_cc0_sources/robj_meta/LICENSE-NOTES.md` 第 74、80、84 行的 CC0 说明。"
        "Kenney 分包记原作者，编号木金属包按合集授权记录，不将合集整理者当作录音人。",
        "",
        "火焰用木裂、软击及布料，毒液用软击及锅体，蒸汽用高通布料，雷电用薄锡及金属板，"
        "爆破用锤击与重拳，心跳用双段软击。这些是材质替代，不是对应自然现象的专用实录。"
        "本次只审离线文件，未做主观听评、运行时合成互补、HTTP 加载、并发或 BGM 共存验收。",
        "", "## 槽位汇总", "",
        "| 槽位 | 变体 | B | 解码 ms | 有效 ms | LUFS400 | 最高 dBTP | 最大相关 | 来源包 |",
        "|---|---:|---:|---|---|---|---:|---:|---|",
    ]
    for name, files in groups.items():
        corr = max(p[0] for p in pairs if p[1] in files)
        lines.append(f"| {name} | {len(files)} | {sum(measurements[k]['bytes'] for k in files)} | "
                     f"{span(files,'durationMs',1)} | {span(files,'effectiveMs',1)} | {span(files,'lufs400')} | "
                     f"{max(measurements[k]['truePeakDbtp'] for k in files):.4f} | {corr:.5f} | {labels(files)} |")
    lines += [
        "", "## 逐文件解码记录", "",
        "所有行均为 44,100 Hz、1 声道。完整精度、配方、采样边界和来源路径见 "
        "[来源与测量台账](../../../tools/sfx_pipeline/sfx_source_license_manifest.json)。",
        "",
        "| 文件 | 帧 | B | 总长 ms | 有效 ms | 有声 ms | LUFS400 | 最大 400 ms | LUFS-I | dBTP | 前 / 尾静音 ms |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|",
    ]
    for k, m in measurements.items():
        integrated = f"{m['integrated']:.2f}" if "integrated" in m else "—"
        lines.append(f"| {k} | {m['frames']} | {m['bytes']} | {m['durationMs']:.2f} | {m['effectiveMs']:.2f} | "
                     f"{m['occupiedMs']:.2f} | {m['lufs400']:.2f} | {m['max400']:.2f} | {integrated} | "
                     f"{m['truePeakDbtp']:.4f} | {m['leadMs']:.2f} / {m['tailMs']:.2f} |")
    lines += [
        "", "## 复算", "",
        "在仓库根目录使用同一 Python、NumPy、SciPy、libsndfile 与 FFmpeg 环境。"
        "构建仅从本机读取精选录音，先审计暂存包再更新内容有变化的文件。审计命令只读成品，指定报告路径时写报告。",
        "", "```powershell",
        "python -B tools/sfx_pipeline/build_sfx_pack.py --offline --publish",
        "python -B tools/sfx_pipeline/audit_sfx_pack.py --strict --report docs/architecture/music_processing/sfx_pack_audit_report.md",
        "```", "",
        f"生产包摘要为 `{signature}`。文件名升序排列，每行是 SHA-256 小写十六进制、两个空格、文件名及 LF，"
        "对全部 144 行的 UTF-8 字节再次求 SHA-256。构建、反例与恢复记录见 `scratch/sfx_pipeline_logs/turn_log_t11a.md`。",
    ]
    return "\n".join(lines)+"\n"


def check_provenance_acl(path):
    if os.name != "nt":
        print("ACL 跳过原因：非 Windows 平台，无 NTFS 继承权限检查")
        return
    acl = subprocess.check_output(["icacls", str(path)], errors="replace")
    # Require a read-capable inherited ACE on one of the two actual reader groups.
    reader = re.search(r"\\(?:Users|Authenticated Users):\(I\)\((?:F|M|RX|R)\)", acl, re.I)
    if not reader:
        raise ValueError(f"{path} 缺少 Users 或 Authenticated Users 的继承读取权限")
    print("ACL PASS", reader.group().lstrip("\\"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audio-dir", type=Path, default=build.PACK)
    parser.add_argument("--manifest", type=Path, default=MANIFEST, help="Production audio URL manifest")
    parser.add_argument("--provenance", type=Path, default=build.LEDGER, help="Source and recipe ledger")
    parser.add_argument("--catalog", type=Path, default=build.CATALOG)
    parser.add_argument("--pool", type=Path, default=build.POOL)
    parser.add_argument("--strict", action="store_true", help="Require build identities and reproduce every OGG in memory")
    parser.add_argument("--report", type=Path, help="Write a complete Markdown report on success")
    parser.add_argument("--slot", action="append", default=[], help="Prototype directory only")
    args = parser.parse_args()
    if args.slot and args.audio_dir.resolve() == build.PACK.resolve():
        parser.error("正式包必须全量审计")
    if args.report and args.slot:
        parser.error("样板不能签发全包报告")
    check_provenance_acl(args.provenance)
    result = audit(args.audio_dir, args.provenance, args.pool, args.catalog, args.slot,
                   manifest=args.manifest, strict=args.strict)
    if args.report:
        build.write_changed(args.report, report(*result).encode("utf8"))
        print(f"报告 {args.report}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, sf.LibsndfileError, subprocess.SubprocessError) as exc:
        sys.exit(f"AUDIT FAIL {exc}")

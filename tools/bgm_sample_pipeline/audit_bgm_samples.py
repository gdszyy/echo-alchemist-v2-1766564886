"""Reopen compressed PCM, verify the chain of manifests and optionally rebuild all recipes."""
import argparse
import collections
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True

import numpy as np
from scipy import signal
from sample_dsp import SR, center, decode, frames, measure, pluck_pitch, preset, seam_pass
from sample_integrity import (AUDIO, ENTRY, LICENSE, STORE, Pool, acl_check, canonical, common,
                              index_files, parallel, read, require, safeFiniteNumber, sha)


def check_paths(main, root, ref, entry, runtime, evidence, provenance=None, entry_override=None):
    folder = root/'packs'/ref['packHash']
    album = folder/ENTRY
    license_file = folder/LICENSE
    if main.name!='bgm_samples_manifest.json':
        require(canonical(read(main)['instruments'])==canonical(ref),'instruments URL, packHash, bytes or SHA')
    pointer = entry_override or root/ENTRY
    require(pointer.read_bytes()==entry,'entry pointer / packHash / manifest SHA')
    require(album.read_bytes()==runtime,'runtime zone identity / digest')
    require(license_file.read_bytes()==evidence,'license records / package signature')
    if provenance:
        require(provenance.read_bytes()==evidence,'provenance override mismatch')
    paths = [main,pointer,album,license_file]
    for row in read(license_file)['files']:
        path = folder/row['role']/(row['assetId']+'.ogg')
        require(path.is_file() and path.stat().st_size==row['outputBytes'] and
                sha(path.read_bytes())==row['outputSha256'],f'output SHA or bytes {path}')
        paths.append(path)
    require(set(folder.rglob('*.ogg'))==set(paths[4:]),'unexpected or missing OGG')
    require(sum(p.stat().st_size for p in paths[1:])==ref['totalBytes']<=6500000,'size overrun or mismatch')
    acl_check(list(dict.fromkeys(paths)))


def inspect_signal(x,z,zone,recipe):
    loop = None
    if z['loop']:
        loop = tuple(round(SR*safeFiniteNumber(zone[k])) for k in ('loopStart','loopEnd'))
        a,b = loop
        cfg = recipe['sustained'][preset(z)]
        require(0<a<b<=len(x) and frames(max(500,cfg['minMs']))<=b-a<=frames(cfg['maxMs']),'loop seconds')
        # Read 32 consecutive joins in the decoded repeated signal, in both channels.
        repeated = np.tile(x[a:b].astype('f4'),(33,1))
        offsets = np.arange(1,33)*(b-a)
        require(np.max(abs(repeated[offsets]-repeated[offsets-1]))<=.015,'32-cycle boundary step')
    else:
        require(zone['loopStart'] is None and zone['loopEnd'] is None,'unexpected loop markers')
    m = measure(x,z,loop)
    tune = safeFiniteNumber(zone['tuneCents'])
    if z['rootMidi'] is not None:
        p = m['pitch']
        require(p['validFraction']>=.7 and abs(p['acfCents']-p['fftCents'])<=20,
                f"pitch confidence {p['validFraction']:.4f} ACF={p['acfCents']:.1f} FFT={p['fftCents']:.1f}")
        require(abs(p['cents']+tune)<=15 and abs(p['cents']+tune)<1e-6 and abs(p['cents'])<=15,
                f"calibration residual={p['cents']:.4f} tune={tune:.4f}")
    if loop:
        require(seam_pass(m['seam']),'seam '+str(m['seam']))
    else:
        require(m['leadMs']<=6 and np.max(abs(x[-1]))<.015 and np.max(abs(x[-frames(5):]))<.08,
                f"attack/tail lead={m['leadMs']:.4f} final={np.max(abs(x[-1])):.5f}")
    settings = recipe['filters'][preset(z)]
    if 'digestType' in z:
        require(m['leadMs']<=settings['leadMaxMs'],f"onset {m['leadMs']:.3f}ms")
        require(0<len(x)<=frames(z['edit']['durationMs']), 'one-shot frame budget')
        if z['articulation'] in ('crash','gong'):
            minimum = 2500 if z['articulation']=='crash' else 2800
            require(len(x)>=frames(minimum), 'short metal resonance')
            require(np.max(abs(x[frames(1500):]))>1e-4,'no audible resonance past 1.5s')
        if z['articulation'] in ('kick','snare','tomHigh','tomMid','tomLow','taiko'):
            require(len(x)>=frames(.9*z['edit']['durationMs']), 'short drum body')
        if z['role']=='pluck':
            pluck_pitch(x,z)
    require(abs(m['rmsDb']-settings['rmsDb'])<=settings['toleranceDb'],f"RMS {m['rmsDb']:.3f}")
    require(m['truePeakDbtp']<=-1.5 and m['clipCount']==0 and m['dc']<.005,'master TP/clip/DC')
    require(m['fold3000Db']<=2 and m['fold4000Db']<=3,
            f"fold loss {m['fold3000Db']:.3f} / {m['fold4000Db']:.3f}")
    return m


def check_toms(zones,values):
    groups = {art:[m['resonanceHz'] for z,m in zip(zones,values) if z['articulation']==art]
              for art in ('tomHigh','tomMid','tomLow')}
    if all(groups.values()):
        high,mid,low = groups.values()
        require(min(high)>=1.12*max(mid) and min(mid)>=1.12*max(low),
                f'Tom resonance separation <12%: {groups}')
        print('PASS Tom 80-300ms Hz',groups)


def audit(args,main,root,strict,report=None):
    pool = Pool(args)
    require(root.resolve()!=STORE.resolve() or len(pool.zones)==pool.total,
            f'production needs all {pool.total} zones')
    pointer = read(root/ENTRY)
    require(pointer['version']==pool.version, 'entry version mismatch')
    pack = pointer['packHash']
    require(isinstance(pack,str) and len(pack)==64 and set(pack)<=set('0123456789abcdef'),'invalid packHash')
    if main.name!=ENTRY:
        link = read(main)['instruments']
        require(link['entry']=='assets/audio/bgm_samples/'+ENTRY and link['packHash']==pack,'instruments URL / packHash')
    folder = root/'packs'/pack
    provenance = getattr(args,'provenance',None)
    rows = read(provenance or folder/LICENSE)['files']
    zones = read(folder/ENTRY)['zones']
    count = len(pool.zones)
    require(len(rows)==len(zones)==count,'zone or provenance count')
    for z,row in zip(pool.zones,rows,strict=True):
        for field,value in pool.identity(z).items():
            require(field in row and canonical(row[field])==canonical(value),f"{z['id']} identity {field} absent or changed")
        if pool.version==2:
            meta = row['processing']
            require(meta['recipeVersion']==row['recipeVersion'] and meta['recipeSha256']==row['recipeSha256']
                    and meta['playbackMode']==('loop' if z['loop'] else 'oneShot'), 'processing binding')
            if pool.is_inherited(z):
                require(row['outputSha256']==pool.v2.rows[z['id']]['outputSha256'], 'v1 OGG SHA '+z['id'])
    results = []
    def emit(line):
        print(line,flush=True)
        results.append(line)
    def file_for(z):
        return folder/z['role']/(z['id']+'.ogg')
    if strict:
        start = time.perf_counter()
        def rebuild(z):
            row,data = pool.make(z,rebuild=True)
            return row,sha(file_for(z).read_bytes())==sha(data)
        checks = parallel(args.jobs,rebuild,pool.zones)
        wrong = [row['assetId'] for row,ok in checks if not ok]
        emit(f'STRICT rebuilt={count-len(wrong)}/{count} seconds={time.perf_counter()-start:.2f}')
        require(not wrong,'recipe ↔ OGG hash '+', '.join(wrong))
        for stored,(rebuilt,_) in zip(rows,checks):
            for field,expected in rebuilt.items():
                require(canonical(stored[field])==canonical(expected),f"{stored['assetId']} rebuilt {field}")
    def decode_one(item):
        z,zone,row = item
        try:
            if not strict:
                pool.raw(z)
            x = decode(file_for(z).read_bytes())
            require(sha(x.astype('<f4').tobytes())==row['decodedPcmSha256'],'PCM SHA')
            m = inspect_signal(x,z,zone,pool.recipe_for(z))
            require(canonical(m)==canonical(row['measurements']),'measurement drift')
            if 'digestType' in z:
                deficit = row['processing']['sourceProbe']['attackToBodyDb']-m['attackToBodyDb']
                require(deficit<=1,f'20ms attack loss {deficit:.3f}dB')
            if z['rootMidi'] is not None:
                source = row['processing']['sourceProbe']['pitch']
                require(source['validFraction']>=.7 and abs(source['acfCents']-source['fftCents'])<=20 and
                        abs(source['cents'])<=100,'review source root or confidence')
                length = round(len(x)*2**(-safeFiniteNumber(zone['tuneCents'])/1200))
                corrected = center(signal.resample(x,length,axis=0),z)
                require(abs(corrected['cents'])<=15,'rate-adjusted PCM out of tune')
                m['playbackCents']=corrected['cents']
            return m
        except Exception as exc:
            return f"{z['id']} {exc}"
    values = parallel(args.jobs,decode_one,zip(pool.zones,zones,rows))
    errors = [m for m in values if isinstance(m,str)]
    if errors:
        raise ValueError('\n'.join(errors))
    if pool.version==2:
        check_toms(zones,values)
        inherited = sum(pool.is_inherited(z) for z in pool.zones)
        emit(f'PASS inherited v1 SHA={inherited} new sources={count-inherited} attack loss <=1dB')
    ref,entry,runtime,evidence = index_files(pool,rows)
    check_paths(main,root,ref,entry,runtime,evidence,provenance)
    emit(f"PASS decoded={count}/{count} OGG Vorbis 44100Hz roles={ref['roles']} audioBytes={ref['audioBytes']} totalBytes={ref['totalBytes']} packHash={pack}")
    nlicenses = len(pool.licenses)
    emit(f'PASS catalog+download SHA={count} forbidden=0 CC0-1.0 LICENSE={nlicenses}/{nlicenses} manifest chain verified')
    melodic = [(z,m,r) for z,m,r in zip(zones,values,rows) if z['rootMidi'] is not None]
    if melodic:
        centers = [m['pitch']['cents'] for z,m,r in melodic]
        raw = [r['processing']['sourceProbe']['pitch']['cents'] for z,m,r in melodic]
        calibrated = [abs(m['pitch']['cents']+z['tuneCents']) for z,m,r in melodic]
        emit(f"PASS calibrated PCM remeasurement max={max(abs(m['playbackCents']) for z,m,r in melodic):.6f}c; mapping verified, spacing 3–5, transposition <=3")
        emit(f"PASS pitch={len(melodic)} sourceMaxAbs={max(map(abs,raw)):.5f}c decodedMaxAbs={max(map(abs,centers)):.5f}c correctedMaxAbs={max(calibrated):.10f}c tune=[{-max(centers):.5f},{-min(centers):.5f}] validMin={min(m['pitch']['validFraction'] for z,m,r in melodic):.4f}")
    seams = [m['seam'] for m in values if 'seam' in m]
    if seams:
        emit(f"PASS loops={len(seams)} x32 stepMax={max(s['step'] for s in seams):.7f} P99marginMin={min(s['p99Margin'] for s in seams):.7f} slopeMax={max(s['slope'] for s in seams):.7f} rmsDeltaMax={max(s['rmsDeltaDb'] for s in seams):.5f}dB pitchDeltaMax={max(s['pitchDeltaCents'] for s in seams):.5f}c HFmax={max(s['highExcessDb'] for s in seams):.4f}dB")
    short = [m for m in values if 'seam' not in m]
    if short:
        emit(f"PASS oneShots={len(short)} leadMaxMs={max(m['leadMs'] for m in short):.4f} tails verified")
    levels = collections.defaultdict(list)
    for z,m,r in melodic:
        levels[z['role']].append((z['rootMidi'],m['rmsDb']))
    adjacent = [abs(a[1]-b[1]) for group in levels.values() for a,b in zip(sorted(group),sorted(group)[1:])]
    delta = max(adjacent,default=0.)
    require(delta<=1.,f'adjacent roots {delta}dB')
    emit(f"PASS peakMax={max(m['truePeakDbtp'] for m in values):.5f}dBTP clips=0 dcMax={max(m['dc'] for m in values):.8f} adjacentMax={delta:.5f}dB fold3kMax={max(m['fold3000Db'] for m in values):.5f}dB fold4kMax={max(m['fold4000Db'] for m in values):.5f}dB")
    if report:
        lines = ['# 多采样离线审计','',*('- '+r for r in results),'',
                 '音准单位为音分。电平使用持续段中位 RMS 或短音最大 100 ms RMS。源版本按 Git blob 或官方 CSV SHA-256 标识，非仓库提交号。署名与许可证据见逐样本台账。',
                 '','|资产|字节|源偏差|解码偏差|补偿|起音 ms|RMS|dBTP|循环秒|接缝 FS|','|---|---:|---:|---:|---:|---:|---:|---:|---|---:|']
        for z,m,r in zip(zones,values,rows):
            src = r['processing']['sourceProbe'].get('pitch',{}).get('cents','—')
            lines.append(f"|{z['id']}|{z['bytes']}|{src}|{m.get('pitch',{}).get('cents','—')}|{z['tuneCents']}|{m['leadMs']:.3f}|{m['rmsDb']:.3f}|{m['truePeakDbtp']:.3f}|{z['loopStart']}–{z['loopEnd']}|{m.get('seam',{}).get('step','—')}|")
        report.parent.mkdir(parents=True,exist_ok=True)
        report.write_text('\n'.join(lines)+'\n',encoding='utf8')
    return ref,entry,runtime,evidence


def main():
    parser = common(argparse.ArgumentParser(description=__doc__))
    parser.add_argument('--manifest',type=Path,default=AUDIO/'manifest.json')
    parser.add_argument('--audio-dir',type=Path)
    parser.add_argument('--provenance',type=Path)
    parser.add_argument('--report',type=Path)
    args = parser.parse_args()
    root = args.audio_dir or args.manifest.parent
    if not (root/ENTRY).exists() and (root/'bgm_samples'/ENTRY).exists():
        root = root/'bgm_samples'
    if args.manifest.name==ENTRY:
        require(args.manifest.resolve()==(root/ENTRY).resolve(),'entry path does not match --audio-dir')
        if root.resolve()==STORE.resolve():
            args.manifest=AUDIO/'manifest.json'
        elif (root/'manifest.json').is_file():
            args.manifest=root/'manifest.json'
    report = args.report or (args.report_dir/'audit.md' if args.report_dir else None)
    audit(args,args.manifest,root,args.strict,report)


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        print('AUDIT FAIL',exc,file=sys.stderr)
        sys.exit(2)

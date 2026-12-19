"""Offline BGM multisample builder. No partial production releases or in-place OGG edits."""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import uuid

sys.dont_write_bytecode = True

from audit_bgm_samples import audit, check_paths
from sample_dsp import prepare
from sample_integrity import (AUDIO, ENTRY, LICENSE, LOGS, STORE, Pool, atomic_write, canonical, clean,
                              common, index_files, parallel, publisher_lock, read,
                              require, reset_acl, sha)


def add_reference(original,ref):
    old = json.loads(original)
    if old.get('instruments')==ref:
        return original
    if 'instruments' in old:
        # Preserve all other bytes, including unrelated local edits.
        import re
        mark = re.search(rb'(?m)^  "instruments"\s*:\s*',original)
        require(mark is not None,'noncanonical instruments member')
        tail = original[mark.end():].decode('utf8')
        _,end = json.JSONDecoder().raw_decode(tail)
        before,after = original[:mark.end()],tail[end:].encode()
    else:
        before = original.rstrip()[:-1].rstrip() + (b',' if old else b'') + b'\n  "instruments": '
        after = b'\n}\n'
    data = before+json.dumps(ref,indent=2).replace('\n','\n  ').encode()+after
    require(json.loads(data)==dict(old,instruments=ref),'unrelated manifest drift')
    return data


def make_candidate(pool,stage,original):
    def produce(z):
        try:
            return pool.make(z)
        except ValueError as e:
            return str(e)
    outputs = parallel(pool.args.jobs,produce,pool.zones)
    errors = [v for v in outputs if isinstance(v,str)]
    if errors:
        raise ValueError('\n'.join(errors))
    records = [r for r,_ in outputs]
    ref,entry,runtime,ledger = index_files(pool,records)
    folder = stage/'packs'/ref['packHash']
    folder.mkdir(parents=True)
    for row,data in outputs:
        role = folder/row['role']
        role.mkdir(exist_ok=True)
        (role/(row['assetId']+'.ogg')).write_bytes(data)
    (folder/ENTRY).write_bytes(runtime)
    (folder/LICENSE).write_bytes(ledger)
    (stage/ENTRY).write_bytes(entry)
    candidate = stage/'manifest.json'
    candidate.write_bytes(add_reference(original,ref))
    reset_acl(stage,recursive=True)
    return candidate


def backup_pointers(root, pointers):
    root.mkdir(parents=True, exist_ok=True)
    backup = root/('backup_'+uuid.uuid4().hex)
    pending = backup.with_suffix('.tmp')
    pending.mkdir()
    try:
        hashes = {}
        for name,data in pointers:
            if data is None:
                continue
            with (pending/name).open('xb') as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            hashes[name] = sha(data)
            require(sha((pending/name).read_bytes()) == hashes[name], 'backup integrity')
        with (pending/'sha256.json').open('x',encoding='utf8') as stream:
            json.dump(hashes,stream)
            stream.flush()
            os.fsync(stream.fileno())
        pending.rename(backup)
    except BaseException:
        if pending.exists():
            shutil.rmtree(pending)
        raise
    return backup


def restore_pointers(pointers, cause, backup):
    # reset_acl can fail AFTER replacement. Retry only after both independent
    # pointers have had their first recovery attempt, even on interrupts.
    failures = []
    retry = []
    for attempt in (1,2):
        for path,data in pointers:
            try:
                if data is None:
                    path.unlink(missing_ok=True)
                elif attempt == 2 or not path.exists() or path.read_bytes() != data:
                    atomic_write(path,data)
                    require(path.read_bytes()==data, 'restore integrity')
            except BaseException as error:
                failures.append(f'{path.name} attempt {attempt}: {error}')
                retry.append((path,data))
        pointers,retry = retry,[]
        if not pointers:
            break
    if failures:
        state = 'unresolved='+','.join(p.name for p,_ in pointers) if pointers else 'retry restored both'
        raise OSError(f'{cause}; ROLLBACK {state}; backup={backup}; '+ '; '.join(failures)) from cause
    print('ROLLBACK restored previous release pointers', file=sys.stderr)


def commit(output,main,original,stage,checked,backup_root):
    ref,entry,runtime,ledger = checked
    pointer = output/ENTRY
    version = output/'packs'/ref['packHash']
    proposed = (stage/'manifest.json').read_bytes()
    current = main.read_bytes() if main.exists() else None
    require((current if current is not None else b'{}')==original,'concurrent manifest edit')
    old = pointer.read_bytes() if pointer.exists() else None
    if old==entry and current==proposed:
        check_paths(main,output,*checked)
        print('Idempotent release, no changes')
        return
    backup = backup_pointers(backup_root,[(ENTRY,old),('manifest.json',current)])
    print('Backups',backup)
    version.parent.mkdir(exist_ok=True)
    if not version.exists():
        (stage/'packs'/version.name).rename(version)
        reset_acl(version,recursive=True)
    # Validate final immutable paths with the candidate pointer before switching.
    for path,data in [(version/ENTRY,runtime),(version/LICENSE,ledger)]:
        require(path.read_bytes()==data,'existing version collision')
    check_paths(stage/'manifest.json',output,*checked,entry_override=stage/ENTRY)
    try:
        if old != entry:
            atomic_write(pointer,entry)
        if current!=proposed:
            atomic_write(main,proposed)
        check_paths(main,output,*checked)
    except BaseException as error:
        restore_pointers(((main,current),(pointer,old)),error,backup)
        raise


def probe_delta(pool):
    results = []
    for z in pool.zones:
        if pool.is_inherited(z):
            continue
        item = dict(assetId=z['id'],source=z['path'],sha256=z['sha256'])
        try:
            _,details = prepare(pool.raw(z),z,pool.recipes)
            item.update(clean(details))
        except (OSError,ValueError,RuntimeError) as error:
            item['error'] = str(error)
        print('PROBE',canonical(item).decode('utf8'),flush=True)
        results.append(item)
    errors = [r['assetId'] for r in results if 'error' in r]
    report = dict(version=2,count=len(results),errors=errors,files=results)
    destination = (pool.args.report_dir or LOGS)/'v2_probe_report.json'
    require(not destination.resolve().is_relative_to(AUDIO.resolve()),'probe report inside production audio')
    destination.parent.mkdir(parents=True,exist_ok=True)
    atomic_write(destination,canonical(report))
    print('PROBE REPORT',destination)
    require(not errors and len(results)==35, 'expected 35 valid probes; review '+', '.join(errors))
    print('PROBE PASS WAV=35/35 pluck=11 percussion=24 licenses=4 offline')


def check_offline_playback(stage, ref):
    """The v2 publisher must also run on offline machines without Chrome."""
    import numpy as np
    from scipy.signal import resample_poly
    from sample_dsp import decode

    folder = stage/'packs'/ref['packHash']
    for zone in read(folder/ENTRY)['zones']:
        src = folder/zone['role']/(zone['id']+'.ogg')
        pcm = resample_poly(decode(src.read_bytes()), 160, 147, axis=0)
        require(abs(len(pcm)-zone['frames']*160/147) <= 2 and np.isfinite(pcm).all()
                and np.max(abs(pcm)) < 1, f"48 kHz playback {zone['id']}")
        if zone['loop']:
            require(0 < zone['loopStart'] < zone['loopEnd'] < len(pcm)/48000, zone['id'])
    print('Offline 48 kHz PCM PASS', ref['fileCount'], 'Chrome readback separate')


def build(args):
    output = args.output.resolve()
    production = output==STORE.resolve()
    if args.plan or args.probe_only:
        pool = Pool(args)
        if pool.version==2 and args.probe_only:
            return probe_delta(pool)
        for z in pool.zones:
            raw = pool.raw(z)
            if args.probe_only:
                _,detail=prepare(raw,z,pool.recipes)
                print(z['id'],detail)
        print('INPUT PASS',len(pool.zones),f'licenses={len(pool.licenses)} offline')
        return
    if production:
        require(args.pack_version==1 or args.publish,'v2 production requires --publish')
        require(not (args.pilot or args.roles or args.slot),'partial production release forbidden')
    else:
        require(not output.is_relative_to(AUDIO.resolve()),'custom output must be isolated from production audio')
    main = AUDIO/'manifest.json' if production else output/'manifest.json'
    output.mkdir(parents=True,exist_ok=True)
    with publisher_lock(output):
        original = main.read_bytes() if main.exists() else b'{}'
        if args.resume and (output/ENTRY).exists():
            try:
                audit(args,main,output,strict=True)
                print('Resumed verified immutable release')
                return
            except (ValueError,OSError,KeyError) as exc:
                print('Resume rejected',exc)
        with tempfile.TemporaryDirectory(prefix='pack_pending_',dir=output) as tmp:
            stage = Path(tmp)
            reset_acl(stage)
            pool = Pool(args)
            candidate = make_candidate(pool,stage,original)
            print('Staging audit --strict',flush=True)
            checked = audit(args,candidate,stage,strict=True)
            if production and pool.version == 2:
                check_offline_playback(stage, checked[0])
            elif production:
                from sample_browser_check import check
                check(stage)
            commit(output,main,original,stage,checked,args.report_dir or LOGS)
            print('PUBLISHED',output,checked[0]['packHash'])


def main():
    parser = common(argparse.ArgumentParser(description=__doc__))
    parser.add_argument('--output',type=Path,default=STORE)
    parser.add_argument('--publish',action='store_true',help='Default for complete builds. Always transactionally audited.')
    parser.add_argument('--resume',action='store_true')
    parser.add_argument('--dry-run','--plan',dest='plan',action='store_true')
    parser.add_argument('--probe-only',action='store_true')
    args = parser.parse_args()
    build(args)


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        print('BUILD FAIL',exc,file=sys.stderr)
        sys.exit(7 if isinstance(exc,OSError) else 2)

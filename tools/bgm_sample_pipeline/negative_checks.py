"""Mutation probes on unique offline copies; never publish to the production pack."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from unittest.mock import patch

sys.dont_write_bytecode = True

import build_bgm_samples as builder
import sample_integrity
from sample_integrity import AUDIO, ENTRY, HERE, LICENSE, LOGS, STORE, canonical, read, require, reset_acl, sha


def snapshot(root):
    return {p.relative_to(root):sha(p.read_bytes()) for p in root.rglob('*') if p.is_file()}


def rollback(copy):
    old = snapshot(copy)
    current = builder.atomic_write
    calls = 0
    def inject(target,data):
        nonlocal calls
        calls += 1
        print(f'pointer write {calls}: {target.name}',flush=True)
        if calls==2:
            require(target.name=='manifest.json','injection must follow first switch')
            require(sha((copy/ENTRY).read_bytes())!=old[Path(ENTRY)],'first pointer did not switch')
            raise OSError('injected publish write #2')
        current(target,data)
    with patch.object(sys,'argv',['build_bgm_samples.py','--strict','--offline','--jobs','4',
                                 '--output',str(copy),'--report-dir',str(copy.parent)]), \
         patch.object(builder,'atomic_write',inject):
        try:
            builder.main()
        except OSError as exc:
            require(str(exc)=='injected publish write #2' and calls==3,'unexpected rollback error')
            after = snapshot(copy)
            require(all(after[p]==digest for p,digest in old.items()),'old bytes changed')
            require(not list(copy.rglob('*_pending_*')) and not (copy/'.publisher.lock').exists(),'residual staging or lock')
            print(f'BUILD FAIL {exc}; prior files unchanged={len(old)}/{len(old)} pointers=2/2 pending=0')
            return 7
    raise AssertionError('injection was not reached')


def publication_fault(case,copy):
    """Run the real commit and ACL paths using an already audited candidate."""
    main = copy/'manifest.json'
    pointer = copy/ENTRY
    old = snapshot(copy)
    calls = []
    path_open = Path.open

    def inject_open(path,mode='r',*args,**kwargs):
        if (case=='backup' and path.parent.suffix=='.tmp' and path.name==main.name and mode=='xb'):
            require((path.parent/ENTRY).exists(), 'backup interruption too early')
            raise OSError('injected backup write #2')
        return path_open(path,mode,*args,**kwargs)

    def inject_acl(path,recursive=False):
        if path in (main,pointer):
            calls.append(path.name)
            if path==main and calls.count(main.name)==1:
                require(sha(main.read_bytes())!=old[Path(main.name)], 'main not yet replaced')
                raise OSError('injected post-replace reset_acl')
            if case=='restore_main' and path==main and calls.count(main.name)==2:
                require(sha(main.read_bytes())==old[Path(main.name)], 'main restore not reached')
                raise OSError('injected secondary restore ACL failure')
        reset_acl(path,recursive)

    with tempfile.TemporaryDirectory(prefix='pack_pending_',dir=copy) as temp:
        stage = Path(temp)
        shutil.copytree(STORE,stage,dirs_exist_ok=True)
        shutil.copyfile(AUDIO/'manifest.json',stage/main.name)
        reset_acl(stage,recursive=True)
        ref = read(stage/main.name)['instruments']
        folder = stage/'packs'/ref['packHash']
        checked = (ref,(stage/ENTRY).read_bytes(),(folder/ENTRY).read_bytes(),(folder/LICENSE).read_bytes())
        require(ref['packHash']!=read(pointer)['packHash'],'need a different previous pack')
        with patch.object(sample_integrity,'reset_acl',inject_acl), patch.object(Path,'open',inject_open):
            try:
                builder.commit(copy,main,main.read_bytes(),stage,checked,copy.parent)
            except OSError as error:
                reason = str(error)
            else:
                raise AssertionError('fault was not reached')
    expected = {'post_acl':'injected post-replace reset_acl','restore_main':'injected secondary restore ACL failure',
                'backup':'injected backup write #2'}
    require(expected[case] in reason,'unexpected error: '+reason)
    if case=='backup':
        require(not calls and not list(copy.parent.glob('backup_*')), 'partial backup left behind')
    else:
        order = [ENTRY,main.name,main.name,ENTRY]
        if case=='restore_main':
            order.append(main.name)
            require('retry restored both' in reason, 'recovery errors not aggregated')
        require(calls==order, f'pointer restore blocked: {calls}')
    after = snapshot(copy)
    require(all(after[p]==digest for p,digest in old.items()),'prior release changed')
    require(not list(copy.rglob('*_pending_*')) and not list(copy.parent.glob('backup_*.tmp')), 'pending residue')
    print(f'BUILD FAIL {reason}; writes={calls}; unchanged={len(old)}/{len(old)} pointers=2/2 pending=0 partialBackups=0')
    return 7


def mutate(case,copy):
    main = copy/'manifest.json'
    folder = copy/'packs'/read(copy/ENTRY)['packHash']
    ledger = folder/LICENSE
    document = read(ledger)
    files = document['files']
    saved = {}
    def replace(p,data):
        saved[p]=p.read_bytes()
        p.write_bytes(data)
    try:
        if case=='swap':
            a,b = [r for r in files if r['role']=='cello' and r['articulation']=='sustain'][:2]
            p,q = [folder/r['role']/(r['assetId']+'.ogg') for r in (a,b)]
            left,right = p.read_bytes(),q.read_bytes()
            replace(p,right)
            replace(q,left)
            for key in ('outputSha256','measurements','decodedPcmSha256','outputBytes'):
                a[key],b[key]=b[key],a[key]
            replace(ledger,canonical(document))
        elif case=='identity':
            del files[0]['recipeSha256']
            replace(ledger,canonical(document))
        else:
            data = read(main)
            data['instruments']['packHash']='0'*64
            data['instruments']['entry']='assets/audio/bgm_samples/missing.json'
            replace(main,canonical(data))
        args = [sys.executable,'-B','-X','utf8',str(HERE/'audit_bgm_samples.py'),'--strict',
                '--jobs','4','--manifest',str(main),'--audio-dir',str(copy)]
        result = subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        output = result.stdout.decode('utf8',errors='replace')
        print(output,flush=True)
        expected = {'swap':'recipe ↔ OGG hash','identity':'identity recipeSha256','link':'instruments URL / packHash'}
        require(result.returncode!=0 and expected[case] in output,'negative gate missed or wrong cause')
        return result.returncode
    finally:
        for path,data in saved.items():
            path.write_bytes(data)
        require(all(p.read_bytes()==d for p,d in saved.items()),'restore failed')
        print('Mutation restored',flush=True)


def main():
    parser = argparse.ArgumentParser()
    faults = ['rollback','post_acl','restore_main','backup']
    parser.add_argument('case',choices=['swap','identity','link',*faults])
    parser.add_argument('--previous',type=Path)
    args = parser.parse_args()
    work = Path(tempfile.mkdtemp(prefix='negative_'+args.case+'_',dir=LOGS))
    reset_acl(work)
    before = snapshot(STORE)
    reference = (AUDIO/'manifest.json').read_bytes()
    copy = work/'bgm_samples'
    print('Isolated copy',work,flush=True)
    if args.case in faults:
        require(args.previous and (args.previous/'manifest.json').is_file(),'provide --previous candidate')
        shutil.copytree(args.previous,copy)
        code = rollback(copy) if args.case=='rollback' else publication_fault(args.case,copy)
    else:
        shutil.copytree(STORE,copy)
        (copy/'manifest.json').write_bytes(reference)
        code = mutate(args.case,copy)
    require(snapshot(STORE)==before and (AUDIO/'manifest.json').read_bytes()==reference,'production changed')
    print('Production unchanged',flush=True)
    return code


if __name__=='__main__':
    sys.exit(main())

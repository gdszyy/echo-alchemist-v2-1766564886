"""Fetch only the approved v2 delta. --plan never opens a network connection."""
import argparse
import json
import sys
import time
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener

sys.dont_write_bytecode = True

from sample_integrity import (INPUTS, ROBJ_REPO, STARGATE, V2Inputs, atomic_write,
                              blob_sha, canonical, check_stargate, digest, evidence_record,
                              pool_path, read, require, verify_wav)

REPOS = {'vcsl': ('sgossner/VCSL', 'master'), 'vsco2': ('sgossner/VSCO-2-CE', 'master'),
         'robj': (ROBJ_REPO, 'HEAD')}
TREE = f'https://api.github.com/repos/{ROBJ_REPO}/git/trees/HEAD?recursive=1'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise HTTPError(req.full_url, code, 'unexpected redirect', headers, fp)


def raw_url(key, path):
    repo, branch = REPOS[key]
    return f'https://raw.githubusercontent.com/{repo}/{branch}/{quote(path, safe="/")}'


def download(url, limit):
    # Default ProxyHandler honors HTTP_PROXY/HTTPS_PROXY. No arbitrary URL or redirect targets.
    require(url==TREE or any(url.startswith(raw_url(k,'')) for k in REPOS), 'URL outside source list')
    opener = build_opener(NoRedirect())
    request = Request(url, headers={'User-Agent':'Echo-Alchemist-BGM-sources/2'})
    for attempt in range(4):
        try:
            with opener.open(request, timeout=60) as response:
                data = response.read(limit+1)
                require(0<len(data)<=limit, 'unexpected download size '+url)
                if response.headers.get('Content-Length') is not None:
                    if int(response.headers['Content-Length'])!=len(data):
                        raise OSError('incomplete HTTP response')
                return data
        except (OSError, HTTPException) as exc:
            if attempt==3 or isinstance(exc,HTTPError) and exc.code not in (408,429,500,502,503,504):
                raise
            print(f'RETRY {attempt+1} {url}: {exc}', file=sys.stderr)
            time.sleep(2**attempt)


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    atomic_write(path,data)
    require(path.read_bytes()==data, 'persistence failure '+str(path))


def evidence(inputs, plan):
    for key, lic in inputs.licenses.items():
        if key!='robj':
            print('EVIDENCE present',inputs.pool/key/lic['file'],lic['bytes'],
                  f"https://raw.githubusercontent.com/{lic['repo']}/{lic['branch']}/{lic['file']}")
    notes = 'LICENSE-NOTES.md'
    note_path = pool_path(inputs.pool,'robj',notes)
    print('EVIDENCE', 'present' if note_path.exists() else 'missing', note_path,
          len(inputs.notes), raw_url('robj',notes))
    if note_path.exists():
        require(note_path.read_bytes()==inputs.notes, 'LICENSE-NOTES.md mismatch')
    elif not plan:
        # Already pinned and verified against the local official catalog snapshot.
        save(note_path,inputs.notes)
    result = {notes:inputs.notes}
    directory = pool_path(inputs.pool,'robj',STARGATE)
    if inputs.record.is_file():
        receipt = read(inputs.record)
        require(receipt['registrySha256']==digest(inputs.manifest), 'stale receipt for another registry')
        entries = [r for r in receipt['evidence'] if r['path']!=notes]
    elif plan:
        print('EVIDENCE', 'unverified' if directory.exists() else 'missing', directory,
              'LICENSE + contributor notices; bytes pending official tree', TREE)
        return
    else:
        # Discover real contributor filenames. Do not guess a README name or accept an unrelated CC0 pack.
        tree = json.loads(download(TREE,16*1024*1024))
        require(not tree['truncated'], 'incomplete official Git tree')
        entries = [dict(path=r['path'],bytes=r['size'],blob=r['sha']) for r in tree['tree']
                   if r['type']=='blob' and r['path'].startswith(STARGATE+'/')]
    for item in entries:
        name = item['path']
        require(name.startswith(STARGATE+'/') and 0<item['bytes']<=2**21, 'invalid evidence '+name)
        path = pool_path(inputs.pool,'robj',name)
        url = raw_url('robj',name)
        print('EVIDENCE', 'present' if path.exists() else 'missing', path,item['bytes'],url)
        if not path.exists() and plan:
            continue
        data = path.read_bytes() if path.exists() else download(url,item['bytes'])
        if 'blob' in item:
            require(blob_sha(data)==item['blob'] and len(data)==item['bytes'], 'evidence Git blob '+name)
        else:
            require(evidence_record(name,data)==item, 'evidence digest '+name)
        if not path.exists():
            save(path,data)
        result[name] = data
    if not plan or len(result)==len(entries)+1:
        check_stargate({k:v for k,v in result.items() if k!=notes})
    return [evidence_record(k,v) for k,v in sorted(result.items())]


def fetch(plan):
    inputs = V2Inputs(INPUTS, INPUTS/'pool')
    inherited_bytes = 0
    for name in inputs.inherited:
        item = inputs.files[name]
        raw = pool_path(inputs.pool,item['repoKey'],item['sourcePath']).read_bytes()
        require(verify_wav(item,raw)['sha256']==item['sha256'], 'v1 WAV drift '+name)
        inherited_bytes += len(inputs.original(name))
    proofs = evidence(inputs,plan)
    observed = []
    missing = known = estimated = 0
    for item in inputs.delta:
        key, name = item['repoKey'],item['sourcePath']
        require((item['repo'],item['branch'])==REPOS[key], 'unexpected source revision')
        path = pool_path(inputs.pool,key,name)
        url = raw_url(key,name)
        exists = path.is_file()
        if 'bytes' in item:
            known += item['bytes']
            size = item['bytes']
        else:
            # Duration is rounded in CATALOG.csv. Never equate estimated PCM payload with WAV bytes.
            pcm = round(item['sampleRate']*item['durationSec'])*item['channels']*int(item['format'][5:7])//8
            estimated += pcm
            size = path.stat().st_size if exists else f'PCM~{pcm}, WAV bytes pending'
        print('present' if exists else 'missing',item['assetId'],size,item['digestType'],url,flush=True)
        if not exists:
            missing += 1
            if plan:
                continue
        data = path.read_bytes() if exists else download(url,item.get('bytes',2**22))
        try:
            observed.append(verify_wav(item,data))
        except ValueError as exc:
            raise ValueError(f'{name}: {exc}') from exc
        if not exists:
            save(path,data)
    print(f'PLAN inherited={len(inputs.rows)}/109 oggBytes={inherited_bytes} delta={len(inputs.delta)} '
          f'present={len(inputs.delta)-missing} missing={missing} gitBytes={known} '
          f'robjEstimatedPCM={estimated} total={len(inputs.zones)} vcsl=27 vsco2=6 robj=2')
    if not plan:
        receipt = dict(version=2,registrySha256=digest(inputs.manifest),evidence=proofs,files=observed)
        require(len(observed)==35 and len({r['sha256'] for r in observed})==35, 'delta incomplete or duplicate')
        save(inputs.record,canonical(receipt))
        inputs.verify_receipt()
        print(f"VERIFIED 35/35 bytes={sum(r['bytes'] for r in observed)} CC0-1.0 4/4 {inputs.record}")


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pack-version',type=int,required=True,choices=[2])
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--plan',action='store_true')
    modes.add_argument('--missing-only',action='store_true')
    parser.add_argument('--verify',action='store_true')
    args = parser.parse_args()
    if args.missing_only != args.verify:
        parser.error('use --plan or --missing-only --verify')
    try:
        fetch(args.plan)
    except Exception as exc:
        print('FETCH FAIL',exc,file=sys.stderr)
        sys.exit(2)

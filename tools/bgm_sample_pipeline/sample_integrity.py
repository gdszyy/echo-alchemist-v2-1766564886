"""Local, content-addressed sample pack inputs, identity, ACL and release utilities."""
import argparse
import base64
import collections
import concurrent.futures
import contextlib
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import uuid

import numpy as np
import scipy
import soundfile as sf
from sample_dsp import SR, preset, render

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
AUDIO = ROOT/'assets/audio'
STORE = AUDIO/'bgm_samples'
LOGS = ROOT/'scratch/bgm_sample_audit'
INPUTS = ROOT/'scratch/bgm_cc0_sources'
ENTRY = 'bgm_samples_manifest.json'
LICENSE = 'bgm_sample_license_manifest.json'
PREFIX = 'assets/audio/bgm_samples/'
COUNTS = dict(bass=12,cello=16,strings=22,pluck=11,bell=10,brass=18,choir=19,perc=16)
LOOPS = dict(bass=6,cello=8,strings=11,brass=9,choir=19)
PILOT = ('bass_sustain_028_v1','cello_sustain_036_v1','pluck_pluck_048_v1',
         'perc_bassDrum_036_v1','choir_organ_048_v1','brass_sustain_041_v1')
RANGES = dict(bass=(28,48),cello=(36,60),strings=(48,84),pluck=(48,88),
              bell=(60,96),brass=(40,72),choir=(48,79))
FFMPEG = Path(sys.base_prefix)/'Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def safeFiniteNumber(value):
    if type(value) not in (int,float,str) or (type(value) is str and not value.strip()):
        raise ValueError('invalid numeric type')
    number = float(value)
    require(math.isfinite(number),'nonfinite number')
    return number


def read(path):
    return json.loads(path.read_text('utf-8-sig'),parse_constant=safeFiniteNumber,parse_float=safeFiniteNumber)


def clean(value):
    if isinstance(value,dict):
        return {k:clean(v) for k,v in value.items()}
    if isinstance(value,(list,tuple)):
        return [clean(v) for v in value]
    if isinstance(value,np.generic):
        return clean(value.item())
    if isinstance(value,float):
        return round(safeFiniteNumber(value),10)
    return value


def canonical(value):
    return json.dumps(clean(value),ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest(value):
    return sha(canonical(value))


def common(parser):
    parser.add_argument('--pool','--source-dir',type=Path,default=INPUTS/'pool')
    parser.add_argument('--catalog','--catalog-dir',type=Path,default=INPUTS)
    parser.add_argument('--selection',type=Path,default=HERE/'sample_selection_v1.json')
    parser.add_argument('--recipes',type=Path,default=HERE/'sample_recipes_v1.json')
    parser.add_argument('--ffmpeg',type=Path,default=FFMPEG)
    parser.add_argument('--jobs',type=int,default=2,choices=range(1,5))
    parser.add_argument('--strict',action='store_true',help='Rebuild and bind every compressed output')
    parser.add_argument('--offline',action='store_true',default=True,help='All input is local (always enabled)')
    parser.add_argument('--report-dir',type=Path)
    parser.add_argument('--pilot',action='store_true',help='Six-sample candidate, never a production release')
    parser.add_argument('--roles','--role',nargs='+')
    parser.add_argument('--slot')
    return parser


def parallel(jobs, fn, rows):
    with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as worker:
        return list(worker.map(fn,rows))


def checked_config(data):
    if isinstance(data,dict):
        return {k:checked_config(v) for k,v in data.items()}
    if isinstance(data,list):
        return [checked_config(v) for v in data]
    number = safeFiniteNumber(data)
    return int(number) if number.is_integer() else number


def check_mapping(zones):
    for role,(low,high) in RANGES.items():
        rows = [row for row in zones if row['role']==role]
        roots = sorted({row['rootMidi'] for row in rows})
        require(all(3<=b-a<=5 for a,b in zip(roots,roots[1:])),role+' root spacing')
        for key in range(low,high+1):
            candidates = [r for r in rows if r['keyLo']<=key<=r['keyHi'] and
                          abs(key-r['rootMidi'])<=r['maxTranspose']]
            require(candidates,f'{role} key {key} missing')
            if role in ('bass','cello','strings','brass'):
                require({r['loop'] for r in candidates}=={True,False},f'{role} articulation gap {key}')
    drums = collections.Counter((r['articulation'],r['keyLo']) for r in zones if r['role']=='perc')
    expected = {('timpani',36),('bassDrum',36),('anvil',58),('rim',58),('gong',58),
                ('cymbal',72),('crash',72),('frameDrum',67)}
    require(set(drums)==expected and set(drums.values())=={2},'percussion triggers')


class Pool:
    def __init__(self,args):
        self.args = args
        root = args.catalog
        download = read(root/'download_manifest.json')
        selection = read(args.selection)
        recipes = read(args.recipes)
        require(recipes['recipeVersion']=='bgm-multi-v1' and recipes['encoder']=='libvorbis','recipe identity')
        self.recipes = {k:(v if k in ('recipeVersion','encoder') else checked_config(v)) for k,v in recipes.items()}
        require(self.recipes['quality'] in (3,4,5) and self.recipes['sampleRate']==SR,'quality/rate')
        require(selection['licenses']==download['licenses'] and set(download['licenses'])=={'vsco2','vcsl','vocal'},'license list')
        self.licenses = selection['licenses']
        catalogs = {}
        for key,lic in self.licenses.items():
            evidence = (args.pool/key/'LICENSE').read_bytes()
            require(lic['spdx']=='CC0-1.0' and b'CC0 1.0 Universal' in evidence and
                    lic['localPath']==f'pool/{key}/LICENSE' and sha(evidence)==lic['sha256'] and
                    len(evidence)==safeFiniteNumber(lic['bytes']),f'license_unverified {key}')
            catalogs[key] = {r['path']:r for r in read(root/f'{key}_catalog.json')}
        self.download = {(r['repoKey'],r['sourcePath']):r for r in download['files']}
        zones = selection['zones']
        require(len(self.download)==len(download['files'])==len(zones)==124 and
                len({z['id'] for z in zones})==124 and
                {(z['repoKey'],z['path']) for z in zones}==self.download.keys(),'expected 124 unique catalog sources')
        require(collections.Counter(z['role'] for z in zones)==COUNTS and
                collections.Counter(z['role'] for z in zones if z['loop'])==LOOPS,'role/loop distribution')
        for z in zones:
            key,path = z['repoKey'],z['path']
            require(type(z['loop']) is bool and (z['rootMidi'] is None)==(z['role']=='perc'),'pitch/loop type')
            for field in ('rootMidi','keyLo','keyHi','maxTranspose','variant','candidateRoot'):
                if field=='candidateRoot' and field not in z:
                    continue
                if field=='rootMidi' and z['role']=='perc' and z[field] is None:
                    continue
                value = safeFiniteNumber(z[field])
                require(value.is_integer() and 0<=value<=127,field)
                z[field]=int(value)
            require(type(z['loop']) is bool and z['maxTranspose']<=3 and z['keyLo']<=z['keyHi'] and
                    z['id'].isascii() and z['id'].replace('_','').isalnum(),'zone metadata '+z['id'])
            if z['role']!='perc':
                require(z['keyLo']<=z['rootMidi']<=z['keyHi'] and
                        max(z['rootMidi']-z['keyLo'],z['keyHi']-z['rootMidi'])<=z['maxTranspose'],z['id']+' span')
            item = self.download[key,path]
            cat = catalogs[key][path]
            lic = self.licenses[key]
            require(item['localPath']==f'pool/{key}/{path}' and '..' not in Path(path).parts and not Path(path).is_absolute()
                    and cat['sha']==item['gitBlobSha1']==z['catalogSha'] and
                    item['repo']==lic['repo'] and item['branch']==lic['branch'] and
                    safeFiniteNumber(cat['size'])==safeFiniteNumber(item['bytes']) and
                    z['sha256']==item['sha256'], 'source registry '+z['id'])
            z['edit']=self.recipes['edits'].get(z['id'],{})
        check_mapping(zones)
        self.selection_hash = digest(selection)
        self.recipe_hash = digest(self.recipes)
        if args.pilot:
            zones = [z for z in zones if z['id'] in PILOT]
            require(len(zones)==6,'missing pilot sample')
        if args.roles:
            zones = [z for z in zones if z['role'] in args.roles]
        if args.slot:
            zones = [z for z in zones if z['id']==args.slot]
        require(zones,'empty selection')
        self.zones = zones
        encoder_version = subprocess.check_output([str(args.ffmpeg),'-version'],encoding='utf8').splitlines()[0]
        self.tools = dict(encoder='libvorbis',encoderVersion=encoder_version,ffmpegSha256=sha(args.ffmpeg.read_bytes()),
                          numpy=np.__version__,scipy=scipy.__version__,soundfile=sf.__version__,libsndfile=sf.__libsndfile_version__,
                          python=sys.version.split()[0])

    def raw(self,z):
        src = self.download[z['repoKey'],z['path']]
        data = (self.args.pool/z['repoKey']/z['path']).read_bytes()
        blob = hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()
        require(sha(data)==z['sha256'] and blob==z['catalogSha'] and len(data)==src['bytes'],'source bytes '+z['id'])
        return data

    def identity(self,z):
        key = z['repoKey']
        lic = self.licenses[key]
        src = self.download[key,z['path']]
        return dict(assetId=z['id'],role=z['role'],articulation=z['articulation'],
                    source=dict(repo=src['repo'],path=z['path'],revision='git-blob:'+z['catalogSha'],
                                catalogSha=z['catalogSha'],sha256=z['sha256'],bytes=src['bytes']),
                    author=src['repo']+' contributors',
                    license=dict(spdx=lic['spdx'],evidencePath='scratch/bgm_cc0_sources/'+lic['localPath'],
                                 evidenceSha256=lic['sha256'],scope=f"{src['repo']} / {src['branch']} / {src['sourcePath']}"),
                    recipeId=preset(z)+('/loop' if z['loop'] else '/one-shot'),
                    recipeSha256=digest(dict(zone=z,recipe=self.recipes)),recipeVersion=self.recipes['recipeVersion'],
                    seed=self.recipes['seed'],quality=self.recipes['quality'],sampleRate=SR,encoder=self.tools['encoder'],
                    encoderVersion=self.tools['encoderVersion'],toolchain=self.tools)

    def make(self,z):
        try:
            data,x,processing,measured = render(self.raw(z),z,self.recipes,self.args.ffmpeg)
            row = dict(self.identity(z),processing=processing,measurements=measured,outputSha256=sha(data),
                       decodedPcmSha256=sha(x.astype('<f4').tobytes()),outputBytes=len(data))
            return clean(row),data
        except Exception as exc:
            raise ValueError(f"{z['id']}: {exc}") from exc


def zone_for(z,row,pack):
    m = row['measurements']
    loop = row['processing']['loopFrames']
    fields = ('id','role','articulation','rootMidi','keyLo','keyHi','variant','maxTranspose','loop')
    extra = {'observedMidi':row['processing']['sourceProbe']['observedMidi']} if z['articulation']=='timpani' else {}
    return clean(dict({k:z[k] for k in fields},**extra,url=path_for(z,pack),tuneCents=-m.get('pitch',{}).get('cents',0),
                      loopStart=loop[0]/SR if loop else None,loopEnd=loop[1]/SR if loop else None,
                      attackMs=m['attackMs'],leadMs=m['leadMs'],releaseMs=row['processing']['filters']['releaseMs'],
                      gainDb=0,sampleRate=SR,channels=m['channels'],frames=m['frames'],bytes=row['outputBytes'],
                      sha256=row['outputSha256'],licenseId=z['id']))


def path_for(z,pack):
    return f"{PREFIX}packs/{pack}/{z['role']}/{z['id']}.ogg"


def index_files(pool,records):
    # Exclude the derived output paths to avoid a hash cycle.
    unsigned = [{k:v for k,v in row.items() if k!='outputPath'} for row in records]
    pack = digest(dict(selection=pool.selection_hash,recipe=pool.recipe_hash,records=unsigned))
    rows = [dict(row,outputPath=path_for(z,pack)) for z,row in zip(pool.zones,unsigned,strict=True)]
    shared = dict(version=1,packHash=pack,fileCount=len(rows),roles=dict(collections.Counter(z['role'] for z in pool.zones)),
                  audioBytes=sum(r['outputBytes'] for r in rows))
    license_data = canonical(dict(shared,recipeSha256=pool.recipe_hash,selectionSha256=pool.selection_hash,
                                  signature=digest(rows),files=rows))
    zones = [zone_for(z,r,pack) for z,r in zip(pool.zones,rows)]
    runtime = canonical(dict(shared,zones=zones,provenanceSha256=sha(license_data)))
    prefix = PREFIX+'packs/'+pack+'/'
    entry = dict(shared,manifest=prefix+ENTRY,manifestSha256=sha(runtime),
                 provenance=prefix+LICENSE,provenanceSha256=sha(license_data),totalBytes=0)
    while True:
        encoded = canonical(entry)
        size = shared['audioBytes']+len(runtime)+len(license_data)+len(encoded)
        if size==entry['totalBytes']:
            break
        entry['totalBytes']=size
    ref = dict(shared,entry=PREFIX+ENTRY,manifestSha256=sha(encoded),totalBytes=size)
    return ref,encoded,runtime,license_data


def reset_acl(path,recursive=False):
    if os.name=='nt':
        subprocess.run(['icacls',str(path),'/reset',*(['/T'] if recursive else [])],
                       check=True,capture_output=True)


def acl_check(paths):
    if os.name!='nt':
        print('ACL NOT TESTED: Windows NTFS required')
        return
    # Use well-known SIDs rather than translated account names. Inspect actual DACLs.
    script = r"""
    $ErrorActionPreference = "Stop"
    $paths = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
    foreach ($p in $paths) {
        $acl = Get-Acl -LiteralPath $p
        if ($acl.AreAccessRulesProtected) { throw "inheritance disabled: $p" }
        $auth = 0
        $users = 0
        foreach ($ace in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
            $sid = $ace.IdentityReference.Value
            $bits = [int]$ace.FileSystemRights
            if ($ace.AccessControlType -eq 'Deny') { throw "deny ACE: $p" }
            if ($sid -eq 'S-1-1-0' -and ($bits -band 0x500d0156)) { throw "Everyone writes: $p" }
            if (!$ace.IsInherited -or ($ace.PropagationFlags -band 2)) { continue }
            if ($sid -eq 'S-1-5-11') { $auth = $auth -bor $bits }
            if ($sid -eq 'S-1-5-32-545') { $users = $users -bor $bits }
        }
        if (($auth -band 197055) -ne 197055 -or ($users -band 131241) -ne 131241) {
            throw "missing inherited Modify / ReadAndExecute: $p"
        }
    }
    Write-Output $paths.Count
    """
    command = ['powershell.exe','-NoProfile','-NonInteractive','-EncodedCommand',
               base64.b64encode(script.encode('utf-16le')).decode()]
    payload = base64.b64encode(canonical([str(p.resolve()) for p in paths]))
    result = subprocess.run(command,input=payload,capture_output=True)
    require(result.returncode==0 and result.stdout.strip()==str(len(paths)).encode(),
            'ACL FAIL '+result.stderr.decode(errors='replace')[:1200])
    print(f'ACL PASS files={len(paths)} inherited Authenticated Users M / Users RX; deny=0 EveryoneWrite=0')


def atomic_write(path,data):
    tmp = path.with_name(path.name+'._pending_'+uuid.uuid4().hex)
    try:
        with tmp.open('xb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp,path)
        reset_acl(path)
    finally:
        tmp.unlink(missing_ok=True)


@contextlib.contextmanager
def publisher_lock(output):
    lock = output/'.publisher.lock'
    fd = os.open(lock,os.O_EXCL|os.O_CREAT|os.O_WRONLY)
    try:
        os.write(fd,str(os.getpid()).encode())
        yield
    finally:
        os.close(fd)
        lock.unlink()

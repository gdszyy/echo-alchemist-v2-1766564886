"""Local, content-addressed sample pack inputs, identity, ACL and release utilities."""
import argparse
import base64
import collections
import concurrent.futures
import contextlib
import csv
import hashlib
import io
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
from sample_dsp import SR, one_shot_features, prepare, preset, render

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
ROLE_COUNTS = {1: COUNTS, 2: dict(COUNTS, perc=36)}
NEW_DRUMS = dict(kick=37, snare=50, snareGhost=51, hatClosed=54, hatOpen=55,
                 shaker=56, tomHigh=49, tomMid=48, tomLow=47, taiko=41)
REPLACED = {'crash', 'gong', 'pluck'}
ROBJ_META = ROOT/'scratch/sfx_cc0_sources/robj_meta'
ROBJ_REPO = 'Robj1925/free-sfx-library'
STARGATE = 'licenses/stargate-sample-pack'
VERIFIED = 'verified_sources_v2.json'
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
    parser.add_argument('--pack-version',type=int,choices=(1,2),default=1)
    parser.add_argument('--pool','--source-dir',type=Path,default=INPUTS/'pool')
    parser.add_argument('--catalog','--catalog-dir',type=Path,default=INPUTS)
    parser.add_argument('--selection',type=Path)
    parser.add_argument('--recipes',type=Path)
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


def check_mapping(zones, version=1):
    for role,(low,high) in RANGES.items():
        rows = [row for row in zones if row['role']==role]
        roots = sorted({row['rootMidi'] for row in rows})
        require(all(3<=b-a<=5 for a,b in zip(roots,roots[1:])),role+' root spacing')
        for key in range(low,high+1):
            candidates = [r for r in rows if r['keyLo']<=key<=r['keyHi'] and
                          abs(key-r['rootMidi'])<=r['maxTranspose']]
            require(candidates,f'{role} key {key} missing')
            if version==2 and role=='pluck':
                require(len(candidates)==1 and abs(key-candidates[0]['rootMidi'])<=2, f'pluck split {key}')
            if role in ('bass','cello','strings','brass'):
                require({r['loop'] for r in candidates}=={True,False},f'{role} articulation gap {key}')
    drums = collections.Counter((r['articulation'],r['keyLo']) for r in zones if r['role']=='perc')
    expected = {('timpani',36),('bassDrum',36),('anvil',58),('rim',58),('gong',58),
                ('cymbal',72),('crash',72),('frameDrum',67)}
    if version==2:
        expected.update(NEW_DRUMS.items())
        require(all(r['keyLo']==r['keyHi'] and not r['loop'] and r['rootMidi'] is None and
                    r['maxTranspose']==0 for r in zones if r['role']=='perc'), 'one-shot percussion keys')
        require({(r['articulation'],r['variant']) for r in zones if r['role']=='perc'}==
                {(art,v) for art,_ in expected for v in (1,2)}, 'percussion variant pair')
    require(set(drums)==expected and set(drums.values())=={2},'percussion triggers')


def blob_sha(data):
    return hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()


def verify_wav(item, data):
    fingerprint = sha(data)
    if item['digestType']=='sha256':
        require(fingerprint==item['sha256'], 'Robj CSV SHA-256 mismatch')
        with sf.SoundFile(io.BytesIO(data)) as wav:
            require(wav.format in ('WAV','WAVEX') and wav.samplerate==item['sampleRate'] and
                    wav.channels==item['channels'] and wav.subtype=='PCM_'+item['format'][5:7] and
                    abs(len(wav)/wav.samplerate-item['durationSec'])<=.001, 'Robj WAV metadata')
    else:
        require(item['digestType']=='git-blob-sha1' and len(data)==item['bytes'] and
                blob_sha(data)==item['gitBlobSha1'], 'Git blob SHA-1 / bytes mismatch')
    return dict(assetId=item['assetId'], localPath=item['localPath'], sha256=fingerprint, bytes=len(data))


def pool_path(pool, key, relative):
    parts = relative.split('/')
    require(not any(x in ('', '.', '..') or ':' in x or '\\' in x for x in parts), 'invalid source path')
    target = pool/key/relative
    require(target.resolve().is_relative_to(pool.resolve()) and
            target.resolve().is_relative_to((pool/key).resolve()), 'source outside pool')
    return target


def evidence_record(path, data):
    return dict(path=path, bytes=len(data), sha256=sha(data))


def check_stargate(evidence):
    license_ok = contributor_ok = False
    for name, data in evidence.items():
        require(name.startswith(STARGATE+'/') and data, 'invalid Stargate evidence path')
        text = data.decode('utf-8-sig',errors='replace').casefold()
        if Path(name).stem.casefold() in ('license','licence','copying'):
            license_ok |= 'cc0' in text and ('1.0' in text or 'zero/1.0' in text)
        contributor_ok |= 'karoryfer' in text or 'karoryfer' in name.casefold()
    require(license_ok and contributor_ok, 'missing Stargate CC0 1.0 license or Karoryfer contributor evidence')


class V2Inputs:
    """The immutable registry is separate from facts observed during download."""
    def __init__(self, root, pool, selection=None, recipes=None):
        self.pool = pool
        self.record = root/VERIFIED
        self.selection = read(selection or HERE/'sample_selection_v2.json')
        self.recipes = read(recipes or HERE/'sample_recipes_v2.json')
        self.manifest = read(HERE/'download_manifest_v2.json')
        self.licenses = self.manifest['licenses']
        self.zones = self.selection['zones']
        require(self.selection['schemaVersion']==self.manifest['schemaVersion']==2 and
                self.licenses==self.selection['licenses'] and
                set(self.licenses)=={'vsco2','vcsl','vocal','robj'}, 'version or license set')
        old = read(HERE/'sample_selection_v1.json')
        base = self.selection['inherit']
        require(base['selectionSha256']==sha((HERE/'sample_selection_v1.json').read_bytes().replace(b'\r\n',b'\n')) and
                base['recipesSha256']==sha((HERE/'sample_recipes_v1.json').read_bytes().replace(b'\r\n',b'\n')),
                'v1 configuration drift')
        self.pack = base['packHash']
        require(len(self.pack)==64 and all(c in '0123456789abcdef' for c in self.pack), 'invalid base hash')
        ledger = STORE/'packs'/self.pack/LICENSE
        require(sha(ledger.read_bytes())==base['provenanceSha256'], 'v1 provenance drift')
        original = read(ledger)
        require(original['version']==1 and original['packHash']==self.pack and
                digest(original['files'])==original['signature'], 'v1 signature')
        self.inherited = {z['id']:z for z in old['zones'] if z['articulation'] not in REPLACED}
        self.rows = {r['assetId']:r for r in original['files'] if r['assetId'] in self.inherited}
        require(len(self.rows)==len(self.inherited)==base['files']==109, 'v1 inheritance count')
        self.files = {r['assetId']:r.copy() for r in self.manifest['files']}
        require(len(self.manifest['files'])==len(self.files)==len(self.zones)==self.manifest['totalFiles']==144
                and {r['id'] for r in self.zones}==self.files.keys()
                and len({r['catalogSha'] for r in self.zones})==144, '144 unique assets and sources required')
        require(collections.Counter(z['role'] for z in self.zones)==ROLE_COUNTS[2] and
                collections.Counter(z['role'] for z in self.zones if z['loop'])==LOOPS, 'v2 role/loop counts')
        self.delta = [r for name,r in self.files.items() if name not in self.inherited]
        require(len(self.delta)==self.manifest['deltaFiles']==35 and
                collections.Counter(r['repoKey'] for r in self.delta)==dict(vcsl=27,vsco2=6,robj=2),
                'expected 27 VCSL + 6 VSCO + 2 Robj')
        self._check_catalogs(root, old)
        check_mapping(self.zones, 2)
        cfg = self.recipes
        require(cfg['recipeVersion']=='bgm-multi-v2' and cfg['inheritedRecipe']=='sample_recipes_v1.json'
                and cfg['encoder']=='libvorbis' and cfg['sampleRate']==SR and
                set(cfg['edits'])=={r['assetId'] for r in self.delta} and
                set(cfg['filters'])==REPLACED | NEW_DRUMS.keys(), 'v2 DSP configuration')
        for k in ('filters','edits','seed','sampleRate','pageUs'):
            cfg[k] = checked_config(cfg[k])
        tom = cfg['filters']['tomMid']
        require(2<=tom['dropMin']<=tom['dropMax']<=4 and tom['preserveMs']==8, 'tom pitch range')
        for art, f in cfg['filters'].items():
            lower,upper = 12,35
            if art in ('crash','gong'):
                lower,upper = 120,180
            elif art.startswith('tom') or art=='taiko':
                lower,upper = 45,90
            elif art=='pluck':
                lower,upper = 12,120
            require(.15<=f['fadeInMs']<=.4 and 0<f['toleranceDb']<=2 and
                    lower<=f['fadeOutMs']<=upper and 0<f['leadMaxMs']<=2 and
                    4<=f['quality']<=6, 'invalid recipe '+art)

    def _check_catalogs(self, root, old):
        catalogs = {}
        for key,lic in old['licenses'].items():
            data = pool_path(self.pool,key,'LICENSE').read_bytes()
            require(self.licenses[key]==lic and lic['spdx']=='CC0-1.0' and b'CC0 1.0 Universal' in data and
                    sha(data)==lic['sha256'] and len(data)==lic['bytes'], 'license_unverified '+key)
            catalogs[key] = {r['path']:r for r in read(root/f'{key}_catalog.json')}
        lic = self.licenses['robj']
        require(lic['repo']==ROBJ_REPO and lic['branch']=='HEAD' and lic['spdx']=='CC0-1.0' and
                lic['author']=='Karoryfer Samples' and lic['evidenceDir']==STARGATE and
                lic['file']=='LICENSE-NOTES.md' and lic['localPath']=='pool/robj/LICENSE-NOTES.md' and
                lic['scope']=='sounds/stargate-sample-pack/karoryfer/kicks/', 'Robj license scope')
        self.notes = (ROBJ_META/'LICENSE-NOTES.md').read_bytes()
        require(sha(self.notes)==lic['sha256'] and len(self.notes)==lic['bytes'] and
                b'stargate-sample-pack' in self.notes and b'CC0 1.0' in self.notes and
                b'Karoryfer Samples' in self.notes, 'Robj license notes')
        csv_data = (ROBJ_META/'CATALOG.csv').read_bytes()
        require(sha(csv_data)==lic['catalogSha256'], 'Robj CSV drift')
        kicks = {r['path']:r for r in csv.DictReader(io.StringIO(csv_data.decode('utf-8-sig')))
                 if r['path'].startswith(lic['scope'])}
        previous = {(r['repoKey'],r['sourcePath']):r for r in read(root/'download_manifest.json')['files']}
        for z in self.zones:
            name, key, path = z['id'], z['repoKey'], z['path']
            r, lic = self.files[name], self.licenses[key]
            pool_path(self.pool,key,path)
            require(path.endswith('.wav') or name in self.inherited, 'expected WAV')
            require((key,path,r['repo'],r['branch'],r['localPath'])==
                    (r['repoKey'],r['sourcePath'],lic['repo'],lic['branch'],f'pool/{key}/{path}'),
                    'source registry '+name)
            if name in self.inherited:
                original = {k:v for k,v in previous[key,path].items() if k!='cached'}
                require(z==self.inherited[name] and r==dict(original,assetId=name,digestType='git-blob-sha1'),
                        'changed v1 asset '+name)
            else:
                art, role = z['articulation'], z['role']
                note = z['rootMidi'] if role=='pluck' else z['keyLo']
                require(role in ('pluck','perc') and not z['loop'] and
                        name==f"{role}_{art}_{note:03d}_v{z['variant']}" and z['digestType']==r['digestType'],
                        'v2 zone '+name)
                if role=='pluck':
                    require(art=='pluck' and note in range(48,89,4) and z['variant']==1 and
                            z['maxTranspose']==3 and z['keyLo']<=note<=z['keyHi'] and
                            z['keyHi']-note<=2 and note-z['keyLo']<=2, 'pluck split '+name)
            if key=='robj':
                c = kicks[path]
                require(r['digestType']=='sha256' and 'gitBlobSha1' not in r and
                        z['catalogSha']==z['sha256']==r['sha256']==c['sha256'] and
                        (r['sampleRate'],r['channels'],r['durationSec'],r['format'])==
                        (int(c['sample_rate']),int(c['channels']),float(c['duration_s']),c['format']),
                        'Robj CSV '+name)
            else:
                c = catalogs[key][path]
                require(r['digestType']=='git-blob-sha1' and z['catalogSha']==r['gitBlobSha1']==c['sha']
                        and r['bytes']==c['size'], 'Git catalog '+name)

    def original(self, name):
        row = self.rows[name]
        require(row['outputPath']==path_for(self.inherited[name],self.pack), 'v1 output path')
        data = (ROOT/row['outputPath']).read_bytes()
        require(sha(data)==row['outputSha256'] and len(data)==row['outputBytes'], 'v1 OGG drift '+name)
        return data

    def verify_receipt(self):
        require(self.record.is_file(), 'run fetch_bgm_sources.py --pack-version 2 --missing-only --verify first')
        receipt = read(self.record)
        require(receipt['registrySha256']==digest(self.manifest) and receipt['version']==2,
                'fetch receipt does not match registry')
        evidence = {r['path']:pool_path(self.pool,'robj',r['path']).read_bytes() for r in receipt['evidence']}
        require(evidence.pop('LICENSE-NOTES.md')==self.notes, 'Robj notes drift')
        check_stargate(evidence)
        evidence['LICENSE-NOTES.md'] = self.notes
        self.evidence = [evidence_record(k,v) for k,v in sorted(evidence.items())]
        require(receipt['evidence']==self.evidence, 'license evidence drift')
        require(len(receipt['files'])==35 and {v['assetId'] for v in receipt['files']}==
                {r['assetId'] for r in self.delta}, 'incomplete v2 verification record')
        for observed in receipt['files']:
            item = self.files[observed['assetId']]
            data = pool_path(self.pool,item['repoKey'],item['sourcePath']).read_bytes()
            require(verify_wav(item,data)==observed, 'verified input drift '+item['assetId'])
            item.update(observed)
        require(len({r['sha256'] for r in self.files.values()})==144, 'duplicate source content')


class Pool:
    def __init__(self,args):
        self.args = args
        self.version = args.pack_version
        self.total = sum(ROLE_COUNTS[self.version].values())
        if self.version==2:
            self._load_v2(args)
        else:
            self._load_v1(args)
        zones = self.zones
        if args.pilot:
            zones = [z for z in zones if z['id'] in PILOT]
            require(len(zones)==6,'missing pilot sample')
        if args.roles:
            zones = [z for z in zones if z['role'] in args.roles]
        if args.slot:
            zones = [z for z in zones if z['id']==args.slot]
        require(zones,'empty selection')
        self.zones = zones

    def _load_v2(self,args):
        cfg = self.v2 = V2Inputs(args.catalog,args.pool,args.selection,args.recipes)
        cfg.verify_receipt()
        original = argparse.Namespace(**vars(args))
        original.pack_version = 1
        original.selection = original.recipes = original.roles = original.slot = None
        original.pilot = False
        self.base = Pool(original)
        self.tools = self.base.tools
        self.licenses = cfg.licenses
        self.download = {(r['repoKey'],r['sourcePath']):r for r in cfg.files.values()}
        self.selection_hash = digest(cfg.selection)
        self.recipes = cfg.recipes
        self.recipe_hash = digest(self.recipes)
        inherited = {z['id']:z for z in self.base.zones}
        self.zones = []
        for z in cfg.zones:
            name = z['id']
            if name in cfg.rows:
                self.zones.append(inherited[name])
            else:
                self.zones.append(dict(z,sha256=cfg.files[name]['sha256'],edit=self.recipes['edits'][name].copy()))
        if not (getattr(args,'probe_only',False) or getattr(args,'plan',False)):
            self._tune_toms()

    def _tune_toms(self):
        # Center the two derived pitches between the closest measured outer drums.
        # The decoded check remains authoritative, even when no valid spacing exists.
        groups = collections.defaultdict(list)
        for z in self.zones:
            if z['articulation'] in ('tomHigh','tomMid','tomLow'):
                master,_ = prepare(self.raw(z),z,self.recipes)
                hz = one_shot_features(master,z)['resonanceHz']
                groups[z['articulation']].append((z,hz))
        high = min(hz for _,hz in groups['tomHigh'])
        low = max(hz for _,hz in groups['tomLow'])
        target = math.sqrt(high*low)
        cfg = self.recipes['filters']['tomMid']
        for z,hz in groups['tomMid']:
            drop = 12*math.log2(hz/target)
            z['edit']['dropSemitones'] = round(max(cfg['dropMin'],min(cfg['dropMax'],drop)),5)

    def _load_v1(self,args):
        root = args.catalog
        download = read(root/'download_manifest.json')
        selection = read(args.selection or HERE/'sample_selection_v1.json')
        recipes = read(args.recipes or HERE/'sample_recipes_v1.json')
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
        self.zones = zones
        encoder_version = subprocess.check_output([str(args.ffmpeg),'-version'],encoding='utf8').splitlines()[0]
        self.tools = dict(encoder='libvorbis',encoderVersion=encoder_version,ffmpegSha256=sha(args.ffmpeg.read_bytes()),
                          numpy=np.__version__,scipy=scipy.__version__,soundfile=sf.__version__,libsndfile=sf.__libsndfile_version__,
                          python=sys.version.split()[0])

    def is_inherited(self,z):
        return self.version==2 and z['id'] in self.v2.rows

    def recipe_for(self,z):
        return self.base.recipes if self.is_inherited(z) else self.recipes

    def raw(self,z):
        src = self.download[z['repoKey'],z['path']]
        data = (self.args.pool/z['repoKey']/z['path']).read_bytes()
        if self.version==2:
            verify_wav(src,data)
        else:
            require(blob_sha(data)==z['catalogSha'],'source blob '+z['id'])
        require(sha(data)==z['sha256'] and len(data)==src['bytes'],'source bytes '+z['id'])
        return data

    def identity(self,z):
        key = z['repoKey']
        lic = self.licenses[key]
        src = self.download[key,z['path']]
        recipe = self.recipe_for(z)
        quality = recipe['quality'] if 'quality' in recipe else recipe['filters'][preset(z)]['quality']
        identity = dict(assetId=z['id'],role=z['role'],articulation=z['articulation'],
                    source=dict(repo=src['repo'],path=z['path'],revision='git-blob:'+z['catalogSha'],
                                catalogSha=z['catalogSha'],sha256=z['sha256'],bytes=src['bytes']),
                    author=src['repo']+' contributors',
                    license=dict(spdx=lic['spdx'],evidencePath='scratch/bgm_cc0_sources/'+lic['localPath'],
                                 evidenceSha256=lic['sha256'],scope=f"{src['repo']} / {src['branch']} / {src['sourcePath']}"),
                    recipeId=preset(z)+('/loop' if z['loop'] else '/one-shot'),
                    recipeSha256=digest(dict(zone=z,recipe=recipe)),recipeVersion=recipe['recipeVersion'],
                    seed=recipe['seed'],quality=quality,sampleRate=SR,encoder=self.tools['encoder'],
                    encoderVersion=self.tools['encoderVersion'],toolchain=self.tools)
        if self.version==2:
            identity['source']['digestType'] = src['digestType']
            if key=='robj':
                identity['author'] = lic['author']
                identity['source']['revision'] = 'sha256:'+src['sha256']
                identity['license'].update(evidence=self.v2.evidence,catalogSha256=lic['catalogSha256'])
            identity['license']['author'] = identity['author']
            if self.is_inherited(z):
                row = self.v2.rows[z['id']]
                identity.update(inheritedFrom=self.v2.pack,toolchain=row['toolchain'],
                                encoderVersion=row['encoderVersion'])
                require(identity['recipeSha256']==row['recipeSha256'] and
                        identity['source']['sha256']==row['source']['sha256'], 'v1 binding '+z['id'])
        return identity

    def make(self,z,*,rebuild=False):
        try:
            identity = self.identity(z)
            if self.is_inherited(z):
                data = self.v2.original(z['id'])
                frozen = self.v2.rows[z['id']]
                if rebuild:
                    rebuilt, encoded = self.base.make(z)
                    require(data==encoded and rebuilt['recipeSha256']==frozen['recipeSha256'],
                            'v1 strict reconstruction mismatch')
                else:
                    self.raw(z)
                row = {k:v for k,v in frozen.items() if k!='outputPath'}
                row.update(identity)
            else:
                data,x,processing,measured = render(self.raw(z),z,self.recipes,self.args.ffmpeg)
                row = dict(identity,processing=processing,measurements=measured,outputSha256=sha(data),
                           decodedPcmSha256=sha(x.astype('<f4').tobytes()),outputBytes=len(data))
            if self.version==2:
                row['processing'] = dict(row['processing'],recipeVersion=identity['recipeVersion'],
                                         recipeSha256=identity['recipeSha256'],
                                         playbackMode='loop' if z['loop'] else 'oneShot')
            return clean(row),data
        except Exception as exc:
            raise ValueError(f"{z['id']}: {exc}") from exc


def zone_for(z,row,pack,version):
    m = row['measurements']
    loop = row['processing']['loopFrames']
    fields = ('id','role','articulation','rootMidi','keyLo','keyHi','variant','maxTranspose','loop')
    extra = {'observedMidi':row['processing']['sourceProbe']['observedMidi']} if z['articulation']=='timpani' else {}
    if version==2:
        extra['playbackMode'] = row['processing']['playbackMode']
        if z['role']=='perc':
            art = z['articulation']
            extra['kitGroup'] = 'hat' if art in ('hatClosed','hatOpen') else art
            if extra['kitGroup']=='hat':
                extra['chokeGroup'] = 'kit.hat'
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
    shared = dict(version=pool.version,packHash=pack,fileCount=len(rows),roles=dict(collections.Counter(z['role'] for z in pool.zones)),
                  audioBytes=sum(r['outputBytes'] for r in rows))
    license_data = canonical(dict(shared,recipeSha256=pool.recipe_hash,selectionSha256=pool.selection_hash,
                                  signature=digest(rows),files=rows))
    zones = [zone_for(z,r,pack,pool.version) for z,r in zip(pool.zones,rows)]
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

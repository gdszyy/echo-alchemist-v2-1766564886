"""Measure the native captures, not the enlarged labels or source colours."""
from hashlib import sha256
import json
import numpy as np
from PIL import Image
from roster_sheets import HERE, ROOT, load

CAPTURES = HERE/'v36_p15_captures'
BEFORE = HERE/'v36_runs'/'v36_pre_p15_crystal'


def image(key, name):
    return Image.open(CAPTURES/f'v36_{key}_{name}.png').convert('RGB')


def luma(frame):
    assert frame.size == (59,59)
    return np.asarray(frame.convert('L')).reshape(-1).astype(float)


def measure(row, entry):
    key = row['id']
    anchor = entry['crystalAnchor']
    rest, peak, off = (row['phases'][k] for k in ('rest','peak','off'))
    mask = np.isin(np.arange(59*59), peak['mask'])
    side = (np.arange(59*59)//59 - 29) * entry['bodyPlan']['stance']['forward']
    front, rear = mask & (side>0), mask & (side<0)
    assert front.any() and rear.any()
    crystal = np.isin(np.arange(59*59), peak['crystal'])
    frames = [image(key,'phase'+str(i)) for i in range(17)]
    dark = image(key,'off')
    assert [f['phase'] for f in row['frames']]==[i/16 for i in range(17)]
    assert frames[0].tobytes()==frames[-1].tobytes()==image(key,'rest').tobytes()
    assert frames[8].tobytes()==image(key,'peak').tobytes()
    rgb = np.asarray(frames).reshape(17,-1,3)
    diff = np.any(rgb!=np.asarray(dark).reshape(-1,3),axis=2)
    outside = int(diff[:,~crystal].sum())
    assert outside==0
    levels = np.stack([luma(f) for f in frames])
    roles = {}
    # With a maximum hue component of one, actual peak values in RGBA8
    # identify the three brightness weights. Use every fragment, not the brightest one.
    weights = {'primary':1.,'secondary':.5,'guide':.25}
    for spec in anchor['crystals']:
        role = spec['role']
        target = round(round(25*weights[role])*.25*3.5)
        pixels = [p for p,*c in peak['encoded'] if abs(max(c)-target)<=1]
        assert pixels, (key,role,'not visible')
        x,y = np.asarray(pixels)%59,np.asarray(pixels)//59
        curve = levels[:,pixels].mean(axis=1)
        roles[role] = dict(count=len(pixels),bounds=[int(x.min()),int(y.min()),int(x.max()),int(y.max())],
                           center=[float(x.mean()),float(y.mean())],off=luma(dark)[pixels].mean(),
                           curve=curve.tolist(),swing=float(np.ptp(curve)),peakRGB=rgb[8,pixels].mean(axis=0).tolist(),
                           offRange=[luma(dark)[pixels].min(),luma(dark)[pixels].max()])
    assert sum(r['count'] for r in roles.values()) == int(crystal.sum())
    return dict(id=key,front=int(front.sum()),rear=int(rear.sum()),density=float(front.sum()/rear.sum()),
                frontY=levels[[0,8]][:,front].mean(axis=1).tolist(),rearY=levels[[0,8]][:,rear].mean(axis=1).tolist(),
                leftRight=int(np.sum(mask.reshape(59,59)!=mask.reshape(59,59)[:,::-1])),
                body=int(mask.sum()),crystal=int(crystal.sum()),area=[len(s['lit']) for s in (off,rest,peak)],
                percent=100*peak['ratio'],roles=roles,allSwing=float(np.ptp(levels[:,crystal].mean(axis=1))),
                brightestHost=levels[8,mask & ~crystal].max(),brightestCrystal=levels[8,crystal].max(),
                changeOutside=outside,offToPeak=int(diff[8].sum()))


def unchanged(entries):
    old = load(BEFORE/'assets/roster_manifest.json')
    new = load(ROOT/'assets/roster_manifest.json')
    old_entries = {e['recipe']['id']:e for e in load(BEFORE/'assets/roster/assemblies.json')}
    def part_bytes(base, info, kind):
        start = info[kind+'_byte_offset']
        length = info['vertex_count']*56 if kind=='vertex' else info['triangle_count']*6
        with (base/'assets'/info['vertices' if kind=='vertex' else 'indices']).open('rb') as file:
            file.seek(start)
            return file.read(length)
    result = {}
    for key,e in entries.items():
        if e.get('crystalAnchor'):
            continue
        assert old_entries[key]==e, (key,'assembly')
        dig = sha256()
        for part in e['bindings'].values():
            for kind in ['vertex','index']:
                a,b = old['parts'][part['id']], new['parts'][part['id']]
                data = part_bytes(ROOT,b,kind)
                assert data==part_bytes(BEFORE,a,kind), (key,kind)
                dig.update(data)
        frame = 'verify/roster_captures/'+key+'.png'
        assert Image.open(ROOT/frame).tobytes()==Image.open(BEFORE/frame).tobytes(), key
        result[key]=dig.hexdigest()
    return result


def measurements():
    proof=load(HERE/'v36_p15_crystal.json')
    assert not proof['failures']
    for name,digest in proof['sha'].items():
        assert sha256((ROOT/name).read_bytes()).hexdigest()==digest, name
    entries={e['recipe']['id']:e for e in load(ROOT/'assets/roster/assemblies.json')}
    rows=[measure(row,entries[row['id']]) for row in proof['rows']]
    assert [row['id'] for row in rows]==[key for key,e in entries.items() if e.get('crystalAnchor')]
    metrics=dict(rows=rows,unchanged=unchanged(entries))
    (HERE/'v36_p15_pixels.json').write_text(json.dumps(metrics,indent=2)+'\n',encoding='utf8')
    for r in rows:
        print(r['id'],r['front'],r['rear'],r['leftRight'],r['roles']['primary']['swing'],r['allSwing'])
        assert r['density']>1 and all(a>b for a,b in zip(r['frontY'],r['rearY']))
        assert r['leftRight']>=3 and r['roles']['primary']['swing']>=15 and r['allSwing']>=15
    return [(entries[r['id']],r) for r in rows]

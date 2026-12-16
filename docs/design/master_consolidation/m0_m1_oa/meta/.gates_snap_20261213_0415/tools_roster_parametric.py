"""Data-only radial, swept and laminated body plans. Coordinates in logical pixels."""
from pathlib import Path
from roster_retopology import retopologize
from roster_craft_geometry import high_surface
from roster_craft_finish import apply_finish
from roster_crystals import mount, bind_stance, socket_wear
from pilot_plinth_craft import bake_roster_decks
import json
import subprocess
import numpy as np
from pilot_texel_bake import build_atlas

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT/'assets'
OUT = ASSETS/'roster'
MANIFEST = ASSETS/'roster_manifest.json'
LIBRARY = json.loads((ROOT/'compiler/fixtures/roster_materials.json').read_text(encoding='utf8'))
DEPOSITS = json.loads((ROOT/'compiler/fixtures/craft_profiles.json').read_text(encoding='utf8'))['deposits']


def compiled(*options):
    return json.loads(subprocess.check_output(['node', str(ROOT/'compiler/roster_compiler.mjs'), *options]))


def sculpt(plan, bindings, names):
    result={}
    for slot,role in [('core','core'),('primary',plan['primary']),('secondary',plan['secondary'])]:
        binding=bindings[role]
        dimensions = {**plan, 'section':binding.get('section')}
        high=high_surface(dimensions,slot,binding['materials'])
        game=retopologize(dimensions,slot,binding,names)
        if plan.get('stance') and slot!='core':
            for points in (game['low'][0],high[0]):
                bind_stance(points,plan['stance'])
        for code,program in binding['craft'].items():
            present=set(game['regions'][np.array(game['face_materials'])==int(code)])
            for rule in program:
                if not present.intersection(rule['regions']).difference(rule['protect']):
                    raise ValueError(f"unreachable process {slot}/{code}/{rule['profile']}")
        result[binding['id']]=dict(**game,high=high,craft=binding['craft'],scene=bindings['core']['id'])
    return result


def bake(entries=None, output=OUT, publish=True):
    if entries is None:
        entries=compiled()
    output.mkdir(exist_ok=True,parents=True)
    template = json.loads((ASSETS/'pilot_manifest.json').read_text(encoding='utf8'))
    manifest = {key:template[key] for key in ('bone_order','vertex_layout','normal_convention','emissive_gate','plinth_materials')}
    manifest['plinths'] = {'1x1':template['plinths']['1x1']}
    manifest['textures'] = {k:{**desc,'file':'roster/'+k+'.png'} for k,desc in template['textures'].items()
                            if k in ('albedo','normal','roughness','metallic','ao','emissive')}
    parts, scenes, variations, failures = {}, {}, {}, []
    weathering, accents = {}, {}
    for entry in entries:
        recipe,plan = entry['recipe'],entry['bodyPlan']
        try:
            unit = sculpt(plan,entry['bindings'],manifest['bone_order'])
            count = sum(len(p['low'][1]) for p in unit.values())
            count += sum(c['tris'] for c in entry.get('crystalAnchor',{}).get('crystals',[]))
            if not 350 <= count <= 750:
                raise ValueError(f'triangles: {count}')
            for name,part in unit.items():
                primary = name==entry['bindings'][plan['primary']]['id']
                weathering[name] = (DEPOSITS[recipe['environment']['ring']], plan['deposit'], plan if primary else {})
                if 'crystalAnchor' in entry:
                    accents[name] = (plan.get('stance'),entry['crystalAnchor'])
                scenes[part['scene'],name] = np.concatenate([p['high'][0][p['high'][1]]
                                                             for k,p in unit.items() if k!=name])
            parts.update(unit)
            variation = recipe['variation']
            variations[recipe['id']] = dict(variation,target_part=entry['bindings'][variation['target']]['id'],
                mottle_phase=entry['contract']['layer5_variation']['mottle_phase'])
        except (ValueError,KeyError,ArithmeticError) as error:
            failures.append([recipe['id'],'geometry',str(error)])
    if failures:
        raise ValueError(failures)

    materials = {v[0]:(k,np.asarray(v[1])/255.,*v[2:]) for k,v in LIBRARY['surfaces'].items()}
    def finish(name, points, codes, normals, colors, *args, **kwargs):
        shade = apply_finish(name, points, codes, normals, colors, *args, weathering=weathering[name], **kwargs)
        if name in accents:
            socket_wear(name,points,colors,shade,*accents[name])
        return shade

    arrays, stats = build_atlas(parts,variations,materials,output,2048,scenes,surface_finish=finish)
    cuts = mount(entries,arrays,manifest,output)
    stats['organic_faces'] = stats['faces']
    stats['crystal_faces'] = sum(c['triangle_count'] for group in cuts.values() for c in group)
    stats['faces'] += stats['crystal_faces']
    manifest['parts'] = {}
    with (output/'vertices.bin').open('wb') as vertices, (output/'indices.bin').open('wb') as indices:
        for key,array in arrays.items():
            manifest['parts'][key] = dict(vertices='roster/vertices.bin',indices='roster/indices.bin',
                vertex_byte_offset=vertices.tell(), index_byte_offset=indices.tell(), index_type='uint16',
                triangle_count=len(array)//3, vertex_count=len(array),high_triangles=len(parts[key]['high'][1]))
            if key in cuts:
                manifest['parts'][key]['crystal_ranges'] = cuts[key]
            vertices.write(array.tobytes())
            indices.write(np.arange(len(array),dtype='<u2').tobytes())
    manifest['bake'] = stats
    if not publish:
        return manifest, parts
    manifest['plinth_materials'] = bake_roster_decks(output)
    MANIFEST.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    (OUT/'assemblies.json').write_text(json.dumps(compiled('--baked'),ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(len(entries),'units',stats['faces'],'triangles',stats['occupied_texels'],'samples')


if __name__ == '__main__':
    bake()

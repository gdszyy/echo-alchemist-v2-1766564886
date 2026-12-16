"""Read back the actual indexed runtime data. Failures are reported by assembly and domain."""
from pathlib import Path
import json
import hashlib
import sys
import numpy as np
from PIL import Image
from pilot_material_limits import check_zone, enforce
from pilot_source_audit import local_graph, closure, reject_source
from v36_crystal_geometry import read_cuts

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'verify'
ASSETS = ROOT/'assets'
ATLAS = ASSETS/'roster'
sys.path.insert(0,str(ROOT/'tools'))


def load(path):
    return json.loads(path.read_text(encoding='utf8'))


def check(ok,reason):
    if not ok:
        raise ValueError(reason)


def verify_sources(entry, original, catalog, library, grid):
    """Use the input witnesses, not compiled zones, to reconstruct the allowed source for each surface."""
    recipe, plan = original['recipe'], original['bodyPlan']
    uid, biome = recipe['id'], original['biome']
    ring, seed = recipe['environment']['ring'], recipe['variation']['seed']
    site = catalog[biome]
    patch = f'roster/{biome}/{ring}/{seed}'
    snapshot, contract = entry['snapshot'], entry['contract']
    env, assembly = contract['layer1_environment'], contract['layer3_assembly']
    check(entry['recipe'] == recipe and entry['bodyPlan'] == plan, 'wrong input recipe or body plan')
    anchor=original.get('crystalAnchor')
    check(entry.get('crystalAnchor')==anchor and entry['pixelProfile']['emission'] is bool(anchor),
          'crystal authority mismatch')
    if anchor:
        valid_parts={'unit_'+uid+'_'+plan[slot] for slot in ('primary','secondary')}
        check(anchor['partId'] in valid_parts and len(anchor['channels'])==5 and
              set(anchor['channels'])=={'albedo','roughness','normal','ao','emissive'} and
              sum(c['role']=='primary' for c in anchor['crystals'])==1,'unlicensed facet')
    check(assembly['assembly_id'] == uid and assembly['kit_version'] == 'roster_1' and
          snapshot['id'] == snapshot['source_ref'] == env['snapshot_id'] == env['source_ref'] == patch and
          snapshot['biome'] == env['ecosystem_id'] == biome and snapshot['ring'] == ring in site['rings'] and
          snapshot['windowSteps'] == 24 and contract['layer5_variation']['individual_seed_u32'] == seed,
          'wrong snapshot or assembly')
    inventory = original['inventory']
    stocks = snapshot['stocks']
    claims = recipe['environment']['localStock']
    check(stocks.keys() == inventory.keys() == claims.keys(), 'snapshot stock set mismatch')
    for stock, item in inventory.items():
        witness = original['witness'][stock]
        group = witness['group']
        resource = site['resources'][group][item]
        origin = resource['origin']
        check(library['sources'][item] == stock and ring in resource['siteRings'] and
              claims[stock] == f'{biome}/{item} / {origin}' and
              witness['item'] == item and witness['origin'] == origin, 'unwitnessed inventory ' + stock)
        source = stocks[stock]
        check(source['present'] is True and source['id'] == patch+'/'+item and source['item'] == item and
              source['group'] == group and source['origin'] == origin, 'invalid snapshot stock ' + stock)
        if group == 'hosts':
            check(all(facts[k] is True for facts in (source, witness) for k in ('alive', 'bindable')), 'dead host')
        if group == 'remains':
            check(source['status'] == 'dead_remains', 'unwitnessed remains')

    parts = {part['part_id']: part for part in assembly['parts']}
    expected, material_codes = {}, {}
    prefix = 'unit_' + uid + '_'
    for role in ('core', plan['primary'], plan['secondary']):
        owner = plan['secondary'] if role == 'core' else role
        organ = recipe['organs'][owner]
        stock, join = organ['stock'], organ['join']
        cap = library['organs'][owner]
        primary = owner == plan['primary']
        shape = plan['family'] if primary else plan['mouth']
        family = library['bindings'][stocks[stock]['group']][0]
        check(cap['slot'] == ('primary' if primary else 'secondary') and cap['join'] == join and
              stock in cap['versions'][organ['version']][shape] and stock in grid[family][join]['stock'],
              'unlicensed organ ' + owner)
        name = prefix + role
        part = parts[name]
        check(part['prototype_id'] == ('core_pilot' if role == 'core' else role) and
              part['version'] == ('V1' if role == 'core' else organ['version']) and
              part['parent_part_id'] == (None if role == 'core' else prefix+'core'), 'wrong organ ' + name)
        surfaces = {stock: stock}
        if role != 'core' and join == 'adhesion' and stocks[stock]['group'] == 'remains':
            surfaces['tendon_gum'] = stock
        if role == plan['primary'] and 'sea_salt' in inventory:
            surfaces['sea_salt'] = 'sea_salt'
        for surface, supply in surfaces.items():
            expected[name, surface] = (supply, join)
        material_codes[role] = {s: library['surfaces'][s][0] for s in surfaces}

    zones = contract['layer4_material']['zones']
    for zone in zones:
        name = zone['part_id']
        item = zone['material_source_id'].split('/')[-1]
        stock = library['sources'].get(item)
        check(stock in inventory and inventory[stock] == item, f'missing stock {stock} at {name}')
        surface = zone['material_recipe_id'].removeprefix('recipe/')
        permit = expected.pop((name, surface), None)
        check(permit and permit[0] == stock, f'forbidden material {surface} at {name}')
        group = stocks[stock]['group']
        _, category, method, subtype = library['bindings'][group]
        if group == 'salvage' and permit[1] == 'adhesion':
            method, subtype = 'mineral_intergrowth', 'mineral_embedding'
        if surface == 'tendon_gum':
            subtype = 'tendon_gum'
        source_id = patch + '/' + item
        check(zone['material_source_id'] == source_id and zone['zone_id'] == name+'_'+surface and
              zone['material_recipe_id'] == 'recipe/'+surface and zone['source_category'] == category and
              zone['bond_type'] == method and zone['bond_subtype'] == subtype and
              zone['formation_evidence'] == f'{source_id}: {stock} {method}/{subtype}' and
              zone['seam_geometry_or_mask_id'] == f'seam/{name}/{surface}' and
              zone['pbr']['normal']['source_3d_or_height_id'] == 'pilot/high/'+name, 'formation mismatch ' + name)
    check(not expected and len(parts) == len(assembly['parts']) == len(material_codes), 'incomplete source coverage')
    check(entry['bindings'].keys() == material_codes.keys(), 'wrong binding set')
    for role, codes in material_codes.items():
        binding = entry['bindings'][role]
        owner = plan['secondary'] if role == 'core' else role
        check(binding['id'] == prefix+role and binding['materials'] == codes and
              binding['stock'] == recipe['organs'][owner]['stock'], 'invalid packed binding ' + role)
    return len(zones)


def audit_release(entries):
    fixtures = ROOT/'compiler/fixtures'
    originals = {e['recipe']['id']: e for e in load(fixtures/'roster_15_recipes.json')}
    library = load(fixtures/'roster_materials.json')
    catalog = load(fixtures/'biomes_and_crystal_lifecycle.schema.json')['x-catalog']['biomes']
    grid = load(fixtures/'organ_and_material_taxonomy.schema.json')['x-taxonomy']['grid']
    failures, zones = [], 0
    for entry in entries:
        uid = entry['recipe']['id']
        try:
            check(uid in originals, 'duplicate or unknown release member')
            zones += verify_sources(entry, originals.pop(uid), catalog, library, grid)
        except (ValueError, KeyError, TypeError, AttributeError) as error:
            failures.append(dict(id=uid, category='contract', reason=str(error)))
    for uid in originals:
        failures.append(dict(id=uid, category='contract', reason='missing release member'))
    return dict(units=len(entries), zones=zones, failures=failures)


def source_check():
    edges,implementations,_,hits = local_graph()
    deps = sorted(closure(edges,'roster_parametric'))
    check('pilot_texel_bake' in deps,'missing bake dependency')
    check({'roster_craft_geometry','roster_retopology','roster_craft_finish','craft_relief'}<=set(deps),'missing sculpt/response stage')
    hi,lo='roster_craft_geometry','roster_retopology'
    check(not closure(edges,hi)&closure(edges,lo),'shared construction path')
    check(not set(implementations[hi])&set(implementations[lo]),'duplicate generator')
    sources = [ROOT/'roster.html', ROOT/'roster_codex.html', ASSETS/'roster_manifest.json', ATLAS/'assemblies.json']
    for glob in ('src/*.js','src/*.css','compiler/*.mjs','compiler/fixtures/*.json'):
        sources.extend(ROOT.glob(glob))
    for f in sources:
        hits += reject_source(f.read_text(encoding='utf8'),str(f))
    forbidden = ['reef_clasp','frost_cistern','ruin_hijack','filter_lips','storm_well']
    forbidden.extend(e['recipe']['id'] for e in load(ROOT/'compiler/fixtures/roster_15_recipes.json'))
    check('roster_crystals' in deps,'missing crystal generation')
    for module in ['roster_parametric',hi,lo,'roster_craft_finish','craft_relief','roster_crystals']:
        script = (ROOT/f'tools/{module}.py').read_text(encoding='utf8')
        check(not any(k in script for k in forbidden),'unit-specific geometry or finish')
    for path in ['compiler/fixtures/craft_profiles.json','src/roster_app.js','src/roster_rig.js']:
        script=(ROOT/path).read_text(encoding='utf8')
        check(not any(k in script for k in forbidden),'unit-specific process')
    shader=(ROOT/'src/mrt3_pixel_engine.js').read_text(encoding='utf8')
    check('unit.type' not in shader,'identity-selected shading')
    original = load(OUT/'roster_legacy_hashes.json')
    changed = [f for f,h in original.items() if hashlib.sha256((ROOT/f).read_bytes()).hexdigest()!=h]
    # Re-export the original sampler and limits, without changing a single expression.
    sampler = 'verify/pilot_performance.mjs'
    if sampler in changed:
        body = (ROOT/sampler).read_bytes()
        for definition in (b'const LIMITS', b'function summaries', b'function continuity'):
            body = body.replace(b'export '+definition, definition)
        check(hashlib.sha256(body).hexdigest()==original[sampler], 'performance implementation changed')
        changed.remove(sampler)
    return dict(hits=hits,python=deps,sources=len(sources),baseline=len(original)-1,changed=changed)


def geometry(mesh,info,binding,names,reference):
    check(len(mesh)==info['triangle_count'] and info['high_triangles']>len(mesh),'high/low count')
    check(np.isfinite(mesh).all(),'nonfinite mesh')
    vertices=mesh[:,:,:3]
    edges=vertices[:,1:]-vertices[:,0:1]
    check(np.min(np.linalg.norm(np.cross(edges[:,0],edges[:,1]),axis=1))>1e-6,'zero area')
    parent=len(reference['low'][1])
    check(np.array_equal(vertices[:parent],reference['low'][0].astype('<f4')[reference['low'][1]]),'retopology mismatch')
    check(np.ptp(vertices,axis=(0,1)).min()>=4,'thin part')
    check(np.array_equal(mesh[:parent,:,12],np.repeat(np.array(reference['face_bones'])[:,None],3,axis=1)),'rig binding')
    actual=set(mesh[:,:,12].ravel())
    expected={names.index(x) for x in binding['bones']}
    check(actual-{0} == expected,'missing or undeclared driver')
    if 0 in actual:
        check(vertices[mesh[:,:,12]==0][:,2].min()==5.5,'missing plug')


def material(mesh,ref,binding,textures):
    codes=mesh[:,:,13]
    check(set(codes.ravel())==set(binding['materials'].values()),'incorrect zone identities')
    check((codes==np.array(ref['face_materials'])[:,None]).all(),'material binding')
    result={}
    for surface,code in binding['materials'].items():
        key=binding['id']+'/'+surface+'/'+str(code)
        result[key]=check_zone(key,code,mesh[codes[:,0]==code],textures)
    enforce(result)
    uv=mesh[:,:,10:12].mean(axis=1)
    albedo=textures['albedo']
    h,w=albedo.shape[:2]
    pixels=albedo[((1-uv[:,1])*h).astype(int),(uv[:,0]*w).astype(int)]
    check(np.ptp(pixels.astype(int),axis=0).max()>2 and pixels.mean()<245,'flat or saturated albedo')
    return result


def gum_controls(mesh,ref,binding,textures):
    """Inject after loading the indexed buffer, never write into the published atlas."""
    failures=[]
    wrong=mesh.copy()
    selected=wrong[:,0,13]==20
    wrong[selected,:,13]=next(n for n in binding['materials'].values() if n!=20)
    try:
        material(wrong,ref,binding,textures)
    except ValueError as error:
        failures.append(str(error))
    rough=textures['roughness']
    uv=mesh[selected][0,:,10:12].mean(axis=0)
    h,w=rough.shape
    bad=rough.copy()
    bad[int((1-uv[1])*h),int(uv[0]*w)]=0
    try:
        material(mesh,ref,binding,{**textures,'roughness':bad})
    except ValueError as error:
        failures.append(str(error))
    check(len(failures)==2 and 'face:' in failures[1],'gum controls unexpectedly accepted')
    return failures


def main():
    # The same preflight runs on the published file and on adversarial copies via stdin.
    # Do not even load the compiler bridge before this check passes.
    isolated = sys.argv[1:] == ['--sources-only']
    entries = json.load(sys.stdin.buffer) if isolated else load(ATLAS/'assemblies.json')
    audit = audit_release(entries)
    if isolated or audit['failures']:
        print(json.dumps(audit))
        return int(bool(audit['failures']))
    from roster_parametric import compiled, sculpt
    receipt = source_check()
    receipt['release'] = audit
    manifest=load(ASSETS/'roster_manifest.json')
    expected=compiled('--baked')
    check(len(entries)==len(expected)>0,'empty or truncated assemblies')
    textures={k:np.asarray(Image.open(ASSETS/v['file'])) for k,v in manifest['textures'].items()}
    allowed=np.zeros(textures['ao'].shape,dtype=bool)
    vb=(ATLAS/'vertices.bin').read_bytes()
    ib=(ATLAS/'indices.bin').read_bytes()
    rows,failures=[],[]
    for entry,truth in zip(entries,expected):
        uid=truth['recipe']['id']
        stage='contract'
        try:
            check(entry==truth,'compiler/packed assembly mismatch')
            zones=entry['contract']['layer4_material']['zones']
            bindings=entry['bindings']
            refs=sculpt(entry['bodyPlan'],bindings,manifest['bone_order'])
            stage='geometry'
            total=0
            results={}
            controls=[]
            cuts=[]
            for part in bindings.values():
                stage='geometry'
                name=part['id']
                info=manifest['parts'][name]
                verts=np.frombuffer(vb,'<f4',14*info['vertex_count'],info['vertex_byte_offset']).reshape(-1,14)
                idx=np.frombuffer(ib,'<u2',3*info['triangle_count'],info['index_byte_offset'])
                mesh=verts[idx].reshape(-1,3,14)
                geometry(mesh,info,part,manifest['bone_order'],refs[name])
                total+=len(mesh)
                parent=len(refs[name]['low'][1])
                cuts.extend(read_cuts(mesh,info,part,parent,entry,manifest['bone_order'],textures,allowed))
                # Every face after the complete host is now independently accounted for.
                mesh=mesh[:parent]
                stage='material'
                results.update(material(mesh,refs[name],part,textures))
                if 'tendon_gum' in part['materials']:
                    controls.extend(gum_controls(mesh,refs[name],part,textures))
            check(len(results)==len(zones),'zone count mismatch')
            stage='geometry'
            check(350<=total<=750,'triangle budget')
            rows.append(dict(id=uid,tris=total,zones=results,d11=receipt['hits'],controls=controls,crystals=cuts,
                face=sum(r['face']['outside'] for r in results.values()),
                interior=sum(r['interior']['outside'] for r in results.values())))
        except (IndexError,ValueError,KeyError,TypeError) as exc:
            failures.append(dict(id=uid,category=stage,reason=str(exc)))
    if textures['emissive'][~allowed].any():
        failures.append(dict(id='atlas',category='material',reason='undeclared emitting texel'))
    (OUT/'roster_results.json').write_text(json.dumps(dict(source=receipt,rows=rows,failures=failures),indent=2))
    print(json.dumps(dict(source=receipt,passed=len(rows),failures=failures)))
    return int(bool(failures or receipt['hits'] or receipt['changed']))


if __name__=='__main__':
    sys.exit(main())

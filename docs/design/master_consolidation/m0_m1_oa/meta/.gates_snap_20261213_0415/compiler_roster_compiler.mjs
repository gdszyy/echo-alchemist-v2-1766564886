import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import {
  valid, recipeSchema, contractSchema, biomeSchema, makePart, makeZone, mottle, transform,
  environment, deriveSnapshot, organMotion, deriveArticulations, rosterPermissions, validateContract, CLIP_DURATION, MOTION_LIMITS,
} from './ecology_compiler.mjs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url)));
const library = read('./fixtures/roster_materials.json');
const {rules} = read('./fixtures/craft_profiles.json');
const taxonomy = recipeSchema['x-taxonomy'];
export const roster = read('./fixtures/roster_15_recipes.json');
const meshPath = new URL('../assets/roster_manifest.json', import.meta.url);

function sourceInventory({ biome, inventory, recipe, witness }) {
  const site = biomeSchema['x-catalog'].biomes[biome];
  assert.equal(taxonomy.pressure[recipe.environment.pressure].typicalBiome, biome, 'unsubstantiated pressure');
  assert.deepEqual(Object.keys(inventory).sort(), Object.keys(recipe.environment.localStock).sort(), 'stock keys');
  const result = {};
  for (const [stock,item] of Object.entries(inventory)) {
    const group = Object.keys(site.resources).find(g => site.resources[g][item]);
    const origin=site.resources[group]?.[item]?.origin;
    assert(group && library.sources[item] === stock && recipe.environment.localStock[stock]===biome+'/'+item+' / '+origin,
      'stock provenance: '+stock+'/'+item);
    assert.deepEqual(witness[stock],{item,origin,group,...(group==='hosts'?{alive:true,bindable:true}:{})},'invalid inventory witness');
    result[stock] = {group,item};
  }
  for (const {stock,join,contact} of Object.values(recipe.organs)) {
    const [family] = library.bindings[result[stock].group];
    assert(taxonomy.grid[family][join].stock.includes(stock), 'unavailable joint '+stock+'/'+join);
    const interfaceName={adhesion:'上部背榫 · 贴合沉积',parasitism:'上部背榫 · 进入滤缘活褶',assembly:'前支座 · 围束卡接'};
    assert.equal(contact,interfaceName[join]+' · '+inventory[stock],'unwitnessed contact');
    if (join==='parasitism') assert(witness[stock].alive && witness[stock].bindable && recipe.strategy==='mutual','requires live resident host');
  }
  // Neither a metal conductor nor the presence of a resident host certifies an incoming supply.
  if (['hijack','parasitism'].includes(recipe.strategy)) {
    const donor=witness.active_vein;
    assert(donor?.origin==='external' && donor.alive && donor.connected && donor.upstream && donor.netInflow,
      'external parasite requires connected living donor');
  }
  return result;
}

const surfaceChannels=['albedo','roughness','normal','ao'];
const crystalChannels=[...surfaceChannels,'emissive'];

// D4 authorizes the facet program only. A host's normal finish never inherits it.
function responseChannels(partId,rule,allowed,anchor) {
  const channels=rule.channels;
  const expected=anchor && rule===anchor && partId===anchor.partId ? crystalChannels : surfaceChannels;
  assert(Array.isArray(channels) && channels.length===expected.length &&
    new Set(channels).size===expected.length && channels.every(c=>allowed.includes(c) && expected.includes(c)),
    'forbidden response channel: '+partId);
}

function bindAnchor(entry,bindings) {
  const a=entry.crystalAnchor;
  if (a===undefined) return;
  const parts=[bindings[entry.bodyPlan.primary],bindings[entry.bodyPlan.secondary]];
  const host=parts.find(p=>p.id===a?.partId);
  assert(host,'crystal requires an existing non-core organ');
  responseChannels(host.id,a,crystalChannels,a);
  assert(Number.isFinite(a.baseline) && a.baseline>=.8 && a.baseline<=.95 &&
    Number.isFinite(a.pulseHz) && a.pulseHz>=.25 && a.pulseHz<=.5,'invalid crystal envelope');
  assert(Array.isArray(a.crystals) && a.crystals.length>=1 && a.crystals.length<=5 &&
    a.crystals.filter(c=>c.role==='primary').length===1,'crystal requires one primary');
  const vector=v=>Array.isArray(v) && v.length===3 && v.every(Number.isFinite);
  for (const c of a.crystals) {
    assert(['primary','secondary','guide'].includes(c.role) && ['shard','cluster','ring','lattice'].includes(c.form),
      'invalid crystal role or form');
    assert(vector(c.socket) && vector(c.axis) && Math.hypot(...c.axis)>.99 && host.bones.includes(c.bone),
      'invalid crystal socket or driver');
    assert(vector(c.hue) && c.hue.every(x=>x>=0 && x<=1) && Math.max(...c.hue)===1,'invalid crystal hue');
    if (c.glass!==undefined) {
      assert(Array.isArray(c.glass) && c.glass.length===2 && c.glass.every(Number.isFinite) &&
        c.glass[0]>0 && c.glass[0]<=1 && c.glass[1]>=1 && c.glass[1]<=4,'invalid glass reflectance');
    }
    assert(Number.isFinite(c.sizePx59) && c.sizePx59>=2 && c.sizePx59<=6 &&
      [8,10,12,14,16].includes(c.tris),'invalid crystal cut');
  }
  return a;
}

function bindCraft(materials, requested, partId) {
  assert.deepEqual(Object.keys(requested??{}).sort(),Object.keys(materials).sort(),'missing craft region');
  return Object.fromEntries(Object.entries(materials).map(([surface,code])=>{
    const allowed=library.responses[surface], specs=requested[surface];
    assert(Array.isArray(specs) && specs.length && new Set(specs.map(s=>s.profile)).size===specs.length,'missing or duplicate craft');
    return [code,specs.map(spec=>{
      const rule=rules[spec.profile];
      assert(rule && allowed.profiles.includes(spec.profile),'incompatible finish '+surface);
      assert.deepEqual(Object.keys(spec).sort(),['direction','exposure','profile','protect','strength'],'invalid craft source');
      assert(['axial','radial','circumference'].includes(spec.direction) && ['exposed','sheltered'].includes(spec.exposure) &&
        Number.isFinite(spec.strength) && spec.strength>0 && spec.strength<=1,'invalid finish parameters');
      assert(Array.isArray(spec.protect) && rule.protect.every(s=>spec.protect.includes(s)) &&
        spec.protect.every(s=>rule.protect.includes(s)||rule.regions.includes(s)),'unprotected socket');
      responseChannels(partId,rule,allowed.channels);
      return {...rule,...spec,strength:rule.strength*spec.strength};
    })];
  }));
}

function checkPlan(plan, organs) {
  if (plan.stance) {
    const {forward,taper,bias,shade,patina=0}=plan.stance;
    assert([1,-1].includes(forward) && [taper,bias,shade,patina].every(Number.isFinite) &&
      patina>=0 && patina<=.6 &&
      taper>=0 && taper+Math.abs(bias)<.6 && shade>=0 && shade<=.7,'invalid strike stance');
  }
  assert(['vault','fan','cups','pincers','sail','plates','drums','spire','arch','comb','hoop'].includes(plan.family));
  if (plan.family==='hoop') {
    assert(plan.count===1 && plan.girth>=2 && plan.girth<plan.length/3 && plan.arc>=25 && plan.arc<=55,
      'invalid load ring or closed aperture');
  }
  if (plan.cant!==undefined) assert(plan.family==='cups' && plan.count===1 && Math.abs(plan.cant)<=1);
  assert(['tube','hook','pouch','drum','beak','slit'].includes(plan.mouth));
  assert.equal(plan.radii.length,3);
  assert(plan.radii.every(n => n >= 5 && n <= 18));
  assert(Number.isInteger(plan.count) && plan.count >= 1 && plan.count <= 8);
  assert(Number.isInteger(plan.plinth) && plan.plinth >= 0 && plan.plinth < 5);
  for (const key of ['stagger','lean','hookRise','sweep']) {
    if (key in plan) assert(Number.isFinite(plan[key]) && plan[key]>=0 && plan[key]<=1,'invalid '+key);
  }
  for (const [k,lo,hi] of [['exposure',.1,1],['deposit',0,1],['girth',1,9],['length',4,30],['arc',0,85],['anchor',2,4]]) {
    assert(Number.isFinite(plan[k]) && plan[k]>=lo && plan[k]<=hi, 'invalid plan parameter '+k);
  }
  assert.deepEqual([plan.primary,plan.secondary].sort(),Object.keys(organs).sort(), 'unrepresented organ');
}

export function compileEntry(entry, manifest = null) {
  const {recipe:r, biome, bodyPlan:plan} = entry;
  assert(valid(recipeSchema,r,recipeSchema), 'recipe schema rejected');
  checkPlan(plan,r.organs);
  if (['cups','drums'].includes(plan.family)) {
    assert(['membrane','blind','through','valved'].includes(plan.cavity),'invalid bore');
    assert((plan.cavity==='valved')===(plan.primary==='exchange'),'inlet requires paired valves');
  }
  assert.deepEqual(Object.keys(entry.craft??{}).sort(),['core',plan.primary,plan.secondary].sort(),'missing organ finish');
  const profile=entry.pixelProfile;
  assert.deepEqual(Object.keys(profile).sort(),['cavity','cold','edge','groups','ink','metal','primary','secondary']);
  assert(Object.values(profile).every(x=>Number.isFinite(x)&&x>0&&x<=1),'invalid light response');
  assert(Math.abs(profile.primary+profile.secondary+profile.cold-1)<1e-6,'invalid three-tone allocation');
  const decks=['ring_outer','ring_coast','ring_alpha','ring_beta','ring_core'];
  assert.equal(decks[plan.plinth],r.environment.ring,'unmatched deck environment');
  const seed = r.variation.seed;
  const snapshot = deriveSnapshot({id:['roster',biome,r.environment.ring,seed].join('/'), ring:r.environment.ring,
    biome, seed, inventory:sourceInventory(entry)});
  const authority = {snapshot, permissions:rosterPermissions(r,plan)};
  const key = 'unit_'+r.id+'_';
  const contract = structuredClone(contractSchema.examples[0]);
  contract.layer1_environment = environment(snapshot);
  contract.layer2_strategy = {ecological_niche:r.interaction.selection, lineage_id:r.lineage,
    survival_strategies:[r.strategy], body_plan_id:'roster/body/'+plan.family, energy_source_id:'metabolism/'+r.lineage,
    decision_rule_id:'roster/rules/'+r.strategy, strategy_reason:r.interaction.counterplay};
  const parts = [], zones = [], sockets = {}, bindings = {};
  const core = key+'core';
  const joint = [0,0,19];
  for (const role of ['core',plan.primary,plan.secondary]) {
    const isRoot = role === 'core';
    const organ = r.organs[isRoot ? plan.secondary : role];
    const {stock,join} = organ;
    const id = key+role;
    const bones = isRoot ? ['spine_core'] : Object.values(organMotion(role,join)).flat();
    const part = makePart([id,isRoot?null:core,isRoot?'core_pilot':role,isRoot?'V1':organ.version,bones[0],role],r);
    if (manifest) {
      const mesh = manifest.parts[id];
      assert(mesh && mesh.triangle_count>0, 'missing mesh '+id);
      part.geometry.triangle_count = mesh.triangle_count;
    }
    part.plug_local = transform(isRoot?[0,0,5.5]:joint);
    if (!isRoot) {
      const dorsal=role===plan.primary;
      const span=dorsal ? (plan.count>1?3:2) : 3;
      sockets[id]={parent:core,connector:role,socket_local:transform(joint),
        bearing:{span,offset:dorsal?-1:1,depth:2}};
    }
    parts.push(part);
    const materials = {};
    function add(surface, supply) {
      const source = snapshot.stocks[supply];
      const [,category,method,subtype] = library.bindings[source.group];
      const gum = surface === 'tendon_gum';
      const embedded = source.group === 'salvage' && join==='adhesion';
      const zone = makeZone([id,supply,embedded?'mineral_intergrowth':method,
        gum?'tendon_gum':embedded?'mineral_embedding':subtype],zones.length,snapshot);
      zone.source_category = category;
      zone.material_recipe_id = 'recipe/'+surface;
      zone.zone_id = id+'_'+surface;
      zone.seam_geometry_or_mask_id = 'seam/'+id+'/'+surface;
      zones.push(zone);
      materials[surface] = library.surfaces[surface][0];
    }
    add(stock,stock);
    if (!isRoot && join==='adhesion' && snapshot.stocks[stock].group==='remains') add('tendon_gum',stock);
    if (role===plan.primary && snapshot.stocks.sea_salt) add('sea_salt','sea_salt');
    if (role===plan.primary && ['drums','arch','pincers','sail'].includes(plan.family)) {
      bones.push('mount_arm_l','mount_arm_r');
    }
    if (role===plan.primary && plan.family==='plates') bones.push('mount_crown');
    if (role===plan.primary && plan.cavity==='valved') bones.push('mount_back','mount_crown');
    bindings[role] = {id,stock,bones,materials,craft:bindCraft(materials,entry.craft[role],id)};
    const sections=Object.values(bindings[role].craft).flat().filter(rule=>rule.section);
    if (sections.length) {
      const {section}=sections[0];
      assert(sections.length===1 && role===plan.primary && section.families.includes(plan.family),'incompatible section');
      const extent=(section.count-1)*section.spacing/2+Math.abs(section.offset);
      assert(Number.isInteger(section.count) && section.count>=1 && section.count<=6 && extent<.5 &&
        section.spacing>0 && section.spacing*section.count<=1 && Math.abs(section.offset)<.1 &&
        section.waist>0 && section.waist<.5,'invalid section dimensions');
      bindings[role].section=section;
    }
  }
  contract.layer3_assembly = {assembly_id:r.id,kit_version:'roster_1',grammar_version:'loft_1',parts};
  contract.layer4_material = {material_library_version:'roster_1',zones};
  const {phase,...variation} = mottle(seed,Object.keys(bindings),r.variation.target);
  for (const [k,value] of Object.entries(variation)) assert.equal(r.variation[k],value,'L5 replay '+k);
  contract.layer5_variation = {individual_seed_u32:seed,prng_version:'fnv1a32_xorshift32_v1',
    max_scale_delta:0,max_side_asymmetry_delta:0,max_weathering_delta:0,max_cluster_count_delta:0,
    mottle_phase:phase,protected_silhouette_id:'mask/'+r.id+'/silhouette',minimum_silhouette_iou:.9,
    forbidden_pixel_mask_id:'mask/'+r.id+'/forbidden'};
  contract.rig.plinth.plinth_mesh_id = 'mesh/plinth_1x1';
  for (const [name,bone] of Object.entries(contract.rig.bones)) {
    bone.rest_local = transform(name==='spine_core'?joint:[0,0,0]);
  }
  const clips = deriveArticulations(r);
  for (const [state,duration_ms] of Object.entries(CLIP_DURATION)) {
    Object.assign(contract.rig.animation[state],MOTION_LIMITS,{duration_ms,driven_bones:['spine_core',...(clips[state]??[])]});
    const clip=contract.rig.animation[state];
    clip.driven_bones=[...new Set([...clip.driven_bones,...bindings[plan.primary].bones])];
  }
  validateContract(contract,sockets,{recipe:r,hasActivePower:false,authority});
  const crystalAnchor=bindAnchor(entry,bindings);
  return {recipe:r, bodyPlan:plan, snapshot, sockets, bindings, contract,
    ...(crystalAnchor ? {crystalAnchor} : {}),pixelProfile:{...profile,emission:Boolean(crystalAnchor)}};
}

export function compileRoster(entries, manifest) {
  const errors=[], ids=new Set(), results=[];
  for (const entry of entries) {
    const id=entry.recipe.id;
    try {
      assert(!ids.has(id),'duplicate id');
      ids.add(id);
      results.push(compileEntry(entry,manifest));
    } catch (error) {errors.push({id,category:'contract',reason:error.message});}
  }
  if (errors.length) throw Error(JSON.stringify(errors));
  assert(results.length,'empty roster');
  return results;
}

function axes({recipe:r,biome,bodyPlan:p}) {
  return [r.environment.ring+'/'+biome,r.environment.pressure,r.strategy,
    Object.keys(r.organs).sort().map(k=>k+r.organs[k].version).join('/'),
    Object.keys(r.environment.localStock).sort().join('/'),p.family,
    [p.radii,p.count,p.arc,p.length,p.girth,p.mouth].join('/')];
}

// When replaying with a new assembly name, rename its explicit foreign key too.
export function renameAssembly(entry,id) {
  const previous='unit_'+entry.recipe.id+'_';
  if (entry.crystalAnchor) {
    assert(entry.crystalAnchor.partId.startsWith(previous));
    entry.crystalAnchor.partId='unit_'+id+'_'+entry.crystalAnchor.partId.slice(previous.length);
  }
  entry.recipe.id=id;
}

function selfTest() {
  const all = compileRoster(roster);
  assert.deepEqual(all,compileRoster(roster));
  for (const [i,entry] of roster.entries()) {
    // Read order and the immediately adjacent row of the three-column sheet.
    for (const offset of [1,3]) {
      if (offset===3 && i<offset) continue;
      const prev=roster[(i+roster.length-offset)%roster.length].pixelProfile;
      const differences=Object.keys(prev).filter(k=>Math.abs(prev[k]-entry.pixelProfile[k])>=.15-1e-6);
      assert(differences.length>=2,'indistinguishable neighbours '+entry.recipe.id);
    }
  }
  for (const {snapshot,recipe} of all) {
    const {ring,biome}=snapshot;
    const opts={ring,biome,seed:recipe.variation.seed,windowSteps:24};
    const site=deriveSnapshot(opts);
    assert.deepEqual(site,deriveSnapshot(opts));
    assert.notDeepEqual(site.observations,deriveSnapshot({...opts,seed:opts.seed+1}).observations);
    for (const stock of Object.keys(snapshot.stocks)) assert.equal(site.stocks[stock]?.item,snapshot.stocks[stock].item);
  }
  const rings = ['outer','coast','alpha','beta','core'];
  assert.equal(all.length,20);
  for (const ring of rings) assert.equal(all.filter(e=>e.snapshot.ring==='ring_'+ring).length,4);
  let minAxes=7;
  for (const [i,left] of all.entries()) for (const right of all.slice(i+1)) {
    const a=axes(left), b=axes(right);
    minAxes=Math.min(minAxes,a.filter((v,j)=>v!==b[j]).length);
    assert(minAxes>=3,left.recipe.id+'/'+right.recipe.id);
  }
  const missing=structuredClone(roster[0]);
  delete missing.inventory[Object.keys(missing.inventory)[0]];
  assert.throws(()=>compileEntry(missing),/stock keys/);
  assert.throws(()=>deriveSnapshot({...all[0].snapshot,ring:'ring_core'}),/invalid ring/);
  assert.throws(()=>deriveSnapshot({...all[0].snapshot,windowSteps:23}),/invalid ring/);
  assert.throws(()=>deriveSnapshot({...all[0].snapshot,inventory:{invalid:{group:'patch'}}}),/unwitnessed/);
  const extra=structuredClone(roster[0]);
  renameAssembly(extra,'unregistered_replay');
  assert.equal(compileRoster([extra])[0].contract.layer3_assembly.assembly_id,extra.recipe.id);
  const plain=structuredClone(roster.find(e=>!e.crystalAnchor)??roster[0]);
  delete plain.crystalAnchor;
  const profile=plain.craft.core[plain.recipe.organs[plain.bodyPlan.secondary].stock][0].profile;
  const original=rules[profile].channels;
  try {
    rules[profile].channels=[...original,'emissive'];
    assert.throws(()=>compileEntry(plain),error=>{
      console.error('D4 negative:',error.message);
      return error.message.startsWith('forbidden response channel:');
    });
  } finally { rules[profile].channels=original; }
  const lit=roster.find(e=>e.crystalAnchor);
  if (lit) {
    const invalid=structuredClone(lit);
    invalid.crystalAnchor.channels[0]='ao';
    assert.throws(()=>compileEntry(invalid),/forbidden response channel/);
    invalid.crystalAnchor.channels=crystalChannels;
    invalid.crystalAnchor.crystals.find(c=>c.role==='primary').role='guide';
    assert.throws(()=>compileEntry(invalid),/one primary/);
  }
  const rejected={};
  for (const e of roster) {
    const role=e.bodyPlan.primary, surface=e.recipe.organs[role].stock;
    for (const [test,change] of Object.entries({
      missing:x=>delete x.craft[role],
      mismatch:x=>x.craft[role][surface][0].profile=surface==='brass'?'wet':'rivet',
      injection:x=>x.craft[role][surface][0].source='bitmap',
      contact:x=>x.recipe.organs[role].contact='unwitnessed',
      stock:x=>x.recipe.environment.localStock[surface]+=' counterfeit',
      swap:x=>[x.bodyPlan.primary,x.bodyPlan.secondary]=[x.bodyPlan.secondary,x.bodyPlan.primary],
      version:x=>x.recipe.organs[role].version='V9',
      dead:x=>x.witness[surface].alive=false,
      energy:x=>x.pixelProfile.emission=true,
      tone:x=>x.pixelProfile.cold=.998,
      origin:x=>x.witness[surface].origin='foreign',
      shape:x=>x.bodyPlan.family=x.bodyPlan.family==='fan'?'arch':'fan',
    })) {
      const clone=structuredClone(e);
      change(clone);
      assert.throws(()=>compileEntry(clone),undefined,test);
      rejected[test]=(rejected[test]??0)+1;
    }
    const {contract,sockets,snapshot,recipe,bindings}=compileEntry(e);
    const authority={snapshot,permissions:rosterPermissions(recipe,e.bodyPlan)};
    const options={recipe,hasActivePower:false,authority};
    for (const key of ['material_source_id','material_recipe_id']) {
      const clone=structuredClone(contract);
      clone.layer4_material.zones[0][key]='invalid/resource';
      assert.throws(()=>validateContract(clone,sockets,options),/roster source/);
      rejected[key]=(rejected[key]??0)+1;
    }
    const absent=structuredClone(options);
    delete absent.authority.snapshot.stocks[surface];
    assert.throws(()=>validateContract(contract,sockets,absent),/roster source missing stock/);
    rejected.missingStock=(rejected.missingStock??0)+1;
    const zones=contract.layer4_material.zones;
    const main=zones.find(z=>z.part_id===bindings[role].id && z.material_recipe_id==='recipe/'+surface);
    const salt=zones.find(z=>z.material_recipe_id==='recipe/sea_salt');
    for (const [test,donor] of [['crossOrgan',main],['saltOnCore',salt]]) {
      if (!donor) continue;
      const transplanted=structuredClone(contract);
      const core=transplanted.layer4_material.zones.find(z=>z.part_id===bindings.core.id);
      const copy=structuredClone(donor);
      copy.part_id=bindings.core.id;
      copy.zone_id=donor.zone_id.replace(donor.part_id,copy.part_id);
      copy.seam_geometry_or_mask_id=donor.seam_geometry_or_mask_id.replace(donor.part_id,copy.part_id);
      copy.pbr.normal.source_3d_or_height_id='pilot/high/'+copy.part_id;
      Object.assign(core,copy);
      assert.throws(()=>validateContract(transplanted,sockets,options),/roster source forbidden material/);
      rejected[test]=(rejected[test]??0)+1;
    }
  }
  assert(rejected.saltOnCore>0,'missing salt transplant control');
  console.log(JSON.stringify({units:all.length,minAxes,replay:true,rejected,unregistered:true}));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) selfTest();
  else {
    const baked=process.argv.includes('--baked');
    assert(!baked || existsSync(meshPath),'missing atlas');
    console.log(JSON.stringify(compileRoster(roster,baked?read(meshPath):null)));
  }
}

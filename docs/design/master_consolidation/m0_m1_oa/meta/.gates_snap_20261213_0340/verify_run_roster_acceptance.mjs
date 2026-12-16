import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { ROOT, VERIFY, servePilot, launchChrome, checkHardware, openPage } from './pilot_chrome.mjs';
import { continuity, summaries, LIMITS } from './pilot_performance.mjs';
import { readIdentity, stress } from './roster_probes.js';
import { sourceHashes, sceneLayout, grade, USABLE } from './v36_capacity_metrics.mjs';

const json = path => JSON.parse(readFileSync(join(ROOT,path),'utf8'));
const save = (file,uri)=>writeFileSync(file,Buffer.from(uri.split(',')[1],'base64'));
const fingerprints=()=>sourceHashes('verify/run_roster_acceptance.mjs');
const run = {timestamp:new Date().toISOString(),sha:fingerprints(),failures:[],cleanup:{}};
const captures = join(VERIFY,'roster_captures');
const path = join(VERIFY,'roster_metrics.json');
const write = ()=>writeFileSync(path,JSON.stringify(run,null,2)+'\n');
let browser, server, page, ids=[];
let category='contract';

function resources(manifest) {
  const files=new Set(['roster.html','src/roster_app.js','src/roster_rig.js','src/mrt3_pixel_engine.js',
    'src/plinth_rig_animator.js','verify/roster_probes.js','assets/roster_manifest.json','assets/roster/assemblies.json',
    'compiler/fixtures/unit_lore.json','src/roster.css']);
  for (const channel of Object.values(manifest.textures)) files.add('assets/'+channel.file);
  for (const style of Object.values(manifest.plinth_materials)) {
    for (const ref of Object.values(style)) if (typeof ref==='string' && ref.endsWith('.png')) files.add('assets/'+ref);
  }
  for (const mesh of Object.values({...manifest.parts,...manifest.plinths})) {
    for (const key of ['vertices','indices']) files.add('assets/'+mesh[key]);
  }
  for (const file of files) assert(!/\.\.|art[_]masters|mvp[_]procgen[_]v2/i.test(file),'invalid dependency '+file);
  return files;
}

function verifyNetwork(observed) {
  return {errors:observed.console.length,external:observed.external.length,
    failures:observed.failures.length,webgl:observed.gl.length};
}

try {
  const gate=spawnSync('python',['-B','-X','utf8','verify/roster_gates.py'],{cwd:ROOT,encoding:'utf8'});
  if (gate.status!==0) {
    if (gate.stdout?.trim().startsWith('{')) run.failures.push(...JSON.parse(gate.stdout).failures);
    throw Error(gate.stderr+gate.stdout);
  }
  const results=json('verify/roster_results.json');
  ids=results.rows.map(unit=>unit.id);
  const allowed=resources(json('assets/roster_manifest.json'));
  run.source=results.source;
  run.resources=[...allowed];
  mkdirSync(captures,{recursive:true});
  server=await servePilot(allowed);
  run.origin=server.origin;
  browser=await launchChrome();
  category='perf';
  const open=async cpu=>{
    const p=await openPage(browser,server.origin,{width:390,height:844,dpr:2,cpu,mobile:true});
    await p.goto('/roster.html?verify');
    run.hardware=await checkHardware(browser,p);
    if (cpu===1) await p.evaluate("import('./verify/roster_probes.js').then(m=>{window.probes=m})");
    return p;
  };
  page=await open(4);
  // No extra HTTP resources or diagnostic geometry in the measured page.
  const sample=await page.evaluate(`(() => { ${readIdentity} return (${stress})(pilot); })()`);
  save(join(VERIFY,'shot_v36_roster'+ids.length+'_stress.png'),sample.image);
  delete sample.image;
  const errors=Number(sample.glError!==0)+Object.values(verifyNetwork(page.observed)).reduce((a,b)=>a+b,0);
  const summary={...summaries(sample.frames),longFrames:sample.frames.filter(f=>f.intervalMs>USABLE.longOverMs).length};
  Object.assign(summary,grade(summary,errors));
  run.performance={...sample,summary,case:'C2',n:ids.length,throttle:4,cpuThrottle:4,limits:LIMITS,usableLimits:USABLE,network:page.observed};
  Object.assign(run.performance,await page.evaluate(`(${sceneLayout})(pilot.engine)`));
  assert.deepEqual(run.sha,fingerprints(),'source drift during capture');
  assert(!page.observed.requests.some(url=>url.startsWith(server.origin+'/verify/')));
  console.log('G6',summary,verifyNetwork(page.observed));
  write();
  continuity(sample.frames);
  assert.equal(ids.length,20);
  if (!summary.usable) run.failures.push({ids,category,reason:'180-frame delivery budget',summary});
  assert.deepEqual(sample.ids,ids);
  assert.equal(new Set(ids).size,ids.length);
  assert(sample.owners.every(n=>n>0) && sample.atlas===6 && sample.marbles===30 && sample.lights===8);
  assert.deepEqual([sample.width,sample.height,sample.dpr,...sample.css],[390,844,2,390,844]);
  assert.deepEqual(sample.logical,[390,844]);
  assert.deepEqual(sample.canvasCss,[390,844]);
  assert(sample.backend==='mrt3' && sample.bars===ids.length && sample.plinths===ids.length &&
    sample.last.overlayInstances===ids.length+30 && sample.hud.includes('FPS'));
  sample.hot=await page.evaluate('pilot.engine.setScene(pilot.actors,pilot.engine.marbles)');
  assert(!sample.cold.cacheHit && sample.hot.cacheHit && sample.cold.indexCount===sample.hot.indexCount);
  if (summary.avgFPS<LIMITS.fps || summary.cpuMaxMs>LIMITS.cpuMaxMs || summary.drawCallsPeak>LIMITS.drawCalls ||
      sample.glError || Object.values(verifyNetwork(page.observed)).some(Boolean)) {
    run.failures.push({ids,category,reason:'shared scene',summary});
  }
  const screenshot=await page.send('Page.captureScreenshot',{format:'png',fromSurface:true});
  writeFileSync(join(VERIFY,'shot_v36_roster'+ids.length+'_stress_ui.png'),Buffer.from(screenshot.data,'base64'));
  await page.close();
  category='geometry';
  page=await open(1);
  run.rig=await page.evaluate('probes.rigTest(pilot)',180000);
  run.failures.push(...run.rig.failures);
  assert.deepEqual(run.rig.rows.map(row=>row.id),ids);
  assert.equal(run.rig.checks.oneSided,ids.length*2);
  assert(Math.max(...run.rig.rows.map(row=>row.shift))<=2.893078,'roster displacement increased');
  assert(run.rig.rows.slice(15).every(row=>row.action.shift<=2.8),'new action exceeds 2.8 px');
  for (const row of run.rig.rows) {
    if (row.frames!==468 || row.bands!==936 || row.leaks || row.gait || Object.keys(row.states).length!==6) {
      run.failures.push({id:row.id,category,reason:'rig or bearing failure'});
    }
  }
  run.masks={};
  for (const [i,id] of ids.entries()) {
    const native=await page.evaluate('probes.picture(pilot,'+i+',1)');
    save(join(captures,id+'.png'),native.image);
    run.masks[id]=native.mask;
    const detail=await page.evaluate('probes.picture(pilot,'+i+',7)');
    save(join(captures,id+'_detail.png'),detail.image);
  }
  const sets=ids.map(id=>new Set(run.masks[id]));
  const pairs=[];
  run.matrix=sets.map((a,i)=>sets.map((b,j)=>{
    const overlap=[...a].filter(x=>b.has(x)).length;
    const iou=overlap/(a.size+b.size-overlap);
    if (i<j) pairs.push({a:ids[i],b:ids[j],iou});
    return iou;
  }));
  pairs.sort((a,b)=>b.iou-a.iou);
  run.similarity={count:pairs.length,closest:pairs[0],mean:pairs.reduce((sum,v)=>sum+v.iou,0)/pairs.length};
  console.log('silhouette',run.similarity);
  for (const pair of pairs.filter(p=>p.iou>.8)) run.failures.push({category,reason:'IoU above 0.80',...pair});
  if (run.similarity.mean>.60) run.failures.push({category,ids,reason:'IoU mean above 0.60'});
  run.visualNetwork=page.observed;
  assert(!Object.values(verifyNetwork(page.observed)).some(Boolean),JSON.stringify(page.observed));
  assert.equal(await page.evaluate('pilot.engine.gl.getError()'),0);
} catch (error) {
  run.failures.push({ids,category,reason:error.stack});
} finally {
  for (const [key,handle] of Object.entries({page,browser,server})) {
    try { await handle?.close(); run.cleanup[key]=true; }
    catch (error) {run.failures.push({category,reason:key+' cleanup: '+error.message});}
  }
  run.passed=!run.failures.length;
  write();
  if (!run.passed) {
    console.error(JSON.stringify(run.failures));
    process.exitCode=1;
  }
}

// Read the shipping VAO and G-buffer. Neither off nor on has a different scene key.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {ROOT,VERIFY,servePilot,launchChrome,openPage,checkHardware} from './pilot_chrome.mjs';
import {sourceHashes} from './v36_capacity_metrics.mjs';

const directory=join(VERIFY,'v36_p15_captures');
mkdirSync(directory,{recursive:true});
const read=p=>readFileSync(join(ROOT,p));
const json=p=>JSON.parse(read(p));
const manifest=json('assets/roster_manifest.json');
const fingerprint=()=>sourceHashes('verify/v36_p15_crystal.mjs','assets/roster/vertices.bin','assets/roster/indices.bin',
  'compiler/fixtures/roster_15_recipes.json',...Object.values(manifest.textures).map(t=>'assets/'+t.file));
const proof={sha:fingerprint(),rows:[],failures:[],cleanup:{}};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

function acquire(i) {
  const {engine:e,actors}=pilot;
  const source=actors[i];
  const u={...source,x:0,y:0,showHp:false,crystalTime:0};
  const {gl}=e;
  const body=(1<<e.ownerBits)+1;
  u.animator.fixed=u.animator.sample('idle_breathe',0);
  e.setResolution(59,59,59);
  e.camera=[0,-10];
  e.zoom=1;
  e.light=0;
  e.setScene([u]);
  function dataUrl(bytes) {
    let raw='';
    for (let p=0;p<bytes.length;p+=16384) raw+=String.fromCharCode(...bytes.subarray(p,p+16384));
    return btoa(raw);
  }
  function readBuffer(buffer) {
    gl.bindBuffer(gl.COPY_READ_BUFFER,buffer);
    const bytes=new Uint8Array(gl.getBufferParameter(gl.COPY_READ_BUFFER,gl.BUFFER_SIZE));
    gl.getBufferSubData(gl.COPY_READ_BUFFER,0,bytes);
    gl.bindBuffer(gl.COPY_READ_BUFFER,null);
    return dataUrl(bytes);
  }
  function pixels(attachment) {
    if (attachment!==undefined) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,e.g3.fbo);
      gl.readBuffer(gl.COLOR_ATTACHMENT0+attachment);
    }
    const buf=new Uint8Array(59*59*4);
    gl.readPixels(0,0,59,59,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
    const result=new Uint8Array(buf.length);
    for(let y=0;y<59;y++) result.set(buf.subarray((58-y)*236,(59-y)*236),236*y);
    return result;
  }
  function view(mode,dt=0) {
    e.channel=mode;
    e.render(dt);
    return e.canvas.toDataURL('image/png');
  }
  function sample(off) {
    // The sole override is the existing emission permission. All other inputs are fixed.
    u.pixelProfile=off ? {...source.pixelProfile,emission:false} : source.pixelProfile;
    const image=view('final');
    const count=e.indexCount;
    const vbo=readBuffer(e.vbo),ebo=readBuffer(e.ebo);
    const state=Array.from(e.stateData.slice(0,32));
    const bones=Array.from(e.boneData.slice(0,132));
    const finalRt=pixels(2);
    const albedo=view('albedo');
    const rt=pixels(2);
    const normal=pixels(1);
    const albedoMetal=pixels(0);
    view('silhouette_59px');
    const silhouette=pixels();
    view('depth');
    const depth=pixels();
    view('material_zone');
    const tags=pixels(0);
    const mask=[],crystal=[],lit=[],encoded=[];
    for(let j=0;j<3481;j++) {
      const p=j*4;
      if (finalRt[p+3]!==rt[p+3] || finalRt[p]!==rt[p] ||
          finalRt[p+1]!==rt[p+1] || finalRt[p+2]!==rt[p+2]) throw Error('albedo vs final RT mismatch');
      if(rt[p+3]===body && silhouette[p]===0 && depth[p]>0) {
        mask.push(j);
        if(tags[p]===26) crystal.push(j);
      }
      const rgb=Array.from(rt.subarray(p,p+3));
      const max=Math.max(...rgb);
      if(max) encoded.push([j,...rgb]);
      if(max/255>.02) lit.push(j);
    }
    return {image,albedo,vbo,ebo,count,state,bones,mask,lit,encoded,crystal,
      rt2:dataUrl(rt),silhouette:dataUrl(silhouette),tags:dataUrl(tags),
      depth:dataUrl(depth),id:dataUrl(rt.filter((_,k)=>k%4===3)),
      normal:dataUrl(normal),base:dataUrl(albedoMetal)};
  }
  const images={};
  const frames=[];
  const step=1/(16*u.crystalAnchor.pulseHz);
  const phases={};
  for(let j=0;j<=16;j++) {
    const image=view('final',j ? step : 0);
    const phase=j/16;
    images['phase'+j]=image;
    frames.push({phase,pulse:e.stateData[13]});
    if (j===0 || j===8) {
      const label=j===0?'rest':'peak';
      phases[label]=sample(false);
      if (j===8) phases.off=sample(true);
      u.pixelProfile=source.pixelProfile;
    }
  }
  // Use the actual HP overlay. A ten-pixel apron accommodates the lower rail
  // without cropping the upper jaw or changing the native projection.
  e.setResolution(59,69,59);
  e.camera=[0,-5];
  u.showHp=true;
  u.crystalTime=0;
  images.restUI=view('final');
  images.peakUI=view('final',8*step);
  u.showHp=false;
  e.setResolution(59*7,59*7,59);
  e.camera=[0,-10];
  e.zoom=7;
  u.pixelProfile={...source.pixelProfile,emission:false};
  images.offDetail=view('final');
  u.pixelProfile=source.pixelProfile;
  images.peakDetail=view('final');
  return {id:source.entry.recipe.id,parts:u.parts,phases,frames,images,error:gl.getError()};
}

function geometry(label,snapshot,parts) {
  const vbo=Buffer.from(snapshot.vbo,'base64'),ebo=Buffer.from(snapshot.ebo,'base64');
  const vertices=[],indices=[];
  let start=0, index=0;
  const segments=[];
  for (const {id,category} of parts) {
    const spec=manifest.parts[id]??manifest.plinths[id.replace(/^plinth_/,'')];
    const {vertex_byte_offset:v=0,index_byte_offset:k=0,vertex_count:n,triangle_count:m}=spec;
    const raw=read('assets/'+spec.vertices).subarray(v,v+n*56);
    const ib=read('assets/'+spec.indices).subarray(k,k+m*6);
    const gpu=Buffer.alloc(n*56);
    const bodyPart=Boolean(manifest.parts[id]);
    assert.equal(category,bodyPart?1:2);
    for (let j=0;j<n;j++) {
      const pos=(j+start)*60;
      vbo.copy(gpu,j*56,pos,pos+56);
      // One subject at index zero in the 20-slot runtime (six owner bits).
      assert.equal(vbo.readFloatLE(pos+56),bodyPart?65:129,'G-C1 incorrect packed identity '+id);
    }
    assert(gpu.equals(raw),'G-C1 uploaded vertices differ from vertices.bin: '+id);
    for (let j=0;j<m*3;j++) assert.equal(ebo.readUInt32LE((index+j)*4),start+ib.readUInt16LE(j*2));
    start+=n;
    index+=m*3;
    if (manifest.parts[id]) {
      vertices.push(raw);
      indices.push(ib);
      segments.push({id,offset:v,bytes:raw.length,sha256:hash(raw)});
    }
  }
  assert.equal(start*60,vbo.length);
  assert.equal(index*4,ebo.length);
  assert.equal(index,snapshot.count);
  writeFileSync(join(directory,label+'.vbo'),vbo);
  writeFileSync(join(directory,label+'.ebo'),ebo);
  return {segments,vertices:Buffer.concat(vertices).length/56,triangles:Buffer.concat(indices).length/6,
    verticesBin:hash(Buffer.concat(vertices)),indicesBin:hash(Buffer.concat(indices)),gpuVbo:hash(vbo),gpuEbo:hash(ebo)};
}

function check(result) {
  const {id,images,parts,phases}=result;
  for (const [mode,s] of Object.entries(phases)) {
    const label='v36_'+id+'_'+mode;
    s.geometry=geometry(label,s,parts);
    delete s.vbo; delete s.ebo;
    for(const k of ['depth','id','base','normal','rt2','silhouette','tags']) {
      const bytes=Buffer.from(s[k],'base64');
      writeFileSync(join(directory,label+'.'+k),bytes);
      s[k]=hash(bytes);
    }
    images[mode]=s.image;
    images[mode+'Albedo']=s.albedo;
    delete s.image; delete s.albedo;
    s.ratio=s.lit.length/s.mask.length;
  }
  for (const [k,image] of Object.entries(images)) {
    writeFileSync(join(directory,'v36_'+id+'_'+k+'.png'),Buffer.from(image.split(',')[1],'base64'));
  }
  delete result.images;
  const {rest,peak,off}=phases;
  assert.equal(result.error,0);
  assert.equal(off.state[13],0);
  assert.equal(off.encoded.length,0);
  assert(peak.mask.length && peak.crystal.length && peak.lit.length && rest.encoded.length,'empty observation');
  assert.deepEqual(rest.crystal,rest.encoded.map(([p])=>p),'dormant crystal in the idle pose');
  for (const lit of [rest,peak]) {
    assert.deepEqual(lit.geometry,off.geometry,'G-C1 geometry changed');
    assert.deepEqual(lit.bones,off.bones,'pulse moved a joint');
    assert.deepEqual(lit.state.with(13,0),off.state);
    for (const channel of ['mask','depth','id','normal','base','crystal','silhouette','tags']) {
      assert.deepEqual(lit[channel],off[channel],'G-C2 changed '+channel);
    }
    assert(lit.encoded.every(([p])=>lit.crystal.includes(p)),'emitting non-crystal fragment');
    assert(lit.ratio<=.12,'G-C3 >12%');
  }
  // At quarter intensity a guide can be nonzero but below the separate 0.02 area cutoff.
  assert.deepEqual(peak.crystal,peak.encoded.map(([p])=>p),'peak does not expose all crystal facets');
  console.log(id,peak.geometry.triangles,peak.geometry.vertices,peak.geometry.verticesBin,
    'ID/depth identical, rest/peak/body',rest.lit.length,peak.lit.length,peak.mask.length);
}

let browser,page,server;
try {
  const resources=new Set(json('verify/roster_metrics.json').resources);
  server=await servePilot(resources);
  proof.server={pid:process.pid,origin:server.origin};
  browser=await launchChrome();
  page=await openPage(browser,server.origin,{width:390,height:844,dpr:2,cpu:1,mobile:true});
  await page.goto('/roster.html?verify');
  proof.hardware=await checkHardware(browser,page);
  const entries=json('assets/roster/assemblies.json');
  const declared=entries.flatMap((entry,i)=>entry.crystalAnchor?[i]:[]);
  assert(declared.length>0);
  for (const index of declared) {
    const row=await page.evaluate('('+acquire+')('+index+')',90000);
    proof.rows.push(row);
    assert.equal(row.id,entries[index].recipe.id);
    check(row);
  }
  proof.network=page.observed;
  for (const key of ['console','gl','external','failures']) assert.equal(page.observed[key].length,0);
  assert.deepEqual(proof.sha,fingerprint());
} catch(e) {
  console.error(e.message);
  proof.failures.push(e.stack);
  process.exitCode=1;
} finally {
  for (const [name,resource] of Object.entries({page,browser,server})) {
    try {await resource?.close(); proof.cleanup[name]=true;}
    catch(e) {proof.failures.push(e.message);process.exitCode=1;}
  }
  writeFileSync(join(VERIFY,'v36_p15_crystal.json'),JSON.stringify(proof,null,2)+'\n');
}

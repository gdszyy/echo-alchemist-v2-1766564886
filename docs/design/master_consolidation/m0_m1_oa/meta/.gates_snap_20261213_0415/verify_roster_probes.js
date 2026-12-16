import { BONE_PARENT_INDICES, ANIMATION_STATES, rotationAround } from '../src/plinth_rig_animator.js';

function require(condition,reason) {
  if (!condition) throw Error(reason);
}

function joint(m) {
  return [m[2]*19+m[3],m[6]*19+m[7],m[10]*19+m[11]];
}

const identity=rotationAround([0,0,0],0,0,0);
function checkPose(pose,row) {
  const {matrices}=pose;
  require(matrices.length===11 && pose.lift===0,'unexpected joint or lift');
  for (const [bone,m] of matrices.entries()) {
    const parent=matrices[BONE_PARENT_INDICES[bone]] || identity;
    if (bone===0 || bone===10) {
      const deviation=Math.max(...m.map((v,j)=>Math.abs(v-identity[j])));
      row.gait=Math.max(row.gait || 0,deviation);
      require(deviation===0,'ground gait');
    }
    const local=new Float64Array(12);
    for (let r=0;r<3;r++) for (let c=0;c<3;c++) for (let a=0;a<3;a++) {
      local[4*r+c]+=parent[4*a+r]*m[4*a+c];
    }
    for (const rot of [m,local]) {
      const degrees=x=>Math.abs(x*180/Math.PI);
      const pitch=degrees(Math.atan2(rot[9],rot[10]));
      const yaw=degrees(Math.atan2(-rot[8],Math.hypot(rot[0],rot[4])));
      const roll=degrees(Math.atan2(rot[4],rot[0]));
      require(pitch<=8 && yaw<=6 && roll<=8,'angle exceeded at bone '+bone);
      row.pitch=Math.max(row.pitch,pitch);
      row.roll=Math.max(row.roll,roll);
      row.yaw=Math.max(row.yaw,yaw);
    }
    const world=joint(m);
    for (const base of [parent,identity]) {
      const at=joint(base);
      const distance=Math.hypot(...world.map((v,i)=>v-at[i]));
      require(distance<=3,'translation exceeded at bone '+bone);
      row.shift=Math.max(row.shift,distance);
    }
  }
}

export function readIdentity(e) {
  const {gl,width,height}=e;
  const data=new Uint8Array(width*height*4);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,e.g3.fbo);
  gl.readBuffer(gl.COLOR_ATTACHMENT2);
  gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
  return (x,y)=>data[4*((height-y-1)*width+x)+3];
}

function bandLeaks(index,locations,parent,child,bits) {
  // The load-bearing band is fixed by the socket, never derived from visible contact.
  require(index+1 < (1<<bits),'owner out of range');
  const expected=(1<<bits)|(index+1);
  let leaks=0;
  for (const [x,y] of locations) {
    if (parent(x,y)!==expected || child(x,y)!==expected) leaks++;
  }
  return leaks;
}

function control(action) {
  try {action();} catch (error) {return error.message;}
  throw Error('negative control accepted');
}

export function rigTest({engine:e,actors}) {
  const rows=actors.map(unit=>({id:unit.entry.recipe.id,pitch:0,roll:0,yaw:0,shift:0,
    frames:0,leaks:0,bands:0,samples:0,states:{},gait:0,action:{pitch:0,roll:0,yaw:0,shift:0,gait:0},
    idle:{pitch:0,roll:0,yaw:0,shift:0,gait:0,leaks:0}}));
  const checks={};
  const groups=Math.ceil(actors.length/3);
  e.setResolution(3*59,groups*59,59);
  const sockets=[];
  const layers=[1,2,3].map(partIndex=>actors.map((unit,i)=>{
    const x=i%3*59+29,y=Math.floor(i/3)*59+29;
    sockets[i]=unit.parts.slice(2).map(part=>{
      const {bearing,socket_local}=unit.entry.sockets[part.id];
      const [u,v,h]=socket_local.translation;
      const points=[];
      for (let dx=-bearing.span;dx<=bearing.span;dx++) {
        for (let j=0;j<bearing.depth;j++) {
          const dy=bearing.offset-Math.sign(bearing.offset)*j;
          points.push([x+u+dx,y+Math.round(10+v-h*.55)+dy]);
        }
      }
      require(points.length>=10,'empty load strip');
      return points;
    });
    return {...unit,x:x+.5-e.width/2,y:y+.5-e.height/2+10,showHp:false,parts:[unit.parts[partIndex]]};
  }));
  const failures=new Map();
  for (const state of ANIMATION_STATES) {
    for (let frame=0;frame<78;frame++) {
      for (const [i,unit] of actors.entries()) {
        const row=rows[i];
        const pose=unit.animator.sample(state,frame/77);
        unit.animator.fixed=pose;
        try {
          checkPose(pose,row);
          if (state==='idle_breathe') checkPose(pose,row.idle);
          else checkPose(pose,row.action);
          row.frames++;
          row.states[state]=(row.states[state]??0)+1;
        } catch (error) {failures.set(row.id,error.message);}
      }
      const [core,...organs]=layers.map(layer=>{
        e.setScene(layer);
        e.render(0);
        return readIdentity(e);
      });
      for (const [i,row] of rows.entries()) {
        for (const [organ,child] of organs.entries()) {
          const loc=sockets[i][organ];
          const leaks=bandLeaks(i,loc,core,child,e.ownerBits);
          row.samples+=loc.length;
          row.leaks+=leaks;
          if (state==='idle_breathe') row.idle.leaks+=leaks;
          row.bands++;
          if (leaks && !failures.has(row.id)) failures.set(row.id,state+' frame '+frame+' socket '+organ+' leaks '+leaks);
        }
      }
      if (!checks.oneSided) {
        const pose=structuredClone(actors[0].animator.fixed);
        pose.matrices[1]=rotationAround([0,0,19],10,0,0);
        checks.pitch=control(()=>checkPose(pose,{}));
        pose.matrices[0][3]=1;
        checks.gait=control(()=>checkPose(pose,{}));
        checks.oneSided=0;
        for (const [i,pair] of sockets.entries()) for (const [j,loc] of pair.entries()) {
          const [x0,y0]=loc.at(-1);
          const cut=(x,y)=>x===x0 && y===y0?((2<<e.ownerBits)|(i+1)):organs[j](x,y);
          require(bandLeaks(i,loc,core,cut,e.ownerBits)===1,'one-sided gap control '+i+'/'+j);
          checks.oneSided++;
        }
      }
    }
  }
  return {rows,checks,failures:[...failures].map(([id,reason])=>({id,category:'geometry',reason}))};
}

export function picture({engine:e,actors},index,zoom) {
  const unit=actors[index];
  unit.animator.fixed=unit.animator.sample('idle_breathe',0);
  if (e.width!==59*zoom) e.setResolution(59*zoom,59*zoom,59);
  e.zoom=zoom;
  e.camera=[0,-10];
  e.setScene([{...unit,x:0,y:0,showHp:false}]);
  e.render(0);
  const image=e.canvas.toDataURL('image/png');
  if (zoom!==1) return {image};
  const read=readIdentity(e);
  const mask=[];
  for (let y=0;y<59;y++) for (let x=0;x<59;x++) if (read(x,y)===(1<<e.ownerBits)+1) mask.push(y*59+x);
  require(mask.length>0,'empty silhouette '+unit.entry.recipe.id);
  require(mask.every(i=>i>=59 && i<59*58 && i%59!==0 && i%59!==58),'clipped '+unit.entry.recipe.id);
  return {image,mask};
}

export function stress(pilot, traceHeap=false) {
  const {engine:e,actors}=pilot;
  const ids=actors.map(unit=>unit.entry.recipe.id);
  const frames=[];
  const samples=180;
  const warmup=90;
  return new Promise((resolve,reject)=>{
    let previous, count=0;
    function tick(t) {
      // Sample at entry, before timing frame(t), so a between-frame drop stays visible.
      const usedJSHeapSize=traceHeap ? performance.memory?.usedJSHeapSize ?? null : null;
      const start=performance.now();
      const stats=pilot.frame(t);
      const cpuMs=performance.now()-start;
      if (count++>=warmup) {
        frames.push({rafTimestamp:t,intervalMs:t-previous,cpuMs,renderCpuMs:stats.cpuMs,drawCalls:stats.drawCalls});
        if (traceHeap) frames.at(-1).usedJSHeapSize=usedJSHeapSize;
      }
      previous=t;
      if (frames.length<samples) return requestAnimationFrame(tick);
      const last=e.stats;
      if (![last.shadowCalls,last.geometryCalls,last.lightCalls,last.overlayCalls].every(v=>v>0)) {
        reject(Error('incomplete frame passes'));
        return;
      }
      const read=readIdentity(e);
      const owners=Array(ids.length).fill(0);
      for (let y=0;y<e.height;y++) for (let x=0;x<e.width;x++) {
        const id=read(x,y);
        if (id>>e.ownerBits===1) owners[(id&((1<<e.ownerBits)-1))-1]++;
      }
      const rect=e.canvas.getBoundingClientRect();
      resolve({ids,owners,frames,marbles:e.marbles.length,lights:Math.min(8,e.marbles.length),last,
        bars:actors.filter(unit=>unit.showHp).length,backend:e.backend,
        plinths:actors.filter(unit=>unit.parts.some(p=>p.category===2)).length,
        hud:document.querySelector('output').textContent,canvasCss:[rect.width,rect.height],
        logical:[e.gl.drawingBufferWidth,e.gl.drawingBufferHeight],cold:pilot.assembly,
        width:e.width,height:e.height,dpr:devicePixelRatio,css:[innerWidth,innerHeight],
        atlas:e.activeAtlas.length,glError:e.gl.getError(),image:e.canvas.toDataURL('image/png')});
    }
    requestAnimationFrame(tick);
  });
}

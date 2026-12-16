import { loadPilotAssets, Mrt3PixelEngine } from './mrt3_pixel_engine.js';
import { OrganRig } from './roster_rig.js';

const started = performance.now();
const manual = new URLSearchParams(location.search).has('verify');

export function actor(entry,index) {
  const pixelProfile=entry.pixelProfile ?? entry.pixel;
  const anchor=entry.crystalAnchor;
  if (!pixelProfile || pixelProfile.emission!==Boolean(anchor) || entry.type || pixelProfile.type) {
    throw Error('roster requires a material profile, not an identity override');
  }
  const {bodyPlan:p, bindings:b} = entry;
  if (anchor && ![b[p.primary].id,b[p.secondary].id].includes(anchor.partId)) {
    throw Error('Crystal host is not an organ of this assembly');
  }
  // Stagger neighbouring rows without changing the authored cycle duration.
  const phase=(.035+index*.38196601125)%1;
  const animator = new OrganRig(entry,phase*entry.contract.rig.animation.idle_breathe.duration_ms/1000);
  return {
    entry,animator,type:'roster',pixelProfile,crystalAnchor:anchor,crystalTime:0,
    x:(index%3-1)*104,y:(Math.floor(index/3)-2)*104,
    hp:.49+(index%5)*.12,plinthStyle:p.plinth,showHp:true,
    parts:[{id:'plinth_1x1',category:2},...[b.core,b[p.primary],b[p.secondary]].map(o=>({id:o.id,category:1}))],
  };
}

export async function loadRoster() {
  const [assets,recipes,lore] = await Promise.all([
    loadPilotAssets(new URL('../assets/roster_manifest.json',import.meta.url)),
    fetch(new URL('../assets/roster/assemblies.json',import.meta.url)).then(response=>response.json()),
    fetch(new URL('../compiler/fixtures/unit_lore.json',import.meta.url)).then(response=>response.json()),
  ]);
  const entries = new Map(lore.units.map(unit=>[unit.id,unit]));
  const actors = recipes.map(actor);
  const groups = lore.rings.map(({ring})=>actors.filter(a=>a.entry.recipe.environment.ring===ring));
  for (const [row,group] of groups.entries()) {
    for (const [col,unit] of group.entries()) {
      unit.x=(col-(group.length-1)/2)*Math.min(104,372/group.length);
      unit.y=(row-(groups.length-1)/2)*104;
    }
  }
  for (const unit of actors) {
    unit.lore=entries.get(unit.entry.recipe.id);
    if (!unit.lore) throw Error('Missing guide entry '+unit.entry.recipe.id);
  }
  return {assets,actors,lore};
}

// Both pages halt the simulation clock as well as the renderer. A pause never
// accumulates elapsed seconds to be applied as a jump on the first frame back.
export function playback(button,ui,render) {
  let request=0, previous=null;
  function tick(now) {
    const dt=previous===null ? 0 : Math.min(.1,(now-previous)/1000);
    previous=now;
    render(dt);
    request=requestAnimationFrame(tick);
  }
  function setPlaying(on) {
    cancelAnimationFrame(request);
    previous=null;
    request=on ? requestAnimationFrame(tick) : 0;
    button.textContent=on ? ui.pause : ui.resume;
    button.dataset.playing=String(on);
  }
  button.onclick=()=>setPlaying(!request);
  setPlaying(true);
  return {pause:()=>setPlaying(false),resume:()=>setPlaying(true)};
}

async function mount() {
  const sheet=document.createElement('link');
  sheet.rel='stylesheet';
  sheet.href=new URL('./roster.css',import.meta.url);
  document.head.append(sheet);
  const error=document.getElementById('error');
  document.body.className='live-roster';
  const board=document.createElement('div');
  board.className='live-board';
  board.innerHTML=`<canvas></canvas>
    <div class="collection"><h1></h1><div class="live-links">
      <a href="./roster_codex.html"></a><button type="button"></button>
    </div><p></p></div>
    <div class="specimens"></div>
    <div class="foot"><a href="./roster_codex.html#rings"></a><a href="./index.html?view=inspector"></a></div>
    <div class="readout"><span></span><output aria-live="off"></output></div>`;
  document.body.replaceChildren(board,error);
  const {assets,actors:catalog,lore:{ui}}=await loadRoster();
  const params=new URLSearchParams(location.search);
  const instanceCount=Number(params.get('capacity'));
  const dense=[15,20,30,35,40,50].includes(instanceCount);
  // Historical capacity controls replay the 15 original species, not new releases.
  const controls=catalog.slice(0,15);
  const actors=dense ? Array.from({length:instanceCount},(_,i)=>{
    const unit=actor(controls[i%controls.length].entry,i);
    unit.x=(i%5-2)*76;
    unit.y=(Math.floor(i/5)-(instanceCount/5-1)/2)*78+6;
    return unit;
  }) : catalog;
  if (dense) board.classList.add('capacity');
  const canvas=board.querySelector('canvas');
  document.title=ui.live;
  board.querySelector('h1').textContent=ui.live;
  board.querySelector('.collection p').textContent=ui.inspect;
  board.querySelector('.readout span').textContent=ui.liveTag;
  canvas.setAttribute('aria-label',ui.live);
  board.querySelector('.live-links a').textContent=ui.guide;
  board.querySelector('.foot a').textContent=ui.rings;
  board.querySelector('.foot a:last-child').textContent=ui.inspector;
  for (const unit of catalog) {
    const link=document.createElement('a');
    link.href='./roster_codex.html#'+unit.lore.id;
    link.style.left=(50+100*unit.x/390)+'%';
    link.style.top=(50+100*unit.y/844)+'%';
    link.textContent=unit.lore.display;
    board.querySelector('.specimens').append(link);
  }
  // Diagnostic control: same 15 actors, but compile and upload 50 slots.
  const capacity=manual && dense && params.get('slots')==='50' ? 50 : actors.length;
  const engine = new Mrt3PixelEngine(canvas,assets,{width:390,height:844,capacity});
  const marbles = Array.from({length:30},(_,i)=>({x:0,y:0,z:9+(i%5),size:4+i%3}));
  const assembly = engine.setScene(actors,marbles);
  engine.camera=[0,0];
  engine.zoom=1;
  engine.channel='final';
  const hud = document.querySelector('output');
  const reading=document.createTextNode('');
  hud.append(reading);
  let last = null, hudStart=0, count=0, clock=0;
  // @perf-impact: one actor table, one atlas, no per-unit passes in combat.
  function frame(t) {
    const dt=last===null ? 0 : Math.min(.1,(t-last)/1000);
    last=t;
    for (let i=0;i<marbles.length;i++) {
      marbles[i].x=169*Math.sin(t*.0012+i*1.75);
      marbles[i].y=307*Math.cos(t*.0009+i*.73);
    }
    const stats=engine.render(dt);
    count++;
    if (t-hudStart>=500) {
      reading.data = actors.length+ui.count+'  ·  '+Math.round(1000*count/(t-hudStart))+' FPS  ·  '+
        stats.cpuMs.toFixed(2)+' ms  ·  '+stats.drawCalls+ui.draws;
      count=0;
      hudStart=t;
    }
    return stats;
  }
  frame(0);
  const button=board.querySelector('button');
  const control=playback(button,ui,dt=>{ clock+=dt*1000; frame(clock); });
  if (manual) control.pause();
  window.pilot = {engine,actors,frame,assembly,...control,startup:{firstFrameMs:performance.now()-started}};
}

export function startRoster() {
  mount().catch(error=>{
    const panel=document.getElementById('error');
    panel.hidden=false;
    panel.textContent=error.stack;
  });
}

if (document.body.hasAttribute('data-roster')) startRoster();

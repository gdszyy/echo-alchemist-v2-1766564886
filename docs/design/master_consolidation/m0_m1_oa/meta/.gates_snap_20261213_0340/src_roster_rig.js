import { BONE_NAMES, BONE_PARENT_INDICES, ANIMATION_STATES, multiply, rotationAround } from './plinth_rig_animator.js';

// Socket-relative hinges. Gains are two-degree steps per unit of the existing
// breath curve, not translations. The neck and paired cups share one bone each.
const IDLE_HINGES = {
  hoop: {offset:[0,2,-2], gains:[3.8,2.4,1.5], phase:3/24},
  sideCup: {offset:[-2,3,-1], gains:[2.5,-3.3,4.2], phase:12/24},
  terrace: {offset:[2,3,-2], gains:[-3.7,2.7,3.7], phase:17/24},
  vault: {offset:[2,4,-4], gains:[4.4,3.2,4.3], phase:1/24},
  fan: {offset:[0,1,-2], gains:[3.6,2.4,4.5], phase:4/24},
  twin: {offset:[2,1,-2], gains:[2,2.7,4.2], phase:7/24},
  cup: {offset:[0,4,-3], gains:[-4.3,3.2,4.4], phase:10/24},
  spire: {offset:[1.5,2,-2], gains:[3.4,3.1,4.1], phase:15/24},
  comb: {offset:[2,2,-3], gains:[3.9,2.9,4.6], phase:20/24},
};

function idleHinge(plan) {
  if (plan.family==='vault' && plan.primary==='mantle') return IDLE_HINGES.terrace;
  if (plan.family==='cups' && plan.cant) return IDLE_HINGES.sideCup;
  if (plan.family==='vault' && plan.primary!=='barrier_shell') return null;
  if (plan.family==='cups' && plan.cavity==='blind') return plan.count>1 ? IDLE_HINGES.twin : IDLE_HINGES.cup;
  return IDLE_HINGES[plan.family];
}

function makePose(entry,state,level,hinge) {
  const plan=entry.bodyPlan;
  const resting=state==='idle_breathe';
  const closing=state==='collapse_dormant';
  const paired=plan.primary==='exchange'||plan.family==='drums'||plan.family==='hoop';
  const inward=['arch','pincers'].includes(plan.family);
  const {driven_bones: driven} = entry.contract.rig.animation[state];
  const pivot = entry.sockets[entry.bindings[entry.bodyPlan.primary].id].socket_local.translation;
  const matrices = [];
  const amplitude = 2*Math.round(level*3);
  for (const [index,bone] of BONE_NAMES.entries()) {
    const active = driven.includes(bone);
    const side = bone.endsWith('_l') ? 1 : bone.endsWith('_r') ? -1 : 0;
    const pitch = active && index!==1 && !side ? (bone==='mount_chest'?-1:1)*amplitude : 0;
    const jaw=side && active && bone.includes('_arm_');
    const alternate=jaw && paired && !closing;
    const pad=plan.cavity==='valved' && (bone==='mount_back'||bone==='mount_crown');
    const sealed=plan.cavity==='valved' && closing && jaw;
    const crown=bone==='mount_crown';
    const vane=active && plan.family==='sail' && (jaw || crown);
    const layer=active && plan.family==='plates' && (bone==='mount_back'||crown);
    const valve=alternate && plan.cavity==='valved';
    const stow=closing && active && !paired && index!==1;
    let angle=pad ? 0 : alternate ? side*amplitude : pitch;
    let yaw=0;
    let roll=jaw&&!alternate&&!sealed ? side*amplitude : 0;
    if (stow) {
      // Recoil splays the extremities. On interruption they fold toward the hub.
      roll=jaw ? -side*amplitude : 0;
    } else if (layer) {
      angle=crown ? -amplitude : amplitude;
      yaw=crown ? amplitude : -amplitude;
      roll=crown ? -amplitude : amplitude;
    } else if (vane) {
      angle=jaw ? -amplitude : amplitude;
      yaw=crown ? amplitude : side*amplitude;
    } else if (valve) {
      roll=-amplitude;
    } else if (jaw && inward && plan.sweep) {
      yaw=side*2*Math.round(level*2);
    }
    // A rigid fan, cup or bundle tips about its socket, not the floor.
    if (resting && active && !paired && (crown || bone==='mount_back') &&
        ['cups','fan','spire','comb'].includes(plan.family)) roll=amplitude;
    // A forward-mounted roof would otherwise pitch into the rising spine
    // and appear almost stationary. Rock it gently about the same tenon.
    if (resting && plan.family==='vault' && bone==='mount_chest' &&
        entry.bindings[plan.primary].bones.includes(bone)) roll=amplitude;
    let center=pivot;
    if (hinge && active && (crown || bone==='mount_back')) {
      center=pivot.map((v,i)=>v+hinge.offset[i]);
      [angle,yaw,roll]=hinge.gains.map(gain=>2*Math.round(level*gain));
    }
    const local=rotationAround(center,angle,yaw,roll);
    if (index===1 && resting) {
      local[7]-=level*.28;
      local[11]+=level*.98;
    } else if (index===1) local[11] += level*.5;
    else if (active) {
      if (stow) {
        if (layer && crown) {
          // Slide the raised rank underneath the descending cover.
          local[3]+=level*1.45;
          local[7]+=level*.35;
          local[11]+=level*.35;
        } else {
          local[3]-=side*level*(vane ? 2.15 : 1.55);
          local[7]-=level*.95;
          local[11]+=level*.78;
        }
      } else if (layer) {
        // The two ranks scissor about the same load-bearing hub.
        const lift=crown ? -level : level;
        local[3]-=lift*1.12;
        local[7]-=lift*1.65;
        local[11]+=lift*1.43;
      } else if (vane && jaw) {
        local[3]+=side*level*2.42;
        local[7]+=level*1.1;
        local[11]-=level*.68;
      } else if (pad) {
        if (closing) {
          local[7]+=(bone==='mount_back'?-1:1)*level*2.65;
          local[11]-=level*.81;
        } else {
          local[7]+=(bone==='mount_back'?-1:1)*Math.abs(level)*1.15;
          local[11]-=Math.abs(level)*.65;
        }
      } else if (sealed) {
        local[11]+=level*.35;
      } else if (valve) {
        local[3]-=side*level*1.95;
        local[7]+=side*level*1.85;
        local[11]-=side*level*.57;
      } else if (jaw && plan.family==='hoop') {
        // The two bellows vent in turn, then tuck in together on interruption.
        local[7]+=(closing ? 1 : side)*level*1.22;
        local[11]-=(closing ? 1 : side)*level*1.26;
      } else if (alternate) {
        local[7]+=side*level*1.6;
        local[11]-=side*level*1.35;
      } else if (jaw && paired) {
        local[3]-=side*level*1.2;
        local[7]-=level*1.7;
        local[11]+=level*1.45;
      } else if (jaw && inward) {
        // Swept wrists turn into the bite instead of pulling the socket sideways.
        local[3]+=side*level*(plan.sweep ? 1.95 : 2.65);
        local[7]+=level*.4;
      } else if (plan.family==='plates' && jaw) {
        // The copper supports remain seated as the scales pass over them.
        local[3]+=side*level*.22;
      } else {
        local[3] += side*level*1.45;
        local[7] += (bone==='mount_chest'?1:-1)*level*.65;
        local[11] += level*.8;
      }
    }
    const parent = matrices[BONE_PARENT_INDICES[index]];
    matrices.push(parent ? multiply(parent,local) : local);
  }
  // @perf-impact: immutable 59px pose rows are packed once with the pose bank.
  const nativeRows=new Float32Array(BONE_NAMES.length*12);
  for (let b=0;b<matrices.length;b++) nativeRows.set(matrices[b],b*12);
  return {matrices,nativeRows,lift:0,emissiveEnabled:false};
}

const curves = {
  idle_breathe:t=>.75*Math.sin(2*Math.PI*t),
  channel_energy:t=>.75*Math.sin(2*Math.PI*t),
  telegraph_charge:t=>t,
  attack_strike:t=>Math.cos(t*Math.PI),
  hit_recoil_tilt:t=>-Math.sin(t*Math.PI),
  collapse_dormant:t=>-Math.min(1,t*2),
};

// Pivot and complete driver list form the cache key. Timing belongs to the
// actor, so equal poses can share the same immutable matrices and GPU packing.
const poseBanks = new Map();
function poseBank(entry,state) {
  const socket=entry.sockets[entry.bindings[entry.bodyPlan.primary].id];
  const hinge=state==='idle_breathe' && idleHinge(entry.bodyPlan);
  const key=[entry.bodyPlan.family,entry.bodyPlan.primary,entry.bodyPlan.cavity,hinge?.phase,Boolean(entry.bodyPlan.sweep),state,socket.socket_local.translation,
    entry.bindings[entry.bodyPlan.primary].bones,...entry.contract.rig.animation[state].driven_bones].join('/');
  if (!poseBanks.has(key)) {
    const steps=state==='idle_breathe' ? 16 : 8;
    poseBanks.set(key,Array.from({length:steps*2+1},(_,i)=>makePose(entry,state,(i-steps)/steps,hinge)));
  }
  return poseBanks.get(key);
}

export class OrganRig {
  constructor(entry,offset) {
    this.clips=entry.contract.rig.animation;
    this.idlePhase=idleHinge(entry.bodyPlan)?.phase ?? 0;
    this.time=offset;
    this.bank = Object.fromEntries(ANIMATION_STATES.map(state=>[state,poseBank(entry,state)]));
    this.state='idle_breathe';
  }
  sample(state,t) {
    const bank=this.bank[state];
    const middle=(bank.length-1)/2;
    return bank[middle+Math.round(middle*curves[state](t))];
  }
  update(dt) {
    if (this.fixed) return this.fixed;
    this.time += dt;
    const phase=this.state==='idle_breathe' ? this.idlePhase : 0;
    return this.sample(this.state,(this.time*1000/this.clips[this.state].duration_ms+phase)%1);
  }
}

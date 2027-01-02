import { MathUtils, Vector3 } from 'three';
import { bounds, boxes, clearAisle, hitBox } from './aisle-layout.mjs';

const {clamp,lerp,smoothstep}=MathUtils;
const home=2.45, maximum=6, enter=.07, leave=.19;
const available=s=>!s.replaying&&!s.patrol&&s.inspect==null&&s.station==null&&!s.hero?.command;
const followLength=h=>h.boom>enter?h.boom:h.lastBoom??home;
const overhead=2.84;
// The worktops are low enough to see over; the boards at their backs are not.
const boards=boxes.filter(b=>b.kind==='bench').map(b=>b.x1-b.x0>b.z1-b.z0?
  {...b,z1:b.z0+.33,h:2.25}:{...b,x1:b.x0+.33,h:1.92});

export function wheelMetres(event) {
  if(event.ctrlKey||event.metaKey)return 0;
  const {deltaMode,deltaY}=event;
  if(!Number.isFinite(deltaY))return 0;
  // A conventional notch is about 100 CSS pixels or three lines. Retain
  // fractional trackpad travel, but bound a single page or inertial spike.
  return clamp(deltaY*(deltaMode===1?.4/3:deltaMode===2?1.2:.004),-1.2,1.2);
}

export function toggleVisor(state) {
  if(!available(state))return false;
  const h=state.hero;
  if(state.aisle&&h) {
    if(state.visor)h.boom=h.boom>=leave?h.boom:h.lastBoom??home;
    else {
      h.lastBoom=followLength(h);
      h.boom=0;
    }
  }
  state.visor=!state.visor;
  return true;
}

export function dolly(state,deltaMetres) {
  if(!state.aisle||!state.hero||!available(state)||!Number.isFinite(deltaMetres)||!deltaMetres)return false;
  const h=state.hero;
  const start=state.visor?(h.boom<leave?h.boom:0):followLength(h);
  const next=clamp(start+deltaMetres,0,maximum);
  if(!state.visor&&start>=.45)h.lastBoom=start;
  // Accumulate tiny reversals on the visor side of the detent. Only user
  // travel crosses it; shortening the arm against a wall never does.
  if(!state.visor&&next<=enter) {
    state.visor=true;
    h.boom=0;
  } else {
    if(next>=leave)state.visor=false;
    h.boom=next;
  }
  return true;
}

// Integrate constant slew into an exponential stop, including a frame
// which straddles the knee. A reversal has no queued velocity to unwind.
function approach(from,to,dt,speed=9) {
  const gap=Math.abs(from-to);
  const fast=Math.min(dt,Math.max(0,gap/speed-1/16));
  const left=(gap-speed*fast)*Math.exp(-16*(dt-fast));
  return left<.001?to:to+Math.sign(from-to)*left;
}

function obstruction(a,b,box,r) {
  const t=hitBox(a,b,box,r);
  // Even above the cabinet itself, return ducts and cable drops fill a bank.
  if(t===Infinity||box.kind==='bank')return t;
  const top=box.h+r;
  if(lerp(a.y,b.y,t)<=top)return t;
  // A descending lens can enter through a bench top after clearing its lip.
  if(b.y>=top)return Infinity;
  const down=(a.y-top)/(a.y-b.y);
  const x=lerp(a.x,b.x,down),z=lerp(a.z,b.z,down);
  return x>box.x0-r&&x<box.x1+r&&z>box.z0-r&&z<box.z1+r?down:Infinity;
}

export function cameraReach(a,b,r,cart) {
  const edge=r+.14; // Perimeter door bars stand proud of the wall.
  let t=1;
  if(b.x<bounds.x0+edge)t=(bounds.x0+edge-a.x)/(b.x-a.x);
  if(b.x>bounds.x1-edge)t=(bounds.x1-edge-a.x)/(b.x-a.x);
  if(b.z<bounds.z0+edge)t=Math.min(t,(bounds.z0+edge-a.z)/(b.z-a.z));
  if(b.z>bounds.z1-edge)t=Math.min(t,(bounds.z1-edge-a.z)/(b.z-a.z));
  if(b.y<r)t=Math.min(t,(r-a.y)/(b.y-a.y));
  if(b.y>overhead-r)t=Math.min(t,(overhead-r-a.y)/(b.y-a.y));
  for(const box of boxes)t=Math.min(t,obstruction(a,b,box,r));
  for(const board of boards)t=Math.min(t,obstruction(a,b,board,r));
  if(cart?.active)t=Math.min(t,obstruction(a,b,cart,r));
  return t<1?Math.max(0,t-1e-6):1;
}

function endpoint(out,eye,x,z,arm,yaw,pitch) {
  // At arm's length take the sway out of the framing; at zero, sit on
  // the animated glasses. Neither the stride nor the tool steers the lens.
  const frame=Math.min(1,arm/home),back=arm*Math.cos(pitch);
  return out.set(lerp(eye.x,x,frame)-back*Math.sin(yaw),
    lerp(eye.y,Math.min(1.24,eye.y-.22),frame)-arm*Math.sin(pitch),
    lerp(eye.z,z,frame)+back*Math.cos(yaw));
}

export function createBoom(camera) {
  const root=new Vector3(),eye=new Vector3(),center=new Vector3(),trial=new Vector3();
  const seat=new Vector3(),ahead=new Vector3();
  const cart={h:1.1};
  let actor,extension,offset,body,r,lastYaw;
  const sweep=(a,b)=>cameraReach(a,b,r,cart);

  // A ray can lose metres in a single frame as it crosses the end of
  // a bank. Anticipate that edge, without predicting the look direction
  // shown to the player or relaxing the hard sweep at the current pose.
  function anticipate(h,arm,length,dt) {
    const turn=h.yaw-lastYaw;
    const angular=clamp(Math.atan2(Math.sin(turn),Math.cos(turn))/dt,-6,6);
    const vx=h.vx??0,vz=h.vz??0;
    if(Math.abs(angular)+Math.hypot(vx,vz)<.05)return length;
    const rate=Math.max(8,arm*3);
    for(let lead=1/120;lead*rate<length;lead+=1/120) {
      const x=root.x+vx*lead,z=root.z+vz*lead;
      if((vx||vz)&&!clearAisle(x,z))break;
      ahead.set(eye.x+vx*lead,eye.y,eye.z+vz*lead);
      endpoint(trial,ahead,x,z,arm,h.yaw+angular*lead,h.pitch);
      length=Math.min(length,arm*sweep(ahead,trial)+lead*rate);
    }
    return length;
  }

  return function follow(state,dt,head,visor) {
    const h=state.hero,p=state.partner;
    const snap=state.reduced||state.replaying||actor!==h;
    const requested=visor?0:followLength(h);
    const arm=snap?requested:approach(extension,requested,dt);
    const x=state.player/60,z=state.lane/60;
    const sin=Math.sin(h.yaw),cos=Math.cos(h.yaw);
    const wide=smoothstep(camera.aspect,.55,1.25);
    // Preserve a useful horizontal field in portrait, even on the valve.
    camera.fov=Math.min(110,2*Math.atan(Math.tan(65*Math.PI/360)/Math.min(1,camera.aspect))*180/Math.PI);
    camera.rotation.set(h.pitch,-h.yaw,0,'YXZ');
    // A sphere enclosing all four near corners remains conservative at
    // every pitch, including on an ultrawide screen.
    const half=camera.near*Math.tan(camera.fov*Math.PI/360);
    r=.018+Math.hypot(camera.near,half,half*camera.aspect);
    const cx=state.aisle.cart?.x??h.cartX,cz=state.aisle.cart?.z??h.cartZ;
    cart.active=Number.isFinite(cx)&&Number.isFinite(cz);
    cart.x0=cx-.48;cart.x1=cx+.48;
    cart.z0=cz-.48;cart.z1=cz+.48;
    // Work can plant the knee on the first tool tick. Limit only abrupt
    // changes relative to the boots, never the player's walking velocity.
    root.set(x,0,z);
    if(head)eye.subVectors(head,root);
    else eye.set(0,state.ponytail?1.56:1.66,0);
    const shift=eye.distanceTo(seat);
    const planting=!snap&&shift>4*dt;
    if(planting)eye.lerp(seat,1-4*dt/shift);
    if(!state.replaying)seat.copy(eye);
    eye.add(root);
    root.y=eye.y;
    eye.lerp(root,1-sweep(root,eye));

    // Leave a little travel behind the slide. At a wall normal the slide
    // changes from parallel to inward; without slack it snaps to zero.
    const slack=.085;
    endpoint(center,eye,x,z,arm+slack,h.yaw,h.pitch);
    const reach=sweep(eye,center);
    let length=reach===1?arm:Math.max(0,(arm+slack)*reach-slack);
    if(!snap&&dt>0)length=anticipate(h,arm,length,dt);
    center.lerp(eye,1-length/(arm+slack));

    // Slide the shoulder independently: a jamb beside the operator need
    // not collapse an otherwise clear view down a passage.
    // The valve is on the left of the planted knee. Ease the slide through
    // centre before the cast, so crossing shoulders never skips a jamb.
    const width=state.active==='coolant'?lerp(-.32,-.82,wide):lerp(.32,.63,wide);
    const chosen=width*(1-Math.exp(-2.2*length));
    const desired=snap?chosen:approach(offset,chosen,dt,3);
    const place=d=>trial.set(center.x+cos*d,center.y,center.z+sin*d);
    let room=desired*sweep(center,place(desired));
    if(sweep(eye,place(room))<1) {
      // The endpoint fits, but a diagonal through the corner would let
      // the player see behind the rack. Keep the visible part of the slide.
      let lo=0,hi=room;
      for(let i=0;i<8;i++) {
        const mid=(lo+hi)/2;
        if(sweep(eye,place(mid))<1)hi=mid;
        else lo=mid;
      }
      room=lo;
    }
    const lateral=room;
    place(lateral);
    // A passing coworker is not a wall. Ease over their shoulder only
    // when the lens itself would collide; keep their entire rig visible.
    if(p&&Number.isFinite(p.player)&&Number.isFinite(p.lane)) {
      const dx=trial.x-(p.servicePose?.[0]??p.player/60),dz=trial.z-(p.servicePose?.[1]??p.lane/60);
      const lift=1-smoothstep(Math.hypot(dx,dz),.29+r,.92+r);
      const top=1.86+r-.45*(p.servicePose?.[3]??0);
      trial.y+=Math.max(0,top-trial.y)*lift*smoothstep(length,0,.35);
    }
    // On release, the shoulder and rear casts can clear a jamb on different
    // frames. Ease the residual slide without ever easing through the jamb.
    const travel=trial.distanceTo(camera.position);
    const step=dt*(10+Math.hypot(h.vx??0,h.vz??0))+length*Math.abs(h.yaw-lastYaw);
    const sliding=!snap&&dt>0&&camera.position.y<overhead&&travel>step;
    if(sliding)trial.lerp(camera.position,1-step/travel);
    if(sliding)trial.lerp(eye,1-sweep(eye,trial));
    camera.position.copy(trial);
    const gap=Math.min(trial.distanceTo(eye),trial.distanceTo(head??eye));
    const visible=gap>(!snap&&body?.34:.42)&&
      (camera.position.y>eye.y+.2||Math.hypot(trial.x-x,trial.z-z)>.3);
    if(visible)camera.layers.enable(5);
    else camera.layers.disable(5);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if(!state.replaying) {
      actor=h;
      lastYaw=h.yaw;
      extension=length;
      offset=lateral;
      body=visible;
    }
    return !snap&&(planting||sliding||travel>.001||length===arm&&arm!==requested||desired!==chosen);
  };
}

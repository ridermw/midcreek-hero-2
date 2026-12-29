import { bays } from './hall.mjs';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const walkSpeed=1.48;
const motionKeys=['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyQ','KeyE'];

export function createPatrol(state,job) {
  const x=clamp(job.bay*.8-3.29,-5.95,4.55);
  return {
    x,z:2.45, yaw:Math.atan2(job.bay*.8+.4-x,2.4), pitch:-.152,
    vx:0,vz:0,distance:0,keys:new Set(),axis:[0,0],lamp:true,selected:null,
    sample:null,cycle:0,speed:0,previousInspect:state.inspect??null,
  };
}

export function steer(patrol,code,held) {
  if(!motionKeys.includes(code))return false;
  if(held)patrol.keys.add(code);
  else patrol.keys.delete(code);
  return true;
}

export function stopPatrol(patrol) {
  if(!patrol)return;
  patrol.keys.clear();
  patrol.vx=patrol.vz=0;
  patrol.axis=[0,0];
}

export function look(patrol,dx,dy) {
  patrol.yaw-=dx;
  patrol.pitch=clamp(patrol.pitch+dy,-1.19,.98);
}

// A swept observer capsule. All obstacles are in the same metres as the
// production meshes, with a small standing radius included in the bounds.
export function canStand(x,z,state,job) {
  if (x< -6.39||x>8.69||z< -2.91||z>3.16)return false;
  if(z> -1.57&&z<.72&&x> -5.19&&x<8.4)return false;
  if(z< -2.57&&x> -5.16&&x< -3.14)return false;
  if(z>2.73&&x> -4.87&&x< -3.29)return false;
  if(Math.hypot(x+5.93,z-.52)<.535)return false;
  if(Math.hypot(x-state.player/60,z-state.lane/60)<.45)return false;
  const trolley=(state.parked??state.player)/60;
  if(Math.hypot(x-trolley+.18,z-1.92)<.72)return false;
  if(job.type==='fire'&&!['clear','done'].includes(state.phase)&&
    Math.hypot(x-(job.bay*.8+.4),z-.11)<2.11)return false;
  return true;
}

export function patrolStep(state,job,dt) {
  const p=state.patrol;
  const key=name=>Number(p.keys.has(name));
  const turn=key('ArrowRight')-key('ArrowLeft');
  const tilt=key('KeyE')-key('KeyQ');
  p.yaw+=turn*1.69*dt;
  p.pitch=clamp(p.pitch+tilt*1.02*dt,-1.19,.98);
  const forward=key('KeyW')+key('ArrowUp')-key('KeyS')-key('ArrowDown')-p.axis[1];
  const right=key('KeyD')-key('KeyA')+p.axis[0];
  const pace=walkSpeed/Math.max(1,Math.hypot(forward,right));
  const sf=Math.sin(p.yaw),cf=Math.cos(p.yaw);
  const aimX=(forward*sf+right*cf)*pace;
  const aimZ=(right*sf-forward*cf)*pace;
  const start=p.distance;
  // Split hitches at corners so diagonal motion slides along the equipment.
  for(let remaining=dt;remaining>0;) {
    const tick=Math.min(1/120,remaining);
    remaining-=tick;
    const drag=1-Math.exp(-tick*(state.reduced?75:(forward||right)?9.6:13));
    p.vx+=(aimX-p.vx)*drag;
    p.vz+=(aimZ-p.vz)*drag;
    const dx=p.vx*tick,dz=p.vz*tick;
    const x=p.x,z=p.z;
    if(canStand(x+dx,z,state,job))p.x+=dx;
    else p.vx=0;
    if(canStand(p.x,z+dz,state,job))p.z+=dz;
    else p.vz=0;
    p.distance+=Math.hypot(p.x-x,p.z-z);
  }
  p.speed=clamp((p.distance-start)/Math.max(dt,.001)/walkSpeed,0,1);
  p.cycle=p.distance/1.36*2*Math.PI;
  const offset=job.bay*.8+.4-p.x;
  state.soundDistance=Math.hypot(offset,p.z);
  state.soundPan=clamp((offset*cf-p.z*sf)/Math.max(.6,state.soundDistance),-1,1);
  p.front=(offset*sf+p.z*cf)/Math.max(.6,state.soundDistance);
  p.occluded=p.z<-.1;
  if(p.sample==null&&p.z>0&&cf>.065) {
    const span=p.z/cf;
    const bay=Math.floor((p.x+span*sf)/.8);
    const y=1.605+Math.tan(p.pitch)*span;
    p.selected=span<=7.4 && y>=.04 && y<=2.21 && bays.includes(bay)?bay:null;
  } else if(p.sample==null)p.selected=null;
  return p.speed>.01 || Boolean(turn||tilt||p.keys.size||p.axis[0]||p.axis[1]);
}

export function resetPatrol(state,job) {
  const p=createPatrol(state,job);
  if(!canStand(p.x,p.z,state,job)) {
    p.x=clamp(job.bay*.8+3.4,-3.6,7.39);
    if(!canStand(p.x,p.z,state,job))p.x=6.68;
    p.yaw=Math.atan2(job.bay*.8+.4-p.x,p.z);
  }
  state.patrol=p;
}

export function pointAt(patrol,bay) {
  patrol.yaw=Math.atan2((bay+.5)*.8-patrol.x,patrol.z);
  patrol.pitch=-Math.atan2(.54,Math.max(.01,Math.hypot(patrol.z,(bay+.5)*.8-patrol.x)));
  patrol.selected=bay;
}

export function patrolView(camera,state,time) {
  const p=state.patrol;
  const gait=state.reduced?0:p.speed;
  const sway=Math.sin(p.cycle)*gait;
  const rise=.019*gait*Math.cos(2*p.cycle)+.0025*Math.sin(time*2.03);
  camera.position.set(p.x+.018*sway*Math.cos(p.yaw),1.605+rise,p.z+.018*sway*Math.sin(p.yaw));
  camera.rotation.set(p.pitch+.002*gait*Math.sin(p.cycle*2),-p.yaw,-.005*sway,'YXZ');
  camera.fov=(camera.aspect<.83?73:60)/state.zoom;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

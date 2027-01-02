import { bays } from './hall.mjs';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const walkSpeed=1.48;
const motionKeys=['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyQ','KeyE'];

export function createPatrol(state,job) {
  const alarm=job.bay*.8+.4,z=2.45;
  // Prefer looking down the row, but give the surveyor a clear first stride
  // even when the crew or their parked kit is directly in the approach.
  let x,clear=-1;
  for(const offset of [-3.69,3.69,-2.3,2.3,-4.84,4.84,-1.48,1.48]) {
    const from=clamp(alarm+offset,-5.95,8.21);
    const span=Math.hypot(alarm-from,z);
    let run=0;
    while(run<2.04&&canStand(from+(alarm-from)*run/span,z*(1-run/span),state,job))run+=.06;
    if(run>clear){clear=run;x=from}
    if(clear>=2.04)break;
  }
  return {
    x,z, yaw:Math.atan2(alarm-x,z), pitch:-.152,
    vx:0,vz:0,turn:0,tilt:0,distance:0,keys:new Set(),axis:[0,0],lamp:true,selected:null,
    sample:null,cycle:0,speed:0,previousInspect:state.inspect??null,
  };
}

export function steer(patrol,code,held) {
  if(!motionKeys.includes(code))return false;
  const target=patrol.command&&['KeyW','KeyA','KeyS','KeyD'].includes(code)?patrol.command:patrol;
  if(held) {
    target.keys.add(code);
    if(target.destination)target.destination=null;
  } else target.keys.delete(code);
  return true;
}

export function stopPatrol(patrol) {
  if(!patrol)return;
  patrol.keys.clear();
  patrol.vx=patrol.vz=patrol.turn=patrol.tilt=patrol.speed=0;
  patrol.axis=[0,0];
}

export function look(patrol,dx,dy) {
  patrol.turn=patrol.tilt=0;
  patrol.yaw-=dx;
  patrol.pitch=clamp(patrol.pitch+dy,-1.19,.98);
}

// Static clearance in metres includes a standing radius. The lens and
// trolley use different clearances against this same equipment.
export function clearHall(x,z,extra=0) {
  if(x< -6.39+extra||x>8.69-extra||z< -2.91+extra||z>3.16-extra)return false;
  if(z> -1.57-extra&&z<.72+extra&&x> -5.19-extra&&x<8.4+extra)return false;
  if(z< -2.57+extra&&x> -5.16-extra&&x< -3.14+extra)return false;
  if(z>2.73-extra&&x> -4.87-extra&&x< -3.29+extra)return false;
  return Math.hypot(x+5.93,z-.52)>=.535+extra;
}

export function fireClearance(x,z,state,job) {
  if(job.type!=='fire'||state.phase==='clear'||state.phase==='done')return Infinity;
  return Math.hypot(x-(job.bay*.8+.4),z-.11)-2.11;
}

export function canStand(x,z,state,job) {
  if(!clearHall(x,z))return false;
  if(Math.hypot(x-state.player/60,z-state.lane/60)<.45)return false;
  const cartX=state.hero?.cartX??((state.parked??state.player)/60-.18);
  return Math.hypot(x-cartX,z-(state.hero?.cartZ??1.92))>=.72&&fireClearance(x,z,state,job)>=0;
}

export function walkInput(p,dt,reduced) {
  const key=name=>Number(p.keys.has(name));
  const turn=key('ArrowRight')-key('ArrowLeft');
  const tilt=key('KeyE')-key('KeyQ');
  const settle=reduced?0:1-Math.exp(-dt/.047);
  p.yaw+=1.69*(turn*dt+(p.turn-turn)*.047*settle);
  p.pitch=clamp(p.pitch+1.02*(tilt*dt+(p.tilt-tilt)*.047*settle),-1.19,.98);
  p.turn+=(turn-p.turn)*(reduced?1:settle);
  p.tilt+=(tilt-p.tilt)*(reduced?1:settle);
  const forward=key('KeyW')+key('ArrowUp')-key('KeyS')-key('ArrowDown')-p.axis[1];
  const right=key('KeyD')-key('KeyA')+p.axis[0];
  const norm=Math.max(1,Math.hypot(forward,right));
  const sf=Math.sin(p.yaw),cf=Math.cos(p.yaw);
  return {x:(forward*sf+right*cf)/norm,z:(right*sf-forward*cf)/norm};
}

export function patrolStep(state,job,dt) {
  const p=state.patrol;
  const input=walkInput(p,dt,state.reduced);
  const aimX=input.x*walkSpeed,aimZ=input.z*walkSpeed;
  const sf=Math.sin(p.yaw),cf=Math.cos(p.yaw);
  const start=p.distance;
  // Split hitches at corners so diagonal motion slides along the equipment.
  for(let remaining=dt;remaining>0;) {
    const tick=Math.min(1/120,remaining);
    remaining-=tick;
    const drag=1-Math.exp(-tick*(state.reduced?75:(aimX||aimZ)?9.6:13));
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
  return p.speed>.01 || Math.abs(p.turn)+Math.abs(p.tilt)>.001 || Boolean(p.keys.size||p.axis[0]||p.axis[1]);
}

export function resetPatrol(state,job) {
  state.patrol=createPatrol(state,job);
}

export function pointAt(patrol,bay) {
  patrol.turn=patrol.tilt=0;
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

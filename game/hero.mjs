import { canStand, patrolStep, stopPatrol } from './patrol.mjs';
import { incident, routes } from './shift.mjs';

export function takeControl(state) {
  state.parked=state.player;
  state.hero={
    x:state.player/60,z:state.lane/60,yaw:Math.PI/2,pitch:-.14,
    vx:0,vz:0,turn:0,tilt:0,distance:0,cycle:0,speed:0,keys:new Set(),axis:[0,0],
  };
  stepHero(state,incident(state),0);
}

export function objective(state,job) {
  const p=state.hero;
  const cart=state.collecting;
  const fire=job.type==='fire';
  const x=cart?state.parked/60-.18:fire?-5.93:job.bay*.8+.4;
  const z=cart?1.92:fire?.52:.25;
  const distance=Math.hypot(x-p.x,p.z-z);
  const angle=Math.atan2(x-p.x,p.z-z)-p.yaw;
  const bearing=Math.atan2(Math.sin(angle),Math.cos(angle));
  const near=cart?distance<=1.28:p.z>=.72&&p.z<=(fire?1.21:.96)&&Math.abs(x-p.x)<=.32;
  const ready=near&&Math.abs(bearing)<.76;
  const name=cart?'Cart':fire?'Exit console':job.rack;
  const direction=Math.abs(bearing)<.16?'Ahead':bearing<0?'Left':'Right';
  return {ready,near,name,distance,bearing,direction};
}

export function engage(state) {
  if(!state.hero||state.phase!=='walk'||!objective(state,incident(state)).ready)return false;
  stopPatrol(state.hero);
  state.speed=0;
  if(state.collecting)state.collecting=false;
  else state.phase='repair';
  return true;
}

export function stepHero(state,job,dt) {
  const p=state.hero;
  const loaded=state.route==='foot'&&routes(state).foot===6;
  const moving=patrolStep(state,job,dt,p,loaded?1.24:1.72);
  state.player=p.x*60;
  state.lane=p.z*60;
  state.heading=Math.PI-p.yaw;
  state.cycle=p.cycle;
  state.speed=p.speed;
  state.distance=p.distance*60;
  if(state.phase==='repair'&&(p.speed>.001||!objective(state,job).ready))state.phase='walk';
  return moving;
}

export function followHero(camera,state,job,head,dt) {
  const p=state.hero;
  const helmet=state.replayAngle?state.replayAngle===3:state.visor;
  const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
  let reach=0;
  if(!helmet) {
    // Sweep the boom from the body, never from the previous camera position.
    for(let d=.04;d<=2.32;d+=.04) {
      if(!canStand(p.x-d*sin,p.z+d*cos,state,job,true))break;
      reach=d;
    }
  }
  const previous=camera.userData.arm??reach;
  const arm=helmet||state.reduced||state.replaying?reach:Math.min(reach,previous+(reach-previous)*(1-Math.exp(-dt*7)));
  if(!helmet)camera.userData.arm=arm;
  if(arm<.55) {
    camera.layers.disable(5);
    camera.position.copy(head);
    camera.rotation.set(p.pitch,-p.yaw,0,'YXZ');
  } else {
    camera.layers.enable(5);
    camera.position.set(p.x-arm*sin,1.72+.24*arm,p.z+arm*cos);
    camera.rotation.set(p.pitch-.22,-p.yaw,0,'YXZ');
  }
  camera.fov=Math.min(96,(camera.aspect<.85?82:67)/state.zoom);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return Math.abs(arm-reach)>.001;
}

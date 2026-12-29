import { canStand, patrolStep, stopPatrol } from './patrol.mjs';
import { incident, routes } from './shift.mjs';

export function takeControl(state) {
  state.parked=state.player;
  state.hero={
    x:state.player/60,z:state.lane/60,yaw:Math.PI/2,pitch:-.14,orbit:0,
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
  let direction=bearing<0?'Turn left':'Turn right';
  if(!near) {
    if(p.z<.72&&p.x> -5.19&&p.x<8.4)direction='Circle to front';
    else if(!cart&&!fire&&p.z>=.72&&p.z<=.96&&Math.abs(x-p.x)>.32&&Math.cos(p.yaw)>.7)
      direction=x>p.x?'Step right':'Step left';
    else if(Math.abs(bearing)<.45)direction=distance<1.25?'Step closer':'Approach';
  }
  return {ready,near,name,distance,bearing,direction};
}

// A pass across the source gives two independent readings. A single stop,
// a view change or a sample from behind the cabinets cannot earn the bonus.
function listen(state,job) {
  const p=state.hero;
  if(p.call!==state.index) {
    p.call=state.index;
    p.side=0;
    p.crossed=false;
  }
  if(p.z<.72||p.z>1.78)p.side=0;
  if(job.type==='fire'||state.step||state.surveyed||p.z<.72||p.z>1.78||
    !['ready','route','walk'].includes(state.phase))return;
  const offset=p.x-(job.bay*.8+.4);
  if(Math.abs(offset)<.32||Math.abs(offset)>1.1)return;
  if(!p.side)p.side=Math.sign(offset);
  else if(p.side*offset<0)state.surveyed=p.crossed=true;
}

export function signal(state,job,time) {
  const hz={coolant:1.8,thermal:2.4,power:1.2,fire:2}[job.type];
  const pulse=.5+.5*Math.cos(time*2*Math.PI*hz);
  return (state.reduced?.65:pulse*pulse)*(state.step?.2:1);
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
  const rate=loaded?1.24:1.72;
  const start=p.distance,elapsed=dt;
  let moving=false;
  // Turn and sweep at the same cadence, including on a slow display.
  do {
    const tick=Math.min(dt,1/120);
    moving=patrolStep(state,job,tick,p,rate)||moving;
    dt-=tick;
    listen(state,job);
  } while(dt>1e-8);
  p.speed=Math.min(1,(p.distance-start)/Math.max(.001,elapsed*rate));
  state.player=p.x*60;
  state.lane=p.z*60;
  state.heading=Math.PI-p.yaw;
  state.cycle=p.cycle;
  state.speed=p.speed;
  state.distance=p.distance*60;
  if(state.phase==='repair'&&(p.distance>start||!objective(state,job).ready))state.phase='walk';
  return moving;
}

export function followHero(camera,state,job,head,dt) {
  const p=state.hero;
  const helmet=state.replayAngle?state.replayAngle===3:state.visor;
  const yaw=p.yaw+(helmet?0:p.orbit);
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  const target=objective(state,job);
  const working=state.phase==='repair'||state.phase==='work';
  const focus=!p.tilted&&!state.collecting&&job.type==='coolant'&&p.z>0?
    Math.max(0,1-Math.abs(target.bearing)/.95)*Math.max(0,Math.min(1,(1.55-target.distance)/.87)):0;
  const pitch=p.pitch-(helmet?.81:.13)*focus;
  let reach=0;
  let offset=0;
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
    camera.rotation.set(pitch,-yaw,0,'YXZ');
  } else {
    for(let side=.025;side<=(working?.56:.41);side+=.025) {
      if(!canStand(p.x-arm*sin-side*cos,p.z+arm*cos-side*sin,state,job,true))break;
      offset=side;
    }
    camera.layers.enable(5);
    camera.position.set(p.x-arm*sin-offset*cos,1.72+.24*arm,p.z+arm*cos-offset*sin);
    camera.rotation.set(pitch-.22,-yaw,0,'YXZ');
  }
  camera.fov=Math.min(96,(camera.aspect<.85?82:67)/state.zoom);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return Math.abs(arm-reach)>.001;
}

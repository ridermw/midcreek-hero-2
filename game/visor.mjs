import { MathUtils, Vector3 } from 'three';
import { stride } from './motion.mjs';
import { createBoom } from './dolly.mjs';

const {clamp,lerp,smoothstep}=MathUtils;
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));

export function usesVisor(state) {
  if(state.patrol || state.station!=null || state.inspect!=null)return false;
  if(state.replaying&&state.replayAngle)return state.replayAngle===3;
  if(state.aisle&&state.hero?.command)return false;
  return Boolean(state.visor);
}

// All views use the same hands. Use the location of the controls,
// not the centre of a rack, including the selector on the remote console.
export function controlPoint(out,state,job) {
  const t=state.phase==='work'?state.progress:0;
  const x=job.bay*.8+.4;
  if(state.grid||state.storm)return out.set(-5.94+((state.grid?.focus??state.focus??1)-1)*.218,1.15,.57);
  if(job.type==='fire')return out.set(job.target/60-.23,1.113,.522);
  if(job.action==='Close valve')return out.set(x,.63,.265);
  if(job.action==='Boot switch')return out.set(x+.187,.961,.233);
  if(job.solution==='Change filter') {
    const slide=smoothstep(t,.17,.8);
    return out.set(x,1.25-.39*slide,.288+.15*slide);
  }
  const y={coolant:state.step?.46:.63,power:1.21,thermal:1.48};
  return out.set(x,y[job.type],.238);
}

export function createVisor(camera) {
  const goal=new Vector3(),direction=new Vector3(),face=new Vector3();
  const boom=createBoom(camera);
  let bearing,dip,previous,time;
  let spin=0,tilt=0;
  // Limit the combined angular speed, not each axis independently. The
  // actuator also brakes as the anchor settles to avoid a hard stop.
  function turnTo(yaw,pitch,dt,snap) {
    if(snap) {
      bearing=yaw;
      dip=pitch;
      spin=tilt=0;
      return;
    }
    for(let left=Math.min(.1,dt);left>0;){
      const tick=Math.min(left,1/120);
      left-=tick;
      const dx=wrap(yaw-bearing),dy=pitch-dip;
      const rate=Math.min(8.4,1.53/Math.max(.001,Math.hypot(dx,dy)));
      const acceleration=1-Math.exp(-tick*21);
      spin=lerp(spin,dx*rate,acceleration);
      tilt=lerp(tilt,dy*rate,acceleration);
      bearing+=spin*tick;
      dip+=tilt*tick;
    }
  }
  function follow(state,job,seconds,dt,head,lookX,lookY) {
    if(state.aisle&&state.hero)return boom(state,dt,head,usesVisor(state));
    const {phase,reduced}=state;
    const walk=phase==='walk',operating=phase==='repair'||phase==='work';
    const remote=job.type==='fire';
    const consoleDesk=Boolean(state.grid||state.storm);
    const release=remote&&state.step&&phase==='work'&&!state.handsOn?smoothstep(state.progress,.12,.42):0;
    const fresh=previous!==state || seconds<time || Math.abs(seconds-time)>.24;
    const snap=reduced||state.frozen||fresh;
    previous=state;
    time=seconds;
    const eye=camera.position;
    const small=camera.aspect<.8;
    const sway=walk&&!reduced?.016*Math.sin(state.cycle):0;
    face.copy(head);
    if(state.hero?.free) {
      const h=state.hero;
      bearing=h.yaw;
      dip=h.pitch;
      spin=tilt=0;
      eye.copy(face);
      camera.rotation.set(dip,-bearing,reduced?0:.003*state.speed*Math.sin(state.cycle),'YXZ');
      camera.fov=clamp((small?87:65)/state.zoom,small?64:45,102);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return false;
    }
    if(operating&&job.type==='thermal') {
      face.y+=.037;
      face.z+=.06;
    }
    if(!operating&&!consoleDesk){
      const direction=snap?Math.atan2(job.bay*.8+.4-head.x,head.z):bearing;
      face.x+=.08*Math.sin(direction);
      face.z-=.08*Math.cos(direction);
    }
    if(snap)eye.copy(face);
    else eye.lerp(face,1-Math.exp(-dt*(walk?24:18)));
    const settling=eye.distanceTo(face)>.003;
    const x=job.bay*.8+.4;
    if(walk) {
      const gait=state.gait;
      if(gait) {
        const {path}=gait;
        const ahead=stride(path,Math.min(1,state.progress+930/path.duration));
        const left=path.duration*(1-state.progress)/1000;
        goal.set(ahead.player/60,1.31,ahead.lane/60);
        // Look through a turn first, then track the actual valve or switch
        // before the boots stop. A reversal no longer spins the lens in place.
        goal.lerp(controlPoint(face,state,job),1-smoothstep(left,.75,2.42));
      } else controlPoint(goal,state,job);
    } else if(operating||consoleDesk) {
      controlPoint(goal,state,job);
      if(consoleDesk)goal.set(-5.94,1.16,.56);
      goal.y-=.032;
    } else {
      goal.set(x,job.type==='coolant'?1.03:1.22,.13);
    }
    const horizontal=Math.hypot(goal.x-eye.x,goal.z-eye.z);
    let yaw=Math.atan2(goal.x-eye.x,eye.z-goal.z);
    let pitch=Math.atan2(goal.y-eye.y,horizontal);
    if(release) {
      const angle=Math.atan2(x-eye.x,eye.z-.24);
      yaw+=wrap(angle-yaw)*release;
      pitch=lerp(pitch,Math.atan2(1.12-eye.y,x-eye.x),release);
    }
    const adjust=operating?.17:1;
    yaw-=lookX*adjust;
    pitch=clamp(pitch-lookY*adjust,-1.36,1.18);
    turnTo(yaw,pitch,dt,snap);
    const hand=reduced?0:.0019*Math.sin(seconds*2.1);
    camera.rotation.set(dip+hand,-bearing,.24*sway,'YXZ');
    const wide=small?88:60;
    const lens=clamp((wide+(operating?6:0)-release*14)/state.zoom,small?64:45,102);
    camera.fov=snap?lens:lerp(camera.fov,lens,1-Math.exp(-dt*9));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camera.getWorldDirection(direction);
    const dx=x-eye.x;
    state.soundDistance=Math.hypot(dx,eye.z);
    state.soundPan=clamp((-dx*direction.z-eye.z*direction.x)/Math.max(.2,state.soundDistance),-1,1);
    return !reduced&&(Math.abs(wrap(yaw-bearing))+Math.abs(pitch-dip)>.005||settling||Math.abs(lens-camera.fov)>.03);
  }
  function reset(){previous=null}
  function hold(){
    const pose={bearing,dip,previous,time,spin,tilt};
    return ()=>{({bearing,dip,previous,time,spin,tilt}=pose)};
  }
  return {follow,reset,hold};
}

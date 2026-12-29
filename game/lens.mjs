import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { patrolView } from './patrol.mjs';

const mix = MathUtils.lerp;
const limit = MathUtils.clamp;
const sin = Math.sin;

// Long lens for dispatch. During the approach the camera descends into the
// service aisle and settles beside the technician, keeping the work visible.
export function createLens(canvas) {
  const camera = new PerspectiveCamera(35, 1, .055, 65);
  const aim = new Vector3();
  const target = new Vector3();
  const ray = new Vector3();
  const stationTargets = [-5,0,5];
  let yaw, pitch, radius, width, height, focus, lastStation;
  let onFloor=false,cut;
  let orbitX = 0, orbitY = 0;
  const velocity=new Float64Array(7);

  // Exact critically damped response, including the previous velocity when
  // a new request interrupts the move. A move begins at rest instead of
  // taking its largest step on the first frame.
  function spring(index, value, goal, dt, frequency) {
    if(!frequency) { velocity[index]=0; return goal; }
    const offset=value-goal;
    const decay=Math.exp(-frequency*dt);
    const delta=(velocity[index]+frequency*offset)*dt;
    velocity[index]=(velocity[index]-frequency*delta)*decay;
    return goal+(offset+delta)*decay;
  }

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    camera.aspect = width/height;
    camera.updateProjectionMatrix();
    yaw = undefined;
    cut=null;
  }
  resize();

  function crossAisle(dt) {
    if(!cut)return false;
    cut.elapsed+=dt;
    if(cut.elapsed>=.53){cut=null;return false}
    const weight=MathUtils.smoothstep(cut.elapsed,0,.53);
    camera.position.lerp(cut.position,1-weight);
    camera.quaternion.slerp(cut.rotation,1-weight);
    camera.fov=mix(cut.fov,camera.fov,weight);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return true;
  }

  function follow(state, job, seconds, dt) {
    const nextMode=Boolean(state.patrol&&!state.replayAngle);
    if(nextMode!==onFloor) {
      // The outer aisle is separated by solid cabinets. Do not fly the lens
      // through a row when leaving an observer who went around to the rear.
      const accessible=(onFloor?camera.position.z:state.patrol.z)>.52;
      cut=!state.reduced&&!state.replaying&&accessible?{
        position:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,elapsed:0,
      }:null;
      onFloor=nextMode;
    }
    if(state.reduced||state.replaying)cut=null;
    if(onFloor) {
      patrolView(camera,state,state.reduced?0:seconds);
      yaw=undefined;
      return crossAisle(dt)||state.patrol.speed>.015;
    }
    const {phase,station,inspect,reduced} = state;
    const inspecting = inspect!=null;
    const touring = station!=null;
    const working = phase==='repair'||phase==='work';
    const moving = phase==='walk';
    const end = phase==='done'||phase==='clear';
    const compact = camera.aspect<.82;
    const fire = job.type==='fire';
    const release=fire && state.step===1 && working;
    const tx = (inspect??job.bay)*.8+.4;
    const player = state.player/60;
    const foot = state.lane/60;
    const closing = moving ? MathUtils.smoothstep(state.progress,.74,.99) : Number(working);
    const frequency = reduced||yaw===undefined||touring!==lastStation ? 0 : moving ? 18 : 13;
    const t = reduced ? 0 : seconds;
    let azimuth = compact ? .45 : .57;
    let elevation = compact?.61:.627;
    let frame = 6.24;
    let fov = 36;
    target.set(mix(player,tx,.49),1.16,foot*.43);
    if (state.grid) {
      const grid=state.grid;
      const blackout=grid.spin==null;
      const final=grid.phase==='stable';
      const rising=reduced?1:MathUtils.smoothstep(seconds-(state.restoredAt??seconds),0,3.6);
      const power=final?rising:grid.power;
      azimuth=compact?.61:mix(.28,.76,power);
      elevation=blackout?.89:mix(.63,.47,power);
      frame=compact?10.9:blackout?7.22:8.04;
      fov=33;
      target.set(blackout?-.68:mix(-1.8,.26,power),blackout?.36:mix(.59,1.22,power),1.35);
      if(final) {
        frame+=(compact?3.7:2.95)*rising;
        elevation+=rising*.284;
      }
    } else if (touring) {
      azimuth=.24;
      elevation=.307;
      frame=Math.max(height<540?7.49:6.15,5.85/camera.aspect);
      target.set(stationTargets[station],1.84,-4.37);
    } else if (inspecting) {
      azimuth=.29;
      elevation=.235;
      frame=3.3;
      target.set(tx,1.19,0);
    } else if (state.scan&&!moving&&!working) {
      azimuth=.22;
      elevation=.81;
      frame=6.05;
      target.set(mix(player,tx,.64),.69,.83);
    } else if (moving || working) {
      const reachY = {coolant:.83, thermal:1.18, power:1.08, fire:1.06}[job.type];
      const lead = Math.sin(state.heading??0)*.23*(state.speed??0);
      const action = fire ? job.target/60-.22 : tx;
      target.x=mix(player+lead, action+(fire?.18:.145),closing);
      target.y=mix(1.03,reachY,closing);
      target.z=mix(foot*.78,fire?.66:.24,closing);
      azimuth=mix(.44,-.42,closing);
      elevation=mix(.457,job.type==='coolant'?.288:.17,closing);
      frame=mix(4.13,fire?3.11:2.87,closing);
      fov=mix(36,39,closing);
      if (fire) {
        azimuth=mix(.43,-.11,closing);
        target.x-=.112*closing;
        if(release) {
          const swing=phase==='work'?smoothRelease(state.progress):0;
          const travel=tx-action;
          const weight=mix(compact ? Math.min(.078,.26/(travel*state.zoom)) : .26,.995,swing);
          target.x=mix(action,tx,weight);
          target.y=mix(1.09,1.31,swing);
          target.z=mix(.57,.17,swing);
          frame=mix(compact?3.94:Math.max(3.31,2+travel*.5),3.69,swing);
          azimuth=mix(-.19,.41,swing);
          elevation=mix(.223,.256,swing);
        }
      }
    } else if (end) {
      frame=4.69;
      target.y=1.07;
    } else if (phase==='route') {
      elevation=.75;
      azimuth=.31;
      const routeX=job.target/60;
      const pickup=state.cartCharges ? (state.parked??state.player)/60 : player;
      const a=Math.min(routeX,player,pickup);
      const b=Math.max(routeX,player,pickup);
      target.x=(a+b)/2;
      target.z=1.38;
      target.y=.68;
      frame=Math.max(5.72,(b-a+1.7)/camera.aspect);
    }
    if (!inspecting && !touring && !moving && !working) {
      const span=Math.abs(player-tx);
      frame=Math.max(frame,(span*.83+1.42)/camera.aspect);
    }
    if (compact && !touring) frame=Math.max(frame,working||inspecting?4.56:6.4);
    if (height<520 && !touring) frame=Math.max(frame,working||inspecting?4.15:6.45);
    if(state.replaying&&!touring){
      if(state.replayAngle===1){
        target.set(player,.98,foot*.72);
        azimuth=player< -4.5?.46:-.87;
        elevation=.167;
        frame=compact?4.1:3.18;
        fov=41;
        if(state.grid)target.set(-5.9,1.08,.72);
      }else if(state.replayAngle===2){
        target.set(mix(player,tx,.54),.75,1.05);
        azimuth=.31;
        elevation=.976;
        frame=Math.max(6.91,Math.abs(player-tx)/camera.aspect+1.25);
        fov=28;
      }
    }
    const shift=height<520?-.031:compact?.002:-.04;
    const distance=frame/(2*Math.tan(fov*Math.PI/360))/state.zoom;
    const hand = (working&&!reduced?.00165:.00052);
    const shock = reduced?0:state.shock*state.shock;
    azimuth+=orbitX+hand*(sin(t*.87)+sin(t*2.39)*.25);
    const low=touring?.125:!working&&!inspecting&&!moving?.315:.125;
    elevation=limit(elevation+orbitY+.0011*sin(1.43*t)+shock*.007*sin(t*26),low,1.29);
    azimuth=limit(azimuth, -1.23, 1.23);
    target.y+=limit(frame*shift,-.25,.16);
    yaw=spring(0,yaw,azimuth,dt,frequency);
    pitch=spring(1,pitch,elevation,dt,frequency);
    radius=spring(2,radius,distance,dt,frequency);
    focus=spring(3,focus,fov,dt,frequency);
    aim.set(spring(4,aim.x,target.x,dt,frequency),spring(5,aim.y,target.y,dt,frequency),
      spring(6,aim.z,target.z,dt,frequency));
    camera.fov=focus;
    camera.updateProjectionMatrix();
    const rf=radius*Math.cos(pitch);
    // Stay on the aisle side of the exit doors and the first gallery.
    const lateral=limit(sin(yaw)*rf,-6.67-aim.x,8.79-aim.x);
    camera.position.set(aim.x+lateral,aim.y+sin(pitch)*radius,
      aim.z+Math.sqrt(Math.max(.001,rf*rf-lateral*lateral)));
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    lastStation=touring;
    state.soundDistance=Math.hypot(job.bay*.8+.4-player,foot);
    state.soundPan=limit(((job.bay*.8+.4-player)*Math.cos(yaw)+foot*sin(yaw))/3,-1,1);
    return crossAisle(dt)||Math.abs(yaw-azimuth)+Math.abs(radius-distance)+Math.abs(pitch-elevation)+aim.distanceTo(target)>.012;
  }

  function project(x,y,z) {
    ray.set(x,y,z).project(camera);
    return [(ray.x+1)*width*.5,(1-ray.y)*height*.5,ray.z];
  }
  function onRack(x,y) {
    ray.set(x/width*2-1,1-y/height*2,.5).unproject(camera).sub(camera.position);
    if(ray.z>=0)return;
    const f=-camera.position.z/ray.z;
    const h=camera.position.y+f*ray.y;
    if (h<0||h>2.22)return;
    return Math.floor((camera.position.x+f*ray.x)/.8);
  }
  function orbit(dx,dy) {
    orbitX=limit(orbitX-dx*3/width,-1.16,.86);
    orbitY=limit(orbitY+dy*1.8/height,-.4,.55);
  }
  function home() { orbitX=orbitY=0; }
  return { camera, resize, follow, project, onRack, orbit, home, transitioning:()=>Boolean(cut) };
}

function smoothRelease(progress) {
  return MathUtils.smoothstep(progress, .025, .255);
}

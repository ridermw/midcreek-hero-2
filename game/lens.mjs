import { MathUtils, PerspectiveCamera, Ray, Vector3 } from 'three';
import { clearHall, patrolView } from './patrol.mjs';
import { controlPoint, createVisor, usesVisor } from './visor.mjs';
import { incident } from './shift.mjs';
import { operatorPosition } from './hero.mjs';
import { returnRun, spray, westWindow } from './director.mjs';
import { returnAge } from './squall.mjs';
import { bounds } from './aisle-layout.mjs';
import { cameraReach } from './dolly.mjs';

const mix = MathUtils.lerp;
const limit = MathUtils.clamp;
const sin = Math.sin;
const commandDistance=9.25,nearPlane=.055;

export function inAisle(state) {
  return state.hero&&(state.hero.free||state.aisle)&&!state.patrol&&state.station==null&&state.inspect==null&&
    (!state.hero.command||state.replayAngle)&&state.replayAngle!==2&&!(state.replayAngle>=4);
}

// Long lens for dispatch. During the approach the camera descends into the
// service aisle and settles beside the technician, keeping the work visible.
export function createLens(canvas) {
  const camera = new PerspectiveCamera(35, 1, nearPlane, 65);
  const visor=createVisor(camera);
  camera.layers.enable(5);
  const aim = new Vector3();
  const target = new Vector3();
  const ray = new Vector3();
  const pick=new Ray(),boots=new Vector3(),crown=new Vector3();
  const stationTargets = [-5,0,5];
  let yaw, pitch, radius, width, height, focus, lastStation;
  let onFloor=false,cut;
  let boom, handoff, operator, lastLook, pushing=0, brief=0, resume;
  let orbitX = 0, orbitY = 0;
  let watchLevel=false;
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
    handoff=operator=lastLook=null;
    resume=null;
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

  function trackside(state) {
    const x=state.player/60,z=state.lane/60;
    const behind=z<0, narrow=camera.aspect<.85;
    let u=x+(x< -4.36?2.14:-2.14), w=behind?-2.94:3.11;
    if(z<.72&&z> -1.57) {
      u=x;
      w=z<0?2.93:-2.91;
    }
    if(!clearHall(u,w,-.17))w=behind?-2.41:2.66;
    camera.position.set(u,1.31,w);
    camera.lookAt(x,.94,z);
    const distance=Math.hypot(u-x,w-z);
    camera.fov=2*Math.atan((narrow?1.46:1.19)/Math.max(1.5,distance))*180/Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return false;
  }

  // A scrub can arrive from either direction. These lenses are solved
  // from the recorded pose alone, without running a spring through a cut.
  function frameAt(x,y,z,fov) {
    camera.position.set(x,y,z);
    camera.fov=fov;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return false;
  }

  function detail(state,job) {
    if(!state.hero||state.inspect!=null||state.station!=null)return trackside(state);
    const x=state.player/60,z=state.lane/60;
    const narrow=camera.aspect<.85;
    if(state.replayAngle===spray) {
      // Stay on the actual leak as the leg passes and the operator walks on.
      const pipe=state.wash?.bay??job.bay;
      const at=pipe*.8+.4;
      target.set(at-.075,.345,.473);
      return frameAt(at+(narrow?1.2:.91),.39,.396,narrow?56:48);
    }
    if(state.phase==='repair'||state.phase==='work'){
      controlPoint(target,state,job);
      const valve=job.type==='coolant';
      if(valve)target.set(job.bay*.8+.435,.54,.295);
      const room=narrow?Math.min(2,.9/camera.aspect):1;
      const power=job.type==='power';
      const dx=job.type==='fire'?.43:power?-.33:-.49;
      return frameAt(target.x+dx*room,target.y+(valve?.115:power?.53:.34)*room,
        target.z+(valve?.52:power?.55:.68)*room,narrow?59:valve?49:43);
    }
    if(job.type==='coolant'&&state.phase!=='listen'&&z>.3&&Math.abs(job.bay*.8+.4-x)<1.05&&!state.hero.pushing) {
      const pipe=job.bay*.8+.4;
      // Look along the rack, inside the walking line even at full stride.
      target.set(pipe-.064,.34,.415);
      return frameAt(pipe-(narrow?1.16:.805),.247,.41,narrow?58:46);
    }
    if(state.hero.pushing) {
      const {cartX,cartZ,cartYaw}=state.hero;
      const sign=(cartZ>1.9?1:-1)*(sin(cartYaw)>=0?1:-1);
      target.set(mix(cartX,x,.5),.98,mix(cartZ,z,.5));
      return frameAt(limit(target.x+1.16*Math.cos(cartYaw)*sign,-6.49,8.78),1.32,
        limit(target.z-1.16*sin(cartYaw)*sign,.6,3.22),narrow?78:62);
    }
    if(z<.72||z>2.49||state.phase==='listen')return trackside(state);
    target.set(x,.385,z);
    // The low travelling shot can pass through the field cart. Swing it
    // around the near corner, solving from position so a scrub is reversible.
    const side=x< -4.5?1:-1;
    const dx=(state.hero.cartX-x)*side, dz=state.hero.cartZ-z;
    const distance=Math.hypot(dx,dz);
    const angle=Math.atan2(dz,dx);
    const arc=Math.asin(Math.min(1,.61/distance));
    const desired=.573;
    const limitAngle=dz>=0?Math.min(desired,angle-arc):Math.max(desired,angle+arc);
    const turn=mix(limitAngle,desired,MathUtils.smoothstep(distance,1.96,2.48));
    const eyeZ=Math.min(3.14,z+1.35*sin(turn));
    if(eyeZ<.55)return trackside(state);
    return frameAt(x+side*1.35*Math.cos(turn),.2,eyeZ,narrow?65:45);
  }

  function together(state) {
    const [x,z]=operatorPosition(state),[u,v]=operatorPosition(state.partner);
    const span=Math.abs(x-u),depth=Math.abs(z-v);
    const distance=Math.max(2.35+.54*depth,(span+1.23)/camera.aspect+.5*depth);
    const high=MathUtils.smoothstep(distance,2.4,6.7);
    target.set((x+u)*.5,.88,(z+v)*.5);
    const elevation=.14+.65*high;
    return frameAt(target.x,target.y+sin(elevation)*distance,
      target.z+Math.cos(elevation)*distance,55);
  }

  function leadView(state,eye) {
    const p=state.partner;
    camera.layers.disable(7);
    camera.position.copy(eye);
    if(state.aisle) {
      ray.set(p.player/60,eye.y,p.lane/60);
      camera.position.lerp(ray,1-cameraReach(ray,eye,.13));
    }
    if(p.hero.free)camera.rotation.set(p.hero.pitch,-p.hero.yaw,0,'YXZ');
    else {
      if(state.aisle)controlPoint(target,p,incident(p));
      else target.set(.4,p.step?.46:.61,.245);
      camera.lookAt(target);
    }
    camera.fov=camera.aspect<.85?92:70;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return false;
  }

  function utilityView(state,seconds) {
    const narrow=camera.aspect<.85;
    if(state.replayAngle===westWindow) {
      target.set(-7.62,3.34,narrow?1.77:1.13);
      return frameAt(-2.31,1.79,1.11,narrow?52:43);
    }
    const age=returnAge(state,seconds);
    const u=MathUtils.smoothstep(age,-.45,2.7);
    target.set(-3.62+u*8.9,1.65,.18);
    return frameAt(-4.96+u*6.6,1.28+u*.46,2.98,narrow?83:67);
  }

  function boomLimit(x,z,dx,dz) {
    const steps=Math.ceil(Math.hypot(dx,dz)/.045);
    for(let i=1;i<=steps;i++) {
      if(!clearHall(x+dx*i/steps,z+dz*i/steps,-.19))return (i-1)/steps;
    }
    return 1;
  }

  function shoulder(state,job,dt) {
    if(state.replayAngle===1)return trackside(state);
    const h=state.hero;
    const angle=h.yaw;
    const x=state.player/60,z=state.lane/60;
    const narrow=camera.aspect<.85;
    const nearJob=state.phase==='walk'&&!h.pushing&&!state.collecting?
      1-MathUtils.smoothstep(Math.hypot(x-job.target/60,z-64/60),.44,1.5):0;
    const reset=boom==null||state.reduced||state.replaying;
    pushing=reset?+h.pushing:mix(pushing,+h.pushing,1-Math.exp(-dt*10));
    const reading=state.phase==='route'&&!state.reduced?1-MathUtils.smoothstep(state.speed,.01,.6):0;
    brief=reset?reading:mix(brief,reading,1-Math.exp(-dt*7));
    const pace=state.reduced?0:state.speed;
    const side=(narrow?.34:.57+.19*nearJob)+(narrow?.33:.65)*pushing+.15*brief+.014*pace*sin(state.cycle);
    const tilt=limit(h.pitch*.7-.18-.18*pushing-.073*brief,-.91,.28);
    const length=((narrow?2.05:2.32)-.36*pushing-.32*brief)*Math.cos(tilt)/state.zoom;
    const dx=side*Math.cos(angle)-length*sin(angle);
    const dz=side*sin(angle)+length*Math.cos(angle);
    // Anticipate the sweep into a wall. The present cast is always a
    // hard upper bound, even on a single-frame turn or a quick reversal.
    let allowed=boomLimit(x,z,dx,dz);
    if(!reset&&lastLook!=null&&dt>0) {
      const turn=limit(Math.atan2(sin(angle-lastLook),Math.cos(angle-lastLook))/dt,-4,4);
      if(Math.abs(turn)>.12)for(const ahead of [.06,.12]){
        const a=angle+turn*ahead;
        const next=boomLimit(x+h.vx*ahead,z+h.vz*ahead,side*Math.cos(a)-length*sin(a),
          side*sin(a)+length*Math.cos(a));
        allowed=Math.min(allowed,next+ahead*1.18);
      }
    }
    lastLook=angle;
    boom=reset?allowed:Math.min(allowed,mix(boom,allowed,1-Math.exp(-dt*8)));
    const high=1-MathUtils.smoothstep(boom,.14,.68);
    // Rise over the helmet when the wall shortens the horizontal arm.
    // An overhead view is not a visor shot, even with zero rear clearance.
    const y=limit(mix(1.24-length*Math.tan(tilt),2.14-.16*tilt,high)+pushing*(.45+.49*high),.76,2.97);
    camera.position.set(x+dx*boom,y+.012*pace*sin(2*state.cycle),z+dz*boom);
    // The cabinet only limits the part of the boom behind the operator;
    // recover lateral clearance along it so the helmet cannot hide the bar.
    if(pushing>.01&&boom<1) {
      const lateral=side*(1-boom)*pushing;
      const ux=lateral*Math.cos(angle),uz=lateral*sin(angle);
      const extra=boomLimit(camera.position.x,camera.position.z,ux,uz);
      const offsetX=dx*boom+extra*ux,offsetZ=dz*boom+extra*uz;
      const safe=boomLimit(x,z,offsetX,offsetZ);
      camera.position.x=x+offsetX*safe;
      camera.position.z=z+offsetZ*safe;
    }
    const bar=-Math.atan2(y-1.04,.87+boom*length)+.49*(h.pitch+.3);
    const bias=pushing*Math.atan2(.66*side,boom*length+1.25)+.095*brief;
    camera.rotation.set(mix(tilt-.085*high,bar,pushing),-angle+bias,0,'YXZ');
    camera.fov=(narrow?77:59)+high*9;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return allowed-boom>.002||Math.abs(pushing-Number(h.pushing))>.002||Math.abs(reading-brief)>.002;
  }

  function holdLens() {
    const pose={yaw,pitch,radius,focus,lastStation,onFloor,cut,boom,lastLook,pushing,brief,orbitX,orbitY,watchLevel};
    const eye=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov;
    const speed=velocity.slice(),center=aim.clone(),restore=visor.hold();
    return ()=>{
      ({yaw,pitch,radius,focus,lastStation,onFloor,cut,boom,lastLook,pushing,brief,orbitX,orbitY,watchLevel}=pose);
      velocity.set(speed);
      aim.copy(center);
      camera.position.copy(eye);
      camera.quaternion.copy(q);
      camera.fov=fov;
      restore();
    };
  }

  function viewCenter(state,command,out) {
    const span=command?commandDistance/state.zoom:
      camera.position.distanceTo(out.set(state.player/60,1.05,state.lane/60));
    return out.set(0,0,-span).applyQuaternion(camera.quaternion).add(camera.position);
  }

  function hallCommand(view,zoom) {
    const hx=(bounds.x1-bounds.x0)/2,hz=(bounds.z1-bounds.z0)/2;
    const elevation=1.37,up=sin(elevation),back=Math.cos(elevation);
    // Keep the short dimension useful in portrait. At minimum zoom fit
    // even the nearest top corners, not just the rectangular floor plan.
    const scale=.5/Math.min(1,camera.aspect);
    const fit=hz*back+2.1*up+Math.max(hx/camera.aspect,hz*up+2.1*back)/(.94*scale);
    const local=MathUtils.smoothstep(zoom,.8,1);
    const distance=mix(fit,commandDistance/zoom,local);
    const dx=Math.min(hx,.8*distance*scale*camera.aspect),dz=Math.min(hz,.76*distance*scale);
    const x=mix(bounds.x0+hx,limit(view.x,bounds.x0+dx,bounds.x1-dx),local);
    const z=mix(bounds.z0+hz,limit(view.z,bounds.z0+dz,bounds.z1-dz),local);
    target.set(x,1.15,z);
    return frameAt(x,1.15+distance*up,z+distance*back,2*Math.atan(scale)*180/Math.PI);
  }

  // The old trackside marks lie inside other rows in this hall. Find a
  // clear side of the recorded pose, independent of the scrub direction.
  function hallSide(state,close) {
    const x=state.servicePose?.[0]??state.player/60,z=state.servicePose?.[1]??state.lane/60;
    const hand=close&&state.contactGrip?.right;
    target.set(x,hand?1.14:close?.48:.97,z);
    let best=-1;
    const span=close?1.25:2.3;
    for(const angle of [-1.12,1.12,-Math.PI/2,Math.PI/2,0,Math.PI]) {
      ray.set(x+span*sin(angle),close&&!hand?.26:1.31,z+span*Math.cos(angle));
      const reach=cameraReach(target,ray,.17);
      if(reach>best) {
        crown.lerpVectors(target,ray,reach);
        best=reach;
      }
      if(reach===1)break;
    }
    if(hand)target.fromArray(hand);
    const half=(close?.6:1.23)/Math.min(1,camera.aspect*1.6);
    const fov=2*Math.atan(half/crown.distanceTo(target))*180/Math.PI;
    return frameAt(crown.x,crown.y,crown.z,Math.min(100,fov));
  }

  function hallCutaway(state,pair) {
    const [x,z]=operatorPosition(state),[u,v]=pair?operatorPosition(state.partner):[x,z];
    const scale=.53/Math.min(1,camera.aspect);
    const span=Math.max((Math.abs(x-u)*.5+1.5)/camera.aspect,Math.abs(z-v)*.5+1.5);
    const height=1.9+Math.max(6,span/scale);
    // A vertical section at rack height clears both the hall roof and
    // storage canopy without changing the recorded operator's Command state.
    camera.near=height-2.24;
    camera.position.set((x+u)*.5,height,(z+v)*.5);
    camera.rotation.set(-Math.PI/2,0,0,'YXZ');
    camera.fov=2*Math.atan(scale)*180/Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return false;
  }

  // Free look and the close service shot have different pivots. Carry
  // the last physical lens through that handoff, not through a mode cut.
  function follow(state,job,seconds,dt,head,leadEye) {
    if(state.replaying)resume??=holdLens();
    else if(resume){
      resume();
      resume=null;
    }
    const pilot=state.hero&&!state.patrol&&state.station==null&&state.inspect==null;
    const aisle=pilot&&state.aisle;
    const visorView=usesVisor(state);
    const command=Boolean(state.hero?.command);
    const tending=state.phase==='repair'||state.phase==='work';
    const recorded=state.lensPose;
    camera.near=nearPlane;
    camera.layers.enable(7);
    if(aisle)camera.layers.disable(3);
    if(state.replaying&&!state.replayAngle&&recorded&&recorded[8]===camera.aspect) {
      camera.position.fromArray(recorded);
      camera.quaternion.fromArray(recorded,3).normalize();
      camera.fov=recorded[7];
      if(recorded[9]&&!(aisle&&head&&camera.position.distanceTo(head)<.32))camera.layers.enable(5);
      else camera.layers.disable(5);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return false;
    }
    if(aisle&&!state.replaying) {
      // The direct rail already spans visor, shoulder and work. A second
      // world-space handoff could sweep back through an occluding cabinet.
      handoff=operator=null;
    } else if(!state.replaying) {
      const helmet=operator?.visor!==visorView;
      if(!pilot||state.reduced||state.hero!==operator?.hero||seconds<=operator.time)handoff=null;
      else if(helmet||command!==operator.command||operator.tending!==tending && (state.hero.free||tending) && (!visorView||!tending)) {
        handoff={eye:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,start:seconds-dt,helmet};
        if(!helmet&&command!==operator.command)handoff.pivot=viewCenter(state,operator.command,new Vector3());
      }
      operator=pilot?{hero:state.hero,tending,visor:visorView,command,time:seconds}:null;
      // Ease the visor from its own prior position, not the in-between lens.
      if(handoff?.destination) {
        camera.position.copy(handoff.destination);
        camera.fov=handoff.endFov;
      }
    }
    if(state.replaying&&(state.replayAngle>=4||aisle&&(state.replayAngle===1||state.replayAngle===2))) {
      cut=null;
      onFloor=watchLevel=false;
      yaw=boom=undefined;
      camera.layers.enable(5);
      visor.reset();
      if(aisle) {
        if(state.replayAngle===2)return hallCutaway(state,false);
        if(state.replayAngle===1||state.replayAngle===4&&!tending)return hallSide(state,state.replayAngle===4);
        if(state.replayAngle===5&&state.partner) {
          together(state);
          if(camera.position.y>2.7||cameraReach(target,camera.position,.17)<1)return hallCutaway(state,true);
          return false;
        }
      }
      if(state.replayAngle===westWindow||state.replayAngle===returnRun)return utilityView(state,seconds);
      if(state.replayAngle===6&&state.partner&&leadEye)return leadView(state,leadEye);
      if(state.replayAngle===5&&state.partner)return together(state);
      return detail(state,job);
    }
    const moving=compose(state,job,seconds,dt,head);
    if(!state.replaying&&handoff) {
      const blend=MathUtils.smoothstep(seconds-handoff.start,0,handoff.helmet?.41:visorView?.36:.52);
      if(blend===1)handoff=null;
      else {
        let turn=blend;
        if(handoff.helmet) {
          if(visorView) {
            (handoff.destination??=new Vector3()).copy(camera.position);
            handoff.endFov=camera.fov;
          }
          if(tending) {
            // The short end of the dolly sweeps a larger angle around the tool.
            controlPoint(ray,state,job);
            const a=handoff.eye.distanceTo(ray),b=camera.position.distanceTo(ray);
            turn=b*blend/Math.max(.001,mix(a,b,blend));
          }
          camera.position.lerp(handoff.eye,1-blend);
          if(head&&camera.position.distanceTo(head)<.4)camera.layers.disable(5);
          else camera.layers.enable(5);
        } else if(handoff.pivot) {
          viewCenter(state,command,ray);
        } else if(!visorView) {
          camera.position.lerp(handoff.eye,1-blend);
          const gap=Math.hypot(camera.position.x-state.player/60,camera.position.z-state.lane/60);
          const high=1-MathUtils.smoothstep(gap,.28,.78);
          camera.position.y=Math.max(camera.position.y,2.04*high);
        }
        camera.quaternion.slerp(handoff.rotation,1-turn);
        if(handoff.pivot) {
          // Swing about the subject; a straight dolly drops the technician behind the HUD.
          const span=mix(handoff.eye.distanceTo(handoff.pivot),camera.position.distanceTo(ray),blend);
          ray.lerp(handoff.pivot,1-blend);
          camera.position.set(0,0,span).applyQuaternion(camera.quaternion).add(ray);
          camera.position.x=limit(camera.position.x,-6.67,8.79);
          camera.lookAt(ray);
        }
        camera.fov=mix(handoff.fov,camera.fov,blend);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      }
    }
    if(!state.replaying)state.lensPose=pilot?Object.freeze([
      ...camera.position,...camera.quaternion,camera.fov,camera.aspect,Number(camera.layers.isEnabled(5)),
    ]):null;
    return moving||(!state.replaying&&!!handoff);
  }

  function compose(state, job, seconds, dt, head) {
    const below=watchLevel;
    watchLevel=false;
    if(below&&(!state.storm||state.replayAngle||state.storm.phase==='won'||state.storm.phase==='lost')){
      yaw=undefined;
      velocity.fill(0);
    }
    const near=inAisle(state);
    if(!near||usesVisor(state))boom=undefined;
    if(head&&usesVisor(state)||state.aisle&&near&&!state.replayAngle) {
      cut=null;
      onFloor=false;
      yaw=boom=undefined;
      if(!state.aisle)camera.layers.disable(5);
      return visor.follow(state,job,seconds,dt,head,orbitX,orbitY);
    }
    camera.layers.enable(5);
    visor.reset();
    if(state.hero?.command&&!state.replayAngle) {
      const view=state.hero.command;
      cut=null;
      onFloor=false;
      yaw=undefined;
      if(state.aisle)return hallCommand(view,state.zoom);
      const elevation=1.07,distance=commandDistance/state.zoom;
      camera.fov=35;
      // Leave a sliver of wall for orientation, not half a screen when zoomed out.
      const inset=Math.min(8.1,.9*distance*Math.tan(camera.fov*Math.PI/360)*camera.aspect);
      const x=limit(view.x,-7.62+inset,9.42-inset);
      if(!state.replaying)view.x=x;
      camera.position.set(x,.63+distance*sin(elevation),view.z+distance*Math.cos(elevation));
      camera.rotation.set(-elevation,0,0,'YXZ');
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return false;
    }
    const nextMode=Boolean(state.patrol&&!state.replayAngle);
    if(nextMode!==onFloor) {
      // The outer aisle is separated by solid cabinets. Do not fly the lens
      // through a row when leaving an observer who went around to the rear.
      const accessible=camera.position.z>.52&&(nextMode?state.patrol.z>.52:!near||state.lane/60>.52);
      cut=!state.reduced&&!state.replaying&&accessible?{
        position:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,elapsed:0,
      }:null;
      onFloor=nextMode;
    }
    if(state.reduced||state.replaying)cut=null;
    if(near) {
      yaw=undefined;
      const moving=shoulder(state,job,dt);
      return crossAisle(dt)||moving;
    }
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
    const storm=state.storm;
    if(storm&&!state.replayAngle&&storm.phase!=='won'&&storm.phase!=='lost') {
      if(!below) {
        velocity.fill(0);
        cut=null;
      }
      // A reverse dolly from the switch desk. The lens stays in the service
      // lane, clear of both the roof and the chiller banks in foreground.
      const {stage,remaining}=storm;
      const next=storm.phase;
      const u=storm.origin?1-remaining/storm.origin.duration:0;
      const drop=next==='outage'?MathUtils.smoothstep(u,0,.53):next==='recovery'?1-MathUtils.smoothstep(u,0,1):0;
      const approach=next==='warning'?MathUtils.smoothstep(u,.32,1):next==='brief'?0:1;
      const endX=stage===1?-.51:stage===2?1.76:4.09;
      const elapsed=storm.origin?storm.time-storm.origin.time:0;
      // Track a full discharge on the middle front, then pull back along
      // the live trench. Reduced motion keeps the original wide view.
      const wheel=stage!==2||reduced?0:next==='warning'?MathUtils.smoothstep(u,.31,.98):
        next==='decision'?1:next==='outage'?1-MathUtils.smoothstep(elapsed,2.36,4.61):0;
      const eyeX=reduced?1.78:mix(mix(1.83,endX,approach)+drop*2.69,-.67,wheel);
      const eyeY=reduced?1.43:mix(mix(1.69,.82,drop),1.52,wheel);
      const aimX=reduced?-4.43:mix(mix(-5.04,endX-2.25,drop),-2.023,wheel);
      const aimY=reduced?1.42:mix(mix(1.73,.616,drop),1.401,wheel);
      const speed=!below||yaw===undefined||reduced||state.replaying?0:7;
      camera.position.set(spring(0,camera.position.x,eyeX,dt,speed),spring(1,camera.position.y,eyeY,dt,speed),
        spring(2,camera.position.z,mix(2.88,compact?1.17:1.84,wheel),dt,speed));
      aim.set(spring(4,aim.x,aimX,dt,speed),spring(5,aim.y,aimY,dt,speed),
        spring(6,aim.z,mix(1.164,4.31,wheel),dt,speed));
      camera.fov=limit(((compact?83:56)-wheel*(compact?6:2))/state.zoom,compact?63:39,94);
      camera.lookAt(aim);
      camera.rotateY(orbitX*.73);
      camera.rotateX(-orbitY*.73);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      watchLevel=true;
      yaw=0;
      return !reduced&&(Math.abs(camera.position.x-eyeX)+Math.abs(aim.x-aimX)+Math.abs(aim.z-mix(1.164,4.31,wheel))>.006);
    }
    const fire = job.type==='fire';
    const release=fire && state.step===1 && working;
    const tx = phase==='listen'?state.player/60:(inspect??job.bay)*.8+.4;
    const player = state.player/60;
    const foot = state.lane/60;
    const closing = moving ? MathUtils.smoothstep(state.progress,.67,.99) : Number(working);
    const frequency = reduced||state.frozen||yaw===undefined||touring!==lastStation ? 0 : moving ? 15 : 10.5;
    const t = reduced ? 0 : seconds;
    let azimuth = compact ? .45 : .57;
    let elevation = compact?.61:.627;
    let frame = 6.24;
    let fov = 36;
    target.set(mix(player,tx,.49),1.16,foot*.43);
    if(storm) {
      const reveal=reduced?1:MathUtils.smoothstep(seconds-(state.restoredAt??seconds),0,3.1);
      frame=mix(6.2,compact?11.7:9.1,reveal);
      azimuth=mix(1.11,.42,reveal);
      elevation=mix(.14,.68,reveal);
      target.set(mix(-3.9,-.87,reveal),1.27,1.22);
    } else if (state.grid) {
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
    } else if(state.sweep) {
      const center=(state.sweep.first+2)*.8;
      const track=compact||state.zoom>1.15?1:.41;
      target.set(mix(center,tx,track),1.205,.017);
      azimuth=.036;
      elevation=.126;
      frame=compact?4.03:height<520?3.74:3.28;
      fov=57;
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
      const reachY = {coolant:state.step?.61:.728, thermal:1.38, power:state.step?1.08:1.21, fire:1.06}[job.type];
      const lead = Math.sin(state.heading??0)*.23*(state.speed??0);
      const action = fire ? job.target/60-.22 : tx;
      target.x=mix(player+lead, action+(fire?.18:.145),closing);
      target.y=mix(1.03,reachY,closing);
      target.z=mix(foot*.78,fire?.66:.29,closing);
      azimuth=mix(.44,-.56,closing);
      elevation=mix(.457,job.type==='coolant'?.246:.17,closing);
      frame=mix(4.13,fire?3.11:2.87,closing);
      fov=mix(36,39,closing);
      if (fire) {
        azimuth=mix(.43,-.11,closing);
        target.x-=.112*closing;
        if(release&&!state.handsOn) {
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
    if (!storm && !inspecting && !touring && !moving && !working) {
      const span=Math.abs(player-tx);
      frame=Math.max(frame,(span*.83+1.42)/camera.aspect);
    }
    if (compact && !touring&&!state.sweep) frame=Math.max(frame,working||inspecting?4.56:6.4);
    if (height<520 && !touring&&!state.sweep) frame=Math.max(frame,working||inspecting?4.15:6.45);
    // Frame the grip and supporting elbow in metres, not a fixed number
    // of cabinets. Leave the long sight line to the suppression nozzles.
    if(closing&&!fire&&!inspecting&&!touring&&!state.sweep&&!storm&&!state.grid) {
      const span=Math.max(height<520?1.54:1.72,1.06/camera.aspect);
      frame=mix(frame,span,closing);
    }
    if(state.replaying&&!touring){
      if(state.replayAngle===1){
        target.set(player,.98,foot*.72);
        azimuth=player< -4.5?.46:-.87;
        elevation=.167;
        frame=compact?4.1:3.18;
        fov=41;
        if(state.grid||storm)target.set(-5.9,1.08,.72);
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
    if(state.hero&&working&&!state.replayAngle&&!release) {
      // A real operator cannot back through the chiller row. Move the
      // lens forward on its sight line and widen to retain the framing.
      const zLimit=camera.position.x> -5.1&&camera.position.x< -3.1?2.78:3.19;
      if(camera.position.z>zLimit) {
        const ratio=(zLimit-aim.z)/(camera.position.z-aim.z);
        camera.position.lerp(aim,1-ratio);
        camera.fov=2*Math.atan(Math.tan(focus*Math.PI/360)/ratio)*180/Math.PI;
        camera.updateProjectionMatrix();
      }
    }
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
  function cast(x,y) {
    ray.set(x/width*2-1,1-y/height*2,.5).unproject(camera).sub(camera.position);
  }
  function onHero(x,y,state) {
    cast(x,y);
    pick.set(camera.position,ray.normalize());
    const u=state.player/60,v=state.lane/60;
    boots.set(u,.2,v);
    crown.set(u,state.ponytail?1.56:1.66,v);
    return pick.distanceSqToSegment(boots,crown)<.3*.3;
  }
  function onRack(x,y,tops=false) {
    cast(x,y);
    if(tops&&camera.position.y>2.22&&ray.y<0) {
      const t=(2.22-camera.position.y)/ray.y;
      const z=camera.position.z+t*ray.z;
      if(z>=-1.16&&z<=0)return Math.floor((camera.position.x+t*ray.x)/.8);
    }
    if(camera.position.z<=0||ray.z>=0)return;
    const f=-camera.position.z/ray.z;
    const h=camera.position.y+f*ray.y;
    if (h<0||h>2.22)return;
    return Math.floor((camera.position.x+f*ray.x)/.8);
  }
  function onFloorTile(x,y) {
    cast(x,y);
    if(ray.y>=0)return;
    const d=(.007-camera.position.y)/ray.y;
    return [camera.position.x+d*ray.x,camera.position.z+d*ray.z];
  }
  function orbit(dx,dy) {
    orbitX=limit(orbitX-dx*3/width,-1.16,.86);
    orbitY=limit(orbitY+dy*1.8/height,-.4,.55);
  }
  function home() {
    orbitX=orbitY=0;
    if(watchLevel)yaw=undefined;
  }
  return { camera, resize, follow, project, onHero, onRack, onFloorTile, orbit, home, transitioning:()=>Boolean(cut), watchLevel:()=>watchLevel };
}

function smoothRelease(progress) {
  return MathUtils.smoothstep(progress, .025, .255);
}

import { MathUtils, Vector3 } from 'three';

const { clamp, lerp, smoothstep } = MathUtils;
const { sin, cos, PI, atan2, hypot, abs, min, max } = Math;
const turn = angle => atan2(sin(angle),cos(angle));
const up = new Vector3(0,1,0);
const v = (x=0,z=0) => new Vector3(x,0,z);

// Test the heel, instep and toe in the walking frame. Only adjust a
// prospective landing or a swinging foot, never the one bearing weight.
const sole=[-.034,.061,.156];
export function soleOffset(point,angle,planted,side,yaw,scale) {
  const gap=point.clone().sub(planted.position).applyAxisAngle(up,-yaw).divideScalar(scale);
  const a=angle-yaw, b=planted.angle-yaw;
  let spread=0;
  for (const p of sole) for (const q of sole) {
    const x=gap.x+p*sin(a)-q*sin(b);
    const z=gap.z+p*cos(a)-q*cos(b);
    spread=max(spread,(.16-side*x)*Math.exp(-(z*z)/(.16*.16)));
  }
  return v(cos(yaw),-sin(yaw)).multiplyScalar(side*scale*min(.24,spread));
}

function neutral(s,center,yaw,scale) {
  return v(s*.119,s*.039).multiplyScalar(scale).applyAxisAngle(up,yaw).add(center);
}

// Along the current input ray, how far can the hip travel before it
// runs out of reach or passes over the inside edge of the planted boot?
function supportRoom(foot,center,direction,across,ahead,scale,grip) {
  const offset=foot.position.clone().sub(center);
  const inward=foot.s*direction.dot(across);
  const edge=inward>.25 ? (foot.s*offset.dot(across)-.062*scale)/inward : Infinity;
  offset.addScaledVector(across,-foot.s*.094*scale).addScaledVector(ahead,.032*grip*scale);
  const along=offset.dot(direction);
  const reach=scale*(.388+.069*abs(direction.dot(ahead)));
  return max(0,min(edge,along+Math.sqrt(max(0,reach*reach+along*along-offset.lengthSq()))));
}

// A fast camera turn can outrun the next step. Unwind around the lug
// touching the floor, using the same heel/toe pivots as footContact.
function pivotBoot(foot,yaw,scale,dt) {
  const twist=turn(yaw+foot.s*.09-foot.angle);
  const swivel=clamp(twist-clamp(twist,-.78,.78),-16*dt,16*dt);
  if (abs(swivel)<1e-6) return;
  const before=foot.angle, pivot=foot.pitch>0 ? .189 : -.063;
  foot.angle+=swivel;
  foot.pitch=pivot>0 ? max(.12,foot.pitch) : min(-.09,foot.pitch);
  foot.position.addScaledVector(v(sin(before)-sin(foot.angle),cos(before)-cos(foot.angle)),scale*pivot);
}

// On a sudden reversal the nearest way around a boot can be behind its
// heel, not sideways. Resolve the swinging sole against the support capsule.
function clearBoot(foot,planted,scale) {
  const p=foot.position.clone().sub(planted.position).applyAxisAngle(up,-planted.angle).divideScalar(scale);
  const angle=foot.angle-planted.angle;
  for (const lug of sole) {
    const x=p.x+lug*sin(angle), z=p.z+lug*cos(angle);
    const dz=z-clamp(z,sole[0],sole[2]), distance=hypot(x,dz);
    if (distance>=.15) continue;
    const shift=.15/max(.0001,distance)-1;
    p.x+=x*shift;
    p.z+=dz*shift;
  }
  foot.position.copy(p).multiplyScalar(scale).applyAxisAngle(up,planted.angle).add(planted.position);
}

// Replay can go backwards or skip ahead. Store solved world contacts and
// inertial responses, not a mutable walk plan. Angles are kept unwrapped.
// Audio reads the beat at the front and the two contact tuples at the end.
function pose(legs,frame) {
  const [beat,pace,forward,side,drive,bank,spin,swing,transfer,grip,load,rest,brisk,phase,second]=frame;
  legs.forEach((leg,i)=>{
    const [x,z,angle,lift,pitch]=frame.slice(-10+i*5);
    leg.plant.set(x,0,z);
    Object.assign(leg,{angle,lift,pitch});
  });
  return {beat,pace,forward,side,drive,bank,spin,swing,transfer,grip,load,rest,brisk,phase,second};
}

export function createFooting() {
  let previous,boots,step,beat,lagX,lagZ,spin,swing,grip,load,rest,brisk,second;
  return (state,dt,scale,legs,heavy,wheels)=>{
    const h=state.hero;
    if (!h?.free) {
      if (!state.replaying) {
        previous=null;
        if (state.footing) state.footing=null;
      }
      return null;
    }
    if (state.footing && (state.replaying || !dt)) return pose(legs,state.footing);
    const center=v(state.player/60,state.lane/60);
    const carry=(heavy || !!state.carrying?.length) && !h.pushing;
    const full=carry&&state.carrying?.length>1;
    const reset=!previous || previous.scale!==scale || center.distanceTo(previous.center)>.55 ||
      state.reduced && state.speed<.035;
    // A look flick can turn the upper body much faster than two feet can
    // swap places. Let the stepping frame catch up through a pivot.
    const rotation=reset ? 0 : clamp(turn(h.bodyYaw-previous.yaw),-7*dt,7*dt);
    const yaw=reset ? h.bodyYaw : previous.yaw+rotation;
    if (reset) {
      boots=legs.map(({s})=>({s,position:neutral(s,center,yaw,scale),
        angle:yaw+s*.115,lift:0,pitch:0}));
      step=null;
      beat=spin=swing=rest=brisk=lagX=lagZ=0;
      grip=Number(!!h.pushing);
      load=+carry;
      second=+full;
    }
    const delta=reset ? v() : center.clone().sub(previous.center);
    previous={center,yaw,scale};
    // The cart can turn the root about its axle, or a blocked wheel can
    // cancel a whole input. Measure the final displacement in both cases.
    const velocity=delta.clone().divideScalar(dt||1);
    const speed=velocity.length();
    const pace=min(1,speed/(h.pushing?1.32:carry?1.33:1.62));
    const direction=velocity.clone().normalize();
    const across=v(cos(yaw),-sin(yaw)), ahead=v(sin(yaw),cos(yaw));
    const forward=direction.dot(ahead), side=direction.dot(across);
    const lag=1-Math.exp(-dt*10);
    lagX=lerp(lagX,velocity.x,lag);
    lagZ=lerp(lagZ,velocity.z,lag);
    const thrust=v(velocity.x-lagX,velocity.z-lagZ).multiplyScalar(1.55).clampLength(0,1);
    spin=lerp(spin,clamp(rotation/(dt||1)/3,-1,1),lag);
    brisk=lerp(brisk,smoothstep(speed,1.83,3.05),lag);
    grip=clamp(grip+(h.pushing ? 6 : -8)*dt,0,1);
    load=clamp(load+(carry ? 4 : -4)*dt,0,1);
    second=clamp(second+(full ? 4 : -4)*dt,0,1);
    const moving=pace>.035 && speed>.035;
    // A side step opens with the leading boot and closes with the other.
    // Shorten its beat so neither hip needs to pass the supporting ankle.
    const pivot=smoothstep(abs(rotation)/(dt||1),2.4,8);
    const strideLimit=forward<0?.54+.1*brisk:.736+.066*brisk-.046*grip;
    const length=min(strideLimit*scale,.388*scale/hypot(.48*forward,side),speed*.48+.03)*(1-.34*pivot);
    if (!step) {
      const error=boots.map(({s,position,angle})=>position.distanceTo(neutral(s,center,yaw,scale))+
        .11*abs(turn(angle-yaw-s*.115)));
      if (moving || max(...error)>.066) {
        const lead=abs(side)>.29 ? Math.sign(side) : (forward<0 ? 1 : -1);
        const s=moving ? lead : error[0]>error[1] ? -1 : 1;
        step={s,phase:0,first:true};
      } else {
        for (const boot of boots) boot.pitch=0;
      }
    }
    let transfer=0, counterStep=0;
    if (step && dt>0) {
      const {s}=step, boot=boots[s<0?0:1], planted=boots[s<0?1:0];
      const stride=length*(step.first ? .54+.46*abs(side) : 1);
      const room=supportRoom(planted,center,direction,across,ahead,scale,grip);
      const distance=delta.length();
      const catchUp=(1-step.phase)*distance/max(.001,room+distance);
      const rate=moving ? max(distance/max(.04,stride),catchUp) : dt/.295;
      // Once the descending lug reaches the wet contact band, finish the
      // roll in place. During a rise this pose is only a blend target.
      const seated=step.phase>.55 && boot.lift*scale<.011 && !state.servicePose && !state.reduced;
      // On an abrupt reversal finish the recovery step before the moving
      // pelvis can drag the support leg past its extension limit.
      const recover=smoothstep(speed,1.78,2.65)*(1-smoothstep(room,0,.23));
      const next=step.phase+clamp(max(rate,abs(rotation)/.98),dt/.5,dt/(.13-.059*recover));
      step.phase=next>1-1e-6 ? 1 : next;
      const t=step.phase, u=smoothstep(t,.13-.095*brisk,1), arc=4*u*(1-u);
      const roll=forward*pace;
      const strike=roll*(roll<0 ? -.31 : -.225+.086*brisk);
      const release=roll*(roll<0 ? .19 : .46+.18*brisk)+.17*max(0,-planted.s*side)*pace;
      step.strike??=planted.pitch;
      planted.pitch=step.strike*(1-smoothstep(t,0,.21))+release*smoothstep(t,.65-.08*brisk,1);
      if (u>0) pivotBoot(planted,yaw,scale,dt);
      const coast=clamp(speed/.5,0,1);
      const facing=yaw+spin*(.55-.33*t);
      const angle=facing+s*(.114-.05*coast+.068*abs(side)*pace)+.22*side*forward;
      const advance=forward*length*.47+scale*lerp(s*.039,h.pushing ? -.052 : -.021,coast);
      const width=s*(scale*(.119-.015*coast)+max(0,s*side*length)*.85);
      const landing=v(width,advance).applyAxisAngle(up,facing).add(center)
        .addScaledVector(direction,min(room,stride*(1-t)));
      landing.add(soleOffset(landing,angle,planted,s,facing,scale));
      if (!step.from) {
        step.from=boot.position.clone();
        step.angle=boot.angle;
        step.aim=landing.clone();
        step.toe=boot.angle+turn(angle-boot.angle);
        step.roll=boot.pitch;
      }
      // Re-aim in flight, limiting late corrections when the stick reverses.
      step.aim.add(landing.sub(step.aim).clampLength(0,max(3.5*dt,2.35*distance)));
      step.toe+=clamp(turn(angle-step.toe),-6*dt,6*dt);
      // Leave enough reach for the next support interval even if the stick
      // changed direction after this step was planned.
      if (u>0 && !seated) {
        const nextAngle=lerp(step.angle,step.toe,u);
        boot.angle+=clamp(turn(nextAngle-boot.angle),-14*dt,14*dt);
        const point=step.from.clone().lerp(step.aim,u).addScaledVector(across,s*.021*arc);
        const hip=center.clone().addScaledVector(across,s*.094*scale)
          .addScaledVector(direction,.109*pace*u);
        point.sub(hip).clampLength(0,scale*(.57-.31*u)).add(hip);
        // A boot covers two step lengths in one swing. A fixed world-speed
        // cap left the fast traveller chasing a footprint behind the hips.
        boot.position.add(point.sub(boot.position).clampLength(0,max(6*dt,3.8*distance)));
        clearBoot(boot,planted,scale);
      }
      boot.lift=(.031+.023*pace+.043*brisk)*Math.sqrt(arc)*(1.22-.52*u);
      boot.pitch=lerp(step.roll,strike,u)+roll*arc*(.18+.21*brisk-.29*u);
      transfer=s*sin(t*PI);
      counterStep=-s*cos(t*PI)*(step.first?smoothstep(t,0,.72):1);
      if (t===1) {
        beat++;
        step=moving ? {s:-s,phase:max(0,next-1)} : null;
      }
    }
    const spread=boots[1].position.clone().sub(boots[0].position).dot(ahead);
    const counter=clamp(spread/(.55*scale)+.26*abs(side)*counterStep,-1,1)*pace;
    swing=lerp(swing,counter,1-Math.exp(-dt*22));
    rest=clamp(rest+(step || grip || load ? -5 : 1)*dt,0,1);
    const compression=state.reduced?0:(h.kick??0)*(h.pushing?.78:.29);
    const frame=[beat+(step?.phase??0),pace,forward,side,thrust.dot(ahead)+compression,thrust.dot(across),
      spin,swing,transfer,grip,load,rest,brisk,counterStep,second];
    for (const {fork,wheel} of wheels) frame.push(fork.rotation.y,wheel.rotation.x);
    for (const f of boots) frame.push(f.position.x,f.position.z,f.angle,f.lift,f.pitch);
    if (!state.replaying) state.footing=Object.freeze(frame);
    return pose(legs,frame);
  };
}

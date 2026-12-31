import { clearHall, fireClearance, stopPatrol, walkInput } from './patrol.mjs';
import { dock } from './motion.mjs';
import { arrive } from './shift.mjs';
import { detour } from './walk-path.mjs';
import { bounds, clearAisle } from './aisle-layout.mjs';

const {sin,cos,atan2,hypot,PI}=Math;
const units=60;
const wrap=a=>atan2(sin(a),cos(a));
const dockYaw=atan2(dock[0]+dock[1]/.63,dock[1]/.63-dock[0]);
const reach=.87;
const gripTravel=.044;
const substep=1/120;
const serviceLane=64/units;
const crewGap=.68;
export const riseTime=.66;

export function operatorPosition(p) {
  if(p.servicePose)return p.servicePose;
  return [p.player/units,p.hero.free?p.lane/units:.58];
}

// Leave a person-width bypass beyond parked equipment, including beside
// the open field case at the west end. The map shows the same brake zone.
export function brakeZone(job) {
  const x=job.target/units;
  return {left:job.type==='fire'?-6.23:Math.max(-2.39,x-1.48),
    right:job.type==='fire'?-5.27:x+1.48,front:1.83,back:2.34};
}

export function enableHero(state,job) {
  const x=state.player/units,z=state.lane/units;
  const yaw=atan2(job.bay*.8+.4-x,z);
  state.parked??=state.player;
  state.hero={
    yaw,pitch:-.12,bodyYaw:PI-yaw,free:true,
    vx:0,vz:0,turn:0,tilt:0,keys:new Set(),axis:[0,0],
    cartX:state.parked/units+reach*sin(dockYaw),cartZ:64/units+reach*cos(dockYaw),
    cartYaw:dockYaw,pushing:false,aim:null,align:false,turnToUse:false,lamp:false,
    hit:0,kick:0,recovery:0,knee:0,cartVx:0,cartVz:0,steerYaw:null,cartTime:0,
  };
  state.heading=PI-yaw;
  state.speed=state.distance=0;
  state.cycle=-.52*PI;
}

export function objective(state,job) {
  const h=state.hero;
  const x=state.player/units,z=state.lane/units;
  const remote=job.type==='fire';
  if(h.pushing) {
    const {left,right,front,back}=brakeZone(job);
    const targetX=(left+right)/2,targetZ=(front+back)/2;
    const yaw=atan2(targetX-h.cartX,h.cartZ-targetZ);
    const distance=hypot(h.cartX-targetX,h.cartZ-targetZ);
    const close=h.cartX>=left&&h.cartX<=right&&h.cartZ>=front&&h.cartZ<=back;
    return {kind:'park',label:'BRAKE',targetX,targetZ,distance,yaw,bearing:wrap(yaw-h.yaw),close,ready:close};
  }
  const take=state.collecting;
  const slotX=take?h.cartX-reach*sin(h.cartYaw):job.target/units;
  const slotZ=take?h.cartZ-reach*cos(h.cartYaw):serviceLane;
  const targetX=take?h.cartX:remote?slotX-.23:job.bay*.8+.4;
  const targetZ=take?h.cartZ:remote?.52:.23;
  const distance=hypot(slotX-x,slotZ-z);
  const close=distance<.69&&z>=.72&&clearHall(slotX,slotZ);
  const yaw=close?atan2(targetX-x,z-targetZ):atan2(slotX-x,z-slotZ);
  const bearing=wrap(yaw-h.yaw);
  return {kind:take?'take':'work',label:take?'CART':remote?'EXIT':job.rack,
    slotX,slotZ,targetX,targetZ,yaw,bearing,distance,close,ready:close&&Math.abs(bearing)<1.15};
}

export function stopHero(state) {
  if(!state.hero)return;
  stopPatrol(state.hero);
  state.hero.command?.keys.clear();
  state.hero.destination=null;
  state.hero.cartVx=state.hero.cartVz=state.hero.cartTime=0;
  state.hero.steerYaw=null;
  state.hero.brisk=false;
  state.speed=0;
  state.hero.aim=null;
  state.hero.turnToUse=false;
}

export function setCommand(state,enabled) {
  const h=state.hero;
  if(!h||enabled&&(!h.free||h.pushing||h.align||h.turnToUse))return false;
  stopHero(state);
  h.command=enabled?{x:state.player/units,z:state.lane/units,keys:new Set(),wide:!!state.aisle}:null;
  if(enabled) {
    state.visor=false;
    panCommand(h.command,0,0);
  }
  return true;
}

export function panCommand(view,dx,dz) {
  if(view.wide) {
    view.x=Math.max(bounds.x0,Math.min(bounds.x1,view.x+dx));
    view.z=Math.max(bounds.z0,Math.min(bounds.z1,view.z+dz));
    return;
  }
  view.x=Math.max(-5.1,Math.min(7.4,view.x+dx));
  view.z=Math.max(-2.1,Math.min(2.8,view.z+dz));
}

export function faceGoal(state,job) {
  const h=state.hero;
  const goal=objective(state,job);
  const y=goal.kind==='take'?1.02:job.type==='coolant'?(state.step?.46:.63):
    job.type==='thermal'?1.48:job.type==='fire'?1.11:state.step?.96:1.21;
  const distance=hypot(goal.targetX-state.player/units,goal.targetZ-state.lane/units);
  h.aim=goal.yaw;
  h.aimPitch=goal.kind==='park'?-.3:goal.close?atan2(y-(state.ponytail?1.6:1.72),distance):-.12;
  h.turn=h.tilt=0;
}

export function engage(state,job) {
  const h=state.hero;
  if(!h||state.phase!=='walk'||h.align||!objective(state,job).ready)return false;
  stopHero(state);
  if(h.pushing) {
    h.pushing=false;
    state.parked=state.player;
  } else h.align=true;
  return true;
}

export function requestUse(state,job) {
  const h=state.hero;
  if(!h||state.phase!=='walk'||h.align||h.turnToUse)return false;
  const goal=objective(state,job);
  if(!goal.close)return false;
  if(goal.ready)return engage(state,job);
  stopHero(state);
  faceGoal(state,job);
  h.turnToUse=true;
  return true;
}

export function stepAway(state) {
  if(!state.hero||state.phase!=='repair')return false;
  state.phase='walk';
  state.hint='';
  state.hero.free=true;
  return true;
}

// A deliberate interaction plants the last foot beside the fixture. Passing
// the station, even at touching distance, never starts an automatic repair.
function plant(state,job,tick) {
  const h=state.hero;
  const goal=objective(state,job);
  const dx=goal.slotX-state.player/units,dz=goal.slotZ-state.lane/units;
  const pace=state.reduced?Infinity:1.48;
  const t=goal.distance?Math.min(1,tick*pace/goal.distance):1;
  state.player+=dx*t*units;
  state.lane+=dz*t*units;
  h.yaw+=wrap(goal.yaw-h.yaw)*Math.min(1,12*tick);
  if(t===1){
    h.align=false;
    stopHero(state);
    if(state.collecting) {
      state.collecting=false;
      h.pushing=true;
      h.bodyYaw=h.cartYaw;
      h.yaw+=wrap(PI-h.cartYaw-h.yaw);
    } else {
      h.free=false;
      arrive(state);
    }
  }
  return goal.distance*t;
}

function canRoll(state,job,u,v,other) {
  if(state.aisle){
    if(other){
      const [x,z]=other,h=state.hero;
      const gap=hypot(u-x,v-z);
      if(gap<.75&&gap<hypot(h.cartX-x,h.cartZ-z))return false;
    }
    return clearAisle(u,v,.25)&&fireClearance(u,v,state,job)>=.25;
  }
  return v>.88&&clearHall(u,v,.09)&&fireClearance(u,v,state,job)>=.12;
}

function canMove(state,job,x,z,other,fromX=state.player/units,fromZ=state.lane/units) {
  const h=state.hero;
  if(!(state.aisle?clearAisle(x,z):clearHall(x,z)))return false;
  if(other) {
    const [u,v]=other;
    const gap=hypot(x-u,z-v);
    if(gap<crewGap&&gap<hypot(fromX-u,fromZ-v))return false;
  }
  if(!h.pushing){
    const gap=hypot(x-h.cartX,z-h.cartZ);
    if(gap<.72&&(!state.aisle||gap<=hypot(fromX-h.cartX,fromZ-h.cartZ)))return false;
  }
  // A fire can start beside us between calls. Allow retreat, not re-entry.
  const gap=fireClearance(x,z,state,job);
  return gap>=0||gap>=fireClearance(fromX,fromZ,state,job);
}

export function walkTo(state,job,x,z,face=false) {
  const h=state.hero;
  if(!h?.free||h.pushing||h.align||h.turnToUse||h.keys.size||h.axis[0]||h.axis[1])return false;
  const other=state.partner&&operatorPosition(state.partner);
  if(!Number.isFinite(x)||!Number.isFinite(z)||fireClearance(x,z,state,job)<0||!canMove(state,job,x,z,other))return false;
  const start={x:state.player/units,z:state.lane/units};
  const bends=detour(start,{x,z},(u,v,a,b)=>canMove(state,job,u,v,other,a,b));
  if(!bends)return false;
  h.aim=null;
  h.destination={x,z,face,bends,best:Infinity,stalled:0};
  return true;
}

function approach(state,job,input,tick) {
  const h=state.hero,order=h.destination;
  if(h.axis[0]||h.axis[1]||h.keys.size&&!state.aisle) {
    h.destination=null;
    return;
  }
  const bend=order.bends.at(-1),target=bend??order;
  const dx=target.x-state.player/units,dz=target.z-state.lane/units;
  const distance=hypot(dx,dz);
  if(bend&&distance<(state.aisle?.035:.001)) {
    // Start the next clearance-tested leg without drifting past the bend.
    h.vx=h.vz=0;
    order.bends.pop();
    order.best=Infinity;
    return;
  }
  if(!bend&&distance<.025) {
    h.destination=null;
    if(state.aisle&&!h.pushing)h.vx=h.vz=0;
    if(order.face)faceGoal(state,job);
    return;
  }
  if(distance<order.best-.003) {
    order.best=distance;
    order.stalled=0;
  } else if((order.stalled+=tick)>.55) {
    h.destination=null;
    return;
  }
  const scale=1/Math.max(.32,distance);
  input.x=dx*scale;
  input.z=dz*scale;
  if(h.command||order.turn) {
    const turn=wrap(atan2(dx,-dz)-h.yaw);
    h.yaw+=Math.max(-4.6*tick,Math.min(4.6*tick,turn));
  }
}

function glance(h,dx,dz,tick,radius) {
  if(hypot(dx+h.vx*tick,dz+h.vz*tick)>=radius)return;
  const inward=Math.min(0,dx*h.vx+dz*h.vz)/Math.max(.001,dx*dx+dz*dz);
  h.vx-=dx*inward;
  h.vz-=dz*inward;
}

function brushPast(h) {
  if(h.recovery>0)return;
  h.contact='crew';
  h.kick=h.strength=.22;
  h.recovery=.62;
  h.hit++;
}

// The recorded hand must still arrive on the valve's original plant tick.
// Anticipate a crossing along the row before the shoulders actually meet.
function yieldStep(state,job,other,du,dv,tick) {
  const h=state.hero;
  const [u,v]=other;
  const x=state.player/units,z=state.lane/units;
  const dx=x-u,dz=z-v,gap=hypot(dx,dz);
  if(gap>1.86)return 0;
  const closing=(dx*du+dz*dv)/Math.max(.01,gap);
  if(gap>=crewGap&&closing<=0)return 0;
  const ax=gap?dx/gap:0,az=gap?dz/gap:1;
  const normal=Math.max(0,crewGap-gap);
  const side=(dz<0&&v>.72+crewGap)||v>3.16-crewGap?-1:1;
  if(dx*du>0&&Math.abs(du)>Math.abs(dv)&&Math.abs(dz)<crewGap) {
    const approach=Math.min(1,Math.max(0,(1.77-Math.abs(dx))/.42));
    const step=Math.min(1.24*tick,Math.abs(du)*.81,(crewGap-side*dz)*(1-Math.exp(-tick*16)));
    const lane=z+side*step*approach;
    if(hypot(dx,lane-v)>=crewGap&&canMove(state,job,x,lane)) {
      state.lane=lane*units;
      return Math.abs(lane-z);
    }
  }
  if(!normal)return 0;
  const across=Math.min(tick*.9,Math.max(0,closing)*.86)*Math.abs(ax);
  for(const slide of [across*side,-across*side,0]) {
    const a=x+ax*normal-az*slide*Math.sign(ax);
    const b=z+az*normal+Math.abs(ax)*slide;
    if(!canMove(state,job,a,b))continue;
    state.player=a*units;
    state.lane=b*units;
    if(normal>1e-6)brushPast(h);
    return hypot(a-x,b-z);
  }
  return 0;
}

function advance(state,job,tick,other) {
  const h=state.hero;
  const x=state.player/units,z=state.lane/units;
  const dx=x-h.cartX,dz=z-h.cartZ;
  // Brush past a kneeling colleague without playing a metal impact.
  if(other) {
    const beforeX=h.vx,beforeZ=h.vz;
    glance(h,x-other[0],z-other[1],tick,crewGap);
    if(hypot(beforeX-h.vx,beforeZ-h.vz)>.48)brushPast(h);
  }
  const vx=h.vx,vz=h.vz,wx=h.cartVx,wz=h.cartVz;
  // Slide around the parked cart as a pair of axes. Treating them separately
  // can pin a technician between the curved trolley and a fresh cordon.
  if(!h.pushing)glance(h,dx,dz,tick,.72);
  const free=(u,v,cartU,cartV)=>canMove(state,job,x+u*tick,z+v*tick,other)&&
    (!h.pushing||canRoll(state,job,h.cartX+cartU*tick,h.cartZ+cartV*tick,other));
  if(!free(h.vx,h.vz,wx,wz)) {
    if(!free(h.vx,0,wx,0))h.vx=h.cartVx=0;
    if(!free(h.vx,h.vz,h.cartVx,wz))h.vz=h.cartVz=0;
  }
  let lost=hypot(vx-h.vx,vz-h.vz);
  if(h.pushing)lost=Math.max(lost,hypot(wx-h.cartVx,wz-h.cartVz));
  if(lost>.48&&h.recovery<=0) {
    const wheeled=h.pushing||hypot(dx,dz)<.745;
    h.contact=wheeled?'cart':z<.82?'rack':'stop';
    h.strength=Math.min(1,lost/1.32);
    h.kick=h.strength;
    h.hit++;
    h.recovery=.24;
    if(h.pushing) {
      const reboundX=h.vx-(vx-h.vx)*.24,reboundZ=h.vz-(vz-h.vz)*.24;
      const wheelX=h.cartVx-(wx-h.cartVx)*.07,wheelZ=h.cartVz-(wz-h.cartVz)*.07;
      if(free(reboundX,reboundZ,wheelX,wheelZ)){
        h.vx=reboundX;
        h.vz=reboundZ;
        h.cartVx=wheelX;
        h.cartVz=wheelZ;
      }
    }
  }
  state.player+=h.vx*tick*units;
  state.lane+=h.vz*tick*units;
  return hypot(h.vx,h.vz)*tick;
}

function pushCart(state,job,tick,other,x,z) {
  const h=state.hero;
  const driving=x||z;
  if(!driving&&h.steerYaw==null)return 0;
  const yaw=h.steerYaw??h.cartYaw;
  const rx=reach*sin(yaw),rz=reach*cos(yaw);
  const fx=h.cartX-state.player/units-rx,fz=h.cartZ-state.lane/units-rz;
  // The operator catches up to the rolling load instead of pulling it back.
  const mass=state.aisle?1+.24*(h.cargo??0):1;
  const response=1-Math.exp(-tick*(!driving?24:h.recovery>.14?2.25:7.5)/mass);
  h.vx+=((driving?x:8*fx)-h.vx)*response;
  h.vz+=((driving?z:8*fz)-h.vz)*response;
  if(!driving&&!h.cartVx&&!h.cartVz&&hypot(h.vx,h.vz)<1e-5&&hypot(fx,fz)<1e-5) {
    h.vx=h.vz=0;
    h.steerYaw=null;
    return 0;
  }
  // Mass-normalised grip forces in world axes. Brace before reaching the
  // arm limit. Rolling resistance (0.8 m/s^2) cannot reverse the wheels.
  const grip=Math.max(14,760*hypot(fx,fz));
  const wx=h.cartVx+tick*(grip*(h.vx-h.cartVx)-144*fx);
  const wz=h.cartVz+tick*(grip*(h.vz-h.cartVz)-144*fz);
  const speed=hypot(wx,wz);
  const roll=speed?Math.max(0,1-.8*tick/speed):0;
  h.cartVx=wx*roll;
  h.cartVz=wz*roll;
  const ex=fx+tick*(h.cartVx-h.vx),ez=fz+tick*(h.cartVz-h.vz);
  const bend=hypot(ex,ez);
  if(bend>gripTravel) {
    h.cartVx=h.vx+(gripTravel*ex/bend-fx)/tick;
    h.cartVz=h.vz+(gripTravel*ez/bend-fz)/tick;
  }
  const moved=advance(state,job,tick,other);
  h.cartX+=tick*h.cartVx;
  h.cartZ+=tick*h.cartVz;
  // Steer around the axle. At a blocked wheel let the elbows settle
  // without driving through the stop or disturbing the sliding axis.
  const aim=yaw+Math.max(-1.14*moved,Math.min(1.14*moved,wrap(PI-h.yaw-yaw)));
  const u=state.player/units+rx-reach*sin(aim)+(h.vx||h.cartVx?0:fx*16*tick);
  const v=state.lane/units+rz-reach*cos(aim)+(h.vz||h.cartVz?0:fz*16*tick);
  if(canMove(state,job,u,v,other)) {
    h.steerYaw=aim;
    state.player=u*units;
    state.lane=v*units;
  } else h.steerYaw=yaw;
  const bar=atan2(h.cartX-state.player/units,h.cartZ-state.lane/units);
  h.cartYaw+=wrap(bar-h.cartYaw);
  h.bodyYaw=h.cartYaw;
  return moved;
}

function followAim(h,tick,reduced) {
  if(h.aim==null)return;
  const delta=wrap(h.aim-h.yaw),tilt=h.aimPitch-h.pitch;
  const angle=hypot(delta,tilt);
  const t=reduced||angle<.003?1:Math.min(1,12*tick,2.65*tick/angle);
  h.yaw+=delta*t;
  h.pitch+=tilt*t;
  if(t===1)h.aim=null;
}

export function heroStep(state,job,dt,otherActor=state.partner) {
  const h=state.hero;
  if(!h||state.patrol||state.inspect!=null||state.station!=null)return false;
  if(!h.free) {
    if(state.aisle) {
      followAim(h,dt,state.reduced);
      walkInput(h,dt,state.reduced);
    }
    if(state.partner)[h.otherX,h.otherZ]=operatorPosition(state.partner);
    const low=job.type==='coolant'&&(state.phase==='repair'||state.phase==='work');
    h.knee=low&&!state.reduced?Math.min(1,h.knee+dt/riseTime):0;
    return false;
  }
  const keys=h.command?.keys;
  if(keys?.size) {
    const dx=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
    const dz=Number(keys.has('KeyS'))-Number(keys.has('KeyW'));
    const travel=dt*3.8/(state.zoom*Math.max(1,hypot(dx,dz)));
    panCommand(h.command,dx*travel,dz*travel);
  }
  const heavy=state.route==='foot'&&(!!state.plant||job.type==='power'||job.type==='thermal');
  const brisk=h.brisk||h.cruise;
  const pace=state.aisle?(h.pushing?(brisk?3.54:2.6)/(1+.06*(h.cargo??0)):
    (brisk?3.12:1.78)/(1+.06*(state.carrying?.length??0))):h.pushing?1.32:heavy?1.33:1.62;
  // Never split a grip impulse across fractional display frames.
  if(h.pushing) {
    h.cartTime+=dt;
    dt=Math.floor(h.cartTime/substep+1e-9)*substep;
    h.cartTime-=dt;
  }
  let other;
  if(otherActor&&dt>0) {
    const [u,v]=operatorPosition(otherActor);
    const x=h.otherX??u,z=h.otherZ??v;
    other=[x,z,(u-x)/dt,(v-z)/dt];
    h.otherX=u;h.otherZ=v;
  }
  let distance=0,yielded=0;
  for(let left=dt;left>1e-9;){
    const tick=h.pushing?substep:Math.min(left,substep);
    left-=tick;
    h.recovery=Math.max(0,h.recovery-tick);
    h.kick*=Math.exp(-tick*14);
    if(other) {
      const du=other[2]*tick,dv=other[3]*tick;
      other[0]+=du;
      other[1]+=dv;
      if(!h.align&&!state.aisle)yielded+=yieldStep(state,job,other,du,dv,tick);
    }
    if(h.turnToUse) {
      if(h.keys.size||h.axis[0]||h.axis[1]||h.aim==null){
        h.turnToUse=false;
        h.aim=null;
      } else if(state.reduced||Math.abs(wrap(h.yaw-h.aim))<.24) {
        if(state.reduced)h.yaw=h.aim;
        h.turnToUse=false;
        engage(state,job);
      }
    }
    if(h.align){
      distance+=plant(state,job,tick);
      if(!h.align)break;
      continue;
    }
    followAim(h,tick,state.reduced);
    const input=walkInput(h,tick,state.reduced);
    if(h.destination)approach(state,job,input,tick);
    const {x,z}=input;
    // Side travel opens the hips under a steady gaze. Keep the exact
    // input ray on diagonals, just shorten the stride when backing up.
    const across=x*cos(h.yaw)+z*sin(h.yaw);
    const back=Math.max(0,z*cos(h.yaw)-x*sin(h.yaw));
    const lateral=h.pushing?.235*across*across:0;
    h.knee=state.reduced?0:Math.max(0,h.knee-tick/riseTime);
    const lift=Math.min(1,Math.max(0,(h.knee-.09)/.52));
    const rate=pace*(1-(h.pushing?.1:.29)*back*back-lateral)*(1-.93*lift*lift*(3-2*lift));
    if(h.pushing){
      distance+=pushCart(state,job,tick,other,x*rate,z*rate);
      continue;
    }
    const response=1-Math.exp(-tick*(state.reduced?34:state.aisle?(x||z?18:25):x||z?13:19));
    h.vx+=(x*rate-h.vx)*response;
    h.vz+=(z*rate-h.vz)*response;
    distance+=advance(state,job,tick,other);
    const open=1.29*across*(1-.91*back);
    const turn=wrap(PI-h.yaw-open-h.bodyYaw);
    h.bodyYaw+=Math.max(-6.1*tick,Math.min(6.1*tick,turn*(1-Math.exp(-tick*13))));
  }
  if(dt||!h.pushing)state.speed=h.free?Math.min(1,(distance+yielded)/Math.max(.0001,dt*pace)):0;
  if(state.speed>.01)state.heading=atan2(h.vx,h.vz);
  state.distance+=distance*units;
  // Count the involuntary step for gait but not as another command:
  // charging it would advance the very recording that pushed us.
  state.cycle+=(distance+yielded)/.64*PI;
  const dx=job.bay*.8+.4-state.player/units,dz=.17-state.lane/units;
  state.soundDistance=hypot(dx,dz);
  const depth=Math.max(.1,state.soundDistance);
  state.soundPan=(dx*cos(h.yaw)+dz*sin(h.yaw))/depth;
  h.front=(dx*sin(h.yaw)-dz*cos(h.yaw))/depth;
  h.occluded=state.lane<0;
  return state.speed>.01||h.keys.size>0||!!keys?.size||!!h.destination||h.aim!=null||h.align||h.kick>.002||
    Math.abs(h.turn)+Math.abs(h.tilt)>.002||
    (h.pushing?!!(h.cartVx||h.cartVz||h.axis[0]||h.axis[1]):Math.abs(wrap(PI-h.yaw-h.bodyYaw))>.002);
}

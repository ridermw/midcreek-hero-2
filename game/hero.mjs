import { clearHall, fireClearance, stopPatrol, walkInput } from './patrol.mjs';
import { dock } from './motion.mjs';
import { arrive } from './shift.mjs';

const {sin,cos,atan2,hypot,PI}=Math;
const units=60;
const wrap=a=>atan2(sin(a),cos(a));
const dockYaw=atan2(dock[0]+dock[1]/.63,dock[1]/.63-dock[0]);
const reach=.87;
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
    hit:0,kick:0,recovery:0,knee:0,flex:0,roll:0,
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
  state.speed=0;
  state.hero.aim=null;
  state.hero.turnToUse=false;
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
    h.flex=h.roll=0;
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

function canRoll(state,job,u,v) {
  return v>.88&&clearHall(u,v,.09)&&fireClearance(u,v,state,job)>=.12;
}

function canMove(state,job,x,z,other) {
  const h=state.hero;
  if(!clearHall(x,z))return false;
  if(other) {
    const [u,v]=other;
    const gap=hypot(x-u,z-v);
    if(gap<crewGap&&gap<hypot(state.player/units-u,state.lane/units-v))return false;
  }
  if(h.pushing?!canRoll(state,job,h.cartX+x-state.player/units,h.cartZ+z-state.lane/units):
    hypot(x-h.cartX,z-h.cartZ)<.72)return false;
  // A fire can start beside us between calls. Allow retreat, not re-entry.
  const gap=fireClearance(x,z,state,job);
  return gap>=0||gap>=fireClearance(state.player/units,state.lane/units,state,job);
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

// A recorded hand must arrive at the valve on its original plant tick.
// Let the free operator take a lateral step, even with a neutral stick.
function yieldStep(state,job,other,du,dv,tick) {
  const h=state.hero;
  const [u,v]=other;
  const x=state.player/units,z=state.lane/units;
  const dx=x-u,dz=z-v,gap=hypot(dx,dz);
  const closing=(dx*du+dz*dv)/Math.max(.01,gap);
  if(gap>.98||(gap>=crewGap&&closing<=0))return 0;
  const ax=gap?dx/gap:0,az=gap?dz/gap:1;
  const normal=Math.max(0,crewGap-gap);
  // Prefer the open side of the row. Cross a head-on dead centre
  // rather than letting the recording bulldoze us along the aisle.
  const side=(az<-.21&&z>.72+crewGap)||z>2.56?-1:1;
  const across=Math.min(tick*1.08,Math.max(0,closing)*.94)*Math.abs(ax);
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
  const vx=h.vx,vz=h.vz;
  // Slide around the parked cart as a pair of axes. Treating them separately
  // can pin a technician between the curved trolley and a fresh cordon.
  if(!h.pushing)glance(h,dx,dz,tick,.72);
  if(!canMove(state,job,x+h.vx*tick,z+h.vz*tick,other)) {
    if(!canMove(state,job,x+h.vx*tick,z,other))h.vx=0;
    if(!canMove(state,job,x+h.vx*tick,z+h.vz*tick,other))h.vz=0;
  }
  const lost=hypot(vx-h.vx,vz-h.vz);
  if(lost>.48&&h.recovery<=0) {
    const wheeled=h.pushing||hypot(dx,dz)<.745;
    h.contact=wheeled?'cart':z<.82?'rack':'stop';
    h.strength=Math.min(1,lost/1.32);
    h.kick=h.strength;
    h.hit++;
    h.recovery=.24;
    if(h.pushing) {
      const reboundX=h.vx-(vx-h.vx)*.24,reboundZ=h.vz-(vz-h.vz)*.24;
      if(canMove(state,job,x+reboundX*tick,z+reboundZ*tick,other)){
        h.vx=reboundX;
        h.vz=reboundZ;
      }
    }
  }
  state.player+=h.vx*tick*units;
  state.lane+=h.vz*tick*units;
  return hypot(h.vx,h.vz)*tick;
}

function pushCart(state,job,tick,moved,turn) {
  const h=state.hero;
  const sx=sin(h.cartYaw),sz=cos(h.cartYaw);
  // The hands stay on the bar. A damped arm spring drives the load along
  // its axis; on braking the wheels can outrun the operator by a few cm.
  const along=h.vx*sx+h.vz*sz;
  h.roll+=tick*(17*(along-h.roll)-185*h.flex-.65*h.roll);
  let flex=Math.max(-.056,Math.min(.046,h.flex+tick*(h.roll-along)));
  if(Math.abs(flex)<1e-6&&Math.abs(h.roll)<1e-4)flex=h.roll=0;
  const extra=flex-h.flex;
  h.cartX+=h.vx*tick;
  h.cartZ+=h.vz*tick;
  const x=h.cartX+extra*sx,z=h.cartZ+extra*sz;
  if(canRoll(state,job,x,z)){
    h.cartX=x;h.cartZ=z;
    h.flex=flex;
  } else {
    const u=state.player/units-extra*sx,v=state.lane/units-extra*sz;
    if(clearHall(u,v)&&fireClearance(u,v,state,job)>=0) {
      state.player=u*units;
      state.lane=v*units;
      h.flex=flex;
    } else h.roll=0;
  }
  if(!moved)return;
  // Steer around the axle, never around a stationary look direction.
  const yaw=h.cartYaw+Math.max(-1.14*moved,Math.min(1.14*moved,turn));
  const u=h.cartX-(reach+h.flex)*sin(yaw),v=h.cartZ-(reach+h.flex)*cos(yaw);
  if(clearHall(u,v)&&fireClearance(u,v,state,job)>=0){
    h.bodyYaw=h.cartYaw=yaw;
    state.player=u*units;
    state.lane=v*units;
  }
}

export function heroStep(state,job,dt) {
  const h=state.hero;
  if(!h||state.patrol||state.inspect!=null||state.station!=null)return false;
  if(!h.free) {
    if(state.partner)[h.otherX,h.otherZ]=operatorPosition(state.partner);
    const low=job.type==='coolant'&&(state.phase==='repair'||state.phase==='work');
    h.knee=low&&!state.reduced?Math.min(1,h.knee+dt/riseTime):0;
    return false;
  }
  const heavy=state.route==='foot'&&(!!state.plant||job.type==='power'||job.type==='thermal');
  const pace=h.pushing?1.32:heavy?1.33:1.62;
  let other;
  if(state.partner&&dt>0) {
    const [u,v]=operatorPosition(state.partner);
    const x=h.otherX??u,z=h.otherZ??v;
    other=[x,z,(u-x)/dt,(v-z)/dt];
    h.otherX=u;h.otherZ=v;
  }
  let distance=0,yielded=0;
  for(let left=dt;left>1e-9;){
    const tick=Math.min(left,1/120);
    left-=tick;
    h.recovery=Math.max(0,h.recovery-tick);
    h.kick*=Math.exp(-tick*14);
    if(other) {
      const du=other[2]*tick,dv=other[3]*tick;
      other[0]+=du;
      other[1]+=dv;
      if(!h.align)yielded+=yieldStep(state,job,other,du,dv,tick);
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
    if(h.aim!=null) {
      const delta=wrap(h.aim-h.yaw),tilt=h.aimPitch-h.pitch;
      const angle=hypot(delta,tilt);
      const t=state.reduced||angle<.003?1:Math.min(1,12*tick,2.65*tick/angle);
      h.yaw+=delta*t;
      h.pitch+=tilt*t;
      if(t===1)h.aim=null;
    }
    const {x,z}=walkInput(h,tick,state.reduced);
    // Side travel opens the hips under a steady gaze. Keep the exact
    // input ray on diagonals, just shorten the stride when backing up.
    const across=x*cos(h.yaw)+z*sin(h.yaw);
    const back=Math.max(0,z*cos(h.yaw)-x*sin(h.yaw));
    const lateral=h.pushing?.235*across*across:0;
    h.knee=state.reduced?0:Math.max(0,h.knee-tick/riseTime);
    const lift=Math.min(1,Math.max(0,(h.knee-.09)/.52));
    const rate=pace*(1-(h.pushing?.1:.29)*back*back-lateral)*(1-.93*lift*lift*(3-2*lift));
    const response=1-Math.exp(-tick*(h.recovery>.14&&h.pushing?2.25:h.pushing?7.5:state.reduced?34:x||z?13:19));
    h.vx+=(x*rate-h.vx)*response;
    h.vz+=(z*rate-h.vz)*response;
    const moved=advance(state,job,tick,other);
    distance+=moved;
    const open=h.pushing?0:1.29*across*(1-.91*back);
    const turn=wrap(PI-h.yaw-open-h.bodyYaw);
    if(h.pushing)pushCart(state,job,tick,moved,turn);
    else h.bodyYaw+=Math.max(-6.1*tick,Math.min(6.1*tick,turn*(1-Math.exp(-tick*13))));
  }
  state.speed=h.free?Math.min(1,(distance+yielded)/Math.max(.0001,dt*pace)):0;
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
  return state.speed>.01||h.keys.size>0||h.aim!=null||h.align||h.kick>.002||
    Math.abs(h.turn)+Math.abs(h.tilt)>.002||(!h.pushing&&Math.abs(wrap(PI-h.yaw-h.bodyYaw))>.002);
}

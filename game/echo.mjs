import { createShift, respond } from './shift.mjs';
import { enableHero, stopHero } from './hero.mjs';

// A synchronized impulse leaks from the plinth at the foot of the row.
// Each probe resolves 0.05 ms of travel time. Only the measurement knows
// the source; the range rings and the fix both use the quantized returns.
const metresPerMs=.343;
export const rowZ=.15;
export const separation=1.6;
export const range=pin=>pin.ms*metresPerMs;

export function startEcho(ponytail,random=Math.random) {
  const bays=[-5,-4,-3,-2,-1,0,1,2];
  const jobs=['coolant','thermal','power'].map(type=>
    [type,bays.splice(Math.floor(random()*bays.length),1)[0]]);
  const state=createShift(ponytail,false,random,false,jobs);
  enableHero(state,{bay:0});
  state.hero.yaw=state.hero.bodyYaw=state.heading=Math.PI/2;
  begin(state);
  return state;
}

function begin(state) {
  state.phase='listen';
  state.hero.free=true;
  state.scan=false;
  state.echo={pins:[],field:true};
}

export function nextEcho(state) {
  if(state.phase!=='clear')return;
  respond(state,'next');
  begin(state);
}

export function locate([a,b]) {
  if(!a||!b||Math.abs(b.x-a.x)<separation)return null;
  const along=pin=>range(pin)**2-(pin.z-rowZ)**2;
  // Subtract the two circles on the known rack line: the x^2 terms cancel.
  return (along(a)-along(b)+b.x*b.x-a.x*a.x)/(2*(b.x-a.x));
}

export function receiver(state) {
  const {pins}=state.echo;
  const x=state.player/60,z=state.lane/60;
  const offset=pins.length?Math.abs(x-pins[0].x):0;
  const gap=Math.max(0,separation-offset);
  const fix=locate(pins);
  const bay=Math.floor(x/.8);
  const near=bay>=-5&&bay<=2&&z>=.72&&z<1.72;
  const facing=Math.cos(state.hero.yaw)>.42;
  const ready=pins.length===2?near&&facing:z>=.72&&(!pins.length||gap===0);
  return {gap,fix,target:fix==null?null:Math.floor(fix/.8),bay,near,facing,ready};
}

export function faceEcho(state) {
  const {fix,near,target,bay}=receiver(state);
  const h=state.hero;
  h.turn=h.tilt=0;
  h.aim=fix==null?Math.PI/2:near&&target===bay?0:
    Math.atan2(fix-state.player/60,state.lane/60-1.08);
  h.aimPitch=fix!=null&&near?-.41:-.22;
}

export function listen(state,time=0) {
  if(state.phase!=='listen')return 'blocked';
  const {bay,ready}=receiver(state);
  if(!ready)return 'blocked';
  const {pins}=state.echo;
  const x=state.player/60,z=state.lane/60;
  if(pins.length===2) {
    if(bay!==state.jobs[state.index][1]){
      state.jobErrors++;
      state.errors++;
      state.echo={...state.echo,rejected:bay};
      return 'wrong';
    }
    stopHero(state);
    state.route='foot';
    state.phase='walk';
    state.surveyed=true;
    state.echo={...state.echo,lockedAt:time};
    return 'found';
  }
  const source=state.jobs[state.index][1]*.8+.4;
  const ms=Math.round(Math.hypot(source-x,z-rowZ)*20/metresPerMs)/20;
  state.echo={...state.echo,pins:[...pins,{x,z,ms,time}]};
  return 'ping';
}

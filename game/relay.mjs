import { createCascade, advanceCascade, selectSite, startRun } from './cascade.mjs';
import { faceGoal } from './hero.mjs';
import { incident } from './shift.mjs';
import { interpolatePose } from './playback.mjs';

// Retain only the technician, never a second hall, ripple field or live
// incident. The lead has no access to the bus, so the cell bounds the take.
export function startRelay(state) {
  if(state.phase!=='walk'||state.index!==0||state.plant.role)return false;
  state.plant.role='lead';
  state.leadTape={poses:[],events:[],strokes:[],ponytail:state.ponytail};
  // The other technician brings the field case on the second pass.
  state.route=null;
  return true;
}

export function recordLead(state,clock=state.plant?.time) {
  if(state.plant?.role!=='lead'||!['walk','repair','work'].includes(state.phase))return;
  const {poses}=state.leadTape, t=state.plant.time;
  const last=poses.at(-1);
  const {player,lane,speed,cycle,heading,hero,phase,step,progress,precision,attempted,
    jobErrors,shock,footing,servicePose,hairPose,footMarks,wet,scan}=state;
  if(last&&last.t===t&&last.phase===phase&&last.step===step)poses.pop();
  else if(last&&t-last.t<1/30-.001&&phase===last.phase&&step===last.step&&
    attempted===last.attempted&&scan===last.scan)return;
  const {yaw,bodyYaw,pitch,vx,vz,kick,free}=hero;
  poses.push({t,clock,player,lane,speed,cycle,heading,phase,step,progress,precision,attempted,ratchet:state.ratchet,
    jobErrors,shock,footing,servicePose,hairPose,footMarks,wet,scan,hero:{free,yaw,bodyYaw,pitch,vx,vz,kick,pushing:false}});
}

export function handOver(first) {
  const retry=first.plant?.role==='partner'&&['lost','done'].includes(first.phase);
  if((!retry&&first.phase!=='handoff')||first.leadTape?.events.length!==2)return null;
  const state=createCascade(!first.leadTape.ponytail,()=>.5);
  const {poses,events}=first.leadTape;
  if(!poses.length)return null;
  const last=poses.at(-1);
  if(last.t<events[1].at)poses.push({...last,phase:'work',step:1,progress:1,t:events[1].at});
  state.leadTape=first.leadTape;
  // Both passes share the same read-only assignments and measured samples.
  state.signals=first.signals;
  state.order=first.order;
  state.alternate=first.alternate;
  state.plant.leakRate=first.plant.leakRate;
  state.plant.squall=first.plant.squall;
  state.plant.role='partner';
  state.plant.next=0;
  if(!retry)first.leadTape.assisted=first.plant.assisted;
  state.plant.assisted=first.leadTape.assisted;
  state.plant.finishAt=events[1].at;
  state.plant.valveAt=events[0].at;
  state.visor=first.visor;
  state.reduced=first.reduced;
  state.player=4.51*60;
  state.phase='walk';
  selectSite(state,2);
  state.hero.yaw=-Math.PI/2;
  state.hero.bodyYaw=state.heading=-Math.PI/2;
  state.phase='paired';
  state.hero.free=true;
  syncPartner(state);
  return state;
}

export function startPartner(state,untimed=false) {
  if(state.phase!=='paired')return;
  state.phase='brief';
  const assisted=state.plant.assisted;
  startRun(state,untimed);
  state.plant.assisted||=assisted;
  faceGoal(state,incident(state));
}

export function syncPartner(state) {
  if(state.plant.role!=='partner')return;
  const {poses,ponytail}=state.leadTape;
  const t=Math.min(state.plant.time,state.plant.finishAt);
  if(state.partner?.t===t&&state.partner.event===state.plant.next)return;
  let lo=0,hi=poses.length-1;
  while(lo<hi){
    const mid=(lo+hi+1)>>1;
    if(poses[mid].t<=t)lo=mid;
    else hi=mid-1;
  }
  const a=poses[lo], b=poses[lo+1];
  const out={...a,t,hero:{...a.hero},ponytail,event:state.plant.next};
  if(b&&t>a.t&&b.t>a.t&&a.phase===b.phase&&a.step===b.step){
    interpolatePose(out,b,(t-a.t)/(b.t-a.t));
  }
  // Keep the partner checking the pressure at B07 after reseating the collar.
  if(state.plant.next===2){
    out.phase='repair';
    out.progress=out.speed=0;
    out.precision=false;
    out.step=1;
    out.hero.free=false;
  }else if(state.plant.next===1&&out.step===0) {
    out.step=1;
    out.phase='repair';
    out.progress=0;
  }
  state.partner=out;
}

export function advanceRelay(state,seconds) {
  advanceCascade(state,seconds);
  syncPartner(state);
}

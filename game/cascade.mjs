import { createShift, incident, arrive } from './shift.mjs';
import { enableHero, stopHero } from './hero.mjs';
import { valveStops } from './drive.mjs';
import { gridDown, nextEdge, returnAt } from './squall.mjs';

const memory=['step','jobErrors','locked','traced','surveyed','precision','attempted','prepared','hint'];

function remember(state) {
  return Object.fromEntries(memory.map(k=>[k,state[k]]));
}

export function createCascade(ponytail,random=Math.random) {
  const jobs=[['coolant',0],['thermal',-4],['power',2]];
  const state=createShift(ponytail,false,random,false,jobs);
  enableHero(state,incident(state));
  state.route='foot';
  state.phase='brief';
  // A 12 L local reserve. Scale orifice flow with the measured head;
  // the two readings on the technician's panel are sample-and-hold.
  const sample=state.signals[0][0];
  const flow=Math.round(14*Math.sqrt(sample.target/2.8));
  sample.extra='Flow '+flow+' L/min';
  sample.caption=[sample.channel+' '+sample.reading,sample.reference,sample.extra].join(' · ');
  state.plant={sites:jobs.map(()=>remember(state)),time:0,charge:100,low:100,water:100,temp:27,
    deficit:0,shed:false,trip:'',load:.76,peak:27,alert:0,teeth:0,leakRate:100*flow/(12*60)};
  return state;
}

export function startRun(state,untimed=false) {
  if(state.phase!=='brief')return;
  state.phase='walk';
  state.plant.untimed=state.plant.assisted=untimed;
  state.hero.free=true;
}

export function switchLoad(state) {
  const p=state.plant;
  if(!p||!['walk','repair','work','hold'].includes(state.phase))return false;
  p.shed=!p.shed;
  updateLoad(p);
  return true;
}

function demand(p,shed) {
  const power=p.sites[2];
  return shed?.59:power.done?1:power.step?.87:.76;
}

function updateLoad(p) {
  p.load=demand(p,p.shed);
  p.alert=severity(p,outlook(p));
}

export function tickPlant(state,dt) {
  if(!state.plant.untimed)advanceCascade(state,dt);
}

export function travelCost(state,metres) {
  if(state.plant.untimed)advanceCascade(state,metres/1.5);
}

function catchTooth(p) {
  if(++p.teeth===valveStops.length)p.isolatedAt=p.time;
  p.alert=severity(p,outlook(p));
}

// Split a long frame or a whole reduced-motion command at actual contact
// times. A hand parked between ratchet teeth holds the last seated flow.
export function advanceTool(state,progress,dt=0) {
  if(state.phase!=='work')return;
  const p=state.plant,from=p.time,stroke=progress-state.progress;
  const seconds=p.untimed?2.5*stroke:dt;
  if(state.index===0&&!state.step&&stroke>0) {
    while(valveStops[p.teeth]<=progress) {
      const fraction=(valveStops[p.teeth]-state.progress)/stroke;
      advanceCascade(state,from+seconds*fraction-p.time);
      if(p.trip)return;
      catchTooth(p);
      if(p.role==='lead')state.leadTape.strokes.push(p.time);
    }
  }
  advanceCascade(state,from+seconds-p.time);
  if(!p.trip)state.progress=progress;
}

export function scorecard(state) {
  const p=state.plant;
  const crewTime=p.time+(p.finishAt??0);
  // Count the lowest charge, not the charge at handover: there is no
  // reward for idling with the supply live. Service loss is in full-load seconds.
  const scores=[
    ['Repairs',Math.max(0,12+3*state.precise-4*state.errors),30],
    ['Water',Math.round(.15*p.water),15],
    ['Cell low',Math.round(.15*p.low),15],
    ['Service',Math.max(0,25-Math.round(.78*p.deficit)),25],
    [p.finishAt?'Crew time':'Time',Math.max(0,15-Math.round(.3*Math.max(0,crewTime-20))),15],
  ];
  const total=p.trip?0:scores.reduce((sum,[,value])=>sum+value,0);
  const grade=total>=92?'A+':total>=84?'A':total>=74?'B':total>=60?'C':'D';
  return {scores,total,grade};
}

export function runScore(state) {
  return scorecard(state).total;
}

export function serviceLevel(plant) {
  return Math.round(100*(plant.time?1-plant.deficit/plant.time:plant.load));
}

// The variable-speed pump backs off with the curtailed load. Flow follows
// shaft speed; the pressure needle and jet use the square of this ratio.
export function pumpSpeed(plant) {
  if(plant?.trip)return 0;
  const drive=plant?.shed?.78:1;
  return gridDown(plant)&&!plant.sites[2].step?.77*drive:drive;
}

export function leakage(p) {
  return p.sites[0].step?0:p.leakRate*pumpSpeed(p)*(1-p.teeth/valveStops.length);
}

export function loopFlow(plant) {
  const loop=plant.sites[0];
  if(plant.trip||!plant.water)return 0;
  if(loop.done)return .87*pumpSpeed(plant);
  return loop.step?.16:.16+(.4*plant.leakRate/2-.16)*leakage(plant)/plant.leakRate;
}

function trip(state,reason) {
  state.plant.trip=reason;
  state.plant.alert=3;
  state.phase='lost';
  stopHero(state);
  state.hero.free=false;
  state.hero.align=false;
  state.handsOn=false;
  state.progress=0;
}

function rates(p) {
  const [loop,fan,power]=p.sites;
  const cooling=(loop.done?.37*pumpSpeed(p):0)+(fan.done?.28:fan.step?.091:0);
  const spill=leakage(p);
  // During a utility cut, transferring B09 supports the inverter but
  // cannot recharge the reserve until the return.
  const draw=gridDown(p)?8.5*p.load+(fan.done?.43:0)-(power.step?2.1:0):
    power.step?-1.25:2.53*p.load+(fan.done?.43:0);
  // A closed valve stops the loss immediately. The loop only circulates
  // after reseating the collar. Re-energizing the bus brings back heat too.
  const equilibrium=23+39*p.load-38*cooling;
  const timeToHeat=equilibrium>40?Math.max(0,34*Math.log((equilibrium-p.temp)/(equilibrium-40))):Infinity;
  const timeToDry=spill?p.water/spill:Infinity;
  const timeToFlat=draw>0?p.charge/draw:Infinity;
  const remaining=Math.min(timeToHeat,timeToDry,timeToFlat);
  const risk=remaining===Infinity?'':remaining===timeToHeat?'Heat trip':remaining===timeToDry?'Loop dry':'Cell empty';
  return {remaining,risk,draw,spill,equilibrium};
}

function evolve(p,span,{draw,spill,equilibrium}) {
  p.time+=span;
  p.water=Math.max(0,p.water-spill*span);
  p.charge=Math.min(100,Math.max(0,p.charge-draw*span));
  p.temp=equilibrium+(p.temp-equilibrium)*Math.exp(-span/34);
}

// Forecast and integration share the same piecewise heat and draw curves.
// Do not extend the current cut to infinity or pretend recharge is assured.
export function outlook(p,shed=p.shed) {
  if(shed!==p.shed)p={...p,shed,load:demand(p,shed)};
  const now=rates(p);
  if(nextEdge(p)-p.time>=now.remaining)return now;
  const future={...p};
  let rate=now,reserve;
  for(let edge=nextEdge(future);edge-future.time<rate.remaining;edge=nextEdge(future)) {
    evolve(future,edge-future.time,rate);
    if(edge===returnAt)reserve=future.charge;
    rate=rates(future);
  }
  return {...now,risk:rate.risk,remaining:future.time-p.time+rate.remaining,reserve};
}

function severity(p,{remaining,risk}) {
  if(!risk)return 0;
  const heat=risk==='Heat trip'?p.temp:0;
  return heat>=39||remaining<=4?3:heat>=37||remaining<=12?2:heat>=34||remaining<=20?1:0;
}

function integrate(state,seconds) {
  if(!(seconds>0))return;
  const p=state.plant;
  const end=p.time+seconds;
  while(p.time<end) {
    const rate=rates(p);
    const span=Math.min(rate.remaining,Math.min(end,nextEdge(p))-p.time);
    evolve(p,span,rate);
    p.low=Math.min(p.low,p.charge);
    p.peak=Math.max(p.temp,p.peak);
    p.deficit+=span*(1-p.load);
    state.elapsed+=span;
    if(span===rate.remaining) {
      trip(state,rate.risk);
      break;
    }
  }
  state.pressure=Math.max(0,Math.min(1,(p.temp-27)/13));
  if(!p.trip)p.alert=severity(p,outlook(p));
}

function connect(state,precise) {
  if(!precise)state.plant.charge=Math.max(0,state.plant.charge-2);
  state.plant.low=Math.min(state.plant.low,state.plant.charge);
  if(!state.plant.charge)trip(state,'Cell empty');
}

export function waitUntil(state) {
  return Math.max(state.plant.finishAt??0,state.plant.squall?returnAt:0);
}

function stable(state) {
  if(state.plant.time<waitUntil(state)-1e-9) {
    state.phase='hold';
    state.hero.free=true;
    return;
  }
  state.phase='done';
  state.plant.shed=false;
  updateLoad(state.plant);
  state.plant.alert=0;
}

// The second technician can finish before the first. Split long frames
// (and whole command steps) at the recorded valve and seal contacts.
export function advanceCascade(state,seconds) {
  if(!['walk','work','repair','hold'].includes(state.phase)||!(seconds>0))return;
  const p=state.plant;
  if(state.phase==='hold')seconds=Math.min(seconds,waitUntil(state)-p.time);
  if(p.role!=='partner'||p.next===2){
    integrate(state,seconds);
    if(state.phase==='hold'&&state.history.length===3)stable(state);
    return;
  }
  const end=p.time+seconds;
  const {events,strokes}=state.leadTape;
  while(strokes[p.teeth]<=end+1e-9) {
    integrate(state,strokes[p.teeth]-p.time);
    if(p.trip)return;
    catchTooth(p);
  }
  while(p.next<events.length && events[p.next].at<=end+1e-9) {
    const action=events[p.next];
    integrate(state,action.at-p.time);
    if(p.trip)return;
    connect(state,action.precise);
    if(p.trip)return;
    p.next++;
    state.precise+=Number(action.precise);
    if(p.next===1) {
      p.sites[0].step=1;
      p.isolatedAt??=p.time;
    } else {
      p.sites[0].done=true;
      state.history.push(action.entry);
      state.errors+=action.entry.errors;
      state.marks+=action.entry.marks.score;
      if(state.history.length===3){
        stable(state);
        if(state.phase==='done')return;
      }
    }
    updateLoad(p);
  }
  integrate(state,end-p.time);
  if(state.phase==='hold'&&state.history.length===3)stable(state);
}

export function sites(state) {
  return state.jobs.map(([type,bay],i)=>{
    const saved=state.plant.sites[i];
    const partner=i===0&&state.partner;
    const data=i===state.index?state:partner||saved;
    return {type,bay,index:i,step:data.step,done:!!saved.done,pressure:state.pressure,target:bay*48+50,
      progress:partner?.phase==='work'?partner.progress:0,
      errors:data.jobErrors,sample:state.signals[i][data.step],alternate:state.alternate[i]};
  });
}

export function selectSite(state,index) {
  const {sites,role}=state.plant;
  if(assigned(role,index))return false;
  if(state.phase!=='walk'||!sites[index]||sites[index].done||state.hero.align||state.hero.turnToUse)return false;
  if(state.index===index)return true;
  stopHero(state);
  if(!sites[state.index].done)sites[state.index]=remember(state);
  state.index=index;
  Object.assign(state,sites[index]);
  return true;
}

export function assigned(role,index) {
  return role==='lead'&&index!==0||role==='partner'&&index===0;
}

export function finishOperation(state) {
  if(state.phase!=='work')return;
  advanceTool(state,1);
  state.progress=0;
  if(state.phase==='lost')return;
  // A clean connection keeps the bus alive without a restart surge.
  connect(state,state.precision);
  if(state.phase==='lost')return;
  arrive(state);
  const {sites,role,time}=state.plant;
  if(role==='lead') {
    const {poses,events}=state.leadTape;
    const last=poses.at(-1);
    if(last?.phase==='work'&&last.t<time) {
      poses.push({...last,t:time,progress:1,precision:state.precision});
    }
    events.push({at:time,precise:state.precision,entry:state.history[0]});
  }
  if(state.phase==='repair'){
    sites[state.index]=remember(state);
    if(state.index===0)state.plant.isolatedAt??=state.plant.time;
    updateLoad(state.plant);
    return;
  }
  sites[state.index]={...remember(state),done:true};
  updateLoad(state.plant);
  if(role==='lead') {
    state.phase='handoff';
    state.hero.free=true;
    return;
  }
  const open=sites.findIndex((site,i)=>!site.done&&!(role==='partner'&&i===0));
  if(open<0){
    if(state.history.length===3)stable(state);
    else {
      state.phase='hold';
      state.hero.free=true;
    }
    return;
  }
  state.phase='walk';
  state.hero.free=true;
  selectSite(state,open);
}

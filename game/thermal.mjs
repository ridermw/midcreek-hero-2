import { seeded } from './random.mjs';

// The imager, meter and tag test sample the same four 42U cabinets.
// Each strip of cells spans two rack units, indexed up from the cold floor.
export const shelves=21, lanes=13, width=4, duration=3;
const hz=60, samples=20;
const middle=(lanes-1)/2;
const cases=[
  {type:'thermal', first:-5, row:14, name:'Airflow', rule:'Find a rise above 9°C.', matches:d=>d>9},
  {type:'coolant', first:-1, row:5, name:'Coolant', rule:'Find a drop greater than 6°C.', matches:d=>d< -6},
  {type:'power', first:4, row:11, name:'Supply', rule:'Find a rise below 1°C.', matches:d=>d<1},
];

export function huntJobs(random) {
  return cases.map(({type,first})=>[type,first+Math.floor(random()*width)]);
}

function cabinet(test,fault,random) {
  const {row,type}=test;
  const base=new Float32Array(shelves*lanes);
  for(let y=0;y<shelves;y++){
    const idle=24+random()*4+.19*y;
    const cpu=2+random()*8;
    for(let x=0;x<lanes;x++){
      const core=Math.exp(-.27*(x-cpu)**2);
      base[y*lanes+x]=idle+random()*1.1+5.2*core+1.6*Math.cos(.73*y+x*.12)**2;
    }
  }
  const jitter=.92+random()*.16;
  const cold=type==='coolant', stalled=fault&&type==='thermal';
  const power=cold?(fault?-11:-2.3):stalled?8.8:fault?.19:4.3;
  const loss=stalled?.126:.54;
  const flux=Float32Array.from(base,(_,i)=>{
    const y=(Math.floor(i/lanes)-row)/(cold?1.52:2.65);
    const x=(i%lanes-middle)/(cold?2.5:3.5);
    return power*jitter*Math.exp(-.5*(x*x+y*y));
  });
  const film=[base];
  let d=new Float32Array(base.length),next=d.slice();
  // Advance excess temperature about each tray's measured idle equilibrium.
  // Heat conducts both ways; the exhaust entrains warmer air upwards.
  for(let tick=1;tick<=duration*hz;tick++) {
    const pulse=tick<=2.5*hz?1:0;
    for(let i=0;i<d.length;i++) {
      const x=i%lanes,here=d[i],below=d[i-lanes]??0,above=d[i+lanes]??here;
      const lateral=(x>0?d[i-1]-here:0)+(x+1<lanes?d[i+1]-here:0);
      const exchange=.36*(below+above-2*here)+.54*(below-here)+.48*lateral;
      next[i]=here+(pulse*flux[i]+exchange-loss*here)/hz;
    }
    [d,next]=[next,d];
    if(tick%(hz/samples)===0)film.push(base.map((t,i)=>t+d[i]));
  }
  return film;
}

function sweepFor(test,target,random) {
  const {first}=test;
  // Each sweep is immutable and shared by all replay frames of the test.
  const bank=Array.from({length:width},(_,i)=>cabinet(test,first+i===target,random));
  function temperature(bay,y,time,x=middle) {
    const film=bank[bay-first];
    const t=Math.min(duration,Math.max(time,0))*samples,i=Math.floor(t);
    const cell=y*lanes+x;
    const from=film[i][cell],to=film[i+1]?.[cell]??from;
    return from+(to-from)*(t-i);
  }
  return Object.freeze({...test,temperature});
}

export function beginHunt(state,random) {
  state.testSeeds??=Object.freeze(cases.map(()=>Math.floor(random()*4294967296)));
  state.sweep=sweepFor(cases[state.index],state.jobs[state.index][1],seeded(state.testSeeds[state.index]));
  state.pulse=-1;
  state.infrared=true;
  state.phase='hunt';
  state.inspect=state.sweep.first+1;
  state.visor=false;
  state.scan=false;
  state.hint='';
}

export function reading(state) {
  const {sweep,inspect,pulse}=state;
  const idle=sweep.temperature(inspect,sweep.row,0);
  const now=sweep.temperature(inspect,sweep.row,pulse);
  return {idle,now,change:now-idle};
}

export function runPulse(state,dt) {
  if(!state.sweep||state.pulse<0||state.pulse>=duration)return false;
  state.pulse=state.reduced?duration:Math.min(duration,state.pulse+dt);
  return state.pulse===duration;
}

export function probeAction(state,id,bay) {
  const {sweep,inspect}=state;
  if(!sweep)return;
  const {first}=sweep;
  if(id==='infrared') {
    state.infrared=!state.infrared;
    return 'scan';
  }
  if(id==='pulse') {
    state.hint='';
    const running=state.pulse>=0&&state.pulse<duration;
    state.pulse=running||state.reduced?duration:0;
    return 'sample';
  }
  if(id==='tag') {
    if(state.pulse!==duration)return;
    if(!sweep.matches(reading(state).change)) {
      state.hint='Outside the fault range. Try another rack.';
      state.errors++;
      state.jobErrors++;
      return 'wrong';
    }
    state.sweep=null;
    state.phase='ready';
    state.inspect=null;
    state.hint='';
    state.infrared=false;
    state.pulse=-1;
    return 'precision';
  }
  if(id==='previous'||id==='next')bay=first+(inspect-first+(id==='next'?1:-1)+width)%width;
  if(!Number.isInteger(bay)||bay<first||bay>=first+width)return;
  state.inspect=bay;
  state.hint='';
  return 'menu';
}

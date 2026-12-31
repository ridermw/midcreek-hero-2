import { measure, lockBand } from './instruments.mjs';
import { beginHunt, huntJobs } from './thermal.mjs';
import { fireClearance } from './patrol.mjs';

export const faults = {
  coolant: {
    name:'Coolant leak', readings:[100,30,60,90],
    steps:[['The line is still flowing.','Close valve','Fit seal','Start pump'],
           ['The coupling is split.','Fit seal','Open valve','Start pump']],
  },
  thermal: {
    name:'Hot aisle', readings:[90,90,20,70],
    steps:[['High inlet pressure. Airflow is falling.','Clear vent','Reset feed','Open bypass'],
           ['Intake clear. Rotor reads 0 RPM.','Spin up fan','Stop fan','Open bypass']],
  },
  power: {
    name:'Feed offline', readings:[20,80,80,30],
    steps:[['Line A tripped. Line B is available.','Use backup','Reset feed','Boot switch'],
           ['Bus live. No network heartbeat.','Boot switch','Stop backup','Reset feed']],
  },
  fire: {
    name:'Rack fire', readings:[50,80,10,10],
    steps:[['Remote console. Interlock: bus live.','Isolate rack','Check zone','Test release'],
           ['Isolated. Zone clear. Release armed.','Suppress','Test release','Check zone']],
  },
};

const training = [['coolant',0],['thermal',-3],['power',1],['fire',-2]];
const signatures = {
  coolant: [
    ['Joint split · Stop the flow', 'Supply isolated · Split O-ring'],
    ['Collar loose · Stop the flow', 'Flow stopped · Clamp backed off'],
  ],
  thermal: [
    ['Airflow 12% · Inlet obstructed', 'Clear inlet · Rotor 0 RPM'],
    ['Filter saturated · Inlet clear', 'Clear filter · Rotor 0 RPM'],
  ],
  power: [
    ['Feed A tripped · B live', 'Bus live · Link down'],
    ['Feed A stable · B locked out', 'Bus live · Link down'],
  ],
  fire: [
    ['Alarm confirmed · Bus live', 'Bus isolated · Zone clear'],
    ['Alarm confirmed · Bus live', 'Bus isolated · Zone clear'],
  ],
};

// Each alternate diagnosis still uses the same physical fixture and number of
// service actions. Only the symptom and the correct operation change.
const variants={
  coolant:{step:1,label:'Tighten clamp',other:['Fit seal','Start pump'],clue:'Seal intact. The collar is loose.'},
  thermal:{step:0,label:'Change filter',other:['Clear vent','Spin up fan'],clue:'Inlet clear. The filter is clogged.'},
  power:{step:0,label:'Reset feed',other:['Use backup','Boot switch'],clue:'Primary feed ready. Backup locked out.'},
};
export function createShift(ponytail = true, challenge = false, random = Math.random, hunt = false, assignment = training) {
  const jobs=challenge ? [...training, ['thermal',0], ['coolant',1]] : hunt ? huntJobs(random) : assignment;
  if (challenge) {
    for (let i=jobs.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [jobs[i],jobs[j]]=[jobs[j],jobs[i]];
    }
    const locations=[0,-3,1,-2,-1,-5];
    jobs.forEach(([type],i)=>{ jobs[i]=[type,locations[i]]; });
  }
  const order=jobs.map(()=>[random(),random()].map(value=>Math.floor(value*6)));
  const measured=challenge||hunt||assignment!==training;
  const alternate=jobs.map(([type])=>Boolean(measured&&variants[type]&&random()>=.5));
  const signals=jobs.map(([type],i)=>measure(type,alternate[i],measured?random:null));
  const state={
    jobs, index:0, step:0, errors:0, phase:'ready', player:-128,
    order,alternate,signals,
    facing:1, cycle:0, progress:0, ponytail, zoom:1, hint:'', challenge, hunt, measured,
    energy:challenge ? 32 : null, cartCharges:2, route:null, lane:64,
    history:[], scan:false, pressure:0, elapsed:0, jobErrors:0,
    precise:0, locked:0, precision:false, attempted:false, shock:0,
    traced:false, surveyed:false, traces:0, restoredAt:null, marks:0, prepared:false,usedSetpoint:false,
  };
  if(hunt)beginHunt(state,random);
  return state;
}

export function incident(state) {
  const [type,bay]=state.jobs[state.index];
  const fault=faults[type];
  const [defaultClue,action,...distractors]=fault.steps[state.step];
  const alternate=state.alternate[state.index];
  const variant=alternate&&variants[type];
  const solveVariant=variant&&variant.step===state.step;
  const clue=solveVariant?variant.clue:defaultClue;
  const solution=solveVariant?variant.label:action;
  const {measured}=state;
  const other=solveVariant?variant.other:measured&&type==='thermal'&&!state.step
    ? ['Change filter','Spin up fan'] : measured&&type==='coolant'&&state.step
      ? ['Tighten clamp','Start pump'] : distractors;
  const telemetry=signatures[type][Number(alternate)][state.step];
  const sample=state.signals[state.index][state.step];
  const order=state.order[state.index][state.step];
  const choices=order>=3 ? [...other].reverse() : [...other];
  choices.splice(order%3,0,solution);
  const target=type==='fire' ? -342 : bay*48+50;
  return { ...fault,type,bay,target,rack:`B${String(bay+7).padStart(2,'0')}`,clue,choices,solution,action,alternate,telemetry,sample,symptom:sample.caption };
}

function heavyKit(type) {
  return type==='power'||type==='thermal';
}

export function routes(state) {
  const {type,bay}=incident(state);
  const heavy=heavyKit(type);
  // An outlying cart can be collected via the bypass, but never walk back
  // into the affected bay. A blocked light-kit cart isn't needed to win.
  const h=state.hero;
  const blocked=type==='fire' && (h?
    fireClearance(h.cartX,h.cartZ,state,{type,bay})<.12||
    fireClearance(h.cartX-.87*Math.sin(h.cartYaw),h.cartZ-.87*Math.cos(h.cartYaw),state,{type,bay})<0 :
    state.parked!=null&&state.parked!==state.player&&Math.abs(state.parked-(bay*48+24))<46);
  return { foot:heavy?6:2, cart:3, load:heavy?'Heavy kit':'Light kit', blocked };
}

// Minimum from this instant, including both tools but excluding any
// already paid for. A cart saves three on a heavy kit and loses one on light.
export function reservePlan(state,route) {
  const {jobs,index,phase,step}=state;
  const finished=phase==='clear'||phase==='done';
  const unspent=phase==='ready'||phase==='route';
  let minimum=finished?0:2-step-Number(phase==='work');
  let heavy=0,charges=state.cartCharges;
  if(unspent&&route) {
    minimum+=routes(state)[route];
    if(route==='cart')charges--;
  }
  minimum+=2*(jobs.length-index-1);
  for(let i=unspent&&!route?index:index+1;i<jobs.length;i++) {
    if(heavyKit(jobs[i][0]))heavy++;
    else minimum+=2;
  }
  minimum+=6*heavy-3*Math.min(heavy,charges);
  return {minimum,heavy,margin:state.energy-minimum};
}

// Explicit safety net for the original energy deal. A loan covers the
// worst available kit choice or one more mistake, not an arbitrary refill.
export function reliefCost(state) {
  if(!state.challenge)return 0;
  if(state.phase==='repair')return Math.max(0,2-reservePlan(state).margin);
  if(state.phase!=='route')return 0;
  const foot=reservePlan(state,'foot').margin;
  const cart=state.cartCharges&&!routes(state).blocked?reservePlan(state,'cart').margin:foot;
  return Math.max(0,-foot,-cart);
}

export function relief(state) {
  const cost=reliefCost(state);
  if(!cost)return false;
  state.energy+=cost;
  state.borrowed=(state.borrowed??0)+cost;
  return true;
}

export function readings(state,bay) {
  const job=incident(state);
  if (['done','clear'].includes(state.phase)||state.aisle?.tickets&&!state.aisle.tickets[job.type]||
    state.aisle?.tickets?.[job.type]?.done) return [100,100,90,100];
  const strain=Math.round(state.pressure*20);
  if (bay!==job.bay) {
    const drift=Math.round(strain*Math.max(0,1-Math.abs(bay-job.bay)/3));
    return [100,100,90-drift,100];
  }
  const alternate=job.alternate ? {
    coolant:[[95,45,59,90],[98,68,78,91]],
    thermal:[[85,65,24,62],[90,90,52,81]],
    power:[[56,84,69,31],[90,90,90,30]],
  }[job.type] : null;
  const base=alternate ? alternate[state.step] : state.step ? {
    coolant:[100,60,70,90], thermal:[90,90,50,80],
    power:[90,90,90,30], fire:[10,80,30,10],
  }[job.type] : job.readings;
  const loss={
    coolant:[0,1,.65,.25], thermal:[.25,.15,.8,.7],
    power:[.8,0,.25,1], fire:[.55,0,.45,.45],
  }[job.type];
  return base.map((n,i)=>Math.max(0,n-Math.round(strain*loss[i])));
}

// Integrate the approach to equilibrium analytically so a slow display cannot
// change the cost of a repair. No time pressure while planning or inspecting.
export function advancePlant(state, seconds) {
  if (state.patrol || state.inspect!=null || state.station!=null || seconds<=0) return;
  state.shock=Math.max(0,state.shock-seconds);
  if (!['walk','repair','work'].includes(state.phase)) return;
  state.elapsed+=seconds;
  const job=incident(state);
  const target=state.step ? .27 : 1;
  const rate={coolant:.036, thermal:.054, power:.022, fire:.066}[job.type];
  state.pressure=target+(state.pressure-target)*Math.exp(-seconds*rate);
}

export function calibrate(state, setpoint, travel=state.progress) {
  if (state.phase!=='work' || state.attempted) return;
  state.attempted=true;
  if(setpoint!=null)state.usedSetpoint=true;
  const {start,end}=lockBand(state);
  const hit=setpoint==null ? travel>=start && travel<=end : setpoint===calibration(state).value;
  if (hit) {
    state.precision=true;
    state.precise++;
    state.locked++;
    state.pressure*=.33;
  } else {
    state.pressure=Math.min(1,state.pressure+.09);
  }
  return hit;
}

export function calibration(state) {
  const {type,sample}=incident(state);
  const value=sample.target,unit={coolant:'bar',thermal:'°C',power:'V',fire:'V'}[type];
  const offset=value>=100?20:value<10?1:2;
  const choices=[value+offset,value+(value? -offset:2*offset)].map(n=>Math.round(n*10)/10);
  choices.splice(state.order[state.index][1-state.step]%3,0,value);
  const clue=state.measured?sample.rule:{
    coolant:`Test at half of ${(value*2).toFixed(1)} bar.`,
    thermal:`Allow 4°C below the ${value+4}°C limit.`,
    power:'Two 240 V feeds in series.',
    fire:'The release needs a de-energized bus.',
  }[type];
  return {value,unit,choices,clue};
}

export function survey(state,bay) {
  if(!state.patrol || state.patrol.z<=0 || !['ready','route','repair'].includes(state.phase))return false;
  if(state.jobs[state.index][1]!==bay)return false;
  state.surveyed=true;
  return true;
}

export function callMarks(state) {
  const direct=!state.traced && !state.jobErrors;
  const clean=state.locked===2;
  return { direct,clean,score:Number(direct)+Number(clean) };
}

export function trace(state, bay) {
  if (!state.scan || state.station!=null || !['ready','route','repair'].includes(state.phase)) return;
  const job=incident(state);
  state.inspect=bay;
  if (job.bay!==bay || state.traced) return;
  state.traced=true;
  state.traces++;
  state.pressure*=.65;
  return true;
}

function spend(state,cost,final=false) {
  if (!state.challenge) return true;
  state.energy-=cost;
  if (state.energy>0 || (final && state.energy===0)) return true;
  state.energy=0;
  state.phase='lost';
  return false;
}

export function respond(state,choice) {
  const job=incident(state);
  if (state.phase==='ready' && choice==='dispatch') {
    state.phase='route';
  } else if (state.phase==='route' && (choice==='foot' || choice==='cart')) {
    if (choice==='cart' && (routes(state).blocked||state.challenge && !state.cartCharges)) return;
    if (!spend(state,routes(state)[choice])) return;
    if (state.challenge && choice==='cart') state.cartCharges--;
    state.route=choice;
    if(state.hero)state.collecting=choice==='cart';
    state.parked??=state.player;
    state.phase='walk';
    state.facing=job.target>=state.player?1:-1;
  } else if (state.phase==='repair' && job.choices.includes(choice)) {
    const last=state.index===state.jobs.length-1 && state.step===job.steps.length-1;
    if (!spend(state,choice===job.solution?1:2,last && choice===job.solution)) return;
    if (choice!==job.solution) {
      state.errors++;
      state.jobErrors++;
      state.shock=1;
      state.pressure=Math.min(1,state.pressure+.32);
      state.hint=`Try again. ${job.clue}`;
      return;
    }
    state.hint='';
    state.precision=state.attempted=false;
    state.phase='work';
    if(state.prepared!==false)calibrate(state,state.prepared);
    state.prepared=false;
  } else if (state.phase==='clear' && choice==='next') {
    state.index++;
    state.step=0;
    state.route=null;
    state.pressure=state.locked=state.jobErrors=state.shock=0;
    state.attempted=state.precision=false;
    state.traced=state.surveyed=false;
    state.prepared=false;
    state.restoredAt=null;
    state.phase='ready';
    if(state.hunt)beginHunt(state);
  }
}

export function arrive(state) {
  if (state.phase==='walk') {
    state.player=incident(state).target;
    if (state.route==='cart'&&!state.hero) state.parked=state.player;
    state.lane=64;
    state.facing=1;
    state.phase='repair';
  } else if (state.phase==='work') {
    if (state.step+1<incident(state).steps.length) {
      state.step++;
      state.phase='repair';
    } else {
      const {type,bay,target,alternate}=incident(state);
      const marks=callMarks(state);
      state.marks+=marks.score;
      state.history.push({type,bay,target,alternate,errors:state.jobErrors,locked:state.locked,pressure:state.pressure,marks});
      state.phase=state.index+1===state.jobs.length?'done':'clear';
    }
  }
}

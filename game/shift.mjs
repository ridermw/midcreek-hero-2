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
export function createShift(ponytail = true, challenge = false, random = Math.random) {
  const jobs=challenge ? [...training, ['thermal',0], ['coolant',1]] : training;
  if (challenge) {
    for (let i=jobs.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [jobs[i],jobs[j]]=[jobs[j],jobs[i]];
    }
    const locations=[0,-3,1,-2,-1,-5];
    jobs.forEach(([type],i)=>{ jobs[i]=[type,locations[i]]; });
  }
  return {
    jobs, index:0, step:0, errors:0, phase:'ready', player:-128,
    order:jobs.map(()=>[random(),random()].map(value=>Math.floor(value*6))),
    facing:1, cycle:0, progress:0, ponytail, zoom:1, hint:'', challenge,
    energy:challenge ? 32 : null, cartCharges:2, route:null, lane:64,
    history:[], scan:false, pressure:0, elapsed:0, jobErrors:0,
    precise:0, locked:0, precision:false, attempted:false, shock:0,
    traced:false, traces:0, restoredAt:null,
  };
}

export function incident(state) {
  const [type,bay]=state.jobs[state.index];
  const fault=faults[type];
  const [clue,solution,...other]=fault.steps[state.step];
  const order=state.order[state.index][state.step];
  const choices=order>=3 ? [...other].reverse() : [...other];
  choices.splice(order%3,0,solution);
  const target=type==='fire' ? -342 : bay*48+50;
  return { ...fault,type,bay,target,rack:`B${String(bay+7).padStart(2,'0')}`,clue,choices,solution };
}

export function routes(state) {
  const {type}=incident(state);
  const heavy=type==='power'||type==='thermal';
  return { foot:heavy?6:2, cart:3, load:heavy?'Heavy kit':'Light kit' };
}

export function readings(state,bay) {
  const job=incident(state);
  if (['done','clear'].includes(state.phase)) return [100,100,90,100];
  const strain=Math.round(state.pressure*20);
  if (bay!==job.bay) {
    const drift=Math.round(strain*Math.max(0,1-Math.abs(bay-job.bay)/3));
    return [100,100,90-drift,100];
  }
  const base=state.step ? {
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
  if (state.inspect!=null || state.station!=null || seconds<=0) return;
  state.shock=Math.max(0,state.shock-seconds);
  if (!['walk','repair','work'].includes(state.phase)) return;
  state.elapsed+=seconds;
  const job=incident(state);
  const target=state.step ? .27 : 1;
  const rate={coolant:.036, thermal:.054, power:.022, fire:.066}[job.type];
  state.pressure=target+(state.pressure-target)*Math.exp(-seconds*rate);
}

export function calibrate(state) {
  if (state.phase!=='work' || state.attempted) return;
  state.attempted=true;
  const hit=state.progress>=.46 && state.progress<=.76;
  if (hit) {
    state.precision=true;
    state.precise++;
    state.locked++;
    state.pressure*=.33;
  }
  return hit;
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
    if (state.challenge && choice==='cart' && !state.cartCharges) return;
    if (!spend(state,routes(state)[choice])) return;
    if (state.challenge && choice==='cart') state.cartCharges--;
    state.route=choice;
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
  } else if (state.phase==='clear' && choice==='next') {
    state.index++;
    state.step=0;
    state.route=null;
    state.pressure=state.locked=state.jobErrors=state.shock=0;
    state.attempted=state.precision=false;
    state.traced=false;
    state.restoredAt=null;
    state.phase='ready';
  }
}

export function arrive(state) {
  if (state.phase==='walk') {
    state.player=incident(state).target;
    if (state.route==='cart') state.parked=state.player;
    state.lane=64;
    state.facing=1;
    state.phase='repair';
  } else if (state.phase==='work') {
    if (state.step+1<incident(state).steps.length) {
      state.step++;
      state.phase='repair';
    } else {
      const {type,bay,target}=incident(state);
      state.history.push({type,bay,target,errors:state.jobErrors,locked:state.locked,pressure:state.pressure});
      state.phase=state.index+1===state.jobs.length?'done':'clear';
    }
  }
}

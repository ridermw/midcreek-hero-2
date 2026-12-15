export const faults = {
  coolant: {
    name:'Coolant leak', readings:[100,30,60,90],
    steps:[['The line is still flowing.','Close valve','Fit seal','Start pump'],
           ['The coupling is split.','Fit seal','Open valve','Start pump']],
  },
  thermal: {
    name:'Hot aisle', readings:[90,90,20,70],
    steps:[['Intake blocked. Airflow is falling.','Clear vent','Reset feed','Fit seal'],
           ['Intake clear. Fan is stalled.','Spin up fan','Stop fan','Fit seal']],
  },
  power: {
    name:'Feed offline', readings:[20,80,80,30],
    steps:[['The primary feed has tripped.','Use backup','Stop fan','Fit seal'],
           ['Backup live. The switch is dark.','Boot switch','Stop backup','Close valve']],
  },
  fire: {
    name:'Rack fire', readings:[50,80,10,10],
    steps:[['Remote console. Cut power to the rack.','Isolate rack','Add load','Start pump'],
           ['Rack isolated. Suppression ready.','Suppress','Reboot','Open valve']],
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
    facing:1, cycle:0, progress:0, ponytail, zoom:1, hint:'', challenge,
    energy:challenge ? 32 : null, cartCharges:2, route:null, lane:64,
  };
}

export function incident(state) {
  const [type,bay]=state.jobs[state.index];
  const fault=faults[type];
  const [clue,solution,...other]=fault.steps[state.step];
  const choices=[...other];
  choices.splice((state.index*2+state.step+1)%3,0,solution);
  const target=bay*48+(type==='fire'?-23:50);
  return { ...fault,type,bay,target,rack:`B${String(bay+7).padStart(2,'0')}`,clue,choices,solution };
}

export function routes(state) {
  const {type}=incident(state);
  const heavy=type==='power'||type==='thermal';
  return { foot:heavy?6:2, cart:3, load:heavy?'Heavy kit':'Light kit' };
}

export function readings(state,bay) {
  const job=incident(state);
  if (bay!==job.bay || ['done','clear'].includes(state.phase)) return [100,100,90,100];
  if (!state.step) return job.readings;
  return {
    coolant:[100,60,70,90], thermal:[90,90,50,80],
    power:[90,90,90,30], fire:[10,80,30,10],
  }[job.type];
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
      state.hint=`Try again. ${job.clue}`;
      return;
    }
    state.hint='';
    state.phase='work';
  } else if (state.phase==='clear' && choice==='next') {
    state.index++;
    state.step=0;
    state.route=null;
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
      state.phase=state.index+1===state.jobs.length?'done':'clear';
    }
  }
}

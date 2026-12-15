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
export function createShift(ponytail = true) {
  return {
    jobs:training, index:0, step:0, errors:0, phase:'ready', player:-128,
    facing:1, stride:0, ponytail, zoom:1, hint:'',
  };
}

export function incident(state) {
  const [type,bay]=state.jobs[state.index];
  const fault=faults[type];
  const [clue,solution,...other]=fault.steps[state.step];
  const choices=[...other];
  choices.splice((state.index*2+state.step+1)%3,0,solution);
  return { ...fault,type,bay,rack:`B${String(bay+7).padStart(2,'0')}`,clue,choices,solution };
}

export function respond(state,choice) {
  const job=incident(state);
  if (state.phase==='ready' && choice==='dispatch') {
    state.phase='walk';
    state.facing=job.bay*48+50>=state.player?1:-1;
  } else if (state.phase==='repair' && job.choices.includes(choice)) {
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
    state.phase='ready';
  }
}

export function arrive(state) {
  if (state.phase==='walk') {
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

// Captured pairs, not inferred causes. Keep the pre-isolation values on the
// sample-and-hold meter while the live plant gauges respond to the repair.
function sample(channel, value, unit, scale, reference, extra, target, rule) {
  const reading=value+' '+unit;
  return {
    channel,reading,deflection:value/scale,reference,extra,target,rule,
    caption:channel+' '+reading+' · '+reference+' · '+extra,
  };
}

function loop(bar,play) {
  const rule='Match the logged loop pressure.';
  const test='Play '+play+' mm';
  return [
    sample('Loop',bar,'bar',6,test,'Flow 14 L/min',bar,rule),
    sample('Log',bar,'bar',6,test,'Max play 0.5 mm',bar,rule),
  ];
}

function air(drop,limit) {
  const rule='Set the inlet 4°C below cutoff.';
  const safety='Cutoff '+limit+'°C';
  return [
    sample('Filter',drop,'Pa',200,'Max 100 Pa',safety,limit-4,rule),
    sample('Rotor',0,'RPM',1800,'Inlet clear',safety,limit-4,rule),
  ];
}

function line(a,b) {
  const rule='Match the live supply voltage.';
  const voltage=a||b;
  return [
    sample('Feed A',a,'V',500,'B '+b+' V','Bus 0 V',voltage,rule),
    sample('Bus',voltage,'V',500,'Link 0 Mb/s','8 ports',voltage,rule),
  ];
}

const emergency=[
  sample('Bus',480,'V',500,'Zone clear','Trip armed',0,'Choose the isolated bus voltage.'),
  sample('Bus',0,'V',500,'Zone clear','Release armed',0,'Match the isolated bus.'),
];

const instruments={
  coolant:[loop(2.8,.2),loop(4.6,2.4)],
  thermal:[air(32,24),air(169,28)],
  power:[line(0,480),line(480,0)],
  fire:[emergency,emergency],
};

export function measure(type,alternate,random) {
  if(!random||type==='fire')return instruments[type][Number(alternate)];
  const integer=(min,max)=>min+Math.floor(random()*(max-min+1));
  if(type==='coolant') {
    const pressure=integer(23,46)/10;
    return loop(pressure,alternate?integer(6,24)/10:integer(1,5)/10);
  }
  if(type==='thermal')return air(alternate?integer(102,178):integer(29,99),integer(23,28));
  const volts=integer(465,480);
  return alternate?line(volts,0):line(0,volts);
}

// The gauge, coupling, hands and grip indicator follow the same stroke.
function stroke(progress,start,end) {
  const t=Math.max(0,Math.min(1,(progress-start)/(end-start)));
  return t*t*(3-2*t);
}
export const valveClosure=progress=>stroke(progress,.18,.74);
export const sealFit=progress=>stroke(progress,.22,.74);
export const sealLift=progress=>.065*(1-sealFit(progress));

// Actual drive travel, not a timer. A partner's field sample gives the
// operator a broader tolerance without changing the energy budget.
const detents={
  coolant:[.57,.65],thermal:[.61,.68],power:[.53,.64],fire:[.62,.56],
};

export function lockBand(state) {
  const [type]=state.jobs[state.index];
  const center=state.challenge?detents[type][state.step]:.61;
  const margin=state.challenge?(state.surveyed?.142:.104):state.hero?.crossed?.18:.15;
  return {start:Math.round(1000*(center-margin))/1000,end:Math.round(1000*(center+margin))/1000};
}

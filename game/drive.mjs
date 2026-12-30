const seat=.16, stop=.87;
export const valveStops=[.24,.4,.56,.72];
export const valveSweep=4.64;

// The key turns on the loaded half of each stroke, then freewheels
// back to its start while the spindle keeps the last tooth.
export function valveStroke(travel,ratchet) {
  if(ratchet&&travel===ratchet.travel)return ratchet;
  const beat=Math.min(valveStops.length,Math.max(0,(travel-seat)/.16));
  const whole=Math.floor(beat),phase=beat-whole;
  const arc=-Math.cos(phase*2*Math.PI);
  let closed=(whole+(phase<.5?.5+.5*arc:1))/valveStops.length;
  const angle=.58*arc,effort=Math.sin(phase*2*Math.PI);
  if(!ratchet)return {angle,closed,effort};
  // A hold or Auto picks up the partial tooth without reopening the stem.
  const next=valveStops.findIndex(mark=>mark>ratchet.travel);
  const delta=travel-ratchet.travel;
  if(next>=0&&travel<valveStops[next]) {
    const part=Math.max(0,delta)/(valveStops[next]-ratchet.travel);
    closed=ratchet.closed+part*((next+1)/valveStops.length-ratchet.closed);
  }
  const mix=Math.max(0,1-Math.max(0,delta)/.13);
  return {closed,angle:angle+(ratchet.angle-angle)*mix,effort:effort+(ratchet.effort-effort)*mix};
}

// The finger drives the rim one-to-one. A geared key has a quarter of
// its throw; on the return only the key and the two gloves move.
function turnValve(drive,radians) {
  const prior=valveStroke(drive.travel,drive.ratchet);
  const gear=4;
  const angle=Math.max(-.58,Math.min(.58,prior.angle+radians/gear));
  const closed=Math.min(1,prior.closed+Math.max(0,angle-prior.angle)*gear/valveSweep);
  let travel=drive.travel,from=prior.closed;
  for(let i=Math.floor(from*valveStops.length);i<valveStops.length&&from<closed;i++){
    const tooth=(i+1)/valveStops.length;
    if(closed<tooth) {
      travel+=(valveStops[i]-travel)*(closed-from)/(tooth-from);
      break;
    }
    travel=valveStops[i];
    drive.detent=Math.max(drive.detent,i+1);
    from=tooth;
  }
  const effort=radians<0?-.28:Math.sin(Math.PI*((closed*valveStops.length)%1));
  drive.ratchet=Object.freeze({angle,closed,travel,effort});
  drive.travel=drive.shaft=travel;
  drive.effort=0;
  drive.load=Math.max(0,effort);
}

export function collarStroke(travel,alternate) {
  const u=Math.min(1,Math.max(0,(travel-.22)/.52));
  const fit=u*u*(3-2*u);
  const z=.181+(alternate?.023:.122)*(1-fit);
  const angle=(.41-.145*fit)*Math.sin(travel*Math.PI*6);
  return {fit,z,angle};
}

// Label, gesture, held gearing, travel per radian or short screen side,
// response (/s), and the breakpoints of the actual mechanism.
const operations={
  'Close valve':  ['Turn',   'turn',  .84, .15, 15,valveStops],
  'Fit seal':     ['Tighten','turn',  .98, .23, 19,[.23,.5,.66]],
  'Tighten clamp':['Tighten','turn',  .98, .20, 24,[.24,.34,.44,.54,.64,.74]],
  'Clear vent':   ['Brush',  'sweep',1.25,1.55, 28,[.25,.5,.75]],
  'Change filter':['Slide',  'pull',  .86,1.95, 19,[.25,.68]],
  'Spin up fan':  ['Drive',  'turn', 1.02, .225,11,[.24]],
  'Use backup':   ['Pull',   'pull',  .91,2.2,  17,[.23,.43]],
  'Reset feed':   ['Lift',   'lift',  .91,2.3,  21,[.26,.54]],
  'Boot switch':  ['Press',  'press',1.31,3.65, 30,[.47]],
  'Isolate rack': ['Turn',   'turn',  .98, .30, 23,[.24,.5]],
  'Suppress':     ['Press',  'press', .88,3,    23,[.27,.44]],
};

export function driveFor(job,travel=0) {
  const [label,kind,speed,gain,drag,notches]=operations[job.solution]??operations[job.action];
  return {label,kind,speed,gain,drag,notches,held:false,finish:false,
    velocity:0,travel,effort:0,shaft:Math.max(seat,travel),load:0,
    detent:notches.filter(stop=>stop<=travel).length};
}

// Motor and hand turn the same shaft. A drag supplies a finite displacement,
// not a timed boost: one coalesced pointer event does the same work as many.
export function driveStep(drive,dt) {
  for(let ticks=Math.min(dt,.12)*120;ticks>0;ticks--){
    const d=Math.min(ticks,1)/120;
    if(drive.travel<seat) {
      drive.travel=Math.min(seat,drive.travel+1.05*d);
      if(drive.travel===seat&&drive.wind) {
        turnValve(drive,drive.wind);
        drive.wind=0;
      }
      continue;
    }
    if(drive.finish||drive.travel>=stop) {
      if(drive.finish)drive.travel=Math.min(1,drive.travel+1.27*d);
      drive.velocity=drive.effort=drive.load=0;
      continue;
    }
    const motor=drive.held ? .67*drive.speed*d/(1.5*(.51+.51*drive.travel)) : 0;
    const hand=Math.min(drive.effort,2.1*d);
    drive.effort-=hand;
    drive.shaft+=motor+hand;

    // Wind up against a tooth, then unload over centre. The plunger has a
    // longer spring than a ratchet. Releasing lets the force fade, not rewind.
    const {shaft,notches}=drive;
    // A stroke split across events can land either side of a tooth by an ulp.
    if(shaft+1e-10>=notches[drive.detent])drive.detent++;
    const next=notches[drive.detent],last=notches[drive.detent-1]??seat;
    const span=Math.min(drive.kind==='press' ? .18 : .1,(next??1)-last);
    const compression=next ? Math.max(0,1-(next-shaft)/span) : 0;
    drive.load=Math.max(drive.load*Math.exp(-18*d),motor+hand ? compression : 0);
    const target=shaft-span*compression*(.45+.26*compression);
    // A hand taking over mid-stroke loads the spring from the current
    // position. Compression must never back out a seated tooth.
    const gap=Math.max(0,target-drive.travel);
    const movement=gap<1e-6 ? gap : gap*(1-Math.exp(-drive.drag*d));
    drive.travel+=movement;
    if(drive.travel>=stop-1e-6)drive.travel=stop;
    drive.velocity=movement/d;
  }
  return drive.travel;
}

export function stroke(drive,dx=0,dy=0,rotation=0) {
  if(drive.finish)return;
  const distance=drive.kind==='turn'?Math.abs(rotation):
    drive.kind==='sweep'?Math.abs(dx):
    Math.max(0,drive.kind==='lift'?-dy:dy);
  drive.effort=Math.min(stop-seat,drive.effort+distance*drive.gain);
}

// A brush works on both strokes. A lever or key only advances past the
// furthest point in this grip, not every time a finger crosses it.
export function dragStroke(drive,grip,dx,dy,angle) {
  if(drive.finish)return;
  if(drive.notches===valveStops) {
    grip.arc=(grip.arc??0)+angle;
    const direction=Math.sign(grip.arc);
    if(!direction||direction!==grip.direction&&Math.abs(grip.arc)<.07)return;
    grip.direction=direction;
    if(drive.travel<seat)drive.wind=(drive.wind??0)+grip.arc;
    else turnValve(drive,grip.arc);
    grip.arc=0;
    return;
  }
  if(drive.kind==='sweep'){
    grip.sweep=(grip.sweep??0)+dx;
    // Take up slack only at the start and on reversal. Once engaged, keep
    // every small sample of a slow sweep without ratcheting on touch jitter.
    const direction=Math.sign(grip.sweep);
    if(direction!==grip.direction&&Math.abs(grip.sweep)<.03)return;
    grip.direction=direction;
    stroke(drive,grip.sweep);
    grip.sweep=0;
  }else{
    const turn=drive.kind==='turn';
    grip.travel=(grip.travel??0)+(turn?angle:drive.kind==='lift'?-dy:dy);
    const distance=turn?Math.abs(grip.travel):grip.travel;
    const movement=distance-(grip.peak??0);
    if(movement<=0)return;
    grip.peak=distance;
    if(turn&&drive.travel>=seat) {
      drive.travel=drive.shaft=Math.min(stop,drive.travel+movement*drive.gain);
      drive.effort=0;
      return;
    }
    stroke(drive,0,drive.kind==='lift'?-movement:movement,movement);
  }
  // Slip before a flick stores enough travel to hit the end stop after
  // an early release. Include the displacement already in the shaft.
  const lead=drive.shaft-Math.max(seat,drive.travel);
  drive.effort=Math.min(drive.effort,Math.max(0,.24-lead));
}

const operations={
  'Close valve':['Turn','turn',.84],
  'Fit seal':['Tighten','turn',.98],
  'Clear vent':['Brush','sweep',1.25],
  'Change filter':['Slide','pull',.86],
  'Spin up fan':['Drive','turn',1.02],
  'Use backup':['Pull','pull',.91],
  'Reset feed':['Lift','lift',.91],
  'Boot switch':['Press','press',1.31],
  'Isolate rack':['Turn','turn',.98],
  'Suppress':['Press','press',.88],
};

export function driveFor(job) {
  const [label,kind,speed]=operations[job.solution]??operations[job.action];
  return {label,kind,speed,held:false,velocity:0,travel:0,effort:0,finish:false};
}

// The first part of an action seats the tool. Resistance builds towards the
// stop; after release the shaft has a small amount of momentum, not a timer.
export function driveStep(drive,dt) {
  for(let left=Math.min(dt,.12);left>0;){
    const d=Math.min(left,1/120);
    left-=d;
    if(drive.travel<.16) {
      drive.travel=Math.min(.16,drive.travel+1.05*d);
      continue;
    }
    if(drive.finish) {
      drive.travel=Math.min(1,drive.travel+1.27*d);
      continue;
    }
    const traction=drive.held ? .67 : 0;
    const load=.51+drive.travel*.51;
    const speed=(traction+Math.min(1.45,drive.effort*5))*drive.speed/(load*1.5);
    const drag=drive.kind==='turn'?14:22;
    drive.velocity+=(speed-drive.velocity)*(1-Math.exp(-drag*d));
    drive.effort*=Math.exp(-7*d);
    const movement=drive.velocity*d;
    drive.travel=Math.min(.87,drive.travel+movement);
  }
  return drive.travel;
}

export function stroke(drive,dx,dy,rotation) {
  if(drive.finish)return;
  const effort=drive.kind==='turn'?Math.abs(rotation)*.31:
    drive.kind==='sweep'?Math.hypot(dx,dy)*1.6:
    drive.kind==='pull'?Math.max(0,dy)*3:
    drive.kind==='lift'?Math.max(0,-dy)*3:Math.abs(dy)*.42;
  drive.effort=Math.min(.71,drive.effort+effort);
}

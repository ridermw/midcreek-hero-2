import { createWorld } from './world.mjs';
import { createShift, incident, respond, arrive, routes, readings, advancePlant, calibrate, calibration, survey, trace, reservePlan, relief, reliefCost } from './shift.mjs';
import { lockBand } from './instruments.mjs';
import { bays } from './hall.mjs';
import { stations } from './facility.mjs';
import { toolIcon } from './tools.mjs';
import { journey, stride } from './motion.mjs';
import { toggleSound, cue, pauseSound, updateSound, changeShift, setMix, workshopCredits } from './audio.mjs';
import { createAisle, advanceAisle } from './long-aisle.mjs';
import { fieldControls } from './field-controls.mjs';
import { createGrid, advanceGrid, gridAction } from './grid.mjs';
import { createDrill, drillAction, drillProfiles } from './drill.mjs';
import { switchboard } from './switchboard.mjs';
import { createStorm, advanceStorm, stormAction, wheelTurns } from './storm.mjs';
import { watchPanel } from './watch.mjs';
import { look, patrolStep, pointAt, resetPatrol, steer, stopPatrol } from './patrol.mjs';
import { enableHero, heroStep, objective, requestUse, faceGoal, stepAway, stopHero, setCommand, panCommand, walkTo } from './hero.mjs';
import { dragStroke, driveFor, driveStep, stroke } from './drive.mjs';
import { flightRecorder, attachReview } from './playback.mjs';
import { replayCapture } from './capture.mjs';
import { duration as testDuration, probeAction, runPulse } from './thermal.mjs';
import { probePanel } from './probe-panel.mjs';
import { startEcho, nextEcho, listen, faceEcho } from './echo.mjs';
import { echoPanel } from './echo-panel.mjs';
import { createCascade, startRun, selectSite, switchLoad, advanceTool, finishOperation, tickPlant, travelCost, scorecard, serviceLevel, assigned, waitUntil } from './cascade.mjs';
import { cutAt, returnAt, gridDown } from './squall.mjs';
import { plantPanel } from './cascade-panel.mjs';
import { startRelay, recordLead, handOver, syncPartner, startPartner, advanceRelay } from './relay.mjs';

const el = id => document.getElementById(id);
let canvas = el('hall');
let world;
const reduced = el('motion');
const motionKey = 'midcreek.reduceMotion';
const touch = matchMedia('(pointer: coarse)');
let state = createShift();
const menu=el('settings');
const forecast=el('forecast');
const guided=el('guided');
guided.checked=new URLSearchParams(location.search).has('guided');
const gridPanel=switchboard(el,act);
const watch=watchPanel(el,act);
const probe=probePanel(el,act);
const receivers=echoPanel(el,act);
const plantDisplay=plantPanel(el,visit,changeLoad);
const recorder=flightRecorder();
const review=attachReview(el,recorder,invalidate,leaveReview);
const capture=replayCapture(el,recorder,invalidate);
let replaying=false;
let sound=false;
let field,soundChosen=false;
let best=-1;
const marks={timed:-1,setpoint:-1};
let setting=false;
let patrolKey;
let pilotKey;
let expanded=false;
function untimed() { return reduced.checked || el('untimed').checked; }
function motionPreference() {
  el('untimed').disabled=reduced.checked;
  el('manual').disabled=untimed();
  if(!untimed()){
    setting=false;
    state.prepared=false;
    if(state.plant)for(const site of state.plant.sites)site.prepared=false;
  }
  if(untimed()&&animation?.drive)animation.drive.finish=true;
  if(untimed())state.handJob=null;
  state.reduced=reduced.checked;
  if(state.plant) {
    state.plant.untimed=untimed();
    state.plant.assisted||=untimed();
  }
  if(world)controls();
}
function refreshBest() {
  try {
    const saved=localStorage.getItem('midcreek.energy');
    if (saved!==null && /^\d+$/.test(saved) && +saved<=32) best=Math.max(best,+saved);
    for(const lane of Object.keys(marks)){
      const value=localStorage.getItem('midcreek.marks.'+lane);
      if(value!==null&&/^\d+$/.test(value)&&+value<=12)marks[lane]=Math.max(marks[lane],+value);
    }
  } catch { /* Storage is optional in private browsing. */ }
}
const gauges = [
  ['Power','#ffcf36','M13 1 3 14h7l-1 9 12-14h-8z'],
  ['Coolant','#43e1d1','M12 1Q3 12 4 16A8 8 0 0 0 20 16Q21 12 12 1Z'],
  ['Thermal margin','#ff955a','M9 4a3 3 0 0 1 6 0v8a6 6 0 1 1-6 0Z'],
  ['Network','#6fcaff','M9 2h6v6H9zM11 8h2v4h7v4h-2v-2H6v2H4v-4h7zM2 16h6v6H2zm14 0h6v6h-6z'],
];

let animation;
let lastPaint = -Infinity;
let previous, clock=0, moving=true;
let lastMeters='';
const actionDuration={
  'Close valve':1710, 'Fit seal':1430, 'Clear vent':1580, 'Spin up fan':1330,
  'Use backup':1430, 'Boot switch':1380, 'Isolate rack':1550, 'Suppress':2160,
};
const grips={
  turn:['↻','Turn the ring'],sweep:['↔','Brush across'],pull:['↓','Drag down'],
  lift:['↑','Lift up'],press:['↓','Press and pull down'],
};

function gaugesFor(job) {
  if(state.grid||state.storm||state.sweep||state.plant||state.phase==='listen')return;
  const meters=readings(state,state.patrol?.selected??state.inspect??job.bay);
  const key=meters.join();
  if (key===lastMeters) return;
  lastMeters=key;
  el('gauges').innerHTML=gauges.map(([name,color,path],i)=>{
    const value=meters[i];
    return `<div role="img" aria-label="${name} ${value}%" title="${name} ${value}%" style="color:${color}"><svg viewBox="0 0 24 24"><path d="${path}"/></svg><span>${i===2?'Thermal':name}</span><b><i style="width:${value}%"></i></b><output>${value}%</output></div>`;
  }).join('');
}

function feedback(event) {
  const job=incident(state);
  cue(event,state,{...job,solution:job.action});
}

function assignHero() {
  if(canvas.dataset.renderer==='webgl2'&&!guided.checked&&!state.sweep&&!state.grid&&!state.storm)
    enableHero(state,incident(state));
}

function inControl() {
  return state.hero&&!state.patrol&&state.inspect==null&&state.station==null&&!setting&&!animation&&
    state.phase!=='paired'&&state.phase!=='handoff';
}

function onFoot() {
  const h=state.hero;
  return inControl()&&h.free&&!h.pushing&&!h.align&&!h.turnToUse;
}

function centerCommand() {
  const view=state.hero.command;
  panCommand(view,state.player/60-view.x,state.lane/60-view.z);
  invalidate();
}

function visit(index) {
  if(!state.plant||menu.open||replaying||animation||setting||!['walk','repair'].includes(state.phase)||
    state.plant.sites[index]?.done)return;
  if(assigned(state.plant.role,index)) {
    const name=state.ponytail?'Max':'Jo';
    el('message').lastElementChild.textContent=index?
      name+' takes B09 and B03 after you record B07.':name+' is handling B07. Choose B09 or B03.';
    return;
  }
  if(state.phase==='repair'&&state.index!==index)stepAway(state);
  if(!selectSite(state,index))return;
  faceGoal(state,incident(state));
  feedback('dispatch');
  controls();
}

function changeLoad() {
  if(!state.plant||menu.open||replaying||setting||!switchLoad(state))return;
  feedback('relay');
  // Do not replace the button holding pointer capture on a live tool.
  plantDisplay(state,true);
  invalidate();
}

function stopOnTrip() {
  if(state.phase!=='lost')return false;
  animation=null;
  setting=false;
  stopMoving();
  feedback('lost');
  controls();
  return true;
}

function plantStep() {
  const prior=state.partner?.event;
  if(state.partner)syncPartner(state);
  if(stopOnTrip())return true;
  const changed=prior!==state.partner?.event;
  if(state.phase==='done'&&state.restoredAt==null) {
    state.restoredAt=clock;
    feedback('done');
    controls();
    return true;
  }
  if(changed&&state.phase==='hold')controls();
  else if(changed)plantDisplay(state,true,setting);
  return false;
}

function pilotControls(job,force=false) {
  const h=state.hero;
  const goal=objective(state,job);
  const busy=h.align||h.turnToUse;
  const cut=gridDown(state.plant);
  const key=[goal.kind,goal.close,goal.ready,busy,!!h.command,h.lamp,h.cartZ<1.83,h.cartZ>2.34,state.lane<0,cut].join('/');
  if(!force&&key===pilotKey)return;
  pilotKey=key;
  const take=goal.kind==='take',park=goal.kind==='park';
  const action=take?'Take cart':park?'Brake':job.type==='fire'?'Console':'Repair';
  const hint=busy?'Taking position.':goal.close?(touch.matches?'Tap ':'Press Space or select ')+action+'.':
    state.lane<0?'Go around the end of the row.':
    take?'Walk to the handle on the rack side.':
    park?h.cartZ<1.83?'Wheel the cart away from the racks.':
      h.cartZ>2.34?'Pull back toward the racks. Leave room to pass.':'Park the cart in the mint box.':
    state.plant?.role==='lead'?'Fix B07. Your timing carries over to the next run.':
    state.plant?['Valve stops loss. Seal cools the hall.','Fan cools the hall but draws charge.',
      cut?'Transfer B09 to slow the drain. No recharge until the grid returns.':'Power recharges the cell but adds heat.'][state.index]:
    job.type==='fire'?'Stay in the outer aisle to the exit.':
    h.command?'Click '+job.rack+' to approach. WASD pans.':
    touch.matches?'Walk to '+job.rack+'. Drag to look or tap Face.':'Click '+job.rack+' or use WASD. Drag to look.';
  el('message').lastElementChild.textContent=hint;
  const [use,face,lamp]=el('actions').children;
  use.lastChild.textContent=action;
  face.lastChild.textContent=h.command?'Center':'Face';
  use.setAttribute('aria-disabled',String(!goal.close||busy));
  face.disabled=lamp.disabled=Boolean(busy);
  lamp.setAttribute('aria-pressed',String(h.lamp));
  el('crosshair').classList.toggle('found',goal.ready);
}

function patrolControls(job,force=false) {
  const p=state.patrol;
  const focus=p.selected;
  const key=[focus,p.sample,p.lamp,state.scan,state.traced].join('/');
  if(!force&&key===patrolKey)return;
  patrolKey=key;
  const rack=focus!=null?'B'+String(focus+7).padStart(2,'0'):null;
  const active=focus===job.bay && !['clear','done'].includes(state.phase);
  el('crosshair').classList.toggle('found',Boolean(rack));
  el('call').textContent='Survey · '+(state.ponytail?'Max':'Jo')+' · '+(state.scan?'Meter':'Hall 01');
  const note=p.sample!=null?active?job.symptom:'Stable power and airflow.':rack?
    active?state.challenge?'Sample for a wider lock band.':'Sample the fault or return to dispatch.':'Sample the rack or drag a cable loop.':
    touch.matches?'Use the pad to move. Drag to look.':'Use WASD to move. Drag to look.';
  el('message').innerHTML=`<strong>${rack??'Service aisle'}${active?' · Alarm':''}</strong><small>${note}</small>`;
  const group=el('actions');
  const focused=group.contains(document.activeElement)?document.activeElement.value:null;
  group.replaceChildren(...[
    ['locate',rack?'Sample':'Locate'],['lamp',p.lamp?'Lamp off':'Lamp on'],['return','Return'],
  ].map(([code,text])=>{
    const b=document.createElement('button');
    b.value=code;
    b.textContent=text;
    b.onclick=()=>act(code);
    if(code==='locate')b.className='primary';
    return b;
  }));
  if(focused)(Array.from(group.children).find(b=>b.value===focused)??group.firstElementChild).focus({preventScroll:true});
}

function sample(bay) {
  const p=state.patrol;
  if(!p||bay==null)return;
  if(p.z<=0)return;
  pointAt(p,bay);
  p.sample=bay;
  state.scan=true;
  survey(state,bay);
  state.inspect=null;
  feedback('sample');
  controls();
}

function leaveFloor() {
  const p=state.patrol;
  if(!p)return;
  stopPatrol(p);
  state.inspect=p.previousInspect;
  state.patrol=null;
  state.scan=false;
  world.home?.();
  controls();
}
function progressMeter() {
  const travel=animation.drive?.travel??state.progress;
  el('meter').lastElementChild.style.left=`${travel*100}%`;
  const button=el('actions').firstElementChild;
  const {start,end}=animation.band;
  const inBand=travel>=start&&travel<=end;
  if(!state.attempted)button.classList.toggle('window',inBand);
}

function canTakeGrip() {
  return animation?.offer&&!state.attempted&&state.progress<.8&&!untimed();
}

function positionGrip(job) {
  const {drive,band}=animation;
  const hand=el('grip');
  const center=(drive?!drive.finish:canTakeGrip())&&world.contact?.(state,job);
  hand.hidden=!center;
  if(hand.hidden)return;
  const travel=drive?.travel??state.progress;
  const turning=dragging?.tool&&drive?.kind==='turn';
  hand.style.left=(turning?dragging.cx:center.x)+'px';
  hand.style.top=(turning?dragging.cy:center.y)+'px';
  hand.style.setProperty('--diameter',center.diameter?center.diameter+'px':'11vmin');
  hand.style.setProperty('--turn',travel*360+'deg');
  hand.style.setProperty('--give',1-.067*(drive?.load??0));
  if(center.lever!=null)hand.style.setProperty('--lever',center.lever+'rad');
  hand.classList.toggle('key',center.lever!=null);
  hand.classList.toggle('offered',!drive);
  hand.classList.toggle('window',travel>=band.start&&travel<=band.end);
  hand.classList.toggle('active',Boolean(dragging?.tool||drive?.held));
}

function releaseTool(auto=false) {
  const drive=animation?.drive;
  if(!drive||drive.finish)return;
  drive.held=false;
  if(!auto&&drive.travel<animation.band.start)return;
  drive.finish=true;
  if(auto)state.handJob=null;
  state.handsOn=false;
  const button=el('actions').firstElementChild;
  if(!auto) {
    const hit=calibrate(state,null,drive.travel);
    feedback(hit?'precision':'miss');
    button.textContent=hit?'Locked':'Settling';
    button.classList.toggle('window',Boolean(hit));
  } else button.textContent='Finishing';
  button.setAttribute('aria-disabled','true');
  button.nextElementSibling.disabled=true;
  el('message').lastElementChild.textContent=animation.discharge?'Releasing suppression.':state.precision?'Precision locked.':'Finishing the repair.';
  el('grip').hidden=true;
}

function holdTool() {
  const drive=animation?.drive;
  if(!drive||drive.finish)return;
  drive.held=true;
  invalidate();
}

function watchChanged(before) {
  const s=state.storm;
  if(before===s.phase)return;
  lastPaint=-Infinity;
  if(s.phase==='won'||s.phase==='lost')state.restoredAt=clock;
  if(s.phase==='won') {
    try {
      const key='midcreek.watch.'+(state.planned?'planned':'solo');
      const best=Number(localStorage.getItem(key));
      if(!best||s.score>best)localStorage.setItem(key,String(s.score));
      if(s.grade==='A+')localStorage.setItem(key+'.par','1');
    } catch { /* Storage is optional. */ }
  }
}

function frame(time) {
  if (!world || menu.open || forecast.open || document.hidden) return;
  const dt=previous==null?1/60:Math.max(0,Math.min(.1,(time-previous)/1000));
  previous=time;
  if(replaying){
    const cursor=recorder.cursor;
    recorder.tick(dt);
    const sample=recorder.sample();
    if(sample.state.replayAngle)sample.state.patrol=null;
    // Redraws for captures and camera changes must not advance the plant.
    const elapsed=recorder.cursor-cursor;
    sample.state.frozen=elapsed===0;
    const easing=world.draw(sample.state,sample.time*1000,elapsed,dt);
    if(sample.state.plant)plantDisplay(sample.state);
    capture.draw(sample);
    review(sample.state.phase==='listen'?{rack:'ECHO'}:sample.state.sweep?{rack:'HUNT'}:sample.state.storm?{storm:true}:sample.state.grid?{grid:true}:sample.job);
    if(recorder.playing||easing)scheduled=requestAnimationFrame(frame);
    return;
  }
  state.reduced=reduced.checked;
  clock+=dt;
  if(state.aisle){
    state.hero.cruise=field.brisk();
    advanceAisle(state,dt);
    world.draw(state,clock*1000,dt);
    recorder.remember(state,clock);
    field.render(state);
    if(sound)updateSound(state,incident(state),clock,dt);
    scheduled=requestAnimationFrame(frame);
    return;
  }
  if (state.sweep) {
    const completed=runPulse(state,dt);
    if(completed)feedback('sample');
    probe(state,completed);
  } else if (state.storm) {
    const {storm}=state;
    const {phase,flywheel}=storm;
    if(storm.remaining)advanceStorm(storm,dt);
    state.rotorTurns=(state.rotorTurns??0)+wheelTurns(flywheel,storm.flywheel,dt);
    watchChanged(phase);
    watch(state);
  } else if (state.grid) {
    state.shock=Math.max(0,state.shock-dt);
    if(!state.grid.drill)advanceGrid(state.grid,dt);
    gridPanel(state.grid,clock);
  } else if(state.plant) {
    state.shock=Math.max(0,state.shock-dt);
    if(!animation&&!['lost','done'].includes(state.phase)){
      tickPlant(state,dt);
      if(plantStep())return;
    }
  } else advancePlant(state,dt);
  if (animation) {
    animation.elapsed+=dt*1000;
    const detent=animation.drive?.detent;
    const {drive,duration}=animation;
    if(drive)driveStep(drive,dt);
    state.ratchet=drive?.ratchet;
    if(drive&&drive.travel>=.87)releaseTool();
    // Hold the plunger in its pre-release travel. Letting go starts the
    // discharge clock; it cannot pan the camera away from a live grip.
    let t=drive?.travel??Math.min(1,animation.elapsed/duration);
    if(animation.discharge) {
      t=drive.finish ? Math.min(1,state.progress+dt*1000/duration) : Math.min(drive.travel,.15+.045*drive.travel);
    }
    if(state.reduced)t=1;
    if(state.plant) {
      advanceTool(state,t,dt);
      if(plantStep())return;
    } else state.progress=t;
    if(animation.drive?.detent!==detent)feedback('detent');
    if (animation.path) Object.assign(state,stride(animation.path,t));
    else if(!untimed())progressMeter();
    if (t===1) {
      state.handsOn=false;
      state.ratchet=undefined;
      if(state.plant) {
        const previousCount=state.history.length;
        finishOperation(state);
        animation=null;
        if(plantStep())return;
        if(state.history.length!==previousCount&&state.phase!=='done')feedback('clear');
      } else {
        state.progress=0;
        arrive(state);
      }
      if (state.phase==='clear'||state.phase==='done') state.restoredAt=clock;
      feedback(state.phase);
      if (state.phase==='done' && state.challenge) refreshBest();
      if (state.phase==='done' && state.challenge && !state.borrowed && state.energy>best) {
        best=state.energy;
        try { localStorage.setItem('midcreek.energy',String(best)); } catch { /* Keep the session record. */ }
      }
      if(state.phase==='done' && state.challenge&&!state.borrowed) {
        const lane=state.usedSetpoint?'setpoint':'timed';
        if(state.marks>marks[lane]) {
          marks[lane]=state.marks;
          try { localStorage.setItem('midcreek.marks.'+lane,String(state.marks)); } catch { /* Session only. */ }
        }
      }
      animation=null;
      controls();
      return;
    }
  }
  const job=incident(state);
  const aligning=state.hero?.align||state.hero?.turnToUse;
  const hit=state.hero?.hit;
  const start=state.distance;
  const walking=state.patrol?patrolStep(state,job,dt):heroStep(state,job,dt);
  if(state.plant){
    if(state.distance>start) {
      travelCost(state,(state.distance-start)/60);
      if(plantStep())return;
    }
    plantDisplay(state,false,setting);
  }
  if(hit!==state.hero?.hit)feedback('impact');
  if(aligning&&!state.hero.align&&!state.hero.turnToUse) {
    feedback(state.phase);
    controls();
    return;
  }
  if(state.phase==='listen')receivers(state,clock);
  else if(state.patrol)patrolControls(job);
  else if(state.hero&&state.phase==='walk')pilotControls(job);
  const liveAisle=state.hero&&!state.reduced&&!state.patrol&&state.inspect==null&&
    (state.phase==='walk'||state.phase==='repair'||state.phase==='listen'||state.scan||state.servicePose);
  const active=animation || walking || moving || liveAisle || state.storm?.remaining>0 || state.pulse>=0&&state.pulse<testDuration ||
    state.shock>0 || state.restoredAt!=null && clock-state.restoredAt<3.8;
  if (active || time-lastPaint>=32) {
    const visualStep=lastPaint===-Infinity?dt:Math.min(.1,Math.max(0,time-lastPaint)/1000);
    moving=world.draw(state,clock*1000,visualStep);
    if(state.plant?.role==='lead')recordLead(state,clock);
    if((animation?.drive||animation?.offer)&&!untimed())positionGrip(job);
    recorder.remember(state,clock);
    gaugesFor(job);
    lastPaint=time;
  }
  if(sound){
    const listener=state.patrol?.speed>.02 ? {...state,phase:'walk',survey:true,route:'foot',cycle:state.patrol.cycle,speed:state.patrol.speed} : state;
    updateSound(listener,job.action===job.solution?job:{...job,solution:job.action},clock,dt);
  }
  const liveGrid=state.grid?.spin!=null&&!state.grid.drill&&state.grid.phase==='running';
  if (!state.reduced||animation||sound||walking||state.shock>0||liveGrid||state.storm?.remaining>0) scheduled=requestAnimationFrame(frame);
}

function act(choice,bay) {
  if(state.plant&&choice==='report')return el('hud').click();
  if((state.phase==='handoff'&&choice==='swap')||choice==='retryPartner') {
    const next=handOver(state);
    if(!next)return;
    state=next;
    expanded=false;
    recorder.clear();
    changeShift(state);
    world.home?.();
    controls();
    return;
  }
  if(state.phase==='hold'&&choice==='wait') {
    advanceRelay(state,waitUntil(state)-state.plant.time);
    if(!stopOnTrip()){
      if(state.phase==='done')state.restoredAt=clock;
      feedback(state.phase);
      controls();
    }
    return;
  }
  if(state.phase==='brief'&&choice==='squall'){
    state.plant.squall=!state.plant.squall;
    controls();
    return;
  }
  if(state.phase==='paired'&&choice==='join') {
    startPartner(state,untimed());
    feedback('dispatch');
    controls();
    return;
  }
  if(state.phase==='brief'&&(choice==='begin'||choice==='relay')){
    startRun(state,untimed());
    if(choice==='relay'){
      startRelay(state);
      recordLead(state,clock);
    }
    feedback('dispatch');
    controls();
    return;
  }
  if(state.phase==='listen'){
    if(choice==='listen'){
      const event=listen(state,clock);
      if(event==='blocked')return;
      feedback(event);
      if(event==='found'){
        faceGoal(state,incident(state));
        controls();
        return;
      }
    } else if(choice==='face') {
      if(state.hero.command)centerCommand();
      faceEcho(state);
    } else if(choice==='lamp')state.hero.lamp=!state.hero.lamp;
    else if(choice==='waves')state.echo={...state.echo,field:!state.echo.field};
    else return;
    receivers(state,clock,true);
    invalidate();
    return;
  }
  if(state.sweep) {
    const event=probeAction(state,choice,bay);
    if(!event)return;
    feedback(event);
    if(!state.sweep){
      if(!state.hero)assignHero();
      resetCamera();
    }
    controls();
    return;
  }
  if(choice==='storm')return startMode('storm');
  if(state.storm){
    if(choice==='plan') {
      state.planned=true;
      return;
    }
    if(choice==='return')return startMode('practice');
    const {storm}=state;
    const before=storm.phase;
    stormAction(storm,choice);
    if(choice==='retry') {
      state.restoredAt=state.actionAt=null;
      recorder.clear();
    } else if(choice!=='skip'){
      state.actionAt=clock;
      state.focus=({coast:0,cool:1,shed:2})[choice]??1;
    }
    watchChanged(before);
    feedback('storm:'+choice);
    watch(state,true);
    invalidate();
    return;
  }
  if(choice==='auto'&&animation?.drive){
    releaseTool(true);
    return;
  }
  if(choice==='drive'&&animation?.drive){
    const drive=animation.drive;
    if(drive.travel>=animation.band.start)releaseTool();
    else {
      const nudge=.128/drive.gain;
      stroke(drive,nudge,drive.kind==='lift'?-nudge:nudge,nudge);
    }
    return;
  }
  if(state.patrol) {
    const p=state.patrol;
    if(choice==='return')return leaveFloor();
    if(choice==='locate') {
      if (p.selected!=null)return sample(p.selected);
      resetPatrol(state,incident(state));
      pointAt(state.patrol,incident(state).bay);
    }
    if(choice==='lamp') {
      p.lamp=!p.lamp;
      feedback('menu');
    }
    controls();
    return;
  }
  if(inControl()&&state.hero.free) {
    if(state.hero.align||state.hero.turnToUse)return;
    if(choice==='face'||choice==='engage'||choice==='lamp') {
      const job=incident(state);
      if(choice==='engage') {
        if(!requestUse(state,job))return;
        releasePad();
        feedback('menu');
      } else if(choice==='face') {
        if(state.hero.command)centerCommand();
        else faceGoal(state,job);
      } else {
        state.hero.lamp=!state.hero.lamp;
        feedback('menu');
      }
      if(state.phase==='walk')pilotControls(job,true);
      invalidate();
      return;
    }
  }
  if(choice==='grid'||state.grid&&choice==='again') {
    startMode(state.grid?.drill?'drill':'grid');
    return;
  }
  if(state.grid) {
    if(choice==='return')return startMode('practice');
    const result=state.grid.drill?drillAction(state.grid,choice):gridAction(state.grid,choice);
    if(!result)return;
    if(choice!=='wait'&&choice!=='wait4'){
      state.grid.actionAt=clock;
      state.grid.focus=({A:0,B:1,C:2,pump:0,fan:1,start:1,reset:1,bank1:0,bank2:1,bank3:2})[choice]??2;
    }
    if(result==='stable') {
      state.restoredAt=clock;
      try {
        const grid=state.grid;
        const key=grid.drill?'midcreek.drill.v2.'+grid.drill.profile:'midcreek.outage.'+grid.route;
        const score=grid.drill?.score??1;
        const saved=Number(localStorage.getItem(key));
        if(!saved||score<saved)localStorage.setItem(key,String(score));
      } catch { /* Playing offline never requires storage. */ }
    }
    if(result==='trip'||result==='locked')state.shock=1;
    feedback('grid:'+choice);
    gridPanel(state.grid,clock,true);
    invalidate();
    return;
  }
  if (choice==='lock' && animation) {
    if(untimed())return;
    const result=calibrate(state);
    if(result==null)return;
    feedback(result?'precision':'miss');
    const button=el('actions').firstElementChild;
    button.classList.toggle('window',result);
    button.textContent=result?'Locked':'Automatic';
    button.setAttribute('aria-disabled','true');
    return;
  }
  if (animation) return;
  if(choice==='setpoint') {
    setting=true;
    controls();
    return;
  }
  if(setting) {
    setting=false;
    if(choice!=='cancel') {
      const value=Number(choice);
      state.prepared=value;
      feedback('menu');
    }
    controls();
    return;
  }
  world.home?.();
  if (state.station!=null) {
    if (choice==='previous' || choice==='next') {
      state.station=(state.station+(choice==='next'?1:-1)+stations.length)%stations.length;
    } else state.station=null;
    controls();
    return;
  }
  if (state.inspect!=null) {
    const i=bays.indexOf(state.inspect);
    if (choice==='previous' || choice==='next') state.inspect=bays[(i+(choice==='next'?1:-1)+bays.length)%bays.length];
    else {
      if (choice==='tour') state.station=0;
      state.inspect=null;
    }
    if(state.inspect!=null && state.scan && trace(state,state.inspect))feedback('sample');
    controls();
    return;
  }
  if (choice==='again') {
    if(state.plant){
      if(state.leadTape)state.ponytail=state.leadTape.ponytail;
      return startMode('cascade',state.plant.squall);
    }
    if(state.echo)return startMode('echo');
    state = createShift(state.ponytail,state.challenge,Math.random,state.hunt);
    state.reduced=reduced.checked;
    assignHero();
    zoom(1);
  } else if (choice==='crew') {
    state.ponytail=!state.ponytail;
  } else {
    if(choice==='next'&&state.echo)nextEcho(state);
    else respond(state,choice);
    const { target }=incident(state);
    feedback(state.hint?'wrong':choice==='dispatch'?choice:state.phase);
    if (state.phase==='walk'&&!state.hero) {
      const bypass=incident(state).type==='fire';
      const path=journey(state.player,target,state.route==='cart',state.parked,routes(state).foot>2,bypass);
      animation={elapsed:0, path, duration:path.duration};
    } else if (state.phase==='work') {
      if(untimed())state.usedSetpoint=true;
      if(state.plant?.role==='lead')recordLead(state,clock);
      const band=lockBand(state);
      animation={elapsed:0,duration:actionDuration[incident(state).action],band};
      const zone=el('meter').firstElementChild;
      zone.style.left=band.start*100+'%';
      zone.style.width=(band.end-band.start)*100+'%';
      const manual=el('manual').checked||state.handJob===state.index;
      if(!untimed()&&(manual||world.contact&&choice!=='Suppress')){
        const tool=driveFor(incident(state));
        if(manual) {
          animation.drive=tool;
          animation.discharge=choice==='Suppress';
          state.handsOn=true;
        } else animation.offer=tool.kind;
        const grip=el('grip');
        grip.style.setProperty('--start',band.start*360+'deg');
        grip.style.setProperty('--end',band.end*360+'deg');
        grip.dataset.action=grips[tool.kind][0];
      }
    }
    if (state.phase==='walk'||state.phase==='work') state.scan=false;
  }
  controls();
}

let scheduled;
function invalidate() {
  cancelAnimationFrame(scheduled);
  lastPaint=-Infinity;
  if(!world || document.hidden || menu.open || forecast.open)return;
  scheduled=requestAnimationFrame(frame);
}

function controls() {
  field?.enable(!!state.aisle);
  if(state.aisle){
    invalidate();
    return;
  }
  const grid=Boolean(state.grid||state.storm);
  const searching=Boolean(state.sweep);
  const listening=state.phase==='listen';
  const cascade=!!state.plant;
  const report=cascade&&state.phase==='done'&&scorecard(state);
  canvas.parentNode.classList.toggle('cascade',cascade);
  if(!listening)el('gauges').removeAttribute('aria-label');
  el('call').classList.remove('deficit');
  const spare=reliefCost(state);
  el('retryShift').hidden=!(spare&&!state.patrol&&!animation&&!setting&&state.inspect==null&&state.station==null);
  el('retryShift').textContent=`Borrow ${spare} · unranked`;
  const patrol=Boolean(state.patrol);
  const tending=state.phase==='repair'||state.phase==='work';
  const onboard=Boolean(state.hero||world.contact&&tending)&&!patrol&&state.station==null&&state.inspect==null&&!searching;
  const showMeters=onboard&&expanded;
  canvas.parentNode.classList.toggle('onboard',onboard);
  canvas.parentNode.classList.toggle('instruments',showMeters);
  canvas.parentNode.classList.toggle('tending',onboard&&tending);
  el('hud').hidden=!onboard||['brief','paired','handoff'].includes(state.phase);
  el('hud').setAttribute('aria-expanded',String(showMeters));
  el('hud').title=showMeters?'Stow instruments (M)':'Full instruments (M)';
  if(!cascade)plantDisplay(state);
  world.resetMarker?.();
  if(state.hero)state.hero.free=listening||['ready','route','walk','clear','done','hold','paired','handoff'].includes(state.phase);
  const direct=inControl()&&(state.hero.free||state.phase==='repair');
  const piloting=Boolean(direct&&state.phase==='walk');
  if(state.hero?.command&&(!direct||!state.hero.free||state.hero.pushing))state.hero.command=null;
  const command=Boolean(state.hero?.command);
  el('command').hidden=!onFoot()||touch.matches&&!command;
  el('command').setAttribute('aria-pressed',String(command));
  canvas.parentNode.classList.toggle('command',command);
  canvas.classList.remove('selectable');
  const drive=animation?.drive;
  // Only the next rendered pose knows the projected grip, including after a resize.
  el('grip').hidden=true;
  canvas.parentNode.classList.toggle('island',grid);
  canvas.parentNode.classList.toggle('watch',Boolean(state.storm));
  canvas.parentNode.classList.toggle('hunting',searching);
  canvas.parentNode.classList.toggle('listening',listening);
  el('probe').hidden=!searching;
  canvas.parentNode.classList.toggle('patrol',patrol);
  canvas.parentNode.classList.toggle('piloting',piloting);
  el('move').hidden=!patrol&&!direct;
  el('crosshair').hidden=!patrol&&!(direct&&state.hero.free&&state.visor);
  if(!patrol)el('crosshair').classList.remove('found');
  el('floor').hidden=grid||searching||listening||cascade||canvas.dataset.renderer!=='webgl2';
  el('floor').disabled=Boolean(animation||setting||state.station!=null||piloting);
  el('floor').setAttribute('aria-pressed',String(patrol));
  el('visor').hidden=canvas.dataset.renderer!=='webgl2'||patrol||state.station!=null||state.inspect!=null;
  el('visor').setAttribute('aria-pressed',String(Boolean(state.visor)));
  el('scan').hidden=grid;
  el('inspect').hidden=grid||searching||listening||cascade;
  const scan=el('scan');
  if(listening) {
    scan.disabled=false;
    scan.querySelector('span').textContent='Waves';
    scan.setAttribute('aria-label','Acoustic field');
    scan.title='Acoustic field (T)';
    el('meter').hidden=true;
    receivers(state,clock,true);
    invalidate();
    return;
  }
  scan.querySelector('span').textContent=searching?'IR':'Trace';
  scan.setAttribute('aria-label',searching?'Infrared camera':'Trace systems');
  scan.title=searching?'Infrared camera (T)':'Trace systems (T)';
  if(searching) {
    scan.disabled=false;
    scan.setAttribute('aria-pressed',String(state.infrared));
    el('meter').hidden=true;
    probe(state,true);
    invalidate();
    return;
  }
  if(patrol) {
    el('inspect').disabled=true;
    el('meter').hidden=true;
    el('scan').setAttribute('aria-pressed',String(state.scan));
    el('sector').textContent='FLOOR';
    el('move').firstElementChild.style.transform='';
    patrolControls(incident(state),true);
    invalidate();
    return;
  }
  if(grid) {
    el('sector').textContent=state.storm?'WATCH':state.grid.drill?'DRILL':'ISLAND';
    el('meter').hidden=true;
    if(state.storm)watch(state,true);
    else gridPanel(state.grid,clock,true);
    invalidate();
    return;
  }
  if(el('gauges').className){
    lastMeters='';
    el('gauges').className='';
  }
  const job=incident(state);
  const current=`${job.rack} · ${job.name}`;
  const tasks=state.jobs.length;
  const path=routes(state);
  const cost=key=>state.challenge?` · ${path[key]}`:'';
  const inspecting=state.inspect!=null;
  const station=stations[state.station];
  const active=state.inspect===job.bay && !['clear','done'].includes(state.phase);
  el('inspect').disabled=Boolean(animation||setting||piloting);
  el('scan').disabled=Boolean(animation||setting||station);
  el('scan').setAttribute('aria-pressed',String(state.scan));
  el('sector').textContent=station?'TOUR':state.scan?'TRACE':command?'COMMAND':state.visor?'VISOR':direct?'WALK':'ROW B';
  el('meter').hidden=state.phase!=='work'||untimed();
  const plan=state.challenge&&reservePlan(state);
  const short=plan&&plan.margin<0&&state.phase!=='lost';
  const choosing=state.phase==='route'&&!inspecting&&!station;
  const reserve=short?` · Short ${-plan.margin}`:choosing?` · Need ${plan.minimum} · Spare ${plan.margin}`:'';
  const call=cascade&&state.phase==='brief'?
    (state.plant.squall?'Grid off '+cutAt+'–'+returnAt+' s':'Water ~'+Math.ceil(100/state.plant.leakRate)+' s')+
      ' · Limit 40°C · '+(untimed()?'Setpoints':'Live'):
    cascade?`${state.plant.role?'Relay':'Cascade'} · ${state.history.length}/3 · ${state.plant.assisted||untimed()?'Setpoints':'Live'}`:
    state.challenge?`${state.borrowed?'Relief':'Challenge'} · ${state.energy} energy · ${state.index+1}/${tasks}${reserve}`:
    `${state.echo?'Echo shift':state.hunt?'Heat hunt':'Practice'} · Call 0${state.index+1} / 0${tasks}`;
  el('call').classList.toggle('deficit',Boolean(short));
  el('call').textContent=station?'Facility tour':inspecting?state.scan?'Trace · Rack telemetry':'Rack inspection':setting?'Untimed precision':call;
  el('inspect').setAttribute('aria-pressed',String(inspecting || Boolean(station)));
  const dial=calibration(state);
  const workTools=job.choices.map(label=>[label,label]);
  if(untimed())workTools.push(['setpoint',state.prepared===false?'Setpoint':state.prepared+' '+dial.unit]);
  const diagnosis=state.traced?job.telemetry:state.measured?job.symptom:job.clue;
  const retry=state.plant?.role==='partner'&&['lost','done'].includes(state.phase);
  const partnerRetry=['retryPartner',state.ponytail?'Retry as Jo':'Retry as Max'];
  const squall=state.plant?.squall;
  const [title,description,buttons]=setting?[
    'Choose a setpoint', state.measured?job.symptom+' · '+dial.clue:dial.clue,
    [...dial.choices.map(n=>[String(n),n+' '+dial.unit]),['cancel','Back']],
  ]:station?[
    station.name,station.detail,[['previous','Previous'],['next','Next'],['return','Return']],
  ]:inspecting?[
    `B${String(state.inspect+7).padStart(2,'0')} · ${active?job.name:'Online'}`,
    active?state.traced?'Trace: '+job.telemetry:job.symptom:'No active faults on this rack.',
    [['previous','Previous'],['next','Next'],['tour','Tour'],['return','Return']],
  ]:{
    brief:[squall?'Squall · cut at '+cutAt+' s':'Three alarms at once',
      squall?'Shed load first. Try B07, B09, then B03. B09 recharges only with grid power.':
        'Cool before restoring power. Relay: record B07, then play beside yourself.',
      [['begin','Start solo'],['relay','Relay'],['crew',state.ponytail?'Crew: Jo':'Crew: Max'],['squall','Squall']]],
    handoff:['B07 recorded · '+state.plant?.time.toFixed(1)+' s',
      'Rewind. Your first repair will play beside you.',
      [['swap',state.ponytail?'Be Max':'Be Jo'],['again','Start over']]],
    paired:['Same alarms · '+(state.ponytail?'Jo':'Max'),
      (state.ponytail?'Max':'Jo')+' seals B07 at '+state.plant?.finishAt?.toFixed(1)+' s. You take B09 and B03.',
      [['join','Run together'],['again','Start over']]],
    hold:state.history.length===3?['Bridge the cut','Balance service against cell reserve.',[['wait','Advance']]]:
      ['Waiting for B07','Shed load or advance to the recorded seal.',[['wait','Advance']]],
    ready:[current,state.scan?'Tap the warm rack for help (costs a mark).':
      command?'Click to move. WASD pans. Esc to follow.':
      direct?touch.matches?'Use the pad to walk. Drag to look.':'Click the floor or use WASD. Click '+(state.ponytail?'Jo':'Max')+' for Command.':
      job.type==='fire'?'Use the remote panel at the exit.':
      state.challenge?state.surveyed?'Sample logged. Wide lock band.':world.orbit?'Floor: sample for a wider lock band.':'Inspect to read the instruments.':'Tap the alarm to dispatch.',
      [['dispatch',direct?'Dispatch':job.type==='fire'?'Go to console':'Go to rack'],['crew',state.ponytail?'Crew: Jo':'Crew: Max']]],
    route:[`${job.rack} · ${path.load}`,path.blocked?'Cart inside the cordon. Take the outer aisle.':state.challenge?
      short?'Borrow a reserve to continue unranked.':`${plan.heavy} heavy kits left · ${state.cartCharges} cart charges`:
      job.type==='fire'?'Use the outer aisle to reach the exit.':direct?'Carry the kit or collect the cart.':'Walk directly or take the cart ramp.',
      [['foot','On foot'+cost('foot')],['cart',path.blocked?'Cordon':(direct?'Cart':'Cart ramp')+cost('cart')]]],
    walk:piloting?[current,'',[['engage','Repair'],['face','Face'],['lamp','Lamp']]]:
      [current,job.type==='fire'?'Heading to the exit panel.':state.route==='cart'?'Taking the cart ramp.':'Taking the service aisle.',[['busy','Walking…']]],
    repair:[current,(state.hint||diagnosis)+(state.challenge?' · Tool 1 / miss 2':''),workTools],
    work:untimed()?[job.solution,state.precision?'Setpoint matched.':'Automatic calibration.',[['busy','Working…']]]
      :drive?[job.solution,(world.contact?grips[drive.kind][1]+' or hold':'Hold')+' '+drive.label+'. Release on mint.',[['drive',drive.label],['auto','Auto']]]
      :[job.solution,canTakeGrip()?grips[animation.offer][1]+' or Lock on mint.':'Lock in the mint band for precision.',[['lock','Lock']]],
    clear:[`${job.rack} restored`,`${state.locked}/2 ${state.usedSetpoint?'calibrations':'locks'} · ${state.history.at(-1)?.marks.score??0}/2 marks`,[['next','Next job']]],
    lost:cascade?[`${state.plant.trip} · ${state.plant.time.toFixed(1)} s`,
      state.plant.trip==='Heat trip'?'Shed load until cooling is back.':state.plant.trip==='Loop dry'?
        'Close the valve at B07 first.':gridDown(state.plant)?'Shed load before the cut. B09 slows the drain.':'Bring up B09 before the cell drains.',
      retry?[partnerRetry,['again','Start over']]:[['again','Try again']]]:
      ['Reserve depleted',`${state.index} of ${tasks} restored. Save the cart for heavy kits.`,[['again','Try again']]],
    done:cascade?[`Hall stable · ${report.grade} · ${report.total}/100`,
      `${state.plant.time.toFixed(1)} s · ${serviceLevel(state.plant)}% served · Peak ${state.plant.peak.toFixed(1)}°C · ${state.precise}/6 locks`,
      [['again',retry?'Start over':'Play again'],['report',expanded?'Hide score':'Scorecard'],...(retry?[partnerRetry]:[])]]:
      ['Hall stable',`${state.borrowed?'Relief · unranked':state.usedSetpoint?'Setpoints':'Timed'} · ${state.marks}/${tasks*2} marks · ${state.errors===0?'No mistakes':`${state.errors} mistake${state.errors===1?'':'s'}`}`,[['again','Play again'],['grid','Black start'],['storm','Storm watch']]],
  }[state.phase];
  el('message').classList.toggle('bad',Boolean(state.hint&&!station&&!inspecting||state.phase==='lost'));
  el('message').innerHTML=`<strong>${title}</strong><small>${description}</small>`;
  if(cascade)plantDisplay(state,true,setting);
  const group=el('actions');
  const focused=group.contains(document.activeElement)?document.activeElement.value:null;
  const choosingTool=state.phase==='repair'&&!inspecting&&!station;
  const controls=buttons.map(([choice,label],index)=>{
    const button=document.createElement('button');
    if ((inspecting || station) ? choice==='return' : !index && !['repair','work','walk'].includes(state.phase)) button.className='primary';
    if (!setting && !inspecting && !station && !['lock','setpoint','drive','auto','report'].includes(choice))
      button.innerHTML=toolIcon(({begin:'dispatch',join:'dispatch',swap:'crew',relay:'crew',retryPartner:'again',wait:'next'})[choice]??choice);
    if (choice==='setpoint')button.className='setpoint';
    if(choosingTool||(state.plant&&state.phase!=='walk'&&state.phase!=='work'))
      button.setAttribute('aria-keyshortcuts',String(index+1));
    if(choice==='retryPartner')button.title='Rewind with the same B07 recording and readings';
    if(choice==='relay')button.title='Record your B07 repair, then rewind and work beside it';
    if(choice==='squall'){
      button.title='Add a forecast power cut to solo or Relay';
      button.setAttribute('aria-pressed',String(!!squall));
    }
    button.append(label);
    button.value=choice;
    button.disabled=choice==='cart' && (path.blocked||state.challenge && !state.cartCharges);
    if(choosing&&state.challenge&&!button.disabled) {
      const {margin}=reservePlan(state,choice);
      if(margin<0) {
        button.className='deficit';
        const warning=document.createElement('small');
        warning.textContent=`Short by ${-margin}`;
        button.append(warning);
      } else if(reservePlan(state,'foot').margin<0)button.className='primary';
    }
    button.setAttribute('aria-disabled',String(button.disabled || choice==='busy'));
    if(choice==='drive'){
      // The end stop can replace this button under a held finger. Consume
      // its compatibility click before the browser retargets it to the next job.
      button.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
      button.onpointerdown=e=>{
        if(e.button!==0)return;
        button.setPointerCapture(e.pointerId);
        holdTool();
      };
      button.onpointerup=()=>releaseTool();
      button.onpointercancel=()=>{if(animation?.drive)animation.drive.held=false};
      button.onclick=e=>{if(!e.detail)act(choice)};
    } else button.onclick=()=>act(choice);
    return button;
  });
  group.replaceChildren(...controls);
  if(piloting)pilotControls(job,true);
  // Never carry Repair/Lock focus onto a shuffled tool or Restart.
  if(focused){
    const neutral=choosingTool||state.phase==='lost'||state.phase==='done';
    (neutral?group:controls.find(button=>button.value===focused)??controls[0]).focus({preventScroll:true});
  }
  gaugesFor(job);
  invalidate();
}

el('command').onclick=()=>{
  if(state.aisle)return field.command('command');
  if(!onFoot()||!setCommand(state,!state.hero.command))return;
  releasePad();
  world.home?.();
  feedback('menu');
  controls();
};
el('visor').onclick=()=>{
  if(state.aisle)return field.command('visor');
  if(el('visor').hidden)return;
  if(state.hero?.command)setCommand(state,false);
  state.visor=!state.visor;
  world.home?.();
  feedback('menu');
  controls();
};
el('hud').onclick=()=>{
  if(state.aisle)return field.command('map');
  if(el('hud').hidden)return;
  expanded=!expanded;
  controls();
};
el('floor').onclick=()=>{
  if(state.patrol)return leaveFloor();
  if(el('floor').hidden||el('floor').disabled)return;
  stopHero(state);
  resetPatrol(state,incident(state));
  state.inspect=null;
  state.scan=false;
  feedback('menu');
  controls();
};
el('inspect').onclick=()=>{
  stopHero(state);
  world.home?.();
  state.inspect=state.inspect==null && state.station==null?incident(state).bay:null;
  state.station=null;
  if(state.inspect!=null&&state.scan&&trace(state,state.inspect))feedback('sample');
  controls();
};
el('scan').onclick=()=>{
  if(state.aisle)return field.command('scan');
  if(state.phase==='listen')return act('waves');
  if(state.sweep)return act('infrared');
  if(state.grid||state.storm)return;
  state.scan=!state.scan;
  if(state.patrol)state.patrol.sample=null;
  if(state.scan && state.inspect!=null)trace(state,state.inspect);
  feedback('scan');
  controls();
};
let dragging;
let lastPick=-Infinity;
function cableAt(e) {
  if(!world.pickCable||state.reduced||state.sweep||state.grid||state.storm||replaying||animation)return null;
  if(!state.patrol&&state.inspect==null&&!(state.hero?.free&&state.visor))return null;
  return world.pickCable(e.offsetX,e.offsetY);
}
function stopMoving() {
  if(animation?.drive)animation.drive.held=false;
  stopPatrol(state.patrol);
  stopHero(state);
  releasePad();
  if(state.aisle){
    field?.cancel();
    state.aisle.walk=null;
  }
  dragging=null;
  canvas.classList.remove('pullable','selectable');
}
const pad=el('move');
let padPointer=null;
function thumb(e) {
  if(replaying||e.pointerId!==padPointer||!pad.hasPointerCapture(e.pointerId)||(!state.patrol&&!inControl()))return;
  const box=pad.getBoundingClientRect();
  const x=e.clientX-(box.x+box.width/2),y=e.clientY-(box.y+box.height/2);
  const scale=Math.max(box.width*.34,Math.hypot(x,y));
  if(!state.patrol&&state.phase==='repair'&&Math.hypot(x,y)>5&&stepAway(state))controls();
  const subject=state.patrol??state.hero;
  subject.axis=Math.hypot(x,y)>4?[x/scale,y/scale]:[0,0];
  if(state.patrol)subject.sample=null;
  pad.firstElementChild.style.transform=`translate(${x/scale*24}px,${y/scale*24}px)`;
  invalidate();
}
function releasePad(e) {
  if(e&&e.pointerId!==padPointer)return;
  if(padPointer!=null&&pad.hasPointerCapture(padPointer))pad.releasePointerCapture(padPointer);
  padPointer=null;
  if(state.patrol)state.patrol.axis=[0,0];
  if(state.hero)state.hero.axis=[0,0];
  pad.firstElementChild.style.transform='';
}
pad.onpointerdown=e=>{
  if(padPointer!=null)return;
  if(state.aisle)field.startTouch();
  padPointer=e.pointerId;
  pad.setPointerCapture(padPointer);
  thumb(e);
};
pad.onpointermove=thumb;
pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=releasePad;
// Only the primary touch gets a compatibility click. A second thumb can
// work the deck while the first steers, but must lift on its original key.
el('actions').onpointerup=e=>{
  if(e.pointerType!=='touch'||e.isPrimary||!e.target.hasPointerCapture(e.pointerId))return;
  const button=e.target.closest('button');
  if(button&&button.value!=='drive'&&button.contains(document.elementFromPoint(e.clientX,e.clientY)))button.click();
};
function bindScene() {
  canvas.onpointerdown=e=>{
    if(replaying)return;
    if(state.aisle)return field.down(e);
    if(dragging||e.button!==0)return;
    if(animation?.drive&&!animation.drive.finish||canTakeGrip()) {
      const job=incident(state);
      const contact=world.contact?.(state,job);
      if(!contact)return;
      const {x:cx,y:cy}=contact;
      const radius=el('grip').offsetWidth*.5;
      if(Math.hypot(e.clientX-cx,e.clientY-cy)>radius+(animation.drive?27:12))return;
      if(!animation.drive) {
        animation.drive=driveFor(job,state.progress);
        animation.offer=null;
        state.handsOn=true;
        state.handJob=state.index;
        controls();
      }
      dragging={id:e.pointerId,x:e.clientX,y:e.clientY,tool:true,cx,cy,radius};
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    const cable=cableAt(e);
    const order=e.pointerType==='mouse'&&!e.ctrlKey&&cable==null&&onFoot();
    dragging={id:e.pointerId,x:e.clientX,y:e.clientY,used:false,cable,order};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(state.aisle)return field.move(e);
    if(!dragging) {
      if(e.pointerType==='mouse'&&e.timeStamp-lastPick>64) {
        lastPick=e.timeStamp;
        canvas.classList.toggle('pullable',cableAt(e)!=null);
        canvas.classList.toggle('selectable',!replaying&&onFoot()&&!state.visor&&world.hitsHero(e.offsetX,e.offsetY,state));
      }
      return;
    }
    if(dragging.id!==e.pointerId)return;
    const dx=e.clientX-dragging.x,dy=e.clientY-dragging.y;
    if(dragging.tool) {
      if(!animation?.drive)return;
      const {x,y,cx,cy,radius}=dragging;
      const angle=Math.atan2(e.clientY-cy,e.clientX-cx)-Math.atan2(y-cy,x-cx);
      const nearAxis=Math.min(Math.hypot(x-cx,y-cy),Math.hypot(e.clientX-cx,e.clientY-cy))<radius*.27;
      const scale=Math.min(canvas.clientWidth,canvas.clientHeight,6.4*radius);
      const arc=nearAxis?0:Math.atan2(Math.sin(angle),Math.cos(angle));
      dragStroke(animation.drive,dragging,dx/scale,dy/scale,arc);
      dragging.x=e.clientX;
      dragging.y=e.clientY;
      return;
    }
    if(!world.orbit)return;
    if(!dragging.used&&Math.hypot(dx,dy)<5)return;
    const {cable}=dragging;
    if(cable!=null&&!dragging.used)feedback('pluck');
    dragging={id:e.pointerId,x:e.clientX,y:e.clientY,used:true,cable};
    if(cable!=null)world.tug(cable,dx/12,dy/12);
    else if(state.patrol) {
      state.patrol.sample=null;
      look(state.patrol,dx*2.37/canvas.clientWidth,dy*1.87/canvas.clientHeight);
    } else if(state.hero?.command){
      const a=world.pickFloor(e.offsetX-dx,e.offsetY-dy),b=world.pickFloor(e.offsetX,e.offsetY);
      if(a&&b)panCommand(state.hero.command,a[0]-b[0],a[1]-b[1]);
    } else if(inControl()&&state.hero.free){
      state.hero.aim=null;
      look(state.hero,-dx*3.79/canvas.clientWidth,-dy*2.08/canvas.clientHeight);
    } else world.orbit(dx,dy);
    invalidate();
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(state.aisle){if(e.type==='pointercancel')field.cancel();return}
    if(dragging?.id!==e.pointerId)return;
    if(dragging?.tool&&animation?.drive)animation.drive.held=false;
    dragging=null;
  };
  canvas.onpointerup=e=>{
    if(state.aisle)return field.up(e);
    if(!dragging||dragging.id!==e.pointerId)return;
    if(dragging.tool){dragging=null;releaseTool();return}
    const tap=!dragging.used;
    const order=dragging.order&&Math.hypot(e.clientX-dragging.x,e.clientY-dragging.y)<5&&onFoot();
    dragging=null;
    if(!tap||state.station!=null||animation||setting||replaying)return;
    const x=e.offsetX,y=e.offsetY;
    const alarm=world.hitsAlarm?.(x,y);
    if(order&&!alarm&&!state.visor&&world.hitsHero(x,y,state)) {
      if(state.hero.command)return centerCommand();
      return el('command').click();
    }
    const bay=world.pickRack(x,y,Boolean(state.hero?.command));
    if(state.sweep)return act('select',bay);
    const active=alarm||bay===incident(state).bay;
    if(active&&inControl()&&state.phase==='walk'&&objective(state,incident(state)).close)return act('engage');
    if(world.ripple?.(x,y)) {
      feedback('splash');
      invalidate();
      if(!order)return;
    }
    if(state.plant&&bay!=null&&state.phase==='walk'&&!alarm) {
      const index=state.jobs.findIndex(([,b])=>b===bay);
      if(index>=0&&!state.plant.sites[index].done) {
        visit(index);
        if(state.index!==index)return;
        if(objective(state,incident(state)).close)return act('engage');
      }
      if(!order)return;
    }
    if(state.patrol)return sample(bay);
    if(state.inspect!=null||state.scan&&!state.plant&&state.phase!=='walk') {
      if(bay==null)return;
      stopHero(state);
      state.inspect=bay;
      if(trace(state,bay))feedback('sample');
      world.home?.();
      controls();
    } else if(state.phase==='ready'&&!state.hero?.command&&world.hitsRack(x,y)) {
      act('dispatch');
    } else if(order) {
      const job=incident(state);
      const goal=(alarm||bay===job.bay)&&['ready','route','walk'].includes(state.phase)&&objective(state,job);
      const point=goal?[goal.slotX,goal.slotZ]:bay!=null?[bay*.8+.4,64/60]:world.pickFloor(x,y);
      if(point&&walkTo(state,job,...point,Boolean(goal)))invalidate();
    }
  };
  canvas.onwheel=e=>{
    if(replaying)return;
    if(state.aisle)return field.wheel(e);
    if(e.ctrlKey||!e.deltaY)return;
    e.preventDefault();
    zoom(state.zoom-Math.sign(e.deltaY)*.1);
  };
}
function resetCamera() {
  world.home?.();
  if(state.patrol)resetPatrol(state,incident(state));
  else if(state.hero?.command)centerCommand();
  else if(state.phase==='listen')faceEcho(state);
  else if(inControl()&&state.hero.free)faceGoal(state,incident(state));
  zoom(1);
}
function fallback() {
  if(replaying)leaveReview();
  field?.enable(false);
  field=null;
  el('fieldModes').hidden=true;
  if(state.aisle){
    recorder.clear();
    state=createShift(state.ponytail);
    state.reduced=reduced.checked;
    changeShift(state);
  }
  const replacement=canvas.cloneNode(false);
  canvas.replaceWith(replacement);
  canvas=replacement;
  el('beacon').hidden=true;
  el('advanced').hidden=true;
  el('travelPref').hidden=el('heroGuide').hidden=el('commandGuide').hidden=el('cartGuide').hidden=true;
  el('echo').hidden=el('echoGuide').hidden=el('hud').hidden=el('hudGuide').hidden=true;
  el('cascade').hidden=el('cascadeGuide').hidden=el('relayGuide').hidden=el('squallGuide').hidden=true;
  if(state.plant) {
    recorder.clear();
    state=createShift(state.ponytail);
    state.reduced=reduced.checked;
    animation=null;
    setting=false;
  }
  if(state.hero) {
    if(state.phase==='listen')state.phase='ready';
    state.echo=null;
    state.hero=null;
    state.lane=64;
    if(state.phase==='walk')arrive(state);
  }
  state.visor=false;
  el('visor').hidden=el('visorGuide').hidden=true;
  el('angle').hidden=el('angle').disabled=true;
  world=createWorld(canvas,el('map'));
  canvas.dataset.renderer='canvas';
  bindScene();
  if(state.patrol)leaveFloor();
  el('floor').hidden=true;
}
async function start() {
  try {
    const classic=new URLSearchParams(location.search).has('classic');
    const context=!classic&&globalThis.WebGL2RenderingContext&&
      canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'});
    if(!context)fallback();
    else {
      const {createStage}=await import('./stage.mjs');
      world=await createStage(canvas,el('map'),el('beacon'),context);
      canvas.dataset.renderer='webgl2';
      el('fieldModes').hidden=false;
      field=fieldControls({
        current:()=>state,scene:()=>world,active:()=>!menu.open&&!replaying&&!document.hidden,
        start:startField,pause:openMenu,clear:stopMoving,redraw:invalidate,zoom,
        listen:()=>{if(!soundChosen&&!sound&&!el('sound').hidden)el('sound').click()},
        mix:()=>setMix(el('music').valueAsNumber,el('effects').valueAsNumber),
      });
      bindScene();
      canvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault();
        stopMoving();
        fallback();
        controls();
      },{once:true});
    }
  } catch (error) {
    console.warn('Using the illustrated hall.',error);
    fallback();
  }
  if(canvas.dataset.renderer==='webgl2'&&!guided.checked&&!new URLSearchParams(location.search).has('legacy')){
    state=createAisle();
    try {if(localStorage.getItem(motionKey)==null)reduced.checked=matchMedia('(prefers-reduced-motion: reduce)').matches}
    catch {reduced.checked=matchMedia('(prefers-reduced-motion: reduce)').matches}
  }else assignHero();
  state.reduced=reduced.checked;
  // Finish all first-frame work behind the curtain, including driver programs
  // not covered by compileAsync (shadow, reflection and resolve passes).
  try {
    world.draw(state,0,1/60);
  } catch(error) {
    if(canvas.dataset.renderer!=='webgl2')throw error;
    console.warn('Could not draw the 3D hall.',error);
    fallback();
    world.draw(state,0,1/60);
  }
  el('loading').hidden=true;
  canvas.parentNode.setAttribute('aria-busy','false');
  controls();
}
function zoom(value) {
  state.zoom=Math.min(1.6,Math.max(.8,Math.round(value*10)/10));
  el('zoom').textContent=`${Math.round(state.zoom*100)}%`;
  el('zoom').setAttribute('aria-label',`Reset zoom, currently ${el('zoom').textContent}`);
  el('out').disabled=state.zoom<=.8;
  el('in').disabled=state.zoom>=1.6;
  invalidate();
}
function openMenu() {
  if (menu.open || !world) return;
  field?.prepareMenu();
  stopMoving();
  refreshBest();
  pauseSound(true);
  el('reviewLast').disabled=recorder.duration()<.1;
  el('record').textContent=best<0?'No challenge cleared yet.':`Best finish: ${best} energy left.`;
  if(marks.timed>=0)el('record').textContent+=` Timed: ${marks.timed}/12.`;
  if(marks.setpoint>=0)el('record').textContent+=` Setpoints: ${marks.setpoint}/12.`;
  try {
    const staged=Number(localStorage.getItem('midcreek.outage.staged'));
    const bypass=Number(localStorage.getItem('midcreek.outage.bypass'));
    if(staged||bypass)el('record').textContent+=' Black start: '+[staged&&'staged',bypass&&'bypass'].filter(Boolean).join(' + ')+' cleared.';
    const scores=[];
    for(const {key,name} of drillProfiles) {
      const score=Number(localStorage.getItem('midcreek.drill.v2.'+key));
      if(score>0)scores.push(name+' '+score);
    }
    if(scores.length)el('record').textContent+=' Drill: '+scores.join(' / ')+'.';
    const watches=[];
    for(const lane of ['solo','planned']){
      const key='midcreek.watch.'+lane;
      const score=Number(localStorage.getItem(key));
      if(score>0&&score<=100)watches.push(score+'/100 '+lane+
        (localStorage.getItem(key+'.par')==='1'?' (A+ earned)':''));
    }
    if(watches.length)el('record').textContent+=' Watch: '+watches.join(' · ')+'.';
  } catch { /* Storage is optional. */ }
  menu.showModal();
}
el('menu').onclick=openMenu;
el('retryShift').onclick=()=>{if(relief(state))controls()};
forecast.addEventListener('close',()=>{
  previous=null;
  pauseSound(document.hidden);
  if(state.storm)watch(state,true);
  invalidate();
});
forecast.addEventListener('focusin',()=>pauseSound(true));
function leaveReview() {
  if(!replaying)return;
  capture.close();
  replaying=false;
  canvas.parentElement.classList.remove('replaying');
  el('review').hidden=true;
  world.home?.();
  previous=null;
  pauseSound(document.hidden);
  controls();
  el('menu').focus({preventScroll:true});
}
el('reviewLast').onclick=()=>{
  if(!recorder.open(reduced.checked))return;
  replaying=true;
  menu.close();
  canvas.parentElement.classList.add('replaying');
  el('review').hidden=false;
  review();
  el('play').focus({preventScroll:true});
  invalidate();
};
el('resume').onclick=()=>menu.close();
menu.onclose=()=>{
  previous=null;
  pauseSound(document.hidden||replaying);
  invalidate();
};
function startField(mode,lesson='coolant',loose=false) {
  if(canvas.dataset.renderer!=='webgl2')return;
  field.prepareMenu();
  stopMoving();
  recorder.clear();
  expanded=setting=false;
  animation=null;
  clock=0;
  previous=null;
  state=createAisle(mode,lesson,el('technician').value==='Jo',loose);
  state.reduced=reduced.checked;
  world.home?.();
  changeShift(state);
  menu.close();
  controls();
  if(mode==='shortest')field.command('map');
}
function startMode(mode,squall=false) {
  field?.enable(false);
  recorder.clear();
  expanded=false;
  animation=null;
  setting=false;
  state=mode==='echo'?startEcho(state.ponytail):mode==='cascade'?createCascade(state.ponytail):
    createShift(state.ponytail,mode==='challenge',Math.random,mode==='hunt');
  if(state.plant)state.plant.squall=!!squall;
  state.reduced=reduced.checked;
  if(mode==='grid'||mode==='drill'||mode==='storm') {
    if(mode==='storm')state.storm=createStorm();
    else state.grid=mode==='drill'?createDrill(Math.random,'random'):createGrid(Math.random);
    state.phase=state.storm?'storm':'grid';
    state.player=-342;
    state.parked=-312;
    state.lane=64;
    feedback(state.phase+':entry');
  }
  if(!state.echo&&!state.plant)assignHero();
  changeShift(state);
  menu.close();
  resetCamera();
  controls();
  el('actions').firstElementChild.focus({preventScroll:true});
}
for (const mode of ['practice','challenge','grid','drill','storm','hunt','echo','cascade']) el(mode).onclick=()=>startMode(mode);
el('sound').onclick=()=>{
  soundChosen=true;
  sound=toggleSound();
  el('sound').setAttribute('aria-pressed',String(sound));
  invalidate();
};
el('sound').hidden=!window.AudioContext&&!window.webkitAudioContext;
el('musicCredit').textContent=workshopCredits;
document.addEventListener('keydown',event=>{
  if(state.aisle&&!replaying)return field.keydown(event);
  if(!menu.open&&!replaying&&(event.code==='Space'||event.code==='Enter')&&
      (event.target===el('actions')&&['repair','lost','done'].includes(state.phase)||
       event.repeat&&el('actions').contains(event.target))){
    event.preventDefault();
    return;
  }
  if(!world||event.repeat||event.altKey||event.ctrlKey||event.metaKey||forecast.open)return;
  if(replaying){
    if(event.key==='Escape'){event.preventDefault();leaveReview()}
    else if(event.code==='KeyC')el('angle').click();
    else if(event.code==='KeyD'&&!el('director').hidden)el('director').click();
    return;
  }
  if(!menu.open && event.code==='KeyF') {
    el('floor').click();
    return;
  }
  if(!menu.open&&!el('command').hidden&&(event.code==='KeyO'||event.key==='Escape'&&state.hero?.command)) {
    event.preventDefault();
    el('command').click();
    return;
  }
  if(!menu.open&&event.code==='KeyH'&&!el('visor').hidden){
    el('visor').click();
    return;
  }
  if(!menu.open&&event.code==='KeyM'&&!el('hud').hidden){
    el('hud').click();
    return;
  }
  if(!menu.open&&state.plant){
    const site=['KeyZ','KeyX','KeyC'].indexOf(event.code);
    if(site>=0)return visit(site);
    if(event.code==='KeyV')return changeLoad();
  }
  if(!menu.open&&state.patrol) {
    if(steer(state.patrol,event.code,true)) {
      state.patrol.sample=null;
      event.preventDefault();
      invalidate();
      return;
    }
    if(event.key==='Escape'){event.preventDefault();leaveFloor();return}
    if(event.code==='KeyL'){act('lamp');return}
  }
  if (!menu.open && setting && event.key==='Escape') {
    event.preventDefault();
    act('cancel');
    return;
  }
  if(!menu.open&&inControl()){
    const key=event.code;
    if(state.phase==='repair'&&(['KeyW','KeyA','KeyS','KeyD'].includes(key)||key==='Escape')){
      event.preventDefault();
      stepAway(state);
      controls();
      if(key==='Escape')return;
    }
    if(state.hero.free&&!state.hero.align) {
      if(steer(state.hero,key,true)) {
        event.preventDefault();
        if(['ArrowLeft','ArrowRight','KeyQ','KeyE'].includes(key))state.hero.aim=null;
        invalidate();
        return;
      }
      if(key==='KeyR'||key==='KeyL')return act(key==='KeyR'?'face':'lamp');
      if(key==='Space'&&(state.phase==='walk'||state.phase==='listen')){
        event.preventDefault();
        act(state.phase==='listen'?'listen':'engage');
        return;
      }
    }
  }
  if(!menu.open && state.phase==='work' && event.code==='Space'&&!untimed()){
    event.preventDefault();
    if(animation?.drive)holdTool();
    else act('lock');
    return;
  }
  if(!menu.open && event.key.toLowerCase()==='t'&&!state.grid&&!state.storm){
    el('scan').click();
    return;
  }
  if(!menu.open && /^[1-4]$/.test(event.key)){
    el('actions').children[Number(event.key)-1]?.click();
    return;
  }
  if (!menu.open && (state.inspect!=null || state.station!=null) && !(state.sweep&&event.key==='Escape') &&
      ['ArrowLeft','ArrowRight','Escape'].includes(event.key)) {
    event.preventDefault();
    act(({ArrowLeft:'previous',ArrowRight:'next',Escape:'return'})[event.key]);
    return;
  }
  if (event.key==='Escape' && !menu.open) {
    event.preventDefault();
    openMenu();
  }
});
document.addEventListener('keyup',e=>{
  if(state.aisle&&!replaying)return field.keyup(e);
  if(state.patrol)steer(state.patrol,e.code,false);
  if(state.hero)steer(state.hero,e.code,false);
  if(e.code==='Space'&&!menu.open&&animation?.drive?.held)releaseTool();
});
window.addEventListener('blur',stopMoving);
el('out').onclick=()=>zoom(state.zoom-.2);
el('in').onclick=()=>zoom(state.zoom+.2);
el('zoom').onclick=resetCamera;
window.addEventListener('resize',()=>{world?.resize();invalidate();});
document.addEventListener('visibilitychange',()=>{
  previous=null;
  if(replaying&&document.hidden)capture.close();
  stopMoving();
  pauseSound(document.hidden||menu.open||forecast.open||replaying);
  invalidate();
});
el('untimed').onchange=motionPreference;
try {
  reduced.checked=localStorage.getItem(motionKey)==='1';
} catch { reduced.checked=false; }
reduced.onchange=()=>{
  motionPreference();
  try { localStorage.setItem(motionKey,reduced.checked?'1':'0'); } catch { /* Session only. */ }
};
motionPreference();
start();

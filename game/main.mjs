import { createWorld } from './world.mjs';
import { createShift, incident, respond, arrive, routes, readings, advancePlant, calibrate, calibration, trace } from './shift.mjs';
import { bays } from './hall.mjs';
import { stations } from './facility.mjs';
import { toolIcon } from './tools.mjs';
import { journey, stride } from './motion.mjs';
import { toggleSound, cue, pauseSound, updateSound } from './audio.mjs';
import { createGrid, advanceGrid, gridAction } from './grid.mjs';
import { switchboard } from './switchboard.mjs';

const el = id => document.getElementById(id);
let canvas = el('hall');
let world;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let state = createShift();
const menu=el('settings');
const gridPanel=switchboard(el,act);
let sound=false;
let best=-1;
let marks=-1;
let setting=false;
function untimed() { return reduced.matches || el('untimed').checked; }
function motionPreference() {
  el('untimed').disabled=reduced.matches;
  state.reduced=reduced.matches;
  if(world)controls();
}
function refreshBest() {
  try {
    const saved=localStorage.getItem('midcreek.energy');
    if (saved!==null && /^\d+$/.test(saved) && +saved<=32) best=Math.max(best,+saved);
    const savedMarks=localStorage.getItem('midcreek.marks.v1');
    if(savedMarks!==null&&/^\d+$/.test(savedMarks)&&+savedMarks<=12)marks=Math.max(marks,+savedMarks);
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

function gaugesFor(job) {
  if(state.grid)return;
  const meters=readings(state,state.inspect??job.bay);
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
function progressMeter() {
  el('meter').lastElementChild.style.left=`${state.progress*100}%`;
  const button=el('actions').firstElementChild;
  if(!state.attempted)button.classList.toggle('window',state.progress>=.46 && state.progress<=.76);
}

function frame(time) {
  if (!world || menu.open || document.hidden) return;
  const dt=previous==null?1/60:Math.max(0,Math.min(.1,(time-previous)/1000));
  previous=time;
  state.reduced=reduced.matches;
  clock+=dt;
  if (state.grid) {
    advanceGrid(state.grid,dt);
    gridPanel(state.grid,clock);
  } else advancePlant(state,dt);
  if (animation) {
    animation.elapsed+=dt*1000;
    const t = state.reduced ? 1 : Math.min(1,animation.elapsed/animation.duration);
    state.progress=t;
    if (animation.path) Object.assign(state,stride(animation.path,t));
    else if(!untimed())progressMeter();
    if (t===1) {
      state.progress=0;
      arrive(state);
      if (state.phase==='clear'||state.phase==='done') state.restoredAt=clock;
      feedback(state.phase);
      if (state.phase==='done' && state.challenge) refreshBest();
      if (state.phase==='done' && state.challenge && state.energy>best) {
        best=state.energy;
        try { localStorage.setItem('midcreek.energy',String(best)); } catch { /* Keep the session record. */ }
      }
      if(state.phase==='done' && state.challenge && state.marks>marks) {
        marks=state.marks;
        try { localStorage.setItem('midcreek.marks.v1',String(marks)); } catch { /* Session only. */ }
      }
      animation=null;
      controls();
      return;
    }
  }
  const job=incident(state);
  const active=animation || moving || state.shock>0 || state.restoredAt!=null && clock-state.restoredAt<2.9;
  if (active || time-lastPaint>=32) {
    const visualStep=lastPaint===-Infinity?dt:Math.min(.1,Math.max(0,time-lastPaint)/1000);
    moving=world.draw(state,clock*1000,visualStep);
    gaugesFor(job);
    lastPaint=time;
  }
  if(sound)updateSound(state,job.action===job.solution?job:{...job,solution:job.action},clock,dt);
  if (!state.reduced||animation||sound||state.shock>0||(state.grid?.spin!=null&&state.grid.phase!=='stable')) scheduled=requestAnimationFrame(frame);
}

function act(choice) {
  if(choice==='grid'||state.grid&&choice==='again') {
    startMode('grid');
    return;
  }
  if(state.grid) {
    if(choice==='return')return startMode('practice');
    const result=gridAction(state.grid,choice);
    if(!result)return;
    if(result==='stable')state.restoredAt=clock;
    if(result==='trip')state.shock=1;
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
      feedback(value===calibration(state).value?'precision':'miss');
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
    state = createShift(state.ponytail,state.challenge);
    zoom(1);
  } else if (choice==='crew') {
    state.ponytail=!state.ponytail;
  } else {
    respond(state,choice);
    const { target }=incident(state);
    feedback(state.hint?'wrong':choice==='dispatch'?choice:state.phase);
    if (state.phase==='walk') {
      const bypass=incident(state).type==='fire';
      const path=journey(state.player,target,state.route==='cart',state.parked,routes(state).foot>2,bypass);
      animation={elapsed:0, path, duration:path.duration};
    } else if (state.phase==='work') {
      animation={elapsed:0, duration:actionDuration[incident(state).action]};
    }
    if (state.phase==='walk'||state.phase==='work') state.scan=false;
  }
  controls();
}

let scheduled;
function invalidate() {
  cancelAnimationFrame(scheduled);
  lastPaint=-Infinity;
  if(!world || document.hidden || menu.open)return;
  scheduled=requestAnimationFrame(frame);
}

function controls() {
  const grid=Boolean(state.grid);
  canvas.parentNode.classList.toggle('island',grid);
  el('scan').hidden=el('inspect').hidden=grid;
  if(grid) {
    el('sector').textContent='ISLAND';
    el('meter').hidden=true;
    gridPanel(state.grid,clock,true);
    invalidate();
    return;
  }
  if(el('gauges').classList.contains('switches')){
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
  el('inspect').disabled=Boolean(animation||setting);
  el('scan').disabled=Boolean(animation||setting||station);
  el('scan').setAttribute('aria-pressed',String(state.scan));
  el('sector').textContent=station?'TOUR':state.scan?'TRACE':'ROW B';
  el('meter').hidden=state.phase!=='work'||untimed();
  const call=state.challenge?`Challenge · ${state.energy} energy · ${state.index+1}/${tasks}`:`Practice · Call 0${state.index+1} / 0${tasks}`;
  el('call').textContent=station?'Facility tour':inspecting?state.scan?'Trace · Rack telemetry':'Rack inspection':setting?'Untimed precision':call;
  el('inspect').setAttribute('aria-pressed',String(inspecting || Boolean(station)));
  const dial=calibration(state);
  const workTools=job.choices.map(label=>[label,label]);
  if(untimed())workTools.push(['setpoint',state.prepared===false?'Setpoint':state.prepared+' '+dial.unit]);
  const diagnosis=state.traced?job.telemetry:state.challenge?job.symptom:job.clue;
  const [title,description,buttons]=setting?[
    `Match ${dial.value} ${dial.unit}`, 'Set the tool before the next repair.',
    [...dial.choices.map(n=>[String(n),n+' '+dial.unit]),['cancel','Back']],
  ]:station?[
    station.name,station.detail,[['previous','Previous'],['next','Next'],['return','Return']],
  ]:inspecting?[
    `B${String(state.inspect+7).padStart(2,'0')} · ${active?job.name:'Online'}`,
    active?state.traced?'Trace: '+job.telemetry:'Active call. Use Trace to sample the fault.':'No active faults on this rack.',
    [['previous','Previous'],['next','Next'],['tour','Tour'],['return','Return']],
  ]:{
    ready:[current,state.scan?'Tap the warm rack to trace the fault.':job.type==='fire'?'Use the remote panel at the exit.':'Tap the alarm to dispatch.',
      [['dispatch',job.type==='fire'?'Go to console':'Go to rack'],['crew',state.ponytail?'Crew: Jo':'Crew: Max']]],
    route:[`${job.rack} · ${path.load}`,path.blocked?'Cart inside the cordon. Take the outer aisle.':state.challenge?`${state.cartCharges} cart charges left. Choose a route.`:job.type==='fire'?'Use the outer aisle to reach the exit.':'Walk directly or take the cart ramp.',
      [['foot','On foot'+cost('foot')],['cart',path.blocked?'Cordon':'Cart ramp'+cost('cart')]]],
    walk:[current,job.type==='fire'?'Heading to the exit panel.':state.route==='cart'?'Taking the cart ramp.':'Taking the service aisle.',[['busy','Walking…']]],
    repair:[current,state.hint||diagnosis,workTools],
    work:untimed()?[job.solution,state.precision?'Setpoint matched.':'Automatic calibration.',[['busy','Working…']]]
      :[job.solution,'Lock in the mint band for precision.',[['lock','Lock']]],
    clear:[`${job.rack} restored`,`${state.locked}/2 locks · ${state.history.at(-1)?.marks.score??0}/2 marks`,[['next','Next job']]],
    lost:['Reserve depleted',`${state.index} of ${tasks} restored. Save the cart for heavy kits.`,[['again','Try again']]],
    done:['Hall stable',`${state.marks}/${tasks*2} marks · ${state.errors===0?'No mistakes':`${state.errors} mistake${state.errors===1?'':'s'}`}`,[['again','Play again'],['grid','Black start']]],
  }[state.phase];
  el('message').classList.toggle('bad',Boolean(state.hint&&!station&&!inspecting));
  el('message').innerHTML=`<strong>${title}</strong><small>${description}</small>`;
  const group=el('actions');
  const focused=group.contains(document.activeElement)?document.activeElement.value:null;
  const controls=buttons.map(([choice,label],index)=>{
    const button=document.createElement('button');
    if ((inspecting || station) ? choice==='return' : !index && !['repair','work','walk'].includes(state.phase)) button.className='primary';
    if (!setting && !inspecting && !station && choice!=='lock' && choice!=='setpoint') button.innerHTML=toolIcon(choice);
    if (choice==='setpoint')button.className='setpoint';
    button.append(label);
    button.value=choice;
    button.disabled=choice==='cart' && (path.blocked||state.challenge && !state.cartCharges);
    button.setAttribute('aria-disabled',String(button.disabled || choice==='busy'));
    button.onclick=()=>act(choice);
    return button;
  });
  group.replaceChildren(...controls);
  if (focused) (controls.find(button=>button.value===focused)??controls[0]).focus({preventScroll:true});
  gaugesFor(job);
  invalidate();
}

el('inspect').onclick=()=>{
  world.home?.();
  state.inspect=state.inspect==null && state.station==null?incident(state).bay:null;
  state.station=null;
  if(state.inspect!=null&&state.scan&&trace(state,state.inspect))feedback('sample');
  controls();
};
el('scan').onclick=()=>{
  if(state.grid)return;
  state.scan=!state.scan;
  if(state.scan && state.inspect!=null)trace(state,state.inspect);
  feedback('scan');
  controls();
};
let dragging;
function bindScene() {
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    dragging={x:e.clientX,y:e.clientY,used:false};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!dragging||!e.isPrimary||!world.orbit)return;
    const dx=e.clientX-dragging.x,dy=e.clientY-dragging.y;
    if(!dragging.used&&Math.hypot(dx,dy)<5)return;
    dragging={x:e.clientX,y:e.clientY,used:true};
    world.orbit(dx,dy);
    invalidate();
  };
  canvas.onpointercancel=()=>{dragging=null};
  canvas.onpointerup=e=>{
    if(!e.isPrimary)return;
    const tap=dragging&&!dragging.used;
    dragging=null;
    if(!tap||state.station!=null||animation||setting)return;
    const bay=world.pickRack(e.offsetX,e.offsetY);
    if(state.inspect!=null||state.scan) {
      if(bay==null)return;
      state.inspect=bay;
      if(trace(state,bay))feedback('sample');
      world.home?.();
      controls();
    } else if(state.phase==='ready' && world.hitsRack(e.offsetX,e.offsetY)) act('dispatch');
  };
  canvas.onwheel=e=>{
    if(e.ctrlKey||!e.deltaY)return;
    e.preventDefault();
    zoom(state.zoom-Math.sign(e.deltaY)*.1);
  };
}
function resetCamera() {
  world.home?.();
  zoom(1);
}
function fallback() {
  const replacement=canvas.cloneNode(false);
  canvas.replaceWith(replacement);
  canvas=replacement;
  el('beacon').hidden=true;
  el('advanced').hidden=true;
  world=createWorld(canvas,el('map'));
  canvas.dataset.renderer='canvas';
  bindScene();
}
async function start() {
  try {
    if(!globalThis.WebGL2RenderingContext || new URLSearchParams(location.search).has('classic'))fallback();
    else {
      const {createStage}=await import('./stage.mjs');
      world=await createStage(canvas,el('map'),el('beacon'));
      canvas.dataset.renderer='webgl2';
      bindScene();
      canvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault();
        fallback();
        invalidate();
      },{once:true});
    }
  } catch (error) {
    console.warn('Using the illustrated hall.',error);
    fallback();
  }
  state.reduced=reduced.matches;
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
  refreshBest();
  pauseSound(true);
  el('record').textContent=best<0?'No challenge cleared yet.':`Best finish: ${best} energy left.`+(marks<0?'':` Best marks: ${marks}/12.`);
  menu.showModal();
}
el('menu').onclick=openMenu;
el('resume').onclick=()=>menu.close();
menu.onclose=()=>{
  previous=null;
  pauseSound(document.hidden);
  invalidate();
};
function startMode(mode) {
  animation=null;
  setting=false;
  state=createShift(state.ponytail,mode==='challenge');
  state.reduced=reduced.matches;
  if(mode==='grid') {
    state.grid=createGrid();
    state.phase='grid';
    state.player=-342;
    state.parked=-312;
    state.lane=36;
    feedback('grid:entry');
  }
  menu.close();
  resetCamera();
  controls();
  el('actions').firstElementChild.focus({preventScroll:true});
}
for (const mode of ['practice','challenge','grid']) el(mode).onclick=()=>startMode(mode);
el('sound').onclick=()=>{
  sound=toggleSound();
  el('sound').setAttribute('aria-pressed',String(sound));
  invalidate();
};
el('sound').hidden=!window.AudioContext&&!window.webkitAudioContext;
document.addEventListener('keydown',event=>{
  if(!world||event.repeat||event.altKey||event.ctrlKey||event.metaKey)return;
  if (!menu.open && setting && event.key==='Escape') {
    event.preventDefault();
    act('cancel');
    return;
  }
  if(!menu.open && state.phase==='work' && event.code==='Space'&&!untimed()){
    event.preventDefault();
    act('lock');
    return;
  }
  if(!menu.open && event.key.toLowerCase()==='t'&&!state.grid){
    el('scan').click();
    return;
  }
  if(!menu.open && /^[1-4]$/.test(event.key)){
    el('actions').children[Number(event.key)-1]?.click();
    return;
  }
  if (!menu.open && (state.inspect!=null || state.station!=null) && ['ArrowLeft','ArrowRight','Escape'].includes(event.key)) {
    event.preventDefault();
    act(({ArrowLeft:'previous',ArrowRight:'next',Escape:'return'})[event.key]);
    return;
  }
  if (event.key==='Escape' && !menu.open) {
    event.preventDefault();
    openMenu();
  }
});
el('out').onclick=()=>zoom(state.zoom-.2);
el('in').onclick=()=>zoom(state.zoom+.2);
el('zoom').onclick=resetCamera;
window.addEventListener('resize',()=>{world?.resize();invalidate();});
document.addEventListener('visibilitychange',()=>{
  previous=null;
  pauseSound(document.hidden||menu.open);
  invalidate();
});
el('untimed').onchange=motionPreference;
reduced.addEventListener('change',motionPreference);
motionPreference();
start();

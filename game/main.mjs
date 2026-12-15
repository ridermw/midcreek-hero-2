import { createWorld } from './world.mjs';
import { createShift, incident, respond, arrive, routes } from './shift.mjs';
import { toggleSound, cue } from './audio.mjs';

const el = id => document.getElementById(id);
const canvas = el('hall');
const world = createWorld(canvas,el('map'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let state = createShift();
const menu=el('settings');
let pausedAt;
let best=-1;
function refreshBest() {
  try {
    const saved=localStorage.getItem('midcreek.energy');
    if (saved!==null && /^\d+$/.test(saved) && +saved<=32) best=Math.max(best,+saved);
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
function frame(time) {
  if (menu.open) return;
  if (animation) {
    const t = reduced.matches ? 1 : Math.max(0,Math.min(1,(time-animation.start)/animation.duration));
    state.player = animation.from + (animation.to-animation.from)*t;
    if (state.phase==='walk' && state.route==='cart') state.lane=64+66*Math.sin(t*Math.PI);
    state.stride = Math.sin(t*Math.PI*animation.steps);
    if (t===1) {
      state.stride=0;
      arrive(state);
      cue(state.phase);
      if (state.phase==='done' && state.challenge) refreshBest();
      if (state.phase==='done' && state.challenge && state.energy>best) {
        best=state.energy;
        try { localStorage.setItem('midcreek.energy',String(best)); } catch { /* Keep the session record. */ }
      }
      animation=null;
      controls();
      return;
    }
  }
  if (animation || time-lastPaint>=33) {
    world.draw(state,reduced.matches?0:time);
    lastPaint=time;
  }
  if (animation || (!reduced.matches && !['done','clear','lost'].includes(state.phase))) scheduled=requestAnimationFrame(frame);
}

function act(choice) {
  if (animation) return;
  if (choice==='again') {
    state = createShift(state.ponytail,state.challenge);
    zoom(1);
  } else if (choice==='crew') {
    state.ponytail=!state.ponytail;
  } else {
    respond(state,choice);
    const { target }=incident(state);
    cue(state.hint?'wrong':choice==='dispatch'?choice:state.phase);
    if (state.phase==='walk') {
      const distance = Math.abs(target-state.player);
      animation={ start:performance.now(), from:state.player, to:target,
        duration:Math.max(450,distance*7)+(state.route==='cart'?480:0), steps:Math.max(2,Math.round(distance/46)*2) };
    } else if (state.phase==='work') {
      animation={ start:performance.now(), from:state.player, to:state.player, duration:700, steps:6 };
    }
  }
  controls();
}

let scheduled;
function invalidate() {
  cancelAnimationFrame(scheduled);
  lastPaint=-Infinity;
  scheduled=requestAnimationFrame(frame);
}

function controls() {
  const job=incident(state);
  const current=`${job.rack} · ${job.name}`;
  const tasks=state.jobs.length;
  const path=routes(state);
  const cost=key=>state.challenge?` · ${path[key]}`:'';
  const [title,description,buttons]={
    ready:[current,`Job ${state.index+1} of ${tasks} · ${job.type==='fire'?'Use remote suppression.':'Tap the alarm to dispatch.'}`,
      [['dispatch',job.type==='fire'?'Go to console':'Go to rack'],['crew',state.ponytail?'Crew: Jo':'Crew: Max']]],
    route:[`${job.rack} · ${path.load}`,state.challenge?`${state.cartCharges} cart charges left. Choose a route.`:'Walk directly or take the cart ramp.',
      [['foot','On foot'+cost('foot')],['cart','Cart ramp'+cost('cart')]]],
    walk:[current,state.route==='cart'?'Taking the cart ramp.':'Taking the service aisle.',[['busy','Walking…']]],
    repair:[current,state.hint||job.clue,job.choices.map(label=>[label,label])],
    work:[current,`${job.solution} in progress.`,[['busy','Working…']]],
    clear:[`${job.rack} restored`,`${state.index+1} of ${tasks} jobs complete.`,[['next','Next job']]],
    lost:['Reserve depleted',`${state.index} of ${tasks} restored. Save the cart for heavy kits.`,[['again','Try again']]],
    done:['Hall stable',`${tasks} repairs · ${state.errors===0?'Perfect shift':`${state.errors} wrong choice${state.errors===1?'':'s'}`}`,[['again','Play again']]],
  }[state.phase];
  const reserve=state.challenge?`<span>CHALLENGE · ${state.energy} energy · ${Math.min(state.index+1,tasks)}/${tasks}</span>`:'';
  el('message').innerHTML=`${reserve}<strong>${title}</strong><small>${description}</small>`;
  const group=el('actions');
  const focused=group.contains(document.activeElement)?document.activeElement.value:null;
  const controls=buttons.map(([choice,label],index)=>{
    const button=document.createElement('button');
    if (!index && state.phase!=='repair') button.className='primary';
    button.textContent=label;
    button.value=choice;
    button.disabled=choice==='cart' && state.challenge && !state.cartCharges;
    button.setAttribute('aria-disabled',String(button.disabled || Boolean(animation)));
    button.onclick=()=>act(choice);
    return button;
  });
  group.replaceChildren(...controls);
  if (focused) (controls.find(button=>button.value===focused)??controls[0]).focus({preventScroll:true});
  el('gauges').innerHTML=gauges.map(([name,color,path],i)=>{
    const value=(['done','clear'].includes(state.phase)?[100,100,90,100]:job.readings)[i];
    return `<div role="img" aria-label="${name} ${value}%" title="${name} ${value}%" style="color:${color}"><svg viewBox="0 0 24 24"><path d="${path}"/></svg><b><i style="width:${value}%"></i></b></div>`;
  }).join('');
  invalidate();
}

canvas.onclick=e=>{ if(state.phase==='ready' && world.hitsRack(e.offsetX,e.offsetY)) act('dispatch'); };
function zoom(value) {
  state.zoom=Math.min(1.6,Math.max(.8,Math.round(value*10)/10));
  el('zoom').textContent=`${Math.round(state.zoom*100)}%`;
  el('zoom').setAttribute('aria-label',`Reset zoom, currently ${el('zoom').textContent}`);
  el('out').disabled=state.zoom<=.8;
  el('in').disabled=state.zoom>=1.6;
  invalidate();
}
function openMenu() {
  if (menu.open) return;
  refreshBest();
  pausedAt=performance.now();
  el('record').textContent=best<0?'No challenge cleared yet.':`Best finish: ${best} energy left.`;
  menu.showModal();
}
el('menu').onclick=openMenu;
el('resume').onclick=()=>menu.close();
menu.onclose=()=>{
  if (animation) animation.start+=performance.now()-pausedAt;
  invalidate();
};
for (const mode of ['practice','challenge']) el(mode).onclick=()=>{
  animation=null;
  state=createShift(state.ponytail,mode==='challenge');
  menu.close();
  zoom(1);
  controls();
  el('actions').firstElementChild.focus({preventScroll:true});
};
el('sound').onclick=()=>el('sound').setAttribute('aria-pressed',String(toggleSound()));
el('sound').hidden=!window.AudioContext;
document.addEventListener('keydown',event=>{
  if (event.key==='Escape' && !menu.open) {
    event.preventDefault();
    openMenu();
  }
});
el('out').onclick=()=>zoom(state.zoom-.2);
el('in').onclick=()=>zoom(state.zoom+.2);
el('zoom').onclick=()=>zoom(1);
window.addEventListener('resize',()=>{world.resize();invalidate();});
reduced.addEventListener('change',invalidate);
controls();

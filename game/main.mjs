import { createWorld } from './world.mjs';

const el = id => document.getElementById(id);
const canvas = el('hall');
const world = createWorld(canvas,el('map'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const state = { phase:'ready', player:-128, bay:0, facing:1, stride:0, zoom:1, ponytail:true };
const gauges = [
  ['Power','#ffcf36','M13 1 3 14h7l-1 9 12-14h-8z'],
  ['Coolant','#43e1d1','M12 1Q3 12 4 16A8 8 0 0 0 20 16Q21 12 12 1Z'],
  ['Thermal margin','#ff955a','M9 4a3 3 0 0 1 6 0v8a6 6 0 1 1-6 0Z'],
  ['Network','#6fcaff','M9 2h6v6H9zM11 8h2v4h7v4h-2v-2H6v2H4v-4h7zM2 16h6v6H2zm14 0h6v6h-6z'],
];

let animation;
let lastPaint = -Infinity;
function frame(time) {
  if (animation) {
    const t = reduced.matches ? 1 : Math.max(0,Math.min(1,(time-animation.start)/animation.duration));
    state.player = animation.from + (animation.to-animation.from)*t;
    state.stride = Math.sin(t*Math.PI*animation.steps);
    if (t===1) {
      state.stride=0;
      state.phase=animation.next;
      animation=null;
      controls();
      return;
    }
  }
  if (animation || time-lastPaint>=33) {
    world.draw(state,reduced.matches?0:time);
    lastPaint=time;
  }
  if (animation || (!reduced.matches && state.phase!=='done')) scheduled=requestAnimationFrame(frame);
}

function act() {
  if (animation) return;
  if (state.phase==='done') {
    state.phase='ready';
    state.player=-128;
  } else {
    const walk=state.phase==='ready';
    state.phase=walk?'walk':'work';
    animation={ start:performance.now(), from:state.player, to:state.bay*48+50,
      duration:walk?1250:850, steps:walk?8:6, next:walk?'repair':'done' };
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
  const [title,description,label]={
    ready:['B07 · Coolant leak','Tap the alarm or send your technician.','Go to rack'],
    walk:['B07 · On the way','Taking the service aisle.','Walking…'],
    repair:['B07 · Split coupling','Fit a new seal to restore flow.','Fit seal'],
    work:['B07 · Repairing','Tightening the coupling.','Sealing…'],
    done:['Cooling restored','B07 is back in service.','Play again'],
  }[state.phase];
  el('message').innerHTML=`<strong>${title}</strong><small>${description}</small>`;
  const action=el('actions').firstElementChild;
  action.textContent=label;
  action.setAttribute('aria-disabled',String(Boolean(animation)));
  el('gauges').innerHTML=gauges.map(([name,color,path],i)=>{
    const value=(state.phase==='done'?[100,100,90,100]:[100,30,60,90])[i];
    return `<div role="img" aria-label="${name} ${value}%" title="${name} ${value}%" style="color:${color}"><svg viewBox="0 0 24 24"><path d="${path}"/></svg><b><i style="width:${value}%"></i></b></div>`;
  }).join('');
  invalidate();
}

const action = document.createElement('button');
action.className='primary';
action.onclick=act;
el('actions').append(action);
canvas.onclick=e=>{ if(state.phase!=='done' && world.hitsRack(e.offsetX,e.offsetY)) act(); };
function zoom(value) {
  state.zoom=Math.min(1.6,Math.max(.8,Math.round(value*10)/10));
  el('zoom').textContent=`${Math.round(state.zoom*100)}%`;
  el('zoom').setAttribute('aria-label',`Reset zoom, currently ${el('zoom').textContent}`);
  el('out').disabled=state.zoom<=.8;
  el('in').disabled=state.zoom>=1.6;
  invalidate();
}
el('out').onclick=()=>zoom(state.zoom-.2);
el('in').onclick=()=>zoom(state.zoom+.2);
el('zoom').onclick=()=>zoom(1);
window.addEventListener('resize',()=>{world.resize();invalidate();});
reduced.addEventListener('change',invalidate);
controls();

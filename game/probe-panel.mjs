import { duration, reading, width } from './thermal.mjs';

const rack=bay=>'B'+String(bay+7).padStart(2,'0');
const signed=n=>(n>0?'+':'')+n.toFixed(1)+'°C';

export function probePanel(el,act) {
  const meter=el('gauges'),group=el('actions'),message=el('message');
  const label=document.createElement('strong');
  const instruction=document.createElement('small');
  const buttons=[['previous','Previous'],['next','Next'],['pulse','Pulse'],['tag','Tag']].map(([id,title])=>{
    const b=document.createElement('button');
    b.value=id;
    b.textContent=title;
    b.onclick=()=>act(id);
    return b;
  });
  const [, ,pulse,tag]=buttons;
  const scope=document.createElement('canvas');
  scope.width=380;
  scope.height=96;
  scope.setAttribute('aria-hidden','true');
  const ctx=scope.getContext('2d');
  const range=document.createElement('output');
  range.setAttribute('aria-live','off');
  let last;
  return (state,force=false)=>{
    const {sweep,inspect,pulse:time}=state;
    const running=time>=0&&time<duration;
    const done=time===duration;
    if(force||!meter.contains(scope)) {
      const focus=group.contains(document.activeElement)?document.activeElement.value:null;
      el('sector').textContent=state.infrared?'INFRARED':'VISIBLE';
      el('call').textContent=`Heat hunt · ${state.index+1}/3 · ${sweep.name} · ${rack(sweep.first)}–${rack(sweep.first+width-1)}`;
      tag.textContent='Tag '+rack(inspect);
      tag.disabled=!done;
      tag.classList.toggle('primary',done);
      pulse.classList.toggle('primary',!done);
      pulse.textContent=running?'Skip':done?'Repeat':'Pulse';
      label.textContent=rack(inspect)+(done?' · '+signed(reading(state).change):running?' · Sampling…':' · Ready to test');
      instruction.textContent=state.hint||(!done&&!running?'Send a pulse. ':'')+sweep.rule;
      message.replaceChildren(label,instruction);
      message.classList.toggle('bad',Boolean(state.hint));
      if(!group.contains(pulse))group.replaceChildren(...buttons);
      if(focus&&!group.contains(document.activeElement))pulse.focus({preventScroll:true});
      meter.className='sensor';
      if(!meter.contains(scope))meter.replaceChildren(range,scope);
    } else if(last===Math.floor(time*20))return;
    last=Math.floor(time*20);
    const {now,idle}=reading(state);
    range.textContent=rack(inspect)+' · '+now.toFixed(1)+'°C';
    ctx.clearRect(0,0,380,96);
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#506a72';
    for(let i=0;i<7;i++)ctx.strokeRect(i*63,0,.3,95);
    ctx.strokeRect(0,57,380,.3);
    ctx.lineWidth=5;
    ctx.strokeStyle='#7df4df';
    ctx.beginPath();
    for(let i=0;i<=Math.max(0,last);i++){
      const value=sweep.temperature(inspect,sweep.row,i/20);
      ctx.lineTo(i*379/(20*duration),57-(value-idle)*2.66);
    }
    ctx.stroke();
  };
}

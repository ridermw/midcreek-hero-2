import { gridControls } from './grid.mjs';

const telemetry=[
  ['Bus', 'V', '#ffcc54', 480],
  ['Speed', 'Hz', '#67ebd9', 60],
  ['Inlet', '°C', '#ff975f', 50],
  ['Cell', '%', '#92d3ff', 100],
];

export function switchboard(el, act) {
  const group=el('actions'), message=el('message');
  let previous='', meterTime=0, previousHint='';
  function show(g,clock,force=false){
    if(!force && clock<meterTime)return;
    meterTime=clock+.1;
    const read=[g.voltage,g.frequency,g.temp,g.charge];
    if(force||!el('gauges').classList.contains('switches')) {
      el('gauges').className='switches';
      el('gauges').innerHTML=telemetry.map(([name,,color])=>
        `<div style="color:${color}"><span>${name}</span><b><i></i></b><output></output></div>`).join('');
    }
    for (const [i,row] of Array.from(el('gauges').children).entries()) {
      const [,unit,,max]=telemetry[i];
      const text=read[i].toFixed(i===1||i===2?1:0)+' '+unit;
      if(row.lastElementChild.textContent!==text) {
        row.lastElementChild.textContent=text;
        row.querySelector('i').style.width=Math.min(100,read[i]/max*100)+'%';
      }
    }
    const status=g.phase==='stable'?'Black start · '+g.banks+'/3 banks':
      'Black start · '+Math.ceil(g.demand)+' kW · '+g.trips+'/3 trips';
    if(el('call').textContent!==status)el('call').textContent=status;
    if(previousHint!==g.hint||force) {
      message.innerHTML=`<strong>${g.stage}</strong><small>${g.hint}</small>`;
      message.classList.toggle('bad',g.phase==='tripped'||g.phase==='locked');
      previousHint=g.hint;
    }
    const buttons=gridControls(g);
    if(g.phase==='stable'||g.phase==='locked')buttons.push(
      {id:'again',label:'Run again',detail:'Cold start'},
      {id:'return',label:'Practice',detail:'Return to hall'});
    const key=buttons.map(b=>b.id).join(' ');
    const rebuild=previous!==key || force;
    if(rebuild) {
      const focused=group.contains(document.activeElement)?document.activeElement.value:null;
      group.replaceChildren(...buttons.map(({id})=>{
        const b=document.createElement('button');
        b.value=id;
        b.append(document.createElement('b'),document.createElement('small'));
        b.onclick=()=>act(id);
        return b;
      }));
      if(focused)(Array.from(group.children).find(b=>b.value===focused)??group.firstElementChild).focus({preventScroll:true});
      previous=key;
    }
    buttons.forEach(({id,label,detail,disabled},i)=>{
      const b=group.children[i];
      if(b.firstChild.textContent!==label)b.firstChild.textContent=label;
      if(b.lastChild.textContent!==detail)b.lastChild.textContent=detail;
      b.classList.toggle('primary',!disabled&&['reset','start','sync','again','release'].includes(id));
      b.classList.toggle('open',g.isolated['ABC'.indexOf(id)]===true);
      b.disabled=Boolean(disabled);
    });
    if(rebuild&&group.contains(document.activeElement)&&document.activeElement.disabled) {
      group.querySelector('button:enabled')?.focus({preventScroll:true});
    }
  }
  return show;
}

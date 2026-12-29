import { gridControls } from './grid.mjs';
import { drillControls } from './drill.mjs';

const telemetry=[
  ['Bus', 'V', '#ffcc54', 480],
  ['Speed', 'Hz', '#67ebd9', 60],
  ['Inlet', '°C', '#ff975f', 50],
  ['Cell', '%', '#92d3ff', 100],
];

export function switchboard(el, act) {
  const group=el('actions'), message=el('message');
  let previous='', meterTime=0, previousMessage='';
  function show(g,clock,force=false){
    if(!force && clock<meterTime)return;
    meterTime=clock+.1;
    const read=[g.voltage,g.frequency,g.temp,g.drill?Math.floor(g.charge):g.charge];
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
    const status=g.drill ? (g.spin===null?'Drill':g.drill.name)+' · '+g.loss+' bank-s · '+g.trips+'/3 trips' :
      g.phase==='stable'?'Black start · '+g.banks+'/3 banks':
        'Black start · '+Math.ceil(g.demand)+' kW · '+g.trips+'/3 trips';
    if(el('call').textContent!==status)el('call').textContent=status;
    const goal=g.drill&&g.phase!=='locked' ?
      `<small>A+ at ${g.drill.par}. Add 1 per point below ${g.drill.reserveTarget}% reserve.</small>` : '';
    const html=`<strong>${g.stage}</strong><small>${g.hint}</small>${goal}`;
    if(previousMessage!==html||force) {
      message.innerHTML=html;
      message.classList.toggle('bad',g.phase==='tripped'||g.phase==='locked');
      previousMessage=html;
    }
    const buttons=g.drill?drillControls(g):gridControls(g);
    if(g.phase==='stable'||g.phase==='locked')buttons.push(
      {id:'again',label:'Run again',detail:g.drill?'Drill':'Cold start'},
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
      const echo=g.spin===null&&id.length===1?'ABC'.indexOf(id):-1;
      if(echo>=0) {
        const n=g.echoes[echo];
        if(b.dataset.echo!==String(n)){
          b.dataset.echo=n;
          const curve=['M3 14H77','M3 14H22l4-9 5 17 5-8H77','M3 14H13l4-9 5 17 5-8H42l4-9 5 17 5-8H77'][n];
          b.lastChild.innerHTML=`<svg aria-hidden="true" viewBox="0 0 80 26"><path d="${curve}"/></svg>`;
        }
      }else if(b.lastChild.textContent!==detail)b.lastChild.textContent=detail;
      if(g.drill||echo>=0){
        const spoken=detail.replace(/^(\d+) \+ (\d+) kW$/, '$1 kilowatts running, $2 kilowatts inrush');
        const name=label+', '+spoken;
        if(b.getAttribute('aria-label')!==name)b.setAttribute('aria-label',name);
      }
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

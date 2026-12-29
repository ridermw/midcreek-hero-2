import { stormControls } from './storm.mjs';

const gauges=[
  ['Wheel','#ffcc54','%',100],['Cell','#67ebd9','%',100],
  ['Inlet','#ff975f','°C',40],['Served','#92d3ff','%',100],
];

export function watchPanel(el,act) {
  const group=el('actions'),meter=el('gauges'),message=el('message');
  let last,stamp,buttons,refresh;
  return (storm,force=false)=>{
    const {time,phase,stage,event,hint,remaining,charge,temp,flywheel,service}=storm;
    const key=phase+stage;
    const changed=last!==storm||key!==buttons||force;
    if(!changed&&time<refresh&&stamp===event)return;
    refresh=time+.1;
    const warning=phase==='lost';
    const result=warning||phase==='won';
    if(force||last!==storm) {
      last=storm;
      meter.className='switches';
      meter.innerHTML=gauges.map(([name,color])=>
        `<div style="color:${color}"><span>${name}</span><b><i></i></b><output></output></div>`).join('');
    }
    const values=[flywheel,charge,temp,service];
    for(let i=0;i<values.length;i++) {
      const row=meter.children[i],value=values[i],unit=gauges[i][2];
      const text=(unit==='%'?Math.floor(value):value.toFixed(1))+' '+unit;
      if(row.lastElementChild.textContent===text)continue;
      row.lastElementChild.textContent=text;
      row.querySelector('i').style.width=Math.min(100,100*value/gauges[i][3])+'%';
    }
    const status='Storm watch · '+stage+'/3'+(remaining?' · '+remaining.toFixed(1)+' s':'');
    if(el('call').textContent!==status)el('call').textContent=status;
    if(changed||stamp!==event) {
      stamp=event;
      message.classList.toggle('bad',warning);
      message.replaceChildren(...['strong','small'].map((tag,index)=>{
        const line=document.createElement(tag);
        line.textContent=index?hint:event;
        return line;
      }));
    }
    if(!changed)return;
    buttons=key;
    const options=stormControls(storm);
    if(result)options.push({id:'storm',label:'New storm',detail:'New forecast'},
      {id:'return',label:'Practice',detail:'Return to hall'});
    const focused=group.contains(document.activeElement)?document.activeElement.value:null;
    group.replaceChildren(...options.map(({id,label,detail,disabled})=>{
      const b=document.createElement('button');
      b.value=id;
      b.disabled=Boolean(disabled);
      if(id==='retry'||id==='start')b.className='primary';
      const name=document.createElement('b'),info=document.createElement('small');
      name.textContent=label;
      info.textContent=detail;
      b.append(name,info);
      b.onclick=()=>act(id);
      return b;
    }));
    if(focused)(Array.from(group.children).find(b=>b.value===focused)??group.firstElementChild).focus({preventScroll:true});
  };
}

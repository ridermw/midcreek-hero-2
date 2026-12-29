import { previewStorm, stormControls } from './storm.mjs';

const gauges=[
  ['Wheel','#ffcc54','%',100],['Cell','#67ebd9','%',100],
  ['Inlet','#ff975f','°C',40],['Served','#92d3ff','%',100],
];

const policies=[['coast','Coast'],['cool','Cool'],['shed','Shed']];

function planningBoard(el) {
  const dialog=el('forecast'),orders=el('orders'),projection=el('projection');
  let storm,previousPhase,draft=[];
  function refresh() {
    const sequence=draft.slice(storm.stage-1);
    const projected=previewStorm(storm,sequence);
    Array.from(orders.children).forEach((row,i)=>{
      const cut=projected[i];
      const detail=row.lastElementChild;
      detail.classList.toggle('failure',cut?.phase==='lost');
      detail.textContent=cut?
        `${cut.temp.toFixed(1)}°C · ${Math.floor(cut.charge)}% cell · ${Math.floor(cut.service)}% served` :
        sequence[i]?'Waiting for earlier orders':'No order yet';
      for(const button of row.querySelectorAll('button'))button.setAttribute('aria-pressed',String(sequence[i]===button.value));
    });
    const last=projected.at(-1);
    projection.className=last?.phase==='lost'?'failure':'';
    if(last?.phase==='lost') {
      const reason=last.temp>=39.999?'Heat trip':last.charge<.001?'Cell empty':'Below 80% service';
      projection.textContent=reason+' · cut '+last.stage;
    } else if(last?.phase==='won') {
      projection.textContent=`Projected finish · ${last.score} points · ${last.grade}`;
    } else projection.textContent='Keep the inlet below 40°C and at least 80% service.';
  }
  el('pencil').onclick=()=>{draft=[];refresh()};
  el('boardBack').onclick=()=>dialog.close();
  function open() {
    el('forecastPar').textContent='A+ at '+storm.par;
    orders.replaceChildren(...storm.forecast.slice(storm.stage-1).map(({seconds,heat},i)=>{
      const index=i+storm.stage-1;
      const row=document.createElement('fieldset');
      const label=document.createElement('legend');
      label.textContent=`Cut ${index+1} · ${seconds} s · ${heat}°C outside`;
      const choices=document.createElement('div');
      choices.className='row';
      for(const [id,name] of policies) {
        const b=document.createElement('button');
        b.value=id;
        b.textContent=name;
        b.onclick=()=>{draft[index]=id;refresh()};
        choices.append(b);
      }
      row.append(label,choices,document.createElement('small'));
      return row;
    }));
    refresh();
    dialog.showModal();
    dialog.scrollTop=0;
  }
  return {
    open,
    prepare(current) {
      if(storm!==current||(current.phase==='brief'&&previousPhase!=='brief'))draft=[];
      previousPhase=current.phase;
      storm=current;
    },
    choice(){return draft[storm.stage-1]},
  };
}

export function watchPanel(el,act) {
  const group=el('actions'),meter=el('gauges'),message=el('message');
  const board=planningBoard(el);
  let last,stamp,buttons,refresh;
  return ({storm,planned},force=false)=>{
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
    const status='Storm watch · '+stage+'/3'+(remaining?' · '+remaining.toFixed(1)+' s':
      (planned?' · Planned':' · Solo')+' · A+ at '+storm.par);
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
    board.prepare(storm);
    const options=stormControls(storm);
    if(phase==='brief'||phase==='decision')options.push({id:'plan',label:'Plan',detail:planned?'Try orders':'Planned run'});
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
      if(id==='plan'){
        b.onclick=()=>{act('plan');board.open()};
        b.setAttribute('aria-haspopup','dialog');
      } else b.onclick=()=>act(id);
      return b;
    }));
    function highlight() {
      for(const choice of group.children) {
        const pencilled=choice.value===board.choice();
        choice.classList.toggle('draft',pencilled);
        if(pencilled)choice.setAttribute('aria-description','Your planned order');
        else choice.removeAttribute('aria-description');
      }
    }
    el('forecast').onclose=highlight;
    highlight();
    if(focused)(Array.from(group.children).find(b=>b.value===focused)??group.firstElementChild).focus({preventScroll:true});
  };
}

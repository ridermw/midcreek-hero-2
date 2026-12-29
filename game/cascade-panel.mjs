import { outlook, serviceLevel } from './cascade.mjs';

const names=['Loop','Fan','Bus'];

export function plantPanel(el,select,shed) {
  const strip=el('plant');
  const buttons=Array.from(strip.querySelectorAll('[data-site]'));
  const power=el('load');
  const meters=strip.querySelectorAll('span');
  const stats=el('plantStats');
  const call=el('call');
  let key;
  buttons.forEach((b,i)=>{b.onclick=()=>select(i)});
  power.onclick=shed;

  return (state,force=false,setting=false)=>{
    const plant=state.plant;
    strip.hidden=!plant||state.phase==='brief';
    stats.hidden=!plant;
    if(strip.hidden)return;
    const {water,temp,charge,load}=plant;
    const {risk,remaining}=outlook(plant);
    const eta=Math.ceil(remaining);
    const active=['walk','repair','work'].includes(state.phase);
    const running=active&&!state.replaying&&!setting&&state.phase!=='work';
    const urgent=active&&eta<=10;
    const values=[Math.ceil(water)+'%',temp.toFixed(1)+'°',Math.ceil(charge)+'%',Math.round(100*load)+'%'];
    const next=[...values,state.index,state.step,state.phase,plant.shed,state.history.length,eta,
      Math.floor(plant.time),running,serviceLevel(plant)].join('/');
    if(!force&&key===next)return;
    key=next;
    const list=plant.sites;
    const warning=[(water<26||urgent&&risk==='Loop dry')&&!list[0].step,
      temp>37||urgent&&risk==='Heat trip',(charge<26||urgent&&risk==='Cell empty')&&!list[2].step,false];
    if(active&&!setting&&!state.replaying) {
      const mode=plant.untimed?'Plant':'Live';
      const status=risk?`${risk} ~${eta}s`:'Holding';
      call.textContent=`${mode} · ${state.history.length}/3 · ${status}`;
      call.classList.toggle('deficit',urgent);
    }
    stats.textContent=`${Math.floor(plant.time)} s · ${serviceLevel(plant)}% served`;
    for(const [i,b] of [...buttons,power].entries()) {
      const site=list[i];
      const selected=site?state.index===i&&!site.done:plant.shed;
      const label=site?names[i]+(site.done?' ✓':site.step?' ½':''):plant.shed?'Restore':'Shed';
      b.classList.toggle('risk',warning[i]);
      b.classList.toggle('restored',!!site?.done);
      b.setAttribute('aria-pressed',String(selected));
      if(b.firstElementChild.textContent!==label)b.firstElementChild.textContent=label;
      b.disabled=!running||!!site?.done;
      const text=(site?'B'+String(state.jobs[i][1]+7).padStart(2,'0')+' · ':'')+values[i];
      if(meters[i].textContent!==text)meters[i].textContent=text;
      const status=site?(site.done?'online':site.step?'one step left':'fault'):'load';
      b.setAttribute('aria-label',label+' '+text+', '+status);
    }
  };
}

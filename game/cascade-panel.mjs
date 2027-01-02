import { assigned, outlook, scorecard, serviceLevel } from './cascade.mjs';
import { cutAt, returnAt, gridDown } from './squall.mjs';

const names=['Water','Heat','Cell'];

function projection(plan) {
  return plan.reserve==null?plan.risk:plan.reserve<1?'<1%':Math.round(plan.reserve)+'%';
}

export function plantPanel(el,select,shed) {
  const strip=el('plant');
  const buttons=Array.from(strip.querySelectorAll('[data-site]'));
  const power=el('load');
  const meters=strip.querySelectorAll('span');
  const stats=el('plantStats');
  const call=el('call');
  const warningText=el('plantWarning');
  let key,announced='';
  buttons.forEach((b,i)=>{b.onclick=()=>select(i)});
  power.onclick=shed;

  return (state,force=false,setting=false)=>{
    const plant=state.plant;
    strip.hidden=!plant||['brief','handoff','paired'].includes(state.phase);
    stats.hidden=!plant;
    if(strip.hidden){
      announced=warningText.textContent='';
      return;
    }
    const {water,temp,charge,load}=plant;
    const cut=gridDown(plant);
    const front=plant.squall?(cut?'Grid in '+Math.ceil(returnAt-plant.time)+'s':
      plant.time<cutAt?'Cut in '+Math.ceil(cutAt-plant.time)+'s':'Mains'):'';
    const plan=outlook(plant);
    const {risk,remaining}=plan;
    const eta=Math.ceil(remaining);
    const active=['walk','repair','work','hold'].includes(state.phase);
    const running=active&&!state.replaying&&!setting;
    const urgent=active&&plant.alert>=2;
    const values=[Math.ceil(water)+'%',temp.toFixed(1)+'°C',Math.ceil(charge)+'%','Load '+Math.round(100*load)+'%'];
    const next=[...values,state.index,state.step,state.phase,plant.shed,state.history.length,risk,eta,front,
      Math.floor(plant.time),running,plant.alert,serviceLevel(plant)].join('/');
    if(!force&&key===next)return;
    key=next;
    const list=plant.sites;
    const warning=['Loop dry','Heat trip','Cell empty'].map(kind=>active&&risk===kind&&plant.alert>0);
    if(!state.replaying){
      const message=active?(cut?'cut':'')+(plant.alert>0?risk+':'+plant.alert:''):'';
      if(message!==announced){
        announced=message;
        warningText.textContent=(active&&cut?'Utility lost. Cell supplying the hall. ':'')+
          (active&&plant.alert>0?`${risk} estimated in ${eta} plant seconds.`:'');
      }
    }
    if(active&&!setting&&!state.replaying) {
      const name=state.ponytail?'Jo':'Max';
      const mode=plant.role==='lead'?name+' recording':plant.role?name:plant.untimed?'Plant':'Live';
      const status=risk?`${risk} ~${eta}s`:plan.reserve!=null?'Cell ~'+projection(plan):'Holding';
      const jobs=plant.role==='lead'?'B07':state.history.length+'/3';
      call.textContent=`${mode} · ${front||jobs} · ${status}`;
      call.classList.toggle('deficit',urgent);
    }
    let details=state.phase==='done'?scorecard(state).scores.map(([name,value,max])=>
      name+' '+value+'/'+max).join('\n'):`${Math.floor(plant.time)} s · ${serviceLevel(plant)}% served`;
    if(active&&plant.squall&&plant.time<returnAt) {
      const alternate=outlook(plant,!plant.shed);
      const choice=plant.shed?'Restore':'Shed';
      details+='\nAt return: '+projection(plan)+'\n'+choice+': '+projection(alternate);
      if(state.phase==='hold'&&state.history.length===3&&!state.replaying) {
        const hint=el('message').lastElementChild;
        const text='At return: '+projection(plan)+'. '+choice+': '+projection(alternate)+'.';
        if(hint.textContent!==text)hint.textContent=text;
      }
    }
    if(stats.textContent!==details)stats.textContent=details;
    for(const [i,b] of [...buttons,power].entries()) {
      const site=list[i];
      const selected=site?state.index===i&&!site.done:plant.shed;
      const remote=site&&assigned(plant.role,i);
      const name=remote&&!i&&!site.done?(state.ponytail?'Max':'Jo'):names[i];
      const label=site?name+(site.done?' ✓':site.step?' ½':'')+(warning[i]&&urgent?' !':''):plant.shed?'Restore':'Shed';
      if(!site)b.classList.toggle('reserve',cut);
      b.classList.toggle('risk',!!warning[i]);
      b.classList.toggle('urgent',!!warning[i]&&urgent);
      b.classList.toggle('restored',!!site?.done);
      b.setAttribute('aria-pressed',String(selected));
      if(b.firstElementChild.textContent!==label)b.firstElementChild.textContent=label;
      b.disabled=!running||!!site&&(state.phase==='work'||state.phase==='hold'||!!site.done||!!remote);
      b.classList.toggle('remote',!!remote&&!site.done);
      const text=(site?'B'+String(state.jobs[i][1]+7).padStart(2,'0')+' ':'')+values[i];
      if(meters[i].textContent!==text)meters[i].textContent=text;
      const status=site?(site.done?'online':remote?i?'next pass':'recorded repair':site.step?'one step left':'fault'):'';
      b.setAttribute('aria-label',label+' '+text+(status?', '+status:''));
    }
  };
}

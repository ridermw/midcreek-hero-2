import { range, receiver, rowZ, separation } from './echo.mjs';

const rack=bay=>'B'+String(bay+7).padStart(2,'0');
const signal=['Water hammer','Bearing rub','Relay chatter'];

function strength(state) {
  const pan=state.soundPan??0;
  const loud=(state.hero.occluded?.24:1)/Math.hypot(1,(state.soundDistance??0)/2.15);
  return [Math.sqrt((1-pan)*.5)*loud,Math.sqrt((1+pan)*.5)*loud];
}

function draws(c,pins,x,z,time) {
  c.fillStyle='#091b26';
  c.fillRect(0,0,400,114);
  c.lineWidth=1.4;
  for(const [i,pin] of pins.entries()) {
    const color=i?'#ffc359':'#65efdb';
    const y=30+i*55;
    c.fillStyle=color;
    c.font='bold 29px ui-monospace, monospace';
    c.textBaseline='middle';
    c.fillText((i?'B ':'A ')+pin.ms.toFixed(2)+' ms',8,y);
    c.fillText(range(pin).toFixed(2)+' m',270,y);
    c.fillStyle='#537580';
    c.fillRect(5,y+24,388,1);
    c.strokeStyle=color;
    c.lineWidth=2;
    c.beginPath();
    for(let n=0;n<=40;n++) {
      const t=n/40;
      const w=t-Math.hypot(x-pin.x,z-pin.z)/25;
      c.lineTo(201+n*1.4,y+17*Math.sin(47*w+time*5)*Math.exp(-12*Math.abs(w)));
    }
    c.stroke();
  }
  if(!pins.length) {
    c.fillStyle='#a0ffef';
    c.font='bold 30px ui-monospace, monospace';
    c.textBaseline='middle';
    c.fillText('SYNC  /  343 m/s',12,32);
  }
  if(pins.length<2){
    c.fillStyle='#8da9b5';
    c.font='bold 26px ui-monospace, monospace';
    c.fillText(pins.length?'B  /  WAITING':'A  /  READY',12,86);
  }
}

export function echoPanel(el,act) {
  const group=el('actions'),panel=el('gauges'),message=el('message');
  const touch=matchMedia('(pointer: coarse)');
  let key,scope,bars,last=-1;
  return (state,time,force=false)=>{
    if(!force&&time>=last&&time-last<.061)return;
    last=time;
    const {pins,field,rejected}=state.echo;
    const n=pins.length;
    const x=state.player/60,z=state.lane/60;
    const {gap,near,bay,facing,ready,fix,target}=receiver(state);
    const distance=fix==null?null:Math.hypot(fix-x,z-rowZ);
    if(force||panel.className!=='acoustics'){
      panel.className='acoustics';
      panel.innerHTML='<canvas width="400" height="114" aria-hidden="true"></canvas>'+
        '<div class="ears" aria-label="Signal strength"><b>L</b><i></i><i></i><b>R</b></div>';
      scope=panel.firstElementChild.getContext('2d');
      bars=panel.querySelectorAll('i');
    }
    draws(scope,pins,x,z,state.reduced?0:time);
    strength(state).forEach((value,i)=>bars[i].style.setProperty('--level',(100*value).toFixed(1)+'%'));
    const meter=pins.map((pin,i)=>(i?'B ':'A ')+pin.ms.toFixed(2)+' ms').join(' · ');
    const readout=n===2?distance.toFixed(1)+' m to return':n===1?
      gap>0?gap.toFixed(1)+' m more':'B ready':'No probes';
    const stamp=[n,readout,near&&bay,ready,rejected,field,state.hero.lamp,state.index].join('/');
    if(!force&&key===stamp)return;
    key=stamp;
    el('call').textContent='Echo shift · '+(state.index+1)+'/3 · '+readout;
    el('sector').textContent='ECHO';
    panel.setAttribute('aria-label',meter||'Receivers ready');
    const wrong=n===2&&near&&rejected===bay;
    const title=n===2&&near?'At '+rack(bay):signal[state.index];
    const hint=z<.72?'Return to the front aisle to listen.':
      !n?touch.matches?'Tap Place A to drop a receiver.':'Place a receiver at your feet with Space.':
      n===1?gap>0?'Move '+separation+' m along the row, then place B.':'Place B to intersect the two returns.':
      wrong?'No match. Follow the crossing waves.':
      near&&facing?'Verify this rack or keep walking.':
      near&&target===bay?touch.matches?'Tap Face to turn to the rack.':'Press R to face the rack.':
      touch.matches?'Tap Face, then walk to the crossing.':'Walk to the crossing on row B. R faces the signal.';
    if(message.firstElementChild?.textContent!==title||message.lastElementChild?.textContent!==hint){
      message.replaceChildren(document.createElement('strong'),document.createElement('small'));
      message.firstElementChild.textContent=title;
      message.lastElementChild.textContent=hint;
    }
    message.classList.toggle('bad',wrong);
    el('scan').setAttribute('aria-pressed',String(field));
    el('crosshair').classList.toggle('found',n===2&&ready);
    if(force||!group.querySelector('[value=listen]')){
      const focus=group.contains(document.activeElement)?document.activeElement.value:null;
      group.replaceChildren(...['listen','face','lamp'].map(code=>{
        const button=document.createElement('button');
        button.value=code;
        button.onclick=()=>act(code);
        return button;
      }));
      if(focus)(Array.from(group.children).find(b=>b.value===focus)??group.firstElementChild).focus({preventScroll:true});
    }
    const [use,face,lamp]=group.children;
    use.textContent=['Place A','Place B','Verify'][n];
    use.setAttribute('aria-disabled',String(!ready));
    use.classList.toggle('primary',ready);
    face.textContent=n===2?'Face':'Turn';
    lamp.textContent='Lamp';
    lamp.setAttribute('aria-pressed',String(state.hero.lamp));
  };
}

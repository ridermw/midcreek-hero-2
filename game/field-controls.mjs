import { panCommand, setCommand } from './hero.mjs';
import { steer } from './patrol.mjs';
import { dolly, toggleVisor, wheelMetres } from './dolly.mjs';
import { distance, placeAt, route, sites } from './aisle-layout.mjs';
import { choices, consult, inReach, lessons, name, position, say, station } from './fieldwork.mjs';
import { face, focus, guide, interrupt, pick, pointAt, radio, report, work } from './long-aisle.mjs';
import { recordKey } from './field-route.mjs';
import { address, description, drawPlan, mapLegend, workList } from './field-map.mjs';

const el=id=>document.getElementById(id);
const keys={KeyM:'map',KeyV:'radio',KeyH:'visor',KeyT:'scan',KeyO:'command',KeyR:'face',KeyL:'lamp',
  KeyG:'walk',KeyY:'take',KeyC:'check',KeyJ:'handback',KeyK:'cart',KeyN:'help',KeyP:'show',
  KeyF:'status',Space:'use',Equal:'closer',Minus:'further',NumpadAdd:'closer',NumpadSubtract:'further'};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const controls=['comms','take','closer','further'];
function text(id,value) {
  const node=el(id);
  if(node.textContent!==value)node.textContent=value;
}
function button(label,attr,value){
  const b=document.createElement('button');
  b.textContent=label;
  b.dataset[attr]=value;
  return b;
}

export function fieldControls({current,scene,active,start,pause,clear,redraw,zoom,listen,mix}) {
  const hall=el('hall'),atlas=el('atlas'),comms=el('radio');
  const coarse=matchMedia('(pointer:coarse)');
  const locked=()=>document.pointerLockElement===hall;
  let denied=false,drag=null,grip=null,pending=false,mapScale=1,mapStamp,nextMap=0,lastActions='';
  let keyAt=null,aimKey=null,moved=false,lastPin,nextGuide=0,waypoint,recorded,shift;
  let releasing=false,radioKey;
  let spoken=0,voices=[];
  const speech=window.speechSynthesis;
  const refreshVoices=()=>{
    voices=speech.getVoices().filter(v=>v.localService&&/^en\b/i.test(v.lang));
    el('speechPref').hidden=!voices.length;
  };
  if(speech&&window.SpeechSynthesisUtterance){
    refreshVoices();
    speech.addEventListener('voiceschanged',refreshVoices);
  }
  function silence() {
    if(el('speak').checked&&speech)speech.cancel();
  }
  function readRadio(s){
    const a=s.aisle;
    if(a.serial===spoken)return;
    spoken=a.serial;
    if(!a.speaker||!voices.length||!el('speak').checked||el('sound').getAttribute('aria-pressed')!=='true')return;
    silence();
    const line=new SpeechSynthesisUtterance(a.message);
    line.voice=voices[Number(s.ponytail)%voices.length];
    line.pitch=s.ponytail?.9:1.06;
    line.volume=el('effects').valueAsNumber;
    speech.speak(line);
  }
  window.addEventListener('blur',silence);
  el('sound').addEventListener('click',silence);
  const field=()=>current().aisle&&active();
  const target=()=>{
    const s=current(),a=s.aisle;
    return atlas.hidden&&a.focus&&a.tickets[a.focus]&&!a.tickets[a.focus].done?a.focus:
      a.selected&&a.tickets[a.selected]&&!a.tickets[a.selected].done?a.selected:
      focus(s,true)??Object.keys(a.tickets).find(k=>!a.tickets[k].done);
  };
  const lockState=()=>{
    if(!current().aisle)return;
    if(!locked())clear();
    if(locked()&&(!field()||!atlas.hidden||!comms.hidden||current().hero.command))unlock();
    pending=false;
    hall.classList.toggle('captured',locked());
  };
  function unlock() {
    drag=grip=null;
    if(locked())document.exitPointerLock();
  }
  function failedLock(){
    pending=false;
    if(current().aisle&&!locked()){
      denied=true;
      say(current(),'Mouse capture unavailable · Drag to look, or use Command.');
    }
  }
  document.addEventListener('pointerlockchange',lockState);
  document.addEventListener('pointerlockerror',failedLock);
  window.addEventListener('blur',unlock);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)unlock()});

  function close() {
    atlas.hidden=comms.hidden=true;
    el('hud').setAttribute('aria-expanded','false');
    el('comms').setAttribute('aria-expanded','false');
    hall.focus({preventScroll:true});
  }
  function mapUpdate(force=false) {
    const s=current(),a=s.aisle;
    if(!force&&a.time<nextMap)return;
    nextMap=a.time+.16;
    const recap=report(s);
    const status=workList(s),stamp=JSON.stringify([status,a.selected,!!recap,!!a.crew.task,s.hero.pushing]);
    if(stamp!==mapStamp) {
      mapStamp=stamp;
      const list=el('dispatchList');
      const prev=document.activeElement?.dataset.dest;
      list.replaceChildren(...status.map(({key,label,status,style})=>{
        const b=button(label,'dest',key);
        const extra=document.createElement('small');
        extra.textContent=status;
        b.append(extra);
        b.className=style;
        b.setAttribute('aria-pressed',String(a.selected===key));
        return b;
      }));
      if(prev)list.querySelector(`[data-dest="${prev}"]`)?.focus({preventScroll:true});
      const ticket=a.tickets[a.selected];
      el('walkHere').disabled=!a.selected||s.hero.pushing&&a.selected==='cart';
      text('walkHere',s.hero.pushing?'Guide cart':'Walk there');
      el('assignHere').disabled=el('checkHere').disabled=!ticket||ticket.done||!!a.crew.task;
      text('assignHere',a.selected==='tray'?'Need a hand':`Send ${name(s.partner)}`);
      text('mapTitle',recap?'Six resolved · Both trails':a.mode==='shortest'?'Shortest Shift · Six calls':'Hall 01 · Floor map');
    }
    text('mapLegend',mapLegend(s));
    text('pin',recap?`${name(s)} ${recap.player.toFixed(1)} m + ${name(s.partner)} ${recap.partner.toFixed(1)} m · ${recap.total.toFixed(1)} m combined / ${recap.par.toFixed(1)} m par · +${recap.bonus} · ${Math.round(recap.seconds)} s (unscored) · ${recap.teamwork} shared / delegated · ${recap.recovered} recovered. ${recap.tip}`:
      description(s,a.selected));
    drawPlan(el('floorPlan'),s,mapScale);
  }
  function openMap() {
    if(!atlas.hidden)return close();
    close();
    unlock();clear();
    const s=current();
    if(!s.aisle.selected)pick(s,target()??'stock');
    atlas.hidden=false;
    el('hud').setAttribute('aria-expanded','true');
    mapUpdate(true);
    el('closeMap').focus({preventScroll:true});
  }
  function openRadio() {
    if(!comms.hidden)return close();
    close();unlock();
    const s=current(),key=target(),t=s.aisle.tickets[key];
    radioKey=key??null;
    text('channel',`${name(s.partner)} · ${address(key)??'Crew channel'}`);
    const options=[['take',`Send ${name(s.partner)}`],['check','Check it'],['cart','Bring the cart'],['with','With me'],
      ['help','Need a hand'],['show','Show me'],['status','Where are you?'],['handback','I’ll take it'],
      ['cancel','Cancel order']];
    if(s.partner.carrying.length)options.push(['exchange','Accept part']);
    if(s.carrying.length)options.push(['give','Give part']);
    if(s.carrying.length&&s.partner.carrying.length)options.push(['swap','Swap parts']);
    if(s.partner.carrying.some(item=>item.startsWith('Failed')))options.push(['return','Take returns']);
    if(t?.part)options.push(['fetch','Bring a spare']);
    if(key==='tray')options.push(['support','I’ll support']);
    if(s.aisle.mode==='practice')options.push(['hint','Hint'],['again','Repeat lesson']);
    el('ordersLive').replaceChildren(...options.map(([id,label])=>button(label,'say',id)));
    comms.hidden=false;
    el('comms').setAttribute('aria-expanded','true');
    el('closeRadio').focus({preventScroll:true});
  }
  function issue(order,key=target()){
    const s=current(),a=s.aisle;
    if(order==='hint'){
      if(!key)return;
      if(++a.help===1)say(s,`${address(key)} · ${sites[key].label}. ${consult(s,key)}`);
      else if(a.help===2){
        s.scan=true;
        say(s,key==='coolant'?'Trace · Above 0.5 mm, the collar moves. Otherwise check the seal.':`Trace · ${consult(s,key)}`);
      }
      else radio(s,'show',key);
    }else if(order==='support')radio(s,'help','tray','support');
    else if(order==='again')start('practice',a.lesson,a.loose);
    else if(!radio(s,order,key)&&!a.crew.task&&a.until<=a.time)say(s,'Select an open call on the map.');
  }
  function command(action) {
    const s=current(),a=s.aisle,h=s.hero;
    if(!field())return;
    if(['use','walk','take','check','help','cart','show'].includes(action))listen();
    switch(action) {
      case 'map':return openMap();
      case 'radio':return openRadio();
      case 'command':
        unlock();
        if(!h.free||h.pushing)return say(s,'Release the grip or park the cart first.');
        interrupt(s);setCommand(s,!h.command);break;
      case 'closer':case 'further':
        if(h.command)zoom(s.zoom+(action==='closer'?.1:-.1));
        else dolly(s,action==='closer'?-.4:.4);
        break;
      case 'visor':
        if(h.command)setCommand(s,false);
        toggleVisor(s);break;
      case 'scan':s.scan=!s.scan;break;
      case 'lamp':h.lamp=!h.lamp;break;
      case 'face':
        if(h.command)Object.assign(h.command,position(s));
        else face(s,a.selected??target());
        break;
      case 'walk':guide(s,a.selected??target());break;
      case 'use':if(!h.command)perform(keyAt,actions()[0]?.[0]);break;
      default:issue(action);
    }
    render(s);
    redraw();
  }
  function actions() {
    const s=current(),a=s.aisle;
    if(s.hero.command)return [['back','Follow']];
    if(a.walk)return [['stop','Stop walking']];
    if(keyAt==='bench'||keyAt==='far'){
      if(!a.patch)return [['listen','Listen']];
      const notes=[['note:0','1'],['note:1','2'],['note:2','3'],['note:3','4']];
      if(a.patch.notes.length)notes.push(['loop',a.patch.playing?'Stop':'Loop'],['mirror','Reverse'],['erase','Clear']);
      return notes;
    }
    if(keyAt){
      const t=a.tickets[keyAt];
      if(t?.owner==='partner'&&keyAt!=='tray')return [['handback','Take over']];
      const items=choices(s,keyAt);
      if(t?.demo&&!t.done&&s.aisle.mode==='practice')return [...items,['repeat','Try that step']];
      if(items.length)return items;
    }
    if(report(s))return [['results','Trails'],['retry','Replay deal'],['explore','Explore']];
    if(a.mode==='practice'&&a.finished!=null)return [['again','Repeat'],['explore','Explore']];
    if(!keyAt&&aimKey&&distance(position(s),sites[aimKey])<4.5)
      return [['approach',`Approach ${address(aimKey)}`]];
    return [];
  }
  function perform(key,id,amount) {
    const s=current(),a=s.aisle;
    if(!id)return;
    listen();
    if(id==='stop')interrupt(s);
    else if(id==='approach'&&aimKey)guide(s,aimKey);
    else if(id==='back')command('command');
    else if(id==='handback'||id==='again')issue(id);
    else if(id==='results')openMap();
    else if(id==='retry'||id==='explore')start(id==='retry'?'shortest':'explore');
    else if(key&&inReach(s,key)){
      if(a.walk)return;
      work(s,key,id,amount);
    }
    if(current()===s)render(s);
    redraw();
  }
  function look(dx,dy,scale){
    const h=current().hero;
    if(h.command||!atlas.hidden||!comms.hidden)return;
    const amount=el('sensitivity').valueAsNumber*scale;
    h.aim=null;
    if(h.destination)h.destination.turn=false;
    if(current().aisle.walk?.cart)current().aisle.walk.freeLook=true;
    h.yaw+=dx*amount;
    h.pitch=clamp(h.pitch+dy*amount*(el('invert').checked?1:-1),-1.25,1.05);
    h.turn=h.tilt=0;
    moved=true;
  }
  function dragGrip(dx,dy) {
    if(!grip||grip.key!==keyAt)return;
    const s=current(),t=s.aisle.tickets[grip.key];
    if(!t||t.done||t.step!==grip.step)return;
    const travel=grip.action==='turn'?dx:dy;
    grip.distance+=travel;
    const delta=Math.max(0,grip.distance-grip.peak);
    if(delta>0){
      grip.peak=grip.distance;
      const resistance=grip.action==='turn'?1+.3*Math.sin(t.progress*Math.PI*4)**2:1;
      perform(grip.key,grip.action,delta/((grip.action==='turn'?300:170)*resistance));
    }
  }
  function beginGrip(id,e) {
    if(!['turn','slide','seatSeal'].includes(id))return false;
    grip={id:e.pointerId,x:e.clientX,y:e.clientY,key:keyAt,action:id,step:current().aisle.tickets[keyAt].step,distance:0,peak:0};
    return true;
  }
  function endGrip(e) {
    if(!grip||grip.id!==e.pointerId)return;
    const g=grip;
    grip=null;
    if(g.peak<2&&g.key===keyAt&&current().aisle.tickets[g.key]?.step===g.step)perform(g.key,g.action);
  }
  function down(e){
    if(!field()||e.button!==0||drag||!atlas.hidden||!comms.hidden)return;
    listen();
    hall.focus({preventScroll:true});
    if(locked()){
      if(keyAt==='cable'){
        const end=scene().patchHit(current().aisle.tickets.cable,hall.clientWidth/2,hall.clientHeight/2);
        if(end)perform('cable',end);
        return;
      }
      const action=actions()[0]?.[0];
      if(!beginGrip(action,e))perform(keyAt,action);
      return;
    }
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,used:false};
    hall.setPointerCapture(e.pointerId);
  }
  function move(e){
    if(!field()||locked()||!drag||e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.used&&Math.hypot(dx,dy)<4)return;
    drag.used=true;
    drag.x=e.clientX;drag.y=e.clientY;
    const h=current().hero;
    if(h.command){
      const a=scene().pickFloor(e.offsetX-dx,e.offsetY-dy),b=scene().pickFloor(e.offsetX,e.offsetY);
      if(a&&b)panCommand(h.command,a[0]-b[0],a[1]-b[1]);
    }else look(dx,dy,e.pointerType==='mouse'?.004:.0063);
  }
  function up(e){
    if(locked())return endGrip(e);
    if(!drag||drag.id!==e.pointerId)return;
    const tap=!drag.used;
    drag=null;
    if(!tap||!field())return;
    const s=current();
    if(s.hero.command){
      const v=scene().pickFloor(e.offsetX,e.offsetY);
      if(v)guide(s,{x:v[0],z:v[1]});
    }else if(e.pointerType==='mouse'&&!denied&&!el('dragOnly').checked&&hall.requestPointerLock){
      if(pending)return;
      pending=true;
      try {hall.requestPointerLock()?.catch(failedLock)}catch{failedLock()}
    }else if(keyAt==='cable'){
      const end=scene().patchHit(s.aisle.tickets.cable,e.offsetX,e.offsetY);
      if(end)perform('cable',end);
    }else if(keyAt&&inReach(s,keyAt))perform(keyAt,actions()[0]?.[0]);
  }
  function wheel(e) {
    if(!field()||e.ctrlKey||e.metaKey||!e.deltaY)return;
    e.preventDefault();
    if(!atlas.hidden)return sizeMap(-Math.sign(e.deltaY));
    if(current().hero.command)zoom(current().zoom-Math.sign(e.deltaY)*.1);
    else dolly(current(),wheelMetres(e));
    redraw();
  }
  function keydown(e){
    if(!field()||e.ctrlKey||e.altKey||e.metaKey)return;
    const s=current(),h=s.hero;
    if(e.key==='Escape'){
      e.preventDefault();
      if(locked()){unlock();releasing=true;return}
      if(!atlas.hidden||!comms.hidden)return close();
      if(h.command)return command('command');
      if(s.active){interrupt(s);return}
      if(!releasing)pause();
      return;
    }
    if(!atlas.hidden){
      if(e.code==='KeyM'){e.preventDefault();return close()}
      if(!['KeyW','KeyA','KeyS','KeyD'].includes(e.code))return;
      close();
    }
    if(!comms.hidden&&e.code==='KeyV'){e.preventDefault();close();return}
    if(e.code==='Space'&&e.target.closest?.('button, input, select')&&e.target.matches(':focus-visible'))return;
    if(e.code.startsWith('Shift')){h.brisk=true;return}
    if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown'].includes(e.code)&&!h.command){
      if(!e.repeat)interrupt(s);
      moved=true;
    }
    if(steer(h,e.code,true)){
      if(!e.repeat)listen();
      e.preventDefault();h.aim=null;
      return;
    }
    if(e.repeat)return;
    if(keys[e.code]){
      e.preventDefault();
      command(keys[e.code]);
    }else if(/^[1-9]$/.test(e.key)&&comms.hidden){
      e.preventDefault();perform(keyAt,actions()[Number(e.key)-1]?.[0]);
    }
  }
  function keyup(e){
    if(e.key==='Escape')releasing=false;
    if(e.code.startsWith('Shift'))current().hero.brisk=false;
    steer(current().hero,e.code,false);
  }
  document.addEventListener('mousemove',e=>{
    if(!field()||!locked())return;
    if(grip)dragGrip(e.movementX,e.movementY);
    else look(e.movementX,e.movementY,.00265);
  });
  const workkeys=el('workkeys');
  // A grip can replace its button on pointerup. Don't click the new button underneath.
  workkeys.addEventListener('touchstart',e=>{
    if(grip)e.preventDefault();
  },{passive:false});
  workkeys.onpointerdown=e=>{
    if(e.button===0&&beginGrip(e.target.dataset.work,e)){e.preventDefault();workkeys.setPointerCapture(e.pointerId)}
  };
  workkeys.onpointermove=e=>{
    if(!grip||grip.id!==e.pointerId)return;
    dragGrip(e.clientX-grip.x,e.clientY-grip.y);
    if(grip){grip.x=e.clientX;grip.y=e.clientY}
  };
  workkeys.onpointerup=endGrip;
  workkeys.onpointercancel=()=>{grip=null};
  workkeys.onclick=e=>{
    const id=e.target.dataset.work;
    if(e.detail&&['turn','slide','seatSeal'].includes(id))return;
    perform(keyAt,id);
  };
  function sizeMap(delta){
    mapScale=clamp(mapScale+delta*.5,1,3);
    mapUpdate(true);
  }
  el('mapMore').onclick=()=>sizeMap(1);
  el('mapLess').onclick=()=>sizeMap(-1);
  el('closeMap').onclick=el('closeRadio').onclick=close;
  el('unpin').onclick=()=>{current().aisle.selected=null;close()};
  el('dispatchList').onclick=e=>{
    const id=e.target.closest('button')?.dataset.dest;
    if(id){pick(current(),id);mapUpdate(true)}
  };
  el('walkHere').onclick=()=>{close();command('walk')};
  el('assignHere').onclick=()=>{close();listen();issue('take',current().aisle.selected)};
  el('checkHere').onclick=()=>{close();listen();issue('check',current().aisle.selected)};
  el('ordersLive').onclick=e=>{
    const order=e.target.dataset.say;
    if(order){close();listen();issue(order,radioKey)}
  };
  el('comms').onclick=openRadio;
  for(const id of ['take','closer','further'])el(id).onclick=()=>command(id);
  el('explore').onclick=()=>start('explore');
  el('shortest').onclick=()=>start('shortest');
  el('learn').onclick=()=>{
    const v=el('lesson').value;
    start('practice',v==='clamp'?'coolant':v,v==='clamp');
  };
  for(const key of lessons)el('lesson').add(new Option(`${address(key)} · ${sites[key].label}`,key));
  el('lesson').add(new Option('B07 · Loose clamp','clamp'));
  for(const id of ['sensitivity','invert','dragOnly','swift','music','effects','speak']){
    const pref=el(id),check=pref.type==='checkbox',key='midcreek.aisle.'+id;
    try {
      const value=localStorage.getItem(key);
      if(value!=null){if(check)pref.checked=value==='1';else pref.value=value}
    } catch { /* Preferences are optional. */ }
    pref.oninput=()=>{
      try {localStorage.setItem(key,check?Number(pref.checked):pref.value)}catch{}
      mix();
      if(id==='dragOnly')denied=false;
    };
  }
  mix();
  function enable(enabled) {
    const s=current();
    hall.parentNode.classList.toggle('in-hall',enabled);
    el('field').hidden=!enabled;
    for(const id of controls)el(id).hidden=!enabled;
    if(!enabled){unlock();silence();return}
    if(shift!==s){
      close();shift=s;mapStamp=lastPin=null;lastActions='';keyAt=null;nextMap=nextGuide=spoken=0;mapScale=1;moved=false;
    }
    hall.parentNode.className='in-hall onboard';
    for(const id of ['plant','retryShift','beacon','grip','probe','floor','inspect','meter'])el(id).hidden=true;
    for(const id of ['command','scan','visor','hud','move'])el(id).hidden=false;
    el('scan').disabled=el('visor').disabled=false;
    el('scan').setAttribute('aria-label','Trace systems');
    el('scan').querySelector('span').textContent='Trace';
    el('hud').setAttribute('aria-label','Floor map');
    el('hud').setAttribute('aria-controls','atlas');
    el('technician').value=name(s);
    text('take',`Send ${name(s.partner)}`);
    render(s);
  }
  function render(s) {
    const a=s.aisle,h=s.hero,here=position(s);
    keyAt=a.focus;
    aimKey=focus(s,true);
    const ticket=a.tickets[keyAt],recap=report(s),pin=a.selected;
    const actionList=actions();
    const title=a.mode==='shortest'?'Shortest Shift':a.mode==='practice'?'Practice':'Explore';
    text('district',`${title} · ${placeAt(here.x,here.z)}`);
    const count=Object.values(a.tickets).filter(t=>t.done).length;
    const load=s.stowed?'Cases on tray':s.carrying.join(' + ')||'Hands free';
    text('manifest',`${name(s)} · ${load}${s.carrying.length||keyAt==='stock'?` ${s.carrying.length}/2`:''}${h.pushing?` · Cart ${a.cart.items.length}/4`:''}${a.mode==='shortest'?` · ${count}/6`:''}`);
    if(recap&&recorded!==s){
      recorded=s;
      try {
        const best=+localStorage.getItem(recordKey);
        if(!(best>0)||recap.total<best)localStorage.setItem(recordKey,String(recap.total));
      }catch{}
    }
    const duplicate=keyAt&&!a.speaker&&a.message===consult(s,keyAt);
    const message=!duplicate&&a.time<a.until?`${a.speaker?a.speaker+': ':''}${a.message}`:'';
    text('caption',message);
    readRadio(s);
    const orient=h.command?'Command · Click the floor':
      keyAt?`${address(keyAt)} · ${ticket?.done?'Resolved':keyAt==='cart'?'Field cart':sites[keyAt].label}`:
      s.scan&&aimKey?`Trace · ${address(aimKey)}`:recap?'Shift complete':
      pin?`${address(pin)} · ${pin==='cart'?'Field cart':sites[pin].label}`:
      a.time<9&&!moved?`${title} as ${name(s)}`:'';
    let info=h.command?'WASD pans · O to return':a.walk?'Moving · WASD takes over':
      keyAt==='cart'?`Cart ${a.cart.items.length}/4 · ${a.cart.items.join(' + ')||'Tools stowed'}`:
      (keyAt==='bench'||keyAt==='far')&&a.patch?`${a.patch.notes.map(i=>i+1).join(' ')||'Listen'}`:
      keyAt?consult(s,keyAt):s.scan&&aimKey?consult(s,aimKey):recap?`${recap.total.toFixed(1)} m combined · +${recap.bonus} routing`:
      pin?'R face · G walk · Y delegate':a.time<9&&!moved?coarse.matches?'Pad to walk · Drag to look · Radio for help':
      locked()?'Mouse captured · Click to interact · Y to delegate':
      denied||el('dragOnly').checked?'Drag to look · WASD to walk':'Click to look · WASD to walk · M map':'';
    if(keyAt==='coolant'&&ticket&&!ticket.done&&!ticket.step)info+=' · Drag right or tap';
    if(keyAt==='tray'&&ticket?.ready)info+=` · ${Math.round(ticket.progress*100)}%`;
    const reading=el('reading');
    if(reading.textContent!==orient+info){
      const b=document.createElement('b');b.textContent=orient;
      reading.replaceChildren(...(orient?[b]:[]),...(info?[info]:[]));
    }
    el('handrail').hidden=!comms.hidden||!atlas.hidden||!(orient||info||actionList.length);
    const stamp=JSON.stringify([keyAt,actionList]);
    if(stamp!==lastActions) {
      lastActions=stamp;
      workkeys.replaceChildren(...actionList.map(([id,label],i)=>{
        const b=button(label,'work',id);
        b.setAttribute('aria-keyshortcuts',String(i+1));
        if(!i&&actionList.length<3)b.className='primary';
        return b;
      }));
    }
    el('crosshair').hidden=!!h.command||!atlas.hidden||!comms.hidden||!locked()&&!s.visor;
    el('crosshair').classList.toggle('found',!!keyAt);
    for(const [id,value] of [['visor',s.visor],['scan',s.scan],['command',h.command]]){
      const node=el(id),pressed=String(!!value);
      if(node.getAttribute('aria-pressed')!==pressed)node.setAttribute('aria-pressed',pressed);
    }
    hall.parentNode.classList.toggle('command',!!h.command);
    el('move').hidden=!!h.command||!atlas.hidden;
    el('take').disabled=!!a.crew.task||!target();
    if(!atlas.hidden)mapUpdate();
    const marker=el('bearing');
    marker.hidden=!pin||pin===keyAt||!!h.command||!atlas.hidden;
    if(!marker.hidden) {
      const at=station(s,pin);
      if(lastPin!==pin||nextGuide<a.time) {
        lastPin=pin;nextGuide=a.time+.4;
        waypoint=route(here,at,h.pushing?.25:0)?.[0]??at;
      }
      const dir=pointAt(here,waypoint)-h.yaw;
      const arrows='↑↗→↘↓↙←↖';
      text('bearing',`${arrows[(Math.round(dir*4/Math.PI)%8+8)%8]} ${address(pin)} · ${distance(here,waypoint).toFixed(1)} m${waypoint===at?'':' to turn'}`);
    }
  }
  return {enable,render,command,down,move,up,wheel,keydown,keyup,unlock,close,
    cancel:()=>{drag=grip=null},
    brisk:()=>el('swift').checked,
    startTouch:()=>{if(field()){moved=true;interrupt(current());listen()}},
    prepareMenu:()=>{
      unlock();close();silence();
      try {
        const best=+localStorage.getItem(recordKey);
        text('shiftRecord',best>0?`Shortest Shift · Best combined distance ${best.toFixed(1)} m`:'');
      }catch{}
    }};
}

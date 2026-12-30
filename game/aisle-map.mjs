import { at, pen } from './ink.mjs';
import { bays } from './hall.mjs';
import { brakeZone, operatorPosition } from './hero.mjs';
import { locate, range, rowZ } from './echo.mjs';

const left=x=>139+x*19;
const top=z=>73+z*19;

export function aisleMap(map,state,job,fixed) {
  const h=state.hero;
  const c=map.getContext('2d');
  const {rect,oval,shape}=pen(c);
  rect(0,0,320,150,'#0c1c26');
  rect(9,11,302,128,'#203543','#38505d',2);
  for(const i of bays) {
    const x=left(i*.8);
    const alarm=!fixed&&i===job.bay;
    rect(x,top(-1.16),14,23,alarm?'#ff6545':'#5baba9','#122731',1.5);
    rect(x+2,top(-1),10,10,'#0a202dd1');
  }
  if(state.plant) {
    c.font='bold 17px monospace';
    c.textAlign='center';
    state.jobs.forEach(([,bay],i)=>{
      const site=state.plant.sites[i];
      const color=site.done?'#7df7c8':site.step?'#ffc359':'#ff8a65';
      const x=left(bay*.8)+7, label=x+(i===2?18:i===0?-5:0);
      const target=i===state.index&&!site.done;
      rect(x-7,top(-1.16),14,23,color,target?'#ffffff':'#122731',target?3:1);
      shape([x,top(-1.16),label,37],null,color,2);
      c.fillStyle=color;
      c.fillText('B'+String(bay+7).padStart(2,'0'),label,33);
    });
    if(state.partner) {
      const [x,z]=operatorPosition(state.partner);
      oval(left(x),top(z),6,6,'#ffbd39','#152432',2);
    }
  }
  const fire=!fixed&&job.type==='fire';
  if(fire)oval(left(job.bay*.8+.4),top(.11),40,40,'#fb643532','#ff714f',2);
  if(state.phase==='listen') {
    const {pins,field}=state.echo;
    for(const [i,pin] of pins.entries()){
      const accent=i?'#ffc359':'#65efdb';
      const x=left(pin.x),z=top(pin.z),radius=19*range(pin);
      if(field)oval(x,z,radius,radius,null,accent,2.8);
      oval(x,z,5,5,accent);
    }
    const fix=locate(pins);
    if(field&&fix!=null)oval(left(fix),top(rowZ),6,6,'#ffffff','#091b26',1.5);
  }
  rect(left(-5.94)-6,top(.42)-5,12,10,fire?'#ffbf35':'#8fabb1');
  if(h.pushing) {
    const zone=brakeZone(job);
    rect(left(zone.left),top(zone.front),19*(zone.right-zone.left),19*(zone.back-zone.front),'#7df7c848','#91e3cd',2);
  }
  at(c,left(h.cartX),top(h.cartZ),()=>{
    c.rotate(-h.cartYaw);
    rect(-5,-6,10,12,'#122431',state.collecting?'#ffca44':'#c1cdd3',2);
    rect(-6,-10,12,2,'#ffd25c');
  });
  at(c,left(state.player/60),top(state.lane/60),()=>{
    c.rotate(h.yaw);
    shape([0,-29,16,-17,0,0,-16,-17],'#9bcaff39',null);
    shape([0,-13,8,8,0,5,-8,8],'#6dbbff','#f0fbff',2);
  });
}

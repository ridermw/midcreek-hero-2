import { at, pen, ink, mint, gold } from './ink.mjs';
import { hall, project, bays } from './hall.mjs';
import { cart, stool, technician, consoleStand } from './crew.mjs';
import { fault, lighting } from './effects.mjs';
import { incident } from './shift.mjs';

function leak(c, time, step) {
  const { oval, line, shape, rect } = pen(c);
  c.save();
  c.transform(1,0.63,0,1,0,0);
  rect(-16,-154,32,140,'#e9233344','#ca2637',1.8);
  for (let i=0;i<14;i++) rect(-14,-151+10*i,2.5,4,'#ff493a');
  c.restore();
  at(c,-20,24,()=>{
    shape([-60,-3,-48,-13,-33,-11,-21,-22,7,-19,18,-11,34,-12,53,2,30,7,19,19,-8,15,-17,23,-36,20,-36,9], '#20c5c3cc','#147282',1.5);
    line([-48,-6,-34,-8,-29,-7,-20,-12],'#a5ffff',3);
    line([8,10,16,12,25,7],'#efffff',2);
    oval(-48,14,6,3,mint,'#147282');
    oval(36,16,4,2,mint,'#147282');
  });
  if (step) return;
  for (let i=0;i<8;i++) {
    const progress=(time/800+i/8)%1;
    const x=-9-(26+13*Math.sin(i*7))*progress;
    const y=-39+72*progress*progress-10*Math.sin(progress*Math.PI);
    oval(x,y,2.6,4,'#66fcff','#007d94');
    if(progress>0.7) oval(x,28,progress*11,progress*4,null,'#dcffff',1.6);
  }
}

function marker(c, working, zoom, height) {
  const { line, shape, oval } = pen(c);
  const color = working ? '#1187cf' : '#ee3225';
  line([0,-70,0,-height],'white',4);
  line([0,-70,0,-height],color,2.5);
  oval(0,-70,4,4,color,'white',1.5);
  at(c,0,-height,()=>{
    shape([-11,-25,11,-25,25,-11,25,11,11,25,-11,25,-25,11,-25,-11],color,ink,2.2);
    if (working) {
      line([-10,11,8,-7],'white',6);
      oval(7,-7,7,7,'white',null);
      line([8,-8,13,-13],color,4);
    } else {
      shape([-4,-15,4,-15,2,5,-2,5],'white',null);
      oval(0,12,3.8,3.8,'white',null);
    }
  },Math.max(.85,.77/zoom));
}

function overview(map, player, target, fixed) {
  const c=map.getContext('2d');
  const { rect, oval }=pen(c);
  rect(0,0,320,150,'#edf2f3');
  for(const i of bays) {
    const x=18+(i+6)*18;
    for (const y of [12,58,105]) {
      rect(x,y,13,31,y===58? '#25b8a4':'#8295a3',ink,1.6);
      for (let j=1;j<5;j++) rect(x+1,y+j*6,11,1,ink);
    }
  }
  if (!fixed) rect(17+(target+6)*18,57,15,33,'#ff3a25',ink,2);
  oval(15+(player/48+6)*18,97,8,8,'#159bee',ink,2);
}

export function createWorld(canvas, map) {
  const c = canvas.getContext('2d',{alpha:false});
  const background = document.createElement('canvas');
  const density = 1.55;
  const extent = 1280;
  background.width = extent*2*density;
  background.height = 1600*density;
  const base = background.getContext('2d',{alpha:false});
  base.setTransform(density,0,0,density,extent*density,800*density);
  hall(base);
  let width, height, ratio, destination, safeTop;

  function resize() {
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    ratio=Math.min(devicePixelRatio,2);
    canvas.width=width*ratio;
    canvas.height=height*ratio;
    safeTop=undefined;
  }
  resize();

  function draw(state, time) {
    safeTop??=Math.max(...['systems','overview','tools'].map(id=>document.getElementById(id).getBoundingClientRect().bottom));
    const { player, facing, stride, phase, ponytail, zoom, step }=state;
    const { type,bay,target }=incident(state);
    const [x,y] = project(player,state.lane);
    const [tx,ty] = project(bay*48+24,0);
    const fixed = phase==='done' || phase==='clear';
    const working=phase==='work';
    const scale = Math.max(width/1650,height/940,Math.min(1.2,height/690,width/480))*zoom;
    const focus = ['ready','walk','route'].includes(phase) ? .48 : .22;
    const cx = x+(tx-x)*focus;
    const cy = y+(ty-y)*focus-85;
    const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
    const left = clamp(width/2-cx*scale,width-extent*scale,extent*scale);
    const top = clamp(height*(width<620?.46:.48)-cy*scale,height-800*scale,800*scale);
    const alarmX=left+tx*scale;
    const alarmY=top+ty*scale;
    const margin=alarmX<190 || alarmX>width-240 ? safeTop : 70;
    const pinX=clamp(alarmX,26,width-26);
    const pinY=clamp(alarmY-213*scale,margin+Math.max(26,24*scale),height-105);
    c.setTransform(ratio*scale,0,0,ratio*scale,left*ratio,top*ratio);
    c.lineCap=c.lineJoin='round';
    c.drawImage(background,-extent,-800,extent*2,1600);
    if (!fixed) {
      lighting(c,type,time);
      at(c,tx,ty,()=> type==='coolant' ? leak(c,time,step) : fault(c,type,time,step));
      if (phase==='route' || phase==='walk') {
        const {line}=pen(c);
        for(const lane of [64,130]) {
          if(state.route && lane!==(state.route==='cart'?130:64)) continue;
          const path=[x,y,...project(player,lane),...project(target,lane),...project(target,64)];
          line(path,ink,6);
          line(path,lane===64?mint:gold,3.5);
        }
      }
      const pinWorldX=(pinX-left)/scale;
      if (pinX!==alarmX) pen(c).line([tx,ty-70,pinWorldX,ty-70],'#ee3225',2);
      at(c,pinWorldX,ty,()=>marker(c,working,scale,(alarmY-pinY)/scale));
    }
    destination={x:alarmX, y:alarmY, scale,pinX,pinY};
    if(type==='fire') at(c,tx-70,ty+23,()=>consoleStand(c,fixed));
    else at(c,tx+46,ty+87,()=>stool(c));
    const cartPos=state.route==='foot' ? project(state.parked,64) : [x,y];
    at(c,cartPos[0]-68,cartPos[1]-12,()=>cart(c));
    at(c,x,y,()=>technician(c,{facing,stride,work:working,ponytail,remote:type==='fire'}));
    overview(map,player,bay,fixed);
  }

  return { draw, resize, hitsRack(x,y) {
    const p=destination;
    return p && (Math.hypot(x-p.pinX,y-p.pinY)<Math.max(26,25*p.scale) ||
      (Math.abs(x-p.x)<Math.max(30,54*p.scale) && y>=p.y-245*p.scale && y<=p.y+48*p.scale));
  } };
}

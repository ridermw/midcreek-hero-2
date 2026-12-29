import { at, pen, ink, mint, gold, steel } from './ink.mjs';
import { hall, project, bays } from './hall.mjs';
import { cart, stool, drawCrew, consoleStand } from './crew.mjs';
import { stations } from './facility.mjs';
import { dock, pose } from './motion.mjs';
import { fault, lighting } from './effects.mjs';
import { incident, readings, routes } from './shift.mjs';
import { shelves, width as bankWidth, lanes } from './thermal.mjs';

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

export function overview(map, player, target, fixed, selected, grid) {
  const c=map.getContext('2d');
  const { rect, oval }=pen(c);
  rect(0,0,320,150,'#0c1c26');
  for(const i of bays) {
    const x=18+(i+6)*18;
    for (const y of [12,58,105]) {
      const bank=i<-1?0:i<5?1:2;
      const active=grid ? ['#efb644','#68dfca','#7fc9f9'][bank] : '#64c6bc';
      const live=!grid||(grid.live?grid.live[bank]:bank<grid.banks);
      rect(x,y,13,31,y===58&&live?active:'#304756','#132731',1.6);
      for (let j=1;j<5;j++) rect(x+1,y+j*6,11,1,'#0c2430');
    }
  }
  if (!fixed) rect(17+(target+6)*18,57,15,33,'#ff6346','#ff9e66',2);
  if (selected!=null) rect(15+(selected+6)*18,54,19,39,null,gold,4);
  oval(Math.max(10,15+(player/48+6)*18),97,8,8,'#6ab5ff','#e1f5ff',2);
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
  let width, height, ratio, destination, panels;

  function resize() {
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    ratio=Math.min(devicePixelRatio,2);
    canvas.width=width*ratio;
    canvas.height=height*ratio;
    panels=undefined;
  }
  resize();

  function drawHall(scale,left,top) {
    c.setTransform(ratio*scale,0,0,ratio*scale,left*ratio,top*ratio);
    c.lineCap=c.lineJoin='round';
    c.drawImage(background,-extent,-800,extent*2,1600);
  }

  function draw(state, ms) {
    const time=state.reduced ? 0 : ms;
    panels??=['systems','overview','tools'].map(id=>document.getElementById(id).getBoundingClientRect());
    const { player, phase, zoom, step }=state;
    const job=incident(state);
    const { type,bay,target }=job;
    const character=pose(state,job);
    const [x,y] = project(player,state.lane);
    const [tx,ty] = project(bay*48+24,0);
    const fixed = phase==='done' || phase==='clear'||Boolean(state.grid||state.storm||state.sweep);
    const working=phase==='work';
    const station=stations[state.station];
    if(station) {
      const [x1,y1,x2,y2]=station.bounds;
      const upper=Math.max(...panels.map(p=>p.bottom));
      const lower=document.getElementById('dispatch').getBoundingClientRect().top;
      const scale=Math.min(width/(x2-x1),Math.max(1,lower-upper)/(y2-y1))*zoom;
      // The fitted view can extend beyond the cached hall on narrow screens.
      c.setTransform(ratio,0,0,ratio,0,0);
      c.fillStyle=ink;
      c.fillRect(0,0,width,height);
      drawHall(scale,(width-(x1+x2)*scale)/2,(upper+lower-(y1+y2)*scale)/2);
      at(c,...project(-430,-78),()=>cart(c));
      at(c,...project(-361,239),()=>stool(c));
      overview(map,player,bay,fixed,null);
      return;
    }
    const closeUp=phase==='repair' || working;
    const scale = Math.max(width/1650,height/940,Math.min(1.12,height/735,width/480))*zoom*
      (closeUp && state.inspect==null && height>540?1.28:1);
    const focus = ['ready','walk','route'].includes(phase) ? .48 : .22;
    const inspecting=state.inspect!=null;
    const [sx,sy]=project((state.inspect??bay)*48+24,0);
    const cx = inspecting?sx:x+(tx-x)*focus;
    const cy = inspecting?sy-80:y+(ty-y)*focus-85;
    const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
    const left = clamp(width/2-cx*scale,width-extent*scale,extent*scale);
    const top = clamp(height*(width<620?.46:.48)-cy*scale,height-800*scale,800*scale);
    const alarmX=left+tx*scale;
    const alarmY=top+ty*scale;
    const padding=Math.max(26,24*scale);
    const pinX=clamp(alarmX,padding,width-padding);
    const margin=Math.max(0,...panels.filter(p=>p.left<pinX+padding && p.right>pinX-padding).map(p=>p.bottom));
    const pinY=clamp(alarmY-213*scale,margin+padding,height-105);
    drawHall(scale,left,top);
    if (state.grid||state.storm) {
      const g=state.grid||state.storm;
      const sky=state.storm&&!state.reduced?state.storm.flash:0;
      pen(c).rect(-extent,-800,extent*2,1600,`rgba(5,22,38,${.66*(1-g.power)+.1*(g.rain??0)})`);
      if(sky)pen(c).rect(-extent,-800,extent*2,1600,`rgba(186,222,253,${.19*sky})`);
      for(let i=0;i<3;i++){
        const off=state.storm?!g.live[i]:g.isolated[i];
        const hue=off?'#486073':['#efb644','#68dfca','#7fc9f9'][i];
        pen(c).line([...project(-345,85+i*26),...project(370,85+i*26)],hue,5);
      }
    }
    if (!fixed) {
      lighting(c,type,time);
      at(c,tx,ty,()=> type==='coolant' ? leak(c,time,step) : fault(c,type,time,step));
      if (closeUp && type!=='fire') {
        const {rect,oval,line}=pen(c);
        at(c,tx,ty,()=>{
          if(type==='coolant') {
            line([-6,-20,-6,7,-17,16],ink,9);
            line([-6,-20,-6,7,-17,16],steel,5);
            rect(-11,-14,10,12,gold,ink);
            rect(-12,-9,12,4,mint,ink);
            oval(-5,6,6,6,step?mint:'#de4329');
          } else if(type==='thermal') {
            oval(-4,-74,16,16,ink,steel,2);
            for(let i=0;i<9;i++) line([-16,-86+i*3,8,-86+i*3],'#91a1aa',1.4);
          } else {
            rect(-14,-54,23,27,ink,'#939eac');
            rect(-8,-50,10,10,step?mint:gold);
            rect(-10,-34,15,3,mint);
          }
        });
      }
      if (!inspecting && (phase==='route' || phase==='walk')) {
        const {line}=pen(c);
        const bypass=type==='fire';
        for(const isCart of [false,true]) {
          if(state.route && isCart!==(state.route==='cart'))continue;
          if(isCart && (routes(state).blocked||state.challenge&&!state.cartCharges&&phase==='route'))continue;
          const lane=bypass?159:isCart?130:64;
          const collect=isCart && (phase==='route'||state.collecting);
          const pickup=collect?state.parked??player:player;
          const path=[x,y,...(collect&&bypass?[...project(player,lane),...project(pickup,lane)]:[]),
            ...(collect?project(pickup,64):[]),...project(pickup,lane),...project(target,lane),...project(target,64)];
          line(path,ink,6);
          line(path,isCart?gold:mint,3.5);
        }
      }
      if (!inspecting) {
        const pinWorldX=(pinX-left)/scale;
        if (pinX!==alarmX) pen(c).line([tx,ty-70,pinWorldX,ty-70],'#ee3225',2);
        at(c,pinWorldX,ty,()=>marker(c,working || phase==='repair',scale,(alarmY-pinY)/scale));
      }
    }
    destination={x:alarmX, y:alarmY, scale,pinX,pinY,left,top};
    if(state.sweep) {
      const {sweep,inspect,pulse}=state;
      if(state.infrared) {
        pen(c).rect(-extent,-800,extent*2,1600,'#100b31a3');
        for(let i=0;i<bankWidth;i++){
          const col=sweep.first+i;
          c.save();
          c.transform(1,.63,0,1,...project(col*48,0));
          for(let row=0;row<shelves;row++)for(let lane=0;lane<lanes;lane++){
            const t=sweep.temperature(col,row,pulse,lane);
            const heat=Math.max(0,Math.min(1,(t-14)/36));
            c.fillStyle=`hsla(${(240+heat*178)%360},89%,${25+54*heat}%,.89)`;
            c.fillRect(4+40*lane/lanes,-17-row*6.8,40/lanes+.35,6.1);
          }
          c.restore();
        }
      }
      const [cx,cy]=project(inspect*48+24,0);
      const x=left+cx*scale, y=top+(cy-14-sweep.row*6.8)*scale;
      document.getElementById('probe').style.transform=`translate(${x}px,${y}px) translate(-50%,-50%)`;
      overview(map,player,bay,true,inspect);
      return;
    }
    if(type==='fire') at(c,...project(target,32),()=>consoleStand(c,fixed));
    else at(c,tx+46,ty+87,()=>stool(c));
    if (!character.push) {
      const [cx,cy]=project(state.parked??player,64);
      at(c,cx+dock[0],cy+dock[1],()=>cart(c,0,true));
    }
    at(c,x,y,()=>drawCrew(c,character));
    if (inspecting || ((phase==='repair' || working) && width>=800 && height>540)) {
      const {rect,line}=pen(c);
      if (inspecting) at(c,sx,sy,()=>{
        const edge=[-24,-180,24,-150,24,15,-24,-15,-24,-180];
        line(edge,ink,5);
        line(edge,gold,3);
      });
      c.setTransform(ratio,0,0,ratio,0,0);
      const px=left+sx*scale, py=top+(sy-89)*scale;
      const bx=inspecting?Math.min(width-98,px+Math.max(41,54*scale)):Math.max(12,px-90-155*scale);
      const end=inspecting?bx:bx+90;
      line([px,py,end,py],ink,3);
      line([px,py,end,py],'white',1);
      rect(bx,py-38,90,76,ink,'#95abbc',2);
      readings(state,state.inspect??bay).forEach((n,i)=>{
        for(let j=0;j<10;j++) rect(bx+10+j*7,py-28+i*15,5,10,j<n/10?[gold,mint,'#ff955a','#6fcaff'][i]:'#405468');
      });
    }
    overview(map,player,bay,fixed,state.inspect,state.grid||state.storm);
  }

  return { draw, resize, pickRack(x,y) {
    if (!destination) return;
    const {left,top,scale}=destination;
    const u=(x-left)/scale;
    const rack=Math.floor(u/48);
    const h=u*.63-(y-top)/scale;
    if (bays.includes(rack) && h>=0 && h<=166) return rack;
  }, hitsRack(x,y) {
    const p=destination;
    return p && (Math.hypot(x-p.pinX,y-p.pinY)<Math.max(26,25*p.scale) ||
      (Math.abs(x-p.x)<Math.max(30,54*p.scale) && y>=p.y-245*p.scale && y<=p.y+48*p.scale));
  } };
}

import { at, pen, ink, gold } from './ink.mjs';
import { project } from './hall.mjs';

function glow(c,x,y,r,color) {
  const light=c.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,color);
  light.addColorStop(1,'transparent');
  c.save();
  c.globalCompositeOperation='screen';
  c.fillStyle=light;
  c.fillRect(x-r,y-r,2*r,2*r);
  c.restore();
}

export function lighting(c,type,time) {
  const { rect, line }=pen(c);
  if(type==='power') {
    rect(-1400,-900,2800,1800,'#041426a8');
    for(let i=-10;i<12;i++) {
      const [x,y]=project(i*48,10);
      line([x,y,x+7,y+4],'#44f8fd',3);
      glow(c,x,y,23,'#00adfb');
    }
  } else if(type==='fire') {
    rect(-1400,-900,2800,1800,'#1c132790');
    for (let i=-2;i<=2;i++) {
      const [x,y]=project(i*250,170);
      glow(c,x,y,260+28*Math.sin(time/310),'#ff250ebf');
    }
  }
}

function flames(c,time) {
  const { shape, oval }=pen(c);
  for(let i=0;i<14;i++) {
    const t=(time/2300+i/14)%1;
    const x=8+Math.sin(t*9)*14+t*28;
    const y=-96-t*174;
    const r=9+t*27;
    c.save();
    c.globalAlpha=1-t;
    oval(x,y,r,r*1.3,i%2?'#354353':'#4c5262','#252a3a');
    c.restore();
  }
  glow(c,-12,-48,166,'#ff5e09');
  for(let i=0;i<7;i++) {
    const x=-38+i*10;
    const height=39+Math.sin(i*0.5)*49+14*Math.sin(time/157+i);
    at(c,x,-6+Math.sin(i)*10,()=>{
      const tip=Math.cos(time/216+i)*12;
      shape([-10,0,-15,-24,-8,-20,tip,-height,6,-height*.56,12,-height*.67,12,-10,5,2], '#ff6821','#c52a11',1.4);
      shape([-7,-2,-3,-height*.63,2,-22,7,-31,6,-4,1,1],'#ffda33',null);
      shape([-4,-2,0,-20,4,-2],'#fffeed',null);
    });
    const t=(time/910+i*.31)%1;
    oval(x+20*t,-100-t*83,1.7,3,gold,null);
  }
}

export function fault(c,type,time,step) {
  const { rect, shape, line, oval }=pen(c);
  c.save();
  c.transform(1,.63,0,1,0,0);
  const dark=type==='power';
  rect(-17,-155,34,141,dark?'#102137e8':'#f8612377',dark?'#7bafc3':'#df2b17',1.6);
  for(let i=0;i<14;i++) {
    const y=-151+10*i;
    rect(-14,y,28,4,dark?'#1d3446':i%2?'#ff6a13':'#f82d13');
    rect(-14,y,3,3,dark?(step?'#76fff1':'#b4c2c2'):gold);
  }
  c.restore();
  if(type==='fire') flames(c,time);
  if(type==='thermal') {
    glow(c,-9,-83,145,'#ff6d17');
    for(let i=0;i<4;i++) {
      const x=-28+i*14;
      const d=6*Math.sin(i+time/294);
      const y=-138-11*Math.sin(i+time/330);
      const points=[x,y,x-d,y-19,x+d,y-37,x-d,y-55];
      line(points,'#a8431c',6);
      line(points,'#ffb53d',3);
    }
  }
  if(type==='power') {
    glow(c,-5,-72,83,'#ffbd2c88');
    shape([-1,-101,-21,-67,-7,-67,-13,-44,10,-78,-3,-78],gold,ink,2);
    for(let i=0;i<6;i++) {
      const a=i*2.4;
      const t=(time/570+i*.25)%1;
      const x=-3+Math.cos(a)*t*48;
      const y=-70+Math.sin(a)*t*48;
      oval(x,y,1.5,1.5,'white',gold);
    }
  }
}

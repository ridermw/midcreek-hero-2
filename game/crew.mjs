import { at, pen, ink, steel, gold, mint } from './ink.mjs';
import { technician } from './technician.mjs';

export function cart(c, rotation=0, fieldKit=false) {
  const { line, oval, shape, rect } = pen(c);
  const rail=fieldKit?'#607080':'#ef4029';
  const shade=fieldKit?'#354352':'#a72d2b';
  const shine=fieldKit?'#acb9c4':'#ff9871';
  oval(8,0,43,14,'#213c5555',null);
  for (const [x,y] of [[-30,-7],[-3,9],[30,-9]]) {
    rect(x-2,y-11,5,9,steel,ink);
    oval(x,y-2,4.7,5.3,'#324251');
    oval(x,y-2,3,3,'#a3b3bf');
    line([x,y-2,x+3*Math.cos(rotation),y-2+3*Math.sin(rotation)],ink,1.3);
  }
  for (const x of [-33,-3,33]) {
    const y=x===-3?16:-3;
    line([x,-73+y,x,-18+y],ink,6);
    line([x,-73+y,x,-18+y],rail,3.8);
    line([x-1,-70+y,x-1,-18+y],shine,.9);
  }
  for (const y of [-20,-45,-70]) at(c,0,y,()=>{
    shape([-35,-2,0,-21,35,-3,-3,17],shade);
    shape([-30,-2,0,-18,29,-3,-3,14],'#243441');
    if (y===-70) {
      for(let i=-1;i<=1;i++) {
        line([i*8-7,i*4+4,i*8+8,i*4-5],'#cfdce2',2.4);
        line([i*8-7,i*4+4,i*8-2,i*4+1],i===1?mint:gold,4);
      }
      shape([-9,-12,3,-18,11,-14,0,-8],mint);
    } else {
      shape([-16,-2,-16,-13,9,-8,9,5,-3,11],'#547082');
      line([-13,-9,5,-4],mint,2);
    }
    if (fieldKit && y===-70) {
      for(let j=0;j<3;j++) {
        const offset=8+j*7;
        shape([-34,offset-2,-3,offset+17,-3,offset+24,-34,offset+5],rail);
        line([-29,offset+3,-9,offset+15],shine,1.5);
      }
      line([-19,-3,-4,-11],'#fa5b2b',3);
    }
    shape([-35,-2,-3,17,-3,24,-35,5],rail);
    shape([-3,17,35,-3,35,4,-3,24],shade);
    line([-33,0,-4,18],shine,1.2);
    for(const x of [-32,-5,31]) oval(x,x===-5?18:2,.85,.85,'#ffdfba',ink,.5);
  });
  for(let i=0;i<3;i++) oval(15,-32,8+i*1.5,11+i*1.5,null,i===1?mint:ink,1.6);
}

export function drawCrew(c,p) {
  if (p.push) {
    const [dx,dy]=p.offset;
    at(c,dx,dy,()=>cart(c,p.distance/5,true));
    c.save();
    c.scale(p.facing,1);
    const [far,near]=p.hands;
    const bar=[Math.abs(dx)-33,dy-70,...near,...far,Math.abs(dx)-2,dy-86];
    const {line}=pen(c);
    line(bar,ink,5);
    line(bar,'#758896',2);
    line([...near,...far],ink,4);
    c.restore();
  }
  technician(c,p);
}

export function stool(c) {
  const { line, oval, shape } = pen(c);
  oval(9,0,31,10,'#213c5555',null);
  for(const [x,y] of [[-15,-9],[14,-8],[-16,7],[15,9]]) {
    line([x*.72,y-46,x*1.4,y],ink,6);
    line([x*.72,y-46,x*1.4,y-4],gold,3.5);
  }
  for(let i=0;i<3;i++) {
    const y=i*13-33;
    line([-15-i,y,16+i,y+2],ink,6);
    line([-15-i,y,16+i,y+2],'#b3bdc0',3);
  }
  shape([-19,-47,1,-58,20,-47,0,-35],gold);
  shape([-19,-47,0,-35,20,-47,20,-41,0,-30,-19,-41],'#ee951a');
}

export function consoleStand(c,fixed) {
  const {rect,oval,line,shape}=pen(c);
  oval(0,0,20,8,'#15263155',null);
  rect(-5,-78,10,78,steel,ink);
  rect(-21,-104,42,36,steel,ink,2);
  rect(-18,-101,36,30,ink);
  for(let i=0;i<4;i++) rect(-15,-98+i*6,i*4+12,3,fixed?mint:'#ff6543');
  shape([-21,-68,21,-68,13,-58,-28,-58],'#a6bcce');
  line([-19,-63,7,-63],ink,3);
  oval(10,-64,3,2,gold);
}

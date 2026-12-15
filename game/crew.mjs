import { at, pen, ink, steel, gold, mint } from './ink.mjs';

export function cart(c) {
  const { line, oval, shape, rect } = pen(c);
  oval(14,0,42,13,'#213c5555',null);
  for (const [x,y] of [[-28,-4],[0,9],[27,-8]]) {
    rect(x-2,y-10,5,9,steel,ink);
    oval(x,y-2,4,5,'#324251');
    oval(x,y-2,2,2,'#a3b3bf');
  }
  for (const x of [-30,0,30]) {
    const y=x?0:15;
    line([x,-73+y,x,-13+y],ink,5);
    line([x,-73+y,x,-13+y],'#fd4932',2.5);
  }
  for (const y of [-14,-38,-63]) at(c,0,y,()=>{
    shape([-32,0,0,-19,32,-1,0,18],'#c63226');
    shape([-27,0,0,-15,26,-1,0,14],'#243441');
    if (y===-63) {
      for (let i=-1;i<=1;i++) {
        line([i*7-6,i*4+5,i*7+7,i*4-4],'#cfdce2',2);
        line([i*7-6,i*4+5,i*7-2,i*4+2],i===1?mint:gold,4);
      }
    }
    shape([-32,0,0,18,0,24,-32,6],'#ef4029');
    shape([0,18,32,-1,32,5,0,24],'#a72d2b');
    line([-30,2,-1,19],'#ff9871');
  });
  line([-31,-63,-31,-76,-3,-93,-3,-82],ink,4);
  line([-31,-63,-31,-76,-3,-93,-3,-82],'#fe5138',2);
}

export function stool(c) {
  const { line, oval, shape } = pen(c);
  oval(9,0,31,10,'#213c5555',null);
  for(const [x,y] of [[-15,-9],[14,-8],[-16,7],[15,9]]) {
    line([x*0.72,y-46,x*1.4,y],ink,6);
    line([x*0.72,y-46,x*1.4,y-4],gold,3.5);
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

export function technician(c, { facing, stride, work, ponytail, remote }) {
  const { line, oval, shape, rect, fade } = pen(c);
  const skin = ponytail ? '#cf8956' : '#efb875';
  const navy = '#234569';
  const boot = '#493934';
  const vest = '#d3e737';
  function limb(points, color, size) {
    line(points,ink,size+2.4);
    line(points,color,size);
  }
  oval(12,0,33,10,'#18394c44',null);
  oval(2,0,21,5,'#18394c55',null);
  c.save();
  c.scale(facing,1);
  for (const side of [1,-1]) {
    const step=work?0:stride;
    const x = side*(9+step*18);
    const y = side*-3 - Math.max(0,side*step*6);
    const knee = side*6 + 3 + step*side*8;
    limb([side*6,-55,knee,-29,x,y-7],side===1 ? navy : '#38618a',12);
    line([side*6-4,-48,knee-4,-30,x-4,y-8],'#6084a4',1.5);
    shape([x-7,y-9,x+5,y-9,x+12,y-4,x+12,y,x-7,y],boot);
    line([x-7,y,x+11,y],ink,2);
    line([x,y-6,x+7,y-4],'#9d7551',1.5);
  }
  c.translate(0,Math.abs(stride)*-3);
  if (work) c.transform(1,0,-0.14,1,-7,0);
  const reach = work ? 28 : 17-stride*9;
  limb([12,-86,19,-71,reach,work ? -86 : -59],skin,7);
  shape([-18,-93,-6,-99,7,-99,18,-90,14,-57,-14,-55],navy);
  shape([-17,-95,-7,-99,2,-78,9,-98,15,-94,14,-56,-16,-56],vest);
  shape([-16,-94,-10,-87,-9,-57,-16,-58],'#94b539',null);
  for(const x of [-10,9]) line([x,-94,x*0.72,-71],'#f8f9dd',4);
  line([-14,-69,0,-67,14,-69],'#f7f6e1',5);
  line([1,-79,2,-57],'#f7731c',2);
  line([-15,-59,0,-57,14,-59],'#ff8823',2);
  rect(-16,-57,32,5,boot,ink);
  rect(-15,-55,12,14,'#734522',ink);
  rect(-13,-53,8,4,'#ab7241',ink);
  rect(1,-56,6,4,'#b1c6cf',ink);
  for (let i=0;i<3;i++) rect(10+i*3,-57,2,11,i===1?gold:'#cd572b',ink,0.6);
  if(ponytail) shape([-9,-111,-19,-107,-20,-91,-27,-83,-20,-84,-21,-78,-12,-86,-6,-104],'#342a2b');
  shape([-11,-110,12,-112,13,-102,16,-99,13,-97,11,-91,4,-90,-6,-95,-10,-100],skin);
  shape([-14,-109,5,-106,-3,-101,-5,-94,-12,-99],'#342822');
  oval(-3,-102,3,4,skin);
  oval(9,-102,1.2,1.8,ink,null);
  line([7,-105,11,-106],ink,1.3);
  line([9,-94,12,-95],'#7c4029',1);
  oval(0,-113,15,14,fade(0,-124,['#1e4d80','#0e396e','#1e78ca']),ink,1.7);
  shape([-15,-111,2,-110,16,-112,21,-108,15,-105,-15,-107],'#125095');
  line([-11,-116,-6,-122,2,-124,7,-122],'#72bff7',2);
  line([-6,-125,-2,-120,0,-111],'#175592',2);
  oval(-10,-108,5,6,'#39414d');
  oval(-10,-108,3,4,steel);
  const hand = work ? [35,-76+stride*5] : [-16+stride*16,-52];
  const elbow = work ? [1,-66] : [-20,-67];
  limb([-15,-88,...elbow,...hand],skin,8);
  limb([-15,-88,work ? -6 : -19, -75],'#34577b',12);
  line([-18,-89,work ? -10:-22,-76],'#5880a4',1.5);
  oval(...hand,4.8,5.5,skin);
  if (work && remote) {
    rect(hand[0]-7,hand[1]-15,16,17,steel,ink);
    rect(hand[0]-5,hand[1]-13,12,12,mint);
  } else if (work) {
    limb([hand[0],hand[1],hand[0]+9,hand[1]-14],'#c6dce2',3);
    oval(hand[0]+10,hand[1]-16,4,4,'#9baebb');
  }
  c.restore();
}

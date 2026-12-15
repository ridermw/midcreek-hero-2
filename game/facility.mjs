import {at, pen, ink, steel, mint, gold} from './ink.mjs';

export const stations = [
  {name:'Crew entrance', u:-435, v:-125, detail:'PPE lockers, badge reader and dispatch cart.'},
  {name:'Cooling plant', u:-417, v:205, detail:'Buffer tank, filters and return manifold.'},
  {name:'Perimeter', u:65, v:-324, detail:'Switchboards, wash station and suppression bank.'},
];

const white='#f2f5f6', dark='#2c3b49', red='#cd3627';

function pipe(c,points,w=12) {
  const {line}=pen(c);
  line(points,ink,w+3);
  line(points,dark,w);
  line(points.map((v,i)=>i%2?v-w*.22:v-w*.15),'#607080',w*.15);
}

function valve(c,x,y) {
  const {oval,line}=pen(c);
  at(c,x,y,()=>{
    oval(0,0,11,11,ink,gold,2.4);
    for(let i=0;i<3;i++) {
      c.rotate(Math.PI/3);
      line([-10,0,10,0],gold,1.6);
    }
    oval(0,0,2,2,steel);
  });
}

function wall(c,from,to) {
  const {rect,line}=pen(c);
  rect(from,-620,to-from,620,'#cad5dc',ink,1.5);
  for(let u=from;u<to;u+=66) {
    line([u,-620,u,0],'#a4b1bf',1.2);
    line([u+1,-620,u+1,0],'#eef3f6',1);
  }
  rect(from,-8,to-from,8,steel,ink);
  for(const y of [-218,-247]) {
    rect(from,y,to-from,14,dark,ink,1.5);
    rect(from,y+1,to-from,2,'#97a8b2');
    rect(from,y+9,to-from,2,gold);
    for(let i=from;i<to;i+=12) rect(i,y,2,14,ink);
  }
  for(let i=from;i<to;i+=132) {
    rect(i,-255,6,62,steel,ink);
    rect(i,-194,24,4,steel,ink);
    rect(i,-336,83,13,white,steel);
    rect(i+3,-333,77,6,'#fff');
  }
}

function entry(c) {
  const {rect,line,shape,oval}=pen(c);
  rect(-72,-175,144,175,steel,ink,2);
  rect(-64,-166,128,166,'#1c2f3f',ink);
  rect(-42,-155,94,151,'#3d5366',ink);
  rect(-41,-153,76,5,'#92e7f4');
  for(const side of [-1,1]) at(c,side*48,0,()=>{
    rect(-17,-164,34,163,'#92a1af',ink,1.5);
    rect(-10,-139,20,53,'#435a6f',ink);
    rect(-8,-137,16,49,'#89c9e7',steel);
    line([-7,-124,7,-137,-7,-119],'#bce8fa',2);
    rect(-side*12,-80,3,29,ink);
  });
  rect(-92,-95,13,22,ink,steel);
  rect(-89,-92,7,6,'#6af8af');
  rect(-86,-67,3,67,steel);
  rect(-28,-189,56,11,'#1e796e',ink);
  line([-17,-184,15,-184],white,2);
  line([9,-187,16,-184,9,-181],white,2);
  rect(87,-135,118,125,'#8998a5',ink);
  for (let i=0;i<4;i++) at(c,104+i*28,-127,()=>{
    const vest=i===0?'#f07322':'#c2d240';
    oval(0,-14,11,10,[gold,white,'#276db5','#f6b01f'][i]);
    rect(-12,-13,25,4,steel,ink);
    line([0,0,0,10,-9,18,9,18,0,10],ink,1.6);
    shape([-10,16,-6,14,0,26,6,14,10,16,12,54,-12,54],vest);
    for(const x of [-6,6]) rect(x,17,3,26,white);
    for(const y of [38,45]) rect(-11,y,22,3,white);
    oval(0,78,8,9,null,ink,3);
    for(const x of [-8,8]) oval(x,82,4,6,dark,ink);
  });
  for(const y of [-136,-16]) rect(84,y,125,6,steel,ink);
  for(let i=0;i<5;i++) {
    rect(-191,-9-i*9,72,8,'#bf8123',ink);
    for(let j=0;j<4;j++) rect(-185+j*18,-8-i*9,9,5,'#694623');
  }
}

function plant(c) {
  const {rect,oval,line,fade}=pen(c);
  for(const y of [-173,-145]) {
    pipe(c,[-230,y,168,y,180,y+12,180,-26]);
    for(let x=-213;x<173;x+=61) rect(x,y-9,6,18,steel,ink);
  }
  for(const x of [-155,-71,12,94]) {
    pipe(c,[x,-145,x,-109]);
    valve(c,x,-142);
  }
  rect(-194,-110,73,109,white,ink,1.5);
  rect(-186,-99,44,90,dark,ink);
  for(let i=0;i<3;i++) {
    pipe(c,[-178+i*13,-90,-178+i*13,-20],6);
    rect(-182+i*13,-67,8,19,i%2?mint:gold,ink);
  }
  rect(-138,-87,12,43,steel,ink);
  for(let i=0;i<5;i++) rect(-135,-83+i*7,6,4,i===3?gold:mint);
  rect(-105,-120,79,120,dark,ink,2);
  for(let i=0;i<3;i++) at(c,-89+i*23,0,()=>{
    rect(-7,-102,14,78,fade(9,0,['#cad5dd',white,'#afbfc9']),ink);
    for(const y of [-101,-38]) rect(-9,y,18,6,steel,ink);
    oval(0,-107,7,7,white,ink,2);
    line([0,-107,4,-111],ink,1);
  });
  pipe(c,[-95,-16,-36,-16],10);
  rect(-67,-23,20,14,mint,ink);
  for(let x=-64;x<-47;x+=4) rect(x,-22,2,12,'#247a74');
  at(c,34,-6,()=>{
    const enamel=fade(40,0,['#c3cdd1','#fffcf5','#d5dee2']);
    rect(-42,-141,84,140,enamel,ink,2);
    oval(0,0,42,10,'#c3cdd1');
    oval(0,-141,42,11,white,steel,1.5);
    for(let x=-32;x<=32;x+=16) oval(x,-137,1.5,2,steel);
    rect(-16,-116,9,85,ink,steel);
    rect(-14,-111,5,75,gold);
    for(let y=-106;y<-36;y+=8) rect(-14,y,4,1,ink);
    oval(-11,-19,5,6,steel);
    rect(20,-71,11,19,white,steel);
    rect(22,-68,7,3,'#2cac9d');
  });
  pipe(c,[94,-119,94,-26,58,-26]);
  valve(c,94,-49);
}

function perimeter(c) {
  const {rect,oval,line}=pen(c);
  for(let i=0;i<5;i++) at(c,-325+i*52,0,()=>{
    rect(0,-155,51,155,'#8798a6',ink,1.4);
    rect(3,-152,45,146,null,steel);
    rect(42,-97,3,18,ink);
    for(let k=0;k<7;k++) rect(9,-29+k*3,30,1,steel);
    for(let k=0;k<9;k++) oval(10+k%3*6,-139+Math.floor(k/3)*6,2,2,k%4?mint:gold,ink,.7);
  });
  pipe(c,[-43,-210,-43,-44,38,-44,38,-162,84,-162],16);
  for(const y of [-125,-53]) valve(c,-43,y);
  rect(126,-115,127,115,dark,ink,2);
  for(let i=0;i<7;i++) at(c,137+i*17,0,()=>{
    rect(-3,-126,6,17,steel,ink);
    oval(0,-101,7,11,red);
    rect(-7,-102,14,98,red,ink);
    rect(-5,-103,2,95,'#fd6b3c');
    for(const y of [-87,-31]) rect(-7,y,14,4,steel,ink);
  });
  pipe(c,[132,-127,245,-127],5);
  line([85,-88,85,-10],'#075544',7);
  oval(85,-59,18,8,'#108758');
  oval(85,-62,16,4,'#70dfa4');
  rect(75,-98,20,16,'#128b54',ink);
  rect(83,-96,4,12,white);
  rect(79,-92,12,4,white);
}

export function facility(c,project) {
  const {rect,line}=pen(c);
  // The two walls meet behind the playable row. Equipment is drawn in wall-local space.
  at(c,...project(-500,-430),()=>{
    c.transform(1,.63,0,1,0,0);
    wall(c,0,2100);
    at(c,560,0,()=>perimeter(c));
  });
  at(c,...project(-500,-430),()=>{
    c.transform(-1,.63,0,1,0,0);
    wall(c,0,2000);
    at(c,288,0,()=>entry(c));
    at(c,666,0,()=>plant(c));
  });
  at(c,...project(-500,-430),()=>{
    c.transform(1,.63,-1,.63,0,0);
    for(const [x,y,w,h] of [[4,497,50,309],[612,5,159,33]]) {
      rect(x,y,w,h,'#718390',ink);
      rect(x+1,y+1,w-2,h-2,null,gold,5);
    }
    for(const x of [82,131]) {
      rect(x,455,22,235,steel,ink);
      for(let y=457;y<688;y+=5) line([x+1,y,x+21,y],ink,2.5);
    }
  });
}

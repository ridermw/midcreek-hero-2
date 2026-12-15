import {at, pen, ink, steel, mint, gold} from './ink.mjs';

// Projected equipment bounds with padding: left, top, right, bottom.
export const stations = [
  {name:'Crew entrance', bounds:[-580,-640,-155,-250], detail:'PPE lockers, badge reader and dispatch cart.'},
  {name:'Cooling plant', bounds:[-945,-510,-480,0], detail:'Buffer tank, filters and return manifold.'},
  {name:'Perimeter', bounds:[150,-645,760,-55], detail:'Switchboards, wash station and suppression bank.'},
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
    for(let i=from;i<to;i+=84) {
      rect(i,y-3,6,20,steel,ink);
      rect(i+1,y-2,1,19,'#96a8b7');
      rect(i+2,y+4,2,2,white);
    }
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
  for(const x of [90,189]) rect(x,-24,5,24,steel,ink);
  shape([82,-23,207,-23,192,-12,67,-12],'#eff5fa');
  rect(67,-12,125,5,steel,ink);
  for (const x of [69,184]) rect(x,-7,4,16,dark,ink);
  for(let x=94;x<199;x+=18) rect(x,-12,6,2,white);
  for(let i=0;i<5;i++) {
    rect(-191,-9-i*9,72,8,'#bf8123',ink);
    for(let j=0;j<4;j++) rect(-185+j*18,-8-i*9,9,5,'#694623');
  }
  shape([-191,-45,-119,-45,-96,-66,-168,-66],'#fac74b');
  for(let i=-185;i<-119;i+=12) line([i,-46,i+20,-64],'#996424',4);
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
  rect(54,-82,13,46,red,ink);
  rect(55,-75,10,16,white);
  line([60,-83,60,-91,70,-91],ink,4);
  line([51,-62,51,-79,60,-88],dark,2);
  for (const x of [-283,-238,-172,-130]) {
    pipe(c,[x,-155,x,-187,x+12,-202,x+12,-212],5);
    rect(x-4,-161,8,6,steel,ink);
  }
  for (const x of [84,162,231]) {
    pipe(c,[x,-213,x,-183,x-9,-172,x-9,-136],4);
    rect(x-12,-137,7,10,steel,ink);
  }
  for (const x of [-310,-266,-210,-166,-113]) {
    rect(x,-49,15,12,white,steel,.6);
    rect(x+2,-47,11,3,gold);
    for (let y=-42;y<-37;y+=2) rect(x+3,y,8,1,steel);
  }
}

function bufferTank(c) {
  const {rect,oval,line,shape}=pen(c);
  shape([-46,6,5,37,59,3,9,-29],'#647787',ink);
  shape([-46,-4,5,27,59,-7,9,-39],'#a8bac6',ink);
  shape([-46,-4,5,27,5,37,-46,6],'#708494',ink);
  shape([5,27,59,-7,59,3,5,37],'#8c9ca8',ink);
  for(const x of [-22,21]) rect(x,-23,5,26,steel,ink);
  const enamel=c.createLinearGradient(-32,0,32,0);
  for(const [stop,color] of [[0,'#a5b3bf'],[.36,'#e8e9e3'],[.7,'#fffef6'],[1,'#bcc6cc']]) enamel.addColorStop(stop,color);
  oval(0,-22,34,15,enamel,ink,1.6);
  rect(-34,-163,68,141,enamel);
  for(const x of [-34,34]) line([x,-163,x,-22],ink,1.6);
  oval(0,-163,34,17,white,ink,1.6);
  for(let a=0;a<6;a++) {
    const x=Math.sin(a*Math.PI/3)*26,y=-163+Math.cos(a*Math.PI/3)*12;
    rect(x-1.5,y-4,3,5,steel,ink,.8);
    oval(x,y-4,2,1,white);
  }
  rect(7,-130,9,82,steel,ink);
  rect(9,-127,5,75,gold,ink);
  for(let y=-124;y<-51;y+=7) rect(9,y,3,1,ink);
  oval(11,-35,5,5,dark);
  line([11,-35,15,-32,16,-26],steel,4);
  rect(-23,-95,14,21,white,steel);
  rect(-21,-91,10,4,mint);
}

function serviceCabinet(c,open) {
  const {shape,rect,line,oval}=pen(c);
  shape([-32,0,2,22,86,-19,54,-42],'#26374848',null);
  shape([-32,0,-32,-146,3,-124,3,22],'#bac8d5');
  shape([-32,-146,17,-176,52,-154,3,-124],white);
  for(const x of [-7,7]) {
    oval(x,-147,5,3,dark);
    pipe(c,[x,-148,x,-170,x-8,-177],6);
  }
  c.save();
  c.transform(1,-.63,0,1,3,22);
  rect(0,-146,49,146,white,ink,1.6);
  rect(4,-140,35,134,'#142737',steel);
  for (let x=10;x<36;x+=10) {
    pipe(c,[x,-129,x,-96,x-2,-88,x-2,-19],5);
    for(const y of [-121,-53,-25]) {
      rect(x-4,y,7,8,'#b98536',ink);
      rect(x-4,y+1,7,2,gold);
    }
  }
  for(const y of [-82,-38]) {
    rect(7,y,30,8,'#169887',ink);
    for(const x of [12,25]) rect(x,y-2,5,12,steel,ink);
  }
  if(!open) {
    rect(4,-140,35,134,'#a9cfe155',ink);
    shape([5,-118,37,-80,37,-60,5,-96],'#ffffff33',null);
  }
  for(let y=-136;y<-93;y+=7) rect(41,y,5,4,mint,ink,.7);
  rect(40,-84,7,14,gold,steel);
  c.restore();
  if(open) {
    shape([51,-89,89,-111,116,-5,78,19],'#f2f4f1',ink,1.5);
    for(const [x,y] of [[55,-86],[86,-104],[81,13],[111,-6]]) oval(x,y,1.5,1.5,steel);
  }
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
    for(const [u,v] of [[80,220],[80,334],[514,61],[654,61]]) {
      for(let i=0;i<3;i++) line([u+i*15,v,u+7+i*15,v+7,u+i*15,v+14],white,4);
    }
    for(let x=607;x<780;x+=13) line([x,36,x+6,36],ink,4);
    rect(0,216,68,138,'#7e909d',ink);
    for(let x=4;x<68;x+=6) line([x,218,x,351],steel,2);
    for(const y of [216,350]) rect(0,y,69,4,gold);
  });
  at(c,...project(-446,172),()=>serviceCabinet(c,false));
  at(c,...project(-446,256),()=>serviceCabinet(c,true));
  at(c,...project(-446,365),()=>bufferTank(c));
  for(const [u,v] of [[-438,-218],[-438,-66],[142,-384],[211,-384],[314,-384],[-352,164],[-352,398]]) {
    at(c,...project(u,v),()=>{
      const {oval}=pen(c);
      oval(7,1,14,4,'#26426540',null);
      rect(-6,-4,13,6,steel,ink);
      rect(-4,-46,8,43,gold,ink);
      rect(-3,-45,2,41,'#fff7a3');
      for(const y of [-41,-31]) rect(-4,y,8,5,ink);
      oval(0,-46,4,2,gold);
    });
  }
}

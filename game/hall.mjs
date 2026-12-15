import { at, pen, ink, steel, mint, gold } from './ink.mjs';
import { facility } from './facility.mjs';

const pitch = 0.63;
export const project = (u, v) => [u - v, (u + v) * pitch];
export const bays = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 4, 5, 6, 7, 8, 9];
const paper = '#f6f8f7';

// Local origin is the bottom left of the visible door. Each face has its own drawing plane.
function cabinet(c, width, depth, h, front, side, top) {
  const { shape, line, rect, fade } = pen(c);
  const d = depth * pitch;
  const w = width * pitch;
  shape([0,0,width,w,width+depth,w-d,width+depth+40,w-d+5,width+21,w+15,12,13], '#19345540', null);
  shape([-3,1,width,w+3,width+depth+3,w-d+1,width+depth,w-d-4,0,-6], '#15273177', null);
  c.save();
  c.transform(-1,pitch,0,1,width+depth,w-d-h);
  rect(0,0,depth,h,fade(depth,0,['#d0dbe3','#a4b3c4','#c5d0dc']),ink,1.5);
  rect(4,4,depth-8,h-11,'#d7dfe8',steel,0.65);
  rect(5,5,depth-10,2,'#f1f7fc');
  rect(0,h-7,depth,6,'#788a9e',ink,0.6);
  rect(depth-11,h/2,3,13,ink);
  side?.(depth,h);
  c.restore();
  c.save();
  c.transform(1,pitch,0,1,0,-h);
  rect(0,0,width,h,fade(width,0,['#c3cdda',paper,'#f9faf4','#c4cfdb']),ink,1.4);
  rect(0,h-6,width,6,'#9eaebf',steel);
  rect(1,1,2,h-8,paper);
  front(width,h);
  c.restore();
  c.save();
  c.transform(1,pitch,1,-pitch,0,-h);
  rect(0,0,width,depth,fade(width,depth,['#d0dce7',paper,'#fff']),ink,1.1);
  line([2,2,width-2,2,width-2,depth-2],'white',2);
  for (const x of [4,width-4]) for (const y of [4,depth-4]) rect(x,y,1.4,1.4,steel);
  top?.(width,depth);
  c.restore();
}

function manifold(c) {
  const {rect,line}=pen(c);
  rect(5,7,38,146,'#243541',ink);
  for(const x of [10,19,28,37]) {
    const bend=x<23?8:-8;
    c.beginPath();
    c.moveTo(x,10);
    c.bezierCurveTo(x,110,x+bend,48,x+bend,114);
    c.bezierCurveTo(x+bend,158,x,157,x,139);
    for(const [color,w] of [[ink,7],['#3d4c57',4],['#879aa4',.8]]) {
      c.strokeStyle=color;c.lineWidth=w;c.stroke();
    }
    for(const y of [14,129]) {
      rect(x-3,y,6,12,steel,ink,.7);
      rect(x-3,y+3,6,5,y===14?gold:mint,ink,.7);
      line([x-1,y,x-1,y+10],'#fff8be',.7);
    }
  }
}

function patchPanel(c) {
  const {rect,line}=pen(c);
  rect(5,8,38,144,darkBay,ink);
  for(let y=12;y<140;y+=23) {
    rect(7,y,34,12,steel,ink);
    for(let x=10;x<40;x+=4) {
      rect(x-1,y+2,3,5,ink);
      line([x,y+3,x,y+4],mint,1);
      c.beginPath();
      c.moveTo(x,y+6);
      c.bezierCurveTo(x,y+18,38,y+27,40,y+13);
      c.strokeStyle=ink;c.lineWidth=2.1;c.stroke();
      c.strokeStyle=x<32?gold:'#eef9fe';c.lineWidth=1.05;c.stroke();
    }
  }
}

const darkBay='#122533';
function rack(c, index, back) {
  const { line, rect, oval, fade } = pen(c);
  cabinet(c,48,62,166,(w,h) => {
    rect(3,4,w-6,h-11,null,steel,0.7);
    if (back && index%3!==0) return manifold(c);
    if (!back && [-5,-1,4,8].includes(index)) return patchPanel(c);
    if (!back && [-4,2,7].includes(index)) return manifold(c);
    if (back || index%7===5) {
      rect(5,6,1,h-16,'white');
      rect(w-11,73,3,13,ink);
      rect(w-10,74,1,7,'#828f99');
      rect(6,h-17,w-12,6,'#95a7b3');
      return;
    }
    rect(6,10,w-12,h-23,'#8592a1',ink);
    rect(8,12,w-16,h-27,'#0b1420',ink);
    for (let slot=0; slot<14; slot++) {
      const y = 13+slot*10;
      const strip = (slot+index*3)%5 === 0;
      rect(9,y,30,9,fade(40,0,['#0a141e','#3d5360','#152232']));
      rect(10,y,28,1,strip ? '#9caeb6' : '#607287');
      for (let bay=0;bay<5;bay++) {
        const x = 14+bay*4;
        rect(x,y+2,3,5,'#0c1a22');
        rect(x,y+2,1,4,'#475364');
        rect(x,y+3,2,1,strip ? gold : '#314050');
      }
      rect(10,y+3,2,2,slot%4 ? mint : '#b7fe67');
      rect(36,y+2,1.5,3,slot%3 ? '#5581a1': '#54e9f6');
      rect(13,y+8,22,0.5,'#879693');
    }
    rect(3,65,3,18,'#283641',ink);
    rect(7,10,1,h-24,'#c5fffa77');
    rect(8,h-11,32,2,'#25998b');
    line([8,12,39,50,39,71,8,32],'#ffffff11',3);
    if (index%3===0) {
      for (let i=0;i<5;i++) {
        const y=20+i*20;
        c.beginPath();
        c.moveTo(14+i*2,y);
        c.bezierCurveTo(9,115-i*12,39,53+i*15,34,y+29);
        c.lineWidth=2.4;
        c.strokeStyle=ink;
        c.stroke();
        c.lineWidth=1;
        c.strokeStyle=i%2?gold:'#c5dfe3';
        c.stroke();
      }
    }
    rect(17,4,14,3,steel);
  },(w,h) => {
    rect(4,h-17,w-9,7,'#268d94',steel);
    rect(6,h-16,w-12,2,mint);
  }, () => {
    rect(8,20,32,21,'#b4c5d0',steel);
    rect(11,23,26,15,ink);
    for (let x=13;x<37;x+=3) rect(x,24,1,13,'#526376');
    oval(24,29,7,7,'#18242e',steel);
  });
}

function tray(c, count, rear) {
  const { line, rect, shape } = pen(c);
  const length = count*48;
  c.save();
  c.transform(1,pitch,0,1,29,-166-29*pitch);
  for (let i=0;i<count;i++) {
    const x = 24+48*i;
    for (const dx of [-3,3]) {
      c.beginPath();
      c.moveTo(x+dx,0);
      c.bezierCurveTo(x+dx-8,-22,x+dx+11,-31,x+dx,-61);
      for (const [color,weight] of [[ink,5],['#38414b',3],['#71808d',0.8]]) {
        c.strokeStyle=color;
        c.lineWidth=weight;
        c.stroke();
      }
      rect(x+dx-3,-4,6,4,steel,ink,0.8);
    }
  }
  rect(0,-67,length,12,'#273441',ink,1.6);
  rect(1,-66,length-2,2,'#7c8a9a');
  rect(0,-58,length,2,rear ? gold : '#8094a3');
  for (let x=0;x<length;x+=8) rect(x,-66,1.4,10,'#0d1923');
  c.translate(0,-67);
  c.transform(1,0,1,-pitch*2,0,0);
  rect(0,0,length,30,'#495969',ink,1.7);
  for (let x=0;x<length;x+=8) rect(x,1,5,28,'#141f2c');
  for (let y=4;y<30;y+=5) rect(0,y,length,2,y===14 || y===19 ? gold : '#96a5ac');
  for (let x=12;x<length;x+=48) {
    shape([x,0,x+4,0,x+4,30,x,30],steel,ink);
    line([x+2,1,x+2,29],paper,0.75);
  }
  rect(0,0,length,2,ink);
  rect(0,28,length,2,ink);
  for(let x=7;x<length;x+=8) rect(x,0,1.4,30,ink);
  rect(0,12,length,3,gold,ink,.55);
  rect(0,16,length,1.5,'#ffe379');
  for(let x=0;x<length;x+=72) rect(x,1,3,28,steel,ink);
  c.restore();
}

function bank(c,start,count,back) {
  const { rect } = pen(c);
  c.save();
  c.transform(1,pitch,1,-pitch,0,0);
  rect(-4,-7,count*48+12,78,'#344757',ink);
  rect(-5,-9,count*48+13,5,gold,'#9b6919');
  rect(count*48+5,-8,5,80,gold,'#9b6919');
  c.restore();
  for (let i=0;i<count;i++) at(c,...project(48*i,0),()=>rack(c,start+i,back));
  if (back || start===-6 || start===4) at(c,...project(48*count,0),()=>{
    rect(-3,-168,7,169,'#26b8ac',ink);
    rect(-2,-167,2,167,'#8ce5d9');
    rect(-2,-186,5,18,ink,ink);
    for(let i=0;i<3;i++) rect(-1.5,-184+i*5,4,4,['#c3412f',gold,mint][i]);
  });
  tray(c,count,back);
  if (!back) {
    c.save();
    c.translate(0,-13);
    c.transform(1,pitch,1,-pitch,0,-166);
    rect(0,-10,count*48,13,'#c5d2d6',ink);
    for(let u=0;u<count*48;u+=7) rect(u,-10,2,13,ink);
    c.restore();
  }
}

function cooler(c) {
  const { rect, oval, line } = pen(c);
  cabinet(c,70,62,110,(w,h)=>{
    rect(6,10,45,80,'#132e39',ink);
    for (let y=12;y<90;y+=5) {
      rect(7,y,43,2,'#8eaeb8');
      rect(7,y,43,0.8,paper);
    }
    rect(54,20,11,32,ink);
    for (let y=23;y<50;y+=4) rect(56,y,7,2,y<31?gold:mint);
    for (const x of [1,w-9]) for (const y of [0,h-16]) rect(x,y,8,8,gold,steel);
  },(w)=>{
    rect(9,9,w-18,79,'#1e4450',ink);
    for (let x=16;x<w-8;x+=10) {
      rect(x,16,5,45,'#35a999',ink);
      rect(x+1,16,1,42,'#82f0df');
      rect(x-1,38,7,8,steel,ink);
      rect(x+1,42,3,10,gold,ink);
      line([x+2,61,x+2,71,x-4,84],ink,6);
      line([x+2,61,x+2,71,x-4,84],steel,2);
    }
    rect(12,13,38,5,'#35ad9a',ink);
  },()=>{
    oval(35,31,27,27,'#1d2a39',steel,2);
    for(let a=0;a<Math.PI*2;a+=Math.PI/4) line([35,31,35+Math.sin(a)*21,31+Math.cos(a)*21],'#576879',6);
    for(let a=0;a<Math.PI*2;a+=Math.PI/8) line([35,31,35+Math.sin(a)*26,31+Math.cos(a)*26],'#a8b6bb',1);
    for(let r=10;r<28;r+=4) oval(35,31,r,r,null,'#778995',0.7);
    oval(35,31,7,7,paper);
  });
}

function pipe(c,length) {
  const { rect, fade } = pen(c);
  c.save();
  c.transform(1,pitch,0,1,0,0);
  rect(0,0,length,19,fade(0,19,['#236877','#51e8cd','#29b6a6','#176972']),ink,1.5);
  rect(0,4,length,2,'#b9ffef');
  for (let x=10;x<length;x+=52) {
    rect(x,-2,10,23,'#5a7886',ink);
    rect(x+2,0,2,17,'#bacbd0');
    rect(x+7,0,1,20,ink);
  }
  c.restore();
}

export function hall(c) {
  c.lineJoin = c.lineCap = 'round';
  const { rect, line } = pen(c);
  c.save();
  c.transform(1,pitch,-1,pitch,0,0);
  for(let i=-15;i<=15;i++) for(let j=-15;j<=15;j++) {
    const tone = Math.abs(i*3+j*7)%3;
    rect(i*100,j*100,100,100,['#dce4e8','#d9e1e6','#d7e0e4'][tone],'#bfccd5',0.85);
  }
  for (let j=-990;j<=1210;j+=330) {
    for (const offset of [62,146]) rect(-1500,j+offset,3000,5,'#f7c02e');
    for (let i=-1000;i<1200;i+=200) {
      rect(i,j+63,4,84,'#f7c02e');
      line([i+35,j+94,i+47,j+105,i+35,j+116],'#fafaf5',4);
    }
  }
  for(let x=-830;x<=760;x+=168) {
    rect(x,101,109,6,'#af7111',ink,0.9);
    rect(x,97,109,6,gold,ink,0.7);
    rect(x+109,91,59,20,'#efb823',steel,0.9);
    for(let i=0;i<6;i++) rect(x+113+i*9,93,2,16,'#ffde60');
  }
  c.restore();
  facility(c,project);
  for(const row of [-225,0,330,660,990]) {
    if (row===330) {
      for (const v of [275,305]) at(c,...project(-305,v),()=>pipe(c,1305));
      for (let i=-1;i<5;i++) at(c,...project(i*250,310),()=>{
        cooler(c);
        at(c,...project(71,0),()=>cooler(c));
        for (const y of [12,46]) at(c,...project(143,-23),()=>at(c,0,-y,()=>pipe(c,111)));
        for (const x of [147,233]) at(c,...project(x,4),()=>{
          rect(-5,-2,12,5,steel,ink);
          rect(-2,-39,6,40,gold,ink);
          rect(-1,-38,2,36,paper);
          rect(-2,-33,6,5,ink);
        });
      });
    } else {
      for(const start of [-6,4,14,24]) {
        if(row===-225 && (start===-6 || start===4)) continue;
        at(c,...project(start*48,row),()=>bank(c,start,9,row!==0));
      }
    }
  }
}

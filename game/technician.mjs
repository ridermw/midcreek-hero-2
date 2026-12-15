import { at, pen, ink, mint, gold, steel } from './ink.mjs';

const denim='#33587d', navy='#203b59', lime='#cfdf45', tape='#e9eadb';

// Local y runs down each bone. The tapered silhouette, cuff and folds rotate together.
function segment(c, a, b, r, end, color, highlight, fabric=false) {
  const {shape,line}=pen(c);
  const dx=b[0]-a[0], dy=b[1]-a[1], h=Math.hypot(dx,dy);
  at(c,...a,()=>{
    c.rotate(Math.atan2(-dx,dy));
    shape([-r,-1,-r*.5,-r*.66,r*.48,-r*.65,r,0,r*.92,h*.45,end+1,h*.8,end,h+1,0,h+end*.44,-end,h,-r*.97,h*.4],color,ink,1.15);
    shape([-r+1,0,-r*.55,0,-end*.6,h-1,-end+1,h-1],highlight,null);
    shape([r*.87,1,r*.42,h*.5,0,h*.85,end*.92,h-1], '#0b1c333b',null);
    if (fabric) {
      line([-end,h-2,0,h-3,end,h-2],ink,.72);
      line([-end+1,h-5,end*.4,h-7],'#12243990',.9);
      line([end,h*.6,0,h*.49],'#f1f6ff48',.8);
    }
  });
}

function boots(c,p) {
  const {shape,line,oval}=pen(c);
  for(const side of [1,-1]) {
    const phase=p.cycle+(side===1?0:Math.PI);
    const swing=p.walk?Math.sin(phase):0;
    const lift=p.walk?Math.max(0,Math.cos(phase))*8:0;
    const depth=p.back?-1:1;
    const ankle=[side*6+swing*17,-8-side*3+depth*swing*10-lift];
    const knee=[side*7+3+swing*7+lift*.55,p.hip+26-lift*.68];
    const hip=[side*6,p.hip];
    if (p.kneel) {
      const low=side===1;
      ankle[0]+=p.kneel*(low?14:-11);
      if (!low) ankle[1]-=p.kneel*4;
      knee[0]+=p.kneel*(low?12:16);
      knee[1]+=p.kneel*(low?-32:-7);
    }
    const color=side===1?navy:denim;
    segment(c,hip,knee,8,6.8,color,'#567591',true);
    at(c,...ankle,()=>{
      c.rotate((p.back?-.24:.15)-lift*.035+(side<0?p.kneel*1.8:0));
      shape([-6,-5,4,-6,7,0,13,2,14,6,10,8,-4,8,-7,5], '#674831',ink,1.3);
      shape([-6,4,-1,5,13,4,13,7,8,9,-5,8],'#332d29',ink,.85);
      line([5,1,11,2,12,3],'#b18b5a',1.5);
      for(let j=0;j<3;j++) line([j*2,j*1.5-2,j*2+3,j*1.5-3],ink,.8);
    });
    segment(c,knee,ankle,6.7,6.2,color,'#537596',true);
    oval(...knee,5.6,4.4,color,null);
    line([knee[0]-4,knee[1]-2,knee[0]+3,knee[1]-3],'#81a3bc',.85);
  }
}

function jacket(c,p) {
  const {shape,line,rect,oval}=pen(c);
  at(c,0,p.hip,()=>{
    c.transform(p.ponytail?.89:1,0,-p.lean/34,(p.hip-p.shoulders[1])/34,0,0);
    shape([-15,-2,-17,-30,-8,-38,7,-38,17,-31,14,-6,13,4,-11,5],navy);
    shape([-14,-35,-6,-39,6,-39,15,-34,12,-17,14,-3,7,0,-7,0,-15,-3,-13,-15,-16,-28],lime,ink,1.2);
    shape([-15,-32,-10,-30,-8,-17,-10,-4,-14,-4,-13,-20],'#90a737',null);
    for(const x of [-9,9]) {
      line([x-1,-36,x,-30,x*.83,-15],'#919984',4.4);
      line([x-1,-36,x,-30,x*.83,-15],tape,3.2);
    }
    for(const y of [-16,-7]) {
      line([-13,y-1,-5,y+1,7,y+1,13,y-1],'#8d9978',4.5);
      line([-13,y-1,-5,y+1,7,y+1,13,y-1],tape,3.1);
    }
    if(!p.back) {
      shape([-6,-39,10,-39,6,-21],navy,'#ed8024',1.7);
      line([6,-21,7,-1],'#e77023',1.6);
      rect(-5,-26,6,4,'#f1ecbc',steel,.65);
    } else {
      line([-4,-35,5,-32,8,-33],'#adc22e',1.3);
      line([-5,-20,2,-23,4,-21],'#b2c438',1);
    }
    line([-14,-2,-2,0,12,-1],'#f1842d',2.3);
    shape([-15,0,-3,2,14,0,14,5,-1,7,-15,5],'#4e3325');
    for(const x of [-13,-6,8]) rect(x,1,2,5,'#705440',ink,.55);
    if(!p.back) rect(3,2,5,4,'#aabac6',ink,.7);
    at(c,-11,4,()=>{
      for(let i=0;i<3;i++) rect(i*3-4,-6,2,8,[gold,'#f2612b',mint][i],ink,.8);
      shape([-6,0,6,-1,6,11,-4,13,-7,10],'#714826');
      rect(-6,0,11,4,'#926334',ink,.8);
      line([-4,5,-4,10,3,9],'#ae7c4c',.8);
      oval(0,2,.9,.9,gold,null);
    });
    rect(11,3,5,10,'#543c29',ink);
  });
}

function helmet(c,p,skin) {
  const {oval,shape,line,rect,fade}=pen(c);
  const hair=p.ponytail?'#39271f':'#432d23';
  const tilt=p.kneel*.28+(p.tool==='Suppress'?.15:0);
  at(c,p.lean+2+p.kneel*4,p.shoulders[1]-15,()=>{
    c.rotate(tilt);
    shape([-7,2,4,3,4,11,0,14,-7,10],skin);
    if (!p.back) {
      shape([-10,-4,10,-5,11,2,14,5,11,6,10,11,5,12,-4,8,-9,3],skin,ink,1);
      shape([-6,1,1,5,4,10,-6,7],'#ad5f3f',null);
      line([6,1,10,1.5],ink,1);
      oval(8.4,3,.95,1.2,ink,null);
      line([7.5,8.2,10,8],'#6a392d',.75);
    }
    shape(p.back?[-11,-4,11,-6,9,2,4,7,-6,7,-12,3]:[-12,-7,4,-6,0,3,-5,7,-11,4],hair);
    oval(p.back?7:0,3,2.4,3,skin,ink,.7);
    if(p.ponytail) {
      at(c,-8,3,()=>{
        c.rotate(.26+Math.sin(p.cycle)*.17+p.lean*.018);
        shape([2,-2,-4,0,-6,4,-5,12,-8,20,-4,18,-4,22,2,17,4,10,3,4],hair,ink,1);
        line([-2,3,-3,7,-2,12,-5,17],'#79533a',1);
        line([0,5,1,10,0,14],'#5e3c2b',1.5);
        rect(-3,0,6,2,'#d89b3d',ink,.6);
      });
    }
    oval(0,-7,12.2,11.2,fade(12,-13,['#153861','#215792','#3889cb']),ink,1.2);
    if (p.back) {
      shape([-12,-6,-5,-3,7,-4,14,-8,16,-7,12,-3,4,0,-7,0,-13,-3],'#27568d');
      rect(-6,-3,10,3,'#102c46',ink,.6);
      rect(-3,-2,6,1,'#5c7286');
    } else {
      shape([-12,-5,5,-3,14,-4,17,-1,10,1,-2,0,-12,-2],'#2361a3',ink,1);
      line([-1,-2,12,-2,15,-1],'#64b7ed',.9);
    }
    line([-10,-10,-6,-15,1,-16,5,-15],'#68b9e8',1.3);
    line([-6,-16,-3,-13,-2,-7],'#174678',1.3);
    line([5,-15,7,-11,7,-7],'#235f9d',1);
    for(const x of p.back?[-10,9]:[-6]) {
      oval(x,-3,4.3,5.9,'#19232d');
      oval(x,-3,3.1,4.4,'#48535b',ink,.6);
      oval(x,-3,1.65,2.4,'#2b363e',null);
      line([x-2,-4,x,-6,x+1,-5],'#9da8ac',.9);
    }
  });
}

function arm(c,p,side,skin) {
  const {line,oval}=pen(c);
  const hand=p.hands[side===1?0:1];
  const shoulder=[p.lean+side*12,p.shoulders[1]+1];
  const dx=hand[0]-shoulder[0], dy=hand[1]-shoulder[1];
  const bend=(p.push?7:p.tool?9:3);
  const elbow=[shoulder[0]+dx*.48-dy*.16,shoulder[1]+dy*.48+bend];
  const cuff=shoulder.map((v,i)=>v+(elbow[i]-v)*.72);
  segment(c,cuff,elbow,4.7,4.2,skin,'#ffdb9c');
  segment(c,elbow,hand,4.5,3.25,skin,'#ffdb9c');
  oval(...elbow,3.9,3.7,skin,null);
  segment(c,shoulder,cuff,6.8,6.4,side>0?navy:denim,'#527399',true);
  line([shoulder[0]-3,shoulder[1]-2,cuff[0]-4,cuff[1]-2],'#7791b1',.8);
  oval(...hand,4,4.6,skin,ink,1);
  oval(hand[0]+2,hand[1]-2,2.2,1.7,skin,'#744631',.7);
  for(let i=0;i<2;i++) line([hand[0]+i*2-2,hand[1]+1,hand[0]+i*2-1,hand[1]+3],'#904f30',.55);
}

function equipment(c,p) {
  const {rect,line,oval,shape}=pen(c);
  if(!p.tool || p.reach<.5) return;
  at(c,...p.hands[1],()=>{
    switch(p.tool) {
      case 'Close valve':
        oval(3,-2,10,9,null,ink,5);
        oval(3,-2,10,9,null,'#fa4924',3);
        c.rotate(p.angle*.75);
        line([-7,0,10,0],gold,2);
        break;
      case 'Fit seal':
        c.rotate(p.angle*.48);
        line([-5,8,7,-10],ink,6);
        line([-5,8,7,-10],'#bdced7',3);
        oval(7,-10,5,5,'#cedde1');
        line([8,-10,11,-14],ink,3);
        break;
      case 'Clear vent':
        shape([-6,1,-4,-11,11,-12,12,0,6,5],mint,ink);
        line([-2,-9,5,-5,8,-7],'#b1faf6',2);
        break;
      case 'Spin up fan':
        c.rotate(p.angle*1.6);
        oval(0,0,11,11,ink,steel,2);
        for(let i=0;i<5;i++) {
          c.rotate(Math.PI*2/5);
          shape([0,0,2,-9,7,-5,4,-2],mint,null);
        }
        break;
      case 'Use backup':
        line([-6,-4,9,-12],ink,5);
        rect(-7,-8,10,6,gold,ink);
        break;
      case 'Boot switch':
        rect(0,-10,15,14,ink,steel);
        for(let i=0;i<3;i++) rect(2+i*4,-7,2,6,p.angle>0?mint:gold);
        break;
      default:
        c.rotate(-.3);
        rect(-4,-18,21,25,ink,steel,1.4);
        rect(-1,-15,15,18,'#12546b');
        for(let i=0;i<3;i++) rect(1,-12+i*5,7+i*2,2,p.tool==='Suppress'?mint:gold);
    }
  });
}

export function technician(c,p) {
  const {oval}=pen(c);
  const skin=p.ponytail?'#db9863':'#efb77c';
  oval(10,1,31,10,'#18394c44',null);
  oval(1,1,17,5,'#13293655',null);
  c.save();
  c.scale(p.facing,1);
  boots(c,p);
  arm(c,p,1,skin);
  jacket(c,p);
  equipment(c,p);
  arm(c,p,-1,skin);
  helmet(c,p,skin);
  c.restore();
}

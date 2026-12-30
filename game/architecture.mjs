import { Group, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { fabricate, seeded, stencil } from './fabrication.mjs';
import { frameWindows, westWall, windowSill } from './weather.mjs';
import { returnPanels, wireDoor } from './returns.mjs';
import { createExtractors, extractorOffsets } from './extractors.mjs';
import { galleryInset } from './lighting-layout.mjs';

const alloy = 0x919fa6;
const charcoal = 0x172934;
const yellow = 0xf5b23d;
const teal = 0x34777c;
const porcelain = 0xf5f5e9;
const frost = 0xe5f1ef;
const galleryPaint = 0xc0d0d2;
const seaGlass = 0x23bfaa;
const supply = 0x16988f;
const copper = 0xb85f38;

function sign(map, intensity = .16) {
  return new MeshStandardMaterial({map, emissiveMap:map, emissive:0xffffff, emissiveIntensity:intensity,
    alphaTest:.45, roughness:.63});
}

function gantry(f) {
  const back = -5.41;
  f.box(0,4.2,back-.11,42,8.4,.21,0x849297,f.matte);
  for (let i=-18;i<18;i++) {
    f.box(i+.48,2.05,back, .989,4.08,.073,i%4===2?0xadb9bd:0xbfcaca);
    f.box(i+.48,.075,back+.08, .995,.15,.1,0x47575e);
    if (i%2) f.box(i,5.38,back+.02,.082,2.8,.14,charcoal, f.metal);
  }
  for (const x of [-7.65,-2.5,2.5,7.65,12.8]) {
    f.body(x,3,back+.16,.18,6.02,.32,0x63757f);
    for (const z of [back+.04,back+.31]) f.box(x,3,z,.251,6.05,.054,0x566872);
    f.box(x,.28,back+.25,.305,.56,.34,yellow);
    for (const y of [.22,.38]) f.box(x,y,back+.43,.307,.085,.013,charcoal);
  }
  const labels = [['01   /   CREW',-5],['02   /   COOLING',0],['03   /   SAFETY',5]];
  for (const [label,x] of labels) {
    f.box(x,3.99,-5.035,4.62,.45,.116,charcoal);
    f.panel(x,3.99,-4.97,2.72,.325,sign(stencil(label,'#182934','#e3e7de',920,112),.28));
    f.box(x,3.742,-4.92,4.57,.023,.13,0xe6faff,f.light);
  }
  for (let j = 0; j < 7; j++) {
    const z = -5.07+j*.211;
    const y = 4.66 + (j%2)*.193;
    const radius = j===0 || j===3 ? .096 : .067;
    f.pipe([-18,y,z],[18,y,z], radius,[0x21687e,0x3a8392,0x965534,0x9a4835,0xbeb9a6,0x356e78,charcoal][j],f.enamel);
    for(let x=-12;x<14;x+=2.5) f.pipe([x-.031,y,z],[x+.031,y,z],radius+.014,alloy);
  }
  for(let i=-14;i<14;i+=2){
    f.box(i,4.43,-4.43,.08,.093,1.94,0x516477,f.metal);
    f.pipe([i,4.43,-3.62],[i,5.14,-5.28],.026,alloy);
  }
  for(let i=-4;i<7;i++){
    const x=i*3.2;
    f.box(x,5.5,-4.2,.145,.33,4.1,0x455661);
    f.box(x,5.33,-4.2,.212,.041,4.16,0x77939b);
  }
  f.box(0,5.6,-4.65,32,.12,4.6,0x586772);
}

function leftWing(f, face) {
  const x = westWall;
  f.box(x-.16,3,2,.3,7.5,16,0x6a7d86,f.matte);
  for(let j=0;j<12;j++){
    const z = j-4, top = windowSill(z);
    f.box(x,(top+.035)/2,z,.122,top-.035,.985,0x96a6ae);
    f.box(x+.068,.12,z,.082,.24,.99,0x34444b);
    if(j%3===1) f.box(x+.054,2.9,z+.5,.103,5.81,.076,0x596b78);
  }
  frameWindows(f);
  const leaves = [.49,1.51];
  for(const dz of leaves) {
    const u = x+.146;
    f.box(u,1.23,dz,.112,2.46,1.01,0x203746);
    f.box(u+.071,1.245,dz,.051,2.37,.932,0x436676);
    f.box(u+.099,1.57,dz,.013,.913,.44,0x182e37);
    f.box(u+.102,.256,dz,.011,.307,.917,0x73848a,f.metal);
    for(const side of [-1,1]){
      f.box(u+.108,1.59,dz+side*.202,.018,.865,.024,0x263d47);
      f.box(u+.129,.96,dz+side*.356,.072,.129,.089,charcoal);
      f.box(u+.161,.96,dz+side*.356,.032,.078,.084,alloy,f.metal);
      for(const y of [.131,.386])f.box(u+.109,y,dz+side*.423,.006,.012,.012,charcoal);
    }
    for(const y of [.29,1.29,2.21]) {
      const hinge=dz+Math.sign(dz-1)*.464;
      f.box(u+.103,y,hinge,.024,.132,.086,0x2b414a);
      f.box(u+.118,y,hinge,.024,.103,.032,alloy,f.metal);
    }
    f.pipe([u+.187,.96,dz-.375],[u+.187,.96,dz+.375],.036,alloy);
  }
  const exit = sign(stencil('EXIT  /  01','#076c55','#e5ffee',512,122),.9);
  f.panel(x+.23,2.71,1,1.28,.31,exit,Math.PI/2);
  for(let j=0;j<4;j++) {
    const z=3+j*1.6;
    f.box(-7.3,1.68,z,.46,3.36,1.49,0x4f636d);
    f.box(-7.06,1.72,z,.045,2.94,1.24,0x112938);
    face([2,3,1,0][j],-7.034,1.72,z,1.15,2.81,Math.PI/2);
    for (const s of [-1,1]) {
      f.box(-7.013,1.72,z+s*.593,.043,2.88,.045,alloy,f.metal);
      for (const y of [.544,1.933,2.827]) f.box(-7.008,y,z+s*.59,.034,.098,.064,charcoal);
    }
    f.box(-7.011,1.23,z+.493,.033,.321,.039,alloy,f.metal);
    f.box(-7.008,3.222,z-.348,.021,.047,.431,j===1 ? yellow : teal);
    if(!j) {
      f.box(-7.021,1.644,z+.34,.02,.32,.248,charcoal);
      face('log',-7.009,1.644,z+.34,.216,.286,Math.PI/2);
      f.box(-7.006,1.793,z+.34,.012,.037,.146,0xb3a783);
      for(let i=0;i<3;i++)f.box(-7.005,1.823-i*.041,z+.494,.009,.015,.024,
        i===2?0x176290:0x73ddea,f.light);
    }
    for (let i=0;i<3;i++) {
      const y=1.3+i*.838;
      f.box(-7.012,y,z,.044,.032,.852,0x5f747c,f.metal);
      for (const s of [-1,1]) {
        f.box(-7.023,y,z+s*.452,.035,.094,.096,charcoal);
        f.box(-7.003,y,z+s*.452,.012,.022,.067,alloy,f.metal);
      }
    }
  }
  f.panel(x+.14,1.69,-1.44,1.56,1.5,sign(stencil('01',null,'#273d45',320,288)),Math.PI/2);
  f.panel(x+.142,.826,-1.44,1.58,.229,sign(stencil('MIDCREEK',null,'#253f4b')),Math.PI/2);
  for(const z of [-.44,2.49]){
    f.pipe([-6.78,0,z],[-6.78,1.01,z],.06, yellow, f.enamel);
    for (const y of [.695,.855]) f.pipe([-6.78,y,z],[-6.78,y+.059,z],.064,charcoal);
    f.box(-6.78,.041,z,.217,.082,.217,0x33444c);
  }
}

function frontage(f,x,z,east) {
  const angle=east?-Math.PI/2:Math.PI;
  function rail(u,y,d,w,h,t,color,material,fold=0) {
    f.box(x-(east?d:u),y,z+(east?u:-d),w,h,t,color,material,angle+fold);
  }
  return {angle,rail};
}

// Keep the folded stiles and recessed swing handles inside the old rack relief.
function returnBay(f,face,x,z,type,shut,east=false) {
  const {angle,rail}=frontage(f,x,z,east);
  const y=east?1.125:1.085, h=east?2.006:1.916, w=east?.714:.646;
  const shell=east?.852:.781, stile=(shell-w)/2-(east?.034:.017);
  const key=east?yellow:seaGlass, paint=east?galleryPaint:frost;
  rail(0,y,-.016,w+.024,h+.016,.028,charcoal);
  face(shut?'shutter':type,x,y,z,w,h,angle);
  for(const s of [-1,1]) {
    rail(s*(shell-stile)/2,y,-.004,stile,h+.01,.05,paint);
    if(east)rail(s*(w/2+.017),y,.011,.04,h+.01,.005,0x718c97,f.enamel,-s*.49);
    else rail(s*(w/2+.009),y,.011,.026,h+.01,.005,0x8caeb6,f.enamel,-s*.82);
  }
  const crown=east?2.235:2.1015;
  rail(0,crown,-.006,shell,east?.214:.117,.044,paint);
  rail(-shell/2+.052,crown,.017,.104,.101,.008,key);
  rail(0,.048,-.005,shell,.096,.049,charcoal);
  rail(0,.102,-.003,shell-.018,.042,.049,key);
  if(shut) {
    // Lip and pull centres on the shutter's 58 by 238 texel inset.
    for(const v of [17,57])rail(-16*w/58,y+(120-v)*h/238,.006,12*w/58,.015,.019,paint);
    const u=19.5*w/58, latch=y-5*h/238;
    rail(u,latch,.008,.056,.222,.019,charcoal);
    rail(u,latch+.01,.022,.026,.156,.013,alloy,f.metal);
    rail(u,latch-.082,.022,.028,.026,.013,key);
  } else {
    rail(w/2+.04,1.04,.025,.035,.22,.011,charcoal);
  }
  return w;
}

// The glazed returns and crash bars fit inside the original door relief.
function observationBay(f,{glass,face},x,z,width,height,east=false) {
  const {angle,rail}=frontage(f,x,z,east);
  const foot=east?.43:.64, head=height-.11;
  const inset=east?galleryInset:0, paint=east?galleryPaint:porcelain;
  // Sink the east glass into its four carcasses; keep the crash bar and
  // front edges at the aisle line. The shaded returns close the reveal.
  rail(0,height/2,-.014-inset,width,height-.005,.018,charcoal);
  f.panel(x+inset,(foot+head)/2,z,width-.133,head-foot,glass,angle);
  rail(0,foot/2,.01-inset/2,width-.12,foot,.018+inset,east?0x9db5bc:paint);
  rail(0,.064,.022,width,.128,.024,charcoal);
  rail(0,.127,.026,width-.206,.041,.019,east?yellow:seaGlass);
  const grilles=east?4:3, pitch=(width-.22)/grilles;
  for(let k=0;k<grilles;k++) {
    const u=(k-(grilles-1)*.5)*pitch;
    face('vent',x-(east?.022:u),.07+foot/2,z+(east?u:-.022),pitch-.14,foot-.26,angle);
  }
  rail(0,foot,.026,width-.14,.052,.028,paint);
  rail(0,height-.056,.023-inset/2,width,.112,.035+inset,paint);
  if(east) {
    rail(0,head-.019,-.056,width-.21,.052,.154,0x4c626f);
    rail(0,foot+.021,-.056,width-.21,.044,.156,0x829ca7);
  }
  for(const s of [-1,1]){
    const u=s*(width/2-.052);
    rail(u,height/2,.023-inset/2,.103,height,.041+inset,paint);
    rail(u,height-.057,.043,.103,.114,.01,east?yellow:seaGlass);
    rail(u-s*.047,(foot+head)/2,.018,.028,head-foot,.019,0x14222c);
    if(east)rail(u-s*.08,(foot+head)/2,-.054,.173,head-foot,.024,0x6a8490,f.enamel,-s*1.165);
    for(const y of [.19,.776,head-.1])rail(u,y,.044,.027,.027,.009,alloy,f.metal);
  }
  const cross=east?.817:1.014;
  rail(0,cross-.055,.019,width-.15,.117,.022,charcoal);
  rail(0,cross,.034,width-.122,.091,.026,east?yellow:seaGlass);
  rail(0,cross+.041,.039,width-.145,.012,.015,east?0xffdc84:0x9affed);
  for(const s of [-1,1]){
    const u=s*(width/2-.185);
    rail(u,cross,.047,.089,.125,.011,0x475861);
    rail(u,cross,.053,.031,.031,.006,alloy,f.metal);
  }
  // A busway drops past one edge of the pane, clamped above the rail.
  const edge=(east?-1:1)*(width/2-.346);
  rail(edge,(head+cross)/2,.01,.117,head-cross,.018,0x111e2a);
  for(let j=0;j<3;j++)rail(edge-.036+.036*j,(head+cross)/2,.023,.024,head-cross,.021,
    [0xbecac1,seaGlass,0x10678c][j]);
  for(const y of [cross+.126,head-.38,head-.063]) {
    rail(edge,y,.035,.154,.048,.02,charcoal);
    rail(edge+.033,y,.046,.048,.019,.007,0xd3d3bd);
  }
  if(east) {
    rail(.854,cross,.049,.394,.128,.011,charcoal);
    for(let j=0;j<4;j++)rail(.75+.071*j,cross,.055,.045,.058,.005,j===3?teal:alloy);
  } else {
    face('C08',x,2.099,z-.049,.464,.081);
  }
}

function gallery(f, panels) {
  f.box(10.84,3.05,1.4,.135,6.2,14.7,0xa4b6be);
  for(const x of [9.46,9.73]){
    f.pipe([x,2.91,-5.3],[x,2.91,8],.084,x<9.5?supply:copper);
    for(let j=-5;j<8;j++)f.pipe([x,2.91,j],[x,2.91,j+.054],.103,alloy);
  }
  const east=sign(stencil('C  /  03','#182b39','#fcfdf3',512,160));
  f.box(9.59,2.51,2.06,.082,.48,1.65,charcoal);
  f.panel(9.545,2.51,2.06,1.36,.31,east,-Math.PI/2);
  for(const s of [-1,1])f.box(9.545,2.51,2.06+s*.765,.017,.401,.072,yellow);
  observationBay(f,panels,9.422,2.225,3.554,2.342,true);
  for(const z of [.585,3.865]){
    f.box(9.643,2.568,z,.102,.518,.093,0x40515a);
    f.box(9.569,2.815,z,.241,.062,.173,0x75828a);
  }
  for (const x of [-9, 10, 13]) {
    for(let j=-4;j<8;j++){
      const z = j*.89;
      const inset=x===10 && j>=1 && j<=4 ? galleryInset : 0;
      f.box(x+inset/2,1.171,z,1.15-inset,2.342,.852,x===10?0x9db5bc:0x4b5760);
      if (x===10&&(j<1||j>4)) {
        const type=j<1?[2,0,3,1,3][j+4]:[2,1,0][j-5];
        const shut=j===-3||j===0||j===6;
        const w=returnBay(f,panels.face,x-.602,z,type,shut,true);
        if(shut)continue;
        for (let n=0;n<6;n++) {
          const y=.227+.299*n;
          f.box(x-.617,y,z,.035,.012,w,0x53666d);
          f.box(x-.631,y+.019,z+.304,.01,.012,.039,j%3?0x509eaa:0xe6a341,f.light);
        }
      }
    }
  }
}

function returnGallery(f) {
  f.box(0,3.1,13.8,23,6.4,.1,0x51616c);
  // Close the return gallery above the cabinets as well. The camera looks
  // straight down this cross-aisle on the first turn of the bypass.
  f.box(1.1,3.96,7.94,17.7,3.81,.13,0x657481);
  for(let j=-4;j<=6;j++){
    const x=1.59*j;
    f.box(x,3.17,7.85,1.51,1.79,.11,j%2?0xb3c7ca:0xc5d2d1);
    f.box(x-.79,3.68,7.71,.081,2.84,.252,alloy);
    if(j===3||j===-3){
      f.box(x,2.917,7.655,.655,1.375,.26,0x485e6b);
      for(let i=0;i<4;i++)f.box(x-.21+i*.14,2.873,7.493,.115,1.323,.112,i===1?teal:charcoal);
      for(const y of [2.395,2.941,3.585])f.box(x,y,7.482,.727,.066,.177,alloy);
      continue;
    }
    f.box(x,2.685,7.764,1.34,.593,.078,0x1b2931);
    for(let k=0;k<8;k++)f.box(x,2.461+.066*k,7.692,1.281,.026,.076,0x5f747c);
  }
  for(const [y,z,color] of [[3.18,7.24,copper],[3.43,7.38,supply]]) {
    f.pipe([-7.4,y,z],[9.72,y,z],.078,color,f.enamel);
    for(let j=-4;j<=6;j++)f.pipe([j*1.59,y,z],[j*1.59+.076,y,z],.089,alloy,f.enamel);
  }
}

function farRow(f, panels) {
  const {face}=panels;
  const rand=seeded(1042);
  observationBay(f,panels,-2,5.905,2.395,2.16);
  const types=[2,0,1,0,2,1,0,2,3,0,1,2,1,3,0,1,2,3,0,1,0,3,2];
  for(const z of [6.45,9.71,13.13]){
    for(let j=-10;j<13;j++){
      const x = j*.8+.4;
      f.box(x,1.08,z,.781,2.16,1.08,frost);
      f.box(x,1.1,z+.555,.706,1.98,.068,0x1c3344);
      if(z===6.45&&j>=-4&&j<=-2)continue;
      const type=types[j+10], shut=[-9,-5,-1,2,4,8,10].includes(j);
      f.box(x,2.169,z,.64,.029,.39,charcoal);
      face('vent',x,2.1845,z,.581,.325,onTop);
      if(z!==6.45) {
        face(shut?'shutter':type,x,1.085,z-.546,.646,1.916);
      } else {
        const w=returnBay(f,face,x,z-.546,type,shut);
        if(j%3===0)face('C'+String(j+11).padStart(2,'0'),x,2.099,z-.566,.464,.081);
        if(shut)continue;
        for(let u=0;u<6;u++) {
          const y=.228+u*.286;
          f.box(x+.211,y+.026,z-.555,.017,.012,.014,rand()>.29?0x6fdcfb:0xedaa37,f.light);
          f.box(x,y,z-.559,.54,.012,.03,alloy,f.metal);
        }
        if(type<2)wireDoor(f,x,1.085,z-.546,w,1.916,type,j);
        if(j===5||j===7) {
          const u=x-.316, v=z-.575;
          f.box(u,1.25,v,.117,1.811,.083,0x334451);
          for(let i=0;i<3;i++){
            const k=u+.032*(i-1);
            const jacket=i===0?0xdf983a:0x398fab;
            f.box(k,1.243,v-.046,.024,1.793,.021,jacket);
            f.cable([[k,2.09,v-.046],[k,2.146,v-.032],[k,2.167,v+.04],
              [k+.026,2.092,v+.109]],.012,jacket,6);
          }
          for(const y of [.38,1.05,1.83,2.142]) {
            f.box(u,y,v-.061,.138,.046,.024,charcoal);
            f.box(u+.026,y,v-.075,.044,.02,.008,0xbbbaa8);
          }
        }
      }
    }
  }
}

function rearPlant(f, face) {
  for(let j=-6;j<10;j++) {
    if(j===3)continue;
    const x=j*.8+.4, z=-1.162;
    const type=[-5,-1,4,8].includes(j) ? 1 : [-4,2,6,9].includes(j) ? 2 : 0;
    f.box(x,1.08,-1.132,.731,2.06,.051,0x101d25);
    face(type,x,1.053,z,.702,1.937);
    for (const side of [-1,1]) {
      f.box(x+side*.354,1.084,z-.015,.021,2.016,.054,0x415764);
      for (let i=0;i<6;i++) {
        const y=.292+i*.294;
        f.box(x+side*.227,y,z-.006,.02,.012,.009,side>0 ? 0xfbb95d : 0x64c9d4,f.light);
      }
    }
    if (type===2) {
      for (const y of [.478,1.055,1.632]) f.box(x,y,z-.014,.673,.022,.054,alloy);
    } else wireDoor(f,x,1.053,z,.702,1.937,type,j,true);
    face('B'+String(j+7).padStart(2,'0'),x,2.061,z-.005,.442,.074);
  }
}

function exchanger(f, face, parent) {
  const rand = seeded(457);
  const label = sign(stencil('CDU  /  RETURN', '#27464e','#eef3ed',512,96));
  const banks = [-7,-4,0,4,7].map(i=>i+.21);
  const z = 4.4;
  for(const x of banks) {
    f.box(x,.07,z,1.74,.14,.77,0x20323b);
    for(const y of [.176,1.095]) {
      f.box(x,y,z-.39,1.56,.058,.05,porcelain);
      for(const s of [-1,1])f.box(x+s*.836,y,z-.356,.123,.085,.13,yellow);
    }
    for(const offset of extractorOffsets){
      const u=x+offset;
      face('vent',u,.64,z+.411,.75,.806,0);
      face('coil',u,.64,z-.217,.68,.68);
      face('rating',u-.22,.983,z-.415,.114,.038);
      f.box(u,1.136,z,.684,.04,.734,0x56656a);
      face('vent',u,1.159,z,.637,.666,onTop);
      for(let j=0;j<7;j++){
        const k=u-.26+.086*j;
        f.box(k,1.175,z,.021,.024,.664,alloy,f.metal);
      }
      for(const zz of [z-.295,z+.295]) f.box(u,1.178,zz,.665,.024,.016,0xc0c5c4);
    }
    f.panel(x+.918,.825,z,.59,.14,label,Math.PI/2);
    for(let j=0;j<4;j++){
      f.box(x+.922,.593,z-.184+j*.084,.024,.104,.026,rand()>.23?0x4ae2b4:0xc8ae54,f.light);
    }
    for (let j=0;j<2;j++){
      const xx=x-.51+j*.93, inlet=.214;
      f.pipe([xx,inlet,3.73],[xx,inlet,4.07],.064, j?supply:0x227e99,f.enamel);
      f.pipe([xx,inlet,3.78],[xx,inlet,3.82],.091,alloy);
      f.pipe([xx,inlet,3.865],[xx,.374,3.865],.022,alloy);
      f.box(xx,.385,3.865,.235,.026,.052,j?yellow:0xb43c2d);
    }
  }
  for(const [z,color] of [[3.61,supply],[3.788,0x227e99]]) {
    f.pipe([-7,.172,z],[9.5,.172,z],.072,color,f.enamel);
    for(let j=-7;j<9;j+=.81){
      f.pipe([j,.172,z],[j+.062,.172,z],.086,alloy);
      f.box(j+.03,.054,z,.076,.112,.102,charcoal);
    }
  }
  return createExtractors(parent,banks,z,f.enamel);
}
const onTop = new Quaternion().setFromAxisAngle(new Vector3(1,0,0), -Math.PI/2);

function worksite(f) {
  const tape = sign(stencil('B  /  SERVICE AISLE',null,'#efeee1',864,96));
  f.panel(-5.66,.005,1.19,1.96,.249,tape,onTop);
  for(const x of [-5.12,2.808,8.4]){
    f.box(x,.007,-1.31,.04,.014,2.584,yellow);
    for(let j=0;j<6;j++) f.box(x+.098,.01,-.123-j*.443,.15,.02,.048,yellow,f.matte,.63);
  }
  for (const x of [-4.81,2.4,3.2,8.01]) {
    f.box(x,.012,.36,.124,.024,.24,0x28373e);
    f.pipe([x,.012,.36],[x,.73,.36],.045,0xdda22d,f.enamel);
    for(const y of [.46,.58]) f.pipe([x,y,.36],[x,y+.053,.36],.0465,0x293138);
  }
  // Shift handover: folded step, open field case with spares, tags and a cup.
  const x = 2.77;
  for(const a of [-1,1]) for(const b of [-1,1]){
    f.pipe([x+a*.205,.018,-.53+b*.194],[x+a*.134,.587,-.53+b*.101],.016,yellow);
    f.box(x+a*.205,.028,-.53+b*.194,.052,.056,.052,0x17242b);
  }
  f.body(x,.599,-.53,.383,.049,.32,yellow);
  for(let i=0;i<3;i++) f.box(x,.151+i*.157,-.355-i*.026,.369,.031,.088,alloy);
  const a=-4.17,b=3.239;
  f.body(a,.121,b,.631,.215,.44,0x2e3e42);
  f.box(a,.241,b,.604,.037,.411,0x172227);
  f.body(a,.407,b-.208,.625,.409,.055,0x293e46);
  f.box(a,.421,b-.174,.563,.338,.018,0x16242a);
  f.box(a+.18,.251,b,.13,.032,.345,0x977643);
  for(let j=0;j<4;j++){
    f.box(a-.222+j*.079,.258,b-.072,.05,.031,.147,0xb4b4a7);
    f.box(a-.222+j*.079,.263,b+.061,.043,.034,.127,j===2?yellow:0xb34930);
  }
  f.pipe([a+.53,0,b],[a+.53,.25,b],.063,0xb6b8ae);
  f.pipe([a+.53,.17,b],[a+.53,.232,b],.067,charcoal);
  f.box(a-.331,.007,b+.329,.249,.012,.16,0xdad7be,f.matte,.12);
  for(let i=0;i<6;i++)f.box(a-.352+i*.001,.014,b+.291+i*.014,.129,.002,.003,0x545755);
}

export function createArchitecture(scene, worn) {
  const panels=returnPanels(worn);
  const hall = fabricate(scene);
  hall.enamel.roughnessMap = worn;
  hall.metal.roughnessMap = worn;
  gantry(hall);
  leftWing(hall,panels.face);
  gallery(hall,panels);
  worksite(hall);
  hall.finish();
  panels.mount(scene);
  const foreground = new Group();
  const near = fabricate(foreground);
  near.enamel.roughnessMap = worn;
  const extractors=exchanger(near,panels.face,foreground);
  near.finish();
  panels.mount(foreground);
  // Like the ceiling, these tall closures belong only to interior shots.
  // A distant portrait dispatch camera can sit beyond both walls.
  const closure=new Group();
  const shell=fabricate(closure);
  returnGallery(shell);
  shell.finish();
  closure.traverse(node=>node.layers.set(2));
  const otherAisles=new Group();
  const far=fabricate(otherAisles);
  farRow(far,panels);
  far.finish();
  panels.mount(otherAisles);
  const exhaust=new Group();
  const back=fabricate(exhaust);
  rearPlant(back,panels.face);
  back.finish();
  panels.mount(exhaust);
  scene.add(foreground,closure,otherAisles,exhaust);
  return {foreground,otherAisles,exhaust,extractors,feed:panels.feed};
}

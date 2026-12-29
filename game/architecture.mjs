import { Group, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { fabricate, painted, seeded, stencil } from './fabrication.mjs';
import { frameWindows, westWall, windowSill } from './weather.mjs';

const alloy = 0x919fa6;
const charcoal = 0x172934;
const yellow = 0xf5b23d;
const teal = 0x34777c;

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

function leftWing(f) {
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
    f.pipe([u+.187,.96,dz-.375],[u+.187,.96,dz+.375],.036,alloy);
  }
  const exit = sign(stencil('EXIT  /  01','#076c55','#e5ffee',512,122),.9);
  f.panel(x+.23,2.71,1,1.28,.31,exit,Math.PI/2);
  for(let z=3;z<8;z+=1.6) {
    f.box(-7.3,1.68,z,.46,3.36,1.49,0x4f636d);
    f.box(-7.06,1.72,z,.045,2.94,1.24,0x112938);
    f.box(-7.02,1.72,z,.046,2.81,1.15,0x678a94);
    for(let j=0;j<4;j++)f.box(-7,1.145+.18*j,z,.021,.045,1.18,alloy);
  }
  f.panel(x+.14,1.69,-1.44,1.56,1.5,sign(stencil('01',null,'#273d45',320,288)),Math.PI/2);
  f.panel(x+.142,.826,-1.44,1.58,.229,sign(stencil('MIDCREEK',null,'#253f4b')),Math.PI/2);
  for(const z of [-.44,2.49]){
    f.pipe([-6.78,0,z],[-6.78,1.01,z],.06, yellow, f.enamel);
    for (const y of [.695,.855]) f.pipe([-6.78,y,z],[-6.78,y+.059,z],.064,charcoal);
    f.box(-6.78,.041,z,.217,.082,.217,0x33444c);
  }
}

function gallery(f) {
  f.box(10.84,3.05,1.4,.135,6.2,14.7,0x71818b);
  for(const x of [9.46,9.73]){
    f.pipe([x,2.91,-5.3],[x,2.91,8],.084,x<9.5?teal:0x8d5945);
    for(let j=-5;j<8;j++)f.pipe([x,2.91,j],[x,2.91,j+.054],.103,alloy);
  }
  const east=sign(stencil('C  /  03','#182b39','#fcfdf3',512,160));
  f.box(9.59,2.51,2.06,.082,.48,1.65,charcoal);
  f.panel(9.545,2.51,2.06,1.36,.31,east,-Math.PI/2);
  for (const x of [-9, 10, 13]) {
    for(let j=-4;j<8;j++){
      const z = j*.89;
      f.box(x,1.171,z,1.15,2.342,.852,0x4b5760);
      f.box(x-.58,1.125,z,.036,2.042,.78,0x111a22);
      for (let n=0;n<14;n++) {
        const y = .23+.134*n;
        f.box(x-.615,y,z,.076,.025,.693,0x53666d);
        f.box(x-.659,y+.032,z+.28,.01,.022,.061,j%3?0x509eaa:0xe6a341,f.light);
      }
    }
  }
}

function farRow(f) {
  const grille=painted(512,1024,(c,w,h)=>{
    c.fillStyle='#171e27';
    c.fillRect(0,0,w,h);
    for(let i=0;i<42;i++) {
      const y=i*24+7;
      c.fillStyle=i%4?'#303f48':'#57656a';c.fillRect(19,y,w-38,19);
      c.fillStyle='#091823';c.fillRect(24,y+2,w-48,9);
      for(let j=0;j<11;j++) {
        c.fillStyle=j===10?'#abb6b6':'#192429';
        c.fillRect(28+j*42,y+3,31,14);
        c.fillStyle=i%4===0?'#647679':'#40535c';
        c.fillRect(30+j*42,y+4,12,9);
      }
    }
  });
  const hardware=new MeshStandardMaterial({map:grille,bumpMap:grille,bumpScale:.001,
    roughness:.41,metalness:.4});
  const rand=seeded(1042);
  const rear=sign(stencil('C / NORTH','#122734','#f0f4f0',512,120),.21);
  f.box(0,3.1,13.8,23,6.4,.1,0x51616c,f.matte);
  // Close the return gallery above the cabinets as well. The camera looks
  // straight down this cross-aisle on the first turn of the bypass.
  f.box(1.1,3.96,7.94,17.7,3.81,.13,0x657481,f.matte);
  for(let j=-4;j<=6;j++){
    const x=1.59*j;
    f.box(x,3.17,7.85,1.51,1.79,.11,j%2?0x778688:0x727d83);
    f.box(x-.79,3.68,7.71,.081,2.84,.252,alloy,f.metal);
    f.box(x,2.685,7.764,1.34,.593,.078,0x1b2931,f.matte);
    for(let k=0;k<8;k++)f.box(x,2.461+.066*k,7.692,1.281,.026,.076,0x5f747c,f.metal);
  }
  for(const [y,z,color] of [[3.18,7.24,0x84524b],[3.43,7.38,teal]]) {
    f.pipe([-7.4,y,z],[9.72,y,z],.078,color,f.enamel);
    for(let j=-4;j<=6;j++)f.pipe([j*1.59,y,z],[j*1.59+.076,y,z],.089,alloy);
  }
  for(const z of [6.45,9.71,13.13]){
    for(let j=-10;j<13;j++){
      const x = j*.8+.4;
      f.box(x,1.08,z,.781,2.16,1.08,j%4?0x53616a:0x697880);
      f.box(x,1.1,z+.555,.706,1.98,.068,0x1c3344);
      f.panel(x,1.095,z-.546,.705,1.964,hardware,Math.PI);
      f.box(x,2.162,z,.64,.028,.39,charcoal);
      for(let n=0;n<6;n++)f.box(x-.255+n*.102,2.179,z,.064,.011,.323,0x293b45);
      if(z===6.45) {
        for(let u=0;u<10;u++) {
          const y=.226+u*.186;
          f.box(x+.264,y,z-.555,.024,.026,.014,rand()>.29?0x6fdcfb:0xedaa37,f.light);
          if(u%2===0)f.box(x,y+.069,z-.564,.591,.017,.017,0x697987, f.metal);
        }
        f.box(x+.329,1.036,z-.562,.02,.206,.031,alloy);
        f.box(x,2.099,z-.557,.5,.097,.01,charcoal);
        if(j%3===0)f.panel(x,2.099,z-.566,.464,.081,rear,Math.PI);
        if(j%2===0) {
          for(let i=0;i<6;i++) {
            const y=1.885-i*.221;
            f.cable([[x-.264,y,z-.553],[x-.25,y-.088,z-.632],[x+.036,y-.198-rand()*.27,z-.691],
              [x+.18,y-.145,z-.656],[x+.236,y-.039,z-.549]],.009,
              [0x309fa9,0x9b7143,0x366f8c][i%3]);
          }
        }
      }
    }
  }
}

function rearPlant(f) {
  const cable=[0x3d5b6c,0x2a6a71,0x695849,0x315d79];
  const warning=sign(stencil('B / EXHAUST','#142333','#faf5e1',512,115));
  for(let j=-6;j<10;j++) {
    if(j===3)continue;
    const x=j*.8+.4, z=-1.132;
    f.box(x,1.08,z,.731,2.06,.051,0x101d25);
    for(let n=0;n<17;n++) {
      const y=.202+n*.109;
      f.box(x,y,z-.031,.619,.102,.037,0x273944);
      for(const side of [-1,1]) {
        f.box(x+side*.19,y,z-.056,.128,.065,.023,0x121d25);
        f.box(x+side*.176,y,z-.073,.02,.015,.014,side>0?0xfbb95d:0x64c9d4,f.light);
      }
    }
    for(let i=0;i<6;i++) {
      const u=x-.07+.025*i;
      f.cable([[u,.104,z-.12],[u+.015,.8,z-.142],[u,1.53,z-.122],[u,2.12,z-.116],
        [u,2.355,z+.04],[u,2.188,z+.23]],.012,cable[i%4],12);
    }
    for(const y of [.37,.93,1.58,2.04]) f.box(x,y,z-.123,.183,.037,.066,blackCable);
    if(j%3===0)f.panel(x,1.845,z-.16,.485,.111,warning,Math.PI);
  }
}
const blackCable=0x10191c;

function exchanger(f) {
  const rand = seeded(457);
  const vents = painted(256,512,(c,w,h)=>{
    c.fillStyle='#121c21';c.fillRect(0,0,w,h);
    for(let i=0;i<h;i+=14){
      c.fillStyle='#67737a';c.fillRect(0,i,w,3);
      c.fillStyle='#39464d';c.fillRect(0,i+3,w,4);
    }
  });
  const intake = new MeshStandardMaterial({map:vents,bumpMap:vents,bumpScale:.002,roughness:.56,metalness:.5});
  const label = sign(stencil('CDU  /  RETURN', '#27464e','#eef3ed',512,96));
  for(const i of [-7,-4,0,4,7]) {
    const x = i+.21;
    const z = 4.4;
    f.box(x,.07,z,1.74,.14,.77,0x20323b);
    f.body(x,.61,z,1.81,1.073,.81,0xb4c1bf);
    for(const u of [x-.435,x+.435]){
      f.panel(u,.64,z+.411,.75,.806,intake);
      f.panel(u,.64,z-.411,.75,.806,intake,Math.PI);
      f.box(u,1.136,z,.684,.04,.734,0x56656a);
      f.panel(u,1.159,z,.637,.666,intake,onTop);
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
      const xx=x-.51+j*.93;
      f.pipe([xx,.23,3.73],[xx,.23,4.07],.064, j?teal:0x447187,f.enamel);
      f.pipe([xx,.23,3.78],[xx,.23,3.82],.091,alloy);
      f.pipe([xx,.23,3.865],[xx,.374,3.865],.022,alloy);
      f.box(xx,.385,3.865,.235,.026,.052,j?yellow:0xb43c2d);
    }
  }
  for(const [z,color] of [[3.61,teal],[3.788,0x3a6e82]]) {
    f.pipe([-7,.172,z],[9.5,.172,z],.072,color,f.enamel);
    for(let j=-7;j<9;j+=.81){
      f.pipe([j,.172,z],[j+.062,.172,z],.086,alloy);
      f.box(j+.03,.054,z,.076,.112,.102,charcoal);
    }
  }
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
  const hall = fabricate(scene);
  hall.enamel.roughnessMap = worn;
  hall.metal.roughnessMap = worn;
  gantry(hall);
  leftWing(hall);
  gallery(hall);
  worksite(hall);
  hall.finish();
  const foreground = new Group();
  const near = fabricate(foreground);
  near.enamel.roughnessMap = worn;
  exchanger(near);
  near.finish();
  const otherAisles=new Group();
  const far=fabricate(otherAisles);
  farRow(far);
  far.finish();
  const exhaust=new Group();
  const back=fabricate(exhaust);
  rearPlant(back);
  back.finish();
  scene.add(foreground,otherAisles,exhaust);
  return {foreground,otherAisles,exhaust};
}

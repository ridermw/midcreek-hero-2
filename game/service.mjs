import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { loopFlow } from './cascade.mjs';

const ink='#142433', rubber='#202c35', steel='#8196a3', alloy='#c3d1d7', white='#e3e9e7';
const gold='#ffb622', teal='#099c99', deep='#23526a', red='#ce382a', brass='#d09550';
const pi=Math.PI, up=new THREE.Vector3(0,1,0);

// All the screen printing, including curved vessel labels, shares one sheet.
function makePrints() {
  const sheet=document.createElement('canvas');
  sheet.width=2048;
  sheet.height=1024;
  const c=sheet.getContext('2d');
  const tiles=new Map();
  let slot=0;
  function stamp(key,bg,draw,wide=false) {
    if (wide && slot%8===7) slot++;
    const x=slot%8*256+4, y=Math.floor(slot/8)*128+4, w=wide?504:248;
    slot+=wide?2:1;
    c.save();
    c.fillStyle=bg;
    c.fillRect(x-4,y-4,w+8,128);
    c.translate(x,y);
    c.scale(w/100,1.2);
    draw();
    c.restore();
    tiles.set(key,[x/sheet.width,1-(y+120)/sheet.height,w/sheet.width,120/sheet.height]);
  }
  function type(s,x,y,w,h,color) {
    c.fillStyle=color;
    c.font='900 100px Arial, sans-serif';
    const m=c.measureText(s);
    c.save();
    c.translate(x,y);
    c.scale(w/m.width,h/m.actualBoundingBoxAscent);
    c.fillText(s,0,m.actualBoundingBoxAscent);
    c.restore();
  }
  function path(points,color,width=0) {
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    if (width) {
      c.strokeStyle=color;
      c.lineWidth=width;
      c.stroke();
    } else {
      c.fillStyle=color;
      c.fill();
    }
  }
  function arc(x,y,r,a,b,color,width) {
    c.beginPath();
    c.arc(x,y,r,a,b);
    c.strokeStyle=color;
    c.lineWidth=width;
    c.stroke();
  }
  function bars(x,y,w,h) {
    c.fillStyle=ink;
    for (let i=0;i<35;i++) c.fillRect(x+i*w/35,y,(i%3===0?.3:.72)*w/35,h);
  }
  stamp('dial',white,()=>{
    arc(50,50,42,.75*pi,1.15*pi,red,6);
    arc(50,50,42,1.15*pi,1.8*pi,teal,6);
    arc(50,50,42,1.8*pi,2.25*pi,gold,6);
    for (let i=0;i<=30;i++) {
      c.save();
      c.translate(50,50);
      c.rotate((i/20+.25)*pi);
      c.fillStyle=ink;
      c.fillRect(33,0,i%5===0?-11:4,i%5===0?2.8:1.5);
      c.restore();
    }
    type('bar',37,65,26,10,ink);
  });
  stamp('tap',ink,()=>{
    for (let i=0;i<4;i++) arc(30,50,11+i*13,-.68,.68,'#cef2fa',5);
  });
  stamp('clock',white,()=>{
    for (let i=0;i<60;i++) {
      c.save();
      c.translate(50,50);
      c.rotate(i*pi/30);
      c.fillStyle=ink;
      c.fillRect(44,0,i%5===0?-9:-3,i%5===0?3:1);
      c.restore();
    }
    path([[75,44],[50,50],[32,19]],ink,4);
    path([[46,44],[63,80]],red,1.6);
  });
  stamp('hazard',white,()=>{
    path([[50,1],[100,94],[0,94]],ink);
    path([[50,10],[92,89],[8,89]],gold);
    path([[55,25],[37,60],[50,56],[43,84],[66,45],[51,50],[63,25]],ink);
  });
  stamp('wash','#007856',()=>{
    c.fillStyle=white;
    c.fillRect(40,8,20,50);
    c.fillRect(25,23,50,20);
    type('EYE WASH',5,72,90,18,white);
  });
  stamp('permit',white,()=>{
    c.fillStyle=gold;
    c.fillRect(0,0,100,26);
    type('CAUTION',9,7,82,13,ink);
    c.fillStyle=steel;
    for (let i=0;i<5;i++) c.fillRect(9,37+i*7,i%2===0?75:60,3);
    bars(9,79,58,13);
  });
  stamp('agent',white,()=>{
    type('IG-541',7,12,86,14,ink);
    type('200 BAR',11,37,78,10,red);
    bars(10,75,80,17);
    c.fillStyle=steel;
    c.fillRect(9,57,82,5);
  });
  stamp('note','#f4efd5',()=>{
    c.fillStyle='#d4e6e9';
    c.fillRect(5,5,90,74);
    arc(78,25,8,0,2*pi,gold,13);
    path([[5,76],[33,29],[49,50],[59,41],[95,78]],deep);
    path([[22,49],[33,29],[43,43],[33,40]],white);
    path([[5,59],[45,70],[95,58],[95,80],[5,80]],teal);
    type('LAKE DAY',19,85,62,9,ink);
  });
  stamp('flow',teal,()=>{
    type('CHW',8,24,47,52,white);
    path([[61,41],[79,41],[79,21],[96,50],[79,79],[79,59],[61,59]],white);
  });
  stamp('return',deep,()=>{
    type('RETURN',31,24,62,52,white);
    path([[25,41],[18,41],[18,21],[3,50],[18,79],[18,59],[25,59]],gold);
  });
  stamp('ppe',ink,()=>{
    type('PPE',5,21,21,58,gold);
    type('LOCKERS',31,21,64,58,white);
  },true);
  stamp('crew',ink,()=>{
    type('CREW ENTRY',5,22,72,56,white);
    path([[82,43],[90,43],[90,25],[97,50],[90,75],[90,57],[82,57]],gold);
  },true);
  stamp('coolant',deep,()=>{
    type('BUFFER',8,13,76,28,white);
    type('CHW 02',8,55,85,34,'#72fff4');
  },true);
  stamp('temp',ink,()=>{
    type('6.8 °C',8,12,84,42,'#5affd1');
    c.fillStyle='#60ddcb';
    for (let i=0;i<10;i++) c.fillRect(8+i*8.5,72,5.5,15);
  });
  const map=new THREE.CanvasTexture(sheet);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  function apply(g,key,bg=ink,fg=white) {
    if (!tiles.has(key)) stamp(key,bg,()=>type(key,7,22,86,56,fg),key.length>8);
    const [u,v,w,h]=tiles.get(key);
    const uv=g.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,u+uv.getX(i)*w,v+uv.getY(i)*h);
    return g;
  }
  return {map,apply};
}

function finishes(prints) {
  const grain=new Uint8Array(256*256*4);
  let seed=371;
  for (let i=0;i<grain.length;i+=4) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    grain[i+1]=165+(seed>>>26)+(i%124<4?25:0);
  }
  const grainMap=new THREE.DataTexture(grain,256,256);
  grainMap.magFilter=THREE.LinearFilter;
  grainMap.minFilter=THREE.LinearMipmapLinearFilter;
  grainMap.generateMipmaps=true;
  grainMap.needsUpdate=true;
  const pbr=(metalness,roughness,map=null)=>new THREE.MeshStandardMaterial({
    vertexColors:true,metalness,roughness,map,roughnessMap:map?null:grainMap,
  });
  return {
    paint:pbr(.23,.56), metal:pbr(.73,.41), matte:pbr(.04,.94), print:pbr(.08,.61,prints.map),
    lit:new THREE.MeshBasicMaterial({ vertexColors:true,toneMapped:false }),
    shade:new THREE.MeshBasicMaterial({ vertexColors:true,transparent:true,depthWrite:false,toneMapped:false }),
  };
}

// Work in metres out from the service wall. Bake static parts into one indexed
// mesh per finish per station, so the camera can still cull adjoining stations.
function station(scene,name,x,materials,prints) {
  const root=new THREE.Group(), batches=new Map(), tint=new THREE.Color();
  root.position.set(x,0,-5.35);
  root.name=name;
  scene.add(root);
  function add(g,color,x,y,z,finish='paint',opacity=1) {
    if (!batches.has(finish)) batches.set(finish,{p:[],n:[],uv:[],c:[],index:[]});
    const b=batches.get(finish), start=b.p.length/3;
    const {position:p,normal:n,uv}=g.attributes;
    tint.set(color);
    for (let i=0;i<p.count;i++) {
      const h=p.getY(i)+y, d=p.getZ(i)+z;
      b.p.push(p.getX(i)+x,h,d);
      b.n.push(n.getX(i),n.getY(i),n.getZ(i));
      const u=uv.getX(i), v=uv.getY(i);
      b.uv.push(u,v);
      const ao=finish==='lit'||finish==='shade'?1:1-.33*Math.max(0,1-h*3)-.18*Math.max(0,1-d*3);
      b.c.push(tint.r*ao,tint.g*ao,tint.b*ao);
      if (finish==='shade') b.c.push(opacity*(1-(2*u-1)**4)*(1-(2*v-1)**4));
    }
    for (let i=0;i<(g.index?.count??p.count);i++) b.index.push(start+(g.index?g.index.getX(i):i));
  }
  function bake() {
    for (const [finish,b] of batches) {
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));
      g.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2));
      g.setAttribute('color',new THREE.Float32BufferAttribute(b.c,finish==='shade'?4:3));
      g.setIndex(b.index);
      const mesh=new THREE.Mesh(g,materials[finish]);
      mesh.name=name+' / '+finish;
      mesh.castShadow=finish==='paint'||finish==='metal'||finish==='matte';
      mesh.receiveShadow=finish!=='lit'&&finish!=='shade';
      root.add(mesh);
    }
    batches.clear();
  }
  function moving(g,color,x,y,z) {
    const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color,toneMapped:false}));
    m.position.set(x,y,z);
    root.add(m);
    return m;
  }
  function box(color,x,y,z,w,h,d,bevel=0,finish='paint',angle=0) {
    const g=bevel?new RoundedBoxGeometry(w,h,d,1,bevel):new THREE.BoxGeometry(w,h,d);
    if (angle) g.rotateZ(angle);
    add(g,color,x,y,z,finish);
  }
  function cyl(color,x,y,z,r,h,finish='metal',sides=16) {
    add(new THREE.CylinderGeometry(r,r,h,sides),color,x,y,z,finish);
  }
  function disc(color,x,y,z,r,h,finish='metal',sides=16) {
    add(new THREE.CylinderGeometry(r,r,h,sides).rotateX(pi/2),color,x,y,z,finish);
  }
  function rod(color,r,a,b,finish='metal',sides=10) {
    const mid=new THREE.Vector3(...a).lerp(new THREE.Vector3(...b),.5);
    const axis=new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const g=new THREE.CylinderGeometry(r,r,axis.length(),sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,axis.normalize()));
    add(g,color,mid.x,mid.y,mid.z,finish);
  }
  function hose(color,r,path,finish='matte') {
    const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p)));
    add(new THREE.TubeGeometry(curve,path.length*4,r,8),color,0,0,0,finish);
  }
  function pipe(color,r,path,finish='paint') {
    const pts=path.map(p=>new THREE.Vector3(...p));
    let start=pts[0];
    for (let i=1;i<pts.length-1;i++) {
      const corner=pts[i];
      const bend=Math.min(1.85*r,corner.distanceTo(pts[i-1])*.45,corner.distanceTo(pts[i+1])*.45);
      const a=corner.clone().lerp(pts[i-1],bend/corner.distanceTo(pts[i-1]));
      const b=corner.clone().lerp(pts[i+1],bend/corner.distanceTo(pts[i+1]));
      rod(color,r,start.toArray(),a.toArray(),finish,16);
      add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a,corner,b),6,r,16),color,0,0,0,finish);
      start=b;
    }
    rod(color,r,start.toArray(),pts.at(-1).toArray(),finish,16);
  }
  function lathe(color,x,y,z,profile,finish='paint',sides=24) {
    add(new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),sides),color,x,y,z,finish);
  }
  function sign(key,x,y,z,w,h,bg,fg,angle=0) {
    const g=new THREE.PlaneGeometry(w,h).rotateZ(angle);
    add(prints.apply(g,key,bg,fg),0xffffff,x,y,z,'print');
  }
  function wrap(key,x,y,z,r,w,h,bg,fg) {
    const g=new THREE.CylinderGeometry(r,r,h,20,1,true,-w/(2*r),w/r);
    add(prints.apply(g,key,bg,fg),0xffffff,x,y,z,'print');
  }
  function face(key,x,y,z,r) {
    add(prints.apply(new THREE.CircleGeometry(r,32),key),0xffffff,x,y,z,'print');
  }
  function shade(x,y,z,w,h,opacity=.65,horizontal=false) {
    const g=new THREE.PlaneGeometry(w,h,8,8);
    if (horizontal) g.rotateX(-pi/2);
    add(g,'#0c1b26',x,y,z,'shade',opacity);
  }
  function floor(x,z,w,d,opacity) { shade(x,.006,z,w,d,opacity,true); }
  function dial(x,y,z,r,angle) {
    disc(rubber,x,y,z,r*1.12,r*.5,'matte',24);
    disc(alloy,x,y,z+r*.25,r*1.06,r*.24,'metal',24);
    face('dial',x,y,z+r*.39,r*.91);
    disc(ink,x,y,z+r*.46,r*.12,r*.09,'paint',10);
    const arm=new THREE.BoxGeometry(r*.067,r*.94,r*.034).translate(0,r*.26,0);
    if (angle===undefined) return moving(arm,ink,x,y,z+r*.425);
    add(arm.rotateZ(angle),ink,x,y,z+r*.425,'matte');
  }
  function chips(x,y,z,w,h,n=12) {
    for (let i=0;i<n;i++) {
      const size=.01+.03*(1+Math.sin(i*29))*.5;
      const g=new THREE.PlaneGeometry(size,.002+i%4*.001).rotateZ(.6*Math.cos(i*13));
      add(g,i%3===0?alloy:steel,x+w*.5*Math.sin(i*14),y+h*.5*Math.cos(i*17),z,'matte');
    }
  }
  return {add,bake,moving,box,cyl,disc,rod,hose,pipe,lathe,sign,wrap,face,shade,floor,dial,chips};
}

function bollard(s,x,z) {
  s.floor(x,z,.36,.38);
  s.box(steel,x,.028,z,.208,.056,.208,.01,'metal');
  s.cyl(gold,x,.40,z,.066,.72,'paint');
  for (const y of [.55,.68]) s.cyl(rubber,x,y,z,.067,.06,'matte');
  s.cyl(alloy,x,.759,z,.066,.018);
  for (const side of [-1,1]) s.cyl(rubber,x+side*.076,.061,z+.076,.013,.014,'metal',6);
}

function vest(s,x,color) {
  const {box,rod,hose,add}=s;
  rod(steel,.014,[x-.32,1.677,.35],[x+.32,1.677,.35]);
  hose(alloy,.008,[[x,1.529,.39],[x,1.61,.39],[x,1.702,.37],[x,1.695,.32],[x,1.65,.315]],'metal');
  box(ink,x,1.463,.38,.356,.024,.025,.006);
  // Each pair is the inside and outside edge of a vest panel at a given height.
  const seams=[
    [0,.007,.237],[.112,.006,.233],[.166,.006,.235],[.212,.006,.231],
    [.266,.006,.228],[.393,.006,.221],[.485,.048,.187],[.583,.092,.195],[.63,.075,.143],
  ];
  for (const side of [-1,1]) {
    rod(rubber,.016,[x,1.571,.39],[x+side*.21,1.463,.39],'matte');
    for (let j=1;j<seams.length;j++) {
      const tape=j===2||j===4;
      for (const stripe of j>=5?[false,true]:[false]) {
        const g=new THREE.PlaneGeometry(1,1,10,1), {position,uv}=g.attributes;
        for (let i=0;i<position.count;i++) {
          const [height,inside,outside]=seams[j-1+uv.getY(i)];
          const t=side===1?uv.getX(i):1-uv.getX(i);
          const a=stripe?.102+t*.041:inside+(outside-inside)*t;
          const fold=.014*Math.sin(75*a+height*2+side)+.012*Math.cos(40*a-height*3);
          position.setXYZ(i,side*a,height-.015*Math.sin(22*a+side),fold-a*a+.04+(stripe?.007:0));
        }
        g.computeVertexNormals();
        add(g,tape||stripe?white:color,x,.915,.477,'matte');
      }
    }
  }
  box(rubber,x,1.104,.502,.016,.393,.013,0,'matte');
  box(alloy,x,1.296,.53,.021,.04,.009,0,'metal');
  box(ink,x+.071,1.256,.557,.078,.063,.009,.004);
  box(white,x+.071,1.261,.563,.056,.007,.004);
}

function lockers(s) {
  const {box,cyl,disc,rod,lathe,sign,shade}=s;
  shade(1.16,1.21,.012,2.38,2.42,.74);
  s.floor(1.16,.45,2.35,.90);
  box(ink,1.16,1.16,.131,2.086,2.06,.182,.027);
  box(steel,1.16,.086,.336,2,.172,.535,.016);
  for (const y of [.202,1.77,2.107]) box(alloy,1.16,y,.392,2.09,.056,.603,.01,'metal');
  for (let i=0;i<=3;i++) box(steel,.14+.68*i,1.16,.39,.038,1.88,.59,.008);
  box(deep,1.16,2.20,.381,2.095,.158,.61,.012);
  sign('ppe',1.16,2.20,.69,1.12,.14);
  for (let i=0;i<3;i++) {
    const x=.48+i*.68, hue=[gold,'#3786bc',white][i];
    sign(['JO','MAX','03'][i],x,1.717,.691,.2,.08);
    shade(x,1.804,.424,.43,.47,.8,true);
    lathe(hue,x,1.811,.424,[[0,0],[.152,0],[.149,.033],[.139,.091],[.114,.133],[.072,.153],[0,.166]]);
    s.add(new THREE.CylinderGeometry(.158,.16,.015,24).scale(1,1,1.16),hue,x,1.816,.456);
    box(hue,x,1.958,.425,.051,.052,.20,.022);
    box(white,x,1.867,.576,.075,.021,.006);
    if (i===2) continue;
    vest(s,x,i?'#d0e440':'#ff6526');
    for (const side of [-1,1]) {
      const u=x+side*.087;
      shade(u,.233,.433,.246,.46,.78,true);
      box('#815e41',u,.25,.46,.147,.043,.302,.018,'matte');
      box('#393735',u,.303,.46,.142,.108,.30,.035,'matte');
      box(rubber,u,.365,.407,.143,.16,.156,.026,'matte');
      for (let j=0;j<3;j++) box('#bc955e',u,.356+.025*j,.488,.099,.009,.01,0,'matte',side*.12);
    }
  }
  box('#8299ac',1.84,.981,.637,.633,1.487,.077,.016);
  for (const y of [.35,1.48]) for (let j=0;j<5;j++) {
    box(ink,1.84,y+j*.03,.678,.355,.014,.009);
    box(alloy,1.84,y+j*.03+.009,.687,.36,.009,.016,0,'metal');
  }
  box(ink,1.609,.915,.679,.084,.216,.032,.012);
  box(alloy,1.609,.922,.705,.024,.142,.032,.009,'metal');
  sign('note',1.93,1.257,.68,.22,.244,undefined,undefined,.104);
  disc(red,1.963,1.357,.689,.021,.013,'paint');
  s.chips(1.624,.837,.68,.145,.16,7);
  for (const x of [.215,1.276]) {
    for (const z of [.838,1.093]) box(steel,x,.195,z,.053,.39,.052,.006,'metal');
    box(ink,x,.392,.962,.082,.045,.355);
  }
  s.floor(.76,.978,1.59,.73,.47);
  for (let i=0;i<3;i++) box(i===1?'#c08b54':'#d6a368',.76,.44,.837+i*.124,1.366,.067,.111,.011,'matte');
  cyl(deep,1.214,.57,.915,.045,.192,'paint');
  cyl(rubber,1.214,.676,.915,.05,.032,'matte');
  cyl(alloy,1.214,.491,.915,.046,.035);
  rod(alloy,.009,[1.25,.628,.915],[1.31,.628,.915]);
  rod(alloy,.009,[1.31,.628,.915],[1.31,.561,.915]);
  rod(alloy,.009,[1.31,.561,.915],[1.25,.561,.915]);
}

function dispatchCart(s) {
  const {box,rod,disc}=s;
  s.floor(1.856,1.44,.96,.94,.62);
  for (const x of [1.552,2.16]) for (const z of [1.251,1.635]) {
    s.floor(x,z,.219,.208,.72);
    disc(rubber,x,.066,z,.066,.055,'matte');
    disc(alloy,x,.066,z+.03,.037,.014);
    disc(ink,x,.066,z+.04,.017,.014);
    box(steel,x,.144,z,.071,.14,.051,0,'metal');
    s.cyl(alloy,x,.528,z,.02,.684);
  }
  for (const y of [.204,.52,.805]) {
    box(ink,1.856,y,1.443,.751,.079,.508,.018);
    box(steel,1.856,y+.047,1.443,.756,.025,.514,.009,'metal');
  }
  box(gold,1.856,.824,1.71,.74,.085,.028,.008);
  s.sign('DISPATCH',1.856,.824,1.728,.372,.086,gold,ink);
  box(deep,1.842,.352,1.402,.55,.172,.346,.014);
  for (const x of [1.642,2.042]) box(alloy,x,.406,1.583,.061,.063,.012,0,'metal');
  box(gold,1.819,.645,1.415,.561,.109,.312,.017);
  s.pipe(steel,.019,[[2.16,.84,1.251],[2.236,1,1.251],[2.236,1,1.635],[2.16,.84,1.635]],'metal');
  rod(rubber,.026,[2.236,1,1.29],[2.236,1,1.60],'matte');
  for (let i=0;i<4;i++) s.add(new THREE.TorusGeometry(.125,.014,6,20).rotateX(pi/2),teal,1.721,.879+.028*i,1.429,'matte');
  box(rubber,2.025,.961,1.344,.161,.196,.116,.02,'matte');
  s.cyl(ink,2.075,1.14,1.359,.009,.179);
  box('#8ddfc4',2.025,1.012,1.405,.093,.035,.004,0,'lit');
  for (let i=0;i<4;i++) box(steel,2.025,.915+i*.012,1.404,.081,.005,.004);
}

function entrance(s) {
  const {box,rod,sign,shade}=s;
  const x=-1.268;
  shade(x,1.364,.012,2.15,2.726,.78);
  s.floor(x,.899,2.125,1.784,.6);
  box(steel,x,1.199,.104,1.81,2.39,.196,.027,'metal');
  box(ink,x,1.144,.22,1.713,2.287,.105,.012);
  for (const side of [-1,1]) {
    const u=x+side*.421;
    box('#57788e',u,1.127,.258,.826,2.218,.092,.021);
    box(ink,u,1.654,.309,.479,.843,.053,.025,'matte');
    box(alloy,u,1.654,.337,.448,.812,.025,.012,'metal');
    box('#27708a',u,1.654,.346,.413,.779,.017,.009,'metal');
    box('#8ed8e5',u,2.023,.355,.392,.013,.004);
    for (const y of [.229,1.079,1.966]) {
      s.cyl(alloy,u+side*.417,y,.296,.023,.164);
      s.cyl(ink,u+side*.417,y,.296,.024,.014);
    }
    box(alloy,u,.154,.31,.787,.245,.016,.006,'metal');
    s.chips(u,.097,.32,.62,.11,9);
    for (const dx of [-.3,.3]) box(ink,u+dx,1.049,.36,.086,.129,.114,.011);
    box(rubber,u,1.049,.422,.666,.086,.055,.01,'matte');
    sign('PUSH',u,1.049,.453,.183,.064,gold,ink);
    box(alloy,u+side*.177,2.166,.342,.303,.078,.075,.009,'metal');
    rod(steel,.015,[u,2.14,.39],[u-side*.237,2.244,.31]);
  }
  box(alloy,x,.023,.349,1.758,.046,.243,.006,'metal');
  box('#263844',x,.022,1.066,1.762,.032,1.194,.012,'matte');
  for (let i=0;i<31;i++) box('#435660',x,.039,.51+i*.037,1.704,.008,.017,0,'matte');
  for (const side of [-1,1]) box(gold,x+side*.855,.04,1.066,.026,.01,1.156);
  box(ink,x,2.526,.142,1.807,.281,.212,.018);
  sign('crew',x,2.526,.252,1.796,.259);
  box(ink,x,2.724,.216,1.925,.1,.412,.014);
  box('#e2f9ff',x,2.698,.426,1.773,.041,.012,.005,'lit');
  s.pipe(steel,.021,[[-.124,1.24,.052],[-.124,2.717,.052],[x,2.717,.052]],'metal');
  box(steel,-.128,1.288,.165,.216,.39,.247,.014,'metal');
  box(rubber,-.128,1.285,.316,.206,.345,.099,.022,'matte');
  sign('tap',-.128,1.29,.368,.157,.158);
  sign('BADGE',-.128,1.161,.368,.182,.056);
  const access=s.moving(new THREE.BoxGeometry(.146,.021,.012),'#5effbb',-.128,1.418,.37);
  s.disc(ink,.497,2.687,.074,.223,.133,'paint',32);
  s.disc(alloy,.497,2.687,.141,.213,.032,'metal',32);
  s.face('clock',.497,2.687,.158,.19);
  lockers(s);
  dispatchCart(s);
  bollard(s,-2.158,1.722);
  return access;
}

function wheel(s,x,y,z,r,color=gold) {
  s.disc(brass,x,y,z-r*.89,r*.32,1.9*r);
  s.add(new THREE.TorusGeometry(r,r*.126,7,24),color,x,y,z);
  for (let i=0;i<3;i++) {
    const a=i*pi/3;
    s.rod(color,r*.074,[x-r*Math.cos(a),y-r*Math.sin(a),z],[x+r*Math.cos(a),y+r*Math.sin(a),z],'paint',6);
  }
  s.disc(color,x,y,z,r*.29,r*.3,'paint');
  s.disc(steel,x,y,z+r*.18,r*.18,r*.12,'metal',6);
}

function bufferTank(s) {
  const {box,cyl,disc,rod,pipe,lathe}=s;
  const x=-1.279, z=.941;
  s.floor(x,z,1.937,1.842,.81);
  s.shade(x,1.453,.012,1.835,2.884,.65);
  box(steel,x,.081,z,1.607,.162,1.485,.027,'metal');
  box(ink,x,.168,z,1.504,.024,1.396,.011,'matte');
  for (const i of [-1,1]) for (const j of [-1,1]) {
    box(steel,x+i*.366,.395,z+j*.363,.108,.444,.108,.011,'metal');
    box(alloy,x+i*.366,.199,z+j*.363,.219,.045,.219,.006,'metal');
    cyl(ink,x+i*.661,.193,z+j*.62,.031,.036,'metal',6);
  }
  lathe(white,x,0,z,[
    [0,.302],[.2,.328],[.386,.38],[.54,.471],[.591,.531],[.606,.598],
    [.606,2.216],[.593,2.288],[.549,2.359],[.461,2.422],[.306,2.479],[.15,2.497],[0,2.5],
  ],'paint',48);
  for (const y of [.627,2.179]) {
    cyl(ink,x,y,z,.61,.062,'matte',48);
    cyl(alloy,x,y,z,.617,.046,'metal',48);
    box(steel,x,y,z+.623,.159,.068,.044,.009,'metal');
    for (const dx of [-.056,.056]) disc(ink,x+dx,y,z+.65,.012,.016,'metal',6);
  }
  cyl(teal,x,1.846,z,.612,.469,'paint',48);
  s.wrap('coolant',x,1.846,z,.619,.922,.468);
  for (const y of [1.563,2.128]) cyl(teal,x,y,z,.61,.023,'paint',48);
  cyl(deep,x,2.502,z,.331,.085,'paint',32);
  cyl(alloy,x,2.557,z,.353,.044,'metal',32);
  for (let i=0;i<12;i++) cyl(ink,x+Math.sin(i*pi/6)*.296,2.593,z+Math.cos(i*pi/6)*.296,.016,.031,'metal',6);
  pipe(deep,.091,[[x,2.57,z],[x,3.19,z],[x,3.19,.4]]);
  cyl(alloy,x,2.684,z,.113,.066);
  cyl(brass,x+.184,2.65,z+.026,.045,.174);
  wheel(s,x+.184,2.707,z+.181,.081,red);
  pipe(teal,.078,[[-2.113,.123,z],[-2.113,1.079,z],[-1.835,1.079,z]]);
  for (const y of [.16,.29,.811]) cyl(alloy,-2.113,y,z,.106,.049);
  wheel(s,-2.113,.607,z+.241,.126);
  box(steel,-2.113,.077,z,.283,.154,.318,.009,'metal');
  const sightX=x-.293;
  for (const y of [.779,1.509]) {
    rod(brass,.034,[sightX,y,z+.48],[sightX,y,z+.674]);
    cyl(alloy,sightX,y,z+.656,.067,.069);
  }
  box(steel,sightX,1.144,z+.634,.121,.739,.076,.014,'metal');
  box(ink,sightX,1.144,z+.674,.084,.658,.018,.008,'matte');
  const level=s.moving(new THREE.BoxGeometry(.048,.627,.014).translate(0,.3135,0),'#43eedf',sightX, .83,z+.689);
  for (let i=0;i<=20;i++) box(white,sightX+.041,.834+.031*i,z+.701,i%5===0?.062:.025,.005,.01);
  const needle=s.dial(x+.069,1.188,z+.637,.168);
  disc(steel,x+.07,.828,z+.622,.056,.062);
  wheel(s,x+.07,.828,z+.742,.075);
  box(alloy,x+.333,.947,z+.53,.175,.224,.09,.006,'metal');
  s.sign('permit',x+.333,.947,z+.58,.155,.203);
  s.chips(x,.099,z+.746,1.397,.09,15);
  return {level,needle};
}

function header(s) {
  const {rod,pipe,box}=s;
  for (const x of [-1.769,-.443,.876,1.708]) {
    box(steel,x,2.899,.071,.091,1.16,.132,.006,'metal');
    for (const y of [2.393,3.392]) s.disc(ink,x,y,.147,.018,.026,'metal',6);
  }
  for (const supply of [true,false]) {
    const y=supply?2.767:3.19, z=supply?.64:.4, hue=supply?teal:deep;
    const end=supply?[[1.785,y,z],[1.785,y,.01]]:[[2.05,y,z],[2.05,.587,z],[2.05,.587,.908],[1.852,.587,.908]];
    pipe(hue,.112,[[-2.114,y,.01],[-2.114,y,z],...end]);
    for (const x of [-1.769,-.443,.876,1.514]) {
      box(steel,x,y,z*.47,.051,.105,z*.82,0,'metal');
      for (const [r,w,tint] of [[.132,.099,rubber],[.14,.065,alloy]]) {
        rod(tint,r,[x-w*.5,y,z],[x+w*.5,y,z],'metal',20);
      }
      box(alloy,x,y+.139,z,.056,.05,.084,.005,'metal');
    }
    box(hue,.217,y,z+.111,.785,.184,.045,.006);
    s.sign(supply?'flow':'return',.217,y,z+.137,.779,.178);
  }
  for (const y of [1.18,2.273,2.903]) s.cyl(alloy,2.05,y,.4,.133,.075);
}

function filterBank(s) {
  const {box,cyl,pipe}=s;
  s.shade(.85,1.135,.012,2.963,2.265,.56);
  s.floor(.869,.948,2.913,1.789,.81);
  box(deep,.87,.075,.952,2.714,.15,1.254,.019);
  for (const x of [-.391,1.304,2.152]) box(steel,x,1.093,.69,.074,1.933,.082,.009,'metal');
  for (const y of [.812,1.412,2.045]) box(steel,.87,y,.65,2.615,.075,.076,.006,'metal');
  for (const z of [.365,1.531]) box(alloy,.87,.159,z,2.696,.055,.082,.007,'metal');
  for (let i=0;i<30;i++) box(steel,-.387+i*.087,.146,1.362,.033,.037,.295,0,'metal');
  pipe(teal,.079,[[-.75,.891,.993],[-.512,.891,.993],[-.512,.353,.993],[1.749,.353,.993],[1.749,.506,.993]]);
  for (let i=0;i<3;i++) {
    const x=-.112+i*.562;
    pipe(steel,.062,[[x,1.622,.993],[x,2.416,.993],[x,2.416,.64],[x,2.767,.64]],'metal');
    cyl(alloy,x,.515,.993,.057,.346);
    for (const y of [.515,1.852,2.23,2.58]) cyl(brass,x,y,y>2.5?.64:.993,.085,.069,'metal',8);
    cyl(deep,x,2.064,.993,.109,.21,'paint');
    wheel(s,x,2.064,1.21,.131);
    cyl(i===1?'#d3dace':white,x,1.069,.993,.158,1.039,'paint',24);
    for (const y of [.605,1.53]) {
      cyl(ink,x,y,.993,.176,.116,'matte',24);
      cyl(alloy,x,y,.993,.186,.078,'metal',24);
      for (const side of [-1,1]) s.disc(steel,x+side*.045,y,1.177,.011,.012,'metal',6);
    }
    cyl(deep,x,1.175,.993,.164,.197,'paint',24);
    s.wrap('F0'+(i+1),x,1.175,.993,.17,.28,.159);
    for (let j=0;j<4;j++) cyl(steel,x,.775+j*.031,.993,.161,.009,'metal',24);
    cyl(teal,x,1.628,.993,.151,.107,'paint',24);
    s.disc(brass,x,1.721,1.085,.045,.22);
    s.dial(x,1.721,1.198,.093,[-.37,-.54,-.27][i]);
  }
  s.hose(rubber,.005,[[.45,1.469,1.145],[.563,1.531,1.186],[.649,1.393,1.215]]);
  s.sign('14 / B',.663,1.344,1.215,.116,.079,gold,ink,.213);
}

function pump(s) {
  const {box,disc,hose}=s;
  const x=1.752;
  box(steel,x,.235,1.17,.543,.148,.608,.012,'metal');
  disc(teal,x,.566,.951,.295,.238,'paint',24);
  disc(ink,x,.566,1.15,.227,.381,'matte',24);
  for (let i=0;i<8;i++) disc(deep,x,.566,1.095+i*.031,.249,.017,'paint',24);
  disc(steel,x,.566,1.363,.237,.094,'metal',32);
  disc(ink,x,.566,1.416,.206,.032,'matte',32);
  for (const r of [.069,.114,.159,.201]) s.add(new THREE.TorusGeometry(r,.007,5,24),steel,x,.566,1.469,'metal');
  for (let i=0;i<4;i++) box(alloy,x,.566,1.472,.418,.014,.01,0,'metal',i*pi/4);
  disc(alloy,x,.566,1.471,.039,.037);
  const rotor=new THREE.Shape();
  for (let i=0;i<6;i++) {
    const a=i*pi/3;
    for (const [d,r] of [[0,.037],[.24,.184],[.66,.192]]) rotor.lineTo(r*Math.cos(a+d),r*Math.sin(a+d));
  }
  const fan=s.moving(new THREE.ShapeGeometry(rotor),steel,x,.566,1.444);
  box(alloy,x,1.553,.828,.615,.804,.346,.028);
  box(ink,x,1.553,1.003,.579,.768,.026,.014);
  box(white,x,1.553,1.031,.562,.746,.05,.014);
  s.sign('P-02',x,1.848,1.061,.381,.107);
  box(rubber,x,1.638,1.08,.466,.262,.065,.014,'matte');
  s.sign('temp',x,1.638,1.116,.379,.183);
  disc(gold,x-.128,1.346,1.073,.083,.047,'paint');
  disc(red,x-.128,1.346,1.126,.055,.078,'paint');
  for (let i=0;i<4;i++) box(ink,x+.105,1.297+i*.031,1.061,.167,.013,.008);
  hose(rubber,.025,[[x-.151,1.201,.896],[x-.183,.915,.835],[x+.137,.831,.973],[x,.773,1.141]]);
  hose(steel,.017,[[x+.181,1.21,.86],[x+.221,.959,.847],[x+.306,.894,.521],[2.05,.67,.432]],'metal');
  return fan;
}

function cooling(s) {
  header(s);
  filterBank(s);
  const tank=bufferTank(s);
  bollard(s,2.128,1.825);
  return {...tank,fan:pump(s)};
}

function perimeter(s) {
  const {box,pipe,cyl,rod,sign}=s;
  s.floor(0,.65,4.6,1.69,.62);
  s.shade(-1.32,1.17,.01,2.13,2.42,.61);
  for(let i=0;i<3;i++) {
    const x=-1.96+i*.63;
    box(ink,x,.12,.477,.632,.24,.844,.013);
    box(alloy,x,1.294,.446,.625,2.18,.795,.009,'metal');
    box(ink,x,1.32,.852,.598,2.036,.016);
    box(i===1?'#bcc5c4':white,x,1.32,.872,.575,2.014,.031,.012);
    box(steel,x,2.251,.89,.561,.106,.013);
    sign('ATS-'+(i+1),x,2.25,.901,.36,.088);
    for(let j=0;j<7;j++) box(rubber,x,.423+j*.032,.89,.367,.013,.01);
    box(ink,x,1.787,.923,.373,.227,.079,.017);
    box('#438593',x,1.799,.968,.24,.098,.009,0,'lit');
    for(let j=-1;j<=1;j++)s.disc(j===i-1?teal:rubber,x+.119*j,1.51,.895,.035,.032,'paint',12);
    sign('hazard',x,1.19,.895,.226,.226);
    rod(ink,.018,[x+.21,.986,.95],[x+.21,1.256,.95],'matte');
    for(const y of [.996,1.24]) box(steel,x+.21,y,.914,.051,.038,.077);
    pipe(steel,.044,[[x,2.361,.401],[x,3.119,.401],[x,3.119,.025]],'metal');
    cyl(ink,x,2.459,.401,.064,.098);
  }
  const eye=.082;
  sign('wash',eye,2.08,.111,.494,.509);
  pipe('#398d68',.035,[[eye,0,.578],[eye,1.63,.578],[eye,1.63,.059]]);
  s.lathe('#248a70',eye,0,.593,[[.035,.85],[.14,.912],[.257,.959],[.262,1.002],[.237,1.015],[.037,.903]],'paint',28);
  for(const d of [-1,1]){
    rod(alloy,.018,[eye,.933,.585],[eye+d*.127,1.089,.613]);
    cyl('#ecc453',eye+d*.127,1.089,.613,.039,.037,'paint');
  }
  s.shade(1.417,1.152,.011,1.85,2.317,.55);
  box(ink,1.42,.085,.59,1.702,.17,.867,.012);
  for(const y of [.447,1.48,2.317]) box(alloy,1.42,y,.232,1.681,.073,.076,.008,'metal');
  pipe(red,.066,[[.601,2.34,.53],[2.139,2.34,.53],[2.139,3.478,.53],[2.139,3.478,.031]]);
  for(let j=0;j<4;j++) {
    const x=.809+j*.405;
    s.lathe(j===1?'#aa2f29':red,x,0,.574,[[.138,.168],[.169,.197],[.178,.232],
      [.178,1.661],[.166,1.729],[.128,1.783],[.058,1.817],[.058,1.85]],'paint',24);
    for(const y of [.36,1.425])cyl(steel,x,y,.574,.18,.068);
    cyl(brass,x,1.899,.574,.059,.132,'metal',8);
    s.wrap('agent',x,1.11,.574,.181,.231,.257);
    s.dial(x,1.949,.653,.073,.28-j*.16);
    s.hose(rubber,.018,[[x,1.941,.573],[x-.104,2.085,.505],[x-.051,2.248,.493],[x,2.34,.533]]);
    cyl(brass,x,2.301,.53,.04,.085);
  }
  sign('SUPPRESSION',1.37,2.624,.142,1.49,.252,red,white);
  bollard(s,.563,1.408);
  bollard(s,2.155,1.408);
  for (const y of [.31,.683])rod(gold,.024,[.563,y,1.408],[2.155,y,1.408],'paint');
  return s.moving(new THREE.BoxGeometry(.162,.031,.017),'#65f4c9',-1.329,1.797,.983);
}

export function createService(scene) {
  const prints=makePrints();
  const materials=finishes(prints);
  const [access,plant,led]=[entrance,cooling,perimeter].map((build,index)=>{
    const item=station(scene,build.name,(index-1)*5,materials,prints);
    const detail=build(item);
    item.bake();
    return detail;
  });
  return {update(state,job,time,dt) {
    const fixed=state.phase==='clear'||state.phase==='done';
    const flow=state.plant ? loopFlow(state.plant) : state.storm ? (state.storm.power>.5||state.storm.plan?.id==='cool'?.94:.16) :
      state.grid ? (state.grid.ties[0]?.91:.03)
      : !fixed && job.type==='coolant' ? (state.step?.68:.4-.21*state.pressure) : .87;
    const alarm=state.plant ? state.plant.trip || state.plant.temp>=37 : !fixed && job.type==='fire';
    if(!state.replaying)state.serviceFan=state.reduced?0:(state.serviceFan??0)+dt*13*flow;
    plant.level.scale.y=state.plant?Math.max(.005,state.plant.water/100):flow;
    plant.needle.rotation.z=.7-1.58*flow+(state.reduced?0:.029*Math.sin(time*3.24));
    plant.fan.rotation.z=state.serviceFan??0;
    led.material.color.set(alarm?0xff5420:0x65f4c9);
    access.material.color.set(alarm?0xffbd5a:0x5effbb);
  }};
}

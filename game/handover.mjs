import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, seeded } from './fabrication.mjs';
import { dock } from './motion.mjs';

const ink='#1c3340', blue='#234b88', green='#226b62', paper='#eee9d8';
const alloy='#acbbc2', steel='#657884', charcoal='#23313a', gold='#e8ad40';
const halfPi=Math.PI/2;

// The carbon copy at the exit, the two job slips and the carton all use the
// same stock numbers. Keep their artwork and the contact marks on one sheet.
function printShop() {
  const tiles=new Map();
  const rand=seeded(514);
  const map=painted(1024,1024,c=>{
    function rect(x,y,w,h,color) {
      c.fillStyle=color;
      c.fillRect(x,y,w,h);
    }
    function type(text,x,y,size,width,color=ink) {
      c.font='bold '+size+'px Arial, sans-serif';
      c.fillStyle=color;
      c.fillText(text,x,y,width);
    }
    function tile(key,x,y,w,h,draw) {
      tiles.set(key,[x,y,w,h]);
      c.save();
      c.translate(x,y);
      c.beginPath();
      c.rect(0,0,w,h);
      c.clip();
      draw();
      c.restore();
    }
    function barcode(x,y,w,h) {
      for(let i=0;i<w-4;i+=4+Math.floor(5*rand())) rect(x+i,y,1+rand()*4,h,ink);
    }
    function tape(x,y,angle) {
      c.save();
      c.translate(x,y);
      c.rotate(angle);
      rect(-37,-11,74,22,'#d9be85');
      for(let i=-11;i<11;i+=3) rect(-37-4*rand(),i,77+4*rand(),3,'#e1c692');
      rect(-35,-9,68,2,'#eddaad');
      c.restore();
    }
    function stamp(text,x,y,w,h,angle,color) {
      c.save();
      c.translate(x,y);
      c.rotate(angle);
      c.strokeStyle=color;
      c.lineWidth=4;
      c.strokeRect(0,0,w,h);
      type(text,7,h*.79,h*.79,w-14,color);
      for(let i=0;i<64;i++) rect(rand()*w,rand()*h,rand()*5,2,'#eee5cb94');
      c.restore();
    }
    function check(x,y) {
      c.strokeStyle=ink;
      c.lineWidth=2;
      c.strokeRect(x,y,14,14);
      c.strokeStyle=blue;
      c.lineWidth=4;
      c.beginPath();
      c.moveTo(x+2,y+5);
      c.lineTo(x+8,y+13);
      c.lineTo(x+22,y-5);
      c.stroke();
    }
    function signature(x,y,scale) {
      c.save();
      c.translate(x,y);
      c.scale(scale,scale);
      c.strokeStyle=blue;
      c.lineWidth=5;
      c.lineJoin=c.lineCap='round';
      c.beginPath();
      c.moveTo(0,70);
      c.bezierCurveTo(10,62,15,8,26,8);
      c.lineTo(32,60);
      c.bezierCurveTo(45,32,66,0,73,3);
      c.bezierCurveTo(70,24,48,85,78,57);
      c.bezierCurveTo(92,27,110,34,109,42);
      c.bezierCurveTo(107,35,83,33,78,60);
      c.bezierCurveTo(76,78,101,58,111,35);
      c.bezierCurveTo(105,71,117,61,129,40);
      c.bezierCurveTo(139,19,143,77,169,56);
      c.moveTo(161,29);
      c.lineTo(125,68);
      c.moveTo(14,81);
      c.bezierCurveTo(58,69,190,58,178,72);
      c.stroke();
      c.restore();
    }
    tile('release',8,8,344,464,()=>{
      rect(16,24,312,420,paper);
      rect(16,24,312,68,'#9c4736');
      type('LOCKOUT',44,74,43,254,paper);
      type('RETURN RECORD',36,125,24,277);
      rect(36,137,272,3,ink);
      type('B01',35,198,58,113);
      type('FEED A',186,170,24,112);
      type('05:42',186,199,28,112);
      check(39,221);
      type('Lock removed',74,237,24,228);
      stamp('RELEASED',57,274,233,47,-.092,green);
      type('BY',40,363,20,49);
      signature(93,313,1.05);
      rect(37,402,267,2,ink);
      barcode(39,414,151,16);
      type('WO 417',224,431,20,79);
      tape(44,43,-.56);
      tape(302,421,-.72);
    });
    tile('log',368,8,244,332,()=>{
      rect(0,0,244,332,paper);
      rect(0,26,244,44,ink);
      type('NIGHT LOG',12,60,34,218,paper);
      type('HALL 01     /     ROW B',14,95,17,214,green);
      for(const [i,entry] of ['05:42   B01   RELEASE','05:49   LC 14   TEST','05:55   B11   P25 x 2'].entries()) {
        const y=110+i*38;
        rect(10,y,224,2,'#8598a0');
        type(entry,12,y+26,18,184);
        check(207,y+10);
      }
      rect(10,225,224,3,green);
      type('OUT',12,267,16,42);
      signature(59,230,.9);
      type('06:00    /    HANDOVER',14,322,15,212);
    });
    tile('rounds',640,8,208,292,()=>{
      rect(12,16,184,260,paper);
      rect(12,16,184,53,green);
      type('B11',29,56,36,75,paper);
      type('P25',128,56,24,53,paper);
      type('INLET CHECK',23,96,23,162);
      for(const [i,day] of ['MON','TUE','WED','THU','FRI'].entries()) {
        const y=109+i*31;
        rect(24,y,160,2,'#869599');
        type(day,26,y+23,17,54);
        type('06:00',86,y+23,16,55,green);
        if(i<4) check(153,y+8);
      }
      c.lineWidth=3;
      c.strokeStyle=blue;
      c.beginPath();
      c.ellipse(108,250,33,13,-.09,0,4*halfPi);
      c.stroke();
      tape(104,18,.047);
      tape(106,275,-.04);
    });
    tile('ticket',864,8,152,246,()=>{
      c.beginPath();
      for(const [x,y] of [[0,36],[36,0],[116,0],[152,36],[152,246],[0,246]]) c.lineTo(x,y);
      c.fillStyle='#edba57';
      c.fill();
      for(const [radius,color] of [[17,'#ac783b'],[13,'#dcc087'],[7,ink]]) {
        c.beginPath();
        c.arc(76,22,radius,0,4*halfPi);
        c.fillStyle=color;
        c.fill();
      }
      type('LC 14',10,94,46,132);
      rect(0,106,152,42,ink);
      type('3 m  /  PAIR',12,136,24,128,paper);
      type('TESTED',10,187,30,132,green);
      barcode(12,201,130,30);
    });
    for(const [i,key] of ['14 A','14 B'].entries()) tile(key,864,272+80*i,144,62,()=>{
      rect(0,0,144,62,paper);
      rect(0,0,18,62,i?gold:green);
      type(key,30,50,49,104);
    });
    tile('stock',8,488,336,160,()=>{
      rect(0,0,336,160,'#e8e1c9');
      type('INLET FILTERS',12,46,41,310);
      rect(10,56,314,4,ink);
      type('P25',12,132,74,132);
      type('250 mm   x 2',164,95,28,153);
      barcode(165,106,155,35);
    });
    tile('lid',8,664,320,236,()=>{
      rect(0,0,320,236,'#be915f');
      rect(0,106,320,39,'#987040');
      rect(0,117,320,3,'#6f5030');
      rect(0,107,320,2,'#caab75');
      stamp('STORES',22,36,166,47,-.089,'#714431');
      type('ISSUED   05:55',19,188,20,160,'#624834');
      rect(197,142,102,80,paper);
      type('B11',205,187,44,86);
      barcode(205,195,86,18);
    });
    tile('sill',8,916,1008,100,()=>{
      rect(0,0,1008,100,alloy);
      for(const y of [10,32,54]) rect(0,y,1008,12,'#43535b');
      rect(0,73,1008,27,gold);
      for(let i=0;i<500;i++) {
        const x=rand()*1008;
        const wear=Math.abs(Math.sin(x*Math.PI/504))**4;
        rect(x,100-rand()*29*wear,2+rand()*15,rand()*10+2,rand()<.3?steel:alloy);
        rect(x,rand()*70,rand()*31,.8+wear*2,'#c6d1ce7a');
      }
      for(let x=12;x<1008;x+=123) {
        rect(x,79,8,8,ink);
        rect(x+2,80,4,5,alloy);
      }
    });
    tile('transfer',364,488,282,406,()=>{
      for(const [x,y,a] of [[49,264,.2],[217,324,.08],[115,74,2.87]]) {
        c.save();
        c.translate(x,y);
        c.rotate(a);
        for(const i of [-4,-3,-2,0,1,2,3,4]) {
          const half=i<0?17:i>3?14:20;
          rect(i*11,-half,7,half*2,'#3d342b30');
        }
        c.beginPath();
        c.arc(-11,0,39,2.7,3.8);
        c.lineWidth=5;
        c.strokeStyle='#42372a39';
        c.stroke();
        c.globalCompositeOperation='destination-out';
        for(let i=0;i<220;i++) rect(rand()*118-59,rand()*44-22,rand()*15,rand()*3,'#000b');
        c.restore();
      }
    });
    tile('sleeve',368,356,264,104,()=>{
      rect(0,0,264,104,'#6198a63d');
      rect(0,0,264,4,'#d5f7ffab');
      rect(0,92,264,12,'#233d4f75');
      c.transform(1,0,-.42,1,0,0);
      for(const x of [59,74,218]) rect(x,0,x===59?10:4,104,'#ecffff50');
    });
    tile('contact',638,316,112,112,()=>{
      for(let i=0;i<9;i++) rect(i,i,112-2*i,112-2*i,'#0c1e2b12');
    });
    tile('coil',678,490,264,308,()=>{
      c.beginPath();
      c.ellipse(132,154,99,119,0,0,4*halfPi);
      c.strokeStyle='#0c1e2b16';
      for(const w of [60,46,36,24,12]) { c.lineWidth=w; c.stroke(); }
    });
    rect(764,318,80,80,'#fff');
    tiles.set('plain',[804,358,0,0]);
  });

  function tint(g,color,key='plain') {
    const [x,y,w,h]=tiles.get(key);
    const {uv}=g.attributes;
    const rgb=new T.Color(color);
    const colors=new Float32Array(uv.count*3);
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(x+w*uv.getX(i))/1024,1-(y+h*(1-uv.getY(i)))/1024);
      rgb.toArray(colors,i*3);
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    return g;
  }
  return {map,tint};
}

// Work front-on at each mounting surface. Only the ticket needs a pivot;
// batch the rest by finish, not by part or by label.
function assembly(parent) {
  const {map,tint}=printShop();
  const materials={
    stock:new T.MeshStandardMaterial({map,vertexColors:true,alphaTest:.42,roughness:.71,metalness:.04}),
    metal:new T.MeshStandardMaterial({vertexColors:true,roughness:.37,metalness:.62}),
    film:new T.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthWrite:false}),
  };
  const batches={stock:[],metal:[],film:[]};
  function mount(x,y,z,yaw=0) {
    const frame=new T.Matrix4().makeRotationY(yaw).setPosition(x,y,z);
    function add(g,x,y,z,color,finish='stock',key) {
      if(!g.index) g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
      batches[finish].push(tint(g,color,key).translate(x,y,z).applyMatrix4(frame));
    }
    function box(color,x,y,z,w,h,d,bevel=0,finish='stock') {
      add(bevel?new RoundedBoxGeometry(w,h,d,1,bevel):new T.BoxGeometry(w,h,d),x,y,z,color,finish);
    }
    function pin(color,x,y,z,r,d) {
      add(new T.CylinderGeometry(r,r,d,12).rotateX(halfPi),x,y,z,color,'metal');
    }
    function label(key,x,y,z,w,h,angle=0,finish='stock',flat=false) {
      const g=new T.PlaneGeometry(w,h).rotateZ(angle);
      if(flat) g.rotateX(-halfPi);
      add(g,x,y,z,0xffffff,finish,key);
    }
    function hang(x,y,z) {
      const g=new T.PlaneGeometry(.102,.166).translate(0,.166*(22/246-.5),0);
      const tag=new T.Mesh(tint(g,0xffffff,'ticket'),materials.stock);
      tag.name='LC 14 / return ticket';
      tag.position.set(x,y,z).applyMatrix4(frame);
      tag.rotation.y=yaw;
      tag.receiveShadow=true;
      parent.add(tag);
      return tag;
    }
    return {box,pin,label,add,hang};
  }
  function bake() {
    for(const [finish,parts] of Object.entries(batches)) {
      const mesh=new T.Mesh(mergeGeometries(parts),materials[finish]);
      mesh.name='Handover / '+finish;
      mesh.castShadow=finish==='stock';
      mesh.receiveShadow=finish!=='film';
      parent.add(mesh);
    }
  }
  return {mount,bake};
}

function clipboard({box,label,pin,add}) {
  label('contact',0,-.013,.001,.395,.471,0,'film');
  box(steel,0,-.058,.009,.351,.283,.018,.007,'metal');
  box('#95663c',-.011,0,.027,.281,.386,.014,.006);
  box('#d2bb89',-.007,-.007,.036,.245,.335,.005);
  label('log',-.011,-.006,.04,.238,.326,-.012);
  box(steel,-.011,.165,.046,.123,.033,.016,.006,'metal');
  box(alloy,-.011,.15,.055,.112,.011,.009,0,'metal');
  for(const x of [-.056,.034]) pin(charcoal,x,.17,.055,.005,.004);
  add(new T.CylinderGeometry(.006,.006,.148,10),.143,.003,.037,blue);
  box(steel,.139,.017,.03,.033,.016,.034,0,'metal');
  box(alloy,.149,.044,.045,.005,.05,.005,0,'metal');
  for(const x of [-.169,.169]) {
    box('#4d7381',x,-.132,.037,.011,.137,.058,.005);
    pin(alloy,x,-.095,.069,.004,.005);
  }
  box('#415d68',0,-.197,.038,.349,.012,.061,.004);
  label('sleeve',0,-.13,.066,.336,.133,0,'film');
}

function jumpers({box,pin,label,add,hang}) {
  label('contact',-.432,.023,.001,.274,.38,.041,'film');
  label('release',-.432,.027,.003,.282,.382,.041);
  label('coil',.002,-.013,.001,.366,.455,0,'film');
  box(steel,0,.154,.009,.09,.101,.018,.007,'metal');
  pin(alloy,0,.138,.048,.025,.078);
  pin(steel,0,.138,.089,.04,.01);
  pin(charcoal,0,.138,.096,.009,.006);
  // Two three-metre leads, laid side by side over a saddle. The wraps
  // lengthen below the ties but all bear on the same top of the peg.
  for(const side of [-1,1]) {
    const path=[];
    function point(x,y,z) { path.push(new T.Vector3(x,y,z+side*.0045)); }
    point(.13,-.293,.03);
    point(.133,-.188,.03);
    for(let i=0;i<3;i++) {
      const w=[.143,.134,.15][i], z=.03+i*.019;
      point(w,-.063,z);
      point(w*.77,.073,z);
      point(.027,.161,z);
      point(0,.168,z);
      point(-.027,.161,z);
      point(-w*.75,.071,z);
      point(-w,-.063,z);
      if(i<2) {
        point(-.096,-.152,z+.004);
        point(0,-.193+i*.01,z+.009);
        point(.105,-.155,z+.015);
      }
    }
    point(-.123,-.194,.068);
    point(-.125,-.273,.068);
    const tube=new T.TubeGeometry(new T.CatmullRomCurve3(path),108,.0042,6);
    add(tube,0,0,0,side===1?'#39bcbc':'#1e9094');
  }
  for(const s of [-1,1]) {
    box(charcoal,s*.142,-.058,.049,.036,.028,.065,.005);
    const x=s<0?-.125:.13, y=s<0?-.273:-.293, z=s<0?.068:.03;
    box(ink,x,y,.001+z,.019,.043,.023,.004);
    box('#497fbb',x,y-.03,z,.023,.027,.024,.003);
    box(paper,x,y-.049,z,.015,.012,.021);
    box(paper,x,y+.037,z,.014,.027,.023);
    label(s>0?'14 A':'14 B',x,y+.037,z+.012,.077,.033,s*.067);
  }
  box(charcoal,0,-.189,.048,.029,.027,.052,.005);
  add(new T.TorusGeometry(.016,.0021,6,16).rotateY(halfPi),0,-.204,.07,alloy,'metal');
  return hang(0,-.214,.082);
}

function spares({box,label}) {
  label('contact',0,.001,0,.366,.282,0,'film',true);
  box('#b78b5c',0,.085,0,.328,.17,.242,.004);
  label('stock',0,.086,.122,.248,.118,.017);
  label('lid',0,.171,0,.323,.237,0,'stock',true);
  for(const s of [-1,1]) box('#957044',s*.164,.14,.008,.002,.059,.039);
}

export function createHandover(parent) {
  const root=new T.Group();
  root.name='Night handover';
  parent.add(root);
  const {mount,bake}=assembly(root);
  clipboard(mount(-7.559,1.439,-.335,halfPi));
  const exit=mount(-7.3775,0,1,halfPi);
  exit.box(steel,0,.005,.062,1.92,.01,.193,.004,'metal');
  exit.label('sill',0,.011,.062,1.911,.185,0,'stock',true);
  mount(-6.826,0,1.244).label('transfer',0,.002,0,.766,1.108,0,'film',true);
  const tag=jumpers(mount(-4.7965,1.47,-.376,-halfPi));
  const end=mount(3.2035,1.526,-.241,-halfPi);
  end.label('contact',0,-.005,.001,.235,.325,-.021,'film');
  end.label('rounds',0,0,.003,.248,.345,-.021);
  spares(mount(2.77,.6235,-.53,-.063));
  bake();

  let rate=0, last;
  return {update(state,job,time,dt) {
    root.visible=state.station==null;
    tag.rotation.z=state.tagAngle??0;
    if(state.replaying)return;
    if(state.reduced||state!==last) state.tagAngle=tag.rotation.z=rate=0;
    last=state;
    if(!root.visible||state.reduced||state.frozen||!(dt>0)) return;
    const outage=job?.type==='power' && job.bay<=-4 && !state.step && state.phase!=='clear' && state.phase!=='done';
    const running=state.grid?state.grid.ties?.[1]:!outage;
    let draft=running ? -.042+.022*Math.sin(time*5.1)+.013*Math.sin(time*8.4) : 0;
    if(state.hero?state.hero.pushing:state.phase==='walk'&&state.route==='cart'&&!state.collecting) {
      const [u,v]=state.offset??dock;
      const yaw=state.hero?.cartYaw??Math.atan2(u+v/.63,v/.63-u);
      const dx=(state.player??0)/60+.87*Math.sin(yaw)-tag.position.x;
      const dz=(state.lane??64)/60+.87*Math.cos(yaw)-tag.position.z;
      draft-=.275*(state.speed??1)*Math.exp(-dx*dx-.11*dz*dz);
    }
    if(state.patrol?.vz||state.hero?.vz) {
      const x=state.patrol?.x??state.player/60,z=state.patrol?.z??state.lane/60;
      const vz=(state.patrol??state.hero).vz;
      draft+=.12*(vz||0)*Math.exp(-3*((x-tag.position.x)**2+(z-tag.position.z)**2));
    }
    // Damped pendulum with the centre of mass about 8 cm below the ring.
    let angle=tag.rotation.z;
    for(let left=Math.min(dt,.1);left>0;) {
      const h=Math.min(left,1/90);
      rate+=(122*(draft-angle)-5.4*rate)*h;
      angle+=rate*h;
      left-=h;
    }
    state.tagAngle=tag.rotation.z=angle;
  }};
}

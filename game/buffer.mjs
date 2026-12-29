import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted } from './fabrication.mjs';

const turn=2*Math.PI, sweep=turn*.68;
const boot=0x101b23, ink=0x223543, slate=0x536978, steel=0x9fb1bb, porcelain=0xe3e7db;
const copper=0xe4874c, brass=0xffc05d, coolant=0x1aa9a9;
const banks=[0xffa949,0x6ce9cb,0x7ebdff];
const cellX=i=>-.605+i*.242;

// One batch per rigid assembly. The third coordinate in a turning profile
// is the finish at that radius, including the shade down in the race.
function casting(parent,name,metalness) {
  const parts=[];
  function add(g,color) {
    const n=g.attributes.position.count;
    if(!g.index)g.setIndex(Array.from({length:n},(_,i)=>i));
    g.deleteAttribute('uv');
    const colors=new Float32Array(n*3);
    const stops=Array.isArray(color)?color:[new T.Color(color)];
    for(let i=0;i<n;i++)stops[i%stops.length].toArray(colors,i*3);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(g);
  }
  function lathe(profile,segments=72) {
    const path=profile.map(([r,z])=>new T.Vector2(r,z));
    add(new T.LatheGeometry(path,segments).rotateX(turn/4),profile.map(p=>new T.Color(p[2])));
  }
  function block(x,y,z,w,h,d,color,bevel=0,angle=0) {
    const g=bevel?new RoundedBoxGeometry(w,h,d,1,bevel):new T.BoxGeometry(w,h,d);
    add(g.translate(x,y,z).rotateZ(angle),color);
  }
  function pin(x,y,z,r,d,color,sides=6) {
    add(new T.CylinderGeometry(r,r,d,sides).rotateX(turn/4).translate(x,y,z),color);
  }
  function hose(points,r,color) {
    const line=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    add(new T.TubeGeometry(line,28,r,8),color);
  }
  function finish() {
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({
      vertexColors:true,metalness,roughness:.34,
    }));
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  return {add,block,lathe,pin,hose,finish};
}

function cradle({lathe,block,pin,hose,add}) {
  lathe([
    [0,-.325,boot],[.487,-.325,slate],[.54,-.291,steel],[.658,-.21,slate],
    [.736,-.21,ink],[.776,-.184,steel],[.776,-.042,slate],[.806,-.032,porcelain],
    [.806,.065,steel],[.786,.098,porcelain],[.746,.098,porcelain],[.736,.075,ink],
    [.59,.075,boot],[.583,.087,steel],[.567,.087,steel],[.558,.048,boot],
    [.558,-.122,ink],[.41,-.134,boot],[0,-.134,boot],
  ]);
  for(let i=0;i<12;i++) {
    const a=(i+.5)*turn/12, x=.766*Math.sin(a), y=.766*Math.cos(a);
    pin(x,y,.098,.024,.006,ink,12);
    pin(x,y,.105,.017,.013,steel);
    block(0,.304,-.089,.116,.154,.066,copper,.016,a);
    for(let j=-2;j<=2;j++)block(0,.304+j*.028,-.053,.108,.006,.01,0x844026,0,a);
    block(0,.212,-.087,.082,.044,.085,steel,0,a);
  }
  for(const side of [-1,1]) {
    block(side*.58,-.573,-.088,.215,.58,.217,slate,.025);
    block(side*.58,-.696,.035,.132,.292,.04,steel,.012);
    pin(side*.58,-.732,.061,.034,.024,ink);
  }

  // Split water jacket. The supply and return fold around a finned cooler
  // on the exposed end of the skid, behind the two insulated copper bars.
  block(-.999,-.176,-.014,.337,1.315,.149,ink,.018);
  for(let i=0;i<23;i++)block(-.999,-.727+i*.051,.068,.294,.018,.037,steel);
  for(const y of [-.805,.316])block(-.994,y,.109,.164,.117,.091,ink,.012);
  for(const side of [-1,1]) {
    const x=-.994+.106*side, high=.561-.068*side, bend=.12-.04*side;
    hose([[x,-.855,.1],[x,.27,.1],[x,high-bend,.094],[x+.293*bend,high-.293*bend,.065],
      [x+bend,high,.032],[-.672,high-.028,.004],[-.542,high-.144,-.064]],
      .039,side<0?0x3182ac:coolant);
    for(const y of [-.777,-.222,.313]) {
      add(new T.CylinderGeometry(.054,.054,.078,10).translate(x,y,.1),steel);
      add(new T.CylinderGeometry(.056,.056,.022,10).translate(x,y,.1),ink);
    }
    const u=-.994+side*.043;
    block(u,-.245,.123,.048,1.087,.031,copper);
    for(const y of [-.805,.316])pin(u,y,.158,.026,.018,brass);
  }
  for(const y of [-.58,.148]) {
    block(-.994,y,.137,.182,.085,.037,porcelain,.014);
    for(const side of [-1,1])pin(-.994+side*.043,y,.165,.023,.029,slate);
  }
}

function accumulator({block,pin}) {
  for(const x of [-.59,.45])block(x,-1.566,-.101,.274,.068,.389,boot);
  block(-.179,-1.193,-.081,1.898,.662,.078,ink);
  block(-.179,-1.483,0,1.93,.108,.215,slate,.016);
  block(-.179,-.853,0,1.93,.091,.215,steel,.014);
  block(-.966,-1.163,.008,.281,.554,.196,slate,.018);
  for(let i=0;i<8;i++)block(-.966,-1.357+i*.035,.111,.191,.017,.015,boot);
  for(let i=0;i<6;i++) {
    const x=cellX(i);
    block(x,-1.217,.014,.22,.411,.146,porcelain,.018);
    block(x,-1.013,.017,.224,.061,.154,slate);
    block(x,-1.211,.09,.104,.336,.022,ink);
    for(let j=1;j<5;j++)block(x,-1.361+j*.06,.109,.086,.009,.011,boot);
    for(const side of [-1,1]) {
      block(x+side*.062,-.957,.023,.052,.07,.075,side>0?0xad3922:boot);
      pin(x+side*.062,-.938,.09,.016,.03,steel);
    }
    if(i<5)block(x+.121,-.938,.066,.171,.047,.027,copper);
  }
  for(const side of [-1,1]) {
    block(.722*side,-.938,.066,.163,.047,.027,copper);
    block(.772*side,-.933,.015,.062,.079,.122,boot);
    pin(.772*side,-.938,.089,.016,.03,steel);
    pin(.732*side,-1.483,.109,.021,.017,boot);
  }
}

function flywheel(parent) {
  const {lathe,add,pin,block,finish}=casting(parent,'Flywheel / balanced web',.48);
  lathe([
    [.391,-.042,ink],[.544,-.042,boot],[.552,.015,ink],[.542,.038,steel],
    [.522,.05,porcelain],[.502,.05,steel],[.495,.045,ink],[.432,.045,slate],
    [.424,.055,steel],[.406,.055,porcelain],[.389,.036,steel],[.378,-.022,ink],[.391,-.042,boot],
  ]);
  lathe([
    [0,-.086,boot],[.165,-.086,slate],[.178,.047,steel],[.162,.069,porcelain],
    [.115,.069,steel],[.108,.088,ink],[.097,.099,copper],[.077,.099,brass],
    [.069,.074,boot],[0,.074,ink],
  ],36);
  pin(0,0,.079,.056,.033,steel,12);
  pin(0,0,.098,.028,.01,boot);

  const web=new T.Shape();
  web.moveTo(-.099,.103);
  for(const [x,y] of [[-.064,.25],[-.079,.327],[-.141,.4],[.141,.4],
    [.079,.327],[.064,.25],[.099,.103]])web.lineTo(x,y);
  web.closePath();
  const arm=new T.ExtrudeGeometry(web,{depth:.051,bevelThickness:.012,bevelSize:.012,bevelSegments:1});
  const witness=[];
  for(let i=0;i<3;i++) {
    const a=i*turn/3;
    add(arm.clone().translate(0,0,-.031).rotateZ(a),porcelain);
    block(0,.273,.034,.048,.184,.008,slate,0,a);
    block(0,.291,.04,.021,.132,.005,brass,0,a);
    for(const side of [-1,1]) {
      const b=a+side*.37;
      pin(.139*Math.sin(b),.139*Math.cos(b),.074,.015,.016,ink);
      pin(.466*Math.sin(b),.466*Math.cos(b),.049,.019,.014,steel);
    }
    for(const [start,length,n] of [[.31,.52,14],[.889,.088,3],[1.036,.04,3]]) {
      const band=new T.RingGeometry(.443,.485,n,1,a+start,length);
      const colors=new Float32Array((n+1)*6);
      for(let j=0;j<=n;j++) {
        const shine=1.1-start-length*j/n;
        const highlight=new T.Color(.49+shine,.3+shine*shine*1.9,.21+shine*shine*4);
        highlight.toArray(colors,j*3);
        highlight.multiplyScalar(.72).toArray(colors,(j+n+1)*3);
      }
      band.setAttribute('color',new T.BufferAttribute(colors,3));
      witness.push(band.translate(0,0,.048));
    }
  }
  const rotor=finish();
  const stripe=new T.Mesh(mergeGeometries(witness),new T.MeshBasicMaterial({color:brass,vertexColors:true}));
  rotor.add(stripe);
  return {rotor,stripe};
}

// The dial, soft inner-lip shadow and printed legends share the same face.
function instrument(parent) {
  const radius=.738;
  const map=painted(512,512,c=>{
    c.translate(256,256);
    const shade=c.createRadialGradient(0,0,150,0,8,200);
    shade.addColorStop(0,'#02091100');
    shade.addColorStop(.6,'#0209112c');
    shade.addColorStop(1,'#020911f6');
    c.fillStyle=shade;
    c.fillRect(-256,-256,512,512);
    c.beginPath();
    c.arc(0,0,235,0,turn);
    c.lineWidth=64;
    c.strokeStyle='#172932';
    c.stroke();
    c.beginPath();
    c.arc(0,0,214,-turn/4-sweep/2,-turn/4+sweep/2);
    c.lineWidth=14;
    c.strokeStyle='#394d54';
    c.stroke();
    c.font='bold 18px ui-monospace, monospace';
    c.textBaseline='middle';
    c.textAlign='center';
    for(let i=0;i<=100;i++) {
      const a=(i/100-.5)*sweep;
      const major=i%5===0;
      c.save();
      c.rotate(a);
      c.fillStyle=i<11?'#ff885f':major?'#fef2c7':'#87a4ae';
      c.fillRect(major?-1.8:-.8,-222,major?3.6:1.6,major?-9:-5);
      c.restore();
      if(!(i%25)) {
        c.fillStyle='#f6efdb';
        const angle=i===100?a+.065:i===0?a-.065:a;
        c.fillText(i,242*Math.sin(angle),-242*Math.cos(angle),31);
      }
    }
    c.fillStyle='#ffcd60';
    c.font='bold 24px ui-monospace, monospace';
    c.fillText('FLYWHEEL %',0,226);
    c.fillStyle='#14232c';
    c.fillRect(-126,-16,252,32);
    c.fillRect(-56,34,112,40);
    c.fillStyle='#e3efea';
    for(let i=0;i<3;i++)c.fillText('ABC'[i],-108+i*84,1,9);
    c.fillText('CELL',0,55);
    c.fillStyle='#030e1821';
    for(let i=0;i<13;i++)c.fillRect(-96+i,-101+i,192-2*i,58-2*i);
    c.fillStyle='#18262f';
    c.fillRect(-79,83,158,19);
    c.transform(1,0,-.52,1,48,0);
    c.fillStyle='#dfa033';
    for(let i=-70;i<74;i+=20)c.fillRect(i,83,11,19);
  });
  const dial=new T.RingGeometry(.437,radius,80).translate(0,0,.08);
  function label(x,y,z,w,h,u,v,dw,dh) {
    const g=new T.PlaneGeometry(w,h).translate(x,y,z);
    const uv=g.attributes.uv;
    for(let i=0;i<4;i++)uv.setXY(i,(u+dw*uv.getX(i))/512,1-(v+dh*(1-uv.getY(i)))/512);
    return g;
  }
  parent.add(new T.Mesh(mergeGeometries([
    dial,label(0,-.853,.111,1.452,.082,132,243,248,26),
    label(-.966,-.988,.111,.246,.091,202,292,108,36),
    label(-.179,0,0,1.94,.288,160,155,192,58).rotateX(-turn/4).translate(0,-1.595,-.053),
    label(-.575,-1.483,.111,.6,.061,179,340,154,17),
    label(.46,-1.483,.111,.386,.061,179,340,99,17),
  ]),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})));

  const arc=new T.RingGeometry(.599,.635,200,1,turn/4-sweep/2,sweep);
  const scale=new T.Mesh(arc,new T.MeshBasicMaterial({color:0xffbf37}));
  scale.position.z=.084;
  const needle=new T.Mesh(new T.ConeGeometry(.029,.103,4).translate(0,.611,.11),
    new T.MeshBasicMaterial({color:0xfff5ce}));
  parent.add(scale,needle);
  return {arc,needle};
}

function annunciator(parent) {
  const lamps=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),9);
  const matrix=new T.Matrix4(), color=new T.Color();
  for(let i=0;i<3;i++) {
    lamps.setMatrixAt(i+6,matrix.makeScale(.271,.037,.013).setPosition((i-1)*.484+.046,-.853,.116));
    lamps.setColorAt(i+6,color.setHex(banks[i]));
  }
  parent.add(lamps);
  let lastCharge,mask;
  return ({charge,live,power,flywheel})=>{
    if(charge!==lastCharge) {
      const h=.3*charge/100;
      for(let i=0;i<6;i++)lamps.setMatrixAt(i,matrix.makeScale(h?.073:0,h,.009)
        .setPosition(cellX(i),-1.361+h/2,.104));
      lamps.instanceMatrix.needsUpdate=true;
      lastCharge=charge;
    }
    const outputs=live[0]+live[1]*2+live[2]*4;
    const supplying=outputs&&power<.5&&!flywheel&&charge>0;
    const connected=outputs+(supplying?8:0);
    if(connected!==mask) {
      color.setHex(0x50edd1).multiplyScalar(supplying?1.16:.56);
      for(let i=0;i<6;i++)lamps.setColorAt(i,color);
      for(let i=0;i<3;i++)lamps.setColorAt(i+6,color.setHex(live[i]?banks[i]:0x342625));
      lamps.instanceColor.needsUpdate=true;
      mask=connected;
    }
  };
}

export function createBufferBank(parent) {
  const root=new T.Group();
  root.name='Storm watch / kinetic reserve';
  root.position.set(-2.08,1.6,4.256);
  root.rotation.y=Math.PI-.354;
  root.visible=false;
  parent.add(root);
  const frame=casting(root,'Skid / split stator',.33);
  cradle(frame);
  accumulator(frame);
  frame.finish();
  const {rotor,stripe}=flywheel(root);
  const {arc,needle}=instrument(root);
  const indicators=annunciator(root);

  function update({storm,reduced,rotorTurns=0}) {
    root.visible=Boolean(storm);
    if(!storm)return;
    const energy=storm.flywheel/100, speed=Math.sqrt(energy);
    rotor.rotation.z=reduced?0:-turn*rotorTurns;
    stripe.material.color.setHex(brass).multiplyScalar(.068+speed);
    const indices=Math.round(energy*arc.parameters.thetaSegments)*6;
    arc.setDrawRange(arc.index.count-indices,indices);
    needle.rotation.z=(.5-energy)*sweep;
    indicators(storm);
  }
  return {update};
}

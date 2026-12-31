import {
  BoxGeometry, CatmullRomCurve3, Color, Group, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, TubeGeometry, Vector3,
} from 'three';
import { fabricate, painted, stencil } from './fabrication.mjs';
import { sites } from './aisle-layout.mjs';
import { partName, sockets, symbols } from './fieldwork.mjs';

const metal=0xb8c6c9,ink=0x14242d,yellow=0xffc24f,mint=0x5ef5bf,red=0xea543b;
const colours=[0xffb945,0x4be2d5,0xa2b4ff,0xf1846a];
const patchY=i=>1.39-i*.137;
const partGeometry=new BoxGeometry();
function block(parent,x,y,z,w,h,d,color,unlit=false) {
  const material=unlit?new MeshBasicMaterial({color,toneMapped:false}):
    new MeshStandardMaterial({color,metalness:.38,roughness:.42});
  const mesh=new Mesh(partGeometry,material);
  mesh.scale.set(w,h,d);
  mesh.position.set(x,y,z);
  mesh.castShadow=mesh.receiveShadow=!unlit;
  parent.add(mesh);
  return mesh;
}
function label(parent,text,x,y,z,w,h,bg='#162832',fg='#f5f2e6') {
  const map=stencil(text,bg,fg,384,80);
  const item=new Mesh(new PlaneGeometry(w,h),new MeshBasicMaterial({map,toneMapped:false}));
  item.position.set(x,y,z);
  parent.add(item);
  return item;
}
function mount(parent,site) {
  const group=new Group();
  group.position.set(site.x,0,site.z);
  group.rotation.y=site.side<0?Math.PI:0;
  parent.add(group);
  return group;
}

function panel(root) {
  const leds=[],wires=[];
  block(root,0,1.19,.081,.609,.76,.09,ink);
  label(root,'PATCH  /  04',0,1.507,.14,.47,.065);
  const f=fabricate(root);
  for(let i=0;i<4;i++){
    const y=patchY(i),v=patchY(sockets.indexOf(i)),color=colours[i];
    for(const [x,h] of [[-.217,y],[.217,v]]) {
      f.body(x,h,.147,.126,.087,.053,metal);
      f.pipe([x,h,.155],[x,h,.188],.036,ink,f.matte);
      f.pipe([x,h,.187],[x,h,.195],.023,color);
      label(root,symbols[i],x*.59,h,.163,.081,.046);
    }
    leds.push(block(root,.282,v,.155,.012,.048,.02,color,true));
    const lead=new Mesh(undefined,new MeshStandardMaterial({color,roughness:.53,metalness:.13}));
    lead.castShadow=true;
    root.add(lead);
    wires.push(lead);
  }
  f.finish();
  let last;
  return (s,t)=>{
    const stamp=`${t.links}:${t.end}`;
    if(stamp===last)return;
    last=stamp;
    for(let i=0;i<4;i++){
      const y=patchY(i),coupled=!!(t.links&1<<i),held=t.end===i;
      const u=held?-.035:coupled?.217:-.142;
      const v=coupled?patchY(sockets.indexOf(i)):y-(held?.012:.068);
      const z=held?.417:coupled?.199:.216;
      const points=[[-.217,y,.197],[-.216,y-.01,.259],[(u-.217)/2,Math.min(y,v)-.085,.285+i*.018],
        [u,v-.026,z+.058],[u,v,z]];
      const geometry=new TubeGeometry(new CatmullRomCurve3(points.map(p=>new Vector3(...p))),18,.012,7,false);
      wires[i].geometry.dispose();
      wires[i].geometry=geometry;
      leds[i].material.color.setHex(coupled?mint:held?0xffffff:0x483f32);
    }
  };
}

// Use projected sockets for direct selection and for the keyboard/touch
// preview. Interaction is still gated by service side and reach in fieldwork.
export function patchHit(lens,t,x,y) {
  const {x:cx,z:cz}=sites.cable;
  let best=Infinity,id;
  for(let i=0;i<4;i++) {
    if(t.links&1<<i)continue;
    const source=t.end<0;
    const [u,v,depth]=lens.project(cx+(source?-.217:.217),patchY(source?i:sockets.indexOf(i)),cz+.19);
    const delta=Math.hypot(u-x,v-y);
    if(Math.abs(depth)<1&&delta<best&&delta<42){best=delta;id=(source?'end:':'socket:')+i}
  }
  return id;
}

function cassette(root,key) {
  const f=fabricate(root);
  f.body(0,1.15,.081,.58,.29,.099,0x1b2931);
  for(const x of [-.274,.274])f.box(x,1.15,.15,.025,.268,.05,metal);
  for(let i=0;i<8;i++)f.box(-.203+i*.055,1.044,.14,.018,.017,.035,0x788b91);
  f.finish();
  const drawer=new Group();
  root.add(drawer);
  const psu=key==='supply';
  block(drawer,0,1.16,.14,.498,.15,.11,0x77858c);
  const plate=painted(768,230,(c,w,h)=>{
    const base=c.createLinearGradient(0,0,0,h);
    base.addColorStop(0,'#697782');base.addColorStop(.4,'#394b56');base.addColorStop(1,'#16232c');
    c.fillStyle=base;c.fillRect(0,0,w,h);
    c.fillStyle='#afc5d01c';
    for(let i=0;i<h;i+=3)c.fillRect(0,i,w,1);
    for(let i=0;i<(psu?14:7);i++)for(let j=0;j<28;j++){
      c.fillStyle='#152027';
      c.beginPath();c.arc(20+16*j+8*(i%2),14+14*i,5,0,Math.PI*2);c.fill();
    }
    c.fillStyle='#dedfd4';c.fillRect(480,33,251,123);
    c.fillStyle='#10222c';c.font='bold 52px monospace';
    c.fillText(key==='catch'?'LATCH':partName(key),497,90);
    for(let n=0;n<50;n++)c.fillRect(496+4*n,105,1+n%3,33);
    c.fillStyle='#dfede9';c.font='bold 21px monospace';c.fillText(sites[key].id+'   /   '+(psu?'P02':'01'),487,190);
    if(!psu)c.fillRect(21,139,416,39);
  });
  const shell=fabricate(drawer);
  shell.panel(0,1.16,.196,.495,.148,new MeshStandardMaterial({map:plate,roughness:.44,metalness:.31}));
  for(const x of [-.231,.23])for(const y of [1.102,1.218])shell.pipe([x,y,.193],[x,y,.202],.007,metal);
  if(psu){
    for(const y of [1.112,1.211])shell.pipe([-.18,y,.195],[-.18,y,.252],.009,metal);
    shell.pipe([-.18,1.112,.252],[-.18,1.211,.252],.011,metal);
  }else {
    shell.body(-.113,1.143,.205,.22,.048,.025,ink,shell.matte);
    shell.box(-.107,1.139,.223,.187,.012,.016,metal,shell.metal);
  }
  shell.finish();
  const sleeve=block(root,.13,.904,.174,.26,.106,.19,0xe7dec6);
  const latch=block(root,.183,1.15,.224,.089,.035,.032,metal);
  return (s,t,time)=>{
    drawer.visible=!(t.removed&&!t.installed);
    sleeve.visible=!!t.staged;
    latch.visible=drawer.visible;
    latch.material.color.setHex(t.done||t.service?0x288374:key==='catch'?yellow:red);
    const loose=key==='catch'&&!t.done&&!t.step;
    drawer.position.z=loose?.071+(s.reduced?0:.008*Math.sin(time*41)):t.step&&!t.done?.04:0;
    latch.position.y=1.099;
    latch.position.z=.21+drawer.position.z;
    latch.rotation.z=loose?.43:0;
  };
}

function tray(root) {
  const f=fabricate(root);
  for(const sign of [-1,1]){
    f.pipe([sign*.29,1.025,.04],[sign*.29,1.025,.79],.025,metal);
    f.box(sign*.292,.607,.73,.043,.82,.046,metal);
    for(const z of [.52,.83])f.pipe([sign*.262,.091,z],[sign*.312,.091,z],.083,ink,f.matte);
  }
  f.body(0,.193,.688,.661,.058,.421,0x314a55);
  f.box(0,1,.694,.667,.057,.278,0x324956);
  f.finish();
  const load=new Group();
  root.add(load);
  const rim=fabricate(load);
  rim.body(0,1.115,0,.782,.172,.43,metal);
  rim.box(0,1.21,0,.71,.026,.39,ink);
  for(let n=0;n<6;n++){
    rim.body(-.297+n*.118,1.252,0,.102,.063,.345,0x2b4a54);
    rim.box(-.297+n*.118,1.14,.22,.087,.034,.015,n===4?yellow:ink);
    for(let i=0;i<9;i++)rim.box(-.297+n*.118,1.286,-.121+.03*i,.082,.008,.013,metal,rim.metal);
    rim.pipe([-.297+n*.118,1.088,.21],[-.297+n*.118,1.088,.22],.009,n===4?yellow:mint,rim.light);
  }
  for(const sign of [-1,1]){
    for(const x of [.321,.541])rim.pipe([sign*x,1.078,.003],[sign*x,1.078,.142],.016,metal);
    rim.pipe([sign*.321,1.078,.142],[sign*.541,1.078,.142],.022,yellow,rim.matte);
  }
  rim.finish();
  label(load,'G08    /    SLIDE   ↓',0,1.089,.222,.255,.046);
  return (s,t)=>{
    load.position.z=.168+.38*t.progress;
    load.position.y=t.braced?.012:-.004;
    load.rotation.z=t.ready&&!t.braced?.018:0;
  };
}

function fan(root) {
  const rotor=new Group();
  root.add(rotor);
  rotor.position.set(0,1.22,.143);
  block(root,0,1.22,.082,.59,.59,.084,ink);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    const blade=block(rotor,.117*Math.cos(a),.117*Math.sin(a),0,.203,.052,.027,0x9fbbc2);
    blade.rotation.z=a+.48;
  }
  const mesh=fabricate(root);
  for(let i=-8;i<=8;i++)mesh.pipe([.029*i,.96,.18],[.029*i,1.48,.18],.004,metal);
  mesh.pipe([0,1.22,.15],[0,1.22,.207],.052,0x24424f);
  mesh.finish();
  const tag=label(root,'C  /  08',.14,1.484,.255,.196,.076,'#e9bd55','#232728');
  const filter=block(root,0,.864,.11,.547,.079,.094,metal);
  return (s,t,time)=>{
    const rate=t.done?1:1.6+.73*Math.sin(time*3);
    rotor.rotation.z=-(t.done?time*11:time*16-2.8*Math.cos(time*3));
    tag.rotation.z=t.done?-.07:rate*.183*Math.sin(time*12);
    tag.rotation.x=t.done?0:.29*Math.cos(time*21);
    filter.position.z=t.step&&!t.done?.206:.118;
  };
}

function parcel(parent,part) {
  const root=new Group();
  parent.add(root);
  const failed=part.startsWith('Failed');
  const f=fabricate(root);
  f.body(0,0,0,.204,.124,.23,failed?0xae4734:0xdcd0ac,f.matte);
  f.body(0,.059,0,.208,.032,.235,failed?0xc76642:0xf0e4c4,f.matte);
  f.box(0,.021,0,.038,.116,.242,failed?yellow:0x218e82);
  for(const k of [-1,1]){
    f.box(k*.089,.014,0,.009,.13,.239,failed?0x833227:0x9d855e);
    f.box(k*.089,.083,0,.013,.009,.235,failed?0x7a392b:0xb39a75);
  }
  f.box(-.046,.079,.03,.064,.006,.117,0xe3e0d4);
  for(let i=0;i<10;i++)f.box(-.046,.083,.061-.006*i,.053,.003,.002+i%3*.001,ink);
  f.finish();
  label(root,part.split(' ').at(-1),0,.003,.124,.128,.059);
  return (s,t)=>{
    const {cart}=s.aisle;
    const person=[s,s.partner].find(p=>p.carrying.includes(part));
    const shelf=[s,s.partner].find(p=>p.stowed?.includes(part));
    const i=cart.items.indexOf(part);
    root.visible=!!t&&(!!person||!!shelf||i>=0||!failed&&t.stock);
    if(!root.visible)return;
    if(person){
      const angle=person.hero.bodyYaw,side=person.carrying.indexOf(part)?1:-1;
      root.rotation.y=angle;
      root.position.set(person.player/60+.324*side*Math.cos(angle)+.131*Math.sin(angle),.752,
        person.lane/60-.324*side*Math.sin(angle)+.131*Math.cos(angle));
    }else if(shelf){
      root.rotation.y=Math.PI;
      root.position.set(sites.tray.x+(shelf===s?-.13:.13),.293,sites.tray.z-.57-.24*shelf.stowed.indexOf(part));
    }else if(i>=0){
      root.rotation.y=cart.yaw;
      root.position.set((i%2-.5)*.222,1.125,Math.floor(i/2)*.252-.128);
      root.position.applyAxisAngle(new Vector3(0,1,0),cart.yaw);
      root.position.x+=cart.x;
      root.position.z+=cart.z;
    }else {
      root.rotation.y=-Math.PI/2;
      root.position.set(-.528,1.16,sites.stock.z+(t.key==='disk'?-.19:.19));
    }
  };
}

function receiver(parent) {
  const unit=mount(parent,sites.bench);
  const reply=mount(parent,sites.far);
  block(reply,0,1.34,.095,.53,.242,.083,ink);
  label(reply,'F34   /   R1',0,1.407,.138,.394,.065);
  const terminals=colours.map((c,i)=>block(reply,(i-1.5)*.111,1.298,.146,.079,.057,.062,c,true));
  block(unit,0,1.135,-.26,.738,.158,.353,ink);
  label(unit,'R1   /   FIELD REC',0,1.15,-.076,.563,.074);
  const keys=colours.map((c,i)=>block(unit,(i-1.5)*.144,1.221,-.217,.119,.042,.15,c,true));
  const matrix=new Matrix4(),tint=new Color();
  const lamps=new InstancedMesh(partGeometry,new MeshBasicMaterial({toneMapped:false}),48);
  lamps.frustumCulled=false;
  parent.add(lamps);
  const rail=fabricate(parent);
  const {x:x0,z:z0}=sites.bench,{x:x1,z:z1}=sites.far;
  const railZ=t=>z0+.88+(z1-z0+.17)*t;
  rail.pipe([x0,3.1,railZ(0)],[x1,3.1,railZ(1)],.041,ink);
  for(let i=0;i<=8;i++){
    const x=x0+(x1-x0)*i/8,z=railZ(i/8);
    rail.pipe([x,3.1,z],[x,5.4,z],.017,metal);
  }
  rail.finish();
  let last;
  return s=>{
    const p=s.aisle.patch;
    lamps.visible=!!p?.playing&&!s.hero.command;
    rail.metal.visible=!s.hero.command;
    if(last===p?.struck)return;
    last=p?.struck;
    for(let i=0;i<keys.length;i++){
      keys[i].scale.y=p?.note===i?.014:.042;
      terminals[i].material.color.setHex(colours[i]).multiplyScalar(p?.note===i?2:.42);
    }
    if(!lamps.visible)return;
    for(let i=0;i<48;i++){
      const note=p.notes[(p.beat+p.notes.length-1-i%p.notes.length)%p.notes.length];
      const t=p.source==='far'?1-i/47:i/47;
      lamps.setColorAt(i,tint.setHex(colours[note]).multiplyScalar(.4+.6*(i%4===0)));
      matrix.makeScale(.28,.064,.09).setPosition(x0+(x1-x0)*t,3.054,railZ(t));
      lamps.setMatrixAt(i,matrix);
    }
    lamps.instanceMatrix.needsUpdate=lamps.instanceColor.needsUpdate=true;
  };
}

export function createFixtures(parent) {
  const update=Object.entries({catch:cassette,cable:panel,disk:cassette,supply:cassette,fan,tray}).map(([key,make])=>{
    const root=mount(parent,sites[key]),animate=make(root,key);
    block(root,0,1.699,.068,.53,.161,.08,ink);
    const lamp=block(root,0,1.746,.102,.46,.031,.042,yellow,true);
    const restored=label(root,'RESOLVED',0,1.667,.111,.447,.066,'#186451','#ddfff3');
    const pending=label(root,sites[key].id+'   /   '+({disk:'HDD',supply:'PSU',tray:'DUAL',catch:'CATCH',fan:'AIR',cable:'LINK'})[key],0,1.667,.111,.447,.066);
    return (s,time)=>{
      const t=s.aisle.tickets[key];
      root.visible=!!t||key==='tray';
      if(!t&&key==='tray'){
        animate(s,{progress:0});
        restored.visible=false;pending.visible=true;
        lamp.material.color.setHex(0x364448);
      }
      if(!t)return;
      animate(s,t,time);
      const live=t.service||t.done;
      lamp.material.color.setHex(live?mint:t.part?red:yellow);
      lamp.scale.x=live?.46:s.scan?.53:.27+.06*Math.sin(time*3);
      restored.visible=!!live;
      pending.visible=!live;
    };
  });
  for(const key of ['disk','supply'])for(const failed of [false,true]){
    const place=parcel(parent,partName(key,failed));
    update.push(s=>place(s,s.aisle.tickets[key]));
  }
  update.push(receiver(parent));
  return (s,time)=>{for(const draw of update)draw(s,time)};
}

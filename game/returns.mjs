import { Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, seeded } from './fabrication.mjs';

const ink = '#101b22', steel = '#99abb0', paper = '#e3e3cc', slate = '#405661';
const mint = '#55bdbd', blue = '#498dc1', amber = '#f1ae3e', copper = '#bc6749';
const width = 336, height = 912, top = 48, pitch = 68;
const jackets=[0xdf983a,0x398fab];
const doors=['PSU  A+B','LEAF  48','AIR  RTN','FABRIC'];
// A shallow service door fits in the unused strip alongside the chiller coil.
const shutter=[270,12,60,240];

// The far side of the aisle needs relief at grazing angles, but not a
// mesh per socket. Press reusable doors and inserts.
function press(c, seed) {
  const rand = seeded(seed);
  function rect(x,y,w,h,color) {
    c.fillStyle=color;
    c.fillRect(x,y,w,h);
  }
  function stamp(x,y,w,h,label,color=ink) {
    rect(x,y,w,h,color);
    c.font='bold '+Math.floor(h*.82)+'px monospace';
    c.fillStyle=color===ink ? paper : ink;
    c.fillText(label,x+4,y+h*.79,w-8);
  }
  function tag(x,y) {
    rect(x,y,28,12,paper);
    for (let i=2;i<26;i+=3) rect(x+i,y+2,rand()<.5 ? 1 : 2,8,ink);
  }
  function vent(x,y,w,h) {
    rect(x,y,w,h,ink);
    for (let i=2;i<h-3;i+=6) {
      rect(x+2,y+i,w-4,3,slate);
      rect(x+2,y+i,w-4,1,steel);
    }
  }
  function bolt(x,y) {
    rect(x-3,y-3,7,7,ink);
    rect(x-2,y-2,5,5,steel);
    rect(x-1,y,3,1,slate);
  }
  function fan(x,y,r) {
    c.save();
    c.translate(x,y);
    c.scale(r/50,r/50);
    function ring(radius,color,weight) {
      c.beginPath();
      c.arc(0,0,radius,0,Math.PI*2);
      if (weight) {
        c.strokeStyle=color;
        c.lineWidth=weight;
        c.stroke();
      } else {
        c.fillStyle=color;
        c.fill();
      }
    }
    ring(50,'#344750');
    ring(49,steel);
    ring(47,'#090f15');
    for (let i=0;i<8;i++) {
      c.rotate(Math.PI/4);
      c.beginPath();
      c.moveTo(0,0);
      c.quadraticCurveTo(-10,-31,8,-43);
      c.lineTo(29,-33);
      c.quadraticCurveTo(12,-25,0,0);
      c.fillStyle='#465358';
      c.fill();
    }
    c.rotate(Math.PI/4);
    for (const size of [16,26,36,44]) ring(size,'#8b9ca1',1.8);
    for (let i=0;i<4;i++) {
      c.rotate(Math.PI/2);
      rect(-1.5,-47,3,33,steel);
    }
    ring(13,ink);
    ring(7,slate);
    ring(3,steel);
    c.restore();
  }
  function lead(x,y,end,drop,color) {
    c.beginPath();
    c.moveTo(x,y);
    c.bezierCurveTo(x,y+drop*.75,end,y+drop*.22,end,y+drop);
    for (const [size,paint] of [[8,'#081017'],[5,color],[2,'#ffffff48']]) {
      c.lineWidth=size;
      c.strokeStyle=paint;
      c.stroke();
    }
    rect(x-4,y-2,8,7,steel);
  }
  function supply(y) {
    for (const side of [-1,1]) {
      const x=168+side*63;
      rect(x-61,y+4,122,57,rand()<.18 ? steel : '#5f7079');
      rect(x-59,y+6,118,53,'#263640');
      for (const dy of [10,54]) bolt(x+side*54,y+dy);
      fan(x-side*31,y+32,24);
      vent(x-15+side*12,y+11,30,31);
      const u=x+side*42;
      rect(u-10,y+12,20,23,ink);
      rect(u-7,y+16,14,15,slate);
      rect(u-5,y+43,10,5,side>0 ? amber : mint);
      if (rand()>.35) tag(x+side*12-14,y+45);
      lead(u,y+26,168+side*138,34+rand()*13,side>0 ? copper : blue);
    }
  }
  function switchBank(y) {
    for (let i=0;i<12;i++) {
      const x=52+i*19.5;
      for (const dy of [9,31]) {
        rect(x,y+dy,17,18,steel);
        rect(x+2,y+dy+3,13,11,ink);
        rect(x+4,y+dy+12,9,2,rand()>.4 ? amber : mint);
      }
    }
    rect(57,y+55,222,3,slate);
    for (const side of [-1,1]) {
      const n=rand()>.4 ? 4 : 2;
      const offset=rand()>.55 ? 0 : 2;
      const warm=rand()>.47;
      for (let k=0;k<n;k++) {
        const u=168+side*(9.75+(k+offset)*19.5);
        const color=(warm ? [amber,copper,paper] : [blue,mint,steel])[k%3];
        lead(u,y+18,168+side*(138+k*3),51-k*9,color);
      }
    }
  }
  function fabric(y,row) {
    rect(46,y+5,244,56,'#162b39');
    for(let k=0;k<8;k++) {
      const x=49+k*30;
      rect(x,y+9,28,43,'#466584');
      rect(x+2,y+11,23,38,ink);
      for(let j=0;j<5;j++)rect(x+4,y+14+j*6,19,2,'#35526b');
      rect(x+4,y+46,8,3,blue);
    }
    rect(50,y+54,235,2,steel);
    if(row===3||row===8) {
      rect(47,y+8,240,44,'#2a3940');
      vent(63,y+13,144,34);
      tag(231,y+22);
    } else {
      for(const side of [-1,1]){
        const n=rand()>.38?3:1;
        for(let j=0;j<n;j++)lead(168+side*(16+j*30),y+31,
          168+side*(132+5*j),43-9*j,[blue,mint,row%3?paper:amber][j]);
      }
    }
  }
  function door(type) {
    rect(0,0,width,height,ink);
    for (const side of [-1,1]) {
      const x=168+side*140;
      rect(x-13,top,26,pitch*12,slate);
      for (let k=0;k<4;k++) {
        const u=x-11+6*k;
        rect(u,top,5,pitch*12,[blue,slate,side>0 ? copper : mint,ink][k]);
        rect(u,top,1,pitch*12,steel);
      }
    }
    for (let row=0;row<12;row++) {
      if (type===2 && row%4===1) continue;
      const y=top+pitch*row;
      rect(42,y,252,65,row%3 ? '#364953' : '#4b606b');
      rect(42,y,252,2,steel);
      if (type===2 && row%4===0) {
        rect(42,y+3,252,130,'#334650');
        for (const x of [106,230]) {
          fan(x,y+68,57);
          for (const dx of [-53,53]) for (const dy of [12,119]) bolt(x+dx,y+dy);
        }
      } else if (type===2) {
        vent(49,y+5,238,56);
        if (row%4===2) {
          stamp(199,y+14,80,19,'FILTER '+(1+(row-2)/4),paper);
          lead(73,y+17,21,29,blue);
          lead(87,y+17,34,41,paper);
        }
      } else if(type===3) fabric(y,row);
      else if (type===1 && row!==5 && row<10) switchBank(y);
      else supply(y);
    }
    for (const x of [1,323]) {
      rect(x,top,11,816,slate);
      for (let j=0;j<24;j++) rect(x+3,top+j*34+8,5,12,ink);
      for (let j=0;j<6;j++) {
        const y=top+pitch*(2*j+1)-7;
        const u=x===1 ? 5 : 289;
        rect(u,y,42,17,ink);
        rect(u+4,y+3,34,3,steel);
        if ((j+type)%3===0) tag(u+7,y+4);
      }
    }
    stamp(23,8,175,31,doors[type]);
    rect(224,16,59,13,[amber,mint,steel,blue][type]);
    tag(291,16);
    vent(19,872,298,32);
  }
  return {door,rect,tag,vent,stamp};
}

// Keep the lit cores and their footprint together in a half-resolution
// emission atlas. Mips then carry the little pools of colour down the aisle.
function indicators() {
  return painted((doors.length+1)*width/2,height/2,(c,w,h)=>{
    c.fillStyle='#000';
    c.fillRect(0,0,w,h);
    c.scale(.5,.5);
    c.globalCompositeOperation='lighter';
    const rand=seeded(673);
    function pilot(x,y,hue,reach) {
      const glow=c.createRadialGradient(x,y,0,x,y,reach);
      glow.addColorStop(0,hue+'de');
      glow.addColorStop(.25,hue+'63');
      glow.addColorStop(1,hue+'00');
      c.fillStyle=glow;
      c.fillRect(x-reach,y-reach,reach*2,reach*2);
      c.fillStyle=hue;
      c.fillRect(x-4,y-2,9,4);
      c.fillStyle='#cfffff8b';
      c.fillRect(x-2,y-1,5,2);
    }
    for(let type=0;type<doors.length;type++) {
      for(let row=0;row<12;row++) {
        const y=top+pitch*row;
        if(type===3) {
          if(row===3||row===8)continue;
          for(let k=0;k<8;k++){
            if(rand()<.16)continue;
            const x=49+k*30;
            c.fillStyle=rand()<.75?'#245ccb':'#266eb1';
            for(let j=0;j<5;j++)c.fillRect(x+5,y+16+6*j,17,3);
          }
          for(let k=0;k<8;k++)if(rand()>.39)pilot(57+k*30,y+47,rand()>.17?'#287aff':'#70deff',24);
        } else if(type===2) {
          if(row%4===2)pilot(89,y+16,'#52e5dd',25);
        } else if(type===1&&row!==5&&row<10) {
          for(let k=0;k<12;k++)if(rand()>.29)pilot(60+k*19.5,y+43,rand()>.25?'#27b7e8':'#60efa5',19);
        } else {
          if(rand()>.33)pilot(63,y+45,'#39c9f0',25);
          if(rand()>.74)pilot(273,y+45,'#fbb35f',16);
        }
      }
      c.translate(width,0);
    }
    c.translate(shutter[0],shutter[1]);
    pilot(42,24,'#49ebca',8);
    pilot(42,32,'#2f98ff',7);
  });
}

// The observation panels are sealed parts of the existing cabinets. Intersect
// an eye ray with a second row behind the sheet, never opening the baked hull.
// The same rays work from below the floor in the reflected camera.
function sightGlass(fronts,glow,worn,power,shutterUV) {
  const varyings='varying vec3 ray, site; varying vec2 halfPane;';
  return new ShaderMaterial({
    uniforms:{fronts:{value:fronts},glow:{value:glow},worn:{value:worn},shutterUV:{value:shutterUV},power},
    vertexShader:varyings+`
      void main() {
        mat4 pane=modelMatrix*instanceMatrix;
        vec4 p=pane*vec4(position,1.);
        vec3 eye=p.xyz-cameraPosition;
        ray=vec3(dot(eye,normalize(pane[0].xyz)),eye.y,-dot(eye,pane[2].xyz));
        halfPane=.5*vec2(length(pane[0].xyz),length(pane[1].xyz));
        site=vec3((2.*uv-1.)*halfPane,p.y);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:varyings+`
      uniform sampler2D fronts, glow, worn;
      uniform vec4 shutterUV;
      uniform float power;
      vec3 brace(vec3 colour,float at,vec2 slope,vec3 hit) {
        vec2 q=vec2(site.x,site.z)+slope*at;
        float lip=min(halfPane.x-abs(q.x)-.11,2.245-q.y);
        float aa=clamp(fwidth(lip),.002,.044);
        float mask=(1.-smoothstep(-aa,aa,lip))*step(at,hit.z);
        float steel=.36+.64*smoothstep(-.04,0.,lip);
        vec3 tint=q.y<.35?vec3(.37,.173,.035):vec3(.068,.115,.16);
        colour*=.58+.42*smoothstep(.0,.23,abs(hit.z-at));
        return mix(colour,tint*steel*smoothstep(-.1,.19,q.y),mask);
      }
      void main() {
        bool east=halfPane.x>1.5;
        float depth=east?11.2:5.6;
        vec3 span=vec3(halfPane.x-sign(ray.x)*site.x,ray.y>0.?2.4-site.z:site.z,depth);
        vec3 reach=span/max(abs(ray),vec3(.00001));
        vec3 start=vec3(site.x,site.z,0.);
        vec3 p=start+min(min(reach.x,reach.y),reach.z)*ray;
        bool side=reach.x<reach.z;
        float slot=side?p.z/.8:round(2.5*halfPane.x)*(.5+.5*p.x/halfPane.x);
        float bank=mod(floor(slot)+(side?(p.x>0.?3.:0.):2.),7.);
        float door=bank<2.?3.:mod(bank-2.,4.);
        bool shut=bank==0.||bank==2.||bank==5.;
        float column=side&&p.x>0.?-slot:slot;
        vec2 local=vec2(.8*(fract(column)-.5),p.y-1.155);
        vec2 opening=vec2(.65,2.04);
        vec4 card=shut?shutterUV:vec4((door+.005)/${doors.length+1}.,.003,.99/${doors.length+1}.,.994);
        // Derivatives of the continuous column keep the last few doors
        // mip-filtered without sampling a whole atlas across a tile seam.
        vec2 coord=vec2(.8*column,p.y);
        vec2 dx=dFdx(coord),dy=dFdy(coord);
        vec2 tile=card.xy+card.zw*clamp(.5+local/opening,0.,1.);
        float aa=clamp(.5*(abs(dx.x)+abs(dy.x)),.003,.052);
        dx*=card.zw/opening;
        dy*=card.zw/opening;
        vec2 floorDx=dFdx(p.xz),floorDy=dFdy(p.xz);
        vec2 footprint=max(vec2(.004),abs(floorDx)+abs(floorDy));
        float marks=texture2D(worn,site.xy*.46).r;
        vec3 colour;
        if(reach.y<min(reach.x,reach.z)){
          float edge=halfPane.x-abs(p.x);
          vec2 seams=.6*abs(fract(p.xz/.6+.5)-.5);
          vec2 joint=(1.-smoothstep(vec2(0.),footprint,seams))*.004/footprint;
          if(ray.y>0.) {
            float tray=smoothstep(.06,.11,edge)*(1.-smoothstep(.46,.5,edge));
            float rungs=1.-smoothstep(.018,.022+footprint.y,abs(mod(p.z,.25)-.125));
            float rail=1.-smoothstep(.017,.043,abs(abs(edge-.28)-.21));
            colour=vec3(.018,.033,.053)*(1.-max(joint.x,joint.y));
            colour+=vec3(.092,.153,.21)*(rail+tray*rungs*.43);
          } else {
            float spill=exp(-2.6*edge)*(.48+.36*cos(7.854*p.z)+.16*cos(2.94*p.z));
            float grime=textureGrad(worn,p.xz*.26,floorDx*.26,floorDy*.26).r;
            float stripe=(1.-smoothstep(.023,.033+footprint.x,abs(edge-.18)))*min(1.,.06/footprint.x);
            colour=mix(vec3(.32,.396,.44),vec3(1.,.54,.032),stripe);
            colour*=(1.-.54*max(joint.x,joint.y))*(.81+.38*grime)*(.35+.65*power);
            colour+=spill*vec3(.052,.275,1.12)*power;
            colour*=smoothstep(0.,.23,min(edge,depth-p.z));
          }
        } else {
          vec3 face=textureGrad(fronts,tile,dx,dy).rgb;
          vec3 leds=textureGrad(glow,tile,dx,dy).rgb;
          // The same 800 mm frame as the physical bays. The folded return
          // shades the insert while the flat of the stile catches the tubes.
          vec2 jamb=.5*opening-abs(local);
          float lip=min(jamb.x,jamb.y);
          vec3 key=(side?p.x<0.:slot<2.)?vec3(.015,.56,.48):vec3(1.,.5,.035);
          vec3 frame=mix(vec3(.84,.91,.94),vec3(.19,.32,.37),smoothstep(-.034,-.013,lip));
          frame*=1.-.8*smoothstep(.385-aa,.4+aa,abs(local.x));
          if(p.y<.104||(p.y>2.19&&local.x<-.29))frame=key;
          float wash=.55+.45*smoothstep(0.,.09,lip);
          colour=mix(frame,face*wash,smoothstep(-aa,aa,lip));
          colour*=vec3(.87,.97,1.07)*(.28+.72*power)*(.72+.28*smoothstep(.09,1.85,p.y));
          colour+=leds*vec3(.7,1.63,2.4)*power;
          float rail=1.-smoothstep(.008,.035,abs(local.x+.295));
          if(!shut)colour+=rail*vec3(.04,.19,.48)*power*smoothstep(.0,.04,jamb.y);
          colour*=smoothstep(.01,.09,p.y)*(1.-smoothstep(2.26,2.37,p.y));
          colour*=.57+.43*smoothstep(.0,.51,side?depth-p.z:halfPane.x-abs(p.x));
        }
        if(!east)colour.gb=mix(colour.gb,colour.bg,.39);
        vec2 slope=ray.xy/max(.003,ray.z);
        colour=brace(colour,6.4,slope,p);
        colour=brace(colour,2.4,slope,p);
        vec2 border=halfPane-abs(site.xy);
        float shade=smoothstep(0.,.11,min(border.x,border.y));
        colour*=(.29+.71*shade)*(.55+.45*smoothstep(.0,.88,p.z))*(1.-.31*p.z/depth);
        vec3 dir=normalize(ray);
        float sheen=pow(1.-max(.0,dir.z),3.);
        float skim=smoothstep(.04,.47,dir.y);
        colour+=vec3(.036,.062,.076)*(.06+sheen+skim*(.54+.46*marks));
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// The last column holds the chiller coils and serial plates. Merge stamps
// per visibility group, so neither extra labels nor variants add draw calls.
export function returnPanels(worn=null) {
  const tiles = new Map();
  const margin=doors.length*width;
  const map=painted(margin+width,height,(c,w,h)=>{
    function tile(id,x,y,dx,dy) {
      c.setTransform(1,0,0,1,x,y);
      tiles.set(id,[(x+1)/w,1-(y+dy-1)/h,(dx-2)/w,(dy-2)/h]);
    }
    for (let i=0;i<doors.length;i++) {
      tile(i,width*i,0,width,height);
      press(c,182+i).door(i);
    }
    const {rect,tag,vent,stamp}=press(c,309);
    tile('coil',margin+8,8,256,256);
    rect(0,0,256,256,'#071016');
    for(let x=1;x<256;x+=6) {
      rect(x,0,3,256,'#13222b');
      rect(x,0,1,256,'#263741');
    }
    for(const y of [48,126,204])rect(0,y,256,5,'#0d1922');
    const shade=c.createRadialGradient(128,128,32,128,128,123);
    shade.addColorStop(0,'#02070a00');
    shade.addColorStop(1,'#02070ae6');
    rect(0,0,256,256,shade);
    tile('shutter',margin+shutter[0],shutter[1],shutter[2],shutter[3]);
    rect(0,0,60,240,slate);
    rect(2,2,56,236,'#a0b4bc');
    rect(3,3,54,233,'#f3f5ee');
    rect(4,4,52,231,'#e6efee');
    rect(8,17,12,40,steel);
    for(let k=0;k<13;k++) {
      rect(9,18+k*3,10,2,ink);
      rect(9,20+k*3,10,1,paper);
    }
    rect(35,19,14,18,ink);
    for(const y of [24,32])rect(38,y-2,8,4,slate);
    rect(46,110,7,30,steel);
    rect(47,111,5,28,ink);
    rect(49,114,2,20,slate);
    rect(48,135,3,2,amber);
    for(const x of [5,53])for(const y of [6,232])rect(x,y,2,2,slate);
    tile('rating',margin+8,272,152,50);
    rect(0,0,152,50,ink);
    stamp(4,4,144,21,'CDU  /  EC',paper);
    tag(7,30);
    rect(42,31,94,3,steel);
    rect(42,37,67,3,steel);
    tile('vent',margin+8,336,152,192);
    vent(0,0,152,192);
    tile('log',margin+170,336,154,192);
    rect(0,0,154,192,'#c4bda7');
    rect(3,2,148,181,'#e7e3cf');
    stamp(7,8,140,23,'FILTER LOG');
    for(let i=0;i<5;i++){
      rect(17,46+i*22,114,2,'#819091');
      rect(17,49+i*22,8,8,slate);
      rect(33,51+i*22,i%2?64:46,3,'#728384');
      if(i===4)continue;
      c.beginPath();
      c.moveTo(102,53+i*22);
      c.lineTo(110+i,58+i*22);
      c.lineTo(123-i,40+i*22);
      c.lineWidth=3;
      c.strokeStyle='#224a78';
      c.stroke();
    }
    tag(17,161);
    for (let i=0;i<24;i++) {
      const exhaust=i<16;
      const n=exhaust ? i+1 : 2+(i-16)*3;
      const id=(exhaust ? 'B' : 'C')+String(n).padStart(2,'0');
      tile(id,margin+4+(i%2)*168,546+Math.floor(i/2)*30,160,27);
      stamp(0,0,160,27,id+(exhaust ? ' / EXHAUST' : ' / NORTH'));
    }
  });
  const glow=indicators();
  const material=new MeshStandardMaterial({map,roughness:.54,metalness:.25,
    emissiveMap:glow,emissive:0xffffff,emissiveIntensity:.87});
  const faces=[];
  function face(id,x,y,z,w,h,angle=Math.PI) {
    const [u,v,du,dv]=tiles.get(id);
    const plane=new PlaneGeometry(w,h);
    const uv=plane.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,u+du*uv.getX(i),v+dv*uv.getY(i));
    if (typeof angle==='number') plane.rotateY(angle);
    else plane.applyQuaternion(angle);
    faces.push(plane.translate(x,y,z));
  }
  function mount(group) {
    const mesh=new Mesh(mergeGeometries(faces),material);
    mesh.receiveShadow=true;
    group.add(mesh);
    faces.length=0;
  }
  const power={value:1};
  return {face,mount,glass:sightGlass(map,glow,worn,power,tiles.get('shutter')),feed(value){
    power.value=value;
    material.emissiveIntensity=1.72*value;
  }};
}

// Visible bundle exits share the pitch and socket centres on the stamp.
// Local +X points left on these doors, which face down the negative Z axis.
export function wireDoor(f, x, y, z, w, h, type, index, exhaust=false) {
  const side=index%2 ? 1 : -1;
  const rail=x+side*w*.419;
  f.box(rail,y,z-.016,w*.093,h*.89,.041,0x1b303c);
  for (const [i,color] of jackets.entries()) {
    const k=i*2-1;
    const u=rail+k*.014*side;
    f.box(u,y,z-.041,.019,h*.884,.015,color);
    if (!exhaust) continue;
    // The rear take-offs turn into the lid beside the front riser grommets.
    const lid=x+side*(.155+k*.017);
    f.cable([[u,1.898,z-.041],[u,1.986,z-.065],[u,2.134,z-.061],
      [u,2.235,z+.009],[lid,2.317,z+.113],[lid,2.285,z+.212],
      [lid,2.19,z+.249]],.012,color,11);
  }
  if (exhaust) {
    f.box(rail,2.061,z-.062,.078,.036,.051,0x19262f);
    f.box(x+side*.155,2.21,z+.249,.123,.047,.112,0x293d47);
  }
  for (const row of [1,4,7,10]) {
    const v=y+h*(.5-(top+pitch*row+23)/height);
    f.box(rail,v,z-.052,.088,.034,.03,0x19262f);
    f.box(rail+.031*side,v,z-.071,.014,.021,.009,0x9da9aa);
  }
  function branch(row,span) {
    const v=y+h*(.5-(top+pitch*row+(type===1?39:26))/height);
    for (const [i,color] of jackets.entries()) {
      const k=i*2-1;
      const port=x+side*(w*span+k*.021);
      f.box(port,v,z-.023,.037,.037,.049,0x8699a1);
      f.cable([[port,v,z-.04],[port,v-.013,z-.079],
        [port+(rail-port)*.35,v-.063+k*.016,z-.105],
        [rail+side*k*.014,v-.114+k*.022,z-.095],
        [rail+side*k*.014,v-.194,z-.048]],.009,color,8);
    }
    f.box(rail,v-.19,z-.057,.084,.043,.033,0x19262f);
    f.box(rail,v-.19,z-.076,.054,.022,.009,0xd6d7be);
  }
  const row=1+(Math.abs(index)%3)*3;
  branch(row,type===1 ? .174 : .3125);
  if (type===1) branch(row===7 ? 2 : 8,.06);
}

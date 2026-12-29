import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dock, pose, stride, travel } from './motion.mjs';
import { seeded } from './fabrication.mjs';

// All lengths are metres. Bones point down -Y; the technician looks along +Z.
const { sin, cos, PI, atan2, sqrt, hypot, min, max } = Math;
const tau = 2 * PI;
const v = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const up = v(0,1,0);
const rot = (x=0,y=0,z=0) => new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'));
const clamp = T.MathUtils.clamp;
const lerp = T.MathUtils.lerp;
const ease = (a,b,t) => T.MathUtils.smoothstep(t,a,b);
const turn = a => atan2(sin(a), cos(a));
const sides = [-1,1];
const ankle = .095, thigh = .423, shin = .409, arm = .299, forearm = .253;

// A one-row ORM swatch book lets painted metal, glass beads, leather and
// cloth live in one indexed mesh per bone, without flattening their finishes.
const finishes = [[.87,0],[.57,0],[.33,.09],[.29,.73],[.68,.04],[.38,.2]];
const swatches = new T.DataTexture(Uint8Array.from(finishes.flatMap(
  ([rough,metal]) => [255,rough*255,metal*255,255])),finishes.length,1);
swatches.needsUpdate = true;
const surface = new T.MeshStandardMaterial({
  vertexColors:true, metalness:1, roughness:1, roughnessMap:swatches, metalnessMap:swatches,
});
// The swatch UV is constant within each part. Anchor the weave and wear to the
// local cut of the fabric so it travels with the arm, not the camera.
surface.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 grainAt; varying float textile;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      grainAt=position;
      textile=floor(uv.x*6.);
    `);
  shader.fragmentShader=`
    varying vec3 grainAt;
    varying float textile;
    float fiberHash(vec2 n){
      vec3 f=fract(vec3(n.xyx)*vec3(.1031,.1467,.11369));
      f+=dot(f,f.yzx+31.71);
      return fract((f.x+f.y)*f.z);
    }
    float clothNoise(vec2 p){
      vec2 i=floor(p), u=smoothstep(vec2(0.),vec2(1.),fract(p));
      return mix(mix(fiberHash(i),fiberHash(i+vec2(1,0)),u.x),
                 mix(fiberHash(i+vec2(0,1)),fiberHash(i+1.),u.x),u.y);
    }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 pattern=vec2(grainAt.x+grainAt.z*.638,grainAt.y-grainAt.z*.34);
      vec2 twill=pattern*337.;
      float fleck=clothNoise(twill)-.5;
      float rubbed=clothNoise(pattern*29.+31.2);
      float dirt=clothNoise(pattern*12.-17.);
      float cloth=1.-step(.5,textile);
      float leather=1.-step(.5,abs(textile-1.));
      float tape=step(4.5,textile);
      float weave=sin((twill.x+twill.y*.5)*6.28)*sin((twill.y-twill.x*.32)*6.28);
      weave*=1.-smoothstep(.18,.58,length(fwidth(twill)));
      float seam=sin(pattern.y*157.+pattern.x*39.+4.5*dirt+.3*rubbed);
      float valley=pow(max(0.,seam),4.)*smoothstep(.13,.8,dirt);
      float crease=cloth*(.09*seam-.26*valley);
      float drape=(rubbed-.54)*.17+fleck*.27+.09*weave+crease;
      diffuseColor.rgb*=1.+drape*(.17+.8*cloth+.4*leather);
      diffuseColor.rgb*=1.-(.07+cloth*.12+leather*.19)*pow(1.-dirt,2.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.205,.163,.106),
        smoothstep(.7,.86,dirt)*(.066*cloth+.175*leather));
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.115*fleck+.12*(rubbed-.46),.14,.98);
    `).replace('#include <opaque_fragment>',`
      float grazing=1.-max(0.,dot(normal, normalize(vViewPosition)));
      outgoingLight+=pow(grazing,3.5)*(.083*cloth+.029*leather)*vec3(.69,.74,.77);
      outgoingLight+=diffuseColor.rgb*tape*(.16+.21*rubbed);
      #include <opaque_fragment>`);
};
const leather = c => [c,1], enamel = c => [c,2], steel = c => [c,3];
const rubber = [0x202832,4], tape = [0xe7f1df,5], alloy = steel(0xb5bfcc);
const navy = 0x294668, indigo = 0x294d70, denim = 0x35618b, seam = 0x587da0;
const amber = enamel(0xffb11c), coral = enamel(0xf35a20), mint = enamel(0x22ccbd);
const tan = leather(0x895332), hide = leather(0x613924), brass = steel(0xe8b75b);

function group(parent,name) {
  const node = new T.Group();
  node.name = name;
  parent.add(node);
  return node;
}

function sheet(points, indices) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Cross-sections run bottom to top: [height, half width, half depth, Z,
// X, bias fold]. Small asymmetric folds break the silhouette at flex points.
function loft(rows,n,power) {
  const points = [], indices = [];
  const round = x => Math.sign(x)*Math.abs(x)**power;
  rows.forEach(([y,w,d,z=0,x=0,fold=0],j) => {
    for (let i=0;i<n;i++) {
      const a = tau*i/n;
      points.push(x+round(sin(a))*w+fold*.21*sin(3*a), y+fold*sin(a+.8),
        z+round(cos(a))*d+fold*.17*sin(a*4));
      const k = j*n+i, l = j*n+(i+1)%n;
      if (j) indices.push(k-n,l-n,k,l-n,l,k);
    }
  });
  for (const side of sides) {
    const row = side<0 ? 0 : rows.length-1;
    const start = points.length/3;
    points.push(...points.slice(row*n*3,(row+1)*n*3));
    for (let i=1;i<n-1;i++) {
      if (side<0) indices.push(start,start+i+1,start+i);
      else indices.push(start,start+i,start+i+1);
    }
  }
  return sheet(points,indices);
}

class Parts {
  pieces = [];

  add(paint,g,x=0,y=0,z=0,q) {
    if (q) g.applyQuaternion(q);
    if (x || y || z) g.translate(x,y,z);
    const [rgb,finish] = Array.isArray(paint) ? paint : [paint,0];
    const count = g.attributes.position.count;
    if (!g.index) g.setIndex(Array.from({length:count},(_,i)=>i));
    const color = new T.Color(rgb);
    const colors = new Float32Array(count*3), uv = new Float32Array(count*2);
    for (let i=0;i<count;i++) {
      color.toArray(colors,i*3);
      uv[i*2] = (finish+.5)/finishes.length;
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    g.setAttribute('uv',new T.BufferAttribute(uv,2));
    this.pieces.push(g);
  }

  box(c,x,y,z,w,h,d,r=0,q) {
    this.add(c,r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),x,y,z,q);
  }

  oval(c,x,y,z,w,h,d,q,n=10) {
    this.add(c,new T.SphereGeometry(1,n,Math.ceil(n*.6)).scale(w,h,d),x,y,z,q);
  }

  shell(c,rows,n=14,power=1,x=0,y=0,z=0,q) {
    this.add(c,loft(rows,n,power),x,y,z,q);
  }

  bar(c,r,a,b,n=8) {
    const axis = v(...b).sub(v(...a));
    const center = v(...a).add(v(...b)).multiplyScalar(.5);
    this.add(c,new T.CylinderGeometry(r,r,axis.length(),n),center.x,center.y,center.z,
      new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
  }

  wire(c,r,path,steps=path.length*2) {
    this.add(c,new T.TubeGeometry(new T.CatmullRomCurve3(path.map(p=>v(...p))),steps,r,5));
  }

  loop(c,x,y,z,r,t,q) {
    this.add(c,new T.TorusGeometry(r,t,6,22),x,y,z,q);
  }

  strip(c,pairs) {
    const indices = [];
    for (let i=2;i<pairs.length;i+=2) indices.push(i-2,i-1,i,i-1,i+1,i);
    this.add(c,sheet(pairs.flat(),indices));
  }
}

function part(parent,name,build,cast=true,material=surface) {
  const parts = new Parts();
  build(parts);
  const mesh = new T.Mesh(mergeGeometries(parts.pieces),material);
  mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = !material.transparent;
  parent.add(mesh);
  return mesh;
}

function vest(p) {
  const lime = 0xc4d928, edge = 0xe5762a;
  const profile = [
    [.056,.173,.122], [.071,.175,.126], [.095,.171,.124], [.14,.163,.116],
    [.184,.159,.113], [.229,.161,.115], [.29,.17,.126,.006], [.368,.184,.138,.01],
    [.411,.185,.131,.009], [.462,.17,.111,.004], [.493,.151,.092], [.52,.081,.077],
  ];
  p.shell(lime,profile,24,.88);
  for (const [i,color] of [[0,edge],[2,tape],[4,tape]]) {
    p.shell(color,profile.slice(i,i+2).map(([y,w,d])=>[y,w+.003,d+.003]),24,.88);
  }
  for (const s of sides) {
    const strap = [], binding = [];
    for (const front of [1,-1]) {
      const path = profile.slice(5,-1);
      if (front<0) path.reverse();
      for (const [y,w,d,z=0] of path) {
        for (const t of [-1,1]) {
          const a = .68*s+t*.164;
          strap.push([w*Math.sign(a)*Math.abs(sin(a))**.88,y,z+front*(d*cos(a)**.88+.003)]);
        }
      }
      binding.push(...(front>0 ? [[s*.179,.349,.002],[s*.157,.407,.083],[s*.146,.473,.067]]
        : [[s*.137,.497,0],[s*.152,.473,-.06],[s*.165,.402,-.067],[s*.179,.349,-.012]]));
    }
    p.strip(tape,strap);
    p.wire(edge,.006,binding);
    p.wire(edge,.006,[[0,.282,.136],[s*.041,.378,.151],[s*.082,.47,.106],[s*.078,.513,.061]]);
    const collar = [[s*.011,.447,.149],[s*.072,.422,.142],[s*.014,.506,.098],[s*.082,.522,.06]];
    p.strip(navy,s<0 ? [collar[1],collar[0],collar[3],collar[2]] : collar);
  }
  p.strip(navy,[[0,.278,.136],[.002,.278,.136],[-.042,.377,.151],[.042,.377,.151],
    [-.082,.47,.105],[.082,.47,.105],[-.078,.515,.06],[.078,.515,.06]]);
  p.shell(navy,[[.509,.088,.081],[.544,.077,.072,.004]],16);
  const zip = [[0,.06,.128],[0,.118,.124],[0,.183,.117],[0,.225,.12],[0,.286,.137]];
  p.wire(edge,.009,zip);
  p.wire(0x694b27,.0025,zip.map(([x,y,z])=>[x,y,z+.008]));
  p.box(alloy,0,.275,.148,.012,.033,.009);
  // Radio, badge pocket and a short coiled lead across the shoulder.
  p.box(rubber,-.104,.38,.133,.063,.091,.025,.006,rot(.04,-.33,-.05));
  for (let i=0;i<4;i++) p.box(0x495263,-.104,.374+i*.008,.146,.046,.003,.004,0,rot(0,-.33));
  p.box(amber,-.102,.412,.146,.02,.006,.004);
  p.wire(rubber,.004,[[-.116,.419,.132],[-.125,.49,.079],[-.108,.516,.015],[-.098,.498,-.061]]);
  p.box(0xe0e7db,.076,.306,.132,.081,.052,.008,0,rot(.16,.29));
  p.box(navy,.076,.317,.138,.071,.012,.003,0,rot(.16,.29));
  p.box(0x7b8a8d,.069,.297,.141,.046,.006,.003,0,rot(.16,.29));
  p.box(navy,0,.351,-.134,.163,.073,.012,.005,rot(-.1));
  for(let i=0;i<3;i++) p.box(tape,-.048+.037*i,.352,-.142,.019,.047,.004,0,rot(-.1,0,-.38));
  for(const side of sides){
    p.wire(0x819132,.002,[[side*.116,.31,-.104],[side*.138,.359,-.087],[side*.143,.382,-.078]]);
    p.wire(0x91ac21,.002,[[side*.14,.176,-.064],[side*.157,.252,-.056],[side*.161,.35,-.069]]);
  }
}

function belt(p) {
  p.shell(indigo,[[-.103,.141,.095,-.018],[-.059,.182,.122,-.013],
    [.01,.179,.125,-.007],[.058,.166,.112]],18,.83);
  p.shell(hide,[[.007,.182,.128,-.006],[.059,.177,.126]],18,.86);
  p.box(alloy,0,.034,.128,.085,.05,.016,.006);
  p.box(hide,0,.034,.139,.063,.032,.008);
  p.box(brass,-.028,.034,.144,.038,.007,.006);
  for (const s of sides) {
    for (const t of [.52,1.09,2.29,2.83]) {
      p.box(tan,s*.18*sin(t),.034,.129*cos(t)-.002,.025,.061,.016,0,rot(0,s*t));
    }
    p.box(0x31567b,s*.085,-.04,-.125,.108,.113,.016,.007,rot(.1,-s*.25));
    p.box(seam,s*.085,-.003,-.135,.102,.007,.005,0,rot(.1,-s*.25));
  }
  p.box(hide,-.19,-.031,-.028,.089,.175,.17,.016);
  for (let i=0;i<4;i++) {
    const z = -.081+i*.039;
    const h = .055+.012*(i%3);
    p.bar(rubber,.014,[-.211,-.05,z],[-.21,h,z]);
    p.bar([coral,amber,alloy,mint][i],.012,[-.21,h-.021,z],[-.21,h+.003,z]);
    p.box(tan,-.235,-.036,z,.031,.112,.038,.008);
  }
  p.box(hide,-.251,-.004,-.023,.012,.028,.16);
  for(const z of [-.083,.036]) p.bar(brass,.006,[-.254,-.004,z],[-.26,-.004,z]);
  p.box(tan,.193,-.026,-.055,.083,.162,.139,.014);
  p.box(hide,.235,-.012,-.055,.014,.075,.142,.004);
  p.bar(brass,.01,[.239,-.031,-.055],[.245,-.031,-.055]);
  p.box(rubber,.19,-.004,.065,.059,.083,.069,.012);
  p.bar(amber,.031,[.216,-.003,.066],[.226,-.003,.066],14);
  p.bar(rubber,.017,[.224,-.003,.066],[.229,-.003,.066],12);
}

function boot(p) {
  // Heel and toe lugs are the pivots for foot roll.
  for (const z of [-.054,-.033,-.012,.012,.068,.091,.114,.137,.16,.18]) {
    p.box(rubber,0,.006,z,z<0?.105:z>.165?.077:.119,.012,.018);
  }
  p.shell(rubber,[[.01,.061,.131,.061],[.018,.066,.136,.061],[.035,.065,.135,.062]],16,.54);
  p.shell(leather(0x422d23),[[.034,.066,.136,.062],[.044,.065,.134,.062]],16,.56);
  p.shell(tan,[[.042,.063,.132,.062],[.064,.065,.13,.062],[.082,.063,.121,.057],
    [.092,.061,.101,.041],[.106,.057,.074,.013],[.137,.055,.065,.001],[.17,.061,.069]],16,.65);
  p.shell(hide,[[.142,.061,.069],[.148,.066,.074],[.167,.066,.074],[.176,.059,.068]],12);
  p.wire(hide,.004,[[-.059,.055,.122],[-.046,.084,.131],[0,.092,.136],[.046,.084,.131],[.059,.055,.122]]);
  for (const s of sides) {
    p.box(hide,s*.056,.092,-.017,.012,.079,.035,0,rot(.32));
    for(let i=0;i<17;i++){
      const z=-.044+.012*i;
      const x=s*(.064-.32*Math.max(0,z-.128));
      p.box(0xc89856,x,.045,z,.003,.002,.006);
    }
    for (let i=0;i<4;i++) {
      const y = .1+i*.011, z = .111-i*.013;
      p.bar(0x30241c,.003,[s*.033,y,z],[-s*.033,y+.01,z-.011],5);
      p.oval(brass,s*.033,y,z,.005,.005,.005,null,6);
    }
  }
}

function leg(parent,s) {
  const upper = part(parent,'Thigh',p=>{
    p.shell(denim,[[-.461,.05,.05],[-.435,.075,.078],[-.404,.079,.084,.002,0,.008],
      [-.363,.076,.076],[-.332,.08,.084,.002,0,-.018],[-.305,.08,.084,.002,0,.009],
      [-.217,.087,.096],[-.119,.095,.108,-.008],[-.032,.1,.112,-.01],[.046,.077,.085]],14);
    p.wire(indigo,.003,[[s*.075,-.412,.014],[s*.083,-.262,.006],[s*.094,-.147,.002],[s*.096,-.042,.009]]);
    p.box(indigo,s*.083,-.204,-.012,.022,.135,.106,.007);
    p.box(0x436c95,s*.095,-.155,-.012,.014,.039,.114,0,rot(.04));
    p.bar(alloy,.006,[s*.101,-.165,-.011],[s*.106,-.165,-.011]);
  });
  const lower = part(parent,'Shin',p=>{
    p.shell(indigo,[[-.376,.066,.07],[-.37,.077,.08,.005,0,-.003],[-.35,.078,.081,.007,0,-.006],
      [-.339,.069,.074,.004,0,.008],[-.322,.073,.078,.002,0,.015],[-.289,.066,.068],
      [-.198,.067,.079,-.01],[-.143,.075,.088,-.013],[-.084,.07,.079,-.003,0,.008],
      [-.067,.075,.08,.003,0,-.013],[-.045,.071,.073],[.006,.08,.079],[.044,.067,.062]],14);
    p.wire(denim,.003,[[s*.076,-.354,0],[s*.067,-.263,0],[s*.075,-.135,.003],[s*.07,-.05,.006]]);
    p.shell(denim,[[-.376,.077,.081],[-.363,.078,.083,0,0,-.005]],14);
    p.oval(0x263c54,0,-.004,.046,.074,.088,.047);
    p.oval(0x344f6e,0,-.006,.07,.062,.075,.027);
  });
  return { s,upper,lower,boot:part(parent,'Boot',boot),plant:v(),from:v(),pitch:0,lift:0 };
}

const umber = leather(0x38241e);
const skinJo = leather(0xda9765), skinMax = leather(0xecaf7a);
function face(p,jo) {
  const skin = jo ? skinJo : skinMax;
  p.shell(skin,[[-.107,.028,.031,.056],[-.1,.044,.044,.049],[-.085,jo?.052:.062,.064,.029],
    [-.058,.072,.083,.011],[-.028,.084,.096,.004],[-.013,.084,.097,0],
    [.006,.082,.094,-.002],[.021,.083,.1,-.001],[.066,.086,.092,-.005],[.098,.061,.075]],20,.85);
  p.shell(skin,[[-.049,.011,.007,.098],[-.041,.015,.013,.103],[-.034,.012,.014,.105],
    [-.012,.008,.012,.092],[.018,.009,.008,.09]],10);
  for (const s of sides) {
    p.oval(skin,s*.012,-.043,.104,.008,.006,.008,null,8);
    p.oval(0x874735,s*.009,-.046,.108,.004,.002,.004,null,6);
    p.oval(skin,s*.082,-.019,-.013,.014,.027,.018,null,9);
    p.wire(umber,jo?.003:.004,[[s*.013,.014,.101],[s*.032,.019,.095],[s*.044,.019,.089],[s*.057,.013,.08]]);
    p.wire(umber,.002,[[s*.018,-.005,.096],[s*.033,.001,.095],[s*.048,-.003,.087]],5);
    p.oval(umber,s*.076,.003,-.002,.015,.046,.031,rot(.25,.21*s),9);
  }
  p.oval(jo?0xc57358:0xd48b67,0,-.068,.094,.017,.004,.004);
  p.wire(0x814432,.002,[[-.023,-.063,.091],[0,-.065,.097],[.023,-.062,.091]],6);
  p.shell(umber,[[-.071,.048,.045,-.052],[-.049,.073,.063,-.048],
    [-.013,.086,.073,-.042],[.046,.091,.092,-.022],[.073,.08,.086,-.012]],16);
}

function helmet(p) {
  const blue = enamel(0x1767b8), rim = enamel(0x0d3d71), rib = enamel(0x237ad0);
  p.shell(blue,[[.034,.117,.128,-.006],[.057,.114,.125,-.007],
    [.091,.108,.12,-.009],[.122,.093,.106,-.011],[.145,.066,.082,-.013],
    [.156,.039,.057,-.016],[.158,.013,.021,-.015]],24);
  p.shell(rim,[[.024,.123,.146,.009],[.032,.126,.15,.012]],24);
  p.shell(blue,[[.031,.126,.15,.012],[.036,.126,.15,.012],[.043,.119,.127,-.004]],24);
  const random=seeded(215);
  for(let i=0;i<35;i++){
    const a=random()*tau, length=random()*.095+.023;
    const y=.034+random()*.004;
    p.bar(i%3?0x5691b8:0x2e5b9f,.00086,
      [.124*cos(a),y,.148*sin(a)+.012],[.124*cos(a+length),y+.001,.148*sin(a+length)+.012],4);
  }
  for (const s of sides) {
    p.wire(rib,.007,[[s*.034,.057,.112],[s*.034,.112,.093],[s*.03,.15,.046],
      [s*.029,.157,-.013],[s*.031,.145,-.079],[s*.035,.106,-.115],[s*.035,.055,-.126]],16);
    for (let j=0;j<3;j++) p.box(rim,s*(.108-j*.001),.081,.001+j*.013,.005,.019,.006,
      0,rot(-.42,s*j*.12,-s*.25));
    // Pivoting ear defenders, suspension clip and temple of safety glasses.
    p.box(rim,s*.117,.051,-.019,.027,.035,.051,.005);
    p.bar(rubber,.008,[s*.119,.07,-.019],[s*.128,.001,-.023]);
    p.bar(alloy,.008,[s*.128,.053,-.018],[s*.137,.053,-.018]);
    p.oval(rubber,s*.101,-.015,-.021,.028,.054,.043);
    p.oval(enamel(0x384957),s*.124,-.014,-.021,.018,.046,.036);
    p.bar(rubber,.026,[s*.13,-.013,-.021],[s*.144,-.013,-.021],12);
    p.bar(steel(0x657985),.019,[s*.143,-.013,-.021],[s*.146,-.013,-.021],12);
    p.box(amber,s*.147,-.013,-.021,.003,.003,.025);
    p.wire(rubber,.004,[[0,.006,.109],[s*.044,.008,.104],[s*.071,.009,.083],[s*.091,.006,-.008]]);
    p.wire(steel(0x7d9ea8),.0013,[[s*.011,.002,.108],[s*.021,-.021,.103],
      [s*.055,-.017,.09],[s*.071,.009,.083]]);
  }
  p.box(rubber,0,.018,-.128,.098,.026,.013,.004);
  p.bar(0x425267,.018,[0,.016,-.128],[0,.016,-.142],12);
  p.box(tape,0,.016,-.143,.022,.004,.002);
  p.box(tape,0,.071,.116,.049,.023,.005,0,rot(-.16));
  p.box(rim,0,.072,.12,.032,.006,.002);
}

function hair(p) {
  p.shell(umber,[[-.267,.008,.01,-.111,.026],[-.24,.027,.023,-.1,.012],
    [-.193,.041,.032,-.093,.005],[-.154,.05,.039,-.1],[-.12,.053,.051,-.106],
    [-.074,.049,.047,-.098],[-.026,.043,.041,-.071],[.003,.031,.033,-.037]],14);
  for (let i=-3;i<=3;i++) {
    const x = i*.012;
    const wave = (i%2)*.012;
    p.wire(leather([0x4b2d20,0x38231d,0x573323][(i+3)%3]),.009,
      [[x*.6,-.002,-.05],[x*.88,-.045,-.121+Math.abs(x)*.48],
       [x*1.16,-.111,-.15+Math.abs(x)*.44],[x*.96,-.18,-.128+Math.abs(x)*.26],
       [x*.58+.016,-.24+wave,-.112],[x*.5+.026,-.25+wave,-.114-wave]],10);
  }
  p.bar(umber,.033,[0,.009,.004],[0,0,-.049],12);
  p.bar(amber,.034,[0,.005,-.016],[0,.002,-.034],12);
}

function head(parent) {
  const node = group(parent,'Head');
  const faces = [false,true].map(jo => part(node,jo?'Jo':'Max',p=>face(p,jo)));
  const eyes = part(node,'Eyes',p=>{
    for(const s of sides) {
      p.oval(0xeee1ca,s*.033,-.006,.091,.015,.006,.004,rot(0,s*.28));
      p.oval(0x341f19,s*.033,-.006,.095,.005,.005,.002,rot(0,s*.28),8);
      p.oval(tape,s*.033+.002,-.004,.097,.0015,.0015,.001,null,6);
    }
  },false);
  part(node,'Safety glasses',p=>{
    for (const s of sides) {
      p.oval(0x91cde3,s*.041,-.003,.099,.035,.02,.005,rot(.17,s*.37));
    }
  },false,new T.MeshStandardMaterial({vertexColors:true,transparent:true,
    opacity:.25,roughness:.16,metalness:.27,depthWrite:false}));
  part(node,'Hard hat and hearing protection',helmet);
  const tail = part(node,'Ponytail',hair);
  tail.position.set(0,-.033,-.09);
  return {node,faces,eyes,tail};
}

function glove(parent,s) {
  const glove = leather(0xb7783c), grip = leather(0x523929);
  const hand = part(parent,'Glove',p=>{
    p.shell(glove,[[-.087,.042,.021],[-.071,.046,.023],[-.031,.04,.024],
      [-.012,.033,.022],[.015,.033,.024]],12,.77);
    p.shell(rubber,[[-.023,.035,.027],[-.017,.037,.03],[.019,.036,.029]],12,.78);
    p.shell(amber,[[-.014,.037,.031],[-.009,.037,.031]],12,.78);
    p.box(grip,0,-.061,-.02,.072,.035,.011,.005);
    for (let j=-1;j<2;j++) p.box(glove,j*.02,-.062,-.026,.012,.026,.004);
  });
  const groups = [[0],[1,2,3]].map(indices=>{
    const links = [];
    let joint = hand;
    for (let k=0;k<2;k++) {
      joint = part(joint,k?'Fingertips':'Knuckles',p=>{
        for (const i of indices) {
          const x = s*(.03-i*.02), length = [.039,.043,.04,.031][i];
          if (k) {
            p.shell(grip,[[-length,.006,.006,.007],[-length+.006,.009,.009,.005],
              [-.012,.009,.01],[.004,.009,.01]],7,1,x);
          } else {
            p.shell(glove,[[-.043,.009,.009],[-.027,.01,.01],[-.008,.01,.011],
              [.005,.009,.009]],7,1,x);
          }
        }
      },false);
      joint.position.y = k ? -.038 : -.08;
      links.push(joint);
    }
    return links;
  });
  const thumb = part(hand,'Thumb',p=>{
    p.oval(glove,0,-.023,.006,.016,.031,.017,rot(-.23));
    p.oval(grip,-s*.003,-.05,.019,.012,.021,.012,rot(-.48,0,-s*.27));
  },false);
  thumb.position.set(s*.033,-.026,.01);
  return {hand,groups,thumb};
}

function sleeve(parent,s) {
  const upper = part(parent,'Sleeve',p=>{
    p.shell(skinJo,[[-.332,.032,.03],[-.3,.042,.042],[-.208,.047,.049]],12);
    p.shell(navy,[[-.237,.064,.063,0,0,.003],[-.218,.065,.066],[-.189,.061,.059,0,0,-.012],
      [-.136,.069,.072],[-.063,.076,.079,0,0,.005],[.005,.074,.076],[.041,.062,.061],
      [.065,.039,.042],[.072,.013,.014]],14);
    p.shell(0x3a597b,[[-.243,.065,.065],[-.222,.067,.067]],14);
    p.shell(0x203c53,[[-.237,.066,.066],[-.234,.067,.067]],16);
    for(let i=0;i<12;i++){
      const a=i*PI/6;
      p.bar(seam,.0012,[.066*cos(a),-.229,.066*sin(a)],[.066*cos(a+.215),-.229,.066*sin(a+.215)],4);
    }
    p.wire(0x436084,.002,[[s*.064,-.22,.012],[s*.071,-.116,.012],[s*.073,-.038,.008],[s*.06,.04,.01]]);
  });
  const elbow = part(upper,'Long cuff',p=>{
    p.shell(navy,[[-.345,.039,.041],[-.314,.057,.056],[-.269,.061,.062,0,0,.014],
      [-.234,.058,.058],[-.207,.058,.062]],12);
  });
  const lower = group(parent,'Forearm');
  const forearms = [
    part(lower,'Long sleeve',p=>{
      p.shell(navy,[[-.251,.037,.038],[-.209,.042,.042],[-.193,.047,.049,0,0,-.008],
        [-.168,.042,.045],[-.134,.055,.056],[-.064,.058,.057,0,0,.011],
        [-.032,.055,.056,0,0,-.01],[.006,.057,.055],[.03,.045,.048]],12);
      p.shell(0x395774,[[-.239,.039,.04],[-.204,.046,.045]],12);
    }),
    part(lower,'Rolled sleeve',p=>{
      p.shell(skinJo,[[-.257,.028,.023],[-.208,.031,.027],[-.119,.042,.036],
        [-.076,.047,.041],[-.033,.045,.043],[.008,.042,.04],[.031,.031,.032]],12);
    }),
  ];
  if (s>0) part(lower,'Wrist scanner',p=>{
    p.shell(rubber,[[-.197,.048,.047],[-.158,.05,.05]],12);
    p.box(enamel(0x566378),.035,-.177,.028,.038,.061,.056,.007,rot(0,-.66));
    p.box(rubber,.049,-.177,.04,.007,.052,.047,0,rot(0,-.66));
    for(let i=0;i<3;i++) p.box(i?mint:amber,.053,-.188+i*.011,.043,.003,.005,.034-i*.006,0,rot(0,-.66));
  },false);
  return {s,upper,elbow,lower,forearms,...glove(parent,s)};
}

const gripHeight = 1.025, gripZ = -.458, tyre = .057;
const paint = enamel(0x506476), rail = steel(0x728898);
function trolley(p) {
  const dark = enamel(0x2b3c4a);
  for (const y of [.176,.481,.921]) {
    p.box(paint,0,y,0,.535,.061,.654,.008);
    p.box(rubber,0,y+.031,0,.5,.014,.62,.005);
    for (const s of sides) {
      p.box(rail,s*.257,y+.031,0,.018,.036,.654);
      p.box(rail,0,y+.031,s*.318,.505,.036,.016);
      for (const z of [-.283,.283]) {
        p.bar(alloy,.009,[s*.265,y,z],[s*.276,y,z]);
      }
    }
  }
  for (const s of sides) {
    for (const t of sides) {
      p.box(paint,s*.245,.558,t*.301,.057,.808,.052,.005);
      p.box(rail,s*.257,.558,t*.328,.017,.787,.006);
      p.box(rubber,s*.232,.147,t*.296,.097,.038,.088,.009);
    }
    p.wire(rail,.014,[[s*.233,.864,-.29],[s*.233,.968,-.34],[s*.233,gripHeight,-.415],
      [s*.221,gripHeight,gripZ],[s*.176,gripHeight,gripZ]],10);
  }
  p.bar(rubber,.019,[-.214,gripHeight,gripZ],[.214,gripHeight,gripZ],14);
  for (const x of [-.207,.207]) p.bar(amber,.02,[x-.005,gripHeight,gripZ],[x+.005,gripHeight,gripZ]);
  p.box(dark,0,.738,0,.484,.317,.602,.007);
  for (let i=0;i<3;i++) {
    const y = .63+i*.103;
    p.box(paint,-.244,y,0,.036,.095,.539,.005);
    p.box(rubber,-.261,y+.014,0,.009,.032,.448);
    p.box(alloy,-.274,y+.022,0,.021,.017,.466,.003);
    p.box(i===1?amber:tape,-.263,y-.023,.176,.003,.016,.078);
  }
  for (const z of [-.306,.306]) {
    p.box(paint,0,.734,z,.423,.31,.018);
    for (let i=0;i<3;i++) p.box(dark,.091,.635+i*.022,z*1.033,.16,.008,.005);
    p.box(amber,-.112,.803,z*1.033,.107,.039,.005);
    for (let i=0;i<3;i++) p.box(rubber,-.139+i*.027,.803,z*1.043,.011,.036,.003,0,rot(0,0,-.48));
  }
  // Pump kit strapped into the open lower shelf.
  p.box(enamel(0x167a80),0,.311,-.097,.41,.188,.35,.017);
  p.box(rubber,0,.363,-.097,.421,.017,.358);
  for (const x of [-.141,.141]) {
    p.box(rubber,x,.313,-.097,.027,.201,.361,.005);
    p.box(alloy,x,.338,.088,.042,.04,.011);
  }
  p.box(rubber,0,.286,.185,.408,.143,.153,.012);
  p.box(rail,0,.287,.266,.392,.126,.011);
  for (let i=0;i<10;i++) p.box(rubber,-.154+i*.021,.287,.273,.01,.07,.005);
  p.box(mint,.121,.297,.273,.073,.037,.005);
  // Coiled relief hose and quick coupling on the offside.
  p.bar(rail,.021,[.222,.745,0],[.287,.745,0]);
  for(let i=0;i<3;i++) p.loop(i===1?mint:rubber,.268+i*.021,.604,0,.123,.013,rot(0,PI/2));
  p.wire(mint,.011,[[.292,.633,.118],[.292,.577,.146],[.291,.477,.168],[.288,.413,.119]]);
  p.bar(brass,.017,[.288,.422,.128],[.287,.39,.092]);
  p.box(0x182731,-.094,.965,0,.025,.041,.625);
  p.box(rubber,-.178,.996,-.12,.129,.064,.262,.014);
  p.box(coral,-.178,1.025,-.124,.112,.016,.236,.006);
  p.box(rubber,-.178,1.035,-.16,.083,.006,.105);
  p.box(mint,-.178,1.039,-.18,.065,.003,.039);
  p.bar(rubber,.031,[-.178,1.029,-.069],[-.178,1.051,-.069],12);
  for (let i=0;i<4;i++) {
    const x = -.046+i*.075;
    p.bar(alloy,.007,[x,.982,-.236],[x,.982,.073]);
    p.bar([amber,mint,coral,alloy][i],.022,[x,.982,-.233],[x,.982,-.094],10);
    p.bar(rubber,.019,[x,.982,-.122],[x,.982,-.083]);
    p.box(steel(0x75869a),x,.982,.074,.017,.006,.031);
  }
  p.loop(rubber,-.168,.981,.147,.075,.01,rot(PI/2));
  p.loop(mint,-.168,.993,.147,.075,.008,rot(PI/2));
  for (const z of [.15,.238]) {
    p.bar(alloy,.01,[-.027,.981,z],[.154,.981,z]);
    p.loop(alloy,-.036,.981,z,.021,.008,rot(PI/2));
    p.box(alloy,.157,.981,z,.056,.019,.067,.007);
    p.box(rubber,.172,.989,z,.038,.01,.034);
  }
}

function cart(scene) {
  const frame = part(scene,'Field cart',trolley);
  const wheels = [];
  for (const x of [-.212,.212]) for (const z of [-.27,.27]) {
    const fork = part(frame,'Caster',p=>{
      p.bar(rail,.037,[0,.124,0],[0,.15,0],10);
      for (const s of sides) p.box(alloy,s*.025,.096,-.01,.008,.082,.037,0,rot(.29));
    },false);
    fork.position.set(x,0,z);
    const wheel = part(fork,'Tyre',p=>{
      p.bar(rubber,tyre,[-.022,0,0],[.022,0,0],20);
      for (const s of sides) {
        p.bar(rail,.036,[s*.022,0,0],[s*.024,0,0],14);
        p.bar(alloy,.014,[s*.024,0,0],[s*.033,0,0],8);
        p.box(amber,s*.024,.026,0,.003,.016,.006);
      }
    },false);
    wheel.position.set(0,tyre,-.021);
    wheels.push({fork,wheel,last:v()});
  }
  return {frame,wheels};
}

function equipment(parent) {
  // Each tool's origin is its business end, not the centre of the glove.
  return {
    'Close valve':part(parent,'Valve key',p=>{
      p.bar(alloy,.022,[0,0,0],[0,0,-.092],8);
      p.bar(rail,.014,[-.151,0,-.092],[.151,0,-.092]);
      for (const s of sides) p.bar(coral,.018,[s*.071,0,-.092],[s*.158,0,-.092]);
    }),
    'Fit seal':part(parent,'Collar spanner',p=>{
      p.loop(alloy,0,0,0,.045,.009,rot(PI/2));
      p.bar(alloy,.012,[-.031,0,-.029],[-.155,0,-.107]);
      p.bar(amber,.017,[-.091,0,-.066],[-.206,0,-.139]);
      p.bar(rubber,.018,[-.19,0,-.13],[-.212,0,-.143]);
    }),
    'Clear vent':part(parent,'Filter brush',p=>{
      p.box(mint,0,0,-.035,.154,.081,.029,.009);
      for(let i=0;i<10;i++) p.box(0x9bd7c9,-.066+i*.0147,0,-.012,.012,.073,.029);
      for(const x of [-.058,.058]) p.bar(rubber,.009,[x,0,-.043],[x,0,-.097]);
      p.bar(rubber,.014,[-.059,0,-.097],[.059,0,-.097]);
    }),
    'Spin up fan':part(parent,'Socket driver',p=>{
      p.bar(alloy,.013,[0,0,0],[0,0,-.068]);
      p.bar(rubber,.025,[0,0,-.053],[0,0,-.101],12);
      p.bar(amber,.039,[0,0,-.087],[0,0,-.191],12);
      p.bar(rubber,.032,[0,0,-.187],[0,0,-.211],12);
      p.bar(rubber,.018,[0,-.022,-.14],[0,-.154,-.174],12);
      p.box(amber,0,-.153,-.172,.062,.043,.09,.008);
      p.box(coral,0,-.053,-.109,.021,.024,.015);
    }),
  };
}

function shade(scene) {
  const a = new Uint8Array(64*64*4);
  for (let i=0;i<4096;i++) {
    const r = hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
    a.set([255,255,255,Math.round(154*(1-ease(.14,1,r)))],4*i);
  }
  const map = new T.DataTexture(a,64,64);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const contacts = new T.InstancedMesh(new T.PlaneGeometry().rotateX(-PI/2),
    new T.MeshBasicMaterial({map,color:0x112030,transparent:true,depthWrite:false}),8);
  contacts.name = 'Sole and caster contacts';
  contacts.frustumCulled = false;
  scene.add(contacts);
  const transform = new T.Matrix4();
  return (i,x,z,width,depth,yaw) => {
    transform.makeRotationY(yaw).scale(v(width,1,depth)).setPosition(x,.002,z);
    contacts.setMatrixAt(i,transform);
    contacts.instanceMatrix.needsUpdate = true;
  };
}

function fieldKit(p) {
  p.box(rubber,0,-.205,0,.197,.277,.431,.018);
  p.box(enamel(0x187f8b),0,-.204,0,.205,.258,.403,.012);
  p.box(rubber,0,-.191,0,.213,.021,.421);
  for (const z of [-.153,.153]) {
    p.box(rail,0,-.205,z,.215,.282,.032);
    p.box(amber,-.113,-.19,z,.016,.052,.029);
  }
  p.wire(rubber,.014,[[0,-.088,-.099],[0,-.009,-.093],[0,0,-.064],
    [0,0,.064],[0,-.009,.093],[0,-.088,.099]],14);
  p.box(tape,-.105,-.119,0,.006,.052,.124);
  p.box(navy,-.109,-.116,0,.005,.012,.089);
}

// Solve the elbow / knee in the plane given by the pole. The same plane
// supplies roll, so cuffs and kneepads do not spin around a straight joint.
const frame = new T.Matrix4();
function bone(mesh,start,end,axis,length) {
  const y = start.clone().sub(end);
  mesh.scale.y = y.length()/length;
  y.normalize();
  const z = v().crossVectors(axis,y).normalize();
  mesh.position.copy(start);
  mesh.quaternion.setFromRotationMatrix(frame.makeBasis(v().crossVectors(y,z),y,z));
}

function solve(chain,start,end,pole,a,b) {
  const dir = end.clone().sub(start);
  const d = clamp(dir.length(),Math.abs(a-b)+.001,a+b-.001);
  dir.normalize();
  const bend = pole.addScaledVector(dir,-dir.dot(pole)).normalize();
  const axis = v().crossVectors(bend,dir);
  if (axis.x<0) axis.negate();
  const along = (a*a-b*b+d*d)/(2*d);
  const joint = start.clone().lerp(end,along/d).addScaledVector(bend,sqrt(max(0,a*a-along*along)));
  bone(chain.upper,start,joint,axis,a);
  bone(chain.lower,joint,end,axis,b);
}

function local(root,point) {
  return point.clone().sub(root.position).applyAxisAngle(up,-root.rotation.y).divideScalar(root.scale.x);
}

function world(root,point) {
  return point.clone().multiplyScalar(root.scale.x).applyAxisAngle(up,root.rotation.y).add(root.position);
}

function onBone(mesh,point) {
  return point.multiply(mesh.scale).applyQuaternion(mesh.quaternion).add(mesh.position);
}

// motion.offset is in the original aisle projection (u-v, .63*(u+v)).
const barAngle = ([u,w]) => atan2(u+w/.63,w/.63-u);
const dockYaw = barAngle(dock);

function steer(cart,p,state,walk,reset,contact) {
  const yaw = p.push ? walk?.bar ?? barAngle(state.offset??dock) : dockYaw;
  const frame = cart.frame;
  const base = p.push ? walk?.center ?? v(state.player/60,0,state.lane/60)
    : v((state.parked??state.player)/60,0,64/60);
  const rotation = turn(yaw-frame.rotation.y);
  frame.rotation.y = yaw;
  frame.position.copy(base).add(v(.87*sin(yaw),0,.87*cos(yaw)));
  contact(2,frame.position.x,frame.position.z,.97,1.09,yaw);
  cart.wheels.forEach(({fork,wheel,last},i)=>{
    const current = onBone(frame,fork.position.clone());
    const dx = current.x-last.x, dz = current.z-last.z;
    const distance = hypot(dx,dz);
    if (!reset && distance>.00001) {
      // A caster trails the swivel in world space and can roll in reverse.
      // Integrate the change of heading over distance, not render frames.
      fork.rotation.y -= rotation;
      const error = turn(atan2(dx,dz)-yaw-fork.rotation.y);
      const steering = .5*turn(2*error)*(1-Math.exp(-distance/.036));
      const heading = yaw+fork.rotation.y+steering*.5;
      fork.rotation.y += steering;
      wheel.rotation.x += (dx*sin(heading)+dz*cos(heading))/tyre;
    }
    last.copy(current);
    const hub = onBone(frame,onBone(fork,wheel.position.clone()));
    contact(3+i,hub.x,hub.z,.125,.172,yaw+fork.rotation.y);
  });
  return yaw;
}

// Round the rig's centre of mass through the seams without moving any of
// the route markers. A technician on the bypass steps around a parked cart.
function centerline(path) {
  const bends=[], passes=[];
  for (const [i,leg] of path.legs.entries()) {
    const previous=path.legs[i-1];
    if (previous && leg.start!==path.pickup) {
      const radius=min(25,previous.length*.5,leg.length*.5);
      const x=leg.du/leg.length-previous.du/previous.length;
      const z=leg.dv/leg.length-previous.dv/previous.length;
      bends.push({at:leg.start,radius,x,z});
    }
    const shift=path.runs[i].dodge;
    if (!shift) continue;
    const sign=Math.sign(leg.dv), cross=path.legs[i+sign];
    const room=cross && shift*sign*cross.du>0 ? min(100,cross.length) : 0;
    const base=leg.start+(sign<0 ? leg.length : 0);
    passes.push({base,sign,length:leg.length,shift,room});
  }
  for (const {base,sign,length,shift,room} of passes) {
    const corner=bends.find(b=>b.at===base+sign*length);
    if (corner && !room && Math.abs(shift)>.4) corner.radius=0;
  }
  return d=>{
    const {player,lane}=travel(path,d/path.distance);
    const center=v(player/60,0,lane/60);
    for (const {at,radius,x,z} of bends) {
      if (!radius) continue;
      const bend=max(0,radius-Math.abs(d-at))**2/(4*radius*60);
      center.x+=bend*x;
      center.z+=bend*z;
    }
    for (const {base,sign,length,shift,room} of passes) {
      const along=(d-base)*sign;
      if (along<0 || along>length+room) continue;
      if (along>length) center.x+=shift*(1-ease(length,length+room,along));
      else {
        const t=along/length;
        center.x+=shift*sin(PI*(room ? min(.5,t) : t));
        center.z+=(room ? -t*(1-t)**2 : ease(0,1,t)-t)*length/60*min(1,Math.abs(shift)/.5);
      }
    }
    return center;
  };
}

// Test the heel, instep and toe in the walking frame. Only adjust a
// prospective landing or a swinging foot, never the one bearing weight.
const sole=[-.034,.061,.156];
function clearSole(point,angle,planted,side,yaw,scale,weight=1) {
  const gap=point.clone().sub(planted.position).applyAxisAngle(up,-yaw).divideScalar(scale);
  const a=angle-yaw, b=planted.angle-yaw;
  let spread=0;
  for (const p of sole) for (const q of sole) {
    const x=gap.x+p*sin(a)-q*sin(b);
    const z=gap.z+p*cos(a)-q*cos(b);
    spread=max(spread,(.15-side*x)*(1-ease(.075,.16,Math.abs(z))));
  }
  point.addScaledVector(v(cos(yaw),0,-sin(yaw)),side*scale*weight*min(.24,spread));
}

function planWalk(path,legs,scale,startYaw,reset) {
  const {distance,pickup,cart,steps}=path;
  const aisle=cart && path.legs.find(l=>l.start>=pickup && l.du);
  const take=cart ? path.runs[path.legs.findIndex(l=>l.start===pickup)].time : 0;
  const centerAt=centerline(path);
  const forward=centerAt(min(distance,18)).sub(centerAt(0));
  const start=cart && !pickup ? dockYaw : atan2(forward.x,forward.z);
  const rotate=.5+.27*ease(1.5,2.7,Math.abs(turn(start-startYaw)));
  function frame(time,d) {
    const push=cart && d>=pickup;
    const center=centerAt(d);
    const before=centerAt(max(push ? pickup : 0,d-18));
    const after=centerAt(min(cart && !push ? pickup : distance,d+18));
    const heading=atan2(after.x-before.x,after.z-before.z);
    let bar=dockYaw;
    if (push && aisle) {
      // Overlapping turns make a shallow sweep on a short cross-aisle.
      const enter=aisle.start, exit=enter+aisle.length;
      const arc=ease(enter-62,enter+62,d)*(1-ease(exit-62,exit+62,d));
      bar=lerp(dockYaw,Math.sign(aisle.du)*1.49,arc);
    }
    let facing=push ? bar+.13*sin(2*(heading-bar))*ease(0,18,min(d-pickup,distance-d)) : heading;
    if (cart && !push) facing+=turn(dockYaw-facing)*ease(take-.7,take-.16,time);
    const yaw=startYaw+turn(facing-startYaw)*ease(0,rotate,time);
    return {center,heading,yaw,bar,push};
  }

  // Plan both ends of a swing at the actual contact times. Sampling a
  // future stance rather than extrapolating the current heading keeps the
  // outside foot on the bend, even if a frame skips over heel strike.
  const at=time=>frame(time,stride(path,time*1000/path.duration).gait.d);
  // Step out, not across the planted foot, on the push-to-pull turn.
  const exitTime=aisle && path.runs[path.legs.indexOf(aisle)].end;
  const cross=steps.findIndex(({heel},i)=>!steps[i+1] || exitTime<(heel+steps[i+1].heel)*.5);
  const first=aisle ? Math.sign(aisle.du)*(cross%2 ? -1 : 1) : 1;
  const prints=[first,-first].map(s=>{
    const f=legs[s<0?0:1];
    const position=v(s*.121,0,s*.046).multiplyScalar(scale)
      .applyAxisAngle(up,startYaw).add(centerAt(0));
    return {position:reset ? position : f.plant.clone(),angle:reset ? startYaw+s*.125 : f.angle,
      roll:s===first ? 0 : cos(at(steps[0].heel).heading-startYaw)};
  });
  for (const [i,{lift,heel}] of steps.entries()) {
    const s=i%2 ? -first : first;
    const next=steps[i+2];
    const off=next ? lerp(next.lift,next.heel,.1) : path.duration/1000;
    const mid=at((heel+off)*.5);
    const relative=mid.heading-mid.yaw;
    const angle=mid.yaw+.16*sin(2*relative)+s*.065;
    const down=at(heel), upAt=at(off);
    const position=v(s*.109*scale,0,mid.push ? -.075 : -.027)
      .applyAxisAngle(up,mid.yaw).add(down.center.clone().lerp(upAt.center,.5));
    // Keep the whole support interval on this side of the hips, with
    // room for the toe and the rear casters as the bar sweeps past.
    for (const foot of [down,upAt]) {
      position.sub(foot.center).applyAxisAngle(up,-foot.yaw);
      const narrow=1-ease(.14,.41,Math.abs(position.z));
      position.x+=s*max(0,.094*scale-s*position.x)*narrow;
      position.applyAxisAngle(up,foot.yaw).add(foot.center);
    }
    // Limit the footprint against both hip sockets in the support window,
    // allowing more reach behind the body where the heel can come up.
    for (const foot of [down,upAt,down]) {
      const hip=v(s*.094,0,foot.push ? -.032 : 0).multiplyScalar(scale)
        .applyAxisAngle(up,foot.yaw).add(foot.center);
      position.sub(hip);
      const back=-position.x*sin(foot.yaw)-position.z*cos(foot.yaw);
      position.clampLength(0,scale*(.337+.14*ease(.06,.32,back))).add(hip);
    }
    clearSole(position,angle,prints[i+1],s,down.yaw,scale);
    for (const foot of [down,upAt]) if (foot.push) {
      const axis=v(sin(foot.bar),0,cos(foot.bar));
      const front=position.clone().sub(foot.center).dot(axis);
      position.addScaledVector(axis,min(0,.274-front));
    }
    const pass=at(lerp(lift,heel,.55));
    const open=(i ? .045 : .13)*ease(.6,1.23,Math.abs(turn(down.yaw-prints[i].angle)));
    const through=v(s*(.119+open)*scale,0,pass.push ? -.075 : 0)
      .applyAxisAngle(up,pass.yaw).add(pass.center);
    const arc=through.sub(prints[i].position.clone().lerp(position,.5));
    prints.push({position,angle,arc,roll:cos(relative)});
  }
  return {path,frame,prints,first,take};
}

function startStep(f) {
  f.from.copy(f.plant);
  f.startAngle = f.angle;
  f.startLift = f.lift;
  f.startPitch = f.pitch;
}

// Ten percent double support. Roll heel-to-toe when pushing, toe-to-heel
// when backing out. Only the airborne boot moves between world footprints.
function walkFoot(f,root,{prints,first},beat,speed) {
  const step=Math.floor(beat);
  const i=step-(f.s===(step%2 ? first : -first) ? 0 : 1);
  const phase=beat-i;
  const from=prints[i+1], to=prints[i+3];
  const strike=roll=>roll*(roll<0 ? -.44 : -.19);
  const release=roll=>roll*(roll<0 ? .19 : .44);
  f.plant.copy(from.position);
  f.angle=from.angle;
  f.lift=0;
  f.pitch=strike(from.roll)*(1-ease(0,.2,phase))+release(from.roll)*ease(.77,1.1,phase);
  if (phase>1.1 && to) {
    const swing=ease(1.1,2,phase);
    const arc=4*swing*(1-swing);
    f.plant.lerp(to.position,swing).addScaledVector(to.arc,arc);
    f.angle+=turn(to.angle-from.angle)*swing;
    clearSole(f.plant,f.angle,prints[i+2],f.s,root.rotation.y,root.scale.x,ease(0,.23,arc));
    f.lift=min(.067,.015+.05*from.position.distanceTo(to.position))*arc;
    f.pitch=lerp(release(from.roll),strike(to.roll),swing);
  }
  f.pitch*=speed;
  // A trailing ankle unloads through the toe before the knee locks.
  const trailing=-local(root,f.plant).z;
  if (trailing>.23) f.pitch=max(f.pitch,.58*ease(.23,.49,trailing));
}

function restFoot(f,root,stance,target,angle,kneel,reset,dt,lead,grid) {
  const back = kneel && f.s<0;
  const position = v(f.s*(kneel?.138:.121),0,kneel?(back?-.546:.259):f.s*.046)
    .multiplyScalar(root.scale.x).applyAxisAngle(up,angle).add(target);
  const footAngle = angle+f.s*(back?.057:.125);
  if (stance!==f.stance) {
    startStep(f);
    f.delay = grid ? (f.s<0 ? .16 : 0) : (f.s===lead ? 0 : .28);
    f.elapsed = 0;
    f.stance = stance;
  }
  f.elapsed += dt;
  const t = reset ? 1 : ease(f.delay,f.delay+(grid?.31:.28),f.elapsed);
  if (reset) f.elapsed = 1;
  f.plant.lerpVectors(f.from,position,t);
  f.angle = t===1 ? footAngle : f.startAngle+turn(footAngle-f.startAngle)*t;
  f.lift = reset ? 0 : f.startLift*(1-t)+.074*sin(t*PI);
  f.pitch = lerp(f.startPitch,back?1.37:0,t);
}

function footContact(f,root,contact) {
  const angle = f.angle-root.rotation.y;
  const pivot = f.pitch<0 ? -.063 : .189+.006*ease(1.1,1.4,f.pitch);
  const roll = pivot*(1-cos(f.pitch));
  f.boot.rotation.set(f.pitch,angle,0,'YXZ');
  f.boot.position.copy(local(root,f.plant)).add(v(roll*sin(angle),pivot*sin(f.pitch)+f.lift,roll*cos(angle)));
  f.ankle = onBone(f.boot,v(0,ankle,0));
  const reach = min(1,Math.abs(f.pitch)*1.8);
  const shift = lerp(.059,pivot,reach)*root.scale.x;
  const width = .233*(1-.75*ease(0,.1,f.lift));
  contact(f.s<0?0:1,f.plant.x+shift*sin(f.angle),f.plant.z+shift*cos(f.angle),
    width,width*(2.06-reach),f.angle);
}

const over = rot(PI/2,PI);
const press = rot(.59,0,PI);
function grasp(center,q,anchor=v(0,-.076,.034),curl=.94,point=false) {
  return {wrist:center.clone().sub(anchor.applyQuaternion(q)),q,curl,point};
}

function station(job) {
  if(job.control!=null)return v(-5.94+(job.control-1)*.218,1.148,.57);
  if (job.type==='fire') return v(job.target/60-.23,1.12,.52);
  const height = {coolant:.63,thermal:1.48,power:1.16}[job.type];
  return v((job.bay*48+24)/60,height,.23);
}

function workHands(root,tools,p,state,target,pelvis) {
  const t = state.progress;
  const tool = tools[p.tool];
  const tip = target.clone();
  const board = rot(0,PI-root.rotation.y);
  const q = board.clone();
  const scale = 1/root.scale.x;
  let grip = v(), palm = over, anchor, point = false, curl = .95;
  let brace = v(.139,.056,0);
  let paired = false;
  // Offsets from the common service axes to the moving control faces.
  switch (p.tool) {
    case 'Close valve': {
      const stroke = ease(.18,.74,t);
      q.multiply(rot(0,0,.68*sin(stroke*3*tau-.5)));
      grip.set(-.111,0,-.092);
      paired = true;
      break;
    }
    case 'Fit seal':
      tip.y -= .17;
      tip.z = .181+.122*(1-ease(.22,.74,t));
      q.multiply(rot(0,.41*p.angle));
      grip.set(-.144,0,-.1);
      palm = rot(PI/2,PI-.56);
      brace.set(.061,-.12,-.049);
      break;
    case 'Clear vent':
      tip.x += .122*cos(t*tau*2);
      tip.y += .134*p.angle;
      q.multiply(rot(0,0,-.22*p.angle));
      grip.set(0,0,-.097);
      brace.set(.185,-.116,.018);
      break;
    case 'Spin up fan':
      tip.z += .017;
      q.multiply(rot(0,0,-.076*p.angle));
      grip.set(0,-.083,-.155);
      palm = rot(0,0,-PI/2).multiply(over);
      brace.set(.035,.012,-.08);
      break;
    case 'Use backup': {
      const a = -.85+1.76*ease(.31,.62,t);
      tip.y += .05-.072*sin(a);
      tip.z = .181+.072*cos(a);
      q.multiply(rot(-.38*a));
      brace.set(.132,.088,.04);
      break;
    }
    case 'Boot switch':
      tip.x += .187;
      tip.y -= .199;
      tip.z = .233-.014*(ease(.25,.43,t)-ease(.52,.67,t));
      anchor = v(-.03,-.157,.007);
      point = true;
      brace.set(.104,.031,.023);
      break;
    case 'Isolate rack':
      q.multiply(rot(0,0,PI*.5*ease(.24,.47,t)));
      palm = press;
      anchor = v(0,-.085,.036);
      brace.set(.19,-.04,-.022);
      break;
    case 'Suppress':
      tip.z = state.grid ? .59-.034*sin(t*PI)**2 : .537-.023*ease(.13,.25,t);
      palm = press;
      anchor = v(0,-.092,.025);
      curl = .11;
      brace.set(.19,-.04,-.022);
      break;
  }
  const center = local(root,tip).addScaledVector(grip.clone().applyQuaternion(q),scale);
  if (tool) {
    const draw = ease(.12,1,p.reach);
    const stowed = pelvis.position.clone().add(v(-.262,.003,.094));
    center.lerp(stowed,1-draw);
    center.y += .087*sin(draw*PI);
    q.slerp(rot(-.48,.09,-.46),1-draw);
    tool.visible = p.reach>.115;
    tool.quaternion.copy(q);
    tool.scale.setScalar(scale);
    tool.position.copy(center).addScaledVector(grip.applyQuaternion(q),-scale);
  }
  const main = grasp(center,q.clone().multiply(palm),anchor,curl,point);
  const support = paired
    ? grasp(onBone(tool,v(.111,0,-.092)),q.clone().multiply(over))
    : grasp(local(root,target).addScaledVector(brace.applyQuaternion(board),scale),
      board.multiply(press),v(0,-.128,.03),.18);
  return [main,support];
}

function blendHand(hand,other,weight) {
  hand.wrist.lerp(other.wrist,weight);
  hand.q.slerp(other.q,weight);
  hand.curl = lerp(hand.curl,other.curl,weight);
  hand.point = lerp(hand.point,other.point?1:0,weight);
}

function articulate(limb,hand,shoulder,reach) {
  const {s} = limb;
  solve(limb,shoulder,hand.wrist,v(s*(.19+reach*.32),-.79,-.92),arm,forearm);
  limb.hand.position.copy(hand.wrist);
  limb.hand.quaternion.copy(hand.q);
  limb.groups.forEach(([base,tip],i)=>{
    const fold = hand.curl*(i===0 ? 1-hand.point : 1);
    base.rotation.x = -1.17*fold;
    tip.rotation.x = -1.53*fold;
  });
  limb.thumb.rotation.set(-.35*hand.curl,-s*.57*hand.curl,-s*.31*hand.curl);
}

function technician(scene) {
  const root = group(scene,'Technician');
  const pelvis = part(root,'Utility belt',belt);
  const torso = part(root,'High visibility vest',vest);
  part(torso,'Neck',p=>{
    p.shell(skinJo,[[.507,.064,.062,.01],[.55,.052,.054,.014],[.628,.047,.055,.023]],12);
  },false);
  return {root,pelvis,torso,head:head(root),legs:sides.map(s=>leg(root,s)),
    arms:sides.map(s=>sleeve(root,s)),tools:equipment(root)};
}

export function createRig(scene) {
  const {root,pelvis,torso,head,legs,arms,tools} = technician(scene);
  const trolley = cart(scene);
  const kit = part(root,'Service case',fieldKit);
  const contact = shade(scene);
  let previousTime, approach = 0, lowering = 0, speed = 0, load = 0, check = 0;
  let yaw = 0, grip = 0, sway = 0, pendulum = 0;
  let plan, lastStance, turnFrom, settling;

  function update(state,job,time,dt) {
    const p = pose(state,job);
    const jo = !!p.ponytail;
    const service = state.phase==='repair' || !!p.tool;
    const coolant = job.type==='coolant';
    const heavy = state.route==='foot' && ['power','thermal'].includes(job.type);
    const x = state.player/60, z = state.lane/60;
    const target = station(job);
    const reduced = state.reduced;
    const reset = previousTime==null || time<previousTime || reduced ||
      hypot(x-root.position.x,z-root.position.z)>1.25;
    dt = previousTime===time ? 0 : clamp(dt,0,state.grid?.067:.1);
    previousTime = time;
    if (reduced) time = 0;
    const smooth = (old,value,rate) => reset ? value : lerp(old,value,1-Math.exp(-dt*rate));
    const move = (old,value,rate) => reset ? value : old+clamp(value-old,-rate*dt,rate*dt);
    root.scale.setScalar(jo?1:1.066);
    const gait = p.walk && state.gait;
    if (!gait) plan=null;
    else if (reset || plan?.path!==gait.path) {
      const idle=job.target<gait.path.legs[0].u ? -.91 : 1.19;
      plan=planWalk(gait.path,legs,root.scale.x,reset ? idle : yaw,reset);
    }
    const walk = plan?.frame(gait.time,gait.d);
    const cartYaw = steer(trolley,p,state,walk,reset,contact);
    const heading = walk?.heading ?? state.heading ?? (state.away?-PI/2:PI/2);
    const workZ = job.type==='fire' ? 1.01 : .58;
    const idleYaw = job.target<state.player ? -.91 : 1.19;
    const stanceYaw = state.grid? -2.78 : atan2(target.x-x,target.z-workZ)+.12;
    const facing = walk?.yaw ?? (p.push ? cartYaw : p.walk ? heading : service ? stanceYaw : idleYaw);
    const reach = ease(0,1,p.reach);
    const arriving = p.tool ? ease(0,.18,state.progress) : 0;
    approach = max(arriving,move(approach,+service,state.grid ? 2.27 : 1.78));
    lowering = max(coolant?arriving:0,move(lowering,+(service&&coolant),state.grid ? 1.72 : 1.47));
    const kneel = ease(.1,1,lowering);
    const delta = turn(facing-yaw);
    const stance = walk ? null : [x,service,jo,facing].join(':');
    if (reset || stance!==lastStance) {
      turnFrom=yaw;
      settling=reset ? 1 : 0;
      lastStance=stance;
    }
    settling+=dt;
    const lead=turn(facing-turnFrom)<0 ? -1 : 1;
    if (walk || reset) yaw+=delta;
    else if (state.grid || p.walk) yaw+=delta*(1-(1-arriving)*Math.exp(-dt*12));
    else yaw=turnFrom+turn(facing-turnFrom)*max(arriving,ease(0,.58,settling));
    const velocity = p.walk ? state.speed??1 : 0;
    const acceleration = gait ? clamp(gait.acceleration/3,-1,1) : velocity-speed;
    const forward = walk ? cos(heading-yaw) : 1;
    speed = gait ? velocity : smooth(speed,velocity,9);
    grip = gait && p.push ? (plan.take ? ease(-.16,.1,gait.time-plan.take) : ease(.04,.4,gait.time))
      : move(grip,+p.push,p.push?5:7);
    load = gait && heavy ? ease(0,.36,gait.time) : move(load,+(heavy&&p.walk),3.8);
    const idle = !p.walk && !p.tool && state.phase!=='lost';
    const beat = time%8.7;
    const look = ease(2.4,3,beat)*(1-ease(4.08,4.69,beat));
    check = move(check,idle ? (state.scan?1:look) : 0,5);
    const breathing = sin(3.05*time)+.22*sin(6.1*time-.32);
    const swing = sin(p.cycle)*velocity*(plan?.first??1);
    const shock = reduced ? 0 : (state.shock??0)*sin((state.shock??0)*PI*2);
    const shift = .012*sin(time*1.46)*(1-kneel)*(1-velocity);
    if (walk) root.position.copy(walk.center);
    else root.position.set(x,0,lerp(z,workZ,ease(0,1,approach)));
    root.rotation.y = yaw;

    const rest = v(x,0,service?workZ:z);
    for (const f of legs) {
      if (walk) walkFoot(f,root,plan,gait.beat,velocity);
      else restFoot(f,root,stance,rest,facing,service&&coolant,reset,dt,lead,state.grid);
      footContact(f,root,contact);
    }
    const bob = velocity*(.015+.018*(1-cos(2*p.cycle)));
    const transfer = cos(p.cycle)*velocity*(plan?.first??1);
    const swayX = shift-.033*transfer+.016*load;
    pelvis.position.set(swayX,lerp(.905-bob,.481,kneel),-.065*kneel-.019*load-.032*grip);
    pelvis.rotation.set(0,-.098*swing*forward,.022*transfer);
    const sockets = legs.map(({s})=>onBone(pelvis,v(s*.094,0,0)));
    // Lower the pelvis before extending a leg beyond its real length.
    let drop = 0;
    legs.forEach(({ankle},i)=>{
      const d = sockets[i].clone().sub(ankle);
      const span = (thigh+shin-.004)**2-d.x*d.x-d.z*d.z;
      drop = max(drop,d.y-sqrt(max(.01,span)));
    });
    drop = min(.12,drop);
    pelvis.position.y -= drop;
    legs.forEach((f,i)=>{
      sockets[i].y -= drop;
      solve(f,sockets[i],f.ankle,v(f.s*.086,0,1),thigh,shin);
    });
    const knee = world(root,legs[0].lower.position);
    const pressure = 1-ease(.09,.24,knee.y);
    contact(7,knee.x,knee.z,.274*pressure,.304*pressure,yaw);

    const effort = reach*(state.precision?.009:.021)*p.angle;
    const lean = .024+(.055*velocity+.081*acceleration)*forward+.038*load+.18*kneel+.107*grip+
      (p.push ? 0 : p.lean*PI/180*.82)+check*.066+effort-.093*shock+(state.phase==='lost'?.21:0);
    torso.position.copy(pelvis.position);
    torso.scale.set(jo?1:1.093,1+.006*breathing,1+.012*breathing);
    torso.rotation.set(lean,.126*swing*(1-grip)-.13*reach+.14*check,
      .014*sin(time*1.46)+.055*load+.021*swing+effort,'YXZ');
    head.node.position.copy(onBone(torso,v(0,.64,.034)));
    head.node.scale.x = jo ? 1 : 1.049;
    const focus = local(root,target).sub(head.node.position);
    const gaze = service ? clamp(atan2(focus.x,focus.z),-.61,.61)
      : p.walk ? .73*sin(heading-yaw) : .13*sin(time*1.4);
    const dip = service ? clamp(atan2(-focus.y,hypot(focus.x,focus.z))*.63,-.32,.55)
      : p.walk ? .053+grip*.103 : state.phase==='lost' ? .48 : .026;
    head.node.rotation.set(lerp(dip,.54,check)+.016*breathing-.06*shock,
      lerp(gaze,.17,check)+.021*sin(2.2*time),-.036*load+.017*swing,'YXZ');
    const blink = reduced ? 0 : 1-ease(0,.087,Math.abs((time+1)%3.7-1.8));
    head.eyes.scale.y = 1-.94*blink;
    head.faces[0].visible = !jo;
    head.faces[1].visible = head.tail.visible = jo;
    // Low-pass the braid separately from the skull, including braking and turns.
    pendulum = smooth(pendulum,.13*velocity+.22*acceleration-.68*head.node.rotation.x
      +.043*cos(2*p.cycle-.82)*velocity,10);
    sway = smooth(sway,.19*swing-.24*clamp(delta,-1,1)+.028*sin(2.7*time),8);
    head.tail.rotation.set(pendulum,0,sway);

    for (const tool of Object.values(tools)) tool.visible = false;
    const work = p.tool && workHands(root,tools,p,state,target,pelvis);
    kit.visible = heavy && (p.walk || service || state.phase==='clear');
    arms.forEach((limb,i)=>{
      const {s} = limb;
      limb.elbow.visible = limb.forearms[0].visible = !jo;
      limb.forearms[1].visible = jo;
      const shoulder = onBone(torso,v(s*.187,.447,.006));
      const wave = -s*.196*swing;
      const hand = {
        wrist:pelvis.position.clone().add(v(s*(jo?.267:.282),
          -.049+.074*Math.abs(swing)+.109*kneel,.098+wave+.184*kneel)),
        q:rot(-.08-.6*wave,-s*1.36,s*.092),curl:.26+.06*sin(time*1.32+s),point:0,
      };
      if (check) {
        const scan = s>0 ? {wrist:pelvis.position.clone().add(v(.033,.314,.297)),
          q:rot(PI/2,PI/2),curl:.29}
          : grasp(pelvis.position.clone().add(v(.117,.324,.265)),rot(PI*.46,-PI/2),
            v(-.03,-.157,.007),.71,true);
        blendHand(hand,scan,ease(0,1,check));
      }
      if (kit.visible && s<0) {
        kit.position.copy(pelvis.position).add(v(-.368,-.116,.038+wave*.24));
        kit.position.lerp(v(-.49,.346,-.13),1-ease(0,1,load));
        kit.rotation.set(.11*wave*load,.09*load,-.05*load);
        blendHand(hand,grasp(kit.position,kit.quaternion.clone().multiply(rot(0,PI/2))),load);
      }
      if (grip) {
        const center = onBone(trolley.frame,v(s*.155,gripHeight,gripZ));
        const q = rot(0,cartYaw-yaw).multiply(over);
        blendHand(hand,grasp(local(root,center),q),ease(0,1,grip));
      }
      if (work) blendHand(hand,work[i],i===0&&tools[p.tool] ? ease(0,.33,p.reach) : reach);
      articulate(limb,hand,shoulder,max(reach,grip,check));
    });
  }
  return {update};
}

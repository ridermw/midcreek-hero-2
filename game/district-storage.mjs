import { DoubleSide, MeshStandardMaterial, Vector3 } from 'three';
import { boxes, sites, storage } from './aisle-layout.mjs';
import { face, gold, half, milk, rubber, slate, steel } from './district-kit.mjs';

const blue=0x22526b,warm=0xf9db9a,teal=0x2d9da0;
const paper='#f5f0da',ink='#142c38',amber='#ffc052';

// The two work lights have a short throw below their hoods. Evaluate the
// closest point on that strip only on the cabinetry it illuminates.
function workLight(f,start,run) {
  const coat=f.enamel.onBeforeCompile;
  f.enamel.onBeforeCompile=shader=>{
    coat(shader);
    shader.uniforms.workStart={value:new Vector3(...start)};
    shader.uniforms.workRun={value:new Vector3(...run)};
    shader.fragmentShader='uniform vec3 workStart,workRun;\n'+shader.fragmentShader.replace(
      '#include <lights_fragment_end>',`
        {
          vec3 p=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
          vec3 n=inverseTransformDirection(geometryNormal,viewMatrix);
          float t=clamp(dot(p-workStart,workRun)/dot(workRun,workRun),0.,1.);
          vec3 incident=workStart+t*workRun-p;
          float d=dot(incident,incident);
          float beam=max(0.,dot(incident,n))*max(0.,incident.y);
          irradiance+=vec3(1.56,1.23,.79)*beam*(1.-smoothstep(.81,2.56,d))/(.024+d*(.34+d));
        }
        #include <lights_fragment_end>`);
  };
}

function partitions(f,top) {
  const walls=boxes.filter(b=>b.kind==='wall');
  const glass=new MeshStandardMaterial({color:0x91bbbe,roughness:.17,metalness:.26,
    opacity:.31,transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true});
  for(const b of walls) {
    const x=(b.x0+b.x1)/2,z=(b.z0+b.z1)/2;
    const side=b.z1-b.z0>b.x1-b.x0,w=side?b.z1-b.z0:b.x1-b.x0;
    const angle=side?half:0,p=face(f,x,z,angle);
    const sill=side?1.95:1.123,head=b.h-.277;
    p.box(0,sill/2,0,w,sill,.147,0xcdd8d3);
    p.box(0,.094,0,w,.188,.154,rubber);
    p.box(0,sill-.027,0,w,.083,.166,blue);
    p.box(0,sill-.107,0,w,.077,.153,gold);
    p.box(0,(head+b.h)/2,0,w,b.h-head,.154,blue);
    f.panel(x,(head+sill)/2,z,w-.06,head-sill,glass,angle);
    const panes=side?5:2;
    for(let i=0;i<=panes;i++) {
      const u=(w-.063)*(i/panes-.5);
      p.box(u,(head+sill)/2,0,.063,head-sill,.085,slate);
      p.box(u,sill/2,0,.036,sill,.148,steel);
    }
    p.box(0,head-.202,0,w,.028,.054,steel);
    if(!side)p.box(0,1.381,0,w,.066,.084,gold);
  }
  // The openings are the gaps between the short collision walls.
  for(const s of [-1,1]) {
    const z=s<0?storage.z0:storage.z1;
    const [west,east]=walls.filter(b=>(s<0?b.z0:b.z1)===z&&b.x1-b.x0>.2);
    const x=(east.x0+west.x1)/2,w=east.x0-west.x1;
    const p=face(f,x,z,s<0?Math.PI:0),canopy=face(top,x,z,s<0?Math.PI:0);
    for(const k of [-1,1]) {
      const u=k*(w/2+.054);
      p.box(u,west.h/2,-.083,.117,west.h,.237,blue);
      p.box(u,.613,-.084,.124,1.226,.246,gold);
      for(const y of [.847,1.052])p.box(u,y,-.084,.129,.099,.252,rubber);
      p.box(u,1.977,.042,.052,1.383,.013,warm,f.light);
      const stock=s===k;
      const name=stock?sites.stock.id:`${sites.dbd.id} / ${sites.green.id}`;
      p.print(k>0?name+' →':'← '+name,k*(w/2+.75),.833,.006,1.024,.247);
    }
    canopy.box(0,west.h-.163,-.078,w+.116,.326,.249,blue);
    canopy.box(0,2.915,-.059,w+.192,.056,.363,gold);
    canopy.box(0,3.094,.034,w-.107,.302,.097,rubber);
    canopy.print(sites.stock.zone.toUpperCase(),0,3.094,.088,1.79,.286,ink,paper);
    for(const k of [-1,1])canopy.box(k*1.353,3.093,.087,.367,.047,.023,gold);
    canopy.box(0,2.872,-.078,w-.24,.035,.178,0xffeac1,top.light);
    top.print(s<0?'SERVICE SPINE':'COMMISSIONING',x,3.094,z-s*.212,1.981,.28,s<0?0:Math.PI);
    const u=x-s*(w/2+.218),v=z+s*.613;
    top.box(u,3.091,v,.112,.341,1.282,rubber);
    for(const k of [-1,1])top.print(s===k?'STORAGE →':'← STORAGE',u+k*.059,3.091,v,
      1.217,.284,k*half,amber,ink);
  }
  const w=storage.x1-storage.x0,d=storage.z1-storage.z0,x=(storage.x0+storage.x1)/2;
  const z=(storage.z0+storage.z1)/2,h=walls[0].h;
  top.box(x,h-.065,z,w,.117,d,0x365362);
  for(const s of [-1,1]) {
    top.box(x+s*1.59,h-.124,z,.397,.081,d-.401,steel);
    top.box(x+s*1.59,h-.179,z,.308,.04,d-.53,0xffefce,top.light);
  }
  for(let i=-2;i<=2;i++)top.box(x,h-.156,z+i*1.1,w,.119,.041,slate);
}

function drawers(p,u,w,h,colour) {
  p.box(u,h/2,-.33,w,h,.609,rubber);
  const pitch=(h-.124)/4;
  for(let j=0;j<4;j++) {
    const y=h-.01-pitch*(j+.5);
    p.box(u,y,-.022,w-.027,pitch-.014,.032,colour);
    p.box(u,y+pitch*.24,-.011,w*.62,.047,.029,rubber);
    p.box(u,y+pitch*.3,.002,w*.618,.017,.017,steel);
    p.box(u+w*.328,y-pitch*.246,-.002,.125,.036,.009,milk);
    p.print('seal',u+w*.328,y-pitch*.246,.004,.119,.032);
  }
}

function returns(f,b) {
  const z=(b.z0+b.z1)/2,w=b.z1-b.z0,d=b.x1-b.x0;
  const p=face(f,b.x1,z,half);
  workLight(f,[b.x0+.264,1.857,b.z0+.077],[0,0,w-.154]);
  p.box(0,.046,-d/2,w-.047,.092,d-.076,rubber);
  p.box(0,b.h-.038,-d/2,w,.076,d,steel);
  p.box(0,b.h-.09,-.024,w,.04,.051,rubber);
  p.box(0,1.537,-d+.067,w,.737,.117,slate);
  p.box(0,1.891,-d+.17,w,.046,.329,steel);
  p.box(0,1.857,-d+.264,w-.154,.023,.132,warm,f.light);
  const a=z-sites.dbd.z,c=z-sites.green.z;
  drawers(p,(a+c)/2,a-c-1.453,1.042,0x80949a);
  for(const k of [-1,1]) {
    const inner=k<0?c-.729:a+.729;
    p.box((k*w/2+inner)/2,.54,-d/2,w/2-Math.abs(inner),1.064,d-.05,slate);
  }
  for(const site of [sites.dbd,sites.green]) {
    const drive=site===sites.dbd,u=z-site.z,colour=drive?0x394e5c:0x138053;
    const edge=drive?gold:0x70d381,throat=drive?.355:.741;
    p.box(u,.552,-.398,1.416,.996,.674,colour);
    p.box(u,.464,-.054,1.351,.698,.034,rubber);
    p.box(u,.464,-.036,1.318,.669,.034,colour);
    p.box(u,.876,-.045,1.38,.064,.058,edge);
    p.box(u,.99,-.029,throat+.067,.136,.05,steel);
    p.box(u,.988,-.007,throat,.105,.036,0x09151b);
    p.box(u,1.025,.012,throat-.018,.018,.008,edge);
    p.box(u,.763,-.025,.232,.032,.034,steel);
    p.box(u,.74,-.021,.118,.057,.032,rubber);
    for(const side of [-1,1]) {
      p.box(u+side*.647,.515,-.014,.054,.583,.023,slate);
      for(const y of [.288,.682]) {
        p.box(u+side*.646,y,-.004,.042,.103,.03,steel);
        for(const k of [-1,1])p.print('bolt',u+side*.646,y+.034*k,.013,.015,.015);
      }
    }
    p.print(site.id,u,.505,-.015,.559,.204,drive?amber:'#12673e',drive?ink:paper);
    p.print(drive?'HDD ONLY':'RECYCLING',u,1.55,-d+.135,1.243,.286,
      drive?amber:'#14664a',drive?ink:paper);
    for(const k of [-1,1])p.box(u+k*.479,1.327,-d+.131,.248,.039,.014,edge);
  }
}

function spares(f,b) {
  const z=sites.stock.z,d=b.x1-b.x0,p=face(f,b.x0,z,-half);
  const left=b.z0-z,right=b.z1-z;
  p.box((left+right)/2,.064,-d/2,right-left,.128,d-.02,rubber);
  p.box((left+right)/2,b.h/2,-d+.04,right-left,b.h,.071,slate);
  p.box((left+right)/2,b.h-.074,-d/2,right-left,.148,d,blue);
  p.print(sites.stock.id,0,b.h-.075,.004,.633,.139);
  for(const u of [left+.03,-.768,0,.768,right-.03]) {
    p.box(u,.935,-d/2,.054,1.704,d-.04,steel);
    p.box(u,1.017,-.028,.068,1.347,.048,slate);
    for(let j=0;j<11;j++)p.box(u,.562+.099*j,-.002,.026,.042,.012,rubber);
  }
  for(const s of [-1,1]) {
    const end=s<0?left:right;
    const span=Math.abs(end)-.856,center=(end+.756*s)/2;
    drawers(p,center,span,.836,blue);
    for(let i=0;i<3;i++) {
      const y=.898+.288*i;
      p.box(center,y,-.345,span,.036,.646,steel);
      for(let j=0;j<4;j++) {
        const u=center+(j-1.5)*span/4;
        const colour=(i+j*2+s)%3?0x316988:0xb98436;
        p.box(u,y+.094,-.312,span/4-.018,.172,.481,colour);
        p.box(u,y+.167,-.284,span/4-.05,.04,.371,rubber);
        p.box(u,y+.089,-.068,.187,.062,.014,milk);
        p.print('seal',u,y+.089,-.057,.161,.049);
      }
    }
    const u=s*.384;
    drawers(p,u,.703,.854,slate);
    // The two pick shelves remain clear for the authoritative loose parts.
    for(const y of [1.065,1.539]) {
      p.box(u,y,-.35,.716,.066,.689,steel);
      p.box(u,y,-.008,.707,.049,.019,gold);
    }
    p.box(u,1.619,-.239,.723,.139,.451,rubber);
    p.print(s<0?'HDD':'PSU',u,1.618,-.01,.415,.112,amber,ink);
    p.box(u,1.487,-.204,.556,.035,.174,warm,f.light);
  }
}

function returnBench(f,panels,b) {
  const x=sites.bench.x,w=b.x1-b.x0,d=b.z1-b.z0,z=b.z1;
  const p=face(f,x,z,0);
  workLight(f,[b.x0+.098,2.085,b.z0+.192],[w-.195,0,0]);
  p.box(0,b.h-.049,-d/2,w,.098,d,steel);
  p.box(0,b.h-.076,-.019,w,.057,.044,gold);
  p.box(0,b.h-.005,-.376,2.194,.015,.677,0x245b62);
  p.box(0,b.h+.01,-.26,.763,.016,.373,rubber);
  p.box(0,1.537,-d+.027,w,1.15,.055,slate);
  p.box(0,2.143,-d+.15,w,.092,.347,blue);
  p.box(0,2.085,-d+.192,w-.195,.031,.207,warm,f.light);
  p.print(`${sites.bench.id}   /   ${sites.bench.label.toUpperCase()}`,0,1.794,-d+.061,2.114,.279);
  for(const s of [-1,1]) {
    drawers(p,s*1.777,1.164,.929,blue);
    p.box(s*2.369,1.127,-d+.02,.062,2.245,.185,steel);
    p.box(s*.934,1.316,-d+.079,.274,.138,.079,rubber);
    p.box(s*1.827,1.371,-d+.094,.699,.526,.12,0x667d83);
    for(let j=0;j<4;j++) {
      const u=s*(1.596+j*.134);
      p.box(u,1.329,-d+.167,.119,.313,.036,steel);
      p.box(u,1.353,-d+.192,.083,.113,.022,rubber);
      p.box(u,1.413,-d+.212,.052,.033,.027,j===1?gold:teal);
    }
    const a=x+s*.943,k=x+s*1.592;
    f.cable([[a,1.313,z-d+.11],[a,1.295,z-d+.218],[a+s*.073,1.196,z-d+.291],
      [a+s*.362,1.119,z-d+.352],[k-s*.075,1.176,z-d+.31],[k,1.34,z-d+.25],
      [k,1.353,z-d+.195]],.014,rubber,15);
    if(s===1)panels.face('log',x+1.996,1.845,z-d+.061,.229,.319,0);
    else {
      panels.face('vent',x-1.726,1.845,z-d+.061,.687,.185,0);
      p.print('seal',-1.936,1.699,-d+.062,.212,.065);
    }
  }
}

export function buildStorage(parent,upper,kit,panels) {
  const f=kit(parent,'Storage',true),top=kit(upper,'Storage door heads and roof');
  const bench=kit(parent,sites.bench.zone,true);
  partitions(f,top);
  for(const b of boxes) {
    if(b.kind==='locker')spares(f,b);
    if(b.kind!=='bench')continue;
    if(b.z0<storage.z0)returnBench(bench,panels,b);
    else returns(f,b);
  }
  panels.mount(bench.group);
  f.finish();
  top.finish();
  bench.finish();
}

import { InstancedMesh, Matrix4, PlaneGeometry, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import { painted, seeded } from './fabrication.mjs';
import { westSun } from './lighting-layout.mjs';
import { frontWeather } from './squall.mjs';

export const westWall = -7.62;
const head = 3.91, crown = 4.96;
// Centre along the west wall, width, sill and optional head in metres.
// The north light returns almost to floor level beside the service aisle.
const lights = [[-3.5,2,.63],[-1.5,2,2.54],[0,1,2.97],[1.5,2,2.97],[.655,3.69,4.14,crown]];

export function windowSill(z) {
  return lights.find(([center,width])=>Math.abs(z-center)<width/2)?.[2] ?? 4.125;
}

export function frameWindows(f) {
  const x=westWall, rubber=0x13232c, steel=0x475f6a;
  f.box(x,4.0175,-1,.122,.215,7,0x96a6ae);
  function rail(y,z,width) {
    f.box(x+.027,y,z,.04,.105,width,rubber,f.matte);
    f.box(x+.067,y,z,.073,.076,width,steel);
    f.box(x+.088,y+.033,z,.098,.014,width,0xa4b4ba,f.metal);
  }
  rail(head,-1,7.12);
  rail(2.54,-2.5,4);
  rail(2.97,1,3.06);
  rail(.63,-3.5,2.08);
  rail(4.14,.655,3.77);
  rail(crown,.655,3.77);
  for(const [z,start,end=head] of [[-4.5,.63],[-3.5,.63],[-2.5,.63],[-.5,2.54],
    [.5,2.97,crown],[2.5,2.97,crown],[-1.19,4.14,crown]]) {
    const y=(end+start)*.5, height=end-start;
    f.box(x+.031,y,z,.04,height,.114,rubber,f.matte);
    f.box(x+.078,y,z,.097,height,.079,steel);
    f.box(x+.129,y,z,.012,height,.026,0x90a3ab,f.metal);
  }
  // The overhead cable ladder lands in a solid spandrel, not the glass.
  f.box(x+.063,3.738,-.846,.154,.373,.737,steel);
  f.box(x+.145,3.72,-.81,.018,.207,.69,rubber);
}

// Linear elevations in metres, wrapped only along the yard. Red is
// coverage, equal green + blue is diffuse steel and the excess in either
// channel holds sodium / mercury light. Mipmaps then filter even thin wires
// against the sky without a dark fringe.
function elevation(width,height,span,draw) {
  const map=painted(width,height,(c,w,h)=>{
    const scale=w/span;
    c.fillStyle='#000';
    c.fillRect(0,0,w,h);
    c.setTransform(scale,0,0,-scale,w/2,h);
    function box(x,y,w,h,color) {
      c.fillStyle=color;
      c.fillRect(x,y,w,h);
    }
    function line(points,weight,color) {
      c.strokeStyle=color;
      c.lineWidth=weight;
      c.beginPath();
      c.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
      c.stroke();
    }
    function lamp(x,y,r,white=false) {
      const glow=c.createRadialGradient(x,y,0,x,y,r);
      const color=white?'#0000ff':'#00ff00';
      glow.addColorStop(0,color);
      glow.addColorStop(.065,color+'d2');
      glow.addColorStop(.19,color+'4c');
      glow.addColorStop(.47,color+'14');
      glow.addColorStop(1,color+'00');
      c.globalCompositeOperation='lighter';
      box(x-r,y-r,r*2,r*2,glow);
      c.globalCompositeOperation='source-over';
    }
    draw({c,box,line,lamp},span/2);
  },false);
  map.wrapS=RepeatWrapping;
  map.anisotropy=1;
  return map;
}

const shadow='#ff1111',iron='#ff3636',zinc='#ff7878',edge='#ffaaaa',ochre='#ff8431';

function transmission({c,box,line,lamp},towers) {
  for(const [i,[x,h]] of towers.entries()) {
    c.save();
    c.translate(x,h);
    c.scale(h,h);
    for(const s of [-1,1]) {
      const leg=y=>s*(.014+.069*Math.max(0,y-.32));
      line([[0,0],[leg(.08),-.08],[leg(.32),-.32],[leg(1),-1]],.006,iron);
      for(let n=0;n<14;n++){
        const y=.08+n*.065;
        line([[leg(y),-y],[-leg(y+.065),-y-.065]],.003,iron);
        if(n%2===0)line([[leg(y),-y],[-leg(y),-y]],.004,zinc);
      }
      for(const [k,width] of [.091,.138,.106].entries()){
        const y=-.069-k*.091;
        line([[0,y+.039],[s*width,y],[0,y],[s*width*.52,y+.019],[s*width*.72,y]],.005,iron);
        line([[s*width,y],[s*width,y-.042]],.004,shadow);
        for(let j=1;j<=5;j++)box(s*width-.007,y-j*.007,.014,.004,iron);
        if(!i)continue;
        const [a,b]=towers[i-1];
        const dx=(a-x+b*s*width)/h,dy=(b*(1+y-.042)-h)/h;
        c.beginPath();
        c.moveTo(s*width,y-.042);
        c.quadraticCurveTo((dx+s*width)/2,(dy+y)/2-.18,dx,dy);
        c.lineWidth=.0029;
        c.strokeStyle=shadow;
        c.stroke();
      }
    }
    c.restore();
    lamp(x,h,h*.034);
  }
}

function skyline() {
  const rand=seeded(772);
  return elevation(1280,320,280,(brush,limit)=>{
    const {box,lamp}=brush;
    for(let k=0;k<3;k++){
      for(let x=-limit;x<limit;x+=.18) {
        const y=21-k*4+4*Math.sin(.064*x+k)+1.7*Math.cos(.12*x-k)+.8*Math.sin(.63*x)+rand()*1.8;
        box(x,0,.29,y,['#ff9494','#ff6565','#ff2020'][k]);
      }
    }
    transmission(brush,[[-140,43],[-72,39],[36,48],[140,43]]);
    for(let x=-limit;x<limit-9;x+=13) {
      const y=6+rand()*3.9;
      box(x,0,13,y,iron);
      box(x,y-.31,13,.36,zinc);
      if(rand()>.6) {
        const h=12+rand()*6;
        box(x+5,y,1.6,h,shadow);
        box(x+5,y+h-1,1.6,.6,edge);
        lamp(x+6,y+h,1.4);
      }
      for(let i=0;i<9;i++)if(rand()>.46)box(x+i*1.37,y-2,1,.54,rand()>.3?'#ffb727':'#ff218f');
    }
  });
}

function switchyard() {
  return elevation(1536,448,96,brush=>{
    const {box,line,lamp}=brush;
    transmission(brush,[[-48,19],[-24,16],[5.9,19.3],[20.6,12.6],[48,19]]);
    for(const [x,y] of [[-37,6.5],[-15,7.3],[14,4.8],[35,6.6]]){
      box(x-5,0,10,y,iron);
      for(let n=0;n<32;n++)box(x-5+n*.31,0,.21,y-.24,zinc);
      box(x-5.2,y-.26,10.4,.26,shadow);
      box(x-5.2,y,10.4,.11,edge);
      for(const d of [-3.2,-.3,2.6]){
        box(x+d-1,y-.07,2,.73,iron);
        box(x+d-1,y+.66,2,.11,edge);
        box(x+d-1,0,2,3.25,shadow);
        for(let j=0;j<8;j++)box(x+d-.9,.3+j*.33,1.8,.12,iron);
        lamp(x+d,3.69,.86,true);
      }
    }
    for(let x=-48;x<48;x+=8) {
      for(const s of [-1,1])line([[x+s*.21,0],[x+s*.21,6.1]],.13,iron);
      for(let n=0;n<9;n++)
        line([[x-.21,n*.65],[x+.21,n*.65+.32],[x-.21,(n+1)*.65]],.07,iron);
      box(x-.41,5.93,.82,.15,zinc);
      for(const h of [4.18,5.32]) {
        box(x,h,8,.085,iron);
        for(const k of [1.7,4,6.3]){
          box(x+k-.058,h-.69,.116,.69,shadow);
          for(let n=1;n<7;n++)box(x+k-.12,h-.097*n,.24,.05,iron);
        }
        box(x,h-.73,8,.067,zinc);
      }
      if(x%16)lamp(x,6.04,.8);
    }
  });
}

// Four bays, then a clear approach to the doors. The glass shader uses
// the same pitch and dimensions for the end walls and shadows.
const pitch=4.8, bankDepth=7.6, halfWidth=1.7;

function transformers() {
  return elevation(1536,448,5*pitch,({c,box,line,lamp})=>{
    for(const bay of [-2,-1,1,2]) {
      const x=bay*pitch, h=Math.abs(bay)===1?2.34:2.6;
      box(x-1.97,0,3.94,.28,iron);
      box(x-1.97,.219,3.94,.061,zinc);
      box(x-halfWidth,.28,2*halfWidth,h-.28,iron);
      box(x-1.8,h-.09,3.6,.11,shadow);
      box(x-1.8,h+.02,3.6,.055,edge);
      // Radiator comb, expansion vessel, three glazed bushings and bus links.
      for(let i=0;i<20;i++){
        const u=x-1.59+i*.107;
        box(u,.44,.097,h-.71,shadow);
        box(u,.44,.05,h-.71,zinc);
        box(u,.44,.021,h-.71,edge);
      }
      for(const y of [.54,h-.38])box(x-1.64,y,2.25,.041,iron);
      for(const d of [.82,1.46])box(x+d,h,.064,.48,iron);
      const vessel=c.createLinearGradient(0,h+.32,0,h+.71);
      [shadow,iron,zinc,edge,zinc].forEach((color,i)=>vessel.addColorStop(i/4,color));
      box(x+.56,h+.32,1.18,.39,vessel);
      for(const d of [.69,1.54])box(x+d,h+.32,.043,.39,iron);
      line([[x+1.74,h+.52],[x+1.84,h+.52],[x+1.84,h-.27],[x+1.69,h-.27]],.06,zinc);
      for(const [k,d] of [-1.26,-.55,.16].entries()) {
        const u=x+d;
        box(u-.118,h+.07,.236,.123,zinc);
        box(u-.053,h+.19,.106,.84,shadow);
        for(let j=0;j<9;j++){
          box(u-.135,h+.22+j*.078,.27,.052,iron);
          box(u-.135,h+.26+j*.078,.27,.016,edge);
        }
        line([[u,h+.92],[u,h+1.07],[u-.37,h+1.39],[u-.37,4.13+k*.23]],.03,iron);
      }
      box(x+.72,.39,.86,1.36,shadow);
      box(x+.72,.47,.8,1.28,zinc);
      box(x+.72,1.72,.8,.039,edge);
      box(x+.84,1.25,.54,.19,iron);
      c.save();
      c.scale(.01,-.01);
      c.font='bold 15px monospace';
      c.fillStyle='#fffafa';
      c.fillText('TX-0'+(bay<0?3+bay:bay+2),(x+.877)*100,-128);
      c.restore();
      box(x+.93,1.057,.13,.07,'#ffdc19');
      line([[x+1.27,.98],[x+1.35,1.12],[x+1.43,.98],[x+1.27,.98]],.033,ochre);
      for(const y of [.68,1.37])box(x+1.46,y,.086,.113,iron);
      for(let n=0;n<5;n++)box(x+.82,.58+n*.048,.59,.025,shadow);
      for(const d of [-1.64,.59,1.65])box(x+d,.33,.03,h-.46,zinc);
      box(x-1.7,h-.19,3.4,.017,edge);
    }
    for(const x of [-7.28,2.59,7.22]){
      box(x-.092,0,.184,4.84,shadow);
      box(x-.092,0,.058,4.84,zinc);
      for(let k=0;k<3;k++)box(x-.19,4.13+k*.23,.38,.079,zinc);
      line([[x-.28,4.01],[x,4.81],[x+.28,4.01]],.033,iron);
    }
    for(let i=0;i<3;i++)box(-12,4.13+i*.23,24,.035,iron);
    for(const [x,y,white] of [[-7.28,4.04,true],[-2.38,2.61,false],[.04,1.73,false],[2.59,3.98,false],[7.22,4.02,true]]){
      box(x-.132,0,.264,.27,iron);
      box(x-.051,0,.102,y,iron);
      box(x-.051,0,.021,y,edge);
      box(x-.21,y-.089,.42,.19,shadow);
      box(x-.21,y+.101,.42,.031,zinc);
      box(x-.155,y-.064,.31,.084,white?'#ff64ff':'#ffff64');
      lamp(x,y,1.06,white);
    }
    box(2.46,1.61,.26,.128,'#ff35cf');
    lamp(2.59,1.68,.61,true);
  });
}

function guardrail() {
  return elevation(1024,160,11,({box})=>{
    for(const x of [-4.72,-2.47,.47,2.94,5.41]){
      box(x-.126,0,.252,.14,iron);
      box(x-.058,.14,.116,1.09,shadow);
      box(x-.049,.14,.073,1.08,zinc);
      box(x-.027,.14,.027,1.08,edge);
      for(const y of [.36,.47])box(x-.049,y,.076,.066,ochre);
    }
    // Leave a clear landing in front of the double doors.
    for(const [u,w] of [[-5.5,3.08],[.41,5.09]]) {
      for(const h of [.62,1.15]){
        box(u,h,w,.089,shadow);
        box(u,h+.021,w,.056,h>1?ochre:zinc);
        box(u,h+.074,w,.015,edge);
      }
    }
  });
}

// One repeatable field: rolling cloud density, wind-driven rain and the
// much slower beads running down the outside of the panes.
function weatherMap() {
  const rand=seeded(509);
  const field=painted(512,512,(c,w,h)=>{
    c.fillStyle='#000';
    c.fillRect(0,0,w,h);
    c.globalCompositeOperation='lighter';
    const tile=document.createElement('canvas');
    for(let n=8,gain=.49;n<=256;n*=2,gain*=.55) {
      tile.width=tile.height=n+1;
      const ctx=tile.getContext('2d');
      const pixels=ctx.createImageData(n+1,n+1);
      for(let y=0;y<=n;y++)for(let x=0;x<=n;x++) {
        const k=(y*(n+1)+x)*4;
        pixels.data[k]=x===n?pixels.data[k-n*4]:y===n?pixels.data[x*4]:255*rand();
        pixels.data[k+3]=255;
      }
      ctx.putImageData(pixels,0,0);
      c.globalAlpha=gain;
      c.drawImage(tile,.5,.5,n,n,0,0,w,h);
    }
    for(let i=0;i<510;i++) {
      const x=rand()*w,y=rand()*h;
      c.globalAlpha=.16+.67*rand();
      c.fillStyle='#00ff00';
      c.fillRect(x,y,.74+rand(),8+rand()*35);
    }
    tile.width=tile.height=16;
    const ctx=tile.getContext('2d');
    const bead=ctx.createRadialGradient(8,8,0,8,8,8);
    bead.addColorStop(0,'#0000ff');
    bead.addColorStop(.65,'#0000ffcb');
    bead.addColorStop(1,'#0000ff00');
    ctx.fillStyle=bead;
    ctx.fillRect(0,0,16,16);
    for(let i=0;i<1300;i++){
      const x=rand()*w,y=rand()*h,r=.63+2.8*rand()**4;
      c.globalAlpha=.4+.6*rand();
      c.drawImage(tile,x-r,y-r,2*r,2*r);
    }
  },false);
  field.wrapS=field.wrapT=RepeatWrapping;
  field.anisotropy=1;
  return field;
}

const glass = `
  varying vec3 site;
  varying vec2 pane;
  uniform sampler2D hills, yard, bank, rail, field;
  uniform float seconds, rain, flash, evening, power;

  // One gravity track per pane-space cell. A bead gathers, runs and
  // clears a tapering wake through the stationary spray behind it.
  vec4 runoff(vec2 at) {
    vec2 cell=vec2((at.x-.056*at.y)*6.5,at.y*1.21);
    cell.y+=fract(floor(cell.x)*.618);
    vec3 seed=fract(floor(cell).xyx*vec3(.1031,.103,.0973));
    seed+=dot(seed,seed.yzx+33.33);
    seed=fract((seed.xxy+seed.yzz)*seed.zyx);
    float age=fract(seed.x+seconds*(.14+seed.y*.22));
    float run=smoothstep(.01,.17,age)*(1.-smoothstep(.89,1.,age))*smoothstep(seed.z-.26,seed.z+.15,rain);
    vec2 drop=(fract(cell)-vec2(.25+.5*seed.y,.88-.79*age*age))*vec2(.154,.826);
    drop.x+=.0037*sin(at.y*29.+seed.x*12.);
    float tail=run*smoothstep(.0,.019,drop.y)*(1.-smoothstep(.081,.36,drop.y));
    tail*=1.-smoothstep(.92,1.,fract(cell.y));
    float wake=tail*(1.-smoothstep(.006,.019,abs(drop.x)));
    float thread=tail*(1.-smoothstep(.001,.007,abs(drop.x)));
    drop.y*=.65;
    float bead=run*(1.-smoothstep(.003,.013+.005*seed.z,length(drop)));
    vec2 uv=at*.62;
    float mist=texture2D(field,uv).b;
    vec2 slope=mist-vec2(texture2D(field,uv+vec2(.002,0.)).b,texture2D(field,uv+vec2(0.,.002)).b);
    float water=.78*mist*(1.-wake)+bead+.46*thread;
    vec2 normal=.58*slope*(1.-wake)+drop*(bead*96.)+vec2(drop.x*thread*124.,0.);
    return rain*vec4(water,wake,normal);
  }

  // A fixed channel beyond the yard, in angular coordinates. Vary the
  // path in altitude, never per frame; the storm clock drives its radiance.
  float channel(vec2 sky) {
    float h=sky.y;
    float x=${westSun[2]}+(h-.44)*.13+.018*sin(37.*h)+.006*sin(133.*h)
      +.0025*cos(413.*h)+.0014*sin(623.*h);
    float main=abs(sky.x-x);
    float side=abs(sky.x-(.205+.49*(.54-h)+.009*sin(84.*h)+.003*sin(285.*h)));
    float width=clamp(fwidth(sky.x),.0004,.004);
    float core=.0017/(width+.0017);
    float branch=smoothstep(.33,.48,h)*(1.-smoothstep(.538,.545,h));
    float d=min(main,side+(1.-branch)*.1);
    return core*(1.-smoothstep(.0003,.0012+width,main))+
      .43*core*branch*(1.-smoothstep(.0,.00094+width,side))+.096*exp(-188.*d);
  }

  vec3 skyLight(vec3 ray,vec3 horizon) {
    // Two cloud banks on the celestial dome. Texture scale contracts
    // towards the horizon and neither layer follows the camera.
    vec2 uv=vec2(-ray.z,-ray.x)*(.236/(.225+max(0.,ray.y)));
    float base=texture2D(field,uv+vec2(seconds*.0019,.17)).r;
    float tuft=texture2D(field,uv*3.81+vec2(seconds*.009,base*.14)).r;
    float wisp=texture2D(field,uv*12.23+vec2(seconds*.023,tuft*.09)).r;
    float billow=.64*base+.25*tuft+.11*wisp;
    float high=smoothstep(-.04,.74,ray.y);
    float density=smoothstep(.415,.595,billow+.12*rain);
    vec3 solar=normalize(vec3(-1.,${westSun[1]},${westSun[2]}));
    float angle=length(ray-solar);
    float sun=(1.-smoothstep(.0,.62,evening))*(1.-smoothstep(.0,.35,rain));
    vec3 blue=mix(vec3(.335,.46,.589)*(1.-.42*evening),vec3(.073,.124,.224),rain);
    vec3 cloud=mix(vec3(.869,.85,.799)*(1.-.4*evening),vec3(.26,.35,.452),rain);
    cloud-=vec3(.81,.78,.73)*(billow-.41+high*.29);
    vec3 sky=mix(blue,cloud,density);
    sky=mix(horizon,sky,smoothstep(.02,.42,ray.y));
    sky+=sun*vec3(1.,.78,.53)*((.8-.35*density)/(1.+angle*angle*44.)+3.*(1.-smoothstep(.004,.009,angle)));
    if(flash>.002){
      vec2 angular=ray.zy/max(.09,-ray.x);
      vec2 strike=(angular-vec2(${westSun[2]},.44))*vec2(2.6,4.1);
      float cloudLight=(1.53-billow)/(1.+dot(strike,strike));
      float streak=channel(angular)*smoothstep(.034,.16,ray.y);
      sky+=flash*vec3(.57,.71,1.)*(.52*cloudLight+4.6*streak);
    }
    return max(sky,vec3(.035,.065,.12));
  }

  vec3 layer(vec3 behind,sampler2D map,vec2 hit,vec2 span,vec3 haze,float mist,float gloss) {
    vec3 ink=texture2D(map,vec2(.5+hit.x/span.x,abs(hit.y)/span.y)).rgb;
    float paint=min(ink.g,ink.b);
    vec3 metal=ink.r*vec3(.086,.112,.14)+paint*vec3(.69,.72,.73);
    float fill=(1.-.45*evening)*(1.-.49*rain)+flash*.24;
    vec3 lit=mix(metal*fill,haze*ink.r,mist);
    vec2 lights=ink.gb-paint;
    lit+=lights.x*vec3(1.36,.76,.26)+lights.y*vec3(.69,1.11,1.43);
    return behind+(lit-behind*ink.r)*mix(gloss,1.,smoothstep(-.02,.02,hit.y));
  }

  const float pitch=${pitch}, depth=${bankDepth}, halfWidth=${halfWidth};

  // Trace the end face of the next transformer from the front plane.
  // It opens and closes with the angle of view instead of sliding with
  // the flat bank. Bay zero is the road from the entrance.
  vec3 sideWall(vec3 behind,vec2 front,vec2 slope,float gloss) {
    float along=front.x*sign(slope.x);
    float bay=ceil((along+halfWidth)/pitch);
    bay+=1.-step(.5,mod(bay,5.));
    float t=(bay*pitch-halfWidth-along)/max(.001,abs(slope.x));
    float y=front.y+t*slope.y;
    float h=mix(2.34,2.6,step(1.5,abs(mod(bay+2.5,5.)-2.5)));
    float panel=step(t,1.63)*step(abs(y),h);
    float rib=smoothstep(.52,.86,fract(t*5.));
    vec3 side=vec3(.165,.189,.22)*(.7+.3*rib+.26*t-.36*rain+flash*.38);
    side*=.74+.26*step(.28,abs(y));
    return mix(behind,side,panel*mix(gloss,1.,step(0.,y)));
  }

  void main() {
    vec2 at=vec2(-site.z,site.y);
    vec3 ray=normalize(site-cameraPosition);
    vec4 water=vec4(0.);
    if(rain>0.) {
      water=runoff(at);
      ray=normalize(ray+vec3(0.,water.w,-water.z)*.081);
    }
    vec2 slope=vec2(-ray.z,ray.y)/max(.09,-ray.x);
    vec2 wall=at+slope*(site.x+${-westWall});
    vec3 horizon=mix(vec3(1.,.794,.627),vec3(.5,.61,.731),evening);
    horizon=mix(horizon,vec3(.49,.653,.781),rain*(2.-rain));
    vec3 sky=skyLight(ray,horizon);
    // A horizontal service apron at grade intersects the four elevations.
    // Below each foot only its broken reflection remains in wet concrete.
    float reach=wall.y/max(.015,-slope.y);
    vec2 slab=vec2(wall.x+slope.x*reach,reach);
    float grain=texture2D(field,slab*vec2(.47,.83)).r;
    vec2 joint=abs(fract(slab/2.7+.5)-.5);
    float seam=(1.-smoothstep(.002,.011,min(joint.x,joint.y)))*(1.-smoothstep(4.,13.,reach));
    float stripe=(1.-smoothstep(.041,.068,abs(abs(slab.x+1.)-1.55)))*(1.-smoothstep(7.,28.,reach));
    float setback=depth-reach;
    float u=slab.x-clamp(setback,0.,5.)*${westSun[2]};
    float gap=abs(mod(u+pitch*.5,pitch)-pitch*.5);
    float footprint=step(2.4,abs(mod(u+12.,24.)-12.))*(1.-smoothstep(1.54,2.09,gap));
    float contact=footprint*smoothstep(-2.,-.96,setback)*(1.-smoothstep(.0,1.36,setback));
    float shadow=footprint*smoothstep(-.6,.1,setback)*(1.-smoothstep(4.2,5.2,setback));
    vec3 paving=mix(vec3(.36,.392,.408),vec3(.86,.61,.25),stripe);
    paving*=.78+.43*grain-.13*seam-.43*contact-.27*shadow*(1.-rain);
    paving*=1.-.43*rain-.3*evening+.48*flash;
    vec3 haze=horizon+flash*vec3(.27,.31,.38);
    paving=mix(paving,haze,.59*smoothstep(9.,105.,reach));
    vec3 exterior=mix(sky,paving,smoothstep(-.02,.01,-slope.y));
    float gloss=(.035+.56*rain)*smoothstep(.26,.79,grain);
    vec2 front=wall+slope*depth;
    exterior=layer(exterior,hills,wall+slope*143.,vec2(280.,70.),haze,.51+.17*rain,gloss);
    exterior=layer(exterior,yard,wall+slope*35.,vec2(96.,28.),haze,.115+.042*rain,gloss);
    exterior=sideWall(exterior,front,slope,gloss);
    exterior=layer(exterior,bank,front,vec2(24.,7.),haze,.047+.04*rain,gloss);
    exterior=layer(exterior,rail,wall+slope*1.82,vec2(11.,1.719),haze,.012,gloss);

    if(rain>0.) {
      vec2 wind=vec2(at.x-.31*at.y,at.y+seconds*2.41);
      float streak=texture2D(field,wind*.49).g+.49*texture2D(field,wind*.83+seconds*.21+slope*.42).g;
      float rim=max(0.,water.w+water.z*.3);
      exterior*=1.-.53*water.x-.11*water.y;
      exterior+=vec3(.73,.85,.96)*(.49*rain*streak+.36*water.x+1.54*rim);
    }
    // Glancing reflections of the illuminated diffuser rows stop at the
    // end of the hall, rather than continuing to a vanishing point.
    float run=(3.934-site.y)/max(.014,ray.y);
    float z=site.z+ray.z*run;
    float strip=abs(mod(z+1.16,2.32)-1.16);
    float reflected=power*smoothstep(.04,.14,ray.y)*step(0.,run)*(1.-smoothstep(14.,18.,run));
    exterior+=vec3(.063,.074,.08)*(1.-smoothstep(.08,.23,strip))*reflected;
    float grazing=1.+ray.x;
    exterior+=vec3(.067,.107,.129)*(.43+grazing);
    vec2 edge=min(pane,1.-pane);
    exterior*=.79+.21*smoothstep(.0,.055,min(edge.x,edge.y));
    gl_FragColor=vec4(exterior*exterior,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createWeather(scene) {
  const uniforms={
    hills:{value:skyline()},yard:{value:switchyard()},bank:{value:transformers()},
    rail:{value:guardrail()},field:{value:weatherMap()},
    seconds:{value:0},rain:{value:0},flash:{value:0},evening:{value:0},power:{value:1},
  };
  const material=new ShaderMaterial({
    uniforms,fragmentShader:glass,
    vertexShader:`
      varying vec3 site;
      varying vec2 pane;
      void main() {
        pane=uv;
        site=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
      }`,
  });
  const panes=new InstancedMesh(new PlaneGeometry(),material,lights.length+2);
  const matrix=new Matrix4();
  function pane(i,x,y,z,width,height) {
    matrix.makeRotationY(Math.PI/2).scale(new Vector3(width,height,1));
    panes.setMatrixAt(i,matrix.setPosition(westWall+x,y,z));
  }
  lights.forEach(([z,width,sill,top=head],i)=>pane(i,.011,(top+sill)*.5,z,width,top-sill));
  for(const [i,z] of [.49,1.51].entries())pane(lights.length+i,.26,1.59,z,.368,.817);
  scene.add(panes);
  return {
    update(state,job,seconds,dt) {
      const front=state.storm??frontWeather(state.plant,state.reduced);
      uniforms.seconds.value=state.reduced ? 0 : seconds;
      uniforms.rain.value=Math.sqrt(front?.rain??0);
      uniforms.flash.value=state.reduced ? 0 : front?.flash??0;
      uniforms.evening.value=state.echo?1:state.plant?.47:state.grid ? .82 : Math.min(1,(state.index??0)*.23);
      uniforms.power.value=front?.power??state.grid?.power??state.plant?.load??1;
    },
  };
}

import { InstancedMesh, Matrix4, PlaneGeometry, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import { painted, seeded } from './fabrication.mjs';
import { westSun } from './lighting-layout.mjs';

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

function switchyard(distant) {
  const rand=seeded(distant?772:1912);
  // R encodes the silhouette through the mist. G and B are separate
  // sodium and mercury light masks, so the clouds can flash behind them.
  return painted(1536,distant?512:768,(c,w,h)=>{
    const scale=h/6, left=distant?-8:-5, base=distant?0:-.8;
    c.setTransform(scale,0,0,-scale,-left*scale,h+base*scale);
    const box=(x,y,width,height,color)=>{
      c.fillStyle=color;
      c.fillRect(x,y,width,height);
    };
    const line=(points,width,color)=>{
      c.strokeStyle=color;
      c.lineWidth=width;
      c.beginPath();
      c.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
      c.stroke();
    };
    function light(x,y,r,color) {
      const glow=c.createRadialGradient(x,y,0,x,y,r);
      glow.addColorStop(0,color);
      glow.addColorStop(.08,color+'bc');
      glow.addColorStop(.26,color+'49');
      glow.addColorStop(1,color+'00');
      c.globalCompositeOperation='lighter';
      box(x-r,y-r,2*r,2*r,glow);
      c.globalCompositeOperation='source-over';
    }
    const amber='#00ff00', white='#0000ff', ink=distant?'#990000':'#ff0000';
    box(left,base,w/scale,6,'#000');
    if(distant) {
      for(let k=0;k<3;k++) {
        for(let x=-8;x<10;x+=.017) {
          const y=3.81-k*.31+.15*Math.sin(x*1.7+k*4)+.078*Math.cos(x*4.9)+rand()*.085;
          box(x,0,.024,y,['#260000','#510000','#6a0000'][k]);
        }
      }
      for(let x=-8;x<10;x+=.43) {
        const y=2.65+rand()*.47;
        box(x,0,.48,y,'#ad0000');
        if(rand()>.73) {
          const top=y+.56+rand()*.47;
          box(x,y-.06,.067,top-y,ink);
          box(x-.01,top-.075,.09,.024,'#b60000');
          light(x+.035,top,.062,amber);
        }
        for(let i=0;i<6;i++)if(rand()>.6)box(x+i*.067,y-.081,.032,.019,rand()>.3?amber:white);
      }
    }

    const towers=distant?[[-8,3.69,.57],[-3.1,3.76,.51],[1.4,3.98,.62],[4,3.68,.54],[8.7,4.23,.58]]:
      [[-5.7,3.47,.82],[-.92,3.92,.89],[2.93,3.46,.79],[5.48,4.34,1.08],[8.73,3.98,.95]];
    for(const [i,[x,y,size]] of towers.entries()) {
      c.save();
      c.translate(x,y);
      c.scale(size,size);
      for(const sign of [-1,1]) {
        line([[0,0],[sign*.071,-.26],[sign*.068,-.81],[sign*.276,-2.91]],.024,ink);
        for(let j=0;j<12;j++) {
          const width=.066+Math.max(0,j-3)*.019;
          const yy=-.235-.192*j;
          line([[width*sign,yy],[-(width+.014)*sign,yy-.192]],.011,ink);
        }
        for(const [j,arm] of [.31,.46,.38].entries()) {
          const yy=-.17-j*.268;
          line([[0,yy+.108],[sign*arm,yy],[0,yy]],.019,ink);
          line([[sign*.087,yy],[sign*arm*.46,yy+.059],[sign*arm*.68,yy]],.01,ink);
          line([[sign*arm,yy],[sign*arm,yy-.085]],.014,ink);
          for(let k=1;k<5;k++)box(sign*arm-.019,yy-.018*k,.038,.009,ink);
          if(!i)continue;
          const [a,b,s]=towers[i-1];
          const dx=(a-x+s*sign*arm)/size,dy=(b-y+s*(yy-.085))/size;
          c.beginPath();
          c.moveTo(sign*arm,yy-.085);
          c.quadraticCurveTo(dx*.5,(yy+dy)*.5-.43,dx,dy);
          c.lineWidth=.009;
          c.strokeStyle=ink;
          c.stroke();
        }
      }
      c.restore();
      light(x,y,distant ? .073 : .118,amber);
    }
    if(distant)return;

    const apron=c.createLinearGradient(0,-.8,0,.84);
    apron.addColorStop(0,'#ff0000');
    apron.addColorStop(1,'#c70000');
    box(-5,-.8,12,1.64,apron);
    for(let x=-5;x<7;x+=1.34) {
      const y=1.37+rand()*.46;
      box(x,.81,1.09,y-.81,ink);
      box(x-.034,y,1.15,.054,ink);
      for(let k=0;k<8;k++)box(x+.055+k*.075,.91,.034,y-.1-.91,'#dd0000');
      for(let k=0;k<3;k++) {
        const u=x+.17+.31*k;
        box(u,y,.049,.39,ink);
        for(let j=0;j<6;j++)box(u-.021,y+.081+j*.043,.092,.023,ink);
        line([[u,y+.37],[u+.076,y+.51],[u+.31,y+.37]],.015,ink);
      }
      box(x+.78,y-.46,.233,.296,'#ec0000');
      box(x+.84,y-.234,.073,.03,amber);
    }
    for(const [x,y,color] of [[-4,2.56,white],[-1.86,3.46,amber],[-1.44,1.89,amber],[-.22,1.82,white],
      [1.49,2.46,amber],[3.76,2.28,white],[4.39,1.87,amber],[5.75,2.77,amber]]) {
      box(x,.74,.034,y-.74,ink);
      box(x-.06,y-.071,.23,.103,ink);
      light(x+.077,y-.06,.36,color);
      box(x+.027,y-.09,.103,.043,color===amber?'#ffdd00':'#ff00dd');
      light(x,.83,.29,color);
      c.globalCompositeOperation='lighter';
      for(let i=0;i<138;i++) {
        const u=rand();
        c.globalAlpha=(1-u)*rand()*.56;
        box(x+(rand()-.71)*(.16+.51*u),.81-1.58*u,.037+rand()*.24,.012,color);
      }
      c.globalAlpha=1;
      c.globalCompositeOperation='source-over';
    }
  },false);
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
    for(let i=0;i<680;i++) {
      const x=rand()*w, y=rand()*h;
      c.globalAlpha=.25+.7*rand();
      c.fillStyle='#00ff00';
      c.fillRect(x,y,.6+rand(),6+rand()*34);
      c.fillStyle='#0000ff';
      c.beginPath();
      c.ellipse(x,y,.58+rand(),.86+rand()*2,0,0,2*Math.PI);
      c.fill();
      if(i%4===0) {
        c.globalAlpha=.29;
        const length=rand()*47;
        c.fillRect(x-.51,y-length,1.02,length);
      }
    }
  },false);
  field.wrapS=field.wrapT=RepeatWrapping;
  return field;
}

const glass = `
  varying vec3 site;
  varying vec2 pane;
  uniform sampler2D hills, yard, field;
  uniform float seconds, rain, flash, evening, power;
  void main() {
    vec2 at=vec2(-site.z,site.y);
    vec3 ray=normalize(site-cameraPosition);
    vec2 slope=vec2(-ray.z,ray.y)/max(.74,-ray.x);
    float water=rain>0. ? rain*texture2D(field,at*.68).b : 0.;
    // Project the eye ray past the reveal onto successive curtains. The
    // bounded slope keeps the switchyard in range at cutaway angles.
    vec2 nearAt=at+slope*1.5+water*vec2(.029,.061);
    vec2 farAt=at+slope*3.8+water*vec2(.061,.093);
    vec3 pylons=texture2D(yard,(nearAt+vec2(5.,.8))/vec2(12.,6.)).rgb;
    vec3 ridge=texture2D(hills,(farAt+vec2(8.,0.))/vec2(18.,6.)).rgb;
    float clouds=texture2D(field,farAt*vec2(.068,.19)+vec2(seconds*.004,0.)).r;
    float veil=texture2D(field,farAt*vec2(.23,.53)+vec2(seconds*.017,.06)).r;
    float billow=mix(clouds,veil,.28)-.52;
    float high=smoothstep(2.83,5.53,farAt.y+1.93*billow);
    vec3 horizon=mix(vec3(1.04,.72,.52),vec3(.48,.56,.69),evening);
    vec3 dusk=mix(horizon,vec3(.21,.33,.47),high);
    vec3 storm=mix(vec3(.48,.72,.83),vec3(.095,.161,.26),high);
    vec3 sky=mix(dusk,storm,rain*(2.-rain))-vec3(.21,.31,.41)*billow;
    vec3 solar=normalize(vec3(-1.,${westSun[1]},${westSun[2]}));
    float angle=length(ray-solar);
    float sun=(1.-smoothstep(.0,.62,evening))*(1.-smoothstep(.0,.35,rain));
    sky+=sun*vec3(1.,.78,.53)*(.75/(1.+angle*angle*56.)+3.*(1.-smoothstep(.004,.009,angle)));
    vec2 strike=(farAt-vec2(.45,4.56))*vec2(.49,.37);
    sky+=flash*vec3(.4,.45,.53)*(.46+clouds)/(1.+dot(strike,strike));
    vec3 exterior=mix(sky,vec3(.1,.19,.27),ridge.r);
    exterior=mix(exterior,vec3(.063,.116,.158),pylons.r);
    vec2 lamps=ridge.gb*(1.-pylons.r)+pylons.gb*mix(.55+.45*rain,1.,smoothstep(.6,.85,nearAt.y));
    exterior+=lamps.x*vec3(1.37,.79,.29)+lamps.y*vec3(.68,1.09,1.45);

    if(rain>0.) {
      vec2 wind=vec2(at.x-.31*at.y,at.y+seconds*2.41);
      float streak=texture2D(field,wind*.51).g+.49*texture2D(field,wind*.86+seconds*.21).g;
      float bead=texture2D(field,at*.47+vec2(.0,seconds*.12)).b;
      exterior+=vec3(.63,.81,.93)*(.35*water+rain*(.46*streak+.27*bead));
    }
    // Very soft reflections of the diffuser rows in the lower lights.
    float z=site.z+ray.z*(3.934-site.y)/max(.04,ray.y);
    float strip=abs(mod(z+1.16,2.32)-1.16);
    float reflected=power*smoothstep(.04,.14,ray.y)*(1.-step(3.934,site.y));
    exterior+=vec3(.064,.074,.08)*(1.-smoothstep(.08,.26,strip))*reflected;
    float grazing=1.+ray.x;
    exterior+=vec3(.067,.107,.129)*(.49+grazing);
    vec2 edge=min(pane,1.-pane);
    exterior*=.79+.21*smoothstep(.0,.055,min(edge.x,edge.y));
    gl_FragColor=vec4(exterior*exterior,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createWeather(scene) {
  const uniforms={
    hills:{value:switchyard(true)},yard:{value:switchyard(false)},field:{value:weatherMap()},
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
      uniforms.seconds.value=state.reduced ? 0 : seconds;
      uniforms.rain.value=Math.sqrt(state.storm?.rain??0);
      uniforms.flash.value=state.reduced ? 0 : state.storm?.flash??0;
      uniforms.evening.value=state.grid ? .82 : Math.min(1,(state.index??0)*.23);
      uniforms.power.value=state.storm?.power??state.grid?.power??1;
    },
  };
}

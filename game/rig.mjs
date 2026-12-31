import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dock, pose, stride, travel } from './motion.mjs';
import { createFooting, soleOffset } from './footing.mjs';
import { operatorPosition, riseTime } from './hero.mjs';
import { collarStroke, valveStroke } from './drive.mjs';
import { seeded } from './fabrication.mjs';
import { readChronograph } from './chronograph.mjs';
import { beadCount, glassFilm, lensAt, lensEdge } from './eyewear.mjs';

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
const samples = (n,fn) => Array.from({length:n},(_,i)=>fn(i));
const ankle = .095, thigh = .423, shin = .409, arm = .299, forearm = .253;

// A one-row ORM swatch book lets painted metal, glass beads, leather and
// cloth live in one indexed mesh per bone, without flattening their finishes.
const finishes = [[.87,0],[.57,0],[.33,.09],[.29,.73],[.68,.04],[.32,.25],
  [.61,0],[.49,0],[.29,0]];
const swatches = new T.DataTexture(Uint8Array.from(finishes.flatMap(
  ([rough,metal]) => [255,rough*255,metal*255,255])),finishes.length,1);
swatches.needsUpdate = true;
const surface = new T.MeshStandardMaterial({
  vertexColors:true, metalness:1, roughness:1, roughnessMap:swatches, metalnessMap:swatches,
});
// Within one nearest-filtered swatch the fractional U is free. Reflective
// bands use it across the cut, with V measured along the seam in metres.
surface.onBeforeCompile=function(shader) {
  shader.uniforms.regard={value:this.userData.regard??v()};
  shader.uniforms.damp={value:this.userData.damp??new T.Vector4(0,0,0,0)};
  shader.vertexShader='varying vec4 grainAt; varying float swatch; uniform vec3 regard;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`
      #include <begin_vertex>
      swatch=uv.x*${finishes.length}.;
      // On the eye mesh V holds each lid's signed travel to the closed arc.
      transformed.y+=regard.z*uv.y;
      grainAt=vec4(transformed,uv.y);
      // Keep forearm detail in the rest pose as the elbow folds.
      if(floor(swatch)==6. && uv.y<0.) grainAt.y=uv.y+.5;
    `);
  shader.fragmentShader=`
    varying vec4 grainAt;
    varying float swatch;
    uniform vec3 regard;
    uniform vec4 damp;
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
      float textile=floor(swatch);
      vec2 pattern=vec2(grainAt.x+grainAt.z*.638,grainAt.y-grainAt.z*.34);
      // A continuous trouser leg carries its unbent twill coordinates.
      if(textile<.5 && grainAt.w<-.4)pattern=vec2(swatch-.5,grainAt.w+1.);
      vec2 twill=pattern*337.;
      float fleck=clothNoise(twill)-.5;
      float rubbed=clothNoise(pattern*29.+31.2);
      float dirt=clothNoise(pattern*12.-17.);
      float cloth=1.-step(.5,textile);
      float leather=1.-step(.5,abs(textile-1.));
      float tape=1.-step(.5,abs(textile-5.));
      float weave=sin((twill.x+twill.y*.5)*6.28)*sin((twill.y-twill.x*.32)*6.28);
      weave*=1.-smoothstep(.18,.58,length(fwidth(twill)));
      float seam=sin(pattern.y*157.+pattern.x*39.+4.5*dirt+.3*rubbed);
      float valley=pow(max(0.,seam),4.)*smoothstep(.13,.8,dirt);
      float crease=cloth*(.09*seam-.26*valley);
      float drape=(rubbed-.54)*.17+fleck*.27+.09*weave+crease;
      float glint=0.;
      float relief=0.;
      float nap=0.;
      float finish=0.;
      float soak=0.;
      if(damp.w>0.) {
        vec3 spot=grainAt.xyz-damp.xyz;
        spot.y*=.64;
        soak=damp.w*(1.-smoothstep(.05,.16,length(spot)+.031*fleck+.059*(rubbed-.5)));
        diffuseColor.rgb*=1.-soak*mix(vec3(.18,.13,.09),vec3(.56,.47,.39),max(cloth,leather));
      }
      if(textile<5.5) {
        diffuseColor.rgb*=1.+drape*(.17+.8*cloth+.4*leather);
        diffuseColor.rgb*=1.-(.07+cloth*.12+leather*.19)*pow(1.-dirt,2.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.205,.163,.106),
          smoothstep(.7,.86,dirt)*(.066*cloth+.175*leather));
        if(cloth>.5 && grainAt.w>0.) {
          // Grime transferred at the belt and below the arms.
          float transfer=grainAt.w*smoothstep(.44,.81,.57*dirt+.43*rubbed+.26*fleck);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.071,.053,.029),.72*transfer);
          diffuseColor.rgb*=1.+.18*weave+.16*fleck;
          relief=.044*fleck+.033*weave-.06*valley;
          finish=.07*transfer-.092*rubbed;
        }
        float scuff=leather*grainAt.w*smoothstep(.52,.81,rubbed+.22*fleck);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.59,.33,.145),.41*scuff);
        if(leather>.5 && grainAt.w>0.) {
          // Crushed grain and shallow wrinkles where the leather pulls
          // across the knuckles. The wear mask follows the cut of the glove.
          float tension=grainAt.y+grainAt.x*.36+.005*rubbed+.0013*fleck;
          float wrinkle=smoothstep(.74,1.,cos(tension*921.))*(1.-rubbed);
          float napGrain=clothNoise(pattern*865.)-.5;
          nap=grainAt.w;
          diffuseColor.rgb*=.94+nap*(.32*fleck+.28*napGrain-.47*wrinkle);
          relief=nap*(.094*napGrain+.067*fleck-.12*wrinkle);
          finish=nap*(.15*napGrain+.19*wrinkle)-.23*scuff;
        }
        if(abs(textile-4.)<.5 && grainAt.w>.5) {
          // Scuffed rubber on the exposed crowns of the knuckle guards.
          diffuseColor.rgb*=.94+.52*fleck+.46*rubbed;
          relief=.085*fleck;
          finish=-.28*rubbed;
        }
        if(abs(textile-2.)<.5 && grainAt.w>.5) {
          float tooth=clothNoise(pattern*574.)-.5;
          diffuseColor.rgb*=.97+.21*tooth+.14*(rubbed-.5);
          relief=.064*tooth;
          finish=.07+.16*tooth;
        }
        if(tape>.5) {
          diffuseColor.rgb*=.9+.24*fleck;
          relief=.074*fleck;
          if(grainAt.w>0.) {
            // Two recessed rows of short lockstitches, filtered to a
            // continuous seam as the camera moves back.
            float edge=abs(fract(swatch)-.5)*2.5;
            float blur=min(.084,.45*fwidth(edge));
            float d=abs(edge-.81);
            float puncture=1.-smoothstep(.038,.102+blur,d);
            float thread=1.-smoothstep(.01,.042+blur,d);
            float dash=cos(grainAt.w*820.)*(1.-smoothstep(.002,.006,fwidth(grainAt.w)));
            float stitch=thread*(.5+.44*dash)-.54*puncture;
            float wear=smoothstep(.6,.87,rubbed+.31*fleck+.11*edge);
            diffuseColor.rgb*=max(.12,.95+.13*fleck+.18*(dirt-.5)+stitch-.28*wear);
            relief+=.19*stitch;
            finish=.12+.2*wear+.18*puncture;
            tape*=(1.-.65*wear)*(1.-.51*puncture);
          }
        }
        if(abs(textile-4.)<.5 && grainAt.w<-.5) {
          // The knit is measured in the unbent cuff, not in world space.
          float rib=atan(grainAt.x,grainAt.z)*96.;
          float row=(grainAt.w+1.)*2920.;
          float knit=sin(rib+.7*sin(row))*(1.-smoothstep(1.4,4.,fwidth(rib)));
          float yarn=cos(row)*(1.-smoothstep(1.4,4.,fwidth(row)));
          nap=.83;
          diffuseColor.rgb*=1.+.16*knit+.084*yarn+.29*fleck;
          relief=.039*knit+.022*yarn;
        }
      } else if(textile<6.5) {
        // Follow the circumference of the jaw or the narrower forearm.
        float forearm=1.-step(0.,grainAt.w);
        vec2 skin=vec2(atan(grainAt.x,grainAt.z)*mix(.086,.036,forearm),grainAt.y);
        vec2 pores=skin*990.;
        float grain=clothNoise(pores)-.5;
        float detail=1.-smoothstep(.3,1.2,length(fwidth(pores)));
        diffuseColor.rgb*=1.+.054*fleck+detail*(.14+.24*abs(grainAt.w))*grain;
        relief=.042*grain*detail;
        if(forearm>.5) {
          float warmth=clothNoise(skin*62.)-.5;
          float poresAt=clothNoise(skin*381.);
          vec2 cell=skin*168.;
          float pick=fiberHash(floor(cell));
          vec2 spot=fract(cell)-.5+.52*(fract(pick*vec2(21.,33.))-.5);
          float speck=1.-smoothstep(.027,.13+.045*rubbed,length(spot));
          speck*=smoothstep(.58,.95,pick)*(1.-smoothstep(.21,.69,length(fwidth(cell))));
          float vessel=skin.x+.005*sin(skin.y*44.)+.0017*warmth+.0003*fleck;
          float vein=1.-smoothstep(.0005,.0037,min(abs(vessel-.012),abs(vessel-.034-.14*skin.y)));
          vein*=smoothstep(.057,.133,-skin.y)*(1.-smoothstep(.191,.218,-skin.y));
          float fold=skin.y+.003*sin(68.*skin.x)+.0005*fleck;
          float creases=1.-smoothstep(.0003,.0021,min(abs(fold+.014),abs(fold+.021+.001*warmth)));
          creases*=1.-smoothstep(.026,.052,abs(skin.x));
          // Sparse, fine hair. Fade out before the strand width drops below a pixel.
          vec2 field=vec2(skin.x+skin.y*.34,skin.y)*vec2(435.,162.);
          float seed=fiberHash(floor(field));
          vec2 uv=fract(field)-.5;
          float curl=.21*uv.y*uv.y+uv.y*(seed-.76);
          float hair=1.-smoothstep(.008,.112,abs(uv.x+curl+.97*(seed-.81)));
          hair*=smoothstep(.62,.88,seed)*(1.-smoothstep(.04,.42,abs(uv.y)));
          hair*=1.-smoothstep(.14,.66,length(fwidth(field)));
          diffuseColor.rgb*=vec3(.86,.91,.96)+vec3(.13,.22,.28)*warmth+
            vec3(.11,.18,.24)*(rubbed-.5)-vec3(.19,.32,.38)*speck-
            vec3(.115,.052,.032)*vein-.29*hair-vec3(.12,.18,.23)*creases;
          relief+=.062*(poresAt-.5)+.033*vein-.049*creases;
          finish=-.088+.19*warmth+.13*creases+.14*(poresAt-.5);
        }
        #ifdef FACE_SKIN
          else if(grainAt.w>.07) {
            // The face's U carries the cheek mask and V the beard. Pigment
            // follows the jaw instead of the screen, down to the pore cutoff.
            float beard=grainAt.w-.1, cheek=2.5*(fract(swatch)-.5);
            float blood=clothNoise(skin*68.+fleck*.09)-.5;
            vec2 cell=skin*163.;
            float seed=fiberHash(floor(cell));
            vec2 spot=fract(cell)-.5+.55*(fract(seed*vec2(27.,51.))-.5);
            float radius=.064+.144*fract(seed*43.);
            float blur=length(fwidth(cell));
            float speck=(1.-smoothstep(.026,radius+.28*blur,length(spot)));
            speck*=smoothstep(.52,.93,seed)*cheek*(1.-smoothstep(.17,.55,blur));
            float roots=detail*smoothstep(.21,.47,-grain)*beard;
            float pigment=.66*blood+.57*(rubbed-.5)+.14*fleck;
            diffuseColor.rgb*=vec3(.99,.98,.98)+vec3(.11,.21,.27)*pigment-
              speck*vec3(.44,.61,.7)-roots*vec3(.33,.31,.3);
            float oil=1.-smoothstep(.012,.04,abs(grainAt.x));
            finish=-.091-.106*oil+.07*beard+.1*pigment+.22*detail*grain;
            relief+=.076*grain*detail-.062*roots+.033*fleck;
          }
        #endif
      } else if(textile<7.5) {
        float strand=grainAt.w*1960.+sin(grainAt.y*67.);
        float detail=1.-smoothstep(.55,3.,fwidth(strand));
        diffuseColor.rgb*=1.+detail*(.24*sin(strand)+.19*sin(strand*.53))+.28*fleck;
      } else {
        vec2 eye=vec2(grainAt.x-sign(grainAt.x)*.0325,grainAt.y-.0005)-regard.xy;
        float r=length(eye), blur=clamp(fwidth(r),.00012,.002);
        vec3 iris=mix(vec3(.46,.204,.072),vec3(.044,.028,.018),smoothstep(.0036,.0056,r));
        iris*=1.+.38*fleck-49.*eye.y;
        iris=mix(vec3(.009,.008,.006),iris,smoothstep(.0024-blur,.0024+blur,r));
        diffuseColor.rgb*=mix(iris,vec3(1.),smoothstep(.0059-blur,.0059+blur,r));
        glint=.54*(1.-smoothstep(.0007-blur,.0007+blur,length(eye-vec2(.0017,.0016))));
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.115*fleck+.12*(rubbed-.46)+.17*nap+finish,.14,.98);
      if(damp.w>0.) {
        vec2 bead=pattern*177.;
        float pick=fiberHash(floor(bead));
        vec2 d=fract(bead)-.5+.39*(fract(pick*vec2(21.,33.))-.5);
        float aa=clamp(.57*length(fwidth(bead)),.012,.39);
        float cap=(1.-smoothstep(.051,.16+aa,length(d)))*smoothstep(.65,.89,pick);
        float pearls=soak*cap*(1.-smoothstep(.17,.39,aa));
        relief+=.61*pearls;
        glint+=.52*pearls;
        roughnessFactor=mix(roughnessFactor,.155,soak);
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 slope=vec3(dFdx(relief),dFdy(relief),0.);
      normal=normalize(normal-slope+normal*dot(slope,normal));
    `).replace('#include <opaque_fragment>',`
      float grazing=1.-max(0.,dot(normal, normalize(vViewPosition)));
      outgoingLight+=pow(grazing,3.5)*(.083*cloth+.029*leather)*vec3(.69,.74,.77);
      float facing=1.-grazing;
      outgoingLight+=diffuseColor.rgb*tape*(.04+.47*facing*facing*facing*(.67+.53*rubbed));
      if(abs(textile-6.)<.5) {
        #ifdef FACE_SKIN
        // A thin warm lobe in the cheek and ear. Borrow incident diffuse
        // energy; there is no emissive rim when the hall goes dark.
        float thin=smoothstep(.053,.085,abs(grainAt.x));
        float edge=grazing*grazing;
        vec3 wrap=vec3(.26,.156,.112)+vec3(.55,.222,.105)*edge*(1.+.69*thin);
        outgoingLight-=totalSpecular*(.35-.12*edge);
        #else
        vec3 wrap=vec3(.24,.145,.104)+vec3(.4,.17,.08)*grazing*grazing;
        #endif
        outgoingLight+=reflectedLight.indirectDiffuse*wrap;
      }
      outgoingLight+=nap*pow(grazing,3.)*vec3(.033,.024,.016);
      if(abs(textile-7.)<.5) outgoingLight+=pow(grazing,3.)*vec3(.033,.021,.015);
      outgoingLight+=glint*.62;
      #include <opaque_fragment>`);
};
const leather = c => [c,1], enamel = c => [c,2], steel = c => [c,3];
const rubber = [0x202832,4], tape = [0xd7e6e1,5], alloy = steel(0xb5bfcc);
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
    return g;
  }

  // A shaped panel shares its edge loops and normals. The optional vertex
  // tint is in linear light; swatch V can carry a skin mask or strand coordinate.
  panel(c,rows,wrap=false,seal=false) {
    const n=rows[0].length, points=[], indices=[];
    for(const [j,row] of rows.entries()) for(const [i,[x,y,z]] of row.entries()) {
      points.push(x,y,z);
      if(j && (wrap || i<n-1)) {
        const a=j*n+i, b=j*n+(i+1)%n;
        indices.push(a-n,b-n,a,b-n,b,a);
      }
    }
    if(seal) {
      const end=(rows.length-1)*n;
      for(let i=1;i<n-1;i++)indices.push(0,i+1,i,end,end+i,end+i+1);
    }
    const {color,uv}=this.add(c,sheet(points,indices)).attributes;
    let i=0;
    for(const row of rows) for(const [,,,tint=1,detail=0,across=0] of row) {
      const [r,g,b]=Array.isArray(tint) ? tint : [tint,tint,tint];
      color.setXYZ(i,color.getX(i)*r,color.getY(i)*g,color.getZ(i)*b);
      uv.setXY(i,uv.getX(i)+across*.4/finishes.length,detail);
      i++;
    }
  }

  box(c,x,y,z,w,h,d,r=0,q) {
    this.add(c,r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),x,y,z,q);
  }

  oval(c,x,y,z,w,h,d,q,n=10) {
    this.add(c,new T.SphereGeometry(1,n,Math.ceil(n*.6)).scale(w,h,d),x,y,z,q);
  }

  shell(c,rows,n=14,power=1,x=0,y=0,z=0,q) {
    return this.add(c,loft(rows,n,power),x,y,z,q);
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

// Share only rigid geometry across the two crews. The meshes and their
// gaze and wetness uniforms stay separate, as do all deforming buffers.
const faceForms = [p=>face(p,false),p=>face(p,true)];
const stock = new Map([belt,boot,eyePanel,helmet,valveKey,spanner,driver,...faceForms].map(build=>[build,null]));

function part(parent,name,build,cast=true,material=surface) {
  let geometry=stock.get(build);
  if(!geometry) {
    const parts = new Parts();
    build(parts);
    geometry=mergeGeometries(parts.pieces);
    if(stock.has(build))stock.set(build,geometry);
  }
  const mesh = new T.Mesh(geometry,material);
  mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = !material.transparent;
  parent.add(mesh);
  return mesh;
}

// Lay short runs of topstitch on a turned edge. The path already includes
// the clearance from the underlying panel; front chooses its winding.
function sew(p,c,path,front=-1) {
  const positions=[], indices=[];
  for(let i=1;i<path.length;i++) {
    const [x,y,z]=path[i-1], [u,v,w]=path[i];
    const dx=u-x, dy=v-y, dz=w-z;
    const n=max(1,Math.round(hypot(dx,dy,dz)/.008));
    const half=.00078*front/max(.0001,hypot(dx,dy));
    for(let j=0;j<n;j++) {
      const a=positions.length/3;
      for(const s of sides) for(const t of [.1,.78]) {
        const k=(j+t)/n;
        positions.push(x+k*dx-s*dy*half,y+k*dy+s*dx*half,z+k*dz);
      }
      indices.push(a,a+1,a+2,a+1,a+3,a+2);
    }
  }
  p.add(c,sheet(positions,indices));
}

let vestGeometry;
const vestLean=.46, vestTurn=.25, vestRoll=.1;
function vest() {
  const p=new Parts();
  const lime=0xa4bf1d, edge=0xd8611c, silver=[0x9caeb3,5];
  const profile = [
    [.043,.155,.107,0,.001,.46],[.068,.18,.128,0,.002],
    [.076,.175,.122,.001,.002,.64],[.085,.179,.128,.001,-.003,1.06],
    [.093,.176,.124,.001,-.004],[.138,.164,.116,0,-.006],
    [.152,.155,.11,0,-.004,.62],[.166,.163,.119,0,.006,1.08],
    [.183,.156,.113,0,.007],[.228,.155,.111,.001,.003],
    [.239,.161,.117,.001,.003],[.257,.151,.109,.003,-.007,.63],
    [.284,.169,.125,.006,-.013],[.32,.179,.134,.009,.008],
    [.369,.19,.138,.01,.005],[.411,.191,.131,.009,.002],
    [.462,.179,.111,.004,.001],[.493,.154,.093,0,0],
    [.512,.124,.081,0,0],[.522,.079,.072,0,0],
  ];
  function at(y) {
    const j=profile.findIndex(r=>r[0]>=y), a=profile[j-1], b=profile[j];
    return samples(6,k=>lerp(a[k]??1,b[k]??1,(y-a[0])/(b[0]-a[0])));
  }
  // The hem catches on the pouches. Fan the folds towards the side darts,
  // leaving room over the blades. Every layer follows the same cut.
  function cut([y,w,d,z,fold,shade=1],a,lift=0) {
    const round=x=>Math.sign(x)*Math.abs(x)**.88;
    const side=sin(a), back=max(0,-cos(a)), waist=falloff(y-.19,.13);
    const gather=falloff(y-.327,.094)*side**4;
    const pull=sin(5*a-12*y+.3)+.56*cos(9*a+14*y);
    const tuck=waist*(.64*pull+.39*sin(7*a-19*y))+.62*gather*cos(43*y+4*a);
    const radius=lift+.005*tuck+.3*fold*sin(3*a+8*y);
    const drop=ease(.05,.126,y)*(1-ease(.2,.39,y))*(.008*side+.005*sin(3*a+.3)-.007*back*back);
    const dart=falloff(y-.29,.088)*sin(4*a+.82);
    const height=y+drop+fold*(.68*side+.29*sin(3*a))+.009*dart
      -.014*falloff(y-.422,.055)*back**3;
    const tone=shade*(1-.35*gather-.35*falloff(y-.508,.036)*cos(a)**4)
      *(.95+.14*tuck+.052*pull);
    return [(w+radius)*round(side),height,z+(d+radius)*round(cos(a)),tone];
  }
  const n=40, margins=[-1,-.926,-.6,0,.6,.926,1], bands=[4,8];
  const band=(row,lift)=>samples(n,i=>cut(row,tau*i/n,lift));
  const tapePoint=(row,i,t,lift)=>{
    const lo=cut(profile[row],tau*i/n,lift), hi=cut(profile[row+1],tau*i/n,lift);
    return lo.map((a,k)=>lerp(a,hi[k],.5-.5*t));
  };
  // Match the tape cross sections underneath it, so a concave fold
  // cannot pull a reflector through a flat chord of the shirt.
  const shell=profile.flatMap((row,j)=>bands.includes(j)?
    margins.slice(1).reverse().map(t=>samples(n,i=>tapePoint(j,i,t,0))):[band(row,0)]);
  p.panel(lime,shell.map(row=>row.map(([x,y,z,t])=>{
    const wear=.1+.76*falloff(y-.089,.091)+.61*falloff(Math.abs(x)-.16,.041);
    return [x,y,z,t,min(1,wear)];
  })),true,true);
  p.panel(edge,profile.slice(0,2).map(row=>band(row,.0016)),true);

  // A shallow vented yoke laps over the back. The shoulder bands cross it.
  const yoke=(y,u,lift)=>cut(at(y),PI+u*1.1,lift);
  p.panel(0x91a91d,[[.404,.0008,.36],[.409,.0038,1.14],[.42,.002,1],
    [.462,.0017,1],[.493,.0015,1],[.512,.001,.87],[.522,.001,.78]].map(([y,lift,t])=>
    samples(17,i=>{
      const point=yoke(y,i/8-1,lift);
      point[3]*=t;
      return point;
    })));
  sew(p,0x4b5517,samples(13,i=>yoke(.415,i/6-1,.004)));

  function reflector(rows) {
    let along=.01, last;
    p.panel(silver,rows.map(row=>{
      const point=v().fromArray(row[3]);
      if(last)along+=point.distanceTo(last);
      last=point;
      return row.map(([x,y,z,t],i)=>{
        const across=margins[i];
        const bevel=Math.abs(across)===1?.2:Math.abs(across)>.9?.68:1;
        return [x,y,z,t*bevel,along,across];
      });
    }));
  }
  for(const row of bands)reflector(samples(n+1,i=>margins.map(t=>
    tapePoint(row,i,t,Math.abs(t)===1?.0008:.0026))));
  const chest=profile.slice(12);
  const opening=[.009,.085,.21,.283,.41,.523,.667,1.2];
  p.panel(navy,chest.map((r,j)=>samples(9,i=>cut(r,(i/4-1)*opening[j],.0025))));
  for (const s of sides) {
    const strap=[];
    const gusset=[.036,.32,.46,.53,.55,.5,.36,.18];
    p.panel(0x25374a,gusset.map((w,j)=>samples(9,i=>
      cut(profile[11+j],PI*.5*s+w*(i/4-1),.002))));
    for (const front of [1,-1]) {
      const across=(r,a,lift)=>cut(r,front>0?a:PI-a,lift);
      const tapeRows=profile.slice(9,19).map(r=>margins.map(t=>{
        const top=ease(.433,.515,r[0]);
        const shoulder=s*Math.asin(min(1,(.105+s*t*.021)/r[1])**(1/.88));
        const a=lerp((.693+.019*sin(29*r[0]+s))*s+t*.185,shoulder,top);
        return across(r,a,(Math.abs(t)===1?.0035:.0054)+.001*top);
      }));
      const binding=gusset.map((w,j)=>[-1,-.56,.56,1].map(t=>{
        const rim=Math.abs(t)===1;
        const point=across(profile[11+j],s*(PI*.5-w)+t*.055,rim?.0025:.0057);
        point[3]*=rim?.41:1.2;
        return point;
      }));
      if(front<0) {
        strap.push(margins.map(t=>[.108*s+t*.022,.525-t*s*.004,0,1]));
        tapeRows.reverse();
        binding.reverse();
      }
      strap.push(...tapeRows);
      p.panel(edge,binding);
    }
    reflector(strap);
    p.panel(edge,chest.map((r,j)=>sides.map(t=>cut(r,opening[j]*s+t*.035,.005))));
    const collar=[[.18,.205],[.05,.345],[.047,.46],[.077,.58],[.18,1.03]];
    const lapel=(j,u,lift=0)=>cut(profile[15+j],s*lerp(...collar[j],u),.005+.005*sin(PI*u)+lift);
    p.panel(0x355778,collar.map((_,j)=>samples(5,i=>lapel(j,s>0?i/4:1-i/4))));
    for(const u of [.12,.88])sew(p,0x64809b,collar.map((_,j)=>lapel(j,u,.0014)),1);
    p.panel(0x536221,profile.slice(1,12).map(r=>sides.map(t=>cut(r,s*1.84+t*.019,.003))));
  }
  p.shell(navy,[[.507,.085,.079],[.517,.088,.081],[.537,.077,.073,.004],
    [.541,.073,.068,.006]],16);
  const zip=profile.slice(0,13).map(r=>cut(r,0,.0045));
  p.panel(edge,zip.map(([,y,z])=>[[-.012,y,z],[0,y,z+.002],[.012,y,z]]));
  p.panel(0x443022,zip.map(([,y,z])=>sides.map(s=>[s*.004,y,z+.003])));
  for(let i=0;i<34;i++){
    const [,y,z]=cut(at(.065+i*.0059),0,.009);
    p.strip(0x796445,[-.0013,.0013].flatMap(dy=>sides.map(s=>[s*.0027,y+dy,z])));
  }
  p.box(alloy,0,.273,.14,.012,.033,.009,0,rot(.22));
  // Move every part of the radio and badge by its mount's displacement;
  // only the coiled lead is flexible.
  const radio=p.pieces.length;
  p.box(rubber,-.104,.38,.133,.063,.091,.025,.006,rot(.04,-.33,-.05));
  for (let i=0;i<4;i++) p.box(0x495263,-.104,.374+i*.008,.146,.046,.003,.004,0,rot(0,-.33));
  p.box(amber,-.102,.412,.146,.02,.006,.004);
  for(const g of p.pieces.slice(radio))g.userData.mount=[-.104,.38,.133];
  p.wire(rubber,.004,[[-.116,.419,.132],[-.125,.49,.079],[-.108,.516,.015],[-.098,.498,-.061]]);
  const badge=p.pieces.length;
  p.box(0xe0e7db,.076,.306,.132,.081,.052,.008,0,rot(.16,.29));
  p.box(navy,.076,.317,.138,.071,.012,.003,0,rot(.16,.29));
  p.box(0x7b8a8d,.069,.297,.141,.046,.006,.003,0,rot(.16,.29));
  for(const g of p.pieces.slice(badge))g.userData.mount=[.076,.306,.132];

  // Curve the crew patch and its three silver marks around the back.
  function patch(u,t,lift=0) {
    const a=PI+Math.sign(u)*Math.abs(.46*u)**(1/.88);
    return cut(at(.352+.037*t+.003*u),a,.0048+lift);
  }
  const border=[-1,-.944,-.72,-.35,0,.35,.72,.944,1];
  p.panel(0x1a344c,border.map(t=>border.map(u=>{
    const rim=Math.abs(t)===1||Math.abs(u)===1;
    const [x,y,z,tone]=patch(u*(1-.04*t**8),t,rim?-.003:0);
    return [x,y,z,tone*(rim?.38:1)];
  })));
  for(const s of sides) {
    sew(p,0x788d99,samples(9,i=>patch(i*.224-.896,s*.826,.0014)));
    sew(p,0x788d99,samples(5,i=>patch(s*.91,i*.412-.824,.0016)));
  }
  for(let i=-1;i<=1;i++)p.panel([0xabb8b5,5],[-1,0,1].map(t=>
    [-1,0,1].map(u=>patch(.43*i-.102*t+.105*u,.605*t,.0025))));
  return shapeVest(p.pieces);
}

// The shirt, edge binding, tape and stitches all follow the same field.
// Keep the original positions as grain coordinates; the renderer applies
// these offsets afterwards, including in the shadow and reflection passes.
function shapeVest(pieces) {
  const g=mergeGeometries(pieces), rest=g.attributes.position;
  const targets=samples(6,()=>rest.clone());
  let i=0;
  for(const piece of pieces)for(let j=0;j<piece.attributes.position.count;j++,i++){
    const a=rest.getX(i),b=rest.getY(i),c=rest.getZ(i);
    const [x,y,z]=piece.userData.mount??[a,b,c];
    // Counter-rotate the hem to the belt. The compressed front gathers
    // between the reflective bands, the stretched back opens out.
    const hold=1-ease(.066,.372,y), pitch=vestLean*hold;
    const tuck=(falloff(y-.169-.043*x,.016)-.73*falloff(y-.151,.012))*
      ease(-.061,.092,z);
    targets[0].setXYZ(i,a+.049*x*tuck,b+(cos(pitch)-1)*y+sin(pitch)*z,
      c+(cos(pitch)-1)*z-sin(pitch)*y+.01*tuck);
    const yaw=vestTurn*hold, roll=vestRoll*hold;
    targets[1].setXYZ(i,a+(cos(yaw)-1)*x-sin(yaw)*z,b,c+(cos(yaw)-1)*z+sin(yaw)*x);
    targets[2].setXYZ(i,a+roll*y,b-roll*x,c);
    const chest=ease(.117,.302,y)*(1-ease(.403,.51,y));
    targets[3].setXYZ(i,a+.026*x*chest,b+.0043*chest,c+chest*z*(z<0?.012:.055));
    for(const [k,s] of sides.entries()){
      const take=ease(-.087,.155,s*x);
      const lift=take*ease(.052,.3,y)*(1-ease(.382,.505,y));
      const bias=y-.26-.17*s*x;
      const dart=take*(falloff(bias,.021)-.62*falloff(bias-.026,.018));
      targets[k+4].setXYZ(i,a+s*(.006*dart-.004*lift),
        b+.028*lift+.003*dart,c+.016*lift*ease(.042,.158,s*x)+.058*z*dart);
    }
  }
  const shape=new T.BufferGeometry().setIndex(g.index);
  const normals=position=>{
    shape.setAttribute('position',position);
    shape.computeVertexNormals();
    return shape.attributes.normal.clone();
  };
  const base=normals(rest);
  const offset=(target,source)=>{
    for(let k=0;k<source.array.length;k++)target.array[k]-=source.array[k];
    return target;
  };
  g.morphTargetsRelative=true;
  g.morphAttributes.normal=targets.map(t=>offset(normals(t),base));
  g.morphAttributes.position=targets.map(t=>offset(t,rest));
  g.boundingSphere=new T.Sphere(v(0,.28,0),.37);
  return g;
}

function belt(p) {
  p.shell(indigo,[[-.103,.141,.095,-.018],[-.059,.182,.122,-.013],
    [.01,.179,.125,-.007],[.058,.166,.112]],18,.83);
  p.shell(hide,[[.006,.18,.126,-.006],[.01,.184,.131,-.006],
    [.016,.182,.129,-.006],[.05,.179,.127,-.002],[.056,.181,.13,-.001],
    [.059,.176,.124]],24,.86);
  p.box(alloy,0,.034,.128,.085,.05,.016,.006);
  p.box(hide,0,.034,.139,.063,.032,.008);
  p.box(brass,-.028,.034,.144,.038,.007,.006);
  for (const s of sides) {
    const loop=[[.001,-.003,.55],[.007,.009,1.21],[.015,.008,.88],
      [.047,.008,.93],[.054,.009,1.17],[.061,-.004,.54]];
    const wrap=x=>Math.sign(x)*Math.abs(x)**.86;
    for (const t of [.52,1.09,2.29,2.83]) {
      p.panel(tan,loop.map(([y,lift,tint])=>[-1,-.68,.68,1].map(u=>{
        const a=s*t+.08*u, rim=Math.abs(u)===1;
        const h=lift-(rim?.005:0);
        return [(.182+h)*wrap(sin(a)),y,(.129+h)*wrap(cos(a))-.004,
          tint*(rim?.51:1),rim?.6:.13];
      })));
    }
    // A tapered patch pocket, darted around the seat with a turned lip.
    function pocket(u,t,lift=0) {
      const outside=-s*u;
      const x=s*.079-.058*u*(1-.12*(1-t)**3);
      const y=-.111+.107*t+.021*Math.abs(u)*(1-t)+.006*outside;
      const z=-.14+.011*outside+.008*u*u+.014*(1-t)**3-.005*sin(PI*t)*(1-u*u);
      return [x,y,z-lift];
    }
    const cloth=[[0,-.006,.42],[.06,0,1.12],[.32,0,.94],[.6,0,1.01],
      [.795,0,.6],[.85,.003,1.22],[.958,.003,1.13],[1,-.004,.47]];
    p.panel(indigo,cloth.map(([t,lift,tone])=>
      [-1,-.914,-.71,-.36,0,.36,.71,.914,1].map(u=>{
        const rim=Math.abs(u)===1;
        return [...pocket(u,t,lift-(rim?.005:0)),tone*(rim?.46:1+.17*u*u)];
      })));
    const thread=0x817158;
    for(const u of [-.88,.88])sew(p,thread,cloth.slice(1,-1).map(([t,lift])=>pocket(u,t,lift+.0016)));
    for(const t of [.066,.9])sew(p,thread,samples(9,i=>pocket(.22*i-.88,t,t>.8?.0044:.0016)));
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
  const upper=p.shell(tan,[[.042,.063,.132,.062],[.064,.065,.13,.062],[.082,.063,.121,.057],
    [.092,.061,.101,.041],[.106,.057,.074,.013],[.133,.054,.062,.001],[.145,.049,.057]],16,.65);
  const collar=[[.133,.052,.062,.47],[.137,.06,.069,1.17],[.141,.062,.071,1.04],
    [.143,.061,.07,.25],[.148,.064,.073,.48],[.16,.065,.074,.54],
    [.166,.061,.07,.71],[.168,.056,.064,.31]];
  const round=x=>Math.sign(x)*Math.abs(x)**.77;
  p.panel(hide,collar.map(([y,w,d,t])=>samples(16,i=>{
    const a=i*tau/16;
    return [w*round(sin(a)),y,d*round(cos(a)),t,.12];
  })),true,true);
  // Cut the quarter and toe cap on the same last as the upper.
  const skin=upper.attributes.position;
  const cover=(k,tint,wear)=>[skin.getX(k)*1.022,skin.getY(k),skin.getZ(k)*1.021,tint,wear];
  const quarter=samples(7,j=>samples(9,i=>cover(j*16+i+4,i%8 ? 1 : .76,.11)));
  const tuck=k=>[skin.getX(k)*.997,skin.getY(k),skin.getZ(k),.42,.1];
  p.panel(leather(0x75462e),quarter.map((row,j)=>[tuck(j*16+4),...row,tuck(j*16+12)]));
  p.panel(leather(0x70442d),samples(4,j=>[tuck(j*16+13),
    ...samples(7,i=>cover(j*16+(i+13)%16,j===3?.72:1,.32)),tuck(j*16+3)]));
  const tongue=[[.098,.123],[.108,.093],[.121,.085],[.133,.077],[.142,.069]];
  p.panel(hide,tongue.map(([y,z])=>[-1,-.75,-.36,0,.36,.75,1].map(u=>
    [.045*u,y,z-.025*u**4,.68+.44*Math.abs(u),.26])));
  for (const s of sides) {
    for (let j=1;j<6;j++) {
      const edge=s>0?0:8;
      const [x,y,z]=quarter[j-1][edge],[u,h,d]=quarter[j][edge];
      const length=hypot(h-y,d-z), n=Math.round(length/.011);
      for(let i=0;i<n;i++)p.strip(0xc99a62,[.1,.78].flatMap(t=>sides.map(k=>{
        const v=(i+t)/n, offset=s*k*.00075/length;
        return [lerp(x,u,v)+s*.001,lerp(y,h,v)+offset*(d-z),lerp(z,d,v)-.005-offset*(h-y)];
      })));
    }
    for(let i=0;i<17;i++){
      const z=-.044+.012*i;
      const x=s*(.065-.32*Math.max(0,z-.128));
      p.strip(0xc89856,[.044,.046].flatMap(y=>sides.map(t=>[x,y,z-s*t*.003])));
    }
    for (let i=0;i<4;i++) {
      const [y,z]=tongue[i],[h,d]=tongue[i+1];
      if(i<3)p.bar(0x30241c,.003,[s*.033,y,z],[-s*.033,h,d],5);
      p.oval(brass,s*.033,y,z-.004,.0055,.0055,.005,null,6);
    }
  }
}

// Slant the cut at a fold, pinch one side and let out the opposite side.
// The raised outseam uses the same cut points, even through the gathers.
function clothCut(s,cut,underarm=false) {
  return cut.map(([y,w,d,z=0,fold=0,tone=1,shift=0])=>samples(16,i=>{
    const a=i*tau/16;
    const bias=.64*sin(a+s*.68)+.39*cos(2*a-.5)+.14*sin(4*a+s);
    const pinch=fold*(.31*cos(3*a+y*12)+.23*sin(5*a+s*.76));
    const underside=underarm?max(0,-s*sin(a))*ease(-.2,-.025,y):0;
    return [s*shift+(w+pinch)*sin(a),y+fold*bias,z+(d+pinch)*cos(a),
      tone*(.96+.069*sin(a*4+.58)+pinch*26-.35*underside)];
  }));
}

function outseam(p,c,s,rows) {
  const seam=rows.map(row=>{
    const [x,y,z,t]=row[s>0?5:11], nx=s*cos(PI/8), nz=-sin(PI/8);
    return [[-.006,0,.58],[-.004,.002,1.5],[-.001,.003,.71],[.002,.002,1.41],[.005,0,.6]]
      .map(([u,lift,tint])=>[x+nz*u+nx*lift,y,z-nx*u+nz*lift,t*tint]);
  });
  p.panel(c,seam);
  return seam;
}

function tailored(p,c,s,cut,start,end,underarm=false) {
  const rings=clothCut(s,cut,underarm);
  p.panel(c,rings,true,true);
  outseam(p,c,s,rings.slice(start,end));
  return rings;
}

function topstitch(p,ring) {
  ring.forEach(([x,y,z],i)=>{
    const [u,v,w]=ring[(i+1)%ring.length];
    p.strip(seam,[-.0008,.0008].flatMap(dy=>[.1,.73].map(t=>
      [lerp(x,u,t)*1.011,lerp(y,v,t)+dy,lerp(z,w,t)*1.011])));
  });
}

// The solver gives both bones the same X axis. Only the last rings of the
// panel move with the proximal bone, so weight and upload just those rings.
function hingedPanel(p,c,rows,weights,wrap=false) {
  const start=p.pieces.reduce((count,g)=>count+g.attributes.position.count,0);
  p.panel(c,rows,wrap,wrap);
  const {position:base,normal:direction}=p.pieces.at(-1).attributes;
  const stride=rows[0].length*3;
  const first=rows.length-weights.length;
  let previous;
  return (mesh,angle)=>{
    if(previous===angle)return;
    const {position,normal}=mesh.geometry.attributes;
    if(previous===undefined) {
      // Include the swept part of the joint even when the initial pose is bent.
      let radius=0;
      for(let i=first*stride/3;i<base.count;i++) {
        radius=max(radius,hypot(base.getX(i),base.getY(i),base.getZ(i)));
      }
      mesh.geometry.computeBoundingSphere();
      mesh.geometry.boundingSphere.union(new T.Sphere(v(),radius));
      position.setUsage(T.DynamicDrawUsage);
      normal.setUsage(T.DynamicDrawUsage);
    }
    previous=angle;
    for(let j=first;j<rows.length;j++) {
      const a=weights[j-first]*angle, u=cos(a), w=sin(a);
      for(let k=j*stride+1;k<(j+1)*stride;k+=3) {
        const i=start*3+k;
        const y=base.array[k], z=base.array[k+1];
        const ny=direction.array[k], nz=direction.array[k+1];
        position.array[i]=u*y-w*z;
        position.array[i+1]=u*z+w*y;
        normal.array[i]=u*ny-w*nz;
        normal.array[i+1]=u*nz+w*ny;
      }
    }
    for(const attr of [position,normal]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(start*3+first*stride,stride*weights.length);
      attr.needsUpdate=true;
    }
  };
}

// One bias-cut tube and one welt, both in shin space. The last column
// controls the depth of each pleat as the fabric packs behind the knee.
const trouserFits=new Map();
function trousers(p,s) {
  const cut=[[-.348,.044,.047,0,0,.37],
    [-.337,.05,.054,0,0,.45],[-.331,.062,.067,.001,-.001,.72],
    [-.327,.069,.072,.001,-.0015,1.1],[-.318,.07,.073,.001,-.0015,1.06],
    [-.307,.066,.069,0,-.001,.64],[-.292,.075,.078,.002,.008,1.12],
    [-.267,.066,.071,0,.005,.84],[-.198,.067,.079,-.01],
    [-.143,.075,.088,-.013,.009],[-.106,.071,.078,-.004,.011,.87],
    [-.089,.072,.077,-.003,.008,.82,-.034],[-.072,.076,.081,.002,-.006,1.06,.067],
    [-.055,.076,.078,0,-.008,1,.069],[-.041,.073,.074,0,-.006,.61,-.063],
    [-.021,.077,.076,0,.007,1.02,.097],[-.009,.078,.077,0,.005,1.09,.115],
    [.006,.075,.076,0,.001,.62,-.053],[.022,.078,.078,0,-.008,1.06,.089],
    [.036,.079,.081,.001,-.006,.97,.064],[.049,.073,.076,0,.002,.7,-.05],
    [.071,.081,.086,.003,-.009,1.06,.056],
    [.091,.078,.079,0,-.012,.81],[.115,.082,.086,.002,.007],
    [.206,.087,.096,0,.01],[.304,.095,.108,-.008,-.01],
    [.33,.092,.103,-.01,-.012,.74],[.352,.1,.112,-.01,.004],
    [.391,.1,.112,-.01],[.469,.077,.085]];
  const rings=clothCut(s,cut.map(r=>r.slice(0,6)));
  const dye=new T.Color(denim);
  p.panel(0xffffff,rings.map((ring,j)=>{
    const color=new T.Color(indigo).lerp(dye,ease(-.072,.071,cut[j][0]));
    return ring.map(([x,y,z,t])=>[x,y,z,[t*color.r,t*color.g,t*color.b]]);
  }),true,true);
  const welt=outseam(p,indigo,s,rings.slice(1,-1));
  for(const {attributes:{position,uv}} of p.pieces){
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      uv.setXY(i,(.5+x+.638*z)/finishes.length,y-.34*z-1);
    }
  }
  topstitch(p,rings[4]);
  // Share a short strip of bend shapes between the live and recorded
  // crew. Recomputing all the fold normals at frame rate costs more.
  if(!trouserFits.has(s)){
    const cloth=mergeGeometries(p.pieces);
    const {position,normal}=cloth.attributes;
    const steps=18;
    trouserFits.set(s,samples(steps+1,k=>{
      const angle=-k*PI/steps, fold=ease(.08,1.45,-angle), miter=min(3,Math.tan(-angle*.5));
      let i=0;
      for(const rows of [rings,welt])for(const [j,row] of rows.entries()){
        const amount=fold*(cut[rows===welt?j+1:j][6]??0);
        for(const [x,y,z] of row){
          // Spread the turn on the compressed side. Shift its pivot
          // towards the intersection of the inside tangents.
          const span=.092+.95*max(0,-z);
          const a=ease(-span,span,y)*angle, u=cos(a), w=sin(a);
          const back=Math.abs(y)<.24?-.047*ease(.009,.079,-z):0;
          const inset=back*miter, h=y*(1+inset/.24);
          const pleat=amount*(1-ease(-.007,.036,z));
          const d=z*(1+pleat*.25)-back;
          position.setXYZ(i++,x*(1+pleat),u*h-w*d+inset,w*h+u*d+back);
        }
      }
      cloth.computeVertexNormals();
      return {position:position.array.slice(),normal:normal.array.slice()};
    }));
  }
  const fits=trouserFits.get(s), last=fits.length-1;
  // Seat the rolled hem inside the collar. Follow ankle tilt but not the
  // boot's axial twist, and fade that correction out below the calf.
  const axis=v(),prior=v(),q=new T.Quaternion(),matrix=new T.Matrix4();
  const bind=fits[0].position;
  const weights=Float32Array.from({length:bind.length/3},(_,i)=>clamp((-bind[i*3+1]-.2)/.132,0,1));
  let previous,stretch;
  return (mesh,angle,shoe)=>{
    axis.copy(up).applyQuaternion(shoe.quaternion).applyQuaternion(q.copy(mesh.quaternion).invert());
    const same=angle===previous;
    if(same&&stretch===mesh.scale.y&&axis.equals(prior))return;
    prior.copy(axis);
    stretch=mesh.scale.y;
    const m=matrix.makeRotationFromQuaternion(q.setFromUnitVectors(up,axis)).elements;
    if(previous===undefined)mesh.geometry.boundingSphere=new T.Sphere(v(),.5);
    previous=angle;
    const t=clamp(-last*angle/PI,0,last), k=min(last-1,Math.floor(t));
    // Append to the ranges already marked dirty by the hinged pad.
    for(const key of ['position','normal']){
      const attr=mesh.geometry.attributes[key];
      const a=fits[k][key], b=fits[k+1][key];
      const offset=key==='position'?shin:0, scale=offset?1/stretch:stretch;
      const out=attr.array;
      for(let i=0,j=0;i<a.length;i+=3,j++) {
        const w=weights[j], x=a[i], y=a[i+1], z=a[i+2];
        if(w) {
          const h=y+offset;
          out[i]=x+w*(m[0]*x+m[4]*h+m[8]*z-x);
          out[i+1]=y+w*((m[1]*x+m[5]*h+m[9]*z)*scale-h);
          out[i+2]=z+w*(m[2]*x+m[6]*h+m[10]*z-z);
        } else {
          out[i]=x+(b[i]-x)*(t-k);
          out[i+1]=y+(b[i+1]-y)*(t-k);
          out[i+2]=z+(b[i+2]-z)*(t-k);
        }
      }
      if(same) {
        attr.clearUpdateRanges();
        attr.needsUpdate=true;
      } else attr.addUpdateRange(0,a.length);
    }
  };
}

function leg(parent,s) {
  const upper = part(parent,'Thigh',p=>{
    const pocket=[[-.273,-.004,.57],[-.263,.011,.94],[-.18,.009,1],
      [-.176,.01,.56],[-.171,.017,1.27],[-.139,.016,1.15],[-.133,-.004,.9]];
    p.panel(indigo,pocket.map(([y,depth,t])=>samples(7,i=>{
      const u=s*(i/3-1), a=.62*u+.1;
      const width=.087+.064*(y+.217)+depth*(1-u**6);
      return [s*width*cos(a),y+.005*u,-.005-(width+.009)*sin(a),t];
    })));
    p.bar(alloy,.005,[s*.102,-.162,-.016],[s*.109,-.162,-.016]);
  });
  let fit,fold,padCenter;
  const lower = part(parent,'Shin',p=>{
    fold=trousers(p,s);
    const pad=[[-.09,.067,.071,.57],[-.083,.077,.084,.83],[-.072,.081,.088,1.14],
      [-.063,.08,.086,.59],[-.056,.082,.093,1.05],[-.025,.084,.097,1.21],
      [.022,.084,.096,1.14],[.049,.081,.089,.92],[.056,.078,.084,.61],
      [.067,.075,.084,1.13],[.079,.061,.063,.83]];
    const start=p.pieces.reduce((n,g)=>n+g.attributes.position.count,0);
    fit=hingedPanel(p,0x2b415a,pad.map(([y,w,d,tint])=>samples(11,i=>{
      const u=i/5-1, edge=1-.14*u**8;
      return [w*edge*sin(1.25*u),y*(1-.27*u*u),d*edge*cos(1.25*u),tint];
    })),[.02,.055,.08,.14,.31,.65,.84,.9,.97,1]);
    padCenter=start+Math.floor(p.pieces.at(-1).attributes.position.count/2);
  });
  const shoe=part(parent,'Boot',boot);
  return { s,upper,lower,padCenter,bend:angle=>{fit(lower,angle);fold(lower,angle,shoe);},
    boot:shoe,plant:v(),from:v(),pitch:0,lift:0 };
}

const umber = [0x40271e,7];
const skinJo = [0xd99169,6], skinMax = [0xebb184,6];

// Head control net in millimetres: height, half-width, facial plane,
// bridge projection. Pack loops around the eyelids, nose and lip line.
const skull = [
  [-112,.3,66],[-110,16,80],[-106,28,89],[-100,38,94],[-96,42,95],[-93,45,95],
  [-86,51,93],[-81,54.4,92],[-76,57.2,93],[-73,58.7,94],[-70,60,94.5],
  [-69,60.44,94.6],[-68,60.88,94.7],[-66,61.75,94.9],[-63,63.07,95],[-59,64.8,95.4],
  [-54,67,95.6],[-51,68.3,96,3],[-49.5,69,96,6],[-48,69.7,96,10],
  [-46.5,70.3,96,15],[-44,71.5,96,19],[-41,72.7,96,21.2],[-38,74,96,21],
  [-34,75.5,96,19],[-27,77,96,16],[-20,78,95,12],[-14,79,94,10],[-10,79,94,8],
  [-6,79,94,6],[-2,79,94.5,4],[2,80,95,3],[7,81,97,2],
  [14,82,99,1],[22,83,98],[39,84,98],
];
const falloff = (x,w) => Math.exp(-(x*x)/(w*w));
const jawWidth = (y,w,jo) => jo?w:w+7.5*ease(-112,-94,y)*(1-ease(-89,-34,y));
const jawDepth = y => -4+69*max(0,(-y-48)/64)**3.2;

// The nose, mouth and cheeks are displacements of one continuous skin,
// not separate objects. Use the same surface to seat the lids and brows.
function relief(x,[y,w,front,bridge=0],jo) {
  const a=Math.abs(x);
  const side=jawDepth(y);
  const curve=sqrt(max(0,1-(x/jawWidth(y,w,jo))**2));
  const cheek=falloff(a-43,23)*falloff(y+27+.22*(a-43),17);
  const socket=falloff(a-33,22)*falloff(y+5,11);
  const globe=falloff(a-33,13)*falloff(y+5.6,7);
  const brow=falloff(a-36,24)*falloff(y-10,10);
  const tip=falloff(y+40,10);
  const wing=falloff(a-13,5.5)*falloff(y+44.5,5);
  const nostril=falloff(a-9.3,4.1)*falloff(y+47.9-.27*(a-10),1.52);
  const nose=(jo?.9:1)*bridge*falloff(x,(jo?8.4:9.4)+3.7*tip)+11*wing-3.7*nostril+
    1.2*falloff(x,6)*falloff(y+40,4.6)-2.7*falloff(a-18,3.4)*falloff(y+44,5.6);
  const width=jo?25:27, lip=1-ease(10,width,a);
  const upper=lip*falloff(y+65.8,jo?3.1:2.65);
  const lower=lip*falloff(y+72.6,jo?3.5:3);
  const line=(1-ease(width-6,width+1,a))*falloff(y+69,.92);
  const corner=falloff(a-width+1,3)*falloff(y+69,2.8);
  const bow=(jo?1.68:1.1)*falloff(a-5,3.5)*falloff(y+65,4);
  const smile=falloff(y+69,9)*(1-ease(23,33,a))*(.0023*a*a+.038*x)+bow;
  const muzzle=4.2*falloff(x,24)*falloff(y+67,14)+1.5*falloff(a-4,2.8)*falloff(y+58,6);
  const chin=(jo?1:3.6)*falloff(y+95,12)*falloff(x,24);
  const fold=falloff(a-17+.43*(y+45),3.9)*falloff(y+57,13);
  const lowerLid=falloff(a-35,16)*falloff(y+14-.012*(a-35)**2,2.6);
  const hollow=falloff(a-49,15)*falloff(y+50,16);
  const z=side+curve*(front-side+(jo?12:10)*cheek-(jo?2:3.5)*hollow+(.26*(a-33)-4.9)*socket+
    2.6*globe-.91*lowerLid+6*brow+chin+muzzle+3.4*upper+3.8*lower-.8*line-
    1.6*corner+nose-1.65*fold);
  const shade=(1-.42*socket-.28*(1-curve)-.28*lowerLid-.17*fold-.12*hollow)*
    (1-.75*line-.23*corner-.21*upper)*(1-.91*nostril-.14*falloff(y+50,3)*falloff(x,15))*
    (1-.27*ease(-31,16,y)-.16*falloff(y+79,4)*falloff(x,15)-.31*ease(96,112,-y));
  const flush=.29*cheek+.23*tip*falloff(x,15)+(jo?1:.76)*(.52*upper+.41*lower)+.1*socket;
  const stubble=jo?0:.39*ease(52,80,-y+a*.19)*(1-.94*lip*falloff(y+69,9))+
    .2*falloff(a-11,10)*falloff(y+59,5);
  return [x*.001,(y+smile)*.001,z*.001,
    [shade*(1-stubble),shade*(1-flush-.64*stubble),shade*(1-.65*flush-.47*stubble)],
    .1+1.35*stubble,jo?cheek:.32*cheek];
}

function eyeDepth(x,y) {
  const i=skull.findIndex(r=>r[0]>=y), a=skull[i-1], b=skull[i];
  return lerp(relief(x,a,true)[2],relief(x,b,true)[2],(y-a[0])/(b[0]-a[0]));
}

// Fill long spans below the glasses with a Hermite section. Keep the control
// rings at the orbit intact so the lids, eyes and temples retain their seats.
const faceRows=skull.flatMap((a,i)=>{
  const b=skull[i+1];
  if(!b||a[0]<-109||a[0]>=-14||b[0]-a[0]<4)return [a];
  const before=skull[i-1], after=skull[i+2];
  const mid=[.5*(a[0]+b[0])];
  for(const k of [1,2,3]) {
    const u=((b[k]??0)-(before[k]??0))/(b[0]-before[0]);
    const v=((after[k]??0)-(a[k]??0))/(after[0]-a[0]);
    mid.push(.5*((a[k]??0)+(b[k]??0))+.125*(b[0]-a[0])*(u-v));
  }
  return [a,mid];
});

function planes(x,row,jo) {
  const point=relief(x,row,jo), [y]=row;
  if(y>=-14)return point;
  const a=Math.abs(x), side=Math.sign(x), zone=ease(14,25,-y);
  const pad=(u,h,w,d)=>falloff(a-u,w)*falloff(y-h,d)*zone;
  const angle=pad(56,-67,19,19);
  const cheek=pad(48,-25+.33*(a-48),20,10);
  const hollow=pad(45,-48+.49*(a-45),15,11);
  const crease=pad(18-.51*(y+47),-56,3.5,13);
  const fold=pad(23-.47*(y+47),-55,6,15);
  const dimple=pad((jo?27:30)+side,-70,4.3,5.7);
  const lower=pad(9,-80,13,4.2);
  const cleft=pad(0,-94,4,6.4);
  const chin=pad(14,-95,11,10);
  const ala=pad(14,-43,5,4), nose=pad(0,-40,5,5);
  const contour=(jo?1.6:3)*angle-.86*hollow+.84*cheek;
  const model=1.6*cheek-(jo?1.08:1.48)*hollow-.66*crease+1.11*fold-
    (1.4-.46*side)*dimple-.88*lower+(jo?.45:1.16)*chin-(jo?.5:1.42)*cleft+.98*ala+.88*nose;
  const front=ease(.012,.05,point[2]);
  point[0]+=.001*(side*contour+.46*nose-.4*chin+.38*cheek);
  point[2]+=.001*(model*front-3.6*angle*(1-front));
  const shade=1-.13*crease-.067*hollow-.12*dimple-.08*lower-.12*cleft-
    .25*ease(63,79,a)*zone-.12*ease(73,93,-y)*ease(24,48,a);
  const warm=.038*cheek+.095*ala+.037*fold+.065*nose;
  const rgb=point[3];
  rgb[0]*=shade*(1+.046*cheek-.03*angle);
  rgb[1]*=shade*(1-warm);
  rgb[2]*=shade*(1-.82*warm);
  return point;
}

// Only the forward helix, hollow and lobe escape the ear cup. Run the
// tapered outer ring back under the cheek; the upper rim tucks under hair.
function ear(p,jo,s) {
  const rings=[[.05,1,.32],[.36,2,.42],[.53,4,.71],[.67,3,.36],
    [.76,5,.76],[.9,5,.92],[.99,2,.72],[1.11,-4,.64]];
  p.panel(jo?skinJo:skinMax,rings.map(([r,out,shade])=>samples(16,i=>{
    const a=s*i*tau/16, u=r*cos(a), v=r*sin(a);
    const y=-33+18*v, z=8+11*u+2.1*v;
    const base=76+.4*(y+28)+(jo?0:2)*ease(29,55,-y);
    const tragus=falloff(u-.6,.24)*falloff(v+.14,.26);
    const lobe=falloff(u-.12,.56)*falloff(v+.78,.37);
    const x=base+out+2.6*tragus+1.4*lobe;
    const tint=shade*(.75+.22*u+.26*lobe);
    return [s*x*.001,y*.001,z*.001,[tint,tint*.81,tint*.77],.1];
  })),true,true);
}

function face(p,jo) {
  const half=[.037,.073,.105,.135,.16,.19,.224,.265,.31,.35,.39,.43,.49,.56,.64,.71,
    .77,.83,.89,.94,.97,.989,1];
  const front=[...half.map(t=>-t).reverse(),0,...half];
  p.panel(jo?skinJo:skinMax,faceRows.map(row=>{
    const [y,w]=row;
    const width=jawWidth(y,w,jo);
    const face=front.map(t=>planes(t*width,row,jo));
    const back=samples(5,i=>{
      const a=(i+1)*PI/6;
      return [.001*width*cos(a),.001*y,.001*(jawDepth(y)-width*1.08*sin(a)),.76,.1];
    });
    return face.concat(back);
  }),true);
  for(const s of sides) {
    ear(p,jo,s);
    const arch=[[12,12,1.7],[17,13,4.7],[27,15,5],[37,16,4.4],[45,16,3.7],[54,13,2.3],[60,10,.5]];
    if(s<0)arch.reverse();
    p.panel(umber,[-.5,.5].map(edge=>arch.map(([x,h,w])=>{
      const y=h+edge*w*(jo?.9:1.31)+(jo?1.7*falloff(x-45,13):-.7)+s*.8*falloff(x-32,21);
      return [s*x*.001,y*.001,eyeDepth(x,y)+.0016,edge>0?1.22:.6,x*.001];
    })));
    const fold=[[-.2,1.5,.32],[1.6,2.1,.57],[3.4,.7,.31],[5.8,-.7,.64]];
    p.panel(jo?skinJo:skinMax,fold.map(([dy,h,tint])=>samples(13,i=>{
      const {x,span,arc}=lidArc(s*(i/6-1),1);
      const y=-5.6+arc+dy*span;
      return [s*x*.001,y*.001,eyeDepth(x,y)+.0003+span*h*.001,tint,.1];
    })));
  }
  // Taper the hair into the temples and sweep it back to the nape.
  p.panel(jo?umber:[0x493126,7],[0,.12,.36,.69,1].map(t=>samples(23,i=>{
    const a=1.2+(tau-2.4)*i/22;
    const y=lerp(-.064+.021*sin(a)**2+.048*max(0,cos(a))+.002*sin(a*13),.041,t);
    const r=.071+.017*ease(-.065,.002,y)+.0016*sin(11*a+t);
    const taper=ease(0,.19,t);
    return [(r+.006*taper)*sin(a),y,-.012+cos(a)*(r+.013*taper),
      (.68+.25*taper)*(1+.18*cos(12*a-2*t)),a*.084-.024*t*sin(a)];
  })));
}

// Shared cut for the upper crease and moving lids, from tear duct to temple.
function lidArc(u,t) {
  const span=1-.987*u*u;
  const arc=.95*u+span**.86*lerp(-3.05-1.2*u,4.09-1.53*u,t);
  return {x:33+13.7*u,span,arc};
}

function eyePanel(p) {
  for(const s of sides) {
    const lid=(t,edge=0)=>samples(13,i=>{
      const u=s*(i/6-1), {x,span,arc}=lidArc(u,t);
      const taper=edge*(.22+.78*span), y=arc+taper;
      const z=eyeDepth(x,y-5.6)+.00068+span*(.0021+.005*t*(1-t));
      const tone=(.1+.48*span)*(1-.72*t*t);
      const corner=.58*falloff(u+.86,.23);
      const toLid=.95*u-1.47*span-arc;
      return [s*x*.001,y*.001,z,[tone,tone*(.91+.09*span-corner),tone*(.94-corner)],.001*toLid];
    });
    p.panel([0xf6e7d6,8],[0,.35,.68,1].map(t=>lid(t)));
    p.panel(umber,[lid(1),lid(1,1.15)]);
    p.panel([0xca8262,6],[lid(0,-.9),lid(0)]);
  }
}

function safetyGlass() {
  const glass=new T.MeshStandardMaterial({vertexColors:true,transparent:true,
    opacity:.083,roughness:.085,depthWrite:false});
  const film=glass.userData.film=glassFilm();
  glass.onBeforeCompile=shader=>{
    shader.uniforms.beads={value:film};
    const optics='varying vec4 lensPoint; varying vec3 lensRay;\n';
    shader.vertexShader=optics+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      lensPoint=vec4(position,uv.y);
      vec3 ray=reflect(normalize(mvPosition.xyz),normalize(transformedNormal));
      lensRay=inverse(mat3(modelViewMatrix))*ray;
    `);
    shader.fragmentShader=optics+`uniform vec4 beads[${beadCount}];\n`+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      // A partial wipe near the lower outside corner, filtered before it shimmers.
      float x=abs(lensPoint.x)-.052;
      float wipe=lensPoint.y+.015+.002*sign(lensPoint.x)+x*(.32+13.*x);
      float streak=sin(2200.*wipe+.8*sin(310.*x))*(1.-smoothstep(.0004,.0015,fwidth(wipe)));
      float film=(1.-smoothstep(.002,.009,abs(wipe)))*(1.-smoothstep(.007,.024,abs(x)))*(.6+.28*streak);
      roughnessFactor+=.19*film;
    `).replace('#include <opaque_fragment>',`
      // Test the reflection against the underside of the hard hat in skull space.
      vec2 hit=lensPoint.xz+lensRay.xz*((.024-lensPoint.y)/max(.001,lensRay.y));
      float brim=1.-smoothstep(.94,1.04,length((hit-vec2(0.,.009))/vec2(.123,.146)));
      float edge=1.-smoothstep(.015,.083,min(lensPoint.w,1.-lensPoint.w));
      float grazing=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),4.);
      diffuseColor.a+=.36*grazing+.21*edge+.09*film;
      // Keep the hall reflections independent of the clear lens tint.
      vec3 gleam=1.55*totalSpecular;
      gleam/=1.+gleam*mix(13.,5.,edge);
      for(int i=0;i<${beadCount};i++) {
        vec4 bead=beads[i];
        if(bead.w<=0.)break;
        vec2 d=(lensPoint.xy-bead.xy)*vec2(1.,.82)/bead.z;
        float alpha=bead.w*(1.-smoothstep(.54,1.31,dot(d,d)));
        diffuseColor.a+=.3*alpha;
        gleam+=vec3(.64,.82,1.)*alpha*(.098+smoothstep(.31,.79,d.y-.33*d.x));
      }
      outgoingLight=totalDiffuse*(.45+.3*film+.34*edge)+
        mix(gleam,totalDiffuse*vec3(.017,.039,.072),brim)/diffuseColor.a;
      #include <opaque_fragment>
    `);
  };
  return glass;
}

function helmet(p) {
  const blue = enamel(0x176ed0), rim = enamel(0x0b3767), rib = enamel(0x2987e0);
  const shell=[[.034,.117,.128,-.006],[.041,.117,.128,-.006],[.048,.115,.127,-.006],
    [.061,.113,.125,-.007],[.078,.111,.122,-.008],[.094,.107,.118,-.01],
    [.11,.099,.11,-.011],[.123,.089,.1,-.012],[.133,.077,.089,-.014],
    [.141,.062,.074,-.015],[.147,.045,.055,-.015],[.15,.031,.04,-.016],
    [.151,.013,.018,-.016]];
  const segments=40;
  const {uv,color,position}=p.shell(blue,shell,segments).attributes;
  for(let i=0;i<uv.count;i++){
    const shade=.62+.46*ease(.04,.127,position.getY(i));
    color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*shade);
    uv.setY(i,1);
  }
  // A downturned peak, with the same rolled edge on the underside.
  function peak(x,y,z) {
    const lip=ease(.064,.162,z);
    return [x,y-.008*lip,z+.017*lip];
  }
  const brim=(c,rows)=>p.panel(c,rows.map(([y,w,d,z])=>samples(segments,i=>
    peak(w*sin(i*tau/segments),y,z+d*cos(i*tau/segments)))),true,true);
  brim(rim,[[.024,.123,.146,.009],[.025,.125,.148,.01],
    [.028,.126,.149,.012],[.031,.126,.15,.012]]);
  brim(blue,[[.03,.126,.15,.012],[.035,.126,.15,.012],[.036,.125,.149,.012],
    [.04,.12,.13,-.001],[.044,.116,.128,-.006]]);
  const random=seeded(215);
  for(let i=0;i<35;i++){
    const a=Math.floor(random()*segments)*tau/segments, b=a+tau/segments;
    const start=random()*.52, end=start+.09+random()*.36, y=.0315+random()*.003;
    p.strip(i%3?0x5691b8:0x2e5b9f,[0,.001].flatMap(dy=>[start,end].map(t=>
      peak(.1263*lerp(sin(a),sin(b),t),y+dy,.012+.1503*lerp(cos(a),cos(b),t)))));
  }
  for (const s of sides) {
    // Low moulded ribs hug the changing section instead of crossing it.
    const run=shell.slice(3,11);
    const arc=run.map(row=>[row,1]).concat([[shell[11],0]],run.reverse().map(row=>[row,-1]));
    p.panel(rib,arc.map(([[y,w,d,z],sign],j)=>[-1,-.8,-.58,.58,.8,1].map(u=>{
      const high=ease(.075,.15,y), x=s*(.035-.011*high)+.009*u;
      const flare=.0082*(1-ease(.57,1,Math.abs(u)));
      const h=flare*ease(0,2,min(j,arc.length-1-j))-.00165;
      return [x,y+h*high,z+sign*(d*sqrt(max(0,1-(x/w)**2))+h*(1-high)),.7+.32*(1-u*u)];
    })));
    // Paired silver tabs wrap behind the ear defenders.
    p.panel(tape,shell.slice(2,4).map(([y,w,d,z],j)=>samples(6,i=>{
      const a=PI+s*(.81+.064*j)+(i-2.5)*.078;
      return [(w+.001)*sin(a),y,z+(d+.001)*cos(a)];
    })));
    for (let j=0;j<3;j++) {
      const z=.002+j*.013, x=.11-.0018*j-.00077*j*j;
      const tilt=rot(-.39,-s*(.075+j*.11),s*.18);
      p.box(rim,s*x,.079,z,.004,.019,.006,0,tilt);
      p.box(rubber,s*(x+.002),.079,z,.001,.016,.0035,0,tilt);
    }
    // Pivoting ear defenders, suspension clip and temple of safety glasses.
    p.box(rim,s*.117,.051,-.019,.027,.035,.051,.005);
    p.bar(rubber,.008,[s*.119,.07,-.019],[s*.128,.001,-.023]);
    p.bar(alloy,.008,[s*.128,.053,-.018],[s*.137,.053,-.018]);
    const axis=rot(0,0,-s*PI/2);
    p.shell(rubber,[[.072,.044,.034],[.079,.052,.04],[.092,.054,.042],
      [.102,.054,.042],[.109,.051,.04],[.111,.048,.038]],18,1,0,-.015,-.021,axis);
    p.shell(enamel(0x384957),[[.108,.046,.036],[.111,.05,.039],[.116,.05,.039],
      [.117,.048,.037],[.124,.047,.036],[.132,.041,.032],[.137,.033,.027]],18,1,0,-.014,-.021,axis);
    p.shell(rubber,[[.136,.03,.025],[.14,.029,.024],[.143,.026,.023],
      [.144,.023,.022]],16,1,0,-.013,-.021,axis);
    p.bar(steel(0x657985),.019,[s*.143,-.013,-.021],[s*.146,-.013,-.021],20);
    p.box(amber,s*.147,-.013,-.021,.003,.003,.025);
    p.wire(steel(0x76909d),.0012,lensEdge.map(([x,,y])=>lensAt(s,x,y)),11);
  }
  const temple=s=>[...lensEdge.slice(0,8).map(([x,y])=>lensAt(s,x,y)),
    [s*.076,.007,.081],[s*.084,.006,.061],[s*.091,.004,-.008]];
  p.wire(rubber,.0029,[...temple(-1).reverse(),[0,.006,.11],...temple(1)],27);
  p.box(rubber,0,.018,-.128,.098,.026,.013,.004);
  p.bar(0x425267,.018,[0,.016,-.128],[0,.016,-.142],12);
  p.box(tape,0,.016,-.143,.022,.004,.002);
  p.box(tape,0,.071,.116,.049,.023,.005,0,rot(-.16));
  p.box(rim,0,.072,.12,.032,.006,.002);
}

// Back of the collar, sloping yoke and rounded shoulder caps in vest space.
// Slide each lock along the cloth, not along a plane attached to the head.
function shoulderLimit(x,y,radius) {
  y-=radius*.82*ease(.404,.51,y)*ease(.03,.11,x);
  const neck=ease(.505,.555,y);
  const back=max(.046,min(.14,.137+.25*(.388-y),.118+.52*(.457-y),.078+.83*(.53-y)));
  const shoulder=.094+.53*max(0,.44-y)-8*max(0,y-.44)**2-6*(x-.187)**2;
  const depth=max(shoulder,back-(1.35+5.5*neck)*max(0,x-.7*radius)**2);
  return -depth-radius*(1.11+.12*neck);
}

function clearShoulders(point,from,radius) {
  const x=Math.abs(point.x);
  if(point.z<=shoulderLimit(x,point.y,radius))return;
  // Rotate the link out of the cloth rather than stretching its length.
  const span=hypot(point.y-from.y,point.z-from.z);
  let safe=-span, blocked=point.z-from.z;
  for(let i=0;i<6;i++) {
    const dz=(safe+blocked)*.5, y=from.y-sqrt(max(0,span*span-dz*dz));
    if(from.z+dz<=shoulderLimit(x,y,radius))safe=dz;
    else blocked=dz;
  }
  point.y=from.y-sqrt(max(0,span*span-safe*safe));
  point.z=min(from.z+safe,shoulderLimit(x,point.y,radius));
}

function hair(frame,node,pivot) {
  const along=[0,.055,.115,.18,.25,.34,.44,.55,.66,.76,.85,.925,.977,1];
  const n=10;
  // Offset in the gathered bundle, cut length, fullness, bend frequency.
  const locks=[[0,-.11,.304,.024,8.3],[-.88,.08,.275,.017,9.7],
    [.93,-.19,.252,.017,11],[-.36,.87,.292,.018,7.6],
    [.53,.73,.273,.017,9.1],[-.26,-.86,.244,.016,11.8]];
  const rings=[], bends=[];
  const tail=part(frame,'Ponytail',p=>{
    locks.forEach(([u,w,length,width,rate],strand)=>{
      const phase=strand*2.4;
      for(const omega of [1.9*rate,rate]) bends.push({omega,dir:v(),speed:v()});
      const path=[];
      rings.push(path);
      p.panel(umber,along.map((t,j)=>{
        const bloom=ease(0,.31,t), ends=ease(.51,1,t);
        const fan=(.23+.77*bloom)*(1-.42*ends);
        const twist=.32*sin(5*t-.6);
        const x=.034*fan*(u*cos(twist)-w*sin(twist))-.03*ease(.03,.9,t)+
          bloom*(.008*sin(6*t+3.5)+.01*ends*sin(12*t+phase));
        const y=.026*fan*(w*cos(twist)+u*sin(twist))+.006*ends*cos(11*t+phase);
        const radius=width*(.37+.63*bloom)*(1-.96*ends);
        const span=j?length*(t-along[j-1]):0;
        path.push({center:v(),x,y,span,radius});
        return samples(n,i=>{
          const a=PI+tau*i/(n-1), turn=a+twist+.19*sin(9*t+phase);
          const fluting=cos(3*a+phase)+.54*sin(5*a-2*t);
          const r=radius*(1+.089*fluting);
          const shade=(.78+.28*fluting+.2*bloom+.21*ends)*(1+.17*sin(phase));
          const fiber=.0086*a+.011*phase+.0006*sin(8*t+phase);
          return [r*sin(turn),.86*r*cos(turn),-length*t,shade,fiber];
        });
      }));
    });
    // Static gathered roots and two rolled edges of the amber elastic.
    p.panel(umber,[[.048,.043,.022],[.032,.034,.022],[.021,.026,.019],
      [.015,.018,.017],[-.004,.016,.014]].map(([z,w,h])=>samples(21,i=>{
      const a=tau*i/20, fold=cos(8*a+z*15);
      return [w*sin(a)*(1+.06*fold)-.5*z,h*cos(a)-.1*z,z,.87+.26*fold,.031*a];
    })));
    p.panel(amber,[[.016,.016,.54],[.014,.019,1],[.01,.019,.86],[.008,.017,.44],
      [.006,.019,1.1],[.002,.019,.92],[0,.017,.52],[0,.013,.46]].map(([z,r,tint])=>
      samples(16,i=>[r*sin(tau*i/16),r*cos(tau*i/16),z,tint])),true);
  });
  tail.position.set(.056,-.01,-.113);
  const {position,normal}=tail.geometry.attributes;
  const count=locks.length*along.length*n;
  const offsets=position.array.slice(0,3*count), normals=normal.array.slice(0,3*count);
  for(const attr of [position,normal])attr.setUsage(T.DynamicDrawUsage);
  tail.geometry.boundingSphere=new T.Sphere(v(),.42);

  const last=v(), drift=v(), velocity=v(), wind=v(), target=v(), error=v(), slip=v();
  const back=v(), anchor=v(), inverse=new T.Quaternion();
  let active=false;
  function advance(time,dt,reset) {
    const a=node.rotation, b=pivot.rotation;
    const pose=[time,a.x,a.y,a.z,b.x,b.y,b.z];
    anchor.setFromMatrixPosition(tail.matrixWorld);
    if(reset) {
      drift.setScalar(0);
      wind.setScalar(0);
    } else {
      // Differentiate the filtered tie velocity, including head turns and
      // getting up off one knee. A small drag remains at cruising speed.
      const k=1-Math.exp(-12*dt);
      velocity.subVectors(anchor,last).divideScalar(dt);
      wind.subVectors(drift,velocity);
      // On a fast about-face the pin can move a handspan in one sample.
      // Let the tips keep their momentum rather than jumping with the pin.
      slip.copy(wind).setY(0);
      slip.setLength(clamp((slip.length()-2.4)*dt,0,.11));
      wind.multiplyScalar(k/dt).addScaledVector(drift,-.86).clampLength(0,8.5);
      drift.lerp(velocity,k);
    }
    last.copy(anchor);
    for(let i=0;i<bends.length;i++) {
      const {omega,dir,speed}=bends[i], tip=i%2;
      target.copy(wind).multiplyScalar((tip?.86:.49)/9.81).addScaledVector(back,tip?0:.18);
      target.y-=1;
      if(reset) {
        dir.copy(target);
        speed.setScalar(0);
      } else {
        // Exact damped spring over this frame (damping ratio .6).
        const decay=Math.exp(-.6*omega*dt);
        const c=decay*cos(.8*omega*dt), s=decay*sin(.8*omega*dt)/(.8*omega);
        dir.addScaledVector(slip,tip?4.2:3.5);
        error.subVectors(dir,target);
        dir.copy(target).addScaledVector(error,c+.6*omega*s).addScaledVector(speed,s);
        speed.multiplyScalar(c-.6*omega*s).addScaledVector(error,-omega*omega*s);
      }
      dir.toArray(pose,pose.length);
      speed.toArray(pose,pose.length);
    }
    return Object.freeze(pose);
  }

  const toVest=new T.Matrix4(), toTie=new T.Matrix4(), basis=new T.Matrix4();
  const upper=v(), tip=v(), direction=v(), across=v(), out=v(), offset=v(), previous=v(), point=v();
  function drape(torso,state,time,dt,reset) {
    // Grid operators use a transient pose, not the captured shift object.
    const still=state.reduced||state.grid||!tail.visible;
    if(!state.replaying && still) {
      active=false;
      if(state.hairPose)state.hairPose=null;
    }
    if(!tail.visible)return;
    let pose=!still && state.hairPose;
    if(pose && state.replaying && !state.hero?.free) {
      node.rotation.set(pose[1],pose[2],pose[3],'YXZ');
      pivot.rotation.set(pose[4],pose[5],pose[6],'YXZ');
    }
    tail.updateWorldMatrix(true,false);
    torso.updateWorldMatrix(false,false);
    toVest.copy(torso.matrixWorld).invert().multiply(tail.matrixWorld);
    toTie.copy(toVest).invert();
    back.setFromMatrixColumn(tail.matrixWorld,2).negate();
    inverse.setFromRotationMatrix(tail.matrixWorld).invert();
    if(!state.replaying && !still && (dt || !active || reset)) {
      state.hairPose=pose=advance(time,dt,reset||!active);
      active=true;
    }
    // The recorder retains this immutable sample. Reconstruct short
    // between-sample arcs without stepping, or overwriting, the live springs.
    const age=pose?clamp(time-pose[0],0,1/30):0;
    let k=7, index=0;
    for(const path of rings) {
      for(const axis of [upper,tip]) {
        if(pose)axis.fromArray(pose,k).addScaledVector(point.fromArray(pose,k+3),age);
        else axis.set(0,-1,0).addScaledVector(back,axis===upper?.18:0);
        axis.applyQuaternion(inverse);
        k+=6;
      }
      for(let j=0;j<path.length;j++) {
        const {center,x,y,span,radius}=path[j];
        const t=j?(along[j-1]+along[j])*.5:0, fall=ease(0,.245,t);
        direction.copy(upper).lerp(tip,ease(.17,.82,t)).multiplyScalar(fall);
        direction.z-=1-fall;
        direction.normalize();
        across.set(1,0,0).addScaledVector(direction,-direction.x).normalize();
        out.crossVectors(across,direction);
        offset.copy(across).multiplyScalar(x).addScaledVector(out,y);
        if(!j)center.copy(offset).setZ(.003);
        else {
          center.copy(direction).multiplyScalar(span).add(offset).sub(previous)
            .setLength(span).add(path[j-1].center);
          clearShoulders(center.applyMatrix4(toVest),point.copy(path[j-1].center).applyMatrix4(toVest),radius);
          center.applyMatrix4(toTie);
        }
        previous.copy(offset);
      }
      for(let j=0;j<path.length;j++) {
        direction.subVectors(path[max(0,j-1)].center,path[min(j+1,path.length-1)].center).normalize();
        out.set(0,direction.z,-direction.y).normalize();
        across.crossVectors(out,direction);
        basis.makeBasis(across,out,direction);
        for(let i=0;i<n;i++,index+=3) {
          point.fromArray(offsets,index).setZ(0).applyMatrix4(basis).add(path[j].center).toArray(position.array,index);
          point.fromArray(normals,index).applyMatrix4(basis).toArray(normal.array,index);
        }
      }
    }
    for(const attr of [position,normal]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,index);
      attr.needsUpdate=true;
    }
  }
  return {tail,drape};
}

const visorSeat=v(0,.019,.048);
const shadeFace=surface.onBeforeCompile;

function head(parent) {
  const node = group(parent,'Head');
  // Turn the visible head about the optical centre. Looking at a rack
  // must not add a second camera movement to the operator's view.
  const pivot=group(node,'Attention');
  pivot.position.copy(visorSeat);
  const frame=group(pivot,'Skull');
  frame.position.copy(visorSeat).negate();
  const skin=surface.clone(), expression={value:0};
  skin.defines.FACE_SKIN=1;
  skin.onBeforeCompile=function(shader) {
    shadeFace.call(this,shader);
    shader.uniforms.expression=expression;
    shader.vertexShader='uniform float expression;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      // Move the inner brow and lip corners with the skin, not the shared mesh.
      float x=abs(position.x);
      float brow=smoothstep(.004,.012,position.y)*(1.-smoothstep(.02,.03,position.y))*
        (1.-smoothstep(.021,.046,x));
      float lips=(1.-smoothstep(.003,.016,abs(position.y+.069)))*
        smoothstep(.005,.023,x)*(1.-smoothstep(.028,.041,x));
      transformed.y+=expression*smoothstep(.057,.073,position.z)*(.0013*brow+.0018*lips);
    `);
  };
  const faces = faceForms.map((build,i)=>part(frame,i?'Jo':'Max',build,true,skin));
  const eyeSurface=surface.clone();
  eyeSurface.onBeforeCompile=surface.onBeforeCompile;
  const regard=v();
  eyeSurface.userData.regard=regard;
  const eyes = part(frame,'Eyes',eyePanel,false,eyeSurface);
  eyes.position.y=-.0056;
  part(frame,'Safety glasses',p=>{
    for (const s of sides) {
      const lens=s<0?lensEdge.slice().reverse():lensEdge;
      p.panel(0x91cde3,samples(7,i=>lens.map(([x,top,base])=>{
        const t=i/6, y=lerp(base,top,t), point=lensAt(s,x,y);
        point[2]+=7*(top-y)*(y-base); // Bow the lens without moving either rim.
        return [...point,1,t];
      })));
    }
  },false,safetyGlass());
  part(frame,'Hard hat and hearing protection',helmet);
  return {node,faces,...hair(frame,node,pivot),pivot,regard,expression};
}

// Keep both head angles small and let the watch check take priority.
function attend(head,focus,beat,walk,progress,service,check,reduced,smooth) {
  const range=hypot(focus.x,focus.z);
  const glance=ease(.21,.46,beat)*(1-ease(1.98,2.34,beat))+
    ease(4.56,4.91,beat)*(1-ease(6.47,7.16,beat));
  const weight=service?.37:walk?.28+.72*ease(.49,.91,progress):glance;
  const interest=reduced?0:weight*(1-check)*ease(-.78,.14,focus.z/max(range,.01));
  const side=clamp(turn(atan2(focus.x,focus.z)-head.node.rotation.y),-.52,.52);
  const dip=clamp(atan2(-focus.y,range)-head.node.rotation.x,-.21,.29);
  const yaw=side*interest, pitch=dip*interest;
  const turnTo=head.pivot.rotation;
  turnTo.set(smooth(turnTo.x,pitch*.39,7),smooth(turnTo.y,yaw*.45,8),
    smooth(turnTo.z,-yaw*.062,6),'YXZ');
}

// Resolve from the recorded clock and pose, never from the last rendered eye.
// The relay lead is sampled with zero dt, even as the other operator passes.
function expression(head,state,job,time,target,check,other) {
  if(state.reduced) {
    head.expression.value=0;
    head.regard.setScalar(0);
    return;
  }
  const {hero,phase,plant,ponytail:jo}=state;
  const beat=(time+(jo?0:1.16))%8.7;
  const hold=(a,b)=>ease(a,a+.071,beat)*(1-ease(b,b+.092,beat));
  const label=hold(.31,.68)+hold(4.74,5.41);
  const checkBack=hold(1.45,1.87)-hold(5.93,6.31);
  const clear=phase==='clear'||phase==='done'||state.grid?.phase==='stable'||state.grid?.phase==='won';
  const age=clear?time-(state.restoredAt??time):
    state.event===2&&plant?.finishAt!=null?plant.time-plant.finishAt:0;
  const easeOff=ease(.08,.68,age), sigh=easeOff*(1-ease(1.24,2.81,age));
  const strain=min(1,(job.type==='fire'?.76:plant?.46:.36)+.2*(state.pressure??0)+
    .13*(plant?.alert??0)+.4*(state.shock??0));
  head.expression.value=lerp(-strain,.24,easeOff)+.69*sigh;
  const working=phase==='work'||phase==='repair';
  let x=.00091*checkBack, y=(working?-.00108:0)+.00076*label;
  if(hero?.free) {
    const yaw=PI-hero.yaw, dx=target.x-state.player/60, dz=target.z-state.lane/60;
    const bearing=turn(atan2(dx,dz)-yaw);
    const look=label*(1-ease(.45,1.08,Math.abs(bearing)));
    x+=.0016*clamp(turn(yaw-hero.bodyYaw),-.6,.6)+.0105*look*clamp(bearing,-.26,.26);
    y=look*clamp(atan2(target.y-(jo?1.55:1.65),hypot(dx,dz))-hero.pitch,-.16,.13)*.01;
    if(other?.hero&&!hero.pushing) {
      const [u,v]=operatorPosition(other);
      const a=u-state.player/60, b=v-state.lane/60, distance=hypot(a,b);
      const side=a*cos(yaw)-b*sin(yaw), front=a*sin(yaw)+b*cos(yaw);
      const glance=ease(.03,.48,front)*(1-ease(1.12,jo?1.98:2.27,distance))*
        ease(.05,.7,(state.speed??0)+(other.speed??0));
      const rise=(jo?.1:-.1)-.43*(other.servicePose?.[3]??0);
      x=lerp(x,.0105*clamp(atan2(side,front),-.31,.31),glance);
      y=lerp(y,.01*clamp(atan2(rise,distance)-hero.pitch,-.16,.14),glance);
    }
  }
  const watch=hero?.free?check:state.servicePose?.[5]??Number(!!state.scan);
  const closing=beat-(beat<2?.78:beat<5.24?3.97:7.13);
  const blink=1-ease(0,closing<0?.058:.114,Math.abs(closing));
  const lids=.046+.053*strain+.106*sigh;
  head.regard.set(lerp(x,-.0007,watch),lerp(y,-.00153,watch),lerp(lids,1,blink));
}

// The inner lip sits on the forearm, while the other end follows the palm.
// Bend the intervening knit without copying the forearm's axial roll.
function wristSeal(p,s) {
  const rows=[
    [-.029,.031,.02,0x161d20],[-.027,.037,.025,0x20252b],[-.024,.039,.027,0x555451],
    [-.02,.039,.027,0x25262a],[-.018,.039,.028,0xe4a74b],[-.015,.039,.028,0xd58a35],
    [-.013,.037,.028,0x211f1f],[-.009,.036,.027,0x43464a],[-.004,.035,.028,0x2e3339],
    [.001,.036,.03,0x3b4044],[.008,.036,.031,0x414348],[.011,.035,.03,0x232526],
    [.017,.034,.03,0x363b3c],[.021,.033,.03,0x1b2124],[.024,.034,.031,0x555456],
    [.029,.033,.03,0x323439],[.03,.023,.019,0x121618],
  ];
  const n=16;
  p.panel([0xffffff,4],rows.map(([y,w,d,rgb])=>{
    const color=new T.Color(rgb).toArray();
    return samples(n,i=>{
      const a=i*tau/n, knit=falloff(y-.005,.021);
      const pack=knit*(.65*sin(4*a+145*y)+.35*sin(3*a-95*y));
      const tone=1+.18*pack+.07*sin(3*a+.4);
      const height=y+.0036*s*sin(a+.8)+.0026*knit*cos(2*a+61*y);
      return [(w+.0022*pack)*sin(a),height,(d+.002*pack)*cos(a),color.map(v=>v*tone),y-1];
    });
  }),true,true);
  const {position:base,normal:direction}=p.pieces[0].attributes;
  const point=v(),tilt=new T.Quaternion(),bend=new T.Quaternion();
  const matrix=new T.Matrix4();
  const weights=rows.map(([y])=>ease(-.019,.024,y));
  const first=weights.findIndex(Boolean);
  const last=v();
  let longSleeve;
  return (hand,lower,covered)=>{
    const axis=point.subVectors(lower.position,hand.position).normalize();
    axis.applyQuaternion(tilt.copy(hand.quaternion).invert());
    if(covered===longSleeve && last.equals(axis))return;
    longSleeve=covered;
    last.copy(axis);
    tilt.setFromUnitVectors(up,axis);
    const {position,normal}=hand.geometry.attributes;
    for(let j=first;j<rows.length;j++) {
      const t=weights[j], fit=covered ? 1+.32*t : 1+.058*sin(t*PI);
      bend.identity().slerp(tilt,t);
      const m=matrix.makeRotationFromQuaternion(bend).elements;
      for(let i=3*n*j;i<3*n*(j+1);i+=3) {
        const x=base.array[i]*fit, y=base.array[i+1], z=base.array[i+2]*fit;
        const nx=direction.array[i], ny=direction.array[i+1], nz=direction.array[i+2];
        position.array[i]=m[0]*x+m[4]*y+m[8]*z;
        position.array[i+1]=m[1]*x+m[5]*y+m[9]*z;
        position.array[i+2]=m[2]*x+m[6]*y+m[10]*z;
        normal.array[i]=m[0]*nx+m[4]*ny+m[8]*nz;
        normal.array[i+1]=m[1]*nx+m[5]*ny+m[9]*nz;
        normal.array[i+2]=m[2]*nx+m[6]*ny+m[10]*nz;
      }
    }
    for(const attr of [position,normal]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(n*first*3,(base.count-n*first)*3);
      attr.needsUpdate=true;
    }
  };
}

const buckskin=leather(0xb37a43), gripPad=leather(0x653e26), thread=0xcfa873;
function handBack(p,s) {
  const palm=[[-.086,.034,.013,.73],[-.08,.042,.018,.88],[-.07,.044,.021,1.03],
    [-.058,.044,.022,1],[-.047,.042,.023,.87],[-.043,.041,.022,1.04],
    [-.039,.04,.021,.74],[-.033,.038,.023,1.11],[-.023,.035,.022,.68],[-.013,.032,.021,.52]];
  p.panel(buckskin,palm.map(([y,w,d,t])=>samples(16,i=>{
    const a=tau*i/16, curve=x=>Math.sign(x)*Math.abs(x)**.82;
    const wear=falloff(y+.058,.032)*(.44+.57*sin(a)**2);
    const drape=falloff(y+.039,.013);
    const pinch=.0017*sin(4*a+s*y*206)*drape;
    return [(w+pinch)*curve(sin(a)),y+.0015*sin(2*a)+s*.003*curve(sin(a))*drape,
      (d+pinch)*curve(cos(a)),t*(1+.12*sin(3*a+y*50)),wear];
  })),true,true);
  const arch=(x,y,h,tint)=>[x,y+.0028*(x/.036)**2-s*x*.045,
    .009*(x/.042)**2-.023-h,tint,.76];
  const welt=[[-.083,.032,-.004,.49],[-.079,.037,.002,1.12],[-.072,.039,.003,.86],
    [-.057,.038,.003,1.11],[-.05,.035,.002,.84],[-.048,.033,.0025,1.27],
    [-.047,.031,.001,.4],[-.046,.029,-.003,.55]];
  p.panel(gripPad,welt.map(([y,w,h,t])=>samples(11,i=>arch((1-i/5)*w,y,h,t))));
  // Four split guards on a curved leather welt, with polished shoulders.
  const guard=[[-.079,.004,.001,.47],[-.075,.007,.005,1.13],[-.07,.0082,.006,1.34],
    [-.068,.008,.005,.94],[-.067,.008,.003,.47],[-.065,.008,.0058,1.27],
    [-.063,.0079,.006,1.07],[-.058,.007,.005,.94],[-.055,.006,.0045,1.16],[-.053,.004,.002,.55]];
  for(const x of [-.0267,-.0089,.0089,.0267]) {
    const size=1-.11*(x/.028)**2+.034*s*x/.028;
    p.panel([0x393b3d,4],guard.map(([y,w,h,t])=>samples(5,i=>{
      const u=1-i/2;
      return arch(x+w*u*size+s*.076*(y+.066),-.066+(y+.066)*size-.001*(1-u*u),
        h-.003*u**4,t*(1-.29*u*u));
    })));
  }
  for(const row of [-.077,-.051]) for(let i=0;i<10;i++) {
    const x=.029-i*.0061;
    p.panel(thread,[row-.0006,row+.0006].map(y=>[x,x-.0038].map(u=>arch(u,y,.0034))));
  }
  for(const side of sides) {
    const welt=[[-.079,.042],[-.068,.044],[-.056,.044],[-.045,.042],[-.034,.04],[-.021,.035]];
    p.panel(hide,welt.map(([y,w])=>[-.004,0,.004].map(z=>
      [side*(w+.0008-.24*Math.abs(z)),y,.003-side*z,1,.55])));
    for(let i=1;i<welt.length;i++) {
      const [y,w]=welt[i-1], [end,r]=welt[i];
      p.strip(thread,[.15,.77].flatMap(t=>sides.map(k=>
        [side*(lerp(w,r,t)+.0011),lerp(y,end,t),.003-k*side*.00063])));
    }
  }
  // Thumb gusset follows the fleshy heel of the palm, not a flat inset.
  const gusset=[[-.062,.043,.014],[-.05,.044,.012],[-.036,.043,.009],[-.024,.038,.006]];
  p.panel(gripPad,gusset.map(([y,w,d])=>samples(5,i=>{
    const t=s>0?i/4:1-i/4, a=lerp(1.46,2.13,t);
    return [s*w*sin(a),y+.006*t,d*cos(a)-.005*t,.82+.19*sin(t*PI),.6];
  })));
  const heel=[[-.058,.043,.021],[-.051,.044,.022],[-.044,.042,.021],
    [-.039,.041,.021],[-.031,.038,.024],[-.023,.036,.024]];
  p.panel(gripPad,heel.map(([y,w,d])=>samples(7,i=>{
    const t=s>0?i/6:1-i/6, a=lerp(.4,1.4,t);
    return [s*w*sin(a),y+.004*t,.002+d*cos(a),.76+.24*t,.49];
  })));
}

// Each pad rounds over the joint; the dark narrow side walls read as the
// fourchettes between fingers even when they all close around the same bar.
function digit(p,c,rows,x=0) {
  const round=u=>Math.sign(u)*Math.abs(u)**.82;
  p.panel(c,rows.map(([y,w,d,z,t=1,shift=0])=>samples(10,i=>{
    const a=tau*i/10, side=sin(a), back=cos(a);
    const edge=side**4;
    return [x+shift+w*round(side),y,z+d*round(back),t*(1-.52*edge-.12*back),
      (.53+.32*edge)*min(t,1)];
  })),true,true);
}

function finger(p,s,i,tip) {
  const x=s*(.03-i*.02);
  const size=[1,1.04,.97,.87][i], spread=s*(1.5-i)*.0013;
  if(tip) {
    const length=[.039,.043,.04,.031][i];
    digit(p,gripPad,[[-length,.0035,.004,.007,.69,spread],[-length+.002,.0067,.007,.006,1.14,spread],
      [-length+.006,.009,.009,.005,1.13,spread],[-length*.59,.0095,.01,.002,.82],
      [-length*.52,.009,.009,.002,.58],[-length*.46,.0097,.0105,.001,1.11],
      [-.009,.01,.011,0,.91],[-.005,.01,.011,0,1.14],[.001,.0095,.01,0,.78],
      [.007,.006,.007,0,.41]].map(([y,w,d,...r])=>[y,w*size,d*size,...r]),x);
    return;
  }
  digit(p,buckskin,[[-.044,.006,.007,0,.4],[-.041,.008,.01,0,.8],
    [-.037,.0098,.011,0,1.04],[-.034,.0098,.011,0,.68],[-.032,.0094,.01,0,.52],
    [-.03,.01,.011,0,1.15],[-.025,.0096,.0105,0,.84],[-.019,.01,.0115,0,1.04],
    [-.009,.0105,.012,0,.92],[-.004,.0102,.011,0,.57],[.004,.0105,.014,0,.8]]
    .map(([y,w,d,...r])=>[y,w*size,d*size,...r]),x);
  const patch=(u,y,h,t)=>[x+u*.0073*size,y+.001*s*u,
    (.0037*u*u-.0116)*size-h,t,.69];
  p.panel(hide,[[-.037,.0002,.47],[-.034,.001,1.27],[-.032,.0003,.67],
    [-.029,.001,1.1]].map(([y,h,t])=>samples(5,i=>patch(1-i/2,y,h,t))));
  for(const sign of sides) p.panel(thread,[-.0309,-.0298].map(y=>
    [.72,.12].map(u=>patch(sign*u,y,.00145,1))).map(row=>sign>0?row:row.reverse()));
}

function glove(parent,s) {
  let seal;
  const hand=part(parent,'Glove',p=>{
    seal=wristSeal(p,s);
    handBack(p,s);
  });
  hand.geometry.boundingSphere=new T.Sphere(v(0,-.013),.096);
  for(const attr of ['position','normal'])hand.geometry.attributes[attr].setUsage(T.DynamicDrawUsage);
  const groups = [[0],[1,2,3]].map(indices=>{
    const links = [];
    let joint = hand;
    for (let k=0;k<2;k++) {
      joint = part(joint,k?'Fingertips':'Knuckles',p=>{
        for (const i of indices) finger(p,s,i,k);
      },false);
      joint.position.y = k ? -.038 : -.08;
      links.push(joint);
    }
    return links;
  });
  const thumb = part(hand,'Thumb',p=>{
    digit(p,buckskin,[[-.044,.01,.01,.018,.58],[-.037,.014,.014,.014,.72],
      [-.034,.0145,.015,.013,1.1],[-.031,.013,.013,.011,.52],[-.028,.015,.015,.01,1.08],
      [-.021,.016,.016,.007],[-.008,.017,.016,.002,.86,-s*.005],
      [.005,.014,.013,0,.48,-s*.008]]);
    digit(p,gripPad,[[-.067,.006,.006,.032,.79,-s*.012],[-.064,.009,.01,.029,1.19,-s*.01],
      [-.059,.012,.012,.025,1.01,-s*.008],[-.049,.012,.013,.019,.9,-s*.003],
      [-.043,.013,.014,.016,.84],[-.039,.014,.014,.015,1.14],[-.036,.012,.012,.014,.47]]);
  },false);
  thumb.position.set(s*.033,-.026,.01);
  return {hand,groups,thumb,seal};
}

function watch(parent) {
  // The case straddles the band. Clock the dial for the lifted forearm,
  // not the camera: a change of replay lens must not turn the instrument.
  const cant=-.26, roll=-2.71, pivot=.0048, windowY=-.0129;
  const face=rot(PI/2);
  const node=part(parent,'Wrist scanner',p=>{
    p.shell(rubber,[[-.011,.024,.026],[-.006,.028,.029],[0,.028,.028],
      [.004,.025,.026]],16,.58,0,0,0,face);
    for(const s of sides) {
      p.box(steel(0x586573),s*.023,0,-.01,.006,.033,.015);
      p.bar(rubber,.003,[s*.023,-.017,-.014],[s*.023,.017,-.014]);
      p.box(rubber,-.027,s*.008,.001,.006,.005,.009);
    }
    p.bar(alloy,.005,[-.026,0,.003],[-.031,0,.003],12);
    p.bar(amber,.0044,[-.031,0,.003],[-.032,0,.003],12);
    p.panel(alloy,[[.0255,.002,.46],[.026,.005,.75],[.025,.008,.87],
      [.0242,.0095,1.3],[.022,.0095,.72],[.021,.009,.94],[.0208,.006,.25]]
      .map(([r,z,t])=>samples(40,i=>[r*cos(i*tau/40),r*sin(i*tau/40),z,t])),true);
    p.add(enamel(0x122c36),new T.CircleGeometry(.021,40),0,0,.0062);

    const start=p.pieces.length;
    p.add(enamel(0x081a23),new T.CircleGeometry(.014,40),0,pivot,.00645);
    p.add(steel(0x98afba),new T.RingGeometry(.01375,.0141,40),0,pivot,.0065);
    for(let i=0;i<60;i++) {
      const a=i*tau/60, x=sin(a), y=cos(a);
      if(i%5) {
        p.panel([0x9bbec7,5],[.01245,.01345].map(r=>[-1,0,1].map(k=>
          [r*x+k*.00029*y,pivot+r*y-k*.00029*x,k?.00646:.00685])));
      } else {
        const cardinal=i%15===0, h=cardinal?.003:.0022, r=.01345-h/2;
        p.box(cardinal?[0xffb237,5]:tape,r*x,pivot+r*y,.0068,
          cardinal?.00145:.001,h,.00083,0,rot(0,0,-a));
      }
    }
    p.box(alloy,0,windowY,.0065,.0216,.0074,.0005);
    p.box(enamel(0x061215),0,windowY,.0068,.0207,.0067,.00025);
    for(const piece of p.pieces.slice(start))piece.rotateZ(roll);
  },false);
  node.rotation.y=cant;
  const dial=group(node,'Chronograph');
  dial.rotation.z=roll;
  const hand=part(dial,'Seconds hand',p=>{
    p.shell([0xff6326,5],[[-.004,.0012,.00036],[-.002,.0012,.0004],
      [.002,.00087,.00045],[.009,.00061,.0004],[.011,.0011,.00038],
      [.0134,.00008,.00019]],6,.65);
    p.box(tape,0,.0056,.00041,.0006,.007,.00018);
    p.bar(brass,.0017,[0,0,-.0017],[0,0,.00071],12);
    p.bar(rubber,.0009,[0,0,.0007],[0,0,.001],10);
  },false);
  hand.position.set(0,pivot,.0082);

  // One batch of seven-segment quads, reserve bars and a fixed colon.
  const display=part(dial,'Elapsed display',p=>{
    const led=(x,y,w,h)=>p.add(0xffffff,new T.PlaneGeometry(w,h),x,y,.0071);
    for(const x of [-.0077,-.0031,.0031,.0077]) {
      for(const [u,w] of [[0,2],[1,1],[1,-1],[0,-2],[-1,-1],[-1,1],[0,0]])
        led(x+.00139*u,windowY+.00128*w,u?.00081:.0028,u?.0023:.00078);
    }
    for(let i=-2;i<=2;i++)led(i*.00215,.0102,.00163,.00186);
    for(const s of sides)led(0,windowY+s*.00116,.00087,.00087);
  },false,new T.MeshBasicMaterial({vertexColors:true}));
  const mask=[0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f];
  const {color}=display.geometry.attributes;
  const reading={};
  function update(state,job,time) {
    const {whole:last,bars:level,tint:old}=reading;
    const {whole,angle,bars,tint}=readChronograph(state,job,time,reading);
    hand.rotation.z=angle;
    if(old!==tint)display.material.color.setHex(tint);
    if(last===whole&&bars===level)return;
    let offset=0;
    function light(on) {
      color.array.fill(on?1:.018,offset,offset+12);
      offset+=12;
    }
    for(const digit of [Math.floor(whole/600)%10,Math.floor(whole/60)%10,Math.floor(whole/10)%6,whole%10])
      for(let i=0;i<7;i++)light(mask[digit]&(1<<i));
    for(let i=0;i<5;i++)light(i<bars);
    color.needsUpdate=true;
  }

  // A shallow spherical cap reflects the hall strips without a transmission pass.
  const radius=.075;
  part(node,'Domed crystal',p=>p.add(0x91d5ef,
    new T.SphereGeometry(radius,40,5,0,tau,0,Math.asin(.021/radius)),0,0,.0123-radius,face),
    false,new T.MeshStandardMaterial({vertexColors:true,transparent:true,depthWrite:false,
      opacity:.18,roughness:.075,metalness:.26}));
  function mount(rolled) {
    const r=rolled?.041:.059;
    node.position.set(r*sin(cant),-.18,r*cos(cant));
  }
  const button=()=>onBone(parent,onBone(node,v(-.029,0,.012)));
  return {mount,button,update};
}

function watchband(p,r) {
  p.shell(rubber,[[-.2,r-.002,r-.002],[-.198,r,r],[-.163,r+.003,r+.003],
    [-.161,r+.001,r+.001]],16);
  for(const y of [-.196,-.166]) {
    const d=y<-.18?r+.0007:r+.0036;
    p.panel(0x444b52,sides.map(s=>samples(16,i=>{
      const a=tau*i/16;
      return [d*sin(a),y+.001*s,d*cos(a)];
    })),true);
  }
}

function sleeve(parent,s) {
  const upper = part(parent,'Sleeve',p=>{
    const rings=tailored(p,navy,s,[[-.241,.061,.062,0,.003,.62],
      [-.244,.065,.066,0,.003,.91],[-.238,.067,.068,0,.004,1.14],
      [-.229,.067,.068,0,.005,1.28],[-.221,.068,.069,0,.005,1.18],
      [-.217,.064,.065,0,.006,.62],[-.209,.067,.068,0,.006,1.01],
      [-.19,.061,.061,-.001,-.007,.76],[-.173,.067,.068,0,-.011,1.04],
      [-.148,.066,.069,0,.004,.87],[-.108,.074,.073,.002,.012],
      [-.083,.073,.072,-.002,.013,.78],[-.069,.078,.079,-.001,.011,1.07],
      [-.055,.076,.078,0,-.009,.96],[-.023,.078,.079,0,.005,1.12,-.004],
      [-.006,.075,.077,0,.004,1.04,-.006],[.006,.074,.076,-.001,.002,.77,-.008],
      [.012,.074,.076,-.001,.003,1.14,-.01],[.027,.068,.071,-.002,.002,1,-.016],
      [.052,.056,.06,-.002,0,.94,-.032],[.068,.038,.044,-.003,0,.81,-.046],
      [.075,.012,.018,-.004,0,.72,-.054]],6,-1,true);
    topstitch(p,rings[3]);
    topstitch(p,rings[16]);
  });
  const elbow = part(upper,'Long cuff',p=>{
    // Continue the turned-back hem inside the outer shell. In Visor that
    // shell is hidden but the camera can still look up the elbow opening.
    const rings=tailored(p,navy,s,[[-.269,.053,.054,0,.003,.57],[-.265,.061,.062,0,.004,.89],
      [-.261,.062,.063,.001,.005,1.14],[-.256,.062,.063,.002,.007,1.01],
      [-.251,.059,.06,.002,.007,.6],[-.243,.06,.06,.001,.007,.92],
      [-.231,.058,.059,0,-.004,.73],[-.216,.059,.06,0,-.005,.95],
      [-.184,.056,.056,-.002,-.006,.87],[-.155,.059,.059,-.004,.008,1.03],
      [-.129,.055,.055,-.007,.006,.76],[-.116,.057,.057,-.009,.008,.91],
      [-.077,.051,.045,-.018,0,.78],[-.04,.038,.036,-.027,0,.64],
      [-.012,.024,.019,-.043,0,.47]],1,-2);
    topstitch(p,rings[2]);
  },false);
  const lower = group(parent,'Forearm');
  const fits=[];
  const forearms = [
    part(lower,'Long sleeve',p=>{
      // Sew the bend into the forearm instead of intersecting two capped
      // tubes. The diagonal gathers fan out from the inside of the elbow.
      const rings=clothCut(s,[[-.235,.029,.028,0,0,.72],[-.224,.034,.033,0,-.001,1.17],
        [-.216,.039,.038,0,-.001,1.25],[-.209,.044,.045,0,-.002,1.06],
        [-.205,.041,.043,0,-.002,.63],[-.194,.049,.05,0,-.006],
        [-.178,.047,.048,0,-.003,.76],[-.16,.05,.051,-.001,.008,1.08],
        [-.145,.047,.049,-.002,.009,.73],[-.123,.055,.055,-.002,-.003,1.09],
        [-.109,.052,.054,-.002,-.009,.86],[-.09,.056,.058,-.002,-.011,.98],
        [-.076,.053,.054,0,-.009,.73],[-.058,.058,.059,0,.005,1.07],
        [-.042,.054,.055,0,.008,.71],[-.026,.058,.06,0,-.003,1.08],
        [-.011,.055,.056,0,-.004,.76],[.007,.058,.06,0,.006,1.01],
        [.028,.056,.057,0,.006,.91],[.048,.056,.056,0,.005,.71],[.062,.053,.054,0,0,.72]]);
      fits[0]=hingedPanel(p,navy,rings,[.068,.2,.39,.59,.84,1,1],true);
      outseam(p,navy,s,rings.slice(5,14));
      topstitch(p,rings[2]);
      if(s>0)watchband(p,.052);
    }),
    part(lower,'Rolled sleeve',p=>{
      if(s>0)watchband(p,.034);
      const contour=[[-.238,.017,.016,0],[-.228,.025,.021,.001],[-.223,.029,.025,.001],[-.212,.029,.024,.001],
        [-.202,.03,.025,.001],[-.188,.031,.027,.001],[-.161,.033,.03,0],
        [-.15,.035,.032,-.001],[-.123,.04,.036,-.002],[-.097,.044,.039,-.003],
        [-.073,.046,.041,-.003],[-.058,.046,.041,-.003],[-.044,.045,.042,-.002],
        [-.023,.043,.042,-.002],[-.016,.042,.042,-.002],[-.01,.041,.041,-.002],[.005,.042,.04,-.002],
        [.022,.042,.042,0],[.042,.043,.045,.001],[.067,.047,.048,.003],[.086,.049,.05,.003]];
      fits[1]=hingedPanel(p,skinJo,contour.map(([y,w,d,z])=>samples(24,i=>{
        const a=i*tau/24, x=sin(a), front=cos(a);
        const flex=falloff(y+.117,.066), wrist=falloff(y+.202,.039);
        const belly=flex*falloff(turn(a+s*(.88-5*y)),.67);
        const extensor=flex*falloff(turn(a-1.55*s+3*y),.58);
        const cord=wrist*(falloff(turn(a-.28*s),.25)+.7*falloff(turn(a+.58*s),.29));
        const fold=falloff(y+.015,.008)*max(0,front);
        const r=.0049*belly+.0034*extensor+.0022*cord-.002*fold;
        const contact=.36*falloff(y+.231,.015)+.24*falloff(y-.062,.022)+
          (s>0?.35*falloff(y+.18,.027):0);
        const tone=.69+.124*belly+.103*extensor+.1*cord-.14*fold-contact+
          .069*front+.046*sin(3*a+14*y);
        const flush=.036*flex+.063*fold+.074*falloff(y,.048)+.034*max(0,s*x);
        return [(w+r)*x+s*.003*flex,y+.0036*s*x*fold,z+(d+r)*front,
          [tone,tone+.044-flush,tone+.059-flush*.86],y-.5];
      })),[.035,.16,.27,.38,.56,.78,.96,1,1],true);
    }),
  ];
  const scanner=s>0 ? watch(lower) : null;
  const bend=angle=>{
    const i=forearms[1].visible ? 1 : 0;
    fits[i](forearms[i],angle);
    scanner?.mount(i);
  };
  return {s,upper,elbow,lower,forearms,bend,scanner,...glove(parent,s)};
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
  return {frame,wheels,liveYaw:0};
}

function valveKey(p) {
  const axle=rot(PI/2);
  p.shell(alloy,[[-.078,.022,.022],[-.048,.022,.022],[-.04,.034,.034],
    [-.005,.034,.034],[.006,.037,.037],[.009,.033,.033]],12,1,0,0,0,axle);
  p.bar(rubber,.035,[0,0,-.032],[0,0,-.011],16);
  p.bar(amber,.036,[0,0,-.024],[0,0,-.016],16);
  p.shell(amber,[[-.118,.035,.035],[-.111,.042,.042],[-.078,.042,.042],
    [-.068,.032,.032],[-.066,.024,.024]],12,1,0,0,0,axle);
  p.bar(rubber,.029,[0,0,-.121],[0,0,-.116],16);
  p.bar(alloy,.019,[0,0,-.125],[0,0,-.12],6);
  p.box(tape,0,.028,-.121,.011,.018,.004);
  for(const s of sides) {
    const axis=rot(0,0,-s*PI/2);
    p.shell(amber,[[.03,.027,.021],[.059,.022,.019],[.076,.02,.019]],
      8,.62,0,0,-.092,axis);
    p.shell(rubber,[[.062,.02,.02],[.067,.022,.022],[.077,.022,.022],
      [.082,.017,.017],[.148,.017,.017],[.154,.021,.021]],12,1,0,0,-.092,axis);
    p.bar(tape,.0225,[s*.068,0,-.092],[s*.075,0,-.092],12);
    p.shell(amber,[[.15,.021,.021],[.155,.024,.024],[.171,.024,.024],
      [.176,.019,.019]],12,1,0,0,-.092,axis);
    p.bar(rubber,.013,[s*.175,0,-.092],[s*.178,0,-.092],8);
  }
}

function spanner(p) {
  // An open jaw can slip onto the 116 mm collar from the aisle. A closed
  // ring would have to pass through the pipe on the way in and out.
  const jaw=[[.059,-.011],[.072,-.011],[.078,-.007],[.078,.007],
    [.072,.011],[.059,.011],[.059,-.011]];
  p.add(alloy,new T.LatheGeometry(jaw.map(([r,y])=>new T.Vector2(r,y)),20,PI/2,PI));
  for(const s of sides)p.box(rail,s*.068,0,-.004,.019,.024,.015);
  const axis=rot(0,-atan2(.1,.144),PI/2);
  p.shell(rail,[[.066,.012,.021],[.083,.015,.026],[.101,.01,.019],
    [.144,.01,.016]],10,.61,0,0,0,axis);
  p.shell(amber,[[.103,.016,.021],[.114,.021,.023],[.125,.018,.019],
    [.14,.016,.017],[.22,.016,.017],[.23,.021,.021],[.27,.021,.021],
    [.276,.016,.016]],12,.8,0,0,0,axis);
  p.shell(rubber,[[.218,.018,.019],[.227,.022,.022],[.242,.022,.022]],
    12,.8,0,0,0,axis);
  p.shell(tape,[[.244,.0215,.0215],[.254,.0215,.0215]],12,.8,0,0,0,axis);
}

function equipment(parent) {
  // Each tool's origin is its business end, not the centre of the glove.
  return {
    'Close valve':part(parent,'Valve key',valveKey),
    'Fit seal':part(parent,'Collar spanner',spanner),
    'Clear vent':part(parent,'Filter brush',p=>{
      p.box(mint,0,0,-.035,.154,.081,.029,.009);
      for(let i=0;i<10;i++) p.box(0x9bd7c9,-.066+i*.0147,0,-.012,.012,.073,.029);
      for(const x of [-.058,.058]) p.bar(rubber,.009,[x,0,-.043],[x,0,-.097]);
      p.bar(rubber,.014,[-.059,0,-.097],[.059,0,-.097],18);
    }),
    'Spin up fan':part(parent,'Socket driver',driver),
  };
}

function driver(p) {
  const barrel=(c,profile)=>{
    const shape=p.shell(c,profile.map(([z,r])=>[z,r,r]),32,1,0,0,0,rot(PI/2));
    if(c===amber) {
      const {uv}=shape.attributes;
      for(let i=0;i<uv.count;i++)uv.setY(i,1);
    }
  };
  barrel(alloy,[[-.062,.012],[-.032,.012],[-.03,.014],[-.008,.014],[0,.013]]);
  barrel(rubber,[[-.101,.03],[-.074,.029],[-.062,.025],[-.056,.022],[-.052,.017]]);
  barrel(rail,[[-.074,.0295],[-.071,.03],[-.067,.028],[-.066,.025]]);
  barrel(amber,[[-.194,.029],[-.192,.034],[-.186,.038],[-.18,.039],
    [-.108,.039],[-.099,.0385],[-.093,.036],[-.089,.032],[-.088,.027]]);
  barrel(rubber,[[-.211,.019],[-.21,.025],[-.206,.03],[-.199,.034],
    [-.192,.036],[-.189,.036],[-.187,.035]]);
  barrel(rail,[[-.212,.012],[-.211,.016],[-.209,.016]]);
  p.bar(rubber,.01,[0,0,-.213],[0,0,-.211],12);
  for (const s of sides) {
    for(let j=0;j<5;j++) {
      const vent=-.176+.007*j;
      p.panel(rubber,[-.002,.002].map(dz=>samples(6,i=>{
        const a=s*2.06+(i-2.5)*.145;
        return [.0394*sin(a),-.0394*cos(a),vent+dz-.004*cos(a)];
      })));
    }
    p.box(rubber,s*.039,0,-.121,.003,.022,.033,.001);
    for(let j=0;j<3;j++)p.box(tape,s*.0406,0,-.128+j*.007,.001,.014,.004,0,rot(-.27));
  }
  p.bar(rubber,.018,[0,-.022,-.14],[0,-.154,-.174],18);
  p.box(amber,0,-.153,-.172,.062,.043,.09,.008);
  p.box(rubber,0,-.17,-.172,.064,.021,.092,.006);
  p.box(coral,0,-.053,-.109,.021,.024,.015,.004);
}

function shade(scene,recorded) {
  const a = new Uint8Array(64*64*4);
  for (let i=0;i<4096;i++) {
    const r = hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
    a.set([255,255,255,Math.round(154*(1-ease(.14,1,r)))],4*i);
  }
  const map = new T.DataTexture(a,64,64);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const contacts = new T.InstancedMesh(new T.PlaneGeometry().rotateX(-PI/2),
    new T.MeshBasicMaterial({map,color:0x112030,transparent:true,depthWrite:false}),recorded?3:8);
  contacts.name = 'Sole and caster contacts';
  contacts.frustumCulled = false;
  scene.add(contacts);
  const transform = new T.Matrix4();
  return (i,x,z,width,depth,yaw) => {
    if(recorded&&i===7)i=2;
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
const frame = new T.Matrix4(), hinge = new T.Quaternion();
function bone(mesh,start,end,axis,length) {
  const y = start.clone().sub(end);
  mesh.scale.y = y.length()/length;
  y.normalize();
  const z = v().crossVectors(axis,y).normalize();
  mesh.position.copy(start);
  mesh.quaternion.setFromRotationMatrix(frame.makeBasis(v().crossVectors(y,z),y,z));
}

function jointAt(start,end,pole,a,b) {
  const dir = end.clone().sub(start);
  const d = clamp(dir.length(),Math.abs(a-b)+.001,a+b-.001);
  dir.normalize();
  const bend = pole.addScaledVector(dir,-dir.dot(pole)).normalize();
  const axis = v().crossVectors(bend,dir);
  if (axis.x<0) axis.negate();
  const along = (a*a-b*b+d*d)/(2*d);
  const joint = start.clone().lerp(end,along/d).addScaledVector(bend,sqrt(max(0,a*a-along*along)));
  return {joint,axis};
}

function solve(chain,start,end,pole,a,b) {
  const {joint,axis}=jointAt(start,end,pole,a,b);
  bone(chain.upper,start,joint,axis,a);
  bone(chain.lower,joint,end,axis,b);
  hinge.copy(chain.lower.quaternion).invert().multiply(chain.upper.quaternion);
  chain.bend(turn(2*atan2(hinge.x,hinge.w)));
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

function steer(cart,p,state,walk,reset,contact,dt) {
  const yaw = state.hero?.cartYaw ?? (p.push ? walk?.bar ?? barAngle(state.offset??dock) : dockYaw);
  const frame = cart.frame;
  const heroReplay = state.replaying && state.hero;
  const recorded = state.hero?.free ? state.footing : heroReplay && state.casterPose;
  const rotation = turn(yaw-(state.hero ? cart.liveYaw : frame.rotation.y));
  if (!state.replaying) cart.liveYaw=yaw;
  frame.rotation.y = yaw;
  if (state.hero) frame.position.set(state.hero.cartX,0,state.hero.cartZ);
  else {
    const base = p.push ? walk?.center ?? v(state.player/60,0,state.lane/60)
      : v((state.parked??state.player)/60,0,64/60);
    frame.position.copy(base).add(v(.87*sin(yaw),0,.87*cos(yaw)));
  }
  contact(2,frame.position.x,frame.position.z,.97,1.09,yaw);
  // Parked heroes have no footing sample to carry their caster angles.
  const parked = state.hero && !state.hero.free && !state.replaying ? [] : null;
  cart.wheels.forEach(({fork,wheel,last},i)=>{
    const current = onBone(frame,fork.position.clone());
    const dx = current.x-last.x, dz = current.z-last.z;
    const distance = hypot(dx,dz);
    // On a scrub, use the captured angles. On resuming live play, resume
    // from its last sample, not the location of the replay playhead.
    if (recorded) {
      const index=state.hero.free ? recorded.length-10-2*(cart.wheels.length-i) : 2*i;
      fork.rotation.y=recorded[index];
      wheel.rotation.x=recorded[index+1];
    }
    if (!heroReplay && !reset && distance>.00001) {
      // A trailing axle follows d(angle)/ds = sin(error)/trail. Integrate
      // over travel and bound the fork speed through abrupt reversals.
      fork.rotation.y -= rotation;
      const error = turn(atan2(dx,dz)-yaw-fork.rotation.y);
      const next=2*atan2(sin(error/2)*Math.exp(distance/wheel.position.z),cos(error/2));
      const steering=clamp(error-next,-13*dt,13*dt);
      const heading = yaw+fork.rotation.y+steering*.5;
      fork.rotation.y += steering;
      wheel.rotation.x += (dx*sin(heading)+dz*cos(heading))/tyre;
    }
    if (!heroReplay) last.copy(current);
    if (parked) parked.push(fork.rotation.y,wheel.rotation.x);
    const hub = onBone(frame,onBone(fork,wheel.position.clone()));
    contact(3+i,hub.x,hub.z,.125,.172,yaw+fork.rotation.y);
  });
  if (state.hero && !state.replaying) state.casterPose=parked && Object.freeze(parked);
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
    const room=cross && shift*sign*cross.du>0 ? min(124,cross.length+.8*leg.length) : 0;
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
    position.add(soleOffset(position,angle,prints[i+1],s,down.yaw,scale));
    for (const foot of [down,upAt]) if (foot.push) {
      const axis=v(sin(foot.bar),0,cos(foot.bar));
      const front=position.clone().sub(foot.center).dot(axis);
      position.addScaledVector(axis,min(0,.274-front));
    }
    const pass=at(lerp(lift,heel,.55));
    const from=prints[i];
    const open=(i ? .045 : .13)*ease(.6,1.23,Math.abs(turn(down.yaw-from.angle)));
    const through=v(s*(.119+open)*scale,0,pass.push ? -.075 : 0)
      .applyAxisAngle(up,pass.yaw).add(pass.center);
    const arc=through.sub(from.position.clone().lerp(position,.5));
    // Shape one continuous swing arc, rather than pushing the ankle
    // aside frame by frame as it passes the other boot.
    for (const t of [.27,.44,.61,.8]) {
      const u=ease(.1,1,t), weight=4*u*(1-u);
      const point=from.position.clone().lerp(position,u).addScaledVector(arc,weight);
      const toe=from.angle+u*turn(angle-from.angle);
      const spread=soleOffset(point,toe,prints[i+1],s,at(lerp(lift,heel,t)).yaw,scale);
      arc.addScaledVector(spread.clampLength(0,.095),1/weight);
    }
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
    f.lift=min(.067,.015+.05*from.position.distanceTo(to.position))*arc;
    f.pitch=lerp(release(from.roll),strike(to.roll),swing);
  }
  f.pitch*=speed;
  // A trailing ankle unloads through the toe before the knee locks.
  const trailing=-local(root,f.plant).z;
  if (trailing>.21) f.pitch=lerp(f.pitch,max(f.pitch,.61*ease(.21,.48,trailing)),ease(.21,.29,trailing));
}

// Set the whole kneeling stance back from the coupling. The jet falls
// across the toe as pressure drops; moving just the boot leaves Max's
// kneepad in the full-pressure stream. The tool stays on its fixture.
const kneelingHip=-.113;
function restFoot(f,root,stance) {
  const {target,angle,kneel,grid,elapsed,lead,pivot}=stance;
  const back = kneel && f.s<0;
  const position = v(f.s*(kneel?.138:.121),0,kneel?kneelingHip+(back?-.481:.324):f.s*.046)
    .multiplyScalar(root.scale.x).applyAxisAngle(up,angle).add(target);
  const span=grid ? .31 : pivot ? .25 : .28;
  let delay=grid ? (f.s<0 ? .16 : 0) : f.s===lead ? 0 : span;
  let footAngle=angle+f.s*(back?.057:.125), pitch=back ? 1.37 : 0;
  let {from,startAngle,startLift,startPitch}=f;
  if (pivot && f.s===lead) {
    // Open the turn on an intermediate footprint. The other boot can
    // now step through before this one settles into the work stance.
    const half=angle-stance.rotation*(stance.rotation>0 ? .38 : .68);
    const via=v(f.s*.28*root.scale.x,0,0).applyAxisAngle(up,half)
      .add(stance.origin.clone().lerp(target,kneel ? .27 : .56));
    if (elapsed<span*2) {
      position.copy(via);
      footAngle=half;
      pitch=0;
    } else {
      from=via;
      startAngle=half;
      startLift=startPitch=0;
      delay=span*2;
    }
  }
  const t=ease(delay,delay+span,elapsed);
  f.plant.lerpVectors(from,position,t);
  f.angle=t===1 ? footAngle : startAngle+turn(footAngle-startAngle)*t;
  f.lift=t===1 ? 0 : startLift*(1-t)+.074*sin(t*PI);
  f.pitch=lerp(startPitch,pitch,t);
}

// The work stance is closer to the cabinet than the free walking lane.
// Unload the rear knee first, then step back with the supporting boot.
// The walking solver keeps running so a held direction is never discarded.
function leaveFixture(legs,from,age) {
  for(const [i,leg] of legs.entries()) {
    const k=7+i*5;
    const t=ease(.5*i,.5*(i+1),age);
    leg.plant.x=lerp(from[k],leg.plant.x,t);
    leg.plant.z=lerp(from[k+1],leg.plant.z,t);
    leg.angle=from[k+2]+turn(leg.angle-from[k+2])*t;
    leg.lift=lerp(from[k+3],leg.lift,t)+.062*sin(PI*t);
    leg.pitch=lerp(from[k+4],leg.pitch,t);
  }
}

function saveStance(root,legs,kneel,load,check,weight) {
  const frame=[root.position.x,root.position.z,root.rotation.y,kneel,load,check,weight];
  for(const f of legs)frame.push(f.plant.x,f.plant.z,f.angle,f.lift,f.pitch);
  return Object.freeze(frame);
}

function footContact(f,root,contact) {
  const angle = f.angle-root.rotation.y;
  const pivot = f.pitch<0 ? -.063 : .189+.006*ease(1.1,1.4,f.pitch);
  const roll = pivot*(1-cos(f.pitch));
  f.boot.rotation.set(f.pitch,angle,0,'YXZ');
  f.boot.position.copy(local(root,f.plant)).add(v(roll*sin(angle),pivot*sin(f.pitch)+f.lift,roll*cos(angle)));
  f.ankle = onBone(f.boot,v(0,ankle,0));
  // Shorten the footprint from the end that lifts off the floor.
  const tilt = sin(f.pitch);
  const heel = 1-ease(0,.13,f.lift+(pivot+.063)*tilt);
  const toe = 1-ease(0,.13,f.lift+(pivot-.189)*tilt);
  const shift = (roll+lerp(-.063,.189,.5+.5*(toe-heel))*cos(f.pitch))*root.scale.x;
  const width = .258*root.scale.x*max(heel,toe);
  contact(f.s<0?0:1,f.plant.x+shift*sin(f.angle),f.plant.z+shift*cos(f.angle),
    width,width*(.85+1.18*min(heel,toe)),f.angle);
}

const over = rot(PI/2,PI);
const press = rot(.59,0,PI);
const handle = v(0,-.076,.034);
const paddle = v(0,-.076,.044);
const selector = v(-.004,-.084,.075);
const pickup=.22;
function grasp(center,q,anchor=handle,curl=.94,point=false) {
  return {wrist:center.clone().sub(anchor.clone().applyQuaternion(q)),anchor,q,curl,point};
}

// Panel grips are specified in metres, not aisle units. Keep the last pair
// through release, including in replay; don't leave a stale IK target on a
// hand that's just taken the cart or moved to a legacy tool.
function fixturePose(root,state,move) {
  // The service rise already owns the hips and the returning tool hand.
  const request=state.hero?.free&&!state.hero.pushing&&!state.servicePose&&!state.toolPose&&state.contactGrip;
  let frame=state.gripPose;
  if(!request&&!frame)return;
  if(!state.replaying) {
    const active=request?.left||request?.right;
    const weight=move(frame?.weight??0,active?clamp(request.weight??1,0,1):0,5);
    const {left,right}=active?request:frame??{};
    frame=state.gripPose=weight&&state.hero?.free&&!state.hero.pushing
      ? Object.freeze({left,right,weight}):null;
  }
  if(!frame)return;
  const {weight}=frame;
  const targets=[frame.left,frame.right].map(p=>p&&local(root,v(...p)));
  const [left,right]=targets;
  const center=left&&right?left.clone().lerp(right,.5):left??right;
  // A fixture can be approached from either service face. Match its two
  // ends to the near arms instead of crossing the forearms over the load.
  if(left&&right&&left.x>right.x)targets.reverse();
  const axis=left&&right?targets[1].clone().sub(targets[0]):null;
  const yaw=axis?atan2(-axis.z,axis.x):0;
  const far=ease(.36,.75,center.z),close=1-ease(.13,.39,center.z);
  const low=clamp(1.03-min(left?.y??Infinity,right?.y??Infinity),0,.48);
  const set=ease(0,.8,weight);
  return {targets,aim:right??left,look:ease(0,.35,weight),set,weight:ease(.08,1,weight),
    palm:rot(0,yaw).multiply(over),low:low*set,
    across:clamp(center.x*.38,-.105,.105)*set,
    depth:(.091*far-.119*close-.13*low)*set,
    lean:(.064+.29*far-.18*close+.24*low)*set,
    turn:clamp(.62*center.x,-.24,.24)*set};
}

// Walk_Loop from Quaternius Universal Animation Library (CC0 1.0), via
// bevy-concept-world/assets/characters/quaternius/UAL1_Standard.glb.
// Phase fit: scripts/measure-motion.mjs. The clip contributes timing,
// not root travel: C=1 at the +X heel strike, S=1 during its loaded stance.
function strideProfile(free) {
  const c=free.phase,s=-free.transfer,twice=c*c-s*s,cross=2*c*s;
  const weight=free.pace*ease(.22,.94,free.forward)*(1-.42*free.load-.29*free.grip);
  return {weight,c,s,brisk:free.brisk,
    rise:(.03+.0208*twice+.0152*cross)*(1+.23*free.brisk),
    shift:-.0226*c+.0268*s,
    chest:.164*c+.052*s,
    arc:.107+.02*twice+.0034*cross,
    wave:-.1735*c-.0352*s,
  };
}

function followThrough(hand,shoulder,pelvis,profile,side,jo) {
  const {weight,c,s,brisk,arc,wave}=profile;
  const bend=.634-side*(.071*c+.039*s)+.45*brisk;
  const x=pelvis.position.x+side*(jo?.292:.307)-.011*c+.008*s;
  const z=pelvis.position.z+arc+.039*brisk+side*wave*(1+.16*brisk);
  // Retarget elbow flexion, not absolute hand height. Our vest and belt
  // are shorter than the mannequin's and its own arm span differs again.
  const d2=arm*arm+forearm*forearm+2*arm*forearm*cos(bend);
  const y=shoulder.y-sqrt(max(0,d2-(x-shoulder.x)**2-(z-shoulder.z)**2));
  hand.wrist.lerp(v(x,y,z),weight);
}

function station(job) {
  if(job.control!=null)return v(-5.94+(job.control-1)*.218,1.148,.57);
  if (job.type==='fire') return v(job.target/60-.23,1.113,.522);
  const height = {coolant:.63,thermal:1.48,power:1.16}[job.type];
  return v((job.bay*48+24)/60,height,.23);
}

function workHands(root,tools,p,state,target,pelvis,job) {
  const t = state.progress;
  const slide = job.solution==='Change filter';
  const tool = slide ? null : tools[p.tool];
  const tip = target.clone();
  const board = rot(0,PI-root.rotation.y);
  const q = board.clone();
  const scale = 1/root.scale.x;
  let grip = v(), palm = over, anchor, point = false, curl = .95;
  let brace = v(.139,.056,0);
  let paired = false, rim = false;
  // Offsets from the common service axes to the moving control faces.
  switch (p.tool) {
    case 'Close valve': {
      tip.z=.264;
      q.multiply(rot(0,0,valveStroke(t,state.ratchet).angle));
      grip.set(-.111,0,-.092);
      paired = true;
      break;
    }
    case 'Fit seal': {
      const {z,angle}=collarStroke(t,job.alternate);
      tip.y -= .17;
      tip.z = z;
      // Shorten the throw as the jaws get close to the backing plate.
      q.multiply(rot(0,angle));
      grip.set(-.144,0,-.1);
      palm = rot(PI/2,PI-.56).multiply(rot(-.92));
      brace.set(.082,.072,-.011);
      rim = true;
      break;
    }
    case 'Clear vent':
      if(slide) {
        const travel=ease(.17,.8,t);
        // Both hands ride the same cartridge in panel space (+Z into the rack).
        const tilt=rot(.26*travel);
        const offset=v(0,-.39*travel,-.033-.095*travel);
        const lip=v(0,-.23,-.025).applyQuaternion(tilt).add(offset);
        brace.set(.092,.256,-.013).applyQuaternion(tilt).add(offset);
        tip.y+=lip.y;
        tip.z-=lip.z;
        q.multiply(tilt);
        grip.x=-.028;
        // Pull the shallow lip with the pads; a closed fist goes through the pleats.
        palm=rot(-1.25).multiply(over);
        anchor=v(0,-.129,.076);
        curl=.5;
        break;
      }
      tip.x += .11*cos(t*tau*2);
      tip.y += .12*p.angle;
      q.multiply(rot(0,0,-.22*p.angle));
      grip.set(-.014,0,-.097);
      brace.set(-.023,-.259,.009);
      break;
    case 'Spin up fan':
      tip.z += .017;
      q.multiply(rot(0,0,-.076*p.angle));
      grip.set(0,-.083,-.155);
      palm = rot(0,0,PI/2).multiply(over).multiply(rot(0,0,.25));
      // Plant the free hand on the stationary guard, clear of the driver.
      brace.set(-.023,-.259,.009);
      break;
    case 'Use backup': {
      const a = (job.alternate?-1:1)*(-.85+1.76*ease(.31,.62,t));
      grip.x=-.027;
      tip.y += .05-.072*sin(a);
      tip.z = .181+.072*cos(a);
      q.multiply(rot(-.38*a));
      anchor=paddle;
      curl=.52;
      brace.set(.185,.126,.059);
      break;
    }
    case 'Boot switch':
      tip.x += .187;
      tip.y -= .199;
      tip.z = .2335-.014*(ease(.25,.43,t)-ease(.52,.67,t));
      anchor = v(-.03,-.157,.007);
      point = true;
      brace.set(.164,.086,.059);
      break;
    case 'Isolate rack':
      q.multiply(rot(0,0,PI*.5*ease(.24,.47,t)));
      palm = rot(0,0,-1.44).multiply(rot(.24,0,PI));
      anchor = selector;
      curl = .4;
      brace.set(.19,-.003,-.022);
      break;
    case 'Suppress':
      tip.z = state.grid ? .59-.034*sin(t*PI)**2 : .54-.023*ease(.13,.25,t);
      palm = press;
      anchor = state.grid ? v(0,-.092,.025) : v(0,-.156,.029);
      curl = .11;
      brace.set(.19,state.grid?-.04:-.003,-.022);
      break;
  }
  const center = local(root,tip).addScaledVector(grip.clone().applyQuaternion(q),scale);
  if (tool) {
    if(paired||rim) {
      // Close the glove at the pouch before lifting. Square up short of
      // the fitting so the last (and first returning) motion is axial.
      const draw=ease(pickup,.88,p.reach), lift=4*draw*(1-draw);
      center.lerp(onBone(pelvis,v(-.279,.026,.11)),1-draw);
      center.x-=.067*lift;
      center.y+=(paired?.108:.077)*lift;
      center.addScaledVector(v(0,0,-.064).applyQuaternion(board),scale*draw*(1-ease(.77,1,p.reach)));
      q.slerp(rot(-.08,-.15,-1.45),1-draw);
      tool.visible=p.reach>=pickup;
    } else {
      const draw = ease(.12,.79,p.reach);
      const stowed = pelvis.position.clone().add(v(-.262,.003,.094));
      center.lerp(stowed,1-draw);
      center.y += .087*sin(draw*PI);
      q.slerp(rot(-.48,.09,-.46),1-draw);
      tool.visible = p.reach>.115;
    }
    tool.quaternion.copy(q);
    tool.scale.setScalar(scale);
    tool.position.copy(center).addScaledVector(grip.applyQuaternion(q),-scale);
  }
  const main = grasp(center,q.clone().multiply(palm),anchor,curl,point);
  const rest = local(root,target).addScaledVector(brace.applyQuaternion(board),scale);
  const support = paired
    ? grasp(onBone(tool,v(.111,0,-.092)),q.clone().multiply(over))
    : rim ? grasp(rest,board.multiply(rot(0,0,-.86)).multiply(over),handle,.86)
    : grasp(rest,board.multiply(rot(0,0,-.71)).multiply(press),v(0,-.153,.03),.16);
  return {hands:[main,support],tip};
}

// Load the shoulder before the detent and let it settle beyond centre. Use
// mechanism travel, not a clock, so a paused manual stroke stays under load.
function resistance(tool,t,angle,ratchet) {
  switch(tool) {
    case 'Close valve': return valveStroke(t,ratchet).effort;
    case 'Use backup': return ease(.15,.38,t)-1.32*ease(.46,.62,t)+.32*ease(.62,.78,t);
    case 'Isolate rack': return ease(.13,.29,t)-1.24*ease(.35,.48,t)+.24*ease(.48,.64,t);
    case 'Boot switch': return ease(.24,.43,t)-ease(.52,.67,t);
    case 'Suppress': return ease(.13,.25,t)-ease(.42,.66,t);
    default: return angle;
  }
}

// Poles are in panel space. Let the watch elbow drop clear of the working
// wrist, then roll the opposite elbow out as the hand turns the selector.
function workPole(s,tool,t,force,alternate) {
  if(tool==='Close valve')return s<0 ? v(-1.04,-.68-.24*force,-.4) : v(.68,-1.12+.19*force,-.73);
  if(tool==='Fit seal')return s<0 ? v(-1.02+.26*force,-.81,-.52) : v(.72,-1.03,-.68);
  if(tool==='Use backup'||tool==='Boot switch') {
    if(s>0)return v(.47,-1.26-.22*force,-.72);
    const transfer=ease(.31,.62,t);
    const pull=tool==='Boot switch'?1:alternate?1-transfer:transfer;
    return v(-.55-.39*pull,-.64-.48*pull,-1+.16*pull);
  }
  if(tool==='Isolate rack') {
    const twist=ease(.24,.47,t);
    if(s<0)return v(-.12-1.08*twist,-1.24+.72*twist,-.34-.28*force);
  }
  if(s>0)return v(.42,-1.1,-.82);
  return v(-.18,-.64,-1);
}

function blendHand(hand,other,weight) {
  hand.wrist.lerp(other.wrist,weight);
  hand.q.slerp(other.q,weight);
  hand.curl = lerp(hand.curl,other.curl,weight);
  hand.point = lerp(hand.point,other.point?1:0,weight);
  if(other.anchor)hand.anchor.lerp(other.anchor,weight);
  hand.wrap=lerp(hand.wrap,other.anchor===handle||other.anchor===paddle?1:0,weight);
}

const down=v(0,-1);
function articulate(limb,hand,shoulder,reach,work,service) {
  const {s} = limb;
  const pole=v(s*(.19+reach*.32),-.79,-.92);
  if(work)pole.lerp(work,service);
  // Extend the lower link to the grip to predict the elbow. Swing the palm
  // around its anchor, not around the wrist: a moving finger or handle stays
  // on its original world-space path as the arm lines up behind it.
  const {anchor}=hand;
  const center=anchor.clone().applyQuaternion(hand.q).add(hand.wrist);
  const {joint}=jointAt(shoulder,center,pole.clone(),arm,forearm+.9*anchor.length());
  const approach=center.clone().sub(joint).normalize();
  const forward=down.clone().applyQuaternion(hand.q);
  const angle=forward.angleTo(approach);
  const limit=lerp(.71,hand.selector?.76:.42,service);
  let cant=0;
  if(angle>limit) {
    const swing=new T.Quaternion().setFromUnitVectors(forward,approach);
    const wrap=ease(.32,.97,hand.wrap);
    const across=wrap && v(1).applyQuaternion(hand.q);
    hand.q.premultiply(swing.slerp(new T.Quaternion(),limit/angle));
    if(across) {
      // Keep the shaft across the palm. Let it lie diagonally, but not
      // steeply enough to emerge through the side of the glove.
      across.applyQuaternion(swing.copy(hand.q).invert());
      const roll=-atan2(across.z,across.x);
      const rake=Math.asin(clamp(across.y,-1,1));
      const diagonal=lerp(.61,.36,service);
      cant=clamp(rake,-diagonal,diagonal);
      hand.q.multiply(rot(0,roll*wrap,(rake-cant)*wrap));
      cant*=wrap*.36;
    }
    hand.wrist.copy(center).sub(anchor.applyQuaternion(hand.q));
  }
  // The last few centimetres come from the shoulder blade. Beyond that
  // yield at the wrist rather than scaling the arm to an unreachable prop.
  const line=hand.wrist.clone().sub(shoulder),length=line.length();
  if(length>.515) {
    const slide=.042*ease(.515,.585,length);
    shoulder.addScaledVector(line,slide/length);
    const extra=length-slide-(arm+forearm-.015);
    if(extra>0)hand.wrist.addScaledVector(line,(.01*(1-Math.exp(-100*extra))-extra)/length);
  } else if(length<.11) {
    hand.wrist.copy(shoulder).addScaledVector(length?line.normalize():down,.11);
  }
  solve(limb,shoulder,hand.wrist,pole,arm,forearm);
  limb.hand.position.copy(hand.wrist);
  limb.hand.quaternion.copy(hand.q);
  limb.seal(limb.hand,limb.lower,limb.forearms[0].visible);
  // The shaft needs space under the first joint. Close the fingertips
  // more than the knuckles, leaving the index just ahead of the others.
  const shaft=hand.paddle?0:hand.wrap;
  limb.groups.forEach(([base,tip],i)=>{
    const fold = hand.curl*(i===0 ? (1-hand.point)*(1-.09*hand.wrap) : 1);
    base.rotation.set(-lerp(1.01,.7,shaft)*fold,0,cant,'ZXY');
    tip.rotation.x = -lerp(1.42,1.28,shaft)*fold;
  });
  // Oppose the fingertips under the bar, opening wider for the broad
  // paddle and the selector rather than disappearing into either grip.
  const opposition=hand.selector?1.12:hand.paddle?.99:.71;
  const cup=hand.selector?service:hand.wrap;
  limb.thumb.rotation.set(-lerp(.35*hand.curl,opposition,cup),
    -s*lerp(.57*hand.curl,.42,cup),-s*lerp(.31*hand.curl,.22,cup));
}

function technician(scene) {
  const root = group(scene,'Technician');
  const pelvis = part(root,'Utility belt',belt);
  const torso=new T.Mesh(vestGeometry??=vest(),surface);
  torso.name='High visibility vest';
  torso.castShadow=torso.receiveShadow=true;
  root.add(torso);
  part(torso,'Neck',p=>{
    const neck=[[.509,.069,.066,.009,.61],[.544,.056,.059,.012,.88],
      [.565,.052,.056,.015,.83],[.591,.055,.057,.018,.69],[.628,.06,.059,.022,.6]];
    p.panel([0xe19f74,6],neck.map(([y,w,d,z,shade])=>samples(16,i=>{
      const a=i*tau/16;
      const tendon=.004*falloff(Math.abs(turn(a))-.52-9*(y-.54),.32);
      return [(w+tendon)*sin(a),y,z+(d+tendon)*cos(a),shade];
    })),true);
  },false);
  return {root,pelvis,torso,head:head(root),legs:sides.map(s=>leg(root,s)),
    arms:sides.map(s=>sleeve(root,s)),tools:equipment(root)};
}

export function createRig(scene,recorded=false) {
  const {root,pelvis,torso,head,legs,arms,tools} = technician(scene);
  const cloth=torso.morphTargetInfluences, across=new T.Quaternion(), sleeveAxis=v();
  const visor=v();
  if(recorded)root.name='Relay lead';
  const bodyLayer=recorded?7:5;
  head.node.traverse(node=>node.layers.set(bodyLayer));
  torso.layers.set(bodyLayer);
  for (const limb of arms) limb.upper.layers.set(bodyLayer);
  torso.getObjectByName('Neck').layers.set(bodyLayer);
  const trolley = recorded?{wheels:[]}:cart(scene);
  const kit = recorded?{visible:false}:part(root,'Service case',fieldKit);
  const contact = shade(scene,recorded);
  const footing = createFooting();
  let previousTime, approach = 0, lowering = 0, speed = 0, load = 0, check = 0;
  let yaw = 0, grip = 0;
  let plan, stance, rising, resume;

  // Replay drives this same skeleton. Keep the live solver, including
  // the starting footprint of a half-finished pivot, outside the scrub.
  function suspend() {
    const saved={previousTime,approach,lowering,speed,load,check,yaw,grip,plan,
      stance:stance&&{...stance}};
    const position=root.position.clone(), eyes=head.regard.clone(), pivot=head.pivot.rotation.clone();
    const boots=legs.map(({plant,from,angle,lift,pitch,startAngle,startLift,startPitch})=>
      ({plant:plant.clone(),from:from.clone(),angle,lift,pitch,startAngle,startLift,startPitch}));
    const wheels=trolley.wheels.map(({fork,wheel})=>[fork.rotation.y,wheel.rotation.x]);
    return ()=>{
      ({previousTime,approach,lowering,speed,load,check,yaw,grip,plan,stance}=saved);
      root.position.copy(position);
      head.regard.copy(eyes);
      head.pivot.rotation.copy(pivot);
      legs.forEach((leg,i)=>Object.assign(leg,boots[i]));
      trolley.wheels.forEach(({fork,wheel},i)=>{
        [fork.rotation.y,wheel.rotation.x]=wheels[i];
      });
    };
  }

  function update(state,job,time,dt,other=state.partner) {
    if(state.replaying)resume??=suspend();
    else if(resume) {
      resume();
      resume=null;
    }
    const p = pose(state,job);
    if(state.aisle&&state.hero?.free) {
      p.tool=null;
      p.reach=p.lean=0;
    }
    const jo = !!p.ponytail;
    const service = state.phase==='repair' || !!p.tool;
    const coolant = job.type==='coolant';
    const heavy = !recorded && !state.aisle && state.route==='foot' && (!!state.plant || ['power','thermal'].includes(job.type));
    const x = state.player/60, z = state.lane/60;
    const target = station(job);
    const reduced = state.reduced;
    const reset = previousTime==null || time<previousTime || reduced ||
      hypot(x-root.position.x,z-root.position.z)>1.25;
    dt = previousTime===time && !(reduced && state.hero?.free) ? 0 : clamp(dt,0,state.grid?.067:.1);
    previousTime = time;
    if (reduced) time = 0;
    const smooth = (old,value,rate) => reset ? value : lerp(old,value,1-Math.exp(-dt*rate));
    const move = (old,value,rate) => reset ? value : old+clamp(value-old,-rate*dt,rate*dt);
    root.scale.setScalar(jo?1:1.066);
    const gait = !state.hero?.free && p.walk && state.gait;
    if (!gait) plan=null;
    else if (reset || plan?.path!==gait.path) {
      const idle=job.target<gait.path.legs[0].u ? -.91 : 1.19;
      plan=planWalk(gait.path,legs,root.scale.x,reset ? idle : yaw,reset);
    }
    const walk = state.hero?.free ? {center:v(x,0,z),yaw:state.hero.bodyYaw} : plan?.frame(gait.time,gait.d);
    // Only the primary rig owns the trolley mesh, caster angles and shadows.
    // A live second technician grips that same bar without steering it twice.
    const cartHero=recorded&&other?.hero?.cartYaw!=null?other.hero:state.hero;
    const cartYaw = recorded?cartHero?.cartYaw??0:steer(trolley,p,state,walk,reset,contact,dt);
    const free = footing(state,dt,root.scale.x,legs,heavy,trolley.wheels);
    const heading = walk?.heading ?? state.heading ?? (state.away?-PI/2:PI/2);
    const workZ = job.type==='fire' ? 1.01 : .58;
    const idleYaw = job.target<state.player ? -.91 : 1.19;
    const stanceYaw = state.grid? -2.78 : atan2(target.x-x,target.z-workZ)+.12;
    const facing = walk?.yaw ?? (p.push ? cartYaw : p.walk ? heading : service ? stanceYaw : idleYaw);
    const arriving = p.tool&&!state.aisle ? ease(0,.18,state.progress) : 0;
    const delta = turn(facing-yaw);
    const key = walk ? null : [x,service,jo,facing].join(':');
    if (walk) stance=null;
    else if (reset || key!==stance?.key) {
      legs.forEach(startStep);
      const pivot=!state.grid && !reset && Math.abs(delta)>1.7;
      stance={key,angle:yaw+delta,rotation:reset ? 0 : delta,lead:pivot || delta>=0 ? 1 : -1,
        origin:root.position.clone(),target:v(x,0,service?workZ:z),kneel:service&&coolant,
        pivot,grid:!!state.grid,elapsed:reset || p.walk ? 1 : 0};
    }
    const settle=stance?.pivot ? .75 : .56;
    if (stance) stance.elapsed=max(stance.elapsed+dt,state.grid ? 0 : arriving*settle);
    // A manual drive can wait at either limit; don't start stowing at .8.
    if(p.tool==='Fit seal'||p.tool==='Close valve')p.reach=min(1,state.progress/.16,(1-state.progress)/.13);
    // Field work can begin partway through an interrupted stroke. Its input
    // moves the mechanism immediately, but isn't a clock for the kneel. Let
    // the tool come out of (and back into) the pouch on the operator's time.
    let stroke=state;
    if(state.aisle&&(p.tool||state.toolPose)) {
      let held=state.toolPose;
      if(!state.replaying) {
        const draw=p.tool?ease(.21,settle+.11,stance.elapsed):move(held.draw,0,5);
        const action=p.tool?{tool:p.tool,reach:p.reach,angle:p.angle,lean:p.lean,progress:state.progress,ratchet:state.ratchet}:held;
        held=state.toolPose=draw||p.tool?Object.freeze({...action,draw}):null;
      }
      if(held){
        stroke=held;
        p.tool=held.tool;
        p.angle=held.angle;
        p.reach=held.reach*held.draw;
        p.lean=held.lean*held.draw;
      }
    }
    const tool=state.grid?null:p.tool;
    const pulling=tool==='Fit seal'||tool==='Close valve';
    const reach=ease(0,1,p.reach);
    approach = free ? 0 : max(arriving,move(approach,+service,state.grid ? 2.27 : 1/settle));
    lowering = free ? 0 : max(coolant?arriving:0,move(lowering,+(service&&coolant),state.grid ? 1.72 : 1/(settle+.1)));
    let kneel = ease(.1,1,lowering);
    const oldYaw=yaw;
    if (free) yaw=facing;
    else if (walk || reset) yaw+=delta;
    else if (state.grid || p.walk) yaw+=delta*(1-(1-arriving)*Math.exp(-dt*12));
    else yaw=stance.angle-stance.rotation*(1-max(arriving,ease(0,settle,stance.elapsed)));
    const steering=free?.spin ?? (state.grid ? delta : dt && !reset ? (yaw-oldYaw)/(4*dt) : 0);
    const velocity = free?.pace ?? (p.walk ? state.speed??1 : 0);
    const acceleration = free?.drive ?? (gait ? clamp(gait.acceleration/3,-1,1) : velocity-speed);
    const forward = free?.forward ?? (walk ? cos(heading-yaw) : 1);
    const side = free ? free.side*velocity : 0;
    const brace = free ? Math.abs(side)+.5*Math.abs(steering) : 0;
    speed = gait ? velocity : smooth(speed,velocity,9);
    grip = free?.grip ?? (gait && p.push ? (plan.take ? ease(-.16,.1,gait.time-plan.take) : ease(.04,.4,gait.time))
      : move(grip,+p.push,p.push?5:7));
    load = free?.load ?? (gait && heavy ? ease(0,.36,gait.time) : move(load,+(heavy&&p.walk),3.8));
    const idle = !p.walk && !p.tool && state.phase!=='lost';
    const beat = (time+(state.aisle&&!jo?1.16:0))%8.7;
    // Trace is projected on the equipment. In the helmet don't volunteer
    // a watch check, or hold a forearm across the other operator's work.
    const helmet=free&&!recorded&&state.visor&&!state.hero.command;
    let observing=0;
    if(free&&!recorded&&state.aisle&&other?.hero&&
      (other.phase==='work'||other.contactGrip||other.servicePose||other.hero.pushing)) {
      const [u,w]=operatorPosition(other);
      observing=1-ease(3,4.25,hypot(u-x,w-z));
    }
    const look = helmet?0:(1-observing)*ease(2.4,3,beat)*(1-ease(4.08,4.69,beat));
    let wrist=state.scan?lerp(helmet?.58:1,.29,observing):look;
    const choosing=!recorded && !reduced && !p.walk && state.phase==='route';
    if(free) {
      // Rest may already be fully settled on dispatch. Record the reach
      // alongside the footing so seeking never restarts the gesture.
      if(!recorded && !state.replaying && (choosing || state.routeCheck))
        state.routeCheck=move(state.routeCheck??0,+choosing,4);
      if(state.aisle&&!recorded) {
        if(!state.replaying)state.wristLift=move(state.wristLift??0,wrist,5);
        wrist=state.wristLift??wrist;
      }
      check=max(wrist,recorded?0:state.routeCheck??0)*ease(.16,1,free.rest);
    } else check=move(check,idle ? (state.scan||choosing?1:look) : 0,5);
    const breathing = sin(3.05*time)+.22*sin(6.1*time-.32);
    const cycle = free ? (free.beat-.52)*PI : p.cycle;
    const swing = free?.swing ?? sin(cycle)*velocity*(plan?.first??1);
    const shock = reduced ? 0 : (state.shock??0)*sin((state.shock??0)*PI*2);
    const shift = .012*sin(time*1.46)*(1-kneel)*(1-velocity);
    if (walk) root.position.copy(walk.center);
    else root.position.set(x,0,lerp(z,workZ,ease(0,1,approach)));
    if (stance) for(const f of legs)restFoot(f,root,stance);
    let weight=service?1:0;
    if (!state.replaying) {
      if(!free||reset||!state.servicePose)rising=null;
      else {
        rising??={from:state.servicePose,start:time-dt};
        const {from}=rising;
        const age=(time-rising.start)/lerp(.5,riseTime,from[3]);
        if(age>=1)rising=null;
        else {
          const t=ease(.23*from[3],1,age);
          weight=1-t;
          root.position.x=lerp(from[0],x,t);
          root.position.z=lerp(from[1],z,t);
          yaw=from[2]+turn(yaw-from[2])*t;
          kneel=from[3]*(1-ease(.055,.82,age));
          load=lerp(from[4],load,t);
          check=lerp(from[5],check,t);
          leaveFixture(legs,from,age);
        }
      }
    } else if(state.servicePose) {
      const frame=state.servicePose;
      root.position.set(frame[0],0,frame[1]);
      [,,yaw,kneel,load,check,weight]=frame;
      legs.forEach((f,i)=>{
        const k=7+i*5;
        f.plant.set(frame[k],0,frame[k+1]);
        f.angle=frame[k+2];
        f.lift=frame[k+3];
        f.pitch=frame[k+4];
      });
    }
    root.rotation.y = yaw;
    const fixture=fixturePose(root,state,move);
    if(fixture)check*=1-fixture.look;
    if(!state.replaying && state.hero) {
      state.servicePose=(service||rising)&&!reduced?saveStance(root,legs,kneel,load,check,weight):null;
    }

    for (const f of legs) {
      if (plan) walkFoot(f,root,plan,gait.beat,velocity);
      footContact(f,root,contact);
    }
    const profile=free&&strideProfile(free);
    const cargo=grip*min(1,(state.hero?.cargo??0)/3);
    const imbalance=load-(free?.second??0);
    let bob = free ? .01*velocity+.02*Math.abs(side)+(1-weight)*(.041+.023*side*side)*
      ease(.25,.69,legs[0].plant.distanceTo(legs[1].plant)/root.scale.x)
      : velocity*(.015+.018*(1-cos(2*cycle))+.017*(1-forward*forward));
    if(profile)bob=lerp(bob,profile.rise,profile.weight)+.014*cargo;
    const transfer = free?.transfer ?? cos(cycle)*velocity*(plan?.first??1);
    const support = state.grid ? 0 : .27*(walk?weight:1)*(legs[0].lift-legs[1].lift);
    const force=resistance(tool,stroke.progress,p.angle,stroke.ratchet);
    const effortShift=reach*(reduced?0:sin(stroke.progress*tau*1.5));
    const braceWeight=!tool||reduced?0:reach*ease(.04,.27,stroke.progress)*(1-ease(.65,.93,stroke.progress));
    const leanIn=pulling?-.048:tool==='Clear vent'&&job.alternate?-.056:.041;
    const shiftLoad=braceWeight*(pulling?.037:.032*force);
    const shiftWeight=-(.033+.017*Math.abs(side))*transfer;
    const sway=profile?lerp(shiftWeight,profile.shift,profile.weight):shiftWeight;
    const swayX = shift+sway+.016*imbalance+support+.013*effortShift;
    pelvis.position.set(swayX+shiftLoad,lerp(.905-bob,.481,kneel)-.007*Math.abs(effortShift)+(pulling?.014:-.021)*braceWeight,
      kneelingHip*kneel-.019*load-.032*grip+.011*effortShift+leanIn*braceWeight);
    if(fixture)pelvis.position.add(v(fixture.across,-fixture.low,fixture.depth));
    pelvis.rotation.set(0,-.098*swing*(free ? 1 : forward),.022*transfer);
    const sockets = legs.map(({s})=>onBone(pelvis,v(s*.094,0,0)));
    // When the stick reverses midway through a fast pivot the old planted
    // foot can end up across the body. Stay over it until the other lands.
    if(free&&!weight)for(const [i,f] of legs.entries()) {
      const dx=f.ankle.x-sockets[i].x,dz=f.ankle.z-sockets[i].z;
      const distance=hypot(dx,dz);
      if(distance<=.45)continue;
      const toward=v(dx,0,dz).multiplyScalar(min(.125,distance-.45)/distance);
      pelvis.position.add(toward);
      for(const hip of sockets)hip.add(toward);
    }
    // Lower the pelvis before extending a leg beyond its real length.
    let drop = walk ? -.035 : 0;
    legs.forEach(({ankle},i)=>{
      const d = sockets[i].clone().sub(ankle);
      const span = (thigh+shin-.004)**2-d.x*d.x-d.z*d.z;
      drop = max(drop,d.y-sqrt(max(.01,span)));
    });
    // Round off the extension limit while retaining enough knee flexion.
    if (walk && drop<.035) drop=(drop+.035)**2/.14;
    // The back knee is a third support during a valve stroke. Solve the hip
    // height against the outside of its pad, not the centre of the hinge.
    if(kneel>.7&&legs[0].pitch>1.1) {
      const hip=sockets[0].clone();
      for(let i=0;i<2;i++) {
        const {joint}=jointAt(hip,legs[0].ankle,v(-.086,0,1),thigh,shin);
        hip.y-=joint.y-.0978;
      }
      drop=max(drop,(sockets[0].y-hip.y)*ease(.7,1,kneel)*ease(1.1,1.37,legs[0].pitch));
    }
    drop = min(.12,drop);
    pelvis.position.y -= drop;
    legs.forEach((f,i)=>{
      sockets[i].y -= drop;
      const open=walk ? .14*Math.abs(sin(f.angle-yaw))+.11*Math.abs(side) : 0;
      solve(f,sockets[i],f.ankle,v(f.s*(.086+open),0,1),thigh,shin);
    });
    // Project the pad and follow the low end of the shin as it loads.
    const {lower,padCenter} = legs[0];
    const pad = world(root,onBone(lower,v().fromBufferAttribute(lower.geometry.attributes.position,padCenter)));
    const cuff = world(root,legs[0].ankle);
    const bearing = atan2(cuff.x-pad.x,cuff.z-pad.z);
    const spread = root.scale.x*(1-ease(.04,.2,pad.y));
    pad.lerp(cuff,.16);
    contact(7,pad.x,pad.z,.33*spread,.54*spread,bearing);

    const effort = reach*(state.precision?.009:.021)*force;
    const feed=tool==='Use backup'||tool==='Boot switch';
    const consoleWork=tool==='Isolate rack'||tool==='Suppress';
    const slide=tool==='Clear vent' && job.solution==='Change filter';
    const draw=slide?reach*ease(.17,.8,stroke.progress):0;
    const far=tool==='Clear vent' && !slide ? reach*(.5-.5*cos(stroke.progress*tau*2)) : 0;
    const torque=pulling&&!reduced?reach*force:0;
    const shoulderDrive=reach*(feed?.067+.048*force:consoleWork?.049+.05*force:pulling?.03:0);
    const view = free ? (1-weight)*clamp(turn(PI-state.hero.yaw-yaw),-1,1) : 0;
    const drive = free ? (.055+.058*grip)*velocity*forward+.081*acceleration
      : (.055*velocity+.081*acceleration)*forward;
    // Turn the loaded shoulder out of a passing colleague's path. Both
    // bodies respond, but the lead's recorded contacts stay on their marks.
    let tuck=0;
    if(free&&other?.hero&&!reduced&&!weight) {
      const [u,v]=operatorPosition(other);
      const range=hypot(u-x,v-z);
      const side=(u-x)*cos(yaw)-(v-z)*sin(yaw);
      tuck=clamp(side/.39,-1,1)*(1-ease(.64,1.18,range))*ease(0,.64,velocity+(other.speed??0));
    }
    const lean = .024+drive+.038*load+.18*kneel+.107*grip+shoulderDrive+.098*far+.175*draw+(fixture?.lean??0)+
      .096*cargo+.044*(free?.brisk??0)+
      (p.push ? 0 : p.lean*PI/180*.82)+check*.066+effort-.093*shock+(state.phase==='lost'?.21:0);
    torso.position.copy(pelvis.position);
    torso.scale.set(jo?1:1.093,1+.006*breathing,1+.012*breathing);
    const chest=profile?lerp(.126*swing,profile.chest,profile.weight):.126*swing;
    torso.rotation.set(lean,(chest+.19*view)*(1-grip)-.13*reach+.14*check+.26*draw+.17*far+.29*tuck,
      .014*sin(time*1.46)+.055*imbalance+.021*swing+effort+.053*torque-.052*side-.075*(free?.bank??0)
      +.055*draw-.097*far+.076*tuck,'YXZ');
    if(fixture)torso.rotation.y=lerp(torso.rotation.y,0,fixture.set)+fixture.turn;
    cloth[0]=lean/vestLean;
    cloth[1]=(torso.rotation.y-pelvis.rotation.y)/vestTurn;
    cloth[2]=(torso.rotation.z-pelvis.rotation.z)/vestRoll;
    cloth[3]=reduced?0:breathing;
    across.copy(torso.quaternion).invert();
    head.node.position.copy(onBone(torso,v(0,.64,.034)));
    head.node.scale.x = jo ? 1 : 1.049;
    const focus = local(root,target).sub(head.node.position);
    const attention = service && !state.grid ? ease(0,.24,stance.elapsed) : 1;
    const gaze = free ? .78*view : service ? attention*clamp(atan2(focus.x,focus.z),-.61,.61)
      : p.walk ? .73*sin(heading-yaw)*velocity : .13*sin(time*1.4);
    const dip = free ? lerp(clamp(-state.hero.pitch,-.43,.62),.34,weight) :
      service ? lerp(.053+grip*.103,clamp(atan2(-focus.y,hypot(focus.x,focus.z))*.63,-.32,.55),attention)
      : p.walk ? .053+grip*.103 : state.phase==='lost' ? .48 : .026;
    head.node.rotation.set(lerp(dip,.54,check)+.016*breathing-.06*shock,
      lerp(gaze,.17,check)+.021*sin(2.2*time),-.036*imbalance+.017*swing,'YXZ');
    const response=free ? (_,value)=>value : smooth;
    if (free) focus.set(sin(view),-sin(dip),cos(view));
    if(fixture) {
      const aim=fixture.aim.clone().sub(head.node.position);
      const pitch=clamp(atan2(-aim.y,hypot(aim.x,aim.z))*.72,-.46,.81);
      head.node.rotation.x=lerp(head.node.rotation.x,pitch,fixture.look);
      head.node.rotation.y=lerp(head.node.rotation.y,clamp(atan2(aim.x,aim.z),-.8,.8),fixture.look);
      focus.lerp(aim,fixture.look);
    }
    attend(head,focus,beat,p.walk,state.progress??0,service,check,reduced,response);
    expression(head,state,job,time,target,check,other);
    if(fixture&&!reduced) {
      const side=turn(atan2(focus.x,focus.z)-head.node.rotation.y);
      const rise=atan2(focus.y,hypot(focus.x,focus.z))+head.node.rotation.x;
      head.regard.x=lerp(head.regard.x,.01*clamp(side,-.31,.31),fixture.look);
      head.regard.y=lerp(head.regard.y,.01*clamp(rise,-.16,.13),fixture.look);
    }
    head.faces[0].visible = !jo;
    head.faces[1].visible = head.tail.visible = jo;
    head.drape(torso,state,time,dt,reset);
    visor.copy(world(root,onBone(head.node,visorSeat.clone())));

    for (const tool of Object.values(tools)) tool.visible = false;
    const operation = p.tool && workHands(root,tools,p,stroke,target,pelvis,job);
    const work = operation?.hands;
    const board = work && rot(0,PI-root.rotation.y);
    kit.visible = heavy && (free ? load>0 : p.walk || service || state.phase==='clear');
    // Place the watch arm first so the pointing finger can find its dial.
    for(let i=arms.length-1;i>=0;i--) {
      const limb=arms[i];
      const {s} = limb;
      limb.elbow.scale.y = jo ? .9 : 1;
      limb.forearms[0].visible = !jo;
      limb.forearms[1].visible = jo;
      const set=tool==='Fit seal' ? (s<0?.026:.056)*reach : s<0 ? .033*far+.012*draw+.012*torque
        : feed||consoleWork||tool==='Close valve' ? .024*reach : 0;
      const shoulder = onBone(torso,v(s*.187,.447-set*.37,.006+set));
      const wave = -s*(.196*swing+(free ? .056*steering : 0));
      // Kneeling, the tool hand waits over the pouch and the other rests forward.
      const restZ=.098+wave+(s<0?.022:.184)*kneel+.046*brace;
      const hand = {
        wrist:pelvis.position.clone().add(v(s*((jo?.267:.282)+.043*brace),
          -.049+.074*Math.abs(swing)+.109*kneel+.075*brace,restZ)),
        q:rot(-.08-.6*wave,-s*1.36,s*.092),curl:.26+.06*sin(time*1.32+s),point:0,anchor:v(),wrap:0,
      };
      if(profile?.weight)followThrough(hand,shoulder,pelvis,profile,s,jo);
      if (free) hand.wrist.sub(shoulder).clampLength(0,arm+forearm-.012).add(shoulder);
      let glance=helmet&&s<0?0:check;
      if(limb.scanner) {
        limb.scanner.update(state,job,time);
        // With the case occupying the other hand, only this wrist can rise.
        if(free&&reduced)glance=state.scan&&!free.grip&&free.pace<.01?wrist:0;
        else if(free&&free.load&&!free.grip)
          glance=max(check,free.load*wrist*(1-ease(.01,.35,free.pace)));
        if(free)glance*=(1-free.second)*(1-(fixture?.look??0));
      }
      if (glance) {
        const scan = s>0 ? {wrist:pelvis.position.clone().add(free?v(.018,.48,.458):v(.033,.314,.297)),
          q:rot(PI/2,PI/2),curl:.29}
          : grasp(arms[1].scanner.button(),rot(PI*.46,-PI/2),
            v(-.03,-.157,.007),.71,true);
        blendHand(hand,scan,ease(0,1,glance));
      }
      if (kit.visible && s<0) {
        const close=max(0,-tuck);
        kit.position.copy(pelvis.position).add(v(-.368+.073*close,-.116+.046*close,.038+wave*.24+.17*close));
        kit.position.lerp(v(-.49,.346,-.13),1-ease(0,1,load));
        kit.rotation.set(.11*wave*load,.09*load,-.05*load);
        blendHand(hand,grasp(kit.position,kit.quaternion.clone().multiply(rot(0,PI/2))),load);
        if (load<1) hand.wrist.sub(shoulder).clampLength(0,arm+forearm-.004).add(shoulder);
      }
      const carried=free&&state.carrying?(i?free.second:load):0;
      if(carried) {
        // The parcel in field-fixtures has its centre 752 mm above the
        // floor. Settle the palm on the taped lid, not on a swinging hip.
        const lid=v(s*.324,.848,.199).divideScalar(root.scale.x);
        blendHand(hand,grasp(lid,over,handle,.36),ease(0,1,carried));
        hand.wrap=0;
      }
      if (grip) {
        const center = v(s*.155,gripHeight,gripZ).applyAxisAngle(up,cartYaw);
        center.add(recorded?v(cartHero.cartX,0,cartHero.cartZ):trolley.frame.position);
        const q = rot(0,cartYaw-yaw).multiply(over);
        blendHand(hand,grasp(local(root,center),q),s<0?ease(.16,1,grip):ease(0,.84,grip));
      }
      if(fixture) {
        const at=fixture.targets[i],w=fixture.weight;
        if(at) {
          const curl=lerp(.18,.94,ease(.48,.94,w));
          blendHand(hand,grasp(at,fixture.palm,handle,curl),w);
          hand.wrist.addScaledVector(v(s*.043,.077,-.042),4*w*(1-w));
          shoulder.z+=.022*fixture.set;
        } else hand.wrist.addScaledVector(v(.028*s,.057,.113),w);
      }
      if (work) {
        const carried=i===0&&tools[p.tool]&&!slide;
        const weight=ease(0,carried?(pulling?pickup:.38):i===0?.79:.71,p.reach);
        blendHand(hand,work[i],weight);
        hand.selector=work[i].anchor===selector;
        hand.paddle=work[i].anchor===paddle;
        if(!carried && weight<1) {
          const arc=4*weight*(1-weight);
          const clearance=slide&&i===0?.24*weight*weight:.076;
          hand.wrist.add(v(s*.036,.048,-clearance).applyQuaternion(board).multiplyScalar(arc));
          hand.curl-=.18*arc;
        }
      }
      const pole=work?workPole(s,tool,stroke.progress,force,job.alternate).applyQuaternion(board)
        :fixture&&v(s*.68,-1,-.57);
      const holding=max(reach,fixture?.weight??0);
      articulate(limb,hand,shoulder,max(holding,grip,glance,carried),pole,holding);
      // The solved upper arm pulls its own strap, including during seeks.
      sleeveAxis.subVectors(limb.lower.position,shoulder).applyQuaternion(across);
      cloth[4+i]=ease(.035,.47,sleeveAxis.z+.83*(sleeveAxis.y+arm));
    }
    return operation?.tip;
  }
  return {update,visor,valveKey:tools['Close valve'],spanner:tools['Fit seal']};
}

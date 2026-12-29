import {
  BoxGeometry, Data3DTexture, LinearFilter, MathUtils, Mesh, RepeatWrapping, ShaderMaterial, Vector2,
} from 'three';
import { seeded } from './fabrication.mjs';

// A single field in rack space. The fuel, rising products and two descending
// jets share a ray, so their ordering also works from the aisle and the mirror.
function eddies() {
  const random=seeded(977);
  const size=32;
  const grid=new Uint8Array(size**3*4);
  for(let i=0;i<grid.length;i++)grid[i]=random()*256;
  const texture=new Data3DTexture(grid,size,size,size);
  texture.wrapS=texture.wrapT=texture.wrapR=RepeatWrapping;
  texture.magFilter=texture.minFilter=LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export function fireOutput(isolation,release,pressure,t) {
  const open=1-.32*MathUtils.smoothstep(isolation,.34,.52);
  const cooling=1-MathUtils.smoothstep(release,.33,.71);
  const heat=open*cooling;
  const surge=.086*Math.sin(t*7.4)+.053*Math.sin(t*13.6+.44)+.037*Math.cos(t*21.1);
  const flux=heat*(1+pressure*.43)*(1+surge);
  return {heat,flux};
}

const integrate=`
  varying vec3 entry;
  varying vec3 sight;
  uniform highp sampler3D eddy;
  uniform sampler2D solid;
  uniform bool resolveDepth;
  uniform vec2 viewport,clip;
  uniform float clock, heat, flux, release;
  const vec3 low=vec3(-1.07,.012,.087),high=vec3(1.07,3.907,1.48);

  vec4 noiseAt(vec3 q) {
    return textureLod(eddy,q/32.,0.)-.5;
  }

  void main() {
    vec3 ray=normalize(sight);
    vec3 outside=mix(low,high,step(vec3(0.),ray));
    vec3 toPlane=abs(outside-entry)/max(abs(ray),vec3(.00001));
    float path=min(min(toPlane.x,toPlane.y),toPlane.z);
    if(resolveDepth) {
      float d=texture2D(solid,gl_FragCoord.xy/viewport).x;
      float stopAt=clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
      float forward=-(mat3(viewMatrix)*ray).z;
      path=min(path,stopAt/max(.0001,forward)-length(sight));
      if(path<.001)discard;
    }
    int count=resolveDepth?STEPS:16;
    float stepLength=path/float(count);
    vec3 delta=ray*stepLength;
    vec3 sampleAt=entry+delta*.5;
    float transmission=1.;
    vec3 light=vec3(0.);
    float lengthScale=.58+.47*sqrt(flux);
    float drift=clock*1.07;
    for(int i=0;i<count;i++) {
      vec3 p=sampleAt;
      sampleAt+=delta;
      float h=p.y-.535;
      float rising=max(h,0.);
      float smokeHeight=smoothstep(.52,2.6,h);
      vec2 offset=p.xz-vec2(.038*rising+.16*smokeHeight,.214+.124*rising);
      float envelope=.55+.16*rising;
      if(release<.21 && (h<-.11 || dot(offset,offset)>envelope*envelope))continue;
      float extinction=0.;
      vec3 source=vec3(0.);
      if(h>-.11 && (heat>.001 || h>.41)) {
        // Carry coherent eddies up the column. Shear the hotter core past the
        // slower edges, then fold the fine field through the larger one.
        vec3 q=vec3(offset.x,h-drift,offset.y);
        vec4 turn=noiseAt(q*vec3(4.7,3.1,3.74)+vec3(clock*.48,0.,0.));
        q.xz+=turn.xy*(.16+.35*min(1.4,rising));
        vec4 ripple=noiseAt(q*vec3(12.6,6.7,7.4)+turn.zwx*.87+vec3(0.,-.75*clock,0.));
        q.xz+=ripple.xy*(.094+.077*rising);
        vec4 swirl=noiseAt(q*vec3(29.,13.,15.)+ripple.xzy*1.7);
        float curl=swirl.a;
        float chop=turn.b*.69+ripple.b*.59+curl*.31;
        float radius=length(q.xz*vec2(.92,1.21));
        float root=smoothstep(-.069,.039,h+.144*turn.r+.062*curl);
        if(heat>.001 && h<2.35) {
          float tip=rising/lengthScale;
          float tail=1.-smoothstep(.23,1.67,tip);
          float split=.183*tail;
          float fine=noiseAt(q*vec3(51.,24.,25.)+swirl.xzy*1.43).b;
          vec2 flamePos=q.xz+swirl.xy*.042;
          float inner=length(flamePos*vec2(1.12,1.7));
          float flanks=length(vec2(abs(flamePos.x)-split,flamePos.y*1.67+.023));
          float distance=min(inner,flanks+.091*tip);
          float fuel=.161+.027*tail-distance-.115*tip+chop*.254+fine*.05;
          fuel-=.081*smoothstep(1.21,1.87,tip);
          float fire=root*smoothstep(-.009,.017,fuel)*(1.-smoothstep(1.48,2.11,tip));
          float core=clamp(3.66*fuel+.34*chop+.24-.065*tip+fine*.32,.0,1.);
          vec3 glow=mix(vec3(.86,.024,.001),vec3(2.91,.43,.007),smoothstep(.16,.53,core));
          glow=mix(glow,vec3(7.9,5.4,1.19),smoothstep(.41,.82,core));
          float absorb=fire*heat*(7.4+core*11.3);
          source+=glow*absorb*(.81+.31*flux);
          extinction+=absorb;
        }
        // Stop feeding smoke at the base first; already emitted smoke must
        // still travel up to the extraction run above the bay.
        float age=max(0.,h-.48)*.57;
        float supply=1.-smoothstep(.43,.79,release-age*.75);
        float plume=.167+smokeHeight*.32+chop*.51;
        float soot=smoothstep(-.036,.093,plume-radius)*smoothstep(.67,1.58,h-chop);
        soot*=supply*(1.-smoothstep(2.54,3.36,h))*smoothstep(.05,.23,p.z);
        float shaft=clamp(.5+turn.y+ripple.a*.41+curl*.18,.0,1.);
        vec3 ash=mix(vec3(.013,.013,.017),vec3(.136,.151,.163),shaft*shaft);
        vec3 scatter=ash+flux*vec3(.54,.116,.019)*exp(-max(.0,h-.61)*3.43);
        source+=scatter*soot*7.08;
        extinction+=soot*7.08;
      }
      if(release>.2 && release<1.98 && p.y<2.05) {
        float fall=max(0.,2.-p.y);
        vec3 q=p*vec3(5.3,4.2,5.3)+vec3(0.,clock*7.4,0.);
        vec4 billow=noiseAt(q);
        vec4 mist=noiseAt(q*2.25+billow.xyz*1.42+vec3(0.,clock*4.6,0.));
        float born=release-fall*.149;
        float feed=smoothstep(.21,.34,born)*(1.-smoothstep(.68,.87,born));
        vec2 nozzle=vec2(abs(p.x)-.19+.055*fall, p.z-.248-.129*fall);
        vec4 frost=noiseAt(q*5.2+mist.zyx*2.+vec3(0.,clock*2.6,0.));
        nozzle+=fall*(billow.xy*.28+mist.yz*.134+frost.xy*.067);
        float r=.029+fall*(.277+.24*billow.b+.183*mist.a);
        float jet=feed*(1.-smoothstep(.44*r,r,length(nozzle)));
        jet*=smoothstep(.0,.041,2.-p.y);
        float drive=smoothstep(.47,.86,release);
        float landing=length(vec2(p.x*.77,p.z-.46));
        float roll=1.-smoothstep(.04,.43,p.y+.24*billow.z-.064*drive);
        roll*=drive*(1.-smoothstep(.12,.83,landing-drive*.14+.14*mist.x));
        roll*=1.-smoothstep(.93,1.88,release);
        float density=(jet*(25.-8.9*fall)+roll*3.81)*max(.02,1.+1.43*mist.y+.8*billow.z+frost.a);
        float lit=clamp(.71+.91*billow.y+.61*mist.w+.33*frost.g-.3*roll,.27,1.05);
        source+=density*(vec3(.73,.86,.91)*lit+vec3(.54,.223,.065)*flux);
        extinction+=density;
      }
      float boundary=1.-smoothstep(.86,1.055,abs(p.x));
      boundary*=1.-smoothstep(1.24,1.47,p.z);
      float absorbed=1.-exp(-extinction*stepLength*boundary);
      light+=transmission*absorbed*source/max(.0001,extinction);
      transmission*=1.-absorbed;
      if(transmission<.006)break;
    }
    float opacity=1.-transmission;
    if(opacity<.001)discard;
    gl_FragColor=vec4(light/opacity,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPlume(parent,compact,split) {
  const uniforms={
    eddy:{value:eddies()},clock:{value:0},heat:{value:0},flux:{value:0},release:{value:0},
    resolveDepth:{value:false},solid:{value:null},viewport:{value:new Vector2()},clip:{value:new Vector2()},
  };
  const material=new ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,defines:{STEPS:compact?22:34},
    vertexShader:`
      varying vec3 entry;
      varying vec3 sight;
      void main(){
        entry=position;
        vec4 world=modelMatrix*vec4(position,1.);
        sight=world.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:integrate,
  });
  const geometry=new BoxGeometry(2.14,3.895,1.393).translate(0,1.9595,.7835);
  const column=new Mesh(geometry,material);
  column.renderOrder=3;
  if(split)column.layers.set(4);
  parent.add(column);
  return (t,output,release)=>{
    column.visible=release<2.27;
    uniforms.clock.value=t;
    uniforms.heat.value=output.heat;
    uniforms.flux.value=output.flux;
    uniforms.release.value=release;
    return column.visible?column:null;
  };
}

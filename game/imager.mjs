import {
  DataTexture, DepthTexture, LinearFilter, NearestFilter, ShaderMaterial,
  Vector2, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { shelves, width, lanes } from './thermal.mjs';

// This is a second sensor, not a colour grade on the normal camera. Back-
// project the first visible surface and sample its shelf in the thermal film.
// Projecting cables and polished side rails have lower apparent emissivity.
const sensor=`
  uniform sampler2D field, depth, visible;
  uniform mat4 room;
  uniform vec2 focal, clip;
  uniform float start;
  varying vec2 at;

  vec3 iron(float t) {
    vec3 c=mix(vec3(.025,.025,.07),vec3(.16,.13,.45),smoothstep(.0,.22,t));
    c=mix(c,vec3(.58,.12,.48),smoothstep(.16,.47,t));
    c=mix(c,vec3(.98,.34,.15),smoothstep(.4,.65,t));
    c=mix(c,vec3(1.,.78,.16),smoothstep(.57,.81,t));
    return mix(c,vec3(1.,1.,.94),smoothstep(.78,.99,t));
  }

  void main() {
    float d=texture2D(depth,at).r;
    float z=clip.x*clip.y/(clip.y-d*(clip.y-clip.x));
    vec3 p=(room*vec4((at*2.-1.)*z/focal,-z,1.)).xyz;
    float id=floor(p.x/.8)-start;
    float x=fract(p.x/.8)-.5;
    float side=abs(x);
    float tray=(p.y-.206)/.0889;
    float face=smoothstep(-.14,.0,p.z)*(1.-smoothstep(.035,.155,p.z));
    face*=1.-smoothstep(.377,.482,side);
    face*=smoothstep(-1.,.07,tray)*(1.-smoothstep(19.97,21.,tray));
    float inBank=step(0.,id)*(1.-step(${width}.,id));
    float u=(id+.5+clamp(x*1.15,-.46,.46))/${width}.;
    float shelf=(floor(tray+.5)+.5)/${shelves}.;
    float plate=texture2D(field,vec2(u,shelf)).r*48.+8.;
    float surface=texture2D(field,vec2(u,(tray+.5)/${shelves}.)).r*48.+8.;
    float air=19.3+1.7*clamp(p.y,0.,3.);
    float panel=mix(surface,plate,.49);
    float edge=smoothstep(.28,.49,abs(fract(tray+.5)-.5));
    float temp=mix(air,panel,face*inBank*(1.-.28*edge));
    vec3 detail=sqrt(max(vec3(0.),texture2D(visible,at).rgb));
    float luma=dot(detail,vec3(.213,.715,.072));
    float rel=clamp((temp-14.)/36.,0.,1.);
    vec3 color=iron(rel);
    // Retain a low-gain visible-light edge channel for orientation.
    color*=.84+.32*min(luma,.8);
    color+=.26*clamp(fwidth(luma),0.,.68);
    float aperture=inBank*smoothstep(-.38,.08,p.y)*(1.-smoothstep(2.,2.31,p.y));
    color=mix(.56*color+vec3(.06,.05,.09)*luma,color,aperture*(1.-smoothstep(.13,.31,abs(p.z))));
    gl_FragColor=vec4(color,1.);
  }
`;

export function createImager(renderer,camera) {
  const depth=new DepthTexture(1,1);
  depth.minFilter=depth.magFilter=NearestFilter;
  const target=new WebGLRenderTarget(1,1,{depthTexture:depth});
  const pixels=new Uint8Array(width*lanes*shelves*4);
  const field=new DataTexture(pixels,width*lanes,shelves);
  field.magFilter=field.minFilter=LinearFilter;
  const uniforms={
    field:{value:field},depth:{value:depth},visible:{value:target.texture},
    room:{value:camera.matrixWorld},focal:{value:new Vector2()},
    clip:{value:new Vector2(camera.near,camera.far)},start:{value:0},
  };
  const quad=new FullScreenQuad(new ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 at;
      void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:sensor,
  }));
  let last,sample;
  return function draw(scene,{sweep,pulse}) {
    if(sweep!==last||sample!==pulse) {
      for(let y=0;y<shelves;y++)for(let x=0;x<width*lanes;x++) {
        const t=sweep.temperature(sweep.first+Math.floor(x/lanes),y,pulse,x%lanes);
        pixels[4*(x+y*width*lanes)]=Math.round(Math.min(1,Math.max(0,(t-8)/48))*255);
      }
      field.needsUpdate=true;
      uniforms.start.value=sweep.first;
      last=sweep;
      sample=pulse;
    }
    const projection=camera.projectionMatrix.elements;
    uniforms.focal.value.set(projection[0],projection[5]);
    const {width:w,height:h}=renderer.domElement;
    const scale=Math.min(1,1280/Math.max(w,h));
    target.setSize(Math.ceil(w*scale),Math.ceil(h*scale));
    renderer.setRenderTarget(target);
    try { renderer.render(scene,camera); }
    finally { renderer.setRenderTarget(null); }
    quad.render(renderer);
  };
}

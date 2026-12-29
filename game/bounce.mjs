import {
  Color, DepthTexture, HalfFloatType, LinearFilter, NearestFilter, ShaderMaterial,
  Vector2, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Reconstruct positions from the scene depth instead of drawing a second
// normals pass. Each visible sample contributes both occlusion and diffuse
// colour from the opposite surface. The radii below are in metres.
const transfer = `
  uniform sampler2D radiance, depth, cloud;
  uniform bool hasCloud;
  uniform vec2 focal, clip, texel;
  varying vec2 at;
  vec3 viewAt(vec2 p) {
    float d = texture2D(depth, p).r;
    float z = (clip.x*clip.y) / (clip.y - d*(clip.y-clip.x));
    return vec3((p*2.-1.) / focal, -1.)*z;
  }

  void main() {
    vec3 p = viewAt(at);
    vec3 dx = dFdx(p), dy = dFdy(p);
    vec3 n = normalize(cross(dx,dy));
    vec3 base = texture2D(radiance, at).rgb;
    vec3 spill = vec3(0.);
    float shade = 0.;
    vec3 fill = vec3(0.);
    if(p.z > -32.) {
      vec2 radius = min(49.*texel, .17*focal/-p.z);
      vec2 axis = vec2(.724,.69);
      for (int i=0; i<14; ++i) {
        float ring = float(i+1)/14.;
        axis = mat2(-.73737,.67549,-.67549,-.73737)*axis;
        vec2 uv = at+axis*(texel*1.3+radius*ring*ring);
        vec3 v = viewAt(uv)-p;
        float d = max(.0001,length(v));
        float angle = max(0.,dot(n,v)/d-.105);
        float weight = angle*(1.-smoothstep(.03,.37,d))*smoothstep(.001,.009,d);
        shade+=weight;
        vec3 incoming=texture2D(radiance, uv).rgb;
        fill+=weight*min(incoming,vec3(1.8));
        float power=max(max(incoming.r,incoming.g),incoming.b);
        spill+=max(0.,1.-1.06/max(.01,power))*min(incoming,vec3(5.))*(1.-ring);
      }
      float crease = 1.-smoothstep(.026,.13,max(abs(dx.z),abs(dy.z)));
      float ao = min(.71,shade*.26*crease);
      base = base*(1.-ao) + sqrt(max(base,vec3(0.)))*fill*.052*crease + spill*.023;
    }
    if(hasCloud) {
      vec4 volume=texture2D(cloud,at);
      base=base*(1.-volume.a)+volume.rgb;
    }
    float luminance = dot(base,vec3(.2126,.7152,.0722));
    float shadows=1.-smoothstep(.035,.34,luminance);
    // Suppress excess chroma in the blue-black powder coat without washing
    // the safety paint, status lamps or high-temperature emission to grey.
    float paint=1.-smoothstep(.17,.54,luminance);
    base=mix(base,vec3(luminance),.145+.225*paint);
    base*=mix(1.08,1.005,shadows);
    gl_FragColor = vec4(base,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function bouncePass(renderer,camera,compact) {
  if(!renderer.extensions.has('EXT_color_buffer_float'))return;
  const depth=new DepthTexture(1,1);
  depth.minFilter=depth.magFilter=NearestFilter;
  const target=new WebGLRenderTarget(1,1,{
    depthTexture:depth,type:HalfFloatType,samples:compact?2:4,
    minFilter:LinearFilter,magFilter:LinearFilter,
  });
  const cloud=new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
  const saved=new Color();
  const focal=new Vector2(), texel=new Vector2();
  const material=new ShaderMaterial({
    uniforms:{
      radiance:{value:target.texture},depth:{value:depth},focal:{value:focal},texel:{value:texel},
      clip:{value:new Vector2(camera.near,camera.far)},
      cloud:{value:null},hasCloud:{value:false},
    },
    vertexShader:`
      varying vec2 at;
      void main() { at=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader:transfer,depthTest:false,depthWrite:false,
  });
  const full=new FullScreenQuad(material);

  // Keep the opaque surfaces at native resolution. Only the participating
  // medium is integrated at a lower density, stopping each ray at scene depth.
  function volumePass(column,width,height) {
    const scale=Math.min(1,Math.sqrt((compact?267000:515000)/(width*height)));
    cloud.setSize(Math.ceil(width*scale),Math.ceil(height*scale));
    const uniforms=column.material.uniforms;
    uniforms.viewport.value.set(cloud.width,cloud.height);
    uniforms.clip.value.set(camera.near,camera.far);
    uniforms.solid.value=depth;
    uniforms.resolveDepth.value=true;
    const mask=camera.layers.mask;
    const alpha=renderer.getClearAlpha();
    renderer.getClearColor(saved);
    renderer.setClearColor(0,0);
    camera.layers.set(4);
    renderer.setRenderTarget(cloud);
    try { renderer.render(column,camera); }
    finally {
      camera.layers.mask=mask;
      renderer.setClearColor(saved,alpha);
      uniforms.resolveDepth.value=false;
      uniforms.solid.value=null;
    }
  }
  return {
    async prepare(scene) {
      renderer.setRenderTarget(target);
      try { await renderer.compileAsync(scene,camera); }
      finally { renderer.setRenderTarget(null); }
    },
    draw(scene,calls) {
      const column=calls?.plume;
      const {width,height}=renderer.domElement;
      target.setSize(width,height);
      texel.set(1/width,1/height);
      const projection=camera.projectionMatrix.elements;
      focal.set(projection[0],projection[5]);
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      if(column)volumePass(column,width,height);
      material.uniforms.cloud.value=column?cloud.texture:null;
      material.uniforms.hasCloud.value=Boolean(column);
      renderer.setRenderTarget(null);
      full.render(renderer);
      calls?.jet?.composite(renderer,camera,target.texture,depth);
    },
    dispose() {
      material.dispose();
      full.dispose();
      target.dispose();
      cloud.dispose();
    },
  };
}

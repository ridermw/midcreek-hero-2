import { Data3DTexture, HalfFloatType, LinearFilter } from 'three';
import bytes from './hall-light.bin?url&inline';

// Integrate the incident L2 coefficients against the cosine hemisphere of
// the shaded surface. The seven padded slabs are packed on the depth axis.
const probeShader = `
  uniform highp sampler3D hallSH;
  uniform float bounceGain;

  vec3 diffuseTransfer(vec3 position,vec3 normal) {
    vec3 pitch=vec3(16.3/22.,3.66/6.,10.82/15.);
    vec3 p=(position+normal*pitch*.39-vec3(-7.15,.127,-5.17))/pitch;
    vec3 q=(clamp(p,vec3(0.),vec3(22.,6.,15.))+vec3(.5,.5,1.5))/vec3(23.,7.,126.);
    vec4 a=texture(hallSH,q);
    vec4 b=texture(hallSH,q+vec3(0.,0.,1./7.));
    vec4 c=texture(hallSH,q+vec3(0.,0.,2./7.));
    vec4 d=texture(hallSH,q+vec3(0.,0.,3./7.));
    vec4 e=texture(hallSH,q+vec3(0.,0.,4./7.));
    vec4 f=texture(hallSH,q+vec3(0.,0.,5./7.));
    vec3 g=texture(hallSH,q+vec3(0.,0.,6./7.)).xyz;
    vec3 sh0=.886227*a.rgb;
    mat3 first=mat3(c.yzw,vec3(a.w,b.xy),vec3(b.zw,c.x));
    vec3 sh1=1.023327*(first*normal);
    vec3 xy=normal.x*normal.y*d.rgb, yz=normal.y*normal.z*vec3(d.w,e.xy);
    vec3 xz=normal.x*normal.z*f.yzw;
    vec3 sh2=.858086*(xy+xz+yz);
    vec3 squares=normal*normal;
    sh2+=.247708*(3.*squares.z-1.)*vec3(e.zw,f.x)+.429043*(squares.x-squares.y)*g;
    return max(vec3(0.),sh0+sh1+sh2);
  }

  // The probe captures the enclosure, but a luminaire is only a few metres
  // from a hard hat. Intersect the reflected ray with the actual diffuser
  // plane, broadening the footprint as the microfacet lobe widens.
  vec3 lightingStrips(vec3 site, vec3 reflected, float roughness) {
    float climb=3.934-site.y;
    if(reflected.y<.02 || climb<.02) return vec3(0.);
    vec2 hit=site.xz+reflected.xz*(climb/reflected.y);
    float run=clamp(floor((hit.x+9.6)/3.28),0.,5.);
    vec2 center=vec2(run*3.28-8.07,2.32*clamp(round(hit.y/2.32),-2.,2.));
    float blur=.035+roughness*roughness*climb/max(.15,reflected.y);
    vec2 distanceToEdge=abs(hit-center)-vec2(1.51,.149);
    vec2 extent=vec2(1.)-smoothstep(vec2(-blur),vec2(blur),distanceToEdge);
    float inside=smoothstep(-7.6,-7.35,hit.x)*(1.-smoothstep(9.43,9.72,hit.x));
    float area=.153/(.153+blur);
    vec3 hue=mix(vec3(.76,.91,1.),vec3(1.,.925,.83),step(0.,hit.y));
    return hue*(extent.x*extent.y*inside*area*9.64);
  }
`;

export function indirectLight(scene) {
  const source=atob(bytes.slice(bytes.indexOf(',')+1));
  const array=Uint8Array.from(source,c=>c.charCodeAt(0));
  if(array.length!==23*7*126*8)throw Error('Unexpected hall probe layout');
  const texture=new Data3DTexture(new Uint16Array(array.buffer),23,7,126);
  texture.type=HalfFloatType;
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const gain={value:1};
  const touched=new Set();
  scene.traverse(({material})=>{
    if(!material?.isMeshStandardMaterial||touched.has(material))return;
    touched.add(material);
    // Preserve each asset's surface treatment and the original shader key.
    const before=material.onBeforeCompile;
    const cache=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>cache+'-hall-irradiance';
    material.onBeforeCompile=(shader,renderer)=>{
      before.call(material,shader,renderer);
      shader.uniforms.hallSH={value:texture};
      shader.uniforms.bounceGain=gain;
      shader.fragmentShader=probeShader+shader.fragmentShader.replace('#include <lights_fragment_end>',`
        vec3 sampleSite=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        vec3 worldN=inverseTransformDirection(geometryNormal,viewMatrix);
        irradiance+=bounceGain*diffuseTransfer(sampleSite,worldN);
        vec3 rayOut=reflect(normalize(sampleSite-cameraPosition),worldN);
        radiance+=bounceGain*lightingStrips(sampleSite,rayOut,material.roughness);
        #include <lights_fragment_end>`);
    };
  });
  return level=>{gain.value=level};
}

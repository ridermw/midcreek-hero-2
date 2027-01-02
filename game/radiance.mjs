import { Data3DTexture, HalfFloatType, LinearFilter, ShaderChunk, Vector3 } from 'three';
import bytes from './hall-light.bin?url&inline';
import { fittingHeight, floorField, tubeRange, westSun } from './lighting-layout.mjs';
import { frontWeather, gridDown } from './squall.mjs';
import { bounds, lightRows } from './aisle-layout.mjs';

// Integrate the incident L2 coefficients against the cosine hemisphere of
// the shaded surface. The seven padded slabs are packed on the depth axis.
const probeShader = `
  uniform highp sampler3D hallSH;
  uniform sampler2D tubes;
  uniform sampler2D rackEmitters;
  uniform float bounceGain;
  uniform vec3 rackDrive;
  #ifdef COMPUTE_TRAY
    uniform bool listening;
  #endif
  uniform vec3 windowLight, sunlight;
  uniform vec3 shoulders, trolley, partner;
  uniform bool extendedHall;
  #ifdef ACCESS_FLOOR
    uniform sampler2D floorLight;
  #endif

  // Project a finite receiver onto the rack face and the wire tray. The
  // penumbra widens with the distance between blocker and receiver.
  float openRun(vec3 p,vec3 toLight) {
    float edge=max(max(-4.8-p.x,p.x-8.),.4-abs(p.x-2.8));
    float cover=1.-smoothstep(-.19,.21,edge);
    float plane=p.z<-.56?-1.13:0.;
    float t=(plane-p.z)/(toLight.z+1.e-5);
    float frame=0.;
    if(t>0. && t<1.) {
      float at=p.y+t*toLight.y;
      frame=1.-smoothstep(2.18-.22*t,2.24+.22*t,at);
    }
    float tray=0.;
    if(p.y<2.96 && toLight.y>.01){
      float f=(2.925-p.y)/toLight.y;
      tray=1.-smoothstep(.14,.26+.23*f,abs(p.z+toLight.z*f+.8));
    }
    return 1.-cover*max(frame,.79*tray);
  }

  // Soft projected silhouettes of the moving crew and cart. The main
  // shadow map supplies the fine foot, caster and hand self-shadow detail.
  float silhouette(vec3 toBlocker,float radius,vec3 line,float invSquare,float spread) {
    float f=clamp(dot(toBlocker,line)*invSquare,0.,1.);
    vec3 miss=toBlocker-line*f;
    float width=radius+spread*f;
    return smoothstep(.025,.18,f)*(1.-smoothstep(.22,1.,dot(miss,miss)/(width*width)));
  }
  float movingShade(vec3 p,vec3 line,float invSquare,float spread) {
    float crew=silhouette(shoulders-p,.301,line,invSquare,spread);
    if(partner.y>0.)crew=max(crew,silhouette(partner-p,.301,line,invSquare,spread));
    float cart=silhouette(trolley-p,.476,line,invSquare,spread);
    return 1.-max(crew,cart)*.77;
  }

  vec3 fixture(vec2 address) {
    return texture2D(tubes,address).rgb*${tubeRange.toFixed(1)};
  }

  #ifndef USE_ENVMAP
  // On WebGL2 without renderable half floats, PMREM cannot run. These
  // are the six cosine-weighted averages of the same hall probe. Blend
  // by squared direction; the sharp strip reflections are added below.
  vec3 diffuseProbe(vec3 n) {
    vec3 horizontal=mix(vec3(.327,.423,.494),vec3(.379,.383,.384),step(0.,n.z));
    vec3 vertical=mix(vec3(.130,.143,.153),vec3(1.083,1.189,1.265),step(0.,n.y));
    vec3 w=n*n;
    return w.x*vec3(.435,.476,.504)+w.y*vertical+w.z*horizontal;
  }
  #endif

  // Alpha is the activity of the boards behind the grille. RGB includes
  // the independent alarm rail. The gap at B10 has no emitters.
  vec3 liner(vec4 feed,float bay) {
    float bank=fract((bay+7.)*.61803);
    vec3 circuit=mix(vec3(.032,.46,1.62),vec3(.031,1.21,.78),smoothstep(.62,.92,bank));
    return feed.a*circuit*(.67+.61*bank)*rackDrive.x;
  }
  vec3 aisleTransfer(vec3 p,vec3 n) {
    if(p.z>2.1 && p.z<5.94 && p.y<2.2) {
      float x=fract(p.x/.8);
      float density=.47+.53*smoothstep(.12,.42,min(x,1.-x));
      float falloff=density/(1.+.89*(5.9-p.z)*(5.9-p.z));
      float incident=max(0.,.5*n.y+.82*n.z)*smoothstep(2.1,2.85,p.z);
      return vec3(.013,.216,.64)*incident*falloff*rackDrive.z;
    }
    if(p.z<-.13||p.z>2.6||p.x< -5.02||p.x>8.22||p.y>2.56)return vec3(0.);
    vec2 uv=vec2((p.x+4.8)/12.8,(p.y-.17)/1.869);
    float bay=floor(p.x/.8);
    float row=fract(uv.x*16.);
    float gap=.45+.55*smoothstep(.0,.17,min(row,1.-row));
    float falloff=1./(1.+p.z*p.z*3.52);
    float reach=(1.-smoothstep(1.24,2.6,p.z))*(1.-smoothstep(2.16,2.56,p.y));
    vec4 feed=texture2D(rackEmitters,uv);
    vec3 light=feed.rgb*vec3(.72,.88,1.12)+liner(feed,bay);
    float rail=abs(row-.085)*.8;
    light+=feed.rgb*3.2*exp(-18.*length(vec2(rail,p.z)));
    float incidence=.24+.34*max(0.,n.z)+max(0.,n.y*(1.-.31*p.y)-n.z);
    // Linear guide strips wash the toe board and cast short pools on
    // the tiles. During a cut these run on the emergency circuit.
    float foot=exp(-4.5*abs(p.z-.13)-8.*p.y);
    vec3 escape=mix(vec3(1.,.21,.029),vec3(1.,.043,.008),smoothstep(.46,.98,rackDrive.y));
    light+=escape*(2.9*rackDrive.y*foot);
    return light*gap*falloff*reach*incidence;
  }

  #ifdef BACKLIT_TRAY
  // Five fan bays per cassette. Look through the punched sheet at indicator
  // light grazing the inner liner 23 mm behind it, not a glow on the paint.
  vec3 trayLight(vec3 site,vec3 eye,float aperture) {
    float bay=floor(site.x/.8);
    float slot=floor((site.y-.16155)/.0889);
    vec2 source=vec2((bay+6.5)/16.,(floor(slot/3.)+.5)/7.);
    vec4 feed=texture2D(rackEmitters,source);
    float vent=smoothstep(.03,.48,eye.z);
    vec2 behind=site.xy-eye.xy*(.023/max(.23,eye.z));
    float circuit=fract(sin(bay*9.79+slot*61.7)*334.56);
    vec2 cell=fract(vec2(behind.x*6.25,behind.y/.0889)+vec2(circuit,.14))-.5;
    vec3 tint=liner(feed,bay);
    float point=exp(-25.*dot(cell,cell));
    float filament=.169+1.11*point+.6*exp(-20.*cell.x*cell.x);
    float window=smoothstep(.21,.56,circuit);
    return tint*filament*aperture*vent*(.18+window);
  }
  #ifdef COMPUTE_TRAY
  // Behind the two compute intakes, not the sockets or indicator rail.
  vec3 backplane(vec3 site,vec3 eye,vec2 uv,float aperture,vec3 lamp,float rimLight) {
    vec2 face=uv*vec2(627.,1866.9);
    float intake=1.-smoothstep(64.,73.,min(abs(face.x-157.5),abs(face.x-368.5)));
    float bay=floor(site.x/.8);
    float offset=fract(floor(face.y/88.9)*.419+bay*.618);
    vec2 board=face-eye.xy*(11./max(.24,eye.z));
    float resolved=1.-smoothstep(7.,21.,fwidth(board.x));
    vec2 cell=fract(board/vec2(32.,88.9)+vec2(offset,.10+.09*offset))-.5;
    float rib=exp2(-22.*cell.x*cell.x);
    float chip=exp2(-164.*cell.y*cell.y);
    vec3 rear=lamp*(.25+.65*rib+chip*(.92+2.8*rib));
    float peak=max(rear.g,rear.b);
    rear=mix(rear,peak*vec3(.58,.87,1.),.86*smoothstep(.58,4.5,peak));
    rear/=max(1.,peak/(.27+.73*aperture));
    // The fold catches light from the perforations 7.5 mm above it.
    float ledge=max(0.,1.-.29*abs(mod(face.y,88.9)-17.8));
    vec2 feed=vec2((bay+6.5)/16.,(site.y-.17)/1.869);
    vec3 reflected=liner(texture2D(rackEmitters,feed),bay)*rimLight*ledge*(.85+.85*rib);
    return mix(lamp,rear+min(reflected,vec3(.33)),intake*resolved);
  }
  #endif
  #endif

  float floorContacts(vec3 p) {
    if(p.y>.09)return 1.;
    vec2 z=p.xz;
    if(extendedHall) {
      vec2 axle=max(abs(z-trolley.xz)-vec2(.19,.25),0.);
      float crew=min(length(z-shoulders.xz),length(z-partner.xz));
      float footprint=.45*exp(-dot(axle,axle)*21.)+.26*exp(-crew*crew*6.2);
      return 1.-footprint*(1.-smoothstep(.0,.09,p.y));
    }
    float end=min(abs(p.x+4.81),abs(p.x-8.01));
    float gap=min(abs(p.x-2.4),abs(p.x-3.2));
    float post=length(vec2(min(end,gap),p.z-.36));
    vec2 leg=abs(z-vec2(2.77,-.53))-vec2(.205,.194);
    float feet=length(leg);
    float caseD=length(max(abs(z-vec2(-4.17,3.239))-vec2(.318,.22),0.));
    float machine=length(max(abs(vec2(min(abs(p.x-.21),min(abs(abs(p.x-.21)-4.),
      abs(abs(p.x-.21)-7.))),p.z-4.4))-vec2(.86,.382),0.));
    float corner=min(min(feet,post),min(caseD,machine));
    float contact=.58*exp(-13.*corner)+.26*exp(-3.9*machine)+.14*exp(-5.*caseD);
    return 1.-contact*(1.-smoothstep(.0,.09,p.y));
  }

  // Light cast through the upper and lower glazing on the west wall.
  float glazing(vec3 p) {
    if(extendedHall) {
      float run=p.x-(${bounds.x0.toFixed(2)});
      vec2 hit=p.yz+vec2(${westSun[1]},${westSun[2]})*run;
      float frame=abs(fract(hit.y/1.2)-.5);
      return (1.-smoothstep(.65,.89,abs(hit.x-4.02)))*smoothstep(.01,.07,frame);
    }
    float run=max(0.,p.x+7.62);
    vec2 hit=p.yz+vec2(${westSun[1]},${westSun[2]})*run;
    float blur=.014+.006*run;
    vec2 r=abs(hit-vec2(3.44,1.));
    vec2 c=abs(hit-vec2(4.55,.655));
    float clear=min(.415-r.x,1.44-r.y);
    clear=max(clear,min(.356-c.x,1.78-c.y));
    clear=max(clear,min(.629-abs(hit.x-3.225),.944-abs(hit.y+1.5)));
    clear=max(clear,min(1.586-abs(hit.x-2.27),.944-abs(hit.y+3.5)));
    float frame=min(abs(hit.y-.5),abs(hit.y+3.5))-.05;
    float cable=max(abs(hit.x-3.74)-.18,abs(hit.y+.846)-.37);
    return smoothstep(-blur,blur,min(clear,min(frame,cable)));
  }

  vec3 daylight(vec3 p,vec3 n) {
    vec3 line=vec3(-1.,.47,-.29);
    if(extendedHall) {
      float distanceToWindow=p.x-(${bounds.x0.toFixed(2)});
      float skylight=1.-smoothstep(3.,14.,distanceToWindow);
      return windowLight*skylight*.76*max(0.,dot(n,normalize(line)));
    }
    float run=max(0.,p.x+7.62);
    vec2 hit=p.yz+line.yz*run;
    float blur=.03+.046*run;
    float sill=mix(.63,2.54,smoothstep(-2.5-blur,-2.5+blur,hit.y));
    sill=mix(sill,2.97,smoothstep(-.5-blur,-.5+blur,hit.y));
    float inside=smoothstep(sill-blur,sill+blur,hit.x)*(1.-smoothstep(3.91-blur,3.91+blur,hit.x));
    inside*=smoothstep(-4.5-blur,-4.5+blur,hit.y)*(1.-smoothstep(2.5-blur,2.5+blur,hit.y));
    float crown=smoothstep(4.14-blur,4.14+blur,hit.x)*(1.-smoothstep(4.96-blur,4.96+blur,hit.x));
    inside+=crown*smoothstep(-1.19-blur,-1.19+blur,hit.y)*(1.-smoothstep(2.5-blur,2.5+blur,hit.y));
    float frame=smoothstep(0.,.073+blur,abs(fract(hit.y)-.5));
    float cover=openRun(p,line*run);
    return windowLight*inside*mix(.69,1.,frame)*cover*max(0.,dot(n,normalize(line)));
  }

  float stripRow(float z) {
    float closest=100.;
    ${lightRows.map(z=>`if(abs(z-(${z.toFixed(3)}))<abs(z-closest))closest=${z.toFixed(3)};`).join('\n    ')}
    return closest;
  }

  vec3 districtLight(vec2 p) {
    float cold=smoothstep(-9.,-4.,p.x)*(1.-smoothstep(-.3,.84,p.y)*(1.-smoothstep(3.,5.,p.y)));
    float empty=smoothstep(9.6,12.,abs(p.y));
    float bridge=smoothstep(.54,2.16,abs(p.x-9.55));
    float run=.935+.065*cos(p.x*.62+p.y);
    return mix(vec3(1.12,.946,.762),vec3(.776,.954,1.16),cold)*run*
      mix(1.,.62,empty)*mix(.47,1.,bridge);
  }

  // Integrate the long axis of each 312 mm diffuser row. For a point at
  // perpendicular distance r, the integral of (r^2 + x^2)^-2 is pi/2r^3.
  vec3 rowIrradiance(vec3 p,vec3 n) {
    float height=${fittingHeight}-p.y;
    if(height<=.0)return vec3(0.);
    if(extendedHall) {
      float z=stripRow(p.z);
      vec3 line=vec3(0.,height,z-p.z);
      float invSquare=1./(dot(line,line)+.28);
      float incidence=.28+.72*max(0.,dot(n,line)*sqrt(invSquare));
      float pool=height*invSquare*incidence*movingShade(p,line,invSquare,.88);
      return districtLight(p.xz)*pool*6.8;
    }
    float u=(p.x+9.6)/19.68;
    float bounds=smoothstep(-8.6,-6.24,p.x)*(1.-smoothstep(8.7,10.42,p.x));
    #ifdef ACCESS_FLOOR
      vec2 plane=clamp((p.xz-vec2(${floorField.x},${floorField.z}))/vec2(${floorField.span},${floorField.depth}),.002,.998);
    #endif
    vec3 total=vec3(0.);
    for(int k=0;k<5;k++) {
      float z=float(k-2)*2.32;
      vec3 line=vec3(0.,height,z-p.z);
      float invSquare=1./(dot(line,line)+.123);
      #ifdef ACCESS_FLOOR
        vec2 tab=vec2(plane.x,(plane.y+float(k))*.2);
        float energy=texture2D(floorLight,tab).r*.125*max(0.,dot(n,line)/height);
      #else
        float cosNL=dot(n,line)*sqrt(invSquare);
        // The ends of the run still illuminate a surface facing down the aisle.
        float along=.48*abs(n.x);
        float projected=.5*(cosNL+sqrt(cosNL*cosNL+along*along));
        float energy=.49*height*projected*invSquare*openRun(p,line);
      #endif
      total+=fixture(vec2(u,(float(k)+.5)*.2))*energy*movingShade(p,line,invSquare,1.04);
    }
    return total*mix(.59,1.,bounds);
  }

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
    float climb=${fittingHeight}-site.y;
    if(reflected.y<.02 || climb<.02) return vec3(0.);
    vec2 hit=site.xz+reflected.xz*(climb/reflected.y);
    if(extendedHall) {
      vec2 center=vec2((floor(hit.x/3.6)+.5)*3.6,stripRow(hit.y));
      float blur=.038+roughness*roughness*climb/max(.21,reflected.y);
      vec2 coverage=1.-smoothstep(vec2(-blur),vec2(blur),abs(center-hit)-vec2(1.571,.1575));
      float edge=1.-smoothstep(20.8,21.6,abs(hit.x));
      return districtLight(center)*coverage.x*coverage.y*edge*1.82/(.15+blur);
    }
    float run=clamp(floor((hit.x+9.6)/3.28),0.,5.);
    vec2 center=vec2(run*3.28-8.07,2.32*clamp(round(hit.y/2.32),-2.,2.));
    float blur=.035+roughness*roughness*climb/max(.15,reflected.y);
    vec2 distanceToEdge=abs(hit-center)-vec2(1.51,.149);
    vec2 extent=vec2(1.)-smoothstep(vec2(-blur),vec2(blur),distanceToEdge);
    float inside=smoothstep(-7.6,-7.35,hit.x)*(1.-smoothstep(9.43,9.72,hit.x));
    float area=.153/(.153+blur);
    vec2 sampleAt=vec2((run+.5)/6.,center.y/11.6+.5);
    float visible=openRun(site,vec3(hit.x-site.x,climb,hit.y-site.z));
    return fixture(sampleAt)*(extent.x*extent.y*inside*area*visible);
  }
`;

// Standard materials weight both direct terms by max(N·L,0). Skip shadow
// and BRDF work for zero contributions without switching shader variants.
const localLights=ShaderChunk.lights_fragment_begin.replace(
  'getPointLightInfo( pointLight, geometryPosition, directLight );',`
    getPointLightInfo( pointLight, geometryPosition, directLight );
    directLight.visible=directLight.visible && dot(geometryNormal,directLight.direction)>0.;
    if(directLight.visible) {
      vec3 toFault=(vec4(pointLight.position-geometryPosition,0.)*viewMatrix).xyz;
      float sq=dot(toFault,toFault);
      float clear=movingShade(sampleSite,toFault,1./max(.001,sq),.26);
      directLight.color*=clear;
    }`).replace('getDirectionalLightInfo( directionalLight, directLight );',`
    getDirectionalLightInfo( directionalLight, directLight );
    directLight.visible=dot(geometryNormal,directLight.direction)>0.;
    #if UNROLLED_LOOP_INDEX == 0
      if(directLight.visible)directLight.color+=sunlight*glazing(sampleSite);
    #endif`).replaceAll(
  'RE_Direct( directLight,','if(directLight.visible) RE_Direct( directLight,');

export function indirectLight(scene,ceiling,cabinets) {
  const source=atob(bytes.slice(bytes.indexOf(',')+1));
  const array=Uint8Array.from(source,c=>c.charCodeAt(0));
  if(array.length!==23*7*126*8)throw Error('Unexpected hall probe layout');
  const texture=new Data3DTexture(new Uint16Array(array.buffer),23,7,126);
  texture.type=HalfFloatType;
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  const gain={value:1};
  const shoulders=new Vector3(),trolley=new Vector3(),partner=new Vector3();
  const windowLight=new Vector3();
  const sunlight=new Vector3();
  const rackDrive={value:new Vector3(1,0,1)};
  const listening={value:false};
  const extendedHall={value:false};
  const vest=scene.getObjectByName('High visibility vest');
  const second=scene.getObjectByName('Relay lead').getObjectByName('High visibility vest');
  const cart=scene.getObjectByName('Field cart');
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
      shader.uniforms.tubes={value:ceiling.radiance};
      shader.uniforms.rackEmitters={value:cabinets.light};
      shader.uniforms.rackDrive=rackDrive;
      if(material.defines.COMPUTE_TRAY)shader.uniforms.listening=listening;
      shader.uniforms.windowLight={value:windowLight};
      shader.uniforms.sunlight={value:sunlight};
      shader.uniforms.bounceGain=gain;
      shader.uniforms.shoulders={value:shoulders};
      shader.uniforms.partner={value:partner};
      shader.uniforms.trolley={value:trolley};
      shader.uniforms.extendedHall=extendedHall;
      shader.fragmentShader=probeShader+shader.fragmentShader.replace('#include <lights_fragment_begin>',`
        vec3 sampleSite=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        ${localLights}`).replace('#include <lights_fragment_end>',`
        vec3 worldN=inverseTransformDirection(geometryNormal,viewMatrix);
        irradiance+=bounceGain*diffuseTransfer(sampleSite,worldN);
        irradiance+=sqrt(bounceGain)*1.09*rowIrradiance(sampleSite,worldN);
        irradiance+=daylight(sampleSite,worldN)+aisleTransfer(sampleSite,worldN);
        #ifdef BACKLIT_TRAY
          float aperture=texture2D(roughnessMap,vRoughnessMapUv).a;
          vec3 eye=normalize(cameraPosition-sampleSite);
          vec3 tray=trayLight(sampleSite,eye,aperture);
          #ifdef COMPUTE_TRAY
            if(listening) {
              float hole=texture2D(roughnessMap,vRoughnessMapUv+vec2(0.,.004)).a;
              float rim=hole*metalnessFactor*(.47+max(0.,worldN.y));
              tray=backplane(sampleSite,eye,vRoughnessMapUv,aperture,tray,rim);
            }
          #endif
          totalEmissiveRadiance+=tray;
        #endif
        float baseContact=floorContacts(sampleSite);
        irradiance*=baseContact;
        reflectedLight.directDiffuse*=baseContact;
        vec3 rayOut=reflect(normalize(sampleSite-cameraPosition),worldN);
        #ifndef USE_ENVMAP
          float weight=.48*bounceGain;
          vec3 env=diffuseProbe(worldN);
          iblIrradiance+=PI*weight*env;
          vec3 highlight=diffuseProbe(rayOut);
          radiance+=weight*mix(highlight*.64,env,material.roughness*material.roughness);
        #endif
        radiance+=bounceGain*lightingStrips(sampleSite,rayOut,material.roughness);
        #include <lights_fragment_end>`);
    };
  });
  return (level,state)=>{
    extendedHall.value=!!state.aisle;
    gain.value=level;
    const p=state.plant;
    listening.value=state.phase==='listen';
    const cut=gridDown(p);
    const drive=listening.value?4.15:cut?2.25:p&&!p.sites[2].step?1.81:.97;
    const emergency=p?Math.max(cut?.62:p.sites[2].step?0:.34,p.alert/3):0;
    rackDrive.value.set(drive,emergency,drive*cabinets.returnPower);
    const storm=state.storm??frontWeather(p,state.reduced);
    const sun=storm?.rain??(state.grid?.85:.37);
    const flash=state.reduced?0:storm?.flash??0;
    const evening=storm||state.grid||state.echo?0:state.plant?.54:Math.max(0,1-state.index*.36);
    sunlight.set(9.25,6.34,3.92).multiplyScalar(evening);
    // Use the same shadowed west aperture for the short blue-white sky
    // impulse. A point light inside the hall illuminates the back of the wall.
    if(p?.squall&&flash)sunlight.set(14.1*flash,18.2*flash,24.7*flash);
    windowLight.set(1.36-1.1*sun+flash*3.6,1.54-1.34*sun+flash*4.2,1.87-1.5*sun+flash*5.1);
    if(state.echo)windowLight.multiplyScalar(.32);
    vest.localToWorld(shoulders.set(0,.34,0));
    if(state.partner)second.localToWorld(partner.set(0,.34,0));
    else partner.y=0;
    cart.localToWorld(trolley.set(0,.57,0));
  };
}

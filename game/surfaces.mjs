import {
  DataTexture, DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, MeshStandardMaterial,
  PlaneGeometry, RedFormat, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2, Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { unzlibSync } from 'three/addons/libs/fflate.module.js';
import { floorField, rows, westSun } from './lighting-layout.mjs';
import floorBytes from './floor-light.bin?url&inline';
import { painted, seeded } from './fabrication.mjs';
import { poolRadius, shoreline, ticketRadius } from './spill.mjs';

// R: patchy wear, G: standard roughness, B: broken paint, A: floor transfers.
// The floor uses a larger repeat for the caster marks than for the fine grain.
export function wear() {
  const random = seeded(8294);
  const map = painted(512, 512, (c, w, h) => {
    const field = Float32Array.from({length:128*128}, random);
    function patch(x, y, size) {
      const u=x/size, v=y/size, n=w/size;
      const i=Math.floor(u), j=Math.floor(v), next=(i+1)%n;
      const a=j*n, b=((j+1)%n)*n;
      const t=v-j;
      const left=field[a+i]*(1-t)+field[b+i]*t;
      const right=field[a+next]*(1-t)+field[b+next]*t;
      return left+(right-left)*(u-i);
    }
    const grit = c.createImageData(w, h);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const i=(y*w+x)*4;
      const value=.54*patch(x,y,64)+.29*patch(y,x,16)+.17*patch(x,y,4)-.5;
      const grain=random()-.5;
      grit.data[i] = 128 + value*376 + grain*32;
      grit.data[i+1] = 222 + value*54 + grain*46;
      grit.data[i + 3] = 255;
    }
    c.putImageData(grit, 0, 0);
    for (let i = 0; i < 550; ++i) {
      c.strokeStyle = i % 5 ? '#66680049' : '#d2ff006e';
      c.lineWidth = .25 + random();
      const x = w * random(), y = h * random();
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (random() - .45) * 65, y + (random() - .6) * 24);
      c.stroke();
    }
    for (let i = 0; i < 13; ++i) {
      const x = 24 + random() * 464, y = 30 + random() * 452;
      c.save();
      c.translate(x, y);
      c.rotate(random() * 3);
      c.strokeStyle = '#944e0066';
      for (let r = 2; r < 15; r += 1.75) {
        c.beginPath();
        c.ellipse(0, 0, r, r * 1.6, .25, random(), 3.7 + random() * 2);
        c.stroke();
      }
      c.restore();
    }
    for (let i=0; i<96; i++) {
      c.save();
      c.translate(random()*w,random()*h);
      c.rotate(random()*Math.PI);
      for(let j=0; j<6; j++) {
        c.fillStyle=j%2?'#4f7de2':'#a585ff';
        c.fillRect(random()*12,random()*3,1+random()*4,.45+random()*1.95);
      }
      c.restore();
    }

    // Change only coverage, leaving the plant's three channels intact.
    c.globalCompositeOperation='destination-out';
    c.strokeStyle='#000';
    for(let x=0; x<w; x+=64) for(let y=0; y<h; y+=64) {
      c.globalAlpha=random()*.218;
      c.fillRect(x,y,64,64);
    }
    c.lineCap='round';
    for(let i=0; i<88; i++) {
      const x=random()*w, center=241+(random()-.5)*86;
      const d=24+random()*108, bend=(random()-.5)*17;
      for(const side of [-1,1]) {
        const y=center+side*22;
        c.lineWidth=.8+random()*3.2;
        c.globalAlpha=.043+random()*.066;
        for(const start of [x,x+w]) {
          c.beginPath();
          c.moveTo(start,y);
          c.quadraticCurveTo(start-d*.82,y,start-d,y+bend);
          c.stroke();
        }
      }
    }
    for(let i=0; i<240; i++) {
      const x=random()*w, y=random()*h, angle=random()*Math.PI*2;
      c.lineWidth=.6+random()*2.5;
      c.globalAlpha=.046+random()*.084;
      c.beginPath();
      c.arc(x,y,5+random()*16,angle,angle+.36+random()*1.03);
      c.stroke();
    }
  }, false);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

// Two 600 mm pressed panels: a grille and a solid. Bake their heights into
// X/Z slopes before mip filtering, alongside linear reflectance and roughness.
function tileMap(compact) {
  const pitch=compact?128:192, mm=600/pitch, w=pitch*2, h=pitch*8;
  const heights=new Float32Array(w*pitch);
  const data=new Uint8Array(w*h*4);
  const {smoothstep}=MathUtils;
  for(let y=0; y<pitch; y++) for(let x=0; x<w; x++) {
    const i=y*w+x;
    const u=(x%pitch+.5)*mm, v=(y+.5)*mm;
    const dx=Math.min(u,600-u), dz=Math.min(v,600-v), edge=Math.min(dx,dz);
    const joint=1-smoothstep(edge,.7,4), bevel=1-smoothstep(edge,2,8);
    const crown=1-smoothstep(Math.abs(edge-6),.5,3);
    const dust=1-smoothstep(edge,3,26);
    let level=-2.35*joint-1.15*bevel+.29*crown;
    let tone=.406-.17*joint-.052*bevel-.039*dust+.05*crown;
    let rough=.54+.145*joint+.1*dust-.076*crown;
    if(x<pitch && edge>10) {
      const frame=1-smoothstep(Math.abs(edge-24),1,5);
      const sx=Math.abs(u-50*MathUtils.clamp(Math.round(u/50),1,11));
      const sz=Math.abs(v-96-136*MathUtils.clamp(Math.round((v-96)/136),0,3));
      const d=Math.hypot(Math.max(0,sx-5),Math.max(0,sz-51))-5;
      const lip=1-smoothstep(Math.abs(d-3),.8,4);
      const cut=1-smoothstep(d,-3,2);
      level+=.61*lip-5.6*cut-1.8*frame;
      tone=.321+.126*lip-.27*cut-.14*frame;
      rough=.47-.09*lip+.31*cut+.24*frame;
    }
    if(dx<28 && dz<28) {
      const d=Math.hypot(dx-16,dz-16);
      const ring=1-smoothstep(Math.abs(d-6),.5,3.4);
      const head=1-smoothstep(d,3,6);
      level-=1.5*ring+.4*head;
      tone-=.24*ring+.12*head;
      rough+=.25*ring-.16*head;
    }
    heights[i]=level;
    data[4*i]=Math.round(tone*255);
    data[4*i+3]=Math.round(rough*255);
  }
  for(let y=0; y<pitch; y++) for(let x=0; x<w; x++) {
    const i=y*w+x;
    const sx=heights[x?i-1:i+w-1]-heights[x<w-1?i+1:i-w+1];
    const sz=heights[y?i-w:i+w*(pitch-1)]-heights[y<pitch-1?i+w:i-w*(pitch-1)];
    data[4*i+1]=128+Math.round(sx*63/mm);
    data[4*i+2]=128+Math.round(sz*63/mm);
  }
  // Solid tiles fill the other seven rows; the grille stays on the rack line.
  for(let y=pitch; y<h; y++) {
    const src=((y%pitch)*w+pitch)*4;
    for(const x of [0,pitch]) data.copyWithin((y*w+x)*4,src,src+pitch*4);
  }
  const map=new DataTexture(data,w,h);
  map.generateMipmaps=true;
  map.minFilter=LinearMipmapLinearFilter;
  map.magFilter=LinearFilter;
  map.anisotropy=4;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.repeat.set(40,-10);
  map.needsUpdate=true;
  return map;
}

export function raisedFloor(scene, renderer, worn, compact) {
  const map = tileMap(compact);
  const bytes=atob(floorBytes.slice(floorBytes.indexOf(',')+1));
  const irradiance=unzlibSync(Uint8Array.from(bytes,c=>c.charCodeAt(0)));
  const {width,height}=floorField;
  if(irradiance.length!==width*height*rows.length)throw Error('Unexpected floor light layout');
  const floorLight=new DataTexture(irradiance,width,height*rows.length,RedFormat);
  floorLight.magFilter=floorLight.minFilter=LinearFilter;
  floorLight.needsUpdate=true;
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const floor = new Reflector(new PlaneGeometry(48, 48), {
    textureWidth: 1, textureHeight: 1, multisample: 0,
  });
  const mirror = floor.material;
  const refresh = floor.onBeforeRender;
  const target = floor.getRenderTarget();
  const texture = target.texture;
  target.depthTexture = new DepthTexture(1,1);
  // Reflector defaults to half-float. Set the format before its first bind.
  if(!hdr) {
    texture.type=UnsignedByteType;
    texture.colorSpace=SRGBColorSpace;
  }
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  const footprint = new Vector2();
  const probe = new Vector3();
  const section = { value:0 };
  const surface = new MeshStandardMaterial({
    color: 0xd9e2e6, metalness: .042, map, roughnessMap: worn,
  });
  surface.defines.ACCESS_FLOOR=1;
  surface.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      floorLight:{value:floorLight},
      mirrorDepth:{value:target.depthTexture},
      mirrorImage: mirror.uniforms.tDiffuse, mirrorPose: mirror.uniforms.textureMatrix,
      boots: { value: footprint }, wetSpot: { value: probe }, cutaway:section,
    });
    shader.vertexShader = 'uniform mat4 mirrorPose; varying vec4 mirrored; varying vec2 floorPos;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        mirrored = mirrorPose * vec4(position, 1.);
        floorPos = vec2(position.x, -position.y);`);
    shader.fragmentShader = `
      uniform sampler2D mirrorImage, mirrorDepth;
      uniform mat4 mirrorPose, projectionMatrix;
      uniform vec2 boots;
      uniform vec3 wetSpot;
      uniform float cutaway;
      varying vec4 mirrored;
      varying vec2 floorPos;
      // The reflector clips at the floor. Its oblique depth starts at zero,
      // so even the underside of a caster or a moving sole can block light.
      float contact(vec4 q, float scale) {
        vec2 uv = q.xy/max(.001,q.w);
        vec2 edge = abs(uv-.5);
        float gap = texture2D(mirrorDepth,uv).r*q.w*scale;
        return (1.-smoothstep(.493,.5,max(edge.x,edge.y)))*(1.-smoothstep(.008,.185,gap));
      }
      float boxDistance(vec2 p, vec2 size) { return length(max(abs(p) - size, 0.)); }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
        vec4 plate = texture2D(map, vMapUv);
        diffuseColor.rgb *= plate.r;
    `).replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = floorPos;
        if(cutaway>.5 && abs(p.x)<5.952 && abs(p.y-1.805)<.765)discard;
        float rackD = min(boxDistance(p - vec2(-1.2,-.54), vec2(3.59,.54)),
                          boxDistance(p - vec2(5.6,-.54), vec2(2.38,.54)));
        float occlusion = 1. - .65*exp(-rackD*10.) - .18*exp(-rackD*2.15);
        vec2 off = p - boots;
        occlusion *= 1.-.30*exp(-dot(off,off)*9.);
        if(!extendedHall)occlusion *= 1.-.43*exp(-max(p.y+5.35,0.)*4.);
        // Approximate metres along the reflected ray from the steepest
        // frustum slope, then fan the contact probes toward the west light.
        vec2 focal = vec2(projectionMatrix[0].x,projectionMatrix[1].y);
        float rise = viewMatrix[1].z + dot(abs(viewMatrix[1].xy),1./focal);
        float gapScale = max(.1,rise)*length(vViewPosition)/max(.1,cameraPosition.y);
        vec2 sun = vec2(${westSun[0]},${-westSun[2]});
        vec4 west = mirrorPose*vec4(.052*sun,0.,0.);
        vec4 spanWest = mirrorPose*vec4(.023*vec2(-sun.y,sun.x),0.,0.);
        vec4 mid = mirrored+.5*west;
        occlusion *= 1.-.16*contact(mirrored,gapScale)-.11*contact(mirrored+west,gapScale)
          -.075*(contact(mid+spanWest,gapScale)+contact(mid-spanWest,gapScale));
        vec4 tracks = texture2D(roughnessMap, p*vec2(1.,-1.)/4.8);
        vec3 grain = texture2D(roughnessMap, p*.79+.17).rgb;
        float recess = smoothstep(.57,.88,plate.a);
        float lane = 1.-smoothstep(.15,.83,abs(p.y-2.18));
        float path = max(lane,.74*(1.-smoothstep(.03,.59,abs(p.y-1.04))));
        float polish = (.13+.87*path)*smoothstep(.23,.75,.62*tracks.r+.38*grain.r)*(1.-recess);
        float dirt = smoothstep(.54,.75,plate.a)*(1.05-.92*grain.r);
        vec2 pool = p-wetSpot.xy;
        float bank = min(length(pool*vec2(.75,1.)),length((pool+vec2(.45,-.02))*vec2(.66,1.))+.2);
        bank = min(bank,length((pool-vec2(.5,.08))*vec2(.85,1.))+.21);
        float wick = .1*(grain.r-.5)+.057*(tracks.r-.5);
        float slick = 1.-smoothstep(wetSpot.z-.08,wetSpot.z+.12,bank+wick);
        vec2 slope = (plate.gb*255.-128.)/126.;

        float edge = min(abs(p.y-1.53),abs(p.y-2.87));
        float aa = max(.0002,.6*fwidth(p.y));
        float line = 1.-smoothstep(.021-aa,.021+aa,edge);
        float gap = abs(mod(p.x+1.6,3.2)-1.6);
        float span = max(.006,.6*fwidth(p.x));
        float ramp = 1.-smoothstep(.35-span,.35+span,gap);
        float pad = ramp*(1.-smoothstep(.07-aa,.07+aa,abs(p.y-1.53)));
        float paint = max(line,pad)*(1.-recess)*smoothstep(.49,.82,grain.g-.45*grain.b);
        float diagonal = (p.x+p.y)*12.;
        float width = .038+.58*fwidth(diagonal);
        float rib = fract(diagonal)-.5;
        float depth = abs(rib)-.225;
        float detail = 1.-smoothstep(.22,.54,width);
        float tread = mix(.45,1.-smoothstep(-width,width,depth),detail);
        slope += sign(rib)*pad*detail*(1.-smoothstep(0.,width,abs(depth)))*(.009/width);
        vec3 safety = mix(vec3(.84,.435,.042),vec3(.205,.167,.115),tread*pad*.83);
        diffuseColor.rgb = mix(diffuseColor.rgb,safety,paint);
        vec3 wetTile=mix(vec3(.51,.56,.59),vec3(.11,.65,.65),smoothstep(.31,.48,wetSpot.z));
        diffuseColor.rgb *= mix(vec3(1.),wetTile,slick)*tracks.a*(.995+.147*(grain.r-.5)+.61*(grain.g-.85));
        diffuseColor.rgb *= .87 + .1*path + .095*max(0.,cos(p.x*1.87+.7));
        diffuseColor.rgb *= 1.-dirt*vec3(.18,.24,.31);
        occlusion *= 1.-.22*recess;
    `).replace('#include <roughnessmap_fragment>', `
        float dry = plate.a-.19*polish+.11*(.5-tracks.r)+.54*(grain.g-.85)+.13*(1.-tracks.a)+.088*paint;
        float roughnessFactor = mix(clamp(dry,.29,.98),.24,slick);
    `).replace('#include <normal_fragment_maps>', `
        normal = normalize(mat3(viewMatrix)*vec3(slope.x,1.,slope.y));
    `).replace('#include <opaque_fragment>', `
        outgoingLight *= occlusion;
        vec2 uv = mirrored.xy/mirrored.w;
        uv += (.003*vec2(grain.r-.5,tracks.r-.5)+slope*.012)*(1.-slick);
        float grazing = pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),5.);
        float f0 = mix(.04,.0204,slick);
        float reflectance = mix(f0,1.,grazing);
        float film = mix(.62+.38*polish,1.,slick);
        float gloss = reflectance*film*(1.-.59*paint)*(1.-recess)*occlusion;
        float blur = mix(clamp(roughnessFactor*5.3,1.8,4.7),.58,slick);
        vec3 bounced = textureLod(mirrorImage, uv, blur).rgb;
        // Compress the dry reflection of the white diffusers, not colored LEDs.
        float glare = max(0.,dot(bounced,vec3(.213,.715,.072))-.85);
        bounced /= 1.+(.53-.19*polish)*(1.-slick)*glare;
        outgoingLight = mix(outgoingLight, min(bounced,vec3(9.)), gloss);
        #include <opaque_fragment>`);
  };
  floor.material = surface;
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let last = -Infinity;
  let dirty = true;
  function resize(width,height) {
    // Keep the film isotropic in portrait as well as landscape. Bound its
    // pixel cost independently of adaptive main-view resolution changes.
    const scale=Math.min(1,devicePixelRatio*.67,Math.sqrt((compact||!hdr?245760:648000)/Math.max(1,width*height)));
    floor.getRenderTarget().setSize(Math.max(1,Math.ceil(width*scale)),Math.max(1,Math.ceil(height*scale)));
    dirty=true;
  }
  floor.onBeforeRender = function (...args) {
    if (dirty) {
      // The reflected camera inherits the layer mask on its first draw. Do
      // not let the coolant material sample the very target it is writing.
      const layers=args[2].layers;
      const mask=layers.mask;
      layers.disable(1);
      layers.disable(3);
      layers.enable(2);
      layers.enable(4);
      layers.enable(5);
      layers.enable(6);
      layers.enable(7);
      try { refresh.apply(floor,args); } finally { layers.mask=mask; }
      dirty = false;
    }
  };
  function update(state, job, seconds, moving) {
    footprint.set(state.player / 60, state.lane / 60);
    const trench = state.grid || state.storm;
    section.value = trench ? 1 : 0;
    const ticket=state.aisle?.tickets.coolant;
    const leak = !trench && (!state.aisle||ticket) && (state.plant ? {bay:state.jobs[0][1]} :
      job.type === 'coolant' ? job : state.history.find(item => item.type === 'coolant'));
    let radius;
    if(state.plant)radius=shoreline(state.plant);
    else if(ticket)radius=ticketRadius(ticket)+.03;
    else {
      const fixed=leak!==job||state.phase==='clear'||state.phase==='done';
      const fit=fixed?1:state.step&&state.phase==='work'?state.progress:0;
      radius=poolRadius(fit,leak?.errors??state.jobErrors)+.03;
    }
    probe.set(leak ? leak.bay * .8 + .285 : 0,.715,leak?radius:-1);
    if (state.reduced || moving || seconds < last || seconds - last > (compact ? .13 : .066)) {
      dirty = true;
      last = seconds;
    }
  }
  return { update, resize, reflection:{texture,matrix:mirror.uniforms.textureMatrix.value} };
}

// Build a linear, high-dynamic-range light probe for the indoor metalwork.
// The narrow strips exceed display white and remain visible on rough metals
// after the renderer filters them into the different specular lobes.
export function lightProbe() {
  const w=512,h=256;
  const data=new Float32Array(w*h*4);
  for(let i=0;i<w;i++){
    const azimuth=(i/w-.5)*Math.PI*2;
    const a=Math.cos(azimuth),b=Math.sin(azimuth);
    for(let j=0;j<h;j++) {
      const pitch=((j+.5)/h-.5)*Math.PI;
      const y=Math.sin(pitch), k=Math.cos(pitch);
      const x=a*k,z=b*k;
      let light=y<-.27?.139:.062;
      let warm=0,cool=0;
      if (y>.07) {
        const u=x*2.82/y, v=z*2.82/y;
        const slots=Math.abs(v-2.32*Math.round(v/2.32));
        const lightRun=(u+9.6)%3.28;
        if (slots<.16&&Math.abs(u)<9.5&&Math.abs(v)<4.9&&lightRun<3.06) {
          light=8.2;
          if(v<0)cool=1.78;
          else warm=1.61;
        } else light=.094+Math.max(0,.23-slots)*.42;
      }
      if (Math.abs(y)<.36) {
        const ray=Math.max(.01,Math.abs(z));
        light=.014+.067*Number(Math.abs((x/ray*2.4)%1)<.15);
        if (Math.abs(x)>.943) warm+=.32;
        if (z<0)cool+=Math.pow(Math.abs(Math.sin(x/ray*16.2)),16)*.79;
      }
      const index=(j*w+i)*4;
      data[index]=light+warm;
      data[index+1]=light*1.08+cool*.58+warm*.62;
      data[index+2]=light*1.14+cool+warm*.31;
      data[index+3]=1;
    }
  }
  const env=new DataTexture(data,w,h,RGBAFormat,FloatType);
  env.needsUpdate=true;
  return env;
}

// Fixtures and the banks of status LEDs are long emitters. Approximate their
// diffuse spill once per fragment rather than issuing hundreds of point lights.
export function finishPlant(root, worn, illumination) {
  const modified=new Set();
  root.traverse(object=>{
    const material=object.material;
    if(!material?.isMeshStandardMaterial||modified.has(material))return;
    modified.add(material);
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{scuffs:{value:worn}, aisleLight:illumination});
      shader.vertexShader='varying vec3 roomPoint;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`
          #include <project_vertex>
          roomPoint=cameraPosition + (vec4(mvPosition.xyz,0.)*viewMatrix).xyz;`);
      shader.fragmentShader=`
        varying vec3 roomPoint;
        uniform sampler2D scuffs;
        uniform vec3 aisleLight;
      `+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=roomPoint;
        float kick=1.-smoothstep(.045,.47,p.y);
        #ifdef USE_MAP
          // Preserve the cabinet inserts' own finishes and printed legends.
          diffuseColor.rgb*=.96-.07*kick;
        #else
          vec2 surfaceUV=vec2(p.x+.84*p.z,p.y+.56*p.z);
          vec3 fine=texture2D(scuffs,surfaceUV*.93).rgb;
          float stain=texture2D(scuffs,surfaceUV*.257).r;
          float enamel=step(.14,metalness)*(1.-step(.56,metalness));
          float edge=0.;
          #ifdef USE_ROUGHNESSMAP
            vec2 rimUV=min(vRoughnessMapUv,1.-vRoughnessMapUv);
            edge=1.-smoothstep(.002,.028,min(rimUV.x,rimUV.y));
          #endif
          float rub=smoothstep(.29,.76,.64*stain+.36*fine.r);
          float dirt=(.062+.29*kick+.12*edge)*(1.-rub);
          float grains=fine.g-.85;
          float flake=smoothstep(.58,.9,fine.r+grains);
          float nick=enamel*smoothstep(.28,.82,fine.b*(.7+.38*kick)+flake*(.62*edge+.146*kick));
          diffuseColor.rgb*=.988-.068*enamel+.49*grains+.083*(fine.r-.5)-dirt*vec3(.56,.72,.88);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.172,.197,.219)*(.68+fine.r),nick);
        #endif
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        #ifndef USE_MAP
          float finish=.067*metalness+enamel*(.124+.125*(.5-rub));
          roughnessFactor=mix(clamp(roughnessFactor+finish+.49*grains+.39*dirt,.18,1.),.31,nick);
        #endif
      `).replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        #ifndef USE_MAP
          metalnessFactor=mix(metalnessFactor*(1.-.32*enamel),.74,nick);
        #endif
      `).replace('#include <opaque_fragment>',`
        vec3 normWorld=inverseTransformDirection(normal, viewMatrix);
        float row=exp(-abs(p.z)*1.94)*(1.-smoothstep(1.8,2.4,p.y));
        float strip=pow(.5+.5*cos((p.x-.64)*2.19),4.);
        float panel=1.-smoothstep(.7,3.45,abs(p.z-1.1));
        float work=strip*panel;
        float rim=pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),3.);
        float reflection=clamp(.105 + rim*.28 + metalnessFactor*.35,.0,.72);
        vec3 spill=vec3(.01,.017,.024)*row*(.4+strip)*(.93+.51*normWorld.z);
        outgoingLight*=mix(1., .70+.26*work+.16*panel, aisleLight.y);
        outgoingLight+=aisleLight.x*(spill*(reflection+diffuseColor.rgb)
          +vec3(.37,.387,.409)*work*max(0.,normWorld.y*.46+normWorld.z*.51)*diffuseColor.rgb);
        #ifndef USE_ENVMAP
          // A byte attachment clips channels independently. Keep the hue
          // of sunlit safety paint when it runs out of headroom.
          outgoingLight/=max(1.,max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)));
        #endif
        #include <opaque_fragment>`);
    };
  });
}

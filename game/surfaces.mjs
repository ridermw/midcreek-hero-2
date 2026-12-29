import {
  DataTexture, FloatType, LinearMipmapLinearFilter, MeshStandardMaterial, PlaneGeometry, RepeatWrapping,
  RGBAFormat, Vector2, Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { painted, seeded } from './fabrication.mjs';

// A roughness plate: ragged polish tracks, drag scratches, fine powder and
// disjointed fingerprint ridges. It affects specular response, not the albedo.
export function wear() {
  const random = seeded(8294);
  const map = painted(512, 512, (c, w, h) => {
    const grit = c.createImageData(w, h);
    for (let i = 0; i < grit.data.length; i += 4) {
      const value = 194 + random() * 58;
      grit.data[i] = grit.data[i + 1] = grit.data[i + 2] = value;
      grit.data[i + 3] = 255;
    }
    c.putImageData(grit, 0, 0);
    for (let i = 0; i < 550; ++i) {
      c.strokeStyle = i % 5 ? '#61687134' : '#ffffff9a';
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
      c.strokeStyle = '#544e4066';
      for (let r = 2; r < 15; r += 1.75) {
        c.beginPath();
        c.ellipse(0, 0, r, r * 1.6, .25, random(), 3.7 + random() * 2);
        c.stroke();
      }
      c.restore();
    }
  }, false);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

function tileMap() {
  const random = seeded(993);
  return painted(1536, 1536, (c, w) => {
    const size = w / 8;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = i * size, y = j * size;
      const shade = Math.round(148 + 22 * random());
      c.fillStyle = 'rgb(' + [shade, shade + 5, shade + 7] + ')';
      c.fillRect(x, y, size, size);
      c.fillStyle = '#344147bc';
      c.fillRect(x, y, size, 1.45);
      c.fillRect(x, y, 1.45, size);
      c.fillStyle = '#eff5f6b5';
      c.fillRect(x + 1.5, y + 1.5, size - 2, .95);
      c.fillRect(x + 1.5, y + 1.5, .95, size - 2);
      if (i % 2 === 0 && j === 0) {
        for (let a = 0; a < 11; a++) for (let b = 0; b < 4; b++) {
          c.fillStyle = '#374347';
          c.fillRect(x + 10 + a * 16, y + 10 + b * 44, 6, 37);
          c.fillStyle = '#b3bdc2';
          c.fillRect(x + 16 + a * 16, y + 11 + b * 44, 1.5, 37);
        }
      }
      for (const dx of [7, size - 7]) for (const dy of [7, size - 7]) {
        c.fillStyle = '#515e653d';
        c.beginPath();
        c.arc(x + dx, y + dy, 1.6, 0, Math.PI * 2);
        c.fill();
      }
    }
    const data = c.getImageData(0, 0, w, w);
    for (let i = 0; i < data.data.length; i += 4) {
      const grain = (random() + random() - 1) * 14;
      for (let b = i; b < i + 3; b++) data.data[b] += grain;
    }
    c.putImageData(data, 0, 0);
    // Rubber transfer follows the two caster tracks on the clear path.
    for(let j=0;j<95;j++){
      const x=random()*w;
      const offset=(random()-.5)*238;
      const length=75+random()*288;
      for(const side of [-1,1]){
        const y=855+offset+side*68;
        c.beginPath();
        c.moveTo(x,y);
        c.bezierCurveTo(x-length*.11,y+10,x-length*.42,y+3,x-length,y+3);
        c.lineWidth=1+random()*7;
        c.strokeStyle=side>0?'#453a3012':'#32312b11';
        c.stroke();
      }
    }
    for (let scuff = 0; scuff < 235; scuff++) {
      const x = random() * w, y = random() * w;
      const d = random() * 85;
      c.lineWidth = 1 + random() * 8;
      c.strokeStyle = scuff % 4 ? '#3f37300f' : '#4c382e1c';
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + d, y - 11, x + d * 1.7, y + random() * 40);
      c.stroke();
    }
  });
}

export function raisedFloor(scene, renderer, worn, compact) {
  const map = tileMap();
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(10, 10);
  const canReflect = renderer.extensions.has('EXT_color_buffer_float');
  const floor = new Reflector(new PlaneGeometry(48, 48), {
    textureWidth: compact ? 320 : 640, textureHeight: compact ? 320 : 448, multisample: 0,
  });
  const mirror = floor.material;
  const refresh = floor.onBeforeRender;
  const texture = floor.getRenderTarget().texture;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  const footprint = new Vector2();
  const probe = new Vector3();
  const section = { value:0 };
  const surface = new MeshStandardMaterial({
    color: 0xd9dfe1, roughness: .45, metalness: .075, map, roughnessMap: worn,
    bumpMap: map, bumpScale: .0017,
  });
  surface.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      mirrorImage: mirror.uniforms.tDiffuse, mirrorPose: mirror.uniforms.textureMatrix,
      boots: { value: footprint }, wetSpot: { value: probe }, cutaway:section,
    });
    shader.vertexShader = 'uniform mat4 mirrorPose; varying vec4 mirrored; varying vec2 floorPos;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        mirrored = mirrorPose * vec4(position, 1.);
        floorPos = vec2(position.x, -position.y);`);
    shader.fragmentShader = `
      uniform sampler2D mirrorImage;
      uniform vec2 boots;
      uniform vec3 wetSpot;
      uniform float cutaway;
      varying vec4 mirrored;
      varying vec2 floorPos;
      float boxDistance(vec2 p, vec2 size) { return length(max(abs(p) - size, 0.)); }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = floorPos;
        if(cutaway>.5 && abs(p.x)<5.952 && abs(p.y-1.805)<.765)discard;
        float rackD = min(boxDistance(p - vec2(-1.2,-.54), vec2(3.59,.54)),
                          boxDistance(p - vec2(5.6,-.54), vec2(2.38,.54)));
        float occlusion = 1. - .65*exp(-rackD*10.) - .18*exp(-rackD*2.15);
        vec2 off = p - boots;
        occlusion *= 1.-.30*exp(-dot(off,off)*9.);
        occlusion *= 1.-.43*exp(-max(p.y+5.35,0.)*4.);
        float wearValue = texture2D(roughnessMap, p*.39).g;
        float edge = min(abs(p.y-1.53),abs(p.y-2.87));
        float aa = clamp(fwidth(p.y),.0002,.021);
        float line = 1.-smoothstep(.021-aa,.021+aa,edge);
        float gap = abs(mod(p.x+1.6,3.2)-1.6);
        float ramp = 1.-smoothstep(.34,.36,gap);
        float rib = 1.-smoothstep(.065,.075,abs(p.y-1.53));
        float paint = max(line, rib*ramp);
        vec3 safety = mix(vec3(.95,.48,.033),vec3(.19,.165,.12),
          step(.55,fract((p.x+p.y)*12.))*ramp*rib*.77);
        diffuseColor.rgb = mix(diffuseColor.rgb, safety, paint*smoothstep(.42,.89,wearValue));
        float slick = wetSpot.z * (1.-smoothstep(.25,.91,length(p-wetSpot.xy)+.27*(wearValue-.85)));
        float grime = texture2D(roughnessMap, p*.167 + .03).g;
        float lane = smoothstep(.35,1.85,p.y)*(1.-smoothstep(2.,3.5,p.y));
        diffuseColor.rgb *= mix(1.,.54,slick) * (.75+.29*grime);
        diffuseColor.rgb *= .86 + .15*lane + .11*max(0.,cos(p.x*1.87+.7));
        diffuseColor.rgb *= 1.-.085*pow(1.-clamp(rackD*2.,0.,1.),2.)*(1.-wearValue);
    `).replace('#include <opaque_fragment>', `
        outgoingLight *= occlusion;
        ${canReflect ? `
        vec2 uv = mirrored.xy/mirrored.w;
        uv += .008 * (wearValue-.85);
        float fresnel = pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),4.);
        float gloss = (.17 + .46*fresnel + .2*slick)*occlusion;
        vec3 bounced = textureLod(mirrorImage, uv, (1.77*wearValue+.25)*(1.-.9*slick)).rgb;
        outgoingLight = mix(outgoingLight, min(bounced,vec3(4.1)), gloss);
        ` : ''}
        #include <opaque_fragment>`);
  };
  floor.material = surface;
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let last = -Infinity;
  let dirty = true;
  floor.onBeforeRender = function (...args) {
    if (canReflect && dirty) {
      // The reflected camera inherits the layer mask on its first draw. Do
      // not let the coolant material sample the very target it is writing.
      const layers=args[2].layers;
      const mask=layers.mask;
      layers.disable(1);
      layers.disable(3);
      layers.enable(2);
      layers.enable(4);
      try { refresh.apply(floor,args); } finally { layers.mask=mask; }
      dirty = false;
    }
  };
  function update(state, job, seconds, moving) {
    footprint.set(state.player / 60, state.lane / 60);
    section.value=state.grid?1:0;
    const leak = job.type === 'coolant' ? job : state.history.find(item => item.type === 'coolant');
    probe.set(leak ? leak.bay * .8 + .4 : 0, .51, leak&&!state.grid ? 1 : 0);
    if (state.reduced || moving || seconds < last || seconds - last > (compact ? .13 : .066)) {
      dirty = true;
      last = seconds;
    }
  }
  return { update, reflection:canReflect?{texture,matrix:mirror.uniforms.textureMatrix.value}:undefined };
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
        vec2 surfaceUV=vec2(p.x+.37*p.z,p.y+.59*p.z);
        vec2 wearSample=vec2(texture2D(scuffs,surfaceUV*.93).g,texture2D(scuffs,surfaceUV*.229).b);
        float grains=wearSample.x-.849;
        float kick=1.-smoothstep(.045,.47,p.y);
        float dirt=(.96-wearSample.y)*kick*1.59;
        float nick=smoothstep(.044,.14,.72-wearSample.x);
        diffuseColor.rgb*=clamp(vec3(.955+.47*grains)-dirt*vec3(.49,.6,.71),.47,1.16);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.144,.169,.177),nick*.33);
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.46*grains+kick*.074, .16, 1.);
      `).replace('#include <opaque_fragment>',`
        vec3 normWorld=inverseTransformDirection(normal, viewMatrix);
        float row=exp(-abs(p.z)*1.94)*(1.-smoothstep(1.8,2.4,p.y));
        float strip=pow(.5+.5*cos((p.x-.64)*2.19),4.);
        float panel=1.-smoothstep(.7,3.45,abs(p.z-1.1));
        float work=strip*panel;
        float rim=pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),3.);
        float reflection=clamp(.105 + rim*.28 + metalnessFactor*.35,.0,.72);
        vec3 spill=vec3(.006,.042,.087)*row*(.4+strip)*(.93+.51*normWorld.z);
        outgoingLight*=mix(1., .70+.26*work+.16*panel, aisleLight.y);
        outgoingLight+=aisleLight.x*(spill*(reflection+diffuseColor.rgb)
          +vec3(.57,.62,.63)*work*max(0.,normWorld.y*.46+normWorld.z*.51)*diffuseColor.rgb);
        #include <opaque_fragment>`);
    };
  });
}

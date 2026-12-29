import {
  Color, LinearMipmapLinearFilter, MeshStandardMaterial, PlaneGeometry, RepeatWrapping,
  Vector2, Vector3,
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
      const shade = Math.round(154 + 14 * random());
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
  const surface = new MeshStandardMaterial({
    color: 0xd9dfe1, roughness: .56, metalness: .12, map, roughnessMap: worn,
    bumpMap: map, bumpScale: .0017,
  });
  surface.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      mirrorImage: mirror.uniforms.tDiffuse, mirrorPose: mirror.uniforms.textureMatrix,
      boots: { value: footprint }, wetSpot: { value: probe },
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
      varying vec4 mirrored;
      varying vec2 floorPos;
      float boxDistance(vec2 p, vec2 size) { return length(max(abs(p) - size, 0.)); }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 p = floorPos;
        float rackD = min(boxDistance(p - vec2(-1.2,-.54), vec2(3.59,.54)),
                          boxDistance(p - vec2(5.6,-.54), vec2(2.38,.54)));
        float occlusion = 1. - .65*exp(-rackD*10.) - .18*exp(-rackD*2.15);
        vec2 off = p - boots;
        occlusion *= 1.-.30*exp(-dot(off,off)*9.);
        occlusion *= 1.-.43*exp(-max(p.y+5.35,0.)*4.);
        float wearValue = texture2D(roughnessMap, p*.39).g;
        float edge = min(abs(p.y-1.53),abs(p.y-2.87));
        float aa = min(.025,fwidth(p.y));
        float line = 1.-smoothstep(.021-aa,.021+aa,edge);
        float gap = abs(mod(p.x+1.6,3.2)-1.6);
        float ramp = 1.-smoothstep(.34,.36,gap);
        float rib = 1.-smoothstep(.065,.075,abs(p.y-1.53));
        float paint = max(line, rib*ramp);
        vec3 safety = mix(vec3(.95,.48,.033),vec3(.19,.165,.12),
          step(.55,fract((p.x+p.y)*12.))*ramp*rib*.77);
        diffuseColor.rgb = mix(diffuseColor.rgb, safety, paint*smoothstep(.42,.89,wearValue));
        float slick = wetSpot.z * (1.-smoothstep(.25,.91,length(p-wetSpot.xy)+.27*(wearValue-.85)));
        diffuseColor.rgb *= mix(1.,.6,slick);
    `).replace('#include <opaque_fragment>', `
        outgoingLight *= occlusion;
        ${canReflect ? `
        vec2 uv = mirrored.xy/mirrored.w;
        uv += .003 * (wearValue-.85);
        float fresnel = pow(1.-clamp(dot(normal, normalize(vViewPosition)),0.,1.),4.);
        float gloss = (.09 + .32*fresnel + .16*slick)*occlusion;
        vec3 bounced = textureLod(mirrorImage, uv, 2.25*wearValue*(1.-slick)).rgb;
        outgoingLight = mix(outgoingLight, min(bounced,vec3(3.)), gloss);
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
      refresh.apply(floor, args);
      dirty = false;
    }
  };
  return (state, job, seconds, moving) => {
    footprint.set(state.player / 60, state.lane / 60);
    const leak = job.type === 'coolant' ? job : state.history.find(item => item.type === 'coolant');
    probe.set(leak ? leak.bay * .8 + .4 : 0, .51, leak ? 1 : 0);
    if (state.reduced || moving || seconds - last > (compact ? .13 : .066)) {
      dirty = true;
      last = seconds;
    }
  };
}

// Create a probe with broad luminous ceiling panels, louvres and dark rack faces.
// Geometry is lit by this low-frequency room response even in shadow.
export function lightProbe() {
  const horizon = new Color(0x536779);
  const zenith = new Color(0xb2c5d0);
  const floor = new Color(0x667072);
  const env = painted(1024, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    for (const [position, color] of [[0, zenith], [.42, horizon], [.55, new Color(0x273444)], [1, floor]]) {
      g.addColorStop(position, '#' + color.getHexString());
    }
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i++) {
      const x = i * w / 28;
      c.fillStyle = i % 4 ? '#0d1b29' : '#495962';
      c.fillRect(x, 181, 34, 113);
      c.fillStyle = i % 8 ? '#add9ea' : '#ffd297';
      c.fillRect(x + 3, 198, 1.5, 85);
      if (i % 2 === 0) {
        c.fillStyle = '#ffffff';
        c.fillRect(x, 112, 68, 17);
        c.fillRect(x, 171, 68, 6);
      }
    }
  });
  return env;
}

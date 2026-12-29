import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, seeded } from './fabrication.mjs';
import { readings } from './shift.mjs';

const { sin, cos, PI } = Math;
const { clamp, damp, smoothstep } = T.MathUtils;
const tau = PI * 2;
const v = (...xyz) => new T.Vector3(...xyz);
const channels = [
  ['Power', '#ffcf36', 'M13 1 3 14h7l-1 9 12-14h-8z'],
  ['Coolant', '#43e1d1', 'M12 1Q3 12 4 16A8 8 0 0 0 20 16Q21 12 12 1Z'],
  ['Thermal', '#ff955a', 'M9 4a3 3 0 0 1 6 0v8a6 6 0 1 1-6 0Z'],
  ['Network', '#6fcaff', 'M9 2h6v6H9zM11 8h2v4h7v4h-2v-2H6v2H4v-4h7zM2 16h6v6H2zm14 0h6v6h-6z'],
];

function lcd(c, bay, status, values, primary, sampled, probe) {
  const white = '#f5ffff', mint = '#78ffdf';
  const accent = channels[primary][1];
  function text(str, x, y, size, color, align, max) {
    c.font = 'bold ' + size + 'px Arial, sans-serif';
    c.textAlign = align;
    c.fillStyle = color;
    c.fillText(str, x, y, max);
  }
  function icon(i, x, y, size) {
    c.save();
    c.translate(x, y);
    c.scale(size / 24, size / 24);
    c.fillStyle = channels[i][1];
    c.fill(new Path2D(channels[i][2]));
    c.restore();
  }
  c.fillStyle = '#06141d';
  c.fillRect(0, 0, 704, 880);
  c.fillStyle = '#173442';
  c.fillRect(0, 0, 704, 100);
  c.textBaseline = 'middle';
  c.strokeStyle = mint;
  c.lineWidth = 8;
  c.stroke(new Path2D('M28 42V24H46M65 24H83V42M83 59V77H65M46 77H28V59'));
  if (sampled) c.stroke(new Path2D('M38 49l13 13 23-26'));
  else { c.fillStyle = mint; c.fillRect(48, 43, 15, 15); }
  text('B' + String(bay + 7).padStart(2, '0'), 108, 55, 78, white, 'left', 226);
  text(status, 675, 55, 59, status === 'ALARM' ? '#ff936a' : mint, 'right', 306);

  c.save();
  c.translate(352, 356);
  const angle = n => (.79 + 1.42 * n / 100) * PI;
  function arc(n, color) {
    c.beginPath();
    c.arc(0, 0, 181, angle(0), angle(n));
    c.strokeStyle = color;
    c.lineWidth = 32;
    c.stroke();
  }
  const n = probe ? Math.round(probe.deflection*100) : values[primary];
  arc(100, '#26414c');
  c.shadowColor = accent;
  c.shadowBlur = 17;
  arc(n, accent);
  c.shadowBlur = 0;
  for (let i = 0; i <= 100; i += 5) {
    c.save();
    c.rotate(angle(i));
    c.fillStyle = i <= n ? white : '#88a7b0';
    c.fillRect(205, -4, i % 10 ? 11 : 24, 8);
    c.restore();
  }
  c.save();
  c.rotate(angle(n));
  c.fillStyle = white;
  c.fill(new Path2D('M152 0L207-18V18Z'));
  c.restore();
  text(probe?.reading ?? n + '%', 0, -9, probe?100:148, white, 'center', 296);
  text((probe?.channel ?? channels[primary][0]).toUpperCase(), 0, 90, 58, accent, 'center', 267);
  c.restore();

  let y = 556;
  if(probe) {
    text(probe.reference,352,555,78,white,'center',612);
    text(probe.extra,352,677,78,mint,'center',612);
    c.fillStyle='#1b3541';
    c.fillRect(30,758,644,83);
    text('SAMPLE   /   HOLD',352,804,46,mint,'center',585);
  } else for (let i = 0; i < 4; i++) {
    if (i === primary) continue;
    c.fillStyle = '#29414b';
    c.fillRect(30, y - 54, 644, 4);
    icon(i, 20, y - 35, 70);
    text(channels[i][0], 107, y + 3, 65, '#e0f4fc', 'left', 338);
    text(values[i] + '%', 675, y + 3, 74, channels[i][1], 'right', 220);
    y += 115;
  }
  const glint = c.createLinearGradient(0, 0, 690, 880);
  glint.addColorStop(0, '#b3edff20');
  glint.addColorStop(.28, '#b3edff0a');
  glint.addColorStop(.281, '#b3edff00');
  glint.addColorStop(1, '#b3edff07');
  c.fillStyle = glint;
  c.fillRect(0, 0, 704, 880);
}

// Opaque, but in the late queue: the trace paths intentionally ignore scene depth.
const foreground = { transparent: true, blending: T.NoBlending, depthWrite: true };

function finish() {
  const rand = seeded(156);
  const grain = painted(384, 384, (c, w, h) => {
    const pixels = c.createImageData(w, h);
    for (let y = 0, k = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        pixels.data[k++] = rand() * 255;
        pixels.data[k++] = (x + 2 * y) % 8 < 3 ? 216 : 60;
        pixels.data[k++] = 0;
        pixels.data[k++] = 255;
      }
    }
    c.putImageData(pixels, 0, 0);
    c.strokeStyle = '#ffffffa3';
    for (let i = 0; i < 124; i++) {
      const x = rand() * w, y = rand() * h;
      c.lineWidth = .6 + rand();
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + rand() ** 3 * 36, y + rand() * 8 - 4);
      c.stroke();
    }
  }, false);
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  const material = new T.MeshStandardMaterial({ ...foreground, vertexColors: true, map: grain });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 finish; varying vec2 stock;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n stock=finish;');
    shader.fragmentShader = 'varying vec2 stock;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 marks = texture2D(map,vMapUv).rgb;
        float cloth = smoothstep(.78,.9,stock.x);
        float tooth = texture2D(map,vMapUv*.27).r-.5;
        float stain = texture2D(map,vMapUv*.042).r-.5;
        diffuseColor.rgb *= 1.+.28*tooth+.18*stain+.2*(marks.r-.5)+cloth*.4*(marks.g-.5);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.65,.69,.68),marks.b*(.05+.65*stock.y));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = stock.x + .13*tooth;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = stock.y;')
      .replace('#include <opaque_fragment>', `
        // Soft close bounce keeps the foreground model readable in a dark aisle.
        float key = max(0.,dot(normal,vec3(-.49,.74,.46)));
        float edge = 1.-max(0.,dot(normal,normalize(vViewPosition)));
        outgoingLight += diffuseColor.rgb*(.13+.39*key);
        outgoingLight += vec3(.67,.85,1.)*(pow(edge,3.)*.065+stock.y*.24*pow(key,12.));
        #include <opaque_fragment>`);
  };
  return material;
}

// Model in millimetres, face toward +Z. Split the end caps for crisp planar normals.
function shell(rings, closed = true) {
  const n = rings[0].length, points = rings.flat(), indices = [];
  for (let row = 1; row < rings.length; row++) {
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = (row - 1) * n + i, b = (row - 1) * n + (i + 1) % n;
      indices.push(a, b, a + n, b, b + n, a + n);
    }
  }
  if (closed) {
    for (const end of [rings[0].slice().reverse(), rings.at(-1)]) {
      const k = points.length;
      points.push(...end);
      for (let i = 1; i < n - 1; i++) indices.push(k, k + i, k + i + 1);
    }
  }
  const g = new T.BufferGeometry().setFromPoints(points);
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

const rubber = 0x202a34, recess = 0x0a1218, blaze = 0xff681d;
const alloy = [0xb3c2c8, .36, .68], pewter = [0x657684, .46, .55];
const canvas = [0x244565, .93, 0], webbing = [0x1c2b3a, .94, 0];
const suede = [0xca8846, .83, .01], welt = [0xffcf7a, .83, 0];

class Batch {
  pieces = [];

  put(paint, g) {
    const [rgb, rough, metal] = Array.isArray(paint) ? paint : [paint, .66, .02];
    const tint = new T.Color(rgb), pos = g.attributes.position, count = pos.count;
    const color = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const stock = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      tint.toArray(color, i * 3);
      uv[i * 2] = (pos.getX(i) + .61 * pos.getZ(i)) / 79;
      uv[i * 2 + 1] = (pos.getY(i) - .33 * pos.getZ(i)) / 79;
      stock[i * 2] = rough;
      stock[i * 2 + 1] = metal;
    }
    g.setAttribute('color', new T.BufferAttribute(color, 3));
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    g.setAttribute('finish', new T.BufferAttribute(stock, 2));
    this.pieces.push(g);
  }

  plate(paint, x, y, face, w, h, depth, r = 1, tilt = 0) {
    const cut = Math.min(r * .72, depth * .32, 3);
    const rings = [[-depth, cut], [cut - depth, 0], [-cut, 0], [0, cut]];
    const g = shell(rings.map(([z, inset]) => Array.from({ length: 12 }, (_, i) => {
      const a = Math.floor(i / 3) * PI / 2 + (i % 3) * PI / 4;
      return v((i < 3 || i >= 9 ? 1 : -1) * (w / 2 - r) + cos(a) * (r - inset),
        (i < 6 ? 1 : -1) * (h / 2 - r) + sin(a) * (r - inset), z);
    })));
    this.put(paint, g.rotateZ(tilt).translate(x, y, face));
  }

  disc(paint, x, y, face, radius, depth, n = 20) {
    this.put(paint, new T.CylinderGeometry(radius, radius, depth, n)
      .rotateX(PI / 2).translate(x, y, face - depth / 2));
  }

  line(paint, radius, points) {
    this.put(paint, new T.TubeGeometry(new T.CatmullRomCurve3(points), points.length, radius, 5));
  }

  build() { return mergeGeometries(this.pieces); }
}

function housing(p) {
  p.plate(rubber, 0, 0, 11, 86, 163, 30, 12);
  p.plate(blaze, 0, 1, 15, 91, 159, 31, 11);
  p.plate(recess, 0, 1, 16, 84, 157, 6, 10);
  p.plate(pewter, 0, 1, 18, 81, 154, 5, 9);
  p.plate(recess, 0, 20, 19, 79, 97, 4, 6);
  p.plate(alloy, 0, 20, 20, 77, 95, 3, 5);
  p.plate(rubber, 0, 20, 21.2, 75, 93, 3, 4);
  p.plate(recess, 0, 20, 21.65, 72.5, 90, 2, 2);
  p.plate(rubber, 0, 66.2, 24, 74, 3.7, 5, 1.7);
  p.plate(rubber, 0, 79, 13, 51, 21, 28, 6);
  p.plate(pewter, 0, 85, 14, 39, 11, 20, 3);
  for (let x = -14; x <= 14; x += 4) p.plate(recess, x, 86, 14.7, 2, 7, 2, .9);
  p.plate(rubber, 0, 74, 20, 48, 11, 8, 4);
  p.plate(recess, 0, 74, 20.5, 43, 7, 2, 3);
  for (const s of [-1, 1]) {
    p.plate(blaze, 36 * s, 67, 21, 23, 36, 40, 8);
    p.plate(blaze, 33 * s, -70, 20, 23, 29, 38, 7);
    p.plate(rubber, 44 * s, 8, 16.3, 4.8, 70, 34, 2);
    for (let i = 0; i < 10; i++) {
      p.plate(blaze, 44 * s, 39 - 6.6 * i, 17.7, 6, 3.3, 36, 1.3, -.28 * s);
    }
    for (const y of [55, 61, 80, -64, -79]) {
      p.plate(0xd84713, (y > 0 ? 45 : 42) * s, y, 21.4, 6, 2.2, 38, 1, -.33 * s);
    }
    for (const y of [74, -72]) {
      const x = (y > 0 ? 34 : 31) * s;
      p.disc(recess, x, y, 21.4, 4.5, 2, 12);
      p.disc(alloy, x, y, 22, 3.1, 1, 12);
      p.disc(recess, x, y, 22.25, 1.6, .5, 6);
    }
  }
  p.plate(rubber, 0, -48, 18.6, 67, 34, 4, 10);
  p.disc(recess, -15, -48, 20.1, 14, 3);
  p.disc(alloy, -15, -48, 21, 12.6, 3);
  p.disc(recess, -15, -48, 21.7, 11.3, 3);
  p.disc(recess, 16, -48, 19.4, 13, 2);
  for (let i = 0; i < 4; i++) {
    const a = (i - 1.5) * 1.24;
    p.plate(channels[i][1], 16 + sin(a) * 14, -48 + cos(a) * 14, 20, 3, 3.8, 3, 1, -a);
  }
  for (let i = -3; i <= 3; i++) p.plate(recess, i * 4, -71, 18.4, 2.2, 7, 1, 1, -.36);
}

function controls(p, knob) {
  p.disc(0xce501c, -15, -48, 25.3, 10, 5);
  p.disc(0xffb232, -15, -48, 25.8, 9, 1);
  for (const s of [-1, 1]) {
    p.plate(recess, -15 + s * 1.9, -48, 26.2, 2.3, 10, 1, .6, -.39);
  }
  knob.disc(alloy, 0, 0, 21, 11.5, 2.8, 28);
  knob.disc(rubber, 0, 0, 26, 10, 5.5, 28);
  for (let i = 0; i < 16; i++) {
    const a = tau * i / 16;
    knob.plate(0x3e4a51, 10 * sin(a), 10 * cos(a), 25.8, 1.5, 1.4, 5.3, .55, -a);
  }
  knob.disc(pewter, 0, 0, 26.6, 8, 1);
  knob.plate(0xffe3a9, 0, 5.6, 27, 2.6, 8.4, 1.5);
}

// Tailor a superelliptic tube around the joints. Panels and seams use the
// same varying cross-sections so the reinforcement hugs the glove.
function tailor(p, rows, up, exponent = .83) {
  const path = rows.map(([x, y, z]) => v(x, y, z));
  const round = n => Math.sign(n) * Math.abs(n) ** exponent;
  const cuts = rows.map(([, , , w, h, fold = 0], i) => {
    const axis = path[Math.min(path.length - 1, i + 1)].clone()
      .sub(path[Math.max(0, i - 1)]).normalize();
    const side = axis.clone().cross(up).normalize(), rise = side.clone().cross(axis);
    return (angle, lift = 0) => path[i].clone()
      .addScaledVector(rise, round(cos(angle)) * (w + lift))
      .addScaledVector(side, round(sin(angle)) * (h + lift))
      .addScaledVector(axis, fold * sin(3 * angle + i * .52));
  });
  return {
    panel(paint, start, end, lift = 0, a = 0, b = tau, steps = 16) {
      const closed = b - a === tau;
      const rings = cuts.slice(start, end + 1).map(cut => Array.from(
        { length: closed ? steps : steps + 1 }, (_, j) => cut(a + (b - a) * j / steps, lift)));
      p.put(paint, shell(rings, closed));
    },
    seam(paint, radius, a, start, end, lift = 0) {
      p.line(paint, radius, cuts.slice(start, end + 1).map(cut => cut(a, lift)));
    },
  };
}

function glove(p, thumb) {
  const up = v(0, 1, 0), front = v(0, 0, 1);
  const palm = tailor(p, [
    [-42, -84, -7, 28, 34], [-30, -64, -14, 32, 39], [-17, -38, -26, 21, 46],
    [-11, -14, -31, 15, 42], [-8, -3, -30, 10, 34], [-5, 2, -33, 5, 29],
  ], front);
  palm.panel(suede, 0, 5);
  const pad = [0x3e332b, .72, .03];
  for (let i = 0; i < 4; i++) {
    const y = -4 - i * 20, r = [10, 10.6, 10, 9][i], x = [0, .7, -.6, -2][i];
    const finger = tailor(p, [
      [12, y - 3, -29, r, 11], [36 + x, y + 1, -30, r, 10],
      [48 + x, y + 2, -24, r, 10], [54 + x, y + 2, -15, r, 10.5],
      [55 + x, y + 1, -3, r - .6, 9], [56 + x, y, 6, r, 10],
      [55 + x, y, 14, r - .9, 9.3], [51 + x, y - 1, 21, r, 9],
      [45 + x, y - 3, 25, r - .7, 7.4], [40 + x, y - 4, 26, r - 2, 6],
      [37 + x, y - 4, 26, r - 5, 3.5],
    ], up);
    finger.panel(suede, 0, 10);
    finger.panel(pad, 6, 10, .48);
    finger.panel(rubber, 7, 9, .85, 3.55, 5.85, 7);
    finger.seam(welt, .38, 5.86, 3, 9, .75);
  }
  const digit = tailor(thumb, [
    [-58, -71, -9, 22, 19], [-62, -58, 4, 20, 17], [-62, -54, 17, 17, 16],
    [-57, -51, 29, 15, 16], [-48, -47, 36, 13, 14], [-39, -44, 39, 12, 12],
    [-34, -43, 39, 13, 12], [-25, -42, 39, 12.5, 12], [-18, -42, 39, 12, 10.6],
    [-13, -42, 39, 9, 8], [-10, -42, 38, 5, 4],
  ], up);
  digit.panel(suede, 0, 10);
  digit.panel(pad, 6, 10, .55);
  digit.panel(rubber, 6, 9, .96, .44, 2.51, 9);
  digit.panel(pad, 2, 4, .55, .39, 2.63, 8);
  for (const a of [.41, 2.57]) digit.seam(welt, .53, a, 2, 9, .74);

  const wrist = tailor(p, [
    [-33, -67, -9, 29, 32], [-40, -80, -6, 31, 35], [-47, -95, -1, 31, 36],
    [-51, -103, 3, 32, 36], [-55, -112, 7, 34, 37], [-61, -121, 11, 34, 38],
  ], front);
  wrist.panel(webbing, 0, 5);
  wrist.panel(rubber, 1, 4, 2.2);
  wrist.panel(blaze, 2, 3, 2.7);
  wrist.panel(pewter, 1, 4, 3.6, -.3, .35, 4);
  wrist.panel(webbing, 1, 4, 4.1, -.18, .23, 3);
  const sleeve = tailor(p, [
    [-59, -111, 7, 35, 39], [-64, -117, 12, 44, 46, 3], [-67, -124, 16, 45, 47, 4],
    [-70, -131, 19, 42, 45, 5], [-76, -140, 25, 49, 51, 2], [-81, -148, 30, 50, 53, 1],
    [-84, -153, 33, 49, 53, 1], [-91, -166, 39, 51, 55, 2], [-95, -172, 42, 52, 56, 3],
    [-103, -185, 49, 51, 52, 6], [-120, -206, 66, 56, 58, 3], [-160, -285, 115, 64, 63],
  ], front, .95);
  sleeve.panel(canvas, 0, 11);
  sleeve.panel(blaze, 5, 8, .65);
  sleeve.panel([0xe6eee7, .86, .06], 6, 7, 1.3);
  for (const a of [.71, .79]) sleeve.seam(0x6792ae, .63, a, 1, 10, .6);
  const strap = tailor(p, [
    [30, -79, 3, 2, 4], [39, -105, 6, 2, 4], [34, -132, 13, 2, 4],
    [22, -144, 19, 2, 4], [5, -142, 22, 2, 4], [-22, -107, 23, 2, 4],
  ], front, .47);
  strap.panel(webbing, 0, 5);
  strap.seam(blaze, .69, .26, 0, 5, .3);
}

export function createHandset(camera) {
  const root = new T.Group();
  root.name = 'Inspector / trace meter';
  root.layers.set(3);
  root.renderOrder = 20;
  root.visible = false;
  camera.add(root);

  const material = finish();
  const body = new Batch(), finger = new Batch(), key = new Batch(), rotor = new Batch();
  housing(body);
  controls(key, rotor);
  glove(body, finger);
  function mount(mesh, x = 0, y = 0, z = 0) {
    mesh.layers.set(3);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  }
  mount(new T.Mesh(body.build(), material));
  const thumb = mount(new T.Mesh(finger.build().translate(58, 71, 9), material), -58, -71, -9);
  const button = mount(new T.Mesh(key.build(), material));
  const dial = mount(new T.Mesh(rotor.build(), material), 16, -48);
  const screen = painted(704, 880, () => {});
  const glass = new T.MeshBasicMaterial({ ...foreground, map: screen, toneMapped: false });
  mount(new T.Mesh(new T.PlaneGeometry(70.4, 88), glass), 0, 20, 21.95);
  const light = new T.MeshBasicMaterial({ ...foreground, toneMapped: false });
  const leds = mount(new T.InstancedMesh(new T.BoxGeometry(7.5, 3.6, 1.8), light, 4));
  // Include instanced colour in the startup program, not on first Sample.
  leds.setColorAt(0, new T.Color(0));
  for (let i = 0; i < 4; i++) leds.setMatrixAt(i, new T.Matrix4().makeTranslation((i - 1.5) * 10, 74, 21));

  let last, primary;
  function update(state, job, time, dt) {
    const { patrol, reduced, scan } = state;
    // The observer owns the continuing pose; changing replay lenses may
    // hide the observer entirely while the playhead remains paused.
    const raised = patrol?.draw > 0;
    if (patrol && !state.replaying) {
      patrol.draw = reduced ? Number(scan) : clamp((patrol.draw??0) + dt * (scan ? 2.8 : -5), 0, 1);
      if (!raised || (patrol.lastSample !== patrol.sample && patrol.sample != null))
        patrol.tap = time + (1 - patrol.draw) * .2;
      patrol.lastSample = patrol.sample;
    }
    const draw = patrol?.draw??0;
    root.visible = draw > 0;
    if (!root.visible) {
      root.position.set(0, -1, -.34);
      return;
    }
    const bay = patrol.selected ?? job.bay;
    const alarm = bay === job.bay && !['clear', 'done'].includes(state.phase);
    const status = patrol.selected == null ? 'CALL' : alarm ? 'ALARM' : 'STABLE';
    const values = readings(state, bay);
    const probe=alarm && patrol.sample===bay ? job.sample : null;
    const next = [bay, status, patrol.sample, probe?.caption, ...values].join('/');
    if (next !== last) {
      last = next;
      primary = values.indexOf(Math.min(...values));
      lcd(screen.image.getContext('2d'), bay, status, values, primary, patrol.sample != null, probe);
      screen.needsUpdate = true;
      values.forEach((n, i) => leds.setColorAt(i, new T.Color(channels[i][1]).multiplyScalar(.16 + n * .014)));
      leds.instanceColor.needsUpdate = true;
    }

    const age = time - patrol.tap;
    const press = reduced ? 0 : smoothstep(age, 0, .1) * (1 - smoothstep(age, .16, .32));
    thumb.rotation.set(0, -.19 * (1 - press), -.14 * press);
    button.position.z = -2.4 * press;
    light.color.setScalar(1 + .74 * press);
    const notch = -(primary - 1.5) * 1.24;
    if (!state.replaying) {
      const pace = patrol.speed ?? 0, cycle = patrol.cycle ?? 0;
      patrol.dial = reduced || !raised ? notch : damp(patrol.dial??notch, notch, 14, dt);
      patrol.sway = reduced ? 0 : damp(patrol.sway??0, pace * sin(cycle - .5) + .18 * sin(time * 1.7), 12, dt);
      patrol.bob = reduced ? 0 : damp(patrol.bob??0, pace * cos(2 * cycle - .85) + .24 * sin(time * 2.03), 15, dt);
    }
    dial.rotation.z = patrol.dial??notch;
    const {sway=0,bob=0}=patrol;
    const low = clamp((620 - innerHeight) / 250, 0, 1);
    const aspect = camera.aspect, view = 2 / camera.projectionMatrix.elements[5];
    const extent = Math.min(.44 + .13 * low, .62 * aspect);
    const tuck = (1 - draw) ** 3 - .04 * sin(PI * draw) ** 2;
    const x = Math.min(.62, .246 * aspect + .072 * Math.max(0, aspect - .52)) + .009 * sway;
    const y = -.66 + .5 + .094 * low - .74 * tuck + .007 * bob;
    const distance = .345 + .034 * tuck;
    root.scale.setScalar(extent * view * distance / 174);
    root.position.set(x * view * distance, y * view * distance, -distance);
    root.rotation.set(-.35 + .018 * bob - .4 * tuck, -.73 * Math.atan(x * view) + .34 * tuck,
      -.115 + .013 * sway - .39 * tuck, 'YXZ');
  }
  return { update };
}

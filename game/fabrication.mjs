import {
  BoxGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion,
  SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Keep surface wear, patch layouts and cable runs stable across frames and devices.
export function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function painted(width, height, draw, color = true) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const map = new CanvasTexture(canvas);
  if (color) map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function stencil(text, background, ink, width = 512, height = 100) {
  return painted(width, height, (c, w, h) => {
    if (background) {
      c.fillStyle = background;
      c.fillRect(0, 0, w, h);
    }
    c.fillStyle = ink;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = 'bold ' + Math.round(h * .78) + 'px ui-monospace, monospace';
    c.fillText(text, w / 2, h * .53, w * .94);
  });
}

const up = new Vector3(0, 1, 0);
const identity = new Quaternion();
const unit = new BoxGeometry();
const bevel = new RoundedBoxGeometry(1, 1, 1, 1, .04);
const plane = new PlaneGeometry();
const cylinder = new CylinderGeometry(1, 1, 1, 12);

export function fabricate(parent) {
  const sets = new Map();
  const looms = new Map();
  const point = new Vector3(), scale = new Vector3(), other = new Vector3();
  const rotation = new Quaternion();
  const matte = new MeshStandardMaterial({ roughness: .76, metalness: .04 });
  const enamel = new MeshStandardMaterial({ roughness: .38, metalness: .34 });
  const metal = new MeshStandardMaterial({ roughness: .29, metalness: .77 });
  const light = new MeshBasicMaterial();

  function add(geometry, material, color, x, y, z, w, h, d, q) {
    if (!sets.has(geometry)) sets.set(geometry, new Map());
    const set = sets.get(geometry);
    if (!set.has(material)) set.set(material, []);
    const matrix = new Matrix4().compose(point.set(x, y, z), scaleRotation(q), scale.set(w, h, d));
    set.get(material).push({ matrix, color });
  }

  function scaleRotation(q) {
    if (typeof q === 'number') return rotation.setFromAxisAngle(up, q);
    return q ?? identity;
  }

  function box(x, y, z, w, h, d, color, material = enamel, q) {
    add(unit, material, color, x, y, z, w, h, d, q);
  }

  function body(x, y, z, w, h, d, color, material = enamel, q) {
    add(bevel, material, color, x, y, z, w, h, d, q);
  }

  function panel(x, y, z, w, h, material, q, color = 0xffffff) {
    add(plane, material, color, x, y, z, w, h, 1, q);
  }

  function pipe(a, b, radius, color, material = metal) {
    const axis = other.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = axis.length();
    if (!length) return;
    rotation.setFromUnitVectors(up, axis.normalize());
    add(cylinder, material, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2, radius, length, radius, rotation);
  }

  function cable(path, radius, color, segments = 10) {
    if (!looms.has(color)) looms.set(color, []);
    const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)));
    looms.get(color).push(new TubeGeometry(curve, segments, radius, 5, false));
  }

  function finish() {
    for (const [geometry, set] of sets) {
      for (const [material, items] of set) {
        const mesh = new InstancedMesh(geometry, material, items.length);
        const tint = new Color();
        items.forEach(({ matrix, color }, i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, tint.set(color));
        });
        mesh.castShadow = !material.isMeshBasicMaterial && geometry !== plane;
        mesh.receiveShadow = !material.isMeshBasicMaterial;
        parent.add(mesh);
      }
    }
    for (const [color, pieces] of looms) {
      const material = new MeshStandardMaterial({ color, roughness: .5, metalness: .08 });
      const loom = new Mesh(mergeGeometries(pieces), material);
      loom.receiveShadow = true;
      parent.add(loom);
      for (const piece of pieces) piece.dispose();
    }
    sets.clear();
    looms.clear();
  }

  return { matte, enamel, metal, light, box, body, panel, pipe, cable, finish };
}

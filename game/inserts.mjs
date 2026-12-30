import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial,
  RGFormat, RGBAFormat, SRGBColorSpace, UnsignedShort4444Type,
} from 'three';
import { mill } from './mill.mjs';

function texture(data, w, h, format, type) {
  const map = new DataTexture(data, w, h, format, type);
  map.flipY = true;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function startPress() {
  if (typeof __PRESS_SOURCE__ === 'undefined') {
    return new Worker(new URL('./press-worker.mjs', import.meta.url), { type:'module' });
  }
  // A file:// build has no sibling modules. Use the same bundled worker.
  const url = URL.createObjectURL(new Blob([__PRESS_SOURCE__], { type:'text/javascript' }));
  try { return new Worker(url); }
  finally { URL.revokeObjectURL(url); }
}

async function press(pitch,kinds) {
  const worker=startPress();
  try {
    return await new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>resolve(data);
      worker.onerror=event=>{ event.preventDefault(); reject(event.error); };
      worker.onmessageerror=reject;
      worker.postMessage({pitch,kinds});
    });
  } finally {
    worker.terminate();
  }
}

async function generate(pitch) {
  if (globalThis.Worker) {
    try {
      // With six or more logical cores the three independently manufactured
      // racks can finish behind the shell without queuing on the main thread.
      const batches=navigator.hardwareConcurrency>=6?[[0],[1],[2]]:[[0,1,2]];
      const plates=await Promise.all(batches.map(kinds=>press(pitch,kinds)));
      return plates.flat();
    } catch {
      // Inline workers can be unavailable under a restrictive embed policy.
    }
  }
  const plates = [];
  for (const plate of mill(pitch)) {
    plates.push(plate);
    await (globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0)));
  }
  return plates;
}

export async function createInserts({ compact = false } = {}) {
  const pitch = compact ? 72 : 96, w = 8 * pitch, h = 21 * pitch;
  const plates = await generate(pitch);
  return plates.map(({albedo, normal, orm},kind) => {
    const map = texture(albedo, w, h, RGBAFormat);
    map.colorSpace = SRGBColorSpace;
    const properties = texture(orm, w, h, RGBAFormat, UnsignedShort4444Type);
    const material=new MeshStandardMaterial({
      map, normalMap:texture(normal, w, h, RGFormat),
      aoMap:properties, roughnessMap:properties, metalnessMap:properties,
      roughness:1, metalness:1, vertexColors:true,
    });
    material.defines.BACKLIT_TRAY=1;
    if(kind===0)material.defines.COMPUTE_TRAY=1;
    return material;
  });
}

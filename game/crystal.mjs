import { LatheGeometry, MeshStandardMaterial, Vector2 } from 'three';
import { painted, seeded } from './fabrication.mjs';

export function thumbprint(c, x, y, r, tilt, color) {
  c.save();
  c.translate(x,y);
  c.rotate(tilt);
  c.scale(r,r*1.22);
  c.strokeStyle = color;
  c.lineCap = 'round';
  const ridges = Math.round(r*.43);
  for (let i=1; i<=ridges; i++) {
    const a = i/ridges;
    c.lineWidth = (.93+.32*Math.sin(i*2))/r;
    c.beginPath();
    c.moveTo(-a,.61-a*.29);
    c.bezierCurveTo(-1.34*a,-.89*a,.42*a,-1.55*a,.67*a,-.27*a);
    c.quadraticCurveTo(.81*a,.22*a,.23*a,.24+.31*a);
    c.stroke();
  }
  c.restore();
}

// Red: residue, green: roughness, blue: cuts through the film. The cloth
// passes last, leaving parts of two prints outside its sweep.
function wiped(c) {
  const random = seeded(408);
  c.translate(128,128);
  const grime = c.createRadialGradient(0,0,83,0,0,129);
  grime.addColorStop(0,'#001300');
  grime.addColorStop(.8,'#253800');
  grime.addColorStop(1,'#866200');
  c.fillStyle = grime;
  c.fillRect(-128,-128,256,256);
  thumbprint(c,-74,-50,29,.62,'#ea7a00df');
  thumbprint(c,76,53,24,-.25,'#b96900a6');
  for (let i=0; i<62; ++i) {
    c.beginPath();
    c.arc(-118,196,140+random()*113,-1.68+random()*.56,-.77+random()*.22);
    c.lineWidth = .46+random()**2*3.2;
    c.strokeStyle = i%6 ? '#00130074' : '#88420038';
    c.stroke();
  }
  for (const [x,y,angle] of [[-96,16,-.66],[27,-73,-.43],[-52,86,-.86]]) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    for (let i=0; i<9; i++) {
      const u=random()*22-11, v=random()*16-8;
      c.beginPath();
      c.moveTo(u,v);
      c.lineTo(u+4+random()**3*52,v+random()*1.2);
      c.lineWidth = .32+random()*.45;
      c.strokeStyle = i%3 ? '#2651cc75' : '#4284ffcd';
      c.stroke();
    }
    c.restore();
  }
}

export function instrumentGlass() {
  // A shallow crown with a steeper shoulder at the gasket. Planar UVs
  // hold the old wipe still as the hall's reflected luminaires move.
  const profile = [], radius=.066, crown=.0165;
  for (let j=6; j>=0; j--) {
    const r=j/6;
    profile.push(new Vector2(radius*r,crown*(1-.54*r*r-.46*r**4)));
  }
  const geometry = new LatheGeometry(profile,36).rotateX(Math.PI/2);
  const { position, uv, normal } = geometry.attributes;
  for (let i=0; i<position.count; i++) {
    const x=position.getX(i)/radius, y=position.getY(i)/radius;
    const slope=crown/radius*(1.08+1.84*(x*x+y*y));
    normal.setXYZ(i,x*slope,y*slope,1);
    uv.setXY(i,.5+.5*x,.5+.5*y);
  }
  geometry.normalizeNormals();
  const material = new MeshStandardMaterial({
    color:0x112530, transparent:true, depthWrite:false,
    roughnessMap:typeof document === 'undefined' ? null : painted(256,256,wiped,false),
  });
  // Keep the existing probe and live strip lighting. Alpha only attenuates
  // the print behind the glass, not the reflection off the front surface.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 wear = vec2(0.);
      #ifdef USE_ROUGHNESSMAP
        wear = texelRoughness.rb;
      #endif
      float rim = 1.-clamp(dot(normal,geometryViewDir),0.,1.);
      diffuseColor.a = .106+.27*rim+.36*wear.x+.43*wear.y;
      vec3 shine = totalSpecular/(1.+2.*totalSpecular);
      outgoingLight = totalDiffuse + (shine+.055*wear.y)/diffuseColor.a;
      #include <opaque_fragment>`);
  };
  return { geometry, material };
}

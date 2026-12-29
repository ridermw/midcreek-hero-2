import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial } from 'three';
import { painted, seeded } from './fabrication.mjs';

// Use the same sweep for the pad printing and the moving pointer.
export const pressureAngle = bar => 3.85 - .81 * bar;

// Two-pixel gutters. The stamp sheet and the finish swatches together fit
// in the old 256 x 576 legend sheet's texel budget.
const width = 384, height = 368;
const tiles = {
  dial:[0,0,192,192], paint:[192,0,192,152],
  grip:[192,152,96,40], lens:[288,152,96,40],
  CHW:[0,192,144,36], AIR:[144,192,112,36], agent:[256,192,128,36],
  feeds:[0,228,160,36], ATS:[160,228,88,36], CUT:[248,228,68,36], GAS:[316,228,68,36],
  alloy:[0,264,124,104], voltage:[124,264,72,104], LINK:[196,264,72,32],
  boot:[196,296,72,72], hub:[268,264,72,72], screw:[340,264,44,44],
  jack:[340,308,44,32], vent:[268,340,116,28],
};
const ink = '#11212b', bone = '#f1f2e7', gold = '#ffbd2d', red = '#ce351e';
const tau = 2 * Math.PI;

function draw(c) {
  const random = seeded(3101);
  function stamp(key, base, print) {
    const [x,y,w,h] = tiles[key];
    c.save();
    c.translate(x,y);
    c.beginPath();
    c.rect(0,0,w,h);
    c.clip();
    c.fillStyle = base;
    c.fillRect(0,0,w,h);
    print(w,h);
    c.restore();
  }
  function type(label, x, y, size, max, color = ink) {
    c.font = 'bold ' + size + 'px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillStyle = color;
    c.fillText(label, x, y + c.measureText(label).actualBoundingBoxAscent / 2, max);
  }
  function line(color, weight, ...points) {
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.strokeStyle = color;
    c.lineWidth = weight;
    c.stroke();
  }
  function arc(color, weight, r, a = 0, b = tau) {
    c.beginPath();
    c.arc(0,0,r,a,b);
    c.strokeStyle = color;
    c.lineWidth = weight;
    c.stroke();
  }
  function face(w, h, base, light) {
    const shade = c.createLinearGradient(0,0,w,h);
    shade.addColorStop(0,base);
    shade.addColorStop(.4,light);
    shade.addColorStop(1,base);
    c.fillStyle = shade;
    c.fillRect(0,0,w,h);
  }
  for (const key of ['alloy','paint','grip']) {
    stamp(key,'#ebebeb',(w,h) => {
      const metal = key === 'alloy';
      face(w,h,'#d6d6d6','#f4f4f4');
      for (let i=0; i<(metal ? 540 : 50); ++i) {
        const x = random()*w, y = random()*h;
        const end = x+(random()-.5)*(metal ? 115 : 31);
        const offset = metal ? 0 : (random()-.5)*8;
        line(i%3 ? '#74737232' : '#ffffffad', .3+random()*.6, [x,y],[end,y+offset]);
      }
      if (key === 'grip') {
        for (let x=-h; x<w+h; x+=6) for (const d of [-1,1]) {
          line('#ffffff9c',1.6,[x,1],[x+d*h,h+1]);
          line('#24282c88',1.4,[x,0],[x+d*h,h]);
        }
      }
      // Rub-through is clustered on the folds, not all over the panel.
      for (let i=0; i<54; ++i) {
        const x = random()*w, y = (i%2 ? h : 0)+(i%2 ? -1 : 1)*(2+random()**3*6);
        const length = 1+random()**2*9;
        line('#ffffffcd',1.5,[x,y+.9],[x+length,y+.2]);
        line('#3b3e4277',.9,[x,y],[x+length,y-.7]);
      }
    });
  }
  stamp('dial',bone,() => {
    c.translate(96,96);
    const glass = c.createRadialGradient(-6,8,17,0,0,94);
    glass.addColorStop(0,'#fcfcf2');
    glass.addColorStop(.82,'#e9eeea');
    glass.addColorStop(.95,'#b3bec0');
    glass.addColorStop(1,'#44515a');
    c.fillStyle = glass;
    c.fillRect(-96,-96,192,192);
    arc(ink,1.8,82,-pressureAngle(0),-pressureAngle(6));
    arc(red,7,82,-pressureAngle(4.8),-pressureAngle(6));
    for (let i=0; i<=30; ++i) {
      const angle = pressureAngle(i/5), major = i%5 === 0, color = i>=24 ? red : ink;
      c.save();
      c.rotate(-angle);
      line(color,major ? 3.5 : 1.9,[major ? 65 : 74,0],[82,0]);
      c.restore();
      if (major) type(String(i/5),52*Math.cos(angle),-52*Math.sin(angle),22,17,color);
    }
    type('bar',-4,47,20,35);
    line('#62777d',1.5,[-21,61],[13,61]);
    arc('#ffffffa0',2.5,87,3.48,4.86);
  });
  function tag(key, label, color=bone, band) {
    stamp(key,ink,(w,h) => {
      c.fillStyle = color;
      c.fillRect(3,3,w-6,h-6);
      const pad = band ? 23 : 0;
      if (band) {
        c.fillStyle = band;
        c.fillRect(3,3,pad,h-6);
        line(bone,3,[10,10],[18,18],[10,26]);
      }
      type(label,(w+pad)/2,h/2,24,w-pad-17);
      line('#565a5c66',1,[3,h-4],[w-3,h-4]);
    });
  }
  tag('CHW','CHW IN',bone,'#007c7e');
  tag('AIR','AIR 02',bone,'#375872');
  tag('agent','IG-541',bone,red);
  tag('ATS','ATS 01',gold);
  tag('LINK','LINK');
  tag('CUT','CUT');
  tag('GAS','GAS',gold);
  stamp('feeds',ink,() => {
    type('A',37,18,29,27,bone);
    type('B',123,18,29,27,bone);
    for (const d of [-1,1]) {
      const x = 80+d*20, y = 18-d*4;
      line(gold,2.6,[x-6*d,y-5*d],[x,y],[80-d*20,y]);
    }
  });
  stamp('voltage',ink,(w,h) => {
    c.fillStyle = gold;
    c.fillRect(4,4,w-8,h-8);
    c.lineJoin = 'round';
    line(ink,4,[36,11],[8,64],[64,64],[36,11],[34,15]);
    c.fillStyle = ink;
    c.fill(new Path2D('M36 26H45L37 40H46L28 60L34 45H26Z'));
    type('480 V',36,83,21,55);
  });
  stamp('screw','#7a8589',() => {
    face(44,44,'#637078','#d6dbd9');
    c.translate(22,22);
    arc('#485356',1.5,18);
    arc('#f0f3ed',1.5,16,3.6,5.1);
    const drive = new Path2D('M-2 -11H2L3 -4L5 -2H11V2L5 2L3 4L2 11H-2L-3 4L-5 2H-11V-2L-5 -2L-3 -4Z');
    c.fillStyle = '#ffffffcb';
    c.translate(0,1.8);
    c.fill(drive);
    c.translate(0,-1.8);
    c.fillStyle = '#1f282b';
    c.fill(drive);
    line('#05090a',2,[-9,0],[7,0]);
    line('#05090a',2,[0,-9],[0,7]);
  });
  stamp('hub','#1c303c',() => {
    c.translate(36,36);
    arc('#73838a',1,31);
    for (let i=0; i<2; ++i) {
      arc(bone,2.5,24,-2.6,-.72);
      line(bone,3,[11,-17],[19,-15],[19,-23]);
      c.rotate(Math.PI);
    }
  });
  stamp('boot','#434749',() => {
    face(72,72,'#7e8283','#fff');
    c.translate(36,36);
    arc('#202428',2,30);
    c.lineCap = 'round';
    arc('#22272a',5,15,-1,Math.PI+1);
    line('#22272a',5,[0,-18],[0,-3]);
    arc('#fff',2,26,3.3,4.8);
  });
  stamp('lens','#bdbdbd',(w,h) => {
    face(w,h,'#aeaeae','#fff');
    c.fillStyle = '#ffffff4a';
    for (let x=4; x<w; x+=5) c.fillRect(x,4,3,h-10);
    line('#ffffffba',2,[5,6],[w-5,6]);
    line('#191c1d60',2,[4,h-5],[w-4,h-5]);
  });
  stamp('jack','#414a4e',() => {
    c.fillStyle = '#050c0f';
    c.fillRect(4,4,36,20);
    c.fillRect(14,23,16,5);
    c.fillStyle = '#dbac66';
    for (let i=0; i<8; i++) c.fillRect(7+4*i,4,2,8);
  });
  stamp('vent','#243641',() => {
    c.lineCap = 'round';
    for (let x=7; x<114; x+=8) {
      line('#88969b',4.5,[x+.7,8],[x+.7,23]);
      line('#050e13',4.5,[x,6],[x,21]);
    }
  });
  const grain = c.getImageData(0,0,width,height);
  for (let i=0; i<grain.data.length; i+=4) {
    const noise = (random()+random()-1)*18;
    for (let k=0; k<3; ++k) grain.data[i+k] += noise;
  }
  c.putImageData(grain,0,0);
}

// Roughness and metalness: rubber, enamel, brushed metal, ink, bright steel.
const swatches = [[190,5],[107,36],[87,185],[139,8],[70,212]];
const size = 32;
export function finishes() {
  const map = typeof document === 'undefined' ? null : painted(width,height,draw);
  const random = seeded(8647);
  const data = new Uint8Array(swatches.length * size * size * 4);
  for (let i=0; i<data.length; i+=4) {
    const [rough,metal] = swatches[Math.floor(i/(4*size)) % swatches.length];
    data[i+1] = rough + (random()+random()-1)*(metal>160 ? 17 : 12);
    data[i+2] = metal;
  }
  const surface = new DataTexture(data,swatches.length*size,size);
  surface.channel = 1;
  surface.generateMipmaps = true;
  surface.magFilter = LinearFilter;
  surface.minFilter = LinearMipmapLinearFilter;
  surface.needsUpdate = true;
  return new MeshStandardMaterial({
    map, vertexColors:true, roughness:1, metalness:1, roughnessMap:surface, metalnessMap:surface,
  });
}

export function stampUV(geometry, key, layer) {
  const [x,y,w,h] = tiles[key];
  const uv = geometry.attributes.uv;
  const surface = new BufferAttribute(new Float32Array(uv.count*2),2);
  for (let i=0; i<uv.count; ++i) {
    const u = uv.getX(i), v = uv.getY(i);
    uv.setXY(i,(x+2+u*(w-4))/width,1-(y+2+(1-v)*(h-4))/height);
    surface.setXY(i,(layer+.09+.82*u)/swatches.length,v);
  }
  geometry.setAttribute('uv1',surface);
}

import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
} from 'three';
import { fabricate, painted, seeded } from './fabrication.mjs';
import { racks } from './aisle-layout.mjs';

export const steel=0xa2b0b6, rubber=0x15232c, slate=0x48606b, milk=0xeff0e6, gold=0xfbb63b;
export const half=Math.PI/2;
export const finishes={
  old:     {shell:0xe7e2ce, frame:0x8d9a9c, trim:0xe9a742},
  dense:   {shell:0x375564, frame:0xa4c2c9, trim:0x47d7cb},
  quiet:   {shell:0xe3e9e8, frame:0x98aeb9, trim:0x6192c1},
  original:{shell:milk, frame:steel, trim:0x31c6b2},
};

const ink='#11232e', paper='#f5f6e9';

// The same folded 2U opening as the B bank. Keep the punches, pins,
// retaining screws and printed legends in the mip chain, not in geometry.
function cassette(c,type) {
  const random=seeded(340+type);
  function rect(x,y,w,h,fill) {
    c.fillStyle=fill;
    c.fillRect(x,y,w,h);
  }
  function vent(x,y,w,h) {
    rect(x,y,w,h,'#36464e');
    for(let j=2;j<h-2;j+=5)for(let i=2+(j%2)*3;i<w-5;i+=6) {
      rect(x+i,y+j,4,4,'#81909a');
      rect(x+i,y+j-1,4,4,'#07121a');
    }
  }
  function badge(x,y,w) {
    rect(x,y,w,12,random()<.8?'#dedfd4':'#bead88');
    for(let i=3;i<w-3;i+=2+Math.floor(random()*3))rect(x+i,y+2,1+random(),8,ink);
  }
  const fold=c.createLinearGradient(0,0,0,80);
  ['#0b1721','#253743','#5e7885','#314957','#263842','#101c23'].forEach((s,i)=>{
    fold.addColorStop([0,.06,.09,.16,.84,1][i],s);
  });
  rect(0,0,512,80,fold);
  for(const x of [5,483]) {
    rect(x,9,24,62,'#1c2a33');
    rect(x+2,11,20,55,'#869398');
    rect(x+4,16,16,31,'#21323c');
    rect(x+5,51,14,11,type%2?'#b18c4c':'#448683');
    rect(x+6,52,12,1,'#eae6d6');
    for(const y of [22,41]) {
      rect(x+8,y-4,8,8,'#b6bdb8');
      rect(x+9,y,6,1,ink);
      rect(x+11,y-3,1,6,ink);
    }
  }
  if(type<2) {
    for(let i=0;i<8;i++) {
      const x=33+56*i;
      rect(x,8,55,66,'#0b131a');
      if(type===1&&i%3===0)vent(x+3,11,49,58);
      else {
        rect(x+2,11,49,57,'#78898d');
        rect(x+4,13,45,52,'#1c2c38');
        for(let j=0;j<5;j++)rect(x+7,16+5*j,37,2,'#54626a');
        rect(x+7,43,7,18,'#0e191d');
        rect(x+17,42,27,18,'#365967');
        rect(x+17,42,27,2,'#93b4b5');
        if(random()>.57)badge(x+16,45,27);
        rect(x+8,44,4,5,random()<.3?'#fdbc5c':'#6be4c7');
      }
    }
  } else if(type<4) {
    for(let i=0;i<3;i++) {
      const x=33+i*150;
      rect(x,10,147,59,i===1&&type===3?'#a0afb3':'#62717a');
      vent(x+4,12,116,54);
      rect(x+123,12,20,54,'#1d2b30');
      rect(x+126,17,14,33,'#8f9c9e');
      rect(x+127,19,11,21,'#374d56');
      rect(x+127,54,11,6,'#41aca2');
    }
    badge(type===2?187:361,47,46);
  } else if(type===4) {
    for(let i=0;i<20;i++)for(const y of [11,43]) {
      const x=33+i*22+Math.floor(i/5)*2;
      rect(x,y,21,26,'#9eafb2');
      rect(x+2,y+4,17,18,'#09121b');
      for(let k=0;k<7;k++)rect(x+4+2*k,y+7,1,6,'#c49958');
      rect(x+6,y+19,9,5,ink);
      rect(x+3,y+2,5,2,random()<.67?'#4de2cd':'#fcaf47');
    }
  } else if(type===5) {
    vent(35,11,441,57);
    badge(52,23,55);
  } else {
    rect(34,9,444,58,'#324450');
    rect(34,9,444,2,'#778a92');
    for(let i=0;i<50;i++)rect(36+410*random(),11+53*random(),random()*30,1,'#ffffff0c');
    if(type===6)badge(399,48,62);
  }
}

// One atlas for the whole hall. Print every address once, reusing it on
// both faces. The larger press bed is for junctions and station legends.
function press() {
  const slots=new Map(), size=2048;
  let context;
  const map=painted(size,size,c=>{ context=c; });
  const c=context;
  let x=0,y=0;
  function stamp(key,w,h,paint) {
    if(x+w>size){x=0;y+=h;}
    if(y+h>size)throw Error('District print sheet full');
    c.save();
    c.translate(x,y);
    c.beginPath();
    c.rect(0,0,w,h);
    c.clip();
    paint(w,h);
    c.restore();
    slots.set(key,[(x+2)/size,1-(y+h-2)/size,(x+w-2)/size,1-(y+2)/size]);
    x+=w;
  }
  function text(label,w,h,bg,fg,bar) {
    c.fillStyle=bg;
    c.fillRect(0,0,w,h);
    if(bar) {
      c.fillStyle=bar;
      c.fillRect(5,6,w*.04,h-12);
    }
    c.fillStyle=fg;
    c.textAlign='center';
    c.textBaseline='middle';
    c.font='bold '+Math.floor(h*.85)+'px Arial, sans-serif';
    c.fillText(label,w*(bar?.53:.5),h*.54,w*(bar?.8:.9));
    for(const u of [4,w-6])for(const v of [4,h-6]) {
      c.fillStyle='#a9afb0';
      c.fillRect(u,v,2,2);
    }
  }
  for(const r of racks) {
    const bar=new Color(finishes[r.style].trim).getStyle();
    stamp(r.id,128,48,(w,h)=>text(r.id,w,h,ink,paper,bar));
  }
  y+=48;x=0;
  for(let i=0;i<8;i++)stamp(i,512,80,()=>cassette(c,i));
  y+=80;x=0;
  stamp('bolt',72,72,()=>{
    c.fillStyle='#566c78';
    c.fillRect(0,0,72,72);
    const shine=c.createLinearGradient(0,0,35,68);
    shine.addColorStop(0,'#f6f6e8');
    shine.addColorStop(.68,'#839098');
    shine.addColorStop(1,'#cad8d9');
    for(const [r,fill] of [[33,ink],[29,shine]]) {
      c.beginPath();
      c.arc(36,36,r,0,Math.PI*2);
      c.fillStyle=fill;
      c.fill();
    }
    c.fillStyle=ink;
    c.fillRect(31,16,10,40);
    c.fillRect(16,31,40,10);
  });
  stamp('seal',256,72,()=>{
    c.fillStyle='#f2edde';
    c.fillRect(0,0,256,72);
    c.fillStyle=ink;
    const random=seeded(307);
    for(let i=12;i<169;i+=3+random()*6)c.fillRect(i,12,1+3*random(),45);
    c.fillStyle='#bd7b28';
    c.fillRect(179,0,77,72);
    c.fillStyle=ink;
    c.font='bold 32px monospace';
    c.fillText('QC',193,48);
  });
  return {
    material:new MeshStandardMaterial({map,vertexColors:true,roughness:.53,metalness:.12,
      emissiveMap:map,emissive:0x676767}),
    slot(label,bg=ink,fg=paper) {
      if(!slots.has(label))stamp(label,label.length<=6?128:256,72,(w,h)=>text(label,w,h,bg,fg));
      return slots.get(label);
    },
  };
}

// Sample the same wear field as the B row, in metres rather than stretched
// over the face of each extrusion. Suppress edge wear below pixel scale.
function powderCoat(shader) {
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    float roughnessFactor=roughness;
    #ifdef USE_ROUGHNESSMAP
      vec3 coat=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec2 panel=vec2(coat.x+.79*coat.z,coat.y+.32*coat.z-.21*coat.x);
      vec3 fleck=texture2D(roughnessMap,panel*1.14).rgb;
      float polish=texture2D(roughnessMap,panel*.29).r;
      vec2 border=min(vRoughnessMapUv,1.-vRoughnessMapUv)/max(vec2(.0001),fwidth(vRoughnessMapUv));
      float rim=(1.-smoothstep(.24,1.22,min(border.x,border.y)))*min(1.,.004/max(.001,length(fwidth(coat))));
      float grit=fleck.g-.86;
      float toe=1.-smoothstep(.07,.61,coat.y);
      float dust=(.11+.21*toe)*(1.-smoothstep(.24,.68,polish));
      float chip=smoothstep(.51,.86,fleck.b*(.71+.37*toe)+rim*smoothstep(.51,.86,fleck.r+grit));
      diffuseColor.rgb*=1.+.72*grit+.13*(fleck.r-.5)-dust*vec3(.67,.78,.91);
      diffuseColor.rgb=mix(diffuseColor.rgb+rim*vec3(.046,.054,.056),vec3(.156,.19,.218),chip);
      roughnessFactor=clamp(.83*roughness+.6*grit+.18*(.58-polish)+dust-.09*rim,.26,.76);
    #endif
  `);
}

// Batch the printed surfaces per run, so looking through a crossover
// submits one sheet per visible cell, not one draw per label or blade.
export function districtKit(worn) {
  const atlas=press();
  return function kit(parent,name,shadow=false) {
    const group=new Group();
    group.name=name;
    parent.add(group);
    const f=fabricate(group);
    f.enamel.roughnessMap=f.metal.roughnessMap=worn;
    f.enamel.roughness=.56;
    f.enamel.metalness=.23;
    f.enamel.onBeforeCompile=powderCoat;
    const position=[],normal=[],uv=[],color=[],index=[];
    function print(label,x,y,z,w,h,angle=0,bg,fg,tone=1) {
      const [left,base,right,top]=atlas.slot(label,bg,fg);
      const co=Math.cos(angle),si=Math.sin(angle),n=position.length/3;
      for(const v of [-1,1])for(const u of [-1,1]) {
        position.push(x+co*u*w/2,y+v*h/2,z-si*u*w/2);
        normal.push(si,0,co);
        uv.push(u<0?left:right,v<0?base:top);
        color.push(tone,tone,tone);
      }
      index.push(n,n+1,n+2,n+1,n+3,n+2);
    }
    function finish() {
      f.finish();
      if(!shadow)for(const mesh of group.children)mesh.castShadow=false;
      if(!position.length)return;
      const g=new BufferGeometry();
      g.setAttribute('position',new Float32BufferAttribute(position,3));
      g.setAttribute('normal',new Float32BufferAttribute(normal,3));
      g.setAttribute('color',new Float32BufferAttribute(color,3));
      g.setAttribute('uv',new Float32BufferAttribute(uv,2));
      g.setIndex(index);
      const mesh=new Mesh(g,atlas.material);
      mesh.receiveShadow=true;
      group.add(mesh);
    }
    return {...f,print,finish,group};
  };
}

// +d is out into the aisle; +u is right as seen by the technician.
export function face(f,x,z,angle) {
  const co=Math.cos(angle),si=Math.sin(angle);
  return {
    box(u,y,d,w,h,t,tint,material) {
      f.box(x+co*u+si*d,y,z-si*u+co*d,w,h,t,tint,material,angle);
    },
    print(label,u,y,d,w,h,bg,fg) {
      f.print(label,x+co*u+si*d,y,z-si*u+co*d,w,h,angle,bg,fg);
    },
  };
}

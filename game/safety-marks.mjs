import { Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { brakeZone } from './hero.mjs';

// Recessed floor guides mark only the limits of a hazard or a parking bay.
// They do not prescribe a path between the two.
export function safetyMarks(scene) {
  const half=new Vector2();
  const material=new ShaderMaterial({
    uniforms:{halfSize:{value:half},fire:{value:0},lit:{value:1}},
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 floorUv;
      void main(){
        floorUv=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 floorUv;
      uniform vec2 halfSize;
      uniform float fire,lit;
      void main(){
        vec2 p=floorUv*2.*(halfSize+.09);
        vec2 edge=abs(p)-halfSize;
        float arc=length(p)-halfSize.x;
        float d=mix(max(edge.x,edge.y),arc,fire);
        float aa=clamp(fwidth(d),.001,.031);
        float band=1.-smoothstep(.019-aa,.019+aa,abs(d));
        float inside=1.-smoothstep(-aa,aa,d);
        float beam=exp(-abs(d)*24.);
        float code=sin(39.*(p.x+p.y));
        float hatch=smoothstep(-.04,.12,code);
        float corner=step(-.13,min(edge.x,edge.y));
        float dash=mix(max(corner,hatch),hatch,fire);
        float field=band*(.52+.48*dash)+beam*.21+inside*.08*hatch;
        vec3 c=mix(vec3(.04,1.06,.76),vec3(2.23,.21,.021),fire);
        if (fire>.5 && p.y>-.28)discard;
        gl_FragColor=vec4(c*lit,min(.92,field));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const guide=new Mesh(new PlaneGeometry(),material);
  guide.rotation.x=-Math.PI/2;
  guide.visible=false;
  guide.renderOrder=1;
  scene.add(guide);
  return (state,job,time)=>{
    const parking=state.hero?.pushing;
    const fire=job.type==='fire'&&state.phase!=='clear'&&state.phase!=='done';
    guide.visible=Boolean(state.hero?.free&&!state.patrol&&state.inspect==null&&state.station==null&&(parking||fire));
    if(!guide.visible)return;
    if(parking){
      const zone=brakeZone(job);
      half.set((zone.right-zone.left)/2,(zone.back-zone.front)/2);
      guide.position.set((zone.left+zone.right)/2,.014,(zone.front+zone.back)/2);
    }else{
      half.set(2.11,2.11);
      guide.position.set(job.bay*.8+.4,.014,.11);
    }
    guide.scale.set(2*half.x+.18,2*half.y+.18,1);
    material.uniforms.fire.value=parking?0:1;
    material.uniforms.lit.value=state.reduced?1:1+.18*Math.sin(3.1*time);
  };
}

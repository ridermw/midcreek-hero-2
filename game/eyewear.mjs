import {
  InstancedBufferGeometry, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { usesVisor } from './visor.mjs';

export const lensEdge=[
  [.005,.006,.005],[.007,.009,-.006],[.012,.01,-.017],[.019,.011,-.022],
  [.032,.011,-.024],[.049,.01,-.022],[.062,.009,-.017],[.071,.008,-.007],[.075,.007,.006],
];
export const lensAt=(s,x,y)=>[s*x,y,.11-5.2*x*x+.12*y];
export const beadCount=8, drainTime=3.6;

export function glassFilm() {
  return Array.from({length:beadCount},()=>new Vector4(0,0,0,0));
}

// Segment test in the curved shield's frame. Only catch spray arriving
// from the outside, within the actual cut of either lens.
export function shield(node,lead) {
  const local=new Matrix4(),start=new Vector3(),end=new Vector3();
  const film=node.material.userData.film;
  function gap(p) {
    return p.z-.11+5.2*p.x*p.x-.12*p.y;
  }
  function update(root) {
    node.updateWorldMatrix(true,false);
    local.copy(node.matrixWorld).invert().multiply(root);
  }
  function catchDrop(from,to,time) {
    start.copy(from).applyMatrix4(local);
    end.copy(to).applyMatrix4(local);
    const a=gap(start),b=gap(end);
    if(a<0||b>=0)return;
    const {x,y}=start.lerp(end,a/(a-b));
    const u=Math.abs(x);
    if(u<lensEdge[0][0]||u>lensEdge.at(-1)[0])return;
    let i=1;
    while(u>lensEdge[i][0])i++;
    const [l,h,j]=lensEdge[i-1],[r,k,m]=lensEdge[i];
    const f=(u-l)/(r-l);
    if(y>h+(k-h)*f||y<j+(m-j)*f)return;
    return Object.freeze({lead,x,y,time});
  }
  function settle(marks,time) {
    let n=0;
    if(marks)for(const {x,y,lead:remote,time:born} of marks) {
      if(lead!==remote)continue;
      const age=time-born;
      if(age<0||age>=drainTime)continue;
      const r=.00084+.0006*Math.sin(513*x+337*y)**2;
      const run=Math.max(0,age-.21-.28*Math.cos(310*x)**2)**2*r;
      const h=y-run*2.94;
      const weight=Math.min(1,age*29,(drainTime-age)*1.61,(h+.023)*210);
      if(weight>0)film[n++].set(x+run*.28*Math.sin(1040*h),h,r,weight);
    }
    for(let i=n;i<beadCount&&film[i].w;i++)film[i].w=0;
  }
  return {lead,update,catchDrop,settle};
}

// Draw only the footprint of each bead, sampling the already resolved hall.
// The two eyes share one rendered view; keep the lens centres separated.
export function wetVisor(scene,renderer,camera) {
  const get=name=>scene.getObjectByName(name).getObjectByName('Safety glasses').material.userData.film;
  const own=get('Technician'),lead=get('Relay lead');
  const quad=new PlaneGeometry(2,2);
  const geometry=new InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute('position',quad.attributes.position);
  const film={value:own},focal={value:new Vector2()},hall={value:null};
  const dots=new Mesh(geometry,new ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{film,focal,hall},
    vertexShader:`
      uniform vec4 film[${beadCount}];
      uniform vec2 focal;
      varying vec2 uvHall, p;
      varying float wet;
      void main(){
        vec4 bead=film[gl_InstanceID];
        vec2 center=vec2(-bead.x+.012*sign(bead.x),bead.y+.001);
        vec2 q=position.xy;
        vec2 clip=focal*(center+bead.z*q*vec2(1.82,2.36))/.047;
        gl_Position=vec4(clip,0.,1.);
        uvHall=.5+.5*clip;
        p=q;
        wet=bead.w;
      }`,
    fragmentShader:`
      uniform sampler2D hall;
      uniform vec2 focal;
      varying vec2 uvHall, p;
      varying float wet;
      void main(){
        vec2 q=p*vec2(1.13+.22*p.y,1.09);
        float r=dot(q,q);
        vec2 deflect=focal*q*(.037-.018*r);
        vec3 c=texture2D(hall,uvHall-deflect).rgb;
        vec3 inner=texture2D(hall,uvHall-.47*deflect).rgb;
        vec3 outer=texture2D(hall,uvHall-1.41*deflect).rgb;
        float rim=smoothstep(.38,.85,r);
        float glint=exp(-14.*dot(q-vec2(-.22,.52),q-vec2(-.22,.52)));
        vec3 through=(.5*c+.25*(inner+outer))*(.91-.5*rim);
        through+=glint*vec3(.46,.55,.61)+rim*vec3(.05,.065,.07);
        gl_FragColor=vec4(through,.66*wet*(1.-smoothstep(.48,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dots.frustumCulled=false;
  return {
    prepare:()=>renderer.compileAsync(dots,camera),
    dispose(){geometry.dispose();dots.material.dispose()},
    draw(state,source) {
      if(state.reduced||!state.wash?.glass?.length)return;
      const remote=state.replayAngle===6&&state.partner;
      if(!remote&&!usesVisor(state))return;
      film.value=remote?lead:own;
      if(!film.value[0].w)return;
      let count=1;
      while(count<beadCount&&film.value[count].w)count++;
      geometry.instanceCount=count;
      hall.value=source;
      focal.value.set(camera.projectionMatrix.elements[0],camera.projectionMatrix.elements[5]);
      const clear=renderer.autoClear;
      renderer.autoClear=false;
      try { renderer.render(dots,camera); }
      finally { renderer.autoClear=clear;hall.value=null; }
    },
  };
}

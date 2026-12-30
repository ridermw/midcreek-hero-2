import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, Mesh, PlaneGeometry,
  Points, ShaderMaterial, Vector4,
} from 'three';
import { fabricate } from './fabrication.mjs';
import { locate, range, rowZ } from './echo.mjs';

function receiver(parent,index) {
  const pod=new Group();
  parent.add(pod);
  const f=fabricate(pod);
  const accent=index?0xffb543:0x65efdb;
  f.pipe([0,.002,0],[0,.014,0],.087,0x0c1621,f.matte);
  f.pipe([0,.014,0],[0,.025,0],.079,accent,f.enamel);
  f.pipe([0,.025,0],[0,.032,0],.074,0x4e6067);
  f.pipe([0,.032,0],[0,.034,0],.065,accent,f.light);
  f.pipe([0,.034,0],[0,.036,0],.058,0x152531);
  for(let i=-2;i<=2;i++){
    f.box(.012*i,.037,0,.004,.002,.06-.008*Math.abs(i),0x779598,f.matte);
  }
  for(let i=0;i<6;i++){
    const x=.069*Math.cos(i*Math.PI/3),z=.069*Math.sin(i*Math.PI/3);
    f.pipe([x,.031,z],[x,.034,z],.0035,0xa5c0be);
  }
  f.finish();
  return pod;
}

const shared=`
  uniform vec4 probes[2];
  uniform float clock, still, gain, solution;
  const vec3 tide=vec3(.066,1.33,1.02), ember=vec3(1.65,.75,.14);
  float peak(float d,float width){return 1.-smoothstep(0.,width,abs(d));}
  // Time-expanded display: one metre in 292 ms, one hundredth sonic speed.
  float pulse(vec4 pin){
    return mix(mod(max(0.,clock-pin.w)*3.43,max(5.,pin.z+1.4)),pin.z,still);
  }
`;

const field=`
  varying vec2 tile;
  float contour(vec4 pin, out float band){
    if(pin.z<=0.){band=0.;return 0.;}
    vec2 delta=tile-pin.xy;
    float distanceM=length(delta), edge=distanceM-pin.z;
    float w=clamp(fwidth(distanceM),.001,.04);
    band=peak(edge,.24);
    float live=distanceM-pulse(pin);
    float crest=peak(live,.056+w);
    float trail=peak(live+.31,.34)*max(0.,cos(53.*live))*.42;
    float ticks=step(.75,cos(atan(delta.y,delta.x)*80.));
    float sweep=(crest+trail)*(1.-smoothstep(.0,1.16,edge))*(1.-still);
    return .91*peak(edge,.022+w)+(.18+.12*ticks)*band+sweep*.5+
      peak(distanceM-.128,.024+w)+.25*peak(distanceM,.35);
  }
  void main(){
    float a,b;
    float left=contour(probes[0],a),right=contour(probes[1],b);
    float fix=peak(tile.y-${rowZ},.68);
    float grid=max(peak(fract(tile.x/.8)-.5,.013),peak(fract(tile.y/.4)-.5,.013));
    float gridLight=grid*.1*max(a,b);
    vec3 light=tide*left+ember*right+vec3(gridLight+1.41*a*b*fix);
    if(max(max(light.x,light.y),light.z)<.003)discard;
    gl_FragColor=vec4(light*gain,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// A cylindrical array of samples made visible along each returned range.
// Coincident arrivals on the cabinet line form a bright vertical crest.
function tracers(uniforms) {
  const layout=[];
  for(let i=0;i<2;i++)for(let n=0;n<468;n++)for(let j=0;j<13;j++)
    layout.push(i,n/468,j/13);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(layout,3));
  const material=new ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:shared+`
      varying vec3 energy;
      uniform float scale;
      void main(){
        vec4 p=position.x<.5?probes[0]:probes[1];
        float theta=6.2831853*(position.y+.0012*position.z);
        vec2 at=p.xy+vec2(cos(theta),sin(theta))*p.z;
        float valid=step(.001,p.z)*step(.045,at.y)*(1.-smoothstep(3.13,3.48,at.y));
        float pulseAt=peak(p.z-pulse(p),.94);
        float fix=peak(at.x-solution,.39)*peak(at.y-${rowZ},.65);
        float carrier=clock*(1.-still)*3.93;
        float mask=sin(23.*theta+carrier)+.53*sin(41.*theta-carrier*.64)+.22*cos(73.*theta);
        float extent=.052+.14*abs(mask)+.34*pulseAt+1.41*fix;
        vec3 point=vec3(at.x,.037+extent*position.z,at.y);
        vec4 mv=modelViewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(scale*(.006+.008*fix)/max(.12,-mv.z),1.25,5.8);
        float power=valid*gain*(.21+.45*pulseAt+1.6*fix)*(1.-position.z*.91);
        energy=power*mix(position.x<.5?tide:ember,vec3(1.7),fix);
      }
    `,
    fragmentShader:`
      varying vec3 energy;
      void main(){
        vec2 at=2.*gl_PointCoord-1.;
        gl_FragColor=vec4(energy*max(0.,1.-dot(at,at)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const points=new Points(geometry,material);
  points.frustumCulled=false;
  return points;
}

export function echoField(parent) {
  const root=new Group();
  root.visible=false;
  parent.add(root);
  const pods=[receiver(root,0),receiver(root,1)];
  const uniforms={
    probes:{value:[new Vector4(),new Vector4()]},
    clock:{value:0},still:{value:0},gain:{value:0},scale:{value:1},solution:{value:-25},
  };
  const floor=new Mesh(new PlaneGeometry(16.1,3.46),new ShaderMaterial({
    transparent:true,depthWrite:false,blending:AdditiveBlending,uniforms,
    vertexShader:`
      varying vec2 tile;
      void main(){
        vec4 site=modelMatrix*vec4(position,1.);
        tile=site.xz;
        gl_Position=projectionMatrix*viewMatrix*site;
      }
    `,
    fragmentShader:shared+field,
  }));
  floor.position.set(1.24,.016,1.76);
  floor.rotation.x=-Math.PI/2;
  const cloud=tracers(uniforms);
  for(const mesh of [floor,cloud]) {
    mesh.layers.set(1);
    mesh.renderOrder=6;
    root.add(mesh);
  }
  return (state,time,pixels)=>{
    const echo=state.echo;
    const age=echo?.lockedAt==null?0:state.reduced?2:time-echo.lockedAt;
    root.visible=Boolean(echo?.pins.length&&age<1.4&&state.station==null);
    if(!root.visible)return;
    for(let i=0;i<2;i++) {
      const pin=echo.pins[i];
      const vector=uniforms.probes.value[i];
      const pod=pods[i];
      pod.visible=Boolean(pin);
      if(!pin){vector.set(0,0,0,0);continue}
      vector.set(pin.x,pin.z,range(pin),pin.time);
      pod.position.set(pin.x,0,pin.z);
      pod.scale.setScalar(Math.min(1,(1.4-age)*4));
    }
    floor.visible=cloud.visible=echo.field;
    uniforms.gain.value=1-Math.min(1,age/1.1);
    uniforms.clock.value=time;
    uniforms.still.value=Number(state.reduced);
    uniforms.scale.value=pixels;
    uniforms.solution.value=locate(echo.pins)??-25;
  };
}

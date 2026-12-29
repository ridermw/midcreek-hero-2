import test from 'node:test';
import assert from 'node:assert/strict';
import { bays } from '../game/hall.mjs';
import { createLens } from '../game/lens.mjs';
import { Vector3 } from 'three';
import { createStorm, stormAction } from '../game/storm.mjs';
import { controlPoint } from '../game/visor.mjs';
import { arrive, createShift, incident } from '../game/shift.mjs';
import { enableHero } from '../game/hero.mjs';
import { clearHall } from '../game/patrol.mjs';

const zooms = [.8, 1, 1.6];
const rackX = bay => (bay + .5) * .8;
const serviceWall = -5.35;

test('both player views hold the selected bearing, including while facing away from the alarm',()=>{
  const state=createShift(),job=incident(state);
  const lens=createLens({clientWidth:1440,clientHeight:900});
  enableHero(state,job);
  const head=new Vector3(state.player/60,1.58,state.lane/60);
  for(const yaw of [-Math.PI/2,0,Math.PI/2,Math.PI]){
    state.hero.yaw=yaw;
    for(const visor of [false,true]){
      state.visor=visor;
      lens.follow(state,job,1,1/60,head);
      const dir=lens.camera.getWorldDirection(new Vector3());
      assert.ok(dir.x*Math.sin(yaw)-dir.z*Math.cos(yaw)>.44);
      assert.equal(lens.camera.layers.isEnabled(5),!visor);
      if(visor)assert.ok(lens.camera.position.distanceTo(head)<.04);
      else assert.ok(clearHall(lens.camera.position.x,lens.camera.position.z,-.23));
    }
  }
});

test('a shoulder orbit at either side of the row never cuts through a cabinet or the outer wall',()=>{
  const lens=createLens({clientWidth:390,clientHeight:844});
  const state=createShift(),job=incident(state);
  enableHero(state,job);
  for(const [x,z] of [[1,.74],[-1,-1.59],[8.61,2.9],[-6.34,1.15]]) {
    state.player=x*60;
    state.lane=z*60;
    for(let i=0;i<36;i++){
      state.hero.yaw=i*Math.PI/18;
      lens.follow(state,job,1+i/30,1/30,new Vector3(x,1.62,z));
      const eye=lens.camera.position;
      assert.ok(eye.y>.5&&eye.y<3.2);
      for(let n=1;n<=10;n++)assert.ok(clearHall(x+(eye.x-x)*n/10,z+(eye.z-z)*n/10,-.23));
    }
  }
});

test('a compressed cart boom keeps the complete operator in the overhead shot',()=>{
  for(const [clientWidth,clientHeight] of [[1440,900],[390,844]]){
    const lens=createLens({clientWidth,clientHeight});
    const state=createShift(false),job=incident(state);
    enableHero(state,job);
    state.phase='walk';
    state.hero.pushing=true;
    for(const [z,yaw] of [[.72,Math.PI],[3.16,0]]){
      state.lane=z*60;
      const head=new Vector3(state.player/60,1.63,z);
      for(let i=0;i<64;i++){
        state.hero.yaw=yaw+.6*Math.sin(i/12);
        lens.follow(state,job,i/60,1/60,head);
        assert.ok(lens.camera.position.distanceTo(head)>.4);
        assert.ok(lens.camera.layers.isEnabled(5),'upper body hidden from a distant camera');
      }
    }
  }
});

test('backing into the rack does not tilt a level shoulder view down at the helmet',()=>{
  const state=createShift(),job=incident(state);
  const lens=createLens({clientWidth:1280,clientHeight:800});
  enableHero(state,job);
  state.hero.yaw=Math.PI;
  state.hero.pitch=0;
  for(let j=0;j<=80;j++){
    state.lane=60*(2.32-j*.02);
    lens.follow(state,job,j/60,1/60,new Vector3(state.player/60,1.58,state.lane/60));
    assert.ok(lens.camera.getWorldDirection(new Vector3()).y>-.44);
    assert.ok(lens.camera.position.z>=.5);
  }
});

test('the shoulder camera eases into and out of repair without a jump or a trip through the rack',()=>{
  for(const [width,height] of [[1440,900],[390,844]]) {
    const lens=createLens({clientWidth:width,clientHeight:height});
    const state=createShift(),job=incident(state);
    state.player=job.target;
    enableHero(state,job);
    state.phase='walk';
    const {camera}=lens;
    const pos=new Vector3(), rot=camera.quaternion.clone();
    for(let n=0;n<100;n++) {
      state.hero.free=n<5||n>54;
      state.phase=state.hero.free?'walk':'repair';
      lens.follow(state,job,n/60,1/60);
      if(n) {
        assert.ok(camera.position.distanceTo(pos)<.25,'camera dolly jump');
        assert.ok(camera.quaternion.angleTo(rot)<.125,'camera turn jump');
      }
      assert.ok(clearHall(camera.position.x,camera.position.z,-.23));
      if(n===49) {
        const [x,y]=lens.project(.4,.63,.265);
        assert.ok(x>.1*width&&x<.9*width&&y<.8*height&&y>.15*height);
      }
      pos.copy(camera.position);
      rot.copy(camera.quaternion);
    }
  }
});

test('exiting a cutaway restores the live service lens, including orbit and field of view',()=>{
  const lens=createLens({clientWidth:1100,clientHeight:700});
  const state=createShift(),job=incident(state);
  enableHero(state,job);
  state.player=job.target;
  state.hero.free=false;
  state.phase='repair';
  lens.orbit(11,41);
  for(let i=0;i<55;i++)lens.follow(state,job,i/60,1/60);
  const {camera}=lens,eye=camera.position.clone(),rotation=camera.quaternion.clone(),fov=camera.fov;
  lens.follow({...state,hero:{...state.hero,free:true},phase:'walk',player:-86,replaying:true,
    replayAngle:2,frozen:true},job,.49,1/60);
  assert.ok(eye.distanceTo(camera.position)>2);
  lens.follow(state,job,55/60,1/60);
  assert.ok(eye.distanceTo(camera.position)<.02);
  assert.ok(rotation.angleTo(camera.quaternion)<.002);
  assert.ok(Math.abs(camera.fov-fov)<.2);
});

test('trackside does not back into a cabinet and fill the shot with the helmet',()=>{
  const lens=createLens({clientWidth:1440,clientHeight:900});
  const state=createShift(),job=incident(state);
  enableHero(state,job);
  Object.assign(state,{replaying:true,replayAngle:1,phase:'walk'});
  for(const yaw of [-Math.PI/2,0,Math.PI/2,Math.PI]) {
    state.hero.yaw=yaw;
    lens.follow(state,job,2,1/60);
    const x=state.player/60,z=state.lane/60;
    for(const y of [.08,1.83]){
      const [u,v,d]=lens.project(x,y,z);
      assert.ok(u>60&&u<1380&&v>10&&v<890&&Math.abs(d)<1);
    }
  }
});

test('entering a storm from above the roof cuts inside the lane, including a restart after a trip',()=>{
  const lens=createLens({clientWidth:1440,clientHeight:900});
  const state=createShift(),job=incident(state);
  lens.follow(state,job,0,1/60);
  assert.ok(lens.camera.position.y>4);
  state.phase='storm';
  state.storm=createStorm(()=>.99);
  for(const action of ['start','skip','coast','skip','coast','skip','coast','skip','retry']) {
    stormAction(state.storm,action);
    lens.follow(state,job,state.storm.time,1/60);
    if(state.storm.phase==='lost')continue;
    assert.ok(lens.camera.position.y>.5 && lens.camera.position.y<2);
    assert.ok(lens.camera.position.z>1 && lens.camera.position.z<3.2);
  }
});

test('the near lens keeps the traveling filter in frame, and the floor ray finds the film in metres',()=>{
  const lens=createLens({clientWidth:320,clientHeight:568});
  const state=createShift(true,true,()=>.99);
  state.visor=state.reduced=true;
  state.index=state.jobs.findIndex(([type])=>type==='thermal');
  state.phase='work';
  const job=incident(state),target=new Vector3();
  const eye=new Vector3(job.bay*.8+.72,1.62,.54);
  for(const progress of [.17,.54,.8]){
    state.progress=progress;
    lens.follow(state,job,0,1/60,eye);
    controlPoint(target,state,job);
    const [x,y]=lens.project(...target.toArray());
    assert.ok(x>80&&x<240&&y>135&&y<355);
  }
  state.visor=false;
  state.phase='ready';
  lens.follow(state,job,0,1/60,eye);
  const [x,z]=lens.onFloorTile(...lens.project(.285,.007,.715));
  assert.ok(Math.hypot(x-.285,z-.715)<.0001);
});

function atConsole(bay, zoom) {
  const state = { ...createShift(), jobs: [['fire', bay]], phase: 'walk', zoom };
  arrive(state);
  return state;
}

// service.mjs: centre X, half-width, height and depth from the wall, in metres.
// Include the cart and clock, tank headers and bollard, and suppression pipe.
const equipment = [
  [-5, 2.27, 2.91, 1.83],
  [ 0, 2.26, 3.48, 1.93],
  [ 5, 2.28, 3.55, 1.52],
];

for (const [width, height] of [[1280, 720], [1024, 768], [390, 844], [320, 568], [844, 390]]) {
  const canvas = { clientWidth: width, clientHeight: height };
  const view = `${width}×${height}`;

  function visible(lens, point, label) {
    const [u, v, depth] = lens.project(...point);
    assert.ok(u >= 0 && u < width && v >= 0 && v < height && Math.abs(depth) <= 1,
      `${label}: [${point}] projects to (${u.toFixed(2)}, ${v.toFixed(2)}), depth ${depth}`);
    return [u, v];
  }

  test(`all rack faces pick their own bay during inspection at ${view}`, () => {
    const lens = createLens(canvas);
    const state = { ...createShift(), reduced: true };
    const job = incident(state);
    for (const zoom of zooms) for (const bay of bays) {
      Object.assign(state, { inspect: bay, zoom });
      lens.follow(state, job, 0, 1 / 60);
      const label = `bay ${bay}, ${zoom}×`;
      // Inside the 627 mm wide, 42U insert in rack-row.mjs, not the pick plane.
      for (const [dx, y] of [[-.29, .56], [0, 1.11], [.29, 1.66]]) {
        const tap = visible(lens, [rackX(bay) + dx, y, .008], label);
        assert.equal(lens.onRack(...tap), bay, label);
      }
      if (zoom <= 1) {
        const neighbor = bays.includes(bay + 1) ? bay + 1 : bay - 1;
        const tap = visible(lens, [rackX(neighbor), 1.11, .008], label);
        assert.equal(lens.onRack(...tap), neighbor, label);
      }
    }
  });

  for (const bay of [-2, 1]) {
    test(`fire controls stay visible from the aisle at ${view}, bay ${bay}`, () => {
      const lens = createLens(canvas);
      for (const zoom of zooms) {
        const state = atConsole(bay, zoom);
        state.reduced = true;
        for (const [step, drag] of [[0, 0], [0, .15], [1, 0]]) {
          state.step = step;
          const job = incident(state);
          lens.home();
          lens.orbit(width * drag, 0);
          lens.follow(state, job, 0, 1 / 60);
          const label = `${job.rack} ${job.action}, ${zoom}×, drag ${drag}`;
          // The exit wall's cabinet grilles reach x = -7 m (architecture.mjs).
          assert.ok(lens.camera.position.x > -7, `${label}: camera behind exit cabinets`);
          // Plunger and both guards on the remote stand in incidents.mjs.
          const x = job.target / 60 - .23;
          visible(lens, [x, 1.113, .522], label);
          for (const side of [-1, 1]) visible(lens, [x + side * .203, 1.11, .544], label);
        }
      }
    });
  }

  test(`the release pans from the console to both nozzles and the burning vent at ${view}`, () => {
    for (const zoom of zooms) {
      const lens = createLens(canvas);
      const state = atConsole(1, zoom);
      state.step = 1;
      const job = incident(state);
      const x = rackX(job.bay);
      lens.follow(state, job, 0, 1 / 60);
      state.phase = 'work';
      // Follow the actual 2.16 s release through the active jets, not a fresh camera cut.
      for (let frame = 1; frame <= 90; frame++) {
        const t = frame / 60;
        state.progress = t / 2.16;
        lens.follow(state, job, t, 1 / 60);
        if (t < 1) continue;
        const label = `${zoom}× at ${t}s`;
        visible(lens, [x, .703, .168], label);
        for (const side of [-1, 1]) visible(lens, [x + side * .19, 1.996, .25], label);
      }
    }
  });

  test(`manual suppression keeps the live plunger in reach until released at ${view}`,()=>{
    for(const zoom of zooms){
      const state=atConsole(1,zoom);
      Object.assign(state,{step:1,phase:'work',handsOn:true,progress:.18});
      const lens=createLens(canvas),job=incident(state);
      for(let i=0;i<80;i++)lens.follow(state,job,i/60,1/60);
      const [x,y]=visible(lens,[job.target/60-.23,1.113,.522],'manual release');
      assert.ok(x>40&&x<width-40&&y>90&&y<height-95);
    }
  });

  test(`tour fits the equipment at normal or wider zoom and permits close-ups at ${view}`, () => {
    const lens = createLens(canvas);
    const state = { ...createShift(), reduced: true };
    for (const [station, [x, halfWidth, top, depth]] of equipment.entries()) {
      let lastSpan = 0;
      for (const zoom of zooms) {
        Object.assign(state, { station, zoom });
        lens.follow(state, incident(state), 0, 1 / 60);
        const label = `station ${station}, ${zoom}×`;
        visible(lens, [x, top / 2, serviceWall + depth / 2], label);
        const span = lens.project(x + halfWidth, 0, serviceWall)[0] - lens.project(x - halfWidth, 0, serviceWall)[0];
        assert.ok(span > lastSpan, label);
        lastSpan = span;
        if (zoom > 1) continue;
        for (const u of [x - halfWidth, x + halfWidth]) for (const y of [0, top]) {
          for (const z of [serviceWall, serviceWall + depth]) visible(lens, [u, y, z], label);
        }
      }
    }
  });

  test(`inspection eases to the same view at 30 and 120 Hz at ${view}`, () => {
    function transition(fps) {
      const lens = createLens(canvas);
      const state = createShift();
      const job = incident(state);
      const face = () => lens.project(rackX(job.bay), 1.11, .008);
      lens.follow(state, job, 0, 1 / fps);
      const [start] = face();
      state.inspect = job.bay;
      let midway, moving;
      for (let frame = 1; frame <= fps * 1.5; frame++) {
        moving = lens.follow(state, job, frame / fps, 1 / fps);
        if (frame === fps / 10) {
          assert.ok(moving);
          midway = face();
        }
      }
      assert.equal(moving, false);
      const [end] = face();
      assert.ok(start > midway[0] && midway[0] > end, 'approach the rack without snapping');
      return midway;
    }
    const [x, y] = transition(30);
    const [u, v] = transition(120);
    assert.ok(Math.hypot(x - u, y - v) < 1, 'same screen position within one pixel at 100 ms');
  });
}

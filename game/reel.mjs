import { createScene } from './audio.mjs';
import { duration as testDuration } from './thermal.mjs';

// The grid records accepted switch edges, not the labels in the live panel.
function switchCue(before,g) {
  if(g.phase==='stable')return 'sync';
  if(before.phase==='tripped')return 'reset';
  if(g.spin==null)return 'ABC'[g.focus??g.isolated.findIndex((value,i)=>value!==before.isolated[i])];
  if(before.spin==null)return 'start';
  if(before.bypass!==g.bypass)return g.bypass?'bypass':'release';
  if(before.banks!==g.banks)return g.banks-before.banks>1?'all':'bank'+g.banks;
  if(before.pump!==g.ties[0])return 'pump';
  if(before.fan!==g.ties[1])return 'fan';
  return 'wait';
}

// One private mix per take. The recorder reuses its state and grid objects;
// remember only the edges we need, never the mutable frame itself.
export function reelMix(context,output) {
  const scene=createScene(context,output);
  scene.gate(true,false);
  const storm={};
  let previous,grid;
  return ({state,job,time},dt)=>{
    const {phase,errors,attempted,traced,scan,patrol,grid:g,pulse,infrared}=state;
    const sample=patrol?.sample;
    const task=job.action===job.solution?job:{...job,solution:job.action};
    let listener=state.replayAngle?{...state,visor:state.replayAngle===3}:state;
    if(state.storm) {
      // The weather engine distinguishes watches by identity. Preserve it
      // across samples but cut pending thunder on a recorded fast-forward.
      const skip=state.storm.time-storm.time>dt+.15;
      listener={...listener,storm:Object.assign(storm,state.storm)};
      if(skip)scene.play('storm:skip',listener,task);
    } else if(g) {
      if(grid?.event!==g.event) {
        if(grid)scene.play('grid:'+switchCue(grid,g),state,task);
        grid={event:g.event,phase:g.phase,banks:g.banks,bypass:g.bypass,spin:g.spin,
          pump:g.ties[0],fan:g.ties[1],isolated:g.isolated.slice()};
      }
    } else {
      const leadRepair=state.partner&&state.history.find(item=>item.type==='coolant');
      const liveErrors=errors-(leadRepair?.errors??0);
      if(previous) {
        if(state.plant) {
          if(phase==='walk'&&previous.phase==='work'&&state.history.length>previous.repairs)scene.play('clear',state,task);
          if(phase!=='done' && state.plant.shed!==previous.shed)scene.play('relay',state,task);
        }
        if(phase==='listen'&&state.echo.pins.length>(previous.pins??0))scene.play('ping',state,task);
        else if(previous.phase==='listen'&&phase==='walk')scene.play('found',state,task);
        else if(previous.phase==='hunt'&&phase==='ready')scene.play('precision',state,task);
        else if(phase!==previous.phase)scene.play(phase==='route'?'dispatch':phase,state,task);
        if(liveErrors>previous.liveErrors)scene.play('wrong',state,task);
        if(state.hero?.hit>previous.hit)scene.play('impact',state,task);
        if(attempted&&!previous.attempted)scene.play(state.precision?'precision':'miss',state,task);
        const probe=phase==='hunt'&&previous.phase==='hunt'&&pulse!==previous.pulse&&
          (previous.pulse<0||pulse<previous.pulse||pulse===testDuration);
        if(probe||(sample!=null&&sample!==previous.sample)||(traced&&!previous.traced))scene.play('sample',state,task);
        else if(phase===previous.phase&&(scan!==previous.scan||infrared!==previous.infrared))scene.play('scan',state,task);
      }
      previous={phase,liveErrors,attempted,traced,scan,sample,pulse,infrared,pins:state.echo?.pins.length,
        hit:state.hero?.hit,shed:state.plant?.shed,repairs:state.history.length};
      if(patrol?.speed>.02)listener={...state,phase:'walk',survey:true,route:'foot',cycle:patrol.cycle,speed:patrol.speed};
    }
    scene.update(listener,task,time,dt);
  };
}

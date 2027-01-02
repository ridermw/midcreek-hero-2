import test from 'node:test';
import assert from 'node:assert/strict';
import { clearHall } from '../game/patrol.mjs';
import { bounds, clearAisle, racks, route, sites, sight } from '../game/aisle-layout.mjs';
import { reachableArea } from '../scripts/measure-aisle.mjs';

const entry={x:-128/60,z:64/60};

test('tenfold increase counts the connected floor at boot clearance, not decoration or rack area',()=>{
  const before=reachableArea(clearHall);
  assert.ok(Math.abs(before-58.335)<.01);
  assert.ok(reachableArea(clearAisle)>10*before);
  assert.equal(new Set(racks.map(r=>r.id)).size,racks.length);
  assert.ok(racks.every(({x,z})=>!clearAisle(x,z-.5)));
  assert.equal(clearAisle(bounds.x0+.18,0),false);
  assert.equal(sites.coolant.id,'B07');
  assert.equal(sites.coolant.x,.4);
});

test('each dispatch point has an unobstructed reachable working side, including the exit panel',()=>{
  for(const [key,site] of Object.entries(sites)){
    assert.ok(clearAisle(site.slot.x,site.slot.z),key);
    const path=route(entry,site.slot);
    assert.ok(path?.length,key);
    assert.deepEqual(path.at(-1),site.slot);
    for(const [i,point] of path.entries()){
      const start=i?path[i-1]:entry;
      for(let n=0;n<=100;n++){
        const t=n/100;
        assert.ok(clearAisle(start.x+(point.x-start.x)*t,start.z+(point.z-start.z)*t),key);
      }
    }
    assert.ok(sight(site.slot,site),key);
  }
  assert.equal(sight({x:.4,z:-2},sites.coolant),false);
  assert.equal(route(entry,{x:.4,z:-.5}),null);
});

test('the old-bank cut-through is on foot only; wheels must go around',()=>{
  const front={x:-13.8,z:1.5},back={x:-13.8,z:-2.6};
  assert.equal(clearAisle(front.x,-.55),true);
  assert.equal(clearAisle(front.x,-.55,.25),false);
  assert.equal(route(front,back).length,1);
  assert.ok(route(front,back,.25).length>=3);
  const path=route(front,back,0,[{x:-13.8,z:-.4,r:.72}]);
  assert.ok(path?.length>=3);
});

test('the waiting tray trolley is solid, with an actual stance on either side and a usable through aisle',()=>{
  assert.equal(clearAisle(7.2,2.94),false);
  assert.ok(clearAisle(6.45,2.75)&&clearAisle(7.95,2.75));
  assert.ok(route({x:3,z:1.7},{x:15,z:1.7},.25));
});

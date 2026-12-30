import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, Group } from 'three';
import { createCeiling } from '../game/ceiling.mjs';
import { tubeRange } from '../game/lighting-layout.mjs';
import { createShift, incident } from '../game/shift.mjs';

test('every live diffuser pair reaches the surface shaders without wrapping during an outage and recovery',()=>{
  const parent=new Group();
  const ceiling=createCeiling(parent);
  const lights=parent.getObjectByName('Aisle diffusers');
  const {data}=ceiling.radiance.image;
  const state=createShift();
  const a=new Color(),b=new Color();
  const original=data.slice();
  function check() {
    for(let i=0;i<lights.count;i+=2) {
      lights.getColorAt(i,a);
      lights.getColorAt(i+1,b);
      const pair=a.lerp(b,.5).toArray();
      for(let k=0;k<3;k++)
        assert.ok(Math.abs(data[2*i+k]*tubeRange/255-pair[k])<=tubeRange/510+1e-6,
          `diffuser ${i} channel ${k} disagrees with the light it casts`);
    }
  }
  check();
  state.index=2;
  ceiling.update(state,incident(state),1,0);
  check();
  assert.notDeepEqual(data,original);
  state.step=1;
  ceiling.update(state,incident(state),2,1/60);
  check();
  ceiling.update(state,incident(state),3,0);
  assert.deepEqual(data,original);
});

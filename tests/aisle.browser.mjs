// Run against the standalone file with Playwright Core on NODE_PATH.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const {chromium}=createRequire(import.meta.url)(process.env.GAME_LAB_PLAYWRIGHT_PATH||'playwright-core');
async function launch(t,options={},init) {
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:720},...options});
  const errors=[];
  t.after(async()=>{await browser.close();assert.deepEqual(errors,[])});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.context().setOffline(true);
  if(init)await page.addInitScript(init);
  await page.goto(pathToFileURL('dist/Cel-Shift.html').href);
  await page.waitForSelector('main[aria-busy=false]');
  assert.equal(await page.getAttribute('#hall','data-renderer'),'webgl2');
  assert.ok(await page.isVisible('#field'),'Explore is ready without a menu');
  return page;
}

test('WebGL context loss leaves the illustrated hall playable',async t=>{
  const p=await launch(t);
  await p.locator('#hall').evaluate(hall=>hall.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await p.waitForSelector('#hall[data-renderer=canvas]');
  await p.click('#actions button[value=dispatch]',{timeout:2000});
  assert.ok(await p.isVisible('#actions button[value=foot]'));
});

test('capture is a single-purpose gesture; independent visor/Trace and unlock keep the same job',async t=>{
  const p=await launch(t);
  await p.mouse.click(486,354);
  await p.waitForFunction(()=>document.pointerLockElement===document.querySelector('#hall'));
  assert.equal(await p.getAttribute('#command','aria-pressed'),'false');
  for(let i=0;i<7;i++)await p.mouse.wheel(0,-100);
  await p.waitForSelector('#visor[aria-pressed=true]');
  await p.keyboard.press('t');
  assert.equal(await p.getAttribute('#scan','aria-pressed'),'true');
  await p.keyboard.press('h');
  await p.waitForSelector('#visor[aria-pressed=false]');
  assert.equal(await p.getAttribute('#scan','aria-pressed'),'true');
  await p.keyboard.press('m');
  await p.waitForFunction(()=>!document.pointerLockElement);
  await p.click('[data-dest=coolant]');
  await p.keyboard.press('Escape');
  assert.ok(!await p.isVisible('#settings'));
  assert.equal(await p.evaluate(()=>!!document.pointerLockElement),false);
  await p.keyboard.press('y');
  await p.waitForFunction(()=>/B07 verified/.test(document.querySelector('#caption').textContent),null,{timeout:19000});
  await p.keyboard.press('m');
  assert.match(await p.innerText('[data-dest=coolant]'),/Resolved/);
});

test('lock denial, inaccessible storage and reduced motion leave stepped work playable',async t=>{
  const p=await launch(t,{reducedMotion:'reduce'},()=>{
    Object.defineProperty(window,'localStorage',{get(){throw Error('no storage')}});
    HTMLCanvasElement.prototype.requestPointerLock=()=>Promise.reject(new DOMException('denied'));
  });
  await p.mouse.click(660,343);
  await p.keyboard.press('m');
  await p.click('[data-dest=coolant]');
  await p.click('#walkHere');
  await p.waitForSelector('[data-work=turn]');
  for(let i=0;i<4;i++)await p.click('[data-work=turn]');
  await p.click('[data-work=clamp]');
  await p.click('[data-work=seal]');
  await p.click('[data-work=seatSeal]');
  await p.waitForFunction(()=>document.querySelector('#caption').textContent.includes('Resolved'));
  await p.keyboard.press('o');
  await p.waitForSelector('#command[aria-pressed=true]');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#command[aria-pressed=false]');
});

test('Local radio voice defaults off and remembers each choice across reloads',async t=>{
  const p=await launch(t,{},()=>{
    window.SpeechSynthesisUtterance=class {};
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{localService:true,lang:'en-US'}],
      addEventListener(){},cancel(){},speak(){}
    }});
  });
  const voice=p.getByRole('checkbox',{name:'Local radio voice'});
  await p.click('#menu');
  assert.equal(await voice.isChecked(),false);
  for(const enabled of [true,false]){
    await voice.setChecked(enabled);
    await p.reload();
    await p.waitForSelector('main[aria-busy=false]');
    await p.click('#menu');
    assert.equal(await voice.isChecked(),enabled);
  }
});

test('touch-only guide and cable work survive a wrong socket',async t=>{
  const p=await launch(t,{isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  await p.tap('#menu');
  await p.selectOption('#lesson','cable');
  await p.tap('#learn');
  await p.tap('#hud');
  await p.tap('#walkHere');
  await p.waitForSelector('[data-work="end:0"]');
  await p.tap('[data-work="end:0"]');
  await p.tap('[data-work="socket:2"]');
  await p.tap('[data-work="socket:0"]');
  for(const i of [1,2,3]){
    await p.tap(`[data-work="end:${i}"]`);
    await p.tap(`[data-work="socket:${i}"]`);
  }
  assert.match(await p.innerText('#caption'),/Resolved/);
});

test('the second aimed click can approach B07; a partial drag, pause and regrip retain the gauge',async t=>{
  const p=await launch(t);
  await p.mouse.click(635,347);
  await p.waitForFunction(()=>!!document.pointerLockElement);
  await p.waitForSelector('[data-work=approach]');
  await p.mouse.click(635,347);
  await p.waitForSelector('[data-work=turn]');
  await p.mouse.down();
  await p.mouse.move(737,347,{steps:7});
  await p.mouse.up();
  await p.waitForFunction(()=>!/2\.8 bar/.test(document.querySelector('#reading').textContent));
  const reading=await p.innerText('#reading');
  await p.evaluate(()=>document.exitPointerLock());
  await p.waitForFunction(()=>!document.pointerLockElement);
  await p.click('#menu');
  await p.click('#resume');
  assert.equal(await p.innerText('#reading'),reading);
  assert.equal(await p.evaluate(()=>!!document.pointerLockElement),false);
});

test('moving away with the radio open does not redirect a call to a different pin',async t=>{
  const p=await launch(t);
  await p.click('#menu');await p.click('#shortest');
  assert.equal(await p.isVisible('#atlas'),true);
  assert.equal(await p.locator('[data-dest]').count()>=6,true);
  await p.click('[data-dest=catch]');await p.click('#walkHere');
  await p.waitForSelector('[data-work=release]');
  await p.keyboard.press('m');await p.click('[data-dest=supply]');await p.click('#closeMap');
  await p.click('#comms');
  assert.match(await p.innerText('#channel'),/G01/);
  await p.keyboard.down('s');await p.waitForTimeout(1400);await p.keyboard.up('s');
  await p.click('[data-say=take]');
  await p.waitForFunction(()=>document.querySelector('#caption').innerText.includes('I have it.'));
  assert.match(await p.innerText('#caption'),/G01/);
});

test('the brief can be walked out of; observation during a replay cannot change live inventory',async t=>{
  const p=await launch(t);
  await p.click('#menu');await p.click('#shortest');
  await p.waitForSelector('#atlas',{timeout:2000});
  await p.keyboard.down('d');await p.waitForTimeout(300);await p.keyboard.up('d');
  assert.ok(!await p.isVisible('#atlas'));
  await p.keyboard.press('m');await p.click('[data-dest=stock]');await p.click('#walkHere');
  await p.click('[data-work="get:disk"]');
  await p.click('#menu');await p.click('#reviewLast');await p.click('#play');
  await p.waitForTimeout(310);
  await p.keyboard.press('c');
  await p.click('#back');
  assert.match(await p.innerText('#manifest'),/HDD/);
  assert.equal(await p.locator('[data-work="get:disk"]').count(),0);
});

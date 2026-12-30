// Run after build:offline with Playwright on NODE_PATH (see game/README.md).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const {chromium}=createRequire(import.meta.url)(process.env.GAME_LAB_PLAYWRIGHT_PATH||'playwright-core');

async function phone(t,reducedMotion='no-preference') {
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  t.after(()=>assert.deepEqual(errors,[]));
  await page.context().setOffline(true);
  await page.goto(pathToFileURL('dist/Cel-Shift.html').href);
  await page.waitForSelector('main[aria-busy=false]');
  assert.equal(await page.getAttribute('#hall','data-renderer'),'webgl2');
  return page;
}

const action=value=>`#actions button[value="${value}"]`;

test('lifting a thumb after a tool reaches the stop cannot click the next job',async t=>{
  const page=await phone(t);
  const cdp=await page.context().newCDPSession(page);
  async function hold(selector,fraction) {
    const {x,y,width,height}=await page.locator(selector).boundingBox();
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',
      touchPoints:[{x:x+width*.5,y:y+height*fraction}]});
  }
  const lift=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  for(const id of ['#menu','#manual','#resume',action('dispatch'),action('foot'),action('face')])await page.tap(id);
  await hold('#move',.12);
  await page.waitForSelector(action('engage')+'[aria-disabled=false]');
  await lift();
  for(const value of ['engage','Close valve','auto','Fit seal'])await page.tap(action(value));
  await page.waitForSelector('#grip');
  await hold(action('drive'),.5);
  await page.waitForSelector(action('next'));
  await lift();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.ok(await page.isVisible(action('next')),'release skipped the restored rack');
  await page.tap(action('next'));
  assert.ok(await page.isVisible(action('dispatch')),'a fresh tap must still work');
});

test('system reduced motion skips travel by default but an explicit choice can animate untimed repairs',async t=>{
  const page=await phone(t,'reduce');
  for(const id of ['#menu','#guided','#practice',action('dispatch'),action('foot')])await page.tap(id);
  await page.waitForSelector(action('setpoint'));
  await page.tap(action('Close valve'));
  await page.waitForSelector(action('Open valve'));
  await page.tap('#menu');
  assert.ok(await page.isVisible('#motion'),'missing in-game motion preference');
  assert.equal(await page.isChecked('#motion'),true);
  await page.tap('#motion');
  if(!await page.isChecked('#untimed'))await page.tap('#untimed');
  await page.tap('#resume');
  await page.tap(action('Fit seal'));
  await page.waitForSelector(action('busy'),{timeout:1200});
  assert.equal(await page.isVisible(action('lock')),false);
  await page.waitForSelector(action('next'));
});

test('dragging the live valve takes over from the timer and finishes without a button hold',async t=>{
  const page=await phone(t);
  for(const id of ['#menu','#guided','#practice',action('dispatch'),action('foot'),action('Close valve')])
    await page.tap(id);
  const ring=page.locator('#grip');
  await ring.waitFor({state:'visible',timeout:1000});
  const cdp=await page.context().newCDPSession(page);
  const turn=async()=>{
    const box=await ring.boundingBox();
    const cx=box.x+box.width/2,cy=box.y+box.height/2,r=box.width*.45;
    for(let i=0;i<=24;i++) {
      const a=i*Math.PI/24;
      await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',
        touchPoints:[{x:cx+r*Math.sin(a),y:cy-r*Math.cos(a)}]});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await turn();
  assert.ok(await page.isVisible(action('drive'))||await page.isVisible(action('Open valve')));
  if(await ring.isVisible())await turn();
  await page.waitForSelector(action('Open valve'),{timeout:2000});
  assert.ok(await page.isVisible(action('Fit seal')));
});

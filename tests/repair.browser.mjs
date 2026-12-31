// Run after build:offline with Playwright on NODE_PATH (see game/README.md).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const {chromium}=createRequire(import.meta.url)(process.env.GAME_LAB_PLAYWRIGHT_PATH||'playwright-core');

async function game(t,options) {
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage(options);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  t.after(()=>assert.deepEqual(errors,[]));
  await page.context().setOffline(true);
  await page.goto(pathToFileURL('dist/Cel-Shift.html').href+'?legacy');
  await page.waitForSelector('main[aria-busy=false]');
  assert.equal(await page.getAttribute('#hall','data-renderer'),'webgl2');
  return page;
}

const phone=(t,reducedMotion='no-preference')=>game(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion});
const action=value=>`#actions button[value="${value}"]`;

test('click the technician, pan independently, then walk to the alarm without auto-repairing',async t=>{
  const page=await game(t,{viewport:{width:1280,height:720}});
  const beacon=page.locator('#beacon');
  const distance=()=>beacon.locator('span').textContent();
  const clickAlarm=async()=>{
    const b=await beacon.boundingBox();
    await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
  };
  const before=await distance();
  await page.mouse.click(486,354);
  assert.ok(await page.isVisible('#command[aria-pressed=true]'),'the technician was not selected');
  const frames=n=>page.evaluate(n=>new Promise(resolve=>requestAnimationFrame(function tick(){
    if(--n)requestAnimationFrame(tick);else resolve();
  })),n);
  await frames(40);
  const start=await beacon.boundingBox();
  await page.keyboard.down('d');
  await frames(20);
  await page.keyboard.up('d');
  assert.ok((await beacon.boundingBox()).x<start.x-20);
  assert.equal(await distance(),before);
  await clickAlarm();
  await frames(18);
  assert.ok(await page.isVisible(action('dispatch')),'a move order accepted a job');
  assert.notEqual(await distance(),before);
  await page.click(action('dispatch'));
  await page.click(action('foot'));
  const enRoute=await distance();
  await page.mouse.click(840,480);
  await frames(25);
  assert.notEqual(await distance(),enRoute);
  await clickAlarm();
  await page.waitForSelector(action('engage')+'[aria-disabled=false]',{timeout:4800});
  await frames(45);
  assert.ok(await page.isVisible(action('engage')));
  await clickAlarm();
  await page.waitForSelector(action('Close valve'),{timeout:2200});
  assert.ok(!await page.isVisible('#command'));
});

test('Repair accepts a second thumb and ignores drift from the old walking contact while kneeling',async t=>{
  const page=await phone(t);
  assert.ok(!await page.isVisible('#command'));
  for(const id of [action('dispatch'),action('foot'),action('face')])await page.tap(id);
  const cdp=await page.context().newCDPSession(page);
  const fingers=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const pad=await page.locator('#move').boundingBox();
  const left={x:pad.x+pad.width*.5,y:pad.y+pad.height*.12,id:1};
  await fingers('touchStart',left);
  await page.waitForSelector(action('engage')+'[aria-disabled=false]');
  const repair=await page.locator(action('engage')).boundingBox();
  const right={x:repair.x+repair.width*.5,y:repair.y+repair.height*.5,id:2};
  await fingers('touchStart',left,right);
  await fingers('touchEnd',right);
  await page.waitForSelector(action('Close valve'),{timeout:2600});
  await fingers('touchMove',{...left,x:left.x+11});
  await fingers('touchEnd');
  assert.ok(await page.isVisible(action('Close valve')),'leftover walking input cancelled repair');
  const back=await page.locator('#move').boundingBox();
  await page.touchscreen.tap(back.x+back.width*.5,back.y+back.height*.9);
  assert.ok(await page.isVisible(action('engage')),'a fresh pad gesture should leave the fixture');
});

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

test('guided travel and the valve key animate by default even on a phone requesting reduced motion',async t=>{
  const page=await phone(t,'reduce');
  await page.tap('#menu');
  assert.equal(await page.isChecked('#motion'),false);
  for(const id of ['#guided','#practice',action('dispatch'),action('foot')])await page.tap(id);
  await page.waitForSelector(action('busy'),{timeout:1200});
  await page.tap(action('Close valve'));
  await page.waitForSelector('#grip.key',{timeout:1500});
  assert.ok(await page.isVisible(action('lock')));
});

test('the game remembers Reduce motion across reloads and can animate untimed repairs again',async t=>{
  const page=await phone(t);
  await page.tap('#menu');
  await page.tap('#motion');
  await page.reload();
  await page.waitForSelector('main[aria-busy=false]');
  await page.tap('#menu');
  assert.equal(await page.isChecked('#motion'),true);
  assert.ok(await page.isDisabled('#manual'));
  for(const id of ['#guided','#practice',action('dispatch'),action('foot')])await page.tap(id);
  await page.waitForSelector(action('setpoint'),{timeout:1200});
  await page.tap(action('Close valve'));
  await page.waitForSelector(action('Open valve'),{timeout:1200});
  await page.tap('#menu');
  await page.tap('#motion');
  await page.tap('#untimed');
  await page.tap('#resume');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.tap(action('Fit seal'));
  await page.waitForSelector(action('busy'),{timeout:1200});
  assert.equal(await page.isVisible(action('lock')),false);
  await page.waitForSelector(action('next'));
  await page.reload();
  await page.waitForSelector('main[aria-busy=false]');
  assert.equal(await page.isChecked('#motion'),false);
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
  await page.tap(action('Fit seal'));
  await ring.waitFor({state:'visible'});
  assert.ok(await page.isVisible(action('drive')),'the second tool dropped back into timed mode');
  await turn();
  if(await ring.isVisible())await turn();
  await page.waitForSelector(action('next'),{timeout:2000});
  await page.tap(action('next'));
  assert.equal(await page.isChecked('#manual'),false,'a single repair changed the shift preference');
});

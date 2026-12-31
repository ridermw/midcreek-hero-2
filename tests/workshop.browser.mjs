// Like the other .browser.mjs suites, run explicitly with Playwright Core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const {chromium}=createRequire(import.meta.url)(process.env.GAME_LAB_PLAYWRIGHT_PATH||'playwright-core');

test('native Web Audio: one transport, independent levels and no duplicate or stale handling',async t=>{
  const server=await createServer({appType:'custom',logLevel:'error',
    server:{host:'127.0.0.1',hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});
  t.after(()=>server.close());
  await server.listen();
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const url=server.resolvedUrls.local[0]+'audio-check';
  await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto(url);
  await page.mouse.click(25,25);
  const result=await page.evaluate(async()=>{
    const {createScene}=await import('./audio.mjs');
    const {createAisle}=await import('./long-aisle.mjs');
    const {operate}=await import('./fieldwork.mjs');
    const {sites}=await import('./aisle-layout.mjs');
    const state=createAisle('practice','disk');
    const ctx=new AudioContext({sampleRate:44100,sinkId:{type:'none'}});
    const meter=ctx.createAnalyser(), starts=[];
    meter.connect(ctx.destination);
    const make=ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource=()=>{
      const node=make(), start=node.start.bind(node);
      node.start=(...args)=>{
        if (node.buffer.duration!==4) starts.push({frames:node.buffer.length,channels:node.buffer.numberOfChannels,
          loop:node.loop,speed:node.playbackRate.value});
        start(...args);
      };
      return node;
    };
    const scene=createScene(ctx,meter);
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    let time=0;
    const tick=()=>scene.update(state,null,time+=.05,.05);
    function visit(key,action) {
      const {x,z}=sites[key].slot;
      state.player=x*60;
      state.lane=z*60;
      if (action) operate(state,'player',key,action);
    }
    async function measure(music,effects) {
      scene.setMix(music,effects);
      tick();
      await wait(340);
      const samples=new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(samples);
      return Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
    }
    scene.gate(true);
    await ctx.resume();
    tick();
    for (let i=0;i<100&&!starts.length;i++) await wait(25);
    if (!starts.length) throw Error('No decoded workshop music');
    visit('stock','get:disk'); tick(); tick();
    visit('stock','put:disk'); tick();
    visit('disk','remove'); tick();
    visit('green','return:disk'); tick();
    scene.gate(false);
    await ctx.suspend();
    const paused=ctx.currentTime;
    visit('stock','get:disk');
    await wait(120);
    const drift=ctx.currentTime-paused;
    scene.gate(true);
    await ctx.resume();
    tick();
    visit('disk','install'); tick();
    visit('dbd','return:disk'); tick();
    visit('stock'); tick();
    const music=await measure(1,0), effects=await measure(0,1), muted=await measure(0,0);
    await ctx.close();
    return {starts,drift,music,effects,muted};
  });
  const {clips}=JSON.parse(await readFile('game/workshop/provenance.json','utf8'));
  assert.deepEqual(result.starts,['workshop_bed','pickup','return','remove','install','recycle'].map(id=>{
    const {frames,loop}=clips.find(c=>c.id===id);
    return {frames,channels:loop?2:1,loop,speed:1};
  }));
  assert.equal(result.drift,0);
  assert.ok(result.music>.0001&&result.effects>.0001&&result.muted<1e-6,JSON.stringify(result));
});

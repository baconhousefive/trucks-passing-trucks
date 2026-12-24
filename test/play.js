// Drives the real page with real taps and keys. node test/play.js  (needs Playwright)
const { chromium } = require('playwright'), assert = require('assert'), path = require('path');
const url = 'file://' + path.join(__dirname, '..', 'index.html');
let step = '';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true }), p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(20000);
  const S = f => p.evaluate(f), until = f => { step = String(f); return p.waitForFunction(f); };
  await p.goto(url); await until(() => window.TPT?.state === 'menu');
  assert(await S(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#menu').scrollWidth <= innerWidth), 'no sideways scroll');
  await p.tap('#nextjob'); assert.match(await p.textContent('#cargo'), /yogurt/); await p.tap('#prev');
  await p.tap('#start'); await until(() => TPT.state === 'drive'); await S(() => { TPT.sim.cars = []; TPT.sim.job = { ...TPT.sim.job, trucks: 0, cars: 999 }; }); await p.waitForTimeout(1800);
  const spot = l => p.evaluate(l => { const r = document.querySelector('#scene').getBoundingClientRect(), [x, y] = TPT.view.project(TPT.sim.laneX(l), 0, -14); return [r.left + x, r.top + y]; }, l);
  for (const l of [0, 2, 1]) { await p.touchscreen.tap(...await spot(l)); assert.equal(await S(() => TPT.sim.p.target), l, 'tap lane ' + l); await p.waitForFunction(l => Math.abs(TPT.sim.p.x - TPT.sim.laneX(l)) < 0.4, l); }
  await p.keyboard.press('ArrowLeft'); assert.equal(await S(() => TPT.sim.p.target), 0);
  await p.keyboard.press('ArrowLeft'); assert.equal(await S(() => TPT.sim.p.target), 0, 'edge clamps');
  await p.keyboard.down('ArrowDown'); assert(await S(() => TPT.sim.braking)); await until(() => TPT.sim.p.v < 22); await p.keyboard.up('ArrowDown'); assert(!await S(() => TPT.sim.braking));
  const bb = await p.locator('#brake').boundingBox(); await p.mouse.move(bb.x + 20, bb.y + 20); await p.mouse.down(); assert(await S(() => TPT.sim.braking), 'pedal'); await p.mouse.up(); assert(!await S(() => TPT.sim.braking));
  await p.tap('#horn'); assert(await S(() => TPT.sim.hornCd > 0), 'horn');
  await p.tap('#pause'); const t = await S(() => TPT.sim.t); await p.waitForTimeout(300); assert.equal(await S(() => TPT.sim.t), t, 'paused'); await p.tap('#resume');
  // Sit in front of a furious car: it must ram, and the hit must cost condition.
  await S(() => { const s = TPT.sim; s.cars = []; const v = s.make('sedan', s.p.target, s.p.s - 14, 38); v.stubborn = true; v.anger = 97; }); await until(() => TPT.sim.stats.rams > 0); assert(await S(() => TPT.sim.hp < 100));
  await S(() => { TPT.sim.hp = 1; TPT.sim.hurt(5, null, 'front'); }); await until(() => TPT.state === 'receipt'); assert.match(await p.textContent('#rtitle'), /Out of service/);
  await p.tap('#next'); await until(() => TPT.state === 'drive'); await S(() => { TPT.sim.cars = []; TPT.sim.p.s = TPT.sim.dist - 5; }); await until(() => TPT.state === 'receipt'); assert.match(await p.textContent('#rtitle'), /Delivered/);
  await p.tap('#next'); assert.match(await p.textContent('#cargo'), /yogurt/); await p.reload(); await until(() => window.TPT?.state === 'menu'); assert.match(await p.textContent('#cargo'), /yogurt/, 'progress remembered');
  console.log('draw calls', await S(() => TPT.view.r.info.render.calls), 'triangles', await S(() => TPT.view.r.info.render.triangles));
  assert.deepEqual(errs, []); console.log('play test passed'); await b.close();
})().catch(e => { console.error('FAILED', e.message, '\n  waiting for', step); process.exit(1); });

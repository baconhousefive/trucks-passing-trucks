// Drives the real page with real taps and keys. node test/play.js  (needs Playwright)
const { chromium } = require('playwright'), assert = require('assert'), path = require('path'), fs = require('fs'), http = require('http');
// Served over http because Chromium can drop localStorage between reloads of a file:// page.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }, server = http.createServer((q, r) => { const f = path.join(__dirname, '..', q.url === '/' ? 'index.html' : path.normalize(q.url)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); r.end(d || ''); }); }).listen(0, '127.0.0.1');
let step = '', page;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true }), p = await c.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(20000); page = p;
  const S = f => p.evaluate(f), until = f => { step = String(f); return p.waitForFunction(f); };
  await p.addInitScript(() => localStorage.getItem('trucks-passing-trucks-v1') || localStorage.setItem('trucks-passing-trucks-v1', '{"gfx":"fast"}')); // tests run on software rendering
  await p.goto(`http://127.0.0.1:${server.address().port}/`); await until(() => window.TPT?.state === 'menu');
  assert(await S(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#menu').scrollWidth <= innerWidth), 'no sideways scroll');
  await p.tap('#nextjob'); assert.match(await p.textContent('#cargo'), /yogurt/); await p.tap('#prev');
  for (const q of ['auto', 'high', 'fast']) { await p.tap('#quality'); assert.match(await p.textContent('#quality'), new RegExp(q)); assert.equal(await S(() => TPT.view.level), q === 'fast' ? 3 : 0); }
  await p.tap('#start'); await until(() => TPT.state === 'drive'); await S(() => { TPT.sim.cars = []; TPT.sim.job = { ...TPT.sim.job, trucks: 0, cars: 999 }; }); await p.waitForTimeout(1800);
  const spot = l => p.evaluate(l => { const r = document.querySelector('#scene').getBoundingClientRect(), [x, y] = TPT.view.project(TPT.sim.laneX(l), 0, -14); return [r.left + x, r.top + y]; }, l);
  for (const l of [0, 2, 1]) { await p.touchscreen.tap(...await spot(l)); assert.equal(await S(() => TPT.sim.p.target), l, 'tap lane ' + l); await p.waitForFunction(l => Math.abs(TPT.sim.p.x - TPT.sim.laneX(l)) < 0.4, l); }
  await p.keyboard.press('ArrowLeft'); assert.equal(await S(() => TPT.sim.p.target), 0);
  await p.keyboard.press('ArrowLeft'); assert.equal(await S(() => TPT.sim.p.target), 0, 'edge clamps');
  // Auto-follow settles in behind a slow truck without touching it; the gas overrides that and bumps it.
  await S(() => { const s = TPT.sim, v = window.V = s.make('semi', s.p.target, s.p.s + 45, 20); v.think = 1e9; });
  await until(() => TPT.sim.following && Math.abs(TPT.sim.p.v - V.v) < 1); assert.equal(await S(() => TPT.sim.stats.bumps), 0, 'follows without contact');
  const gb = await p.locator('#gas').boundingBox(); await p.mouse.move(gb.x + 20, gb.y + 20); await p.mouse.down(); assert(await S(() => TPT.sim.gas), 'pedal'); await until(() => TPT.sim.stats.bumps > 0); await p.mouse.up(); assert(!await S(() => TPT.sim.gas));
  await S(() => { TPT.sim.cars = []; }); await p.keyboard.down('ArrowDown'); assert(await S(() => TPT.sim.brake)); await until(() => TPT.sim.p.v < 18); await p.keyboard.up('ArrowDown'); await until(() => TPT.sim.p.v > 29); // speeds back up by itself
  assert(await S(() => { const d = document.querySelector('#dash'); return d.scrollWidth <= innerWidth && [...d.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth); }), 'dashboard fits');
  await p.keyboard.down('ArrowUp'); assert(await S(() => TPT.sim.gas)); await until(() => TPT.sim.p.v > 31); await p.keyboard.up('ArrowUp'); assert(!await S(() => TPT.sim.gas));
  await p.tap('#horn'); assert(await S(() => TPT.sim.hornCd > 0), 'horn');
  const lane = await S(() => TPT.sim.p.target); await p.tap('#pause'); assert.equal(await S(() => TPT.sim.p.target), lane, 'pausing does not steer'); const t = await S(() => TPT.sim.t); await p.waitForTimeout(300); assert.equal(await S(() => TPT.sim.t), t, 'paused'); await p.tap('#resume');
  // Sit in front of a furious car: it must ram, and the hit must cost condition.
  await S(() => { const s = TPT.sim; s.cars = []; const v = s.make('sedan', s.p.target, s.p.s - 14, 38); v.stubborn = true; v.anger = 97; }); await until(() => TPT.sim.stats.rams > 0); assert(await S(() => TPT.sim.hp < 100));
  await S(() => { TPT.sim.hp = 1; TPT.sim.hurt(5, null, 'front'); }); await until(() => TPT.state === 'receipt'); assert.match(await p.textContent('#rtitle'), /Out of service/);
  await p.tap('#next'); await until(() => TPT.state === 'drive'); await S(() => { TPT.sim.cars = []; TPT.sim.p.s = TPT.sim.dist - 5; }); await until(() => TPT.state === 'receipt'); assert.match(await p.textContent('#rtitle'), /Delivered/);
  await p.tap('#next'); assert.match(await p.textContent('#cargo'), /yogurt/); await p.reload(); await until(() => window.TPT?.state === 'menu'); assert.match(await p.textContent('#cargo'), /yogurt/, 'progress remembered');
  console.log('draw calls', await S(() => TPT.view.r.info.render.calls), 'triangles', await S(() => TPT.view.r.info.render.triangles));
  assert.deepEqual(errs, []); console.log('play test passed'); await b.close(); server.close();
})().catch(async e => { console.error('FAILED', e.message, '\n  waiting for', step, '\n ', await page?.evaluate(() => JSON.stringify({ state: TPT.state, t: TPT.sim.t, stats: TPT.sim.stats, hp: TPT.sim.hp, player: TPT.sim.p, cars: TPT.sim.cars })).catch(() => '')); process.exit(1); });

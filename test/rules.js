// node test/rules.js : small, exact checks of the driving rules.
const assert = require('assert'), { JOBS } = require('../js/jobs.js'), { Sim } = require('../js/sim.js');
const empty = lane => { const s = new Sim({ ...JOBS[0], trucks: 0 }, 3); s.cars = []; s.carT = 1e9; s.p.target = s.p.lane = lane; s.p.x = s.laneX(lane); s.p.v = 30; return s; };
const run = (s, secs, f) => { for (let i = 0; i < secs * 60; i++) { s.step(1 / 60); f?.(); } };
const tail = s => { const v = s.make('sedan', s.p.lane, s.p.s - 14, 38); v.stubborn = true; return v; };

{ const s = empty(1), v = s.make('semi', 1, 60, 20); v.think = 1e9; run(s, 12); const g = s.gap(s.p, v); assert.equal(s.stats.bumps, 0); assert(g > 4 && g < 9, 'follow gap ' + g); console.log('follows at', g.toFixed(1));
  v.v0 = 28; run(s, 0.6); assert(s.gap(s.p, v) > g, 'a slight lag when the leader speeds up'); run(s, 6); assert(s.gap(s.p, v) < 11, 'but it keeps up'); }
{ // Road clears while braking hard: it must pick up at once, not keep slowing down.
  const s = empty(1), v = s.make('semi', 1, 34, 20); v.think = 1e9; run(s, 1); assert(s.p.v < 29); s.cars = []; const v0 = s.p.v; run(s, 0.5); assert(s.p.v > v0, 'still braking on an empty road'); run(s, 1.5); assert(s.p.v > 29, 'back to cruise in 2 s'); }
{ // Pulling out to pass gets going straight away.
  const s = empty(1), v = s.make('semi', 1, 60, 20); v.think = 1e9; run(s, 12); s.steerTo(0); run(s, 1.8); assert(s.p.v > 28.5, 'sluggish pass ' + s.p.v); assert.equal(s.stats.bumps, 0); }
{ // A faster car cutting in ahead is no reason to slam the brakes.
  const s = empty(1), v = s.make('sedan', 1, s.p.s + 13, 38); let low = 30; run(s, 3, () => { low = Math.min(low, s.p.v); }); assert(low > 28, 'slowed to ' + low); }
{ // Brake overrides, then the truck takes over again.
  const s = empty(1); s.brake = true; run(s, 1.5); assert(s.p.v < 12); s.brake = false; run(s, 3); assert(s.p.v > 29); }
{ const s = empty(1), v = s.make('semi', 1, 60, 20); v.think = 1e9; s.gas = true; run(s, 8); assert(s.stats.bumps > 0, 'gas ignores the truck ahead'); }
{ const s = empty(1), v = tail(s); let top = 0; run(s, 20, () => { top = Math.max(top, v.anger); }); assert(s.stats.rams > 0, 'middle lane gets rammed'); }
{ const s = empty(2), v = tail(s); v.think = 1e9; run(s, 20); assert.equal(v.anger, 0); assert.equal(s.stats.rams, 0); }
{ const s = empty(1), v = tail(s); v.anger = 50; v.stubborn = false; let peak = 0; run(s, 3, () => { peak = Math.max(peak, v.anger); }); assert(peak > 50); assert(v.target !== 1, 'switched'); assert(v.anger < 1, "calm after switching"); }
{ // Left alone in heavy traffic, the truck never rear-ends anyone.
  let front = 0; for (const j of JOBS) for (let k = 0; k < 6; k++) { const s = new Sim({ ...j, ramDmg: 0 }, k); while (!s.over) { s.step(1 / 60); front += s.events.filter(e => e.kind === 'front').length; s.events.length = 0; } }
  assert.equal(front, 0, 'auto-follow hit something ' + front + ' times'); }
console.log('rules pass');

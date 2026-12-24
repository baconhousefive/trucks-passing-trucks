// Usage: node test/balance.js [runs] : bots drive every load many times, spread over the CPU cores.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'), os = require('os');
const { JOBS } = require('../js/jobs.js'), { Sim, makeBot } = require('../js/sim.js');
const DT = 1 / 60, N = +process.argv[2] || 40;
const drivers = { courteous: () => makeBot(1), 'road hog': () => makeBot(0), asleep: () => () => {}, 'right lane': () => s => s.steerTo(s.n - 1) };
function trial(job, name, runs) {
  const o = { win: 0, late: 0, wreck: 0, hp: 0, rams: 0, bumps: 0, passed: 0, courtesy: 0, spare: 0 };
  for (let k = 0; k < runs; k++) {
    const s = new Sim(job, 1000 + k), bot = drivers[name]();
    while (!s.over) { bot(s, DT); s.step(DT); s.events.length = 0; if (![s.p.x, s.p.v, s.hp].every(Number.isFinite)) throw Error('NaN'); }
    if (s.over.ok) o.win++; else o[s.over.why]++;
    o.hp += s.hp / runs; o.spare += (s.limit - s.t) / runs; for (const q of ['rams', 'bumps', 'passed', 'courtesy']) o[q] += s.stats[q] / runs;
  }
  return job.id.padEnd(7) + name.padEnd(11) + Object.entries(o).map(([a, b]) => a + ' ' + (+b.toFixed(1))).join('  ');
}
if (!isMainThread) parentPort.on('message', ([i, j, name]) => parentPort.postMessage([i, trial(JOBS[j], name, name === 'asleep' || name === 'right lane' ? 8 : workerData)]));
else {
  const tasks = [], out = []; let done = 0, next = 0;
  JOBS.forEach((_, j) => Object.keys(drivers).forEach(d => tasks.push([tasks.length, j, d])));
  const order = [...tasks].reverse(); // longest first
  for (let w = 0; w < Math.max(1, os.cpus().length - 1); w++) {
    const k = new Worker(__filename, { workerData: N });
    const give = () => next < order.length ? k.postMessage(order[next++]) : k.terminate();
    k.on('error', e => { console.error(e); process.exit(1); });
    k.on('message', ([i, line]) => { out[i] = line; if (++done === tasks.length) console.log(out.join('\n')); give(); });
    give();
  }
}

// Ties it together: screens, input, HUD, and the receipt at the end.
{
  const $ = id => document.getElementById(id), KEY = 'trucks-passing-trucks-v1';
  const store = { load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { } } };
  const saved = Object.assign({ best: {}, muted: false, gfx: 'auto', level: 0 }, store.load());
  const view = new View($('scene'), $('over'), saved.gfx === 'high' ? 0 : saved.gfx === 'fast' ? 3 : saved.level); view.auto = saved.gfx === 'auto';
  view.onlevel = n => { saved.level = n; store.save(saved); };
  let state = 'menu', sim, bot, job = Math.max(0, JOBS.findIndex(j => !saved.best[j.id])), acc = 0, last = 0, radioQ = [], radioT = 0, told = {}, endT = 0;

  const clock = m => { m = Math.round(m) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const span = m => { m = Math.round(Math.abs(m)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  const dueAt = j => j.start + j.par * j.slack * ROAD.MIN_PER_SEC, miles = j => Math.round(j.par * ROAD.TOP * ROAD.MPH * ROAD.MIN_PER_SEC / 60);
  const cash = n => (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US');

  function show(next) {
    state = next; document.body.dataset.state = next;
    for (const [id, on] of [['menu', 'menu'], ['paused', 'paused'], ['receipt', 'receipt']]) $(id).hidden = next !== on;
    $('hud').hidden = $('dash').hidden = !['drive', 'paused', 'ending'].includes(next);
    view.resize(); frameTitle();
  }
  // Tell the camera how far the free space is from the middle of the screen.
  function frameTitle() {
    if (state === 'menu') { const wide = innerWidth > 900, a = $('sign').getBoundingClientRect(), b = $('bill').getBoundingClientRect();
      view.reserve = wide ? [Math.min(innerWidth * 0.2, (a.right) / 2), 30] : [0, (a.bottom + b.top) / 2 - innerHeight / 2]; }
    else if (state === 'receipt') view.reserve = innerWidth > 900 ? [innerWidth * 0.18, 20] : [0, -innerHeight * 0.33];
  }

  function world(attract) {
    view.unload(); sim = new Sim(JOBS[job]); bot = attract ? makeBot(1) : null;
    if (attract) { sim.cars = sim.cars.filter(v => v.lane !== sim.p.lane + 1 || v.s > 70); sim.dist = 1e9; sim.limit = 1e9; }
    view.load(sim); acc = 0;
  }
  function menu(i = job) {
    job = (i + JOBS.length) % JOBS.length; const j = JOBS[job], b = saved.best[j.id];
    world(true); view.mode = 'title'; view.snap = true;
    $('loadno').textContent = `Load ${job + 1} of ${JOBS.length}`; $('cargo').textContent = j.cargo; $('note').textContent = j.note;
    $('to').textContent = j.to; $('miles').textContent = miles(j) + ' mi'; $('lanes').textContent = j.lanes; $('due').textContent = clock(dueAt(j));
    $('best').textContent = b ? `Delivered. Best pay ${cash(b.pay)}, ${b.stamps} of 3 stamps.` : 'Not delivered yet.';
    $('pips').innerHTML = JOBS.map((q, k) => `<button type="button" data-k="${k}" aria-label="Load ${k + 1}: ${q.cargo}" ${k === job ? 'aria-current="true"' : ''} class="${saved.best[q.id] ? 'done' : ''}"><i></i></button>`).join('');
    show('menu');
  }
  function drive() {
    SFX.start(); world(false); view.mode = 'drive'; radioQ = []; radioT = 0; told = {}; show('drive'); view.snap = false; endT = 0;
    const j = JOBS[job]; $('hudto').textContent = j.to; $('huddue').textContent = clock(dueAt(j)); $('radio').hidden = true;
    if (job === 0) { radio('Tap a lane to move over. The truck minds its own speed.', 5); radio('Gas and Brake are there for when you disagree with it.', 5); }
    else radio(pick([`${j.cargo}. ${j.to}. No detours.`, `You have ${j.lanes} lanes today. Try to use only one at a time.`]), 4);
  }
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function radio(text, secs = 4, urgent) { if (urgent) { radioQ = []; radioT = 0; } if (radioQ.length < 2) radioQ.push([text, secs]); }
  function once(key, text, secs, urgent) { if (!told[key]) { told[key] = 1; radio(text, secs, urgent); return true; } }

  function chatter() {
    for (const e of sim.events) {
      if (bot) continue;
      view.event(e);
      if (e.type === 'horn') SFX.airhorn();
      if (e.type === 'thanks') { SFX.blip(true); once('thx', 'Somebody just said thank you. On a highway.', 4); }
      if (e.type === 'passed') { SFX.blip(false); if (sim.stats.passed === 10) radio('Ten trucks passed. They are talking about you on channel 19.', 4); if (sim.stats.passed === 25) radio('Twenty-five trucks. You may be the fast one.', 4); }
      if (e.type === 'rage') once('rage', 'That one behind you is going to ram. Change lanes.', 4, true);
      if (e.type === 'hit') { SFX.crash(e.kind !== 'side'); $('stage').animate?.([{ boxShadow: 'inset 0 0 90px #e02b14' }, { boxShadow: 'inset 0 0 0 #e02b1400' }], 450);
        if (e.kind === 'ram') once('ram', 'We felt that at the office.', 3); if (e.kind === 'front') once('front', 'The vehicle ahead was, in fact, still there. Ease off the gas next time.', 4); if (e.kind === 'side') once('side', 'Check your mirrors. You have six.', 3); }
      if (e.type === 'over') finish();
    }
    sim.events.length = 0;
    if (bot) return;
    if (sim.cars.some(c => c.blocked && c.anger > 30)) once('mad', job === 0 ? 'There is a car stuck behind you, and it has feelings. Finish your pass, then move right. Nobody minds a truck in the right lane.' : 'Queue forming behind you.', 5);
    if (sim.t > 26) once('hornhint', job === 0 ? 'Stuck behind a slow one? Horn. The cars behind will hate it.' : 'Customer called. They asked how trucks work.', 4);
    if (sim.hp < 45) once('hp', 'The truck is making the noise again.', 3);
    if (sim.p.s > sim.dist * 0.85) once('near', 'Almost there. Please arrive with most of it.', 3);
    if (sim.minutesEarly() < 0 && sim.t > 15) once('late', 'You are running late. The customer is standing outside, looking left.', 4);
  }

  function finish() {
    const j = JOBS[job], s = sim.stats, { ok, why } = sim.over, hp = Math.round(sim.hp), early = (sim.limit - sim.t) * ROAD.MIN_PER_SEC;
    const base = 400 + job * 150, rows = [];
    if (ok) rows.push(['Delivery', base], [`${Math.round(early)} minutes early`, Math.round(early) * 10]); else rows.push([why === 'late' ? 'Delivery, refused' : 'Delivery, partial', 0]);
    rows.push([`Trucks passed: ${s.passed}`, s.passed * 15], [`Drivers let by: ${s.courtesy}`, s.courtesy * 40]);
    if (hp < 100) rows.push([`Repairs, ${100 - hp}% damage`, -(100 - hp) * 6]);
    const pay = rows.reduce((a, r) => a + r[1], 0), stamps = [['On time', ok], ['Mostly intact', ok && hp >= 70], ['Nobody rammed you', ok && s.rams === 0]], got = stamps.filter(q => q[1]).length;
    if (ok) { const b = saved.best[j.id] || { pay: -1e9, stamps: 0 }; saved.best[j.id] = { pay: Math.max(pay, b.pay), stamps: Math.max(got, b.stamps) }; store.save(saved); }
    $('rtitle').textContent = ok ? 'Delivered' : why === 'late' ? 'Too late' : 'Out of service';
    $('rnote').textContent = ok ? j.win : why === 'late' ? j.late : 'The truck has retired early. The cargo is mostly on the shoulder now.';
    $('rrows').replaceChildren(...rows.map(([a, b]) => { const r = document.createElement('div'), x = document.createElement('span'), y = document.createElement('b'); x.textContent = a; y.textContent = cash(b); r.append(x, y); return r; }));
    $('rtotal').textContent = cash(pay);
    $('stamps').innerHTML = stamps.map(([t, y]) => `<span class="${y ? 'yes' : ''}">${t}${y ? '' : '<small> (no)</small>'}</span>`).join('');
    $('next').textContent = ok ? (job < JOBS.length - 1 ? 'Next load' : 'Back to the yard') : 'Try again'; $('again').textContent = ok ? 'Drive it again' : 'Pick another load';
    SFX.finish(ok); sim.gas = sim.brake = false; state = 'ending'; endT = ok ? 1.1 : 1.5; $('radio').hidden = true; release();
  }

  // ---- input ----
  const stage = $('stage'); let finger = null;
  const go = l => { if (l == null || state !== 'drive' || l === sim.p.target) return; const d = Math.sign(l - sim.p.target); const blocked = !sim.laneClear(sim.p.lane + d, sim.p.s, 0, 0, sim.p); sim.steerTo(l); view.showTarget(blocked); };
  stage.addEventListener('pointerdown', e => { if (state !== 'drive' || e.button || e.target.closest('button')) return; finger = e.pointerId; go(view.laneAt(e.clientX, e.clientY)); });
  stage.addEventListener('pointermove', e => { if (e.pointerId === finger) go(view.laneAt(e.clientX, e.clientY)); });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (e.pointerId === finger) finger = null; });
  const pedal = (id, on) => { if (state !== 'drive') on = false; if (sim) sim[id] = on; $(id).classList.toggle('down', on); };
  const release = () => { pedal('gas', false); pedal('brake', false); finger = null; };
  for (const id of ['gas', 'brake']) {
    $(id).addEventListener('pointerdown', e => { e.preventDefault(); $(id).setPointerCapture?.(e.pointerId); pedal(id, true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) $(id).addEventListener(t, () => pedal(id, false));
  }
  const PEDAL_KEYS = { arrowup: 'gas', w: 'gas', arrowdown: 'brake', s: 'brake', ' ': 'brake' };
  const horn = () => { if (state === 'drive') sim.horn(); };
  $('horn').addEventListener('pointerdown', e => { e.preventDefault(); horn(); });
  for (const id of ['scene', 'gas', 'brake', 'horn', 'stage']) $(id).addEventListener('contextmenu', e => e.preventDefault());

  const pause = () => { if (state === 'drive') { release(); show('paused'); $('resume').focus(); } }, resume = () => { SFX.start(); show('drive'); };
  const mute = () => { saved.muted = !saved.muted; SFX.mute(saved.muted); store.save(saved); paintMute(); };
  const paintMute = () => { for (const b of document.querySelectorAll('.mute')) { b.setAttribute('aria-pressed', saved.muted); b.textContent = saved.muted ? 'Sound off' : 'Sound on'; } };
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase(), onButton = document.activeElement?.tagName === 'BUTTON';
    if (state === 'drive') {
      const d = { arrowleft: -1, a: -1, arrowright: 1, d: 1 }[k];
      if (d) { e.preventDefault(); if (!e.repeat) go(Math.max(0, Math.min(sim.n - 1, sim.p.target + d))); }
      else if (PEDAL_KEYS[k]) { e.preventDefault(); pedal(PEDAL_KEYS[k], true); }
      else if (k === 'h' && !e.repeat) { e.preventDefault(); horn(); }
      else if (k === 'p' || k === 'escape') pause();
    } else if (state === 'paused' && (k === 'p' || k === 'escape')) resume();
    else if (state === 'menu') { if (k === 'arrowleft') menu(job - 1); else if (k === 'arrowright') menu(job + 1); else if (k === 'enter' && !onButton) drive(); }
    else if (state === 'receipt' && k === 'enter' && !onButton) $('next').click();
    if (k === 'm') mute();
  });
  addEventListener('keyup', e => { const id = PEDAL_KEYS[e.key.toLowerCase()]; if (id) pedal(id, false); });
  addEventListener('blur', pause); document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); SFX.engine(0, false); } });
  $('start').onclick = drive; $('prev').onclick = () => menu(job - 1); $('nextjob').onclick = () => menu(job + 1); $('pips').onclick = e => { const b = e.target.closest('button'); if (b) menu(+b.dataset.k); };
  $('pause').onclick = pause; $('resume').onclick = resume; $('restart').onclick = drive; $('quit').onclick = () => menu();
  $('next').onclick = () => { if (!sim.over.ok) drive(); else if (job < JOBS.length - 1) menu(job + 1); else menu(0); };
  $('again').onclick = () => { if (sim.over.ok) drive(); else menu(); };
  for (const b of document.querySelectorAll('.mute')) b.onclick = mute;
  const paintQuality = () => { $('quality').textContent = 'Graphics: ' + saved.gfx; };
  $('quality').onclick = () => { saved.gfx = { auto: 'high', high: 'fast', fast: 'auto' }[saved.gfx]; view.auto = saved.gfx === 'auto'; saved.level = 0; view.setLevel(saved.gfx === 'fast' ? 3 : 0); store.save(saved); paintQuality(); };
  paintQuality();
  view.onhonk = a => { if (state === 'drive') SFX.honk(a); };

  // ---- loop ----
  function hud(dt) {
    const p = sim.p, m = sim.minutesEarly(), early = m >= -0.5, f = Math.min(1, p.s / sim.dist);
    $('eta').textContent = Math.abs(m) < 0.5 ? 'On the dot' : span(m) + (early ? ' early' : ' late'); $('hud').classList.toggle('late', !early);
    $('left').textContent = Math.ceil(sim.miles()) + ' mi to go'; $('bar').style.width = f * 100 + '%'; $('rigdot').style.left = f * 100 + '%';
    $('speed').textContent = Math.round(p.v * ROAD.MPH); $('mode').textContent = sim.brake ? 'mph, braking' : sim.gas ? 'mph, on the gas' : sim.following ? 'mph, following' : 'mph, cruising'; $('hp').textContent = Math.ceil(sim.hp) + '%'; $('hpbar').style.width = sim.hp + '%'; $('dash').classList.toggle('hurt', sim.hp < 40);
    $('passed').textContent = sim.stats.passed; $('horn').classList.toggle('wait', sim.hornCd > 0);
    radioT -= dt;
    if (radioT <= 0) { const n = radioQ.shift(); if (n) { $('radiotext').textContent = n[0]; radioT = n[1]; $('radio').hidden = false; } else $('radio').hidden = true; }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const ms = now - last, dt = Math.min(0.05, ms / 1000 || 0); last = now; if (!sim) return; if (state === 'drive' || state === 'menu') view.watch(ms);
    const active = state === 'drive' || state === 'menu', step = 1 / 60;
    if (active) { acc += dt; while (acc >= step) { acc -= step; if (bot) bot(sim, step); sim.step(step); if (sim.over) break; } chatter(); if (bot) sim.hp = 100; }
    if (state === 'drive') hud(dt);
    if (state === 'ending') {
      const ok = sim.over.ok; if (ok) sim.p.s += sim.p.v * dt; for (const c of sim.cars) c.s += c.v * dt; // let the scene play out for a beat
      if ((endT -= dt) <= 0) { view.mode = 'title'; view.says = []; sim.cars = sim.cars.filter(c => Math.abs(c.x - sim.p.x) > 6 || Math.abs(c.s - sim.p.s) > 30); show('receipt'); $('next').focus({ preventScroll: true }); }
    }
    SFX.engine(sim.p.v / ROAD.TOP, state === 'drive');
    view.frame(state === 'paused' ? 0 : dt, active || state === 'ending');
  }
  addEventListener('resize', () => { view.resize(); frameTitle(); });
  SFX.mute(saved.muted); paintMute();
  const boot = () => { menu(); $('loading').remove(); requestAnimationFrame(loop); };
  // Truck lettering is drawn to textures, so wait briefly for the font.
  Promise.race([document.fonts?.load('900 40px Overpass').catch(() => { }), new Promise(r => setTimeout(r, 1500))]).then(boot);
  window.TPT = { get sim() { return sim; }, get state() { return state; }, view, menu, drive, finish, hud, chatter };
}

// The rules of the road. No graphics in here, so it also runs in Node (see test/balance.js).
// s = distance along the road, x = position across it, lane 0 = far left. Units are roughly metres.
(function (root) {
  const TOP = 30, GAS = 32.4, FOLLOW = 6, MPH = 65 / 30, LANE = 4, MIN_PER_SEC = 2;
  const TYPES = {
    player: { len: 15, wid: 2.7 },
    semi: { len: 15, wid: 2.7, slow: 1 }, box: { len: 8, wid: 2.5, slow: 1 }, camper: { len: 7.5, wid: 2.5, slow: 1 },
    sedan: { len: 4.7, wid: 2 }, hatch: { len: 4, wid: 1.9 }, pickup: { len: 5.3, wid: 2.1 },
    sports: { len: 4.5, wid: 2 }, van: { len: 5.2, wid: 2.1 }
  };
  const CARS = ['sedan', 'sedan', 'hatch', 'pickup', 'sports', 'van'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function rng(a) { // mulberry32: same seed, same traffic
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  class Sim {
    constructor(job, seed) {
      this.job = job; this.n = job.lanes; this.rand = rng(seed == null ? Math.random() * 1e9 : seed);
      this.t = 0; this.dist = job.par * TOP; this.limit = job.par * job.slack;
      this.events = []; this.id = 1; this.carT = 2.5; this.over = null;
      this.stats = { passed: 0, courtesy: 0, rams: 0, bumps: 0 };
      this.hp = 100; this.gas = false; this.brake = false; this.accel = 0; this.braking = false; this.following = false; this.hornCd = 0; this.avg = TOP; this.movedAt = -9;
      const lane = Math.floor(this.n / 2);
      this.p = { ...TYPES.player, type: 'player', id: 0, s: 0, v: TOP * 0.8, x: this.laneX(lane), vx: 0, lane, target: lane };
      this.cars = [];
      for (let i = 0; i < job.trucks; i++) this.spawnSlow(42 + i * 118 / job.trucks);
    }
    laneX(i) { return (i - (this.n - 1) / 2) * LANE; }
    laneOf(x) { return clamp(Math.round(x / LANE + (this.n - 1) / 2), 0, this.n - 1); }
    r(a, b) { return a + (b - a) * this.rand(); }
    emit(type, v, data) { this.events.push({ type, v, ...data }); }

    // ---- player input ----
    steerTo(lane) {
      lane = clamp(lane, 0, this.n - 1);
      if (lane !== this.p.target) { this.p.target = lane; this.movedAt = this.t; }
    }
    // Nobody minds a truck in the right lane.
    keepingRight() { return this.p.lane === this.n - 1; }
    nudge(d) { this.steerTo(this.p.target + d); }
    horn() {
      if (this.hornCd > 0) return false;
      this.hornCd = 4; this.emit('horn');
      const a = this.leader(this.p);
      if (a && this.gap(this.p, a) < 34) {
        a.v0 = Math.min(a.v0 + 2.5, TOP - 2);
        if (this.rand() < 0.75) a.shoo = 1.2;
        this.emit('shoo', a);
      }
      if (!this.keepingRight()) for (const c of this.cars) if (!c.slow && c.s < this.p.s && this.p.s - c.s < 32) c.anger += 7;
      return true;
    }

    // ---- traffic ----
    make(type, lane, s, v0) {
      const v = { ...TYPES[type], type, id: this.id++, s, lane, target: lane, x: this.laneX(lane), vx: 0, v: v0, v0,
        anger: 0, peak: 0, temper: this.r(0.75, 1.3), stubborn: this.rand() < 0.6, think: this.r(0.5, 2),
        blink: 0, blinkT: 0, rams: 0, recoil: 0, hitCd: 0, tint: this.rand() };
      this.cars.push(v); return v;
    }
    laneClear(lane, s, back, front, self) {
      const x = this.laneX(lane);
      for (const o of [this.p, ...this.cars]) {
        if (o === self) continue;
        if (Math.abs(o.x - x) > LANE * 0.75 && o.target !== lane) continue;
        const half = (o.len + (self ? self.len : 0)) / 2;
        if (o.s - s < half + front && s - o.s < half + back) return false;
      }
      return true;
    }
    // True if putting a slow vehicle here would block every lane at once.
    wall(lane, s, self) {
      const used = new Set([lane]);
      for (const o of this.cars) if (o.slow && o !== self && Math.abs(o.s - s) < 27) { used.add(o.target); used.add(o.lane); }
      return used.size >= this.n;
    }
    spawnSlow(ahead) {
      const lane = Math.min(this.n - 1, Math.floor(Math.pow(this.rand(), 0.75) * this.n)); // mostly keep right
      const s = this.p.s + ahead, q = this.rand();
      if (!this.laneClear(lane, s, 16, 16) || this.wall(lane, s)) return;
      const type = q < 0.68 ? 'semi' : q < 0.86 ? 'box' : 'camper';
      this.make(type, lane, s, 23.5 - 4 * (lane / (this.n - 1)) + this.r(-1.4, 1.4));
    }
    spawnCar() {
      const lane = Math.min(this.n - 1, Math.floor(Math.pow(this.rand(), 1.35) * this.n)); // mostly keep left
      const s = this.p.s - 68;
      if (!this.laneClear(lane, s, 30, 14)) return false;
      this.make(CARS[Math.floor(this.rand() * CARS.length)], lane, s, this.r(35, 43)); return true;
    }
    gap(a, b) { return b.s - a.s - (a.len + b.len) / 2; }
    leader(v) {
      let best = null, bs = Infinity;
      const mine = this.laneX(v.target);
      for (const o of v === this.p ? this.cars : [this.p, ...this.cars]) {
        if (o === v || o.s <= v.s || o.s >= bs) continue;
        const w = (v.wid + o.wid) / 2 + 0.25, tx = o === this.p ? o.x + clamp(this.laneX(o.target) - o.x, -2, 2) : this.laneX(o.target);
        if (Math.abs(o.x - v.x) < w || Math.abs(o.x - mine) < w || Math.abs(tx - v.x) < w) { best = o; bs = o.s; }
      }
      return best;
    }
    follow(v, lead, v0, dt) { // Intelligent Driver Model
      const slow = v.slow, A = slow ? 3 : 9, B = 14, s0 = slow ? 6 : 2.6, T = slow ? 0.35 : 0.13;
      let a = A * (1 - Math.pow(v.v / v0, 4));
      if (lead) {
        const g = Math.max(0.4, this.gap(v, lead));
        const want = s0 + Math.max(0, v.v * T + v.v * (v.v - lead.v) / (2 * Math.sqrt(A * B)));
        a -= A * (want / g) ** 2;
      }
      v.v = Math.max(4, v.v + clamp(a, -34, A) * dt);
    }
    tryLane(v, d, back, front) {
      const l = v.lane + d;
      if (l < 0 || l >= this.n || !this.laneClear(l, v.s, back, front, v)) return false;
      if (v.slow && this.wall(l, v.s, v)) return false;
      return true;
    }
    thinkSlow(v, lead, dt) {
      if (v.blink && v.blinkT > 0) { // signalling, then going
        if ((v.blinkT -= dt) <= 0) {
          if (this.tryLane(v, v.blink, 7, 5)) v.target = v.lane + v.blink; else v.blink = 0;
        }
        return;
      }
      if (v.target !== v.lane) return;
      v.blink = 0;
      if (v.shoo) {
        const d = this.tryLane(v, 1, 5, 5) ? 1 : this.tryLane(v, -1, 5, 5) ? -1 : 0;
        if (d) { v.blink = d; v.blinkT = 0.5; v.shoo = 0; }
        else v.shoo = Math.max(0, v.shoo - dt);
        return;
      }
      if ((v.think -= dt) > 0) return;
      v.think = this.r(1, 3);
      if (lead && lead !== this.p && this.gap(v, lead) < 22 && v.v0 > lead.v + 0.4) {
        const d = this.tryLane(v, -1, 9, 5) ? -1 : this.tryLane(v, 1, 9, 5) ? 1 : 0;
        if (d) { v.blink = d; v.blinkT = 1.3; this.emit('signal', v); }
      }
    }
    thinkCar(v, lead, dt) {
      const p = this.p, g = lead ? this.gap(v, lead) : 99;
      const stuck = lead && g < 15 && v.v < v.v0 - 2.5;
      const was = v.blocked;
      v.blocked = 0;
      if (stuck && lead === p) v.blocked = 1;
      else if (stuck && lead.blocked && !lead.slow) v.blocked = 0.45 * lead.blocked;
      const calm = this.keepingRight();
      if (v.blocked && !calm) {
        v.anger += 10.5 * v.blocked * v.temper * this.job.anger * dt;
        v.waited = true;
      } else {
        if (was && this.t - this.movedAt < 2.5) v.yielded = true;
        v.anger -= (stuck && !calm ? 3 : 13) * dt;
      }
      v.anger = clamp(v.anger, 0, 100); v.peak = Math.max(v.peak, v.anger);

      if (v.anger >= 100 && !v.rage && !v.spent) { v.rage = true; this.emit('rage', v); }
      if (v.rage && calm) v.rage = false;
      if (v.rage && v.recoil <= 0 && lead !== p && v.anger < 75) v.rage = false;
      if (v.target !== v.lane) return;
      v.blink = 0;
      if ((v.think -= dt) > 0 || v.rage || v.spent) return;
      v.think = this.r(0.7, 1.8);
      if (stuck && !(v.stubborn && !calm && (lead === p || v.blocked))) {
        const d = this.rand() < 0.65 ? -1 : 1;
        for (const k of [d, -d]) if (this.tryLane(v, k, 7, 6)) { v.target = v.lane + k; v.blink = k; v.anger = 0; break; } // a new lane is a fresh start
      }
    }
    hurt(amount, v, kind, data) {
      amount *= this.job.fragile;
      this.hp = Math.max(0, this.hp - amount); this.emit('hit', v, { kind, amount, ...data });
    }

    step(dt) {
      if (this.over) return;
      const p = this.p; this.t += dt; this.hornCd = Math.max(0, this.hornCd - dt);

      // Player rig: drives itself, heavy to steer.
      this.drivePlayer(dt);
      const want = clamp((this.laneX(p.target) - p.x) * 4.2, -9.5, 9.5);
      p.vx += clamp(want - p.vx, -46 * dt, 46 * dt); p.x += p.vx * dt; p.s += p.v * dt;
      p.lane = this.laneOf(p.x); this.avg += (p.v - this.avg) * dt / 4;

      this.cars.sort((a, b) => b.s - a.s); // front to back, so queues resolve in order
      for (const v of this.cars) {
        v.recoil = Math.max(0, v.recoil - dt); v.hitCd = Math.max(0, v.hitCd - dt);
        const lead = this.leader(v);
        if (v.slow) this.thinkSlow(v, lead, dt); else this.thinkCar(v, lead, dt);
        const ramming = v.rage && v.recoil <= 0 && lead === p;
        v.ramming = ramming;
        if (ramming) v.v += clamp(p.v + 13 - v.v, -30, 26) * dt * 1.6;
        else this.follow(v, lead, v.spent ? 15 : v.recoil > 0 ? Math.max(8, p.v - 3) : v.v0, dt);
        const lat = v.slow ? 3 : 5.5, dx = this.laneX(v.target) - v.x;
        v.vx = clamp(dx * 3.5, -lat, lat); v.x += v.vx * dt;
        if (Math.abs(dx) < 0.15) v.lane = v.target;
        v.s += v.v * dt;
      }
      this.collide();

      for (const v of this.cars) {
        if (v.slow && !v.passed && p.s > v.s + (p.len + v.len) / 2) {
          v.passed = true;
          if (v.type !== 'camper') { this.stats.passed++; this.emit('passed', v); }
        }
        if (!v.slow && !v.thanked && v.s > p.s + 8) {
          v.thanked = true;
          if (v.waited && v.yielded && !v.rams) { this.stats.courtesy++; this.emit('thanks', v); }
        }
      }
      this.cars = this.cars.filter(v => v.s > p.s - 95 && v.s < p.s + 185);

      const slow = this.cars.filter(v => v.slow && v.s > p.s - 20).length;
      if (slow < this.job.trucks && p.s < this.dist - 60) this.spawnSlow(this.r(120, 165));
      if ((this.carT -= dt) <= 0) this.carT = this.spawnCar() ? this.job.cars * this.r(0.6, 1.4) : 0.5;

      if (this.hp <= 0) this.end(false, 'wreck');
      else if (p.s >= this.dist) this.end(this.t <= this.limit, this.t <= this.limit ? 'ontime' : 'late');
      else if (this.t > this.limit + 12) this.end(false, 'late');
    }
    end(ok, why) { this.over = { ok, why }; this.emit('over'); }

    // The truck drives itself: cruise at the limit, match speed behind traffic, go the moment it can.
    // The pedals override that for as long as they are held. Brake beats gas.
    drivePlayer(dt) {
      const p = this.p, mine = this.laneX(p.target), leaving = Math.abs(mine - p.x) > 0.6;
      let speed = this.gas ? GAS : TOP;
      this.following = false;
      if (this.brake) speed = 9;
      else if (!this.gas) for (const o of this.cars) {
        if (o.s <= p.s) continue;
        const w = (p.wid + o.wid) / 2 + 0.25, g = this.gap(p, o);
        const ahead = Math.abs(o.x - mine) < w || Math.abs(this.laneX(o.target) - mine) < w;
        // Already pulling out from behind it: stop waiting for it, unless it is about to be touched.
        const old = !ahead && Math.abs(o.x - p.x) < w && (!leaving || g < 1 + Math.max(0, p.v - o.v) * 0.5);
        if (!ahead && !old) continue;
        const match = o.v + (g - FOLLOW) * 0.7; // close up when far, ease off when near
        if (match < speed) { speed = match; this.following = true; }
      }
      const want = clamp((speed - p.v) * 4, this.brake ? -17 : -28, this.gas ? 13 : 9);
      // Going from brake to throttle takes a beat, never longer.
      this.accel = want <= this.accel ? want : Math.min(want, Math.max(this.accel, -2) + 28 * dt);
      p.v = Math.max(6, p.v + this.accel * dt);
      this.braking = this.accel < -1.5;
    }

    collide() {
      const p = this.p;
      for (const v of this.cars) {
        const ds = v.s - p.s, dx = v.x - p.x, ps = (p.len + v.len) / 2 - Math.abs(ds), px = (p.wid + v.wid) / 2 - Math.abs(dx);
        if (ps <= 0 || px <= 0) continue;
        const side = Math.sign(dx) || 1;
        if (px < 1.3 && ps > 1) { // sideswipe
          const mine = Math.sign(p.vx) === side && Math.abs(p.vx) > 0.8;
          p.x -= side * px * 0.6; v.x += side * px * 0.4;
          if (mine) { p.target = clamp(this.laneOf(p.x - side * 0.4), 0, this.n - 1); p.vx = -side * 4; }
          else if (v.target !== v.lane) { v.target = v.lane; v.blink = 0; }
          if (v.hitCd <= 0 && (mine || Math.sign(v.vx) === -side)) {
            v.hitCd = 0.8; this.stats.bumps++; if (!v.slow) v.anger = Math.min(99, v.anger + 35);
            this.hurt(mine ? (v.slow ? 8 : 6) : 3, v, 'side', { side });
          }
        } else if (ds > 0) { // you hit what's ahead
          const closing = Math.max(0, p.v - v.v);
          v.s += ps; v.v = Math.max(v.v, p.v) + 1.5; p.v = Math.max(10, p.v - 6 - closing * 0.6);
          if (v.hitCd <= 0) { v.hitCd = 0.8; this.stats.bumps++; this.hurt(4 + closing * 0.9, v, 'front'); }
        } else { // hit from behind
          v.s -= ps;
          if (v.ramming && v.hitCd <= 0) {
            v.hitCd = 0.8; v.recoil = 1.5; v.rams++; v.anger = 60; this.stats.rams++; p.v -= 6;
            if (v.rams >= 3) { v.spent = true; v.rage = false; v.anger = 0; this.emit('spent', v); }
            this.hurt(this.job.ramDmg, v, 'ram');
          }
          v.v = Math.min(v.v, p.v - 6);
        }
      }
    }
    // Arrival estimate, in game minutes relative to the deadline. Positive = early.
    minutesEarly() { return (this.limit - this.t - (this.dist - this.p.s) / Math.max(12, this.avg)) * MIN_PER_SEC; }
    miles() { return Math.max(0, (this.dist - this.p.s) * MPH * MIN_PER_SEC / 60); }
  }

  // A reasonable driver, used for the title screen and for balance tests.
  // manners: 0 never yields, 1 normal.
  function makeBot(manners) {
    let wait = 0;
    return (sim, dt) => {
      if ((wait -= dt) > 0) return;
      wait = 0.22;
      const p = sim.p;
      if (Math.abs(p.x - sim.laneX(p.target)) > 0.6) return;
      const score = l => {
        const x = sim.laneX(l); let ahead = 90, av = TOP, mad = 0;
        for (const o of sim.cars) {
          if (Math.abs(o.x - x) > 3 && o.target !== l) continue;
          const g = o.s - p.s - (o.len + p.len) / 2;
          if (o.s > p.s) { if (g < ahead) { ahead = g; av = o.v; } }
          else if (!o.slow && -g - o.len - p.len < 14) mad += o.anger + 12;
          if (l !== p.target && Math.abs(o.s - p.s) < (o.len + p.len) / 2 + (o.v > p.v && o.s < p.s ? 6 : 2.5)) return -1e4;
        }
        const close = Math.max(0.1, p.v - av);
        return Math.min(ahead, 70) * (av < TOP - 1 ? 1 : 1.4) - (ahead / close < 2 ? 90 : 0) - mad * manners * 1.3 + l * 1.5 * manners;
      };
      const here = score(p.target); let best = p.target, bs = here + 14;
      for (const l of [p.target - 1, p.target + 1]) if (l >= 0 && l < sim.n) { const q = score(l); if (q > bs) { bs = q; best = l; } }
      if (best !== p.target) sim.steerTo(best);
      const a = sim.leader(p), g = a ? sim.gap(p, a) : 99;
      sim.gas = !a || g > 34;
      if (a && g < 22 && best === p.target) sim.horn();
    };
  }
  Object.assign(root, { Sim, makeBot, ROAD: { TOP, MPH, LANE, MIN_PER_SEC, TYPES } });
})(typeof window !== 'undefined' ? window : module.exports);

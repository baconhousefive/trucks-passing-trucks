// Draws the simulation: road, scenery, vehicles, particles, and the 2D layer of angry faces on top.
(function () {
  const T = THREE, { TOP, LANE } = ROAD, M = MODELS;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ENV = {
    desert: { sky: 0xf3b98a, top: 0x5f9fc0, ground: 0xdb9f66, speck: '#c78550', road: 0x5a525c, sun: 0xffe6bd, sunI: 2.5, amb: 0xffd9b8, ambI: 1.5, props: ['cactus', 'cactus', 'rock', 'rock'], hill: 0xb5623f, dir: [-30, 46, 12] },
    farm: { sky: 0xcfe6ea, top: 0x4b9fd0, ground: 0x9fb653, speck: '#86a03f', road: 0x55565e, sun: 0xfff4d8, sunI: 2.6, amb: 0xe2f0ff, ambI: 1.5, props: ['oak', 'hay', 'cow', 'cow', 'barn', 'oak'], hill: 0x6f9a55, dir: [-22, 55, 18] },
    pines: { sky: 0xf7cf94, top: 0x5e93a8, ground: 0x7c8d4c, speck: '#69793f', road: 0x534f58, sun: 0xffd18f, sunI: 2.7, amb: 0xd8d4e8, ambI: 1.3, props: ['pine', 'pine', 'pine', 'greyrock'], hill: 0x4d6b5a, dir: [-40, 36, 6] },
    city: { sky: 0xf59a72, top: 0x5b5a94, ground: 0x8d8288, speck: '#7d727a', road: 0x4a4653, sun: 0xffb27a, sunI: 2.3, amb: 0xc9b8e4, ambI: 1.5, props: ['tower', 'tower2', 'tower3', 'lamp', 'lamp'], hill: 0x6a5580, dir: [-42, 32, -8] },
    night: { sky: 0x2b3a63, top: 0x0c1330, ground: 0x2f4a48, speck: '#28403f', road: 0x30323f, sun: 0x9db9ff, sunI: 1.1, amb: 0x7f92cc, ambI: 1.25, props: ['oak', 'oak', 'hay', 'lamp', 'lamp', 'barn'], hill: 0x1c2a4a, dir: [25, 50, -10], night: 1 },
    snow: { sky: 0xe3eef5, top: 0x7fb0d0, ground: 0xeaf1f5, speck: '#d5e2ea', road: 0x656a75, sun: 0xfff1dc, sunI: 2.1, amb: 0xd5e6fa, ambI: 1.5, props: ['snowpine', 'snowpine', 'snowpine', 'snowman', 'greyrock'], hill: 0xc3d6e3, dir: [-35, 45, 10], snow: 1 }
  };
  const RANT = {
    mild: ['Any day now.', 'After you, I guess.', 'I have a dentist appointment.', 'Is this a parade?', 'Sir.', 'Hello?', 'This is the passing lane.', 'I can read your bumper.'],
    hot: ['MOVE OVER.', 'I pay taxes for this lane.', 'Unbelievable.', 'My ice cream is melting.', 'TWO miles per hour faster?!', 'I am writing a letter.', "I'm telling my wife."],
    rage: ['THAT IS IT.', "It's a rental!", 'I REGRET NOTHING.', 'Insurance, take the wheel.'],
    thanks: ['Thank you!', 'Much obliged.', 'A professional.', 'Finally. I mean, thanks.', 'Bless you, truck.'],
    spent: ['Worth it.', 'I will need a tow.', 'Okay. I feel better.'], shoo: ['Alright, alright.', 'I heard you.', 'Doing my best here.']
  };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

  class View {
    constructor(canvas, over) {
      this.canvas = canvas; this.over = over; this.g = over.getContext('2d');
      this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap;
      this.cam = new T.PerspectiveCamera(42, 1, 1, 900); this.ray = new T.Raycaster();
      this.mode = 'title'; this.blend = 1; this.shake = 0; this.time = 0; this.look = new T.Vector3();
      this.eye = new T.Vector3(); this.reserve = [0, 0];
    }
    resize() {
      const b = this.canvas.parentElement.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
      this.w = Math.max(1, b.width); this.h = Math.max(1, b.height); this.d = d;
      this.r.setPixelRatio(d); this.r.setSize(this.w, this.h, false);
      this.over.width = this.w * d; this.over.height = this.h * d;
      this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
    }

    // Build the world for one job.
    load(sim) {
      const e = this.env = ENV[sim.job.env], n = sim.n, half = this.half = n * LANE / 2;
      const s = this.scene = new T.Scene(); this.sim = sim;
      s.background = new T.Color(e.sky); s.fog = new T.Fog(e.sky, 95, 300);
      s.add(new T.HemisphereLight(e.amb, e.ground, e.ambI * 1.45));
      const sun = this.sun = new T.DirectionalLight(e.sun, e.sunI * 1.25); sun.position.set(...e.dir); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = -48; c.right = 48; c.top = 95; c.bottom = -50; c.near = 1; c.far = 190; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
      s.add(sun, sun.target); sun.target.position.set(0, 0, -20); sun.position.z -= 20;

      const sky = new T.Mesh(new T.SphereGeometry(700, 24, 12), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { a: { value: new T.Color(e.sky) }, b: { value: new T.Color(e.top) } },
        vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'varying vec3 p; uniform vec3 a,b; void main(){ gl_FragColor = vec4(mix(a,b,smoothstep(0.02,.45,normalize(p).y)),1.); \n#include <colorspace_fragment>\n }' }));
      s.add(sky);
      const hill = new M.Kit();
      for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, h = 26 + 34 * Math.abs(Math.sin(i * 2.7)), R = 330 + 40 * Math.sin(i * 1.9);
        const hc = new T.Color(e.hill).lerp(new T.Color(e.sky), 0.35 + 0.2 * Math.sin(i * 3.1)); hill.cyl(hc, Math.sin(a) * R, -2, Math.cos(a) * R, 78, h, { top: e === ENV.desert ? 46 : 3, n: 6, ry: i }); }
      s.add(new T.Mesh(hill.geo(), new T.MeshBasicMaterial({ vertexColors: true, fog: false })));
      if (e.night) { const p = []; for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, y = 0.12 + Math.random() * 0.7, q = Math.sqrt(1 - y * y); p.push(Math.cos(a) * q * 600, y * 600, Math.sin(a) * q * 600); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); s.add(new T.Points(g, new T.PointsMaterial({ color: 0xdfe8ff, size: 2.2, sizeAttenuation: false, fog: false }))); }

      this.ground = this.speckled(900, 900, '#ffffff', e.speck, e.ground, 26, 0.1); this.ground.position.y = -0.12; s.add(this.ground);
      this.road = this.speckled(half * 2 + 5, 700, '#ffffff', '#d9d6de', e.road, 12, 0.05); s.add(this.road);
      const lines = new M.Kit(); lines.box(0xf2c230, -half - 0.1, 0, -80, 0.24, 0.03, 700); lines.box(0xf7f4ec, half + 0.1, 0, -80, 0.24, 0.03, 700);
      const lm = new T.Mesh(lines.geo(), M.paint); lm.receiveShadow = true; s.add(lm);
      // Things that scroll and repeat every 12 units: dashes, rail posts.
      const rep = new M.Kit();
      for (let z = -29; z < 8; z++) { for (let i = 1; i < n; i++) rep.box(0xf7f4ec, -half + i * LANE, 0, z * 12, 0.2, 0.03, 4.6);
        for (const q of [-1, 1]) for (const o of [0, 6]) rep.box(0x8b8f96, q * (half + 2.9), 0, z * 12 + o, 0.16, 0.8, 0.2); }
      this.rep = new T.Mesh(rep.geo(), M.paint); this.rep.receiveShadow = true; s.add(this.rep);
      const rail = new M.Kit(); for (const q of [-1, 1]) rail.box(0xc9cdd1, q * (half + 2.78), 0.62, -80, 0.1, 0.36, 700);
      const rm = new T.Mesh(rail.geo(), M.paint); rm.castShadow = rm.receiveShadow = true; s.add(rm);

      this.props = [];
      const span = this.span = 300;
      for (let i = 0; i < 74; i++) {
        const side = i % 2 ? 1 : -1, name = e.props[Math.floor(Math.random() * e.props.length)], big = /tower|barn/.test(name);
        const o = M.prop(name), k = big ? 1 : 0.8 + Math.random() * 0.6; o.scale.setScalar(k);
        if (!big && name !== 'lamp') o.rotation.y = Math.random() * 6.28;
        if (name === 'snowman') o.rotation.y = -side * 0.9;
        o.position.x = side * (half + (name === 'lamp' ? 4.4 : big ? 14 : 6) + (name === 'lamp' ? 0 : Math.random() ** 1.5 * (big ? 46 : 52)));
        this.props.push({ o, s: i / 74 * span }); s.add(o);
      }
      for (let i = 0; i < 4; i++) { const b = M.billboard(i + Math.floor(Math.random() * M.SIGNS)); const side = i % 2 ? 1 : -1; b.position.x = side * (half + 9.5); b.rotation.y = -side * 0.3; this.props.push({ o: b, s: i * span / 4 + 20, w: 1 }); s.add(b); }

      this.cars = new Map(); this.player = M.player(sim.job.id); s.add(this.player);
      this.mark = new T.Mesh(new T.PlaneGeometry(LANE - 0.3, 90), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); this.mark.rotation.x = -Math.PI / 2; this.mark.position.set(0, 0.04, -40); s.add(this.mark);
      this.bits = []; for (let i = 0; i < 70; i++) { const m = new T.Mesh(this.puffGeo || (this.puffGeo = new T.IcosahedronGeometry(0.5, 1)), new T.MeshLambertMaterial({ transparent: true, depthWrite: false })); m.visible = false; s.add(m); this.bits.push({ m, life: 0 }); }
      this.junk = []; for (let i = 0; i < 12; i++) { const m = M.piece(sim.job.id).clone(); m.visible = false; s.add(m); this.junk.push({ m, life: 0 }); }
      if (e.night) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 64, 2, 32, 58, 56); gr.addColorStop(0, 'rgba(255,236,180,.75)'); gr.addColorStop(1, 'rgba(255,236,180,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(22, 64); g.lineTo(0, 0); g.lineTo(64, 0); g.lineTo(42, 64); g.fill();
        this.beam = new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, blending: T.AdditiveBlending }); this.beamGeo = new T.PlaneGeometry(6, 17); this.addBeam(this.player, 7.4); }
      if (e.snow) { const p = []; for (let i = 0; i < 700; i++) p.push((Math.random() - 0.5) * 90, Math.random() * 34, 30 - Math.random() * 130); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); this.snow = new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 0.32 })); this.snow.frustumCulled = false; s.add(this.snow); } else this.snow = null;
      this.says = []; this.floats = []; this.smokeT = 0;
    }
    speckled(w, l, bg, fg, tint, cell, dens) {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
      // Specks are drawn relative to the tint so one white base texture works for every ground colour.
      g.fillStyle = 'rgba(0,0,0,.09)'; for (let i = 0; i < 2600 * dens; i++) { const r = 1 + Math.random() * 5; g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 256, r, r * 0.6, 0, 0, 7); g.fill(); }
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(w / cell, l / cell); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
      const m = new T.Mesh(new T.PlaneGeometry(w, l), new T.MeshLambertMaterial({ map: t, color: tint })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.userData = { t, cell }; return m;
    }
    addBeam(o, front) { const b = new T.Mesh(this.beamGeo, this.beam); b.rotation.x = -Math.PI / 2; b.position.set(0, 0.07, -front - 8); o.add(b); }
    unload() { // shared models simply re-upload when they are next used
      if (!this.scene) return;
      this.scene.traverse(o => o.geometry?.dispose());
      for (const q of [this.ground, this.road]) { q.userData.t.dispose(); q.material.dispose(); }
      for (const b of this.bits) b.m.material.dispose();
      this.sun.shadow.map?.dispose();
    }

    laneAt(px, py) {
      const b = this.canvas.getBoundingClientRect();
      this.ray.setFromCamera(new T.Vector2((px - b.left) / b.width * 2 - 1, 1 - (py - b.top) / b.height * 2), this.cam);
      const o = this.ray.ray.origin, d = this.ray.ray.direction; if (d.y >= -0.01) return null;
      return this.sim.laneOf(o.x - d.x * o.y / d.y);
    }
    showTarget(blocked) { this.mark.material.opacity = 0.34; this.mark.material.color.set(blocked ? 0xff5a3c : 0xffffff); }

    // ---- effects ----
    puff(x, y, z, color, size, vx = 0, vy = 3, vz = 0, life = 1) {
      const b = this.bits.find(b => b.life <= 0); if (!b) return;
      Object.assign(b, { life, max: life, vx, vy, vz, size }); b.m.position.set(x, y, z); b.m.material.color.set(color); b.m.visible = true;
    }
    spill(n) {
      for (const j of this.junk) { if (j.life > 0 || n-- <= 0) continue;
        j.life = 2.2; j.m.visible = true; j.m.position.set(this.player.position.x, 2.6, 2 + Math.random() * 4);
        j.v = [(Math.random() - 0.5) * 16, 8 + Math.random() * 5, 10 + Math.random() * 8]; j.w = Math.random() * 8; }
    }
    say(v, kind, force) {
      if (!v || this.mode !== 'drive') return;
      if (!force && (this.says.length > 1 || this.says.some(q => q.v === v))) return;
      this.says = this.says.filter(q => q.v !== v); this.says.push({ v, text: pick(RANT[kind]), t: 2.4, kind });
    }
    float(v, text, color) { const p = v ? this.at(v) : { x: this.sim.p.x, z: 0 }; this.floats.push({ x: p.x, z: p.z, text, color, t: 1.5 }); }
    at(v) { return { x: v.x, z: -(v.s - this.sim.p.s) }; }
    event(e) {
      const v = e.v, o = v && this.at(v), jolt = q => { if (!calm) this.shake = Math.max(this.shake, q); };
      if (e.type === 'hit') {
        const front = e.kind === 'front', px = this.sim.p.x, z = e.kind === 'ram' ? 7.6 : front ? -7.5 : clamp(o.z, -6, 6), x = e.kind === 'side' ? px + e.side * 1.4 : px;
        for (let i = 0; i < 9; i++) this.puff(x, 1, z, i % 3 ? 0xffc04a : 0xffffff, 0.35, (Math.random() - 0.5) * 16, 4 + Math.random() * 6, (Math.random() - 0.5) * 12, 0.45);
        jolt(e.kind === 'side' ? 0.7 : 1.1); this.spill(e.kind === 'side' ? 1 : 3); this.float(null, '-' + Math.round(e.amount) + '%', '#ff6a4d');
      }
      if (e.type === 'rage') this.say(v, 'rage', true);
      if (e.type === 'thanks') { this.say(v, 'thanks', true); this.float(v, 'Courtesy +1', '#8fe0a0'); }
      if (e.type === 'spent') this.say(v, 'spent', true);
      if (e.type === 'shoo') this.say(v, 'shoo', true);
      if (e.type === 'passed') this.float(v, 'Passed', '#ffffff');
    }

    // ---- per frame ----
    frame(dt, running) {
      const sim = this.sim, p = sim.p, e = this.env; this.time += dt;
      const move = running ? p.v : 0;
      for (const q of [this.ground, this.road]) q.userData.t.offset.y = (p.s / q.userData.cell) % 1;
      this.rep.position.z = p.s % 12;
      for (const q of this.props) { let d = (q.s - p.s) % this.span; if (d < -70) d += this.span; q.o.position.z = -d;
        // Keep the poster shot clear: no billboards, nothing between the camera and the truck.
        q.o.visible = this.mode === 'drive' || !(q.w || (q.o.position.x > 0 && d > -20 && d < 60)); }

      this.pose(this.player, { x: p.x, vx: p.vx, v: p.v, z: 0, id: 0, braking: sim.braking, blink: Math.sign(sim.laneX(p.target) - p.x) * (Math.abs(sim.laneX(p.target) - p.x) > 0.5 ? 1 : 0) }, dt, running);
      const live = new Set();
      for (const v of sim.cars) {
        live.add(v.id); let o = this.cars.get(v.id);
        if (!o) { o = M.vehicle(v); this.cars.set(v.id, o); this.scene.add(o); if (e.night) this.addBeam(o, v.len / 2); }
        const braking = v.pv !== undefined && v.v < v.pv - 0.04; v.pv = v.v; o.userData.bt = braking ? 0.18 : (o.userData.bt || 0) - dt;
        const z = -(v.s - p.s); this.pose(o, { x: v.x, vx: v.vx, v: v.v, z, id: v.id, braking: o.userData.bt > 0, blink: v.spent ? 2 : v.blink, rage: v.rage }, dt, running);
        o.visible = z < 60 && z > -200;
        if (running && v.spent && Math.random() < dt * 9) this.puff(v.x, 1.2, z - v.len / 2, 0x77777f, 0.7, 0, 2.5, 4);
        if (running && !v.slow && v.anger > 30 && z > 4 && z < 40 && Math.random() < dt * (0.05 + v.anger / 420)) { this.say(v, v.anger > 65 ? 'hot' : 'mild'); if (Math.random() < 0.6) this.onhonk?.(v.anger); }
      }
      for (const [id, o] of this.cars) if (!live.has(id)) { this.scene.remove(o); this.cars.delete(id); }

      if (running) {
        const hurt = 100 - sim.hp;
        if ((this.smokeT -= dt) <= 0) { this.smokeT = hurt > 35 ? 0.24 - hurt * 0.0015 : 0.16;
          if (hurt > 35) this.puff(p.x + (Math.random() - 0.5), 2, -6.4, hurt > 70 ? 0x3a383c : 0x8d8a8e, 0.5 + hurt * 0.007, 0, 3, 13, 1.1);
          else for (const s of [-1, 1]) this.puff(p.x + s * 1.3, 4, -3.6, 0xb9b6ba, 0.16, 0, 1, 12, 0.3); }
      }
      for (const b of this.bits) if (b.life > 0) { b.life -= dt; const k = b.life / b.max; b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt; b.m.scale.setScalar(b.size * (2.2 - 1.4 * k)); b.m.material.opacity = k * 0.75; b.m.visible = b.life > 0; }
      for (const j of this.junk) if (j.life > 0) { j.life -= dt; j.v[1] -= 24 * dt; j.m.position.x += j.v[0] * dt; j.m.position.y += j.v[1] * dt; j.m.position.z += j.v[2] * dt; if (j.m.position.y < 0.2) { j.m.position.y = 0.2; j.v[1] *= -0.45; } j.m.rotation.x += j.w * dt; j.m.rotation.z += j.w * 0.7 * dt; j.m.visible = j.life > 0; }
      if (this.snow) { const a = this.snow.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - 7 * dt, z = a.getZ(i) + (move * 0.5 + 2) * dt; if (y < 0) y += 34; if (z > 30) z -= 130; a.setY(i, y); a.setZ(i, z); } a.needsUpdate = true; }
      this.mark.position.x = sim.laneX(p.target); this.mark.material.opacity = Math.max(0, this.mark.material.opacity - dt * 0.7);

      this.camera(dt); this.r.render(this.scene, this.cam); this.overlay(dt);
    }
    pose(o, s, dt, running) {
      const u = o.userData, yaw = clamp(-s.vx / Math.max(12, s.v) * 1.15, -0.3, 0.3);
      u.yaw = mix(u.yaw || 0, yaw, Math.min(1, dt * 12));
      o.position.set(s.x + (s.rage ? Math.sin(this.time * 47) * 0.05 : 0), running ? Math.abs(Math.sin(this.time * 9 + s.id)) * 0.035 : 0, s.z);
      if (u.trailer) { u.lag = mix(u.lag || 0, u.yaw, Math.min(1, dt * 3.2)); u.cab.rotation.y = u.yaw; u.trailer.rotation.y = u.lag * 0.75; u.trailer.rotation.z = (u.yaw - u.lag) * 0.35; }
      else { o.rotation.y = u.yaw; o.rotation.z = clamp(s.vx * 0.012, -0.08, 0.08); }
      if (u.brake) u.brake.visible = !!s.braking;
      const on = this.time * 2.6 % 1 < 0.55; u.blink[0].visible = on && (s.blink === -1 || s.blink === 2); u.blink[1].visible = on && s.blink > 0;
      if (u.blinkBack) for (const i of [0, 1]) u.blinkBack[i].visible = u.blink[i].visible;
    }
    camera(dt) {
      const p = this.sim.p, asp = this.w / this.h, eye = new T.Vector3(), at = new T.Vector3(); let fov = 42;
      if (this.mode === 'drive') {
        const W = this.half * 2 + 3.4, tan = Math.tan(21 * Math.PI / 180), d = Math.max(60, W / (2 * tan * asp)), a = 43 * Math.PI / 180;
        const fx = p.x * (asp > 1.1 ? 0.15 : 0.06);
        const z = asp > 1.1 ? -6 : -4; // look further up the road on wide screens
        at.set(fx, 0, z); eye.set(fx, d * Math.sin(a), z + d * Math.cos(a));
      } else {
        // Poster shot: low, ahead of the truck, looking back at it. Free area between the panels decides the framing.
        const wide = asp > 1.1, a = Math.sin(this.time * 0.12) * 0.12 + 0.62, d = wide ? 25 : clamp(18.5 / asp, 25, 44);
        at.set(p.x, wide ? 2.2 : 1.9, 0.6); eye.set(p.x + Math.sin(a) * d, wide ? 5 : 7, -Math.cos(a) * d);
      }
      if (this.snap) { this.eye.copy(eye); this.look.copy(at); this.snap = false; }
      const k = 1 - Math.exp(-dt * (this.mode === 'drive' ? 3.4 : 2.2)); this.eye.lerp(eye, k); this.look.lerp(at, k);
      this.shake *= Math.exp(-dt * 6); const q = this.shake;
      this.cam.position.copy(this.eye).add(new T.Vector3((Math.random() - 0.5) * q, (Math.random() - 0.5) * q, (Math.random() - 0.5) * q));
      this.cam.fov = fov; this.cam.lookAt(this.look);
      // Slide the picture away from whatever panel is covering part of the screen.
      const [ox, oy] = this.mode === 'drive' ? [0, 0] : this.reserve; this.off = this.off || [0, 0];
      this.off[0] = mix(this.off[0], ox, k); this.off[1] = mix(this.off[1], oy, k);
      this.cam.setViewOffset(this.w, this.h, -this.off[0], -this.off[1], this.w, this.h); this.cam.updateMatrixWorld();
    }
    project(x, y, z) { const v = new T.Vector3(x, y, z).project(this.cam); return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }

    overlay(dt) {
      const g = this.g; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, this.w, this.h);
      if (this.mode !== 'drive') return;
      const font = px => `800 ${px}px Overpass, Arial, sans-serif`, bottom = this.h; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const v of this.sim.cars) {
        const q = this.at(v); if (v.slow) continue;
        const [x, y] = this.project(q.x, 3.2, q.z);
        if (y > bottom + 4 && q.z > 10) { // approaching from behind, still off screen
          const lx = this.project(q.x, 0, this.zBottom())[0], near = clamp(1 - (q.z - 26) / 42, 0.15, 1), hot = v.rage || v.anger > 65;
          g.globalAlpha = near; g.fillStyle = hot ? '#ff4a2e' : '#ffd23f'; g.strokeStyle = '#1d1c22'; g.lineWidth = 4;
          g.beginPath(); g.moveTo(lx, bottom - 24 - near * 8); g.lineTo(lx + 13, bottom - 6); g.lineTo(lx, bottom - 12); g.lineTo(lx - 13, bottom - 6); g.closePath(); g.stroke(); g.fill(); g.globalAlpha = 1; continue;
        }
        if (v.anger > 8 && q.z > -30) this.face(g, clamp(x, 16, this.w - 16), Math.min(y - 14, bottom - 22), v.anger, v.rage);
      }
      this.says = this.says.filter(s => (s.t -= dt) > 0 && this.sim.cars.includes(s.v));
      for (const s of this.says) {
        const q = this.at(s.v); let [x, y] = this.project(q.x, 3.2, q.z); if (y > bottom + 30 || y < 90) continue;
        g.font = font(15); const w = g.measureText(s.text).width + 22; x = clamp(x, w / 2 + 6, this.w - w / 2 - 6); y = Math.min(y - 50, bottom - 62);
        const pop = Math.min(1, (2.4 - s.t) * 7); g.save(); g.translate(x, y); g.scale(pop, pop);
        g.fillStyle = s.kind === 'rage' ? '#c92a16' : '#fffdf6'; g.strokeStyle = '#1d1c22'; g.lineWidth = 2.5; g.beginPath(); g.roundRect(-w / 2, -15, w, 30, 9); g.fill(); g.stroke();
        g.fillStyle = s.kind === 'rage' ? '#fff' : '#1d1c22'; g.fillText(s.text, 0, 1.5); g.restore();
      }
      this.floats = this.floats.filter(f => (f.t -= dt) > 0);
      this.floats.forEach((f, i) => { const [x, y] = this.project(f.x, 5, f.z); g.globalAlpha = Math.min(1, f.t * 2); g.font = font(18); g.lineWidth = 5; g.strokeStyle = '#1d1c22'; const yy = clamp(y - (1.5 - f.t) * 34 - (i % 3) * 14, 110, bottom - 20), xx = clamp(x, 60, this.w - 60); g.strokeText(f.text, xx, yy); g.fillStyle = f.color; g.fillText(f.text, xx, yy); g.globalAlpha = 1; });
    }
    zBottom() { const v = new T.Vector3(0, -1, 0.5).unproject(this.cam).sub(this.cam.position); return this.cam.position.z - v.z * this.cam.position.y / v.y; }
    face(g, x, y, a, rage) {
      const r = 11 + a * 0.07 + (rage ? Math.sin(this.time * 30) * 1.4 : 0), k = a / 100; g.save(); g.translate(x + (rage && !calm ? Math.sin(this.time * 60) * 2 : 0), y);
      g.lineWidth = 2.5; g.strokeStyle = '#1d1c22'; g.fillStyle = `hsl(${mix(50, 4, k)} ${mix(90, 88, k)}% ${mix(62, 52, k)}%)`; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.lineWidth = 3.5; g.strokeStyle = '#fff'; g.arc(0, 0, r + 4, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.stroke();
      g.strokeStyle = g.fillStyle = '#1d1c22'; g.lineWidth = 2.2; g.lineCap = 'round';
      for (const s of [-1, 1]) { g.beginPath(); g.arc(s * r * 0.36, -r * 0.05, r * 0.13, 0, 7); g.fill(); g.beginPath(); g.moveTo(s * r * 0.66, -r * (0.4 + 0.22 * k)); g.lineTo(s * r * 0.16, -r * (0.42 - 0.2 * k)); g.stroke(); }
      if (k > 0.65) { g.beginPath(); g.roundRect(-r * 0.42, r * 0.3, r * 0.84, r * 0.36, 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.6; g.stroke(); g.beginPath(); g.moveTo(0, r * 0.3); g.lineTo(0, r * 0.66); g.stroke(); }
      else { g.beginPath(); g.moveTo(-r * 0.38, r * 0.46); g.quadraticCurveTo(0, r * (0.5 - 0.42 * k), r * 0.38, r * 0.46); g.stroke(); }
      g.restore();
    }
  }
  window.View = View;
})();

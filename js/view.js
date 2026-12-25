// Draws the simulation: road, scenery, weather, vehicles, effects, and the 2D layer of angry faces on top.
(function () {
  const T = THREE, { TOP, LANE } = ROAD, M = MODELS, G = GFX, PI = Math.PI;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // sun/env are light strengths, expo and sat grade the final picture, wet turns on road reflections.
  const ENV = {
    desert: { sky: 0xf0b98c, top: 0x2f78b4, ground: 0xc09a78, road: '#69636a', sun: 0xffe2c0, sunI: 5.2, env: 1, expo: 1, sat: 1.0, tint: 0xfffaf4, cloud: 0.55, props: ['cactus', 'cactus', 'rock', 'rock', 'cactus', 'mesa'], hill: 0xa8603c, dir: [-34, 40, 14], tufts: [['scrub', 0xc9a45a, 700], ['pebble', 0xb87a50, 500]], dust: [0xd9a878, 0.13] },
    farm: { sky: 0xbfe0f2, top: 0x1f6fc4, ground: 0x707f4c, road: '#66686f', sun: 0xfff0d0, sunI: 5, env: 1, expo: 0.95, sat: 1.02, tint: 0xffffff, cloud: 0.95, props: ['oak', 'oak2', 'hay', 'cow', 'cow', 'barn', 'oak'], hill: 0x55803f, dir: [-26, 46, 18], tufts: [['grass', 0x7d9448, 2600]] },
    pines: { sky: 0xf6c283, top: 0x3f7fa6, ground: 0x5f6547, road: '#646069', sun: 0xffd6a4, sunI: 5.2, env: 0.95, expo: 1, sat: 1.02, tint: 0xfff8ee, cloud: 0.8, props: ['pine', 'pine', 'pine', 'pine', 'greyrock', 'oak2'], hill: 0x3f6148, dir: [-44, 32, 8], tufts: [['grass', 0x7d8250, 2200], ['pebble', 0x9a978f, 200]] },
    city: { sky: 0xf0a47c, top: 0x465494, ground: 0x62626a, road: '#524d5a', sun: 0xffb27c, sunI: 4.4, env: 1, expo: 1.05, sat: 1.02, tint: 0xfff0ea, cloud: 1, props: ['tower', 'tower2', 'tower3', 'lamp', 'lamp'], hill: 0x6a5580, dir: [-46, 27, -12], tufts: [['pebble', 0x7d7480, 260]], glow: 2, wet: 0.4, pool: 0.3, paved: 1 },
    night: { sky: 0x1a2a52, top: 0x050a1e, ground: 0x2b4238, road: '#3b3d49', sun: 0x8fb0ff, sunI: 0.95, env: 1, expo: 1.25, sat: 0.98, tint: 0xeaf0ff, cloud: 0.8, props: ['oak', 'oak2', 'hay', 'lamp', 'lamp', 'lamp', 'barn'], hill: 0x16233f, dir: [25, 50, -14], tufts: [['grass', 0x4d7048, 1900]], glow: 3.4, wet: 0.8, pool: 0.6, night: 1, rain: 1 },
    snow: { sky: 0xdce9f4, top: 0x5a9bd0, ground: 0xdfe8f0, road: '#747982', sun: 0xfff0d8, sunI: 3.7, env: 0.85, expo: 0.82, sat: 1.04, tint: 0xf6faff, cloud: 0.8, props: ['snowpine', 'snowpine', 'snowpine', 'snowman', 'snowrock'], hill: 0xa9c1d6, dir: [-38, 40, 10], tufts: [['scrub', 0x9c8a6a, 260], ['pebble', 0xe8eef5, 300]], snow: 1, dust: [0xf4f8ff, 0.2] }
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

  const LEVELS = [ // quality steps, best first
    { dpr: 2, msaa: 4, shadow: 2048, mirror: 0.5, tufts: 1 }, { dpr: 1.5, msaa: 4, shadow: 2048, mirror: 0.35, tufts: 0.8 },
    { dpr: 1.15, msaa: 2, shadow: 1024, mirror: 0, tufts: 0.5 }, { dpr: 0.85, msaa: 0, shadow: 1024, mirror: 0, tufts: 0.25 }
  ];

  class View {
    constructor(canvas, over, level = 0) {
      this.canvas = canvas; this.over = over; this.g = over.getContext('2d');
      this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
      this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFSoftShadowMap; this.r.info.autoReset = false;
      this.post = new G.Post(this.r); this.pmrem = new T.PMREMGenerator(this.r); this.level = level; this.slow = this.count = 0;
      this.cam = new T.PerspectiveCamera(42, 1, 1, 900); this.ray = new T.Raycaster(); this.fov = 42;
      this.mode = 'title'; this.shake = 0; this.time = 0; this.look = new T.Vector3();
      this.eye = new T.Vector3(); this.reserve = [0, 0];
      this.mirrorCam = new T.PerspectiveCamera(); this.mirrorM = { value: new T.Matrix4() }; this.mirrorOn = { value: 0 };
    }
    get q() { return LEVELS[this.level]; }
    resize() {
      const b = this.canvas.parentElement.getBoundingClientRect(), q = this.q, d = Math.min(devicePixelRatio || 1, q.dpr) * (q.dpr < 1 ? q.dpr : 1), od = Math.min(devicePixelRatio || 1, 2);
      this.w = Math.max(1, b.width); this.h = Math.max(1, b.height); this.d = od;
      const key = [this.w, this.h, d, q.msaa].join(); if (key === this.sizeKey) return; this.sizeKey = key;
      this.r.setPixelRatio(d); this.r.setSize(this.w, this.h, false);
      const W = Math.round(this.w * d), H = Math.round(this.h * d); this.post.size(W, H, q.msaa); this.pxH = H;
      this.mirror?.dispose(); this.mirror = q.mirror ? new T.WebGLRenderTarget(Math.round(W * q.mirror), Math.round(H * q.mirror), { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }) : null;
      if (this.mirrorTex) this.mirrorTex.value = this.mirror?.texture || null;
      this.over.width = this.w * od; this.over.height = this.h * od;
      this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
    }
    setLevel(n) { this.level = G.clamp(n, 0, LEVELS.length - 1); this.slow = this.count = 0; this.resize(); if (this.scene) this.applyLevel(); }
    applyLevel() {
      const q = this.q, sh = this.sun.shadow; if (sh.mapSize.x !== q.shadow) { sh.mapSize.set(q.shadow, q.shadow); sh.map?.dispose(); sh.map = null; }
      for (const t of this.tufts) t.geometry.instanceCount = Math.round(t.userData.n * q.tufts);
    }
    // Step quality down if this device cannot keep up. Never back up, so it settles.
    watch(ms) {
      if (ms > 1000 || !this.auto) return; this.count++; if (ms > 24) this.slow++;
      if (this.count >= 100) { if (this.slow > 55 && this.level < LEVELS.length - 1) { this.setLevel(this.level + 1); this.onlevel?.(this.level); } this.slow = this.count = 0; }
    }

    // Build the world for one job.
    load(sim) {
      const e = this.env = ENV[sim.job.env], n = sim.n, half = this.half = n * LANE / 2;
      const s = this.scene = new T.Scene(); this.sim = sim; this.own = [];
      const dir = new T.Vector3(...e.dir).normalize(), sky = G.sky(e, dir); s.add(sky); this.own.push(sky);
      s.fog = new T.Fog(new T.Color(e.sky).multiplyScalar(e.night ? 0.7 : 0.9), 80, 330);
      // Light everything from the sky itself, so paint and chrome have something to reflect.
      const es = new T.Scene(), esky = G.sky(e, dir); es.add(esky); this.envRT?.dispose(); this.envRT = this.pmrem.fromScene(es, 0.015, 1, 1000); s.environment = this.envRT.texture; this.own.push(esky);
      M.paint.envMapIntensity = e.env; G.glowPower.value = e.glow || 1;
      const sun = this.sun = new T.DirectionalLight(e.sun, e.sunI); sun.position.copy(dir).multiplyScalar(70); sun.position.z -= 18; sun.target.position.set(0, 0, -18); sun.castShadow = true;
      sun.shadow.mapSize.set(this.q.shadow, this.q.shadow); const c = sun.shadow.camera, wide = half + 20; c.left = -wide; c.right = wide; c.top = 75; c.bottom = -55; c.near = 1; c.far = 170; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.2; s.add(sun, sun.target);
      if (e.night) { const l = this.lampLight = new T.SpotLight(0xffe6bd, 260, 60, 0.42, 0.7, 1.7); l.position.set(0, 2, 0); s.add(l, l.target); } else this.lampLight = null;

      const std = (o, k = 1) => { const m = new T.MeshStandardMaterial(o); m.envMapIntensity = e.env * k; return m; };
      // Ground, with broad colour variation and small relief.
      const gm = G.mottled(); const gt = this.groundTex = G.tex(gm, true); gt.repeat.set(900 / 34, 900 / 34); const gn = this.groundNor = G.tex(G.lumps(), false); gn.repeat.set(900 / 15, 900 / 15);
      const ground = new T.Mesh(new T.PlaneGeometry(900, 900), std({ map: gt, normalMap: gn, normalScale: new T.Vector2(1, 1).multiplyScalar(e.paved ? 0.2 : 1.1), color: new T.Color(e.ground).multiplyScalar(1.35), roughness: 0.95 })); ground.rotation.x = -PI / 2; ground.position.y = -0.12; ground.receiveShadow = true; s.add(ground);
      // Road. The wet version mixes in a mirrored render of the scene, blurred and broken up by the asphalt.
      const RW = half * 2 + 5, tx = this.roadTex = G.road(n, LANE, RW, e.wet, e.road); this.roadNor = G.tex(G.gravel(), false); this.roadNor.repeat.set(RW / 5, 700 / 5);
      for (const t of [tx.color, tx.rough]) t.repeat.set(1, 700 / G.ROADLEN);
      const rm = std({ map: tx.color, roughnessMap: tx.rough, normalMap: this.roadNor, normalScale: new T.Vector2(e.wet ? 0.35 : 0.7, e.wet ? 0.35 : 0.7), color: e.night ? 0xa0a4b0 : 0xffffff }, e.wet ? 0.45 : 0.8);
      this.mirrorTex = { value: this.mirror?.texture || null };
      if (e.wet) rm.onBeforeCompile = q => {
        Object.assign(q.uniforms, { mT: this.mirrorTex, mM: this.mirrorM, mOn: this.mirrorOn });
        q.vertexShader = 'uniform mat4 mM; varying vec4 vM;\n' + q.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n vM = mM * modelMatrix * vec4(position,1.);');
        q.fragmentShader = 'uniform sampler2D mT; uniform float mOn; varying vec4 vM;\n' + q.fragmentShader.replace('#include <fog_fragment>', `
          if (mOn > 0.) { vec2 bump = texture2D(normalMap, vNormalMapUv).xy - .5; vec2 mu = vM.xy / vM.w + bump * .02; float slick = 1. - smoothstep(.08, .62, roughnessFactor);
            vec3 mc = textureLod(mT, mu, 1. + 3.2 * (1. - slick)).rgb; mc += textureLod(mT, mu + vec2(0., .012), 3.).rgb * .5; gl_FragColor.rgb = mix(gl_FragColor.rgb, mc * .72, mOn * (.16 + .5 * slick)); }
          #include <fog_fragment>`);
      };
      this.road = new T.Mesh(new T.PlaneGeometry(RW, 700), rm); this.road.rotation.x = -PI / 2; this.road.receiveShadow = true; s.add(this.road); this.flat = [ground, this.road];

      // Guard rails: posts repeat every 12 units, the beam itself does not need to move.
      const rep = new M.Kit().m('steel'); for (let z = -29; z < 8; z++) for (const q of [-1, 1]) for (const o of [0, 4, 8]) { rep.box(0x7d8288, q * (half + 2.95), 0, z * 12 + o, 0.14, 0.86, 0.2, { r: 0.02 }); if (!o) rep.m('lamp').box(q < 0 ? 0xffb020 : 0xffffff, q * (half + 2.7), 0.62, z * 12, 0.03, 0.12, 0.1, { r: 0.01 }).m('steel'); }
      this.rep = new T.Mesh(rep.geo(), M.paint); this.rep.receiveShadow = this.rep.castShadow = true; s.add(this.rep);
      const rail = new M.Kit().m('steel'); for (const q of [-1, 1]) for (let i = 0; i < 7; i++) { const z = i * 60 - 330; for (const y of [0.5, 0.74]) rail.box(0xc2c8cd, q * (half + 2.8), y, z, 0.09, 0.15, 60, { r: 0.04, fine: true }); rail.box(0x8d9399, q * (half + 2.86), 0.6, z, 0.05, 0.18, 60); }
      const railM = new T.Mesh(rail.geo(), M.paint); railM.castShadow = railM.receiveShadow = true; s.add(railM);
      this.mountains(e); this.makeTufts(e, half);

      this.props = []; const span = this.span = 300;
      const count = e.props.includes('pine') || e.props.includes('snowpine') ? 96 : 74;
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1; let name = e.props[Math.floor(Math.random() * e.props.length)]; const big = /tower|barn/.test(name), lamp = name === 'lamp', huge = name === 'mesa';
        const o = M.prop(name), k = big ? 1 : lamp ? 1 : 0.8 + Math.random() * 0.6; o.scale.setScalar(k);
        if (!big && !lamp) o.rotation.y = Math.random() * 6.28; if (lamp && side < 0) o.rotation.y = PI; if (name === 'snowman') o.rotation.y = -side * 0.9;
        o.position.x = side * (half + (lamp ? 3.9 : huge ? 34 : big ? 14 : 6) + (lamp ? 0 : Math.random() ** 1.5 * (big ? 46 : 52)));
        if (lamp && e.glow) { const p = new T.Mesh(this.poolGeo || (this.poolGeo = new T.PlaneGeometry(13, 13)), G.once('poolm', () => new T.MeshBasicMaterial({ map: G.pool(), transparent: true, depthWrite: false, blending: T.AdditiveBlending }))); p.rotation.x = -PI / 2; p.position.set(-2.4, 0.05, 0); p.material.opacity = e.pool; p.userData.flat = 1; o.add(p); this.flat.push(p); }
        this.props.push({ o, s: i / count * span }); s.add(o);
      }
      for (let i = 0; i < 4; i++) { const b = M.billboard(i + Math.floor(Math.random() * M.SIGNS)); const side = i % 2 ? 1 : -1; b.position.x = side * (half + 9.5); b.rotation.y = -side * 0.3; b.children[0].material.envMapIntensity = e.env; this.props.push({ o: b, s: i * span / 4 + 20, w: 1 }); s.add(b); }

      this.cars = new Map(); this.player = M.player(sim.job.id); this.dress(this.player, 7.4); s.add(this.player);
      this.mark = new T.Mesh(new T.PlaneGeometry(LANE - 0.3, 90), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); this.mark.rotation.x = -PI / 2; this.mark.position.set(0, 0.06, -40); s.add(this.mark); this.flat.push(this.mark);
      this.smoke = new G.Smoke(340); this.sparks = new G.Sparks(160); s.add(this.smoke.m, this.sparks.m);
      this.junk = []; for (let i = 0; i < 12; i++) { const m = M.piece(sim.job.id).clone(); m.visible = false; s.add(m); this.junk.push({ m, life: 0 }); }
      this.rain = e.rain ? G.rain(620) : null; if (this.rain) { s.add(this.rain); this.flat.push(this.rain); }
      this.flakes = e.snow ? new G.Smoke(420) : null;
      if (this.flakes) { s.add(this.flakes.m); this.flat.push(this.flakes.m); for (const q of this.flakes.p) Object.assign(q, { x: (Math.random() - 0.5) * 90, y: Math.random() * 34, z: 30 - Math.random() * 120, r: 1, gr: 1.02, b: 1.08, a: 3, life: 1, max: 2, s0: 0.34, s1: 0.34, rot: 0, spin: 1, vx: (Math.random() - 0.5) * 3, vy: -5 - Math.random() * 3, drag: 0 }); }
      const f = this.post.final.uniforms; f.expo.value = e.expo; f.sat.value = e.sat; f.tint.value.set(e.tint); f.bloom.value = e.night ? 0.055 : e.glow ? 0.045 : 0.026;
      this.says = []; this.floats = []; this.smokeT = 0; this.applyLevel();
    }
    // Vehicles come from shared models; lighting strength belongs to the scene.
    dress(o, front) { o.traverse(m => { if (m.material?.map && m.material.isMeshStandardMaterial) m.material.envMapIntensity = this.env.env; }); if (this.env.night) this.addBeam(o, front); }
    mountains(e) {
      const A = 300, R = 11, p = [], c = [], I = [], hc = new T.Color(e.hill), far = new T.Color(e.sky).multiplyScalar(e.night ? 0.7 : 0.92), sun = new T.Vector3(...e.dir).normalize(), snowy = e.snow || e === ENV.pines, H = [];
      const height = (i, r) => { const a = i / A * 40, t = r / (R - 1), n = G.fbm(a + 3, r * 0.45 + 2, 40, 5), ridge = 1 - Math.abs(n * 2 - 0.95) * 1.7, step = e === ENV.desert ? Math.min(1, Math.max(0, (ridge - 0.38) * 5)) * 0.8 + ridge * 0.15 : Math.max(0, ridge) ** 1.4; return r ? Math.max(0, step) * (18 + 52 * t) * Math.min(1, r / 2.5) + 2 : 0; };
      for (let r = 0; r < R; r++) for (let i = 0; i <= A; i++) H.push(height(i % A, r));
      for (let r = 0; r < R; r++) for (let i = 0; i <= A; i++) { const a = i / A * PI * 2, d = 225 + r * 22, h = H[r * (A + 1) + i], hl = H[r * (A + 1) + Math.min(A, i + 1)], hu = H[Math.min(R - 1, r + 1) * (A + 1) + i]; p.push(Math.sin(a) * d, h - 3, Math.cos(a) * d);
        const nx = new T.Vector3((h - hl) * Math.cos(a) * 1.4 + (h - hu) * Math.sin(a), 11, -(h - hl) * Math.sin(a) * 1.4 + (h - hu) * Math.cos(a)).normalize(), l = 0.34 + Math.max(0, nx.dot(sun)) * 0.95;
        const q = hc.clone().multiplyScalar(l * 0.72); if (snowy && h > 34 + G.vnoise(i * 0.7, r) * 14) q.set(0xdfe9f4).multiplyScalar(l); q.lerp(far, 0.22 + r / R * 0.5); c.push(q.r, q.g, q.b); }
      for (let r = 0; r < R - 1; r++) for (let i = 0; i < A; i++) { const a = r * (A + 1) + i; I.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(I);
      const m = this.hills = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide })); this.scene.add(m);
      if (e.night) { const q = []; for (let i = 0; i < 420; i++) { const a = Math.random() * 6.28, y = 0.1 + Math.random() * 0.75, w = Math.sqrt(1 - y * y); q.push(Math.cos(a) * w * 600, y * 600, Math.sin(a) * w * 600); } const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(q, 3)); this.scene.add(new T.Points(sg, new T.PointsMaterial({ color: 0xcfdcff, size: 1.8, sizeAttenuation: false, fog: false }))); }
    }
    makeTufts(e, half) {
      this.tufts = []; this.scroll = { value: 0 }; this.clock = { value: 0 }; const L = 210;
      for (const [name, color, n] of e.tufts) {
        const b = M.tuft(name), g = new T.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'color', 'surf']) g.setAttribute(k, b.attributes[k]);
        const a = new Float32Array(n * 4), t = new Float32Array(n * 3), col = new T.Color(); for (let i = 0; i < n; i++) { const side = Math.random() < 0.5 ? -1 : 1; a.set([side * (half + 3.3 + Math.random() ** 1.6 * 46), Math.random() * L, 0.7 + Math.random() * 1.2, Math.random() * 6.28], i * 4); col.set(color).multiplyScalar(0.7 + Math.random() * 0.6); t.set([col.r * (0.85 + Math.random() * 0.4), col.g, col.b], i * 3); }
        g.setAttribute('spot', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('hue', new T.InstancedBufferAttribute(t, 3)); g.instanceCount = n;
        const m = G.surface({ side: T.DoubleSide }), base = m.onBeforeCompile; m.envMapIntensity = e.env; m.customProgramCacheKey = () => 'tuft'; const sway = name === 'pebble' ? 0 : 1;
        m.onBeforeCompile = q => { base(q); q.uniforms.scroll = this.scroll; q.uniforms.clock = this.clock; q.uniforms.sway = { value: sway };
          q.vertexShader = 'attribute vec4 spot; attribute vec3 hue; uniform float scroll,clock,sway;\n' + q.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor *= hue;').replace('#include <begin_vertex>', `#include <begin_vertex>
            float cr=cos(spot.w), sr=sin(spot.w); transformed.xz = mat2(cr,-sr,sr,cr) * transformed.xz; transformed *= spot.z; float zz = mod(spot.y + scroll, ${L}.) - ${L - 45}.;
            transformed.x += sway * position.y * position.y * .28 * (sin(clock*2.6 + spot.x*.35 + zz*.2) + .5); transformed += vec3(spot.x, -.12, zz);`); };
        const o = new T.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; o.userData.n = n; this.tufts.push(o); this.scene.add(o); this.flat.push(o);
      }
    }
    addBeam(o, front) {
      const g = this.beamGeo || (this.beamGeo = new T.PlaneGeometry(8.5, 24)), m = G.once('beamm', () => new T.MeshBasicMaterial({ map: G.beam(), transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
      const b = new T.Mesh(g, m); b.rotation.x = -PI / 2; b.position.set(0, 0.07, -front - 11.4); o.add(b); b.userData.flat = 1; b.renderOrder = 2;
    }
    unload() { // shared models simply re-upload when they are next used
      if (!this.scene) return;
      this.scene.traverse(o => o.geometry?.dispose());
      for (const t of [this.groundTex, this.groundNor, this.roadNor, this.roadTex.color, this.roadTex.rough]) t.dispose();
      for (const m of [this.road, ...this.tufts, this.hills, this.smoke.m, this.sparks.m, ...this.own]) m.material.dispose();
      this.sun.shadow.map?.dispose();
    }

    laneAt(px, py) {
      const b = this.canvas.getBoundingClientRect();
      this.ray.setFromCamera(new T.Vector2((px - b.left) / b.width * 2 - 1, 1 - (py - b.top) / b.height * 2), this.cam);
      const o = this.ray.ray.origin, d = this.ray.ray.direction; if (d.y >= -0.01) return null;
      return this.sim.laneOf(o.x - d.x * o.y / d.y);
    }
    showTarget(blocked) { this.mark.material.opacity = 0.3; this.mark.material.color.set(blocked ? 0xff3a1c : 0xffffff); }

    // ---- effects ----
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
        const front = e.kind === 'front', px = this.sim.p.x, z = e.kind === 'ram' ? 7.6 : front ? -7.5 : clamp(o.z, -6, 6), x = e.kind === 'side' ? px + e.side * 1.4 : px, big = e.kind !== 'side';
        for (let i = 0; i < 3; i++) this.sparks.burst(x + (Math.random() - 0.5) * (big ? 1.8 : 0.2), 0.8, z + (Math.random() - 0.5) * (big ? 0.3 : 3), big ? 20 : 12, 0, 6);
        for (let i = 0; i < 10; i++) this.smoke.add(x + (Math.random() - 0.5) * 2, 0.8, z, i % 2 ? 0x8a8580 : 0xb8b2aa, { vx: (Math.random() - 0.5) * 9, vy: 1 + Math.random() * 3, vz: 3 + Math.random() * 8, s0: 0.8, s1: 4 + Math.random() * 2, a: 0.42, life: 0.9 + Math.random() * 0.6, gain: this.env.night ? 0.25 : 1 });
        this.smoke.add(x, 1, z, 0xffc070, { s0: 2, s1: 6, a: 0.9, life: 0.13, gain: 9, vy: 0 });
        jolt(big ? 1.1 : 0.7); this.spill(big ? 3 : 1); this.float(null, '-' + Math.round(e.amount) + '%', '#ff6a4d');
      }
      if (e.type === 'rage') this.say(v, 'rage', true);
      if (e.type === 'thanks') { this.say(v, 'thanks', true); this.float(v, 'Courtesy +1', '#8fe0a0'); }
      if (e.type === 'spent') this.say(v, 'spent', true);
      if (e.type === 'shoo') this.say(v, 'shoo', true);
      if (e.type === 'passed') this.float(v, 'Passed', '#ffffff');
    }
    // What the tyres throw up: mist in the rain, powder in snow, dust in the desert, smoke under hard braking.
    wake(x, z, len, wid, v, braking, dt) {
      const e = this.env, rate = z < -70 || z > 40 ? 0 : len > 10 ? 15 : 8, lit = e.night ? 0.2 : 1;
      const [col, a] = e.rain ? [0xc4d4ee, 0.24] : e.dust || [0, 0];
      if (a && Math.random() < rate * dt * v / 30) { const s = Math.random() < 0.5 ? -1 : 1; this.smoke.add(x + s * wid * 0.42, 0.25, z + len * (0.25 + Math.random() * 0.25), col, { vx: s * (0.6 + Math.random()), vy: 0.8 + Math.random() * 0.9, vz: 5 + Math.random() * 5, s0: 0.5, s1: 3 + Math.random() * 1.6, a, life: 0.6 + Math.random() * 0.5, gain: lit }); }
      if (braking && v > 12 && !e.wet && Math.random() < dt * 26) for (const s of [-1, 1]) this.smoke.add(x + s * wid * 0.4, 0.2, z + len * 0.38, 0xd8d6d4, { vx: s, vy: 0.7, vz: v * 0.55, s0: 0.4, s1: 2.6, a: 0.3, life: 0.7 });
    }

    // ---- per frame ----
    frame(dt, running) {
      const sim = this.sim, p = sim.p, e = this.env; this.time += dt; this.clock.value = this.time; this.scroll.value = p.s % 210;
      const move = running ? p.v : 0;
      this.roadTex.color.offset.y = this.roadTex.rough.offset.y = (p.s / G.ROADLEN) % 1; this.roadNor.offset.y = (p.s / 5) % 1; this.groundTex.offset.y = (p.s / 34) % 1; this.groundNor.offset.y = (p.s / 15) % 1;
      this.rep.position.z = p.s % 12;
      for (const q of this.props) { let d = (q.s - p.s) % this.span; if (d < -70) d += this.span; q.o.position.z = -d;
        // Keep the poster shot clear: no billboards, nothing between the camera and the truck.
        q.o.visible = this.mode === 'drive' || !(q.w || (q.o.position.x > 0 && d > -20 && d < 60)); }

      const off = sim.laneX(p.target) - p.x, hard = sim.braking && sim.accel < -9;
      this.pose(this.player, { x: p.x, vx: p.vx, v: p.v, z: 0, id: 0, braking: sim.braking, blink: Math.abs(off) > 0.5 ? Math.sign(off) : 0, pitch: clamp(-(sim.accel || 0) * 0.0016, -0.012, 0.03) }, dt, running);
      if (running) this.wake(p.x, 0, 15, 2.7, p.v, hard, dt);
      const live = new Set();
      for (const v of sim.cars) {
        live.add(v.id); let o = this.cars.get(v.id);
        if (!o) { o = M.vehicle(v); this.cars.set(v.id, o); this.scene.add(o); this.dress(o, v.len / 2); }
        const slowing = v.pv !== undefined && v.v < v.pv - 0.04, slam = v.pv !== undefined && v.v < v.pv - 0.25; v.pv = v.v; o.userData.bt = slowing ? 0.18 : (o.userData.bt || 0) - dt;
        const z = -(v.s - p.s); this.pose(o, { x: v.x, vx: v.vx, v: v.v, z, id: v.id, braking: o.userData.bt > 0, blink: v.spent ? 2 : v.blink, rage: v.rage }, dt, running);
        o.visible = z < 60 && z > -200;
        if (running) this.wake(v.x, z, v.len, v.wid, v.v, slam, dt);
        if (running && v.spent && Math.random() < dt * 16) this.smoke.add(v.x, 1.1, z - v.len / 2, 0x3a383c, { vx: Math.random() - 0.5, vy: 2.4, vz: 7, s0: 0.6, s1: 4, a: 0.6, life: 1.3, gain: e.night ? 0.3 : 1 });
        if (running && !v.slow && v.anger > 30 && z > 4 && z < 40 && Math.random() < dt * (0.05 + v.anger / 420)) { this.say(v, v.anger > 65 ? 'hot' : 'mild'); if (Math.random() < 0.6) this.onhonk?.(v.anger); }
      }
      for (const [id, o] of this.cars) if (!live.has(id)) { this.scene.remove(o); this.cars.delete(id); }

      if (running && (this.smokeT -= dt) <= 0) {
        const hurt = 100 - sim.hp, push = (sim.accel || 0) > 3; this.smokeT = hurt > 35 ? 0.05 : push ? 0.045 : 0.1; const gain = e.night ? 0.25 : 1;
        for (const s of [-1, 1]) this.smoke.add(p.x + s * 1.24, 4.1, -3.65, push ? 0x4a474a : 0x9a969a, { vx: s * 0.3, vy: 1.6, vz: 10, s0: 0.22, s1: push ? 2.4 : 1.3, a: push ? 0.34 : 0.13, life: push ? 0.8 : 0.5, gain });
        if (hurt > 35) this.smoke.add(p.x + (Math.random() - 0.5) * 0.8, 2, -6.4, hurt > 70 ? 0x1c1a1c : 0x77747a, { vx: Math.random() - 0.5, vy: 2.6, vz: 11, s0: 0.5, s1: 2.5 + hurt * 0.03, a: 0.25 + hurt * 0.004, life: 1.1, gain });
        if (hurt > 72 && Math.random() < 0.6) this.smoke.add(p.x + (Math.random() - 0.5), 1.9, -6.2, 0xff7a20, { vy: 3, vz: 5, s0: 0.9, s1: 0.2, a: 0.8, life: 0.3, gain: 5 });
      }
      this.smoke.step(dt); this.sparks.step(dt); this.rain?.userData.step(dt, move);
      for (const j of this.junk) if (j.life > 0) { j.life -= dt; j.v[1] -= 24 * dt; j.m.position.x += j.v[0] * dt; j.m.position.y += j.v[1] * dt; j.m.position.z += j.v[2] * dt; if (j.m.position.y < 0.2) { j.m.position.y = 0.2; j.v[1] *= -0.45; } j.m.rotation.x += j.w * dt; j.m.rotation.z += j.w * 0.7 * dt; j.m.visible = j.life > 0; }
      if (this.flakes) { for (const q of this.flakes.p) { q.life = 1; q.vz = move * 0.5 + 2; if (q.y <= 0.15) q.y = 34; if (q.z > 30) q.z -= 120; if (Math.abs(q.x) > 46) q.x *= -0.98; } this.flakes.step(dt); }
      this.mark.position.x = sim.laneX(p.target); this.mark.material.opacity = Math.max(0, this.mark.material.opacity - dt * 0.7);
      if (this.lampLight) { this.lampLight.position.set(p.x, 1.7, -7.2); this.lampLight.target.position.set(p.x, 0.2, -30); }

      this.camera(dt); this.r.info.reset(); this.reflect();
      const f = this.post.final.uniforms; f.dof.value = this.mode === 'drive' ? 0.8 : 0; this.smoke.m.material.uniforms.px.value = this.pxH / (2 * Math.tan(this.cam.fov * PI / 360)); if (this.flakes) this.flakes.m.material.uniforms.px.value = this.smoke.m.material.uniforms.px.value;
      this.post.render(this.scene, this.cam, dt); this.overlay(dt);
    }
    // Render the scene from below the road, for wet asphalt.
    reflect() {
      const wet = this.env.wet; if (!wet || !this.mirror) { this.mirrorOn.value = 0; return; }
      const c = this.cam, m = this.mirrorCam, t = this.look; m.position.set(c.position.x, -c.position.y, c.position.z); m.up.set(0, -1, 0); m.lookAt(t.x, -t.y, t.z); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse); m.updateMatrixWorld();
      this.mirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
      this.scene.traverse(o => { if (o.userData.flat) this.flat.includes(o) || this.flat.push(o); });
      for (const o of this.flat) o.visible = false; const auto = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; this.mirrorOn.value = 0;
      this.r.setRenderTarget(this.mirror); this.r.render(this.scene, m); this.r.setRenderTarget(null);
      this.r.shadowMap.autoUpdate = auto; for (const o of this.flat) o.visible = true; this.mirrorOn.value = wet;
    }
    pose(o, s, dt, running) {
      const u = o.userData, yaw = clamp(-s.vx / Math.max(12, s.v) * 1.15, -0.3, 0.3);
      u.yaw = mix(u.yaw || 0, yaw, Math.min(1, dt * 12)); u.pitch = mix(u.pitch || 0, s.pitch || 0, Math.min(1, dt * 7));
      o.position.set(s.x + (s.rage ? Math.sin(this.time * 47) * 0.05 : 0), running ? Math.abs(Math.sin(this.time * 9 + s.id)) * 0.03 : 0, s.z);
      if (u.trailer) { u.lag = mix(u.lag || 0, u.yaw, Math.min(1, dt * 3.2)); u.cab.rotation.y = u.yaw; u.cab.rotation.x = -u.pitch; u.trailer.rotation.y = u.lag * 0.75; u.trailer.rotation.z = (u.yaw - u.lag) * 0.35; }
      else { o.rotation.y = u.yaw; o.rotation.z = clamp(s.vx * 0.012, -0.08, 0.08); }
      if (u.brake) u.brake.visible = !!s.braking;
      const on = this.time * 2.6 % 1 < 0.55; u.blink[0].visible = on && (s.blink === -1 || s.blink === 2); u.blink[1].visible = on && s.blink > 0;
      if (u.blinkBack) for (const i of [0, 1]) u.blinkBack[i].visible = u.blink[i].visible;
    }
    camera(dt) {
      const p = this.sim.p, asp = this.w / this.h, eye = new T.Vector3(), at = new T.Vector3(); let fov = 42;
      if (this.mode === 'drive') {
        const W = this.half * 2 + 3.4, tan = Math.tan(21 * PI / 180), d = Math.max(60, W / (2 * tan * asp)), a = 43 * PI / 180;
        const fx = p.x * (asp > 1.1 ? 0.15 : 0.06), z = asp > 1.1 ? -6 : -4; // look further up the road on wide screens
        at.set(fx, 0, z); eye.set(fx, d * Math.sin(a), z + d * Math.cos(a)); if (this.sim.gas && !calm) fov = 43.5;
      } else {
        // Poster shot: low, ahead of the truck, looking back at it. Free area between the panels decides the framing.
        const wide = asp > 1.1, a = Math.sin(this.time * 0.12) * 0.12 + 0.62, d = wide ? 25 : clamp(18.5 / asp, 25, 44);
        at.set(p.x, wide ? 2.2 : 1.9, 0.6); eye.set(p.x + Math.sin(a) * d, wide ? 4.2 : 7, -Math.cos(a) * d);
      }
      if (this.snap) { this.eye.copy(eye); this.look.copy(at); this.snap = false; }
      const k = 1 - Math.exp(-dt * (this.mode === 'drive' ? 3.4 : 2.2)); this.eye.lerp(eye, k); this.look.lerp(at, k); this.fov = mix(this.fov, fov, k);
      this.shake *= Math.exp(-dt * 6); const q = this.shake;
      this.cam.position.copy(this.eye).add(new T.Vector3((Math.random() - 0.5) * q, (Math.random() - 0.5) * q, (Math.random() - 0.5) * q));
      this.cam.fov = this.fov; this.cam.lookAt(this.look);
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

// The rendering toolkit: surface material, procedural textures, sky, particles, and the final image pass
// (HDR, bloom, filmic tone mapping). Nothing here knows about the game.
(function () {
  const T = THREE, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

  // ---- one material for every model ----
  // Each vertex carries colour plus (roughness, metalness, glow), so paint, chrome, glass, rubber and lamps
  // can all live in a single merged mesh.
  const glowPower = { value: 1 };
  function surface(opts = {}) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, ...opts });
    m.onBeforeCompile = s => {
      s.uniforms.glowPower = glowPower;
      s.vertexShader = 'attribute vec3 surf; varying vec3 vSurf;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSurf = surf;');
      s.fragmentShader = 'varying vec3 vSurf; uniform float glowPower;\n' + s.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z * glowPower;');
    };
    return m;
  }

  // ---- noise and textures ----
  const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  function vnoise(x, y, per = 1e9) { // tileable value noise
    const xi = Math.floor(x), yi = Math.floor(y), f = t => t * t * (3 - 2 * t), w = v => ((v % per) + per) % per, u = f(x - xi), v = f(y - yi);
    return mix(mix(hash(w(xi), w(yi)), hash(w(xi + 1), w(yi)), u), mix(hash(w(xi), w(yi + 1)), hash(w(xi + 1), w(yi + 1)), u), v);
  }
  const fbm = (x, y, per, oct = 4) => { let a = 0.5, s = 0, k = 1; for (let i = 0; i < oct; i++) { s += a * vnoise(x * k, y * k, per * k); a *= 0.5; k *= 2; } return s; };
  const store = {}, once = (k, f) => store[k] || (store[k] = f());
  function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
  function tex(c, srgb, repeat = true) { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t; }
  function pixels(n, f) { return canvas(n, n, g => { const im = g.createImageData(n, n), d = im.data; for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) { const c = f(x, y); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] ?? 255; } g.putImageData(im, 0, 0); }); }
  function normalMap(key, n, height, strength) {
    return once('N' + key, () => { const h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = height(x / n, y / n);
      const at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
      return pixels(n, (x, y) => { const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = 1 / Math.hypot(dx, dy, 1); return [(dx * l * 0.5 + 0.5) * 255, (dy * l * 0.5 + 0.5) * 255, (l * 0.5 + 0.5) * 255]; }); });
  }
  const gravel = () => normalMap('gravel', 256, (u, v) => hash(Math.floor(u * 256), Math.floor(v * 256)) * 0.5 + fbm(u * 32, v * 32, 32, 3), 1.5);
  const lumps = () => normalMap('lumps', 256, (u, v) => fbm(u * 8, v * 8, 8, 5), 9);
  const mottled = () => once('mottled', () => pixels(256, (x, y) => { const u = x / 256, v = y / 256, a = fbm(u * 4, v * 4, 4, 5), b = fbm(u * 16 + 9, v * 16, 16, 3), k = clamp(150 + a * 110 + (b - 0.45) * 70 + hash(x, y) * 14, 0, 255); return [k, k * mix(0.94, 1.03, b), k * mix(0.86, 1, a)]; }));

  // Asphalt with lane markings, wheel-worn bands, patches, sealed cracks and (when wet) puddles.
  const ROADLEN = 48;
  function road(lanes, laneW, width, wet, base) {
    const W = lanes > 4 ? 2048 : 1024, H = 1024, sx = W / width, sy = H / ROADLEN, X = x => (x + width / 2) * sx, half = lanes * laneW / 2;
    let seed = lanes * 17 + 3; const rnd = () => hash(seed++, 7.7);
    const wrapY = (g, y, h, f) => { f(y); if (y + h > H) f(y - H); if (y < 0) f(y + H); };
    const cracks = [], patches = [], pools = [];
    for (let i = 0; i < lanes * 2; i++) { const p = [[rnd() * W, rnd() * H * 0.7]]; for (let j = 0; j < 9; j++) p.push([p[j][0] + (rnd() - 0.5) * 60, p[j][1] + 8 + rnd() * 24]); cracks.push(p); }
    for (let i = 0; i < lanes - 1; i++) patches.push([X(-half + laneW * Math.floor(rnd() * lanes)) + 6, rnd() * H * 0.75, laneW * sx * (0.5 + rnd() * 0.45), 60 + rnd() * 160, rnd()]);
    for (let i = 0; i < lanes * 6; i++) pools.push([rnd() * W, rnd() * H, 30 + rnd() * 90, 20 + rnd() * 110]);
    const marks = (g, col) => {
      g.fillStyle = col[0]; g.fillRect(X(-half - 0.2), 0, 0.2 * sx, H); g.fillStyle = col[1]; g.fillRect(X(half), 0, 0.2 * sx, H);
      for (let i = 1; i < lanes; i++) for (let k = 0; k < 4; k++) g.fillRect(X(-half + i * laneW) - 0.09 * sx, (k * 12 + 3.7) * sy, 0.18 * sx, 4.6 * sy);
    };
    const color = canvas(W, H, g => {
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      g.globalAlpha = 0.35; g.globalCompositeOperation = 'multiply'; g.drawImage(mottled(), 0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      for (let i = 0; i < lanes; i++) for (const o of [-0.85, 0.85]) { const c = X(-half + (i + 0.5) * laneW + o), w = 0.62 * sx, q = g.createLinearGradient(c - w, 0, c + w, 0); q.addColorStop(0, 'rgba(18,17,20,0)'); q.addColorStop(0.5, 'rgba(18,17,20,.3)'); q.addColorStop(1, 'rgba(18,17,20,0)'); g.fillStyle = q; g.fillRect(c - w, 0, w * 2, H); }
      for (const [x, y, w, h, r] of patches) { g.fillStyle = r < 0.5 ? 'rgba(22,21,25,.4)' : 'rgba(200,197,200,.09)'; wrapY(g, y, h, q => g.fillRect(x, q, w, h)); }
      g.lineJoin = 'round'; for (const p of cracks) { g.strokeStyle = 'rgba(12,11,14,.6)'; g.lineWidth = 2.5; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
      marks(g, ['#e8b32a', '#f3f1ea']);
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(70,68,72,${rnd() * 0.6})`; const l = Math.floor(rnd() * (lanes + 1)); g.fillRect(X(-half + l * laneW) + (rnd() - 0.5) * 0.4 * sx, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 5); } // worn paint
      g.fillStyle = 'rgba(10,10,12,.35)'; for (const s of [-1, 1]) for (let k = 0; k < 64; k++) g.fillRect(X(s * (half + 0.75)) - 0.35 * sx, k * H / 64, 0.7 * sx, H / 128); // rumble strip
    });
    const rough = canvas(W, H, g => {
      g.fillStyle = `rgb(0,${wet ? 112 : 205},0)`; g.fillRect(0, 0, W, H);
      for (let i = 0; i < lanes; i++) for (const o of [-0.85, 0.85]) { const c = X(-half + (i + 0.5) * laneW + o), w = 0.75 * sx, q = g.createLinearGradient(c - w, 0, c + w, 0), k = wet ? '0,70,0' : '0,150,0'; q.addColorStop(0, `rgba(${k},0)`); q.addColorStop(0.5, `rgba(${k},.5)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(c - w, 0, w * 2, H); }
      if (wet) for (const [x, y, a, b] of pools) wrapY(g, y - b, b * 2, q => { g.save(); g.translate(x, q + b); g.scale(a, b); const r = g.createRadialGradient(0, 0, 0.3, 0, 0, 1); r.addColorStop(0, 'rgba(0,14,0,1)'); r.addColorStop(1, 'rgba(0,14,0,0)'); g.fillStyle = r; g.fillRect(-1, -1, 2, 2); g.restore(); });
      marks(g, ['rgba(0,120,0,.8)', 'rgba(0,120,0,.8)']);
    });
    return { color: tex(color, true), rough: tex(rough, false) };
  }
  const blob = () => once('blob', () => tex(canvas(64, 128, (g, w, h) => { g.translate(32, 64); g.scale(32, 64); const r = g.createRadialGradient(0, 0, 0.45, 0, 0, 1); r.addColorStop(0, 'rgba(0,0,0,.72)'); r.addColorStop(0.55, 'rgba(0,0,0,.34)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(-1, -1, 2, 2); }), true, false));
  const beam = () => once('beam', () => tex(pixels(128, (x, y) => { // two headlight lobes, brightest close in
    const u = (x / 127 - 0.5) * 2, v = 1 - y / 127, w = 0.16 + v * 0.55; let a = 0; for (const s of [-0.17, 0.17]) a += Math.exp(-(((u - s * (1 + v)) / w) ** 2) * 2.2); a *= Math.pow(1 - v, 1.5) * clamp(v * 14, 0, 1) * clamp((1 - Math.abs(u)) * 4, 0, 1); return [255, 238, 205, clamp(a * 78, 0, 255)]; }), true, false));
  const pool = () => once('pool', () => tex(canvas(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,214,150,.75)'); r.addColorStop(0.5, 'rgba(255,200,130,.25)'); r.addColorStop(1, 'rgba(255,190,120,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }), true, false));
  const puff = () => once('puff', () => tex(pixels(64, (x, y) => { const u = x / 32 - 1, v = y / 32 - 1, d = Math.hypot(u, v), n = fbm(x / 9, y / 9, 1e9, 4); return [255, 255, 255, clamp((1 - d) * 1.5 * (0.35 + n * 1.2) - 0.08, 0, 1) * 255]; }), false, false));

  // ---- sky ----
  function sky(e, sun) {
    const g = new T.Color(e.ground);
    return new T.Mesh(new T.SphereGeometry(700, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { a: { value: new T.Color(e.sky) }, b: { value: new T.Color(e.top) }, g: { value: g }, s: { value: sun }, sc: { value: new T.Color(e.sun) }, cl: { value: e.cloud ?? 0.7 }, gain: { value: e.skyGain ?? 1 }, disc: { value: e.night ? 0 : 1 } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 p; uniform vec3 a,b,g,s,sc; uniform float cl,gain,disc;
        float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 q){ float v=0.,k=.5; for(int i=0;i<5;i++){ v+=k*n(q); q=q*2.03+3.1; k*=.5; } return v; }
        void main(){ vec3 d=normalize(p); float y=d.y, u=max(dot(d,s),0.);
          vec3 c=mix(a,b,pow(smoothstep(0.,.62,y),.65));
          c+=sc*(pow(u,6.)*.22+pow(u,90.)*.7*disc);
          if(y>0.){ vec2 q=d.xz/(y+.22)*1.7; float f=fb(q), k=smoothstep(.46,.78,f)*smoothstep(.03,.22,y)*cl; float lit=clamp((f-fb(q+s.xz*.16))*3.+.62,.25,1.3); c=mix(c,mix(b*.75,a*.45+sc*.75,lit),k); }
          c+=sc*smoothstep(.9992,.9996,u)*9.*disc;
          c=mix(c,g*.55*(a+.25),smoothstep(0.,-.06,y));
          gl_FragColor=vec4(c*gain,1.); }` }));
  }

  // ---- particles ----
  class Smoke { // soft billboards, one draw call
    constructor(n) {
      this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ life: 0 }));
      const g = this.g = new T.BufferGeometry(); for (const [k, s] of [['position', 3], ['tint', 4], ['size', 2]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * s), s).setUsage(T.DynamicDrawUsage));
      this.m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: puff() }, px: { value: 600 } },
        vertexShader: 'attribute vec4 tint; attribute vec2 size; varying vec4 vT; varying float r; uniform float px; void main(){ vT=tint; r=size.y; vec4 q=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*q; gl_PointSize=min(512.,size.x*px/-q.z); }',
        fragmentShader: 'uniform sampler2D map; varying vec4 vT; varying float r; void main(){ vec2 u=gl_PointCoord-.5; float c=cos(r),s=sin(r); float a=texture2D(map,mat2(c,-s,s,c)*u*1.0+.5).a*vT.a; if(a<.004) discard; gl_FragColor=vec4(vT.rgb,a); }' }));
      this.m.frustumCulled = false; this.m.renderOrder = 5; this.c = new T.Color();
    }
    add(x, y, z, color, o = {}) {
      const q = this.p[this.i = (this.i + 1) % this.n]; this.c.set(color);
      Object.assign(q, { x, y, z, vx: 0, vy: 1, vz: 0, s0: 0.5, s1: 2.5, a: 0.5, life: 1, drag: 1.2, gain: 1, rot: Math.random() * 6.28, spin: Math.random() - 0.5 }, o); q.max = q.life; q.r = this.c.r * q.gain; q.gr = this.c.g * q.gain; q.b = this.c.b * q.gain;
    }
    step(dt) {
      const { position, tint, size } = this.g.attributes;
      this.p.forEach((q, i) => {
        if (q.life > 0) { q.life -= dt; const d = Math.exp(-q.drag * dt); q.vx *= d; q.vy *= d; q.x += q.vx * dt; q.y = Math.max(0.1, q.y + q.vy * dt); q.z += q.vz * dt; q.rot += q.spin * dt; }
        const k = Math.max(0, q.life) / (q.max || 1), on = q.life > 0; position.setXYZ(i, q.x || 0, q.y || 0, q.z || 0); tint.setXYZW(i, q.r || 0, q.gr || 0, q.b || 0, on ? q.a * k * Math.min(1, (1 - k) * 9) : 0); size.setXY(i, on ? mix(q.s1, q.s0, k * k) : 0, q.rot || 0);
      });
      position.needsUpdate = tint.needsUpdate = size.needsUpdate = true;
    }
  }
  class Sparks { // hot streaks that bounce
    constructor(n) {
      this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ life: 0 })); const g = this.g = new T.BufferGeometry();
      for (const k of ['position', 'color']) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * 6), 3).setUsage(T.DynamicDrawUsage));
      this.m = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); this.m.frustumCulled = false; this.m.renderOrder = 6;
    }
    burst(x, y, z, n, vx, vz) { while (n--) { const q = this.p[this.i = (this.i + 1) % this.n], a = Math.random() * 6.28, r = 4 + Math.random() * 15; Object.assign(q, { x, y, z, vx: vx + Math.cos(a) * r, vy: 2 + Math.random() * 11, vz: vz + Math.sin(a) * r, life: 0.35 + Math.random() * 0.6 }); q.max = q.life; } }
    step(dt) {
      const P = this.g.attributes.position, C = this.g.attributes.color;
      this.p.forEach((q, i) => { let k = 0; if (q.life > 0) { q.life -= dt; q.vy -= 26 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.05) { q.y = 0.05; q.vy *= -0.45; } k = Math.max(0, q.life / q.max); }
        P.setXYZ(i * 2, q.x || 0, q.y || 0, q.z || 0); P.setXYZ(i * 2 + 1, (q.x || 0) - (q.vx || 0) * 0.035, (q.y || 0) - (q.vy || 0) * 0.035, (q.z || 0) - (q.vz || 0) * 0.035); C.setXYZ(i * 2, 14 * k, 7 * k * k, 2 * k * k * k); C.setXYZ(i * 2 + 1, 2 * k, 0.5 * k, 0); });
      P.needsUpdate = C.needsUpdate = true;
    }
  }
  function rain(n) {
    const g = new T.BufferGeometry(), p = new Float32Array(n * 6), c = new Float32Array(n * 6); g.setAttribute('position', new T.BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('color', new T.BufferAttribute(c, 3));
    for (let i = 0; i < n; i++) { p[i * 6] = p[i * 6 + 3] = (Math.random() - 0.5) * 80; p[i * 6 + 1] = Math.random() * 38; p[i * 6 + 2] = 30 - Math.random() * 105; const k = 0.1 + Math.random() * 0.3; c.set([k * 0.7, k * 0.85, k, 0, 0, 0], i * 6); }
    const m = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); m.frustumCulled = false;
    m.userData.step = (dt, v) => { for (let i = 0; i < n * 6; i += 6) { p[i + 1] -= 46 * dt; p[i + 2] += v * 0.45 * dt; if (p[i + 1] < 0) p[i + 1] += 38; if (p[i + 2] > 30) p[i + 2] -= 105; p[i + 4] = p[i + 1] + 1.3; p[i + 5] = p[i + 2] - v * 0.012 - 0.1; } g.attributes.position.needsUpdate = true; };
    return m;
  }

  // ---- final image ----
  class Post {
    constructor(r) {
      this.r = r; this.ok = r.capabilities.isWebGL2 && !!(r.extensions.get('EXT_color_buffer_float') || r.extensions.get('EXT_color_buffer_half_float'));
      this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new T.Mesh(new T.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
      const V = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', M = (f, un) => new T.ShaderMaterial({ vertexShader: V, fragmentShader: 'varying vec2 u;\n' + f, uniforms: un, depthTest: false, depthWrite: false });
      this.down = M('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,u).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1., (i==0||i==2)?-1.:1.); c+=texture2D(t,u+o*px).rgb*2.; c+=texture2D(t,u+vec2(o.x,0.)*px*(i==0||i==2?1.8:0.)+vec2(0.,o.y)*px*(i==0||i==2?0.:1.8)).rgb; } gl_FragColor=vec4(min(c/16.,vec3(40.)),1.); }', { t: { value: null }, px: { value: new T.Vector2() } });
      this.up = M('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,u).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1., (i==0||i==2)?-1.:1.); c+=texture2D(t,u+o*px).rgb; c+=texture2D(t,u+(i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.))*px).rgb*2.; } gl_FragColor=vec4(c/16.,1.); }', { t: { value: null }, px: { value: new T.Vector2() } });
      this.up.blending = T.AdditiveBlending; this.up.transparent = true;
      this.final = M(`uniform sampler2D t,b,soft; uniform float bloom,expo,sat,dof,time,vig; uniform vec3 tint;
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
        void main(){ vec3 c=texture2D(t,u).rgb; float k=dof*(smoothstep(.70,1.,u.y)*.9+smoothstep(.12,0.,u.y)*.35); c=mix(c,texture2D(soft,u).rgb,k);
          c+=texture2D(b,u).rgb*bloom; vec2 q=u-.5; c*=1.-dot(q,q)*vig; c=aces(c*expo);
          float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat); c=mix(c,c*tint,.6);
          c=pow(c,vec3(1./2.2)); c+=(fract(sin(dot(u+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.014; gl_FragColor=vec4(c,1.); }`,
        { t: { value: null }, b: { value: null }, soft: { value: null }, bloom: { value: 0.05 }, expo: { value: 1 }, sat: { value: 1.1 }, dof: { value: 0 }, time: { value: 0 }, vig: { value: 0.55 }, tint: { value: new T.Color(1, 1, 1) } });
    }
    size(w, h, samples) {
      this.dispose(); if (!this.ok) return; const o = { type: T.HalfFloatType, depthBuffer: false };
      this.hdr = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples }); this.mips = [];
      for (let i = 0; i < 6 && Math.min(w, h) > 8; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.mips.push([new T.WebGLRenderTarget(w, h, o), new T.WebGLRenderTarget(w, h, o)]); }
    }
    dispose() { this.hdr?.dispose(); this.mips?.flat().forEach(m => m.dispose()); }
    pass(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.quad, this.cam); }
    render(scene, cam, dt) {
      const r = this.r, f = this.final.uniforms;
      if (!this.ok) { r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = f.expo.value; r.render(scene, cam); return; }
      r.setRenderTarget(this.hdr); r.render(scene, cam); const auto = r.autoClear; let src = this.hdr;
      for (const [d] of this.mips) { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.pass(this.down, d); src = d; }
      // Each upsample adds the wider blur onto the next sharper level.
      r.autoClear = false; let last = this.mips[this.mips.length - 1][0];
      for (let i = this.mips.length - 2; i >= 1; i--) { const to = this.mips[i][0]; this.up.uniforms.t.value = last.texture; this.up.uniforms.px.value.set(1 / last.width, 1 / last.height); this.pass(this.up, to); last = to; }
      r.autoClear = auto; f.t.value = this.hdr.texture; f.b.value = last.texture; f.soft.value = this.mips[0][0].texture; f.time.value = (f.time.value + dt) % 10; this.pass(this.final, null);
    }
  }

  window.GFX = { surface, glowPower, vnoise, fbm, hash, tex, canvas, road, ROADLEN, blob, beam, pool, gravel, lumps, mottled, sky, Smoke, Sparks, rain, Post, once, mix, clamp };
})();

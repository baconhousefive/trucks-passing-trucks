// Vehicles, cargo and roadside things, built in code from lofted curves, rounded boxes and cylinders.
// Each model becomes one merged mesh; every vertex carries its own colour and surface (see gfx.js), so a
// full highway stays cheap to draw. Forward is -z. Vehicles are centred on the origin, wheels at y = 0.
(function () {
  const T = THREE, { mix, clamp, vnoise, hash } = GFX;
  const paint = GFX.surface(), PI = Math.PI;
  // roughness, metalness, glow
  const SURF = { paint: [0.26, 0.28, 0], satin: [0.5, 0.05, 0], matte: [0.9, 0, 0], chrome: [0.13, 1, 0], steel: [0.38, 0.85, 0], glass: [0.06, 0.55, 0], rubber: [0.82, 0, 0], lamp: [0.3, 0, 3.2], tail: [0.3, 0, 1.5], window: [0.4, 0, 1.6] };

  class Kit {
    constructor() { this.pos = []; this.nor = []; this.col = []; this.srf = []; this.s = SURF.matte; }
    m(name) { this.s = SURF[name]; return this; }
    add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, flat) {
      g = g.index ? g.toNonIndexed() : g;
      if (rx || ry || rz) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)));
      if (flat) g.computeVertexNormals();
      const c = new T.Color(color), p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 3) { this.pos.push(p[i] + x, p[i + 1] + y, p[i + 2] + z); this.nor.push(n[i], n[i + 1], n[i + 2]); this.col.push(c.r, c.g, c.b); this.srf.push(...this.s); }
      return this;
    }
    // Box with softened edges. y is the bottom. o.r edge radius, o.w / o.l shrink the top, o.dz slides it.
    box(color, x, y, z, w, h, l, o = {}) {
      const thin = !o.fine && Math.min(w, h, l) < 0.17; // bevels nobody could see cost a lot of triangles
      const r = thin ? 0 : Math.min(o.r ?? 0.05, w * 0.45, h * 0.45, l * 0.45), sg = thin ? 1 : 3, g = new T.BoxGeometry(1, 1, 1, sg, sg, sg), p = g.attributes.position, n = g.attributes.normal, half = [w / 2, h / 2, l / 2];
      const v = new T.Vector3(), q = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        const a = [p.getX(i), p.getY(i), p.getZ(i)].map((t, k) => Math.abs(t) > 0.4 ? Math.sign(t) * half[k] : Math.sign(t) * (half[k] - r));
        v.set(...a); q.set(...a.map((t, k) => clamp(t, -(half[k] - r), half[k] - r))); const d = v.clone().sub(q).normalize(); q.addScaledVector(d, r); if (!thin) n.setXYZ(i, d.x, d.y, d.z);
        if (o.w !== undefined || o.l !== undefined || o.dz) { const t = q.y / h + 0.5; q.x *= mix(1, o.w ?? 1, t); q.z = q.z * mix(1, o.l ?? 1, t) + (o.dz || 0) * t; }
        p.setXYZ(i, q.x, q.y, q.z);
      }
      return this.add(g, color, x, y + h / 2, z, o.rx, o.ry, o.rz);
    }
    cyl(color, x, y, z, r, h, o = {}) { return this.add(new T.CylinderGeometry(o.top ?? r, r, h, r < 0.12 ? Math.min(o.n || 8, 8) : o.n || 14, o.seg || 1), color, x, y + h / 2, z, o.rx, o.ry, o.rz); }
    ball(color, x, y, z, r, d = 2, sy = 1) { return this.add(smooth(new T.IcosahedronGeometry(r, d)).scale(1, sy, 1), color, x, y, z); }
    ring(color, x, y, z, r, t, o = {}) { return this.add(new T.TorusGeometry(r, t, o.k || 8, o.n || 20, o.arc || PI * 2), color, x, y, z, o.rx, o.ry, o.rz); }
    beam(color, a, b, t, w = t) { const A = new T.Vector3(...a), B = new T.Vector3(...b), g = new T.BoxGeometry(w, t, A.distanceTo(B)); g.applyMatrix4(new T.Matrix4().lookAt(A, B, new T.Vector3(0, 1, 0))); return this.add(g, color, ...A.add(B).multiplyScalar(0.5).toArray()); }
    // Curved body: superellipse sections [z, bottom, top, width] joined by a smooth curve.
    // o.e squareness of the section, o.t how much the top narrows, o.x sideways offset.
    loft(color, sec, o = {}) {
      const e = 2 / (o.e || 3.4), N = o.n || 28, S = o.s || 3, rows = [], P = [], I = [];
      for (let i = 0; i < sec.length - 1; i++) for (let k = 0; k < S; k++) { const u = k / S, a = sec[Math.max(0, i - 1)], b = sec[i], c = sec[i + 1], d = sec[Math.min(sec.length - 1, i + 2)];
        rows.push(b.map((_, j) => { const v = 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u ** 3); return clamp(v, Math.min(b[j], c[j]), Math.max(b[j], c[j])); })); }
      rows.push(sec[sec.length - 1]);
      const sp = (v) => Math.sign(v) * Math.abs(v) ** e;
      for (const [z, y0, y1, w] of rows) for (let k = 0; k < N; k++) { const a = (k + 0.5) / N * PI * 2, sy = sp(Math.sin(a)); P.push((o.x || 0) + sp(Math.cos(a)) * w / 2 * mix(1, o.t ?? 1, (sy + 1) / 2), (y0 + y1) / 2 + sy * (y1 - y0) / 2, z); }
      for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + (k + 1) % N; I.push(a, b, a + N, b, b + N, a + N); }
      for (const [r, f] of [[0, 1], [rows.length - 1, 0]]) { const c = P.length / 3, [z, y0, y1] = rows[r]; P.push(o.x || 0, (y0 + y1) / 2, z); for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + (k + 1) % N; f ? I.push(c, b, a) : I.push(c, a, b); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
      return this.add(g, color);
    }
    wheel(x, z, r = 0.5, w = 0.4, rim = 0xd7dade) {
      const s = Math.sign(x) || 1; this.m('rubber'); this.cyl(0x17161a, x, r - w / 2, z, r, w, { rz: PI / 2, n: 22 }); this.ring(0x1c1b20, x + s * w * 0.42, r, z, r * 0.84, r * 0.15, { ry: PI / 2, n: 22, k: 6 });
      this.m('steel'); this.cyl(rim, x + s * w * 0.12, r - w * 0.42, z, r * 0.62, w * 0.84, { rz: PI / 2, n: 18 }); this.m('matte'); this.cyl(0x26262b, x + s * w * 0.15, r - w * 0.42, z, r * 0.5, w * 0.84, { rz: PI / 2, n: 14 });
      this.m('steel'); for (let i = 0; i < 5; i++) this.box(rim, x + s * w * 0.55, r - r * 0.52, z, 0.05, r * 1.04, r * 0.16, { r: 0.02, rx: i * PI / 5 }); return this.cyl(rim, x + s * w * 0.3, r - w * 0.35, z, r * 0.16, w * 0.7, { rz: PI / 2, n: 8 });
    }
    wheels(zs, half, r, w, rim) { for (const z of zs) { this.wheel(-half, z, r, w, rim); this.wheel(half, z, r, w, rim); } return this; }
    // fn(color, x, y, z, normalY) runs on every vertex: noise, snow caps, ground shade.
    shade(fn) { const c = new T.Color(); for (let i = 0; i < this.pos.length; i += 3) { c.setRGB(this.col[i], this.col[i + 1], this.col[i + 2]); fn(c, this.pos[i], this.pos[i + 1], this.pos[i + 2], this.nor[i + 1]); this.col[i] = c.r; this.col[i + 1] = c.g; this.col[i + 2] = c.b; } return this; }
    grime() { let i = 0; return this.shade((c, x, y, z, ny) => { if (this.srf[i * 3 + 2] === 0) c.multiplyScalar(mix(0.42, 1, clamp((y + 0.1) / 0.85, 0, 1)) * (ny < -0.5 ? 0.4 : 1)); i++; }); } // darker low down, where light struggles to reach
    geo() {
      const g = new T.BufferGeometry();
      for (const [k, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col], ['surf', this.srf]]) g.setAttribute(k, new T.Float32BufferAttribute(a, 3));
      return g;
    }
  }
  function smooth(g) { const p = g.attributes.position, n = g.attributes.normal, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; }
  const cache = {};
  const memo = (key, make) => cache[key] || (cache[key] = make());
  function mesh(key, build, plain) {
    const m = new T.Mesh(memo(key, () => { const k = new Kit(); build(k); if (!plain) k.grime(); return k.geo(); }), paint);
    m.castShadow = true; m.receiveShadow = true; return m;
  }
  function lampMesh(key, build) { const m = new T.Mesh(memo(key, () => { const k = new Kit().m('lamp'); build(k); return k.geo(); }), paint); m.visible = false; return m; }

  // ---- lettering ----
  const FONT = '900 %px Overpass, "Arial Black", sans-serif';
  function label(lines, w, h, bg, fg, opt = {}) {
    return memo('L' + lines + w + h + bg + fg, () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (opt.border) { g.strokeStyle = fg; g.lineWidth = h * 0.03; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9); }
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      const each = h * 0.84 / lines.length;
      lines.forEach((s, i) => {
        let px = each * 0.82; g.font = FONT.replace('%', px);
        px *= Math.min(1, w * 0.9 / g.measureText(s).width); g.font = FONT.replace('%', px);
        g.fillText(s, w / 2, h * 0.08 + each * (i + 0.55));
      });
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
      return new T.MeshStandardMaterial({ map: t, roughness: opt.border ? 0.6 : 0.42, metalness: 0.05 });
    });
  }
  function plane(w, h, mat) { return new T.Mesh(memo('P' + w + 'x' + h, () => new T.PlaneGeometry(w, h)), mat); }

  const FLEET = [
    ['MILD HASTE', '#2f6f8f', '#ffffff'], ['EVENTUAL FREIGHT', '#e9e4d6', '#5b2a4a'], ['58 AND PROUD', '#f0c33c', '#2a2118'],
    ['SNAIL & SONS', '#7d9a4e', '#ffffff'], ['PROBABLY TUESDAY', '#e6e8ea', '#1f4e8c'], ['GRAVEL DIRECT', '#7a6a5d', '#ffffff'],
    ['UPHILL BOTH WAYS', '#8f4a63', '#ffffff'], ['NO RUSH LOGISTICS', '#4a5a8a', '#ffe9a8'], ['BEIGE TRANSPORT', '#d3bf9c', '#5a4632'],
    ['STILL GOING', '#3d8f86', '#ffffff']
  ];
  const CABS = [0x1f5f9e, 0xeeece6, 0x2f6b45, 0x7a2f55, 0xe0a81e, 0x3d4854];
  const CARS = [0xf0eeea, 0x1c5fae, 0x8d969e, 0x1e252c, 0x2f8a80, 0xd08a1c, 0x6d3a8a, 0xc2ccd4];
  const GLASS = 0x10181f, CHROME = 0xe6e9ec, DARK = 0x1c1b20, STEEL = 0xa9afb5;

  function shadowBlob(len, wid) { const m = new T.Mesh(memo('sb' + len + wid, () => new T.PlaneGeometry(wid + 1.5, len + 1.6)), GFX.once('blobm', () => new T.MeshBasicMaterial({ map: GFX.blob(), transparent: true, depthWrite: false }))); m.rotation.x = -PI / 2; m.position.y = 0.035; m.renderOrder = 1; return m; }

  // ---- tractors ----
  function chassis(k) {
    k.m('satin'); for (const s of [-1, 1]) k.box(DARK, s * 0.42, 0.62, 0.7, 0.16, 0.3, 6);
    k.box(DARK, 0, 0.95, 2.6, 1.05, 0.12, 1.5); k.m('steel').cyl(0x55585e, 0, 1.07, 2.6, 0.5, 0.07, { n: 18 });
    for (const s of [-1, 1]) for (const z of [2.2, 3.25]) { k.m('satin'); k.ring(DARK, s * 1.02, 0.55, z, 0.66, 0.035, { ry: PI / 2, arc: PI, n: 14 }); }
    k.m('rubber'); for (const s of [-1, 1]) k.box(0x17161a, s * 1.02, 0.18, 3.95, 0.6, 0.62, 0.04);
  }
  function stacks(k, z) {
    for (const s of [-1, 1]) { k.m('chrome'); k.cyl(CHROME, s * 1.24, 1, z, 0.1, 2.9, { n: 14 }); k.cyl(CHROME, s * 1.24, 1.35, z, 0.17, 1.35, { n: 16 }); k.cyl(CHROME, s * 1.24, 3.85, z + 0.06, 0.1, 0.3, { n: 14, rx: 0.5 });
      k.m('satin'); for (let i = 0; i < 6; i++) k.box(0x3a3c42, s * 1.36, 1.5 + i * 0.19, z, 0.1, 0.07, 0.17, { r: 0.02 }); }
  }
  function conventional(k, color, trim) {
    chassis(k);
    k.m('paint'); k.loft(color, [[-3.02, 0.92, 1.72, 1.36], [-2.9, 0.84, 1.88, 1.5], [-2.2, 0.82, 2.0, 1.62], [-1.4, 0.82, 2.12, 1.84], [-0.85, 0.82, 2.22, 2.1]], { e: 5, t: 0.84 });
    k.loft(color, [[-1.05, 0.78, 2.16, 2.2], [-0.8, 0.74, 2.22, 2.42], [0.6, 0.74, 2.24, 2.46], [0.72, 0.76, 2.2, 2.4]], { e: 8 });                 // cab
    k.loft(color, [[-0.5, 2.7, 2.98, 1.9], [-0.25, 2.66, 3.1, 2.16], [0.65, 2.66, 3.16, 2.24]], { e: 5 });                                        // roof
    k.loft(color, [[0.6, 0.78, 3.12, 2.4], [0.72, 0.74, 3.3, 2.48], [1.2, 0.74, 3.5, 2.5], [1.95, 0.74, 3.56, 2.48], [2.08, 0.8, 3.48, 2.38]], { e: 9 }); // sleeper
    k.m('glass'); k.loft(GLASS, [[-1.02, 2.0, 2.2, 2.0], [-0.55, 2.0, 2.86, 2.16], [0.1, 2.0, 2.9, 2.26], [0.62, 2.0, 2.9, 2.28]], { e: 7, t: 0.95 });
    k.m('paint'); for (const s of [-1, 1]) { k.beam(color, [s * 0.98, 2.14, -1.0], [s * 1.0, 2.86, -0.5], 0.09); k.box(color, s * 1.13, 2.1, 0.42, 0.08, 0.75, 0.24, { r: 0.03 });
      k.ring(color, s * 1.02, 0.5, -2.02, 0.7, 0.16, { ry: PI / 2, arc: PI, n: 22, k: 10 }); k.loft(color, [[-2.82, 0.62, 0.9, 0.34], [-2.6, 0.6, 1.12, 0.46], [-2.3, 0.86, 1.22, 0.46]], { x: s * 1.0, e: 4 }); k.box(color, s * 1.08, 0.62, -1.05, 0.36, 0.42, 0.9, { r: 0.1 }); }
    k.m('paint'); k.box(trim, 0, 1.42, 0.55, 2.5, 0.2, 2.9, { r: 0.02 }); k.box(trim, 0, 1.3, 0.55, 2.49, 0.05, 2.9, { r: 0.01 }); k.loft(trim, [[-2.92, 1.8, 1.9, 0.3], [-1.8, 1.96, 2.075, 0.36], [-0.95, 2.1, 2.24, 0.42]], { e: 6 });
    k.m('chrome'); k.box(CHROME, 0, 0.84, -3.04, 1.24, 1.0, 0.1, { r: 0.05 }); k.m('matte').box(0x0c0c0f, 0, 0.92, -3.08, 1.06, 0.84, 0.05); k.m('chrome'); for (let i = -4; i <= 4; i++) k.box(CHROME, i * 0.122, 0.92, -3.115, 0.045, 0.84, 0.05, { r: 0.015 });
    k.loft(CHROME, [[-3.42, 0.4, 0.72, 1.9], [-3.3, 0.34, 0.8, 2.44], [-3.0, 0.36, 0.8, 2.56]], { e: 6 }); k.cyl(CHROME, 0, 1.86, -2.98, 0.05, 0.16);
    k.box(CHROME, 0, 2.84, -0.68, 2.1, 0.07, 0.36, { r: 0.03, rx: 0.35 });
    stacks(k, 0.62);
    for (const s of [-1, 1]) { k.m('chrome'); k.cyl(CHROME, s * 1.12, 0.35, 0.35, 0.37, 1.5, { rx: PI / 2, n: 22 }); k.m('steel'); for (const z of [-0.05, 0.75]) k.ring(0x5b5f66, s * 1.12, 1.1 - 0.0, z, 0.375, 0.025, { n: 20 });
      k.m('chrome'); k.cyl(CHROME, s * 1.18, 1.25, -1.32, 0.19, 0.8, { n: 16 }); k.ball(CHROME, s * 1.18, 2.06, -1.32, 0.19, 2, 0.5); k.box(CHROME, s * 1.24, 0.7, -0.35, 0.3, 0.07, 0.75);
      k.box(CHROME, s * 1.47, 1.95, -0.86, 0.2, 0.62, 0.1, { r: 0.05 }); k.beam(STEEL, [s * 1.15, 2.1, -0.75], [s * 1.45, 2.05, -0.86], 0.035); k.beam(STEEL, [s * 1.15, 2.6, -0.65], [s * 1.45, 2.5, -0.86], 0.035);
      k.cyl(CHROME, s * 0.55, 3.0, -0.2, 0.05, 0.62, { rx: PI / 2, top: 0.09 });
      k.m('chrome'); k.box(CHROME, s * 0.99, 0.84, -2.92, 0.46, 0.34, 0.2, { r: 0.08 }); k.m('lamp'); k.box(0xfff0cf, s * 0.99, 0.89, -3.0, 0.36, 0.23, 0.1, { r: 0.05 }); k.box(0xffa030, s * 1.21, 0.9, -2.86, 0.07, 0.2, 0.16); }
    for (let i = -2; i <= 2; i++) k.box(0xffa838, i * 0.42, 3.1, -0.3, 0.15, 0.08, 0.13, { r: 0.03 });
    k.wheels([-2.02], 1.04, 0.52, 0.34, CHROME); k.wheels([2.2, 3.25], 1.0, 0.52, 0.56, CHROME);
  }
  function cabover(k, color, trim) {
    chassis(k);
    k.m('paint'); k.loft(color, [[-3.1, 0.62, 2.0, 2.2], [-3.0, 0.5, 2.9, 2.42], [-2.6, 0.5, 3.3, 2.5], [-1.4, 0.55, 3.62, 2.5], [-0.35, 0.6, 3.7, 2.48], [-0.2, 0.7, 3.6, 2.36]], { e: 7, t: 0.94 });
    k.m('glass'); k.loft(GLASS, [[-3.16, 1.72, 2.1, 2.1], [-3.0, 1.7, 2.75, 2.36], [-2.6, 1.74, 2.82, 2.54], [-1.95, 1.78, 2.76, 2.54]], { e: 7, t: 0.94 });
    k.m('satin'); k.box(DARK, 0, 0.7, -3.1, 1.9, 0.8, 0.1); for (let i = 0; i < 4; i++) k.box(0x3c3f46, 0, 0.8 + i * 0.17, -3.16, 1.8, 0.06, 0.05); k.m('paint'); k.box(trim, 0, 1.56, -3.1, 2.1, 0.1, 0.1); k.loft(color, [[-3.24, 0.36, 0.62, 2.1], [-3.0, 0.3, 0.7, 2.5], [-2.7, 0.32, 0.7, 2.52]], { e: 5 }); k.box(trim, 0, 1.2, -1.2, 2.52, 0.14, 1.7, { r: 0.02 });
    for (const s of [-1, 1]) { k.m('satin'); k.box(DARK, s * 1.42, 1.9, -3.0, 0.16, 0.8, 0.22, { r: 0.06 }); k.ring(DARK, s * 1.12, 0.52, -1.9, 0.64, 0.09, { ry: PI / 2, arc: PI, n: 18 }); k.m('steel'); k.cyl(STEEL, s * 1.05, 0.3, 0.75, 0.38, 1.4, { rx: PI / 2, n: 20 });
      k.m('lamp'); k.box(0xf4f6ff, s * 0.92, 0.5, -3.16, 0.46, 0.15, 0.14, { r: 0.05 }); k.box(0xffa030, s * 1.18, 0.52, -3.02, 0.12, 0.12, 0.2); }
    for (const x of [-0.8, 0.8]) k.box(0xffa838, x, 3.42, -2.5, 0.18, 0.07, 0.12); k.wheels([-1.9], 1.06, 0.52, 0.34); k.wheels([2.2, 3.25], 1.0, 0.52, 0.56);
  }
  function tractor(color, trim, euro) { const g = new T.Group(); g.add(mesh((euro ? 'euro' : 'conv') + color, k => (euro ? cabover : conventional)(k, color, trim))); return g; }

  // ---- trailers: origin at the kingpin, body runs to +z ----
  const TL = 10.2;
  function undercarriage(k) {
    k.m('satin'); for (const s of [-1, 1]) k.box(DARK, s * 0.5, 0.8, TL / 2 - 0.6, 0.14, 0.26, TL - 0.4); for (let z = 1; z < TL; z += 1.2) k.box(DARK, 0, 0.9, z - 0.6, 2.3, 0.1, 0.1);
    for (const s of [-1, 1]) { k.box(0x4b4d54, s * 0.8, 0.12, 2.2, 0.14, 0.8, 0.14); k.box(0x4b4d54, s * 0.8, 0.08, 2.2, 0.34, 0.06, 0.34); k.m('rubber').box(0x17161a, s * 1.02, 0.14, TL - 1.12, 0.6, 0.62, 0.04).m('satin'); }
    k.wheels([TL - 3, TL - 1.9], 1.0, 0.52, 0.56); k.m('steel'); k.box(0xc3c7ca, 0, 0.42, TL - 0.84, 2.4, 0.14, 0.12); for (const s of [-1, 1]) k.box(0xc3c7ca, s * 0.7, 0.5, TL - 0.84, 0.1, 0.5, 0.1);
    for (const s of [-1, 1]) { k.m('tail'); k.box(0xd01812, s * 1.02, 0.96, TL - 0.76, 0.5, 0.17, 0.08, { r: 0.04 }); for (let i = 0; i < 3; i++) k.box(0xff9a2a, s * 1.31, 1.08, 0.4 + i * 3.9, 0.04, 0.09, 0.2, { r: 0.02 }); }
  }
  function trailerLights(g) { const b = lampMesh('trbrake', k => { for (const s of [-1, 1]) k.box(0xff1c0c, s * 1.0, 0.92, TL - 0.72, 0.56, 0.26, 0.1); }); g.add(b); g.userData.brake = b; }
  function boxTrailer(livery) {
    const g = new T.Group(), [name, bg, fg] = livery;
    g.add(mesh('trl' + bg, k => {
      undercarriage(k); const z = TL / 2 - 0.8; k.m('satin'); k.box(bg, 0, 1.08, z, 2.58, 2.74, TL, { r: 0.09 });
      k.m('steel'); for (const s of [-1, 1]) { k.box(0xb6bbc0, s * 1.27, 1.04, z, 0.1, 0.16, TL + 0.02, { r: 0.02 }); k.box(0xb6bbc0, s * 1.27, 3.7, z, 0.09, 0.12, TL + 0.02, { r: 0.02 }); for (const q of [z - TL / 2, z + TL / 2]) k.box(0xb6bbc0, s * 1.26, 1.06, q, 0.1, 2.74, 0.1, { r: 0.03 }); }
      k.m('satin'); for (let i = 1; i < 20; i++) for (const s of [-1, 1]) k.box(bg, s * 1.292, 1.2, z - TL / 2 + i * TL / 20, 0.03, 2.48, 0.05, { r: 0.012 });
      k.box(0xe4e6e8, 0, 1.14, TL - 0.8, 2.4, 2.6, 0.06); k.box(0x4c5056, 0, 1.14, TL - 0.76, 0.04, 2.6, 0.04); k.m('steel'); for (const s of [-0.75, -0.35, 0.35, 0.75]) { k.cyl(0x9aa0a6, s, 1.18, TL - 0.72, 0.03, 2.5, { n: 6 }); k.box(0x9aa0a6, s, 1.9, TL - 0.7, 0.22, 0.05, 0.05); }
      k.m('satin'); k.loft(0xe9e9e6, [[-1.35, 2.5, 3.3, 1.5], [-1.1, 2.35, 3.45, 1.7], [-0.8, 2.35, 3.45, 1.75]], { e: 5 }); k.box(0x3b3f46, 0, 2.6, -1.36, 1.1, 0.6, 0.04); // reefer unit
    }));
    const m = label([name], 1024, 224, bg, fg), z = TL / 2 - 0.8;
    const roof = plane(TL - 0.8, 2, m); roof.rotation.set(-PI / 2, 0, PI / 2); roof.position.set(0, 3.832, z); roof.receiveShadow = true;
    const l = plane(TL - 0.8, 1.7, m), r = plane(TL - 0.8, 1.7, m); l.rotation.y = -PI / 2; r.rotation.y = PI / 2; l.position.set(-1.315, 2.6, z); r.position.set(1.315, 2.6, z);
    g.add(roof, l, r); trailerLights(g); return g;
  }

  // ---- the player's cargo. One "piece" of each doubles as debris when things go badly. ----
  const PIECE = {
    gnomes(k, x, y, z, i = 0) { // facing +z, judging
      const coat = [0x2f6fa8, 0x4f8a45, 0xd9a02e][i % 3];
      k.m('satin'); k.cyl(coat, x, y, z, 0.3, 0.5, { top: 0.21, n: 12 }); k.ring(0x2a211c, x, y + 0.22, z, 0.265, 0.035, { rx: PI / 2, n: 12, k: 5 }); k.ball(0xeab08a, x, y + 0.66, z, 0.2, 1); k.ball(0xeab08a, x, y + 0.64, z + 0.2, 0.06, 1); k.ball(0xf7f4ec, x, y + 0.48, z + 0.1, 0.19, 1, 1.25);
      k.cyl(0xc4160f, x, y + 0.74, z, 0.25, 0.72, { top: 0.015, n: 12 }); k.ring(0xa01009, x, y + 0.76, z, 0.23, 0.04, { rx: PI / 2, n: 12, k: 5 });
    },
    yogurt(k, x, y, z, i = 0) {
      const lid = [0xf07fa0, 0x7f8fe0, 0xf3b13f][i % 3];
      k.m('satin'); k.cyl(0xfbfaf6, x, y, z, 0.31, 0.8, { top: 0.4, n: 18 }); k.cyl(lid, x, y + 0.26, z, 0.35, 0.3, { top: 0.385, n: 18 }); k.m('chrome'); k.cyl(lid, x, y + 0.8, z, 0.44, 0.05, { n: 18 }); k.box(lid, x + 0.42, y + 0.81, z, 0.16, 0.03, 0.16, { r: 0.01 });
    },
    cake(k, x, y, z) { k.m('satin'); k.box(0xfffaf0, x, y, z, 0.8, 0.6, 0.8); k.box(0xf4a6b7, x, y + 0.6, z, 0.8, 0.12, 0.8); },
    chairs(k, x, y, z, i = 0) {
      const c = [0x2c5f8a, 0x33363c, 0x9b3f4f][i % 3], a = i * 1.7;
      k.m('chrome'); k.cyl(0x9aa0a6, x, y + 0.08, z, 0.05, 0.4); for (let j = 0; j < 5; j++) k.box(0x44474d, x + Math.cos(a + j * 1.257) * 0.17, y, z + Math.sin(a + j * 1.257) * 0.17, 0.34, 0.08, 0.07, { ry: -(a + j * 1.257) });
      k.m('matte'); k.box(c, x, y + 0.46, z, 0.6, 0.15, 0.6, { ry: a, r: 0.07 }); k.box(c, x + Math.sin(a) * 0.3, y + 0.66, z + Math.cos(a) * 0.3, 0.52, 0.66, 0.12, { ry: a, r: 0.055 }); k.m('satin'); for (const q of [-1, 1]) k.box(0x222328, x + Math.cos(a) * 0.32 * q, y + 0.72, z - Math.sin(a) * 0.32 * q, 0.08, 0.05, 0.36, { ry: a });
    },
    bees(k, x, y, z, i = 0) {
      const c = [0xf6efdc, 0xf2c230, 0x9fc7d6][i % 3];
      k.m('satin'); k.box(c, x, y, z, 0.78, 0.5, 0.82); k.box(c, x, y + 0.53, z, 0.78, 0.42, 0.82); k.m('steel').box(0xc4cacf, x, y + 0.95, z, 0.86, 0.1, 0.9).m('satin'); k.box(0x3a2c1c, x, y + 0.06, z + 0.42, 0.4, 0.07, 0.03);
    },
    truck(k, x, y, z) { k.m('rubber').ring(0x1b1a1e, x, y + 0.4, z, 0.34, 0.16); }
  };
  function loadCargo(id, k) {
    const y = 1.2, z0 = 0.1;
    const grid = (nx, nz, dx, dz, jitter = 0) => { let i = 0; for (let a = 0; a < nz; a++) for (let b = 0; b < nx; b++, i++)
      PIECE[id](k, (b - (nx - 1) / 2) * dx + Math.sin(i * 7.3) * jitter, y, z0 + a * dz + Math.cos(i * 5.1) * jitter, i * 5 + a); };
    if (id === 'gnomes') grid(3, 11, 0.8, 0.82, 0.05);
    if (id === 'yogurt') grid(3, 10, 0.86, 0.9);
    if (id === 'bees') grid(3, 9, 0.86, 1);
    if (id === 'chairs') grid(3, 10, 0.8, 0.88, 0.08);
    if (id === 'cake') {
      const cz = 4.1; let yy = y; k.m('chrome').cyl(0xd9b04a, 0, yy, cz, 1.3, 0.1, { n: 36 }).m('satin'); yy += 0.1;
      [[1.22, 0.85], [0.95, 0.8], [0.7, 0.75], [0.46, 0.65]].forEach(([r, h], i) => {
        k.cyl(0xfffaf0, 0, yy, cz, r, h, { n: 36 }); k.ring(0xf08fa6, 0, yy + h - 0.03, cz, r, 0.07, { rx: PI / 2, n: 36 }); k.ring(0xffffff, 0, yy + 0.05, cz, r, 0.06, { rx: PI / 2, n: 36 }); for (let j = 0; j < 18; j++) { const a = j / 18 * 6.283, q = 0.12 + hash(j, i) * 0.24; k.cyl(0xf08fa6, Math.cos(a) * (r + 0.02), yy + h - q, cz + Math.sin(a) * (r + 0.02), 0.05, q, { n: 7 }); k.ball(0xf08fa6, Math.cos(a) * (r + 0.02), yy + h - q, cz + Math.sin(a) * (r + 0.02), 0.055, 1); }
        for (let j = 0; j < 10 - i * 2; j++) { const a = j / (10 - i * 2) * 6.283 + i; k.ball(j % 2 ? 0xe0566f : 0xffffff, Math.cos(a) * (r + 0.02), yy + 0.1, cz + Math.sin(a) * (r + 0.02), 0.13); }
        yy += h;
      });
      k.box(0x24242a, -0.13, yy, cz, 0.18, 0.5, 0.16); k.ball(0xf0bd98, -0.13, yy + 0.58, cz, 0.12); k.cyl(0xffffff, 0.14, yy, cz, 0.2, 0.5, { top: 0.06 }); k.ball(0xf0bd98, 0.14, yy + 0.58, cz, 0.12);
      for (const [dx, dz] of [[-1, 0.6], [1, 0.6], [-1, 7.7], [1, 7.7]]) { k.cyl(0xf7f4ec, dx, y, dz, 0.16, 0.7); k.ball(0xf4a6b7, dx, y + 0.9, dz, 0.34); }
    }
  }
  function flatbed(id) {
    const g = new T.Group();
    g.add(mesh('flat' + id, k => {
      undercarriage(k); k.m('matte'); for (let i = 0; i < 9; i++) k.box([0x8a6238, 0x9a7044, 0x7d5730][i * 5 % 3], (i - 4) * 0.284, 1.04, TL / 2 - 0.8, 0.27, 0.15, TL, { r: 0.02 });
      const rail = id === 'truck' ? 0 : 0.45;
      for (const s of [-1, 1]) { k.m('paint'); k.box(0xe02410, s * 1.3, 1.0, TL / 2 - 0.8, 0.09, 0.24, TL); if (rail) { k.m('chrome'); k.box(0xe6e9ec, s * 1.3, 1.24 + rail - 0.08, TL / 2 - 0.8, 0.06, 0.09, TL); for (let i = 0; i <= 6; i++) k.box(0xe6e9ec, s * 1.3, 1.2, -0.75 + i * (TL - 0.1) / 6, 0.07, rail, 0.07); } }
      k.m('paint').box(0xe02410, 0, 1.1, -0.78, 2.6, 1.3, 0.1); k.m('steel'); for (let i = -4; i <= 4; i++) k.box(0xd5d9dd, i * 0.28, 1.2, -0.85, 0.06, 1.15, 0.05); k.m('satin');
      loadCargo(id, k);
    }));
    if (id === 'truck') { // facing forward, dignity intact
      const t = tractor(0x11655e, 0xf3e2b0); t.position.set(0, 1.2, 2.5); g.add(t);
      g.add(mesh('straps', k => { for (const z of [0.6, 5]) k.box(0xf2c230, 0, 1.75, z, 2.62, 0.08, 0.14); }));
    }
    trailerLights(g); return g;
  }

  function blinkers(w, front, back, y) {
    const mk = s => lampMesh('bl' + [s, w, front, back, y], k => { k.box(0xff7a08, s * w, y, front, 0.26, 0.2, 0.26, { r: 0.08 }); k.box(0xff7a08, s * w, y, back, 0.26, 0.2, 0.26, { r: 0.08 }); });
    return [mk(-1), mk(1)];
  }
  function rig(color, trim, trailer, euro) {
    const g = new T.Group(), cab = tractor(color, trim, euro);
    cab.position.z = -4.35; trailer.position.z = -1.9; g.add(cab, trailer, shadowBlob(15, 2.7));
    Object.assign(g.userData, { cab, trailer, brake: trailer.userData.brake, blink: blinkers(1.26, -2.75, -2.75, 0.92), blinkBack: blinkers(1.28, 9.32, 9.32, 1.0) });
    cab.add(...g.userData.blink); trailer.add(...g.userData.blinkBack); return g;
  }

  // ---- cars. body / glass / roof are loft sections [z, bottom, top, width]. ----
  const SHAPE = {
    sedan: { wz: [-1.42, 1.4], body: [[-2.35, 0.36, 0.6, 1.4], [-2.24, 0.26, 0.74, 1.78], [-1.75, 0.22, 0.85, 1.94], [-0.9, 0.22, 0.95, 1.98], [0.4, 0.22, 0.99, 1.99], [1.45, 0.22, 1.02, 1.96], [2.1, 0.26, 1.0, 1.84], [2.33, 0.38, 0.88, 1.5]],
      glass: [[-1.12, 0.85, 0.96, 1.5], [-0.35, 0.85, 1.42, 1.66], [0.7, 0.85, 1.45, 1.64], [1.62, 0.85, 1.03, 1.42]], roof: [[-0.4, 1.34, 1.42, 1.0], [-0.1, 1.32, 1.47, 1.22], [0.6, 1.32, 1.49, 1.22], [0.92, 1.3, 1.41, 1.05]], pil: [-1.0, -0.38, 1.5, 0.82] },
    hatch: { wz: [-1.2, 1.2], body: [[-2, 0.38, 0.62, 1.35], [-1.88, 0.26, 0.8, 1.7], [-1.4, 0.22, 0.93, 1.86], [-0.7, 0.22, 1.02, 1.9], [0.9, 0.22, 1.06, 1.9], [1.75, 0.26, 1.04, 1.8], [1.98, 0.4, 0.9, 1.5]],
      glass: [[-1.05, 0.9, 1.02, 1.45], [-0.3, 0.9, 1.53, 1.6], [1.2, 0.9, 1.53, 1.58], [1.82, 0.9, 1.1, 1.4]], roof: [[-0.35, 1.44, 1.53, 1.0], [-0.05, 1.42, 1.59, 1.2], [1.1, 1.42, 1.59, 1.2], [1.42, 1.38, 1.48, 1.05]], pil: [-0.95, -0.33, 1.72, 1.32] },
    sports: { wz: [-1.38, 1.36], body: [[-2.25, 0.26, 0.44, 1.3], [-2.1, 0.18, 0.56, 1.8], [-1.5, 0.16, 0.74, 1.98], [-0.8, 0.16, 0.78, 1.94], [0.2, 0.16, 0.8, 1.92], [1.3, 0.16, 0.92, 2.02], [1.95, 0.2, 0.9, 1.92], [2.22, 0.32, 0.8, 1.6]],
      glass: [[-0.95, 0.7, 0.79, 1.4], [-0.15, 0.7, 1.16, 1.52], [0.5, 0.7, 1.18, 1.5], [1.7, 0.7, 0.92, 1.15]], roof: [[-0.18, 1.1, 1.17, 0.95], [0.1, 1.08, 1.22, 1.1], [0.5, 1.08, 1.22, 1.08], [0.8, 1.06, 1.15, 0.95]], pil: [-0.85, -0.17, 1.5, 0.7] },
    pickup: { wz: [-1.65, 1.6], rim: 0x9aa0a6, body: [[-2.64, 0.46, 0.82, 1.5], [-2.52, 0.34, 1.0, 1.96], [-1.9, 0.3, 1.1, 2.08], [-1.1, 0.3, 1.14, 2.1], [0.6, 0.3, 1.14, 2.1], [2.4, 0.3, 1.14, 2.08], [2.62, 0.36, 1.1, 1.98]],
      glass: [[-1.35, 1.0, 1.14, 1.7], [-0.7, 1.0, 1.72, 1.78], [0.35, 1.0, 1.74, 1.76], [0.62, 1.0, 1.7, 1.7]], roof: [[-0.75, 1.62, 1.72, 1.2], [-0.45, 1.6, 1.79, 1.4], [0.35, 1.6, 1.8, 1.4], [0.66, 1.1, 1.74, 1.5]], pil: [-1.25, -0.72, 0.6, 0.5] },
    van: { wz: [-1.6, 1.55], body: [[-2.58, 0.42, 0.74, 1.4], [-2.45, 0.3, 0.96, 1.86], [-1.9, 0.26, 1.1, 2.02], [-1.2, 0.26, 1.2, 2.06], [1.8, 0.26, 1.24, 2.06], [2.45, 0.28, 1.2, 1.98], [2.58, 0.4, 1.1, 1.8]],
      glass: [[-1.85, 1.0, 1.14, 1.6], [-0.9, 1.0, 1.82, 1.84], [1.9, 1.0, 1.86, 1.84], [2.5, 1.0, 1.4, 1.7]], roof: [[-0.95, 1.72, 1.82, 1.15], [-0.6, 1.7, 1.9, 1.42], [1.8, 1.7, 1.93, 1.42], [2.15, 1.66, 1.8, 1.25]], pil: [-1.75, -0.92, 2.42, 2.05] }
  };
  function carBody(k, type, color) {
    const q = SHAPE[type], b = q.body, h = b[b.length - 1][0], W = Math.max(...b.map(v => v[3])), R = type === 'pickup' ? 0.42 : 0.35;
    k.m('paint'); k.loft(color, b, { e: 4.2, t: 0.93, n: 36 }); k.m('glass'); k.loft(GLASS, q.glass, { e: 4.5, t: 0.8, n: 28 }); k.m('paint'); k.loft(color, q.roof, { e: 4, t: 0.94, n: 28 });
    const g = q.glass, half = (i, y) => g[i][3] / 2 * mix(1, 0.8, (y - g[i][1]) / (g[i][2] - g[i][1])) - 0.02, [f0, f1, r0, r1] = q.pil, last = g.length - 1;
    for (const s of [-1, 1]) {
      k.m('paint'); k.beam(color, [s * half(0, g[0][2]), g[0][2], f0], [s * (q.roof[1][3] / 2 - 0.02), q.roof[1][2] - 0.07, f1], 0.07); k.beam(color, [s * half(last, g[last][2]), g[last][2], r0], [s * (q.roof[2][3] / 2 - 0.02), q.roof[2][2] - 0.07, r1], 0.09); if (type !== 'sports') k.box(color, s * (g[1][3] / 2 - 0.085), g[1][1] + 0.05, (f1 + r1) / 2 - 0.1, 0.05, g[1][2] - g[1][1] - 0.1, 0.08, { rz: s * 0.16, r: 0.02 });
      for (const z of q.wz) { k.m('matte'); k.cyl(0x0b0b0d, s * (W / 2 - 0.13), R - 0.14, z, R + 0.09, 0.28, { rz: PI / 2, n: 24 }); }
      k.m('satin'); k.box(0x15161a, s * (W / 2 - 0.02), 0.24, 0, 0.05, 0.12, W * 1.05, { r: 0.02 }); k.box(0x0e0e11, s * (W / 2 - 0.012), 0.5, 0.02, 0.012, 0.42, 0.02, { r: 0.004 }); k.m('paint'); k.box(color, s * (W / 2 + 0.03), g[0][1] + 0.12, f0 + 0.25, 0.2, 0.13, 0.12, { r: 0.05 });
      const fy = b[1][2] - 0.16, ry = b[b.length - 2][2] - 0.2; k.m('lamp'); k.box(0xfff3dc, s * W * 0.34, fy - 0.03, -h + 0.09 + (type === 'sports' ? 0.06 : 0), 0.4, 0.13, 0.22, { r: 0.05, ry: -s * 0.25 }); k.m('tail'); k.box(0xd8120c, s * W * 0.33, ry - 0.02, h - 0.09, 0.44, 0.13, 0.2, { r: 0.05, ry: s * 0.2 });
    }
    k.m('satin'); k.box(0x0d0d10, 0, b[1][1] + 0.12, -h + 0.02, W * 0.52, 0.18, 0.1); k.box(0x0d0d10, 0, b[1][1] + 0.04, h - 0.02, W * 0.6, 0.13, 0.08); k.box(0xf2f0e8, 0, 0.55, h - 0.005, 0.4, 0.16, 0.03); k.m('chrome').box(CHROME, 0, b[1][1] + 0.31, -h + 0.02, W * 0.4, 0.03, 0.09);
    k.wheels(q.wz, W / 2 - 0.13, R, 0.26, q.rim);
    if (type === 'sports') { k.m('satin'); for (const s of [-1, 1]) k.box(0x15161a, s * 0.65, 0.88, h - 0.35, 0.05, 0.22, 0.14); k.m('paint'); k.box(color, 0, 1.08, h - 0.33, 1.7, 0.05, 0.36, { r: 0.02 }); for (const s of [-0.26, 0.26]) k.loft(0xf5f3ee, [[-2.0, 0.5, 0.59, 0.18], [-1.4, 0.7, 0.765, 0.2], [-0.95, 0.7, 0.8, 0.2]], { x: s, e: 6 }); }
    if (type === 'pickup') { k.m('matte'); k.box(0x17181b, 0, 1.1, 1.62, 1.68, 0.05, 1.75, { r: 0.01 }); k.m('paint'); for (const s of [-1, 1]) k.box(color, s * 0.93, 1.06, 1.62, 0.17, 0.2, 1.95, { r: 0.05 }); k.box(color, 0, 1.06, 2.54, 1.96, 0.2, 0.13, { r: 0.05 }); k.box(color, 0, 1.06, 0.72, 1.9, 0.2, 0.1, { r: 0.04 }); }
    if (type === 'van') { k.m('steel'); for (const s of [-1, 1]) k.box(STEEL, s * 0.6, 1.96, 0.6, 0.05, 0.05, 2.5); for (const z of [-0.2, 1.3]) k.box(STEEL, 0, 1.98, z, 1.24, 0.04, 0.06); }
  }
  function car(type, color) {
    const g = new T.Group(), L = ROAD.TYPES[type].len, W = ROAD.TYPES[type].wid, h = L / 2;
    if (type === 'box') g.add(mesh('box' + color, k => {
      k.m('satin'); for (const s of [-1, 1]) k.box(DARK, s * 0.4, 0.55, 0.2, 0.14, 0.26, 7.4); k.m('paint');
      k.loft(color, [[-3.98, 0.55, 1.1, 1.8], [-3.85, 0.42, 1.36, 2.16], [-3.3, 0.4, 1.62, 2.3], [-2.9, 0.42, 1.8, 2.34], [-1.95, 0.42, 1.86, 2.34]], { e: 5 }); k.m('glass'); k.loft(GLASS, [[-3.35, 1.5, 1.68, 1.9], [-2.8, 1.5, 2.44, 2.16], [-1.95, 1.5, 2.5, 2.2]], { e: 6, t: 0.9 }); k.m('paint'); k.loft(color, [[-2.9, 2.36, 2.46, 1.5], [-2.65, 2.34, 2.56, 1.9], [-1.92, 2.34, 2.6, 1.96]], { e: 5 }); for (const s of [-1, 1]) k.beam(color, [s * 0.92, 1.66, -3.3], [s * 0.93, 2.42, -2.8], 0.08);
      k.m('satin'); k.box(0xf0ede6, 0, 0.98, 1.08, 2.44, 2.5, 5.7, { r: 0.08 }); k.box(color, 0, 1.5, 1.08, 2.47, 0.42, 5.5, { r: 0.01 }); k.box(color, 0, 3.46, 1.08, 0.8, 0.035, 5.5, { r: 0.01 }); k.m('steel'); for (const s of [-1, 1]) { k.box(STEEL, s * 1.2, 0.96, 1.08, 0.08, 0.12, 5.72); k.box(STEEL, s * 1.2, 3.4, 1.08, 0.08, 0.1, 5.72); } k.box(0xd0d4d7, 0, 1.08, 3.93, 2.2, 2.25, 0.05); for (let i = 0; i < 7; i++) k.box(0x9ea4aa, 0, 1.3 + i * 0.3, 3.95, 2.16, 0.02, 0.04, { r: 0.005 });
      k.m('chrome'); k.box(CHROME, 0, 0.42, -4, 2.2, 0.28, 0.18, { r: 0.08 }); k.m('satin'); k.box(0x0d0d10, 0, 0.78, -3.97, 1.1, 0.36, 0.08); for (const s of [-1, 1]) { k.box(DARK, s * 1.32, 1.6, -3.1, 0.14, 0.5, 0.12); k.m('lamp').box(0xfff3dc, s * 0.82, 0.8, -3.92, 0.36, 0.22, 0.14); k.m('tail').box(0xd8120c, s * 1.05, 0.82, 3.96, 0.22, 0.2, 0.08); k.m('satin'); } k.wheels([-2.9, 2.5], 1.0, 0.46, 0.38);
    }));
    else if (type === 'camper') g.add(mesh('camper' + color, k => {
      k.m('satin'); k.loft(0xf4eee0, [[-3.7, 0.55, 1.5, 1.9], [-3.55, 0.42, 1.9, 2.24], [-3.1, 0.4, 2.7, 2.36], [-2.6, 0.4, 2.98, 2.42], [3.4, 0.4, 3.02, 2.42], [3.68, 0.46, 2.92, 2.3]], { e: 7 }); k.m('paint'); k.box(color, 0, 1.0, 0.3, 2.45, 0.34, 6.4, { r: 0.01 }); k.box(color, 0, 0.8, 0.3, 2.445, 0.07, 6.4, { r: 0.01 });
      k.m('glass'); k.loft(GLASS, [[-3.72, 1.5, 1.7, 1.75], [-3.45, 1.45, 2.2, 2.12], [-3.1, 1.45, 2.35, 2.2]], { e: 6 }); for (const s of [-1, 1]) for (const z of [-2.2, -0.2, 1.9]) k.box(GLASS, s * 1.2, 1.55, z, 0.06, 0.62, 1.15, { r: 0.05 });
      k.m('satin'); k.box(0xdcd8cc, 0, 2.98, 1.2, 1.1, 0.26, 1.1, { r: 0.1 }); k.box(0xdcd8cc, 0.45, 2.98, -1.2, 0.7, 0.14, 0.7, { r: 0.06 }); k.m('glass').box(0x122544, -0.3, 3.0, 2.6, 1.3, 0.05, 1); k.m('paint').loft(0xc3261c, [[3.68, 1.0, 1.7, 0.8], [3.86, 1.02, 1.68, 0.76]], { x: -0.5, e: 5 }); k.m('rubber').ring(0x17161a, 0.6, 1.3, 3.76, 0.32, 0.11).m('steel').cyl(STEEL, 0.6, 1.24, 3.76, 0.24, 0.12, { rx: PI / 2 });
      k.m('chrome').box(CHROME, 0, 0.4, 3.74, 2.2, 0.16, 0.14).box(CHROME, 0, 0.42, -3.72, 2.0, 0.2, 0.14); for (const s of [-1, 1]) { k.m('lamp').box(0xfff3dc, s * 0.8, 0.85, -3.66, 0.34, 0.24, 0.16); k.m('tail').box(0xd8120c, s * 0.98, 0.75, 3.7, 0.24, 0.36, 0.1); } k.wheels([-2.2, 2.3], 1.02, 0.44, 0.34);
    }));
    else g.add(mesh(type + color, k => carBody(k, type, color)));
    const by = type === 'box' ? 0.82 : type === 'camper' ? 0.8 : SHAPE[type].body.at(-2)[2] - 0.24, bz = type === 'box' ? 4 : type === 'camper' ? 3.76 : SHAPE[type].body.at(-1)[0] - 0.03;
    const b = lampMesh('cb' + type, k => { for (const s of [-1, 1]) k.box(0xff1c0c, s * W * 0.34, by, bz, 0.5, 0.18, 0.18, { r: 0.05 }); k.box(0xff1c0c, 0, by + 0.12, bz - 0.02, 0.6, 0.05, 0.12); });
    const bl = blinkers(W * 0.45, -h + 0.16, h - 0.16, type === 'sports' ? 0.42 : 0.6); g.add(b, ...bl, shadowBlob(L, W)); Object.assign(g.userData, { brake: b, blink: bl }); return g;
  }

  function vehicle(v) {
    if (v.type === 'semi') { const i = v.id * 3 % FLEET.length; return rig(CABS[(i * 5 + 1) % CABS.length], 0xf3efe4, boxTrailer(FLEET[i]), v.id % 3 === 0); }
    const pal = v.type === 'camper' ? [0x8a4a22, 0x1f7288, 0xd07a1e] : v.type === 'box' ? CABS : CARS;
    return car(v.type, pal[Math.floor(v.tint * pal.length)]);
  }

  // ---- roadside ----
  const SIGNS = [
    ['HOT COFFEE 14 MI', 'WARM COFFEE 2 MI'], ["WORLD'S SECOND", 'LARGEST FORK'], ['YOU ARE PASSING', 'THIS SIGN'], ['REST AREA', 'SOMEWHAT RESTFUL'],
    ['PIE'], ['SLOWER TRAFFIC', 'YOU KNOW WHO YOU ARE'], ['NEXT EXIT', 'THE ONE AFTER THIS'], ['HAVE YOU TRIED', 'ANOTHER LANE']
  ];
  // Displaced sphere: foliage clumps (smooth) and boulders (faceted).
  function lump(r, d, amp, seed, sy = 1) { const g = new T.IcosahedronGeometry(r, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * (vnoise(x * 1.7 / r + seed + y / r, z * 1.7 / r + seed * 2 + y * 1.3 / r) - 0.5) * 2; p.setXYZ(i, x * k, y * k * sy, z * k); } return g; }
  function rock(k, c, seed) { k.m('matte'); k.add(lump(1.5, 2, 0.38, seed, 0.66), c, 0, 0.55, 0, 0, 0, 0, true); k.add(lump(0.75, 2, 0.4, seed + 5, 0.7), c, 1.7, 0.25, 0.7, 0, 0, 0, true); k.add(lump(0.4, 1, 0.4, seed + 9, 0.8), c, -1.5, 0.1, 0.9, 0, 0, 0, true); k.shade((q, x, y, z, n) => q.multiplyScalar(0.72 + 0.35 * vnoise(x * 2, y * 5 + z * 2) + n * 0.12)); }
  function tree(k, seed, leaf) {
    k.m('matte'); k.cyl(0x4d3826, 0, 0, 0, 0.34, 2.6, { top: 0.2, n: 9 }); for (let i = 0; i < 3; i++) k.beam(0x4d3826, [0, 1.8, 0], [Math.cos(i * 2.1) * 1.1, 3, Math.sin(i * 2.1) * 1.1], 0.16);
    // Many small ragged clumps; normals lean outward from the crown so the whole canopy shades as one.
    const C = new T.Vector3(0, 3.6, 0), v = new T.Vector3();
    for (let i = 0; i < 26; i++) { const u = (i + 0.5) / 26, y = 1 - u * 1.7, w = Math.sqrt(1 - y * y), a = i * 2.4 + seed, R = 1.55 + hash(i, seed) * 0.5, cx = Math.cos(a) * w * R, cy = 4 + y * 1.35, cz = Math.sin(a) * w * R, g = lump(0.72 + hash(i, seed + 3) * 0.4, 2, 0.75, seed + i * 3), p = g.attributes.position, n = g.attributes.normal; g.computeVertexNormals();
      for (let q = 0; q < p.count; q++) { v.set(p.getX(q) + cx, p.getY(q) + cy, p.getZ(q) + cz).sub(C).normalize(); n.setXYZ(q, mix(n.getX(q), v.x, 0.55), mix(n.getY(q), v.y, 0.55), mix(n.getZ(q), v.z, 0.55)); }
      k.add(g, leaf, cx, cy, cz); }
    k.shade((c, x, y, z, n) => { if (y > 2.2 && c.g > c.r) { const d = Math.hypot(x, (y - 3.9) * 1.2, z) / 2.7; c.multiplyScalar(clamp(d * d * 0.75 + n * 0.12 + (vnoise(x * 7, z * 7 + y * 7) - 0.4) * 0.7, 0.1, 1.25)); } });
  }
  function pine(k, snow) {
    k.m('matte'); k.cyl(0x46301f, 0, 0, 0, 0.26, 2, { top: 0.16, n: 8 }); const N = 22;
    for (let l = 0; l < 8; l++) { const y = 0.9 + l * 0.78, R = 2.05 * (1 - l / 8.6), g = new T.ConeGeometry(R, 1.75, N, 2, true), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const v = p.getY(i) / 1.75 + 0.5, j = i % (N + 1) % N; const q = 1 + (j % 2 ? -0.2 : 0.1) * (1 - v) + (hash(j, l) - 0.5) * 0.22 * (1 - v); p.setXYZ(i, p.getX(i) * q, p.getY(i) - (j % 2 ? 0 : 0.3) * (1 - v) ** 2, p.getZ(i) * q); }
      g.computeVertexNormals(); k.add(g, 0x24523a, 0, y + 0.85, 0, 0, l * 0.7, 0); }
    k.shade((c, x, y, z, n) => { if (c.g <= c.r) return; const r = Math.hypot(x, z), e = clamp(r / (2.05 * (1.15 - y / 8)), 0, 1); c.multiplyScalar(0.3 + e * 0.75 + vnoise(x * 6, z * 6 + y * 3) * 0.35); if (snow && vnoise(x * 2.2 + 4, z * 2.2 + y) + n * 0.5 > 0.62) c.setRGB(0.86, 0.91, 0.97); });
  }
  const SCENERY = {
    cactus: k => { const arm = (x, y, z, r, h) => { const g = new T.CapsuleGeometry(r, h, 6, 20), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), q = 1 + 0.12 * Math.cos(a * 10); p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); } g.computeVertexNormals(); k.add(g, 0x3f6e3a, x, y + h / 2, z); };
      k.m('matte'); arm(0, 0, 0, 0.42, 4.2); arm(1.25, 2, 0, 0.27, 1.4); arm(-1.15, 2.6, 0, 0.25, 1.1); k.ring(0x3f6e3a, 0.7, 2.05, 0, 0.55, 0.25, { arc: PI / 2 + 0.2, rz: -PI / 2 - 0.1, n: 10 }); k.ring(0x3f6e3a, -0.65, 2.65, 0, 0.5, 0.23, { arc: PI / 2 + 0.2, rz: PI - 0.1, n: 10 }); k.shade((c, x, y, z) => c.multiplyScalar(0.75 + 0.5 * vnoise(x * 9, y * 3 + z * 9))); },
    rock: k => rock(k, 0xb0623c, 3), greyrock: k => rock(k, 0x868b90, 8), snowrock: k => { rock(k, 0x7d838a, 8); k.shade((c, x, y, z, n) => { if (n > 0.45) c.setRGB(0.88, 0.92, 0.97); }); },
    mesa: k => { k.m('matte'); let y = 0; for (const [r, h] of [[9, 3], [7.4, 4.5], [6.8, 3.4], [5.9, 1.2]]) { const g = new T.CylinderGeometry(r * 0.9, r, h, 26, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), q = 0.8 + 0.45 * vnoise(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9); p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); } k.add(g, 0xb3582f, 0, y + h / 2, 0, 0, 0, 0, true); y += h; } k.shade((c, x, y, z, n) => c.multiplyScalar(0.7 + 0.5 * vnoise(1, y * 2.4 + vnoise(x / 3, z / 3) * 2) + (n > 0.7 ? 0.2 : 0))); },
    oak: k => tree(k, 1, 0x55713a), oak2: k => tree(k, 7, 0x6e7c3c),
    hay: k => { k.m('matte'); k.cyl(0xd3a544, 0, 0.25, 0, 1, 1.5, { rz: PI / 2, n: 26, seg: 1 }); for (let i = 0; i < 5; i++) k.ring(0xb38830, (i - 2) * 0.32, 1, 0, 1.0, 0.03, { ry: PI / 2, n: 26, k: 4 }); for (const s of [-1, 1]) for (const r of [0.3, 0.55, 0.8]) k.ring(0xa97f2c, s * 0.76, 1, 0, r, 0.03, { ry: PI / 2, n: 22, k: 4 }); k.shade((c, x, y, z) => c.multiplyScalar(0.75 + 0.5 * vnoise(x * 12, y * 12 + z * 12))); },
    barn: k => { k.m('matte'); k.box(0x9c2a1c, 0, 0, 0, 7, 4, 9, { r: 0.03 }); for (let i = 0; i < 18; i++) for (const s of [-1, 1]) k.box(0x7d1f14, s * 3.51, 0, -4.25 + i * 0.5, 0.03, 4, 0.05, { r: 0.01 });
      const roof = (a, b) => { for (const s of [-1, 1]) k.beam(0x4b5058, [s * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -4.8], [s * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 4.8], 0.02), k.box(0x565c65, s * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.08, 0, Math.hypot(a[0] - b[0], a[1] - b[1]) + 0.12, 0.16, 9.7, { rz: s * Math.atan2(b[1] - a[1], b[0] - a[0]) }); }; roof([3.8, 3.8], [2.4, 5.9]); roof([2.4, 5.9], [0, 6.9]); for (const s of [-1, 1]) { const f = new T.Shape([[-3.5, 0], [3.5, 0], [2.3, 1.9], [0, 2.8], [-2.3, 1.9]].map(q => new T.Vector2(...q))); k.add(new T.ExtrudeGeometry(f, { depth: 0.05, bevelEnabled: false }), 0x9c2a1c, 0, 4, s * 4.45); }
      k.box(0xf4ede0, 0, 0, 4.52, 2.8, 3, 0.08); k.box(0x8a2418, 0, 0.12, 4.56, 2.5, 2.76, 0.06); for (const s of [-1, 1]) k.beam(0xf4ede0, [-1.2 * s, 0.2, 4.62], [1.2 * s, 2.8, 4.62], 0.14); k.m('window').box(0xffd58a, 0, 4.8, 4.5, 0.9, 0.9, 0.08); k.m('steel'); k.cyl(0xb7bdc2, 5.8, 0, -2, 1.6, 8, { n: 28 }); for (let i = 0; i < 8; i++) k.ring(0x8f969c, 5.8, 0.6 + i, -2, 1.61, 0.04, { rx: PI / 2, n: 28, k: 4 }); k.ball(0xc6ccd1, 5.8, 8, -2, 1.6, 3, 0.7); },
    cow: k => { k.m('matte'); k.loft(0xf2eee6, [[-0.85, 0.95, 1.6, 0.5], [-0.6, 0.78, 1.72, 0.82], [0.2, 0.7, 1.7, 0.95], [0.8, 0.8, 1.72, 0.82], [1.0, 1.0, 1.6, 0.5]], { e: 2.6 }); k.loft(0xf2eee6, [[-1.75, 0.95, 1.25, 0.3], [-1.5, 0.95, 1.5, 0.42], [-1.15, 1.15, 1.78, 0.44], [-0.8, 1.1, 1.7, 0.4]], { e: 2.5 }); k.ball(0xe79a94, 0, 1.08, -1.72, 0.17); k.ball(0xe79a94, 0, 0.75, 0.6, 0.24); for (const s of [-1, 1]) { k.ball(0x2a2422, s * 0.3, 1.62, -1.2, 0.13, 1, 0.5); for (const z of [-0.55, 0.75]) k.cyl(0xe8e2d8, s * 0.28, 0, z, 0.09, 0.95, { top: 0.12, n: 8 }); } k.beam(0xe8e2d8, [0, 1.6, 1.0], [0, 0.7, 1.15], 0.06); k.shade((c, x, y, z) => { if (y > 0.7 && c.r > 0.7 && c.g > 0.7 && vnoise(z * 1.9 + 3, (x + y) * 1.7) > 0.56) c.setRGB(0.03, 0.025, 0.025); }); },
    pine: k => pine(k, false), snowpine: k => pine(k, true),
    snowman: k => { k.m('matte'); k.ball(0xf3f7fc, 0, 0.8, 0, 1, 3); k.ball(0xf3f7fc, 0, 2.1, 0, 0.72, 3); k.ball(0xf3f7fc, 0, 3.1, 0, 0.5, 3); k.m('satin'); k.cyl(0x18181c, 0, 3.45, 0, 0.42, 0.62, { n: 20 }); k.cyl(0x18181c, 0, 3.42, 0, 0.68, 0.06, { n: 22 }); k.ring(0xc3261c, 0, 2.68, 0, 0.46, 0.13, { rx: PI / 2 }); k.box(0xc3261c, 0.25, 1.95, 0.6, 0.22, 0.75, 0.1, { rx: -0.25 }); k.cyl(0xe87a1c, 0, 2.8, 0.75, 0.09, 0.62, { rx: PI / 2, top: 0.01 }); for (const s of [-1, 1]) { k.ball(0x111114, s * 0.18, 3.22, 0.44, 0.06, 1); k.beam(0x4d3826, [s * 0.6, 2.2, 0], [s * 1.7, 2.8, 0.1], 0.07); } for (const y of [1.9, 2.2]) k.ball(0x111114, 0, y, 0.72, 0.06, 1); },
    tower: k => tower(k, 0x7d5560, 15, 3), tower2: k => tower(k, 0x4d5878, 22, 11), tower3: k => tower(k, 0xa8694a, 9, 7),
    lamp: k => { k.m('steel'); k.cyl(0x5f636b, 0, 0, 0, 0.13, 7.4, { top: 0.08, n: 10 }); k.cyl(0x5f636b, 0, 0, 0, 0.26, 0.5, { n: 10 }); k.beam(0x5f636b, [0, 7.3, 0], [-1.6, 7.7, 0], 0.09); k.box(0x4a4d54, -1.8, 7.62, 0, 0.95, 0.16, 0.36, { r: 0.07 }); k.m('lamp').box(0xffd49a, -1.8, 7.57, 0, 0.75, 0.07, 0.26, { r: 0.03 }); }
  };
  function tower(k, c, h, seed) {
    k.m('matte'); k.box(c, 0, 0, 0, 8, h, 8, { r: 0.06 }); k.box(0x2c2a33, 0, 0, 0, 8.12, 1, 8.12); k.box(0xcbbfae, 0, h, 0, 8.4, 0.3, 8.4); k.box(0x55525c, 0, h + 0.22, 0, 7.7, 0.12, 7.7);
    k.m('steel'); for (const [x, z, w] of [[1.6, 1.4, 1.8], [-1.8, -1.6, 1.3]]) { k.box(0xa6abb1, x, h + 0.3, z, w, 0.9, w); k.cyl(0x2b2d33, x, h + 1.2, z, w * 0.33, 0.08, { n: 18 }); }
    if (h > 12) { k.m('matte'); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0x3a332e, -1.8 + a * 0.5, h + 0.3, 1.8 + b * 0.5, 0.12, 1.4, 0.12); k.cyl(0x6e4a30, -1.8, h + 1.6, 1.8, 0.95, 1.7, { n: 18 }); k.cyl(0x4a3222, -1.8, h + 3.3, 1.8, 1.05, 0.7, { top: 0.05, n: 18 }); }
    for (let f = 0; f < h / 2 - 1; f++) for (const side of [0, 1, 2, 3]) { const u = side & 1 ? 'x' : 'z', s = side < 2 ? 1 : -1;
      k.m('matte'); u === 'z' ? k.box(0xcbbfae, 0, 1.25 + f * 2, s * 4.03, 7.8, 0.1, 0.12, { r: 0.02 }) : k.box(0xcbbfae, s * 4.03, 1.25 + f * 2, 0, 0.12, 0.1, 7.8, { r: 0.02 });
      for (let i = 0; i < 4; i++) { const lit = hash(f * 7 + i, side * 3 + seed) < 0.45, p = (i - 1.5) * 1.9; k.m(lit ? 'window' : 'glass'); const q = lit ? [0xffc266, 0xffdc9c, 0xffb04a][(f + i) % 3] : 0x18202c; u === 'z' ? k.box(q, p, 1.45 + f * 2, s * 4, 1.25, 1.3, 0.08, { r: 0.02 }) : k.box(q, s * 4, 1.45 + f * 2, p, 0.08, 1.3, 1.25, { r: 0.02 }); } }
  }
  function prop(name) { return mesh('S' + name, SCENERY[name], /tower|barn/.test(name)); }
  function billboard(i) {
    const g = new T.Group(), green = i % 3 === 1;
    const p = plane(9, 4.2, label(SIGNS[i % SIGNS.length], 768, 360, green ? '#0b6b45' : '#fbf3df', green ? '#ffffff' : '#b3311f', { border: true }));
    p.position.set(0, 4.4, 0); p.rotation.x = -0.35;
    g.add(p, mesh('bbpost', k => { k.m('matte'); for (const s of [-1, 1]) { k.cyl(0x5a4430, s * 3, 0, -0.6, 0.2, 5, { n: 10 }); k.beam(0x5a4430, [s * 3, 0, -2.6], [s * 3, 4.4, -0.7], 0.16); } k.m('satin'); k.box(0x3e3b3c, 0, 2.2, -0.2, 9.3, 4.4, 0.16, { rx: -0.35 }); }));
    return g;
  }
  // Small stuff on the ground, instanced by the thousand in view.js.
  const TUFT = {
    grass: k => { k.m('matte'); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.08 + hash(i, 2) * 0.22, h = 0.45 + hash(i, 5) * 0.5, g = new T.ConeGeometry(0.05, h, 3, 1, true); g.translate(0, h / 2, 0); k.add(g, 0xffffff, Math.cos(a) * r, 0, Math.sin(a) * r, Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45); } for (let i = 0; i < k.nor.length; i += 3) { k.nor[i] *= 0.3; k.nor[i + 1] = 1; k.nor[i + 2] *= 0.3; } k.shade((c, x, y) => c.multiplyScalar(0.3 + y * 1.1)); },
    scrub: k => { k.m('matte'); for (let i = 0; i < 14; i++) { const a = i * 2.4, h = 0.4 + hash(i, 5) * 0.5, g = new T.ConeGeometry(0.035, h, 3, 1, true); g.translate(0, h / 2, 0); k.add(g, 0xffffff, 0, 0, 0, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); } for (let i = 1; i < k.nor.length; i += 3) k.nor[i] = 1; k.shade((c, x, y) => c.multiplyScalar(0.35 + y)); },
    pebble: k => { k.m('matte'); k.add(lump(0.26, 1, 0.35, 4, 0.6), 0xffffff, 0, 0.06, 0, 0, 0, 0, true); k.add(lump(0.14, 1, 0.35, 6, 0.6), 0xdddddd, 0.4, 0.03, 0.2, 0, 0, 0, true); }
  };
  window.MODELS = {
    vehicle, prop, billboard, SIGNS: SIGNS.length,
    player: id => rig(0xe02410, 0xf7ead0, flatbed(id)),
    tuft: name => memo('T' + name, () => { const k = new Kit(); TUFT[name](k); return k.geo(); }),
    piece: id => mesh('piece' + id, k => PIECE[id](k, 0, 0, 0)), Kit, paint
  };
})();

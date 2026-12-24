// Low-poly vehicles, cargo and roadside things, built from boxes and cylinders.
// Each model becomes one merged mesh with vertex colours, so a full highway stays cheap to draw.
// Forward is -z. Vehicles are centred on the origin, wheels at y = 0.
(function () {
  const T = THREE;
  const paint = new T.MeshLambertMaterial({ vertexColors: true });
  const glow = new T.MeshBasicMaterial({ vertexColors: true });

  class Kit {
    constructor() { this.pos = []; this.nor = []; this.col = []; }
    add(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
      g = g.index ? g.toNonIndexed() : g;
      g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)).setPosition(x, y, z));
      g.computeVertexNormals();
      const c = new T.Color(color), p = g.attributes.position.array, n = g.attributes.normal.array;
      for (let i = 0; i < p.length; i += 3) { this.pos.push(p[i], p[i + 1], p[i + 2]); this.nor.push(n[i], n[i + 1], n[i + 2]); this.col.push(c.r, c.g, c.b); }
      return this;
    }
    // y is the bottom. o.w / o.l shrink the top, o.dz slides it: that is how windshields and hoods get their slope.
    box(color, x, y, z, w, h, l, o) {
      const g = new T.BoxGeometry(w, h, l);
      if (o) { const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * (o.w ?? 1)); p.setZ(i, p.getZ(i) * (o.l ?? 1) + (o.dz || 0)); } }
      return this.add(g, color, x, y + h / 2, z, o?.rx, o?.ry, o?.rz);
    }
    cyl(color, x, y, z, r, h, o = {}) { return this.add(new T.CylinderGeometry(o.top ?? r, r, h, o.n || 10), color, x, y + h / 2, z, o.rx, o.ry, o.rz); }
    ball(color, x, y, z, r, d = 0) { return this.add(new T.IcosahedronGeometry(r, d), color, x, y, z); }
    wheel(x, z, r = 0.5, w = 0.4) {
      this.add(new T.CylinderGeometry(r, r, w, 12), 0x1d1c20, x, r, z, 0, 0, Math.PI / 2);
      return this.add(new T.CylinderGeometry(r * 0.5, r * 0.5, w + 0.04, 8), 0xb9bcc2, x, r, z, 0, 0, Math.PI / 2);
    }
    wheels(zs, half, r, w) { for (const z of zs) { this.wheel(-half, z, r, w); this.wheel(half, z, r, w); } return this; }
    geo() {
      const g = new T.BufferGeometry();
      for (const [k, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]]) g.setAttribute(k, new T.Float32BufferAttribute(a, 3));
      return g;
    }
  }
  const cache = {};
  const memo = (key, make) => cache[key] || (cache[key] = make());
  function mesh(key, build, mat = paint) {
    const m = new T.Mesh(memo(key, () => { const k = new Kit(); build(k); return k.geo(); }), mat);
    if (mat === paint) { m.castShadow = true; m.receiveShadow = true; }
    return m;
  }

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
      return new T.MeshLambertMaterial({ map: t });
    });
  }
  function plane(w, h, mat) { return new T.Mesh(memo('P' + w + 'x' + h, () => new T.PlaneGeometry(w, h)), mat); }

  const FLEET = [
    ['MILD HASTE', '#2f6f8f', '#ffffff'], ['EVENTUAL FREIGHT', '#e9e4d6', '#5b2a4a'], ['58 AND PROUD', '#f0c33c', '#2a2118'],
    ['SNAIL & SONS', '#7d9a4e', '#ffffff'], ['PROBABLY TUESDAY', '#e6e8ea', '#1f4e8c'], ['GRAVEL DIRECT', '#7a6a5d', '#ffffff'],
    ['UPHILL BOTH WAYS', '#8f4a63', '#ffffff'], ['NO RUSH LOGISTICS', '#4a5a8a', '#ffe9a8'], ['BEIGE TRANSPORT', '#d3bf9c', '#5a4632'],
    ['STILL GOING', '#3d8f86', '#ffffff']
  ];
  const CABS = [0x4a78a8, 0xf1efe8, 0x6b8f5a, 0x8d5a78, 0xd9b23c, 0x59636e];
  const CARS = [0xe8e6e1, 0x3e6fa3, 0x8b949c, 0x2f3b45, 0x6fa39a, 0xb98a3e, 0x9c6b9e, 0xc9d3da];
  const GLASS = 0x24323d, CHROME = 0xd5d9dd, DARK = 0x2b2a2f;

  // Conventional sleeper tractor. Pivot at its centre; the hitch sits near the back.
  function tractor(color, trim) {
    const g = new T.Group();
    g.add(mesh('cab' + color, k => {
      k.box(DARK, 0, 0.55, 0.6, 1.3, 0.35, 5.6);
      k.box(color, 0, 0.9, -1.9, 1.9, 1.15, 2, { w: 0.86, l: 0.92, dz: 0.08 });             // hood
      k.box(CHROME, 0, 0.75, -2.93, 1.5, 1.1, 0.12); k.box(CHROME, 0, 0.45, -3.05, 2.6, 0.45, 0.3); // grille, bumper
      for (let i = -2; i <= 2; i++) k.box(DARK, i * 0.26, 0.9, -3, 0.08, 0.8, 0.04);
      k.box(color, 0, 0.8, -0.15, 2.45, 1.35, 1.7);                                          // cab
      k.box(GLASS, 0, 2.1, -0.2, 2.35, 0.85, 1.6, { w: 0.9, l: 0.72, dz: 0.2 });
      k.box(color, 0, 2.93, 0.05, 2.12, 0.14, 1.2);
      k.box(color, 0, 0.8, 1.35, 2.5, 2.5, 1.35, { w: 0.94, l: 0.9, dz: 0.05 });            // sleeper
      k.box(trim, 0, 1.35, 0.45, 2.54, 0.22, 3.1); k.box(trim, 0, 2.06, -1.9, 0.5, 0.03, 1.6);
      for (const s of [-1, 1]) {
        k.cyl(CHROME, s * 1.3, 0.9, 0.72, 0.13, 2.9);
        k.cyl(CHROME, s * 1.08, 0.75, 0.5, 0.36, 1.5, { rx: Math.PI / 2 }); k.box(DARK, s * 1.45, 1.95, -0.85, 0.3, 0.6, 0.12);
        k.box(color, s * 1.06, 0.75, -2, 0.42, 0.5, 1.4, { w: 0.8, l: 0.6 });
      }
      k.wheels([-2], 1.08, 0.52, 0.36); k.wheels([2.2, 3.25], 1.05, 0.52, 0.55);
    }));
    g.add(mesh('cabglow', k => {
      for (const s of [-1, 1]) k.box(0xfff3c8, s * 0.98, 0.95, -2.98, 0.36, 0.3, 0.14);
      for (let i = -2; i <= 2; i++) k.box(0xffb648, i * 0.42, 3.07, -0.35, 0.16, 0.09, 0.12);
    }, glow));
    return g;
  }
  // Trailers hang from the hitch: origin at the kingpin, body runs to +z.
  const TL = 10.2;
  function undercarriage(k) {
    k.box(DARK, 0, 0.75, TL / 2 - 0.6, 1, 0.3, TL - 0.6); k.wheels([TL - 3, TL - 1.9], 1.05, 0.52, 0.55);
    k.box(0x55565c, -0.8, 0.2, 2.2, 0.14, 0.8, 0.14); k.box(0x55565c, 0.8, 0.2, 2.2, 0.14, 0.8, 0.14);
    k.box(0xd6d6d6, 0, 0.5, TL - 0.85, 2.5, 0.18, 0.12);
  }
  function trailerLights(g) {
    g.add(mesh('trlamp', k => { for (const s of [-1, 1]) k.box(0xc81e1e, s * 1.02, 0.95, TL - 0.72, 0.5, 0.22, 0.08); }, glow));
    const b = mesh('trbrake', k => { for (const s of [-1, 1]) k.box(0xff5040, s * 1.0, 0.85, TL - 0.7, 0.62, 0.4, 0.14); }, glow);
    b.visible = false; g.add(b); g.userData.brake = b;
  }
  function boxTrailer(livery) {
    const g = new T.Group(), [name, bg, fg] = livery;
    g.add(mesh('trl' + bg, k => {
      undercarriage(k); k.box(bg, 0, 1.05, TL / 2 - 0.8, 2.6, 2.75, TL);
      k.box(0xcfd2d4, 0, 1.1, TL - 0.79, 2.4, 2.6, 0.06); k.box(0x7d8286, 0, 1.1, TL - 0.76, 0.05, 2.6, 0.06);
      for (const s of [-0.45, 0.45]) k.box(0x8b9094, s, 1.2, TL - 0.74, 0.06, 2.4, 0.05);
    }));
    const m = label([name], 1024, 224, bg, fg);
    const roof = plane(TL - 0.6, 2.1, m); roof.rotation.set(-Math.PI / 2, 0, Math.PI / 2); roof.position.set(0, 3.82, TL / 2 - 0.8);
    const l = plane(TL - 0.6, 2.1, m); l.rotation.y = -Math.PI / 2; l.position.set(-1.32, 2.45, TL / 2 - 0.8);
    const r = plane(TL - 0.6, 2.1, m); r.rotation.y = Math.PI / 2; r.position.set(1.32, 2.45, TL / 2 - 0.8);
    g.add(roof, l, r); trailerLights(g); return g;
  }

  // ---- the player's cargo. One "piece" of each doubles as debris when things go badly. ----
  const PIECE = {
    gnomes(k, x, y, z, i = 0) { // facing +z, judging
      const coat = [0x2f6fa8, 0x4f8a45, 0xd9a02e][i % 3];
      k.cyl(coat, x, y, z, 0.3, 0.55, { top: 0.2, n: 7 }); k.ball(0xf0bd98, x, y + 0.66, z, 0.21); k.ball(0xf7f4ec, x, y + 0.5, z + 0.12, 0.2);
      k.cyl(0xcf2f25, x, y + 0.75, z, 0.25, 0.65, { top: 0.01, n: 7 });
    },
    yogurt(k, x, y, z, i = 0) {
      const lid = [0xf07fa0, 0x7f8fe0, 0xf3b13f][i % 3];
      k.cyl(0xfbfaf6, x, y, z, 0.34, 0.8, { top: 0.44, n: 9 }); k.cyl(lid, x, y + 0.8, z, 0.48, 0.09, { n: 9 });
    },
    cake(k, x, y, z) { k.box(0xfffaf0, x, y, z, 0.8, 0.6, 0.8); k.box(0xf4a6b7, x, y + 0.6, z, 0.8, 0.12, 0.8); },
    chairs(k, x, y, z, i = 0) {
      const c = [0x2c5f8a, 0x33363c, 0x9b3f4f][i % 3], a = i * 1.7;
      k.cyl(0x9aa0a6, x, y + 0.08, z, 0.05, 0.4); for (let j = 0; j < 5; j++) k.box(0x44474d, x + Math.cos(a + j * 1.257) * 0.17, y, z + Math.sin(a + j * 1.257) * 0.17, 0.34, 0.08, 0.07, { ry: -(a + j * 1.257) });
      k.box(c, x, y + 0.46, z, 0.6, 0.13, 0.6, { ry: a }); k.box(c, x + Math.sin(a) * 0.29, y + 0.62, z + Math.cos(a) * 0.29, 0.52, 0.68, 0.1, { ry: a });
    },
    bees(k, x, y, z, i = 0) {
      const c = [0xf6efdc, 0xf2c230, 0x9fc7d6][i % 3];
      k.box(c, x, y, z, 0.78, 0.5, 0.82); k.box(c, x, y + 0.53, z, 0.78, 0.42, 0.82); k.box(0x8d9499, x, y + 0.95, z, 0.86, 0.1, 0.9); k.box(0x3a2c1c, x, y + 0.06, z + 0.42, 0.4, 0.07, 0.03);
    },
    truck(k, x, y, z) { k.add(new T.TorusGeometry(0.34, 0.16, 6, 12), 0x26252a, x, y + 0.4, z); }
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
      const cz = 4.1; let yy = y; k.cyl(0xc9a24a, 0, yy, cz, 1.3, 0.1, { n: 20 }); yy += 0.1;
      [[1.22, 0.85], [0.95, 0.8], [0.7, 0.75], [0.46, 0.65]].forEach(([r, h], i) => {
        k.cyl(0xfffaf0, 0, yy, cz, r, h, { n: 20 }); k.cyl(0xf4a6b7, 0, yy + h - 0.1, cz, r + 0.05, 0.13, { n: 20 });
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
      undercarriage(k); k.box(0x9c7448, 0, 1.03, TL / 2 - 0.8, 2.6, 0.16, TL);
      for (let i = 1; i < 10; i++) k.box(0x7f5c37, 0, 1.18, -0.8 + i * TL / 10, 2.6, 0.02, 0.05);
      const rail = id === 'truck' ? 0 : 0.45;
      for (const s of [-1, 1]) { k.box(0xe5402a, s * 1.3, 1.0, TL / 2 - 0.8, 0.09, 0.24, TL); if (rail) { k.box(0xf7ead0, s * 1.3, 1.24 + rail - 0.08, TL / 2 - 0.8, 0.06, 0.09, TL); for (let i = 0; i <= 6; i++) k.box(0xf7ead0, s * 1.3, 1.2, -0.75 + i * (TL - 0.1) / 6, 0.07, rail, 0.07); } }
      k.box(0xe5402a, 0, 1.1, -0.78, 2.6, 1.3, 0.1);
      loadCargo(id, k);
    }));
    if (id === 'truck') { // facing forward, dignity intact
      const t = tractor(0x3f7f78, 0xf3e2b0); t.position.set(0, 1.2, 2.5); g.add(t);
      g.add(mesh('straps', k => { for (const z of [0.6, 5]) k.box(0xf2c230, 0, 1.75, z, 2.62, 0.08, 0.14); }));
    }
    trailerLights(g); return g;
  }

  function blinkers(w, front, back, y) {
    const mk = s => { const b = mesh('bl' + [s, w, front, back, y], k => { k.box(0xffa21a, s * w, y, front, 0.3, 0.26, 0.3); k.box(0xffa21a, s * w, y, back, 0.3, 0.26, 0.3); }, glow); b.visible = false; return b; };
    return [mk(-1), mk(1)];
  }
  function rig(color, trim, trailer) {
    const g = new T.Group(), cab = tractor(color, trim);
    cab.position.z = -4.35; trailer.position.z = -1.9; g.add(cab, trailer);
    Object.assign(g.userData, { cab, trailer, brake: trailer.userData.brake, blink: blinkers(1.32, -2.7, -2.7, 0.9), blinkBack: blinkers(1.32, 9.3, 9.3, 0.9) });
    cab.add(...g.userData.blink); trailer.add(...g.userData.blinkBack); return g;
  }

  function car(type, color) {
    const g = new T.Group(), tall = { van: 1, camper: 1, box: 1 }[type], L = ROAD.TYPES[type].len, W = ROAD.TYPES[type].wid, h = L / 2;
    if (type === 'box') {
      g.add(mesh('box' + color, k => {
        k.box(DARK, 0, 0.5, 0, 1.6, 0.35, 7.6); k.box(color, 0, 0.7, -2.95, 2.3, 1.1, 1.9); k.box(GLASS, 0, 1.8, -2.85, 2.2, 0.8, 1.7, { w: 0.92, l: 0.75, dz: 0.18 }); k.box(color, 0, 2.55, -2.65, 2, 0.12, 1.2);
        k.box(0xece8df, 0, 0.95, 1.05, 2.45, 2.5, 5.7); k.box(color, 0, 1.5, 1.05, 2.49, 0.4, 5.5); k.box(color, 0, 3.45, 1.05, 0.7, 0.03, 5.5); k.box(0xb9bcc0, 0, 1.05, 3.92, 2.1, 2.2, 0.05);
        k.box(CHROME, 0, 0.45, -3.95, 2.3, 0.35, 0.2); k.wheels([-2.8, 2.5], 1.0, 0.48, 0.4);
      }));
    } else if (type === 'camper') {
      g.add(mesh('camper' + color, k => {
        k.box(0xf3ecdb, 0, 0.6, 0.3, 2.4, 2.2, 6.8); k.box(color, 0, 1.15, 0.3, 2.44, 0.35, 6.8); k.box(GLASS, 0, 1.55, -3.05, 2.1, 0.85, 0.4, { l: 0.4, dz: 0.1 }); k.box(0xf3ecdb, 0, 0.55, -3.3, 2.2, 0.9, 0.8, { l: 0.7, dz: 0.1 });
        k.box(GLASS, 0, 1.6, 0.6, 2.45, 0.6, 1.4); k.box(0xd8d3c4, 0, 2.8, 1.2, 1.1, 0.25, 1); k.box(0xd8d3c4, 0.5, 2.8, -1.2, 0.7, 0.14, 0.7);
        k.box(0xd3423a, -0.45, 0.9, 3.85, 0.9, 0.9, 0.1); k.cyl(DARK, 0.6, 0.85, 3.8, 0.42, 0.2, { rx: Math.PI / 2 }); k.wheels([-2.2, 2.3], 1.0, 0.45, 0.35);
      }));
    } else {
      g.add(mesh(type + color, k => {
        const low = type === 'sports' ? 0.85 : 1;
        k.box(color, 0, 0.35, 0, W, 0.62 * low, L, { w: 0.95, l: 0.96 });
        if (type === 'van') { k.box(GLASS, 0, 0.95, 0.35, W * 0.94, 0.75, L * 0.8, { w: 0.88, l: 0.86, dz: 0.12 }); k.box(color, 0, 1.68, 0.5, W * 0.84, 0.1, L * 0.69); k.box(0x55585e, -0.6, 1.78, 0.5, 0.07, 0.08, 2.8); k.box(0x55585e, 0.6, 1.78, 0.5, 0.07, 0.08, 2.8); }
        else if (type === 'pickup') { k.box(GLASS, 0, 0.95, -0.45, W * 0.9, 0.62, 1.8, { w: 0.86, l: 0.7, dz: 0.1 }); k.box(color, 0, 1.55, -0.35, W * 0.78, 0.09, 1.25); k.box(0x34363b, 0, 0.92, 1.6, W * 0.78, 0.07, 1.8); for (const s of [-1, 1]) k.box(color, s * W * 0.43, 0.95, 1.6, 0.16, 0.24, 2); k.box(color, 0, 0.95, 2.52, W * 0.85, 0.24, 0.12); }
        else { const cl = type === 'hatch' ? 2.4 : 2.3, cz = type === 'hatch' ? 0.55 : 0.25, ch = 0.55 * low; k.box(GLASS, 0, 0.35 + 0.6 * low, cz, W * 0.88, ch, cl, { w: 0.84, l: 0.66, dz: 0.05 }); k.box(color, 0, 0.33 + 0.6 * low + ch, cz + 0.05, W * 0.74, 0.08, cl * 0.64); }
        if (type === 'sports') { k.box(DARK, 0, 1.08, h - 0.3, W * 0.9, 0.06, 0.4); for (const s of [-0.3, 0.3]) k.box(0xf5f3ee, s, 0.35 + 0.53, -1.4, 0.22, 0.02, 1.4); }
        k.box(DARK, 0, 0.32, -h + 0.02, W * 0.9, 0.2, 0.16); k.box(DARK, 0, 0.32, h - 0.02, W * 0.9, 0.2, 0.16);
        k.wheels([-L * 0.3, L * 0.3], W / 2 - 0.12, 0.36, 0.3);
      }));
    }
    g.add(mesh('cl' + type, k => { const y = tall ? 0.85 : 0.68; for (const s of [-1, 1]) { k.box(0xfff3c8, s * W * 0.36, y, -h + 0.02, 0.36, 0.2, 0.16); k.box(0xc01c1c, s * W * 0.36, y, h - 0.03, 0.38, 0.2, 0.16); } }, glow));
    const b = mesh('cb' + type, k => { for (const s of [-1, 1]) k.box(0xff5040, s * W * 0.36, tall ? 0.8 : 0.64, h, 0.46, 0.3, 0.16); }, glow); b.visible = false;
    const bl = blinkers(W * 0.47, -h + 0.1, h - 0.1, 0.72); g.add(b, ...bl); Object.assign(g.userData, { brake: b, blink: bl }); return g;
  }

  const hex = s => parseInt(s.slice(1), 16);
  function vehicle(v) {
    if (v.type === 'semi') { const i = v.id * 3 % FLEET.length; return rig(CABS[(i * 5 + 1) % CABS.length], 0xf3efe4, boxTrailer(FLEET[i])); }
    const pal = v.type === 'camper' ? [0x8a5a3a, 0x4a7f8f, 0xc9853a] : v.type === 'box' ? CABS : CARS;
    return car(v.type, pal[Math.floor(v.tint * pal.length)]);
  }

  // ---- roadside ----
  const SIGNS = [
    ['HOT COFFEE 14 MI', 'WARM COFFEE 2 MI'], ["WORLD'S SECOND", 'LARGEST FORK'], ['YOU ARE PASSING', 'THIS SIGN'], ['REST AREA', 'SOMEWHAT RESTFUL'],
    ['PIE'], ['SLOWER TRAFFIC', 'YOU KNOW WHO YOU ARE'], ['NEXT EXIT', 'THE ONE AFTER THIS'], ['HAVE YOU TRIED', 'ANOTHER LANE']
  ];
  const SCENERY = {
    cactus: k => { k.cyl(0x4f7f4a, 0, 0, 0, 0.45, 4, { top: 0.38, n: 8 }); k.box(0x4f7f4a, 0.8, 1.6, 0, 1.2, 0.5, 0.5); k.cyl(0x4f7f4a, 1.3, 1.7, 0, 0.3, 1.6, { n: 7 }); k.box(0x4f7f4a, -0.7, 2.2, 0, 1, 0.45, 0.45); k.cyl(0x4f7f4a, -1.1, 2.3, 0, 0.27, 1.2, { n: 7 }); },
    rock: k => { k.add(new T.DodecahedronGeometry(1.6, 0).scale(1.3, 0.7, 1), 0xb26a45, 0, 0.7, 0); k.add(new T.DodecahedronGeometry(0.8, 0), 0x9c5a3b, 1.8, 0.4, 0.6); },
    greyrock: k => { k.add(new T.DodecahedronGeometry(1.4, 0).scale(1.3, 0.7, 1), 0x8f959b, 0, 0.6, 0); },
    oak: k => { k.cyl(0x6b4a30, 0, 0, 0, 0.35, 2); k.ball(0x5f8f3f, 0, 3.4, 0, 2, 1); k.ball(0x6f9f48, 1.1, 2.8, 0.5, 1.3, 1); },
    hay: k => { k.cyl(0xe0b94f, 0, 0.1, 0, 1, 1.5, { rz: Math.PI / 2, n: 14 }); k.cyl(0xc79d38, 0, 0.1, 0, 0.5, 1.54, { rz: Math.PI / 2, n: 10 }); },
    barn: k => { k.box(0xa63a2c, 0, 0, 0, 7, 4, 9); k.add(new T.CylinderGeometry(4.4, 4.4, 9.4, 3), 0x5b5f66, 0, 4.9, 0, Math.PI / 2, Math.PI, 0); k.box(0xf4ede0, 0, 0, 4.52, 2.6, 2.8, 0.1); k.cyl(0xc3c8cc, 5.6, 0, -2, 1.6, 8, { n: 14 }); k.ball(0xaab0b5, 5.6, 8, -2, 1.6, 1); },
    cow: k => { k.box(0xf4f1ea, 0, 0.8, 0, 0.9, 0.9, 1.9); k.box(0x2b2a2c, 0.2, 1.1, 0.2, 0.75, 0.62, 0.8); k.box(0xf4f1ea, 0, 1.3, -1.2, 0.55, 0.6, 0.7); k.box(0xe9a9a0, 0, 1.3, -1.58, 0.5, 0.28, 0.1); for (const [x, z] of [[-.3, -.7], [.3, -.7], [-.3, .7], [.3, .7]]) k.box(0x4a4038, x, 0, z, 0.2, 0.85, 0.2); },
    pine: k => { k.cyl(0x5c4030, 0, 0, 0, 0.3, 1.4); k.cyl(0x2f5f47, 0, 1.1, 0, 2, 2.6, { top: 0.6, n: 8 }); k.cyl(0x376b50, 0, 2.9, 0, 1.5, 2.3, { top: 0.4, n: 8 }); k.cyl(0x3f7759, 0, 4.6, 0, 1, 2.2, { top: 0.01, n: 8 }); },
    snowpine: k => { k.cyl(0x5c4030, 0, 0, 0, 0.3, 1.4); k.cyl(0x3b6458, 0, 1.1, 0, 2, 1.4, { top: 1.2, n: 8 }); k.cyl(0xf4f8fb, 0, 2.4, 0, 1.4, 1.3, { top: 0.5, n: 8 }); k.cyl(0x3b6458, 0, 3.3, 0, 1.4, 1, { top: 0.9, n: 8 }); k.cyl(0xf4f8fb, 0, 4.2, 0, 1.1, 2, { top: 0.01, n: 8 }); },
    snowman: k => { k.ball(0xffffff, 0, 0.8, 0, 1, 1); k.ball(0xffffff, 0, 2.1, 0, 0.72, 1); k.ball(0xffffff, 0, 3.1, 0, 0.5, 1); k.cyl(0x26262b, 0, 3.45, 0, 0.42, 0.6); k.cyl(0x26262b, 0, 3.42, 0, 0.65, 0.07); k.cyl(0xf08a2c, 0, 3, 0.6, 0.1, 0.6, { rx: Math.PI / 2, top: 0.01 }); },
    tower: k => tower(k, 0x8a5f6e, 14, 3), tower2: k => tower(k, 0x5e6687, 20, 11), tower3: k => tower(k, 0xb07a5c, 9, 7),
    lamp: k => { k.cyl(0x6a6d75, 0, 0, 0, 0.12, 7); k.box(0x6a6d75, 0, 7, 0, 2.4, 0.12, 0.14); k.box(0xffe9b0, -1.1, 6.86, 0, 0.7, 0.14, 0.3); k.box(0xffe9b0, 1.1, 6.86, 0, 0.7, 0.14, 0.3); }
  };
  function tower(k, c, h, seed) {
    k.box(c, 0, 0, 0, 8, h, 8); k.box(0x4d4a55, 1, h, 1, 2.4, 1, 2.4); k.box(0xcfc3b0, 0, h, 0, 8.3, 0.25, 8.3);
    for (let f = 0; f < h / 2 - 1; f++) for (let i = 0; i < 3; i++) for (const side of [0, 1, 2]) {
      const lit = (f * 7 + i * 5 + side * 3 + seed) % 4 < 2 ? 0xffd98a : 0x3a4257, p = (i - 1) * 2.4;
      if (side === 0) k.box(lit, p, 1.2 + f * 2, 4.01, 1.3, 1.1, 0.05); else k.box(lit, side === 1 ? 4.01 : -4.01, 1.2 + f * 2, p, 0.05, 1.1, 1.3);
    }
  }
  function prop(name) { return mesh('S' + name, SCENERY[name]); }
  function billboard(i) {
    const g = new T.Group(), green = i % 3 === 1;
    const p = plane(9, 4.2, label(SIGNS[i % SIGNS.length], 512, 240, green ? '#0b6b45' : '#fbf3df', green ? '#ffffff' : '#b3311f', { border: true }));
    p.position.y = 4.4; p.rotation.x = -0.35;
    g.add(p, mesh('bbpost', k => { k.box(0x6d5540, -3, 0, -0.5, 0.35, 5, 0.35); k.box(0x6d5540, 3, 0, -0.5, 0.35, 5, 0.35); k.box(0x4e4a48, 0, 2.4, -0.25, 9.3, 4, 0.12, { rx: -0.35 }); }));
    return g;
  }
  window.MODELS = {
    vehicle, prop, billboard, SIGNS: SIGNS.length,
    player: id => rig(0xe5402a, 0xf7ead0, flatbed(id)),
    piece: id => mesh('piece' + id, k => PIECE[id](k, 0, 0, 0)), Kit, paint, glow
  };
})();

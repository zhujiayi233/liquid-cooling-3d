/* scene.js: the four three.js scenes. Reads the current slider values (V) and model results (R) set by app.js. */
(function (root) {
'use strict';
let V = {}, R = {};
const f0 = x => Math.round(x).toLocaleString('zh-CN'), f1 = x => (Math.round(x * 10) / 10).toFixed(1);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* temperature to colour: blue 20°C, cyan 35, yellow 50, orange 65, red 85 */
const ST = [[20, .16, .42, 1], [35, .22, .78, 1], [50, .97, .88, .36], [65, 1, .55, .16], [85, 1, .2, .15]];
function tcw(t, a, i) {
  let s0 = ST[0], s1 = ST[0], k = 0;
  if (t > ST[0][0]) { s0 = s1 = ST[ST.length - 1]; for (let j = 1; j < ST.length; j++) { if (t <= ST[j][0]) { s0 = ST[j - 1]; s1 = ST[j]; k = (t - s0[0]) / (s1[0] - s0[0]); break; } } }
  a[i] = s0[1] + (s1[1] - s0[1]) * k; a[i + 1] = s0[2] + (s1[2] - s0[2]) * k; a[i + 2] = s0[3] + (s1[3] - s0[3]) * k;
}
const tc = t => { const a = [0, 0, 0]; tcw(t, a, 0); return a; };
const tcss = t => 'rgb(' + tc(t).map(x => Math.round(x * 255)).join(',') + ')';

function init(el) {
  if (!root.THREE || !THREE.OrbitControls) return null;
  const { view, cv, lbBox } = el;
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x09141a); scene.fog = new THREE.Fog(0x09141a, 22, 48);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  const controls = new THREE.OrbitControls(camera, cv); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 4; controls.maxDistance = 32;
  scene.add(new THREE.HemisphereLight(0xd6ecff, 0x1a2428, 0.75));
  const dl = new THREE.DirectionalLight(0xffffff, 0.95); dl.position.set(-6, 11, 8); scene.add(dl);
  const dl2 = new THREE.DirectionalLight(0x88bbff, 0.3); dl2.position.set(8, 4, -6); scene.add(dl2);
  const grid = new THREE.GridHelper(44, 44, 0x1f3843, 0x142730); scene.add(grid);
  const rootG = new THREE.Group(); scene.add(rootG);
  function resize() { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(view);

  const dc = document.createElement('canvas'); dc.width = dc.height = 64;
  { const x = dc.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  const DOT = new THREE.CanvasTexture(dc);

  const P3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const Mt = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .7, metalness: .1 }, o || {}));
  const glass = () => Mt(0x9fd8ff, { transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide, roughness: .1 });
  const tubeMat = () => Mt(0xbfe6ff, { transparent: true, opacity: .15, depthWrite: false, roughness: .2 });
  const copperT = () => Mt(0xd08a55, { transparent: true, opacity: .45, metalness: .6, roughness: .3, depthWrite: false });
  const pcbM = () => Mt(0x183a32, { roughness: .85 });
  function box(w, h, d, m, x, y, z) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); rootG.add(o); return o; }
  function cyl(r, h, m, x, y, z, rz) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), m); o.position.set(x, y, z); if (rz) o.rotation.z = Math.PI / 2; rootG.add(o); return o; }
  function edges(o, c, op) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: op })); l.position.copy(o.position); l.rotation.copy(o.rotation); rootG.add(l); return l; }
  function pts(n, size) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p[i * 3 + 1] = -100;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const o = new THREE.Points(g, new THREE.PointsMaterial({ size, map: DOT, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    o.frustumCulled = false; rootG.add(o); return o;
  }
  /* particles travelling along a pipe; T(u) gives the temperature at curve position u */
  function flow(P, n, size, r, o) {
    o = o || {}; const cl = !!o.closed;
    const curve = new THREE.CatmullRomCurve3(P, cl, 'catmullrom', 0.08); curve.arcLengthDivisions = 4000;
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
    const tot = cum[cum.length - 1] + (cl ? P[0].distanceTo(P[P.length - 1]) : 0), up = cum.map(c => c / tot), L = curve.getLength();
    rootG.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(64, Math.round(L * 20)), o.tr || r * 1.4, 10, cl), o.mat || tubeMat()));
    const ps = pts(n, size), off = new Float32Array(n), jit = [];
    for (let i = 0; i < n; i++) { off[i] = Math.random(); const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * r; jit.push(P3(Math.cos(a) * rr, (Math.random() - .5) * r * 1.6, Math.sin(a) * rr)); }
    const pos = ps.geometry.attributes.position, col = ps.geometry.attributes.color, tmp = P3(0, 0, 0);
    return { up, update(dt, speed, T) {
      for (let i = 0; i < n; i++) { off[i] = (off[i] + dt * speed / L) % 1; curve.getPointAt(off[i], tmp); tmp.add(jit[i]); pos.array[i * 3] = tmp.x; pos.array[i * 3 + 1] = tmp.y; pos.array[i * 3 + 2] = tmp.z; tcw(T(off[i]), col.array, i * 3); }
      pos.needsUpdate = true; col.needsUpdate = true;
    } };
  }
  function ramp(T0, segs) { return u => { let T = T0(); for (const s of segs) { if (u > s.a) T += s.d() * Math.min(1, (u - s.a) / (s.b - s.a)); } return T; }; }

  let labels = []; const LV = P3(0, 0, 0);
  function lab(p, t, c) { const e = document.createElement('div'); e.className = 'lb' + (c ? ' ' + c : ''); lbBox.appendChild(e); const L = { el: e, p, fn: typeof t === 'function' ? t : null, t: '' }; if (!L.fn) e.textContent = t; labels.push(L); }
  function placeLabels() {
    const w = view.clientWidth, h = view.clientHeight;
    for (const L of labels) {
      if (L.fn) { const t = L.fn(); if (t !== L.t) { L.t = t; L.el.textContent = t; } }
      LV.copy(L.p).project(camera);
      const vis = LV.z < 1 && Math.abs(LV.x) < 1.05 && Math.abs(LV.y) < 1.05;
      L.el.style.display = vis ? '' : 'none';
      if (vis) L.el.style.transform = `translate(${(LV.x * .5 + .5) * w}px,${(-LV.y * .5 + .5) * h}px) translate(-50%,-100%)`;
    }
  }
  function glow(m, t, k) { const c = tc(t); m.emissive.setRGB(c[0], c[1], c[2]); m.emissiveIntensity = k; }

  const BUILD = {
  'cold-plate'() {
    grid.position.y = -0.3;
    box(9.6, 0.14, 5.8, pcbM(), 0, 0, 0);
    for (const c of [-2.2, 2.2]) for (let i = 0; i < 6; i++) box(0.26, 0.2, 0.26, Mt(0x4a5358), c - 0.95 + i * 0.38, 0.17, -1.75);
    for (let i = 0; i < 8; i++) box(2.6, 0.42, 0.07, Mt(0x1f2c33), i < 4 ? -2.2 : 2.2, 0.28, 1.95 + (i % 4) * 0.2);
    const dies = [];
    for (const c of [-2.2, 2.2]) {
      box(2.4, 0.1, 2.4, Mt(0x2a3136), c, 0.12, 0);
      dies.push(box(1.5, 0.1, 1.5, Mt(0x30363a, { emissive: 0xff5500, emissiveIntensity: .8 }), c, 0.22, 0).material);
      box(1.7, 0.04, 1.7, Mt(0x9aa4a9, { roughness: .4 }), c, 0.29, 0);
      const pl = box(2.2, 0.5, 2.2, Mt(0xc9824f, { metalness: .6, roughness: .35, transparent: true, opacity: .26, depthWrite: false }), c, 0.56, 0); edges(pl, 0xf0a46c, .9);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.07, 0.62, Mt(0x9aa4a9, { metalness: .5 }), c + sx * 1.0, 0.6, sz * 1.0);
    }
    cyl(0.16, 0.5, Mt(0x2f86c8), -3.7, 1.1, -4.75).rotation.x = Math.PI / 2;
    cyl(0.16, 0.5, Mt(0xc84a30), 3.7, 1.1, -4.75).rotation.x = Math.PI / 2;
    const Y = 0.56, P = [P3(-3.7, 1.1, -4.6), P3(-3.7, 1.1, -1.7)], zs = [0, 1, 2, 3, 4, 5, 6].map(k => -0.84 + k * 0.28);
    const serp = (c, z) => z.forEach((zz, k) => { const a = c - 0.8, b = c + 0.8; if (k % 2 === 0) P.push(P3(a, Y, zz), P3(b, Y, zz)); else P.push(P3(b, Y, zz), P3(a, Y, zz)); });
    const a1 = P.length; serp(-2.2, zs); const b1 = P.length - 1;
    P.push(P3(-0.8, 0.95, 1.35), P3(0.8, 0.95, 1.35));
    const a2 = P.length; serp(2.2, zs.slice().reverse()); const b2 = P.length - 1;
    P.push(P3(3.7, 1.1, -1.7), P3(3.7, 1.1, -4.6));
    const fl = flow(P, 600, 0.16, 0.06, { tr: 0.09 });
    const T = ramp(() => V.t, [{ a: fl.up[a1], b: fl.up[b1], d: () => R.d }, { a: fl.up[a2], b: fl.up[b2], d: () => R.d }]);
    const nh = 160, hp = pts(nh, 0.12), hx = new Float32Array(nh), hy = new Float32Array(nh), hz = new Float32Array(nh);
    for (let i = 0; i < nh; i++) { hx[i] = (i < nh / 2 ? -2.2 : 2.2) + (Math.random() - .5) * 1.4; hz[i] = (Math.random() - .5) * 1.4; hy[i] = 0.28 + Math.random() * 0.5; }
    lab(P3(-3.7, 1.45, -4.6), () => `进液 ${f0(V.t)}°C`, 'c');
    lab(P3(3.7, 1.45, -4.6), () => `回液 ${f1(R.tout)}°C`, 'h');
    lab(P3(-2.2, 1.05, -0.7), '铜冷板，内部是微通道');
    lab(P3(-2.2, 0.3, 1.25), () => `GPU 1 冷板底面 ${f0(R.tb1)}°C`);
    lab(P3(2.2, 0.3, 1.25), () => `GPU 2 冷板底面 ${f0(R.tb2)}°C`);
    lab(P3(0, 1.15, 1.35), '串联到第二块冷板');
    lab(P3(0, 0.5, -4.6), '快接头，接机柜分液器');
    return { cam: [2.5, 7.2, 8.8], tgt: [0, 0.3, -0.8], update(dt) {
      fl.update(dt, 0.8 + V.q * 0.55, T);
      glow(dies[0], R.tb1, .9); glow(dies[1], R.tb2, .9);
      const pa = hp.geometry.attributes.position.array, ca = hp.geometry.attributes.color.array, sp = 0.2 + V.p / 1500;
      for (let i = 0; i < nh; i++) {
        hy[i] += dt * sp * (0.6 + (i % 7) * 0.1); if (hy[i] > 0.8) hy[i] = 0.28;
        const k = (hy[i] - 0.28) / 0.52, tb = i < nh / 2 ? R.tb1 : R.tb2, tf = V.t + (i < nh / 2 ? R.d * .5 : R.d * 1.5);
        tcw(tb - (tb - tf) * k, ca, i * 3); pa[i * 3] = hx[i]; pa[i * 3 + 1] = hy[i]; pa[i * 3 + 2] = hz[i];
      }
      hp.geometry.attributes.position.needsUpdate = true; hp.geometry.attributes.color.needsUpdate = true;
    } };
  },
  'single-phase'() {
    grid.position.y = -0.8;
    const W = 7, H = 4.6, D = 3.4;
    edges(box(W, H, D, glass(), 0, H / 2, 0), 0x9fc9dc, .55);
    box(W - 0.1, 3.9, D - 0.1, Mt(0xffd27a, { transparent: true, opacity: .06, depthWrite: false }), 0, 1.98, 0);
    const sf = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, D - 0.1), Mt(0xffe1a0, { transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide })); sf.rotation.x = -Math.PI / 2; sf.position.y = 3.93; rootG.add(sf);
    box(W + 0.3, 0.16, D + 0.3, Mt(0x37444a), 0, -0.08, 0);
    const xs = [-2.4, -1.2, 0, 1.2, 2.4], chips = [], finM = Mt(0x9aa6ac, { metalness: .5, roughness: .4 });
    xs.forEach(x => {
      box(0.06, 3.0, 2.7, pcbM(), x, 1.85, 0);
      box(0.1, 0.12, 2.0, Mt(0x5d6a70), x, 3.45, 0);
      [[1.2, -0.55], [2.5, 0.55]].forEach(([y, z]) => {
        const m = Mt(0x7f8a90, { metalness: .5, roughness: .4, emissive: 0xff5500, emissiveIntensity: 0 });
        box(0.1, 0.7, 0.9, m, x + 0.08, y, z);
        for (let f = 0; f < 5; f++) box(0.32, 0.7, 0.03, finM, x + 0.27, y, z - 0.4 + f * 0.2);
        chips.push({ x: x + 0.21, y, z, m });
      });
    });
    cyl(0.07, 6.6, Mt(0x6b7a80), 0, 0.2, 0, true);
    const n = 1500, ip = pts(n, 0.11), px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n);
    const spawn = (i, any) => { px[i] = -3.2 + Math.random() * 6.4; py[i] = any ? 0.2 + Math.random() * 3.6 : 0.2; pz[i] = -1.5 + Math.random() * 3.0; };
    for (let i = 0; i < n; i++) spawn(i, true);
    const ol = flow([P3(3.5, 3.6, 0), P3(4.7, 3.6, 0), P3(4.7, 3.05, 0), P3(4.7, 0.95, 0), P3(4.7, -0.45, 0), P3(-4.3, -0.45, 0), P3(-4.3, 0.2, 0), P3(-3.4, 0.2, 0)], 320, 0.15, 0.07, { tr: 0.12 });
    const To = u => { const a = ol.up[2], b = ol.up[3]; if (u < a) return R.tout; if (u < b) return R.tout - R.d * (u - a) / (b - a); return V.t; };
    edges(box(1.1, 2.3, 1.5, Mt(0x9aa8ae, { transparent: true, opacity: .2, depthWrite: false, metalness: .4 }), 4.7, 2.0, 0), 0xb7c7cd, .6);
    for (let k = 0; k < 7; k++) box(1.0, 2.1, 0.02, Mt(0xb7c3c8, { transparent: true, opacity: .2, depthWrite: false }), 4.7, 2.0, -0.6 + k * 0.2);
    const wl = flow([P3(6.9, 1.15, 0.45), P3(5.0, 1.15, 0.45), P3(5.0, 2.85, 0.45), P3(6.9, 2.85, 0.45)], 150, 0.13, 0.05, { tr: 0.08 });
    const Tw = u => { const a = wl.up[1], b = wl.up[2], t0 = V.t - 6, t1 = t0 + R.d * 0.8; if (u < a) return t0; if (u < b) return t0 + (t1 - t0) * (u - a) / (b - a); return t1; };
    lab(P3(-0.6, 4.3, -1.7), '不导电冷却液，始终是液态');
    lab(P3(4.1, 3.95, 0), () => `出液 ${f1(R.tout)}°C`, 'h');
    lab(P3(-4.3, 0.6, 0), () => `进液 ${f0(V.t)}°C`, 'c');
    lab(P3(4.7, 3.4, 0.8), '换热器（CDU）');
    lab(P3(6.9, 2.2, 0.45), '一次侧冷却水');
    lab(P3(2.62, 2.95, 0.55), () => `芯片约 ${f0(R.tj)}°C（示意）`);
    lab(P3(-2.4, 3.6, 1.0), '服务器竖插在液体里');
    return { cam: [3, 6.8, 11.5], tgt: [0.8, 1.8, 0], update(dt) {
      const vy = 0.12 + V.q / 200 * 0.7, pa = ip.geometry.attributes.position.array, ca = ip.geometry.attributes.color.array;
      for (let i = 0; i < n; i++) {
        py[i] += vy * dt * (0.7 + (i % 5) * 0.15);
        if (py[i] > 3.4) px[i] += dt * (py[i] - 3.3) * 2.2;
        pz[i] += Math.sin(py[i] * 3 + i) * dt * 0.05;
        if (py[i] > 3.88 || px[i] > 3.4) spawn(i, false);
        const base = V.t + R.d * clamp((py[i] - 0.2) / 3.4, 0, 1); let near = 0;
        for (const c of chips) { const dx = px[i] - c.x, dy = py[i] - c.y, dz = pz[i] - c.z, e = Math.exp(-(dx * dx + dy * dy * 0.5 + dz * dz) / 0.12); if (e > near) near = e; }
        tcw(base + (R.tj - base) * 0.75 * near, ca, i * 3); pa[i * 3] = px[i]; pa[i * 3 + 1] = py[i]; pa[i * 3 + 2] = pz[i];
      }
      ip.geometry.attributes.position.needsUpdate = true; ip.geometry.attributes.color.needsUpdate = true;
      ol.update(dt, 0.8 + V.q * 0.025, To); wl.update(dt, 1.2, Tw);
      chips.forEach(c => glow(c.m, R.tj, .6));
    } };
  },
  'two-phase'() {
    grid.position.y = -0.8;
    const W = 7, H = 4.6, D = 3.4, LVL = 2.9;
    edges(box(W, H, D, glass(), 0, H / 2, 0), 0x9fc9dc, .55);
    box(W - 0.1, LVL, D - 0.1, Mt(0xa8dcff, { transparent: true, opacity: .07, depthWrite: false }), 0, LVL / 2, 0);
    box(W - 0.1, H - LVL - 0.05, D - 0.1, Mt(0xd8d0ff, { transparent: true, opacity: .035, depthWrite: false }), 0, LVL + (H - LVL) / 2, 0);
    const sf = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, D - 0.1), Mt(0xbfe8ff, { transparent: true, opacity: .18, depthWrite: false, side: THREE.DoubleSide })); sf.rotation.x = -Math.PI / 2; sf.position.y = LVL; rootG.add(sf);
    box(W + 0.3, 0.16, D + 0.3, Mt(0x37444a), 0, -0.08, 0);
    const xs = [-2.4, -1.2, 0, 1.2, 2.4], chips = [];
    xs.forEach(x => {
      box(0.06, 2.4, 2.6, pcbM(), x, 1.35, 0);
      [[0.85, -0.55], [1.95, 0.55]].forEach(([y, z]) => { const m = Mt(0x3a3f44, { roughness: .9, emissive: 0xff5500, emissiveIntensity: 0 }); box(0.1, 0.55, 0.55, m, x + 0.08, y, z); chips.push({ x: x + 0.14, y, z, m }); });
    });
    const cp = [P3(-4.3, 3.95, -1.2), P3(-3.0, 3.95, -1.2), P3(3.0, 3.95, -1.2), P3(3.0, 3.95, -0.4), P3(-3.0, 3.95, -0.4), P3(-3.0, 3.95, 0.4), P3(3.0, 3.95, 0.4), P3(3.0, 3.95, 1.2), P3(-3.0, 3.95, 1.2), P3(-4.3, 3.95, 1.2)];
    const cl = flow(cp, 440, 0.14, 0.06, { tr: 0.11, mat: copperT() });
    const Tc = ramp(() => V.t, [{ a: cl.up[1], b: cl.up[8], d: () => R.dTw }]);
    const NB = 1000, bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xeaf7ff, transparent: true, opacity: .5, roughness: .05, metalness: .1, depthWrite: false }), NB);
    bub.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bub.frustumCulled = false; rootG.add(bub);
    const bx = new Float32Array(NB), by = new Float32Array(NB), bz = new Float32Array(NB), br = new Float32Array(NB), bv = new Float32Array(NB), bph = new Float32Array(NB), ba = new Uint8Array(NB);
    const NV = 800, vp = pts(NV, 0.2), vx = new Float32Array(NV), vy = new Float32Array(NV), vz = new Float32Array(NV), vs = new Float32Array(NV), va = new Uint8Array(NV);
    const ND = 500, dp = pts(ND, 0.1), dx = new Float32Array(ND), dy = new Float32Array(ND), dz = new Float32Array(ND), dv = new Float32Array(ND), da = new Uint8Array(ND);
    let acc = 0, pb = 0, pv = 0, pd = 0; const dm = new THREE.Object3D();
    const vap = (x, z) => { pv = (pv + 1) % NV; vx[pv] = x; vy[pv] = LVL + 0.05; vz[pv] = z; vs[pv] = 0.4 + Math.random() * 0.35; va[pv] = 1; };
    const drop = (x, z) => { pd = (pd + 1) % ND; dx[pd] = x; dy[pd] = 3.85; dz[pd] = z; dv[pd] = 0; da[pd] = 1; };
    lab(P3(-2.26, 2.4, 0.55), () => `芯片约 ${f0(R.tj)}°C`);
    lab(P3(-0.6, 2.55, -1.3), '芯片表面沸腾，产生气泡');
    lab(P3(2.0, 3.45, -1.65), '蒸气上升');
    lab(P3(0.2, 4.35, -1.2), '冷凝盘管：蒸气遇冷凝结');
    lab(P3(1.8, 3.3, 1.65), '液滴落回液池');
    lab(P3(-3.0, LVL + 0.1, 1.7), () => `液体保持在沸点 ${f1(R.Tsat)}°C`);
    lab(P3(-4.3, 4.3, -1.2), () => `进水 ${f0(V.t)}°C`, 'c');
    lab(P3(-4.3, 4.3, 1.2), () => `出水 ${f1(V.t + R.dTw)}°C`, 'h');
    return { cam: [3.4, 7.2, 13.2], tgt: [0, 2.2, 0], update(dt) {
      cl.update(dt, 0.6 + V.q * 0.05, Tc);
      chips.forEach(c => glow(c.m, R.tj, .7));
      const film = R.film, rmax = film ? 0.13 : 0.06;
      acc += dt * (V.p / 45) * (film ? 1.5 : 1) * chips.length;
      while (acc >= 1) { acc -= 1; pb = (pb + 1) % NB; const c = chips[(Math.random() * chips.length) | 0]; bx[pb] = c.x + 0.02; by[pb] = c.y + (Math.random() - .5) * 0.5; bz[pb] = c.z + (Math.random() - .5) * 0.5; br[pb] = 0.012; bv[pb] = 0.05; bph[pb] = Math.random() * 6; ba[pb] = 1; }
      for (let i = 0; i < NB; i++) {
        if (ba[i]) { bv[i] = Math.min(1.6, bv[i] + dt * 1.6); by[i] += bv[i] * dt; bx[i] += dt * (film ? 0.02 : 0.12) + Math.sin(by[i] * 6 + bph[i]) * 0.003; br[i] = Math.min(rmax, br[i] + dt * 0.06); if (by[i] > LVL - 0.02) { ba[i] = 0; vap(bx[i], bz[i]); } }
        dm.position.set(bx[i], by[i], bz[i]); dm.scale.setScalar(ba[i] ? br[i] : 0.0001); dm.updateMatrix(); bub.setMatrixAt(i, dm.matrix);
      }
      bub.instanceMatrix.needsUpdate = true;
      const vpa = vp.geometry.attributes.position.array, vca = vp.geometry.attributes.color.array, vc = tc(R.Tsat);
      for (let i = 0; i < NV; i++) {
        if (va[i]) { vy[i] += dt * vs[i]; vx[i] += Math.sin(vy[i] * 4 + i) * dt * 0.1; if (vy[i] > 3.8) { va[i] = 0; drop(vx[i], vz[i]); } }
        vpa[i * 3] = vx[i]; vpa[i * 3 + 1] = va[i] ? vy[i] : -100; vpa[i * 3 + 2] = vz[i];
        vca[i * 3] = vc[0] * .35 + .25; vca[i * 3 + 1] = vc[1] * .35 + .25; vca[i * 3 + 2] = vc[2] * .35 + .3;
      }
      vp.geometry.attributes.position.needsUpdate = true; vp.geometry.attributes.color.needsUpdate = true;
      const dpa = dp.geometry.attributes.position.array, dca = dp.geometry.attributes.color.array, dc2 = tc(R.Tsat - 8);
      for (let i = 0; i < ND; i++) {
        if (da[i]) { dv[i] -= dt * 4; dy[i] += dv[i] * dt; if (dy[i] < LVL) da[i] = 0; }
        dpa[i * 3] = dx[i]; dpa[i * 3 + 1] = da[i] ? dy[i] : -100; dpa[i * 3 + 2] = dz[i];
        dca[i * 3] = dc2[0]; dca[i * 3 + 1] = dc2[1]; dca[i * 3 + 2] = dc2[2];
      }
      dp.geometry.attributes.position.needsUpdate = true; dp.geometry.attributes.color.needsUpdate = true;
    } };
  },
  'system'() {
    grid.position.y = 0;
    edges(box(1.8, 4.6, 2.2, Mt(0x1d272c, { transparent: true, opacity: .4, depthWrite: false }), -4.2, 2.3, 0), 0x6f8a96, .6);
    const leds = [];
    for (let k = 0; k < 12; k++) { box(1.7, 0.26, 0.05, Mt(0x2c3b43), -4.2, 0.5 + k * 0.33, 1.12); leds.push(box(0.1, 0.06, 0.02, Mt(0x000000, { emissive: 0x3db8ff, emissiveIntensity: 1 }), -3.5, 0.5 + k * 0.33, 1.15).material); }
    edges(box(1.4, 2.7, 1.4, Mt(0x7d8b92, { transparent: true, opacity: .22, depthWrite: false, metalness: .4 }), 0, 1.35, 0), 0xb7c7cd, .7);
    for (let k = 0; k < 7; k++) box(0.02, 1.9, 1.0, Mt(0xb7c3c8, { transparent: true, opacity: .18, depthWrite: false }), -0.3 + k * 0.1, 1.4, 0);
    cyl(0.28, 0.55, Mt(0x3d6f8a, { metalness: .4 }), -1.5, 0.5, 0.3);
    edges(box(0.12, 5.2, 4.4, Mt(0x9fb3bc, { transparent: true, opacity: .06, depthWrite: false }), 2.4, 2.6, 0), 0x9fb3bc, .35);
    edges(box(2.8, 0.9, 2.6, Mt(0x6e7c83, { transparent: true, opacity: .25, depthWrite: false }), 5.5, 2.6, 0), 0xb7c7cd, .6);
    for (const lx of [4.25, 6.75]) for (const lz of [-1.15, 1.15]) cyl(0.06, 2.15, Mt(0x6e7c83), lx, 1.08, lz);
    const fans = [];
    for (const fx of [4.85, 6.15]) {
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.18, 28, 1, true), Mt(0x8b989e, { side: THREE.DoubleSide, metalness: .4 })); sh.position.set(fx, 3.14, 0); rootG.add(sh);
      const g = new THREE.Group(); g.position.set(fx, 3.12, 0);
      for (let b = 0; b < 4; b++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.02, 0.2), Mt(0x2d3a40)); bl.rotation.y = b * Math.PI / 4; bl.rotation.x = 0.25; g.add(bl); }
      rootG.add(g); fans.push(g);
    }
    const sl = flow([P3(-4.0, 0.5, 0.35), P3(-4.0, 4.1, 0.35), P3(-2.4, 4.1, 0.35), P3(-2.4, 2.35, 0.35), P3(-0.25, 2.35, 0.3), P3(-0.25, 0.5, 0.3), P3(-1.5, 0.5, 0.3)], 520, 0.16, 0.08, { tr: 0.12, closed: true });
    const Ts = ramp(() => R.Ts, [{ a: sl.up[0], b: sl.up[1], d: () => R.d }, { a: sl.up[4], b: sl.up[5], d: () => -R.d }]);
    const QP = [P3(0.25, 0.5, -0.3), P3(0.25, 2.35, -0.3), P3(1.3, 2.35, -0.3), P3(1.3, 3.5, -0.3), P3(4.3, 3.5, -0.3), P3(4.35, 2.6, -0.9), P3(6.65, 2.6, -0.9), P3(6.65, 2.6, 0), P3(4.35, 2.6, 0), P3(4.35, 2.6, 0.9), P3(6.65, 2.6, 0.9), P3(7.1, 2.6, 0.9), P3(7.1, 0.3, 0.9), P3(7.1, 0.3, -0.3), P3(1.3, 0.3, -0.3)];
    const pl = flow(QP, 620, 0.16, 0.08, { tr: 0.12, closed: true });
    const Tq = ramp(() => R.Tp, [{ a: pl.up[0], b: pl.up[1], d: () => R.dTp }, { a: pl.up[5], b: pl.up[10], d: () => -R.dTp }]);
    const na = 280, ap = pts(na, 0.22), ax = new Float32Array(na), ay = new Float32Array(na), az = new Float32Array(na);
    const aspawn = (i, any) => { const fx = i % 2 ? 4.85 : 6.15, a = Math.random() * 6.283, r = Math.random() * 0.55; ax[i] = fx + Math.cos(a) * r; az[i] = Math.sin(a) * r; ay[i] = any ? 3.2 + Math.random() * 2.4 : 3.2; };
    for (let i = 0; i < na; i++) aspawn(i, true);
    lab(P3(-4.2, 4.95, 0), '服务器机柜（冷板液冷）');
    lab(P3(-2.4, 4.45, 0.35), () => `二次侧回液 ${f1(R.Tr)}°C`, 'h');
    lab(P3(-3.0, 0.85, 0.35), () => `二次侧供液 ${f1(R.Ts)}°C`, 'c');
    lab(P3(-1.5, 0.05, 0.3), '循环泵');
    lab(P3(0, 3.05, 0), 'CDU · 板式换热器');
    lab(P3(1.3, 3.85, -0.3), () => `一次侧回水 ${f1(R.Tpr)}°C`, 'h');
    lab(P3(4.2, 0.7, -0.3), () => `一次侧供水 ${f1(R.Tp)}°C`, 'c');
    lab(P3(5.5, 5.75, 0), '干冷器：热量排进室外空气');
    lab(P3(2.4, 5.45, 0), '机房外墙');
    lab(P3(-1.4, 0.1, 1.9), '机房内 · 二次侧');
    lab(P3(5.2, 0.1, 1.9), '室外 · 一次侧');
    return { cam: [1.5, 9.5, 19.5], tgt: [1.2, 2.2, 0], update(dt) {
      sl.update(dt, 1.0 + V.q * 0.012, Ts); pl.update(dt, 1.6, Tq);
      fans.forEach(f => f.rotation.y += dt * (4 + V.p * 0.05));
      leds.forEach(m => glow(m, R.Tr, 1));
      const pa = ap.geometry.attributes.position.array, ca = ap.geometry.attributes.color.array;
      for (let i = 0; i < na; i++) {
        ay[i] += dt * (1.0 + (i % 4) * 0.2); if (ay[i] > 5.6) aspawn(i, false);
        const k = (ay[i] - 3.2) / 2.4, t = (R.Tpr - 2) * (1 - k) + V.t * k, c = tc(t), fade = (1 - k) * 0.55;
        ca[i * 3] = c[0] * fade; ca[i * 3 + 1] = c[1] * fade; ca[i * 3 + 2] = c[2] * fade; pa[i * 3] = ax[i]; pa[i * 3 + 1] = ay[i]; pa[i * 3 + 2] = az[i];
      }
      ap.geometry.attributes.position.needsUpdate = true; ap.geometry.attributes.color.needsUpdate = true;
    } };
  } };

  let cur = null, running = true, last = performance.now();
  function clearScene() { rootG.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); }); rootG.clear(); lbBox.textContent = ''; labels = []; }
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (cur) cur.update(running ? dt : 0);
    controls.update(); renderer.render(scene, camera); placeLabels();
  }
  resize(); requestAnimationFrame(loop);
  return {
    setMode(id, v, r) { V = v; R = r; clearScene(); cur = BUILD[id](); camera.position.set(...cur.cam); controls.target.set(...cur.tgt); controls.update(); cur.update(0.016); },
    setState(v, r) { V = v; R = r; },
    setRunning(b) { running = b; }
  };
}

root.LCScene = { init, tc, tcss };
})(window);

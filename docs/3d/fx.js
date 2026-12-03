// Ефекти вмінь (docs/3d/fx/fx.json ← tools/export_fx.py з .gfx клієнта). Спрощений рушій:
// частинки (точка/коробка/еліпсоїд/циліндр), декалі (до камери / площина), кільця, вкладені ефекти, ключові точки
// (позиція, колір, масштаб). Світло, звук, моделі, шлейфи й блискавки — не відтворюємо (шлейф/блискавка — сяйвом).
import * as THREE from "three";

const V = 6;
let FX = null, MAP = null, loading = null;
export function fxReady() {
  if (!loading) loading = Promise.all([
    fetch(`3d/fx/fx.json?v=${V}`).then((r) => r.json()), fetch(`3d/fx/map.json?v=${V}`).then((r) => r.json()),
  ]).then(([a, b]) => { FX = a; MAP = b; });
  return loading;
}
export const fxMap = (file) => (MAP && MAP[file]) || null;

const texCache = {};
const tex = (id) => texCache[id] || (texCache[id] = new THREE.TextureLoader().load(`3d/fx/t/${id}.png`, (t) => { t.colorSpace = THREE.SRGBColorSpace; }));
// для частинок (власний шейдер без перетворення кольору на виході) — «сирі» значення, як у грі; з sRGB-декодуванням
// темні текстури вогню ставали ще вп'ятеро темнішими й частинок майже не було видно
const rawCache = {};
const texRaw = (id) => rawCache[id] || (rawCache[id] = new THREE.TextureLoader().load(`3d/fx/t/${id}.png`));

// --- частинки: один Points на випромінювач, атрибути колір (rgba) і розмір ---
// розмір частинки — у метрах простору ефекту: × масштаб вузла (світовий) × проєкція (px на метр на відстані 1)
// 3d.html малює з логарифмічним буфером глибини: свій шейдер мусить писати глибину так само (logdepthbuf…),
// інакше частинки програють тест глибини й не видно жодної
const PVERT = `#include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 pc; attribute float ps; varying vec4 vC; uniform float uVH;
  void main() { vC = pc; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
    float ws = length(modelMatrix[0].xyz);
    gl_PointSize = clamp(ps * ws * projectionMatrix[1][1] * uVH * 0.5 / max(-mv.z, 0.1), 0.0, 256.0); }`;
// висота вікна в пікселях (оновлює 3d.html при зміні розміру)
export const fxViewport = { value: 600 };
const PFRAG = `#include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D map; uniform bool hasMap; varying vec4 vC;
  void main() {
    #include <logdepthbuf_fragment>
    vec4 t = hasMap ? texture2D(map, gl_PointCoord) : vec4(1.0, 1.0, 1.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
    gl_FragColor = t * vC; if (gl_FragColor.a < 0.01) discard; }`;

const lerp = (a, b, f) => a + (b - a) * f;
const MAXP = 120;

// стан ключових точок елемента в момент t (мс від старту елемента)
function kpState(e, t) {
  const kp = e.kp && e.kp.length ? e.kp : [{ d: -1 }];
  let acc = 0;
  for (let i = 0; i < kp.length; i++) {
    const k = kp[i], d = k.d < 0 ? Infinity : k.d;
    if (t <= acc + d || i === kp.length - 1) {
      const n = kp[i + 1] || k, f = d === Infinity || d === 0 ? 0 : Math.min(1, (t - acc) / d);
      const p0 = k.p || [0, 0, 0], p1 = n.p || p0, c0 = k.c || [1, 1, 1, 1], c1 = n.c || c0;
      const dt = Math.max(0, t - acc) / 1000, cd = k.cd || [0, 0, 0, 0];
      return {
        p: [lerp(p0[0], p1[0], f), lerp(p0[1], p1[1], f), -lerp(p0[2], p1[2], f)],          // Z = −z, як у моделях
        c: [0, 1, 2, 3].map((j) => Math.min(1, Math.max(0, lerp(c0[j], c1[j], f) + cd[j] / 255 * dt))),
        s: Math.max(0, lerp(k.s ?? 1, n.s ?? k.s ?? 1, f) + (k.sd ? k.sd[0] * dt : 0)),
        q: k.q || [0, 0, 0, 1],
      };
    }
    acc += d;
  }
  return { p: [0, 0, 0], c: [1, 1, 1, 1], s: 1, q: [0, 0, 0, 1] };
}
const elDur = (e) => { if (!e.kp || !e.kp.length) return 1500; let s = 0; for (const k of e.kp) { if (k.d < 0) return Infinity; s += k.d; } return s || 1500; };

class Emitter {
  constructor(e, root) {
    this.e = e; this.n = 0; this.acc = 0;
    const cap = Math.min(MAXP, e.q > 0 ? e.q : MAXP);
    this.cap = cap;
    this.pos = new Float32Array(cap * 3); this.vel = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4);
    this.base = new Float32Array(cap * 4); this.size = new Float32Array(cap); this.sz0 = new Float32Array(cap);
    this.life = new Float32Array(cap); this.age = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("pc", new THREE.BufferAttribute(this.col, 4));
    g.setAttribute("ps", new THREE.BufferAttribute(this.size, 1));
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false,
      blending: e.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: e.tex ? texRaw(e.tex) : null }, hasMap: { value: !!e.tex }, uVH: fxViewport } });
    this.obj = new THREE.Points(g, m); this.obj.frustumCulled = false;
    root.add(this.obj);
  }
  update(dt, st, emitting) {
    const e = this.e;
    if (emitting) {
      this.acc += dt * Math.min(e.rate || 10, 400);
      while (this.acc >= 1) { this.acc--; this.spawn(st); }
    }
    let alive = 0;
    const aff = e.aff || [];
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) continue;
      const j = alive;
      // ущільнюємо масиви живих частинок
      for (let k = 0; k < 3; k++) { this.pos[j * 3 + k] = this.pos[i * 3 + k]; this.vel[j * 3 + k] = this.vel[i * 3 + k]; }
      for (let k = 0; k < 4; k++) this.base[j * 4 + k] = this.base[i * 4 + k];
      this.sz0[j] = this.sz0[i]; this.age[j] = this.age[i]; this.life[j] = this.life[i];
      const a = this.age[j];
      for (let k = 0; k < 3; k++) this.pos[j * 3 + k] += this.vel[j * 3 + k] * dt;
      if (e.acc) for (let k = 0; k < 3; k++) this.vel[j * 3 + k] += (e.accd[k] || 0) * e.acc * (k === 2 ? -1 : 1) * dt;
      let sz = this.sz0[j], c = [this.base[j * 4], this.base[j * 4 + 1], this.base[j * 4 + 2], this.base[j * 4 + 3]];
      for (const f of aff) {
        if (f.c === 105 && f.ColorDelta) for (let k = 0; k < 4; k++) c[k] += f.ColorDelta[k] / 255 * a;
        else if (f.c === 106 && f.ScaleChage) sz = Math.min(f.ScaleChage[2], Math.max(f.ScaleChage[1], sz + f.ScaleChage[0] * a * this.sz0[j]));
      }
      for (let k = 0; k < 4; k++) this.col[j * 4 + k] = Math.min(1, Math.max(0, c[k]));
      this.col[j * 4 + 3] *= Math.min(1, (this.life[j] - a) / 0.15);         // плавне згасання наприкінці
      this.size[j] = sz;
      alive++;
    }
    this.n = alive;
    const g = this.obj.geometry;
    g.setDrawRange(0, alive);
    g.attributes.position.needsUpdate = g.attributes.pc.needsUpdate = g.attributes.ps.needsUpdate = true;
    return alive;
  }
  spawn(st) {
    if (this.n >= this.cap) return;
    const e = this.e, i = this.n++, s = st.s || 1, ar = e.area || [0, 0, 0];
    let x = 0, y = 0, z = 0;
    const r = () => Math.random() * 2 - 1;
    if (e.shape === "box") { x = r() * ar[0] / 2; y = r() * ar[1] / 2; z = r() * ar[2] / 2; }
    else if (e.shape === "ellipsoid" || e.shape === "cylinder") {
      const t = Math.random() * Math.PI * 2, rr = e.shape === "cylinder" ? 1 : Math.sqrt(Math.random());
      // AreaSize — повний розмір (як у коробки), тож півосі — половина
      x = Math.cos(t) * ar[0] / 2 * rr; z = Math.sin(t) * ar[2] / 2 * rr; y = e.shape === "cylinder" ? r() * ar[1] / 2 : r() * ar[1] / 2 * (1 - rr);
    }
    this.pos[i * 3] = st.p[0] + x * s; this.pos[i * 3 + 1] = st.p[1] + y * s; this.pos[i * 3 + 2] = st.p[2] + z * s;
    // початкова швидкість: Speed — угору з розкидом Angle; модифікатор 100 — рух у напрямку Dir (у системі ефекту,
    // Z дзеркальний); 104 — рух від центру випромінювача
    const ang = (e.ang || 0) * Math.random(), th = Math.random() * Math.PI * 2;
    const spd = e.spd || 0;
    const v = [Math.sin(ang) * Math.cos(th) * spd, Math.cos(ang) * spd, Math.sin(ang) * Math.sin(th) * spd];
    for (const f of e.aff || []) {
      const vel = f.Vel ? f.Vel[0] : 0;
      if (!vel) continue;
      if (f.c === 100) { const d = f.Dir || [0, 1, 0]; v[0] += d[0] * vel; v[1] += d[1] * vel; v[2] -= d[2] * vel; }
      else if (f.c === 104) { const len = Math.hypot(x, y, z) || 1; v[0] += x / len * vel; v[1] += y / len * vel; v[2] += z / len * vel; }
    }
    for (let k = 0; k < 3; k++) this.vel[i * 3 + k] = v[k] * s;
    const f = Math.random();
    for (let k = 0; k < 4; k++) this.base[i * 4 + k] = lerp(e.c0[k], e.c1[k], f) * st.c[k];
    this.sz0[i] = Math.max(e.pw, e.ph) * lerp(e.s0, e.s1, Math.random()) * s;
    this.age[i] = 0; this.life[i] = Math.max(0.05, e.ttl || 1);
  }
  dispose() { this.obj.geometry.dispose(); this.obj.material.dispose(); this.obj.removeFromParent(); }
}

class Fx {
  // fid — ефект; root — куди кріпити (гачок моделі); scale; loop — повторювати (аура)
  constructor(fid, root, scale, loop) {
    this.def = FX[fid]; this.t = 0; this.loop = loop; this.done = false;
    this.root = new THREE.Group(); this.root.scale.setScalar(scale * (this.def ? this.def.s || 1 : 1));
    root.add(this.root);
    this.items = (this.def ? this.def.e : []).map((e) => this.makeEl(e));
  }
  makeEl(e) {
    const it = { e, dur: elDur(e) * (e.rep > 1 ? e.rep : 1), node: null, em: null, kids: null };
    if (e.t === 200 && FX[e.fx]) { it.grp = new THREE.Group(); this.root.add(it.grp); it.kids = new Fx(e.fx, it.grp, 1, this.loop || e.rep < 0); }
    else if (e.shape) it.em = new Emitter(e, this.root);
    else {
      const mat = (e.t === 101 || e.t === 110 || e.t === 150 || e.t === 180 ? THREE.SpriteMaterial : THREE.MeshBasicMaterial);
      const m = new mat({ map: e.tex ? tex(e.tex) : null, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: e.add ? THREE.AdditiveBlending : THREE.NormalBlending });
      if (e.t === 101 || e.t === 110 || e.t === 150 || e.t === 180) { it.node = new THREE.Sprite(m); it.w = e.w || 1; it.h = e.h || 1; }
      else if (e.t === 140) { it.node = new THREE.Mesh(new THREE.CylinderGeometry(e.r || 1, e.r || 1, Math.max(e.hh || 0.01, 0.01), 32, 1, true), m); }
      else { it.node = new THREE.Mesh(new THREE.PlaneGeometry(e.w || 1, e.h || 1), m); }
      it.node.visible = false; this.root.add(it.node);
    }
    return it;
  }
  update(dt) {
    this.t += dt * 1000;
    let alive = false;
    for (const it of this.items) {
      const e = it.e, lt = this.t - (e.st || 0);
      const infinite = !isFinite(it.dur) || e.rep < 0 || this.loop;
      const active = lt >= 0 && (infinite || lt < it.dur);
      const tt = isFinite(elDur(e)) ? (lt % elDur(e)) : lt;
      const s = active ? kpState(e, Math.max(0, tt)) : null;
      if (it.kids) {
        if (active) { it.grp.position.set(...s.p); it.grp.scale.setScalar(s.s || 1); alive = it.kids.update(dt) || alive; }
        it.grp.visible = active;
      } else if (it.em) {
        const n = it.em.update(dt, s || { p: [0, 0, 0], c: [1, 1, 1, 1], s: 1 }, active);
        alive = alive || active || n > 0;
      } else if (it.node) {
        it.node.visible = active;
        if (active) {
          it.node.position.set(...s.p);
          const m = it.node.material; m.color.setRGB(s.c[0], s.c[1], s.c[2]); m.opacity = s.c[3];
          if (it.node.isSprite) it.node.scale.set(it.w * s.s, it.h * s.s, 1);
          else { it.node.scale.setScalar(s.s); it.node.quaternion.set(-s.q[0], -s.q[1], s.q[2], s.q[3]); }
          alive = true;
        }
      }
      if (lt < 0) alive = true;
    }
    if (!alive && !this.loop) this.done = true;
    return !this.done;
  }
  dispose() {
    for (const it of this.items) { if (it.em) it.em.dispose(); if (it.kids) it.kids.dispose(); if (it.node) it.node.removeFromParent(); }
    this.root.removeFromParent();
  }
}

const live = new Set();
// запустити ефект на моделі: hook — назва гачка (HH_Head…); якщо гачка немає — у центрі моделі на висоті off
export function fxStart(model, ev, loop = false) {
  if (!FX || !FX[ev.fx]) return null;
  let root = ev.hook ? model.getObjectByName(ev.hook) : null;
  const holder = new THREE.Group();
  if (!root) { root = model; holder.position.set(0, 1, 0); }
  const o = ev.off || [0, 0, 0];
  holder.position.add(new THREE.Vector3(o[0], o[1], -o[2]));
  root.add(holder);
  // GfxRelToECM = 0 (майже завжди): розмір ефекту не залежить від масштабу моделі (BoneScale) — компенсуємо
  if (!ev.rel) { root.updateWorldMatrix(true, false); const ws = new THREE.Vector3(); root.getWorldScale(ws); holder.scale.setScalar(1 / (ws.x || 1)); }
  const fx = new Fx(ev.fx, holder, ev.sc || 1, loop || ev.span === -1);
  fx.holder = holder; fx.delay = (ev.t || 0) / 1000;
  live.add(fx);
  return fx;
}
export function fxUpdate(dt) {
  for (const fx of live) {
    if (!fx.holder.parent || !fx.holder.parent.parent && fx.holder.parent.type !== "Scene") { /* модель прибрали */ }
    let root = fx.holder; while (root.parent) root = root.parent;
    if (root.type !== "Scene") { fx.dispose(); fx.holder.removeFromParent(); live.delete(fx); continue; }
    if (fx.delay > 0) { fx.delay -= dt; continue; }
    if (!fx.update(dt)) { fx.dispose(); fx.holder.removeFromParent(); live.delete(fx); }
  }
}
export const fxCount = () => live.size;

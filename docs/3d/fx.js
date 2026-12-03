// Ефекти вмінь (docs/3d/fx/fx.json ← tools/export_fx.py з .gfx клієнта). Спрощений рушій:
// частинки (точка/коробка/еліпсоїд/циліндр), декалі (до камери / площина), кільця, вкладені ефекти, ключові точки
// (позиція, колір, масштаб). Світло, звук, моделі, шлейфи й блискавки — не відтворюємо (шлейф/блискавка — сяйвом).
import * as THREE from "three";

const V = 17;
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
// змішування як у грі: коефіцієнти Direct3D (bl = [Src, Dest]); без bl — SRCALPHA / ONE (адитивне)
const D3DB = [null, THREE.ZeroFactor, THREE.OneFactor, THREE.SrcColorFactor, THREE.OneMinusSrcColorFactor, THREE.SrcAlphaFactor,
  THREE.OneMinusSrcAlphaFactor, THREE.DstAlphaFactor, THREE.OneMinusDstAlphaFactor, THREE.DstColorFactor, THREE.OneMinusDstColorFactor];
function blend(mat, e) {
  const [sb, db] = e.bl || [5, 2];
  mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = D3DB[sb] ?? THREE.SrcAlphaFactor; mat.blendDst = D3DB[db] ?? THREE.OneFactor;
  return mat;
}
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
        r: (k.rv || 0) * dt,                                                        // кут обертання (101)
      };
    }
    acc += d;
  }
  return { p: [0, 0, 0], c: [1, 1, 1, 1], s: 1, q: [0, 0, 0, 1] };
}
const elDur = (e) => { if (!e.kp || !e.kp.length) return 1500; let s = 0; for (const k of e.kp) { if (k.d < 0) return Infinity; s += k.d; } return s || 1500; };

// Частинки рахуються в системі випромінювача A3D: вісь — Z (AreaSize x, y — поперек, z — уздовж; Speed — уздовж Z
// у конусі Angle; AccDir — там само), потім поворот ключової точки (Direction) і дзеркалення Z (як у моделях).
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _rq = new THREE.Quaternion();
// вектор A3D (лівий) → простір ефекту на сайті: поворот кватерніоном ключової точки, потім Z = −z
function toSite(q, x, y, z, out) {
  _q.set(q[0], q[1], q[2], q[3]); out.set(x, y, z).applyQuaternion(_q); out.z = -out.z; return out;
}
const span = (f, a) => Math.max(0, (f.a1 != null ? Math.min(a, f.a1) : a) - (f.a0 || 0));   // скільки модифікатор уже діє
class Emitter {
  constructor(e, root) {
    this.e = e; this.n = 0; this.acc = 0;
    const cap = Math.min(MAXP, e.q > 0 ? e.q : MAXP);
    this.cap = cap;
    this.pos = new Float32Array(cap * 3); this.vel = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4);
    this.base = new Float32Array(cap * 4); this.size = new Float32Array(cap); this.sc0 = new Float32Array(cap);
    this.life = new Float32Array(cap); this.age = new Float32Array(cap);
    // частинка в грі — прямокутник pw×ph (часто тонка смужка); точка — квадрат тієї ж площі
    this.W = Math.sqrt(Math.max(e.pw, 1e-3) * Math.max(e.ph, 1e-3));
    this.st = { p: [0, 0, 0], c: [1, 1, 1, 1], s: 1, q: [0, 0, 0, 1] };
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("pc", new THREE.BufferAttribute(this.col, 4));
    g.setAttribute("ps", new THREE.BufferAttribute(this.size, 1));
    g.setDrawRange(0, 0);
    const m = blend(new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false,
      uniforms: { map: { value: e.tex ? texRaw(e.tex) : null }, hasMap: { value: !!e.tex }, uVH: fxViewport } }), e);
    this.obj = new THREE.Points(g, m); this.obj.frustumCulled = false;
    root.add(this.obj);
  }
  update(dt, st, emitting) {
    const e = this.e;
    this.st = st;
    const S = st.s || 1, q = st.q || [0, 0, 0, 1];
    if (emitting) {
      this.acc += dt * Math.min(e.rate || 10, 400);
      while (this.acc >= 1) { this.acc--; this.spawn(st); }
    }
    const aff = e.aff || [];
    // прискорення (AccDir · Acc) і осі обертання — у системі випромінювача, тож переводимо раз на кадр
    const accv = e.acc ? toSite(q, ...(e.accd || [0, 0, -1]), new THREE.Vector3()).multiplyScalar(e.acc * S) : null;
    const rots = aff.filter((f) => (f.c === 102 || f.c === 103) && f.Vel && f.Vel[0]).map((f) => {
      const ax = toSite(q, ...(f.Axis || [0, 0, 1]), new THREE.Vector3()).normalize();
      const c = f.Pos ? toSite(q, ...f.Pos, new THREE.Vector3()).multiplyScalar(S) : new THREE.Vector3();
      c.x += st.p[0]; c.y += st.p[1]; c.z += st.p[2];
      return { f, ax, c };
    });
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) continue;
      const j = alive;
      // ущільнюємо масиви живих частинок
      for (let k = 0; k < 3; k++) { this.pos[j * 3 + k] = this.pos[i * 3 + k]; this.vel[j * 3 + k] = this.vel[i * 3 + k]; }
      for (let k = 0; k < 4; k++) this.base[j * 4 + k] = this.base[i * 4 + k];
      this.sc0[j] = this.sc0[i]; this.age[j] = this.age[i]; this.life[j] = this.life[i];
      const a = this.age[j];
      if (accv) { this.vel[j * 3] += accv.x * dt; this.vel[j * 3 + 1] += accv.y * dt; this.vel[j * 3 + 2] += accv.z * dt; }
      for (let k = 0; k < 3; k++) this.pos[j * 3 + k] += this.vel[j * 3 + k] * dt;
      // обертання навколо осі (102): кут −Vel·dt — у дзеркальній системі напрям обертання протилежний
      for (const r of rots) {
        if (a < (r.f.a0 || 0) || (r.f.a1 != null && a > r.f.a1)) continue;
        _rq.setFromAxisAngle(r.ax, -r.f.Vel[0] * dt);
        _v.set(this.pos[j * 3], this.pos[j * 3 + 1], this.pos[j * 3 + 2]).sub(r.c).applyQuaternion(_rq).add(r.c);
        this.pos[j * 3] = _v.x; this.pos[j * 3 + 1] = _v.y; this.pos[j * 3 + 2] = _v.z;
        _v.set(this.vel[j * 3], this.vel[j * 3 + 1], this.vel[j * 3 + 2]).applyQuaternion(_rq);
        this.vel[j * 3] = _v.x; this.vel[j * 3 + 1] = _v.y; this.vel[j * 3 + 2] = _v.z;
      }
      let sc = this.sc0[j];
      const c = [this.base[j * 4], this.base[j * 4 + 1], this.base[j * 4 + 2], this.base[j * 4 + 3]];
      for (const f of aff) {
        if (f.c === 108 && f.ct) {                     // перехід кольору за віком: замінює колір частинки
          const ms = span(f, a) * 1000; let acc = 0, k = 0;
          while (k < f.ct.length - 1 && acc + f.ct[k + 1][4] < ms) { acc += f.ct[k + 1][4]; k++; }
          const c0 = f.ct[k], c1 = f.ct[Math.min(k + 1, f.ct.length - 1)], fr = c1 === c0 ? 0 : Math.min(1, (ms - acc) / (c1[4] || 1));
          for (let q = 0; q < 4; q++) c[q] = lerp(c0[q], c1[q], fr) * (this.st.c[q] ?? 1);
        } else if (f.c === 105 && f.ColorDelta) { const t = span(f, a); for (let k = 0; k < 4; k++) c[k] += f.ColorDelta[k] / 255 * t; }
        else if (f.c === 106 && f.ScaleChage) sc = Math.min(f.ScaleChage[2], Math.max(f.ScaleChage[1], sc + f.ScaleChage[0] * span(f, a)));
      }
      for (let k = 0; k < 4; k++) this.col[j * 4 + k] = Math.min(1, Math.max(0, c[k]));
      this.col[j * 4 + 3] *= Math.min(1, (this.life[j] - a) / 0.15);         // плавне згасання наприкінці
      this.size[j] = this.W * sc * S;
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
    const e = this.e, i = this.n++, s = st.s || 1, ar = e.area || [0, 0, 0], q = st.q || [0, 0, 0, 1];
    const r = () => Math.random() * 2 - 1;
    // точка народження в системі A3D (вісь — Z); IsSurface — лише на поверхні
    let x = 0, y = 0, z = 0;
    if (e.shape === "box") { x = r() * ar[0] / 2; y = r() * ar[1] / 2; z = r() * ar[2] / 2; }
    else if (e.shape === "ellipsoid") {
      const u = r(), t = Math.random() * Math.PI * 2, k = Math.sqrt(1 - u * u);
      const rr = e.surf ? 1 : Math.cbrt(Math.random());
      x = k * Math.cos(t) * ar[0] / 2 * rr; y = k * Math.sin(t) * ar[1] / 2 * rr; z = u * ar[2] / 2 * rr;
    } else if (e.shape === "cylinder") {
      const t = Math.random() * Math.PI * 2, rr = e.surf ? 1 : Math.sqrt(Math.random());
      x = Math.cos(t) * ar[0] / 2 * rr; y = Math.sin(t) * ar[1] / 2 * rr; z = r() * ar[2] / 2;
    }
    // швидкість: Speed уздовж Z у конусі Angle; 100 — рух у напрямку Dir; 104 — від центру Pos
    const ang = (e.ang || 0) * Math.random(), th = Math.random() * Math.PI * 2, spd = e.spd || 0;
    const v = [Math.sin(ang) * Math.cos(th) * spd, Math.sin(ang) * Math.sin(th) * spd, Math.cos(ang) * spd];
    for (const f of e.aff || []) {
      const vel = f.Vel ? f.Vel[0] : 0;
      if (!vel || f.a0) continue;
      if (f.c === 100) { const d = f.Dir || [0, 0, 1]; v[0] += d[0] * vel; v[1] += d[1] * vel; v[2] += d[2] * vel; }
      else if (f.c === 104) {
        const p0 = f.Pos || [0, 0, 0], dx = x - p0[0], dy = y - p0[1], dz = z - p0[2], len = Math.hypot(dx, dy, dz) || 1;
        v[0] += dx / len * vel; v[1] += dy / len * vel; v[2] += dz / len * vel;
      }
    }
    toSite(q, x, y, z, _v); toSite(q, v[0], v[1], v[2], _w);
    this.pos[i * 3] = st.p[0] + _v.x * s; this.pos[i * 3 + 1] = st.p[1] + _v.y * s; this.pos[i * 3 + 2] = st.p[2] + _v.z * s;
    this.vel[i * 3] = _w.x * s; this.vel[i * 3 + 1] = _w.y * s; this.vel[i * 3 + 2] = _w.z * s;
    const f = Math.random();
    for (let k = 0; k < 4; k++) this.base[i * 4 + k] = lerp(e.c0[k], e.c1[k], f) * st.c[k];
    this.sc0[i] = lerp(e.s0, e.s1, Math.random());
    this.age[i] = 0; this.life[i] = Math.max(0.05, e.ttl || 1);
  }
  dispose() { this.obj.geometry.dispose(); this.obj.material.dispose(); this.obj.removeFromParent(); }
}

// Блискавка (150): ламана через точки pts (у системі ефекту, Z дзеркальний), на кожному відрізку segs зламів зі
// зсувом до amp; дві схрещені стрічки шириною w (видно з будь-якого боку); текстура — 4 рядки блискавок, щоразу
// випадковий; перемальовується кожні iv мс
function makeBolt(e, m) {
  const pts = (e.pts || [[0, 0, 0], [0, 0, 1]]).map((p) => new THREE.Vector3(p[0], p[1], -p[2]));
  const n = Math.max(2, (pts.length - 1) * Math.max(2, e.segs || 10) + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 4 * 2), 2));
  const idx = [];
  for (let s = 0; s < 2; s++) for (let i = 0; i < n - 1; i++) {
    const a = s * n * 2 + i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.userData.bolt = { pts, n, last: -1e9 };
  return mesh;
}
const _d = new THREE.Vector3(), _s1 = new THREE.Vector3(), _s2 = new THREE.Vector3(), _up = new THREE.Vector3();
function boltShape(mesh, e) {
  const { pts, n } = mesh.userData.bolt, per = (n - 1) / (pts.length - 1);
  const pos = mesh.geometry.attributes.position.array, uv = mesh.geometry.attributes.uv.array;
  const w = (e.w || 0.1) / 2, amp = e.amp || 0.1, row = Math.floor(Math.random() * 4);
  const line = [];
  for (let i = 0; i < n; i++) {
    const k = Math.min(pts.length - 2, Math.floor(i / per)), f = i / per - k;
    const p = pts[k].clone().lerp(pts[k + 1], f);
    if (i > 0 && i < n - 1) p.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(amp * 2));
    line.push(p);
  }
  for (let i = 0; i < n; i++) {
    _d.subVectors(line[Math.min(n - 1, i + 1)], line[Math.max(0, i - 1)]).normalize();
    _up.set(0, 1, 0); if (Math.abs(_d.y) > 0.9) _up.set(1, 0, 0);
    _s1.crossVectors(_d, _up).normalize(); _s2.crossVectors(_d, _s1).normalize();
    [_s1, _s2].forEach((side, s) => {
      const b = (s * n * 2 + i * 2) * 3, t = (s * n * 2 + i * 2) * 2, u = i / (n - 1);
      pos[b] = line[i].x + side.x * w; pos[b + 1] = line[i].y + side.y * w; pos[b + 2] = line[i].z + side.z * w;
      pos[b + 3] = line[i].x - side.x * w; pos[b + 4] = line[i].y - side.y * w; pos[b + 5] = line[i].z - side.z * w;
      uv[t] = u; uv[t + 1] = 1 - row / 4; uv[t + 2] = u; uv[t + 3] = 1 - (row + 1) / 4;
    });
  }
  mesh.geometry.attributes.position.needsUpdate = mesh.geometry.attributes.uv.needsUpdate = true;
}

class Fx {
  // fid — ефект; root — куди кріпити (гачок моделі); scale; loop — повторювати (аура)
  // max — після цієї мс ефект більше не випромінює й не показує елементів (кінець фази дії), частинки догорають
  constructor(fid, root, scale, loop, max = 0) {
    this.fid = fid; this.def = FX[fid]; this.t = 0; this.loop = loop; this.done = false; this.max = max;
    this.root = new THREE.Group(); this.root.scale.setScalar(scale * (this.def ? this.def.s || 1 : 1));
    root.add(this.root);
    this.items = (this.def ? this.def.e : []).map((e) => this.makeEl(e));
  }
  makeEl(e) {
    const it = { e, dur: elDur(e) * (e.rep > 1 ? e.rep : 1), node: null, em: null, kids: null };
    if (e.t === 200 && FX[e.fx]) { it.grp = new THREE.Group(); this.root.add(it.grp); it.kids = new Fx(e.fx, it.grp, 1, this.loop || e.rep < 0, this.max ? this.max - (e.st || 0) : 0); }
    else if (e.shape) it.em = new Emitter(e, this.root);
    else {
      const mat = (e.t === 101 || e.t === 110 || e.t === 180 ? THREE.SpriteMaterial : THREE.MeshBasicMaterial);
      const m = blend(new mat({ map: e.tex ? tex(e.tex) : null, transparent: true, depthWrite: false, side: THREE.DoubleSide }), e);
      if (e.t === 101 || e.t === 110 || e.t === 180) { it.node = new THREE.Sprite(m); it.w = e.w || 1; it.h = e.h || 1; }
      else if (e.t === 150) it.node = makeBolt(e, m);
      else if (e.t === 140) {
        // кільце: стінка висотою hh навколо осі Y; Pitch — нахил стінки (конус розширюється догори)
        const r = e.r || 1, h = Math.max(e.hh || 0.01, 0.01), top = Math.max(0.01, r - h * Math.tan(e.pt || 0));
        const g = new THREE.CylinderGeometry(top, r, h, 32, 1, true); // OrgAtCenter — центр по висоті
        it.node = new THREE.Mesh(g, m);
      }
      // 3D-декаль (100): прямокутник у площині XY системи ефекту; покласти на підлогу — справа ключової точки (Direction)
      else it.node = new THREE.Mesh(new THREE.PlaneGeometry(e.w || 1, e.h || 1), m);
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
      const active = lt >= 0 && (infinite || lt < it.dur) && !(this.max && this.t > this.max);
      const tt = isFinite(elDur(e)) ? (lt % elDur(e)) : lt;
      const s = active ? kpState(e, Math.max(0, tt)) : null;
      if (it.kids) {
        if (active) { it.grp.position.set(...s.p); it.grp.scale.setScalar(s.s || 1); alive = it.kids.update(dt) || alive; }
        it.grp.visible = active;
      } else if (it.em) {
        const n = it.em.update(dt, s || it.em.st, active);
        alive = alive || active || n > 0;
      } else if (it.node) {
        it.node.visible = active;
        if (active) {
          it.node.position.set(...s.p);
          const m = it.node.material; m.color.setRGB(s.c[0], s.c[1], s.c[2]); m.opacity = s.c[3];
          if (it.node.isSprite) { it.node.scale.set(it.w * s.s, it.h * s.s, 1); m.rotation = s.r; }
          else {
            it.node.scale.setScalar(s.s); it.node.quaternion.set(-s.q[0], -s.q[1], s.q[2], s.q[3]);
            const bt = it.node.userData.bolt;
            if (bt && this.t - bt.last >= (e.iv || 100)) { bt.last = this.t; boltShape(it.node, e); }
            if (s.r && e.t === 100) it.node.rotateZ(-s.r);        // обертання навколо нормалі декалі
            else if (s.r && e.t === 140) it.node.rotateY(-s.r);   // кільце — навколо своєї осі
          }
          alive = true;
        }
      }
      if (lt < 0) alive = true;
    }
    if (!alive && (!this.loop || (this.max && this.t > this.max))) this.done = true;
    return !this.done;
  }
  dispose() {
    for (const it of this.items) { if (it.em) it.em.dispose(); if (it.kids) it.kids.dispose(); if (it.node) it.node.removeFromParent(); }
    this.root.removeFromParent();
  }
}

const live = new Set();
// запустити ефект на моделі: hook — назва гачка (HH_Head…); якщо гачка немає — від початку моделі, зсув off
// loop — постійний ефект моделі; dur — скільки мс триває фаза дії (ефект дії з TimeSpan −1 живе до її кінця)
export function fxStart(model, ev, loop = false, dur = 0) {
  if (!FX || !FX[ev.fx]) return null;
  let root = ev.hook ? model.getObjectByName(ev.hook) : null;
  const holder = new THREE.Group();
  if (!root) root = model;                       // без гачка — від початку моделі (біля ніг), як у грі
  const o = ev.off || [0, 0, 0];
  holder.position.add(new THREE.Vector3(o[0], o[1], -o[2]));
  root.add(holder);
  // GfxRelToECM = 0 (майже завжди): розмір ефекту не залежить від масштабу моделі (BoneScale) — компенсуємо
  // гачки кісток бувають з нерівномірним масштабом (BoneScale) — без поосьової компенсації ефект розтягувався б
  // в лінію; з GfxRelToECM ефект росте разом із моделлю (її загальний масштаб)
  root.updateWorldMatrix(true, false);
  const ws = new THREE.Vector3(); root.getWorldScale(ws);
  const k = ev.rel ? (() => { const m = new THREE.Vector3(); model.getWorldScale(m); return Math.abs(m.x) || 1; })() : 1;
  holder.scale.set(k / (Math.abs(ws.x) || 1), k / (Math.abs(ws.y) || 1), k / (Math.abs(ws.z) || 1));
  const max = loop ? 0 : ev.span > 0 ? ev.span : Math.max(400, dur - (ev.t || 0));
  const fx = new Fx(ev.fx, holder, ev.sc || 1, loop, max);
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
// для налагодження: живі ефекти (який .gfx, на якому гачку, чия модель)
export const fxLive = () => [...live].map((f) => {
  let o = f.holder; while (o && !(o.userData && o.userData.pick)) o = o.parent;
  return { fx: f.fid, hook: f.holder.parent && f.holder.parent.name, who: o && o.userData.pick.key, t: Math.round(f.t), max: f.max, loop: f.loop };
});

/* Путівник по Храму сутінок. Дані — window.DATA (docs/data.js, збирає tools/build_site.py). */
(function () {
  "use strict";
  const D = window.DATA;
  // Внутрішні режими: solo — соло (кількість босів завжди середня); pm — паті, середній; ph — паті, високий.
  // На паті-середньому ті самі боси, що в соло (сильніші записи); на високому — ще й боси без соло-версії (high_only).
  const MODES = { solo: "Соло", pm: "Паті · середній", ph: "Паті · високий" };
  const SRC_MODE = { solo: "соло", pm: "паті", ph: "паті, високий" };
  const recs = (b, m) => (m === "solo" ? b.solo : m === "pm" && b.high_only ? undefined : b.party);
  const mobsOf = (g, m) => g.mobs[m === "solo" ? "solo" : "party"] || [];
  const code = (g, t) => `${g.id}-${t + 1}`;
  const CITY = "Місто драконів, район «Місто — південь» (≈521, 627)";
  const POLY = 15461;
  const NOTES = {
    poly: "Поліматеріал не падає з босів. Його плавлять у печі «Ефермера, плавильна піч» (" + CITY + ") з т3-ресурсів, " +
      "які копають киркою на мапі: по 5 шт. Очищеної деревини, Загартованої сталі, Шліфувального порошку й Кам'яного вугілля → 1 поліматеріал. " +
      "Ще його забирає високий режим паті: 1 / 2 / 3 шт. у галереях 1 / 2 / 3.",
    spirit: "«Дух зброї» отримують, коли розбирають (ламають) річ попереднього рівня. У описі речі в грі написано «Розкладається на дух зброї: …» — " +
      "назва там інколи трохи інша, але матеріал той самий.",
  };
  const REQ = { level: "Рівень", strength: "Сила", dexterity: "Спритність", intelligence: "Інтелект", endurance: "Витривалість", reputation: "Репутація" };

  const $ = (s, el = document) => el.querySelector(s);
  const kids = (k) => k.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false);
  const h = (tag, attrs = {}, ...ch) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") el.className = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v);
    }
    for (const kid of kids(ch)) el.append(kid instanceof Node ? kid : document.createTextNode(kid));
    return el;
  };
  const put = (el, ...k) => el.replaceChildren(...kids(k));
  const add = (el, ...k) => el.append(...kids(k));
  const item = (id) => D.items[id] || { n: "#" + id, i: 0 };
  const NAME_COLORS = [null, "#8f8fff", "#ffdc50", "#b65cff", "#ff7a26", "#ffffff", "#b0b0b0", "#3fe08f", "#6cfb4b", "#ff5a5a", "#80ffff"];
  const nameEl = (id, extra = "") => h("span", { class: "iname", style: NAME_COLORS[item(id).c] ? `color:${NAME_COLORS[item(id).c]}` : null }, item(id).n + extra);
  const isSpirit = (id) => /^(Дух зброї|Зброя дух)/.test(item(id).n);
  const icon = (id, cls = "") => {
    const i = item(id).i, c = D.sprite_cols, s = D.icon;
    return h("span", { class: "ic " + cls, title: item(id).n,
      style: `background-position:-${(i % c) * s}px -${Math.floor(i / c) * s}px` });
  };
  const fmt = (c) => {
    const p = c * 100;
    return (p >= 10 ? Math.round(p) : p >= 1 ? p.toFixed(1) : p >= 0.1 ? p.toFixed(2) : p.toFixed(3)).toString().replace(".", ",") + "%";
  };
  const chCls = (c) => "ch" + (c < 0.01 ? " rare" : c < 0.1 ? " low" : "");
  const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

  /* ---------- індекси: звідки матеріал і куди він іде ---------- */
  const SRC = {}, USES = {}, CELL = {};
  D.galleries.forEach((g, gi) => {
    g.bosses.forEach((b) => {
      for (const mode of ["solo", b.high_only ? "ph" : "pm"]) (recs(b, mode) || []).forEach((mid, tier) => {
        if (mid === null) return;
        for (const d of D.monsters[mid].d) if (d.craft)
          (SRC[d.id] = SRC[d.id] || []).push({ gi, b, mode, tier, mid, c: d.c });
      });
    });
    for (const mode of ["solo", "pm"]) mobsOf(g, mode).forEach((list, tier) => {
      for (const [tid, c] of list) (SRC[tid] = SRC[tid] || []).push({ gi, mob: true, mode, tier, c });
    });
  });
  D.crafts.forEach((k, ki) => k.tabs.forEach((t, ti) => t.cells.forEach((cell, ci) => {
    if (!cell) return;
    CELL[cell.t] = { ki, ti, ci };
    for (const [mid, n] of cell.m) (USES[mid] = USES[mid] || []).push({ ki, ti, ci, n });
  })));
  for (const s of Object.values(SRC)) s.sort((a, b) => b.c - a.c);
  const SPIRIT_OF = {};  // річ → дух зброї, на який вона розкладається
  for (const [sp, list] of Object.entries(D.spirit_from)) for (const src of list) SPIRIT_OF[src] = +sp;
  const craftLink = (tid) => {
    const at = CELL[tid];
    return h("a", { onclick: () => at && go(`#craft/${at.ki}/${at.ti}/${at.ci}`) }, item(tid).n);
  };
  // предмет → звичайні моби, з яких падає: [{n, g, mode, t, c}], найбільший шанс першим
  const MOBSRC = {};
  if (D.mobs) {
    const seen = new Set();
    for (const [id, , , , , g, mode, t] of D.mobs.l) {
      const key = `${id}/${g}/${mode}/${t}`;
      if (g < 0 || seen.has(key)) continue;
      seen.add(key);
      for (const d of D.mobs.t[id].d || []) (MOBSRC[d.id] = MOBSRC[d.id] || []).push({ n: D.mobs.t[id].n, g, mode, t, c: d.c });
    }
    for (const k in MOBSRC) MOBSRC[k].sort((a, b) => b.c - a.c);
  }
  const mobSrc = (id) => MOBSRC[id] || [];
  const isCommon = (id) => (SRC[id] || []).some((x) => x.mob);

  // назва боса як у грі: у кожного рівня й режиму своя («Хуанлінь Жорстока / Жахлива / Кривава»); без запису — базова
  const bName = (b, mid) => (mid !== null && mid !== undefined && D.monsters[mid] ? D.monsters[mid].n : b.name);
  const srcLabel = (s) => `${s.mob ? "Звичайні моби" : bName(s.b, s.mid)} · ${code(D.galleries[s.gi], s.tier)} ${SRC_MODE[s.mode]}`;
  const srcHash = (s) => (s.mob ? `#items/g${s.gi}` : `#map/${s.gi}/${s.mode === "solo" ? "solo" : "party"}/${s.tier}/${s.b.key}`);

  const dropRow = (tid, c, opts = {}) => h("div", {
    class: "drop" + (opts.dim ? " dim" : "") + (opts.on ? " on" : ""),
    onclick: opts.onclick || (() => go("#items/" + tid)),
  }, icon(tid), h("span", { class: "nm" }, nameEl(tid, opts.count ? " ×" + opts.count : ""),
    opts.tag ? h("span", { class: "tag" }, opts.tag) : null),
  c !== undefined && c !== null ? h("span", { class: chCls(c) }, fmt(c)) : null);

  const seg = (el, opts, cur, onPick) => put(el, opts.map(([v, label, title]) => h("button", {
    class: String(v) === String(cur) ? "on" : "", title, onclick: () => onPick(v) }, label)));
  // два перемикачі: Соло / Паті і (лише для паті) Середній / Високий
  const modeSegs = (elMode, elDiff, g, cur, onPick) => {
    seg(elMode, [["solo", "Соло"], ["party", "Паті"]], cur === "solo" ? "solo" : "party",
      (v) => onPick(v === "solo" ? "solo" : cur === "ph" ? "ph" : "pm"));
    elDiff.hidden = cur === "solo";
    seg(elDiff, [["pm", "Середній", "без поліматеріалу, частина босів"],
      ["ph", `Високий · ${g.id} полік.`, "усі боси, забирає поліматеріал"]], cur, onPick);
  };
  const tierSeg = (el, g, cur, onPick) => seg(el, g.tiers.map((x, i) => [i, code(g, i), x]), cur, onPick);
  const galSeg = (el, cur, onPick) => seg(el, D.galleries.map((x, i) => [i, x.name, `«${x.title}» — ${x.area}`]), cur, onPick);

  const st = { bg: 0, bm: "solo", mg: null, mm: "party", mt: null, ig: 0, sel: null, ck: 0, ct: 0, cs: null, item: null };

  /* ---------- Мапа ---------- */
  // Мапа показує повний склад босів (паті, високий). Кроки: уся мапа з підписами → галерея (наближення) → рівень (боси).
  const ALL = [0, 0, 1024, 1024];
  let labelsBuilt = false;
  function buildLabels() {
    const box = $("#map-labels");
    D.galleries.forEach((g, gi) => {
      const [x0, y0, x1, y1] = g.bounds;
      const [lx, ly] = g.label || [(x0 + x1) / 2, (y0 + y1) / 2];
      add(box, h("div", { class: "lbl gal-lbl gl" + g.id, "data-g": gi, style: `left:${lx / 10.24}%;top:${ly / 10.24}%` },
        h("b", {}, g.name), h("span", {}, `«${g.title}»`)));
      for (const [name, x, y] of g.areas)
        add(box, h("div", { class: "lbl area-lbl", "data-g": gi, style: `left:${x / 10.24}%;top:${y / 10.24}%` }, name));
    });
    labelsBuilt = true;
  }

  /* зум і перетягування: шар (розміром з вікно мапи) зсувається на VIEW.x/y px і масштабується в VIEW.k разів */
  const VIEW = { k: 1, x: 0, y: 0 };
  const MAP_V = 11;  // версія картинок мапи (кеш браузера)
  const K_MIN = 0.8, K_MAX = 10;
  let lastPins = "";
  let lastFit;  // галерея, під яку востаннє підганяли вигляд
  const viewSize = () => $("#map-view").clientWidth || 1;
  // детальні плитки (8 px/м, tiles/index.json) — лише коли на екрані більше ~3.5 px на метр
  let tilesIx = null, tilesLoading = false;
  function updateTiles() {
    const S = viewSize(), need = (VIEW.k * S) / 1024 > 3.5;
    $("#map-layer").classList.toggle("hires", need);
    if (!need) return;
    if (!tilesIx) {
      if (!tilesLoading) {
        tilesLoading = true;
        fetch("img/tiles/index.json?v=" + MAP_V).then((r) => r.json()).then((ix) => {
          tilesIx = ix;
          const f = ix.m / 1024 * 100;
          put($("#map-tiles"), ix.tiles.map(([c, r]) => h("img", { "data-src": `img/tiles/${c}_${r}.webp?v=${MAP_V}`, alt: "", draggable: "false",
            "data-c": c, "data-r": r, style: `left:${c * f}%;top:${r * f}%;width:${f + 0.02}%;height:${f + 0.02}%` })));
          updateTiles();
        }).catch(() => { tilesLoading = false; });
      }
      return;
    }
    // видимі плитки (з запасом в одну) — підставляємо src; решта не вантажиться
    const t = (tilesIx.m / 1024) * S * VIEW.k;  // розмір плитки на екрані, px
    const c0 = Math.floor(-VIEW.x / t) - 1, c1 = Math.floor((S - VIEW.x) / t) + 1;
    const r0 = Math.floor(-VIEW.y / t) - 1, r1 = Math.floor((S - VIEW.y) / t) + 1;
    for (const img of $("#map-tiles").children) {
      const c = +img.dataset.c, r = +img.dataset.r;
      if (!img.src && c >= c0 && c <= c1 && r >= r0 && r <= r1) img.src = img.dataset.src;
    }
  }
  function applyView(animate) {
    const layer = $("#map-layer");
    layer.classList.toggle("anim", !!animate);
    layer.style.setProperty("--k", VIEW.k);
    layer.style.transform = `translate(${VIEW.x}px, ${VIEW.y}px) scale(${VIEW.k})`;
    updateTiles();
  }
  function clampView() {
    const S = viewSize(), m = S * 0.35;
    VIEW.k = Math.min(Math.max(VIEW.k, K_MIN), K_MAX);
    const lo = S - S * VIEW.k - m, hi = m;
    VIEW.x = Math.min(Math.max(VIEW.x, Math.min(lo, hi)), Math.max(lo, hi));
    VIEW.y = Math.min(Math.max(VIEW.y, Math.min(lo, hi)), Math.max(lo, hi));
  }
  function fitView(animate) {
    const S = viewSize(), PAD = 16, g = st.mg === null ? null : D.galleries[st.mg];
    const [x0, y0, x1, y1] = g ? [g.bounds[0] - PAD, g.bounds[1] - PAD, g.bounds[2] + PAD, g.bounds[3] + PAD] : ALL;
    VIEW.k = Math.min(1024 / (x1 - x0), 1024 / (y1 - y0));
    VIEW.x = S / 2 - (VIEW.k * (x0 + x1) / 2 / 1024) * S;
    VIEW.y = S / 2 - (VIEW.k * (y0 + y1) / 2 / 1024) * S;
    applyView(animate);
  }
  function zoomAt(f, px, py, animate) {
    const k2 = Math.min(Math.max(VIEW.k * f, K_MIN), K_MAX), r = k2 / VIEW.k;
    VIEW.x = px - (px - VIEW.x) * r; VIEW.y = py - (py - VIEW.y) * r; VIEW.k = k2;
    clampView(); applyView(animate);
  }
  function setupMapControls() {
    const view = $("#map-view");
    const rel = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    view.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0016), ...rel(e), false); }, { passive: false });
    view.addEventListener("dblclick", (e) => { e.preventDefault(); zoomAt(2, ...rel(e), true); });
    const pts = new Map();
    let moved = 0, pinch = null;
    view.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".map-ctrl")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;  // тягнемо лише лівою кнопкою
      e.preventDefault();  // інакше браузер починає «перетягувати картинку» і рух ловиться не там
      pts.set(e.pointerId, rel(e)); moved = 0; view.classList.add("drag");
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    });
    window.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = rel(e), q = pts.get(e.pointerId);
      if (pts.size === 1) {
        VIEW.x += p[0] - q[0]; VIEW.y += p[1] - q[1]; moved += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
        pts.set(e.pointerId, p); clampView(); applyView(false);
      } else if (pts.size === 2) {
        pts.set(e.pointerId, p);
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, false);
        pinch = d; moved += 10;
      }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) view.classList.remove("drag"); };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    // після перетягування не вважати відпускання кліком по босу
    view.addEventListener("click", (e) => { if (moved > 5) { e.stopPropagation(); e.preventDefault(); } }, true);
    const S = () => viewSize() / 2;
    add(view, h("div", { class: "map-ctrl" },
      h("button", { title: "Наблизити", onclick: () => zoomAt(1.6, S(), S(), true) }, "+"),
      h("button", { title: "Віддалити", onclick: () => zoomAt(1 / 1.6, S(), S(), true) }, "−"),
      h("button", { title: "Показати всю галерею", onclick: () => fitView(true) }, "⤢")));
    window.addEventListener("resize", () => fitView(false));
  }

  // точки боса: ручне місце з data/bosses.json (place3d.pos) або точки появи з npcgen
  const bossPos = (b, mid, t = st.mt) => {
    const pl = b.place3d || {};
    const p = (pl.posTier && pl.posTier[t]) || pl.pos;
    return p ? [p] : D.monsters[mid].pos;
  };
  // соло — лише соло-боси; паті — повний склад (високий режим)
  const mapRecs = (b) => (st.mm === "solo" ? b.solo : b.party) || [];
  const mapHash = (gi, mode, t, key) => `#map/${gi}/${mode}` + (t === null || t === undefined ? "" : `/${t}`) + (key ? `/${key}` : "");

  // як падає дроп: цикли × кількість предметів, кожен предмет — зі списку
  function dropInfo(m) {
    const dn = m.dn, exact = dn.findIndex((x) => x > 0.999);
    const per = exact >= 0 ? `рівно ${exact} ${exact === 1 ? "предмет" : "предмети"}`
      : dn.map((p, k) => (p > 0.0005 ? `${k} — ${fmt(p)}` : null)).filter(Boolean).join(", ") + " (кількість предметів)";
    const avg = m.dt * dn.reduce((s, p, k) => s + p * k, 0);
    return h("div", { class: "dropinfo" },
      m.chain ? h("div", { class: "note" }, `Бос «оживає»: лут дає лише ${m.chain}-та смерть. Перші ${m.chain - 1} рази й копії (100 000 HP) нічого не дають — див. «Механіка боса».`) : null,
      h("div", {}, h("b", {}, m.dt === 1 ? "1 цикл дропу" : `${m.dt} цикл${m.dt < 5 ? "и" : "ів"} дропу`), `; у кожному — ${per}.`),
      h("div", { class: "muted small" }, `Разом у середньому ${String(+avg.toFixed(2)).replace(".", ",")} предм. за вбивство. ` +
        "Кожен предмет обирається зі списку окремо: «шанс у слоті» — ймовірність, що конкретний предмет буде саме цим; «за вбивство» — що впаде хоча б один."));
  }
  const dropShort = (m) => {
    const k = m.dn.findIndex((x) => x > 0.999), top = m.dn.reduce((a, p, i) => (p > 0.0005 ? i : a), 0);
    return `${m.dt} × ${k >= 0 ? k : "0–" + top} предм.`;
  };
  const dropTable = (list, dim, compact, onPick = null) => h("table", { class: "dtab" + (compact ? " compact" : "") },
    compact ? null : h("tr", {}, h("th", {}, "Предмет"), h("th", {}, "у слоті"), h("th", {}, "за вбивство")),
    list.map((d) => h("tr", { class: (dim ? "dim" : "") + (onPick ? " pick" : ""),
        onclick: onPick ? () => onPick(d.id) : dim ? null : () => go("#items/" + d.id) },
      h("td", {}, h("div", { class: "tn" }, icon(d.id), nameEl(d.id))), h("td", { class: "num" }, fmt(d.p)),
      h("td", { class: "num " + chCls(d.c) }, fmt(d.c)))));

  // куди веде об'єкт стартової зали: стовп — галерея на мапі, котел — його крафт, піч — поліматеріал
  const hallHash = (o) => o.k === "pillar" ? mapHash(+o.link.slice(1), st.mm, null)
    : o.link?.startsWith("craft:") ? `#craft/${["weapons", "armor", "jewelry"].indexOf(o.link.slice(6))}/0`
    : o.link === "mats" ? "#items/" + POLY : null;
  const hallList = () => D.hall ? [h("h4", {}, "Стартова зала"),
    h("p", { class: "muted small" }, "Звідси починається кожен похід: у стовпа-активатора береш квест галереї — і ворота навколо її порталу зникають."),
    D.hall.filter((o) => o.n && o.X < 70 && o.Y < 100).map((o) => h("div", { class: "hall-row" },
      h("span", { class: `dot ${o.k}` }),
      hallHash(o) ? h("a", { onclick: () => go(hallHash(o)) }, o.n) : h("b", {}, o.n),
      o.note ? h("span", { class: "muted small" }, ` — ${o.note}`) : null))] : null;

  // чи є об'єкт у вибраному стані: g — галерея (null — уся мапа), mode, t — рівень (null — не вибрано: показати все)
  // ворота з логікою з AI сервера (o.gl: хто відчиняє / зачиняє): відчинені, якщо їх відчиняє вибір у стовпа,
  // що відповідає стану (квест галереї, режим і рівень; «середню» кількість мобів вважаємо обраною). Ворота, які
  // відчиняє смерть боса, лишаються зачиненими — на мапі це видно, з приміткою, хто відчиняє.
  function gateOpen(o, g, mode, t) {
    return (o.gl.open || []).some((e) => e.c && (
      e.c.t !== undefined ? e.c.g === g && e.c.mode === mode && e.c.t === t
        : e.c.mobs !== undefined ? e.c.g === g && e.c.mobs
        : e.c.bosses !== undefined ? false
        : e.c.mode ? e.c.mode === mode
        : e.c.g === g));
  }
  function objShown(o, g, mode, t) {
    if (g === null || t === null || t === undefined) return true;
    if (o.k === "gate" && o.gl) return !gateOpen(o, g, mode, t);
    if (o.open !== undefined) return o.open !== g;              // вхідні ворота галереї відчинені, коли вона йде
    const c = o.c;
    if (!c) return true;
    if (c.g !== g) return o.k === "step" || (!c.mode && !c.t);   // інша галерея: лише безумовне (і стовпи вибору — усі)
    return (!c.mode || c.mode === mode) && (!c.t || c.t.includes(t));
  }
  let selObj = null;   // вибраний об'єкт на мапі {k: "obj" | "mob", i, hash}; скидається, щойно змінилась адреса
  // історія карток у панелі: перехід із картки на картку (квест → моб → предмет…) запам'ятовує, звідки прийшли;
  // клік по мапі (точка, модель у 3D) починає історію заново
  let hist = [];
  const here = () => ({ sel: selObj, hash: location.hash });
  const pickObj = (k, i) => { hist = []; selObj = { k, i, hash: location.hash }; renderMap(); };
  const nav = (k, i) => { hist.push(here()); selObj = { k, i, hash: location.hash }; renderMap(); };
  const navBoss = (key) => { hist.push(here()); selObj = null; go(mapHash(st.mg, st.mm, st.mt, key)); };
  function goBack() {
    const e = hist.pop();
    if (e) {
      selObj = e.sel ? { ...e.sel, hash: e.hash } : null;
      if (location.hash !== e.hash) go(e.hash); else renderMap();
      return;
    }
    selObj = null;
    if (st.sel) go(mapHash(st.mg, st.mm, st.mt)); else renderMap();
  }
  const back = () => h("p", { class: "backtop" }, h("a", { onclick: goBack }, "← назад"));
  function mobPanel(i) {
    const [id, , , , , mg, mm, mt] = D.mobs.l[i], t = D.mobs.t[id];
    const same = D.mobs.l.filter((r) => D.mobs.t[r[0]].n === t.n && r[5] === mg && r[6] === mm && r[7] === mt).length;
    const g = D.galleries[mg];
    return [back(), h("h3", {}, t.n), h("div", { class: "sub" }, g ? `${code(g, mt)} · ${mm === "solo" ? "соло" : "паті"} · рівень моба ${t.lv}` : `рівень ${t.lv}`),
      h("p", {}, mg === -1 ? "Блукає завжди, незалежно від режиму й рівня." : `Звичайний моб. На цьому рівні таких: ${same}.`),
      D.mobs.l[i][8] ? h("p", { class: "muted small" }, "Патрулює маршрутом (пунктир на мапі) — у 3D видно, як ходить.") : null,
      t.d && t.d.length ? [dropInfo(t),
        (() => { const main = t.d.filter((d) => d.craft && !isCommon(d.id)), other = t.d.filter((d) => !d.craft || isCommon(d.id));
          return [main.length ? [h("h4", {}, "Матеріали для крафту"), dropTable(main, false, false, pickItem)] : null,
            other.length ? [h("h4", {}, main.length ? "Інший дроп" : "Дроп"), dropTable(other, !!main.length, false, pickItem)] : null]; })()]
        : h("p", { class: "muted" }, "Дропу немає."),
      questList(questsWithMob(new Set(D.mobs.l.filter((r) => D.mobs.t[r[0]].n === t.n).map((r) => r[0]))), "Потрібен у квестах"),
    ];
  }
  // ---- квести (data/quests.json ← tasks.data сервера) ----
  const Q = D.quests || { q: {}, tier: {}, gal: {}, story: [], npc: {} };
  const qName = (o) => o.n || `Квест ${o.id}`;
  const qnum = (v) => Number(v).toLocaleString("uk-UA");
  // моби, яких вимагає квест (з підквестами) — підсвічуються на мапі
  const questMobs = (o, s = new Set()) => { (o.kill || []).forEach((k) => s.add(k.mob)); (o.sub || []).forEach((x) => questMobs(x, s)); return s; };
  const bossOfMob = (mid) => { for (const g of D.galleries) for (const b of g.bosses) for (const k of ["solo", "party"]) if ((b[k] || []).includes(mid)) return b; return null; };
  function npcLink(id) {
    const nm = Q.npc[id] || `NPC ${id}`, i = D.hall ? D.hall.findIndex((o) => o.id === id) : -1;
    return i >= 0 ? h("a", { onclick: () => nav("obj", i) }, nm) : h("b", {}, nm);
  }
  function mobLink(k) {
    const b = bossOfMob(k.mob);
    if (b) return h("a", { onclick: () => navBoss(b.key) }, k.mn);
    const i = D.mobs ? D.mobs.l.findIndex((r) => r[0] === k.mob && (r[5] === st.mg && r[6] === st.mm && r[7] === st.mt)) : -1;
    return i >= 0 ? h("a", { onclick: () => nav("mob", i) }, k.mn) : h("b", {}, k.mn);
  }
  const itemLink = (id, nm) => D.items[id] ? h("a", { onclick: () => pickItem(id) }, nameEl(id)) : h("b", {}, nm);
  const pct = (p) => `${String(+(p * 100).toFixed(1)).replace(".", ",")}%`;
  function qNeeds(o) {
    const rows = [];
    for (const k of o.kill || []) {
      rows.push(k.item
        ? h("li", {}, "Здобути ", itemLink(k.item, k.in), ` ×${k.ic} з `, mobLink(k), k.p < 1 ? h("span", { class: "muted" }, ` (падає з шансом ${pct(k.p)})`) : null)
        : h("li", {}, "Убити ", mobLink(k), k.n ? ` ×${k.n}` : ""));
    }
    for (const it of o.items || []) rows.push(h("li", {}, "Принести ", itemLink(it.id, it.nm), ` ×${it.n}`, srcInline(it.id)));
    for (const it of o.prem || []) rows.push(h("li", { class: "muted" }, "Щоб узяти, мати ", itemLink(it.id, it.nm), ` ×${it.n}`));
    if (o.m === 3 && o.to) rows.push(h("li", {}, "Поговорити з ", npcLink(o.to)));
    if (o.to && o.m !== 3 && !o.sub) rows.push(h("li", { class: "muted" }, "Здати: ", npcLink(o.to)));
    if (o.m === 4) rows.push(h("li", {}, "Дійти до потрібного місця"));
    return rows.length ? h("ul", { class: "q-need" }, rows) : null;
  }
  function qAward(o) {
    const a = o.aw;
    if (!a) return null;
    const parts = [a.gold && `${qnum(a.gold)} золота`, a.exp && `${qnum(a.exp)} досвіду`, a.sp && `${qnum(a.sp)} духу`, a.rep && `${a.rep} репутації`].filter(Boolean);
    return h("div", { class: "q-aw" }, parts.length ? h("div", {}, "Нагорода: ", parts.join(" · ")) : null,
      (a.cand || []).map((c) => h("div", {}, c.rand ? "Випадково одне з: " : "Предмети: ",
        c.items.map((it, j) => [j ? ", " : "", itemLink(it.id, it.nm), it.n > 1 ? ` ×${it.n}` : "", it.p < 1 ? ` (${pct(it.p)})` : ""]))),
      a.next && Q.q[a.next] ? h("div", {}, "Далі: ", h("a", { onclick: () => nav("quest", a.next) }, qName(Q.q[a.next]))) : null);
  }
  const ORD = { seq: "Кроки — по черзі:", one: "Обрати один із варіантів:", rand: "Видається один випадковий:", all: "Усі кроки, у будь-якому порядку:" };
  function qStep(o, depth) {
    return h("li", { class: "q-step" }, h("div", { class: "q-sn" }, qName(o)), o.d ? h("div", { class: "q-d" }, o.d) : null,
      qNeeds(o), qAward(o),
      o.sub ? [h("div", { class: "q-ord" }, ORD[o.ord] || ""), h("ol", { class: "q-steps" }, o.sub.map((x) => qStep(x, depth + 1)))] : null,
      dialogs(o));
  }
  function dialogs(o) {
    if (!o.t1 && !o.t2) return null;
    return h("details", { class: "q-talk" }, h("summary", {}, "Діалоги"),
      o.t1 ? [h("div", { class: "q-th" }, "Під час видачі"), o.t1.map((s) => h("p", {}, s))] : null,
      o.t2 ? [h("div", { class: "q-th" }, "Під час здачі"), o.t2.map((s) => h("p", {}, s))] : null);
  }
  function questPanel(id) {
    const o = Q.q[id];
    return [back(), h("h3", {}, qName(o)),
      h("div", { class: "sub" }, o.giver ? ["Видає: ", npcLink(o.giver)] : null, o.lv ? ` · рівень ${o.lv[0]}+` : "", o.team ? " · у групі" : ""),
      o.d ? h("p", { class: "q-d" }, o.d) : null,
      qNeeds(o), qAward(o),
      o.sub ? [h("h4", {}, ORD[o.ord] || "Кроки"), h("ol", { class: "q-steps" }, o.sub.map((x) => qStep(x, 1)))] : null,
      dialogs(o),
      h("p", { class: "muted small" }, "Тексти — з файлів сервера, як є (частина діалогів не перекладена). Назви квестів у грі обрізані."),
    ];
  }
  // квести, які видає або приймає NPC (з підквестами), і квести, де треба вбити когось із мобів
  const qHas = (o, f) => f(o) || (o.sub || []).some((x) => qHas(x, f));
  const questsOfNpc = (id) => Object.keys(Q.q).filter((k) => qHas(Q.q[k], (o) => o.giver === id || o.to === id)).map(Number);
  const questsWithMob = (ids) => Object.keys(Q.q).filter((k) => qHas(Q.q[k], (o) => (o.kill || []).some((x) => ids.has(x.mob)))).map(Number);
  // квести поза данжем (Хроно тощо, Q.ext: [id, група]), де ціль — бос ХХ: [{qid, grp, b, gi, mid, mode, t, path}]
  // mode: solo / party; високий — якщо бос є лише на високій кількості босів
  const EXT = (() => {
    const out = [], where = {};
    D.galleries.forEach((g, gi) => g.bosses.forEach((b) => ["solo", "party"].forEach((mode) => (b[mode] || []).forEach((mid, t) => {
      if (mid !== null && mid !== undefined) where[mid] = { b, gi, mode, t };
    }))));
    const walk = (o, qid, grp, path) => {
      for (const k of o.kill || []) if (where[k.mob]) out.push({ qid, grp, mid: k.mob, step: path, ...where[k.mob] });
      for (const x of o.sub || []) walk(x, qid, grp, x.n || path);
    };
    for (const [qid, grp] of Q.ext || []) if (Q.q[qid]) walk(Q.q[qid], qid, grp, "");
    return out;
  })();
  const extWhere = (x) => `${code(D.galleries[x.gi], x.t)} ${x.mode === "solo" ? "соло" : "паті"}` +
    (x.mode === "party" ? (x.b.high_only ? ", висока кількість босів" : ", середня кількість босів") : "");
  function extBlock(b) {
    const rows = EXT.filter((x) => x.b === b);
    if (!rows.length) return null;
    return [h("h4", {}, "Квести поза данжем"), rows.map((x) => h("div", { class: "q-row" },
      h("a", { onclick: () => nav("quest", x.qid) }, qName(Q.q[x.qid])), " ", h("span", { class: "tag" }, x.grp),
      h("div", { class: "muted small" }, `${D.monsters[x.mid].n} — ${extWhere(x)}`)))];
  }
  function renderStartExt() {
    const box = $("#start-ext");
    if (!box) return;
    const groups = [...new Set(EXT.map((x) => x.grp))];
    put(box, groups.map((grp) => [groups.length > 1 ? h("h3", {}, grp) : null, h("div", { class: "table-wrap" }, h("table", { class: "dtab ext-tab" },
      h("tr", {}, h("th", {}, "Квест"), h("th", {}, "Кого вбити"), h("th", {}, "Де")),
      EXT.filter((x) => x.grp === grp).map((x, i, arr) => h("tr", {},
        h("td", {}, i && arr[i - 1].qid === x.qid ? "" : [h("b", {}, qName(Q.q[x.qid])), h("span", { class: "muted small" }, ` ${x.qid}`)]),
        h("td", {}, h("a", { onclick: () => go(mapHash(x.gi, x.mode, x.t, x.b.key)) }, D.monsters[x.mid].n)),
        h("td", {}, extWhere(x))))))]));
  }
  const questList = (ids, title) => ids && ids.length ? [h("h4", {}, title),
    ids.map((id) => h("div", { class: "q-row" }, h("a", { onclick: () => nav("quest", id) }, qName(Q.q[id])),
      Q.q[id].giver ? h("span", { class: "muted small" }, ` — ${Q.npc[Q.q[id].giver] || ""}`) : null))] : null;

  // хто на рівні (галерея g, режим, рівень t) дропає предмет: боси й звичайні моби, найбільший шанс за вбивство
  function tierSources(id, g = st.mg, mode = st.mm, t = st.mt) {
    const out = [];
    if (g === null || t === null) return out;
    for (const b of D.galleries[g].bosses) {
      const mid = ((mode === "solo" ? b.solo : b.party) || [])[t];
      const d = mid != null && D.monsters[mid] ? D.monsters[mid].d.find((x) => x.id === id) : null;
      if (d) out.push({ boss: b, mid, c: d.c });
    }
    const seen = {};
    if (D.mobs) D.mobs.l.forEach((r, i) => {
      if (!(r[5] === g && r[6] === mode && r[7] === t)) return;
      const mt = D.mobs.t[r[0]], d = (mt.d || []).find((x) => x.id === id);
      if (!d) return;
      const s = seen[mt.n] || (seen[mt.n] = { mob: mt.n, i, ids: new Set(), c: 0, n: 0 });
      s.ids.add(r[0]); s.n++; s.c = Math.max(s.c, d.c);
    });
    return out.concat(Object.values(seen)).sort((a, b) => b.c - a.c);
  }
  const srcLink = (s) => s.boss ? h("a", { onclick: () => navBoss(s.boss.key) }, bName(s.boss, s.mid))
    : h("a", { onclick: () => nav("mob", s.i) }, s.mob);
  const srcInline = (id) => {
    const s = tierSources(id);
    return s.length ? h("div", { class: "muted small" }, "Падає тут з: ", s.slice(0, 4).map((x, j) => [j ? ", " : "", srcLink(x), ` (${fmt(x.c)})`]),
      s.length > 4 ? ` і ще ${s.length - 4}` : "") : null;
  };
  function itemMapPanel(id) {
    const s = tierSources(id);
    return [back(), h("div", { class: "title-row" }, icon(id, "big"), h("h3", {}, nameEl(id))),
      st.mt !== null ? h("div", { class: "sub" }, `${code(D.galleries[st.mg], st.mt)} · ${st.mm === "solo" ? "соло" : "паті"}`) : null,
      h("h4", {}, "Падає на цьому рівні"),
      s.length ? h("table", { class: "dtab" }, h("tr", {}, h("th", {}, "З кого"), h("th", {}, "за вбивство")),
        s.map((x) => h("tr", {}, h("td", {}, srcLink(x), x.n > 1 ? h("span", { class: "muted small" }, ` ×${x.n} на рівні`) : null),
          h("td", { class: "num " + chCls(x.c) }, fmt(x.c)))))
        : h("p", { class: "muted" }, "На цьому рівні не падає."),
      h("p", { class: "muted small" }, "Моби, з яких падає, підсвічені на мапі."),
      questList(Object.keys(Q.q).filter((k) => qHas(Q.q[k], (o) => (o.items || []).some((x) => x.id === id) || (o.kill || []).some((x) => x.item === id))).map(Number), "Потрібен у квестах"),
      h("p", {}, h("a", { onclick: () => go("#items/" + id) }, "Відкрити в «Матеріалах»")),
    ];
  }
  const pickItem = (id) => nav("item", id);
  // усі моби того ж виду (за назвою) на тому ж рівні — щоб підсвітити разом
  function sameMobs(i) {
    const [, , , , , g, m, t] = D.mobs.l[i], n = D.mobs.t[D.mobs.l[i][0]].n;
    return new Set(D.mobs.l.filter((r) => r[5] === g && r[6] === m && r[7] === t && D.mobs.t[r[0]].n === n).map((r) => r[0]));
  }

  // хто відчиняє / зачиняє ворота: бос (клікабельний) і коли, або вибір у стовпа
  const bossByKey = (key) => { for (const g of D.galleries) { const b = g.bosses.find((x) => x.key === key); if (b) return b; } return null; };
  // ім'я боса з логіки воріт — як у грі на вибраному рівні й режимі
  const glName = (e) => { const b = e.key && bossByKey(e.key); return b ? bName(b, st.mt !== null && st.mt !== undefined ? mapRecs(b)[st.mt] : null) : e.n; };
  const glRow = (e) => h("li", {}, e.ctl ? e.ctl : [e.key ? h("a", { onclick: () => navBoss(e.key) }, glName(e)) : h("b", {}, e.n), ` — ${e.w}`]);
  const gateInfo = (o) => o.gl ? [
    o.gl.open.length ? [h("h4", {}, "Відчиняються"), h("ul", { class: "q-need" }, o.gl.open.map(glRow))] : null,
    o.gl.close.length ? [h("h4", {}, "Зачиняються"), h("ul", { class: "q-need" }, o.gl.close.map(glRow))] : null,
    h("p", { class: "muted small" }, "З AI-поведінки монстрів сервера (aipolicy): смерть боса чи вибір у стовпа вмикає або вимикає контролер воріт.")] : null;
  // ---- механіка боса (data/mech.json ← AI сервера): події за умовами й дії ----
  const mechPts = (m) => (m && m.mech ? m.mech.flatMap((e) => e.a.filter((x) => x.k === "spawn")
    .flatMap((x) => (x.pts || []).map((p) => [...p, x.traps && !x.mobs.length ? "trap" : "mob", e.w]))) : []);
  function mechAct(x) {
    if (x.k === "skill") return h("li", {}, "Вміння ", skillEl(x.id, x.lv, x.n, x.d));
    if (x.k === "spawn" || x.k === "despawn") {
      const what = [...x.mobs.map(([n, c]) => `${n}${c > 1 ? " ×" + c : ""}`), x.traps ? `пастки ×${x.traps}` : null].filter(Boolean).join(", ");
      return h("li", { class: x.k === "despawn" ? "muted" : "" }, x.start ? "Поруч стоїть: " : x.k === "spawn" ? "З'являються: " : "Зникають: ", h("b", {}, what),
        x.k === "spawn" && x.pts && x.pts.length ? h("span", { class: "muted small" }, " — позначено на мапі") : null);
    }
    if (x.k === "gate") return h("li", { class: x.on ? "" : "muted" }, x.on ? (x.ring ? "Довкола зали з'являється кільце воріт" : x.n ? "Зачиняються ворота" : "Зачиняються двері зали — не вийти")
      : (x.ring ? "Кільце воріт зникає" : x.n ? "Відчиняються ворота" : "Двері зали відчиняються"), x.n > 1 ? ` (${x.n})` : "");
    if (x.k === "note") return h("li", {}, h("b", {}, x.t));
    if (x.k === "aggro") return h("li", {}, "Скидає агро — б'є того, хто ближче / першим");
    return null;
  }
  // механіка — за кнопкою (за замовчуванням згорнута); точки на мапі — лише коли розгорнута
  let mechOpen = false;
  function mechBlock(m) {
    if (!m.mech || !m.mech.length) return null;
    const btn = h("button", { class: "btn mech-btn" + (mechOpen ? " on" : ""), onclick: () => { mechOpen = !mechOpen; renderMap(); } },
      mechOpen ? "▾ Механіка боса" : "▸ Механіка боса");
    if (!mechOpen) return btn;
    badSeen = new Set();
    const evs = m.mech.map((e) => {
      const acts = e.a.map(mechAct).filter(Boolean);
      return acts.length ? h("div", { class: "mech-ev" }, h("div", { class: "mech-w" }, e.w), h("ul", { class: "q-need" }, acts)) : null;
    });
    badSeen = null;
    return [btn, evs, h("p", { class: "muted small" }, "З AI-поведінки сервера (aipolicy): умови, таймери, вміння, виклик мобів і пасток. " +
      "Що робить вміння — за його китайською назвою з клієнта; точних цифр шкоди в клієнті немає, їх рахує сервер.")];
  }

  function objPanel(o) {
    const qs = o.id ? questsOfNpc(o.id) : [];
    return [back(), h("h3", {}, o.n || (o.k === "gate" ? "Ворота" : "")), o.note && !o.gl ? h("p", {}, o.note) : null,
      gateInfo(o),
      questList(qs, "Квести"),
      o.k === "chest" && o.item ? [h("p", {}, "Дає матеріал (один):"), dropRow(o.item, null, { tag: o.num, onclick: () => go("#items/" + o.item) }),
        h("p", { class: "muted small" }, (o.zone ? `Місце випадкове — будь-де в зоні ~${o.zone}×${o.zone} м навколо позначки. ` : "") +
          "На кожному рівні — свій матеріал і своя кількість скринь.")] : null,
      o.k === "trap" ? h("p", { class: "muted small" }, o.dome ? "Статуя із зеленим куполом; стоїть завжди. Пастки, які викликають боси під час бою, тут не показано."
        : o.path ? "Куля-пастка котиться коридором туди-сюди (помаранчевий пунктир на мапі; у 3D видно рух). Влучання — дуже боляче." : "Куля-пастка.") : null,
      o.to ? h("p", { class: "muted small" }, "Лінія на мапі показує, куди переносить телепорт.") : null,
      o.c && o.c.mode ? h("p", { class: "muted small" }, `Лише в режимі «${o.c.mode === "solo" ? "соло" : "паті"}»` +
        (o.c.t ? `, рівень ${o.c.t.map((x) => `${o.c.g + 1}-${x + 1}`).join(", ")}` : "") + ".") : null,
      hallHash(o) ? h("p", {}, h("a", { onclick: () => go(hallHash(o)) }, o.k === "pillar" ? "Відкрити галерею на мапі" : "Відкрити крафт")) : null,
    ];
  }

  // ---- 3D у вікні мапи ----
  const V3D = 9;   // версія 3d.html (кеш браузера) — піднімати при змінах
  const is3d = () => store("xx.map3d") === "1";
  let frame3d = null;
  function show3d() {
    const on = is3d();
    $("#map-view").classList.toggle("v3d", on);
    if (!on) return;
    const hash = `#${st.mg}/${st.mm}/${st.mt}` + (st.sel ? `/${st.sel}` : "");
    if (!frame3d) {
      frame3d = h("iframe", { class: "map3d", title: "3D-модель галереї", src: `3d.html?embed&v=${V3D}${hash}` });
      add($("#map-view"), frame3d);
      frame3d.addEventListener("load", () => renderMap());   // після завантаження — передати вибране
    } else if (frame3d.contentWindow && frame3d.contentWindow.location.hash !== hash) {
      frame3d.contentWindow.location.hash = hash;
    }
  }
  // вміння: назва, що робить (tools/skill_notes.py — за китайською назвою), множник за рівнем; хибний переклад клієнта — окремо
  let badSeen = null;   // у картці «опис у грі — помилка перекладу» показуємо лише раз на вміння
  function skillEl(id, lv, n0, d0) {
    const s = (D.skills && D.skills[id]) || { n: n0, d: d0 };
    const big = lv > 100;                                      // службове значення в AI, не рівень
    const calc = !big && s.pl ? `на рівні ${lv}: ${s.pl * lv}%` : !big && s.stun ? `на рівні ${lv}: оглушення ${5 + lv} с` : "";
    return [h("b", { title: s.cn || "" }, s.n || n0), lv > 1 && !big ? ` (рів. ${lv})` : "",
      s.d ? h("div", { class: "muted small" }, s.d, calc ? h("b", {}, ` ${calc[0].toUpperCase() + calc.slice(1)}.`) : null) : null,
      s.bad && !(badSeen && badSeen.has(id)) ? (badSeen && badSeen.add(id), h("div", { class: "muted small" }, `Опис у грі: «${s.bad}» — схоже на помилку перекладу.`)) : null];
  }
  // власне вміння боса (запис монстра): звичайне вміння, яке він кидає в бою
  const ownSkill = (m) => m.sk ? h("div", { class: "own-skill" }, h("span", { class: "muted small" }, "Вміння в бою: "), skillEl(m.sk[0], m.sk[1])) : null;
  // дії боса в 3D: 3D повідомляє, які є (xx3dClips), картка показує кнопки, натискання — програти в 3D
  const bossClips = {};
  const ACT_UA = { "стоїть": "Стоїть", "відпочиває": "Відпочиває", "насторожі": "Насторожі", "іде": "Іде", "біжить": "Біжить",
    "отримує удар": "Отримує удар", "смерть": "Смерть" };
  const BASIC_UA = ["стоїть", "відпочиває", "насторожі", "іде", "біжить", "отримує удар", "смерть"];
  function actButtons(key, m) {
    const fam = bossClips[key];
    if (!is3d() || !fam || !fam.length) return null;
    // у грі вміння монстра грає комбіновану дію «<рідна назва вміння>…», а без неї — «技能…» («вміння»); у .ecm вона зібрана
    // з базової анімації — m.sa (tools/build_site.py): у Конга, Змія, Чжень Цзюня це «лють», у Цинь Тяня — «вітряна куля»
    const cap = (f) => f[0].toUpperCase() + f.slice(1);
    const hasSkill = !!(m && (m.sk || (m.mech || []).some((e) => e.a.some((x) => x.k === "skill"))));
    const sa = m && m.sa && fam.includes(m.sa) ? m.sa : null;
    const extra = fam.filter((f) => !BASIC_UA.includes(f) && !/^атака/.test(f) && (f !== sa || !hasSkill) && f !== "магічна атака").map((f) => `«${cap(f)}»`);
    const note = (!hasSkill ? "Вмінь у цього боса немає — у грі лише звичайні удари «Атака 1/2»."
      : sa ? `У грі звичайні удари — «Атака 1/2», а вміння боса показуються дією «${cap(sa)}».`
      : "У грі звичайні удари — «Атака 1/2»; для вмінь у моделі окремої дії немає.") +
      (extra.length ? ` ${extra.join(", ")} у ХХ, найімовірніше, не ${extra.length > 1 ? "використовуються — це дії" : "використовується — це дія"} інших монстрів з цією моделлю.` : "");
    return h("div", { class: "acts" }, h("div", { class: "muted small" }, "Дії в 3D:"),
      fam.map((f) => h("button", { class: "btn act", onclick: () => frame3d && frame3d.contentWindow.postMessage({ xx3dAct: { key, fam: f } }, location.origin) },
        ACT_UA[f] || f[0].toUpperCase() + f.slice(1))), h("div", { class: "muted small" }, note));
  }
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.xx3dClips) return;
    const { key, fam } = e.data.xx3dClips;
    if (JSON.stringify(bossClips[key]) === JSON.stringify(fam)) return;
    bossClips[key] = fam;
    if (st.sel === key) renderMap();
  });
  // клік по об'єкту в 3D → та сама панель, що й на мапі
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.xx3d) return;
    const p = e.data.xx3d;
    if (p.k === "boss") { hist = []; selObj = null; go(mapHash(st.mg, st.mm, st.mt, p.key)); }
    else pickObj(p.k, p.i);
  });
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  function renderMap() {
    if (selObj && selObj.hash !== location.hash) selObj = null;
    if (!labelsBuilt) { buildLabels(); setupMapControls(); }
    const g = st.mg === null ? null : D.galleries[st.mg];
    seg($("#map-gal"), [["all", "Уся мапа"], ...D.galleries.map((x, i) => [i, x.name, `«${x.title}» — ${x.area}`])],
      st.mg === null ? "all" : st.mg, (v) => go(v === "all" ? "#map" : mapHash(v, st.mm, st.mt)));
    const ms = $("#map-mode"), ts = $("#map-tier");
    // 2D / 3D в одному вікні: 3D — сторінка 3d.html?embed у рамці поверх мапи; галерею, режим і рівень обирає мапа
    const b3 = $("#map-3d");
    if (!b3.dataset.on) { b3.dataset.on = 1; b3.onclick = () => { store("xx.map3d", is3d() ? "0" : "1"); renderMap(); }; }
    if (is3d() && (st.mg === null || st.mt === null)) { go(mapHash(st.mg ?? 0, st.mm, st.mt ?? 2)); return; }
    b3.textContent = is3d() ? "2D" : "3D";
    b3.title = is3d() ? "Плоска мапа" : "Об'ємна модель галереї";
    show3d();
    ms.hidden = ts.hidden = !g;
    if (g) {
      seg(ms, [["solo", "Соло"], ["party", "Паті"]], st.mm, (v) => go(mapHash(st.mg, v, st.mt, st.sel)));
      seg(ts, g.tiers.map((x, i) => [i, code(g, i), x]), st.mt, (v) => go(mapHash(st.mg, st.mm, v)));
    }

    const layer = $("#map-layer");
    if (st.mg !== lastFit) { lastFit = st.mg; fitView(true); }
    const showBosses = g && st.mt !== null;
    layer.classList.toggle("bosses", !!showBosses);
    layer.classList.toggle("overview", !g);
    document.querySelectorAll("#map-labels .lbl").forEach((el) =>
      el.classList.toggle("dim", !!g && +el.dataset.g !== st.mg));

    const pins = $("#map-pins");
    put(pins);
    const pinKey = `${st.mg}/${st.mm}/${st.mt}`, still = pinKey === lastPins;  // лише вибір боса — без анімації появи
    lastPins = pinKey;
    const shown = [];
    if (showBosses) for (const b of g.bosses) {
      const mid = mapRecs(b)[st.mt];
      if (mid === null || mid === undefined) continue;
      const pts = [];
      for (const p of bossPos(b, mid)) if (!pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 6)) pts.push(p);
      shown.push(b);
      pts.forEach((p, i) => add(pins, h("div", {
        class: "pin" + (st.sel === b.key ? " sel" : "") + (still ? " still" : ""), title: bName(b, mid),
        style: `left:${p[0] / 10.24}%;top:${p[1] / 10.24}%;animation-delay:${shown.length * 40}ms`,
        onclick: () => { hist = []; go(mapHash(st.mg, st.mm, st.mt, b.key)); },
      }, i === 0 ? h("span", {}, bName(b, mid)) : null)));
    }

    // об'єкти данжу (data/hall.json): NPC, ворота (риски), телепорти; з вибраним рівнем — лише ті, що є в цьому стані
    if (D.hall) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 1024 1024"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "obj-lines");
      add(pins, svg);
      D.hall.forEach((o, i) => {
        if (!objShown(o, st.mg, st.mm, st.mt)) return;
        const pos = `left:${o.X / 10.24}%;top:${o.Y / 10.24}%`;
        if (o.k === "gate") {
          const gt = o.gl ? o.gl.open.filter((e) => !e.ctl).map((e) => `відчиняє ${glName(e)} (${e.w})`).join("; ") : o.note;
          add(pins, h("div", { class: "gbar" + (selObj && selObj.k === "obj" && selObj.i === i ? " sel" : ""), title: "Ворота" + (gt ? ` — ${gt}` : ""), onclick: () => pickObj("obj", i),
            style: `${pos};width:${14.1 / 10.24}%;transform:translate(-50%,-50%) rotate(${o.rot || 0}deg)` }));
          return;
        }
        if (o.k === "messenger") return;
        const sel = selObj && selObj.k === "obj" && selObj.i === i;
        const tip = o.k === "chest" && o.item ? `${o.n}: ${item(o.item).n} (${o.num})` : o.n + (o.note ? ` — ${o.note}` : "");
        add(pins, h("div", {
          class: `pin hall ${o.k}` + (sel ? " sel" : "") + (still ? " still" : ""), title: tip,
          style: pos, onclick: () => pickObj("obj", i),
        }));
        if (sel && o.to) {
          const ln = document.createElementNS("http://www.w3.org/2000/svg", "line");
          Object.entries({ x1: o.X, y1: o.Y, x2: o.to[0], y2: o.to[1] }).forEach(([k, v]) => ln.setAttribute(k, v));
          svg.append(ln);
          add(pins, h("div", { class: "pin hall dest", title: "Куди веде телепорт", style: `left:${o.to[0] / 10.24}%;top:${o.to[1] / 10.24}%` }));
        }
      });
    }

    // маршрути патрулів (data/paths.json ← path.sev): моби рівня — червоний пунктир, кулі-пастки — помаранчевий
    if (D.paths && showBosses) {
      const ps = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      ps.setAttribute("viewBox", "0 0 1024 1024"); ps.setAttribute("preserveAspectRatio", "none"); ps.setAttribute("class", "obj-lines patrol");
      const draw = (pid, cls) => {
        const p = D.paths[pid];
        if (!p) return;
        const pl = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        pl.setAttribute("points", p.map(([x, y]) => `${x},${y}`).join(" ")); pl.setAttribute("class", cls);
        ps.append(pl);
      };
      const seenP = new Set();
      if ($("#map-mobs").checked && D.mobs) for (const r of D.mobs.l)
        if (r[8] && !seenP.has(r[8]) && ((r[5] === st.mg && r[6] === st.mm && r[7] === st.mt) || r[5] === -1)) { seenP.add(r[8]); draw(r[8], "pmob"); }
      if (D.hall) for (const o of D.hall) if (o.path && !seenP.has(o.path)) { seenP.add(o.path); draw(o.path, "pball"); }
      add(pins, ps);
    }

    // звичайні моби вибраного рівня (data/mobs.json): дрібні точки, назва й рівень — у підказці
    const mobT = $("#map-mobs");
    if (!mobT.dataset.on) { mobT.dataset.on = 1; mobT.checked = store("xx.mapMobs") !== "0"; mobT.onchange = () => { store("xx.mapMobs", mobT.checked ? "1" : "0"); renderMap(); }; }
    const need = selObj && selObj.k === "quest" && Q.q[selObj.i] ? questMobs(Q.q[selObj.i])
      : selObj && selObj.k === "item" ? new Set(tierSources(selObj.i).flatMap((s) => s.boss ? [s.mid] : [...s.ids]))
      : selObj && selObj.k === "mob" ? sameMobs(selObj.i) : new Set();
    if (D.mobs && showBosses && (mobT.checked || need.size)) {
      D.mobs.l.forEach(([id, X, Y, , , mg, mm, mt], i) => {
        if (!((mg === st.mg && mm === st.mm && mt === st.mt) || mg === -1)) return;
        const t = D.mobs.t[id], sel = selObj && selObj.k === "mob" && selObj.i === i;
        add(pins, h("div", { class: "mob" + (sel ? " sel" : "") + (need.has(id) ? " need" : "") + (still ? " still" : ""), title: `${t.n} (рів. ${t.lv})`,
          style: `left:${X / 10.24}%;top:${Y / 10.24}%`, onclick: () => pickObj("mob", i) }));
      });
    }

    // механіка вибраного боса: де з'являються пастки й викликані моби
    const selBoss = shown.find((x) => x.key === st.sel);
    const mpts = selBoss && !selObj && mechOpen ? mechPts(D.monsters[mapRecs(selBoss)[st.mt]]) : [];
    for (const [X, Y, , k, w] of mpts) add(pins, h("div", { class: `mechpt ${k}`, title: `${k === "trap" ? "Пастка" : "Викликаний моб"} — ${w}`,
      style: `left:${X / 10.24}%;top:${Y / 10.24}%` }));

    // вибраний бос поза видимою частиною мапи — плавно центруємо на ньому
    const selB = shown.find((x) => x.key === st.sel);
    if (selB) {
      const p = bossPos(selB, mapRecs(selB)[st.mt])[0], S = viewSize();
      if (p) {
        const sx = VIEW.x + (VIEW.k * p[0] / 1024) * S, sy = VIEW.y + (VIEW.k * p[1] / 1024) * S;
        if (sx < S * 0.12 || sx > S * 0.88 || sy < S * 0.12 || sy > S * 0.88) {
          VIEW.x = S / 2 - (VIEW.k * p[0] / 1024) * S; VIEW.y = S / 2 - (VIEW.k * p[1] / 1024) * S;
          clampView(); applyView(true);
        }
      }
    }
    const panel = $("#map-panel");
    if (frame3d) frame3d.contentWindow.postMessage({ xx3dSel: selObj ? { k: selObj.k, i: selObj.i } : null, need: [...need], mech: mpts }, location.origin);
    if (selObj) {
      put(panel, selObj.k === "mob" ? mobPanel(selObj.i) : selObj.k === "quest" ? questPanel(selObj.i)
        : selObj.k === "item" ? itemMapPanel(selObj.i) : objPanel(D.hall[selObj.i]));
      return;
    }
    if (!g) {
      put(panel, h("h3", {}, "Храм сутінок"), h("p", {}, "Три галереї — три частини карти. Обери галерею зверху — мапа наблизиться до неї."),
        D.galleries.map((x, i) => h("div", { class: "drop", onclick: () => go(mapHash(i, st.mm, null)) },
          h("span", { class: "nm" }, h("b", {}, x.name), ` «${x.title}»`, h("div", { class: "arch" }, x.area)))), hallList(),
        questList(Q.story, "Сюжетні квести"));
      return;
    }
    if (!showBosses) {
      put(panel, h("h3", {}, `${g.name} «${g.title}»`), h("div", { class: "sub" }, g.area),
        h("p", {}, "Обери режим і рівень (" + g.tiers.map((_, i) => code(g, i)).join(", ") + ") — з'являться боси."),
        h("p", { class: "muted small" }, "У паті показано повний склад босів (високий режим)."),
        questList(Q.gal[st.mg], "Квест галереї"),
        h("p", { class: "muted small" }, "Квестові NPC стоять за воротами зали вибору режиму лише в паті; обери рівень, щоб побачити їхні квести."),
        st.mg === 0 ? hallList() : null);
      return;
    }
    const mode = st.mm === "solo" ? "соло" : "паті";
    const b = selB;
    if (!b) {
      put(panel, h("h3", {}, `${code(g, st.mt)} · ${mode}`), h("div", { class: "sub" }, `${g.name} «${g.title}» · ${g.tiers[st.mt]}`),
        shown.length ? h("p", { class: "muted" }, "Натисни на боса на мапі або в списку.") : h("p", { class: "muted" }, "Тут босів немає."),
        shown.map((x) => h("div", {}, h("button", { class: "boss-name", onclick: () => navBoss(x.key) }, bName(x, mapRecs(x)[st.mt])),
          st.mm === "party" && !x.solo ? h("span", { class: "tag" }, "лише високий") : null)),
        questList(Q.tier[`${st.mg}/${st.mm}/${st.mt}`], "Квести рівня"),
        st.mm === "solo" ? h("p", { class: "muted small" }, "У соло квестових NPC немає — квести рівня є лише в паті.") : null);
      return;
    }
    const m = D.monsters[mapRecs(b)[st.mt]];
    // основне — рідкісні матеріали боса; загальні (кістки, черепи…) — разом з іншим дропом
    const main = m.d.filter((d) => d.craft && !isCommon(d.id)), other = m.d.filter((d) => !d.craft || isCommon(d.id));
    put(panel, back(), h("h3", {}, m.n), h("div", { class: "sub" }, `${code(g, st.mt)} · ${mode}${st.mm === "party" && !b.solo ? ", лише високий" : ""}`,
      b.nick ? h("span", { class: "arch" }, ` · у народі «${b.nick}»`) : null),
      b.note ? h("div", { class: "note" }, b.note) : null,
      ownSkill(m),
      actButtons(b.key, m),
      mechBlock(m),
      dropInfo(m),
      h("h4", {}, "Матеріали для крафту"), main.length ? dropTable(main, false, false, pickItem) : h("p", { class: "muted" }, "Немає."),
      other.length ? [h("h4", {}, "Інший дроп"), dropTable(other, true, false, pickItem)] : null,
      questList(questsWithMob(new Set(mapRecs(b))).filter((id) => !(Q.ext || []).some((x) => x[0] === id)), "Потрібен у квестах"),
      extBlock(b));
  }

  /* ---------- Крафт ---------- */
  function sourcesBlock(tid) {
    if (tid === POLY) return h("div", { class: "src" }, "Плавиться з т3-ресурсів — ", h("a", { onclick: () => go("#items/" + POLY) }, "докладніше"));
    if (isSpirit(tid)) {
      const f = D.spirit_from[tid] || [];
      return h("div", { class: "src" }, f.length ? ["Розбери: ", f.map((x, i) => [i ? ", " : "", craftLink(x)])] : "Розбери річ попереднього рівня.");
    }
    const s = SRC[tid] || [];
    if (!s.length) return h("div", { class: "src" }, "Джерело невідоме.");
    return h("div", { class: "src" }, s.slice(0, 3).map((x, i) => [i ? h("br") : null,
      h("a", { onclick: () => go(srcHash(x)) }, srcLabel(x)), " — ", fmt(x.c)]),
    s.length > 3 ? [h("br"), h("a", { onclick: () => go("#items/" + tid) }, `ще ${s.length - 3}…`)] : null);
  }

  const num = (v) => (typeof v === "number" ? v.toLocaleString("uk-UA") : v);
  const propText = (p) => p.only_text ? p.name
    : `${p.name} ${p.value < 0 ? "" : "+"}${num(p.value)}${p.max !== undefined ? "~" + num(p.max) : ""}${p.pct ? "%" : ""}${p.unit ? " " + p.unit : ""}`;
  // Підказка в стилі гри (як у PW_Chornarada/gear_tip.js): назва → тип → рівень → характеристики →
  // обмеження за класом → вимоги → можливі додаткові властивості → опис.
  const REQ_LINE = { level: "Потрібний рівень", strength: "Потрібна сила", dexterity: "Потрібна спритність",
    intelligence: "Потрібний інтелект", endurance: "Потрібна витривалість", reputation: "Потрібна репутація" };
  const ALL_CLASSES = 12;  // CyberPW: маска 4095 — усі класи
  const statLine = (x) => `${x.name} ${x.plus && x.value >= 0 ? "+" : ""}${num(x.value)}${x.max !== undefined ? (x.plus ? "~" : "-") + num(x.max) : ""}`;
  function statsBlock(tid, withTitle = false, foot = null) {
    const s = D.stats[tid];
    if (!s) return null;
    const pool = s.pool && s.pool.items.length ? s.pool : null;
    return h("div", { class: "gear-tip" },
      withTitle ? h("div", { class: "gt-title" }, nameEl(tid)) : null,
      s.subtype ? h("div", {}, s.subtype) : null,
      s.rank !== undefined ? h("div", {}, `Рівень ${s.rank}`) : null,
      (s.stats || []).map((x) => h("div", {}, statLine(x))),
      s.classes && s.classes.length < ALL_CLASSES ? h("div", {}, "Обмеження за класом: " + s.classes.join(", ")) : null,
      Object.entries(s.req || {}).map(([k, v]) => h("div", {}, `${REQ_LINE[k] || k}: ${v}`)),
      pool ? pool.items.map((x) => h("div", { class: "gt-prop" }, propText(x))) : null,
      (s.desc || []).length ? [h("div", { class: "gt-gap" }), s.desc.map((l) => h("div", { class: "gt-desc" }, l))] : null,
      foot ? h("div", { class: "gt-foot" }, foot) : null);
  }

  /* ---- повний ланцюжок крафту: річ ← дух зброї ← річ попереднього рівня ← … ---- */
  const cellOf = (t) => { const at = CELL[t]; return at ? D.crafts[at.ki].tabs[at.ti].cells[at.ci] : null; };
  const skillOf = (t) => { const at = CELL[t]; return at ? D.crafts[at.ki].skill : ""; };
  const chainPick = {};  // дух зброї → обрана річ, яку розбирати (якщо варіантів кілька)
  // дерево: вузол {t, mult, c, choices, kids}; kids — речі, які треба розібрати на «дух зброї»
  function buildTree(t, mult = 1, depth = 0) {
    const c = cellOf(t);
    if (!c || depth > 12) return null;
    const node = { t, mult, c, choices: [], kids: [] };
    for (const [id, n] of c.m) if (isSpirit(id)) {
      const opts = (D.spirit_from[id] || []).filter((x) => cellOf(x));
      const pick = opts.includes(chainPick[id]) ? chainPick[id] : opts[0];
      node.choices.push({ sp: id, opts, pick });
      const kid = pick ? buildTree(pick, mult * n, depth + 1) : null;
      if (kid) node.kids.push(kid);
    }
    return node;
  }
  function renderChain(t) {
    const box = $("#craft-chain");
    const root = t ? buildTree(t) : null;
    if (!root || !root.kids.length) { put(box); box.hidden = true; return; }
    box.hidden = false;
    const total = {};
    let crafts = 0;
    const walk = (nd) => { crafts++; for (const [id, n] of nd.c.m) if (!isSpirit(id)) total[id] = (total[id] || 0) + n * nd.mult; nd.kids.forEach(walk); };
    walk(root);
    const ids = Object.keys(total).map(Number).sort((a, b) => (a === POLY) - (b === POLY) || isCommon(a) - isCommon(b) || total[b] - total[a]);
    const nodeEl = (nd) => h("li", {},
      h("div", { class: "chain-h" }, h("span", { class: "chain-it", onclick: () => { const at = CELL[nd.t]; go(`#craft/${at.ki}/${at.ti}/${at.ci}`); } },
        icon(nd.t), nameEl(nd.t, nd.mult > 1 ? ` ×${nd.mult}` : "")), h("span", { class: "tag" }, `${skillOf(nd.t)} рів. ${nd.c.lv}`)),
      h("div", { class: "chain-m" }, nd.c.m.map(([id, n]) => {
        const ch = nd.choices.find((x) => x.sp === id);
        if (ch && ch.opts.length > 1) {
          const sel = h("select", { title: "Яку річ розбирати на цей дух" },
            ch.opts.map((o) => h("option", { value: o, selected: o === ch.pick ? "selected" : null }, item(o).n)));
          sel.addEventListener("change", () => { chainPick[id] = +sel.value; renderChain(t); });
          return h("span", { class: "mini spirit" }, icon(id), "розбери: ", sel);
        }
        return h("span", { class: "mini" + (ch ? " spirit" : ""), title: item(id).n, onclick: () => go("#items/" + id) },
          icon(id), ch ? (ch.pick ? "розбір речі нижче" : "розбір речі (не з цих котлів)") : `×${n * nd.mult}`);
      })),
      nd.kids.length ? h("ul", { class: "tree" }, nd.kids.map(nodeEl)) : null);
    put(box, h("h3", {}, "Повний ланцюжок: ", nameEl(t)),
      h("p", { class: "muted small" }, `Щоб зробити цю річ з нуля, треба ${crafts} крафтів. Кожна річ робиться з «духу зброї», який дає розбір ` +
        "речі під нею, — тож крафтити починають знизу."),
      h("ul", { class: "tree root" }, nodeEl(root)),
      h("h4", {}, "Разом матеріалів"),
      h("div", { class: "totals" }, ids.map((id) => dropRow(id, null, { count: total[id] }))));
  }

  /* ---- підказка при наведенні на річ у котлі ---- */
  const tip = h("div", { class: "tip", hidden: true });
  document.body.append(tip);
  const canHover = window.matchMedia("(hover: hover)").matches;
  function showTip(e, t, lv, skill) {
    if (!canHover) return;
    put(tip, statsBlock(t, true) || h("div", { class: "gt-title" }, nameEl(t)));
    tip.hidden = false;
    moveTip(e);
  }
  function moveTip(e) {
    const r = tip.getBoundingClientRect();
    let x = e.clientX + 16, y = e.clientY + 16;
    if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 16;
    if (y + r.height > innerHeight - 8) y = Math.max(8, innerHeight - r.height - 8);
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  /* ---- порівняння речей ---- */
  const CMP = [];
  const statNum = (x) => (typeof x.value === "number" ? (x.max !== undefined ? (x.value + x.max) / 2 : x.value) : parseFloat(x.value));
  const statTxt = (x) => `${x.plus ? "+" : ""}${num(x.value)}${x.max !== undefined ? "-" + num(x.max) : ""}`;
  function toggleCmp(t) {
    const i = CMP.indexOf(t);
    if (i >= 0) CMP.splice(i, 1); else { CMP.push(t); if (CMP.length > 4) CMP.shift(); }
    renderCraft();
  }
  function renderCompare() {
    const box = $("#craft-compare");
    box.hidden = !CMP.length;
    if (!CMP.length) { put(box); return; }
    const S = CMP.map((t) => D.stats[t] || {});
    const rows = [];
    const names = [];
    for (const s of S) for (const x of s.stats || []) if (!names.includes(x.name)) names.push(x.name);
    for (const nm of names) rows.push([nm, S.map((s) => (s.stats || []).find((x) => x.name === nm)), true]);
    for (const k of ["level", "strength", "dexterity", "intelligence", "endurance"])
      if (S.some((s) => s.req && s.req[k])) rows.push([`Вимога: ${REQ[k].toLowerCase()}`, S.map((s) => (s.req && s.req[k] ? { value: s.req[k] } : null)), false]);
    put(box, h("div", { class: "cmp-h" }, h("h3", {}, "Порівняння"), h("button", { class: "linkbtn", onclick: () => { CMP.length = 0; renderCraft(); } }, "очистити")),
      h("div", { class: "table-wrap" }, h("table", { class: "cmp" },
        h("tr", {}, h("th", {}), CMP.map((t) => h("th", {}, h("div", { class: "cmp-it" },
          h("div", { class: "chain-it", onclick: () => { const at = CELL[t]; go(`#craft/${at.ki}/${at.ti}/${at.ci}`); } }, icon(t), nameEl(t)),
          h("button", { class: "linkbtn", onclick: () => toggleCmp(t) }, "прибрати"))))),
        h("tr", {}, h("td", { class: "rn" }, "Тип"), S.map((s) => h("td", {}, s.subtype || "—"))),
        rows.map(([nm, vals, higher]) => {
          const nums = vals.map((v) => (v ? statNum(v) : NaN)).filter((v) => !isNaN(v));
          const best = nums.length > 1 && Math.max(...nums) !== Math.min(...nums) ? (higher ? Math.max(...nums) : Math.min(...nums)) : NaN;
          return h("tr", {}, h("td", { class: "rn" }, nm), vals.map((v) => h("td", { class: v && statNum(v) === best ? "best" : "" }, v ? statTxt(v) : "—")));
        }),
        h("tr", {}, h("td", { class: "rn" }, "Додаткові властивості"), S.map((s) => h("td", { class: "pool" },
          s.pool && s.pool.items.length ? [s.pool.items.map((p) => h("div", {}, propText(p)))] : "—"))))));
  }

  function renderCraft() {
    const k = D.crafts[st.ck];
    if (st.ct >= k.tabs.length) st.ct = 0;
    seg($("#craft-kind"), D.crafts.map((x, i) => [i, x.title]), st.ck, (v) => go(`#craft/${v}/0`));
    seg($("#craft-tab"), k.tabs.map((x, i) => [i, x.title || i + 1]), st.ct, (v) => go(`#craft/${st.ck}/${v}`));
    const tab = k.tabs[st.ct];
    put($("#craft-grid"), tab.cells.map((c, i) => {
      if (!c) return h("div", { class: "cell empty" });
      const el = h("div", { class: "cell" + (st.cs === i ? " on" : "") + (CMP.includes(c.t) ? " cmp-on" : ""), onclick: () => { hideTip(); go(`#craft/${st.ck}/${st.ct}/${i}`); } },
        icon(c.t), h("span", { class: "lv" }, c.lv));
      el.addEventListener("mouseenter", (e) => showTip(e, c.t, c.lv, k.skill));
      el.addEventListener("mousemove", moveTip);
      el.addEventListener("mouseleave", hideTip);
      return el;
    }));
    // інтерфейс з картинками в атласі — заголовок у підказці замість title
    renderCompare();
    const panel = $("#craft-panel");
    const c = st.cs !== null ? tab.cells[st.cs] : null;
    if (!c) {
      put(panel, h("h3", {}, `Котел: ${k.title}`), h("p", {}, k.npc ? `У грі: «${k.npc}». ` : "", `Котли стоять у: ${CITY}.`),
        h("p", { class: "muted" }, "Обери річ у котлі. Цифра в кутку — потрібний рівень навички."));
      renderChain(null);
      return;
    }
    const sp = SPIRIT_OF[c.t];
    put(panel,
      h("div", { class: "title-row" }, icon(c.t, "big"), h("h3", {}, nameEl(c.t))),
      h("div", { class: "sub" }, `Крафт: ${k.skill}, рівень ${c.lv}`),
      h("div", { class: "btn-row" },
        h("button", { class: "btn", onclick: () => toggleCmp(c.t) }, CMP.includes(c.t) ? "− Прибрати з порівняння" : "+ До порівняння"),
        h("button", { class: "btn", onclick: () => { planAdd(c.t); renderCraft(); } }, "+ До плану фарму"),
        planEntry(c.t) ? h("a", { class: "small", onclick: () => go("#plan") }, `у плані ×${planEntry(c.t).n} →`) : null),
      statsBlock(c.t),
      sp ? h("div", { class: "sub" }, "Розбирається на: ", h("a", { onclick: () => go("#items/" + sp) }, item(sp).n)) : null,
      h("h4", {}, "Матеріали"),
      c.m.map(([id, n]) => [dropRow(id, null, { count: n }), sourcesBlock(id)]),
      c.m.some(([id]) => isSpirit(id)) ? h("div", { class: "note" }, NOTES.spirit) : null);
    renderChain(c.t);
  }

  /* ---------- Матеріали ---------- */
  // Таблиця як у класичних гайдах: бос × рівень, у клітинці — матеріали для крафту (соло й паті разом).
  const dropsAt = (b, t) => {
    const ids = [];
    for (const mid of [(b.party || [])[t], (b.solo || [])[t]]) if (mid !== null && mid !== undefined)
      for (const d of D.monsters[mid].d) if (d.craft && !isCommon(d.id) && !ids.includes(d.id)) ids.push(d.id);
    return ids;
  };
  const available = (b, t) => [(b.party || [])[t], (b.solo || [])[t]].some((x) => x !== null && x !== undefined);

  function renderItems() {
    const g = D.galleries[st.ig];
    galSeg($("#item-gal"), st.ig, (v) => { st.ig = +v; renderItems(); });
    const q = $("#item-q").value.trim().toLowerCase();
    const showCh = $("#item-ch").checked;
    $("#item-legend").hidden = !showCh;
    // ch — [{lbl, d}] шанси для соло / паті (d — запис дропу {p, c} або число c)
    const chip = (id, ch = []) => h("div", {
      class: "chip" + (st.item === id ? " on" : "") + (q ? (item(id).n.toLowerCase().includes(q) ? " hit" : " miss") : ""),
      title: item(id).n, onclick: () => go("#items/" + id),
    }, icon(id), h("div", { class: "chip-t" }, nameEl(id),
      showCh && ch.length ? h("div", { class: "chip-c" }, ch.map((x, i) => {
        const c = typeof x.d === "number" ? x.d : x.d.c;
        return [i ? " · " : "", h("span", { class: chCls(c), title: typeof x.d === "number" ? null : `у слоті ${fmt(x.d.p)}` }, fmt(c)),
          ch.length > 1 || x.lbl ? " " + x.lbl : ""];
      })) : null));
    const t = $("#item-table");
    put(t, h("tr", {}, h("th", {}, "Бос"), h("th", {}, "Режим"),
      g.tiers.map((x, i) => h("th", {}, code(g, i), h("div", { class: "arch" }, x)))));
    for (const b of g.bosses) add(t, h("tr", {},
      h("td", { class: "boss" }, h("button", { class: "boss-name", title: "Показати на мапі",
        onclick: () => go(`#map/${st.ig}/party/${g.tiers.findIndex((_, i) => (b.party || [])[i] != null)}/${b.key}`) }, b.name),
        b.nick ? h("div", { class: "small muted" }, `у народі «${b.nick}»`) : null,
        b.note ? h("div", { class: "small muted" }, b.note) : null),
      h("td", { class: "mode" }, b.solo ? "Соло / Паті" : "Паті", h("div", {}, b.solo ? "Середній / Високий" : "Високий")),
      g.tiers.map((_, i) => {
        if (!available(b, i)) return h("td", { class: "na" }, "Немає");
        const ids = dropsAt(b, i);
        const ms = [["соло", (b.solo || [])[i]], ["паті", (b.party || [])[i]]].filter(([, mid]) => mid !== null && mid !== undefined)
          .map(([lbl, mid]) => ({ lbl, m: D.monsters[mid] }));
        return h("td", {},
          showCh ? h("div", { class: "cyc", title: "цикли дропу × предметів у кожному" }, ms.map((x, k) => [k ? " · " : "", `${x.lbl} ${dropShort(x.m)}`])) : null,
          ids.length ? ids.map((id) => chip(id, ms.map((x) => ({ lbl: x.lbl, d: x.m.d.find((d) => d.id === id) })).filter((x) => x.d)))
            : h("span", { class: "muted" }, "лише загальні"));
      })));
    add(t, h("tr", { class: "mobs" }, h("td", { class: "boss" }, "Моби, скрині"), h("td", { class: "mode" }, "Соло / Паті"),
      g.tiers.map((_, i) => {
        const ids = [], by = { solo: {}, pm: {} };
        for (const m of ["solo", "pm"]) for (const [tid, c] of mobsOf(g, m)[i] || []) { by[m][tid] = c; if (!ids.includes(tid)) ids.push(tid); }
        return h("td", {}, ids.map((id) => chip(id, [["соло", by.solo[id]], ["паті", by.pm[id]]]
          .filter(([, c]) => c !== undefined).map(([lbl, d]) => ({ lbl, d })))));
      })));
    put($("#item-extra"), "Ще в рецептах: ", h("a", { onclick: () => go("#items/" + POLY) }, "Поліматеріал"),
      " (плавиться з т3-ресурсів) і «Духи зброї» (з розбору речей попереднього рівня).");

    const panel = $("#item-panel");
    const id = st.item;
    panel.classList.toggle("open", !!id);
    if (!id) { put(panel); return; }
    const uses = USES[id] || [];
    const s = SRC[id] || [];
    put(panel,
      h("button", { class: "close", title: "Закрити", onclick: () => go("#items") }, "×"),
      lastMap ? h("p", {}, h("a", { class: "backmap", onclick: () => { selObj = lastMap.sel; go(lastMap.hash); } }, "← Повернутись на мапу")) : null,
      h("div", { class: "title-row" }, icon(id, "big"), h("h3", {}, nameEl(id))),
      h("h4", {}, "Де взяти"),
      id === POLY ? h("p", {}, NOTES.poly)
        : isSpirit(id) ? [h("p", {}, NOTES.spirit), (D.spirit_from[id] || []).length
          ? h("p", {}, "Розбери: ", D.spirit_from[id].map((x, i) => [i ? ", " : "", craftLink(x)])) : null]
          : s.length ? s.map((x) => h("div", { class: "drop", onclick: () => go(srcHash(x)) },
            h("span", { class: "nm" }, srcLabel(x)), h("span", { class: chCls(x.c) }, fmt(x.c))))
            : mobSrc(id).length ? null : h("p", { class: "muted" }, "Невідомо."),
      mobSrc(id).length ? [h("h4", {}, "Падає зі звичайних мобів"), mobSrc(id).slice(0, 12).map((x) => h("div", { class: "drop",
        onclick: () => go(mapHash(x.g, x.mode, x.t)) }, h("span", { class: "nm" }, `${x.n} · ${code(D.galleries[x.g], x.t)} ${x.mode === "solo" ? "соло" : "паті"}`),
        h("span", { class: chCls(x.c) }, fmt(x.c))))] : null,
      h("h4", {}, `Потрібен у рецептах (${uses.length})`),
      uses.map((u) => {
        const c = D.crafts[u.ki].tabs[u.ti].cells[u.ci];
        return dropRow(c.t, null, { tag: `×${u.n}`, onclick: () => go(`#craft/${u.ki}/${u.ti}/${u.ci}`) });
      }));
  }
  $("#item-q").addEventListener("input", renderItems);
  // «Показувати шанси дропу» — за замовчуванням вимкнено; вибір пам'ятаємо в браузері
  try { $("#item-ch").checked = localStorage.getItem("xx.showChances") === "1"; } catch (e) { /* без сховища — просто вимкнено */ }
  $("#item-ch").addEventListener("change", () => {
    try { localStorage.setItem("xx.showChances", $("#item-ch").checked ? "1" : "0"); } catch (e) { /* ігноруємо */ }
    renderItems();
  });

  /* ---------- маршрути ---------- */
  let lastMap = null, prevHash = location.hash;
  /* ---------- План фарму ---------- */
  // Зберігається лише в цьому браузері (localStorage): речі, наявні матеріали, «куплю», дозволені режими й рівні.
  const PLAN_KEY = "xx-plan-v1";
  const PL = (() => {
    let p = null;
    try { p = JSON.parse(store(PLAN_KEY) || "null"); } catch (e) { p = null; }
    p = p && typeof p === "object" ? p : {};
    return { items: Array.isArray(p.items) ? p.items : [], have: p.have || {}, buy: p.buy || {},
      modes: { solo: true, pm: true, ph: true, ...(p.modes || {}) }, off: p.off || {} };
  })();
  const savePlan = () => store(PLAN_KEY, JSON.stringify(PL));
  const planEntry = (t) => PL.items.find((e) => e.t === t);
  function planAdd(t) {
    const e = planEntry(t);
    if (e) e.n++; else PL.items.push({ t, n: 1, stop: null });
    savePlan();
  }
  // ланцюжок речі (з обраними в «Повному ланцюжку» речами для розбору): [t, t-1, t-2 …] — річ і нижчі рівні
  function chainItems(t) {
    const out = [];
    for (let cur = t, d = 0; cur && d < 15; d++) {
      out.push(cur);
      const c = cellOf(cur);
      const sp = c && c.m.find(([id]) => isSpirit(id));
      if (!sp) break;
      const opts = (D.spirit_from[sp[0]] || []).filter((x) => cellOf(x));
      cur = opts.includes(chainPick[sp[0]]) ? chainPick[sp[0]] : opts[0];
    }
    return out;
  }
  // скільки чого треба: {id: к-сть}, крафтів, і «духи», яких немає з чого зробити
  function planNeeds() {
    const need = {}, loose = {}, forT = {};   // forT: матеріал → речі (з ланцюжка), у крафт яких він іде
    let crafts = 0;
    for (const e of PL.items) {
      const walk = (t, mult) => {
        const c = cellOf(t);
        if (!c) return;
        crafts += mult;
        for (const [id, n] of c.m) {
          if (!isSpirit(id)) {
            need[id] = (need[id] || 0) + n * mult;
            if (!(forT[id] = forT[id] || []).includes(t)) forT[id].push(t);   // саме та річ ланцюжка, у яку йде
            continue;
          }
          const opts = (D.spirit_from[id] || []).filter((x) => cellOf(x));
          const pick = opts.includes(chainPick[id]) ? chainPick[id] : opts[0];
          if (!pick) loose[id] = (loose[id] || 0) + n * mult;        // розбір речі не з цих котлів
          else if (pick !== e.stop) walk(pick, mult * n);             // річ попереднього рівня — теж крафтити
        }
      };
      walk(e.t, e.n);
    }
    return { need, loose, crafts, forT };
  }
  // заходи: галерея × режим × рівень; вихід — середня к-сть кожного матеріалу за захід (усі боси, що там є)
  const RUN_MODES = [["solo", "соло"], ["pm", "паті · середній"], ["ph", "паті · високий"]];
  function runOptions() {
    const out = [];
    D.galleries.forEach((g, gi) => g.tiers.forEach((_, t) => {
      for (const [mode] of RUN_MODES) {
        const bosses = [], y = {};
        for (const b of g.bosses) {
          const mid = (recs(b, mode) || [])[t];
          if (mid === null || mid === undefined) continue;
          bosses.push({ b, mid });
          for (const d of D.monsters[mid].d) y[d.id] = (y[d.id] || 0) + d.e;
        }
        if (bosses.length) out.push({ gi, g, t, mode, bosses, y, n: 0 });
      }
    }));
    return out;
  }
  function planRuns(rem0) {
    const opts = runOptions();
    const ids = Object.keys(rem0).map(Number);
    const key = (o) => `${o.gi}/${o.t}/${o.mode}`;
    // жадібно: щоразу захід, що закриває найбільшу частку нестачі; ban — заходи, яких не брати
    const greedy = (ban) => {
      const rem = { ...rem0 }, n = new Map();
      for (let step = 0; step < 5000; step++) {
        let best = null, bv = 0;
        for (const o of opts) {
          if (ban.has(key(o))) continue;
          let v = 0;
          for (const id of ids) if (rem[id] > 1e-9 && o.y[id]) v += Math.min(rem[id], o.y[id]) / rem0[id];
          // високий режим коштує поліматеріал — за рівного виходу беремо безкоштовний
          if (o.mode === "ph") v *= 0.999;
          if (v > bv) { bv = v; best = o; }
        }
        if (!best) break;
        n.set(best, (n.get(best) || 0) + 1);
        for (const id of ids) if (best.y[id]) rem[id] -= best.y[id];
      }
      const left = ids.filter((id) => rem[id] > 1e-9).length;
      let total = 0, poly = 0;
      for (const [o, k] of n) { total += k; if (o.mode === "ph") poly += k * (o.gi + 1); }
      return { n, rem, left, total, poly };
    };
    // доливки: жадібний під кінець добирає залишки будь-яким заходом (напр. один захід соло, хоча той самий бос є
    // в паті, куди й так ходимо). Пробуємо прибрати кожен обраний захід: якщо заходів і поліматеріалу не більше — геть
    const ban = new Set();
    let cur = greedy(ban);
    for (let changed = true; changed;) {
      changed = false;
      const used = [...cur.n.entries()].sort((a, b) => a[1] - b[1]).map(([o]) => o);
      for (const o of used) {
        ban.add(key(o));
        const t = greedy(ban);
        if (t.left <= cur.left && t.total <= cur.total && t.poly <= cur.poly) { cur = t; changed = true; break; }
        ban.delete(key(o));
      }
    }
    for (const o of opts) o.n = cur.n.get(o) || 0;
    const missing = ids.filter((id) => cur.rem[id] > 1e-9 && !opts.some((o) => o.y[id]));
    return { runs: opts.filter((o) => o.n).sort((a, b) => a.gi - b.gi || a.t - b.t || b.n - a.n), missing };
  }

  const numIn = (val, onSet, attrs = {}) => {
    const el = h("input", { type: "number", min: "0", step: "1", value: String(val), class: "numin", ...attrs });
    el.addEventListener("change", () => onSet(Math.max(0, Math.floor(+el.value || 0))));
    return el;
  };
  const r1 = (x) => String(+x.toFixed(1)).replace(".", ",");

  function renderPlan() {
    const box = $("#plan-main");
    if (!PL.items.length) {
      put(box, h("h3", {}, "План порожній"),
        h("p", {}, "Відкрий ", h("a", { onclick: () => go("#craft") }, "Крафт"), ", обери річ і натисни «+ До плану». " +
          "Тут з'явиться, скільки яких матеріалів треба, з яких босів і скільки заходів знадобиться."));
      return;
    }
    const { need, loose, crafts, forT } = planNeeds();
    const lvTxt = (t) => (D.stats[t]?.req?.level ? ` (${D.stats[t].req.level} рів.)` : "");
    const forEl = (ts) => ts.map((t, k) => [k ? ", " : "", nameEl(t), h("span", { class: "muted" }, lvTxt(t))]);
    const ids = Object.keys(need).map(Number);
    const bossSrc = (id) => (SRC[id] || []).some((s) => !s.mob);
    const rem = {}, buy = [], other = [];
    for (const id of ids) {
      const r = Math.max(0, need[id] - (PL.have[id] || 0));
      if (!r) continue;
      if (PL.buy[id]) buy.push(id);
      else if (!bossSrc(id)) other.push(id);
      else rem[id] = r;
    }
    const { runs, missing } = planRuns(rem);
    const total = runs.reduce((s, o) => s + o.n, 0);
    const poly = runs.reduce((s, o) => s + (o.mode === "ph" ? o.n * (o.gi + 1) : 0), 0);

    // речі в плані
    const itemsEl = PL.items.map((e, i) => {
      const ch = chainItems(e.t);
      const sel = h("select", { title: "З чого починати: якщо річ нижчого рівня вже є, її ланцюжок не рахується" },
        h("option", { value: "" }, "з нуля (весь ланцюжок)"),
        ch.slice(1).map((x) => h("option", { value: x, selected: x === e.stop ? "selected" : null }, "вже маю: " + item(x).n +
          (D.stats[x]?.req?.level ? ` (${D.stats[x].req.level} рів.)` : ""))));
      sel.addEventListener("change", () => { e.stop = sel.value ? +sel.value : null; savePlan(); renderPlan(); });
      return h("div", { class: "plan-it" },
        h("span", { class: "chain-it", onclick: () => { const at = CELL[e.t]; go(`#craft/${at.ki}/${at.ti}/${at.ci}`); } }, icon(e.t), nameEl(e.t)),
        h("span", { class: "plan-n" }, "×", numIn(e.n, (v) => { if (v) e.n = v; else PL.items.splice(i, 1); savePlan(); renderPlan(); })),
        ch.length > 1 ? sel : null,
        h("button", { class: "linkbtn", onclick: () => { PL.items.splice(i, 1); savePlan(); renderPlan(); } }, "прибрати"));
    });

    // одна таблиця: захід → матеріали, які з нього беремо. Середній і високий того самого рівня паті — одна група
    // (на високому ті самі боси плюс «лише високі»); кожен матеріал — під групою, що дає його найбільше
    const groups = [];
    for (const o of runs) {
      const k = `${o.gi}/${o.t}/${o.mode === "solo" ? "s" : "p"}`;
      let gr = groups.find((x) => x.k === k);
      if (!gr) groups.push(gr = { k, gi: o.gi, g: o.g, t: o.t, solo: o.mode === "solo", runs: [], n: 0, nh: 0, y: {} });
      gr.runs.push(o); gr.n += o.n; if (o.mode === "ph") gr.nh += o.n;
      for (const id in o.y) gr.y[id] = (gr.y[id] || 0) + o.y[id] * o.n;
    }
    const main = new Map(groups.map((gr) => [gr, []]));
    const home = {};
    for (const id of Object.keys(rem).map(Number)) {
      let best = null, bv = 0;
      for (const gr of groups) { const v = gr.y[id] || 0; if (v > bv) { bv = v; best = gr; } }
      if (best) { main.get(best).push(id); home[id] = best; }
    }
    const byNeed = (a, b) => isCommon(a) - isCommon(b) || need[b] - need[a];
    const setHave = (id) => numIn(PL.have[id] || 0, (v) => { if (v) PL.have[id] = v; else delete PL.have[id]; savePlan(); renderPlan(); });
    const buyBox = (id) => h("input", { type: "checkbox", title: "Куплю, маю де взяти чи не піду туди — не рахувати в заходи",
      checked: PL.buy[id] ? "checked" : null, onchange: (ev) => { if (ev.target.checked) PL.buy[id] = 1; else delete PL.buy[id]; savePlan(); renderPlan(); } });
    const matRow = (id, whereEl) => {
      const r = Math.max(0, need[id] - (PL.have[id] || 0));
      return h("tr", { class: r ? "" : "done" },
        h("td", {}, h("div", { class: "tn", onclick: () => go("#items/" + id) }, icon(id), nameEl(id))),
        h("td", { class: "small" }, whereEl),
        h("td", { class: "num" }, need[id]),
        h("td", { class: "num" }, setHave(id)),
        h("td", { class: "num" + (r ? " lack" : "") }, r || "✓"),
        h("td", { class: "c" }, buyBox(id)),
        h("td", { class: "small for" }, forEl(forT[id] || [])));
    };
    // боси групи, з яких падає матеріал: «Цинь Тянь ≈2,1» (середня к-сть за вбивство); «лише високий» — позначка
    const bossesEl = (gr, id) => {
      const seen = new Map();
      for (const o of gr.runs) for (const { b, mid } of o.bosses) {
        const d = D.monsters[mid].d.find((x) => x.id === id);
        if (d && !seen.has(b.key)) seen.set(b.key, { b, d, mid });
      }
      return [...seen.values()].sort((a, b) => b.d.e - a.d.e).map((x, k) => [k ? ", " : "",
        h("a", { onclick: () => go(mapHash(gr.gi, gr.solo ? "solo" : "party", gr.t, x.b.key)) }, bName(x.b, x.mid)),
        h("span", { class: "muted", title: "у середньому за вбивство" }, ` ≈${r1(x.d.e)}`),
        x.b.high_only ? h("span", { class: "tag" }, "високий") : null]);
    };
    const nWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? "захід" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "заходи" : "заходів");
    const head = (cls, ...k) => h("tr", { class: "run-row " + cls }, h("td", { colspan: "7" }, h("div", { class: "run-h" }, ...k)));
    const rows = [];
    for (const gr of groups) {
      const ids_ = main.get(gr).sort(byNeed);
      const extra = Object.keys(rem).map(Number).filter((id) => gr.y[id] && home[id] !== gr);
      const hi = gr.nh ? (gr.nh === gr.n ? ` · високий, вхід: поліматеріал ×${gr.gi + 1}` : ` · з них ${gr.nh} на високому (вхід: поліматеріал ×${gr.gi + 1})`) : gr.solo ? "" : " · середній";
      rows.push(head("",
        h("span", {}, h("a", { onclick: () => go(mapHash(gr.gi, gr.solo ? "solo" : "party", gr.t)) }, h("b", {}, code(gr.g, gr.t)), gr.solo ? " соло" : " паті"),
          h("span", { class: "muted small" }, hi),
          extra.length ? h("span", { class: "muted small" }, " · попутно: ", extra.map((id, k) => [k ? ", " : "", item(id).n])) : null),
        h("span", { class: "run-n" }, `≈ ${gr.n} ${nWord(gr.n)}`)));
      for (const id of ids_) rows.push(matRow(id, bossesEl(gr, id)));
    }
    if (missing.length) {
      rows.push(head("", h("span", {}, h("b", {}, "Не падає з босів"))));
      for (const id of missing) rows.push(matRow(id, "—"));
    }
    const off = [...other, ...buy].sort(byNeed);
    if (off.length) {
      rows.push(head("muted-row", h("span", {}, h("b", {}, "Не фармлю / не з босів")), h("span", { class: "muted small" }, "у заходи не рахуються")));
      for (const id of off) rows.push(matRow(id, h("span", { class: "muted" }, id === POLY ? "плавиться з т3-ресурсів" : PL.buy[id] ? "не фармлю" : isCommon(id) ? "звичайні моби" : "—")));
    }
    const done = ids.filter((id) => need[id] - (PL.have[id] || 0) <= 0).sort(byNeed);
    if (done.length) {
      rows.push(head("muted-row", h("span", {}, h("b", {}, "Вже є"))));
      for (const id of done) rows.push(matRow(id, ""));
    }
    const commons = ids.filter((id) => isCommon(id) && !PL.buy[id] && need[id] > (PL.have[id] || 0));

    put(box,
      h("div", { class: "cmp-h" }, h("h3", {}, "Речі в плані"),
        h("button", { class: "linkbtn", onclick: () => { if (confirm("Очистити весь план (речі й наявні матеріали)?")) { PL.items = []; PL.have = {}; savePlan(); renderPlan(); } } }, "очистити план")),
      itemsEl,
      h("p", { class: "muted small" }, `Разом крафтів: ${crafts}. Ланцюжок для розбору береться той, що обрано в «Повному ланцюжку» речі.`),
      Object.keys(loose).length ? h("div", { class: "note" }, "Ще треба розібрати речі не з цих котлів: ",
        Object.entries(loose).map(([id, n], k) => [k ? ", " : "", nameEl(+id, ` ×${n}`)])) : null,

      h("div", { class: "cmp-h" }, h("h3", {}, "Заходи й матеріали"),
        commons.length ? h("button", { class: "linkbtn", title: "Матеріали, що падають і зі звичайних мобів, зазвичай простіше купити",
          onclick: () => { commons.forEach((id) => { PL.buy[id] = 1; }); savePlan(); renderPlan(); } }, "звичайні (з мобів) — не фармлю") : null),
      runs.length ? h("p", {}, h("b", {}, `Разом ≈ ${total}`), ` ${nWord(total)}` + (poly ? `, поліматеріалу на вхід — ${poly}` : "") + ".")
        : h("p", { class: "muted" }, Object.keys(rem).length ? "Потрібне з босів не падає." : "З босів більше нічого не треба."),
      h("div", { class: "table-wrap" }, h("table", { class: "dtab plan-mats" },
        h("tr", {}, h("th", {}, "Матеріал"), h("th", {}, "з кого"), h("th", {}, "треба"), h("th", {}, "є"), h("th", {}, "бракує"),
          h("th", { title: "Куплю, маю де взяти чи не піду туди — не рахувати в заходи" }, "не фармлю"), h("th", {}, "для")),
        rows)),
      runs.length ? h("p", { class: "muted small" }, "Кількість заходів — середнє за шансами дропу: на практиці може знадобитися і менше, і помітно більше, " +
        "особливо для рідкісних матеріалів. Біля боса — скільки в середньому падає за вбивство; «високий» — бос є лише на високому режимі. " +
        "«Попутно» — що ще падає тут, хоча основне джерело цього матеріалу — інший рівень.") : null,
      h("p", { class: "muted small" }, "План зберігається лише в цьому браузері."));
  }

  function route() {
    // пішли з мапи на іншу вкладку — запам'ятати, куди повертатись (адреса й вибране в панелі)
    if (prevHash.startsWith("#map") && !location.hash.startsWith("#map")) lastMap = { hash: prevHash, sel: selObj && { ...selObj, hash: prevHash } };
    prevHash = location.hash;
    const [page, ...a] = (location.hash.slice(1) || "start").split("/");
    const n = (v, d) => (v === undefined || v === "" || isNaN(+v) ? d : +v);
    let name = ["start", "map", "craft", "items", "plan"].includes(page) ? page : page === "bosses" ? "items" : "start";
    if (page === "bosses") { st.ig = +a[0] || 0; a.length = 0; }  // стара вкладка «Боси й дроп» → таблиця матеріалів
    document.querySelectorAll(".page").forEach((p) => p.classList.toggle("on", p.id === "page-" + name));
    document.querySelectorAll("#tabs a").forEach((t) => t.classList.toggle("on", t.getAttribute("href").split("/")[0] === "#" + name));
    const mapTab = document.querySelector('#tabs a[href^="#map"]');
    if (name === "map") mapTab.setAttribute("href", location.hash.split("/").slice(0, 4).join("/") || "#map");
    if (name === "map") {
      st.mg = n(a[0], null);
      st.mm = a[1] === "solo" || a[1] === "party" ? a[1] : st.mm === "solo" ? "solo" : "party";
      st.mt = st.mg === null ? null : n(a[2], null); st.sel = a[3] || null; renderMap();
    } else if (name === "craft") {
      st.ck = n(a[0], st.ck); st.ct = n(a[1], 0); st.cs = a[2] === undefined ? null : +a[2]; renderCraft();
    } else if (name === "plan") {
      renderPlan();
    } else if (name === "items") {
      if (a[0] && a[0][0] === "g") { st.ig = +a[0].slice(1) || 0; a[0] = null; }
      st.item = a[0] ? +a[0] : null;
      if (st.item && SRC[st.item] && SRC[st.item].length && !SRC[st.item].some((x) => x.gi === st.ig)) st.ig = SRC[st.item][0].gi;
      renderItems();
    }
    if (name === "start") renderStartExt();
    if (a.length === 0 || name === "start") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  route();
})();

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
      else if (k === "onclick") el.addEventListener("click", v);
      else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v);
    }
    for (const kid of kids(ch)) el.append(kid instanceof Node ? kid : document.createTextNode(kid));
    return el;
  };
  const put = (el, ...k) => el.replaceChildren(...kids(k));
  const add = (el, ...k) => el.append(...kids(k));
  const item = (id) => D.items[id] || { n: "#" + id, i: 0 };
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
  const isCommon = (id) => (SRC[id] || []).some((x) => x.mob);

  const srcLabel = (s) => `${s.mob ? "Звичайні моби" : s.b.name} · ${code(D.galleries[s.gi], s.tier)} ${SRC_MODE[s.mode]}`;
  const srcHash = (s) => (s.mob ? `#bosses/${s.gi}/${s.mode}` : `#map/${s.gi}/${s.mode}/${s.tier}/${s.b.key}`);

  const dropRow = (tid, c, opts = {}) => h("div", {
    class: "drop" + (opts.dim ? " dim" : "") + (opts.on ? " on" : ""),
    onclick: opts.onclick || (() => go("#items/" + tid)),
  }, icon(tid), h("span", { class: "nm" }, item(tid).n + (opts.count ? " ×" + opts.count : ""),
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

  const st = { bg: 0, bm: "solo", mg: 0, mm: "solo", mt: 0, sel: null, ck: 0, ct: 0, cs: null, item: null };

  /* ---------- Боси й дроп ---------- */
  function renderBosses() {
    const g = D.galleries[st.bg];
    galSeg($("#boss-gal"), st.bg, (v) => go(`#bosses/${v}/${st.bm}`));
    modeSegs($("#boss-mode"), $("#boss-diff"), g, st.bm, (v) => go(`#bosses/${st.bg}/${v}`));
    put($("#boss-head"), h("b", {}, `${g.name} «${g.title}»`), ` · ${g.area}`);
    const t = $("#boss-table");
    put(t, h("tr", {}, h("th", {}, "Бос"), g.tiers.map((x, i) => h("th", {}, code(g, i), h("div", { class: "arch" }, x)))));
    for (const b of g.bosses) {
      const rl = recs(b, st.bm);
      if (!rl) continue;
      add(t, h("tr", {}, h("td", { class: "boss" }, h("button", { class: "boss-name",
        onclick: () => { const ti = rl.findIndex((x) => x !== null); go(`#map/${st.bg}/${st.bm}/${ti}/${b.key}`); } }, b.name),
        b.note ? h("div", { class: "small muted" }, b.note) : null),
      rl.map((mid) => {
        if (mid === null) return h("td", { class: "na" }, "Немає");
        const drops = D.monsters[mid].d.filter((d) => d.craft);
        return h("td", {}, drops.length ? drops.map((d) => dropRow(d.id, d.c)) : h("span", { class: "muted" }, "—"));
      })));
    }
    add(t, h("tr", { class: "mobs" }, h("td", { class: "boss" }, "Звичайні моби", h("div", { class: "small muted" }, "найкращий шанс серед мобів")),
      mobsOf(g, st.bm).map((list) => h("td", {}, list.map(([tid, c]) => dropRow(tid, c))))));
  }

  /* ---------- Мапа ---------- */
  function renderMap() {
    const g = D.galleries[st.mg];
    galSeg($("#map-gal"), st.mg, (v) => go(`#map/${v}/${st.mm}/${st.mt}`));
    modeSegs($("#map-mode"), $("#map-diff"), g, st.mm, (v) => go(`#map/${st.mg}/${v}/${st.mt}`));
    tierSeg($("#map-tier"), g, st.mt, (v) => go(`#map/${st.mg}/${st.mm}/${v}`));
    const pins = $("#map-pins");
    put(pins);
    // наближення до області галереї: межі всіх точок її босів + поле
    const all = g.bosses.flatMap((b) => [...(b.solo || []), ...(b.party || [])]).filter((x) => x !== null)
      .flatMap((mid) => D.monsters[mid].pos);
    const PAD = 70;
    const x0 = Math.max(0, Math.min(...all.map((p) => p[0])) - PAD), x1 = Math.min(1024, Math.max(...all.map((p) => p[0])) + PAD);
    const y0 = Math.max(0, Math.min(...all.map((p) => p[1])) - PAD), y1 = Math.min(1024, Math.max(...all.map((p) => p[1])) + PAD);
    const bw = x1 - x0, bh = y1 - y0;
    $("#map-box").style.aspectRatio = `${bw} / ${bh}`;
    Object.assign($("#map-img").style, { position: "absolute", width: `${102400 / bw}%`, maxWidth: "none",
      left: `${-x0 / bw * 100}%`, top: `${-y0 / bh * 100}%` });
    const shown = [];
    for (const b of g.bosses) {
      const mid = (recs(b, st.mm) || [])[st.mt];
      if (mid === null || mid === undefined) continue;
      const pts = [];
      for (const p of D.monsters[mid].pos) if (!pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 8)) pts.push(p);
      shown.push(b);
      pts.forEach((p, i) => {
        const style = `left:${(p[0] - x0) / bw * 100}%;top:${(p[1] - y0) / bh * 100}%`;
        add(pins, h("div", { class: "pin" + (st.sel === b.key ? " sel" : ""), style, title: b.name,
          onclick: () => go(`#map/${st.mg}/${st.mm}/${st.mt}/${b.key}`) }));
        if (i === 0) add(pins, h("div", { class: "pin-label", style }, b.name));
      });
    }
    const panel = $("#map-panel");
    const head = `${code(g, st.mt)} · ${MODES[st.mm]}`;
    const b = shown.find((x) => x.key === st.sel);
    if (!b) {
      put(panel, h("h3", {}, head), h("div", { class: "sub" }, `${g.name} «${g.title}» · ${g.tiers[st.mt]}`),
        shown.length ? h("p", { class: "muted" }, "Натисни на точку боса, щоб побачити дроп.")
          : h("p", { class: "muted" }, "Тут босів немає."),
        shown.map((x) => h("div", {}, h("button", { class: "boss-name", onclick: () => go(`#map/${st.mg}/${st.mm}/${st.mt}/${x.key}`) }, x.name))));
      return;
    }
    const m = D.monsters[recs(b, st.mm)[st.mt]];
    const craft = m.d.filter((d) => d.craft), other = m.d.filter((d) => !d.craft);
    put(panel, h("h3", {}, b.name), h("div", { class: "sub" }, head, h("span", { class: "arch" }, ` · у грі «${m.n}»`)),
      b.note ? h("div", { class: "note" }, b.note) : null,
      h("h4", {}, "Матеріали для крафту"), craft.length ? craft.map((d) => dropRow(d.id, d.c)) : h("p", { class: "muted" }, "Немає."),
      other.length ? [h("h4", {}, "Інший дроп"), other.map((d) => dropRow(d.id, d.c, { dim: true, onclick: () => {} }))] : null);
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
  function statsBlock(tid) {
    const s = D.stats[tid];
    if (!s) return null;
    const req = Object.entries(s.req || {}).map(([k, v]) => `${REQ[k] || k} ${v}`).join(" · ");
    const pool = s.pool && s.pool.items.length ? s.pool : null;
    return h("div", { class: "stats" },
      s.subtype ? h("div", { class: "sub" }, s.subtype) : null,
      (s.stats || []).map((x) => h("div", {}, `${x.name}: ${x.plus ? "+" : ""}${num(x.value)}${x.max !== undefined ? "-" + num(x.max) : ""}`)),
      req ? h("div", { class: "req" }, "Вимоги: " + req) : null,
      s.classes && s.classes.length < 10 ? h("div", { class: "req" }, "Класи: " + s.classes.join(", ")) : null,
      pool ? [h("div", { class: "pool-h" }, pool.count ? `Додаткові властивості (${pool.count} з):` : "Додаткові властивості:"),
        pool.items.map((p) => h("div", { class: "pool" }, propText(p)))] : null,
      (s.desc || []).filter((l) => !/^Розкладається/.test(l)).map((l) => h("div", { class: "desc" }, l)));
  }

  function renderCraft() {
    const k = D.crafts[st.ck];
    if (st.ct >= k.tabs.length) st.ct = 0;
    seg($("#craft-kind"), D.crafts.map((x, i) => [i, x.title]), st.ck, (v) => go(`#craft/${v}/0`));
    seg($("#craft-tab"), k.tabs.map((x, i) => [i, x.title || i + 1]), st.ct, (v) => go(`#craft/${st.ck}/${v}`));
    const tab = k.tabs[st.ct];
    put($("#craft-grid"), tab.cells.map((c, i) => c
      ? h("div", { class: "cell" + (st.cs === i ? " on" : ""), title: item(c.t).n, onclick: () => go(`#craft/${st.ck}/${st.ct}/${i}`) },
        icon(c.t), h("span", { class: "lv" }, c.lv))
      : h("div", { class: "cell empty" })));
    const panel = $("#craft-panel");
    const c = st.cs !== null ? tab.cells[st.cs] : null;
    if (!c) {
      put(panel, h("h3", {}, `Котел: ${k.title}`), h("p", {}, k.npc ? `У грі: «${k.npc}». ` : "", `Котли стоять у: ${CITY}.`),
        h("p", { class: "muted" }, "Обери річ у котлі. Цифра в кутку — потрібний рівень навички."));
      return;
    }
    const sp = SPIRIT_OF[c.t];
    put(panel,
      h("div", { class: "title-row" }, icon(c.t, "big"), h("h3", {}, item(c.t).n)),
      h("div", { class: "sub" }, `Крафт: ${k.skill}, рівень ${c.lv}`),
      statsBlock(c.t),
      sp ? h("div", { class: "sub" }, "Розбирається на: ", h("a", { onclick: () => go("#items/" + sp) }, item(sp).n)) : null,
      h("h4", {}, "Матеріали"),
      c.m.map(([id, n]) => [dropRow(id, null, { count: n }), sourcesBlock(id)]),
      c.m.some(([id]) => isSpirit(id)) ? h("div", { class: "note" }, NOTES.spirit) : null);
  }

  /* ---------- Матеріали ---------- */
  function renderItems() {
    const q = $("#item-q").value.trim().toLowerCase();
    const match = (id) => !q || item(id).n.toLowerCase().includes(q);
    const all = Object.keys(USES).map(Number).filter(match);
    const byName = (a, b) => item(a).n.localeCompare(item(b).n, "uk");
    const list = $("#item-list");
    put(list);
    const section = (title, sub) => add(list, h("div", { class: "list-head" }, title, sub ? h("span", { class: "arch" }, " " + sub) : null));
    const rows = (ids, tagOf) => add(list, ids.sort(byName).map((id) => dropRow(id, null, { on: st.item === id, tag: tagOf ? tagOf(id) : null })));

    const common = all.filter(isCommon);
    if (common.length) { section("Загальні", "— зі звичайних мобів, у всіх галереях"); rows(common); }
    D.galleries.forEach((g, gi) => {
      const parts = ["solo", "pm", "ph"].map((mode) => {
        const ids = all.filter((id) => !isCommon(id) && (SRC[id] || []).some((x) => x.gi === gi && x.mode === mode));
        return [mode, ids];
      }).filter(([, ids]) => ids.length);
      if (!parts.length) return;
      section(`${g.name} «${g.title}»`, `— ${g.area}`);
      for (const [mode, ids] of parts) {
        add(list, h("div", { class: "list-sub" }, mode === "solo" ? "Соло" : mode === "pm" ? "Паті" : "Паті · лише високий"));
        rows(ids, (id) => [...new Set(SRC[id].filter((x) => x.gi === gi && x.mode === mode).map((x) => code(g, x.tier)))].sort().join(", "));
      }
    });
    const other = all.filter((id) => isSpirit(id) || id === POLY);
    if (other.length) { section("Інше", "— поліматеріал і духи зброї"); rows(other); }

    const panel = $("#item-panel");
    const id = st.item;
    if (!id) { put(panel, h("p", { class: "muted" }, "Обери матеріал зі списку. Біля назви — у яких рівнях він падає (1-1 = галерея 1, перший рівень).")); return; }
    const uses = USES[id] || [];
    const s = SRC[id] || [];
    put(panel,
      h("div", { class: "title-row" }, icon(id, "big"), h("h3", {}, item(id).n)),
      h("h4", {}, "Де взяти"),
      id === POLY ? h("p", {}, NOTES.poly)
        : isSpirit(id) ? [h("p", {}, NOTES.spirit), (D.spirit_from[id] || []).length
          ? h("p", {}, "Розбери: ", D.spirit_from[id].map((x, i) => [i ? ", " : "", craftLink(x)])) : null]
          : s.length ? s.map((x) => h("div", { class: "drop", onclick: () => go(srcHash(x)) },
            h("span", { class: "nm" }, srcLabel(x)), h("span", { class: chCls(x.c) }, fmt(x.c))))
            : h("p", { class: "muted" }, "Невідомо."),
      h("h4", {}, `Потрібен у рецептах (${uses.length})`),
      uses.map((u) => {
        const c = D.crafts[u.ki].tabs[u.ti].cells[u.ci];
        return dropRow(c.t, null, { tag: `×${u.n}`, onclick: () => go(`#craft/${u.ki}/${u.ti}/${u.ci}`) });
      }));
  }
  $("#item-q").addEventListener("input", renderItems);

  /* ---------- маршрути ---------- */
  function route() {
    const [page, ...a] = (location.hash.slice(1) || "start").split("/");
    const n = (v, d) => (v === undefined || v === "" || isNaN(+v) ? d : +v);
    const name = ["start", "bosses", "map", "craft", "items"].includes(page) ? page : "start";
    document.querySelectorAll(".page").forEach((p) => p.classList.toggle("on", p.id === "page-" + name));
    document.querySelectorAll("#tabs a").forEach((t) => t.classList.toggle("on", t.getAttribute("href") === "#" + name));
    if (name === "bosses") {
      st.bg = n(a[0], st.bg); st.bm = MODES[a[1]] ? a[1] : st.bm; renderBosses();
    } else if (name === "map") {
      st.mg = n(a[0], st.mg); st.mm = MODES[a[1]] ? a[1] : st.mm; st.mt = n(a[2], st.mt); st.sel = a[3] || null; renderMap();
    } else if (name === "craft") {
      st.ck = n(a[0], st.ck); st.ct = n(a[1], 0); st.cs = a[2] === undefined ? null : +a[2]; renderCraft();
    } else if (name === "items") {
      st.item = a[0] ? +a[0] : null; renderItems();
    }
    if (a.length === 0 || name === "start") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  route();
})();

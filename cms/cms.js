// Panel strony: trzy zakładki.
//  • Statystyki — wykres odwiedzin z /cms/api/stats (licznik: /api/visit w js/content.js).
//  • Treść stron — napisy [data-nk-slot] i obrazki [data-nk-media] z każdej podstrony,
//    pogrupowane wg sekcji, z podglądem na żywo; zapis POST /cms/save (content.json).
//  • Blog — lista wpisów i prosty edytor; zapis POST /cms/api/blog/save.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k) => k !== null && k !== undefined));
  return e;
};

const PAGE_GROUPS = [
  ["Najważniejsze", [
    ["Strona główna", "/"], ["Cennik", "/cennik/"], ["Kontakt", "/kontakt/"], ["O nas", "/o-nas/"],
    ["Jak uczymy", "/jak-uczymy/"], ["Zajęcia", "/zajecia/"], ["Zacznij naukę (start)", "/start/"], ["Blog — nagłówek listy", "/blog/"],
  ]],
  ["Przedmioty", [
    ["Matematyka", "/matematyka/"], ["Matematyka — studia", "/matematyka-studia/"], ["Język angielski", "/angielski/"],
    ["Język polski", "/polski/"], ["Język niemiecki", "/niemiecki/"], ["Język francuski", "/francuski/"],
    ["Biologia", "/biologia/"], ["Chemia", "/chemia/"], ["Fizyka", "/fizyka/"], ["Geografia", "/geografia/"],
    ["Historia", "/historia/"], ["WOS", "/wos/"], ["Przyroda", "/przyroda/"], ["Informatyka", "/informatyka/"],
    ["Programowanie", "/programowanie/"], ["Filozofia", "/filozofia/"],
  ]],
  ["Dokumenty i inne", [
    ["Polityka prywatności", "/polityka-prywatnosci/"], ["Polityka cookies", "/polityka-cookies/"],
    ["Regulamin", "/regulamin/"], ["Dziękujemy (po formularzu)", "/dziekujemy/"], ["Strona błędu 404", "/404.html"],
  ]],
  ["Ustawienia ogólne", [["Liczby i opinie", "#general"]]],
];
const PAGES = PAGE_GROUPS.flatMap(([, list]) => list);
const PAGE_NAME = Object.fromEntries(PAGES.map(([l, u]) => [u, l]));
const GENERAL = "#general";

// Nie liczymy wizyt osoby, która zarządza stroną (ta sama przeglądarka).
try { if (localStorage.getItem("nk-no-stats") !== "0") localStorage.setItem("nk-no-stats", "1"); } catch (_) {}

/* =====================================================================
   Zakładki
   ===================================================================== */
const TABS = { stats: "statystyki", content: "tresc", blog: "blog" };
function showTab(name) {
  for (const t of Object.keys(TABS)) $(`#tab-${t}`).hidden = t !== name;
  $$(".cms-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  history.replaceState(null, "", `#${TABS[name]}`);
  if (name === "stats") loadStats();
  if (name === "content") initContent();
  if (name === "blog") loadPosts();
}
$$(".cms-tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

/* =====================================================================
   STATYSTYKI
   ===================================================================== */
let statsDays = 30;
const DAY_NAMES = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
const fmtDate = (iso, long) => {
  const d = new Date(iso + "T12:00:00");
  return long
    ? d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" })
    : `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const num = (n) => n.toLocaleString("pl-PL");

$$(".cms-range button").forEach((b) => b.addEventListener("click", () => {
  statsDays = Number(b.dataset.days);
  $$(".cms-range button").forEach((x) => x.classList.toggle("active", x === b));
  loadStats();
}));
$("#no-stats").checked = (() => { try { return localStorage.getItem("nk-no-stats") !== "0"; } catch (_) { return true; } })();
$("#no-stats").addEventListener("change", (e) => {
  try { localStorage.setItem("nk-no-stats", e.target.checked ? "1" : "0"); } catch (_) {}
});

let statsData = null;
async function loadStats() {
  try {
    const r = await fetch(`/cms/api/stats?days=${statsDays}`, { cache: "no-store" });
    if (!r.ok) throw new Error();
    statsData = await r.json();
  } catch (_) {
    statsData = null;
  }
  renderStats();
}

function renderStats() {
  const kpis = $("#kpis");
  kpis.replaceChildren();
  if (!statsData) {
    kpis.append(el("div", { className: "cms-empty", style: "grid-column:1/-1", textContent: "Nie udało się pobrać statystyk z serwera." }));
    $("#chart").replaceChildren();
    return;
  }
  const s = statsData.series;
  const visitors = s.reduce((a, d) => a + d.visitors, 0);
  const views = s.reduce((a, d) => a + d.views, 0);
  const today = s[s.length - 1] || { visitors: 0, views: 0 };
  const half = Math.floor(s.length / 2);
  const tile = (label, value, note) => el("div", { className: "cms-kpi" },
    el("span", { textContent: label }), el("strong", { textContent: value }), note ? el("small", { textContent: note }) : null);
  kpis.append(
    tile("Dziś", num(today.visitors), `${num(today.views)} wyświetleń podstron`),
    tile(`Odwiedzający — ${statsDays} dni`, num(visitors), "suma osób z każdego dnia"),
    tile("Średnio dziennie", num(Math.round(visitors / Math.max(1, s.length))), "osób na dzień"),
    tile(`Wyświetlenia — ${statsDays} dni`, num(views), visitors ? `${(views / visitors).toFixed(1).replace(".", ",")} podstrony na osobę` : ""),
  );
  drawChart(s);
  const table = el("table", {}, el("tr", {}, el("th", { textContent: "Dzień" }), el("th", { textContent: "Osoby" }), el("th", { textContent: "Wyświetlenia" })));
  for (const d of [...s].reverse()) table.append(el("tr", {}, el("td", { textContent: fmtDate(d.date, true) }), el("td", { textContent: num(d.visitors) }), el("td", { textContent: num(d.views) })));
  $("#chart-table").replaceChildren(table);
  bars($("#top-pages"), statsData.pages.map((p) => ({ name: PAGE_NAME[p.name] || blogName(p.name) || p.name, count: p.count })), "Brak danych — liczymy od momentu wdrożenia licznika.");
  bars($("#top-sources"), statsData.sources, "Brak danych.");
  void half;
}
const blogName = (path) => (path.startsWith("/blog/") && path.length > 6 ? `Blog: ${path.slice(6, -1).replace(/-/g, " ")}` : "");

function bars(box, list, emptyText) {
  box.replaceChildren();
  if (!list.length) { box.append(el("p", { className: "muted", textContent: emptyText })); return; }
  const max = Math.max(...list.map((x) => x.count));
  for (const item of list) {
    const fill = el("div", { className: "fill" });
    fill.style.width = `${(item.count / max) * 100}%`;
    box.append(el("div", { className: "row" },
      el("div", {}, el("div", { className: "label", textContent: item.name, title: item.name }), el("div", { className: "track" }, fill)),
      el("div", { className: "num", textContent: num(item.count) })));
  }
}

function niceMax(v) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function drawChart(series) {
  const box = $("#chart");
  box.replaceChildren();
  const W = box.clientWidth || 900;
  const H = box.clientHeight || 280;
  const pad = { l: 36, r: 8, t: 10, b: 26 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = niceMax(Math.max(0, ...series.map((d) => d.visitors)));
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Wykres: liczba osób odwiedzających stronę w ostatnich ${series.length} dniach`);
  const mk = (tag, attrs, parent = svg) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.append(n);
    return n;
  };
  const grid = mk("g", { class: "grid" });
  const axis = mk("g", { class: "axis" });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    const y = pad.t + ih - (v / max) * ih;
    mk("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y }, grid);
    const t = mk("text", { x: pad.l - 8, y: y + 4, "text-anchor": "end" }, axis);
    t.textContent = Number.isInteger(v) ? v : v.toFixed(1);
  }
  const step = iw / series.length;
  const gap = series.length > 60 ? 1 : 2;
  const bw = Math.max(1, step - gap);
  const every = series.length <= 7 ? 1 : series.length <= 31 ? 5 : 15;
  const tip = el("div", { className: "cms-tip", hidden: true });
  series.forEach((d, i) => {
    const x = pad.l + i * step + gap / 2;
    const h = (d.visitors / max) * ih;
    const y = pad.t + ih - h;
    const hit = mk("rect", { class: "hit", x: pad.l + i * step, y: pad.t, width: step, height: ih });
    const r = Math.min(4, bw / 2, h);
    const bar = mk("path", {
      class: `bar${i === series.length - 1 ? " today" : ""}`,
      d: h <= 0 ? "" : `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${y + h}Z`,
    });
    if ((series.length - 1 - i) % every === 0) {
      const t = mk("text", { x: x + bw / 2, y: H - 6, "text-anchor": "middle" }, axis);
      t.textContent = series.length <= 7 ? `${DAY_NAMES[new Date(d.date + "T12:00:00").getDay()]} ${fmtDate(d.date)}` : fmtDate(d.date);
    }
    hit.addEventListener("mouseenter", () => {
      bar.classList.add("hover");
      tip.hidden = false;
      tip.replaceChildren(el("div", { textContent: fmtDate(d.date, true) }), el("b", { textContent: `${num(d.visitors)} ${d.visitors === 1 ? "osoba" : "osób"}` }), el("div", { textContent: `${num(d.views)} wyświetleń` }));
      tip.style.left = `${((x + bw / 2) / W) * 100}%`;
      tip.style.top = `${(Math.min(y, pad.t + ih - 4) / H) * 100}%`;
    });
    hit.addEventListener("mouseleave", () => { bar.classList.remove("hover"); tip.hidden = true; });
  });
  if (!series.some((d) => d.visitors)) {
    const t = mk("text", { class: "empty", x: pad.l + iw / 2, y: pad.t + ih / 2, "text-anchor": "middle" });
    t.textContent = "Jeszcze brak odwiedzin w tym okresie — dane pojawią się po wdrożeniu licznika.";
  }
  box.append(svg, tip);
}
window.addEventListener("resize", () => { if (!$("#tab-stats").hidden && statsData) drawChart(statsData.series); });

/* =====================================================================
   TREŚĆ STRON
   ===================================================================== */
let content = { copy: {}, stats: {}, images: {}, reviews: [] };
const pages = new Map(); // url -> { groups:[{name, shared, items:[{key,kind}]}], images:[{key,src}], error }
const statics = {}; // key -> tekst z HTML (pierwsza strona, na której występuje)
const keyPages = {}; // key -> [url, ...]
const imageStatics = {};
let values = {}; // key -> aktualny tekst w edytorze
let orig = {}; // key -> tekst zapisany na stronie
let imgValues = {};
let imgOrig = {};
let general = { stats: {}, reviews: [] };
let generalOrig = "";
let current = "/";
let contentReady = null;

const SHARED_SEL = ".site-header, .page-footer, .nk-cookie-banner";
function kindOf(node) {
  const tag = node.tagName;
  const cls = node.className && typeof node.className === "string" ? node.className : "";
  if (tag === "H1") return "Główny tytuł strony";
  if (tag === "H2") return "Tytuł sekcji";
  if (tag === "H3" || tag === "H4") return "Podtytuł";
  if (/eyebrow/.test(cls)) return "Mały napis nad tytułem";
  if (tag === "P") return "Akapit";
  if (tag === "A" && /button|cta/.test(cls)) return "Przycisk";
  if (tag === "A") return "Link";
  if (tag === "BUTTON") return "Przycisk";
  if (tag === "LI") return "Punkt listy";
  if (tag === "SUMMARY") return "Pytanie (rozwijane)";
  if (tag === "LABEL") return "Etykieta pola formularza";
  if (tag === "INPUT" || tag === "TEXTAREA") return "Podpowiedź w polu formularza";
  if (tag === "OPTION") return "Opcja do wyboru";
  if (tag === "TD" || tag === "TH") return "Komórka tabeli";
  return "Krótki tekst";
}
// Tekst, który content.js faktycznie podmienia: placeholder pola, pierwszy własny węzeł tekstowy
// albo cała treść elementu bez dzieci. null = element bez edytowalnego tekstu (np. nagłówek złożony z kilku części).
function textOf(n) {
  if (n.tagName === "INPUT" || n.tagName === "TEXTAREA") return n.getAttribute("placeholder") || "";
  const tn = [...n.childNodes].find((c) => c.nodeType === 3 && c.textContent.trim());
  if (tn) return tn.textContent.replace(/\s+/g, " ").trim();
  if (!n.children.length) return n.textContent.replace(/\s+/g, " ").trim();
  return null;
}
// Tekst do nazwy sekcji: wszystkie fragmenty, rozdzielone spacją.
function spacedText(n) {
  const out = [];
  const walk = (x) => x.childNodes.forEach((c) => (c.nodeType === 3 ? out.push(c.textContent) : c.tagName === "BR" ? out.push(" ") : walk(c)));
  walk(n);
  return out.join(" ").replace(/\s+/g, " ").trim();
}

function status(msg, isError) {
  const s = $("#status");
  s.hidden = !msg;
  s.textContent = msg || "";
  s.classList.toggle("error", !!isError);
}

function initContent() {
  if (!contentReady) contentReady = loadContent();
  return contentReady;
}

async function loadContent() {
  status("Wczytuję strony…");
  try {
    const r = await fetch("/content.json", { cache: "no-store" });
    if (r.ok) content = await r.json();
  } catch (_) {}
  content.copy = content.copy || {};
  content.stats = content.stats || {};
  content.images = content.images || {};
  content.reviews = Array.isArray(content.reviews) ? content.reviews : [];

  await Promise.all(PAGES.filter(([, u]) => u !== GENERAL).map(async ([, url]) => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok && url !== "/404.html") throw new Error();
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const groups = [];
      const byName = new Map();
      const rowIds = new Map();
      const allHeads = $$("main h1, main h2, main h3", doc);
      const byHead = new Set();
      // „Wiersz”: wspólny kontener kilku krótkich tekstów (wiersz cennika, kafelek, punkt listy…)
      const rowOf = (n) => {
        const r = n.parentElement && n.parentElement.closest('[data-nk-slot], [class*="row"], tr, li, details, [class*="card"], [class*="item"], [class*="tile"], [class*="step"]');
        if (!r || r.matches("section, main, body") || !r.closest("main")) return null;
        if (!rowIds.has(r)) rowIds.set(r, rowIds.size + 1);
        return rowIds.get(r);
      };
      const sharedGroup = { name: "Menu i stopka", shared: true, items: [] };
      const seen = new Set();
      $$("[data-nk-slot]", doc).filter((n) => !n.hasAttribute("data-stat")).forEach((n, i) => {
        const key = n.getAttribute("data-nk-slot");
        if (seen.has(key)) return;
        const txt = textOf(n);
        if (txt === null) return; // nic do podmiany w tym elemencie
        if (!/[\p{L}\p{N}]/u.test(txt) && !(key in content.copy)) return; // same ikonki/strzałki (np. ‹ ›)
        seen.add(key);
        if (!(key in statics)) statics[key] = txt;
        (keyPages[key] = keyPages[key] || []).push(url);
        const item = { key, kind: kindOf(n), row: rowOf(n) };
        if (n.closest(SHARED_SEL) || !n.closest("main")) { sharedGroup.items.push(item); return; }
        let sec = n.closest("section, article");
        let head = sec && sec.querySelector("h1, h2, h3");
        if (!sec) {
          // element poza sekcją: przypinamy go do najbliższego nagłówka powyżej
          head = allHeads.filter((h) => h.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING).pop() || null;
          sec = head || n.closest("main");
        }
        let g = byName.get(sec);
        if (!g) {
          const hk = head && head.getAttribute("data-nk-slot");
          const pretty = (s) => s && s.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
          const prev = groups[groups.length - 1];
          const freshHead = head && !byHead.has(head);
          g = { name: "", headKey: freshHead && hk && textOf(head) !== null ? hk : null, items: [],
            fallback: (freshHead ? spacedText(head) : null) || (sec.tagName === "MAIN" ? "Początek strony" : sec.getAttribute("aria-label") || pretty(sec.id)) ||
              (prev ? `${prev.headKey ? values[prev.headKey] ?? statics[prev.headKey] : prev.fallback} — ciąg dalszy` : `Sekcja ${groups.length + 1}`) };
          if (head) byHead.add(head);
          byName.set(sec, g);
          groups.push(g);
        }
        g.items.push(item);
        void i;
      });
      const images = [];
      $$("img[data-nk-media]", doc).forEach((img) => {
        const key = img.getAttribute("data-nk-media");
        if (!(key in imageStatics)) imageStatics[key] = img.getAttribute("src");
        if (!images.includes(key)) images.push(key);
      });
      if (sharedGroup.items.length) groups.push(sharedGroup);
      pages.set(url, { groups, images });
    } catch (_) {
      pages.set(url, { error: true, groups: [], images: [] });
    }
  }));

  for (const key of Object.keys(statics)) orig[key] = content.copy[key] ?? statics[key];
  values = { ...orig };
  for (const key of Object.keys(imageStatics)) imgOrig[key] = content.images[key] ?? imageStatics[key];
  imgValues = { ...imgOrig };
  general = { stats: { ...content.stats }, reviews: content.reviews.map((r) => ({ ...r })) };
  generalOrig = JSON.stringify(general);

  status("");
  renderNav();
  selectPage(current);
  updateSavebar();
}

/* ---------- lista stron ---------- */
function pageDirty(url) {
  if (url === GENERAL) return JSON.stringify(general) !== generalOrig;
  const p = pages.get(url);
  if (!p) return false;
  return p.groups.some((g) => !g.shared && g.items.some((it) => values[it.key] !== orig[it.key])) ||
    p.images.some((k) => imgValues[k] !== imgOrig[k]);
}

function renderNav() {
  const q = $("#page-search").value.trim().toLowerCase();
  const nav = $("#pages");
  nav.replaceChildren();
  for (const [groupName, list] of PAGE_GROUPS) {
    const buttons = [];
    for (const [label, url] of list) {
      let hits = 0;
      if (q && !label.toLowerCase().includes(q)) {
        const p = pages.get(url);
        if (!p) continue;
        hits = p.groups.flatMap((g) => g.items).filter((it) => String(values[it.key]).toLowerCase().includes(q)).length;
        if (!hits) continue;
      }
      const b = el("button", { type: "button" }, el("span", { textContent: label }));
      if (hits) b.append(el("span", { className: "hit", textContent: `${hits}×` }));
      else if (pageDirty(url)) b.append(el("span", { className: "dot", title: "Niezapisane zmiany" }));
      b.classList.toggle("active", url === current);
      b.addEventListener("click", () => selectPage(url));
      buttons.push(b);
    }
    if (buttons.length) nav.append(el("h3", { textContent: groupName }), ...buttons);
  }
  if (!nav.children.length) nav.append(el("p", { className: "muted", textContent: "Nic nie znaleziono." }));
}
$("#page-search").addEventListener("input", () => { renderNav(); highlightSearch(); });

function highlightSearch() {
  const q = $("#page-search").value.trim().toLowerCase();
  $$("#fields .cms-field[data-key]").forEach((f) => {
    const hit = q && String(values[f.dataset.key]).toLowerCase().includes(q);
    if (hit) f.closest("details").open = true;
    f.style.boxShadow = hit ? "inset 4px 0 0 #e6c54a" : "";
  });
}

/* ---------- formularz strony ---------- */
function selectPage(url) {
  current = url;
  renderNav();
  $("#page-title").textContent = PAGE_NAME[url] || url;
  const box = $("#fields");
  box.replaceChildren();
  const isGeneral = url === GENERAL;
  $("#open-page").href = isGeneral ? "/" : url;
  if (isGeneral) {
    renderGeneral(box);
    loadPreview("/");
    return;
  }
  const page = pages.get(url);
  if (!page || page.error) {
    box.append(el("p", { className: "cms-status error", textContent: "Nie udało się pobrać tej strony." }));
    return;
  }
  page.groups.forEach((g, gi) => {
    const name = g.shared ? "Menu i stopka" : (g.headKey ? values[g.headKey] : g.fallback) || `Sekcja ${gi + 1}`;
    const det = el("details", { className: `cms-group${g.shared ? " shared" : ""}`, open: !g.shared && gi < 3 });
    det.append(el("summary", {}, el("span", { textContent: shorten(name, 60) }),
      el("small", { textContent: g.shared ? "wspólne dla wszystkich stron" : `${g.items.length} ${g.items.length === 1 ? "pole" : g.items.length < 5 ? "pola" : "pól"}` })));
    const inner = el("div", { className: "inner" });
    for (let i = 0; i < g.items.length;) {
      const it = g.items[i];
      let j = i + 1;
      while (it.row && j < g.items.length && g.items[j].row === it.row) j++;
      if (j - i > 1 && !g.shared) {
        const row = el("div", { className: "cms-rowfields" });
        for (const x of g.items.slice(i, j)) row.append(textField(x, false, true));
        inner.append(row);
      } else inner.append(textField(it, g.shared));
      i = j;
    }
    det.append(inner);
    box.append(det);
  });
  if (page.images.length) {
    const det = el("details", { className: "cms-group" }, el("summary", {}, el("span", { textContent: "Obrazki" }), el("small", { textContent: `${page.images.length}` })));
    const inner = el("div", { className: "inner" });
    for (const key of page.images) inner.append(imageField(key));
    det.append(inner);
    box.append(det);
  }
  if (!page.groups.length && !page.images.length) box.append(el("p", { className: "muted", textContent: "Na tej stronie nie ma tekstów do edycji w panelu." }));
  highlightSearch();
  loadPreview(url);
}
const shorten = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function textField(it, shared, compact) {
  const key = it.key;
  const wrap = el("div", { className: `cms-field${compact ? " compact" : ""}` });
  wrap.dataset.key = key;
  const ta = el("textarea", { rows: 1, value: values[key] ?? "" });
  ta.id = `f-${key}`;
  const label = el("label", { htmlFor: ta.id, textContent: it.kind });
  const others = (keyPages[key] || []).filter((u) => u !== current);
  if (!shared && others.length) label.append(el("span", { className: "tag many", textContent: `też na ${others.length} innych stronach`, title: others.map((u) => PAGE_NAME[u] || u).join(", ") }));
  const reset = el("button", { type: "button", className: "reset", textContent: "↺ cofnij", title: "Przywróć zapisany tekst" });
  label.append(reset);
  const hint = el("div", { className: "cms-hint" });
  wrap.append(label, ta, hint);
  const refresh = () => {
    const changed = values[key] !== orig[key];
    wrap.classList.toggle("changed", changed);
    reset.hidden = !changed;
    const empty = !String(values[key]).trim() && String(statics[key] || "").trim();
    hint.textContent = empty ? "Puste pole ukryje ten element na stronie." : "";
    hint.classList.toggle("warn", !!empty);
  };
  const autosize = () => { ta.style.height = "auto"; ta.style.height = `${ta.scrollHeight + 2}px`; };
  ta.addEventListener("input", () => {
    values[key] = ta.value;
    refresh(); autosize();
    previewSet(key, ta.value);
    onChange();
  });
  ta.addEventListener("focus", () => { $$(".cms-field.active").forEach((f) => f.classList.remove("active")); wrap.classList.add("active"); previewFocus(key); });
  reset.addEventListener("click", () => { ta.value = values[key] = orig[key]; refresh(); autosize(); previewSet(key, ta.value); onChange(); });
  refresh();
  requestAnimationFrame(autosize);
  return wrap;
}

function imageField(key) {
  const wrap = el("div", { className: "cms-field" });
  const img = el("img", { src: imgValues[key], alt: "" });
  const inp = el("input", { value: imgValues[key] || "" });
  wrap.append(el("label", { textContent: "Adres obrazka" }), el("div", { className: "cms-img" }, img, inp));
  const refresh = () => wrap.classList.toggle("changed", imgValues[key] !== imgOrig[key]);
  inp.addEventListener("input", () => { imgValues[key] = inp.value; img.src = inp.value; refresh(); onChange(); });
  refresh();
  return wrap;
}

function renderGeneral(box) {
  const nums = el("details", { className: "cms-group", open: true }, el("summary", {}, el("span", { textContent: "Liczby na stronie głównej" }), el("small", { textContent: "puste = liczba ukryta" })));
  const grid = el("div", { className: "cms-nums" });
  for (const [k, label] of [["tutors", "Korepetytorzy"], ["students", "Uczniowie"], ["retention", "Zostają na dłużej (%)"]]) {
    const inp = el("input", { type: "number", min: 0, value: general.stats[k] ?? "" });
    inp.addEventListener("input", () => {
      if (inp.value.trim() === "") delete general.stats[k]; else general.stats[k] = Number(inp.value);
      onChange();
    });
    grid.append(el("label", {}, label, inp));
  }
  nums.append(el("div", { className: "inner" }, grid));

  const rev = el("details", { className: "cms-group", open: true }, el("summary", {}, el("span", { textContent: "Opinie na stronie głównej" }), el("small", { textContent: `${general.reviews.length}` })));
  const list = el("div", { className: "inner" });
  const draw = () => {
    list.replaceChildren();
    general.reviews.forEach((rv, i) => {
      const a = el("input", { placeholder: "Autor (np. Mama Kuby)", value: rv.author || "" });
      const t = el("textarea", { placeholder: "Treść opinii", value: rv.text || "", rows: 3 });
      const del = el("button", { type: "button", className: "danger", textContent: "Usuń" });
      a.addEventListener("input", () => { rv.author = a.value; onChange(); });
      t.addEventListener("input", () => { rv.text = t.value; onChange(); });
      del.addEventListener("click", () => { general.reviews.splice(i, 1); draw(); onChange(); });
      list.append(el("div", { className: "cms-review" }, a, del, t));
    });
    const add = el("button", { type: "button", textContent: "+ Dodaj opinię" });
    add.addEventListener("click", () => { general.reviews.push({ author: "", text: "" }); draw(); onChange(); });
    list.append(add);
  };
  draw();
  rev.append(list);
  box.append(nums, rev);
}

/* ---------- podgląd na żywo ---------- */
const frame = $("#preview");
let frameUrl = "";
function loadPreview(url) {
  if (frameUrl === url) return;
  frameUrl = url;
  frame.src = url;
}
frame.addEventListener("load", () => {
  const doc = frame.contentDocument;
  if (!doc) return;
  const st = doc.createElement("style");
  st.textContent = `[data-nk-slot]{cursor:pointer}[data-nk-slot]:hover{outline:2px dashed #78a483;outline-offset:3px}
  .nk-cookie-banner{display:none!important}
  .nk-cms-hl{outline:3px solid #e6c54a!important;outline-offset:4px;border-radius:4px}`;
  doc.head.append(st);
  doc.addEventListener("click", (e) => {
    const t = e.target.closest("[data-nk-slot]");
    if (e.target.closest("a, button, summary") || t) { e.preventDefault(); e.stopPropagation(); }
    if (t) jumpToField(t.getAttribute("data-nk-slot"));
  }, true);
  doc.addEventListener("submit", (e) => e.preventDefault(), true);
  const apply = () => { for (const k of Object.keys(values)) if (values[k] !== orig[k]) previewSet(k, values[k]); };
  apply();
  setTimeout(apply, 700); // content.js wczytuje content.json asynchronicznie — nadpisujemy po nim
});

function setSlot(node, val) {
  if (node.tagName === "INPUT" || node.tagName === "TEXTAREA") { node.placeholder = val; return; }
  node.style.display = String(val).trim() ? "" : "none";
  if (!String(val).trim()) return;
  const tn = [...node.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  if (tn) tn.textContent = val;
  else if (!node.children.length) node.textContent = val;
}
function previewSet(key, val) {
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.querySelectorAll(`[data-nk-slot="${CSS.escape(key)}"]`).forEach((n) => setSlot(n, val));
}
function previewFocus(key) {
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.querySelectorAll(".nk-cms-hl").forEach((n) => n.classList.remove("nk-cms-hl"));
  const n = [...doc.querySelectorAll(`[data-nk-slot="${CSS.escape(key)}"]`)].find((x) => x.offsetParent !== null) ||
    doc.querySelector(`[data-nk-slot="${CSS.escape(key)}"]`);
  if (!n) return;
  n.classList.add("nk-cms-hl");
  n.scrollIntoView({ block: "center", behavior: "smooth" });
}
function jumpToField(key) {
  const ta = document.getElementById(`f-${key}`);
  if (!ta) return;
  ta.closest("details").open = true;
  ta.scrollIntoView({ block: "center", behavior: "smooth" });
  ta.focus({ preventScroll: true });
}
$$(".cms-device button").forEach((b) => b.addEventListener("click", () => {
  $$(".cms-device button").forEach((x) => x.classList.toggle("active", x === b));
  $(".cms-frame-wrap").classList.toggle("mobile", b.dataset.w === "mobile");
}));

/* ---------- zmiany i zapis ---------- */
function changeRows() {
  const rows = [];
  for (const key of Object.keys(values)) {
    if (values[key] === orig[key]) continue;
    const where = (keyPages[key] || []).map((u) => PAGE_NAME[u] || u);
    rows.push({ where: where.length > 3 ? `${where.length} stron` : where.join(", "), old: orig[key], value: values[key] });
  }
  for (const key of Object.keys(imgValues)) if (imgValues[key] !== imgOrig[key]) rows.push({ where: "Obrazek", old: imgOrig[key], value: imgValues[key] });
  const g0 = JSON.parse(generalOrig || "{}");
  for (const [k, label] of [["tutors", "Korepetytorzy"], ["students", "Uczniowie"], ["retention", "Zostają na dłużej (%)"]]) {
    const a = g0.stats?.[k] ?? "", b = general.stats[k] ?? "";
    if (String(a) !== String(b)) rows.push({ where: `Liczby — ${label}`, old: String(a), value: String(b) });
  }
  if (JSON.stringify(g0.reviews) !== JSON.stringify(general.reviews)) rows.push({ where: "Opinie", old: `${g0.reviews?.length || 0} opinii`, value: `${general.reviews.length} opinii (zmienione)` });
  return rows;
}

let navTimer = null;
function onChange() {
  updateSavebar();
  clearTimeout(navTimer);
  navTimer = setTimeout(renderNav, 250);
}
function updateSavebar() {
  const n = changeRows().length;
  $("#savebar").classList.toggle("dirty", n > 0);
  $("#changes-count").textContent = n ? `Niezapisane zmiany: ${n}` : "Brak niezapisanych zmian";
  $("#save").disabled = !n;
  $("#discard").disabled = !n;
  $("#show-changes").disabled = !n;
}

$("#show-changes").addEventListener("click", () => {
  const box = $("#changes-list");
  box.replaceChildren();
  for (const r of changeRows()) {
    box.append(el("div", { className: "cms-change" },
      el("div", { className: "cms-change-key", textContent: r.where }),
      el("div", {}, el("span", { className: "cms-old", textContent: r.old || "(puste)" }), " → ",
        el("span", { className: "cms-new", textContent: r.value || "(puste — element zniknie)" }))));
  }
  $("#changes-dialog").showModal();
});

$("#discard").addEventListener("click", () => {
  if (!confirm("Cofnąć wszystkie niezapisane zmiany?")) return;
  values = { ...orig };
  imgValues = { ...imgOrig };
  general = JSON.parse(generalOrig);
  frameUrl = "";
  selectPage(current);
  updateSavebar();
  status("Cofnięto zmiany.");
});

function buildJson() {
  const copy = { ...content.copy };
  for (const key of Object.keys(values)) {
    if (values[key] === orig[key]) continue;
    if (values[key] === statics[key] && !(key in content.copy)) delete copy[key];
    else copy[key] = values[key];
  }
  const images = { ...content.images };
  for (const key of Object.keys(imgValues)) {
    if (imgValues[key] === imgOrig[key]) continue;
    if (imgValues[key] === imageStatics[key] || !imgValues[key]) delete images[key];
    else images[key] = imgValues[key];
  }
  const reviews = general.reviews.map((r) => ({ author: (r.author || "").trim(), text: (r.text || "").trim() })).filter((r) => r.author || r.text);
  return { ...content, copy, stats: { ...general.stats }, images, reviews };
}

$("#save").addEventListener("click", async () => {
  const hidden = Object.keys(values).filter((k) => values[k] !== orig[k] && !String(values[k]).trim() && String(statics[k] || "").trim());
  if (hidden.length && !confirm(`${hidden.length} ${hidden.length === 1 ? "pole jest puste" : "pól jest pustych"} — te elementy znikną ze strony. Zapisać mimo to?`)) return;
  const data = buildJson();
  const text = JSON.stringify(data, null, 2);
  try { localStorage.setItem("nk-cms-backup", JSON.stringify({ at: Date.now(), content })); } catch (_) {}
  $("#save").disabled = true;
  try {
    const r = await fetch("/cms/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: text });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || res.ok !== true) throw new Error(res.error || "błąd zapisu");
    content = data;
    orig = { ...values };
    imgOrig = { ...imgValues };
    general.reviews = data.reviews.map((x) => ({ ...x }));
    generalOrig = JSON.stringify(general);
    status("Zapisano ✔ — zmiany są już na stronie.");
    selectPage(current);
    updateSavebar();
    renderNav();
  } catch (e) {
    status(`Nie udało się zapisać (${e.message}). Użyj „Pokaż zmiany” → „Awaryjnie: ręczny zapis JSON”.`, true);
    $("#output").value = text;
    updateSavebar();
  }
});

$("#copy").addEventListener("click", async () => {
  const out = $("#output");
  if (!out.value) out.value = JSON.stringify(buildJson(), null, 2);
  out.select();
  try { await navigator.clipboard.writeText(out.value); } catch (_) {}
});

$("#restore").addEventListener("click", () => {
  let backup = null;
  try { backup = JSON.parse(localStorage.getItem("nk-cms-backup") || "null"); } catch (_) {}
  if (!backup || !backup.content) { alert("Brak kopii — powstaje przy każdym zapisie."); return; }
  const c = backup.content;
  for (const key of Object.keys(values)) values[key] = (c.copy || {})[key] ?? statics[key];
  for (const key of Object.keys(imgValues)) imgValues[key] = (c.images || {})[key] ?? imageStatics[key];
  general = { stats: { ...(c.stats || {}) }, reviews: (c.reviews || []).map((r) => ({ ...r })) };
  $("#changes-dialog").close();
  frameUrl = "";
  selectPage(current);
  updateSavebar();
  status(`Wczytano kopię z ${new Date(backup.at).toLocaleString("pl-PL")} — kliknij „Zapisz na stronie”, aby ją przywrócić.`);
});

window.addEventListener("beforeunload", (e) => {
  if ((contentReady && changeRows().length) || postDirty()) { e.preventDefault(); e.returnValue = ""; }
});

/* =====================================================================
   BLOG
   ===================================================================== */
let posts = [];
let editing = null; // null = nowy wpis
let postSnapshot = "";

async function loadPosts() {
  try {
    const r = await fetch("/cms/api/blog", { cache: "no-store" });
    posts = r.ok ? await r.json() : [];
  } catch (_) { posts = []; }
  renderPosts();
}

function renderPosts() {
  const box = $("#posts");
  box.replaceChildren();
  if (!posts.length) {
    box.append(el("div", { className: "cms-empty", textContent: "Nie ma jeszcze wpisów. Kliknij „+ Nowy wpis”, żeby napisać pierwszy." }));
    return;
  }
  for (const p of [...posts].sort((a, b) => b.date.localeCompare(a.date))) {
    const edit = el("button", { type: "button", textContent: "Edytuj" });
    edit.addEventListener("click", () => openEditor(p));
    box.append(el("div", { className: "cms-post" },
      el("div", {}, el("span", { className: "date", textContent: fmtDate(p.date, true) + (p.updated && p.updated !== p.date ? ` · zmieniony ${fmtDate(p.updated)}` : "") }),
        el("strong", { textContent: p.title }), el("p", { textContent: p.description })),
      el("div", { className: "row" }, el("a", { href: `/blog/${p.slug}/`, target: "_blank", rel: "noopener", textContent: "Zobacz ↗" }), edit)));
  }
}

const postState = () => JSON.stringify([$("#post-title").value, $("#post-desc").value, $("#post-body").innerHTML, $("#post-slug").value]);
const postDirty = () => !$("#blog-edit-view").hidden && postState() !== postSnapshot;

function openEditor(p) {
  editing = p || null;
  $("#blog-list-view").hidden = true;
  $("#blog-edit-view").hidden = false;
  $("#post-title").value = p ? p.title : "";
  $("#post-desc").value = p ? p.description : "";
  $("#post-body").innerHTML = p ? p.body : "";
  $("#post-slug").value = p ? p.slug : "";
  $("#post-slug").dataset.auto = p ? "" : "1";
  $("#post-save").textContent = p ? "Zapisz zmiany we wpisie" : "Opublikuj wpis";
  $("#post-delete").hidden = !p;
  $("#post-view").hidden = !p;
  if (p) $("#post-view").href = `/blog/${p.slug}/`;
  postStatus("");
  descCount();
  postSnapshot = postState();
  window.scrollTo(0, 0);
  if (!p) $("#post-title").focus();
}
function closeEditor() {
  if (postDirty() && !confirm("Masz niezapisane zmiany we wpisie. Wyjść bez zapisywania?")) return;
  $("#blog-edit-view").hidden = true;
  $("#blog-list-view").hidden = false;
  renderPosts();
}
$("#post-new").addEventListener("click", () => openEditor(null));
$("#post-back").addEventListener("click", closeEditor);

function postStatus(msg, isError) {
  const s = $("#post-status");
  s.hidden = !msg;
  s.textContent = msg || "";
  s.classList.toggle("error", !!isError);
}
const slugify = (t) => t.toLowerCase().replace(/ł/g, "l").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
$("#post-title").addEventListener("input", () => { if ($("#post-slug").dataset.auto) $("#post-slug").value = slugify($("#post-title").value); });
$("#post-slug").addEventListener("input", () => { $("#post-slug").dataset.auto = ""; });
function descCount() {
  const n = $("#post-desc").value.length;
  $("#desc-count").textContent = `${n} / 160`;
  $("#desc-count").classList.toggle("over", n > 160);
}
$("#post-desc").addEventListener("input", descCount);

// Prosty edytor: kilka przycisków, wklejanie tylko jako czysty tekst.
const body = $("#post-body");
$$(".cms-toolbar button").forEach((b) => b.addEventListener("mousedown", (e) => e.preventDefault()));
$$(".cms-toolbar button").forEach((b) => b.addEventListener("click", () => {
  body.focus();
  const cmd = b.dataset.cmd;
  if (cmd === "h2") document.execCommand("formatBlock", false, "h2");
  else if (cmd === "p") document.execCommand("formatBlock", false, "p");
  else if (cmd === "quote") document.execCommand("formatBlock", false, "blockquote");
  else if (cmd === "bold") document.execCommand("bold");
  else if (cmd === "italic") document.execCommand("italic");
  else if (cmd === "ul") document.execCommand("insertUnorderedList");
  else if (cmd === "ol") document.execCommand("insertOrderedList");
  else if (cmd === "link") {
    const url = prompt("Adres linku (np. /cennik/ albo https://…):", "/");
    if (url) document.execCommand("createLink", false, url.trim());
  }
}));
body.addEventListener("paste", (e) => {
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData).getData("text/plain");
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  document.execCommand("insertHTML", false, parts.length > 1 ? parts.map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("") : esc(text));
});
body.addEventListener("keydown", (e) => {
  // Enter w pustym edytorze/po śródtytule zaczyna zwykły akapit
  if (e.key === "Enter" && !e.shiftKey) setTimeout(() => {
    if (!body.querySelector("p, h2, h3, ul, ol, blockquote")) document.execCommand("formatBlock", false, "p");
  });
});
document.execCommand("defaultParagraphSeparator", false, "p");

// Porządkuje treść przed zapisem: luźny tekst trafia do akapitów <p>,
// a listy/śródtytuły wyciągamy z akapitów, w które przeglądarka czasem je wkłada.
const BLOCKS = new Set(["P", "H2", "H3", "UL", "OL", "BLOCKQUOTE"]);
function normalizeBody(root) {
  const out = [];
  let para = null;
  const flush = () => { if (para && para.textContent.trim()) out.push(para); para = null; };
  const walk = (parent) => {
    for (const node of [...parent.childNodes]) {
      if (node.nodeType === 1 && (node.tagName === "DIV" || (node.tagName === "P" && [...node.children].some((c) => BLOCKS.has(c.tagName))))) {
        flush(); walk(node); flush(); continue;
      }
      if (node.nodeType === 1 && node.tagName === "P") { flush(); para = node.cloneNode(true); flush(); continue; }
      if (node.nodeType === 1 && BLOCKS.has(node.tagName)) { flush(); if (node.textContent.trim()) out.push(node.cloneNode(true)); continue; }
      if (node.nodeType === 1 && node.tagName === "BR" && !para) continue;
      if (!para) para = document.createElement("p");
      para.append(node.cloneNode(true));
    }
  };
  walk(root);
  flush();
  return out.map((n) => n.outerHTML).join("\n");
}

$("#post-save").addEventListener("click", async () => {
  body.innerHTML = normalizeBody(body);
  const payload = {
    title: $("#post-title").value.trim(),
    description: $("#post-desc").value.trim(),
    body: body.innerHTML,
    slug: $("#post-slug").value.trim(),
    old_slug: editing ? editing.slug : "",
  };
  if (!payload.title) { postStatus("Wpisz tytuł wpisu.", true); $("#post-title").focus(); return; }
  if (!body.textContent.trim()) { postStatus("Wpis nie ma treści.", true); body.focus(); return; }
  $("#post-save").disabled = true;
  try {
    const r = await fetch("/cms/api/blog/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.ok) throw new Error(res.error || "błąd zapisu");
    const wasNew = !editing;
    await loadPosts();
    openEditor(posts.find((p) => p.slug === res.post.slug));
    postStatus(wasNew ? "Opublikowano ✔ — wpis jest już na stronie." : "Zapisano zmiany ✔");
  } catch (e) {
    postStatus(`Nie udało się zapisać: ${e.message}`, true);
  } finally {
    $("#post-save").disabled = false;
  }
});

$("#post-delete").addEventListener("click", async () => {
  if (!editing || !confirm(`Usunąć wpis „${editing.title}” ze strony? Tego nie da się cofnąć.`)) return;
  try {
    const r = await fetch("/cms/api/blog/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: editing.slug }) });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || !res.ok) throw new Error(res.error || "błąd");
    postSnapshot = postState();
    await loadPosts();
    closeEditor();
  } catch (e) {
    postStatus(`Nie udało się usunąć: ${e.message}`, true);
  }
});

/* ---------- start ---------- */
const startTab = Object.keys(TABS).find((k) => location.hash === `#${TABS[k]}`) || "stats";
showTab(startTab);

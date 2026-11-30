// Panel CMS: czyta strony, zbiera [data-nk-slot] i [data-nk-media],
// a „Zapisz zmiany” wysyła wszystko POST-em na /cms/save (serwer zapisuje content.json).
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const PAGES = [
  ["Strona główna", "/"],
  ["Matematyka", "/matematyka/"],
  ["Język angielski", "/angielski/"],
  ["Język hiszpański", "/hiszpanski/"],
  ["Biologia", "/biologia/"],
  ["Chemia", "/chemia/"],
  ["Fizyka", "/fizyka/"],
  ["Język polski", "/polski/"],
  ["Geografia", "/geografia/"],
  ["Język niemiecki", "/niemiecki/"],
  ["Informatyka", "/informatyka/"],
  ["Filozofia", "/filozofia/"],
  ["Cennik", "/cennik/"],
  ["Jak uczymy", "/jak-uczymy/"],
  ["O nas", "/o-nas/"],
  ["Kontakt", "/kontakt/"],
  ["Zajęcia", "/zajecia/"],
  ["Start", "/start/"],
  ["Strona własna", "/strona/"],
  ["Polityka prywatności", "/polityka-prywatnosci/"],
  ["Polityka cookies", "/polityka-cookies/"],
  ["Regulamin", "/regulamin/"],
  ["Dziękujemy", "/dziekujemy/"],
  ["Strona 404", "/404.html"],
];

let content = { copy: {}, stats: {}, images: {} };
const pages = new Map();
let current = "/";

function status(msg) {
  $("#status").textContent = msg;
}

async function load() {
  status("Pobieranie content.json…");
  try {
    const r = await fetch("/content.json", { cache: "no-store" });
    if (r.ok) content = await r.json();
  } catch (_) {}
  content.copy = content.copy || {};
  content.stats = content.stats || {};
  content.images = content.images || {};
  content.reviews = Array.isArray(content.reviews) ? content.reviews : [];

  status("Wczytywanie stron…");
  await Promise.all(
    PAGES.map(async ([label, url]) => {
      try {
        const html = await (await fetch(url, { cache: "no-store" })).text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const slots = {};
        const statics = {};
        $$("[data-nk-slot]", doc)
          .filter((el) => !el.hasAttribute("data-stat")) // liczby edytujemy w sekcji "Liczby na stronie głównej"
          .forEach((el) => {
            const key = el.getAttribute("data-nk-slot");
            statics[key] = (el.tagName === "INPUT" || el.tagName === "TEXTAREA") ? el.placeholder : el.textContent.trim();
            slots[key] = content.copy[key] ?? statics[key];
          });
        const images = {};
        $$("img[data-nk-media]", doc).forEach((img) => {
          const key = img.getAttribute("data-nk-media");
          images[key] = content.images[key] ?? img.getAttribute("src");
        });
        pages.set(url, { label, slots, images, statics });
      } catch (_) {
        pages.set(url, { label, slots: {}, images: {}, error: true });
      }
    }),
  );

  $("#stat-tutors").value = content.stats.tutors ?? "";
  $("#stat-students").value = content.stats.students ?? "";
  $("#stat-retention").value = content.stats.retention ?? "";

  renderNav();
  renderReviews();
  status("Gotowe — wybierz stronę z lewej, edytuj pola i kliknij „Zapisz zmiany”.");
  selectPage("/");
}

function renderNav() {
  const nav = $("#pages");
  nav.replaceChildren();
  for (const [label, url] of PAGES) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.dataset.url = url;
    if (url === current) b.classList.add("active");
    b.addEventListener("click", () => selectPage(url));
    nav.append(b);
  }
}

function saveFields() {
  const page = pages.get(current);
  if (page) {
    $$("#slots [data-key]").forEach((inp) => {
      page.slots[inp.dataset.key] = inp.value;
    });
    $$("#images [data-key]").forEach((inp) => {
      page.images[inp.dataset.key] = inp.value;
    });
  }
}

function field(key, value, isImage) {
  const wrap = document.createElement("div");
  wrap.className = "cms-field";
  const label = document.createElement("label");
  label.textContent = key;
  label.append(document.createElement("small"));
  label.querySelector("small").textContent = isImage ? "adres obrazka (src)" : "tekst na stronie";
  const inp = isImage ? document.createElement("input") : document.createElement("textarea");
  inp.value = value ?? "";
  inp.dataset.key = key;
  wrap.append(label, inp);
  return wrap;
}

function selectPage(url) {
  saveFields();
  current = url;
  $$("#pages button").forEach((b) => b.classList.toggle("active", b.dataset.url === url));
  $("#open-site").setAttribute("href", url);
  const page = pages.get(url);
  const slotsBox = $("#slots");
  const imagesBox = $("#images");
  slotsBox.replaceChildren();
  imagesBox.replaceChildren();
  if (!page) return;
  if (page.error) {
    slotsBox.append(Object.assign(document.createElement("p"), { textContent: "Nie udało się pobrać tej strony." }));
    return;
  }
for (const [key, value] of Object.entries(page.slots)) {
    const f = field(key, value, false);
    if ((page.statics?.[key] ?? "") !== value) f.classList.add("cms-changed");
    slotsBox.append(f);
  }
  for (const [key, value] of Object.entries(page.images)) imagesBox.append(field(key, value, true));
  renderChanges();
}

function renderChanges() {
  saveFields();
  const box = $("#changes-list");
  if (!box) return;
  const rows = [];
  for (const page of pages.values()) {
    if (!page.slots) continue;
    for (const [key, value] of Object.entries(page.slots)) {
      const old = content.copy[key] ?? page.statics?.[key] ?? "";
      if (String(value) !== String(old)) rows.push({ page: page.label, key, old: String(old), value: String(value) });
    }
  }
  for (const [key, id] of [["tutors", "#stat-tutors"], ["students", "#stat-students"], ["retention", "#stat-retention"]]) {
    const v = $(id).value.trim();
    const old = content.stats?.[key] === undefined ? "" : String(content.stats[key]);
    if (v !== old) rows.push({ page: "Liczby na stronie głównej", key, old, value: v });
  }
  box.replaceChildren();
  if (!rows.length) {
    box.append(Object.assign(document.createElement("p"), { className: "cms-changes-empty", textContent: "Brak zmian — edytuj pola powyżej." }));
    return;
  }
  for (const r of rows) {
    const div = document.createElement("div");
    div.className = "cms-change";
    const head = document.createElement("div");
    head.className = "cms-change-key";
    head.textContent = `${r.page} — ${r.key}`;
    const body = document.createElement("div");
    body.className = "cms-change-body";
    const oldEl = document.createElement("span");
    oldEl.className = "cms-old";
    oldEl.textContent = r.old === "" ? "(puste — element zniknie)" : r.old;
    const arrow = document.createElement("span");
    arrow.className = "cms-arrow";
    arrow.textContent = " → ";
    const newEl = document.createElement("span");
    newEl.className = "cms-new";
    newEl.textContent = r.value === "" ? "(puste — element zniknie)" : r.value;
    body.append(oldEl, arrow, newEl);
    div.append(head, body);
    box.append(div);
  }
}

["#slots", "#images", ".cms-stats"].forEach((sel) => {
  const box = $(sel);
  if (box) box.addEventListener("input", renderChanges);
});

function buildJson() {
  saveFields();
  const copy = {};
  const images = {};
  for (const page of pages.values()) {
    for (const [key, value] of Object.entries(page.slots)) {
      if (value !== (page.statics?.[key] ?? "")) copy[key] = value;
    }
    Object.assign(images, page.images);
  }
  const stats = {};
  for (const [key, id] of [["tutors", "#stat-tutors"], ["students", "#stat-students"], ["retention", "#stat-retention"]]) {
    const v = $(id).value.trim();
    if (v !== "") stats[key] = Number(v);
  }
  return { ...content, copy, stats, images, reviews: collectReviews() };
}

$("#save").addEventListener("click", async () => {
  const data = buildJson();
  const text = JSON.stringify(data, null, 2);
  const hidden = [];
  for (const page of pages.values()) {
    for (const [key, value] of Object.entries(page.slots)) {
      if (String(value).trim() === "" && (page.statics?.[key] ?? "").trim() !== "") hidden.push(key);
    }
  }
  if (hidden.length && !confirm(`${hidden.length} pól jest pustych, choć mają tekst domyślny — puste pole CHOWA element na stronie.\nPrzykłady: ${hidden.slice(0, 5).join(", ")}${hidden.length > 5 ? "…" : ""}\n\nZapisać mimo to?`)) {
    status("Zapis anulowany — puste pola chowają elementy ze strony.");
    return;
  }
  try {
    localStorage.setItem("nk-cms-backup", JSON.stringify({ at: Date.now(), content }));
  } catch (_) {}
  try {
    const r = await fetch("/cms/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: text,
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok || res.ok !== true) throw new Error(res.error || "błąd zapisu");
    content = data;
    status("Zapisano ✔");
    renderChanges();
  } catch (e) {
    status(`Nie udało się zapisać przez serwer (${e.message}). Skorzystaj z awaryjnego JSON na dole.`);
    $("#output").value = text;
    document.querySelector(".cms-fallback").open = true;
  }
});

$("#copy").addEventListener("click", async () => {
  const out = $("#output");
  if (!out.value) out.value = JSON.stringify(buildJson(), null, 2);
  out.select();
  try {
    await navigator.clipboard.writeText(out.value);
    status("Skopiowano JSON — wklej go do pliku content.json w głównym folderze strony.");
  } catch (_) {
    status("Zaznaczono JSON w polu — skopiuj ręcznie (Ctrl+C).");
  }
});



$("#restore").addEventListener("click", () => {
  let raw = null;
  try { raw = localStorage.getItem("nk-cms-backup"); } catch (_) {}
  if (!raw) { status("Brak lokalnej kopii — najpierw kliknij „Zapisz zmiany”."); return; }
  try {
    const backup = JSON.parse(raw);
    content = backup.content || content;
    content.copy = content.copy || {};
    content.stats = content.stats || {};
    content.images = content.images || {};
    for (const page of pages.values()) {
      if (!page.slots) continue;
      for (const key of Object.keys(page.slots)) page.slots[key] = content.copy[key] ?? page.statics[key] ?? "";
    }
    $("#stat-tutors").value = content.stats.tutors ?? "";
    $("#stat-students").value = content.stats.students ?? "";
    $("#stat-retention").value = content.stats.retention ?? "";
    selectPage(current);
    status("Przywrócono lokalną kopię sprzed ostatniego zapisu — kliknij „Zapisz zmiany”, aby utrwalić ją na serwerze.");
  } catch (_) {
    status("Kopia lokalna jest uszkodzona — nie przywrócono.");
  }
});

load();

// --- Opinie (content.json -> sekcja "Opinie o nas" na stronie głównej) ---
function collectReviews() {
  return (content.reviews || []).map((r) => ({ author: (r.author || "").trim(), text: (r.text || "").trim() }))
    .filter((r) => r.author || r.text);
}

function renderReviews() {
  const box = $("#reviews");
  if (!box) return;
  box.replaceChildren();
  (content.reviews || []).forEach((rv, i) => {
    const row = document.createElement("div");
    row.className = "cms-field cms-review-row";
    const a = document.createElement("input");
    a.placeholder = "Autor (np. Mama Kuby)";
    a.value = rv.author || "";
    const t = document.createElement("textarea");
    t.placeholder = "Treść opinii";
    t.value = rv.text || "";
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Usuń";
    a.addEventListener("input", () => { content.reviews[i].author = a.value; renderChanges(); });
    t.addEventListener("input", () => { content.reviews[i].text = t.value; renderChanges(); });
    del.addEventListener("click", () => { content.reviews.splice(i, 1); renderReviews(); renderChanges(); });
    row.append(a, t, del);
    box.append(row);
  });
}

const reviewAddBtn = $("#review-add");
if (reviewAddBtn) {
  reviewAddBtn.addEventListener("click", () => {
    content.reviews = content.reviews || [];
    content.reviews.push({ author: "", text: "" });
    renderReviews();
    renderChanges();
  });
}

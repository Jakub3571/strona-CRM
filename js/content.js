// Napisy strony podstawiane są z pliku /content.json (edytuje go panel /cms/).
// Jeśli pliku nie ma lub jest pusty — zostają napisy statyczne z HTML.
(async () => {
  let content = {};
  try {
    const r = await fetch("/content.json", { cache: "no-store" });
    if (r.ok) content = await r.json();
  } catch (_) {}
  const copy = content.copy || {};

  document.querySelectorAll("[data-nk-slot]").forEach((el) => {
    if (el.hasAttribute("data-stat")) return; // liczby podstawia sekcja stats ponizej
    const key = el.getAttribute("data-nk-slot");
    const val = copy[key];
    if (val === undefined) return;
    if (!String(val).trim()) {
    const isField = el.tagName === "INPUT" || el.tagName === "TEXTAREA"; // slot na polu = placeholder
    if (isField) {
      el.placeholder = val;
      return;
    }
      // puste pole = element znika, ale tylko gdy ma tekst (nie chowamy przyciskow z samymi ikonami)
      if (el.textContent.trim()) el.style.display = "none";
      return;
    }
    const tn = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (tn) tn.textContent = val;
    else if (!el.children.length) el.textContent = val;
  });

  const stats = content.stats || {};
  for (const [key, value] of [
    ["tutors", stats.tutors],
    ["students", stats.students],
    ["retention", stats.retention],
  ]) {
    if (value === undefined || value === null || value === "") continue;
    document.querySelectorAll(`[data-stat="${key}"]`).forEach((el) => {
      el.dataset.count = String(value);
      el.textContent = `${value}${el.dataset.suffix || ""}`;
    });
  }

  const images = content.images || {};
  document.querySelectorAll("img[src]").forEach((img) => {
    const key = img.getAttribute("data-nk-media");
    const path = new URL(img.getAttribute("src"), location.href).pathname.replace(/^\//, "");
    const rep = (key && images[key]) || images[path];
    if (rep && img.src !== rep) img.src = rep;
  });
})();

// Opinie jako tekst pod zrzutami (B13) + formularz wystawiania opinii (POST /api/opinia -> mail na biuro).
(async () => {
  let content = {};
  try {
    const r = await fetch("/content.json", { cache: "no-store" });
    if (r.ok) content = await r.json();
  } catch (_) {}
  const box = document.getElementById("reviews-text");
  const reviews = Array.isArray(content.reviews) ? content.reviews : [];
  if (box) {
    for (const rv of reviews) {
      if (!rv || !(rv.author || rv.text)) continue;
      const card = document.createElement("article");
      card.className = "review-card";
      const who = document.createElement("strong");
      who.textContent = rv.author || "Klient";
      const txt = document.createElement("p");
      txt.textContent = rv.text || "";
      const meta = document.createElement("span");
      meta.className = "review-meta";
      meta.textContent = "opinia ze strony";
      card.append(who, txt, meta);
      box.append(card);
    }
  }
  const form = document.getElementById("review-form");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = document.getElementById("review-status");
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      try {
        const r = await fetch("/api/opinia", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.elements.name.value,
            text: form.elements.text.value,
            website: form.elements.website.value,
            page: location.pathname,
          }),
        });
        const res = await r.json().catch(() => ({}));
        if (r.ok && res.ok) {
          status.textContent = "Dziękujemy! Opinia dotarła do nas — pokażemy ją na stronie po weryfikacji.";
          form.reset();
        } else {
          status.textContent = res.error || "Nie udało się wysłać — spróbuj później.";
        }
      } catch (_) {
        status.textContent = "Brak połączenia — spróbuj później.";
      } finally {
        btn.disabled = false;
      }
    });
  }
})();

// Licznik odwiedzin: adres podstrony + skąd przyszła osoba -> POST /api/visit.
// Działa tylko po zgodzie na „Pomiar odwiedzin” w banerze cookies (nk_cookie_choice = accepted).
// Wyniki widać w panelu CMS (zakładka „Statystyki”). Wizyty z przeglądarki, w której
// otwierano panel, nie są liczone.
(() => {
  const send = () => {
    try {
      if (location.pathname.startsWith("/cms") || localStorage.getItem("nk-no-stats") === "1") return;
      if (localStorage.getItem("nk_cookie_choice") !== "accepted") return;
      const ref = document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer : "";
      const data = JSON.stringify({ p: location.pathname, r: ref });
      if (!(navigator.sendBeacon && navigator.sendBeacon("/api/visit", new Blob([data], { type: "application/json" })))) {
        fetch("/api/visit", { method: "POST", body: data, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
      }
    } catch (_) {}
  };
  send();
  window.addEventListener("nk-consent-accepted", send, { once: true });
})();

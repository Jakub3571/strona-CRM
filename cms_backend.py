# -*- coding: utf-8 -*-
"""Backend panelu CMS jako aplikacja WSGI (bez zewnętrznych bibliotek).

Używa go lokalny serwer.py, a na PythonAnywhere można go podpiąć w pliku WSGI:

    import sys
    sys.path.insert(0, "/home/<login>/strona-crm")
    from cms_backend import make_app
    application = make_app(fallback=<istniejąca aplikacja>)   # lub make_app()

Adresy:
    POST /api/visit             — licznik odwiedzin (wysyła js/content.js, bez ciasteczek)
    POST /cms/save              — zapis content.json z panelu
    GET  /cms/api/stats?days=30 — statystyki do wykresu w panelu
    GET  /cms/api/blog          — lista wpisów bloga
    POST /cms/api/blog/save     — zapis / publikacja wpisu (tworzy blog/<adres>/index.html)
    POST /cms/api/blog/delete   — usunięcie wpisu

Logowanie do panelu zapewnia na produkcji istniejąca aplikacja webowa — ten moduł go nie dodaje.
"""
import datetime
import hashlib
import html
import json
import mimetypes
import os
import re
import secrets
import shutil
import threading
import unicodedata
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
# dane licznika (w .gitignore — nie trafiają do repo). Na serwerze najlepiej poza folderem
# serwowanym publicznie: zmienna środowiskowa NK_DATA_DIR.
DATA = Path(os.environ.get("NK_DATA_DIR") or ROOT / "data")
BASE_URL = "https://www.nowoczesnekorepetycje.pl"
KEEP_DAYS = 400
_lock = threading.Lock()

BOT_RE = re.compile(r"bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|python|wget", re.I)


# ---------------------------------------------------------------- narzędzia
def _now():
    return datetime.datetime.now()


def _read_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def _respond(start_response, code, body, ctype="application/json; charset=utf-8", extra=()):
    if isinstance(body, (dict, list)):
        body = json.dumps(body, ensure_ascii=False)
    if isinstance(body, str):
        body = body.encode("utf-8")
    status = {200: "200 OK", 204: "204 No Content", 400: "400 Bad Request", 401: "401 Unauthorized",
              404: "404 Not Found", 405: "405 Method Not Allowed", 413: "413 Payload Too Large"}[code]
    headers = [("Content-Type", ctype), ("Content-Length", str(len(body))), ("Cache-Control", "no-store")]
    start_response(status, headers + list(extra))
    return [body]


def _body(environ, limit=2_000_000):
    try:
        n = int(environ.get("CONTENT_LENGTH") or 0)
    except ValueError:
        n = 0
    if n > limit:
        raise ValueError("za duże dane")
    return environ["wsgi.input"].read(n) if n else b""


def _client_ip(environ):
    fwd = environ.get("HTTP_X_FORWARDED_FOR") or environ.get("HTTP_X_REAL_IP") or ""
    return (fwd.split(",")[0].strip() or environ.get("REMOTE_ADDR") or "")


# ---------------------------------------------------------------- licznik odwiedzin
def _source(referrer):
    """Skąd przyszła osoba: nazwa serwisu albo „Bezpośrednio”."""
    if not referrer:
        return "Bezpośrednio"
    host = (urlparse(referrer).hostname or "").lower()
    if not host or "nowoczesnekorepetycje" in host or host in ("localhost", "127.0.0.1"):
        return None  # przejście wewnątrz strony — nie liczymy jako źródło
    for name, needle in (("Google", "google."), ("Facebook", "facebook."), ("Facebook", "fb."),
                         ("Instagram", "instagram."), ("TikTok", "tiktok."), ("Bing", "bing."),
                         ("YouTube", "youtube."), ("Messenger", "messenger.")):
        if needle in host:
            return name
    return host.removeprefix("www.")


def record_visit(environ, payload):
    ua = environ.get("HTTP_USER_AGENT", "")
    if not ua or BOT_RE.search(ua):
        return
    path = str(payload.get("p") or "/")[:120]
    if not path.startswith("/") or path.startswith("/cms"):
        return
    path = re.sub(r"index\.html$", "", path)
    src = _source(str(payload.get("r") or "")[:300])
    today = _now().date().isoformat()
    with _lock:
        db = _read_json(DATA / "visits.json", {})
        days = db.setdefault("days", {})
        # Osoby liczymy bez ciasteczek: skrót (IP + przeglądarka + losowa sól dnia).
        # Sól i skróty żyją tylko do końca dnia — potem znikają, więc nie da się nikogo śledzić.
        sess = db.get("today")
        if not sess or sess.get("date") != today:
            sess = {"date": today, "salt": secrets.token_hex(16), "seen": []}
        h = hashlib.sha256((sess["salt"] + _client_ip(environ) + ua).encode()).hexdigest()[:16]
        d = days.setdefault(today, {"views": 0, "visitors": 0, "pages": {}, "sources": {}})
        d["views"] += 1
        d["pages"][path] = d["pages"].get(path, 0) + 1
        if h not in sess["seen"]:
            sess["seen"].append(h)
            d["visitors"] += 1
            if src:
                d["sources"][src] = d["sources"].get(src, 0) + 1
        db["today"] = sess
        for old in sorted(days)[:-KEEP_DAYS]:
            del days[old]
        _write_json(DATA / "visits.json", db)


def stats(days_back):
    db = _read_json(DATA / "visits.json", {})
    days = db.get("days", {})
    today = _now().date()
    series, pages, sources = [], {}, {}
    for i in range(days_back - 1, -1, -1):
        day = (today - datetime.timedelta(days=i)).isoformat()
        d = days.get(day, {})
        series.append({"date": day, "visitors": d.get("visitors", 0), "views": d.get("views", 0)})
        for k, v in d.get("pages", {}).items():
            pages[k] = pages.get(k, 0) + v
        for k, v in d.get("sources", {}).items():
            sources[k] = sources.get(k, 0) + v
    top = lambda m: sorted(({"name": k, "count": v} for k, v in m.items()), key=lambda x: -x["count"])[:10]
    return {"series": series, "pages": top(pages), "sources": top(sources)}


# ---------------------------------------------------------------- blog
BLOG = ROOT / "blog"
POSTS = BLOG / "posts.json"
TEMPLATE = BLOG / "_szablon.html"
LIST_START, LIST_END = "<!-- nk-blog-list:start -->", "<!-- nk-blog-list:end -->"
ALLOWED = {"p", "h2", "h3", "strong", "b", "em", "i", "ul", "ol", "li", "a", "br", "blockquote"}


class _Clean(HTMLParser):
    """Zostawia w treści wpisu tylko bezpieczne, proste znaczniki."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []

    def handle_starttag(self, tag, attrs):
        tag = {"div": "p", "h1": "h2", "h4": "h3"}.get(tag, tag)
        if tag not in ALLOWED:
            return
        if tag == "a":
            href = dict(attrs).get("href") or ""
            if not re.match(r"^(https?://|/|mailto:|tel:|#)", href):
                return
            self.out.append(f'<a href="{html.escape(href, quote=True)}">')
        elif tag == "br":
            self.out.append("<br>")
        else:
            self.out.append(f"<{tag}>")

    def handle_endtag(self, tag):
        tag = {"div": "p", "h1": "h2", "h4": "h3"}.get(tag, tag)
        if tag in ALLOWED and tag != "br":
            self.out.append(f"</{tag}>")

    def handle_data(self, data):
        self.out.append(html.escape(data, quote=False))


def clean_html(raw):
    p = _Clean()
    p.feed(raw or "")
    p.close()
    out = "".join(p.out)
    out = re.sub(r"<(p|h2|h3|li|strong|b|em|i)>\s*</\1>", "", out)  # puste znaczniki
    out = out.strip()
    if out and not out.startswith("<"):
        out = f"<p>{out}</p>" if "<" not in out else out  # sam tekst bez akapitu
    return out


def slugify(text):
    text = unicodedata.normalize("NFKD", text.replace("ł", "l").replace("Ł", "L"))
    text = text.encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:80] or "wpis"


def load_posts():
    return _read_json(POSTS, [])


def _render_post(post):
    tpl = TEMPLATE.read_text(encoding="utf-8")
    url = f"{BASE_URL}/blog/{post['slug']}/"
    title = f"{post['title']} — Blog Nowoczesne Korepetycje"
    date = datetime.date.fromisoformat(post["date"])
    months = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia",
              "września", "października", "listopada", "grudnia"]
    ld = {"@context": "https://schema.org", "@type": "BlogPosting", "headline": post["title"],
          "description": post["description"], "datePublished": post["date"],
          "dateModified": post.get("updated", post["date"]), "mainEntityOfPage": url,
          "author": {"@type": "Organization", "name": "Nowoczesne Korepetycje"},
          "publisher": {"@type": "Organization", "name": "Nowoczesne Korepetycje"}}
    repl = {
        "{{TITLE}}": html.escape(title),
        "{{DESCRIPTION}}": html.escape(post["description"]),
        "{{URL}}": url,
        "{{H1}}": html.escape(post["title"]),
        "{{DATE_ISO}}": post["date"],
        "{{DATE}}": f"{date.day} {months[date.month - 1]} {date.year}",
        "{{BODY}}": post["body"],
        "{{JSONLD}}": json.dumps(ld, ensure_ascii=False).replace("</", "<\\/"),
    }
    for k, v in repl.items():
        tpl = tpl.replace(k, v)
    return tpl


def _render_list(posts):
    rows = []
    for p in sorted(posts, key=lambda x: x["date"], reverse=True):
        rows.append(
            f'                <a class="pricing-row" href="/blog/{p["slug"]}/">\n'
            f'                    <div><strong>{html.escape(p["title"])}</strong>'
            f'<span>{html.escape(p["description"])}</span></div>\n'
            f'                    <span aria-hidden="true" class="row-arrow">›</span>\n'
            f'                </a>')
    return "\n".join(rows)


def _update_index(posts):
    f = BLOG / "index.html"
    text = f.read_text(encoding="utf-8")
    a, b = text.index(LIST_START) + len(LIST_START), text.index(LIST_END)
    text = text[:a] + "\n" + _render_list(posts) + "\n                " + text[b:]
    f.write_text(text, encoding="utf-8")


def _update_sitemap(posts):
    f = ROOT / "sitemap.xml"
    if not f.exists():
        return
    text = f.read_text(encoding="utf-8")
    # usuwamy stare wpisy bloga (ale nie /blog/) i dopisujemy aktualne
    text = re.sub(r"  <url>\s*<loc>[^<]*/blog/[^<]+/</loc>.*?</url>\n", "", text, flags=re.S)
    items = "".join(
        f"  <url>\n    <loc>{BASE_URL}/blog/{p['slug']}/</loc>\n"
        f"    <lastmod>{p.get('updated', p['date'])}</lastmod>\n    <changefreq>monthly</changefreq>\n  </url>\n"
        for p in sorted(posts, key=lambda x: x["date"], reverse=True))
    text = text.replace("</urlset>", items + "</urlset>")
    f.write_text(text, encoding="utf-8")


def save_post(data):
    title = str(data.get("title") or "").strip()
    description = str(data.get("description") or "").strip()
    body = clean_html(str(data.get("body") or ""))
    if not title:
        raise ValueError("Wpisz tytuł wpisu.")
    if not body:
        raise ValueError("Wpis nie ma treści.")
    if not description:
        description = re.sub(r"<[^>]+>", " ", body)
        description = re.sub(r"\s+", " ", html.unescape(description)).strip()[:155]
    old_slug = str(data.get("old_slug") or "")
    slug = slugify(str(data.get("slug") or "") or title)
    with _lock:
        posts = load_posts()
        existing = next((p for p in posts if p["slug"] == old_slug), None) if old_slug else None
        if any(p["slug"] == slug and p is not existing for p in posts) or (
                not existing and (BLOG / slug).exists()):
            raise ValueError("Wpis o takim adresie już istnieje — zmień tytuł albo adres.")
        today = _now().date().isoformat()
        post = {"slug": slug, "title": title, "description": description, "body": body,
                "date": existing["date"] if existing else today}
        if existing:
            post["updated"] = today
            posts.remove(existing)
            if old_slug != slug:
                shutil.rmtree(BLOG / old_slug, ignore_errors=True)
        posts.append(post)
        (BLOG / slug).mkdir(exist_ok=True)
        (BLOG / slug / "index.html").write_text(_render_post(post), encoding="utf-8")
        _write_json(POSTS, posts)
        _update_index(posts)
        _update_sitemap(posts)
    return post


def delete_post(slug):
    with _lock:
        posts = load_posts()
        post = next((p for p in posts if p["slug"] == slug), None)
        if not post:
            raise ValueError("Nie ma takiego wpisu.")
        posts.remove(post)
        shutil.rmtree(BLOG / slug, ignore_errors=True)
        _write_json(POSTS, posts)
        _update_index(posts)
        _update_sitemap(posts)


# ---------------------------------------------------------------- pliki statyczne (lokalnie)
def _static(environ, start_response):
    rel = environ.get("PATH_INFO", "/")
    target = (ROOT / rel.lstrip("/")).resolve()
    if ROOT not in target.parents and target != ROOT:
        return _respond(start_response, 404, "Nie znaleziono", "text/plain; charset=utf-8")
    if target.is_dir():
        if not rel.endswith("/"):
            start_response("301 Moved Permanently", [("Location", rel + "/"), ("Content-Length", "0")])
            return [b""]
        target = target / "index.html"
    if not target.is_file() or target.name.startswith(".") or "data" in target.relative_to(ROOT).parts[:1]:
        page = (ROOT / "404.html").read_bytes()
        start_response("404 Not Found", [("Content-Type", "text/html; charset=utf-8"),
                                         ("Content-Length", str(len(page)))])
        return [page]
    ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
        ctype += "; charset=utf-8"
    data = target.read_bytes()
    start_response("200 OK", [("Content-Type", ctype), ("Content-Length", str(len(data))),
                              ("Cache-Control", "no-cache")])
    return [data]


# ---------------------------------------------------------------- router
def make_app(fallback=None):
    """fallback: aplikacja WSGI, która obsłuży resztę adresów (np. istniejąca /api/opinia).
    Bez niej reszta adresów to pliki statyczne z folderu strony."""
    rest = fallback or _static

    def app(environ, start_response):
        path = environ.get("PATH_INFO", "/")
        method = environ.get("REQUEST_METHOD", "GET")

        if path == "/api/visit":
            if method == "POST":
                try:
                    payload = json.loads(_body(environ, 2000) or b"{}")
                    if isinstance(payload, dict):
                        record_visit(environ, payload)
                except (ValueError, OSError):
                    pass
            return _respond(start_response, 204, b"")

        if path.startswith("/cms"):
            try:
                if path == "/cms/save" and method == "POST":
                    data = _body(environ)
                    json.loads(data)
                    (ROOT / "content.json").write_bytes(data)
                    return _respond(start_response, 200, {"ok": True})
                if path == "/cms/api/stats":
                    q = parse_qs(environ.get("QUERY_STRING", ""))
                    days = max(1, min(365, int((q.get("days") or ["30"])[0])))
                    return _respond(start_response, 200, stats(days))
                if path == "/cms/api/blog":
                    return _respond(start_response, 200, load_posts())
                if path == "/cms/api/blog/save" and method == "POST":
                    post = save_post(json.loads(_body(environ)))
                    return _respond(start_response, 200, {"ok": True, "post": post})
                if path == "/cms/api/blog/delete" and method == "POST":
                    delete_post(str(json.loads(_body(environ)).get("slug") or ""))
                    return _respond(start_response, 200, {"ok": True})
            except ValueError as e:
                return _respond(start_response, 400, {"ok": False, "error": str(e)})
            if path.startswith("/cms/api") or path == "/cms/save":
                return _respond(start_response, 404, {"ok": False, "error": "nie ma takiego adresu"})
            return _static(environ, start_response)  # pliki panelu (cms/index.html, cms.js…)

        return rest(environ, start_response)

    return app


application = make_app()

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""seo_inject.py — jednorazowo dokleja do <head> każdej publicznej strony:
  - <link rel="canonical">,
  - tagi Open Graph (og:title/description/image/url/type/site_name/locale),
  - na stronie głównej dodatkowo JSON-LD: EducationalOrganization + FAQPage.
  - do 404.html: <meta name="robots" content="noindex">.
Idempotentne: strony z canonical są pomijane. Uruchom w głównym katalogu strony:
    python narzedzia/seo_inject.py
"""
import html
import io
import os
import re
import sys

BASE = "https://www.nowoczesnekorepetycje.pl"
OG_IMAGE = BASE + "/assets/hero-poster.jpg"  # tymczasowo; docelowo /assets/og-image.jpg (1200x630 od grafika)
SKIP_DIRS = {"cms", "assets", "css", "js", "narzedzia", ".git"}


def esc(s):
    return html.escape(s, quote=True)


def pages():
    out = [("index.html", "/")]
    for d in sorted(os.listdir(".")):
        if d in SKIP_DIRS or not os.path.isdir(d):
            continue
        if os.path.exists(os.path.join(d, "index.html")):
            out.append((os.path.join(d, "index.html"), "/" + d + "/"))
    return out


def head_block(path, url):
    t = io.open(path, encoding="utf-8").read()
    title_m = re.search(r"<title>(.*?)</title>", t, re.S)
    desc_m = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', t, re.S)
    title = esc(title_m.group(1).strip()) if title_m else esc("Nowoczesne Korepetycje")
    desc = esc(desc_m.group(1).strip()) if desc_m else ""
    return (
        f'    <link rel="canonical" href="{BASE}{esc(url)}" />\n'
        f'    <meta property="og:type" content="website" />\n'
        f'    <meta property="og:site_name" content="Nowoczesne Korepetycje" />\n'
        f'    <meta property="og:locale" content="pl_PL" />\n'
        f'    <meta property="og:title" content="{title}" />\n'
        f'    <meta property="og:description" content="{desc}" />\n'
        f'    <meta property="og:image" content="{OG_IMAGE}" />\n'
        f'    <meta property="og:url" content="{BASE}{esc(url)}" />\n'
    )


def jsonld_home():
    t = io.open("index.html", encoding="utf-8").read()
    faq = []
    m = re.search(r'<div class="faq-list[^"]*">(.*?)</div>\s*</div>', t, re.S)
    if m:
        for q, a in re.findall(r"<summary>(.*?)<span[^>]*></span></summary>\s*<p[^>]*>(.*?)</p>", m.group(1), re.S):
            faq.append({"@type": "Question", "name": re.sub(r"<[^>]+>", "", q).strip(),
                        "acceptedAnswer": {"@type": "Answer", "text": re.sub(r"<[^>]+>", "", a).strip()}})
    org = {
        "@context": "https://schema.org",
        "@type": "EducationalOrganization",
        "name": "Nowoczesne Korepetycje",
        "url": BASE + "/",
        "logo": BASE + "/assets/brand-logo-full.png",
        "sameAs": [
            "https://www.facebook.com/profile.php?id=61593535120289",
            "https://www.instagram.com/nowoczesnekorepetycje/",
            "https://www.tiktok.com/@nowoczesnekorepetycje",
        ],
    }
    faqpage = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": faq}
    import json
    return '    <script type="application/ld+json">\n    ' + json.dumps(org, ensure_ascii=False) + "\n    </script>\n    <script type=\"application/ld+json\">\n    " + json.dumps(faqpage, ensure_ascii=False) + "\n    </script>\n"


def main():
    for path, url in pages():
        t = io.open(path, encoding="utf-8").read()
        if 'rel="canonical"' in t:
            print("pominięto (już ma canonical):", path)
            continue
        block = head_block(path, url)
        if path == "index.html":
            block += jsonld_home()
        assert "</head>" in t, path
        t = t.replace("</head>", block + "</head>", 1)
        io.open(path, "w", encoding="utf-8", newline="").write(t)
        print("OK:", path)
    # 404 — noindex
    p = "404.html"
    if os.path.exists(p):
        t = io.open(p, encoding="utf-8").read()
        if 'name="robots"' not in t:
            t = t.replace("</head>", '    <meta name="robots" content="noindex" />\n</head>', 1)
            io.open(p, "w", encoding="utf-8", newline="").write(t)
            print("OK:", p, "(noindex)")


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    main()

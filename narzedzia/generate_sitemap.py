#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""generate_sitemap.py — generuje sitemap.xml ze wszystkich publicznych podstron
(katalogi z index.html + strona główna). Uruchom w głównym katalogu strony po zmianach:
    python narzedzia/generate_sitemap.py
Data lastmod = data modyfikacji pliku index.html.
"""
import datetime
import io
import os

BASE = "https://www.nowoczesnekorepetycje.pl"
SKIP_DIRS = {"cms", "assets", "css", "js", "narzedzia", ".git"}


def main():
    os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    urls = [("/", "index.html")]
    for d in sorted(os.listdir(".")):
        if d in SKIP_DIRS or not os.path.isdir(d):
            continue
        f = os.path.join(d, "index.html")
        if os.path.exists(f):
            urls.append(("/" + d + "/", f))
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for url, f in urls:
        lastmod = datetime.datetime.fromtimestamp(os.path.getmtime(f)).date().isoformat()
        lines.append("  <url>")
        lines.append(f"    <loc>{BASE}{url}</loc>")
        lines.append(f"    <lastmod>{lastmod}</lastmod>")
        lines.append("    <changefreq>weekly</changefreq>")
        lines.append("  </url>")
    lines.append("</urlset>")
    io.open("sitemap.xml", "w", encoding="utf-8", newline="").write("\n".join(lines) + "\n")
    print(f"sitemap.xml: {len(urls)} adresów")


if __name__ == "__main__":
    main()

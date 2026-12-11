import re, glob
for f in glob.glob('**/*.html', recursive=True):
    if f.startswith('cms/'): continue
    s = open(f, encoding='utf-8').read(); o = s
    s = re.sub(r'<a[^>]*href="/hiszpanski/"[^>]*>[\s\S]*?</a>', '', s)
    s = re.sub(r'<option value="hiszpanski">[^<]*</option>\n?', '', s)
    if '<a href="/blog/">Blog</a>' not in s:
        s = re.sub(r'(<div class="nav-links"[\s\S]*?główna</a>)', r'\1<a href="/blog/">Blog</a>', s, count=1)
    s = s.replace('>pages.js?v=20261130', '>')
    lines = s.splitlines(True); out=[]; seen=set()
    for l in lines:
        st = l.strip()
        if 'rel="icon"' in st or 'apple-touch-icon' in st:
            if st in seen: continue
            seen.add(st)
        out.append(l)
    s = ''.join(out)
    if s != o:
        open(f, 'w', encoding='utf-8').write(s); print('poprawiono:', f)
sm = open('sitemap.xml', encoding='utf-8').read()
sm = re.sub(r'\s*<url>\s*<loc>[^<]*hiszpanski[^<]*</loc>.*?</url>', '', sm, flags=re.S)
open('sitemap.xml', 'w', encoding='utf-8').write(sm)
print('gotowe')
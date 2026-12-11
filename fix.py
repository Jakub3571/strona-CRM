import re, glob, json

# 1) Blog PRZED "Strona główna" (zamiana kolejności linków w nav)
for f in glob.glob('**/*.html', recursive=True):
    if f.startswith('cms/'): continue
    s = open(f, encoding='utf-8').read(); o = s
    s = re.sub(r'(<a[^>]*href="/">\\s*Strona\\s*główna\\s*</a>)(\\s*<a[^>]*href="/blog/"[^>]*>Blog</a>)',
               r'<a href="/blog/">Blog</a>\\1', s, count=1, flags=re.S)
    # dropdown: kanoniczna lista 15 przedmiotów
    SUB = ['matematyka','angielski','polski','niemiecki','biologia','chemia','fizyka','geografia',
           'informatyka','filozofia','historia','wos','francuski','przyroda','programowanie']
    NAMES = dict(zip(SUB, ['Matematyka','Język angielski','Język polski','Język niemiecki','Biologia','Chemia',
                           'Fizyka','Geografia','Informatyka','Filozofia','Historia','WOS','Język francuski',
                           'Przyroda','Programowanie']))
    panel = '<div class="dropdown-panel">' + ''.join(f'<a href="/{s}/">{NAMES[s]}</a>' for s in SUB) + '</div>'
    s = re.sub(r'<div class="dropdown-panel\">[\\s\\S]*?</div>', panel, s, count=1)
    if s != o:
        open(f, 'w', encoding='utf-8').write(s); print('nav:', f)

# 2) blog: PEŁNE nav (z Zajęcia) — kopiujemy z index.html całe nav
idx = open('index.html', encoding='utf-8').read()
nav_full = re.search(r'<div class="nav-links"[\\s\\S]*?</nav>', idx).group(0)
for f in glob.glob('blog/**/index.html', recursive=True):
    s = open(f, encoding='utf-8').read()
    s2 = re.sub(r'<div class="nav-links"[\\s\\S]*?</nav>', nav_full, s, count=1)
    if s2 != s:
        open(f, 'w', encoding='utf-8').write(s2); print('blog nav:', f)

# 3) content.json: obrazki historii + placeholdery dla nowych przedmiotów
c = json.load(open('content.json', encoding='utf-8'))
img = c['images']
img['media:historia:img-003'] = '/assets/subjects/historia-nauka-online.png'   # góra (hero)
img['media:historia:img-007'] = '/assets/subjects/historia-nauka.png'            # dół (przy cenie)
for sl in ('wos', 'francuski', 'przyroda', 'programowanie'):
    img[f'media:{sl}:img-003'] = '/assets/brand-logo-full.png'   # placeholder góra
    img[f'media:{sl}:img-007'] = '/assets/brand-symbol.png'      # placeholder dół
json.dump(c, open('content.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('content.json OK')
print('gotowe')
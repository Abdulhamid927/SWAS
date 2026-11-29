"""Builds the inner-page mockups from src/<page>.html: adds the head, menu, footer and scripts.
Run from docs/mockups:  python shared/build.py
In the page files, {{p:ID:W}} becomes a Pexels picture link (ID, width)
and {{i:name}} becomes shared/img/name.jpg."""
import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = {  # output folder: (source file, menu item, title)
    'home-v3': ('home.html', 'Home', 'SWAS: every pickup, on the record'),
    'about': ('about.html', 'About', 'About SWAS'),
    'how-it-works': ('how-it-works.html', 'How it works', 'How SWAS works'),
    'contact': ('contact.html', 'Contact', 'Contact SWAS'),
    'privacy': ('privacy.html', '', 'Privacy'),
    'not-found': ('not-found.html', '', 'Page not found'),
}
LINKS = [('Home', '../home-v3/index.html'), ('About', '../about/index.html'),
         ('How it works', '../how-it-works/index.html'), ('Contact', '../contact/index.html')]
parts = (ROOT / 'shared' / 'parts.txt').read_text(encoding='utf-8')
SVG, FOOTER = [x.strip() for x in parts.split('=====')]
# real links in the footer
for name, href in LINKS:
    FOOTER = FOOTER.replace(f'<a href="#">{name}</a>', f'<a href="{href}">{name}</a>')
FOOTER = FOOTER.replace('<a href="#">Privacy</a>', '<a href="../privacy/index.html">Privacy</a>')


def pic(m):
    i, w = m.group(1), m.group(2)
    return f'https://images.pexels.com/photos/{i}/pexels-photo-{i}.jpeg?auto=compress&cs=tinysrgb&w={w}'


def nav(active, dark):
    items = ''.join(f'<li><a{" class=on" if n == active else ""} href="{h}">{n}</a></li>' for n, h in LINKS)
    cls = 'topnav dark' if dark else 'topnav'
    return (f'<nav class="{cls}"><a class="logo" href="../home-v3/index.html"><svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="10" fill="#063B19"/><path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#fff"/><circle cx="21.5" cy="21.5" r="3" fill="#D34E15"/></svg><span class="wm"><b>SWAS</b><small>by Urbanice</small></span></a>'
            f'<ul>{items}</ul><div class="right"><a href="#">Log in</a><a class="btn btn-white" href="#">Register</a></div></nav>')


for out, (src, active, title) in PAGES.items():
    body = (ROOT / 'src' / src).read_text(encoding='utf-8')
    body = re.sub(r'\{\{p:(\d+):(\d+)\}\}', pic, body)
    body = re.sub(r'\{\{i:([a-z0-9-]+)\}\}', r'../shared/img/\1.jpg', body)  # our own AI pictures
    dark = '<!-- light-top -->' in body  # pages without a photo hero get a dark menu on white
    body = body.replace('{{nav}}', nav(active, dark))
    html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | SWAS mockup</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="icon" type="image/svg+xml" href="../shared/favicon.svg">
<link rel="stylesheet" href="../shared/site.css">
<link rel="stylesheet" href="../shared/inner.css">
<link rel="stylesheet" href="../shared/v2.css">
</head>
<body>
{SVG}
{body}
{FOOTER}
<script src="../shared/site.js"></script>
<script src="../shared/inner.js"></script>
<script src="../shared/v2.js"></script>
</body>
</html>
'''
    d = ROOT / out
    d.mkdir(exist_ok=True)
    (d / 'index.html').write_text(html, encoding='utf-8')
    print('built', out)

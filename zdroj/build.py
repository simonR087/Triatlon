#!/usr/bin/env python3
"""Build dist/index.html: one self-contained page (styles, scripts, font, icons and photos inlined)."""
import base64, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'dist', 'index.html')
CSS = ['style.css', 'fit.css']
JS = ['foods.js', 'gen.js', 'fitcore.js', 'fitui.js', 'qr.js', 'app.js', 'appicon.js']
# binary files referenced as @name in the page; replaced by their base64 text
ASSETS = ['favicon.png', 'apple-touch-icon.png', 'app-icon.png', 'monasans-latin.woff2', 'monasans-latin-ext.woff2']
PHOTOS = os.path.join(HERE, 'photos')


def read(name, mode='r'):
    with open(os.path.join(HERE, name), mode, **({} if 'b' in mode else {'encoding': 'utf-8'})) as f:
        return f.read()


def photos():
    """Photo list (photos/photos.json): file, alt text, author, licence, source page."""
    path = os.path.join(PHOTOS, 'photos.json')
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as f:
        listed = json.load(f)
    # a listed photo whose file is missing is skipped, so photos can be added or removed one by one
    missing = [p['file'] for p in listed if not os.path.exists(os.path.join(PHOTOS, p['file']))]
    if missing:
        print('photos skipped (file missing):', ', '.join(missing))
    return {p['id']: p for p in listed if p['file'] not in missing}


def esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def figure(p, cls='photo drift', extra_style=''):
    data = base64.b64encode(read(os.path.join('photos', p['file']), 'rb')).decode('ascii')
    style = f' style="{extra_style}"' if extra_style else ''
    return (f'<figure class="{cls}"{style}><img src="data:image/webp;base64,{data}" alt="{esc(p["alt"])}" '
            f'width="{p["w"]}" height="{p["h"]}" decoding="async"></figure>')


def lic_link(p):
    return f'<a href="{esc(p["license_url"])}" rel="noopener license" target="_blank">{esc(p["license"])}</a>' if p.get('license_url') else esc(p['license'])


def credit(p):
    # CC licences: author, source, licence (linked) and that the photo was cropped and scaled
    return (f'{esc(p["what"])}: <a href="{esc(p["page"])}" rel="noopener" target="_blank">{esc(p["author"])}</a>, {lic_link(p)}'
            + (', oříznuto a zmenšeno' if p.get('edited', True) else ''))


def made_credits(made, only):
    # generated pictures: one line per model and licence instead of repeating it under every name
    groups = {}
    for p in made:
        groups.setdefault((p['author'], p['page'], p['license'], p.get('license_url', '')), []).append(p)
    out = []
    for ps in groups.values():
        p = ps[0]
        who = ('Všechny obrázky jsou ilustrační, vygenerované' if only and len(groups) == 1
               else 'Ilustrační obrázky (' + ', '.join(esc(q['what']) for q in ps) + ') jsou vygenerované')
        out.append(f'{who} lokálně modelem <a href="{esc(p["page"])}" rel="noopener" target="_blank">{esc(p["author"])}</a> '
                   f'({lic_link(p)}). Nejsou to fotky ze skutečného závodu.')
    return out


def short_credit(p):
    # the line under a photo
    return 'Ilustrační obrázek, vygenerováno' if p.get('generated') else f'Foto: {p["author"]}, {p["license"]}'


def build():
    page = read('shell.html')
    font_note = ('/* Mona Sans – ' + read('OFL-MonaSans.txt').strip().replace('*/', '* /') + ' */\n')
    page = page.replace('/*@STYLE*/', font_note + ''.join(read(n) for n in CSS), 1)
    page = page.replace('/*@SCRIPT*/', ''.join(read(n) for n in JS), 1)
    page = page.replace('<!--@ICONS-->', read('icons.svg').strip(), 1)
    P = photos()
    # every photo is embedded once; the app copies it into the slots that use it (landing band, trio, tab heads)
    if P:
        page = page.replace('<!--@PHOTO-STORE-->', '<template id="photo-store">' + ''.join(
            f'<div data-photo="{esc(p["id"])}" data-cap="{esc(p.get("caption", p["what"]))}" data-credit="{esc(short_credit(p))}">'
            + figure(p, 'photo drift', p.get('style', '')) + '</div>' for p in P.values()) + '</template>', 1)
        real = [p for p in P.values() if not p.get('generated')]
        made = [p for p in P.values() if p.get('generated')]
        lines = (['Fotografie z Wikimedia Commons: ' + ' · '.join(credit(p) for p in real) + '.'] if real else []) + \
                made_credits(made, not real)
        page = page.replace('<!--@PHOTO-CREDITS-->', ''.join(f'<p>{x}</p>' for x in lines), 1)
    for n in ASSETS:
        page = page.replace('@' + n, base64.b64encode(read(n, 'rb')).decode('ascii'))
    return page


if __name__ == '__main__':
    html = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    print('dist/index.html', len(html.encode('utf-8')) // 1024, 'kB')

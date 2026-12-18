#!/usr/bin/env python3
"""Build dist/index.html: one self-contained page (styles, scripts, font, icons and photos inlined)."""
import base64, json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'dist', 'index.html')
CSS = ['style.css', 'fit.css']
JS = ['foods.js', 'gen.js', 'fitcore.js', 'fitui.js', 'app.js', 'appicon.js']
# binary files referenced as @name in the page; replaced by their base64 text
ASSETS = ['favicon.png', 'apple-touch-icon.png', 'app-icon.png', 'archivo.woff2']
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
        return {p['id']: p for p in json.load(f)}


def esc(s):
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def figure(p, cls='photo drift', extra_style=''):
    data = base64.b64encode(read(os.path.join('photos', p['file']), 'rb')).decode('ascii')
    style = f' style="{extra_style}"' if extra_style else ''
    return (f'<figure class="{cls}"{style}><img src="data:image/webp;base64,{data}" alt="{esc(p["alt"])}" '
            f'width="{p["w"]}" height="{p["h"]}" decoding="async"></figure>')


def credit(p):
    return f'{esc(p["what"])}: {esc(p["author"])}, <a href="{esc(p["page"])}" rel="noopener" target="_blank">{esc(p["license"])}</a>'


def build():
    page = read('shell.html')
    font_note = ('/* Archivo – ' + read('OFL-Archivo.txt').strip().replace('*/', '* /') + ' */\n')
    page = page.replace('/*@STYLE*/', font_note + ''.join(read(n) for n in CSS), 1)
    page = page.replace('/*@SCRIPT*/', ''.join(read(n) for n in JS), 1)
    page = page.replace('<!--@ICONS-->', read('icons.svg').strip(), 1)
    P = photos()
    # every photo is embedded once; the app copies it into the slots that use it (landing band, trio, tab heads)
    if P:
        page = page.replace('<!--@PHOTO-STORE-->', '<template id="photo-store">' + ''.join(
            f'<div data-photo="{esc(p["id"])}" data-cap="{esc(p.get("caption", p["what"]))}" data-credit="{esc(p["author"])}, {esc(p["license"])}">'
            + figure(p, 'photo drift', p.get('style', '')) + '</div>' for p in P.values()) + '</template>', 1)
        page = page.replace('<!--@PHOTO-CREDITS-->', '<p>Fotografie (Wikimedia Commons): ' + ' · '.join(credit(p) for p in P.values()) + '.</p>', 1)
    for n in ASSETS:
        page = page.replace('@' + n, base64.b64encode(read(n, 'rb')).decode('ascii'))
    return page


if __name__ == '__main__':
    html = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    print('dist/index.html', len(html.encode('utf-8')) // 1024, 'kB')

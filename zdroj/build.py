#!/usr/bin/env python3
"""Build dist/index.html: one self-contained page (styles, scripts, icons inlined)."""
import base64, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'dist', 'index.html')
CSS = ['style.css', 'fit.css']
JS = ['foods.js', 'gen.js', 'fitcore.js', 'fitui.js', 'app.js', 'appicon.js']
ICONS = ['favicon.png', 'apple-touch-icon.png', 'app-icon.png']


def read(name, mode='r'):
    with open(os.path.join(HERE, name), mode, **({} if 'b' in mode else {'encoding': 'utf-8'})) as f:
        return f.read()


def build():
    page = read('shell.html')
    page = page.replace('/*@STYLE*/', ''.join(read(n) for n in CSS), 1)
    page = page.replace('/*@SCRIPT*/', ''.join(read(n) for n in JS), 1)
    for n in ICONS:
        page = page.replace('@' + n, base64.b64encode(read(n, 'rb')).decode('ascii'))
    return page


if __name__ == '__main__':
    html = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='') as f:
        f.write(html)
    print('dist/index.html', len(html.encode('utf-8')) // 1024, 'kB')

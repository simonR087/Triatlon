# Check of the QR encoder (qr.js): versions 1-40 at levels L and M, half full and full, compared
# module by module with the "qrcode" library at the same mask, and read back with the zxing-cpp decoder
# (with the mask that qr.js picks itself).
#   pip install qrcode zxing-cpp pillow
#   python3 test-qr.py
import json
import os
import subprocess
import sys

import qrcode
import zxingcpp
from PIL import Image
from qrcode.util import MODE_8BIT_BYTE, QRData

HERE = os.path.dirname(os.path.abspath(__file__))
NODE = r"""
global.window = {}; require(process.argv[1]); const QR = window.QR;
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.';
let seed = 7; const rnd = (n) => { let t = ''; for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) % 2147483648; t += A[seed % A.length]; } return t; };
const grid = (q) => { const r = []; for (let y = 0; y < q.size; y++) { let s = ''; for (let x = 0; x < q.size; x++) s += q.dark(x, y) ? '1' : '0'; r.push(s); } return r; };
const out = [];
for (const ecl of ['L', 'M']) for (let v = 1; v <= 40; v++) {
  const cap = QR.capacity(v, ecl);
  for (const n of [Math.max(1, Math.floor(cap / 2)), cap]) {
    const text = rnd(n), mask = (v + n) % 8;
    const forced = QR.encode(text, { ecl, minVersion: v, maxVersion: v, mask });
    const auto = QR.encode(text, { ecl, minVersion: v, maxVersion: v });
    out.push({ text, v, ecl, mask, rows: forced && grid(forced), auto: auto && grid(auto), autoMask: auto && auto.mask });
  }
}
out.push({ smallest: QR.encode('TP2.abc'), over: QR.encode('x'.repeat(2954)) === null, max: QR.encode('x'.repeat(2953)).version });
console.log(JSON.stringify(out));
"""


def image(rows, scale=4, border=4):
    n = len(rows) + 2 * border
    im = Image.new('L', (n * scale, n * scale), 255)
    px = im.load()
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c == '1':
                for dy in range(scale):
                    for dx in range(scale):
                        px[(x + border) * scale + dx, (y + border) * scale + dy] = 0
    return im


def main():
    out = json.loads(subprocess.check_output(['node', '-e', NODE, os.path.join(HERE, 'qr.js')]))
    meta = out.pop()
    fails = []
    for o in out:
        name = f"version {o['v']}-{o['ecl']}, {len(o['text'])} bytes"
        if not o['rows'] or not o['auto']:
            fails.append(name + ': did not fit')
            continue
        q = qrcode.QRCode(version=o['v'], error_correction={'L': qrcode.constants.ERROR_CORRECT_L, 'M': qrcode.constants.ERROR_CORRECT_M}[o['ecl']], border=0, mask_pattern=o['mask'])
        q.add_data(QRData(o['text'].encode(), mode=MODE_8BIT_BYTE), optimize=0)
        q.make(fit=False)
        ref = [''.join('1' if c else '0' for c in row) for row in q.get_matrix()]
        if ref != o['rows']:
            fails.append(name + f": differs from the qrcode library (mask {o['mask']})")
        r = zxingcpp.read_barcodes(image(o['auto']))
        if not r or r[0].text != o['text']:
            fails.append(name + f": decoder could not read it (mask {o['autoMask']})")
    if not meta['over'] or meta['max'] != 40:
        fails.append('capacity limits are wrong')
    if fails:
        print(f'test-qr: {len(fails)} problem(s)\n - ' + '\n - '.join(fails[:40]))
        sys.exit(1)
    print(f'test-qr: OK ({len(out)} symbols, same as the qrcode library, all read back)')


main()

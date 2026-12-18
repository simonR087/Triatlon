# Triatlonový plán na míru – zdroj

Jedna statická stránka: dotazník → týdenní triatlonový plán, zóny, závod, úpravy, Jídlo, Fitting z videa.
Žádný server, žádné účty ani cookies, žádné AI za běhu. Vše se ukládá v `localStorage` prohlížeče.

## Původ tohoto zdroje

Původní složka `claude-code/triatlon/zdroj/` nebyla v tomto prostředí k dispozici.
Zdroj je proto **rekonstruovaný z buildu artefaktu z 15. 12. 2026** (SHA-256
`e6f21ddd0cb01096249bef8f653f93fae817c31380a8bd7284d250b75da1a034`). `build.py` z těchto souborů
složí bajt po bajtu stejný `dist/index.html`. Původní testy (`props.js`, `fit-props.js`,
`e2e-*.js`, `audit.js`) v buildu nebyly, takže tu chybí.

## Soubory

| soubor | obsah |
| --- | --- |
| `shell.html` | kostra stránky: hlavička, úvod, dotazník, kontejner aplikace, patička |
| `style.css`, `fit.css` | vzhled aplikace a záložky Fitting |
| `foods.js` | tabulka potravin pro záložku Jídlo |
| `gen.js` | generátor plánu (`window.TriGen`), čistý a deterministický |
| `fitcore.js` | výpočty pro fitting z videa (`window.FitCore`) |
| `fitui.js` | záložka Fitting |
| `app.js` | router, dotazník, zobrazení plánu, zóny, závod, úpravy, Jídlo |
| `appicon.js` | ikona pro nainstalovanou desktopovou aplikaci |
| `*.png` | favicon, ikona pro iOS, ikona aplikace |

## Build

```
python3 zdroj/build.py   # → dist/index.html
```

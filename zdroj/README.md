# Triatlonový plán na míru – zdroj

Jedna statická stránka: dotazník → týdenní triatlonový plán, zóny, závod, úpravy, Jídlo, Fitting z videa.
Žádný server, žádné účty ani cookies, žádné AI za běhu. Vše se ukládá v `localStorage` prohlížeče.

## Původ tohoto zdroje

Původní složka `claude-code/triatlon/zdroj/` nebyla v tomto prostředí k dispozici.
Zdroj je proto **rekonstruovaný z buildu artefaktu z 15. 12. 2026** (SHA-256
`e6f21ddd0cb01096249bef8f653f93fae817c31380a8bd7284d250b75da1a034`). Rekonstrukce je
v prvním commitu větve a z ní `build.py` složil bajt po bajtu stejný `dist/index.html`.
Původní testy (`props.js`, `fit-props.js`, `e2e-*.js`, `audit.js`) v buildu nebyly, takže tu
chybí. Testy níže jsou nové a jmenují se jinak, aby se s původními nepletly.

`gen.js`, `fitcore.js` a `foods.js` jsou beze změny (text je doslova obsažen v buildu z 15. 12.).

## Vzhled „Závodní listina“

Aplikace vypadá jako tréninkový deník nebo startovní listina: linky a sloupce místo karet,
velká úzká čísla, papír a inkoust.

- **Barvy** (`style.css`, začátek): papír `#F2EFE8`, inkoust `#1A1916`, jediný akcent je oranžová
  bójka `#FF6B2C` (dnešek, klíčový trénink, hlavní akce, intenzita Z1–Z5 jako jedna barva
  v pěti sytostech). Modrá „jezero“ `#1D6683` znamená jen „hotovo / v pořádku“. Disciplíny jsou
  tři odstíny inkoustu, ne tři barvy. Tmavý režim se řídí nastavením systému (`light-dark()`).
- **Písmo:** Archivo (SIL Open Font License 1.1, `OFL-Archivo.txt`), proměnná šířka 62–100 %,
  ořezané na latinku s češtinou (`archivo.woff2`, 59 kB). Build ho vloží do stránky, žádné CDN.
- **Ikony:** vlastní SVG sprite `icons.svg` (mřížka 24 px, tah 2 px), v kódu `ico('bike')`.
  Logo je časová osa závodu ze tří úseků, poslední oranžový.
- **Fotky:** pět skutečných fotografií s volnou licencí z Wikimedia Commons (CC BY-SA 3.0,
  CC BY 2.0, CC0) ve složce `photos/` jako WebP, oříznuté a zmenšené. Seznam
  `photos/photos.json` má u každé popis, autora, licenci, odkaz a ohnisko ořezu (`--fx`, `--fy`).
  Položka s `"generated": true` je vygenerovaný obrázek: pod ním stojí „Ilustrační obrázek,
  vygenerováno“ a v patičce je zvlášť mezi ilustracemi s názvem modelu a jeho licencí.
  Build každou vloží jednou a aplikace ji zkopíruje tam, kde je potřeba:

  | fotka | kde |
  | --- | --- |
  | `hero` – start plavání na jezeře | úvod pod ukázkovým týdnem, záložka Závod |
  | `swim`, `bike`, `run` | úvod, trojice 01–03 (jen když jsou všechny tři) |
  | `bike` | záložka Fitting |
  | `food` – ovesná kaše | záložka Jídlo |

  Velké fotky se pomalu přibližují (26 s), trojice se přiblíží při najetí myší. Při „omezit
  pohyb“ stojí, v tmavém režimu jsou lehce ztlumené. Autor a licence jsou u fotky i v patičce.
  Chybějící soubor build přeskočí, bez složky `photos/` stránka funguje bez fotek.

## Přesouvání tréninků

Pro lidi, kterým týden řídí práce. Generátor se nemění: přesuny jsou vrstva nad plánem
(`S.moves`, klíč = id tréninku, hodnota = nové datum), takže odškrtnuté tréninky a záznamy
jdou s tréninkem.

- **Jiný den** v detailu tréninku: 7 dnů týdne, doporučený den je oranžově, u přesunutého
  „Vrátit“.
- **Přeplánovat týden:** odškrtneš dny, kdy nemůžeš. Tréninky na ostatních dnech zůstanou,
  přesunou se jen ty z odškrtnutých dnů. Dlouhé a klíčové mají přednost (můžou odsunout lehký
  trénink), nejvýš dva vytrvalostní tréninky denně a dva náročné ne vedle sebe, když to jde. Co se
  nevejde, se označí jako vynechané (jde vrátit). Ve stejném okně jde **prohodit dva dny**.
- **Původní rozvrh** vrátí celý týden, **Úpravy → Přesunuté tréninky** ukáže všechny přesuny.
- Kalendář (.ics) má tréninky v nových dnech a záloha přesuny obsahuje. Nové vyplnění dotazníku přesuny zruší.

## Soubory

| soubor | obsah |
| --- | --- |
| `shell.html` | kostra stránky: hlavička, úvod, dotazník, kontejner aplikace, patička |
| `style.css`, `fit.css` | vzhled aplikace a záložky Fitting |
| `icons.svg` | sprite s ikonami a logem |
| `archivo.woff2`, `OFL-Archivo.txt` | písmo a jeho licence |
| `photos/` | fotky (WebP) a `photos.json` s autory a licencemi |
| `foods.js` | tabulka potravin pro záložku Jídlo |
| `gen.js` | generátor plánu (`window.TriGen`), čistý a deterministický |
| `fitcore.js` | výpočty pro fitting z videa (`window.FitCore`) |
| `fitui.js` | záložka Fitting |
| `app.js` | router, dotazník, zobrazení plánu, přesuny, zóny, závod, úpravy, Jídlo |
| `appicon.js` | ikona pro nainstalovanou desktopovou aplikaci |
| `*.png` | favicon, ikona pro iOS, ikona aplikace (z loga) |
| `test-gen.js`, `test-gen.snapshot.json` | generátor dává stejné plány jako 15. 12. (160 profilů) + invarianty |
| `testlib.js` | společné pomocné funkce testů v prohlížeči |
| `e2e-redesign.js` | všechny obrazovky: světlý/tmavý režim, mobil/desktop, kontrast, ikony, dialogy, fotky (načtení, popis, licence, pohyb) |
| `e2e-moves.js` | přesun, přeplánování, prohození, vrácení, kalendář, uložení |

## Build a testy

```
python3 zdroj/build.py      # → dist/index.html
node zdroj/test-gen.js      # generátor beze změny
node zdroj/e2e-redesign.js  # potřebuje Playwright s Chromiem
node zdroj/e2e-moves.js
```

Testy v prohlížeči otevírají `dist/index.html` přímo ze souboru (nebo `BASE_URL=...`)
a mají pevné „dnes“ (18. 12. 2026), aby plán vycházel pokaždé stejně.

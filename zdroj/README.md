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

## Vzhled „Fotofiniš“

Aplikace vypadá jako závodní fotografie a výsledková tabule: velké fotky ze závodu, tmavý
panel s odpočtem, široká tučná kurzíva a jediná signální barva.

- **Rozložení:** na počítači tmavý boční panel (logo, odpočet do závodu nebo do konce bloku,
  záložky, „Upravit odpovědi“). Na telefonu horní lišta s odpočtem a dolní lišta se čtyřmi
  záložkami (Týden, Celý plán, Zóny, Jídlo); Závod, Fitting, Úpravy, dotazník a úvod jsou pod
  **Více**. Bez plánu jsou v liště Jídlo a Fitting.
- **Barvy** (`style.css`, začátek): papír `#F3F4F0`, inkoust `#0D0F10`, tmavý režim `#0B0C0D`.
  Jediný akcent je signální žlutozelená `#D7FF3A` (hlavní tlačítka, dnešek, klíčový trénink,
  odpočet). Modrá „jezero“ `#0A69A0` znamená hotovo. Disciplíny jsou tři odstíny modré (voda →
  noc), zóny Z1–Z5 jedna modrá škála. Tmavý režim se řídí systémem (`light-dark()`).
- **Písmo:** Mona Sans (SIL Open Font License 1.1, `OFL-MonaSans.txt`), proměnná šířka 100–125 %
  a váha 400–850. Nadpisy a čísla jsou široká tučná kurzíva. Ořezané na latinku s češtinou ve
  dvou souborech (`monasans-latin.woff2` 49 kB, `monasans-latin-ext.woff2` 7 kB), build je vloží
  do stránky, žádné CDN.
- **Tlačítka a okna:** tlačítka mají zkosenou plochu (`.btn::before`), ikonová tlačítka jsou
  kulatá. Detail tréninku, přeplánování a „Více“ se otevírají jako panel zprava (počítač) nebo
  list zespodu (telefon), potvrzení smazání jako malé okno uprostřed.
- **Obrazovky:** Týden je na širokém displeji sedm sloupců, na telefonu seznam; dnešek je blok
  přes fotku disciplíny. Zóny mají pro každý sport řádek s fotkou, tabulkou a testem. Závod
  ukazuje odhad času přes fotku z cíle. Úpravy jsou ve skupinách Výpadek / Přesuny a změny /
  Plán a data.
- **Ikony:** vlastní SVG sprite `icons.svg` (mřížka 24 px, tah 2 px), v kódu `ico('bike')`.
  Logo jsou tři šikmé pruhy, poslední signální; z něj jsou i favicon a ikony aplikace.
- **Obrázky:** ve složce `photos/` jako WebP, seznam `photos/photos.json` má u každého popis,
  autora nebo model, licenci a ohnisko ořezu (`--fx`, `--fy`). Položka s `"generated": true` je
  vygenerovaný obrázek: pod ním stojí „Ilustrační obrázek, vygenerováno“ a patička má pro každý
  model jeden řádek s jeho názvem a licencí (skutečná fotka má v patičce autora a licenci zvlášť).
  Build každý vloží jednou a aplikace ho zkopíruje tam, kde je potřeba:

  | obrázek | kde |
  | --- | --- |
  | `hero` – hromadný start do jezera za svítání | úvod (hlavní fotka), dotazník krok 1 |
  | `swim` – plavec v neonové čepici na jezeře | úvod (trojice 01), Zóny, dnešek a detail plavání, dotazník krok 2 |
  | `bike` – časovka podél diváků | úvod (trojice 02), Celý plán, dnešek a detail kola |
  | `aero` – detail jezdce v aero pozici | Fitting, Zóny (kolo), dotazník krok 3, brick |
  | `run` – běh podél diváků | úvod (trojice 03), Zóny (běh), dnešek a detail běhu, dotazník krok 5 |
  | `aid` – občerstvovačka | Jídlo |
  | `finish` – radost v cíli | úvod (pás nad otázkami), Závod, dotazník krok 4 |

  Když některý chybí, použije se příbuzný (např. `bike` místo `aero`). Všechny jsou vygenerované
  lokálně modelem RealVisXL V5.0 (licence CreativeML OpenRAIL++-M), bez skutečných lidí a značek:
  vymyšlené „nápisy“ na dresech, čepici, kšiltovce, zábradlí a rámech jsou vyretušované nebo
  přemalované, číslo 214 na startovce v cíli je dopsané písmem Mona Sans. Mají stejné barevné
  doladění, zrno a vinětaci, aby působily jako jedna série. Pás „Do cíle…“ má na širokém displeji
  nadpis na tmavé ploše vlevo a fotku vpravo, aby text nezakrýval obličej.

  Velké fotky se pomalu přibližují, trojice se přiblíží při najetí myší. Při „omezit pohyb“
  stojí, v tmavém režimu jsou lehce ztlumené. Chybějící soubor build přeskočí a místo fotky je
  obyčejný nadpis.

## Přesouvání tréninků

Pro lidi, kterým týden řídí práce. Generátor se nemění: přesuny jsou vrstva nad plánem
(`S.moves`, klíč = id tréninku, hodnota = nové datum), takže odškrtnuté tréninky a záznamy
jdou s tréninkem.

- **Jiný den** v detailu tréninku: 7 dnů týdne, doporučený den je zvýrazněný, u přesunutého
  „Vrátit“.
- **Přeplánovat týden:** odškrtneš dny, kdy nemůžeš. Tréninky na ostatních dnech zůstanou,
  přesunou se jen ty z odškrtnutých dnů. Dlouhé a klíčové mají přednost (můžou odsunout lehký
  trénink), nejvýš dva vytrvalostní tréninky denně a dva náročné ne vedle sebe, když to jde. Co se
  nevejde, se označí jako vynechané (jde vrátit). Ve stejném okně jde **prohodit dva dny**.
- **Původní rozvrh** vrátí celý týden, **Úpravy → Přesunuté tréninky** ukáže všechny přesuny.
- Kalendář (.ics) má tréninky v nových dnech a přenos dat přesuny obsahuje. Nové vyplnění dotazníku přesuny zruší.

## Přenos na jiné zařízení (bez účtu)

Žádný server ani přihlášení: data jdou z prohlížeče do prohlížeče a přenáší je uživatel sám.

- **Co se přenáší:** plán s odškrtnutými tréninky a přesuny (`tp:v1`), Jídlo (`tp:jidlo:v1`) a
  Fitting (`tp:fit:v1`) v jednom balíku `{ app: 'triatlonovy-plan', v: 2, plan, food, fit }`.
  Načtení přijme i starší zálohy `{ v: 1, plan, food }`.
- **Kód:** JSON zabalený `CompressionStream('deflate-raw')` v base64url s předponou `TP2.`
  (bez komprese `TP2J.`). Jde kopírovat, sdílet (`navigator.share`) a vložit, i rozdělený na řádky.
- **Soubor:** `triatlonovy-plan-RRRR-MM-DD.json`, na druhém zařízení „Vybrat soubor“.
- **QR kód:** vlastní kodér v `qr.js` (byte mode, úroveň M, nebo L když M nestačí, verze 1–40).
  Když se všechno nevejde, QR vynechá jídelníček, pak i fitting, a okno řekne, co v něm chybí.
  Načtení z QR bez jídla jídelníček na druhém zařízení nechá být.
- **Odkaz:** jen když aplikace běží na webové adrese (http/https, ne v rámu). Kód je v části
  `#prenos=…`, kterou prohlížeč na server neposílá. Po otevření se z adresy hned smaže.
- **Načtení** se vždy zeptá a ukáže, co přijde a co přepíše.
- **Kde:** Úpravy → Přenos a záloha, boční panel, „Více“ na mobilu a na úvodní stránce
  „Plán z jiného zařízení? Načti ho sem“.
- **Připomínka** v Týdnu („Data máš jen v tomhle prohlížeči“): po 3 hotových trénincích bez zálohy,
  pak po dalších 8 nebo po 30 dnech. „Teď ne“ ji schová na 14 dní (`tp:sync:v1`).

## Soubory

| soubor | obsah |
| --- | --- |
| `shell.html` | kostra stránky: hlavička, úvod, dotazník, kontejner aplikace, patička |
| `style.css`, `fit.css` | vzhled aplikace a záložky Fitting |
| `icons.svg` | sprite s ikonami a logem |
| `monasans-latin.woff2`, `monasans-latin-ext.woff2`, `OFL-MonaSans.txt` | písmo a jeho licence |
| `photos/` | fotky (WebP) a `photos.json` s autory a licencemi |
| `foods.js` | tabulka potravin pro záložku Jídlo |
| `gen.js` | generátor plánu (`window.TriGen`), čistý a deterministický |
| `fitcore.js` | výpočty pro fitting z videa (`window.FitCore`) |
| `fitui.js` | záložka Fitting |
| `qr.js` | kodér QR kódů pro přenos (`window.QR`), bez knihoven |
| `app.js` | router, dotazník, zobrazení plánu, přesuny, zóny, závod, úpravy, přenos dat, Jídlo |
| `appicon.js` | ikona pro nainstalovanou desktopovou aplikaci |
| `*.png` | favicon, ikona pro iOS, ikona aplikace (z loga) |
| `test-gen.js`, `test-gen.snapshot.json` | generátor dává stejné plány jako 15. 12. (160 profilů) + invarianty |
| `testlib.js` | společné pomocné funkce testů v prohlížeči |
| `e2e-redesign.js` | všechny obrazovky: světlý/tmavý režim, mobil/desktop, kontrast (i zkosených tlačítek), ikony, navigace (boční panel, dolní lišta, „Více“), dialogy, fotky (načtení, popis, licence, pohyb) |
| `e2e-moves.js` | přesun, přeplánování, prohození, vrácení, kalendář, uložení |
| `e2e-time.js` | časy na mobilu: číslice bez dvojtečky dají `7:20` / `1:49:30`, pole otevírají číselnou klávesnici |
| `e2e-transfer.js` | přenos: připomínka, kód, soubor, odkaz na webové adrese, stará záloha, chybný kód, velký jídelníček mimo QR; QR čte skutečná čtečka (zxing-cpp), když je k dispozici |
| `test-qr.py` | `qr.js` ve všech verzích 1–40 (L, M) se shoduje s knihovnou `qrcode` a čtečka ho přečte |

## Build a testy

```
python3 zdroj/build.py      # → dist/index.html
node zdroj/test-gen.js      # generátor beze změny
node zdroj/e2e-redesign.js  # potřebuje Playwright s Chromiem
node zdroj/e2e-time.js
node zdroj/e2e-moves.js
node zdroj/e2e-transfer.js  # PYTHON=… s balíčky zxing-cpp a pillow navíc přečte QR kódy
python3 zdroj/test-qr.py    # pip install qrcode zxing-cpp pillow
```

Testy v prohlížeči otevírají `dist/index.html` přímo ze souboru (nebo `BASE_URL=...`)
a mají pevné „dnes“ (18. 12. 2026), aby plán vycházel pokaždé stejně.

# Code-Audit tiny maps, 12. Dezember 2026

Reiner Lese-Audit. Es wurde kein Quellcode, kein HTML, CSS, JS und keine Datendatei geändert oder gelöscht;
diese Datei ist die einzige neue Datei. Der Bericht schliesst an `docs/review-2026-12.md` an und meldet dort
bereits erledigte Punkte nicht noch einmal.

## 0. Stand, Methode, Grenzen

| | |
|---|---|
| Geprüfter Stand | Commit `a6bb933e` (main) plus Arbeitsbaum mit Deploy-Stempel `20261212131421` |
| Abweichung vom Commit | 8 Dateien in `site/`, je 47 Zeilen rein und raus, nur Stempel und Hashes (`git diff --stat HEAD -- site/`) |
| Zeilennummern | beziehen sich auf den Arbeitsbaum von 13:39 bis 13:55 Uhr |
| Suchkorpus | `git ls-files` (5.145 Dateien) plus die 12 unversionierten Einträge; nie rekursiv über das Verzeichnis |
| Ausgeschlossen aus der Suche | `.claude/worktrees` (158 Vollkopien), erzeugte Seiten `site/*.html`, `site/c`, `site/m`, `site/p`, `site/orte`, `site/en`, `site/app`, `apps/ios/Web`, `build/` |
| Fremdcode (nur Grösse, keine Toter-Code-Analyse) | `site/maplibre-gl.mjs`, `site/maplibre-gl-worker.mjs`, `site/polygon-clipping.min.js`, `site/tts/` |

Werkzeuge:

- **JS/MJS**: ESTree-Parser (`parseAst` aus rolldown, gelesen aus `~/Work/vienna-sandbox/node_modules`) über 139
  Dateien. Drei Durchläufe: nie gelesene Deklarationen, vom Top-Level nicht erreichbare Funktionen, Exporte ohne
  Fundstelle ausserhalb der eigenen Datei (Wortgrenzen-Suche, erfasst auch `m.name`).
- **CSS**: eigener Regel-Zerleger (Kommentare entfernt, `@media`-Kontext mitgeführt), Klassen und IDs als ganze
  Tokens gegen alle JS-, MJS-, HTML-, PY- und SVG-Dateien; 53 dynamische Präfixe (`"is-" + x`, `` `look-${x}` ``)
  vorab extrahiert.
- **i18n**: Schlüssel des Objekts `EN` aus `site/i18n.js` per AST, Suche als Literal in 148 Code-Dateien, mit
  aufgelösten JS-Escapes, HTML-Entities und normalisierten Leerräumen.
- **Assets**: Basename und Stamm gegen den Code, musterweise geladene Ordner über ihren Lader nachvollzogen;
  Duplikate über die Blob-Hashes von `git ls-files -s`.
- **Skripte**: Fundstellen in `scripts/deploy.sh`, Workflows, systemd-Units, Code, Docs getrennt gezählt.
- **Git**: `git worktree list --porcelain`, `merge-base --is-ancestor`, `status --porcelain` je Worktree, alles mit
  `--no-optional-locks`. Kein `fetch`, `prune`, `gc`.

Grenzen, die für die Einstufung zählen:

- **Nichts wurde ausgeführt** ausser `node --check`. Tests, Build, Deploy, Server und Browser liefen nicht.
  Alle Aussagen zu Performance sind statische Analyse, keine Messung.
- Verweise, die erst zur Laufzeit aus Daten entstehen (OSM-Tags, Antworten der Relays, die Rechtsseiten ausserhalb
  des Repos), sieht die Suche nicht. Solche Funde sind höchstens MEDIUM.
- Tests ausserhalb des Repos (`~/Work/vienna-sandbox`) wurden nur stichprobenweise für zehn Test-Hooks geprüft.
- `site/tts/` (109 MB, 295 Dateien) und `relay/geocoder/` (Rust) wurden nur nach Grösse und Verweisen betrachtet.
- Lokal ausgeschlossen über `.git/info/exclude` und deshalb nicht im Suchkorpus: `.claude/`, `.mcp.json`,
  `site/impressum.html`, `site/datenschutz.html`, `site/legal.html`, `site/privacy.html`, `site/legal.css` (die
  Rechtsseiten dieser Instanz). Für die zwei CSS-Klassen der Rechtstexte wurden die vorhandenen Seiten gesondert
  durchsucht.
- Pfadkorrektur zum Auftrag: die Desktop-App liegt unter `desktop/`, nicht `apps/desktop/`. `apps/android/` war
  nicht genannt und ist mitgeprüft.

Einstufung: **HIGH** = 0 Fundstellen in Code, HTML, dynamischen Mustern und Skripten. **MEDIUM** = wahrscheinlich
tot, dynamische Verwendung oder Nutzer ausserhalb des Repos nicht ausschliessbar. **LOW** = Zusammenlegung oder
Umbau, nichts Totes.

## 1. Kurzfassung

| # | Befund | Einsparung oder Nutzen | Konfidenz |
|---|---|---|---|
| 1 | 158 Worktrees in `.claude/worktrees`, 157 davon in main enthalten | 39 GB Platte | HIGH (Zählung), Löschen ist Entscheidung des Besitzers |
| 2 | `.git`: 72.449 lose Objekte, 1,04 GiB; gepackt nur 79,3 MiB | rund 1 GB durch `git gc` (Schätzung, nicht ausgeführt) | MEDIUM |
| 3 | 34 Texte, die kein Code mehr zeigt | 2.589 B in `site/i18n.js`, 129.225 B über 51 Sprachdateien | HIGH für 31, MEDIUM für 3 |
| 4 | `site/app.js` ist seit dem Ausgangsstand von `docs/review-2026-12.md` (Commits vom 7. Dezember) von 726.048 B auf 1.034.088 B gewachsen (10.628 auf 15.124 Zeilen) | Brotli 191.320 auf 265.710 B; grösster Hebel für den Erststart | HIGH (Zahlen) |
| 5 | 11 CSS-Klassen ohne jede Fundstelle | rund 1,8 KB in `site/app.css` | HIGH |
| 6 | Werbe-Feature der Trams stillgelegt (`ADS = []`), Code, Texte, CSS und Skript liegen noch | rund 90 Zeilen in `site/vehicles.mjs` (Schätzung) plus Reste | MEDIUM |
| 7 | Fünf nachgeladene Stylesheets ohne Cache-Regel in `site/_headers` | Revalidierung bei jedem Öffnen der Panels | MEDIUM (nicht live geprüft) |
| 8 | 44 Testskripte, keines läuft in der CI, kein gemeinsamer Aufruf | Wartungsrisiko | HIGH |
| 9 | Route `/api/fahrzeug` ohne Aufrufer in Seite und Apps | 23 Zeilen in `worker.js` | MEDIUM |
| 10 | Echter toter JS-Code ist klein: 2 unerreichbare Funktionen, 6 nie gelesene Namen, 6 ungenutzte Exporte | unter 2 KB | HIGH bis MEDIUM |

Das Bild deckt sich mit der Durchsicht von Anfang Dezember: Der Code trägt wenig totes Gewicht. Die grossen Posten
sind Plattenplatz in Git, die Grösse und das Wachstum von `app.js` und Texte, die mit jeder Sprache 51-fach wiegen.

## 2. Frontend JS/MJS

### 2.1 Grössen

| Datei | Zeilen | Roh (B) | gzip -9 (B) | Brotli 11 (B) |
|---|---|---|---|---|
| `site/maplibre-gl.mjs` (Fremdcode) | 896 | 1.124.871 | 302.324 | 249.555 |
| `site/app.js` | 15.124 | 1.034.088 | 343.761 | 265.710 |
| `site/maplibre-gl-worker.mjs` (Fremdcode) | | 524.310 | 150.375 | 124.820 |
| `site/vehicles.mjs` | 3.712 | 264.774 | 85.449 | 72.752 |
| `site/aircraft.mjs` | 2.489 | 178.062 | 61.581 | 53.069 |
| `site/aircraft-shapes.mjs` | 1.802 | 177.190 | 57.776 | 48.675 |
| `site/cab-decks.mjs` | 1.323 | 119.108 | 35.863 | 30.727 |
| `site/trains.mjs` | 1.107 | 118.642 | 31.179 | 26.247 |
| `site/i18n.js` | 356 | 81.903 | 30.001 | 25.896 |
| `site/sheet.mjs` | 491 | 32.744 | 10.749 | 9.492 |
| `site/icons.js` | | 17.395 | 5.655 | 4.990 |
| `site/sw.js` | 225 | 16.622 | 6.090 | 5.310 |
| `site/boot.js` | 144 | 11.479 | 4.711 | 3.985 |
| `site/index.html` | | 66.586 | 15.343 | 13.418 |

Eigener JS-Code in `site/` ohne Fremdcode: 3.678.327 B. Alle Stylesheets in `site/`: 329.499 B.

Startkette (statisch gelesen): `index.html` lädt `app.css`, `sheet.css` und `boot.js`; `boot.js` importiert
`app.js`; `app.js` importiert statisch `maplibre-gl.mjs`, `i18n.js`, `icons.js`, `sheet.mjs`. Vor der ersten
Karte gehen damit rund 560 KB Brotli an Skript über die Leitung. `app.js` lädt weitere Module erst bei Bedarf
(`import()` an 51 Stellen), das Nachladen ist also schon breit angelegt.

### 2.2 Toter und unerreichbarer Code

| Fundstelle | Was | Grösse | Konfidenz | Beleg |
|---|---|---|---|---|
| `site/boden.mjs:795-799` | Funktion `grain()` | 258 B | HIGH | 0 Lesestellen in der Datei, nicht exportiert, vom Top-Level nicht erreichbar |
| `worker.js:585` | `busyOr` | 82 B | HIGH | wie oben |
| `site/events.mjs:32` | Konstante `NEAR_OPEN = 180` | | HIGH | 0 Lesestellen |
| `site/near.mjs:29` | `LISTED`, ein `Set`, das beim Laden gebaut und nie gelesen wird | | HIGH | 0 Lesestellen; kostet beim Modulstart einen `flatMap` |
| `site/vehicles.mjs:3543` | `AD_SHARE = 0` | | HIGH | 0 Lesestellen, gehört zu 2.4 |
| `apps/ios/Tests/bridge.mjs:77` | `sent` | | HIGH | 0 Lesestellen |
| `site/vehicles.mjs:2900` | `U_MID` | | MEDIUM | als Name ungenutzt; das Anlegen registriert eine Form (in `docs/review-2026-12.md` bewusst belassen) |
| `relay/air.mjs:2088`, `:2096` | `_d`, `_l`, `_r`, `_t`, `_x`, `_le` | | LOW | Platzhalter einer Destrukturierung, benennen Spalten |

Gesamtumfang des vom Top-Level nicht erreichbaren Codes in 139 Dateien: 340 B. In `site/app.js` selbst fand keiner
der drei Durchläufe eine tote Deklaration.

Nicht gefunden: auskommentierte Codeblöcke (Heuristik über alle `site/*.js`, `site/*.mjs`, `worker.js`,
`relay/*.mjs`, `local/serve.mjs`: 1 Treffer, ein erklärender Kommentar in `site/aircraft.mjs:1212`), `TODO`,
`FIXME`, `HACK`, `XXX` (0 Treffer), `debugger` (0), `console.log` in `app.js` (0).

### 2.3 Exporte

127 Exporte haben keine Fundstelle in anderem Produktivcode. Aufgeteilt (von Hand aus der Werkzeugliste gezählt):

| Gruppe | Anzahl | Bewertung |
|---|---|---|
| nur von `scripts/` (Tests, Werkzeuge, Entwicklerseiten) benutzt | 55 | lebendig, bleiben |
| nur in der eigenen Datei benutzt, `export` überflüssig | 66 | LOW, kostet nichts; Beispiele: `site/cabin.mjs:38-215` (8 Namen), `site/departure.mjs:20-82` (6), `relay/air.mjs:87-542` (7) |
| nirgends benutzt | 6 | siehe Tabelle |

| Fundstelle | Export | Konfidenz |
|---|---|---|
| `site/stile.mjs:263` | `STILE_IDS` | HIGH |
| `site/voice-command.mjs:13` | `PIN` (SVG-Text) | HIGH |
| `site/voice-command.mjs:74` | `kindLabels` | HIGH |
| `site/live-at.mjs:347` | `_test` | MEDIUM, Test-Zugang ohne Test im Repo |
| `site/near.mjs:393` | `_rows` | MEDIUM, wie oben |
| `site/boden.mjs:1380` | `swatches` | MEDIUM, der Kommentar nennt einen Nutzer ausserhalb des Repos (bekannt) |

### 2.4 Stillgelegtes Feature: Werbung auf den Trams

`site/vehicles.mjs:3542` setzt `export const ADS = [];`, Zeile 3543 `AD_SHARE = 0`. Der Ordner `site/ads/`
existiert nicht. Damit läuft nichts von dem, was dazugehört:

| Rest | Fundstelle |
|---|---|
| Laden und Textur der Bilder | `site/vehicles.mjs:1290-1340` |
| Formen `AD_PANEL`, `AD_BAND` | `site/vehicles.mjs:2956-2990`, Schleife in `:3685` |
| Test-Hook `__vehAdTex` | `site/vehicles.mjs:1337` |
| zwei Texte ("Werbung auf dieser Bim: {name} ...", "Auf dieser Bim fährt {name} mit ...") | `site/i18n.js:74` |
| CSS `.veh-ad` | `site/app.css:2061` |
| Atlas-Skript | `scripts/ads_atlas.py` (3.231 B) |
| Regel `ads/src` | `site/.assetsignore` |

Konfidenz MEDIUM: Das sieht nach bewusst geparkt aus (ein Easter Egg), nicht nach vergessen. Entscheidung nötig:
wieder füllen oder mit allen sieben Resten entfernen.

### 2.5 Test-Hooks

52 Zugänge der Form `window.__name` hinter `?test` (17 Abfragen `has("test")` allein in `app.js`, weitere in
`boot.js`, `sw.js`, `sheet.mjs`, `vehicles.mjs`, `aircraft.mjs`, `runway-lights.mjs`). 25 davon nennt kein Skript,
keine App und kein Doc im Repo:

`__airApts`, `__airStats`, `__cab`, `__cabRoom`, `__ck3ck`, `__ck3info`, `__exploredPoster`, `__flyState`,
`__followFit`, `__followLose`, `__island`, `__lastGo`, `__nowMsOff`, `__railsNear`, `__ride`, `__shared`,
`__sheetLast`, `__sideRoom`, `__trainHooks`, `__tvUnderlayReady`, `__vehCamera`, `__vehCourse`, `__vehLane`,
`__vehSmoothDev`, `__vehSpaced`.

Stichprobe von zehn dieser Namen in `~/Work/vienna-sandbox` (ohne `node_modules`): einer gefunden (`__island`),
neun nicht. Konfidenz MEDIUM. Die Abfrage `new URLSearchParams(location.search).has("test")` steht 17-mal
ausgeschrieben in `app.js`; eine Konstante (wie `TEST_SIDE`, `CK3_TEST` es schon tun) wäre eine LOW-Vereinfachung.

### 2.6 Doppelte Helfer

45 Gruppen wortgleicher Funktionen (nach Entfernen von Kommentaren und Leerraum, ab 50 Zeichen), zusammen rund
14.255 B Wiederholung. Die grössten:

| Helfer | Länge | Fundstellen | Bewertung |
|---|---|---|---|
| `program()` (WebGL-Programm) | 715 | `site/cabs.mjs:102`, `site/cockpit3d.mjs:154` | LOW, bekannt |
| `tex()` | 656 | `site/cabs.mjs:755`, `site/cockpit3d.mjs:375` | LOW |
| `sunAt()` | 576 | `site/cabs.mjs:21`, `site/cockpit3d.mjs:61` | LOW, bekannt |
| `el()` (DOM-Element bauen) | 117 | 12 Dateien: `app.js:4895`, `charging.mjs:26`, `events.mjs:48`, `explored.mjs:123`, `legal-sheet.mjs:43`, `live-at.mjs:39`, `near.mjs:39`, `neu.mjs:19`, `offline.mjs:21`, `quellen.mjs:15`, `report.mjs:38`, `voice-command.mjs:89` | LOW; könnte über den `ctx` von `setup()` gereicht werden |
| `sh()` (Shader übersetzen) | 178 | `aircraft-lights.mjs:427`, `aircraft.mjs:2466`, `runway-lights.mjs:291`, `signals.mjs:197`, `vehicles.mjs:3696` | LOW |
| `match()` (Sprache wählen) | 406 | `site/i18n.js:14`, `site/move.js:98` | LOW, `move.js` lädt bewusst allein |
| `keep`, `restore`, `vis`, `shown`, `over`, `keyed`, `tell`, `put`, `fade` | 56 bis 282 | `site/miniatur.mjs:635-882`, `site/realistisch.mjs:580-833` | MEDIUM: neun gemeinsame Helfer zweier Kartenlooks, ein gemeinsames Modul lohnt |
| `inRing()` | 194 | `app.js:2276`, `live-at.mjs:95`; weitere Varianten in `boden.mjs`, `explored.mjs`, `landmarks.mjs`, `voice-search.mjs` (6 Dateien, 6 Varianten) | LOW |
| `smooth()` | 59 | 6 Dateien | LOW |
| `download()` | 172 | `app.js:10494`, `explored.mjs:812` | LOW |
| `rng()` | 158 | `cockpit-kit.mjs:50`, `cockpit-paint.mjs:14` | LOW, `cockpit-paint` importiert das Kit ohnehin |
| `esc()` | 96 | `app.js:1841` und `app.js:10235` | LOW, zweimal in derselben Datei |
| `seen`, `tile`, `list` | 85 bis 100 | je zweimal in `app.js` (`3437/5992`, `13960/14248`, `6517/8412`) | LOW |
| `ipv6Prefix()` | 404 und 362 | `relay/api.mjs:402`, `relay/og.mjs:664`, `relay/rail.mjs:36` gegen `relay/air.mjs:42`, `relay/charge.mjs:47` | MEDIUM: zwei Fassungen derselben Sicherheitsfunktion, siehe 5 |
| `cleanText()` | 255 | `relay/og.mjs:37`, `worker.js:94` | LOW |
| `pseudonyms()` | 425 | `relay/air.mjs:52`, `relay/charge.mjs:57` | LOW |
| `dist()`, `bearing()` | 178, 204 | `relay/air.mjs:167/171`, `relay/synth.mjs:48/52` | LOW, bekannt |

Nicht zusammenlegen, wie in `docs/review-2026-12.md` begründet: die Meter-Faktoren, `wrap()`, die
Grosskreis-Helfer, die Textfaltung der Suche, die HTTP-Helfer der Relays.

### 2.7 Texte (i18n)

Schlüsselbestand: `EN` in `site/i18n.js` 1.083 Schlüssel, `scripts/i18n/source.json` unter `ui` 983, eine
Sprachdatei (`site/i18n/ar.json`) 930. 97 Schlüssel stehen in `EN`, aber nicht in `source.json`; 3 umgekehrt.
Das ist eine Unstimmigkeit zwischen Quelle und Auslieferung (LOW, prüfen, ob gewollt).

34 Schlüssel kommen als Literal in keiner Code- oder Seitendatei vor. Die Durchsicht von Anfang Dezember zählte
19; die Liste ist gewachsen. Die Abschnitte `nav`, `voice`, `tips`, `continents`, `cats`, `places` sind
vollständig in Gebrauch (0 fehlend). `cuisine` wird über OSM-Werte nachgeschlagen und ist nicht prüfbar.

| Zeile in `site/i18n.js` | Schlüssel | Konfidenz |
|---|---|---|
| 47 | Offizielle Warnungen von GeoSphere Austria, auch als Hinweis auf deiner Route. | HIGH |
| 61 | Luftbilder + Straßen | MEDIUM (Wortteil kommt in `index.html` vor) |
| 61 | Reine Luft- und Satellitenbilder (Blue Marble, Sentinel-2 und freie nationale Orthofotos) mit Straßen- und Or... | MEDIUM (wie oben) |
| 66 | Enter: Adresse suchen | HIGH |
| 72 | Link zu dieser Ansicht kopieren | HIGH |
| 74 | Mit dem Handy scannen | HIGH |
| 74 | Andere Apps | HIGH |
| 74 | Werbung auf dieser Bim: {name}, eines meiner Open-Source-Projekte. | HIGH (siehe 2.4) |
| 74 | Auf dieser Bim fährt {name} mit, eines meiner Open-Source-Projekte. | HIGH (siehe 2.4) |
| 74 | Startet in {place} | MEDIUM ("Startet in" kommt in `app.js` in anderer Form vor) |
| 74 | Nicht mehr im Empfang | HIGH |
| 77 | Zurück zum Flugzeug | HIGH |
| 78 | über {place} | HIGH |
| 92 | Flugdaten von Avinor. | HIGH |
| 97 | {line} Richtung {to}. Nächster Halt: {next}. Position nach Fahrplan. | HIGH |
| 97 | Bezirke und Baustellen | HIGH |
| 107 | Pastellfarbene Klötze, die Dachfarbe zeigt die Höhe. Lädt wenig Daten. | HIGH |
| 122 | Was hier steht, kommt aus OpenStreetMap. | HIGH |
| 124 | {n} außer Betrieb | HIGH (in Gebrauch ist nur "außer Betrieb" ohne Zähler, `site/charging.mjs:379`, `:422`, `:725`; keine Zusammensetzung mit `{n}` gefunden) |
| 124 | {n} besetzt | HIGH |
| 125 | {n} reserviert | HIGH |
| 125 | {n} ohne Status | HIGH |
| 129 | Abfahrten und Öffi-Routen | HIGH |
| 129 | Stadtteile aus OpenStreetMap. | HIGH |
| 132 | Zur Weltkarte mitnehmen | HIGH |
| 132 | Zur Österreich-Karte mitnehmen | HIGH |
| 132 | Nur auf diesem Gerät gespeichert. Die Weltkarte hat eine eigene Liste. | HIGH |
| 132 | Nur auf diesem Gerät gespeichert. Die Österreich-Karte hat eine eigene Liste. | HIGH |
| 146 | Die Weltkarte hat eine eigene Liste. | HIGH |
| 147 | Die Österreich-Karte hat eine eigene Liste. | HIGH |
| 200 | Ziel löschen | HIGH |
| 217 | Für die Navigation brauche ich deinen echten Standort. | HIGH |
| 221 | Fahndungslevel {n} | HIGH (einzige Fundstelle ist das Aussprache-Lexikon `site/tts/lex/107.json`) |
| 222 | Sprachansagen gibt es derzeit nur auf Deutsch. | HIGH |

Wirkung: 2.589 B in `site/i18n.js` (bei jedem Start geladen) und 129.225 B über die 51 Dateien in `site/i18n/`
(je Besucher eine Datei, also rund 2,5 KB). Die Schlüssel sind in `scripts/i18n/source.json`, `site/i18n.js` und
allen 51 Sprachdateien zugleich zu streichen.

Zum Auftragsbeispiel "entfernter Satellitenmodus": Luftbild-Darstellung ist nicht entfernt, sie lebt in
`site/miniatur.mjs` und `site/realistisch.mjs`. Übrig sind nur die zwei Texte in Zeile 61.

### 2.8 Aufteilung von app.js

`app.js` besteht aus 1.502 Top-Level-Anweisungen: 761 Funktionen (678.683 B), 367 Variablen (36.267 B), 374
sonstige Anweisungen (168.843 B). 21,0 % der Bytes (216.992 B, 2.174 Zeilen) sind reine Kommentarzeilen.

Die grössten Einheiten:

| Zeilen | Bytes | Was |
|---|---|---|
| 4980-5294 | 23.079 | `showAircraft` |
| 14604-14866 | 22.031 | Block `if (WORLD) { ... }`: Länderauswahl der Weltkarte |
| 13195-13464 | 18.911 | Block Einstellungen (Sprache, Stimme, Abbiegehinweis) |
| 384-560 | 18.771 | `layers` |
| 8126-8335 | 17.593 | `flyStep` |
| 5780-5943 | 13.928 | `showVehicle` |
| 1166-1293 | 9.508 | `map.on("load", ...)` |
| 15006-15114 | 9.378 | Städte-Marker der Welt |
| 6533-6650 | 8.492 | `startRide` |
| 5598-5727 | 8.151 | `ubahnFromTracks` |
| 2725-2832 | 7.749 | `shareLink` |
| 8817-8943 | 7.495 | `drawTrip` |
| 11915-12017 | 7.270 | `navFrame` |

Verteilung über die Datei (je 1.000 Zeilen, grösste Namen):

| Zeilen | Bytes | Schwerpunkt |
|---|---|---|
| 1-1000 | 62.223 | Stil, `layers`, Gebäude (`bkmUpdate`), `apiFetch` |
| 1001-2000 | 55.549 | Kartenstart, Legende, Routen-Alternativen |
| 2001-3000 | 53.096 | Teilen (`shareLink`), Klick auf die Karte, `updateRoute` |
| 3001-4000 | 58.067 | Karten (`openCard`), Abfahrten, Sprachbefehle |
| 4001-5000 | 78.054 | Flugzeugkarte, Störungen, Baustellen, Fahrzeuge starten |
| 5001-6000 | 48.446 | Fahrzeugkarte, U-Bahn aus Gleisen, Flughafentafel |
| 6001-7000 | 56.190 | Mitfahren, Folgekamera |
| 7001-8000 | 54.446 | Mitfliegen: HUD, Phasen, Cockpit |
| 8001-9000 | 60.557 | `flyStep`, Öffi-Route zeichnen |
| 9001-10000 | 52.032 | Standort, Planung, Weltorte |
| 10001-11000 | 58.727 | Favoriten, Google-Import, Strassennamen, Vorschläge |
| 11001-12000 | 61.280 | Navigation: `navUpdate`, `navFrame`, Sprachsuche |
| 12001-13000 | 55.417 | Ansagen (`playQueue`), `startNav`, `onFix`, Adresse am Punkt |
| 13001-14000 | 57.697 | Einstellungen, Kartenlooks (`applyLook`) |
| 14001-15124 | 72.012 | Offline, Quellen, Länderauswahl, Städte der Welt |

Vorgeschlagene Schnitte, sauberste zuerst. Jedes Modul bekommt wie `charging.mjs` ein `setup(ctx)` und wird beim
ersten Gebrauch importiert. Die Regel aus `docs/review-2026-12.md` gilt weiter: kein neues Top-Level-`await` nach
Zeile 549.

| Rang | Neues Modul | Heutige Stelle in `app.js` | Umfang | Kopplung | Gewinn |
|---|---|---|---|---|---|
| 1 | `world-pick.mjs` | 14604-14866 und 15006-15114 | rund 31 KB | läuft nur auf der Weltseite, steht schon in einem `if (WORLD)` | jede Stadtseite parst 31 KB weniger |
| 2 | `air-card.mjs` | `showAircraft` 4980-5294, `showAirBoard` 5498-5567 | rund 28 KB | erst nach Tipp auf ein Flugzeug nötig | grösste Einzelfunktion aus dem Start |
| 3 | `take.mjs` | Favoriten mitnehmen, `renderGoogleList` 10558-10625, `askImport`, `openTake` | rund 370 Zeilen (laut Vorbericht) | liest etwa 20 Namen | nur nach Tipp |
| 4 | `veh-card.mjs` | `showVehicle` 5780-5943, `ubahnFromTracks` 5598-5727 | rund 22 KB | Fahrzeugzustand | nur nach Tipp |
| 5 | `share.mjs` | `shareLink` 2725-2832, `openSharedTrip` | rund 12 KB | etwa zwölf Leser von Live-Zustand | nur nach Tipp |
| 6 | `settings.mjs` | Block 13195-13464 | rund 19 KB | viele `localStorage`-Schlüssel (65 `tv-`-Schlüssel insgesamt) | nur beim Öffnen der Einstellungen |
| 7 | `wanted.mjs` | Fahndung, Sirenen, Radio (Namen über 168-14427 verstreut) | rund 15 KB | sechs Namen von aussen | klein, aber in sich geschlossen |
| 8 | `nav.mjs` | `navUpdate` 11726, `navFrame` 11915, `startNav`, `onFix`, `playQueue` (11001-13000) | rund 59 KB in 110 Einheiten | hoch: Standort, Kamera, Ansagen | grösster Brocken, erst nach 1 bis 7 |
| 9 | `ride.mjs` | `startRide` 6533, `sideRoom` 6696, `followStep` 6346 | rund 21 KB | Folgekamera | mit Rang 10 zusammen planen |
| 10 | `fly.mjs` | 7190-8335 (`buildFlyHud`, `flyPhase`, `cockpitOverlay`, `flyStep`) | rund 56 KB | sehr hoch: `flying` wird laut Vorbericht 113-mal ausserhalb gelesen | zuletzt |

Die Byte-Angaben der Ränge 7 bis 10 stammen aus einer Zuordnung über Namenspräfixe und sind Näherungen; 36,5 %
der Datei liessen sich so keiner Domäne zuordnen. Vor jedem Schnitt ist eine echte Abhängigkeitsliste nötig.

Unabhängig davon bleibt der grösste einzelne Hebel der offene Punkt 1 des Vorberichts: Kommentare im Deploy
entfernen. Mit 21 % reinen Kommentarzeilen in `app.js` spart das mehr als jeder einzelne Schnitt, ohne den Code
zu berühren.

### 2.9 Performance-Hinweise (statisch, nicht gemessen)

| Befund | Fundstelle | Konfidenz |
|---|---|---|
| 88 `map.on(...)`-Registrierungen, davon 29 auf `moveend`, 7 auf `move`, 2 auf `render` | `site/app.js` | MEDIUM: bei codegeführter Kamera feuern `move`-Handler jeden Frame (Vorbericht, Speed 2) |
| 329 `addEventListener` gegen 4 `removeEventListener`; 5 `map.off` | `site/app.js` | LOW: für eine Seite ohne Navigation zwischen Seiten unkritisch, bei mehrfach gebauten Panels prüfen |
| `outline.json` dreimal angefordert | `site/app.js:577` (Quelle), `:1100`, `:14212` | MEDIUM: einmal lesen, teilen (im Vorbericht offen) |
| `welt/laender.json` an drei Stellen | `site/app.js:58`, `:9025`, `:14265` | LOW: teils über `COUNTRY_LIST` und `??=` abgefangen, nicht einheitlich |
| Sprachdatei mit Top-Level-`await` | `site/i18n.js:42` | MEDIUM: für 51 Sprachen wartet der ganze Modulgraph auf 70 bis 110 KB |
| `app.css` mit 225.297 B (39.202 B Brotli) blockiert das Rendern im Kopf | `site/index.html:34` | LOW: Regeln nur für Mitfliegen, Navigation, Offline könnten mit ihren Modulen kommen, wie es `charging.css`, `near.css` und andere schon tun |
| `LISTED`-Set ohne Leser | `site/near.mjs:29` | HIGH, siehe 2.2 |
| `JSON.stringify` im Abgleich der Looks | je 2 Stellen in `site/miniatur.mjs`, `site/boden.mjs`, `site/realistisch.mjs` | MEDIUM: im Vorbericht als pro Frame während einer Fahrt beschrieben, hier nicht nachgemessen |

## 3. Stylesheets

| Datei | Bytes | Regeln | `!important` |
|---|---|---|---|
| `site/app.css` | 225.297 | 1.745 | 29 |
| `site/quellen.css` | 14.042 | 108 | 1 |
| `site/charging.css` | 13.936 | 126 | 0 |
| `site/explored.css` | 11.612 | 97 | 0 |
| `site/near.css` | 9.199 | 82 | 1 |
| `site/voice-search.css` | 9.164 | 88 | 2 |
| `site/seo.css` | 7.486 | 73 | 0 |
| `site/report.css` | 7.023 | 63 | 0 |
| `site/live-at.css` | 6.717 | 47 | 0 |
| `site/legal-sheet.css` | 5.780 | 47 | 0 |
| `site/voice-command.css` | 4.408 | 38 | 0 |
| `site/sheet.css` | 3.398 | 23 | 2 |
| `site/neu.css` | 3.173 | 23 | 0 |
| `site/nf-1.css` | 2.333 | 21 | 0 |
| `site/move.css` | 2.175 | 18 | 0 |
| `site/polar.css` | 2.014 | 15 | 0 |
| `site/pixel/pixel.css` | 1.975 | 16 | 0 |
| `site/legal.css` (lokal, nicht versioniert) | 1.742 | nicht geprüft | nicht geprüft |

### 3.1 Ungenutzte Klassen

Der Vorbericht fand alle 674 Namen in Gebrauch. Seither sind diese ohne Fundstelle ausserhalb von CSS (geprüft mit
`git grep` über alle versionierten Dateien ausser `*.css`, `CHANGELOG.md`, MapLibre):

| Fundstelle | Klasse | Regeln | Bytes | Konfidenz |
|---|---|---|---|---|
| `site/app.css:763` | `.air-route` (nur `air-route-row`, `air-route-text` und der Schlüssel `tv-air-route` leben) | 3 | 282 | HIGH |
| `site/app.css:764` | `.air-dot` | 1 | 138 | HIGH |
| `site/app.css:765` | `.air-name` | 2 | 148 | HIGH |
| `site/app.css:767` | `.air-lab` | 1 | 50 | HIGH |
| `site/app.css:802` | `.air-chips` | 1 | 45 | HIGH |
| `site/app.css:1468-1471` | `.veh-tag` | 4 | 465 | HIGH |
| `site/app.css:1472-1473` | `.stop-row` | 3 | 269 | HIGH |
| `site/app.css:1717-1719` | `.take-other` | 7 | 448 | HIGH |
| `site/app.css:2061` | `.veh-ad` (Teil einer Selektorliste) | 1 | | HIGH, siehe 2.4 |
| `site/app.css:2247` | `.legend-btn`, `.trip-head` (Teile einer `:is()`-Liste) | 1 | | HIGH |
| `site/legal-sheet.css:34-35` | `.legal-sub`, `.legal-note` | 2 | 191 | MEDIUM: die Rechtsseiten sind nicht versioniert (`.git/info/exclude`). Die zwei hier vorhandenen, `site/impressum.html` und `site/datenschutz.html`, enthalten die Klassen nicht; andere Instanzen könnten sie tragen |
| `site/app.css:2256`, `site/voice-search.css:31,39`, `site/report.css:32` | `.is-listening`, `.is-speaking`, `.is-hint` | | | MEDIUM: Zustandsklassen werden als `"is-" + zustand` gebaut |

`.is-free` und `.is-out` sind in Gebrauch (`site/charging.mjs:379`, `:450`, `:730` bauen `"is-" + cls`). Die
MapLibre-Klassen (`.maplibregl-*`) setzt die Bibliothek selbst.

Summe der HIGH-Funde: rund 1,8 KB in `app.css`.

### 3.2 Doppelte Regeln und Spezifität

- 275 Selektoren stehen im selben Kontext derselben Datei mehrfach, 212 davon in `app.css`; in 136 Fällen setzt
  eine spätere Stelle dieselbe Eigenschaft noch einmal. Die Zählung trennt an Kommas und zählt `:is(a, b)`
  deshalb teils doppelt; sie ist eine Obergrenze. Belastbare Beispiele: `.card` in `app.css` Zeilen 381, 1153,
  1487, 1488, 2165, 2183; `.trip` 452, 1153, 1487, 1488, 2165, 2183; `.radar` 180, 911, 2165, 2183, 2197, 2206;
  `.nav-bottom > .nav-gps` 286, 585, 617, 2286; `.trip` unter `@media (max-width: 640px)` 993, 1024, 1031, 1053,
  1157.
- Die Kontrast-Schicht des letzten Commits (`app.css:2165-2300`) überschreibt für die hellen Looks
  (`body:is(.look-pergament, .look-aufbau, .look-kartentisch) :is(...)`) Farben, Rahmen und Schatten vieler
  Bausteine in langen Listen. Dasselbe Muster wiederholt sich in `explored.css:114-119`, `charging.css:140-143`,
  `report.css:71-74`, `near.css:103-107`, `voice-command.css:40-42`. LOW: Jede neue Fläche muss an bis zu sechs
  Stellen nachgetragen werden. Eigene Variablen je Look (`--ink`, `--surface`, `--ok`, `--warn`) an einer Stelle
  würden diese Listen ersetzen.
- `zoom` und `--tz` werden für elf Bausteine in `app.css:1487-1488` gesetzt und überschreiben frühere Angaben. Das
  ist die UI-Skalierung und gewollt; als eine Regel für eine gemeinsame Klasse wäre es eine Stelle statt elf.

### 3.3 Cache-Regeln

`site/_headers` nennt für die lange Cache-Dauer acht Stylesheets einzeln (Zeilen 17-32: `app`, `sheet`, `polar`,
`charging`, `near`, `quellen`, `live-at`, `neu`). Mit Versions-Parameter geladen, aber ohne Regel:
`explored.css` (`app.js:13922`), `report.css` (`app.js:3526`), `legal-sheet.css` (`app.js:3544`),
`voice-command.css` (`voice-command.mjs:83`), `voice-search.css` (`voice-search.mjs:57`). Für JS gilt die
Sammelregel `/*.js`, `/*.mjs`. Eine Regel `/*.css` wäre eine Zeile statt acht und schlösse die Lücke. MEDIUM: die
ausgelieferten Header wurden nicht abgefragt.

## 4. Statische Assets und Daten

### 4.1 Bestand

| Ordner | Platte | Versioniert | Bemerkung |
|---|---|---|---|
| `site/data/` | 222 MB | 4.086 Dateien | `at` 18,8 MB in 3.292 Dateien, `wien` 12,3 MB, `berlin` 12,0 MB, `rom` 8,5 MB |
| `site/tts/` | 109 MB | 295 Dateien | Stimmen und 256 Lexikon-Teile (3,26 MB); nicht im Detail geprüft |
| `site/orte/`, `site/en/` | je 47 MB | nein (erzeugt) | |
| `site/app/` | 35 MB | nein (erzeugt) | |
| `site/c/` | 6,2 MB | nein (erzeugt) | |
| `site/pixel/` | 4,3 MB | 44 Dateien | siehe 4.3 |
| `site/i18n/` | 4,0 MB | 51 Dateien | |
| `site/icons/` | 2,3 MB | 42 Dateien | |
| `site/sfx/` | 1,6 MB | 45 Dateien | |
| `data/` | 342 MB | 2 Dateien | Rohdaten, ignoriert; `data/wien` 217 MB, `data/at` 50 MB |

Grösste Datengruppen nach Dateiname über alle Städte: `transit2.json` 38,5 MB in 15 Städten, `rt-index.json`
16,7 MB in 14, `churches.json` 4,7 MB in 9, `roads.json` 2,5 MB in 10, `details.json` 2,1 MB in 10.

### 4.2 Verweise

Kein versioniertes Asset in `site/` ohne Lader gefunden. Alle Treffer der ersten Suche lösten sich über Muster auf:

| Gruppe | Lader |
|---|---|
| `site/data/<stadt>/*.json` (12 Dateinamen) | jeder Name hat mindestens einen Leser in `site/app.js` oder einem Modul |
| `site/sfx/r1a.mp3` bis `r7c.mp3`, `sfx/en/...` | `site/app.js:14416` baut `/sfx/${...}${file}.mp3` |
| `site/sfx/heli.mp3`, `siren-a/b.mp3` | `site/app.js:14355` über `LAYERS[key]` |
| `site/icons/<stadt>-180/192/512.png` | `scripts/pages.py` (Manifest und Ersetzung in Zeile 231) |
| `site/og-<seite>.jpg` | `scripts/pages.py:79`, `:185`, `scripts/seo.py:173` |
| `site/apple-touch-icon-*.png` | feste Adressen, die iOS von sich aus abfragt |

### 4.3 Befunde

| Befund | Grösse | Konfidenz | Vorschlag |
|---|---|---|---|
| Verzeichnis `pixel/` im Wurzelordner, leer, nicht versioniert | 0 B | HIGH | entfernen |
| `.og/` (ignoriert, 26 MB): der Ordner selbst ist in Gebrauch (`scripts/og_pages.py:28` legt `.og/tiles` an, `scripts/og.mjs:5` liest `.og/shot-<slug>.png`). Alt sind darin `grid.png`, `grid2.png`, `grid3.png` (zusammen 3,5 MB) und die Vorschaubilder `og*.png` vom 1. und 2. Dezember, darunter `og-villach.png` für eine Seite, die es nicht mehr gibt | einige MB | MEDIUM (lokal, nicht im Deploy) | nur die alten Bilder entfernen, nicht den Ordner; vorher je Datei prüfen, ob `scripts/og.mjs` sie noch schreibt |
| 11 unversionierte `site/og-*.jpg` (amsterdam, atlanta, berlin, boston, denver, krefeld, kuala-lumpur, philadelphia, rom, seattle, zagreb), während 16 andere versioniert sind | 1.599.174 B | HIGH | einheitlich entscheiden: einchecken oder `site/og-*.jpg` ignorieren (sie entstehen in `scripts/og_pages.py`) |
| `data/bus`, ein Link nach `/mnt/linux-data/tiny-maps/bus`, weder versioniert noch ignoriert | | HIGH | in `.gitignore` aufnehmen, wie `site/data/rail-eu` |
| `site/pixel/` (Probe "Innere Stadt in Pixeln"): seit 1. Dezember unverändert ausser dem Stempel; verlinkt nur aus `site/index.html:496`; `site/pixel/og.png` allein 869.008 B | 4,3 MB im Deploy, dazu `scripts/pixel.py`, `scripts/tile_pixel.py`, `scripts/q-pixel.overpass`, `data/pixel.osm.json` (17 MB lokal) | MEDIUM | Entscheidung: Probe behalten oder samt Skripten, Link und der Ausnahme in `apps/ios/Sources/TinyMaps/Router.swift:59` entfernen |
| Vier Paare gleicher Dateien `apple-touch-icon*.png` und `*-precomposed.png` | 48.881 B doppelt | LOW | bewusst (vermeidet 404 von iOS); alternativ Umleitungen |
| `desktop/ui/fonts/*` (4) und `desktop/ui/img/*` (4) sind bytegleich mit `site/fonts/*`, `site/icons/*`, `site/og.jpg` | 8 Dateien | LOW | beim Bau kopieren statt doppelt einchecken |
| 25 bytegleiche Kacheln in `site/data/at/d/` (leere Zellen), gleiche Platzhalter in `site/data/oesterreich/` und `site/data/welt/` (`districts`, `lines`, `roads`, `pois`), `welt/names/pt.json` gleich `pt-BR.json` | klein | LOW | kein Handlungsbedarf |
| Vier gleiche Lizenztexte in `site/licenses/` (je 11.358 B) | | LOW | gewollt, je Paket eine Datei |

## 5. Backend und Relays

| Datei | Zeilen | Bytes |
|---|---|---|
| `worker.js` | 1.743 | 116.772 |
| `relay/air.mjs` | 2.122 | 142.934 |
| `relay/og.mjs` | 770 | 48.129 |
| `relay/charge.mjs` | 632 | 40.686 |
| `relay/rail.mjs` | 538 | 40.720 |
| `relay/api.mjs` | 500 | 32.434 |
| `relay/air-learn.mjs` | 258 | 14.980 |
| `relay/synth.mjs` | 107 | 9.048 |
| `local/serve.mjs` | 249 | 15.668 |

| Befund | Fundstelle | Konfidenz |
|---|---|---|
| Route `/api/fahrzeug` (`vehicleAt`) ohne Aufrufer: keine Fundstelle in `site/`, `apps/ios/Sources`, `apps/android/app/src`, `desktop/`; nur `scripts/test_api_relay.mjs:34`, `:157` und `docs/api-relay.md:75`, `:188` | `worker.js:308`, Funktion ab `:1694`, Limit in `:29`, Relay-Parameter in `:605` | MEDIUM: offene Seiten oder alte App-Stände könnten sie noch fragen |
| `/api/live` (alte Adresse) lebt: die nativen Apps fragen sie | `apps/ios/Sources/TinyMaps/RideController.swift:394`, `apps/android/.../RideHub.kt:231` | kein Befund, nur zur Abgrenzung |
| `busyOr` ungenutzt | `worker.js:585` | HIGH |
| Die Liste der 17 API-Routen steht dreimal | `worker.js:29` (`LIMITS`), `:299-314` (Verteilung), `:595-611` (`RELAY_PARAMS`) | LOW: eine Tabelle Route, Limit, Handler, Relay-Parameter verhindert, dass eine neue Route in einer der drei Listen fehlt |
| `ipv6Prefix()` in fünf Relays in zwei Fassungen (404 und 362 Zeichen) | `relay/api.mjs:402`, `relay/og.mjs:664`, `relay/rail.mjs:36`; `relay/air.mjs:42`, `relay/charge.mjs:47` | MEDIUM: dieselbe Zählregel für Aufrufer, zwei Stände; Unterschied ansehen und angleichen (die Relays teilen bewusst keinen Code) |
| `env()` fünfmal wortgleich, `num()` in drei Relays, `pseudonyms()` zweimal | `relay/*.mjs` | LOW, gewollt: jedes Relay wird allein ausgerollt |
| `cleanText()` in Worker und Vorschau-Relay wortgleich | `worker.js:94`, `relay/og.mjs:37` | LOW |
| systemd-Units an vier Orten: `relay/*.service` (3), `relay/systemd/` (2), `relay/geocoder/` (3), `scripts/systemd/` (2) | | LOW: ein Ort |
| Für `relay/air.mjs` und `relay/rail.mjs` liegt keine Unit im Repo; `relay/systemd/air-learn.service:17` verweist auf `air-relay.service` | | MEDIUM: der Betrieb dieser zwei Relays ist aus dem Repo nicht nachbaubar |
| `local/phone/layer.mjs:82` importiert `./worker.mjs`; die Datei fehlt im Arbeitsbaum | wird beim Bau des App-Bündels geschrieben (`scripts/app_bundle.py:264`) | kein Befund |
| Versionen laufen auseinander: `wrangler@4.169.1` in `scripts/deploy.sh:99` und `README.md:251`, `4.171.0` in `package.json`; `playwright-core@1.65.1` in `.github/workflows/desktop.yml:55`, `1.65.2` in `package.json` | | HIGH: die Dependabot-Hebung erreicht die fest eingetragenen Stellen nicht |
| `scripts/deploy.sh:82` liest Playwright aus `$HOME/Work/vienna-sandbox/node_modules`, Deno aus einem festen Pfad `deno/2.9.8` (Zeile 81) | | LOW: Deploy hängt an einem zweiten Arbeitsordner; kein `package-lock.json`, `node_modules` fehlt im Repo |
| CI prüft mit Node 22, lokal läuft Node 26 | `.github/workflows/check.yml:19` | LOW |

Geprüft und ohne Befund: Jede in `wrangler.jsonc` gesetzte Variable wird in `worker.js` gelesen. `/api/fahrzeug`
wurde gegen alle Aufrufe geprüft, auch die zusammengesetzten: `liveJson(...)` wird nur mit `stoerungen`, `raeder`,
`baustellen`, `verkehr` aufgerufen, eine Vorlage der Form `/api/${...}` gibt es im Client nicht.

## 6. Build, Skripte und Tests

160 Dateien unter `scripts/` geprüft. Erreichbarkeit transitiv ab `scripts/deploy.sh`, den Workflows, den
systemd-Units, `package.json` und `wrangler.jsonc`; Kommentare vorher entfernt, Dateinamen an Wortgrenzen und mit
Pfad geprüft (ein Treffer auf `relay/og.mjs` zählt nicht für `scripts/og.mjs`).

| Gruppe | Anzahl |
|---|---|
| aus Deploy, Workflows oder Timern erreichbar | 38 |
| Tests und Testdaten `test_*` | 45 (44 Skripte, 1 JSON) |
| nur von anderen, selbst nicht erreichbaren Skripten oder von Seiten benutzt | 30 |
| nur in `README.md` oder `docs/` als Handwerkzeug genannt | 28 |
| in keinem ausführbaren Code und keinem Doc genannt (ausser `docs/review-2026-12.md` und Kommentaren) | 19 |

Die 122 nicht erreichbaren Dateien sind überwiegend Handwerkzeuge, mit denen Daten in `site/` erzeugt wurden.
Tot ist davon nach diesem Befund keines; die Frage ist Auffindbarkeit.

### 6.1 In keinem Code und keinem Doc genannt (19)

| Datei | Bytes | Bewertung |
|---|---|---|
| `scripts/ads_atlas.py` | 3.231 | MEDIUM: gehört zum stillgelegten Werbe-Feature (2.4) |
| `scripts/pixel.py`, `scripts/tile_pixel.py`, `scripts/q-pixel.overpass` | 12.728, 975, 747 | MEDIUM: gehören zur Pixel-Probe (4.3) |
| `scripts/fetch_rbl.py`, `scripts/underlay_cities.mjs`, `scripts/underlay_clip.py`, `scripts/voice_shrink.py`, `scripts/world_names.py` | 1.816, 2.124, 1.744, 3.390, 2.188 | LOW: im Vorbericht bewusst behalten ("so entstehen die Daten wieder") |
| `scripts/churches.py`, `scripts/viaducts.py`, `scripts/line_colours.py`, `scripts/sea.py`, `scripts/polar.py`, `scripts/fetch_rail_air.py` | 7.453, 21.894, 2.412, 2.398, 1.284, 1.779 | LOW: Datenerzeuger, nur in Kommentaren von `site/` oder `scripts/build.py` erwähnt; ein Abschnitt "Daten neu erzeugen" in einem Doc fehlt |
| `scripts/wasm/build.sh`, `scripts/wasm/matmul.rs` | 414, 2.980 | MEDIUM: kein Aufrufer und kein Doc gefunden; prüfen, welches Artefakt in `site/` daraus stammt |
| `scripts/systemd/tiny-maps-rail.service`, `.timer` | 497, 242 | kein Befund: werden von Hand installiert; der Timer ruft `scripts/rail_update.sh` |

Weitere Handwerkzeuge ohne Aufrufer, aber mit Doc: `scripts/og.mjs` und `scripts/og.html` (`README.md`,
`docs/link-previews.md`; die Seitenbilder des Deploys macht inzwischen `scripts/og_pages.py` mit
`scripts/og_render.mjs`). LOW: prüfen, ob `og.mjs` noch gebraucht wird.

### 6.2 Tests

- 44 Testskripte `scripts/test_*.mjs`, dazu Tests unter `apps/ios/Tests/` und `local/phone/test.mjs`.
- **Keines läuft in der CI.** `.github/workflows/check.yml` prüft nur, ob JavaScript und Python sich übersetzen
  lassen, die Launcher-Texte, einige JSON-Dateien und den Bau des App-Bündels. Es gibt keinen gemeinsamen Aufruf
  (`package.json` kennt nur `deploy`). HIGH als Wartungsrisiko: Ob ein Test noch grün ist, weiss nur, wer ihn von
  Hand startet.
- Neun Tests nennt kein Doc: `test_air_day.mjs`, `test_air_takeoff_flag.mjs`, `test_bfcache.mjs`,
  `test_cockpit_gaps.mjs`, `test_cockpit_sight.mjs` (nur im Vorbericht), `test_fly_phase.mjs`,
  `test_legal_sheet.mjs`, `test_notices.mjs`, `test_notices_widths.mjs`. MEDIUM: nicht tot, aber ohne Hinweis,
  wann und wie sie laufen.
- Statisch geprüft, nicht ausgeführt: `node --check` über `scripts/*.mjs`, `worker.js`, `relay/*.mjs`,
  `local/serve.mjs`, `site/*.js`, `site/*.mjs` ohne Fehler. Alle relativen Importe in `scripts/` zeigen auf
  vorhandene Dateien. Kein Test gilt damit als "kaputt"; ob sie bestehen, ist offen. Ob Tests einander
  überdecken (redundant sind), wurde nicht untersucht.
- Vorschlag: die reinen Node-Tests ohne Browser und Netz (`test_air_*`, `test_charge`, `test_voice_command`,
  `test_voice_dialog`, `test_whatsnew`, `test_relay_limits`) als Schritt in `check.yml`. Welche davon wirklich
  ohne Browser und Netz auskommen, ist vorher je Skript zu prüfen.

## 7. Native Apps

| Teil | Umfang | Befund |
|---|---|---|
| `apps/ios/` | 64 versionierte Dateien, vier Ziele in `Package.swift` (`AppCore`, `LiveShared`, `TinyMaps`, `TinyMapsLive`), zwei Testziele | Jedes Verzeichnis unter `Sources/` und `Tests/` gehört zu einem Ziel. Namenssuche über 52 Swift- und Kotlin-Dateien (390.625 B): keine Typen oder Funktionen ohne Fundstelle ausser Rahmen-Rückrufen (`makeUIView`, `entities`, `webViewWebContentProcessDidTerminate`) und Testklassen. Kein Befund. |
| `apps/ios/` auf der Platte | 71 MB | fast alles ignorierte Bauausgabe (`Web`, `.build`, `xtool`) |
| `apps/ios/Tests/bridge.mjs:77` | | `sent` ungenutzt (HIGH, siehe 2.2) |
| `apps/ios/Sources/TinyMaps/Router.swift:59` | | behandelt `/pixel`; hängt an der Entscheidung in 4.3 |
| `apps/android/` | 27 versionierte Dateien | Ressourcen (`ic_ride.xml`, `ic_launcher*`, `bridge.js`, `colors`, `strings`, `themes`) sind klein. Die Kotlin-Quellen liefen in der Namenssuche mit, ohne Befund. Die Bindung der Ressourcen-IDs an Manifest und Code wurde nicht geprüft. |
| `desktop/` | `src-tauri` (3 Rust-Dateien), `ui` (62 Dateien, davon 51 Sprachdateien) | jede Datei in `desktop/ui/` hat eine Fundstelle; 8 Binärdateien doppelt mit `site/` (4.3). `tinyMapsStrings` in `desktop/ui/launcher.js:5` hat in der eigenen Datei keine Lesestelle, wird aber von den Sprachdateien `desktop/ui/i18n/*.js` aufgerufen (per `grep` bestätigt): kein Befund. Der Rust-Code wurde nicht analysiert. |
| `local/serve.mjs` | 249 Zeilen | keine ungenutzte Deklaration, keine unerreichbare Funktion |
| `local/phone/` | 3 Dateien | kein Befund; `./worker.mjs` entsteht im Bau (siehe 5) |

## 8. Git-Hygiene

Nichts wurde gelöscht, gepackt oder aufgeräumt.

### 8.1 Worktrees

| | |
|---|---|
| Worktrees in `.claude/worktrees/` | 158 (plus der Hauptbaum) |
| Platz | 39 GB; die 30 grössten belegen je 286 bis 373 MB |
| Verwaltungsdaten `.git/worktrees/` | 71 MB |
| HEAD in main enthalten | 157 |
| nicht in main | 1: `wf_35e7c404-cc7-4` (Zweig `worktree-wf_35e7c404-cc7-4`, 9 Commits voraus, letzter Commit 4. Dezember) |
| gesperrt oder als verwaist gemeldet | 0 |
| mit ungesicherten Änderungen | 8 |

Letzter Commit je Worktree: 4. Dezember 12, 5. Dezember 23, 6. Dezember 35, 7. Dezember 67, 8. Dezember 15,
9. Dezember 3, 12. Dezember 3.

Worktrees mit Änderungen im Arbeitsbaum (vor einem Aufräumen ansehen; welche Dateien geändert sind, wurde nicht
geprüft):

| Worktree | Geänderte Einträge | Letzter Commit |
|---|---|---|
| `agent-aeb8e53cd53393fd2` | 10 | 5. Dezember |
| `agent-ac5ca27f7c21720a7` | 8 | 6. Dezember |
| `agent-a0af3e1039a87aa80` | 7 | 7. Dezember |
| `agent-a2a9a14e4c7920abe` | 8 | 7. Dezember |
| `agent-a85f909c8bc0b458f` | 8 | 7. Dezember |
| `agent-a94849a951f90f2fe` | 8 | 7. Dezember |
| `agent-ad187c3cf8e984d0b` | 8 | 7. Dezember |
| `agent-a557956687233f2a6` | 1 | 7. Dezember |

Drei Worktrees stehen genau auf dem HEAD von main mit Datum von heute: `claude-landmarks-at-world`,
`claude-live-transit-expand`, `claude-realistic-visuals` (Zweige `feat/claude-*`). Das können laufende Sitzungen
sein; nicht als veraltet behandeln.

Die grössten: `agent-af14ac6de5fbbbcfb` 373 MB, `agent-a8611969df0dba9fc` 370 MB, `agent-a9f522c95a391e391`
351 MB, `agent-a1e56b4540c719c68` 342 MB, `agent-af9eab5cb3f1ebc8f` 319 MB, `agent-a4984ca40d21aeb71` 306 MB,
`krefeld` 303 MB.

### 8.2 Zweige

| | |
|---|---|
| lokale Zweige | 172 |
| davon in main enthalten | 168 |
| nicht in main | 4 |
| Zweige ohne Worktree | 13 (10 in main enthalten) |

Nicht in main:

| Zweig | Voraus | Zurück | Letzter Commit | Bemerkung |
|---|---|---|---|---|
| `archive/old-history` | 108 | 1.903 | 2. Dezember | dem Namen nach ein bewusstes Archiv |
| `worktree-wf_35e7c404-cc7-4` | 9 | | 4. Dezember | hat einen Worktree |
| `air-final-freeze-fix` | 2 | 1.328 | 6. Dezember | ohne Worktree; prüfen, ob der Inhalt über `-2` oder anders in main kam |
| `air-final-freeze-fix-2` | 1 | 1.319 | 6. Dezember | ohne Worktree |

In main enthalten und ohne Worktree (nach Sichtung entfernbar): `air-merge`, `cockpit-glass-clear`,
`fix/voice-search-device-rate`, `fix/voice-search-guard-wish`, `worktree-agent-a10ffd9a5cb651343`,
`worktree-agent-a2b2e1591fdc15503`, `worktree-agent-a873f7ed502b9b1db`, `worktree-agent-a9e0614b68bebc0f9`,
`worktree-agent-ad48cd7c71a9ffa5a`, `worktree-agent-ae82d112bc883d3df`.

Entfernte Verweise: vier Dependabot-Zweige auf `origin` (`wrangler-4.171.0`, `maplibre-gl-6.21.0`,
`playwright-core-1.65.2`, `lucide-static-1.88.0`), je 1 Commit voraus und 38 zurück, obwohl `package.json` diese
Versionen schon trägt; und ein einzelner Verweis `refs/remotes/local-main` vom 7. Dezember ohne zugehöriges
Remote in der Liste. Der Stand von `origin` ist der lokal bekannte; es wurde nicht abgerufen.

### 8.3 Objektspeicher

`git count-objects -vH`: 72.449 lose Objekte mit 1,04 GiB, dagegen 22.959 gepackte in 3 Packs mit 79,30 MiB.
`.git` belegt 1,3 GB. Ein `git gc` dürfte den grössten Teil der 1,04 GiB freigeben (Schätzung aus dem
Packverhältnis; nicht ausgeführt, und erst sinnvoll, wenn keine Agenten-Sitzung mehr schreibt).

## 9. Aufräum-Fahrplan

### Phase 1: Löschungen und Einstellungen ohne Eingriff in den Produktivcode

Kein Produktivcode ändert sein Verhalten. Gefahrlos heisst hier: nach der jeweils genannten Sichtung.

| # | Schritt | Wirkung | Voraussetzung |
|---|---|---|---|
| 1.1 | Worktrees entfernen, die in main enthalten, sauber und nicht von heute sind (146: 157 abzüglich der 8 mit Änderungen und der 3 von heute) | rund 36 GB (Schätzung) | je Worktree `git worktree remove`, kein `--force`; die 8 mit Änderungen vorher ansehen. Achtung: `git worktree remove` löscht ignorierte Dateien eines Worktrees (lokale Builds, Rohdaten, `.env`) ohne Rückfrage mit |
| 1.2 | Die zugehörigen in main enthaltenen Zweige löschen, dazu die 10 ohne Worktree | rund 156 Zweige weniger | `git branch -d` (verweigert bei nicht Zusammengeführtem von selbst) |
| 1.3 | `git gc` | rund 1 GB | nach 1.1, keine laufende Sitzung |
| 1.4 | Leeres Verzeichnis `pixel/` im Wurzelordner entfernen; in `.og/` nur die alten Bilder (`grid*.png`, `og-villach.png`) | einige MB | `.og/` selbst bleibt: `scripts/og_pages.py` und `scripts/og.mjs` arbeiten darin |
| 1.5 | `.gitignore`: `data/bus`; Entscheidung zu `site/og-*.jpg` (einchecken oder ignorieren) | sauberer `git status` | |
| 1.6 | Dependabot-Zweige auf `origin` und `refs/remotes/local-main` aufräumen | | Besitzer, betrifft das Remote |
| 1.7 | `wrangler` in `scripts/deploy.sh:99` und `README.md:251`, `playwright-core` in `desktop.yml:55` an `package.json` angleichen | eine Version statt zwei | Deploy danach mit Start-Probe |
| 1.8 | `/*.css` in `site/_headers` statt acht Einzelregeln | fünf Stylesheets werden lange gecacht | Header nach dem Deploy abfragen |

### Phase 2: tote Texte, CSS und JS

Jeder Schritt mit der Start-Probe (`scripts/smoke_start.mjs`) und den Bildvergleichen des Vorberichts absichern.

| # | Schritt | Wirkung | Konfidenz |
|---|---|---|---|
| 2.1 | Die 31 HIGH-Texte aus `scripts/i18n/source.json`, `site/i18n.js` und 51 Sprachdateien streichen; die 3 MEDIUM-Texte nach Sichtung | alle 34 zusammen: 2.589 B je Start in `i18n.js`, 129.225 B in `site/i18n/` | HIGH |
| 2.2 | Schlüsselbestand von `EN` (1.083) und `source.json` (983) abgleichen | eine Quelle der Wahrheit | LOW |
| 2.3 | CSS: `.air-route`, `.air-dot`, `.air-name`, `.air-lab`, `.air-chips`, `.veh-tag`, `.stop-row`, `.take-other` samt Regeln; `.legend-btn`, `.trip-head` aus der Liste in `app.css:2247` | rund 1,8 KB | HIGH |
| 2.4 | JS: `grain()` (`boden.mjs:795-799`), `busyOr` (`worker.js:585`), `NEAR_OPEN` (`events.mjs:32`), `LISTED` (`near.mjs:29`), `sent` (`apps/ios/Tests/bridge.mjs:77`) | rund 0,5 KB, ein Set weniger beim Laden von `near.mjs` | HIGH |
| 2.5 | Exporte `STILE_IDS`, `PIN`, `kindLabels` | klein | HIGH |
| 2.6 | Entscheidung Werbe-Feature (Abschnitt 2.4): füllen oder mit allen sieben Resten entfernen | rund 90 Zeilen, 2 Texte in 53 Sprachen, 1 Skript | MEDIUM |
| 2.7 | Entscheidung Pixel-Probe (4.3): behalten oder entfernen | 4,3 MB im Deploy, 3 Skripte | MEDIUM |
| 2.8 | `/api/fahrzeug`: Zugriffe im Worker-Log ansehen, dann entfernen (Handler, Limit, Relay-Parameter, zwei Testfälle, Doc) | 23 Zeilen | MEDIUM |
| 2.9 | Test-Hooks: die 25 ohne Nutzer im Repo mit den Tests ausserhalb abgleichen | bis zu 25 Zeilen | MEDIUM |
| 2.10 | Reine Node-Tests in `check.yml` aufnehmen | Tests laufen bei jedem Push | HIGH |
| 2.11 | `ipv6Prefix()` der fünf Relays vergleichen und auf einen Stand bringen | eine Zählregel | MEDIUM |

### Phase 3: app.js aufteilen

| # | Schritt | Wirkung |
|---|---|---|
| 3.0 | Kommentare im Deploy entfernen (Punkt 1 des Vorberichts, weiter offen) | laut Vorbericht rund ein Drittel weniger Brotli für `app.js`; heute sind 21 % der Bytes reine Kommentarzeilen |
| 3.1 | `world-pick.mjs` (Zeilen 14604-14866, 15006-15114) | rund 31 KB weniger Parse-Arbeit auf jeder Stadtseite |
| 3.2 | `air-card.mjs` (`showAircraft`, `showAirBoard`) | rund 28 KB |
| 3.3 | `take.mjs`, `veh-card.mjs`, `share.mjs`, `settings.mjs`, `wanted.mjs` | zusammen grob 85 KB (Näherung) |
| 3.4 | Gemeinsame Helfer: `el()` über den `ctx` von `setup()`; `miniatur.mjs` und `realistisch.mjs` teilen neun Helfer in einem `look-kit.mjs`; `cabs.mjs` und `cockpit3d.mjs` teilen `program`, `tex`, `sunAt`, `sh` | weniger Wiederholung, eine Stelle je Fehlerbehebung |
| 3.5 | `nav.mjs`, dann `ride.mjs` und `fly.mjs` zusammen mit der Folgekamera | rund 136 KB (Näherung); höchste Kopplung, zuletzt |
| 3.6 | Look-Farben als CSS-Variablen an einer Stelle statt Listen in sechs Dateien | weniger Nachtragen je neuer Fläche |

Reihenfolge innerhalb von Phase 3: 3.0 zuerst, weil es ohne Schnitt am meisten bringt. Danach 3.1 und 3.2, weil
sie schon abgegrenzt sind. Für jeden Schnitt gilt: kein Top-Level-`await` nach Zeile 549, ein `setup(ctx)` wie in
`charging.mjs`, Start-Probe und Bildvergleich vor und nach dem Schnitt.

## 10. Was dieser Audit nicht belegt

- Ob die 44 Tests bestehen.
- Laufzeit, Framezeit und Ladezeit: keine Messung; die Zahlen des Vorberichts stammen von einem kleineren `app.js`.
- Die tatsächlich ausgelieferten Header und die Zugriffe auf `/api/fahrzeug`.
- Ob Klassen aus Rechtstexten ausserhalb des Repos (`.legal-sub`, `.legal-note`) gebraucht werden.
- Der Inhalt der 8 Worktrees mit Änderungen und der 9 Commits von `worktree-wf_35e7c404-cc7-4`.
- `site/tts/`, `relay/geocoder/`, der Rust-Code unter `desktop/src-tauri/` und die Python-Skripte auf doppelte
  Helfer (der Vorbericht nennt rund 70 Zeilen).
- Der Stand auf `origin`: es wurde nicht abgerufen.
- Verwaiste Event-Listener: es gibt nur die Zählung (329 Registrierungen, 4 Abmeldungen in `app.js`), keine
  Prüfung je Listener.
- Ungenutzte Schalter: `F.*` in `app.js` sind Angaben je Stadt aus `feeds.json`, keine Feature-Flags. Von den 65
  `tv-`-Schlüsseln werden drei nur gelesen und nie mit festem Namen geschrieben (`tv-neu`, `tv-pegel`,
  `tv-wake-thr`); ob sie über einen zusammengesetzten Namen gesetzt werden oder Stellschrauben für Tests sind,
  ist offen (MEDIUM).
- `wrangler.jsonc`: alle dort gesetzten Variablen liest `worker.js`; umgekehrt liest der Worker `API_GATE` und
  `WHERE_TEST`, die dort nicht stehen (vermutlich Secrets oder Testschalter). Weiter wurde die Datei nicht geprüft.
- Ob Tests einander überdecken.

# Transit wave: Central, Eastern & Southern Europe (`eu-ce-south`)

Manifest: `data/transit-waves/eu-ce-south.json` (compiled by `scripts/transit_registry.py`). 14 cities, 11 new relay raw feeds
(the three Brandenburg cities reuse the existing `/raw/de-vbb`, no extra upstream requests). Every city reads its real time
only through the relay (`rt.via = "relay"`, `every` 30 s, `fresh` 15 s; VBB cities 60 s / 30 s like Berlin).

Probed and built on Saturday 2026-12-12, 16:40–17:10 CET. All timetables were built with
`python3 -I scripts/transit.py <zip> <slug> 20261214` (the week of Monday 14 Dec 2026: several feeds only begin on 10–12 Dec,
so the week of 7 Dec would have lost days; the real-time index also covers the week before and the two after).
"Matched trip_ids" compares the live feed, decoded with `site/rt.mjs` `tripUpdates()`, against `pre + i[n]` of
`site/data/<slug>/rt-index.json`; for vehicle feeds only vehicles inside the city's bounds count, and the last figure is how many
of the matched vehicles stood within 700 m of a stop of the very pattern their trip_id names (a guard against ids that match by chance).

## Cities

| Slug | Name | Operator | Modes | Licence | Static GTFS | GTFS-RT (relay raw id, kind) | Live entities at probe | Matched trip_ids | transit2 / rt-index |
|---|---|---|---|---|---|---|---|---|---|
| `stettin` | Stettin | ZDiTM Szczecin | tram, bus | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | https://www.zditm.szczecin.pl/storage/gtfs/gtfs.zip | https://www.zditm.szczecin.pl/storage/gtfs/gtfs-rt-vehicles.pb (`/raw/pl-szczecin`, gtfsrt) | 171 vehicles, 156 in bounds | 156 (100 %), 153 within 700 m of their own route | 1.18 MB / 0.48 MB |
| `posen` | Posen | ZTM Poznań | tram, bus | [ZTM Poznań open data terms](https://www.ztm.poznan.pl/otwarte-dane/dla-deweloperow/) | https://www.ztm.poznan.pl/pl/dla-deweloperow/getGTFSFile | https://www.ztm.poznan.pl/pl/dla-deweloperow/getGtfsRtFile/?file=vehicle_positions.pb (`/raw/pl-poznan`, gtfsrt) | 340 vehicles, 314 in bounds | 314 (100 %), 313 within 700 m of their own route | 1.59 MB / 0.9 MB |
| `krakau` | Krakau | ZTP Kraków | tram, bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://gtfs.ztp.krakow.pl/GTFS_KRK_A.zip | https://gtfs.ztp.krakow.pl/VehiclePositions_A.pb (`/raw/pl-krakow-bus`, gtfsrt) | 276 vehicles, 246 in bounds | 235 (96 %), 233 within 700 m of their own route | 1.42 MB / 2.61 MB |
| `sofia` | Sofia | Sofia Urban Mobility Center | tram, metro, bus | [Sofia Urban Mobility Center open data terms](https://www.sofiatraffic.bg/bg/info-center/gtfs-danni) | https://gtfs.sofiatraffic.bg/api/v1/static | https://gtfs.sofiatraffic.bg/api/v1/vehicle-positions (`/raw/bg-sofia`, gtfsrt) | 386 vehicles, 355 in bounds | 355 (100 %), 324 within 700 m of their own route | 6.85 MB / 1.65 MB |
| `prag` | Prag | PID | tram, metro, bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://data.pid.cz/PID_GTFS.zip | https://api.golemio.cz/v2/vehiclepositions/gtfsrt/vehicle_positions.pb (`/raw/cz-pid`, gtfsrt) | 1340 vehicles, 857 in bounds | 817 (95 %), 800 within 700 m of their own route | 3.9 MB / 2.03 MB |
| `malaga` | Málaga | EMT Málaga | bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://gtfs.emtmalaga.es/GTFS/google_transit.zip | https://gtfs.emtmalaga.es/GTFSRTapi/api/vehicleposition (`/raw/es-malaga-emt`, gtfsrt) | 113 vehicles, 112 in bounds | 112 (100 %), 111 within 700 m of their own route | 0.4 MB / 0.42 MB |
| `turin` | Turin | GTT | tram, metro, bus | [GTT GTFS Open Data License (non-commercial)](https://www.gtt.to.it/gtt_gtfs_license.html) | https://www.gtt.to.it/open_data/gtt_gtfs.zip | https://percorsieorari.gtt.to.it/das_gtfsrt/vehicle_position.aspx (`/raw/it-gtt`, gtfsrt) | 320 vehicles, 282 in bounds | 282 (100 %), 282 within 700 m of their own route | 1.52 MB / 0.59 MB |
| `san-sebastian` | San Sebastián | Dbus | bus | [Licencia de datos abiertos MITMS](https://nap.transportes.gob.es/licencia-datos) | https://opendata.euskadi.eus/transport/moveuskadi/dbus/gtfs_dbus.zip | https://opendata.euskadi.eus/transport/moveuskadi/dbus/gtfsrt_dbus_vehicle_positions.pb (`/raw/es-dbus`, gtfsrt) | 79 vehicles, 79 in bounds | 79 (100 %), 79 within 700 m of their own route | 0.56 MB / 0.62 MB |
| `venedig` | Venedig | ACTV | tram, bus | [ACTV Open Data per il TPL](https://actv.avmspa.it/it/content/catalogo-dei-dati-metadati-e-banche-dati-actv) | https://actv.avmspa.it/sites/default/files/attachments/opendata/automobilistico/actv_aut.zip | https://tpl.actv.it/aut/GTFSRT/vehiclePositions (`/raw/it-actv-aut`, gtfsrt) | 127 vehicles, 86 in bounds | 73 (85 %), 63 within 700 m of their own route | 1.25 MB / 0.37 MB |
| `brno` | Brünn | IDS JMK | tram, bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://kordis-jmk.cz/gtfs/gtfs.zip | https://kordis-jmk.cz/gtfs/gtfsReal.dat (`/raw/cz-idsjmk`, gtfsrt) | 1546 vehicles, 764 in bounds | 704 (92 %), 680 within 700 m of their own route | 0.63 MB / 0.52 MB |
| `potsdam` | Potsdam | VBB | tram, rail, bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://www.vbb.de/vbbgtfs | https://production.gtfsrt.vbb.de/data (`/raw/de-vbb`, gtfsrt-tu) | 2816 TripUpdates in the whole VBB feed, 499 naming a stop of the city | 449 (90 %) | 0.72 MB / 0.22 MB |
| `frankfurt-oder` | Frankfurt (Oder) | VBB | tram, rail, bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://www.vbb.de/vbbgtfs | https://production.gtfsrt.vbb.de/data (`/raw/de-vbb`, gtfsrt-tu) | 2816 TripUpdates in the whole VBB feed, 33 naming a stop of the city | 27 (82 %) | 0.33 MB / 0.07 MB |
| `brandenburg-havel` | Brandenburg an der Havel | VBB | tram, rail, bus | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://www.vbb.de/vbbgtfs | https://production.gtfsrt.vbb.de/data (`/raw/de-vbb`, gtfsrt-tu) | 2816 TripUpdates in the whole VBB feed, 40 naming a stop of the city | 34 (85 %) | 0.33 MB / 0.07 MB |
| `lodz` | Łódź | ZDiT Łódź | tram, bus | [Otwarte Dane Łódź open licence](https://otwarte.miasto.lodz.pl/faq-items/faq2/) | https://otwarte.miasto.lodz.pl/wp-content/uploads/2025/06/GTFS.zip | https://otwarte.miasto.lodz.pl/wp-content/uploads/2025/06/vehicle_positions.bin (`/raw/pl-lodz`, gtfsrt) | 239 vehicles, 232 in bounds | 232 (100 %), 232 within 700 m of their own route | 1.8 MB / 0.64 MB |

Notes on single cities:

- `krakau`: built from two zips (`GTFS_KRK_A.zip` buses first, then `GTFS_KRK_T.zip` trams). Kraków publishes one real-time file
  per zip and the relay reads one URL per raw id, so only the buses (`VehiclePositions_A.pb`) are live; trams run by timetable
  (the page description says so). The combined `VehiclePositions.pb` uses other ids (0 of 497 matched) and is of no use.
- `turin`: `"ungrouped": true` (GTT's `stop_times.txt` is sorted by stop, not by trip; without it the build is empty).
- `posen`: ZTM Poznań publishes a new feed about every ten days with new trip ids (this one: 10–20 Dec 2026). The index must be
  rebuilt with each feed, else the map falls back to the timetable.
- `sofia`: `transit2.json` is 6.85 MB (over the 0.5–5 MB target, under the 15 MB cap).
- `prag`, `brno`, `sofia`: region-wide feeds cut to the city core; vehicles outside the bounds are ignored by design.
- `potsdam`, `frankfurt-oder`, `brandenburg-havel`: delays only (TripUpdates); the rate is over the TripUpdates that name a stop of the city among their first 40 stops. Matched kinds at the probe: Potsdam 141 tram,
  278 bus, 30 rail; Brandenburg an der Havel 20 tram, 14 bus; Frankfurt (Oder) 5 tram, 10 bus, 12 rail.

## Licence evidence (read on 2026-12-12)

| City | Evidence |
|---|---|
| stettin | zditm.szczecin.pl/pl/zditm/dla-programistow: "Dane udostępniane są bezpłatnie na licencji CC0 1.0, do wykorzystania w dowolnym celu" (static and all three RT files listed). |
| krakau | gtfs.ztp.krakow.pl index: "Licencja: Creative Commons (CC BY 4.0) ZTP w Krakowie". |
| posen | ztm.poznan.pl/otwarte-dane/dla-deweloperow: free reuse without application; conditions: name the source, the date of the last update, and that the data were processed (hence the credit line). |
| lodz | otwarte.miasto.lodz.pl (city open-data portal, FAQ): data on the portal are under an open licence, commercial use included, source to be named. No licence name given. The portal's page "Transport i komunikacja" lists GTFS zip and, under "GTFS-RT", the files alerts, trip_updates and vehicle_positions (.bin). |
| sofia | sofiatraffic.bg, "Sofia with open data on urban mobility in real time" (2025-09-16): Sofia Urban Mobility Centre and the municipality provide static GTFS, trip updates, vehicle positions and alerts as open data through public APIs, the mandatory category "public and free", for developers to build applications. No licence name given, and the text read does not spell out the endpoints (Mobility Database mdb-2847/2848, official, give this page as their licence). |
| prag | pid.cz/o-systemu/opendata: data offered there are CC BY (4.0 linked), author and changes to be named; its table of datasets lists "Aktuální polohy vozů, zpoždění spojů" as "GTFS Realtime" served by the city's data platform Golemio (Mobility Database mdb-2391, official, same licence page). The page adds that data from linked sources follow that source's licence; Golemio's own terms were not read. |
| brno | data.brno.cz search API: dataset "Jízdní řád IDS JMK ve formátu GTFS", licence CC-BY-4.0; its description links both `kordis-jmk.cz/gtfs/gtfs.zip` and the "GTFS Realtime" file `kordis-jmk.cz/gtfs/gtfsReal.dat`. |
| malaga | datosabiertos.malaga.eu "Lineas y horarios bus - Google Transit": CC BY 4.0. |
| turin | gtt.to.it/gtt_gtfs_license.html "GTFS Open Data License – GTT S.p.A.": **non-commercial use only**; attribution "Data source: GTT S.p.A. – Gruppo Torinese Trasporti" with a link to gtt.to.it (used as the credit); no advertising-based applications without written authorisation. |
| san-sebastian | Mobility Database mdb-2682/3065/3066 (official): "Licencia de datos abiertos" of the Ministerio de Transportes y Movilidad Sostenible (nap.transportes.gob.es/licencia-datos), files served by Open Data Euskadi (Moveuskadi). |
| venedig | actv.avmspa.it "Catalogo dei dati, metadati e delle banche dati" (art. 53 c. 1-bis d.lgs. 82/2005): GTFS "Open Data per il TPL" and GTFS-RT "Open Data Real Time" with exactly these URLs. No licence name and no reuse terms on the page (art. 52 c. 2 of the same decree, by which data a public body publishes without a licence count as open data, is cited from memory and was not fetched). |
| potsdam, frankfurt-oder, brandenburg-havel | VBB, CC BY 4.0, as Berlin (already in the base table). |

Three cities rest on an official open-data statement without a named licence (`lodz`, `sofia`, `venedig`), and `turin` on a
non-commercial licence: it is only within the gate while the site carries no advertising and no paid service.

## Tested & skipped (do not probe again without a new reason)

| Place | Feed | Result |
|---|---|---|
| Vilnius | stops.lt/vilnius `vehicle_positions.pb` + gtfs.zip | Built and removed: 253 of 256 vehicles in bounds matched (bounds [[25.12, 54.61], [25.42, 54.79]], modes bus). **Held on licence:** SĮ Susisiekimo paslaugos' terms of use (judu.lt/atviri-duomenys, scanned PDF of 2017-05-15, read by OCR) allow free publication and adaptation with the source named and linked, but oblige every data user to e-mail contact details to info@vilniustransport.lt first, and they name `gtfs.zip` and `gps_full.txt`, not the `.pb`. Ready to add once the site's owner has written that e-mail. |
| Cluj-Napoca, Iași | cluj-rt-feed.gtfs.ro / iasi-rt-feed.gtfs.ro `vehiclePositions` + external.gtfs.ro zips | Built and removed: Cluj 89 of 89, Iași 75 of 75 vehicles in bounds matched. **Held on licence:** CTP Cluj-Napoca and CTP Iași declare their GTFS data open (free use, reuse, redistribution; attribution and share-alike at most) on ctpcj.ro/index.php/ro/despre-noi/open-data and sctpiasi.ro/servicii/opendata, but name tranzy.ai/opendata as the portal (a script-only page, could not be read; believed to need a key), not the gtfs.ro files. |
| Kaunas | stops.lt/kaunas `vehicle_positions.pb` + gtfs.zip | Works: 118 of 126 vehicles in bounds matched. **Skipped: no licence or terms found** (kvt.lt open-data page answers 403, kaunas.lt/atviri-duomenys names no GTFS). |
| Klaipėda | stops.lt/klaipeda `trip_updates.pb` + gtfs.zip (no vehicle positions, 404) | Works: 193 of 193 trip updates matched. **Skipped: no licence or terms found** (klaipedatransport.lt 403). |
| Bucharest (`bukarest`) | gtfs.tpbi.ro `vehiclePositions` + BUCHAREST-REGION.zip | 455 of 461 live ids are in trips.txt. **Skipped:** no licence or terms found (gtfs.tpbi.ro is a bare page), and `transit.py` stops on the metro's untimed `stop_times` rows (empty arrival and departure). |
| Lisbon (`lissabon`) | Carris gateway v2.11 `vehiclepositions` + GTFS; Carris Metropolitana `vehicles.pb` + /gtfs | Carris: 271 of 276 live ids in trips.txt; Carris Metropolitana: 434 vehicles live. **Skipped: no licence found** for either (dados.gov.pt lists "GTFS Carris Metropolitana" as licence not specified; carris.pt open-data page not found). Not built. |
| Rzeszów | mpkrzeszow.pl/gtfs/rt/gtfsrt.pb + latest.zip (CC BY 4.0) | 70 of 70 matched in trips.txt. **Skipped: not clearly official** (feed published by kmrzeszow.live, "with fixes and additional data missing in the official source"). |
| Cottbus | VBB `/raw/de-vbb` | Built and removed: only 21 trip updates matched (12 bus, 9 regional rail), no tram at all in the feed. |
| Kraków combined feed | gtfs.ztp.krakow.pl `VehiclePositions.pb` vs `GTFS_KRK_M.zip` | 0 of 497 ids matched. |
| Barcelona | AMB `trips.bin` (TripUpdates) | 219 KB, but `tripUpdates()` reads 0 trips (no stop_id + delay pairs). Not usable with the decoder. |
| Bilbao | Metro Bilbao `metro-bilbao-vehicle-positions.pb` + metrobilbao.zip; Bilbobus RT | Metro: 12 vehicles, 5 ids in trips.txt (too few). Bilbobus real-time file is empty (0 bytes). |
| Madrid | Renfe Cercanías `vehicle_positions.pb` (328 vehicles) + fomento_transit.zip | `calendar.txt` has no `end_date` column (the builder needs it); rail only. Not built. Fuenlabrada (Optibus): 16 of 17 matched, but trip ids carry the export's timestamp and a town of 8 lines. Not built. EMT Madrid needs a key. |
| Córdoba | api.aucorsa.es `vehicleposition` | HTTP 500. |
| Pleven, Druskininkai and other gtfs.ro / stops.lt towns | | Live (Pleven 20 vehicles), no licence found, not built. |
| Katowice / GZM | gtfsrt.metropoliagzm.pl:1111 (http only), gtfsrt.transportgzm.pl:5443 | Plain http is not allowed for a raw feed; the https port timed out. |
| Riga | saraksti.rigassatiksme.lv/gtfs_realtime.pb | Connection timed out twice. |
| Tallinn | guessed transport.tallinn.ee GTFS-RT path | 404; no GTFS-RT known in the Mobility Database (only Elron via Transitous / a private mirror: not official). |
| Warsaw | mkuran.pl | Third-party feed, not official; ZTM's own API needs a key. |
| Germany beyond VBB | realtime.gtfs.de `realtime-free.pb` | 14.5 MB per reading for the whole country: far too heavy for a browser every 30 s. VRN's page lists no keyless `.pb`. Other Verbünde: no keyless official GTFS-RT in the Mobility Database. |
| Italy via `proxy.busone.app` (Florence, Bari, Trento, Bolzano, Padua, Parma, Modena, Trieste ...) | | Third-party proxy, Mobility Database marks them not official. Not probed further. Bolzano STA on opendatahub: guessed path 404. |
| Budapest, Bratislava, Switzerland, Madrid EMT, Barcelona TMB | | Key required (not probed). |
| Gdańsk, Wrocław, Bydgoszcz, Lublin, Białystok, Toruń, Porto, Valencia, Sevilla, Zaragoza, Palma, Milan, Bologna, Naples, Genoa, Palermo, Cagliari, Catania, Athens, Thessaloniki, Ljubljana, Split, Rijeka, Timișoara, Ostrava | | No keyless GTFS-RT entry in the Mobility Database catalog of 2026-12-12 (`feeds_v2.csv`); not probed beyond that (Timișoara and Oradea: no `*-rt-feed.gtfs.ro` host). |

# Roadworks in Benelux, Spain, Italy, Czechia, Poland and Lithuania

Checked on 13 December 2026. All eleven endpoints answered a direct HTTPS GET without credentials or redirects. [The adapters](../relay/works-europe.mjs) contain the exact service URLs and map bounds. The table counts accepted records in individual snapshots taken between 12:04 and 12:25 UTC before the relay removes duplicates. Several lane restrictions can refer to one site. Coverage follows the publishing authority and can change.

| Area | Source and reuse | Included records | Sample |
| --- | --- | --- | ---: |
| Netherlands | [NDW Actueel beeld](https://docs.ndw.nu/producten/situatieberichten-v3/actueel-beeld/) · [CC0](https://docs.ndw.nu/algemeen/data-gebruiksvoorwaarden/) | Current works and implemented lane or speed measures caused by road maintenance. The planning archive and diversion routes are excluded. | 308 |
| Luxembourg, motorway reports | [CITA DATEX II v3.6](https://data.public.lu/en/datasets/cita-evenements-trafic-en-datex-ii-v3-6/) · CC0 | Current construction and maintenance reports. An end time is often unavailable. | 13 |
| Luxembourg, national roads | [Ponts et Chaussées](https://data.public.lu/en/datasets/pch-les-chantiers-actuels/) · CC0 | Current works with a matching period. The publisher has a separate future works feed. | 72 |
| Flanders | [Vlaams Verkeerscentrum](https://www.verkeerscentrum.be/data) · [Modellicentie 1.0](https://data.vlaanderen.be/doc/licentie/modellicentie-gratis-hergebruik/v1.0) | Motorway works with a point or a line. Source credit www.verkeerscentrum.be. | 29 |
| Brussels | [Bruxelles Mobilité](https://api.mobility.brussels/datasets/v1/traffic/collections/traffic_events/) · [CC0 metadata](https://api.mobility.brussels/datasets/v1/traffic/collections/traffic_events/dcat/) | Active RWK events on regional roads. The request asks the server for EPSG:4326. | 131 |
| Spain, DGT roads | [Dirección General de Tráfico](https://nap.dgt.es/es/dataset/incidencias-dgt-datex2-v3-7) · CC BY | Works and lane management on DGT roads. Catalonia and the Basque Country have separate authorities. | 395 |
| Catalonia | [Servei Català de Trànsit](https://datos.gob.es/ca/catalogo/a09002970-incidencias-viarias-en-tiempo-real-en-cataluna) · [Generalitat reuse terms](https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies) | Live GML events marked Obres. Omit gardening, cleaning, landslides and free-text shift schedules. The report time only checks feed freshness. Duration is unknown. | 107 |
| Lithuania | [Via Lietuva](https://data.gov.lt/datasets/1250/) · CC BY 4.0 | State-road construction restrictions with both dates and a polyline. Only structured restrictions are relayed. Descriptions can contain contractors’ phone numbers. | 173 |
| Prague | [City of Prague, NKOD](https://data.gov.cz/datov%C3%A1-sada?iri=https%3A%2F%2Fdata.gov.cz%2Fzdroj%2Fdatov%C3%A9-sady%2F00064581%2F81de503fd631afaf81c4f7e44960ef26) · no copyright or database protection declared | Approved, public, active construction in [Opravujeme.to](https://opendata-storage.praha.eu/PKD_opravujeme.to/Data_z_aplikace_opravujeme.to_dokumentace.html). The API also returns old projects and staff details. Only location, street, title and dates leave the adapter. | 47 |
| Bologna | [Comune di Bologna](https://opendata.comune.bologna.it/explore/dataset/lavori-pubblici/) · CC BY 4.0 | Ongoing public works with a traffic measure and matching effective dates. | 7 |
| Poznań | [Miasto Poznań](https://www.poznan.pl/opendata/data-item/716087aa-8164-4edf-a725-2794f01b8a31) · [Order 15/2017/K](https://bip.poznan.pl/bip/zarzadzenia-prezydenta/plik,NT0013B7EE/) | Traffic disruptions with construction or repair wording, local dates and exactly one point. Credit the city, show the fetch time and explain the selection. The service supplies no per-record creation time. | 15 |

## Location and time

DATEX II v2 and v3 share a parser with the French feed. It checks the publication time, record type, status and validity window. Reports with scheduled exceptions or recurrence rules are skipped. Missing end times stay open only in a fresh bulletin. A DATEX or Brussels layer over two hours old is rejected. Catalonia needs at least one incident report within the past day.

A pin is a supplied point or the first vertex of a supplied line. Diversions and road names alone never supply a location. Flanders uses [Belgian Lambert 72](https://epsg.io/31370) with [BD72 to WGS 84](https://epsg.io/15929). The relay converts coordinates locally. Flemish line coordinates use easting first, while point fields encode northing as latitude. Other DATEX lines need an explicit WGS 84 reference.

Run `node scripts/test_works_europe.mjs` for offline tests.

## Additional sources reviewed

These findings describe the checks on the date above. An access failure can be temporary. A public map alone does not establish permission to redistribute its data.

| Area | Lead | What needs resolving |
| --- | --- | --- |
| Belgium, Wallonia | [Liège works](https://www.odwb.be/explore/dataset/infos-travaux/) | The export checked had old records and missing end times. Confirm a current status and maintenance cadence. |
| Basque Country | [Open Data Euskadi](https://opendata.euskadi.eus/catalogo/-/incidencias-trafico-euskadi/) | The traffic XML service timed out during checks. Validate a working HTTPS distribution and the works codes. |
| Portugal | [Lisbon](https://dados.cm-lisboa.pt/dataset/condicionamentos-de-transito) and [Porto](https://dadosabertos.cm-porto.pt/dataset/condicionamentos-de-transito) | The Lisbon export ended in November. The Porto catalogue returned empty licence fields for both planned and unplanned restrictions. |
| Italy, Florence | [Tramvia line 3.2.1](https://opendata.comune.fi.it/page_dataset_show?id=tramvia-cantieri-321-odierna) | The daily GeoJSON contained projected multipolygons for tram works. Confirm public-road impact and the coordinate transformation. |
| Estonia | [Tallinn](https://opinfo.tallinn.ee/opendata/restrictions) and [Tark Tee](https://tarktee.transpordiamet.ee/#/et/datex) | The city export lists traffic rules such as speed and height limits. The [state feed terms](https://data.europa.eu/data/datasets/oai-andmed-eesti-ee-9b415933-a91f-4b48-8e2e-ea6b4906bf53?locale=et) require registration and an approved API key. |
| Latvia | [National access point, road works](https://transportdata.gov.lv/en/card/35fa5c41-90ce-4b74-a4a3-08216d470134) and [Riga](https://data.gov.lv/dati/lv/dataset/amd-ielu-seguma-remontdarbi) | The CC0 state feed publishes DATEX change messages. A complete current snapshot or a synchronised consumer is needed. The CC BY 4.0 city release covers plans. |
| Poland | [GDDKiA](https://www.gov.pl/web/gddkia/dane-o-utrudnieniach-na-drogach-krajowych) | The KPD distribution requires registration. A separate [map service](https://www.gov.pl/web/gugik/nowa-usluga-utrudnienia-drogowe-gddkia-dostepna-w-serwisie-wwwgeoportalgovpl) needs a reusable feature endpoint. |
| Slovakia | [Slovak Road Administration](https://www.cdb.sk/sk/dopravne-informacie-rds-tmc.alej) | Confirm an anonymous service supplying georeferenced works and time windows in addition to the published traffic information terms. |
| Hungary | [Magyar Közút](https://napdportal.kozut.hu/) and [BKK](https://opendata.bkk.hu/data-sources) | Verify roadworks access and redistribution separately from transit disruptions. |
| Slovenia | [National access point](https://www.nap.si/en/datasets) | The Promet B2B documentation distinguishes public RSS without coordinates from geocoded events requiring an agreement. Check current terms and credentials. |
| Croatia | [HAK GeoJSON](https://www.promet-info.hr/en/datasets_details?id=f45f651f-4c30-42b9-b818-9099cf317495), [HAC](https://www.promet-info.hr/en/datasets_details?id=906da1b9-0c47-456b-aa2f-cf21c7a0ff0d) and [AZM](https://www.promet-info.hr/en/datasets_details?id=3235c47d-4a25-bb66-e1a4-a80e256b5fe2) | The three published B2B services returned HTTP 401. Free access still needs credentials. |
| Serbia | [Roads of Serbia](https://www.putevi-srbije.rs/index.php/en/information-center-0800-100-104) | A reliable geocoded distribution with permission to republish was not established. |
| Romania and Bulgaria | [Romanian catalogue](https://data.gov.ro/) and [Bulgarian Road Infrastructure Agency DATEX listing](https://datex2.naps.inqms.tamtamresearch.com/naps-browser/publisher/bg-ria/index.html) | Verify a public current feed, coverage and terms for each operator. |
| Greece and Cyprus | [Greek catalogue](https://data.gov.gr/) and [Cyprus traffic service](https://www.traffic4cyprus.org.cy/swarco3/api/Data/SituationPublication) | No qualifying Greek distribution was verified. The Cyprus service timed out repeatedly. |
| Ukraine, Kyiv | [Road repairs and closures](https://data.kyivcity.gov.ua/dataset/dani-pro-perekryttia-ta-remonty-dorih-u-misti-kyievi-dep-transport) | The linked GIS host failed DNS resolution during checks. |

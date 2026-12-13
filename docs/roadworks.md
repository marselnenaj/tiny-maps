# Current roadworks

At zoom 12 and closer the map shows traffic cones. Tap one for the road, the authority's
notice, the period in local time, the source and its licence. Switch them off under Layers.
The setting stays on the device. Text from a road authority stays in its own language.
A cone is one reported location on a project. It says nothing about the exact length of a
closure or whether a crew is there this minute. It does not change the routing graph.

## Coverage checked on 13 December 2026

91 region IDs in 21 countries and territories. Each was queried through a local copy of
the relay. 87 had at least one match. A sample across those requests gave 21,953 records,
including 21,598 with both dates. The requests ran at different times. These figures count
reports, including multiple work sites for one project, and can change on each visit.
An empty region can mean no current reports, an old snapshot or no usable locations.
A temporary failure also leaves the map clear. A road without a cone may still have works.

| Countries or territories | Region IDs | Coverage and further research |
| --- | ---: | --- |
| Austria, Switzerland, Germany | 19 | [Road authorities and municipal works](#austria-switzerland-and-germany) |
| France, United Kingdom, Finland, Iceland | 12 | [National roads and local works](#france-united-kingdom-finland-and-iceland) |
| Netherlands, Luxembourg, Belgium, Spain, Lithuania, Czechia, Poland, Italy | 11 | [Sources, checks and additional European leads](roadworks-europe.md) |
| United States, Canada | 35 | [WZDx, Caltrans, provincial and municipal data](roadworks-north.md) |
| Australia, New Zealand, Hong Kong, Taiwan | 14 | [Authorities and cities, with research in Asia, Oceania, South America and Africa](roadworks-world.md) |

The tables link to publishers. The exact queries, including filters, boundaries, licences,
attribution and source-specific checks, are in the [western](../relay/works-west.mjs),
[Scottish](../relay/works-scotland.mjs), [other European](../relay/works-europe.mjs),
[North American](../relay/works-north.mjs) and [Asia-Pacific](../relay/works-world.mjs) adapters.

## Austria, Switzerland and Germany

| Provider | Licence | Scope and tests |
| --- | --- | --- |
| Stadt Wien, [points](https://www.data.gv.at/datasets/88e7ff53-257d-4299-99b5-c659b87b5116) and [lines](https://www.data.gv.at/datasets/3df7a50f-108d-40bc-a041-e3092fc50a81) | CC BY 4.0 | Both WFS layers include advance notices. Check both dates and explicit hours in standard shift notices. Take a vertex of the affected street. |
| [ASFINAG traffic data](https://contentportal.asfinag.at/) | [CC BY 4.0, ASFINAG terms](https://contentportal.asfinag.at/assets/licenses/cc-by-40-asf/en/cc-by-40-asf.html) | Uses the existing Austrian motorway traffic feed and credit. Only construction and maintenance records in a recent publication, with current dates. A closure alone does not qualify. No camera data. |
| [Stadt Salzburg](https://data.europa.eu/data/datasets/468dc562-d99c-4ec1-9edd-8fead87c355e) | CC BY 3.0 AT | Active status and local dates. Planned works left out. |
| [Kanton Zürich](https://geolion.zh.ch/geodatenservice/1217), [Stadt Zürich](https://opendata.swiss/de/dataset/aktuelle-tiefbauprojekte-im-offentlichen-grund) | [Open use](https://opendata.swiss/terms-of-use#terms_open) | Cantonal roads in construction and the city's published civil engineering projects. |
| [Stadt St.Gallen](https://daten.stadt.sg.ch/explore/dataset/aktuelle-baustellen/), [Kanton Schwyz](https://opendata.swiss/de/dataset/baustellen) | CC BY 4.0, [OGD BY](https://opendata.swiss/terms-of-use#terms_by) respectively | Skip undated polygons. Schwyz publishes works longer than five days, with GML positions in latitude, longitude order. |
| [Berlin](https://data.gov.de/suche/daten/baustellen-sperrungen-und-sonstige-storungen-von-besonderem-verkehrlichem-interesse), [Brandenburg](https://data.gov.de/suche/daten/baustelleninformationen-bb) | dl-de/by-2-0 | Explicit work types in the city's mixed event list. Construction sections in the state list, excluding closures for events such as markets. |
| [Hamburg](https://api.hamburg.de/datasets/v1/baustellen/collections/baustelle?f=json), [Aachen](https://data.gov.de/suche/daten/baustellen-stadt-aachen391bb), [Freiburg](https://data.gov.de/suche/daten/verkehrsrelevante-baustellen-im-offentlichen-verkehrsraum-der-stadt-freiburg-i-br2ad19), [Leipzig](https://data.gov.de/suche/daten/verkehrsraumeinschrankungen-polygone-stadt-leipzig) | dl-de/by-2-0 | Local dates. Discard Hamburg notices last edited over a year ago, require active markers in Aachen and filter Leipzig's street reservations by type. |
| [Schleswig-Holstein](https://data.gov.de/suche/daten/baustellen-schleswig-holstein), [Stuttgart](https://data.gov.de/suche/daten/baustellen9e89a), [TechnologieRegion Karlsruhe](https://data.gov.de/suche/daten/baustellenbdc34) | CC BY 4.0 | Use phase points in the north. Only continuous ongoing works with exact dates in Stuttgart. Filter the cross-border list to construction and utility work. |
| [Rostock](https://data.gov.de/suche/daten/baustellen9abf9), [Dortmund](https://data.gov.de/suche/daten/baustellen-tagesaktuell-flachen), [Duisburg](https://opendata-duisburg.de/dataset/baustellen-duisburg) | CC0, dl-de/zero-2-0 and CC BY 3.0 DE respectively | Construction trades, daily work areas and currently active construction sections. |

## France, United Kingdom, Finland and Iceland

| Provider | Licence | Scope and tests |
| --- | --- | --- |
| [Bison Futé, DIR](https://transport.data.gouv.fr/resources/79173) | Licence Ouverte 2.0 | Non-concession national roads. Parse current works from DATEX II events. |
| [Lyon](https://www.data.gouv.fr/datasets/chantiers-perturbants-de-la-metropole-de-lyon/), [Toulouse](https://data.toulouse-metropole.fr/explore/dataset/chantiers-en-cours/), [Lille](https://www.data.gouv.fr/datasets/troncons-de-voirie-impactes-par-des-travaux-en-cours-ou-prochainement), [Brest](https://www.data.gouv.fr/datasets/travaux-en-cours-sur-lespace-public) | Licence Ouverte 2.0 | Disruptive projects, street works, affected road segments and public-space works. Some feeds also include future dates. |
| [Ville de Bordeaux](https://opendata.bordeaux-metropole.fr/explore/dataset/ci_chantier/) | Licence Ouverte | Current street works and their traffic arrangements. |
| [Ville de Paris](https://opendata.paris.fr/explore/dataset/chantiers-a-paris/) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | Previous day's public-space occupations including pavements. One project can occupy several locations. The adapted database is offered separately under ODbL 1.0 as JSON from `/api/roadworks?region=fr-paris` on the map origin. See the retrieval example below. |
| [Scottish Road Works Register](https://roadworks.scot/opendata) | OGL v3 | Daily disruptions ZIP, checked hourly. Only commenced or ongoing works with an actual start and an unexpired end. |
| [Transport for London](https://tfl.gov.uk/info-for/open-data-users/) | [TfL terms](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service) | Active works only, no provisional records. If a schedule is present, require a matching shift. |
| [Traffic Wales](https://traffic.wales/developers) | [OGL](https://traffic.wales/copyright-statement) | Roadworks RSS. Use recent local dates, recognise overnight shifts and Monday to Friday patterns. A Friday night shift can end on Saturday morning. |
| [Fintraffic](https://www.digitraffic.fi/en/road-traffic/) | [CC BY 4.0](https://www.digitraffic.fi/en/terms-of-service/) | National roadworks announcements within their published work interval. A project may have separate phases. |
| [Icelandic Road and Coastal Administration](https://www.vegagerdin.is/vegagerdin/gagnasafn/vefthjonustur/terms-and-conditions) | CC BY 4.0 | Only roadwork incidents with WGS84 positions, a start time and a stop time. |

## Other sources checked

These are leads, not running services. See the three regional notes above for the rest
of the search, including registries with expired feeds and authenticated services.

| Candidate | What remains to check |
| --- | --- |
| [EVIS Austria](https://evis.asfinag.at/) | Establish access and reuse for a complete nationwide feed beyond the motorway and city sources. |
| [Basel-Stadt](https://data.bs.ch/explore/dataset/100335/) | No geometry in the project feed. The separate [occupation permits](https://data.bs.ch/explore/dataset/100018/) have different attribution terms. Many projects had several positions or no current match. |
| [Autobahn GmbH](https://verkehr.autobahn.de/o/autobahn/A3/services/roadworks), [Rheinland-Pfalz](https://maps.mobilitaetsatlas.de/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=mwvlw:baustelle&outputFormat=application/json&srsName=EPSG:4326&CQL_FILTER=quelle%3D%27Verkehrsbeh%C3%B6rden%20in%20Rheinland-Pfalz%27), [Kassel](https://vms.kassel.de/geoserver/vtinfo/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=vtinfo:Ereignisse&outputFormat=application/json&srsName=EPSG:4326), [Chemnitz](https://services6.arcgis.com/jiszdsDupTUO3fSM/arcgis/rest/services/Baustellen_Buergerauskunft/FeatureServer/1/query?where=1%3D1&outFields=*&outSR=4326&f=geojson) | Data was readable. Confirm the licence for reuse of each particular endpoint and any redistribution conditions. |
| [Bochum](https://data.gov.de/suche/daten/bochum-baustellen), [Frankfurt RheinMain](https://data.gov.de/suche/daten/baustellen-verkehrsinformationen-region-frankfurt-rheinmain) | The first catalogue record marks the resources closed. The second refers to platform conditions. |
| [MobiData BW](https://api.mobidata-bw.de/), [Munich](https://geoportal.muenchen.de/geoserver/mor_wfs/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=mor_wfs:baustellen_opendata&outputFormat=application/json&srsName=EPSG:4326) | The statewide download exceeded the response budget. The Munich service denied the test request. |
| [Copenhagen excavation permits](https://www.opendata.dk/city-of-copenhagen/gravetilladelser) | Permits and possible working hours alone could not confirm an active site. Reuse of the separate traffic message feed needs verification. |
| [Ireland TII](https://data.tii.ie/), [English Street Manager](https://www.gov.uk/guidance/find-and-use-roadworks-data) | Establish a stable current snapshot for Ireland. Street Manager needs registration. |
| [Norway](https://www.vegvesen.no/en/traffic-information/traffic-data/), [Sweden](https://api.trafikinfo.trafikverket.se/) | Check access credentials and terms before adding the national traffic feeds. |

## Relay and caching

The map gets the index once when zoomed in. It intersects region bounds locally,
then asks for up to three complete regional answers at a time. Dates are epoch
milliseconds. Start is inclusive, end exclusive. A date without a time includes the
last day in the reporting region's calendar. Some providers only supply a current
status. A missing date stays unknown. The layer drops expired markers, including when
a tab returns from the background. The popup shows the retrieval time, which can be
later than the authority's update. A line or polygon is reduced to one supplied point.
Several reports on one point share a card. Text is shortened, displayed as plain text
and credited to the provider, with source and licence links.

```sh
curl -fsS -H 'Origin: https://maps.nenaj.at' https://api.nenaj.at/api/roadworks
curl -fsS -H 'Origin: https://maps.nenaj.at' 'https://api.nenaj.at/api/roadworks?region=fr-paris'
```

These examples assume an updated [API relay](api-relay.md). For a local test run
`API_ALLOW_LOCAL=1 deno run -A relay/api.mjs`, set `API=http://127.0.0.1:8796`
when starting `local/serve.mjs` and use the local map's origin for curl.

- The map sends only the region ID for a regional lookup. No viewport, coordinates, cookies or visitor headers go to a provider.
  The providers see the relay. The browser only visits a source site if someone follows its link.
- The region list is fixed. The relay rejects unknown values. Downloads use fixed HTTPS destinations,
  no redirects, and a 12 s deadline. The one manual handover for Scotland validates the issuer's
  daily file host, path and date before asking for the ZIP. A temporary download URL stays on the relay.
- Requests for one region share a promise. New hosts have a limit of one request per second and
  one at a time. Up to four regions can load cold at once. The existing Austrian route feeds
  share their caches. A failed region pauses for 30 seconds. No direct fallback runs on a device.
- The relay keeps results for 3 to 60 minutes according to the provider. The index lasts one hour.
  In front of the relay, a regional answer can be cached for up to one minute and at most until
  its first reported expiry. No provider is polled in the absence of map requests.
- Download limit 10 MiB per file, decompression limit 32 MiB for compressed regional feeds.
  See [upstream limits](upstream-limits.md) and the [service unit](../relay/api-relay.service).

Run `node scripts/test_roadworks.mjs` without network access. To add a source, verify the
licence and attribution, compare current and future examples, check coordinate order against
the road, add offline examples for the adapter and add the exact host to the service unit.

# Natural hazards

In **Layers → Natural hazards**, switch the signs and shaded areas on or off. **View reports** also lists
reports without a position. Tap a sign for the time, the area, the source and when tiny maps last checked.
Times use the device's time zone. Coverage varies and bulletins can be late, revised or withdrawn. Check the
local authorities' current advice.

## What appears

The first column is the `feed` in `GET /api/hazards?feed=earthquake`. The interval is how long the relay keeps
an answer when the map needs it. A publisher may update more or less often.

| Feed | Interval | Source and coverage |
| --- | --- | --- |
| `earthquake` | 5 min | [USGS](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson), worldwide. Automatic and reviewed earthquakes in the past 24 hours. Magnitude 4.5 and up from far out, 2.5 and up from zoom 4, all from zoom 7. |
| `tsunami` | 2 min | [NTWC](https://www.tsunami.gov/events/xml/PAAQCAP.xml), continental US, Alaska and Canada. Warnings, advisories and watches in the latest bulletin. |
| `tsunami-ptwc` | 2 min | [PTWC](https://www.tsunami.gov/events/xml/PHEBCAP.xml) and [active NWS alerts](https://api.weather.gov/alerts/active?event=Tsunami%20Warning,Tsunami%20Advisory,Tsunami%20Watch). Hawaii, American Samoa, Guam, Northern Mariana Islands, Puerto Rico and US Virgin Islands. |
| `tsunami-hk` | 2 min | [Hong Kong Observatory](https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warnsum&lang=en), Tsunami Warning (`WTMW`). Territory-wide, list only. |
| `volcano` | 30 min | [USGS](https://volcanoes.usgs.gov/vsc/api/volcanoApi/elevated), US and territories. Elevated ground alert levels and the separate aviation colour. |
| `volcano-jp` | 5 min | [Japan Meteorological Agency](https://www.jma.go.jp/bosai/volcano/data/warning.json). The original Japanese status for the volcano itself, matched to a [site](https://www.jma.go.jp/bosai/volcano/const/volcano_list.json) by code and name. |
| `volcano-nz` | 10 min | [New Zealand GeoNet](https://api.geonet.org.nz/volcano/val). Volcanic Alert Level 1 to 5 and aviation colour. The list has no issue time per volcano, so the sheet gives the retrieval time. |
| `volcano-is` | 10 min | [Icelandic Meteorological Office](https://api.vedur.is/epos/volcano/general-information/volcanoes-status). Yellow, orange and red aviation codes only. |
| `volcano-eonet` | 1 h | [NASA EONET](https://eonet.gsfc.nasa.gov/api/v3/events/geojson?category=volcanoes&status=open&days=30), worldwide. Open entries dated within 30 days, one per Smithsonian volcano number. |
| `ash` | 3 min | [Aviation Weather Center](https://aviationweather.gov/api/data/isigmet?format=geojson&hazard=va), international SIGMETs. Observed volcanic ash with an observation time and an unambiguous outline. |
| `landslide` | 6 h | [USGS ComCat](https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=landslide&orderby=time&limit=100), worldwide. Reviewed landslides in the last 30 days among the latest 100. Only a small subset registers seismically. |
| `landslide-no` | 10 min | [NVE](https://api.nve.no/doc/jordskredvarsling/), Norway. The English section of current CAP warnings gives the area, consequences and precautions. |
| `landslide-nve` | 6 h | [NVE landslide database](https://kart.nve.no/enterprise/rest/services/Skredhendelser1/FeatureServer/1), Norway. Up to 100 checked release points for landslides and rockfalls in the last 90 days, quality A or B and stated accuracy within 100 m. |
| `landslide-hk` | 2 min | [Hong Kong Observatory](https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warnsum&lang=en), Landslip Warning (`WL`). Territory-wide, list only. |
| `avalanche` | 10 min | [National Weather Service](https://api.weather.gov/alerts/active?event=Avalanche%20Warning,Avalanche%20Watch,Avalanche%20Advisory), US. Current warnings, watches and advisories. |
| `avalanche-alps` | 10 min | Lawinen.report for [Tyrol, South Tyrol and Trentino](https://avalanche.report/bulletins/latest/EUREGIO_de_CAAMLv6.json) and [Carinthia](https://avalanche.report/bulletins/latest/AT-02_de_CAAMLv6.json). The latest valid report for each region. |
| `avalanche-by` | 10 min | [Lawinenwarndienst Bayern](https://static.de-by.lawinen-warnung.eu/bulletins/latest/DE-BY_de_CAAMLv6.json), Bavarian Alps. |
| `avalanche-ch` | 10 min | [WSL Institute for Snow and Avalanche Research SLF](https://aws.slf.ch/api/bulletin/caaml/v5/de/geojson), Switzerland. The bulletin includes the outlines. |
| `avalanche-no` | 10 min | [NVE](https://api.nve.no/doc/snoeskredvarsel/), Norway including Svalbard. Today's regional summary and [regions](https://api01.nve.no/hydrology/forecast/avalanche/v6.3.2/api/Region/0), on Oslo time. |

### Reading the map

- The [USGS tsunami flag](https://earthquake.usgs.gov/data/comcat/data-eventterms.php#tsunami) says nothing
  about a warning at a particular coast. NTWC signs mark sites in the companion TEX document for the same
  bulletin, time, section and category. PTWC uses [local warning products](https://www.tsunami.gov/?page=product_list).
  The NWS active list can fill in another island group when a newer bulletin displaces its report.
  Shading follows complete sets of [NWS zones](https://www.weather.gov/gis/PublicZones). The water may reach
  only part of a zone.
- Volcanoes can stay elevated for a long time. Ground levels and [aviation colours](https://www.usgs.gov/programs/VHP/alert-level-icons)
  can change independently. [EONET](https://eonet.gsfc.nasa.gov/event-curation) dates can mark the start of
  an episode. Check the observatory for conditions today. Blue outlines show observed ash in the air. The time
  range is the validity of the aviation message. Forecast polygons are left out.
- European avalanche forecasts use a scale of 1 to 5. The colour shows the highest rating for the region.
  Check the report for the time of day, elevation bands and local conditions. Unrated areas have no sign.
  The list groups identical reports. From far out they also share a sign. From zoom 8 each region has its own.
  A sign inside an area opens the regional bulletin and gives no location
  for an individual slide. Where the boundary is missing or ambiguous the report stays in the list.

## Publishers and terms

tiny maps selects reports, draws its own signs and colours and simplifies NWS outlines. Follow the links for the
original bulletins and the conditions on their use.

- Courtesy of the [U.S. Geological Survey](https://www.usgs.gov/information-policies-and-instructions/acknowledging-or-crediting-usgs).
  [NOAA / National Weather Service](https://www.weather.gov/disclaimer), the [two Tsunami Warning Centers](https://www.tsunami.gov/php/content/productRetrieval.php)
  and the [Aviation Weather Center](https://aviationweather.gov/data/api/). International SIGMETs retain the
  issuing office and flight information region.
- [New Zealand GeoNet](https://www.geonet.org.nz/policy) and its sponsors NHC, Earth Sciences NZ, LINZ, NEMA
  and MBIE. [Icelandic Meteorological Office](https://en.vedur.is/about-imo/the-web/conditions)
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), retrieval date on the map).
  [Japan Meteorological Agency](https://www.jma.go.jp/jma/kishou/info/coment.html) (PDL 1.0).
  [NASA EONET](https://eonet.gsfc.nasa.gov/what-is-eonet#disclaimer) and the Smithsonian Global Volcanism Program.
- © Government of the Hong Kong SAR, Hong Kong Observatory, [DATA.GOV.HK](https://data.gov.hk/en/terms-and-conditions).
- [NVE](https://gis3.nve.no/metadata/tema/Skredhendelse.html) ([NLOD](https://data.norge.no/nlod)).
  Varsler fra Jordskredvarslingen i Norge og [www.varsom.no](https://www.varsom.no/).
  Varsler fra Snøskredvarslingen i Norge og [www.varsom.no](https://www.varsom.no/).
- [Lawinen.report](https://avalanche.report/content/more/open-data/de.html) (the warning services of Tyrol,
  Carinthia, Bolzano and Trento) and the [WSL Institute for Snow and Avalanche Research SLF](https://www.slf.ch/en/services-and-products/slf-data-service/)
  under CC BY 4.0. [Lawinenwarndienst Bayern](https://lawinenwarndienst.bayern.de/presse/) has its own terms.
  [EAWS micro-regions](https://regions.avalanches.org/) (CC0 1.0) supply the Alpine outlines outside Switzerland.

## Requests and checks

Only the [API relay](api-relay.md) asks the publishers. The map uses the view locally to skip distant feeds.
Opening the list asks for all 19, at most two at once. Polling stops in a hidden tab. Each answer gives the
source, retrieval time, refresh time and events. Times are UTC milliseconds.

The relay shares work in progress, keeps a separate answer per feed and uses one Hong Kong summary for both
warnings. It reuses the Japanese site list and the avalanche region files for up to a day. The public cache
lasts at most a minute and ends by the earliest expiry. A failed feed returns 503 and pauses for a minute.
An empty list means no matching reports in the data received.

For a local check, [run your own relay](api-relay.md#on-your-own-computer-localservemjs-the-desktop-launcher-and-portable-zips).
Run `node scripts/test_hazards.mjs` offline to check the readers, cancellations, map positions and cache.
For examples from 30 July 2025, compare the [Alaska bulletin](https://www.tsunami.gov/events/PAAQ/2025/07/29/t06p1k/2/WEAK51/PAAQCAP.xml)
and [its sites](https://www.tsunami.gov/events/PAAQ/2025/07/29/t06p1k/2/WEAK51/WEAK51TEX.xml) at 00:20 UTC,
then the [Hawaii warning](https://www.tsunami.gov/events/PHEB/2025/07/29/25210002/7/WEHW40/PHEBCAP.xml)
and its [cancellation](https://www.tsunami.gov/events/PHEB/2025/07/29/25210002/20/WEHW40/PHEBCAP.xml).

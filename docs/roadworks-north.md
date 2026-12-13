# Roadworks in the US and Canada

Checked 13 December 2026. [Feed definitions](../relay/works-north.mjs) include the
exact URLs, map bounds, local time zones and credits. Run
`node scripts/test_works_north.mjs` for offline checks. The relay uses the first
reported point on a route. A marker indicates an active restriction window.
It cannot confirm workers are present throughout that window.

## US

The [USDOT work zone registry](https://data.transportation.gov/d/69qe-yiui)
listed 45 entries. The relay uses 17 public
[WZDx](https://www.transportation.gov/av/data/wzdx) feeds covering parts of
19 states. The geographic extent of a feed depends on which roads the agency
manages. The relay drops old snapshots (over two hours), requires both dates
and rejects any explicit event status other than active.

| Format | Publishers and coverage |
| --- | --- |
| 4.0 | Indiana, Kansas, Minnesota and North Dakota DOTs |
| 4.1 | Delaware DOT, Kentucky Transportation Cabinet, Louisiana DOTD, Maryland DOT SHA, Missouri DOT and NJIT / TRANSCOM in New Jersey |
| 4.2 | Maricopa County DOT including Arizona DOT works, Mississippi, South Dakota and Washington State DOTs |
| 4.1 or 4.2 with optional licence field absent | Idaho 511, Florida DOT and the joint New Hampshire, Vermont and Maine feed |

Fourteen feeds state [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
in the header. The remaining three use the public WZDx
[4.1](https://github.com/usdot-jpo-ode/wzdx/blob/v4.1/spec-content/objects/FeedInfo.md)
or [4.2](https://github.com/usdot-jpo-ode/wzdx/blob/v4.2/spec-content/objects/FeedInfo.md)
specification, which requires CC0 even if the field is omitted. A different
licence or unrecognised version disables that response. Washington's snapshot was
two days old at the check and therefore yielded no markers. Delaware and
Louisiana returned empty collections.

[Caltrans lane closures](https://cwwp2.dot.ca.gov/lane-closure.html) cover the
12 California districts. The [data dictionary](https://cwwp2.dot.ca.gov/documentation/lcs/lcs.htm)
links to [Caltrans' conditions of use](https://dot.ca.gov/conditions-of-use).
They place unmarked agency information in the public domain subject to
applicable law. We use closure records only. The CSV keeps even District 7
under the response size limit. Schedules include future closures. Require a
recent record and [crew code 10-97](https://dot.ca.gov/-/media/dot-media/programs/research-innovation-system-information/documents/f0017134-ca18-3041-finalreport.pdf#page=30)
inside the closure window. Codes 10-98 and 10-22 exclude completed or
cancelled closures.

## Canada

| Source | Filter | Licence |
| --- | --- | --- |
| [DriveBC Open511](https://api.open511.gov.bc.ca/help) | Active construction, current interval and work description. The end may still be open. Up to 500 records. | [OGL British Columbia](https://www2.gov.bc.ca/gov/content/data/policy-standards/data-policies/open-data/open-government-licence-bc) |
| [Québec MTMD](https://www.donneesquebec.ca/recherche/dataset/travaux-routiers) | Provincial roadworks WFS, both dates and weekday or weekend restriction | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Saguenay](https://www.donneesquebec.ca/recherche/dataset/sag_entrave_a_la_circulation) | Municipal works with both dates | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Toronto](https://open.toronto.ca/dataset/road-restrictions/) | Construction and continuous or scheduled hours, including overnight shifts | [OGL Toronto](https://open.toronto.ca/open-data-licence/) |
| [Edmonton](https://data.edmonton.ca/d/k4tx-5k8p) | Current construction, inclusive local finish date | [OGL Edmonton](https://data.edmonton.ca/stories/s/Open-Government-Licence-Edmonton/msh8-if28/) |
| [Winnipeg](https://data.winnipeg.ca/d/h367-iifg) | Current lane closures describing works, including reported daily hours | [OGL Winnipeg](https://data.winnipeg.ca/stories/s/Open-Data-Licence/rwzh-4ijx/) |

## Other sources checked

* The US registry marks 16 entries as requiring keys. These cover Colorado
  (two feeds), the National Park Service, Bay Area 511, Virginia, Pennsylvania
  Turnpike, Texas, Illinois DOT and Tollway, Ohio, Michigan, Massachusetts,
  North Carolina, Oregon, New York and Wyoming. Other listed endpoints for
  Oklahoma, Omaha and a second Florida feed also relied on credentials.
* Iowa and Wisconsin returned 403, Hawaii 503. Austin redirected to a
  temporary signed download. St. Charles County duplicated Missouri records.
  Québec City supplied WZDx 3.1 without an explicit licence. CivicLink and
  PurposeBuilt lacked clear geographic coverage. One registry entry was blank.
* [Ontario](https://511on.ca/developers/doc) and
  [Alberta](https://511.alberta.ca/developers/doc) require registration.
  [Vancouver](https://opendata.vancouver.ca/explore/dataset/road-ahead-projects-under-construction/)
  returned an old snapshot with completion dates alone.
  [Montréal](https://www.donneesquebec.ca/recherche/dataset/vmtl-info-travaux)
  used a temporary signed redirect.
  [Calgary incidents](https://data.calgary.ca/d/4jah-h97u) lacked reliable
  construction periods. Recheck these before broadening coverage.

# Transit wave: US West, Texas, Mountain, Pacific (us-west)

Manifest: `data/transit-waves/us-west.json`, compiled by `scripts/transit_registry.py`.
Probed and built on 2026-12-12 (Saturday, about 08:00 to 09:00 Pacific), reference week Monday 2026-12-07.
Every feed is read without a key, only through the relay (`rt.via = "relay"`, `raw.every = 30000` ms, `rt.every = 30`, `rt.fresh = 15`).

13 cities on 10 raw feeds. Three feeds serve two cities each (BART, Santa Cruz METRO, Sound Transit), so those
extra cities cost the relay and the operators no additional request.

## Cities

"Live" is what `site/rt.mjs` `tripUpdates()` decoded from one reading: vehicles with a trip id inside the city's
bounds (of all vehicles in the feed), or TripUpdates with a stop delay for the BART cities. "Matched" is how many of
those name a trip id in the city's `rt-index.json` (`pre` + `i[n]`).

| Slug | Name | Operator | Modes | Raw id | Live | Matched | transit2 | rt-index |
|---|---|---|---|---|---|---|---|---|
| `boise` | Boise | Valley Regional Transit | bus (3) | `us-vrt` | 10 of 10 vehicles | 8 (80 %) | 104 KB | 67 KB |
| `santa-cruz` | Santa Cruz | Santa Cruz METRO | bus (3) | `us-scmetro` | 18 of 33 vehicles | 17 (94 %) | 199 KB | 47 KB |
| `watsonville` | Watsonville | Santa Cruz METRO | bus (3) | `us-scmetro` (shared) | 6 of 33 vehicles | 6 (100 %) | 74 KB | 22 KB |
| `san-francisco` | San Francisco | BART | metro (1) | `us-bart` | 71 TripUpdates | 49 (69 %) | 20 KB | 18 KB |
| `oakland` | Oakland | BART | metro (1) | `us-bart` (shared) | 71 TripUpdates | 61 (86 %) | 32 KB | 36 KB |
| `santa-barbara` | Santa Barbara | Santa Barbara MTD | bus (3) | `us-sbmtd` | 20 of 23 vehicles | 20 (100 %) | 219 KB | 123 KB |
| `spokane` | Spokane | Spokane Transit Authority | bus (3) | `us-sta` | 50 of 62 vehicles | 50 (100 %) | 373 KB | 118 KB |
| `olympia` | Olympia | Intercity Transit | bus (3) | `us-intercity` | 58 of 61 vehicles | 58 (100 %) | 310 KB | 374 KB |
| `bremerton` | Bremerton | Kitsap Transit | bus (3) | `us-kitsap` | 9 of 11 vehicles | 8 (89 %) | 357 KB | 43 KB |
| `lynnwood` | Lynnwood | Community Transit | bus (3) | `us-commtrans` | 43 of 73 vehicles | 43 (100 %) | 266 KB | 423 KB |
| `everett` | Everett | Everett Transit | bus (3) | `us-everett` | 13 of 13 vehicles | 13 (100 %) | 64 KB | 27 KB |
| `tacoma` | Tacoma | Sound Transit (T Line, Sounder) | tram, rail, bus (0, 2, 3) | `us-soundtransit` | 4 of 38 vehicles | 4 (100 %) | 16 KB | 38 KB |
| `bellevue` | Bellevue | Sound Transit (2 Line) | tram, rail, bus (0, 2, 3) | `us-soundtransit` (shared) | 6 of 38 vehicles | 6 (100 %) | 16 KB | 53 KB |

Notes on single cities:

- `san-francisco`, `oakland`: BART publishes TripUpdates only (`rt.kind = "gtfsrt-tu"`), so trains move by their
  delays, not by GPS. Why the remaining TripUpdates did not match was not looked into. In one reading 571 of 888
  stop updates named a stop id of the wider index, 118 with a delay other than 0.
- `tacoma`: only Sound Transit's own vehicles (T Line streetcar, Sounder on weekdays). Pierce Transit's buses need a
  Swiftly key and are not included.
- `bellevue`: only the 2 Line. King County Metro's buses there are not included (the `seattle` city's bounds end
  west of Bellevue).
- `lynnwood` and `everett` overlap on purpose (Community Transit's Swift lines run into Everett; Everett Transit is a
  separate operator with its own feed).
- `everett`: the operator's routes.txt gives every line the colour 000000, hence `noRouteColours`.
- `bremerton`: buses only; Kitsap Transit's ferries (route type 4) are left out.
- The files are far below the 0.5 to 5 MB target because these are small systems, not because bounds were cut hard.

## Sources and licences

| City | Licence (as read on the operator's page on 2026-12-12) | Static GTFS | GTFS-Realtime |
|---|---|---|---|
| Boise | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), stated on [VRT's resources page](https://www.valleyregionaltransit.org/about-us/resources/) for all its GTFS works | https://www.valleyregionaltransit.org/GTFS/vrt_transit1.zip | https://s3.amazonaws.com/etatransit.gtfs/valleyregionaltransit.etaspot.net/position_updates.pb |
| Santa Cruz, Watsonville | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) plus the SCMTD Developer License Agreement, both on [developer.scmetro.org](https://developer.scmetro.org/) | https://developer.scmetro.org/gtfs.zip | https://rt.scmetro.org/gtfsrt/vehicles |
| San Francisco, Oakland | [BART Developer License Agreement](https://www.bart.gov/schedules/developers/developer-license-agreement): "rights to use, reproduce, and redistribute BART Data" | https://www.bart.gov/dev/schedules/google_transit.zip | https://api.bart.gov/gtfsrt/tripupdate.aspx (TripUpdates) |
| Santa Barbara | [MTD GTFS Terms and Conditions](https://sbmtd.gov/gtfs/): data "available for software developers, to promote the use of transit and transit related information"; the terms set conditions (no logos, as is) but contain no explicit grant clause | https://www.sbmtd.gov/google_transit/feed.zip | https://bustracker.sbmtd.gov/gtfsrt/vehicles |
| Spokane | [STA Developers Terms of Use](https://www.spokanetransit.com/developers-terms-of-use/): "license to use, reproduce, redistribute and display the Data" | https://www.spokanetransit.com/gtfs | https://gtfsbridge.spokanetransit.com/realtime/vehicle/VehiclePositions.pb |
| Lynnwood | [Community Transit Open Data Terms of Use](https://www.communitytransit.org/OpenData): the agency "makes data available to software developers, researchers, and other members of the public"; the terms are a disclaimer and a trademark rule, with no explicit grant clause | https://www.communitytransit.org/docs/default-source/open-data/gtfs/current.zip | https://s3.amazonaws.com/commtrans-realtime-prod/vehiclepositions.pb |
| Tacoma, Bellevue | [Sound Transit Open Transit Data Terms of Use](https://www.soundtransit.org/help-contacts/business-information/open-transit-data-otd/transit-data-terms-use): "license to use, and display the Data" | https://feeds.soundtransit.org/schedule.zip | https://feeds.soundtransit.org/vehicle_positions.pb |
| Olympia | Sound Transit Open Transit Data Terms of Use (names Intercity Transit; feed listed on the [OTD downloads page](https://www.soundtransit.org/help-contacts/business-information/open-transit-data-otd/otd-downloads)) | https://its.rideralerts.com/InfoPoint/gtfs-zip.ashx | https://its.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition |
| Everett | Sound Transit Open Transit Data Terms of Use (names Everett Transit; feed listed on the OTD downloads page) | https://everett.mapstrat.com/current/google_transit.zip | https://everett.mapstrat.com/current/gtfrealtime_VehiclePositions.bin |
| Bremerton | [Kitsap Transit Developer User Agreement](https://www.kitsaptransit.com/terms-and-conditions): use, reproduce and redistribute; **commercial use prohibited without written permission**. Feed listed on the OTD downloads page | https://pride.kitsaptransit.com/gtfs/google_transit.zip | https://kttracker.com/gtfsrt/vehicles |

### What the terms ask of the map (open points for the owner)

- **Sound Transit Open Transit Data** (Tacoma, Bellevue, Olympia, Everett): "You are free to use the Data in any way
  you choose" except with malicious or criminal intent. The terms also say: "You also agree to not change the Data as
  published and to use the most current Data available", "You agree to provide us with an email address so that we
  may notify you of any changes", "You agree to provide relevant usage metrics to Sound Transit ... on request" and
  "You agree to provide these Terms to all users who receive the Data from you". The map shows the data unchanged in
  content but cut to each city and regrouped into patterns. **Not done by this wave: sending Sound Transit a contact
  e-mail address** (open_transit_data@soundtransit.org); that is the owner's step.
- **Kitsap Transit** (Bremerton): non-commercial use only. Drop `bremerton` if the map ever becomes commercial.
- **Community Transit, Santa Barbara MTD**: official open-data pages with terms of use, but without a sentence that
  grants rights in so many words. They pass the gate as "official agency open data terms"; judge for yourself whether
  that is enough.
- **Boise**: CC BY 3.0, not 4.0; attribution is in the credit line.

## Tested and skipped

Probed on 2026-12-12 with the User-Agent `tiny-maps-relay/1.0`. "Live" means the reading decoded to vehicles with
trip ids; nothing below was built.

### A key is required (or sits in the URL)

| Target | Finding |
|---|---|
| Los Angeles (LA Metro) | developer.metro.net: GTFS-Realtime only through Swiftly with an API key. `api.metro.net` has JSON only, no GTFS-RT path (404). |
| Phoenix (Valley Metro) | Catalog URL carries `apiKey=` (mecatran). |
| Denton (DCTA) | Catalog URL carries `/key/...` (transitime). |
| Tacoma (Pierce Transit) | OTD page lists `api.goswift.ly/real-time/pierce-transit/...`: Swiftly key. |
| San Francisco Bay Area (SFMTA, AC Transit, Caltrain, SamTrans, VTA) | 511.org regional feed needs `api_key`. |
| Davis (Unitrans) | Swiftly, Authorization header. |

### Not probed

| Target | Why |
|---|---|
| Portland (TriMet), San Diego (MTS), Houston (METRO), Honolulu (TheBus) | No keyless row in the catalog; believed to need an app id or key, which was not confirmed here. A guessed TheBus URL gave 404. |
| San Jose (VTA), San Diego North County (NCTD) | Only static feeds in the catalog; realtime believed to run through keyed services (511.org for VTA), not confirmed. |
| Reno (RTC Washoe), Tulsa (MetroLink), San Bernardino (Omnitrans) | No realtime row in the catalog and no time left to look for an official endpoint. Open for a later wave. |

### Live and keyless, but no licence could be verified

These are the best candidates for a later wave once someone reads the terms by hand.

| Target | Feed | Finding |
|---|---|---|
| Las Vegas (RTC Southern Nevada) | `https://developer.rtcsnv.com/transitData/VehiclePositions.pb`, static `.../transitData/google_transit.zip` | Live, 217 vehicles. rtcsnv.com and developer.rtcsnv.com answer 403 to this User-Agent, so the terms could not be read. |
| Riverside (RTA) | `https://rtabus.com/gtfsrt/vehicles` | Live, 64 vehicles. No developer or terms page found. |
| Tri-Cities WA (Ben Franklin Transit) | `https://myride.bft.org/Realtime/GTFS_VehiclePositions.pb` | Live, 43 vehicles. Has an ArcGIS open data hub; its terms were not checked. |
| Salem (Cherriots) | `https://cherriots.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition` | Live, 32 vehicles. The Data Licensing Agreement covers schedule data only and says it "does not contain real-time information". |
| Modesto (StanRTA) | `https://max.availtec.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition` | Live, 28 vehicles. No terms found. |
| Montebello | `https://mbl.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition` | Live, 25 vehicles. No terms found. |
| Yolo County (Yolobus) | `https://avl.yctd.org/RealTime/GTFS_VehiclePositions.pb` | Live, 13 vehicles. No terms found. |
| Flagstaff (Mountain Line) | `https://mountainline.syncromatics.com/gtfs-rt/vehiclepositions` | Live, 10 vehicles. No terms found. |
| Merced (The Bus) | `https://thebuslive.com/gtfs-rt/vehiclepositions` | Live, 9 vehicles. A GTFS disclaimer PDF exists, not read. |
| Commerce | `https://citycommbus.com/gtfs-rt/vehiclepositions` | Live, 6 vehicles. No terms found. |
| El Paso (Sun Metro) | `https://data.peaktransit.com/gtfsrt/193/VehiclePosition.pb` | Live, 4 vehicles. No terms found. |
| Medford (RVTD) | `https://gtfsrt.rvtd.cadavl.com/ProfilGtfsRt2_0RSProducer-RVTD/VehiclePosition.pb` | Live, 1 vehicle. No terms found. |
| Pasadena (Foothill Transit) | `https://foothill_3rdparty.rideralerts.com/myStop/GTFS-Realtime.ashx?&Type=TripUpdate` | TripUpdates live (312 trips); the VehiclePosition feed is empty. The developer licence page did not load. |
| Fort Worth (Trinity Metro) | static only | The GTFS page's legal notice covers static data; no realtime feed is published there. |
| Albuquerque (ABQ RIDE) | `data.cabq.gov` | The guessed GTFS-RT path timed out; the city's terms require a fixed disclaimer. |

### Not reachable or not usable

| Target | Finding |
|---|---|
| Austin (CapMetro) | Built and matched (186 of 186 vehicles in bounds, licence: CapMetro Open Data License Agreement on capmetro.org/metrolabs), then **removed**: `https://data.texas.gov/download/eiei-9rpf/application%2Foctet-stream` answers with two redirects ending on a signed URL at `sa-core-blob-storage-us-east-1-fedramp-prod.s3-fips.us-east-1.amazonaws.com`. The relay runs with `--allow-net` limited to the hosts named in RAW (`HOSTS` in relay/rail.mjs), so the redirect target would be refused. Needs that host allowed in the relay unit (a change outside a wave's files); then re-add: static `https://data.texas.gov/download/r4v4-vz24/application/zip`, bounds `[[-97.86,30.17],[-97.62,30.45]]`, modes 0 and 3, about 0.9 MB. |
| Sacramento (SacRT) | Licence fine ([Transit Data Portal](https://www.sacrt.com/transit-data-portal/)) and `https://bustime.sacrt.com/gtfsrt/vehicles` is live (61 vehicles), but the static feed `https://apps.sacrt.com/gtfs/srtd/google_transit.zip` timed out on three attempts, so no timetable could be built. **Try again first in the next wave.** |
| Orange County (OCTA) | `api.octa.net` (both feeds) and octa.net: connection timeout. |
| Tucson (Sun Tran) | suntran.com links `https://GTFS-RT.suntran.com/.../TrapezeRealTimeFeed.pb`: connection timeout; the `/gtfs/` terms page is 404. |
| Salt Lake City (UTA) | `apps.rideuta.com/tms/gtfs/Vehicle`: 403; developer.rideuta.com does not resolve. |
| San Antonio (VIA) | `gtfs.viainfo.net`: connection timeout. |
| Anchorage (People Mover) | Catalog feed is a third party's (`codeforanchorage.org`), http only, timeout over https. Not official. |
| Vancouver WA (C-TRAN) | `gtfs-rt.c-tran.org` over https: 521. Catalog URL is http only. |
| Santa Monica (Big Blue Bus) | `gtfs.bigbluebus.com/vehiclepositions.bin`: 15 bytes, header dated April 2025. Dead. |
| Pasadena Transit | TripUpdate feed answers with no usable entities. |
| Monterey (MST) | Catalog feed is a bare IP over http; no https equivalent found. |
| Eugene (LTD) | Catalog TripUpdate URL 404; the "VehiclePosition" row points at a zip. |
| Missoula (Mountain Line) | `bt.mountainline.com`: connection timeout. |
| Dallas (DART), Oklahoma City (EMBARK), Colorado Springs, Long Beach, Bakersfield (GET), Fresno (FAX) | Guessed endpoints 404, unresolved or timed out; no official realtime URL found. DART's legal notices are at dart.org/transitdata/legalnotices.asp. |
| Small vendor-hosted feeds in the catalog (Clovis, Monterey Park, West Hollywood, Emeryville, Mountain View, Redondo Beach, Sandy, Wilsonville, Clackamas, Bozeman, Boulder Via) | Not probed: shuttle-sized systems on passio3 / tripshot hosts with no licence in the catalog. |

## Method

- Discovery: MobilityData's catalog CSV (`sources.csv`, keyless GTFS-RT rows joined to their static feed's state),
  then the operators' own developer pages.
- Probe: each `.pb` fetched once and decoded in memory by `site/rt.mjs` `tripUpdates()`; no `.pb` was written to disk.
- Build: `python3 -I scripts/transit.py <zip> <slug> 20261207` per city, one at a time.
- Match: live trip ids against `rt-index.json` (`pre` + `i`), vehicles counted inside the city's bounds.

Deviations from the wave's recipe, both forced by the task's sandbox:

- Static zips were kept in the gitignored `build/tmp-transit-us-west/` inside the worktree (the prescribed
  `/mnt/linux-data/tiny-maps/tmp-transit-us-west/` is read-only there), and deleted after each build.
- `scripts/transit_registry.py --prepare` writes feeds.json and the three blocks, then stops with a
  `FileNotFoundError` in its size summary when a city has no `transit2.json` yet. Its output is complete at that
  point; the final run without `--prepare` exits 0.

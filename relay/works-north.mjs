// Public traffic works in the US and Canada. The registry, licence links and the feeds left out are in
// docs/roadworks-north.md. One fixed request per area. Each road event starts at a point the publisher supplied.
import { localTime } from "./works-time.mjs";
import { csv } from "./works-csv.mjs";

const cc0 = "https://creativecommons.org/publicdomain/zero/1.0/";
const inWindow = (now, start, end) => Number.isFinite(start) && Number.isFinite(end) && start <= now && now < end;
function at(g) {
  const p = g?.type === "Point" ? g.coordinates : ["LineString", "MultiPoint"].includes(g?.type) ? g.coordinates?.[0] : null;
  if (Number.isFinite(p?.[0]) && Number.isFinite(p[1])) return { lon: p[0], lat: p[1] };
}
function coords(x, y) {
  if (+x >= -180 && +x < 0 && +y > 0 && +y <= 90) return { lon: +x, lat: +y };
}

// Public WZDx v4 feeds must use CC0. Older versions name the header road_event_feed_info. Some systems
// omit event_status even on an active closure. Require both dates, and a fresh snapshot in all cases.
function wzdx(text, now) {
  const data = JSON.parse(text), info = data.feed_info || data.road_event_feed_info;
  const stamp = Date.parse(info?.update_date);
  if (!/^4\.[012]$/.test(info?.version) || ("license" in info && info.license !== cc0 && info.license !== cc0.slice(0, -1))
    || !Number.isFinite(stamp) || stamp < now - 2 * 3600000 || stamp > now + 300000) return [];
  const out = [];
  for (const f of data.features) {
    const p = f?.properties, c = p?.core_details;
    if (c?.event_type !== "work-zone" || (p.event_status && p.event_status !== "active")) continue;
    const start = localTime(p.start_date, "UTC"), end = localTime(p.end_date, "UTC");
    if (!inWindow(now, start, end)) continue;
    const point = at(f.geometry);
    const road = (Array.isArray(c.road_names) && c.road_names[0]) || c.name;
    const detail = c.description?.trim() || c.name || p.vehicle_impact?.replaceAll("-", " ");
    if (!point || !road || !detail || /^(mowing|seasonal closure|special event)\b/i.test(detail)) continue;
    out.push({ ...point, road, detail, start, end });
  }
  return out;
}

// From the USDOT registry. Kansas uses the final KDOT host. Maricopa's feed also carries statewide ADOT works.
const states = [
  ["az", "Maricopa County DOT", [-114.9, 31.3, -109, 37.1], "Phoenix", "https://wzdxapi.aztech.org/construction"],
  ["de", "Delaware DOT", [-75.9, 38.4, -75, 39.9], "New_York", "https://wzdx.e-dot.com/del_dot_feed_wzdx_v4.1.geojson"],
  ["fl", "Florida DOT", [-87.7, 24.3, -79.9, 31.1], "New_York", "https://api.depot.fdot.gov/wzdx-latest"],
  ["id", "Idaho DOT", [-117.3, 41.9, -111, 49.1], "Boise", "https://511.idaho.gov/api/wzdx"],
  ["in", "Indiana DOT", [-88.2, 37.7, -84.7, 41.9], "Indiana/Indianapolis", "https://in.carsprogram.org/carsapi_v1/api/wzdx"],
  ["ks", "Kansas DOT", [-102.1, 36.9, -94.5, 40.1], "Chicago", "https://kscars.kandrive.gov/carsapi_v1/api/wzdx"],
  ["ky", "Kentucky Transportation Cabinet", [-89.6, 36.4, -81.9, 39.2], "Kentucky/Louisville", "https://storage.googleapis.com/kytc-its-2020-openrecords/public/feeds/WZDx/kytc_wzdx_v4.1.geojson"],
  ["la", "Louisiana DOTD", [-94.1, 28.8, -88.7, 33.1], "Chicago", "https://wzdx.e-dot.com/la_dot_d_feed_wzdx_v4.1.geojson"],
  ["md", "Maryland DOT SHA", [-79.6, 37.8, -75, 39.8], "New_York", "https://filter.ritis.org/wzdx_v4.1/mdot.geojson"],
  ["mn", "Minnesota DOT", [-97.3, 43.4, -89.4, 49.5], "Chicago", "https://mn.carsprogram.org/carsapi_v1/api/wzdx"],
  ["mo", "Missouri DOT", [-95.9, 35.9, -89, 40.7], "Chicago", "https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json"],
  ["ms", "Mississippi DOT", [-91.7, 30.1, -88, 35.1], "Chicago", "https://api.mdottraffic.com/prod/v3/data/wzdx"],
  ["nd", "North Dakota DOT", [-104.1, 45.9, -96.5, 49.1], "Chicago", "https://travelfiles.dot.nd.gov/geojson_nc/wzdx_geojson.json"],
  ["nj", "NJIT · TRANSCOM", [-75.7, 38.8, -73.8, 41.4], "New_York", "https://smartworkzones.njit.edu/nj/wzdx"],
  ["sd", "South Dakota DOT", [-104.1, 42.4, -96.4, 46.1], "Chicago", "https://sd.cdn.iteris-atis.com/wzdx/sd_wzdx_v1.geojson"],
  ["wa", "Washington State DOT", [-124.9, 45.4, -116.8, 49.1], "Los_Angeles", "https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed"],
  ["nh-vt-me", "NHDOT · VTrans · MaineDOT", [-73.5, 42.6, -66.8, 47.6], "New_York", "https://api.dx.ne-compass.com/wzdx-latest/"],
];

// Caltrans also lists the next seven days. 10-97 means crews have started setting out cones, 10-98 and
// 10-22 are finished and cancelled. CSV keeps even the Los Angeles district under the relay's size limit.
function caltrans(text, now) {
  const out = [];
  for (const get of csv(text)) {
    if (get("isCode1097") !== "true" || get("isCode1098") !== "false" || get("isCode1022") !== "false") continue;
    const stamp = +get("recordEpoch") * 1000;
    if (!(stamp >= now - 3600000 && stamp <= now + 300000)) continue;
    const start = +get("closureStartEpoch") * 1000, end = +get("closureEndEpoch") * 1000;
    const point = coords(get("beginLongitude"), get("beginLatitude")), work = get("typeOfWork");
    if (!point || !start || !inWindow(now, start, end) || !work || /event|parade|sweeping|encampment|filming|snow removal/i.test(work)) continue;
    const detail = [work, get("typeOfClosure"), get("beginLocationName"), get("beginNearbyPlace")].filter(Boolean).join(" · ");
    const road = get("beginRoute") || get("beginLocationName") || get("beginNearbyPlace");
    if (road) out.push({ ...point, road, detail, start, end });
  }
  return out;
}
const districts = [
  [-124.5, 38.7, -122.3, 42.1], [-123.8, 39.5, -119.9, 42.1], [-122.9, 38, -119.9, 40.6],
  [-123.6, 36.8, -121.1, 38.95], [-122.4, 34.3, -118.9, 37.4], [-121, 34.7, -118, 37.9],
  [-119.5, 33.65, -117.6, 34.9], [-117.9, 33.4, -114, 35.85], [-119.8, 34.7, -115.5, 38.75],
  [-121.7, 36.7, -118.9, 38.95], [-117.65, 32.4, -114.4, 33.55], [-118.2, 33.35, -117.4, 34],
];

// The DriveBC interval endpoints are UTC without the Z. E.g. a start at 09:00 PDT is sent as 16:00.
// Its construction category also contains seasonal shutdowns and other unrelated closures.
function bc(text, now) {
  const out = [];
  for (const e of JSON.parse(text).events) {
    if (e.status !== "ACTIVE" || e.event_type !== "CONSTRUCTION" || !/work|construct|repai|pav(e|ing)|maintenance|resurfac|install/i.test(e.description)
      || /permanently closed|seasonal closure/i.test(e.description)) continue;
    const point = at(e.geography);
    if (!point) continue;
    for (const interval of e.schedule?.intervals || []) {
      const [a, b] = interval.split("/"), start = localTime(a, "UTC"), end = localTime(b, "UTC");
      if (start == null || start > now || b == null || (b && (!end || end <= now))) continue;
      const r = e.roads?.[0];
      out.push({ ...point, road: r?.name === "Other Roads" ? r.from : r?.name, detail: e.description, start, end });
      break;
    }
  }
  return out;
}

function quebec(text, now) {
  const out = [], zone = "America/Toronto";
  const weekday = new Intl.DateTimeFormat("en", { timeZone: zone, weekday: "short" }).format(now);
  const weekend = weekday === "Sun" || weekday === "Sat";
  for (const f of JSON.parse(text).features) {
    const p = f.properties, point = at(f.geometry);
    if (!point || !p?.identificationDesTravaux) continue;
    if (p.entraveType?.includes(weekend ? "(semaine)" : "(fin de semaine)")) continue;
    const start = localTime(p.debut?.replaceAll("/", "-"), zone), end = localTime(p.fin?.replaceAll("/", "-"), zone);
    if (!inWindow(now, start, end)) continue;
    out.push({ ...point, road: p.routeAutoroute || p.localisation, detail: p.descriptionAnglais || p.descriptionFrancais, start, end });
  }
  return out;
}

function saguenay(text, now) {
  const out = [];
  for (const f of JSON.parse(text).features) {
    const p = f.properties, point = at(f.geometry);
    if (!point || !p?.type?.startsWith("Travaux")) continue;
    const start = localTime(p.date_debut, "America/Toronto"), end = localTime(p.date_fin, "America/Toronto");
    if (inWindow(now, start, end)) out.push({ ...point, road: p.localisation, detail: p.description || p.etat, start, end });
  }
  return out;
}

// Toronto gives an overall time span and daily hours. A night shift may have begun yesterday.
function toronto(text, now) {
  const out = [], zone = "America/Toronto", days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const day = Date.parse(new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(now));
  const iso = (d) => new Date(d).toISOString().slice(0, 10);
  for (const e of JSON.parse(text).Closure) {
    if (e.expired || !(e.type === "CONSTRUCTION" || e.subType === "ROAD_CLOSED_CONSTRUCTION")) continue;
    const point = coords(e.longitude, e.latitude), from = +e.startTime, to = +e.endTime;
    if (!point || !from || !inWindow(now, from, to)) continue;
    const row = { ...point, road: e.road, detail: e.description || e.name, start: from, end: to };
    if (e.workPeriod === "Continuous") { out.push(row); continue; }
    for (const d of [day, day - 86400000]) {
      const times = e.scheduleEveryday || e["schedule" + days[new Date(d).getUTCDay()]];
      if (!/^\d\d:\d\d-\d\d:\d\d$/.test(times)) continue;
      const [a, b] = times.split("-"), start = localTime(iso(d) + "T" + a, zone);
      const end = localTime(iso(b <= a ? d + 86400000 : d) + "T" + b, zone);
      if (inWindow(now, start, end)) {
        out.push({ ...row, start: Math.max(start, from), end: Math.min(end, to) });
        break;
      }
    }
  }
  return out;
}

function edmonton(text, now) {
  const out = [], zone = "America/Edmonton";
  for (const e of JSON.parse(text)) {
    const point = at(e.point);
    if (!point || e.status !== "Current" || e.activity_type !== "Construction") continue;
    const start = localTime(e.start_date?.slice(0, 10), zone), end = localTime(e.finish_date?.slice(0, 10), zone, true);
    if (inWindow(now, start, end)) out.push({ ...point, road: e.on_street, detail: e.details || e.description, start, end });
  }
  return out;
}

function winnipeg(text, now) {
  const out = [], zone = "America/Winnipeg", today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(now);
  const clock = (s) => s?.replace(/^(\d\d):(\d\d) (AM|PM)$/, (_, h, m, ap) => String(+h % 12 + (ap === "PM" ? 12 : 0)).padStart(2, "0") + ":" + m);
  for (const e of JSON.parse(text)) {
    if (e.status !== "Current" || !/\b(construction|repair|work|maintenance|reconstruction)\b/i.test(e.traffic_effect)) continue;
    const point = coords(e.longitude, e.latitude);
    let start = localTime(e.date_closed_from?.slice(0, 10), zone), end = localTime(e.date_closed_to?.slice(0, 10), zone, true);
    if (!point || !inWindow(now, start, end)) continue;
    if (e.time_closed_from !== "12:00 AM" || e.time_closed_to !== "12:00 AM") {
      start = localTime(today + "T" + clock(e.time_closed_from), zone);
      end = localTime(today + "T" + clock(e.time_closed_to), zone);
      if (!inWindow(now, start, end)) continue;
    }
    out.push({ ...point, road: e.primary_street, detail: e.traffic_effect, start, end });
  }
  return out;
}

function ogl(place, licenseUrl) {
  const license = "Open Government Licence – " + place;
  return { license, licenseUrl, credit: "Contains information licensed under the " + license + "." };
}

export const feeds = [
  ...states.map(([state, name, box, zone, url]) => ({
    id: "us-" + state, name, box, zone: "America/" + zone, url, parse: wzdx,
    href: "https://data.transportation.gov/d/69qe-yiui", license: "CC0 1.0", licenseUrl: cc0,
  })),
  ...districts.map((box, i) => ({
    id: "us-ca-" + (i + 1), name: "Caltrans · District " + (i + 1), box, zone: "America/Los_Angeles", parse: caltrans,
    url: "https://cwwp2.dot.ca.gov/data/d" + (i + 1) + "/lcs/lcsStatusD" + String(i + 1).padStart(2, "0") + ".csv",
    href: "https://cwwp2.dot.ca.gov/lane-closure.html", license: "Caltrans Conditions of Use", licenseUrl: "https://dot.ca.gov/conditions-of-use",
  })),
  { id: "ca-bc", name: "DriveBC", box: [-139.2, 48, -114, 60.1], zone: "America/Vancouver", parse: bc,
    href: "https://api.open511.gov.bc.ca/help", url: "https://api.open511.gov.bc.ca/events?format=json&event_type=CONSTRUCTION&status=ACTIVE&limit=500",
    ...ogl("British Columbia", "https://www2.gov.bc.ca/gov/content/data/policy-standards/data-policies/open-data/open-government-licence-bc") },
  { id: "ca-qc", name: "Québec 511 · MTMD", box: [-79.8, 44.9, -57, 55.1], zone: "America/Toronto", parse: quebec,
    href: "https://www.donneesquebec.ca/recherche/dataset/travaux-routiers",
    url: "https://ws.mapserver.transports.gouv.qc.ca/swtq?service=wfs&version=2.0.0&request=getfeature&typename=ms:chantiers_mtmdet&outfile=TravauxRoutiers&srsname=EPSG:4326&outputformat=geojson",
    license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", credit: "Adapté de Travaux routiers · Ministère des Transports et de la Mobilité durable · Données Québec" },
  { id: "ca-toronto", name: "City of Toronto", box: [-79.7, 43.55, -79.08, 43.9], zone: "America/Toronto", parse: toronto,
    href: "https://open.toronto.ca/dataset/road-restrictions/", url: "https://secure.toronto.ca/opendata/cart/road_restrictions/v3?format=json",
    ...ogl("Toronto", "https://open.toronto.ca/open-data-licence/") },
  { id: "ca-edmonton", name: "City of Edmonton", box: [-113.8, 53.3, -113.2, 53.8], zone: "America/Edmonton", parse: edmonton,
    href: "https://data.edmonton.ca/d/k4tx-5k8p", url: "https://data.edmonton.ca/resource/k4tx-5k8p.json?status=Current&activity_type=Construction&$limit=5000",
    ...ogl("Edmonton", "https://data.edmonton.ca/stories/s/Open-Government-Licence-Edmonton/msh8-if28/") },
  { id: "ca-winnipeg", name: "City of Winnipeg", box: [-97.4, 49.7, -96.9, 50.1], zone: "America/Winnipeg", parse: winnipeg,
    href: "https://data.winnipeg.ca/d/h367-iifg",
    url: "https://data.winnipeg.ca/resource/h367-iifg.json?status=Current&$limit=5000&$select=lane_closure_id,primary_street,traffic_effect,date_closed_from,date_closed_to,time_closed_from,time_closed_to,longitude,latitude,status",
    ...ogl("Winnipeg", "https://data.winnipeg.ca/stories/s/Open-Data-Licence/rwzh-4ijx/") },
  { id: "ca-saguenay", name: "Ville de Saguenay", box: [-71.6, 48.15, -70.75, 48.65], zone: "America/Toronto", parse: saguenay,
    href: "https://www.donneesquebec.ca/recherche/dataset/sag_entrave_a_la_circulation",
    url: "https://www.donneesquebec.ca/recherche/dataset/221d146e-f285-4eb4-9f47-09b4b36cc429/resource/6df36e69-fdfd-43ea-bcea-ec41525b6c86/download/sag_chantiers511.geojson",
    license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", credit: "Adapté de Chantiers - 511 · Ville de Saguenay · Données Québec" },
];

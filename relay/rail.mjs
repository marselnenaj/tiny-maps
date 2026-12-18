// The train relay: one small server that asks the open real-time train feeds of Europe for their trains, each at most
// once per its own interval for everyone, and hands the map's visitors how late the trains in their view run, or where
// they are. No visitor asks a feed directly (docs/trains-europe.md, "Real time"). A feed is only read while someone
// looked at its trains in the last minute and a half: nobody looking, no request at all.
//
//   deno run --allow-net=<the feeds' hosts>,127.0.0.1:8792 --allow-env relay/rail.mjs
//   RAIL_PORT=8792                     port (127.0.0.1 unless RAIL_HOST says otherwise)
//   RAIL_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at   the pages allowed to read it (CORS)
//   RAIL_SOURCES=fi,no,es,fr,eu        which feeds (all by default)
//   RAIL_TRUST_PROXY=1                 behind a Cloudflare Tunnel: the visitor's address from CF-Connecting-IP
//   RAIL_CLIENT=tiny-maps-relay        the name the feeds that ask for one are told (Digitraffic-User, ET-Client-Name)
// local/serve.mjs runs the same code inside the portable app, under /rail on its own address.
//
// GET /raw/<feed> (RAW below): a city's whole real-time feed as the operator gives it, for the maps that decode it
// themselves (Oslo: site/rt.mjs), read once per its interval for everyone while someone asks. Krefeld's (Transitous,
// JSON) also within a budget a UTC day, paced to last the day; /health shows its readings today and its interval now.
//
// GET /tfl?s=<stop>,<stop>,... (TFL below): London's buses, TfL's arrival predictions at those stops (at most 12), each
// stop read at most every 30 s for every map together and all of them within TfL's limit a minute. Answer:
// { now, credit, s: {stop: [seconds since 1970 of the reading, [[line, vehicle, expected arrival in seconds since 1970]]]} }
// (only stops with a reading under three minutes old; none: 503 "no reading")
//   TFL_APP_KEY=... or TFL_KEY_FILE=...  a TfL app key (else tfl.key under systemd's $CREDENTIALS_DIRECTORY, from the
//                                       unit's LoadCredential=); without one the anonymous limit. Never printed
//   TFL_PER_MIN=40                     requests a minute to TfL (default 40 without a key, 400 with one)
//   RAIL_TFL=off                       no London
//
// The answer to GET /?b=west,south,east,north&n=fi:12.45,no:601 (the trains' numbers in view per feed, the map asks
// for them): { now, src: {id: {credit, licence, url, at}}, t: [[feed, number, seconds late or null, lon or null, lat or
// null, seconds since 1970 of the reading]] }: the trains asked for by number (a feed is only
// read while the map asks for its trains).

const env = (k, d = "") => { try { return Deno.env.get(k) ?? d; } catch { return d; } };
// The visitor's address only as a pseudonym (as relay/api.mjs counts): a hash with a key that lives in memory alone and
// is new every day and at every start; one IPv6 subscriber, a whole /64, is one. No address is kept anywhere, only the
// counts under the pseudonym, and those are dropped as soon as they have run out
function ipv6Prefix(raw) {
  const ip = String(raw || "?").trim();
  if (!ip.includes(":")) return ip;
  const parts = ip.split("::");
  if (parts.length > 2) return ip;
  const head = parts[0] ? parts[0].split(":") : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  const fill = parts.length === 2 ? Math.max(0, 8 - head.length - tail.length) : 0;
  return [...head, ...Array(fill).fill("0"), ...tail].slice(0, 4).map((h) => (parseInt(h, 16) || 0).toString(16)).join(":");
}
export function pseudonyms(clock = Date.now) {
  let key = null, day = NaN;
  return async (ip) => {
    ip = ipv6Prefix(ip);
    const d = Math.floor(clock() / 86400000);
    if (d !== day || !key) { key = crypto.getRandomValues(new Uint8Array(32)); day = d; }
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([...key, ...new TextEncoder().encode(ip)])));
    return "p" + [...h.subarray(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
  };
}
async function readBounded(res, maxBytes) {
  const cl = Number(res.headers.get("Content-Length") || 0);
  if (cl > maxBytes) { await res.body?.cancel(); throw new Error("response too large"); }
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); throw new Error("response too large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

/* ---------- GTFS-Realtime, enough of it: TripUpdates and VehiclePositions ---------- */
function* fields(b, i = 0, end = b.length) {
  if (end > b.length || i < 0 || i > end) throw new Error("protobuf bounds");
  while (i < end) {
    let key = 0, s = 0, x;
    do {
      if (i >= end || s >= 70) throw new Error("protobuf varint");
      x = b[i++]; key += (x & 0x7f) * 2 ** s; s += 7;
    } while (x >= 0x80);
    const f = Math.floor(key / 8), w = key & 7;
    if (w === 0) {
      // (a negative int32, a train early, comes as a ten-byte varint: read its low 32 bits as signed)
      let lo = 0; s = 0;
      do {
        if (i >= end || s >= 70) throw new Error("protobuf varint");
        x = b[i++]; if (s < 32) lo += (x & 0x7f) * 2 ** s; s += 7;
      } while (x >= 0x80);
      lo %= 2 ** 32;
      yield [f, w, lo >= 2 ** 31 && s > 35 ? lo - 2 ** 32 : lo];
    } else if (w === 2) {
      let n = 0; s = 0;
      do {
        if (i >= end || s >= 70) throw new Error("protobuf length");
        x = b[i++]; n += (x & 0x7f) * 2 ** s; s += 7;
      } while (x >= 0x80);
      if (!Number.isSafeInteger(n) || n < 0 || i + n > end) throw new Error("protobuf length bounds");
      yield [f, w, i, i + n]; i += n;
    } else if (w === 1) { if (i + 8 > end) throw new Error("protobuf fixed64"); yield [f, w, i]; i += 8; }
    else if (w === 5) { if (i + 4 > end) throw new Error("protobuf fixed32"); yield [f, w, i]; i += 4; }
    else throw new Error("protobuf wire type " + w);
  }
}
const dec = new TextDecoder();
const str = (b, a, e) => dec.decode(b.subarray(a, e));
const f32 = (b, i) => { if (i + 4 > b.length) throw new Error("protobuf f32"); return new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true); };
// the entities of a FeedMessage: { trip: {id, route, start, date}, label, delay, x, y, ts, stops: [[stop, delay]] }
export function gtfsRt(b) {
  const out = [];
  for (const [f, w, a, e] of fields(b)) {
    if (f !== 2 || w !== 2) continue;
    const ent = { trip: {}, stops: [] };
    for (const [g, gw, ga, ge] of fields(b, a, e)) {
      if (gw !== 2 || (g !== 3 && g !== 4)) continue;
      // TripUpdate (3) or VehiclePosition (4)
      for (const [h, hw, ha, he] of fields(b, ga, ge)) {
        if (h === 1 && hw === 2) for (const [k, kw, ka, ke] of fields(b, ha, he)) {
          if (kw !== 2) continue;
          if (k === 1) ent.trip.id = str(b, ka, ke); else if (k === 5) ent.trip.route = str(b, ka, ke); else if (k === 2) ent.trip.start = str(b, ka, ke); else if (k === 3) ent.trip.date = str(b, ka, ke);
        }
        else if (g === 3 && h === 2 && hw === 2) {
          // StopTimeUpdate: stop id (4), arrival (2) / departure (3) StopTimeEvent with delay (1)
          // (and the event's time, 2: which stop is still ahead; the departure's where both are given)
          let stop = "", delay = null, time = null;
          for (const [k, kw, ka, ke] of fields(b, ha, he)) {
            if (k === 4 && kw === 2) stop = str(b, ka, ke);
            else if ((k === 2 || k === 3) && kw === 2) for (const [m, mw, mv] of fields(b, ka, ke)) { if (m === 1 && mw === 0) delay = mv; else if (m === 2 && mw === 0) time = mv; }
          }
          if (delay != null) ent.stops.push(time != null ? [stop, delay, time] : [stop, delay]);
        }
        else if (g === 3 && h === 5 && hw === 0) ent.delay = ha;
        else if ((h === 3 && g === 3 || h === 8 && g === 4) && hw === 2) for (const [k, kw, ka, ke] of fields(b, ha, he)) { if (k === 2 && kw === 2) ent.label = str(b, ka, ke); else if (k === 1 && kw === 2) ent.vid = str(b, ka, ke); }
        else if (g === 4 && h === 2 && hw === 2) for (const [k, kw, ka] of fields(b, ha, he)) { if (k === 1 && kw === 5) ent.y = f32(b, ka); else if (k === 2 && kw === 5) ent.x = f32(b, ka); }
        else if (h === 4 && hw === 0 && g === 3) ent.ts = ha;
        else if (h === 5 && hw === 0 && g === 4) ent.ts = ha;
      }
      // (TripUpdate's own delay field is 5, its timestamp 4; VehiclePosition's timestamp 5)
    }
    out.push(ent);
  }
  return out;
}

/* ---------- the feeds ---------- */
// Per feed: the credit and licence the card names, how often it may be read (every, ms), what to fetch and how to turn
// it (and the time now, seconds since 1970) into trains: [{ n: the train number as the timetable has it, d: seconds late or null, x, y: its place or null,
// ts }]. The hosts are named in the deploy notes (docs/trains-europe.md) for --allow-net
const CLIENT = env("RAIL_CLIENT", "tiny-maps-relay");
// (Entur parses its header as company-application: an underscore inside the company)
const ENTUR_CLIENT = env("RAIL_ENTUR_CLIENT", "tiny_maps-relay");
// (how late it runs: at the first stop still ahead, by the update's own times, past the last stop its delay. SNCF's
// updates name every stop of the trip, those passed too, so the first one named is the start's (checked 7 Dec by day:
// SNCF's TGV 9242 0 s at its start, 600 s at the stop ahead; 151 of 1,405 trains late now against 79 by the first
// stop). Eurostar's give no times, only the start's and the end's delay by stop sequence ("9008": 0, then 600): the
// last one named, the delay it is expected to arrive with. Without stops the trip's own delay)
const lastDelay = (e, now) => {
  if (!e.stops.length) return e.delay ?? null;
  if (e.stops.every((s) => s[2] == null)) return e.stops[e.stops.length - 1][1];
  const ahead = e.stops.find((s) => s[2] != null && s[2] >= now);
  return (ahead || e.stops[e.stops.length - 1])[1];
};
// (Entur: the train number in the trip's id, as the timetable takes it (scripts/rail_feeds.py num_re): Vy's
// "VYG:ServiceJourney:2234_905608-R", Go-Ahead's "707-LOD_73724-R", Flytoget's "1-2614-3742-20261207" (3742); the
// vehicle id names Vy's train ("2234-2026-12-07") but Flytoget's and Go-Ahead's unit ("78-08", "73-02"))
const enturNum = (e) => {
  const m = String(e.trip.id || "").match(/ServiceJourney:(?:\d+-\d+-)?(\d+)[_-]/) || String(e.vid || "").match(/^(\d+)-\d{4}-\d\d-\d\d$/);
  return m ? String(Number(m[1])) : null;
};
// (the train number in an operator's trip id: SNCF's "OCESN6201F..." and the like, the first run of three to six digits)
const numIn = (s) => { const m = String(s || "").match(/(\d{3,6})/); return m ? String(Number(m[1])) : null; };
export const FEEDS = {
  // Finland: Fintraffic's Digitraffic, every train's GPS point (CC BY 4.0; 60 requests a minute per address without
  // the Digitraffic-User header, more with it; gzip is mandatory: Deno's fetch asks for it and unpacks it)
  fi: {
    credit: "Fintraffic / digitraffic.fi", licence: "CC BY 4.0", url: "https://www.digitraffic.fi/en/railway-traffic/",
    every: 15000, box: [19.0, 59.5, 31.6, 70.1],
    fetch: [{ url: "https://rata.digitraffic.fi/api/v1/train-locations/latest", headers: { "Digitraffic-User": CLIENT }, kind: "json" }],
    parse: ([locs]) => (locs || []).map((t) => ({ n: String(t.trainNumber), d: null, x: t.location?.coordinates?.[0] ?? null, y: t.location?.coordinates?.[1] ?? null, ts: Date.parse(t.timestamp) / 1000 })),
  },
  // Norway: Entur's GTFS-Realtime vehicle positions of the railway operators (Vy, Flytoget, Go-Ahead; NLOD 2.0),
  // filtered by data source (the national feed is 16 MB); the vehicle's id is its train number and the date
  // ("605-2026-12-06"). ET-Client-Name names the client, a stable company-application pair. SJ Nord has no positions
  no: {
    credit: "Entur", licence: "NLOD 2.0", url: "https://developer.entur.org/",
    every: 20000, box: [4.5, 57.9, 31.2, 71.2],
    fetch: ["VYG", "FLT", "GOA"].map((ds) => ({ url: `https://api.entur.io/realtime/v1/gtfs-rt/vehicle-positions?datasource=${ds}`, headers: { "ET-Client-Name": ENTUR_CLIENT }, kind: "pb" })),
    parse: (lists) => lists.flat().map((e) => ({ n: enturNum(e), d: null, x: e.x ?? null, y: e.y ?? null, ts: e.ts || null })).filter((t) => t.n && t.x != null),
  },
  // Spain: Renfe's GTFS-Realtime positions, Cercanías every 20 s and the long-distance trains (AVE, Alvia, Larga and
  // Media Distancia) every 15 s (CC BY 4.0, "Renfe Operadora"); the number from the vehicle's label or the trip
  es: {
    credit: "Renfe Operadora", licence: "CC BY 4.0", url: "https://data.renfe.com/",
    every: 30000, box: [-9.4, 35.9, 3.4, 43.9],
    fetch: ["vehicle_positions_LD.pb", "vehicle_positions.pb"].map((f) => ({ url: "https://gtfsrt.renfe.com/" + f, headers: {}, kind: "pb" })),
    // (its positions carry no time of their own (checked 7 Dec): the reading's, the map draws a position only with one)
    parse: (lists, now) => lists.flat().map((e) => ({ n: numIn(e.label) || numIn(e.trip.id), d: null, x: e.x ?? null, y: e.y ?? null, ts: e.ts || now })).filter((t) => t.n && t.x != null),
  },
  // France: SNCF Voyageurs' GTFS-Realtime trip updates through transport.data.gouv.fr's proxy (ODbL 1.0: shown on a
  // map, not passed on as a database); the train number in the trip id ("OCESN3970F..."); TGV and Intercités for sure,
  // TER not guaranteed; the next hour, every two minutes
  fr: {
    credit: "SNCF Voyageurs", licence: "ODbL 1.0", url: "https://transport.data.gouv.fr/datasets/horaires-sncf",
    every: 60000, box: [-5.2, 41.3, 9.6, 51.1],
    fetch: [{ url: "https://proxy.transport.data.gouv.fr/resource/sncf-gtfs-rt-trip-updates", headers: {}, kind: "pb" }],
    parse: ([tu], now) => (tu || []).map((e) => ({ n: numIn(e.trip.id), d: lastDelay(e, now), x: null, y: null, ts: e.ts || null })).filter((t) => t.n && t.d != null),
  },
  // Eurostar: its GTFS-Realtime trip updates, every 30 s (Licence Ouverte 2.0); the number in the trip id ("9006-1207")
  eu: {
    credit: "Eurostar", licence: "Licence Ouverte 2.0", url: "https://transport.data.gouv.fr/datasets/eurostar-gtfs",
    every: 60000, box: [-0.5, 48.5, 7.5, 52.6],
    fetch: [{ url: "https://integration-storage.dm.eurostar.com/gtfs-prod/gtfs_rt_v2.bin", headers: {}, kind: "pb" }],
    parse: ([tu], now) => (tu || []).map((e) => ({ n: numIn(e.vid) || numIn(e.trip.id), d: lastDelay(e, now), x: null, y: null, ts: e.ts || null })).filter((t) => t.n && t.d != null),
  },
};
// Whole feeds handed on as they are, for the cities whose map decodes them itself (site/data/feeds.json "relay"): Oslo's
// buses, trams and T-bane (Entur's TripUpdates of Ruter, NLOD 2.0, about 200 KB, updated by Entur every 15 s). Each
// open map read it every minute straight from Entur, every one under the same ET-Client-Name; here it is read once
// every `every` ms for everyone, only while a map asked in the last minute and a half, and the maps read it here
// Zagreb's trams and buses: ZET's GTFS-Realtime (TripUpdates and VehiclePositions in one reading, about 80 KB; ZET's
// open data under the Open Licence of the Republic of Croatia, no key and no stated limit, its page marks the realtime
// link as for testing). ZET's server answers no other page (no CORS): the maps read it only here
// Krefeld's trams and buses: Transitous (MOTIS 2, /api/v5/map/trips), every trip's stretches between two stops in the
// city's box from a minute ago to four minutes ahead, each with its timetable and its expected times (JSON; the real
// time is DELFI's, CC BY-SA, as Transitous's sources page names it). Transitous serves open-source, non-commercial
// projects "light on our resources" and names "Many requests (> 720 requests / 24h)" of its heavy kinds and automated
// requests as what to coordinate first: this one is read at most `budget` times a UTC day, paced so the day's budget
// lasts to its end (gap below; docs/krefeld.md). url: a function of the time, the window moving with it
// Berlin's U-Bahn, S-Bahn, trams and buses: VBB's official GTFS-Realtime TripUpdates (CC BY 4.0, "VBB Verkehrsverbund
// Berlin-Brandenburg GmbH", no key, up to 7 compressed requests a minute per IPv4 / IPv6 /64, informative User-Agent).
// Read once every 30 s (2/min) for everyone together while a Berlin map asks; CORS is also enabled on VBB's own server
// so a map falls back directly if this relay is unreachable (docs/berlin.md)
const isoAt = (ms) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace(".000Z", "Z");
export const TRANSITOUS_UA = "tiny-maps-relay/1.0 (maps.nenaj.at; +https://github.com/marselnenaj/tiny-maps)";
export const RAW = {
  "no-rut": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=RUT", headers: { "ET-Client-Name": ENTUR_CLIENT } },
  "hr-zet": { credit: "ZET", licence: "Otvorena dozvola", every: 30000, url: "https://www.zet.hr/gtfs-rt-protobuf" },
  "de-krefeld": { credit: "Transitous (DELFI e.V.)", licence: "CC BY-SA", every: 60000, budget: 700, type: "application/json",
    url: (now) => `https://api.transitous.org/api/v5/map/trips?min=51.27,6.47&max=51.43,6.7&startTime=${isoAt(now - 60000)}&endTime=${isoAt(now + 240000)}&zoom=16&precision=2`,
    headers: { "User-Agent": TRANSITOUS_UA, Accept: "application/json" } },
  "de-vbb": { credit: "VBB Verkehrsverbund Berlin-Brandenburg GmbH", licence: "CC BY 4.0", every: 30000,
    url: "https://production.gtfsrt.vbb.de/data", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "nl-ovapi": { credit: "OVapi / NDOV Loket", licence: "CC0 1.0", every: 60000,
    url: "https://gtfs.ovapi.nl/nl/vehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "it-atac": { credit: "Roma Servizi per la Mobilità (ATAC)", licence: "CC BY 4.0", every: 30000,
    url: "https://romamobilita.it/sites/default/files/rome_rtgtfs_vehicle_positions_feed.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-mbta": { credit: "MBTA / MassDOT Open Data", licence: "MassDOT Developers License", every: 25000,
    url: "https://cdn.mbta.com/realtime/VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-septa": { credit: "SEPTA Open Data", licence: "SEPTA Open Data License", every: 25000,
    url: "https://www3.septa.org/gtfsrt/septa-pa-us/Vehicle/rtVehiclePosition.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-rtd": { credit: "RTD Denver Open Data", licence: "RTD Open Data Terms", every: 25000,
    url: "https://open-data.rtd-denver.com/files/gtfs-rt/rtd/VehiclePosition.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-kcm": { credit: "King County Metro Open Data", licence: "King County Open Data Terms", every: 25000,
    url: "https://s3.amazonaws.com/kcm-alerts-realtime-prod/vehiclepositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-marta": { credit: "MARTA Open Data", licence: "MARTA Open Data Terms", every: 25000,
    url: "https://gtfs-rt.itsmarta.com/TMGTFSRealTimeWebService/vehicle/vehiclepositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "my-rapidkl": { credit: "Prasarana / Malaysia Open Data (data.gov.my)", licence: "CC BY 4.0", every: 30000,
    url: "https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana?category=rapid-bus-kl", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  // >>> wave-raw (scripts/transit_registry.py)
  "au-adelaide": { credit: "Adelaide Metro (Government of South Australia)", licence: "CC BY 4.0", every: 30000,
    url: "https://gtfs.adelaidemetro.com.au/v1/realtime/vehicle_positions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "au-qld-cns": { credit: "Translink (Queensland Government)", licence: "CC BY 4.0", every: 30000,
    url: "https://gtfsrt.api.translink.com.au/api/realtime/CNS/VehiclePositions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "au-qld-seq": { credit: "Translink (Queensland Government)", licence: "CC BY 4.0", every: 30000,
    url: "https://gtfsrt.api.translink.com.au/api/realtime/SEQ/VehiclePositions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "bg-sofia": { credit: "Sofia Urban Mobility Center", licence: "Sofia Urban Mobility Center open data terms", every: 30000,
    url: "https://gtfs.sofiatraffic.bg/api/v1/vehicle-positions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-bct": { credit: "BC Transit", licence: "BC Transit Open Data Terms of Use", every: 30000,
    url: "https://bct.tmix.se/gtfs-realtime/vehicleupdates.pb?operatorIds=48,47,46,41,13,44,22,45,10,15,12,43,18,20", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-brampton": { credit: "City of Brampton (Brampton Transit)", licence: "CC BY (City of Brampton Open Data)", every: 30000,
    url: "https://gtfs-rt-merge.prod.bt-cadavl.com/BramptonTransit/GTFS/merged_VehiclePosition.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-calgary": { credit: "The City of Calgary (Calgary Transit)", licence: "Open Government Licence – City of Calgary", every: 30000,
    url: "https://data.calgary.ca/download/am7c-qe3u/application%2Foctet-stream", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-durham": { credit: "Regional Municipality of Durham (DRT)", licence: "Regional Municipality of Durham Open Data Licence", every: 30000,
    url: "https://drtonline.durhamregiontransit.com/gtfsrealtime/VehiclePositions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-edmonton": { credit: "City of Edmonton (ETS)", licence: "City of Edmonton Open Data Terms of Use 2.1 (Open Government Licence – Edmonton)", every: 30000,
    url: "https://gtfs.edmonton.ca/TMGTFSRealTimeWebService/Vehicle/VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-grt": { credit: "Region of Waterloo (Grand River Transit)", licence: "Region of Waterloo Open Data Licence", every: 30000,
    url: "https://webapps.regionofwaterloo.ca/api/grt-routes/api/vehiclepositions/1", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-halifax": { credit: "Halifax Regional Municipality (Halifax Transit)", licence: "Open Government Licence – Halifax", every: 30000,
    url: "https://gtfs.halifax.ca/realtime/Vehicle/VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-hamilton-hsr": { credit: "City of Hamilton (HSR)", licence: "City of Hamilton Open Data Licence", every: 30000,
    url: "https://opendata.hamilton.ca/GTFS-RT/GTFS_VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-kingston": { credit: "City of Kingston (Kingston Transit)", licence: "City of Kingston Open Data Licence 1.0", every: 30000,
    url: "https://api.cityofkingston.ca/gtfs-realtime/vehicleupdates.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "ca-ttc": { credit: "TTC / City of Toronto Open Data", licence: "Open Government Licence – Toronto", every: 30000,
    url: "https://gtfsrt.ttc.ca/vehicles/position?format=binary", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "cz-idsjmk": { credit: "KORDIS JMK / DPMB (IDS JMK)", licence: "CC BY 4.0", every: 30000,
    url: "https://kordis-jmk.cz/gtfs/gtfsReal.dat", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "cz-pid": { credit: "ROPID / Golemio (Pražská integrovaná doprava)", licence: "CC BY 4.0", every: 30000,
    url: "https://api.golemio.cz/v2/vehiclepositions/gtfsrt/vehicle_positions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "es-dbus": { credit: "Dbus (Compañía del Tranvía de San Sebastián) / Open Data Euskadi", licence: "Licencia de datos abiertos MITMS", every: 30000,
    url: "https://opendata.euskadi.eus/transport/moveuskadi/dbus/gtfsrt_dbus_vehicle_positions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "es-malaga-emt": { credit: "EMT Málaga / Ayuntamiento de Málaga", licence: "CC BY 4.0", every: 30000,
    url: "https://gtfs.emtmalaga.es/GTFSRTapi/api/vehicleposition", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-amiens": { credit: "Amiens Métropole (Ametis) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/ametis-amiens-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-angers": { credit: "Angers Loire Métropole (Irigo) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://ara-api.enroute.mobi/irigo/gtfs/vehicle-positions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-angouleme": { credit: "GrandAngoulême (Möbius) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/mobius-angouleme", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-avignon": { credit: "Grand Avignon (Orizo) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://api.maas-fr.cityway.fr/dataflow/vehicule-tc-tr/download?provider=ORIZO&dataFormat=gtfs-rt", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-brest": { credit: "Brest Métropole (Bibus) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/bibus-brest-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-cannes": { credit: "Cannes Pays de Lérins (Palm Bus) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/palmbus-cannes-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-clermont-ferrand": { credit: "SMTC-AC (T2C) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/t2c-clermont-gtfs-rt-trip-update", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-dijon": { credit: "Dijon Métropole (DiviaMobilités) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/divia-dijon-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-le-havre": { credit: "Le Havre Seine Métropole (LiA) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://opendata.transports-lia.fr/gtfs-rt/VehiclePosition.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-metz": { credit: "Eurométropole de Metz (Le Met') / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/lemet-metz-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-montpellier": { credit: "Montpellier Méditerranée Métropole (TaM) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://gtfsproxy.e-tam.fr/COMMON/VehiclePosition.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-nantes": { credit: "Nantes Métropole (Naolib) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/naolib-nantes-gtfs-rt-trip-update", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-nizza": { credit: "Métropole Nice Côte d'Azur (Lignes d'Azur) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://ara-api.enroute.mobi/rla/gtfs/vehicle-positions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-poitiers": { credit: "Grand Poitiers (Vitalis) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://data.grandpoitiers.fr/data-fair/api/v1/datasets/offre-de-transport-du-reseau-vitalis/metadata-attachments/poitiers.pbf", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-quimper": { credit: "Quimper Bretagne Occidentale (QUB) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://feed-qub-quimper.ratpdev.com/GTFS-RT_vehiclePosition/gtfs-rt.bin", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-rennes": { credit: "Rennes Métropole (STAR) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/star-rennes-integration-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-rouen": { credit: "Métropole Rouen Normandie (Réseau Astuce) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://api.mrn.cityway.fr/dataflow/vehicle-tc-tr/download?provider=TCAR&dataFormat=gtfs-rt", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-toulon": { credit: "Métropole Toulon-Provence-Méditerranée (Réseau Mistral) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://feed-rdtpm-toulon.ratpdev.com/VehiclePosition/GTFS-RT", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-toulouse": { credit: "Tisséo Collectivités (Tisséo) / transport.data.gouv.fr", licence: "ODbL", every: 30000,
    url: "https://api.tisseo.fr/opendata/gtfsrt/GtfsRt.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-tours": { credit: "Tours Métropole Val de Loire (Fil Bleu) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://data.filbleu.fr/ws-tr/gtfs-rt/opendata/vehicle-positions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "fr-vannes": { credit: "Golfe du Morbihan - Vannes Agglomération (Kicéo) / transport.data.gouv.fr", licence: "Licence Ouverte 2.0", every: 30000,
    url: "https://proxy.transport.data.gouv.fr/resource/kiceo-vannes-gtfs-rt-vehicle-position", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "it-actv-aut": { credit: "ACTV S.p.A. (Gruppo AVM)", licence: "ACTV Open Data per il TPL", every: 30000,
    url: "https://tpl.actv.it/aut/GTFSRT/vehiclePositions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "it-gtt": { credit: "GTT S.p.A. – Gruppo Torinese Trasporti", licence: "GTT GTFS Open Data License (non-commercial)", every: 30000,
    url: "https://percorsieorari.gtt.to.it/das_gtfsrt/vehicle_position.aspx", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "my-johor": { credit: "BAS.MY (APAD) / Malaysia Open Data (data.gov.my)", licence: "CC BY 4.0", every: 30000,
    url: "https://api.data.gov.my/gtfs-realtime/vehicle-position/mybas-johor/", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "no-akt": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=AKT", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-atb": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=ATB", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-bra": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=BRA", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-kol": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=KOL", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-mor": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=MOR", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-nor": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=NOR", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-ost": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=OST", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "no-tro": { credit: "Entur", licence: "NLOD 2.0", every: 30000,
    url: "https://api.entur.io/realtime/v1/gtfs-rt/trip-updates?datasource=TRO", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip", "ET-Client-Name": "tiny_maps-relay" } },
  "pl-krakow-bus": { credit: "ZTP Kraków", licence: "CC BY 4.0", every: 30000,
    url: "https://gtfs.ztp.krakow.pl/VehiclePositions_A.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "pl-lodz": { credit: "Zarząd Dróg i Transportu w Łodzi / Otwarte Dane Łódź", licence: "Otwarte Dane Łódź open licence", every: 30000,
    url: "https://otwarte.miasto.lodz.pl/wp-content/uploads/2025/06/vehicle_positions.bin", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "pl-poznan": { credit: "ZTM Poznań", licence: "ZTM Poznań open data terms", every: 30000,
    url: "https://www.ztm.poznan.pl/pl/dla-deweloperow/getGtfsRtFile/?file=vehicle_positions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "pl-szczecin": { credit: "ZDiTM Szczecin", licence: "CC0 1.0", every: 30000,
    url: "https://www.zditm.szczecin.pl/storage/gtfs/gtfs-rt-vehicles.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-bart": { credit: "BART Open Data", licence: "BART Developer License Agreement", every: 30000,
    url: "https://api.bart.gov/gtfsrt/tripupdate.aspx", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-chtransit": { credit: "Chapel Hill Transit (Town of Chapel Hill)", licence: "CC BY 3.0", every: 30000,
    url: "https://mychtransit.org/gtfs-rt/vehiclepositions", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-commtrans": { credit: "Community Transit Open Data", licence: "Community Transit Open Data Terms of Use", every: 30000,
    url: "https://s3.amazonaws.com/commtrans-realtime-prod/vehiclepositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-cttransit": { credit: "CTtransit / Connecticut Department of Transportation", licence: "CTtransit GTFS Data Terms of Use", every: 30000,
    url: "https://cttprdtmgtfs.ctttrpcloud.com/TMGTFSRealTimeWebService/Vehicle/VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-dta": { credit: "Duluth Transit Authority (DTA)", licence: "Duluth Transit Authority developer Terms of Use", every: 30000,
    url: "https://duluthtransit.com/gtfsrt/Vehicle/VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-everett": { credit: "Everett Transit / Sound Transit Open Transit Data", licence: "Sound Transit Open Transit Data Terms of Use", every: 30000,
    url: "https://everett.mapstrat.com/current/gtfrealtime_VehiclePositions.bin", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-fairfax": { credit: "Fairfax Connector (Fairfax County, Virginia)", licence: "Fairfax County licence agreement to use transportation data", every: 30000,
    url: "https://www.fairfaxcounty.gov/gtfsrt/vehicles", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-godurham": { credit: "GoDurham (City of Durham)", licence: "CC BY 3.0", every: 30000,
    url: "https://godurham.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-gpmetro": { credit: "Greater Portland Transit District (Metro)", licence: "Greater Portland Metro developer terms", every: 30000,
    url: "https://gtfsrt.gptd.cadavl.com/ProfilGtfsRt2_0RSProducer-GPTD/VehiclePosition.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-intercity": { credit: "Intercity Transit / Sound Transit Open Transit Data", licence: "Sound Transit Open Transit Data Terms of Use", every: 30000,
    url: "https://its.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-kitsap": { credit: "Kitsap Transit / Sound Transit Open Transit Data", licence: "Kitsap Transit Developer User Agreement (non-commercial)", every: 30000,
    url: "https://kttracker.com/gtfsrt/vehicles", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-mta-lirr": { credit: "MTA Long Island Rail Road", licence: "MTA data feeds terms and conditions", every: 30000,
    url: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/lirr%2Fgtfs-lirr", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-sbmtd": { credit: "Santa Barbara MTD", licence: "Santa Barbara MTD GTFS Terms and Conditions", every: 30000,
    url: "https://bustracker.sbmtd.gov/gtfsrt/vehicles", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-scmetro": { credit: "Santa Cruz METRO", licence: "CC BY 4.0", every: 30000,
    url: "https://rt.scmetro.org/gtfsrt/vehicles", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-sorta": { credit: "Metro / Southwest Ohio Regional Transit Authority (SORTA)", licence: "SORTA/Metro Developer Data licence", every: 30000,
    url: "https://tmgtfsprd.sorttrpcloud.com/TMGTFSRealTimeWebService/vehicle/vehiclepositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-soundtransit": { credit: "Sound Transit Open Transit Data", licence: "Sound Transit Open Transit Data Terms of Use", every: 30000,
    url: "https://feeds.soundtransit.org/vehicle_positions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-sta": { credit: "Spokane Transit Authority", licence: "Spokane Transit Developers Terms of Use", every: 30000,
    url: "https://gtfsbridge.spokanetransit.com/realtime/vehicle/VehiclePositions.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-stl-metro": { credit: "Metro Transit St. Louis (Bi-State Development)", licence: "Metro Transit St. Louis GTFS Terms of Use", every: 30000,
    url: "https://www.metrostlouis.org/RealTimeData/StlRealTimeVehicles.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  "us-vrt": { credit: "Valley Regional Transit", licence: "CC BY 3.0", every: 30000,
    url: "https://s3.amazonaws.com/etatransit.gtfs/valleyregionaltransit.etaspot.net/position_updates.pb", headers: { "User-Agent": TRANSITOUS_UA, "Accept-Encoding": "gzip" } },
  // <<< wave-raw
};
// the pause before a feed with a day's budget (RAW "budget", Krefeld's) is read again: a minute at least, else the
// seconds left in the UTC day shared evenly among the readings left in it, worked out anew after each reading. So it is
// read every minute while the budget allows, more slowly and evenly once it is tight, and never runs out before the day
// ends; with none left, not before the next UTC day (and never more than `budget` readings in one)
export function budgetGap(every, budget, used, now) {
  const left = budget - used, rest = 86400000 - (now % 86400000);
  return left <= 0 ? rest : Math.max(every, rest / left);
}
// London's buses (site/data/feeds.json "london", site/rt.mjs tflFeed): TfL's arrival predictions at one stop a request
// (Unified API, StopPoint/{id}/Arrivals, about 6 KB, every bus on its way there in the next half hour; TfL keeps each
// answer 30 s, and takes one stop a request only: "a,b" is a 404). Every open London map asked TfL itself, without a
// key, 8 stops every 45 s each: N maps, N times that from N addresses. Here a stop is read only when a map asks for it,
// at most every `every` ms for every map together, and all readings together keep to `perMin` a minute: TfL allows 50
// a minute without a key and 500 with a free app key (api-portal.tfl.gov.uk; registering is the owner's decision). A
// map asks here first and TfL directly only when the relay cannot be reached
export const TFL = { url: "https://api.tfl.gov.uk/StopPoint/{id}/Arrivals", every: 30000, keep: 180000, wait: 8000, most: 12,
  perMin: 40, perMinKey: 400, perIp: 24, credit: "Powered by TfL Open Data" };
// the TfL app key, if there is one: TFL_APP_KEY, the file TFL_KEY_FILE names, or tfl.key among systemd's credentials
// (LoadCredential=tfl.key:/etc/rail/tfl.key in the unit). Only ever put into TfL's address, never logged or handed out
export async function tflKey() {
  const k = env("TFL_APP_KEY").trim();
  if (k) return k;
  const file = env("TFL_KEY_FILE") || (env("CREDENTIALS_DIRECTORY") ? env("CREDENTIALS_DIRECTORY") + "/tfl.key" : "");
  if (!file) return "";
  try { return (await Deno.readTextFile(file)).trim(); } catch { return ""; }
}
// the hosts the relay reads, derived automatically from FEEDS, TFL and RAW for the unit's --allow-net
export const HOSTS = [...new Set([
  ...Object.values(FEEDS).flatMap((f) => f.fetch.map((q) => new URL(q.url).hostname)),
  new URL(TFL.url.replace("{id}", "x")).hostname,
  ...Object.values(RAW).map((f) => new URL(typeof f.url === "function" ? f.url(0) : f.url).hostname),
])].sort();

export function createRailRelay(opts = {}) {
  const O = {
    origins: (opts.origins ?? env("RAIL_ORIGINS", "https://maps.nenaj.at,https://world.nenaj.at")).split(",").map((s) => s.trim()).filter(Boolean),
    sources: (opts.sources ?? env("RAIL_SOURCES", Object.keys(FEEDS).join(","))).split(",").map((s) => s.trim()).filter((s) => FEEDS[s]),
    fetch: opts.fetch || fetch,
  };
  const clock = opts.clock || (() => Date.now());
  // per feed: its trains by number, when read, whether busy, when someone last wanted it
  const state = Object.fromEntries(O.sources.map((id) => [id, { trains: new Map(), at: 0, tried: 0, busy: false, wanted: -1e15, fails: 0 }]));
  const stats = { reads: 0, fails: 0, raw: 0, tfl: 0 };
  const log = opts.log || ((...a) => { if (!opts.quiet) console.error(...a); });
  // per whole feed: its last reading (as it came and gzipped), when, whether a read is under way, when last asked for
  // (a feed with a day's budget: the UTC day counted in, readings made in it, the pause before the next, see budgetGap)
  // (budgeted: false leaves out the feeds with a day's budget, Krefeld's: local/serve.mjs does unless asked, so every
  // copy of the app on someone's computer does not spend Transitous's requests under the project's name)
  const rawOn = (opts.raw ?? env("RAIL_RAW", "on")) !== "off";
  const rawConc = Math.max(1, Number(opts.rawConc ?? env("RAIL_RAW_CONC", "4")) || 4);
  const rawPerIp = Math.max(1, Number(opts.rawPerIp ?? env("RAIL_RAW_PER_IP", "8")) || 8);
  const rawIdleMs = Math.max(60000, Number(opts.rawIdleMs ?? env("RAIL_RAW_IDLE_MS", "300000")) || 300000);
  let rawRunning = 0;
  const raws = Object.fromEntries(Object.keys(RAW).filter((id) => rawOn && (!RAW[id].budget || opts.budgeted !== false)).map((id) => [id, { bytes: null, gz: null, at: 0, tried: 0, pending: null, wanted: -1e15, fails: 0, day: -1, used: 0, gap: 0 }]));
  // (the count lives in memory only. Started in the middle of a UTC day, the relay counts the day's share up to its
  // start as spent: the pace never runs ahead of an even share of the day (with a minute's pause it is at most 700 minus
  // the minutes left; else it keeps its share), so a restart never gives a day more than its budget)
  const today = (S, budget) => {
    const now = clock(), d = Math.floor(now / 86400000);
    if (S.day !== d) { S.used = S.day === -1 ? Math.ceil((budget * (now % 86400000)) / 86400000) : 0; S.day = d; S.gap = 0; }
  };
  for (const [id, S] of Object.entries(raws)) if (RAW[id].budget) today(S, RAW[id].budget);
  // (how long after its last reading a whole feed may be read again: its interval, longer after failures; a feed with a
  // day's budget not before its pause either)
  const rawWait = (id) => { const S = raws[id]; if (RAW[id].budget) today(S, RAW[id].budget); return Math.max(Math.min(600000, RAW[id].every * 2 ** Math.min(S.fails, 5)), S.gap); };
  function readRaw(id) {
    const F = RAW[id], S = raws[id];
    if (S.pending) return S.pending;
    if (rawRunning >= rawConc) return null;
    // (the day's budget spent: no request at all until the next UTC day, whoever asks)
    if (F.budget) { today(S, F.budget); if (S.used >= F.budget) return Promise.resolve(); }
    S.tried = clock();
    if (F.budget) { S.used++; S.gap = budgetGap(F.every, F.budget, S.used, S.tried); }
    rawRunning++;
    S.pending = (async () => {
      try {
        const r = await O.fetch(typeof F.url === "function" ? F.url(S.tried) : F.url, { headers: { "User-Agent": "tiny-maps-relay/1.0 (+https://github.com/marselnenaj/tiny-maps)", ...F.headers }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) { await r.body?.cancel(); throw new Error(id + " " + r.status); }
        const bytes = await readBounded(r, 16 << 20);
        S.bytes = bytes; S.gz = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
        S.at = clock(); S.fails = 0; stats.raw++;
      } catch (e) {
        S.fails++; stats.fails++;
        if (!opts.quiet) console.error("rail relay:", id, String(e?.message || e));
      } finally { S.pending = null; rawRunning--; }
    })();
    return S.pending;
  }
  // London (TFL): per stop its last reading ([line, vehicle, expected arrival] rows), when, a read under way, when a map
  // last asked for it, failures, and when TfL said it is no stop; the requests of the last minute; a pause TfL asked for
  const tflOn = (opts.tfl ?? env("RAIL_TFL", "on")) !== "off";
  let key = opts.tflKey ?? null;
  const keyReady = key != null ? Promise.resolve() : tflKey().then((k) => { key = k; });
  const stops = new Map(), spent = [], ipReads = new Map();
  let tflPause = 0;
  const tflLimit = () => {
    const want = Number(opts.tflPerMin ?? env("TFL_PER_MIN", "")), cap = key ? 450 : 45;
    return Math.max(1, Math.min(cap, want > 0 ? want : key ? TFL.perMinKey : TFL.perMin));
  };
  // (the key never in a log line: an error can carry the address it was in)
  const scrub = (x) => { let t = String(x?.message || x); if (key) t = t.split(key).join("..."); return t.replace(/app_key=[^&\s"]*/gi, "app_key=..."); };
  const room = () => { const now = clock(); while (spent.length && now - spent[0] >= 60000) spent.shift(); return now >= tflPause && spent.length < tflLimit(); };
  function readStop(id, S) {
    S.tried = clock(); spent.push(S.tried);
    S.pending = (async () => {
      try {
        const url = TFL.url.replace("{id}", encodeURIComponent(id)) + (key ? "?app_key=" + encodeURIComponent(key) : "");
        const r = await O.fetch(url, { headers: { "User-Agent": "tiny-maps-relay/1.0 (+https://github.com/marselnenaj/tiny-maps)", Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
        // (TfL refusing: nobody asks it again for as long as it says, 10 s to 10 minutes, a minute when it does not say)
        if (r.status === 429 || (r.status === 503 && r.headers.get("Retry-After"))) {
          const s = Number(r.headers.get("Retry-After"));
          tflPause = clock() + Math.max(10000, Math.min(600000, s > 0 ? s * 1000 : 60000));
          await r.body?.cancel();
          throw new Error("tfl " + r.status + ", paused");
        }
        if (r.status === 404) { S.gone = clock(); await r.body?.cancel(); throw new Error("tfl 404 " + id); }
        if (!r.ok) { await r.body?.cancel(); throw new Error("tfl " + r.status); }
        const list = await r.json();
        S.rows = (Array.isArray(list) ? list : []).map((x) => [String(x?.lineName ?? ""), String(x?.vehicleId ?? ""), Math.round(Date.parse(x?.expectedArrival) / 1000)])
          .filter(([l, v, t]) => l && v && Number.isFinite(t)).slice(0, 300);
        S.at = clock(); S.fails = 0; stats.tfl++;
      } catch (e) {
        S.fails++; stats.fails++;
        log("rail relay: tfl", scrub(e));
      } finally { S.pending = null; }
    })();
    return S.pending;
  }
  async function tflAnswer(req, url, ip) {
    // (a stop's id as TfL writes it, NaPTAN: capitals and digits; at most TFL.most a question)
    const ids = [...new Set((url.searchParams.get("s") || "").split(",").map((x) => x.trim()).filter((x) => /^[0-9A-Z]{6,14}$/.test(x)))].slice(0, TFL.most);
    if (!ids.length) return reply(req, { error: "s=stop,stop" }, 60, 400);
    await keyReady;
    const now = clock();
    const minute = Math.floor(now / 60000), mine = ipReads.get(ip)?.m === minute ? ipReads.get(ip) : { m: minute, n: 0 };
    ipReads.delete(ip); ipReads.set(ip, mine);
    if (ipReads.size > 10000) { prune(); while (ipReads.size > 10000) ipReads.delete(ipReads.keys().next().value); }
    const list = [];
    for (const id of ids) {
      let S = stops.get(id);
      if (S) { S.wanted = now; stops.delete(id); stops.set(id, S); list.push([id, S]); }
      else if (mine.n < TFL.perIp && room()) {
        S = { rows: [], at: 0, tried: -1e15, pending: null, wanted: now, fails: 0, gone: 0 };
        stops.set(id, S);
        while (stops.size > 3000) {
          const oldest = stops.keys().next().value;
          if (!stops.get(oldest)?.pending) stops.delete(oldest); else break;
        }
        list.push([id, S]);
      }
    }
    const due = list.filter(([, S]) => !S.pending && now - S.at >= TFL.every && now - S.tried >= Math.min(600000, TFL.every * 2 ** Math.min(S.fails, 5)) && !(S.gone && now - S.gone < 3600000))
      .sort((a, b) => a[1].at - b[1].at);
    for (const [id, S] of due) { if (mine.n >= TFL.perIp || !room()) break; mine.n++; readStop(id, S); }
    // (the readings under way for these stops waited for, 8 s at most)
    const waiting = list.map(([, S]) => S.pending).filter(Boolean);
    if (waiting.length) { let t = 0; await Promise.race([Promise.allSettled(waiting), new Promise((r) => { t = setTimeout(r, TFL.wait); })]); clearTimeout(t); }
    const s = {};
    for (const [id, S] of list) if (S.at && clock() - S.at <= TFL.keep) s[id] = [Math.round(S.at / 1000), S.rows];
    if (!Object.keys(s).length) return reply(req, { error: "no reading" }, 5, 503);
    return reply(req, { now: Math.round(clock() / 1000), credit: TFL.credit, s }, 10);
  }
  async function read(id) {
    const F = FEEDS[id], S = state[id];
    S.busy = true; S.tried = clock();
    try {
      const got = await Promise.all(F.fetch.map(async (q) => {
        const r = await O.fetch(q.url, { headers: { "User-Agent": "tiny-maps-relay/1.0 (+https://github.com/marselnenaj/tiny-maps)", ...q.headers }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) { await r.body?.cancel(); throw new Error(id + " " + r.status); }
        return q.kind === "json" ? JSON.parse(new TextDecoder().decode(await readBounded(r, 32 << 20))) : gtfsRt(await readBounded(r, 32 << 20));
      }));
      const list = F.parse(got, clock() / 1000), m = new Map();
      for (const t of list) if (t.n) m.set(t.n, t);
      S.trains = m; S.at = clock(); S.fails = 0; stats.reads++;
    } catch (e) {
      S.fails++; stats.fails++;
      if (!opts.quiet) console.error("rail relay:", id, String(e?.message || e));
    } finally { S.busy = false; }
  }
  // (each feed read at its own interval while wanted; after failures it waits longer, up to ten minutes)
  const step = () => {
    const now = clock();
    for (const id of O.sources) {
      const S = state[id], F = FEEDS[id];
      const wait = Math.min(600000, F.every * 2 ** Math.min(S.fails, 5));
      if (!S.busy && now - S.wanted < 90000 && now - S.tried >= wait) read(id);
    }
    for (const [id, S] of Object.entries(raws)) {
      if (!S.pending && S.bytes && now - S.wanted > rawIdleMs) { S.bytes = null; S.gz = null; S.at = 0; }
      if (!S.pending && rawRunning < rawConc && now - S.wanted < 90000 && now - S.tried >= rawWait(id)) readRaw(id);
    }
    // (London's stops nobody asked for in ten minutes forgotten)
    if (stops.size > 3000) for (const [id, S] of stops) if (!S.pending && now - S.wanted > 600000) stops.delete(id);
  };
  const loop = setInterval(step, opts.tick ?? 1000);
  const cors = (req) => { const o = req.headers.get("Origin"); return o && O.origins.includes(o) ? { "Access-Control-Allow-Origin": o, Vary: "Origin" } : { Vary: "Origin" }; };
  async function reply(req, body, maxAge, status = 200) {
    const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
    const headers = { "Content-Type": "application/json", "Cache-Control": status >= 400 || !maxAge ? "no-store" : `public, max-age=${maxAge}`, "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin", ...cors(req), Vary: "Origin, Accept-Encoding" };
    if (req.method === "HEAD") return new Response(null, { status, headers });
    let data = new TextEncoder().encode(JSON.stringify(body));
    if (gz && data.length > 512) {
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
      headers["Content-Encoding"] = "gzip";
    }
    return new Response(data, { status, headers });
  }
  // (counted under the visitor's pseudonym, see pseudonyms, never the address; the counts that have run out, a second's
  // and a minute's, dropped every ten seconds)
  const perIp = new Map(), rawWakeIp = new Map(), pseudonym = pseudonyms(clock);
  let lastPrune = 0;
  function prune() {
    lastPrune = clock();
    const now = lastPrune, sec = Math.floor(now / 1000), minute = Math.floor(now / 60000);
    for (const [k, c] of perIp) if (c.sec !== sec) perIp.delete(k);
    for (const [k, c] of ipReads) if (c.m !== minute) ipReads.delete(k);
    for (const [k, c] of rawWakeIp) if (c.m !== minute) rawWakeIp.delete(k);
  }
  const pruneLoop = setInterval(prune, 10000);
  Deno.unrefTimer?.(pruneLoop);
  async function handle(req, info) {
    const url = new URL(req.url), base = opts.base || "";
    const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors(req), "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("GET only", { status: 405 });
    // (at most 5 questions a second from one address; trust only CF-Connecting-IP behind Cloudflare Tunnel)
    const proxied = env("RAIL_TRUST_PROXY") === "1" && req.headers.get("CF-Connecting-IP")?.trim();
    // (only its pseudonym is counted, see pseudonyms; one IPv6 subscriber holds a whole /64: counted as one, as the
    // Worker does)
    const ip = await pseudonym(proxied || info?.remoteAddr?.hostname || "?");
    const sec = Math.floor(clock() / 1000), c = perIp.get(ip);
    if (c && c.sec === sec) { if (++c.n > 5) return reply(req, { error: "busy" }, 1, 429); } else { perIp.delete(ip); perIp.set(ip, { sec, n: 1 }); }
    if (perIp.size > 10000) { if (clock() - lastPrune > 1000) prune(); while (perIp.size > 10000) perIp.delete(perIp.keys().next().value); }
    if (path === "/health") {
      const m = typeof Deno?.memoryUsage === "function" ? Deno.memoryUsage() : null;
      const rawCached = Object.values(raws).filter((S) => S.bytes).length;
      return reply(req, { ok: true, ...stats, rawTotal: Object.keys(raws).length, rawCached, rawRunning, ...(m ? { memory: { rssMB: Math.round(m.rss / 1048576), heapMB: Math.round(m.heapUsed / 1048576) } } : {}), london: tflOn ? { stops: stops.size, fresh: [...stops.values()].filter((S) => S.at && clock() - S.at <= TFL.keep).length, lastMinute: (room(), spent.length), perMin: tflLimit(), paused: Math.max(0, Math.round((tflPause - clock()) / 1000)) } : null, raw: Object.fromEntries(Object.entries(raws).map(([id, S]) => [id, { age: S.at ? Math.round((clock() - S.at) / 1000) : null, wanted: clock() - S.wanted < 90000, cached: !!S.bytes, fails: S.fails,
        ...(RAW[id].budget ? (rawWait(id), { today: S.used, budget: RAW[id].budget, every: Math.round(Math.max(RAW[id].every, S.gap) / 1000) }) : {}) }])), feeds: Object.fromEntries(O.sources.map((id) => [id, { trains: state[id].trains.size, age: state[id].at ? Math.round((clock() - state[id].at) / 1000) : null, wanted: clock() - state[id].wanted < 90000, fails: state[id].fails }])) }, 1);
    }
    if (path.startsWith("/raw/")) {
      const id = path.slice(5), S = Object.hasOwn(raws, id) ? raws[id] : null;
      if (!S) return reply(req, { error: "not here" }, 60, 404);
      const now = clock();
      const fresh = S.at && S.bytes && now - S.at <= 300000;
      if (!fresh) {
        const minute = Math.floor(now / 60000);
        let w = rawWakeIp.get(ip);
        if (!w || w.m !== minute) { w = { m: minute, ids: new Set() }; rawWakeIp.set(ip, w); }
        if (rawWakeIp.size > 10000) { prune(); while (rawWakeIp.size > 10000) rawWakeIp.delete(rawWakeIp.keys().next().value); }
        if (!w.ids.has(id) && w.ids.size >= rawPerIp) return reply(req, { error: "busy" }, 5, 429);
        w.ids.add(id);
      }
      S.wanted = now;
      // (the first map to ask, or after a pause: the reading is made now and waited for, 12 s at most; after failures
      // not before the loop's longer wait, so maps asking while Entur refuses do not ask it more often)
      if (!S.at && !S.pending && now - S.tried >= rawWait(id)) readRaw(id);
      if (!S.at && S.pending) { let t = 0; await Promise.race([S.pending, new Promise((r) => { t = setTimeout(r, 12000); })]); clearTimeout(t); }
      // (a reading over five minutes old is not handed out; none because the day's budget is spent says so, and the
      // map runs on its timetable without asking again for a while, see site/rt.mjs)
      if (!S.at || !S.bytes || clock() - S.at > 300000) return reply(req, { error: RAW[id].budget && S.used >= RAW[id].budget ? "budget" : "no reading" }, 5, 503);
      const gz = /\bgzip\b/.test(req.headers.get("Accept-Encoding") || "");
      return new Response(req.method === "HEAD" ? null : gz ? S.gz : S.bytes, { headers: { "Content-Type": RAW[id].type || "application/x-protobuf", "Cache-Control": "public, max-age=10",
        "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin", "X-Reading-At": String(Math.round(S.at / 1000)),
        ...(gz ? { "Content-Encoding": "gzip" } : {}), ...cors(req), Vary: "Origin, Accept-Encoding" } });
    }
    if (path === "/tfl" && tflOn) return tflAnswer(req, url, ip);
    if (path !== "/") return reply(req, { error: "not here" }, 60, 404);
    const b = (url.searchParams.get("b") || "").split(",").map(Number);
    if (b.length !== 4 || !b.every(Number.isFinite)) return reply(req, { error: "b=west,south,east,north" }, 60, 400);
    // (the numbers asked for, per feed: "fi:12.45,no:601")
    const asked = {};
    for (const part of (url.searchParams.get("n") || "").split(",")) {
      const [id, nums] = part.split(":");
      if (Object.hasOwn(state, id) && nums) asked[id] = new Set(nums.split(".").filter(Boolean).slice(0, 400));
    }
    const now = clock(), t = [], src = {};
    for (const id of O.sources) {
      const F = FEEDS[id], S = state[id];
      // (only a feed whose trains the map asks for by number is read and answered: the map matches the trains of its
      // own timetable by their numbers, a view over a country alone would read its feed for nothing)
      if (!asked[id]) continue;
      S.wanted = now;
      // (a reading over five minutes old is not handed out)
      if (!S.at || now - S.at > 300000) continue;
      src[id] = { credit: F.credit, licence: F.licence, url: F.url, at: Math.round(S.at / 1000) };
      for (const [n, q] of S.trains) {
        if (asked[id].has(n)) t.push([id, n, q.d, q.x != null ? Math.round(q.x * 1e5) / 1e5 : null, q.y != null ? Math.round(q.y * 1e5) / 1e5 : null, q.ts ? Math.round(q.ts) : null]);
      }
    }
    return reply(req, { now: Math.round(now / 1000), src, t }, 5);
  }
  return { handle, close() { clearInterval(loop); clearInterval(pruneLoop); }, _perIp: perIp, _ipReads: ipReads, _prune: prune, _state: state, _read: read, _raws: raws, _stops: stops, _step: step };
}

if (import.meta.main) {
  const relay = createRailRelay();
  const port = Number(env("RAIL_PORT", "8792")), hostname = env("RAIL_HOST", "127.0.0.1");
  const server = Deno.serve({ port, hostname, onListen: () => console.error(`rail relay on http://${hostname}:${port}`),
    onError: (e) => { console.error("rail relay:", String(e?.name || "error")); return new Response("error", { status: 500, headers: { "Cache-Control": "no-store" } }); } }, (req, info) => relay.handle(req, info));
  const stop = () => { relay.close(); server.shutdown(); };
  try { Deno.addSignalListener("SIGTERM", stop); Deno.addSignalListener("SIGINT", stop); } catch {}
}

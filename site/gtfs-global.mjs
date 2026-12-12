// Worldwide GTFS & GBFS live client (prod.cuzimmartin.dev/api/gtfs):
// Provides on-demand global station departures, bike/e-scooter/moped rentals, viewport live transit vehicles,
// and worldwide transit journey routing outside Austria (or where no local high-detail timetable exists).
// Polite by design: in-memory TTL caching, in-flight deduplication, AbortSignal cancellation, and automatic
// single retry on transient rolling-deploy 404/502/503 responses.

export const GTFS_BASE = "https://prod.cuzimmartin.dev/api/gtfs";
export const GTFS_CREDIT = "@martiinhier (cuzimmartin.dev)";

const cache = new Map(); // key -> { exp, val }
const inflight = new Map(); // key -> Promise
const MAX_CACHE = 160;

function cacheSet(key, val, ttl) {
  if (cache.size >= MAX_CACHE) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(key, { exp: Date.now() + ttl, val });
}

async function fetchJson(path, { ttl = 30000, signal = null, timeout = 12000 } = {}) {
  const now = Date.now();
  const hit = cache.get(path);
  if (hit && hit.exp > now) return hit.val;
  if (!signal && inflight.has(path)) return inflight.get(path);

  const run = async () => {
    const url = GTFS_BASE + path;
    for (let attempt = 0; attempt < 4; attempt++) {
      const ac = new AbortController();
      const onAbort = () => ac.abort();
      if (signal) {
        if (signal.aborted) return null;
        signal.addEventListener("abort", onAbort, { once: true });
      }
      const timer = setTimeout(() => ac.abort(), timeout);
      try {
        const res = await fetch(url, { signal: ac.signal, mode: "cors", credentials: "omit" });
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        if (res.ok) {
          const data = await res.json();
          if (ttl > 0) cacheSet(path, data, ttl);
          return data;
        }
        // Polite retry on transient 404 (rolling worker deploy) or 502/503
        if (attempt < 3 && (res.status === 404 || res.status === 502 || res.status === 503)) {
          await new Promise((r) => setTimeout(r, 120));
          continue;
        }
        return null;
      } catch {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
        if (signal?.aborted) return null;
        if (attempt < 2) { await new Promise((r) => setTimeout(r, 180)); continue; }
        return null;
      }
    }
    return null;
  };

  const p = run().finally(() => { if (inflight.get(path) === p) inflight.delete(path); });
  if (!signal) inflight.set(path, p);
  return p;
}

const MODE_KIND = {
  SUBWAY: "U-Bahn",
  METRO: "U-Bahn",
  SUBURBAN: "S-Bahn",
  TRAM: "Straßenbahn",
  STREETCAR: "Straßenbahn",
  BUS: "Bus",
  TROLLEYBUS: "Bus",
  COACH: "Bus",
  RAIL: "Zug",
  REGIONAL_RAIL: "Zug",
  REGIONAL_FAST_RAIL: "Zug",
  LONG_DISTANCE: "Zug",
  HIGHSPEED_RAIL: "Zug",
  NIGHT_RAIL: "Zug",
  FERRY: "Fähre",
  AERIAL_LIFT: "Seilbahn",
  FUNICULAR: "Seilbahn",
};

const MODE_COLOUR = {
  SUBWAY: "#0055A4",
  METRO: "#0055A4",
  SUBURBAN: "#00975F",
  TRAM: "#D7141A",
  STREETCAR: "#D7141A",
  BUS: "#1E5AA8",
  RAIL: "#B8293D",
  REGIONAL_RAIL: "#B8293D",
  LONG_DISTANCE: "#B8293D",
  HIGHSPEED_RAIL: "#B8293D",
  NIGHT_RAIL: "#2C3E6E",
  FERRY: "#0E87B8",
  AERIAL_LIFT: "#8C5A2B",
};

export function modeKind(mode, category) {
  const m = String(mode || "").toUpperCase();
  if (MODE_KIND[m]) return MODE_KIND[m];
  const c = String(category || "");
  if (/u-?bahn|metro|subway/i.test(c)) return "U-Bahn";
  if (/s-?bahn|suburban|rer/i.test(c)) return "S-Bahn";
  if (/tram|straßen|strassen/i.test(c)) return "Straßenbahn";
  if (/bus/i.test(c)) return "Bus";
  if (/rail|zug|train|ic|ec|rj|tgv|ice/i.test(c)) return "Zug";
  return c || "Andere";
}

export function modeColour(mode, color) {
  if (typeof color === "string" && /^#?[0-9a-f]{6}$/i.test(color.trim())) {
    const h = color.trim();
    return h.startsWith("#") ? h : "#" + h;
  }
  return MODE_COLOUR[String(mode || "").toUpperCase()] || "#4A5A75";
}

const normName = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/* ---------- 1. Worldwide Station Lookup & Live Departures ---------- */
export async function findStation(lat, lon, name = "", { radius = 260, signal = null } = {}) {
  const rLat = (+lat).toFixed(4), rLon = (+lon).toFixed(4);
  const res = await fetchJson(`/stations?latitude=${rLat}&longitude=${rLon}&radius=${radius}`, { ttl: 10 * 60000, signal });
  const list = Array.isArray(res?.data) ? res.data : [];
  if (!list.length && name && name.length >= 3) {
    const byName = await fetchJson(`/stations?query=${encodeURIComponent(name)}`, { ttl: 10 * 60000, signal });
    const qList = Array.isArray(byName?.data) ? byName.data : [];
    const near = qList.filter((s) => s.location && Math.hypot((s.location.latitude - lat) * 110540, (s.location.longitude - lon) * 111320 * Math.cos(lat * Math.PI / 180)) < 500);
    if (near.length) return near[0];
    return null;
  }
  if (!list.length) return null;
  const target = normName(name);
  // Score candidates: prefer local feed & name match over cross-border long-distance duplicates (e.g. ch-opentransport for Paris),
  // and closer distanceMeters.
  const scored = list.map((s) => {
    const nm = normName(s.name);
    const d = Number(s.metadata?.distanceMeters ?? 150);
    let score = d;
    if (target && nm) {
      if (nm === target) score -= 180;
      else if (nm.includes(target) || target.includes(nm)) score -= 110;
    }
    // Prefer multimodal hubs (more station types) and non-foreign-copy feeds
    const nTypes = Array.isArray(s.types) ? s.types.length : 1;
    score -= Math.min(3, nTypes) * 20;
    if (/opentransportdataswiss2[67]_/i.test(s.id || "") && !(lat > 45.7 && lat < 47.9 && lon > 5.8 && lon < 10.6)) score += 260;
    return { s, score };
  }).sort((a, b) => a.score - b.score);
  return scored[0]?.s || null;
}

export async function stationDepartures(stationId, { signal = null } = {}) {
  if (!stationId) return null;
  const res = await fetchJson(`/departures?stationId=${encodeURIComponent(stationId)}`, { ttl: 25000, signal });
  if (!res?.success || !Array.isArray(res.data)) return null;
  const now = Date.now();
  // Group departures by (line, destination, kind) to match tiny maps' compact departure board layout
  const groups = new Map();
  for (const d of res.data) {
    if (d.cancelled) continue;
    const tStr = d.estimatedTime || d.scheduledTime;
    const ts = Date.parse(tStr);
    if (!Number.isFinite(ts)) continue;
    const min = Math.round((ts - now) / 60000);
    if (min < -1 || min > 120) continue;
    const line = String(d.line || d.tripNumber || "").trim();
    const towards = String(d.destination || "").trim();
    if (!line || !towards) continue;
    const kind = modeKind(d.vehicleType || d.mode, d.category);
    const colour = modeColour(d.vehicleType || d.mode, d.color);
    const live = !!d.estimatedTime && d.estimatedTime !== d.scheduledTime || d.delay != null;
    const late = Number.isFinite(d.delay) ? Math.max(0, Math.round(d.delay)) : 0;
    const key = `${kind}|${line}|${towards}`;
    let g = groups.get(key);
    if (!g) {
      g = { line, towards, kind, colour, mins: [], live: false, late: 0, platform: d.platform || d.scheduledPlatform || "", wheelchair: !!d.vehicle?.wheelchairAccessible, operator: d.operator || "" };
      groups.set(key, g);
    }
    if (g.mins.length < 3 && !g.mins.includes(Math.max(0, min))) {
      g.mins.push(Math.max(0, min));
      if (g.mins.length === 1) { g.live = live; g.late = late; }
    }
  }
  const lines = [...groups.values()].map((g) => { g.mins.sort((a, b) => a - b); return g; });
  return { lines, source: GTFS_CREDIT };
}

/* ---------- 2. Worldwide Micromobility Rentals (Bikes, E-Bikes, E-Scooters, Mopeds) ---------- */
export async function rentalsNear(lat, lon, { radius = 700, signal = null } = {}) {
  // Snap coordinates to ~150 m grid so tiny pans reuse cached results politely
  const rLat = (Math.round(lat * 650) / 650).toFixed(4);
  const rLon = (Math.round(lon * 450) / 450).toFixed(4);
  const rad = Math.min(2000, Math.max(250, Math.round(radius / 100) * 100));
  const res = await fetchJson(`/rentals?latitude=${rLat}&longitude=${rLon}&radius=${rad}`, { ttl: 45000, signal });
  if (!res?.success || !res.data) return null;
  const provMap = new Map();
  const typeMap = new Map();
  for (const p of res.data.providers || []) {
    provMap.set(p.id, p);
    for (const vt of p.vehicleTypes || []) typeMap.set(`${p.id}|${vt.id}`, vt);
  }
  const stations = (res.data.stations || []).filter((s) => s.location && Number.isFinite(s.location.latitude)).map((s) => {
    const prov = provMap.get(s.providerId);
    const breakdown = [];
    for (const [tid, cnt] of Object.entries(s.vehicleTypesAvailable || {})) {
      if (!cnt) continue;
      const vt = typeMap.get(`${s.providerId}|${tid}`);
      breakdown.push({
        id: tid, count: cnt,
        name: vt?.name || (vt?.formFactor === "SCOOTER_STANDING" ? "E-Scooter" : vt?.formFactor === "MOPED" ? "Moped" : "Fahrrad"),
        formFactor: vt?.formFactor || s.formFactors?.[0] || "BICYCLE",
        electric: vt?.propulsionType === "ELECTRIC" || vt?.propulsionType === "ELECTRIC_ASSIST",
      });
    }
    const docks = Object.values(s.docksAvailable || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    return {
      id: s.id,
      kind: "station",
      name: s.name || prov?.name || s.providerGroupId || "Station",
      provider: prov?.name || s.providerGroupId || "",
      operator: prov?.operator || "",
      url: s.rentalUris?.web || s.rentalUris?.ios || s.rentalUris?.android || prov?.url || "",
      rentalUris: s.rentalUris || null,
      pos: [s.location.longitude, s.location.latitude],
      count: Number(s.vehiclesAvailable ?? 0),
      docks,
      isRenting: s.isRenting !== false,
      isReturning: s.isReturning !== false,
      formFactor: s.formFactors?.[0] || breakdown[0]?.formFactor || "BICYCLE",
      hasElectric: breakdown.some((b) => b.electric),
      breakdown,
    };
  });
  // Only keep FREE-FLOATING vehicles (no stationId) to avoid duplicating docked station bikes!
  const freeVehicles = (res.data.vehicles || []).filter((v) => !v.stationId && !v.isReserved && !v.isDisabled && v.location && Number.isFinite(v.location.latitude)).map((v) => {
    const prov = provMap.get(v.providerId);
    const vt = typeMap.get(`${v.providerId}|${v.typeId}`);
    return {
      id: v.id,
      kind: "vehicle",
      name: vt?.name || (v.formFactor === "SCOOTER_STANDING" ? "E-Scooter" : v.formFactor === "MOPED" ? "E-Moped" : "Leihrad"),
      provider: prov?.name || v.providerGroupId || "",
      operator: prov?.operator || "",
      url: v.rentalUris?.web || v.rentalUris?.ios || v.rentalUris?.android || prov?.url || "",
      rentalUris: v.rentalUris || null,
      pos: [v.location.longitude, v.location.latitude],
      count: 1,
      formFactor: v.formFactor || vt?.formFactor || "BICYCLE",
      electric: v.propulsionType === "ELECTRIC" || v.propulsionType === "ELECTRIC_ASSIST",
    };
  });
  return { stations, freeVehicles, source: GTFS_CREDIT };
}

/* ---------- 3. Worldwide Live Transit Vehicles in Viewport BBox ---------- */
export async function vehiclesInBbox(bbox, { limit = 90, signal = null } = {}) {
  // Snap outward to a 0.01 deg (~1 km) grid with a fixed limit so concurrent visitors share upstream Redis cache keys
  const w = (Math.floor(bbox[0] * 100) / 100).toFixed(2);
  const s = (Math.floor(bbox[1] * 100) / 100).toFixed(2);
  const e = (Math.ceil(bbox[2] * 100) / 100).toFixed(2);
  const n = (Math.ceil(bbox[3] * 100) / 100).toFixed(2);
  const q = `${w},${s},${e},${n}`;
  const res = await fetchJson(`/vehicles?bbox=${q}&limit=${limit}&format=geojson`, { ttl: 15000, signal });
  if (!res || !Array.isArray(res.features)) return null;
  return res;
}

/* ---------- 4. Worldwide Transit Journey Routing ---------- */
function hhmmLocal(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function durText(sec) {
  const mins = Math.max(1, Math.round((Number(sec) || 0) / 60));
  return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`;
}

export async function planJourneys(fromPos, toPos, { time = null, arriveBy = false, wheelchair = false, signal = null } = {}) {
  const f = `${fromPos[1].toFixed(5)},${fromPos[0].toFixed(5)}`;
  const t = `${toPos[1].toFixed(5)},${toPos[0].toFixed(5)}`;
  let q = `/journeys?from=${f}&to=${t}`;
  if (time) q += `&${arriveBy ? "arrival" : "departure"}=${encodeURIComponent(time)}`;
  if (wheelchair) q += "&wheelchair=true";
  const res = await fetchJson(q, { ttl: 40000, signal, timeout: 15000 });
  const list = res?.data?.journeys;
  if (!Array.isArray(list) || !list.length) return [];
  return list.map((j) => {
    const legs = (j.legs || []).map((l) => {
      const walk = !l.transit && (l.mode === "WALK" || l.mode === "FOOT");
      const pts = [];
      if (l.origin?.location) pts.push([l.origin.location.longitude, l.origin.location.latitude]);
      for (const st of l.intermediateStops || []) {
        if (st.location) pts.push([st.location.longitude, st.location.latitude]);
      }
      if (l.destination?.location) pts.push([l.destination.location.longitude, l.destination.location.latitude]);
      const depIso = l.departure || l.scheduledDeparture || l.origin?.departure || l.origin?.scheduledDeparture;
      const arrIso = l.arrival || l.scheduledArrival || l.destination?.arrival || l.destination?.scheduledArrival;
      const line = walk ? "" : String(l.line || l.category || l.mode || "").trim();
      return {
        walk,
        line,
        kind: walk ? "Fußweg" : modeKind(l.vehicleType || l.mode, l.category),
        colour: walk ? "#FFFFFF" : modeColour(l.vehicleType || l.mode, l.color),
        towards: l.direction || "",
        platform: l.platform || l.scheduledPlatform || "",
        realtime: !!l.realtime,
        from: {
          name: l.origin?.name === "START" ? "" : (l.origin?.name || ""),
          time: hhmmLocal(depIso),
          pos: l.origin?.location ? [l.origin.location.longitude, l.origin.location.latitude] : null,
        },
        to: {
          name: l.destination?.name === "END" ? "" : (l.destination?.name || ""),
          time: hhmmLocal(arrIso),
          pos: l.destination?.location ? [l.destination.location.longitude, l.destination.location.latitude] : null,
        },
        path: pts,
      };
    });
    return {
      duration: durText(j.duration),
      changes: Number(j.transfers ?? Math.max(0, legs.filter((l) => !l.walk).length - 1)),
      legs,
      source: GTFS_CREDIT,
    };
  });
}

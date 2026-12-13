// The US alert service gives the notice. Where it only names forecast zones,
// use the published NWS boundaries, never a point guessed from the place name.
const events = new Map([
  ["Avalanche Warning", ["warning", 3]],
  ["Avalanche Watch", ["watch", 2]],
  ["Avalanche Advisory", ["advisory", 1]],
]);
const api = "https://api.weather.gov";
const zones = "https://mapservices.weather.noaa.gov/static/rest/services/nws_reference_maps/nws_reference_map/MapServer/";

function validRing(ring) {
  return Array.isArray(ring) && ring.length >= 4 &&
    ring.every(p => Array.isArray(p) && p.length === 2 &&
      Number.isFinite(p[0]) && Math.abs(p[0]) <= 180 && Number.isFinite(p[1]) && Math.abs(p[1]) <= 90) &&
    ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
}

function polygons(g) {
  const parts = g?.type === "MultiPolygon" ? g.coordinates : g?.type === "Polygon" ? [g.coordinates] : null;
  return Array.isArray(parts) && parts.length &&
    parts.every(p => Array.isArray(p) && p.length && p.every(validRing)) ? parts : null;
}

function codes(p) {
  // Identify zones by their UGC only. No URL from the feed goes to fetch.
  if (p.affectedZones != null && !Array.isArray(p.affectedZones)) return [];
  const ids = p.affectedZones?.length ? p.affectedZones.map(url =>
    typeof url === "string" && /^https:\/\/api\.weather\.gov\/zones\/(?:forecast\/([A-Z]{2}Z\d{3})|county\/([A-Z]{2}C\d{3}))$/.exec(url)?.slice(1).find(Boolean)
  ) : p.geocode?.UGC;
  if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === "string" && /^[A-Z]{2}[ZC]\d{3}$/.test(id))) return [];
  return [...new Set(ids)];
}

async function boundaries(get, missing) {
  const found = new Map();
  // Batch by layer. Both use a state and a three-digit number, the last
  // three digits of the county FIPS code for county-based warnings.
  for (const kind of ["Z", "C"]) {
    const ids = [...missing].filter(id => id[2] === kind).sort();
    if (!ids.length || ids.length > 96) continue;
    const county = kind === "C";
    const field = county ? "state || SUBSTRING(fips from 3 for 3)" : "state_zone";
    const values = ids.map(id => "'" + id.slice(0, 2) + id.slice(3) + "'").join(",");
    const query = new URLSearchParams({
      where: field + " IN (" + values + ")", outFields: county ? "state,fips" : "state_zone",
      outSR: 4326, geometryPrecision: 4, maxAllowableOffset: 0.001, f: "geojson",
    });
    try {
      const data = JSON.parse(await get(zones + (county ? 2 : 8) + "/query?" + query));
      for (const f of data.features) {
        const p = f?.properties;
        if (county ? typeof p?.fips !== "string" || !/^\d{5}$/.test(p.fips) : typeof p?.state_zone !== "string") continue;
        const id = county ? p.state + "C" + p.fips.slice(2) : p.state_zone.slice(0, 2) + "Z" + p.state_zone.slice(2);
        const parts = polygons(f.geometry);
        if (parts && ids.includes(id)) found.set(id, parts);
      }
    } catch { /* The alert and its area text still hold. */ }
  }
  return found;
}

function time(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

// PTWC also uses the NWS active list and the same forecast-zone boundaries.
export async function activeNws(get, now, events) {
  const alerts = api + "/alerts/active?event=" + [...events.keys()].map(encodeURIComponent).join(",");
  const data = JSON.parse(await get(alerts));
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new TypeError("Invalid NWS alerts");
  const active = data.features.filter(f => {
    const p = f?.properties;
    return p?.status === "Actual" && p.scope === "Public" && events.has(p.event) && time(p.effective) <= now;
  });
  const replaced = new Set();
  for (const { properties: p } of active) {
    if (Array.isArray(p.references) && (p.messageType === "Cancel" || p.messageType === "Update")) {
      for (const ref of p.references) replaced.add(ref?.identifier);
    }
  }
  const records = new Map();
  for (const { properties: p, geometry } of active) {
    if (typeof p.id !== "string" || !/^[a-z0-9][a-z0-9:_.-]{0,180}$/i.test(p.id) || replaced.has(p.id)) continue;
    if (!["Alert", "Update"].includes(p.messageType) || p.urgency === "Past") continue;
    // A watch can already be in force before the expected onset. The message
    // expires even if the event itself is expected to last longer.
    const start = time(p.effective), end = Math.min(time(p.expires), p.ends == null ? Infinity : time(p.ends));
    if (!(end > now)) continue;
    const [status, level] = events.get(p.event);
    const item = { id: p.id, title: p.event, detail: text(p.description) || text(p.headline), area: text(p.areaDesc),
      url: api + "/alerts/" + encodeURIComponent(p.id), status, level, start, end };
    if (polygons(geometry)) item.geometry = { type: geometry.type, coordinates: geometry.coordinates };
    records.set(p.id, { item, ids: codes(p), p });
  }
  return [...records.values()];
}

export async function withZones(get, records) {
  const missing = new Set(records.flatMap(({ item, ids }) => item.geometry ? [] : ids));
  const shapes = await boundaries(get, missing);
  const result = [];
  for (const { item, ids } of records) {
    // Never draw an incomplete area as if it were the entire warning.
    if (!item.geometry && ids.length && ids.every(id => shapes.has(id))) {
      item.geometry = { type: "MultiPolygon", coordinates: ids.flatMap(id => shapes.get(id)) };
    }
    if (item.geometry || item.area) result.push(item);
  }
  return result;
}

export const avalanche = {
  id: "avalanche", name: "NOAA · National Weather Service", href: "https://www.weather.gov/documentation/services-web-alerts",
  license: "Public domain", licenseUrl: "https://www.weather.gov/disclaimer",
  ttl: 600, hosts: ["api.weather.gov", "mapservices.weather.noaa.gov"],
  async load(get, now) { return withZones(get, await activeNws(get, now, events)); },
};

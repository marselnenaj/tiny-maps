// International volcanic ash SIGMETs, for aviation. Keep the observed area,
// never the forecast polygon the API can return alongside it.
const url = "https://aviationweather.gov/api/data/isigmet?format=geojson&hazard=va";
const hour = 3600000;
function observed(raw, start) {
  const match = /\bVA CLD OBS AT ([01]\d|2[0-3])([0-5]\d)Z\b/.exec(raw);
  if (!match) return;
  const time = new Date(start);
  time.setUTCHours(+match[1], +match[2], 0, 0);
  // A 23:50 observation can be in a bulletin issued just after midnight.
  if (+time > start) time.setUTCDate(time.getUTCDate() - 1);
  if (start - time <= 6 * hour) return +time;
}

function polygon(g) {
  if (g?.type !== "Polygon" || g.coordinates?.length !== 1) return;
  const ring = g.coordinates[0];
  if (!Array.isArray(ring) || ring.length < 4 || ring.length > 2000) return;
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || Math.abs(p[0]) > 180 ||
        !Number.isFinite(p[1]) || Math.abs(p[1]) > 90) return;
    if (i) {
      const [x, y] = ring[i - 1];
      if (Math.abs(x - p[0]) > 180) return;
      area += x * p[1] - y * p[0];
    }
  }
  if (area && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) return { type: "Polygon", coordinates: [ring] };
}

export const ash = {
  id: "ash", name: "NOAA · Aviation Weather Center", href: "https://aviationweather.gov/gfa/#sigmet",
  license: "NOAA / NWS", licenseUrl: "https://www.weather.gov/disclaimer",
  credit: "SIGMET · NOAA / Aviation Weather Center", hosts: ["aviationweather.gov"], ttl: 180, empty204: true,
  async load(get, now) {
    const text = await get(url);
    if (text === null) return []; // also handle 204 besides an empty collection
    const data = JSON.parse(text);
    if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("invalid SIGMET data");
    const rows = new Map();
    for (const f of data.features) {
      const p = f?.properties;
      if (p?.hazard !== "VA" || typeof p.rawSigmet !== "string" || typeof p.qualifier !== "string") continue;
      const raw = p.rawSigmet.replace(/\s+/g, " ");
      // The forecast shares the raw bulletin but has a different seriesId (3F vs 3).
      const head = /\b([A-Z]{4}) SIGMET ([A-Z0-9]{1,6}) VALID\b/.exec(raw);
      if (!head || head[1] !== p.firId || head[2] !== p.seriesId || /\bCNL\b/.test(raw)) continue;
      if (!/^[A-Z]{4}$/.test(p.icaoId) || !p.qualifier.trim() || p.qualifier.length > 100) continue;
      if (!/Z$/.test(p.validTimeFrom) || !/Z$/.test(p.validTimeTo)) continue;
      const start = Date.parse(p.validTimeFrom), end = Date.parse(p.validTimeTo);
      if (!(start <= now && now < end && end - start <= 6 * hour)) continue;
      const at = observed(raw, start), geometry = polygon(f.geometry);
      if (!at || !geometry) continue;
      const id = [p.icaoId, head[1], head[2], start].join("-");
      const band = /\b(SFC|FL\d{3})\/(FL\d{3})\b/.exec(raw.split(" FCST")[0]);
      rows.set(id, { id, title: p.qualifier.replace(/^ERUPTION MT /, ""), area: p.icaoId + " · " + head[1] + " SIGMET " + head[2],
        detail: band?.[0], observed: at, start, end, geometry, level: 1, status: "SIGMET", url: this.href });
    }
    return [...rows.values()];
  },
};

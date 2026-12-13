// Observations, not warnings. ComCat lists other kinds of seismic events too (blasts, ice quakes, ...).
// In particular, its tsunami flag says nothing about a warning at the coast.
const comcat = "https://earthquake.usgs.gov";
const usgs = {
  license: "Public domain", licenseUrl: "https://www.usgs.gov/information-policies-and-instructions/acknowledging-or-crediting-usgs",
  credit: "Courtesy of the U.S. Geological Survey",
};
const point = (x, y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90;

function catalogue(id, path, days, ttl) {
  const quake = id === "earthquake";
  return {
    ...usgs, id, ttl, hosts: ["earthquake.usgs.gov"], name: quake ? "USGS · Earthquake Hazards Program" : "USGS · ComCat",
    href: comcat + (quake ? "/earthquakes/feed/v1.0/geojson.php" : "/data/comcat/"),
    async load(get, now) {
      const data = JSON.parse(await get(comcat + path)), stamp = data?.metadata?.generated;
      if (data?.type !== "FeatureCollection" || !Array.isArray(data.features) || data.metadata?.status !== 200 ||
          !Number.isFinite(stamp) || stamp > now + 300000 || now - stamp > Math.max(900, ttl) * 1000) throw new Error("invalid USGS catalogue");
      const rows = new Map();
      for (const f of data.features) {
        const p = f?.properties, g = f?.geometry;
        if (p?.type !== id || (p.status !== "reviewed" && !(quake && p.status === "automatic"))) continue;
        if (typeof f.id !== "string" || !/^[a-z0-9_-]{1,60}$/i.test(f.id) || g?.type !== "Point" || !Array.isArray(g.coordinates)) continue;
        const [x, y, depth] = g.coordinates;
        const start = p.time, end = start + days * 86400000;
        const title = typeof p.place === "string" ? p.place.trim() : "";
        if (!point(x, y) || !title || !Number.isFinite(start) || start > now || start > stamp || end <= now) continue;
        const row = { id: f.id, title, at: [x, y], start, end, status: "event", level: 1, url: comcat + "/earthquakes/eventpage/" + f.id };
        if (quake) {
          if (!Number.isFinite(p.mag) || p.mag < -5 || p.mag > 10) continue;
          row.magnitude = p.mag;
          row.reviewed = p.status === "reviewed";
          if (Number.isFinite(depth)) row.depth = depth;
        }
        if (!rows.has(f.id) || rows.get(f.id).updated < p.updated) rows.set(f.id, { row, updated: p.updated || 0 });
      }
      return [...rows.values()].map(v => v.row);
    },
  };
}

export const earthquake = catalogue("earthquake", "/earthquakes/feed/v1.0/summary/all_day.geojson", 1, 300);
export const landslide = catalogue("landslide", "/fdsnws/event/1/query?format=geojson&eventtype=landslide&orderby=time&limit=100", 30, 21600);

// This is the current elevated list. A volcano may stay on it long after its latest notice.
// The alert level is for the ground. The aviation code can change independently.
const origin = "https://volcanoes.usgs.gov";
const levels = { ADVISORY: 1, WATCH: 2, WARNING: 3 };
export const volcano = {
  ...usgs, id: "volcano", name: "USGS · Volcano Hazards Program", href: origin + "/hans-public/",
  hosts: ["volcanoes.usgs.gov"], ttl: 1800,
  async load(get, now) {
    const list = JSON.parse(await get(origin + "/vsc/api/volcanoApi/elevated"));
    if (!Array.isArray(list)) throw new Error("invalid USGS elevated list");
    const rows = new Map();
    for (const v of list) {
      if (typeof v?.alertLevel !== "string" || !Object.hasOwn(levels, v.alertLevel) || !point(v.long, v.lat)) continue;
      if (!(typeof v.vnum === "string" || Number.isInteger(v.vnum)) || !/^\d{6}$/.test(v.vnum)) continue;
      const title = typeof v.vName === "string" ? v.vName.trim() : "";
      const start = Date.parse(String(v.sentUtc).replace(" ", "T") + "Z");
      if (!title || !(start <= now) || rows.get(String(v.vnum))?.start >= start) continue;
      rows.set(String(v.vnum), {
        id: String(v.vnum), title, at: [v.long, v.lat], start, end: now + this.ttl * 1000,
        level: levels[v.alertLevel], status: v.alertLevel.toLowerCase(), aviation: /^(GREEN|YELLOW|ORANGE|RED)$/.test(v.colorCode) ? v.colorCode : "",
        detail: typeof v.noticeSynopsis === "string" ? v.noticeSynopsis.trim() : "",
        url: /^DOI-USGS-[A-Z]+-[\dT:+-]+$/.test(v.noticeId) ? origin + "/hans-public/notice/" + v.noticeId : this.href,
      });
    }
    return [...rows.values()];
  },
};

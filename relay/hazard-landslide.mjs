// NVE's regional warnings for Norway. RSS only lists the notices. The CAP
// documents carry their validity, updates, cancellations and actual outlines.
const api = "https://api01.nve.no/hydrology/forecast/landslide/v1.0.10/api/Cap/";
const site = "https://www.varsom.no/en/flood-and-landslide-warning-service/";
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" });
const levels = { Moderate: 1, Severe: 2, Extreme: 3 };
const stamp = s => /(?:Z|[+-]\d\d:\d\d)$/.test(s) ? Date.parse(s) : NaN;

function field(xml, tag) {
  const s = new RegExp("<" + tag + "(?:\\s[^>]*)?>([^<]*)</" + tag + ">").exec(xml)?.[1] || "";
  return s.trim().replace(/\s+/g, " ").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

// Each CAP polygon is a separate closed ring, latitude first. Keep a text-only
// notice if the boundaries are missing or incomplete.
function geometry(areas) {
  const coordinates = [];
  for (const area of areas) {
    const polygons = [...area.matchAll(/<polygon>([^<]*)<\/polygon>/g)];
    if (!polygons.length) return;
    for (const [, polygon] of polygons) {
      const points = polygon.trim().split(/\s+/);
      if (points.length < 4 || points.length > 20000) return;
      const ring = [];
      let area2 = 0;
      for (const point of points) {
        if (!/^\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(point)) return;
        const [lat, lon] = point.split(",").map(Number);
        if (lat < 55 || lat > 82 || Math.abs(lon) > 40) return;
        if (ring.length) area2 += ring.at(-1)[0] * lat - lon * ring.at(-1)[1];
        ring.push([lon, lat]);
      }
      if (!area2 || ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) return;
      if (area2 < 0) ring.reverse();
      coordinates.push([ring]);
    }
  }
  if (coordinates.length) return { type: "MultiPolygon", coordinates };
}

function warning(xml, id, now, replaced) {
  if (!/<alert\b[^>]*xmlns="urn:oasis:names:tc:emergency:cap:1\.2"/.test(xml) || !xml.trim().endsWith("</alert>") ||
      field(xml, "identifier") !== id || field(xml, "sender") !== "nve@nve.no") throw new Error("invalid NVE CAP");
  if (field(xml, "status") !== "Actual" || field(xml, "scope") !== "Public" || !(stamp(field(xml, "sent")) <= now)) return;
  const type = field(xml, "msgType");
  if (type === "Cancel" || type === "Update") {
    // NVE sends "id,sent". Other CAP messages can prefix the sender.
    for (const ref of field(xml, "references").split(" ")) replaced.add(ref.split(",").at(-2));
  }
  if (type !== "Alert" && type !== "Update") return;
  const info = [...xml.matchAll(/<info>([\s\S]*?)<\/info>/g)].find(m => field(m[1], "language") === "en-GB")?.[1];
  if (!info || field(info, "event") !== "Landslide" || field(info, "urgency") === "Past" || field(info, "responseType") === "AllClear") return;
  const start = stamp(field(info, "effective")), end = stamp(field(info, "expires"));
  const title = field(info, "headline"), severity = field(info, "severity");
  if (!(start <= now && now < end) || !title || !Object.hasOwn(levels, severity)) return;
  const areas = [...info.matchAll(/<area>([\s\S]*?)<\/area>/g)].map(m => m[1]);
  const area = areas.map(a => field(a, "areaDesc")).filter(Boolean).join(", ");
  const shape = geometry(areas);
  if (!area && !shape) return;
  const consequences = /<valueName>consequences<\/valueName>\s*(<value>[^<]*<\/value>)/.exec(info)?.[1];
  const detail = [field(info, "description"), field(consequences || "", "value"), field(info, "instruction")].filter(Boolean).join("\n\n");
  const page = /^https?:\/\/www\.varsom\.no\/en\/flood-and-landslide-warning-service\/forecastid\/(\d+)$/.exec(field(info, "web"));
  return { id, title, detail, area, start, end, geometry: shape, status: "warning", level: levels[severity],
    url: page ? site + "forecastid/" + page[1] : site };
}

export const landslideNo = {
  id: "landslide-no", name: "NVE · Varsom", href: site,
  credit: "Varsler fra Jordskredvarslingen i Norge og www.varsom.no",
  license: "NLOD", licenseUrl: "https://data.norge.no/nlod",
  hosts: ["api01.nve.no"], ttl: 600, timeout: 18000,
  async load(get, now) {
    // The previous day's warning can still apply until 06:59 local time.
    const rss = await get(api + "Feed/" + date.format(now - 8 * 3600000) + "/" + date.format(now));
    if (!rss.includes("<channel>") || !rss.trim().endsWith("</rss>")) throw new Error("invalid NVE feed");
    const ids = new Set();
    for (const [, item] of rss.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const id = field(item, "guid");
      if (!/^2\.49\.0\.1\.578\.1\.\d{12}\.\d{1,12}$/.test(id)) throw new Error("invalid NVE ID");
      ids.add(id);
    }
    if (ids.size > 12) throw new Error("too many NVE notices");
    const rows = [], replaced = new Set(), pending = [...ids];
    while (pending.length) {
      const batch = pending.splice(0, 3);
      rows.push(...await Promise.all(batch.map(async id => warning(await get(api + "Id/" + id, 86400), id, now, replaced))));
    }
    return rows.filter(row => row && !replaced.has(row.id));
  },
};

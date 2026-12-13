// Current national lists and a dated catalogue. A colour for aircraft is
// independent of the alert level on the ground.
const name = s => typeof s === "string" ? s.trim() : "";
function stamp(s) {
  if (typeof s !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+09:00)$/.test(s)) return NaN;
  return Date.parse(s);
}
function features(raw) {
  const data = JSON.parse(raw);
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("invalid volcano catalogue");
  return data.features;
}
function point(f) {
  if (f?.type !== "Feature" || f.geometry?.type !== "Point" || !Array.isArray(f.geometry.coordinates)) return;
  const [x, y] = f.geometry.coordinates;
  if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90) return [x, y];
}

const nz = {
  id: "volcano-nz", name: "GeoNet", href: "https://www.geonet.org.nz/volcano",
  credit: "New Zealand GeoNet and its sponsors NHC, Earth Sciences NZ, LINZ, NEMA and MBIE",
  license: "GeoNet Data Policy", licenseUrl: "https://www.geonet.org.nz/policy",
  hosts: ["api.geonet.org.nz"], ttl: 600,
  async load(get, now) {
    const list = features(await get("https://api.geonet.org.nz/volcano/val"));
    const rows = [], seen = new Set();
    for (const f of list) {
      const p = f?.properties, at = point(f), id = p?.volcanoID, title = name(p?.volcanoTitle);
      if (typeof id !== "string" || !/^[a-z0-9-]{1,60}$/.test(id) || !title || !at ||
          !Number.isInteger(p.level) || p.level < 0 || p.level > 5) continue;
      // The Kermadec Islands are on the other side of the date line.
      if (at[1] > -28 || !(at[0] >= 165 && at[1] >= -49 || at[0] <= -175 && at[1] >= -33)) continue;
      if (seen.has(id)) throw new Error("ambiguous GeoNet level");
      seen.add(id);
      if (!p.level) continue;
      // VAL 1–2: unrest, 3–4: minor/moderate eruption, 5: major eruption.
      // No issue time in VAL. These times only bound the life of the snapshot.
      const code = name(p.acc).toUpperCase();
      rows.push({ id, title, at, start: now, end: now + this.ttl * 1000, url: this.href + "/" + id,
        status: "VAL " + p.level, level: [0, 1, 1, 2, 2, 3][p.level],
        aviation: /^(GREEN|YELLOW|ORANGE|RED)$/.test(code) ? code : "",
        detail: [name(p.activity), name(p.hazards)].filter(Boolean).join(" ") });
    }
    if (!seen.size) throw new Error("invalid GeoNet levels");
    return rows;
  },
};

const colours = ["green", "yellow", "orange", "red"];
const iceland = {
  id: "volcano-is", name: "Icelandic Meteorological Office",
  href: "https://en.vedur.is/earthquakes-and-volcanism/volcanoes/aviation-color-code/",
  credit: "Icelandic Meteorological Office · Aviation colour codes selected and mapped by tiny maps",
  license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  hosts: ["api.vedur.is"], ttl: 600,
  async load(get, now) {
    const list = JSON.parse(await get("https://api.vedur.is/epos/volcano/general-information/volcanoes-status"));
    if (!Array.isArray(list)) throw new Error("invalid EPOS list");
    const rows = [], seen = new Set();
    for (const v of list) {
      const id = v?.volcano_id, title = name(v?.volcano_name), level = colours.indexOf(v?.status);
      if (typeof id !== "string" || !/^\d{6}$/.test(id) || !title || level < 0 || v.source_of_information !== "IMO") continue;
      const { longitude: x, latitude: y } = v;
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -26 || x > -12 || y < 62 || y > 68) continue;
      const start = stamp(v.publication_date);
      const end = Math.min(now + this.ttl * 1000, v.end_date === null ? Infinity : stamp(v.end_date));
      if (!(start <= now && now < end)) continue;
      if (seen.has(id)) throw new Error("ambiguous EPOS colour");
      seen.add(id);
      if (level) rows.push({ id, title, at: [x, y], start, end, status: v.status.toUpperCase(), level, url: this.href });
    }
    if (!seen.size) throw new Error("invalid EPOS colours");
    return rows;
  },
};

// JMA VolcanicWarning code table 81. Use only the status for the volcano
// itself, never a municipal response code, a forecast or the previous level.
const warnings = {
  12: ["レベル２（火口周辺規制）", 1], 13: ["レベル３（入山規制）", 2],
  14: ["レベル４（高齢者等避難）", 3], 15: ["レベル５（避難）", 3],
  22: ["火口周辺危険", 1], 23: ["入山危険", 2], 24: ["山麓厳重警戒", 3], 25: ["居住地域厳重警戒", 3],
  36: ["周辺海域警戒", 1],
};
const japan = {
  id: "volcano-jp", name: "Japan Meteorological Agency", href: "https://www.jma.go.jp/bosai/volcano/",
  credit: "気象庁 · JMA volcano status and locations selected and mapped by tiny maps",
  license: "PDL 1.0", licenseUrl: "https://www.jma.go.jp/jma/kishou/info/coment.html",
  hosts: ["www.jma.go.jp"], ttl: 300,
  async load(get, now) {
    const list = JSON.parse(await get(this.href + "data/warning.json"));
    if (!Array.isArray(list)) throw new Error("invalid JMA status list");
    if (!list.length) return [];
    const sites = JSON.parse(await get(this.href + "const/volcano_list.json", 86400));
    if (!Array.isArray(sites) || !sites.length) throw new Error("invalid JMA volcano list");
    const rows = [], seen = new Set();
    for (const report of list) {
      const id = report?.eventId, start = stamp(report?.reportDatetime);
      if (typeof id !== "string" || !/^\d{3}$/.test(id) || !(start <= now) || !Array.isArray(report.volcanoInfos)) continue;
      const target = report.volcanoInfos.filter(i => i?.type === "噴火警報・予報（対象火山）");
      if (target.length !== 1 || !Array.isArray(target[0].items) || target[0].items.length !== 1) continue;
      const item = target[0].items[0];
      if (!Array.isArray(item?.areas) || item.areas.length !== 1 || item.areas[0]?.code !== id) continue;
      const matches = sites.filter(s => s?.code === id);
      if (matches.length !== 1 || !name(matches[0].name_jp) || matches[0].name_jp !== item.areas[0].name) continue;
      const { name_jp, name_en, latlon } = matches[0];
      if (!Array.isArray(latlon) || latlon.length !== 2 || !latlon.every(s => typeof s === "string" && /^\d{2,3}(?:\.\d+)?$/.test(s))) continue;
      const [y, x] = latlon.map(Number);
      if (x < 122 || x > 150 || y < 22 || y > 47) continue;
      if (seen.has(id)) throw new Error("ambiguous JMA status");
      seen.add(id);
      if (typeof item.code !== "string" || !Object.hasOwn(warnings, item.code) || item.name !== warnings[item.code][0] ||
          !["継続", "引上げ", "引下げ", "発表", "切替"].includes(item.condition)) continue;
      rows.push({ id, title: [name(name_en), name_jp].filter(Boolean).join(" · "), at: [x, y],
        start, end: now + this.ttl * 1000, status: item.name, level: warnings[item.code][1], detail: item.condition, url: this.href });
    }
    if (!seen.size) throw new Error("unmatched JMA status list");
    return rows;
  },
};

// An EONET episode can stay open for years. Only show dated activity from
// the past month, once per Smithsonian volcano number (also used by USGS and IMO).
const nasa = "https://eonet.gsfc.nasa.gov";
const eonet = {
  id: "volcano-eonet", name: "NASA EONET", href: nasa + "/event-curation",
  credit: "NASA EONET · Smithsonian Global Volcanism Program",
  license: "EONET Disclaimer", licenseUrl: nasa + "/what-is-eonet#disclaimer",
  hosts: ["eonet.gsfc.nasa.gov"], ttl: 3600,
  async load(get, now) {
    const list = features(await get(nasa + "/api/v3/events/geojson?category=volcanoes&status=open&days=30"));
    const rows = new Map();
    for (const f of list) {
      const p = f?.properties, at = point(f), title = name(p?.title);
      if (!at || !title || p.closed !== null || typeof p.id !== "string" || !/^EONET_\d{1,12}$/.test(p.id) ||
          !Array.isArray(p.categories) || !p.categories.some(c => c?.id === "volcanoes") || !Array.isArray(p.sources)) continue;
      const sources = p.sources.filter(s => s?.id === "SIVolcano");
      if (sources.length !== 1 || typeof sources[0].url !== "string") continue;
      const id = /^https:\/\/volcano\.si\.edu\/volcano\.cfm\?vn=(\d{6})$/.exec(sources[0].url)?.[1];
      const start = stamp(p.date), end = start + 30 * 86400000;
      if (!id || !(start <= now && now < end) || rows.get(id)?.start >= start) continue;
      rows.set(id, { id, title, at, start, end, level: 1, status: "event", url: nasa + "/api/v3/events/" + p.id });
    }
    return [...rows.values()];
  },
};

export const volcanoes = [nz, iceland, japan, eonet];

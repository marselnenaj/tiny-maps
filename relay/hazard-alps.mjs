// EAWS regional forecasts. Keep every rated height and period in the sheet.
// Only the colour uses the highest rating. An unrated region has no sign.
const ratings = ["", "low", "moderate", "considerable", "high", "very_high"];
const problems = {
  new_snow: "Neuschnee", wind_slab: "Triebschnee", persistent_weak_layers: "Altschnee",
  wet_snow: "Nassschnee", gliding_snow: "Gleitschnee", no_distinct_avalanche_problem: "Kein ausgeprägtes Lawinenproblem",
};
const periods = { all_day: "", earlier: "früher", later: "später" };
const period = s => Object.hasOwn(periods, s) ? periods[s] : s;
const by = "https://lawinenwarndienst.bayern.de/";
const albina = "https://lawinen.report/";
const swiss = "https://www.slf.ch/";
const norway = "https://www.varsom.no/en/snow/avalanche-bulletins/";
const nve = "https://api01.nve.no/hydrology/forecast/avalanche/v6.3.2/api/";
const eaws = "regions.avalanches.org";
const cc = { license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" };
const stamp = t => /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(t) ? Date.parse(t) : NaN;
const text = s => typeof s === "string" ? s.replace(/<br\s*\/?>/gi, "\n").replace(/&nbsp;/g, " ").trim() : "";
const paragraphs = a => a.map(text).filter(Boolean).join("\n\n");

// Reject reversed axes, open rings and shapes outside the service's region.
// Without a complete outline the region only appears in the list.
function parts(g, north = false) {
  const polys = g?.type === "MultiPolygon" ? g.coordinates : g?.type === "Polygon" ? [g.coordinates] : null;
  if (!Array.isArray(polys) || !polys.length) return;
  for (const poly of polys) {
    if (!Array.isArray(poly) || !poly.length) return;
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 4) return;
      let area = 0, prev = ring[0];
      for (const p of ring) {
        if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) return;
        const [x, y] = p;
        if (north ? x < -10 || x > 40 || y < 55 || y > 82 : x < 5 || x > 16 || y < 45 || y > 49) return;
        area += prev[0] * y - prev[1] * x;
        prev = p;
      }
      if (!area || ring[0][0] !== prev[0] || ring[0][1] !== prev[1]) return;
    }
  }
  return polys;
}

// Only five EAWS files and one Norwegian region list. Recheck boundaries
// daily, independently of the ten-minute forecasts. Never cache failures.
const shapes = new Map();
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Vienna" });
async function regions(get, code, day) {
  if (shapes.get(code)?.day === day) return shapes.get(code).areas;
  const areas = new Map();
  function add(id, p) { areas.set(id, areas.has(id) ? undefined : p); }
  try {
    if (code === "NO") {
      const data = JSON.parse(await get(nve + "Region/0"));
      for (const r of data) {
        // NVE sends each polygon as space-separated lat,lon pairs.
        const coordinates = r.Polygon.map(s => [s.trim().split(/\s+/).map(pair =>
          /^\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(pair) ? pair.split(",").map(Number).reverse() : null)]);
        add(r.Id, parts({ type: "MultiPolygon", coordinates }, true));
      }
    } else {
      const data = JSON.parse(await get("https://" + eaws + "/micro-regions/" + code + "_micro-regions.geojson.json"));
      for (const { properties: p, geometry } of data.features) {
        if (!p.id.startsWith(code + "-") || (p.start_date && day < p.start_date) || (p.end_date && day >= p.end_date)) continue;
        add(p.id, parts(geometry));
      }
    }
    if (areas.size && [...areas.values()].every(Boolean)) shapes.set(code, { day, areas });
  } catch { return new Map(); }
  return areas;
}

function row(id, title, coordinates, forecast) {
  const geometry = coordinates && { type: "MultiPolygon", coordinates };
  const level = Math.max(1, Math.min(3, forecast.danger - 1));
  return { id, title, geometry, level, ...forecast };
}

function conditions(v) {
  const metres = h => h === "treeline" ? "Waldgrenze" : h + " m";
  const { lowerBound: lo, upperBound: hi } = v.elevation || {};
  return [period(v.validTimePeriod), lo && "ab " + metres(lo), hi && "bis " + metres(hi),
    v.aspects?.join(" ")].filter(Boolean).join(" · ");
}

function describe(b, headline) {
  const bands = b.dangerRatings.map(r => [ratings.indexOf(r.mainValue) + "/5", conditions(r)].filter(Boolean).join(" · "));
  const issues = (b.avalancheProblems || []).map(p => {
    const name = Object.hasOwn(problems, p.problemType) ? problems[p.problemType] : p.problemType;
    const zone = p.customData?.CH?.coreZoneText;
    return [name, zone && period(p.validTimePeriod), zone || conditions(p), text(p.comment)].filter(Boolean).join("\n");
  });
  const a = b.avalancheActivity, s = b.snowpackStructure;
  const trends = (b.tendency || []).map(t => paragraphs([t.highlights, t.comment])).filter(Boolean);
  return paragraphs([bands.join("\n"), headline, a?.highlights, a?.comment, ...issues, s?.highlights, s?.comment,
    trends.length && "Tendenz\n" + trends.join("\n")]);
}

async function caaml(get, now, codes, docs, url) {
  const ch = codes[0] === "CH", selected = new Map();
  let current = false, elapsed = false, latestEnd = 0;
  function collect(b, headline, shape) {
    const published = stamp(b.publicationTime), start = stamp(b.validTime?.startTime), end = stamp(b.validTime?.endTime);
    if (end <= now) { elapsed = true; if (end > latestEnd) latestEnd = end; }
    if (!(published <= now && start <= now && now < end) || b.lang !== "de" || !b.bulletinID) return;
    current = true;
    for (const r of b.regions) {
      const id = r.regionID;
      if (!text(r.name) || !/^[A-Z]{2}(?:-[A-Z0-9]+)+$/.test(id) || !codes.some(c => id.startsWith(c + "-"))) continue;
      const prev = selected.get(id);
      // The Euregio and Kärnten bulletins can include the same area.
      if (!prev || published > prev.published) selected.set(id, { b, r, shape, headline, published, start, end });
      else if (published === prev.published && (ch || b.bulletinID !== prev.b?.bulletinID)) prev.b = null;
    }
  }
  for (const data of docs) {
    if (ch) {
      if (data?.type !== "FeatureCollection") throw new Error("invalid SLF bulletin");
      for (const { properties: p, geometry, id } of data.features) {
        if (p.regions?.length === 1 && p.regions[0].regionID === "CH-" + id) collect(p, "", parts(geometry));
      }
    } else {
      for (const b of data.bulletins) collect(b, data.customData?.ALBINA?.generalHeadline);
    }
  }
  if (elapsed && !current && now - latestEnd <= 86400000) throw new Error("outdated avalanche bulletin");
  const groups = new Map();
  for (const { b, r, shape, headline, published, start, end } of selected.values()) {
    if (!b?.dangerRatings?.length) continue;
    const levels = b.dangerRatings.map(v => ratings.indexOf(v.mainValue));
    const min = Math.min(...levels), danger = Math.max(...levels);
    if (min < 1) continue;
    const status = (min === danger ? danger : min + "–" + danger) + "/5";
    const detail = describe(b, headline);
    // SLF repeats forecasts under different bulletin IDs. Group identical
    // reports in the list, but give each micro-region its own sign and name.
    const key = JSON.stringify([ch ? "" : b.bulletinID, published, start, end, status, detail]);
    if (!groups.has(key)) groups.set(key, { forecast: { published, start, end, status, detail, danger, url }, members: [] });
    groups.get(key).members.push({ id: r.regionID, name: r.name, shape });
  }
  const areas = new Map();
  if (!ch && groups.size) {
    const day = localDay.format(now);
    const needed = codes.filter(c => [...selected.keys()].some(id => id.startsWith(c + "-")));
    const files = await Promise.all(needed.map(c => regions(get, c, day)));
    for (const file of files) for (const [k, v] of file) areas.set(k, v);
  }
  const result = [];
  for (const { forecast, members } of groups.values()) {
    if (members.length > 1) {
      forecast.group = members[0].id;
      forecast.area = members.map(r => r.name).join(", ");
    }
    for (const r of members) result.push(row(r.id, r.name, ch ? r.shape : areas.get(r.id), forecast));
  }
  return result;
}

const oslo = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "medium" });
// NVE's day and validity timestamps use Oslo wall time without an offset.
// Check each end separately: the clock can change during the forecast day.
function inOslo(t) {
  if (typeof t !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?$/.test(t)) return NaN;
  for (const offset of ["+01:00", "+02:00"]) {
    const date = Date.parse(t + offset);
    if (Number.isFinite(date) && oslo.format(date) === t.slice(0, 19).replace("T", " ")) return date;
  }
  return NaN;
}

async function norwegian(get, now) {
  const day = oslo.format(now).slice(0, 10);
  const data = JSON.parse(await get(nve + "RegionSummary/Simple/2/" + day + "/" + day));
  const result = [], seen = new Set();
  if (!Array.isArray(data)) throw new Error("invalid NVE avalanche summary");
  const areas = await regions(get, "NO", day);
  for (const r of data) {
    if (seen.has(r.Id)) throw new Error("duplicate NVE forecast region");
    seen.add(r.Id);
    if (r.AvalancheWarningList.length !== 1) continue;
    const a = r.AvalancheWarningList[0];
    const start = inOslo(a.ValidFrom), end = inOslo(a.ValidTo), published = inOslo(a.PublishTime);
    if (!(start <= now && now < end && published <= now) || !/^[1-5]$/.test(a.DangerLevel)) continue;
    if (!Number.isInteger(r.Id) || r.Id !== a.RegionId || !text(r.Name) || a.RegionName !== r.Name || !text(a.MainText)) continue;
    result.push(row(String(r.Id), r.Name, areas.get(r.Id), {
      start, end, published, danger: Number(a.DangerLevel), status: a.DangerLevel + "/5",
      detail: text(a.MainText), url: norway + "forecast/" + encodeURIComponent(r.Name) + "/" + day + "/",
    }));
  }
  return result;
}

export const alps = [
  {
    id: "avalanche-alps", name: "ALBINA · Lawinen.report", href: albina, ...cc,
    credit: "Lawinenwarndienst des Landes Tirol · Lawinenwarndienst Kärnten, Amt der Kärntner Landesregierung · " +
      "Lawinenwarndienst der Autonomen Provinz Bozen · Lawinenwarndienst der Autonomen Provinz Trient · " +
      "Kartendarstellung und Aufbereitung von tiny maps",
    hosts: ["avalanche.report", eaws], ttl: 600,
    async load(get, now) {
      const docs = await Promise.all(["EUREGIO", "AT-02"].map(async code =>
        JSON.parse(await get("https://avalanche.report/bulletins/latest/" + code + "_de_CAAMLv6.json"))));
      return caaml(get, now, ["AT-02", "AT-07", "IT-32-BZ", "IT-32-TN"], docs, albina + "bulletin/latest");
    },
  },
  {
    id: "avalanche-by", name: "Lawinenwarndienst Bayern", href: by, credit: "Kartendarstellung und Aufbereitung von tiny maps",
    license: "Nutzungsbedingungen", licenseUrl: by + "presse/", hosts: ["static.de-by.lawinen-warnung.eu", eaws], ttl: 600,
    async load(get, now) {
      const data = await get("https://static.de-by.lawinen-warnung.eu/bulletins/latest/DE-BY_de_CAAMLv6.json");
      return caaml(get, now, ["DE-BY"], [JSON.parse(data)], "https://lawinen-warnung.eu/bulletin/DE-BY/latest");
    },
  },
  {
    id: "avalanche-ch", name: "WSL-Institut für Schnee- und Lawinenforschung SLF", href: swiss, ...cc,
    credit: "Auswahl und Kartendarstellung von tiny maps", hosts: ["aws.slf.ch"], ttl: 600,
    async load(get, now) {
      const data = await get("https://aws.slf.ch/api/bulletin/caaml/v5/de/geojson");
      return caaml(get, now, ["CH"], [JSON.parse(data)], swiss + "de/lawinenbulletin-und-schneesituation/");
    },
  },
  {
    id: "avalanche-no", name: "NVE · Varsom", href: norway, credit: "Varsler fra Snøskredvarslingen i Norge og www.varsom.no",
    license: "NLOD", licenseUrl: "https://data.norge.no/nlod", hosts: ["api01.nve.no"], ttl: 600, load: norwegian,
  },
];

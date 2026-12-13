// The two centres publish one latest CAP each. A cancellation for one section
// of coast can appear alongside continuing watches for the others.
import { activeNws, withZones } from "./hazard-avalanche.mjs";

const origin = "https://www.tsunami.gov";
const levels = { Warning: 3, Advisory: 2, Watch: 1 };

function activeCode(code, centre, status) {
  const m = /^\/O\.(?:NEW|CON|EXA|EXB|EXT|COR)\.([A-Z]{4})\.TS\.([WAY])\./.exec(code);
  return m?.[1] === centre && m[2] === { warning: "W", advisory: "Y", watch: "A" }[status];
}

function field(xml, tag) {
  const part = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">").exec(xml)?.[1]?.trim() || "";
  const value = part.startsWith("<![CDATA[") && part.endsWith("]]>") ? part.slice(9, -3) :
    part.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return value.trim().replace(/\s+/g, " ");
}
const stamp = s => /(?:Z|[+-]\d\d:\d\d)$/.test(s) ? Date.parse(s) : NaN;

// Only the official product for this exact bulletin may supply the coastal sites.
// Build the two addresses here. Never forward a URL taken from a feed to fetch().
function product(web, identifier, centre) {
  const m = /^https?:\/\/www\.tsunami\.gov\/events\/(PAAQ|PHEB)\/(\d{4}\/\d\d\/\d\d)\/([a-z0-9]+)\/(\d+)\/([A-Z]{4}\d\d)\/\5\.txt$/.exec(web);
  if (!m || m[1] !== centre || identifier !== centre + "-" + m[4] + "-" + m[3]) return;
  const [, , date, event, number, wmo] = m;
  const stem = origin + "/events/" + centre + "/" + date + "/" + event + "/" + number + "/" + wmo + "/" + wmo;
  return { event, number, wmo, url: stem + ".txt", tex: stem + "TEX.xml" };
}

async function bulletin(get, centre) {
  const xml = await get(origin + "/events/xml/" + centre + "CAP.xml");
  const cap = xml.replace(/<!--[\s\S]*?-->/g, "").trim().replace(/^<\?xml[^>]*>\s*/, "");
  if (!/^<alert\b[^>]*xmlns="urn:oasis:names:tc:emergency:cap:1\.2"/.test(cap) || !cap.endsWith("</alert>")) {
    throw new Error(centre === "PAAQ" ? "invalid NTWC CAP" : "invalid PTWC CAP");
  }
  return cap;
}

function sections(cap, now, centre) {
  const identifier = field(cap, "identifier"), sent = stamp(field(cap, "sent"));
  const senderOk = centre === "PHEB" ? /^(?:ptwc|ntwc)@noaa\.gov$/ : /^ntwc@noaa\.gov$/;
  if (!identifier.startsWith(centre + "-") || !/^[A-Z]{4}-\d+-[a-z0-9]+$/.test(identifier) || !senderOk.test(field(cap, "sender")) ||
      field(cap, "status") !== "Actual" || field(cap, "scope") !== "Public" ||
      !/^(Alert|Update)$/.test(field(cap, "msgType")) || !(sent <= now)) return [];
  const out = [];
  for (const [i, info] of [...cap.matchAll(/<info>([\s\S]*?)<\/info>/g)].entries()) {
    const s = info[1], title = field(s, "event"), type = /^Tsunami (Warning|Advisory|Watch)$/.exec(title)?.[1];
    if (!type || field(s, "urgency") === "Past" || field(s, "responseType") === "AllClear") continue;
    const start = stamp(field(s, "effective") || field(cap, "sent")), end = stamp(field(s, "expires"));
    if (!(start <= now && now < end)) continue;
    const detail = field(s, "headline"), area = field(s, "areaDesc");
    if (!detail || !area || /\b(?:test|exercise|cancelled|canceled|expired)\b/i.test(detail)) continue;
    const vtec = /<valueName>VTEC<\/valueName>\s*<value>([^<]*)<\/value>/.exec(s)?.[1];
    if ((vtec || centre === "PHEB") && !activeCode(vtec, centre, type.toLowerCase())) continue;
    const p = product(field(s, "web"), identifier, centre);
    const group = identifier + "-" + i;
    const item = { id: group, group, title, detail, area, start, end, status: type.toLowerCase(), level: levels[type], url: p?.url || origin + "/" };
    out.push({ item, type, p, sent, info: s });
  }
  return out;
}

// EventLatLon and the Atom coordinates describe the originating earthquake.
// A TEX site belongs to a coast segment via siteSegmentID. Zero means no segment.
// Keep the text alone if the companion document is missing or cannot be matched.
function coastalSites(tex, alerts) {
  const { p, sent } = alerts[0];
  const plain = alerts.map(a => a.item);
  if (!p || !tex.endsWith("</tsunamiEvent>") || field(tex, "WMOCenterID") !== "PAAQ" ||
      field(tex, "WMOID") !== p.wmo || field(tex, "TWCEventID") !== p.event ||
      field(tex, "bulletinNumber") !== p.number || stamp(field(tex, "bulletinIssueTime")) !== sent) return plain;
  if (field(tex, "testMessage") !== "false") return [];
  const segments = new Map(), sites = new Map();
  for (const [, id, block] of tex.matchAll(/<segment id="([1-9]\d*)">([\s\S]*?)<\/segment>/g)) {
    const type = field(block, "segmentCategory"), area = field(block, "regionName");
    const a = alerts.find(a => a.p?.tex === p.tex && a.type === type && a.item.area === area);
    if (a) segments.set(id, a.item);
  }
  for (const [, id, block] of tex.matchAll(/<site id="(\d+)">([\s\S]*?)<\/site>/g)) {
    const loc = field(block, "location"), item = segments.get(field(loc, "siteSegmentID"));
    if (!item) continue;
    const title = [field(loc, "siteName"), field(loc, "siteStateName")].filter(Boolean).join(", ");
    const lat = Number(field(loc, "geo:lat") || NaN), lon = Number(field(loc, "geo:long") || NaN);
    if (!title || !(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) || (!lat && !lon)) continue;
    if (!sites.has(item)) sites.set(item, []);
    sites.get(item).push({ ...item, id: item.group + "-" + id, title, at: [lon, lat] });
  }
  return plain.flatMap(item => sites.get(item) || [item]);
}

export const tsunami = {
  id: "tsunami", name: "NOAA · National Tsunami Warning Center", href: origin + "/",
  license: "Public domain", licenseUrl: "https://www.weather.gov/disclaimer",
  hosts: ["www.tsunami.gov"], ttl: 120,
  async load(get, now) {
    const alerts = sections(await bulletin(get, "PAAQ"), now, "PAAQ");
    if (!alerts.length) return [];
    const url = alerts[0].p?.tex;
    const tex = url ? await get(url).catch(() => "") : "";
    return coastalSites(tex.trim(), alerts);
  },
};

// Only domestic PTWC warning products. WEPA40 and WECA41 are international
// threat estimates. They do not establish local warnings for every named coast.
const islands = {
  WEHW40: /^HIZ\d{3}$/, WEZS40: /^ASZ\d{3}$/, WEGM40: /^(GU|MP)Z\d{3}$/,
  WECA40: /^(PR|VI)Z\d{3}$/, WECA60: /^(PR|VI)Z\d{3}$/,
};
const types = new Map(Object.entries(levels).map(([type, level]) => ["Tsunami " + type, [type.toLowerCase(), level]]));
async function islandWarnings(get, now) {
  const [cap, active] = await Promise.all([
    bulletin(get, "PHEB"), activeNws(get, now, types).catch(() => null),
  ]);
  const records = [];
  for (const { item, info, p } of sections(cap, now, "PHEB")) {
    const zones = islands[p?.wmo];
    if (!zones) continue;
    const ids = [...new Set([...info.matchAll(/<geocode>([\s\S]*?)<\/geocode>/g)]
      .filter(m => field(m[1], "valueName") === "UGC").map(m => field(m[1], "value")))];
    records.push({ item, ids: ids.every(id => zones.test(id)) ? ids : [] });
  }
  // A bulletin for one island group can displace an active one for another.
  // Never bring the current bulletin back from a delayed NWS copy after an
  // update or cancellation, even when the cancellation has no zone codes.
  if (!active && !records.length) throw new Error("NWS active list unavailable");
  const latest = field(cap, "status") === "Actual" && product(field(cap, "web"), field(cap, "identifier"), "PHEB");
  const sent = stamp(field(cap, "sent")), current = records.length > 0, seen = new Set();
  for (const { item, ids, p } of (active || []).sort((a, b) => b.item.start - a.item.start)) {
    const wmo = /^([A-Z]{4}\d\d) PHEB /.exec(p.parameters?.WMOidentifier?.[0])?.[1];
    const zones = islands[wmo], code = p.parameters?.VTEC;
    if (!zones || !ids.length || !ids.every(id => zones.test(id)) || !(stamp(p.sent) <= now)) continue;
    if (islands[latest?.wmo] && latest.wmo.slice(0, 4) === wmo.slice(0, 4) && (current || stamp(p.sent) <= sent)) continue;
    if (p.language && !/^en\b/i.test(p.language)) continue;
    if (!Array.isArray(code) || code.length !== 1 || !activeCode(code[0], "PHEB", item.status)) continue;
    if (ids.some(id => seen.has(id))) continue;
    for (const id of ids) seen.add(id);
    // Even an explicit CAP circle may refer to the earthquake. Use zones only.
    delete item.geometry;
    item.group = item.id;
    records.push({ item, ids });
  }
  return withZones(get, records);
}

export const coasts = [{
  id: "tsunami-ptwc", name: "NOAA · Pacific Tsunami Warning Center / NWS", href: origin + "/",
  license: tsunami.license, licenseUrl: tsunami.licenseUrl, ttl: 120,
  hosts: ["www.tsunami.gov", "api.weather.gov", "mapservices.weather.noaa.gov"], load: islandWarnings,
}];

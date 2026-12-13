import { localTime } from "./works-time.mjs";

const join = (...parts) => parts.filter(Boolean).join(" · ");
const bare = text => text.replace(/<\/?[\w.-]+:/g, prefix => prefix.startsWith("</") ? "</" : "<");
const elements = new Map();
function tag(xml, key) {
  if (!elements.has(key)) elements.set(key, new RegExp("<" + key + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + key + ">"));
  return elements.get(key).exec(xml)?.[1].trim() || "";
}
function label(value) {
  return (tag(value, "value") || value).replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"');
}
function words(value) {
  return /^(unknown|other|unspecified)$/.test(value) ? "" : value.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}

function interval(from, to, now, zone = "UTC", open = false) {
  const start = localTime(from, zone), end = localTime(to, zone, true);
  if (start == null || start > now || (end == null ? to || !open : end <= now)) return;
  return { start, end };
}

// Accept explicitly active periods only. Recurring and excluded periods need schedule evaluation.
function validity(xml, now) {
  if (!/^(active|definedByValidityTimeSpec)$/.test(tag(xml, "validityStatus"))) return;
  if (/<(?:exceptionPeriod|recurring\w+)\b/.test(xml)) return;
  const span = interval(tag(xml, "overallStartTime"), tag(xml, "overallEndTime"), now, "UTC", true);
  if (!span || !/<validPeriod\b/.test(xml)) return span;
  for (const [, part] of xml.matchAll(/<validPeriod\b[^>]*>([\s\S]*?)<\/validPeriod>/g)) {
    const active = interval(tag(part, "startOfPeriod"), tag(part, "endOfPeriod"), now);
    if (active) return { start: Math.max(span.start, active.start), end: Math.min(span.end ?? Infinity, active.end) };
  }
}

function datexPoint(xml) {
  const point = tag(xml, "pointCoordinates") || tag(xml, "coordinatesForDisplay");
  if (point) return [Number(tag(point, "longitude") || NaN), Number(tag(point, "latitude") || NaN)];
  if (!/<gmlLineString\b[^>]*srsName="(?:WGS 84|[^"]*4326)"/.test(xml)) return [];
  const [lat, lon] = tag(xml, "posList").split(/\s+/, 2).map(Number);
  return [lon, lat];
}

// DATEX II v2/v3 situation records. Only read fixed elements, never expand XML entities.
export function datex(text, now, point = datexPoint) {
  const xml = bare(text);
  const published = localTime(tag(xml, "publicationTime"), "UTC");
  if (published == null || published > now + 300000 || now - published > 2 * 3600000) return [];
  const out = [];
  for (const [, attrs, s] of xml.matchAll(/<situationRecord\b([^>]*)>([\s\S]*?)<\/situationRecord>/g)) {
    const type = /(?:^|\s)(?:xsi:)?type="(?:[\w.-]+:)?(\w+)"/.exec(attrs)?.[1];
    if (type !== "ConstructionWorks" && type !== "MaintenanceWorks" &&
        !(/^(RoadOrCarriagewayOrLaneManagement|SpeedManagement)$/.test(type) && tag(s, "causeType") === "roadMaintenance")) continue;
    const maintenance = tag(s, "roadMaintenanceType");
    if (/snow|salting|gritting|deIcing|winter|cleaning|grassCutting/i.test(maintenance)) continue;
    if (/^(unlikely|riskOf|provisional)$/.test(tag(s, "probabilityOfOccurrence"))) continue;
    const status = tag(s, "operatorActionStatus");
    if (status && status !== "implemented") continue;
    const span = validity(s, now);
    if (!span) continue;
    const [lon, lat] = point(s);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const road = label(tag(s, "roadName") || tag(s, "roadNumber") || tag(s, "name"));
    const km = tag(s, "kilometerPoint"), speed = tag(s, "temporarySpeedLimit");
    const restriction = tag(s, "roadOrCarriagewayOrLaneManagementType") || tag(s, "trafficConstrictionType");
    const comment = label(tag(s, "generalPublicComment"));
    const detail = join(tag(s, "municipality"), km && "km " + km, tag(s, "roadDestination"),
      words(restriction) || words(maintenance || tag(s, "constructionWorkType") || "roadworks"),
      speed && speed + " km/h", /^Titre:/.test(comment) ? "" : comment);
    out.push({ lon, lat, road, detail, ...span });
  }
  return out;
}

// Flemish lines use Belgian Lambert 72 (east, north). Point axes in DATEX are north, east.
// Inverse Lambert conformal conic (EPSG:31370), then the seven-parameter BD72 conversion (EPSG:15929).
function flandersPoint(xml) {
  const [east, north] = /srsName="EPSG:31370"/.test(xml)
    ? tag(xml, "posList").split(/\s+/, 2).map(Number) : datexPoint(xml);
  if (!(east > 0 && east < 300000 && north > 140000 && north < 250000)) return [];
  const { atan, atan2, cos, sin, hypot, PI } = Math;
  const dx = east - 150000.013, dy = 5400088.438 - north;
  const rad = PI / 180, n = 0.7716421928141336, e = 0.08199188997902977;
  const lon = 4.3674866667 * rad + atan2(dx, dy) / n;
  const t = (hypot(dx, dy) / 11565915.809826182) ** (1 / n);
  let lat = 0;
  for (let i = 0; i < 6; i++) {
    const v = e * sin(lat);
    lat = PI / 2 - 2 * atan(t * ((1 - v) / (1 + v)) ** (e / 2));
  }
  const r = 6378388 / Math.sqrt(1 - (e * sin(lat)) ** 2);
  const x = r * cos(lat) * cos(lon), y = r * cos(lat) * sin(lon), z = r * (1 - e * e) * sin(lat);
  const sec = rad / 3600, k = 1 - 1.2747e-6;
  const a = -106.8686 + k * (x + sec * (-1.8422 * y - 0.457 * z));
  const b = 52.2978 + k * (y + sec * (1.8422 * x - 0.3366 * z));
  const c = -103.7239 + k * (z + sec * (0.457 * x + 0.3366 * y));
  for (let i = 0; i < 3; i++) {
    const v = 0.00669437999;
    lat = atan2(c + 6378137 * v * sin(lat) / Math.sqrt(1 - v * sin(lat) ** 2), hypot(a, b));
  }
  return [atan2(b, a) / rad, lat / rad];
}

function catalonia(text, now) {
  const out = [];
  let latest = 0;
  for (const [, s] of bare(text).matchAll(/<featureMember\b[^>]*>([\s\S]*?)<\/featureMember>/g)) {
    const reported = Date.parse(tag(s, "data"));
    if (!(reported <= now)) continue;
    latest = Math.max(latest, reported);
    if (tag(s, "descripcio_tipus") !== "Obres") continue;
    const cause = label(tag(s, "causa")), direction = tag(s, "cap_a");
    if (/^(Treballs de jardineria|Neteja|Esllavissada)$/.test(cause)) continue;
    if (/horari|feiners|laborables|dilluns|dimarts|dimecres|dijous|divendres|dissabte|diumenge|\dh\b/i.test(direction)) continue;
    const [lon, lat] = tag(s, "coordinates").split(",").map(Number);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const km = tag(s, "pk_inici");
    const detail = join(cause, direction, km && "km " + km);
    out.push({ lon, lat, road: tag(s, "carretera"), detail, start: null, end: null });
  }
  // The GML is current-only. Its timestamp is a report time, not the beginning of works.
  return now - latest < 86400000 ? out : [];
}

function lithuania(text, now) {
  const out = [];
  for (const r of JSON.parse(text)) {
    if (r.type !== "CONSTRUCTION" || r.schedule || !r.location?.polyline) continue;
    const span = interval(r.startTime, r.endTime, now, "Europe/Vilnius");
    if (!span) continue;
    const [lat, lon] = r.location.polyline.trim().split(/\s+/, 2).map(Number);
    // The full description often includes the contractor's phone number.
    const restrictions = [];
    for (const { restrictionType, value, transportType } of r.restrictions || []) {
      if (transportType !== "All") continue;
      if (restrictionType === "roadClosed") restrictions.push("Kelias uždarytas");
      if (restrictionType === "speedLimit" && value > 0) restrictions.push(value + " km/h");
    }
    out.push({ lon, lat, road: r.location.street, detail: join(r.shortDescription, ...restrictions), ...span });
  }
  return out;
}

function prague(text, now) {
  const out = [];
  for (const r of JSON.parse(text).data) {
    if (r.state !== "ACTIVE" || r.subject !== "CONSTRUCTION" || !r.approved || r.hidden !== false) continue;
    const span = interval(r.start, r.end, now, "Europe/Prague");
    // Contact information and HTML descriptions stay upstream.
    if (span) out.push({ lon: r.lon, lat: r.lat, road: r.street, detail: r.name, ...span });
  }
  return out;
}

function points(text, read) {
  const out = [];
  for (const { geometry, properties } of JSON.parse(text).features) {
    if (geometry?.type !== "Point" || !properties) continue;
    const [lon, lat] = geometry.coordinates;
    const work = read(properties);
    if (work) out.push({ lon, lat, ...work });
  }
  return out;
}

function brussels(text, now) {
  return points(text, p => {
    if (p.datex_codes !== "RWK" || p.is_active !== true) return;
    const updated = localTime(p.last_layer_update, "Europe/Brussels");
    if (updated == null || updated > now + 300000 || now - updated > 7200000) return;
    const span = interval(p.start_time, p.end_time, now, "Europe/Brussels", true);
    if (span) return { road: p.location_fr, detail: join(p.direction_fr, p.consequences_fr), ...span };
  });
}

function bologna(text, now) {
  return points(text, p => {
    if (p.status !== "In corso" || !p.trafficchangesmeasure) return;
    const span = interval(p.effectivestartdate, p.effectiveenddate, now, "Europe/Rome");
    if (span) return { road: p.address, detail: join(p.description, p.trafficchangesmeasure), ...span };
  });
}

function poznan(text, now) {
  const out = [];
  for (const { geometry, properties: p } of JSON.parse(text).features) {
    if (geometry?.type !== "MultiPoint" || geometry.coordinates?.length !== 1) continue;
    // The municipal traffic layer also includes events unrelated to construction.
    if (!/\b(?:prze|roz|od)?budow[aeęyą]|remont|modernizacj|napraw[ayęą]/i.test(p?.name)) continue;
    const span = interval(p.data_od, p.data_do, now, "Europe/Warsaw");
    const [lon, lat] = geometry.coordinates[0];
    if (span) out.push({ lon, lat, road: p.lokalizacja, detail: p.name, ...span });
  }
  return out;
}

const cc0 = { license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" };
const by = { license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" };
const dgt = "https://nap.dgt.es/es/dataset/incidencias-dgt-datex2-v3-7";
const nkod = "https://data.gov.cz/datov%C3%A1-sada?iri=https%3A%2F%2Fdata.gov.cz%2Fzdroj%2Fdatov%C3%A9-sady%2F00064581%2F81de503fd631afaf81c4f7e44960ef26";

export const feeds = [
  {
    id: "nl-ndw", box: [3.2, 50.7, 7.3, 53.6], zone: "Europe/Amsterdam", name: "NDW", ...cc0,
    href: "https://docs.ndw.nu/producten/situatieberichten-v3/actueel-beeld/",
    url: "https://opendata.ndw.nu/actueel_beeld.xml.gz", parse: datex,
  },
  {
    id: "lu-cita", box: [5.7, 49.4, 6.6, 50.2], zone: "Europe/Luxembourg", name: "CITA Luxembourg", ...cc0,
    href: "https://data.public.lu/en/datasets/cita-evenements-trafic-en-datex-ii-v3-6/",
    url: "https://cita.lu/info_trafic/datex/situationrecord36", parse: datex,
  },
  {
    id: "lu-pch", box: [5.7, 49.4, 6.6, 50.2], zone: "Europe/Luxembourg", name: "Ponts et Chaussées Luxembourg", ...cc0,
    href: "https://data.public.lu/en/datasets/pch-les-chantiers-actuels/",
    url: "https://www.cita.lu/info_trafic/datex/chantierActuelDatex.xml", parse: datex,
  },
  {
    id: "be-flanders", box: [2.5, 50.6, 5.95, 51.55], zone: "Europe/Brussels", name: "Vlaams Verkeerscentrum",
    license: "Modellicentie 1.0", licenseUrl: "https://data.vlaanderen.be/doc/licentie/modellicentie-gratis-hergebruik/v1.0",
    credit: "Bron: www.verkeerscentrum.be", href: "https://www.verkeerscentrum.be/data",
    url: "https://www.verkeerscentrum.be/uitwisseling/datex2v3full", parse: (text, now) => datex(text, now, flandersPoint),
  },
  {
    id: "be-brussels", box: [4.23, 50.75, 4.5, 50.93], zone: "Europe/Brussels", name: "Bruxelles Mobilité", ...cc0,
    href: "https://api.mobility.brussels/datasets/v1/traffic/collections/traffic_events/",
    url: "https://api.mobility.brussels/datasets/v1/traffic/collections/traffic_events/items/?f=json&limit=1000&crs=http%3A%2F%2Fwww.opengis.net%2Fdef%2Fcrs%2FEPSG%2F0%2F4326",
    parse: brussels,
  },
  {
    id: "es-dgt", box: [-18.3, 27.5, 4.5, 43.9], zone: "Europe/Madrid", name: "Dirección General de Tráfico",
    href: dgt, license: "CC BY", licenseUrl: dgt,
    url: "https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml", parse: datex,
  },
  {
    id: "es-sct", box: [0.1, 40.45, 3.4, 42.9], zone: "Europe/Madrid", name: "Servei Català de Trànsit",
    credit: "Generalitat de Catalunya. Departament d’Interior i Seguretat Pública. Servei Català de Trànsit",
    license: "Dades obertes", licenseUrl: "https://web.gencat.cat/ca/generalitat/dades-indicadors/dades-obertes/llicencies",
    href: "https://datos.gob.es/ca/catalogo/a09002970-incidencias-viarias-en-tiempo-real-en-cataluna",
    url: "https://www.gencat.cat/transit/opendata/incidenciesGML.xml", parse: catalonia,
  },
  {
    id: "lt-via", box: [20.9, 53.85, 26.9, 56.5], zone: "Europe/Vilnius", name: "Via Lietuva", ...by,
    href: "https://data.gov.lt/datasets/1250/", url: "https://restrictions.eismoinfo.lt/", parse: lithuania,
  },
  {
    id: "cz-prague", box: [14.2, 49.93, 14.72, 50.19], zone: "Europe/Prague", name: "Hlavní město Praha",
    href: nkod, license: "NKOD · public domain", licenseUrl: nkod,
    url: "https://opravujeme.to/api/action?limit=1000", parse: prague, ttl: 900,
  },
  {
    id: "pl-poznan", box: [16.73, 52.28, 17.1, 52.53], zone: "Europe/Warsaw", name: "Miasto Poznań",
    href: "https://www.poznan.pl/opendata/data-item/716087aa-8164-4edf-a725-2794f01b8a31",
    license: "Zarządzenie 15/2017/K", licenseUrl: "https://bip.poznan.pl/bip/zarzadzenia-prezydenta/plik,NT0013B7EE/",
    credit: "Miasto Poznań · Active works extracted from traffic events. Original creation time unavailable.",
    url: "https://www.poznan.pl/mim/public/plan/map_service.html?mtype=utrudnienia&co=utrudnienia", parse: poznan, ttl: 900,
  },
  {
    id: "it-bologna", box: [11.2, 44.4, 11.46, 44.57], zone: "Europe/Rome", name: "Comune di Bologna", ...by,
    href: "https://opendata.comune.bologna.it/explore/dataset/lavori-pubblici/",
    url: "https://opendata.comune.bologna.it/api/explore/v2.1/catalog/datasets/lavori-pubblici/exports/geojson",
    parse: bologna, ttl: 900,
  },
];

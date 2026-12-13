import { localTime } from "./works-time.mjs";
import { scotland } from "./works-scotland.mjs";
import { datex } from "./works-europe.mjs";

const cc = { license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" };
const by = { license: "dl-de/by-2-0", licenseUrl: "https://www.govdata.de/dl-de/by-2-0" };
const fr = { license: "Licence Ouverte 2.0", licenseUrl: "https://www.etalab.gouv.fr/licence-ouverte-open-licence/" };
const join = (...parts) => [...new Set(parts.filter(Boolean))].join(" · ");
const day = value => value?.slice(0, 10);
const iso = value => value?.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, "$3-$2-$1").replace(/^(\d{4}-\d\d-\d\d)Z$/, "$1");

// Use a point on the published geometry, never a guess from a street name.
// Dates on municipal calendars include the last day. A missing or unreadable date is not an open interval.
function timed(rows, now, zone, fields) {
  const out = [];
  for (const f of rows) {
    const values = fields(f.properties || f, now);
    if (!values) continue;
    const [road, detail, from, to] = values;
    const start = localTime(iso(from), zone), end = localTime(iso(to), zone, true);
    if (start == null || start > now || end == null || end <= now) continue;
    let coords = f.geometry?.geometries?.find(g => g.type === "Point")?.coordinates || f.geometry?.coordinates;
    while (Array.isArray(coords?.[0])) coords = coords[Math.floor(coords.length / 2)];
    if (coords) out.push({ lon: coords[0], lat: coords[1], road, detail, start, end });
  }
  return out;
}

function geo(id, name, box, zone, url, href, terms, fields, credit) {
  return { id, name, box, zone, url, href, ...terms, credit, ttl: 900,
    parse: (text, now) => timed(JSON.parse(text).features, now, zone, fields) };
}

const de = (id, name, box, ...args) => geo(id, name, box, "Europe/Berlin", ...args);
const city = (id, name, box, url, href, fields) => geo(id, name, box, "Europe/Paris", url, href, fr, fields);
const vienna = "Europe/Vienna", london = "Europe/London";
const swiss = { license: "OGD", licenseUrl: "https://opendata.swiss/terms-of-use#terms_open" };
const ymd = s => s?.replace(/^(\d{4})(\d\d)(\d\d)$/, "$1-$2-$3");

// The canton offers GML only. Its EPSG:4326 positions are latitude first.
function schwyz(text, now) {
  const rows = [];
  for (const [, part] of text.matchAll(/<gml:featureMember>([\s\S]*?)<\/gml:featureMember>/g)) {
    const coords = /<gml:LineString srsName="EPSG:4326">\s*<gml:posList srsDimension="2">([\d.\s]+)<\//.exec(part);
    if (!coords) continue;
    const points = coords[1].trim().split(/\s+/), i = 2 * Math.floor(points.length / 4);
    const get = k => new RegExp("<ms:" + k + ">([^<]+)<").exec(part)?.[1]?.replace(/&lt;br\s*\/?&gt;/g, " ").replace(/&amp;/g, "&");
    rows.push({ geometry: { coordinates: [+points[i + 1], +points[i]] },
      fields: [get("lokalname"), join(get("beschreibung"), get("behinderungsbemerkung")), get("baubeginn"), get("bauende")] });
  }
  return timed(rows, now, "Europe/Zurich", r => r.fields);
}

function tfl(text, now) {
  const rows = JSON.parse(text).filter(r => r.category === "Works" && !r.isProvisional && /^Active( Long Term)?$/.test(r.status));
  return timed(rows.map(r => ({ geometry: r.geography, properties: r })), now, london, r => {
    const slots = r.recurringSchedules || [];
    const slot = slots.find(s => Date.parse(s.startTime) <= now && now < Date.parse(s.endTime));
    if (slots.length && !slot) return;
    if (!(Date.parse(r.startDateTime) <= now && now < Date.parse(r.endDateTime))) return;
    return [r.location, join(r.subCategory, r.comments, r.currentUpdate), slot?.startTime || r.startDateTime, slot?.endTime || r.endDateTime];
  });
}

function shift(now, zone, from, to, weekdays = false) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(now);
  const date = n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
  for (const n of [-1, 0]) {
    if (weekdays && [0, 6].includes(new Date(date(n)).getUTCDay())) continue;
    const begin = date(n) + "T" + from, end = date(n + (from >= to ? 1 : 0)) + "T" + to;
    const s = localTime(begin, zone), e = localTime(end, zone);
    if (s != null && e != null && s <= now && now < e) return [begin, end];
  }
}

function viennaWorks(rows, now) {
  return timed(rows.map(r => ({ geometry: { coordinates: r.at }, properties: r })), now, vienna, r => {
    const times = /Arbeiten erfolgen in der Zeit von (\d\d:\d\d) bis (\d\d:\d\d) Uhr/.exec(r.text);
    if (!times) return [r.where, join(r.what, r.text), r.from, r.until];
    const slot = shift(now, vienna, times[1], times[2]);
    if (slot && slot[0].slice(0, 10) >= r.from && slot[1].slice(0, 10) <= r.until) return [r.where, join(r.what, r.text), ...slot];
  });
}

function wales(text, now) {
  const rows = [];
  const stamp = (_, d, m, y, h, min) => y + "-" + m + "-" + d + "T" + h.padStart(2, "0") + ":" + min;
  for (const [, item] of text.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const [, lat, lon] = /<georss:point>(-?[\d.]+)\s+(-?[\d.]+)<\//.exec(item) || [];
    const title = /<title>([^<]+)<\//.exec(item)?.[1]?.replace(/&amp;/g, "&");
    const dates = [...item.matchAll(/(?:Start time|End Date):\s*(\d\d)\/(\d\d)\/(\d{4}) (\d{1,2}):(\d\d)/g)];
    if (!title || !lat || dates.length !== 2) continue;
    const [road, ...rest] = title.split(" : ");
    let [from, to] = dates.map(m => stamp(...m));
    if (!(localTime(from, london) <= now && now < localTime(to, london))) continue;
    // The envelope can run for months with only a short shift each night. A shift
    // after midnight belongs to the previous workday. Leave complex patterns out.
    if (/except|weekends?|bank holiday|satur|sunday|(?:mon|tues|wednes|thurs|fri)day/i.test(title.replace(/Monday to Friday/i, ""))) continue;
    const shifts = [...title.matchAll(/\b([0-2]\d)(\d\d)-([0-2]\d)(\d\d)\b/g)];
    if (shifts.length > 1) continue;
    if (shifts.length) {
      const [, h, m, eh, em] = shifts[0];
      const times = shift(now, london, h + ":" + m, eh + ":" + em, /Monday to Friday/i.test(title));
      if (!times) continue;
      if (times[0] > from) from = times[0];
      if (times[1] < to) to = times[1];
    } else if (localTime(to, london) - localTime(from, london) > 86400000) continue;
    rows.push({ geometry: { coordinates: [+lon, +lat] }, values: [road, rest.join(" · "), from, to] });
  }
  return timed(rows, now, london, r => r.values);
}

export const feeds = [
  { id: "at-wien", name: "Stadt Wien", credit: "Datenquelle: Stadt Wien – data.wien.gv.at", ...cc, ttl: 1800,
    href: "https://www.data.gv.at/datasets/3df7a50f-108d-40bc-a041-e3092fc50a81", box: [16.17, 48.10, 16.59, 48.33], zone: vienna,
    parse: viennaWorks },
  { id: "at-asfinag", name: "ASFINAG", credit: "Datenquelle: ASFINAG", ...cc, ttl: 180,
    href: "https://contentportal.asfinag.at/", licenseUrl: "https://contentportal.asfinag.at/assets/licenses/cc-by-40-asf/en/cc-by-40-asf.html",
    box: [9.5, 46.36, 17.17, 49.03], zone: vienna,
    parse: data => data.items.filter(i => i.work).map(({ work }) => ({ ...work, lon: work.at[0], lat: work.at[1] })) },
  geo("at-salzburg", "Stadt Salzburg", [12.95, 47.71, 13.13, 47.87], vienna,
    "https://data.stadt-salzburg.at/geodaten/wfs?service=WFS&version=1.1.0&request=GetFeature&typeName=ogdsbg:baustelle&outputFormat=application/json&srsName=EPSG:4326", "https://data.europa.eu/data/datasets/468dc562-d99c-4ec1-9edd-8fead87c355e",
    { license: "CC BY 3.0 AT", licenseUrl: "https://creativecommons.org/licenses/by/3.0/at/" },
    p => p.STATUS === "Baustelle aktiv" && [p.BAUSTELLENEINRICHTUNG || p.LAGE, join(p.MASSNAHME, p.BEHINDERUNG), p.BEGINN, p.ENDE || p.VORAUSSICHTL_DAUER_BIS],
    "Datenquelle: Stadt Salzburg – data.stadt-salzburg.at"),
  geo("ch-zh", "Tiefbauamt Kanton Zürich", [8.33, 47.13, 9.02, 47.71], "Europe/Zurich",
    "https://maps.zh.ch/wfs/TbaBaustellenZHWFS?service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:baustellen-uebersicht&outputFormat=geojson&srsName=EPSG:4326", "https://geolion.zh.ch/geodatenservice/1217",
    swiss,
    p => p.status_baustelle === "aktiv (Bauzeit)" && [join(p.strassenname || p.strassenbez, p.gemeindename),
      join(p.beschreibung, p.verkehrsfuehrung), day(p.datum_baubeginn), day(p.datum_bauende)]),

  geo("ch-zurich", "Tiefbauamt Stadt Zürich", [8.44, 47.31, 8.64, 47.45], "Europe/Zurich",
    "https://www.ogd.stadt-zuerich.ch/wfs/geoportal/Aktuelle_Tiefbauprojekte_im_oeffentlichen_Grund?SERVICE=WFS&REQUEST=GetFeature&version=1.1.0&typename=aer_baustellen_a&srsname=EPSG:4326&outputFormat=application%2Fvnd.geo%2Bjson",
    "https://opendata.swiss/de/dataset/aktuelle-tiefbauprojekte-im-offentlichen-grund", swiss,
    p => p.publish_internet === "1" && [p.name, join(p.baubereich, p.projektbeschrieb), ymd(p.baubeginn), ymd(p.bauende)]),
  geo("ch-sg", "Rauminformationszentrum (RIZ) Stadt St.Gallen", [9.28, 47.38, 9.46, 47.47], "Europe/Zurich",
    "https://daten.stadt.sg.ch/api/explore/v2.1/catalog/datasets/aktuelle-baustellen/exports/geojson", "https://daten.stadt.sg.ch/explore/dataset/aktuelle-baustellen/", cc,
    p => [p.strasse, p.auftrag || p.name, p.baubeginn, p.bauende]),
  { id: "ch-sz", name: "Amt für Geoinformation Kanton Schwyz", box: [8.35, 46.86, 9.02, 47.24], zone: "Europe/Zurich",
    url: "https://map.geo.sz.ch/mapserv_proxy?ogcserver=source%20for%20image%2Fpng&SERVICE=WFS&VERSION=1.1.0&REQUEST=GetFeature&TYPENAME=ms:ch.sz.a083a.baustellen.erweitert&SRSNAME=EPSG:4326", href: "https://opendata.swiss/de/dataset/baustellen",
    license: "OGD BY", licenseUrl: "https://opendata.swiss/terms-of-use#terms_by", parse: schwyz, ttl: 900 },

  de("de-be", "Digitale Plattform Stadtverkehr Berlin", [13.08, 52.32, 13.78, 52.69],
    "https://api.viz.berlin.de/daten/baustellen_sperrungen_viz.json", "https://data.gov.de/suche/daten/baustellen-sperrungen-und-sonstige-storungen-von-besonderem-verkehrlichem-interesse", by,
    p => /^(Baustelle|Bauarbeiten)$/.test(p.subtype) && [p.street, join(p.section, p.content), p.validity?.from, p.validity?.to],
    "Digitale Plattform Stadtverkehr Berlin / Baustellen, Sperrungen und sonstige Störungen von besonderem verkehrlichem Interesse"),
  de("de-bb", "Landesbetrieb Straßenwesen Brandenburg", [11.24, 51.34, 14.78, 53.57],
    "https://ogc-api.geobasis-bb.de/datasets/baustelleninfo/collections/baustelleninfo/items?f=json&limit=10000", "https://data.gov.de/suche/daten/baustelleninformationen-bb", by, p => p.Art === "Bauabschnitt" && [join(p.Straßenummner, p.Ortsangabe), p.Verkehrsinformation, p.Baustellen_Beginn, p.Baustellen_Ende],
    "Quelle: © Landesbetrieb Straßenwesen Brandenburg"),
  de("de-hh", "Freie und Hansestadt Hamburg", [9.70, 53.37, 10.36, 53.75],
    "https://api.hamburg.de/datasets/v1/baustellen/collections/baustelle/items?f=json&limit=10000", "https://api.hamburg.de/datasets/v1/baustellen/collections/baustelle?f=json", by,
    (p, now) => localTime(p.letzteaktualisierung, "Europe/Berlin") > now - 366 * 86400000 && [p.titel, join(p.anlass, p.umfang), p.baubeginn, p.bauende], "Freie und Hansestadt Hamburg, Behörde für Verkehr und Mobilitätswende"),
  de("de-sh", "Geokompetenz Schleswig-Holstein", [8.0, 53.35, 11.36, 55.1],
    "https://dienste.gdi-sh.de/WFS_SH_Baustelleninformationen?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=Baustelleninformationen:Baustellenpunkte_SH&OUTPUTFORMAT=GEOJSON&SRSNAME=EPSG:4326", "https://data.gov.de/suche/daten/baustellen-schleswig-holstein", cc, p => {
      if (p.Art_der_Maßnahme === "Grünpflege") return;
      const [from, to] = (p.Dauer_der_Bauphase || "").split(" bis ");
      return [p.Straßenname, join(p.Art_der_Maßnahme, p.VERKEHRSEINSCHRÄNKUNG), from + "Z", to + "Z"];
    }, "© Geokompetenz/LVermGeo SH/CC BY 4.0"),
  de("de-rostock", "Hanse- und Universitätsstadt Rostock", [11.97, 54.02, 12.32, 54.26],
    "https://geo.sv.rostock.de/download/opendata/baustellen/baustellen.json", "https://data.gov.de/suche/daten/baustellen9abf9", { license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
    p => /bau|leitung|netz|sanierung|kranarbeiten|beleuchtung|lichtsignalanlage/i.test(p.sparte) && [p.strasse_name, p.sparte, p.baubeginn, p.bauende]),
  de("de-aachen", "Stadt Aachen", [5.95, 50.63, 6.32, 50.88],
    "https://bsis.aachen.de/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=BSIS:PUNKTE_ALLE&outputFormat=application/json&srsName=EPSG:4326", "https://data.gov.de/suche/daten/baustellen-stadt-aachen391bb", by, p => p.symbol?.endsWith(" - aktuell") && [p.strassen || p.name, join(p.beschreibu, p.einschraen), p.von, p.bis]),
  de("de-dortmund", "Stadt Dortmund", [7.28, 51.4, 7.69, 51.62],
    "https://open-data.dortmund.de/api/v2/catalog/datasets/fb66-baustellen-tagesaktuell-flachen/exports/geojson", "https://data.gov.de/suche/daten/baustellen-tagesaktuell-flachen", { license: "DL-DE/Zero 2.0", licenseUrl: "https://www.govdata.de/dl-de/zero-2-0" },
    p => p.status === "tagesaktuell" && [p.stadtbezirk, join(p.art_der_baumassnahme, p.einschrankung), p.von, p.bis]),
  de("de-leipzig", "Stadt Leipzig", [12.20, 51.23, 12.56, 51.46],
    "https://geodienste.leipzig.de/l3/OpenData/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&typeNames=OpenData:verkehrsraumeinschraenkungen&outputFormat=application/json&srsName=EPSG:4326", "https://data.gov.de/suche/daten/verkehrsraumeinschrankungen-polygone-stadt-leipzig", by,
    p => /bau|trinkwasser|strom|abwasser|^gas$|fernwärme|telekommunikation|stadtbeleuchtung/i.test(p.sparte) &&
      [p.adresse, join(p.sparte, p.sperrart, p.meldung !== "keine Meldung" && p.meldung), p.beginn, p.ende]),
  de("de-duisburg", "Stadt Duisburg", [6.61, 51.33, 6.87, 51.58],
    "https://geoportal2.duisburg.de/arcgisserver/rest/services/Masterportal/MP_Verkehrsportal/MapServer/3/query?where=1%3D1&outFields=*&outSR=4326&f=geojson", "https://opendata-duisburg.de/dataset/baustellen-duisburg",
    { license: "CC BY 3.0 DE", licenseUrl: "https://creativecommons.org/licenses/by/3.0/de/" }, p => {
      if (p.AKTIV !== 1 || !p.ANLASS_TXT_BM) return;
      const dates = p.BAUZEIT_AB?.split(" - ").map(s => s.replace(/^(\d\d)\.(\d\d)\.(\d\d)$/, "20$3-$2-$1"));
      if (dates?.length === 2) return [p.BEZEICHNUNG_BM_MP, join(p.BEZEICHNUNG_AB_MP, p.ANLASS_TXT_BM, p.UMFANG), ...dates];
    }),
  de("de-freiburg", "Stadt Freiburg", [7.64, 47.89, 7.95, 48.08],
    "https://geoportal.freiburg.de/wfs/gut_baustellen/gut_baustellen?service=WFS&version=2.0.0&request=GetFeature&typeNames=baustellenumgriffe&outputFormat=GEOJSON&srsName=EPSG:4326", "https://data.gov.de/suche/daten/verkehrsrelevante-baustellen-im-offentlichen-verkehrsraum-der-stadt-freiburg-i-br2ad19", by, p => [p.lage, join(p.bezeichnung, p.verkehrshinweis), p.zeitraum_von, p.zeitraum_bis],
    "Datengrundlage: Stadt Freiburg, www.freiburg.de"),
  de("de-trk", "TechnologieRegion Karlsruhe", [7.5, 48.41, 9.22, 49.47],
    "https://mobil.trk.de/geoserver/TBA/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=TBA:baustellen_aktuell&outputFormat=application/json&srsName=EPSG:4326", "https://data.gov.de/suche/daten/baustellenbdc34", cc,
    p => /bau|versorgung|umbau|straßenunterhaltung|AK5_encours|Travaux/i.test(p.art) &&
      [join(p.lage, p.gemeinde), join(p.art, p.sperrung, p.zusatzinfo, p.datenquelle), p.vorgangszeitraum_von, p.vorgangszeitraum_bis]),
  de("de-stuttgart", "Landeshauptstadt Stuttgart", [9.03, 48.67, 9.34, 48.89],
    "https://geoserver.stuttgart.de/gdc/Verkehr_Mobilitaet/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=Verkehr_Mobilitaet:A66_BAUM_BAUSTELLEN_DATE_WEB_im_Bau_EPSG25832&outputFormat=application/json&srsName=EPSG:4326", "https://data.gov.de/suche/daten/baustellen9e89a", cc, p => p.STATUS === "im Bau" && p.ZEITL_REGELUNG === "durchgehend" &&
      [p.STRASSENNAME, join(p.DETAILS_STANDORT, p.ART_ARBEIT), p.ANFANG, p.ENDE]),

  { id: "fr-dir", name: "Bison Futé · DIR", ...fr, box: [-5.2, 41.3, 9.6, 51.2], zone: "Europe/Paris",
    url: "https://tipi.bison-fute.gouv.fr/bison-fute-ouvert/publicationsDIR/Evenementiel-DIR/grt/RRN/content.xml", href: "https://transport.data.gouv.fr/resources/79173", parse: datex },
  city("fr-brest", "Brest métropole", [-4.69, 48.26, -4.25, 48.5],
    "https://geo.brest-metropole.fr/arcgis/rest/services/public/GPB_ESP/MapServer/1499001/query?where=1%3D1&outFields=*&outSR=4326&f=geojson", "https://www.data.gouv.fr/datasets/travaux-en-cours-sur-lespace-public",
    p => Number.isFinite(p.DEBUT) && Number.isFinite(p.FIN) && [join(p.LIBRU, p.COMMUNE), join(p.COUCHE, p.TYPE),
      new Date(p.DEBUT).toISOString(), new Date(p.FIN).toISOString()]),
  city("fr-lyon", "Métropole de Lyon", [4.57, 45.54, 5.08, 46],
    "https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?SERVICE=WFS&VERSION=2.0.0&request=GetFeature&typename=metropole-de-lyon:pvo_patrimoine_voirie.pvochantierperturbant&outputFormat=application/json&SRSNAME=EPSG:4326", "https://www.data.gouv.fr/datasets/chantiers-perturbants-de-la-metropole-de-lyon/",
    p => p.avancement === "Chantier en cours" && [join(p.nom, p.commune1), join(p.nomchantier, p.descripchantierinternet, p.typeperturbation), p.debutchantier, p.finchantier]),
  city("fr-toulouse", "Toulouse Métropole", [1.18, 43.46, 1.65, 43.78],
    "https://data.toulouse-metropole.fr/api/explore/v2.1/catalog/datasets/chantiers-en-cours/exports/geojson", "https://data.toulouse-metropole.fr/explore/dataset/chantiers-en-cours/",
    p => [join(p.voie, p.commune), join(p.libelle, p.circulation), day(p.datedebut), day(p.datefin)]),
  geo("fr-bordeaux", "Ville de Bordeaux", [-0.86, 44.68, -0.37, 45.11], "Europe/Paris",
    "https://opendata.bordeaux-metropole.fr/api/explore/v2.1/catalog/datasets/ci_chantier/exports/geojson", "https://opendata.bordeaux-metropole.fr/explore/dataset/ci_chantier/",
    { license: "Licence Ouverte", licenseUrl: "https://www.etalab.gouv.fr/wp-content/uploads/2014/05/Licence_Ouverte.pdf" },
    p => [p.localisation, join(p.alias_nature_n1, p.alias_nature_n2, p.libelle), p.date_debut, p.date_fin]),
  city("fr-lille", "Métropole Européenne de Lille", [2.77, 50.46, 3.32, 50.81],
    "https://data.lillemetropole.fr/geoserver/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=mel_espacepublic:travaux_7j_30k_troncon&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326", "https://www.data.gouv.fr/datasets/troncons-de-voirie-impactes-par-des-travaux-en-cours-ou-prochainement",
    p => [join(p.libelle_ope, p.commune), p.description_ope, p.date_demarrage, p.date_fin]),
  { id: "fr-paris", name: "Ville de Paris · Chantiers à Paris", box: [2.22, 48.81, 2.48, 48.91], zone: "Europe/Paris",
    url: "https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/chantiers-a-paris/exports/json?select=num_emprise,date_debut,date_fin,chantier_categorie,chantier_synthese,localisation_detail,geo_point_2d", href: "https://opendata.paris.fr/explore/dataset/chantiers-a-paris/", ttl: 3600,
    credit: "Direction de la Voirie et des Déplacements – Ville de Paris · Chantiers à Paris · extrait adapté, J−1",
    license: "ODbL 1.0", licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    parse: (text, now) => timed(JSON.parse(text).filter(r => r.geo_point_2d && r.localisation_detail?.length).map(r =>
      ({ geometry: { coordinates: [r.geo_point_2d.lon, r.geo_point_2d.lat] }, properties: r })), now, "Europe/Paris",
    p => [p.chantier_categorie, p.chantier_synthese, p.date_debut, p.date_fin]) },

  { ...geo("fi", "Fintraffic / digitraffic.fi", [19, 59.65, 31.7, 70.15], "Europe/Helsinki",
    "https://tie.digitraffic.fi/api/traffic-message/v2/roadworks", "https://www.digitraffic.fi/en/terms-of-service/", cc, p => {
      const a = p.announcements?.[0], span = a?.timeAndDuration;
      return span && [a.title, join(a.location?.description, ...(a.features || []).map(f =>
        [f.name, f.quantity, f.unit].filter(Boolean).join(" "))), span.startTime, span.endTime];
    }), ttl: 300, credit: "Fintraffic / digitraffic.fi · current works, reduced to map points", headers: { "Digitraffic-User": "tiny-maps/1.0 (+https://github.com/marselnenaj/tiny-maps)" } },
  geo("is", "Icelandic Road and Coastal Administration (IRCA) · roadconditions_pointincident", [-24.7, 63.3, -13.35, 66.61], "Atlantic/Reykjavik",
    "https://gagnaveita.vegagerdin.is/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=gis:roadconditions_pointincident&outputFormat=application/json&srsName=EPSG:4326", "https://www.vegagerdin.is/vegagerdin/gagnasafn/vefthjonustur/terms-and-conditions", cc,
    p => p.ASTAND === "VEGAVINNA" && ["", p.DESCRIPTION, p.STARTTIME, p.STOPTIME]),
  { id: "gb-london", name: "Transport for London", box: [-0.52, 51.27, 0.35, 51.71], zone: london,
    url: "https://api.tfl.gov.uk/Road/all/Disruption", href: "https://tfl.gov.uk/info-for/open-data-users/", parse: tfl,
    license: "TfL Open Data", licenseUrl: "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
    credit: "Powered by TfL Open Data · Contains OS data © Crown copyright and database rights 2016 · Geomni UK Map data © and database rights [2019]" },
  scotland,
  { id: "gb-wales", name: "Traffic Wales", credit: "Traffic Wales · Welsh Government © Crown copyright", zone: london,
    box: [-5.36, 51.36, -2.57, 53.46], url: "https://traffic.wales/feeds/roadworks/rss.xml", href: "https://traffic.wales/developers", parse: wales,
    license: "OGL 3.0", licenseUrl: "https://traffic.wales/copyright-statement" },
];

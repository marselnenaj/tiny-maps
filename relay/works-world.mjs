// Roadworks in Asia and Oceania. The publishers, restrictions and fields are in docs/roadworks-world.md.
import { localTime } from "./works-time.mjs";

const by = { license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" };
const arc = (layer, where, outFields) => layer + "/query?" + new URLSearchParams({ where, outFields, outSR: 4326, f: "geojson" });
const during = (start, end, now) => Number.isFinite(start) && start <= now && Number.isFinite(end) && now < end;
const join = (...a) => [...new Set(a.filter(Boolean))].join(" · ");

// Use a surveyed point along the affected road. The centre of its bounding box may be well off the road.
function records(text, pick) {
  const data = JSON.parse(text);
  if (!Array.isArray(data?.features) || data.exceededTransferLimit || data.properties?.exceededTransferLimit) throw new Error("incomplete GeoJSON");
  const out = [];
  for (const { geometry: g, properties: p } of data.features) {
    if (!g?.coordinates || !p) continue;
    const line = g.type === "MultiLineString" ? g.coordinates[0] : g.type === "LineString" ? g.coordinates : null;
    const point = line ? line[Math.floor(line.length / 2)] : g.type === "Point" ? g.coordinates : null;
    if (!Number.isFinite(point?.[0]) || !Number.isFinite(point[1])) continue;
    const item = pick(p);
    if (item) out.push({ lon: point[0], lat: point[1], ...item });
  }
  return out;
}

// The national service keeps its whole history and limits a query to 2,000 records. Ask for the latest day in
// just one state, then check both dates again as the end may have passed since the daily survey.
function australia(state, box, city) {
  const where = "capture_date >= CURRENT_TIMESTAMP - INTERVAL '1' DAY AND from_date <= CURRENT_TIMESTAMP " +
    "AND (to_date > CURRENT_TIMESTAMP OR (to_date IS NULL AND status = 'CURRENT')) " +
    "AND (category = 'Roadworks' OR (category = 'Road Closure' AND updated_category = 'Planned Roadworks')) " +
    "AND (status IS NULL OR status IN ('Open','Published','Active','CURRENT')) AND state IN ('" + state + "')";
  return {
    id: "au-" + state.toLowerCase(), box, zone: "Australia/" + city, ttl: 3600,
    name: "National Freight Data Hub · " + state, credit: "© Commonwealth of Australia, Department of Infrastructure, Transport, Regional Development, Communications, Sport and the Arts",
    href: "https://www.arcgis.com/home/item.html?id=347fff3d5d3746459cee8044e7995b16", ...by,
    url: arc("https://spatial.infrastructure.gov.au/server/rest/services/Hosted/RADAR_Curated_Prod_roadworks/FeatureServer/0", where,
      "state,street_name,description,from_date,to_date,capture_date,status,category,updated_category,type,direction"),
    parse: (text, now) => records(text, (p) => {
      if (p.state !== state || !p.street_name || !Number.isFinite(p.capture_date) || Math.abs(now - p.capture_date) > 86400000) return;
      if (p.type === "buildingConstruction" || (p.category !== "Roadworks" &&
        !(p.category === "Road Closure" && p.updated_category === "Planned Roadworks"))) return;
      if (p.status != null && !["Open", "Published", "Active", "CURRENT"].includes(p.status)) return;
      const { from_date: start, to_date: end } = p;
      if (!during(start, end, now) && !(p.status === "CURRENT" && end == null && Number.isFinite(start) && start <= now)) return;
      return { road: p.street_name, detail: join(p.type || p.updated_category, p.description, p.direction), start, end };
    }),
  };
}

function perth(s) {
  const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d)$/.exec(s);
  return m ? localTime(`${m[3]}-${m[2]}-${m[1]} ${m[4]}`, "Australia/Perth") : null;
}
const wa = {
  id: "au-wa", box: [112.5, -35.3, 129.01, -13.6], zone: "Australia/Perth",
  name: "Main Roads Western Australia", href: "https://catalogue.data.wa.gov.au/dataset/mrwa-webeoc-roadworks", ...by,
  // The publisher specifies this notice in the WebEOC layer's licence metadata.
  credit: "The Commissioner of Main Roads is the creator and owner of the data and Licenced Material, " +
    "which is accessed pursuant to a Creative Commons (Attribution) Licence, which has a disclaimer of warranties and limitation of liability.",
  url: arc("https://services2.arcgis.com/cHGEnmsJ165IBJRM/ArcGIS/rest/services/WebEoc_Roadworks/FeatureServer/2", "1=1",
    "DateStarte,EstimatedC,WorkStatus,WorkType,Road,LocalRoadName,Suburb,Descriptio,TrafficImp"),
  parse: (text, now) => records(text, (p) => {
    const start = perth(p.DateStarte), end = perth(p.EstimatedC);
    if (!during(start, end, now) || (p.WorkStatus && !/^(active|current)$/i.test(p.WorkStatus))) return;
    return { road: join(p.LocalRoadName || p.Road, p.Suburb), detail: join(p.WorkType, p.Descriptio, p.TrafficImp), start, end };
  }),
};

const wodonga = {
  id: "au-wodonga", box: [146.68, -36.29, 147.08, -36.05], zone: "Australia/Melbourne",
  name: "Wodonga Council", href: "https://www.arcgis.com/home/item.html?id=166e7348dc5248a98ba8bd5123503457", ...by,
  url: arc("https://services-ap1.arcgis.com/w6r4LlwgJu8O0neQ/arcgis/rest/services/Traffic_management_plan_5_view/FeatureServer/2",
    "DR_reason='Construction'", "DR_reason,DR_street,DR_lane_impact,DR_description,DR_starttime,DR_endtime"),
  parse: (text, now) => records(text, (p) => {
    const start = p.DR_starttime, end = p.DR_endtime;
    if (p.DR_reason !== "Construction" || !p.DR_street || !during(start, end, now)) return;
    return { road: p.DR_street, detail: join(p.DR_description, p.DR_lane_impact), start, end };
  }),
};

function nz(area) {
  const type = area ? "Area Warning" : "Road Work";
  return {
    id: area ? "nz-area" : "nz-road", box: [166.3, -47.5, 179, -34.2], zone: "Pacific/Auckland",
    name: "NZ Transport Agency Waka Kotahi", href: "https://www.arcgis.com/home/item.html?id=ff0c25d3abcc49668703f0e8c2cfdf83", ...by,
    url: arc("https://services.arcgis.com/CXBb7LAjgIIdcsPt/ArcGIS/rest/services/NZTA_Highway_Information/FeatureServer/" + (area ? 1 : 0),
      `status='Active' AND eventType='${type}'`, "status,eventType,eventDescription,impact,locationArea,eventComments,startDate,endDate,expectedResolution"),
    parse: (text, now) => records(text, (p) => {
      if (p.status !== "Active" || p.eventType !== type || !during(p.startDate, p.endDate, now)) return;
      if (area && !/^(Road Works|Road Construction|Maintenance|Pavement Repairs|Resurfacing|Bridge Repairs|Rock Face Stabilisation)$/.test(p.eventDescription)) return;
      return { road: p.locationArea, detail: join(p.eventDescription, p.impact, p.eventComments),
        start: p.startDate, end: p.expectedResolution === "Until further notice" ? null : p.endDate };
    }),
  };
}

const hk = {
  id: "hk", box: [113.81, 22.14, 114.46, 22.58], zone: "Asia/Hong_Kong",
  name: "Hong Kong Transport Department", credit: "© Hong Kong SAR Government, Transport Department and Highways Department · DATA.GOV.HK",
  href: "https://data.gov.hk/en-data/dataset/hk-td-tis_18-roadworks-location",
  license: "DATA.GOV.HK", licenseUrl: "https://data.gov.hk/en/terms-and-conditions",
  url: "https://resource.data.one.gov.hk/td/roadworks-location/get_all_the_roadworks.geojson",
  parse: (text, now) => records(text, (p) => {
    const start = localTime(p.starttime, hk.zone), end = localTime(p.endtime, hk.zone);
    if (p.worksstatus !== "In Progress" || !during(start, end, now)) return;
    return { road: p.roadname, detail: join(p.workstype, p.locdesc, p.bound, p.lane, p.remark), start, end };
  }),
};

// Both cities give metres in TWD97 / TM2 zone 121 (EPSG:3826), even in Taipei's GeoJSON. Inverse transverse
// Mercator on GRS 80, restricted to this small area within one degree of the central meridian.
function taipeiPoint(x, y) {
  if (!(x > 228000 && x < 345000 && y > 2700000 && y < 2820000)) return null;
  const a = 6378137, k = .9999, e2 = .0066943800229, e = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const m = y / k / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const p = m + (3 * e / 2 - 27 * e ** 3 / 32) * Math.sin(2 * m)
    + 21 * e ** 2 / 16 * Math.sin(4 * m) + 151 * e ** 3 / 96 * Math.sin(6 * m);
  const n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), d = (x - 250000) / (k * n);
  const t = Math.tan(p) ** 2, c = e2 / (1 - e2) * Math.cos(p) ** 2;
  const lat = p - (1 + c) * Math.tan(p) * (d ** 2 / 2 - (5 + 3 * t + 9 * c - 4 * c ** 2) * d ** 4 / 24);
  const lon = (d - (1 + 2 * t + c) * d ** 3 / 6) / Math.cos(p);
  return { lon: 121 + lon * 180 / Math.PI, lat: lat * 180 / Math.PI };
}
// Minguo years start in 1912. The approved end date includes that day.
function roc(value, end = false) {
  const m = /^(\d{3})\/?(\d\d)\/?(\d\d)(?:(\d\d)(\d\d))?$/.exec(value);
  if (!m) return null;
  return localTime(`${1911 + +m[1]}-${m[2]}-${m[3]}` + (m[4] ? `T${m[4]}:${m[5]}` : ""), "Asia/Taipei", end);
}
const tw = { zone: "Asia/Taipei", license: "Open Government Data License 1.0", licenseUrl: "https://data.gov.tw/license" };
const taipei = {
  id: "tw-tpe", box: [121.45, 24.94, 121.68, 25.22], ...tw,
  name: "Taipei City Public Works Department", credit: "臺北市政府工務局 · 臺北市今日施工資訊", href: "https://data.gov.tw/en/datasets/145614",
  url: "https://tpnco.blob.core.windows.net/blobfs/Todaywork.json",
  parse: (text, now) => records(text, (p) => {
    if (p.IsBlock !== "是" || p.IsStay !== "是" || !p.Addr) return;
    const start = roc(p.Cb_Da), end = roc(p.Ce_Da, true), point = taipeiPoint(p.X, p.Y);
    if (!during(start, end, now) || !point) return;
    return { ...point, road: p.Addr, detail: join(p.NPurp, p.WItem, p.Co_Ti), start, end };
  }),
};
const newTaipei = {
  id: "tw-ntp", box: [121.25, 24.65, 122.02, 25.31], ...tw,
  name: "New Taipei City Public Works Department", credit: "新北市政府工務局 · 道路挖掘即時施工資訊", href: "https://data.gov.tw/dataset/177913",
  url: "https://data.ntpc.gov.tw/api/datasets/e4014a7a-e41b-4430-859e-092a97608327/json?size=1000",
  parse(text, now) {
    const out = [];
    for (const p of JSON.parse(text)) {
      const start = roc(p.casestartdate_yyymmddroc), end = roc(p.caseenddate_yyymmddroc, true);
      const checkIn = roc(p.checkindatetime_yyymmddhhmmroc), point = taipeiPoint(p.twd97x, p.twd97y);
      if (!during(start, end, now) || !checkIn || checkIn < start || checkIn > now || !point || !p.digsite) continue;
      out.push({ ...point, road: p.digsite, detail: join(p.purpose, p.workperiod), start: checkIn, end });
    }
    return out;
  },
};

export const feeds = [
  australia("NSW", [140.98, -37.57, 153.7, -28.15], "Sydney"),
  australia("ACT", [148.74, -35.94, 149.41, -35.11], "Sydney"),
  australia("QLD", [137.95, -29.2, 153.6, -9], "Brisbane"),
  australia("NT", [128.99, -26.04, 138.02, -10.9], "Darwin"),
  australia("SA", [128.99, -38.15, 141.02, -25.97], "Adelaide"),
  australia("VIC", [140.92, -39.25, 150.06, -33.95], "Melbourne"),
  australia("TAS", [143.7, -43.7, 148.65, -39.4], "Hobart"),
  wa, wodonga, nz(false), nz(true), hk, taipei, newTaipei,
];

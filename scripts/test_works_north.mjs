// node scripts/test_works_north.mjs
import assert from "node:assert/strict";
import { feeds } from "../relay/works-north.mjs";

const now = Date.parse("2026-12-13T06:00:00Z");  // Sunday 01:00 in Toronto, Saturday 23:00 in Edmonton
function read(id, data) {
  return feeds.find((f) => f.id === id).parse(typeof data === "string" ? data : JSON.stringify(data), now);
}
assert.equal(new Set(feeds.map((f) => f.id)).size, feeds.length);
for (const f of feeds) {
  for (const url of [f.url, f.href, f.licenseUrl]) assert.equal(new URL(url).protocol, "https:");
  assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: f.zone }));
}

const geometry = { type: "LineString", coordinates: [[-95, 38], [-95.1, 38.2]] };
const info = { version: "4.2", update_date: "2026-12-13T05:30:00Z" };
const event = {
  core_details: { event_type: "work-zone", road_names: ["Main St"], description: "Repair" },
  start_date: "2026-12-13T05:00:00Z", end_date: "2026-12-13T07:00:00Z",
};
const wz = (header, row) => read("us-ks", {
  feed_info: { ...info, ...header }, features: [{ geometry, properties: { ...event, ...row } }],
});
assert.deepEqual(wz(), [{ lon: -95, lat: 38, road: "Main St", detail: "Repair", start: now - 3600000, end: now + 3600000 }]);
for (const h of [{ version: "3.1" }, { license: "private" }, { update_date: "2026-12-13T03:00:00Z" }]) assert.deepEqual(wz(h), []);
for (const p of [{ event_status: "pending" }, { event_status: "cancelled" }, { end_date: null },
  { end_date: "2026-12-13T06:00:00Z" }, { start_date: "2026-12-13T06:01:00Z" }, { core_details: { event_type: "incident" } }]) {
  assert.deepEqual(wz({}, p), []);
}

const csv = "index,recordEpoch,isCode1097,isCode1098,isCode1022,closureStartEpoch,closureEndEpoch,beginLongitude,beginLatitude,typeOfWork,beginRoute,beginLocationName\n";
const record = [1, now / 1000, true, false, false, now / 1000 - 30, now / 1000 + 300, -122, 38, "Repairs", "101", '"A, B"'].join(",");
assert.equal(read("us-ca-4", csv + record)[0].detail, "Repairs · A, B");
for (const flags of ["true,true,false", "false,false,false", "true,false,true"]) {
  assert.deepEqual(read("us-ca-4", csv + record.replace("true,false,false", flags)), []);
}

const point = { type: "Point", coordinates: [-122, 49] };
const drive = (i) => read("ca-bc", { events: [{ geography: point, status: "ACTIVE", event_type: "CONSTRUCTION",
  description: "Bridge work", roads: [{ name: "Hwy 1" }], schedule: { intervals: [i] } }] });
assert.equal(drive("2026-12-13T05:00:00/")[0].end, null);
assert.deepEqual(drive("2026-12-13T07:00:00/"), []);
assert.deepEqual(drive("2026-12-13T05:00:00/bad"), []);

const qc = (entraveType) => read("ca-qc", { features: [{ geometry, properties: { entraveType, identificationDesTravaux: 1,
  debut: "2026/12/13 00:00", fin: "2026/12/13 12:00", routeAutoroute: "A-10", descriptionFrancais: "Travaux" } }] });
assert.equal(qc("nuit (fin de semaine)").length, 1);
assert.deepEqual(qc("nuit (semaine)"), []);
assert.deepEqual(read("ca-saguenay", { features: [{ geometry, properties: { type: "Travaux", date_debut: "2026-01-01" } }] }), []);

const shift = { type: "CONSTRUCTION", workPeriod: "Daily", road: "Bloor", description: "Repair", longitude: -79.4, latitude: 43.6,
  startTime: now - 86400000, endTime: now + 86400000, scheduleSaturday: "20:00-05:00" };
const night = read("ca-toronto", { Closure: [shift, { ...shift, expired: true }, { ...shift, scheduleSaturday: "07:00-18:00" }] });
assert.equal(night.length, 1);
assert.equal(night[0].end, Date.parse("2026-12-13T10:00:00Z"));
const ab = { point, status: "Current", activity_type: "Construction", start_date: "2026-12-12", finish_date: "2026-12-12" };
assert.equal(read("ca-edmonton", [ab])[0].end, now + 3600000);
const mb = { status: "Current", traffic_effect: "Work", longitude: -97, latitude: 49.8,
  date_closed_from: "2026-12-12", date_closed_to: "2026-12-13", time_closed_from: "06:00 AM", time_closed_to: "06:00 PM" };
assert.deepEqual(read("ca-winnipeg", [mb]), []);
console.log("North American roadworks OK");

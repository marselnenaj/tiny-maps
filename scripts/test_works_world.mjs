// Current roadworks, offline. Run with node scripts/test_works_world.mjs
import assert from "node:assert/strict";
import { feeds } from "../relay/works-world.mjs";

const now = Date.parse("2026-12-13T06:00:00Z");
const parse = (id, body, t = now) => feeds.find((f) => f.id === id).parse(JSON.stringify(body), t);
const geo = (id, properties, geometry = { type: "Point", coordinates: [150, -32] }) =>
  parse(id, { features: [{ properties, geometry }] });

const au = { state: "NSW", street_name: "test", capture_date: now, category: "Roadworks",
  status: "Open", from_date: now, to_date: now + 1 };
assert.equal(geo("au-nsw", au).length, 1);
assert.equal(geo("au-nsw", { ...au, category: "Road Closure", updated_category: "Planned Roadworks" }).length, 1);
assert.deepEqual(geo("au-nsw", { ...au, category: "Road Closure" }), []);
assert.deepEqual(geo("au-nsw", { ...au, type: "buildingConstruction" }), []);
for (const override of [{ from_date: now + 1 }, { to_date: now }, { capture_date: now - 86400001 },
  { status: "Closed" }, { status: "Pending" }, { state: "VIC" }, { category: "Event" }, { to_date: null }]) {
  assert.deepEqual(geo("au-nsw", { ...au, ...override }), []);
}
assert.equal(geo("au-nt", { ...au, state: "NT", status: "CURRENT", to_date: null })[0].end, null);
assert.throws(() => parse("au-vic", { features: [], properties: { exceededTransferLimit: true } }));
assert.throws(() => parse("au-tas", { error: { code: 400 } }));
assert.deepEqual(geo("au-nsw", au, { type: "Point", coordinates: [150] }), []);

const wa = { Road: "test", DateStarte: "13/12/2026 14:00:00", EstimatedC: "13/12/2026 14:01:00" };
assert.equal(geo("au-wa", wa)[0].start, now);
assert.deepEqual(geo("au-wa", { ...wa, WorkStatus: "Cancelled" }), []);
assert.deepEqual(geo("au-wa", { ...wa, EstimatedC: wa.DateStarte }), []);

const work = { DR_street: "test", DR_reason: "Construction", DR_starttime: now, DR_endtime: now + 1 };
assert.equal(geo("au-wodonga", work).length, 1);
assert.deepEqual(geo("au-wodonga", { ...work, DR_reason: "Hazard" }), []);
assert.deepEqual(geo("au-wodonga", { ...work, DR_starttime: now + 1 }), []);

const nz = { locationArea: "SH 1", status: "Active", eventType: "Area Warning",
  eventDescription: "Pavement Repairs", startDate: now, endDate: now + 1 };
const line = { type: "MultiLineString", coordinates: [[[172, -41], [172, -42], [173, -42]]] };
assert.equal(geo("nz-area", nz, line)[0].lon, 172);
assert.equal(geo("nz-area", nz, line)[0].lat, -42);
assert.deepEqual(geo("nz-area", { ...nz, eventDescription: "Flooding" }, line), []);
assert.deepEqual(geo("nz-area", { ...nz, status: "Scheduled" }), []);
assert.deepEqual(geo("nz-road", nz), []);
assert.equal(geo("nz-road", { ...nz, eventType: "Road Work", expectedResolution: "Until further notice" })[0].end, null);

const hk = { worksstatus: "In Progress", roadname: "test", starttime: "2026-12-13 14:00:00", endtime: "2026-12-13 14:30:00" };
assert.equal(geo("hk", hk)[0].start, now);
assert.deepEqual(geo("hk", { ...hk, worksstatus: "In Preparation" }), []);
assert.deepEqual(geo("hk", { ...hk, endtime: hk.starttime }), []);

const taipei = { Addr: "test", X: 309050.617, Y: 2770535.957, IsStay: "是", IsBlock: "是",
  Cb_Da: "115/12/11", Ce_Da: "115/12/13", contact: "private" };
const [site] = geo("tw-tpe", taipei);
assert.equal(site.end, Date.parse("2026-12-13T16:00:00Z"));
assert.deepEqual(Object.keys(site).sort(), ["detail", "end", "lat", "lon", "road", "start"]);
for (const override of [{ IsStay: "否" }, { IsBlock: "否" }, { X: 121.6 }, { Cb_Da: "115/11/31" }]) {
  assert.deepEqual(geo("tw-tpe", { ...taipei, ...override }), []);
}
const dig = { digsite: "test", twd97x: "293690.018346299", twd97y: "2765054.46258451",
  casestartdate_yyymmddroc: "1151213", caseenddate_yyymmddroc: "1151215", checkindatetime_yyymmddhhmmroc: "11512131328" };
const [active] = parse("tw-ntp", [dig]);
assert.ok(Math.abs(active.lat - 24.992842) < .00001 && Math.abs(active.lon - 121.432804) < .00001);
assert.equal(active.start, Date.parse("2026-12-13T05:28:00Z"));
assert.deepEqual(parse("tw-ntp", [dig], active.start - 1), []);
assert.deepEqual(parse("tw-ntp", [{ ...dig, checkindatetime_yyymmddhhmmroc: "11512121012" }]), []);
assert.deepEqual(parse("tw-ntp", [dig], active.end), []);
console.log("Roadworks in Asia and Oceania OK");

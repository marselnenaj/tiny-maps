// node scripts/test_hazards.mjs. Made-up reports, a clock and a cache. No network.
import "./test_hazard_avalanche.mjs";
import "./test_hazard_landslide.mjs";
import "./test_hazard_tsunami.mjs";
import "./test_hazard_alps.mjs";
import "./test_hazard_volcano.mjs";
import "./test_hazard_reports.mjs";
import assert from "node:assert/strict";
import { earthquake, volcano } from "../relay/hazard-usgs.mjs";
import { hazards, insideArea, hazardHosts, feeds } from "../relay/hazards.mjs";
import { SOURCES } from "../site/sources.mjs";
import { readFileSync } from "node:fs";
import worker from "../worker.js";
import { SERVICES } from "../relay/api.mjs";

const now = Date.parse("2026-12-13T10:00:00Z"), day = 86400000;
const daily = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
const elevated = "https://volcanoes.usgs.gov/vsc/api/volcanoApi/elevated";
function quake(id, props = {}, coordinates = [-155, 19, 3.5]) {
  return { type: "Feature", id, geometry: { type: "Point", coordinates }, properties: {
    type: "earthquake", status: "automatic", time: now - 60000, updated: now - 30000,
    place: "Hawaii", mag: 3.2, tsunami: 1, url: "https://example.org/", ...props,
  } };
}
const catalogue = (features, generated = now) => ({ type: "FeatureCollection", features, metadata: { generated, status: 200 } });
const quakes = data => earthquake.load(async url => {
  assert.equal(url, daily);
  return JSON.stringify(data);
}, now);
const events = await quakes(catalogue([
  quake("us1", { status: "reviewed", updated: now, mag: 3.3 }), quake("us1"),
  quake("us2", { mag: 0 }, [0, 19]), quake("blast", { type: "quarry blast" }),
  quake("deleted", { status: "deleted" }), quake("future", { time: now + 1 }), quake("old", { time: now - day }),
  quake("missing", { mag: null }), quake("invalid", { mag: 11 }), quake("bad", {}, [181, 0]), quake("../x"), null,
]));
assert.deepEqual(events.map(e => [e.id, e.status, e.reviewed, e.magnitude, e.depth]), [
  ["us1", "event", true, 3.3, 3.5], ["us2", "event", false, 0, undefined],
]);
assert.deepEqual(events[0].at, [-155, 19]);
assert.equal(events[0].url, "https://earthquake.usgs.gov/earthquakes/eventpage/us1");
assert.equal(events[0].end, events[0].start + day);
assert.deepEqual(await quakes(catalogue([quake("late")], now - 120000)), []);
for (const data of [null, catalogue(null), catalogue([], now - day), catalogue([], now + day)]) {
  await assert.rejects(() => quakes(data));
}

function mountain(vnum, props = {}) {
  return { vnum, vName: "Example", lat: 19, long: -155, alertLevel: "ADVISORY", colorCode: "RED",
    noticeSynopsis: "Elevated activity", sentUtc: "2026-01-02 07:00:00", noticeId: "DOI-USGS-HVO-2026-01-02T07:00:00", ...props };
}
const volcanoes = data => volcano.load(async url => {
  assert.equal(url, elevated);
  return JSON.stringify(data);
}, now);
const reports = await volcanoes([
  mountain("123456"), mountain("123457", { alertLevel: "WATCH", colorCode: "GREEN", noticeId: "../other" }),
  mountain("123458", { alertLevel: "WARNING", colorCode: "unknown" }), mountain("123458", { sentUtc: "2025-01-02 07:00:00" }),
  mountain("123459", { alertLevel: "NORMAL" }), mountain("123460", { alertLevel: "toString" }),
  mountain("123461", { sentUtc: "2027-01-01 10:00:00" }), mountain("123462", { lat: null }), mountain("invalid"), null,
]);
assert.deepEqual(reports.map(e => [e.status, e.level, e.aviation]), [
  ["advisory", 1, "RED"], ["watch", 2, "GREEN"], ["warning", 3, ""],
]);
assert.equal(reports[0].start, Date.parse("2026-01-02T07:00:00Z"));
assert.equal(reports[0].end, now + volcano.ttl * 1000);
assert.equal(reports[0].url, volcano.href + "notice/DOI-USGS-HVO-2026-01-02T07:00:00");
assert.equal(reports[1].url, volcano.href);
await assert.rejects(() => volcanoes({}));
console.log("USGS earthquake updates and elevated volcano levels OK");

// The centre of this area is in its hole. A separate wider island can carry the icon.
const box = (a, b) => [[a, a], [b, a], [b, b], [a, b], [a, a]];
const rings = [box(0, 10), box(2, 8).reverse()];
const [x, y] = insideArea({ type: "Polygon", coordinates: rings });
assert.ok(x > 0 && x < 10 && y > 0 && y < 10 && (x < 2 || x > 8 || y < 2 || y > 8));
const [lon, lat] = insideArea({ type: "MultiPolygon", coordinates: [rings, [box(20, 30)]] });
assert.ok(lon > 20 && lon < 30 && lat > 20 && lat < 30);
assert.equal(insideArea({ type: "Polygon", coordinates: [[[-179, 2], [179, 2], [179, 4], [-179, 2]]] }), undefined);

let clock = now, down = false;
const calls = [], logs = [], saved = new Map();
const cache = {
  async match(key) { return saved.get(key.url)?.clone(); },
  async put(key, response) { saved.set(key.url, response); },
};
async function ask(url, init) {
  calls.push(url);
  assert.equal(init.redirect, "error");
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(init.headers, undefined);
  if (url === elevated) return Response.json([mountain("123456")]);
  if (url !== daily) throw new Error("unexpected publisher");
  if (down) return new Response("unavailable", { status: 503 });
  return Response.json(catalogue([quake("short", { time: now - day + 12000 }), quake("long")], clock));
}
const handle = hazards(ask, cache, msg => logs.push(msg), () => clock);
const query = q => handle(new URL("https://maps.localhost/api/hazards?" + q));
const read = () => query("feed=earthquake");
for (const q of ["", "feed=unknown", "feed=earthquake&lat=42", "feed=earthquake&feed=volcano", "feed=https://example.org/"]) {
  const res = await query(q);
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
}
assert.deepEqual(calls, []);
const many = await Promise.all(Array.from({ length: 20 }, read));
assert.deepEqual(calls, [daily]);
const answers = await Promise.all(many.map(r => r.json()));
assert.ok(answers.every(a => a.updated === now && a.events.length === 2 && a.expires === now + earthquake.ttl * 1000));
assert.equal(answers[0].source.credit, earthquake.credit);
assert.equal(many[0].headers.get("Cache-Control"), "public, max-age=12");
assert.equal([...saved.values()][0].headers.get("Cache-Control"), "public, max-age=" + earthquake.ttl);
clock += 12000;
const cached = await read();
assert.equal(cached.headers.get("Cache-Control"), "public, max-age=60");
assert.deepEqual((await cached.json()).events.map(e => e.id), ["long"]);
clock = answers[0].expires - 1000;
assert.equal((await read()).headers.get("Cache-Control"), "public, max-age=1");
assert.deepEqual(calls, [daily]);

// A stale entry stays in this cache on purpose. The reader must still let it expire.
clock += 1000;
down = true;
const failed = await Promise.all([read(), read(), read()]);
assert.ok(failed.every(r => r.status === 503 && r.headers.get("Cache-Control") === "no-store"));
assert.deepEqual(calls, [daily, daily]);
assert.equal(logs.length, 1);
down = false;
clock += 59999;
assert.equal((await read()).status, 503);
const other = await (await query("feed=volcano")).json();
assert.equal(other.id, "volcano");
assert.equal(other.events[0].status, "advisory");
assert.deepEqual(calls, [daily, daily, elevated]);
clock += 1;
assert.equal((await (await read()).json()).updated, clock);
assert.deepEqual(await (await query("feed=volcano")).json(), other);
assert.deepEqual(calls, [daily, daily, elevated, daily]);
console.log("Hazard relay, shared cache, per-feed retry and area icons OK");

// Every publisher is in the relay's permission list, no publisher is asked by worker.js itself.
const unit = readFileSync(new URL("../relay/api-relay.service", import.meta.url), "utf8");
const allowed = unit.match(/--allow-net=(\S+)/)[1].split(",");
const map = readFileSync(new URL("../site/hazards.mjs", import.meta.url), "utf8");
const ids = [...map.matchAll(/\{ id: "([a-z-]+)", name: "/g)].map(m => m[1]);
assert.deepEqual(ids.sort(), feeds.map(f => f.id).sort());
for (const id of ids) assert.ok(SOURCES.some(s => s.when.includes("hazard:" + id)), id);
for (const host of hazardHosts) {
  assert.ok(allowed.includes(host), host);
  assert.ok(SERVICES[host].gap >= 1000 && SERVICES[host].conc === 1, host);
}
const req = new Request("https://maps.nenaj.at/api/hazards?feed=volcano", {
  headers: { "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": "192.0.2.7" },
});
const fetchBefore = globalThis.fetch;
let sent = 0;
globalThis.fetch = () => { sent++; throw new Error("unexpected request"); };
try {
  for (const mode of ["app", "edge", "own"]) {
    const r = await worker.fetch(req, { API_GATE: mode }, {});
    assert.equal(r.status, 503);
    assert.equal(r.headers.get("Cache-Control"), "no-store");
  }
  const r = await worker.fetch(req, { API_GATE: "relay", HAZARDS: handle }, {});
  assert.equal((await r.json()).id, "volcano");
  assert.equal(sent, 0);
} finally { globalThis.fetch = fetchBefore; }
console.log("Relay permissions and no publisher fallback on the device OK");

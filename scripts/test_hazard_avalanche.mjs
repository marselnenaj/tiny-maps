// node scripts/test_hazard_avalanche.mjs. No network.
import assert from "node:assert/strict";
import { avalanche } from "../relay/hazard-avalanche.mjs";

const now = Date.parse("2026-12-13T12:00:00Z");
const time = minutes => new Date(now + minutes * 60000).toISOString();
const collection = features => JSON.stringify({ type: "FeatureCollection", features });
const ring = [[-107, 39], [-106, 39], [-106, 40], [-107, 39]];
const polygon = { type: "Polygon", coordinates: [ring] };
const zone = id => "https://api.weather.gov/zones/forecast/" + id;
function alert(id, props = {}, geometry = null) {
  return { type: "Feature", geometry, properties: {
    id, event: "Avalanche Warning", messageType: "Alert", status: "Actual", scope: "Public",
    effective: time(-60), expires: time(45), ends: time(120), areaDesc: "Central mountains",
    description: "Avalanche danger", ...props,
  } };
}
const queries = [];
async function load(features, areas) {
  queries.length = 0;
  return avalanche.load(async url => {
    const u = new URL(url);
    queries.push(u);
    if (queries.length > 1) return areas(u);
    assert.equal(u.origin + u.pathname, "https://api.weather.gov/alerts/active");
    assert.equal(u.searchParams.get("event"), "Avalanche Warning,Avalanche Watch,Avalanche Advisory");
    return collection(features);
  }, now);
}

const warnings = await load([
  alert("urn:oid:123.1", {}, polygon),
  alert("watch", { event: "Avalanche Watch", onset: time(25), ends: null }),
  alert("advisory", { event: "Avalanche Advisory", ends: time(20) }),
  alert("old"), alert("updated", { messageType: "Update", references: [{ identifier: "old" }] }),
  alert("cancelled"), alert("cancel", { messageType: "Cancel", references: [{ identifier: "cancelled" }] }),
  alert("other", { event: "Winter Storm Warning" }), alert("test", { status: "Test" }),
  alert("private", { scope: "Private" }), alert("future", { effective: time(1) }),
  alert("expired", { expires: time(0) }), alert("missing", { expires: null }),
  alert("invalid", { effective: "1" }), alert("ended", { ends: time(-1) }),
  alert("past", { urgency: "Past" }), alert("unknown", { areaDesc: null }), alert("../"), null,
]);
assert.equal(queries.length, 1);
assert.deepEqual(warnings.map(w => [w.id, w.status, w.level]), [
  ["urn:oid:123.1", "warning", 3], ["watch", "watch", 2], ["advisory", "advisory", 1], ["updated", "warning", 3],
]);
assert.deepEqual(warnings[0].geometry, polygon);
assert.equal(warnings[0].end, Date.parse(time(45)));
assert.equal(warnings[0].url, "https://api.weather.gov/alerts/urn%3Aoid%3A123.1");
assert.equal(warnings[1].start, Date.parse(time(-60)));
assert.equal(warnings[2].end, Date.parse(time(20)));

const grouped = await load([
  alert("both", { affectedZones: [zone("COZ019"), zone("COZ018"), zone("COZ019")] }),
  alert("one", { geocode: { UGC: ["COZ018"] } }),
  alert("county", { affectedZones: ["https://api.weather.gov/zones/county/COC005"] }),
  alert("partial", { affectedZones: [zone("COZ019"), zone("COZ020")] }),
], u => collection(u.pathname.endsWith("/8/query") ? [
  { properties: { state_zone: "CO018" }, geometry: polygon },
  { properties: { state_zone: "CO019" }, geometry: { type: "MultiPolygon", coordinates: [[ring]] } },
  { properties: { state_zone: "ID020" }, geometry: polygon },
] : [{ properties: { state: "CO", fips: "08005" }, geometry: polygon }]));
assert.equal(queries.length, 3);
assert.ok(queries.slice(1).every(u => u.origin === "https://mapservices.weather.noaa.gov" && u.searchParams.get("outSR") === "4326"));
assert.equal(queries[1].searchParams.get("where"), "state_zone IN ('CO018','CO019','CO020')");
assert.ok(queries[2].pathname.endsWith("/2/query"));
assert.deepEqual(grouped.map(w => w.geometry?.coordinates.length), [2, 1, 1, undefined]);

const plain = await load([
  alert("abroad", { affectedZones: ["https://example.org/zones/forecast/COZ019"] }),
  alert("bad-url", { affectedZones: [zone("COZ019?redirect=1")] }),
  alert("bad-code", { geocode: { UGC: ["COZ019'"] } }),
  alert("bad-shape", {}, { type: "Polygon", coordinates: [[...ring, [-105, 38]]] }),
  alert("bad-point", {}, { type: "Polygon", coordinates: [[...ring, [1, 91], ring[0]]] }),
  alert("bad-number", {}, { type: "Polygon", coordinates: [[...ring, [1, "10"], ring[0]]] }),
]);
assert.equal(queries.length, 1);
assert.equal(plain.length, 6);
assert.ok(plain.every(w => w.area && !w.geometry && !w.at));
const fallback = await load([alert("outage", { affectedZones: [zone("COZ018")] })], () => { throw new Error("offline"); });
assert.equal(fallback[0].area, "Central mountains");
assert.equal(fallback[0].geometry, undefined);
assert.deepEqual(await load([]), []);
await assert.rejects(() => load(null));
console.log("NWS avalanche alerts and zone boundaries OK");

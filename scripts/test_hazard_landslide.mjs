// node scripts/test_hazard_landslide.mjs. No network.
import assert from "node:assert/strict";
import { landslide } from "../relay/hazard-usgs.mjs";
import { landslideNo } from "../relay/hazard-landslide.mjs";

const now = Date.parse("2026-12-13T10:00:00Z");
const day = 86400000;
function feature(id, properties = {}, geometry = { type: "Point", coordinates: [-142.472, 61.595, 0] }) {
  return { type: "Feature", id, geometry, properties: {
    status: "reviewed", type: "landslide", time: now - day, place: "Near McCarthy, Alaska",
    url: "https://example.org/an-untrusted-link", ...properties,
  } };
}
const request = (features, generated = now) => landslide.load(async url => {
  const u = new URL(url);
  assert.equal(u.origin, "https://earthquake.usgs.gov");
  assert.equal(u.searchParams.get("eventtype"), "landslide");
  assert.equal(u.searchParams.get("limit"), "100");
  return JSON.stringify({ type: "FeatureCollection", features, metadata: { generated, status: 200 } });
}, now);
const events = await request([
  feature("ak2026"), feature("ak2026"), feature("future", { time: now + 1 }), feature("old", { time: now - 30 * day }),
  feature("earthquake", { type: "earthquake" }), feature("notyet", { status: "automatic" }), feature("deleted", { status: "deleted" }),
  feature("undated", { time: null }), feature("missing", {}, null), feature("no-place", { place: "" }),
  feature("bad-lat", {}, { type: "Point", coordinates: [-142.472, 110] }), feature("bad/id"), null,
]);
assert.equal(events.length, 1);
assert.deepEqual(events[0].at, [-142.472, 61.595]);
assert.equal(events[0].status, "event");
assert.equal(events[0].start, now - day);
assert.equal(events[0].end, now + 29 * day);
assert.equal(events[0].url, "https://earthquake.usgs.gov/earthquakes/eventpage/ak2026");
assert.deepEqual(await request([]), []);
await assert.rejects(() => request([feature("ak2026")], now - day));
await assert.rejects(() => request([], now + day));
await assert.rejects(() => request(null));
console.log("Reviewed landslide events OK");

const api = "https://api01.nve.no/hydrology/forecast/landslide/v1.0.10/api/Cap/";
const first = "2.49.0.1.578.1.261213100000.123456", next = "2.49.0.1.578.1.261213103000.123457";
const polygon = "<polygon>65,15 65,16 66,16 65,15</polygon>";
function cap(id, type = "Alert") {
  return '<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>' + id + '</identifier>' +
    "<sender>nve@nve.no</sender><sent>2026-12-13T10:30:00+01:00</sent><status>Actual</status><scope>Public</scope>" +
    "<msgType>" + type + "</msgType>" + (type === "Alert" ? "" : "<references>" + first + ",2026-12-13T10:00:00+01:00</references>") +
    "<info><language>no</language></info><info><language>en-GB</language><event>Landslide</event><severity>Severe</severity>" +
    "<effective>2026-12-13T07:00:00+01:00</effective><expires>2026-12-14T06:59:00+01:00</expires>" +
    "<headline>Warning</headline><description>Rain &amp; snowmelt</description><instruction>Stay informed</instruction>" +
    "<parameter><valueName>consequences</valueName><value>Debris flows</value></parameter>" +
    "<web>http://www.varsom.no/en/flood-and-landslide-warning-service/forecastid/123456</web>" +
    "<area><areaDesc>Nordland</areaDesc>" + polygon + "</area></info></alert>";
}
function notices(docs, time = now, days = "2026-12-13/2026-12-13") {
  return landslideNo.load(async url => {
    if (url.startsWith(api + "Feed/")) {
      assert.equal(url, api + "Feed/" + days);
      return "<rss><channel>" + Object.keys(docs).map(id => '<item><guid isPermaLink="false">' + id +
        "</guid><link>https://example.org/ignore</link></item>").join("") + "</channel></rss>";
    }
    assert.ok(url.startsWith(api + "Id/"));
    return docs[url.slice((api + "Id/").length)];
  }, time);
}
const original = cap(first), update = cap(next, "Update");
const rows = await notices({ [next]: update, [first]: original });
assert.deepEqual(rows.map(r => r.id), [next]);
assert.equal(rows[0].status, "warning");
assert.equal(rows[0].level, 2);
assert.equal(rows[0].area, "Nordland");
assert.equal(rows[0].detail, "Rain & snowmelt\n\nDebris flows\n\nStay informed");
assert.equal(rows[0].url, "https://www.varsom.no/en/flood-and-landslide-warning-service/forecastid/123456");
assert.equal(rows[0].start, Date.parse("2026-12-13T06:00:00Z"));
assert.deepEqual(rows[0].geometry, { type: "MultiPolygon", coordinates: [[[[15, 65], [16, 65], [16, 66], [15, 65]]]] });
const morning = Date.parse("2026-12-14T05:59:00Z"), interval = "2026-12-13/2026-12-14";
assert.equal((await notices({ [first]: original }, morning - 1, interval)).length, 1);
assert.deepEqual(await notices({ [first]: original }, morning, interval), []);
assert.deepEqual(await notices({ [first]: original, [next]: cap(next, "Cancel") }), []);
assert.deepEqual(await notices({}), []);
for (const xml of [original.replace("Actual", "Exercise"), original.replace("Public", "Private"),
  original.replace("Landslide", "Flood"), original.replace("07:00:00", "12:00:00"), original.replace("Severe", "Unknown")]) {
  assert.deepEqual(await notices({ [first]: xml }), []);
}
const [text] = await notices({ [first]: original.replace("65,15", "150,15").replace("www.varsom.no", "example.org") });
assert.equal(text.area, "Nordland");
assert.equal(text.geometry, undefined);
assert.equal(text.url, landslideNo.href);
const parts = await notices({ [first]: original.replace(polygon, polygon + polygon.replaceAll("65,", "64,")) });
assert.equal(parts[0].geometry.coordinates.length, 2);
const broken = await notices({ [first]: original.replace(polygon, polygon + polygon.replace("65,16", "65,15")) });
assert.equal(broken[0].geometry, undefined);
await assert.rejects(() => notices({ [next]: original }));
await assert.rejects(() => notices({ "../bad": original }));
await assert.rejects(() => landslideNo.load(async () => "<html>", now));
console.log("Norwegian landslide warnings OK");

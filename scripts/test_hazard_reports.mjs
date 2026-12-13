// Regional reports and international ash. All times and responses are local fixtures.
import assert from "node:assert/strict";
import { ash } from "../relay/hazard-ash.mjs";
import { slides, hkSlide, hkTsunami } from "../relay/hazard-reports.mjs";
import { hazards } from "../relay/hazards.mjs";
import { memoryCache, upstreamFetch } from "../relay/api.mjs";

const now = Date.parse("2026-01-01T04:00:00Z");
const collection = features => JSON.stringify({ type: "FeatureCollection", features });
function cloud(properties, coordinates = [[1, 1], [1, 2], [2, 1], [1, 1]]) {
  return { geometry: { type: "Polygon", coordinates: [coordinates] }, properties: {
    icaoId: "AAAA", firId: "BBBB", seriesId: "2", hazard: "VA", qualifier: "ERUPTION MT EXAMPLE",
    validTimeFrom: "2026-01-01T00:05:00Z", validTimeTo: "2026-01-01T06:05:00Z",
    rawSigmet: "BBBB SIGMET 2 VALID 010005/010605 AAAA- FIR VA ERUPTION MT EXAMPLE\nVA CLD OBS AT 2350Z WI SFC/FL150 FCST AT 0550Z",
    ...properties,
  } };
}
const observed = await ash.load(async () => collection([
  cloud({}), cloud({}), cloud({ seriesId: "2F" }), cloud({ hazard: "TS" }), cloud({ rawSigmet: "CNL SIGMET" }),
  cloud({ validTimeTo: new Date(now).toISOString() }), cloud({ validTimeFrom: "2026-01-01T04:05:00Z" }),
  cloud({ qualifier: 1 }), cloud({ firId: "ABCD" }), cloud({}, [[1, 2], [2, 1], [3, 5], [2, 2]]),
  cloud({}, [[-179, 1], [179, 2], [179, 3], [-179, 1]]), null,
]), now);
assert.equal(observed.length, 1);
assert.equal(observed[0].observed, Date.parse("2025-12-31T23:50:00Z"));
assert.equal(observed[0].detail, "SFC/FL150");
assert.equal(observed[0].title, "EXAMPLE");
await assert.rejects(ash.load(async () => "", now));
await assert.rejects(ash.load(async () => "{}", now));
assert.deepEqual(await ash.load(async () => collection([]), now), []);
assert.deepEqual(await ash.load(async () => collection([cloud({ seriesId: "2F" })]), now), []);

const point = (p, coordinates = [10, 64]) => ({ geometry: { type: "Point", coordinates }, properties: {
  skredid: "{7BFFB919-0C10-41BB-BB2B-56FDB32ACFB3}", skrednavn: "Example", skredtype: 144,
  skredtidspunkt: now - 86400000, regstatus: "Godkjent kvalitet B", noyposisjon: "50 m", ...p,
} });
const reports = rows => slides.load(async () => collection(rows), now);
const [item] = await reports([point({})]);
assert.deepEqual(item.at, [10, 64]);
assert.equal(item.area, "Jordskred");
assert.equal(item.end, item.start + 90 * 86400000);
assert.deepEqual(await reports([point({ regstatus: "Registrert" }), point({ skredtype: 132 }),
  point({ noyposisjon: "250 m" }), point({ skredtidspunkt: now + 1 }), point({ skredtidspunkt: now - 90 * 86400000 }),
  point({ skredid: "../" }), point({}, [64, 10]), point({ skrednavn: "" }), null]), []);
assert.equal((await reports([point({ skredtype: 112, noyposisjon: "Eksakt" })]))[0].area, "Steinskred");

const notice = { code: "WL", name: "Landslip Warning", actionCode: "ISSUE",
  issueTime: "2026-01-01T11:00:00+08:00", updateTime: "2026-01-01T11:30:00+08:00" };
const read = data => hkSlide.load(async () => JSON.stringify(data), now);
for (const patch of [{ actionCode: "CANCEL" }, { code: "WTMW" }, { expireTime: "2026-01-01T12:00:00+08:00" },
  { updateTime: "2026-01-01T12:01:00+08:00" }, { issueTime: "2026-01-01T11:00:00" }]) {
  assert.deepEqual(await read({ WL: { ...notice, ...patch } }), []);
}
assert.deepEqual(await read({}), []);
await assert.rejects(read([]));
const [hk] = await read({ WL: notice });
assert.ok(hk.openEnded && !hk.at && !hk.geometry);
assert.equal(hk.end, now + 120000);

let calls = 0, t = now;
const upstream = upstreamFetch({ clock: () => t, realFetch: async url => {
  if (url.hostname === "aviationweather.gov") return new Response(null, { status: 204 });
  assert.equal(url.hostname, "data.weather.gov.hk");
  calls++;
  return Response.json({ WL: notice, WTMW: { ...notice, code: "WTMW", name: "Tsunami Warning" } });
} });
const run = hazards(upstream, memoryCache({ clock: () => t }), () => {}, () => t);
const get = async feed => (await run(new URL("https://example.org/api/hazards?feed=" + feed.id))).json();
assert.deepEqual((await get(ash)).events, []);
const slide = await get(hkSlide);
t += 55000;
const coast = await get(hkTsunami);
assert.equal(coast.events[0].title, "Tsunami Warning");
assert.equal(coast.updated, slide.updated);
assert.equal(coast.expires, slide.expires);
assert.equal(calls, 1);
t = slide.expires;
await Promise.all([get(hkTsunami), get(hkSlide)]);
assert.equal(calls, 2);
console.log("SIGMET observations, NVE release points and shared Hong Kong warnings OK");

// node scripts/test_roadworks.mjs. No network. Exercise all regional parsers in the same run.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { feeds, hosts, limitedBody, roadworks } from "../relay/works.mjs";
import worker from "../worker.js";
import { memoryCache, SERVICES } from "../relay/api.mjs";
import { localTime } from "../relay/works-time.mjs";
import { period } from "../site/roadworks.mjs";
import "./test_works_north.mjs";
import "./test_works_world.mjs";
import "./test_works_europe.mjs";
import "./test_works_scotland.mjs";

const unit = readFileSync(new URL("../relay/api-relay.service", import.meta.url), "utf8");
const allowed = /--allow-net=([^ ]+)/.exec(unit)[1].split(",");
for (const host of hosts) {
  assert.ok(allowed.includes(host), host);
  assert.ok(SERVICES[host].gap >= 1000 && SERVICES[host].conc === 1, host);
}
assert.equal(new Set(feeds.map(f => f.id)).size, feeds.length);
for (const f of feeds) {
  assert.match(f.id, /^[a-z0-9-]+$/);
  for (const link of [f.href, f.licenseUrl, f.url].filter(Boolean)) assert.equal(new URL(link).protocol, "https:", f.id);
  assert.ok(f.name && f.license && f.licenseUrl && f.href && f.zone && f.parse, f.id);
  assert.ok(f.url || ["at-wien", "at-asfinag"].includes(f.id));
  const [w, s, e, n] = f.box;
  assert.ok(w >= -180 && w < e && e <= 180 && s >= -90 && s < n && n <= 90, f.id);
  new Intl.DateTimeFormat("en", { timeZone: f.zone });
}

const zone = "Europe/Vienna", day = 86400000;
assert.equal(localTime("2026-03-29T02:10", zone), null); // skipped by the clocks
assert.equal(localTime("2026-02-29", zone), null);
assert.equal(localTime("2026-07-12T13:14:00", zone), Date.parse("2026-07-12T11:14Z"));
for (const [d, hours] of [["2026-03-29", 23], ["2026-10-25", 25]]) {
  const start = localTime(d, zone), end = localTime(d, zone, true);
  assert.equal(end - start, hours * 3600000);
  const p = period({ feed: { zone }, start, end }, "en-GB");
  assert.equal(p.duration, "1 day");
  assert.equal(p.from, p.to);
}

const sunday = Date.parse("2026-12-13T12:00Z");
const parse = (id, value, now = sunday) => feeds.find(f => f.id === id).parse(value, now);
const vienna = [{ where: "Ring", from: "2026-12-13", until: "2026-12-13", at: [[16.1, 48], [16.4, 48.2], [16.6, 48]] }];
assert.equal(parse("at-wien", vienna)[0].lon, 16.4);
assert.equal(parse("at-wien", vienna, sunday - day).length, 0);
assert.equal(parse("at-wien", vienna, sunday + day).length, 0);
const overnight = [{ ...vienna[0], until: "2026-12-14", text: "Die Arbeiten erfolgen in der Zeit von 20:00 bis 05:00 Uhr." }];
assert.equal(parse("at-wien", overnight).length, 0);
assert.equal(parse("at-wien", overnight, Date.parse("2026-12-14T01:00Z"))[0].end, Date.parse("2026-12-14T04:00Z"));
assert.equal(parse("at-asfinag", { items: [{ kind: "sperre" }] }).length, 0);

const geometry = { type: "Point", coordinates: [13.4, 52.51] };
const berlin = props => JSON.stringify({ features: [{ geometry: { type: "GeometryCollection", geometries: [geometry] },
  properties: { street: "Ring", subtype: "Baustelle", validity: { from: "2026-12-13T13:00", to: "2026-12-13T15:00" }, ...props } }] });
assert.equal(parse("de-be", berlin())[0].start, sunday);
assert.equal(parse("de-be", berlin({ subtype: "Sperrung" })).length, 0);
assert.equal(parse("de-be", berlin(), sunday + 7200000).length, 0);
const shift = "<item><title>A40 : Renewal : Monday to Friday 2000-0600</title><georss:point>51.76 -2.85</georss:point>" +
  "<description>Start time: 10/12/2026 20:00 , End Date: 19/12/2026 6:00</description></item>";
assert.equal(parse("gb-wales", shift).length, 0);
assert.equal(parse("gb-wales", shift, Date.parse("2026-12-14T01:00Z")).length, 0);
const night = parse("gb-wales", shift, Date.parse("2026-12-12T01:00Z"))[0];
assert.equal(night.start, Date.parse("2026-12-11T20:00Z"));
assert.equal(night.end, Date.parse("2026-12-12T06:00Z"));
const tfl = JSON.stringify([{ category: "Works", status: "Active", startDateTime: "2026-12-01T10:00Z", endDateTime: "2026-12-25T10:00Z",
  geography: geometry, recurringSchedules: [{ startTime: "2026-12-13T13:00Z", endTime: "2026-12-13T14:00Z" }] }]);
assert.equal(parse("gb-london", tfl).length, 0);
assert.equal(parse("gb-london", tfl, sunday + 3600000).length, 1);

let now = sunday, calls = 0;
const clock = () => now;
const cache = memoryCache({ clock });
const row = { lon: 13.4, lat: 52.51, road: "Ring", detail: "<b>Repair</b>", start: sunday, end: sunday + 5000 };
const source = { ...feeds.find(f => f.id === "de-be"), parse: JSON.parse, ttl: 30 };
const fake = async (target, options) => {
  calls++;
  if (target.endsWith("broken")) return new Response(null, { status: 500 });
  assert.equal(target, source.url);
  assert.equal(options.redirect, "error");
  assert.deepEqual(options.headers, {});
  const rows = [row, row, { ...row, end: Date.parse("2999-01-01") }, { ...row, end: sunday }, { ...row, start: sunday + 1000 }, { ...row, lon: 140 }, { ...row, lon: null }];
  return new Response(gzipSync(JSON.stringify(rows)));
};
const handle = roadworks(fake, cache, { sources: [source, { ...source, id: "broken", url: "https://example.org/broken" }], clock });
const get = (q = "") => handle(new URL("https://maps.nenaj.at/api/roadworks" + q));
assert.ok((await (await get()).json()).every(r => !r.url && !r.headers && r.license && r.href));
for (const q of ["?region=elsewhere", "?region=de-be&lat=42", "?region=de-be&region=de-be", "?url=https://example.org"]) {
  assert.equal((await get(q)).status, 400);
}
assert.equal(calls, 0);
const together = await Promise.all(Array.from({ length: 10 }, () => get("?region=de-be")));
for (const res of together) {
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=5");
  const data = await res.json();
  assert.equal(data.source.id, source.id);
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].detail, "Repair");
}
now += 5000;
assert.equal((await (await get("?region=de-be")).json()).items.length, 0);
assert.equal(calls, 1);
for (let i = 0; i < 2; i++) assert.equal((await get("?region=broken")).status, 503);
assert.equal(calls, 2);
now += 30000;
assert.equal((await get("?region=de-be")).status, 200);
assert.equal(calls, 3);
await assert.rejects(() => limitedBody(new Response("1234").body, 3), RangeError);

// The device never falls back to a provider. Only the allowed region ID reaches the relay.
const previous = globalThis.fetch;
const requests = [], waits = [];
const ctx = { waitUntil: p => waits.push(p) };
const ask = (path, env) => worker.fetch(new Request("https://maps.nenaj.at/api/" + path,
  { headers: { "Sec-Fetch-Site": "same-origin", "CF-Connecting-IP": "192.0.2.7", Cookie: "session=test" } }), env, ctx);
const saved = globalThis.caches;
Object.defineProperty(globalThis, "caches", { value: { default: memoryCache() }, configurable: true });
try {
  globalThis.fetch = async (url, opts) => {
    requests.push([String(url), [...new Headers(opts.headers)]]);
    return Response.json([], { headers: { "X-Api": "relay" } });
  };
  for (const mode of ["app", "own"]) for (const path of ["roadworks", "roadworks?region=at-wien", "verkehr", "baustellen"]) {
    assert.equal((await ask(path, { API_GATE: mode })).status, 503);
  }
  assert.equal(requests.length, 0);
  const via = await ask("roadworks?region=de-be&lat=42&name=ignored", { API_GATE: "edge", API_RELAY: "https://example.org" });
  assert.equal(via.status, 200);
  assert.deepEqual(requests, [["https://example.org/api/roadworks?region=de-be", [["origin", "https://maps.nenaj.at"]]]]);
  // One route request, then the layer. The same two city WFS downloads serve both.
  let city = 0;
  globalThis.fetch = async url => {
    assert.equal(new URL(url).hostname, "data.wien.gv.at");
    city++;
    return Response.json({ features: [{ geometry: { type: "Point", coordinates: [16.4, 48.21] },
      properties: { BEZEICHNUNG: "Ring", OBJEKT_BEGINN: "2025-01-01Z", OBJEKT_ENDE: "2030-01-01Z" } }] });
  };
  const env = { API_GATE: "relay", ROADWORKS: roadworks(globalThis.fetch, globalThis.caches.default) };
  assert.equal((await ask("baustellen", env)).status, 200);
  await Promise.all(waits);
  const works = await (await ask("roadworks?region=at-wien", env)).json();
  assert.equal(works.items.length, 1);
  assert.equal(city, 2);
} finally {
  globalThis.fetch = previous;
  Object.defineProperty(globalThis, "caches", { value: saved, configurable: true });
}
console.log("ok: roadworks for " + feeds.length + " regions, dates, source attribution, cache, limits and failure isolation");

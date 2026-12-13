// node scripts/test_hazard_alps.mjs. Synthetic bulletins and region boundaries.
import assert from "node:assert/strict";
import { alps } from "../relay/hazard-alps.mjs";

const now = Date.parse("2026-12-13T17:00:00Z");
const at = n => new Date(now + n * 60000).toISOString();
const ring = [[10, 47], [11, 47], [10, 48], [10, 47]];
const polygon = { type: "Polygon", coordinates: [ring] };
const feature = (id, properties = {}, geometry = polygon) => ({ properties: { id, ...properties }, geometry });
const collection = features => ({ type: "FeatureCollection", features });
const report = (id, ids, fields = {}) => ({
  bulletinID: id, publicationTime: at(-50), validTime: { startTime: at(-60), endTime: at(60) },
  lang: "de", regions: ids.map(regionID => ({ name: "Area " + regionID, regionID })),
  dangerRatings: [{ mainValue: "moderate", elevation: { upperBound: "1800" } },
    { mainValue: "considerable", elevation: { lowerBound: "1800" } }],
  avalancheActivity: { comment: "Text.<br/>More." }, ...fields,
});
const requests = [];
function load(id, ask, time = now) {
  const feed = alps.find(f => f.id === "avalanche-" + id);
  return feed.load(async url => {
    const { host, protocol } = new URL(url);
    assert.ok(feed.hosts.includes(host));
    assert.equal(protocol, "https:");
    requests.push(url);
    return JSON.stringify(ask(url));
  }, time);
}

const a = "AT-07-12", b = "AT-02-11", c = "IT-32-BZ-23", d = "IT-32-TN-04";
const joint = report("across", [a, b]);
function alpine(url) {
  if (url.includes("EUREGIO")) return { bulletins: [joint, report("old", [a], { publicationTime: at(-55) }),
    report("conflict", [c]), report("other", [c]), report("wrong", ["AT-04-00"]), report("partial", [d, "IT-32-TN-05"])] };
  if (url.includes("AT-02_de")) return { bulletins: [joint] };
  return collection([feature(a, { end_date: "2025-01-01" }), feature(a, { start_date: "2025-01-01" }),
    feature(b), feature(c), feature(d), feature("IT-32-TN-05", { start_date: "2028-01-01" })]);
}

const rows = await load("alps", alpine);
assert.deepEqual(rows.map(r => r.id), [a, b, d, "IT-32-TN-05"]);
assert.equal(rows[0].group, rows[1].group);
assert.equal(rows[0].area, "Area AT-07-12, Area AT-02-11");
assert.equal(rows[0].status, "2–3/5");
assert.equal(rows[0].danger, 3);
assert.equal(rows[0].geometry.coordinates.length, 1);
assert.match(rows[0].detail, /bis 1800 m\n3\/5 · ab 1800 m/);
assert.match(rows[0].detail, /Text\.\nMore\./);
assert.equal(rows[0].published, Date.parse(at(-50)));
assert.equal(rows[3].geometry, undefined);
assert.equal(requests.length, 6);
assert.deepEqual(await load("alps", alpine, now + 600000), rows);
assert.equal(requests.length, 8); // Same boundaries, fresh reports.

const by = report("bavaria", ["DE-BY-45"], {
  dangerRatings: [{ mainValue: "high", validTimePeriod: "earlier", elevation: { lowerBound: "treeline" } },
    { mainValue: "very_high", validTimePeriod: "later" }],
  avalancheProblems: [{ problemType: "wind_slab", aspects: ["NE", "SW"] }],
});
const failed = await load("by", url => {
  if (url.includes("micro-regions")) throw new Error("unavailable");
  return { bulletins: [by] };
});
assert.equal(failed[0].geometry, undefined);
assert.equal(failed[0].title, "Area DE-BY-45");
const bavaria = await load("by", url => url.includes("micro-regions") ? collection([feature("DE-BY-45")]) :
  { bulletins: [by], customData: { ALBINA: { generalHeadline: "Headline." } } });
assert.deepEqual(bavaria[0].geometry.coordinates, [[ring]]);
assert.equal(bavaria[0].danger, 5);
assert.match(bavaria[0].detail, /früher · ab Waldgrenze\n5\/5 · später/);
assert.match(bavaria[0].detail, /Headline\./);
assert.match(bavaria[0].detail, /NE SW/);
await assert.rejects(load("by", () => ({ bulletins: [by] }), now + 3600000), /outdated/);
assert.deepEqual(await load("by", () => ({ bulletins: [by] }), now - 3600000), []);

const ch = (id, opts, geometry = polygon) => ({ id, properties: report(id, ["CH-" + id], opts), geometry });
const swiss = await load("ch", () => collection([
  ch("1111"), ch("1112"), ch("1113", { dangerRatings: [{ mainValue: "no_rating" }] }),
  ch("1114", { publicationTime: at(30) }), ch("1115", { regions: [{ name: "Mismatch", regionID: "CH-0000" }] }),
  ch("1116", { dangerRatings: [{ mainValue: "low" }] }, { type: "Polygon", coordinates: [ring.slice(1)] }),
  ch("1117"), ch("1117"), ch("1118", { publicationTime: "2026-12-13T16:00:00" }),
  { properties: { fill: "#fff" } },
]));
assert.equal(swiss.length, 3);
assert.equal(swiss[0].geometry.coordinates.length, 1);
assert.equal(swiss[0].group, swiss[1].group);
assert.notEqual(swiss[0].title, swiss[1].title);
assert.equal(swiss[2].status, "1/5");
assert.equal(swiss[2].geometry, undefined);
await assert.rejects(load("ch", () => ({})), /invalid SLF/);

function norway(date) {
  return url => {
    if (url.endsWith("Region/0")) return [{ Id: 3003, Polygon: ["78,15 78,16 79,15 78,15"] }];
    assert.ok(url.endsWith("RegionSummary/Simple/2/" + date + "/" + date));
    return ["3", "0", "7"].map((DangerLevel, i) => ({
      Id: 3003 + i, Name: "Nordenskiöld Land", AvalancheWarningList: [{
        DangerLevel, RegionId: 3003 + i, RegionName: "Nordenskiöld Land", MainText: "Wind.",
        ValidFrom: date + "T00:00:00", ValidTo: date + "T23:59:59", PublishTime: date + "T01:00:00.500",
      }],
    }));
  };
}
for (const [date, start, hours] of [["2026-03-29", "2026-03-28T23:00:00Z", 23], ["2026-10-25", "2026-10-24T22:00:00Z", 25]]) {
  const result = await load("no", norway(date), Date.parse(date + "T12:00:00Z"));
  assert.equal(result.length, 1);
  assert.equal(result[0].start, Date.parse(start));
  assert.equal(result[0].end - result[0].start, hours * 3600000 - 1000);
  assert.deepEqual(result[0].geometry.coordinates[0][0][0], [15, 78]);
  assert.match(result[0].url, /Nordenski%C3%B6ld%20Land/);
}
const duplicate = norway("2026-12-13")("RegionSummary/Simple/2/2026-12-13/2026-12-13")[0];
await assert.rejects(load("no", url => url.endsWith("Region/0") ? [] : [duplicate, duplicate]), /duplicate/);
console.log("Regional avalanche forecasts, boundaries, shared bulletins and Oslo clock changes OK");

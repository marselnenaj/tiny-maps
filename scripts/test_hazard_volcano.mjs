import assert from "node:assert/strict";
import { volcanoes } from "../relay/hazard-volcano.mjs";

const now = Date.parse("2026-12-13T10:00:00Z");
function reader(id, path) {
  const feed = volcanoes.find(f => f.id === id);
  return data => feed.load(async url => {
    assert.equal(url, path);
    return JSON.stringify(data);
  }, now);
}
const nz = reader("volcano-nz", "https://api.geonet.org.nz/volcano/val");
const is = reader("volcano-is", "https://api.vedur.is/epos/volcano/general-information/volcanoes-status");
const nasa = reader("volcano-eonet", "https://eonet.gsfc.nasa.gov/api/v3/events/geojson?category=volcanoes&status=open&days=30");
const collection = (...features) => ({ type: "FeatureCollection", features });
const point = (coordinates, properties) => ({ type: "Feature", geometry: { type: "Point", coordinates }, properties });

// GeoNet gives a current level for each volcano, with no bulletin timestamp.
const val = (volcanoID, level, acc, at = [175, -39]) => point(at, { volcanoID, volcanoTitle: "Example", level, acc,
  activity: "Activity.", hazards: "Hazards." });
const rows = await nz(collection(val("quiet", 0, "Green"), val("one", 1, "Green"), val("two", 2, "Yellow"),
  val("three", 3, "Orange"), val("four", 4, "Red"), val("five", 5, "invalid", [-177.9, -29.2]),
  val("../path", 1), val("high", 6), val("bad", "1"), val("flipped", 1, "Green", [-39, 175]), null));
assert.deepEqual(rows.map(r => [r.status, r.level, r.aviation]), [
  ["VAL 1", 1, "GREEN"], ["VAL 2", 1, "YELLOW"], ["VAL 3", 2, "ORANGE"], ["VAL 4", 2, "RED"], ["VAL 5", 3, ""],
]);
assert.equal(rows[0].start, now);
assert.equal(rows[0].end, now + 600000);
assert.equal(rows[0].detail, "Activity. Hazards.");
assert.equal(rows[0].url, "https://www.geonet.org.nz/volcano/one");
assert.deepEqual(await nz(collection(val("quiet", 0))), []);
await assert.rejects(() => nz(collection(val("one", 1), val("one", 0))));

// The aviation code can stay in force for a long time. Honour explicit ends.
const imo = (volcano_id, status, extra = {}) => ({ volcano_id, status, volcano_name: "Example", source_of_information: "IMO",
  latitude: 64, longitude: -20, publication_date: "2025-11-12T10:47:42.651206Z", end_date: null, ...extra });
const codes = await is([imo("370001", "yellow"), imo("370002", "orange", { end_date: "2026-12-13T10:00:10Z" }),
  imo("370003", "red"), imo("370004", "green"), imo("370005", "other"), imo("370006", "red", { longitude: 0 }),
  imo("370007", "red", { end_date: "2026-12-13T10:00:00Z" }), imo("370008", "red", { end_date: "bad" }),
  imo("370009", "red", { publication_date: "2026-12-14T00:00:00Z" }), imo("bad", "red"), null]);
assert.deepEqual(codes.map(r => [r.id, r.level, r.status]), [["370001", 1, "YELLOW"], ["370002", 2, "ORANGE"], ["370003", 3, "RED"]]);
assert.deepEqual(codes[0].at, [-20, 64]);
assert.equal(codes[0].start, Date.parse("2025-11-12T10:47:42.651Z"));
assert.equal(codes[0].end, now + 600000);
assert.equal(codes[1].end, now + 10000);
assert.deepEqual(await is([imo("370004", "green")]), []);
await assert.rejects(() => is([imo("370001", "red"), imo("370001", "green")]));

// Japanese status and location must agree on both the code and the Japanese
// name. Use the current status even when a previous level was higher.
const jp = volcanoes.find(f => f.id === "volcano-jp");
const site = { code: "506", name_en: "Sakurajima", name_jp: "桜島", latlon: ["31.593", "130.657"] };
const report = (extra = {}) => ({ eventId: "506", reportDatetime: "2025-02-01T10:01:00+09:00", volcanoInfos: [
  { type: "噴火警報・予報（対象市町村等）", items: [{ code: "02" }] },
  { type: "噴火警報・予報（対象火山）", items: [{ name: "レベル３（入山規制）", code: "13", lastCode: "15",
    condition: "引下げ", areas: [{ code: "506", name: "桜島" }], ...extra }] },
] });
const japan = (list, places = [site]) => jp.load(async (url, ttl) => {
  if (url === "https://www.jma.go.jp/bosai/volcano/data/warning.json") return JSON.stringify(list);
  assert.equal(url, "https://www.jma.go.jp/bosai/volcano/const/volcano_list.json");
  assert.equal(ttl, 86400);
  return JSON.stringify(places);
}, now);
const [warning] = await japan([report()]);
assert.equal(warning.title, "Sakurajima · 桜島");
assert.equal(warning.status, "レベル３（入山規制）");
assert.equal(warning.level, 2);
assert.equal(warning.detail, "引下げ");
assert.deepEqual(warning.at, [130.657, 31.593]);
assert.equal(warning.start, Date.parse("2025-02-01T01:01:00Z"));
assert.deepEqual(await japan([]), []);
assert.deepEqual(await japan([report({ code: "11", name: "レベル１（活火山であることに留意）" })]), []);
assert.deepEqual(await japan([report({ condition: "解除" })]), []);
assert.deepEqual(await japan([report({ code: "15" })]), []);
for (const places of [[site, site], [{ ...site, name_jp: "別" }], [{ ...site, code: "507" }], [{ ...site, latlon: ["130", "31"] }]]) {
  await assert.rejects(() => japan([report()], places));
}
await assert.rejects(() => japan([report({ areas: [{ code: "507", name: "桜島" }] })]));
await assert.rejects(() => japan([report(), report()]));
await assert.rejects(() => japan([{ ...report(), volcanoInfos: [] }]));

// An open event needn't be recent. Only merge by the publisher's number.
const episode = (id, number, extra = {}, at = [105, -6]) => point(at, {
  id, title: "Example", date: "2026-12-01T00:00:00Z", closed: null, categories: [{ id: "volcanoes" }],
  sources: [{ id: "SIVolcano", url: "https://volcano.si.edu/volcano.cfm?vn=" + number }], ...extra,
});
const events = await nasa(collection(episode("EONET_1", "123456"), episode("EONET_2", "123456", { date: "2026-12-10T00:00:00Z" }),
  episode("EONET_3", "123457"), episode("EONET_4", "123458", { date: "2026-11-13T10:00:00Z" }),
  episode("EONET_5", "123459", { closed: "2026-12-02T00:00:00Z" }), episode("../path", "123460"),
  episode("EONET_6", "123461", { categories: [] }), episode("EONET_7", "123462", {}, [185, 0]),
  episode("EONET_8", "123463", { date: "2026-12-14T00:00:00Z" }), episode("EONET_9", "123464&extra=foo"),
  episode("EONET_10", "123465", { sources: [{ id: "SIVolcano", url: "https://example.org/volcano.cfm?vn=123465" }] }), null));
assert.deepEqual(events.map(r => r.id), ["123456", "123457"]);
assert.equal(events[0].url, "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_2");
assert.equal(events[0].status, "event");
assert.equal(events[0].end, Date.parse("2027-01-09T00:00:00Z"));
assert.deepEqual(await nasa(collection()), []);
for (const read of [nz, is, nasa]) await assert.rejects(() => read({}));
await assert.rejects(() => nz(collection()));
await assert.rejects(() => is([]));
console.log("GeoNet and JMA levels, Icelandic aviation colours and dated EONET activity OK");

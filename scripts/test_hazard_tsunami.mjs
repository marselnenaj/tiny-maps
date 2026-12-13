// node scripts/test_hazard_tsunami.mjs. Synthetic NOAA messages, no network.
import assert from "node:assert/strict";
import { tsunami, coasts } from "../relay/hazard-tsunami.mjs";

const capUrl = "https://www.tsunami.gov/events/xml/PAAQCAP.xml";
const archive = "https://www.tsunami.gov/events/PAAQ/2025/03/01/demo/4/WEAK51/WEAK51";
const sent = "2025-03-01T04:05:00Z", now = Date.parse(sent) + 60000;
const info = (event, name, action = "NEW") => `<info>
  <event>Tsunami ${event}</event><urgency>Immediate</urgency>
  <expires>2025-03-01T06:05:00-00:00</expires><headline>Coast ${name}</headline>
  <web>${archive.replace("https:", "http:")}.txt</web>
  <parameter><valueName>EventLatLon</valueName><value>54,160 0</value></parameter>
  <parameter><valueName>VTEC</valueName><value>/O.${action}.PAAQ.TS.${event === "Watch" ? "A" : event === "Advisory" ? "Y" : "W"}.0001.000000T0000Z-000000T0000Z/</value></parameter>
  <area><areaDesc>${name}</areaDesc><circle>54,160 0.0</circle></area>
</info>`;
const warning = info("Warning", "A &amp; B");
const cap = (body = warning) => `<?xml version="1.0"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>PAAQ-4-demo</identifier><sender>ntwc@noaa.gov</sender><sent>${sent}</sent>
  <status>Actual</status><msgType>Update</msgType><scope>Public</scope>${body}
</alert>`;
const site = (id, segment, point) => `<site id="${id}"><location><siteSegmentID>${segment}</siteSegmentID>
  <siteName>Bay ${id}</siteName><siteStateName>Alaska</siteStateName>
  <geo:lat>52.3</geo:lat><geo:long>${point}</geo:long></location></site>`;
const tex = `<tsunamiEvent><TWCBulletin><TWCEventID>demo</TWCEventID><WMOID source="PAAQ">WEAK51</WMOID>
  <WMOCenterID>PAAQ</WMOCenterID><bulletinNumber>4</bulletinNumber>
  <testMessage>false</testMessage><bulletinIssueTime>${sent}</bulletinIssueTime>
  <segment id="2"><segmentCategory>Warning</segmentCategory><regionName><![CDATA[A & B]]></regionName></segment>
  </TWCBulletin><tsunamiInformation>
  ${site(1, 0, 174)}${site(2, 1, 175)}${site(3, 2, 181)}${site(4, 2, 179)}${site(5, 2, -179)}
  </tsunamiInformation></tsunamiEvent>`;

const calls = [];
async function load(message, companion = tex, time = now) {
  calls.length = 0;
  return tsunami.load(async url => {
    calls.push(url);
    if (url === capUrl) return message;
    if (!companion) throw new Error("offline");
    return companion;
  }, time);
}

const mixed = cap(info("Cancellation", "X", "CAN") + warning + info("Watch", "C") + info("Advisory", "D"));
const items = await load(mixed);
assert.deepEqual(calls, [capUrl, archive + "TEX.xml"]);
assert.deepEqual(items.map(i => i.status), ["warning", "warning", "watch", "advisory"]);
assert.deepEqual(items.map(i => i.level), [3, 3, 1, 2]);
assert.deepEqual(items.map(i => i.at), [[179, 52.3], [-179, 52.3], undefined, undefined]);
assert.equal(items[0].area, "A & B");
assert.equal(items[0].title, "Bay 4, Alaska");
assert.equal(items[0].url, archive + ".txt");
assert.equal(items[0].group, items[1].group);
assert.equal(new Set(items.map(i => i.id)).size, 4);
assert.equal(new Set(items.map(i => i.group)).size, 3);
assert.equal(items[0].start, now - 60000);
assert.equal(items[0].end, now + 119 * 60000);

for (const message of [cap().replace("Update", "Cancel"), cap().replace("Actual", "Exercise"), cap().replace("Public", "Restricted"),
  cap().replace("Coast", "TEST"), cap().replace("/O.NEW", "/T.NEW"), cap(info("Warning", "C", "CAN")),
  cap(info("Cancellation", "A")), cap(info("Information", "A")), cap().replace("06:05", "04:06"), cap().replace(sent, "2025-03-01T04:07:00Z")]) {
  assert.deepEqual(await load(message), []);
  assert.deepEqual(calls, [capUrl]);
}
for (const mismatch of [null, tex.replace("demo", "other"), tex.replace(sent, "2025-03-01T04:04:59Z"), tex.replace("A & B", "B & C")]) {
  const [unlocated] = await load(cap(), mismatch);
  assert.equal(unlocated.at, undefined);
  assert.equal(unlocated.area, "A & B");
}
for (const mismatch of ["other.test", "www.tsunami.gov.other.test", "www.tsunami.gov/path"]) {
  const [unlocated] = await load(cap().replace("www.tsunami.gov", mismatch));
  assert.equal(unlocated.at, undefined);
  assert.deepEqual(calls, [capUrl]);
}
assert.deepEqual(await load(cap(), tex.replace("false", "true")), []);
await assert.rejects(load("<html>error</html>"), /invalid NTWC CAP/);
console.log("NTWC CAP updates, cancellations and matching coastal sites OK");

const [ptwc] = coasts;
const zone = id => `<geocode><valueName>UGC</valueName><value>${id}</value></geocode>`;
function hawaii(event = "Warning", action = "CON", ids = ["HIZ046", "HIZ047"]) {
  const section = info(event, "Hawaii", action).replace("</area>", ids.map(zone).join("") + "</area>");
  return cap(section).replaceAll("PAAQ", "PHEB").replaceAll("WEAK51", "WEHW40");
}
const area = state_zone => ({ properties: { state_zone }, geometry: {
  type: "Polygon", coordinates: [[[-156.3, 20.8], [-156.4, 20.8], [-156.4, 20.7], [-156.3, 20.8]]],
} });
const nws = (id, wmo, zoneId, changes = {}) => ({ properties: {
  id, status: "Actual", scope: "Public", event: "Tsunami Warning", messageType: "Alert", language: "en-US",
  sent, effective: sent, expires: "2025-03-01T06:05:00Z", areaDesc: zoneId, geocode: { UGC: [zoneId] },
  parameters: { WMOidentifier: [wmo + " PHEB 010405"], VTEC: ["/O.NEW.PHEB.TS.W.0001.000000T0000Z-000000T0000Z/"] },
  ...changes,
} });
const atlas = ["HI046", "HI047", "MP003"].map(area);
async function islands(message, active = [], shapes = atlas) {
  calls.length = 0;
  return ptwc.load(async url => {
    calls.push(url);
    if (url === "https://www.tsunami.gov/events/xml/PHEBCAP.xml") return message;
    if (url === "https://api.weather.gov/alerts/active?event=Tsunami%20Warning,Tsunami%20Advisory,Tsunami%20Watch") {
      if (!active) throw new Error("offline");
      return JSON.stringify({ type: "FeatureCollection", features: active });
    }
    return JSON.stringify({ type: "FeatureCollection", features: shapes });
  }, now);
}
const copy = nws("copy", "WEHW40", "HIZ047"), marianas = nws("north", "WEGM40", "MPZ003");
const both = await islands(hawaii(), [
  copy, marianas, nws("duplicate", "WEGM40", "MPZ003"), nws("other", "WEGM40", "HIZ046"),
  nws("international", "WECA41", "VIZ001"), nws("translation", "WECA50", "PRZ001"),
  nws("invalid", "WEZS40", "ASZ001", { parameters: { WMOidentifier: ["WEZS40 PHEB 010405"] } }),
]);
assert.equal(calls.length, 3);
assert.equal(new URL(calls[2]).hostname, "mapservices.weather.noaa.gov");
assert.equal(new URL(calls[2]).searchParams.get("where"), "state_zone IN ('HI046','HI047','MP003')");
assert.deepEqual(both.map(e => [e.id, e.geometry.coordinates.length]), [["PHEB-4-demo-0", 2], ["north", 1]]);
assert.equal(both[0].url, "https://www.tsunami.gov/events/PHEB/2025/03/01/demo/4/WEHW40/WEHW40.txt");
assert.equal(both[0].area, "Hawaii");
assert.equal(both[0].group, both[0].id);
assert.equal(both[0].at, undefined);
assert.deepEqual(await islands(hawaii("Cancellation", "CAN", []).replace("Coast Hawaii", "FINAL TSUNAMI ADVISORY"), [copy]), []);
assert.equal(calls.length, 2);
for (const message of [cap(), hawaii().replace("Actual", "Test"), hawaii().replace("Update", "Cancel"),
  hawaii("Information"), hawaii("Warning", "CAN"), hawaii().replace(".TS.W.", ".TS.A."),
  hawaii().replaceAll("WEHW40", "WEPA40"), hawaii().replace("www.tsunami.gov", "elsewhere.example")]) {
  assert.deepEqual(await islands(message), []);
  assert.equal(calls.length, 2);
}
for (const ids of [[], ["HIZ046", "HIZ999"], ["HIZ046", "GUZ009"], ["HIZ046'"]]) {
  const [unlocated] = await islands(hawaii("Warning", "NEW", ids));
  assert.equal(unlocated.geometry, undefined);
  assert.equal(unlocated.at, undefined);
}
assert.equal((await islands(hawaii(), null)).length, 1);
await assert.rejects(islands(hawaii("Information"), null), /unavailable/);
await assert.rejects(islands("<html>error</html>"), /invalid PTWC CAP/);
console.log("PTWC island products, NWS supplement, zone matching and cancellations OK");

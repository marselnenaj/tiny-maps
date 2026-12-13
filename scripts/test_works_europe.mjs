// Run with node scripts/test_works_europe.mjs. No upstream requests.
import assert from "node:assert/strict";
import { feeds, datex } from "../relay/works-europe.mjs";

const now = Date.parse("2026-03-19T12:00Z");
const parse = (id, value) => feeds.find(f => f.id === id).parse(typeof value === "string" ? value : JSON.stringify(value), now);

const xml = '<com:publicationTime>2026-03-19T12:00:00Z</com:publicationTime>' +
  '<sit:situationRecord xsi:type="sit:MaintenanceWorks"><sit:validityStatus>active</sit:validityStatus>' +
  '<sit:overallStartTime>2026-03-19T11:00:00Z</sit:overallStartTime><loc:roadName>N-400</loc:roadName>' +
  '<loc:pointCoordinates><loc:latitude>39.9</loc:latitude><loc:longitude>-3.6</loc:longitude></loc:pointCoordinates>' +
  '<sit:roadMaintenanceType>roadworks</sit:roadMaintenanceType></sit:situationRecord>';
const extra = part => xml.replace("</sit:situationRecord>", part + "</sit:situationRecord>");
const [dgt] = parse("es-dgt", xml);
assert.deepEqual(dgt, { road: "N-400", detail: "roadworks", start: now - 3600000, end: null, lon: -3.6, lat: 39.9 });
for (const ignored of [
  xml.replace("active", "suspended"), xml.replace("MaintenanceWorks", "ReroutingManagement"),
  xml.replace("11:00", "12:01"), xml.replace("roadworks", "snowploughsInUse"), xml.replace("39.9", "39.9oops"),
  extra("<operatorActionStatus>planned</operatorActionStatus>"),
  extra("<overallEndTime>2026-03-19T12:00:00Z</overallEndTime>"),
  extra("<exceptionPeriod></exceptionPeriod>"), extra("<recurringDayWeekMonthPeriod/>"),
  extra("<validPeriod><startOfPeriod>2026-03-20T11:00:00Z</startOfPeriod></validPeriod>"),
]) assert.deepEqual(datex(ignored, now), []);
assert.deepEqual(datex(xml, now + 3 * 3600000), []);
const period = extra("<validPeriod><startOfPeriod>2026-03-19T11:45:00Z</startOfPeriod><endOfPeriod>2026-03-19T12:30:00Z</endOfPeriod></validPeriod>");
assert.equal(parse("lu-pch", period)[0].end, now + 1800000);
const line = xml.replace(/<loc:pointCoordinates>.*<\/loc:pointCoordinates>/,
  '<gmlLineString srsName="WGS 84"><posList>52 6 52.1 6.1</posList></gmlLineString>');
const lane = line.replace("MaintenanceWorks", "RoadOrCarriagewayOrLaneManagement");
assert.equal(parse("nl-ndw", lane).length, 0);
assert.equal(parse("nl-ndw", lane.replace("</sit:situationRecord>", "<causeType>roadMaintenance</causeType></sit:situationRecord>"))[0].lon, 6);
const projected = line.replace("WGS 84", "EPSG:31370").replace("52 6", "130857.76 191513.38");
assert.equal(datex(projected, now).length, 0);
const [fl] = parse("be-flanders", projected);
assert.ok(Math.abs(fl.lon - 4.09586) < 0.00005 && Math.abs(fl.lat - 51.03349) < 0.00005);

const gml = "<gml:featureMember><gml:coordinates>2,41</gml:coordinates><cite:descripcio_tipus>Obres</cite:descripcio_tipus>" +
  "<cite:data>Thu, 19 Mar 2026 11:17:00 GMT</cite:data><cite:carretera>C-60</cite:carretera></gml:featureMember>";
assert.equal(parse("es-sct", gml)[0].start, null);
assert.equal(parse("es-sct", gml.replace("19 Mar", "18 Mar")).length, 0);
assert.equal(parse("es-sct", gml.replace("Obres", "Accident")).length, 0);

const start = "2026-03-19T12:55:00", end = "2026-03-19T13:05:00";
const city = p => ({ features: [{ geometry: { type: "Point", coordinates: [4.3, 50.8] }, properties: p }] });
const event = { start_time: start, end_time: end, last_layer_update: start, datex_codes: "RWK", is_active: true };
assert.equal(parse("be-brussels", city(event))[0].start, now - 300000);
assert.equal(parse("be-brussels", city({ ...event, is_active: false })).length, 0);
const site = { effectivestartdate: start, effectiveenddate: end, status: "In corso", trafficchangesmeasure: "Chiusura" };
assert.equal(parse("it-bologna", city(site)).length, 1);
assert.equal(parse("it-bologna", city({ ...site, effectiveenddate: start })).length, 0);

const prague = { start, end, lon: 14.4, lat: 50.1, subject: "CONSTRUCTION", state: "ACTIVE", approved: true, hidden: false, responsible_email: "private" };
const accepted = parse("cz-prague", { data: [prague, { ...prague, state: "PLANNED" }] });
assert.equal(accepted.length, 1);
const [cz] = accepted;
assert.equal(cz.end, now + 300000);
assert.ok(!JSON.stringify(cz).includes("private"));
const lt = { type: "CONSTRUCTION", location: { polyline: "56.2 23.8 56.3 23.9" }, description: "private", startTime: start + "+01:00", endTime: end + "+01:00" };
const works = parse("lt-via", [lt, { ...lt, type: "HAZARD" }, { ...lt, schedule: "Sunday" }]);
assert.equal(works.length, 1);
assert.equal(works[0].lon, 23.8);
assert.ok(!JSON.stringify(works).includes("private"));
const disruption = (name, data_od) => ({
  properties: { name, data_od, data_do: "2026-03-20", lokalizacja: "ul. Główna" },
  geometry: { type: "MultiPoint", coordinates: [[16.9, 52.4]] },
});
const pl = parse("pl-poznan", { features: [
  disruption("Remont", "2026-03-19"), disruption("Budowa", "2026-03-20"), disruption("Maraton", "2026-03-18"),
] });
assert.equal(pl.length, 1);
assert.equal(pl[0].end, Date.parse("2026-03-20T23:00:00Z"));
console.log("European roadworks fixtures passed.");

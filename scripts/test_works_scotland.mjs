// node scripts/test_works_scotland.mjs
import assert from "node:assert/strict";
import { limitedBody } from "../relay/works.mjs";
import { scotland } from "../relay/works-scotland.mjs";

const now = Date.parse("2026-12-13T10:00:00Z");
const url = "https://srwrexport.blob.core.windows.net/prod-disruptions-export/SRWRDisruptionsExport20261213.zip";
const csv = "Category,ActivityStatus,ActualStartDateTimeUTC,EndDateTimeUTC,Street,Description,Longitude,Latitude,TrafficManagement\r\n";
const row = 'Major,In Progress,2026-12-12T12:00Z,2026-12-13T11:00Z,"Bridge, West","Repairs at ""A""",-3.2,55.8,Lane closure';
const text = csv + [row, row.replace("Major", "Event"), row.replace("Progress", "Planning"), row.replace("11:00", "10:00"),
  row.replace("2026-12-12", "2026-12-13"), row.replace("2026-12-12T12:00Z", "")].join("\r\n");

// A local file header with the same layout as the register.
async function member(name, content) {
  const gzip = new Blob([content]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(gzip).arrayBuffer());
  const header = new Uint8Array(30), view = new DataView(header.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(8, 8, true);
  header.set(bytes.slice(-8, -4), 14);
  view.setUint32(18, bytes.length - 18, true);
  header.set(bytes.slice(-4), 22);
  view.setUint16(26, name.length, true);
  return new Uint8Array(await new Blob([header, name, bytes.slice(10, -8)]).arrayBuffer());
}

const completed = await member("CompletedActivities.csv", text);
const active = await member("CurrentActivities.csv", text);
function read(file, location = url) {
  return scotland.download(async (target, options) => {
    if (target === scotland.url) {
      assert.equal(options.redirect, "manual");
      return new Response(null, { status: 302, headers: { location } });
    }
    assert.equal(target, url);
    assert.equal(options.redirect, "error");
    return new Response(file);
  }, now, limitedBody);
}

const result = await read(new Blob([completed, active]));
assert.deepEqual(scotland.parse(result, now), [{ road: "Bridge, West", detail: 'Lane closure · Repairs at "A"',
  lon: -3.2, lat: 55.8, start: Date.parse("2026-12-12T12:00Z"), end: now + 3600000 }]);
for (const link of [url.replace("srwrexport", "other"), url.replace("https", "http"), url.replace("20261213", "20261210"),
  url.replace("20261213", "20261215"), url.replace(".zip", ".exe")]) {
  await assert.rejects(read(active, link), /Invalid register link/);
}
await assert.rejects(read(completed));
await assert.rejects(read(active.slice(0, -1)));
const tooLarge = active.slice();
new DataView(tooLarge.buffer).setUint32(22, 33 << 20, true);
await assert.rejects(read(tooLarge));
const badCrc = active.slice();
badCrc[14] ^= 1;
await assert.rejects(read(badCrc));
console.log("Scottish roadworks OK");

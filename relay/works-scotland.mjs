// The Scottish register publishes a daily ZIP of current, completed and potential bus disruptions.
// Read just CurrentActivities.csv. No temporary file or URL goes to the map.
import { csv } from "./works-csv.mjs";
import { localTime } from "./works-time.mjs";

const url = "https://downloads.srwr.scot/disruptions-export/api/v1/daily/";
const fileHost = "srwrexport.blob.core.windows.net";
const limit = 32 << 20;

// Decode one line at a time. A single UTF-16 copy of the full CSV would cost almost 50 MB.
function* lines(bytes) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let p = 0; p < bytes.length;) {
    let end = bytes.indexOf(10, p);
    if (end < 0) end = bytes.length;
    yield decoder.decode(bytes.subarray(p, bytes[end - 1] === 13 ? end - 1 : end));
    p = end + 1;
  }
}

// The archive has sizes and CRCs in each local header. ZIP and gzip both use raw DEFLATE.
// A gzip header and the member's CRC32 and size let DecompressionStream check integrity too.
async function activities(buffer, limitedBody) {
  const view = new DataView(buffer);
  const bytes = (at, n) => new Uint8Array(buffer, at, n);
  for (let p = 0; p + 30 <= buffer.byteLength && view.getUint32(p, true) === 0x04034b50;) {
    const flags = view.getUint16(p + 6, true), size = view.getUint32(p + 18, true);
    const nameSize = view.getUint16(p + 26, true), data = p + 30 + nameSize + view.getUint16(p + 28, true);
    if ((flags & 9) || data + size > buffer.byteLength) break;
    if (new TextDecoder().decode(bytes(p + 30, nameSize)) === "CurrentActivities.csv") {
      const length = view.getUint32(p + 22, true);
      if (view.getUint16(p + 8, true) !== 8 || !length || length > limit) break;
      const header = new Uint8Array([31, 139, 8, 0, 0, 0, 0, 0, 0, 255]);
      const gzip = new Blob([header, bytes(data, size), bytes(p + 14, 4), bytes(p + 22, 4)]);
      const raw = await limitedBody(gzip.stream().pipeThrough(new DecompressionStream("gzip")), length);
      if (raw.byteLength !== length) break;
      return lines(new Uint8Array(raw));
    }
    p = data + size;
  }
  throw new Error("Missing or invalid register");
}

async function download(ask, now, limitedBody) {
  const signal = AbortSignal.timeout(12000);
  const response = await ask(url, { signal, redirect: "manual" });
  await response.body?.cancel();
  if (response.status !== 302) throw new Error("No register");
  // Only accept the publisher's dated export. Yesterday's is still current until the overnight run.
  let link;
  try { link = new URL(response.headers.get("location")); } catch { throw new Error("Invalid register link"); }
  const m = /^\/prod-disruptions-export\/SRWRDisruptionsExport(\d{4})(\d\d)(\d\d)\.zip$/.exec(link.pathname);
  const day = m && localTime(m[1] + "-" + m[2] + "-" + m[3], "UTC");
  if (!day || day > now || now - day > 36 * 3600000 || link.origin !== "https://" + fileHost
    || link.username || link.password || link.hash) throw new Error("Invalid register link");
  const file = await ask(link.href, { signal, redirect: "error" });
  if (!file.ok) { await file.body?.cancel(); throw new Error("No register file"); }
  return activities(await file.arrayBuffer(), limitedBody);
}

const categories = new Set(["Major", "Standard", "Urgent", "Emergency", "Minor With Excavation", "Minor Without Excavation",
  "Minor Mobile and Short Duration", "Remedial Other", "Remedial Dangerous", "Diversionary Works"]);

function parse(records, now) {
  const out = [];
  for (const get of csv(records)) {
    if (!["In Progress", "Commenced"].includes(get("ActivityStatus")) || !categories.has(get("Category"))) continue;
    const start = localTime(get("ActualStartDateTimeUTC"), "UTC"), end = localTime(get("EndDateTimeUTC"), "UTC");
    if (start == null || start > now || end == null || end <= now) continue;
    const lon = +get("Longitude"), lat = +get("Latitude"), road = get("Street");
    if (!(lon < 0 && lat > 0) || !road) continue;
    const detail = [get("TrafficManagement"), get("Description")].filter(Boolean).join(" · ");
    out.push({ lon, lat, road, detail, start, end });
  }
  return out;
}

export const scotland = {
  id: "gb-sct", name: "Scottish Road Works Register", box: [-8.7, 54.55, -0.5, 61], zone: "Europe/London",
  href: "https://roadworks.scot/opendata", license: "Open Government Licence v3.0",
  licenseUrl: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
  credit: "Contains public sector information licensed under the Open Government Licence v3.0.",
  url, fileHost, ttl: 3600, download, parse,
};

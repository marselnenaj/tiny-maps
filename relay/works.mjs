// Public works, one answer per published region for everyone. Only the relay knows the
// upstream URLs. See docs/roadworks.md for coverage and the rules of the individual feeds.
import { feeds as west } from "./works-west.mjs";
import { feeds as europe } from "./works-europe.mjs";
import { feeds as north } from "./works-north.mjs";
import { feeds as world } from "./works-world.mjs";

export const feeds = [...west, ...europe, ...north, ...world];
export const hosts = [...new Set(feeds.flatMap(f => [f.url && new URL(f.url).hostname, f.fileHost]).filter(Boolean))].sort();

// A Content-Length, where present, may refer to a much smaller compressed body.
export async function limitedBody(stream, limit) {
  const chunks = [];
  let length = 0;
  if (stream) for await (const chunk of stream) {
    length += chunk.byteLength;
    if (length > limit) throw new RangeError("response too large");
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes.buffer;
}

async function download(feed, ask) {
  const response = await ask(feed.url, {
    headers: feed.headers || {}, redirect: "error", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) { await response.body?.cancel(); throw new Error("no feed"); }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 31 || bytes[1] !== 139) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new TextDecoder().decode(await limitedBody(stream, 32 << 20));
}

function clean(value, max) {
  if (typeof value !== "string") return "";
  const s = value.replace(/<[^<>]{1,250}>/g, " ").replace(/\S+@\S+\.\S+/g, " ").replace(/[\x96\x97]/g, "–").replace(/[\s\x00-\x1f\x7f-\x9f]+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : s;
}
function current(rows, [w, s, e, n], now) {
  const items = [], seen = new Set();
  for (const row of rows) {
    const { lon, lat, start = null, end = null } = row;
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < w || lon > e || lat < s || lat > n) continue;
    if (start != null && (!Number.isFinite(start) || start > now)) continue;
    if (end != null && (!Number.isFinite(end) || end <= now)) continue;
    // Some reports use 2999 or 3099 for "until further notice". Such dates alone
    // are no evidence that a site is still active, and aren't a meaningful duration.
    if (start != null && end != null && end - start >= 100 * 365.25 * 86400000) continue;
    const road = clean(row.road, 160), detail = clean(row.detail, 500);
    if (!road && !detail) continue;
    const at = [+lon.toFixed(5), +lat.toFixed(5)];
    const key = [at, road, detail, start, end].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ at, road, detail, start, end });
  }
  return items;
}

const json = (body, seconds) => Response.json(body, { headers: { "Cache-Control": "public, max-age=" + seconds } });
const unavailable = () => new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });

export function roadworks(ask, cache, { sources = feeds, clock = Date.now, log = () => {} } = {}) {
  const byId = new Map(sources.map(f => [f.id, f]));
  const index = sources.map(({ id, box, name, href, license, licenseUrl, credit, zone }) =>
    ({ id, box, name, href, license, licenseUrl, credit, zone }));
  const pending = new Map(), paused = new Map();
  const metadata = new Map(index.map(f => [f.id, f]));
  let downloads = 0;

  async function load(feed, shared) {
    const { id, ttl = 300 } = feed;
    const key = new Request("https://cache.local/roadworks/" + id);
    const hit = await cache.match(key);
    if (hit) return hit.json();
    // Cap concurrent downloads across providers too, without turning away a cache hit.
    if (downloads >= 4) return null;
    downloads++;
    try {
      // Vienna and the Austrian motorways also serve the route. Reuse those caches.
      let raw, updated;
      if (feed.url) {
        raw = feed.download ? await feed.download(ask, clock(), limitedBody) : await download(feed, ask);
        updated = clock();
      } else {
        const res = await shared[id]();
        if (!res.ok) throw new Error("no traffic feed");
        updated = Date.parse(res.headers.get("Date")) || clock();
        raw = await res.json();
      }
      const items = current(feed.parse(raw, clock()), feed.box, clock());
      const data = { updated, expires: updated + ttl * 1000, items };
      await cache.put(key, json(data, Math.max(0, Math.floor((data.expires - clock()) / 1000))));
      return data;
    } finally { downloads--; }
  }

  return async (url, shared = {}) => {
    const params = url.searchParams;
    if (!params.size) return json(index, 3600);
    const id = params.get("region"), feed = byId.get(id);
    if (params.size !== 1 || !feed) return new Response(null, { status: 400 });
    if (paused.get(id) > clock()) return unavailable();
    if (!pending.has(id)) {
      pending.set(id, load(feed, shared).catch(e => {
        log("roadworks " + id + " failed: " + (e?.name || "error"));
        paused.set(id, clock() + 30000);
        return null;
      }).finally(() => pending.delete(id)));
    }
    const data = await pending.get(id);
    if (!data) return unavailable();
    const now = clock();
    // Don't extend the life of a cache hit on another cache in front of this one.
    const items = data.items.filter(i => i.end == null || i.end > now);
    const until = items.reduce((t, i) => Math.min(t, i.end ?? t), data.expires);
    const source = metadata.get(id);
    return json({ source, updated: data.updated, expires: data.expires, items }, Math.max(0, Math.min(60, Math.floor((until - now) / 1000))));
  };
}

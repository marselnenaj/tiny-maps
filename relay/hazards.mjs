// One answer per feed, shared across every map. All upstream URLs are built by
// the readers here. Neither a view of the map nor a visitor's headers enter them.
import { earthquake, volcano, landslide } from "./hazard-usgs.mjs";
import { tsunami, coasts } from "./hazard-tsunami.mjs";
import { avalanche } from "./hazard-avalanche.mjs";
import { landslideNo } from "./hazard-landslide.mjs";
import { alps } from "./hazard-alps.mjs";
import { slides, hkSlide, hkTsunami } from "./hazard-reports.mjs";
import { volcanoes } from "./hazard-volcano.mjs";
import { ash } from "./hazard-ash.mjs";

export const feeds = [earthquake, volcano, ...volcanoes, ash, tsunami, ...coasts, hkTsunami,
  avalanche, ...alps, landslide, landslideNo, slides, hkSlide];
export const hazardHosts = [...new Set(feeds.flatMap(f => f.hosts))];

// A handle for the area, never a reported location. The bounding-box centre
// could be outside a winding valley or in a hole. Try three cuts, keep the
// middle of the widest interior stretch. Skip ambiguous date-line crossings.
export function insideArea(g) {
  let best = 0, at;
  for (const rings of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
    let north = -90, south = 90, west = 180, east = -180;
    for (const [x, y] of rings[0]) {
      north = Math.max(north, y); south = Math.min(south, y);
      east = Math.max(east, x); west = Math.min(west, x);
    }
    if (east - west > 180) continue;
    for (const f of [.5, .25, .75]) {
      const y = south + (north - south) * f, xs = [];
      for (const ring of rings) for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1], [c, d] = ring[i];
        if ((b > y) !== (d > y)) xs.push(a + (y - b) * (c - a) / (d - b));
      }
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i += 2) {
        const w = xs[i] - xs[i - 1];
        if (w > best) { best = w; at = [xs[i - 1] + w / 2, y]; }
      }
    }
  }
  return at;
}

export function hazards(ask, cache, log = () => {}, clock = Date.now) {
  const running = new Map(), retry = new Map(), shared = new Map(), mem = new Map();
  async function read(feed) {
    const { id, hosts, name, href, credit, license, licenseUrl, ttl } = feed;
    const key = new Request("https://cache.local/hazards/v1/" + id);
    const hot = mem.get(id);
    if (hot && hot.data.expires > clock()) return hot;
    const cached = await cache.match(key);
    if (cached) {
      const data = await cached.json();
      if (data.expires > clock()) {
        const entry = { data, body: JSON.stringify(data) };
        mem.set(id, entry);
        return entry;
      }
    }
    const now = clock();
    let updated = now, expires = now + ttl * 1000;
    const signal = AbortSignal.timeout(feed.timeout || 12000);
    async function request(url) {
      const res = await ask(url, { redirect: "error", signal });
      if (res.status === 204 && feed.empty204) return null;
      if (res.status !== 200) { await res.body?.cancel(); throw new Error("feed unavailable"); }
      return res.text();
    }
    // Only fixed resources opt in: a volcano list, immutable CAP notices, and a summary used by
    // two feeds. A second reader cannot stretch the first reader's TTL.
    async function get(input, seconds) {
      signal.throwIfAborted();
      const url = new URL(input);
      if (url.protocol !== "https:" || url.username || url.password || !hosts.includes(url.host)) throw new TypeError("invalid feed URL");
      if (!seconds) return request(url.href);
      // Evict expired entries and enforce a hard cap so timestamped CAP notice IDs never leak memory indefinitely.
      if (shared.size > 64) {
        for (const [k, v] of shared) if (v.until <= now) shared.delete(k);
        while (shared.size >= 256) shared.delete(shared.keys().next().value);
      }
      let part = shared.get(url.href);
      if (!part || part.until <= now) {
        const p = request(url.href).catch(e => { if (shared.get(url.href)?.text === p) shared.delete(url.href); throw e; });
        part = { since: now, until: now + seconds * 1000, text: p };
        shared.set(url.href, part);
      }
      if (seconds === ttl) updated = part.since;
      expires = Math.min(expires, part.until);
      return part.text;
    }
    const events = await feed.load(get, now);
    for (const e of events) {
      if (e.geometry && !e.at) e.at = insideArea(e.geometry);
      // Check for a new forecast when a period ends, even between polls.
      if (e.danger) expires = Math.min(expires, e.end);
    }
    const data = { id, updated, expires, source: { name, href, credit, license, licenseUrl }, events };
    const body = JSON.stringify(data);
    const entry = { data, body };
    const seconds = Math.floor((expires - clock()) / 1000);
    if (seconds > 0) {
      mem.set(id, entry);
      await cache.put(key, new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + seconds } }));
    }
    return entry;
  }
  return async url => {
    const feed = feeds.find(f => f.id === url.searchParams.get("feed"));
    const fail = status => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
    if (!feed || url.searchParams.size !== 1) return fail(400);
    const { id } = feed;
    if (retry.get(id) > clock()) return fail(503);
    if (!running.has(id)) running.set(id, read(feed).catch(() => {
      log("hazard feed unavailable: " + id);
      retry.set(id, clock() + 60000);
      return null;
    }).finally(() => running.delete(id)));
    const entry = await running.get(id), now = clock();
    if (!entry || now >= entry.data.expires) return fail(503);
    const { data, body } = entry;
    let until = Math.min(now + 60000, data.expires);
    const events = data.events.filter(e => e.start <= now && now < e.end);
    for (const e of events) until = Math.min(until, e.end);
    const headers = { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + Math.floor((until - now) / 1000) };
    return new Response(events.length === data.events.length ? body : JSON.stringify({ ...data, events }), { headers });
  };
}

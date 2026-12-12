// Worldwide live public transit vehicles overlay backed by site/gtfs-global.mjs (/vehicles?bbox=...&limit=...).
// Active on the world map outside Austria & outside local high-detail rail-snapped cities (FEEDS) at zoom >= 13.5.
// Polls politely every 15 s only while visible and smoothly eases vehicle positions between polls.

import { vehiclesInBbox, modeColour, modeKind, GTFS_CREDIT } from "./gtfs-global.mjs";

const SRC = "world-gtfs-veh";
const L_DOT = "wveh-dot";
const L_LBL = "wveh-lbl";
const MIN_Z = 13.5;
const POLL_MS = 15000;

export function startWorldVehicles(map, { active, onTap } = {}) {
  let running = false;
  let pollTimer = 0;
  let moveTimer = 0;
  let raf = 0;
  let ac = null;
  let lastFrame = 0;
  const items = new Map(); // id -> { id, p0, p1, t0, dur, bearing, status, props }

  const empty = { type: "FeatureCollection", features: [] };

  function ensureLayers() {
    if (map.getSource(SRC)) return;
    map.addSource(SRC, { type: "geojson", data: empty });
    const before = map.getStyle()?.layers?.find((l) => /^(pois-|flughafen-w)/.test(l.id))?.id;
    map.addLayer({
      id: L_DOT, type: "circle", source: SRC, minzoom: MIN_Z,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 13.5, 7, 16, 11],
        "circle-color": ["get", "colour"],
        "circle-stroke-color": "#FFFFFF",
        "circle-stroke-width": 1.8,
        "circle-opacity": ["case", ["get", "realtime"], 1, 0.82],
      },
    }, before);
    map.addLayer({
      id: L_LBL, type: "symbol", source: SRC, minzoom: 14,
      layout: {
        "text-field": ["get", "line"],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 14, 9, 16.5, 11],
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: { "text-color": "#FFFFFF" },
    }, before);
    map.on("mouseenter", L_DOT, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", L_DOT, () => { map.getCanvas().style.cursor = ""; });
    map.on("click", L_DOT, (e) => {
      const id = e.features?.[0]?.properties?.id;
      const it = id ? items.get(id) : null;
      if (it) onTap?.(it);
    });
  }

  function setVis(v) {
    const val = v ? "visible" : "none";
    for (const id of [L_DOT, L_LBL]) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", val);
  }

  function posAt(it, now) {
    const u = Math.min(1, Math.max(0, (now - it.t0) / it.dur));
    // Smooth ease-out interpolation from previous coordinate to new coordinate
    const e = 1 - (1 - u) * (1 - u);
    let lng = it.p0[0] + (it.p1[0] - it.p0[0]) * e;
    let lat = it.p0[1] + (it.p1[1] - it.p0[1]) * e;
    // Gentle capped dead-reckoning while IN_TRANSIT after ease completes
    if (u >= 1 && it.status === "IN_TRANSIT" && Number.isFinite(it.bearing)) {
      const dt = Math.min(12, (now - (it.t0 + it.dur)) / 1000);
      const speed = it.mode === "SUBWAY" || it.mode === "SUBURBAN" || it.mode === "RAIL" ? 7 : it.mode === "TRAM" ? 4.5 : 3.8;
      const distM = Math.min(55, dt * speed);
      const rad = (it.bearing * Math.PI) / 180;
      lat += (Math.cos(rad) * distM) / 110540;
      lng += (Math.sin(rad) * distM) / (111320 * Math.cos((lat * Math.PI) / 180));
    }
    return [lng, lat];
  }

  function pushFrame(now) {
    if (!running || !items.size) return;
    const feats = [];
    for (const it of items.values()) {
      const p = posAt(it, now);
      it.cur = p;
      feats.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: p },
        properties: {
          id: it.id,
          line: it.line,
          colour: it.colour,
          realtime: it.realtime,
        },
      });
    }
    map.getSource(SRC)?.setData({ type: "FeatureCollection", features: feats });
  }

  function tick(now) {
    raf = 0;
    if (!running || document.hidden || !items.size) return;
    // 10 Hz smooth GeoJSON updates: ultra-smooth glide with tiny CPU footprint
    if (now - lastFrame >= 100) {
      lastFrame = now;
      pushFrame(now);
    }
    raf = requestAnimationFrame(tick);
  }

  async function poll() {
    if (!running || document.hidden || !active?.()) { stop(); return; }
    const z = map.getZoom();
    if (z < MIN_Z) { setVis(false); return; }
    ensureLayers();
    setVis(true);

    const b = map.getBounds();
    const limit = innerWidth <= 640 ? 55 : 95;
    ac?.abort();
    ac = new AbortController();
    const fc = await vehiclesInBbox([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], { limit, signal: ac.signal });
    if (!running || !fc || ac.signal.aborted) return;

    const now = performance.now();
    const nextIds = new Set();
    for (const f of fc.features) {
      const c = f.geometry?.coordinates;
      const p = f.properties || {};
      if (!Array.isArray(c) || c.length < 2) continue;
      const id = String(f.id || p.tripId || `${p.line}:${c[0].toFixed(4)}:${c[1].toFixed(4)}`);
      nextIds.add(id);
      const prev = items.get(id);
      const line = String(p.line || "").slice(0, 6);
      const colour = modeColour(p.vehicleType || p.mode, p.color);
      const kind = modeKind(p.vehicleType || p.mode, p.category);
      items.set(id, {
        id,
        p0: prev?.cur || c,
        p1: c,
        cur: prev?.cur || c,
        t0: now,
        dur: prev ? 1400 : 1,
        bearing: Number(p.bearing),
        status: p.status || "IN_TRANSIT",
        mode: String(p.vehicleType || p.mode || "").toUpperCase(),
        line,
        kind,
        colour,
        realtime: !!p.realtime,
        delay: Number.isFinite(p.delay) ? Math.round(p.delay) : 0,
        from: p.fromStationName || "",
        to: p.toStationName || "",
        source: GTFS_CREDIT,
      });
    }
    for (const k of items.keys()) if (!nextIds.has(k)) items.delete(k);
    pushFrame(now);
    if (items.size && !raf) raf = requestAnimationFrame(tick);
  }

  function start() {
    if (running) return;
    running = true;
    ensureLayers();
    setVis(true);
    poll();
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (running && !document.hidden) poll(); }, POLL_MS);
  }

  function stop() {
    if (!running) return;
    running = false;
    clearInterval(pollTimer); pollTimer = 0;
    clearTimeout(moveTimer); moveTimer = 0;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    ac?.abort();
    items.clear();
    setVis(false);
    map.getSource(SRC)?.setData(empty);
  }

  function sync() {
    const want = !!active?.() && map.getZoom() >= MIN_Z;
    if (want && !running) start();
    else if (!want && running) stop();
    else if (want && running) {
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => poll(), 450);
    }
  }

  map.on("moveend", sync);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && running) { poll(); if (!raf && items.size) raf = requestAnimationFrame(tick); }
  });

  return {
    sync,
    stop,
    get on() { return running; },
    hit(point) {
      if (!running || !map.getLayer(L_DOT)) return null;
      const box = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
      const f = map.queryRenderedFeatures(box, { layers: [L_DOT] })[0];
      return f ? items.get(f.properties.id) || null : null;
    },
  };
}

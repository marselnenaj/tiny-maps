// Worldwide live micromobility layer (bikes, e-bikes, e-scooters, mopeds) backed by site/gtfs-global.mjs.
// Lazy-loaded when toggled on in the Layers menu; fetches on-demand at zoom >= 14.2 with polite debouncing,
// AbortController cancellation, and zero duplicate docked vehicles.

import { rentalsNear, GTFS_CREDIT } from "./gtfs-global.mjs";

const SRC = "gtfs-rentals";
const L_FREE = "rentals-free";
const L_STN = "rentals-stations";
const L_CNT = "rentals-count";
const MIN_Z = 14.2;

export function startRentals(map, { onPick, tr = (s) => s } = {}) {
  let enabled = false;
  let timer = 0;
  let refreshTimer = 0;
  let ac = null;
  const byId = new Map();
  let lastKey = "";

  const empty = { type: "FeatureCollection", features: [] };

  function ensureLayers() {
    if (map.getSource(SRC)) return;
    map.addSource(SRC, { type: "geojson", data: empty });
    const before = map.getLayer("sel-ring") ? "sel-ring" : map.getLayer("player-shadow") ? "player-shadow" : undefined;
    // Free-floating scooters / bikes / mopeds
    map.addLayer({
      id: L_FREE, type: "circle", source: SRC, minzoom: MIN_Z,
      filter: ["==", ["get", "kind"], "vehicle"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 14.2, 4, 17, 6.5],
        "circle-color": ["match", ["get", "ff"],
          "SCOOTER_STANDING", "#8B5CF6",
          "MOPED", "#F59E0B",
          "#10B981"],
        "circle-stroke-color": "#FFFFFF",
        "circle-stroke-width": 1.6,
      },
    }, before);
    // Rental stations with live availability badge (only stations with available vehicles)
    map.addLayer({
      id: L_STN, type: "circle", source: SRC, minzoom: MIN_Z,
      filter: ["==", ["get", "kind"], "station"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 14.2, 8.5, 17, 11.5],
        "circle-color": ["case",
          ["<=", ["get", "count"], 2], "#D97706",
          ["==", ["get", "ff"], "SCOOTER_STANDING"], "#7C3AED",
          "#16A34A"],
        "circle-stroke-color": "#FFFFFF",
        "circle-stroke-width": 1.8,
      },
    }, before);
    map.addLayer({
      id: L_CNT, type: "symbol", source: SRC, minzoom: MIN_Z,
      filter: ["==", ["get", "kind"], "station"],
      layout: {
        "text-field": ["to-string", ["get", "count"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 14.2, 9.5, 17, 11],
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: { "text-color": "#FFFFFF" },
    }, before);

    for (const id of [L_STN, L_FREE]) {
      map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; });
      map.on("click", id, (e) => {
        const fid = e.features?.[0]?.properties?.id;
        const item = fid ? byId.get(fid) : null;
        if (item) onPick?.(item);
      });
    }
  }

  function setVis(v) {
    const val = v ? "visible" : "none";
    for (const id of [L_FREE, L_STN, L_CNT]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", val);
    }
  }

  async function load(force = false) {
    if (!enabled || document.hidden || map.getZoom() < MIN_Z) return;
    ensureLayers();
    setVis(true);
    const c = map.getCenter();
    const b = map.getBounds();
    const spanM = Math.hypot((b.getEast() - b.getWest()) * 111320 * Math.cos(c.lat * Math.PI / 180), (b.getNorth() - b.getSouth()) * 110540);
    const radius = Math.min(1800, Math.max(400, Math.round(spanM * 0.45)));
    const key = `${c.lat.toFixed(3)},${c.lng.toFixed(3)},${Math.round(radius / 200)}`;
    if (!force && key === lastKey && byId.size) return;
    lastKey = key;

    ac?.abort();
    ac = new AbortController();
    const data = await rentalsNear(c.lat, c.lng, { radius, signal: ac.signal });
    if (!enabled || !data || ac.signal.aborted) return;

    byId.clear();
    const feats = [];
    // Keep only stations with available vehicles, highest count first, and thin tightly stacked drop-off corrals
    const avail = data.stations.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
    const minDeg = map.getZoom() >= 16.5 ? 0.00012 : 0.00045;
    const kept = [];
    for (const s of avail) {
      if (kept.length >= 90) break;
      if (kept.some((o) => Math.abs(o.pos[0] - s.pos[0]) < minDeg * 1.4 && Math.abs(o.pos[1] - s.pos[1]) < minDeg)) continue;
      kept.push(s);
    }
    // Draw smaller stations first so busy hubs sit cleanly on top
    for (const s of kept.reverse()) {
      const k = "s:" + s.id;
      byId.set(k, s);
      feats.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: s.pos },
        properties: { id: k, kind: "station", count: s.count, ff: s.formFactor, name: s.name, provider: s.provider },
      });
    }
    // Cap free-floating markers to keep the map uncluttered
    for (const v of data.freeVehicles.slice(0, 80)) {
      const k = "v:" + v.id;
      byId.set(k, v);
      feats.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: v.pos },
        properties: { id: k, kind: "vehicle", count: 1, ff: v.formFactor, name: v.name, provider: v.provider },
      });
    }
    map.getSource(SRC)?.setData({ type: "FeatureCollection", features: feats });
  }

  const schedule = () => {
    clearTimeout(timer);
    if (!enabled) return;
    if (map.getZoom() < MIN_Z) { setVis(false); return; }
    timer = setTimeout(() => load(false), 420);
  };

  map.on("moveend", schedule);

  return {
    set(v) {
      enabled = !!v;
      clearTimeout(timer);
      clearInterval(refreshTimer);
      ac?.abort();
      if (!enabled) {
        setVis(false);
        return;
      }
      ensureLayers();
      setVis(map.getZoom() >= MIN_Z);
      load(true);
      refreshTimer = setInterval(() => { if (enabled && !document.hidden && map.getZoom() >= MIN_Z) load(true); }, 60000);
    },
    get on() { return enabled; },
    hit(point) {
      if (!enabled || !map.getLayer(L_STN)) return null;
      const box = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
      const f = map.queryRenderedFeatures(box, { layers: [L_STN, L_FREE].filter((id) => map.getLayer(id)) })[0];
      return f ? byId.get(f.properties.id) || null : null;
    },
    source: GTFS_CREDIT,
  };
}

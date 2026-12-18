// Terrain look (topographic color-relief + multidirectional hillshade + 3D mountains) and 3D-Berge / Aufbau relief,
// using Mapterhorn open 512px WebP Terrarium elevation tiles (Copernicus GLO-30 + regional LiDAR, © Mapterhorn).
// 3D vehicles (vehicles.mjs), landmarks (landmarks.mjs), and aircraft (aircraft.mjs) query terrain elevation
// per frame so live trams, buses, trains, and badges sit directly on the 3D hills and tilt along slopes.
export const DEM_URL = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";

function ensureDemSource(map) {
  if (!map.getSource("topo-dem")) {
    map.addSource("topo-dem", {
      type: "raster-dem",
      tiles: [DEM_URL],
      tileSize: 512,
      maxzoom: 14,
      encoding: "terrarium",
    });
  }
}

const beforeWater = (map) => ["wasser", "fluss", "weg", "gasse", "strasse", "route-alt-casing", "route-casing"].find((id) => map.getLayer(id));

export function set3dTerrain(map, on, onSources, { shade = false } = {}) {
  try {
    if (on) {
      ensureDemSource(map);
      if (map.getTerrain()?.source !== "topo-dem") map.setTerrain({ source: "topo-dem", exaggeration: 1.35 });
    } else if (map.getTerrain()?.source === "topo-dem") {
      map.setTerrain(null);
    }
    if (shade) {
      ensureDemSource(map);
      if (!map.getLayer("aufbau-hillshade")) {
        map.addLayer({
          id: "aufbau-hillshade",
          type: "hillshade",
          source: "topo-dem",
          paint: {
            "hillshade-method": "multidirectional",
            "hillshade-exaggeration": 0.48,
            "hillshade-illumination-direction": [315, 225, 45],
            "hillshade-shadow-color": ["#2C463E", "#3B4A58", "#2B3C48"],
            "hillshade-highlight-color": ["#FFFCE8", "#F4F8FF", "#FFF6DC"],
          },
        }, beforeWater(map));
      } else {
        map.setLayoutProperty("aufbau-hillshade", "visibility", "visible");
      }
    } else if (map.getLayer("aufbau-hillshade")) {
      map.setLayoutProperty("aufbau-hillshade", "visibility", "none");
    }
    onSources?.({ dem: !!(on || shade) });
  } catch (err) {
    console.warn("3d terrain", err);
  }
}

// Topographic Terrain look: native MapLibre 6.21 color-relief + hillshade + 3D mountains
export function startGelaende(map, { onSources } = {}) {
  const state = { on: false, added: false };
  const LAYER_IDS = ["topo-relief", "topo-hillshade"];

  function add() {
    if (state.added && map.getLayer("topo-hillshade")) return;
    ensureDemSource(map);
    const before = beforeWater(map);
    if (!map.getLayer("topo-relief")) {
      try {
        map.addLayer({
          id: "topo-relief",
          type: "color-relief",
          source: "topo-dem",
          layout: { visibility: "none" },
          paint: {
            "color-relief-opacity": 0.44,
            "color-relief-color": [
              "interpolate", ["linear"], ["elevation"],
              0, "#6E9E72",
              250, "#97B87E",
              600, "#C7C88D",
              1100, "#D3BA8C",
              1700, "#C2A388",
              2400, "#C7C3BE",
              3200, "#F3F6F9",
            ],
          },
        }, before);
      } catch (e) { console.warn("color-relief", e); }
    }
    if (!map.getLayer("topo-hillshade")) {
      map.addLayer({
        id: "topo-hillshade",
        type: "hillshade",
        source: "topo-dem",
        layout: { visibility: "none" },
        paint: {
          "hillshade-method": "multidirectional",
          "hillshade-exaggeration": 0.65,
          "hillshade-illumination-direction": [315, 225, 45],
          "hillshade-shadow-color": ["#1A2A3B", "#26364A", "#1C2938"],
          "hillshade-highlight-color": ["#FFFDF4", "#EEF5FF", "#FFF8E4"],
        },
      }, before);
    }
    state.added = true;
  }

  function set(on) {
    if (on === state.on) return;
    state.on = on;
    if (on) add();
    for (const id of LAYER_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    }
    try {
      if (on) {
        ensureDemSource(map);
        map.setTerrain({ source: "topo-dem", exaggeration: 1.35 });
      } else if (map.getTerrain()?.source === "topo-dem") {
        map.setTerrain(null);
      }
    } catch (e) { console.warn("terrain", e); }
    onSources?.(on ? { dem: true, at: false, wien: false, s2: false, bm: false } : {});
  }

  return { get on() { return state.on; }, set };
}

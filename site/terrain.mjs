// Terrain look (topographic color-relief + hillshade) and opt-in 3D-Berge / Aufbau relief,
// using AWS/Mapzen open Terrarium elevation tiles (already permitted by CSP).
// Note: custom 3D WebGL layers (vehicles, trains, landmarks) and markers sit at z=0, so true DEM mesh
// extrusion (map.setTerrain) is only ever enabled when the user explicitly toggles 3D-Berge AND zoomed
// below city street level (zoom < 12.5); above that, hillshade/color-relief keeps mountains crisp without
// burying 3D trams/buses or causing marker parallax when tilting.
export const DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const TERRAIN_MAX_Z = 12.5;

function ensureDemSource(map) {
  if (!map.getSource("topo-dem")) {
    map.addSource("topo-dem", {
      type: "raster-dem",
      tiles: [DEM_URL],
      tileSize: 256,
      maxzoom: 15,
      encoding: "terrarium",
    });
  }
}

const beforeWater = (map) => ["wasser", "fluss", "weg", "gasse", "strasse", "route-alt-casing", "route-casing"].find((id) => map.getLayer(id));

export function set3dTerrain(map, on, onSources, { shade = false } = {}) {
  try {
    const activeMesh = on && map.getZoom() < TERRAIN_MAX_Z;
    if (activeMesh) {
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
            "hillshade-method": "standard",
            "hillshade-exaggeration": 0.52,
            "hillshade-illumination-direction": 315,
            "hillshade-shadow-color": "#345247",
            "hillshade-highlight-color": "#FFFCE8",
            "hillshade-accent-color": "#4E705D",
          },
        }, beforeWater(map));
      } else {
        map.setLayoutProperty("aufbau-hillshade", "visibility", "visible");
      }
    } else if (map.getLayer("aufbau-hillshade")) {
      map.setLayoutProperty("aufbau-hillshade", "visibility", "none");
    }
    if (activeMesh || shade) onSources?.({ dem: true });
  } catch (err) {
    console.warn("3d terrain", err);
  }
}

// Topographic Terrain look: native MapLibre 6.21 color-relief + crisp hillshade (keeps z=0 vehicles & markers exact)
export function startGelaende(map, { onSources } = {}) {
  const state = { on: false, added: false };
  const LAYER_IDS = ["topo-relief", "topo-hillshade"];

  function add() {
    if (state.added) return;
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
          "hillshade-method": "standard",
          "hillshade-exaggeration": 0.68,
          "hillshade-illumination-direction": 315,
          "hillshade-shadow-color": "#1E2D3D",
          "hillshade-highlight-color": "#FFFDF4",
          "hillshade-accent-color": "#384B5C",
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
    onSources?.(on ? { dem: true, at: false, wien: false, s2: false, bm: false } : {});
  }

  return { get on() { return state.on; }, set };
}

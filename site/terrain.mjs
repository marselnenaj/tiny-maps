// Satellite (pure hybrid aerial/satellite imagery) and Terrain (topographic color-relief + hillshade + 3D mountains)
// looks, plus standalone 3D-Berge terrain toggle, using 100% open data already permitted by CSP:
// NASA Blue Marble, EOxCloudless Sentinel-2, basemap.at, Stadt Wien, 20+ national orthophotos, and AWS/Mapzen Terrain Tiles.
export const DEM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const AT_ORTHO = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg";
const AT_BOX = [9.45, 46.3, 17.22, 49.1];
const WIEN_BOX = [16.18, 48.11, 16.58, 48.33];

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

export function set3dTerrain(map, on, onSources) {
  try {
    if (on) {
      ensureDemSource(map);
      map.setTerrain({ source: "topo-dem", exaggeration: 1.35 });
      onSources?.({ dem: true });
    } else if (map.getTerrain()?.source === "topo-dem") {
      map.setTerrain(null);
    }
  } catch (err) {
    console.warn("3d terrain", err);
  }
}

// Topographic Terrain look: native MapLibre 6.21 color-relief + hillshade + 3D mountains
export function startGelaende(map, { onSources, world } = {}) {
  const state = { on: false, added: false };
  const LAYER_IDS = ["topo-relief", "topo-hillshade"];
  const beforeId = () => ["wasser", "fluss", "strasse-klein", "route-alt-casing", "route-casing"].find((id) => map.getLayer(id));

  function add() {
    if (state.added) return;
    ensureDemSource(map);
    const before = beforeId();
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
          "hillshade-exaggeration": 0.62,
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

// Clean Hybrid Satellite look: NASA Blue Marble -> Sentinel-2 -> National Orthophotos (basemap.at, Wien, 20+ countries)
// without miniatur paint distortion or opaque 3D building roofs; keeps roads & labels readable on top.
export function startSatellit(map, { src, onSources, world } = {}) {
  const state = { on: false, added: false, hidden: [] };
  const SAT_IDS = [];
  const HIDE_BASE = ["block", "wiese", "park", "wald", "sand", "acker", "land", "wasser", "fluss", "haus", "haus-3d", "bkm-3d"];

  function addRaster(id, tiles, opts, before) {
    if (!map.getSource(id)) {
      map.addSource(id, { type: "raster", tiles: [tiles], tileSize: 256, ...opts });
    }
    if (!map.getLayer(id)) {
      map.addLayer({
        id,
        type: "raster",
        source: id,
        minzoom: opts.from ?? 0,
        layout: { visibility: "none" },
        paint: { "raster-fade-duration": 150, "raster-resampling": "linear" },
      }, before);
    }
    SAT_IDS.push(id);
  }

  function reportSources() {
    if (!state.on) return;
    const z = map.getZoom(), c = map.getCenter();
    const inBox = (b) => c.lng >= b[0] && c.lng <= b[2] && c.lat >= b[1] && c.lat <= b[3];
    const at = inBox(AT_BOX) && z >= 8;
    const wien = inBox(WIEN_BOX) && z >= 18;
    const nat = {};
    if (world && src?.NATIONAL) {
      for (const r of src.NATIONAL) if (inBox(r.box) && z >= (r.from ?? 10)) nat[r.id] = true;
    }
    onSources?.({
      at,
      wien,
      s2: world && z >= 7 && !at && !Object.keys(nat).length,
      bm: world && z < 8,
      dem: !!map.getTerrain(),
      ...nat,
    });
  }

  function add() {
    if (state.added) return;
    const before = ["strasse-klein", "strasse", "sn-strasse", "bezirk-grenze", "route-alt-casing", "route-casing"].find((id) => map.getLayer(id));
    if (world && src?.BLUE_MARBLE) addRaster("sat-bm", src.BLUE_MARBLE, { maxzoom: 8 }, before);
    if (world && src?.S2) addRaster("sat-s2", src.S2, { maxzoom: 14, from: 7 }, before);
    if (world && src?.NATIONAL) {
      for (const r of src.NATIONAL) {
        if (!r.url.includes("{z}")) continue; // clean XYZ/WMTS layers
        addRaster(`sat-nat-${r.id}`, r.url, { bounds: r.box, maxzoom: r.max || 19, from: r.from ?? 10 }, before);
      }
    }
    addRaster("sat-at", AT_ORTHO, { bounds: AT_BOX, maxzoom: 19, from: 7 }, before);
    if (src?.WIEN) addRaster("sat-wien", src.WIEN, { bounds: WIEN_BOX, maxzoom: 21, from: 18 }, before);
    map.on("moveend", reportSources);
    state.added = true;
  }

  function set(on) {
    if (on === state.on) return;
    state.on = on;
    if (on) add();
    for (const id of SAT_IDS) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    }
    if (on) {
      state.hidden = [];
      for (const id of HIDE_BASE) {
        if (map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none") {
          map.setLayoutProperty(id, "visibility", "none");
          state.hidden.push(id);
        }
      }
      reportSources();
    } else {
      for (const id of state.hidden) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible");
      }
      state.hidden = [];
      onSources?.({});
    }
  }

  return { get on() { return state.on; }, set };
}

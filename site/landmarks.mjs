// Landmarks as 3D models (the Parlament, the Rathaus, the Hofburg, the federal government's buildings; Austria's and
// the world's best known: Schönbrunn, the Riesenrad, the Eiffel Tower, the Golden Gate Bridge...): one custom WebGL
// layer for all of them. Each landmark is one entry of an index with its model in a file of its own: Wien's four in
// site/data/wien/landmarks.json and site/data/wien/landmarks/<id>.bin (scripts/landmarks.py, from Stadt Wien's building
// model and OpenStreetMap), the others in site/data/landmarks/index.json (a line each: where it stands and its box)
// and site/data/landmarks/<id>.bin (scripts/landmarks_world.py, from OpenStreetMap's outlines and published
// dimensions), whose header also carries its footprint, colours and windows.
// A model is fetched once it comes into view at city zoom, drawn in place of the plain blocks of its buildings (the
// map asks hide() and covers() for those), with its columns and statues only close up. Nothing is drawn or computed
// while none is in view, and the layer never asks for frames of its own: it is drawn when the map is.
const NEAR_FROM = 16;   // the details (columns, statues, balustrades) from this zoom
const VS = `#version 300 es
uniform mat4 u_matrix; uniform float u_m; uniform float u_q;
uniform float u_drape; uniform vec4 u_box; uniform float u_lift[36]; uniform float u_floor;
in vec3 a_pos; in float a_mat;
out vec3 v_p; flat out int v_mat;
void main() {
  vec3 p = a_pos / u_q;
  // (such a model's walls start below the ground, for where the land falls away under it: on the flat map they end
  // at the ground, u_floor, or they would show under the model's foot; before v_p, the walls' patterns count from it)
  if (u_floor > 0.5) p.z = max(p.z, 0.0);
  v_p = p; v_mat = int(a_mat + 0.5);
  // a model as wide as an airport on the land's height (u_drape, the model's own choice): each corner raised by
  // the land under it over the land under the anchor, from six by six heights across the model's box
  float up = 0.0;
  if (u_drape > 0.5) {
    vec2 g = clamp((p.xy - u_box.xy) * u_box.zw, 0.0, 1.0) * 5.0, c = min(floor(g), 4.0), f = g - c;
    int i = int(c.y) * 6 + int(c.x);
    up = mix(mix(u_lift[i], u_lift[i + 1], f.x), mix(u_lift[i + 6], u_lift[i + 7], f.x), f.y);
  }
  gl_Position = u_matrix * vec4(p.x * u_m, -p.y * u_m, (p.z + up) * u_m, 1.0);
}`;
// the light is the map's own for its extruded houses (fill-extrusion: anchored to the view, intensity 0.5), so the
// models sit among them; the faces are flat, their direction from the screen-space slope of the surface. Facades get
// their windows here (rows of them per landmark, rectangular, round-headed or pointed), fading to an even shade where
// they would be smaller than a pixel or two
const FS = `#version 300 es
precision highp float;
uniform vec3 u_pal[16]; uniform vec3 u_light; uniform float u_sign;
uniform vec4 u_win; uniform vec4 u_rows[2]; uniform float u_key; uniform vec3 u_tint; uniform float u_spiel; uniform float u_alpha; uniform vec4 u_tone;
uniform float u_real; uniform float u_modern; uniform vec3 u_sun; uniform vec3 u_lightCol; uniform vec3 u_amb; uniform vec3 u_fog; uniform float u_night; uniform vec2 u_cam;
in vec3 v_p; flat in int v_mat; out vec4 o;
float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pane(float x, float z, float z0, float z1, float hw, float style, float wu, float wz) {
  float inx = band(x, -hw, hw, wu);
  if (style < 0.5) return inx * band(z, z0, z1, wz);
  float spring = z1 - (style < 1.5 ? hw : hw * 1.6);
  float body = inx * band(z, z0, spring, wz);
  float head;
  if (style < 1.5) head = 1.0 - smoothstep(hw - wu, hw + wu, length(vec2(x, max(z - spring, 0.0))));
  else { float k = clamp((z - spring) / (z1 - spring), 0.0, 1.0); head = band(x, -hw * sqrt(1.0 - k * k), hw * sqrt(1.0 - k * k), wu); }
  return max(body, head * step(spring, z) * (1.0 - smoothstep(z1 - wz, z1 + wz, z)));
}
void main() {
  vec3 N = u_sign * normalize(cross(dFdx(v_p), dFdy(v_p)));
  vec3 c = u_pal[v_mat];
  bool wall = abs(N.z) < 0.3;
  // the photo looks (Miniatur, Realistisch from above): a roof (slate, copper, tiles, the glass roofs) facing up in the
  // looks' key, red and blue equal, green its height (as their houses' lids: 0.3 + 0.0015 a metre, MapLibre's 0.03
  // ambient added), so their roof pass gives it the photo's roof straight under it; a little darker turned from the
  // light, which the pass keeps as shade
  if (u_key > 0.5 && N.z > 0.3 && (v_mat == 2 || v_mat == 3 || v_mat == 4 || v_mat == 13)) {
    float s = mix(0.82, 1.0, clamp(dot(N, u_light) / 1.4, 0.0, 1.0));
    o = vec4(vec3(0.93, 0.33 + 0.0015 * clamp(v_p.z, 0.0, 300.0), 0.93) * s * u_alpha, u_alpha);
    return;
  }
  // Spiel-Look: harmonize landmark stone and roofs with the map's cool light-slate houses (#AEBACB..#9FAFC4) so they
  // stand out by their architecture rather than dark grey blocks
  if (u_spiel > 0.5 && u_modern < 0.5) {
    if (v_mat == 0 || v_mat == 1 || v_mat == 7 || v_mat == 9 || v_mat == 10 || v_mat == 14) c = mix(c, vec3(0.84, 0.87, 0.91), 0.24);
    else if (v_mat == 2 || v_mat == 13 || v_mat == 15) c = mix(c, vec3(0.56, 0.63, 0.72), 0.25);
    else if (v_mat == 3) c = mix(c, vec3(0.42, 0.74, 0.68), 0.22);
  }
  // (a drawn look of one hue, Vektor's dark green: the model's colours toward it, light and dark kept)
  if (u_tone.a > 0.0) c = mix(c, u_tone.rgb * (0.24 + 0.8 * dot(c, vec3(0.299, 0.587, 0.114))), u_tone.a);
  float winLit = 0.0, glassMask = 0.0;
  // a building of our time (an airport: u_modern, a model's own choice, never set for the historic ones): its palette
  // slots read as curtain wall (4, 8 the tinted glass of a control cab), floors of ribbon windows (1: a bay, the
  // window's width in it and the floor's height from the model's "win"), ribbed dark cladding (5), metal panels
  // (3), precast concrete (0), parking decks (9: a parapet and the open deck over it, floor by floor), sheet metal
  // and hangar doors (13), lamps (6) and red obstruction lights (11); the patterns fade to their mean far off
  if (u_modern > 0.5) {
    vec2 t = abs(N.z) < 0.999 ? normalize(vec2(-N.y, N.x)) : vec2(1.0, 0.0);
    float u = dot(v_p.xy, t), z = v_p.z;
    float wu = fwidth(u) * 0.7 + 1e-3, wz = fwidth(z) * 0.7 + 1e-3;
    float fh = max(u_win.z, 2.5), fz = mod(z, fh), fl = floor(z / fh);
    float mLit = 0.0;
    if (wall && v_mat == 1) {
      float far = smoothstep(0.10, 0.34, wz / fh), bay = u_win.x, x = mod(u, bay);
      float w = band(fz, fh * 0.30, fh * 0.80, wz) * (u_win.y >= bay ? 1.0 : band(x, (bay - u_win.y) * 0.5, (bay + u_win.y) * 0.5, wu));
      glassMask = mix(w, 0.42 * min(1.0, u_win.y / bay), far);
      mLit = mix(w * step(0.52, hash2(vec2(floor(u / bay), fl * 1.7))), 0.2, far);
      c = mix(c, vec3(0.15, 0.20, 0.26), glassMask);
    } else if (wall && (v_mat == 4 || v_mat == 8)) {
      float far = smoothstep(0.10, 0.34, wz / 4.0);
      float frame = max(1.0 - band(mod(z, 4.0), 0.24, 3.90, wz), 1.0 - band(mod(u, 1.5), 0.05, 1.45, wu)) * (1.0 - far);
      c = mix(c, c * 0.5 + 0.02, max(frame, 0.12 * far));
      glassMask = 1.0 - frame;
      mLit = v_mat == 8 ? 1.0 : mix(step(0.40, hash2(vec2(floor(u / 6.0), floor(z / 4.0) * 1.3))), 0.6, far);
    } else if (v_mat == 4 || v_mat == 8) {
      // (glass overhead: a skylight, a canopy, its bars)
      float far = smoothstep(0.10, 0.34, fwidth(v_p.x) / 3.0);
      float frame = max(1.0 - band(mod(v_p.x, 3.0), 0.08, 2.92, fwidth(v_p.x) + 1e-3), 1.0 - band(mod(v_p.y, 3.0), 0.08, 2.92, fwidth(v_p.y) + 1e-3)) * (1.0 - far);
      c = mix(c, c * 0.5, frame); glassMask = 1.0 - frame; mLit = 0.7;
    } else if (wall && v_mat == 5) {
      float far = smoothstep(0.10, 0.34, wu / 0.3);
      c *= mix(0.86 + 0.14 * band(mod(u, 0.6), 0.10, 0.50, wu), 0.95, far) * (0.93 + 0.07 * band(fz, 0.10, fh - 0.02, wz));
    } else if (wall && (v_mat == 3 || v_mat == 14 || v_mat == 0)) {
      float far = smoothstep(0.10, 0.34, wu / 1.0);
      float bw = v_mat == 0 ? 6.0 : 1.5;
      c *= mix(0.90 + 0.10 * band(mod(u, bw), 0.03, bw - 0.03, wu) * band(fz, 0.04, fh - 0.04, wz), 0.985, far);
    } else if (wall && v_mat == 9) {
      float far = smoothstep(0.10, 0.34, wz / 1.5);
      float open = band(fz, 1.15, fh - 0.28, wz) * band(mod(u, 7.5), 0.25, 7.25, wu);
      c = mix(c, vec3(0.10, 0.11, 0.12), mix(open, 0.42, far));
    } else if (wall && v_mat == 13) {
      float far = smoothstep(0.10, 0.34, wu / 0.6);
      c *= mix(0.90 + 0.10 * band(mod(u, 1.0), 0.06, 0.94, wu), 0.97, far) * (0.94 + 0.06 * band(mod(z, 3.0), 0.05, 2.95, wz));
    }
    if (u_real > 0.5) {
      float camDist = length(v_p.xy - u_cam);
      float hemi = N.z * 0.5 + 0.5, ndl = max(dot(N, u_sun), 0.0);
      vec3 amb = mix(u_amb * vec3(0.56, 0.58, 0.57), u_amb * vec3(0.98, 1.02, 1.12), hemi);
      float ao = mix(0.74, 1.0, smoothstep(0.0, 2.4, v_p.z));
      vec3 col = c * ao * (amb + u_lightCol * ndl * 0.92);
      // the glass mirrors the sky of the hour, more of it where the sun stands on the pane; metal takes a sheen
      vec3 sky = mix(u_fog, u_amb * vec3(0.80, 1.00, 1.36) * 1.3, 0.55);
      float refl = (wall ? 0.36 + 0.10 * sin(u * 0.045 + z * 0.09) : 0.5) * (1.0 - 0.85 * u_night);
      col = mix(col, sky * (0.62 + 0.38 * ndl), glassMask * refl);
      if (v_mat == 3 || v_mat == 14) col += u_lightCol * 0.10 * pow(max(dot(N, normalize(u_sun + vec3(0.0, 0.0, 0.6))), 0.0), 12.0);
      if (u_night > 0.01) {
        // the apron's and the forecourt's floodlight low on the walls, the halls lit from inside, the cab aglow
        col += c * vec3(1.10, 0.86, 0.52) * exp(-max(0.0, v_p.z) / 16.0) * (wall ? 0.30 : 0.10) * (1.0 - glassMask) * u_night;
        vec3 warm = v_mat == 8 ? vec3(0.62, 0.92, 0.84) : vec3(1.00, 0.80, 0.50) * (0.62 + 0.38 * hash2(vec2(floor(u / 6.0), fl)));
        col = mix(col, warm, glassMask * mLit * u_night * (v_mat == 8 ? 0.82 : 0.86));
      }
      if (v_mat == 6) col = mix(col, vec3(1.0, 0.94, 0.78), 0.25 + 0.75 * u_night);
      if (v_mat == 11) col = mix(col, vec3(1.0, 0.10, 0.07), 0.30 + 0.70 * u_night);
      col = mix(col, u_fog, 0.42 * smoothstep(320.0, 1400.0, camDist) * (v_mat == 11 || v_mat == 6 ? 1.0 - u_night : 1.0));
      o = vec4(clamp(col, 0.0, 1.0) * u_alpha, u_alpha);
      return;
    }
  }
  if (v_mat == 1 && wall && u_modern < 0.5) {
    vec2 t = normalize(vec2(-N.y, N.x));
    float u = dot(v_p.xy, t), z = v_p.z, bay = u_win.x, hw = u_win.y * 0.5;
    float wu = fwidth(u) * 0.7 + 1e-3, wz = fwidth(z) * 0.7 + 1e-3;
    float bayId = floor((u + bay * 0.5) / bay);
    float x = mod(u + bay * 0.5, bay) - bay * 0.5;
    float w = 0.0;
    float r0 = pane(x, z, u_rows[0].x, u_rows[0].y, hw, u_win.w, wu, wz);
    float r1 = pane(x, z, u_rows[0].z, u_rows[0].w, hw, u_win.w, wu, wz);
    float r2 = pane(x, z, u_rows[1].x, u_rows[1].y, hw, u_win.w, wu, wz);
    float r3 = pane(x, z, u_rows[1].z, u_rows[1].w, hw, u_win.w, wu, wz);
    w = max(max(r0, r1), max(r2, r3));
    float rowId = r0 > 0.5 ? 1.0 : r1 > 0.5 ? 2.0 : r2 > 0.5 ? 3.0 : 4.0;
    // (small on screen: an even shade, the windows' share of the wall)
    float far = smoothstep(0.12, 0.35, wu / hw);
    float glass = mix(w, u_spiel > 0.5 ? 0.10 : 0.22, far);
    glassMask = glass;
    // scattered warm interior lights on landmark windows at dusk/night (never uniform)
    winLit = w * step(0.48, hash2(vec2(bayId + floor(N.x * 5.0), rowId * 3.7 + floor(N.y * 5.0))));
    // the rusticated ground floor a little darker, its joints faint
    if (z < u_win.z) c *= (u_spiel > 0.5 ? 0.95 : 0.9) - 0.05 * (1.0 - far) * (1.0 - band(mod(z, 0.62), 0.04, 0.58, wz));
    // a cornice line over each row of windows
    c = mix(c, c * 1.07, (1.0 - far) * max(band(z, u_rows[0].y + 0.25, u_rows[0].y + 0.45, wz), band(z, u_rows[0].w + 0.25, u_rows[0].w + 0.45, wz)));
    c = mix(c, u_spiel > 0.5 ? vec3(0.48, 0.55, 0.65) : vec3(0.18, 0.23, 0.29), glass);
  }
  if (v_mat == 4 && u_modern < 0.5) { c = mix(c, vec3(0.86, 0.92, 0.97), 0.25 * (1.0 - abs(N.z))); glassMask = 1.0; }
  // Realistisch PBR-light architectural shader: unified sun + hemisphere sky/ground ambient + weathered stone/copper
  // micro-detail + ground contact AO + warm 2700K architectural uplighting & glowing windows at night + distance fog
  if (u_real > 0.5) {
    float camDist = length(v_p.xy - u_cam);
    float dAtt = 1.0 - smoothstep(140.0, 420.0, camDist);
    // Tame overly bright/pastel materials into authentic Viennese limestone, weathered copper patina & dark slate
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    if (v_mat == 3) {
      // Historic weathered copper patina with subtle vertical standing-seam ribs
      float seam = 0.92 + 0.08 * sin(atan(v_p.y, v_p.x) * 32.0 + v_p.x * 2.5 + v_p.y * 2.5);
      c = mix(vec3(lum), c, 0.62) * vec3(0.76, 0.86, 0.80) * mix(1.0, seam, dAtt);
    } else if (v_mat == 0 || v_mat == 1 || v_mat == 7 || v_mat == 9 || v_mat == 10 || v_mat == 14) {
      // Viennese limestone / sandstone ashlar courses (0.55 m) & subtle pore grain
      float course = 0.95 + 0.05 * sin(v_p.z * 11.4);
      float grain = 0.96 + 0.08 * sin(v_p.x * 2.3 + cos(v_p.y * 2.1 + v_p.z * 1.9));
      c = mix(vec3(lum), c, 0.72) * vec3(0.95, 0.93, 0.87) * mix(1.0, course * grain, dAtt * (1.0 - glassMask));
    } else if (v_mat == 2 || v_mat == 13 || v_mat == 15) {
      // Slate / tile roof with subtle horizontal courses when seen from tram/low angle
      float tileRow = 0.93 + 0.07 * sin(v_p.z * 16.0 + (v_p.x + v_p.y) * 2.0);
      c = mix(vec3(lum), c, 0.65) * 0.84 * mix(1.0, tileRow, dAtt);
    }
    // Ground contact ambient occlusion (z = 0..2.8 m) so landmarks sit anchored on the orthophoto
    float baseAo = mix(0.68, 1.0, smoothstep(0.0, 2.8, v_p.z));
    float wallAo = wall ? mix(0.84, 1.0, clamp(v_p.z / 32.0, 0.0, 1.0)) : 1.0;
    float hemi = N.z * 0.5 + 0.5;
    vec3 amb = mix(u_amb * vec3(0.56, 0.58, 0.54), u_amb * vec3(0.98, 1.02, 1.12), hemi);
    float ndl = max(dot(N, u_sun), 0.0);
    vec3 col = c * baseAo * wallAo * (amb + u_lightCol * ndl * 0.92);
    // Architectural night lighting: warm 2700K ground floodlight fading up facades + warm lit landmark windows
    if (u_night > 0.01) {
      float up = exp(-max(0.0, v_p.z) / 24.0) * (wall ? 0.42 : 0.14) * (1.0 - glassMask * 0.7);
      col += c * vec3(1.18, 0.82, 0.44) * up * u_night;
      if (winLit > 0.05) col = mix(col, vec3(0.96, 0.74, 0.38) * (0.65 + 0.35 * u_night), winLit * u_night * 0.82);
    }
    // Distance atmospheric fog matching trees & sky
    col = mix(col, u_fog, 0.42 * smoothstep(320.0, 1400.0, camDist));
    o = vec4(clamp(col, 0.0, 1.0) * u_alpha, u_alpha);
    return;
  }
  // MapLibre's fill-extrusion light: dimmer away from the light, walls a shade darker than roofs, darker low down
  float cv = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float d = clamp(dot(N, u_light), 0.0, 1.0);
  // (the shaded side a little lighter than the map's: light stone would turn muddy at its half)
  d = mix(u_spiel > 0.5 ? 0.74 : 0.6, max((u_spiel > 0.5 ? 1.32 : 1.5) - cv, 1.0), d);
  if (wall) d *= mix(u_spiel > 0.5 ? 0.90 : 0.84, 0.97, clamp(v_p.z / 40.0, 0.0, 1.0));
  // (u_tint: Realistisch's colours at this hour, darker and a little bluer toward the night, as its houses)
  vec3 col = clamp((c + 0.03) * d * u_tint, 0.0, 1.0);
  o = vec4(col * u_alpha, u_alpha);
}`;

// style(): how the map's look wants them this frame: { tone } a hue to lean toward (r, g, b, how far), { photo } a photo look, { key } their roofs in its key colour, { lit } the
// colours' brightness (Realistisch at dusk and night), { draw: false } not drawn (the photo looks from straight above:
// the photo shows the real roofs). beforeId(): the layer to sit under (the looks' roof pass when one is on), checked as
// the style changes
export function startLandmarks(map, maplibregl, { index, file, sources, beforeId, onReady, onTap, tiles, style = () => ({}) }) {
  const items = [];          // the indexes' entries, each with its model once loaded
  let gl = null, prog = null, on = true, frameM = null;
  const R = Math.PI / 180;

  // an index of landmarks ({ index, file(id) }): the world's from the start, a city's own once the map is there
  // (add). Asked for once; an entry another index already brought is left out
  const asked = new Set();
  function add(src) {
    if (!src?.index || asked.has(src.index)) return;
    asked.add(src.index);
    fetch(src.index).then((r) => (r.ok ? r.json() : { items: [] })).then((j) => {
      for (const e of j.items || []) if (e.id && e.box && !items.some((o) => o.id === e.id)) items.push({ ...e, file: src.file, state: 0 });
      look();
    }).catch(() => { asked.delete(src.index); });
  }
  for (const src of sources || [{ index, file }]) add(src);

  // what is in view (with a margin): fetched once each, then kept
  function inView(e, pad = 0.5) {
    const b = map.getBounds(), w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth();
    return e.box[2] > b.getWest() - w * pad && e.box[0] < b.getEast() + w * pad && e.box[3] > b.getSouth() - h * pad && e.box[1] < b.getNorth() + h * pad;
  }
  function look() {
    if (map.getZoom() < 13) return;
    for (const e of items) if (e.state === 0 && inView(e)) load(e);
  }
  // (states: 0 not asked for, 1 on its way, 2 ready, 3 failed: not asked for again on every move)
  async function load(e) {
    e.state = 1;
    try {
      const r = await fetch(e.file(e.id));
      if (!r.ok) throw new Error(r.status);
      e.model = parse(await r.arrayBuffer());
      // (a slim index leaves the footprint, the houses stood in for, the colours and the windows to the file's header)
      for (const k of ["cut", "hide", "pal", "win", "key", "tap", "modern", "drape"]) if (e[k] === undefined && e.model.meta?.[k] !== undefined) e[k] = e.model.meta[k];
      if (!Array.isArray(e.pal) || e.pal.length !== 16) throw new Error("palette");
      e.cut ||= []; e.hide ||= []; e.win ||= { bay: 4, w: 1, rows: [] };
      // (the footprint's own box: the model may be narrower than the ground it clears)
      e.cbox = e.cut.flat().reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
      e.state = 2;
      // its footprint in Mercator, for taps (every part of it: the Parlament's chamber blocks and ramps are rings of
      // their own beside the main one)
      // (tap: more ground a tap may land on than the model clears of houses, under a wheel seen from its side)
      e.rings = [...e.cut, ...(e.tap || [])].map((r) => r.map(([lon, lat]) => { const m = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0); return [m.x, m.y]; }));
      const a = maplibregl.MercatorCoordinate.fromLngLat(e.at, 0);
      e.mx = a.x; e.my = a.y; e.mm = a.meterInMercatorCoordinateUnits();
      // (drape: the model's box in its own metres, for the land's heights across it, see liftOf)
      if (e.drape) {
        const sw = maplibregl.MercatorCoordinate.fromLngLat([e.box[0], e.box[1]], 0), ne = maplibregl.MercatorCoordinate.fromLngLat([e.box[2], e.box[3]], 0);
        e.mbox = [(sw.x - e.mx) / e.mm, -(sw.y - e.my) / e.mm, (ne.x - e.mx) / e.mm, -(ne.y - e.my) / e.mm];
      }
      e.pal = new Float32Array(e.pal.flatMap((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)));
      const rows = [...(e.win.rows || []), [0, 0], [0, 0], [0, 0], [0, 0]].slice(0, 4).flat();
      e.winU = new Float32Array([e.win.bay, e.win.w, e.win.plinth || 0, e.win.style || 0]);
      e.rowsU = new Float32Array(rows);
      onReady?.(e);
      map.triggerRepaint();
    } catch { e.state = 3; e.model = null; }
  }
  map.on("moveend", look);

  // the map tiles' houses under a model, found by their shape (the ids in the index cover the OpenStreetMap ways; a
  // house the tiles number otherwise, a multipolygon, is found here): looked for once the tiles of a new view are in
  const extra = new Set();
  // (again for the same view once more of the tiles' data has come in: a tile that arrives after the map first came
  // to rest brings houses the first look did not see)
  let scanned = "", fresh = true;
  const onData = (ev) => { if (ev.sourceId === tiles?.source) fresh = true; };
  map.on("sourcedata", onData);
  function scan() {
    const ready = items.filter((e) => e.state === 2 && inView(e, 0.2));
    const key = ready.map((e) => e.id).join() + "|" + map.getZoom().toFixed(1) + map.getCenter().toArray().map((v) => v.toFixed(3)).join();
    if (!ready.length || (key === scanned && !fresh) || !tiles || !map.getSource(tiles.source)) return;
    scanned = key; fresh = false;
    let added = false;
    const feats = map.querySourceFeatures(tiles.source, { sourceLayer: tiles.layer });
    const polysOf = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);
    // a house under a model: its middle in the model's footprint, or (a footprint with notches: a star, a church
    // with its cloister, where the middle of a house inside can fall into a notch) most of its corners
    const under = (r) => {
      if (!r || r.length < 4) return false;
      const n = r.length - 1;
      let x = 0, y = 0;
      for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; }
      x /= n; y /= n;
      for (const e of ready) {
        if (!(x > e.cbox[0] && x < e.cbox[2] && y > e.cbox[1] && y < e.cbox[3])) continue;
        if (e.cut.some((c) => inRing([x, y], c))) return true;
        let k = 0;
        for (let i = 0; i < n; i++) if (e.cut.some((c) => inRing(r[i], c))) k++;
        if (k >= 0.7 * n) return true;
      }
      return false;
    };
    // (every part of a house of several: the tiles draw some neighbours as one, the two museums on
    // Maria-Theresien-Platz, and the model may stand in any of its parts)
    for (const f of feats) {
      if (f.id == null || extra.has(f.id)) continue;
      if (polysOf(f.geometry).some(([r]) => under(r))) { extra.add(f.id); added = true; }
    }
    // the parts of such a house no model stands in are drawn again as the plain blocks they were (restLayer)
    let more = false;
    for (const f of feats) {
      if (f.id == null || !extra.has(f.id) || f.geometry.type !== "MultiPolygon") continue;
      for (const poly of f.geometry.coordinates) {
        const r = poly[0];
        if (!r || r.length < 4 || under(r)) continue;
        const k = f.id + ":" + r.length + ":" + r[0][0].toFixed(6) + "," + r[0][1].toFixed(6);
        if (!rest.has(k)) { rest.set(k, JSON.parse(JSON.stringify({ type: "Feature", properties: f.properties, geometry: { type: "Polygon", coordinates: poly } }))); more = true; }
      }
    }
    if (more) restLayer();
    if (added) onReady?.(null);
  }
  // a layer of its own for those parts, under the tiles' houses and painted as they are in every look (restSync, as
  // the style changes); not drawn while the tiles' houses are not (the city's own building model in their place)
  const rest = new Map(), restPaint = {};
  function restLayer() {
    if (!tiles.house || !map.getLayer(tiles.house)) return;
    const data = { type: "FeatureCollection", features: [...rest.values()] };
    if (map.getSource("landmarks-rest")) map.getSource("landmarks-rest").setData(data);
    else {
      map.addSource("landmarks-rest", { type: "geojson", data });
      map.addLayer({ id: "landmarks-rest", type: "fill-extrusion", source: "landmarks-rest", minzoom: map.getLayer(tiles.house).minzoom ?? 14 }, tiles.house);
      for (const k in restPaint) delete restPaint[k];
    }
    restSync();
  }
  function restSync() {
    if (!rest.size || !map.getLayer("landmarks-rest") || !map.getLayer(tiles.house)) return;
    for (const p of ["fill-extrusion-color", "fill-extrusion-height", "fill-extrusion-base", "fill-extrusion-opacity", "fill-extrusion-vertical-gradient"]) {
      const v = map.getPaintProperty(tiles.house, p), k = JSON.stringify(v ?? null);
      if (restPaint[p] !== k && v !== undefined) { restPaint[p] = k; map.setPaintProperty("landmarks-rest", p, v); }
    }
    const off = JSON.stringify(map.getFilter(tiles.house) ?? null) === '["<",["zoom"],0]';
    const vis = off ? "none" : map.getLayoutProperty(tiles.house, "visibility") || "visible";
    if ((map.getLayoutProperty("landmarks-rest", "visibility") || "visible") !== vis) map.setLayoutProperty("landmarks-rest", "visibility", vis);
  }
  map.on("idle", scan);
  // (a camera that never rests, flying along: the map is seldom idle while tiles keep coming, so looked for on the
  // way too, at most every second and a half)
  let scanAt = 0;
  const onMove = () => { const t = performance.now(); if (t - scanAt > 1500) { scanAt = t; scan(); } };
  map.on("moveend", onMove);
  // the land's height under a draped model, six by six across its box, over the height under its anchor (asked for
  // twice a second at most: the heights' tiles come in while the map moves)
  function liftOf(e, base) {
    const t = performance.now();
    if (e.lift && t - e.liftAt < 500) return e.lift;
    e.lift ||= new Float32Array(36); e.liftAt = t;
    const [x0, y0, x1, y1] = e.mbox;
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
      const ll = new maplibregl.MercatorCoordinate(e.mx + (x0 + ((x1 - x0) * i) / 5) * e.mm, e.my - (y0 + ((y1 - y0) * j) / 5) * e.mm, 0).toLngLat();
      const h = map.queryTerrainElevation?.(ll);
      e.lift[j * 6 + i] = h == null ? 0 : h - base;
    }
    return e.lift;
  }

  // the file: a JSON header, then int16 corners (east, north, up in 1/q m, material) and their triangles; the shapes
  // drawn many times are copied into the close-up mesh here, once
  function parse(buf) {
    const dv = new DataView(buf);
    const hl = dv.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl;
    const mesh = (m) => ({ v: new Int16Array(buf, base + m.v[0], m.v[1] * 4), i: m.i[2] === 4 ? new Uint32Array(buf, base + m.i[0], m.i[1]) : new Uint16Array(buf, base + m.i[0], m.i[1]) });
    const far = mesh(H.far), near = mesh(H.near), lo = H.lo ? mesh(H.lo) : null, protos = H.protos.map(mesh);
    const inst = new Float32Array(buf, base + H.inst[0], H.inst[1] * 6);
    let nv = near.v.length / 4, ni = near.i.length;
    for (let k = 0; k < H.inst[1]; k++) { const p = protos[inst[k * 6]]; nv += p.v.length / 4; ni += p.i.length; }
    const v = new Int16Array(nv * 4), ix = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    v.set(near.v); ix.set(near.i);
    let at = near.v.length / 4, ai = near.i.length;
    const s = H.q / H.qp;
    for (let k = 0; k < H.inst[1]; k++) {
      const [pi, x, y, z, hd, sc] = inst.subarray(k * 6, k * 6 + 6), p = protos[pi];
      const c = Math.cos(hd * R) * sc * s, sn = Math.sin(hd * R) * sc * s, X = x * H.q, Y = y * H.q, Z = z * H.q;
      for (let j = 0; j < p.v.length; j += 4) {
        const px = p.v[j], py = p.v[j + 1], o = (at + j / 4) * 4;
        v[o] = Math.round(X + c * px - sn * py); v[o + 1] = Math.round(Y + sn * px + c * py);
        v[o + 2] = Math.round(Z + p.v[j + 2] * sc * s); v[o + 3] = p.v[j + 3];
      }
      for (let j = 0; j < p.i.length; j++) ix[ai + j] = p.i[j] + at;
      at += p.v.length / 4; ai += p.i.length;
    }
    return { q: H.q, far, lo, near: { v, i: ix }, meta: H.meta };
  }

  function upload(m) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(prog.a_pos); gl.vertexAttribPointer(prog.a_pos, 3, gl.SHORT, false, 8, 0);
    gl.enableVertexAttribArray(prog.a_mat); gl.vertexAttribPointer(prog.a_mat, 1, gl.UNSIGNED_BYTE, false, 8, 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: m.i.length, type: m.i instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bufs: [vb, ib] };
  }

  const layer = {
    id: "landmarks", type: "custom", renderingMode: "3d",
    // (Realistisch, flying along with the land's height on, lifts the view of every layer that draws over height 0
    // by the land's height under the aircraft, site/realistisch.mjs lifts(): not this one, whose models stand on the
    // land's own height where they are, see render; lifted too they hung that height above the ground)
    realLift: true,
    onAdd(_, g) {
      gl = g;
      for (const e of items) for (const k of ["gFar", "gNear", "gLo"]) e[k] = null;
      const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
      gl.deleteShader(vs); gl.deleteShader(fs);
      prog = { p, a_pos: gl.getAttribLocation(p, "a_pos"), a_mat: gl.getAttribLocation(p, "a_mat") };
      for (const u of ["u_matrix", "u_m", "u_q", "u_pal", "u_light", "u_sign", "u_win", "u_rows", "u_key", "u_tint", "u_spiel", "u_alpha", "u_tone", "u_real", "u_sun", "u_lightCol", "u_amb", "u_fog", "u_night", "u_cam", "u_modern", "u_drape", "u_box", "u_lift", "u_floor"]) prog[u] = gl.getUniformLocation(p, u);
    },
    onRemove() {
      for (const e of items) for (const k of ["gFar", "gNear", "gLo"]) if (e[k]) { gl.deleteVertexArray(e[k].vao); e[k].bufs.forEach((b) => gl.deleteBuffer(b)); e[k] = null; }
      if (prog) { gl.deleteProgram(prog.p); prog = null; }
    },
    render(g, o) {
      const z = map.getZoom();
      frameM = null;
      // match the map's 3D buildings (OpenFreeMap's building tiles start at zoom 14, haus-3d and kirchen fade 14.0..14.4):
      // landmarks fade in and out over the exact same range so no 3D model lingers alone over a flat 2D map
      if (!on || z < 14) return;
      const show = items.filter((e) => e.state === 2 && inView(e, 0.1));
      if (!show.length) return;
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o;
      // (kept also when not drawn: a tap on the building still opens its card)
      frameM = Float64Array.from(M);
      const st = style() || {};
      if (st.draw === false) return;
      const alpha = Math.min(1, Math.max(0, (z - 14) / 0.4));
      if (alpha <= 0.01) return;
      gl.useProgram(prog.p);
      // (the map may leave culling, stencil or blending on from its own layers)
      gl.enable(gl.BLEND);
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      // the light from the view's upper right, turned with the map as MapLibre turns it (position [1.4, 215, 42],
      // anchored to the view), in east, north, up
      const az = (215 + 90) * R, pol = 42 * R, b = -map.getBearing() * R;
      const lx = 1.4 * Math.cos(az) * Math.sin(pol), ly = 1.4 * Math.sin(az) * Math.sin(pol), lz = 1.4 * Math.cos(pol);
      gl.uniform3f(prog.u_light, Math.cos(b) * lx - Math.sin(b) * ly, -(Math.sin(b) * lx + Math.cos(b) * ly), lz);
      gl.uniform1f(prog.u_sign, SIGN);
      gl.uniform1f(prog.u_key, st.key ? 1 : 0);
      gl.uniform1f(prog.u_spiel, st.photo ? 0 : 1);
      gl.uniform1f(prog.u_alpha, alpha);
      gl.uniform4fv(prog.u_tone, st.tone || [0, 0, 0, 0]);
      // (the photo looks: the stone a little warmer, toward their plaster; then a pixel on a roof's edge, mixed with the
      // wall in the smoothed edges, has red and blue apart and their roof pass gives it a dark eave, as their houses'
      // lids, instead of taking it for a roof far higher and painting it with the photo of somewhere else)
      const lit = st.lit ?? 1, w = st.photo ? [1, 0.97, 0.85] : [1, 1, 1];
      gl.uniform3f(prog.u_tint, w[0] * (lit < 1 ? lit * 0.96 : 1), w[1] * (lit < 1 ? lit : 1), w[2] * (lit < 1 ? lit * 1.06 : 1));
      const isReal = !!(st.real && st.sun && st.hour);
      gl.uniform1f(prog.u_real, isReal ? 1 : 0);
      const centerM = isReal ? maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0) : null;
      if (isReal) {
        const s = st.sun, h = st.hour;
        const el = Math.max(6, s.el) * R, az = s.az * R;
        gl.uniform3f(prog.u_sun, Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
        const lc = h.lightColor.map((v) => (v / 255) * (0.28 + h.light)), br = h.bright;
        gl.uniform3f(prog.u_lightCol, lc[0], lc[1], lc[2]);
        gl.uniform3f(prog.u_amb, 0.56 * br, 0.59 * br, 0.66 * br);
        gl.uniform3f(prog.u_fog, h.fog[0] / 255, h.fog[1] / 255, h.fog[2] / 255);
        gl.uniform1f(prog.u_night, Math.max(0, Math.min(1, (2 - s.el) / 8)));
      }
      const terrain = !!map.getTerrain?.();
      const drawOne = (e) => {
        draw(e.gFar);
        if (z >= NEAR_FROM) draw(e.gNear ||= upload(e.model.near));
        else if (e.model.lo?.i.length) draw(e.gLo ||= upload(e.model.lo));
      };
      const fading = alpha < 0.995;
      for (const e of show) {
        e.gFar ||= upload(e.model.far);
        // each model's anchor folded into the matrix in double precision: its corners stay small numbers (and with the
        // land's height on, Realistisch flying along, the model stands on the land as the houses do)
        const base = terrain ? map.queryTerrainElevation?.(e.at) || 0 : 0;
        const m = new Float64Array(M), up = base * e.mm;
        for (let i = 0; i < 4; i++) m[12 + i] = M[i] * e.mx + M[4 + i] * e.my + M[8 + i] * up + M[12 + i];
        gl.uniformMatrix4fv(prog.u_matrix, false, new Float32Array(m));
        gl.uniform1f(prog.u_m, e.mm); gl.uniform1f(prog.u_q, e.model.q);
        if (isReal && centerM) gl.uniform2f(prog.u_cam, (centerM.x - e.mx) / e.mm, -(centerM.y - e.my) / e.mm);
        gl.uniform3fv(prog.u_pal, e.pal); gl.uniform4fv(prog.u_win, e.winU); gl.uniform4fv(prog.u_rows, e.rowsU);
        // (key: false: a model whose roofs are its shape, a spire, a shell, a lattice: never the photo's roof on them)
        gl.uniform1f(prog.u_key, st.key && e.key !== false ? 1 : 0);
        // (modern: an airport's glass, metal and concrete, see the shader; the historic models never set it)
        gl.uniform1f(prog.u_modern, e.modern ? 1 : 0);
        if (terrain && e.drape && e.mbox) {
          gl.uniform1f(prog.u_drape, 1); gl.uniform1fv(prog.u_lift, liftOf(e, base));
          gl.uniform4f(prog.u_box, e.mbox[0], e.mbox[1], 1 / (e.mbox[2] - e.mbox[0]), 1 / (e.mbox[3] - e.mbox[1]));
        } else gl.uniform1f(prog.u_drape, 0);
        gl.uniform1f(prog.u_floor, !terrain && e.drape ? 1 : 0);
        if (fading) {
          // depth pre-pass so translucent fade shows only the front-most surface with no internal bleed
          gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
          drawOne(e);
          gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.EQUAL);
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          drawOne(e);
          gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
        } else {
          gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
          drawOne(e);
        }
      }
      gl.enable(gl.BLEND);
      gl.bindVertexArray(null);
    },
  };
  const SIGN = 1;
  function draw(m) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0); }
  map.addLayer(layer, beforeId?.());
  // under the looks' roof pass while one is on (their key needs it), back where it was without: checked as the style
  // changes (a move is one more styledata, then nothing to do)
  function place() {
    if (!map.getLayer("landmarks")) return;
    const want = beforeId?.(), o = map.getLayersOrder(), i = o.indexOf("landmarks");
    if (want && o[i + 1] !== want && map.getLayer(want)) map.moveLayer("landmarks", want);
    restSync();
  }
  map.on("styledata", place);

  // a tap on a model: its footprint, at the ground and at half and full height, as drawn in the last frame
  function project(x, y, zm) {
    const M = frameM, w = M[3] * x + M[7] * y + M[11] * zm + M[15];
    if (w <= 0) return null;
    const cx = (M[0] * x + M[4] * y + M[8] * zm + M[12]) / w, cy = (M[1] * x + M[5] * y + M[9] * zm + M[13]) / w;
    const cv = map.getCanvas();
    return [(cx + 1) / 2 * cv.clientWidth, (1 - cy) / 2 * cv.clientHeight];
  }
  function hit(pt) {
    if (!frameM) return false;
    for (const e of items) {
      if (e.state !== 2 || !inView(e, 0)) continue;
      for (const r of e.rings) for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        const ring = r.map(([x, y]) => project(x, y, f * e.h * e.mm));
        if (ring.some((p) => !p)) continue;
        if (inRing([pt.x, pt.y], ring)) { onTap?.(e); return true; }
      }
    }
    return false;
  }
  return {
    hit,
    // the map tiles' buildings and the building model's parts the loaded models stand in for
    hide: () => [...items.filter((e) => e.state === 2).flatMap((e) => e.hide), ...extra],
    covers(f) {
      const r = f.geometry?.coordinates?.[0];
      if (!r) return false;
      let x = 0, y = 0;
      for (let i = 0; i < r.length - 1; i++) { x += r[i][0]; y += r[i][1]; }
      x /= Math.max(1, r.length - 1); y /= Math.max(1, r.length - 1);
      for (const e of items) {
        if (e.state !== 2 || x < e.cbox[0] || x > e.cbox[2] || y < e.cbox[1] || y > e.cbox[3]) continue;
        if (e.cut.some((c) => inRing([x, y], c))) return true;
      }
      return false;
    },
    show(v) { on = v; map.triggerRepaint(); },
    add,
    // (for tests: each landmark's state, see load)
    state: () => Object.fromEntries(items.map((e) => [e.id, e.state])),
    list: () => items.map((e) => ({ id: e.id, state: e.state, box: e.box, cut: e.cut || [] })),
    remove() { map.off("moveend", look); map.off("moveend", onMove); map.off("idle", scan); map.off("sourcedata", onData); map.off("styledata", place); if (map.getLayer("landmarks")) map.removeLayer("landmarks"); if (map.getLayer("landmarks-rest")) { map.removeLayer("landmarks-rest"); map.removeSource("landmarks-rest"); } },
    place,
  };
}

function inRing([x, y], r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* ---------- the houses of the look Realistisch: one layer of our own, one material ----------
   Until now a house was four of MapLibre's extrusion layers on one footprint (ground floor, patterned wall,
   parapet, roof lid), its windows a picture tiled along each ring from wherever the tile cut it. That cannot be
   made free of seams: a house in two tiles is drawn by both, each with its own start of the picture; the parts of
   Vienna's building model share walls and stand in front of each other, each with its own window grid.
   Here every wall is drawn once (site/fassaden-bau.mjs works the cells out, in a worker), and the facade is laid
   out from the wall's own measures, from pictures this file draws itself once (BAKE_FS): whole windows between its corners, whole storeys
   under its cornice, a ground floor with shop fronts and gates, the plinth and the shade at the foot of the wall,
   lit by the sun of the hour, with lit rooms and shop windows toward the night and the haze of the distance.
   Twelve kinds (KINDS): Gruenderzeit/Altbau, Gemeindebau, Nachkrieg, Glas, Hof, Jugendstil, Barock/Altstadt,
   Backstein/Loft, Stein und Holz, Alpin, Mediterran, Halle; and no two houses of a kind the same (their bays,
   storeys, special floors, woodwork, paint, shop fronts, awnings, weather and lamps are each house's own).
   The roofs: where they do not wear the photo they are built (hip, gable, half-hip, mansard, shed, or flat behind
   a parapet with what stands on a flat roof), tiled, slated or in sheet metal (ROOF_FS).
   One instanced draw call for a cell's walls, one for its roofs, and close up one for the shade at the walls' feet. */
const ver = new URL(import.meta.url).search;
const BAU = new URL("./fassaden-bau.mjs" + ver, import.meta.url).href;
const { zoneAt } = await import(new URL("./boden.mjs" + ver, import.meta.url).href);
const { GRID, cutRect, ROOF_PAL } = await import(BAU);
const EARTH = 40075016.686, R = Math.PI / 180;
const mercX = (lng) => (lng + 180) / 360, mercY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
const CELL = GRID / 2 ** 15;   // a cell of the tiles' houses: a tile of zoom 15, about 800 m in Wien

const HEAD = `#version 300 es
precision highp float;
uniform mat4 u_m; uniform float u_invE; uniform float u_mpm; uniform float u_cl; uniform vec3 u_cam;
`;
/* the kinds of houses, in the order of KIND_NAMES in site/fassaden-bau.mjs (which picks a house's kind): a bay's
   width and a storey's height in metres (the pictures are drawn at these; every house then takes a little more or
   less of each), the ground floor's height (0: none), the cornice, a ground-floor bay's width, the piers at the
   wall's ends, the ground floor's family of pictures (GROUND) and the share of shops among its bays */
const KINDS = [
  { bay: 2.7, st: 3.7, eg: 4.4, cor: 0.55, sn: 3.3, mg: 0.42, gf: 0, shops: 0.62 },   // 0 Gruenderzeit, Altbau
  { bay: 2.9, st: 3.1, eg: 3.5, cor: 0.32, sn: 3.9, mg: 0.42, gf: 1, shops: 0.16 },   // 1 Gemeindebau
  { bay: 3.3, st: 2.95, eg: 3.5, cor: 0.32, sn: 3.9, mg: 0.42, gf: 2, shops: 0.42 },  // 2 Nachkrieg
  { bay: 1.5, st: 3.6, eg: 4.6, cor: 0.22, sn: 2.4, mg: 0.08, gf: 3, shops: 1 },      // 3 Glas
  { bay: 3.4, st: 2.9, eg: 0, cor: 0.32, sn: 3.9, mg: 0.42, gf: 1, shops: 0 },        // 4 Hof, Vorstadt
  { bay: 2.9, st: 3.6, eg: 4.4, cor: 0.6, sn: 3.4, mg: 0.42, gf: 0, shops: 0.55 },    // 5 Jugendstil
  { bay: 3.1, st: 3.5, eg: 4.0, cor: 0.5, sn: 3.6, mg: 0.55, gf: 0, shops: 0.38 },    // 6 Barock, Altstadt
  { bay: 2.6, st: 3.4, eg: 4.0, cor: 0.4, sn: 3.4, mg: 0.35, gf: 4, shops: 0.34 },    // 7 Backstein, Loft
  { bay: 2.4, st: 3.3, eg: 4.6, cor: 0.2, sn: 3.0, mg: 0.15, gf: 3, shops: 0.7 },     // 8 Stein und Holz, Brutalismus
  { bay: 3.2, st: 2.8, eg: 0, cor: 0.25, sn: 3.9, mg: 0.5, gf: 1, shops: 0 },         // 9 Alpin
  { bay: 2.8, st: 3.2, eg: 3.6, cor: 0.35, sn: 3.6, mg: 0.42, gf: 1, shops: 0.4 },    // 10 Mediterran
  { bay: 4.5, st: 4.2, eg: 0, cor: 0.3, sn: 3.9, mg: 0.3, gf: 4, shops: 0 },          // 11 Halle, Markt, Werkstatt
];
// the ground floors' families, [bay metres, height metres]: old stone, plain plaster, a post-war shop row, a glass lobby, brick and sheet metal
const GROUND = [[3.3, 4.4], [3.9, 3.5], [3.9, 3.5], [2.4, 4.6], [3.4, 4.0]];
const NK = KINDS.length, UPPER = NK * 2, LAYERS = UPPER + GROUND.length * 3, TEX = 256;
const arr = (k) => `float[${NK}](${KINDS.map((q) => q[k].toFixed(2)).join(", ")})`;
const TABLE = `const float K_BAY[${NK}] = ${arr("bay")}; const float K_ST[${NK}] = ${arr("st")}; const float K_EG[${NK}] = ${arr("eg")};
const float K_COR[${NK}] = ${arr("cor")}; const float K_SN[${NK}] = ${arr("sn")}; const float K_MG[${NK}] = ${arr("mg")};
const float K_GF[${NK}] = ${arr("gf")}; const float K_SHOPS[${NK}] = ${arr("shops")};
`;
// which picture a layer of the two arrays holds: the upper storeys two a kind (plain, special), then the ground floors three a family (a shop, a gate, a window)
const layerSpec = (layer) => (layer < UPPER ? { part: 0, kind: layer >> 1, v: layer & 1, size: [KINDS[layer >> 1].bay, KINDS[layer >> 1].st] } : { part: 1, kind: Math.floor((layer - UPPER) / 3), v: (layer - UPPER) % 3, size: GROUND[Math.floor((layer - UPPER) / 3)] });
const WALL_VS = HEAD + TABLE + `in vec4 a_seg; in vec4 a_dim; in vec4 a_col; in vec4 a_sty;
out vec2 v_uz; out vec3 v_rel; flat out vec4 v_w; flat out vec4 v_col; flat out vec3 v_sty; flat out vec2 v_n;
flat out vec4 v_lay; flat out vec4 v_lay2; flat out vec4 v_lay3;
void main() {
  float s = float(gl_VertexID & 1), t = float(gl_VertexID >> 1);
  vec2 d = a_seg.zw - a_seg.xy; float l = length(d);
  vec2 n = vec2(d.y, -d.x) / max(l, 1e-6);
  // (a wall seen from behind is not drawn: the camera on the house's side of its plane)
  if (dot(n, a_seg.xy - u_cam.xy) >= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 p = mix(a_seg.xy, a_seg.zw, s); float z = mix(a_dim.x, a_dim.y, t);
  float gnd = a_sty.w;
  float zDraw = z + gnd - ((gnd != 0.0 && a_dim.x < 0.6 && t < 0.5) ? 5.0 : 0.0);
  gl_Position = u_m * vec4(p.x * u_invE, -p.y * u_invE, zDraw * u_mpm, 1.0);
  v_uz = vec2(a_sty.z + s * l * u_cl, z);
  v_rel = vec3((p - u_cam.xy) * u_cl, zDraw - u_cam.z);
  v_w = a_dim; v_col = a_col; v_sty = a_sty.xyz; v_n = n;
  // the wall's own measures, once per wall: a ground floor where it stands on the street and is high enough, the
  // cornice where it reaches the part's top, between them whole storeys, along it whole bays between two piers.
  // No two houses the same: each takes its kind's bay, storey and ground floor a little wider or higher
  int kind = int(a_col.a + 0.5);
  float z0 = a_dim.x, z1 = a_dim.y, len = a_dim.w, seed = a_sty.x;
  bool ground = z0 < 0.6, top = z1 > a_dim.z - 0.05;
  float egN = K_EG[kind] * (0.95 + 0.12 * fract(seed * 5.3));
  float eg = (ground && egN > 0.5 && z1 - z0 > egN + 2.4) ? egN : 0.0;
  float cor = top ? K_COR[kind] : 0.0;
  float lo = z0 + eg + ((egN < 0.5 && ground) ? 0.4 : 0.0), hi = z1 - cor;
  float shN = K_ST[kind] * (0.94 + 0.13 * fract(seed * 3.17));
  float rows = floor((hi - lo) / shN + 0.35), sh = (hi - lo) / max(rows, 1.0);
  float bayN = K_BAY[kind] * (0.9 + 0.22 * fract(seed * 7.31));
  float mg = K_MG[kind];
  float bays = floor((len - 2.0 * mg) / bayN + 0.3), bw = (len - 2.0 * mg) / max(bays, 1.0);
  float sN = K_SN[kind] * (0.94 + 0.14 * fract(seed * 9.7)), sn = floor((len - 0.5) / sN + 0.3), sw = (len - 0.5) / max(sn, 1.0);
  v_lay = vec4(bw, bays, sh, rows); v_lay2 = vec4(lo, hi, eg, cor); v_lay3 = vec4(sw, sn, mg, 0.0);
}`;
const LIGHT = `uniform vec3 u_sun; uniform vec3 u_light; uniform vec3 u_amb; uniform vec3 u_sky; uniform vec3 u_hor; uniform vec3 u_fog;
uniform float u_fogK; uniform float u_night; uniform float u_fade;
float h1(float n) { return fract(sin(n * 127.1 + 31.7) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
/* the facade's pictures: one bay of one storey of every kind (plain and its special: the main floor with its round
   heads and balcony, the stairs' glass, a loggia, a frieze, a timber storey ...) and one bay of every ground floor
   family (a shop front, a gate, a window), worked out once by this shader into two small texture arrays with their
   mip levels; a wall then only looks its pixels up.
   A picture holds its colour in four parts, so one picture serves every house: what is the same on all (stone,
   shade), how much of the house's own wall shows (plaster, brick, cladding: the wall's shader gives it its grain),
   how much of its woodwork (window frames, timber, a shop's joinery) and how much of its paint (shutters, bands,
   tiles, a frieze). Everything here is drawn in metres: U across the bay, Z up the storey */
const QUAD_VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const BAKE_FS = `#version 300 es
precision highp float;
uniform int u_kind; uniform int u_part; uniform int u_var; uniform vec2 u_size;
in vec2 uv;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
float U, Z, BW, SH, PU, PZ;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// how much of a pixel's width w around x lies in [a, b]: an edge is never a staircase
float R(float a, float b, float x, float w) { return clamp((min(b, x + 0.5 * w) - max(a, x - 0.5 * w)) / w, 0.0, 1.0); }
float box(float a, float b, float c, float d) { return R(a, b, U, PU) * R(c, d, Z, PZ); }
// an opening with a round head: upright from z0 to the spring line zs, half an ellipse ar high over it
float arch(float c, float hw, float z0, float zs, float ar) {
  float x = (U - c) / hw, y = (Z - zs) / max(ar, 0.001), w = 1.5 * PZ / max(ar, 0.001);
  return max(box(c - hw, c + hw, z0, zs), step(zs, Z) * (1.0 - smoothstep(1.0 - w, 1.0 + w, sqrt(x * x + y * y))));
}
// a window: its frame over col, its glass out, in nu panes across and nz up; ar: the height of a round head
void window(inout vec3 col, inout float glass, vec3 fr, float u0, float u1, float z0, float z1, float ar, float fw, float nu, float nz) {
  float c = 0.5 * (u0 + u1), hw = 0.5 * (u1 - u0);
  float m = ar > 0.0 ? arch(c, hw, z0, z1 - ar, ar) : box(u0, u1, z0, z1);
  float inn = ar > 0.0 ? arch(c, hw - fw, z0 + fw, z1 - ar, ar - fw) : box(u0 + fw, u1 - fw, z0 + fw, z1 - fw);
  float pw = (u1 - u0 - 2.0 * fw) / nu, ph = (z1 - z0 - 2.0 * fw) / nz;
  float du = abs(fract((U - u0 - fw) / pw + 0.5) - 0.5) * pw, dz = abs(fract((Z - z0 - fw) / ph + 0.5) - 0.5) * ph;
  float bars = 1.0;
  if (nu > 1.5) bars *= smoothstep(0.022 - PU, 0.022 + PU, du);
  if (nz > 1.5) bars *= smoothstep(0.022 - PZ, 0.022 + PZ, dz);
  col = mix(col, fr, m);
  glass = max(glass * (1.0 - m), inn * bars);
}
// a shutter of slats in the paint c
void shutter(inout vec3 col, vec3 c, float u0, float u1, float z0, float z1) {
  float lv = 0.78 + 0.22 * R(0.0, 0.55, fract((Z - z0) / 0.085), PZ / 0.085);
  col = mix(col, c * mix(0.9, lv, box(u0 + 0.04, u1 - 0.04, z0 + 0.05, z1 - 0.05)), box(u0, u1, z0, z1));
}
// a railing of thin iron bars
float rail(float u0, float u1, float z0, float z1) {
  return box(u0, u1, z0, z1) * max(R(0.0, 0.024, mod(U - u0, 0.11), PU), max(R(z1 - 0.05, z1, Z, PZ), R(z0, z0 + 0.04, Z, PZ)));
}
vec3 bay(vec3 wall, vec3 trim, vec3 acc, out float glass, out float shop) {
  int kind = u_kind;
  float c = 0.5 * BW;
  vec3 col = wall, stucco = mix(wall, vec3(0.93, 0.90, 0.84), 0.6), white = vec3(0.90, 0.88, 0.83);
  glass = 0.0; shop = 0.0;
  if (u_part == 0) {
    if (kind == 0) {
      // Gruenderzeit: a string course at every floor, the windows in their stucco surrounds under a lintel; the main
      // floor round-headed under a pediment, a medallion below, a French balcony's iron railing
      float w = 1.16, z0 = 0.2 * SH, z1 = z0 + (u_var == 1 ? 0.6 : 0.55) * SH, u0 = c - 0.5 * w, u1 = c + 0.5 * w;
      col = mix(col, stucco, 0.85 * R(0.0, 0.17, Z, PZ));
      col *= 1.0 - 0.16 * R(0.17, 0.25, Z, PZ);
      if (u_var == 0) {
        col = mix(col, stucco, 0.9 * box(u0 - 0.15, u1 + 0.15, z0 - 0.12, z1 + 0.16));
        col = mix(col, stucco * 1.03, box(u0 - 0.24, u1 + 0.24, z1 + 0.16, z1 + 0.29));
        col *= 1.0 - 0.18 * box(u0 - 0.2, u1 + 0.2, z1 + 0.09, z1 + 0.16);
        col *= 1.0 - 0.22 * box(u0 - 0.2, u1 + 0.2, z0 - 0.2, z0 - 0.12);
        window(col, glass, trim, u0, u1, z0, z1, 0.0, 0.07, 2.0, 1.0);
      } else {
        float ar = 0.42, pz = z1 + 0.24, t = clamp((Z - pz) / 0.34, 0.0, 1.0), md = length(vec2(U - c, Z - 0.44));
        col = mix(col, stucco, 0.9 * arch(c, 0.5 * w + 0.16, z0 - 0.12, z1 - ar, ar + 0.16));
        col = mix(col, stucco * 1.04, R(pz, pz + 0.34, Z, PZ) * (1.0 - smoothstep(-PU, PU, abs(U - c) - (0.5 * w + 0.32) * (1.0 - t))));
        col *= 1.0 - 0.2 * box(u0 - 0.3, u1 + 0.3, z1 + 0.17, z1 + 0.24);
        col = mix(col, stucco * 1.03, 1.0 - smoothstep(0.16 - PU, 0.16 + PU, md));
        col *= 1.0 - 0.16 * (smoothstep(0.08 - PU, 0.08 + PU, md) - smoothstep(0.11 - PU, 0.11 + PU, md));
        window(col, glass, trim, u0, u1, z0, z1, ar, 0.07, 2.0, 1.0);
        float rl = rail(u0 - 0.08, u1 + 0.08, z0 - 0.02, z0 + 0.82);
        col = mix(col, acc, rl); glass *= 1.0 - rl;
      }
      float tr = box(u0, u1, z0 + 0.66 * (z1 - z0), z0 + 0.66 * (z1 - z0) + 0.06);
      glass *= 1.0 - tr;
    } else if (kind == 1) {
      // Gemeindebau: a plain frame round every window; the stairs' tower a strip of glass set back between two bands of the house's paint
      if (u_var == 0) {
        float w = 1.25, z0 = 0.29 * SH, z1 = z0 + 0.46 * SH;
        col = mix(col, stucco, 0.7 * box(c - 0.5 * w - 0.09, c + 0.5 * w + 0.09, z0 - 0.09, z1 + 0.09));
        window(col, glass, trim, c - 0.5 * w, c + 0.5 * w, z0, z1, 0.0, 0.06, 2.0, 1.0);
      } else {
        col = mix(col, acc, box(c - 0.74, c + 0.74, 0.0, SH));
        col = mix(col, wall * 0.78, box(c - 0.58, c + 0.58, 0.0, SH));
        window(col, glass, trim, c - 0.5, c + 0.5, 0.05, SH - 0.05, 0.0, 0.05, 2.0, 3.0);
      }
    } else if (kind == 2) {
      if (u_var == 0) {
        // Nachkrieg: a ribbon of windows over a spandrel of small tiles, the floor's edge of concrete
        float z0 = 0.31 * SH, z1 = z0 + 0.47 * SH, tp = BW / 27.0;
        float tile = 0.84 + 0.16 * R(0.0, 0.8, fract(U / tp), PU / tp) * R(0.0, 0.8, fract(Z / 0.12), PZ / 0.12);
        col = mix(col, acc * tile, box(0.0, BW, 0.1, z0 - 0.06));
        col = mix(col, vec3(0.80, 0.79, 0.76), R(0.0, 0.1, Z, PZ));
        window(col, glass, trim, 0.12, BW - 0.12, z0, z1, 0.0, 0.06, 3.0, 1.0);
      } else {
        // a balcony: the niche with its door, the slab's edge, a balustrade in the house's paint under a rail
        col = mix(col, vec3(0.17, 0.17, 0.18), 0.92 * box(0.2, BW - 0.2, 0.14, 0.9 * SH));
        window(col, glass, trim, 0.55, BW - 0.55, 0.14, 0.84 * SH, 0.0, 0.06, 2.0, 1.0);
        float bal = box(0.1, BW - 0.1, 0.16, 1.08);
        col = mix(col, acc * 0.9, bal); glass *= 1.0 - bal;
        col = mix(col, vec3(0.78, 0.77, 0.74), box(0.06, BW - 0.06, 0.0, 0.16));
        col = mix(col, vec3(0.74, 0.74, 0.72), box(0.1, BW - 0.1, 1.04, 1.1));
      }
    } else if (kind == 3) {
      // Glas: a pane between two mullions over a spandrel band (the special: glass from floor to ceiling)
      float sp = u_var == 0 ? 0.95 : 0.3;
      col = trim;
      col = mix(col, mix(wall * 0.55, vec3(0.16, 0.19, 0.22), 0.4), box(0.035, BW - 0.035, 0.05, sp - 0.04));
      glass = box(0.035, BW - 0.035, sp, SH - 0.03);
    } else if (kind == 4) {
      // Hof, Vorstadt: shutters beside the window in the house's paint (the special: none)
      float u0 = c - 0.55, u1 = c + 0.55, z0 = 0.30 * SH, z1 = z0 + 0.44 * SH;
      if (u_var == 0) { shutter(col, acc, u0 - 0.44, u0 - 0.03, z0, z1); shutter(col, acc, u1 + 0.03, u1 + 0.44, z0, z1); }
      col = mix(col, stucco, 0.6 * box(u0 - 0.08, u1 + 0.08, z0 - 0.1, z0));
      window(col, glass, trim, u0, u1, z0, z1, 0.0, 0.07, 2.0, 1.0);
      glass *= 1.0 - box(u0, u1, z0 + 0.68 * (z1 - z0), z0 + 0.68 * (z1 - z0) + 0.06);
    } else if (kind == 5) {
      // Jugendstil: three slender lights, the middle one taller, small panes at their heads; tiles under the sill,
      // lines of the Secession hanging from above; the top floor under a frieze of rings
      float z0 = 0.2 * SH, z1 = z0 + (u_var == 1 ? 0.48 : 0.58) * SH;
      col = mix(col, stucco, 0.85 * box(c - 1.0, c + 1.0, z0 - 0.1, z1 + 0.28));
      float sq = step(0.5, fract((floor(U / 0.09) + floor(Z / 0.09)) * 0.5));
      col = mix(col, mix(white, acc, sq), box(c - 0.86, c + 0.86, 0.2, z0 - 0.16));
      window(col, glass, trim, c - 0.88, c - 0.5, z0, z1, 0.0, 0.05, 1.0, 1.0);
      window(col, glass, trim, c - 0.4, c + 0.4, z0, z1 + 0.16, 0.0, 0.05, 2.0, 1.0);
      window(col, glass, trim, c + 0.5, c + 0.88, z0, z1, 0.0, 0.05, 1.0, 1.0);
      glass *= 1.0 - box(c - 0.9, c + 0.9, z1 - 0.42, z1 - 0.37);
      float ln = max(R(0.14, 0.17, U, PU), max(R(0.22, 0.25, U, PU), R(0.30, 0.33, U, PU))) + max(R(BW - 0.17, BW - 0.14, U, PU), max(R(BW - 0.25, BW - 0.22, U, PU), R(BW - 0.33, BW - 0.30, U, PU)));
      if (u_var == 0) col = mix(col, acc, 0.8 * ln * R(0.62 * SH, SH, Z, PZ));
      else {
        float fp = BW / 6.0, fd = length(vec2((fract(U / fp) - 0.5) * fp, Z - (SH - 0.36)));
        col = mix(col, stucco * 1.02, R(SH - 0.66, SH - 0.06, Z, PZ));
        col = mix(col, acc, max(smoothstep(0.10 - PU, 0.10 + PU, fd) - smoothstep(0.15 - PU, 0.15 + PU, fd), 1.0 - smoothstep(0.04 - PU, 0.04 + PU, fd)));
        col = mix(col, acc, max(R(SH - 0.66, SH - 0.61, Z, PZ), R(SH - 0.11, SH - 0.06, Z, PZ)));
      }
    } else if (kind == 6) {
      // Barock, Altstadt: a window set deep in a stone surround with ears, painted shutters beside it; the main
      // floor round-headed under a keystone, a painted line round its surround
      float w = 1.05, z0 = 0.24 * SH, z1 = z0 + 0.52 * SH, u0 = c - 0.5 * w, u1 = c + 0.5 * w, ar = u_var == 1 ? 0.46 : 0.0;
      vec3 stone = mix(wall, vec3(0.88, 0.85, 0.78), 0.75);
      if (u_var == 0) {
        shutter(col, acc, u0 - 0.66, u0 - 0.2, z0, z1); shutter(col, acc, u1 + 0.2, u1 + 0.66, z0, z1);
        col = mix(col, stone, box(u0 - 0.17, u1 + 0.17, z0 - 0.14, z1 + 0.17));
        col = mix(col, stone, box(u0 - 0.26, u1 + 0.26, z1 - 0.06, z1 + 0.17));
      } else {
        col = mix(col, acc, arch(c, 0.5 * w + 0.27, z0 - 0.14, z1 - ar, ar + 0.27));
        col = mix(col, wall, arch(c, 0.5 * w + 0.23, z0 - 0.14, z1 - ar, ar + 0.23));
        col = mix(col, stone, arch(c, 0.5 * w + 0.17, z0 - 0.14, z1 - ar, ar + 0.17));
        col = mix(col, stone * 1.05, box(c - 0.1, c + 0.1, z1 + 0.02, z1 + 0.34));
      }
      col *= 1.0 - 0.2 * box(u0 - 0.22, u1 + 0.22, z0 - 0.22, z0 - 0.14);
      window(col, glass, trim, u0, u1, z0, z1, ar, 0.07, 2.0, 3.0);
      // (the depth of the wall: its shade on the glass, along one side and under the head)
      float rv = max(box(u0 + 0.07, u0 + 0.2, z0 + 0.07, z1 - ar), u_var == 0 ? box(u0 + 0.07, u1 - 0.07, z1 - 0.2, z1 - 0.07) : 0.0);
      col = mix(col, vec3(0.10, 0.10, 0.11), 0.6 * rv); glass *= 1.0 - 0.6 * rv;
    } else if (kind == 7) {
      // Backstein: steel windows of many panes under an arch of bricks on edge, a sill of stone; the special a
      // loft's or a factory's wide window
      float w = u_var == 1 ? 2.0 : 1.1, z0 = u_var == 1 ? 0.55 : 0.24 * SH, z1 = u_var == 1 ? SH - 0.5 : z0 + 0.56 * SH, ar = u_var == 1 ? 0.26 : 0.2, u0 = c - 0.5 * w, u1 = c + 0.5 * w;
      col = mix(col, wall * 0.76, arch(c, 0.5 * w + 0.24, z1 - ar, z1 - ar, ar + 0.24));
      col = mix(col, acc, box(u0 - 0.1, u1 + 0.1, z0 - 0.13, z0));
      if (u_var == 0) col = mix(col, acc, 0.8 * R(0.0, 0.1, Z, PZ));
      window(col, glass, trim, u0, u1, z0, z1, ar, 0.05, u_var == 1 ? 5.0 : 2.0, u_var == 1 ? 5.0 : 4.0);
    } else if (kind == 8) {
      if (u_var == 0) {
        // Stein und Holz: a window from floor to ceiling, off the bay's middle, deep in the wall
        float u0 = 0.3, u1 = 1.42, z0 = 0.1, z1 = SH - 0.3;
        col = mix(col, vec3(0.13, 0.13, 0.14), box(u0 - 0.14, u0, z0, z1));
        window(col, glass, vec3(0.20, 0.21, 0.23), u0, u1, z0, z1, 0.0, 0.045, 1.0, 1.0);
      } else {
        // a bay behind upright fins of timber or bronze
        float fp = BW / 12.0, fin = R(0.0, 0.07, mod(U, fp), PU) * R(0.04, SH - 0.04, Z, PZ), back = box(0.06, BW - 0.06, 0.1, SH - 0.1);
        col = mix(col, vec3(0.15, 0.16, 0.17), back);
        glass = 0.55 * back * (1.0 - fin);
        col = mix(col, trim, fin);
      }
    } else if (kind == 9) {
      // Alpin: white plaster below, its windows in a painted surround between shutters; the storeys above in timber
      // behind a wooden balcony with its flower boxes
      float u0 = c - 0.5, u1 = c + 0.5, z0 = 0.34 * SH, z1 = z0 + 0.45 * SH;
      if (u_var == 1) col = trim;
      else col = mix(col, vec3(0.95, 0.93, 0.88), 0.8 * box(u0 - 0.1, u1 + 0.1, z0 - 0.1, z1 + 0.1));
      shutter(col, acc, u0 - 0.5, u0 - 0.04, z0, z1); shutter(col, acc, u1 + 0.04, u1 + 0.5, z0, z1);
      window(col, glass, vec3(0.92, 0.90, 0.85), u0, u1, z0, z1, 0.0, 0.07, 2.0, 2.0);
      if (u_var == 1) {
        float bp = BW / 20.0, bal = R(0.1, 1.0, Z, PZ), fb = box(0.15, BW - 0.15, 1.0, 1.2), cell = h2(vec2(floor(U / 0.09), floor(Z / 0.07)));
        col = mix(col, trim * (0.7 + 0.2 * R(0.0, 0.8, fract(U / bp), PU / bp)), bal); glass *= 1.0 - bal;
        col = mix(col, trim * 0.55, R(0.0, 0.1, Z, PZ));
        col = mix(col, cell < 0.4 ? vec3(0.78, 0.14, 0.16) : cell < 0.55 ? vec3(0.86, 0.38, 0.50) : vec3(0.22, 0.42, 0.18), fb); glass *= 1.0 - fb;
      }
    } else if (kind == 10) {
      // Mediterran: a tall window between slatted shutters; the special a French door behind a balcony of wrought iron
      float u0 = c - 0.475, u1 = c + 0.475, z0 = u_var == 1 ? 0.14 : 0.28 * SH, z1 = z0 + (u_var == 1 ? 2.3 : 0.58 * SH);
      col = mix(col, stucco * 1.02, box(u0 - 0.1, u1 + 0.1, z0 - 0.08, z1 + 0.12));
      shutter(col, acc, u0 - 0.5, u0 - 0.03, z0, z1); shutter(col, acc, u1 + 0.03, u1 + 0.5, z0, z1);
      window(col, glass, trim, u0, u1, z0, z1, 0.0, 0.06, 2.0, u_var == 1 ? 3.0 : 2.0);
      if (u_var == 1) {
        col = mix(col, vec3(0.80, 0.77, 0.70), box(u0 - 0.3, u1 + 0.3, 0.02, 0.14));
        float rl = rail(u0 - 0.28, u1 + 0.28, 0.14, 1.05);
        col = mix(col, vec3(0.13, 0.13, 0.14), rl); glass *= 1.0 - rl;
      }
    } else {
      // Halle, Markt, Werkstatt: a band of windows high under the eave; the special a rolling door of slats
      if (u_var == 0) window(col, glass, vec3(0.30, 0.32, 0.34), 0.35, BW - 0.35, 0.66 * SH, 0.86 * SH, 0.0, 0.05, 6.0, 1.0);
      else {
        col = mix(col, vec3(0.30, 0.31, 0.33), box(0.5, BW - 0.5, 0.0, 0.74 * SH + 0.1));
        col = mix(col, trim * (0.84 + 0.16 * R(0.0, 0.7, fract(Z / 0.11), PZ / 0.11)), box(0.6, BW - 0.6, 0.0, 0.74 * SH));
      }
    }
  } else {
    // a bay of a ground floor (kind: its family): a shop front (0), a gate or a door (1), a window (2)
    if (kind == 0) { col = mix(wall * 0.84, vec3(0.62, 0.60, 0.56), 0.3); col *= 1.0 - 0.2 * R(0.0, 0.11, fract(Z / 0.46), PZ / 0.46); }
    else if (kind == 3) col = vec3(0.52, 0.55, 0.57);
    else col = wall * (kind == 2 ? 0.84 : kind == 4 ? 0.9 : 0.92);
    if (kind != 3) { col = mix(col, stucco * 0.96, (kind == 0 ? 0.9 : 0.5) * R(SH - 0.3, SH, Z, PZ)); col *= 1.0 - 0.18 * R(SH - 0.4, SH - 0.3, Z, PZ); }
    if (u_var == 1) {
      if (kind == 0 || kind == 1) {
        // a gate under a round arch: wood in the bay's joinery colour, a glazed light in its head
        float hw = kind == 0 ? min(0.44 * BW, 0.95) : 0.72, ar = 0.8 * hw, gt = kind == 0 ? min(3.3, SH - 0.75) : 2.7;
        float door = arch(c, hw, 0.08, gt - ar, ar);
        col = mix(col, stucco, 0.8 * arch(c, hw + 0.17, 0.0, gt - ar, ar + 0.17));
        col = mix(col, trim * (1.0 - 0.25 * R(c - 0.03, c + 0.03, U, PU)) * (0.86 + 0.14 * R(0.0, 0.7, fract(U / (hw * 0.5)), PU / (hw * 0.5))), door);
        glass = door * step(gt - ar + 0.04, Z) * arch(c, hw - 0.1, gt - ar, gt - ar, ar - 0.1) * smoothstep(0.02 - PU, 0.02 + PU, abs(U - c));
      } else if (kind == 4) {
        // a rolling door of slats in a steel frame
        col = mix(col, vec3(0.26, 0.27, 0.29), box(c - 1.42, c + 1.42, 0.0, SH - 0.88));
        col = mix(col, trim * (0.84 + 0.16 * R(0.0, 0.7, fract(Z / 0.11), PZ / 0.11)), box(c - 1.32, c + 1.32, 0.0, SH - 0.98));
      } else {
        // glass doors under a canopy
        float top = kind == 3 ? SH - 0.6 : 2.35;
        col = mix(col, kind == 3 ? vec3(0.22, 0.23, 0.25) : vec3(0.70, 0.71, 0.72), box(c - 0.98, c + 0.98, 0.0, top + 0.08));
        window(col, glass, kind == 3 ? vec3(0.22, 0.23, 0.25) : vec3(0.70, 0.71, 0.72), c - 0.9, c + 0.9, 0.06, top, 0.0, 0.05, 2.0, kind == 3 ? 2.0 : 1.0);
        col = mix(col, vec3(0.80, 0.79, 0.76), box(c - 1.3, c + 1.3, top + 0.12, top + 0.26));
        col *= 1.0 - 0.25 * box(c - 1.3, c + 1.3, top + 0.02, top + 0.12);
      }
    } else if (u_var == 0) {
      if (kind == 3) {
        // a lobby's glass, two storeys high
        window(col, glass, vec3(0.30, 0.32, 0.34), 0.03, BW - 0.03, 0.1, SH - 0.5, 0.0, 0.05, 1.0, 2.0);
      } else if (kind == 2) {
        // a post-war shop row: glass nearly from wall to wall in thin metal, the sign's band over it
        col = mix(col, acc, box(0.0, BW, SH - 0.86, SH - 0.4));
        col = mix(col, acc * 0.6 + 0.4, box(0.25 * BW, 0.75 * BW, SH - 0.74, SH - 0.52));
        col *= 1.0 - 0.3 * box(0.0, BW, SH - 0.96, SH - 0.86);
        window(col, glass, vec3(0.72, 0.73, 0.74), 0.1, BW - 0.1, 0.16, SH - 0.96, 0.0, 0.05, 3.0, 1.0);
      } else if (kind == 4) {
        // a workshop's window of many panes under a flat arch
        col = mix(col, wall * 0.76, arch(c, 0.5 * BW - 0.2, SH - 1.35, SH - 1.35, 0.5));
        window(col, glass, trim, 0.42, BW - 0.42, 0.9, SH - 1.1, 0.25, 0.05, 4.0, 3.0);
      } else {
        // a shop front in its joinery: the window over a panelled base, the sign's board over it
        float t1 = SH - 1.05, open = box(0.07 * BW, 0.93 * BW, 0.48, t1), pw = 0.86 * BW, pu = (U - 0.07 * BW) / pw;
        col = mix(col, trim, box(0.04 * BW, 0.96 * BW, t1 + 0.04, SH - 0.42));
        col = mix(col, trim * 1.25 + 0.05, 0.9 * box(0.2 * BW, 0.8 * BW, t1 + 0.2, SH - 0.58));
        col = mix(col, trim * 0.9, max(open, box(0.07 * BW, 0.93 * BW, 0.08, 0.48)));
        glass = open * R(0.07 / pw, 1.0 - 0.07 / pw, pu, PU / pw) * R(0.56, t1 - 0.07, Z, PZ) * (1.0 - R(0.62 - 0.03 / pw, 0.62 + 0.03 / pw, pu, PU / pw));
      }
      shop = glass;
    } else {
      if (kind == 0) {
        // a round-headed window in its surround
        float w2 = min(0.4 * BW, 0.62);
        col = mix(col, stucco, 0.7 * arch(c, w2 + 0.12, 1.03, SH - 1.2 - 0.8 * w2, 0.8 * w2 + 0.12));
        window(col, glass, white, c - w2, c + w2, 1.15, SH - 1.2, 0.8 * w2, 0.07, 2.0, 1.0);
      } else if (kind == 2) window(col, glass, vec3(0.72, 0.73, 0.74), 0.3, BW - 0.3, 1.45, SH - 1.0, 0.0, 0.05, 3.0, 1.0);
      else if (kind == 3) {
        col = mix(col, vec3(0.34, 0.36, 0.38), box(0.03, BW - 0.03, 0.1, 0.95));
        window(col, glass, vec3(0.30, 0.32, 0.34), 0.03, BW - 0.03, 0.95, SH - 0.5, 0.0, 0.05, 1.0, 1.0);
      } else if (kind == 4) {
        col = mix(col, wall * 0.76, arch(c, 0.84, SH - 1.2, SH - 1.2, 0.36));
        window(col, glass, trim, c - 0.62, c + 0.62, 1.3, SH - 1.0, 0.16, 0.05, 3.0, 3.0);
      } else {
        float w2 = min(0.4 * BW, 0.62);
        col = mix(col, stucco, 0.7 * box(c - w2 - 0.12, c + w2 + 0.12, 1.03, SH - 1.08));
        window(col, glass, white, c - w2, c + w2, 1.15, SH - 1.2, 0.0, 0.07, 2.0, 1.0);
      }
    }
  }
  return col;
}
void main() {
  BW = u_size.x; SH = u_size.y; U = uv.x * BW; Z = uv.y * SH; PU = BW / ${TEX}.0; PZ = SH / ${TEX}.0;
  float g, sp, x;
  vec3 a = bay(vec3(0.0), vec3(0.0), vec3(0.0), g, sp), b = bay(vec3(1.0), vec3(0.0), vec3(0.0), x, x), c = bay(vec3(0.0), vec3(1.0), vec3(0.0), x, x), d = bay(vec3(0.0), vec3(0.0), vec3(1.0), x, x);
  o0 = vec4(a, clamp(b.r - a.r, 0.0, 1.0));
  o1 = vec4(g, sp, clamp(c.r - a.r, 0.0, 1.0), clamp(d.r - a.r, 0.0, 1.0));
}`;
// (for the checks: the pictures' shader and what each layer holds)
export const BAKE_CHECK = { vs: QUAD_VS, fs: BAKE_FS, layers: LAYERS, upper: UPPER, tex: TEX, spec: layerSpec, kinds: KINDS };
const WALL_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
` + LIGHT + TABLE + `uniform sampler2DArray u_t0; uniform sampler2DArray u_t1;
in vec2 v_uz; in vec3 v_rel; flat in vec4 v_w; flat in vec4 v_col; flat in vec3 v_sty; flat in vec2 v_n;
flat in vec4 v_lay; flat in vec4 v_lay2; flat in vec4 v_lay3;
out vec4 o;
// a house's woodwork (window frames; steel, fins, timber, a hall's doors by kind) and its paint (shutters, bands, tiles, a frieze, a sign)
vec3 frames(float p) { return p < 0.52 ? vec3(0.90, 0.88, 0.83) : p < 0.68 ? vec3(0.82, 0.78, 0.68) : p < 0.82 ? vec3(0.30, 0.21, 0.15) : p < 0.92 ? vec3(0.22, 0.24, 0.26) : vec3(0.22, 0.33, 0.26); }
vec3 paint(float p) { return p < 0.26 ? vec3(0.20, 0.34, 0.24) : p < 0.44 ? vec3(0.42, 0.14, 0.13) : p < 0.60 ? vec3(0.30, 0.40, 0.50) : p < 0.74 ? vec3(0.70, 0.52, 0.22) : p < 0.88 ? vec3(0.52, 0.60, 0.48) : vec3(0.36, 0.25, 0.17); }
vec3 trimOf(int k, float p) {
  if (k == 3) return p < 0.45 ? vec3(0.16, 0.18, 0.20) : p < 0.8 ? vec3(0.60, 0.63, 0.65) : vec3(0.35, 0.27, 0.18);
  if (k == 7) return p < 0.45 ? vec3(0.12, 0.13, 0.14) : p < 0.65 ? vec3(0.14, 0.22, 0.18) : p < 0.85 ? vec3(0.36, 0.14, 0.11) : vec3(0.86, 0.84, 0.78);
  if (k == 8) return p < 0.35 ? vec3(0.55, 0.38, 0.22) : p < 0.6 ? vec3(0.38, 0.30, 0.20) : p < 0.8 ? vec3(0.20, 0.21, 0.23) : vec3(0.66, 0.50, 0.32);
  if (k == 9) return p < 0.35 ? vec3(0.52, 0.33, 0.19) : p < 0.6 ? vec3(0.33, 0.21, 0.13) : p < 0.8 ? vec3(0.45, 0.41, 0.36) : vec3(0.62, 0.43, 0.24);
  if (k == 11) return p < 0.35 ? vec3(0.55, 0.57, 0.60) : p < 0.55 ? vec3(0.20, 0.33, 0.50) : p < 0.72 ? vec3(0.20, 0.38, 0.28) : p < 0.86 ? vec3(0.55, 0.18, 0.14) : vec3(0.85, 0.85, 0.82);
  if (k == 1 && p > 0.86) return vec3(0.55, 0.20, 0.16);
  return frames(p);
}
vec3 accOf(int k, float p) {
  if (k == 0) return p < 0.7 ? vec3(0.15, 0.16, 0.17) : vec3(0.20, 0.26, 0.22);
  if (k == 1) return p < 0.3 ? vec3(0.62, 0.30, 0.20) : p < 0.55 ? vec3(0.76, 0.58, 0.26) : p < 0.78 ? vec3(0.72, 0.22, 0.14) : vec3(0.20, 0.36, 0.27);
  if (k == 2) return p < 0.3 ? vec3(0.80, 0.74, 0.62) : p < 0.5 ? vec3(0.36, 0.62, 0.62) : p < 0.68 ? vec3(0.78, 0.62, 0.30) : p < 0.86 ? vec3(0.48, 0.58, 0.68) : vec3(0.62, 0.33, 0.25);
  if (k == 5) return p < 0.45 ? vec3(0.78, 0.62, 0.22) : p < 0.72 ? vec3(0.45, 0.47, 0.24) : vec3(0.20, 0.45, 0.45);
  if (k == 7) return p < 0.5 ? vec3(0.82, 0.78, 0.70) : p < 0.8 ? vec3(0.70, 0.42, 0.28) : vec3(0.88, 0.84, 0.74);
  if (k == 10) return p < 0.3 ? vec3(0.42, 0.52, 0.42) : p < 0.52 ? vec3(0.36, 0.46, 0.56) : p < 0.7 ? vec3(0.36, 0.25, 0.17) : p < 0.86 ? vec3(0.20, 0.42, 0.42) : vec3(0.55, 0.24, 0.18);
  if (k == 11) return p < 0.3 ? vec3(0.70, 0.16, 0.14) : p < 0.55 ? vec3(0.16, 0.32, 0.56) : p < 0.75 ? vec3(0.85, 0.70, 0.15) : vec3(0.18, 0.42, 0.28);
  return paint(p);
}
// an awning's cloth, a sign's ground
vec3 cloth(float p) { return p < 0.24 ? vec3(0.66, 0.16, 0.14) : p < 0.44 ? vec3(0.16, 0.36, 0.24) : p < 0.62 ? vec3(0.16, 0.22, 0.42) : p < 0.8 ? vec3(0.82, 0.62, 0.20) : vec3(0.42, 0.12, 0.18); }
void main() {
  if (u_fade < 1.0 && h2(gl_FragCoord.xy) > u_fade) discard;
  float z0 = v_w.x, z1 = v_w.y, len = v_w.w, u = v_uz.x, z = v_uz.y;
  vec2 du = vec2(dFdx(u), dFdy(u)), dz = vec2(dFdx(z), dFdy(z));
  float fz = max(abs(dz.x) + abs(dz.y), 1e-4), fp = max(fz, abs(du.x) + abs(du.y));
  int kind = int(v_col.a + 0.5), gf = int(K_GF[kind] + 0.5);
  float seed = v_sty.x, wseed = v_sty.y, hs = fract(seed * 11.3), hs2 = fract(seed * 29.7), mode = floor(fract(seed * 23.7) * 4.0);
  float bw = v_lay.x, sh = v_lay.z, lo = v_lay2.x, hi = v_lay2.y, eg = v_lay2.z, cor = v_lay2.w, sw = v_lay3.x, mg = v_lay3.z;
  vec3 wall = v_col.rgb;
  bool ground = z0 < 0.6, orn = kind == 0 || kind == 5 || kind == 6, office = kind == 3 || kind == 8;
  // the wall's own stuff, no two houses weathered alike: plaster with its grain and its stains, bricks in their
  // mortar, panels of stone, sheet metal. fine, mid: close enough to tell a brick, a panel
  float fine = 1.0 - smoothstep(0.012, 0.05, fp), mid = 1.0 - smoothstep(0.03, 0.14, fp);
  // (the stains: two slow waves across the wall, cheap on every pixel; the grain only where it can be seen)
  vec3 wallM = wall * (0.99 + 0.06 * sin(u * 0.83 + seed * 61.0) * sin(z * 0.37 + wseed * 7.0 + u * 0.21));
  if (mid <= 0.0) { /* too far to tell the stuff of the wall */ }
  else if (kind == 7 || (kind == 11 && wall.r > 1.5 * wall.b)) {
    float row = floor(z / 0.085), bu = u / 0.25 + 0.5 * mod(row, 2.0);
    float m = max(1.0 - smoothstep(0.0, 0.16, fract(z / 0.085)), 1.0 - smoothstep(0.0, 0.06, fract(bu)));
    wallM = mix(wallM * 0.97, mix(wallM * (0.86 + 0.26 * h2(vec2(floor(bu), row + seed * 91.0))), vec3(0.78, 0.74, 0.68), 0.62 * m), fine);
  } else if (kind == 8) {
    float row = floor(z / 0.62), pu = u / 1.24 + 0.5 * mod(row, 2.0);
    float j = max(1.0 - smoothstep(0.0, 0.04, fract(z / 0.62)), 1.0 - smoothstep(0.0, 0.02, fract(pu)));
    wallM *= mix(1.0, (0.94 + 0.1 * h2(vec2(floor(pu), row + seed * 13.0))) * (1.0 - 0.32 * j), mid);
  } else if (kind == 11) wallM *= 0.93 + 0.07 * mid * sin(u * 31.4);
  else if (kind != 3 && fine > 0.0) wallM *= 1.0 + 0.06 * fine * (h2(floor(vec2(u, z) * 24.0)) - 0.5);
  vec3 col = wallM, stucco = mix(wallM, vec3(0.93, 0.90, 0.84), orn ? 0.66 : 0.4), shopC = vec3(1.0, 0.84, 0.60);
  float glass = 0.0, lit = 0.0, shop = 0.0, iu = 0.0, iz = 0.0, stair = 0.0;
  if (eg > 0.0 && z < z0 + eg) {
    // the ground floor: its bays from the pictures (a shop, a gate or a window, by the bay's own number), the piers
    // at the wall's ends plain, the plinth along all of it
    float ez = z - z0;
    col = gf == 0 ? mix(wallM * 0.84, vec3(0.62, 0.60, 0.56), 0.3) : gf == 3 ? vec3(0.52, 0.55, 0.57) : wallM * (gf == 2 ? 0.84 : gf == 4 ? 0.9 : 0.92);
    if (v_lay3.y > 0.5 && u > 0.25 && u < len - 0.25) {
      float scu = (u - 0.25) / sw;
      iu = floor(scu);
      float k = h2(vec2(iu * 3.1 + wseed * 57.0, seed * 13.0)), k2 = fract(k * 77.7), k3 = fract(k * 331.3), k4 = fract(k * 517.9);
      float shops = K_SHOPS[kind];
      float var = gf == 3 ? (k < 0.13 ? 1.0 : k < 0.13 + 0.87 * shops ? 0.0 : 2.0) : k < 0.15 ? 1.0 : k < 0.15 + shops ? 0.0 : 2.0;
      vec3 q = vec3(scu, ez / eg, float(${UPPER} + gf * 3) + var);
      vec4 t0 = textureGrad(u_t0, q, vec2(du.x / sw, dz.x / eg), vec2(du.y / sw, dz.y / eg)), t1 = textureGrad(u_t1, q, vec2(du.x / sw, dz.x / eg), vec2(du.y / sw, dz.y / eg));
      // a bay's joinery: a gate's dark timber or paint; a shop's green, oxblood, anthracite, navy, dark timber or a bank's stone
      vec3 trim = var > 0.5 ? (k2 < 0.5 ? vec3(0.25, 0.17, 0.11) : k2 < 0.75 ? vec3(0.16, 0.22, 0.18) : k2 < 0.9 ? vec3(0.34, 0.13, 0.11) : vec3(0.42, 0.40, 0.36))
        : k2 < 0.22 ? vec3(0.17, 0.24, 0.20) : k2 < 0.42 ? vec3(0.30, 0.14, 0.13) : k2 < 0.58 ? vec3(0.16, 0.17, 0.19) : k2 < 0.72 ? vec3(0.15, 0.20, 0.30) : k2 < 0.86 ? vec3(0.24, 0.16, 0.10) : vec3(0.62, 0.59, 0.52);
      if (gf == 4) trim = trimOf(var > 0.5 && var < 1.5 ? 11 : 7, k2);
      vec3 sgn = cloth(k4);
      col = t0.rgb + wallM * t0.a + trim * t1.b + sgn * t1.a;
      glass = t1.r; shop = t1.g * step(k2, 0.8);
      lit = (glass - t1.g) * step(fract(k * 31.3), 0.45 * u_night) * 0.7;
      // (a modern shop's light is white, an old one's warm)
      if (gf >= 2 && k3 > 0.45) shopC = vec3(0.94, 0.96, 1.0);
      // a striped awning over some shop windows, each its own cloth
      if (var < 0.5 && gf != 3 && gf != 4 && k3 < (gf == 2 ? 0.5 : 0.32)) {
        float su = fract(scu), a1 = eg - (gf == 2 ? 0.9 : 1.0), a0 = a1 - 0.7;
        float m = smoothstep(0.05, 0.05 + 2.0 * fp / sw, su) * (1.0 - smoothstep(0.95 - 2.0 * fp / sw, 0.95, su)) * smoothstep(a0 - fz, a0 + fz, ez) * (1.0 - smoothstep(a1 - fz, a1 + fz, ez));
        float st = mix(0.5, step(0.5, fract(su * sw / 0.32)), mid) * step(0.25, k4 * 7.0 - floor(k4 * 7.0));
        vec3 ac = mix(sgn, vec3(0.93, 0.91, 0.85), st) * mix(0.66, 1.0, smoothstep(a0 + 0.1, a0 + 0.2, ez)) * mix(0.9, 1.06, (ez - a0) / 0.7);
        col = mix(col, ac, m); glass *= 1.0 - m; shop *= 1.0 - 0.6 * m;
      }
    }
    // the plinth: stone; under a southern house a band of tiles
    float ph = kind == 0 || kind == 6 ? 0.62 : kind == 10 ? 0.9 : gf == 3 ? 0.14 : 0.42;
    vec3 pc = mix(vec3(0.36, 0.35, 0.34), wall * 0.5, 0.35);
    if (kind == 10) pc = mix(accOf(10, hs2) * 0.75 + 0.12, vec3(0.86, 0.82, 0.72), mid * step(0.5, fract((floor(u / 0.2) + floor(ez / 0.2)) * 0.5)) * 0.7);
    col = mix(col, pc, 0.92 * (1.0 - smoothstep(ph - fz, ph + fz, ez)) * (1.0 - glass));
  } else if (v_lay.y > 0.5 && v_lay.w > 0.5 && u > mg && u < len - mg && z > lo && z < hi) {
    // the storeys above: every bay from the pictures; which bays and floors wear the kind's special picture is the
    // house's own choice (mode), so two houses of one kind still differ
    float cu = (u - mg) / bw, cz = (z - lo) / sh, bays = v_lay.y, rows = v_lay.w;
    iu = floor(cu); iz = floor(cz);
    float hb = h2(vec2(iu * 3.7 + wseed * 41.0, seed * 17.0)), hw = h2(vec2(iu * 1.7 + wseed * 311.0, iz * 2.3 + seed * 97.0));
    float mid0 = step(abs(iu - 0.5 * (bays - 1.0)), 0.6), first = step(iz, 0.5), last = step(rows - 1.5, iz), var = 0.0;
    if (kind == 0) var = mode < 1.0 ? first : mode < 2.0 ? step(iz, 1.5) : mode < 3.0 ? max(first, mid0) : max(first, last);
    else if (kind == 1) var = step(mod(iu + floor(seed * 6.0), 5.0 + floor(hs * 3.0)), 0.5);
    else if (kind == 2) var = step(hb, 0.12 + 0.4 * hs2);
    else if (kind == 3) var = mode < 2.0 ? step(mod(iu + floor(hs * 4.0), 3.0 + mode), 0.5) : mode < 3.0 ? step(mod(iz + floor(hs * 3.0), 4.0), 0.5) : 1.0;
    else if (kind == 4) var = step(0.7, hs);
    else if (kind == 5) var = last;
    else if (kind == 6) var = mode < 2.0 ? first : mode < 3.0 ? 0.0 : 1.0;
    else if (kind == 7) var = hs < 0.4 ? 1.0 : hs < 0.55 ? first : 0.0;
    else if (kind == 8) var = step(mode < 2.0 ? hb : hw, 0.16 + 0.3 * hs2);
    else if (kind == 9) var = rows > 1.5 ? (mode < 3.0 ? 1.0 - first : last) : step(0.6, hs);
    else if (kind == 10) var = step(mode < 2.0 ? hw : hb, 0.28 + 0.3 * hs2);
    else var = first * step(hb, 0.3) * (ground ? 1.0 : 0.0);
    vec3 q = vec3(cu, cz, float(kind) * 2.0 + var);
    vec4 t0 = textureGrad(u_t0, q, vec2(du.x / bw, dz.x / sh), vec2(du.y / bw, dz.y / sh)), t1 = textureGrad(u_t1, q, vec2(du.x / bw, dz.x / sh), vec2(du.y / bw, dz.y / sh));
    vec3 trim = trimOf(kind, hs), acc = accOf(kind, hs2);
    // (timber: its boards, each with its own grain)
    if (kind == 9) trim *= mix(1.0, (0.88 + 0.2 * h2(vec2(floor(u / 0.17), seed * 7.0))) * (1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.1, fract(u / 0.17)))), fine);
    col = t0.rgb + wallM * t0.a + trim * t1.b + acc * t1.a;
    glass = t1.r;
    // (the Gemeindebau's bands in its paint: under the first row of windows, on some under the eave too)
    if (kind == 1) col = mix(col, acc, 0.85 * (1.0 - t1.r) * max(first * (1.0 - smoothstep(0.5 - fz, 0.5 + fz, z - lo)), last * step(2.0, mode) * smoothstep(hi - 0.45 - fz, hi - 0.45 + fz, z)));
    // (pilasters standing a little before the wall, every few bays)
    if (orn && kind != 5) {
      float pp = 2.0 + floor(fract(seed * 47.1) * 4.0), ib = floor(cu + 0.5), db = abs(cu - ib) * bw;
      if (pp < 4.5 && mod(ib, pp) < 0.5) { col = mix(col, stucco * 1.02, 0.92 * (1.0 - smoothstep(0.13 - fp, 0.13 + fp, db))); col *= 1.0 - 0.14 * (smoothstep(0.13, 0.13 + fp, db) - smoothstep(0.19, 0.19 + fp, db)); }
    }
    // (shutters closed over some windows)
    if ((kind == 6 || kind == 9 || kind == 10 || (kind == 4 && var < 0.5)) && fract(hw * 13.7) < 0.13) { col = mix(col, acc * mix(0.9, 0.78 + 0.22 * step(0.5, fract(z / 0.09)), fine), glass); glass = 0.0; }
    // a room with its light on: its own number, more of them the darker it gets. An office's floors are busy or
    // dark as a whole; a stairwell is lit all the way up; a hall is mostly dark
    float room = h2(vec2((office ? floor(iu / 3.0) : iu) * 1.7 + wseed * 311.0, iz * 2.3 + seed * 97.0)), share = kind == 11 ? 0.1 : 0.44;
    if (office) { float fl = h2(vec2(iz * 5.3 + seed * 71.0, seed * 3.0)); share = fl < 0.36 ? 0.03 : fl > 0.74 ? 0.9 : 0.3; }
    if (kind == 1 && var > 0.5) { room = fract(hb * 7.7); share = 0.8; stair = 1.0; }
    lit = step(room, share * u_night) * mix(0.55, 1.0, fract(room * 91.7));
  } else if (K_EG[kind] < 0.5 && ground && z < lo) col = mix(wallM * 0.6, vec3(0.42, 0.41, 0.40), 0.5);
  // (an old town's corners of stone, long and short blocks in turn)
  if (kind == 6 && len > 3.0 && z > z0 + eg && z < z1 - cor) {
    float qz = z / 0.42, qw = mod(floor(qz), 2.0) < 0.5 ? 0.52 : 0.34, e = min(u, len - u);
    col = mix(col, mix(wallM, vec3(0.86, 0.83, 0.76), 0.7) * (1.0 - 0.2 * mid * (1.0 - smoothstep(0.0, 0.1, fract(qz)))), 1.0 - smoothstep(qw - fp, qw + fp, e));
  }
  // (a market's or a workshop's sign along its front)
  if (kind == 11 && ground && len > 9.0 && fract(wseed * 17.3) < 0.4 && cor > 0.0) {
    float m = step(0.22 * len, u) * step(u, 0.78 * len) * smoothstep(z1 - cor - 1.25 - fz, z1 - cor - 1.25 + fz, z) * (1.0 - smoothstep(z1 - cor - 0.3 - fz, z1 - cor - 0.3 + fz, z));
    vec3 sc = accOf(11, hs2);
    col = mix(col, mix(sc, vec3(0.94, 0.93, 0.90), mid * step(0.3 * len, u) * step(u, 0.7 * len) * step(z1 - cor - 1.0, z) * step(z, z1 - cor - 0.55) * step(0.35, fract(u / 0.9))), m);
    glass *= 1.0 - m;
  }
  if (cor > 0.0) {
    // the cornice: a light band with its shade under it and its row of dentils; a dark coping on the newer houses,
    // a board of timber on an Alpine one, a line of gold on the Jugendstil
    float c = smoothstep(z1 - cor - fz, z1 - cor + fz, z);
    col *= 1.0 - (orn ? 0.24 : 0.12) * (smoothstep(z1 - cor - 0.16 - fz, z1 - cor - 0.16 + fz, z) - c);
    vec3 cc = orn ? stucco * 1.02 : kind == 3 ? vec3(0.50, 0.52, 0.54) : kind == 7 ? wallM * 0.78 : kind == 9 ? trimOf(9, hs) * 0.8 : mix(wallM, vec3(0.5), 0.25);
    if (orn) cc *= 1.0 - 0.2 * fine * step(z, z1 - cor + 0.2) * step(0.5, fract(u / 0.24));
    if (kind == 5) cc = mix(cc, accOf(5, hs2), step(z, z1 - cor + 0.12));
    col = mix(col, cc, c);
    if (!orn && kind != 9) col = mix(col, vec3(0.30, 0.31, 0.32), smoothstep(z1 - 0.07 - fz, z1 - 0.07 + fz, z));
  }
  // the shade at the foot of the wall, in its corners and under the eave: a house stands on the street
  float ao = (ground ? mix(0.60, 1.0, smoothstep(0.0, 2.8, z - z0)) * mix(0.82, 1.0, smoothstep(0.0, 0.5, z - z0)) : mix(0.84, 1.0, smoothstep(0.0, 0.9, z - z0)));
  ao *= mix(0.90, 1.0, smoothstep(0.0, 0.7, min(u, len - u)));
  vec3 n3 = vec3(v_n, 0.0);
  float ndl = max(dot(v_n, u_sun.xy), 0.0);
  vec3 c = col * ao * (u_amb * (0.86 + 0.14 * clamp(z / 14.0, 0.0, 1.0)) + u_light * (ndl + 0.05));
  if (glass > 0.003) {
    // glass: the sky in it, more of it at a flat angle, the sun's glint; a tower's glass in its own tone with the
    // clouds drifting through it; a room's light behind it at night
    vec3 vd = normalize(v_rel);
    bool cw = kind == 3;
    float f = 1.0 - abs(dot(vd, n3)), fres = (cw ? 0.34 : 0.10) + (cw ? 0.5 : 0.55) * f * f * f * f;
    vec3 sky = mix(u_hor, u_sky, clamp(0.35 + 0.02 * z, 0.0, 1.0)) * 0.8;
    if (office) sky *= 0.84 + 0.36 * smoothstep(0.38, 0.8, vn(vec2(u * 0.045 + wseed * 23.0 + z * 0.012, z * 0.06 + seed * 9.0)));
    vec3 inside = (cw ? wall * 0.34 : vec3(0.10, 0.12, 0.15)) * (u_amb + 0.2 * u_light);
    float warm = fract(wseed * 53.7 + iu * 0.731 + iz * 0.377);
    // (a curtain in some windows)
    if (!office && z > lo) inside = mix(inside, vec3(0.74, 0.71, 0.64) * u_amb, 0.5 * step(0.74, fract(warm * 7.9)));
    float g = max(dot(reflect(vd, n3), u_sun), 0.0), g4 = g * g * g * g, g16 = g4 * g4 * g4 * g4;
    vec3 gcol = mix(inside, sky, fres) + u_light * g16 * g16 * g16 * 1.4;
    if (cw) gcol *= 0.55 + 0.9 * wall / max(max(wall.r, wall.g), max(wall.b, 0.2));
    // the lamps: a television's blue, a bulb's warm 2700 K, amber behind a shade, warm white, a cold white tube;
    // an office's rows of cool or neutral white; a stairwell's pale green
    vec3 lamp = office ? mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.94, 0.82), step(0.6, fract(seed * 7.7 + iz * 0.31))) * 0.92
      : stair > 0.5 ? vec3(0.72, 0.84, 0.74) * 0.8
      : warm < 0.08 ? vec3(0.50, 0.62, 0.95) : warm < 0.45 ? vec3(1.0, 0.72, 0.42) : warm < 0.70 ? vec3(1.0, 0.60, 0.28) : warm < 0.92 ? vec3(1.0, 0.87, 0.66) : vec3(0.90, 0.95, 1.0);
    gcol = mix(gcol, lamp * 0.95, lit);
    gcol = mix(gcol, shopC * (0.7 + 0.3 * warm), shop * u_night * 0.92);
    c = mix(c, gcol, glass);
  }
  // (the light a shop window throws on its own frame and the wall beside it)
  c += vec3(1.0, 0.80, 0.52) * 0.10 * u_night * (1.0 - glass) * step(z, z0 + eg) * step(0.5, eg);
  c = mix(c, u_fog, (1.0 - exp(-length(v_rel) * u_fogK)) * 0.9);
  o = vec4(c, 1.0);
}`;
/* the roofs. A corner's fourth number (fassaden-bau.mjs): 0 a plain top, 1 an underside, else what it is of, a
   colour and its rise over the eave. Where the roofs wear the photo (u_key) no corner rises: every roof is the
   flat top at the eave's height in the key colour, as before, and what stands on a roof lies flat in it */
// (the slopes' colours: eight of each material, ROOF_PAL's lists repeated)
const PAL = `const vec3 PAL[32] = vec3[32](${ROOF_PAL.map((l) => Array.from({ length: 8 }, (_, i) => `vec3(${l[i % l.length].map((v) => v.toFixed(3)).join(", ")})`).join(", ")).join(", ")});
`;
const ROOF_VS = HEAD + `in vec4 a_p;
uniform float u_key;
out vec3 v_rel; out vec3 v_pos; out float v_h; flat out float v_k; flat out float v_ty; flat out vec3 v_c; flat out vec2 v_eave;
${PAL}void main() {
  float w = a_p.w, ty = 0.0, rise = 0.0;
  vec3 c = vec3(0.5);
  v_eave = vec2(1.0, 0.0);
  if (w > 1.5) {
    ty = floor(w / 1048576.0);
    float rem = w - ty * 1048576.0, c12 = floor(rem / 256.0);
    rise = (rem - c12 * 256.0) * 0.1;
    c = vec3(floor(c12 / 256.0), mod(floor(c12 / 16.0), 16.0), mod(c12, 16.0)) / 15.0;
    // (a slope: the way its eave runs and the colour's place in its material's list)
    if (ty < 4.5) { float ang = floor(c12 / 16.0) * 0.01227184630; v_eave = vec2(cos(ang), sin(ang)); c = PAL[int(ty - 1.0) * 8 + int(mod(c12, 8.0))]; }
  }
  float z = a_p.z + (u_key > 0.5 ? 0.0 : rise);
  gl_Position = u_m * vec4(a_p.x * u_invE, -a_p.y * u_invE, z * u_mpm, 1.0);
  v_rel = vec3((a_p.xy - u_cam.xy) * u_cl, z - u_cam.z); v_pos = vec3(a_p.xy * u_cl, z); v_h = a_p.z;
  v_k = (w > 0.5 && w < 1.5) ? 1.0 : 0.0; v_ty = ty; v_c = c;
}`;
const ROOF_FS = `#version 300 es
precision highp float;
` + LIGHT + `uniform float u_key; uniform float u_near;
in vec3 v_rel; in vec3 v_pos; in float v_h; flat in float v_k; flat in float v_ty; flat in vec3 v_c; flat in vec2 v_eave;
out vec4 o;
void main() {
  if (u_fade < 1.0 && h2(gl_FragCoord.xy) > u_fade) discard;
  vec3 c;
  if (v_k > 0.5) c = vec3(0.30, 0.29, 0.28) * (u_amb + 0.1 * u_light);
  // (from above the roof is drawn in the key colour that carries its height: site/realistisch.mjs gives it the photo)
  else if (u_key > 0.5) { o = vec4(0.9, 0.3 + 0.0015 * clamp(v_h, 0.0, 300.0), 0.9, 1.0); return; }
  else {
    int ty = int(v_ty + 0.5);
    // the face's own direction, from how the place changes across the screen: a roof's looks up, a standing face at the camera
    vec3 n = normalize(cross(dFdx(v_rel), dFdy(v_rel)) + vec3(0.0, 0.0, 1e-9));
    if (ty <= 5) { if (n.z < 0.0) n = -n; } else if (dot(n, v_rel) > 0.0) n = -n;
    vec2 fw = fwidth(v_pos.xy);
    float fp = max(fw.x + fw.y, fwidth(v_pos.z)), fine = 1.0 - smoothstep(0.03, 0.13, fp), mid = 1.0 - smoothstep(0.12, 0.5, fp);
    // along the eave and up the slope (as the map sees it), in metres: from the slope's own direction, which is
    // exact, not from the face's, which trembles from pixel to pixel
    float t = dot(v_pos.xy, v_eave), s = dot(v_pos.xy, vec2(-v_eave.y, v_eave.x));
    float big = vn(v_pos.xy * 0.22 + v_c.xy * 40.0), sheen = 0.0;
    c = v_c;
    if (ty == 0) {
      float pick = mod(floor(v_h * 3.7), 5.0);
      c = pick < 1.0 ? vec3(0.50, 0.31, 0.25) : pick < 2.0 ? vec3(0.40, 0.42, 0.45) : pick < 3.0 ? vec3(0.45, 0.29, 0.24) : pick < 4.0 ? vec3(0.49, 0.47, 0.45) : vec3(0.53, 0.35, 0.29);
    } else if (ty == 1) {
      // tiles of fired clay: course over course, each tile its own red, old ones and new, moss in the shade
      float row = floor(s / 0.28), tu = t / 0.24 + 0.5 * mod(row, 2.0), lap = fract(s / 0.28);
      c *= mix(0.93, (0.78 + 0.24 * smoothstep(0.0, 0.3, min(lap, 1.0 - lap) * 2.0)) * (0.88 + 0.24 * h2(vec2(floor(tu), row))) * (1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.12, fract(tu)))), fine);
      c *= 0.88 + 0.22 * big;
    } else if (ty == 2) {
      // slate: small dark plates with a little sheen
      float row = floor(s / 0.2), tu = t / 0.3 + 0.5 * mod(row, 2.0), lap = fract(s / 0.2);
      c *= mix(0.95, (0.84 + 0.18 * smoothstep(0.0, 0.25, min(lap, 1.0 - lap) * 2.0)) * (0.9 + 0.2 * h2(vec2(floor(tu), row))), fine);
      c *= 0.9 + 0.18 * big; sheen = 0.22;
    } else if (ty == 3 || ty == 4) {
      // sheets of zinc, or of copper gone green, their standing seams running up the slope
      float sm = fract(t / 0.6);
      c *= mix(0.97, 1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.07, sm)) + 0.12 * smoothstep(0.07, 0.12, sm) * (1.0 - smoothstep(0.12, 0.22, sm)), mid);
      if (ty == 4) c = mix(c, vec3(0.36, 0.30, 0.22), 0.4 * smoothstep(0.55, 0.85, big));
      else { c *= 0.92 + 0.14 * big; sheen = 0.3; }
    } else if (ty == 5) {
      // a flat roof: gravel or felt with its grain, darker where the water stands
      c *= (0.88 + 0.2 * big) * (1.0 + 0.16 * fine * (h2(floor(v_pos.xy * 14.0)) - 0.5));
      // (from street level a low top is seen edge on: roofing felt, not a patch of colour at eye height)
      c = mix(c, vec3(0.36, 0.36, 0.37), 0.8 * u_near * step(v_h, 7.0));
    } else if (ty == 6) c *= 0.95;
    else if (ty == 8) { if (n.z < 0.5) c *= 0.80 + 0.2 * mix(0.5, step(0.5, fract(v_pos.z / 0.16)), fine); }
    else if (ty == 9) c *= 0.9 + 0.2 * big;
    float ndl = max(dot(n, u_sun), 0.0);
    vec3 lightIn = u_amb * (0.82 + 0.18 * n.z) + u_light * (ndl * 0.82 + 0.04);
    if (ty == 10) {
      // a skylight: the sky in its glass, a lamp under some of them at night
      c = mix(vec3(0.14, 0.17, 0.20) * u_amb, mix(u_hor, u_sky, 0.7), 0.5) + u_light * pow(max(dot(reflect(normalize(v_rel), n), u_sun), 0.0), 40.0);
      c = mix(c, vec3(1.0, 0.88, 0.66) * 0.8, u_night * step(h2(floor(v_pos.xy * 0.3)), 0.35));
    } else c = c * lightIn + u_light * sheen * pow(max(dot(reflect(normalize(v_rel), n), u_sun), 0.0), 12.0);
  }
  o = vec4(mix(c, u_fog, (1.0 - exp(-length(v_rel) * u_fogK)) * 0.9), 1.0);
}`;

/* the shade a house throws at its own foot, on the pavement: a strip along every wall that stands on the ground,
   dark by day, and by night the glow of the ground floor's windows on it */
const FOOT_VS = HEAD + `in vec4 a_seg; in float a_k;
out vec3 v_t; out vec3 v_rel;
void main() {
  float s = float(gl_VertexID & 1), t = float(gl_VertexID >> 1);
  vec2 d = a_seg.zw - a_seg.xy; float l = length(d);
  vec2 n = vec2(d.y, -d.x) / l;
  vec2 p = mix(a_seg.xy, a_seg.zw, s) + n * t * 3.4 / u_cl;
  gl_Position = u_m * vec4(p.x * u_invE, -p.y * u_invE, 0.04 * u_mpm, 1.0);
  // (how far out, how far from the wall's nearer end, whether the house has a ground floor of shops)
  v_t = vec3(t, min(s, 1.0 - s) * l * u_cl, a_k);
  v_rel = vec3((p - u_cam.xy) * u_cl, -u_cam.z);
}`;
const FOOT_FS = `#version 300 es
precision highp float;
` + LIGHT + `uniform float u_key;
in vec3 v_t; in vec3 v_rel;
out vec4 o;
void main() {
  float t = v_t.x, end = smoothstep(0.0, 0.5, v_t.y);
  float ao = (1.0 - smoothstep(0.0, 0.42, t)) * 0.40 + (1.0 - smoothstep(0.0, 0.10, t)) * 0.22;
  float glow = (1.0 - t) * (1.0 - t) * 0.17 * u_night * v_t.z;
  float far = exp(-length(v_rel) * u_fogK) * u_key * end;
  // (laid over the ground: the shade takes light away, the glow adds its own)
  o = vec4(vec3(1.0, 0.80, 0.54) * glow * far, ao * far * (1.0 - 0.45 * u_night));
}`;

/* map: the map; state: the look's state (on, fly, view, sun, hour); low(): to save power; keyed(): the roofs wear the
   photo; sharp(): the power setting "60 fps" (the pictures filtered more finely at a flat angle); bkm(): Vienna's building model as the map has it now, null where it is not shown, else { keys, parts(k) };
   lowered(): the houses stand lower just now (while navigating, app.js navLook: MapLibre's own houses then);
   onCover(): the layer began or stopped standing in for MapLibre's houses */
export function makeFassaden(map, { state, low, keyed, sharp = () => false, bkm = () => null, lowered = () => false, onCover = () => {} }) {
  let gl = null, wallP = null, roofP = null, footP = null, ok = false, worker = null, jobs = new Map(), jobId = 0, bau = null;
  let active = false, covering = false, dirtyTiles = true, tileTimer = 0, lastFilter = "", syncAt = 0;
  let calls = 0, epoch = 1;   // (draw calls of the last frame, for the checks; counted up whenever the houses changed)
  const ALL = { x: 0, y: 0, r: 1000, h: 120 };   // (a whole cell round its anchor)
  const cells = new Map();   // key -> { ver, job, mesh: { wvao, wbuf, n, rvao, rbuf, rn }, ax, ay, cl, born, stats }
  const m64 = new Float64Array(16), m32 = new Float32Array(16);
  const shown = (id) => map.getLayer(id) && (map.getLayoutProperty(id, "visibility") || "visible") === "visible";
  const wanted = () => ok && state.on && !state.fly && !low() && !lowered() && map.getZoom() >= (active ? 14.0 : 14.2) && (shown("haus-3d") || shown("haus-wien"));
  const elevAt = (lng, lat) => {
    if (!map.getTerrain()) return 0;
    try { const e = map.queryTerrainElevation([lng, lat]); return Number.isFinite(e) ? e : 0; } catch { return 0; }
  };

  function program(vs, fs, names) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("fassaden", gl.getShaderInfoLog(s)); ok = false; } return s; };
    const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); gl.deleteShader(a); gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("fassaden", gl.getProgramInfoLog(p)); ok = false; }
    return { p, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) };
  }
  const UNI = ["u_t0", "u_t1", "u_near", "u_m", "u_invE", "u_mpm", "u_cl", "u_cam", "u_sun", "u_light", "u_amb", "u_sky", "u_hor", "u_fog", "u_fogK", "u_night", "u_fade", "u_key"];

  /* the facade's pictures (BAKE_FS), drawn once into two texture arrays: in the first frame, where MapLibre takes
     the state of the graphics context back afterwards */
  let tex0 = null, tex1 = null;
  function bake() {
    const levels = Math.log2(TEX) + 1, aniso = gl.getExtension("EXT_texture_filter_anisotropic");
    const make = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, TEX, TEX, LAYERS);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // (a street seen along its houses: sharp at a flat angle too, where the graphics chip can)
      if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(sharp() ? 8 : 4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      return t;
    };
    gl.activeTexture(gl.TEXTURE0);
    tex0 = make(); tex1 = make();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    const P = program(QUAD_VS, BAKE_FS, ["u_kind", "u_part", "u_var", "u_size"]);
    if (!ok) return;
    const fb = gl.createFramebuffer(), before = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, TEX, TEX);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.depthMask(false);
    gl.useProgram(P.p); gl.bindVertexArray(null);
    for (let layer = 0; layer < LAYERS; layer++) {
      const { part, kind, v, size } = layerSpec(layer);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex0, 0, layer);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, tex1, 0, layer);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.uniform1i(P.u.u_kind, kind); gl.uniform1i(P.u.u_part, part); gl.uniform1i(P.u.u_var, v); gl.uniform2f(P.u.u_size, size[0], size[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, before); gl.viewport(vp[0], vp[1], vp[2], vp[3]);
    gl.deleteFramebuffer(fb); gl.deleteProgram(P.p);
    for (const t of [tex0, tex1]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /* the cells' meshes: worked out in a worker (a cell of Vienna's model takes about a tenth of a second), here on
     the page only where a worker cannot be had */
  function send(key, cell) {
    const c = cells.get(key), id = ++jobId;
    c.job = id;
    jobs.set(id, key);
    if (worker) { worker.postMessage({ id, cell }); return; }
    (bau ||= import(BAU)).then((m) => { const r = m.build(cell); done({ id, walls: r.walls, roofs: r.roofs, feet: r.feet, chunks: r.chunks, stats: r.stats }); }).catch((err) => done({ id, error: String(err) }));
  }
  function free(c) {
    if (!c?.mesh || !gl) return;
    for (const k of [...c.mesh.w, ...c.mesh.f]) gl.deleteVertexArray(k.vao);
    gl.deleteVertexArray(c.mesh.wall); gl.deleteVertexArray(c.mesh.foot);
    gl.deleteVertexArray(c.mesh.rvao); gl.deleteBuffer(c.mesh.wbuf); gl.deleteBuffer(c.mesh.rbuf); gl.deleteBuffer(c.mesh.fbuf);
    c.mesh = null;
  }
  function done({ id, walls, roofs, feet, chunks, stats, error }) {
    const key = jobs.get(id), c = cells.get(key);
    jobs.delete(id);
    if (!c || c.job !== id || !gl) { settle(); return; }
    c.job = 0;
    if (error) { console.warn("fassaden", error); settle(); return; }
    const first = !c.mesh;
    free(c);
    // a cell in 3 by 3 pieces (fassaden-bau.mjs chunks): the walls and the feet of each piece a vertex array of its
    // own into the cell's one buffer, the roofs' pieces ranges of one
    const wbuf = gl.createBuffer(), fbuf = gl.createBuffer(), rvao = gl.createVertexArray(), rbuf = gl.createBuffer();
    const at = (p, name, size, stride, off, div) => { const l = gl.getAttribLocation(p, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(l, div); };
    const piece = (t) => ({ first: t[0], n: t[1], x: t[2], y: t[3], r: t[4], h: t[5], vao: null });
    gl.bindBuffer(gl.ARRAY_BUFFER, wbuf); gl.bufferData(gl.ARRAY_BUFFER, walls, gl.STATIC_DRAW);
    const w = chunks.walls.map((t) => {
      const k = piece(t), o = k.first * 64;
      k.vao = gl.createVertexArray(); gl.bindVertexArray(k.vao);
      at(wallP.p, "a_seg", 4, 64, o, 1); at(wallP.p, "a_dim", 4, 64, o + 16, 1); at(wallP.p, "a_col", 4, 64, o + 32, 1); at(wallP.p, "a_sty", 4, 64, o + 48, 1);
      return k;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, fbuf); gl.bufferData(gl.ARRAY_BUFFER, feet, gl.STATIC_DRAW);
    const f = chunks.feet.map((t) => {
      const k = piece(t), o = k.first * 20;
      k.vao = gl.createVertexArray(); gl.bindVertexArray(k.vao);
      at(footP.p, "a_seg", 4, 20, o, 1); at(footP.p, "a_k", 1, 20, o + 16, 1);
      return k;
    });
    // (and all of the cell's walls as one: from above nearly every piece is in the view, one call then)
    const wall = gl.createVertexArray();
    gl.bindVertexArray(wall); gl.bindBuffer(gl.ARRAY_BUFFER, wbuf);
    at(wallP.p, "a_seg", 4, 64, 0, 1); at(wallP.p, "a_dim", 4, 64, 16, 1); at(wallP.p, "a_col", 4, 64, 32, 1); at(wallP.p, "a_sty", 4, 64, 48, 1);
    gl.bindVertexArray(rvao); gl.bindBuffer(gl.ARRAY_BUFFER, rbuf); gl.bufferData(gl.ARRAY_BUFFER, roofs, gl.STATIC_DRAW);
    at(roofP.p, "a_p", 4, 16, 0, 0);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    // (and its feet as one, and how many of the roofs' corners are low tops: a small cell is drawn whole)
    const foot = gl.createVertexArray();
    gl.bindVertexArray(foot); gl.bindBuffer(gl.ARRAY_BUFFER, fbuf);
    at(footP.p, "a_seg", 4, 20, 0, 1); at(footP.p, "a_k", 1, 20, 16, 1);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const lowN = chunks.low.reduce((a, t) => a + t[1], 0);
    let maxH = 120;
    for (const t of chunks.walls) if (t[5] > maxH) maxH = t[5];
    c.mesh = { wbuf, fbuf, rvao, rbuf, w, f, wall, foot, lowN, fn: feet.length / 5, low: chunks.low.map(piece), high: chunks.high.map(piece), n: walls.length / 16, rn: roofs.length / 4, maxH };
    c.stats = stats;
    // (a cell new in the view comes in over a third of a second; one worked out again is swapped as it is)
    c.born = first && covering ? performance.now() : 0;
    settle();
    map.triggerRepaint();
  }
  // the layer stands in for MapLibre's houses once at least one cell is built (never hide MapLibre's houses with 0 meshes)
  function hasReady() { for (const c of cells.values()) if (c.mesh) return true; return false; }
  function settle() {
    const was = covering;
    covering = active && hasReady() && (covering || jobs.size === 0);
    if (was !== covering) onCover(covering);
  }

  // Vienna's model: the cells the map shows now
  function syncBkm(B) {
    const want = new Set(), ter = !!map.getTerrain();
    for (const k of B.keys) {
      const key = "b" + k;
      want.add(key);
      const c0 = cells.get(key);
      if (c0 && c0.epoch === epoch) continue;   // (nothing changed since this cell was looked at)
      const feats = B.parts(k), c = c0;
      if (!feats) continue;
      const [cx, cy] = k.split("_").map(Number), lng = (cx + 0.5) / 100, lat = (cy + 0.5) / 100;
      const gCell = ter ? elevAt(lng, lat) : 0;
      const ver = feats.length + ":" + (ter ? (gCell ? "t1" : "t0") : "f");
      if (c && c.ver === ver) { c.epoch = epoch; continue; }
      const parts = [];
      for (const f of feats) {
        const r = [];
        for (const ring of f.geometry.coordinates) {
          const o = [];
          for (let i = 0; i < ring.length - 1; i++) o.push(Math.round(ring[i][0] * 1e6), Math.round(ring[i][1] * 1e6));
          if (o.length >= 6) r.push(o);
        }
        if (!r.length) continue;
        const n = ((Math.imul(r[0][0], 73856093) ^ Math.imul(r[0][1], 19349663)) >>> 0) % 99991;
        const g = ter && gCell ? elevAt(r[0][0] / 1e6, r[0][1] / 1e6) : 0;
        parts.push({ h: f.properties.h, b: f.properties.b || 0, g, n, col: null, r });
      }
      const cell = { ver, epoch, job: 0, mesh: c?.mesh || null, ax: mercX(lng) * EARTH, ay: -mercY(lat) * EARTH, cl: Math.cos(lat * R), lng, lat, g0: gCell, born: 0 };
      cells.set(key, cell);
      send(key, { grid: "deg", ax: cell.ax, ay: cell.ay, cl: cell.cl, lng, lat, zone: zoneAt([lng, lat]), parts });
    }
    return want;
  }
  // the map tiles' houses: every house in the tiles the map holds, sorted into cells; a cell is worked out again
  // when its houses changed (a neighbouring tile brought the rest of a house on its edge)
  let tileCells = new Map();
  function scanTiles() {
    dirtyTiles = false;
    const filter = map.getFilter("haus-3d");
    lastFilter = JSON.stringify(filter ?? null);
    let fs = [];
    try { fs = map.querySourceFeatures("omt", { sourceLayer: "building", filter: filter || undefined }); } catch { /* tiles loading */ }
    const from = new Map();   // (which of the two sources a house comes from: their tiles are told apart)
    for (const f of fs) from.set(f, "o");
    // (and what is left of a house a landmark's model stands in part of: site/landmarks.mjs draws it as a plain block)
    if (map.getLayer("landmarks-rest")) try { for (const f of map.querySourceFeatures("landmarks-rest")) { from.set(f, "r"); fs.push(f); } } catch { /* not yet */ }
    // the tiles the houses come from; of a tile and one it lies in, only the larger (they hold the same houses)
    const tiles = new Set();
    for (const f of fs) if (Number.isInteger(f._z)) tiles.add(from.get(f) + f._z + "/" + f._x + "/" + f._y);
    const under = (src, z, x, y) => { for (let k = 1; k <= z; k++) if (tiles.has(src + (z - k) + "/" + (x >> k) + "/" + (y >> k))) return true; return false; };
    const feats = new Map(), P = [], Q0 = GRID / 2 ** 24;   // (about 2.4 m at the equator: areas in small numbers)
    for (const f of fs) {
      const q = f.properties || {}, h = Number(q.render_height ?? 12), b = Number(q.render_min_height ?? 0), z = f._z;
      if (!(h > b)) continue;
      const known = Number.isInteger(z);
      if (known && under(from.get(f), z, f._x, f._y)) continue;
      const S = known ? GRID / 2 ** z : 0, X0 = f._x * S, Y0 = f._y * S;
      const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      const col = typeof q.colour === "string" && /^#[0-9a-f]{6}$/i.test(q.colour) ? [1, 3, 5].map((i) => parseInt(q.colour.slice(i, i + 2), 16) / 255) : null;
      for (const poly of polys) {
        const rings = [];
        for (const ring of poly) {
          const o = [];
          let px = NaN, py = NaN;
          for (const pt of ring) { const X = Math.round(mercX(pt[0]) * GRID), Y = Math.round(mercY(pt[1]) * GRID); if (X !== px || Y !== py) o.push(X, Y); px = X; py = Y; }
          if (o.length >= 4 && o[0] === o[o.length - 2] && o[1] === o[o.length - 1]) o.length -= 2;
          if (o.length >= 6) rings.push(o); else if (!rings.length) break;
        }
        if (!rings.length) continue;
        const piece = known ? cutRect(rings, X0, Y0, X0 + S, Y0 + S) : { r: rings, cut: null };
        if (!piece) continue;
        // (the same piece from a tile held twice)
        const id = f.id ?? "g" + rings[0][0] + "," + rings[0][1], sig = piece.r[0].length + ":" + piece.r[0][0] + "," + piece.r[0][1] + "," + piece.r[0][2] + "," + piece.r[0][3];
        let seenF = feats.get(id);
        if (!seenF) feats.set(id, (seenF = new Set()));
        if (seenF.has(sig)) continue;
        seenF.add(sig);
        P.push({ r: piece.r, cut: piece.cut, h, b, col });
      }
    }
    /* the houses. The tiles hold all the houses of one height as one feature, and a house that reaches over a tile's
       edge in pieces: the pieces that meet along a cut are one house, every other piece a house of its own. A house's
       number comes from its own corner (the first one no cut made), so it is the same at every zoom and whoever
       cut it: its kind, its plaster and its roof stay */
    const up = new Int32Array(P.length), lines = new Map();
    for (let i = 0; i < up.length; i++) up[i] = i;
    const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (!p.cut) continue;
      for (let ri = 0; ri < p.r.length; ri++) {
        const ring = p.r[ri], c = p.cut[ri], n = ring.length >> 1;
        for (let k = 0; k < n; k++) if (c[k]) {
          const j = (k + 1) % n, x0 = ring[k * 2], y0 = ring[k * 2 + 1], x1 = ring[j * 2], y1 = ring[j * 2 + 1], vert = x0 === x1, key = (vert ? "x" + x0 : "y" + y0) + "/" + p.h + "/" + p.b;
          const l = lines.get(key) || lines.set(key, []).get(key);
          l.push(vert ? [Math.min(y0, y1), Math.max(y0, y1), i] : [Math.min(x0, x1), Math.max(x0, x1), i]);
        }
      }
    }
    for (const l of lines.values()) {
      l.sort((a, b) => a[0] - b[0]);
      let hi = -Infinity, at = -1;
      for (const e of l) { if (at >= 0 && e[0] < hi - 40) up[find(e[2])] = find(at); if (e[1] > hi) { hi = e[1]; at = e[2]; } }
    }
    const houses = new Map();
    for (let i = 0; i < P.length; i++) {
      const p = P[i], root = find(i), r0 = p.r[0], c0 = p.cut ? p.cut[0] : null, n = r0.length >> 1;
      let H = houses.get(root);
      if (!H) houses.set(root, (H = { h: p.h, b: p.b, col: p.col, n: 0, id: "", pieces: [], area: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, vx: Infinity, vy: Infinity }));
      H.pieces.push(p);
      for (let k = 0, j = n - 1; k < n; j = k++) {
        const x = r0[k * 2], y = r0[k * 2 + 1];
        H.area += (r0[j * 2] / Q0) * (y / Q0) - (x / Q0) * (r0[j * 2 + 1] / Q0);
        if (x < H.x0) H.x0 = x; if (x > H.x1) H.x1 = x; if (y < H.y0) H.y0 = y; if (y > H.y1) H.y1 = y;
        if ((!c0 || (!c0[k] && !c0[j])) && (x < H.vx || (x === H.vx && y < H.vy))) { H.vx = x; H.vy = y; }
      }
    }
    // into cells by the house's middle (all of a house's pieces in one cell); a cell's sum tells when its houses
    // changed: another house, or more of one (not how the tiles cut them: that changes with every zoom)
    const next = new Map(), Q = GRID / 2 ** 26, ter = !!map.getTerrain();
    for (const H of houses.values()) {
      if (H.vx === Infinity) { H.vx = H.x0; H.vy = H.y0; }
      H.n = ((H.vx % 1000003) * 7919 + (H.vy % 999983) * 104729 + Math.floor(H.h * 3) * 31) % 2000003;
      H.id = H.vx + "," + H.vy + "," + H.h + "," + H.b;
      const mx = (H.x0 + H.x1) / 2, my = (H.y0 + H.y1) / 2;
      const cx = Math.floor(mx / CELL), cy = Math.floor(my / CELL), key = "t" + cx + "_" + cy;
      let C = next.get(key);
      if (!C) next.set(key, (C = { cx, cy, sum: 0, n: 0, ter: 0, parts: [] }));
      // (whether the land has a height here yet: asked of every sixteenth house. Each house's own height is asked
      // when its cell is sent, together with the cell's: syncTiles)
      const lngH = (mx / GRID) * 360 - 180, latH = Math.atan(Math.sinh(Math.PI * (1 - (2 * my) / GRID))) / R;
      if (ter && !C.ter && C.n % 16 === 0 && elevAt(lngH, latH)) C.ter = 1;
      for (const piece of H.pieces) C.parts.push({ h: H.h, b: H.b, g: 0, n: H.n, col: H.col, r: piece.r, cut: piece.cut, hid: H.id, at: [lngH, latH] });
      C.n++;
      C.sum = (C.sum + Math.round(Math.abs(H.area)) * 23 + H.n * 31 + (Math.round(H.x0 / Q) % 9973) * 7 + (Math.round(H.y0 / Q) % 9973) * 13 + (Math.round(H.x1 / Q) % 9973) * 17 + (Math.round(H.y1 / Q) % 9973) * 19) % 1000000007;
    }
    tileCells = next;
  }
  function syncTiles() {
    const want = new Set(), ter = !!map.getTerrain();
    for (const [key, C] of tileCells) {
      want.add(key);
      const X = (C.cx + 0.5) * CELL / GRID, Y = (C.cy + 0.5) * CELL / GRID, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) / R, lng = X * 360 - 180;
      const gCell = ter ? elevAt(lng, lat) : 0;
      const ver = C.n + ":" + C.sum + (ter ? (C.ter || gCell ? ":t1" : ":t0") : ":f"), c = cells.get(key);
      if (c && c.ver === ver) continue;
      const cell = { ver, job: 0, mesh: c?.mesh || null, ax: X * EARTH, ay: -Y * EARTH, cl: Math.cos(lat * R), lng, lat, g0: C.ter ? gCell : 0, born: 0 };
      cells.set(key, cell);
      // the land's height under every house, asked now, in the same breath as the cell's own (g0): what render()
      // lifts the cell by is the difference to that one
      if (ter && C.ter) { const of = new Map(); for (const p of C.parts) { let g = of.get(p.hid); if (g === undefined) of.set(p.hid, (g = elevAt(p.at[0], p.at[1]))); p.g = g; } }
      else for (const p of C.parts) p.g = 0;
      send(key, { grid: "tile", ax: cell.ax, ay: cell.ay, cl: cell.cl, lng, lat, zone: zoneAt([lng, lat]), parts: C.parts });
    }
    return want;
  }
  function sync() {
    syncAt = performance.now();
    const was = active;
    active = wanted();
    if (!active) {
      if (was) { for (const c of cells.values()) free(c); cells.clear(); jobs.clear(); tileCells = new Map(); dirtyTiles = true; }
      settle();
      return;
    }
    const B = bkm();
    let want;
    if (B) want = syncBkm(B);
    else {
      if (dirtyTiles || lastFilter !== JSON.stringify(map.getFilter("haus-3d") ?? null)) scanTiles();
      want = syncTiles();
    }
    for (const [key, c] of cells) if (!want.has(key)) { free(c); cells.delete(key); }
    settle();
    if (was !== active) map.triggerRepaint();
  }
  const onTile = (e) => {
    if (e.sourceId !== "omt" && e.sourceId !== "landmarks-rest" && e.sourceId !== "topo-dem") return;
    if (e.sourceId !== "topo-dem" && !e.tile) return;
    if (e.sourceId === "topo-dem") epoch++;
    dirtyTiles = true;
    clearTimeout(tileTimer);
    tileTimer = setTimeout(sync, 260);
  };
  let moveTimer = 0, lastScanPos = null;
  const onMove = () => {
    const c = map.getCenter(), z = map.getZoom(), inCab = state.view === "ego" || state.view === "side";
    const moved = lastScanPos ? Math.hypot((c.lng - lastScanPos.lng) * 111320 * Math.cos(c.lat * R), (c.lat - lastScanPos.lat) * 111320) : 1e9;
    const zDiff = lastScanPos ? Math.abs(z - lastScanPos.z) : 99;
    // In ego/side rideStep fires jumpTo->moveend every frame; only rescan OMT building features when the vehicle
    // actually moved > 70 m (or a new tile arrived via onTile), instead of 4x/sec on the main thread.
    const minMove = inCab ? 70 : 35, minMs = inCab ? 1200 : 280;
    if (moved < minMove && zDiff < 0.35 && !dirtyTiles) return;
    if (moved >= minMove || zDiff >= 0.35) { dirtyTiles = true; lastScanPos = { lng: c.lng, lat: c.lat, z }; }
    clearTimeout(moveTimer);
    const dt = performance.now() - syncAt;
    if (dt > minMs) sync();
    else moveTimer = setTimeout(sync, minMs - dt);
  };

  const layer = { id: "real-fassaden", type: "custom", renderingMode: "3d",
    // (added again after the WebGL context was lost: everything made anew)
    onAdd(_, g) {
      gl = g; ok = typeof WebGL2RenderingContext !== "undefined" && g instanceof WebGL2RenderingContext;
      cells.clear(); jobs.clear(); active = false; covering = false; dirtyTiles = true; tex0 = tex1 = null;
      if (!ok) return;
      wallP = program(WALL_VS, WALL_FS, UNI); roofP = program(ROOF_VS, ROOF_FS, UNI); footP = program(FOOT_VS, FOOT_FS, UNI);
      if (!ok) return;
      if (!worker) try { worker = new Worker(BAU, { type: "module" }); worker.onmessage = (e) => done(e.data); worker.onerror = () => { try { worker?.terminate(); } catch {} worker = null; jobs.clear(); for (const c of cells.values()) c.ver = null; sync(); }; } catch { worker = null; }
      map.off("sourcedata", onTile); map.off("moveend", onMove);
      map.on("sourcedata", onTile); map.on("moveend", onMove);
      sync();
    },
    render(g, o) {
      if (!active) return;
      if (!tex0) { bake(); if (!ok) { active = false; settle(); return; } }
      const M = o?.defaultProjectionData?.mainMatrix || o?.modelViewProjectionMatrix || o, now = performance.now();
      const s = state.sun, h = state.hour, el = Math.max(2, s.el) * R, az = s.az * R, up = Math.max(0, Math.min(1, (s.el + 3) / 9));
      const sun = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
      const lc = h.lightColor.map((v) => (v / 255) * (0.12 + h.light * 0.56) * (0.3 + 0.7 * up)), b = h.bright;
      const night = Math.max(0, Math.min(1, (6 - s.el) / 10)), near = state.view === "ego" || state.view === "side";
      const key = keyed() ? 1 : 0;
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex0);
      let fading = false, drawn = 0;
      // Precompute per-cell transform, camera eye and frustum planes ONCE per frame instead of 3x (wall/roof/foot).
      const ter = !!map.getTerrain(), ego = state.view === "ego";
      const maxFar = ego ? 1200 : near ? 1800 : Infinity;
      const visCells = [];
      for (const c of cells.values()) {
        const m = c.mesh;
        if (!m) continue;
        const ax = c.ax / EARTH, ay = -c.ay / EARTH;
        const gNow = ter && c.lng != null ? elevAt(c.lng, c.lat) : 0;
        const dz = ter ? (gNow - (c.g0 || 0)) / (EARTH * c.cl) : 0;
        for (let i = 0; i < 16; i++) m64[i] = M[i];
        for (let i = 0; i < 4; i++) m64[12 + i] = M[i] * ax + M[4 + i] * ay + M[8 + i] * dz + M[12 + i];
        if (m64[15] + Math.hypot(m64[3], m64[7]) * (900 / (EARTH * c.cl)) + Math.abs(m64[11]) * ((m.maxH || 120) / (EARTH * c.cl)) < 0) continue;
        const a0 = m64[0], a1 = m64[4], a2 = m64[8], a3 = m64[12], b0 = m64[1], b1 = m64[5], b2 = m64[9], b3 = m64[13], c0 = m64[3], c1 = m64[7], c2 = m64[11], c3 = m64[15];
        const det = a0 * (b1 * c2 - b2 * c1) - a1 * (b0 * c2 - b2 * c0) + a2 * (b0 * c1 - b1 * c0) || 1e-30;
        const ex = (-a3 * (b1 * c2 - b2 * c1) + a1 * (b3 * c2 - b2 * c3) - a2 * (b3 * c1 - b1 * c3)) / det;
        const ey = (-a0 * (b3 * c2 - b2 * c3) + a3 * (b0 * c2 - b2 * c0) - a2 * (b0 * c3 - b3 * c0)) / det;
        const ez = (-a0 * (b1 * c3 - b3 * c1) + a1 * (b0 * c3 - b3 * c0) - a3 * (b0 * c1 - b1 * c0)) / det;
        const far = Math.hypot(ex, ey) * EARTH * c.cl;
        if (far > maxFar) continue;
        const kE = 1 / EARTH, kZ = 1 / (EARTH * c.cl);
        const X = [a0 * kE, -a1 * kE, a2 * kZ, a3], Y = [b0 * kE, -b1 * kE, b2 * kZ, b3], Wr = [c0 * kE, -c1 * kE, c2 * kZ, c3];
        const fade = c.born ? Math.min(1, (now - c.born) / 340) : 1;
        if (fade < 1) fading = true; else c.born = 0;
        const mat = new Float32Array(m64);
        visCells.push({ c, m, mat, ex, ey, ez, far, fade, X, Y, Wr });
      }
      // (from a cab only the low tops are in sight; the strips at the walls' feet from street level and a little above)
      const z = map.getZoom(), foot = near ? 1 : z >= 17 ? 0.6 * Math.min(1, (z - 17) / 0.8) : 0;
      for (const P of foot > 0 ? [wallP, roofP, footP] : [wallP, roofP]) {
        if (P === footP) { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); }
        gl.useProgram(P.p);
        gl.uniform1f(P.u.u_invE, 1 / EARTH);
        if (P === wallP) { gl.uniform1i(P.u.u_t0, 0); gl.uniform1i(P.u.u_t1, 1); }
        gl.uniform3f(P.u.u_sun, sun[0], sun[1], sun[2]);
        gl.uniform3f(P.u.u_light, lc[0], lc[1], lc[2]);
        gl.uniform3f(P.u.u_amb, 0.545 * b, 0.55 * b, 0.575 * b);
        gl.uniform3f(P.u.u_sky, h.sky[0] / 255, h.sky[1] / 255, h.sky[2] / 255);
        gl.uniform3f(P.u.u_hor, h.horizon[0] / 255, h.horizon[1] / 255, h.horizon[2] / 255);
        gl.uniform3f(P.u.u_fog, h.fog[0] / 255, h.fog[1] / 255, h.fog[2] / 255);
        // the haze of the distance: from a cab the far end of a street is in it, from above only the horizon
        gl.uniform1f(P.u.u_fogK, P === footP ? 1 / 260 : key ? 0 : near ? 1 / 1700 : 1 / 4200);
        gl.uniform1f(P.u.u_night, night);
        if (P.u.u_key) gl.uniform1f(P.u.u_key, P === footP ? foot : key);
        if (P.u.u_near) gl.uniform1f(P.u.u_near, near ? 1 : 0);
        for (const vc of visCells) {
          const { c, m, mat, ex, ey, ez, far, fade, X, Y, Wr } = vc;
          if (P === footP && far > (ego ? 320 : 1300)) continue;
          if (P === roofP && ego && m.n < 9000 && far > 480) continue;
          gl.uniformMatrix4fv(P.u.u_m, false, mat);
          gl.uniform1f(P.u.u_mpm, 1 / (EARTH * c.cl));
          gl.uniform1f(P.u.u_cl, c.cl);
          gl.uniform3f(P.u.u_cam, ex * EARTH, -ey * EARTH, ez * EARTH * c.cl);
          gl.uniform1f(P.u.u_fade, fade);
          const side = (q, sx, sy) => { const p0 = Wr[0] + sx * X[0] + sy * Y[0], p1 = Wr[1] + sx * X[1] + sy * Y[1], p2 = Wr[2] + sx * X[2] + sy * Y[2]; return p0 * q.x + p1 * q.y + p2 * q.h * 0.5 + Wr[3] + sx * X[3] + sy * Y[3] + Math.hypot(p0, p1, p2) * (q.r + q.h * 0.5); };
          const seen = (q) => side(q, 0, 0) > 0 && side(q, 1, 0) > 0 && side(q, -1, 0) > 0 && side(q, 0, 1) > 0 && side(q, 0, -1) > 0;
          const cellAll = m.maxH > 120 ? { x: 0, y: 0, r: 1000, h: m.maxH } : ALL;
          if (m.n < 9000) {
            if (!seen(cellAll)) continue;
            if (P === wallP) { gl.bindVertexArray(m.wall); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.n); drawn++; }
            else if (P === footP) { if (m.fn && fade >= 1 && far < (ego ? 280 : 1100)) { gl.bindVertexArray(m.foot); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.fn); drawn++; } }
            else { const rn = ez * EARTH * c.cl > 9 || far < 450 ? m.rn : m.lowN; if (rn) { gl.bindVertexArray(m.rvao); gl.drawArrays(gl.TRIANGLES, 0, rn); drawn++; } }
            continue;
          }
          if (!near && P !== footP) {
            if (!seen(cellAll)) continue;
            if (P === wallP) {
              let all = true;
              for (const q of m.w) if (!(q.on = seen(q))) all = false;
              if (all) { gl.bindVertexArray(m.wall); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m.n); drawn++; }
              else for (const q of m.w) if (q.on) { gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n); drawn++; }
            } else { gl.bindVertexArray(m.rvao); gl.drawArrays(gl.TRIANGLES, 0, m.rn); drawn++; }
            continue;
          }
          if (P === wallP) { for (const q of m.w) if (seen(q)) { gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n); drawn++; } }
          const cx = ex * EARTH, cy = -ey * EARTH, close = (q, d) => Math.hypot(q.x - cx, q.y - cy) * c.cl - q.r < d;
          if (P === wallP) { /* drawn above */ }
          else if (P === footP) { if (fade >= 1) for (const q of m.f) if (close(q, ego ? 240 : 650) && seen(q)) { gl.bindVertexArray(q.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n); drawn++; } }
          else {
            gl.bindVertexArray(m.rvao);
            for (const q of m.low) if ((!near || close(q, ego ? 420 : 900)) && seen(q)) { gl.drawArrays(gl.TRIANGLES, q.first, q.n); drawn++; }
            const up = ez * EARTH * c.cl > 9;
            for (const q of m.high) if ((up || close(q, ego ? 180 : 260)) && seen(q)) { gl.drawArrays(gl.TRIANGLES, q.first, q.n); drawn++; }
          }
        }
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      gl.bindVertexArray(null); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      calls = drawn;
      if (fading) map.triggerRepaint();
    },
    onRemove() {
      map.off("sourcedata", onTile); map.off("moveend", onMove); clearTimeout(tileTimer); clearTimeout(moveTimer);
      for (const c of cells.values()) free(c);
      cells.clear(); jobs.clear();
      if (wallP) gl.deleteProgram(wallP.p);
      if (roofP) gl.deleteProgram(roofP.p);
      if (footP) gl.deleteProgram(footP.p);
      if (tex0) { gl.deleteTexture(tex0); gl.deleteTexture(tex1); tex0 = tex1 = null; }
      wallP = roofP = footP = null; active = false;
      if (covering) { covering = false; onCover(false); }
      worker?.terminate(); worker = null;
    },
  };
  return {
    layer, sync,
    // (the houses changed: Vienna's model came or went, a landmark took a house's place)
    changed() { dirtyTiles = true; epoch++; sync(); },
    get covering() { return covering; },
    get available() { return ok; },
    // for the checks: what is drawn
    get stats() {
      const t = { cells: 0, ready: 0, building: jobs.size, calls, walls: 0, roofTris: 0, hidden: 0, trimmed: 0, twice: 0, cut: 0, parts: 0, joined: 0, covering, active, worker: !!worker, kinds: new Array(NK).fill(0), roofs: {}, layers: LAYERS, textureMB: +((LAYERS * 2 * TEX * TEX * 4 * 4) / 3 / 1048576).toFixed(1) };
      for (const c of cells.values()) {
        t.cells++;
        if (c.mesh) { t.ready++; t.walls += c.mesh.n; t.roofTris += c.mesh.rn / 3; }
        if (c.stats) {
          for (const k of ["hidden", "trimmed", "twice", "cut", "parts", "joined"]) t[k] += c.stats[k] || 0;
          // (how many houses of each kind, how many roofs of each shape)
          (c.stats.kinds || []).forEach((v, i) => { t.kinds[i] += v; });
          for (const k in c.stats.roofs || {}) t.roofs[k] = (t.roofs[k] || 0) + c.stats.roofs[k];
        }
      }
      return t;
    },
  };
}

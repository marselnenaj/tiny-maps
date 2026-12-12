#!/usr/bin/env python3
"""3D models of Austria's and the world's best known landmarks for the landmark layer (site/landmarks.mjs), in the
same file format, materials and flat light as Wien's four (scripts/landmarks.py), built by hand from open data:

  where it stands, its outline and its heading   OpenStreetMap (ODbL: data/landmarks/world.osm.json,
                                                  scripts/fetch_landmarks_world.py)
  its heights, spans, counts of columns and arches  published dimensions (the operators' own pages and the
                                                  encyclopedia articles on each building, see docs/landmarks.md)

No other model, no photogrammetry. The models themselves are in scripts/landmark_world_at.py (Austria) and
scripts/landmark_world_eu.py (Europe) and scripts/landmark_world_ov.py (overseas); this file is the frame they are built in, the shapes they share and the
writing.

Writes site/data/landmarks/index.json (a line per landmark: where it stands, the box it fills, its height; asked
for once, at the first city zoom anywhere) and site/data/landmarks/<id>.bin, the TML1 file of scripts/landmarks.py
with one more entry in its header: "meta", the footprint other buildings are left out of (cut), the colours (pal),
the windows (win), whether its roofs may wear the aerial photo in the photo looks (key) and, where the footprint is
thin, more ground a tap may land on (tap).

A model is built in metres east, north and up of its anchor exactly as the layer draws it (Web Mercator's scale at
the anchor's latitude), so a corner taken from OpenStreetMap lands on the map's own corner.

usage: landmarks_world.py [ids]        build (all, or the ones named; the others' index lines are kept)
       landmarks_world.py --osm <site>  what OpenStreetMap has around a site (to pick outlines by their ids)"""
import json, math, os, re, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from landmarks import (Mesh, Frame, area2, ccw, centroid, clean, inside, offset, simplify, mesh_bytes, roof_inset,  # noqa: E402,F401
                       roof_pyramid, roof_dome, roof_gabled_rect, roof_mansard, proto_column, proto_statue, proto_flag, proto_pinnacle, proto_quadriga, Q_PROTO,
                       STONE, FACADE, ROOF, COPPER, GLASS, BRONZE, GOLD, MARBLE, WATER, PLINTH, PAVING, RED, WHITE, TILE, TRIM, DARK)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM = os.path.join(ROOT, "data", "landmarks", "world.osm.json")
OUT = os.path.join(ROOT, "site", "data", "landmarks")
R_EARTH = 6378137.0
PAL_KEYS = ["stone", "facade", "roof", "copper", "glass", "bronze", "gold", "marble", "water", "plinth", "paving", "red",
            "white", "tile", "trim", "dark"]
# the colours a landmark starts from (light limestone, slate, copper green); each one names its own over these. The
# shader treats stone, facade, marble, plinth, paving and trim as stone, roof, tile and dark as roofing, copper and
# glass in their own way, and leaves bronze, gold, water, red and white as they are: painted steel goes there
PAL = {"stone": "#DDD9D0", "facade": "#DDD9D0", "roof": "#8E98A4", "copper": "#6FA58E", "glass": "#88A4B8",
       "bronze": "#55625A", "gold": "#D9B455", "marble": "#EFECE4", "water": "#449FB9", "plinth": "#B8B2A6",
       "paving": "#CCC7BC", "red": "#C8102E", "white": "#F4F4F2", "tile": "#6D6F73", "trim": "#E4DFD3", "dark": "#3E4650"}
NO_WIN = {"bay": 4.0, "w": 1.0, "plinth": 0, "rows": [], "style": 0}


def pal(**over):
    p = dict(PAL, **over)
    return [p[k] for k in PAL_KEYS]


def merc_y(lat):
    return R_EARTH * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


# ------------------------------------------------------------------------------------------------------- plane shapes
def hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts

    def half(seq):
        out = []
        for p in seq:
            while len(out) >= 2 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return half(pts) + half(pts[::-1])


def fit_rect(pts):
    """the smallest rectangle around the points: (frame at its middle with u along its long side, length, width)."""
    h = hull(pts)
    best = None
    for i in range(len(h)):
        a, b = h[i - 1], h[i]
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        c, s = math.cos(ang), math.sin(ang)
        us = [c * p[0] + s * p[1] for p in h]
        vs = [-s * p[0] + c * p[1] for p in h]
        w, d = max(us) - min(us), max(vs) - min(vs)
        if best is None or w * d < best[0]:
            um, vm = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            best = (w * d, ang, c * um - s * vm, s * um + c * vm, w, d)
    _, ang, cx, cy, w, d = best
    if d > w:
        ang, w, d = ang + math.pi / 2, d, w
    return Frame(cx, cy, ang), w, d


def facing(F, bearing):
    """the frame turned by quarter turns so that u points nearest to the compass bearing (degrees, north 0, east 90):
    the building's own axes from its outline, its front from what is known of it."""
    want = math.radians(90 - bearing)
    k = min(range(4), key=lambda i: abs((F.angle + i * math.pi / 2 - want + math.pi) % (2 * math.pi) - math.pi))
    return Frame(F.ox, F.oy, F.angle + k * math.pi / 2)


def bearing_of(F):
    return (90 - math.degrees(F.angle)) % 360


def extent(F, pts):
    us = [F.uv(*p)[0] for p in pts]
    vs = [F.uv(*p)[1] for p in pts]
    return min(us), max(us), min(vs), max(vs)


def ellipse(cx, cy, rx, ry, n, rot=0.0, a0=0.0):
    c, s = math.cos(rot), math.sin(rot)
    out = []
    for k in range(n):
        t = a0 + 2 * math.pi * k / n
        x, y = rx * math.cos(t), ry * math.sin(t)
        out.append((cx + c * x - s * y, cy + s * x + c * y))
    return out


# ------------------------------------------------------------------------------------------------- shapes in a frame
class B:
    """a mesh and a frame: the shapes the models share, in the frame's u (out of the front), v (along it) and z."""

    def __init__(self, M, F):
        self.M, self.F = M, F

    def at(self, u, v, du=0.0, dv=0.0, turn=0.0):
        """the same mesh in a frame moved to (u, v) and turned by turn degrees."""
        x, y = self.F.p(u, v)
        return B(self.M, Frame(x, y, self.F.angle + math.radians(turn)))

    def on(self, M):
        return B(M, self.F)

    def p(self, u, v, z):
        return (*self.F.p(u, v), z)

    def tri(self, a, b, c, m):
        self.M.tri(self.p(*a), self.p(*b), self.p(*c), m)

    def quad(self, a, b, c, d, m):
        self.M.quad(self.p(*a), self.p(*b), self.p(*c), self.p(*d), m)

    def poly(self, uv, z0, z1, wall, top=None, bottom=False):
        """a prism over a polygon given in u, v."""
        self.M.prism([[self.F.p(u, v) for u, v in uv]], z0, z1, wall, wall if top is None else top, bottom)

    def box(self, u0, u1, v0, v1, z0, z1, m, top=None, bottom=False):
        self.M.prism([self.F.rect(u0, u1, v0, v1)], z0, z1, m, m if top is None else top, bottom)

    def slab(self, u0, u1, v0, v1, z0, z1, m):
        """a box seen from below too (a deck, a cornice over an opening)."""
        self.box(u0, u1, v0, v1, z0, z1, m, bottom=True)

    def beam(self, a, b, w, h, m):
        self.M.beam(self.p(*a), self.p(*b), w, h, m)

    def rod(self, a, b, w, m):
        """a square bar without its ends (a truss member, a hanger: half the corners of a beam)."""
        pa, pb = self.p(*a), self.p(*b)
        d = [pb[i] - pa[i] for i in range(3)]
        ln = math.sqrt(sum(c * c for c in d)) or 1
        d = [c / ln for c in d]
        up = (0, 0, 1) if abs(d[2]) < 0.9 else (1, 0, 0)
        sx = (d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0])
        sl = math.sqrt(sum(c * c for c in sx))
        sx = [c / sl * w / 2 for c in sx]
        sy = [(d[1] * sx[2] - d[2] * sx[1]), (d[2] * sx[0] - d[0] * sx[2]), (d[0] * sx[1] - d[1] * sx[0])]
        cs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        A = [tuple(pa[i] + e * sx[i] + f * sy[i] for i in range(3)) for e, f in cs]
        Bq = [tuple(pb[i] + e * sx[i] + f * sy[i] for i in range(3)) for e, f in cs]
        for i in range(4):
            j = (i + 1) % 4
            self.M.quad(A[i], A[j], Bq[j], Bq[i], m)

    def line(self, pts, w, m, h=None):
        """beams along points (u, v, z): a cable, an arch rib."""
        for a, b in zip(pts, pts[1:]):
            self.beam(a, b, w, w if h is None else h, m)

    def hip(self, u0, u1, v0, v1, z, rh, m, ridge=None):
        """a hipped roof on a rectangle, the ridge along its long side (ridge: its length, 0 for a pyramid)."""
        du, dv = u1 - u0, v1 - v0
        um, vm = (u0 + u1) / 2, (v0 + v1) / 2
        if du >= dv:
            r = max(0.0, du - dv) if ridge is None else ridge
            a, b = (um - r / 2, vm, z + rh), (um + r / 2, vm, z + rh)
            self.quad((u0, v0, z), (u1, v0, z), b, a, m)
            self.quad((u1, v1, z), (u0, v1, z), a, b, m)
            self.tri((u0, v1, z), (u0, v0, z), a, m)
            self.tri((u1, v0, z), (u1, v1, z), b, m)
        else:
            r = max(0.0, dv - du) if ridge is None else ridge
            a, b = (um, vm - r / 2, z + rh), (um, vm + r / 2, z + rh)
            self.quad((u1, v0, z), (u1, v1, z), b, a, m)
            self.quad((u0, v1, z), (u0, v0, z), a, b, m)
            self.tri((u0, v0, z), (u1, v0, z), a, m)
            self.tri((u1, v1, z), (u0, v1, z), b, m)

    def gable(self, u0, u1, v0, v1, z, rh, m, gm, along="v"):
        """a gabled roof, the ridge along v (or u), gm the gables' material."""
        if along == "v":
            um = (u0 + u1) / 2
            self.quad((u0, v0, z), (u0, v1, z), (um, v1, z + rh), (um, v0, z + rh), m)
            self.quad((u1, v1, z), (u1, v0, z), (um, v0, z + rh), (um, v1, z + rh), m)
            self.tri((u0, v0, z), (u1, v0, z), (um, v0, z + rh), gm)
            self.tri((u0, v1, z), (u1, v1, z), (um, v1, z + rh), gm)
        else:
            vm = (v0 + v1) / 2
            self.quad((u0, v0, z), (u1, v0, z), (u1, vm, z + rh), (u0, vm, z + rh), m)
            self.quad((u1, v1, z), (u0, v1, z), (u0, vm, z + rh), (u1, vm, z + rh), m)
            self.tri((u0, v0, z), (u0, v1, z), (u0, vm, z + rh), gm)
            self.tri((u1, v0, z), (u1, v1, z), (u1, vm, z + rh), gm)

    def pyr(self, u0, u1, v0, v1, z, rh, m):
        roof_pyramid(self.M, self.F.rect(u0, u1, v0, v1), z, rh, m)

    def ring(self, u, v, r, n, a0=0.0, rv=None):
        return [(u + r * math.cos(a0 + 2 * math.pi * k / n), v + (r if rv is None else rv) * math.sin(a0 + 2 * math.pi * k / n)) for k in range(n)]

    def lathe(self, u, v, prof, m, n=16, a0=0.0, cap=True, mats=None, squash=1.0):
        """a turned shape: prof is (radius, z) from the bottom up; mats a material per step (else m); squash the
        radius along v over that along u (an oval)."""
        prev = None
        for k, (r, z) in enumerate(prof):
            ring = [self.F.p(*q) for q in self.ring(u, v, r, n, a0, r * squash)]
            if prev is not None:
                mm = m if mats is None else mats[k - 1]
                if r < 1e-6:
                    for i in range(n):
                        self.M.tri((*prev[0][i], prev[1]), (*prev[0][(i + 1) % n], prev[1]), (*self.F.p(u, v), z), mm)
                else:
                    self.M.band(prev[0], ring, prev[1], z, mm)
            prev = (ring, z)
        if cap and prof[-1][0] > 1e-6:
            self.M.cap([prev[0]], prev[1], m if mats is None else mats[-1])

    def cyl(self, u, v, z0, z1, r0, r1, m, n=12, top=True, a0=0.0):
        self.lathe(u, v, [(r0, z0), (r1, z1)], m, n, a0, top)

    def dome(self, u, v, z, r, h, m, n=16, rows=5, a0=0.0, upto=1.0, squash=1.0):
        """a dome of radius r and height h (upto: the part of the quarter circle built, below 1 leaves it open)."""
        prof = [(r * math.cos(math.pi / 2 * upto * k / rows), z + h * math.sin(math.pi / 2 * upto * k / rows)) for k in range(rows + 1)]
        if upto >= 1:
            prof[-1] = (0.0, z + h)
        self.lathe(u, v, prof, m, n, a0, squash=squash)
        return prof[-1]

    def column(self, u, v, z0, h, r, m=MARBLE, n=8, cap=TRIM):
        """a plain column for the far view: base, tapering shaft, a square capital."""
        self.box(u - r * 1.2, u + r * 1.2, v - r * 1.2, v + r * 1.2, z0, z0 + h * 0.04, cap)
        self.cyl(u, v, z0 + h * 0.04, z0 + h * 0.93, r, r * 0.84, m, n, False)
        self.box(u - r * 1.25, u + r * 1.25, v - r * 1.25, v + r * 1.25, z0 + h * 0.93, z0 + h, cap)

    def arch(self, a, b, z0, zs, z1, hw, m, back=DARK, depth=0.0, n=5, sill=None, pointed=False):
        """a wall from a to b (u, v) between z0 and z1 with one round-headed opening in its middle: half as wide as
        hw, its arch springing at zs; behind it, depth metres in (to the left of a to b), a dark panel (back None:
        open, to see through). sill: the opening starts there, wall below. pointed: a pointed arch."""
        (ua, va), (ub, vb) = a, b
        ln = math.hypot(ub - ua, vb - va)
        du, dv = (ub - ua) / ln, (vb - va) / ln
        c = ln / 2
        P = lambda s, z: (ua + du * s, va + dv * s, z)  # noqa: E731
        zb = z0 if sill is None else sill
        rise = hw * (1.5 if pointed else 1.0)
        top = min(z1, zs + rise)
        if c - hw > 0.01:
            self.quad(P(0, z0), P(c - hw, z0), P(c - hw, z1), P(0, z1), m)
            self.quad(P(c + hw, z0), P(ln, z0), P(ln, z1), P(c + hw, z1), m)
        if zb > z0:
            self.quad(P(c - hw, z0), P(c + hw, z0), P(c + hw, zb), P(c - hw, zb), m)
        arc = []
        for k in range(n + 1):
            t = math.pi * k / n
            if pointed:
                x = math.cos(t)
                arc.append((c + hw * x, zs + rise * (1 - abs(x)) ** 0.6))
            else:
                arc.append((c + hw * math.cos(t), zs + hw * math.sin(t)))
        for (s0, y0), (s1, y1) in zip(arc, arc[1:]):
            self.quad(P(s0, y0), P(s1, y1), P(s1, z1), P(s0, z1), m)
        if back is not None:
            nu, nv = -dv * depth, du * depth
            Q = lambda s, z: (ua + du * s + nu, va + dv * s + nv, z)  # noqa: E731
            self.quad(Q(c - hw, zb), Q(c + hw, zb), Q(c + hw, top), Q(c - hw, top), back)
            if depth > 0.05:
                # the reveals: the opening's sides and soffit, so the depth shows from the side
                self.quad(P(c - hw, zb), Q(c - hw, zb), Q(c - hw, zs), P(c - hw, zs), m)
                self.quad(P(c + hw, zb), Q(c + hw, zb), Q(c + hw, zs), P(c + hw, zs), m)

    def arcade(self, a, b, count, z0, zs, z1, hw, m, **kw):
        """count arches in a row from a to b."""
        (ua, va), (ub, vb) = a, b
        for k in range(count):
            t0, t1 = k / count, (k + 1) / count
            self.arch((ua + (ub - ua) * t0, va + (vb - va) * t0), (ua + (ub - ua) * t1, va + (vb - va) * t1), z0, zs, z1, hw, m, **kw)

    def pediment(self, u, v0, v1, z, rh, depth, face=TRIM, slope=ROOF):
        """a gable front at u over v0..v1, its roof running depth back."""
        vm = (v0 + v1) / 2
        self.tri((u, v0, z), (u, v1, z), (u, vm, z + rh), face)
        self.quad((u, v0, z), (u, vm, z + rh), (u - depth, vm, z + rh), (u - depth, v0, z), slope)
        self.quad((u, v1, z), (u, vm, z + rh), (u - depth, vm, z + rh), (u - depth, v1, z), slope)


# ------------------------------------------------------------------------------------------------------- one landmark
class Site:
    """one model: its anchor, the OpenStreetMap elements around it, the far, near and lo meshes, protos and copies."""

    def __init__(self, lm, els):
        self.id, self.name, self.lm = lm["id"], lm["name"], lm
        self.els = els
        self.by = {(e["type"], e["id"]): e for e in els}
        self.q = lm.get("q", 32)
        self.far, self.near, self.lo = Mesh(self.q), Mesh(self.q), Mesh(self.q)
        self.protos, self.proto_ix, self.inst = [], {}, []
        self.cut, self.tap, self.height, self.notes = [], [], 0, []
        self.lon0 = self.lat0 = None

    # --- where
    def anchor(self, lon, lat):
        self.lon0, self.lat0 = round(lon, 7), round(lat, 7)
        self.k = math.cos(math.radians(self.lat0))
        self.y0 = merc_y(self.lat0)

    def anchor_on(self, typ, i):
        g = self.geom(typ, i)
        self.anchor((min(p[0] for p in g) + max(p[0] for p in g)) / 2, (min(p[1] for p in g) + max(p[1] for p in g)) / 2)

    def P(self, lon, lat):
        return (math.radians(lon - self.lon0) * R_EARTH * self.k, (merc_y(lat) - self.y0) * self.k)

    def lonlat(self, x, y):
        return (self.lon0 + math.degrees(x / (R_EARTH * self.k)),
                math.degrees(2 * math.atan(math.exp((self.y0 + y / self.k) / R_EARTH)) - math.pi / 2))

    # --- OpenStreetMap
    def geom(self, typ, i):
        """every corner of an element as (lon, lat)."""
        e = self.by[(typ, i)]
        if typ == "node":
            return [(e["lon"], e["lat"])]
        if typ == "way":
            return [(p["lon"], p["lat"]) for p in e["geometry"]]
        return [(p["lon"], p["lat"]) for m in e["members"] if m.get("geometry") and m.get("role") != "inner" for p in m["geometry"]]

    def node(self, i):
        e = self.by[("node", i)]
        return self.P(e["lon"], e["lat"])

    def line(self, i):
        return [self.P(*p) for p in self.geom("way", i)]

    def ring(self, typ, i):
        """an outline, counter-clockwise, in metres: a closed way, or a relation's outer ways joined end to end (its
        largest ring)."""
        if typ == "way":
            return ccw(clean([self.P(*p) for p in self.geom(typ, i)]))
        ways = [[(p["lon"], p["lat"]) for p in m["geometry"]] for m in self.by[(typ, i)]["members"]
                if m["type"] == "way" and m.get("geometry") and m.get("role") != "inner"]
        rings = []
        while ways:
            cur = ways.pop(0)
            while cur[0] != cur[-1]:
                for k, w in enumerate(ways):
                    if w[0] == cur[-1]:
                        cur += ways.pop(k)[1:]
                        break
                    if w[-1] == cur[-1]:
                        cur += ways.pop(k)[-2::-1]
                        break
                else:
                    break
            rings.append(ccw(clean([self.P(*p) for p in cur])))
        return max(rings, key=lambda r: abs(area2(r)))

    def tag(self, typ, i, k, d=None):
        return self.by[(typ, i)].get("tags", {}).get(k, d)

    def find(self, name=None, **tags):
        """the largest element whose name matches and whose tags are these (building_part="yes" for building:part)."""
        best = None
        for e in self.els:
            t = e.get("tags", {})
            if name and not re.search(name, t.get("name", "")):
                continue
            if any(t.get({"building_part": "building:part", "roof_shape": "roof:shape"}.get(k, k)) != v for k, v in tags.items()):
                continue
            try:
                g = self.geom(e["type"], e["id"])
            except KeyError:
                continue
            if not g:
                continue
            a = (max(p[0] for p in g) - min(p[0] for p in g)) * (max(p[1] for p in g) - min(p[1] for p in g))
            if best is None or a > best[0]:
                best = (a, e["type"], e["id"])
        assert best, f"{self.id}: nothing in OpenStreetMap's data named {name} {tags}"
        return best[1], best[2]

    def parts(self, rings, pad=2.0):
        """OpenStreetMap's building parts whose middle lies in rings: (tags, ring) each."""
        out = []
        for e in self.els:
            t = e.get("tags", {})
            if e["type"] != "way" or t.get("building:part", "no") == "no" or len(e.get("geometry", [])) < 4:
                continue
            r = self.ring("way", e["id"])
            if len(r) < 3:
                continue
            c = centroid(r)
            if any(inside(c, o) for o in rings) or any(inside(c, offset(o, -pad)) for o in rings):
                out.append((t, r, e["id"]))
        return out

    # --- building
    def proto(self, key, make):
        if key not in self.proto_ix:
            self.proto_ix[key] = len(self.protos)
            self.protos.append(make())
        return self.proto_ix[key]

    def put(self, key, make, x, y, z, heading=0.0, scale=1.0):
        self.inst.append((self.proto(key, make), x, y, z, heading, scale))

    def cut_ring(self, ring, pad=1.5):
        """a footprint the map's own buildings are left out of (a little wider: a tile's outline is not ours)."""
        r = ccw(clean(list(ring)))
        self.cut.append(offset(r, -pad) if pad else r)

    def check(self, what, ring, F, u0, u1, v0, v1):
        """how the model's rectangle (in F) lies on OpenStreetMap's outline: printed with the build."""
        a0, a1, b0, b1 = extent(F, ring)
        d = max(abs(a0 - u0), abs(a1 - u1), abs(b0 - v0), abs(b1 - v1))
        self.notes.append(f"{what}: outline {a1 - a0:.1f} x {b1 - b0:.1f} m, model {u1 - u0:.1f} x {v1 - v0:.1f} m, "
                          f"front toward {bearing_of(F):.0f} deg, edges within {d:.1f} m")


def along(ring, step, inset=0.6, min_edge=6.0):
    """places along a ring's edges, step apart and inset metres in: (x, y, heading of the outward normal in degrees),
    for the statues on an attic, the posts of a railing."""
    out = []
    r = ccw(list(ring))
    for i in range(len(r)):
        a, b = r[i], r[(i + 1) % len(r)]
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        if ln < min_edge:
            continue
        n = max(1, round(ln / step))
        dx, dy = (b[0] - a[0]) / ln, (b[1] - a[1]) / ln
        for k in range(n):
            t = (k + 0.5) / n * ln
            out.append((a[0] + dx * t - dy * inset, a[1] + dy * t + dx * inset, math.degrees(math.atan2(-dx, dy))))
    return out


def lattice(L, b, u, v, levels, mats, w, a0=math.pi / 4, n=4, brace=True, solid=True, rings=True):
    """a lattice mast or leg: levels are (half width, z) from the bottom up, or (half width, z, du, dv) where a
    stage stands off the axis (a leaning leg); mats the paint of each stage. The corner
    rafters and the rings between the stages are drawn from far, the crossed braces only close up, and further out
    flat faces stand in for them (a thin lattice would flicker away)."""
    far, near, lo = b.on(L.far), b.on(L.near), b.on(L.lo)
    for k in range(len(levels) - 1):
        (h0, z0, *o0), (h1, z1, *o1) = levels[k], levels[k + 1]
        o0, o1 = o0 or (0, 0), o1 or (0, 0)
        m = mats[k % len(mats)] if isinstance(mats, (list, tuple)) else mats
        c0 = [(*q, z0) for q in b.ring(u + o0[0], v + o0[1], h0 / math.cos(math.pi / n), n, a0)]
        c1 = [(*q, z1) for q in b.ring(u + o1[0], v + o1[1], h1 / math.cos(math.pi / n), n, a0)]
        for i in range(n):
            j = (i + 1) % n
            far.rod(c0[i], c1[i], w, m)
            if rings and h1 > w:
                far.rod(c1[i], c1[j], w * 0.7, m)
            if brace and h0 > w * 1.5:
                near.rod(c0[i], c1[j], w * 0.55, m)
                near.rod(c0[j], c1[i], w * 0.55, m)
            if solid:
                lo.quad(c0[i], c0[j], c1[j], c1[i], m)


def num(v, d=None):
    try:
        return float(str(v).split()[0].replace(",", "."))
    except (TypeError, ValueError, IndexError):
        return d


def massing(L, M, rings, h=12.0, wall=FACADE, roof=ROOF, shape="hipped", pitch=35, skip=(), only=None, roofs=None, walls=None, body=None):
    """the building as OpenStreetMap's parts give it: each part's walls from its min_height to its eaves and a roof
    of its roof:shape (hipped, pyramidal, dome, gabled, flat), with h and shape where a part states none. roofs /
    walls: a material by the part's id. Returns the parts used; with none, the outline itself is built."""
    used = []
    if body:
        # (the outline as the body, to its eaves body[0] with a roof body[1] high; the parts stand in and on it)
        for r in rings:
            M.walls(r, 0, body[0], wall)
        if body[1] > 0:
            roof_inset(M, rings, body[0], body[1], roof, pitch=pitch)
        else:
            M.cap(rings, body[0], roof)
    for t, r, i in L.parts(rings):
        if i in skip or (only is not None and i not in only) or t.get("building:part") == "roof" and not num(t.get("height")):
            continue
        top = num(t.get("height"), h)
        z0 = num(t.get("min_height"), 0.0)
        sh = t.get("roof:shape", shape if z0 == 0 else "flat")
        rh = num(t.get("roof:height"), None)
        if rh is None:
            rh = 0.0 if sh == "flat" else min(top - z0, max(2.0, 0.16 * top))
        rh = min(rh, top - z0)
        eave = top - rh
        wm, rm = (walls or {}).get(i, wall), (roofs or {}).get(i, roof)
        if t.get("building:part") != "roof" and eave > z0:
            M.walls(r, z0, eave, wm)
        build_roof(M, r, eave, rh, sh, rm, wm)
        used.append((t, r, i, top))
    if not used and not body:
        for r in rings:
            M.walls(r, 0, h, wall)
            build_roof(M, r, h, max(2.0, 0.16 * h), shape, roof, wall, pitch)
    return used


def build_roof(M, r, z, rh, shape, m, gable=FACADE, pitch=35):
    if rh <= 0.05 or shape in ("flat", "skillion"):
        M.cap([r], z + (rh / 2 if shape == "skillion" else 0), m)
    elif shape in ("pyramidal", "tent", "cone", "conical"):
        roof_pyramid(M, r, z, rh, m)
    elif shape in ("dome", "onion", "round"):
        roof_dome(M, r, z, rh, m)
    elif shape == "gabled" and len(r) == 4:
        roof_gabled_rect(M, r, z, rh, m, gable)
    elif shape == "mansard":
        roof_mansard(M, [r], z, rh, m)
    else:
        # (the pitch that brings a hipped roof of this height to a ridge over the part's narrow side)
        _, w, d = fit_rect(r)
        roof_inset(M, [r], z, rh, m, pitch=max(12, min(60, math.degrees(math.atan2(rh, max(1.0, d / 2))))))


# ------------------------------------------------------------------------------------------------------ the writing
def extents(L):
    pts = [(x / M.q, y / M.q, z / M.q) for M in (L.far, L.near, L.lo) for x, y, z, _ in M.v]
    for pi, x, y, z, hd, sc in L.inst:
        pts.append((x, y, z + max(v[2] for v in L.protos[pi].v) / Q_PROTO * sc))
    return pts


def write(L):
    lm = L.lm
    lim = 32767 / L.q
    pts = extents(L)
    far_out = max(max(abs(p[0]), abs(p[1]), abs(p[2])) for p in pts)
    assert far_out < lim, f"{L.id}: {far_out:.0f} m from its anchor, int16 at 1/{L.q} m reaches {lim:.0f} m (set q)"
    head, blobs, off = {"q": L.q, "qp": Q_PROTO}, [], 0

    def push(b):
        nonlocal off
        pad = (-len(b)) % 4
        blobs.append(b + b"\0" * pad)
        at = off
        off += len(b) + pad
        return at

    def mesh(M):
        vb, ib, w = mesh_bytes(M)
        return {"v": [push(vb), len(M.v)], "i": [push(ib), len(M.t) * 3, w]}

    head["far"], head["near"], head["lo"] = mesh(L.far), mesh(L.near), mesh(L.lo)
    head["protos"] = [mesh(p) for p in L.protos]
    head["inst"] = [push(b"".join(struct.pack("<6f", *x) for x in L.inst)), len(L.inst)]
    ll = lambda r: [[round(c, 6) for c in L.lonlat(*p)] for p in r]  # noqa: E731
    head["meta"] = {"cut": [ll(r) for r in L.cut], "hide": [], "pal": lm["pal"], "win": lm.get("win", NO_WIN), "key": bool(lm.get("key", False))}
    if L.tap:
        head["meta"]["tap"] = [ll(r) for r in L.tap]
    hj = json.dumps(head, separators=(",", ":")).encode()
    hj += b" " * ((-len(hj)) % 4)
    data = b"TML1" + struct.pack("<I", len(hj)) + hj + b"".join(blobs)
    os.makedirs(OUT, exist_ok=True)
    open(os.path.join(OUT, L.id + ".bin"), "wb").write(data)
    close = len(L.far.t) + len(L.near.t) + sum(len(L.protos[p].t) for p, *_ in L.inst)
    verts = len(L.far.v) + len(L.near.v) + len(L.lo.v) + sum(len(L.protos[p].v) for p, *_ in L.inst)
    # (the box the index gives: the model and the ground it clears)
    xs, ys = [p[0] for p in pts] + [p[0] for r in L.cut for p in r], [p[1] for p in pts] + [p[1] for r in L.cut for p in r]
    w, s = L.lonlat(min(xs), min(ys))
    e, n = L.lonlat(max(xs), max(ys))
    entry = {"id": L.id, "name": L.name, "kind": lm.get("kind", "sehenswert"), "at": [L.lon0, L.lat0],
             "box": [round(w, 5), round(s, 5), round(e, 5), round(n, 5)], "h": round(L.height or max(p[2] for p in pts), 1)}
    if lm.get("addr"):
        entry["addr"] = lm["addr"]
    stat = {"id": L.id, "at": [L.lon0, L.lat0], "verts": verts, "tris": close, "far": len(L.far.t) + len(L.lo.t), "kb": round(len(data) / 1024, 1)}
    print(f"{L.id}: {len(data) / 1024:.1f} KB, {verts} corners, {close} triangles close up ({len(L.far.t)} far, {len(L.lo.t)} stand-ins, "
          f"{len(L.inst)} copies of {len(L.protos)} shapes), {entry['h']} m high, at {L.lat0}, {L.lon0}")
    for nline in L.notes:
        print("   ", nline)
    return entry, stat


def registry():
    import landmark_world_at, landmark_world_eu, landmark_world_ov  # noqa: E401  (the models themselves, one function each)
    return landmark_world_at.LANDMARKS + landmark_world_eu.LANDMARKS + landmark_world_ov.LANDMARKS


def list_osm(site):
    """what OpenStreetMap has around a site: each building, part and structure with its size and heading."""
    els = json.load(open(OSM))[site]
    L = Site({"id": site, "name": site}, els)
    g = [q for e in els if e["type"] != "relation" for q in L.geom(e["type"], e["id"])]
    L.anchor(sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g))
    print(site, "around", L.lat0, L.lon0)
    rows = []
    for e in els:
        t = e.get("tags", {})
        try:
            pts = [L.P(*p) for p in L.geom(e["type"], e["id"])]
        except KeyError:
            continue
        if not pts:
            continue
        size = ""
        a = 0
        if len(pts) > 2:
            F, w, d = fit_rect(pts)
            a = w * d
            size = f"{w:.0f}x{d:.0f} m, axis {bearing_of(F) % 180:.0f} deg"
        cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        keys = ("name", "building", "building:part", "height", "min_height", "roof:shape", "roof:height", "man_made", "bridge:support", "historic", "bridge", "highway")
        rows.append((-a, f"{e['type'][0]}{e['id']} [{cx:.0f},{cy:.0f}] {size} " + " ".join(f"{k}={t[k]}" for k in keys if k in t)))
    for _, r in sorted(rows):
        print(" ", r[:230])


def main():
    if sys.argv[1:2] == ["--osm"]:
        return list_osm(sys.argv[2])
    want = set(sys.argv[1:])
    osm = json.load(open(OSM))
    path = os.path.join(OUT, "index.json")
    old = {e["id"]: e for e in json.load(open(path))["items"]} if os.path.exists(path) else {}
    items, stats = [], []
    for lm in registry():
        if want and lm["id"] not in want:
            if lm["id"] in old:
                items.append(old[lm["id"]])
            continue
        L = Site(lm, osm[lm.get("site", lm["id"])])
        lm["build"](L)
        entry, stat = write(L)
        items.append(entry)
        stats.append(stat)
    os.makedirs(OUT, exist_ok=True)
    json.dump({"v": 1, "items": items}, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(len(items), "landmarks ->", path, f"({os.path.getsize(path) / 1024:.1f} KB)")
    if os.environ.get("STATS"):
        json.dump(stats, open(os.environ["STATS"], "w"))


if __name__ == "__main__":
    main()

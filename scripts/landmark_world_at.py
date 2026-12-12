"""The landmark models of Austria (scripts/landmarks_world.py builds them): each one a function that reads its outline
and heading from OpenStreetMap and builds the rest from published dimensions (docs/landmarks.md names them)."""
import math

from landmarks_world import (B, Frame, along, bearing_of, centroid, extent, facing, fit_rect, lattice, massing, pal, offset, inside, num,
                             proto_column, proto_flag, proto_statue, Mesh, Q_PROTO,
                             STONE, FACADE, ROOF, COPPER, GLASS, BRONZE, GOLD, MARBLE, PLINTH, PAVING, RED, WHITE, TILE, TRIM, DARK)


def statues(L, ring, z, step=8.5, h=2.4, m=MARBLE, inset=0.7, min_edge=12.0):
    """figures on an attic along a ring's longer edges (close up only)."""
    for x, y, hd in along(ring, step, inset, min_edge):
        L.put(("statue", h, m), lambda: proto_statue(h, m, 0.6), x, y, z, hd)


# ------------------------------------------------------------------------------------------------------- Donauturm
def donauturm(L):
    """252 m: a concrete shaft tapering from 12 m at the ground to 6.2 m under the pod, the terrace at 150 m, the two
    turning floors at 160 and 170 m, the steel mast above."""
    t, i = L.find("Donauturm")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    cx, cy = centroid(ring)
    b = B(L.far, Frame(cx, cy, 0))
    n = B(L.near, b.F)
    # the foyer ring at the foot, the shaft
    b.lathe(0, 0, [(10.5, 0), (10.5, 4.6), (9.6, 5.4), (6.2, 5.4)], STONE, 24, mats=[GLASS, ROOF, ROOF])
    b.lathe(0, 0, [(6.1, 0), (5.2, 20), (4.3, 60), (3.6, 105), (3.1, 148.5)], STONE, 20, cap=False)
    # the pod: the open terrace at 150 m, the closed drum, the two glazed floors, the roof
    b.lathe(0, 0, [(3.2, 147.2), (8.9, 149.3), (8.9, 150.0), (4.2, 150.0), (4.2, 153.2), (7.8, 153.2), (7.8, 156.0), (9.2, 156.2),
                   (9.2, 160.3), (9.35, 160.3), (9.35, 161.2), (9.2, 161.2), (9.2, 165.6), (9.35, 165.6), (9.35, 166.5), (9.2, 166.5),
                   (9.2, 170.2), (9.5, 170.4), (9.5, 171.0), (5.0, 172.6), (2.6, 172.6), (2.6, 176.0)], STONE, 24,
            mats=[STONE, TRIM, PAVING, STONE, PAVING, DARK, TRIM, GLASS, TRIM, TRIM, TRIM, GLASS, TRIM, TRIM, TRIM, GLASS, TRIM, TRIM, ROOF, ROOF, STONE])
    # the terrace's railing and the mullions of the glazed floors, close up
    for k in range(36):
        a = 2 * math.pi * k / 36
        c, s = math.cos(a), math.sin(a)
        n.beam((8.8 * c, 8.8 * s, 150.0), (8.8 * c, 8.8 * s, 151.2), 0.1, 0.1, TRIM)
        n.beam((9.25 * c, 9.25 * s, 156.2), (9.25 * c, 9.25 * s, 170.2), 0.16, 0.16, TRIM)
    n.lathe(0, 0, [(8.8, 151.1), (8.8, 151.25)], TRIM, 36, cap=False)
    # the slit windows up the shaft's four sides
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        for z in range(12, 144, 6):
            r = 6.1 - (z / 148.5) * 3.0 + 0.12
            n.beam((r * math.cos(a), r * math.sin(a), z), (r * math.cos(a), r * math.sin(a), z + 2.4), 0.5, 0.2, DARK)
    # the mast: steel lattice in red and white up to 252 m
    lattice(L, b, 0, 0, [(1.7, 176), (1.55, 186), (1.4, 196), (1.25, 206), (1.1, 216), (0.95, 226), (0.8, 236), (0.6, 244)], [RED, WHITE], 0.34)
    b.cyl(0, 0, 244, 252, 0.3, 0.12, RED, 6)
    L.cut_ring(ring, 2.0)
    L.height = 252
    L.notes.append(f"shaft on the middle of OpenStreetMap's outline ({len(ring)} corners)")


# ------------------------------------------------------------------------------------------------------- Riesenrad
def riesenrad(L):
    """64.75 m high, the wheel 60.96 m across with 30 fields in its rim and 15 cabins (every second place since
    1947), the axle 10.78 m long on eight legs. The wheel's plane from OpenStreetMap's mapping of it."""
    t, i = L.find(building_part="yes", height="62.5")
    L.anchor_on(t, i)
    strips = [r for tg, r, _ in L.parts([[(-45, -45), (45, -45), (45, 45), (-45, 45)]], 0) if num(tg.get("height"), 0) > 50]
    F, w, d = fit_rect([p for r in strips for p in r])
    b, n, lo = B(L.far, F), B(L.near, F), B(L.lo, F)
    R, R2, zc, hv, S = 30.48, 27.3, 34.27, 2.3, BRONZE
    N = 30
    node = lambda r, k, v: (r * math.cos(2 * math.pi * k / N + math.pi / 2), v, zc + r * math.sin(2 * math.pi * k / N + math.pi / 2))  # noqa: E731
    for sv in (-hv, hv):
        for k in range(N):
            # the rim's two rings, its posts and diagonals; the spokes (wire ropes) from the hub's flanges
            b.beam(node(R, k, sv), node(R, k + 1, sv), 0.5, 0.5, S)
            b.beam(node(R2, k, sv), node(R2, k + 1, sv), 0.42, 0.42, S)
            b.beam(node(R, k, sv), node(R2, k, sv), 0.3, 0.3, S)
            n.beam(node(R, k, sv), node(R2, k + 1, sv), 0.22, 0.22, S)
            fl = math.copysign(3.4, sv)
            b.beam((0, fl, zc), node(R2, k, sv), 0.16, 0.16, S)
            n.beam((0, fl, zc), node(R2, k + 0.5, sv), 0.1, 0.1, S)
            n.beam((0, -fl * 0.4, zc), node(R2, k + 0.25, sv), 0.1, 0.1, S)
            n.beam((0, -fl * 0.4, zc), node(R2, k + 0.75, sv), 0.1, 0.1, S)
    for k in range(N):
        # the ties between the two rings of the rim
        b.beam(node(R, k, -hv), node(R, k, hv), 0.26, 0.26, S)
        n.beam(node(R2, k, -hv), node(R2, k, hv), 0.2, 0.2, S)
        if k % 2 == 0:
            n.beam(node(R, k, -hv), node(R, k + 1, hv), 0.14, 0.14, S)
    # (further out a faint disc between hub and rim stands in for the spokes' web)
    # the axle and its hub
    b.beam((0, -5.4, zc), (0, 5.4, zc), 1.1, 1.1, DARK)
    for sv in (-3.4, 3.4):
        ring = [(1.7 * math.cos(2 * math.pi * k / 12), sv, zc + 1.7 * math.sin(2 * math.pi * k / 12)) for k in range(12)]
        for k in range(12):
            b.tri((0, sv, zc), ring[k], ring[(k + 1) % 12], S)
    # the eight legs: on each side a steep pair and a splayed pair, tied half way up
    for sv in (-1, 1):
        top = (0, sv * 5.2, zc)
        feet = [(-15.5, sv * 8.6, 0), (-6.0, sv * 10.2, 0), (6.0, sv * 10.2, 0), (15.5, sv * 8.6, 0)]
        for f in feet:
            b.beam(f, top, 0.95, 0.95, S)
            b.box(f[0] - 1.3, f[0] + 1.3, f[1] - 1.3, f[1] + 1.3, 0, 1.1, PLINTH)
        mid = [tuple(f[j] + (top[j] - f[j]) * 0.42 for j in range(3)) for f in feet]
        for a, c in zip(mid, mid[1:]):
            b.beam(a, c, 0.45, 0.45, S)
        n.beam(feet[0], mid[1], 0.3, 0.3, S)
        n.beam(feet[3], mid[2], 0.3, 0.3, S)
        n.beam(feet[1], mid[0], 0.3, 0.3, S)
        n.beam(feet[2], mid[3], 0.3, 0.3, S)
    # the 15 cabins: red, a band of windows, a grey arched roof, hung between the rings
    for k in range(15):
        px, _, pz = node(R - 0.4, 2 * k, 0)
        b.beam((px, -hv, pz), (px, hv, pz), 0.24, 0.24, DARK)
        z0 = pz - 3.3
        b.box(px - 2.7, px + 2.7, -1.45, 1.45, z0, z0 + 2.45, RED, ROOF, bottom=True)
        b.box(px - 2.74, px + 2.74, -1.49, 1.49, z0 + 1.05, z0 + 1.85, WHITE, WHITE)
        b.box(px - 2.9, px + 2.9, -1.6, 1.6, z0 + 2.45, z0 + 2.62, ROOF)
        b.hip(px - 2.6, px + 2.6, -1.3, 1.3, z0 + 2.62, 0.4, ROOF)
        for du in (-2.2, 2.2):
            b.beam((px + du, 0, z0 + 2.9), (px, 0, pz), 0.14, 0.14, DARK)
        n.box(px - 2.76, px + 2.76, -1.51, 1.51, z0 + 1.15, z0 + 1.75, DARK, DARK)
    # the boarding hall under the wheel
    b.box(-9.5, 9.5, -6.2, 6.2, 0, 4.2, FACADE, ROOF)
    b.hip(-10.2, 10.2, -6.9, 6.9, 4.2, 1.6, ROOF)
    L.cut.append(F.rect(-32, 32, -5.5, 5.5))
    L.tap.append(F.rect(-31, 31, -14, 14))
    L.height = 64.75
    L.notes.append(f"wheel's plane along {bearing_of(F) % 180:.0f} deg, OpenStreetMap's mapping of the wheel {w:.1f} m long")


# ----------------------------------------------------------------------------------------------------- Schönbrunn
def schoenbrunn(L):
    """the palace's main block, about 180 m long, with its attic statues, the Ehrenhof's balcony on columns and the
    garden front's double stair. The parts and their heights from OpenStreetMap."""
    t, i = L.find("Schloss Schönbrunn", building="castle")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 20)   # (u: toward the Ehrenhof, north-north-east)
    used = massing(L, L.far, [ring], h=25, wall=FACADE, roof=ROOF)
    b, n = B(L.far, F), B(L.near, F)
    u0, u1, v0, v1 = extent(F, ring)
    # the garden front's terrace with its two flights, the Ehrenhof's balcony on eight columns
    b.box(u0 - 7.5, u0, -15, 15, 0, 4.4, PLINTH, PAVING)
    for s in (-1, 1):
        b.quad((u0 - 7.5, s * 15, 4.4), (u0 - 2.5, s * 15, 4.4), (u0 - 2.5, s * 34, 0), (u0 - 7.5, s * 34, 0), PAVING)
        b.quad((u0 - 7.5, s * 15, 4.4), (u0 - 7.5, s * 34, 0), (u0 - 7.5, s * 15, 0), (u0 - 7.5, s * 15, 0.01), PLINTH)
        b.quad((u0 - 2.5, s * 15, 4.4), (u0 - 2.5, s * 34, 0), (u0 - 2.5, s * 15, 0), (u0 - 2.5, s * 15, 0.01), PLINTH)
    b.arcade((u0 - 7.5, -15), (u0 - 7.5, 15), 5, 0, 2.2, 4.4, 1.7, PLINTH, depth=0.8)
    b.slab(u1 - 12, u1 - 5.5, -13, 13, 5.2, 5.9, TRIM)
    for k in range(8):
        v = -12 + k * 24 / 7
        b.column(u1 - 6.3, v, 0, 5.2, 0.42)
    # the attic's figures and vases along the long fronts, a flag over the middle
    eave = max(top for _, _, _, top in used) - 5 if used else 20
    statues(L, ring, eave, 9.0)
    L.put("flag", lambda: proto_flag(12), *F.p((u0 + u1) / 2 - 5, 0), 29, math.degrees(F.angle))
    L.cut_ring(ring)
    L.height = 29
    L.check("main block", ring, F, u0, u1, v0, v1)


# ------------------------------------------------------------------------------------------------------- Gloriette
def gloriette(L):
    """84.3 m long, 14.6 m deep, 25.95 m to the eagle: the glazed middle of three arches, a wing of four arches on
    each side on paired columns, the flat roof a terrace."""
    t, i = L.find("Gloriette", building="yes")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 20)   # (u: toward the palace)
    b, n = B(L.far, F), B(L.near, F)
    hl, zc, zw = 42.15, 1.2, 0.9
    b.box(-8.6, 8.6, -hl - 1.2, hl + 1.2, 0, zw, PLINTH, PAVING)
    # the middle: three arches each way, glazed, 19 m to the terrace
    for s in (-1, 1):
        b.arcade((s * 7.3, -s * 13.5), (s * 7.3, s * 13.5), 3, zw, 10.2, 15.4, 3.3, STONE, back=GLASS, depth=0.7)
        b.arch((-s * 7.3, s * 13.5), (s * 7.3, s * 13.5), zw, 10.2, 15.4, 3.3, STONE, back=GLASS, depth=0.7)
    b.slab(-7.9, 7.9, -14.1, 14.1, 15.4, 16.6, TRIM)
    b.box(-7.3, 7.3, -13.5, 13.5, 16.6, 19.0, STONE, PAVING)
    b.box(-6.2, 6.2, -12.4, 12.4, 19.0, 19.05, PAVING)
    # the eagle on its globe over the middle of the front, trophies on the attic's corners
    b.box(5.2, 7.3, -3.6, 3.6, 19.0, 21.2, TRIM)
    b.M.blob(*F.p(6.2, 0), 21.2, 1.5, 1.5, 1.25, STONE, 10, 5)
    b.M.blob(*F.p(6.2, 0), 23.3, 0.7, 0.9, 1.1, STONE, 8, 4)
    for s in (-1, 1):
        b.beam((6.2, 0, 24.4), (6.2, s * 2.6, 25.95), 0.5, 1.3, STONE)
        for v in (-12.2, 12.2):
            b.M.blob(*F.p(s * 6.2, v), 19.0, 1.1, 1.1, 1.3, STONE, 8, 4)
    # the wings: four open arches front and back, one at each end, 15 m to the cornice
    for sv in (-1, 1):
        va, vb = sv * 13.5, sv * hl
        for s in (-1, 1):
            b.arcade((s * 4.4, va), (s * 4.4, vb), 4, zw, 8.0, 12.6, 2.55, STONE, back=None)
        b.arch((-4.4, vb), (4.4, vb), zw, 8.0, 12.6, 2.55, STONE, back=None)
        lo_v, hi_v = min(va, vb), max(va, vb)
        b.slab(-5.0, 5.0, lo_v - (0.6 if sv < 0 else 0), hi_v + (0.6 if sv > 0 else 0), 12.6, 13.7, TRIM)
        b.box(-4.4, 4.4, lo_v, hi_v, 13.7, 15.0, STONE, PAVING)
        b.M.blob(*F.p(0, vb - sv * 1.6), 15.0, 1.3, 1.3, 1.5, STONE, 8, 4)
        # the paired columns before every pier (close up; plain shafts from further out)
        for k in range(5):
            v = va + (vb - va) * k / 4
            for s in (-1, 1):
                for dv in (-0.75, 0.75):
                    x, y = F.p(s * 5.0, v + dv)
                    L.put("col", lambda: proto_column(11.2, 0.5), x, y, zw + 0.5)
                B(L.lo, F).box(s * 5.0 - 0.5, s * 5.0 + 0.5, v - 1.25, v + 1.25, zw, 12.6, MARBLE)
        # the stairs at the wings' ends
        b.quad((-4.4, vb, zw), (4.4, vb, zw), (4.4, vb + sv * 5, 0), (-4.4, vb + sv * 5, 0), PAVING)
    for s in (-1, 1):
        for k in range(4):
            v = -13.5 + 27 * k / 3
            for dv in (-0.8, 0.8):
                x, y = F.p(s * 7.95, v + dv)
                L.put("col2", lambda: proto_column(14.0, 0.62), x, y, zw + 0.5)
            B(L.lo, F).box(s * 7.95 - 0.6, s * 7.95 + 0.6, v - 1.4, v + 1.4, zw, 15.4, MARBLE)
    L.cut_ring(ring, 1.0)
    L.height = 25.95
    L.check("arcade", ring, F, -8.6, 8.6, -hl - 6, hl + 6)


# ------------------------------------------------------------------------------------------------------- Belvedere
def belvedere(L):
    """the Oberes Belvedere: the stepped copper roofs of its pavilions from OpenStreetMap's parts, the four octagonal
    corner pavilions with their domes, the attic figures."""
    t, i = L.find("Oberes Belvedere")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 352)   # (u: toward the garden and the city)
    used = massing(L, L.far, [ring], h=18, wall=FACADE, roof=COPPER, body=(13.5, 3.5))
    b = B(L.far, F)
    u0, u1, v0, v1 = extent(F, ring)
    # the corner pavilions: octagons with a copper dome and a lantern
    for su in (u0 + 5.6, u1 - 5.6):
        for sv in (v0 + 5.6, v1 - 5.6):
            b.cyl(su, sv, 0, 17.0, 5.9, 5.9, FACADE, 8, False, math.pi / 8)
            b.lathe(su, sv, [(6.3, 17.0), (6.3, 17.6), (5.6, 17.6), (5.2, 19.6), (4.0, 21.6), (2.2, 23.0), (0.9, 23.6), (0.9, 25.0), (0.0, 26.4)], COPPER, 8, math.pi / 8,
                    mats=[TRIM, TRIM, COPPER, COPPER, COPPER, COPPER, TRIM, COPPER])
    # the middle pavilion's gable toward the garden, the entrance's three arches toward the south
    top = max((tp for _, _, _, tp in used), default=20)
    b.pediment(u1 + 0.3, -9, 9, top - 4.5, 3.6, 6, TRIM, COPPER)
    b.arcade((u0 - 0.4, -8), (u0 - 0.4, 8), 3, 0, 5.2, 9.0, 1.9, TRIM, depth=1.2)
    statues(L, ring, 17.0, 7.5, min_edge=9.0)
    L.cut_ring(ring)
    L.height = max(26.4, top)
    L.check("palace", ring, F, u0, u1, v0, v1)


# ------------------------------------------------------------------------------------------------------ Staatsoper
def staatsoper(L):
    """the opera on the Ring: the copper barrel roof over stage and house and the lower wings from OpenStreetMap's
    parts, the loggia of five arches in two storeys toward the Ring with the two winged horses on its corners."""
    t, i = L.find("Wiener Staatsoper")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 20)   # (u: toward the Opernring)
    parts = L.parts([ring])
    hall = max(parts, key=lambda p: num(p[0].get("height"), 0))[2]
    massing(L, L.far, [ring], h=22, wall=FACADE, roof=ROOF, roofs={hall: COPPER}, skip=(hall,))
    b = B(L.far, F)
    u0, u1, v0, v1 = extent(F, ring)
    # the house and stage: walls to 28 m, the barrel roof to 41 m along the building's length
    hr = [r for _, r, pid in parts if pid == hall][0]
    a0, a1, c0, c1 = extent(F, hr)
    L.far.walls(hr, 0, 28, FACADE)
    vm, hw = (c0 + c1) / 2, (c1 - c0) / 2
    prev = None
    for k in range(9):
        t_ = math.pi * k / 8
        cur = (vm - hw * math.cos(t_), 28 + 13 * math.sin(t_))
        if prev:
            b.quad((a0, prev[0], prev[1]), (a1, prev[0], prev[1]), (a1, cur[0], cur[1]), (a0, cur[0], cur[1]), COPPER)
            for ua in (a0, a1):
                b.tri((ua, prev[0], prev[1]), (ua, cur[0], cur[1]), (ua, vm, 28), TRIM)
        prev = cur
    # the loggia toward the Ring
    lu = u1
    b.box(lu - 0.2, lu + 0.1, -17.5, 17.5, 0, 19.5, STONE, ROOF)
    b.arcade((lu + 5.0, 16.5), (lu + 5.0, -16.5), 5, 0, 5.4, 8.6, 2.2, STONE, depth=4.6)
    b.arcade((lu + 5.0, 16.5), (lu + 5.0, -16.5), 5, 8.6, 14.0, 17.8, 2.2, STONE, depth=4.6, sill=9.7)
    for sv in (-16.5, 16.5):
        b.arch((lu + 0.1, sv), (lu + 5.0, sv), 0, 5.4, 8.6, 1.7, STONE, depth=0.6)
        b.arch((lu + 0.1, sv), (lu + 5.0, sv), 8.6, 14.0, 17.8, 1.7, STONE, depth=0.6, sill=9.7)
    b.slab(lu, lu + 5.5, -17.2, 17.2, 17.8, 19.0, TRIM)
    b.box(lu, lu + 5.0, -16.5, 16.5, 19.0, 19.9, STONE, COPPER)
    for sv in (-14.6, 14.6):
        b.box(lu + 2.2, lu + 4.6, sv - 1.2, sv + 1.2, 19.9, 21.6, TRIM)
        b.M.blob(*F.p(lu + 3.4, sv), 21.6, 1.7, 0.7, 1.0, BRONZE, 8, 4)
        b.beam((lu + 4.4, sv, 23.0), (lu + 5.0, sv, 24.6), 0.6, 0.5, BRONZE)
        b.beam((lu + 3.2, sv - 0.2, 23.2), (lu + 2.4, sv - 1.6, 25.4), 0.25, 1.1, BRONZE)
        b.beam((lu + 3.2, sv + 0.2, 23.2), (lu + 2.4, sv + 1.6, 25.4), 0.25, 1.1, BRONZE)
    # the roof's standing seams and its ridge, the figures on the wings' attics, the two flags before the loggia
    for k in range(1, 16):
        ua = a0 + (a1 - a0) * k / 16
        pts = [(ua, vm - hw * math.cos(math.pi * j / 8), 28.08 + 13 * math.sin(math.pi * j / 8)) for j in range(9)]
        for p_, q_ in zip(pts, pts[1:]):
            B(L.near, F).rod(p_, q_, 0.3, TRIM)
    b.beam((a0, vm, 41.1), (a1, vm, 41.1), 0.6, 0.5, COPPER)
    statues(L, ring, 22.0, 9.0, h=2.6, min_edge=20.0)
    for sv in (-20.5, 20.5):
        L.put("flag", lambda: proto_flag(15), *F.p(lu + 7.5, sv), 0, math.degrees(F.angle))
    L.cut_ring(ring)
    L.height = 41
    L.check("opera", ring, F, u0, u1, v0, v1)


# ------------------------------------------------------------------------------------- Kunsthistorisches Museum
def khm(L):
    """the museum on Maria-Theresien-Platz: the body from its outline, the octagonal dome 60 m high with the four
    small domes around it from OpenStreetMap's parts, the middle risalit's columns, the attic's figures."""
    t, i = L.find("Kunsthistorisches Museum")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    parts = L.parts([ring])
    dome = max(parts, key=lambda p: num(p[0].get("height"), 0))
    dc = centroid(dome[1])
    # (u: toward the square between the two museums, the side the dome stands on)
    du, dv = F.uv(*dc)
    F = facing(F, bearing_of(Frame(0, 0, math.atan2(dc[1] - F.oy, dc[0] - F.ox))))
    used = massing(L, L.far, [ring], h=30, wall=FACADE, roof=ROOF, body=(24.5, 3.0),
                   roofs={p[2]: COPPER for p in parts}, walls={p[2]: STONE for p in parts})
    b = B(L.far, F)
    u0, u1, v0, v1 = extent(F, ring)
    du, dv = F.uv(*dc)
    # the lantern and the figure of Pallas Athene on the dome
    top = num(dome[0].get("height"), 54)
    b.lathe(du, dv, [(2.2, top - 0.6), (2.2, top + 2.6), (2.6, top + 2.6), (1.4, top + 4.4), (0.5, top + 4.8)], COPPER, 8, mats=[STONE, TRIM, COPPER, COPPER])
    b.beam((du, dv, top + 4.8), (du, dv, top + 7.4), 0.5, 0.5, BRONZE)
    # the middle risalit toward the square: six columns over a rusticated ground floor, an attic above
    b.box(u1 - 0.5, u1 + 2.2, dv - 15, dv + 15, 0, 9.0, STONE, TRIM)
    for k in range(6):
        b.column(u1 + 1.3, dv - 12.5 + 5 * k, 9.0, 12.5, 0.75)
    b.slab(u1 - 0.5, u1 + 2.4, dv - 15, dv + 15, 21.5, 23.3, TRIM)
    b.box(u1 - 0.5, u1 + 1.6, dv - 14, dv + 14, 23.3, 26.8, STONE, ROOF)
    statues(L, ring, 24.5, 9.5, h=2.8)
    L.cut_ring(ring)
    L.height = top + 7.4
    L.check("museum", ring, F, u0, u1, v0, v1)


# --------------------------------------------------------------------------------------------------------- Uhrturm
def uhrturm(L):
    """Graz's clock tower on the Schloßberg, 28 m: the clock faces more than 5 m across on all four sides, the
    wooden gallery under the roof, the hipped roof with its three bell turrets."""
    t, i = L.find("Uhrturm")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    core = min((r for tt, r, _ in L.parts([ring]) if tt.get("roof:shape") == "hipped" and num(tt.get("height"), 0) >= 27), key=lambda r: -len(r), default=ring)
    F, w, d = fit_rect(core)
    b, n = B(L.far, F), B(L.near, F)
    hu, hv = w / 2, d / 2
    b.box(-hu - 0.5, hu + 0.5, -hv - 0.5, hv + 0.5, 0, 2.2, PLINTH)
    b.box(-hu, hu, -hv, hv, 0, 20.0, STONE)
    # the clock faces: white, a dark ring, the gilded hands (the long one shows the hours here)
    for k in range(4):
        f = b.at(0, 0, turn=90 * k)
        off = (hu if k % 2 == 0 else hv) + 0.14
        ring2 = [(off, 2.75 * math.cos(2 * math.pi * j / 20), 9.6 + 2.75 * math.sin(2 * math.pi * j / 20)) for j in range(20)]
        ring3 = [(off - 0.05, 3.1 * math.cos(2 * math.pi * j / 20), 9.6 + 3.1 * math.sin(2 * math.pi * j / 20)) for j in range(20)]
        for j in range(20):
            f.tri((off, 0, 9.6), ring2[j], ring2[(j + 1) % 20], WHITE)
            f.quad(ring2[j], ring2[(j + 1) % 20], ring3[(j + 1) % 20], ring3[j], DARK)
        f.beam((off + 0.1, 0, 9.6), (off + 0.1, 1.5, 11.5), 0.12, 0.3, GOLD)
        f.beam((off + 0.1, 0, 9.6), (off + 0.1, -1.1, 10.6), 0.12, 0.26, GOLD)
        for j in range(12):
            a = 2 * math.pi * j / 12
            n.on(L.near).at(0, 0, turn=90 * k).beam((off + 0.08, 2.2 * math.cos(a), 9.6 + 2.2 * math.sin(a)), (off + 0.08, 2.6 * math.cos(a), 9.6 + 2.6 * math.sin(a)), 0.08, 0.16, DARK)
    # the wooden gallery around the top on its brackets, its lean-to roof up to the tower's eaves
    g = 1.9
    b.slab(-hu - g, hu + g, -hv - g, hv + g, 13.4, 13.75, BRONZE)
    b.box(-hu - g, hu + g, -hv - g, hv + g, 13.75, 14.9, BRONZE, BRONZE)
    for x, y, _ in along(F.rect(-hu - g, hu + g, -hv - g, hv + g), 1.9, 0.1, 1.0):
        b.M.beam((x, y, 14.9), (x, y, 17.1), 0.18, 0.18, BRONZE)
    lo, hi = (-hu - g - 0.5, -hv - g - 0.5), (hu + g + 0.5, hv + g + 0.5)
    b.quad((lo[0], lo[1], 17.1), (hi[0], lo[1], 17.1), (hu, -hv, 19.6), (-hu, -hv, 19.6), TILE)
    b.quad((hi[0], lo[1], 17.1), (hi[0], hi[1], 17.1), (hu, hv, 19.6), (hu, -hv, 19.6), TILE)
    b.quad((hi[0], hi[1], 17.1), (lo[0], hi[1], 17.1), (-hu, hv, 19.6), (hu, hv, 19.6), TILE)
    b.quad((lo[0], hi[1], 17.1), (lo[0], lo[1], 17.1), (-hu, -hv, 19.6), (-hu, hv, 19.6), TILE)
    for su in (-1, 1):
        for sv in (-1, 1):
            b.beam((su * hu, sv * hv, 11.6), (su * (hu + g), sv * (hv + g), 13.4), 0.3, 0.3, BRONZE)
    # the roof: steep and hipped, 8 m, with the three turrets for the bells and the gilded finials
    b.hip(-hu - 0.5, hu + 0.5, -hv - 0.5, hv + 0.5, 20.0, 8.0, TILE)
    for v in (-1.2, 1.2):
        b.cyl(0, v * (1 if w >= d else 0), 28.0, 29.4, 0.12, 0.05, GOLD, 5)
    for (uu, vv) in ((hu * 0.55, -hv - 0.1), (-hu * 0.55, hv + 0.1), (hu + 0.1, hv * 0.5)):
        b.box(uu - 0.7, uu + 0.7, vv - 0.7, vv + 0.7, 20.6, 22.6, BRONZE)
        b.pyr(uu - 0.9, uu + 0.9, vv - 0.9, vv + 0.9, 22.6, 1.9, TILE)
    L.cut_ring(ring, 1.0)
    L.height = 28
    L.check("tower", core, F, -hu, hu, -hv, hv)


# -------------------------------------------------------------------------------------------------- Goldenes Dachl
def goldenes_dachl(L):
    """Innsbruck's oriel with its roof of 2,657 gilded copper shingles on the Neuer Hof: the house with its steep
    roof, the oriel of two storeys on its two piers, the open loggia above, the golden roof 3.7 m high."""
    t, i = L.find(building_part="yes", roof_shape="gabled")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 180)   # (u: south, down Herzog-Friedrich-Straße)
    b, n = B(L.far, F), B(L.near, F)
    u0, u1, v0, v1 = extent(F, ring)
    L.far.walls(ring, 0, 15.6, FACADE)
    b.gable(u0, u1, v0, v1, 15.6, 7.2, TILE, FACADE, along="v")
    b.slab(u0 - 0.3, u1 + 0.3, v0 - 0.3, v1 + 0.3, 15.5, 15.75, TRIM)
    # the oriel in the middle of the front, 5.8 m wide, 2.4 m out
    c, hw, out = (v0 + v1) / 2, 2.9, 2.4
    f = b.at(u1, c)
    for sv in (-1, 1):
        f.box(out - 0.75, out, sv * hw - (0.75 if sv > 0 else 0), sv * hw + (0.75 if sv < 0 else 0), 0, 3.6, MARBLE)
    f.arch((out, -hw), (out, hw), 3.0, 3.1, 4.4, 2.1, STONE, back=None)
    for sv in (-1, 1):
        f.arch((0, sv * hw), (out, sv * hw), 3.0, 3.1, 4.4, 0.9, STONE, back=None)
    f.slab(0, out, -hw, hw, 4.4, 4.7, TRIM)
    # first floor: the closed parapet with the coats of arms, windows above it
    f.box(0, out, -hw, hw, 4.7, 5.9, MARBLE)
    f.box(0.02, out + 0.06, -hw + 0.3, hw - 0.3, 4.95, 5.65, RED)
    for k in range(6):
        n.on(L.near).at(u1, c).box(out + 0.06, out + 0.1, -hw + 0.45 + k * 0.9, -hw + 1.05 + k * 0.9, 5.0, 5.6, GOLD)
    f.arcade((out, hw), (out, -hw), 4, 5.9, 7.3, 8.4, 0.5, STONE, depth=0.5)
    for sv in (-1, 1):
        f.arch((0, sv * hw), (out, sv * hw), 5.9, 7.3, 8.4, 0.5, STONE, depth=0.4)
    f.slab(-0.02, out + 0.25, -hw - 0.25, hw + 0.25, 8.4, 8.7, TRIM)
    # second floor: the open loggia, its parapet with the reliefs, four slender columns
    f.box(0, out + 0.2, -hw - 0.2, hw + 0.2, 8.7, 9.8, MARBLE, PAVING)
    f.box(0.02, out + 0.26, -hw + 0.2, hw - 0.2, 8.95, 9.6, TRIM)
    f.box(-0.05, 0.05, -hw, hw, 9.8, 12.0, DARK)
    for k in range(4):
        v = -hw + 0.1 + k * (2 * hw - 0.2) / 3
        f.cyl(out, v, 9.8, 12.0, 0.16, 0.13, MARBLE, 6, False)
    f.slab(0, out + 0.3, -hw - 0.3, hw + 0.3, 12.0, 12.3, TRIM)
    # the golden roof, its hips and its eaves
    e, r0, r1 = 0.7, 12.3, 16.0
    f.quad((out + e, -hw - e, r0), (out + e, hw + e, r0), (0, hw * 0.72, r1), (0, -hw * 0.72, r1), GOLD)
    for sv in (-1, 1):
        f.tri((out + e, sv * (hw + e), r0), (0, sv * (hw + e), r0), (0, sv * hw * 0.72, r1), GOLD)
        f.beam((out + e, sv * (hw + e), r0 + 0.05), (0, sv * hw * 0.72, r1 + 0.05), 0.18, 0.18, GOLD)
    f.slab(0, out + e, -hw - e, hw + e, r0 - 0.12, r0, GOLD)
    for k in range(1, 9):
        t_ = k / 9
        n.on(L.near).at(u1, c).beam(((out + e) * (1 - t_), -(hw + e) + (hw + e - hw * 0.72) * t_, r0 + (r1 - r0) * t_ + 0.04),
                                    ((out + e) * (1 - t_), (hw + e) - (hw + e - hw * 0.72) * t_, r0 + (r1 - r0) * t_ + 0.04), 0.07, 0.07, BRONZE)
    L.cut_ring(ring, 0.6)
    L.height = 22.8
    L.check("Neuer Hof", ring, F, u0, u1, v0, v1)


# --------------------------------------------------------------------------------------------- Festung Hohensalzburg
HS_HEIGHTS = {"Hoher Stock": 30, "Innere Schloßbastei": 16, "Großes Zeughaus": 15, "Hasengrabenzeughaus": 12}


def hohensalzburg(L):
    """the fortress on the Festungsberg: its ring of walls and bastions from OpenStreetMap's outline, battered at the
    foot, the yard on top, every building inside from its own outline (the Hoher Stock highest), round towers with
    cone roofs."""
    t, i = L.find("Festung Hohensalzburg")
    L.anchor_on(t, i)
    wall = L.ring(t, i)
    M = L.far
    yard, top = 7.0, 10.5
    foot = offset(wall, -3.2)
    M.band(foot, wall, 0, top, STONE)
    inner = offset(wall, 1.7)
    M.cap([wall, inner[::-1]], top, PAVING)
    M.walls(inner, yard, top, STONE)
    M.cap([inner], yard, PAVING)
    # the battlements: a merlon every 3.2 m (close up; a plain parapet from further out)
    L.lo.walls(wall, top, top + 1.1, STONE)
    for x, y, hd in along(wall, 3.2, 0.35, 3.0):
        L.put("merlon", merlon, x, y, top, hd)
    n_b = 0
    for e in L.els:
        tg = e.get("tags", {})
        if e["type"] != "way" or "building" not in tg or len(e.get("geometry", [])) < 4:
            continue
        r = L.ring("way", e["id"])
        c = centroid(r)
        if len(r) < 3 or not inside(c, offset(wall, -4)):
            continue
        F, w, d = fit_rect(r)
        area = abs(sum(r[k - 1][0] * r[k][1] - r[k][0] * r[k - 1][1] for k in range(len(r))) / 2)
        h = num(tg.get("height"), HS_HEIGHTS.get(tg.get("name"), 9.0 + min(8.0, d * 0.45)))
        base = yard if inside(c, inner) else 0
        round_tower = area < 190 and w / max(d, 1) < 1.35 and len(r) >= 7
        if round_tower:
            h += 7
            M.walls(r, base, base + h, STONE)
            ro = offset(r, -0.5)
            for k in range(len(ro)):
                M.tri((*ro[k - 1], base + h), (*ro[k], base + h), (*c, base + h + max(5.0, d * 0.8)), TILE)
        else:
            M.walls(r, base, base + h, FACADE)
            rh = min(8.5, max(2.5, d * 0.42))
            from landmarks_world import build_roof
            build_roof(M, r, base + h, rh, "hipped", TILE, FACADE)
            h += rh
        L.height = max(L.height, base + h)
        n_b += 1
    L.cut_ring(wall, 3.5)
    L.notes.append(f"ring of walls {len(wall)} corners, {n_b} buildings inside from their own outlines")


def merlon():
    M = Mesh(Q_PROTO)
    M.box(0, 0, 0, 0.7, 1.6, 1.5, STONE)
    return M


# --------------------------------------------------------------------------------------------- Ars Electronica Center
def aec(L):
    """Linz's museum on the Danube: the glass shell around the old house and the new wing, tilted out of the
    vertical, and the stepped main deck over the exhibition hall, from OpenStreetMap's parts."""
    t, i = L.find("Ars Electronica Center")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    parts = sorted(L.parts([ring]), key=lambda p: -abs(sum(p[1][k - 1][0] * p[1][k][1] - p[1][k][0] * p[1][k - 1][1] for k in range(len(p[1])))))
    M = L.far
    hs = []
    for tg, r, pid in parts:
        h = num(tg.get("height"))
        if h is not None and h < 1:
            # the main deck: a plinth of steps over the hall below
            M.walls(r, 0, 4.2, PLINTH)
            M.cap([r], 4.2, PAVING)
            continue
        h = h if h is not None else 27.0
        c = centroid(r)
        # the shell leans outward by a twentieth of its height, its roof inside a frame of light
        topr = [(c[0] + (p[0] - c[0]) * (1 + 0.05 * h / max(8, math.hypot(p[0] - c[0], p[1] - c[1]))), c[1] + (p[1] - c[1]) * (1 + 0.05 * h / max(8, math.hypot(p[0] - c[0], p[1] - c[1])))) for p in r]
        M.band(r, topr, 0, h, GLASS)
        M.cap([topr], h, DARK)
        inner = offset(r, 1.6)
        M.walls(inner, 0, h + 0.4, STONE)
        M.cap([inner], h + 0.4, ROOF)
        for k in range(len(r)):
            a, b_ = (*topr[k - 1], h), (*topr[k], h)
            M.beam(a, b_, 0.35, 0.35, WHITE)
            M.beam((*r[k], 0), (*topr[k], h), 0.3, 0.3, WHITE)
            # the shell's panes: a mullion every 3 m, a rail every 3.4 m (close up)
            ln = math.hypot(r[k][0] - r[k - 1][0], r[k][1] - r[k - 1][1])
            for j in range(1, int(ln / 3.0)):
                q = j / int(ln / 3.0)
                L.near.beam((r[k - 1][0] + (r[k][0] - r[k - 1][0]) * q, r[k - 1][1] + (r[k][1] - r[k - 1][1]) * q, 0),
                            (topr[k - 1][0] + (topr[k][0] - topr[k - 1][0]) * q, topr[k - 1][1] + (topr[k][1] - topr[k - 1][1]) * q, h), 0.1, 0.1, TRIM)
            for j in range(1, int(h / 3.4)):
                q = j * 3.4 / h
                L.near.beam((r[k - 1][0] + (topr[k - 1][0] - r[k - 1][0]) * q, r[k - 1][1] + (topr[k - 1][1] - r[k - 1][1]) * q, h * q),
                            (r[k][0] + (topr[k][0] - r[k][0]) * q, r[k][1] + (topr[k][1] - r[k][1]) * q, h * q), 0.1, 0.1, TRIM)
        hs.append(h)
    L.cut_ring(ring)
    L.height = max(hs, default=27)
    L.notes.append(f"{len(parts)} parts from OpenStreetMap, shell heights {sorted(set(hs))}")


VIENNA_STONE = dict(stone="#DDD6C4", facade="#DDD6C4", trim="#E9E3D3")
LANDMARKS = [
    {"id": "donauturm", "name": "Donauturm", "build": donauturm, "addr": "Donauturmplatz 1, 1220 Wien",
     "pal": pal(stone="#CFCFCB", trim="#E6E6E2", glass="#5C7F9A", roof="#7C8690", paving="#B9B9B4", red="#D23A2E", dark="#3A424C")},
    {"id": "riesenrad", "name": "Wiener Riesenrad", "build": riesenrad, "addr": "Riesenradplatz 1, 1020 Wien",
     "pal": pal(bronze="#6E747B", red="#B5121B", white="#F1EEE6", roof="#8A8F96", dark="#3F454D", facade="#D8D2C4", plinth="#A9A59B"),
     "win": {"bay": 3.2, "w": 1.4, "plinth": 0.8, "rows": [[1.0, 3.2]], "style": 0}},
    {"id": "schoenbrunn", "name": "Schloss Schönbrunn", "build": schoenbrunn, "addr": "Schönbrunner Schloßstraße 47, 1130 Wien", "key": True,
     "pal": pal(stone="#EDE3C4", facade="#E9CB6C", trim="#F1EAD3", roof="#8B857C", plinth="#D9CFB4", paving="#D8D0BC"),
     "win": {"bay": 4.4, "w": 1.6, "plinth": 5.0, "rows": [[1.5, 4.0], [6.4, 10.8], [12.4, 15.4], [17.0, 18.8]], "style": 0}},
    {"id": "gloriette", "name": "Gloriette", "build": gloriette, "addr": "Schlosspark Schönbrunn, 1130 Wien",
     "pal": pal(stone="#E6DEC8", trim="#EFE9D8", marble="#EFEADC", plinth="#CFC7B2", paving="#D3CCBA", glass="#7F9BB0")},
    {"id": "belvedere", "name": "Oberes Belvedere", "build": belvedere, "addr": "Prinz-Eugen-Straße 27, 1030 Wien",
     "pal": pal(stone="#ECE7D8", facade="#ECE7D8", trim="#F4F0E4", copper="#79AD96"),
     "win": {"bay": 4.0, "w": 1.6, "plinth": 4.4, "rows": [[1.4, 3.8], [5.8, 10.4], [11.8, 13.0]], "style": 1}},
    {"id": "staatsoper", "name": "Wiener Staatsoper", "build": staatsoper, "addr": "Opernring 2, 1010 Wien", "key": True,
     "pal": pal(**VIENNA_STONE, copper="#7BA391", roof="#7E8892", bronze="#4F5F58"),
     "win": {"bay": 4.6, "w": 2.0, "plinth": 5.4, "rows": [[1.6, 4.4], [7.0, 12.6], [14.6, 18.0]], "style": 1}},
    {"id": "khm", "name": "Kunsthistorisches Museum", "build": khm, "addr": "Maria-Theresien-Platz, 1010 Wien", "key": True,
     "pal": pal(**VIENNA_STONE, copper="#6FA58E", roof="#7E8892"),
     "win": {"bay": 5.2, "w": 2.2, "plinth": 7.5, "rows": [[2.2, 6.0], [10.0, 16.5], [18.5, 22.0]], "style": 1}},
    {"id": "uhrturm", "name": "Grazer Uhrturm", "build": uhrturm, "addr": "Schloßberg, 8010 Graz",
     "pal": pal(stone="#EAE5D6", plinth="#BDB6A6", bronze="#5E4A3A", tile="#8E4634", white="#F5F2E8", dark="#2F2B28", gold="#D8B04A")},
    {"id": "goldenes-dachl", "name": "Goldenes Dachl", "build": goldenes_dachl, "addr": "Herzog-Friedrich-Straße 15, 6020 Innsbruck",
     "pal": pal(stone="#E4DCC8", facade="#EFE8D6", marble="#E9E1CF", trim="#F3EEE0", tile="#96503C", gold="#E3B83A", red="#A8402E", bronze="#9C7A22", dark="#3B352E"),
     "win": {"bay": 3.4, "w": 1.2, "plinth": 3.6, "rows": [[1.0, 3.0], [5.0, 7.2], [8.9, 11.0], [12.4, 14.4]], "style": 0}},
    {"id": "hohensalzburg", "name": "Festung Hohensalzburg", "build": hohensalzburg, "addr": "Mönchsberg 34, 5020 Salzburg",
     "pal": pal(stone="#DAD4C6", facade="#E7E2D5", tile="#7E7872", paving="#BEB8AA", trim="#ECE8DC"),
     "win": {"bay": 4.4, "w": 1.1, "plinth": 0, "rows": [[2.4, 4.0], [6.2, 7.8], [10.0, 11.6], [13.8, 15.4]], "style": 0}},
    {"id": "aec", "name": "Ars Electronica Center", "build": aec, "addr": "Ars-Electronica-Straße 1, 4040 Linz",
     "pal": pal(glass="#8FB3CC", stone="#C9CED3", roof="#6B7480", white="#F2F6FA", dark="#4A5A6C", plinth="#B5B8BA", paving="#C6C8C8", trim="#DCE4EA")},
]

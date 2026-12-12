"""The landmark models of Barcelona, New York, San Francisco, Sydney, Tokyo and Kuala Lumpur
(scripts/landmarks_world.py builds them): the outline and heading of each from OpenStreetMap, the rest from published
dimensions (docs/landmarks.md names them)."""
import math

from landmarks_world import (B, Frame, along, bearing_of, centroid, extent, facing, fit_rect, lattice, pal, offset, num,
                             proto_pinnacle,
                             STONE, FACADE, ROOF, COPPER, GLASS, BRONZE, GOLD, MARBLE, WATER, PLINTH, PAVING, RED, WHITE, TILE, TRIM, DARK)


# ------------------------------------------------------------------------------------------------- Sagrada Família
def spindle(b, u, v, z0, top, r, m, n=10, tip=GOLD, rows=9):
    """one of the basilica's towers: a slender paraboloid from z0 to top, its pinnacle in coloured mosaic."""
    prof, mats = [], []
    for k in range(rows + 1):
        q = k / rows
        prof.append((r * (1 - q ** 1.9) + 0.25 * (1 - q), z0 + (top - z0) * 0.93 * q))
        mats.append(tip if k >= rows - 1 else m)
    b.lathe(u, v, prof, m, n, mats=mats[:-1], cap=False)
    b.M.blob(*b.F.p(u, v), z0 + (top - z0) * 0.925, r * 0.2, r * 0.2, (top - z0) * 0.037, tip, 6, 3)


def sagrada_familia(L):
    """the basilica: the nave 45 m high and the transept 60 m across, the Nativity façade's four towers (98 to
    107 m) toward the north-east and the Passion façade's (107 to 112 m) toward the south-west, the tower of Jesus
    172.5 m over the crossing with the four Evangelists (135 m) around it and Mary's (138 m) over the apse."""
    t, i = L.find("Sagrada Família", building="church")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    jt, ji = L.find("Torre de Jesús")
    mt, mi = L.find("Torre de la Mare de Déu")
    cj, cm = centroid(L.ring(jt, ji)), centroid(L.ring(mt, mi))
    # (u: from Mary's tower over the apse through the crossing toward the Glory façade, south-east)
    F = Frame(cj[0], cj[1], math.atan2(cj[1] - cm[1], cj[0] - cm[0]))
    b, n = B(L.far, F), B(L.near, F)
    u0, u1, v0, v1 = extent(F, ring)
    um = F.uv(*cm)[0]
    S = STONE
    # the nave toward the Glory façade, the aisles, the transept, the apse with its ring of chapels
    b.box(-8, u1 - 2, -22.5, 22.5, 0, 30, FACADE)
    b.box(-8, u1 - 2, -11, 11, 30, 45, FACADE)
    b.gable(-8, u1 - 2, -11, 11, 45, 6.5, TILE, S, along="u")
    for sv in (-1, 1):
        b.quad((-8, sv * 22.5, 30), (u1 - 2, sv * 22.5, 30), (u1 - 2, sv * 11, 37), (-8, sv * 11, 37), TILE)
    b.box(-15, 15, -30, 30, 0, 40, FACADE)
    b.gable(-15, 15, -30, 30, 40, 7.5, TILE, S, along="v")
    b.lathe(um + 4, 0, [(24, 0), (24, 26), (17, 34), (17, 44), (10, 52)], S, 14, mats=[FACADE, TILE, FACADE, TILE])
    for k in range(7):
        a = math.pi / 2 + math.pi * (k + 0.5) / 7
        cu, cv = um + 4 + 25.5 * math.cos(a), 25.5 * math.sin(a)
        b.cyl(cu, cv, 0, 22, 4.2, 4.2, S, 8, False)
        b.lathe(cu, cv, [(4.4, 22), (0.0, 33)], TILE, 8)
    # the Glory façade (in building): the front and the stumps of its four towers
    b.box(u1 - 2, u1, -24, 24, 0, 36, S)
    for v in (-17, -6, 6, 17):
        b.cyl(u1 - 3.5, v, 0, 52 if abs(v) < 10 else 44, 4.0, 3.6, S, 10)
    # the two transept façades: four towers each, three gabled portals between them
    for sv, hs in ((1, (98.4, 107.0, 107.0, 98.4)), (-1, (107.5, 112.2, 112.2, 107.5))):
        for uu, h in zip((-17, -6, 6, 17), hs):
            spindle(b, uu, sv * 31.5, 0, h, 3.9, S, tip=GOLD if abs(uu) < 10 else RED)
            # the slits that wind up the towers
            for k in range(10):
                z = 30 + k * 5.6
                for a in (0.4, 2.0, 3.6, 5.2):
                    rr = 3.9 * (1 - (z / (h * 0.93)) ** 1.9) + 0.3
                    n.rod((uu + rr * math.cos(a + k * 0.5), sv * 31.5 + rr * math.sin(a + k * 0.5), z), (uu + rr * math.cos(a + k * 0.5), sv * 31.5 + rr * math.sin(a + k * 0.5), z + 3.4), 0.5, DARK)
        for uu, hw, hp in ((-11.5, 3.6, 24.0), (0.0, 5.0, 33.0), (11.5, 3.6, 24.0)):
            g = b.at(uu, sv * 30, turn=90 * sv)
            g.arch((4.6, hw + 1.2), (4.6, -hw - 1.2), 0, hp * 0.45, hp * 0.8, hw * 0.7, S, depth=1.6, pointed=True)
            g.tri((4.6, -hw - 1.2, hp * 0.8), (4.6, hw + 1.2, hp * 0.8), (4.6, 0, hp), S)
            g.box(0, 4.6, -hw - 1.2, hw + 1.2, 0, hp * 0.8, S, TILE)
    # the central towers: Jesus with its cross, the four Evangelists, Mary with her star
    spindle(b, 0, 0, 40, 165.0, 9.6, S, 12, tip=WHITE, rows=11)
    b.beam((0, 0, 155.5), (0, 0, 172.5), 1.5, 1.5, WHITE)
    b.beam((0, -4.4, 165.0), (0, 4.4, 165.0), 1.5, 1.5, WHITE)
    b.beam((-4.4, 0, 165.0), (4.4, 0, 165.0), 1.5, 1.5, WHITE)
    for su in (-1, 1):
        for sv in (-1, 1):
            spindle(b, su * 11.5, sv * 11.5, 40, 135.0, 5.6, S, 10, tip=WHITE)
    spindle(b, um + 2, 0, 44, 138.0, 7.2, S, 12, tip=WATER)
    for k in range(6):
        a = math.pi * k / 6
        b.beam((um + 2 - 2.8 * math.cos(a), -2.8 * math.sin(a), 134.2), (um + 2 + 2.8 * math.cos(a), 2.8 * math.sin(a), 134.2), 0.35, 0.35, WHITE)
    # the pinnacles along the nave's and the aisles' eaves (close up)
    for uu in range(-4, int(u1) - 4, 6):
        for sv in (-1, 1):
            for vv, z in ((22.5, 30), (11, 45)):
                x, y = F.p(uu, sv * vv)
                L.put("pin", lambda: proto_pinnacle(6.0, STONE), x, y, z, math.degrees(F.angle), 1.3)
    L.cut_ring(ring, 1.0)
    L.height = 172.5
    L.notes.append(f"axis from OpenStreetMap's towers of Mary and Jesus ({-um:.1f} m apart), Glory façade toward {bearing_of(F):.0f} deg; "
                   f"outline {u1 - u0:.0f} x {v1 - v0:.0f} m, model {u1 + 34 - um:.0f} x 71 m")


# -------------------------------------------------------------------------------------------- Empire State Building
def empire_state(L):
    """443.2 m to the tip, 381 m to the roof: the base of five storeys on its whole lot (129 by 57 m), the setbacks
    up to the shaft, the 86th floor's terrace at 320 m, the mooring mast with its wings and the antenna."""
    t, i = L.find("Empire State Building")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    b, n = B(L.far, F), B(L.near, F)
    hu, hv = w / 2, d / 2
    L.far.walls(ring, 0, 22.0, FACADE)
    L.far.cap([ring], 22.0, ROOF)
    # (half lengths along the lot and across it, from, to: the tiers after the setbacks at the 6th, 21st, 25th,
    # 30th, 72nd, 81st and 86th floors)
    tiers = [(hu - 18, hv - 5.5, 22, 80), (hu - 22, hv - 7.5, 80, 96), (hu - 27, hv - 9.5, 96, 113), (hu - 33.5, hv - 9.5, 113, 274),
             (hu - 37.5, hv - 11.5, 274, 301), (hu - 42.5, hv - 13.5, 301, 320)]
    for a, c, z0, z1 in tiers:
        b.box(-a, a, -c, c, z0, z1, FACADE, ROOF)
    # the shaft's long sides step in at their middle (the light courts), its corners keep their piers
    a, c = tiers[3][0], tiers[3][1]
    for su in (-1, 1):
        b.box(su * a - 1.2, su * a + 1.2, -c * 0.45, c * 0.45, 113, 262, TRIM)
    for sv in (-1, 1):
        b.box(-a * 0.5, a * 0.5, sv * c - 1.2, sv * c + 1.2, 113, 268, TRIM)
    # the piers between the window bays up the shaft and the upper tiers, the terrace's railing (close up)
    for a_, c_, z0, z1 in tiers[3:]:
        for x, y, hd in along(F.rect(-a_, a_, -c_, c_), 5.8, -0.12, 4.0):
            L.near.beam((x, y, z0), (x, y, z1 - 0.5), 0.55, 0.55, TRIM)
    for x, y, hd in along(F.rect(-21, 21, -16, 16), 2.4, 0.15, 2.0):
        L.near.beam((x, y, 320), (x, y, 322.6), 0.14, 0.14, TRIM)
    # the entrance's bays on Fifth Avenue and the canopies along the streets
    for sv in (-1, 1):
        b.slab(-hu * 0.5, hu * 0.5, sv * hv - (0 if sv < 0 else 2.2), sv * hv + (2.2 if sv < 0 else 0) * -1, 5.2, 5.8, TRIM)
    # the crown: the 86th floor's terrace, the mast's foot with its four wings, the drum, the cone
    b.box(-13, 13, -11, 11, 320, 335, FACADE, ROOF)
    b.box(-8.2, 8.2, -8.2, 8.2, 335, 350, STONE)
    for k in range(4):
        g = b.at(0, 0, turn=90 * k + 45)
        g.poly([(5.0, -1.3), (12.5, -1.3), (12.5, 1.3), (5.0, 1.3)], 335, 347, TRIM)
        g.quad((12.5, -1.3, 347), (12.5, 1.3, 347), (6.0, 1.3, 366), (6.0, -1.3, 366), TRIM)
        g.tri((12.5, -1.3, 347), (6.0, -1.3, 366), (6.0, -1.3, 347), TRIM)
        g.tri((12.5, 1.3, 347), (6.0, 1.3, 366), (6.0, 1.3, 347), TRIM)
    b.lathe(0, 0, [(6.2, 350), (6.2, 368), (6.8, 368), (6.8, 370), (5.4, 373), (5.4, 377), (3.2, 381)], STONE, 16,
            mats=[GLASS, TRIM, TRIM, TRIM, GLASS, TRIM])
    lattice(L, b, 0, 0, [(2.4, 381), (2.1, 392), (1.8, 403), (1.5, 414), (1.1, 424)], TRIM, 0.5)
    b.cyl(0, 0, 424, 443.2, 0.5, 0.12, TRIM, 6)
    for z in (392, 403, 414):
        b.slab(-2.8, 2.8, -2.8, 2.8, z - 0.3, z, DARK)
    L.cut_ring(ring, 1.0)
    L.height = 443.2
    L.check("lot", ring, F, -hu, hu, -hv, hv)


# ------------------------------------------------------------------------------------------------ Statue of Liberty
def statue_of_liberty(L):
    """93 m from the ground to the torch: Fort Wood's eleven-pointed star from OpenStreetMap, the granite
    pedestal 47 m to the statue's feet, the figure 46 m of copper facing south-east, the tablet in her left arm, the
    crown's seven rays, the gilded flame."""
    t, i = L.find("Statue of Liberty", building="yes")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    cx, cy = centroid(ring)
    F = Frame(cx, cy, math.radians(90 - 146))   # (u: the way she looks, toward the harbour's mouth)
    b, n = B(L.far, F), B(L.near, F)
    C = COPPER
    # the fort's walls and its terrace, the stepped foundation, the pedestal with its loggia and balcony
    L.far.walls(ring, 0, 7.6, STONE)
    L.far.cap([ring], 7.6, PAVING)
    b.lathe(0, 0, [(27.5, 7.6), (27.5, 10.2), (24.0, 10.2), (19.0, 19.8), (14.2, 19.8), (13.2, 23.5), (13.2, 31.0), (14.0, 31.0), (14.0, 32.4),
                   (12.2, 32.4), (11.8, 41.0), (13.4, 41.6), (13.4, 43.0), (11.2, 43.0), (11.2, 46.0), (12.0, 46.2), (12.0, 47.0)], STONE, 4, math.pi / 4,
            mats=[STONE, PAVING, STONE, PAVING, STONE, STONE, TRIM, TRIM, PAVING, STONE, TRIM, TRIM, PAVING, STONE, TRIM, TRIM])
    for k in range(4):
        g = b.at(0, 0, turn=90 * k)
        g.arcade((8.85, 6.0), (8.85, -6.0), 5, 33.0, 37.4, 40.6, 0.75, STONE, depth=0.9)
        for vv in (-5.4, 0, 5.4):
            g.box(9.36, 9.5, vv - 0.9, vv + 0.9, 24.5, 26.3, TRIM)
    # the figure: the robe, the shoulders, the head with the diadem and its rays
    b.lathe(0, 0, [(4.6, 47.0), (4.5, 50.0), (4.1, 56.0), (3.7, 62.0), (3.5, 67.0), (3.9, 70.5), (2.9, 72.6), (1.25, 73.6), (1.2, 75.0)], C, 12, squash=0.8, cap=False)
    # (the folds: the robe gathered over the left arm, the cloak's edge down the right side)
    for a, w_ in ((0.5, 1.0), (1.5, 0.8), (2.6, 0.9), (3.8, 1.0), (5.0, 0.8)):
        b.beam((4.3 * math.cos(a), 3.5 * math.sin(a), 47.2), (3.4 * math.cos(a + 0.25), 2.8 * math.sin(a + 0.25), 68.0), w_, 0.7, C)
    b.M.blob(*F.p(0.1, 0), 74.4, 1.55, 1.45, 1.95, C, 10, 5)
    b.lathe(0, 0, [(1.75, 77.3), (1.9, 78.1), (1.6, 78.3)], C, 10, cap=False)
    for k in range(7):
        a = math.radians(-66 + 22 * k)
        b.beam((0.2, 1.6 * math.sin(a), 78.3 + 0.4 * math.cos(a)), (0.6, 4.3 * math.sin(a), 78.6 + 3.1 * math.cos(a)), 0.34, 0.34, C)
    # the right arm raised with the torch, the left holding the tablet
    b.beam((0.2, -2.6, 70.6), (0.6, -3.9, 78.0), 1.5, 1.5, C)
    b.beam((0.6, -3.9, 78.0), (0.8, -4.2, 86.2), 1.25, 1.25, C)
    b.lathe(0.8, -4.2, [(0.45, 86.2), (0.5, 88.0), (1.5, 88.6), (1.5, 89.1), (0.7, 89.1)], C, 8, cap=False)
    b.M.blob(*F.p(0.8, -4.2), 89.1, 0.85, 0.85, 1.95, GOLD, 8, 4)
    b.beam((0.4, 2.7, 70.2), (1.8, 3.4, 64.2), 1.5, 1.5, C)
    b.beam((1.8, 3.4, 64.2), (2.9, 2.2, 66.0), 1.2, 1.2, C)
    b.beam((2.5, 3.1, 63.2), (2.2, 3.6, 70.3), 0.7, 4.0, C)
    n.box(-0.5, 0.5, -0.5, 0.5, 46.9, 47.0, C)
    L.cut_ring(ring, 1.0)
    L.height = 93
    a0, a1, c0, c1 = extent(F, ring)
    L.notes.append(f"figure on the middle of Fort Wood's star ({len(ring)} corners, {a1 - a0:.0f} x {c1 - c0:.0f} m), facing {bearing_of(F):.0f} deg")


# ----------------------------------------------------------------------------------------------- Golden Gate Bridge
DECK = 14.0   # the roadway's height in the model, on the map's own road (67 m in the world)


def golden_gate(L):
    """2,737 m: the towers 1,280 m apart where OpenStreetMap has them, a side span of 343 m beyond each, the deck
    27 m wide on its truss, the two main cables with a hanger every 15 m, the pylons, the arch over Fort Point and
    the approaches. The towers stand 227 m over the water and the deck 67 m: the map is flat and draws the road on
    the water, so the deck is set down to it (DECK, on its truss) and the towers keep the 160 m they rise above the
    deck; the 53 m of pier and tower under it are left out."""
    tw = sorted((e for e in L.els if e.get("tags", {}).get("bridge:support") == "pylon" and e["type"] == "way"), key=lambda e: e["geometry"][0]["lat"])
    assert len(tw) >= 2, "golden-gate: the towers are not in OpenStreetMap's data"
    gs, gn = L.geom("way", tw[0]["id"]), L.geom("way", tw[-1]["id"])
    mid = lambda g: (sum(p[0] for p in g) / len(g), sum(p[1] for p in g) / len(g))  # noqa: E731
    (lo0, la0), (lo1, la1) = mid(gs), mid(gn)
    L.anchor((lo0 + lo1) / 2, (la0 + la1) / 2)
    ps, pn = L.P(lo0, la0), L.P(lo1, la1)
    span = math.hypot(pn[0] - ps[0], pn[1] - ps[1])
    F = Frame(0, 0, math.atan2(pn[1] - ps[1], pn[0] - ps[0]))   # (u: from the south tower to the north tower)
    b, n, lo = B(L.far, F), B(L.near, F), B(L.lo, F)
    O, hs, zd, hc, side = RED, span / 2, DECK, 13.7, 343.0
    top = zd + 160.0
    s_end, n_end = -(hs + side + 300), hs + side + 170
    # the deck: the roadway and the stiffening truss under it, 7.6 m deep
    b.slab(s_end, n_end, -13.5, 13.5, zd - 0.9, zd, PAVING)
    for sv in (-1, 1):
        b.box(-hs - side, hs + side, sv * 13.5 - 0.5, sv * 13.5 + 0.5, zd, zd + 1.2, O)
        b.rod((-hs - side, sv * 12.6, zd - 7.6), (hs + side, sv * 12.6, zd - 7.6), 1.1, O)
        lo.quad((-hs - side, sv * 12.6, zd - 7.6), (hs + side, sv * 12.6, zd - 7.6), (hs + side, sv * 12.6, zd - 0.9), (-hs - side, sv * 12.6, zd - 0.9), O)
        u, k = -hs - side, 0
        while u < hs + side - 1:
            u2 = min(hs + side, u + 15.2)
            a, c = ((u, sv * 12.6, zd - 7.6), (u2, sv * 12.6, zd - 0.9)) if k % 2 == 0 else ((u, sv * 12.6, zd - 0.9), (u2, sv * 12.6, zd - 7.6))
            n.rod(a, c, 0.7, O)
            u, k = u2, k + 1
    # the towers: two legs stepping in toward the top, four portals over the roadway, crossed braces under it
    for s in (-1, 1):
        g = b.at(s * hs, 0)
        g.poly([(-11, -30), (11, -30), (14, -18), (14, 18), (11, 30), (-11, 30), (-14, 18), (-14, -18)], 0, 5.0, PLINTH)
        steps = [(9.6, 6.6, 5, zd), (8.6, 6.0, zd, zd + 39), (7.6, 5.5, zd + 39, zd + 75), (6.6, 5.0, zd + 75, zd + 111), (5.6, 4.4, zd + 111, top)]
        for sv in (-1, 1):
            for du, dv, z0, z1 in steps:
                g.box(-du / 2, du / 2, sv * hc - dv / 2, sv * hc + dv / 2, z0, z1, O)
            g.box(-2.6, 2.6, sv * hc - 2.0, sv * hc + 2.0, top, top + 2.5, O)
        for (du, dv, z0, z1), ph in zip(steps[1:], (9.5, 8.5, 7.5, 7.0)):
            g.slab(-du / 2 + 0.6, du / 2 - 0.6, -hc, hc, z1 - ph, z1, O)
        g.slab(-3.5, 3.5, -hc, hc, 5, zd - 7.6, O)
    # the cables: over the towers' tops, down to 3 m over the deck at mid-span and to the deck at the pylons
    def cable(u):
        if abs(u) <= hs:
            return zd + 3 + (top + 0.5 - zd - 3) * (u / hs) ** 2
        q = (abs(u) - hs) / side
        return top + 0.5 - (top + 0.5 - zd - 2) * (1 - (1 - q) ** 1.9) if q < 1 else zd + 2
    for sv in (-1, 1):
        pts = [(-hs - side + side * k / 8, sv * hc, cable(-hs - side + side * k / 8)) for k in range(8)]
        pts += [(-hs + span * k / 28, sv * hc, cable(-hs + span * k / 28)) for k in range(29)]
        pts += [(hs + side * k / 8, sv * hc, cable(hs + side * k / 8)) for k in range(1, 9)]
        for a, c in zip(pts, pts[1:]):
            b.rod(a, c, 1.5, O)
        u, k = -hs - side + 15.2, 0
        while u < hs + side - 1:
            if abs(abs(u) - hs) > 6 and cable(u) - zd > 2.5:
                (b if k % 3 == 0 else n).rod((u, sv * hc, zd + 1.2), (u, sv * hc, cable(u)), 0.5 if k % 3 == 0 else 0.3, O)
            u, k = u + 15.2, k + 1
    # the four pylons at the side spans' ends, the anchorages behind them, the arch over Fort Point between the
    # southern pair, the approaches on their trestles
    arch_len = 97.5
    for u in (-hs - side, -hs - side - arch_len, hs + side, hs + side + 56):
        g = b.at(u, 0)
        for sv in (-1, 1):
            g.box(-5.5, 5.5, sv * 18.5 - 4.5, sv * 18.5 + 4.5, 0, zd + 18, PLINTH)
        g.slab(-5.5, 5.5, -14, 14, zd + 9.5, zd + 18, PLINTH)
        g.box(-5.5, 5.5, -14, 14, 0, zd - 9, PLINTH)
    ua, ub = -hs - side - arch_len + 5.5, -hs - side - 5.5
    for sv in (-1, 1):
        pts = [(ua + (ub - ua) * k / 12, sv * 11.5, 1 + (zd - 3.5) * math.sin(math.pi * k / 12)) for k in range(13)]
        for a, c in zip(pts, pts[1:]):
            b.rod(a, c, 1.6, O)
        for p in pts[1:-1]:
            b.rod(p, (p[0], p[1], zd - 0.9), 0.7, O)
    for u0_, u1_ in ((-hs - side - arch_len - 62, -hs - side - arch_len - 6), (hs + side + 62, hs + side + 118)):
        b.box(u0_, u1_, -17, 17, 0, zd - 0.9, PLINTH)
    u = s_end + 8
    while u < -hs - side - arch_len - 70:
        for sv in (-1, 1):
            b.box(u - 1.2, u + 1.2, sv * 10 - 1.2, sv * 10 + 1.2, 0, zd - 0.9, O)
        b.slab(u - 1.0, u + 1.0, -10, 10, zd - 4.5, zd - 0.9, O)
        u += 38
    u = hs + side + 126
    while u < n_end:
        for sv in (-1, 1):
            b.box(u - 1.2, u + 1.2, sv * 10 - 1.2, sv * 10 + 1.2, 0, zd - 0.9, O)
        u += 38
    # the lamps' line and the railings close up
    for sv in (-1, 1):
        n.rod((s_end, sv * 13.4, zd + 1.1), (-hs - side, sv * 13.4, zd + 1.1), 0.25, O)
        n.rod((hs + side, sv * 13.4, zd + 1.1), (n_end, sv * 13.4, zd + 1.1), 0.25, O)
    L.cut.append(F.rect(-hs - side, hs + side, -15, 15))
    L.height = top
    L.notes.append(f"towers {span:.1f} m apart in OpenStreetMap (published 1,280 m), bridge along {bearing_of(F):.0f} deg")


# ----------------------------------------------------------------------------------------------- Sydney Opera House
def shell(b, tail, mouth, H, W, base, m=WHITE, glass=GLASS, ns=7, nt=5):
    """one of the roof's shells: a pointed vault rising from its foot (tail) to its open mouth, leaning out over
    it; the mouth closed by a wall of glass."""
    def pt(s, t):
        k = math.sin(s * math.pi / 2)
        hs, ws = H * k ** 0.9, W * k ** 0.75
        z = hs * (1 - abs(t) ** 1.8)
        return (tail + (mouth - tail) * (s + 0.16 * z / H), ws * t, base + z)
    for i in range(ns):
        for j in range(-nt, nt):
            a, c, d, e = pt(i / ns, j / nt), pt((i + 1) / ns, j / nt), pt((i + 1) / ns, (j + 1) / nt), pt(i / ns, (j + 1) / nt)
            if i == 0:
                b.tri(a, c, d, m)
            else:
                b.quad(a, c, d, e, m)
    rim = [pt(0.985, j / nt) for j in range(-nt, nt + 1)]
    foot = (tail + (mouth - tail) * 0.93, 0, base)
    for a, c in zip(rim, rim[1:]):
        b.tri(foot, a, c, glass)
    b.line([pt(i / ns, 0) for i in range(ns + 1)], 0.5, TRIM)


def sydney_opera(L):
    """183 m long, 120 m wide, the highest shell 67 m over the harbour: the podium from OpenStreetMap's outline,
    on it the Concert Hall (west) and the Joan Sutherland Theatre (east), each under one shell opening south and
    three opening north, and the two small shells of the restaurant at the south-west."""
    t, i = L.find("Sydney Opera House")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 10)   # (u: north, out to Bennelong Point; v: west)
    b = B(L.far, F)
    u0, u1, v0, v1 = extent(F, ring)
    base = 11.0
    L.far.walls(ring, 0, base, PLINTH)
    L.far.cap([ring], base, PAVING)
    # the monumental stair at the south end
    for k in range(6):
        b.box(u0 - 14 + k * 2.4, u0 + 0.5, v0 * 0.72, v1 * 0.72, 0, 1.8 * (k + 1), PAVING)
    um, vm = (u0 + u1) / 2, (v0 + v1) / 2
    halls = [(um - 18, vm + 19.5, 4.5, 1.0), (um - 16, vm - 21.0, -4.5, 0.86)]
    for hu, hv_, turn, k in halls:
        g = b.at(hu, hv_, turn=turn)
        shell(g, 7 * k, -34 * k, 41 * k, 20 * k, base)
        shell(g, -2 * k, 42 * k, 55 * k, 22 * k, base)
        shell(g, 33 * k, 66 * k, 40 * k, 17 * k, base)
        shell(g, 58 * k, 83 * k, 28 * k, 12 * k, base)
        g.box(-30 * k, 76 * k, -15 * k, 15 * k, base, base + 6, DARK, DARK)
    g = b.at(u0 + 26, v1 - 24, turn=6)
    shell(g, 3, -14, 15, 8.5, base, ns=5, nt=4)
    shell(g, -1, 17, 19, 9.5, base, ns=5, nt=4)
    L.cut_ring(ring, 1.0)
    L.height = base + 55 + 1
    L.check("podium", ring, F, u0, u1, v0, v1)


# ----------------------------------------------------------------------------------------------------- Tokyo Tower
def tokyo_tower(L):
    """332.9 m of steel lattice in orange and white: four legs on a square of 80 m, the main deck at 150 m, the
    top deck at 250 m, the antenna; the hall of four storeys between the legs."""
    # (the tower's middle and the heading of its square from the main deck's outline, 120 to 150 m up)
    t, i = L.find("大展望台")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    b, n = B(L.far, F), B(L.near, F)
    O, Wh = RED, WHITE
    HZ = [(0, 40.0, 3.4), (25, 31.0, 3.0), (50, 24.0, 2.7), (75, 18.6, 2.4), (100, 14.6, 2.2), (125, 11.6, 2.0), (145, 9.8, 1.9)]
    band = lambda z: O if int(z // 47.6) % 2 == 0 else Wh  # noqa: E731
    for su in (-1, 1):
        for sv in (-1, 1):
            lv = [(s, z, su * (h - s), sv * (h - s)) for z, h, s in HZ]
            lattice(L, b, 0, 0, lv, [band(z) for z, _, _ in HZ], 0.8, solid=False)
    # the rings and the crossed braces between the legs on every side, the arches at the foot
    for k in range(4):
        g = b.at(0, 0, turn=90 * k)
        for (z0, h0, s0), (z1, h1, s1) in zip(HZ, HZ[1:]):
            m = band(z0)
            g.rod((h1 - s1, -(h1 - s1), z1), (h1 - s1, h1 - s1, z1), 1.0, m)
            if z0 >= 25:
                g.rod((h0 - s0, -(h0 - s0), z0), (h1 - s1, h1 - s1, z1), 0.7, m)
                g.rod((h0 - s0, h0 - s0, z0), (h1 - s1, -(h1 - s1), z1), 0.7, m)
        pts = [(40.0 - 9.0 * (4 + 21 * math.sin(math.pi * j / 10)) / 25 - 3.4, 26 * math.cos(math.pi * j / 10), 4 + 21 * math.sin(math.pi * j / 10)) for j in range(11)]
        for a, c in zip(pts, pts[1:]):
            g.rod(a, c, 1.0, O)
    # the main deck (two storeys), the shaft above it, the top deck, the antenna
    hd = w / 2
    b.slab(-hd - 0.6, hd + 0.6, -hd - 0.6, hd + 0.6, 144.5, 145.6, O)
    b.box(-hd, hd, -hd, hd, 145.6, 154.5, Wh, ROOF)
    b.box(-hd - 0.1, hd + 0.1, -hd - 0.1, hd + 0.1, 147.0, 149.0, DARK, DARK)
    b.box(-hd - 0.1, hd + 0.1, -hd - 0.1, hd + 0.1, 151.0, 153.2, DARK, DARK)
    lv = [(8.4, 154.5), (7.0, 170), (5.9, 186), (5.0, 202), (4.3, 218), (3.8, 234), (3.5, 246)]
    lattice(L, b, 0, 0, lv, [band(z) for _, z in lv], 0.7)
    b.slab(-5.6, 5.6, -5.6, 5.6, 246, 247, O)
    b.box(-5.0, 5.0, -5.0, 5.0, 247, 252.5, Wh, ROOF)
    b.box(-5.1, 5.1, -5.1, 5.1, 248.4, 250.6, DARK, DARK)
    lv = [(2.7, 252.5), (2.3, 262), (1.9, 272), (1.5, 282), (1.1, 292)]
    lattice(L, b, 0, 0, lv, [Wh, O, Wh, O], 0.45)
    z, r = 292.0, 0.9
    for k in range(5):
        b.cyl(0, 0, z, z + 8.2, r, r - 0.14, O if k % 2 else Wh, 6, k == 4)
        z, r = z + 8.2, r - 0.14
    # the hall between the legs
    b.box(-21, 21, -21, 21, 0, 17.5, FACADE, ROOF)
    b.box(-17, 17, -17, 17, 17.5, 21.0, STONE, ROOF)
    L.cut.append(F.rect(-42, 42, -42, 42))
    L.height = 332.9
    L.notes.append(f"main deck in OpenStreetMap {w:.1f} x {d:.1f} m (the model's too), the square turned to {bearing_of(F) % 90:.0f} deg")


# -------------------------------------------------------------------------------------------------- Petronas Towers
def petronas(L):
    """two towers of 451.9 m and 88 floors where OpenStreetMap has them: the plan an eight-pointed star with a
    round bay between every two points, setbacks at the 60th, 72nd, 82nd, 85th and 88th floors, the pinnacle of
    73.5 m with its ring ball, the skybridge of 58.4 m at 170 m on its two-hinged legs."""
    t1, i1 = L.find("^Tower 1$")
    t2, i2 = L.find("^Tower 2$")
    g1, g2 = L.geom(t1, i1), L.geom(t2, i2)
    L.anchor((min(p[0] for p in g1 + g2) + max(p[0] for p in g1 + g2)) / 2, (min(p[1] for p in g1 + g2) + max(p[1] for p in g1 + g2)) / 2)
    r1, r2 = L.ring(t1, i1), L.ring(t2, i2)
    c1, c2 = centroid(r1), centroid(r2)
    dist = math.hypot(c2[0] - c1[0], c2[1] - c1[1])
    F = Frame((c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, math.atan2(c2[1] - c1[1], c2[0] - c1[0]))
    b, n = B(L.far, F), B(L.near, F)
    S, G = WHITE, GLASS

    def star(g, R, turn=0.0):
        out = []
        for k in range(16):
            a = turn + 2 * math.pi * k / 16
            r = R if k % 2 == 0 else R * 0.86
            out.append(g.F.p(r * math.cos(a), r * math.sin(a)))
        return out

    for s in (-1, 1):
        g = b.at(s * dist / 2, 0)
        tiers = [(23.0, 0, 252), (20.4, 252, 302.4), (17.4, 302.4, 344.4), (14.0, 344.4, 357.0), (10.6, 357.0, 369.6), (7.4, 369.6, 378.4)]
        for R, z0, z1 in tiers:
            ringp = star(g, R, math.pi / 8)
            z = z0
            # a band of steel at every third floor's sill, glass between
            while z < z1 - 0.1:
                zb = min(z1, z + 12.6)
                g.M.walls(ringp, z, min(zb, z + 1.5), S)
                if zb > z + 1.5:
                    g.M.walls(ringp, z + 1.5, zb, G)
                z = zb
            g.M.cap([star(g, R + 0.4, math.pi / 8)], z1, S)
        # the pinnacle: the tapering mast, the ring ball, the spire
        g.lathe(0, 0, [(5.6, 378.4), (4.6, 392), (3.2, 402), (2.3, 410), (2.3, 412), (3.3, 413.5), (3.3, 415.5), (2.0, 417), (1.4, 432), (0.25, 451.9)], S, 12,
                mats=[S, S, S, S, TRIM, TRIM, TRIM, S, S], cap=False)
        # the bustle: the round annex of 44 floors on the tower's outer side
        g.lathe(s * 25.5, 0, [(11.2, 0), (11.2, 176), (9.0, 176), (9.0, 186), (0.0, 190)], S, 16, mats=[G, S, G, S])
        for z in range(0, 176, 17):
            g.lathe(s * 25.5, 0, [(11.35, z), (11.35, z + 1.5)], S, 16, cap=False)
        # the lit crown's fins up the points of the star (close up)
        for k in range(8):
            a = math.pi / 8 + 2 * math.pi * k / 8
            g.on(L.near).rod((23.1 * math.cos(a), 23.1 * math.sin(a), 0), (23.1 * math.cos(a), 23.1 * math.sin(a), 252), 0.6, TRIM)
    # the skybridge: two storeys between the 41st and 42nd floors, its legs from the 29th floor
    hb = dist / 2 - 21.5
    b.slab(-hb, hb, -2.6, 2.6, 170.0, 178.6, S)
    b.box(-hb + 0.2, hb - 0.2, -2.7, 2.7, 171.4, 173.6, G, G)
    b.box(-hb + 0.2, hb - 0.2, -2.7, 2.7, 175.2, 177.4, G, G)
    for s in (-1, 1):
        b.beam((s * hb, 0, 121.0), (s * 1.6, 0, 170.0), 1.3, 1.3, S)
        b.beam((s * hb, 0, 121.0), (s * (hb + 0.5), 0, 170.0), 0.5, 0.5, S)
    b.cyl(0, 0, 166.0, 170.0, 1.6, 1.6, S, 8)
    L.cut_ring(r1, 1.0)
    L.cut_ring(r2, 1.0)
    L.height = 451.9
    L.notes.append(f"towers {dist:.1f} m apart on centres in OpenStreetMap (58.4 m bridge + 46 m), axis {bearing_of(F) % 180:.0f} deg")


LANDMARKS = [
    {"id": "sagrada-familia", "name": "Sagrada Família", "build": sagrada_familia, "addr": "Carrer de Mallorca 401, 08013 Barcelona",
     "pal": pal(stone="#CFC0A2", facade="#CFC0A2", trim="#DCCFB4", tile="#A99C86", gold="#E0B040", red="#C8553A", white="#F2EEE2", water="#6FA9D6", dark="#3A332B"),
     "win": {"bay": 5.0, "w": 2.0, "plinth": 3.0, "rows": [[4.0, 13.0], [16.0, 27.0], [31.0, 38.0], [40.0, 44.0]], "style": 2}},
    {"id": "empire-state", "name": "Empire State Building", "build": empire_state, "addr": "20 West 34th Street, New York, NY 10001",
     "pal": pal(stone="#C2B7A0", facade="#C2B7A0", trim="#AEB3B8", roof="#7B7F86", glass="#6F8496", dark="#4A4F57"),
     "win": {"bay": 2.9, "w": 1.25, "plinth": 6.0, "rows": [[8.0, 20.5], [24.0, 318.0], [322.0, 333.0]], "style": 0}},
    {"id": "statue-of-liberty", "name": "Statue of Liberty", "build": statue_of_liberty, "addr": "Liberty Island, New York, NY 10004",
     "pal": pal(stone="#C4B9A4", trim="#D3C9B5", paving="#B5AC9A", copper="#6CB39E", gold="#E7BE45")},
    {"id": "golden-gate", "name": "Golden Gate Bridge", "build": golden_gate, "addr": "Golden Gate Bridge, San Francisco, CA", "q": 16,
     "pal": pal(red="#C0362C", paving="#5E6369", plinth="#BDB7AA")},
    {"id": "sydney-opera", "name": "Sydney Opera House", "build": sydney_opera, "addr": "Bennelong Point, Sydney NSW 2000",
     "pal": pal(white="#F3F0E6", trim="#DAD5C6", glass="#3F4D5C", plinth="#C9B6A2", paving="#D5C6B4", dark="#59493C")},
    {"id": "tokyo-tower", "name": "Tokyo Tower", "build": tokyo_tower, "addr": "4-2-8 Shibakoen, Minato, Tokyo 105-0011",
     "pal": pal(red="#E8501F", white="#F4F1EA", facade="#D6D3CB", stone="#C9C6BE", roof="#8A8F96", dark="#39424D"),
     "win": {"bay": 3.6, "w": 2.2, "plinth": 0.6, "rows": [[1.2, 3.8], [5.4, 8.0], [9.6, 12.2], [13.8, 16.4]], "style": 0}},
    {"id": "petronas", "name": "Petronas Towers", "build": petronas, "addr": "Kuala Lumpur City Centre, 50088 Kuala Lumpur",
     "pal": pal(white="#C8D0D7", trim="#E3E8EC", glass="#7F99AB")},
]

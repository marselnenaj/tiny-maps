"""The landmark models of Europe outside Austria (scripts/landmarks_world.py builds them): the outline and heading of
each from OpenStreetMap, the rest from published dimensions (docs/landmarks.md names them)."""
import math

from landmarks_world import (B, Frame, along, bearing_of, centroid, extent, ellipse, facing, fit_rect, lattice, pal, offset, inside, num,
                             proto_pinnacle, proto_quadriga, proto_statue,
                             STONE, FACADE, ROOF, COPPER, GLASS, BRONZE, GOLD, MARBLE, WATER, PLINTH, PAVING, RED, WHITE, TILE, TRIM, DARK)


def dial(f, off, z, r, n=20, hands=((0.62, 1.1), (0.9, -0.5))):
    """a clock face on the wall at u = off of the frame f: white, a dark rim, two hands."""
    a = [(off, r * math.cos(2 * math.pi * j / n), z + r * math.sin(2 * math.pi * j / n)) for j in range(n)]
    c = [(off - 0.04, 1.14 * r * math.cos(2 * math.pi * j / n), z + 1.14 * r * math.sin(2 * math.pi * j / n)) for j in range(n)]
    for j in range(n):
        f.tri((off, 0, z), a[j], a[(j + 1) % n], WHITE)
        f.quad(a[j], a[(j + 1) % n], c[(j + 1) % n], c[j], GOLD)
    for ln, ang in hands:
        f.beam((off + 0.08, 0, z), (off + 0.08, ln * r * math.sin(ang), z + ln * r * math.cos(ang)), 0.1, r * 0.09, DARK)


# ---------------------------------------------------------------------------------------------------- Eiffel Tower
def eiffel(L):
    """330 m: four lattice legs on a square of 125 m leaning in to the first platform at 57.6 m (70.7 m square)
    and the second at 115.7 m (40.9 m), one shaft from there to the third at 276.1 m, the arches between the legs."""
    t, i = L.find("Tour Eiffel")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    b, n = B(L.far, F), B(L.near, F)
    S = BRONZE
    # the outer half width of the tower at a height, and each leg's own width there
    HZ = [(0, 62.5, 25.0), (19, 51.6, 20.5), (38, 42.6, 17.5), (57.6, 35.35, 15.0), (77, 29.0, 12.6), (96, 24.2, 11.0), (115.7, 20.45, 9.8)]
    for su in (-1, 1):
        for sv in (-1, 1):
            lv = [(s / 2, z, su * (h - s / 2), sv * (h - s / 2)) for z, h, s in HZ]
            lattice(L, b, 0, 0, lv, S, 1.5, a0=math.pi / 4)
            b.box(su * 62.5 - (25 if su > 0 else 0), su * 62.5 + (25 if su < 0 else 0), sv * 62.5 - (25 if sv > 0 else 0), sv * 62.5 + (25 if sv < 0 else 0), 0, 2.2, PLINTH)
    # the platforms: deep girders around, the galleries on them
    for z, h, th in ((57.6, 36.6, 5.0), (115.7, 21.6, 4.0)):
        b.slab(-h, h, -h, h, z - th, z, S)
        b.box(-h + 2.5, h - 2.5, -h + 2.5, h - 2.5, z, z + 3.6, DARK, S)
        for x, y, hd in along(F.rect(-h, h, -h, h), 6.4, 0.2, 1.0):
            n.at(0, 0).M.beam((x, y, z), (x, y, z + 1.4), 0.25, 0.25, S)
    # the arches under the first platform, one to each side
    for k in range(4):
        f = b.at(0, 0, turn=90 * k)
        for off in (0.0, 2.2):
            pts = []
            for j in range(11):
                a = math.pi * j / 10
                z = 6 + 44.5 * math.sin(a)
                pts.append((60.5 - 25.5 * z / 57.6 - off, 37.5 * math.cos(a), z - off))
            for a_, c_ in zip(pts, pts[1:]):
                f.rod(a_, c_, 1.5, S)
        for j in range(1, 10):
            a = math.pi * j / 10
            z = 6 + 44.5 * math.sin(a)
            f.on(L.near).rod((60.5 - 25.5 * z / 57.6, 37.5 * math.cos(a), z), (60.5 - 25.5 * z / 57.6 - 2.2, 37.5 * math.cos(a + 0.11), z - 2.2), 0.5, S)
    # the shaft from the second platform to the third, the cupola and the antennas
    lattice(L, b, 0, 0, [(19.4, 119.7), (14.6, 140), (11.7, 160), (9.7, 180), (8.3, 200), (7.2, 220), (6.3, 240), (5.6, 258), (5.2, 272)], S, 1.3)
    b.slab(-9.4, 9.4, -9.4, 9.4, 272, 276.1, S)
    b.box(-8.2, 8.2, -8.2, 8.2, 276.1, 279.6, DARK, S)
    b.box(-6.2, 6.2, -6.2, 6.2, 279.6, 284.5, S)
    b.lathe(0, 0, [(5.0, 284.5), (4.2, 290), (2.6, 295), (1.6, 300), (1.2, 312), (0.5, 322), (0.2, 330)], S, 8, cap=False)
    L.cut_ring(ring, 1.0)
    L.height = 330
    L.check("base", ring, F, -62.5, 62.5, -62.5, 62.5)


# ------------------------------------------------------------------------------------------------ Brandenburger Tor
def brandenburger_tor(L):
    """26 m high, 11 m deep: six walls between five passages (the middle one 5.65 m wide, the others 3.8 m), a
    Doric column 15 m high at each end of each wall, the attic with the Quadriga facing east, a gatehouse on each
    side."""
    t, i = L.find("Brandenburger Tor")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    F = facing(F, 83)   # (u: east, toward Pariser Platz; the gate's length along v)
    b = B(L.far, F)
    u0, u1, v0, v1 = extent(F, ring)
    hu, hv = (u1 - u0) / 2, (v1 - v0) / 2
    cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
    g = b.at(cu, cv)
    tw = (2 * hv - 5.65 - 4 * 3.8) / 6
    v = -hv
    for k in range(6):
        g.box(-hu + 1.7, hu - 1.7, v, v + tw, 0, 14.0, STONE)
        for su in (-1, 1):
            g.column(su * (hu - 0.95), v + tw / 2, 0, 14.0, 0.86, MARBLE, 12)
        v += tw + (5.65 if k == 2 else 3.8)
    # the entablature, the stepped attic, the plinth of the Quadriga
    g.slab(-hu, hu, -hv, hv, 14.0, 17.3, TRIM)
    g.slab(-hu - 0.35, hu + 0.35, -hv - 0.35, hv + 0.35, 16.7, 17.3, TRIM)
    g.box(-hu + 0.7, hu - 0.7, -hv + 0.9, hv - 0.9, 17.3, 19.4, STONE)
    g.box(-hu + 1.3, hu - 1.3, -8.5, 8.5, 19.4, 20.4, STONE)
    g.box(-2.6, 3.4, -3.6, 3.6, 20.4, 21.2, TRIM)
    x, y = g.F.p(0.4, 0)
    L.put("quadriga", proto_quadriga, x, y, 21.2, math.degrees(F.angle), 1.0)
    lo = B(L.lo, g.F)
    lo.box(-1.6, 2.6, -3.0, 3.0, 21.2, 23.6, BRONZE)
    lo.box(-1.8, -0.6, -0.5, 0.5, 23.6, 26.0, BRONZE)
    L.cut_ring(ring, 0.8)
    # the gatehouses: a hall with a gable roof, columns along the side toward the gate and the square
    n_h = 0
    for name in ("Nördliches Torhaus", "Südliches Torhaus"):
        try:
            ht, hi = L.find(name)
        except AssertionError:
            continue
        r = L.ring(ht, hi)
        a0, a1, c0, c1 = extent(F, r)
        L.far.walls(r, 0, 9.6, STONE)
        b.slab(a0 - 0.3, a1 + 0.3, c0 - 0.3, c1 + 0.3, 9.6, 10.3, TRIM)
        b.gable(a0, a1, c0, c1, 10.3, 1.9, ROOF, TRIM, along="u" if (a1 - a0) >= (c1 - c0) else "v")
        side = c0 if abs(c0 - cv) < abs(c1 - cv) else c1
        for k in range(6):
            b.column(a0 + 1.0 + k * (a1 - a0 - 2.0) / 5, side + (0.9 if side == c0 else -0.9) * -1, 0, 9.6, 0.5, MARBLE, 8)
        L.cut_ring(r, 0.8)
        n_h += 1
    L.height = 26
    L.notes.append(f"walls {tw:.2f} m thick between the five passages, {n_h} gatehouses")
    L.check("gate", ring, F, u0, u1, v0, v1)


# ----------------------------------------------------------------------------------------------- Berliner Fernsehturm
def fernsehturm(L):
    """368 m: the concrete shaft 250 m high, the sphere of 32 m around 200 to 232 m with its band of windows, the
    antenna of 118 m in red and white."""
    t, i = L.find("Berliner Fernsehturm")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    cx, cy = centroid(ring)
    b, n = B(L.far, Frame(cx, cy, 0)), B(L.near, Frame(cx, cy, 0))
    b.lathe(0, 0, [(15.5, 0), (11.5, 6), (9.3, 16), (8.0, 40), (6.6, 100), (5.6, 160), (4.9, 201)], STONE, 24, cap=False)
    # the sphere: steel panels, the two floors' windows around its middle
    zc, R = 216.0, 16.0
    prof, mats = [], []
    for k in range(15):
        a = -math.pi / 2 + math.pi * k / 14
        prof.append((max(4.6, R * math.cos(a)), zc + R * math.sin(a)))
        mats.append(DARK if k in (5, 6) else WHITE)
    b.lathe(0, 0, prof, WHITE, 28, mats=mats[:-1], cap=False)
    for k in range(28):
        a = 2 * math.pi * k / 28
        for j in range(1, 13):
            a0, a1 = -math.pi / 2 + math.pi * j / 14, -math.pi / 2 + math.pi * (j + 1) / 14
            if j in (5, 6):
                continue
            n.rod((R * math.cos(a0) * math.cos(a) * 1.005, R * math.cos(a0) * math.sin(a) * 1.005, zc + R * math.sin(a0)),
                  (R * math.cos(a1) * math.cos(a) * 1.005, R * math.cos(a1) * math.sin(a) * 1.005, zc + R * math.sin(a1)), 0.22, TRIM)
    b.lathe(0, 0, [(4.6, 231.5), (4.2, 240), (3.6, 250), (4.4, 250), (4.4, 251.5)], STONE, 20)
    # the antenna: steps in red and white, platforms between them
    z, r = 251.5, 2.6
    for k in range(13):
        z1 = z + 9.0
        r1 = max(0.35, r - 0.17)
        b.cyl(0, 0, z, z1, r, r1, RED if k % 2 == 0 else WHITE, 8, k == 12)
        if k % 3 == 2:
            b.slab(-r - 0.9, r + 0.9, -r - 0.9, r + 0.9, z1 - 0.3, z1, DARK)
        z, r = z1, r1
    L.cut_ring(ring, 1.0)
    L.height = 368
    L.notes.append(f"shaft on the middle of OpenStreetMap's outline, {abs(extent(Frame(cx, cy, 0), ring)[1] - extent(Frame(cx, cy, 0), ring)[0]):.0f} m across")


# ------------------------------------------------------------------------------------------- Elizabeth Tower (Big Ben)
def big_ben(L):
    """96 m: a shaft 12 m square, the four dials of 7 m at 55 m, the belfry, the iron roof in two stages with the
    lantern between them, gilded finials."""
    t, i = L.find("Elizabeth Tower")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    b, n = B(L.far, F), B(L.near, F)
    h = min(w, d) / 2 - 0.9   # (the outline has the corner buttresses in it)
    b.box(-h - 0.5, h + 0.5, -h - 0.5, h + 0.5, 0, 5.0, STONE)
    b.box(-h, h, -h, h, 5.0, 47.5, FACADE)
    # corner buttresses up the shaft, string courses
    for su in (-1, 1):
        for sv in (-1, 1):
            b.box(su * h - 0.8, su * h + 0.8, sv * h - 0.8, sv * h + 0.8, 0, 62.0, STONE)
            x, y = F.p(su * h, sv * h)
            L.put("pin", lambda: proto_pinnacle(7.0, STONE), x, y, 62.0, math.degrees(F.angle), 1.5)
            B(L.lo, F).pyr(su * h - 0.8, su * h + 0.8, sv * h - 0.8, sv * h + 0.8, 62.0, 6.0, STONE)
    for z in (16.0, 27.0, 38.0, 47.5):
        b.slab(-h - 0.35, h + 0.35, -h - 0.35, h + 0.35, z, z + 0.7, TRIM)
    # the clock stage and its dials
    b.box(-h - 0.4, h + 0.4, -h - 0.4, h + 0.4, 48.2, 61.5, STONE)
    for k in range(4):
        f = b.at(0, 0, turn=90 * k)
        dial(f, h + 0.55, 55.0, 3.45, 24)
        f.box(h + 0.4, h + 0.5, -4.4, 4.4, 50.4, 59.6, TRIM)
        # the belfry's openings over each dial
        f.arcade((h + 0.45, 4.6), (h + 0.45, -4.6), 5, 62.2, 65.2, 67.4, 0.55, STONE, depth=0.5, pointed=True)
    b.slab(-h - 0.7, h + 0.7, -h - 0.7, h + 0.7, 61.5, 62.2, TRIM)
    b.slab(-h - 0.6, h + 0.6, -h - 0.6, h + 0.6, 67.4, 68.2, TRIM)
    # the roof: a steep stage, the lantern with its gilded arches, the spire
    hr = h + 0.3
    b.lathe(0, 0, [(hr / math.cos(math.pi / 4), 68.2), (3.6 / math.cos(math.pi / 4), 77.5), (3.6 / math.cos(math.pi / 4), 81.8),
                   (4.0 / math.cos(math.pi / 4), 81.8), (4.0 / math.cos(math.pi / 4), 82.4), (0.25, 93.2)], TILE, 4, math.pi / 4,
            mats=[TILE, GOLD, TRIM, TRIM, TILE], cap=False)
    for k in range(4):
        f = b.at(0, 0, turn=90 * k)
        f.arcade((3.66, 3.4), (3.66, -3.4), 3, 77.6, 79.6, 81.7, 0.6, GOLD, depth=0.3, pointed=True)
        # the dormers on the lower roof
        f.box(hr - 2.6, hr - 1.2, -0.9, 0.9, 70.2, 72.8, TILE, GOLD)
    b.cyl(0, 0, 93.2, 96.0, 0.22, 0.08, GOLD, 6)
    b.M.blob(*F.p(0, 0), 93.0, 0.5, 0.5, 0.5, GOLD, 6, 3)
    L.cut_ring(ring, 0.8)
    L.height = 96
    L.check("tower", ring, F, -h - 0.8, h + 0.8, -h - 0.8, h + 0.8)


# ---------------------------------------------------------------------------------------------------- Tower Bridge
def tower_bridge(L):
    """two towers 65 m high, 61 m apart, the two bascules between them 8.6 m over the river, the walkways 44 m up,
    a suspended span of 82 m to each bank hung from curved lattice chains. The towers stand where OpenStreetMap has
    them."""
    t, i = L.find("Tower Bridge", man_made="bridge")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    F, w, d = fit_rect(ring)
    tops = [centroid(r) for tg, r, _ in L.parts([offset(ring, -6)]) if num(tg.get("height"), 0) == 47 and num(tg.get("min_height"), 0) == 9]
    if len(tops) >= 2:
        us = sorted(F.uv(*c)[0] for c in tops)
        mid, vm = (us[0] + us[-1]) / 2, sum(F.uv(*c)[1] for c in tops) / len(tops)
        F = Frame(*F.p(mid, vm), F.angle)
        tu = (us[-1] - us[0]) / 2
    else:
        tu = 38.0
    b, n, lo = B(L.far, F), B(L.near, F), B(L.lo, F)
    BL, hw = WATER, 10.0
    tw = 11.0                      # (a tower: 11 m along the bridge, 20 m across, as OpenStreetMap has them)
    pw = max(tw / 2 + 2, tu - 30.5)   # (the piers: 61 m clear between them)
    end = tu + tw / 2 + 82.0
    for s in (-1, 1):
        g = b.at(s * tu, 0, turn=0 if s > 0 else 180)
        # the pier in the river, pointed up and down stream
        g.poly([(-pw, -hw - 6), (pw, -hw - 6), (pw, hw + 6), (0, hw + 17), (-pw, hw + 6)], 0, 6.4, PLINTH)
        g.poly([(-pw, -hw - 6), (0, -hw - 17), (pw, -hw - 6)], 0, 6.4, PLINTH)
        # the tower: four corner turrets, the walls between them with the road's arch through, the steep roof
        for su in (-1, 1):
            for sv in (-1, 1):
                g.cyl(su * (tw / 2 - 1.2), sv * (hw + 0.4), 6.4, 49.0, 2.5, 2.5, STONE, 8, False)
                g.lathe(su * (tw / 2 - 1.2), sv * (hw + 0.4), [(2.9, 49.0), (2.9, 50.0), (2.2, 50.0), (0.0, 57.5)], TILE, 8, mats=[TRIM, TRIM, TILE])
                g.cyl(su * (tw / 2 - 1.2), sv * (hw + 0.4), 57.3, 59.2, 0.18, 0.05, GOLD, 5)
        for su in (-1, 1):
            g.arch((su * tw / 2, -hw), (su * tw / 2, hw), 8.6, 14.5, 44.0, 4.6, FACADE, back=None, pointed=True)
        for sv in (-1, 1):
            g.box(-tw / 2 + 1.2, tw / 2 - 1.2, sv * hw - 0.4, sv * hw + 0.4, 6.4, 44.0, FACADE)
        g.slab(-tw / 2 - 0.4, tw / 2 + 0.4, -hw - 0.4, hw + 0.4, 44.0, 45.2, TRIM)
        for z in (20.0, 32.0):
            g.slab(-tw / 2 - 0.2, tw / 2 + 0.2, -hw - 0.6, hw + 0.6, z, z + 0.6, TRIM)
        g.lathe(0, 0, [((tw / 2 - 0.6) / math.cos(math.pi / 4), 45.2), (1.6, 58.5), (1.6, 60.5), (0.0, 64.2)], TILE, 4, math.pi / 4, squash=hw / (tw / 2), mats=[TILE, GOLD, TILE])
        g.cyl(0, 0, 64.0, 65.0, 0.2, 0.05, GOLD, 5)
        # the gables on the roof toward the river's two sides
        for sv in (-1, 1):
            g.box(-2.6, 2.6, sv * hw - 0.3, sv * hw + 0.3, 45.2, 49.5, STONE)
            g.tri((-2.6, sv * hw, 49.5), (2.6, sv * hw, 49.5), (0, sv * hw, 53.0), STONE)
        # the suspended span to the bank: the deck, the chains (two curved chords with posts between), the hangers
        x0, x1 = tw / 2, tw / 2 + 82.0
        g.slab(x0, x1, -hw, hw, 7.4, 8.8, PAVING)
        for sv in (-1, 1):
            g.box(x0, x1, sv * hw - 0.25, sv * hw + 0.25, 7.4, 9.9, BL)
            top, bot = [], []
            for k in range(15):
                q = k / 14
                x = x0 + (x1 - x0) * q
                top.append((x, sv * hw, 41.0 - 30.0 * math.sin(q * math.pi / 2) ** 0.9 + 1.2 * math.sin(q * math.pi)))
                bot.append((x, sv * hw, 34.0 - 24.6 * q ** 1.15 - 5.5 * math.sin(q * math.pi)))
            g.line(top, 0.9, BL)
            g.line(bot, 0.9, BL)
            for k in range(1, 14):
                g.rod(top[k], bot[k], 0.45, BL)
                g.on(L.near).rod(top[k], bot[k + 1], 0.3, BL)
                g.rod(bot[k], (bot[k][0], bot[k][1], 9.0), 0.3, BL)
        # the abutment tower on the bank
        g.arch((x1, -hw), (x1, hw), 8.8, 13.0, 19.5, 4.2, STONE, back=None, pointed=True)
        g.arch((x1 + 6.0, -hw), (x1 + 6.0, hw), 8.8, 13.0, 19.5, 4.2, STONE, back=None, pointed=True)
        for sv in (-1, 1):
            g.box(x1, x1 + 6.0, sv * hw - 2.2, sv * hw + 1.2 * sv, 0, 19.5, STONE) if sv > 0 else g.box(x1, x1 + 6.0, sv * hw - 1.2, sv * hw + 2.2, 0, 19.5, STONE)
        g.box(x1 - 0.5, x1 + 6.5, -hw - 1.4, hw + 1.4, 19.5, 20.6, TRIM)
        g.hip(x1 - 0.2, x1 + 6.2, -hw - 1.0, hw + 1.0, 20.6, 5.0, TILE)
        g.slab(x1 + 6.0, x1 + 30.0, -hw, hw, 7.4, 8.8, PAVING)
        g.box(x1 + 6.0, x1 + 30.0, -hw, hw, 0, 7.4, STONE)
    # the bascules (down) and the two walkways with their lattice sides
    b.slab(-tu + tw / 2, tu - tw / 2, -hw + 0.6, hw - 0.6, 7.6, 8.8, PAVING)
    pts = [(-(tu - tw / 2) + (2 * tu - tw) * k / 12, 0, 6.2 - 2.4 * math.sin(math.pi * k / 12) ** 0.5 * (1 if k in (0, 12) else 0.4)) for k in range(13)]
    for sv in (-1, 1):
        b.line([(p[0], sv * (hw - 0.6), p[2]) for p in pts], 0.8, BL)
        for p in pts[1:-1]:
            b.rod((p[0], sv * (hw - 0.6), p[2]), (p[0], sv * (hw - 0.6), 8.0), 0.35, BL)
        b.box(-tu + tw / 2, tu - tw / 2, sv * (hw - 0.6) - 0.2, sv * (hw - 0.6) + 0.2, 8.8, 9.9, BL)
        v = sv * (hw - 3.6)
        b.slab(-tu + tw / 2, tu - tw / 2, v - 1.9, v + 1.9, 42.4, 43.0, BL)
        b.slab(-tu + tw / 2, tu - tw / 2, v - 2.0, v + 2.0, 46.8, 47.4, BL)
        for e in (-1.9, 1.9):
            lo.quad((-tu + tw / 2, v + e, 43.0), (tu - tw / 2, v + e, 43.0), (tu - tw / 2, v + e, 46.8), (-tu + tw / 2, v + e, 46.8), WHITE)
            for k in range(16):
                xa = -tu + tw / 2 + (2 * tu - tw) * k / 16
                xb = -tu + tw / 2 + (2 * tu - tw) * (k + 1) / 16
                n.rod((xa, v + e, 43.0), (xb, v + e, 46.8), 0.28, WHITE)
                n.rod((xb, v + e, 43.0), (xa, v + e, 46.8), 0.28, WHITE)
                n.rod((xa, v + e, 43.0), (xa, v + e, 46.8), 0.28, BL)
    L.cut.append(F.rect(-end - 30, end + 30, -hw - 3, hw + 3))
    L.height = 65
    L.notes.append(f"towers {2 * tu:.1f} m apart on centres ({'from OpenStreetMap' if len(tops) >= 2 else 'assumed'}), {tw:.1f} m wide, bridge along {bearing_of(F) % 180:.0f} deg")


# ------------------------------------------------------------------------------------------------------- Colosseum
def colosseum(L):
    """an ellipse of 189 by 156 m: the outer wall 48.5 m high in four storeys (three of 80 arches each and the
    attic) on the north half where it still stands, the inner ring of two storeys all around, the seats' slope and
    the arena of 87 by 55 m with the walls of its cellars."""
    t, i = L.find("Coloss")
    L.anchor_on(t, i)
    ring = L.ring(t, i)
    # (the outline is the ruin's, the outer wall on one half only: the ellipse's middle and axis from the ring of the
    # second wall, which stands all around; its size as published)
    it, ii = L.find(building_part="yes", height="36")
    F, w, d = fit_rect(L.ring(it, ii))
    F = facing(F, 110)   # (u: along the long axis toward east-south-east, so v points to the north half)
    b, n = B(L.far, F), B(L.near, F)
    rx, ry = 94.5, 78.0
    L.notes.append(f"second wall in OpenStreetMap {w:.0f} x {d:.0f} m")
    N = 80
    P = lambda k, kx, ky: (kx * math.cos(2 * math.pi * k / N), ky * math.sin(2 * math.pi * k / N))  # noqa: E731
    storeys = [(0.0, 6.3, 10.5), (10.5, 17.4, 22.3), (22.3, 29.0, 33.9)]
    # the outer wall on the north half (bays 1 to 39 of 80), its attic with a window in every second bay
    k0, k1 = 2, 39
    for k in range(k0, k1):
        a, c = P(k + 1, rx, ry), P(k, rx, ry)
        for z0, zs, z1 in storeys:
            b.arch(a, c, z0, zs, z1, 2.15, STONE, depth=2.6, n=4)
        b.quad((*a, 33.9), (*c, 33.9), (*c, 48.5), (*a, 48.5), STONE)
        if k % 2 == 0:
            m0, m1 = P(k + 0.36, rx + 0.05, ry + 0.05), P(k + 0.64, rx + 0.05, ry + 0.05)
            b.quad((*m0, 38.5), (*m1, 38.5), (*m1, 41.0), (*m0, 41.0), DARK)
        ai, ci = P(k + 1, rx - 2.6, ry - 2.6), P(k, rx - 2.6, ry - 2.6)
        b.quad((*ai, 0), (*ci, 0), (*ci, 48.5), (*ai, 48.5), STONE)
        b.quad((*a, 48.5), (*c, 48.5), (*ci, 48.5), (*ai, 48.5), TRIM)
        # the cornices between the storeys
        for z in (10.5, 22.3, 33.9):
            ao, co = P(k + 1, rx + 0.5, ry + 0.5), P(k, rx + 0.5, ry + 0.5)
            b.quad((*a, z), (*c, z), (*co, z + 0.5), (*ao, z + 0.5), TRIM)
    # where the outer wall ends: the sloped brick buttress at each end
    for k, s in ((k0, -1), (k1, 1)):
        a, ai = P(k, rx, ry), P(k, rx - 2.6, ry - 2.6)
        e = P(k + s * 2.2, rx, ry)
        ei = P(k + s * 2.2, rx - 2.6, ry - 2.6)
        b.quad((*a, 0), (*ai, 0), (*ai, 48.5), (*a, 48.5), PLINTH)
        b.quad((*a, 48.5), (*ai, 48.5), (*ei, 0), (*e, 0), PLINTH)
        b.tri((*a, 0), (*e, 0), (*a, 48.5), PLINTH)
        b.tri((*ai, 0), (*ei, 0), (*ai, 48.5), PLINTH)
    # the inner ring, 8.6 m in: two storeys of arches all around, a plain wall above them on the south half
    ix, iy = rx - 8.6, ry - 8.6
    for k in range(N):
        a, c = P(k + 1, ix, iy), P(k, ix, iy)
        hidden = k0 + 1 <= k < k1 - 1
        for z0, zs, z1 in storeys[:2]:
            if hidden:
                b.quad((*a, z0), (*c, z0), (*c, z1), (*a, z1), STONE)
            else:
                b.arch(a, c, z0, zs, z1, 1.9, STONE, depth=2.4, n=3)
        top = 33.9 if hidden else (30.5 if k % 9 not in (3, 4) else 26.0)
        b.quad((*a, 22.3), (*c, 22.3), (*c, top), (*a, top), STONE)
        ai, ci = P(k + 1, ix - 2.4, iy - 2.4), P(k, ix - 2.4, iy - 2.4)
        b.quad((*a, top), (*c, top), (*ci, top), (*ai, top), TRIM)
        b.quad((*ai, 16.0), (*ci, 16.0), (*ci, top), (*ai, top), STONE)
        if hidden:
            ao, co = P(k + 1, rx - 2.6, ry - 2.6), P(k, rx - 2.6, ry - 2.6)
            b.quad((*a, 33.9), (*c, 33.9), (*co, 33.9), (*ao, 33.9), PAVING)
    # the seats: three slopes down to the podium around the arena
    tiers = [(ix - 2.4, iy - 2.4, 16.0), (rx - 24, ry - 24, 16.0), (rx - 24, ry - 24, 13.0), (rx - 36, ry - 36, 6.0), (rx - 36, ry - 36, 4.6), (43.5 + 4.0, 27.5 + 4.0, 3.6), (43.5, 27.5, 3.6), (43.5, 27.5, 0.0)]
    for (ax, ay, az), (cx_, cy_, cz) in zip(tiers, tiers[1:]):
        r0 = [F.p(*P(k, ax, ay)) for k in range(N)]
        r1 = [F.p(*P(k, cx_, cy_)) for k in range(N)]
        b.M.band(r0, r1, az, cz, PAVING if abs(az - cz) > 0.5 and (ax != cx_) else STONE)
    for k in range(0, N, 2):
        (x0, y0), (x1, y1) = P(k, rx - 24, ry - 24), P(k, 47.5, 31.5)
        n.beam((x0, y0, 13.2), (x1, y1, 3.9), 0.7, 0.9, STONE)
    # the arena: the cellars' walls open to the sky, a part of the floor laid again at the east end
    b.M.cap([[F.p(*P(k, 43.5, 27.5)) for k in range(N)]], -0.0, DARK)
    for vv in (-18, -12, -6, 0, 6, 12, 18):
        hu = 43.5 * math.sqrt(max(0.0, 1 - (vv / 27.5) ** 2)) - 1.0
        b.box(-hu, hu * 0.55, vv - 0.45, vv + 0.45, 0, 3.0, PLINTH)
    b.M.cap([[F.p(*q) for q in [P(k, 43.5, 27.5) for k in range(-9, 10)]]], 3.4, MARBLE)
    L.cut_ring(ring, 1.5)
    L.height = 48.5
    L.check("ellipse", ring, F, -rx, rx, -ry, ry)


LANDMARKS = [
    {"id": "eiffel", "name": "Tour Eiffel", "build": eiffel, "addr": "Champ de Mars, 5 Avenue Anatole France, 75007 Paris",
     "pal": pal(bronze="#7A634C", dark="#4B3F35", plinth="#B9B0A0")},
    {"id": "brandenburger-tor", "name": "Brandenburger Tor", "build": brandenburger_tor, "addr": "Pariser Platz, 10117 Berlin",
     "pal": pal(stone="#D9CDB2", marble="#E2D7BE", trim="#E6DCC6", roof="#8A8F8E", bronze="#5F8474")},
    {"id": "fernsehturm", "name": "Berliner Fernsehturm", "build": fernsehturm, "addr": "Panoramastraße 1A, 10178 Berlin",
     "pal": pal(stone="#CFCFCC", white="#C9CED4", trim="#AEB5BD", dark="#3B4654", red="#D2392E")},
    {"id": "big-ben", "name": "Elizabeth Tower (Big Ben)", "build": big_ben, "addr": "Westminster, London SW1A 0AA",
     "pal": pal(stone="#CDB98C", facade="#CDB98C", trim="#DCCBA2", tile="#4D5560", gold="#DDB64A", white="#F3EFE2", dark="#23262B"),
     "win": {"bay": 1.9, "w": 0.8, "plinth": 5.0, "rows": [[7.0, 15.0], [18.0, 26.0], [29.0, 37.0], [40.0, 46.5]], "style": 2}},
    {"id": "tower-bridge", "name": "Tower Bridge", "build": tower_bridge, "addr": "Tower Bridge Road, London SE1 2UP",
     "pal": pal(stone="#C6B596", facade="#C6B596", trim="#D8CAAE", tile="#5A6470", water="#5C97CB", white="#EEF2F5", plinth="#A99B82", paving="#6A6F76", gold="#DDB64A"),
     "win": {"bay": 3.0, "w": 1.0, "plinth": 8.6, "rows": [[11.0, 17.0], [21.5, 29.0], [33.5, 41.0]], "style": 2}},
    {"id": "colosseum", "name": "Colosseo", "build": colosseum, "addr": "Piazza del Colosseo 1, 00184 Roma",
     "pal": pal(stone="#D7C6A4", trim="#E2D4B6", plinth="#B98E6C", paving="#C4B596", marble="#DCCBA6", dark="#4F4438")},
]

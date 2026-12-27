"""Bygger public/data/ av rådata från fetch_map.py.

    python tools/build_world.py <rådatamapp>

Koordinater: meter från kartans mitt, x = öst, y = norr. I JSON lagras decimeter som heltal.
Uppmätt data: huskroppar, vägar, markytor, höjder, stolpar, kartlagda träd, platsnamn.
Trädens lägen och höjder kommer ur uppmätt kronhöjd (1 m), takens färg ur satellitbild (10 m).
Uppskattat: hushöjd där våningsantal saknas, fasadfärger, trädslag, buskar, bilar.
"""
import json, math, os, random, sys
from collections import defaultdict

import numpy as np
import shapely
from PIL import Image
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import substring, unary_union

from fetch_map import BBOX, DEM_ZOOM, IMG_BOX

RAW = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
CELL = 4.0  # terrängrutnätets upplösning i meter
rnd = random.Random(1982)

W, S, E, N = BBOX
LON0, LAT0 = (W + E) / 2, (S + N) / 2
KX, KY = 111412.84 * math.cos(math.radians(LAT0)), 111132.95 + 559.8 * -math.cos(math.radians(2 * LAT0))
NX, NY = round((E - W) * KX / CELL), round((N - S) * KY / CELL)
HX, HY = NX * CELL / 2, NY * CELL / 2
WORLD = box(-HX, -HY, HX, HY)


def project(g):
    return shapely.transform(g, lambda c: np.column_stack([(c[:, 0] - LON0) * KX, (c[:, 1] - LAT0) * KY]))


def load(kind):
    out = []
    for r in json.load(open(f"{RAW}/{kind}.json")):
        g = shapely.make_valid(project(shape(r["geometry"])))
        if g.intersects(WORLD):
            r["g"] = g
            r["name"] = (r.get("names") or {}).get("primary")
            if r["name"]:
                r["name"] = r["name"].replace("\u00ad", "").strip()
            out.append(r)
    return out


def polys(g):
    if g.geom_type == "Polygon":
        return [g] if g.area > 0.5 else []
    return [p for q in getattr(g, "geoms", []) for p in polys(q)]


def lines(g):
    if g.geom_type == "LineString":
        return [g] if g.length > 0.3 else []
    return [p for q in getattr(g, "geoms", []) for p in lines(q)]


def dm(coords):
    return [round(v * 10) for c in coords for v in c[:2]]


def rings(p):
    p = shapely.geometry.polygon.orient(p)
    return [dm(r.coords[:-1]) for r in [p.exterior, *p.interiors]]


# ---------------------------------------------------------------- terräng
def blur(a, sigma):
    r = int(sigma * 3 + 1)
    k = np.exp(-(np.arange(-r, r + 1) ** 2) / (2 * sigma ** 2))
    k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in (0, 1)], mode="edge")
        a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), ax, p)
    return a


def load_dem():
    k = 2 ** DEM_ZOOM
    xs = np.linspace(-HX, HX, NX + 1) / KX + LON0
    ys = np.linspace(-HY, HY, NY + 1) / KY + LAT0
    px = (xs + 180) / 360 * k
    py = (1 - np.arcsinh(np.tan(np.radians(ys))) / np.pi) / 2 * k
    x0, y0 = int(px.min()), int(py.min())
    nx, ny = int(px.max()) - x0 + 1, int(py.max()) - y0 + 1
    big = np.zeros((ny * 256, nx * 256))
    for i in range(nx):
        for j in range(ny):
            a = np.asarray(Image.open(f"{RAW}/dem_{DEM_ZOOM}_{x0+i}_{y0+j}.png").convert("RGB")).astype(float)
            big[j*256:j*256+256, i*256:i*256+256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    fx = np.clip((px - x0) * 256 - 0.5, 0, big.shape[1] - 1.001)
    fy = np.clip((py - y0) * 256 - 0.5, 0, big.shape[0] - 1.001)
    ix, iy = fx.astype(int), fy.astype(int)
    tx, ty = fx - ix, (fy - iy)[:, None]
    g = lambda a, b: big[np.ix_(iy + a, ix + b)]
    h = (g(0, 0) * (1 - tx) + g(0, 1) * tx) * (1 - ty) + (g(1, 0) * (1 - tx) + g(1, 1) * tx) * ty
    return blur(h, 3.5)  # dämpar hus och brus i höjdmodellen


H = load_dem()  # H[rad från syd, kolumn från väst]
GX, GY = np.meshgrid(np.linspace(-HX, HX, NX + 1), np.linspace(-HY, HY, NY + 1))


def height(x, y, a=None):
    a = H if a is None else a
    fx = min(max((x + HX) / CELL, 0), NX - 1e-6)
    fy = min(max((y + HY) / CELL, 0), NY - 1e-6)
    i, j = int(fx), int(fy)
    u, v = fx - i, fy - j
    return (a[j, i] * (1-u) + a[j, i+1] * u) * (1-v) + (a[j+1, i] * (1-u) + a[j+1, i+1] * u) * v


def near(g, r):
    """Rutnätspunkter inom r från g: (index, avstånd)."""
    x0, y0, x1, y1 = g.bounds
    a, b = max(0, int((x0 - r + HX) / CELL)), min(NX, int((x1 + r + HX) / CELL) + 1)
    c, d = max(0, int((y0 - r + HY) / CELL)), min(NY, int((y1 + r + HY) / CELL) + 1)
    if a > b or c > d:
        return None
    sl = np.s_[c:d+1, a:b+1]
    return sl, shapely.distance(shapely.points(GX[sl], GY[sl]), g)


# ---------------------------------------------------------------- satellitbild och kronhöjd
CHM = np.load(f"{RAW}/chm.npy")
SAT = np.load(f"{RAW}/s2.npy")  # rött, grönt, blått, nära infrarött


def sample(a, xy):
    """Bilinjärt värde i punkterna xy (n, 2) ur en bild som täcker IMG_BOX."""
    h, w = a.shape[-2:]
    lon, lat = xy[:, 0] / KX + LON0, xy[:, 1] / KY + LAT0
    fx = np.clip((lon - IMG_BOX[0]) / (IMG_BOX[2] - IMG_BOX[0]) * w - .5, 0, w - 1.001)
    fy = np.clip((IMG_BOX[3] - lat) / (IMG_BOX[3] - IMG_BOX[1]) * h - .5, 0, h - 1.001)
    i, j = fx.astype(int), fy.astype(int)
    u, v = fx - i, fy - j
    return (a[..., j, i] * (1-u) + a[..., j, i+1] * u) * (1-v) + (a[..., j+1, i] * (1-u) + a[..., j+1, i+1] * u) * v


def inside_points(p, step):
    x0, y0, x1, y1 = p.bounds
    gx, gy = np.meshgrid(np.arange(x0 + step / 2, x1, step), np.arange(y0 + step / 2, y1, step))
    xy = np.column_stack([gx.ravel(), gy.ravel()])
    xy = xy[shapely.contains_xy(p, xy[:, 0], xy[:, 1])]
    return xy if len(xy) else np.array([p.representative_point().coords[0]])


def roof_colour(p):
    """0 rött tegel, 1 mörkt, 2 ljust, 3 klarrött, ur satellitbildens medelfärg över taket."""
    r, g, b, _ = sample(SAT, inside_points(p, 3)).mean(1)
    red, lum = r / max(g, 1e-3), (r + g + b) / 3
    limit = 1.32 if p.area > 300 else 1.12  # småhus blandas med gräs i samma bildpunkt
    if red > 1.75:
        return 3
    if red > limit:
        return 0
    return 2 if lum > .17 else 1


# ---------------------------------------------------------------- vatten
water_out, water_polys = [], []
for r in load("water"):
    if r["class"] == "ocean":
        continue
    for p in polys(r["g"]):
        q = near(p, 30)
        if not q:
            continue
        sl, d = q
        level = float(np.percentile(H[sl][d <= 0], 15)) if (d <= 0).any() else height(*p.centroid.coords[0])
        h = H[sl]
        if p.area > 1000:
            depth = np.clip(shapely.distance(shapely.points(GX[sl], GY[sl]), p.exterior) * 0.12, 0.3, 3)
        else:
            depth = np.full(h.shape, 0.6)
        h = np.where(d <= 0, level - depth, np.where(d < 30, np.maximum(h, level + 0.25), h))
        H[sl] = h
        for c in polys(p.intersection(WORLD.buffer(-0.5))):
            water_polys.append(c)
            water_out.append({"y": round(level, 2), "r": rings(c.simplify(0.2))})

# ---------------------------------------------------------------- vägar
WIDTH = dict(motorway=8.5, secondary=8, tertiary=7, unclassified=6, residential=5.5, living_street=4.5,
             service=3.6, unknown=2, track=2.6, pedestrian=4, cycleway=3, footway=2.2, path=1.4, steps=2.4)
VEHICLE = {"motorway", "secondary", "tertiary", "unclassified", "residential", "living_street", "service"}
segs = [r for r in load("segment") if r["subtype"] == "road"]
buildings = [r for r in load("building") if not r["is_underground"]]
btree = shapely.STRtree([b["g"] for b in buildings])


def flags(r, *names):
    out = []
    for f in r["road_flags"] or []:
        if set(names) & set(f["values"]):
            out.append(tuple(f["between"] or (0.0, 1.0)))
    return out


def min_level(r, a, b):
    ls = [f["value"] for f in r["level_rules"] or []
          if (f["between"] or (0, 1))[0] < b - 1e-6 and (f["between"] or (0, 1))[1] > a + 1e-6]
    return min(ls, default=0)


pieces = []      # (post, linje, typ) med typ: ground | bridge | passage | under
for r in segs:
    cuts = [(a, b, "bridge") for a, b in flags(r, "is_bridge")] + [(a, b, "tunnel") for a, b in flags(r, "is_tunnel")]
    r["ramp"] = r["class"] == "steps"
    pos = 0.0
    for a, b, k in sorted(cuts) + [(1.0, 1.0, None)]:
        if a > pos + 1e-6:
            pieces.append((r, substring(r["g"], pos, a, normalized=True), "ground"))
        if k:
            line = substring(r["g"], a, b, normalized=True)
            if k == "tunnel":
                if len(btree.query(line, "intersects")):
                    k = "passage" if min_level(r, a, b) >= 0 and r["class"] != "steps" else "hidden"
                else:
                    k = "under"
            pieces.append((r, line, k))
        pos = max(pos, b)
pieces = [(r, g, k) for r, g, k in pieces if g.length > 0.05 and k != "hidden"]
ptree = shapely.STRtree([g for _, g, _ in pieces])


def crossing(line, want):
    """Bitar som verkligen korsar line (inte bara ansluter i dess ändar)."""
    ends = [Point(line.coords[0]), Point(line.coords[-1])]
    for i in ptree.query(line, "intersects"):
        r, g, k = pieces[i]
        if not want(r, k):
            continue
        for p in getattr(line.intersection(g), "geoms", [line.intersection(g)]):
            if p.geom_type == "Point" and min(p.distance(e) for e in ends) > 1.0:
                yield i, p


def follow(i, p, reach):
    """Den undre vägens fortsättning från piece i, så att nedfarten kan löpa ut i lagom lutning."""
    seen, todo = {i}, [i]
    while todo:
        g = pieces[todo.pop()][1]
        for c, prev in ((g.coords[0], g.coords[1]), (g.coords[-1], g.coords[-2])):
            if Point(c).distance(p) > reach:
                continue
            d1 = math.atan2(c[1] - prev[1], c[0] - prev[0])
            for j in ptree.query(Point(c).buffer(0.05), "intersects"):
                h = pieces[j][1]
                if j in seen or pieces[j][2] == "bridge":
                    continue
                for e, nxt in ((h.coords[0], h.coords[1]), (h.coords[-1], h.coords[-2])):
                    d2 = math.atan2(nxt[1] - e[1], nxt[0] - e[0])
                    if math.dist(e, c) < 0.05 and abs(math.remainder(d2 - d1, 2 * math.pi)) < 0.7:
                        seen.add(j)
                        todo.append(j)
    return [pieces[j] for j in seen]


H0 = H.copy()
carve = np.zeros_like(H)
decks, deck_specs = [], []


def add_crossing(i, p, deck_h):
    r = pieces[i][0]
    slope = 0.08
    need = (4.8 if r["class"] in VEHICLE else 3.0) - (deck_h - height(p.x, p.y, H0))
    if need <= 0:
        return
    for q, g, _ in follow(i, p, need / slope):
        res = near(g, 14)
        if not res:
            continue
        sl, d = res
        along = np.hypot(GX[sl] - p.x, GY[sl] - p.y)
        lat = np.maximum(0, d - WIDTH[q["class"]] / 2 - 1.5)
        carve[sl] = np.maximum(carve[sl], np.maximum(0, need - along * slope) - lat * 0.9)


for r, line, k in pieces:
    w = WIDTH[r["class"]]
    if k == "bridge":
        a, b = height(*line.coords[0], H0), height(*line.coords[-1], H0)
        L = line.length
        xs = list(crossing(line, lambda q, t: t in ("ground", "under")))
        arch = min(4.0, 0.03 * L) if xs else 0.0
        prof = lambda s, a=a, b=b, L=L, arch=arch: a + (b - a) * s / L + arch * math.sin(math.pi * min(max(s / L, 0), 1)) ** 2
        for i, p in xs:
            add_crossing(i, p, prof(line.project(p)))
        deck_specs.append((r, line, prof, w + 0.8, L))
    elif k == "under":
        me = next(i for i, q in enumerate(pieces) if q[1] is line)
        ups = list(crossing(line, lambda q, t: t == "ground" and q["class"] != "steps"))
        for i, p in ups:
            q, g, _ = pieces[i]
            s = g.project(p)
            half = w / 2 + 3
            sub = substring(g, max(0, s - half), min(g.length, s + half))
            if sub.length < 2:
                continue
            a, b = height(*sub.coords[0], H0), height(*sub.coords[-1], H0)
            prof = lambda s, a=a, b=b, L=sub.length: a + (b - a) * s / L
            add_crossing(me, p, height(p.x, p.y, H0))
            deck_specs.append((q, sub, prof, WIDTH[q["class"]] + 1.2, sub.length))

H = H0 - carve
deck_nav = []

for r, line, prof, w, L in deck_specs:
    pts = [(*line.interpolate(s).coords[0], prof(s)) for s in np.linspace(0, L, max(2, int(L / 3) + 1))]
    for end in (0, 1):  # förläng brofästena tills de når oskadad mark
        for _ in range(8):
            q, n = (pts[0], pts[1]) if end == 0 else (pts[-1], pts[-2])
            if height(q[0], q[1]) > q[2] - 0.2:
                break
            d = math.dist(q[:2], n[:2]) or 1
            x, y = q[0] + (q[0] - n[0]) / d * 2, q[1] + (q[1] - n[1]) / d * 2
            pts.insert(0 if end == 0 else len(pts), (x, y, max(q[2] - 0.25, min(q[2] + 0.25, height(x, y, H0)))))
    pts = [(x, y, max(z, height(x, y)) + 0.12) for x, y, z in pts]
    deck_nav.append((r["id"], LineString([p[:2] for p in pts]), pts))
    decks.append({"w": w, "k": r["class"], "p": [round(v, 2) for p in pts for v in p]})

# ---------------------------------------------------------------- vägnät för trafik och gående
def deck_height(rid, x, y):
    """Höjd på bron om punkten hör till den: vägens egen bro, eller en anslutning nära marknivå."""
    p, g = Point(x, y), height(x, y)
    for did, line, pts in deck_nav:
        if line.distance(p) > 1.0:
            continue
        s = line.project(p)
        for a, b in zip(pts, pts[1:]):
            L = math.dist(a[:2], b[:2])
            if s <= L + 1e-6:
                z = a[2] + (b[2] - a[2]) * s / (L or 1)
                if did == rid or z - g < 1.5:
                    return max(g, z)
                break
            s -= L
    return g


def one_way(r):
    for a in r["access_restrictions"] or []:
        w = a.get("when") or {}
        if a["access_type"] == "denied" and w.get("heading") == "backward" and not w.get("mode") and not a.get("between"):
            return 1
    return 0


def max_speed(r):
    v = [s["max_speed"]["value"] for s in r["speed_limits"] or [] if s.get("max_speed")]
    return min(v) if v else {"motorway": 70, "secondary": 50, "tertiary": 40, "service": 15, "living_street": 10}.get(r["class"], 30)


node_ids, nodes, edges = {}, [], []
INNER = WORLD.buffer(-6)
for r in segs:
    hidden = [(a, b) for a, b in flags(r, "is_tunnel") if min_level(r, a, b) < 0 or r["class"] == "steps"]
    cs = sorted({(round(c["at"], 9), c["connector_id"]) for c in r["connectors"]})
    if len(cs) < 2 or r["g"].geom_type != "LineString":
        continue
    for (a, ca), (b, cb) in zip(cs, cs[1:]):
        if b - a < 1e-7 or any(h[0] < b - 1e-6 and h[1] > a + 1e-6 and len(btree.query(substring(r["g"], max(a, h[0]), min(b, h[1]), normalized=True), "intersects")) for h in hidden):
            continue
        g = substring(r["g"], a, b, normalized=True)
        if g.length < 0.3 or not INNER.contains(g):
            continue
        g = g.simplify(0.1).segmentize(6)
        ids = []
        for c, q in ((ca, g.coords[0]), (cb, g.coords[-1])):
            if c not in node_ids:
                node_ids[c] = len(nodes)
                nodes.append(q)
            ids.append(node_ids[c])
        edges.append([*ids, r["class"], one_way(r), round(max_speed(r)),
                      [v for x, y in g.coords for v in (round(x * 10), round(y * 10), round(deck_height(r["id"], x, y) * 100))]])
with open(f"{OUT}/nav.json", "w") as f:
    json.dump({"n": len(nodes), "e": edges}, f, separators=(",", ":"))
print("nav", len(nodes), len(edges), "enkelriktade", sum(e[3] for e in edges), "hastigheter", sorted({e[4] for e in edges}))

roads_out = []
for r, line, k in pieces:
    if k == "bridge":
        continue
    for g in lines(line.intersection(WORLD)):
        o = {"k": r["class"], "p": dm(g.simplify(0.15).coords)}
        if r["name"]:
            o["n"] = r["name"]
        surf = (r["road_surface"] or [{}])[0].get("value")
        if surf in ("gravel", "unpaved", "dirt") or r["class"] in ("track", "path"):
            o["g"] = 1
        if r["subclass"] == "crosswalk":
            o["z"] = 1
        roads_out.append(o)

road_shapes = [g.buffer(WIDTH[r["class"]] / 2, quad_segs=2) for r, g, _ in pieces]

# ---------------------------------------------------------------- markytor
land, use, infra = load("land"), load("land_use"), load("infrastructure")
AREA = {}
for ks, v in {
    ("forest", "wood"): "forest", ("grassland", "meadow"): "meadow", ("wetland",): "wetland", ("rock",): "rock",
    ("grass", "park", "recreation_ground", "garden", "orchard", "greenhouse_horticulture"): "grass",
    ("residential",): "lot", ("garages", "industrial", "commercial", "construction"): "industrial",
    ("allotments",): "allotment", ("cemetery",): "cemetery", ("school", "kindergarten"): "school",
    ("plaza", "pedestrian"): "plaza", ("playground",): "playground", ("pitch",): "pitch", ("flowerbed",): "flower",
}.items():
    AREA.update(dict.fromkeys(ks, v))
ORDER = ["lot", "industrial", "school", "cemetery", "allotment", "grass", "meadow", "forest", "wetland", "rock",
         "playground", "pitch", "flower", "plaza", "parking"]
areas = []
for r in land + use:
    if r["class"] in AREA:
        areas += [(AREA[r["class"]], p, r) for p in polys(r["g"].intersection(WORLD))]
for r in infra:
    if r["class"] in ("parking", "parking_space"):
        areas += [("parking", p, r) for p in polys(r["g"].intersection(WORLD))]
areas.sort(key=lambda a: (ORDER.index(a[0]), -a[1].area))
areas_out = []
for k, p, r in areas:
    o = {"k": k, "r": rings(p.simplify(0.2))}
    if k == "pitch":
        o["s"] = str((dict(r.get("source_tags") or [])).get("sport", ""))
        c = list(p.minimum_rotated_rectangle.exterior.coords)[:4]
        o["b"] = dm(c)
    areas_out.append(o)

# ---------------------------------------------------------------- hus
passages = [g.buffer(1.7 if r["class"] not in VEHICLE else 2.6, cap_style="square") for r, g, k in pieces if k == "passage"]
passtree = shapely.STRtree(passages)
lots = [(p, r) for k, p, r in areas if k == "lot"]
lottree = shapely.STRtree([p for p, _ in lots])


def ll(x, y):
    return x / KX + LON0, y / KY + LAT0


def ridge(p):
    """Taknock längs huskroppens längsta riktning: (mittpunkt, riktning, halva bredden, halva längden, fyllnad)."""
    m = p.minimum_rotated_rectangle
    if m.geom_type != "Polygon":
        return None
    c = list(m.exterior.coords)
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    u, v = (c[0], c[1]) if a >= b else (c[1], c[2])
    ang = math.atan2(v[1] - u[1], v[0] - u[0])
    return m.centroid.x, m.centroid.y, ang, min(a, b) / 2, max(a, b) / 2, p.area / m.area


SMALL = {"shed", "garage", "garages", "carport", "allotment_house", "roof", "greenhouse", "stable"}
bout = []
for b in buildings:
    cls = b["class"]
    for p in polys(b["g"]):
        if not WORLD.buffer(-3).contains(p):
            continue
        p = p.simplify(0.12)
        x, y = p.centroid.coords[0]
        lon, lat = ll(x, y)
        gard = 18.1215 < lon < 18.1375 and 59.2628 < lat < 59.2716
        if cls is None:
            cls = "shed" if p.area < 45 else ("house" if p.area < 260 else "public")
        fl = b["num_floors"]
        if not fl:
            fl = {"apartments": 4 if gard else 3, "residential": 3, "house": 2 if p.area > 55 else 1,
                  "school": 2, "office": 3, "parking": 2, "public": 1}.get(cls, 1)
        fh = {"apartments": 2.9, "residential": 2.9, "house": 2.65, "detached": 2.65, "allotment_house": 2.4,
              "shed": 2.3, "garage": 2.4, "garages": 2.4, "carport": 2.5, "roof": 3.0}.get(cls, 3.3)
        h = b["height"] or fl * fh + (0.5 if cls in ("apartments", "residential", "house") else 0)
        style = ("shed" if cls in SMALL and cls != "allotment_house" else
                 "cottage" if cls == "allotment_house" else
                 "house" if cls in ("house", "detached") else
                 "apt" if cls in ("apartments", "residential") else
                 "industry" if cls in ("industrial", "parking", "transportation") else "public")
        rd = ridge(p)
        shp = b["roof_shape"]
        if shp is None and rd and rd[5] > 0.8:
            if style in ("cottage", "house") or cls in ("garage", "shed", "stable", "church"):
                shp = "gabled"
            elif style == "apt" and not gard and fl <= 4 and rd[3] < 9:
                shp = "gabled"
        gable = rd and shp in ("gabled", "hipped", "gambrel", "mansard", "pyramidal") and rd[5] > 0.55
        roof = [0]
        if gable:
            rise = rd[3] * {"cottage": 0.6, "shed": 0.35, "apt": 0.5}.get(style, 0.7)
            roof = [2 if shp in ("hipped", "pyramidal") else 1, round(rd[0], 2), round(rd[1], 2), round(rd[2], 4),
                    round(rd[3], 2), round(rd[4], 2), round(min(rise, 5), 2), 1 if rd[5] > 0.9 else 0]
        rc = roof_colour(p)
        # sammansatta huskroppar: takfall från alla ytterväggar upp mot nocken
        if roof == [0] and style in ("apt", "house", "public") and p.area > 60 and shp != "flat" and (rc in (0, 3) or (style == "apt" and not gard)):
            insets, d = [], 0.0
            while len(insets) < 9:
                d += 1.1
                q = polys(p.buffer(-d, join_style="mitre", mitre_limit=3))
                if not q or sum(k.area for k in q) < p.area * .02:
                    for back in (.45, .7, .9):
                        q = polys(p.buffer(-(d - back), join_style="mitre", mitre_limit=3))
                        if q:
                            d -= back
                            insets.append([round(d, 2), [rings(k) for k in q]])
                            break
                    break
                insets.append([round(d, 2), [rings(k) for k in q]])
            if insets and insets[-1][0] < 9.5:
                roof = [3, .55 if style == "apt" else .6, insets]
        # samma kulör inom ett kvarter
        lot = min((i for i in lottree.query(p, "intersects")), key=lambda i: lots[i][0].area, default=None)
        seed = hash((round(lots[lot][0].area), 7)) if lot is not None and style == "apt" else rnd.randrange(1 << 30)
        cs = [height(*c) for c in p.exterior.coords]
        o = {"s": style, "z": round(float(np.mean(cs)), 2), "b": round(min(cs) - 0.6, 2), "h": round(h, 2),
             "f": fl, "t": roof, "c": seed % 997, "rc": rc, "k": 1 if gard and style in ("apt", "public") else 0}
        if b["facade_color"]:
            o["fc"] = b["facade_color"]
        if cls in ("carport", "roof"):
            bout.append({**o, "m": round(h - 0.3, 2), "r": rings(p)})
            continue
        hit = passtree.query(p, "intersects")
        if len(hit) and h > 5:
            low = p.difference(unary_union([passages[i] for i in hit]))
            bout.append({**o, "m": 3.1, "r": rings(p)})
            for q in polys(low):
                bout.append({**o, "h": 3.1, "f": 1, "t": [9], "r": rings(q)})
        else:
            bout.append({**o, "r": rings(p)})

# ---------------------------------------------------------------- träd
KINDS = ["spruce", "pine", "birch", "oak", "bush"]
bshapes = [b["g"].buffer(1.8, quad_segs=1) for b in buildings]
hard = [p for k, p, _ in areas if k in ("playground", "pitch", "plaza", "parking")]
block = shapely.STRtree(bshapes + [g.buffer(0.9, quad_segs=1) for g in road_shapes] + hard + water_polys)
deckpolys = [LineString(np.array(d["p"]).reshape(-1, 3)[:, :2]).buffer(d["w"] / 2 + 3) for d in decks]
decktree = shapely.STRtree(deckpolys)
trees = []


def free(xy):
    pts = shapely.points(xy)
    ok = np.ones(len(pts), bool)
    for t in (block, decktree):
        ok[np.unique(t.query(pts, "intersects")[0])] = False
    return ok


def scatter(region, spacing, mix, size):
    for p in polys(region):
        x0, y0, x1, y1 = p.bounds
        xy = [(x + rnd.uniform(-.45, .45) * spacing, y + rnd.uniform(-.45, .45) * spacing)
              for x in np.arange(x0, x1 + spacing, spacing) for y in np.arange(y0, y1 + spacing, spacing)]
        xy = np.array(xy)
        ok = shapely.contains_xy(p, xy[:, 0], xy[:, 1])
        xy = xy[ok]
        if len(xy):
            for x, y in xy[free(xy)]:
                trees.append((x, y, rnd.choices(range(5), mix)[0], rnd.uniform(*size)))


by = defaultdict(list)
for k, p, _ in areas:
    by[k].append(p)
forest = unary_union(by["forest"])


def measured_trees():
    """Trädtoppar = lokala maxima i kronhöjden. Högre träd har bredare krona, alltså större sökfönster."""
    import cv2
    chm = cv2.GaussianBlur(CHM, (0, 0), 0.8)
    step = (IMG_BOX[2] - IMG_BOX[0]) * KX / CHM.shape[1]
    out = []
    taken = np.zeros(chm.shape, bool)
    for lo, hi, rad in ((13, 99, 2.7), (7, 13, 2.2), (2.6, 7, 1.7)):
        k = int(round(rad / step))
        yy, xx = np.mgrid[-k:k+1, -k:k+1]
        disk = (xx * xx + yy * yy <= k * k + 1).astype("u1")
        top = (chm >= cv2.dilate(chm, disk)) & (chm >= lo) & (chm < hi) & ~taken
        # kronhöjden är mättad på platåer: glesa ut till ett träd per fönster
        for j, i in zip(*np.nonzero(top)):
            if not taken[j, i]:
                out.append((i, j, chm[j, i]))
                taken[max(0, j-k):j+k+1, max(0, i-k):i+k+1] = True
    a = np.array(out)
    lon = IMG_BOX[0] + (a[:, 0] + .5) / CHM.shape[1] * (IMG_BOX[2] - IMG_BOX[0])
    lat = IMG_BOX[3] - (a[:, 1] + .5) / CHM.shape[0] * (IMG_BOX[3] - IMG_BOX[1])
    return np.column_stack([(lon - LON0) * KX, (lat - LAT0) * KY, a[:, 2]])


tops = measured_trees()
tops = tops[(abs(tops[:, 0]) < HX - 2) & (abs(tops[:, 1]) < HY - 2)]
tops = tops[free(tops[:, :2])]
nir, red = sample(SAT[3], tops), sample(SAT[0], tops)
in_forest = shapely.contains_xy(forest, tops[:, 0], tops[:, 1])
MODEL_H = [13.2, 12.3, 10.0, 9.6]
for (x, y, h), n, wood in zip(tops, nir, in_forest):
    # barrträd är mörka i nära infrarött på sommaren, lövträd lyser
    conifer = 1 / (1 + math.exp((n - .27) / .022)) * (1 if wood else .75)
    if rnd.random() < conifer:
        kind = 0 if rnd.random() < (.6 if h > 8 else .75) else 1
    else:
        kind = 2 if rnd.random() < .6 else 3
    if h < 4 and not wood:
        trees.append((x, y, 4, h / 2.3))
    else:
        trees.append((x, y, kind, min(2.2, h * rnd.uniform(.95, 1.08) / MODEL_H[kind])))
# kronhöjden visar bara de högsta topparna; fyll på med träden som står under och mellan dem
grid = np.stack(np.meshgrid(np.arange(-HX + 3, HX - 3, 5.2), np.arange(-HY + 3, HY - 3, 5.2)), -1).reshape(-1, 2)
grid += np.random.default_rng(3).uniform(-2.3, 2.3, grid.shape)
grid = grid[shapely.contains_xy(forest, grid[:, 0], grid[:, 1]) & free(grid)]
tall = sample(CHM, grid)
grid, tall = grid[tall > 5], tall[tall > 5]
apart = shapely.STRtree(shapely.points(tops[:, :2])).query_nearest(shapely.points(grid), return_distance=True, all_matches=False)[1] > 2.4
for (x, y), h, n in zip(grid[apart], tall[apart], sample(SAT[3], grid[apart])):
    conifer = 1 / (1 + math.exp((n - .27) / .022))
    kind = (0 if rnd.random() < .6 else 1) if rnd.random() < conifer else 2
    trees.append((x, y, kind, min(2.2, h * rnd.uniform(.6, 1.) / MODEL_H[kind])))
if len(tops):  # undervegetation och trädgårdsbuskar, som är för små för höjdmätningen
    scatter(forest, 15, (18, 5, 15, 2, 60), (0.18, 0.5))
    scatter(unary_union(by["allotment"]).difference(forest), 13, (0, 0, 0, 0, 1), (0.35, 0.7))
    houses = shapely.STRtree([b["g"] for b in buildings if b["class"] == "house"])
    scatter(unary_union([p for p in by["lot"] if len(houses.query(p, "intersects")) >= 3]).difference(forest), 14, (0, 0, 0, 0, 1), (0.35, 0.75))
scattered = len(trees)
near_top = shapely.STRtree(shapely.points(tops[:, :2]))
for r in land:
    if r["class"] == "tree" and r["g"].geom_type == "Point" and len(near_top.query(r["g"].buffer(3), "intersects")):
        continue
    if r["class"] == "tree" and r["g"].geom_type == "Point":
        tags = dict(r.get("source_tags") or [])
        kind = 3 if tags.get("genus") in ("Quercus", "Tilia") else (0 if tags.get("leaf_type") == "needleleaved" else 2)
        circ = float(tags["circumference"]) if tags.get("circumference", "").replace(".", "", 1).isdigit() else 0
        trees.append((r["g"].x, r["g"].y, kind, min(1.5, 0.95 + circ * 0.12)))
    elif r["class"] == "tree_row":
        for s in np.arange(0, r["g"].length, 9):
            q = r["g"].interpolate(s)
            trees.append((q.x, q.y, 3, 0.9))
trees = [t for t in trees if abs(t[0]) < HX - 2 and abs(t[1]) < HY - 2]
np.array([(round(x * 10), round(y * 10), k, round(s * 100)) for x, y, k, s in trees], "<i2").tofile(f"{OUT}/trees.bin")
np.round(H * 100).astype("<u2").tofile(f"{OUT}/height.bin")

# satellitbildens markfärg i låg upplösning ger torra och frodiga partier på rätt plats
Image.fromarray((np.clip(SAT[:3] * 3.2, 0, 1) ** .5 * 255).astype("u1").transpose(1, 2, 0)).save(f"{OUT}/sat.png")

# ---------------------------------------------------------------- parkerade bilar
cars = []
lanes = shapely.STRtree([g.buffer(1.5) for r, g, k in pieces if r["class"] in VEHICLE])
btight = shapely.STRtree([b["g"].buffer(0.3) for b in buildings])
for p in by["parking"]:
    m = ridge(p)
    if not m or p.area < 25:
        continue
    cx, cy, ang, hw, hl, _ = m
    v = -hw + 2.6
    row = 0
    while v <= hw - 2.4 or row == 0:
        for u in np.arange(-hl + 1.4, hl - 1.2, 2.6):
            if rnd.random() < 0.55:
                x, y = cx + u*math.cos(ang) - v*math.sin(ang), cy + u*math.sin(ang) + v*math.cos(ang)
                car = affinity.rotate(affinity.translate(box(-2.2, -.9, 2.2, .9), x, y), math.degrees(ang) + 90, origin=(x, y))
                if p.buffer(0.4).contains(car) and not len(lanes.query(car, "intersects")) and not len(btight.query(car, "intersects")):
                    cars += [round(x, 1), round(y, 1), round(ang + math.pi / 2 + (math.pi if rnd.random() < .5 else 0), 2)]
        v += 5.4 if row % 2 else 11.0
        row += 1

# ---------------------------------------------------------------- föremål och platser
props = defaultdict(list)
for r in infra:
    if r["g"].geom_type == "Point" and WORLD.buffer(-2).contains(r["g"]):
        k = {"street_lamp": "lamp", "bus_stop": "bus", "bench": "bench", "traffic_signals": "signal",
             "fire_hydrant": "hydrant", "power_tower": "pylon", "crossing": "crossing", "waste_basket": "bin",
             "post_box": "post", "artwork": "art"}.get(r["class"])
        if k:
            props[k].append([round(r["g"].x, 1), round(r["g"].y, 1)] + ([r["name"]] if r["name"] else []))
for p in by["playground"]:
    c = p.representative_point()
    props["play"].append([round(c.x, 1), round(c.y, 1)])
gates = [r["g"] for r in infra if "gate" in r["class"] or r["class"] in ("bollard", "cycle_barrier")]
gatezone = unary_union([g.buffer(1.6) for g in gates] + [g.buffer(WIDTH[r["class"]] / 2 + .4) for r, g, _ in pieces])
fences = []
for r in infra:
    if r["class"] in ("fence", "wall", "hedge", "retaining_wall"):
        g = r["g"].boundary if "Polygon" in r["g"].geom_type else r["g"]
        for l in lines(g.intersection(WORLD.buffer(-2)).difference(gatezone)):
            fences.append({"k": "wall" if "wall" in r["class"] else r["class"], "p": dm(l.simplify(0.2).coords)})
wires = [dm(l.coords) for r in infra if r["class"] == "power_line" for l in lines(r["g"].intersection(WORLD))]

named = defaultdict(list)
for r in use + land + buildings + infra + load("place"):
    if r["name"]:
        named[r["name"]].append(r["g"].intersection(WORLD).representative_point())
FIND = [  # (visningsnamn, namn i kartdata, radie)
    ("Skarpnäcks torg", "Skarpnäcks Torg", 28), ("Skarpnäcks kulturhus", "Skarpnäcks Kulturhus", 35),
    ("Skarpnäckskyrkan", "Skarpnäckskyrkan", 30), ("Skarpnäcks folkhögskola", "Skarpnäcks folkhögskola", 45),
    ("T-bana Skarpnäck", "Skarpnäck", 30), ("T-bana Bagarmossen", "Bagarmossen", 30),
    ("Skarpnäcks gård (godset)", "Skarpnäcks gård (gods)", 45), ("Skarpnäcksfältet", "Skarpnäcksfältet", 80),
    ("Skarpnäcks skatepark", "Skarpnäcks Skatepark", 35), ("Skarpnäcksparken", "Skarpnäcksparken", 45),
    ("Brandparken", "Brandparken", 40), ("Stockholm Baseboll", "Stockholm Baseboll", 60),
    ("Skarpnäcks koloniområde", "Skarpnäcks koloniområde", 80), ("Torpet Pungpinan", "Torpet Pungpinan", 30),
    ("Bergsholmstorpet", "Bergsholmstorpet", 35), ("Bagarmossens kyrka", "Bagarmossens kyrka", 35),
    ("Lagaplan", "Lagaplan", 35), ("Skarpatorpsskolan", "Skarpatorpsskolan", 60),
    ("Maria Röhls torg", "Maria Röhls Torg", 30), ("Listuddens koloniområde", "Listuddens koloniområde", 80),
]
finds = []
for title, key, rad in FIND:
    pts = named[key]
    if key in ("Skarpnäck", "Bagarmossen"):
        pts = [r["g"] for r in infra if r["class"] == "subway_station" and r["name"] == key]
    if not pts:
        sys.exit(f"Hittar inte {key!r} i kartdata")
    finds.append([title, round(pts[0].x, 1), round(pts[0].y, 1), rad])
lake = max(water_polys, key=lambda p: p.area)
shore = min((lake.exterior.interpolate(s) for s in np.arange(0, lake.length, 5)),
            key=lambda q: math.dist(q.coords[0], (0, 0)))
finds.append(["Flaten", round(shore.x, 1), round(shore.y, 1), 50])

seen, places = set(), []
for r in buildings + load("place"):
    if r["name"] and r.get("confidence", 1) > 0.85 and r["name"].lower() not in seen and len(r["name"]) < 42:
        seen.add(r["name"].lower())
        c = r["g"].representative_point()
        places.append([r["name"], round(c.x, 1), round(c.y, 1)])

torg = named["Skarpnäcks Torg"][0]
# gatlyktor: kartan har bara några; gator och gångvägar i bebyggelsen får en var 34:e meter på ena sidan
LIT = {"residential": 34, "living_street": 30, "tertiary": 34, "secondary": 38, "unclassified": 34, "pedestrian": 26, "cycleway": 36, "footway": 40}
towns = unary_union([b["g"].buffer(45) for b in buildings if b["class"] != "cottage" and b["g"].area > 60])
lamps = [tuple(p) for p in props["lamp"]]
mapped = len(lamps)
grid_l = defaultdict(list)
for p in lamps:
    grid_l[int(p[0] // 30), int(p[1] // 30)].append(p)
asphalt = unary_union([LineString([(r["p"][i] / 10, r["p"][i+1] / 10) for i in range(0, len(r["p"]), 2)]).buffer(WIDTH[r["k"]] / 2 + .3) for r in roads_out if len(r["p"]) > 3])
house_tree = shapely.STRtree([b["g"] for b in buildings])
asphalt_tree = shapely.STRtree(polys(asphalt))
for r in sorted(roads_out, key=lambda r: -WIDTH[r["k"]]):
    if r["k"] not in LIT or len(r["p"]) < 4 or r.get("g"):
        continue
    line = LineString([(r["p"][i] / 10, r["p"][i+1] / 10) for i in range(0, len(r["p"]), 2)])
    d = LIT[r["k"]] / 2 if line.length > 20 else 1e9
    while d < line.length:
        a, b = line.interpolate(d), line.interpolate(min(d + .5, line.length))
        L = math.hypot(b.x - a.x, b.y - a.y) or 1
        o = WIDTH[r["k"]] / 2 + .7
        x, y = a.x + (b.y - a.y) / L * o, a.y - (b.x - a.x) / L * o
        d += LIT[r["k"]]
        i, j = int(x // 30), int(y // 30)
        if any(math.hypot(q[0] - x, q[1] - y) < 24 for u in (-1, 0, 1) for v in (-1, 0, 1) for q in grid_l[i+u, j+v]):
            continue
        P = Point(x, y)
        if abs(x) > HX - 5 or abs(y) > HY - 5 or len(house_tree.query(P.buffer(.8), "intersects")) or len(asphalt_tree.query(P, "intersects")) or not towns.contains(P):
            continue
        lamps.append((round(x, 1), round(y, 1)))
        grid_l[i, j].append((x, y))
props["lamp"] = [list(p) for p in lamps]
print("gatlyktor", mapped, "ur kartan,", len(lamps) - mapped, "tillagda")

world = {"hx": HX, "hy": HY, "nx": NX, "ny": NY, "cell": CELL, "spawn": [round(torg.x, 1), round(torg.y, 1)],
         "geo": [LON0, LAT0, KX, KY], "sat": [round(v, 1) for v in ((IMG_BOX[0]-LON0)*KX, (IMG_BOX[1]-LAT0)*KY, (IMG_BOX[2]-LON0)*KX, (IMG_BOX[3]-LAT0)*KY)], "widths": WIDTH, "water": water_out, "roads": roads_out, "decks": decks, "areas": areas_out,
         "streams": [{"p": dm(l.coords)} for r in load("water") if "Line" in r["g"].geom_type
                     for l in lines(r["g"].intersection(WORLD))],
         "buildings": bout, "cars": cars, "props": props, "fences": fences, "wires": wires, "finds": finds, "places": places}
with open(f"{OUT}/world.json", "w") as f:
    json.dump(world, f, ensure_ascii=False, separators=(",", ":"))
print(f"{NX}x{NY} rutor, höjd {H.min():.0f}-{H.max():.0f} m, nedgrävt max {carve.max():.1f} m")
print(f"hus {len(bout)}, vägar {len(roads_out)}, broar {len(decks)}, träd {len(trees)} ({scattered} utslumpade), bilar {len(cars)//3}")
from collections import Counter
print("takfärg", Counter(b["rc"] for b in bout), "taktyp", Counter(b["t"][0] for b in bout), "trädslag", Counter(t[2] for t in trees))
print({k: len(v) for k, v in props.items()}, "staket", len(fences), "platser", len(places), "skog ha", round(forest.area / 1e4))

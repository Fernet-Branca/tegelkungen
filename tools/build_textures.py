"""Bygger public/textures/ av fotoskannade material och himlar från Poly Haven (CC0).

    python tools/build_textures.py <nedladdningsmapp>
"""
import json, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np

CACHE = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "textures")
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

# namn i spelet: (Poly Haven, "foto" = egna färger, "färgas" = grå struktur som målas i spelet)
MATERIALS = {
    "asphalt": ("asphalt_02", "färgas"), "path": ("asphalt_04", "färgas"), "grass": ("leafy_grass", "foto"),
    "forest": ("forest_leaves_02", "foto"), "needles": ("forest_leaves_04", "foto"), "gravel": ("gravel_ground_01", "färgas"),
    "pavers": ("concrete_pavement", "färgas"), "rock": ("mossy_rock", "foto"),
    "brick_red": ("red_brick", "foto"), "brick_brown": ("red_brick_03", "foto"), "brick_tan": ("factory_brick", "foto"),
    "brick_yellow": ("yellow_brick", "foto"), "plaster": ("plastered_wall_04", "färgas"), "planks": ("white_planks_clean", "färgas"),
    "concrete": ("concrete_wall_008", "färgas"), "tiles": ("clay_roof_tiles_03", "färgas"),
    "bark_pine": ("pine_bark", "foto"), "bark": ("bark_brown_02", "färgas"),
}
SKIES = {"day": "kloofendal_48d_partly_cloudy_puresky", "evening": "qwantani_sunset_puresky",
         "night": "qwantani_night_puresky", "morning": "qwantani_morning_puresky"}


def get(url, name):
    path = f"{CACHE}/{name}"
    if not os.path.exists(path):
        req = urllib.request.Request(url, headers={"User-Agent": "tegelkungen-build/1.0"})
        with urllib.request.urlopen(req, timeout=90) as r, open(path + ".del", "wb") as f:
            f.write(r.read())
        os.replace(path + ".del", path)
    return path


def files(asset):
    return json.load(open(get(f"https://api.polyhaven.com/files/{asset}", asset + ".json")))


lin = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)


def save(name, rgb, q=86):
    cv2.imwrite(f"{OUT}/{name}.webp", np.clip(rgb * 255 + .5, 0, 255).astype("u1")[..., [2, 1, 0, 3][:rgb.shape[2]]], [cv2.IMWRITE_WEBP_QUALITY, q])


def image(path, flag=cv2.IMREAD_COLOR):
    a = cv2.imread(path, flag).astype("f4")
    a = a / (65535 if a.max() > 256 else 255)
    return a[..., ::-1] if a.ndim == 3 and a.shape[2] == 3 else a


def material(item):
    name, (asset, kind) = item
    f = files(asset)
    pick = lambda *k: next(f[x] for x in k if x in f)["1k"]["jpg"]["url"]
    d = lin(image(get(pick("Diffuse", "diffuse", "Color", "coll1", "col_01", "Diffuse_a"), f"{asset}_d.jpg")))
    n = image(get(pick("nor_gl"), f"{asset}_n.jpg"))
    r = image(get(pick("Rough", "arm"), f"{asset}_r.jpg"))
    rough = r[..., 1] if "Rough" not in f else r[..., 0]
    d = cv2.resize(d, (1024, 1024), interpolation=cv2.INTER_AREA)
    if name == "bark":  # bara den mossfria delen, speglad så att den blir sömlös
        d = d.mean(2, keepdims=True).repeat(3, 2)
    if kind == "färgas":  # jämna ut stora fläckar och normera till medelvärdet 0,4
        g = d.mean(2)
        low = cv2.GaussianBlur(np.tile(g, (3, 3)), (0, 0), 160)[1024:2048, 1024:2048]
        d = np.clip((g / low * .4)[..., None].repeat(3, 2), 0, 1)
    save(name + "_d", srgb(d))
    n = cv2.resize(n, (1024, 1024), interpolation=cv2.INTER_AREA)
    save(name + "_n", np.dstack([n[..., 0], n[..., 1], cv2.resize(rough, (1024, 1024), interpolation=cv2.INTER_AREA)]), 88)
    return name, [round(float(v), 3) for v in d.reshape(-1, 3).mean(0)]


# ---------------------------------------------------------------- löv och barr
rng = np.random.default_rng(7)


def cut(asset, part):
    """Fotot med genomskinlig bakgrund (originalet är svart runt bladen)."""
    f = files(asset)["gltf"]["2k"]["gltf"]["include"]
    key = next(k for k in f if part in k and "diff" in k)
    a = image(get(f[key]["url"], f"{asset}_{part}_2k.jpg"))
    m = np.clip((a.max(2) - .07) * 14, 0, 1)
    return np.dstack([a, m])


def crop(a, x0, y0, x1, y1):
    h, w = a.shape[:2]
    c = a[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]
    ys, xs = np.nonzero(c[..., 3] > .5)
    return c[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def paste(dst, src, x, y, angle, height, light=1.0, flip=False, hue=(1, 1, 1)):
    """Lägger src med basen (mitt nederkant) i (x, y), riktad åt angle (0 = uppåt, medurs)."""
    h, w = src.shape[:2]
    s = height / h
    if flip:
        src = src[:, ::-1]
    c, k = math.cos(angle) * s, math.sin(angle) * s
    M = np.array([[c, -k, x - c * w / 2 + k * h], [k, c, y - k * w / 2 - c * h]])
    pre = src.copy()
    pre[..., :3] *= pre[..., 3:]
    o = cv2.warpAffine(pre, M, dst.shape[1::-1], flags=cv2.INTER_AREA if s < .7 else cv2.INTER_LINEAR)
    dst[..., :3] = dst[..., :3] * (1 - o[..., 3:]) + o[..., :3] * light * np.array(hue)
    dst[..., 3:] = dst[..., 3:] + o[..., 3:] * (1 - dst[..., 3:])


def foliage():
    T = 1024
    tiles = [np.zeros((T, T, 4), "f4") for _ in range(4)]
    leaf = cut("tree_small_02", "leaves")
    sprigs = [crop(leaf, .03, .03, .30, .5), crop(leaf, .03, .5, .30, .98), crop(leaf, .30, .03, .55, .40), crop(leaf, .54, .1, .84, .62)]
    for i in range(46):  # lövruska
        a, d = rng.uniform(0, 6.283), math.sqrt(rng.uniform(0, 1)) * T * .27
        paste(tiles[0], sprigs[rng.integers(4)], T / 2 + math.sin(a) * d, T / 2 - math.cos(a) * d, a + rng.uniform(-.7, .7), T * rng.uniform(.17, .25), .62 + .5 * i / 46 + rng.uniform(-.06, .06), rng.random() < .5, (rng.uniform(.95, 1.3), 1.1, .62))
    fir = cut("fir_sapling_medium", "twigs")
    big, mid, up = crop(fir, .30, .42, .64, .80), crop(fir, .63, .46, .97, .86), crop(fir, .64, .04, .95, .40)
    cv2.line(tiles[1], (0, T // 2), (int(T * .8), T // 2), (.24, .17, .11, 1), 9)
    for i in range(17):  # grangren: basen till vänster, kvistar åt båda håll
        t = 1 - i / 17
        for s in (-1, 1):
            paste(tiles[1], [big, mid, up][(i + (s > 0)) % 3], T * (.02 + t * .72), T / 2, math.pi / 2 + s * (1.02 - .55 * t), T * (.47 * (1 - t) ** .75 + .17), .75 + .35 * (1 - i / 17) + rng.uniform(-.08, .08), s > 0, (.95, 1.02, .85))
    paste(tiles[1], big, T * .66, T / 2, math.pi / 2, T * .33, 1.05)
    pine = cut("pine_sapling_medium", "twig")
    tw = crop(pine, .03, .03, .22, .45)
    for i in range(34):  # tallruska
        a, d = rng.uniform(0, 6.283), math.sqrt(rng.uniform(0, 1)) * T * .17
        paste(tiles[2], tw, T / 2 + math.sin(a) * d, T / 2 - math.cos(a) * d, a + rng.uniform(-.5, .5), T * rng.uniform(.25, .34), .7 + .5 * i / 34, rng.random() < .5, (.95, 1.08, .8))
    gr = cut("grass_medium_01", "grass_medium_01")
    tufts = [crop(gr, .04, .80, .22, 1.), crop(gr, .20, .80, .50, .94), crop(gr, .56, .80, .80, .91)]
    for i in range(60):  # grästuva längs nederkanten
        paste(tiles[3], tufts[i % 3], rng.uniform(.16, .84) * T, T * 1.0, rng.uniform(-.35, .35), T * rng.uniform(.3, .62), .8 + .35 * i / 60, rng.random() < .5)
    sheet = np.vstack([np.hstack(tiles[:2]), np.hstack(tiles[2:])])
    a = sheet[..., 3:]
    rgb = np.where(a > .02, sheet[..., :3] / np.maximum(a, .02), 0)
    # sprid ut färgen under de genomskinliga kanterna
    w, acc = a.copy(), rgb * a
    for s in (3, 9, 27, 80):
        b, bw = cv2.GaussianBlur(rgb * a, (0, 0), s), cv2.GaussianBlur(a, (0, 0), s)[..., None]
        rgb = np.where(a > .35, rgb, np.where(bw > .02, b / np.maximum(bw, 1e-3), rgb))
    save("foliage", np.dstack([np.clip(rgb, 0, 1), a]), 90)


# ---------------------------------------------------------------- himmel
def sky(item):
    name, asset = item
    f = files(asset)["hdri"]["4k"]["hdr"]["url"]
    a = cv2.imread(get(f, asset + ".hdr"), cv2.IMREAD_UNCHANGED)[..., ::-1]
    h, w = a.shape[:2]
    lum = cv2.GaussianBlur(a.mean(2), (0, 0), 4)
    j, i = np.unravel_index(lum[:h // 2].argmax(), (h // 2, w))
    top = a[: int(h * .52)]
    ring = a[int(h * .455):int(h * .485)].reshape(-1, w, 3).mean(0)
    roll = np.roll(ring, -i, 0)
    away = np.concatenate([roll[w // 4: 3 * w // 4]]).mean(0)
    scale = {"day": .62, "evening": .5, "morning": .6, "night": .05}[name] / np.median(lum[: h // 2])
    enc = np.sqrt(np.clip(top * scale / 6, 0, 1))
    save("sky_" + name, enc, 90)
    return name, {"sunU": round(i / w, 4), "sunEl": round((.5 - j / h) * 180, 1), "horizon": [round(float(v * scale), 4) for v in away],
                  "toward": [round(float(v * scale), 4) for v in roll[-w // 20:].mean(0)], "zenith": [round(float(v * scale), 4) for v in a[: h // 10].reshape(-1, 3).mean(0)]}


if __name__ == "__main__":
    with ThreadPoolExecutor(6) as ex:
        jobs = ex.map(material, MATERIALS.items()), ex.map(sky, SKIES.items())
        foliage()
        meta = {"materials": dict(jobs[0]), "skies": dict(jobs[1])}
    with open(f"{OUT}/textures.json", "w") as f:
        json.dump(meta, f, indent=1)
    print(json.dumps(meta))

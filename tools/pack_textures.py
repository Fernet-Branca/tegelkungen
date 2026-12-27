"""Packar materialen till grafikkortets eget format (BC1/BC7) med färdiga mipmaps.

Kör efter build_textures.py. Filerna laddas utan avkodning och tar en femtedel så mycket grafikminne.
mat_<d|n>_0.bin är 1024 px, _1.bin är 512 px och nedåt. Varje nivå innehåller alla lager i följd.
"""
import os, re, sys
from concurrent.futures import ThreadPoolExecutor
import cv2, etcpak, numpy as np

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "textures")
src = open(os.path.join(OUT, "..", "materials.js"), encoding="utf8").read()
NAMES = re.findall(r"(\w+): [\d.]+", src[src.index("const SIZE"):src.index("};")])


def load(name):
    a = cv2.imread(f"{OUT}/{name}.webp", cv2.IMREAD_UNCHANGED)
    a = cv2.cvtColor(a, cv2.COLOR_BGR2BGRA) if a.shape[2] == 3 else a
    return a.astype(np.float32) / 255


def lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def srgb(a): return np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)


def levels(a, color):
    """Mipmaps ner till 4 px, medelvärdade i linjärt ljus."""
    a = a.copy()
    if color: a[..., :3] = lin(a[..., :3])
    out = []
    while a.shape[0] >= 4:
        b = a.copy()
        if color: b[..., :3] = srgb(b[..., :3])
        out.append(np.ascontiguousarray((np.clip(b, 0, 1) * 255 + .5).astype(np.uint8)))
        a = cv2.resize(a, (a.shape[1] // 2, a.shape[0] // 2), interpolation=cv2.INTER_AREA)
    return out


def pack(kind):
    color = kind == "d"
    def one(n):
        r = []
        for m in levels(load(f"{n}_{kind}"), color):
            p, w, h = np.ascontiguousarray(m[..., [2, 1, 0, 3]]).tobytes(), m.shape[1], m.shape[0]  # RGBA
            r.append(etcpak.compress_bc1(p, w, h) if color else etcpak.compress_bc7(p, w, h, None))
        return r
    with ThreadPoolExecutor(4) as ex: r = list(ex.map(one, NAMES))
    for i, part in ((0, r_level(r, 0, 1)), (1, r_level(r, 1, 99))):
        open(f"{OUT}/mat_{kind}_{i}.bin", "wb").write(part)
        print(kind, i, round(len(part) / 1e6, 1), "MB")


def r_level(r, a, b): return b"".join(layer[l] for l in range(a, min(b, len(r[0]))) for layer in r)


if __name__ == "__main__":
    pack("d"); pack("n")
    f = levels(load("foliage"), True)
    open(f"{OUT}/foliage.bin", "wb").write(b"".join(etcpak.compress_bc7(np.ascontiguousarray(m[..., [2, 1, 0, 3]]).tobytes(), m.shape[1], m.shape[0], None) for m in f))
    print("foliage", f[0].shape)

"""Hämtar rådata för Skarpnäck: Overture Maps (bl.a. OpenStreetMap), höjddata,
uppmätta trädhöjder (Meta/WRI, 1 m) och satellitbilder (Sentinel-2, 10 m).

    pip install -r tools/requirements.txt
    python tools/fetch_map.py <rådatamapp>
"""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as pafs
import shapely

BBOX = (18.108, 59.2530, 18.154, 59.2785)  # väst, syd, öst, nord
RELEASE = "2026-12-16.0"
TYPES = {
    "building": "buildings", "building_part": "buildings", "segment": "transportation",
    "land_use": "base", "land": "base", "water": "base", "infrastructure": "base",
    "place": "places",
}
DEM_ZOOM = 14
IMG_BOX = (18.107, 59.2525, 18.155, 59.279)  # utsnitt för trädhöjder och satellitbilder
TREES = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/120031221.tif"
S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/33/V/XF/2026/7/S2B_33VXF_20260714_0_L2A/"


def fetch(kind, theme, out):
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    fs = pafs.S3FileSystem(anonymous=True, region="us-west-2",
                           **({"proxy_options": proxy} if proxy else {}))
    data = ds.dataset(f"overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}/",
                      filesystem=fs, format="parquet")
    w, s, e, n = BBOX
    box = ((pc.field("bbox", "xmin") < e) & (pc.field("bbox", "xmax") > w)
           & (pc.field("bbox", "ymin") < n) & (pc.field("bbox", "ymax") > s))
    rows = data.to_table(filter=box).to_pylist()
    for r in rows:
        r["geometry"] = shapely.geometry.mapping(shapely.from_wkb(r["geometry"]))
    with open(f"{out}/{kind}.json", "w") as f:
        json.dump(rows, f, default=str)
    print(kind, len(rows), flush=True)


def fetch_dem(out):
    import math
    k = 2 ** DEM_ZOOM
    tx = lambda lon: int((lon + 180) / 360 * k)
    ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * k)
    w, s, e, n = BBOX
    for x in range(tx(w), tx(e) + 1):
        for y in range(ty(n), ty(s) + 1):
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{DEM_ZOOM}/{x}/{y}.png"
            urllib.request.urlretrieve(url, f"{out}/dem_{DEM_ZOOM}_{x}_{y}.png")
            print("dem", x, y, flush=True)


def warp(url, w, h, method):
    import numpy as np
    import rasterio
    from rasterio.transform import from_bounds
    from rasterio.warp import Resampling, reproject, transform_bounds
    from rasterio.windows import from_bounds as window
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open("/vsicurl/" + url) as d:
        win = window(*transform_bounds("EPSG:4326", d.crs, *IMG_BOX), d.transform).round_offsets().round_lengths()
        out = np.zeros((h, w), "f4")
        reproject(d.read(1, window=win).astype("f4"), out, src_transform=d.window_transform(win), src_crs=d.crs,
                  dst_transform=from_bounds(*IMG_BOX, w, h), dst_crs="EPSG:4326", resampling=getattr(Resampling, method))
    return out


def fetch_images(out):
    import numpy as np
    np.save(f"{out}/chm.npy", warp(TREES, 2740, 2950, "bilinear"))
    np.save(f"{out}/s2.npy", np.stack([warp(f"{S2}B{b}.tif", 274, 295, "cubic") for b in ("04", "03", "02", "08")]) / 10000)
    print("trädhöjder och satellitbild", flush=True)


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    fetch_dem(out)
    fetch_images(out)
    with ThreadPoolExecutor(8) as ex:
        for j in [ex.submit(fetch, k, t, out) for k, t in TYPES.items()]:
            j.result()

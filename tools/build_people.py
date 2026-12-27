"""Bygger spelets människor av MakeHumans grundkropp (CC0): klär på, sänker armarna och gör två detaljnivåer.

python tools/build_people.py <makehuman/makehuman/data>
Skriver public/data/people.json och people.bin.
"""
import json, os, sys
import numpy as np
import fast_simplification
from scipy.spatial import ConvexHull
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(__file__), "..", "public", "data")
SKIN, TOP, LEGS, SHOE, HAIR, BAG, LONG, EYE = range(8)

V0, groups, g = [], {}, None
for l in open(SRC + "/3dobjs/base.obj"):
    if l.startswith("v "): V0.append([float(x) for x in l.split()[1:4]])
    elif l.startswith("g "): g = groups.setdefault(l.split()[1], [])
    elif l.startswith("f "):
        f = [int(x.split("/")[0]) - 1 for x in l.split()[1:]]
        g.append((f[0], f[1], f[2]))
        if len(f) == 4: g.append((f[0], f[2], f[3]))
V0 = np.array(V0)
tri = lambda n: np.array(groups[n])
W = json.load(open(SRC + "/rigs/default_weights.mhw"))["weights"]


def bone(n):
    """MakeHumans ben till spelets tio leder."""
    s = 0 if n.endswith(".L") else 1
    if n.startswith("upperleg"): return 1 + 2 * s
    if n.startswith(("lowerleg", "foot", "toe")): return 2 + 2 * s
    if n.startswith("upperarm"): return 5 + 2 * s
    if n.startswith(("lowerarm", "wrist", "finger", "metacarpal")): return 6 + 2 * s
    if n.startswith(("clavicle", "shoulder", "spine", "root", "pelvis", "breast")): return 0
    return 9


B = np.zeros((len(V0), 10))
hand = np.zeros(len(V0))
for n, w in W.items():
    for v, k in w:
        B[v, bone(n)] += k
        if n.startswith(("wrist", "finger", "metacarpal")): hand[v] += k
        if n.startswith("shoulder"): B[v, 0] -= k * .45; B[v, 5 if n.endswith(".L") else 7] += k * .45
B /= np.maximum(B.sum(1, keepdims=True), 1e-6)


def target(V, name, k=1):
    for l in open(f"{SRC}/targets/{name}.target"):
        if l[0] != "#" and l.strip():
            i, x, y, z = l.split()
            V[int(i)] += k * np.array([float(x), float(y), float(z)])


def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V)
    for i in range(3): np.add.at(N, F[:, i], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)


def smooth(V, F, k, keep=.5):
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]])
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(V),) * 2).tocsr(); A.data[:] = 1
    d = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]; use = np.unique(F)
    for _ in range(k):
        m = A @ V / d; V = V.copy(); V[use] = V[use] * keep + m[use] * (1 - keep)
    return V


def rot(P, at, a):
    """Vrider i frontplanet (y, z)."""
    c, s = np.cos(a), np.sin(a); q = P - at
    return at + np.stack([q[:, 0], c * q[:, 1] - s * q[:, 2], s * q[:, 1] + c * q[:, 2]], 1)


def person(sex, height):
    V = V0.copy()
    target(V, f"macrodetails/caucasian-{sex}-young"); target(V, f"macrodetails/universal-{sex}-young-averagemuscle-averageweight")
    if sex == "male": target(V, f"macrodetails/universal-male-young-averagemuscle-averageweight", 0)
    V = np.stack([V[:, 2], V[:, 1], -V[:, 0]], 1)  # framåt x, uppåt y, höger z
    body = np.unique(tri("body")); lo, hi = V[body, 1].min(), V[body, 1].max(); k = height / (hi - lo)
    V = (V - [0, lo, 0]) * k
    J = lambda n: V[np.unique(tri("joint-" + n))].mean(0)
    V[:, 0] -= J("l-upper-leg")[0]
    for s, i in (("l", -1), ("r", 1)):  # armarna ner längs sidorna, benen närmare varandra
        a, b = J(s + "-shoulder"), J(s + "-hand"); now = np.arctan2(abs(b[2] - a[2]), a[1] - b[1]); w = B[:, 5 if i < 0 else 7] + B[:, 6 if i < 0 else 8]
        for _ in range(2): V = V + (rot(V, a, i * (now - .13) / 2) - V) * np.minimum(w, 1)[:, None]
        a, b = J(s + "-upper-leg"), J(s + "-ankle"); now = np.arctan2(abs(b[2]) - abs(a[2]), a[1] - b[1]); w = B[:, 1 if i < 0 else 3] + B[:, 2 if i < 0 else 4]
        V = V + (rot(V, a, i * (now - .0)) - V) * np.minimum(w, 1)[:, None]
        e, h = J(s + "-elbow"), J(s + "-hand"); bend = np.arctan2(h[0] - e[0], e[1] - h[1]) - .12; w = np.minimum(B[:, 6 if i < 0 else 8], 1)
        c, q = np.cos(-bend), np.sin(-bend); d = V - e; V = V + (np.stack([e[0] + c * d[:, 0] - q * d[:, 1], e[1] + q * d[:, 0] + c * d[:, 1], V[:, 2]], 1) - V) * w[:, None]
    V[:, 1] -= V[body, 1].min()
    j = {n: J("r-" + m).round(4).tolist() for n, m in dict(hip="upper-leg", knee="knee", shoulder="shoulder", elbow="elbow", wrist="hand", eye="eye", ankle="ankle").items()}
    j["mouth"], j["neck"], j["head"] = (J(n).round(4).tolist() for n in ("mouth", "neck", "head"))
    crotch, waist = j["hip"][1] - .07, j["hip"][1] + .12
    bf, tf = tri("body"), tri("helper-tights")
    legW, armW, headW = B[:, 1:5].sum(1), B[:, 5:9].sum(1), B[:, 9]
    all_ = lambda F, m: F[m[F].all(1)]
    parts = []

    def add(P, F, kind, near, far):
        F = np.asarray(F)
        ids = np.unique(F); re = np.full(len(P), -1); re[ids] = np.arange(len(ids)); parts.append((P[ids], re[F], B[ids], kind, near, far))

    def cloth(F, d, sm):
        P = V + normals(V, F) * (d[:, None] if np.ndim(d) else d); return smooth(P, F, sm)

    face = (headW > .02) & ((armW < .03) | (V[:, 1] > j["neck"][1])) & (armW < .3) & (V[:, 1] > j["neck"][1] - .1)
    add(V, all_(bf, face), SKIN, 1700, 170)
    for s in (0, 1): add(V, all_(bf, (hand > .25) & (np.sign(V[:, 2]) == (-1, 1)[s])), SKIN, 330, 26)
    for s in "lr": add(V, tri(f"helper-{s}-eye"), EYE, 60, 8)
    y = V[:, 1]
    top = (y > crotch + .015) & (legW < .97) & (hand < .55) & ~((headW > .55) & (y > j["neck"][1] - .01))
    top |= (armW > .5) & (hand < .55)
    F = all_(tf, top)
    loose = .011 + .012 * np.clip((j["shoulder"][1] - .1 - y) / .35, 0, 1) * (armW < .3) + .005 * (armW > .5)
    add(cloth(F, loose, 9), F, TOP, 1050, 170)
    F = all_(tf, (y < waist) & (armW < .3) & (y > .075))
    loose = .009 + .02 * np.clip((j["knee"][1] - y) / .4, 0, 1)
    P = cloth(F, loose, 7); add(P, F, LEGS, 800, 130)
    for s in (0, 1):
        F = all_(bf, (y < .135) & (legW > .5) & (np.sign(V[:, 2]) == (-1, 1)[s]))
        P = smooth(V + normals(V, F) * .013, F, 14); P[:, 1] = np.maximum(P[:, 1], 0); P[:, 1] = np.where(P[:, 1] < .022, 0, P[:, 1]); add(P, F, SHOE, 110, 16)
        ids = np.where((y < .078) & (legW > .5) & (np.sign(V[:, 2]) == (-1, 1)[s]) & np.isin(np.arange(len(V)), F))[0] # skoform runt tårna: konvext skal
        Q = V.copy(); mid = Q[ids].mean(0); Q[ids] = mid + (Q[ids] - mid) * [1.07, 1.1, 1.13]; Q[ids, 1] = np.maximum(Q[ids, 1], 0); hull = ConvexHull(Q[ids]); T3 = hull.simplices.copy()
        a, b_, c = Q[ids][T3[:, 0]], Q[ids][T3[:, 1]], Q[ids][T3[:, 2]]; flip = np.einsum("ij,ij->i", np.cross(b_ - a, c - a), hull.equations[:, :3]) < 0; T3[flip] = T3[flip][:, ::-1]; add(Q, ids[T3], SHOE, 150, 20)
    # kort hår: hjässan utanför ansiktet
    ex, ey = j["eye"][0], j["eye"][1]; cx = j["head"][0]
    line = np.where(V[:, 0] > ex - .035, ey + .062, np.where(V[:, 0] > ex - .1, ey + .012 - .25 * (ex - .035 - V[:, 0]), ey - .075))
    F = all_(bf, (y > line) & (headW > .9) & (np.abs(V[:, 2]) < .5))
    ears = (np.abs(V[:, 2]) > .073) & (y < ey + .035)
    F = F[~ears[F].any(1)]
    add(smooth(V + normals(V, F) * .014, F, 3), F, HAIR, 420, 50)
    F = tri("helper-hair"); n = normals(V, F); keep = (y > j["neck"][1] - .1) & ~((V[:, 0] > ex - .03) & (y < ey + .05)); F2 = all_(F, keep)
    add(smooth(V + n * .004, F2, 3), F2, LONG, 520, 60)
    # ryggsäck
    u = np.linspace(0, 2 * np.pi, 13)[:-1]; ring = lambda h, a, b, x: [[x - .06 + a * np.sign(np.cos(t)) * abs(np.cos(t)) ** .6, h, b * np.sign(np.sin(t)) * abs(np.sin(t)) ** .6] for t in u]
    sy = j["shoulder"][1]; back = -.1 if sex == "male" else -.09
    P = np.array(sum([ring(sy - .46, .02, .08, back), ring(sy - .43, .075, .13, back), ring(sy - .2, .08, .14, back), ring(sy - .04, .06, .12, back), ring(sy + .0, .015, .06, back)], []))
    F = np.array([t for r in range(4) for i in range(12) for t in ((r * 12 + i, r * 12 + 12 + i, r * 12 + (i + 1) % 12), (r * 12 + (i + 1) % 12, r * 12 + 12 + i, r * 12 + 12 + (i + 1) % 12))])
    q = np.zeros((60, 10)); q[:, 0] = 1; parts.append((P, F, q, BAG, 96, 96))

    out = []
    for lod in (0, 1, 2):
        pos, nor, att, idx, o = [], [], [], [], 0
        for P, F, b, kind, near, far in parts:
            want = (near, far, max(8, far // 4))[lod]
            if lod and kind == EYE: continue
            p, f = P, F
            if lod == 2 and kind == SKIN and near < 400: continue
            if want < len(F): p, f = fast_simplification.simplify(P.astype(np.float32), F.astype(np.int32), target_count=want, agg=3)
            p, f = np.asarray(p, float), np.asarray(f)
            n0 = normals(P, F); _, near_i = cKDTree(P).query(p)
            n = normals(p, f) if lod else n0[near_i]; w = b[near_i]
            top2 = np.argsort(-w, 1)[:, :2]; a = np.take_along_axis(w, top2, 1); mix = a[:, 1] / np.maximum(a.sum(1), 1e-6)
            pos.append(p); nor.append(n); att.append(np.stack([np.full(len(p), kind), top2[:, 0], top2[:, 1], np.round(mix * 255)], 1)); idx.append(f + o); o += len(p)
        pos, nor, att, idx = np.vstack(pos), np.vstack(nor), np.vstack(att), np.vstack(idx)
        out.append(dict(pos=pos.astype("<f4"), nor=np.hstack([np.round(nor * 127), np.zeros((len(nor), 1))]).astype("i1"), att=att.astype("u1"), idx=idx.astype("<u2")))
        print(sex, lod, len(pos), "hörn", len(idx), "trianglar")
    return j, out


blob, meta = b"", {}
for sex, h in (("male", 1.79), ("female", 1.67)):
    j, lods = person(sex, h); print(j)
    meta[sex] = dict(joints=j, lods=[])
    for L in lods:
        m = dict(n=len(L["pos"]), i=L["idx"].size)
        for k in ("pos", "nor", "att", "idx"):
            m[k] = len(blob); blob += L[k].tobytes(); blob += b"\0" * (-len(blob) % 4)
        meta[sex]["lods"].append(m)
open(OUT + "/people.bin", "wb").write(blob); json.dump(meta, open(OUT + "/people.json", "w"))
print(len(blob))

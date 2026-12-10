"""Re-test every rule the sweep labelled 'localized' with fresh seeds and longer runs.
The sweep used one soup + one flip per rule, so a flip landing in a dead patch could look trapped."""
import numpy as np
from multiprocessing import Pool
import butterfly as B

L, WARM, T, SEEDS = 80, 8, 64, 3
yy, xx = np.mgrid[0:L, 0:L]
DIST = np.maximum(np.minimum(abs(yy - L // 2), L - abs(yy - L // 2)), np.minimum(abs(xx - L // 2), L - abs(xx - L // 2)))


def run(args):
    ids, seed = args
    m = len(ids); tab = B.tables(ids); ri = np.arange(m)[:, None, None]
    rng = np.random.default_rng(10_000 + seed)
    cur = (rng.random((m, L, L)) < 0.3).astype(np.uint8)
    prev = (rng.random((m, L, L)) < 0.3).astype(np.uint8)
    for _ in range(WARM):
        cur, prev = B.step(cur, prev, tab, ri)
    c2, p2 = cur.copy(), prev.copy()
    c2[:, L // 2, L // 2] ^= 1
    for _ in range(T):
        cur, prev = B.step(cur, prev, tab, ri)
        c2, p2 = B.step(c2, p2, tab, ri)
    d = (cur ^ c2) | (prev ^ p2)
    return ids, seed, np.where(d.any((1, 2)), (d * DIST).max((1, 2)), -1)


if __name__ == "__main__":
    d = np.load("butterfly.npz")
    loc_ids = d["ids"][d["radius"][:, -1] <= 3]
    jobs = [(loc_ids[i:i + 96], s) for s in range(SEEDS) for i in range(0, len(loc_ids), 96)]
    R = {}
    with Pool(8) as p:
        for ids, s, rad in p.imap_unordered(run, jobs):
            for i, r in zip(ids, rad):
                R.setdefault(int(i), [None] * SEEDS)[s] = int(r)
    rad = np.array([R[int(i)] for i in loc_ids])
    still = (rad <= 3).all(1)
    m = np.load("meanfield_m.npy")[loc_ids]
    print(f"sweep-localized rules: {len(loc_ids)}")
    print(f"still localized (radius <= 3 at t={T}) in all {SEEDS} new seeds: {still.sum()}")
    print(f"localized in some seeds only: {((rad <= 3).any(1) & ~still).sum()}   spread in all: {(rad > 3).all(1).sum()}")
    print(f"robustly localized with m<1: {(still & (m < 1)).sum()}   with m>1: {(still & (m > 1)).sum()}")
    print(f"flukes (spread in all new seeds) with m>1: {((rad > 3).all(1) & (m > 1)).sum()} of {(m > 1).sum()}")
    np.savez("recheck.npz", ids=loc_ids, rad=rad)

"""Butterfly velocity across ALL reversible second-order Life-like rules.

s[t+1] = F_rule(s[t], N8) XOR s[t-1].  For every rule (B subset of 1..8,
S subset of 0..8 -> 256*512 = 131072 rules) run a random soup, flip ONE cell,
and track how far the difference (the 'butterfly') has spread at each step.
Also record activity (how much the soup moves).  Rules are batched.
"""
import sys, numpy as np
from multiprocessing import Pool

L, WARM, T, R = 80, 8, 32, 96   # torus side, warm-up, measured steps, rules per batch
yy, xx = np.mgrid[0:L, 0:L]
DIST = np.maximum(np.minimum(abs(yy - L // 2), L - abs(yy - L // 2)), np.minimum(abs(xx - L // 2), L - abs(xx - L // 2)))


def tables(ids):
    b = ids // 512; s = ids % 512
    tab = np.zeros((len(ids), 2, 9), np.uint8)
    for k in range(9):
        if k >= 1:
            tab[:, 0, k] = (b >> (k - 1)) & 1
        tab[:, 1, k] = (s >> k) & 1
    return tab


def step(cur, prev, tab, ri):
    n = np.zeros_like(cur)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy or dx:
                n += np.roll(np.roll(cur, dy, 1), dx, 2)
    return tab[ri, cur, n] ^ prev, cur


def run(start):
    ids = np.arange(start, min(start + R, 131072))
    m = len(ids)
    tab = tables(ids)
    ri = np.repeat(np.arange(m), 1)[:, None, None]
    rng = np.random.default_rng(start)
    cur = (rng.random((m, L, L)) < 0.3).astype(np.uint8)
    prev = (rng.random((m, L, L)) < 0.3).astype(np.uint8)
    for _ in range(WARM):
        cur, prev = step(cur, prev, tab, ri)
    c2, p2 = cur.copy(), prev.copy()
    c2[:, L // 2, L // 2] ^= 1
    radius = np.zeros((m, T), np.int16)
    count = np.zeros((m, T), np.int32)
    act = np.zeros(m)
    dens = np.zeros(m)
    for t in range(T):
        cur, prev = step(cur, prev, tab, ri)
        c2, p2 = step(c2, p2, tab, ri)
        d = (cur ^ c2) | (prev ^ p2)
        count[:, t] = d.sum((1, 2))
        radius[:, t] = np.where(d.any((1, 2)), (d * DIST).max((1, 2)), -1)
        act += (cur ^ prev).mean((1, 2))
        dens += cur.mean((1, 2))
    return ids, radius, count, act / T, dens / T


if __name__ == "__main__":
    workers = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    starts = list(range(0, 131072, R))
    out = dict(ids=[], radius=[], count=[], act=[], dens=[])
    with Pool(workers) as pool:
        for k, (ids, rad, cnt, act, dens) in enumerate(pool.imap_unordered(run, starts, chunksize=2)):
            for key, v in zip(out, (ids, rad, cnt, act, dens)):
                out[key].append(v)
            if k % 100 == 0:
                print(k, "/", len(starts), flush=True)
    np.savez_compressed("butterfly.npz", **{k: np.concatenate(v) for k, v in out.items()})
    print("done")

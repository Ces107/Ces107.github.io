"""Universality test on the hexagonal grid: all 8,192 reversible second-order hex rules
(B subset of 1..6, S subset of 0..6), two soups each. Prediction fixed in advance: spread iff m = 6 q > ~1,
q = P_{c, n ~ Bin(5, rho)}[F(c, n) != F(c, n+1)]."""
import numpy as np
from math import comb
from multiprocessing import Pool

L, WARM, T, R = 64, 8, 48, 128
NB = [(0, 1), (0, -1), (1, 0), (-1, 0), (1, -1), (-1, 1)]          # axial hex neighbours
yy, xx = np.mgrid[0:L, 0:L]
dy, dx = yy - L // 2, xx - L // 2
dy = (dy + L // 2) % L - L // 2; dx = (dx + L // 2) % L - L // 2
DIST = np.maximum(np.maximum(abs(dy), abs(dx)), abs(dy + dx))     # hex distance


def tables(ids):
    b = ids // 128; s = ids % 128
    t = np.zeros((len(ids), 2, 7), np.uint8)
    for k in range(7):
        if k >= 1:
            t[:, 0, k] = (b >> (k - 1)) & 1
        t[:, 1, k] = (s >> k) & 1
    return t


def step(cur, prev, tab, ri):
    n = np.zeros_like(cur)
    for a, b in NB:
        n += np.roll(np.roll(cur, a, 1), b, 2)
    return tab[ri, cur, n] ^ prev, cur


def run(args):
    start, seed = args
    ids = np.arange(start, min(start + R, 8192)); m = len(ids)
    tab = tables(ids); ri = np.arange(m)[:, None, None]
    rng = np.random.default_rng(seed * 100000 + start)
    cur = (rng.random((m, L, L)) < .3).astype(np.uint8); prev = (rng.random((m, L, L)) < .3).astype(np.uint8)
    for _ in range(WARM):
        cur, prev = step(cur, prev, tab, ri)
    c2, p2 = cur.copy(), prev.copy(); c2[:, L // 2, L // 2] ^= 1
    dens = np.zeros(m); act = np.zeros(m)
    for _ in range(T):
        cur, prev = step(cur, prev, tab, ri); c2, p2 = step(c2, p2, tab, ri)
        dens += cur.mean((1, 2)); act += (cur ^ prev).mean((1, 2))
    d = (cur ^ c2) | (prev ^ p2)
    return ids, seed, np.where(d.any((1, 2)), (d * DIST).max((1, 2)), -1), dens / T, act / T


def m_of(ids, rho):
    t = tables(ids).astype(float)
    diff = (t[:, :, :6] != t[:, :, 1:]).astype(float)
    pn = np.stack([comb(5, n) * rho ** n * (1 - rho) ** (5 - n) for n in range(6)], 1)
    return 6 * ((1 - rho) * (diff[:, 0] * pn).sum(1) + rho * (diff[:, 1] * pn).sum(1))


if __name__ == "__main__":
    jobs = [(s, k) for k in range(2) for s in range(0, 8192, R)]
    rad = np.zeros((8192, 2)); dens = np.zeros((8192, 2)); act = np.zeros((8192, 2))
    with Pool(8) as p:
        for ids, k, r, de, ac in p.imap_unordered(run, jobs):
            rad[ids, k] = r; dens[ids, k] = de; act[ids, k] = ac
    ids = np.arange(8192)
    A = (act.mean(1) > 0.05) & (ids >= 128)
    m = m_of(ids, dens.mean(1))
    spread = (rad > 6).all(1); trapped = (rad <= 3).all(1)
    print(f"hex rules: 8192, active: {A.sum()}, spread in both soups: {(spread & A).sum()}, trapped in both: {(trapped & A).sum()}")
    for lo, hi in [(0, .5), (.5, .75), (.75, 1), (1, 1.25), (1.25, 1.5), (1.5, 2), (2, 3), (3, 7)]:
        k = A & (m >= lo) & (m < hi)
        if k.sum():
            print(f"  m in [{lo:.2f},{hi:.2f}): {k.sum():5d} rules   spread {spread[k].mean():6.1%}   trapped {trapped[k].mean():6.1%}")
    T_ = A & trapped
    print(f"trapped (both soups) with m < 1: {(T_ & (m < 1)).sum()} of {T_.sum()} = {(T_ & (m < 1)).sum() / max(1, T_.sum()):.0%};"
          f"  share of all active rules with m < 1: {(A & (m < 1)).mean() / A.mean():.1%}")
    np.savez("hex.npz", rad=rad, dens=dens, act=act, m=m)

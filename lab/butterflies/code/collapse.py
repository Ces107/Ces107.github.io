"""Data collapse test: vary soup density per rule; if the branching ratio m(rho) is the control parameter,
spread probability vs m is the same curve for every rule (and its crossover sits at one m_c)."""
import numpy as np
from math import comb
from multiprocessing import Pool
import butterfly as B

L, WARM, T, SEEDS = 64, 8, 48, 6
RHOS = [0.04, 0.08, 0.12, 0.18, 0.25, 0.35, 0.5, 0.65]
yy, xx = np.mgrid[0:L, 0:L]
DIST = np.maximum(np.minimum(abs(yy - L // 2), L - abs(yy - L // 2)), np.minimum(abs(xx - L // 2), L - abs(xx - L // 2)))


def m_of(ids, rho):
    tab = B.tables(ids).astype(float)
    diff = (tab[:, :, :8] != tab[:, :, 1:]).astype(float)
    pn = np.array([comb(7, n) * rho ** n * (1 - rho) ** (7 - n) for n in range(8)])[None, :]
    return 8 * ((1 - rho) * (diff[:, 0] * pn).sum(1) + rho * (diff[:, 1] * pn).sum(1))


def run(args):
    ids, rho0, seed = args
    m = len(ids); tab = B.tables(ids); ri = np.arange(m)[:, None, None]
    rng = np.random.default_rng(seed * 1000 + int(rho0 * 100))
    cur = (rng.random((m, L, L)) < rho0).astype(np.uint8)
    prev = (rng.random((m, L, L)) < rho0).astype(np.uint8)
    for _ in range(WARM):
        cur, prev = B.step(cur, prev, tab, ri)
    c2, p2 = cur.copy(), prev.copy(); c2[:, L // 2, L // 2] ^= 1
    dens = np.zeros(m)
    for _ in range(T):
        cur, prev = B.step(cur, prev, tab, ri); c2, p2 = B.step(c2, p2, tab, ri)
        dens += cur.mean((1, 2))
    d = (cur ^ c2) | (prev ^ p2)
    rad = np.where(d.any((1, 2)), (d * DIST).max((1, 2)), -1)
    dens /= T
    return ids, rho0, seed, dens, rad


if __name__ == "__main__":
    rng = np.random.default_rng(7)
    allids = np.arange(512, 131072)                       # B non-empty
    m03 = m_of(allids, 0.3)
    pool_ids = allids[(m03 > 0.3) & (m03 < 3)]
    ids = np.sort(rng.choice(pool_ids, 64, replace=False))
    jobs = [(ids, r, s) for r in RHOS for s in range(SEEDS)]
    M, S, R = [], [], []
    with Pool(8) as p:
        for i, r0, s, dens, rad in p.imap_unordered(run, jobs):
            for k in range(len(i)):
                if dens[k] < 0.01:        # soup died: nothing to carry damage, skip
                    continue
                M.append(m_of(i[k:k + 1], dens[k])[0]); S.append(rad[k] > 8); R.append(int(i[k]))
    M, S, R = np.array(M), np.array(S), np.array(R)
    print(f"{len(M)} runs over {len(np.unique(R))} rules")
    for lo, hi in [(0, .25), (.25, .5), (.5, .75), (.75, 1), (1, 1.25), (1.25, 1.5), (1.5, 2), (2, 3), (3, 9)]:
        k = (M >= lo) & (M < hi)
        if k.sum():
            print(f"  m in [{lo:.2f},{hi:.2f}): {k.sum():5d} runs   spread {S[k].mean():6.1%}")
    # per-rule crossover: smallest m at which the rule spreads in >= half its runs at that density
    cross = []
    for r in np.unique(R):
        k = R == r
        mm, ss = M[k], S[k]
        order = np.argsort(mm)
        lo_trap = mm[order][~ss[order]]
        hi_spread = mm[order][ss[order]]
        if len(lo_trap) and len(hi_spread):
            cross.append((lo_trap.max(), hi_spread.min()))
    if cross:
        c = np.array(cross)
        print(f"rules that switch with density: {len(c)}; median last-trapped m {np.median(c[:,0]):.2f}, "
              f"median first-spread m {np.median(c[:,1]):.2f}")
    np.savez("collapse.npz", M=M, S=S, R=R)

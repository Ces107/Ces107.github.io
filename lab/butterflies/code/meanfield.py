"""Mean-field branching theory of the butterfly, tested on the 131,072-rule sweep.

One damaged cell changes the neighbour count of each of its 8 neighbours by 1. Neighbour j's next state changes
iff F(c_j, n_j) != F(c_j, n_j +- 1). With cells i.i.d. Bernoulli(rho) (rho = the rule's measured soup density):
    q(rho) = P_{c, n ~ Bin(7, rho)} [ F(c, n) != F(c, n+1) ]       (the damaged cell itself is the 8th neighbour)
Branching ratio m = 8 q. Prediction: damage spreads (v > 0) iff m > 1; and v grows with m.
No simulation inside: q is computed exactly from the rule table and one number (density).
"""
import numpy as np
from math import comb

d = np.load("butterfly.npz")
ids, rad, act, dens = d["ids"], d["radius"].astype(float), d["act"], d["dens"]
T = rad.shape[1]; h = T // 2
v = (rad[:, -1] - rad[:, h - 1]) / h

b = ids // 512; s = ids % 512
F = np.zeros((len(ids), 2, 9), np.uint8)
for k in range(9):
    if k >= 1:
        F[:, 0, k] = (b >> (k - 1)) & 1
    F[:, 1, k] = (s >> k) & 1
diff = (F[:, :, :8] != F[:, :, 1:]).astype(float)          # [rule, c, n] for n = 0..7: F(c,n) != F(c,n+1)
r = dens[:, None]
pn = np.stack([comb(7, n) * r[:, 0] ** n * (1 - r[:, 0]) ** (7 - n) for n in range(8)], 1)   # [rule, n]
q = (1 - dens) * (diff[:, 0, :] * pn).sum(1) + dens * (diff[:, 1, :] * pn).sum(1)
m = 8 * q

A = act > 0.05
print(f"active rules {A.sum()}")
print("branching ratio m = 8q   rules   share v>0.05   median v")
for lo, hi in [(0, .25), (.25, .5), (.5, .75), (.75, 1), (1, 1.25), (1.25, 1.5), (1.5, 2), (2, 3), (3, 5), (5, 9)]:
    k = A & (m >= lo) & (m < hi)
    if k.sum():
        print(f"  [{lo:4.2f},{hi:4.2f})        {k.sum():6d}   {np.mean(v[k] > .05):6.1%}        {np.median(v[k]):.2f}")
spread = v > .05
pred = m > 1
acc = np.mean(spread[A] == pred[A])
print(f"\nrule 'spreads iff m > 1': accuracy {acc:.1%} on active rules")
best = max(((np.mean(spread[A] == (m[A] > t)), t) for t in np.arange(.2, 3, .05)))
print(f"best single threshold m* = {best[1]:.2f} -> accuracy {best[0]:.1%}")
print(f"Spearman-ish: corr(rank m, rank v) = {np.corrcoef(np.argsort(np.argsort(m[A])), np.argsort(np.argsort(v[A])))[0,1]:.3f}")
# the misfits: spread although m small, trapped although m large
mis_hi = A & (m > 1.5) & ~spread
mis_lo = A & (m < 0.7) & spread
print(f"trapped despite m > 1.5: {mis_hi.sum()}   spreading despite m < 0.7: {mis_lo.sum()}")
np.save("meanfield_m.npy", m)

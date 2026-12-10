"""Figure for the branching law: share of universes whose butterfly spreads vs m (square + hex),
and the within-rule density sweeps collapsing onto the same curve. Reads butterfly.npz, meanfield_m.npy,
recheck.npz, hex.npz, collapse.npz. Writes fig_branching.png (and .svg)."""
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.ticker

INK, DIM, RED, SQ, HX = "#1e1b24", "#7a7584", "#c41e3a", "#2f4b7c", "#b5651d"
plt.rcParams.update({"font.family": "serif", "font.serif": ["Georgia", "DejaVu Serif"], "font.size": 10.5,
                     "axes.edgecolor": DIM, "axes.labelcolor": INK, "xtick.color": DIM, "ytick.color": DIM,
                     "axes.spines.top": False, "axes.spines.right": False, "axes.facecolor": "#fbfaf6"})
edges = np.array([0, .25, .5, .75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 9])
mid = np.sqrt(np.maximum(edges[:-1], .12) * edges[1:])


def curve(m, spread, active):
    sh, n = [], []
    for lo, hi in zip(edges[:-1], edges[1:]):
        k = active & (m >= lo) & (m < hi)
        n.append(k.sum()); sh.append(spread[k].mean() if k.sum() else np.nan)
    return np.array(sh), np.array(n)


d = np.load("butterfly.npz"); rad = d["radius"].astype(float); act = d["act"]; ids = d["ids"]
v = (rad[:, -1] - rad[:, 15]) / 16
m_sq = np.load("meanfield_m.npy")
A_sq = (act > .05) & (ids >= 512)
sq, nsq = curve(m_sq, v > .05, A_sq)
h = np.load("hex.npz"); hid = np.arange(8192)
A_hx = (h["act"].mean(1) > .05) & (hid >= 128)
hx, nhx = curve(h["m"], (h["rad"] > 6).all(1), A_hx)

fig, (a, b) = plt.subplots(1, 2, figsize=(10, 4.1), gridspec_kw={"wspace": .28})
for ax in (a, b):
    ax.axvline(1, color=RED, lw=1, ls=(0, (3, 3)))
    ax.set_xscale("log"); ax.set_xlim(.12, 9); ax.set_ylim(-.03, 1.03)
    ax.xaxis.set_minor_locator(matplotlib.ticker.NullLocator())
    ax.set_xticks([.25, .5, 1, 2, 4, 8]); ax.set_xticklabels(["¼", "½", "1", "2", "4", "8"])
    ax.set_xlabel("branching ratio m  (log scale)")
a.plot(mid, sq, "-o", color=SQ, ms=4, lw=1.6, label=f"square grid, k = 8  ({A_sq.sum():,} universes)")
a.plot(mid, hx, "-s", color=HX, ms=4, lw=1.6, label=f"hexagonal grid, k = 6  ({A_hx.sum():,})")
a.set_ylabel("share of universes where one flipped cell spreads")
a.legend(frameon=False, loc="lower right", fontsize=9)
a.set_title("Every reversible Life-like universe", loc="left", fontsize=11.5, color=INK)
a.text(1.06, .55, "m = 1", color=RED, fontsize=9)
a.text(.13, .97, "m = k · P(one neighbour flip\nchanges the rule's output)", color=DIM, fontsize=8.5, va="top")

c = np.load("collapse.npz"); M, S, R = c["M"], c["S"].astype(float), c["R"]
switch = [r for r in np.unique(R) if 0 < S[R == r].mean() < 1]
for r in switch:
    k = R == r; o = np.argsort(M[k]); mm, ss = M[k][o], S[k][o]
    w = 6
    if len(mm) >= w:
        b.plot(np.convolve(mm, np.ones(w) / w, "valid"), np.convolve(ss, np.ones(w) / w, "valid"), color=SQ, alpha=.35, lw=1)
b.plot(mid, sq, color=INK, lw=2.2, label="all square universes (left)")
b.set_title(f"Inside single universes: density varied 0.04–0.65", loc="left", fontsize=11.5, color=INK)
b.set_ylabel("share of soups where it spreads")
b.legend(frameon=False, loc="lower right", fontsize=9)
b.text(.13, .62, f"{len(switch)} universes that switch\n(thin lines, 6 soups × 8 densities)", color=DIM, fontsize=8.5, va="top")
fig.savefig("fig_branching.png", dpi=170, bbox_inches="tight", facecolor="#fbfaf6")
fig.savefig("fig_branching.svg", bbox_inches="tight", facecolor="#fbfaf6")
print("bins", list(zip(np.round(mid, 2), np.round(sq, 3), nsq)))
print("hex ", list(zip(np.round(mid, 2), np.round(hx, 3), nhx)))

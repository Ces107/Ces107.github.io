# Butterflies in reversible Life-like universes

Second-order reversible cellular automata: `s[t+1] = F(s[t], neighbours) XOR s[t-1]`, with `F` any
Life-like birth/survival rule. Every such universe is exactly reversible, so a perturbation can never heal.
Flip one cell in a random soup and ask: does the difference spread, and how fast?

![branching law](fig_branching.png)

## Result

One number computed from the rule table and the soup density, with no simulation, predicts whether the
perturbation spreads:

    m = k · P[ F(c, n) ≠ F(c, n+1) ],   c ~ Bernoulli(ρ),  n ~ Binomial(k-1, ρ)

`k` is the number of neighbours (8 on the square grid, 6 on the hexagonal grid) and `ρ` is the measured density.

| m | square grid: share spreading | hex grid: share spreading |
|---|---|---|
| < 0.25 | 7% (133 universes) | 0% (24) |
| 0.25–0.5 | 27% (253) | 2% (54) |
| 0.5–0.75 | 51% (421) | 34% (86) |
| 0.75–1 | 66% (751) | 39% (102) |
| 1–1.25 | 83% (1,036) | 78% (239) |
| 1.25–1.5 | 94% (1,481) | 87% (185) |
| 1.5–2 | 98% (5,110) | 96% (795) |
| 2–3 | 99.8% (22,066) | 99.8% (2,560) |
| ≥ 3 | 100% (99,309) | 100% (4,019) |

- **Trapped universes are the subcritical ones.** 437 active square-grid universes keep the damage within
  radius 3 in four independent soups. 93% of them have m < 1, against 1.3% of all rules. On the hex grid,
  88% of trapped universes have m < 1, against 3.3% of active hex rules.
- **Same curve inside a single universe.** 64 universes near the threshold were run at 8 soup densities
  (0.04–0.65), 6 soups each. The 26 that switch between trapped and spreading do so at m ≈ 1.2–1.4 here; an independent
  rerun on 192 rules put the switch lower, median m ≈ 0.9 (IQR 0.77–1.15). Either way the switch inside one
  universe is sharper than the curve across universes (right panel).
- **Universality was a fixed prediction.** The hex criterion `m = 6q` was written before the hex sweep ran.

## Independent check (10 Dec 2026)

A separate verifier wrote its own simulator from the spec alone (`verify2/VERDICT.md`, 96×96 tori, 96 steps,
three soups, densities 0.15 / 0.3 / 0.5, both grids):

- **Holds:** robust trappers are subcritical in every setting: 74–95% have m < 1 against base rates of 0.7–3.8%
  (enrichment 22–120×); rule-level AUC 0.998 (square), 0.994 (hex).
- **Holds, shifted:** spread rises with m on both grids, but the 50% point moves with starting density
  (m ≈ 0.55 at d = 0.3, ≈ 0.9–1.0 at d = 0.15 and 0.5). The table above is for one density only.
- **Weaker:** within single universes the switch is at median m ≈ 0.9, not 1.2–1.4.
- **Not claimed, and false:** m < 1 does not imply trapping. Only 19% of square m < 1 rules trap robustly.
- **Caveat 1, density:** at d = 0.3 the measured soup density alone predicts spreading almost as well as m
  (AUC 0.984 against 0.985), and at d = 0.15 it does better. m earns its place where density says nothing:
  at d = 0.5 every soup relaxes to ρ ≈ 0.5 and density is useless (AUC 0.54) while m still scores 0.998;
  inside the 0.3 < ρ < 0.4 band m reaches 0.95.
- **Caveat 2, what trapping is:** most trapped square rules are near-frozen. In 9 of 21 the rule fires in
  under 3% of cells and the soup blinks with period 2; in 12 of 21 the damage never moves at all.
- Adding the cell's own sensitivity to m does not help (AUC 0.9852 → 0.9857).

## What is not new

This is the annealed approximation of Derrida and Pomeau (1986) for random Boolean networks, where order
gives way to chaos at average sensitivity 1. What this work adds: the criterion also governs exactly
reversible universes, where damage cannot die, and it identifies which of them trap a perturbation.

## Limits and corrections

- The first sweep used one soup and one flip per rule. It reported 1,142 trapped universes. A flip that lands
  in a dead patch of soup looks trapped for a while, so trapped counts here require four independent soups.
- "Trapped" means radius ≤ 3 after 64 steps. The flagship trapped rule B1234578/S still creeps outward,
  reaching radius 10–15 by step 96. Localization here is slow spreading or long trapping, not proven to last forever.
- Mean-field ignores correlations. About 7% of robustly trapped square universes have m > 1, and some m < 1 universes spread.
- Grids are small tori (64–96 cells) and runs are short (32–96 steps).

## Reproduce

Python 3 with numpy (and matplotlib for the figure). Times are from an 8-core laptop.

    python butterfly.py 8   # all 131,072 square-grid rules, one soup each → butterfly.npz (minutes)
    python meanfield.py     # m for every rule, test against the sweep → meanfield_m.npy (seconds)
    python recheck.py       # re-run the rules marked trapped with 3 more soups → recheck.npz (~1 min)
    python collapse.py      # 64 rules × 8 densities × 6 soups → collapse.npz (seconds)
    python hex.py           # all 8,192 hex rules, two soups each → hex.npz (~30 s)
    python figure.py        # fig_branching.png / .svg

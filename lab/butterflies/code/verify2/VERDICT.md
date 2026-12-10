# Independent verification of the revca branching claim (verify2)

Verifier wrote its own simulator (`sim.py`, `sweep.py`) from the spec only, before opening any other .py in revca.
Date 2026-12-10, 10:02-10:31 local. numpy 2.4.4, 8 worker processes.

## Settings (all runs)

- Second-order rule `s[t+1] = F(s[t], n) XOR s[t-1]` on a torus. Square: Moore k=8. Hex: axial, k=6.
- Rule space: B a non-empty subset of {1..k}, S any subset of {0..k}. Square 255x512 = 130,560 rules, hex 63x128 = 8,064 rules.
- Two independent random layers at density d (0.3 unless stated), 8 warm-up steps, flip the centre cell of s[t] in a copy.
- Damage = cells that differ in s[t] or s[t-1]. Radius = Chebyshev distance (square) or hex distance from the flip.
- Spread = radius > 3 at step 64 (the claim's definition). Robust trap = radius <= 3 at step 64 in every soup (3 soups here, 4 in the claim).
- rho = mean density of s over the 96 measured steps, per soup. m computed exactly as in the README, with n ~ Binomial(k-1, rho).
- Every rule counted as "active" by a frac-cells-changing > 1 % test; that test excludes nothing (see the frozen-rule caveat below).

| run | rules | L | T | d | soups | wall time |
|---|---|---|---|---|---|---|
| sq96 | 8,192 uniform random | 96 | 96 | 0.30 | 3 | 510 s |
| hex96 | all 8,064 | 96 | 96 | 0.30 | 3 | 397 s |
| sq_d015 | 2,048 uniform | 96 | 96 | 0.15 | 3 | 121 s |
| sq_d050 | 2,048 uniform | 96 | 96 | 0.50 | 3 | 107 s |
| collapse | 192 rules with 0.5 < m < 2 from sq96, 8 densities 0.04-0.65 x 6 soups | 96 | 64 | var | 6 | 94 s |
| sq128 | 2,048 uniform | 128 | 128 | 0.30 | 3 | 263 s |

Sanity (a): B3/S23 spreads (radius 48 = half the torus by step 64 in 3/3 soups, m = 3.3). B1234578/S (m = 0.57):
radius 2-5 at step 96 in 2 soups, but 20 at step 64 and 29 at step 96 in the third. The README says the same thing:
it creeps outward.

## Claim 1: spread share rises with m. HOLDS (the transition sits a bit lower than the README says, and it moves with density)

Share of (rule, soup) runs that spread, by m (n in brackets):

| m | README sq | sq96 d=0.3 | sq d=0.15 | sq d=0.5 | README hex | hex96 |
|---|---|---|---|---|---|---|
| < 0.25 | 7% | 9.5% (21) | 0% (36) | 0% (3) | 0% | 1.4% (72) |
| 0.25-0.5 | 27% | 36% (50) | 17% (48) | 0% (11) | 2% | 21% (162) |
| 0.5-0.75 | 51% | 59% (83) | 40% (75) | 27% (11) | 34% | 63% (247) |
| 0.75-1 | 66% | 80% (132) | 48% (81) | 55% (20) | 39% | 70.5% (325) |
| 1-1.25 | 83% | 89% (220) | 63% (82) | 83% (60) | 78% | 89% (721) |
| 1.25-1.5 | 94% | 95.5% (288) | 75.5% (110) | 98% (48) | 87% | 95% (517) |
| 1.5-2 | 98% | 98.2% (1034) | 92% (196) | 99.5% (197) | 96% | 98.5% (2399) |
| 2-3 | 99.8% | 99.9% (4073) | 99.6% (968) | 100% (1054) | 99.8% | 99.8% (7658) |
| >= 3 | 100% | 100% (18675) | 99.9% (4548) | 100% (4740) | 100% | 100% (12091) |

- The rise from about 0-10 % to 100 % reproduces on both grids.
- At d=0.3 the 50 % point sits at m ~ 0.55 on both grids. The README puts it at 0.6-1.2. My hex shares in the 0.25-1 range are well above the README's (63 % against 34 % in 0.5-0.75).
- At L=128 and T=128 (2,048 rules) the shares were 0 / 20 / 62 / 73 / 96 / 97 / 99 / 99.8 / 100 %. Reading the radius at step 128 gave the same. So the larger torus and longer run do not change the picture.
- The curve moves with the starting density: the 50 % point is m ~ 0.55 at d=0.3 and ~0.9-1.0 at d=0.15 and d=0.5. So the README table does not carry over unchanged to other starting densities.
- With radius > 8 as the threshold the shares drop (sq 0 / 26 / 43 / 68 / 82 / 92 / 98 %), and the 50 % point moves to m ~ 0.8. Reading at step 96, or counting damage in s[t] only, changes nothing material.

## Claim 2: robust trappers are subcritical. HOLDS (square somewhat weaker; the converse is false)

| setting | robust trapped | of which m < 1 | base rate m < 1 | enrichment |
|---|---|---|---|---|
| README square | 437 | 93% | 1.3% | ~70x |
| sq96, r<=3 @64 | 21 | 85.7% | 1.17% | 73x |
| sq96, r<=8 @64 | 43 | 86.0% | 1.17% | 73x |
| sq96, r<=3 @96 | 23 | 87.0% | 1.17% | 74x |
| sq96, s[t]-only damage | 24 | 87.5% | 1.17% | 75x |
| sq d=0.15 | 46 | 84.8% | 3.81% | 22x |
| sq d=0.15, rules with F firing in > 5 % of cells | 23 | 73.9% | 2.62% | 28x |
| sq d=0.5 | 8 | 87.5% | 0.73% | 120x |
| sq128, L=128, r<=3 @128 | 6 | 100% | 1.17% | 85x |
| README hex | ? | 88% | 3.3% | ~27x |
| hex96, r<=3 @64 | 80 | 95.0% | 3.34% | 28x |
| hex96, r<=8 @64 | 151 | 88.7% | 3.34% | 27x |

- The enrichment never collapsed in any setting I tried. The lowest share was 74 %, against a 2.6 % base rate.
- Rule-level AUC for "trapped" against -m: 0.998 (square) and 0.994 (hex).
- The converse does not hold, and the README does not claim it. Only 19 % of square m < 1 rules (18 of 96) are robust trappers, and 81 % spread in at least one soup. Hex: 28 % and 72 %.
- Caveat on what "trapped" is. The trapped square rules are mostly near-frozen:
  - F fires in fewer than 3 % of cells per step in 9 of the 21. There the soup just blinks with period 2 (s[t+1] ~ s[t-1]).
  - The damage radius is still exactly 0 at step 96 in 12 of the 21. Examples: B8/S78, B78/S68, B68/S8.
  - Their measured rho stays near the starting 0.3. Almost every other rule relaxes to rho ~ 0.5.
  - Per-rule list: `an_trapped_sq96.txt`, F firing rates: `an_fact_sq96.txt`.

## Claim 3: inside one universe the switch is at m ~ 1.2-1.4. WEAKER (my switch is lower and broader)

- 192 random square rules with 0.5 < m < 2 from sq96, 8 starting densities (0.04-0.65), 6 soups each, L=96, T=64.
- 78 of the 192 switch from trapped to spreading as density moves m upward.
- Interpolated 50 % switch point: median m = 0.91, IQR 0.77-1.15, range 0.26-1.84. A first 48-rule run gave median 1.10, IQR 0.71-1.17.
- So the switch sits near m ~ 1, not at 1.2-1.4.
- The rest of the claim holds:
  - 98 % of rules are close to monotone in m.
  - Pooled within-rule spread is 3 % at m 0.25-0.5, 38 % at 0.5-0.75, 70 % at 0.75-1, 89 % at 1-1.25 and 98 % at 1.25-1.5. That is sharper than the across-universe curve.
- My rule selection (random draw from 0.5 < m < 2) may differ from the README's "64 near the threshold", which may explain part of the shift.

## (e) The formula itself

- Binomial(k-1) is right. A flipped neighbour moves the target's count between n and n+1, where n counts the other k-1 neighbours. That holds in both directions (0->1 and 1->0). So the per-neighbour sensitivity is P[F(c,n) != F(c,n+1)], with n ~ Bin(k-1, rho), and k neighbours give m.
- Adding the own-cell sensitivity q_self = P[F(0,n) != F(1,n)], n ~ Bin(k, rho), does not help:
  - Instance AUC: m 0.9852 against m+q_self 0.9857 (sq96); 0.9719 against 0.9726 (hex).
  - q_self alone: 0.64 (sq) and 0.65 (hex).
  - Within m < 1 rules, q_self separates trapped from spreading at AUC 0.62, against 0.90 for m.
  - There is no clear better single predictor built from the rule table.
- The most damaging finding is that measured density alone predicts almost as well as m:
  - Instance AUC for spread: 0.9839 for rho against 0.9852 for m (sq96); 0.9684 against 0.9719 (hex); 0.9921 against 0.9788 at d=0.15, where rho is better.
  - A rho cut set at the same base rate as m < 1 captures 71 % (sq96), 80 % (hex) and 87 % (d=0.15) of the trappers. m captures 86 %, 95 % and 85 %.
  - So at d=0.15 rho beats m, and at d=0.3 the gain over rho is small.
- m still carries information beyond density:
  - At d=0.5 every rule's rho is ~0.5, so rho is useless (AUC 0.54). m still predicts spread with AUC 0.998, and 87.5 % of trappers have m < 1 against a 0.73 % base rate.
  - Inside the 0.3 < rho < 0.4 stratum, m reaches AUC 0.95 (sq) and 0.91 (hex).

## Files

sim.py, sweep.py, analyze.py, alt.py, rhocheck.py, factcheck.py, facttrap.py, collapse2.py; outputs an_*.txt, *.npz.

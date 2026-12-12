# Mission playtest and tuning (m01-m29)

Harness: `scripts/frontier/mission-fly.mjs`. It flies the real contracts from the hub code (`SZF.econ.contract`) in the real Space-Z engine (`/games/dodge/?mission=...`), headless, on a synthetic clock, through real key events (arrows, R double tap, F). Counters are never written.

## Pilots

| pilot | behaviour |
|---|---|
| ideal | cannot die (hearts refilled, time anchor stubbed), goal-seeking. Upper bound: tells whether the goal fits inside capMs |
| plain | honest dodging with 140-300 ms reaction and 10% missed decisions, no graze or dust chasing, taps SAT only if the goal needs links. A competent casual: first-try odds are still overestimated |
| seek | honest dodging with 70-160 ms reaction, chases graze and dust, always taps SAT |

Seeds: the contract seed plus `7919*k`. Saves: `fresh` (nothing owned) and `late` (every tech, sector 5 open).

## Re-run

```
node scripts/frontier/mission-fly.mjs --save fresh --seeds 5 --json out.json > out.log   # full sweep, about 25 min
node scripts/frontier/mission-fly.mjs --ids m21,m25 --seeds 5                            # a few missions
node scripts/frontier/mission-fly.mjs --save late --seeds 2 --pilots plain,seek          # late-game save
node scripts/frontier/mission-fly.mjs --from out.json [--md]                             # summarise a saved run
```

Flags: `--ids`, `--seeds`, `--pilots ideal,plain,seek`, `--save fresh,late`, `--port`, `--lang`, `--dbg`, `--quiet`. One Edge at a time, blocked network, temp profile removed at exit.

## Final table (fresh save, 5 seeds; goal time = ideal pilot max)

| id | goal | capMs | ideal win / spare | plain win | seek win | star 3 |
|---|---|---|---|---|---|---|
| m01 | lk1 | 66000 | 5/5, goal at 29.5 s (before 2026-12-12; the first window now opens at 6.5 s, see below) | 5/5 | 5/5 | graze 16: ideal and seek, plain 2/5 |
| m02 | gz4 | 60000 | 5/5, 11 s | 5/5 | 5/5 | graze 24: seek, plain 0/5 |
| m03 | gz8 | 66000 | 5/5, 20 s | 5/5 | 5/5 | graze 36: seek |
| m04 | pr .55 | 66000 | 5/5 (survive) | 4/5 | 5/5 | fuel .70: plain only (low fuel use) |
| m05 | cb5 | 62000 | 5/5, 12 s | 4/5 | 5/5 | combo 16: ideal, seek |
| m06 | lk2+gz4 | 66000 | 5/5, 29 s | 4/5 | 5/5 | 0 hits: ideal 4/5, seek 4/5 |
| m07 | gz8+cb6 | 70000 | 5/5, 16 s | 5/5 | 5/5 | 3/5, 4/5 |
| m08 | ir | 60000 | 5/5 | 5/5 | 5/5 | combo 20: seek |
| m09 | fv2 | 95000 | 5/5, 65 s | 3/5 | 5/5 | fever 4: 2/5 |
| m10 | gz12 | 75000 | 5/5, 22 s | 5/5 | 5/5 | graze 44: seek |
| m11 | boss canyon | 88000 | 5/5, ends 64.9 s | 5/5 | 5/5 | 1 hit or less: 5/5 |
| m12 | lk3 | 74000 | 5/5, 47.8 s | 5/5 | 5/5 | 0 hits: 1-4/5 |
| m13 | pr .45 | 72000 | 5/5 | 5/5 | 5/5 | fuel .40: all |
| m14 | ir | 70000 | 5/5 | 4/5 | 5/5 | combo 20: seek |
| m15 | gz16 | 72000 | 5/5, 30 s | 3/5 | 5/5 | graze 40: seek |
| m16 | cb10 | 72000 | 5/5, 11 s | 3/5 | 5/5 | combo 24: seek |
| m17 | fv2+gz6 | 95000 | 5/5, 68 s | 3/5 | 5/5 | 0 hits: 2/5 |
| m18 | gz16+cb10 | 75000 | 5/5, 14 s | 3/5 | 5/5 | 0 hits: seek 2/5, ideal 0/5 |
| m19 | pr .30 | 90000 | 5/5 | 5/5 | 5/5 | fuel .70: all |
| m20 | gz20 | 80000 | 5/5, 16 s | 5/5 | 5/5 | graze 70: seek |
| m21 | fv2 | 90000 | 5/5, 57 s | 0/5 | 5/5 | fever 4: 2-3/5 |
| m22 | boss shock | 85000 | 5/5, ends 63.5 s | 5/5 | 5/5 | 1 hit or less |
| m23 | fv2+gz8 | 100000 | 5/5, 57 s | 2/5 | 5/5 | 0 hits: ideal 1/5, seek 0/5 |
| m24 | lk3 | 106000 | 5/5, 77.6 s | 5/5 | 5/5 | 0 hits: ideal 1/5, seek 0/5 |
| m25 | ir | 60000 | 5/5 | 3/5 | 4/5 | combo 10 (all survivors) |
| m26 | cb15 | 70000 | 5/5, 31 s | 3/5 | 5/5 | combo 30: seek |
| m27 | lk2+gz10 | 74000 | 5/5, 46 s | 4/5 | 5/5 | 0 hits: ideal 3/5, plain 1/5, seek 0/5 (re-flown at 74 s) |
| m28 | fv3 | 110000 | 5/5, 75 s | 1/5 | 5/5 | combo 80: seek 3/5, ideal 2/5 |
| m29 | boss nova | 96000 | 5/5, ends 72.5 s | 4/5 | 5/5 | 1 hit or less: ideal 2/5 |

Survive goals (m04, m08, m13, m14, m19, m25) win only at capMs, so "spare" does not apply; the ideal pilot survives every seed.

The late-game save (every tech) gives the same picture; plain loses 1 of 2 on m05, m06, m07, m15, m16, m17, m23, m25, m28 and 0 of 2 on m21, seek wins all but one m25 seed.

## What changed in `20-data.js` and why

- m04: `feat.beam` 0 -> 1. A tanker is collected only by holding the BEAM gravity field on it for 1.5 s, so with beam off no tanker could ever be picked up and star 3 was unreachable. Star thresholds .25/.5 -> .45/.70 (base consumption left the old thresholds met by everyone).
- m01: cap 50 -> 66 s. Before 2026-12-12 the only relay windows ended near 39 s, so the old cap left about 20 s of margin; graze stars 2/5 -> 8/16 (old ones were met by everyone).
- m01 (2026-12-12, second operator report "the control area is still not visible"): a noFail flight used to skip the zone-0 relay, so the first window opened at 27.5 s and nothing pressable was on screen until then. A noFail flight whose goal needs links no longer skips zone 0: m01's windows are now 6.5-20.5 s, 27.5-39.5 s and 50-64 s (three chances for one link). The satellite button is shown from the first frame in a dim waiting state with a countdown. Not re-flown with mission-fly; checked with real taps at five phone sizes (input.steps.mjs section 6).
- m02, m03, m05, m10, m15, m20 and others: star thresholds raised so graze/combo stars separate pilots (plain sometimes, seek always).
- m05 cb 8 -> 5, m06 gz 6 -> 4, m09 cap 80 -> 95, m11 cap 68 -> 88 (boss ends 64.9 s, 25% spare), m12 cap 62 -> 74, m15 gz 18 -> 16, m16 cb 12 -> 10, m17 fv3 -> fv2 and cap 90 -> 95, m18 gz10/cb6 -> gz16/cb10 (was too easy: ideal at 6 s), m19 pr .40 -> .30, m21 fv3 -> fv2 (plain-fever was out of reach), m22 cap 68 -> 85, m24 cap 92 -> 106, m25 cap 80 -> 70 -> 60, m27 cap 60 -> 64 -> 74 (see below), m28 fv4 -> fv3 with stars fever 4 / combo 80, m29 cap 75 -> 96.
- Rewritten player text: m21 "Three fevers" -> "Two fevers", m28 "Four fevers" -> "Three fevers" (ko and en). `data.test.mjs` expectations updated for m01 cap, m04 beam, m11 cap.
- 2026-12-12, m27 cap 64 -> 74 s. Its two relay windows (9-20 s and 45-57 s) were the only link chances for a goal of 2 links, so one missed window lost the run. The zone-14 buoy window (66-73 s) is now inside the cap, which gives a third chance. Every link mission now has at least one spare chance (m01 3 for 1, m06 3 for 2, m12 4 for 3, m24 4 for 3, m27 3 for 2); `mission-check.mjs` has a row that fails if one does not. The extra 10 s adds one more 7-shot V formation (70.5 s); the 0-hit star rate did not move in the re-flight.
- 2026-12-12, text for the six 'ir' missions (m08, m14, m25, m31, m38, m45) and the goal label no longer say "one pod". The base is one heart, but the hull tech and mercy add up to two more, so the count was wrong for most players. They now say "few pods".

## Engine change (mis fence only)

- `begin()`: 2 s start protection (`invincibleUntil`). Warping into a mid-zone start dropped the pilot onto already flying bullets; one-heart missions (m25) ended 2-6 s in for plain and seek pilots (seek 1/5 -> 4/5 after).

## Not confident / open

- m21 (plain 0/5), m28 (plain 1/5), m23, m09, m17: fever goals need dust and graze chasing; a pilot who only dodges rarely fills the gauge. Intended to reward seeking, but first-try clear chance for a pure dodger is low in sectors 4-5.
- m25 (ir, one heart): plain 3/5, seek 4/5; the hardest first-try mission.
- Star 3 on "0 hits" missions (m18, m23, m24, m27) is 0-1 of 5 for the pilots; reachable, not proven common.
- Pilots are bots: real first-try odds for humans are lower than the plain numbers.
- Canyon boss starts at launch for z0=4 missions (m07-m10, m17): cosmetic (`stats.boss`), not changed.

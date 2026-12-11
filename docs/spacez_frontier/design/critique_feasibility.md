# Critique: technical and scope feasibility (Space-Z: Galaxy Frontier)

Verified against `public/games/dodge/index.html` (line numbers current as of 2026-12-10), `public/js/lpRoomsTurn.js`, `lpRoomsCore.js`. Verdict: the frame is buildable. The five docs disagree on names and numbers in about 20 places, and four engine facts break the mission design as written. Section 1 lists the breaks, section 2 is the one contract to code against, 3 is the cut line, 4 is the build order.

## 1. Findings

### Blockers
1. **A mission run would pollute classic records.** `SZ_REC_DENY` (l.3857) has four columns `rpc best daily meta`. Only campaign.md's "no leaderboard" is stated; nobody adds `mission` to `meta`. Practice already stamps postcards `0..z` via `szMetaRunEnd`, so a mission warped to z29 writes 29 postcards, `far`, `sat`, `runs` and `end` into `szx_log`. That log also feeds the loop doc's veteran DAT bonus. **Fix:** `mission:1` in all four columns, and a mission branch at the top of `triggerGameOver` (l.~18600) that routes to `szMissionEnd` before the result card, `szMetaRunEnd`, the record RPC and `SZX.onGameOver`. The 'fuel' and 'bh' kinds go through the same path.
2. **Seed and flag handling for the new kind is underspecified.** `szRunSeeded` (l.3853) and the regex in `szFlagsResolve` (l.~3800) list only `daily|ch|race|coop|pvp`. A mission is not on that list, so remote `roll` rollouts and local `lp_sz_flags` change the rules per player, and `szWarpTo` (l.3883) only refuses listed kinds. **Fix:** add `mission` to both regexes (flags ignore rollout), and give missions their own warp (a copy of the practice warp, `SZRUN.warpZ` through `szWarpTake` l.3908, which today skips seeded kinds). Seed injection must go inside the SZX closure (`applySeed` l.24821: `pendingSeed`), as campaign.md says. Force `szx_runs` stage 3, `SZH.offerFirstFlight` off, and skip the title card.
3. **Campaign, loop, story, ux and war disagree on core data**, so builders would each code a different game. Details in 1.2 and the contract in section 2.
4. **Host migration drops the pending orders (war.md 11).** The new host's `pend` is empty. war.md has the guest resubmit only when `!(sub>>mySeat&1)`, but the `sub` bit is already set by the old host, so nobody resubmits and the round resolves without those orders. **Fix:** on host change (`ep` increase) the new host commits `sub=0` and every client resubmits its cached orders for the current round. The (round, seat) last-wins rule keeps this idempotent.

### Majors
- **Contract has no feature switches.** The `szx_runs` staged tutorial turns fuel, BEAM and items on from run 3. m01-m02 carry `limits.fuel:1.0` and would drain fuel in a 50 s tutorial. Add `feat{fuel,beam,items,sat}`.
- **Tech effects P1-P4, I1, I2 have no contract field.** loop.md says the depot interval sits "inside `szDiffMod`". It does not: depots are stateless hashes (`szDepotPos` l.21860). P2, P3, P4, I1 and I2 are five more engine patches in the ranked path, each one a new risk to `det` and `hitpath`. Keep H1-H4, I3 and P1 (maps to `fuel +0.25`). Defer the rest.
- **Hosts see everything in the war.** Orders sit in host closure `pend`, and the host holds the `K.deal` seed, so dice for every round are precomputable by the host-player. war.md's "fairness pill" overclaims. v1: say so in the lobby note and keep the room casual. Later: commit-reveal orders (hash first, orders at deadline).
- **L3 bot looks ahead with the real dice.** `resolve(S', ..., rngf)` in 10 uses the match's own `rngf`, so L3 knows future outcomes. Pass `rngf` with a `look` prefix. Online, cap bots at L2. Three L3 bots at 150 ms each would stall the host phone at the deadline.
- **No first-clear versus replay rule.** Income is quoted at 25 missions an hour, and replaying the easiest mission farms ALY. Fix: first clear 100%, replay 35% of PRP and ALY, DAT only for newly earned stars.
- **Failed-run reward needs `prog`** (progress 0..1 per goal type). The result has none; the engine must emit it.
- **Story missions that no engine type can run.** Nebula zones z16-18 are not satellite zones (`MISSION_ZONES` l.12642 is {0,1,2,4,5,6,7,11,12,13,15,19}), so story #9 "link three beads in the nebula" cannot be LK. #3 "escort tankers", #4 "witness duel" and #7 "clear the jam" have no mechanic. Map them (table below).
- **Boss margin.** m11 `capMs` 64 s leaves 0.6 s after the canyon ends (22+63.4). Use 68 s.
- **Per-mission pace caps (`floorMs`, `speedCap`) are guesses.** They need a headless clear-rate sim (as the car-racing harness) before the level data is frozen. Bumping `SZ_CV` re-seeds every mission, and stars earned earlier become meaningless; the engine must answer `cv` mismatch at `szf:ready`.
- **Mission start costs.** `runIntroCountdown` is about 3.3 s (1.15 s fast path only when `SZX.mode()` is empty). Add a mission fast path, or every retry wastes 3 s.

### 1.2 Contradictions between docs (resolution in section 2)
| Topic | Docs say | Resolve |
|---|---|---|
| Ids | loop `c1m1`; campaign `m01-m47`; ux `s045` | `m01..m47`, one scene each; war nodes use `vista` only |
| Size | loop 6 chapters x 7 = 42, `needStars` of 126; campaign 8 sectors, 47; story 8 chapters offset one step | campaign (8 sectors, 47) is canon. Max stars = 141. Story chapters re-keyed below |
| Gate | loop stars or DAT survey; campaign 2 stars on finale and 60% | both: stars rule OR survey DAT `needDat[1..8]` |
| Resources | loop PRP/ALY/DAT; ux adds energy, credit, supply, fuel; campaign "supply" | 3 only: PRP (fuel icon), ALY (credit), DAT (hex). No energy |
| Collect cap | loop 8h (12 with relays); ux 4h/12h | loop |
| Blocs | story 4 (Commons, League, Assembly, Choir); ux 4 with Centauri/Meridian; war 6 | story names and colours; seats 5-6 = two unaffiliated "Free Port" colours #A8B4C8, #3FD9C4 |
| Orders | war m/b/a; ux move/hold/link/boost | ux icons: move, build Relay, build Yard, arm (hold = no order) |
| Nodes | war 12-24; ux 7-14 | 12-22 |
| Stars | loop `s` number; campaign three booleans | store 3-bit mask, gate on popcount |
| Result keys | `type`/`t`, `won`/`ok`, `szf_last_result`/`szf_pending_result`, URL id vs base64 | section 2 |
| WAR unlock | loop at 7:45 (after m03); ux after chapter 1 clear | after m03 (skirmish only); fronts after sector 1 |
| First colony | loop "Luna" at 1:45; Luna base is m06 | free colony on m03 Orbital Sunrise (an orbit kind) |
| Tutorial | 40 s / 50 s / 60 s | m01 = 50 s |
| Daily | loop contracts, campaign patrol, war daily front | MVP: contracts only |
| Home stone | war `N` struct "one per node" but home has R+Y and the example struct is 3 | struct is a bitmask 1=R 2=Y; only home is 3 |
| Neutral guard | `g` static, no removal state | add `gl` (guard left) to node |
| Ending | story: lights per colony; engine finale: one dot per link | hub epilogue draws colony lights; engine plays its own finale |

Story chapter to sector: 1=S1, 2=S2 (m07-m10), 3=S2 finale + S3, 4=S4, 5=S5, 6=S6 (m30-33), 7=m34 + S7, 8=S8. Story missions: #1 m03 LK, #2 m07 TR, #3 m13 PR, #4 m27 AL, #5 m22 BS, #6 m23 TR, #7 m38 IR, #8 m29 BS, #9 m32 PR (no LK), #10 m34 BS, #11 m17-style AL in z19, #12 m46.

## 2. Reconciled contract

### Hub to flight
Iframe `src=/games/dodge/?mission=<id>&mv=1&from=frontier`. Flight posts `{t:'szf:ready',mv:1,cv:SZ_CV}`; hub answers `{t:'szf:start',c:<contract>}`. Pause/resume/abort: `{t:'szf:pause'|'szf:resume'|'szf:abort'}`. Flight never receives story text.

| Field | Type / range | Notes |
|---|---|---|
| `v` | 1 | contract version |
| `id`, `run` | `m01..m47`, hub uuid | `run` dedupes results |
| `seed`, `cv` | `50000+37n`, 2 | engine refuses mismatch |
| `z0`, `capMs` | 0-29, ms | z0 at a zone boundary |
| `goal` | `{t:tr|lk|gz|fv|bs|pr|ir|cb|al, n?, id?, f0?, of?}` | as campaign 4 |
| `feat` | `{fuel,beam,items,sat}` 0/1 | new; m01-m02 all 0 except sat 0 |
| `limits` | `{hearts 1-5, fuel 0-1}` | `items` folded into `tech.startItems` |
| `mods` | `{floorMs, speedCap}` | only ease; tech never touches |
| `tech` | `{hearts 0-2, fuel 0-.25, iframeMs 0-500, beam 0-1, startItems[<=2]}` | MVP set; hub clamps, engine re-clamps |
| `bg` | `{scene sNNN, driftPx, dim}` | fingerprint `?v=` from manifest |
| `mercy` | 0/1 | Recovery Drone: +1 heart, interval x1.15, stars capped at 2 |

### Flight to hub (and `localStorage szf_result`)
`{t:'szf:result',v:1,run,id,seed,won,reason(win|cap|death|fuel|quit|cv),relMs,prog 0..1,hearts,zone,stats{links,graze,comboMax,fever,hits,tankers,fuelEnd,boss},stars[3] of 0/1,sig}`. Hub claims by `run`, applies once, deletes the key. Classic bridge: `{t:'szf:classic',run,kind,ms,zone,links,graze,comboMax}`, honoured only for `kind==='ranked'`.

### Rewards (hub only)
`reward = tbl[id] x (first ? 1 : .35)`; fail = `floor(base x (.25 + .5 x prog))` plus all DAT earned. Classic: `supply = min(40, floor(min(ms,400000)/10000) + 2x links + 3 x acts)` pays ALY = supply, DAT = floor(supply/8).

### Save `szf_save` v1
Keep loop.md fields, with these changes and additions:
- `mis[m##] = {s:bitmask3, b, t, f}`; `col[] = {id:'m##', b, lv, claim}` (foundable = every non-home, non-boss destination).
- `sec = {unlocked 1-8, svy bitmask}` replaces `chap`.
- `earth.pc[]` postcards (later). `codex.pages` is a 24-bit mask.
- `cl = {day, n, paid}` classic-bridge daily state (missing today).
- `seen[]` last 8 `run` ids. `set = {intro, ads, lang, mute}`. Drop the separate `szf_mute` key.
- `war = {week, front, stars, skirmish{w,l}, arch, fr{F:{b[nodeIds], t, st}}, daily{date,best}}` (`fr` is used by war.md but missing in loop.md).
- Guard: `claimable = clamp(now - claim, 0, capH)`. Tech respec refunds 100% (no regret, but then tech is a gate, not a sink; colonies are the sink).
- Import merge: base = higher `rev`; field max only for stars, codex, `sec`, stats, war wins. No max on `res`, `tech` or `col`, which avoids double-spend.

### War
State as war.md 8 with: `N[i] = [owner, struct(bitmask), jam, {seat:n}, gl]`; orders `{r,s,o:[['m',a,b,n]|['b',node,'R'|'Y']|['a',node,n]]}`; online intent `room.intent('ord',...)`; `mods:null` online. Rules source lives once at `scripts/frontier/rules/szf_rules.js`; a script writes the identical fence into both pages (like `inject-away-guard.py`), so drift is impossible instead of merely tested. Online page needs its own id (`frontier-war`): the adapter `gameId` must equal the registry id (map_rooms). State stays well under the 32 KB envelope (sealed copies over the limit are dropped by receivers, not just logged); keep under 12 KB with the roster.

## 3. MVP cut line
**Must (release 1, still impressive):** title and galaxy map with vista cards; sectors 1-3 (m01-m17); mission module with types TR, GZ, LK, PR, CB, AL, BS and IR; result with stars; 3 resources; colonies with 4 buildings and the collect pad; Earth pod; tech H1-H4, P1, I3; save, export and import; classic flight bridge; solo war on map m1 (2-3 seats, bots L1-L2, fronts F1-F3, skirmish); spectacle moments 1-4 (open, launch, found, relay link); ko and en; ad stubs; sitemap, tile, OG, lpGames registration.
**Should (release 1.1, within about two weeks):** online `frontier-war` (2-4 seats, m1/m2, L1-L2 bots, takeover); sectors 4-5; FV type; daily contracts; weekly front; beads and contested; battle-resolve animation; 10 archive entries; ja/es/pt chrome.
**Later:** sectors 6-8 and the finale epilogue; map m3 and `genMap`; L3 bot; war mods carry-over; remaining tech; postcards by lag; commit-reveal orders; cloud sync (SQL, operator); real ads; seasons; zh.

## 4. Build order and parallel tracks
Day 0 (blocks all): freeze section 2, ids, scene assignment, and the mock flight page `scripts/frontier/mock-flight.html` that speaks the protocol.

| Track | Files owned (no overlap) | Needs | Notes |
|---|---|---|---|
| A. Engine | a single fenced `mission` module plus about 6 guard lines in `public/games/dodge/index.html`; `scripts/frontier/mission-sim.mjs` | contract | Guards must read `SZRUN.kind==='mission'` only. Gate: `node scripts/spacez_gate.mjs det hitpath` unchanged, baseline untouched. Tune `floorMs`, `speedCap` here |
| B. Rules | `scripts/frontier/rules/*`, `war-sim.mjs`, `scripts/mp/*` test additions | none | Pure Node. Ship the balance table and invariants first |
| C. Hub parts | `scripts/frontier/hub/{save,econ,map,colony,war-ui,i18n}.js`, `ui.css` and `build-hub.py` that writes `public/games/frontier/index.html` | contract, mock flight, B for war UI | One person per part file; one builder owns the output file |
| D. Data | `scripts/frontier/data/{missions,rewards,story,archive}.json` | id canon | Builds the contract and strings. Text lint 40 ko characters |
| E. Assets and registration | atlas script, emblem SVG, `tile_frontier.py` (not the dirty `tiles_toybox.py`), OG wrapper, `register.py` | none | Do not edit the four dirty files; stage explicit paths |
| F. Online war page | `public/games/frontier-war/index.html` | B, registration, `follow_policy` EXPECT row | Release 1.1 |

Order: A, B, C-shell and D in parallel; C integrates A through the mock until A lands; E once names are fixed; integration and mobile checks (360x640 layout, iOS audio in iframe, back gesture); `bump-cache.sh` once; one commit batch (cache rules in CLAUDE.md).

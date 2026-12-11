# Space-Z: Galaxy Frontier - Core Loop, Colony Economy, Progression, Retention

Role: loop/economy designer. Engine parameter names come from map_core.md. Every player-facing string is given as KO / EN. Numbers are first-pass targets to be tuned with a headless sim (same method as the car-racing harness).

## 1. Core loop and session shape

```
        +-----------------------------------------------------------+
        |                       HUB (galaxy map)                    |
        |  Earth pod ready? -> [collect 1 tap]                      |
        +-----+-----------------------------------+-----------------+
              | pick destination (vista card)     |
              v                                   |
   [BRIEF 5s: 3 icons = goal / hazard / reward]   |
              v                                   |
   [FLIGHT 60-150s, dodge engine, kind='mission'] |
        |win              |fail (capsule recovery)|
        v                 v                       |
   [RESULT: stars + PRP/ALY/DAT count-up, 15s] <--+ salvage reward
        |   (ad-break hook A: mission_result, no-op)
        v
   [SPEND 30-60s] found/upgrade colony | tech node | next mission unlock
        v
   [WAR ORDERS 45s, optional] 1 turn vs AI (or online turn)
        v
   back to HUB: city lights changed, relay beam grew, next vista glows
   (colonies keep producing in real time -> pod / cap = reason to return)
```

Session shape (target 3-8 min): hub 10s -> brief 5s -> flight 90s -> result 15s -> spend 40s -> (repeat 1-3x) -> optional war turn 45s -> collect. Minimum satisfying session = 1 flight + 1 spend = about 3 min. A player can always stop at the result screen with something gained.

## 2. Resources (3)

| Id | KO / EN | Science meaning | Earned | Spent |
|---|---|---|---|---|
| PRP | 추진제 / Propellant | In-situ water ice electrolysed to H2/O2 (the CH4/LOX tanker logic already in Space-Z fuel) | Ice Extractors (real-time), mission clear +10..24, Earth pod | War fleet lane jumps (cost = delta-v of the lane, 2-9 PRP), colony level-up for ice-class bodies (small), tech "tanker" refills for solo war |
| ALY | 합금 / Alloys | Regolith smelted into structural metal and parts | Foundries (real-time), mission clear +20..60, Earth pod | Founding colonies, colony upgrades, war fleet builds in solo/skirmish (fleet is rebuilt per match online) |
| DAT | 관측 데이터 / Science Data | Telemetry, spectra, survey data from relays | Observatories (real-time), mission stars/links/grazes +4..12, daily contracts | Tech nodes, unlocking the next chapter's "survey" (gate = DAT sum, never time) |

Rules: no premium currency, no conversion market, no cap on stored amounts except the offline production cap (section 3). Online war uses none of these (symmetric fleets).

## 3. Colonies

**Founding.** A destination with at least 1 star shows a pulsing "outpost" icon. Cost for the n-th colony (n starting at 0): `ALY = round(30 * 1.25^n)` (30, 38, 47, 59, 73, ...); the first colony is free. Max colonies = number of cleared destinations (about 30 by the end). Founding is one tap plus a 4-icon building choice (ice / foundry / observatory / relay), no text.

**Levels.** Colony level 1-5, one specialty building per colony. Upgrade cost to level L:

| To L | ALY | DAT |
|---|---|---|
| 2 | 40 | 0 |
| 3 | 90 | 5 |
| 4 | 180 | 15 |
| 5 | 320 | 30 |

**Buildings (4).** Production per hour = `rate * level`:

| Building | KO / EN | Rate (per level per h) | Visible effect |
|---|---|---|---|
| Ice Extractor | 얼음 채굴기 / Ice Extractor | 8 PRP | white vapour plume, blue electrolysis glow |
| Foundry | 제련소 / Foundry | 6 ALY | orange furnace glints on the night side |
| Observatory | 관측소 / Observatory | 3 DAT | tiny dish sweeps the sky |
| Relay Tower | 중계탑 / Relay Tower | none; network bonus +2% yield per level to ALL colonies (sum capped +30%), at level 3+ draws a beam to the nearest lit colony and extends offline cap by +1h per tower level (max +4h) | animated beam bead chain (relay satellites as beads of a net) |

**Offline production.** `claimable = min(now - lastClaim, capH) * rate`, `capH = 8h + relayBonusH` (max 12h). One tap on the hub "collect" pad claims all colonies (one aggregated number, not per-colony chores). Production never stops being stored up to the cap; absence beyond the cap simply stops accruing, nothing is lost or decays.

**What the player sees change.** City lights: each colony level adds lights on the night side of its body (L1 = 3 dots, L5 = a dense grid), driven by seed per colony. Relay beams: a beam per Relay Tower L3+ between colonies; the beam brightness pulses once per real minute. Earth tile: one extra night light per colony owned (Earth "connection", aggregate only). Light-lag flavour: the beam bead travels from Earth to the farthest colony in a number of seconds proportional to its distance; it only animates, it never delays play.

## 4. Tech tree (12 nodes, campaign flights and solo war only)

Applied as a pure `loadout` object built from the save and written into the mission contract. Never read in ranked, daily, challenge, race, co-op or online war.

| Node | KO / EN | Effect (exact) | Engine parameter touched | Cost DAT / ALY |
|---|---|---|---|---|
| H1 | 어블레이션 장갑 / Ablative Plating | start hearts 3 -> 4 | `lives` set after `resetGame` in the runStart listener (start value `STARTING_LIVES=3`) | 10 / 40 |
| H2 | 짐벌 댐퍼 / Gimbal Damper | post-hit invulnerability 2000 -> 2500 ms | `invincibleUntil = now+2000` in `szHitApply` (mission-only constant) | 20 / 80 |
| H3 | 예비 방패 / Spare Shield | start of every mission grants 1 shield | `inventory[]` SHIELD item (same grant as practice 'zone' handler) | 35 / 140 |
| H4 | 심장 격벽 / Cardiac Bulkhead | start hearts 4 -> 5 (equals `MAX_LIVES`) | `lives`, capped by `MAX_LIVES=5` | 60 / 240 |
| P1 | 큰 보조탱크 / Header Tank | header tank 8 s -> 11 s | `SZP_T` header tank constant (SZP.ch4/lox) | 10 / 40 |
| P2 | 얼음 추진제 / Ice-Grade Propellant | tanker depot interval ~45 s -> 38 s | depot schedule inside mission-owned `szDiffMod` wrapper (depot pos stay hash-based) | 20 / 80 |
| P3 | 단열 탱크 / Insulated Tank | boil-off drain -25% | boil-off term in `SZP_T` | 35 / 140 |
| P4 | 표류 유예 / Drift Grace | fuel-zero death delayed 4 s (coast, can still pick up a tanker) | `szFuelUpdate` -> `triggerGameOver('fuel')` call site | 60 / 240 |
| I1 | 흑연 그레이즈 코일 / Graze Coil | each graze refills BEAM gauge +15% faster | `GRAV_GAUGE_MAX` refill per graze (`szGrazeN` event) | 10 / 40 |
| I2 | 광대역 안테나 / Wideband Antenna | satellite link window +20% | `szMissionWin` duration | 20 / 80 |
| I3 | 화물 선반 / Cargo Rack | start with 1 WIPE item | `inventory[]`, slots `INVENTORY_SLOTS=5` unchanged | 35 / 140 |
| I4 | 분광기 / Spectrometer | mission DAT rewards +20% (meta only) | none (reward formula) | 60 / 240 |

Branch order is strict (H1 before H2 ...). Total 375 DAT / 1,500 ALY, about 60 missions of DAT income. Respec is free and instant (zero friction, encourages experiment).

**War effect (solo only):** Relay Tower network level gives AI-campaign fronts `+1 supply point per 3 relay levels` (a visible, small edge). Online war and skirmish ignore the save entirely: fair seats, no pay-to-win by time either.

## 5. Daily and weekly loops (no punishment)

| Loop | Mechanic | Why returning pays | Absence handling |
|---|---|---|---|
| Earth Supply Launch Window (지구 보급 발사창 / Earth Supply Window) | One pod per 24 h at a fixed UTC hour; pod holds `30 ALY + 10 PRP + 2 DAT` scaled by chapter, visible as a streak from Earth | claim 1 tap | Earth keeps up to 3 pods in orbit; missing days = pods wait, nothing lost |
| Relay-net sweep (중계망 점검 / Net Sweep) | Once a day tap the net: light pulse runs the chain, +1 DAT per relay tower level (max +12) | feels like the net is alive | beams only dim visually after 3 idle days; one tap relights them. No yield penalty |
| Daily contracts (일일 계약 / Daily Contracts) | 3 seeded by `szDailySeed`: "fly any mission", "graze 30", "link 2 relays"; reward 15 ALY / 3 DAT each | tiny goals, 3 min total | expire at day end, nothing lost |
| Streak | Streak adds +5% pod per day up to +35% | a nudge, not a gate | a missed day lowers streak by 1, never to 0 |
| Weekly war front (주간 전선 / Weekly Front) | Seeded by ISO week, a 5-turn solo front vs AI with 3 star goals; reward: DAT 40, a cosmetic marker, a codex page | big weekly goal, shareable | last week stays in an archive at half reward; no expiry loss of anything owned |

## 6. Pacing numbers

- Mission: 60-150 s flight, 8 s brief, 15 s result. Expected attempts per first clear: 1.6.
- Chapter 1 (6 missions + 3 colonies + 2 tech): flights 12 min + retries 6 min + meta 8 min = ~26 min, split over 1-2 sessions.
- 6 chapters x 7 missions = 42 missions. Story clear about 4.5 h; 3 stars everywhere + full tree + 12 colonies at L3+ about 12 h; war and weekly fronts are endless.
- Income per hour of flying: about 25 missions x (30 ALY, 6 DAT, 14 PRP) = 750 ALY, 150 DAT, 350 PRP. Colonies target about 1/3 of that when claimed once a day (about 430 ALY with three L3 foundries): a pod plus a collect is worth about 10-15 min of play, never more, so flights stay the main thing.
- Cost curves: colony founding x1.25 per colony; upgrades per section 3; tech tiers x2/x1.75/x1.7 DAT. Chapter n unlocks by stars, `needStars(n) = 0, 10, 24, 40, 58, 78` (of 126 possible), or by DAT survey: `needDat(n) = 0, 20, 60, 130, 230, 360` (alternate path for players who dislike 3-star runs).
- War: a skirmish 6-10 turns of 45 s = 6-8 min.

## 7. First 10 minutes of a new player

| Time | What the player sees / does |
|---|---|
| 0:00 | Chat link opens hub: full-bleed Earth-orbit vista, red panda LUCKY-1 in a capsule, one huge `LAUNCH / 출격` button. No text wall. |
| 0:10 | One tap: mission c1m1 (60 s, survive and graze). In-flight icon hints only (the existing staged tutorial, run 1). |
| 1:15 | Result: 3 star icons pop one by one, PRP/ALY/DAT count up. Capsule recovered if failed (still +reward). |
| 1:45 | Pulsing `Found outpost / 거점 개척` on Luna. Free first colony, 4 building icons (ice glows as suggested). |
| 2:30 | City lights flicker on, relay beam draws from Earth to Luna, light-lag bead runs across. Impressive moment. |
| 2:45 | Mission c1m2 (90 s, adds fuel and tanker). |
| 4:30 | Result, +30 ALY; first tech node H1 is free (cost waived) and tapped on. |
| 5:15 | First Earth pod arrives (as a streak from Earth); claim it. Shows "next window in 24 h". |
| 5:45 | Mission c1m3 (satellite link). |
| 7:30 | Result; chapter bar 3/6. |
| 7:45 | War teaser: 2-turn skirmish vs AI on a 5-node map, orders in icons. |
| 9:30 | Day-1 contract board shown, cliffhanger vista for chapter 1 mission 4 glows. Share button appears (link to same mission seed). |

## 8. Ad-break hook points (no-op stubs)

```js
// szf.ads: all return Promise<{shown:false}> in v1. No SDK, no network.
SZF.ads = {
  slot(id, ctx){ return Promise.resolve({shown:false}); } // ids: 'mission_result','supply_collect'
};
// call sites:
//   after reward is already credited on result screen -> SZF.ads.slot('mission_result',{mission,won,stars})
//   after Earth pod credited                       -> SZF.ads.slot('supply_collect',{pods})
```

Why this is fair: both hooks fire after the full reward is granted; they would only offer an optional "+50% bonus" (daily cap 3) and never gate content; never during flight, brief, or war orders; frequency cap 1 per 3 min and none in the first 3 missions or first session; failure screens never show one; skip is always instant. Nothing is ad-only.

## 9. Save schema `szf_save` v1

```json
{
  "v": 1,
  "rev": 0,
  "created": 0,
  "upd": 0,
  "lastSeen": 0,
  "res": { "prp": 0, "aly": 0, "dat": 0 },
  "tech": { "H": 0, "P": 0, "I": 0 },
  "chap": { "unlocked": 1, "surveyed": 0 },
  "mis": { "c1m1": { "s": 0, "b": 0, "t": 0, "f": 0 } },
  "col": [ { "id": "s012", "b": 0, "lv": 1, "claim": 0 } ],
  "earth": { "pods": 0, "lastPod": 0, "streak": 0, "lastDay": 0, "sweepDay": 0 },
  "daily": { "date": 0, "done": [0, 0, 0] },
  "war": { "week": 0, "front": 0, "stars": 0, "skirmish": { "w": 0, "l": 0 }, "arch": 0 },
  "codex": { "pages": 0, "lines": 0 },
  "cos": { "marker": 0, "sel": 0 },
  "set": { "intro": 0, "ads": 0 },
  "stats": { "flights": 0, "wins": 0, "fails": 0, "ms": 0, "grazes": 0 },
  "mig": { "fromLog": 0 }
}
```

Field notes: `tech.H/P/I` = branch level 0-4. `mis[id].s` 0-3 stars, `b` best ms, `t` tries, `f` consecutive fails. `col[].b` building 0-3 (ice, foundry, observatory, relay), `lv` 1-5, `claim` = epoch ms of last claim for that colony. `earth.pods` stored pods 0-3, `lastDay`/`sweepDay`/`daily.date` = UTC YYYYMMDD ints. `war.week` = ISO year*100+week. Size target < 4 KB (cap `col` at 40, `mis` at 80).

**Rules.** Read like `szLog()`: try/catch, per-field defaults, in-memory fallback if storage is blocked. Write on spend, build, claim and mission end only (never per frame). Clock guard: `dt = now - lastSeen; if (dt < 0) dt = 0;` offline production uses min(dt, cap). Unknown fields are preserved on save.

**Migration.** `migrate(s)`: `while (s.v < CUR) s = MIGS[s.v](s)`. Future versions bump `v` and add a function. On first creation, if `szx_log` exists: `res.dat += 2*popcount(szx_log.sat)`, `mig.fromLog = 1` (veteran bonus, one time). Own key only; never edits `szx_log`.

**Export code.** `SZF1.<base64url(JSON.stringify(minified save))>.<fnv1a32 base36>` (non-secret checksum, same as `SZ1.`). Import merges: numeric monotonic fields = max; bit/stars = max per mission; `res` = take the save with higher `rev`; colonies merged by id with higher level; `pods` = max. Single-player trust, never used for ranking.

## 10. Anti-frustration rules

1. No energy, lives-per-day, or timer gating of flights. Unlimited retries.
2. Failure still pays: reward = `floor(base * (0.25 + 0.5 * progress))` where `progress = clamp(relMs/goalMs)`, plus 100% of DAT earned from links/grazes during the run. "Capsule recovered" screen: LUCKY-1 is fine.
3. Mercy: after 2 consecutive failures on a mission the brief offers "Recovery Drone" (`+1 heart, spawnInterval x1.15` for that retry, stars capped at 2); after 4 it is applied automatically. Cleared state is kept on win.
4. Every mission shows its 3-icon brief and a fixed seed, so a loss is the player's own to learn, not RNG.
5. No resource ever expires or decays; production caps stop accruing, not erase.
6. No upgrade can be lost; respec is free. Nothing purchasable with real money exists.
7. Camp restart is always 1 tap; "skip brief" after the first clear of a mission.
8. Tech and colony effects never reach ranked/daily/challenge/race.

## Player-facing strings

| Id | KO | EN |
|---|---|---|
| launch | 출격 | Launch |
| found | 거점 개척 | Found Outpost |
| collect | 수확 | Collect |
| supply | 지구 보급 도착 | Supply from Earth |
| capsule | 캡슐 회수 완료 | Capsule recovered |
| salvage | 회수 보상 | Salvage reward |
| nextwindow | 다음 발사창 | Next window |
| sweep | 중계망 점검 | Net Sweep |
| respec | 연구 초기화 | Respec (free) |
| recovery | 회수 드론 지원 | Recovery Drone |

## Open risks

- Colony output tuning (1/3 of flight income) needs a sim; the number is a guess.
- Hearts 5 + shield + WIPE may flatten later missions; mission designers need per-chapter difficulty that assumes the full tree.
- Mission payload needs `szDiffMod` wrapper and `lives` setting after `resetGame`; HUD sync of heart count unverified (map_core open question).
- `szWarpTo` refuses seeded kinds; start-zone handling for missions must be made explicit.
- Client-clock offline production is exploitable by changing the device clock (cap limits the damage; acceptable in single-player).
- 12 h "100%" estimate depends on 126-star target and war depth, both unvalidated.

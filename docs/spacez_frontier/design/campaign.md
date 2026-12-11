# Space-Z: Galaxy Frontier - Campaign & Mission Design

Scope: 8 sectors, 47 destinations (m01-m47), 9 mission types, contract/result JSON, stars, ramp, bosses, first 12 missions, classic bridge. Engine facts come from map_core.md (zones, SZE events, practice/warp pattern). Everything below is pure data plus one tick evaluator inside the new `mission` fence.

## 1. Key design rule: zone = hazard theme, not geography

Natural Space-Z difficulty is NOT monotone (post-S2 x1.35 and 7-min-hell easing make 200-350 s sparser than 85-180 s). So the ramp is explicit, via two mission-only caps applied after `szDiffMod` (guarded by `SZRUN.kind==='mission'`, pure in eMs, no rand): `floorMs` (spawnInterval = max(natural, floorMs)) and `speedCap` (bulletSpeed = min(natural, cap)). Caps only EASE, never add spawns, so sequences stay deterministic. Geography lives in the backdrop + destination name; in mission kind `drawZonePlanet` and the zone label are hidden (display-only guard) and the vista scene replaces them. A mission starts by `szWarpTo(z0)` (mission exempt from the seeded-refusal) at a zone boundary and ends at `capMs`.

Boss-free windows (boss spans 67-85.4, 181-194, 352-362, 475-501, 770-841 s) decide z0/duration: ordinary missions sit in the gaps; the sector finale deliberately includes the boss. Exception: sector 1 is 50-66 s (the only boss-free span from 0 s is 67 s) - an intentional onboarding length; all others 60-150 s.

## 2. Sectors

| # | Sector ko / en | Ordinary band (z0, window) | floorMs / speedCap | Finale | Missions |
|---|---|---|---|---|---|
| 1 | 요람 / Cradle | z0, <=66 s | 1250 / 140 | none: multi-goal "Cislunar Ring" | m01-06 |
| 2 | 붉은 개척지 / Red Frontier | z4, <=90 s (ends <=174) | 950 / 190 | Canyon boss (z1, 64 s) | m07-11 |
| 3 | 거인의 영역 / Giants' Reach | z4-z5, 60-90 s | 820 / 220 | none: multi-goal "Plume Sampling" | m12-17 |
| 4 | 얼음 변경 / Ice Rim | z10, 75-90 s | 740 / 250 | Shock boss (z6, 68 s) | m18-22 |
| 5 | 이웃 별 / Neighbor Stars | z10-z12, 60-110 s | 680 / 270 | Nova boss (z13, 75 s) | m23-29 |
| 6 | 요람과 무덤 / Cradles & Graves | z16, 90-100 s (covers 405-475 "hell") | 620 / 300 | S2 boss (z18, 70 s) | m30-34 |
| 7 | 은하 너머 / Beyond the Galaxy | z20-z22, 90-120 s | 580 / 320 | Jet boss (z23, 150 s) | m35-40 |
| 8 | 시간의 끝 / End of Time | z25-z29, 70-90 s | 540 / 340 | none: cinematic "Last Light" | m41-47 |

Sat-zone facts used: relay missions need z0 whose window crosses zones in {0,1,2,4,5,6,7,11,12,13,15,19}.

## 3. Destinations (47, one unique scene each)

Kinds: home / orbit / colony (surface) / wp (waypoint) / boss / finale. Sky-family scenes used (8): s020 s050 s085 s075 s060 s035 s045 s090. Reserved for hub/colony UI cards (11): s005 s010 s015 s025 s030 s040 s055 s065 s070 s080 s095. Type code legend in section 4. `z/dur` = z0 / seconds.

| id | ko / en | scene | kind | type n, z/dur |
|---|---|---|---|---|
| m01 | 지구 관제소 / Mission Control | s098 | home | TR, z0/50 |
| m02 | 구름 위 발사장 / Launch Pad | s020 | home | GZ 5, z0/60 |
| m03 | 궤도 일출 / Orbital Sunrise | s008 | orbit | LK 2, z0/66 |
| m04 | 황도광 관측대 / Zodiacal Watch | s050 | home | PR 55%, z0/66 |
| m05 | 지구돋이 / Earthrise | s016 | wp | CB 8, z0/62 |
| m06 | 달 기지 / Lunar Base | s085 | colony | AL(LK 2 + hearts>=2), z0/66 |
| m07 | 화성 궤도 / Mars Orbit | s024 | orbit | TR, z4/70 |
| m08 | 화성 폭풍 기지 / Mars Storm Base | s075 | colony | IR, z4/60 |
| m09 | 세레스 돔 / Ceres Dome | s060 | colony | FV 2, z4/80 |
| m10 | 태양 관측 / Solar Watch | s039 | wp | GZ 12, z4/75 (vista dim >=.45) |
| m11 | 소행성 협곡 / Canyon Run | s087 | boss | BS canyon, z1/64 |
| m12 | 목성계 / Jovian System | s014 | orbit | LK 3, z5/62 |
| m13 | 에우로파 / Europa | s062 | orbit | PR 45%, z5/72 |
| m14 | 에우로파 얼음 기지 / Europa Ice Base | s035 | colony | IR, z5/70 |
| m15 | 이오 통과 / Io Pass | s028 | wp | GZ 18, z5/72 |
| m16 | 토성 고리 / Ring Run | s002 | wp | CB 12, z5/72 |
| m17 | 엔셀라두스 / Enceladus Plumes | s092 | finale | AL(FV 3 + hearts>=2), z4/90 |
| m18 | 천왕성 / Uranus | s052 | wp | TR, z10/75 |
| m19 | 해왕성 / Neptune | s036 | wp | PR 40%, z10/90 |
| m20 | 명왕성과 카론 / Pluto & Charon | s058 | wp | GZ 20, z10/80 |
| m21 | 카이퍼 설원 기지 / Kuiper Tundra Base | s045 | colony | FV 3, z10/90 |
| m22 | 종단 충격파 / Termination Shock | s043 | boss | BS shock, z6/68 |
| m23 | 오르트 관문 / Oort Gate | s033 | wp | TR, z10/100 |
| m24 | 프록시마 b / Proxima b | s068 | orbit | LK 3, z11/92 |
| m25 | 쌍둥이 석양 정착지 / Twin Sunset Colony | s078 | colony | IR, z11/80 |
| m26 | 시리우스 쌍성 / Sirius Binary | s097 | wp | CB 15, z12/70 |
| m27 | 직녀-견우 / Vega-Altair | s059 | wp | AL(LK 2 + graze 10), z12/60 |
| m28 | 플레이아데스 / Pleiades | s021 | wp | FV 4, z11/110 |
| m29 | 초신성 잔해 / Nova Ring | s047 | boss | BS nova, z13/75 |
| m30 | 오리온 성운 / Orion Nebula | s007 | wp | TR, z16/100 |
| m31 | 말머리 성운 / Horsehead | s001 | wp | IR, z16/90 |
| m32 | 창조의 기둥 / Pillars | s012 | wp | PR 35%, z16/100 |
| m33 | 게 성운 / Crab Nebula | s009 | wp | CB 20, z16/95 |
| m34 | 은하 중심 / Galactic Center | s100 | boss | BS s2, z18/70 |
| m35 | 대마젤란 / Magellanic Rim | s049 | wp | TR, z20/120 |
| m36 | 안드로메다 / Andromeda | s003 | wp | GZ 30, z22/90 |
| m37 | 우주 그물 / Cosmic Web | s074 | wp | FV 4, z20/120 |
| m38 | 초공허 / Deep Field Void | s057 | wp | IR, z21/90 |
| m39 | 센타우루스 A / Centaurus A | s042 | wp | PR 30%, z20/120 |
| m40 | 퀘이사 제트 / Quasar Jet | s063 | boss | BS jet, z23/150 |
| m41 | TON 618 | s067 | wp | TR, z25/90 |
| m42 | 보오테스 공허 / Lensing Void | s054 | wp | GZ 35, z26/90 |
| m43 | 우주의 끝자락 / Observable Edge | s083 | wp | CB 25, z27/90 |
| m44 | 마지막 별 / Last Star | s094 | wp | FV 5, z28/90 |
| m45 | 블랙홀 시대 / Black Hole Era | s076 | wp | IR, z29/70 |
| m46 | 마지막 빛 / Last Light | s093 | finale | TR to finale flag, z29/76 |
| m47 | 귀환 / Homecoming | s090 | home | TR (epilogue), z0/60 |

## 4. Mission types (engine hook, goal data, HUD)

All evaluated in an SZE `tick` listener; `rel = elapsedMs - ZONES[z0].s*1000`. Win -> `szMissionEnd('win')`; `rel>=capMs` without win -> `'cap'` (fail), except TR where reaching `capMs` is the win. `lives<=0` -> `'death'` (capsule recovery), fuel drift -> `'fuel'`.

| Code | Type ko / en | Hook | Goal data | HUD (icon+number only) |
|---|---|---|---|---|
| TR | 항해 / Transit | `rel` vs capMs | `{t:'tr'}` | route bar + ETA seconds |
| LK | 중계 연결 / Relay Link | SZE `mission('ok',z,'main')`, `szLinkN`; z0 window must cross sat zones | `{t:'lk',n}` | bead chain (filled/empty dots) |
| GZ | 스치기 / Graze | `szGrazeN` (SZE `graze`) | `{t:'gz',n}` | ring counter n/N |
| FV | 별가루 열병 / Antiproton Fever | SZE `fever('on')`, `SZFUN.feverN` | `{t:'fv',n}` | violet pips (n fevers) |
| BS | 보스 돌파 / Boss Break | SZE `boss(id,'end')` + hearts>=1 | `{t:'bs',id}` | boss warning bar |
| PR | 추진제 / Propellant | set `SZP.ch4/lox` fraction after warp; tankers ~every 45 s; `ch4` jump >=+20% = tanker | `{t:'pr',f0}` win = reach cap, no 'fuel' end | existing fuel gauge, tinted |
| IR | 외톨이 캡슐 / Iron Pod | hearts=1; SZE `hit` ends as 'death' | `{t:'ir'}` | one big heart |
| CB | 연쇄 / Combo | `comboMaxThisRun` | `{t:'cb',n}` | combo n/N |
| AL | 복합 / All-of | two sub-goals, both | `{t:'al',of:[g1,g2]}` | two chips |

Objective chip: single 18 px row under the existing hearts/fuel rows (y~78), passes 320x568 layout gate. Stars (section 6) are never shown in flight.

## 5. Contract (hub -> flight) and result (flight -> hub)

Delivered by iframe URL `?mission=<id>` plus `postMessage({type:'szf:start',contract})`; contract is pure data, hub-validated and engine-clamped.

```json
{"v":1,"id":"m03","seed":50111,"cv":2,"z0":0,"capMs":66000,
 "goal":{"t":"lk","n":2},
 "limits":{"hearts":3,"fuel":1.0,"items":[],"noRepair":false},
 "mods":{"floorMs":1250,"speedCap":140,
   "tech":{"hearts":0,"fuel":0,"iframeMs":0,"beam":0,"startItems":[]}},
 "bg":{"scene":"s008","driftPx":120,"dim":0.2},
 "story":{"ko":{"brief":"...","win":"...","lose":"..."},"en":{"brief":"...","win":"...","lose":"..."}}}
```
Seed rule: `seed = 50000 + 37*n` (n = mission number). Tech clamps: hearts <= +2 (total <=5), fuel <= +0.25, iframeMs <= +500, beam <= +1, startItems <= 2 of shield/wipe/mini/antigrav/ion. Tech never changes `floorMs/speedCap`. Seed is injected via a 2-line patch in SZX (`SZX.armSeed`) and any ?ch=/daily is dismissed first (`SZX.clearPending`).

```json
{"v":1,"id":"m03","seed":50111,"won":true,"reason":"win",
 "relMs":53240,"zone":1,"hearts":2,
 "stats":{"links":2,"graze":14,"comboMax":9,"fever":0,"hits":1,"tankers":0,"fuelEnd":0.71,"boss":0},
 "stars":[true,true,false],"sig":"<fnv32 of v|id|seed|won|relMs|stats>"}
```
`reason` in win | cap | death | fuel | quit. The engine also writes the result to `localStorage szf_last_result` (fallback if postMessage is lost). `sig` is a soft anti-edit check only; no server, no ranking.

## 6. Stars

| Type | 1 star | 2 stars | 3 stars |
|---|---|---|---|
| TR | clear | hearts left >=2 | no hits |
| LK | goal n | all offered links in window | all links + no failed link |
| GZ | n | 1.5n | 2n |
| FV | n | n+1 | n+2 |
| BS | boss ends | hearts >=2 at end | hits <=1 (and bonus link if a sat zone is open) |
| PR | clear | fuelEnd >=25% | fuelEnd >=50% |
| IR | clear | graze >=8 | comboMax >=10 |
| CB | n | 1.4n | 2n |
| AL | both | both + hearts >=2 | both + no hits |

Fail screen shows no stars, just "capsule recovered" and Retry (same seed). Star gates: sector n+1 opens at 2 stars on the finale AND >=60% of sector stars.

## 7. Bosses and finale-less sectors

Bosses are chapter finales exactly where the timeline puts them: S2 canyon (belt rows), S4 termination-shock walls, S5 nova ring, S6 S2-star orbits at Sgr A* (bonus: link the 3x-reward relay in window), S7 quasar jet. Boss missions need `lives>=1` at boss `end`; BS stars as above. Sectors without a boss: S1 "Cislunar Ring" (AL link 2 + hearts), S3 "Plume Sampling" (AL fever 3 + hearts), S8 "Last Light": survive to the engine finale (1200 s) - `SZM.run.finale` flips true, the engine's own cinematic plays with one dot per link, then hub plays an epilogue. Win = finale flag; the 76 s window deliberately ends right after 1200 s.

## 8. First 12 missions

Common: hearts 3, fuel 1.0, tech from save, bg dim 0.2 (m10: 0.45), driftPx 120. Brief (ko / en); debrief by type: win "교신 성공! / Link confirmed!" lose "캡슐 회수 완료. 다시! / Capsule recovered. Again!".

| id | goal / limits | floor/cap | brief ko / en |
|---|---|---|---|
| m01 seed 50037, z0, 50 s | TR; tutorial icons (finger, rock, heart) | 1250/140 | "럭키-1, 출발!" / "LUCKY-1, go!" |
| m02 50074, z0, 60 s | GZ 5 (★2: 8, ★3: 10) | 1250/140 | "바위 곁을 스쳐 봐!" / "Brush past the rocks!" |
| m03 50111, z0, 66 s | LK 2 (Earth, Moon relays) | 1250/140 | "별빛 통신망, 첫 구슬 두 개." / "First two beads of the starlight net." |
| m04 50148, z0, 66 s | PR f0 0.55, one tanker near 45 s | 1250/140 | "연료가 부족해, 탱커를 찾아!" / "Low propellant - find the tanker!" |
| m05 50185, z0, 62 s | CB 8 (★2 11, ★3 16) | 1250/140 | "지구가 떠오른다. 콤보를 이어!" / "Earth rises. Keep the combo!" |
| m06 50222, z0, 66 s | AL: LK 2 + hearts>=2 | 1250/140 | "달 기지까지 중계 고리를 잇자." / "Close the ring to the Moon base." |
| m07 50259, z4, 70 s | TR | 950/190 | "화성 궤도까지 무사히." / "Safely to Mars orbit." |
| m08 50296, z4, 60 s | IR, hearts=1, fuel 1.0 | 950/190 | "캡슐은 단 하나." / "One pod only." |
| m09 50333, z4, 80 s | FV 2 (★2 3, ★3 4) | 950/190 | "별가루로 열병을 일으켜!" / "Spark the antiproton fever!" |
| m10 50370, z4, 75 s | GZ 12 (★2 18, ★3 24) | 950/190 | "태양빛 속 아슬아슬 비행." / "Skim through the sunlight." |
| m11 50407, z1, 64 s | BS canyon (boss window 67-85 s) | 950/190 | "소행성 협곡을 돌파하라!" / "Break through the asteroid canyon!" |
| m12 50444, z5, 62 s | LK 3 (Saturn, Uranus, Neptune relays) | 820/220 | "거인들 사이로 중계선을 잇는다." / "Chain relays between the giants." |

m04 sets `ch4/lox` AFTER the warp (warp calls `szFuelReset`).

## 9. Classic Flight bridge

Hub button "클래식 비행 / Classic Flight" opens `/games/dodge/?from=frontier` (untouched endless rules, ranked as usual). A `goCard` listener posts `{type:'szf:classic',runId,ms,zone,links,graze,comboMax,kind}` once per run. Conversion (hub side, campaign-only):

```
if kind==='ranked' (or daily): // never assist/practice/race
  supply = min(40, floor(ms/10000) + 2*links + 3*actReached)
  daily full rate for first 3 runs, 25% afterward; daily cap 120
  farZone -> map fog: sector shows "surveyed" badge when far>=sector first zone
```
`supply` is a placeholder currency (name/economy owned by the economy role). The 12 min cap is irrelevant; conversion uses min(ms, 400000). Daily patrol (retention): each day the hub picks 3 missions of unlocked sectors with `seed = hash(date, id)` and +50% supply; no leaderboard.

## 10. Different-feeling ops (2 per sector; side ops on the destination's scene)

| S | Op 1 ko / en | Op 2 ko / en |
|---|---|---|
| 1 | 소리 없는 발사 / Silent Launch: IR, z0/60 | 탱커 낚시 / Tanker Catch: PR 70%, use BEAM to pull 2 depots, z0/66 |
| 2 | 먼지 돛 / Dust Sail: FV 2 in 60 s | 바늘귀 / Needle Thread: IR + graze 15 |
| 3 | 고리 슬라롬 / Ring Slalom: CB 15 in ice-band z5 | 중계 마라톤 / Relay Marathon: LK 4, z4/86 |
| 4 | 차가운 연소 / Cold Burn: PR 30%, one tanker | 장비 대여 / Item Loan: start with ION, graze 10 |
| 5 | 광속 지연 / Light Lag: LK 3 (z11/92) with 1 heart | 열병 사슬 / Fever Chain: FV 3 in 80 s |
| 6 | 지옥 산책 / Hell Walk: IR through 405-475 s | 별가루 부자 / Dust Rich: FV 5, z16/100 |
| 7 | 공허 횡단 / Void Crossing: PR 25%, z21/90 | 필라멘트 엮기 / Filament Weave: CB 25 |
| 8 | 마지막 연료 / Last Fuel: PR 20%, z25/90 | 고요 / Stillness: IR + graze 20 in z29 |

## Key numbers

- Tutorial exception: m01-m06 are 50-66 s; all others 60-150 s.
- Estimated total first-clear time: ~75 min; 3-star mastery ~3 h; daily patrol ~5 min.

## Open risks

1. `floorMs/speedCap` and hiding zone planets/labels are mission-kind patches beyond pure SZE hooks; must prove ranked det/hitpath gates unchanged.
2. Spawn grid origin after warp is not bit-identical to the endless course (inferred; needs det-gate run).
3. Warp does not reset hearts/combo/items; `szMissionStart` must set all, and PR/IR need values set after `szFuelReset`.
4. LK needs sat-window timing verification (windows per zone unknown); m03/m12/m24/m27 may need z0/dur tweaks.
5. Tanker detection by `ch4` jump is inferred; add `refuel` emit if flaky.
6. Pace-floor values are unmeasured; require headless Monte-Carlo clear-rate tuning (target 80% TR clears per sector).
7. Bright scenes (s039 etc.) need dim >=.45; s087/s043 have baked streaks that may confuse hazards.

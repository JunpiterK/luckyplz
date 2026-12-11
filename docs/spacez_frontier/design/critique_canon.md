# Critique: canon, physics, trademark, site rules (Space-Z Frontier, 5 design docs)

Reviewer role: canon / physics / trademark critic. Read: loop, campaign, war, story, ux, map_ip, saga bible, CLAUDE.md. Verdict: strong skeleton, **4 blockers** (name sets disagree, travel/time honesty, "capsule" vs uncrewed fleets, Kessler scope), several majors. Every fix below is exact text or a rule.

## 1. Blockers

**B1. Four different faction name sets.** story = Helio Commons / Aphelion League / Proxima Assembly / Listening Choir (#FF9A3C league). ux = Helio Concord / Centauri Assembly / Meridian Choir (#FFB24A). war = Helio / Aphelion / Centauri / Meridian / Kuiper / Trojan (6). Also three UI labels: WAR 연합전 (ux), 링크 워 (war), "bloc" (story).
- Fix: **story.md wins.** Canonical, one place (`SZF_BLOCS` in the shared rules fence):
  `commons #4DA3FF circle H | league #FF9A3C triangle A | assembly #7BE08A square P | choir #E070C0 hexagon L`.
- Seats 5-6 (war has up to 6) are **not blocs**: `free #A8B4C8 diamond F "자유 선단 / Free Hulls"`, `lantern #3FD9C4 pentagon N "등불 선단 / Lantern Fleet"`. Lore line: "unaligned fleets that sign no bloc's doctrine".
- Tab label: `WAR 연합전 / War`; mode title `링크 워 / Link War`; the word "federation" never appears in player text (use 연합 / bloc). Delete "Kuiper" and "Trojan" (see sec 5).

**B2. Reach and travel time are not honest.** Story has blocs, depots and fleets at Orion (1,344 ly), Pillars (6,500 ly), Sgr A* (26,000 ly) and a bloc war there; timeline puts Space-Z at "K+120" (about 2 centuries after 2061). At 0.1 c (grade C/D light-sail class) Proxima takes 42 years, Orion 13,400 years. A physics PhD stops reading at ch6.
- Rule 1 (reach): **blocs, depots, colonies and fleets exist only out to about 25 ly (Proxima 4.2, Sirius 8.6, Altair 16.7, Vega 25).** Beyond that there are only *probe beads* and the Choir's antennas.
- Rule 2: sectors 5-8 beyond Vega (Pleiades onward) are **"Echo runs"**: Lucky flies the Choir's replay of old light (what the net received), not a physical trip. HUD stamp on arrival: `에코 비행 · 오래된 빛 / Echo run - old light`. Nothing in an Echo run claims a colony, depot or bloc fleet.
- Rule 3: print no calendar years; replace "K+120" with "K+400" in the doc. Never print "K+n" in UI either.
- Rule 4: one archive entry #0, grade D, text: `왜 럭키는 이렇게 빨리 가나? 설명하지 않는다. 항법 단축은 사변(D)이고, 이야기는 한 번도 그걸로 풀리지 않는다. / How does Lucky go so fast? Not explained. The shortcut is speculative (D); no plot point is solved by it.`
- Ch6 rewrite (see B2b), ch7: Echo-9 is a *recording* that Choir keeps; "four keys" are four bloc signatures given in the hub before the Echo run, not four fleets at the galactic centre.

**B2b. Nova Truce is physically unjustified.** A supernova at Betelgeuse (about 550-720 ly) is harmless to anything within hundreds of ly of Earth (lethal radius ~ 25 ly), so "beads are moved together" and "League loses a depot" make no sense. Real physics that *is* good: core-collapse neutrinos arrive hours before light (SN 1987A, ~3 h; red supergiants hours to a day).
- Replace ch6 turn: `Choir 중성미자 경보가 별빛보다 몇 시간 앞선다. 네 블록이 처음으로 같은 안테나를 같은 곳에 겨눈다. / The Choir neutrino alert beats the light by hours. For once all four blocs point at the same patch of sky.` Name: **Nova Watch Truce / 초신성 관측 휴전**. Cost line: delete the lost depot; cost is "all four lose a week of tolls".

**B3. "Capsule" is used for drone fleets.** story: fleets are uncrewed drones; capsules hold Lucky (Pod Clause). war strings `recovered: 캡슐 회수 / Capsule recovered` for displaced fleets; ux moment 5: "losing cloud fades to capsules, pods drift out". A drone has no capsule; the Pod Clause is diluted.
- Fix strings: `recovered: 함대 회수 / Fleet recalled`, `recovery_drop: 회수 투하 - 한 번 더! / Tow-back drop - one more go!`; ux moment 5: "the losing cloud is towed out by tugs (small dots drift away)". "Capsule recovered" belongs **only** to Lucky's flight failure (loop `capsule`, campaign debrief).
- war.md "ceil(n/2) returns home": text `절반만 회수됨 / Half recalled; the rest scuttled`. war.md intro "recovered, never destroyed" vs story "drones may be destroyed outside orbits": one rule: *destroyed outside bead zones, recalled inside*. Players never see the word "destroyed"; use `소실 / lost`.

**B4. Kessler scope contradicts war rules.** story: "no kinetic action inside planetary orbits". war: Kessler-protected = node with a Relay/Yard; a Relay in heliocentric open space would be protected by a rule the treaty does not state, and a kinetic fight in open space leaves a debris stream along the lane.
- Treaty text (story + archive #2): `케슬러 조약: 속박된 궤도 안, 그리고 구슬·조선소 반경 1만 km 안에서는 어떤 충돌 행동도 금지. / Kessler Treaty: no kinetic action inside any bound orbit or within 10,000 km of a bead or yard.`
- Rules add-on: a node that saw an open-space kinetic fight cannot take a Relay/Yard for 2 rounds (`debris`, icon: dotted ring). Cheap, physical, and fixes the stalling risk.

## 2. Majors

| # | Problem | Exact fix |
|---|---|---|
| M1 | Relay = "linked nodes obey orders now" reads as faster-than-light command. | Rule text: `중계기는 현지 지휘소다: 상시 명령을 들고 있어 왕복 지연 없이 움직인다. 빛보다 빠른 게 아니다.` / `A relay is a forward desk: it holds standing orders, so no round trip. Not faster than light.` The "light-lag budget" label stays: it is the radius a desk can cover. |
| M2 | war boil-off applied to *unlinked* fleets (25%). Boil-off is a tank property, not a comms one. | Key `k` renamed `strand`. Text: `보급이 끊긴 함대는 부품을 뜯어 버틴다 (-25%) / Cut off from depots, fleets cannibalise parts (-25%)`. Upkeep by T keeps "boil-off" (tank loss grows with tank mass). |
| M3 | Witness Rule (a bead claim needs a living witness) vs Link War (drone fleets flip nodes). | One line in war rules/archive: `링크 워는 '통제'(누가 견인·교란할 수 있나)를 센다. '자격'(조약상 주장)은 증인이 있어야 하므로 전쟁은 투표로 끝난다.` / `Link War scores control (who can tow or jam). Standing (the treaty claim) still needs a witness, so the war ends in a vote, not a conquest.` Also grade the Witness Rule as a **treaty convention**, not physics: signed time-stamps can defeat replay; the rule is political. Archive #7 text must say so (grade C stays, label "convention"). |
| M4 | story ch4 close (Bora): "By the time this lands, it may be late." Breaks the always-consoling control voice. ch5 close (Lucky): "Everyone was right. That's why it hurts." | ch4 close: `답이 늦어도, 우리가 먼저 보내자. / Replies run late. We can still send first.` ch5 close: `다들 옳았어. 그럼 시계부터 맞추자. / Everyone was right. So let's set one clock.` Rule: Bora = fact, then kindness; never a prediction of failure. |
| M5 | Counts disagree: loop 6 chapters x 7 = 42 missions, war 6 fronts F1-F6; story 8 chapters + 12 briefings; campaign 8 sectors, 47 missions. | Canon = **8 chapters / 8 sectors / 47 missions** (campaign). loop pacing tables rescale (needStars over 8 chapters), war fronts become 8 (F7 Gate on m3, F8 Echo skirmish with no persistence), story briefings become 12 *examples*. |
| M6 | m25 "Twin Sunset Colony" at Proxima b (also bark 16 "twin suns"). Proxima b orbits one red dwarf; likely tidally locked. | m25 = `붉은 저녁 정착지 / Red Dusk Settlement`; bark 16: `해가 안 움직여. 하루 종일 저녁이야! / The sun never moves. All day is evening!` (grade B/C). Scene s078 "Twin Sunset World" moves to a **fictional** circumbinary world labelled `가상 행성 / Fictional world`, not Proxima. |
| M7 | Colonies "at every cleared destination (about 30)" incl. nebulae, quasar, black-hole era. Ice Extractor on a nebula or Betelgeuse is nonsense. | Colony allowed only where campaign kind = `colony` or `orbit` around a solid/icy body (about 12: Moon, Mars, Ceres, Europa, Enceladus, Kuiper, Proxima b, red-dusk world...). Everywhere else: one **relay station** (building 4 only). Nebula/dust sites may offer `먼지 수집기 / Dust Scoop` as the ice replacement. |
| M8 | loop PRP cites "electrolysed to H2/O2 (the CH4/LOX logic)". Electrolysis gives H2/O2, not methane. | `물 얼음을 전기분해해 H2/O2. 메탄은 CO2가 있는 곳(화성)에서만 사바티에 반응으로. / Ice electrolysis gives H2/O2. Methane needs CO2 (Mars only, Sabatier).` Space-Z's existing "metalox" gauge stays as the generic fuel icon. |
| M9 | Persistence: war.md "beads go contested after 3 days" vs loop rule 5 "nothing decays or is lost". | `contested` is **visual only** (dashed ring); it never reduces income, count, or score. The "border incident" becomes an optional +DAT bonus. Same goes for streak: keep "-1 per missed day". |
| M10 | Tech tree (hearts to 5, shield, WIPE) conflicts with the 10-07 precedent "no permanent power-ups / no difficulty rise" (map_ip). | Not a violation *if* recorded: the operator's request authorises campaign structure. Add to loop.md: "Operator ruling needed and recorded: tech applies only to `kind:'mission'`, never ranked/daily/challenge/race/versus." Also internal reason `'death'` -> `'pod'` so the word never reaches strings or telemetry. |

## 3. Physics honesty table

| Item | Doc value | Verdict |
|---|---|---|
| Earth-Moon lag | 1.3 s | correct |
| Mars lag | 3-22 min (14 min brief) | correct |
| Jupiter / Saturn | 33-53 / ~80 min | correct (Saturn 68-84) |
| Neptune | ~4 h | correct (4.0-4.2) |
| Oort 100,000 AU | ~1.6 ly, a year | correct |
| Proxima | 4.2 ly, 8.4 y round trip | correct |
| Neutrinos before light | hours | correct (1987A ~3 h) |
| S2 period | ~16 y | correct (16.05) |
| Sun gravity lens 550 AU | grade C | correct (min focal 548 AU) |
| Beyond ~100 ly "no live reply" (archive #23, ch7) | wrong threshold | Live talk already dies past ~1 light-hour. Text: `1광년 밖은 편지, 40광년 밖은 왕복이 한평생. / Past 1 ly it is mail; past ~40 ly the round trip outlasts a lifetime.` |
| Europa colony (m14) | surface "Ice Base" | Surface dose ~5 Sv/day. Name `얼음 아래 기지 / Under-ice Base`, show a shield icon, archive #13 states the dose. |
| Antiproton "fever" | existing item | Honest basis exists: Earth's radiation belt holds measured antiprotons (PAMELA 2011, nanogram total). Archive #10 text: `소량이다 - 전 지구 벨트에 모인 게 나노그램. 가두는 건 펜닝 덫(수 시간~수 개월). 만드는 건 입자가속기(연 나노그램). / Tiny amounts: nanograms in the whole belt; trapped in Penning traps for hours to months; made in accelerators at nanograms per year.` Never sold as fuel for fleets (League "rare tolled fuel" => fine only as a *research sample*, grade B). |
| Lane delta-v | loop: lane jump costs 2-9 PRP; war: moves are free | pick war (free moves); delete the loop sentence. |


## 4. Canon checks

- Nobody dies passes (Pod Clause). Rename internal `death` (M10).
- Finale thesis passes if colony lights in LAST LIGHT fly toward Earth and none outshines the pale dot.
- Saga: LUCKY-1 inheritance is well resolved. Never name INDRA Net in game text; add "Space-Z does not say which of the saga's four endings happened". Cite saga ch13 (orbital-slot war) in archive #2.

## 5. Names and trademark risk (own judgement, not a legal search; run KIPRIS/USPTO/EUIPO before ship)

| Name | Where | Risk | Replacement |
|---|---|---|---|
| Concord (Helio Concord) | ux, loop | High (2024 Sony shooter title, class 9/41) | `Helio Commons / 헬리오 커먼즈` |
| Centauri Assembly | ux, war | High (Babylon 5 "Centauri", Alpha Centauri game) | `Proxima Assembly / 프록시마 의회` |
| Meridian Choir | ux, war | Medium-high (Halo/Meridian marks) | `Listening Choir / 경청 합창단` |
| Kuiper (faction) | war | **High** (Amazon's satellite network is "Kuiper", a relay constellation, exactly our theme) | delete; use `Free Hulls`. Place name "Kuiper belt" in text is fine (astronomy). |
| Trojan | war | Medium (consumer brand + malware) | `Lantern Fleet / 등불 선단` |
| "Galaxy Frontier" (title) | all | Medium: Samsung Galaxy is dominant in KR; Frontier is a common mark | `Space-Z: Relay Frontier / 스페이스-Z: 중계 개척` (slug `/games/frontier/` fine) |
| Neri Aalto | story | Low-medium (Aalto = real surname/university) | `Neri Sayad` |
| Haru Bellamy | story | Low-medium (famous Bellamys) | `Haru Venn` |
| Echo-9 | story | Low (Echo = Amazon device) | `Antiphon-9` (choir term; fits Choir) |
| "warp" in UI | ux streaks | Franchise word | player-facing: "streak" / "jump"; `warp` stays code-only |


## 6. Violence wording vs ad policy

Drone fleets, no humans, no gore: compliant. AdSense restricts graphic violence, not strategy. Still, keep store text, meta description and OG copy at "relay claim strategy".

| Avoid in UI, meta, OG, share text | Use |
|---|---|
| battle, 전투, 교전, attack, raid, conquest, 정복, kill, destroy, weapon | contest 대결, claim 점령(주장), tow-and-jam 견인·교란, push-out 밀어내기, lost 소실 |
| `Battle resolve` screen (ux W8) | `정산 / Resolve` |
| `border incident (raid)` | `경계 점검 / Border check` |
| `blockade` | `통행 제한 / Lane closure` (story ch4 keeps "blockade" only in archive) |
| `elimination` | `관전 전환 / Now watching` (already in strings) |

Meta description (KO/EN, no violence word): `구슬을 이어 은하 중계망을 키우는 우주 개척 + 친구와 링크 워 / Light the beads, grow a galaxy relay net, play Link War with friends.`

## 7. Site rules checklist (additions the docs miss)

1. **Thin-content gate (AdSense).** `/games/frontier/` is a JS shell: it must still carry `lp-game-about` (Korean, 600+ words, info-gain: light-lag table, delta-v, Kessler) plus FAQ schema from the visible `dl.lp-faq` (`inject-game-about.py`, new `CONTENT` entry). `/games/frontier-war/` is a second HTML: either its own 600 words or `noindex` + no sitemap entry. Recommended: **noindex the room page**, canonical to the hub.
2. `<meta name="lp-ad-policy" content="off">` on both pages; ad stubs stay no-ops. `supply_collect` slot is on the hub, which breaks "no ads on home/top": define it after a reward screen only, never on the map.
3. Dodge in mission mode (`?mission=`): hide its `lp-game-about` and footer inside the iframe (duplicate content, and the about block would scroll under the game).
4. Home: add tile via the new-game checklist (`LP_CATS`, `GAMES_*`, I18N names, `LP_TINT_MORE`, `LP_MP_GAMES` badge M for `frontier-war`, `lpGames.js` row with `mp.follow` and the `EXPECT` row, `follow.why`). No blog/tool/lab link anywhere, including the saga archive: summaries only, no "read full text" link (saga bible sec 8 suggests one: forbidden here).
5. i18n: the site follows `luckyplz_lang`. ux ships ko+en complete, ja/zh/es/pt chrome only: acceptable, but state the fallback and keep the visible *body* (`lp-game-about`) Korean, as for all games. Do not add `?lang=` hreflang.
6. Replace emoji glyphs in wireframes (⛽ 🛰 🎁 ⏱) with the planned SVG symbols; emoji render per-device. ux resource set (⚡ energy, ◆ credit, ⬡ supply) conflicts with loop (PRP/ALY/DAT, no energy). Canon = loop; delete the energy icon (also implies gating, banned by loop rule 1).
7. ux W7 order bar lists `hold` and `boost`; war has only move/build/arm. Canon = war.
8. The hub depends on dodge via iframe: a deliberate exception to "no cross-game dependency". Add `cv` (contract version) mismatch handling: hub shows `비행 모듈 업데이트 필요 / Update needed` and reloads once with `_b=`.


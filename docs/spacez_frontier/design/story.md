# Space-Z: Galaxy Frontier — Story Bible (narrative design)

## 1. Premise and timeline

**Pitch.** The net was rebuilt bead by bead. Now four blocs fight over who holds it, and one red panda witness pilot carries a postcard to the edge and back.

| When | Event | Source |
|---|---|---|
| 2002-2061 | Saga: ARGO to Elysium. Ch29 "Kessler" nearly kills the Indra net. Ends on the Great Silence question. | saga bible, ch29/ch39 |
| K0 | First rebuilt **bead** (relay satellite) flies with the red-panda patch. Its name is **LUCKY-1**. Every witness pilot since inherits the call sign. | resolves map_ip weakness 4 |
| K+6 | **Kessler Treaty**: no kinetic action inside any planetary orbit. | ch29 logic |
| K+31 | **Witness Rule**: a bead claim counts only if a living witness, in a capsule, completes the handshake in person. | new |
| ~K+120 | Space-Z. Lucky is the junior witness. | new |

Dates are placeholders. The UI never prints calendar years, only "K+n". The operator must confirm K0 sits after the saga's Cascade and before or near 2061.

**Rules that carry the plot.**
- **Why blocs form.** Past ~5 light-hours (Neptune is ~4 h) no Earth order is timely. Each region runs its own clock.
- **Why Witness Rule.** Remote handshakes can be replayed or spoofed, and a challenge-response over hours of lag cannot be checked in time. A body present at the bead is the only unforgeable timestamp (grade C). This is why a pilot must go, and why Lucky matters.
- **Why they fight over relays.** A relay is a clock. The order of witnessed handshakes decides who spoke first: toll order, fuel priority, treaty standing, and who holds the ear if an answer ever comes.
- **What war is.** Uncrewed drone fleets jam, spoof, out-claim, and tow-and-retune beads. Inside orbits, nothing kinetic. Outside orbits, drones may be destroyed, and a fleet is years of printed hulls, so loss is real. **Pod Clause**: capsules are untouchable anywhere. Nobody dies.
- **UI term.** English generic noun is "bloc" (never "Federation of ...", Star Trek risk). Korean uses 연합.

**Thesis kept.** Every candidate home fails except Earth. The finale ties both questions:

1. **Why they fought.** Each bloc wanted to be holding the ear when an answer came.
2. **Answer to the Silence.** None came.
3. **What the net hears.** Itself: four colours reflecting each other, which is the Indra image.
4. **Closing line.** Lucky: "Turns out home was the best place."

## 2. The four blocs

| id | Name ko / en | Doctrine | Hex | Emblem (simple shapes) | Voice |
|---|---|---|---|---|---|
| commons | 헬리오 커먼즈 / Helio Commons | Every bead carries everyone's traffic. | #4DA3FF | Ring of 6 dots around 1 centre dot | Moderator **Neri Aalto** |
| league | 아펠리온 연맹 / Aphelion League | Whoever hauled it, owns the lane. | #FF9A3C | Two posts and a crossbar (toll gate) | Factor **Kesi Dray** |
| assembly | 프록시마 의회 / Proxima Assembly | Each bead keeps its own sun and clock. | #7BE08A | Circle with an off-centre dot | Speaker **Haru Bellamy** |
| choir | 경청 합창단 / Listening Choir | Hear first, answer later. | #E070C0 | 3 nested arcs opening to the right | Cantor **Ode Maru** |

**Colour notes.**
- League moved from the research's #FFB24A to #FF9A3C to keep clear of postcard gold #FFD86B.
- Commons #4DA3FF stays distinct from HQ cyan #7CE7FF.
- Lucky red and Choir pink-rose are kept apart on purpose.

**Why each is right (own view).**
- **Commons** — Slow consensus is how nobody gets stranded. Ancient Earth's mistake was fast winners. *"Slow is how nobody gets left."* / "느린 건 아무도 두고 가지 않는 방법이야."
- **League** — The lane exists because League hulls hauled ice for 20 years. Free passage means free-riding on their risk. *"Ice is hauled, not found."* / "얼음은 발견이 아니라 운반이야."
- **Assembly** — Orders take 4.2 years each way. Obeying Earth is governing by ghosts. *"Four years is long to wait for permission."* / "허락을 4년 기다리라고?"
- **Choir** — A bead that talks first drowns the faint thing the deep antennas came to hear. *"Answer after you have heard."* / "들은 다음에 대답해."

**Trademark check (done from my own knowledge, not a legal search).** I screened every name against Star Trek, Star Wars, Babylon 5, Halo, Mass Effect, EVE, Stellaris, Alpha Centauri (the game), and the site's no-brand rule.
- Dropped "Centauri Assembly" (game and TV marks) and "Meridian Choir" (common corporate mark).
- Dropped "Concord".
- "Aphelion", "Proxima", "Helio", "Commons" are common astronomy or civic nouns, but Helio and Aphelion have minor product uses.
- Person names are invented and match no one I know. "Kessler" is a scientific term.
- **Run a KIPRIS/USPTO/EUIPO search before shipping.**

## 3. Cast

| Who | Role | Wants | Fears |
|---|---|---|---|
| **Lucky (LUCKY-1)** | Red panda, junior witness. Short, cheerful. | Light all the beads, be home for dinner. | Silence: a bead that never answers. |
| **Bora** (보라), call sign HOME | Earth control voice, calm, always consoling. | Everyone back safe. | Being minutes behind the people she guides. |
| **Oruna** | Old debris keeper who towed the first capsules. | No second Cascade. | One careless kinetic hit. |
| **Tern** | League witness pilot, Lucky's rival and later partner. | Prove League witnesses are not cheats. | Being only a tool of the toll. |
| **Echo-9** | Choir relay mind at the galactic hub. Speaks only what it heard long ago. | To be answered once. | Its own echo. |

Each bloc voice above recurs in war-mode proclamations. Lucky is neutral in the campaign. The player in war mode sponsors one colour, but never fires on a capsule.

## 4. Chapters (Earth outward)

Backdrops are `s###` ids from bible.json.

| # | Sector, backdrop | Situation | Turn | Cost | Now the player wants |
|---|---|---|---|---|---|
| 1 | **First Bead** — Earth, Moon (s016, s098, s020) | 12 beads dark. Four regional desks share Earth's clock. | Lucky relights the Moon bead. | First capsule recovery. Oruna tows Lucky home. | Light the rest. |
| 2 | **Red Windows** — Mars (s024) | Domes are comfortable. Orders arrive 3 to 22 minutes late. | Lucky acts before Bora's order lands, and is right. | Earth's authority begins to fray. | Keep the domes talking. |
| 3 | **The Price of Ice** — Belt, Jupiter, Saturn (s087, s014, s092, s002) | Depots make fuel. League declares tolls. | Tern wins a legal claim from Lucky. | A League drone fleet lost outside orbit: 8 years of hulls. | Fair passage. |
| 4 | **Four Years Late** — Kuiper, Oort, Proxima (s058, s043, s078) | Proxima's reply is 4.2 years old. The Assembly refuses orders. | **The war opens.** First blockade of Proxima. | Lucky must choose: carry the reply home or link the bead. | Stop it before the next message lands. |
| 5 | **The Cancelled Call** — Sirius, Vega, Pleiades (s021, s033, s026) | The blockade answered a distress call. | **Reversal.** The call was cancelled three years before the blockade; the cancel was in transit. Nobody lied. | The original LUCKY-1 bead is retuned by a jam cascade and goes dark. Bora's stand-down order arrives after a fleet clash. | A clock all four can accept. |
| 6 | **Lights in the Dust** — Orion, Horsehead, Pillars, Betelgeuse (s007, s001, s012, s009) | Gas and ice feed all four blocs. | Choir's neutrino listeners warn of a nova hours before the light. **Nova Truce**: beads are moved together. | League loses a depot. | Keep the truce alive. |
| 7 | **The Gate** — Galactic centre (s100, s067) | One hub, four keys. Handshake needs four colours at once. | Tern co-witnesses. | Lucky's propellant is gone. Past ~100 ly, replies are only one-way postcards, so Bora cannot answer. | Get home. |
| 8 | **Last Bead** — Rim, Void, Andromeda, Edge (s003, s074, s057, s063) | The net asks its one question. | Silence. The net hears four colours reflecting each other. | A trip back with no live voice. | Postcard home. |

**Ch5 reversal.** All sides were right. The war is a lag artifact, so there is no villain to defeat, only a clock to build. This also feeds the mid-game war mode: front scenarios replay the same artifact from each bloc's view.

**Ch8 ending.** LAST LIGHT shows one light per colony founded, in bloc colour, flying to the pale blue dot. Then the stamp "LAST POSTCARD" and the closing line.

**Post-ending retention.** A daily "Home stamp" and seasonal fronts unlock. Far colonies "mail" postcards after a lag scaled to real days (1, 3, or 7). The lag is the reason to return tomorrow.

## 5. Chapter lines (each at most 40 Korean characters)

| # | Open (ko / en) | Close (ko / en) |
|---|---|---|
| 1 | 첫 구슬, 내가 켠다! 다녀올게, 지구야! / First bead, I'm lighting it! Back soon, Earth! | 구슬 1호 점등 확인. 수고했어, 럭키. / Bead one is lit. Good work, Lucky. |
| 2 | 붉은 창문이 켜졌어! 화성이다! / Red windows are on! Hello, Mars! | 내 지시가 늦었어. 네 판단이 맞았다. / My order came late. Your call was right. |
| 3 | 얼음이 연료래! 진짜 신기해! / Ice is fuel! That's so cool! | 그들의 계산도 틀리진 않았어. / Their math isn't wrong either. |
| 4 | 답장이 오고 있어. 4년 걸려서! / A reply is coming. It took four years! | 이 말이 닿을 땐, 이미 늦을 거야. / By the time this lands, it may be late. |
| 5 | 잠깐, 이 구조 신호... 취소됐잖아? / Wait, this distress call... was cancelled? | 다들 옳았어. 그래서 더 아파. / Everyone was right. That's why it hurts. |
| 6 | 별이 곧 터진대! 먼저 알려야 해! / A star's about to blow! Warn everyone! | 처음으로 네 색이 한 줄에 섰다. / For once, four colours stand in one line. |
| 7 | 문이 네 개야. 열쇠도 네 개! / Four doors, four keys! | 관제소, 들려? ...2만 6천 년 뒤에 듣겠네. / Control, hear me? ...In 26,000 years. |
| 8 | 여긴 끝이 아니라 가장자리야. / This isn't an end. It's an edge. | 알고 보니, 집이 제일 좋은 곳이었어. / Turns out home was the best place. |

Open lines: Lucky. Ch 2/3/4/5 close: Bora, Bora, Bora, Lucky. Ch 6 close: Bora. Ch 7 and 8 close: Lucky.

## 6. Twelve mission briefings (title, max 2 lines)

| # | Title ko / en | Line ko / en |
|---|---|---|
| 1 | 달 구슬 재점등 / Relight the Moon Bead | 꺼진 구슬 하나. 네가 가장 가깝다. / One dark bead. You're closest. |
| 2 | 늦은 명령 / Late Orders | 관제 지시는 14분 뒤 도착. 먼저 판단해. / Orders land in 14 minutes. Decide first. |
| 3 | 얼음 탱커 호위 / Escort the Ice Tankers | 탱커 셋이 통행료 구간을 지난다. 연료가 생명선. / Three tankers cross a toll lane. Fuel is the lifeline. |
| 4 | 증인 대결 / Witness Duel | 같은 구슬, 두 증인. 먼저 닿는 쪽이 이긴다. / One bead, two witnesses. First to link wins. |
| 5 | 봉쇄선 돌파 / Run the Blockade | 드론 함대가 길을 막았다. 캡슐은 건드릴 수 없다. / Drone fleets block the lane. Capsules are untouchable. |
| 6 | 4년 전 소식 / News from Four Years Ago | 지금 온 메시지는 4년 묵었다. 서둘러 읽자. / Today's message is four years old. Read it fast. |
| 7 | 교란 해제 / Clear the Jam | 재밍 구름 속 구슬을 다시 잇는다. / Reconnect a bead inside a jamming cloud. |
| 8 | 초신성 경보 / Nova Warning | 중성미자가 먼저 온다. 빛은 몇 시간 뒤. / Neutrinos arrive first. Light follows hours later. |
| 9 | 먼지 속 깃발 / Flag in the Dust | 성운 안 구슬 셋을 이어 구역을 지킨다. / Link three beads in the nebula to hold the sector. |
| 10 | 중력 관문 / Gravity Gate | 궤도 별 사이를 한 번에 미끄러진다. / Slip between the orbiting stars in one pass. |
| 11 | 네 서명 / Four Signatures | 네 색이 동시에 닿아야 열린다. / It opens only when four colours land together. |
| 12 | 엽서 배달 / Postcard Run | 답이 없어도 보낸다. 집이 읽어 줄 테니. / No answer yet. Send it. Home will read it. |

## 7. Opt-in archive: 24 entries

Grades: A real, B demonstrated, C plausible, D speculative. Bodies are written later, ko and en. Titles here are final.

| # | Title ko / en | Content note | Grade |
|---|---|---|---|
| 1 | 광속 지연표 / Light-Lag Table | Earth-Moon 1.3 s, Mars 3-22 min, Neptune ~4 h, Proxima 4.2 y. | A |
| 2 | 케슬러 연쇄 / Kessler Cascade | One fragment seeds more; why orbits are treaty zones. | A |
| 3 | 구슬이란 / What a Bead Is | Relay satellite; Indra's net as metaphor. | A |
| 4 | 얼음에서 연료로 / Ice to Fuel | Electrolysis and in-situ resource use. | B |
| 5 | 델타-브이 예산 / Delta-v Budget | Rocket equation; why tankers exist. | A |
| 6 | 추진제 증발 / Propellant Boil-Off | Cold storage and loss in space. | A |
| 7 | 증인 규칙 / Witness Rule | Presence as timestamp; replay attacks. | C |
| 8 | 중력 도움 / Gravity Assist | Borrowing a planet's motion. | A |
| 9 | 이온 추진 / Ion Thrust | High efficiency, low thrust. | A |
| 10 | 반양성자 덫 / Antiproton Trap | Penning trap; microscopic quantities. | B |
| 11 | 화성의 산소 / Mars Oxygen | Oxygen from CO2 demonstrated on Mars. | B |
| 12 | 달의 그늘 얼음 / Shadowed Moon Ice | Permanently shadowed crater ice. | A |
| 13 | 목성 방사선대 / Jupiter's Belts | Why the Jupiter bead orbits far. | A |
| 14 | 엔셀라두스 분출 / Enceladus Plumes | Ocean spray sampled by flyby. | A |
| 15 | 프록시마 b / Proxima b | Nearest known exoplanet; habitability unknown. | A |
| 16 | 광돛 탐사선 / Light-Sail Probes | Tiny sails; interstellar use unproven. | C |
| 17 | 빛보다 먼저 오는 중성미자 / Neutrinos Before Light | Core-collapse neutrinos precede the light, as seen in 1987. | A |
| 18 | 성운의 먼지와 얼음 / Nebula Dust and Ice | Raw material for new worlds. | A |
| 19 | S2 별 / The S2 Star | Orbits the galactic centre in ~16 years. | A |
| 20 | 태양 중력 렌즈 / Solar Gravity Lens | A relay at ~550 AU could use the Sun as a lens. | C |
| 21 | 위대한 침묵 / The Great Silence | Fermi's question; answers are open. | D |
| 22 | 거대 필터 / The Great Filter | A hypothesis, not a finding. | D |
| 23 | 한 방향 엽서 / One-Way Postcards | Beyond ~100 ly, messages only, no live reply. | C |
| 24 | 창백한 푸른 점 / Pale Blue Dot | The 1990 image of Earth from 6 billion km. | A |

## 8. Twenty barks (battle 1-12, colony 13-20)

| # | ko / en |
|---|---|
| 1 | 구슬 점등! 우리 색이야! / Bead lit! That one's ours! |
| 2 | 한발 늦었어. 다음 구슬! / One step late. Next bead! |
| 3 | 신호가 지직거려. 재밍이다! / Signal's fuzzy. Jammed! |
| 4 | 저 응답, 가짜 같은데? / That reply looks fake. |
| 5 | 드론 하나 소실. 캡슐은 무사! / Drone lost. Capsule's safe! |
| 6 | 궤도 안이야. 조약선 지켜! / Inside orbit. Hold the treaty line! |
| 7 | 캡슐은 건드리지 마! 조항이야! / Hands off capsules! It's the clause! |
| 8 | 구슬이 끌려가고 있어! / They're towing our bead! |
| 9 | 후퇴. 선체는 다시 찍으면 돼. / Pulling back. Hulls can be reprinted. |
| 10 | 휴전 신호 확인. 숨 돌리자. / Truce signal received. Breathe. |
| 11 | 명령이 한 시간 뒤에 닿아! / That order lands in an hour! |
| 12 | 봉쇄 해제! 길이 열렸어! / Blockade lifted! Lane's open! |
| 13 | 보급 상자 도착! 고맙다고 전해! / Supply crate in! Say thanks! |
| 14 | 돔에 불이 켜졌어. 따뜻해 보여. / Dome lights on. Looks warm. |
| 15 | 탱크 가득! 멀리 갈 수 있어. / Tanks full! We can go far. |
| 16 | 창밖엔 쌍둥이 해. 저녁이 두 번! / Twin suns outside. Two sunsets! |
| 17 | 답장은 4년 뒤야. 그래도 쓸게. / The reply takes four years. I'll write anyway. |
| 18 | 우리 돔이 저쪽 색이 됐어. / Our dome just turned their colour. |
| 19 | 새 돔 착공! 구슬이 하나 더! / New dome breaking ground! One more bead! |
| 20 | 집 소식 있어? 지구는 잘 있대? / Any news from home? Is Earth okay? |

**String record shape.**
```json
{"id":"b07","who":"lucky|bora|neri|kesi|haru|ode","face":"happy","ko":"...","en":"...","budget":"zone-arrival"}
```
- `who` picks the voice register and portrait.
- `face` uses Space-Z's existing face table.
- `budget` reuses the 2-lines-per-act rule.
- Any string longer than 40 Korean characters fails the build.

## 9. Tone rules and do-not-write

**Rules.**
1. **Lucky** — at most 40 characters, one idea, an exclamation allowed. Curiosity first, fear second.
2. **Bora and control** — calm, consoling, plain. No exclamation marks. She states a fact, then a kindness.
3. **Blocs** — each speaks only its own one-line doctrine. Never insult another bloc. Every side gets its reason.
4. **Numbers and icons first.** Story text is a banner or a postcard. Anything longer lives in the archive, opt-in.
5. **Lag is the antagonist.** When something goes wrong, it is a delay, a missed timestamp, or a stale message.
6. **Failure** = "capsule recovery". Warm, never punishing.
7. **Science** — name real things plainly. Archive grades appear only in the archive.

**Do not write.**
- Death, injury, or crewed warship battles. Drones and hulls are lost, never people.
- Any hit on a capsule.
- A villain, a conspiracy, or a bloc that is simply wrong.
- Wings, propellers, or sound in vacuum. No "engines roar".
- Real people, companies, ships, or franchise terms (no "Federation of Planets", "Force", "warp").
- A resolution by D-grade technology.
- Anything that implies Earth should be left behind, or that a colony beats home.
- Walls of text on a gameplay screen.
- Humans as protagonists. Lucky stays the pilot.

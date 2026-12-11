# Critique: fun, first impression, retention (Space-Z: Galaxy Frontier)

Reviewer role: casual Korean phone user from a chat link (persona A, gives 10 seconds), and the same person the next day (persona B). Docs read: loop, campaign, war, story, ux. Verdict first, then the 12 ranked changes, then the 3 cuts.

## Verdict

The foundation is strong. The 60-character text rule, the "nobody dies" tone, the idempotent result handoff, and the free-and-no-pay-to-win stance are all right. The risk is not missing features. It is **scope that is five games wide** (47 missions, 12 tech nodes, 4 buildings, 3 maps, 6 fronts, 4 blocs, 24 archive entries, 20 barks) while the part a stranger touches in the first 90 seconds is still "the old dodge game with a new picture behind it". Three places will lose people:

1. **Seconds 3-60**: a forced 40-50 s "TR transit" flight whose goal is "survive". It is the weakest mission type in the set and it is the only one every player sees.
2. **Missions 7-47**: nine goal types that are all the same verb (dodge) with a different counter. A player will feel "same game, bigger number" by mission 8.
3. **War round 1**: the rules card has ~12 interacting concepts (lanes, light-lag budget, lagged orders, Kessler orbit push-out, open-space damage, 1.25 defender, dice, garrison, jam, boil-off, upkeep, underdog fuel). The docs call it understandable; it is not, in one round, for a phone player.

There are also hard contradictions between the docs that will cost build time if not settled now (change 12).

---

## The 12 changes, ranked by impact

### 1. Make the first 60 seconds a scripted set piece, not "survive 50 s" (blocker)
Now: LAUNCH -> m01 = TR, survive 50 s with a finger icon. A transit that asks for nothing is the least fun thing in the game, and it is the first thing seen.
Change:
- m01 becomes **"Light the first bead"**: a 45 s flight with a fixed, hand-placed 3-beat script. 0-12 s: gentle rocks, the player learns drag. 12-30 s: three close rocks in a row that give a guaranteed graze with a visible ring-pop and a +1 chime (teaches the one verb that scores). 30-45 s: the Moon relay bead appears ahead; flying through it triggers the relay beam line from Earth to the Moon (the doc's own best visual, moment 4). Win = beam lit. No fail state in m01 (rocks cannot reduce hearts below 1; the "hit" is only a flash).
- Result screen is the same 4 seconds as the doc, but the **first colony founding plays immediately after** (free, one tap, loop.md 1:45) so by ~90 s the player has seen: a flight, a graze pop, a beam, a colony drop with city lights. That is the "impressed in 10 seconds" bar moved to where the player is actually playing.
- Tap on LAUNCH must start the flight within 1.2 s. The pre-flight warp (moment 2, 2 s) is fine; the 8 s timeout cover is not allowed to show on first run, so prefetch the dodge iframe silently while the title animates.

### 2. Every sector gets one visible, playable twist; cap the mission list at what has one (blocker)
Now: campaign.md section 4 gives 9 goal types, but 7 of them are "do the normal thing N times" (LK, GZ, FV, CB are counters over the same dodging). m07, m18, m23, m30, m35, m41 are all plain TR. Section 6 admits floorMs/speedCap only **ease**, so later sectors are sparser, not different.
Change (concrete, uses systems already in the engine map):
- One **signature mutator per sector**, visible on screen and named by one icon in the brief: S1 none (teaching), S2 dust haze (a darkening vignette cuts visibility to ~70%, existing dim layer), S3 ring slalom (rocks arrive in tilted bands, uses the spawn grid direction), S4 cold fuel (boil-off drain x1.5, the PR gauge matters in every mission there), S5 lag beads (relay beads appear with a 1.5 s "ghost" before becoming real, you chase the ghost), S6 hell weather (405-475 s window, already the hardest stretch, make it the set piece), S7 lensing (bright arc that curves bullets, display-only plus the speedCap), S8 stillness (almost nothing spawns, graze-only scoring, quiet music).
- Each mission in the hub shows a **2-icon chip: goal + mutator**. Persona B can then choose by taste.
- Replace 5 of the 8 "TR" missions with mixed goals (AL) or a boss. TR stays only as m01-adjacent filler and the epilogue.

### 3. Teach war in layers; first match has 2 rules, not 12 (blocker)
Now: F1 "Backyard" already includes relay linking, lag, garrison, Kessler, dice, upkeep.
Change: war front F1 plays on a 7-node cut-down m1 with **only move + claim** (nodes flip when you stand alone there; bigger stack wins; ties bounce). No dice, no upkeep, no lag. F2 adds **relay net** (unlinked nodes grey out - the signature idea; one new rule). F3 adds **arm at a Yard**. F4 adds **orbit push-out (Kessler)** and the open-space damage split. F5 adds lagged orders and boil-off. Each new rule is introduced with a one-line toast plus a pulsing icon, never a card. `szfRules` takes a `rules` bitmask (`mods` already exists) so this costs one flag per rule. Online/skirmish uses the full set, and the lobby default for a first-time visitor is the F1 rule level.
Also: **show the outcome before lock-in**. A ghost arrow per order plus a green/amber/red ring on the destination (win / even / lose by current strengths, ignoring the die) turns "I guess?" into a decision and kills the need to explain 1.25x and dice. Round-end recap is 3 icons (flipped, cut, lost), not a log.

### 4. Cut the war to 8 rounds for first play and 10 max; make round 10 tense by design (major)
Now: default 14 rounds at 35 s, 8-13 minutes. A chat-link newcomer will not invest 10 minutes in a strategy game they have not understood. Also nothing in the rules forces tension late: income grows steadily, battles in orbit do no damage, so late rounds risk stalling (the doc itself lists stand-offs as a key risk).
Change:
- Default **8 rounds / 25 s** (about 4 minutes), 12 as an option. Solo F1-F2 use 6.
- Add a **shrinking-net clock**: from round R-3, one lane per round (chosen by seed, shown on the map one round ahead as a dashed warning) goes dark. By the last two rounds the map is smaller and every cut matters. This guarantees contested endings with no new rule for players to learn (it is a visible event, not an order).
- Replace "3*linkedHubs + linkedNodes + floor(T/4)" with the **only thing shown**: a lit-hub count per colour at the top. If a player cannot read the score from the header in 1 second it is too complex.

### 5. Make the colony layer a toy first and a spreadsheet never (major)
Now: loop.md 3 is formulas (`30*1.25^n`, level costs, rate x level, relay +2% each capped +30%, offline caps 8-12h). The player-visible output is "city lights" and "a beam". Founding is a 4-icon choice with an obvious best answer (ice, per the "suggested" glow).
Change:
- **Colony = one living planet card you can poke.** Tap a colony: a 3-second vignette (dome lights, ice plume, dish sweep) plus a one-line postcard. No upgrade screen on the card itself; the upgrade is one big `+` button showing the single cost number.
- Cut buildings to **3** (ice, foundry, observatory) and **fold Relay Tower's network bonus into the colony level itself** (each level adds a beam segment to Earth). Four buildings with a hidden network formula is the "optimise it" trap. Keep the visible beam.
- The founding choice must be a real decision: each destination has a **fixed resource lean** shown by 2 small icons (Europa leans ice, Ceres leans foundry). Wrong-fit buildings produce 60%. Now the 4-icon tap means something.
- **Postcards from colonies** (story.md puts these post-ending; move them to day 1): 1-3 real days after founding, a colony "mails" a postcard (a small image from its vista + 1 line + 5 DAT). This is the best return hook in the docs and is wasted behind the ending.

### 6. Fix the return-tomorrow loop: a visible timer on the first screen, one social artifact (major)
Now: pod per 24 h at a fixed UTC hour, stored up to 3; a daily "net sweep" tap; daily contracts that give 15 ALY; weekly front. All are polite, none is a reason to open the page at 8 pm.
Change:
- The Title screen for a returning player shows **one live item**: the Earth pod streak with a countdown, or "3 colonies ready" with their light-up. Never a modal.
- The pod window should be **local-time anchored (about 20:00 KST, configurable)** rather than UTC; "next window in 3:12" is a better hook than a number.
- **One daily seeded mission shared by everyone** (the "daily patrol" in campaign.md section 9 is 3 missions with a separate currency; use one, with a star target and a result share card). A seed-based challenge is the only reason to message a friend.
- **Share card = a rendered image of your relay net** (canvas toBlob, 1080x1350 over your top vista with colony dots and beams, 1 line of text). This doubles as marketing (an OG-like image in chat). Result screen has one share button. Cost: 1 canvas pass.
- No notifications exist; do not design as if they do. The title tab-title can read "Pod ready" via `document.title` only when the page is open.

### 7. Settle one currency set (major)
ux.md top bar shows ⚡ ◆ ⬡ (energy, credit, supply). loop.md has PRP/ALY/DAT. campaign.md section 9 adds "supply" as a placeholder. The wireframes, the economy, and the classic bridge describe three different economies. Casual players cannot handle more than 3 glyphs.
Change: **exactly three resources**: PRP (fuel), ALY (build), DAT (research). Drop energy, credit, and the extra supply. The classic-flight bridge pays DAT only (`min(40, ...)` as DAT, daily cap 40), which also gives Space-Z veterans a reason to open the hub. Add that choice to loop.md and delete the other two.

### 8. Make the flight itself look like travel (major)
Now: the vista is a static backdrop with "driftPx 120". The prime visual asset is 600x1200 (twice the screen height) yet it only drifts 120 px.
Change:
- **Pan the whole 1200 px across the mission** (top to bottom over the run, linear in `rel/capMs`). The player visibly travels through the scene: the hero object (planet, nebula pillar) slides past. Costs one translate per frame on one image, no engine change beyond the layer.
- **Arrival shot** in the last 4 s of a win: a slow 1.0->1.12 push on the vista, the HUD dims, and the goal object (relay, colony) lights as the result appears. The cut to Result then feels like arriving, not like a menu.
- Brightness guard: each scene carries a `dim` already; add an automatic **bullet-contrast check at build time** (bible palette luminance vs bullet colour) so bright scenes (s039, s087, s043) never make hazards unreadable. This is cheaper than finding it in playtesting.

### 9. Differentiate the chat-link arrival (major)
ux.md forces a 40 s tutorial flight even for `?r=room` war invites, with a skip. A friend sending a war room link wants to be in the room in 5 seconds. The docs flag this as a risk and leave it open.
Change: **invite links skip the title and tutorial**, show a 2-round "learn by doing" war match (F1 rules, no explanation text, the ghost-outcome rings from change 3), then offer the flight. Flight links (`?m=m05`, challenge seed) skip straight into the mission with the 3-second brief. Only the cold homepage visitor gets the m01 set piece.

### 10. Cut the mercy and tuning walls to one visible rule (minor)
Anti-frustration section is good but over-specified: reward formula, a recovery drone offered after 2 fails, auto-applied after 4, 0.25+0.5*progress. Keep the behaviour, drop the explanation: after 2 fails show **one chip, "Recovery Drone", on the brief, default on** (stars capped at 2, shown as a small lock icon on the 3rd star). Players should never need to know the formula.

### 11. Put a face and a reaction on everything that happens (minor)
Story is strong on tone, but barks are only written for war and colonies. Lucky should react to the 4 moments players repeat: first graze of a run (a tiny grin pop), low fuel (worried), boss start (wide eyes), result (3-pose avatar already planned). These are 3-pose sprites, not text. A mascot that reacts per second is worth more than 12 mission briefs.

### 12. Reconcile contradictions before building (blocker for engineering, cheap to fix)
- **Blocs**: story.md has 4 (Helio Commons, Aphelion League, Proxima Assembly, Listening Choir, hexes differ); ux.md has 4 with different names (Concord, Centauri, Meridian); war.md has 6 (Helio, Aphelion, Centauri, Meridian, Kuiper, Trojan). The story already dropped Centauri and Meridian over trademark risk. Pick the story's 4, make the 5th/6th seats **colour variants of the same four** or neutral drones. Fix ux.md and war.md strings.
- **Chapters**: loop.md says 6 chapters x 7 = 42 missions; campaign.md says 8 sectors, 47 missions; story.md has 8 chapters. Use 8 sectors; update loop.md pacing numbers.
- **Star gates**: loop.md `needStars` vs campaign.md "2 stars on finale and 60% of sector stars". Use campaign.md; drop the loop.md star numbers and keep the DAT alternate path.
- **Time of first colony**: loop.md has it free after m01; ux.md lists COLONY locked until later. Unlock COLONY after m01.

---

## The three things to cut entirely

1. **Persistent war beads, "contested after 3 days", and border incidents** (war.md section 12). It is a second persistence system that punishes absence, which contradicts the project's own "no punishment, nothing decays" rule. The return hook it provides is already covered by pods, postcards, and the daily seed. Delete the `war.fr[*].b` data and the `szf_save` fields with it.
2. **The 12-node tech tree as specified (hearts to 5, shield every mission, wipe, tanker timing, drift grace), plus the second branch of free respec rules.** Stacking hearts 5 + shield + wipe flattens every later mission (loop.md's own risk) and forces re-tuning each of the 47 missions against the full tree. Replace with **4 cosmetic-plus-comfort nodes** (a 4th heart, 2.5 s invulnerability, bigger antenna window, a +20% DAT bonus) so difficulty stays authored.
3. **v1 scope for sectors 7-8, the 16 side ops, map m3, the `genMap` generator, and the L3 lookahead bot.** None of them is needed to prove the game is fun. Ship chapters 1-5, F1-F4, maps m1-m2, L1-L2 bots, and the 8 mutators of sectors 1-5. The generator and L3 are the highest-risk engineering items (150 ms lookahead on old phones, symmetry rejection loops) and sit behind a mode few players will reach. Sectors 6-8 (nebulae, Andromeda, the ending) are the payoff, so keep their **ending sequence** as a v1.1 drop with the story's final postcard, not the 20 missions in front of it.

---

## What I would test first (in order, 1 day each)

1. A 45 s scripted m01 with the beam + colony drop, on a mid-range Android, over a chat link. Time to first smile is the metric.
2. War F1 at 2 rules, 6 rounds, with the ghost-outcome rings, 5 people who have never seen it, no verbal help. If 3 of 5 cannot say why they lost round 1, simplify further.
3. Three missions with three different sector mutators, played back to back. If they do not feel different with the sound off, the mutator is not visible enough.
4. A returning-player title screen with the live pod timer and a postcard, tested on day 2.

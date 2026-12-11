# Space-Z: Galaxy Frontier - UX and Visual Direction

Scope: `/games/frontier/` hub, portrait phone first (360x640 floor). Strings are `ko / en`. Ids (`MAP`, `s045`) are code, never shown raw.

## 1. Screens and navigation

**Bottom tabs (4, 56 px + safe-area):** `MAP 은하 / Galaxy` - `COLONY 식민지 / Colonies` - `WAR 연합전 / War` - `BASE 기지 / Base` (tech, archive, settings, save code live inside BASE as a 2x2 icon grid).

| # | Screen | Kind | Entered from | Back |
|---|---|---|---|---|
| 1 | Title | full | URL | - |
| 2 | Galaxy map (tab MAP) | canvas + DOM | title, tabs | - |
| 3 | Sector (chapter zoom) | canvas layer | tap chapter ring | pinch-out / back |
| 4 | Destination sheet | bottom sheet 70% over portrait vista | tap node | swipe down |
| 5 | Briefing | sheet step 2 (loadout) | `GO` | back chevron |
| 6 | Flight | iframe overlay, z 9999 | `LAUNCH` | ESC/back = pause menu |
| 7 | Result | full over vista | iframe message | `OK` |
| 8 | Colony (tab) | DOM list + detail sheet | tab, result | sheet down |
| 9 | Tech (in BASE) | DOM tree | BASE | back |
| 10 | War room (tab) | canvas star map + DOM order bar | tab | - |
| 11 | Battle resolve | full canvas | end of orders | auto then `OK` |
| 12 | Archive (in BASE) | DOM text | BASE | back |
| 13 | Settings (in BASE) | sheet | BASE | down |

Model: one hash router `#map | #sec=3 | #node=s045 | #brief=s045 | #colony | #war | #base/archive`. Browser back pops sheets first, then sectors, then tabs, never leaves the page until MAP root; at root a second back within 2 s exits (toast `한 번 더 누르면 나가요 / Back again to exit`). Pushing state only for sheets and sectors, not tab switches (replaceState).

## 2. Wireframes (360x640, `#` = tap target >= 44 px)

Common: top bar 44 px (status), content, tab bar 56 px.

**W1 Title / first open**
```
+------------------------------+ 0
|                              |
|   [vista s055 aurora, full]  |
|          LUCKY-1 (panda)     | 120-300 hero canvas
|     SPACE-Z  FRONTIER        | 36px logo, 320
|                              |
|  ####### ▶ 출발 / LAUNCH ####| 520-584  (pulses)
|  [KO|EN]  [🔊]  [save code]  | 596-640 icon row 44px
+------------------------------+
```
Returning player: LAUNCH becomes `이어하기 / Continue` plus a 1-line `Day 5 · 3 colonies · +120 ◆`.

**W2 Galaxy map**
```
+------------------------------+
|# ⚡12  ◆480  ⬡36   [⚙]       | 0-44  resources + settings
|                              |
|     (canvas: map layers)     | 44-584
|   ○ node  ○--○ lane  ◎ you   |
|                              |
|  [# s045 card: thumb|name|★]| 520-576 "next target" chip
+------------------------------+
|# MAP  # COLONY  # WAR  # BASE| 584-640
```
Map pans by drag; nodes 44 px hit radius even when drawn 18 px.

**W3 Destination sheet** (over portrait vista, full-bleed behind, darkened 35%)
```
|  [vista s045, top 60% visible]| 0-300 hero, name 28px bottom-left
|  ⌄ drag handle               |
|  ┌ 지구 저궤도 · Earth Orbit ┐ | 300  sheet 340-640, radius 20
|  ★★☆   ⏱ 2:10   ⛽ 40       | stats row, icons+numbers only
|  ◆ +60  ⬡ +8   🎁 ×1        | rewards row
|  #[ 임무 / MISSION ]  [loadout]| 520-580 primary full width
```

**W4 Briefing / loadout** (sheet step 2): 3 slot icons (hull, core, relay kit) 72 px each at y=360, current stat bars under each (numbers), `LAUNCH ▶` 56 px. One sentence max for the mission goal, with a glyph (`🛰 ×3`).

**W5 Result**
```
|  [vista, blurred 30% dim]    |
|        ★ ★ ☆   (stamp)       | 90-200, stars pop 0.15s apart
|  🛰 3/3   ⏱ 1:48   ✦ 0 hits | 220 three stat chips
|  +◆60  +⬡8  (count-up)       | 290
|  [colony card: unlocked slot]| 360-440 only if new
|  #[ 다음 / NEXT ]  #[ ↻ ]    | 500-560
|  (ad-break hook here: no-op) |
```

**W6 Colony tab**
```
|# ⬡ supply 36/60  ⏱ 02:14    | 0-44
|  [ big colony card, vista    | 52-300 top-3:4 crop of home scene
|    + emblem + state icon ]   |
|  [# collect ⬡ +18  (pulse)]  | 310-366 once per 4h, cap 12h
|  [row][row][row] 64px each   | 376-584 other colonies, swipe
```

**W7 War room**
```
|# ⏳ 순서 3/3  ⏱ 0:42  ◐◑◒◓   | 0-44 orders left, timer, 4 faction pips
|  (canvas star map, 7-14 nodes)| 44-470
|  selected: fleet 12▲ → node  |
|  [lane arrow preview]        |
|  ┌ order bar ───────────────┐| 470-584 drag fleet icons: ▶ move,
|  │ #move #hold #link #boost │| ◎ hold, ⌁ relay-link, ⇧ reinforce
|  └──────────────────────────┘|
|        #[ 확정 / LOCK IN ]   | 540-584 (in bar row)
```

**W8 Battle resolve** (canvas, 3-4 s auto): node centre, faction fleets as drone-dot clouds, lane beams, result number tallies per side, `OK`/`skip ⏭` 44 px bottom right. Never full screen; ends on the new map state.

## 3. Visual language

**Vista use.** Hub cards: crop top 3:4 of 600x1200 (i.e. y 0-800 of the master; hero is in the top 60%). Sheets: full portrait `background-size:cover; background-position:top`, scrim `linear-gradient(transparent 0, rgba(3,5,18,.55) 55%, #05070f 100%)` (colourless, per project rule). Never tint with scene colour over black sky. Scene accent `a,b` colours (from bible palette) drive `--acc` CSS var for borders and glows per screen.

**Panels:** `rgba(8,12,28,.72)` + 1 px inner border `rgba(255,255,255,.12)` + 14 px radius; no blur filter on mid-range phones (use solid at tier 2). Primary button: accent fill, 56 px tall, 16 px radius. Safe-area padded.

**Faction colours (colour + shape, both always):**

| Faction | Hex | Shape | Letter |
|---|---|---|---|
| Helio Concord 헬리오 협약 | `#4DA3FF` | circle | H |
| Aphelion League 원일점 연맹 | `#FFB24A` | triangle | A |
| Centauri Assembly 켄타우리 의회 | `#7BE08A` | square | C |
| Meridian Choir 자오선 합창단 | `#E070C0` | hexagon | M |

Red = Lucky only, gold = postcards/rewards only. Names must pass a trademark search before ship.

**Type:** system stack `system-ui, "Pretendard", sans-serif`, tabular numerals. Scale 11 / 13 / 16 / 20 / 28 / 40 px; min body 13 px; numbers 20+ px. Max two weights (500, 800).

**Icons (inline SVG `<symbol>` sheet, 24 grid, 2 px stroke, round caps):** fuel ⛽, supply ⬡, credit ◆, energy ⚡, relay 🛰, time ⏱, star ★, lock, link ⌁, fleet ▲, hold ◎, collect, sound, share, panda face. About 28 symbols, <6 KB. Colony states (5): `seed 씨앗`, `building 건설`, `linked 연결`, `idle 휴면`, `contested 분쟁` = glyph + ring style (solid / dashed / dotted / double).

## 4. Spectacle moments (all canvas 2D + CSS, no video, no shake)

| # | Moment | Timeline | Build |
|---|---|---|---|
| 1 | First open | 0.0 vista fades 0->1 (s055, 0.6 s); 0.6 starfield parallax drifts (slow); 1.0 logo scales .94->1 with light sweep; 1.6 Lucky silhouette crosses a relay chain, 3 beads light in sequence; 2.2 LAUNCH pulses | CSS opacity/transform + 1 small canvas (stars 80, beads) |
| 2 | Launch into flight | 0 tap; 0.15 map nodes dim, vista of target scales 1->1.15; 0.5 radial streaks (warp, 60 lines, alpha .5); 0.9 colourless white flash 0.1 s max alpha .35; 1.2 iframe fades in under the cover; 2.0 cover off | canvas overlay streaks + CSS scale; warp reuses dodge look |
| 3 | Colony founding | 0 pod drops onto node (ease-in 0.5 s, trail); 0.5 ring shockwave expands to 60 px; 0.8 emblem stamps in (scale 1.3->1); 1.4 lane lines draw outward 0.6 s; 2.0 counter +1 | canvas ring + SVG emblem + stroke-dashoffset lanes |
| 4 | Relay beam link-up | 0 two beads pulse; 0.3 beam draws bead A->B at light-lag speed (visible dot travelling, 0.8 s); 1.1 lane thickens, faction colour floods lane; 1.5 chain tick sound steps up a scale note | canvas path + gradient stroke; one note per hop |
| 5 | Fleet battle resolve | 0 two dot-clouds (n = fleet/2 capped 40) enter; 0.8 beams (non-kinetic: "contest relay" glow, Kessler) ping; 1.8 losing cloud fades to capsules (small pods drift out, nobody dies); 2.6 node colour wipe to winner; 3.2 tallies | canvas particles pooled, 1 draw per cloud |
| 6 | Chapter clear | 0 map dims; 0.4 chapter vista fills screen; 0.8 star count-up; 1.4 chain of all chapter relays lights end-to-end (beam moves along); 2.4 postcard stamp + panda wave; 3.0 next chapter node pulses | CSS + canvas; reuses moment 4 renderer |

Rule: every moment has a skip (tap anywhere ends it in 0.2 s) and a reduced-motion variant (single 0.3 s crossfade, no streaks/particles).

## 5. Rendering architecture

- **DOM/CSS:** tabs, sheets, cards, resource bar, order bar, result, archive, settings. **Canvas 2D (one `<canvas id=stage>` behind DOM):** galaxy map, sector, war map, battle, spectacle overlays. Only one canvas scene active; others paused.
- **Frame budget:** 16.6 ms target, 8 ms JS cap; map redraw only on dirty (pan, pulse) -> idle map = 30 fps for pulses, 0 fps when static. DPR cap 2 (1.5 on tier 2). Particle pool 256 max. Auto-tier reuses the dodge heuristic (cores <= 4 or deviceMemory <= 4 -> tier 2: no drift, no pulse glow, solid panels).
- **Image memory:** decoded vista = 600x1200x4 = 2.88 MB. Pool cap **3 full vistas** (current, next, prev) = 8.6 MB; tier 2 loads at half size via `createImageBitmap(img,{resizeWidth:300})` = 0.72 MB. Hub cards never use full vistas: build **6 chapter atlases** (3-4 col x 5 rows of 120x160 thumbs; ~17 scenes each = about 480x800 = 1.5 MB decoded each), resident = current chapter +/- 1. Release with `bitmap.close()` on eviction.
- **Loading:** request vista, `Image.decode()` with a hard 0.4 s timeout then draw anyway (project rule, hung decode on hidden tabs); until then show the 2-colour gradient from bible palette `[c0,c1]` (tinted fallback) and fade the image in over 0.4 s. URL `/assets/tetris/stage/sNNN.webp?v=<i>` using fingerprint, never the build stamp.
- **Map layers (canvas, back to front):** L0 deep gradient + 3 star layers (tiled 512x512 pre-baked), L1 nebula wash per chapter (baked 256x512, reused dodge technique), L2 lanes (stroke), L3 nodes + emblems (sprite atlas), L4 fleets/beams, L5 labels (DOM overlay, not canvas, for i18n).

## 6. Hub <-> flight transition

1. Tap LAUNCH -> moment 2 plays while the iframe is created hidden: `src="/games/dodge/?mission=<b64 contract>"`, `allow="autoplay"`, `sandbox` omitted (same origin).
2. Cover = vista + spinner ring + `LUCKY-1 준비 중 / Preparing`. Iframe sends `{t:'szf:ready'}`; hub removes cover. Timeout 8 s -> error card: `비행 모듈을 못 불러왔어요 / Flight module failed to load` with `#재시도 / Retry` and `#돌아가기 / Back` (mission not consumed, no fuel spent).
3. Audio: hub synth fades out 0.3 s (`GainNode`) on launch, `AudioContext.suspend` after the fade is OK here only while hidden-audio is silent; iframe owns audio during flight; on return hub resumes on first tap if iOS interrupted it.
4. Back gesture / ESC inside flight: `history.pushState` sentinel on launch; popstate -> hub posts `{t:'szf:pause'}`, shows pause sheet (`계속 / Resume`, `포기 / Abort`; abort = capsule recovery result, no penalty beyond fuel). Visibility hidden = dodge's own auto-pause.
5. Return: iframe posts `{t:'szf:result', id, ok, stars, stats}`; hub writes it to `szf_save` first, removes iframe, shows W5. If the page was killed mid-flight, on next load `szf_pending_result` in localStorage (fallback written by dodge) is claimed once (idempotent by `runId`). Iframe is destroyed after every flight (no residual 32k-line engine in memory).

## 7. Onboarding: the first 60 seconds

| t | On screen | Pulses |
|---|---|---|
| 0-3 s | Title W1, vista + Lucky; 0 reading required | LAUNCH |
| 3 s | Tap -> straight into a forced 40 s tutorial flight (no menu) with 1 glyph hint: `◀ ▶` drag finger | the player ship |
| ~50 s | Result W5, first 1 star always awarded | NEXT |
| ~55 s | Map appears; only 3 nodes visible, chain of 1 relay lit | the next node, with a finger ghost |
| 60 s | Node sheet auto-open; MISSION pulses | MISSION |

Rules: exactly one pulsing element per screen; tabs COLONY/WAR/BASE show a lock icon until unlocked (WAR after chapter 1 clear). First-visit daily bonus is shown as a single `🎁` chip, not a modal. Chat-link arrivals (`?r=room`) skip to the war room only after the tutorial flight is done or skipped via `건너뛰기 / Skip`.

## 8. Minimal-text rules

- Per screen visible text <= 60 characters excluding numbers and node names (title 25, sheet 40, result 30). One sentence <= 24 chars (ko) / 40 (en). Any `<p>` over 80 chars is only allowed in archive.
- Numbers + icon replace sentences: `⛽ 40` not "Costs 40 fuel". Verbs as one word on buttons (`출발 LAUNCH`, `확정 LOCK IN`).
- Story beats: max 2 lines in a 3 s toast with Lucky avatar (`다녀올게, 지구야! / Back soon, Earth!`), tappable to open the archive entry.
- Archive (BASE): saga entries, codex, postcards; each unlocked once, 4-line blocks, search-free. Opt-in only; badge dot but never auto-open.
- Lint: a dev check `?textlint=1` counts visible chars per screen and prints over budget.

## 9. Assets to generate (code-only; scripts under `scripts/frontier/`)

| Asset | Size | Count | Method |
|---|---|---|---|
| Chapter thumb atlases `fr-atlas-N.webp` | ~480x800 | 6 | PIL crop of top 3:4 of s001-s100 |
| Map bg layers: star tile, nebula wash per chapter | 512x512 / 256x512 | 1 + 6 | canvas/PIL procedural, seeded |
| Federation emblems | 128x128 SVG | 4 | hand-coded geometry (circle/triangle/square/hexagon + inner glyph) |
| Colony state icons | 24 SVG | 5 | inline symbols |
| Resource icons (fuel, supply, credit, energy) | 24 SVG | 4 | inline symbols |
| Lucky avatar (toast) 3 poses | 96x96 webp | 3 | reuse mascot render if present, else SVG |
| Hub OG image | 1200x630 | 1 | `scripts/gen-og-games.py` style; vista s055 + logo |
| Home tile `toy-frontier.webp` + s160/s256/s384 | 560 -> srcsets | 1 | `tiles_toybox.py` toy (toy star-chart globe) + `build_tiles.py --sizes` |
| Result stamps (3 star, chapter, postcard) | SVG | 3 | inline |

Hub total payload target: HTML < 350 KB gz before images; first-screen images < 400 KB.

## 10. Audio (WebAudio synthesis only)

| Cue | Synth |
|---|---|
| UI tap | 40 ms sine 880 Hz, env 5/35 ms, gain .12 |
| Sheet open | filtered noise swoosh 200 ms, LP sweep 400->2k |
| Launch | saw 80->400 Hz ramp 1 s + noise, LP opening |
| Relay link hop | triangle, pentatonic note per hop (C D E G A), 150 ms |
| Colony founded | 3-note arpeggio, sine + 2nd harmonic .3, plus soft reverb (convolver from noise) |
| Star stamp | pitched click + chime 1.3 kHz |
| Battle tally | rapid ticks 60 ms, pitch rises with count |
| Ambient (hub) | two detuned sines 55/55.4 Hz + slow LFO, gain .03, mutes on hidden |

One master gain, mute toggle persisted (`szf_mute`), `luckyplz` away-guard rules apply (gate gain to 0 while hidden; do not `suspend()`). No music files.

## 11. i18n

`const T = {ko:{...}, en:{...}, ja:{}, zh:{}, es:{}, pt:{}}`, key lookup `t('launch')`, fallback chain `lang -> en`. Lang from `localStorage.luckyplz_lang`, in-hub toggle updates it. ko and en complete for every visible string; ja/zh/es/pt for UI chrome (tabs, buttons, resource names, results) about 120 keys; archive stays ko+en. Layout rule: buttons sized for German-length +40% (`min-width`, no fixed text widths); numbers formatted `Intl.NumberFormat`. Key strings: `출발 / LAUNCH`, `이어하기 / Continue`, `확정 / LOCK IN`, `식민지 / Colonies`, `연합전 / War`, `기지 / Base`, `수확 / Collect`, `다시 / Retry`.

## 12. Desktop and accessibility

- Desktop >= 900 px: centred 3-column `[280 side | 440 stage 3:5-style | 280 side]`, matching Space-Z; tabs move to left rail; side panels show the destination sheet and colony list live (no sheets). War map gets wider canvas (up to 900x600) with the order bar docked right. Keyboard: arrows move node focus, Enter select, Esc back, 1-4 tabs.
- Reduced motion (`prefers-reduced-motion`): no streaks, drift, particles; moments become 0.3 s crossfades; pulses become a static ring.
- Colour-blind: faction = colour + shape + letter always; states differ by ring pattern; star ratings use filled/empty shape, not colour.
- Targets >= 44 px, focus ring 2 px accent, `aria-label` on icon buttons, contrast >= 4.5:1 for text over scrim. No flashing > 3 Hz; launch flash is one 0.1 s pulse at alpha <= .35.

## Key decisions

1. 4 tabs only; tech/archive/settings folded into BASE.
2. One canvas + DOM split; labels are DOM for i18n.
3. Vista pool 3 + chapter thumbnail atlases, half-res on tier 2.
4. Forced 40 s tutorial flight before any menu.
5. Faction identity = colour + shape + letter.
6. Flight iframe destroyed after each run; result is idempotent via `runId` and `szf_pending_result`.
7. Every spectacle moment skippable with a reduced-motion form.

## Open risks

- Thumbnail atlas and half-size vistas are new asset steps not yet built.
- A forced tutorial flight may hurt chat-link arrivals who want war rooms; needs skip but also needs retention data.
- Iframe-in-iOS autoplay audio and the back gesture are untested.
- Faction names (Concord, Choir) need trademark search.
- Text budget (60 chars) may conflict with story beats; archive must carry the weight.

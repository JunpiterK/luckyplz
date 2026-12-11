# Federation War ("Link War") - rules design v1

Working names: KO 연합 전쟁 / **링크 워** , EN **Link War**. Core idea: you win by owning the **relay net**, not by killing. Fleets are uncrewed drones ("recovered", never destroyed). All rules live in ONE pure module `szfRules` (fenced `/*szf-rules:start/end*/`), inlined identically in `/games/frontier/` (solo) and `/games/frontier-war/` (online); a test compares the two fences byte for byte.

## 1. Map model

Graph: `nodes[i] = {x,y (0-99, portrait), y_ (yield 0-3), h (hub 0/1), home (seat idx or -1), g (neutral guard 0-3), vista (s001-s100 id)}`, `lanes = [a,b,len]`, len 1 or 2 (len = light-lag units, used only by relay range). 12-24 nodes, degree 2-4, planar, no lane under 18 units long (tap targets >= 44 px at 360 wide). Each node card shows its vista thumbnail from `bible.json` family (neb/sol/gal/star/sky); `vista` is cosmetic only.

| map | id | nodes | seats | shape |
|---|---|---|---|---|
| Cradle / 요람 | m1 | 12 | 2 | point-symmetric diamond, homes at top and bottom |
| Ice Belt / 얼음 띠 | m2 | 16 | 3-4 (3 seats: spare home becomes a yield-3 neutral "Free Port", guard 3) | 4 homes in corners, ring of 8, 4 central hubs |
| Rim / 은하 가장자리 | m3 | 22 | 5-6 (5 seats: spare home as above) | 3 rows x 2 homes, double ring, 6 hubs |

m1 in full (others authored in `maps.js` under the same symmetry rule): `s0 (50,90) home0 y2 | s1 (22,76) y1 | s2 (78,76) y1 | s3 (50,66) y2 | L (15,50) hub y3 | C1 (38,50) hub y2 | C2 (62,50) hub y2 | R (85,50) hub y3 | n3 (50,34) y2 | n1 (22,24) y1 | n2 (78,24) y1 | n0 (50,10) home1 y2`. Lanes: `s0-s1 s0-s2 s0-s3 s1-s3 s2-s3 s1-L(2) s2-R(2) s3-C1 s3-C2 L-C1 C1-C2 C2-R` plus the point mirror (`n` side; s1<->n2, s2<->n1, s3-C1 <-> n3-C2). Home guard garrison rules in sec 4.

**Seeded generator** `genMap(seed, seats)`: (1) pick sector count k = seats (3 and 6 use rotational symmetry, 2 and 4 mirror symmetry; 5 builds k=6 and leaves one home neutral); (2) in one sector place a home, 2-3 yield nodes, 1 hub on the sector border by Poisson sampling with min spacing 22; (3) copy/rotate/mirror to all sectors, snap shared border nodes; (4) connect by Gabriel-graph edges, drop edges that cross or exceed 40 units, force len 2 on edges > 30; (5) reject if any home pair differs in shortest path by > 1 hop, hub-to-home distances differ between seats, or graph is not 2-connected; reseed `seed+1`. Total yield per seat sector must be equal (asserted).

## 2. Pieces (3 kinds)

| kind | KO / EN | rule |
|---|---|---|
| **Fleet** `F` | 함대 / Fleet | integer strength n >= 1 per (seat,node); stacks merge |
| **Relay** `R` | 중계기 / Relay | node structure; net source; garrison 2 (home relay garrison 3) |
| **Yard** `Y` | 조선소 / Yard | node structure; lets you ARM (add fleet) there; garrison 2 |

One structure per node. "Owned node" = ownership marker (colour) with or without structure; an outpost (no structure) is claimed by a fleet ending the round alone there.

## 3. Economy (propellant P, 추진제)

Start: P=6, home has R+Y (home owner fixed), fleet 4 at home.
Per round end: `P += 2 + sum(yield of linked owned nodes) - upkeep`, `upkeep = floor(T/6)` where T = total fleet strength (boil-off: big idle fleets leak). Underdog fuel: if your owned-node count <= leader's - 4, +1 P. P never negative. Costs: ARM n = n P (max 4 per Yard per round); build Relay 6; build Yard 8.
Typical mid-game income 7-10 P/round, whole match ~100 P -> peak empire ~40 strength.

## 4. Orders (simultaneous, max 3 per seat per round)

| code | form | KO / EN |
|---|---|---|
| `m` | `["m",from,to,n]` | 이동 / Move n strength along one lane (1 lane per round) |
| `b` | `["b",node,"R"\|"Y"]` | 건설 / Build structure on an owned, linked, empty node |
| `a` | `["a",node,n]` | 증강 / Arm: +n fleet at your linked Yard node (n<=4) |

No other orders (no hold; fleets stay by default). A fleet standing on an **unlinked** node cannot be commanded in time: its orders are **lagged** (hourglass icon) and execute at the start of the next round (light lag), re-validated then. Orders on linked nodes act now.

## 5. Resolution (exact)

Order of phases in `resolve(state, orders, rngf)`; all validation is against the state at round start, spending is cumulative per seat in order index.

0. Pop lagged orders `state.q` with `r==state.r`; merge with new orders (lagged first). Drop illegal ones silently (not enough P, not owner, jammed node `j>0`, no lane, n > fleet).
1. Builds and arms (placed before movement so Yards can defend).
2. Moves: all depart simultaneously; arrivals stack at destination.
3. Battles, node ids ascending. Parties at a node = every seat with fleet there + owner's garrison/guard (a neutral guard is party `-1`, no die from `rngf`, fixed die 1).
   - Strength `S_i = fleet_i (+ garrison for the owner)`. Defender (owner, incl. neutral) multiplies: `A = ceil(1.25*S)`; attackers `A = S`.
   - Die: `d_i = floor(rngf('b'+r+':'+node+':'+seat)()*3)` in {0,1,2}; `P_i = A_i + d_i`.
   - Winner = unique max P. Tie for max: if owner is in the tie, owner wins; else **stand-off**, no winner (all tied bounce).
   - **Open space** (node has no structure) is kinetic: every party takes `D_i = ceil(0.6 * max_{j!=i} P_j)` damage to its *fleet* (garrison immune), `fleet_i = max(0, fleet_i - D_i)`.
   - **Orbit** (node has R or Y) is **Kessler-protected**: no damage to anyone. Only the winner may hold; losers are *displaced*. Attacker needs strict `P > defender P`.
   - Displaced/bouncing fleets retreat to the origin node of their largest arriving stack; owner-side losers retreat to the best adjacent owned node (most linked, then lowest id); if none, "capsule recovery": teleport to home with ceil(n/2). All displaced fleets set `j=1` on their new node (skip moves next round).
   - Winner not owner -> node flips to winner (structure kept). Zero-damage orbit fights cannot erase fleets, so conquest is paid in tempo (jam) and upkeep, not blood.
4. Claims: node with exactly one party, not owner and no structure/guard -> flips. Structure nodes flip only through battle.
5. **Net**: recompute linked sets (sec 6). Fleets on unlinked nodes lose `ceil(25%)` (boil-off); unlinked nodes yield 0.
6. Income/upkeep (sec 3), decrement `j`, `r++`.
7. Victory check, elimination, log.

## 6. Relay net (the theme)

Sources: a seat's home relay while owned; if lost, the owned Relay with lowest id ("emergency beacon"). From each source walk owned nodes along lanes with cumulative lane len <= 3 (**light-lag budget**). Any owned Relay reached is a new source with a fresh budget of 3. Linked = reached set. Consequences, all visible with colour/icon only: linked nodes yield and obey orders, unlinked nodes are greyed with a broken-chain icon, yield 0, boil off and lag orders. Cutting a Relay at a choke node (articulation) can strand half an empire - the intended skill. Capturing a home Relay is therefore strong; compensate with home garrison 3 and defender 25%.

## 7. Victory, length, players

- **Link Victory**: you hold strictly more than half of the hubs *linked* at end of two consecutive rounds (counter `hs`). Ends the match early.
- Else at round R (12/14/16, default **14**): score = `3*linkedHubs + linkedNodes + floor(T/4)`; highest wins, tie = shared "1st". Rank all seats by score for `K.finish({rank,scores})`.
- Time: plan 35 s default (25/35/50) ends early when all human seats submitted; animation 6-8 s; 14 rounds ~ 8-10 min with early submits, 12-13 min worst case.
- 2-6 seats; bots fill empty seats; late joiner takes a bot (sec 11). **No alliances** (kingmaking and UI cost); instead non-binding emote pings via `room.x`.
- **Elimination** = no owned node and no fleet. First time: **Recovery drop** at next round start - fleet 3 on the neutral node farthest from the current leader (`rec` flag), and the seat plays on. Second time: seat is out, becomes spectator with free emote pings and a "what-if" overlay; rematch button at the end. Eliminated seats are never taken over by bots (the empire is gone).

## 8. State JSON (target < 4 KB typical, hard cap 12 KB)

```json
{"v":1,"map":"m1","r":3,"R":14,"mods":null,"ph":"plan","dl":1733790000000,"sub":5,
 "S":[{"h":0,"p":9,"a":1,"hs":0,"rec":1,"t":4},{"h":11,"p":6,"a":1,"hs":0,"rec":1,"t":6}],
 "N":[[0,3,0,{"0":6}],[-1,0,0,{}],[1,1,0,{"1":4}]],
 "q":[[0,2,["m",5,7,3]]],
 "L":[[2,"b",0,5,"R"],[2,"x",1,7,"k",3,4]]}
```
`N[i]=[owner(-1 none),struct(0/1=R/2=Y... encoded 0 none,1 R,2 Y),jam,{seat:strength}]`; `S[i].a` 1 alive / 0 out; `rec` recovery left; `t` total strength cache; `q` lagged orders `[dueRound,seat,order]`; `sub` bitmask of seats whose orders arrived; `L` = last 2 rounds of events `[round,kind,seat,node,...]` (kinds b build, a arm, m move, x battle, f flip, k boil-off, c cut, r recovery). `mods` is `null` online and in daily; solo campaign sets `{rel:+1,arm:+1,boil:0.2}` (sec 12). Map statics are rebuilt from `map` (id or `{g:seed,n:seats}`), never stored.

Order JSON: `{"r":3,"s":1,"o":[["m",2,5,3],["b",5,"R"],["a",11,4]]}` (<= 3 entries, <= 120 bytes).

## 9. resolve() pseudocode (pure, idempotent per (round, seat))

```
function resolve(S0, ordersBySeat, rngf):
  S = clone(S0); if ordersBySeat.r !== S.r: return S0        // idempotent guard
  list = S.q.filter(due==S.r).map(lagged) ++ for seat in 0..n-1: validOrders(S0, ordersBySeat[seat])
  for seat in 0..n-1:                                          // cumulative P, seat-local
    for o in list[seat] (cap 3 new + lagged): if !legal(S0,seat,o,spent[seat]) continue; apply build/arm
  arrivals = {}; for seat,o in moves(list): take n from S.N[from].f[seat] (n<=have); arrivals[to][seat] += n; origin[to][seat] = from
  for i in nodes ascending:
     parties = fleets staying + arrivals + owner garrison (S.N[i].o, or guard -1)
     if count(parties) < 2 and not (owner defends vs single attacker): claim(i); continue
     P = {}; for s in parties: A = isOwner(s)? ceil(1.25*Sg(s)) : Sg(s); d = s==-1? 1 : floor(rngf('b'+S.r+':'+i+':'+s)()*3); P[s]=A+d
     top = max(P); winners = argmax(P)
     w = |winners|==1 ? winners[0] : (owner in winners ? owner : none)
     if kinetic(i): for s in parties(fleet only): D = ceil(0.6*max_{j!=s}P[j]); f[s] = max(0,f[s]-D)
     for s in parties, s != w: displace(f[s]) -> retreat(origin or best adjacent owned or home ceil(n/2)); jam=1
     if w and w != owner: flip(i, w)
  linked = computeNet(S); for seat: boil unlinked fleets ceil(25%); income = 2 + sum yield(linked owned) - floor(T/6) + underdog
  S.L = (S.L last round) ++ events; S.r++; update hs, scores, alive, rec; S.w = victory(S) ; return S
```
Only data from `S0`, orders, `rngf` is read; no clocks, no `Math.random`. `rngf(label)` is `LpFair.rng(seed,label)` online and an xorshift32 hash(seed+label) solo; they only need to agree within a match, and the module takes it as a parameter.

## 10. Bot AI (shared module, also solo opponents)

Common: `legalOrders(S,seat)` generates candidates; `eval(S,seat) = 3*hubsLinked + linkedNodes + 0.25*T + 0.5*P_reserve_cap - 2*unlinkedOwned`.

**L1 Drifter (easy)**:
```
for slot in 1..3: if P>=2 and yard linked: arm min(4,P-1) at richest yard
  else pick idle fleet >=2, move to adjacent node with owner != me preferring neutral; never enter node where enemy strength > mine
```
**L2 Pioneer (normal)**:
```
cands = all legal orders; score each = gainValue(node: y + 3*hub + 2*struct) - risk(enemy adjacent strength*1.1 > mine ? 3 : 0)
        + netBonus(order reconnects/extends relay chain: +4; builds Relay at the node which maximizes newly linked yield)
        + cutBonus(move onto enemy articulation node I can beat by >=1.3x: +4)
keep reserve: arm only if P - cost >= 2; defend home if enemy fleet within 2 lanes and garrison+fleet < their strength
take best 3 non-conflicting (distinct from-nodes); 1 random tie-break per seat via rngf('bot'+r+':'+seat)
```
**L3 Strategist (hard)**:
```
top12 = best 12 order triples by L2 score
for each: for k in 1..16: oppOrders = L2(opponents) sampled with noise (rngf('look'+k)); S' = resolve(S, merge(triple, oppOrders), rngf)
          v += eval(S', me) - 0.6*eval(S', bestOpp)
choose max mean v; budget 150 ms (stop sampling at deadline, fall back to L2 pick); in 5-6 seat games opp sample = 2 strongest opponents only
```
Bot names `LUCKY-N` style per federation (KO/EN in sec 13). Bots never use hidden info (none exists).

## 11. Rooms v2 integration (`/games/frontier-war/`, gameId `frontier-war`)

Separate page (not the hub) so the hub does not load the whole v2 chain for solo visitors; the rules fence is duplicated and hash-tested. Follows mahjong-tw / offroad.

```js
// lpGames.js: name row N['frontier-war']={ko:'링크 워',en:'Link War'} and
g('frontier-war','board', mp('turn','v2',{seats:[2,6],max:8,late:'takeBot',migr:true,hidden:false,follow:FOLLOW.takeBot}))
// scripts/mp/follow_policy.test.mjs EXPECT row: 'frontier-war':'takeBot'
// follow.why: KO '새로 온 친구가 봇 자리를 이어받아 바로 둠' / EN 'a friend takes over a bot seat and plays at once'
```
Mount spec: `kind:'turn', drive:'game', seats:[2,6], max:8, lateJoin:'takeBot', bots:true, migratable:true` (no `hiddenInfo`). `picks:[{key:'fed',unique:true,botYield:true,options:[6 federations]}]` cosmetic only. `options:[turnSec[25,35,50]def35, rounds[12,14,16]def14, bot[1,2,3]def2, map['auto','m1','m2','m3','seed']def'auto']`, `canStart: seats>=2`.

Flow: `onStart`: `while(K.seatList().length<seatsWanted) K.addBot()` (seatsWanted = max(humans,3) default so a lone host plays a 3-seat game), `const {seed}=await K.deal()`, `await K.startGame(newGame(map,seats,seed))`, `rngf = l=>LpFair.rng(seed,l)`. Host loop (re-armed from `S.game.dl` in `render` for host after refresh/migration):
1. `ph:'plan'`, `dl = room.clock()+turnSec*1000`.
2. Guest/host client sends `K.room.intent('ord',{r,o})`. `host.intent(from,a,x,seat)`: reject `stale` if `x.r!==g.r` or `ph!=='plan'`, `illegal` if `validOrders` fails; else store in host closure `pend[r][seat]` (idempotent: last wins), and `K.commit(g=>{g.sub|=1<<seat})` (this counts toward the 10 msg/s limit; one commit per submit, fine).
3. On `dl` or when every non-`botDrive` seat is in `sub`: for each seat with `seatInfo(i).botDrive` compute bot orders (afk, offline >=8 s, bot) then **one** `K.commit(g=>resolve(g,orders,rngf))` (guard `if(g.r!==r)return g`), and `dl = now + animMs + turnSec`. One commit per round keeps snapshots < 2/round.
4. Victory/final: `K.dealReveal()`, `K.finish({rank,scores})`, `K.rematch()` supported.

Hiddenness: orders are only in host closure, never in `S.game` until resolved, so devtools of a guest cannot see them; host migration loses `pend`, so `client.render` resubmits my own cached orders when `S.game.r===cachedR && !(sub>>mySeat&1)` (idempotent per (r,seat)). Pending-order loss for the old host's own bots is recomputed. `host.claimOk`: allow only in `ph:'plan'` with >= 8 s left. `onSeats`: rename seat, keep empire. Fairness pill from `fairEv`; test hook `window.__frontierWarV2={K,state,resolve}`.

## 12. Solo integration (hub `/games/frontier/`)

Same module, `bot` seats for opponents, no network. Two entries:

**Campaign fronts** (6, one per chapter, map + AI federations + objective, 3-5 min = 8-10 rounds):

| front | map | AI | objective (KO / EN) |
|---|---|---|---|
| F1 Backyard 앞마당 | m1 | 1xL1 | 링크 승리 / Link Victory |
| F2 Ice Belt 얼음 띠 | m2 | 2xL1+L2 | 허브 2곳을 6라운드 유지 / hold 2 hubs 6 rounds |
| F3 Gate 문턱 | m1 | L2 | 중계기를 잃지 않고 승리 / win without losing a Relay |
| F4 Cradles 요람들 | m2 | L2,L2,L1 | 1위 / finish 1st |
| F5 Black Hub 검은 허브 | m3 | 2xL2+L3 | 중앙 허브 장악 / take the central hub |
| F6 Rim 가장자리 | m3 | L3 x2 + L2 | 공동 우승 포함 1위 / finish 1st |

**Persistent territory**: a win marks up to 4 "beads" (the best-yielding linked nodes you held) in `szf_save.war.fr[F].b`. Beads show as lit dots on the hub galaxy map and in the finale. Uncontrolled beads go **contested** after 3 days; a 6-round "border incident" (3 min, L1-L2 raid) restores them - a return-tomorrow hook; ad-break stub after the result screen.
**Free skirmish**: pick map, seats 2-6, bot level; no persistence except win count. **Daily front** = seed `date`, fixed map/AI, `mods:null`, local best score, same for everyone.

**Campaign -> war carry-over without breaking online**: only solo `S.mods` is non-null: each held bead = +1 start P (cap +4) and first bead +1 start fleet; tech from flight missions: `rel` relay budget 3->4, `arm` cap 4->5, `boil` 25%->20%. Total capped so a fully upgraded player has about +8% edge; the AI at the same front gets the same mods (`mods` is per-match, symmetric on the board) so fronts stay 50/50 for an L-matched player. Online and daily force `mods:null`; the rules module hashes `mods` into state, a test rejects a non-null mods in `frontier-war`. Upgrades never touch Space-Z ranked/daily/race.

## 13. Player-facing strings (KO / EN)

| key | KO | EN |
|---|---|---|
| title | 링크 워 | Link War |
| plan | 명령 3개 | 3 orders |
| ready | 전송됨 | Sent |
| lag | 신호 지연 - 다음 라운드에 실행 | Signal lag - runs next round |
| cut | 연결 끊김 | Link lost |
| linked | 연결됨 | Linked |
| kessler | 궤도 전투 금지: 밀어내기만 | No orbital combat: push-out only |
| recovered | 캡슐 회수 | Capsule recovered |
| recovery_drop | 회수 투하 - 한 번 더! | Recovery drop - one more go! |
| win | 링크 승리 | Link victory |
| tie | 공동 1위 | Shared 1st |
| stand | 대치 - 아무도 못 감 | Stand-off |
| out | 관전으로 전환 | Now watching |
| daily | 오늘의 전선 | Today's front |
| contested | 분쟁 중 - 되찾기 | Contested - retake |
| feds | 헬리오 / 아펠리온 / 센타우리 / 메리디안 / 쿠이퍼 / 트로이 | Helio / Aphelion / Centauri / Meridian / Kuiper / Trojan |

Fed colours: `#4DA3FF #FFB24A #7BE08A #E070C0 #A8B4C8 #3FD9C4` (avoid red = Lucky, gold = postcard). Names are generic; trademark search before ship.

## 14. Balance test plan (headless, no browser)

`scripts/frontier/war-sim.mjs` (Node, imports the fenced rules). Per config (map x seats x bot-level mix) run 2,000 seeded matches at ~2 ms/resolve.

| metric | target |
|---|---|
| seat symmetry | win share per seat within 1/k +/- 4 pp (2-3 seats), +/- 5 pp (4-6), L2 mirror match, shared ties split |
| match length | mean rounds 11-13 of 14; Link-Victory early ends 25-45%; ties < 8% |
| snowball | P(round-6 leader wins) <= 0.65 (2p) / <= 0.55 (>=4p); >= 20% of wins from non-leader at r6 |
| stalemate | no battle for 4 straight rounds in < 5% of matches; mean battles per match 8-25 |
| level ladder | L2 vs L1 >= 80%, L3 vs L2 60-70%, L3 vs L3 symmetric |
| net theme | matches where a seat suffers a cut with > 30% yield loss: 40-70%; relay-cut counter-moves exist (win rate of cut victim >= 35%) |
| campaign mods | modded vs unmodded L2 (mods both sides) 50 +/- 3%; modded human-proxy vs L2 >= 55% and <= 70% |

Tuning knobs: defender 1.25, damage 0.6, upkeep /6, relay budget 3, garrison 2/3, underdog threshold 4, hub majority. Invariants every resolve (property tests, 10^5 random states): P >= 0, strengths integers >= 0, only one owner per node, state size < 12 KB, `resolve` deterministic (same hash twice), `resolve` on stale round returns input, seat-permutation symmetry on symmetric maps (rotate seat labels -> rotated result), orders > 3 dropped. Online: extend `yacht_online.mjs` pattern as `frontier_war_online.mjs` (host + 2 guests + bot; kill host -> migration + order resubmit; offline seat -> bot at 8 s; takeover; reconnect auto-return; cross-peer `S.game` hash equality each round), plus `run_turn.mjs`, `follow_policy.test.mjs`, `away_grace.test.mjs`.

## Key risks

Tuning of orbit-no-damage stand-offs (stalling), FFA kingmaking with 5-6 seats and no alliances, host phone sleeping freezes the planning timer (60 s away grace only), L3 lookahead cost on old phones, rules fence drift between the two pages, `follow.why`/EXPECT mismatch failing gates, and a possible Supabase Free-plan message budget with many concurrent rooms.

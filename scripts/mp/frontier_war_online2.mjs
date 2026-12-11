/* 링크 워 온라인 방 — 2차 시험(깨 보기): 2석(m1)·4석·방장 교체·관전·봉투 위조·다시 하기·타이머 없음·숨은 정보.
   node scripts/mp/frontier_war_online2.mjs [A B C D E P]   (A 2석·규칙·동시/수정/위조·숨은 정보·다시 하기·타이머 없음 / B 4석·칩·자리비움 / C 방장 교체·재입장 / D 관전·봇 자리 / E 방장 교체+게스트 둘 / P 숨은 정보 단독)   (시나리오 이름만 골라 돌릴 수 있다 · PORT=8693 · MP_SHOTS=<폴더> · MP_SCRATCH=<프로필 폴더>)
   모든 시험은 실제 게임 페이지(/games/frontier-war/) + 로컬 릴레이. 타이머는 방 옵션 tm 으로만 줄인다(K.setOpt — 공개 API). 운영 코드에 시험용 뒷문 없음. */
import fs from 'node:fs';
import path from 'node:path';
const WT = new URL('./', import.meta.url).href;
const { startRelay } = await import(WT + 'relay.mjs');
const { Edge, sleep, ok, R } = await import(WT + 'h.mjs');
const { gamePage, inviteToLocal, eqAll, closePages } = await import(WT + 'turn_h.mjs');
const OUT = process.env.MP_SHOTS || null; if (OUT) fs.mkdirSync(OUT, { recursive: true });
const want = new Set(process.argv.slice(2).map(s => s.toUpperCase()));
const run = (n) => !want.size || want.has(n);
const relay = await startRelay({ port: +(process.env.PORT || 8693) });
const E = new Edge(relay.base);
await E.start();
const k = '__fw.K';
const allPages = [];

/* ───── 페이지 안 도우미 ─────
   수신 프레임을 전부 모아 두고(WebSocket 래핑), 방 열쇠(_mk)로 풀어 needle 이 들어 있는지 본다 = '이 기기에 실제로 닿은 것' 검사 */
const RXPRE = `(function(){try{var W=window.WebSocket;if(!W)return;window.__rx=[];var N=function(u,p){var w=p===undefined?new W(u):new W(u,p);w.addEventListener('message',function(e){try{if(typeof e.data==='string'&&window.__rx.length<40000)window.__rx.push(e.data)}catch(_){}});return w};N.prototype=W.prototype;['CONNECTING','OPEN','CLOSING','CLOSED'].forEach(function(k){N[k]=W[k]});window.WebSocket=N}catch(e){}})();
window.__scan=async function(from,needles){var r=__fw.K.room,hits=[],dec=0,und=0,gi=0,hh=0,smp=[],ub=function(s){s=String(s||'').replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var b=atob(s),o=new Uint8Array(b.length);for(var i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o};
 for(var i=from;i<__rx.length;i++){var m;try{m=JSON.parse(__rx[i])}catch(_){continue}if(!m||m.t!=='bc'||!m.payload)continue;var env=m.payload,c=(env.y&&typeof env.y==='object')?env.y:((env.c&&typeof env.c==='object')?env.c:null),txt='';if(m.event==='g'&&env.e==='intent'&&env.p!==r.me.pid)gi++;if(m.event==='h')hh++;
  if(c&&c.ct){try{var key=r._mk[c.k];if(!key){und++;continue}var pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:ub(c.iv)},key,ub(c.ct));txt=new TextDecoder().decode(pt);dec++}catch(_){und++;continue}}else txt=env.j||'';
  if(m.event==='g'&&env.e==='intent'&&env.p!==r.me.pid&&smp.length<2)smp.push(txt.slice(0,160)+'|keys='+Object.keys(env).join(',')+'|c='+(c?Object.keys(c).join(','):'-'));
  for(var j=0;j<needles.length;j++){if(needles[j]&&txt.indexOf(needles[j])>=0)hits.push({ev:m.event,e:env.e,p:env.p,needle:needles[j].slice(0,40)})}}
 return {n:__rx.length,hits:hits,dec:dec,und:und,otherIntents:gi,hFrames:hh,smp:smp}};`;

const shot = async (P, name) => { if (!OUT) return; try { const r = await P.c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64')); } catch (_) {} };
const view = (P, w, h) => P.c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
const st = (P) => P.ev('JSON.stringify(__fw.state())').then(JSON.parse);
const SUBBODY = (lv = 1) => `const S=__fw.K.S(),st=S.game.st,me=__fw.K.seat();const o=SZFR.bot(${lv})(st,me,SZFR.rng(st.r*7+me+${lv}))||[];return __fw.submit(o)?o.length:-1;`;
/* 가장 많이 드는 명령(비어 있지 않게) — 숨은 정보 검사가 빈 명령으로 헛돌지 않도록 */
const SUBNE = `(()=>{const S=__fw.K.S(),st=S.game.st,me=__fw.K.seat();let best=[];for(let lv=0;lv<=2;lv++)for(let sd=1;sd<8;sd++){const o=SZFR.bot(lv)(st,me,SZFR.rng(st.r*7+me+sd*13+lv))||[];const v=SZFR.valid(st,me,o);if(v.length>best.length)best=v;if(best.length>=3)break}return __fw.submit(best)?best.length:-1})()`;
const SUBMIT = (lv = 1) => `(()=>{${SUBBODY(lv)}})()`;

async function mkPage(label, nick, lang, ctx) {
    ctx = ctx || await E.newContext();
    const P = await gamePage(E, label, { nick, lang, ctx, pre: RXPRE });
    P.ctxId = ctx; allPages.push(P);
    await view(P, 390, 844);
    return P;
}
/* 방 하나를 연다: guests 명, bots 개, 타이머 tm(초, 0=없음), 규칙 */
async function build(o) {
    const langs = ['ko', 'en', 'ja', 'es'];
    const H = await mkPage(o.tag + 'H', 'Ann', 'ko');
    await H.nav('/games/frontier-war/index.html');
    await H.wait('!!window.__fw', 15000);
    await H.ev('__fw.create()');
    await H.wait(`${k}&&${k}.room&&${k}.isHost`, 20000);
    const url = await H.ev(`${k}.inviteUrl()`);
    const G = [];
    for (let i = 0; i < (o.guests || 0); i++) {
        const g = await mkPage(o.tag + 'G' + (i + 1), ['Bob', 'Cyd', 'Dee'][i], langs[(i + 1) % 4]);
        await g.nav(inviteToLocal(url, E.base));
        await g.wait('window.__fw&&__fw.K&&__fw.K.room', 25000);
        G.push(g);
    }
    for (let i = 0; i < (o.bots || 0); i++) { await H.ev(`${k}.addBot()`); await sleep(300); }
    await H.ev(`${k}.setOpt('tm',${o.tm})`);
    if (o.rules) await H.ev(`${k}.setOpt('rules',${JSON.stringify(o.rules)})`);
    for (const g of G) await g.ev(`${k}.ready(true)`);
    await sleep(700);
    return { H, G, url, all: [H, ...G] };
}
async function startGame(rm, n, map) {
    await rm.H.wait(`${k}.canStart()`, 15000);
    await rm.H.ev('__fw.start()');
    const e = await eqAll(rm.all, `(()=>{const s=__fw.state();return s.phase==='playing'&&s.n===${n}&&s.map==='${map}'&&s.r===0&&s.hasView&&!s.busy?s.pub:''})()`, 25000);
    /* 라운드 번호는 0부터다. 0 라운드를 모두 내서 r=1 로 만든 뒤 시험을 시작한다(0 라운드를 마감으로 넘기면 모두 '미제출 1회'가 쌓인다) */
    if (e.ok && !rm.noWarm) {
        await Promise.all(rm.all.map(p => p.ev(SUBMIT())));
        const w = await settle(rm.all, 1, 30000);
        if (!w.ok) return { ok: false, vals: ['warmup', w.vals] };
    }
    return e;
}
/* 이 라운드(r)에 모든 쪽이 같은 상태로 정착(연출 끝)했는가 */
const settle = (pages, r, ms = 40000) => eqAll(pages, `(()=>{const s=__fw.state();return s.r===${r}&&!s.busy?s.pub:''})()`, ms);
/* 공유 상태의 r 이 바뀔 때까지(연출 시간 제외) 걸린 ms — 해결이 '즉시'인지 '마감'인지 가른다 */
async function rChange(P, from, ms = 25000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const r = await P.ev('__fw.K.S().game.st.r').catch(() => from); if (r !== from) return Date.now() - t0; await sleep(80); } return -1; }
/* 라운드마다 모든 화면의 공개 상태 해시를 모아 두었다가 어긋남을 센다 */
function Tracker() { this.m = new Map(); this.bad = []; }
Tracker.prototype.add = function (label, s) {
    if (s.r == null || !s.pub) return;
    const key = s.map + ':' + s.gid + ':' + s.r; const e = this.m.get(key) || new Map();
    e.set(label, s.pub); this.m.set(key, e);
    if (new Set(e.values()).size > 1) { if (!this.bad.includes(key)) this.bad.push(key); }
};
Tracker.prototype.rounds = function () { return this.m.size; };
async function track(tr, pages) { const a = await Promise.all(pages.map(p => st(p).catch(() => null))); a.forEach((s, i) => { if (s) tr.add(pages[i].label, s); }); return a; }
/* 끝날 때까지 낸다. subs = 매 라운드 제출할 화면들 */
async function playOut(rm, subs, tr, limitMs = 200000) {
    const t0 = Date.now();
    while (Date.now() - t0 < limitMs) {
        const a = await track(tr, rm.all.filter(p => !p.dead));
        if (a.some(s => s && s.over)) return true;
        for (const p of subs) {
            if (p.dead) continue;
            await p.ev(`(()=>{const s=__fw.state();if(s.phase==='playing'&&!s.over&&s.my!=null&&!s.busy&&!s.sent&&s.sub&&s.sub[s.my]!==1&&s.vr===s.r){${SUBBODY(1)}}return 0})()`).catch(() => {});
        }
        await sleep(350);
    }
    return false;
}
async function finishPages(rm) { await closePages(E, rm.all.filter(p => !p.dead)); rm.all.forEach(p => { p.dead = true; }); }
const exc = (pages) => pages.flatMap(p => (p.exc || []).map(e => p.label + ': ' + e));
const noExc = (id, pages, what) => { const e = exc(pages); ok(id, e.length === 0, what + ' — 페이지 예외 0', e.slice(0, 3).join(' || ')); };

/* ═════════ 시나리오 A: 2석(m1) · 기본 규칙 · 동시 제출 · 수정 · 불법·낡은 명령 · 숨은 정보 · 끝 화면 · 다시 하기 · 타이머 없음 ═════════ */
async function scenA() {
    const tr = new Tracker();
    const rm = await build({ tag: 'a', guests: 1, bots: 0, tm: 5, rules: 'basic' });
    const { H, G: [G], all } = rm;
    try {
        const e = await startGame(rm, 2, 'm1');
        const s0 = await Promise.all(all.map(st));
        const rulesOK = await H.ev(`(()=>{const g=__fw.K.S().game;return g.rules==='basic'&&g.st.rules===(SZFR.RULE.NET|SZFR.RULE.BUILD)})()`);
        ok('A1', e.ok && s0[0].my === 0 && s0[1].my === 1 && rulesOK && s0[0].bots.join() === 'false,false', '2석 방(사람 2·봇 0): m1 · 2석 · 기본 규칙 마스크 · 두 화면 같은 판', { v: e.ok, rulesOK, rounds: s0[0].R });
        await track(tr, all);
        const gid0 = s0[0].gid;

        /* A2 동시 제출 */
        await settle(all, 1);
        const rmark = await G.ev('__rx.length');
        const [n1, n2] = await Promise.all([H.ev(SUBMIT()), G.ev(SUBMIT())]);
        const t0 = Date.now();
        const e2 = await settle(all, 2, 20000); const dt2 = Date.now() - t0;
        await sleep(2800);
        const aft = await Promise.all(all.map(st));
        await track(tr, all);
        ok('A2', e2.ok && dt2 < 12000 && aft.every(s => s.r === 2), '같은 순간 동시 제출 → 라운드 한 번만 해결(r=2 유지) · 해시 동일', { n1, n2, dt2, r: aft.map(s => s.r), h: aft.map(s => s.pub) });

        /* A3 제출 뒤 수정(다른 쪽이 내기 전) */
        await settle(all, 2);
        const n3 = await G.ev(SUBMIT(1));
        await G.wait(`__fw.state().sub&&__fw.state().sub[1]===1&&__fw.MINE`, 8000);
        const first = JSON.parse(await G.ev('JSON.stringify(__fw.MINE.o)'));
        /* 같은 화면 경로로: 다시 열기 → 다른 명령 → 확정 */
        const revised = await G.ev(`(()=>{const S=__fw.K.S(),st=S.game.st,me=__fw.K.seat();const A=JSON.stringify(__fw.MINE.o);let o=null;for(let lv=0;lv<=2&&!o;lv++)for(let sd=1;sd<12&&!o;sd++){const c=SZFR.bot(lv)(st,me,SZFR.rng(sd*31+lv))||[];if(JSON.stringify(c)!==A&&SZFR.valid(st,me,c).length>0)o=c}
            if(!o)o=[];__fw.V.reopen();__fw.V.setOrders(o,false);__fw.V.confirm();return JSON.stringify(SZFR.valid(st,me,o))})()`);
        await sleep(900);
        const pend1 = await H.ev('JSON.stringify(__fw.HS.pend[1]||null)');
        const sub1 = await H.ev('__fw.state().sub.join()');
        await shot(G, 'A3_revised_guest');
        ok('A3', pend1 === revised && JSON.stringify(first) !== revised && sub1.split(',')[1] === '1', '제출 뒤 수정: 방장이 든 명령 = 수정본(처음 것 아님) · 깃발 유지', { first: JSON.stringify(first), revised, pend1, sub1 });
        await H.ev(SUBMIT());
        const e3 = await settle(all, 3, 20000);
        /* 수정본이 실제로 적용됐나: 해결 사건에 내 이동이 들어 있다 */
        const applied = await H.ev(`(()=>{const L=__fw.K.S().game.st.L;const ev=L[L.length-1][1];const rv=${revised};const mv=rv.filter(o=>o[0]==='m').length;const got=ev.filter(x=>(x[0]==='m'||x[0]==='l')&&x[1]===1).length;return {mv,got}})()`);
        await track(tr, all);
        ok('A3b', e3.ok && applied.got >= applied.mv, '수정본 이동 명령이 해결에 반영됨', applied);

        /* A4 불법·낡은·위조 명령 */
        await settle(all, 3);
        const probe = await G.ev(`(async()=>{
            const S=__fw.K.S(),st=S.game.st,r=st.r,room=__fw.K.room,out={};
            const hostWire=null;
            out.stale=await room.intent('fw',{r:r-1,o:[['m',0,1,1]]});
            out.future=await room.intent('fw',{r:r+1,o:[]});
            out.noR=await room.intent('fw',{o:[]});
            out.junk=await room.intent('fw',{r:r,o:[null,5,['m'],['m','x','y','z'],{},['m',-1,99,1e9],['b',1e9,'Z'],'zz']});
            out.notArr=await room.intent('fw',{r:r,o:'drop table'});
            out.spoof=await room.intent('fw',{r:r,s:0,seat:0,o:[]});
            out.pl=await room.intent('fw',null);
            return JSON.stringify(out)})()`).then(JSON.parse);
        await sleep(700);
        const hp = JSON.parse(await H.ev('JSON.stringify({pend:__fw.HS.pend,sub:__fw.state().sub,r:__fw.state().r})'));
        /* 호스트 쪽 좌석 0 의 대기 명령은 위조로 생기면 안 된다 */
        const spoofOK = hp.pend[0] === undefined;
        /* 방장 좌석의 합법 명령을 게스트가 자기 명령으로 보냄 = 게스트에겐 불법(노드가 내 것이 아님) */
        const hostWire = await H.ev(`(()=>{const S=__fw.K.S(),st=S.game.st;return JSON.stringify(SZFR.bot(1)(st,0,SZFR.rng(5))||[])})()`);
        const ill = await G.ev(`(async()=>{const r=__fw.K.S().game.st.r;const x=await __fw.K.room.intent('fw',{r:r,o:${hostWire}});return JSON.stringify(x)})()`).then(JSON.parse);
        await sleep(500);
        const pend1b = JSON.parse(await H.ev('JSON.stringify(__fw.HS.pend[1]||null)'));
        const rej = x => x && x.ok === false;
        ok('A4', rej(probe.stale) && rej(probe.future) && rej(probe.noR) && rej(probe.pl) && spoofOK && Array.isArray(pend1b) && pend1b.length === 0 && ill.ok !== undefined,
            '낡은·미래·번호없음·널 페이로드 거절 · 좌석 위조 무시 · 남의 노드 명령은 걸러져 빈 명령', { probe: Object.fromEntries(Object.entries(probe).map(([a, b]) => [a, b && (b.ok ? 'ok' : b.reason)])), spoofOK, pend1b, ill: ill.ok });
        const post = await Promise.all(all.map(st)); await track(tr, all);
        ok('A4b', post[0].pub === post[1].pub && post[0].r === 3, '거절·걸러낸 뒤에도 두 화면 같은 상태(라운드 3 유지)', post.map(s => s.pub));
        /* 쓰레기 다음에도 정상 라운드가 돈다 */
        await H.ev(SUBMIT()); await G.ev(SUBMIT());
        const e4 = await settle(all, 4, 20000); await track(tr, all);
        ok('A4c', e4.ok, '쓰레기 의도 직후 정상 제출 → 라운드 4 진행', e4.ok ? e4.v : e4.vals);

        /* A5 숨은 정보: 라운드 4 에서 방장만 내고 게스트가 받은 모든 프레임을 푼다 */
        const mark = await G.ev('__rx.length');
        await H.ev(SUBNE); await sleep(1800);
        const hv = JSON.parse(await H.ev('JSON.stringify({pend:__fw.HS.pend[0]||[],seed:__fw.HS.seed,r:__fw.state().r})'));
        const needles = [String(hv.seed)].concat(hv.pend.map(o => JSON.stringify(o)), hv.pend.length ? [JSON.stringify(hv.pend)] : []);
        const sc = await G.ev(`__scan(${mark},${JSON.stringify(needles)})`);
        const sg = await G.ev(`JSON.stringify(__fw.K.S())`);
        const inState = needles.filter(n => n && sg.includes(n));
        ok('A5', hv.pend.length > 0 && sc.hits.length === 0 && inState.length === 0 && sc.dec >= 1 && hv.r === 4,
            '숨은 정보: 방장 명령·난수 시드가 (해결 전) 게스트가 받은 풀린 프레임·공유 상태에 없음', { orders: hv.pend.length, hits: sc.hits.slice(0, 3), inState, decrypted: sc.dec, undecryptable: sc.und, frames: sc.n - mark });
        await G.ev(SUBMIT());
        await settle(all, 5, 20000); await track(tr, all);
        const seed1 = String(hv.seed);

        /* 끝까지 */
        const over = await playOut(rm, [H, G], tr);
        const fin = await eqAll(all, `__fw.state().end?'1':''`, 30000);
        await sleep(1500);
        const rk = await Promise.all(all.map(st));
        ok('A6', over && fin.ok && rk[0].rank === rk[1].rank && rk[0].pub === rk[1].pub && tr.bad.length === 0,
            '끝까지: 모든 라운드·모든 화면 해시 동일 · 같은 순위 · 끝 화면 양쪽', { rank: rk.map(s => s.rank), rounds: tr.rounds(), bad: tr.bad });
        const sAll = await G.ev(`__scan(0,${JSON.stringify([seed1])})`);
        ok('A6b', sAll.hits.length === 0 && sAll.dec > 20, '판 전체: 난수 시드가 게스트가 받은 어떤 프레임(풀어서)에도 없음', { frames: sAll.n, decrypted: sAll.dec, hits: sAll.hits.slice(0, 3) });
        await shot(H, 'A6_end_host'); await shot(G, 'A6_end_guest');
        /* 끝 화면 알약 숨김 + 버튼 */
        const endInfo = await Promise.all(all.map(p => p.ev(`(()=>{const q=[...document.querySelectorAll('.lpt-hud,.lpr-hud')].map(e=>{const cs=getComputedStyle(e);const r=e.getBoundingClientRect();return {c:e.className,d:cs.display,v:cs.visibility,w:r.width}});
            const bt=[...document.querySelectorAll('.szf-wr-end .eb .szf-btn')].map(b=>b.textContent.trim());
            const note=(document.querySelector('.szf-wr-end')||{}).textContent||'';
            return JSON.stringify({hud:q,bt:bt,again:bt.length})})()`).then(JSON.parse)));
        const pillHidden = endInfo.every(i => i.hud.every(h => h.d === 'none' || h.w === 0));
        ok('A7', pillHidden && endInfo[0].again === 2 && endInfo[1].again === 1, '끝 화면: 방 알약 숨김(양쪽) · 방장=다시+나가기, 게스트=나가기만', { hud: endInfo.map(i => i.hud), bt: endInfo.map(i => i.bt) });

        /* 다시 하기 */
        await H.ev(`${k}.setOpt('tm',0)`);
        const clicked = await H.ev(`(()=>{const b=document.querySelector('.szf-wr-end .eb .szf-btn');if(!b)return false;b.click();return true})()`);
        const lob = await eqAll(all, `(()=>{const s=__fw.state();return s.phase==='lobby'&&!s.end?'1':''})()`, 15000);
        ok('A8a', clicked && lob.ok, '끝 화면 "다시"(방장) → 두 화면 모두 대기실로', { clicked, lob: lob.ok ? 1 : lob.vals });
        await shot(G, 'A8_lobby_guest_after_rematch');
        await G.ev(`${k}.ready(true)`); await sleep(600);
        await H.wait(`${k}.canStart()`, 15000);
        await H.ev('__fw.start()');
        const e8 = await eqAll(all, `(()=>{const s=__fw.state();return s.phase==='playing'&&s.r===0&&s.hasView&&!s.busy?s.pub:''})()`, 25000);
        const f8 = await Promise.all(all.map(st));
        const leftovers = await Promise.all(all.map(p => p.ev(`JSON.stringify({mine:__fw.MINE,ss:sessionStorage.getItem('fw_mine_v1'),pend:__fw.HS&&__fw.HS.pend,hs:!!__fw.HS,end:!!document.querySelector('.szf-wr-end'),endLayer:!!document.querySelector('.szf-wr-endlayer')})`).then(JSON.parse)));
        const fresh = f8.every(s => s.r === 0 && s.sub.every(x => x === 0) && s.gid !== gid0 && s.over === false) && f8[0].pub === f8[1].pub;
        const clean = leftovers[0].mine == null && leftovers[1].mine == null && Object.keys(leftovers[0].pend || {}).length === 0 && !leftovers[0].end && !leftovers[1].end && !leftovers[0].endLayer && !leftovers[1].endLayer;
        ok('A8', e8.ok && fresh && clean, '다시 하기: 새 판(r=1 · 깃발 0 · 새 gid · 해시 동일) · 옛 명령·끝 화면·타이머 잔재 없음', { fresh, clean, f8: f8.map(s => [s.r, s.sub && s.sub.join(), s.over, s.pub, s.phase]), gid0, gid: f8.map(s => s.gid), left: leftovers.map(l => [l.mine, l.ss, l.hs, l.end]) });
        await track(tr, all);

        /* A9 타이머 없음: 방장만 내고 12초 이상 해결 안 됨 → 게스트가 내면 바로 */
        await settle(all, 0);
        const cfg = await Promise.all(all.map(p => p.ev('JSON.stringify({tm:__fw.state().tm,dl:__fw.state().dl,timer:__fw.state().timer})').then(JSON.parse)));
        await H.ev(SUBMIT());
        const tw = Date.now(); let moved = false;
        let movedInfo = null; while (Date.now() - tw < 13500) { const a = await Promise.all(all.map(st)); if (a.some(s => s.r !== 0)) { moved = true; movedInfo = a.map(s => [s.r, s.sub && s.sub.join(), s.gid, s.over, s.tm, s.dl]); break; } await sleep(700); }
        const mid = await Promise.all(all.map(st));
        await G.ev(SUBMIT());
        const t9 = Date.now();
        const e9 = await settle(all, 1, 15000); const dt9 = Date.now() - t9;
        ok('A9', cfg.every(c => c.tm === 0 && c.dl === 0 && c.timer == null) && !moved && mid.every(s => s.r === 0 && s.sub[0] === 1 && s.sub[1] === 0) && e9.ok && dt9 < 9000,
            '타이머 없음: 마감 0·시계 숨김 · 방장만 낸 채 13초 해결 안 됨 · 게스트가 내자 바로 해결', { cfg: cfg[0], moved, movedInfo, midSub: mid.map(s => s.sub.join()), dt9 });
        await track(tr, all);
        ok('A10', tr.bad.length === 0, '시나리오 A 전체: 어느 라운드·어느 판도 화면 간 해시 어긋남 0', { rounds: tr.rounds(), bad: tr.bad });
        noExc('A11', all, '시나리오 A');
    } finally { await finishPages(rm); }
}

/* ═════════ 시나리오 B: 4석(방장 + 게스트 2 + 봇) · 칩 한 줄 · 자리비움 자동 · 위조 열람 ═════════ */
async function scenB() {
    const tr = new Tracker();
    const rm = await build({ tag: 'b', guests: 2, bots: 1, tm: 0 });   /* 칩·숨은 정보 검사 동안은 마감 없음 — 이어서 K.commit 으로 5초 마감을 건다 */
    const { H, G: [G1, G2], all } = rm;
    try {
        await shot(H, 'B0_lobby_host'); await shot(G1, 'B0_lobby_guest');
        const e = await startGame(rm, 4, 'm2');
        const s0 = await Promise.all(all.map(st));
        ok('B1', e.ok && s0.map(s => s.my).join() === '0,1,2' && s0[0].bots.join() === 'false,false,false,true' && s0.every(s => s.pub === s0[0].pub), '4석 방(사람 3 + 봇 1): m2 · 좌석 0/1/2 · 3번은 봇 · 해시 동일', s0.map(s => s.my + ':' + s.pub));
        await track(tr, all);
        await settle(all, 1);
        /* 칩 줄 레이아웃: 390x844 와 360x640 */
        const chipProbe = (P) => P.ev(`(()=>{const w=document.querySelector('.szf-wr-who');const cs=[...w.children];const R=cs.map(c=>c.getBoundingClientRect());const wr=w.getBoundingClientRect();
            const pill=[...document.querySelectorAll('.lpt-hud,.lpr-hud')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0);
            const pr=pill[0]||null;
            const over=pr?R.some(r=>r.right>pr.left+0.5&&r.left<pr.right-0.5&&r.bottom>pr.top+0.5&&r.top<pr.bottom-0.5):false;
            return JSON.stringify({n:cs.length,tops:R.map(r=>Math.round(r.top)),lefts:R.map(r=>Math.round(r.left)),rights:R.map(r=>Math.round(r.right)),vw:innerWidth,whoR:Math.round(wr.right),
              sep:R.every((r,i)=>i===0||r.left>=R[i-1].right-0.5),inVp:R.every(r=>r.left>=0&&r.right<=innerWidth),over:over,pill:pr&&[Math.round(pr.left),Math.round(pr.top),Math.round(pr.right),Math.round(pr.bottom)],
              clip:cs.map(c=>{const n=c.querySelector('.n');return n.scrollWidth>n.clientWidth}),names:cs.map(c=>c.querySelector('.n').textContent),cls:cs.map(c=>c.className)})})()`).then(JSON.parse);
        const c390 = await chipProbe(G1);
        ok('B2b', c390.cls.every(c => !/st1/.test(c)), '새 라운드 시작: 아무도 안 냈는데 내 칩에 제출 표시(✓)가 남지 않음', c390.cls);
        await shot(G1, 'B2_order_390x844_guest');
        await view(G1, 360, 640); await sleep(700);
        const c360 = await chipProbe(G1); const c360h = await chipProbe(H);
        await shot(G1, 'B2_order_360x640_guest');
        await view(H, 360, 640); await sleep(500); await shot(H, 'B2_order_360x640_host');
        const oneRow = c => c.n === 4 && new Set(c.tops).size === 1 && c.sep && c.inVp && !c.over;
        ok('B2', oneRow(c390) && oneRow(c360) && oneRow(await chipProbe(H)), '주문 화면 4좌석 칩: 한 줄 · 서로 안 겹침 · 화면 안 · 방 알약과 안 겹침(390x844, 360x640)', { c390, c360, c360h: await chipProbe(H) });
        await view(G1, 390, 844); await view(H, 390, 844);

        /* B3 위조 열람: 다른 게스트(G2)가 받은 프레임에 G1 의 명령이 풀려 들어 있나 */
        const mk3 = await G2.ev('__rx.length');
        const sne = await G1.ev(SUBNE); await sleep(1800);
        const g1dbg = await G1.ev('JSON.stringify({mine:__fw.MINE&&__fw.MINE.o,sent:__fw.state().sent,busy:__fw.state().busy,sub:__fw.state().sub,r:__fw.state().r,vr:__fw.state().vr})');
        const g1o = JSON.parse(await H.ev('JSON.stringify(__fw.HS.pend[1]||[])'));
        const needles = g1o.map(o => JSON.stringify(o)).concat(g1o.length ? [JSON.stringify(g1o)] : []);
        const sc = await G2.ev(`__scan(${mk3},${JSON.stringify(needles)})`);
        const stateG2 = await G2.ev('JSON.stringify(__fw.K.S())');
        const inSt = needles.filter(n => stateG2.includes(n));
        ok('B3', g1o.length > 0 && sc.otherIntents >= 1 && sc.hits.length === 0 && inSt.length === 0, '숨은 정보: 게스트 1 의 의도 프레임은 게스트 2 기기에 닿지만(관측), 방 열쇠로 풀어도 명령이 안 보임', { orders: g1o.length, otherGuestIntentFramesSeenByG2: sc.otherIntents, hFrames: sc.hFrames, und: sc.und, intentPlain: sc.smp, g1dbg, hits: sc.hits.slice(0, 3), inSt, dec: sc.dec });
        await H.ev(SUBMIT());
        await H.ev(`__fw.K.commit(g=>{g.tm=8;g.dl=__fw.K.room.clock()+8000})`);   /* 이제부터 8초 마감 — G2 는 이번 라운드 제출 안 함 → 마감에 해결 */
        const e3 = await settle(all, 2, 25000); await track(tr, all);
        ok('B3b', e3.ok, '게스트 2 미제출 → 마감에 해결 · 해시 동일(r=2)', e3.ok ? e3.v : e3.vals);

        /* B4 두 라운드 연속 미제출 → 자동(깃발 2) */
        await settle(all, 2);
        await H.ev(SUBMIT()); await G1.ev(SUBMIT());
        const e4 = await settle(all, 3, 25000); await track(tr, all);
        const fl3 = await H.ev('__fw.state().sub.join()');
        ok('B4a', e4.ok && fl3.split(',')[2] === '2', '연속 2회 미제출 → 게스트 2 가 자동(깃발 2, 양쪽 화면에 표시)', { e4: e4.ok ? 1 : e4.vals, fl3, onG1: await G1.ev('__fw.state().sub.join()'), r: await H.ev('__fw.state().r') });
        await H.ev(SUBMIT()); await G1.ev(SUBMIT());
        const dt4 = await rChange(H, 3, 20000);
        await settle(all, 4, 25000); await track(tr, all);
        ok('B4b', dt4 >= 0 && dt4 < 3000, '자동 좌석은 기다리지 않음: 사람 둘이 내면 마감(8초)을 기다리지 않고 바로 해결', { dt4 });
        /* G2 가 돌아와 내면 자동 해제 */
        await G2.ev(SUBMIT());
        await H.wait(`__fw.state().sub[2]===1`, 8000).catch(() => {});
        const back = await H.ev('__fw.state().sub.join()');
        ok('B5', back.split(',')[2] === '1', '자동이던 게스트 2 가 다시 내면 깃발 1(미제출 계수 0)', { back, r: await H.ev('__fw.state().r'), miss: await H.ev('JSON.stringify(__fw.HS.miss)') });
        await H.ev(SUBMIT()); await G1.ev(SUBMIT());
        await settle(all, 5, 25000); await track(tr, all);

        /* B6 게스트 2 기기가 사라짐(끊김) → 연속 미제출 2회 뒤 자동 · 그 뒤로는 사람 둘이 내면 마감을 기다리지 않고 바로 해결(8라운드 판의 마지막 라운드) */
        const pre6 = await H.ev('JSON.stringify({miss:__fw.HS.miss,sub:__fw.state().sub,r:__fw.state().r})');
        await G2.close(); G2.dead = true;
        let r6 = 5, line = [], dt6 = -1;
        for (let i = 0; i < 3; i++) {
            await H.ev(SUBMIT()); await G1.ev(SUBMIT());
            const f = await H.ev('__fw.state().sub[2]');
            const dt = await rChange(H, r6, 25000);
            const si = await H.ev('(()=>{const si=__fw.K.seatInfo(2);return si?[si.c,si.off,si.botDrive,Math.round(si.offMs/1000)]:null})()');
            line.push([r6, f, dt, si]); r6++;
            await settle([H, G1], r6, 25000);
            if (f === 2) { dt6 = dt; break; }
        }
        await track(tr, [H, G1]);
        ok('B6', dt6 >= 0 && dt6 < 3000, '게스트 2 기기가 사라짐 → 2라운드 미제출 뒤 자동(깃발 2) · 그 라운드는 마감(8초)을 기다리지 않고 즉시 해결', { pre6, line });
        /* 끝까지 + 끝 화면 */
        const over = await playOut({ all: [H, G1] }, [H, G1], tr);
        await eqAll([H, G1], `__fw.state().end?'1':''`, 30000);
        await sleep(1500);
        const rk = await Promise.all([H, G1].map(st));
        ok('B7', over && rk[0].rank === rk[1].rank && rk[0].pub === rk[1].pub && /^\d(,\d){3}$/.test(rk[0].rank) && tr.bad.length === 0, '4석 끝까지: 순위 4명 · 두 화면 같은 순위·상태 · 전 라운드 해시 일치', { rank: rk.map(s => s.rank), rounds: tr.rounds(), bad: tr.bad });
        /* 끝 화면 레이아웃 */
        await view(H, 390, 844); await view(G1, 390, 844); await sleep(500);
        await shot(H, 'B8_end_host_390'); await shot(G1, 'B8_end_guest_390');
        const endProbe = (P) => P.ev(`(()=>{const e=document.querySelector('.szf-wr-end');if(!e)return JSON.stringify({none:1});const hud=[...document.querySelectorAll('.lpt-hud,.lpr-hud')].map(x=>getComputedStyle(x).display+':'+Math.round(x.getBoundingClientRect().width));
            const rows=[...e.querySelectorAll('.r')].map(r=>r.getBoundingClientRect());const bt=[...e.querySelectorAll('.eb .szf-btn')].map(b=>b.getBoundingClientRect());
            const er=e.getBoundingClientRect();return JSON.stringify({hud:hud,rows:rows.length,rowsSep:rows.every((r,i)=>i===0||r.top>=rows[i-1].bottom-0.5),btnBottom:bt.map(b=>Math.round(b.bottom)),vh:innerHeight,scrolls:e.scrollHeight>e.clientHeight,eh:Math.round(er.height)})})()`).then(JSON.parse);
        const ep390 = [await endProbe(H), await endProbe(G1)];
        await view(H, 360, 640); await view(G1, 360, 640); await sleep(700);
        await shot(H, 'B8_end_host_360'); await shot(G1, 'B8_end_guest_360');
        const ep360 = [await endProbe(H), await endProbe(G1)];
        const hudOK = [...ep390, ...ep360].every(p => p.hud.every(h => h.startsWith('none') || h.endsWith(':0')));
        ok('B8', hudOK && [...ep390, ...ep360].every(p => p.rows === 4 && p.rowsSep), '끝 화면(4명): 알약 숨김 · 순위 4줄 겹침 없음 — 390x844, 360x640(스크린샷도 확인)', { ep390, ep360 });
        noExc('B9', [H, G1, G2], '시나리오 B');
    } finally { await finishPages(rm); }
}

/* ═════════ 시나리오 C: 방장 교체 (방장 페이지 닫기) + 옛 방장 재입장 ═════════ */
async function scenC() {
    const tr = new Tracker();
    const rm = await build({ tag: 'c', guests: 1, bots: 1, tm: 8 });
    const { H, G: [G], all } = rm;
    let H2 = null;
    try {
        const e = await startGame(rm, 3, 'm2');
        ok('C0', e.ok, '3석 방 시작(방장·게스트·봇)', e.ok ? e.v : e.vals);
        await track(tr, all);
        /* 1라운드는 정상으로 한 번 돌린다 */
        await settle(all, 1); await H.ev(SUBMIT()); await G.ev(SUBMIT()); await settle(all, 2, 25000); await track(tr, all);
        /* 2라운드: 게스트가 제출한 뒤 방장 기기가 사라진다 */
        await settle(all, 2);
        const gOrders = JSON.parse(await (async () => { await G.ev(SUBMIT(2)); await G.wait(`__fw.MINE&&__fw.state().sub[1]===1`, 8000); return G.ev('JSON.stringify(__fw.MINE.o)'); })());
        const gValid = JSON.stringify(gOrders);
        const hCtx = H.ctxId, url = rm.url, pre = await G.ev('__fw.state().pub');
        const hostPid = await H.ev('__fw.K.room.me.pid');
        await H.close(); H.dead = true;
        const t0 = Date.now();
        const took = await G.wait(`${k}.isHost`, 70000).then(() => true).catch(() => false);
        const tTake = Date.now() - t0;
        ok('C1', took, '방장 기기가 사라지면 게스트가 방장을 이어받음', { ms: tTake });
        /* 새 방장: 대기 명령 복원(기억해 둔 명령을 다시 보냄) + 마감 연장 */
        const regained = await G.wait(`__fw.HS&&__fw.HS.pend[1]`, 25000).then(() => true).catch(() => false);
        const pend = regained ? await G.ev('JSON.stringify(__fw.HS.pend[1])') : null;
        const stNow = await st(G);
        ok('C2', regained && (pend === gValid || stNow.r === 3), '새 방장이 게스트가 이미 낸 명령을 잃지 않음(기억한 명령 재전송 → 대기 명령 복원)', { gValid, pend, r: stNow.r, sub: stNow.sub });
        /* 라운드는 끝까지 해결된다 */
        const t1 = Date.now();
        const resolved = await G.wait(`__fw.state().r>=3&&!__fw.state().busy`, 60000).then(() => true).catch(() => false);
        const after = await st(G);
        const applied = await G.ev(`(()=>{const L=__fw.K.S().game.st.L;const ev=L[L.length-1][1];const mv=${JSON.stringify(gOrders)}.filter(o=>o[0]==='m').length;const got=ev.filter(x=>(x[0]==='m'||x[0]==='l')&&x[1]===1).length;return {mv:mv,got:got,r:L[L.length-1][0]}})()`);
        ok('C3', resolved && after.r === 3 && applied.got >= applied.mv, '방장 교체 중이던 라운드가 해결되고 게스트 명령이 반영됨(유실 없음)', { dt: Date.now() - t1, r: after.r, applied });
        await track(tr, [G]);
        /* 새 방장으로 정상 진행 */
        await settle([G], 3, 25000);
        await G.ev(SUBMIT());
        const e3 = await settle([G], 4, 30000);
        ok('C4', e3.ok, '새 방장(게스트) 혼자 사람 — 마감 또는 제출로 다음 라운드 정상 진행(방장 자리가 끊김 처리)', e3.ok ? e3.v : e3.vals);
        /* 새 방장 혼자서는 판이 마구 흘러가 버린다(옛 방장 자리가 자동이라) — 재입장 동안만 마감을 끈다(공개 API K.commit) */
        await G.ev(`__fw.K.commit(g=>{g.tm=0;g.dl=0})`);
        /* 옛 방장이 같은 기기(같은 저장소)로 초대 링크로 다시 들어온다 */
        H2 = await mkPage('cH2', 'Ann', 'ko', hCtx);
        await H2.nav(inviteToLocal(url, E.base));
        const joined = await H2.wait('window.__fw&&__fw.K&&__fw.K.room', 30000).then(() => true).catch(() => false);
        await sleep(2500);
        const view2 = await H2.wait(`__fw.state().phase==='playing'&&__fw.state().hasView`, 20000).then(() => true).catch(() => false);
        const both = [G, H2];
        const eq = await eqAll(both, `(()=>{const s=__fw.state();return s.r>=4&&!s.busy?s.pub:''})()`, 25000);
        const dbgC5 = await Promise.all(both.map(st));
        const rosterSig = `JSON.stringify(__fw.K.S().roster.map(m=>[m.n,m.r,m.seat==null?-1:m.seat]).sort())`;
        const rs = await Promise.all(both.map(p => p.ev(rosterSig)));
        const sH2 = await st(H2), sG = await st(G);
        ok('C5', joined && view2 && eq.ok && rs[0] === rs[1], '옛 방장이 초대 링크로 재입장 → 양쪽 명단 동일 · 같은 판 상태', { joined, view2, eq: eq.ok, st: dbgC5.map(x => [x.phase, x.r, x.over, x.my]), my: sH2.my, host: [sH2.host, sG.host], roster: rs[0], rs1: rs[1] === rs[0] });
        if (sH2.my == null) {
            const sp = await H2.ev(`(async()=>{const r=await __fw.K.room.intent('fw',{r:__fw.K.S().game.st.r,o:[]});return JSON.stringify({res:r,locked:!!document.querySelector('.szf-wr-lk,.szf-wr.ext'),ok:document.querySelector('.szf-wr-ok')&&getComputedStyle(document.querySelector('.szf-wr-ok')).display})})()`).then(JSON.parse);
            ok('C6', sp.res && sp.res.ok === false, '옛 방장이 관전자로 들어오면 제출 불가(커널이 거절)', sp);
        } else {
            await H2.ev(SUBMIT());
            const f = await G.wait(`__fw.state().sub[${sH2.my}]===1`, 10000).then(() => true).catch(() => false);
            ok('C6', f, '옛 방장이 자기 자리로 돌아오면 제출이 새 방장에 닿음', { my: sH2.my });
        }
        await track(tr, both);
        const bad = await H2.ev(`__fw.state().pub`);
        ok('C7', tr.bad.length === 0, '시나리오 C: 같은 라운드 해시 어긋남 0', { bad: tr.bad, rounds: tr.rounds() });
        noExc('C8', [G, H2].filter(Boolean), '시나리오 C(새 방장·재입장 기기)');
    } finally { await finishPages(rm); if (H2) { try { await closePages(E, [H2]); } catch (_) {} } }
}

/* ═════════ 시나리오 D: 관전자 · 봇 자리 이어받기 ═════════ */
async function scenD() {
    const tr = new Tracker();
    const rm = await build({ tag: 'd', guests: 1, bots: 1, tm: 0 });
    const { H, G: [G], all } = rm;
    let X = null;
    try {
        const e = await startGame(rm, 3, 'm2');
        ok('D0', e.ok, '3석 방 시작', e.ok ? e.v : e.vals);
        await track(tr, all);
        await settle(all, 1); await H.ev(SUBMIT()); await G.ev(SUBMIT()); await settle(all, 2, 25000);
        /* 진행 중 세 번째 기기가 링크로 들어온다 */
        X = await mkPage('dX', 'Eve', 'en');
        await X.nav(inviteToLocal(rm.url, E.base));
        const joined = await X.wait('window.__fw&&__fw.K&&__fw.K.room', 25000).then(() => true).catch(() => false);
        const viewed = await X.wait(`__fw.state().phase==='playing'&&__fw.state().hasView`, 25000).then(() => true).catch(() => false);
        const trio = [H, G, X];
        const eq = await eqAll(trio, `(()=>{const s=__fw.state();return s.r===2&&!s.busy?s.pub:''})()`, 20000);
        const sx = await st(X);
        const lockTxt = await X.ev(`JSON.stringify({ext:!!document.querySelector('.szf-wr.ext,.szf-wr-lk'),txt:(document.querySelector('.szf-wr-lk')||{}).textContent||'',ok:(()=>{const b=document.querySelector('.szf-wr-ok');return b?[getComputedStyle(b).display,b.disabled]:null})()})`).then(JSON.parse);
        ok('D1', joined && viewed && eq.ok && sx.my == null, '진행 중 링크로 들어옴 → 관전자(좌석 없음) · 같은 판 상태', { my: sx.my, lock: lockTxt, v: eq.ok ? 1 : eq.vals });
        await shot(X, 'D1_spectator');
        /* 관전자는 못 낸다 */
        const before = JSON.parse(await H.ev('JSON.stringify({pend:__fw.HS.pend,sub:__fw.state().sub})'));
        const att = await X.ev(`(async()=>{const r=__fw.K.S().game.st.r;const a=await __fw.K.room.intent('fw',{r:r,o:[]});const sub=__fw.submit([]);return JSON.stringify({a:a,sub:sub,mine:__fw.MINE})})()`).then(JSON.parse);
        await sleep(600);
        const after = JSON.parse(await H.ev('JSON.stringify({pend:__fw.HS.pend,sub:__fw.state().sub})'));
        ok('D2', att.a && att.a.ok === false && JSON.stringify(before) === JSON.stringify(after) && att.mine == null, '관전자 제출 시도: 거절 · 방장 대기 명령·깃발 불변 · 내 명령 기록 없음', { att, before: before.sub, after: after.sub });
        /* 라운드를 보고, 라운드 사이에 봇 자리를 잡는다 */
        await H.ev(SUBMIT()); await G.ev(SUBMIT());
        const e2 = await eqAll(trio, `(()=>{const s=__fw.state();return s.r===3&&!s.busy?s.pub:''})()`, 25000);
        await track(tr, trio);
        ok('D3', e2.ok, '관전자도 라운드 해결 연출을 보고 같은 상태(r=3) 도달', e2.ok ? e2.v : e2.vals);
        const claim = await X.ev(`__fw.K.claim(2).then(r=>JSON.stringify(r))`).then(JSON.parse);
        const took = await X.wait(`__fw.state().my===2&&__fw.state().hasView`, 15000).then(() => true).catch(() => false);
        await sleep(800);
        const eqc = await eqAll(trio, `(()=>{const s=__fw.state();return s.r===3&&!s.busy?s.pub:''})()`, 15000);
        const bots = await H.ev('__fw.state().bots.join()');
        ok('D4', took && eqc.ok && bots === 'false,false,false', '봇 자리(2번) 이어받기 → 내 좌석 2 · 봇 표시 사라짐 · 세 화면 같은 상태', { claim, bots });
        await shot(X, 'D4_took_seat');
        /* 이어받은 자리로 한 라운드 */
        const mk = await X.ev('__rx.length');
        await X.ev(SUBMIT());
        await H.wait(`__fw.state().sub[2]===1`, 8000).catch(() => {});
        const flag = await H.ev('__fw.state().sub.join()');
        await H.ev(SUBMIT()); await G.ev(SUBMIT());
        const e5 = await eqAll(trio, `(()=>{const s=__fw.state();return s.r===4&&!s.busy?s.pub:''})()`, 25000);
        const ap = await H.ev(`(()=>{const L=__fw.K.S().game.st.L;const ev=L[L.length-1][1];return ev.filter(x=>(x[0]==='m'||x[0]==='l'||x[0]==='b'||x[0]==='a')&&x[1]===2).length})()`);
        await track(tr, trio);
        ok('D5', e5.ok && flag.split(',')[2] === '1', '이어받은 좌석으로 낸 명령이 해결에 참여(깃발 1 → r=4) · 세 화면 동일', { flag, eventsSeat2: ap });
        /* 방금 이어받은 사람이 낡은 봇 대기 명령을 물려받지 않았나 + 끝까지 */
        const over = await playOut({ all: trio }, [H, G, X], tr);
        const fin = await eqAll(trio, `__fw.state().end?'1':''`, 30000);
        const rk = await Promise.all(trio.map(st));
        ok('D6', over && fin.ok && rk.every(s => s.rank === rk[0].rank && s.pub === rk[0].pub) && tr.bad.length === 0, '세 화면: 끝 화면 · 같은 순위 · 전 라운드 해시 일치', { rank: rk.map(s => s.rank), bad: tr.bad });
        noExc('D7', trio, '시나리오 D');
    } finally { await closePages(E, allPages.filter(p => !p.dead && p.label.startsWith('d'))); allPages.filter(p => p.label.startsWith('d')).forEach(p => { p.dead = true; }); }
}

/* E: 방장 교체 + 게스트 둘 — 이미 낸 두 게스트의 봉인 명령이 새 방장의 새 열쇠로 다시 봉인돼 도착하나 */
async function scenE() {
    const tr = new Tracker();
    const rm = await build({ tag: 'e', guests: 2, bots: 0, tm: 20 });
    const { H, G: [G1, G2], all } = rm;
    try {
        const e = await startGame(rm, 3, 'm2');
        ok('E0', e.ok, '3석 방(사람 3) 시작', e.ok ? e.v : e.vals);
        await settle(all, 1);
        await G1.ev(SUBNE); await G2.ev(SUBNE);
        await Promise.all([G1, G2].map(p => p.wait(`__fw.state().sub&&__fw.state().sub[__fw.state().my]===1`, 8000)));
        const mine = await Promise.all([G1, G2].map(p => p.ev('JSON.stringify([__fw.state().my,__fw.MINE.o])').then(JSON.parse)));
        await H.close(); H.dead = true;
        await Promise.race([G1.wait(`${k}.isHost`, 80000), G2.wait(`${k}.isHost`, 80000)]);
        const hostP = (await G1.ev(`${k}.isHost`)) ? G1 : G2, other = hostP === G1 ? G2 : G1;
        const got = await hostP.wait(`(()=>{const p=__fw.HS&&__fw.HS.pend;return p&&Object.keys(p).length>=2})()`, 40000).then(() => true).catch(() => false);
        const pend = JSON.parse(await hostP.ev('JSON.stringify(__fw.HS.pend)'));
        const same = mine.every(([seat, o]) => JSON.stringify(pend[seat]) === JSON.stringify(o));
        ok('E1', got && same, '방장 교체 뒤: 이미 낸 두 게스트(새 방장 자신 + 다른 게스트)의 명령이 모두 새 방장에 복원 — 다른 게스트 것은 새 방장 열쇠로 다시 봉인돼 도착', { got, mine: mine.map(m => m[0]), pendKeys: Object.keys(pend), same, newHost: hostP.label });
        const e2 = await settle([G1, G2], 2, 40000); await track(tr, [G1, G2]);
        ok('E2', e2.ok && tr.bad.length === 0, '남은 두 화면 같은 상태로 다음 라운드 해결', e2.ok ? e2.v : e2.vals);
        noExc('E3', [G1, G2], '시나리오 E');
    } finally { await finishPages(rm); }
}
/* P: 숨은 정보 단독 시험(4석, 짧음) */
async function scenP() {
    const rm = await build({ tag: 'p', guests: 2, bots: 1, tm: 0 });
    const { H, G: [G1, G2], all } = rm;
    try {
        const e = await startGame(rm, 4, 'm2'); ok('P0', e.ok, '4석 시작');
        const mk3 = await G2.ev('__rx.length');
        await G1.ev(SUBNE); await sleep(1800);
        const g1o = JSON.parse(await H.ev('JSON.stringify(__fw.HS.pend[1]||[])'));
        const needles = g1o.map(o => JSON.stringify(o));
        const sc = await G2.ev(`__scan(${mk3},${JSON.stringify(needles)})`);
        ok('P1', sc.hits.length === 0 && sc.otherIntents >= 1 && sc.dec >= 1 && needles.length > 0, '(단독 확인) 게스트 2 기기에 게스트 1 의 의도 프레임은 닿지만 명령은 풀려도 안 보임(봉인)', { needles: needles.length, otherIntents: sc.otherIntents, hits: sc.hits, sample: (sc.smp[0] || '').slice(0, 60) });
    } finally { await finishPages(rm); }
}
const SC = { A: scenA, B: scenB, C: scenC, D: scenD, E: scenE, P: scenP };
for (const [n, f] of Object.entries(SC)) {
    if (!run(n)) continue;
    console.log('\n──── 시나리오 ' + n + ' ────');
    const t0 = Date.now();
    try { await f(); } catch (e) { ok(n + '-RUN', false, '시나리오 ' + n + ' 중단', String(e && e.stack || e).slice(0, 900)); }
    console.log('(시나리오 ' + n + ' ' + Math.round((Date.now() - t0) / 1000) + 's)');
    /* 남은 이 시나리오 페이지 정리 */
    await closePages(E, allPages.filter(p => !p.dead)); allPages.forEach(p => { p.dead = true; });
}
await E.stop(); await relay.stop();
const pass = R.rows.filter(r => r.pass).length;
console.log('\n' + pass + ' pass / ' + (R.rows.length - pass) + ' fail');
process.exit(R.rows.every(r => r.pass) ? 0 : 1);

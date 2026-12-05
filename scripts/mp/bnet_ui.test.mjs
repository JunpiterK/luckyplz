/* 배틀넷 일반화 UI 검증 (lpRoomsUI.js: openHub · openBrowse · openCreate 공개 범위 · 일반 대기실 판)
   실행: MP_PORT=8442 node scripts/mp/bnet_ui.test.mjs        (환경변수 BNET_SHOTS=<폴더> 로 스크린샷 저장, 기본 %TEMP%/lp-bnet/ui/shots)
   - 하네스 로컬 릴레이(relay.mjs + shim.js)를 쓰고, 실제 게임 페이지(윷·테트로미노·룰렛)를 그대로 서빙한다.
   - shim 에는 presence 가 없어서 이 파일이 페이지마다 얇은 presence 시뮬(브로드캐스트 '__pres' 하트비트)을 문서 시작 때 심는다.
     서명 카드(room.listing)·받는 쪽 검증(roomF·codeOfF·listingKey·verify)은 실제 코드가 그대로 돈다.
   - 실제 운영 Supabase 는 건드리지 않는다(외부 요청 차단). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRelay } from './relay.mjs';
import { Edge, R, ok, sleep } from './h.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(HERE, '..', '..', 'public');
const J = JSON.stringify;
/* 공개 범위 선택기는 4칸(초대 전용·친구·공개·제목+비밀번호)이고 순서가 바뀌어 왔다 — 위치가 아니라 아이콘(칸의 .lpr-ico)으로 고른다 */
const ACC_ICON = { hidden: '🔒', friends: '👥', public: '🌐', named: '🔑' };
const SEG_FIND = (k) => `[...document.querySelectorAll('.lpr-create-sheet .lpr-seg .lpr-btn')].find(b=>{const i=b.querySelector('.lpr-ico');return i&&i.textContent===${J(ACC_ICON[k])}})`;
const pickAcc = (k) => `(()=>{const b=${SEG_FIND(k)};if(!b)throw new Error('access option not found: ${k}');b.click()})()`;
const onAcc = () => `(()=>{const m=${J(Object.fromEntries(Object.entries(ACC_ICON).map(([k, v]) => [v, k])))};const b=[...document.querySelectorAll('.lpr-create-sheet .lpr-seg .lpr-btn')].find(x=>x.classList.contains('on'));const i=b&&b.querySelector('.lpr-ico');return i?m[i.textContent]:null})()`;
const SHOTS = process.env.BNET_SHOTS || path.join(os.tmpdir(), 'lp-bnet', 'ui', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

/* supabase shim 에 presence(track · presenceState · on('presence')) 를 얹는 문서-시작 스크립트 */
const PRESENCE = `(function(){var _s;
function wrap(sb){if(!sb||sb.__pw||!sb.createClient)return sb;var oc=sb.createClient;sb.createClient=function(){var c=oc.apply(this,arguments),och=c.channel;
 c.channel=function(name,opts){var had=c.getChannels().some(function(x){return x.topic===name});var ch=och.call(c,name,opts);if(!had)patch(ch,opts);return ch};return c};sb.__pw=1;return sb}
Object.defineProperty(window,'supabase',{configurable:true,get:function(){return _s},set:function(v){_s=wrap(v)}});
function patch(ch,opts){var key=(opts&&opts.config&&opts.config.presence&&opts.config.presence.key)||('k'+Math.random().toString(36).slice(2)),remote={},mine=null,cbs=[],
 oOn=ch.on,oSub=ch.subscribe,oUn=ch.unsubscribe,timer=0;
 ch.on=function(type,filter,cb){if(type==='presence'){cbs.push(cb);return ch}return oOn.apply(ch,arguments)};
 oOn.call(ch,'broadcast',{event:'__pres'},function(m){var p=m.payload;if(!p||p.k===key)return;if(p.leave)delete remote[p.k];else remote[p.k]={p:p.p,at:Date.now()};fire()});
 function fire(){cbs.forEach(function(cb){try{cb({event:'sync'})}catch(e){}})}
 function beat(){if(mine&&ch._state==='joined')ch.send({type:'broadcast',event:'__pres',payload:{k:key,p:mine}})}
 ch.presenceState=function(){var o={},now=Date.now();Object.keys(remote).forEach(function(k){if(now-remote[k].at>5000){delete remote[k];return}o[k]=[remote[k].p]});if(mine)o[key]=[mine];return o};
 ch.subscribe=function(cb){var r=oSub.call(ch,cb);clearInterval(timer);timer=setInterval(function(){beat();fire()},1000);return r};
 ch.track=function(p){mine=p;beat();return Promise.resolve('ok')};
 ch.unsubscribe=function(){clearInterval(timer);if(ch._state==='joined')ch.send({type:'broadcast',event:'__pres',payload:{k:key,leave:1}});return oUn.call(ch)};
 window.__presTopics=(window.__presTopics||[]);window.__presTopics.push(ch.topic)}})();`;

async function dev(E, label, o = {}) {
    const P = await E.page({ label, pre: PRESENCE });
    const c = P.c;
    await c.send('Network.setBlockedURLs', { urls: ['*supabase.co*', '*googletagmanager.com*', '*google-analytics.com*', '*doubleclick*', '*pagead2*', '*googlesyndication*', '*fonts.googleapis.com*', '*fonts.gstatic.com*', '*cdn.jsdelivr.net*'] });
    P.vp = async (w, h) => { await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 }); };
    await P.vp(o.w || 390, o.h || 844);
    const kv = { luckyplz_lang: o.lang || 'ko', lp_profile: J({ nick: label.slice(0, 10), av: label.charCodeAt(0) % 16, v: 1 }) };
    if (o.ls) Object.assign(kv, o.ls);
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `try{if(sessionStorage.getItem('__init')!=='1'){var o=${J(kv)};for(var k in o)localStorage.setItem(k,o[k]);sessionStorage.setItem('__init','1')}}catch(e){}` });
    P.nav = async (u, cond, ms) => {
        await c.send('Page.navigate', { url: u.startsWith('http') ? u : E.base + u });
        await P.wait(cond || `document.readyState==='complete'&&window.LpRoomsUI&&!/stub/.test(LpRoomsUI.version)`, ms || 20000);
    };
    P.shot = async (file) => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); return file; };
    P.click = (sel) => P.ev(`(()=>{const e=document.querySelector(${J(sel)});if(!e)return false;e.click();return true})()`);
    return P;
}

const LAYOUT = `(()=>{const vw=innerWidth,vh=innerHeight,q=s=>document.querySelector(s),r=e=>e&&e.getBoundingClientRect();
 const lob=q('.lpr-lobby'),lb=q('.lpr-lb'),ft=q('.lpr-ft'),go=ft&&ft.querySelector(':scope>.lpr-btn'),body=q('.lpr-lobby .lpr-body'),chat=q('.lpr-lobby .lpr-chat'),set=q('.lpr-lobby .lpr-settings');
 const R=x=>{const b=r(x);return b?{t:Math.round(b.top),b:Math.round(b.bottom),l:Math.round(b.left),r:Math.round(b.right),h:Math.round(b.height)}:null};
 return {vw,vh,board:!!(lob&&lob.classList.contains('lpr-board')),grid:lb?getComputedStyle(lb).display:null,docX:document.documentElement.scrollWidth>vw+1,
  ft:R(ft),go:R(go),body:R(body),chat:R(chat),set:R(set),lbScroll:lb?lb.scrollHeight>lb.clientHeight+1:null,goInView:!!(go&&r(go).bottom<=vh+1&&r(go).top>=0&&r(go).right<=vw+1)}})()`;

async function main() {
    const relay = await startRelay({ port: +(process.env.MP_PORT || 8442) });
    const E = new Edge(relay.base);
    relay.pageFor = (p) => /^\/games\/[a-z0-9-]+\/$/.test(p) ? path.join(PUB, p.slice(1), 'index.html') : (p === '/' ? path.join(PUB, 'index.html') : (/^\/r\/[^/]+\/?$/.test(p) || /^\/lobby\/?$/.test(p) ? path.join(PUB, 'lobby', 'index.html') : null));
    let fatal = null;
    try {
        await E.start();
        const sizes = [['p390', 390, 844], ['l844', 844, 390], ['pc1280', 1280, 800], ['p360', 360, 640], ['l640', 640, 320], ['tab768', 768, 1024]];
        for (const gid of ['yut', 'tetris', 'roulette']) {
            const H = await dev(E, 'host' + gid.slice(0, 3), { w: 390, h: 844 }), G = await dev(E, 'gst' + gid.slice(0, 3), { w: 390, h: 844 });
            try {
                /* 1) 👥 → 같이 하기 시트(3버튼) */
                await H.nav(`/games/${gid}/?rooms=v2`);
                await H.wait(`!!document.querySelector('.lp-rooms-btn')`, 15000);
                await H.click('.lp-rooms-btn');
                await H.wait(`!!document.querySelector('.lpr-hub-sheet')`, 5000);
                const hub = await H.ev(`[...document.querySelectorAll('.lpr-hub-sheet .lpr-btn:not(.lpr-x)')].map(b=>b.textContent.trim())`);
                ok(gid + '-hub', hub.length === 3 && /대기실/.test(hub[0]) && /코드/.test(hub[1]) && /방/.test(hub[2]), '👥 → 같이 하기 시트: 대기실 찾기 · 코드로 참가 · 방 만들기', hub);
                /* 2) 방 만들기 시트: 공개 범위 · 기본값(draw=초대 전용, 그 밖=공개) */
                if (gid === 'yut') await H.shot(path.join(SHOTS, 'yut-hub-p390.png'));
                await H.click('.lpr-hub-sheet .lpr-btn.go');
                await H.wait(`!!document.querySelector('.lpr-create-sheet .lpr-seg')`, 5000);
                const sel = await H.ev(onAcc());
                const wantDef = gid === 'roulette' ? 'hidden' : 'public';
                ok(gid + '-default', sel === wantDef, '공개 범위 기본값(draw=초대 전용 · 그 밖=공개 대기실)', { sel, wantDef });
                if (gid === 'yut') await H.shot(path.join(SHOTS, 'yut-create-p390.png'));
                const titleVis0 = await H.ev(`getComputedStyle(document.querySelector('.lpr-create-sheet .lpr-in[aria-label]')||document.body).display`);
                if (gid === 'roulette') { await H.ev(pickAcc('public')); }
                /* 제목+비밀번호를 PIN 없이 누르면 막힌다(yut 에서만) */
                if (gid === 'yut') {
                    await H.ev(pickAcc('named'));
                    await H.click('.lpr-create-sheet .lpr-btn.go'); await sleep(250);
                    const blocked = await H.ev(`({room:!!LpRoomsUI.room(),msg:document.querySelector('.lpr-create-sheet .lpr-msg').textContent})`);
                    ok('yut-named-gate', !blocked.room && /PIN/.test(blocked.msg), '제목+비밀번호는 제목·PIN 없이 못 만든다', blocked);
                    await H.ev(pickAcc('public'));
                }
                const title = 'T ' + gid + ' <b>x</b>';
                await H.ev(`(()=>{const i=document.querySelector('.lpr-create-sheet input.lpr-in[maxlength="32"]');i.value=${J(title)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
                const accKey = gid === 'roulette' ? 'lpr_access_draw' : 'lpr_access';
                const saved0 = await H.ev(`localStorage.getItem('${accKey}')`);
                await H.click('.lpr-create-sheet .lpr-btn.go');
                await H.wait(`LpRoomsUI.room()&&LpRoomsUI.room().isHost`, 15000);
                const saved = await H.ev(`localStorage.getItem('${accKey}')`);
                const setup = await H.ev(`(()=>{const o=LpRoomsUI.room().state().opts||{};return {access:o.access,title:o.title}})()`);
                ok(gid + '-create', setup.access === 'public' && setup.title === title && saved === 'public', '방 만들기(공개): opts.access/title 반영 · lpr_access 기억', { setup, saved0, saved });
                /* 3) 대기실 판 모양 */
                const strip = gid === 'roulette';   /* draw 게임 = 띠형 대기실(풀 대기실 아님) */
                await H.wait(strip ? `!!document.querySelector('.lpr-strip')` : `!!document.querySelector('.lpr-lobby')`, 8000);
                await sleep(700);
                for (const [tag, w, h] of strip ? [] : sizes) {
                    await H.vp(w, h); await sleep(450);
                    const L = await H.ev(LAYOUT);
                    await H.shot(path.join(SHOTS, `${gid}-lobby-${tag}.png`));
                    const wide = w >= 720 || (w > h && h <= 560);
                    const good = L.board && L.goInView && !L.docX && (wide ? L.grid === 'grid' : L.grid === 'flex') && L.body && L.body.h >= 40;
                    ok(`${gid}-board-${tag}`, good, `대기실 판 ${w}×${h}: .lpr-board · ${wide ? '2단 grid' : '쌓기'} · 시작 버튼 화면 안 · 가로 스크롤 없음`, L);
                }
                await H.vp(390, 844); await sleep(300);
                /* 4) 임대 안내(풀 대기실·방장·draw 아님) */
                await sleep(1200);
                const lease = await H.ev(`(()=>{const e=document.querySelector('.lpr-lobby .lpr-lease');return e?e.textContent:null})()`);
                const wantLease = gid !== 'roulette';
                ok(gid + '-lease', wantLease ? !!lease : true, `임대 안내(${wantLease ? '풀 대기실=표시' : '띠형=해당 없음'})`, lease);
                /* 5) 다른 기기에서 대기실 찾기 → 입장 */
                await G.nav(`/games/${gid}/?rooms=v2`);
                await G.wait(`!!document.querySelector('.lp-rooms-btn')`, 15000);
                await G.click('.lp-rooms-btn');
                await G.wait(`!!document.querySelector('.lpr-hub-sheet')`, 5000);
                await G.ev(`document.querySelector('.lpr-hub-sheet .lpr-btn.pri').click()`);
                await G.wait(`!!document.querySelector('.lpr-browse-sheet')`, 5000);
                const row = await G.wait(`(()=>{const r=document.querySelector('.lpr-browse-sheet .lpr-dirlist .lpr-m');return r?r.textContent:false})()`, 25000, 400).catch(() => null);
                const xss = await G.ev(`!!document.querySelector('.lpr-browse-sheet .lpr-dirlist b')`);
                if (gid === 'yut') await G.shot(path.join(SHOTS, 'yut-browse-p390.png'));
                ok(gid + '-browse', !!row && row.includes('<b>x</b>') && row.includes('1/') && !xss, '대기실 찾기: 서명 검증된 방이 제목 · n/max 로 보인다(제목은 textContent)', { row, xss });
                if (row) {
                    await G.click('.lpr-browse-sheet .lpr-dirlist .lpr-m');
                    await G.wait(`!!document.querySelector('.lpr-join-sheet')`, 5000);
                    await G.click('.lpr-join-sheet .lpr-btn.pri');
                    await G.wait(`LpRoomsUI.room()&&!LpRoomsUI.room().isHost`, 20000);
                    const codes = await Promise.all([H, G].map(P => P.ev(`LpRoomsUI.room().code`)));
                    const n = await H.ev(`LpRoomsUI.room().roster().filter(m=>m.r!=='bot').length`);
                    ok(gid + '-join', codes[0] === codes[1] && n === 2, '목록에서 눌러 입장 → 같은 방 · 명단 2명', { codes, n });
                    await sleep(1200);
                    await G.vp(844, 390); await sleep(400); await G.shot(path.join(SHOTS, `${gid}-guest-l844.png`));
                    await G.vp(390, 844);
                }
            } catch (e) {
                ok(gid + '-ERR', false, 'scenario crashed', String(e && e.message || e).slice(0, 500));
                try { await H.shot(path.join(SHOTS, `${gid}-ERR-host.png`)); await G.shot(path.join(SHOTS, `${gid}-ERR-guest.png`)); } catch (_) {}
                const logs = [...H.log.slice(-8), ...G.log.slice(-8)].filter(x => /error|Error/.test(x)).slice(-6); if (logs.length) console.log(logs.join('\n'));
            } finally {
                for (const P of [H, G]) { try { await P.close(); } catch (_) {} }
            }
        }
        /* 제목+비밀번호: 공개 목록엔 안 보이고, 제목으로 찾으면 보이며, 들어갈 때 PIN 을 묻는다 */
        {
            const H = await dev(E, 'hostnam'), G = await dev(E, 'gstnam');
            try {
                await H.nav('/games/yut/?rooms=v2');
                await H.wait(`!!document.querySelector('.lp-rooms-btn')`, 15000);
                await H.click('.lp-rooms-btn'); await H.wait(`!!document.querySelector('.lpr-hub-sheet')`, 5000);
                await H.click('.lpr-hub-sheet .lpr-btn.go'); await H.wait(`!!document.querySelector('.lpr-create-sheet .lpr-seg')`, 5000);
                const saved = await H.ev(`localStorage.getItem('lpr_access')`);
                await H.ev(pickAcc('named'));
                await H.ev(`(()=>{const i=document.querySelector('.lpr-create-sheet input.lpr-in[maxlength="32"]');i.value='  Secret   Room ';i.dispatchEvent(new Event('input',{bubbles:true}));
                  const p=document.querySelector('.lpr-create-sheet .lpr-cells input');p.value='4821';p.dispatchEvent(new Event('input',{bubbles:true}))})()`);
                await H.click('.lpr-create-sheet .lpr-btn.go');
                await H.wait(`LpRoomsUI.room()&&LpRoomsUI.room().isHost`, 15000);
                const st = await H.ev(`(()=>{const r=LpRoomsUI.room(),o=r.state().opts;return {access:o.access,title:o.title,pinReq:!!r.state().pinReq,pin:r.pin}})()`);
                ok('named-create', st.access === 'named' && st.title === 'Secret Room' && st.pinReq && st.pin === '4821', '제목+비밀번호 방: opts.access=named · 제목 정규화 · PIN 필수', { st, savedBefore: saved });
                await G.nav('/games/yut/?rooms=v2');
                await G.wait(`!!document.querySelector('.lp-rooms-btn')`, 15000);
                await G.click('.lp-rooms-btn'); await G.wait(`!!document.querySelector('.lpr-hub-sheet')`, 5000);
                await G.ev(`document.querySelector('.lpr-hub-sheet .lpr-btn.pri').click()`);
                await G.wait(`!!document.querySelector('.lpr-browse-sheet')`, 5000);
                await sleep(4500);
                const pub = await G.ev(`document.querySelectorAll('.lpr-browse-sheet .lpr-dirlist .lpr-m').length+'|'+document.querySelector('.lpr-browse-sheet .lpr-msg').textContent`);
                ok('named-hidden', pub.startsWith('0|'), '공개 목록에는 제목+비밀번호 방이 안 보인다', pub);
                await G.ev(`(()=>{const i=document.querySelector('.lpr-browse-sheet .lpr-dirq input');i.value='secret room';i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.lpr-browse-sheet .lpr-dirq .lpr-btn').click()})()`);
                const row = await G.wait(`(()=>{const r=document.querySelector('.lpr-browse-sheet .lpr-dirlist .lpr-m');return r?r.textContent:false})()`, 25000, 400).catch(() => null);
                ok('named-find', !!row && row.includes('Secret Room'), '제목(대소문자 무관)으로 찾으면 보인다', row);
                if (row) {
                    await G.click('.lpr-browse-sheet .lpr-dirlist .lpr-m');
                    await G.wait(`!!document.querySelector('.lpr-join-sheet')`, 5000);
                    await G.click('.lpr-join-sheet .lpr-btn.pri');
                    await G.wait(`document.querySelectorAll('.lpr-cells input').length>=2`, 15000);
                    await G.ev(`(()=>{const l=[...document.querySelectorAll('.lpr-cells input')].pop();l.value='4821';l.dispatchEvent(new Event('input',{bubbles:true}))})()`);
                    await G.wait(`LpRoomsUI.room()&&!LpRoomsUI.room().isHost`, 20000);
                    ok('named-join', true, '목록 → PIN 요구 → 맞는 PIN 으로 입장');
                }
            } catch (e) { ok('named-ERR', false, 'named scenario crashed', String(e && e.message || e).slice(0, 500)); try { await G.shot(path.join(SHOTS, 'named-ERR-guest.png')); } catch (_) {} }
            finally { for (const P of [H, G]) { try { await P.close(); } catch (_) {} } }
        }
        /* 초대 링크 /r/CODE?g=<gid>#k= → 허브 페이지가 탐색 없이 그 게임 페이지로 replace (tetris 로 확인 — 예전엔 오프로드만) */
        {
            const H = await dev(E, 'hostinv'), G = await dev(E, 'gstinv');
            try {
                await H.nav('/games/tetris/?rooms=v2');
                await H.wait(`!!document.querySelector('.lp-rooms-btn')`, 15000);
                await H.click('.lp-rooms-btn'); await H.wait(`!!document.querySelector('.lpr-hub-sheet')`, 5000);
                await H.click('.lpr-hub-sheet .lpr-btn.go'); await H.wait(`!!document.querySelector('.lpr-create-sheet .lpr-seg')`, 5000);
                await H.ev(pickAcc('hidden'));   /* 초대 전용(roomSetup 없음) */
                await H.click('.lpr-create-sheet .lpr-btn.go');
                await H.wait(`LpRoomsUI.room()&&LpRoomsUI.room().isHost`, 15000);
                const inv = await H.ev(`({url:LpRoomsUI.room().inviteUrl(),code:LpRoomsUI.room().code,opts:LpRoomsUI.room().state().opts||{}})`);
                ok('invite-only', !inv.opts.access, '초대 전용 = roomSetup 없이(예전과 같은 opts)', inv.opts);
                const hasG = /[?&]g=tetris/.test(inv.url);
                const url = hasG ? inv.url : inv.url.replace(/(\/r\/[A-Z0-9]+)/, '$1?g=tetris');
                await G.nav(url, `location.pathname==='/games/tetris/'&&window.LpRoomsUI&&LpRoomsUI.room&&!!LpRoomsUI.room()`, 25000);
                const g = await G.ev(`({p:location.pathname+location.search,h:location.hash,code:LpRoomsUI.room().code,hist:history.length})`);
                ok('invite-g-route', g.code === inv.code && g.p.startsWith('/games/tetris/') && g.h === '', '/r/CODE?g=tetris#k= → /games/tetris/ 로 직행·입장', { url: inv.url, hasG, g });
            } catch (e) { ok('invite-ERR', false, 'invite scenario crashed', String(e && e.message || e).slice(0, 500)); }
            finally { for (const P of [H, G]) { try { await P.close(); } catch (_) {} } }
        }
    } catch (e) { fatal = e; console.log('FATAL', e && e.stack || e); }
    finally { await E.stop(); await relay.stop(); }
    const f = R.rows.filter(r => !r.pass).length + (fatal ? 1 : 0);
    console.log(`\nbnet_ui: ${R.rows.length - R.rows.filter(r => !r.pass).length} pass / ${f} fail · shots ${SHOTS}`);
    process.exit(f ? 1 : 0);
}
main();

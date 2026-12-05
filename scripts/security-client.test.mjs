/* 클라이언트 보안 회귀 검사 (2026-12-06 보안 점검)   node scripts/security-client.test.mjs   (브라우저·네트워크 불필요)
   CI-01 /ops/ 통계 라벨 이스케이프 · CI-03/EDGE-07 CDN qrcode 제거 · CI-05 저장 목록 이스케이프 · RT-02 배지 · RT-11 v1 되돌림 차단
   RT-12/EDGE-04 GA 주소의 방 코드·토큰 · A10 로그아웃 정리 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(HERE, '../public');
const rd = p => fs.readFileSync(path.join(PUB, p), 'utf8');
let fails = 0;
function ok(n, c, x) { if (!c) { fails++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x)); } }
function walk(d, out = []) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== 'node_modules') walk(p, out); } else out.push(p); } return out; }

/* CI-01 — ops: 모든 hbars 라벨은 esc 를 거친다. lname 은 잘못된 언어 태그를 그대로 돌려주지 않는다 */
{
    const s = rd('ops/index.html');
    ok('CI-01 drawDims label escaped', /label:r=>esc\(c\[2\]\(r\)\)/.test(s));
    ok('CI-01 isp not double-escaped', /\['통신사·회선',obj\(D\.isp\),r=>r\.k\]/.test(s));
    const m = /function lname\(c\)\{[^\n]*\}/.exec(s);
    ok('CI-01 lname found', !!m);
    if (m) {
        const LN = new Intl.DisplayNames(['ko'], { type: 'language' });
        const lname = new Function('LN', m[0] + '; return lname;')(LN);
        const evil = '<img src=x onerror=1>';
        ok('CI-01 lname hides invalid tag', lname(evil) === '미상', lname(evil));
        ok('CI-01 lname still names real tag', lname('ko') !== '미상');
    }
    /* hbars 호출 중 label 이 날 문자열을 돌려주는 곳이 없어야 한다: 콜백이 r.k·r.src 등을 esc 없이 반환하면 실패 */
    for (const h of s.matchAll(/hbars\([^\n]*label:(r=>[^,\n]*)/g)) {
        ok('CI-01 hbars label has esc or static', /esc\(|`/.test(h[1]), h[1]);
    }
}

/* CI-03/EDGE-07 — qrcode 는 같은 출처 사본만 */
for (const f of walk(PUB).filter(f => /\.(html|js)$/.test(f) && !/[\/]vendor[\/]/.test(f))) {
    const t = fs.readFileSync(f, 'utf8');
    ok('EDGE-07 no CDN qrcode in ' + path.relative(PUB, f), !/cdn\.jsdelivr\.net\/npm\/qrcode-generator/.test(t));
}

/* CI-05 — 저장 목록 이름 이스케이프 */
for (const g of ['car-racing', 'glory-racing']) {
    const s = rd(`games/${g}/index.html`);
    ok('CI-05 ' + g, /function lpEscL/.test(s) && /\$\{lpEscL\(list\.name\)\}/.test(s) && !/\$\{list\.name\}/.test(s));
}

/* RT-02 — 손님 난수 없는 추첨(L 비어 있음)은 증인이 있어도 'solo' */
for (const g of ['dice', 'ladder', 'lots', 'roulette', 'team']) {
    const s = rd(`games/${g}/index.html`);
    ok('RT-02 ' + g, /if\(solo\)return\{kind:'solo'/.test(s) && !/solo&&!\(w&&w\.ok>1\)/.test(s));
}

/* RT-11 — 실서비스에서 ?rooms=v1 은 v2 기본 게임에 통하지 않는다 */
{
    const req = createRequire(import.meta.url);
    globalThis.location = { hostname: 'luckyplz.com', search: '?rooms=v1', origin: 'https://luckyplz.com' };
    req(path.join(PUB, 'js/lpGames.js'));
    const L = globalThis.LpGames;
    ok('RT-11 roulette stays v2 on prod', L.v('roulette') === 'v2', L.v('roulette'));
    ok('RT-11 quiz (v1 native) unchanged', L.v('quiz') === 'v1', L.v('quiz'));
    globalThis.location = { hostname: 'localhost', search: '?rooms=v1', origin: 'http://localhost:8080' };
    ok('RT-11 localhost may still force v1', L.v('roulette') === 'v1', L.v('roulette'));
    const sf = rd('js/siteFooter.js');
    ok('RT-11 siteFooter guard', /RT-11/.test(sf) && /\(dodge\|quiz\|lobby\)/.test(sf));
}

/* EDGE-04/RT-12 — GA 주소에서 방 코드(?r=, /r/CODE)와 조각(#)을 뺀다. 모든 gtag config 가 같은 식을 쓴다 */
{
    const f = u => u.split('#')[0].replace(/([?&]r=)[^&#]*/, '$1_').replace(/\/r\/[^\/?#]+/, '/r/_');
    ok('GA strips r=', f('https://luckyplz.com/games/dice/?r=ABC123&g=x#k=a.b') === 'https://luckyplz.com/games/dice/?r=_&g=x');
    ok('GA strips /r/', f('https://luckyplz.com/r/ABC123?g=dice#k=z') === 'https://luckyplz.com/r/_?g=dice');
    const GOOD = String.raw`gtag('config','G-NZDPE3H3DQ',{page_location:location.href.split('#')[0].replace(/([?&]r=)[^&#]*/,'$1_').replace(/\/r\/[^\/?#]+/,'/r/_')})`;
    let bare = 0, withLoc = 0;
    for (const p of walk(PUB).filter(p => p.endsWith('.html'))) {
        const t = fs.readFileSync(p, 'utf8');
        bare += (t.match(/gtag\('config','G-NZDPE3H3DQ'\)/g) || []).length;
        withLoc += t.split(GOOD).length - 1;
    }
    ok('GA no bare config left', bare === 0, bare);
    ok('GA sanitized config present', withLoc >= 60, withLoc);
    /* 2차: gtag('config' 를 부르는 모든 HTML 은 정화된 page_location 을 달고 있어야 한다(전수) */
    for (const p of walk(PUB).filter(p => p.endsWith('.html'))) {
        const t = fs.readFileSync(p, 'utf8');
        if (t.includes("gtag('config'") && !t.includes('page_location:CALLBACK_URL')) ok('GA page_location sanitized in ' + path.relative(PUB, p), t.includes(GOOD));
    }
    /* 생성기 템플릿도 같은 식을 낸다 — 재생성해도 사라지지 않게. 템플릿은 중괄호를 두 번 쓴다 */
    const ROOT = path.join(HERE, '..');
    for (const g of ['gen-landing.py', 'gen-landing-i18n.py']) {
        const t = fs.readFileSync(path.join(ROOT, 'scripts', g), 'utf8').replace(/\{\{/g, '{').replace(/\}\}/g, '}').replace(/\\\\/g, '\\');
        ok('GA generator template ' + g, t.includes(GOOD), g);
    }
    /* gen-lang-home.py 는 public/index.html 을 원본으로 복제하므로 원본이 정화돼 있으면 된다 */
    ok('GA home source sanitized', fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').includes(GOOD));
}

/* XSS-INLINE — 변수로 조립한 인라인 이벤트 핸들러 속성 금지(이름·제목·주소가 따옴표로 속성을 탈출한다).
   실용 검사: on*="…" / on*='…' / on*=\"…\" 로 시작하는 속성 값의 첫 '>' 까지(최대 400자)에
   ${…} 보간이나 문자열 이어붙이기('+, "+, +', +") 가 있으면 실패.
   한계: (1) 속성 값 안의 '=>' 화살표가 '>' 로 읽혀 검사 구간이 일찍 끊긴다 (2) 여러 줄에 걸쳐 변수를 조립한 뒤
   다른 문장에서 붙이는 경우는 못 본다 (3) setAttribute('onclick', x) 처럼 속성 이름이 문자열인 경우는 못 본다.
   그래서 새 코드는 addEventListener + data-* 를 쓴다. */
{
    const BS = String.fromCharCode(92);
    const attr = new RegExp('\\bon[a-z]{3,12}\\s*=\\s*[' + BS + BS + ']?["\']', 'g');
    const concat = /["']\s*\+|\+\s*["']/;
    const hits = [];
    for (const p of walk(PUB).filter(p => /\.(html|js)$/.test(p) && !/[\/\\]vendor[\/\\]/.test(p))) {
        const t = fs.readFileSync(p, 'utf8');
        let m;
        attr.lastIndex = 0;
        while ((m = attr.exec(t))) {
            const seg = t.slice(m.index + m[0].length, m.index + m[0].length + 400);
            const gt = seg.indexOf('>');
            const a = gt < 0 ? seg : seg.slice(0, gt);
            if (a.includes('${') || concat.test(a)) hits.push(path.relative(PUB, p) + ':' + (t.slice(0, m.index).split('\n').length));
        }
    }
    ok('XSS-INLINE no variable-built inline handlers', hits.length === 0, hits);
    /* 공유 버튼: 이름이 들어가는 5개 게임은 클로저 + data-sh 로 연결한다 */
    for (const g of ['dice', 'ladder', 'roulette', 'bingo', 'team', 'lotto']) {
        const s = rd(`games/${g}/index.html`);
        ok('XSS-INLINE share wired by listener ' + g, /_lpShareWire\(/.test(s) && /data-sh="/.test(s) && !/onclick="window\.open\(/.test(s));
    }
    ok('XSS-INLINE dodge room list delegated', !/onclick="window\.spacezTryJoin/.test(rd('games/dodge/index.html')) && /data-private="/.test(rd('games/dodge/index.html')));
}

/* XSS-LIST — 결과·순위 목록은 이름을 이스케이프한다(방에서 남의 이름이 들어온다) */
{
    ok('XSS-LIST dice', /ri-name">\$\{_lpEsc\(r\.name\)\}/.test(rd('games/dice/index.html')));
    ok('XSS-LIST ladder', /match-name">\$\{_lpEsc\(m\.name\)\}/.test(rd('games/ladder/index.html')));
    ok('XSS-LIST team', /team-member">\$\{_lpEsc\(m\.name\)\}/.test(rd('games/team/index.html')));
    for (const g of ['car-racing', 'glory-racing']) {
        const s = rd(`games/${g}/index.html`);
        ok('XSS-LIST ' + g, /lp-podium-name">\$\{lpEscL\(p\.name\)\}/.test(s) && !/(rank-name|player-name)">\$\{(car|player)\.name\}/.test(s));
    }
}

/* A10 — 로그아웃 정리 */
{
    const s = rd('js/supabase-config.js');
    ok('A10 clear on SIGNED_OUT', /SIGNED_OUT'\)\s*\{\s*clearProfileCache\(\);\s*clearDeviceRoomState\(\)/.test(s));
    for (const k of ['lp_lastRoom', 'lpr_recovery', 'lpr_recent', 'lp_hostTransit', 'lp_pid']) ok('A10 clears ' + k, s.includes("'" + k + "'"));
}

/* RT-04/05/06 — 방 코어에 상한·토큰 회전이 들어 있다(동작 검증은 node scripts/mp/run.mjs spoof) */
{
    const s = rd('js/lpRoomsCore.js');
    ok('RT-04 pending cap', /npend >= 20/.test(s) && /length > 8192/.test(s));
    ok('RT-05 tok rotates on ban', /H\.tok = rid\(16\);\s*\/\* 보안\(RT-05\): 쫓겨난/.test(s));
    ok('RT-05 tok rotates on pin', /if \(on && !H\.pinReq\) H\.tok = rid\(16\)/.test(s));
    ok('RT-06 bulk join approval', /H\.newJ\.length >= 5/.test(s));
    ok('RT-01 host counts claimant as audible', !/q !== exceptP/.test(s));
    ok('RT-03 code-only window', /\(inv && inv\.fp\) \? TM\.conflictWin : 1200/.test(s));
}
console.log(fails ? fails + ' FAILED' : 'security-client: all passed');
process.exit(fails ? 1 : 0);

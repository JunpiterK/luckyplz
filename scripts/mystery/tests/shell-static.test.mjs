/* shell 담당 정적·순수 시험: 글꼴 요청 없음(S6) · 미리받기 절약 가드(S6) · 램프 문구(S3) · 초상 CSS 상자(S5) · 진입 그림(S1) · 초점 고리 규칙(S4) · 수첩 탭(S2). 브라우저 시험은 shell_*.steps.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, json } from './_env.mjs';
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, '..', '..', 'public/games/mystery/index.html'), 'utf8');

test('S6 페이지 머리에 구글 글꼴 스타일시트가 없고 글꼴 목록은 시스템 글꼴만', () => {
  const head = PAGE.slice(0, PAGE.indexOf('<body'));
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(head), '머리에 글꼴 요청');
  assert.ok(!/@import\s+url\(/.test(rd('src/00-tokens.css') + rd('src/01-base.css') + rd('src/40-shell.css')));
  const m = /--mys-font:([^;]+);/.exec(rd('src/00-tokens.css'));
  assert.ok(m && /^system-ui/.test(m[1].trim()), '시스템 글꼴이 맨 앞');
  assert.ok(/Malgun Gothic/.test(m[1]) && /Apple SD Gothic Neo/.test(m[1]) && /sans-serif\s*$/.test(m[1].trim()));
});

/* 미리받기(31-pano.js 의 saveData): navigator.connection 을 바꿔 가며 같은 함수를 실행한다 */
function saveDataWith(conn) {
  const src = rd('src/31-pano.js');
  const a = src.indexOf('function saveData()'), b = src.indexOf('\n', a);
  const fn = new Function('navigator', src.slice(a, b) + '; return saveData();');
  return fn({ connection: conn });
}
test('S6 절약 모드·2G 에서는 미리받기 가드가 켜진다', () => {
  assert.equal(saveDataWith({ saveData: true, effectiveType: '4g' }), true);
  assert.equal(saveDataWith({ effectiveType: '2g' }), true);
  assert.equal(saveDataWith({ effectiveType: 'slow-2g' }), true);
  assert.equal(saveDataWith({ effectiveType: '3g' }), false);
  assert.equal(saveDataWith({ effectiveType: '4g', saveData: false }), false);
  assert.equal(saveDataWith(undefined), false);
});
test('S6 가드는 예약(schedIdle)과 실행(idleStep) 양쪽에서 걸려 있다', () => {
  const src = rd('src/31-pano.js');
  const sched = /function schedIdle\(ms\) \{[\s\S]*?\n  \}/.exec(src)[0], step = /function idleStep\(\) \{[\s\S]*?\n  \}/.exec(src)[0];
  assert.match(sched, /saveData\(\)/); assert.match(step, /saveData\(\)/);
});

test('S3 램프 문구: 상태마다 있고 ko·en 모두 짧다', () => {
  for (const lang of ['ko', 'en']) {
    const s = json('case01/strings.shell.' + lang + '.json');
    for (const k of ['s.hint.wait', 's.hint.accuse', 's.hint.none']) {
      assert.ok(typeof s[k] === 'string' && s[k].length > 3 && s[k].length <= 60, lang + ' ' + k + ' ' + s[k]);
    }
  }
  const h = rd('src/42-hints.js');
  assert.match(h, /s\.hint\.accuse/); assert.match(h, /function gateOpen\(\)/);
  /* 귀띔이 더 없으면 '없음'이 아니라(사진 두 칸이 찼을 때) 지목 안내 — 눌림 경로와 ask 경로 둘 다 */
  assert.equal((h.match(/s\.hint\.accuse/g) || []).length >= 3, true);
});

test('S5 초상·그림은 CSS 상자를 채운다(고정 픽셀 가정 없음)', () => {
  const css = rd('src/40-shell.css');
  assert.match(css, /\.mys-s-face img\{[^}]*width:100%;height:100%;object-fit:cover/);
  const views = rd('src/30-views.css');
  assert.match(views, /\.mys-v-chip \.fc img\{[^}]*width:100%;height:100%[^}]*object-fit:cover/);
  const js = ['40-hud.js', '41-notebook.js', '43-accuse.js', '44-reveal.js', '45-result.js', '46-onboard.js'].map(f => rd('src/' + f)).join('\n');
  /* 초상 크기는 face(id, size) 인자(CSS px)뿐 — 파일 크기(160/320) 상수가 코드에 없다 */
  assert.ok(!/\b(160|320)\b[^\n]*portrait|portrait[^\n]*\b(160|320)\b/.test(js));
  assert.ok(!/naturalWidth\s*[<>=]+\s*(160|320)/.test(js));
  /* 공개 컷은 자산 크기에서 비율을 읽는다 */
  assert.match(rd('src/44-reveal.js'), /MYS\.assets\.size\(id\)[\s\S]{0,80}aspectRatio/);
});

test('S1 진입 그림: 꽉 채움 + 분수 기준점 + 막 + 디코드 뒤 나타남', () => {
  const css = rd('src/40-shell.css'), js = rd('src/51-entry.js');
  assert.match(css, /\.mys-r-hero-img\{[^}]*object-fit:cover;object-position:50% \d+%;[^}]*opacity:0/);
  assert.match(css, /\.mys-r-hero-scrim\{[^}]*linear-gradient/);
  assert.match(js, /it\.state === 'stage'/);            // 무대 판과 같은 자산 기록
  assert.match(js, /im\.decode/);                         // 디코드가 끝나야 나타남
  assert.ok(!/\bsize\(|naturalWidth|\.w\b/.test(js.slice(js.indexOf('function buildHero'), js.indexOf('function build()'))), '크기 상수·계산 없음');
});

test('S4 초점 고리: 게임 안 모든 조작 요소에 3px 고리 + 후광, 윗줄은 DOM 에서 무대보다 앞', () => {
  const css = rd('src/01-base.css');
  assert.match(css, /\.mys :is\(button,a\[href\],input,select,textarea,summary,\[tabindex\],\[role=button\][^)]*\):focus-visible\{outline:3px solid var\(--mys-lamp\)/);
  assert.match(css, /box-shadow:0 0 0 2px var\(--mys-ink-2\),0 0 0 8px rgba\(13,15,28,\.88\)/);
  assert.match(css, /data-layer=hudtop/);
  const hud = rd('src/40-hud.js');
  assert.match(hud, /insertBefore\(topL, rootEl\.firstChild\)/);
});

test('S2 수첩은 판마다 사진·증거 탭에서 시작하고 짧은 화면은 카드에 맞춰 멈춘다', () => {
  const js = rd('src/41-notebook.js'), css = rd('src/40-shell.css');
  assert.match(js, /B\.on\('round:ready'[^\n]*tabNow = 'photo'/);
  assert.match(css, /\.mys-s-nbbody\{scroll-snap-type:y proximity;\}/);
  assert.match(css, /scroll-snap-align:start/);
  assert.match(css, /@media \(max-height:700px\)\{[^}]*\.mys-s-nbp\{height:9\d%/);
});

/* ───── UI 마감(fixui 2026-12-18) 정적 검사 ───── */
test('R1 클로즈업 줄은 고정 폭이 아니라 화면 폭에 맞춘다(320px 에서 [기록] 이 잘리던 것)', () => {
  const css = rd('src/30-views.css');
  const row = /\.mys-v-crow\{([^}]*)\}/.exec(css)[1];
  assert.match(row, /width:100%/); assert.match(row, /max-width:var\(--mys-cs/);
  assert.ok(!/(^|;)width:var\(--mys-cs/.test(row), '고정 --mys-cs 폭');
  assert.match(css, /\.mys-v-crow \.mys-v-zbtn\.lamp\{[^}]*min-width:0/);
});
test('D3 사진 썸네일은 160 고정이 아니라 화면 밀도에 맞춘다', () => {
  const cam = rd('src/34-camera.js');
  assert.ok(!/capture\(160\)/.test(cam)); assert.match(cam, /U\.thumbPx\(\)/);
});
test('고르기·조준·누르기 새 문구가 ko·en 둘 다 있고 짧다', () => {
  for (const lang of ['ko', 'en']) {
    const v = json('case01/strings.views.' + lang + '.json'), s = json('case01/strings.shell.' + lang + '.json');
    for (const [o, k] of [[v, 'v.pick'], [v, 'v.noteAim'], [s, 's.acc.holdTip']]) assert.ok(typeof o[k] === 'string' && o[k].length >= 4 && o[k].length <= 32, lang + ' ' + k);
  }
});
test('F10 가로 회전 덮개는 자리 비움 창(9500) 아래 — 창이 덮개에 가려지지 않는다', () => {
  const css = rd('src/01-base.css');
  const z = +/\.mys-rotate\{[^}]*z-index:(\d+)/.exec(css)[1];
  assert.ok(z < 9500 && z > 9100, 'z=' + z);
});
test('F9 자리 비움에서 돌아오면 t0 와 lastProgressAt 을 함께 민다', () => {
  const src = rd('src/47-sound.js');
  const resume = /resume: function \(\) \{[^\n]*/.exec(src)[0];
  assert.match(resume, /MYS\.state\.set\('t0'/); assert.match(resume, /hints\.lastProgressAt/);
});
test('R3 조준선 + 는 위 svg 규칙의 translate 를 이어받지 않는다 · 대상 링이 잠금 상태를 갖는다', () => {
  const css = rd('src/30-views.css');
  assert.match(/\.mys-v-reticle \.cross\{([^}]*)\}/.exec(css)[1], /transform:none/);
  assert.match(css, /\.mys-v-ring\.tgt\.lock/);
  assert.match(rd('src/31-pano.js'), /r\.id === 'tgt'\) r\.el\.classList\.toggle\('lock'/);
});
test('R2 좁은 판은 막이 표식을 숨기고 dais_mark 는 단추로 만들지 않는다', () => {
  const css = rd('src/30-views.css'), js = rd('src/30-views.js');
  assert.match(css, /\.mys-v-narrow \.mys-v-blk\{display:none/);
  assert.match(js, /if \(!\/\^blocker\\\.\/\.test\(k\)\) return;/);
});

/* ── UI 3c(2026-12-18) ── */
test('C 전역 단추 리셋은 특이도 0(:where) — 단일 클래스 단추 규칙(배경·테두리·패딩)을 이긴다', () => {
  const base = rd('src/01-base.css');
  assert.match(base, /:where\(\.mys\) button\{font:inherit;/);
  assert.ok(!/^\.mys button\{font:inherit/m.test(base), '옛 (0,1,1) 리셋이 남아 있다');
});
test('A 방 알약: 윗줄이 --mys-pill-w 를 비우고, 코드는 감추되 인원·상태점은 남긴다', () => {
  const hud = rd('src/40-hud.js'), shell = rd('src/40-shell.css'), room = rd('src/50-room.css');
  assert.match(hud, /function pillWatch\(\)/); assert.match(hud, /--mys-pill-w/); assert.match(hud, /ResizeObserver/);
  assert.match(shell, /\.mys-s-top\{[^}]*padding:var\(--mys-safe-t\) calc\(6px \+ var\(--mys-pill-w,0px\)\) 0 6px/);
  assert.match(room, /html\.mys-inroom\.mys-run \.lpr-hud \.c\{display:none;\}/);
  assert.ok(!/html\.mys-inroom\.mys-run \.lpr-hud \.n\{display:none/.test(room), '인원을 감추면 안 된다');
});
test('D 방 지목 화면의 "안 고르면 오답" 한 줄: 방 + 켜짐일 때만, ko·en 낱말 한 쌍', () => {
  const js = rd('src/43-accuse.js');
  assert.match(js, /S\.mode === 'room' && !!\(MYS\.room && MYS\.room\.settings && MYS\.room\.settings\(\)\.includeAbstain\)/);
  assert.ok(json('case01/strings.shell.ko.json')['s.acc.abwrong'] && json('case01/strings.shell.en.json')['s.acc.abwrong']);
});
test('E 공개 3위 목록도 나간 사람 꼬리표(r.res.left)·빈 이름 대신 ?', () => {
  const js = rd('src/44-reveal.js');
  assert.match(js, /r\.name \|\| '\?'/); assert.match(js, /r\.left \? \[el\('small', \{ text: t\('r\.res\.left'\) \}\)\]/);
});
test('G 자리 비움 일시정지는 혼자 하는 판만 등록한다(방 시계는 안 멈춘다)', () => {
  assert.match(rd('src/47-sound.js'), /isActive: function \(\) \{ return S\.mode === 'solo'/);
});

/* ── UI 3c 2차(2026-12-18) ── */
test('지목 단계 윗줄 타이머는 시간만(낱말은 aria-label·지목 머리) — 좁은 폭에서 안 잘린다 · 돌아가기 링크는 종이색 · 지목 목록 위는 서서히 사라진다', () => {
  const css = rd('src/40-shell.css'), hud = rd('src/40-hud.js');
  assert.ok(!/mys-s-chip\.lbl/.test(css));
  assert.match(hud, /ui\.timer\.textContent = rest; full = t\('s\.acc\.deadline', \{ t: rest \}\)/);
  assert.match(css, /\.mys-s-back\{[^}]*color:var\(--mys-paper\)/);
  assert.match(css, /\.mys-s-accb\{[^}]*mask-image:linear-gradient\(to bottom,transparent 0,#000 8px\)/);
});

test('하단 소개 글(lp-game-about)은 페이지에 있고(FAQ 6개) 공용 도움말 시트가 보여 준다 — 화면에서는 lpHelp.js 가 숨긴다(2차 검증 F4)', () => {
  const sec = /<section[^>]*lp-game-about[\s\S]*?<\/section>/.exec(PAGE);
  assert.ok(sec, 'lp-game-about 섹션 없음');
  assert.equal((sec[0].match(/<dt/g) || []).length, 6);
  const help = fs.readFileSync(path.join(ROOT, '..', '..', 'public/js/lpHelp.js'), 'utf8');
  assert.match(help, /\.lp-game-about\{display:none!important\}/);
  assert.match(help, /\.lp-help-body \.lp-game-about\{display:block!important/);
});

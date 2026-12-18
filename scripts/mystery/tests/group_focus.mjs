/* 그룹 미스터리 — G14: 방장이 내기 입력에 글을 치는 동안 키보드 초점이 유지되는가(진짜 키 입력 한 글자씩).
   조건: (i) 치는 도중 손님이 대기실에 들어온다(명단·방 상태 방송이 쌓인다) (ii) 치는 도중 설정 칸의 토글이 바뀌어 방 상태 에코가 온다.
   매 글자 뒤: document.activeElement 가 그 입력 · 값 = 지금까지 친 글 · selectionStart = selectionEnd = 끝.
   한계: IME 조합(한글 입력기)은 흉내 낼 수 없다 — 조합 중 재그림은 이 시험이 못 본다(paintSet 은 입력이 focus 인 동안 값·노드를 건드리지 않는다).
   토글은 el.click() 으로 바꾼다 — 진짜 터치는 입력을 blur 시키므로 '입력에 초점이 있는 채로 다른 곳에서 바뀐 설정'을 만드는 방법이 이것뿐이다. */
import * as D from './group_lib.mjs';
const { sleep, J } = D;

const keyOf = (c) => {
  const up = c.toUpperCase();
  const code = /[a-z]/i.test(c) ? 'Key' + up : /[0-9]/.test(c) ? 'Digit' + c : '';
  return { key: c, text: c, unmodifiedText: c, code, windowsVirtualKeyCode: up.charCodeAt(0), nativeVirtualKeyCode: up.charCodeAt(0) };
};
async function typeKey(P, c) {
  const k = keyOf(c);
  await P.c.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, k));
  await P.c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.windowsVirtualKeyCode, nativeVirtualKeyCode: k.nativeVirtualKeyCode });
}
const probe = (P) => P.ev(`(function(){var a=document.activeElement,i=document.querySelector('.mys-r-set .mys-r-bet');
  return JSON.stringify({isBet:!!(a&&i&&a===i),v:i?i.value:null,s:i?i.selectionStart:null,e:i?i.selectionEnd:null,n:MYS.room.roster().length,
    np:(document.querySelector('.mys-r-set [data-k=np]')||{}).checked,ab:(document.querySelector('.mys-r-set [data-k=ab]')||{}).checked})})()`).then(JSON.parse);

/* ctx: { L, E, dev(label, o), url(code,key,extra), MT, ok } — group_online.mjs 가 만든 도구를 받는다 */
export async function betFocusCheck(ctx) {
  const { E, dev, url, MT, ok } = ctx;
  const H2 = await dev('H2', { nick: 'Hana2', w: 360, h: 780, lang: 'ko' });
  await H2.nav('/games/mystery/index.html?dev=1' + MT + '&lang=ko');
  await H2.wait('window.__mys&&MYS.entry.shown()', 20000);
  await D.tapName(H2, 'entry.group', 900);
  await H2.wait(`!!document.querySelector('.lpr-sheet .lpr-btn.go')`, 10000);
  await D.tapSel(H2, '.lpr-sheet .lpr-btn.go', 900);
  await D.tapSel(H2, '.lpr-sheet .lpr-btn.go', 2500);
  await H2.wait(`MYS.room.active()&&MYS.room.isHost()&&!!document.querySelector('.mys-r-set .mys-r-bet')`, 20000);
  const m = /\/r\/([0-9A-Z]{6})\?g=mystery(#.*)$/.exec(await H2.ev(`MYS.room.room().inviteUrl()`));
  const code = m[1], key = m[2];
  await D.tapSel(H2, '.mys-r-set .mys-r-bet', 300);                    // 진짜 터치로 초점
  const f0 = await probe(H2);
  const text = 'LuckyPlayers42';                                          // 14자 — 10자 이상
  let C2 = null, joinedAt = 0, joinStart = 0;
  const join = (async () => {
    joinStart = Date.now();
    C2 = await dev('C2', { nick: 'Cleo', w: 320, h: 568, lang: 'en' });
    await C2.nav(url(code, key, '&lang=en'));
    await C2.wait(`MYS.room.active()`, 30000);
    joinedAt = Date.now();
  })();
  const rows = []; let typed = '', sawJoin = -1, togg = 0, tIdx = 0;
  const chars = (text + 'abcdef').split('');                              // 손님 합류가 늦으면 더 친다(최대 20자까지)
  for (const c of chars) {
    if (typed.length >= text.length && sawJoin >= 0) break;
    if (typed.length >= 20) break;
    await typeKey(H2, c); typed += c; tIdx++;
    await sleep(320);
    if (tIdx === 4 || tIdx === 8) { await H2.ev(`(function(){var c=document.querySelector('.mys-r-set [data-k=np]');c.click();return c.checked})()`); togg++; await sleep(250); }
    const p = await probe(H2);
    if (sawJoin < 0 && p.n >= 2) sawJoin = tIdx;
    rows.push({ k: tIdx, typed, isBet: p.isBet, v: p.v, s: p.s, e: p.e, n: p.n, np: p.np });
  }
  await join.catch(() => {});
  await sleep(700);
  const bad = rows.filter(r => !r.isBet || r.v !== r.typed || r.s !== r.typed.length || r.e !== r.typed.length);
  const overlap = rows.filter(r => r.n >= 2).length;                      // 손님이 들어온 뒤에도 친 글자 수
  await D.snap(H2, 'g14_typing_host');
  ok('G14a', rows.length >= 10 && bad.length === 0 && togg === 2 && overlap >= 1 && rows.some(r => r.n < 2),
    '방장이 내기 입력에 ' + rows.length + '글자를 진짜 키로 한 글자씩 침 — 도중에 손님 합류·설정 토글 에코 → 매 글자 뒤 초점·값·커서가 그대로', J({ n: rows.length, bad: bad.slice(0, 3), overlap, togg, joinMs: joinedAt - joinStart, first: f0 }));
  /* 마치면 값이 방 전체에 방송된다 */
  await D.tapSel(H2, '.mys-r-rules', 400);
  await sleep(1300);
  const fin = await Promise.all([H2, C2].map(P => P.ev(`JSON.stringify({bet:MYS.room.settings().bet,is:(document.querySelector('.mys-r-betis')||{}).textContent||''})`).then(JSON.parse)));
  const npNow = await probe(H2);
  ok('G14b', fin[0].bet === typed && fin[1].bet === typed && fin[1].is.includes(typed) && npNow.np === false && npNow.ab === true,
    '치기를 마치면(blur) 방장 설정·손님 대기실에 같은 내기가 보인다 · 토글은 두 번 눌러 처음 값(전원 정답 벌칙 없음 꺼짐·기권 오답 켜짐)', J({ fin, np: npNow.np, ab: npNow.ab, typed }));
  return { H2, C2 };
}

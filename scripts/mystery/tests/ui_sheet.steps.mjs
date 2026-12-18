/* 화면 대조용 캡처(진짜 입력, 솔로 한 판): 진입·확대 창·클로즈업·수첩·귀띔·지목·공개·결과를 TAG 이름으로 저장한다.
   ONLY=1 → 360x780 ko, ONLY=2 → 320x568 en, ONLY=3 → 1280x800 ko 마우스.  TAG=before|after, MYS_OUT=캡처 폴더. 검사가 아니라 사진 수집이라 audit 는 끈다.
   실행: TAG=after ONLY=1 node scripts/frontier/shot.mjs scripts/mystery/tests/ui_sheet.steps.mjs --timeout 280 */
import { check, note, finish, truth } from './_drive.mjs';
import * as R from './_round.mjs';
const TAG = process.env.TAG || 'after';
const CFG = { '1': { lang: 'ko', w: 360, h: 780 }, '2': { lang: 'en', w: 320, h: 568 }, '3': { lang: 'ko', w: 1280, h: 800, input: 'mouse' } };
export default async function (p) {
  const only = process.env.ONLY || '1';
  const cfg = Object.assign({ audit: false }, CFG[only]);
  const run = R.newRun(p, TAG + '_' + cfg.w + cfg.lang, Object.assign({ seed: 7 }, cfg));
  const { H } = run;
  await R.open(run);
  await R.pins(run);
  await R.tobyPhoto(run);
  await R.claimPhoto(run, 'hale');
  await R.seeLooks(run);
  await H.T('btn.notebook', { wait: 700 }); await H.snap('nb-photo');
  await H.T('tab.people', { wait: 500 }); await H.snap('nb-people');
  await H.T('tab.talk', { wait: 500 }); await H.snap('nb-talk');
  await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(500);
  await p.eval(`__mys.skip(100000)`); await p.sleep(400);
  await H.T('btn.hint', { wait: 700 }); await H.snap('hint');
  await p.key('Escape', 'Escape', 'keyDown', 27); await p.key('Escape', 'Escape', 'keyUp', 27); await p.sleep(500);
  const tr = await truth(p);
  await R.accuse(run, { who: tr.c, where: tr.hide, how: true, photoB: true });
  await R.reveal(run);
  finish('ui_sheet ' + TAG);
}

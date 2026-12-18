/* shell: 램프 문구(S3) — 상태마다 참인 한 줄. 사진이 모자랄 때(덜 막힘) = '한동안 새 단서가 없으면 켜져요'(wait),
   사진 두 칸이 찬 뒤 아직 지목 전 = 핀이 지목을 권한다(accuse), 램프가 켜지면 귀띔 카드. ko·en. 실행: node scripts/frontier/shot.mjs scripts/mystery/tests/shell_hints.steps.mjs --timeout 280 */
import { check, note, finish } from './_drive.mjs';
import * as R from './_round.mjs';
async function toastText(p) { return p.eval(`(function(){var e=MYS.dev.el('hud.toast'); return e?e.textContent.trim():'';})()`); }
export default async function (p) {
  const lang = process.env.LANG_T || 'ko';
  const run = R.newRun(p, 'shell_hints_' + lang, { lang, w: 360, h: 780 });
  const { H } = run;
  await R.open(run); await R.pins(run); await R.followRings(run);
  const t = async (k) => p.eval(`MYS.i18n.t(${JSON.stringify(k)})`);
  const gate = async () => JSON.parse(await p.eval(`JSON.stringify(MYS.rules.gate(MYS.state.photos))`));
  check(!(await gate()).open, '시작: 지목 아직 잠김');
  /* ① 아직 덜 모음 + 램프 꺼짐 → wait */
  await p.eval(`MYS.dev.el('hud.toast')&&0`);
  await H.T('btn.hint', { wait: 500 });
  const w = await toastText(p);
  check(w === (await t('s.hint.wait')), '램프 꺼짐·사진 덜 모음 → wait 문구: ' + w);
  /* ② 말 사진들로 두 칸 채우기 */
  for (const who of ['hale', 'oscar', 'hannah', 'maya']) { await R.claimPhoto(run, who); if ((await gate()).open) break; }
  check((await gate()).open, '사진 두 칸이 찼다(지목 열림)');
  await p.eval(`MYS.shell.hints.hide&&MYS.shell.hints.hide(); 0`);
  const lit = await p.eval(`MYS.shell.hints.lamp()`);
  note('램프 켜짐=' + lit);
  if (!lit) {
    await p.sleep(3500);   // 이전 토스트가 사라지게
    await H.T('btn.hint', { wait: 500 });
    const a = await toastText(p);
    check(a === (await t('s.hint.accuse')), '램프 꺼짐·사진 두 칸 참 → 지목을 권하는 한 줄: ' + a);
    check(!/\d+\s*(초|sec)/.test(a) && a.length <= 40, '한 줄(짧음)');
    check(!(await p.eval(`MYS.shell.hints.card()`)), '이때 귀띔 카드는 안 열림(점수 깎임 없음)');
  }
  check((await p.eval(`MYS.state.hints.used`)) === 0, '귀띔을 쓰지 않았다');
  await H.snap('accuse-nudge');
  finish('shell_hints_' + lang);
}

/* 한 판을 진짜 터치·마우스·키로 끝까지 도는 공용 진행기. 단계마다 시간·화면 점검을 남긴다.
   cfg: { seed, lang, w, h, bottomInset, input:'touch'|'mouse', follow(고리 따라가기=연습 첫 판), who:'right'|'wrong'|'ask'|null,
          photos:false(사진 0장), hints:n(힌트 n번), askKey(ask 용 이름), audit:true, snap:true, claims:'all'|'same' } */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mk, OUT, check, note, fails, truth, T0 } from './_drive.mjs';

export function newRun(p, tag, cfg) {
  const H = mk(p, tag, cfg);
  const run = { H, p, cfg, marks: [], t0: 0, truth: null, shots: {} };
  run.mark = (name) => { const t = (Date.now() - run.t0) / 1000; run.marks.push([name, t]); console.log('  T+' + t.toFixed(1) + 's ' + name); };
  run.table = () => {
    let prev = 0; const rows = run.marks.map(([n, t]) => { const r = n + ' ' + (t - prev).toFixed(1) + 's (누적 ' + t.toFixed(1) + ')'; prev = t; return r; });
    console.log('  ── 단계 시간(기계 하한, 읽는 시간 제외) ──\n  ' + rows.join('\n  '));
  };
  return run;
}

export async function open(run) {
  const { p, H, cfg } = run;
  await p.open('/games/mystery/?dev=1&lang=' + (cfg.lang || 'ko') + (cfg.seed != null ? '&seed=' + cfg.seed : ''),
    { w: cfg.w || 360, h: cfg.h || 780, dpr: cfg.dpr || 1, settle: 0, clear: true });
  run.t0 = Date.now();
  if (process.env.MYS_CPU) await p.cdp('Emulation.setCPUThrottlingRate', { rate: +process.env.MYS_CPU }).catch(() => note('CPU 제한 에뮬레이션 불가'));
  if (cfg.safe) await p.cdp('Emulation.setSafeAreaInsetsOverride', { insets: cfg.safe }).catch(() => note('안전영역 에뮬레이션 불가'));
  await p.sleep(1500);   // 1.5초 시점
  if (cfg.snap !== false) await H.snap('t1.5');
  /* 1.5초에 화면에 보이는 것: 진입 단추 + (부팅 덮개는 걷혀 있어야) */
  const boot = await p.eval(`(function(){var b=document.getElementById('mys-boot'); return b&&!b.hidden&&getComputedStyle(b).display!=='none'?1:0;})()`);
  check(!boot, tag(run) + ' 1.5초: 부팅 덮개 걷힘');
  const names = await H.names();
  check(names.includes('entry.solo') && names.includes('entry.group'), tag(run) + ' 1.5초: 혼자/같이 단추 보임');
  if (cfg.audit !== false) await H.audit('entry', { needTarget: true });
  run.mark('열림→진입화면');
}
const tag = (run) => run.H.tag;

export async function pins(run) {
  const { H, p, cfg } = run;
  await H.T('entry.solo', { wait: 1300, mouse: cfg.input === 'mouse' });
  run.mark('혼자 하기');
  if (cfg.audit !== false) await H.audit('pin0');
  let n = 0;
  while (await H.where('onboard.next') && n < 6) { if (n === 0 && cfg.snap !== false) await H.snap('pin'); await H.T('onboard.next', { wait: 350, mouse: cfg.input === 'mouse' }); n++; }
  check(n === 3, tag(run) + ' 핀 카드 3장(실제 ' + n + ')');
  run.mark('핀 3장 읽기');
  if (cfg.audit !== false) await H.audit('stage-ready');
}

/* 첫 판: 화면의 고리만 따라 누른다. 고리나 캡션이 없는 순간이 2초 넘게 이어지면 '숨은 동작'으로 실패. */
export async function followRings(run) {
  const { H, p, cfg } = run;
  let blind = 0, steps = 0, lastCap = '';
  const seenCaps = [];
  for (let i = 0; i < 60; i++) {
    const r = JSON.parse(await p.eval(`JSON.stringify((function(){var r=document.querySelector('.mys-s-ptr'); var c=document.querySelector('.mys-s-ocap'); var q=r&&r.style.display!=='none'?r.getBoundingClientRect():null; return {ring:q&&{x:q.left+q.width/2,y:q.top+q.height/2},cap:c&&c.innerText.trim(),act:MYS.shell.onboard.isActive(),eyeSel:MYS.state.at.eye,view:MYS.state.at.view}})())`));
    if (!r.act) break;
    if (r.cap && r.cap !== lastCap) { seenCaps.push(r.cap); lastCap = r.cap; run.mark('안내: ' + r.cap); if (cfg.audit !== false) await H.audit('ob:' + r.cap.slice(0, 8)); }
    if (!r.ring) {
      if (!r.cap) { blind++; if (blind > 6) { check(false, tag(run) + ' 안내 중 고리·캡션 모두 없음(숨은 동작?)'); break; } }
      await p.sleep(350); continue;
    }
    blind = 0;
    /* 셔터 고리: 사람을 전부 세워 읽을 수 있게 한 뒤 누른다(다른 체격까지 세워 본다 — 첫 판 사람도 칩을 눌러 볼 수 있다) */
    const sw = await H.where('chip.stand.hale');
    if (sw && /찍어요|Shoot|shot|Snap/i.test(r.cap || '')) {
      for (const id of ['hale', 'oscar', 'hannah', 'maya']) { const on = await p.eval(`MYS.state.at.standing.indexOf('${id}')>=0`); if (!on) await H.T('chip.stand.' + id, { wait: 250 }); }
      if (cfg.snap !== false) await H.snap('A-all-standing');
      run.allStood = true;
    }
    if (r.cap && /세워|Stand/i.test(r.cap) && !run.shots.bare) { run.shots.bare = await H.snap('A-bare'); }
    await p.tap(r.ring.x, r.ring.y); steps++;
    await p.sleep(1200);
  }
  check(steps >= 8, tag(run) + ' 고리 따라 누른 횟수 ' + steps + ' (>=8)');
  const st = await H.st();
  check(st.photos.some(x => x.startsWith('toby')), tag(run) + ' 안내만 따라 토비 사진을 찍음');
  run.mark('첫 안내 끝(토비 사진·말 확인 1)');
  return seenCaps;
}

/* 직접: 시계 자리 → 서서 보기 → 토비 눈 → 창 → 사람 세우기 → 셔터 (시드 판 — 안내 없음) */
export async function tobyPhoto(run) {
  const { H, p, cfg } = run;
  const m = cfg.input === 'mouse';
  await H.T('spot.corridor_clock', { wait: 1500, mouse: m });
  if (cfg.audit !== false) await H.audit('at-clock');
  await H.T('btn.stand', { wait: 1800, mouse: m });
  if (cfg.audit !== false) await H.audit('pano-clock');
  await H.T('chip.eye.toby', { wait: 500, mouse: m });
  await H.T('hot.window', { wait: 1500, mouse: m });
  if (cfg.audit !== false) await H.audit('zoom');
  run.shots.bare = await H.snap('A-bare');
  await H.T('btn.place', { wait: 600, mouse: m });
  for (const id of ['hale', 'oscar', 'hannah', 'maya']) await H.T('chip.stand.' + id, { wait: 250, mouse: m });
  if (cfg.snap !== false) await H.snap('A-all-standing');
  if (cfg.audit !== false) await H.audit('zoom-stand');
  run.mark('토비 눈·사람 세우기');
  await H.T('shutter', { wait: 1400, mouse: m });
  const st = await H.st();
  check(st.photos.some(x => x.startsWith('toby')), tag(run) + ' 토비 사진 찍힘');
  run.mark('사진 A');
}

/* 말 자리 사진: 말 카드 → 그 자리로 → 그 사람의 눈 → 셔터 */
export async function claimPhoto(run, who) {
  const { H, p, cfg } = run;
  const m = cfg.input === 'mouse';
  await H.T('btn.notebook', { wait: 700, mouse: m });
  await H.T('tab.talk', { wait: 400, mouse: m });
  await H.T('talk.' + who + '.go', { wait: 2200, mouse: m });
  let st = await H.st();
  if (st.eye !== who) await H.T('chip.eye.' + who, { wait: 500, mouse: m });
  /* 그림이 아직 오는 중이면 셔터가 꺼져 있다 — 켜질 때까지 기다리고, 기다린 시간을 잰다(느린 회선에서 사람이 겪는 값) */
  const tw = Date.now(); let wms = 0;
  for (let k = 0; k < 60; k++) { const on = await p.eval(`(function(){var e=MYS.dev.el('shutter'); return !!e && e.getAttribute('aria-disabled')!=='true';})()`); if (on) break; await p.sleep(250); }
  wms = Date.now() - tw; if (wms > 800) note(tag(run) + ' ' + who + ' 자리 그림 대기 ' + (wms / 1000).toFixed(1) + '초(셔터 꺼짐)');
  await p.sleep(300);
  run.shots['claim_' + who] = await H.snap('claim-' + who);
  const before = (await H.st()).photos.length;
  await H.T('shutter', { wait: 1300, mouse: m });
  st = await H.st();
  const added = st.photos.length - before;
  note(tag(run) + ' ' + who + ' 사진: ' + (added > 0 ? '+1' : '교체/없음') + ' → ' + st.photos.join(','));
  return st;
}

export async function seeLooks(run) {
  const { H, cfg } = run; const m = cfg.input === 'mouse';
  await H.T('btn.back', { wait: 1500, mouse: m });
  for (const h of ['shards', 'wet']) {
    await H.T('hot.' + h, { wait: 1500, mouse: m });
    if (cfg.audit !== false && h === 'shards') await H.audit('closeup');
    if (cfg.snap !== false) await H.snap('closeup-' + h);
    await H.T('btn.record', { wait: 600, mouse: m }); await H.T('btn.closeback', { wait: 1200, mouse: m });
  }
  for (const h of ['scope', 'chest']) {
    await H.T('hot.' + h, { wait: 1500, mouse: m });
    if (cfg.snap !== false) await H.snap('still-' + h);
    await H.T('btn.record', { wait: 600, mouse: m }); await H.T('btn.closeback', { wait: 1200, mouse: m });
  }
  run.mark('들여다보기 4곳');
}

/* ask: 화면 캡처를 만들어 두고 내가 보고 답을 파일로 쓸 때까지 기다린다. 답: 범인 id(hale|oscar|hannah|maya) + 공백 + 숨긴 곳(scope|chest) */
export async function askMe(run, key) {
  const { p } = run;
  const ans = OUT + 'ans_' + key + '.txt'; try { fs.unlinkSync(ans); } catch (e) {}
  const files = [run.shots.bare].concat(['hale', 'oscar', 'hannah', 'maya'].map(w => run.shots['claim_' + w])).filter(Boolean);
  const mont = OUT + 'ask_' + key + '.png';
  spawnSync('python', ['-c', `
import sys
from PIL import Image
fs=sys.argv[2:]
ims=[Image.open(f).convert('RGB') for f in fs]
tiles=[i.crop((0,40,i.width,min(i.height,410))) for i in ims]
w,h=tiles[0].size; cols=3; rows=(len(tiles)+cols-1)//cols
m=Image.new('RGB',(w*cols,h*rows),(0,0,0))
for n,t in enumerate(tiles): m.paste(t,((n%cols)*w,(n//cols)*h))
m.save(sys.argv[1])`, mont].concat(files));
  console.log('ASK ' + key + ' ' + mont + ' (칸 순서: 맨 위 그림자 / 헤일 / 오스카 / 한나 / 마야 의 말 자리 사진 직전 화면)');
  for (let i = 0; i < 480; i++) { if (fs.existsSync(ans)) { const a = fs.readFileSync(ans, 'utf8').trim().split(/\s+/); console.log('ANSWER ' + key + ' ' + a.join(' ')); return a; } await p.sleep(500); }
  throw new Error('답 파일을 기다리다 시간 초과: ' + ans);
}

/* 지목 → 제출 */
export async function accuse(run, o) {
  const { H, p, cfg } = run; const m = cfg.input === 'mouse';
  await H.T('btn.accuse', { wait: 1200, mouse: m });
  if (cfg.audit !== false) await H.audit('accuse-top');
  await H.T('acc.who.' + o.who, { wait: 400, mouse: m });
  await H.T('acc.photoA', { wait: 400, mouse: m });
  if (o.photoB !== false) {
    /* 증거 B: 지목한 사람의 이름이 적힌 사진을 고른다(화면 글자를 읽는다) */
    const nm = await p.eval(`MYS.i18n.t('name.'+${JSON.stringify(o.who)})`);
    const bn = (await H.names()).filter(n => /^acc\.photoB/.test(n));
    let pick = null;
    for (const n of bn) { const tx = await p_text(p, n); if (tx && tx.indexOf(nm) >= 0 && !pick) pick = n; }
    note('증거 B 후보 ' + bn.length + '개 중 "' + nm + '" 이름이 적힌 것: ' + pick);
    await H.T(pick || 'acc.photoB', { wait: 400, mouse: m });
  }
  if (o.where) await H.T('acc.where.' + o.where, { wait: 400, mouse: m });
  if (o.how) {
    const ids = (await H.names()).filter(n => /^acc\.how\./.test(n));
    let pick = null;
    for (const n of ids) { const tx = await p_text(p, n); if (/얼음|\bice\b|melt/i.test(tx || '')) pick = n; }
    if (!pick) pick = ids[0];
    await H.T(pick, { wait: 400, mouse: m });
  }
  if (cfg.snap !== false) await H.snap('accuse-filled');
  await p.eval(`document.querySelector('.mys-s-accb').scrollTop=9999`); await p.sleep(250);
  if (cfg.audit !== false) await H.audit('accuse-bottom');
  run.mark('지목 입력');
  const w = await H.where('acc.submit');
  if (m) { await p.mouse(w.x + w.w / 2, w.y + w.h / 2, 'mouseMoved'); await p.mouse(w.x + w.w / 2, w.y + w.h / 2, 'mousePressed'); await p.sleep(2300); await p.mouse(w.x + w.w / 2, w.y + w.h / 2, 'mouseReleased'); }
  else { await p.touch('touchStart', w.x + w.w / 2, w.y + w.h / 2); await p.sleep(2300); await p.touch('touchEnd'); }
  await p.sleep(1200);
  run.mark('길게 눌러 제출');
}
const p_text = (p, name) => p.eval(`(function(){var e=MYS.dev.el(${JSON.stringify(name)}); return e?e.innerText:null;})()`);

export async function reveal(run) {
  const { H, p, cfg } = run; const m = cfg.input === 'mouse';
  await p.sleep(1500);
  if (cfg.snap !== false) await H.snap('reveal');
  if (cfg.audit !== false) await H.audit('reveal-a', { needTarget: false });
  for (let i = 0; i < 12; i++) {
    const w = await H.where('reveal.skip'); if (!w) break;
    await H.T('reveal.skip', { wait: 1300, mouse: m });
    if (i === 1 && cfg.audit !== false) await H.audit('reveal-b', { needTarget: false });
  }
  await p.sleep(1500);
  run.mark('공개 건너뛰기');
  if (cfg.snap !== false) await H.snap('result');
  const st = await H.st();
  check(st.ph === 'result', tag(run) + ' 결과 화면에 도착(phase=' + st.ph + ')');
  if (cfg.audit !== false) await H.audit('result-top', { allowLow: true });
  const out = JSON.parse(await p.eval(`JSON.stringify(MYS.state.result||null)`));
  await p.eval(`var b=document.querySelector('.mys-s-resb'); if(b) b.scrollTop=9999`); await p.sleep(300);
  if (cfg.snap !== false) await H.snap('result-bottom');
  if (cfg.audit !== false) await H.audit('result-bottom', { allowLow: true });
  run.mark('결과');
  return out;
}

export function errorsCheck(run) {
  return run.p.eval(`JSON.stringify(__mys.errors)`).then(s => { const e = JSON.parse(s); check(e.length === 0, tag(run) + ' 게임 안 오류 0건' + (e.length ? ' ' + e.join(' / ') : '')); return e; });
}

/* 이름 붙은 요소가 안 보일 때(레이스 진단): 개발 추적(MYS.dev.trace)·장면 상태·토스트를 남긴다 */
export async function dumpWhy(run, what) {
  const { p } = run;
  const info = await p.eval(`JSON.stringify({trace:(MYS.dev.trace||[]).slice(-40),view:MYS.state.at.view,spot:MYS.state.at.spot,phase:MYS.state.phase,scenes:Object.keys(MYS.views._.scenes).map(function(k){var e=MYS.views._.scenes[k];return k+':'+(e.hidden?'hidden':'shown')+(e.className.indexOf('pre')>=0?'/pre':'');}),toast:(document.querySelector('.mys-s-toast')||{}).textContent||null,ov:!!document.querySelector('.lp-ap-ov.on'),errs:MYS.dev.errors.slice(-3)})`);
  console.log('  DIAG ' + what + ' ' + info);
  return info;
}

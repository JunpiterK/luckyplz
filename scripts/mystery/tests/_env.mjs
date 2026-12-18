/* 규칙 시험 공용: 브라우저 없이 20-rules.js·21-lint.js 를 같은 realm 에서 불러온다(vm 은 배열 프로토타입이 달라 deepEqual 이 깨진다). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
export const json = f => JSON.parse(rd(f));

export function load() {
  const cd = json('case01/case.json'), geom = json('case01/geom.json'), plan = json('case01/assets.plan.json');
  const strings = { ko: json('case01/strings_ko.json'), en: json('case01/strings_en.json') };
  const MYS = { __core: true, mods: { add() {} }, data: { case: cd, geom, plan, strings } };
  const window = { MYS };
  for (const f of ['src/20-rules.js', 'src/21-lint.js']) new Function('window', rd(f))(window);
  return { MYS, R: MYS.rules, cd, geom, plan, strings };
}

/* core 10-core.js 의 rng 블록만 잘라 평가한다(core 는 DOM 이 필요해서 통째로는 못 부른다) */
export function coreRng() {
  const src = rd('src/10-core.js'), a = src.indexOf('var rng = MYS.rng = {'), b = src.indexOf('/* ── store');
  const MYS = {};
  new Function('MYS', src.slice(a, b))(MYS);
  return MYS.rng;
}
export function t(strings, lang) {
  const S = strings[lang], E = strings.en;
  return (key, vars) => {
    let s = S[key]; if (s == null) s = E[key]; if (s == null) throw new Error('missing string ' + key);
    return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
  };
}
export const len = s => Array.from(String(s)).length;

/* 가능한 모든 판: (c,l) 8 × 배치 24 × 숨김 2 = 384 */
export function enumerate(R, cd) {
  const ids = cd.cast.map(p => p.id), cls = Object.fromEntries(cd.cast.map(p => [p.id, p.cls]));
  const perms = [];
  (function rec(a, rest) { if (!rest.length) { perms.push(a); return; } rest.forEach((x, i) => rec(a.concat(x), rest.filter((_, j) => j !== i))); })([], ids);
  const out = [];
  for (const c of ids) for (const l of ids) { if (cls[l] === cls[c]) continue;
    perms.forEach(perm => cd.hides.forEach(h => out.push(R.buildRound(cd, { c, l, perm, hide: h.id }, 0)))); }
  return out;
}

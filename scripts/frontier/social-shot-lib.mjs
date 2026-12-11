/* 빛길 화면 검수용 공용 조각 — shot.mjs 의 단계 파일이 가져다 쓴다.
     import { boot, PEERS, full, S } from './social-shot-lib.mjs';
   boot(p, lang, {sec, bloc, w, h, url})  : 일회용 저장 + 가짜 서버(FakeSocial, 페이지 안) + 가짜 방송망을 심고 /games/frontier/ 를 연다.
     페이지 쪽 손잡이: __fake(서버) · __UIDS · __calls(RPC 이름 기록) · __rt(가짜 방송망) · __inject(msg) · __setUser(uid) · __install({deps})
   PEERS: 실제 WebCrypto 로 서명하는 가짜 사람 — await __peer('ann', __UIDS.ann); await __send('ann','hb',{p:1,b:'commons',s:61});
   실제 Supabase 는 한 번도 부르지 않는다(첫 로드 전에 sessionStorage 로 '서버 없음' 음수 캐시를 심는다). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const today = () => { const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
const mis = (ids, s) => Object.fromEntries(ids.map((i) => [i, { s: s ?? 7, b: 30000, t: 2, f: 0 }]));
export function full() {
  const now = Date.now();
  return {
    v: 1, rev: 5, created: now - 86400000 * 3, upd: now, lastSeen: now,
    res: { prp: 40, aly: 120, dat: 30 }, tech: { hull: 1, damp: 1, tank: 0, shield: 0, spec: 0, relay: 0 }, sec: { open: 2 },
    mis: { ...mis(['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09', 'm10']), ...mis(['m12', 'm13', 'm14', 'm15', 'm16'], 1) },
    col: [{ id: 'm01', b: 'obs', lv: 3 }, { id: 'm06', b: 'ice', lv: 5 }, { id: 'm08', b: 'foundry', lv: 2 }, { id: 'm09', b: 'foundry', lv: 1 }, { id: 'm10', b: 'relay', lv: 1 }],
    claim: now - Math.round(5.4 * 3600e3), earth: { pods: 2, lastDay: today(), streak: 2 }, daily: { day: 0, id: '', done: 0 }, cl: { day: today(), dat: 24 },
    codex: [3], set: { lang: 'ko', mute: 0, motion: 1 }, stats: { flights: 23, wins: 17, pods: 2, ms: 600000 }
  };
}
export const S = (o) => ({ szf_save: o });
const FAKE = fs.readFileSync(path.join(here, 'social-fake.mjs'), 'utf8').replace(/^export /gm, '');
export const PAGE = FAKE + `
;(function(){
  window.__fake = new FakeSocial({ lagMs: 4000 });
  window.__UIDS = UIDS; window.__calls = [];
  window.__st = 'online';
  window.LpPresence = { getMyStatus: function(){ return window.__st; }, isStatusKnown: function(){ return true; }, hiddenNow: function(){ return window.__st==='offline'; }, isHidden: function(){ return Promise.resolve(window.__st!=='online'); } };
  var cur = UIDS.me;
  window.__setUser = function(u){ cur = u; };
  var tr = function(name, args){ window.__calls.push(name); return new Promise(function(res, rej){ try{ res(window.__fake.call(cur, name, args)); }catch(e){ rej(e); } }); };
  tr.sessionUid = function(){ return Promise.resolve(cur); };
  var listeners = new Set();
  window.__rt = { join: function(topic, h){ var me = { h: h }; listeners.add(me); window.__topics = (window.__topics||[]).concat([topic]); return Promise.resolve({ send: function(p){ window.__sent = (window.__sent||[]).concat([p]); return Promise.resolve(); }, leave: function(){ listeners.delete(me); window.__left=(window.__left||0)+1; return Promise.resolve(); } }); } };
  window.__inject = function(p){ listeners.forEach(function(l){ l.h.onMsg(p); }); };
  window.__install = function(opts){
    opts = opts || {};
    SZF.social = SZF._socialCreate({ transport: tr, hint: function(){ return true; }, timer: { set: function(){ return 0; }, clear: function(){} } });
    SZF.social.LANGS = ['ko','en','ja','zh','es','pt'];
    SZF.station.deps = Object.assign({ rt: window.__rt }, opts.deps || {});
  };
})();`;
export async function boot(p, lang, o) {
  o = o || {};
  const sv = full(); sv.set.lang = lang || 'ko'; if (o.sec) sv.sec.open = o.sec; if (o.bloc) sv.bloc = { id: o.bloc };
  if (o.save) o.save(sv);
  const first = o.noSave ? {} : S(sv);
  await p.open('/games/frontier/?dev=map', { w: o.w || 360, h: o.h || 640, settle: 100, clear: true, storage: first });
  await p.eval('(function(){var n=JSON.stringify({t:Date.now(),ttl:1800000,why:"sql"}); sessionStorage.setItem("szf_soc_off",n); sessionStorage.setItem("szf_sn_neg",n); })()');
  await p.open(o.url || '/games/frontier/?dev=map', { w: o.w || 360, h: o.h || 640, settle: 1800 });
  await p.eval(PAGE + '; sessionStorage.removeItem("szf_soc_off"); __install(); 1');
}
export const PEERS = `
;(function(){
  var C = SZF.stationCore, subtle = crypto.subtle; window.__keys = {};
  window.__peer = async function(name, uid){
    var kp = await subtle.generateKey({name:'ECDSA',namedCurve:'P-256'}, false, ['sign','verify']);
    var pk = C.b64u(new Uint8Array(await subtle.exportKey('raw', kp.publicKey)));
    __fake.addKey(uid, pk); window.__keys[name] = { kp: kp, uid: uid };
    return pk;
  };
  window.__send = async function(name, ev, body, opt){
    opt = opt || {};
    var K = window.__keys[name]; var S = SZF.station.ctl._S;
    var t = opt.t || (Date.now() + (SZF.social.me.skew||0)) + (window.__tadd = (window.__tadd||0) + 1);
    var m = { e: ev, r: S.roomKey, k: K.uid, t: t }; if (body !== undefined) m.b = body;
    var sig = new Uint8Array(await subtle.sign({name:'ECDSA',hash:'SHA-256'}, K.kp.privateKey, C.utf8(C.canon(ev, S.roomKey, t, body === undefined ? {} : body, K.uid))));
    m.s = C.b64u(sig); __inject(m); return m;
  };
})();`;
export const OUT = path.join(os.tmpdir(), 'szf_shots').replace(/\\/g, '/') + '/';

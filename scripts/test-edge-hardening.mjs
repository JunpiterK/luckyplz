// 엣지 보안 회귀 테스트 — `node scripts/test-edge-hardening.mjs` (네트워크·Deno 불필요)
//  - functions/api/p.js : Origin/Sec-Fetch-Site 없는 스크립트 요청은 Supabase 로 전달되지 않는다
//  - supabase/functions/kakao-token : Origin 강제, redirect_uri 고정, 오류 본문 비중계, access_token 제거
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
let pass = 0; const ok = (n) => { pass++; console.log('ok  ' + n); };

// ---- /api/p ----
const calls = [];
globalThis.fetch = async (u, o) => { calls.push(String(u)); return new Response('{}'); };
const { onRequest } = await import(pathToFileURL(path.join(root, 'functions/api/p.js')).href);
const U = () => crypto.randomUUID();
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
async function hit(headers) {
    calls.length = 0;
    const req = new Request('https://luckyplz.com/api/p', { method: 'POST', headers: { 'user-agent': UA, ...headers },
        body: JSON.stringify({ id: U(), sid: U(), vid: U(), path: '/' }) });
    let w = []; await onRequest({ request: req, waitUntil: (p) => w.push(p) }); await Promise.all(w);
    return calls.length;
}
assert.equal(await hit({}), 0, 'no origin / no sec-fetch must be dropped'); ok('p.js drops requests with neither Origin nor Sec-Fetch-Site');
assert.equal(await hit({ 'sec-fetch-site': 'cross-site' }), 0); ok('p.js drops Sec-Fetch-Site: cross-site');
assert.equal(await hit({ origin: 'https://evil.example' }), 0); ok('p.js drops foreign Origin');
assert.equal(await hit({ origin: 'https://luckyplz.com' }), 1); ok('p.js accepts own Origin');
assert.equal(await hit({ 'sec-fetch-site': 'same-origin' }), 1); ok('p.js accepts same-origin without Origin');
let n = 0; for (let i = 0; i < 300; i++) n += await hit({ 'user-agent': UA }); assert.equal(n, 0); ok('p.js: 300 headerless script POSTs forwarded = 0');

// ---- kakao-token ----
let handler; const env = { KAKAO_CLIENT_ID: 'id', KAKAO_CLIENT_SECRET: 'secret' };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
await import(pathToFileURL(path.join(root, 'supabase/functions/kakao-token/index.ts')).href);
let kakaoReply = { status: 200, body: { id_token: 'IDT', access_token: 'SECRET_AT' } };
globalThis.fetch = async () => new Response(JSON.stringify(kakaoReply.body), { status: kakaoReply.status });
const post = (origin, body, ip = '1.1.1.1') => handler(new Request('https://x/functions/v1/kakao-token', { method: 'POST',
    headers: { ...(origin ? { origin } : {}), 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) }));
const good = { code: 'abcdEFGH1234', redirect_uri: 'https://luckyplz.com/auth/' };
assert.equal((await post(null, good)).status, 403); ok('kakao: no Origin -> 403');
assert.equal((await post('https://evil.example', good)).status, 403); ok('kakao: foreign Origin -> 403');
assert.equal((await post('http://localhost:8080', { ...good, redirect_uri: 'http://localhost:8080/auth/' })).status, 403); ok('kakao: localhost off in prod');
let r = await post('https://luckyplz.com', { ...good, redirect_uri: 'https://evil.example/cb' });
assert.equal(r.status, 400); assert.equal((await r.json()).error, 'invalid_redirect_uri'); ok('kakao: foreign redirect_uri rejected');
assert.equal((await post('https://luckyplz.com', { ...good, code: 'x y' })).status, 400); ok('kakao: malformed code rejected');
r = await post('https://luckyplz.com', good); const j = await r.json();
assert.equal(r.status, 200); assert.equal(j.id_token, 'IDT'); assert.equal(j.access_token, undefined);
assert.equal(r.headers.get('access-control-allow-origin'), 'https://luckyplz.com'); ok('kakao: success returns id_token only');
kakaoReply = { status: 400, body: { error: 'invalid_grant', error_code: 'KOE320', error_description: 'secret detail', client_id: 'leak' } };
r = await post('https://luckyplz.com', good); const e = await r.json(); const txt = JSON.stringify(e);
assert.equal(e.kakao.error_code, 'KOE320'); assert.ok(!/secret detail|leak/.test(txt)); ok('kakao: only short error ids relayed');
let last; for (let i = 0; i < 25; i++) last = await post('https://luckyplz.com', good, '9.9.9.9');
assert.equal(last.status, 429); ok('kakao: per-IP rate limit');
console.log(pass + ' passed');

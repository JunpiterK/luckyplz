/* 도둑 게시판 시험용 서버: 실제 마이그레이션(supabase/migrations/2026-12-24-ring-wall.sql)을 올린 PGlite 를 PostgREST 흉내로 세운다. 운영 DB 와는 상관이 없다.
     import { startWall } from './ring_wall_server.mjs'; const w = await startWall(8761); … w.rpc('ring_mine', { p_me }) … w.close();
   바로 띄우기: node scripts/mystery/tests/ring_wall_server.mjs 8761   →   /games/mystery/?dev=1&ring=home&wall=http://127.0.0.1:8761 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PGDIR = 'C:/code/python/umteo-site-publish/node_modules/@electric-sql/pglite';
const { PGlite } = await import(pathToFileURL(path.join(PGDIR, 'dist/index.js')).href);
export async function startWall(port, o = {}) {
  const db = new PGlite(); await db.exec('create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated;');
  if (!o.empty) await db.exec(fs.readFileSync(path.join(ROOT, 'supabase/migrations/2026-12-24-ring-wall.sql'), 'utf8'));
  let chain = Promise.resolve(); const log = [];
  const rpc = (fn, args = {}) => (chain = chain.then(async () => {
    const keys = Object.keys(args); await db.exec('set role anon');
    try { const r = await db.query(`select public.${fn}(${keys.map((k, i) => k + ' => $' + (i + 1)).join(', ')}) as r`, keys.map(k => args[k] == null ? null : String(args[k]))); return { code: 200, body: r.rows[0].r }; }
    catch (e) { return { code: e.code === '42883' || e.code === '42P01' ? 404 : 400, body: { code: e.code, message: e.message } }; }
    finally { await db.exec('reset role'); }
  }));
  const srv = http.createServer((q, s) => {
    const h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' };
    if (q.method === 'OPTIONS') { s.writeHead(204, h); s.end(); return; }
    let t = ''; q.on('data', d => { t += d; }); q.on('end', async () => { const fn = (/^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(q.url) || [])[1]; let a = {}; try { a = JSON.parse(t || '{}'); } catch { /* 빈 몸통 */ } if (api.down) { s.destroy(); return; } const r = fn ? await rpc(fn, a) : { code: 404, body: {} }; log.push([fn, a, r.code, r.body]); s.writeHead(r.code, h); s.end(JSON.stringify(r.body)); });
  });
  await new Promise(r => srv.listen(port, '127.0.0.1', r));
  const api = { db, rpc: (f, a) => rpc(f, a).then(r => r.body), log, down: false, base: 'http://127.0.0.1:' + port, close: async () => { srv.close(); srv.closeAllConnections && srv.closeAllConnections(); await db.close(); } };
  return api;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { const w = await startWall(+(process.argv[2] || 8761)); console.log('게시판 서버', w.base); }

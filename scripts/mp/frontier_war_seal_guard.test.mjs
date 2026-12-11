/* 은하 개척 온라인 연합전 — 명령 봉인이 기대는 방 코어의 비공개 칸이 그대로 있는지 지킨다.

     node --test scripts/mp/frontier_war_seal_guard.test.mjs

   배경(2026-12-10 검증): 손님의 명령은 방장의 DH 공개키로 봉인해 보낸다(다른 손님이 방 키로 풀어 보지 못하게).
   봉인은 방 코어의 비공개 칸 room._hostDh · room._H.dk · room.code 에 기댄다. 코어가 이 이름을 바꾸면
   60-room.js 는 조용히 옛 방식(방 키만)으로 돌아가고, 그러면 4인 방에서 남의 명령이 다시 읽힌다.
   이 시험이 깨지면: 60-room.js 의 sealTo/openSeal 을 새 이름에 맞추고 node scripts/mp/frontier_war_online2.mjs 의 P 장면을 다시 돌린다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const core = fs.readFileSync(path.join(ROOT, 'public', 'js', 'lpRoomsCore.js'), 'utf8');
const room = fs.readFileSync(path.join(ROOT, 'scripts', 'frontier', 'src', '60-room.js'), 'utf8');

test('코어가 방장 DH 공개키를 room._hostDh 에 둔다', () => {
  assert.match(core, /this\._hostDh\s*=/, 'lpRoomsCore.js 에 this._hostDh 대입이 없다');
  assert.match(core, /hk:\s*\{[^}]*dh:\s*this\._hostDh/, '입장 응답(hk.dh)이 _hostDh 를 싣지 않는다');
});

test('코어가 방장 비밀 묶음을 room._H 에 두고 그 안에 dk 가 있다', () => {
  assert.match(core, /this\._H\s*=/, 'lpRoomsCore.js 에 this._H 대입이 없다');
  assert.match(core, /\bdk:\s*o\.dk\b/, '방장 묶음에 dk 가 없다');
  assert.match(core, /eciesDec\(\s*H\.dk\s*,\s*this\.code\b/, '코어의 복호 호출 꼴(H.dk, this.code)이 바뀌었다');
});

test('60-room.js 가 같은 칸으로 봉인하고 연다', () => {
  assert.match(room, /room\._hostDh/, '60-room.js 가 room._hostDh 를 쓰지 않는다');
  assert.match(room, /room\._H\s*&&\s*room\._H\.dk/, '60-room.js 가 room._H.dk 를 쓰지 않는다');
  assert.match(room, /sealTo\(\s*room\._hostDh\s*,\s*room\.code\b/, '봉인 호출 꼴이 바뀌었다');
});

test('봉인을 못 열면 그 명령은 거절한다(평문으로 받아들이지 않는다)', () => {
  const n = (room.match(/reject:\s*'seal'/g) || []).length;
  assert.ok(n >= 2, "reject:'seal' 분기가 2곳 이상 있어야 한다 (지금 " + n + ')');
});

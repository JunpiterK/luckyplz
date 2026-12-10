/* 테트로미노 쌓기 — 스테이지 100 곡선 + 장면표 검사. 실행: node --test scripts/tetris-stage-curve.test.mjs
   HTML 의 lp-stage-curve 울타리와 lp-stage-manifest 울타리를 꺼내 eval 한다(의존성 없음). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'public', 'games', 'tetris', 'index.html'), 'utf8');

function fenced(name){
    const a = '/*lp-stage-' + name + ':start*/', b = '/*lp-stage-' + name + ':end*/';
    const i = html.indexOf(a), j = html.indexOf(b);
    assert.ok(i > 0 && j > i, name + ' 울타리가 있어야 한다');
    assert.equal(html.indexOf(a, i + 1), -1, name + ' 시작 울타리는 하나만');
    return html.slice(i + a.length, j);
}
const C = new Function(fenced('curve') + '; return { gravityMsForLevel, lockDelayForLevel, isBreatherStage, stageScoreMult, stageSceneIndex };')();
const SCENES = new Function(fenced('manifest') + '; return STAGE_SCENES;')();

test('중력 곡선 — 시작·단조·하한', () => {
    assert.equal(C.gravityMsForLevel(1), 800);
    let prev = Infinity;
    for(let L = 1; L <= 100; L++){
        if(C.isBreatherStage(L)) continue;
        const g = C.gravityMsForLevel(L);
        assert.ok(g < prev, 'stage ' + L + ' 은 앞의 일반 스테이지보다 빨라야 한다 (' + g + ' vs ' + prev + ')');
        prev = g;
    }
    assert.ok(C.gravityMsForLevel(100) <= 8);
    assert.ok(C.gravityMsForLevel(100) >= 7);
    assert.equal(C.gravityMsForLevel(150), C.gravityMsForLevel(100));
    assert.equal(C.gravityMsForLevel(101), C.gravityMsForLevel(100));
    for(let L = 1; L <= 200; L++) assert.ok(C.gravityMsForLevel(L) >= 7);
});

test('쉬어가기 — 5의 배수 5~95 만, 앞보다 느리고 다음은 앞보다 빠르다', () => {
    const br = [];
    for(let L = 1; L <= 200; L++) if(C.isBreatherStage(L)) br.push(L);
    assert.deepEqual(br, Array.from({ length: 19 }, (_, i) => (i + 1) * 5));
    assert.equal(C.isBreatherStage(100), false);
    for(const L of br){
        assert.ok(C.gravityMsForLevel(L) > C.gravityMsForLevel(L - 1), L + ' 은 직전보다 느려야 한다');
        assert.ok(C.gravityMsForLevel(L + 1) < C.gravityMsForLevel(L - 1), (L + 1) + ' 은 쉬어가기 직전(' + (L - 1) + ')보다 빨라야 한다');
        const ratio = C.gravityMsForLevel(L) / C.gravityMsForLevel(L - 1);
        assert.ok(ratio > 1.05 && ratio < 1.20, L + ' 은 살짝만 쉬워진다 (직전 대비 ' + ratio.toFixed(3) + '배)');
    }
});

test('락 딜레이 — 500 → 300, 하한 300', () => {
    assert.equal(C.lockDelayForLevel(1), 500);
    assert.equal(C.lockDelayForLevel(60 - 1), 500);
    assert.equal(C.lockDelayForLevel(100), 300);
    assert.equal(C.lockDelayForLevel(150), 300);
    for(let L = 1; L <= 200; L++) assert.ok(C.lockDelayForLevel(L) >= 300);
    assert.equal(C.lockDelayForLevel(5), 540);
    assert.equal(C.lockDelayForLevel(60), 540);
    assert.equal(C.lockDelayForLevel(61), 495);
    assert.equal(C.lockDelayForLevel(95), 365);
    assert.equal(C.lockDelayForLevel(99), 305);
});

test('점수 배율 — 20 에서 멈춘다', () => {
    assert.equal(C.stageScoreMult(1), 1);
    assert.equal(C.stageScoreMult(20), 20);
    assert.equal(C.stageScoreMult(21), 20);
    assert.equal(C.stageScoreMult(100), 20);
    assert.equal(C.stageScoreMult(500), 20);
});

test('장면 번호 — 1~100 은 그대로, 101 부터 81~100 을 돈다', () => {
    assert.equal(C.stageSceneIndex(1), 0);
    assert.equal(C.stageSceneIndex(100), 99);
    assert.equal(C.stageSceneIndex(101), 80);
    assert.equal(C.stageSceneIndex(120), 99);
    assert.equal(C.stageSceneIndex(121), 80);
});

test('장면표 — 100개, 필수 필드, 쉬어가기 표시', () => {
    assert.equal(SCENES.length, 100);
    const files = new Set();
    SCENES.forEach((s, i) => {
        const L = i + 1;
        assert.equal(s.f, 's' + String(L).padStart(3, '0'));
        assert.ok(!files.has(s.f)); files.add(s.f);
        assert.ok(typeof s.n === 'string' && s.n.length > 0 && s.n === s.n.toUpperCase(), L + ' n');
        assert.match(s.a, /^#[0-9a-fA-F]{6}$/); assert.match(s.b, /^#[0-9a-fA-F]{6}$/);
        assert.ok(typeof s.l === 'number' && s.l >= 0 && s.l <= 1, L + ' l');
        assert.ok(s.r === 0 || s.r === 1, L + ' r');
        assert.ok(['twinkle', 'snow', 'meteor', 'none'].includes(s.p), L + ' p');
        assert.equal(s.r === 1, L % 5 === 0 && L <= 95, L + ' 쉬어가기 표시');
        assert.equal(s.r === 1, C.isBreatherStage(L));
    });
    assert.equal(SCENES.filter(s => s.r === 1).length, 19);
});

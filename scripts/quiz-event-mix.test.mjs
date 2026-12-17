/* Run with node --test scripts/quiz-event-mix.test.mjs after editing the event bank. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const root = new URL('../public/games/quiz/', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
function section(start, end) {
    const first = html.indexOf(start);
    const last = html.indexOf(end, first);
    assert.ok(first >= 0 && last > first, 'Quiz source section: ' + start);
    return html.slice(first, last);
}
const client = section('const BANK={}', '/* ─── 화면: 처음') +
    section('async function soloBuild(', 'function soloStop(') +
    section('/*qset-parse:start*/', '/*qset-parse:end*/');

function game(lang = 'ko', only = null) {
    const values = new Map(), sets = new Map();
    const storage = {get: (key, fallback) => values.get(key) ?? fallback, set: (key, value) => values.set(key, value)};
    const bank = only || JSON.parse(readFileSync(new URL('bank/event/' + lang + '.json', root), 'utf8'));
    const questions = new Map(bank.map(q => [q.q, q]));
    const api = runInNewContext(client + '\n;({buildQuestions, soloBuild})', {
        LANG: lang, LS: storage, OXRE: /^O$/, document: {querySelector: () => null},
        /* 내 문제 세트(계정) — 화면에서는 qset_get RPC, 여기서는 표 하나 */
        qsQuestions: async id => { if (!sets.has(id)) throw new Error('not_found'); return sets.get(id); },
        fetch: async path => {
            assert.equal(path.split('?')[0], '/games/quiz/bank/event/' + lang + '.json');
            return {ok: true, json: () => bank};
        }
    });
    return {api, questions, storage, sets};
}

/* 트렌드 30% 는 모든 언어, 넌센스 20% 는 넌센스가 있는 은행(지금은 한국어)만 */
function checkDeck(deck, count, questions, customCount = 0, riddles = true) {
    assert.equal(deck.length, count);
    assert.equal(new Set(deck.map(q => q.q)).size, count);
    assert.equal(deck.filter(q => q.cat === 'trend').length, Math.ceil(count * .3));
    assert.equal(deck.filter(q => q.cat === 'nonsense').length, riddles ? Math.ceil(count * .2) : 0);
    assert.equal(deck.filter(q => q.cat === 'mine').length, customCount);
    const topics = new Set();
    const stages = [];
    for (const q of deck) {
        if (q.cat === 'mine') continue;
        const original = questions.get(q.q);
        assert.equal(q.o[q.c], original.o[original.c]);
        stages.push(original.difficulty);
        if (original.cat === 'trend') topics.add(original.topic);
    }
    assert.ok(topics.has('slang') && topics.size >= 2, 'Include slang and another trend topic');
    const bankCount = count - customCount;
    const warm = Math.round(bankCount * .3);
    const expected = [warm, bankCount - 2 * warm, warm];
    assert.deepEqual(stages, expected.flatMap((n, i) => Array(n).fill(i + 1)));
}

test('Korean event decks keep their mix through redraws and every allowed host-question count', async () => {
    const {api, questions, sets} = game();
    /* 섞기 = 내 문제 전부 + 기본 문제 count 개(내 문제는 만든 순서대로 고르게 끼움) · 내 문제만 = 만든 순서 그대로 */
    for (const count of [5, 10, 15, 20, 30]) {
        for (let custom = 0; custom <= Math.ceil(count / 3); custom++) {
            const mine = Array.from({length: custom}, (_, i) => ({q: 'custom ' + i, o: ['a','b','c','d'], c: 0}));
            sets.set('set', mine);
            for (let draw = 0; draw < 20; draw++) {
                const deck = await api.buildQuestions({pack: 'event', count, myq: custom ? 'mix' : 'none', setId: 'set'});
                checkDeck(deck, count + custom, questions, custom);
                assert.deepEqual(Array.from(deck.filter(q => q.cat === 'mine'), q => q.q), mine.map(q => q.q));
                if (custom) assert.ok(deck[0].cat !== 'mine' || count === 0, 'first seat is a warm-up question');
            }
            if (!custom) continue;
            const customOnly = await api.buildQuestions({pack: 'event', count, myq: 'only', setId: 'set'});
            assert.deepEqual(Array.from(customOnly, q => q.q), mine.map(q => q.q));
            assert.ok(customOnly.every(q => q.cat === 'mine' && q.o[q.c] === 'a'));
        }
    }
    /* 60문제 상한: 내 문제 55개 + 기본 30 → 기본은 5개만 */
    sets.set('big', Array.from({length: 55}, (_, i) => ({q: 'big ' + i, o: ['a','b'], c: 1})));
    const big = await api.buildQuestions({pack: 'event', count: 30, myq: 'mix', setId: 'big'});
    assert.equal(big.length, 60);
    assert.equal(big.filter(q => q.cat === 'mine').length, 55);
    /* 빈 세트·없는 세트는 조용히 기본 문제로 넘어가지 않고 멈춘다 */
    sets.set('empty', []);
    await assert.rejects(api.buildQuestions({pack: 'event', count: 10, myq: 'mix', setId: 'empty'}), /mine_empty/);
    await assert.rejects(api.buildQuestions({pack: 'event', count: 10, myq: 'only', setId: 'gone'}), /not_found/);
    for (const count of [10, 20]) {
        for (let draw = 0; draw < 20; draw++) {
            checkDeck(await api.soloBuild({cat: 'event', count}), count, questions);
        }
    }
});

test('every other event language mixes in its own trend questions at every game size', async () => {
    for (const lang of ['en', 'es', 'ja', 'pt', 'zh']) {
        const {api, questions, sets} = game(lang);
        assert.ok(![...questions.values()].some(q => q.cat === 'nonsense'), lang + ' has no riddle seats to fill');
        sets.set('set', [{q: 'custom 0', o: ['a','b','c','d'], c: 0}, {q: 'custom 1', o: ['a','b'], c: 1}]);
        for (const count of [5, 10, 15, 20, 30]) {
            for (let draw = 0; draw < 20; draw++) {
                const deck = await api.buildQuestions({pack: 'event', count, myq: 'none'});
                assert.ok(deck.every(q => questions.has(q.q)));
                checkDeck(deck, count, questions, 0, false);
                checkDeck(await api.buildQuestions({pack: 'event', count, myq: 'mix', setId: 'set'}), count + 2, questions, 2, false);
            }
        }
        for (const count of [10, 20]) checkDeck(await api.soloBuild({cat: 'event', count}), count, questions, 0, false);
    }
});

test('a bank without trend or riddle questions still fills every seat', async () => {
    const plain = [...game('en').questions.values()].filter(q => q.cat !== 'trend');
    const deck = await game('en', plain).api.buildQuestions({pack: 'event', count: 30, myq: 'none'});
    assert.equal(new Set(deck.map(q => q.q)).size, 30);
    assert.ok(deck.every(q => q.cat !== 'trend'));
});

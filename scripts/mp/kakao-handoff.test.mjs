import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../../public/lobby/index.html', import.meta.url), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).find(source => source.includes('UI.route('));
const short = 'https://example.test/r/K7M2QX?from=chat#k=' + 'a'.repeat(22) + '.' + 'b'.repeat(22);
const flush = () => new Promise(resolve => setImmediate(resolve));

// Run the actual landing page script with independent browser and room-loader events.
function open({ ua = 'Android KAKAOTALK', stayed = false, helper = true, loader, url = short } = {}) {
    const win = new EventTarget(), doc = new EventTarget(), calls = [];
    const location = new URL(url);
    const hub = { innerHTML: '' };
    doc.getElementById = () => hub;
    doc.body = { classList: { add() {} } };
    const ui = { version: '2', hub() {}, async route(href) { calls.push(href); } };
    win.top = win.self = win;
    if (helper) win.LpInApp = { info: { inApp: true } };
    if (loader) win.lpRoomsLoad = () => loader.then(() => { win.LpRoomsUI = ui; });
    else win.LpRoomsUI = ui;
    vm.runInNewContext(script, {
        window: win, document: doc, URLSearchParams, location,
        navigator: { userAgent: ua }, sessionStorage: { getItem: () => stayed ? '1' : null },
        history: { replaceState(_, __, path) { location.href = new URL(path, location).href; } },
        LpInApp: win.LpInApp, setTimeout() {},
    });
    doc.dispatchEvent(new Event('DOMContentLoaded'));
    return { win, location, calls };
}

for (const ua of ['Android KAKAOTALK', 'iPhone Mobile KAKAOTALK']) {
    test(ua + ' preserves the exact address for retry, copy and the browser menu', async () => {
        const { win, location, calls } = open({ ua });
        win.dispatchEvent(new Event('load'));
        await flush();
        assert.equal(location.href, short);
        assert.ok(win.__lprInviteHandoff);
        assert.deepEqual(calls, []);
        win.dispatchEvent(new Event('lp-iab-stay'));
        win.dispatchEvent(new Event('lp-iab-stay'));
        await flush();
        assert.equal(location.hash, '');
        assert.equal(win.__lprInviteHandoff, null);
        assert.deepEqual(calls, [short]);
    });
}
for (const [label, options] of [
    ['normal browser', { ua: 'Android Mobile Safari' }],
    ['already chose to stay', { stayed: true }],
    ['external opening disabled', { url: short.replace('from=chat', 'lp_iab=off') }],
]) {
    test(label + ' resolves the invite without waiting', async () => {
        const { win, calls } = open(options);
        await flush();
        assert.ok(!win.__lprInviteHandoff);
        assert.deepEqual(calls, [options.url || short]);
    });
}
test('a blocked helper still resolves the original signed invite', async () => {
    const { win, location, calls } = open({ helper: false });
    win.dispatchEvent(new Event('load'));
    await flush();
    assert.deepEqual(calls, [short]);
    assert.equal(location.hash, '');
});
test('choosing to stay before the room scripts load resolves once they arrive', async () => {
    let ready;
    const loader = new Promise(r => { ready = r; });
    const { win, calls } = open({ loader });
    win.dispatchEvent(new Event('lp-iab-stay'));
    await flush();
    assert.deepEqual(calls, []);
    ready();
    await flush();
    assert.deepEqual(calls, [short]);
});

const rooms = readFileSync(new URL('../../public/js/lpRoomsUI.js', import.meta.url), 'utf8');
function roomFlow(name, bindings) {
    const start = rooms.indexOf('    function ' + name + '(');
    return vm.runInNewContext('(' + rooms.slice(start, rooms.indexOf('\n    }', start) + 6) + ')',
        { setTimeout: fn => fn(), t: s => s, mpBlocked: () => '', hostPage: () => null, pageGid: () => null, ...bindings });
}
test('a signed link only probes the identified v2 host, including its one retry', async () => {
    const seen = [];
    const ui = { busy() {}, msg() {}, isOpen: () => true };
    const flow = roomFlow('route', { saveInv() {}, G: { LpRooms: {
        parseInvite: () => ({ hint: 'v2', inv: { fp: 'fingerprint' } }),
        resolve(input, options) { seen.push([input, options.v2Only]); return Promise.resolve({ kind: 'none' }); },
    } } });
    await flow(short, {}, ui);
    assert.deepEqual(seen, [[short, true], [short, true]]);
});
for (const signed of [false, true]) {
    test('Bingo ' + (signed ? 'invite' : 'room code') + ' uses a single admission handshake', async () => {
        const code = 'K7M2QX', inv = signed ? { fp: 'fingerprint', tok: 'token' } : undefined;
        const ui = { busy() {}, msg() {} }, seen = [];
        const flow = roomFlow('route', {
            hostPage: () => 'bingo', invFor: () => null, saveInv() {},
            G: { LpRooms: { parseInvite: () => ({ code, inv, hint: signed ? 'v2' : undefined }), util: { normCode: v => v } } },
            joinHere(c, o, view) { seen.push(c); assert.equal(o.inv, inv); assert.equal(o.manualCode, !signed); assert.equal(view, ui); },
        });
        await flow(signed ? short : code, {}, ui);
        assert.deepEqual(seen, [code]);
    });
}
for (const [reason, open, expected] of [['not_found', true, 2], ['network', true, 2],
    ['not_found', false, 1], ['locked', true, 1], ['full', true, 1], ['bad_fp', true, 1]]) {
    test('join ' + reason + (open ? '' : ' after dismissal') + ' makes ' + expected + ' attempt(s)', async () => {
        let calls = 0;
        const inv = { fp: 'same-fingerprint', tok: 'same-invite' };
        const flow = roomFlow('joinHere', { REASON: {}, G: { LpRooms: {
            join(options) { calls++; assert.equal(options.inv, inv); return Promise.reject({ reason }); },
        } } });
        await flow('K7M2QX', { inv }, { busy() {}, msg() {}, isOpen: () => open });
        assert.equal(calls, expected);
    });
}

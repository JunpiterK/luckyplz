/* node --test scripts/test-presence-hidden.mjs
   "Appear offline" client behaviour (public/js/lpPresence.js, lpSocial.js gate) against stubbed Supabase:
   - own status is read through get_my_profile(); before the SQL it falls back to the direct select
   - a status that cannot be read counts as HIDDEN (no track, no online activity) and is retried
   - a hidden tab never tracks; a second tab / the heartbeat re-reads the server value
   - going hidden leaves the presence channel BEFORE the RPC round trip */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/js/lpPresence.js', import.meta.url), 'utf8');
const tick = () => new Promise(r => setImmediate(r));
async function settle(n = 12) { for (let i = 0; i < n; i++) await tick(); }

function boot({ status = 'online', rpc, direct } = {}) {
    const log = [], timers = [], intervals = [], handlers = {}, docHandlers = {};
    const server = { status, rpcFails: 0, rpcMissing: false, calls: [] };
    const reply = v => { const p = Promise.resolve(v); p.setHeader = () => p; return p; };
    const channel = {
        on() { return channel; },
        subscribe(cb) { Promise.resolve().then(() => cb('SUBSCRIBED')); return channel; },
        async track(payload) { log.push(['track', payload.manual_status]); },
        async untrack() { log.push(['untrack']); },
        presenceState() { return {}; }
    };
    const client = {
        auth: {
            getSession: async () => ({ data: { session: { user: { id: 'u1' }, access_token: 'token' } } }),
            onAuthStateChange() {}
        },
        rpc(name, args) {
            server.calls.push(name);
            if (name === 'get_my_profile') {
                if (rpc) return reply(rpc(server));
                if (server.rpcMissing) return reply({ data: null, error: { code: 'PGRST202' } });
                if (server.rpcFails > 0) { server.rpcFails--; return reply({ data: null, error: { code: '57014', message: 'timeout' } }); }
                return reply({ data: { id: 'u1', manual_status: server.status }, error: null });
            }
            if (name === 'set_manual_status') {
                log.push(['set_manual_status', args.p_status]);
                const p = new Promise(resolve => { server.finishSet = () => { server.status = args.p_status; resolve({ data: args.p_status, error: null }); }; });
                p.setHeader = () => p;
                return p;
            }
            if (name === 'publish_friend_activity') log.push(['publish', args.p_online]);
            return reply({ data: null, error: null });
        },
        from() {
            const q = { select() { return q; }, eq() { return q; },
                maybeSingle: async () => direct ? direct(server) : { data: { manual_status: server.status }, error: null } };
            return q;
        },
        channel() { return channel; },
        removeChannel() {}
    };
    const win = {
        addEventListener(ev, fn) { (handlers[ev] ||= []).push(fn); },
        crypto: { randomUUID: () => 'session-key' },
        location: { pathname: '/', search: '' },
        localStorage: { setItem() {}, getItem: () => null }
    };
    const doc = {
        hidden: false, visibilityState: 'visible',
        addEventListener(ev, fn) { (docHandlers[ev] ||= []).push(fn); },
        querySelector: () => null, documentElement: { lang: 'en' }
    };
    const ctx = {
        window: win, document: doc, console, location: win.location, localStorage: win.localStorage, sessionStorage: win.localStorage,
        getSupabase: () => client, getUser: async () => ({ id: 'u1' }),
        SUPABASE_URL: undefined, SUPABASE_ANON_KEY: undefined,
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; },
        setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
        clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].fn = null; },
        Promise, Date, JSON, Map, Set, Array, Object, Math, URLSearchParams, encodeURIComponent, String, Error
    };
    win.window = win;
    runInNewContext(source, ctx);
    return { api: win.LpPresence, log, server, timers, intervals, handlers, win,
        heartbeat: () => intervals.find(i => i.fn && i.ms === 45000).fn(),
        pendingTimer: () => timers.filter(t => t.fn).at(-1) };
}

test('own status comes from get_my_profile; hidden never tracks and publishes offline', async () => {
    const h = boot({ status: 'offline' });
    await settle();
    assert.equal(h.api.getMyStatus(), 'offline');
    assert.equal(await h.api.isHidden(), true);
    assert.equal(h.log.some(e => e[0] === 'track'), false, 'a hider must never be tracked');
    assert.ok(h.log.some(e => e[0] === 'untrack'));
    assert.equal(h.log.some(e => e[0] === 'publish' && e[1] === true), false);
    assert.ok(h.server.calls.includes('get_my_profile'));
});

test('a visible member is tracked and not hidden', async () => {
    const h = boot({ status: 'dnd' });
    await settle();
    assert.deepEqual(h.log.filter(e => e[0] === 'track'), [['track', 'dnd']]);
    assert.equal(await h.api.isHidden(), false);
});

test('an unreadable status counts as hidden (no track, no online activity) and is retried', async () => {
    const h = boot({ status: 'online' });
    h.server.rpcFails = 2;   // the boot read and the first heartbeat read both fail
    await settle();
    assert.equal(h.api.hiddenNow(), true, 'unknown = hidden');
    assert.equal(h.log.some(e => e[0] === 'track'), false, 'no tracking before the status is known');
    assert.equal(h.log.some(e => e[0] === 'publish' && e[1] === true), false);
    const retry = h.pendingTimer();
    assert.ok(retry && retry.ms >= 3000, 'a retry is scheduled');
    retry.fn();
    await settle();
    assert.equal(h.api.hiddenNow(), false);
    assert.deepEqual(h.log.filter(e => e[0] === 'track'), [['track', 'online']]);
});

test('before the SQL exists the direct select is the fallback; a failing direct select stays hidden', async () => {
    const h = boot({ status: 'dnd' });
    h.server.rpcMissing = true;
    await settle();
    assert.equal(h.api.getMyStatus(), 'dnd');
    assert.equal(h.api.hiddenNow(), false);
    const locked = boot({ direct: () => ({ data: null, error: { code: '42501' } }) });
    locked.server.rpcMissing = true;
    await settle();
    assert.equal(locked.api.hiddenNow(), true);
    assert.equal(locked.log.some(e => e[0] === 'track'), false);
});

test('the heartbeat and another tab re-read the server value: a stale online tab leaves the channel', async () => {
    const h = boot({ status: 'online' });
    await settle();
    assert.deepEqual(h.log.filter(e => e[0] === 'track').length, 1);
    h.server.status = 'offline';            // changed from another tab / device
    h.heartbeat();
    await settle();
    assert.equal(h.api.getMyStatus(), 'offline');
    assert.equal(h.log.filter(e => e[0] === 'untrack').length >= 1, true);
    h.server.status = 'online';
    h.handlers.storage[0]({ key: 'lp_status_sync' });   // the other tab signalled a change
    await settle();
    assert.equal(h.api.getMyStatus(), 'online');
    assert.equal(h.api.hiddenNow(), false);
});

test('going hidden leaves the presence channel before the server round trip, and rolls back on failure', async () => {
    const h = boot({ status: 'online' });
    await settle();
    h.log.length = 0;
    const pending = h.api.setMyStatus('offline');
    await settle();
    const order = h.log.map(e => e[0]);
    assert.ok(order.indexOf('untrack') !== -1 && order.indexOf('untrack') < order.indexOf('set_manual_status') + 1,
        'untrack happens before the RPC resolves');
    assert.equal(h.api.hiddenNow(), true);
    // a heartbeat read that lands while the RPC is in flight must not flip us back to online
    h.heartbeat();
    await settle();
    assert.equal(h.api.hiddenNow(), true);
    h.server.finishSet();
    const done = await pending;
    assert.equal(done.ok, true);
    assert.equal(done.status, 'offline');
    assert.equal(h.log.some(e => e[0] === 'track'), false);
});

test('an unread own status is reported as "unknown", never "online"', async () => {
    const h = boot({ status: 'online' });
    h.server.rpcFails = 99;                       // every read fails
    await settle();
    assert.equal(h.api.getMyStatus(), 'unknown');
    assert.equal(h.api.isStatusKnown(), false);
    assert.equal(h.api.hiddenNow(), true);
    let seen = null;
    h.api.onChange(e => { seen = e.myStatus; });
    assert.equal(seen, 'unknown', 'observers get "unknown" too (neutral indicator)');
    h.server.rpcFails = 0;
    h.pendingTimer().fn();
    await settle();
    assert.equal(h.api.getMyStatus(), 'online');
    assert.equal(h.api.isStatusKnown(), true);
});

test('before the SQL exists, get_my_profile is probed once per page load, not on every heartbeat', async () => {
    const h = boot({ status: 'dnd' });
    h.server.rpcMissing = true;
    await settle();
    const probes = () => h.server.calls.filter(c => c === 'get_my_profile').length;
    assert.equal(probes(), 1);
    h.heartbeat(); await settle(); h.heartbeat(); await settle();
    assert.equal(probes(), 1, 'the missing RPC is remembered for the page lifetime');
    assert.equal(h.api.getMyStatus(), 'dnd');
});

test('if the column lock arrives while the page is open, the RPC is probed again once', async () => {
    let locked = false;
    const h = boot({ status: 'online', direct: () => locked ? { data: null, error: { code: '42501' } } : { data: { manual_status: 'online' }, error: null } });
    h.server.rpcMissing = true;
    await settle();
    assert.equal(h.api.hiddenNow(), false);
    locked = true; h.server.rpcMissing = false; h.server.status = 'offline';   // SQL applied
    // the page remembered "missing": the direct select is refused, which triggers one new probe
    h.heartbeat(); await settle();
    assert.equal(h.api.getMyStatus(), 'offline');
});

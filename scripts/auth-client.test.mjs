/* node --test scripts/auth-client.test.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/js/supabase-config.js', import.meta.url), 'utf8');
const origin = 'https://luckyplz.test';
const consentKey = 'lp_pending_consent';

function storage() {
    const values = new Map();
    return {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key)
    };
}

function page(path, { shared = storage(), tab = storage(), client = {} } = {}) {
    let options;
    const window = {
        location: new URL(path, origin), localStorage: shared, sessionStorage: tab,
        supabase: {
            createClient(_url, _key, config) {
                options = config.auth;
                return { ...client, auth: { onAuthStateChange() {}, ...client.auth } };
            }
        }
    };
    const helpers = runInNewContext(source + '\n;({ safeAuthReturn, commitAuthConsent, ensureProfile, signOut, normalizeBattleTag, playerProfileUrl, fetchPublicPlayer, getMyBattleTag, suggestBattleTagName, saveProfile })',
        { window, localStorage: shared, sessionStorage: tab, URL, URLSearchParams });
    return { options, tab, ...helpers };
}

test('SDK handles the Google callback, preserves legacy sessions and leaves direct Kakao and game codes alone', () => {
    const google = page('/auth/?code=google-fixture').options;
    assert.equal(google.flowType, 'pkce');
    assert.equal(google.detectSessionInUrl, true);
    const legacy = page('/auth/#access_token=old&refresh_token=old').options;
    assert.equal(legacy.flowType, 'implicit');
    assert.equal(legacy.detectSessionInUrl, true);
    for (const path of ['/auth/?code=kakao-fixture&state=tab-state', '/games/reversi/?code=ABCD']) {
        assert.equal(page(path).options.detectSessionInUrl, false);
    }
});

test('two sign-ins keep separate tab verifiers, including after navigation, and share the final session', () => {
    const shared = storage(), a = page('/auth/', { shared }), b = page('/auth/', { shared });
    const verifier = 'sb-project-auth-token-code-verifier', session = 'sb-project-auth-token';
    a.options.storage.setItem(verifier, 'first');
    b.options.storage.setItem(verifier, 'second');
    const callback = page('/auth/?code=return-fixture', { shared, tab: a.tab }).options.storage;
    assert.equal(callback.getItem(verifier), 'first');
    callback.removeItem(verifier);
    assert.equal(b.options.storage.getItem(verifier), 'second');
    callback.setItem(session, 'signed-in');
    assert.equal(b.options.storage.getItem(session), 'signed-in');
    assert.equal(shared.getItem(verifier), null);
});

test('return paths keep room queries and anchors and avoid external or recursive login destinations', () => {
    const { safeAuthReturn } = page('/auth/');
    const room = '/games/reversi/?r=ABCDEF&lang=ko#invite';
    assert.equal(safeAuthReturn(room), room);
    assert.equal(safeAuthReturn(origin + room), room);
    assert.equal(safeAuthReturn('/auth/setup/?next=%2Fops%2F'), '/auth/setup/?next=%2Fops%2F');
    for (const value of [null, '', 'https://other.test/', '//other.test/', '/auth', '/auth/',
        '/auth/index.html?return=%2Fauth%2F', '/games/../auth/']) {
        assert.equal(safeAuthReturn(value), null);
    }
});

test('ordinary logout revokes the current session only and reports provider failures', async () => {
    const scopes = [];
    const client = { auth: { signOut: async ({ scope }) => {
        scopes.push(scope);
        return { error: scopes.length === 1 ? null : new Error('offline') };
    } } };
    const { signOut } = page('/me/', { client });
    assert.equal((await signOut()).error, null);
    assert.equal((await signOut()).error.message, 'offline');
    assert.deepEqual(scopes, ['local', 'local']);
});

test('consent stays pending until the authenticated account has a confirmed profile write', async () => {
    const sent = [];
    let currentUser = 'member', reply = { ok: true, terms_agreed_at: null, privacy_agreed_at: null };
    const client = {
        auth: { getSession: async () => ({ data: { session: { access_token: 'local-fixture', user: { id: currentUser } } } }) },
        rpc(name, payload) {
            return { setHeader(header, value) {
                sent.push({ name, payload, header, value });
                return Promise.resolve({ data: reply });
            } };
        }
    };
    const { tab, commitAuthConsent } = page('/auth/setup/', { client }), profile = { id: 'member' };
    const pending = { userId: profile.id, ts: Date.now(), terms: true, privacy: true, marketing: true };
    tab.setItem(consentKey, JSON.stringify(pending));
    assert.equal(await commitAuthConsent('another-member', { id: 'another-member' }), false);
    currentUser = 'another-member';
    await assert.rejects(commitAuthConsent(profile.id, profile));
    assert.equal(sent.length, 0);
    currentUser = profile.id;
    await assert.rejects(commitAuthConsent(profile.id, profile));
    assert.ok(tab.getItem(consentKey));
    reply = { ok: true, terms_agreed_at: 'agreed', privacy_agreed_at: 'agreed', marketing_agreed_at: 'agreed' };
    assert.equal(await commitAuthConsent(profile.id, profile), true);
    assert.equal(sent[1].name, 'set_consent');
    assert.equal(sent[1].payload.p_marketing, true);
    assert.equal(sent[1].value, 'Bearer local-fixture');
    assert.equal(tab.getItem(consentKey), null);
    tab.setItem(consentKey, JSON.stringify({ ...pending, marketing: false }));
    assert.equal(await commitAuthConsent(profile.id, { ...profile, ...reply }), true);
    assert.equal(sent.length, 2); // Ordinary re-login preserves the existing marketing choice.
    const old = Date.now() - 7200000;
    tab.setItem(consentKey, JSON.stringify({ ...pending, ts: old }));
    assert.equal(await commitAuthConsent(profile.id, profile), false);
    tab.setItem(consentKey, JSON.stringify({ ...pending, ts: old, boundAt: old + 3000 }));
    assert.equal(await commitAuthConsent(profile.id, profile), true); // Long nickname setup.
});

test('a failed profile lookup stays distinguishable from a new user without a profile', async () => {
    let result = { data: null, error: null };
    const query = { select() { return this; }, eq() { return this; }, maybeSingle: async () => result };
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: 'member' } } }) },
        rpc: async () => ({ data: null, error: { code: 'PGRST202' } }),   // before 2026-12-06: get_my_profile does not exist
        from: () => query
    };
    const { ensureProfile } = page('/auth/', { client });
    assert.equal((await ensureProfile({ throwOnError: true })).needsSetup, true);
    result = { data: null, error: new Error('network unavailable') };
    await assert.rejects(ensureProfile({ throwOnError: true }), /network unavailable/);
});

test('after the column lock the own row comes from get_my_profile and no private column is named on the table', async () => {
    const row = { id: 'member', nickname: 'Nova', email: 'n@example.test', role: 'admin', profile_complete: true, battle_tag: 'Nova#100001',
        created_at: 'c', updated_at: 'u', manual_status: 'offline', last_seen_at: 'seen', nickname_needs_change: false, terms_agreed_at: 'agreed' };
    let reply = { data: row, error: null }, tableTouched = false;
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: 'member' } } }) },
        rpc: async name => { assert.equal(name, 'get_my_profile'); return reply; },
        from: () => { tableTouched = true; throw new Error('profiles must not be read directly'); }
    };
    const shared = storage();
    const { ensureProfile } = page('/me/', { client, shared });
    const state = await ensureProfile({ throwOnError: true });
    assert.equal(state.profile.role, 'admin');
    assert.equal(state.profile.email, 'n@example.test');
    assert.equal(state.profile.terms_agreed_at, 'agreed');
    assert.equal(state.needsSetup, false);
    // Presence columns are not copied into the profile object, and so never into the localStorage cache.
    assert.equal('manual_status' in state.profile, false);
    assert.equal('last_seen_at' in state.profile, false);
    assert.doesNotMatch(shared.getItem('lp_profile_cache_v1'), /manual_status|last_seen_at/);
    reply = { data: null, error: null };                                    // no row yet -> setup
    assert.equal((await ensureProfile({ force: true, throwOnError: true })).needsSetup, true);
    reply = { data: null, error: Object.assign(new Error('timeout'), { code: '57014' }) };   // a failed read is not "no profile"
    await assert.rejects(ensureProfile({ force: true, throwOnError: true }), /timeout/);
    assert.equal(tableTouched, false);
});

test('a missing get_my_profile RPC is probed once per page load; a refused direct select re-probes it once', async () => {
    let rpcCalls = 0, locked = false, rpcInstalled = false;
    const row = { id: 'member', nickname: 'Nova', profile_complete: true, role: 'user' };
    const query = { select() { return this; }, eq() { return this; },
        maybeSingle: async () => locked ? { data: null, error: { code: '42501', message: 'permission denied' } } : { data: row, error: null } };
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: 'member' } } }) },
        rpc: async () => { rpcCalls++; return rpcInstalled ? { data: row, error: null } : { data: null, error: { code: 'PGRST202' } }; },
        from: () => query
    };
    const { ensureProfile } = page('/me/', { client });
    await ensureProfile({ force: true, throwOnError: true });
    await ensureProfile({ force: true, throwOnError: true });
    await ensureProfile({ force: true, throwOnError: true });
    assert.equal(rpcCalls, 1, 'one probe, then the direct select');
    locked = true; rpcInstalled = true;   // the SQL was applied while the page was open
    const after = await ensureProfile({ force: true, throwOnError: true });
    assert.equal(after.profile.nickname, 'Nova');
    assert.equal(rpcCalls, 2, 'the refused select triggered exactly one new probe');
});

test('an existing profile is saved with UPDATE by id (no upsert, no RETURNING of private columns); a missing row is inserted', async () => {
    const calls = [];
    let rows = [{ id: 'member' }];
    const table = {
        update(fields) { calls.push(['update', fields]); return this; },
        eq(key, value) { calls.push(['eq', key, value]); return this; },
        select(cols) { calls.push(['select', cols]); return Promise.resolve({ data: rows, error: null }); },
        insert(payload) { calls.push(['insert', payload]); return Promise.resolve({ error: null }); },
        upsert() { throw new Error('upsert reads EXCLUDED.email, which the API roles cannot read any more'); }
    };
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: 'member', email: 'm@example.test' } } }) },
        rpc: async () => ({ data: { id: 'member', nickname: 'NovaFox', profile_complete: true, role: 'user' }, error: null }),
        from: t => { assert.equal(t, 'profiles'); return table; }
    };
    const { saveProfile } = page('/me/', { client });
    const saved = await saveProfile({ nickname: 'NovaFox', bio: 'hi', expectedUserId: 'member' });
    assert.equal(saved.ok, true);
    assert.equal(saved.profile.nickname, 'NovaFox');
    assert.deepEqual(calls.filter(c => c[0] === 'select'), [['select', 'id']]);
    assert.equal(calls.some(c => c[0] === 'insert'), false);
    assert.equal(calls[0][0], 'update');
    assert.equal('id' in calls[0][1], false);
    rows = [];                                                              // 0 rows updated -> create the row
    calls.length = 0;
    assert.equal((await saveProfile({ nickname: 'NovaFox', expectedUserId: 'member' })).ok, true);
    assert.equal(calls.filter(c => c[0] === 'insert').length, 1);
    assert.equal(calls.find(c => c[0] === 'insert')[1].id, 'member');
});

test('permanent tags work before profile setup and keep the same link after a rename', async () => {
    let calls = 0;
    const h = page('/auth/setup/', { client: { rpc: async name => {
        assert.equal(name, 'get_my_battle_tag');
        calls++;
        return { data: 'VelvetComet#1000000' };
    } } });
    assert.equal(await h.getMyBattleTag(), 'VelvetComet#1000000');
    assert.equal(calls, 1);
    assert.equal(h.normalizeBattleTag(' aBc123#1000000 '), 'aBc123#1000000');
    assert.equal(h.normalizeBattleTag('A123456789012345#9223372036854775807'), 'A123456789012345#9223372036854775807');
    for (const value of ['狐Fox#100001', 'A_B#100001', 'AB#100001', '7Fox#100001', 'ABCDEFGHIJKLMNOPQ#100001',
        'Nova#１２３４５６', 'Nova#123', 'Nova#123456/abc', 'Nova#000001', 'Nova#12345678901234567890']) {
        assert.equal(h.normalizeBattleTag(value), null);
    }
    for (const nickname of ['Min_1', 'Min-2']) {
        assert.equal(h.playerProfileUrl({ nickname, battle_tag: 'VelvetComet#1000000' }), '/u/VelvetComet%231000000');
    }
    assert.equal(h.playerProfileUrl({ nickname: 'Min_1' }), '/u/Min_1');
    assert.equal(h.playerProfileUrl(null), null);
});

test('public lookup returns the stored spelling and never chooses between namesakes', async () => {
    const calls = [];
    const profile = { id: 'first', nickname: 'One_Two', battle_tag: 'NovaFox#100001' };
    const client = { rpc: async (name, args) => {
        assert.equal(name, 'find_public_players');
        calls.push(args.identifier);
        return { data: args.identifier.includes('#') ? [profile] : [profile, { id: 'second' }] };
    } };
    const { fetchPublicPlayer } = page('/u/', { client });
    assert.equal((await fetchPublicPlayer('novafOx#100001')).profile.battle_tag, profile.battle_tag);
    assert.equal((await fetchPublicPlayer('One_Two')).error, 'ambiguous');
    assert.equal((await fetchPublicPlayer('O%')).error, 'not_found');
    assert.deepEqual(calls, ['novafOx#100001', 'One_Two']);
});

test('suggestions contain only an English base and do not issue or save a tag', async () => {
    let reply = { data: 'AmberFinch' };
    const { suggestBattleTagName } = page('/auth/setup/', { client: { rpc: async name => {
        assert.equal(name, 'suggest_battle_tag_name');
        return reply;
    } } });
    assert.equal(await suggestBattleTagName(), 'AmberFinch');
    reply = { data: 'AmberFinch#100001' };
    assert.equal(await suggestBattleTagName(), null);
    reply = { error: { code: 'PGRST202' } };
    assert.equal(await suggestBattleTagName(), null);
});

test('first setup can distinguish an older database from an interrupted tag lookup', async () => {
    let reply = { error: { code: 'PGRST202' } };
    const { getMyBattleTag } = page('/auth/setup/', { client: { rpc: async () => reply } });
    assert.equal(await getMyBattleTag({ throwOnError: true }), null);
    reply = { error: new Error('offline') };
    await assert.rejects(getMyBattleTag({ throwOnError: true }), /offline/);
    reply = { data: null };
    await assert.rejects(getMyBattleTag({ throwOnError: true }), /unavailable/);
});

test('the legacy lookup selects only public fields and treats underscores literally', async () => {
    const filters = [];
    const client = { rpc: async () => ({ error: { code: 'PGRST202' } }), from(table) {
        assert.equal(table, 'profiles');
        return {
            select(fields) { assert.doesNotMatch(fields, /email|role|consent/); return this; },
            ilike(key, value) { filters.push([key, value]); return this; },
            limit(n) { assert.equal(n, 2); return { data: [{ id: 'legacy' }] }; }
        };
    } };
    const { fetchPublicPlayer } = page('/u/', { client });
    assert.equal((await fetchPublicPlayer('NovaFox#100001')).error, 'not_found');
    assert.equal((await fetchPublicPlayer('One_Two')).profile.id, 'legacy');
    assert.deepEqual(filters.pop(), ['nickname', 'One\\_Two']);
    assert.equal((await fetchPublicPlayer('O%')).error, 'not_found');
    assert.equal(filters.length, 0);
});

test('a pre-tag cache is refreshed and a pre-tag database still returns existing consent', async () => {
    const shared = storage();
    shared.setItem('lp_profile_cache_v1', JSON.stringify({
        userId: 'member', savedAt: Date.now(), profile: { id: 'member', nickname: 'Old' }
    }));
    const fieldsRead = [];
    const client = {
        auth: { getUser: async () => ({ data: { user: { id: 'member' } } }) },
        rpc: async () => ({ data: null, error: { code: '42883' } }),        // before 2026-12-06: no get_my_profile
        from: () => ({
            select(fields) { fieldsRead.push(fields); return this; }, eq() { return this; },
            maybeSingle() {
                return fieldsRead.at(-1).includes('battle_tag')
                    ? { error: { code: '42703' } }
                    : { data: { id: 'member', nickname: 'Legacy', profile_complete: true, terms_agreed_at: 'agreed' } };
            }
        })
    };
    const { ensureProfile } = page('/me/', { client, shared });
    const state = await ensureProfile({ throwOnError: true });
    assert.equal(state.profile.nickname, 'Legacy');
    assert.equal(state.profile.terms_agreed_at, 'agreed');
    assert.equal(state.profile.battle_tag, null);
    assert.equal(state.needsSetup, false);
    await ensureProfile();
    assert.equal(fieldsRead.length, 2);
});

test('first setup keeps the issued number and saves the optional name with the authenticated account', async () => {
    const user = { id: 'member' }, calls = [];
    let sessionUser = user, response = { data: { ...user, nickname: '달빛', battle_tag: 'NovaFox#100001' } };
    const client = {
        auth: {
            getUser: async () => ({ data: { user } }),
            getSession: async () => ({ data: { session: { user: sessionUser, access_token: 'fixture' } } })
        },
        rpc(name, args) {
            assert.equal(name, 'finish_player_setup');
            return { setHeader(header, token) {
                assert.equal(header, 'Authorization');
                assert.equal(token, 'Bearer fixture');
                calls.push(args);
                return response;
            } };
        }
    };
    const { saveProfile } = page('/auth/setup/', { client });
    const form = { nickname: '달빛', expectedUserId: user.id };
    assert.equal((await saveProfile({ ...form, battleTagBase: '' })).ok, true);
    assert.equal(calls[0].p_tag_name, null);
    assert.equal((await saveProfile({ ...form, battleTagBase: 'NovaFox' })).profile.battle_tag, 'NovaFox#100001');
    assert.equal(calls[1].p_tag_name, 'NovaFox');
    assert.equal(calls[1].p_nickname, '달빛');
    assert.equal((await saveProfile({ ...form, battleTagBase: 'Nova#100001' })).error, 'battle_tag_invalid');
    assert.equal(calls.length, 2);
    for (const reason of ['battle_tag_invalid', 'battle_tag_reserved', 'battle_tag_locked']) {
        response = { error: { message: reason, code: 'P0001' } };
        assert.equal((await saveProfile({ ...form, battleTagBase: 'NovaFox' })).error, reason);
    }
    sessionUser = { id: 'another' };
    assert.equal((await saveProfile({ ...form, battleTagBase: '' })).error, 'not_authenticated');
    assert.equal((await saveProfile({ ...form, expectedUserId: 'another', battleTagBase: '' })).error, 'not_authenticated');
    assert.equal(calls.length, 5);
});

/*
  Lucky Please - Supabase Configuration
  Shared auth module for all pages
*/

/* Persistent per-device player ID. Stable across sessions/tabs,
   scoped to this browser origin. Used as the stable identity for
   Watch-Together rooms — lets a disconnected guest match their
   previous bingo card / roster slot on rejoin even when the
   host-assigned nickname has drifted (진희2 → 진희3 on zombie
   dedupe). Generated lazily on first read. */
function getLpPlayerId() {
    try {
        let p = localStorage.getItem('lp_pid');
        if (p && p.length >= 10) return p;
        p = 'pid-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem('lp_pid', p);
        return p;
    } catch (_) {
        /* private mode / storage blocked — fall back to session-only */
        if (!window._lpPidSession) {
            window._lpPidSession = 'pid-sess-' + Math.random().toString(36).slice(2, 10);
        }
        return window._lpPidSession;
    }
}
/* Seoul (ap-northeast-2) region — migrated 2026-04-21 from Sydney
   (ap-southeast-2). Primary audience is Korean, and the Sydney box
   added ~250 ms of avoidable RTT to every request. The old Sydney
   project (owvaarmnlednfkgmgerf) is kept alive for ~2 weeks as a
   rollback safety net, then deleted. */
const SUPABASE_URL = 'https://jkrpxijybuljdxkrbsan.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Ypa1NMQCVGxFWidBOd5iEA_ECBldTAb';

/* =====================================================================
   Cloudflare Turnstile — bot protection on signup/signin/reset.
   =====================================================================
   Empty site key = captcha disabled (forms work as before, no widget).
   To turn it on:
     1. Cloudflare dashboard (https://dash.cloudflare.com) → Turnstile →
        Add a site. Domain: luckyplz.com. Widget mode: Managed.
     2. Copy the SITE KEY → paste below as TURNSTILE_SITE_KEY value.
     3. Copy the SECRET KEY → Supabase dashboard → Authentication →
        Captcha protection → enable, Provider: Turnstile, paste secret.
     4. Bump cache + redeploy. The auth forms now require a Turnstile
        challenge to pass before signup/signin/reset succeed.
   The site key is a PUBLIC value — committing it to the repo is fine
   (it identifies the site, not the validator). The secret key never
   leaves the Cloudflare/Supabase boundary.

   Why Turnstile over hCaptcha/reCAPTCHA: it's free at our scale (1 M
   challenges/month), privacy-respecting (no third-party tracking),
   and integrates natively with Cloudflare Pages where we already
   host. Most challenges resolve invisibly with a managed difficulty
   tier — real users don't see anything; bots get a visible test or
   are blocked outright.
   ===================================================================== */
const TURNSTILE_SITE_KEY = '';

let _supabase = null;

/* Keep the OAuth proof in the tab that started the round trip. Two tabs
   can sign in independently while sharing the resulting Supabase session. */
function authPageStorage() {
    try {
        const shared = window.localStorage, tab = window.sessionStorage;
        for (const store of [shared, tab]) {
            store.setItem('lp_auth_storage_probe', '1');
            store.removeItem('lp_auth_storage_probe');
        }
        const storeFor = key => key.endsWith('-code-verifier') ? tab : shared;
        return {
            getItem: key => storeFor(key).getItem(key),
            setItem: (key, value) => storeFor(key).setItem(key, value),
            removeItem: key => storeFor(key).removeItem(key)
        };
    } catch (_) { return undefined; } // SDK supplies its normal storage fallback.
}

function getSupabase() {
    if (!_supabase) {
        const url = new URL(window.location.href);
        const isAuth = /^\/auth(?:\/index\.html|\/)?$/.test(url.pathname);
        const hash = new URLSearchParams(url.hash.slice(1));
        const legacyReturn = hash.has('access_token') && hash.has('refresh_token');
        // Kakao returns its own code and state. Only the dedicated Kakao
        // callback may exchange that code, even with a pending Google sign-in.
        const kakaoReturn = url.searchParams.has('state');
        _supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: {
                flowType: legacyReturn ? 'implicit' : 'pkce',
                detectSessionInUrl: !kakaoReturn && (isAuth || legacyReturn),
                storage: isAuth ? authPageStorage() : undefined
            }
        });
    }
    return _supabase;
}

/* Auth helpers */
async function getUser({ throwOnError = false } = {}) {
    const { data, error } = await getSupabase().auth.getUser();
    if (throwOnError && error && error.name !== 'AuthSessionMissingError') throw error;
    return data?.user || null;
}

async function getSession() {
    const { data: { session } } = await getSupabase().auth.getSession();
    return session;
}

/* Login and nickname setup share return destinations, including game-room
   query strings and anchors. Never send a callback back to the login page. */
function safeAuthReturn(value) {
    if (typeof value !== 'string' || !value || value !== value.trim()) return null;
    if (/[\\\x00-\x1f\x7f]/.test(value) || value.startsWith('//')) return null;
    if (!value.startsWith('/') && !/^https?:\/\//i.test(value)) return null;
    try {
        const url = new URL(value, window.location.origin);
        if (url.origin !== window.location.origin || url.username || url.password) return null;
        if (url.pathname.startsWith('//') || /^\/auth(?:\/index(?:\.html)?)?\/?$/i.test(url.pathname)) return null;
        return url.pathname + url.search + url.hash;
    } catch (_) { return null; }
}

async function signOut() {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' });
    return { error };
}

/* Turnstile 관련 helper — OAuth-only 전환 후 사용 사이트가 없지만,
   향후 ReCAPTCHA·Turnstile 를 자체 폼에 다시 도입할 때를 위해
   stub 으로 유지. TURNSTILE_SITE_KEY 가 비어있으면 false 반환. */
function isCaptchaEnabled() {
    return !!TURNSTILE_SITE_KEY;
}
function getTurnstileSiteKey() {
    return TURNSTILE_SITE_KEY;
}

/* Listen for auth changes */
function onAuthChange(callback) {
    getSupabase().auth.onAuthStateChange((event, session) => {
        callback(event, session);
    });
}

/* Get display name */
function getDisplayName(user) {
    if (!user) return null;
    const meta = user.user_metadata || {};
    return [meta.nickname, meta.profile_nickname, meta.full_name, meta.name, meta.preferred_username, user.email?.split('@')[0]]
        .find(value => typeof value === 'string' && value.trim()) || 'User';
}

/* ================================================================
   Profile helpers — nickname/avatar identity anchored in the
   `profiles` table (see supabase/schema.sql §3).

   Design goals:
   • Minimise round-trips. Profile is cached in localStorage with a
     5-min TTL; authed pages don't hit the DB on every navigation.
   • Stale-while-revalidate: cache is returned immediately, then a
     background fetch refreshes in the common case the cache is fresh
     (<30s old we skip the refresh entirely).
   • Cache is keyed by user id, cleared on sign-out.
   • No sensitive fields (email is private per-user, but stored in
     the cache only for the owner's own profile — never cross-user).
   ================================================================ */

const PROFILE_CACHE_KEY = 'lp_profile_cache_v1';
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;   /* 5 min hard TTL */
const PROFILE_CACHE_FRESH_MS = 30 * 1000;     /* <30s → no refresh */

function isBattleTagName(value) {
    return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9]{2,15}$/.test(value);
}

function normalizeBattleTag(value) {
    if (typeof value !== 'string') return null;
    const tag = value.trim();
    const separator = tag.indexOf('#');
    if (separator < 0 || !isBattleTagName(tag.slice(0, separator))) return null;
    return /^[1-9][0-9]{5,18}$/.test(tag.slice(separator + 1)) ? tag : null;
}

function playerProfileUrl(profile) {
    const identifier = normalizeBattleTag(profile?.battle_tag) || profile?.nickname;
    return identifier ? '/u/' + encodeURIComponent(identifier) : null;
}

// Both profile pages copy the displayed canonical tag, including its # and number.
function mountPlayerTagCopy(tag, button, status, lang) {
    const labels = {
        en: ['Copy tag', 'Tag copied.', 'Select and copy the tag above.'],
        ko: ['태그 복사', '태그를 복사했어요.', '위의 태그를 선택해 복사해 주세요.'],
        ja: ['タグをコピー', 'コピーしました。', '上のタグを選択してコピーしてください。'],
        zh: ['复制标签', '标签已复制。', '请选择并复制上面的标签。'],
        es: ['Copiar etiqueta', 'Etiqueta copiada.', 'Selecciona y copia la etiqueta de arriba.'],
        pt: ['Copiar tag', 'Tag copiada.', 'Selecione e copie a tag acima.']
    }[lang] || ['Copy tag', 'Tag copied.', 'Select and copy the tag above.'];
    button.textContent = labels[0];
    button.addEventListener('click', async () => {
        const value = normalizeBattleTag(tag.textContent);
        if (!value) return;
        let copied = false;
        try {
            await navigator.clipboard.writeText(value);
            copied = true;
        } catch (_) {
            const selection = window.getSelection();
            if (selection) {
                const range = document.createRange();
                range.selectNodeContents(tag);
                selection.removeAllRanges();
                selection.addRange(range);
                try { copied = document.execCommand('copy'); } catch (_) {}
                if (copied) selection.removeAllRanges();
            }
        }
        status.textContent = labels[copied ? 1 : 2];
    });
}

function isMissingProfileColumn(error) {
    return error?.code === '42703' || error?.code === 'PGRST204';
}

function isMissingProfileRpc(error) {
    return error?.code === 'PGRST202' || error?.code === '42883';
}

// The account already has its tag before its owner picks a nickname.
async function getMyBattleTag({ throwOnError = false } = {}) {
    try {
        const { data, error } = await getSupabase().rpc('get_my_battle_tag');
        if (isMissingProfileRpc(error)) return null;
        if (error) throw error;
        const tag = normalizeBattleTag(data);
        if (!tag) throw new Error('Account tag is unavailable.');
        return tag;
    } catch (error) {
        if (throwOnError) throw error;
        return null;
    }
}

// A suggestion is only a preview. The assigned number stays with the account.
async function suggestBattleTagName() {
    try {
        const { data, error } = await getSupabase().rpc('suggest_battle_tag_name');
        return !error && isBattleTagName(data) ? data : null;
    } catch (_) {
        return null;
    }
}

async function fetchPublicPlayer(identifier) {
    const name = typeof identifier === 'string' ? identifier.trim() : '';
    const tag = normalizeBattleTag(name);
    if (!tag && !_nicknameShapeOk(name)) return { profile: null, error: 'not_found' };

    try {
        const client = getSupabase();
        let result = await client.rpc('find_public_players', { identifier: name });
        if (isMissingProfileRpc(result.error)) {
            // Pre-tag deployments only have nickname routes. Escape the literal
            // underscore so an old shared URL cannot match another player.
            if (tag) return { profile: null, error: 'not_found' };
            result = await client.from('profiles').select('id, nickname, avatar_url, bio, profile_complete, created_at')
                .ilike('nickname', name.replace(/_/g, '\\_')).limit(2);
        }
        if (result.error) return { profile: null, error: 'network' };
        const rows = result.data || [];
        if (rows.length !== 1) return { profile: null, error: rows.length ? 'ambiguous' : 'not_found' };
        return { profile: rows[0], error: null };
    } catch (_) {
        return { profile: null, error: 'network' };
    }
}

function _readProfileCache(userId) {
    try {
        const raw = localStorage.getItem(PROFILE_CACHE_KEY);
        if (!raw) return null;
        const c = JSON.parse(raw);
        if (!c || c.userId !== userId) return null;
        if (Date.now() - c.savedAt > PROFILE_CACHE_TTL_MS) return null;
        return { profile: c.profile, age: Date.now() - c.savedAt };
    } catch (_) { return null; }
}

function _writeProfileCache(userId, profile) {
    try {
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({
            userId, profile, savedAt: Date.now()
        }));
    } catch (_) { /* private mode / quota — silent fail */ }
}

function clearProfileCache() {
    try { localStorage.removeItem(PROFILE_CACHE_KEY); } catch (_) {}
}

/* Own profile row. Since 2026-12-06 (supabase/migrations/2026-12-06-profile-column-privacy.sql) the API
   roles may SELECT only the public profile columns (id, nickname, battle_tag, avatar_url, bio,
   profile_complete, created_at, nickname_key). email, role, manual_status, last_seen_at, updated_at, the
   consent timestamps ... come back only through get_my_profile(), and select('*') / RETURNING * on profiles
   fail with 42501. RULE FOR NEW CODE: never select('*') from profiles; read your own row through
   _fetchProfile() / get_my_profile(); name only public columns for other users.
   Works before the migration too: a missing RPC (PGRST202 / 42883) falls back to the old direct select. */
const OWN_PROFILE_KEYS = ['id', 'nickname', 'email', 'avatar_url', 'bio', 'role', 'profile_complete', 'created_at',
    'updated_at', 'battle_tag', 'terms_agreed_at', 'privacy_agreed_at', 'marketing_agreed_at', 'nickname_needs_change'];

/* → { missing:true } when the RPC is not installed yet, { row } (null = no profile row) otherwise; throws on any
   other error so a network failure never looks like "no profile". */
let _getMyProfileMissing = false;   // remembered for this page load only: a reload probes again
async function _myProfileViaRpc() {
    if (_getMyProfileMissing) return { missing: true };   // before the SQL: one 404 per page, not one per call
    const { data, error } = await getSupabase().rpc('get_my_profile');
    if (error) {
        if (isMissingProfileRpc(error)) { _getMyProfileMissing = true; return { missing: true }; }
        throw error;
    }
    return { row: data && typeof data === 'object' && !Array.isArray(data) ? data : null };
}

/* A missing row starts nickname setup. Login callers request errors
   explicitly so a network failure cannot send members through setup. */
async function _fetchProfile(userId, throwOnError, reprobed) {
    try {
        const viaRpc = await _myProfileViaRpc();
        if (!viaRpc.missing) {
            const row = viaRpc.row;
            if (!row || row.id !== userId) return null;
            const out = { battle_tag: null };
            for (const k of OWN_PROFILE_KEYS) if (k in row) out[k] = row[k];
            return out;
        }
        // RPC not installed yet (client deployed before the SQL): the old direct select still works then.
        const base = 'id, nickname, email, avatar_url, bio, role, profile_complete, created_at, updated_at';
        const consent = ', terms_agreed_at, privacy_agreed_at, marketing_agreed_at';
        // Each database migration may land independently of the static client.
        const attempts = [', battle_tag' + consent + ', nickname_needs_change', ', battle_tag' + consent, consent, ', battle_tag', ''];
        for (let i = 0; i < attempts.length; i++) {
            const extra = attempts[i];
            const { data, error } = await getSupabase().from('profiles')
                .select(base + extra).eq('id', userId).maybeSingle();
            if (!error) return data ? { battle_tag: null, ...data } : null;
            // The column lock was applied while this page was open: the RPC exists now, probe it again once.
            if (error.code === '42501' && !reprobed) { _getMyProfileMissing = false; return _fetchProfile(userId, throwOnError, true); }
            if (!extra || !isMissingProfileColumn(error)) throw error;
            /* Only a missing re-pick flag (migration 2026-12-05 not applied yet) keeps the
               BattleTag column; any other missing column falls back to the older sets. */
            if (i === 0 && !/nickname_needs_change/i.test(String(error.message || ''))) i++;
        }
    } catch (e) {
        if (throwOnError) throw e;
        console.warn('[profile] fetch failed:', e?.message || 'network error');
        return null;
    }
}

/* A profile needs setup when it is missing/incomplete, or when the account lost a
   duplicate nickname to an earlier account and must pick a new one
   (profiles.nickname_needs_change, set by the 2026-12-05 migration). Before that
   migration the column does not exist and the flag is simply absent. */
function _profileNeedsSetup(profile) {
    return !profile || !profile.profile_complete || profile.nickname_needs_change === true;
}

/* Primary entry point used by every page that cares about auth
   state. Resolves to:
     { signedIn:false }                       — no session
     { signedIn:true, needsSetup:true,  ... } — logged in, no profile row OR profile_complete=false
                                                OR nicknameForced (must pick a new nickname)
     { signedIn:true, needsSetup:false, profile:{...} } — complete
   Callers can decide whether to redirect to /auth/setup/ or just
   render a passive "complete your profile" banner. */
async function ensureProfile({ force = false, throwOnError = false } = {}) {
    const user = await getUser({ throwOnError });
    if (!user) return { signedIn: false };

    if (!force) {
        const cached = _readProfileCache(user.id);
        if (cached?.profile && Object.prototype.hasOwnProperty.call(cached.profile, 'battle_tag') && cached.age < PROFILE_CACHE_FRESH_MS) {
            return {
                signedIn: true,
                needsSetup: _profileNeedsSetup(cached.profile),
                nicknameForced: cached.profile.nickname_needs_change === true,
                profile: cached.profile,
                authUser: user
            };
        }
    }

    const profile = await _fetchProfile(user.id, throwOnError);
    if (profile) _writeProfileCache(user.id, profile);
    else clearProfileCache();

    return {
        signedIn: true,
        needsSetup: _profileNeedsSetup(profile),
        nicknameForced: !!profile && profile.nickname_needs_change === true,
        profile: profile,
        authUser: user
    };
}

/* The consent RPC updates a profile row. First-time members therefore
   commit after nickname setup; returning members can commit on callback. */
async function commitAuthConsent(userId, profile) {
    const key = 'lp_pending_consent';
    let raw;
    try { raw = sessionStorage.getItem(key); } catch (_) { return false; }
    if (!raw) return false;
    let pending;
    try { pending = JSON.parse(raw); } catch (_) { return false; }
    if (!userId || pending?.userId !== userId || pending.terms !== true || pending.privacy !== true) return false;
    const now = Date.now();
    if (!Number.isFinite(pending.ts) || pending.ts <= 0 || pending.ts > now) return false;
    // The round trip must finish within the original consent window. After
    // binding it to this user, nickname setup and network retries may take longer.
    const boundInTime = Number.isFinite(pending.boundAt) && pending.boundAt >= pending.ts
        && pending.boundAt <= now && pending.boundAt - pending.ts <= 3600000;
    if (!boundInTime && now - pending.ts > 3600000) return false;
    if (!profile || profile.id !== userId) throw new Error('Profile is not ready for consent.');
    const marketing = pending.marketing === true;
    if (!profile.terms_agreed_at || !profile.privacy_agreed_at || (marketing && !profile.marketing_agreed_at)) {
        const client = getSupabase();
        const { data: auth, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        if (auth.session?.user?.id !== userId) throw new Error('The signed-in account changed.');
        const { data, error } = await client.rpc('set_consent', {
            p_terms: true,
            p_privacy: true,
            p_marketing: marketing || !!profile.marketing_agreed_at
        }).setHeader('Authorization', 'Bearer ' + auth.session.access_token);
        if (error) throw error;
        if (!data?.terms_agreed_at || !data?.privacy_agreed_at || (marketing && !data.marketing_agreed_at)) {
            throw new Error('Consent was not saved.');
        }
        _writeProfileCache(userId, { ...profile, terms_agreed_at: data.terms_agreed_at,
            privacy_agreed_at: data.privacy_agreed_at, marketing_agreed_at: data.marketing_agreed_at });
    }
    if (sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key);
    return true;
}

/* ================================================================
   Nickname rules — client mirror of
   supabase/migrations/2026-12-05-unique-nicknames.sql (the server is the
   authority; this only gives instant feedback and prefill clean-up).
   • Compared after NFKC; the uniqueness key is lower(NFKC(name)).
   • 2–20 characters of ONE script family plus digits, "_" and "-".
   • Han + Hiragana + Katakana count as one family (Japanese); Latin next to
     Hangul or Han is "mixed" on purpose. To allow it, edit the family list
     here AND nickname_script_state() in the migration.
   • Combining marks are only valid straight after a letter of their family.
   ================================================================ */
const LP_NICK_NEUTRAL = '0-9_\\-';
const LP_NICK_FAMILIES = [
    ['latin',      'A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF', ''],
    ['cyrillic',   '\u0400-\u0481\u048A-\u052F', ''],
    ['arabic',     '\u0621-\u063F\u0641-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u06FA-\u06FF\u0750-\u077F\u0660-\u0669\u06F0-\u06F9', '\u064B-\u065F\u0670'],
    ['devanagari', '\u0904-\u0939\u093D\u0950\u0958-\u0961\u0971-\u097F\u0966-\u096F', '\u0900-\u0903\u093A-\u093C\u093E-\u094D\u0951-\u0957\u0962\u0963'],
    ['thai',       '\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E50-\u0E59', '\u0E31\u0E34-\u0E3A\u0E47-\u0E4E'],
    ['hangul',     '\uAC00-\uD7A3', ''],
    ['han_kana',   '\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC-\u30FE\u3005\u3007\u3400-\u4DBF\u4E00-\u9FFF\u{20000}-\u{2A6DF}', '']
].map(function (f) {
    const unit = '[' + f[1] + ']' + (f[2] ? '[' + f[2] + ']*' : '');
    return {
        name: f[0],
        letter: new RegExp('^[' + f[1] + ']$', 'u'),
        mark: f[2] ? new RegExp('^[' + f[2] + ']$', 'u') : null,
        whole: new RegExp('^(?:[' + LP_NICK_NEUTRAL + ']|' + unit + ')+$', 'u')
    };
});
const LP_NICK_ANY_LETTER = new RegExp('^(?:[' + LP_NICK_NEUTRAL + ']|(?:' +
    LP_NICK_FAMILIES.map(function (f) { return f.letter.source.slice(1, -1); }).join('|') + ')(?:' +
    LP_NICK_FAMILIES.filter(function (f) { return f.mark; }).map(function (f) { return f.mark.source.slice(1, -1); }).join('|') + ')*)+$', 'u');
const LP_NICK_NEUTRAL_ONLY = new RegExp('^[' + LP_NICK_NEUTRAL + ']$', 'u');

function normalizeNickname(value) {
    return typeof value === 'string' ? value.normalize('NFKC') : '';
}

/* Same key the server's unique index uses. */
function nicknameKey(value) {
    return normalizeNickname(value).toLowerCase();
}

/* null when the name is acceptable shape-wise, else 'invalid' | 'mixed_script'. */
function nicknameProblemLocal(raw) {
    if (typeof raw !== 'string' || raw.length > 64) return 'invalid';
    const n = normalizeNickname(raw);
    const length = Array.from(n).length;
    if (length < 2 || length > 20) return 'invalid';
    if (!LP_NICK_ANY_LETTER.test(n)) return 'invalid';
    if (!/[^_\-]/.test(n)) return 'invalid';
    return LP_NICK_FAMILIES.some(function (f) { return f.whole.test(n); }) ? null : 'mixed_script';
}

/* Lenient shape check (length + allowed characters, scripts may mix). Used for
   lookups so grandfathered names such as a Hangul + Latin mix still resolve. */
function _nicknameShapeOk(raw) {
    if (typeof raw !== 'string' || raw.length > 64) return false;
    const n = normalizeNickname(raw);
    const length = Array.from(n).length;
    return length >= 2 && length <= 20 && LP_NICK_ANY_LETTER.test(n);
}

/* Turns free text (an OAuth display name, an e-mail prefix) into the closest valid
   nickname seed: allowed characters of the first script only, at most 20 characters. */
function nicknameSeed(raw) {
    const family = function (ch) {
        for (let i = 0; i < LP_NICK_FAMILIES.length; i++) {
            const f = LP_NICK_FAMILIES[i];
            if (f.letter.test(ch)) return f.name;
            if (f.mark && f.mark.test(ch)) return f.name + ':mark';
        }
        return LP_NICK_NEUTRAL_ONLY.test(ch) ? '' : null;
    };
    let chosen = '', out = '', lastWasBase = false;
    Array.from(normalizeNickname(raw)).forEach(function (ch) {
        const fam = family(ch);
        if (fam === null) { lastWasBase = false; return; }
        if (fam === '') { out += ch; lastWasBase = false; return; }
        const isMark = fam.endsWith(':mark');
        const name = isMark ? fam.slice(0, -5) : fam;
        if (!chosen && !isMark) chosen = name;
        if (name !== chosen) { lastWasBase = false; return; }
        if (isMark && !lastWasBase) return;
        out += ch;
        lastWasBase = true;
    });
    return Array.from(out).slice(0, 20).join('');
}

/* Debounced availability RPC. Handy for live typing feedback. The reasons are
   invalid | mixed_script | reserved | taken | held (UI branches on `reason` to
   localise). Shape problems are answered locally without a round trip. */
async function checkNicknameAvailable(candidate) {
    if (!candidate || typeof candidate !== 'string') {
        return { available: false, reason: 'invalid' };
    }
    const local = nicknameProblemLocal(candidate);
    if (local) return { available: false, reason: local };
    try {
        const { data, error } = await getSupabase()
            .rpc('check_nickname_available', { candidate: normalizeNickname(candidate) });
        if (error) return { available: false, reason: 'error', err: error.message };
        const row = Array.isArray(data) ? data[0] : data;
        return {
            available: !!(row && row.available),
            reason: row && row.reason ? row.reason : null
        };
    } catch (e) {
        return { available: false, reason: 'error', err: String(e) };
    }
}

/* Upsert-flavoured save used by the setup page and profile editor.
   Client-side validation first (cheap, fast UX) then trusts the DB
   CHECK + trigger to enforce the same rules server-side (uniqueness, 30-day
   cooldown and name holds only exist there). */
function _validateNicknameLocal(nickname) {
    return nicknameProblemLocal(nickname);
}

/* Existing-row save without RETURNING of private columns (profiles are column-locked) and without an upsert:
   INSERT .. ON CONFLICT DO UPDATE reads EXCLUDED.email, which the API roles may no longer read.
   UPDATE first; a missing row (0 rows back) is created with a plain INSERT. The saved row is read back
   through get_my_profile(). Resolves like the old upsert did: { data, error }. */
async function _writeProfileRow(client, payload) {
    const { id, ...fields } = payload;
    for (let attempt = 0; attempt < 2; attempt++) {
        let r = await client.from('profiles').update(fields).eq('id', id).select('id');
        if (r.error) return { data: null, error: r.error };
        if (!(r.data && r.data.length)) {
            r = await client.from('profiles').insert(payload);
            // Another tab created the row between our UPDATE and INSERT: update it now.
            if (r.error && (r.error.code === '23505' && /profiles_pkey/.test(String(r.error.message || ''))) && attempt === 0) continue;
            if (r.error) return { data: null, error: r.error };
        }
        break;
    }
    let row = null;
    try { row = await _fetchProfile(id, true); } catch (_) { /* the write succeeded; fall through */ }
    return { data: row || { ...payload }, error: null };
}

async function saveProfile({ nickname, email, avatar_url, bio, battleTagBase, expectedUserId }) {
    const user = await getUser();
    if (!user || (expectedUserId && expectedUserId !== user.id)) return { ok: false, error: 'not_authenticated' };

    const localErr = _validateNicknameLocal(typeof nickname === 'string' ? nickname.trim() : nickname);
    if (localErr) return { ok: false, error: localErr };
    const firstSetup = battleTagBase !== undefined;
    if (firstSetup && battleTagBase !== '' && !isBattleTagName(battleTagBase)) {
        return { ok: false, error: 'battle_tag_invalid' };
    }

    const payload = {
        id: user.id,
        nickname: normalizeNickname(nickname.trim()),
        email: (email || user.email || '').trim() || null,
        avatar_url: avatar_url || null,
        bio: (bio || '').trim() || null,
        profile_complete: true
    };
    try {
        const client = getSupabase();
        let result;
        if (firstSetup) {
            const session = await getSession();
            if (!session?.access_token || session.user?.id !== user.id) return { ok: false, error: 'not_authenticated' };
            result = await client.rpc('finish_player_setup', {
                p_nickname: payload.nickname, p_email: payload.email, p_avatar_url: payload.avatar_url,
                p_bio: payload.bio, p_tag_name: battleTagBase || null
            }).setHeader('Authorization', 'Bearer ' + session.access_token);
        } else {
            result = await _writeProfileRow(client, payload);
        }
        const { data, error } = result;
        if (error) {
            /* Map DB errors to stable codes the UI can branch on. */
            const msg = String(error.message || '').toLowerCase();
            for (const reason of ['battle_tag_invalid', 'battle_tag_reserved', 'battle_tag_locked']) {
                if (msg.includes(reason)) return { ok: false, error: reason };
            }
            /* The nickname trigger raises these by message (the SQLSTATE is shared
               with generic errors, so check the message before the code). */
            if (msg.includes('nickname_cooldown')) {
                const m = (error.message || '').match(/nickname_cooldown:(\d+)/i);
                const remainingSec = m ? parseInt(m[1], 10) : 0;
                /* DETAIL carries the next allowed time (UTC ISO-8601). */
                const at = Date.parse(String(error.details || ''));
                return { ok: false, error: 'cooldown', remainingSec,
                    nextAt: Number.isFinite(at) ? new Date(at).toISOString() : null };
            }
            if (msg.includes('nickname_taken')) return { ok: false, error: 'taken' };
            if (msg.includes('nickname_held')) return { ok: false, error: 'held' };
            if (msg.includes('nickname_mixed_script')) return { ok: false, error: 'mixed_script' };
            if (msg.includes('nickname_invalid')) return { ok: false, error: 'invalid' };
            if (msg.includes('nickname_reserved')) return { ok: false, error: 'reserved' };
            if (msg.includes('duplicate key') || error.code === '23505') {
                return { ok: false, error: 'taken' };
            }
            if (error.code === 'P0001') {
                return { ok: false, error: 'reserved' };
            }
            if (error.code === '23514' || msg.includes('check constraint')) {
                return { ok: false, error: 'invalid' };
            }
            return { ok: false, error: 'db', detail: error.message };
        }
        _writeProfileCache(user.id, data);
        return { ok: true, profile: data };
    } catch (e) {
        return { ok: false, error: 'exception', detail: String(e) };
    }
}

/* Tie profile cache to auth lifecycle. Any signOut event (including
   from another tab via onAuthStateChange) clears the cached profile
   so a subsequent login doesn't see stale data. */
(function wireAuthCacheReset() {
    try {
        getSupabase().auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT') { clearProfileCache(); clearDeviceRoomState(); }
        });
    } catch (_) { /* SDK might not be loaded yet on some pages */ }
})();

/* 보안(A10): 로그아웃한 공용 기기에 방 PIN·방장 복구 기록·초대 토큰·닉네임이 남아 다음 사람이 이어받지 않게 */
function clearDeviceRoomState() {
    try {
        ['lp_lastRoom', 'lp_lastHostRoom', 'lp_hostTransit', 'lpr_recovery', 'lpr_recent', 'luckyplz_nick', 'lp_pid'].forEach(function (k) { localStorage.removeItem(k); });
    } catch (_) {}
    try {
        ['lpr_active', 'lp_guestTransit', 'lp_friend_join', 'lpr_inv'].forEach(function (k) { sessionStorage.removeItem(k); });
    } catch (_) {}
}

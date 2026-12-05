/*
  Lucky Please — Social API
  Wraps the Supabase queries backing the friends + DM feature
  (schema.sql §4-5) in a small, easy-to-reason-about module.

  Design goals:
  • Explicit cache layers keyed by user id. Friend list 2-min TTL,
    inbox 60-sec TTL. Clears on SIGNED_OUT.
  • Realtime subscriptions are created lazily and tied to the caller's
    lifetime — caller gets an `unsubscribe()` fn back and is expected
    to call it when the UI tears down (we don't leak channels).
  • Never throws across the public surface. Returns {ok, error|data}.
  • DB is the single source of truth for ordering/auth; client only
    renders what it reads back.
*/
(function(){
    if (window.LpSocial) return;

    const FRIENDS_TTL_MS = 2 * 60 * 1000;
    const INBOX_TTL_MS   = 60 * 1000;

    /* ---- Cache helpers --------------------------------------- */
    const _cache = { friends: null, inbox: null, uid: null };
    let _accountGeneration = 0;

    function _setUid(uid){
        if (_cache.uid !== uid) {
            _cache.friends = null;
            _cache.inbox = null;
            _cache.uid = uid;
        }
    }
    function _clearCache(){
        _cache.friends = null;
        _cache.inbox = null;
        _cache.uid = null;
        _grpCache.list = null; _grpCache.uid = null;
        _blockedIds.clear(); _blockedUid = null;
        /* Tear down the shared incoming-message channel so the next
           login re-creates it for the new user id. */
        if (_incomingChannel) {
            try { getSupabase().removeChannel(_incomingChannel); } catch (_) {}
            _incomingChannel = null;
            _incomingChannelUid = null;
        }
        _incomingListeners.length = 0;
        for (const entry of _typingChannels.values()) {
            entry.listeners.clear();
            getSupabase().removeChannel(entry.channel);
        }
        _typingChannels.clear();
        /* Also drop the mute cache — the next user has their own list. */
        ++_accountGeneration;
        _muteCache.ready = false; _muteCache.set = new Set(); _muteLoadPromise = null;
    }

    function invalidateFriends(userId) {
        _cache.friends = null;
        window.dispatchEvent(new CustomEvent('lp:friendships-invalidated', {detail:{userId}}));
    }

    /* ---- Friend list ----------------------------------------- */
    /**
     * Returns ALL friendships where the current user is a member,
     * along with the joined profile (nickname/avatar) of the other
     * side. `direction` tells the UI which bucket to render it in:
     *   'accepted'          → friends
     *   'incoming-pending'  → someone requested YOU
     *   'outgoing-pending'  → YOU requested someone
     *   'blocked-by-me' / 'blocked-by-them'
     */
    async function getFriends({ force = false } = {}) {
        const generation = _accountGeneration;
        const user = (await getSession())?.user;
        if (!user || generation !== _accountGeneration) return { ok: false, error: 'not_authenticated' };
        _setUid(user.id);

        if (!force && _cache.friends && Date.now() - _cache.friends.savedAt < FRIENDS_TTL_MS) {
            return { ok: true, rows: _cache.friends.rows };
        }

        try {
            /* Two-step: fetch friendships, then the profile of every
               non-self user_id in one `in` lookup. Avoids N+1. */
            const sb = getSupabase();
            const { data: fs, error } = await sb
                .from('friendships')
                .select('user_a, user_b, requester_id, status, blocked_by, created_at, accepted_at');
            if (error) return { ok: false, error: error.message };

            const otherIds = new Set();
            const mine = fs.filter(r => r.user_a === user.id || r.user_b === user.id);
            mine.forEach(r => {
                otherIds.add(r.user_a === user.id ? r.user_b : r.user_a);
            });
            let profiles = {};
            if (otherIds.size) {
                const fields = 'id, nickname, avatar_url, profile_complete';
                const load = columns => sb.from('profiles').select(columns).in('id', Array.from(otherIds));
                let result = await load(fields + ', battle_tag');
                if (isMissingProfileColumn(result.error)) result = await load(fields);
                if (result.error) return { ok: false, error: result.error.message };
                result.data.forEach(p => profiles[p.id] = p);
            }

            const blockedNow = _blockedFor(user.id);
            blockedNow.clear();
            mine.forEach(r => { if (r.status === 'blocked') blockedNow.add(r.user_a === user.id ? r.user_b : r.user_a); });
            const rows = mine.map(r => {
                const otherId = r.user_a === user.id ? r.user_b : r.user_a;
                const p = profiles[otherId] || {};
                let direction;
                if (r.status === 'accepted')      direction = 'accepted';
                else if (r.status === 'blocked')  direction = r.blocked_by === user.id ? 'blocked-by-me' : 'blocked-by-them';
                else /* pending */                direction = r.requester_id === user.id ? 'outgoing-pending' : 'incoming-pending';
                return {
                    friend_id: otherId,
                    nickname: p.nickname || '(deleted)',
                    battle_tag: p.battle_tag || null,
                    avatar_url: p.avatar_url || null,
                    profile_complete: !!p.profile_complete,
                    status: r.status,
                    direction,
                    created_at: r.created_at,
                    accepted_at: r.accepted_at
                };
            });
            if (_cache.uid !== user.id || generation !== _accountGeneration) return { ok: false, error: 'not_authenticated' };
            _cache.friends = { rows, savedAt: Date.now() };
            return { ok: true, rows };
        } catch (e) {
            return { ok: false, error: String(e) };
        }
    }

    /**
     * The RPC accepts a BattleTag or an unambiguous nickname and resolves
     * the recipient in the same transaction as the request.
     * Result.auto_accepted is true when the other side had already
     * requested us — we auto-accept their outgoing request instead
     * of creating a duplicate.
     */
    async function sendFriendRequest(identifier, { expectedUserId } = {}) {
        const user = await getUser();
        if (!user || (expectedUserId && expectedUserId !== user.id)) return { ok: false, error: 'not_authenticated' };
        try {
            const session = await getSession();
            if (!session?.access_token || session.user?.id !== user.id) return { ok: false, error: 'not_authenticated' };
            const { data, error } = await getSupabase().rpc('send_friend_request', { target_nickname: identifier })
                .setHeader('Authorization', 'Bearer ' + session.access_token);
            if (error) return { ok: false, error: error.message };
            invalidateFriends(user.id);
            return data || { ok: true };
        } catch (e) {
            return { ok: false, error: String(e) };
        }
    }

    /** Accept an incoming request by friend's user_id. */
    async function acceptFriendRequest(friendId, {expectedUserId} = {}) {
        const session = await getSession();
        const user = session?.user;
        if (!session?.access_token || !user || (expectedUserId && user.id !== expectedUserId)) return {ok:false,error:'not_authenticated'};
        const a = user.id < friendId ? user.id : friendId;
        const b = user.id < friendId ? friendId : user.id;
        try {
            const { data, error } = await getSupabase()
                .from('friendships')
                .update({ status: 'accepted', accepted_at: new Date().toISOString() })
                .eq('user_a', a).eq('user_b', b).eq('status','pending')
                .eq('requester_id',friendId).select('user_a').setHeader('Authorization','Bearer '+session.access_token);
            if (error) return { ok: false, error: error.message };
            invalidateFriends(user.id);
            if (!data?.length) return {ok:false, error:'request_unavailable'};
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Hard-delete the friendship row (unfriend / reject request). */
    async function removeFriend(friendId, {expectedUserId} = {}) {
        const session = await getSession();
        const user = session?.user;
        if (!session?.access_token || !user || (expectedUserId && user.id !== expectedUserId)) return {ok:false,error:'not_authenticated'};
        const a = user.id < friendId ? user.id : friendId;
        const b = user.id < friendId ? friendId : user.id;
        try {
            const { error } = await getSupabase()
                .from('friendships').delete().eq('user_a', a).eq('user_b', b).setHeader('Authorization','Bearer '+session.access_token);
            if (error) return { ok: false, error: error.message };
            invalidateFriends(user.id);
            _cache.inbox = null;
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /* ---- Blocking ---------------------------------------------
       One friendships row per pair keeps status 'blocked' + blocked_by. The server (2026-12-06-friend-blocks.sql)
       hides that row from the blocked person, drops the pair from both inboxes and refuses requests, invites and DMs.
       The RPCs are preferred; PGRST202 / 42883 (RPC not installed yet) falls back to the direct table write.
       After an unblock there is NO relationship: either side must send a new friend request. */
    const _blockedIds = new Set();
    let _blockedUid = null;
    function _blockedFor(uid) { if (_blockedUid !== uid) { _blockedIds.clear(); _blockedUid = uid; } return _blockedIds; }
    function _missingRpc(error) {
        const code = String(error?.code || ''), msg = String(error?.message || '');
        return code === 'PGRST202' || code === '42883' || code === '404' || /could not find the function|does not exist|schema cache/i.test(msg);
    }
    function _blocksChanged(uid) {
        invalidateFriends(uid);
        _cache.inbox = null;
        window.dispatchEvent(new CustomEvent('lp:inbox-invalidated', {detail:{userId:uid}}));
        window.dispatchEvent(new CustomEvent('lp:blocks-changed', {detail:{userId:uid}}));
    }
    function _dropBlocked(rows, uid) {
        const ids = _blockedFor(uid);
        return ids.size && Array.isArray(rows) ? rows.filter(r => !ids.has(r.friend_id)) : rows;
    }

    /** Block a person (friend, requester, or anyone with a conversation). Result {ok} or {ok:false,error}. */
    async function blockUser(friendId, {expectedUserId} = {}) {
        const session = await getSession();
        const user = session?.user;
        if (!session?.access_token || !user || (expectedUserId && user.id !== expectedUserId)) return {ok:false,error:'not_authenticated'};
        if (!friendId || friendId === user.id) return {ok:false,error:'self'};
        const auth = 'Bearer ' + session.access_token;
        try {
            const sb = getSupabase();
            let { data, error } = await sb.rpc('block_user', { p_target: friendId }).setHeader('Authorization', auth);
            if (error && _missingRpc(error)) {
                const a = user.id < friendId ? user.id : friendId;
                const b = user.id < friendId ? friendId : user.id;
                /* Upsert because (a,b) row may not exist yet (blocking someone who never requested). */
                ({ error } = await sb.from('friendships').upsert({
                    user_a: a, user_b: b,
                    requester_id: user.id,
                    status: 'blocked',
                    blocked_by: user.id,
                    blocked_at: new Date().toISOString()
                }, { onConflict: 'user_a,user_b' }).setHeader('Authorization', auth));
                data = { ok: true };
            }
            if (error) return { ok: false, error: error.message };
            if (data && data.ok === false) return { ok: false, error: data.error || 'failed' };
            _blockedFor(user.id).add(friendId);
            _blocksChanged(user.id);
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }
    /** Kept for existing callers (the /u/ profile page). */
    const blockFriend = blockUser;

    /** Lift MY block. Only the blocker can; afterwards the two are strangers (no automatic friendship). */
    async function unblockUser(friendId, {expectedUserId} = {}) {
        const session = await getSession();
        const user = session?.user;
        if (!session?.access_token || !user || (expectedUserId && user.id !== expectedUserId)) return {ok:false,error:'not_authenticated'};
        if (!friendId || friendId === user.id) return {ok:false,error:'self'};
        const auth = 'Bearer ' + session.access_token;
        try {
            const sb = getSupabase();
            let { data, error } = await sb.rpc('unblock_user', { p_target: friendId }).setHeader('Authorization', auth);
            if (error && _missingRpc(error)) {
                const a = user.id < friendId ? user.id : friendId;
                const b = user.id < friendId ? friendId : user.id;
                ({ error } = await sb.from('friendships').delete().eq('user_a', a).eq('user_b', b)
                    .eq('status', 'blocked').eq('blocked_by', user.id).setHeader('Authorization', auth));
                data = { ok: true };
            }
            if (error) return { ok: false, error: error.message };
            if (data && data.ok === false) return { ok: false, error: data.error || 'failed' };
            _blockedFor(user.id).delete(friendId);
            _blocksChanged(user.id);
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** People I blocked: [{friend_id, nickname, battle_tag, avatar_url, blocked_at}], newest first. */
    async function listBlocked() {
        const generation = _accountGeneration;
        const session = await getSession();
        const user = session?.user;
        if (!session?.access_token || !user) return { ok: false, error: 'not_authenticated' };
        const auth = 'Bearer ' + session.access_token;
        try {
            const sb = getSupabase();
            const { data, error } = await sb.rpc('list_my_blocks').setHeader('Authorization', auth);
            let rows;
            if (error) {
                if (!_missingRpc(error)) return { ok: false, error: error.message };
                const f = await getFriends({ force: true });
                if (!f.ok) return f;
                rows = f.rows.filter(r => r.direction === 'blocked-by-me').map(r => ({
                    friend_id: r.friend_id, nickname: r.nickname, battle_tag: r.battle_tag, avatar_url: r.avatar_url, blocked_at: null }));
            } else {
                rows = (data || []).map(r => ({ friend_id: r.user_id, nickname: r.nickname || '(deleted)', battle_tag: r.battle_tag || null,
                    avatar_url: r.avatar_url || null, blocked_at: r.blocked_at || null }));
            }
            if (generation !== _accountGeneration) return { ok: false, error: 'not_authenticated' };
            const ids = _blockedFor(user.id);
            ids.clear(); rows.forEach(r => ids.add(r.friend_id));
            return { ok: true, rows };
        } catch (e) { return { ok: false, error: String(e) }; }
    }


    /* ---- Inbox + messages ------------------------------------ */
    /** Conversation list with unread counts. Cached 60 s. */
    async function getInbox({ force = false } = {}) {
        const generation = _accountGeneration;
        const user = (await getSession())?.user;
        if (!user || generation !== _accountGeneration) return { ok: false, error: 'not_authenticated' };
        _setUid(user.id);
        if (!force && _cache.inbox && Date.now() - _cache.inbox.savedAt < INBOX_TTL_MS) {
            return { ok: true, rows: _cache.inbox.rows };
        }
        try {
            const { data, error } = await getSupabase().rpc('dm_inbox');
            if (error) return { ok: false, error: error.message };
            if (_cache.uid !== user.id || generation !== _accountGeneration) return { ok:false, error:'not_authenticated' };
            const rows = _dropBlocked(data || [], user.id);   // before the server filters it (2026-12-06-friend-blocks.sql)
            _cache.inbox = { rows, savedAt: Date.now() };
            return { ok: true, rows };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Total unread count across all threads. Cheap — piggybacks on
        inbox cache when fresh. */
    async function getUnreadCount() {
        const inb = await getInbox();
        if (!inb.ok) return 0;
        return inb.rows.reduce((n, r) => n + Number(r.unread_count || 0), 0);
    }

    /** Column list for every DM read path — centralised so we stay in
        sync across the three query sites (initial load, pagination,
        reply-target lookup). Deleted rows are returned too: the UI
        renders them as a tombstone instead of hiding them outright,
        which matches how KakaoTalk / WhatsApp handle delete-for-
        everyone and tells the reader that *something* was there. */
    const DM_COLUMNS = 'id, thread_id, from_id, to_id, body, created_at, read_at, deleted_at, attachment_url, attachment_type, attachment_size, attachment_name, reply_to_id';

    async function getThreadMessages(friendId, { before = null, limit = 50 } = {}) {
        const user = await getUser();
        if (!user) return { ok: false, error: 'not_authenticated' };
        /* Call the server-side SECURITY DEFINER RPC. Mirrors the
           pattern dm_inbox uses. Sidesteps:
             - client-side md5 thread_id ambiguity (mobile Chrome
               Android + Samsung Internet returned empty result when
               the hash disagreed with the DB md5 by a single byte)
             - RLS evaluation edge cases on mobile WebViews that
               sometimes returned 0 rows on direct SELECTs even when
               dm_inbox (also SECURITY DEFINER) worked fine
             - PostgREST .or() filter parser variations between
               environments
           Only input is the friend id; auth.uid() is resolved
           server-side. Returns chronological oldest-first so the
           caller can render directly. */
        try {
            const { data, error } = await getSupabase().rpc('get_dm_thread_messages', {
                p_friend: friendId,
                p_before: before || null,
                p_limit: Math.min(limit, 200)
            });
            if (error) return { ok: false, error: error.message };
            return { ok: true, rows: data || [] };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Fetch a single DM row (used to resolve reply_to quotes). */
    async function getDmById(id) {
        if (!id) return { ok: false, error: 'missing_id' };
        try {
            const { data, error } = await getSupabase()
                .from('direct_messages')
                .select(DM_COLUMNS).eq('id', id).maybeSingle();
            if (error) return { ok: false, error: error.message };
            return { ok: true, row: data || null };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function sendMessage(friendId, body, attachment, opts) {
        const user = await getUser();
        if (!user || (opts?.expectedUserId && user.id !== opts.expectedUserId)) return { ok: false, error: 'not_authenticated' };
        const trimmed = String(body || '').trim();
        if (!trimmed && !attachment) return { ok: false, error: 'empty' };
        if (trimmed && trimmed.length > 2000) return { ok: false, error: 'too_long' };
        try {
            const row = { from_id: user.id, to_id: friendId };
            if (trimmed) row.body = trimmed;
            if (attachment) {
                row.attachment_url  = attachment.url;
                row.attachment_type = attachment.type;
                row.attachment_size = attachment.size;
                row.attachment_name = attachment.name;
            }
            if (opts && opts.replyToId) row.reply_to_id = opts.replyToId;
            const session = await getSession();
            if (!session?.access_token || session.user?.id !== user.id) return { ok:false, error:'not_authenticated' };
            const { data, error } = await getSupabase()
                .from('direct_messages')
                .insert(row).select(DM_COLUMNS).single().setHeader('Authorization','Bearer '+session.access_token);
            if (error) {
                const msg = String(error.message || '').toLowerCase();
                if (msg.includes('not_friends')) return { ok: false, error: 'not_friends' };
                if (msg.includes('blocked'))     return { ok: false, error: 'blocked' };
                if (msg.includes('not_accepted')) return { ok: false, error: 'pending' };
                return { ok: false, error: error.message };
            }
            _cache.inbox = null;
            window.dispatchEvent(new CustomEvent('lp:inbox-invalidated',{detail:{userId:user.id}}));
            return { ok: true, message: data };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Soft-delete a DM (author only, 5-min grace). Server clears body
        + attachment fields and sets deleted_at. UI renders a tombstone. */
    async function deleteDm(messageId) {
        try {
            const { data, error } = await getSupabase()
                .rpc('delete_dm', { p_msg_id: messageId });
            if (error) {
                const m = (error.message || '').toLowerCase();
                if (m.includes('too_old'))   return { ok: false, error: 'too_old' };
                if (m.includes('not_author'))return { ok: false, error: 'not_author' };
                return { ok: false, error: error.message };
            }
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /* "Appear offline" must not give the member away through side channels (2026-12-06): while hidden — or while
       the status is still unknown — typing pings are not sent and read receipts (DM read_at, group last_read_at)
       are held back, then written once the member is visible again. Unread badges therefore stay while hidden.
       The gate is LpPresence.isHidden(); a page without LpPresence (guest, /u/) is never hidden. */
    const _heldReads = new Map();
    let _heldWired = false;
    async function _hiding() {
        try { return !!(window.LpPresence && window.LpPresence.isHidden && await window.LpPresence.isHidden()); }
        catch (_) { return false; }
    }
    function _holdRead(key, run) {
        _heldReads.set(key, run);          // the newest `through` per thread wins
        if (_heldWired || !window.LpPresence || !window.LpPresence.onChange) return;
        _heldWired = true;
        window.LpPresence.onChange(() => {
            if (!_heldReads.size || (window.LpPresence.hiddenNow && window.LpPresence.hiddenNow())) return;
            const runs = Array.from(_heldReads.entries());
            _heldReads.clear();
            /* A flush that failed on the network goes back on hold (unless a newer mark for that thread arrived meanwhile);
               { ok:false } without an error means "not this account any more" and is dropped on purpose. */
            runs.forEach(([key, run]) => {
                const back = () => { if (!_heldReads.has(key)) _heldReads.set(key, run); };
                Promise.resolve().then(run).then(r => { if (r && r.ok === false && r.error) back(); }, back);
            });
        });
    }

    /** Mark all unread messages FROM a friend as read (held back while the member appears offline). */
    async function markThreadRead(friendId, opts = {}) {
        if (await _hiding()) {
            _holdRead('dm:' + friendId, () => _markThreadReadNow(friendId, opts));
            return { ok: true, deferred: true };
        }
        return _markThreadReadNow(friendId, opts);
    }
    async function _markThreadReadNow(friendId, {through, expectedUserId} = {}) {
        const user = await getUser();
        if (!user || (expectedUserId && expectedUserId !== user.id)) return { ok: false };
        try {
            let query = getSupabase()
                .from('direct_messages')
                .update({ read_at: new Date().toISOString() })
                .eq('from_id', friendId)
                .eq('to_id', user.id)
                .is('read_at', null);
            if (through) query = query.lte('created_at', through);
            const { error } = await query;
            if (error) return { ok: false, error: error.message };
            _cache.inbox = null;
            window.dispatchEvent(new CustomEvent('lp:inbox-invalidated', {detail:{userId:user.id}}));
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /* ---- Realtime subscriptions ------------------------------ */
    /**
     * Subscribe to incoming messages for the CURRENT user (across
     * all threads). Used for global unread-badge updates. Returns
     * an unsubscribe fn.
     */
    /* Multiple callers want to know about incoming DMs — the
       /messages/ page (updates inbox + sidebar) AND LpNotify (fires
       the OS/in-page notification). Supabase Realtime forbids
       adding .on() listeners after .subscribe() on the same channel,
       so the naïve "create a channel per caller" approach crashes
       the second subscriber. Instead we create ONE channel per user,
       fan-out INSERT events to a local listeners array, and each
       caller gets their own unsubscribe handle that only removes
       their callback (not the channel). */
    const _incomingListeners = [];
    let _incomingChannel = null;
    let _incomingChannelUid = null;

    async function _ensureIncomingChannel(sb, userId) {
        if (_incomingChannel && _incomingChannelUid === userId) return;
        /* If we had a channel for a different user (rare — session
           swap), tear the old one down before wiring the new user. */
        if (_incomingChannel) {
            try { sb.removeChannel(_incomingChannel); } catch (_) {}
            _incomingChannel = null;
        }
        _incomingChannelUid = userId;
        const chan = sb.channel('lp_inbox_' + userId)
            .on('postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: 'to_id=eq.' + userId },
                (payload) => {
                    if (_incomingChannel !== chan || payload.new.to_id !== userId) return;
                    _cache.inbox = null;
                    for (const cb of _incomingListeners) {
                        try { cb(payload.new); } catch (_) {}
                    }
                });
        const inboxChanged = () => {
            if (_incomingChannel !== chan) return;
            _cache.inbox = null;
            window.dispatchEvent(new CustomEvent('lp:inbox-invalidated', {detail:{userId}}));
        };
        chan.on('postgres_changes', {event:'UPDATE',schema:'public',table:'direct_messages',filter:'to_id=eq.'+userId}, inboxChanged);
        chan.on('postgres_changes', {event:'INSERT',schema:'public',table:'direct_messages',filter:'from_id=eq.'+userId}, inboxChanged);
        const groupChanged = payload => {
            if (_incomingChannel !== chan) return;
            // RLS only delivers group messages to current members. The list RPC
            // confirms membership again before notifications display a preview.
            invalidateGroups(userId, payload?.eventType === 'INSERT' ? payload.new : null);
        };
        chan.on('postgres_changes',{event:'INSERT',schema:'public',table:'chat_messages'},groupChanged)
            .on('postgres_changes',{event:'UPDATE',schema:'public',table:'chat_messages'},groupChanged)
            .on('postgres_changes',{event:'*',schema:'public',table:'chat_members',filter:'user_id=eq.'+userId},
                () => { if (_incomingChannel === chan) invalidateGroups(userId); });
        for (const column of ['user_a','user_b']) {
            chan.on('postgres_changes', {event:'*',schema:'public',table:'friendships',filter:column+'=eq.'+userId},
                () => { if (_incomingChannel === chan) invalidateFriends(userId); });
        }
        _incomingChannel = chan;
        chan.subscribe(status => {
            if (status === 'SUBSCRIBED' && _incomingChannel === chan) {
                invalidateFriends(userId);
                inboxChanged();
                invalidateGroups(userId);
            }
        });
    }

    function subscribeToIncoming(onMessage) {
        const generation = _accountGeneration;
        if (onMessage) _incomingListeners.push(onMessage);
        const sb = getSupabase();
        let cleaned = false;
        (async () => {
            const user = await getUser();
            if (!user || cleaned || generation !== _accountGeneration) return;
            await _ensureIncomingChannel(sb, user.id);
        })();
        return function unsubscribe() {
            cleaned = true;
            if (onMessage) {
                const i = _incomingListeners.indexOf(onMessage);
                if (i !== -1) _incomingListeners.splice(i, 1);
            }
            /* We leave _incomingChannel alive — other listeners may
               still need it. On full sign-out, _clearCache tears it
               down via the auth listener at the bottom of this file. */
        };
    }

    /**
     * Subscribe to messages in ONE thread. Fires for both directions
     * (receiver + echo of sender's own INSERT via postgres_changes).
     * Caller gets {kind, row} — kind is 'insert' for new messages,
     * 'update' for field changes (read_at flipping null → timestamp
     * when the other side marks read). Senders use 'update' to
     * flip their own ✓ → ✓✓ read indicator live.
     * Caller should dedupe by id since the sender also sees the row
     * via the insert RPC return.
     */
    function subscribeToThread(friendId, onMessage) {
        const sb = getSupabase();
        let chan = null;
        let cleaned = false;
        (async () => {
            const user = await getUser();
            if (!user || cleaned) return;
            const threadId = dmThreadId(user.id, friendId);
            if (cleaned) return;
            chan = sb.channel('lp_thread_' + threadId + '_' + (++threadSubscription))
                .on('postgres_changes',
                    { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: 'thread_id=eq.' + threadId },
                    (payload) => {
                        if (onMessage) try { onMessage({kind:'insert', row: payload.new}); } catch (_) {}
                    })
                .on('postgres_changes',
                    { event: 'UPDATE', schema: 'public', table: 'direct_messages', filter: 'thread_id=eq.' + threadId },
                    (payload) => {
                        if (onMessage) try { onMessage({kind:'update', row: payload.new, old: payload.old}); } catch (_) {}
                    })
                .subscribe(status => { if (!cleaned && status === 'SUBSCRIBED') onMessage?.({kind:'ready'}); });
        })();
        return function unsubscribe() {
            cleaned = true;
            if (chan) { try { getSupabase().removeChannel(chan); } catch (_) {} chan = null; }
        };
    }

    /* ================================================================
       Per-thread mute
       =================
       Stored server-side in thread_mutes (RLS: owner-only). Cached
       locally in a Set<string> keyed by `<kind>:<threadKey>` so
       LpNotify's show() path can consult it synchronously on every
       incoming message without a round-trip.
       ================================================================ */
    let threadSubscription = 0;
    const _muteCache = { ready: false, set: new Set() };
    async function _loadMutes(generation) {
        const user = await getUser();
        if (generation !== _accountGeneration) return;
        if (!user) { _muteCache.ready = true; return; }
        try {
            const { data, error } = await getSupabase()
                .from('thread_mutes')
                .select('kind, thread_key')
                .eq('user_id', user.id);
            if (generation !== _accountGeneration) return;
            if (!error && data) {
                _muteCache.set = new Set(data.map(r => r.kind + ':' + r.thread_key));
            }
        } catch (_) {}
        if (generation === _accountGeneration) _muteCache.ready = true;
    }
    /* Kick off cache load once per session — idempotent. */
    let _muteLoadPromise = null;
    function _ensureMutesLoaded() {
        if (_muteCache.ready) return Promise.resolve();
        if (_muteLoadPromise) return _muteLoadPromise;
        const generation = _accountGeneration;
        _muteLoadPromise = _loadMutes(generation).finally(() => {
            if (generation === _accountGeneration) _muteLoadPromise = null;
        });
        return _muteLoadPromise;
    }

    /** Synchronous check — assumes caller awaited getMutes() at least
        once. For pre-load reliability the notification path calls
        getMutes() at init; after that, isMuted is fire-and-answer. */
    function isMuted(kind, threadKey) {
        return _muteCache.set.has(kind + ':' + threadKey);
    }

    function updateMute(uid, kind, threadKey, muted) {
        const key = kind+':'+threadKey;
        if (muted) _muteCache.set.add(key); else _muteCache.set.delete(key);
        try { localStorage.setItem('lp_mute_'+uid,JSON.stringify({key,muted,at:Date.now()})); } catch (_) {}
    }
    window.addEventListener('storage', e => {
        if (!_cache.uid || e.key !== 'lp_mute_'+_cache.uid || !e.newValue) return;
        try {
            const {key,muted} = JSON.parse(e.newValue);
            if (muted) _muteCache.set.add(key); else _muteCache.set.delete(key);
        } catch (_) {}
    });

    /** Public: fetch (and cache) the user's mute list. Returns an
        array of { kind, thread_key } rows. */
    async function getMutes() {
        await _ensureMutesLoaded();
        return Array.from(_muteCache.set).map(s => {
            const i = s.indexOf(':');
            return { kind: s.slice(0, i), thread_key: s.slice(i + 1) };
        });
    }

    async function muteThread(kind, threadKey) {
        const generation = _accountGeneration;
        const user = await getUser();
        if (!user) return { ok: false, error: 'not_authenticated' };
        try {
            const { error } = await getSupabase()
                .from('thread_mutes')
                .upsert({ user_id: user.id, kind, thread_key: threadKey },
                        { onConflict: 'user_id,kind,thread_key' });
            if (error) return { ok: false, error: error.message };
            if (generation === _accountGeneration) updateMute(user.id,kind,threadKey,true);
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function unmuteThread(kind, threadKey) {
        const generation = _accountGeneration;
        const user = await getUser();
        if (!user) return { ok: false, error: 'not_authenticated' };
        try {
            const { error } = await getSupabase()
                .from('thread_mutes').delete()
                .eq('user_id', user.id)
                .eq('kind', kind)
                .eq('thread_key', threadKey);
            if (error) return { ok: false, error: error.message };
            if (generation === _accountGeneration) updateMute(user.id,kind,threadKey,false);
            return { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Group chat owner-only — remove a member. */
    async function kickGroupChatMember(roomId, targetUserId) {
        try {
            const { data, error } = await getSupabase()
                .rpc('kick_group_chat_member',
                     { p_room: roomId, p_target: targetUserId });
            if (error) {
                const m = (error.message || '').toLowerCase();
                if (m.includes('not_owner'))      return { ok: false, error: 'not_owner' };
                if (m.includes('cannot_kick_self'))return { ok: false, error: 'cannot_kick_self' };
                if (m.includes('not_a_member'))   return { ok: false, error: 'not_a_member' };
                if (m.includes('room_not_found')) return { ok: false, error: 'room_not_found' };
                return { ok: false, error: error.message };
            }
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /* ================================================================
       Typing indicator — Realtime broadcast (no DB writes).
       Pattern used by WhatsApp / Signal: the sender pushes a cheap
       "I'm typing" signal on a shared channel, and the receiver's UI
       shows a "..." hint. Throttled client-side to one broadcast per
       3 seconds and auto-cleared by the listener 5 seconds after the
       last signal. No persistence — if the listener joins late, they
       simply don't see past typing activity.

       threadKey is the thread_id (DM) OR room_id (group) — same value
       we already use as the reactions subscribe key, so reusing that
       partition keeps the client-side channel map simple.
       ================================================================ */
    const _typingChannels = new Map();

    async function sendTyping(threadKey) {
        const entry = _typingChannels.get(threadKey);
        if (!entry || Date.now()-entry.lastSent < 2800) return;
        if (await _hiding()) return;   // typing would show a hidden member as online (checked before the throttle is consumed)
        if (_typingChannels.get(threadKey) !== entry || Date.now()-entry.lastSent < 2800) return;
        entry.lastSent = Date.now();
        try {
            const session = await getSession();
            if (!session?.user?.id || _typingChannels.get(threadKey) !== entry) return;
            await entry.channel.send({type:'broadcast',event:'typing',payload:{from:session.user.id,at:entry.lastSent}});
        } catch (_) {}
    }

    function subscribeToTyping(threadKey, onPing) {
        if (!threadKey) return function(){};
        let entry = _typingChannels.get(threadKey);
        if (!entry){
            const channel = getSupabase().channel('lp_typing_'+threadKey.slice(0,12),{config:{broadcast:{self:false,ack:false}}});
            entry = {channel,lastSent:0,listeners:new Set()};
            _typingChannels.set(threadKey,entry);
            channel.on('broadcast',{event:'typing'}, msg=>{
                for (const cb of entry.listeners) try {cb(msg.payload || {});} catch (_) {}
            }).subscribe();
        }
        entry.listeners.add(onPing);
        return () => {
            entry.listeners.delete(onPing);
            if (!entry.listeners.size && _typingChannels.get(threadKey) === entry) {
                _typingChannels.delete(threadKey);
                getSupabase().removeChannel(entry.channel);
            }
        };
    }

    /* The database uses md5(least_uuid || '_' || greatest_uuid)::uuid. */
    function dmThreadId(a,b) { return _md5ToUuid(a < b ? a+'_'+b : b+'_'+a); }
    /* Pure-JS MD5 — only used when SubtleCrypto doesn't support MD5
       (Safari). Output format matches postgres md5()::uuid. */
    function _md5ToUuid(str) {
        const bytes = _md5Bytes(str);
        const hex = bytes.map(b => b.toString(16).padStart(2, '0'));
        return hex.slice(0,4).join('') + '-'
             + hex.slice(4,6).join('') + '-'
             + hex.slice(6,8).join('') + '-'
             + hex.slice(8,10).join('') + '-'
             + hex.slice(10,16).join('');
    }
    function _md5Bytes(str){
        /* Minimal MD5 implementation, returns Uint8-like array of 16
           bytes. Based on RFC 1321. */
        function add32(a,b){return (a+b)&0xFFFFFFFF}
        function rol(a,s){return (a<<s)|(a>>>(32-s))}
        function cmn(q,a,b,x,s,t){return add32(rol(add32(add32(a,q),add32(x,t)),s),b)}
        function ff(a,b,c,d,x,s,t){return cmn((b&c)|((~b)&d),a,b,x,s,t)}
        function gg(a,b,c,d,x,s,t){return cmn((b&d)|(c&(~d)),a,b,x,s,t)}
        function hh(a,b,c,d,x,s,t){return cmn(b^c^d,a,b,x,s,t)}
        function ii(a,b,c,d,x,s,t){return cmn(c^(b|(~d)),a,b,x,s,t)}
        function str2blks(s){
            const nbl=((s.length+8)>>6)+1, blks=new Array(nbl*16).fill(0);
            for (let i=0;i<s.length;i++) blks[i>>2] |= s.charCodeAt(i)<<((i%4)*8);
            blks[s.length>>2] |= 0x80<<((s.length%4)*8);
            blks[nbl*16-2] = s.length*8;
            return blks;
        }
        const x = str2blks(unescape(encodeURIComponent(str)));
        let a=1732584193,b=-271733879,c=-1732584194,d=271733878;
        for (let i=0;i<x.length;i+=16){
            const olda=a, oldb=b, oldc=c, oldd=d;
            a=ff(a,b,c,d,x[i],7,-680876936);   d=ff(d,a,b,c,x[i+1],12,-389564586);
            c=ff(c,d,a,b,x[i+2],17,606105819); b=ff(b,c,d,a,x[i+3],22,-1044525330);
            a=ff(a,b,c,d,x[i+4],7,-176418897); d=ff(d,a,b,c,x[i+5],12,1200080426);
            c=ff(c,d,a,b,x[i+6],17,-1473231341); b=ff(b,c,d,a,x[i+7],22,-45705983);
            a=ff(a,b,c,d,x[i+8],7,1770035416); d=ff(d,a,b,c,x[i+9],12,-1958414417);
            c=ff(c,d,a,b,x[i+10],17,-42063); b=ff(b,c,d,a,x[i+11],22,-1990404162);
            a=ff(a,b,c,d,x[i+12],7,1804603682); d=ff(d,a,b,c,x[i+13],12,-40341101);
            c=ff(c,d,a,b,x[i+14],17,-1502002290); b=ff(b,c,d,a,x[i+15],22,1236535329);
            a=gg(a,b,c,d,x[i+1],5,-165796510); d=gg(d,a,b,c,x[i+6],9,-1069501632);
            c=gg(c,d,a,b,x[i+11],14,643717713); b=gg(b,c,d,a,x[i],20,-373897302);
            a=gg(a,b,c,d,x[i+5],5,-701558691); d=gg(d,a,b,c,x[i+10],9,38016083);
            c=gg(c,d,a,b,x[i+15],14,-660478335); b=gg(b,c,d,a,x[i+4],20,-405537848);
            a=gg(a,b,c,d,x[i+9],5,568446438); d=gg(d,a,b,c,x[i+14],9,-1019803690);
            c=gg(c,d,a,b,x[i+3],14,-187363961); b=gg(b,c,d,a,x[i+8],20,1163531501);
            a=gg(a,b,c,d,x[i+13],5,-1444681467); d=gg(d,a,b,c,x[i+2],9,-51403784);
            c=gg(c,d,a,b,x[i+7],14,1735328473); b=gg(b,c,d,a,x[i+12],20,-1926607734);
            a=hh(a,b,c,d,x[i+5],4,-378558); d=hh(d,a,b,c,x[i+8],11,-2022574463);
            c=hh(c,d,a,b,x[i+11],16,1839030562); b=hh(b,c,d,a,x[i+14],23,-35309556);
            a=hh(a,b,c,d,x[i+1],4,-1530992060); d=hh(d,a,b,c,x[i+4],11,1272893353);
            c=hh(c,d,a,b,x[i+7],16,-155497632); b=hh(b,c,d,a,x[i+10],23,-1094730640);
            a=hh(a,b,c,d,x[i+13],4,681279174); d=hh(d,a,b,c,x[i],11,-358537222);
            c=hh(c,d,a,b,x[i+3],16,-722521979); b=hh(b,c,d,a,x[i+6],23,76029189);
            a=hh(a,b,c,d,x[i+9],4,-640364487); d=hh(d,a,b,c,x[i+12],11,-421815835);
            c=hh(c,d,a,b,x[i+15],16,530742520); b=hh(b,c,d,a,x[i+2],23,-995338651);
            a=ii(a,b,c,d,x[i],6,-198630844); d=ii(d,a,b,c,x[i+7],10,1126891415);
            c=ii(c,d,a,b,x[i+14],15,-1416354905); b=ii(b,c,d,a,x[i+5],21,-57434055);
            a=ii(a,b,c,d,x[i+12],6,1700485571); d=ii(d,a,b,c,x[i+3],10,-1894986606);
            c=ii(c,d,a,b,x[i+10],15,-1051523); b=ii(b,c,d,a,x[i+1],21,-2054922799);
            a=ii(a,b,c,d,x[i+8],6,1873313359); d=ii(d,a,b,c,x[i+15],10,-30611744);
            c=ii(c,d,a,b,x[i+6],15,-1560198380); b=ii(b,c,d,a,x[i+13],21,1309151649);
            a=ii(a,b,c,d,x[i+4],6,-145523070); d=ii(d,a,b,c,x[i+11],10,-1120210379);
            c=ii(c,d,a,b,x[i+2],15,718787259); b=ii(b,c,d,a,x[i+9],21,-343485551);
            a=add32(a,olda); b=add32(b,oldb); c=add32(c,oldc); d=add32(d,oldd);
        }
        const res=[];
        [a,b,c,d].forEach(v=>{ for(let i=0;i<4;i++) res.push((v>>>(i*8))&0xFF); });
        return res;
    }

    /* ---- Wire auth cache invalidation ------------------------ */
    (function wire() {
        try {
            let uid;
            getSupabase().auth.onAuthStateChange((event, session) => {
                const next = session?.user?.id || null;
                if (event === 'SIGNED_OUT' || (uid && next !== uid)) _clearCache();
                uid = next;
            });
        } catch (_) {}
    })();

    /* ================================================================
       Group chat — schema §6. Parallel surface to the DM API above.
       Rooms have a concept of "members" (as opposed to the DM model
       where the pair itself defines membership), so the API exposes
       member-list + invite/leave flows alongside message send/receive.
       Caching uses the same TTLs as DMs: 60s inbox-style list, no
       cache for roster (small enough to refetch on demand).
       ================================================================ */
    const _grpCache = { list: null, uid: null };
    function _grpSetUid(uid){ if(_grpCache.uid!==uid){ _grpCache.list=null; _grpCache.uid=uid; } }

    function invalidateGroups(userId, message = null) {
        _grpCache.list = null;
        if (userId) window.dispatchEvent(new CustomEvent('lp:groups-invalidated',{detail:{userId,message}}));
    }

    async function getGroupChats({ force = false } = {}) {
        const generation = _accountGeneration;
        const user = await getUser();
        if (!user) return { ok: false, error: 'not_authenticated' };
        _grpSetUid(user.id);
        if (!force && _grpCache.list && Date.now() - _grpCache.list.savedAt < INBOX_TTL_MS) {
            return { ok: true, rows: _grpCache.list.rows };
        }
        try {
            const session = await getSession();
            if (session?.user?.id !== user.id || !session.access_token) return {ok:false,error:'not_authenticated'};
            const { data, error } = await getSupabase().rpc('group_chat_list').setHeader('Authorization','Bearer '+session.access_token);
            if (generation !== _accountGeneration || _grpCache.uid !== user.id) return {ok:false,error:'not_authenticated'};
            if (error) return { ok: false, error: error.message };
            _grpCache.list = { rows: data || [], savedAt: Date.now() };
            return { ok: true, rows: data || [] };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function createGroupChat(name, memberIds, iconEmoji, {expectedUserId} = {}) {
        const user = await getUser();
        if (!user || (expectedUserId && expectedUserId !== user.id)) return { ok: false, error: 'not_authenticated' };
        const trimmed = String(name || '').trim();
        if (!trimmed) return { ok: false, error: 'invalid_name' };
        if (trimmed.length > 60) return { ok: false, error: 'invalid_name' };
        try {
            const session = await getSession();
            if (session?.user?.id !== user.id || !session.access_token) return {ok:false,error:'not_authenticated'};
            const { data, error } = await getSupabase().rpc('create_group_chat', {
                p_name: trimmed,
                p_member_ids: memberIds || [],
                p_icon_emoji: iconEmoji || '💬'
            }).setHeader('Authorization','Bearer '+session.access_token);
            if (error) return { ok: false, error: error.message };
            invalidateGroups(user.id);
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function inviteToGroupChat(roomId, userId) {
        try {
            const { data, error } = await getSupabase().rpc('invite_to_group_chat', {
                p_room: roomId, p_user: userId
            });
            if (error) return { ok: false, error: error.message };
            _grpCache.list = null;
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function leaveGroupChat(roomId) {
        try {
            const { data, error } = await getSupabase().rpc('leave_group_chat', { p_room: roomId });
            if (error) return { ok: false, error: error.message };
            _grpCache.list = null;
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function getGroupMembers(roomId, {includeTags = true} = {}) {
        try {
            const sb = getSupabase();
            const { data: rows, error } = await sb.rpc('group_chat_members', { p_room: roomId });
            if (error) return { ok: false, error: error.message };
            if (!rows?.length || !includeTags) return { ok: true, rows: rows || [] };
            const tags = await sb.from('profiles').select('id,battle_tag').in('id', rows.map(m => m.user_id));
            const byId = new Map((tags.data || []).map(p => [p.id, p.battle_tag]));
            return { ok: true, rows: rows.map(m => ({ ...m, battle_tag: byId.get(m.user_id) || null })) };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /* Shared column list for group messages. Like DMs we now include
       the deleted rows + attachment fields + reply_to_id, and let the
       UI render tombstones for deleted ones. */
    const GROUP_COLUMNS = 'id, room_id, from_id, body, created_at, edited_at, deleted_at, attachment_url, attachment_type, attachment_size, attachment_name, reply_to_id';

    async function getGroupMessages(roomId, { before = null, limit = 50 } = {}) {
        try {
            let q = getSupabase()
                .from('chat_messages')
                .select(GROUP_COLUMNS)
                .eq('room_id', roomId)
                .order('created_at', { ascending: false })
                .limit(Math.min(limit, 200));
            if (before) q = q.lt('created_at', before);
            const { data, error } = await q;
            if (error) return { ok: false, error: error.message };
            return { ok: true, rows: (data || []).slice().reverse() };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Single-row fetch for reply-quote resolution. */
    async function getGroupMessageById(id) {
        if (!id) return { ok: false, error: 'missing_id' };
        try {
            const { data, error } = await getSupabase()
                .from('chat_messages')
                .select(GROUP_COLUMNS).eq('id', id).maybeSingle();
            if (error) return { ok: false, error: error.message };
            return { ok: true, row: data || null };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function sendGroupMessage(roomId, body, attachment, opts) {
        const user = await getUser();
        if (!user || (opts?.expectedUserId && user.id !== opts.expectedUserId)) return { ok: false, error: 'not_authenticated' };
        const trimmed = String(body || '').trim();
        if (!trimmed && !attachment) return { ok: false, error: 'empty' };
        if (trimmed && trimmed.length > 2000) return { ok: false, error: 'too_long' };
        try {
            const row = { room_id: roomId, from_id: user.id };
            if (trimmed) row.body = trimmed;
            if (attachment) {
                row.attachment_url  = attachment.url;
                row.attachment_type = attachment.type;
                row.attachment_size = attachment.size;
                row.attachment_name = attachment.name;
            }
            if (opts && opts.replyToId) row.reply_to_id = opts.replyToId;
            const session = await getSession();
            if (session?.user?.id !== user.id || !session.access_token) return {ok:false,error:'not_authenticated'};
            const { data, error } = await getSupabase()
                .from('chat_messages')
                .insert(row).select(GROUP_COLUMNS).single().setHeader('Authorization','Bearer '+session.access_token);
            if (error) return { ok: false, error: error.message };
            invalidateGroups(user.id);
            return { ok: true, message: data };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Delete group message — author (5 min) or room creator (any age). */
    async function deleteGroupMessage(messageId) {
        try {
            const { data, error } = await getSupabase()
                .rpc('delete_group_msg', { p_msg_id: messageId });
            if (error) {
                const m = (error.message || '').toLowerCase();
                if (m.includes('too_old'))       return { ok: false, error: 'too_old' };
                if (m.includes('not_authorized'))return { ok: false, error: 'not_authorized' };
                return { ok: false, error: error.message };
            }
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /* ---- Attachments ----------------------------------------- */
    /* Upload a file to the chat-attachments storage bucket. Path is
       always {user_id}/{uuid}-{safe_name} so:
         (a) Storage RLS gates write access by folder prefix
         (b) Filenames are non-enumerable across the bucket
         (c) Per-user cleanup is a single prefix delete
       Returns the public URL + metadata for embedding in a message
       row. Caller validates type/size locally before calling so we
       don't waste an upload that the DB CHECK would reject anyway. */
    const ATTACH_MAX_BYTES = 10 * 1024 * 1024;
    const ATTACH_ALLOWED = /^image\/(png|jpeg|jpg|gif|webp|heic)$/;

    async function uploadAttachment(file) {
        const user = await getUser();
        if (!user) return { ok: false, error: 'not_authenticated' };
        if (!file) return { ok: false, error: 'no_file' };
        if (file.size > ATTACH_MAX_BYTES) return { ok: false, error: 'too_large' };
        const type = String(file.type || '').toLowerCase();
        if (!ATTACH_ALLOWED.test(type)) return { ok: false, error: 'bad_type' };

        /* Sanitise the filename — strip path separators and weird
           chars, enforce a max length. The uuid prefix guarantees
           uniqueness even when two users upload "photo.jpg". */
        const rawName = String(file.name || 'image').replace(/[/\\?%*:|"<>]/g, '_').slice(-100);
        const ext = (rawName.match(/\.[A-Za-z0-9]+$/) || [''])[0];
        const stem = rawName.replace(/\.[A-Za-z0-9]+$/, '').replace(/[^A-Za-z0-9_\-가-힣]/g, '_').slice(0, 60) || 'image';
        const safeName = stem + ext;
        const id = (crypto.randomUUID && crypto.randomUUID()) ||
                   (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
        const path = user.id + '/' + id + '-' + safeName;

        try {
            const sb = getSupabase();
            const up = await sb.storage.from('chat-attachments')
                .upload(path, file, { contentType: type, cacheControl: '31536000', upsert: false });
            if (up.error) return { ok: false, error: up.error.message };
            const { data: pub } = sb.storage.from('chat-attachments').getPublicUrl(path);
            return { ok: true, url: pub.publicUrl, type, size: file.size, name: safeName };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function markGroupRead(roomId, opts = {}) {
        if (await _hiding()) {
            _holdRead('grp:' + roomId, () => _markGroupReadNow(roomId, opts));
            return { ok: true, deferred: true };
        }
        return _markGroupReadNow(roomId, opts);
    }
    async function _markGroupReadNow(roomId, {through,expectedUserId} = {}) {
        try {
            const session = await getSession(), uid = session?.user?.id;
            if (!uid || !session.access_token || (expectedUserId && uid !== expectedUserId)) return {ok:false,error:'not_authenticated'};
            // A message arriving between paint and this write remains unread.
            // Each tab may only advance the shared read position.
            const sb = getSupabase();
            const query = through
                ? sb.from('chat_members').update({last_read_at:through}).eq('room_id',roomId).eq('user_id',uid).lt('last_read_at',through)
                : sb.rpc('mark_group_chat_read',{p_room:roomId});
            const {error} = await query.setHeader('Authorization','Bearer '+session.access_token);
            if (error) return {ok:false,error:error.message};
            invalidateGroups(uid);
            return {ok:true};
        } catch (e) { return {ok:false,error:String(e)}; }
    }

    /** Existing pages receive INSERT rows. The inline thread also listens for
        edits, deletions and reconnects to reconcile its visible history. */
    function subscribeToGroupRoom(roomId, onMessage, {onUpdate,onReady} = {}) {
        const sb = getSupabase();
        const filter = {schema:'public',table:'chat_messages',filter:'room_id=eq.'+roomId};
        const chan = sb.channel('lp_groupchat_'+roomId+'_'+(++threadSubscription));
        let active = true;
        chan.on('postgres_changes',{...filter,event:'INSERT'},ev=>{ if (active) onMessage?.(ev.new); });
        if (onUpdate) chan.on('postgres_changes',{...filter,event:'UPDATE'},ev=>{ if (active) onUpdate(ev.new); });
        chan.subscribe(status=>{ if (active && status === 'SUBSCRIBED') onReady?.(); });
        return () => { active=false; sb.removeChannel(chan); };
    }

    /** Subscribe to room-membership changes (someone invited / left)
        for a single room. Used by the members sheet to live-update. */
    function subscribeToGroupMembers(roomId, onChange) {
        const sb = getSupabase();
        let chan = null; let cleaned = false;
        (async () => {
            if (cleaned) return;
            chan = sb.channel('lp_groupmem_' + roomId + '_' + (++threadSubscription))
                .on('postgres_changes',
                    { event: '*', schema: 'public', table: 'chat_members', filter: 'room_id=eq.' + roomId },
                    (payload) => { if (onChange) try { onChange(payload); } catch (_) {} })
                .subscribe();
        })();
        return function unsubscribe() {
            cleaned = true;
            if (chan) { try { sb.removeChannel(chan); } catch (_) {} chan = null; }
        };
    }

    /** Sum unread across all group rooms. Piggybacks on the list cache. */
    async function getGroupUnreadCount() {
        const r = await getGroupChats();
        if (!r.ok) return 0;
        return r.rows.reduce((n, x) => n + Number(x.unread_count || 0), 0);
    }

    /* ================================================================
       Reactions (schema §8) — unified across DM + group messages.
       kind='dm'|'group' + message_id discriminates. toggle_reaction
       RPC handles add-or-remove in one round-trip. Realtime filter
       uses thread_key so both kinds share a single subscription
       pattern. Client never needs to know the pg table name of the
       parent message.
       ================================================================ */

    async function getReactions(kind, messageIds) {
        if (!Array.isArray(messageIds) || !messageIds.length) return { ok: true, byId: {} };
        try {
            const { data, error } = await getSupabase()
                .from('message_reactions')
                .select('message_id, user_id, emoji')
                .eq('kind', kind)
                .in('message_id', messageIds);
            if (error) return { ok: false, error: error.message };
            /* Shape: { [msgId]: { [emoji]: [user_id, ...] } } — O(1)
               lookup in the bubble renderer + cheap "did I react?"
               check by user_id. */
            const byId = {};
            (data || []).forEach(r => {
                const m = byId[r.message_id] || (byId[r.message_id] = {});
                (m[r.emoji] || (m[r.emoji] = [])).push(r.user_id);
            });
            return { ok: true, byId };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function toggleReaction(kind, messageId, emoji) {
        try {
            const { data, error } = await getSupabase()
                .rpc('toggle_reaction', { p_kind: kind, p_msg_id: messageId, p_emoji: emoji });
            if (error) return { ok: false, error: error.message };
            return data || { ok: true };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    /** Subscribe to reaction changes in a specific thread (DM thread_id
        or group room_id). Fires for INSERT + DELETE with the new/old
        row so the caller can patch local chip state without a refetch. */
    function subscribeToReactions(threadKey, onChange) {
        const sb = getSupabase();
        let chan = null; let cleaned = false;
        (async () => {
            if (cleaned) return;
            const shortKey = (threadKey || '').slice(0, 8);
            chan = sb.channel('lp_reactions_' + shortKey)
                .on('postgres_changes',
                    { event: 'INSERT', schema: 'public', table: 'message_reactions', filter: 'thread_key=eq.' + threadKey },
                    (p) => { if (onChange) try { onChange({ kind: 'insert', row: p.new }); } catch (_) {} })
                .on('postgres_changes',
                    { event: 'DELETE', schema: 'public', table: 'message_reactions', filter: 'thread_key=eq.' + threadKey },
                    (p) => { if (onChange) try { onChange({ kind: 'delete', row: p.old }); } catch (_) {} })
                .subscribe();
        })();
        return function unsubscribe() {
            cleaned = true;
            if (chan) { try { sb.removeChannel(chan); } catch (_) {} chan = null; }
        };
    }

    window.LpSocial = {
        getFriends, sendFriendRequest, acceptFriendRequest,
        removeFriend, blockFriend, blockUser, unblockUser, listBlocked,
        getInbox, getUnreadCount, getThreadMessages, sendMessage, markThreadRead,
        getDmById, deleteDm,
        dmThreadId, subscribeToIncoming, subscribeToThread,
        /* Typing indicator (Realtime broadcast, thread-key partitioned) */
        sendTyping, subscribeToTyping,
        /* Per-thread mute (DM + group) */
        getMutes, muteThread, unmuteThread, isMuted,
        /* Group admin — kick member (owner only) */
        kickGroupChatMember,
        /* Group chat */
        getGroupChats, createGroupChat, inviteToGroupChat, leaveGroupChat,
        getGroupMembers, getGroupMessages, sendGroupMessage, markGroupRead,
        getGroupMessageById, deleteGroupMessage,
        subscribeToGroupRoom, subscribeToGroupMembers, getGroupUnreadCount,
        /* Attachments */
        uploadAttachment,
        /* Reactions */
        getReactions, toggleReaction, subscribeToReactions,
        clearCache: _clearCache
    };
})();

/*
  Lucky Please - Saved Groups
  Shared CRUD + UI widget. Requires /js/supabase-config.js loaded first.
*/

(function injectGroupsStyles() {
    if (document.getElementById('lp-groups-styles')) return;
    const s = document.createElement('style');
    s.id = 'lp-groups-styles';
    s.textContent = `
.lp-groups{display:flex;gap:6px;position:relative;flex-wrap:nowrap;align-items:center;font-family:'Noto Sans KR',sans-serif}
.lp-groups-btn{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border-radius:10px;border:1.5px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:rgba(255,255,255,.75);font-size:.72em;font-weight:700;cursor:pointer;transition:border-color .2s,background .2s,color .2s;font-family:inherit;white-space:nowrap}
.lp-groups-btn:hover{border-color:rgba(255,230,109,.5);background:rgba(255,230,109,.06);color:#fff}
.lp-groups-save-btn{color:rgba(0,255,136,.85);border-color:rgba(0,255,136,.22)}
.lp-groups-save-btn:hover{border-color:rgba(0,255,136,.6);background:rgba(0,255,136,.08);color:#fff}
.lp-groups-ico{font-size:.95em;line-height:1}
.lp-groups-chev{font-size:.65em;opacity:.6;margin-left:1px}
.lp-groups-txt{letter-spacing:.02em}
.lp-groups-menu{position:absolute;top:calc(100% + 6px);left:0;min-width:220px;max-width:300px;max-height:280px;overflow-y:auto;background:rgba(18,18,36,.98);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:5px;z-index:40;box-shadow:0 12px 32px rgba(0,0,0,.5)}
.lp-groups-menu[hidden]{display:none}
.lp-groups-item{display:flex;gap:3px;margin:2px 0}
.lp-groups-load-one{flex:1;display:flex;align-items:center;justify-content:space-between;padding:8px 11px;border-radius:8px;border:none;background:rgba(255,255,255,.03);color:#fff;font-size:.82em;cursor:pointer;transition:background .2s;font-family:inherit;text-align:left;gap:8px}
.lp-groups-load-one:hover{background:rgba(255,230,109,.1)}
.lp-groups-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp-groups-count{font-size:.72em;color:rgba(255,255,255,.4);font-family:'Orbitron',sans-serif;flex-shrink:0;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.05)}
.lp-groups-del{width:28px;height:28px;border-radius:8px;border:none;background:rgba(255,255,255,.03);color:rgba(255,255,255,.35);cursor:pointer;font-size:1.1em;line-height:1;transition:all .2s;flex-shrink:0;align-self:center}
.lp-groups-del:hover{background:rgba(255,51,102,.2);color:#FF6B8B}
.lp-groups-login,.lp-groups-empty,.lp-groups-err{display:block;padding:12px 14px;font-size:.78em;color:rgba(255,255,255,.5);text-align:center;letter-spacing:.02em}
.lp-groups-login{color:#FFE66D;text-decoration:none;font-weight:700;cursor:pointer;border-radius:8px;transition:background .2s}
.lp-groups-login:hover{background:rgba(255,230,109,.08);color:#fff}
.lp-groups-err{color:#FF6B8B}
.lp-groups-form{padding:6px 5px}
.lp-groups-form label{display:block;font-size:13px;font-weight:700;color:rgba(255,255,255,.75);margin:0 0 6px 2px}
.lp-groups-form div{display:flex;gap:6px}
.lp-groups-form input{flex:1;min-width:0;height:40px;border-radius:10px;border:1.5px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:600 16px/1 inherit;font-family:inherit;padding:0 10px;outline:none}
.lp-groups-form button{flex:none;height:40px;padding:0 14px;border:0;border-radius:10px;background:#ffc928;color:#4a2b00;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit}
.lp-groups-toast{position:absolute;top:-34px;left:50%;transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:rgba(0,255,136,.15);border:1px solid rgba(0,255,136,.35);color:#00FF88;font-size:.72em;font-weight:700;letter-spacing:.04em;white-space:nowrap;z-index:41;pointer-events:none}
.lp-groups-toast[hidden]{display:none}
@media(max-width:500px){
  .lp-groups-btn{padding:5px 9px;font-size:.68em}
  .lp-groups-menu{min-width:200px;max-width:92vw}
}
`;
    document.head.appendChild(s);
})();

async function lpListGroups() {
    const { data, error } = await getSupabase()
        .from('groups')
        .select('id, name, members, updated_at')
        .order('updated_at', { ascending: false });
    if (error) throw error;
    return data || [];
}

async function lpCreateGroup(name, members) {
    const user = await getUser();
    if (!user) throw new Error('Not logged in');
    const { data, error } = await getSupabase()
        .from('groups')
        .insert({ user_id: user.id, name, members })
        .select()
        .single();
    if (error) throw error;
    return data;
}

async function lpUpdateGroup(id, patch) {
    const { data, error } = await getSupabase()
        .from('groups')
        .update(patch)
        .eq('id', id)
        .select()
        .single();
    if (error) throw error;
    return data;
}

async function lpDeleteGroup(id) {
    const { error } = await getSupabase().from('groups').delete().eq('id', id);
    if (error) throw error;
}

function lpEscape(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* 이 기기에만 저장 — 로그인 없이도 명단을 저장한다(2026-12-23). 게임끼리 같이 쓴다. 로그인하면 계정 쪽과 함께 보인다.
   옛 카레이싱·브롤런의 '저장된 리스트'는 처음 한 번 옮겨 온다(원본은 그대로 둔다) */
const LP_LOCAL_GROUPS = 'lp_groups_local', LP_LOCAL_MAX = 20;
function lpLocalGroups() {
    let a = null;
    try { a = JSON.parse(localStorage.getItem(LP_LOCAL_GROUPS) || 'null'); } catch (_) {}
    if (Array.isArray(a)) return a.filter(g => g && g.id && Array.isArray(g.members));
    a = [];
    ['gloryCarRacingListsV1', 'gloryRacingListsV2'].forEach(k => {
        try { (JSON.parse(localStorage.getItem(k) || '[]') || []).forEach((g, i) => { const m = g && (g.players || g.names); if (Array.isArray(m)) a.push({ id: 'L' + k.length + i, name: String(g.name || '?').slice(0, 40), members: m.map(String).filter(Boolean) }); }); } catch (_) {}
    });
    if (a.length) lpLocalSave(a);
    return a;
}
function lpLocalSave(a) { try { localStorage.setItem(LP_LOCAL_GROUPS, JSON.stringify(a.slice(0, LP_LOCAL_MAX))); return true; } catch (_) { return false; } }
/* 어느 게임에서 저장한 그룹이든 이름만 뽑는다 — ['이름'] · [{name,…}] · [{players:[…],results:[…]}] */
function lpGroupNames(m) {
    const out = [];
    (Array.isArray(m) ? m : [m]).forEach(x => {
        if (typeof x === 'string') out.push(x);
        else if (x && Array.isArray(x.players)) x.players.forEach(n => out.push(String(n && n.name || n || '')));
        else if (x && x.name) out.push(String(x.name));
    });
    return out.map(s => s.trim()).filter(Boolean);
}

/*
  mountGroupsWidget({ container, getMembers, setMembers, labels })
    want        - 'names' 이면 setMembers 가 늘 이름 배열을 받는다 · 'pairs' 이면 [{players,results}]
    container   - DOM element to render inside (required)
    getMembers  - () => any[]  current member payload to save (required)
    setMembers  - (members) => void  load saved payload into the game (required)
    labels      - optional i18n overrides
*/
function mountGroupsWidget(opts) {
    const L = Object.assign({
        load: 'Groups',
        save: 'Save',
        empty: 'No saved groups yet.',
        loginCTA: '🔐 Sign in to save groups',
        prompt: 'Name this group:',
        confirmDelete: 'Delete this group?',
        noMembers: 'Add members first.',
        saved: 'Saved ✓',
    }, opts.labels || {});

    const box = opts.container;
    box.classList.add('lp-groups');
    box.innerHTML = `
      <button type="button" class="lp-groups-btn lp-groups-load-btn">
        <span class="lp-groups-ico">📁</span>
        <span class="lp-groups-txt" data-role="load-label">${lpEscape(L.load)}</span>
        <span class="lp-groups-chev">▾</span>
      </button>
      <button type="button" class="lp-groups-btn lp-groups-save-btn">
        <span class="lp-groups-ico">💾</span>
        <span class="lp-groups-txt" data-role="save-label">${lpEscape(L.save)}</span>
      </button>
      <div class="lp-groups-menu" data-role="menu" hidden></div>
      <div class="lp-groups-toast" data-role="toast" hidden></div>
    `;
    const loadBtn = box.querySelector('.lp-groups-load-btn');
    const saveBtn = box.querySelector('.lp-groups-save-btn');
    const menuEl  = box.querySelector('[data-role="menu"]');
    const toastEl = box.querySelector('[data-role="toast"]');
    let currentLabels = L;

    function toast(text) {
        toastEl.textContent = text;
        toastEl.hidden = false;
        clearTimeout(toast._t);
        toast._t = setTimeout(() => { toastEl.hidden = true; }, 1800);
    }

    function returnUrl() {
        return encodeURIComponent(location.pathname + location.search);
    }

    const getUserSafe = async () => { try { return await getUser(); } catch (_) { return null; } };
    async function refreshMenu() {
        if (naming) return;
        const user = await getUserSafe();
        const login = user ? '' : `<a class="lp-groups-login" href="/auth/?return=${returnUrl()}">${lpEscape(currentLabels.loginCTA)}</a>`;
        try {
            const groups = (user ? await lpListGroups() : []).concat(lpLocalGroups());
            if (naming) return;
            if (!groups.length) {
                menuEl.innerHTML = `<div class="lp-groups-empty">${lpEscape(currentLabels.empty)}</div>` + login;
                return;
            }
            menuEl.innerHTML = groups.map(g => {
                const count = lpGroupNames(g.members).length;
                return `
                  <div class="lp-groups-item">
                    <button type="button" class="lp-groups-load-one" data-id="${g.id}">
                      <span class="lp-groups-name">${lpEscape(g.name)}</span>
                      <span class="lp-groups-count">${count}</span>
                    </button>
                    <button type="button" class="lp-groups-del" data-id="${g.id}" aria-label="Delete">×</button>
                  </div>`;
            }).join('') + login;
            menuEl.querySelectorAll('.lp-groups-load-one').forEach(el => el.addEventListener('click', () => {
                const g = groups.find(x => x.id === el.dataset.id);
                if (!g) return;
                let m = g.members || [];
                const pairs = !!(m[0] && Array.isArray(m[0].players));
                if (opts.want === 'names' || (pairs && opts.want !== 'pairs')) m = lpGroupNames(m);
                else if (opts.want === 'pairs' && !pairs) m = [{ players: lpGroupNames(m), results: [] }];
                try { opts.setMembers(m); } catch (e) { console.error(e); }
                closeMenu();
            }));
            menuEl.querySelectorAll('.lp-groups-del').forEach(el => el.addEventListener('click', async (ev) => {
                ev.stopPropagation();
                if (!confirm(currentLabels.confirmDelete)) return;
                const local = lpLocalGroups();
                if (local.some(g => g.id === el.dataset.id)) { lpLocalSave(local.filter(g => g.id !== el.dataset.id)); refreshMenu(); return; }
                try { await lpDeleteGroup(el.dataset.id); refreshMenu(); }
                catch (e) { alert(e.message || String(e)); }
            }));
        } catch (e) {
            menuEl.innerHTML = `<div class="lp-groups-err">${lpEscape(e.message || String(e))}</div>`;
        }
    }

    let naming = false;
    function openMenu() { menuEl.hidden = false; refreshMenu(); }
    function closeMenu() { menuEl.hidden = true; naming = false; }

    loadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (menuEl.hidden || naming) { naming = false; openMenu(); } else closeMenu();
    });
    document.addEventListener('click', (e) => { if (!box.contains(e.target)) closeMenu(); });

    /* 저장 — 브라우저 창(prompt) 대신 메뉴 안에서 이름을 적는다. 로그인 전이면 이 기기에 저장 */
    saveBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (naming) { closeMenu(); return; }
        let members;
        try { members = opts.getMembers(); } catch (e) { console.error(e); return; }
        if (!members || !members.length) { toast(currentLabels.noMembers); return; }
        naming = true;
        const nm = lpGroupNames(members);
        menuEl.innerHTML = `<form class="lp-groups-form"><label>${lpEscape(currentLabels.prompt)}</label><div><input type="text" maxlength="40" enterkeyhint="done" autocomplete="off"><button type="submit">${lpEscape(currentLabels.save)}</button></div></form>`;
        menuEl.hidden = false;
        const form = menuEl.firstChild, inp = form.querySelector('input');
        inp.value = nm.length ? (nm[0] + (nm.length > 1 ? ' +' + (nm.length - 1) : '')).slice(0, 40) : '';
        inp.focus(); inp.select();
        form.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const name = inp.value.trim().slice(0, 40);
            if (!name) { inp.focus(); return; }
            form.querySelector('button').disabled = true;
            const user = await getUserSafe();
            try {
                if (user) await lpCreateGroup(name, members);
                else if (!lpLocalSave([{ id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, members }].concat(lpLocalGroups()))) throw new Error('storage');
                closeMenu(); toast(currentLabels.saved);
            } catch (err) { form.querySelector('button').disabled = false; alert(err.message || String(err)); }
        });
    });

    onAuthChange(() => { if (!menuEl.hidden) refreshMenu(); });

    return {
        refresh: refreshMenu,
        setLabels(next) {
            currentLabels = Object.assign({}, L, next || {});
            box.querySelector('[data-role="load-label"]').textContent = currentLabels.load;
            box.querySelector('[data-role="save-label"]').textContent = currentLabels.save;
            if (!menuEl.hidden) refreshMenu();
        },
    };
}

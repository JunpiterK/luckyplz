/* 그룹 미스터리 — shell: 수첩(사진·증거 / 사람 / 말) — 바텀시트 85%. DESIGN §5.
   - 말 탭: 핀·토비·용의자 말 카드(글 두 줄 이하) + [그 자리로] + 사진 쟁반. 쟁반의 사진을 말 카드 위로 끌어다 놓으면(탭으로도 된다)
     '대질' 창이 열리고, 보이는지 아닌지는 **플레이어가** 적는다(○✕ 같은 판정 응답이 없다 — 비교가 오라클이 되지 않게).
   - 대질 판단은 notes['claim:<사람>'] = 'seen'|'unseen' 에 둔다. 사람 탭의 ○✕? 는 notes['<사람>'] = 'o'|'x'|'?' (rules.stuckList 가 'o' 를 읽는다). */
(function () {
  'use strict';
  var MYS = window.MYS; if (!MYS || !MYS.__core) return;
  var Sh = MYS.shell = MYS.shell || {};
  var S = MYS.state, U = null, el = MYS.ui.el;
  function t(k, v) { return MYS.i18n.t(k, v); }
  function C() { return MYS.data.case; }

  var root = null, panel = null, body = null, tabs = {}, titleEl = null, tabNow = 'photo', open = false;
  var newCount = 0, picked = null, cmpEl = null, drag = null, prevFocus = null;

  /* ───── 도우미 ───── */
  function cast() { return C().cast; }
  function slotOfPerson(pid) { return S.round && S.round.slotOf ? S.round.slotOf[pid] : null; }
  function slotDef(sid) { var r = null; C().slots.forEach(function (s) { if (s.id === sid) r = s; }); return r; }
  function sightPhotos() { return (S.photos || []).filter(function (p) { return p.kind === 'sight'; }); }
  function mark(pid) { return (S.notes || {})[pid] || ''; }
  function claim(pid) { return (S.notes || {})['claim:' + pid] || ''; }

  function section(title) { return el('h3', { class: 'mys-s-h3', text: title }); }

  /* ───── 사진·증거 탭 ───── */
  function evThumb(c) {
    var d = el('span', { class: 'mys-s-thumb ev' });
    var def = null; (C().evidence || []).forEach(function (e) { if (c.id === e.id || c.id.indexOf(e.id + '.') === 0) def = e; });
    var rec = null;
    if (def && def.asset) rec = def.asset;
    else if (def && def.hide) { var h = null; C().hides.forEach(function (x) { if (x.id === def.hide) h = x; }); if (h) rec = (c.id === h.ev.on ? h.still.on : h.still.off); }
    if (rec && MYS.assets.rec(rec)) {
      d.style.backgroundImage = 'url("' + MYS.assets.url(rec) + '")';
    } else d.appendChild(U.svg('eye', 26));
    return d;
  }
  function renderPhotos() {
    var wrap = el('div', { class: 'mys-s-pane' });
    var ph = S.photos || [], cs = S.cards || [];
    if (!ph.length && !cs.length) { wrap.appendChild(el('p', { class: 'mys-s-empty', text: t('s.nb.empty') })); return wrap; }
    if (ph.length) {
      wrap.appendChild(section(t('s.nb.photos')));
      var g = el('div', { class: 'mys-s-grid' });
      ph.forEach(function (p) {
        var tx = U.stampText(p);
        var c = el('div', { class: 'mys-s-card', 'data-id': p.id, tabindex: '0' }, [U.thumbEl(p), el('b', { text: tx.name }), el('span', { text: tx.line })]);
        MYS.dev.reg('card.' + p.id, c);
        g.appendChild(c);
      });
      wrap.appendChild(g);
    }
    if (cs.length) {
      wrap.appendChild(section(t('s.nb.clues')));
      var g2 = el('div', { class: 'mys-s-grid' });
      cs.slice().sort(function (a, b) { return (a.at || 0) - (b.at || 0); }).forEach(function (cd) {
        var tx = U.cardText(cd);
        var c = el('button', { type: 'button', class: 'mys-s-card', 'data-id': cd.id }, [evThumb(cd), el('b', { text: tx.name }), el('span', { text: tx.line })]);
        c.addEventListener('click', function () {
          var V = MYS.views;
          if (V && V.closeup && V.closeup.open && /^ev\.(shards|wet|scope|chest)/.test(cd.id)) { close(); V.closeup.open(cd.id); }
        });
        MYS.dev.reg('card.' + cd.id, c);
        g2.appendChild(c);
      });
      wrap.appendChild(g2);
    }
    return wrap;
  }

  /* ───── 사람 탭 ───── */
  var MARKS = [['o', '○'], ['x', '✕'], ['?', '?']];
  function renderPeople() {
    var wrap = el('div', { class: 'mys-s-pane' });
    var hs = cast().map(function (c) { return c.h; }), lo = Math.min.apply(null, hs) - 0.15, hi = Math.max.apply(null, hs) + 0.05;
    cast().forEach(function (c) {
      var row = el('div', { class: 'mys-s-prow', 'data-p': c.id });
      var info = el('div', { class: 'mys-s-pinfo' }, [
        el('b', { text: t('name.' + c.id) }),
        el('span', { class: 'ht', text: t('s.nb.height', { h: c.h.toFixed(2) }) }),
        el('span', { class: 'bar' }, [el('i', { style: { width: Math.round(100 * (c.h - lo) / (hi - lo)) + '%' } })])
      ]);
      var cl = claim(c.id);
      if (cl) info.appendChild(el('span', { class: 'cl ' + cl, text: t(cl === 'seen' ? 's.nb.claimSeen' : 's.nb.claimUnseen') }));
      var mk = el('div', { class: 'mys-s-marks', role: 'group', 'aria-label': t('name.' + c.id) });
      MARKS.forEach(function (m) {
        var b = el('button', { type: 'button', class: 'mys-s-mk' + (mark(c.id) === m[0] ? ' on' : ''), 'aria-pressed': mark(c.id) === m[0] ? 'true' : 'false',
          'aria-label': t('name.' + c.id) + ': ' + t('s.nb.mark.' + (m[0] === '?' ? 'q' : m[0])), text: m[1] });
        b.addEventListener('click', function () { MYS.state.setNote(c.id, mark(c.id) === m[0] ? null : m[0]); });
        MYS.dev.reg('mark.' + c.id + '.' + (m[0] === '?' ? 'q' : m[0]), b);
        mk.appendChild(b);
      });
      row.appendChild(U.face(c.id, 56)); row.appendChild(info); row.appendChild(mk);
      wrap.appendChild(row);
    });
    return wrap;
  }

  /* ───── 말 탭 ───── */
  function goBtn(pid) {
    var b = el('button', { type: 'button', class: 'mys-s-go-btn', 'aria-label': t('s.nb.go') + ' · ' + t('name.' + pid) }, [U.svg('point', 20), el('span', { text: t('s.nb.go') })]);
    b.addEventListener('click', function () { goTalk(pid); });
    MYS.dev.reg('talk.' + pid + '.go', b);
    return b;
  }
  function renderTalk() {
    var wrap = el('div', { class: 'mys-s-pane' });
    /* 핀 */
    var pin = C().pin || { open: [] };
    var fin = el('div', { class: 'mys-s-talk fin' }, [U.face('finn', 44), el('div', { class: 'bd' }, [el('b', { text: t('s.nb.finn') }), el('p', { text: t(pin.open[0]) })])]);
    wrap.appendChild(fin);
    /* 토비 */
    var toby = el('div', { class: 'mys-s-talk' }, [U.face('toby', 44), el('div', { class: 'bd' }, [el('b', { text: t('s.nb.toby') }), el('p', { text: t('toby.say') }), goBtn('toby')])]);
    wrap.appendChild(toby);
    /* 용의자(자리 순서가 아니라 고정 순서 — 자리 순서가 말의 순서로 새지 않게 cast 순) */
    cast().forEach(function (c) {
      var sid = slotOfPerson(c.id); if (!sid) return;
      var cl = claim(c.id);
      var claimEl = el('div', { class: 'mys-s-claim', 'data-p': c.id, tabindex: '0', role: 'group', 'aria-label': t('s.cmp.claim', { name: t('name.' + c.id) }) }, [
        el('p', { text: MYS.i18n.say(c.id, sid) }),
        cl ? el('span', { class: 'cl ' + cl, text: t(cl === 'seen' ? 's.nb.claimSeen' : 's.nb.claimUnseen') }) : null
      ]);
      claimEl.addEventListener('click', function () { if (picked) openCompare(picked, c.id); else if (sightPhotos().length) Sh.toast('s.nb.trayPick'); });
      MYS.dev.reg('claim.' + c.id, claimEl);
      var card = el('div', { class: 'mys-s-talk' + (S.seenTalk && S.seenTalk[c.id] ? ' seen' : ''), 'data-p': c.id }, [
        U.face(c.id, 44),
        el('div', { class: 'bd' }, [el('b', { text: t('name.' + c.id) }), claimEl, goBtn(c.id), el('p', { class: 'l2', text: t('line2.' + c.id) })])
      ]);
      wrap.appendChild(card);
    });
    return wrap;
  }
  /* 사진 쟁반: 말 탭 아래에 붙는 내 말 사진들 */
  function renderTray() {
    var ph = sightPhotos();
    var tray = el('div', { class: 'mys-s-tray' });
    if (!ph.length) { tray.appendChild(el('p', { class: 'mys-s-traytx', text: t('s.nb.trayNone') })); return tray; }
    tray.appendChild(el('p', { class: 'mys-s-traytx', text: t('s.nb.tray') }));
    var row = el('div', { class: 'mys-s-trayrow' });
    ph.forEach(function (p) {
      var tx = U.stampText(p);
      var it = el('div', { class: 'mys-s-ti' + (picked === p.id ? ' on' : ''), 'data-id': p.id, tabindex: '0', role: 'button', 'aria-pressed': picked === p.id ? 'true' : 'false', 'aria-label': tx.name + ' ' + tx.line }, [U.thumbEl(p), el('span', { text: tx.name })]);
      it.addEventListener('pointerdown', function (e) { dragStart(e, p, it); });
      it.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickPhoto(p.id); } });
      MYS.dev.reg('tray.' + p.id, it);
      row.appendChild(it);
    });
    tray.appendChild(row);
    return tray;
  }
  function pickPhoto(id) { picked = picked === id ? null : id; render(); }

  /* ───── 끌어다 놓기 ───── */
  function dragStart(e, p, node) {
    if (e.button != null && e.button > 0) return;
    drag = { id: p.id, x: e.clientX, y: e.clientY, pid: e.pointerId, node: node, on: false, ghost: null, over: null, mouse: e.pointerType === 'mouse', moved: false, hold: 0 };
    drag.hold = setTimeout(function () { if (drag && !drag.on) begin(); }, 280);
    node.setPointerCapture && (function () { try { node.setPointerCapture(e.pointerId); } catch (x) {} })();
    node.addEventListener('pointermove', dragMove); node.addEventListener('pointerup', dragEnd); node.addEventListener('pointercancel', dragCancel);
  }
  function begin() {
    if (!drag) return;
    drag.on = true;
    var tx = null; (S.photos || []).forEach(function (p) { if (p.id === drag.id) tx = p; });
    var gh = el('div', { class: 'mys-s-ghost' }, [U.thumbEl(tx)]);
    MYS.ui.layer('modal').appendChild(gh); drag.ghost = gh;
    panel.classList.add('dragging');
    place(drag.x, drag.y);
  }
  function place(x, y) {
    if (!drag || !drag.ghost) return;
    var r = MYS.ui.root().getBoundingClientRect();
    drag.ghost.style.left = (x - r.left) + 'px'; drag.ghost.style.top = (y - r.top) + 'px';
    var node = document.elementFromPoint(x, y), c = node && node.closest ? node.closest('.mys-s-claim') : null;
    if (drag.over && drag.over !== c) drag.over.classList.remove('hot');
    drag.over = c; if (c) c.classList.add('hot');
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (drag.mouse ? (Math.abs(dx) + Math.abs(dy) > 6) : (dy < -10 && Math.abs(dy) > Math.abs(dx))) begin(); else return;
    }
    e.preventDefault(); place(e.clientX, e.clientY);
  }
  function dragEnd(e) {
    if (!drag) return;
    var d = drag, over = d.over; var wasOn = d.on;
    cleanupDrag();
    if (wasOn) { if (over) { var pid = over.getAttribute('data-p'); over.classList.remove('hot'); openCompare(d.id, pid); } }
    else pickPhoto(d.id);   /* 짧게 톡 = 사진 고르기 */
  }
  function dragCancel() { cleanupDrag(); }
  function cleanupDrag() {
    if (!drag) return;
    clearTimeout(drag.hold);
    var n = drag.node; n.removeEventListener('pointermove', dragMove); n.removeEventListener('pointerup', dragEnd); n.removeEventListener('pointercancel', dragCancel);
    if (drag.ghost) drag.ghost.remove();
    if (drag.over) drag.over.classList.remove('hot');
    if (panel) panel.classList.remove('dragging');
    drag = null;
  }

  /* ───── 대질 창 ───── */
  function openCompare(photoId, pid) {
    var p = null; (S.photos || []).forEach(function (x) { if (x.id === photoId) p = x; });
    if (!p || p.kind !== 'sight') { Sh.toast('s.cmp.needSight'); return; }
    closeCompare();
    var tx = U.stampText(p), sid = slotOfPerson(pid);
    var note = p.slot !== sid ? el('p', { class: 'note', text: t('s.cmp.other') }) : null;
    var set = function (m) { MYS.state.setNote('claim:' + pid, m); closeCompare(); picked = null; if (open) render(); };
    var bS = el('button', { type: 'button', class: 'mys-c-btn lamp', text: t('s.cmp.seen') }); bS.addEventListener('click', function () { set('seen'); });
    var bU = el('button', { type: 'button', class: 'mys-c-btn', text: t('s.cmp.unseen') }); bU.addEventListener('click', function () { set('unseen'); });
    var bQ = el('button', { type: 'button', class: 'mys-c-btn ghost', text: t('s.cmp.skip') }); bQ.addEventListener('click', function () { set(null); });
    var x = U.iconBtn('mys-s-ib mys-s-x', 'x', t('s.nb.close')); x.addEventListener('click', closeCompare);
    cmpEl = el('div', { class: 'mys-s-cmp mys-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('s.cmp.title') }, [
      el('div', { class: 'mys-s-dim' }),
      el('div', { class: 'mys-s-cmpc' }, [
        el('div', { class: 'hd' }, [el('b', { text: t('s.cmp.title') }), x]),
        el('div', { class: 'row' }, [
          el('figure', { class: 'ph' }, [U.thumbEl(p, 'big'), el('figcaption', { text: tx.name + ' · ' + tx.line })]),
          el('div', { class: 'cl' }, [U.face(pid, 40), el('p', { text: MYS.i18n.say(pid, sid) })])
        ]),
        note, el('p', { class: 'q', text: t('s.cmp.q') }),
        el('div', { class: 'btns' }, [bS, bU, bQ])
      ])
    ]);
    cmpEl.querySelector('.mys-s-dim').addEventListener('click', closeCompare);
    MYS.ui.layer('modal').appendChild(cmpEl);
    MYS.dev.reg('cmp.seen', bS); MYS.dev.reg('cmp.unseen', bU); MYS.dev.reg('cmp.skip', bQ);
    bS.focus && bS.focus();
  }
  function closeCompare() { if (cmpEl) { cmpEl.remove(); cmpEl = null; } }

  /* ───── 그 자리로 ───── */
  function goTalk(pid) {
    var cd = C(), spot, sid = null, eye = null;
    if (pid === 'toby') { spot = cd.witness.spot; eye = 'toby'; }
    else {
      sid = slotOfPerson(pid); var sd = sid && slotDef(sid); if (!sd) return;
      spot = sd.spot;
      if (U.isFirst()) eye = pid;   /* 눈 미리 선택은 첫 판에만 — 이후엔 눈 고르는 것이 일이다(원칙 11) */
    }
    MYS.state.set('seenTalk.' + pid, true);
    close();
    var o = { view: 'pano', spot: spot, glide: true, from: 'talk', target: pid === 'toby' ? 'toby' : sid };
    if (eye) o.eye = eye;
    MYS.bus.emit('view:go', o);
  }

  /* ───── 시트 뼈대 ───── */
  var TABS = ['photo', 'people', 'talk'];
  function build() {
    var host = MYS.ui.layer('sheet');
    titleEl = el('b', { class: 'ti', text: t('s.nb.title') });
    var x = U.iconBtn('mys-s-ib mys-s-x', 'x', t('s.nb.close')); x.addEventListener('click', close);
    var nav = el('div', { class: 'mys-s-tabs', role: 'tablist' });
    TABS.forEach(function (k) {
      var b = el('button', { type: 'button', role: 'tab', class: 'mys-s-tab', 'data-tab': k, text: t('s.nb.tab.' + k) });
      b.addEventListener('click', function () { setTab(k); });
      tabs[k] = b; nav.appendChild(b); MYS.dev.reg('tab.' + k, b);
    });
    body = el('div', { class: 'mys-s-nbbody' });
    var foot = el('div', { class: 'mys-s-nbfoot' });
    panel = el('section', { class: 'mys-s-nbp', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('s.nb.title') }, [
      el('div', { class: 'mys-s-grab' }), el('div', { class: 'mys-s-nbhd' }, [titleEl, x]), nav, body, foot]);
    var dim = el('div', { class: 'mys-s-dim' }); dim.addEventListener('click', close);
    root = el('div', { class: 'mys-s-nb mys-sheet', hidden: true }, [dim, panel]);
    host.appendChild(root);
    panel._foot = foot;
    /* 아래로 끌어 닫기 */
    var gy = null;
    panel.querySelector('.mys-s-grab').addEventListener('pointerdown', function (e) { gy = e.clientY; try { e.target.setPointerCapture(e.pointerId); } catch (x2) {} });
    panel.querySelector('.mys-s-grab').addEventListener('pointerup', function (e) { if (gy != null && e.clientY - gy > 40) close(); gy = null; });
    /* Esc 는 40-hud.js 의 Sh.esc 가 위에서부터 하나씩 닫는다 — 여기서 따로 듣지 않는다(같은 키로 두 겹이 한꺼번에 닫혔다) */
  }
  function setTab(k) {
    tabNow = k;
    TABS.forEach(function (n) { tabs[n].classList.toggle('on', n === k); tabs[n].setAttribute('aria-selected', n === k ? 'true' : 'false'); });
    render();
    body.scrollTop = 0;
  }
  function render() {
    if (!body) return;
    var keep = body.scrollTop;
    body.textContent = ''; var foot = panel._foot; foot.textContent = '';
    var pane = tabNow === 'people' ? renderPeople() : tabNow === 'talk' ? renderTalk() : renderPhotos();
    body.appendChild(pane);
    if (tabNow === 'talk') foot.appendChild(renderTray());
    foot.hidden = tabNow !== 'talk';
    body.scrollTop = keep;
    TABS.forEach(function (n) {
      var c = n === 'photo' ? (S.photos.length + S.cards.length) : 0;
      tabs[n].textContent = t('s.nb.tab.' + n) + (n === 'photo' && c ? ' ' + c : '');
    });
  }
  function openNb(k) {
    if (k && TABS.indexOf(k) >= 0) tabNow = k;
    if (S.phase !== 'investigate' && S.phase !== 'accuse') return;
    var was = document.activeElement;
    open = true; newCount = 0; refreshBadge();
    root.hidden = false; root.classList.add('on');
    setTab(tabNow);
    /* 키보드 사용자가 수첩 뒤 화면에서 헤매지 않게 초점을 시트 안으로 옮기고, 닫으면 열었던 단추로 돌려 준다 */
    if (was && was !== document.body && !root.contains(was)) prevFocus = was;
    try { tabs[tabNow].focus({ preventScroll: true }); } catch (e) {}
    MYS.bus.emit('notebook:open', { tab: tabNow });
  }
  function close() {
    if (!open) return;
    open = false; picked = null; closeCompare(); cleanupDrag();
    root.classList.remove('on'); root.hidden = true;
    var pf = prevFocus; prevFocus = null;
    if (pf && pf.isConnected && (!document.activeElement || document.activeElement === document.body || root.contains(document.activeElement))) { try { pf.focus({ preventScroll: true }); } catch (e) {} }
    MYS.bus.emit('notebook:close', {});
  }
  /* Esc: 대질 창이 떠 있으면 그것만, 아니면 수첩을 닫는다. 처리했으면 true */
  function escNb() { if (!open) return false; if (cmpEl) closeCompare(); else close(); return true; }
  function refreshBadge() {
    var b = Sh.hud && Sh.hud.ui && Sh.hud.ui().badge; if (!b) return;
    b.hidden = !newCount; b.textContent = newCount > 9 ? '9+' : String(newCount);
  }

  Sh.notebook = {
    open: openNb, close: close, tab: function () { return tabNow; },
    isOpen: function () { return open; }, esc: escNb,
    cards: function () { return (S.cards || []).slice(); },
    goTalk: goTalk, refreshBadge: refreshBadge
  };

  function wire() {
    U = Sh.u; build();
    var B = MYS.bus;
    function added() { if (open) render(); else { newCount++; refreshBadge(); } }
    B.on('photo:added', added);
    B.on('card:added', added);
    B.on('note:set', function () { if (open) render(); });
    B.on('lang', function () { if (open) render(); });
    B.on('phase', function (p) { if (p.phase !== 'investigate' && p.phase !== 'accuse') close(); if (p.phase === 'entry') { newCount = 0; tabNow = 'photo'; refreshBadge(); } });
    /* 판마다 수첩은 사진·증거 탭에서 시작한다(S2). 한 판 안에서는 마지막에 본 탭을 기억한다 */
    B.on('round:ready', function () { newCount = 0; picked = null; tabNow = 'photo'; refreshBadge(); });
    /* 증거 발견: 코어가 카드로 바꿔 주지만, 안 바꿔 주는 경우를 대비해 여기서도 같은 카드를 만든다 — addCard 는 id 중복을 막는다 */
    B.on('evidence:found', function (p) {
      if (!p || !p.id) return;
      var id = p.id;
      if (p.hide) { (C().hides || []).forEach(function (h) { if ((h.ev.on.indexOf(id) === 0 || h.ev.off.indexOf(id) === 0) && (id === 'ev.' + h.id)) id = h.ev[p.hide === 'on' ? 'on' : 'off']; }); }
      setTimeout(function () { MYS.state.addCard({ id: id }); }, 30);
    });
  }
  (Sh._inits = Sh._inits || []).push(wire);
  MYS.mods.add('shell.notebook');
})();

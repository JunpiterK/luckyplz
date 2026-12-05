"""Blocking and unblocking in the REAL browser client (messenger sheet and /messages/).

    python scripts/test-blocks.py          (needs Python Playwright + Edge/Chromium; no network)

Re-uses the PostgREST emulator of scripts/test-hidden-reads.py (real supabase-js, real lpSocial / lpMessengerBar /
/messages/, Realtime stubbed, every other host aborted) and adds a stateful friendship list plus the block RPCs.
Two worlds:
  * migrated      supabase/migrations/2026-12-06-friend-blocks.sql is installed (block_user / unblock_user /
                  list_my_blocks exist, dm_inbox already drops the blocked pair)
  * pre-migration the RPCs answer PGRST202; the client falls back to the direct upsert / delete / read, and
                  hides the blocked person from the inbox itself
Server behaviour (what a blocked person can and cannot do) is tested against a real database in
supabase/tests/friend-blocks.sql; this file only proves the client side of the flow.
"""
import importlib.util
import json
import re
import unittest
from pathlib import Path

from playwright.sync_api import expect

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('hidden_reads', HERE / 'test-hidden-reads.py')
hr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hr)
A, B, C = hr.A, hr.B, hr.C
BLOCK_MENU = '#lpMessengerMoreMenu button:has-text("Block")'


class BlockFixture(hr.Fixture):
    def __init__(self, browser, migrated=True, **kw):
        self.migrated = migrated
        self.blocked = {}              # other id -> blocked_by (always A in these tests)
        self.removed = set()           # friendships deleted by an unblock
        self.fail_block = False
        super().__init__(browser, **kw)

    def pair(self, other):
        return (A, other) if A < other else (other, A)

    def friendship_rows(self):
        rows = []
        for other in (B, C):
            if other in self.removed:
                continue
            a, b = self.pair(other)
            if other in self.blocked:
                rows.append(dict(user_a=a, user_b=b, requester_id=A, status='blocked', blocked_by=A, created_at=hr.iso(-9999), accepted_at=None))
            else:
                rows.append(dict(user_a=a, user_b=b, requester_id=A, status='accepted', blocked_by=None, created_at=hr.iso(-9999), accepted_at=hr.iso(-9999)))
        return rows

    @staticmethod
    def other_of(row_or_ids):
        ids = [i for i in row_or_ids if i != A]
        return ids[0] if ids else None

    def emulate(self, e):
        n, m, q, b = e['name'], e['method'], e['q'], e['body']
        if n == 'friendships' and m == 'GET':
            return 200, self.friendship_rows()
        if n == 'friendships' and m == 'POST':           # upsert (pre-migration block)
            row = b[0] if isinstance(b, list) else b
            other = self.other_of([row['user_a'], row['user_b']])
            if row.get('status') != 'blocked' or row.get('blocked_by') != A:
                return 403, {'code': '42501', 'message': 'invalid_friendship_transition'}
            self.blocked[other] = A
            self.removed.discard(other)
            return 201, None
        if n == 'friendships' and m == 'DELETE':
            ids = re.findall(r'[0-9a-f-]{36}', q.get('user_a', '') + q.get('user_b', ''))
            other = self.other_of(ids)
            if q.get('status') != 'eq.blocked' or q.get('blocked_by') != 'eq.' + A:
                return 403, {'code': '42501', 'message': 'fixture: delete must be limited to my own block'}
            if self.blocked.get(other) == A:
                del self.blocked[other]
                self.removed.add(other)
            return 204, None
        if n == 'rpc/block_user':
            if not self.migrated:
                return 404, {'code': 'PGRST202', 'message': 'Could not find the function public.block_user(p_target) in the schema cache'}
            if self.fail_block:
                return 500, {'code': 'XX000', 'message': 'boom'}
            self.blocked[b['p_target']] = A
            return 200, {'ok': True}
        if n == 'rpc/unblock_user':
            if not self.migrated:
                return 404, {'code': 'PGRST202', 'message': 'Could not find the function public.unblock_user(p_target) in the schema cache'}
            removed = self.blocked.pop(b['p_target'], None) is not None
            if removed:
                self.removed.add(b['p_target'])
            return 200, {'ok': True, 'removed': removed}
        if n == 'rpc/list_my_blocks':
            if not self.migrated:
                return 404, {'code': 'PGRST202', 'message': 'Could not find the function public.list_my_blocks without parameters in the schema cache'}
            pool = {B: ('Nova Moon', 'NovaMoon#100002'), C: ('Harbor Owl', 'HarborOwl#100003')}
            return 200, [dict(user_id=o, nickname=pool[o][0], battle_tag=pool[o][1], avatar_url=None, blocked_at=hr.iso(-5)) for o in self.blocked]
        if n == 'rpc/dm_inbox' and self.migrated and B in self.blocked:
            return 200, []                                 # the server drops a blocked pair from the inbox
        return super().emulate(e)

    def block_calls(self):
        """Writes only (block / unblock); reading the blocked list is not a change."""
        return [c['name'] for c in self.log if c['name'] in ('rpc/block_user', 'rpc/unblock_user')
                or (c['name'] == 'friendships' and c['method'] in ('POST', 'DELETE'))]


class Base(hr.Base):
    def bfx(self, **kw):
        f = BlockFixture(self.browser, **kw)
        self.addCleanup(f.close)
        return f

    def open_sheet(self, f):
        self.boot_panel(f)
        f.page.locator('#lpMessengerLauncher').click()
        f.page.wait_for_function("document.querySelector('#lpMessengerSheet').open")

    def friends_tab(self, f):
        f.page.locator('#lpMessengerSheet .lp-m-filter[data-lp-tab="friends"]').click()
        expect(f.page.locator('#lpMessengerSheet .lp-m-person[data-thread-key="%s"]' % B)).to_have_count(1)

    def no_overflow(self, f, selector):
        box = f.page.evaluate("""s=>{const r=document.querySelector(s).getBoundingClientRect();
            return {l:r.left,r:r.right,t:r.top,b:r.bottom,w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth}}""", selector)
        self.assertGreaterEqual(box['l'], 0, box)
        self.assertLessEqual(box['r'], box['w'], box)
        self.assertLessEqual(box['sw'], box['w'], 'horizontal page scroll: %s' % box)


class MessengerBlocks(Base):
    def flow(self, migrated):
        f = self.bfx(migrated=migrated, size=(360, 740))
        self.open_sheet(f)
        page = f.page
        page.evaluate("LpMessengerPanel.openChat(%s)" % json.dumps(B))
        expect(page.locator('.lp-m-bubble')).to_have_count(2)

        # the header menu holds Report and Block, keyboard reachable
        page.locator('#lpMessengerMore').click()
        expect(page.locator('#lpMessengerMoreMenu button')).to_have_count(2)
        self.assertEqual(page.locator('#lpMessengerMoreMenu button').first.inner_text().strip(), 'Report')
        page.locator(BLOCK_MENU).click()
        confirm = page.locator('#lpMessengerSheet .lp-m-confirm')
        expect(confirm).to_be_visible()
        expect(page.locator('#lpMessengerConfirmName')).to_have_text('Nova Moon')
        expect(page.locator('#lpMessengerConfirmText')).to_contain_text('Neither of you can send messages or invites')
        self.no_overflow(f, '#lpMessengerSheet .lp-m-confirm-card')
        self.assertEqual(page.evaluate("document.activeElement.textContent"), 'Cancel', 'focus starts on the safe button')

        # Escape cancels: nothing was sent, the conversation is still open
        page.keyboard.press('Escape')
        expect(confirm).to_be_hidden()
        self.assertEqual(f.block_calls(), [], 'cancelling must not touch the server')
        self.assertTrue(page.evaluate("document.querySelector('#lpMessengerSheet').open"), 'Escape closed the whole sheet')
        expect(page.locator('.lp-m-bubble')).to_have_count(2)

        # block for real
        page.locator('#lpMessengerMore').click()
        page.locator(BLOCK_MENU).click()
        expect(confirm).to_be_visible()
        page.keyboard.press('Tab')
        self.assertEqual(page.evaluate("document.activeElement.textContent"), 'Block', 'Tab cycles inside the confirmation')
        page.keyboard.press('Enter')
        expect(confirm).to_be_hidden()
        expect(page.locator('.lp-m-bubble')).to_have_count(0)        # conversation closed
        expect(page.locator('#lpMessengerSheet .lp-m-library')).to_be_visible()
        self.assertEqual(f.blocked, {B: A})
        calls = f.block_calls()
        self.assertEqual(calls[0], 'rpc/block_user', calls)   # the RPC is always tried first
        if not migrated:
            self.assertIn(('friendships', 'POST'), [(c['name'], c['method']) for c in f.log], 'fallback upsert expected')
        expect(page.locator('#lpMessengerSheet .lp-m-status')).to_have_text('Blocked.')
        # the person is gone from conversations and from the friends list
        expect(page.locator('#lpMessengerSheet .lp-m-person[data-thread-key="%s"]' % B)).to_have_count(0)
        page.locator('#lpMessengerSheet .lp-m-filter[data-lp-tab="friends"]').click()
        expect(page.locator('#lpMessengerSheet .lp-m-person[data-thread-key="%s"]' % B)).to_have_count(0)
        expect(page.locator('#lpMessengerSheet .lp-m-person[data-thread-key="%s"]' % C)).to_have_count(1)
        # and from the unread badge / inbox the notifier counts
        page.wait_for_function('LpNotify.getCounts().unread===1')     # only the group message remains
        inbox_ids = page.evaluate("LpSocial.getInbox({force:true}).then(r=>r.rows.map(x=>x.friend_id))")
        self.assertEqual(inbox_ids, [], 'blocked pair must not appear in the inbox')

        # the collapsed blocked section lists them with BattleTag and an unblock button
        summary = page.locator('#lpMessengerSheet .lp-m-blocked > summary')
        expect(summary).to_have_text('Blocked people (1)')
        self.assertFalse(page.evaluate("document.querySelector('.lp-m-blocked').open"), 'section starts collapsed')
        summary.click()
        row = page.locator('#lpMessengerSheet .lp-m-blocked .lp-m-row')
        expect(row).to_have_count(1)
        expect(row).to_contain_text('Nova Moon')
        expect(row).to_contain_text('NovaMoon#100002')
        self.no_overflow(f, '#lpMessengerSheet .lp-m-blocked .lp-m-row')
        unblock = row.locator('.lp-m-unblock')
        self.assertEqual(unblock.get_attribute('aria-label'), 'Unblock · Nova Moon')
        unblock.click()
        expect(page.locator('#lpMessengerSheet .lp-m-blocked')).to_have_count(0)
        expect(page.locator('#lpMessengerSheet .lp-m-status')).to_contain_text('send a new request')
        self.assertEqual(f.blocked, {})
        # after unblock there is no relationship: NOT a friend again
        page.wait_for_timeout(300)
        friends = page.evaluate("LpSocial.getFriends({force:true}).then(r=>r.rows.map(x=>[x.friend_id,x.direction]))")
        self.assertEqual(friends, [[C, 'accepted']], 'unblock must not restore the friendship')
        expect(page.locator('#lpMessengerSheet .lp-m-person[data-thread-key="%s"]' % B)).to_have_count(0)
        if not migrated:
            deletes = [c for c in f.log if c['name'] == 'friendships' and c['method'] == 'DELETE']
            self.assertEqual(len(deletes), 1)
            self.assertEqual((deletes[0]['q']['status'], deletes[0]['q']['blocked_by']), ('eq.blocked', 'eq.' + A))
        self.assertClean(f)

    def test_block_and_unblock_from_the_menu_migrated(self):
        self.flow(True)

    def test_block_and_unblock_pre_migration_fallback(self):
        self.flow(False)

    def test_friend_row_block_button_and_failure_state(self):
        f = self.bfx(size=(360, 740))
        self.open_sheet(f)
        page = f.page
        self.friends_tab(f)
        button = page.locator('#lpMessengerSheet .lp-m-blockbtn').first
        self.assertTrue(button.get_attribute('aria-label').startswith('Block · '))
        self.no_overflow(f, '#lpMessengerSheet .lp-m-blockbtn')
        f.fail_block = True
        button.click()
        expect(page.locator('#lpMessengerSheet .lp-m-confirm')).to_be_visible()
        page.locator('#lpMessengerSheet .lp-m-danger').click()
        expect(page.locator('#lpMessengerSheet .lp-m-confirm')).to_be_hidden()
        expect(page.locator('#lpMessengerSheet .lp-m-status')).to_have_text(hr.re.compile(r'Connection failed'))
        expect(page.locator('#lpMessengerSheet .lp-m-person[data-thread-key="%s"]' % B)).to_have_count(1)
        self.assertEqual(f.blocked, {}, 'a failed block leaves the friendship alone')
        # now it works, from the row
        f.fail_block = False
        page.locator('#lpMessengerSheet .lp-m-blockbtn').first.click()
        page.locator('#lpMessengerSheet .lp-m-danger').click()
        expect(page.locator('#lpMessengerSheet .lp-m-blocked > summary')).to_have_text('Blocked people (1)')
        self.assertClean(f)

    def test_group_menu_has_no_block(self):
        f = self.bfx()
        self.open_sheet(f)
        f.page.evaluate("LpMessengerPanel.openGroup(%s)" % json.dumps(hr.ROOM))
        expect(f.page.locator('.lp-m-bubble')).to_have_count(1)
        f.page.locator('#lpMessengerMore').click()
        expect(f.page.locator('#lpMessengerMoreMenu button:has-text("Block")')).to_have_count(0)
        self.assertClean(f)

    def test_korean_copy(self):
        f = self.bfx()
        f.ctx.add_init_script("try{localStorage.setItem('luckyplz_lang','ko')}catch(_){}")
        self.open_sheet(f)
        f.page.evaluate("LpMessengerPanel.openChat(%s)" % json.dumps(B))
        f.page.locator('#lpMessengerMore').click()
        f.page.locator('#lpMessengerMoreMenu button').nth(1).click()
        expect(f.page.locator('#lpMessengerConfirmText')).to_have_text('이 사람을 차단할까요? 서로 메시지와 초대를 보낼 수 없어요.')
        expect(f.page.locator('.lp-m-danger')).to_have_text('차단')
        self.assertClean(f)


class MessagesPageBlocks(Base):
    def test_friend_row_block_list_and_unblock(self):
        f = self.bfx(size=(390, 844))
        f.open_site('/messages/')
        page = f.page
        page.locator('#tabFriends').click()
        row = page.locator('.friend-entry:has([data-friend-id="%s"])' % B)
        expect(row).to_have_count(1)
        row.locator('.friend-block').click()
        modal = page.locator('#blockModal')
        expect(modal).to_be_visible()
        expect(page.locator('#blockModalName')).to_have_text('Nova Moon')
        page.keyboard.press('Escape')
        expect(modal).to_be_hidden()
        self.assertEqual(f.block_calls(), [])
        row.locator('.friend-block').click()
        page.locator('#blockModalOk').click()
        expect(modal).to_be_hidden()
        expect(row).to_have_count(0)
        self.assertEqual(f.blocked, {B: A})
        box = page.locator('.blocked-box')
        expect(box.locator('summary')).to_have_text('Blocked people (1)')
        box.locator('summary').click()
        expect(box).to_contain_text('NovaMoon#100002')
        # the conversation list no longer has the person either
        page.locator('#tabChats').click()
        expect(page.locator('[data-friend-id="%s"]' % B)).to_have_count(0)
        page.locator('#tabFriends').click()
        page.locator('.blocked-box [data-unblock]').click()
        expect(page.locator('.blocked-box')).to_have_count(0)
        self.assertEqual(f.blocked, {})
        self.assertEqual(page.evaluate("LpSocial.getFriends({force:true}).then(r=>r.rows.map(x=>x.friend_id+':'+x.direction))"), [C + ':accepted'])
        self.assertClean(f)

    def test_open_conversation_header_block_closes_it(self):
        f = self.bfx(size=(1100, 800), mobile=False)
        f.open_site('/messages/')
        page = f.page
        page.locator('[data-friend-id="%s"]' % B).first.click()
        expect(page.locator('#chatView.on')).to_have_count(1)
        expect(page.locator('#blockBtn')).to_be_visible()
        page.locator('#blockBtn').click()
        page.locator('#blockModalOk').click()
        expect(page.locator('#chatView.on')).to_have_count(0)
        expect(page.locator('[data-friend-id="%s"]' % B)).to_have_count(0)
        self.assertClean(f)


if __name__ == '__main__':
    unittest.main(verbosity=2)

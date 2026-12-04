"""Offline account and OAuth browser regressions. Run with python scripts/auth-flow.test.py."""

import json
import re
import time
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

try:
    from playwright.sync_api import Error, expect, sync_playwright
except ImportError:
    sync_playwright = None


PUBLIC = Path(__file__).resolve().parents[1] / "public"
ORIGIN = "https://luckyplz.test"
AUTH = ORIGIN + "/auth/"
TAG = "EmberOtter#100002"
ROOM = "/games/reversi/?play=friends&lang=ko#friends"
CLIENT = (PUBLIC / "js/supabase-config.js").read_text(encoding="utf-8")
PROJECT = re.search(r"const SUPABASE_URL\s*=\s*'https://([^']+)'", CLIENT)[1]
SESSION_KEY = "sb-" + PROJECT.split(".")[0] + "-auth-token"
ASSETS = {
    "/auth/": ("text/html", "auth/index.html"),
    "/auth/setup/": ("text/html", "auth/setup/index.html"),
    "/me/": ("text/html", "me/index.html"),
    "/u/EmberOtter%23100002": ("text/html", "u/index.html"),
    "/js/lpSocial.js": ("text/javascript", "js/lpSocial.js"),
    "/vendor/supabase.min.js": ("text/javascript", "vendor/supabase.min.js"),
    "/js/supabase-config.js": ("text/javascript", "js/supabase-config.js"),
    "/build.json": ("application/json", "build.json"),
}


def session(provider):
    return {
        "access_token": "fixture-access-" + provider,
        "refresh_token": "fixture-refresh-" + provider,
        "token_type": "bearer",
        "expires_in": 3600,
        "expires_at": int(time.time()) + 3600,
        "user": {
            "id": "fixture-" + provider,
            "app_metadata": {"provider": provider},
            "user_metadata": {"nickname": "Lucky"},
        },
    }


@unittest.skipIf(sync_playwright is None, "Install Python Playwright to run browser checks")
class AuthFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        for opts in ({"channel": "msedge"}, {}):
            try:
                cls.browser = cls.pw.chromium.launch(headless=True, **opts)
                cls.addClassCleanup(cls.browser.close)
                return
            except Error:
                pass
        raise unittest.SkipTest("Install Edge or Playwright Chromium")

    def setUp(self):
        self.ctx = self.browser.new_context(locale="ko-KR", viewport={"width": 390, "height": 844},
                                            service_workers="block")
        self.addCleanup(self.ctx.close)
        self.requests = []
        self.consents = []
        self.profile = {"nickname": "Lucky", "battle_tag": TAG, "profile_complete": True}
        self.writes = []
        self.setup_choices = []
        self.suggestion = "MistyLynx"
        self.tag_offline = False
        self.has_battle_tags = True
        self.cooldown = 0
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(5000)
        self.ctx.route("**/*", self.respond)  # Every request is local, including redirects.

    def respond(self, route):
        req = route.request
        url = urlsplit(req.url)
        query = parse_qs(url.query)
        path = url.path
        if url.hostname == "luckyplz.test":
            if path in ASSETS:
                mime, file = ASSETS[path]
                return route.fulfill(content_type=mime, body=(PUBLIC / file).read_bytes())
            return route.fulfill(content_type="text/html" if req.is_navigation_request() else "text/plain", body="")
        if url.hostname in ("chooser.test", "kauth.kakao.com"):
            return route.fulfill(content_type="text/html", body="<title>Local provider fixture</title>")
        if url.hostname != PROJECT:
            return route.abort()

        headers = {"Access-Control-Allow-Origin": ORIGIN,
                   "Access-Control-Allow-Headers": req.headers.get("access-control-request-headers", "*"),
                   "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS"}
        if req.method == "OPTIONS":
            return route.fulfill(status=204, headers=headers)
        self.requests.append((path, query))
        if path == "/auth/v1/authorize":
            return route.fulfill(status=302, headers={"Location": "https://chooser.test/"})
        if path == "/functions/v1/kakao-token":
            return route.fulfill(headers=headers, json={"id_token": "fixture-kakao-token"})
        if path == "/auth/v1/token":
            data = session("kakao" if query["grant_type"] == ["id_token"] else "google")
        elif path == "/rest/v1/rpc/find_public_players":
            data = [{"id": "other-player", "nickname": "별빛", "battle_tag": TAG, "profile_complete": True}]
        elif path in ("/auth/v1/user", "/rest/v1/profiles"):
            provider = req.headers["authorization"].rsplit("-", 1)[-1]
            user = session(provider)["user"]
            if path.endswith("/user"):
                data = user
            elif req.method in ("POST", "PATCH"):
                # PATCH = saveProfile updating an existing row (UPDATE .. RETURNING id); POST = first insert.
                fields = req.post_data_json
                self.writes.append(fields)
                if self.profile and self.profile["nickname"] != fields["nickname"]:
                    self.cooldown = 30 * 24 * 3600
                existed = bool(self.profile)
                self.profile = {**(self.profile or {}), **fields}
                data = [{"id": user["id"]}] if existed else [] if req.method == "PATCH" else self.profile
            elif not self.has_battle_tags and "battle_tag" in query.get("select", [""])[0]:
                return route.fulfill(status=400, headers=headers, json={"code": "42703", "message": "missing column"})
            else:
                data = [{"id": user["id"], **self.profile}] if self.profile else []
        elif path == "/rest/v1/rpc/get_my_profile":
            # 2026-12-06 column privacy: the own row (email, role, consent ...) is read through this RPC.
            if not self.has_battle_tags:   # pre-migration database: the RPC does not exist, the client falls back
                return route.fulfill(status=404, headers=headers, json={"code": "PGRST202", "message": "missing RPC"})
            user = session(req.headers["authorization"].rsplit("-", 1)[-1])["user"]
            data = {"id": user["id"], **self.profile} if self.profile else None
        elif path == "/rest/v1/rpc/get_my_battle_tag":
            if self.tag_offline:
                return route.fulfill(status=503, headers=headers, json={"message": "offline"})
            if not self.has_battle_tags:
                return route.fulfill(status=404, headers=headers, json={"code": "PGRST202", "message": "missing RPC"})
            data = TAG
        elif path == "/rest/v1/rpc/suggest_battle_tag_name":
            if self.suggestion is None:
                return route.fulfill(status=503, headers=headers, json={"message": "offline"})
            data = self.suggestion
        elif path == "/rest/v1/rpc/finish_player_setup":
            fields = req.post_data_json
            base = fields["p_tag_name"]
            self.setup_choices.append(base)
            if base == "Admin":
                return route.fulfill(status=400, headers=headers, json={"code": "P0001", "message": "battle_tag_reserved"})
            tag = base + "#" + TAG.split("#")[1] if base else TAG
            self.profile = {"id": "fixture-previous", "nickname": fields["p_nickname"], "battle_tag": tag, "profile_complete": True}
            data = self.profile
        elif path == "/rest/v1/rpc/check_nickname_available":
            data = [{"available": True, "reason": None}]
        elif path == "/rest/v1/rpc/nickname_cooldown_remaining":
            data = self.cooldown
        elif path == "/rest/v1/rpc/set_consent":
            self.consents.append((req.headers["authorization"], req.post_data_json))
            data = {"terms_agreed_at": "2026-01-01", "privacy_agreed_at": "2026-01-01"}
        else:
            return route.fulfill(status=404, headers=headers, json={"error": "Unexpected fixture path"})
        return route.fulfill(headers=headers, json=data)

    def seed_session(self):
        self.page.goto(ORIGIN + "/")
        self.page.evaluate("([key,value])=>localStorage.setItem(key,value)",
                           [SESSION_KEY, json.dumps(session("previous"))])

    def start(self, signed_in=False, switch=False):
        if signed_in:
            # Seed a session for the old account once, never overwrite a subsequent login.
            self.seed_session()
        query = {"return": ROOM, "lang": "ko"}
        if switch:
            query["switch"] = "1"
        self.page.goto(AUTH + "?" + urlencode(query))

    def choose(self, provider):
        self.page.locator("#signupTerms").check()
        self.page.locator("#signupPrivacy").check()
        self.assertFalse(self.page.locator("#signupMarketing").is_checked())
        self.page.locator("#" + provider + "Btn").click()
        host = "chooser.test" if provider == "google" else "kauth.kakao.com"
        self.page.wait_for_url(lambda u: urlsplit(u).hostname == host)

    def assert_consent(self, provider):
        self.assertEqual(self.consents, [("Bearer fixture-access-" + provider,
                        {"p_terms": True, "p_privacy": True, "p_marketing": False})])

    def test_existing_session_goes_directly_to_room(self):
        self.start(signed_in=True)
        expect(self.page).to_have_url(ORIGIN + ROOM)
        self.assertEqual(self.consents, [])

    def test_copy_account_tag_from_both_profiles(self):
        self.seed_session()
        self.ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=ORIGIN)
        self.page.goto(ORIGIN + "/me/")
        self.page.locator("#copyTag").click()
        expect(self.page.locator("#copyTagStatus")).to_have_text("태그를 복사했어요.")
        self.assertEqual(self.page.evaluate("navigator.clipboard.readText()"), TAG)
        self.page.goto(ORIGIN + "/u/EmberOtter%23100002")
        expect(self.page.locator("#profileBattleTag")).to_have_text(TAG)
        self.page.evaluate("""() => {
            Object.defineProperty(navigator, 'clipboard', {value: undefined});
            document.execCommand = () => false;
        }""")
        self.page.get_by_role("button", name="태그 복사").click()
        expect(self.page.locator("#copyTagStatus")).to_contain_text("선택해 복사")
        self.assertEqual(self.page.evaluate("getSelection().toString()"), TAG)

    def test_tag_survives_setup_and_nickname_change(self):
        self.profile = None
        self.seed_session()
        self.page.goto(AUTH + "setup/?next=%2Fme%2F")
        expect(self.page.locator("#battleTag")).to_have_text(TAG)
        self.page.locator("#nicknameInput").fill("같은이름")
        self.page.locator("#submitBtn").click()
        expect(self.page).to_have_url(ORIGIN + "/me/")
        expect(self.page.locator("#nicknameInput")).to_have_value("같은이름")
        link = self.page.locator("#viewProfileLink")
        expect(link).to_have_attribute("href", "/u/EmberOtter%23100002")
        self.page.locator("#nicknameInput").fill("새이름")
        expect(link).to_have_attribute("href", "/u/EmberOtter%23100002")
        self.page.locator("#saveBtn").click()
        expect(self.page.locator("#nicknameInput")).to_be_disabled()
        expect(self.page.locator("#nicknameCooldown")).to_be_visible()
        expect(self.page.locator("#battleTag")).to_have_text(TAG)
        expect(link).to_have_attribute("href", "/u/EmberOtter%23100002")
        self.assertEqual(self.setup_choices, [None])
        self.assertEqual([w["nickname"] for w in self.writes], ["새이름"])
        self.assertTrue(all("battle_tag" not in w for w in self.writes))
        self.page.goto(AUTH + "?lang=ko")
        expect(self.page.locator("#profileName")).to_have_text("새이름")
        expect(self.page.locator("#battleTag")).to_have_text(TAG)
        expect(self.page.locator("#editProfileLink")).to_have_attribute("href", "/me/")

    def test_custom_tag_only_during_setup(self):
        self.profile = None
        self.seed_session()
        self.page.goto(AUTH + "setup/?next=%2Fme%2F")
        expect(self.page.locator("#battleTag")).to_have_text(TAG)
        field, submit = self.page.locator("#battleTagBase"), self.page.locator("#submitBtn")
        field.fill("9Fox")
        expect(submit).to_be_disabled()
        expect(self.page.locator("#battleTagError")).to_contain_text("영문자")
        field.fill("Admin")
        submit.click()
        expect(self.page.locator("#battleTagError")).to_contain_text("예약")
        field.fill("NovaFox")
        self.page.locator("#nicknameInput").fill("레이서")
        submit.click()
        expect(self.page).to_have_url(ORIGIN + "/me/")
        expect(self.page.locator("#battleTag")).to_have_text("NovaFox#100002")
        expect(self.page.locator("#nicknameInput")).to_have_value("레이서")
        expect(self.page.locator("#viewProfileLink")).to_have_attribute("href", "/u/NovaFox%23100002")
        expect(self.page.locator("#battleTagBase")).to_have_count(0)
        self.assertEqual(self.setup_choices, ["Admin", "NovaFox"])

    def test_name_suggestion_keeps_number_and_respects_typing(self):
        self.profile = None
        self.seed_session()
        self.page.goto(AUTH + "setup/?next=%2Fme%2F")
        button = self.page.locator("#suggestTag")
        field = self.page.locator("#battleTagBase")
        button.click()
        expect(field).to_have_value("MistyLynx")
        expect(self.page.locator("#battleTag")).to_have_text("MistyLynx#100002")
        expect(self.page.locator("#battleTagLabel")).to_contain_text("미리보기")
        self.suggestion = None
        button.click()
        expect(self.page.locator("#tagSuggestionStatus")).to_contain_text("다시")
        expect(field).to_have_value("MistyLynx")
        self.page.evaluate("() => { window.suggestBattleTagName = () => new Promise(r => window.finishSuggestion = r); }")
        button.click()
        expect(button).to_be_disabled()
        field.fill("AzurePanda")
        self.page.evaluate("window.finishSuggestion('LateName')")
        expect(button).to_be_enabled()
        expect(field).to_have_value("AzurePanda")
        expect(self.page.locator("#tagSuggestionStatus")).to_be_hidden()
        self.assertEqual(self.setup_choices, [])

    def test_setup_with_legacy_database(self):
        self.has_battle_tags = False
        self.profile = None
        self.seed_session()
        self.page.goto(AUTH + "setup/?next=%2Fme%2F")
        expect(self.page.locator("#submitBtn")).to_be_enabled()
        expect(self.page.locator("#battleTagRow")).to_be_hidden()
        expect(self.page.locator("#battleTagChoice")).to_be_hidden()
        self.page.locator("#submitBtn").click()
        expect(self.page).to_have_url(ORIGIN + "/me/")
        expect(self.page.locator("#viewProfileLink")).to_have_attribute("href", "/u/Lucky")
        expect(self.page.locator("#battleTagRow")).to_be_hidden()

    def test_incomplete_existing_profile_keeps_issued_tag(self):
        self.profile["profile_complete"] = False
        self.seed_session()
        self.page.goto(AUTH + "setup/?next=%2Fme%2F")
        expect(self.page.locator("#battleTag")).to_have_text(TAG)
        expect(self.page.locator("#battleTagChoice")).to_be_hidden()
        self.page.locator("#nicknameInput").fill("기존계정")
        self.page.locator("#submitBtn").click()
        expect(self.page).to_have_url(ORIGIN + "/me/")
        expect(self.page.locator("#battleTag")).to_have_text(TAG)
        expect(self.page.locator("#nicknameInput")).to_have_value("기존계정")
        self.assertEqual(self.setup_choices, [])

    def test_tag_lookup_failure_keeps_signup_choice_for_retry(self):
        self.profile = None
        self.tag_offline = True
        self.seed_session()
        self.page.goto(AUTH + "setup/?next=%2Fme%2F")
        expect(self.page.locator("#retrySetup")).to_be_visible()
        self.page.locator("#nicknameInput").fill("RetryMe")
        expect(self.page.locator("#nicknameStatus")).to_have_class(re.compile(r"\bok\b"))
        expect(self.page.locator("#submitBtn")).to_be_disabled()
        self.tag_offline = False
        self.page.locator("#retrySetup").click()
        expect(self.page.locator("#battleTagBase")).to_be_visible()
        expect(self.page.locator("#submitBtn")).to_be_enabled()
        self.assertEqual(self.setup_choices, [])

    def test_google_switch_cancel_and_retry(self):
        self.start(signed_in=True, switch=True)
        self.choose("google")
        options = next(q for path, q in self.requests if path == "/auth/v1/authorize")
        self.assertEqual(options["redirect_to"], [AUTH])
        self.assertEqual(options["prompt"], ["select_account"])
        self.assertIn("code_challenge", options)
        self.page.goto(AUTH + "?error=access_denied&error_description=Cancelled")
        expect(self.page.locator("#msgBox")).to_contain_text("취소")
        self.assertEqual(parse_qs(urlsplit(self.page.url).query)["return"], [ROOM])
        self.assertEqual(self.page.evaluate("async () => (await getSession())?.user?.id"), "fixture-previous")
        self.assertEqual(self.consents, [])
        self.choose("google")
        self.page.goto(AUTH + "?code=local-fixture-code")
        expect(self.page).to_have_url(ORIGIN + ROOM)
        self.assert_consent("google")

    def test_kakao_switch_returns_to_the_same_room(self):
        self.start(signed_in=True, switch=True)
        self.choose("kakao")
        options = parse_qs(urlsplit(self.page.url).query)
        self.assertEqual(options["redirect_uri"], [AUTH])
        self.assertEqual(options["prompt"], ["select_account"])
        self.assertEqual(set(options["scope"][0].split(",")), {"openid", "profile_nickname", "profile_image"})
        self.page.goto(AUTH + "?" + urlencode({"code": "local-fixture-code", "state": options["state"][0]}))
        expect(self.page).to_have_url(ORIGIN + ROOM)
        self.assert_consent("kakao")
        exchanges = [p for p, _ in self.requests if p == "/functions/v1/kakao-token"]
        self.assertEqual(len(exchanges), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)

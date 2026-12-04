"""Open every playable game as a guest and exercise its shared friends entry in mobile Chrome."""

import argparse
import asyncio
import mimetypes
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.async_api import Error, async_playwright


PUBLIC = Path(__file__).resolve().parents[1] / "public"


async def check(browser, origin, path, semaphore):
    async with semaphore:
        context = await browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                                            has_touch=True, locale="ko-KR", service_workers="block")
        try:
            # Guest coverage is independent of the production auth service.
            async def site_only(route):
                url = urlsplit(route.request.url)
                if url.netloc != urlsplit(origin).netloc:
                    await route.abort()
                elif url.hostname == "luckyplz.test":
                    file = (PUBLIC / unquote(url.path).lstrip("/")).resolve()
                    if file.is_dir():
                        file = file / "index.html"
                    if PUBLIC in file.parents and file.is_file():
                        await route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
                    else:
                        await route.fulfill(status=404, body="")
                else:
                    await route.continue_()
            await context.route("**/*", site_only)
            page = await context.new_page()
            page.set_default_timeout(15000)
            await page.goto(origin + path, wait_until="domcontentloaded")
            entry = page.locator("#lpMessengerLauncher")
            # Exercise the painted chat-bubble icon. Its initially empty span has no
            # hitbox until the production stylesheet has arrived on a cold load.
            await entry.locator(".lp-m-icon").click()
            modal = page.locator("#lpMessengerSheet:modal")
            await modal.locator('a[href*="/auth/"]').wait_for()
            assert await entry.count() == 1, f"duplicate launcher at {path}"
            canonical_path = "/404" if origin != "https://luckyplz.test" and path == "/404.html" else path
            assert urlsplit(page.url).path == canonical_path, f"guest redirected from {path}"
            bounds = await modal.bounding_box()
            assert bounds and abs(bounds["width"] - 390) <= 2 and bounds["height"] > 800, (path, bounds)
            await modal.locator(".lp-m-tool").last.click()
            await entry.wait_for(state="visible")
            if path == "/games/offroad/":
                # A native game modal makes outside content inert. The launcher must
                # remain usable on that modal and the messenger must remain upright.
                await page.evaluate("document.getElementById('itemGuide').showModal()")
                await entry.click()
                await modal.locator('a[href*="/auth/"]').wait_for()
                await page.set_viewport_size({"width":844,"height":390})
                await page.wait_for_function("""() => {
                    const r=document.getElementById('lpMessengerSheet').getBoundingClientRect();
                    return r.height<=392 && r.width<=r.height;
                }""")
                bounds = await modal.bounding_box()
                assert bounds and 0 < bounds["width"] <= bounds["height"] <= 392, (path,bounds)
                await modal.locator(".lp-m-tool").last.click()
                assert await page.locator("#itemGuide:modal").count() == 1
            print(f"OK {path}", flush=True)
        except Exception as error:
            print(f"FAIL {path} {str(error).splitlines()[:1] or [type(error).__name__]}", flush=True)
            raise
        finally:
            await context.close()


async def run(origin):
    paths = [f"/games/{file.parent.name}/" for file in sorted((PUBLIC / "games").glob("*/index.html"))]
    for f in PUBLIC.rglob("*.html"):
        source = f.read_text(encoding="utf-8-sig")
        assert "siteFooter.js" in source or "lpMessengerBar.js" in source, f"Missing messenger entry on {f}"
    paths += ["/about/", "/auth/", "/events/year-end-quiz/", "/messages/", "/404.html"]
    async with async_playwright() as pw:
        try:
            browser = await pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        except Error:
            browser = await pw.chromium.launch(args=["--mute-audio"])
        try:
            limit = asyncio.Semaphore(3)
            results = await asyncio.gather(*(check(browser, origin, path, limit) for path in paths),
                                           return_exceptions=True)
            failures = [f"{path} {result}" for path, result in zip(paths, results) if isinstance(result, BaseException)]
            if failures:
                raise AssertionError("\n".join(failures))
            print(f"Shared guest friends entry and sign-in action passed on all {len(paths)} game and site routes.")
        finally:
            await browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Check the deployed HTML and JavaScript.")
    asyncio.run(run("https://luckyplz.com" if parser.parse_args().live else "https://luckyplz.test"))

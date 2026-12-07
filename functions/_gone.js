// 410 Gone for the sections this site removed on purpose (2026-08-18: the blog,
// tools and labs moved to another site). A 410 tells search engines the removal
// is deliberate, so they drop the old URLs faster than they do for a 404.
//
// Why a Function: public/_redirects cannot do it. Cloudflare Pages accepts only
// 200/301/302/303/307/308 there and drops any other line without an error, so
// these paths answered a plain 404 from 2026-08 until 2026-12-07.
//
// This file exports no onRequest*, so it is not a route itself. The route files
// are blog/, tools/, labs/, all/ and unsubscribe/ next to it; `[[path]]` also
// matches the bare section path (/all, /blog). Every hit is one Functions
// request against the free daily quota that /api/p shares.
//
// Check: node --test scripts/removed-routes.test.mjs
const FALLBACK = '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>410 Gone</title>'
  + '<p>This page was removed. <a href="/">luckyplz.com</a></p>';

export async function gone({ request, next }) {
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" });
  if (request.method !== "GET") return new Response(request.method === "HEAD" ? null : FALLBACK, { status: 410, headers });

  // The static server has no file under these paths, so it answers with the
  // site's own 404 page. Reuse that body; the status is what changes.
  let body = FALLBACK;
  try {
    const page = await next();
    if (page.status === 404 && (page.headers.get("Content-Type") || "").includes("text/html")) body = page.body;
  } catch (_) { /* keep the fallback */ }
  return new Response(body, { status: 410, headers });
}

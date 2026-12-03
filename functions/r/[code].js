// Serve the lobby at the shared address. Its client reads the room code from
// the path and the invitation key from the fragment before opening the game.
//
// 2026-12-03: link previews (KakaoTalk, LINE, Discord …) name the game the
// friend is invited to, in the scraper's language, with that game's own OG
// image — see scripts/og-assets/invite-share.mjs. Any failure there falls back
// to the plain lobby preview; the invitation itself never depends on it.
import { inviteValues } from "../../scripts/og-assets/invite-share.mjs";

export async function onRequest({ request, env, next }) {
  if (request.method !== "GET" && request.method !== "HEAD") return next();

  const lobby = new URL("/lobby/", request.url);
  const asset = await env.ASSETS.fetch(new Request(lobby, { method: request.method }));
  const response = new Response(asset.body, asset);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (request.method === "HEAD" || asset.status !== 200 || !(asset.headers.get("Content-Type") || "").includes("text/html")) return response;

  let values = null;
  try { values = await inviteValues(request, env); } catch (_) { values = null; }
  if (!values) return response;

  response.headers.append("Vary", "Accept-Language, User-Agent");
  for (const header of ["ETag", "Last-Modified", "Content-Length"]) response.headers.delete(header);
  return new HTMLRewriter()
    .on("head title", { element(el) { el.setInnerContent(values.title); } })
    .on("head meta", { element(el) {
      const key = el.getAttribute("property") || el.getAttribute("name");
      if (key && Object.hasOwn(values.meta, key)) el.setAttribute("content", values.meta[key]);
    }})
    .transform(response);
}

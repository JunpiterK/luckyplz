// Serve the lobby at the shared address. Its client reads the room code from
// the path and the invitation key from the fragment before opening the game.
export async function onRequest({ request, env, next }) {
  if (request.method !== "GET" && request.method !== "HEAD") return next();

  const lobby = new URL("/lobby/", request.url);
  const asset = await env.ASSETS.fetch(new Request(lobby, { method: request.method }));
  const response = new Response(asset.body, asset);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

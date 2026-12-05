// Supabase Edge Function — Kakao OAuth code ↔ id_token exchange
// =============================================================
// Why this exists:
//   Supabase's built-in Kakao OAuth provider (signInWithOAuth) hard-
//   codes the `account_email` scope at the server layer. Non-business-
//   verified Kakao apps can't grant that scope, so personal-developer
//   apps (like ours) always fail with KOE205 before the consent screen
//   even renders. See https://github.com/supabase/supabase/issues/36878.
//
// Our workaround:
//   1. Client (auth/index.html handleKakaoLogin) redirects the user
//      straight to kauth.kakao.com/oauth/authorize with response_type=
//      code and scope=openid+profile_nickname+profile_image — no
//      account_email.
//   2. Kakao bounces back to /auth/?code=... with an authorization code.
//   3. Client POSTs {code, redirect_uri} to THIS function.
//   4. This function calls kauth.kakao.com/oauth/token with the client
//      secret (kept server-side here) and returns { id_token }.
//   5. Client calls supabase.auth.signInWithIdToken({provider:'kakao',
//      token: id_token, nonce}) — Supabase verifies the Kakao-signed
//      id_token and creates a session exactly as it would for any other
//      OIDC provider. Bypasses the hardcoded-scope wall entirely.
//
// Required env vars (set via Supabase dashboard → Edge Functions → Secrets):
//   KAKAO_CLIENT_ID     — REST API Key from Kakao Developers (public,
//                         same value the client sends in the authorize
//                         URL; we keep it server-side only to avoid
//                         round-tripping it in request bodies)
//   KAKAO_CLIENT_SECRET — Client Secret generated in Kakao's
//                         "플랫폼 키 → REST API 키 → 클라이언트 시크릿"
//                         page. MUST stay server-side.
//
// Hardening (2026-12 security review):
//   - The Origin header is ENFORCED server-side (CORS alone only stops
//     browsers; a script can POST directly). Missing/unknown Origin -> 403.
//   - redirect_uri must be exactly one of the registered callback URLs;
//     it is never forwarded from free-form input.
//   - Kakao error bodies and exception text are never relayed. Only a short
//     machine id (error / error_code) is passed on, which the client logs.
//   - access_token is not returned (the client only needs id_token).
//   - Best-effort per-IP rate limit (in-memory, per isolate).
//   - localhost origins are OFF in production; set secret KAKAO_ALLOW_DEV=1
//     on a dev project to allow http://localhost:8080 and 127.0.0.1:8080.
//
// Redeploy after editing:  supabase functions deploy kakao-token --no-verify-jwt --project-ref jkrpxijybuljdxkrbsan

const DEV = Deno.env.get('KAKAO_ALLOW_DEV') === '1';
const PROD_ORIGINS = ['https://luckyplz.com', 'https://www.luckyplz.com'];
const DEV_ORIGINS = ['http://localhost:8080', 'http://127.0.0.1:8080'];
const ALLOWED_ORIGINS = new Set<string>(DEV ? [...PROD_ORIGINS, ...DEV_ORIGINS] : PROD_ORIGINS);
// The client always sends location.origin + '/auth/', so redirect_uri is fully
// determined by the (already verified) Origin.
const ALLOWED_REDIRECTS = new Set<string>([...ALLOWED_ORIGINS].map((o) => o + '/auth/'));

const CODE_RE = /^[A-Za-z0-9._~-]{8,512}$/;
const ID_RE = /^[A-Za-z0-9_.-]{1,40}$/;

// Best-effort limiter: 20 exchanges / minute / IP per isolate. Real throttling
// belongs in a Cloudflare/Supabase rule; this only blunts casual loops.
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
    const now = Date.now();
    const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
    arr.push(now);
    hits.set(ip, arr);
    if (hits.size > 2000) {
        for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
    }
    return arr.length > 20;
}

function corsHeaders(origin: string | null): Record<string, string> {
    const h: Record<string, string> = {
        'Vary': 'Origin',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
        'Access-Control-Max-Age': '86400',
    };
    // No ACAO for unknown origins: the browser blocks the read.
    if (origin && ALLOWED_ORIGINS.has(origin)) h['Access-Control-Allow-Origin'] = origin;
    return h;
}

function json(body: unknown, status: number, origin: string | null): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
}

// deno-lint-ignore no-explicit-any
Deno.serve(async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');

    // Preflight
    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (req.method !== 'POST') {
        return json({ error: 'method_not_allowed' }, 405, origin);
    }
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
        return json({ error: 'forbidden_origin' }, 403, origin);
    }

    const ip = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
    if (limited(ip)) return json({ error: 'rate_limited' }, 429, origin);

    const clientId = Deno.env.get('KAKAO_CLIENT_ID');
    const clientSecret = Deno.env.get('KAKAO_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
        return json({ error: 'server_misconfigured' }, 500, origin);
    }

    let body: { code?: unknown; redirect_uri?: unknown };
    try {
        const text = await req.text();
        if (text.length > 4096) return json({ error: 'invalid_json' }, 400, origin);
        body = JSON.parse(text);
    } catch {
        return json({ error: 'invalid_json' }, 400, origin);
    }
    const { code, redirect_uri } = body || {};
    if (typeof code !== 'string' || typeof redirect_uri !== 'string' || !code || !redirect_uri) {
        return json({ error: 'missing_params' }, 400, origin);
    }
    if (!CODE_RE.test(code)) return json({ error: 'invalid_code' }, 400, origin);
    if (!ALLOWED_REDIRECTS.has(redirect_uri) || redirect_uri !== origin + '/auth/') {
        return json({ error: 'invalid_redirect_uri' }, 400, origin);
    }

    // Exchange code for tokens at Kakao
    const form = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirect_uri,
        code: code,
    });

    let kakaoRes: Response;
    try {
        kakaoRes = await fetch('https://kauth.kakao.com/oauth/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
        });
    } catch (e) {
        console.error('kakao_unreachable', String(e));
        return json({ error: 'kakao_unreachable' }, 502, origin);
    }

    const tokenData = await kakaoRes.json().catch(() => ({}));
    if (!kakaoRes.ok) {
        // Log the full body server-side; hand the client only short ids
        // (e.g. KOE320 / invalid_grant) so its own logging still works.
        console.error('kakao_error', kakaoRes.status, JSON.stringify(tokenData).slice(0, 500));
        const kakao: Record<string, string> = {};
        if (typeof tokenData.error === 'string' && ID_RE.test(tokenData.error)) kakao.error = tokenData.error;
        if (typeof tokenData.error_code === 'string' && ID_RE.test(tokenData.error_code)) kakao.error_code = tokenData.error_code;
        return json({ error: 'kakao_error', kakao }, kakaoRes.status >= 400 && kakaoRes.status < 500 ? 400 : 502, origin);
    }
    if (!tokenData.id_token) {
        // No id_token means OpenID Connect isn't enabled on the Kakao app.
        console.error('no_id_token');
        return json({ error: 'no_id_token' }, 400, origin);
    }

    // Return only what signInWithIdToken needs. access_token is deliberately dropped.
    return json({ id_token: tokenData.id_token }, 200, origin);
});

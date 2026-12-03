// 초대 링크(/r/CODE?g=<게임>) 미리보기 — functions/r/[code].js 가 쓴다.
//
// 2026-12-03 유입 진단(docs/growth/TRAFFIC_AUDIT_2026-12-03.md): 초대 링크는 /lobby/ HTML 을 그대로 돌려줘서
// 카톡·메신저 미리보기가 게임과 무관한 영어 "Play together | Lucky Please" + 공용 그림이었다.
// 여기서는 그 링크를 받는 사람이 보는 제목·설명·그림을 '어떤 게임에 초대됐는지' 로 바꾼다.
//
// 진실원천은 따로 두지 않는다 — 게임 이름은 /js/lpGames.js 의 이름 표, 그림은 그 게임 페이지의 og:image.
// 둘 다 요청 때 정적 파일에서 읽고, 무엇이든 실패하면 null → 원래 로비 미리보기 그대로(초대 자체는 절대 안 깨짐).
// Node 에서 그대로 시험할 수 있게 Workers 전용 API(HTMLRewriter)는 이 파일에 두지 않는다.
import locales from "./home-share-locales.json";
/* 미리보기 문구 — 짧게(운영자 원칙). {g} = 게임 이름. 로컬 server.py 도 같은 표를 읽는다 */
import TEXT from "./invite-share-text.json";

const ID_RE = /^[a-z0-9-]{1,32}$/;
const SITE = "https://luckyplz.com";
const FALLBACK_IMAGE = SITE + "/assets/lucky-please-game-night-v2.jpg";

const countryLang = new Map(Object.entries(locales).flatMap(([code, e]) => e.countries.map(c => [c, code])));
const supported = code => (code === "gb" ? "en" : Object.hasOwn(TEXT, code) ? code : null);
function tagLang(v) {
  const t = String(v || "").trim().toLowerCase().replace(/_/g, "-");
  return /^[a-z]{2,3}(-[a-z0-9]{1,8})*$/.test(t) ? supported(t.split("-")[0]) : null;
}

/** 미리보기 언어 — 링크를 긁어 가는 쪽(카톡 스크래퍼·브라우저) 기준. 홈 공유(functions/index.js)와 같은 나라 표 */
export function pickLang(request) {
  const url = new URL(request.url);
  const explicit = tagLang(url.searchParams.get("lang"));
  if (explicit) return explicit;
  const ua = request.headers.get("User-Agent") || "";
  if (/kakaotalk|kakaostory|kakaoscrap|kakaobot/i.test(ua)) return "ko";   // 이 사이트 공유의 주 통로
  let best = null, bestQ = 0;
  for (const part of (request.headers.get("Accept-Language") || "").split(",")) {
    const m = part.trim().match(/^([\w*-]+)(?:\s*;\s*q\s*=\s*([\d.]+))?$/);
    if (!m) continue;
    const code = tagLang(m[1]), q = m[2] === undefined ? 1 : Number(m[2]);
    if (code && q > bestQ) { best = code; bestQ = q; }
  }
  if (best) return best;
  // 미리보기 서버의 IP 는 공유한 사람이 아니라 데이터센터 위치라 나라로 추정하지 않는다
  if (request.cf?.botManagement?.verifiedBot ||
      /bot\b|crawler|spider|facebookexternalhit|meta-external|whatsapp|\bline(?:[-/ ]|$)|preview|unfurl|slack|discord|telegram/i.test(ua)) return "en";
  return supported(countryLang.get(request.cf?.country) || "") || "en";
}

/** lpGames.js 원문의 이름 표(N)에서 그 게임의 언어별 이름. 표에 없으면 '' */
export function gameName(src, id, lang) {
  if (!ID_RE.test(id)) return "";
  const m = String(src).match(new RegExp("'" + id.replace(/-/g, "\\-") + "'\\s*:\\s*\\{([^}]*)\\}"));
  if (!m) return "";
  const names = {};
  for (const p of m[1].matchAll(/([a-z]{2})\s*:\s*'((?:[^'\\]|\\.)*)'/g)) names[p[1]] = p[2].replace(/\\(.)/g, "$1");
  return names[lang] || names.en || "";
}

/** 게임 페이지 응답에서 og:image 만 — head 앞부분(최대 48KB)만 읽고 끊는다 */
export async function ogImageOf(response) {
  if (!response || !response.ok || !response.body) return null;
  const reader = response.body.getReader(), dec = new TextDecoder();
  let html = "";
  try {
    while (html.length < 49152) {
      const { done, value } = await reader.read();
      if (done) break;
      html += dec.decode(value, { stream: true });
      const m = html.match(/<meta\s+property="og:image"\s+content="(https:\/\/luckyplz\.com\/[^"<>\s]+)"/i);
      if (m) return m[1];
      if (/<\/head>/i.test(html)) break;
    }
  } finally { try { await reader.cancel(); } catch (_) {} }
  return null;
}

/** 바꿔 넣을 값 — functions/r/[code].js 가 HTMLRewriter 로 로비 meta 에 적용 */
export function inviteMeta({ name, image, lang, url }) {
  const T = TEXT[lang] || TEXT.en;
  const title = (name ? T.game.replace("{g}", name) : T.room) + " | Lucky Please";
  const desc = T.desc;
  const img = image || FALLBACK_IMAGE;
  return {
    lang, title,
    meta: { "og:title": title, "og:description": desc, "description": desc, "og:image": img, "twitter:image": img, "og:url": url },
  };
}

/** 요청 하나에 대한 전체 판단 — env.ASSETS 로 정적 파일만 읽는다. 실패는 예외 그대로(호출 쪽에서 원래 페이지로 폴백) */
export async function inviteValues(request, env) {
  const url = new URL(request.url);
  const g = url.searchParams.get("g") || "";
  const lang = pickLang(request);
  let name = "", image = null;
  if (ID_RE.test(g) && g !== "lobby") {
    const js = await env.ASSETS.fetch(new Request(new URL("/js/lpGames.js", url)));
    if (js.ok) name = gameName(await js.text(), g, lang);
    if (name) image = await ogImageOf(await env.ASSETS.fetch(new Request(new URL("/games/" + g + "/", url))));
  }
  const code = url.pathname.replace(/^\/r\//, "").replace(/[^0-9A-Za-z]/g, "").slice(0, 16);
  return inviteMeta({ name, image, lang, url: SITE + "/r/" + code + (name ? "?g=" + g : "") });
}

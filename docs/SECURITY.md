# 보안 — 위협 모델 · 적용 위치 · 운영자 체크리스트 (2026-12)

## 1. 위협 모델 (한 장)

| 자산 | 위협 | 방어 위치 |
|---|---|---|
| Supabase 세션(localStorage `sb-*-auth-token`) | XSS · 변조된 외부 스크립트가 읽어 계정 탈취(관리자 포함) | CSP(현재 Report-Only) · 외부 스크립트 최소화(GTM, jsDelivr) |
| 관리자·상황판(`/admin/` `/ops/`) | 클릭재킹 · 권한 상승 | `frame-ancestors 'none'`(강제) · DB 의 `is_admin()` RLS/RPC(진짜 방어선은 DB) |
| DM·그룹 이미지(`chat-attachments`) | 버킷 목록·무단 다운로드 | 목록 차단: `2026-12-06-security-hardening.sql` §9b · URL 다운로드: 아직 공개(5절 후속 계획) |
| 로그인(카카오 코드 교환) | 코드 오라클·리다이렉트 조작 | `kakao-token` 엣지 함수(Origin·redirect_uri 서버 강제) |
| 방문 통계 수집기(`/api/p`) | 스크립트 홍수 → Workers 무료 한도·DB 행 소진 | Origin/Sec-Fetch-Site 검사 + **Cloudflare 속도 제한(3절)** |
| 멀티플레이 방(Realtime) | 방송 채널 도청·위조 | 방 설계(`docs/multiplayer/DESIGN.md`) · Realtime 설정(3절) |
| 개발 서버(`server.py`) | public/ 밖 index.html 노출 | `realpath` 포함 검사(적용됨) |

원칙: **클라이언트 코드는 신뢰하지 않는다. 권한은 DB(RLS · SECURITY DEFINER RPC)에서 결정한다.** anon/publishable 키는 공개 설계다.

## 2. 무엇이 어디서 강제되나

- `public/_headers` `/*` : `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`(랜딩이 `/games/*` 를 같은 출처 iframe 으로 씀), HSTS(1년, `includeSubDomains` 없음), `Permissions-Policy`(카메라 self=QR 스캔만 · 마이크·위치·결제·USB 끔), `COOP: same-origin-allow-popups`, CSP 강제분 `object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`
- `/auth/* /me/* /admin/* /ops/* /messages/*` : 추가로 `frame-ancestors 'none'`(어디에도 iframe 불가)
- **CSP `script-src` 는 아직 강제하지 않는다** — 거의 모든 페이지가 인라인 스크립트·`on*=` 핸들러다. 전체 정책은 `Content-Security-Policy-Report-Only` 로만 건다(로컬에서 홈·랜딩+iframe·게임 3종·`/messages/`·`/auth/` 로드 시 위반 0건 확인).
  - 강제까지의 길: (1) 실제 방문자 콘솔/DevTools 에서 `[Report Only]` 위반을 일주일 확인 → (2) `/ops /admin /auth /me /messages` 의 인라인 스크립트를 외부 파일로 옮기고 해당 경로에만 `script-src 'self' <CDN>` 강제 → (3) 나머지는 인라인 해시/논스 → (4) `'unsafe-inline'` 제거. AdSense 를 배선할 때 `pagead2.googlesyndication.com` 등을 script/frame/img/connect 에 추가할 것.
- `functions/api/p.js` : Origin 이 우리 도메인이거나, Origin 없이 `Sec-Fetch-Site: same-origin` 인 브라우저 요청만 처리(스크립트 요청은 버림).
- `supabase/functions/kakao-token` : Origin 서버 강제(없으면 403), `redirect_uri` = `<Origin>/auth/` 만 허용, `code` 형식 검사, Kakao 오류 본문·예외 문자열 비중계(짧은 오류 id 만), `access_token` 반환 제거, IP 당 분당 20회(best-effort), localhost 는 시크릿 `KAKAO_ALLOW_DEV=1` 일 때만.
- 회귀 테스트: `node scripts/test-edge-hardening.mjs` (14개)

## 3. 운영자 체크리스트 (대시보드에서만 할 수 있는 것)

**엣지 함수 재배포 (필수 — 안 하면 카카오 함수는 옛 코드 그대로):**
```
supabase functions deploy kakao-token --no-verify-jwt --project-ref jkrpxijybuljdxkrbsan
```
JWT 검증은 이 함수만 꺼져 있어야 한다(Dashboard → Edge Functions → kakao-token).
배포 후 카카오 로그인 1회 확인. 문제가 있으면 함수 로그의 `kakao_error` 줄을 본다.

**Storage — A1 (높음):** `2026-12-06-security-hardening.sql` §9b 가 `chat-attachments` 의 넓은 SELECT 정책(누구나 전체 목록)을 지우고 `chat_attach_read_scoped`(올린 사람 · 그 첨부를 받은 DM 상대 · 그 첨부가 있는 그룹방 멤버만)를 만든다. 공개 버킷의 기존 이미지 주소는 RLS 를 거치지 않아 그대로 보인다. 적용 뒤 대시보드에서 확인:
```sql
select policyname, cmd, roles from pg_policies where schemaname='storage' and tablename='objects';  -- chat_attach_read_scoped(SELECT) + 폴더=auth.uid() 의 insert/update/delete 만 보여야 한다
```
버킷 설정: File size limit 10MB → 5MB 이하, Allowed MIME 은 png/jpeg/gif/webp(+heic) 만 — **svg·html 절대 금지**. **남는 것:** 버킷이 공개인 동안 *정확한 URL 을 아는 사람* 은 누구나 파일을 받는다(URL 은 uuid 접두라 추측은 어렵지만 공유·로그·스크린샷으로 새면 끝). 해결은 5절의 비공개 전환.

**Supabase Auth:**
- Providers → **Email 끄기**(UI 가 OAuth 전용인데 API 는 열려 있음) 또는 Captcha protection(Turnstile) 켜고 `TURNSTILE_SITE_KEY` 채우기
- "Confirm email" 켜기 · Rate limits 강화 · "Link accounts with same email" 설정 확인(구글↔카카오 계정 합침 방지 확인)
- URL Configuration: Site URL `https://luckyplz.com`, Redirect URLs 는 `https://luckyplz.com/**` 만(localhost 는 개발 프로젝트에만)
- JWT expiry 1시간 이하, Refresh token reuse detection 켜기

**Realtime — RT-07:** `lp_presence` 전역 채널은 anon 키만 있으면 누구나 구독·위조할 수 있다. Dashboard → Realtime Settings 에서 가능하면 "Allow public access" 를 끄고 사용자별 private 채널 + `realtime.messages` RLS 로 옮길 것(클라이언트 개편 필요 — 별도 작업). 그 전까지 접속 표시는 "참고용"이며 권한 판단에 쓰지 않는다.

**Cloudflare:**
- WAF → Rate limiting rules(무료 1개): `POST /api/p` 와 `/r/*` 를 IP 당 분당 30~60회로 제한(Workers 하루 10만 건 무료 한도 보호). Bot Fight Mode 켜기
- SSL/TLS → Edge Certificates → "Always Use HTTPS" 켜기, HSTS 는 `_headers` 와 중복되므로 켜도 무방
- 옛 경로 410 — 2026-12-07 확인: Pages `_redirects` 는 200/301/302/303/307/308 만 받아 `410` 줄이 넉 달 동안 무시됐다(실제 응답 404). 지금은 `functions/_gone.js` 가 410 을 낸다. 확인은 `LP_DEPLOY_URL=https://luckyplz.com node --test scripts/removed-routes.test.mjs`
- Workers 무료 한도: `/` · `/r/*` · `/api/p` · 옛 경로 410(`/blog` `/tools` `/labs` `/all` `/unsubscribe`)이 한도를 공유한다. 옛 경로로 크롤러가 몰리면 위 Rate limiting 대상에 넣는다. 한도가 문제가 되면 Workers Paid($5/월)가 가장 싸다
- 한도를 다 쓴 날의 동작: Workers & Pages → `luckyplz` → Settings → Runtime → **Fail open / closed**. `Fail open` 이면 함수 없이 정적 파일이 그대로 나가(홈은 뜨고, 옛 경로는 404, 방문 통계·초대 링크는 그날 멈춤) 사이트가 죽지 않는다. `Fail closed` 면 함수 경로가 전부 오류 화면이다 — 홈(`/`)도 함수 경로다

**저장소 / 비밀:**
- 저장소 `JunpiterK/luckyplz` 는 **공개**다. 보안 SQL 은 **운영 DB 에 먼저 적용하고 나서** 커밋·푸시할 것(취약점 설명 문서·마이그레이션이 먼저 공개되면 그 사이가 창이 된다). 비공개로 돌리는 것도 방법(Pages 는 비공개 저장소 배포 가능)
- 로컬 `.env`(`SUPABASE_SERVICE_KEY`, `ANTHROPIC_API_KEY`)와 `.keys/` 는 `.gitignore` 로 막혀 있고 히스토리에 없음을 확인했다. `.gitignore` 에 `.env.*`, `.dev.vars`, `*.pem`, `*.key`, `.wrangler/` 추가함. 커밋 전 `gitleaks protect --staged` 권장
- **키가 히스토리에 노출된 흔적이 생기면**(히스토리는 다시 쓰지 말 것): ① Supabase → Project Settings → API → service_role / secret 키 Rotate ② 해당 키를 쓰는 곳(GitHub Actions secrets, Cloudflare 환경변수, 로컬 `.env`)을 새 값으로 교체 ③ Anthropic Console 에서 API 키 폐기 후 재발급 ④ Kakao 개발자 콘솔에서 클라이언트 시크릿 재발급 후 `supabase secrets set KAKAO_CLIENT_SECRET=…` ⑤ `.keys/ops-read.key` 는 DB 쪽 읽기 키 교체 SQL 과 함께 교체. publishable(anon) 키는 공개 설계라 회전 대상이 아니다

## 4. 남은 것 (이번에 안 한 것과 이유)

- **카카오 nonce/PKCE** — `auth/index.html` 과 함수를 같이 바꿔야 한다(클라이언트 소유 파일). id_token 재사용은 토큰 수명 안에서만 가능해 낮음.
- **`/` 의 Function(공유 미리보기 로케일)** — 정적 서빙으로 돌리면 링크 미리보기 언어가 깨진다. 속도 제한 + 필요시 유료 플랜으로 대응.
- **jsDelivr matter-js / qrcode-generator SRI** — 게임·`lpRoom.js` 소유 파일이라 건드리지 않았다. `/vendor/` 에 있는 사본 사용이 해법.
- `server.py` 기본 HOST 는 폰 테스트 때문에 `0.0.0.0` 유지(경로 탈출은 막음). 공용 Wi-Fi 에서는 `HOST=127.0.0.1`.

## 5. 2차 점검 (2026-12-06) — 클라이언트 XSS · 첨부 · 통계 · 보관

**인라인 핸들러 금지.** 이름·제목·주소·방 데이터로 `onclick="…"` 문자열을 조립하지 않는다(`encodeURIComponent` 는 `'` 를 안 막아 속성을 탈출한다). 버튼은 `createElement`/`addEventListener` + `data-*` 로 만든다. 공유 버튼(주사위·사다리·룰렛·빙고·팀뽑기·로또)은 `_lpShareWire()`(URL 은 클로저), 스페이스-Z 방 목록은 `data-room-id/private/host` + 위임 리스너로 바꿨다. 결과·순위 목록은 이름·벌칙·결과 문구를 이스케이프한다(방에서 남의 이름이 들어온다). 회귀: `node scripts/security-client.test.mjs` 가 `public/` 전체에서 변수로 조립한 `on*=` 속성을 찾는다(한계: 속성 값 안 `=>` 에서 검사 구간이 끊김 · 여러 줄에 걸쳐 조립한 것 · `setAttribute('onclick',…)` 는 못 봄 — 새 코드는 `data-*` 를 쓸 것).

**GA 주소.** 모든 `gtag('config'` 페이지는 방 코드(`?r=` · `/r/CODE`)·`#` 를 뺀 `page_location` 을 단다. 생성기 템플릿(`gen-landing.py` · `gen-landing-i18n.py`)에도 넣었다(언어 홈은 `public/index.html` 을 복제하므로 원본에 있으면 된다). 재생성은 빌드 스탬프·FAQ 스키마 후처리를 지우므로 `bump-cache`·`sync-faq-schema` 를 이어서 돌려야 한다.

**첨부 경로.** `msg_insert_normalize` 가 `<내 uid>/` 뒤 경로를 URL 안전 문자로 제한하고 `..`·`.`·빈 구간·`%2e %2f %5c %00 %25` 를 거절한다(다른 사람 폴더 파일을 내 메시지에 거는 것 차단).

**증거 삭제.** 정지·채팅정지 중에는 `delete_dm` / `delete_group_msg` 로 자기 메시지를 못 지운다(`not_allowed`). 방장이 남의 메시지를 지우는 모더레이션은 그대로.

**통계 예산.** 열쇠(`lp_stat_secret`)가 설정된 뒤에는 열쇠 있는 호출에 전체 분당 상한을 걸지 않는다(열쇠 없는 호출은 거절되므로 제3자가 예산을 채워 진짜 방문을 떨어뜨릴 수 없다). **열쇠를 안 넣은 동안은 전체 분당 1500 상한을 아무나 채울 수 있다 — 열쇠를 넣을 것**(OPERATOR_SQL §6). `functions/api/p.js` 는 환경변수 `LP_STAT_KEY` 가 있으면 `k` 를 직접 채운다. `2026-11-12-ops-stats.sql` 도 같은 강화판 함수를 정의한다(적용 순서와 무관하게 약한 함수로 돌아가지 않는다).

**삭제된 첨부 파일 보관.** 메시지·계정을 지워도 스토리지 파일은 남는다. SQL 로 `storage.objects` 를 지우는 것은 안전하지 않다(Supabase 가 직접 DELETE 를 막고, 지워도 실제 파일은 남는다). 대신 삭제 RPC·`delete_my_account` 가 `public.lp_attachment_purge`(path · 계정 삭제는 `<uid>/` 폴더)에 쌓는다. 운영자가 서비스 키로 가끔 비운다(로컬에서만, 키는 저장소에 두지 말 것. 아래는 실행해 보지 않은 초안):
```js
const { data } = await sb.from('lp_attachment_purge').select('path').limit(100);
for (const r of data) {
  const paths = r.path.endsWith('/')
    ? (await sb.storage.from('chat-attachments').list(r.path.slice(0, -1), { limit: 1000 })).data.map(o => r.path + o.name)
    : [decodeURIComponent(r.path)];
  if (paths.length) await sb.storage.from('chat-attachments').remove(paths);
  await sb.from('lp_attachment_purge').delete().eq('path', r.path);
}
```
(대시보드에서 계정·방을 직접 지울 때의 첨부는 큐에 안 들어간다 — 그때는 해당 폴더를 수동 삭제.)

**후속 계획 — 비공개 버킷 + 서명 URL (클라이언트 변경이 필요해서 이번엔 안 함):**
1. 새 이미지: `lpSocial.js uploadAttachment` 가 `getPublicUrl` 대신 **경로**(`<uid>/<id>-<name>`)를 돌려주고 메시지에는 경로를 저장 → `msg_insert_normalize` 가 공개 URL 형태 대신 경로 형태도 받게 바꾼다(위 정규식을 그대로 경로에 적용).
2. 표시: `/messages/` · `lpMessengerBar.js` 의 `<img src>` · 답장 인용 이미지 · 확대 보기가 `sb.storage.from('chat-attachments').createSignedUrls(paths, 3600)` 로 URL 을 받아 쓰고, 만료·403 이면 다시 받는다(메시지 목록 로딩 때 한 번에 묶어서).
3. 기존 행: 공개 URL 에서 경로를 뽑아 같은 서명 경로로 표시(데이터 이전 불필요). 마지막에 마이그레이션으로 버킷을 `public=false` 로 바꾼다. 이 순간 옛 공개 URL 이 전부 끊기므로 클라이언트 배포가 **먼저**다.
4. `chat_attach_read_scoped` 정책이 그대로 서명 URL 발급 권한이 된다(올린 사람·상대·방 멤버).

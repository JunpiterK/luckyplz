// 제거한 경로의 410 과 public/_redirects 의 유효성 검사.
//   node --test scripts/removed-routes.test.mjs
//   LP_DEPLOY_URL=https://luckyplz.com node --test scripts/removed-routes.test.mjs   (배포본까지)
//
// 배경: public/_redirects 의 410 줄과 `/u/* /u/index.html 200` 줄이 넉 달 동안 무시돼
// 옛 경로와 프로필 주소가 404 였다 (2026-12-07 확인). Cloudflare 는 못 쓰는 줄을 경고 없이
// 버리므로, 같은 판정을 여기서 먼저 한다.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SECTIONS = ['blog', 'tools', 'labs', 'all', 'unsubscribe'];
const NOT_FOUND = '<h1>not found page</h1>';

function ctx(method, path, next) {
    return { request: new Request('https://example.test' + path, { method }), next };
}
const staticMiss = async () => new Response(NOT_FOUND, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

for (const section of SECTIONS) {
    test(`/${section} answers 410 with the 404 page`, async () => {
        const { onRequest } = await import(`../functions/${section}/[[path]].js`);
        for (const path of [`/${section}`, `/${section}/`, `/${section}/2026/old-post/`]) {
            const response = await onRequest(ctx('GET', path, staticMiss));
            assert.equal(response.status, 410, path);
            assert.match(response.headers.get('Content-Type'), /text\/html/);
            assert.equal(await response.text(), NOT_FOUND);
        }
        assert.equal(existsSync(root + 'public/' + section), false, `public/${section} must stay removed`);
    });
}

test('410 does not depend on the static server', async () => {
    const { gone } = await import('../functions/_gone.js');
    const head = await gone(ctx('HEAD', '/blog/x', () => { throw new Error('HEAD must not fetch the page'); }));
    assert.equal(head.status, 410);
    assert.equal(await head.text(), '');

    const cases = {
        'a file came back': async () => new Response('revived', { status: 200, headers: { 'Content-Type': 'text/html' } }),
        'the static server failed': async () => { throw new Error('boom'); },
        'not HTML': async () => new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } }),
    };
    for (const [name, next] of Object.entries(cases)) {
        const response = await gone(ctx('GET', '/tools/x', next));
        assert.equal(response.status, 410, name);
        assert.match(await response.text(), /410 Gone/, name);
    }
    const post = await gone(ctx('POST', '/unsubscribe/x', () => { throw new Error('POST must not fetch the page'); }));
    assert.equal(post.status, 410);
});

// Cloudflare 의 parseRedirects (workers-sdk) 가 줄을 버리는 조건 가운데 이 저장소가 실제로 밟은 것.
test('every _redirects line is one Cloudflare Pages will keep', () => {
    const seen = new Set();
    let rules = 0;
    readFileSync(root + 'public/_redirects', 'utf8').split('\n').forEach((raw, i) => {
        const line = raw.trim();
        if (!line || line.startsWith('#')) return;
        const where = `_redirects:${i + 1}  ${line}`;
        const tokens = line.replace(/\s+#.*$/, '').split(/\s+/);
        assert.ok(tokens.length === 2 || tokens.length === 3, where);
        const [from, to, status = '302'] = tokens;
        assert.ok(['200', '301', '302', '303', '307', '308'].includes(status), `${where}\n  → 상태 코드 ${status} 는 무시된다 (410·404 는 Function 으로)`);
        const relative = to.startsWith('/');
        assert.ok(!(relative && /\/\*?$/.test(from) && /\/index(\.html)?$/.test(to)), `${where}\n  → '무한 루프'로 무시된다. 목적지를 디렉터리(/x/)로 적을 것`);
        assert.ok(status !== '200' || relative, `${where}\n  → 200 은 사이트 안 경로만`);
        assert.ok(!seen.has(from), `${where}\n  → 같은 출발 경로가 두 번`);
        seen.add(from);
        rules++;
    });
    assert.ok(rules >= 3);
});

test('deployed site', { skip: !process.env.LP_DEPLOY_URL }, async () => {
    const get = (path) => fetch(new URL(path, process.env.LP_DEPLOY_URL), { redirect: 'manual' });
    for (const path of ['/blog/', '/blog/2026/some-old-post/', '/tools/x', '/labs/x/', '/all', '/all/', '/unsubscribe/x']) {
        const response = await get(path);
        assert.equal(response.status, 410, path);
        assert.match(await response.text(), /Lucky Please/, path);
    }
    for (const path of ['/u/', '/u/SomeNickname']) {
        const response = await get(path);
        assert.equal(response.status, 200, path);
        assert.match(await response.text(), /<title>/, path);
    }
    for (const path of ['/offroad', '/offroad/']) {
        const response = await get(path);
        assert.equal(response.status, 302, path);
        assert.match(response.headers.get('Location'), /\/games\/offroad\/\?utm_source=yt-shorts$/, path);
    }
    // 다른 함수·정적 파일이 그대로인지. /r/<아무 코드> 는 functions/r/[code].js 가 늘 대기실을 내준다.
    for (const path of ['/', '/games/offroad/', '/arcade/', '/build.json', '/r/K7M2QX']) assert.equal((await get(path)).status, 200, path);
    assert.equal((await get('/no-such-page-xyz')).status, 404);
});

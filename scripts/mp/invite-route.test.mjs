import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest } from '../../functions/r/[code].js';

const path = '/r/K7M2QX';

for (const method of ['GET', 'HEAD']) {
    test(`${method} serves the lobby at the invitation URL`, async () => {
        const request = new Request('https://example.test' + path + '?utm_source=share', { method });
        const env = { ASSETS: { async fetch(asset) {
            assert.equal(asset.url, 'https://example.test/lobby/');
            assert.equal(asset.method, method);
            return new Response(method === 'GET' ? 'lobby' : null, { headers: { 'Content-Type': 'text/html' } });
        } } };
        const response = await onRequest({ request, env });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Location'), null);
        assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
        assert.equal(await response.text(), method === 'GET' ? 'lobby' : '');
    });
}

// Set MP_DEPLOY_URL to a Pages preview or the production origin after deployment.
test('deployed short invitation opens the room finder', { skip: !process.env.MP_DEPLOY_URL }, async () => {
    for (const suffix of ['', '/']) {
        const response = await fetch(new URL(path + suffix, process.env.MP_DEPLOY_URL));
        assert.equal(response.status, 200);
        assert.equal(new URL(response.url).pathname.replace(/\/$/, ''), path);
        assert.match(await response.text(), /id="lprHub"/);
    }
});

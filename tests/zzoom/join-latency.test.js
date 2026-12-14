'use strict';
// 입장 지연 개선(2026-12-14 운영 실측: 첫 동시 입장 1.7초) 회귀 시험.
// P1 OAuth 토큰 동시 발급 합치기, P2 입장 제한(IP·기기) Redis 한 번, P0 Server-Timing(개인정보 없음).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const { createGcp } = require('../../lib/zzoom/gcp');
const { createRouter } = require('../../lib/zzoom/routes');
const { createFakeRedis } = require('./fakes/fake-redis');
const { createFakeFb } = require('./fakes/fake-fb');

const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const SA = { client_email: 'sa@x.iam.gserviceaccount.com', private_key: privateKey, project_id: 'demo' };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const doc = { name: 'projects/demo/databases/zzoom/documents/a/b', fields: { n: { integerValue: '1' } } };

function tokenFetch({ delay = 50, failFirst = false } = {}) {
    const f = async (url, init = {}) => {
        if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
            f.tokens++;
            await new Promise(r => setTimeout(r, delay));
            if (failFirst && f.tokens === 1) return json(500, { error: 'boom' });
            return json(200, { access_token: 'at' + f.tokens, expires_in: 3600 });
        }
        return json(200, doc);
    };
    f.tokens = 0;
    return f;
}

test('P1: 토큰이 없을 때 30건이 동시에 와도 OAuth 발급은 한 번', async () => {
    const f = tokenFetch();
    const g = createGcp({ serviceAccount: SA, bucket: 'b', fetchImpl: f });
    const out = await Promise.all(Array.from({ length: 30 }, () => g.get('a/b')));
    assert.equal(out.length, 30);
    assert.equal(f.tokens, 1);
});

test('P1: 발급이 실패하면 같이 기다린 요청은 실패하고, 다음 요청은 새로 발급한다(실패가 굳지 않음)', async () => {
    const f = tokenFetch({ failFirst: true });
    const g = createGcp({ serviceAccount: SA, bucket: 'b', fetchImpl: f });
    const r = await Promise.allSettled([g.get('a/b'), g.get('a/b'), g.get('a/b')]);
    assert.ok(r.every(x => x.status === 'rejected' && x.reason.code === 'firebase_auth'));
    assert.equal(f.tokens, 1);
    assert.deepEqual(await g.get('a/b'), { n: 1 });
    assert.equal(f.tokens, 2);
});

test('P1: 기다리는 요청은 자기 시간 상한(deadline)을 지킨다', async () => {
    const f = tokenFetch({ delay: 400 });
    const g = createGcp({ serviceAccount: SA, bucket: 'b', fetchImpl: f });
    const slow = g.get('a/b');                         // 상한 없음 → 발급 끝까지 기다림
    const t = Date.now();
    await assert.rejects(g.scoped(Date.now() + 100).get('a/b'), e => e.code === 'deadline');
    assert.ok(Date.now() - t < 350, '상한에서 끊겨야 한다');
    assert.deepEqual(await slow, { n: 1 });
    assert.equal(f.tokens, 1);
});

// ---------------------------------------------------------------- P2·P0: 실제 라우터
async function setup() {
    const now = () => Date.now();
    const redis = createFakeRedis({ now }), fb = createFakeFb({ now });
    const app = express(); app.set('trust proxy', true);
    app.use('/api/zzoom', createRouter({ redis, fb, groq: null, now, env: {}, validateSession: async t => (String(t).startsWith('user') ? { role: 'user', expiresAt: now() + 864e5 } : null) }));
    const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}/api/zzoom`;
    const call = (method, url, { tok = 'user-a', dev, ip = '10.0.0.1', body } = {}) => fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Auth-Token': tok, 'X-Forwarded-For': ip, ...(dev ? { 'X-Device-Id': dev } : {}) }, body: body && JSON.stringify(body) });
    const r = await call('POST', '/meetings', { body: { title: '시험', startsAt: Date.now(), hostCode: '123456' } });
    const mid = (await r.json()).meeting.id;
    return { call, mid, redis, close: () => new Promise(r => server.close(r)) };
}

test('P2: 같은 기기는 분당 10번, 11번째는 429 — 예전 rate() 두 번과 같은 결과', async t => {
    const h = await setup(); t.after(h.close);
    const st = [];
    for (let i = 0; i < 11; i++) st.push((await h.call('POST', `/${h.mid}/join`, { tok: 'user-' + i, dev: 'dev-same', body: {} })).status);
    assert.deepEqual(st.slice(0, 10), Array(10).fill(200));
    assert.equal(st[10], 429);
    // 기기 id 가 다르면 같은 IP 라도 들어온다(학교 공인 IP 하나에 30명)
    assert.equal((await h.call('POST', `/${h.mid}/join`, { tok: 'user-x', dev: 'dev-other', body: {} })).status, 200);
    // 기기 id 가 없어도 IP 한도 안이면 들어온다
    assert.equal((await h.call('POST', `/${h.mid}/join`, { tok: 'user-y', body: {} })).status, 200);
});

test('P2: IP 한도(분당 120)를 넘으면 429 이고, 그때는 기기 수를 세지 않는다', async t => {
    const h = await setup(); t.after(h.close);
    const ip = '10.9.9.9';
    const rs = await Promise.all(Array.from({ length: 121 }, (_, i) => h.call('POST', `/${h.mid}/join`, { tok: 'user-' + i, dev: 'd' + i, ip, body: {} }).then(r => r.status)));
    assert.equal(rs.filter(s => s === 200).length, 120);
    assert.equal(rs.filter(s => s === 429).length, 1);
    // 다른 IP 의 같은 기기 id(d0)는 이미 1번 셌을 뿐이라 들어온다
    assert.equal((await h.call('POST', `/${h.mid}/join`, { tok: 'user-z', dev: 'd0', ip: '10.1.1.1', body: {} })).status, 200);
});

test('P0: 입장 응답에 단계별 Server-Timing 이 있고 개인정보는 없다', async t => {
    const h = await setup(); t.after(h.close);
    const r = await h.call('POST', `/${h.mid}/join`, { dev: 'dev-secret-123', body: {} });
    assert.equal(r.status, 200);
    const st = r.headers.get('server-timing');
    for (const k of ['rate', 'meeting', 'firstKey', 'issue', 'people', 'total', 'up', 'oauth']) assert.match(st, new RegExp(`\\b${k};`));
    assert.doesNotMatch(st, /dev-secret|user-a|10\.0\.0\.1/);
});

test('콜드 스타트: /health 는 Google 연결을 뒤에서 데우되 5분에 한 번만, 응답은 기다리지 않는다', async t => {
    let clock = Date.now(); const now = () => clock;
    const fb = createFakeFb({ now }); let warms = 0;
    fb.warm = () => { warms++; return new Promise(r => setTimeout(r, 300)); };
    const app = express();
    app.use('/api/zzoom', createRouter({ redis: createFakeRedis({ now }), fb, groq: null, now, env: {}, validateSession: async () => null }));
    const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r)); t.after(() => new Promise(r => server.close(r)));
    const url = `http://127.0.0.1:${server.address().port}/api/zzoom/health`;
    const s = Date.now(); const r = await fetch(url); assert.equal(r.status, 200); assert.ok(Date.now() - s < 250, '데우기를 기다리지 않는다');
    await fetch(url); await fetch(url);
    assert.equal(warms, 1);
    clock += 300001; await fetch(url);
    assert.equal(warms, 2);
});

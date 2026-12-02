'use strict';

// 00027 E025 (FR-119/FR-126) — acceptance stubs do plano §Acceptance Test
// Stubs. RED até T006/T007: as rotas e o serviço de push ainda não existem.

const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { setupDataDir, initTestDb } = require('../support/testenv');

setupDataDir('push-route-');
const { app } = require('../server');

const SYS_EMAIL = process.env.PLATFORM_ADMIN_EMAIL || 'admin@platform.local';
const SYS_PASSWORD = process.env.PLATFORM_ADMIN_PASSWORD || 'Admin@123';

function as(token) {
  return { Authorization: `Bearer ${token}` };
}

async function login(email, password, domId) {
  const res = await request(app).post('/api/v2/auth/login').send({ email, password, domainId: domId });
  assert.strictEqual(res.status, 200, `${email} login failed: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

let domainId;
let adminToken;
let gestorToken;

test.before(async () => {
  await initTestDb();

  const sys = await request(app).post('/api/v2/auth/login').send({ email: SYS_EMAIL, password: SYS_PASSWORD });
  assert.strictEqual(sys.status, 200);

  const enabled = await request(app)
    .post('/api/v2/domains/enable')
    .set(as(sys.body.token))
    .send({ name: 'Push Alfa', adminName: 'Admin', adminEmail: 'admin.push@e25.test', adminPassword: 'Secret1!' });
  assert.strictEqual(enabled.status, 201, JSON.stringify(enabled.body));
  domainId = enabled.body.domain.id;

  adminToken = await login('admin.push@e25.test', 'Secret1!', domainId);
  await request(app)
    .post('/api/v2/users')
    .set(as(adminToken))
    .send({
      name: 'Gestor Push',
      email: 'gestor.push@e25.test',
      password: 'Secret1!',
      role: 'gestor',
      username: 'gestor.push',
    });
  gestorToken = await login('gestor.push@e25.test', 'Secret1!', domainId);
});

test('FR-119 vapid key and subscription', async () => {
  const key = await request(app).get('/api/v2/push/public-key').set(as(adminToken));
  assert.strictEqual(key.status, 200, JSON.stringify(key.body));
  assert.match(key.body.publicKey, /^[A-Za-z0-9_-]+$/, 'base64url sem padding');
  assert.strictEqual(key.body.publicKey.length, 87, 'P-256 comprido = 65 bytes em base64url');

  const again = await request(app).get('/api/v2/push/public-key').set(as(adminToken));
  assert.strictEqual(again.body.publicKey, key.body.publicKey, 'par persistido entre leituras');

  const saved = await request(app)
    .post('/api/v2/push/subscriptions')
    .set(as(adminToken))
    .send({
      endpoint: 'https://push.e25.test/subscribe/alpha',
      keys: { p256dh: 'BQ-alpha-p256dh-key', auth: 'BQ-alpha-auth-key' },
    });
  assert.strictEqual(saved.status, 201, JSON.stringify(saved.body));
  assert.ok(saved.body.subscription.id, 'devolve a linha gravada');

  const invalid = await request(app)
    .post('/api/v2/push/subscriptions')
    .set(as(adminToken))
    .send({ endpoint: 'http://inseguro.test/x', keys: { p256dh: 'x', auth: 'y' } });
  assert.strictEqual(invalid.status, 400, 'endpoint fora de https é recusado');
  assert.ok(invalid.body.code, 'o 400 carrega o code estável');

  const unauth = await request(app).get('/api/v2/push/public-key');
  assert.strictEqual(unauth.status, 401, 'sem token => 401');

  const crossDomain = await request(app)
    .get('/api/v2/push/subscriptions')
    .set(as(adminToken))
    .query({ domainId: domainId + 999 });
  assert.strictEqual(crossDomain.status, 403, 'scopeDomain recusa domínio alheio');
});

test('FR-126 list and remove device', async () => {
  const endpoints = ['https://push.e25.test/subscribe/one', 'https://push.e25.test/subscribe/two'];
  for (const endpoint of endpoints) {
    const saved = await request(app)
      .post('/api/v2/push/subscriptions')
      .set(as(adminToken))
      .send({ endpoint, keys: { p256dh: 'BQ-device-p256dh', auth: 'BQ-device-auth' } });
    assert.strictEqual(saved.status, 201, JSON.stringify(saved.body));
  }

  const list = await request(app).get('/api/v2/push/subscriptions').set(as(adminToken));
  assert.strictEqual(list.status, 200, JSON.stringify(list.body));
  assert.strictEqual(list.body.subscriptions.length, 3, 'um aparelho por endpoint');
  const [first, second] = list.body.subscriptions;

  const removed = await request(app)
    .delete(`/api/v2/push/subscriptions/${first.id}`)
    .set(as(adminToken));
  assert.strictEqual(removed.status, 204, 'remoção devolve 204 sem corpo');

  const after = await request(app).get('/api/v2/push/subscriptions').set(as(adminToken));
  const survivors = after.body.subscriptions.map((entry) => entry.id);
  assert.ok(!survivors.includes(first.id), 'o aparelho removido sai');
  assert.deepStrictEqual(
    survivors,
    list.body.subscriptions.map((entry) => entry.id).filter((id) => id !== first.id),
    'os demais aparelhos permanecem'
  );
  assert.strictEqual(survivors.includes(second.id), true);

  const again = await request(app)
    .delete(`/api/v2/push/subscriptions/${first.id}`)
    .set(as(adminToken));
  assert.strictEqual(again.status, 404, 'segunda remoção não encontra a linha');

  const otherUser = await request(app)
    .delete(`/api/v2/push/subscriptions/${second.id}`)
    .set(as(gestorToken));
  assert.strictEqual(otherUser.status, 404, 'aparelho de outro usuário não é acessível');
});

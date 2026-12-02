'use strict';

// 00027 E025 (FR-120/FR-121/FR-124) — acceptance stubs do plano §Acceptance
// Test Stubs. RED até T006/T015/T017/T021: o serviço de push ainda não
// existe. O transporte entra por `sendFn` (AD-006) — nenhum teste abre rede.

const test = require('node:test');
const assert = require('node:assert');
const { setupDataDir, initTestDb } = require('../support/testenv');

setupDataDir('push-service-');
const { getPlatformDb, getDomainDb } = require('../config/database');
const push = require('./push');

let domainId;
let db;
let userId;
let otherUserId;

function seedSubscription(ownerId, endpoint) {
  const suffix = endpoint.replace(/[^A-Za-z0-9]/g, '').slice(-10).padEnd(10, 'x');
  push.saveSubscription(db, ownerId, {
    endpoint,
    keys: { p256dh: `BQ${suffix}p256dh`, auth: `BQ${suffix}auth` },
  });
}

test.before(async () => {
  await initTestDb();
  const platform = getPlatformDb();
  platform.run("INSERT INTO domains(name, slug, status) VALUES ('Push Beta', 'push-beta-e25', 'active')");
  domainId = platform.get("SELECT id FROM domains WHERE slug = 'push-beta-e25'").id;
  db = getDomainDb(domainId);
  db.run("INSERT INTO users(name, email, password_hash, role) VALUES ('Prestador', 'prestador.push@e25.test', 'x', 'prestador')");
  db.run("INSERT INTO users(name, email, password_hash, role) VALUES ('Outro', 'outro.push@e25.test', 'x', 'prestador')");
  userId = db.get("SELECT id FROM users WHERE email = 'prestador.push@e25.test'").id;
  otherUserId = db.get("SELECT id FROM users WHERE email = 'outro.push@e25.test'").id;
});

test('FR-120 one push per subscription', async () => {
  db.run('DELETE FROM push_subscriptions');
  seedSubscription(userId, 'https://push.e25.test/svc/a');
  seedSubscription(userId, 'https://push.e25.test/svc/b');
  seedSubscription(otherUserId, 'https://push.e25.test/svc/c');

  const sent = [];
  const result = await push.sendToUser(db, userId, JSON.stringify({ title: 'Tarefa atribuída' }), {
    sendFn: async (subscription, payload) => {
      sent.push({ endpoint: subscription.endpoint, payload });
      return { statusCode: 201 };
    },
  });

  assert.strictEqual(sent.length, 2, 'um push por inscrição do usuário');
  assert.deepStrictEqual(
    sent.map((entry) => entry.endpoint).sort(),
    ['https://push.e25.test/svc/a', 'https://push.e25.test/svc/b'],
    'as inscrições de outro usuário ficam fora'
  );
  assert.ok(sent.every((entry) => entry.payload.includes('Tarefa atribuída')));
  assert.strictEqual(result.sent, 2);
  assert.strictEqual(result.failed, 0);

  const assignment = [];
  await push.notifyAssignment({
    db,
    task: { id: 42, title: 'Instalar quadro', contract_id: 7 },
    assigneeId: userId,
    options: { sendFn: async (subscription) => assignment.push(subscription.endpoint) },
  });
  assert.strictEqual(assignment.length, 2, 'atribuição entrega para cada aparelho do atribuído');
});

test('FR-121 dead subscription removed', async () => {
  db.run('DELETE FROM push_subscriptions');
  seedSubscription(userId, 'https://push.e25.test/svc/viva');
  seedSubscription(userId, 'https://push.e25.test/svc/morta');

  const result = await push.sendToUser(db, userId, '{}', {
    sendFn: async (subscription) => {
      if (subscription.endpoint.endsWith('morta')) {
        const error = new Error('Gone');
        error.statusCode = 410;
        throw error;
      }
      return { statusCode: 201 };
    },
  });

  assert.strictEqual(result.removed, 1, 'inscrição 410 apagada');
  assert.strictEqual(result.sent, 1, 'a inscrição viva segue entregando');
  assert.strictEqual(result.failed, 0, '410 não conta como falha de envio');

  const endpoints = db.all('SELECT endpoint FROM push_subscriptions ORDER BY endpoint').map((row) => row.endpoint);
  assert.deepStrictEqual(endpoints, ['https://push.e25.test/svc/viva'], 'a morta saiu do banco');

  const remainingId = db.get('SELECT id FROM push_subscriptions').id;
  assert.strictEqual(push.removeSubscription(db, otherUserId, remainingId), false, 'dono errado => false');
  assert.strictEqual(push.removeSubscription(db, userId, 999999), false, 'id inexistente => false');
  assert.strictEqual(push.removeSubscription(db, userId, remainingId), true, 'removeSubscription devolve true');
  assert.strictEqual(db.get('SELECT COUNT(*) AS c FROM push_subscriptions').c, 0);
});

test('FR-124 send failure isolated', async () => {
  db.run('DELETE FROM push_subscriptions');
  seedSubscription(userId, 'https://push.e25.test/svc/falha');

  const boom = await push.sendToUser(db, userId, '{}', {
    sendFn: async () => {
      throw new Error('push service down');
    },
  });
  assert.strictEqual(boom.failed, 1, 'falha registrada, não propagada');
  assert.strictEqual(boom.sent, 0);

  const assignment = await push.notifyAssignment({
    db,
    task: { id: 43, title: 'Tarefa com push fora do ar', contract_id: 7 },
    assigneeId: userId,
    options: {
      sendFn: async () => {
        throw new Error('push service down');
      },
    },
  });
  assert.strictEqual(assignment.failed, 1, 'atribuição conclui com a falha isolada');

  const noSubs = await push.notifyAssignment({
    db,
    task: { id: 44, title: 'Sem inscrição', contract_id: 7 },
    assigneeId: null,
  });
  assert.strictEqual(noSubs.sent, 0, 'sem destinatário não há envio nem erro');
});

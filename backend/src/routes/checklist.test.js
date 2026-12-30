'use strict';

// 00028 E026 — acceptance stubs per plan.md ## Acceptance Test Stubs:
// FR-128 save model with items · FR-129 invalid model refused ·
// FR-130 activate and deactivate · FR-134 responses visible ·
// FR-136 preserve responses on model edit or item removal.

process.env.UPLOAD_DIR = require('path').join(
  require('os').tmpdir(),
  `sddp-uploads-checklist-${process.pid}`
);

const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const { setupDataDir, initTestDb } = require('../support/testenv');

setupDataDir();
const { app } = require('../server');
const { getDomainDb } = require('../config/database');

const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const SYS_EMAIL = process.env.PLATFORM_ADMIN_EMAIL || 'admin@platform.local';
const SYS_PASSWORD = process.env.PLATFORM_ADMIN_PASSWORD || 'Admin@123';

let domainId;
let adminToken;
let gestorToken;
let prestadorToken;
let outsiderToken;
let purposeId;
let contractId;
let prestadorId;
let taskId;
let textItemId;
let photoItemId;

function as(token) {
  return { Authorization: `Bearer ${token}` };
}

async function login(email, password, domId) {
  const res = await request(app)
    .post('/api/v2/auth/login')
    .send({ email, password, domainId: domId });
  assert.strictEqual(res.status, 200, `${email}: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

function futureDate(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

test.before(async () => {
  await initTestDb();

  const sys = await request(app).post('/api/v2/auth/login').send({ email: SYS_EMAIL, password: SYS_PASSWORD });
  const enabled = await request(app)
    .post('/api/v2/domains/enable')
    .set(as(sys.body.token))
    .send({
      name: 'Iota Checklist',
      adminName: 'Ivo',
      adminEmail: 'ivo@iota.test',
      adminPassword: 'Secret1!',
    });
  assert.strictEqual(enabled.status, 201);
  domainId = enabled.body.domain.id;
  adminToken = await login('ivo@iota.test', 'Secret1!', domainId);

  for (const [name, email, role] of [
    ['Gita', 'gita@iota.test', 'gestor'],
    ['Paulo', 'paulo@iota.test', 'prestador'],
    ['Rui', 'rui@iota.test', 'prestador'],
  ]) {
    const res = await request(app)
      .post('/api/v2/users')
      .set(as(adminToken))
      .send({ name, email, password: 'Secret1!', role, username: email.split('@')[0] });
    assert.strictEqual(res.status, 201);
  }
  gestorToken = await login('gita@iota.test', 'Secret1!', domainId);
  prestadorToken = await login('paulo@iota.test', 'Secret1!', domainId);
  outsiderToken = await login('rui@iota.test', 'Secret1!', domainId);

  const db = getDomainDb(domainId);
  prestadorId = db.get("SELECT id FROM users WHERE email = 'paulo@iota.test'").id;

  const purpose = await request(app)
    .post('/api/v2/purposes')
    .set(as(adminToken))
    .send({ name: 'Pintura' });
  assert.strictEqual(purpose.status, 201, JSON.stringify(purpose.body));
  purposeId = purpose.body.finalidade.id;

  const contract = await request(app)
    .post('/api/v2/contracts')
    .set(as(gestorToken))
    .send({
      name: 'Galpao Pintura',
      start_date: futureDate(-5),
      forecast_date: futureDate(60),
      purpose_id: purposeId,
    });
  assert.strictEqual(contract.status, 201, JSON.stringify(contract.body));
  contractId = contract.body.contract.id;

  const linked = await request(app)
    .post(`/api/v2/contracts/${contractId}/providers`)
    .set(as(gestorToken))
    .send({ user_id: prestadorId });
  assert.strictEqual(linked.status, 201);

  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Parede sala', assignee_id: prestadorId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  taskId = created.body.task.id;
});

test('FR-128 save model with items', async () => {
  // nunca criado → null
  const empty = await request(app)
    .get(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(adminToken));
  assert.strictEqual(empty.status, 200);
  assert.strictEqual(empty.body.checklist, null);

  // gestor define o modelo inteiro com itens ordenados (FR-128)
  const saved = await request(app)
    .put(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(gestorToken))
    .send({
      items: [
        { label: '  Evidência fotográfica  ', kind: 'photo', required: true, position: 0 },
        { label: 'Observações de execução', kind: 'text', required: true, position: 1 },
        { label: 'Assinatura do responsável', kind: 'text', required: false, position: 2 },
      ],
    });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.body));
  assert.strictEqual(saved.body.checklist.active, false);
  assert.strictEqual(saved.body.checklist.items.length, 3);
  // rótulo é normalizado (trim) e a ordem segue position
  assert.strictEqual(saved.body.checklist.items[0].label, 'Evidência fotográfica');
  assert.deepStrictEqual(
    saved.body.checklist.items.map((item) => item.position),
    [0, 1, 2]
  );

  // PUT substitui o modelo inteiro (contrato: sem mesclagem) — os ids usados
  // pelos testes seguintes vêm da versão vigente (FR-136 preserva as antigas).
  const replaced = await request(app)
    .put(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(adminToken))
    .send({
      items: [
        { label: 'Evidência fotográfica', kind: 'photo', required: true, position: 0 },
        { label: 'Observações de execução', kind: 'text', required: true, position: 1 },
      ],
    });
  assert.strictEqual(replaced.status, 200, JSON.stringify(replaced.body));
  assert.strictEqual(replaced.body.checklist.items.length, 2);
  photoItemId = replaced.body.checklist.items[0].id;
  textItemId = replaced.body.checklist.items[1].id;

  // prestador não define (papel)
  const forbidden = await request(app)
    .put(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(prestadorToken))
    .send({ items: [{ label: 'X', kind: 'text', required: false, position: 0 }] });
  assert.strictEqual(forbidden.status, 403);
});

test('FR-129 invalid model refused without partial write', async () => {
  const before = await request(app)
    .get(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(adminToken));
  const beforeCount = before.body.checklist.items.length;

  const refusals = [
    { items: [], reason: 'sem itens' },
    { items: [{ label: '   ', kind: 'text', required: false, position: 0 }], reason: 'rótulo vazio' },
    { items: [{ label: 'Ok', kind: 'video', required: false, position: 0 }], reason: 'kind desconhecido' },
    { items: [{ label: 'Ok', kind: 'text', required: 'yes', position: 0 }], reason: 'required não booleano' },
    { items: [{ label: 'Ok', kind: 'text', required: false, position: 'one' }], reason: 'position não inteira' },
    { items: [{ label: 'x'.repeat(201), kind: 'text', required: false, position: 0 }], reason: 'rótulo > 200' },
  ];
  for (const payload of refusals) {
    const res = await request(app)
      .put(`/api/v2/purposes/${purposeId}/checklist`)
      .set(as(adminToken))
      .send(payload);
    assert.strictEqual(res.status, 400, `${payload.reason}: ${JSON.stringify(res.body)}`);
    assert.strictEqual(res.body.code, 'CHECKLIST_MODEL_INVALID', payload.reason);
  }

  // nenhuma gravação parcial: o modelo continua idêntico
  const after = await request(app)
    .get(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(adminToken));
  assert.strictEqual(after.body.checklist.items.length, beforeCount);
  assert.deepStrictEqual(
    after.body.checklist.items.map((item) => item.label),
    before.body.checklist.items.map((item) => item.label)
  );
});

test('FR-130 activate and deactivate', async () => {
  const on = await request(app)
    .patch(`/api/v2/purposes/${purposeId}/checklist/status`)
    .set(as(adminToken))
    .send({ active: true });
  assert.strictEqual(on.status, 200, JSON.stringify(on.body));
  assert.strictEqual(on.body.checklist.active, true);
  assert.ok(on.body.checklist.activated_at, 'ativação grava activated_at');

  const off = await request(app)
    .patch(`/api/v2/purposes/${purposeId}/checklist/status`)
    .set(as(gestorToken))
    .send({ active: false });
  assert.strictEqual(off.status, 200, JSON.stringify(off.body));
  assert.strictEqual(off.body.checklist.active, false);
  // desativação preserva itens (FR-130)
  assert.strictEqual(off.body.checklist.items.length, 2);

  const bad = await request(app)
    .patch(`/api/v2/purposes/${purposeId}/checklist/status`)
    .set(as(adminToken))
    .send({ active: 'yes' });
  assert.strictEqual(bad.status, 400);
  assert.strictEqual(bad.body.code, 'CHECKLIST_MODEL_INVALID');

  const missingModel = await request(app)
    .patch('/api/v2/purposes/999999/checklist/status')
    .set(as(adminToken))
    .send({ active: true });
  assert.strictEqual(missingModel.status, 404);
  assert.strictEqual(missingModel.body.code, 'CHECKLIST_MODEL_NOT_FOUND');

  // deixa ativo para o envio da rodada (FR-134)
  const finalOn = await request(app)
    .patch(`/api/v2/purposes/${purposeId}/checklist/status`)
    .set(as(adminToken))
    .send({ active: true });
  assert.strictEqual(finalOn.status, 200);
  assert.strictEqual(finalOn.body.checklist.active, true);
});

test('FR-131 send records the round so FR-134 can read it', async () => {
  const start = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(prestadorToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(start.status, 200, JSON.stringify(start.body));

  const send = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(prestadorToken))
    .send({
      status: 'Revisão',
      checklist: [
        { item_id: photoItemId, photo: { filename: 'pared.png', dataBase64: TINY_PNG } },
        { item_id: textItemId, text: 'Duas demãos aplicadas' },
      ],
    });
  assert.strictEqual(send.status, 200, JSON.stringify(send.body));
  assert.strictEqual(send.body.task.status, 'Revisão');
});

test('FR-134 responses visible to admin, gestor and the own prestador', async () => {
  for (const token of [adminToken, gestorToken, prestadorToken]) {
    const res = await request(app)
      .get(`/api/v2/tasks/${taskId}/checklist`)
      .set(as(token));
    assert.strictEqual(res.status, 200, JSON.stringify(res.body));
    assert.strictEqual(res.body.responses.length, 2, JSON.stringify(res.body.responses));
    const text = res.body.responses.find((row) => row.item_id === textItemId);
    assert.strictEqual(text.text, 'Duas demãos aplicadas');
    assert.strictEqual(text.label, 'Observações de execução');
    const photo = res.body.responses.find((row) => row.item_id === photoItemId);
    assert.match(photo.photo_path, /^uploads\//);
    assert.strictEqual(res.body.checklist.active, true);
    assert.strictEqual(res.body.checklist.items.length, 2);
  }

  // prestador alheio → 404 (FR-134: só o próprio)
  const outsider = await request(app)
    .get(`/api/v2/tasks/${taskId}/checklist`)
    .set(as(outsiderToken));
  assert.strictEqual(outsider.status, 404);

  // sem token → 401
  const anon = await request(app).get(`/api/v2/tasks/${taskId}/checklist`);
  assert.strictEqual(anon.status, 401);
});

test('FR-136 preserve responses on model edit or item removal', async () => {
  // remove o item de foto e adiciona outro — respostas já gravadas não mudam
  const edited = await request(app)
    .put(`/api/v2/purposes/${purposeId}/checklist`)
    .set(as(adminToken))
    .send({
      items: [
        { label: 'Observações de execução', kind: 'text', required: true, position: 0 },
        { label: 'Checklist de segurança', kind: 'text', required: false, position: 1 },
      ],
    });
  assert.strictEqual(edited.status, 200, JSON.stringify(edited.body));
  assert.strictEqual(edited.body.checklist.items.length, 2);

  const res = await request(app)
    .get(`/api/v2/tasks/${taskId}/checklist`)
    .set(as(adminToken));
  assert.strictEqual(res.status, 200);
  // as 2 respostas antigas continuam, rotuladas pelo item removido via LEFT JOIN
  assert.strictEqual(res.body.responses.length, 2);
  const photo = res.body.responses.find((row) => row.item_id === photoItemId);
  assert.strictEqual(photo.label, 'Evidência fotográfica');
  assert.match(photo.photo_path, /^uploads\//);

  // desativar o modelo também não apaga respostas (FR-130/FR-136)
  const off = await request(app)
    .patch(`/api/v2/purposes/${purposeId}/checklist/status`)
    .set(as(adminToken))
    .send({ active: false });
  assert.strictEqual(off.status, 200);
  const afterOff = await request(app)
    .get(`/api/v2/tasks/${taskId}/checklist`)
    .set(as(adminToken));
  assert.strictEqual(afterOff.body.responses.length, 2);
  assert.strictEqual(afterOff.body.checklist.active, false);
});

'use strict';

process.env.UPLOAD_DIR = require('path').join(
  require('os').tmpdir(),
  `sddp-uploads-tasks-${process.pid}`
);

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { setupDataDir, initTestDb } = require('../support/testenv');

setupDataDir();
const { app } = require('../server');
const { getDomainDb } = require('../config/database');
const { code } = require('../config/enums');
const { UPLOAD_DIR } = require('../middleware/upload');

// Acceptance stub per plan.md ## Acceptance Test Stubs (RED until T019).
test('FR-012 reopen', async () => {
  // prestador completes their own task first
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Reabrivel', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;
  for (const status of ['Em Progresso', 'Revisão']) {
    const move = await request(app)
      .patch(`/api/v2/tasks/${taskId}/status`)
      .set(as(movToken))
      .send({ status });
    assert.strictEqual(move.status, 200, JSON.stringify(move.body));
  }
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'Concluida antes da inspecao' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');

  // prestador reabre → negado (FR-012)
  const byPrestador = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(movToken))
    .send({ motivo: 'quero reabrir' });
  assert.strictEqual(byPrestador.status, 403);

  // sem motivo → recusa
  const noMotivo = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(gestorToken))
    .send({ motivo: '  ' });
  assert.strictEqual(noMotivo.status, 400);
  assert.match(noMotivo.body.error, /motivo/i);
  assert.strictEqual(noMotivo.body.code, 'TASK_REOPEN_REASON_REQUIRED');

  // gestor reabre com motivo → volta ao fluxo e registra quem/por quê (SC-006)
  const reopened = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(gestorToken))
    .send({ motivo: 'Inspeção apontou infiltração' });
  assert.strictEqual(reopened.status, 200, JSON.stringify(reopened.body));
  assert.strictEqual(reopened.body.task.status, 'Em Progresso');
  assert.strictEqual(reopened.body.task.completed_text, null);

  const fetched = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(gestorToken));
  assert.strictEqual(fetched.status, 200);
  const reopenEntry = fetched.body.history.find((h) => h.action === 'reopen');
  assert.ok(reopenEntry, 'reopen recorded in history');
  assert.match(reopenEntry.note, /infiltração/);
  assert.match(reopenEntry.user_name, /Guto/, 'histórico registra quem');

  // reabrir tarefa que não está Concluída → recusa
  const notConcluded = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(gestorToken))
    .send({ motivo: 'de novo' });
  assert.strictEqual(notConcluded.status, 400);
});

const SYS_EMAIL = process.env.PLATFORM_ADMIN_EMAIL || 'admin@platform.local';
const SYS_PASSWORD = process.env.PLATFORM_ADMIN_PASSWORD || 'Admin@123';

let domainId;
let adminToken;
let gestorToken;
let movToken;
let outToken;
let contractId;
let movId;
let outId;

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
      name: 'Zeta Tarefas',
      adminName: 'Zeca',
      adminEmail: 'zeca@zeta.test',
      adminPassword: 'Secret1!',
    });
  assert.strictEqual(enabled.status, 201);
  domainId = enabled.body.domain.id;
  adminToken = await login('zeca@zeta.test', 'Secret1!', domainId);

  for (const [name, email, role] of [
    ['Guto', 'guto@zeta.test', 'gestor'],
    ['Mila', 'mila@zeta.test', 'prestador'],
    ['Otavio', 'otavio@zeta.test', 'prestador'],
  ]) {
    const res = await request(app)
      .post('/api/v2/users')
      .set(as(adminToken))
      .send({ name, email, password: 'Secret1!', role, username: email.split('@')[0] });
    assert.strictEqual(res.status, 201);
  }
  gestorToken = await login('guto@zeta.test', 'Secret1!', domainId);
  movToken = await login('mila@zeta.test', 'Secret1!', domainId);
  outToken = await login('otavio@zeta.test', 'Secret1!', domainId);

  const db = getDomainDb(domainId);
  movId = db.get("SELECT id FROM users WHERE email = 'mila@zeta.test'").id;
  outId = db.get("SELECT id FROM users WHERE email = 'otavio@zeta.test'").id;

  const contract = await request(app)
    .post('/api/v2/contracts')
    .set(as(gestorToken))
    .send({
      name: 'Obra Fluxo',
      start_date: futureDate(-5),
      forecast_date: futureDate(60),
    });
  assert.strictEqual(contract.status, 201);
  contractId = contract.body.contract.id;

  const linked = await request(app)
    .post(`/api/v2/contracts/${contractId}/providers`)
    .set(as(gestorToken))
    .send({ user_id: movId });
  assert.strictEqual(linked.status, 201);
});

test('FR-010 flow+link', async () => {
  // SC-004: assignment to a prestador who is NOT linked is refused
  const unlinked = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Nao atribuivel', assignee_id: outId });
  assert.strictEqual(unlinked.status, 400);
  assert.match(unlinked.body.error, /not linked/i);
  assert.strictEqual(unlinked.body.code, 'PRESTADOR_NOT_LINKED');

  // assigning a non-prestador is refused
  const db = getDomainDb(domainId);
  const gestorId = db.get("SELECT id FROM users WHERE email = 'guto@zeta.test'").id;
  const wrongRole = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Gestor nao executa', assignee_id: gestorId });
  assert.strictEqual(wrongRole.status, 400);

  // linked prestador assignment succeeds; task starts at A Fazer
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Fundacao', priority: 'high', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;
  assert.strictEqual(created.body.task.status, 'A Fazer');
  assert.strictEqual(created.body.task.assignee_id, movId);

  // prestador cannot create tasks (gestor/admin only)
  const byPrestador = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(movToken))
    .send({ title: 'Auto criada' });
  assert.strictEqual(byPrestador.status, 403);

  // invalid priority refused
  const badPriority = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'X', priority: 'mega' });
  assert.strictEqual(badPriority.status, 400);

  // happy path flow: A Fazer → Em Progresso → Revisão (linked prestador only)
  const step1 = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(step1.status, 200, JSON.stringify(step1.body));
  assert.strictEqual(step1.body.task.status, 'Em Progresso');

  const step2 = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(step2.status, 200);
  assert.strictEqual(step2.body.task.status, 'Revisão');

  // skipping a stage is refused
  db.run('UPDATE tasks SET status = ? WHERE id = ?', [code('tasks.status', 'A Fazer'), taskId]);
  const skip = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(skip.status, 400);
  assert.match(skip.body.error, /invalid flow/i);
  assert.strictEqual(skip.body.code, 'TASK_INVALID_FLOW');

  // 00031 (E029): voltar uma etapa é permitido (±1) e registra histórico —
  // antes era recusado; sair de Concluída segue só pela reabertura.
  db.run('UPDATE tasks SET status = ? WHERE id = ?', [code('tasks.status', 'Revisão'), taskId]);
  const back = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(back.status, 200, JSON.stringify(back.body));
  assert.strictEqual(back.body.task.status, 'Em Progresso');
  const backHistory = db.all(
    "SELECT note FROM task_history WHERE task_id = ? AND action = 'status'", [taskId]
  );
  assert.ok(backHistory.some((row) => row.note === 'Revisão → Em Progresso'), 'voltar registra histórico');

  // 00031 (E029): gestor também move tarefa de prestador (antes: 403) —
  // aqui devolve a tarefa para Revisão para o restante do fluxo.
  const byGestor = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(gestorToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(byGestor.status, 200, JSON.stringify(byGestor.body));
  assert.strictEqual(byGestor.body.task.status, 'Revisão');

  const byOther = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(outToken))
    .send({ status: 'Concluída', text: 'feito' });
  assert.strictEqual(byOther.status, 403);

  // Concluída without text refused (edge case: sem texto → recusa)
  db.run('UPDATE tasks SET status = ? WHERE id = ?', [code('tasks.status', 'Revisão'), taskId]);
  const noText = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Concluída' });
  assert.strictEqual(noText.status, 400);
  assert.match(noText.body.error, /requires text/i);
  assert.strictEqual(noText.body.code, 'TASK_CONCLUSION_TEXT_REQUIRED');

  // completing with text finishes the flow
  const done = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Concluída', text: 'Fundacao concluida com laje' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');
  assert.match(done.body.task.completed_text, /Fundacao/);

  // GET /:id exposes the task + history trail
  const fetched = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(movToken));
  assert.strictEqual(fetched.status, 200);
  assert.ok(fetched.body.history.length >= 2, 'create + status history recorded');

  // prestador list: only own tasks (FR-013 basis)
  const movList = await request(app).get('/api/v2/tasks').set(as(movToken));
  assert.ok(movList.body.tasks.every((t) => t.assignee_id === movId));
  const outList = await request(app).get('/api/v2/tasks').set(as(outToken));
  assert.strictEqual(outList.body.tasks.length, 0);

  // admin list: whole domain
  const adminList = await request(app).get('/api/v2/tasks').set(as(adminToken));
  assert.ok(adminList.body.tasks.some((t) => t.id === taskId));

  // edge case: overdue contract does not block task edits (vencido so sinaliza)
  const overdue = await request(app)
    .post('/api/v2/contracts')
    .set(as(gestorToken))
    .send({ name: 'Vencido Tarefas', start_date: futureDate(-90), forecast_date: futureDate(-2) });
  assert.strictEqual(overdue.status, 201);
  const db2 = getDomainDb(domainId);
  db2.run(
    `INSERT INTO contract_providers(contract_id, user_id) VALUES (?, ?)`,
    [overdue.body.contract.id, movId]
  );
  const lateTask = await request(app)
    .post(`/api/v2/contracts/${overdue.body.contract.id}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Tarefa em vencido', assignee_id: movId });
  assert.strictEqual(lateTask.status, 201);
  const lateMove = await request(app)
    .patch(`/api/v2/tasks/${lateTask.body.task.id}/status`)
    .set(as(movToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(lateMove.status, 200, 'tarefas seguem editáveis em contrato vencido');
});

const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function createTaskToRevisao(title) {
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title, assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;
  for (const status of ['Em Progresso', 'Revisão']) {
    const move = await request(app)
      .patch(`/api/v2/tasks/${taskId}/status`)
      .set(as(movToken))
      .send({ status });
    assert.strictEqual(move.status, 200, JSON.stringify(move.body));
  }
  return taskId;
}

test('FR-011 complete', async () => {
  const taskId = await createTaskToRevisao('Cobertura');

  // edge case: conclusão sem texto → recusa
  const noText = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: '   ', photos: [] });
  assert.strictEqual(noText.status, 400);
  assert.match(noText.body.error, /requires text/i);

  // gestor cannot complete (FR-011: prestador conclui só as suas)
  const byGestor = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(gestorToken))
    .send({ text: 'feito pelo gestor' });
  assert.strictEqual(byGestor.status, 403);

  // another prestador sees the task as invisible (FR-013 applies, asserted here too)
  const byOther = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(outToken))
    .send({ text: 'intruso' });
  assert.strictEqual(byOther.status, 404);

  // completion with text + photo: status, text, disk reference (SC-005)
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({
      text: 'Cobertura pronta',
      photos: [{ filename: 'cobertura.png', dataBase64: TINY_PNG }],
    });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');
  assert.match(done.body.task.completed_text, /Cobertura pronta/);
  assert.strictEqual(done.body.task.photo_count, 1, 'photo recorded');

  // FR-023: DB keeps only a reference; bytes live on disk and are served
  const db = getDomainDb(domainId);
  const photo = db.get('SELECT path FROM task_photos WHERE task_id = ?', [taskId]);
  assert.match(photo.path, /^uploads\//);
  assert.ok(photo.path.length < 100, 'reference only, no payload in DB');
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, path.basename(photo.path))), 'file on disk');
  const served = await request(app).get(`/${photo.path}`);
  assert.strictEqual(served.status, 200, 'fotos visíveis (SC-005)');

  // photos are optional: second task completes with text only
  const taskId2 = await createTaskToRevisao('Impermeabilizacao');
  const textOnly = await request(app)
    .post(`/api/v2/tasks/${taskId2}/complete`)
    .set(as(movToken))
    .send({ text: 'Sem foto, ok' });
  assert.strictEqual(textOnly.status, 200);
  assert.strictEqual(textOnly.body.task.photo_count, 0);

  // completing an already-concluded task is refused (flow guard)
  const again = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'de novo' });
  assert.strictEqual(again.status, 400);
});

test('FR-013 visibility', async () => {
  // give the other prestador their own contract + task
  const db = getDomainDb(domainId);
  const linked = await request(app)
    .post(`/api/v2/contracts/${contractId}/providers`)
    .set(as(gestorToken))
    .send({ user_id: outId });
  assert.ok([200, 201, 409].includes(linked.status), JSON.stringify(linked.body));

  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Vistoria', assignee_id: outId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const otherTaskId = created.body.task.id;

  const movTask = db.get("SELECT id FROM tasks WHERE title = 'Fundacao'");

  // prestador list: only own tasks
  const movList = await request(app).get('/api/v2/tasks').set(as(movToken));
  assert.strictEqual(movList.status, 200);
  assert.ok(movList.body.tasks.length > 0);
  assert.ok(
    movList.body.tasks.every((t) => t.assignee_id === movId),
    'mov sees only own tasks'
  );
  assert.ok(
    !movList.body.tasks.some((t) => t.id === otherTaskId),
    "other prestador's task hidden from mov"
  );

  const outList = await request(app).get('/api/v2/tasks').set(as(outToken));
  assert.ok(outList.body.tasks.every((t) => t.assignee_id === outId));
  assert.ok(outList.body.tasks.some((t) => t.id === otherTaskId));

  // alheia invisível: direct fetch also 404
  const peek = await request(app).get(`/api/v2/tasks/${otherTaskId}`).set(as(movToken));
  assert.strictEqual(peek.status, 404);

  // management: admin/gestor see the whole domain
  const gestorView = await request(app).get(`/api/v2/tasks/${otherTaskId}`).set(as(gestorToken));
  assert.strictEqual(gestorView.status, 200);
  const adminList = await request(app).get('/api/v2/tasks').set(as(adminToken));
  assert.ok(adminList.body.tasks.some((t) => t.id === otherTaskId));
  assert.ok(adminList.body.tasks.some((t) => t.id === movTask.id));

  // prestador contract list: only contracts they are linked to
  const movContracts = await request(app).get('/api/v2/contracts').set(as(movToken));
  const movIds = movContracts.body.contracts.map((c) => c.id);
  const vencido = db.get("SELECT id FROM contracts WHERE name = 'Vencido Tarefas'");
  assert.ok(movIds.includes(vencido.id), 'mov linked to vencido contract');
  assert.ok(!movIds.includes(999999), 'sanity');

  const outContracts = await request(app).get('/api/v2/contracts').set(as(outToken));
  const outIds = outContracts.body.contracts.map((c) => c.id);
  assert.ok(!outIds.includes(vencido.id), 'out not linked to vencido → hidden');
});

// Acceptance stub — plan.md §Acceptance Test Stubs (RED until T012).
test('FR-009 tarefas seguem em atrasado', async () => {
  const created = await request(app)
    .post('/api/v2/contracts')
    .set(as(gestorToken))
    .send({
      name: 'FR-009 Atrasado',
      start_date: futureDate(-30),
      forecast_date: futureDate(-1),
    });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const atrasadoId = created.body.contract.id;
  assert.strictEqual(created.body.contract.status, 'atrasado');

  const linked = await request(app)
    .post(`/api/v2/contracts/${atrasadoId}/providers`)
    .set(as(gestorToken))
    .send({ user_id: movId });
  assert.strictEqual(linked.status, 201, JSON.stringify(linked.body));

  // criação aceita nas mesmas condições de um vigente
  const task = await request(app)
    .post(`/api/v2/contracts/${atrasadoId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Tarefa sobre atrasado', assignee_id: movId });
  assert.strictEqual(task.status, 201, JSON.stringify(task.body));
  const taskId = task.body.task.id;

  // movimentação pelo fluxo segue aceita
  for (const status of ['Em Progresso', 'Revisão']) {
    const move = await request(app)
      .patch(`/api/v2/tasks/${taskId}/status`)
      .set(as(movToken))
      .send({ status });
    assert.strictEqual(move.status, 200, JSON.stringify(move.body));
  }
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'Concluída sobre contrato atrasado' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');

  // tarefa não altera o status derivado do contrato
  const fetched = await request(app).get(`/api/v2/contracts/${atrasadoId}`).set(as(gestorToken));
  assert.strictEqual(fetched.status, 200);
  assert.strictEqual(fetched.body.contract.status, 'atrasado');
});

// Acceptance stubs — plan.md §Acceptance Test Stubs (RED until T003–T005).
test('FR-001 fluxo e conclusão só do prestador vinculado', async () => {
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'FR-001 fluxo', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;
  assert.strictEqual(created.body.task.status, 'A Fazer');

  // fluxo só para frente: A Fazer → Em Progresso → Revisão → Concluída
  const step1 = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(step1.status, 200);
  const skip = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Concluída' });
  assert.strictEqual(skip.status, 400, 'pulo de fluxo recusado');
  const step2 = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(step2.status, 200);

  // admin e gestor não concluem: 403 (só o prestador vinculado)
  for (const [token, label] of [
    [adminToken, 'admin'],
    [gestorToken, 'gestor'],
  ]) {
    const res = await request(app)
      .post(`/api/v2/tasks/${taskId}/complete`)
      .set(as(token))
      .send({ text: 'não é meu ofício' });
    assert.strictEqual(res.status, 403, label);
  }

  // prestador vinculado conclui e o histórico registra a conclusão
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'FR-001 executado' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');

  const db = getDomainDb(domainId);
  const hist = db.all(
    "SELECT action, user_id FROM task_history WHERE task_id = ? AND action = 'complete'",
    [taskId]
  );
  assert.strictEqual(hist.length, 1, 'conclusão no histórico');
  assert.strictEqual(hist[0].user_id, movId, 'autor da conclusão');
});
test('FR-002 conclusão sem texto responde 400', async () => {
  const taskId = await createTaskToRevisao('FR-002 sem texto');
  const db = getDomainDb(domainId);
  const before = db.get(
    'SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?',
    [taskId]
  ).n;

  const res = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: '   ', photos: [] });
  assert.strictEqual(res.status, 400, JSON.stringify(res.body));
  assert.match(res.body.error, /requires text/i);

  // nada muda: status, evidência e histórico intactos
  const row = db.get('SELECT status FROM tasks WHERE id = ?', [taskId]);
  assert.strictEqual(row.status, code('tasks.status', 'Revisão'), 'status preservado');
  const photos = db.get(
    'SELECT COUNT(*) AS n FROM task_photos WHERE task_id = ?',
    [taskId]
  ).n;
  assert.strictEqual(photos, 0, 'sem fotos gravadas');
  const after = db.get(
    'SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?',
    [taskId]
  ).n;
  assert.strictEqual(after, before, 'sem linha nova no histórico');
});
test('FR-003 fotos opcionais gravadas antes da referência', async () => {
  const taskId = await createTaskToRevisao('FR-003 com fotos');
  const photos = Array.from({ length: 10 }, (_, i) => ({
    filename: `fr003-${i}.png`,
    dataBase64: TINY_PNG,
  }));
  const res = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'FR-003 cobertura pronta', photos });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.task.photo_count, 10);

  const db = getDomainDb(domainId);
  const rows = db.all('SELECT path FROM task_photos WHERE task_id = ?', [taskId]);
  assert.strictEqual(rows.length, 10, '10 referências');
  for (const r of rows) {
    assert.match(r.path, /^uploads\//, 'referência relativa, sem bytes');
    assert.ok(
      fs.existsSync(path.join(UPLOAD_DIR, path.basename(r.path))),
      `arquivo gravado antes da referência: ${r.path}`
    );
  }
  const hist = db.all(
    "SELECT COUNT(*) AS n FROM task_history WHERE task_id = ? AND action = 'complete'",
    [taskId]
  );
  assert.strictEqual(hist[0].n, 1, 'conclusão no histórico');

  // 11 fotos → 400 antes de qualquer escrita
  const taskId2 = await createTaskToRevisao('FR-003 onze fotos');
  const many = Array.from({ length: 11 }, () => ({
    filename: 'f.png',
    dataBase64: TINY_PNG,
  }));
  const over = await request(app)
    .post(`/api/v2/tasks/${taskId2}/complete`)
    .set(as(movToken))
    .send({ text: 'dezena', photos: many });
  assert.strictEqual(over.status, 400, JSON.stringify(over.body));
  const row2 = db.get('SELECT status FROM tasks WHERE id = ?', [taskId2]);
  assert.strictEqual(row2.status, code('tasks.status', 'Revisão'), 'status preservado no 400');
  const photos2 = db.get(
    'SELECT COUNT(*) AS n FROM task_photos WHERE task_id = ?',
    [taskId2]
  ).n;
  assert.strictEqual(photos2, 0, 'nenhuma foto gravada');
});

// Acceptance stubs — plan.md §Acceptance Test Stubs (RED until T008–T009).
test('FR-005 reabertura sem motivo responde 400', async () => {
  const taskId = await createTaskToRevisao('FR-005 reabertura');
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'concluída para reabrir' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));

  const db = getDomainDb(domainId);
  const before = db.get(
    'SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?',
    [taskId]
  ).n;

  for (const motivo of ['', '   ']) {
    const res = await request(app)
      .post(`/api/v2/tasks/${taskId}/reopen`)
      .set(as(gestorToken))
      .send({ motivo });
    assert.strictEqual(res.status, 400, JSON.stringify(res.body));
    assert.match(res.body.error, /motivo/i);
  }

  // 400 antes de qualquer escrita: status e histórico intactos
  const row = db.get('SELECT status FROM tasks WHERE id = ?', [taskId]);
  assert.strictEqual(row.status, code('tasks.status', 'Concluída'), 'status preservado');
  const after = db.get(
    'SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?',
    [taskId]
  ).n;
  assert.strictEqual(after, before, 'sem linha nova no histórico');
});
test('FR-006 histórico de reabertura com autor e motivo', async () => {
  const taskId = await createTaskToRevisao('FR-006 reabertura justificada');
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'concluída antes da correção' });
  assert.strictEqual(done.status, 200);

  // prestador não reabre: 403
  const byPrestador = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(movToken))
    .send({ motivo: 'quero reabrir' });
  assert.strictEqual(byPrestador.status, 403);

  // gestor reabre: volta ao fluxo e grava ação, autor, motivo e data
  const reopened = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(gestorToken))
    .send({ motivo: 'rebite mal fixado' });
  assert.strictEqual(reopened.status, 200, JSON.stringify(reopened.body));
  assert.strictEqual(reopened.body.task.status, 'Em Progresso');

  const db = getDomainDb(domainId);
  const gestorId = db.get("SELECT id FROM users WHERE email = 'guto@zeta.test'").id;
  const rows = db.all(
    "SELECT action, user_id, note, created_at FROM task_history WHERE task_id = ? AND action = 'reopen'",
    [taskId]
  );
  assert.strictEqual(rows.length, 1, 'uma reabertura no histórico');
  assert.strictEqual(rows[0].user_id, gestorId, 'autor da reabertura');
  assert.strictEqual(rows[0].note, 'rebite mal fixado', 'motivo registrado');
  assert.ok(rows[0].created_at, 'data registrada');

  // admin também reabre (autoridade admin/gestor): leva de volta até Revisão
  const backToRevisao = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(backToRevisao.status, 200, JSON.stringify(backToRevisao.body));
  const done2 = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'concluída de novo' });
  assert.strictEqual(done2.status, 200);
  const byAdmin = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(adminToken))
    .send({ motivo: 'inspeção reprovou a correção' });
  assert.strictEqual(byAdmin.status, 200, JSON.stringify(byAdmin.body));
  const all = db.all(
    "SELECT COUNT(*) AS n FROM task_history WHERE task_id = ? AND action = 'reopen'",
    [taskId]
  );
  assert.strictEqual(all[0].n, 2, 'segunda reabertura registrada');
});

// Acceptance stubs — plan.md §Acceptance Test Stubs (RED until T017–T018).
// FR-010 (E003, AD-002): domainId estrangeiro → 403 nos três roteadores,
// antes de qualquer leitura ou escrita.
test('FR-010 domainId estrangeiro 403 nos três roteadores', async () => {
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'FR-010 escopo', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;
  const foreign = domainId + 1000;

  const rotas = [
    ['tasks', `/api/v2/tasks?domainId=${foreign}`],
    ['comments', `/api/v2/tasks/${taskId}/comments?domainId=${foreign}`],
    ['attachments', `/api/v2/tasks/${taskId}/attachments?domainId=${foreign}`],
  ];
  for (const [label, url] of rotas) {
    const res = await request(app).get(url).set(as(gestorToken));
    assert.strictEqual(res.status, 403, `${label}: ${JSON.stringify(res.body)}`);
    assert.match(res.body.error, /forbidden/i);
  }

  // escrita também passa pelo guarda: POST com domainId estrangeiro → 403
  const write = await request(app)
    .post(`/api/v2/tasks/${taskId}/comments?domainId=${foreign}`)
    .set(as(movToken))
    .send({ body: 'não deve gravar' });
  assert.strictEqual(write.status, 403);

  // domínio do próprio token continua liberado
  const own = await request(app).get(`/api/v2/tasks?domainId=${domainId}`).set(as(gestorToken));
  assert.strictEqual(own.status, 200);
  const plain = await request(app).get(`/api/v2/tasks/${taskId}/comments`).set(as(gestorToken));
  assert.strictEqual(plain.status, 200);
});
// FR-011 (E003): o prestador só enxerga as próprias tarefas na leitura.
test('FR-011 prestador só enxerga as próprias tarefas', async () => {
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'FR-011 restrito', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;

  // Otávio (outToken) não enxerga a tarefa de Mila: 404 esconde existência
  const other = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(outToken));
  assert.strictEqual(other.status, 404);

  // a lista do Otávio não expõe a tarefa de terceiros
  const list = await request(app).get('/api/v2/tasks').set(as(outToken));
  assert.strictEqual(list.status, 200);
  assert.ok(
    !list.body.tasks.some((t) => t.id === taskId),
    'tarefa alheia fora da lista do prestador'
  );
  // a lista da própria Mila segue trazendo a tarefa
  const mine = await request(app).get('/api/v2/tasks').set(as(movToken));
  assert.ok(mine.body.tasks.some((t) => t.id === taskId), 'tarefa própria visível');

  // admin/gestor seguem vendo o domínio inteiro
  const byGestor = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(gestorToken));
  assert.strictEqual(byGestor.status, 200);

  // contrato de exportação: canSeeTask exposto e correto no roteador
  const tasksRouter = require('./tasks');
  assert.strictEqual(typeof tasksRouter.canSeeTask, 'function');
  assert.strictEqual(
    tasksRouter.canSeeTask({ role: 'prestador', id: outId }, { assignee_id: movId }),
    false
  );
  assert.strictEqual(
    tasksRouter.canSeeTask({ role: 'prestador', id: movId }, { assignee_id: movId }),
    true
  );
  assert.strictEqual(tasksRouter.canSeeTask({ role: 'gestor', id: 1 }, { assignee_id: movId }), true);
});

// ---- E010 (00012): avisos por e-mail — rotas de tarefa com SMTP vivo ----
// Copia mínima do servidor fake de services/email.test.js (padrão do projeto):
// 220/250 EHLO·MAIL·RCPT, 354 em DATA, 221 em QUIT, porta efêmera.
const net = require('node:net');
function startFakeSmtp() {
  const messages = [];
  // E010 T008: sessões TCP contadas para provar zero conexão no modo inerte.
  const state = { sessions: 0 };
  const server = net.createServer((sock) => {
    state.sessions += 1;
    let buf = '';
    let inData = false;
    sock.write('220 localhost ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk;
      if (inData) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end !== -1) {
          messages.push(buf.slice(0, end));
          buf = buf.slice(end + 5);
          inData = false;
          sock.write('250 2.0.0 queued\r\n');
        }
        return;
      }
      let i;
      while ((i = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (line.startsWith('EHLO')) sock.write('250-localhost\r\n250 SIZE 10000000\r\n');
        else if (line.startsWith('MAIL')) sock.write('250 2.1.0 Ok\r\n');
        else if (line.startsWith('RCPT')) sock.write('250 2.1.5 Ok\r\n');
        else if (line.startsWith('DATA')) {
          inData = true;
          sock.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (line.startsWith('QUIT')) {
          sock.write('221 2.0.0 Bye\r\n');
          sock.end();
        }
      }
    });
    sock.on('error', () => {});
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, messages, state, port: server.address().port });
    });
  });
}

// E010 T004 (SC-001): com SMTP configurado e vivo, atribuição, conclusão e
// reabertura preservam as respostas 200/201 e entregam seus e-mails — o canal
// opcional não muda o contrato das rotas.
test('E010 FR-001: rotas de tarefa preservam 200/201 com SMTP vivo', async () => {
  const smtp = await startFakeSmtp();
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(smtp.port);
  try {
    const created = await request(app)
      .post(`/api/v2/contracts/${contractId}/tasks`)
      .set(as(gestorToken))
      .send({ title: 'E010 SMTP vivo', assignee_id: movId });
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));

    for (const status of ['Em Progresso', 'Revisão']) {
      const move = await request(app)
        .patch(`/api/v2/tasks/${created.body.task.id}/status`)
        .set(as(movToken))
        .send({ status });
      assert.strictEqual(move.status, 200, JSON.stringify(move.body));
    }

    const done = await request(app)
      .post(`/api/v2/tasks/${created.body.task.id}/complete`)
      .set(as(movToken))
      .send({ text: 'Fluxo completo com SMTP vivo' });
    assert.strictEqual(done.status, 200, JSON.stringify(done.body));

    const reopened = await request(app)
      .post(`/api/v2/tasks/${created.body.task.id}/reopen`)
      .set(as(gestorToken))
      .send({ motivo: 'ajuste pos inspecao' });
    assert.strictEqual(reopened.status, 200, JSON.stringify(reopened.body));

    assert.ok(
      smtp.messages.length >= 3,
      `assignment+completion+reopening entregues (${smtp.messages.length})`
    );
    const body = smtp.messages.join('\n--\n');
    assert.ok(body.includes('Evento: assignment'), 'mensagem de atribuição capturada');
    assert.ok(body.includes('Evento: completion'), 'mensagem de conclusão capturada');
    assert.ok(body.includes('Evento: reopening'), 'mensagem de reabertura capturada');
  } finally {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    smtp.server.close();
  }
});

// E010 T008 (FR-004/SC-004): modo inerte — servidor fake ao vivo, nenhum
// SMTP_* no ambiente. Os quatro eventos respondem 200/201, nenhum erro sobe
// e nenhuma conexão TCP é aberta (sessions === 0).
test('E010 FR-004: rotas de tarefa respondem 200/201 sem SMTP_* (zero conexões)', async () => {
  const smtp = await startFakeSmtp();
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_PORT;
  try {
    const created = await request(app)
      .post(`/api/v2/contracts/${contractId}/tasks`)
      .set(as(gestorToken))
      .send({ title: 'E010 inerte rotas', assignee_id: movId });
    assert.strictEqual(created.status, 201, JSON.stringify(created.body));
    const taskId = created.body.task.id;

    for (const status of ['Em Progresso', 'Revisão']) {
      const move = await request(app)
        .patch(`/api/v2/tasks/${taskId}/status`)
        .set(as(movToken))
        .send({ status });
      assert.strictEqual(move.status, 200, JSON.stringify(move.body));
    }
    const done = await request(app)
      .post(`/api/v2/tasks/${taskId}/complete`)
      .set(as(movToken))
      .send({ text: 'concluida sem smtp' });
    assert.strictEqual(done.status, 200, JSON.stringify(done.body));
    const reopened = await request(app)
      .post(`/api/v2/tasks/${taskId}/reopen`)
      .set(as(gestorToken))
      .send({ motivo: 'reaberta sem smtp' });
    assert.strictEqual(reopened.status, 200, JSON.stringify(reopened.body));

    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.strictEqual(smtp.messages.length, 0, 'nenhuma mensagem entregue');
    assert.strictEqual(smtp.state.sessions, 0, 'SC-004: nenhuma conexao aberta sem SMTP_*');
  } finally {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    smtp.server.close();
  }
});

// ---- 00014: manutenção de tarefas e aprovação do gestor ---------------------
// Acceptance tests — plan.md §Acceptance Test Stubs (T005/T006/T008/T009).
test('FR-030 aprovação do gestor fecha Revisão', async () => {
  // aprovação: Revisão → Concluída
  const taskId = await createTaskToRevisao('FR-030 aprovação');
  const approved = await request(app)
    .post(`/api/v2/tasks/${taskId}/approve`)
    .set(as(gestorToken));
  assert.strictEqual(approved.status, 200, JSON.stringify(approved.body));
  assert.strictEqual(approved.body.task.status, 'Concluída');

  // decisão fora de Revisão → 400 sem escrita
  const again = await request(app)
    .post(`/api/v2/tasks/${taskId}/approve`)
    .set(as(gestorToken));
  assert.strictEqual(again.status, 400, JSON.stringify(again.body));
  assert.strictEqual(again.body.code, 'TASK_DECISION_STATUS_REQUIRED');
  const db = getDomainDb(domainId);
  assert.strictEqual(
    db.get('SELECT status FROM tasks WHERE id = ?', [taskId]).status,
    code('tasks.status', 'Concluída'),
    'status intacto no 400'
  );

  // auto-conclusão do prestador (00005 FR-001) permanece inalterada
  const own = await createTaskToRevisao('FR-030 auto-conclusão');
  const done = await request(app)
    .post(`/api/v2/tasks/${own}/complete`)
    .set(as(movToken))
    .send({ text: 'concluída pelo prestador' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');
});

test('FR-031 decisão registra autor/tipo/motivo/data', async () => {
  const db = getDomainDb(domainId);
  const gestorId = db.get("SELECT id FROM users WHERE email = 'guto@zeta.test'").id;

  // aprovação: autor, data e tipo no histórico (exposto por GET /tasks/:id)
  const t1 = await createTaskToRevisao('FR-031 aprovação');
  const approved = await request(app)
    .post(`/api/v2/tasks/${t1}/approve`)
    .set(as(gestorToken));
  assert.strictEqual(approved.status, 200, JSON.stringify(approved.body));
  const view1 = await request(app).get(`/api/v2/tasks/${t1}`).set(as(gestorToken));
  assert.strictEqual(view1.status, 200);
  const approveEntry = view1.body.history.find((h) => h.action === 'approve');
  assert.ok(approveEntry, 'aprovação no histórico');
  assert.strictEqual(approveEntry.user_id, gestorId, 'autor da aprovação');
  assert.match(approveEntry.user_name, /Guto/, 'nome do autor exposto');
  assert.ok(approveEntry.created_at, 'data da aprovação');

  // rejeição: volta a Em Progresso e o prestador lê motivo + autor no detalhe
  const t2 = await createTaskToRevisao('FR-031 rejeição');
  const rejected = await request(app)
    .post(`/api/v2/tasks/${t2}/reject`)
    .set(as(gestorToken))
    .send({ motivo: 'acabamento abaixo do padrão' });
  assert.strictEqual(rejected.status, 200, JSON.stringify(rejected.body));
  assert.strictEqual(rejected.body.task.status, 'Em Progresso');

  const view2 = await request(app).get(`/api/v2/tasks/${t2}`).set(as(movToken));
  assert.strictEqual(view2.status, 200, 'prestador vê o detalhe da própria tarefa');
  const rejectEntry = view2.body.history.find((h) => h.action === 'reject');
  assert.ok(rejectEntry, 'rejeição no histórico');
  assert.strictEqual(rejectEntry.user_id, gestorId, 'autor da rejeição');
  assert.match(rejectEntry.user_name, /Guto/, 'nome do autor exposto');
  assert.strictEqual(rejectEntry.note, 'acabamento abaixo do padrão', 'motivo registrado');
  assert.ok(rejectEntry.created_at, 'data da rejeição');
});

test('FR-032 rejeição sem motivo 400; papel 403', async () => {
  const db = getDomainDb(domainId);

  // rejeição sem motivo → 400 e nada muda (status e histórico intactos)
  const taskId = await createTaskToRevisao('FR-032 sem motivo');
  const before = db.get('SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?', [taskId]).n;
  for (const body of [{ motivo: '' }, { motivo: '   ' }, {}]) {
    const res = await request(app)
      .post(`/api/v2/tasks/${taskId}/reject`)
      .set(as(gestorToken))
      .send(body);
    assert.strictEqual(res.status, 400, JSON.stringify(body));
    assert.strictEqual(res.body.code, 'TASK_REJECT_REASON_REQUIRED');
  }
  assert.strictEqual(
    db.get('SELECT status FROM tasks WHERE id = ?', [taskId]).status,
    code('tasks.status', 'Revisão'),
    'status preservado'
  );
  const after = db.get('SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?', [taskId]).n;
  assert.strictEqual(after, before, 'sem linha nova no histórico');

  // papel diverso do gestor → 403 (admin também não decide)
  const sys = await request(app)
    .post('/api/v2/auth/login')
    .send({ email: SYS_EMAIL, password: SYS_PASSWORD });
  assert.strictEqual(sys.status, 200, JSON.stringify(sys.body));
  for (const [token, who] of [
    [movToken, 'prestador'],
    [adminToken, 'admin'],
    [sys.body.token, 'system_admin'],
  ]) {
    const approve = await request(app)
      .post(`/api/v2/tasks/${taskId}/approve`)
      .set(as(token));
    assert.strictEqual(approve.status, 403, `approve/${who}`);
    const reject = await request(app)
      .post(`/api/v2/tasks/${taskId}/reject`)
      .set(as(token))
      .send({ motivo: 'não decidido' });
    assert.strictEqual(reject.status, 403, `reject/${who}`);
  }

  // decisão fora de Revisão → 400 sem escrita, nos dois endpoints
  const outside = await createTaskToRevisao('FR-032 fora de revisão');
  db.run('UPDATE tasks SET status = ? WHERE id = ?', [code('tasks.status', 'Em Progresso'), outside]);
  const approveOut = await request(app)
    .post(`/api/v2/tasks/${outside}/approve`)
    .set(as(gestorToken));
  assert.strictEqual(approveOut.status, 400, JSON.stringify(approveOut.body));
  assert.strictEqual(approveOut.body.code, 'TASK_DECISION_STATUS_REQUIRED');
  const rejectOut = await request(app)
    .post(`/api/v2/tasks/${outside}/reject`)
    .set(as(gestorToken))
    .send({ motivo: 'fora de revisão' });
  assert.strictEqual(rejectOut.status, 400, JSON.stringify(rejectOut.body));
  assert.strictEqual(rejectOut.body.code, 'TASK_DECISION_STATUS_REQUIRED');
  assert.strictEqual(
    db.get('SELECT status FROM tasks WHERE id = ?', [outside]).status,
    code('tasks.status', 'Em Progresso'),
    'decisão recusada não escreve'
  );
});

test('FR-033 manutenção admin/gestor; prestador 403', async () => {
  const taskId = await createTaskToRevisao('FR-033 manutenção');
  const db = getDomainDb(domainId);

  // prestador e system_admin não têm manutenção → 403 sem alteração
  const sys = await request(app)
    .post('/api/v2/auth/login')
    .send({ email: SYS_EMAIL, password: SYS_PASSWORD });
  assert.strictEqual(sys.status, 200);
  for (const [token, who] of [
    [movToken, 'prestador'],
    [sys.body.token, 'system_admin'],
  ]) {
    const res = await request(app)
      .post(`/api/v2/tasks/${taskId}/maintenance`)
      .set(as(token))
      .send({ status: 'A Fazer', motivo: 'sem permissão' });
    assert.strictEqual(res.status, 403, who);
  }
  assert.strictEqual(
    db.get('SELECT status FROM tasks WHERE id = ?', [taskId]).status,
    code('tasks.status', 'Revisão'),
    '403 sem alteração'
  );

  // status fora dos quatro → 400
  const badStatus = await request(app)
    .post(`/api/v2/tasks/${taskId}/maintenance`)
    .set(as(gestorToken))
    .send({ status: 'Bloqueada', motivo: 'x' });
  assert.strictEqual(badStatus.status, 400, JSON.stringify(badStatus.body));
  assert.strictEqual(badStatus.body.code, 'TASK_MAINTENANCE_STATUS_REQUIRED');

  // sem motivo → 400 antes de qualquer escrita
  const noMotivo = await request(app)
    .post(`/api/v2/tasks/${taskId}/maintenance`)
    .set(as(adminToken))
    .send({ status: 'A Fazer' });
  assert.strictEqual(noMotivo.status, 400, JSON.stringify(noMotivo.body));
  assert.strictEqual(noMotivo.body.code, 'TASK_MAINTENANCE_REASON_REQUIRED');

  // repetido (igual ao estado atual) → 200: só o histórico é gravado, a linha
  // da tarefa não muda (completed_* de uma Concluída não é limpo por acidente)
  const same = await request(app)
    .post(`/api/v2/tasks/${taskId}/maintenance`)
    .set(as(adminToken))
    .send({ status: 'Revisão', motivo: 'mesmo estado' });
  assert.strictEqual(same.status, 200, JSON.stringify(same.body));
  assert.strictEqual(same.body.task.status, 'Revisão');
  assert.strictEqual(
    db.get('SELECT status FROM tasks WHERE id = ?', [taskId]).status,
    code('tasks.status', 'Revisão'),
    'mesmo estado não altera a tarefa'
  );
  const sameNote = db.get(
    "SELECT note FROM task_history WHERE task_id = ? AND action = 'maintain' ORDER BY id DESC LIMIT 1",
    [taskId]
  );
  assert.strictEqual(sameNote.note, 'Revisão: mesmo estado', 'nota do mesmo estado');

  // admin muda fora da sequência nominal: Revisão → A Fazer
  const byAdmin = await request(app)
    .post(`/api/v2/tasks/${taskId}/maintenance`)
    .set(as(adminToken))
    .send({ status: 'A Fazer', motivo: 'reabrir escopo' });
  assert.strictEqual(byAdmin.status, 200, JSON.stringify(byAdmin.body));
  assert.strictEqual(byAdmin.body.task.status, 'A Fazer');

  // gestor salta direto: A Fazer → Concluída
  const byGestor = await request(app)
    .post(`/api/v2/tasks/${taskId}/maintenance`)
    .set(as(gestorToken))
    .send({ status: 'Concluída', motivo: 'correção de estado' });
  assert.strictEqual(byGestor.status, 200, JSON.stringify(byGestor.body));
  assert.strictEqual(byGestor.body.task.status, 'Concluída');
});

test('FR-034 manutenção registra autor/estados/motivo', async () => {
  const db = getDomainDb(domainId);
  const gestorId = db.get("SELECT id FROM users WHERE email = 'guto@zeta.test'").id;
  const taskId = await createTaskToRevisao('FR-034 histórico');

  const res = await request(app)
    .post(`/api/v2/tasks/${taskId}/maintenance`)
    .set(as(gestorToken))
    .send({ status: 'Em Progresso', motivo: 'estado errado após a visita' });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.task.status, 'Em Progresso');

  const entry = db.get(
    `SELECT action, user_id, note, created_at FROM task_history
     WHERE task_id = ? AND action = 'maintain'`,
    [taskId]
  );
  assert.ok(entry, 'manutenção no histórico');
  assert.strictEqual(entry.user_id, gestorId, 'autor da manutenção');
  assert.strictEqual(
    entry.note,
    'Revisão → Em Progresso: estado errado após a visita',
    'estado anterior, novo estado e motivo'
  );
  assert.ok(entry.created_at, 'data da manutenção');

  // saída de Concluída espelha reopenTask e limpa completed_* (HINT-003)
  const doneTask = await createTaskToRevisao('FR-034 saindo de Concluída');
  const done = await request(app)
    .post(`/api/v2/tasks/${doneTask}/complete`)
    .set(as(movToken))
    .send({ text: 'concluída para corrigir' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  const back = await request(app)
    .post(`/api/v2/tasks/${doneTask}/maintenance`)
    .set(as(adminToken))
    .send({ status: 'Em Progresso', motivo: 'classificação indevida' });
  assert.strictEqual(back.status, 200, JSON.stringify(back.body));
  const row = db.get(
    'SELECT status, completed_text, completed_at, completed_by FROM tasks WHERE id = ?',
    [doneTask]
  );
  assert.strictEqual(row.status, code('tasks.status', 'Em Progresso'));
  assert.strictEqual(row.completed_text, null, 'completed_text limpo na saída');
  assert.strictEqual(row.completed_at, null, 'completed_at limpo na saída');
  assert.strictEqual(row.completed_by, null, 'completed_by limpo na saída');
});

test('FR-035 domínio estrangeiro/suspenso 403', async () => {
  const db = getDomainDb(domainId);
  const taskId = await createTaskToRevisao('FR-035 guards');
  const foreign = domainId + 1000;

  // domainId estrangeiro → 403 do scopeDomain antes de qualquer consulta
  for (const [route, body] of [
    ['approve', {}],
    ['reject', { motivo: 'não deve gravar' }],
    ['maintenance', { status: 'A Fazer', motivo: 'não deve gravar' }],
  ]) {
    const res = await request(app)
      .post(`/api/v2/tasks/${taskId}/${route}?domainId=${foreign}`)
      .set(as(gestorToken))
      .send(body);
    assert.strictEqual(res.status, 403, `${route}: ${JSON.stringify(res.body)}`);
    assert.match(res.body.error, /forbidden/i);
  }
  assert.strictEqual(
    db.get('SELECT status FROM tasks WHERE id = ?', [taskId]).status,
    code('tasks.status', 'Revisão'),
    '403 estrangeiro sem escrita'
  );
  const decided = db.get(
    `SELECT COUNT(*) AS n FROM task_history
     WHERE task_id = ? AND action IN ('approve','reject','maintain')`,
    [taskId]
  ).n;
  assert.strictEqual(decided, 0, 'nenhuma decisão gravada');

  // domínio suspenso → 403 na autenticação, antes do handler
  const sys = await request(app)
    .post('/api/v2/auth/login')
    .send({ email: SYS_EMAIL, password: SYS_PASSWORD });
  assert.strictEqual(sys.status, 200);
  const enabled = await request(app)
    .post('/api/v2/domains/enable')
    .set(as(sys.body.token))
    .send({
      name: 'Zeta Suspenso',
      adminName: 'Zuleica',
      adminEmail: 'zuleica@suspenso.test',
      adminPassword: 'Secret1!',
    });
  assert.strictEqual(enabled.status, 201, JSON.stringify(enabled.body));
  const suspId = enabled.body.domain.id;
  const suspAdmin = await login('zuleica@suspenso.test', 'Secret1!', suspId);

  const suspDb = getDomainDb(suspId);
  suspDb.run(
    "INSERT INTO contracts(name, start_date, forecast_date) VALUES ('C suspenso', '2026-01-01', '2026-12-31')"
  );
  suspDb.run("INSERT INTO tasks(contract_id, title) VALUES (1, 'Tarefa suspensa')");
  const suspTask = suspDb.get('SELECT id, status FROM tasks WHERE title = ?', ['Tarefa suspensa']);

  const suspended = await request(app)
    .post(`/api/v2/domains/${suspId}/suspend`)
    .set(as(sys.body.token));
  assert.strictEqual(suspended.status, 200, JSON.stringify(suspended.body));

  for (const [route, body] of [
    ['approve', {}],
    ['reject', { motivo: 'não deve gravar' }],
    ['maintenance', { status: 'A Fazer', motivo: 'não deve gravar' }],
  ]) {
    const res = await request(app)
      .post(`/api/v2/tasks/${suspTask.id}/${route}`)
      .set(as(suspAdmin))
      .send(body);
    assert.strictEqual(res.status, 403, `suspenso ${route}: ${JSON.stringify(res.body)}`);
    assert.match(res.body.error, /suspended/i);
  }
  assert.strictEqual(
    suspDb.get('SELECT status FROM tasks WHERE id = ?', [suspTask.id]).status,
    suspTask.status,
    'tarefa intata no domínio suspenso'
  );
  assert.strictEqual(
    suspDb.get('SELECT COUNT(*) AS n FROM task_history WHERE task_id = ?', [suspTask.id]).n,
    0,
    'sem histórico novo'
  );
});

// 00016 FR-047 (stub do plano → GREEN): visitante vê só as tarefas do contrato
// do convite; fora do escopo → 404, demais rotas fora da matriz → 403.
test('FR-047 visitante vê só tarefas do contrato do convite', async () => {
  const sys = await request(app).post('/api/v2/auth/login').send({ email: SYS_EMAIL, password: SYS_PASSWORD });
  const enabled = await request(app)
    .post('/api/v2/domains/enable')
    .set(as(sys.body.token))
    .send({
      name: 'E015 Escopo',
      adminName: 'Admin Escopo',
      adminEmail: 'adm@escopo.e015.test',
      adminPassword: 'Secret1!',
    });
  assert.strictEqual(enabled.status, 201, JSON.stringify(enabled.body));
  const did = enabled.body.domain.id;
  const adm = await login('adm@escopo.e015.test', 'Secret1!', did);
  const db = getDomainDb(did);
  for (const [name, status] of [['C-visivel', 1], ['C-fora', 1]]) {
    db.run(
      'INSERT INTO contracts(name, start_date, forecast_date, status) VALUES (?, ?, ?, ?)',
      [name, '2026-01-01', '2026-12-31', status]
    );
  }
  const c1 = db.get("SELECT id FROM contracts WHERE name = 'C-visivel'").id;
  const c2 = db.get("SELECT id FROM contracts WHERE name = 'C-fora'").id;
  db.run("INSERT INTO tasks(contract_id, title) VALUES (?, 'Dentro')", [c1]);
  db.run("INSERT INTO tasks(contract_id, title) VALUES (?, 'Fora')", [c2]);
  const tIn = db.get("SELECT id FROM tasks WHERE title = 'Dentro'").id;
  const tOut = db.get("SELECT id FROM tasks WHERE title = 'Fora'").id;

  const invite = await request(app)
    .post('/api/v2/invites')
    .set(as(adm))
    .send({ contract_id: c1, validity: '7d' });
  assert.strictEqual(invite.status, 201, JSON.stringify(invite.body));
  const reg = await request(app)
    .post(`/api/v2/invites/${invite.body.token}/register`)
    .send({ name: 'Visitante Escopo', email: 'vis@escopo.e015.test', password: 'Secret1!' });
  assert.strictEqual(reg.status, 201, JSON.stringify(reg.body));
  const vis = await login('vis@escopo.e015.test', 'Secret1!', did);

  const list = await request(app).get('/api/v2/tasks').set(as(vis));
  assert.strictEqual(list.status, 200, JSON.stringify(list.body));
  assert.deepStrictEqual(list.body.tasks.map((t) => t.id), [tIn], 'só tarefas do contrato');
  const detailOut = await request(app).get(`/api/v2/tasks/${tOut}`).set(as(vis));
  assert.strictEqual(detailOut.status, 404, 'fora do contrato → 404');
  const detailIn = await request(app).get(`/api/v2/tasks/${tIn}`).set(as(vis));
  assert.strictEqual(detailIn.status, 200);

  // Demais rotas fora da matriz: visitante não edita tarefas.
  const patch = await request(app)
    .patch(`/api/v2/tasks/${tIn}/status`)
    .set(as(vis))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(patch.status, 403);
});

// E021 (FR-086): atribuição e reatribuição usam a mesma guarda, sem gravar
// tarefa nem histórico na recusa.
test('FR-086 atribuicao recusa sem documento vigente e nao grava historico', async () => {
  const db = getDomainDb(domainId);
  const aso = code('provider_documents.document_type', 'ASO');
  const provider = code('purpose_document_requirements.applies_to', 'provider');
  db.run(
    'INSERT INTO purpose_document_requirements(purpose_id, document_type, applies_to, active) VALUES (NULL, ?, ?, 1)',
    [aso, provider]
  );
  const before = db.get('SELECT COUNT(*) AS c FROM tasks').c;
  const historyBefore = db.get('SELECT COUNT(*) AS c FROM task_history').c;

  const refused = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'E021 Sem ASO', assignee_id: movId });
  assert.strictEqual(refused.status, 400, JSON.stringify(refused.body));
  assert.strictEqual(refused.body.code, 'PROVIDER_DOCUMENTS_MISSING');
  assert.ok(Array.isArray(refused.body.missing) && refused.body.missing.length > 0);
  assert.strictEqual(db.get('SELECT COUNT(*) AS c FROM tasks').c, before);
  assert.strictEqual(db.get('SELECT COUNT(*) AS c FROM task_history').c, historyBefore);

  db.run(
    `INSERT INTO provider_documents(provider_id, document_type, number, path, valid_until, reviewed_by, reviewed_at)
     VALUES (?, ?, 'ASO-OK', 'uploads/aso.pdf', ?, ?, date('now'))`,
    [movId, aso, futureDate(30), movId]
  );
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'E021 Com ASO', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));

  const reassigned = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'E021 Reatribuicao', assignee_id: outId });
  assert.strictEqual(reassigned.status, 400, JSON.stringify(reassigned.body));
  assert.strictEqual(reassigned.body.code, 'PROVIDER_DOCUMENTS_MISSING');
});

// --- 00028 E026: rodada de checklist no envio para Revisão ----------------
// Acceptance stubs per plan.md ## Acceptance Test Stubs: FR-131 review send
// requires round · FR-132 photo item validated before write · FR-133 no model
// keeps flow · FR-135 resend replaces the round.

let chkPurposeId;
let chkContractId;

async function ensureChecklistContract() {
  if (chkContractId) return chkContractId;
  const purpose = await request(app)
    .post('/api/v2/purposes')
    .set(as(adminToken))
    .send({ name: 'Checklist Fundacao' });
  assert.strictEqual(purpose.status, 201, JSON.stringify(purpose.body));
  chkPurposeId = purpose.body.finalidade.id;
  const contract = await request(app)
    .post('/api/v2/contracts')
    .set(as(gestorToken))
    .send({
      name: 'Obra Checklist',
      start_date: futureDate(-5),
      forecast_date: futureDate(60),
      purpose_id: chkPurposeId,
    });
  assert.strictEqual(contract.status, 201, JSON.stringify(contract.body));
  chkContractId = contract.body.contract.id;
  const linked = await request(app)
    .post(`/api/v2/contracts/${chkContractId}/providers`)
    .set(as(gestorToken))
    .send({ user_id: movId });
  assert.strictEqual(linked.status, 201);
  return chkContractId;
}

// Modelo com 2 obrigatórios (texto + foto), ativado. Cada chamada substitui o
// modelo inteiro — os ids válidos são os da resposta (FR-136 preserva os antigos).
async function installChecklistModel() {
  await ensureChecklistContract();
  const saved = await request(app)
    .put(`/api/v2/purposes/${chkPurposeId}/checklist`)
    .set(as(gestorToken))
    .send({
      items: [
        { label: 'Evidência', kind: 'text', required: true, position: 0 },
        { label: 'Foto', kind: 'photo', required: true, position: 1 },
      ],
    });
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.body));
  const on = await request(app)
    .patch(`/api/v2/purposes/${chkPurposeId}/checklist/status`)
    .set(as(gestorToken))
    .send({ active: true });
  assert.strictEqual(on.status, 200, JSON.stringify(on.body));
  return {
    textItemId: saved.body.checklist.items[0].id,
    photoItemId: saved.body.checklist.items[1].id,
  };
}

async function newChecklistTask(title) {
  await ensureChecklistContract();
  const created = await request(app)
    .post(`/api/v2/contracts/${chkContractId}/tasks`)
    .set(as(gestorToken))
    .send({ title, assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;
  const start = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(start.status, 200, JSON.stringify(start.body));
  return taskId;
}

function checklistRound(textItemId, photoItemId, text) {
  return [
    { item_id: textItemId, text },
    { item_id: photoItemId, photo: { filename: 'evidencia.png', dataBase64: TINY_PNG } },
  ];
}

test('FR-131 review send requires round', async () => {
  const { textItemId, photoItemId } = await installChecklistModel();
  const taskId = await newChecklistTask('FR-131 round obrigatorio');

  // sem a rodada → 400 com a lista completa dos obrigatórios; status intacto
  const noRound = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(noRound.status, 400, JSON.stringify(noRound.body));
  assert.strictEqual(noRound.body.code, 'CHECKLIST_RESPONSES_MISSING');
  assert.deepStrictEqual(
    [...noRound.body.missing].sort((a, b) => a - b),
    [textItemId, photoItemId].sort((a, b) => a - b)
  );
  const afterFail = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(movToken));
  assert.strictEqual(afterFail.body.task.status, 'Em Progresso');

  // round parcial → só o faltante
  const partial = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: [{ item_id: textItemId, text: 'ok' }] });
  assert.strictEqual(partial.status, 400, JSON.stringify(partial.body));
  assert.strictEqual(partial.body.code, 'CHECKLIST_RESPONSES_MISSING');
  assert.deepStrictEqual(partial.body.missing, [photoItemId]);

  // item fora do modelo vigente → código estável aditivo
  const unknown = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({
      status: 'Revisão',
      checklist: [...checklistRound(textItemId, photoItemId, 'ok'), { item_id: 999999, text: 'x' }],
    });
  assert.strictEqual(unknown.status, 400);
  assert.strictEqual(unknown.body.code, 'CHECKLIST_ITEM_UNKNOWN');

  // round completo → 200 e a rodada gravada
  const ok = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: checklistRound(textItemId, photoItemId, 'primeira rodada') });
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
  assert.strictEqual(ok.body.task.status, 'Revisão');
  const saved = await request(app).get(`/api/v2/tasks/${taskId}/checklist`).set(as(movToken));
  assert.strictEqual(saved.body.responses.length, 2);

  // sem respostas (rodada removida), qualquer caminho de conclusão recusa
  const db = getDomainDb(domainId);
  db.run('DELETE FROM checklist_responses WHERE task_id = ?', [taskId]);

  const patchDone = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Concluída', text: 'sem rodada' });
  assert.strictEqual(patchDone.status, 400);
  assert.strictEqual(patchDone.body.code, 'CHECKLIST_ROUND_REQUIRED');

  const complete = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'sem rodada' });
  assert.strictEqual(complete.status, 400);
  assert.strictEqual(complete.body.code, 'CHECKLIST_ROUND_REQUIRED');

  const approve = await request(app)
    .post(`/api/v2/tasks/${taskId}/approve`)
    .set(as(gestorToken))
    .send({});
  assert.strictEqual(approve.status, 400);
  assert.strictEqual(approve.body.code, 'CHECKLIST_ROUND_REQUIRED');

  const still = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(gestorToken));
  assert.strictEqual(still.body.task.status, 'Revisão');
});

test('FR-132 photo item validated before write', async () => {
  const { textItemId, photoItemId } = await installChecklistModel();
  const taskId = await newChecklistTask('FR-132 foto validada');

  // extensão fora do padrão de E003 → 400 antes de qualquer escrita
  const badExt = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({
      status: 'Revisão',
      checklist: [
        { item_id: textItemId, text: 'texto ok' },
        { item_id: photoItemId, photo: { filename: 'golpe.exe', dataBase64: TINY_PNG } },
      ],
    });
  assert.strictEqual(badExt.status, 400, JSON.stringify(badExt.body));
  assert.match(badExt.body.error, /não permitido/);

  // a recusa não mudou status nem gravou resposta alguma
  const after = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(movToken));
  assert.strictEqual(after.body.task.status, 'Em Progresso');
  const db = getDomainDb(domainId);
  assert.strictEqual(
    db.all('SELECT id FROM checklist_responses WHERE task_id = ?', [taskId]).length,
    0
  );

  // round com foto válida (padrão E003) → 200
  const ok = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: checklistRound(textItemId, photoItemId, 'com foto') });
  assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
});

test('FR-133 no model keeps flow', async () => {
  // contrato original sem finalidade: checklist lixo no payload é ignorado —
  // sem modelo ativo o fluxo de E003 segue sem exigência nova.
  const taskId = await createTaskToRevisao('FR-133 sem modelo');
  const resend = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: [{ item_id: 999999, text: 'x' }] });
  // já em Revisão (helper moveu) — fluxo inválido, mas sem erro de checklist
  assert.strictEqual(resend.status, 400);
  assert.strictEqual(resend.body.code, 'TASK_INVALID_FLOW');

  const fresh = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'FR-133 direto', assignee_id: movId });
  assert.strictEqual(fresh.status, 201);
  const freshId = fresh.body.task.id;
  const start = await request(app)
    .patch(`/api/v2/tasks/${freshId}/status`)
    .set(as(movToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(start.status, 200, JSON.stringify(start.body));
  // item desconhecido no payload sem modelo ativo → ignorado, não é 400
  const sendJunk = await request(app)
    .patch(`/api/v2/tasks/${freshId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: [{ item_id: 999999, text: 'x' }] });
  assert.strictEqual(sendJunk.status, 200, JSON.stringify(sendJunk.body));
  const done = await request(app)
    .post(`/api/v2/tasks/${freshId}/complete`)
    .set(as(movToken))
    .send({ text: 'concluida sem checklist' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');
});

test('FR-135 resend replaces the round after reject or reopen', async () => {
  const { textItemId, photoItemId } = await installChecklistModel();
  const taskId = await newChecklistTask('FR-135 reenvio');

  const first = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: checklistRound(textItemId, photoItemId, 'rodada 1') });
  assert.strictEqual(first.status, 200, JSON.stringify(first.body));

  // rejeição preserva as respostas (FR-135)
  const reject = await request(app)
    .post(`/api/v2/tasks/${taskId}/reject`)
    .set(as(gestorToken))
    .send({ motivo: 'falta o contexto da medição' });
  assert.strictEqual(reject.status, 200, JSON.stringify(reject.body));
  const preserved = await request(app).get(`/api/v2/tasks/${taskId}/checklist`).set(as(gestorToken));
  assert.strictEqual(preserved.body.responses.length, 2);
  assert.strictEqual(
    preserved.body.responses.find((row) => row.item_id === textItemId).text,
    'rodada 1'
  );

  // reenvio exige rodada completa de novo...
  const noRound = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(noRound.status, 400);
  assert.strictEqual(noRound.body.code, 'CHECKLIST_RESPONSES_MISSING');

  // ...e substitui a anterior (UNIQUE task_id+item_id, sem duplicar)
  const second = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: checklistRound(textItemId, photoItemId, 'rodada 2') });
  assert.strictEqual(second.status, 200, JSON.stringify(second.body));
  const replaced = await request(app).get(`/api/v2/tasks/${taskId}/checklist`).set(as(gestorToken));
  assert.strictEqual(replaced.body.responses.length, 2);
  assert.strictEqual(
    replaced.body.responses.find((row) => row.item_id === textItemId).text,
    'rodada 2'
  );

  // caminho de reabertura: concluir, reabrir, reenviar substitui de novo
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'fechada com a rodada 2' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  const reopen = await request(app)
    .post(`/api/v2/tasks/${taskId}/reopen`)
    .set(as(gestorToken))
    .send({ motivo: 'voltar para ajuste final' });
  assert.strictEqual(reopen.status, 200, JSON.stringify(reopen.body));
  const afterReopen = await request(app).get(`/api/v2/tasks/${taskId}/checklist`).set(as(gestorToken));
  assert.strictEqual(afterReopen.body.responses.length, 2, 'reabertura preserva a rodada');

  const third = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão', checklist: checklistRound(textItemId, photoItemId, 'rodada 3') });
  assert.strictEqual(third.status, 200, JSON.stringify(third.body));
  const final = await request(app).get(`/api/v2/tasks/${taskId}/checklist`).set(as(gestorToken));
  assert.strictEqual(final.body.responses.length, 2);
  assert.strictEqual(
    final.body.responses.find((row) => row.item_id === textItemId).text,
    'rodada 3'
  );
});

test('FR-131 STF-001 task already in Revisão at activation concludes without round', async () => {
  await ensureChecklistContract();
  const db = getDomainDb(domainId);

  // modelo desativado → envio para Revisão sem rodada (FR-133 no intervalo)
  const off = await request(app)
    .patch(`/api/v2/purposes/${chkPurposeId}/checklist/status`)
    .set(as(gestorToken))
    .send({ active: false });
  assert.strictEqual(off.status, 200, JSON.stringify(off.body));

  const taskId = await newChecklistTask('FR-131 isencao STF-001');
  const send = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(movToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(send.status, 200, JSON.stringify(send.body));

  // a tarefa já está em Revisão quando o modelo é ativado
  const on = await request(app)
    .patch(`/api/v2/purposes/${chkPurposeId}/checklist/status`)
    .set(as(gestorToken))
    .send({ active: true });
  assert.strictEqual(on.status, 200, JSON.stringify(on.body));
  const stamp = db.get('SELECT review_entered_at FROM tasks WHERE id = ?', [taskId]);
  assert.ok(stamp.review_entered_at, 'entrada nominal em Revisão carimbada');

  // conclusão sem rodada → isenta (STF-001 / FR-131 qualificado)
  const done = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'conclui sem rodada' });
  assert.strictEqual(done.status, 200, JSON.stringify(done.body));
  assert.strictEqual(done.body.task.status, 'Concluída');
});


// 00031 (E029, FR-004/FR-007): papéis e transições do kanban. Visitante não
// move já está coberto em FR-047 acima (403 no PATCH de status).
test('E029 kanban papéis e transições ±1', async () => {
  const db = getDomainDb(domainId);
  const created = await request(app)
    .post(`/api/v2/contracts/${contractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Kanban E029', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;

  // Gestor move tarefa alheia (do prestador).
  const gestorMove = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(gestorToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(gestorMove.status, 200, JSON.stringify(gestorMove.body));
  assert.strictEqual(gestorMove.body.task.status, 'Em Progresso');

  // Admin também move — e voltar uma etapa persiste com histórico.
  const adminBack = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(adminToken))
    .send({ status: 'A Fazer' });
  assert.strictEqual(adminBack.status, 200, JSON.stringify(adminBack.body));
  assert.strictEqual(adminBack.body.task.status, 'A Fazer');
  const notes = db.all(
    "SELECT note FROM task_history WHERE task_id = ? AND action = 'status' ORDER BY id", [taskId]
  ).map((row) => row.note);
  assert.deepStrictEqual(notes, ['A Fazer → Em Progresso', 'Em Progresso → A Fazer']);

  // Prestador não move tarefa alheia.
  const otherMove = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(outToken))
    .send({ status: 'Em Progresso' });
  assert.strictEqual(otherMove.status, 403);
  assert.strictEqual(otherMove.body.code, 'TASK_MOVE_FORBIDDEN');

  // Pular etapa é recusado mesmo para o gestor, sem mudar o status.
  const skip = await request(app)
    .patch(`/api/v2/tasks/${taskId}/status`)
    .set(as(gestorToken))
    .send({ status: 'Revisão' });
  assert.strictEqual(skip.status, 400);
  assert.strictEqual(skip.body.code, 'TASK_INVALID_FLOW');
  const afterSkip = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(gestorToken));
  assert.strictEqual(afterSkip.body.task.status, 'A Fazer');

  // Sair de Concluída arrastando é recusado (gestor e prestador dono);
  // a saída segue pela reabertura justificada.
  db.run('UPDATE tasks SET status = ? WHERE id = ?', [code('tasks.status', 'Concluída'), taskId]);
  for (const token of [gestorToken, movToken]) {
    const leave = await request(app)
      .patch(`/api/v2/tasks/${taskId}/status`)
      .set(as(token))
      .send({ status: 'Revisão' });
    assert.strictEqual(leave.status, 400, JSON.stringify(leave.body));
    assert.strictEqual(leave.body.code, 'TASK_INVALID_FLOW');
  }
  const stillDone = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(gestorToken));
  assert.strictEqual(stillDone.body.task.status, 'Concluída');
});

test('E029 contrato encerrado é somente leitura (transição e conclusão)', async () => {
  const db = getDomainDb(domainId);
  const contract = await request(app)
    .post('/api/v2/contracts')
    .set(as(gestorToken))
    .send({ name: 'Encerrado E029', start_date: futureDate(-30), forecast_date: futureDate(30) });
  assert.strictEqual(contract.status, 201, JSON.stringify(contract.body));
  const closedContractId = contract.body.contract.id;
  const linked = await request(app)
    .post(`/api/v2/contracts/${closedContractId}/providers`)
    .set(as(gestorToken))
    .send({ user_id: movId });
  assert.strictEqual(linked.status, 201, JSON.stringify(linked.body));
  const created = await request(app)
    .post(`/api/v2/contracts/${closedContractId}/tasks`)
    .set(as(gestorToken))
    .send({ title: 'Presa no encerrado', assignee_id: movId });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  const taskId = created.body.task.id;

  db.run('UPDATE contracts SET status = ? WHERE id = ?', [
    code('contracts.status', 'encerrado'), closedContractId,
  ]);

  // Gestor e prestador dono: transição recusada, status intacto.
  for (const token of [gestorToken, movToken]) {
    const move = await request(app)
      .patch(`/api/v2/tasks/${taskId}/status`)
      .set(as(token))
      .send({ status: 'Em Progresso' });
    assert.strictEqual(move.status, 400, JSON.stringify(move.body));
    assert.strictEqual(move.body.code, 'CONTRACT_CLOSED');
  }

  // Conclusão também é recusada no contrato encerrado.
  db.run('UPDATE tasks SET status = ? WHERE id = ?', [code('tasks.status', 'Revisão'), taskId]);
  const complete = await request(app)
    .post(`/api/v2/tasks/${taskId}/complete`)
    .set(as(movToken))
    .send({ text: 'tentativa em contrato encerrado' });
  assert.strictEqual(complete.status, 400, JSON.stringify(complete.body));
  assert.strictEqual(complete.body.code, 'CONTRACT_CLOSED');

  const fetched = await request(app).get(`/api/v2/tasks/${taskId}`).set(as(gestorToken));
  assert.strictEqual(fetched.body.task.status, 'Revisão');
});

'use strict';

const express = require('express');
const router = express.Router();
const Task = require('../models/Task');
const { authenticateToken, requireRole, scopeDomain } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { getDomainDb } = require('../config/database');
const { saveToUploads, decodeAndValidate } = require('../middleware/upload');
const { notify } = require('../services/email');
const { emitDomainEvent } = require('../services/events');
const { code, label } = require('../config/enums');
const { assertProviderCompliant } = require('../services/providerCompliance');
// 00027 E025: push de atribuição/reatribuição (FR-120/FR-124).
const { notifyAssignment } = require('../services/push');
// 00028 E026: rodada de checklist no envio para Revisão e verificação nos
// caminhos de conclusão (FR-131/FR-132) — helper em routes/checklist.js.
const { writeResponses, assertChecklistRound } = require('./checklist');

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function httpError(status, message, code) {
  const err = new Error(message);
  err.status = status;
  // fase 5: código estável aditivo — o payload segue { error, code? }.
  if (code) err.code = code;
  return err;
}

// fase 5: emite o code estável junto do texto, quando o erro carrega um.
// E021 (FR-086): `missing` explica o motivo da recusa na atribuição.
function errorPayload(error) {
  const payload = error.code ? { error: error.message, code: error.code } : { error: error.message };
  if (error.missing) payload.missing = error.missing;
  return payload;
}

// FR-010 / SC-004: a task may only be assigned to a prestador who is linked
// to the contract. Throws 400 when the assignment is refused.
function assertLinkedPrestador(db, contractId, userId) {
  const user = db.get('SELECT id, role FROM users WHERE id = ?', [Number(userId)]);
  if (!user) throw httpError(404, 'User not found');
  if (user.role !== 'prestador') throw httpError(400, 'assignee must have the prestador role');
  const linked = db.get(
    'SELECT 1 AS ok FROM contract_providers WHERE contract_id = ? AND user_id = ?',
    [contractId, user.id]
  );
  if (!linked) {
    throw httpError(400, 'Prestador is not linked to this contract', 'PRESTADOR_NOT_LINKED');
  }
  // FR-086: a mesma conformidade do vínculo vale para atribuição e
  // reatribuição. Antes de qualquer escrita, sem tocar tarefa ou histórico.
  const contract = db.get('SELECT purpose_id FROM contracts WHERE id = ?', [contractId]);
  assertProviderCompliant(db, { providerId: user.id, purposeId: contract ? contract.purpose_id : null });
  return user.id;
}

function getTaskOr404(db, id) {
  const row = db.get('SELECT * FROM tasks WHERE id = ?', [Number(id)]);
  if (!row) throw httpError(404, 'Task not found');
  // Fase 3: guarda código; as comparações de fluxo/409 seguem em texto PT.
  row.status = label('tasks.status', row.status);
  return row;
}

// Prestador: only tasks assigned to them. Admin/gestor: whole domain (FR-013).
// 00016 (FR-047): visitante sees only the contract of its invite; the scope is
// derived per request in auth.js and never comes from the session payload.
function canSeeTask(user, task, scope) {
  if (user.role === 'visitante') {
    return Boolean(scope && task.contract_id === scope.contractId);
  }
  if (user.role === 'prestador') return task.assignee_id === user.id;
  return true;
}

// Mover da tarefa: prestador só as próprias (FR-010); 00031 (E029, decisão
// do dono) gestor/admin também movem qualquer tarefa do domínio — muda a
// regra anterior de FR-010/E002. Visitante não move (a rota já o barra no
// requireRole; aqui é defesa em profundidade).
function assertMover(user, task) {
  if (user.role === 'admin' || user.role === 'gestor') return;
  if (user.role !== 'prestador' || task.assignee_id !== user.id) {
    const err = httpError(403, 'Only admin/gestor or the assigned prestador can move the task', 'TASK_MOVE_FORBIDDEN');
    throw err;
  }
}

// 00031 (E029, FR-007): contrato encerrado é somente leitura no kanban —
// transição de status e conclusão são recusadas sem escrita. Reabertura,
// decisão (approve/reject) e manutenção do gestor seguem como antes.
function assertContractWritable(db, task) {
  const contract = db.get('SELECT status FROM contracts WHERE id = ?', [task.contract_id]);
  if (contract && contract.status === code('contracts.status', 'encerrado')) {
    throw httpError(400, 'Contract encerrado is read-only', 'CONTRACT_CLOSED');
  }
}

function markCompleted(db, task, user, text) {
  if (!text || !String(text).trim()) {
    throw httpError(400, 'Task conclusion requires text', 'TASK_CONCLUSION_TEXT_REQUIRED');
  }
  db.run(
    `UPDATE tasks SET status = ?, completed_text = ?, completed_at = datetime('now'),
     completed_by = ?, updated_at = datetime('now') WHERE id = ?`,
    [code('tasks.status', 'Concluída'), String(text).trim(), user.id, task.id]
  );
}

// FR-017 recipients: completion/reopening go to the domain management.
function managementEmails(db) {
  return db
    .all("SELECT email FROM users WHERE role IN ('admin', 'gestor') AND active = 1")
    .map((row) => row.email);
}

function assigneeEmail(db, userId) {
  const row = userId ? db.get('SELECT email FROM users WHERE id = ?', [userId]) : null;
  return row ? row.email : null;
}

// POST /api/v2/contracts/:contractId/tasks — gestor/admin creates; assignee must
// be a contract-linked prestador (FR-010, SC-004). Trigger 1/4: assignment.
async function createTask(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const contractId = Number(req.params.contractId);
    const contract = db.get('SELECT id FROM contracts WHERE id = ?', [contractId]);
    if (!contract) return res.status(404).json({ error: 'Contract not found' });

    const body = req.body || {};
    if (!body.title || !String(body.title).trim()) {
      return res.status(400).json({ error: 'title is required' });
    }
    if (body.priority && !PRIORITIES.includes(body.priority)) {
      return res.status(400).json({ error: `priority must be one of ${PRIORITIES.join(', ')}` });
    }
    if (body.due_date && !DATE_RE.test(body.due_date)) {
      return res.status(400).json({ error: 'due_date must be YYYY-MM-DD' });
    }

    let assigneeId = null;
    if (body.assignee_id !== undefined && body.assignee_id !== null) {
      assigneeId = assertLinkedPrestador(db, contractId, body.assignee_id);
    }

    const task = Task.create(db, {
      contract_id: contractId,
      title: String(body.title).trim(),
      description: body.description || null,
      priority: body.priority || 'medium',
      assignee_id: assigneeId,
      due_date: body.due_date || null,
    });
    Task.addHistory(db, task.id, 'create', req.user.id, null);
    emitDomainEvent('task:updated', req.user.domainId, {
      taskId: task.id,
      contractId,
      action: 'created',
      status: task.status,
    });
    if (assigneeId) {
      await notify('assignment', {
        to: [assigneeEmail(db, assigneeId)],
        subject: `Tarefa atribuida: ${task.title}`,
        text: `Evento: assignment\nTarefa: ${task.title}\nContrato: ${contractId}`,
      });
      // HINT-002 (FR-120/FR-124): push depois do commit, em try/catch —
      // falha de envio ou inscrição morta nunca derruba a criação da tarefa.
      try {
        await notifyAssignment({ db, task, assigneeId });
      } catch {
        // entrega best-effort; o e-mail acima já foi tentado.
      }
    }
    res.status(201).json({ task });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// GET /api/v2/tasks — role-scoped list (FR-013). FR-011 (00003): every row also
// carries `in_workflow` — true only when the task belongs to the contract's
// ACTIVE workflow version (materialized or opted in via FR-010).
function listTasks(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    let rows;
    if (req.user.role === 'prestador') {
      rows = db.all('SELECT * FROM tasks WHERE assignee_id = ? ORDER BY id', [req.user.id]);
    } else if (req.query.contract_id) {
      rows = db.all('SELECT * FROM tasks WHERE contract_id = ? ORDER BY id', [
        Number(req.query.contract_id),
      ]);
    } else {
      rows = db.all('SELECT * FROM tasks ORDER BY id');
    }
    if (req.user.role === 'visitante') {
      rows = rows.filter((row) => canSeeTask(req.user, row, req.user.scope));
    }
    const activeByContract = new Map();
    const tasks = rows.map((row) => {
      if (!activeByContract.has(row.contract_id)) {
        const active = db.get(
          'SELECT id FROM workflow_versions WHERE contract_id = ? AND status = ?',
          [row.contract_id, code('workflow_versions.status', 'ativo')]
        );
        activeByContract.set(row.contract_id, active ? active.id : null);
      }
      const activeId = activeByContract.get(row.contract_id);
      return {
        ...Task.decorate(db, row),
        in_workflow: Boolean(activeId) && row.workflow_version_id === activeId,
      };
    });
    res.json({ tasks });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function getTask(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const task = Task.findById(db, req.params.id);
    if (!task || !canSeeTask(req.user, task, req.user.scope)) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.json({ task, history: Task.history(db, task.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// gestor/admin edits fields; reassignment re-checks the contract link.
// Trigger 1/4 (reassignment): assignment mail to the new prestador.
async function updateTaskFields(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getTaskOr404(db, req.params.id);
    const body = req.body || {};
    const fields = {};
    if (body.title !== undefined) {
      if (!String(body.title).trim()) return res.status(400).json({ error: 'title cannot be empty' });
      fields.title = String(body.title).trim();
    }
    if (body.description !== undefined) fields.description = body.description;
    if (body.priority !== undefined) {
      if (!PRIORITIES.includes(body.priority)) {
        return res.status(400).json({ error: 'invalid priority' });
      }
      fields.priority = body.priority;
    }
    if (body.due_date !== undefined) {
      if (body.due_date && !DATE_RE.test(body.due_date)) {
        return res.status(400).json({ error: 'due_date must be YYYY-MM-DD' });
      }
      fields.due_date = body.due_date;
    }
    let reassignedTo = null;
    if (Object.hasOwn(body, 'assignee_id') && body.assignee_id !== null) {
      reassignedTo = assertLinkedPrestador(db, row.contract_id, body.assignee_id);
      fields.assignee_id = reassignedTo;
      Task.addHistory(db, row.id, 'assign', req.user.id, null);
    }
    const task = Task.update(db, row.id, fields);
    if (reassignedTo && reassignedTo !== row.assignee_id) {
      await notify('assignment', {
        to: [assigneeEmail(db, reassignedTo)],
        subject: `Tarefa atribuida: ${task.title}`,
        text: `Evento: assignment\nTarefa: ${task.title}\nContrato: ${row.contract_id}`,
      });
      // HINT-002 (FR-120/FR-124): mesmo isolamento da criação — o push da
      // reatribuição é best-effort e roda após o commit do UPDATE.
      try {
        await notifyAssignment({ db, task, assigneeId: reassignedTo });
      } catch {
        // entrega best-effort; a reatribuição já está gravada.
      }
    }
    res.json({ task });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-010 + 00031 (E029): fluxo ±1 (avançar ou voltar uma etapa, exceto sair
// de Concluída); gestor/admin e o prestador responsável movem; contrato
// encerrado recusa. Concluída requires completion text (sem texto → recusa).
// Trigger 2/4 also fires on the PATCH path to Concluída. Voltar etapa cai no
// ramo genérico abaixo: grava histórico `origem → destino` e emite
// task:updated como qualquer transição.
async function updateTaskStatus(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const task = getTaskOr404(db, req.params.id);
    const next = (req.body || {}).status;
    const text = (req.body || {}).text;

    if (!Task.FLOW.includes(next)) {
      return res.status(400).json({ error: `status must be one of ${Task.FLOW.join(', ')}` });
    }
    assertMover(req.user, task);
    assertContractWritable(db, task);

    if (!Task.isValidTransition(task.status, next)) {
      return res.status(400).json({
        error: `Invalid flow: ${task.status} → ${next}`,
        code: 'TASK_INVALID_FLOW',
      });
    }

    if (next === 'Concluída') {
      // 00028 E026 (FR-131): qualquer caminho de conclusão confere a rodada;
      // a isenção do STF-001 mora em assertChecklistRound. Falha aqui ocorre
      // antes de qualquer escrita.
      assertChecklistRound(db, task);
      markCompleted(db, task, req.user, text);
      emitDomainEvent('task:updated', req.user.domainId, {
        taskId: task.id,
        contractId: task.contract_id,
        action: 'completed',
        status: 'Concluída',
      });
      await notify('completion', {
        to: managementEmails(db),
        subject: `Tarefa concluida: ${task.title}`,
        text: `Evento: completion\nTarefa: ${task.title}\nTexto: ${String(text).trim()}`,
      });
    } else if (next === 'Revisão') {
      // 00028 E026 (FR-131/FR-132, AD-002): validação + gravação da rodada e
      // a transição na mesma transação — recusa não muda status nem grava
      // nada; o carimbo marca a entrada nominal (isenção do STF-001).
      db.transaction((tx) => {
        writeResponses(tx, task, req.user, (req.body || {}).checklist);
        // %f: milissegundo — a isenção do STF-001 compara com activated_at
        // no mesmo formato (strict < no assertChecklistRound).
        tx.run(
          `UPDATE tasks SET status = ?,
           review_entered_at = strftime('%Y-%m-%d %H:%M:%f', 'now'),
           updated_at = datetime('now') WHERE id = ?`,
          [code('tasks.status', next), task.id]
        );
      });
      Task.addHistory(db, task.id, 'status', req.user.id, `${task.status} → ${next}`);
      emitDomainEvent('task:updated', req.user.domainId, {
        taskId: task.id,
        contractId: task.contract_id,
        action: 'status',
        status: next,
      });
    } else {
      // Sair de Revisão limpa o carimbo (00028 E026, HINT-004).
      const leaveReview = task.status === 'Revisão' ? ', review_entered_at = NULL' : '';
      db.run(
        `UPDATE tasks SET status = ?${leaveReview}, updated_at = datetime('now') WHERE id = ?`,
        [code('tasks.status', next), task.id]
      );
      Task.addHistory(db, task.id, 'status', req.user.id, `${task.status} → ${next}`);
      emitDomainEvent('task:updated', req.user.domainId, {
        taskId: task.id,
        contractId: task.contract_id,
        action: 'status',
        status: next,
      });
    }

    res.json({ task: Task.findById(db, task.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-011: the assigned prestador completes their own task. Text is required,
// photos optional (spec edge case: conclusão exige texto; fotos opcionais).
// Trigger 2/4: completion mail to management.
async function completeTask(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getTaskOr404(db, req.params.id);
    // Alheia invisível (FR-013): other prestadores get 404, not 403.
    if (!canSeeTask(req.user, row, req.user.scope)) {
      return res.status(404).json({ error: 'Task not found' });
    }
    if (req.user.role !== 'prestador' || row.assignee_id !== req.user.id) {
      return res.status(403).json({
        error: 'Only the assigned prestador can complete the task',
        code: 'TASK_COMPLETION_FORBIDDEN',
      });
    }
    if (row.status !== 'Revisão') {
      return res.status(400).json({
        error: 'Task conclusion requires status Revisão',
        code: 'TASK_CONCLUSION_STATUS_REQUIRED',
      });
    }
    // 00031 (E029, FR-007): contrato encerrado é somente leitura também na
    // conclusão — recusa antes de qualquer escrita.
    assertContractWritable(db, row);
    // 00028 E026 (FR-131): complete é caminho de conclusão — confere a
    // rodada antes de qualquer escrita (isenção do STF-001 no helper).
    assertChecklistRound(db, row);

    const body = req.body || {};
    // FR-002/FR-003: validação fail-fast antes de qualquer escrita — a recusa
    // não pode deixar a tarefa já Concluída (estado parcial indevido).
    const photos = Array.isArray(body.photos) ? body.photos : [];
    if (photos.length > 10) {
      return res.status(400).json({ error: 'at most 10 photos per conclusion', code: 'TASK_MAX_PHOTOS' });
    }
    // FR-009: tipo/tamanho fora do padrão → 400 antes de qualquer escrita
    // (nenhuma foto gravada, tarefa não muda de status).
    for (const photo of photos) decodeAndValidate(photo);
    markCompleted(db, row, req.user, body.text); // throws 400 without text

    for (const photo of photos) {
      const ref = saveToUploads(photo);
      db.run('INSERT INTO task_photos(task_id, path, uploaded_by) VALUES (?, ?, ?)', [
        row.id,
        ref,
        req.user.id,
      ]);
    }
    Task.addHistory(db, row.id, 'complete', req.user.id, null);
    emitDomainEvent('task:updated', req.user.domainId, {
      taskId: row.id,
      contractId: row.contract_id,
      action: 'completed',
      status: 'Concluída',
    });
    await notify('completion', {
      to: managementEmails(db),
      subject: `Tarefa concluida: ${row.title}`,
      text: `Evento: completion\nTarefa: ${row.title}\nTexto: ${String(body.text).trim()}`,
    });

    res.json({ task: Task.findById(db, row.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// AD-001 (FR-030/FR-032): the gestor decides on tasks sitting in Revisão —
// approve closes as Concluída, reject sends it back to Em Progresso with a
// required motivo. Additive supervision: the prestador's own conclusion
// (00005 FR-001) keeps working exactly as before. Both answers are fail-fast:
// a decision outside Revisão is a 400 with no write.
function approveTask(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const task = getTaskOr404(db, req.params.id);
    if (task.status !== 'Revisão') {
      return res.status(400).json({
        error: 'Decision requires status Revisão',
        code: 'TASK_DECISION_STATUS_REQUIRED',
      });
    }
    // 00028 E026 (FR-131): approve fecha como Concluída — confere a rodada
    // antes do UPDATE (isenção do STF-001 no helper).
    assertChecklistRound(db, task);
    db.run('UPDATE tasks SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', [
      code('tasks.status', 'Concluída'),
      task.id,
    ]);
    // AD-003: the decision lands in the task history (author + date come
    // from task_history itself; approval carries no motivo).
    Task.addHistory(db, task.id, 'approve', req.user.id, null);
    emitDomainEvent('task:updated', req.user.domainId, {
      taskId: task.id,
      contractId: task.contract_id,
      action: 'approved',
      status: 'Concluída',
    });
    res.json({ task: Task.findById(db, task.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-030/FR-031: rejection requires a motivo (400 before any write) and
// records it in history so the prestador reads who rejected and why.
function rejectTask(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const task = getTaskOr404(db, req.params.id);
    if (task.status !== 'Revisão') {
      return res.status(400).json({
        error: 'Decision requires status Revisão',
        code: 'TASK_DECISION_STATUS_REQUIRED',
      });
    }
    const motivo = (req.body || {}).motivo;
    if (!motivo || !String(motivo).trim()) {
      return res.status(400).json({ error: 'motivo is required', code: 'TASK_REJECT_REASON_REQUIRED' });
    }
    // 00028 E026: sair de Revisão (rejeição) limpa o carimbo de entrada.
    db.run(
      `UPDATE tasks SET status = ?, review_entered_at = NULL,
       updated_at = datetime('now') WHERE id = ?`,
      [code('tasks.status', 'Em Progresso'), task.id]
    );
    Task.addHistory(db, task.id, 'reject', req.user.id, String(motivo).trim());
    emitDomainEvent('task:updated', req.user.domainId, {
      taskId: task.id,
      contractId: task.contract_id,
      action: 'rejected',
      status: 'Em Progresso',
    });
    res.json({ task: Task.findById(db, task.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// AD-002 (FR-033/FR-034): admin/gestor move a task to any of the four states
// outside the nominal sequence, always with a motivo. The maintain row stores
// `old → new: motivo`; leaving Concluída clears completed_* (mirrors reopenTask).
// Same state is accepted: no row update (completed_* stays intact) — only the
// history row lands, so information can be logged without a state change.
function maintainTaskStatus(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const task = getTaskOr404(db, req.params.id);
    const body = req.body || {};
    const next = body.status;
    if (!next || !Task.FLOW.includes(next)) {
      return res.status(400).json({
        error: `status must be one of ${Task.FLOW.join(', ')}`,
        code: 'TASK_MAINTENANCE_STATUS_REQUIRED',
      });
    }
    const motivo = body.motivo;
    if (!motivo || !String(motivo).trim()) {
      return res.status(400).json({ error: 'motivo is required', code: 'TASK_MAINTENANCE_REASON_REQUIRED' });
    }
    const sameState = next === task.status;
    if (!sameState) {
      // 00028 E026: manutenção não exige rodada (HINT-004) e qualquer mudança
      // de estado limpa o carimbo — a entrada nominal é só do fluxo sequencial.
      if (task.status === 'Concluída') {
        db.run(
          `UPDATE tasks SET status = ?, completed_text = NULL, completed_at = NULL,
           completed_by = NULL, review_entered_at = NULL,
           updated_at = datetime('now') WHERE id = ?`,
          [code('tasks.status', next), task.id]
        );
      } else {
        db.run(
          `UPDATE tasks SET status = ?, review_entered_at = NULL,
           updated_at = datetime('now') WHERE id = ?`,
          [code('tasks.status', next), task.id]
        );
      }
    }
    // Same state logs just `state: motivo` (FR-034 keeps author/date; the
    // transition form stays reserved for real moves).
    const note = sameState
      ? `${next}: ${String(motivo).trim()}`
      : `${task.status} → ${next}: ${String(motivo).trim()}`;
    Task.addHistory(db, task.id, 'maintain', req.user.id, note);
    emitDomainEvent('task:updated', req.user.domainId, {
      taskId: task.id,
      contractId: task.contract_id,
      action: 'maintained',
      status: next,
    });
    res.json({ task: Task.findById(db, task.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-012 / SC-006: gestor/admin reopens a concluded task with a motivo that
// lands in the history (who/why). Prestador cannot reopen.
// Trigger 3/4: reopening mail to management.
async function reopenTask(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getTaskOr404(db, req.params.id);
    if (req.user.role === 'prestador') {
      return res.status(403).json({ error: 'Prestador cannot reopen tasks', code: 'TASK_REOPEN_FORBIDDEN' });
    }
    if (row.status !== 'Concluída') {
      return res.status(400).json({
        error: 'Only Concluída tasks can be reopened',
        code: 'TASK_REOPEN_STATUS_REQUIRED',
      });
    }
    const motivo = (req.body || {}).motivo;
    if (!motivo || !String(motivo).trim()) {
      return res.status(400).json({ error: 'motivo is required', code: 'TASK_REOPEN_REASON_REQUIRED' });
    }
    db.run(
      `UPDATE tasks SET status = ?, completed_text = NULL, completed_at = NULL,
       completed_by = NULL, review_entered_at = NULL, updated_at = datetime('now') WHERE id = ?`,
      [code('tasks.status', 'Em Progresso'), row.id]
    );
    Task.addHistory(db, row.id, 'reopen', req.user.id, String(motivo).trim());
    emitDomainEvent('task:updated', req.user.domainId, {
      taskId: row.id,
      contractId: row.contract_id,
      action: 'reopened',
      status: 'Em Progresso',
    });
    await notify('reopening', {
      to: managementEmails(db),
      subject: `Tarefa reaberta: ${row.title}`,
      text: `Evento: reopening\nTarefa: ${row.title}\nMotivo: ${String(motivo).trim()}`,
    });
    res.json({ task: Task.findById(db, row.id) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

router.use(authenticateToken);
// AD-002 (FR-010, E003): domainId estrangeiro → 403 antes de qualquer consulta.
router.use(scopeDomain());
router.get('/', requireRole('admin', 'gestor', 'prestador', 'visitante'), listTasks);
router.get('/:id', requireRole('admin', 'gestor', 'prestador', 'visitante'), getTask);
router.put('/:id', requireRole('admin', 'gestor'), updateTaskFields);
router.patch('/:id/status', requireRole('admin', 'gestor', 'prestador'), updateTaskStatus);
router.post('/:id/complete', requireRole('admin', 'gestor', 'prestador'), completeTask);
router.post('/:id/reopen', requireRole('admin', 'gestor', 'prestador'), reopenTask);
// 00014 (AD-001/AD-002): decisions are gestor-only; maintenance is admin/gestor.
// Registered after router.use(scopeDomain()) — the FR-035 guards run before
// any query, same as every other task route above.
router.post('/:id/approve', requireRole('gestor'), approveTask);
router.post('/:id/reject', requireRole('gestor'), rejectTask);
router.post('/:id/maintenance', requireRole('admin', 'gestor'), maintainTaskStatus);

router.createTask = createTask;
router.completeTask = completeTask;
router.reopenTask = reopenTask;
router.updateTaskStatus = updateTaskStatus;
router.approveTask = approveTask;
router.rejectTask = rejectTask;
router.maintainTaskStatus = maintainTaskStatus;
router.assertLinkedPrestador = assertLinkedPrestador;
router.listTasks = listTasks;
router.markCompleted = markCompleted;
router.canSeeTask = canSeeTask;

// FR-021: schema gate for task creation (SC-012).
const TASK_SCHEMA = {
  title: { required: true, type: 'string', min: 1, max: 200 },
  description: { type: 'string', max: 5000 },
  priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
  assignee_id: { type: 'integer', min: 1 },
  due_date: { type: 'date' },
};

// Nested mount at /api/v2/contracts — param lives in the route path so Express
// 4 exposes it (app.use mount-path params do not reach a sub-router).
const nested = express.Router();
nested.post(
  '/:contractId/tasks',
  requireRole('admin', 'gestor'),
  validate(TASK_SCHEMA),
  createTask
);
router.nested = nested;

module.exports = router;

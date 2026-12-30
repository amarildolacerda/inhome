'use strict';

const express = require('express');
const router = express.Router();
const Contract = require('../models/Contract');
const { authenticateToken, requireRole, scopeDomain } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { getDomainDb } = require('../config/database');
const { generateContractPdf, exportContractCsv } = require('../services/report');
const { code, label } = require('../config/enums');
const { assertProviderCompliant } = require('../services/providerCompliance');
const {
  listContractHistory,
  diffContractFields,
  serializeHistoryValue,
  recordContractEvent,
  creationSummary,
  parseTrailCursor,
  isTrailField,
  CREATION_FIELD,
  PROVIDERS_FIELD,
  EMPTY_VALUE,
  MAX_LIMIT,
} = require('../services/history');
const { emitDomainEvent } = require('../services/events');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function httpError(status, message, code) {
  const err = new Error(message);
  err.status = status;
  // fase 5: código estável aditivo — o payload segue { error, code? }.
  if (code) err.code = code;
  return err;
}

// fase 5: emite o code estável junto do texto, quando o erro carrega um.
// E021 (FR-085): `missing` explica quais documentos faltam/venceram.
function errorPayload(error) {
  const payload = error.code ? { error: error.message, code: error.code } : { error: error.message };
  if (error.missing) payload.missing = error.missing;
  return payload;
}

function validDate(value) {
  return typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function normalizePerpetual(value) {
  if (typeof value === 'string') {
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  }
  return Boolean(value);
}

function parseBodyDates(body) {
  if (!body.start_date || !validDate(body.start_date)) throw httpError(400, 'start_date must be YYYY-MM-DD');
  const perpetual = normalizePerpetual(body.perpetual);
  const forecast = body.forecast_date ?? '';
  if (perpetual) {
    if (forecast && !validDate(forecast)) throw httpError(400, 'forecast_date must be YYYY-MM-DD');
    return;
  }
  if (!forecast || !validDate(forecast)) {
    throw httpError(400, 'forecast_date must be YYYY-MM-DD');
  }
}

function getContractOr404(db, id) {
  const row = db.get('SELECT * FROM contracts WHERE id = ?', [Number(id)]);
  if (!row) throw httpError(404, 'Contract not found');
  return row;
}

// FR-006: gestor/admin creates a contract with finalidade + dates (AD-003
// remodel target — contracts replace projects).
function createContract(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const body = req.body || {};
    if (!body.name || !String(body.name).trim()) throw httpError(400, 'name is required');
    parseBodyDates(body);

    const perpetual = normalizePerpetual(body.perpetual) ? 1 : 0;
    const forecastDate = body.perpetual && (!body.forecast_date || body.forecast_date === '') ? '' : body.forecast_date;

    let purposeId = null;
    if (body.purpose_id !== undefined && body.purpose_id !== null) {
      const purpose = db.get('SELECT id, active FROM purposes WHERE id = ?', [
        Number(body.purpose_id),
      ]);
      if (!purpose) throw httpError(400, 'purpose_id does not exist', 'PURPOSE_NOT_FOUND');
      if (!purpose.active) throw httpError(400, 'purpose is retired', 'PURPOSE_RETIRED');
      purposeId = purpose.id;
    }

    // E027 (FR-137): INSERT + entrada única de criação na mesma transação —
    // o resumo lista os campos preenchidos na ordem do formulário.
    const row = db.transaction((tx) => {
      tx.run(
        `INSERT INTO contracts(name, object, purpose_id, start_date, forecast_date, perpetual, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          String(body.name).trim(),
          body.object ? String(body.object) : null,
          purposeId,
          body.start_date,
          forecastDate,
          perpetual,
          req.user.id,
        ]
      );
      const created = tx.get('SELECT MAX(id) AS id FROM contracts WHERE created_by = ?', [req.user.id]);
      const full = tx.get('SELECT * FROM contracts WHERE id = ?', [created.id]);
      recordContractEvent(tx, {
        contractId: full.id,
        field: CREATION_FIELD,
        prevValue: EMPTY_VALUE,
        newValue: creationSummary(tx, full),
        authorId: req.user.id,
      });
      return full;
    });
    res.status(201).json({ contract: Contract.decorate(db, row) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-026: paged list. Prestador sees only contracts linked to them (FR-013);
// admin/gestor see the domain.
function listContracts(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    let base;
    let params;
    if (req.user.role === 'prestador') {
      base = `FROM contracts c
              JOIN contract_providers cp ON cp.contract_id = c.id AND cp.user_id = ?`;
      params = [req.user.id];
    } else {
      base = 'FROM contracts c';
      params = [];
    }

    let statusWhere = '';
    const statusParams = [];
    if (req.query.status) {
      const wanted = req.query.status;
      if (!['vigente', 'atrasado', 'encerrado'].includes(wanted)) {
        return res.status(400).json({ error: 'status must be vigente, atrasado or encerrado' });
      }
      // FR-013 (AD-002): particiona no SQL, nunca pós-filtra a página —
      // preserva total e paginação. atrasado = gravado vigente com previsão
      // estritamente anterior a hoje; no dia da previsão segue vigente (Q3).
      // Fase 3: o predicado compara o código do enum (config/enums.js); o
      // filtro continua chegando em texto PT.
      const vigente = code('contracts.status', 'vigente');
      if (wanted === 'encerrado') {
        statusWhere = ' WHERE c.status = ?';
        statusParams.push(code('contracts.status', 'encerrado'));
      } else if (wanted === 'vigente') {
        statusWhere = " WHERE c.status = ? AND (c.perpetual = 1 OR c.forecast_date >= date('now'))";
        statusParams.push(vigente);
      } else {
        statusWhere = " WHERE c.status = ? AND c.perpetual = 0 AND c.forecast_date < date('now')";
        statusParams.push(vigente);
      }
    }
    const total = db.get(`SELECT COUNT(*) AS c ${base}${statusWhere}`, [
      ...params,
      ...statusParams,
    ]).c;
    const rows = db.all(
      `SELECT c.* ${base}${statusWhere} ORDER BY c.id LIMIT ? OFFSET ?`,
      [...params, ...statusParams, limit, offset]
    );

    res.json({
      contracts: rows.map((row) => Contract.decorate(db, row)),
      total,
      limit,
      offset,
    });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function getContract(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    if (req.user.role === 'prestador') {
      const linked = db.get(
        'SELECT 1 AS ok FROM contract_providers WHERE contract_id = ? AND user_id = ?',
        [row.id, req.user.id]
      );
      if (!linked) return res.status(404).json({ error: 'Contract not found' });
    }
    res.json({ contract: Contract.decorate(db, row) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function updateContract(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    const body = req.body || {};
    const fields = [];
    const params = [];
    if (body.name !== undefined) {
      if (!String(body.name).trim()) return res.status(400).json({ error: 'name cannot be empty' });
      fields.push('name = ?');
      params.push(String(body.name).trim());
    }
    if (body.object !== undefined) {
      fields.push('object = ?');
      params.push(body.object);
    }
    if (body.purpose_id !== undefined) {
      fields.push('purpose_id = ?');
      params.push(body.purpose_id === null ? null : Number(body.purpose_id));
    }
    if (body.start_date !== undefined || body.forecast_date !== undefined || body.perpetual !== undefined) {
      const start = body.start_date ?? row.start_date;
      const perpetual = body.perpetual !== undefined ? normalizePerpetual(body.perpetual) : Boolean(row.perpetual);
      const forecast = body.forecast_date !== undefined ? (body.forecast_date ?? '') : (row.forecast_date ?? '');
      if (!validDate(start) || (!perpetual && !forecast) || (!perpetual && !validDate(forecast))) {
        return res.status(400).json({ error: 'dates must be YYYY-MM-DD' });
      }
      fields.push('start_date = ?', 'forecast_date = ?', 'perpetual = ?');
      params.push(start, forecast, perpetual ? 1 : 0);
    }
    if (!fields.length) return res.json({ contract: Contract.decorate(db, row) });
    fields.push("updated_at = datetime('now')");
    params.push(row.id);
    // E027 (FR-137/HINT-003): UPDATE + diff + entradas na mesma transação.
    // updated_at isento e atrasado derivado não aparecem no diff (FR-138);
    // envio sem mudança efetiva grava 0 entradas.
    db.transaction((tx) => {
      tx.run(`UPDATE contracts SET ${fields.join(', ')} WHERE id = ?`, params);
      const after = tx.get('SELECT * FROM contracts WHERE id = ?', [row.id]);
      for (const change of diffContractFields(row, after)) {
        recordContractEvent(tx, {
          contractId: row.id,
          field: change.field,
          prevValue: serializeHistoryValue(tx, change.field, change.prev),
          newValue: serializeHistoryValue(tx, change.field, change.next),
          authorId: req.user.id,
        });
      }
    });
    res.json({ contract: Contract.decorate(db, getContractOr404(db, row.id)) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-007: link a prestador to the contract.
function linkPrestador(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    const userId = Number((req.body || {}).user_id);
    if (!userId) return res.status(400).json({ error: 'user_id is required' });
    const user = db.get('SELECT id, role, name FROM users WHERE id = ?', [userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.role !== 'prestador') {
      return res.status(400).json({ error: 'Only prestador users can be linked' });
    }
    const existing = db.get(
      'SELECT 1 AS ok FROM contract_providers WHERE contract_id = ? AND user_id = ?',
      [row.id, userId]
    );
    if (existing) return res.status(409).json({ error: 'Prestador already linked' });
    // FR-085: guarda nova, com o checklist da finalidade do contrato. A
    // avaliação é leitura pura e não desfaz vínculos/tarefas anteriores.
    assertProviderCompliant(db, { providerId: userId, purposeId: row.purpose_id });
    // E027 (T007/STF-004): a rota de vínculo é a única escritora do campo
    // `prestadores` — uma entrada por prestador (nome ↔ travessão), na mesma
    // transação do INSERT.
    db.transaction((tx) => {
      tx.run('INSERT INTO contract_providers(contract_id, user_id) VALUES (?, ?)', [row.id, userId]);
      recordContractEvent(tx, {
        contractId: row.id,
        field: PROVIDERS_FIELD,
        prevValue: EMPTY_VALUE,
        newValue: user.name,
        authorId: req.user.id,
      });
    });
    res.status(201).json({ contract: Contract.decorate(db, getContractOr404(db, row.id)) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-007: unlink is blocked while that prestador still has open tasks.
function unlinkPrestador(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    const userId = Number(req.params.userId);
    const linked = db.get(
      'SELECT 1 AS ok FROM contract_providers WHERE contract_id = ? AND user_id = ?',
      [row.id, userId]
    );
    if (!linked) return res.status(404).json({ error: 'Prestador not linked' });
    const open = db.get(
      `SELECT COUNT(*) AS c FROM tasks
       WHERE contract_id = ? AND assignee_id = ? AND status != ?`,
      [row.id, userId, code('tasks.status', 'Concluída')]
    ).c;
    if (open > 0) {
      return res
        .status(400)
        .json({
          error: 'Open tasks block unlink',
          open_tasks: open,
          code: 'OPEN_TASKS_BLOCK_UNLINK',
        });
    }
    // E027 (T007): desvínculo devolve o campo prestadores ao travessão —
    // mesma transação; a recusa acima (tarefas abertas) não grava evento.
    const provider = db.get('SELECT name FROM users WHERE id = ?', [userId]);
    db.transaction((tx) => {
      tx.run('DELETE FROM contract_providers WHERE contract_id = ? AND user_id = ?', [
        row.id,
        userId,
      ]);
      recordContractEvent(tx, {
        contractId: row.id,
        field: PROVIDERS_FIELD,
        prevValue: provider ? provider.name : EMPTY_VALUE,
        newValue: EMPTY_VALUE,
        authorId: req.user.id,
      });
    });
    res.json({ contract: Contract.decorate(db, getContractOr404(db, row.id)) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-008: prorrogação — moves the effective status from atrasado back to
// vigente (SC-003). Encerrado contracts cannot be extended.
function extendContract(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    if (label('contracts.status', row.status) === 'encerrado') {
      return res.status(400).json({ error: 'Contract encerrado cannot be extended', code: 'CONTRACT_CLOSED' });
    }
    const forecast = (req.body || {}).forecast_date;
    if (!validDate(forecast)) {
      return res.status(400).json({ error: 'forecast_date must be YYYY-MM-DD' });
    }
    // E027 (FR-137): prorrogação é mutação de forecast_date — diff na
    // mesma transação; repetir a mesma data não gera entrada (FR-138).
    db.transaction((tx) => {
      tx.run("UPDATE contracts SET forecast_date = ?, updated_at = datetime('now') WHERE id = ?", [
        forecast,
        row.id,
      ]);
      const after = tx.get('SELECT * FROM contracts WHERE id = ?', [row.id]);
      for (const change of diffContractFields(row, after)) {
        recordContractEvent(tx, {
          contractId: row.id,
          field: change.field,
          prevValue: serializeHistoryValue(tx, change.field, change.prev),
          newValue: serializeHistoryValue(tx, change.field, change.next),
          authorId: req.user.id,
        });
      }
    });
    res.json({ contract: Contract.decorate(db, getContractOr404(db, row.id)) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-008: encerramento — final status.
function closeContract(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    if (label('contracts.status', row.status) === 'encerrado') {
      return res.status(400).json({ error: 'Contract already encerrado', code: 'CONTRACT_ALREADY_CLOSED' });
    }
    // E027 (FR-137): encerramento é transição de status gravada (o derivado
    // atrasado nunca é coluna) — entra na trilha como vigente → encerrado.
    db.transaction((tx) => {
      tx.run(
        'UPDATE contracts SET status = ?, updated_at = datetime(\'now\') WHERE id = ?',
        [code('contracts.status', 'encerrado'), row.id]
      );
      const after = tx.get('SELECT * FROM contracts WHERE id = ?', [row.id]);
      for (const change of diffContractFields(row, after)) {
        recordContractEvent(tx, {
          contractId: row.id,
          field: change.field,
          prevValue: serializeHistoryValue(tx, change.field, change.prev),
          newValue: serializeHistoryValue(tx, change.field, change.next),
          authorId: req.user.id,
        });
      }
    });
    res.json({ contract: Contract.decorate(db, getContractOr404(db, row.id)) });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-009: only admin deletes, and deletion removes the contract's data.
function deleteContract(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    const taskIds = db.all('SELECT id FROM tasks WHERE contract_id = ?', [row.id]).map((t) => t.id);
    for (const taskId of taskIds) {
      db.run('DELETE FROM attachments WHERE task_id = ?', [taskId]);
      db.run('DELETE FROM task_photos WHERE task_id = ?', [taskId]);
      db.run('DELETE FROM comments WHERE task_id = ?', [taskId]);
      db.run('DELETE FROM task_history WHERE task_id = ?', [taskId]);
    }
    db.run('DELETE FROM tasks WHERE contract_id = ?', [row.id]);
    db.run('DELETE FROM contract_providers WHERE contract_id = ?', [row.id]);
    // E027 (T007/AD-005): foreign_keys OFF no sql.js — a cascata da trilha
    // é explícita, ao lado do task_history (LGPD: sem órfãos).
    db.run('DELETE FROM contract_history WHERE contract_id = ?', [row.id]);
    db.run('DELETE FROM contracts WHERE id = ?', [row.id]);
    res.json({ message: 'Contract deleted' });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// FR-018: gestor/admin generate the per-contract report (PDF primary, CSV).
function reportPdf(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    const buf = generateContractPdf(db, row.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="contrato-${row.id}.pdf"`);
    res.send(buf);
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function reportCsv(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const row = getContractOr404(db, req.params.id);
    const csv = exportContractCsv(db, row.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="contrato-${row.id}.csv"`);
    res.send(csv);
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// E027 (FR-140/FR-142): leitura da trilha por contrato — newest-first com
// rótulos PT, keyset (created_at, id) e filtros field+author em AND.
// Fail-fast na query antes de qualquer consulta (plano: Error Handling).
function parseTrailQuery(q) {
  const out = {};
  const single = (value, invalidCode, message) => {
    if (Array.isArray(value)) throw httpError(400, message, invalidCode);
    if (value === undefined || value === '') return undefined;
    return value;
  };
  const field = single(q.field, 'TRAIL_FIELD_INVALID', 'field accepts a single value');
  if (field !== undefined) {
    if (!isTrailField(field)) throw httpError(400, 'unknown trail field', 'TRAIL_FIELD_INVALID');
    out.field = field;
  }
  const author = single(q.author, 'TRAIL_AUTHOR_INVALID', 'author accepts a single value');
  if (author !== undefined) {
    const authorId = Number(author);
    if (!Number.isInteger(authorId) || authorId <= 0) {
      throw httpError(400, 'author must be a positive user id', 'TRAIL_AUTHOR_INVALID');
    }
    out.authorId = authorId;
  }
  const cursor = single(q.cursor, 'TRAIL_CURSOR_INVALID', 'cursor accepts a single value');
  if (cursor !== undefined) {
    const parsed = parseTrailCursor(cursor);
    if (!parsed) throw httpError(400, 'invalid cursor', 'TRAIL_CURSOR_INVALID');
    out.cursor = parsed;
  }
  const limit = single(q.limit, 'TRAIL_LIMIT_INVALID', 'limit accepts a single value');
  if (limit !== undefined) {
    const parsed = Number(limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
      throw httpError(400, `limit must be an integer between 1 and ${MAX_LIMIT}`, 'TRAIL_LIMIT_INVALID');
    }
    out.limit = parsed;
  }
  return out;
}

function getContractHistory(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const query = parseTrailQuery(req.query);
    const row = getContractOr404(db, req.params.id);
    res.json(listContractHistory(db, row.id, query));
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

// E027 (T010): 1 chamada de leitura = 1 evento de auditoria (ator, contrato,
// timestamp), montado antes do guard de papel — 200 e 403 emitem igual. A
// loja de auditoria de acesso pertence a E010/E011 (fora do escopo, spec
// §Excluded); o evento no barramento é o ponto de passagem previsto no plano.
function auditTrailRead(req, res, next) {
  emitDomainEvent('contract_trail_read', req.user.domainId, {
    actor: req.user.id,
    contract: Number(req.params.id),
    at: new Date().toISOString(),
  });
  next();
}

// FR-021: schema gate ahead of the handler (SC-012: payload → validação).
const CONTRACT_SCHEMA = {
  name: { required: true, type: 'string', min: 1, max: 200 },
  object: { type: 'string', max: 2000 },
  start_date: { required: true, type: 'date' },
  forecast_date: { type: 'date' },
  perpetual: { type: 'boolean' },
  purpose_id: { type: 'integer', min: 1 },
};

router.use(authenticateToken);
// FR-011 (AD-003): escopo de domínio no roteador — domainId estrangeiro em
// params/query/body é recusado com 403 antes de qualquer consulta.
router.use(scopeDomain());
router.get('/', requireRole('admin', 'gestor', 'prestador'), listContracts);
router.post('/', requireRole('admin', 'gestor'), validate(CONTRACT_SCHEMA), createContract);
router.get('/:id', requireRole('admin', 'gestor', 'prestador'), getContract);
router.put('/:id', requireRole('admin', 'gestor'), updateContract);
router.get('/:id/report.pdf', requireRole('admin', 'gestor'), reportPdf);
router.get('/:id/report.csv', requireRole('admin', 'gestor'), reportCsv);
// E027 (FR-140/FR-141): trilha por contrato — auditoria antes do guard
// (403 idêntico exista o contrato ou não, sem vazar dados de evento).
router.get('/:id/trail', auditTrailRead, requireRole('admin', 'gestor'), getContractHistory);
// FR-009: admin only — requireRole('admin') after the gestor-capable routes.
router.delete('/:id', requireRole('admin'), deleteContract);

// v1 removido em 2026-10-17 — superfície única /api/v2. Segmentos em inglês
// apontam para os handlers que antes serviam /prorrogar, /encerrar e
// /prestadores.
router.post('/:id/extend', requireRole('admin', 'gestor'), extendContract);
router.post('/:id/close', requireRole('admin', 'gestor'), closeContract);
router.post('/:id/providers', requireRole('admin', 'gestor'), linkPrestador);
router.delete('/:id/providers/:userId', requireRole('admin', 'gestor'), unlinkPrestador);

router.createContract = createContract;
router.linkPrestador = linkPrestador;
router.unlinkPrestador = unlinkPrestador;
router.extendContract = extendContract;
router.closeContract = closeContract;
router.deleteContract = deleteContract;
router.listContracts = listContracts;
router.getContract = getContract;
router.getContractHistory = getContractHistory;

module.exports = router;

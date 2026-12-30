'use strict';

// 00028 (E026): modelo de checklist por finalidade — definição, ativação e
// leitura — e os helpers da rodada de respostas no envio para Revisão.
// Dois routers montados em server.js (`purposes` em /api/v2/purposes e `tasks`
// em /api/v2/tasks). As transições de status continuam em tasks.js, que
// importa writeResponses/assertChecklistRound deste arquivo (sem ciclo: este
// arquivo não importa tasks.js).

const express = require('express');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { getDomainDb } = require('../config/database');
const { saveToUploads, decodeAndValidate } = require('../middleware/upload');

const purposeRouter = express.Router();
const taskRouter = express.Router();

const KINDS = ['text', 'photo'];
const MAX_LABEL = 200;
const MAX_TEXT = 4000; // plano §Constraints (STF-003)

function httpError(status, message, code) {
  const err = new Error(message);
  err.status = status;
  if (code) err.code = code;
  return err;
}

// fase 5: emite o code estável junto do texto; `missing` (FR-131) é passado
// aditivamente quando o erro carrega a lista de itens obrigatórios ausentes.
function errorPayload(error) {
  const payload = error.code ? { error: error.message, code: error.code } : { error: error.message };
  if (Array.isArray(error.missing)) payload.missing = error.missing;
  return payload;
}

function modelInvalid(message) {
  return httpError(400, message, 'CHECKLIST_MODEL_INVALID');
}

// --- definição do modelo (FR-128/FR-129) ----------------------------------

// Valida o payload inteiro antes de qualquer escrita: sem itens, rótulo fora
// de 1..200, kind desconhecido, required fora de boolean ou position não
// inteiro → 400 CHECKLIST_MODEL_INVALID (FR-129, sem gravação parcial).
function validateModel(body) {
  const items = body && Array.isArray(body.items) ? body.items : null;
  if (!items || items.length === 0) throw modelInvalid('items must be a non-empty array');
  return items.map((item) => {
    if (!item || typeof item !== 'object') throw modelInvalid('each item must be an object');
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (label.length < 1 || label.length > MAX_LABEL) {
      throw modelInvalid(`label must be 1..${MAX_LABEL} characters`);
    }
    if (!KINDS.includes(item.kind)) throw modelInvalid('kind must be text or photo');
    if (typeof item.required !== 'boolean') throw modelInvalid('required must be a boolean');
    if (!Number.isInteger(item.position)) throw modelInvalid('position must be an integer');
    return { label, kind: item.kind, required: item.required ? 1 : 0, position: item.position };
  });
}

function shapeItem(row) {
  return {
    id: row.id,
    label: row.label,
    kind: row.kind,
    required: !!row.required,
    position: row.position,
    active: !!row.active,
  };
}

function shapeModel(db, model) {
  const items = db
    .all(
      `SELECT id, label, kind, required, position, active FROM checklist_items
       WHERE model_id = ? AND active = 1 ORDER BY position, id`,
      [model.id]
    )
    .map(shapeItem);
  return {
    id: model.id,
    purpose_id: model.purpose_id,
    active: !!model.active,
    activated_at: model.activated_at ?? null,
    items,
  };
}

// Estado de ativação compartilhado por PUT (campo opcional `active`) e pelo
// PATCH de status. Ativar grava activated_at — a isenção do STF-001 compara
// esse timestamp com tasks.review_entered_at. Desativar preserva tudo.
function applyActive(tx, model, active, user) {
  if (active && !model.active) {
    tx.run(
      `UPDATE checklist_models SET active = 1,
       activated_at = strftime('%Y-%m-%d %H:%M:%f', 'now'),
       updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
      [user.id, model.id]
    );
  } else if (!active && model.active) {
    tx.run(
      `UPDATE checklist_models SET active = 0, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
      [user.id, model.id]
    );
  }
}

// FR-128: PUT substitui o modelo inteiro. Itens atuais viram active = 0 em vez
// de DELETE — checklist_responses referencia item_id e a FR-136 exige que
// resposta gravada sobreviva a edição ou remoção de item.
function saveChecklist(db, purposeId, user, body) {
  const items = validateModel(body); // FR-129: valida antes de qualquer escrita
  const purpose = db.get('SELECT id FROM purposes WHERE id = ?', [purposeId]);
  if (!purpose) throw httpError(404, 'Purpose not found', 'PURPOSE_NOT_FOUND');
  const wantActive =
    Object.hasOwn(body || {}, 'active') && typeof body.active === 'boolean' ? body.active : undefined;
  return db.transaction((tx) => {
    let model = tx.get('SELECT * FROM checklist_models WHERE purpose_id = ?', [purposeId]);
    if (!model) {
      tx.run('INSERT INTO checklist_models(purpose_id, created_by) VALUES (?, ?)', [purposeId, user.id]);
      model = tx.get('SELECT * FROM checklist_models WHERE purpose_id = ?', [purposeId]);
    }
    tx.run('UPDATE checklist_items SET active = 0 WHERE model_id = ? AND active = 1', [model.id]);
    for (const item of items) {
      tx.run(
        'INSERT INTO checklist_items(model_id, label, kind, required, position) VALUES (?, ?, ?, ?, ?)',
        [model.id, item.label, item.kind, item.required, item.position]
      );
    }
    if (wantActive !== undefined) applyActive(tx, model, wantActive, user);
    tx.run('UPDATE checklist_models SET updated_by = ?, updated_at = datetime(\'now\') WHERE id = ?', [
      user.id,
      model.id,
    ]);
    return shapeModel(tx, model);
  });
}

// FR-130: ativar/desativar sem apagar itens nem respostas.
function setChecklistActive(db, purposeId, user, active) {
  if (typeof active !== 'boolean') throw modelInvalid('active must be a boolean');
  const model = db.get('SELECT * FROM checklist_models WHERE purpose_id = ?', [purposeId]);
  if (!model) throw httpError(404, 'Checklist model not found', 'CHECKLIST_MODEL_NOT_FOUND');
  db.transaction((tx) => {
    applyActive(tx, model, active, user);
    tx.run('UPDATE checklist_models SET updated_by = ?, updated_at = datetime(\'now\') WHERE id = ?', [
      user.id,
      model.id,
    ]);
  });
  return shapeModel(db, db.get('SELECT * FROM checklist_models WHERE purpose_id = ?', [purposeId]));
}

// --- rodada de respostas (FR-131/FR-132/FR-135) ---------------------------

// Modelo vigente da finalidade do contrato da tarefa; null = FR-133 (fluxo
// atual de E003 sem exigência nova).
function activeModelForTask(db, taskId) {
  return db.get(
    `SELECT cm.* FROM tasks t
     JOIN contracts c ON c.id = t.contract_id
     JOIN checklist_models cm ON cm.purpose_id = c.purpose_id
     WHERE t.id = ? AND cm.active = 1`,
    [taskId]
  );
}

// Valida a rodada contra o modelo vigente no envio (STF-004) e grava DELETE+INSERT
// na transação do chamante (união via db.transaction — AD-002, nada parcial).
// Fotos passam por decodeAndValidate antes de qualquer escrita (FR-132).
function writeResponses(db, task, user, round) {
  const model = activeModelForTask(db, task.id);
  if (!model) return { enforced: false, saved: 0 }; // FR-133
  const items = db.all(
    `SELECT id, label, kind, required, position FROM checklist_items
     WHERE model_id = ? AND active = 1 ORDER BY position, id`,
    [model.id]
  );
  const entries = Array.isArray(round) ? round : [];
  const byItem = new Map();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    byItem.set(Number(entry.item_id), entry); // último wins (rodada substitui)
  }
  const known = new Set(items.map((item) => item.id));
  for (const itemId of byItem.keys()) {
    if (!known.has(itemId)) {
      throw httpError(400, 'Checklist item does not belong to the active model', 'CHECKLIST_ITEM_UNKNOWN');
    }
  }
  const missing = [];
  const textRows = [];
  const photoRows = [];
  for (const item of items) {
    const entry = byItem.get(item.id);
    if (item.kind === 'text') {
      const text = entry && entry.text != null ? String(entry.text).trim() : '';
      if (!text) {
        if (item.required) missing.push(item.id);
        continue;
      }
      if (text.length > MAX_TEXT) {
        throw httpError(400, `text exceeds ${MAX_TEXT} characters`, 'CHECKLIST_RESPONSE_INVALID');
      }
      textRows.push({ item_id: item.id, text });
    } else {
      const photo = entry && entry.photo;
      if (!photo) {
        if (item.required) missing.push(item.id);
        continue;
      }
      // fail-fast: foto inválida recusa a transição inteira (FR-132).
      decodeAndValidate(photo);
      photoRows.push({ item_id: item.id, photo });
    }
  }
  if (missing.length) {
    const err = httpError(400, `Missing required checklist items: ${missing.join(', ')}`, 'CHECKLIST_RESPONSES_MISSING');
    err.missing = missing;
    throw err;
  }
  return db.transaction((tx) => {
    tx.run('DELETE FROM checklist_responses WHERE task_id = ?', [task.id]);
    let saved = 0;
    for (const row of textRows) {
      tx.run(
        'INSERT INTO checklist_responses(task_id, item_id, text, submitted_by) VALUES (?, ?, ?, ?)',
        [task.id, row.item_id, row.text, user.id]
      );
      saved += 1;
    }
    for (const row of photoRows) {
      const photoPath = saveToUploads(row.photo); // validada acima (decodeAndValidate)
      tx.run(
        'INSERT INTO checklist_responses(task_id, item_id, photo_path, submitted_by) VALUES (?, ?, ?, ?)',
        [task.id, row.item_id, photoPath, user.id]
      );
      saved += 1;
    }
    return { enforced: true, saved };
  });
}

// FR-131 nos 3 caminhos de conclusão (PATCH, complete, approve). Exige a
// rodada só quando a entrada nominal em Revisão é posterior à ativação do
// modelo; tarefa já em Revisão na ativação conclui sem exigência (STF-001).
// Os dois carimbos usam precisão de milissegundo (strftime %f) — sem empate
// de segundo entre ativação e envio.
function assertChecklistRound(db, task) {
  const model = activeModelForTask(db, task.id);
  if (!model) return; // FR-133
  const stamp = task.review_entered_at;
  if (!stamp) return; // nunca entrou nominalmente em Revisão sob este regime
  if (model.activated_at && stamp < model.activated_at) return; // STF-001
  const row = db.get('SELECT COUNT(*) AS n FROM checklist_responses WHERE task_id = ?', [task.id]);
  if (!row || row.n === 0) {
    throw httpError(400, 'Checklist round required before conclusion', 'CHECKLIST_ROUND_REQUIRED');
  }
}

// --- leitura (FR-134) -----------------------------------------------------

function shapeResponse(row) {
  return {
    item_id: row.item_id,
    label: row.label ?? null,
    kind: row.kind ?? null,
    text: row.text ?? null,
    photo_path: row.photo_path ?? null,
    submitted_by: row.submitted_by,
    submitted_at: row.submitted_at,
  };
}

// Modelo da finalidade atual (mesmo inativo, para rotuloar) + última rodada.
// Itens removidos do modelo continuam nas respostas via LEFT JOIN (FR-136).
function getTaskChecklist(db, task) {
  const model = db.get(
    `SELECT cm.* FROM tasks t
     JOIN contracts c ON c.id = t.contract_id
     JOIN checklist_models cm ON cm.purpose_id = c.purpose_id
     WHERE t.id = ?`,
    [task.id]
  );
  const responses = db
    .all(
      `SELECT r.item_id, r.text, r.photo_path, r.submitted_by, r.submitted_at,
              i.label, i.kind
       FROM checklist_responses r
       LEFT JOIN checklist_items i ON i.id = r.item_id
       WHERE r.task_id = ?
       ORDER BY r.submitted_at, r.id`,
      [task.id]
    )
    .map(shapeResponse);
  return { checklist: model ? shapeModel(db, model) : null, responses };
}

// --- rotas -----------------------------------------------------------------

function getChecklist(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const purposeId = Number(req.params.purposeId);
    const model = db.get('SELECT * FROM checklist_models WHERE purpose_id = ?', [purposeId]);
    res.json({ checklist: model ? shapeModel(db, model) : null });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function putChecklist(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const checklist = saveChecklist(db, Number(req.params.purposeId), req.user, req.body || {});
    res.json({ checklist });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function patchChecklistStatus(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const body = req.body || {};
    const checklist = setChecklistActive(db, Number(req.params.purposeId), req.user, body.active);
    res.json({ checklist });
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

function getTaskChecklistRoute(req, res) {
  try {
    const db = getDomainDb(req.user.domainId);
    const task = db.get('SELECT * FROM tasks WHERE id = ?', [Number(req.params.id)]);
    // FR-134: admin/gestor veem tudo; prestador só a própria (alheia → 404,
    // mesmo tratamento de FR-013 em getTask).
    if (!task || (req.user.role === 'prestador' && task.assignee_id !== req.user.id)) {
      return res.status(404).json({ error: 'Task not found' });
    }
    res.json(getTaskChecklist(db, task));
  } catch (error) {
    res.status(error.status || 500).json(errorPayload(error));
  }
}

purposeRouter.use(authenticateToken);
// FR-128/FR-130: definir é admin/gestor, como o dicionário de finalidades.
purposeRouter.get('/:purposeId/checklist', requireRole('admin', 'gestor'), getChecklist);
purposeRouter.put('/:purposeId/checklist', requireRole('admin', 'gestor'), putChecklist);
purposeRouter.patch('/:purposeId/checklist/status', requireRole('admin', 'gestor'), patchChecklistStatus);

taskRouter.use(authenticateToken);
taskRouter.get('/:id/checklist', requireRole('admin', 'gestor', 'prestador'), getTaskChecklistRoute);

module.exports = {
  purposes: purposeRouter,
  tasks: taskRouter,
  validateModel,
  saveChecklist,
  setChecklistActive,
  writeResponses,
  assertChecklistRound,
  getTaskChecklist,
  activeModelForTask,
};

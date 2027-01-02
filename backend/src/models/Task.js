'use strict';

const { code, label } = require('../config/enums');

// FR-010 flow: A Fazer → Em Progresso → Revisão → Concluída. O fluxo roda em
// texto PT na borda; o banco guarda o código (config/enums.js, fase 3).
const FLOW = ['A Fazer', 'Em Progresso', 'Revisão', 'Concluída'];

class Task {
  static FLOW = FLOW;

  static flowIndex(status) {
    return FLOW.indexOf(status);
  }

  // 00031 (E029, AD-007): arrastar no kanban avança OU volta uma etapa (±1);
  // pular etapa e ficar no mesmo estado são inválidos. Sair de Concluída não
  // é transição de fluxo — segue só pela reabertura justificada (reopenTask)
  // ou pela manutenção do gestor. Entrar em Concluída continua exigindo o
  // caminho de conclusão (texto/checklist) na rota.
  static isValidTransition(fromStatus, toStatus) {
    const from = Task.flowIndex(fromStatus);
    const to = Task.flowIndex(toStatus);
    if (from < 0 || to < 0) return false;
    if (fromStatus === 'Concluída') return false;
    return Math.abs(to - from) === 1;
  }

  static decorate(db, row) {
    const assignee = row.assignee_id
      ? db.get('SELECT id, name, email FROM users WHERE id = ?', [row.assignee_id])
      : null;
    const contract = db.get('SELECT id, name FROM contracts WHERE id = ?', [row.contract_id]);
    const photoCount = db.get('SELECT COUNT(*) AS c FROM task_photos WHERE task_id = ?', [row.id]).c;
    return {
      ...row,
      // fase 3: código gravado → texto PT exposto (igual ao de antes)
      status: label('tasks.status', row.status),
      assignee_name: assignee ? assignee.name : null,
      assignee_email: assignee ? assignee.email : null,
      contract_name: contract ? contract.name : null,
      photo_count: photoCount,
    };
  }

  static findById(db, id) {
    const row = db.get('SELECT * FROM tasks WHERE id = ?', [Number(id)]);
    if (!row) return null;
    return Task.decorate(db, row);
  }

  static create(db, { contract_id, title, description, priority, assignee_id, due_date }) {
    db.run(
      `INSERT INTO tasks(contract_id, title, description, status, priority, assignee_id, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        contract_id,
        title,
        description || null,
        code('tasks.status', 'A Fazer'),
        priority || 'medium',
        assignee_id || null,
        due_date || null,
      ]
    );
    const id = db.get('SELECT MAX(id) AS id FROM tasks WHERE contract_id = ?', [contract_id]).id;
    return Task.findById(db, id);
  }

  static update(db, id, fields) {
    const allowed = ['title', 'description', 'priority', 'assignee_id', 'due_date'];
    const sets = [];
    const params = [];
    for (const key of allowed) {
      if (Object.hasOwn(fields, key)) {
        sets.push(`${key} = ?`);
        params.push(fields[key]);
      }
    }
    if (!sets.length) return Task.findById(db, id);
    sets.push("updated_at = datetime('now')");
    params.push(id);
    db.run(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, params);
    return Task.findById(db, id);
  }

  static addHistory(db, taskId, action, userId, note = null) {
    db.run('INSERT INTO task_history(task_id, user_id, action, note) VALUES (?, ?, ?, ?)', [
      taskId,
      userId,
      action,
      note,
    ]);
  }

  static history(db, taskId) {
    return db.all(
      `SELECT h.id, h.task_id, h.user_id, h.action, h.note, h.created_at, u.name AS user_name
       FROM task_history h LEFT JOIN users u ON u.id = h.user_id
       WHERE h.task_id = ? ORDER BY h.id`,
      [taskId]
    );
  }
}

module.exports = Task;

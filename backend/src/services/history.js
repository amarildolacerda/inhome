'use strict';

// E027 (FR-137..FR-142): trilha de alterações do contrato. Gravação
// append-only na mesma transação da mutação (AD-001) com valores já
// serializados em PT (AD-002); leitura keyset (created_at, id) newest-first
// com rótulos por coluna (FR-140) e filtros field+author em AND (FR-142).

const { label } = require('../config/enums');

// Colunas mutáveis de contracts (FR-137). id/created_by/created_at são
// estrutura, não mutação; updated_at é isento e atrasado é derivado na
// leitura (FR-138) — nenhum dos três vira evento.
const MUTABLE_COLUMNS = [
  'name',
  'object',
  'purpose_id',
  'start_date',
  'forecast_date',
  'perpetual',
  'status',
];

// Ordem do formulário de contrato: define o resumo da entrada de criação
// (Key Entities: lista dos campos preenchidos, na ordem do formulário).
const FORM_ORDER = ['name', 'object', 'purpose_id', 'start_date', 'forecast_date', 'perpetual'];

// Rótulos PT por coluna — fonte única da UI (FR-140) e do filtro (FR-142).
const FIELD_LABELS = Object.freeze({
  name: 'Nome',
  object: 'Objeto',
  purpose_id: 'Finalidade',
  start_date: 'Início',
  forecast_date: 'Previsão',
  perpetual: 'Perpétuo',
  status: 'Status',
  'criação': 'Criação',
  prestadores: 'Prestadores',
});

const CREATION_FIELD = 'criação';
const PROVIDERS_FIELD = 'prestadores';
const EMPTY_VALUE = '—';
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function fieldLabel(field) {
  return FIELD_LABELS[field] ?? field;
}

function isTrailField(field) {
  return Object.prototype.hasOwnProperty.call(FIELD_LABELS, field);
}

// Serializa o valor antes de gravar (AD-002): enum vira texto PT, referência
// vira nome, vazio vira travessão — a UI e o filtro leem o mesmo texto.
function serializeHistoryValue(db, field, value) {
  if (value === null || value === undefined || value === '') return EMPTY_VALUE;
  if (field === 'perpetual') return Number(value) ? 'Sim' : 'Não';
  if (field === 'status') return label('contracts.status', Number(value));
  if (field === 'purpose_id') {
    const purpose = db.get('SELECT name FROM purposes WHERE id = ?', [Number(value)]);
    return purpose ? purpose.name : EMPTY_VALUE;
  }
  return String(value);
}

// Diff por coluna mutável entre o row antes e depois da escrita (FR-137).
// updated_at muda sozinho a cada UPDATE e fica fora da lista; conjunto
// vazio = no-op, que não gera entrada (FR-138). NULL e string vazia são o
// mesmo estado vazio.
function diffContractFields(before, after) {
  const changes = [];
  for (const column of MUTABLE_COLUMNS) {
    const prev = before ? before[column] : null;
    const next = after ? after[column] : null;
    if (prev === next) continue;
    if ((prev === null || prev === '') && (next === null || next === '')) continue;
    changes.push({ field: column, prev, next });
  }
  return changes;
}

// Uma linha append-only dentro da transação aberta do chamante (FR-137): o
// evento nasce e morre com a mutação — sem transação própria, sem meio
// caminho gravado.
function recordContractEvent(db, { contractId, field, prevValue, newValue, authorId }) {
  db.run(
    `INSERT INTO contract_history(contract_id, field, prev_value, new_value, author_id)
     VALUES (?, ?, ?, ?, ?)`,
    [
      Number(contractId),
      field,
      prevValue == null ? null : prevValue,
      newValue == null ? null : newValue,
      authorId == null ? null : Number(authorId),
    ]
  );
  // sql.js export() (chamado por persist()) zera last_insert_rowid — o MAX
  // estável cobre o caminho fora de transação; em transação não há persist.
  const id = db.get('SELECT MAX(id) AS id FROM contract_history').id;
  return db.get('SELECT * FROM contract_history WHERE id = ?', [id]);
}

// Resumo da entrada única de criação: campos preenchidos na ordem do
// formulário; perpetual 0 e status são default, não preenchimento.
function creationSummary(db, row) {
  const filled = [];
  for (const column of FORM_ORDER) {
    const value = row ? row[column] : null;
    if (value === null || value === undefined || value === '') continue;
    if (column === 'perpetual' && !Number(value)) continue;
    filled.push(fieldLabel(column));
  }
  return filled.join(', ');
}

// Cursor keyset `created_at|id` (FR-142): timestamp é datetime('now') sem
// '|', então o último separador é estável. Formato inválido vira null — a
// rota responde 400 antes de consultar.
function parseTrailCursor(raw) {
  if (typeof raw !== 'string') return null;
  const sep = raw.lastIndexOf('|');
  if (sep <= 0 || sep === raw.length - 1) return null;
  const createdAt = raw.slice(0, sep);
  const id = Number(raw.slice(sep + 1));
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(createdAt)) return null;
  if (!Number.isInteger(id) || id <= 0) return null;
  return { createdAt, id };
}

// Leitura keyset da trilha (FR-140/FR-142): newest-first por
// (created_at, id) DESC; filtros field e author ativos juntos (AND, um
// valor cada); a página+1 decide a próxima cursor sem COUNT — estável sob
// append concorrente, sem repetir nem omitir entrada.
function listContractHistory(db, contractId, { field, authorId, cursor, limit } = {}) {
  const pageSize =
    Number.isInteger(limit) && limit >= 1 && limit <= MAX_LIMIT ? limit : DEFAULT_LIMIT;
  const where = ['h.contract_id = ?'];
  const params = [Number(contractId)];
  if (field) {
    where.push('h.field = ?');
    params.push(field);
  }
  if (authorId) {
    where.push('h.author_id = ?');
    params.push(Number(authorId));
  }
  if (cursor) {
    where.push('(h.created_at < ? OR (h.created_at = ? AND h.id < ?))');
    params.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }
  const rows = db.all(
    `SELECT h.id, h.contract_id, h.field, h.prev_value, h.new_value,
            h.author_id, h.created_at, u.name AS author_name
       FROM contract_history h
       LEFT JOIN users u ON u.id = h.author_id
      WHERE ${where.join(' AND ')}
      ORDER BY h.created_at DESC, h.id DESC
      LIMIT ?`,
    [...params, pageSize + 1]
  );
  const hasMore = rows.length > pageSize;
  const page = hasMore ? rows.slice(0, pageSize) : rows;
  const last = page[page.length - 1];
  return {
    entries: page.map((row) => ({
      id: row.id,
      field: row.field,
      field_label: fieldLabel(row.field),
      old_value: row.prev_value ?? null,
      new_value: row.new_value ?? null,
      author_id: row.author_id ?? null,
      author_name: row.author_name ?? null,
      created_at: row.created_at,
    })),
    next_cursor: hasMore && last ? `${last.created_at}|${last.id}` : null,
    limit: pageSize,
  };
}

module.exports = {
  MUTABLE_COLUMNS,
  FIELD_LABELS,
  CREATION_FIELD,
  PROVIDERS_FIELD,
  EMPTY_VALUE,
  DEFAULT_LIMIT,
  MAX_LIMIT,
  fieldLabel,
  isTrailField,
  serializeHistoryValue,
  diffContractFields,
  recordContractEvent,
  creationSummary,
  parseTrailCursor,
  listContractHistory,
};

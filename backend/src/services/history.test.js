'use strict';

// E027 (T002): acceptance tests da trilha de alterações — FR-137 gravação
// por campo na transação, FR-138 no-op/updated_at/derivado, FR-139 sem
// backfill e FR-142 keyset com filtros em AND.

const test = require('node:test');
const assert = require('node:assert');
const { setupDataDir, initTestDb } = require('../support/testenv');

setupDataDir('sddp-history-service-');

const database = require('../config/database');
const {
  diffContractFields,
  serializeHistoryValue,
  recordContractEvent,
  creationSummary,
  parseTrailCursor,
  listContractHistory,
  CREATION_FIELD,
  PROVIDERS_FIELD,
  EMPTY_VALUE,
} = require('./history');

let db;

function seedEvent({
  contractId = 10,
  field = 'name',
  prev = 'Obra A',
  next = 'Obra B',
  authorId = 1,
  createdAt = '2026-12-01 10:00:00',
}) {
  db.run(
    `INSERT INTO contract_history(contract_id, field, prev_value, new_value, author_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [contractId, field, prev, next, authorId, createdAt]
  );
  return db.get('SELECT MAX(id) AS id FROM contract_history').id;
}

function trailCount(contractId = 10) {
  return db.get('SELECT COUNT(*) AS c FROM contract_history WHERE contract_id = ?', [contractId]).c;
}

test.before(async () => {
  await initTestDb();
  db = database.createDomainDb(3001);
  db.run(
    "INSERT INTO users(id, name, email, password_hash, role) VALUES (1, 'Ana Admin', 'ana@h.test', 'x', 'admin')"
  );
  db.run(
    "INSERT INTO users(id, name, email, password_hash, role) VALUES (2, 'Gil Gestor', 'gil@h.test', 'x', 'gestor')"
  );
  db.run("INSERT INTO purposes(id, name) VALUES (5, 'Obra')");
  db.run(
    `INSERT INTO contracts(id, name, object, purpose_id, start_date, forecast_date, perpetual, created_by)
     VALUES (10, 'Obra A', 'reforma', 5, '2026-01-01', '2026-12-31', 0, 1)`
  );
});

test('FR-137 grava entrada por campo: diff, serialização PT e evento na transação', () => {
  const before = db.get('SELECT * FROM contracts WHERE id = 10');
  const after = { ...before, name: 'Obra B', forecast_date: '2027-03-31' };

  const changes = diffContractFields(before, after);
  assert.deepStrictEqual(
    changes.map((c) => c.field),
    ['name', 'forecast_date']
  );

  assert.strictEqual(serializeHistoryValue(db, 'status', 1), 'vigente');
  assert.strictEqual(serializeHistoryValue(db, 'perpetual', 1), 'Sim');
  assert.strictEqual(serializeHistoryValue(db, 'perpetual', 0), 'Não');
  assert.strictEqual(serializeHistoryValue(db, 'purpose_id', 5), 'Obra');
  assert.strictEqual(serializeHistoryValue(db, 'object', null), EMPTY_VALUE);

  // Evento na transação aberta: commit grava, rollback desfaz tudo.
  db.transaction((tx) => {
    recordContractEvent(tx, {
      contractId: 10,
      field: 'name',
      prevValue: 'Obra A',
      newValue: 'Obra B',
      authorId: 1,
    });
  });
  const row = db.get('SELECT * FROM contract_history WHERE contract_id = 10');
  assert.strictEqual(row.field, 'name');
  assert.strictEqual(row.prev_value, 'Obra A');
  assert.strictEqual(row.new_value, 'Obra B');
  assert.strictEqual(row.author_id, 1);

  assert.throws(() =>
    db.transaction((tx) => {
      recordContractEvent(tx, { contractId: 10, field: 'name', prevValue: 'x', newValue: 'y', authorId: 1 });
      throw new Error('mutation failed');
    })
  );
  assert.strictEqual(trailCount(), 1, 'rollback não deixa evento órfão');

  // Criação = entrada única com o resumo dos campos preenchidos.
  const creation = db.get('SELECT * FROM contracts WHERE id = 10');
  assert.strictEqual(
    creationSummary(db, creation),
    'Nome, Objeto, Finalidade, Início, Previsão'
  );
  const event = recordContractEvent(db, {
    contractId: 10,
    field: CREATION_FIELD,
    prevValue: EMPTY_VALUE,
    newValue: creationSummary(db, creation),
    authorId: 1,
  });
  assert.strictEqual(event.field, 'criação');
  assert.strictEqual(event.prev_value, EMPTY_VALUE);
});

test('FR-138 no-op, updated_at e status derivado não geram entrada', () => {
  const before = db.get('SELECT * FROM contracts WHERE id = 10');

  // Envio idêntico: zero mudanças de coluna mutável.
  assert.deepStrictEqual(diffContractFields(before, { ...before }), []);

  // updated_at muda a cada UPDATE mas é isento (FR-138).
  const touched = { ...before, updated_at: '2026-12-31 23:59:59' };
  assert.deepStrictEqual(diffContractFields(before, touched), []);

  // atrasado é derivado na leitura: previsão vencida não altera a coluna
  // status (guardada em vigente/encerrado) e não vira evento de status.
  const overdueRead = { ...before, forecast_date: '2020-01-01' };
  const changes = diffContractFields(before, overdueRead);
  assert.deepStrictEqual(
    changes.map((c) => c.field),
    ['forecast_date']
  );
  assert.ok(
    db.get('SELECT COUNT(*) AS c FROM contract_history WHERE field = ?', ['status']).c === 0 ||
      db.all('SELECT * FROM contract_history WHERE field = ?', ['status']).every((r) => r.new_value !== 'atrasado'),
    'nenhuma entrada carrega o derivado atrasado'
  );

  // NULL e string vazia são o mesmo estado vazio.
  assert.deepStrictEqual(diffContractFields({ object: null }, { object: '' }), []);
});

test('FR-139 sem backfill: contrato anterior à entrega não ganha entradas', () => {
  // A migração cria a tabela (IF NOT EXISTS) sem tocar em contratos já
  // existentes — a trilha começa na primeira mutação posterior.
  const legacy = db.get('SELECT COUNT(*) AS c FROM contract_history WHERE contract_id = 10');
  const legacyRows = legacy.c;
  assert.ok(Number.isInteger(legacyRows));

  db.run(
    "INSERT INTO contracts(id, name, start_date, forecast_date) VALUES (11, 'Obra Antiga', '2020-01-01', '2021-12-31')"
  );
  assert.strictEqual(trailCount(11), 0, 'contrato legado nasce sem trilha');

  // Mutação posterior registra; a leitura não inventa histórico.
  db.run("UPDATE contracts SET name = 'Obra Antiga II' WHERE id = 11");
  const after = db.get('SELECT * FROM contracts WHERE id = 11');
  const before = { ...after, name: 'Obra Antiga' };
  const changes = diffContractFields(before, after);
  assert.strictEqual(changes.length, 1);
  recordContractEvent(db, {
    contractId: 11,
    field: 'name',
    prevValue: 'Obra Antiga',
    newValue: 'Obra Antiga II',
    authorId: 1,
  });
  assert.strictEqual(trailCount(11), 1);
  assert.strictEqual(trailCount(10), legacyRows, 'trilha do contrato 10 não muda');
});

test('FR-142 keyset newest-first: página exata e página + 1 sem repetição', () => {
  db.run('DELETE FROM contract_history');
  // 5 entradas no mesmo segundo: o desempate é o id DESC (STF-002).
  for (let i = 1; i <= 5; i += 1) {
    seedEvent({ field: 'name', prev: `v${i - 1}`, next: `v${i}`, createdAt: '2026-12-01 10:00:00' });
  }

  // Página exata (limit = total): sem próxima cursor.
  const exact = listContractHistory(db, 10, { limit: 5 });
  assert.strictEqual(exact.entries.length, 5);
  assert.strictEqual(exact.next_cursor, null);
  assert.strictEqual(exact.entries[0].new_value, 'v5', 'mais recente primeiro');
  assert.strictEqual(exact.entries[4].new_value, 'v1');

  // Página + 1 (limit = total - 1): cursor devolve exatamente o resto.
  const first = listContractHistory(db, 10, { limit: 4 });
  assert.strictEqual(first.entries.length, 4);
  assert.ok(first.next_cursor, 'há próxima página');
  const second = listContractHistory(db, 10, { limit: 4, cursor: parseTrailCursor(first.next_cursor) });
  assert.strictEqual(second.entries.length, 1);
  assert.strictEqual(second.next_cursor, null);
  const ids = [...first.entries, ...second.entries].map((e) => e.id);
  assert.strictEqual(new Set(ids).size, 5, 'sem repetição nem omissão');
  assert.deepStrictEqual(
    [...first.entries, ...second.entries].map((e) => e.new_value),
    ['v5', 'v4', 'v3', 'v2', 'v1']
  );

  // Cursor na última entrada devolvida → página vazia, sem erro (US3 cenário 2).
  const lastEntry = second.entries[second.entries.length - 1];
  const tail = listContractHistory(db, 10, {
    cursor: parseTrailCursor(`${lastEntry.created_at}|${lastEntry.id}`),
  });
  assert.strictEqual(tail.entries.length, 0);
  assert.strictEqual(tail.next_cursor, null);
});

test('FR-142 filtros field e author ativos juntos (AND, um valor cada)', () => {
  db.run('DELETE FROM contract_history');
  seedEvent({ field: 'name', authorId: 1, prev: 'a', next: 'b', createdAt: '2026-12-02 09:00:00' });
  seedEvent({ field: 'name', authorId: 2, prev: 'c', next: 'd', createdAt: '2026-12-02 09:00:01' });
  seedEvent({ field: PROVIDERS_FIELD, authorId: 1, prev: EMPTY_VALUE, next: 'Paulo', createdAt: '2026-12-02 09:00:02' });

  const byField = listContractHistory(db, 10, { field: 'name' });
  assert.strictEqual(byField.entries.length, 2);

  const byAuthor = listContractHistory(db, 10, { authorId: 2 });
  assert.strictEqual(byAuthor.entries.length, 1);
  assert.strictEqual(byAuthor.entries[0].author_name, 'Gil Gestor');

  const both = listContractHistory(db, 10, { field: 'name', authorId: 1 });
  assert.strictEqual(both.entries.length, 1, 'AND: name E autor 1');
  assert.strictEqual(both.entries[0].field_label, 'Nome');

  // Filtro sem correspondências → página vazia, sem erro.
  const none = listContractHistory(db, 10, { field: 'status', authorId: 2 });
  assert.strictEqual(none.entries.length, 0);
  assert.strictEqual(none.next_cursor, null);

  // Rótulos PT por coluna (FR-140) e campo especial.
  const providers = listContractHistory(db, 10, { field: PROVIDERS_FIELD });
  assert.strictEqual(providers.entries[0].field_label, 'Prestadores');
});

test('FR-142 cursor: formato `created_at|id` válido e inválido', () => {
  assert.deepStrictEqual(parseTrailCursor('2026-12-01 10:00:00|12'), {
    createdAt: '2026-12-01 10:00:00',
    id: 12,
  });
  assert.strictEqual(parseTrailCursor('lixo'), null);
  assert.strictEqual(parseTrailCursor('2026-12-01 10:00:00|abc'), null);
  assert.strictEqual(parseTrailCursor('|5'), null);
  assert.strictEqual(parseTrailCursor('2026-12-01T10:00:00|5'), null);
  assert.strictEqual(parseTrailCursor(42), null);
});

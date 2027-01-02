'use strict';

// 00031 (E029, AD-007): transição do kanban é ±1 — avançar ou voltar uma
// etapa; pular etapa, ficar no mesmo estado e sair de Concluída são
// inválidos (sair de Concluída só pela reabertura justificada).

const test = require('node:test');
const assert = require('node:assert');
const Task = require('./Task');

test('E029 isValidTransition avança uma etapa', () => {
  assert.strictEqual(Task.isValidTransition('A Fazer', 'Em Progresso'), true);
  assert.strictEqual(Task.isValidTransition('Em Progresso', 'Revisão'), true);
  assert.strictEqual(Task.isValidTransition('Revisão', 'Concluída'), true);
});

test('E029 isValidTransition volta uma etapa', () => {
  assert.strictEqual(Task.isValidTransition('Em Progresso', 'A Fazer'), true);
  assert.strictEqual(Task.isValidTransition('Revisão', 'Em Progresso'), true);
});

test('E029 isValidTransition recusa pular etapa, mesmo estado e sair de Concluída', () => {
  assert.strictEqual(Task.isValidTransition('A Fazer', 'Revisão'), false);
  assert.strictEqual(Task.isValidTransition('A Fazer', 'Concluída'), false);
  assert.strictEqual(Task.isValidTransition('Revisão', 'A Fazer'), false);
  assert.strictEqual(Task.isValidTransition('Em Progresso', 'Em Progresso'), false);
  assert.strictEqual(Task.isValidTransition('Concluída', 'Revisão'), false);
  assert.strictEqual(Task.isValidTransition('Concluída', 'Concluída'), false);
  assert.strictEqual(Task.isValidTransition('Inexistente', 'A Fazer'), false);
  assert.strictEqual(Task.isValidTransition('A Fazer', 'Inexistente'), false);
});

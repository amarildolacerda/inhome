# Data Integrity Checklist: Checklist por tarefa (00028)
**Created**: 2026-12-04 | **Feature**: [spec.md](../spec.md)

## Completeness

- [X] CHK047 O modelo tem dono (finalidade) e é único por ela, com estado ativo explícito? [Completeness, Spec §Key Entities] <!-- Evaluator: Covered by plan.md §Data Model Summary -->
- [X] CHK048 A rodada inteira entra na mesma transação da mudança de status? [Completeness, Spec §FR-131] <!-- Evaluator: Covered by plan.md §Data Model Summary -->
- [X] CHK049 A substituição de rodada em reabertura ou rejeição está definida sem apagar o que foi respondido? [Completeness, Spec §FR-135] <!-- Evaluator: Covered by spec §FR-135 -->
- [X] CHK050 Item removido do modelo preserva a resposta já gravada? [Completeness, Spec §FR-136] <!-- Evaluator: Covered by spec §Edge Cases & Boundaries -->

## Clarity

- [X] CHK051 Fica claro que desativar o modelo não apaga itens nem respostas? [Clarity, Spec §FR-130] <!-- Evaluator: Covered by spec §FR-130 -->
- [X] CHK052 O limite de 4000 caracteres da resposta de texto está declarado? [Clarity, Spec §Assumptions & Risks] <!-- Evaluator: Covered by plan.md §Technical Context -->

## Consistency

- [X] CHK053 A completude é avaliada contra o modelo vigente no envio, não na conclusão? [Consistency, Spec §FR-131] <!-- Evaluator: Covered by spec §Stress-Test Findings (STF-004) -->
- [X] CHK054 O modelo segue o isolamento por domínio das demais tabelas? [Consistency, Spec §Assumptions & Risks] <!-- Evaluator: Covered by data-model.md -->

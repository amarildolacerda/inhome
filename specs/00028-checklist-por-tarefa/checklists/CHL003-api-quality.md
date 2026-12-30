# API Quality Checklist: Checklist por tarefa (00028)
**Created**: 2026-12-04 | **Feature**: [spec.md](../spec.md)

## Completeness

- [X] CHK055 O contrato declara método, caminho, corpo e respostas das quatro rotas novas? [Completeness, Spec §Implementation Signals] <!-- Evaluator: Covered by contracts/checklist.yaml -->
- [X] CHK056 O corpo do PATCH /status com `checklist` está declarado com o enum de status? [Completeness, Spec §FR-131] <!-- Evaluator: Covered by contracts/checklist.yaml -->
- [X] CHK057 Os itens obrigatórios faltantes voltam com a lista completa e o campo `missing`? [Completeness, Spec §FR-131] <!-- Evaluator: Covered by plan.md §Error Handling Strategy -->
- [X] CHK058 A leitura das respostas na tarefa tem endpoint declarado? [Completeness, Spec §FR-134] <!-- Evaluator: Covered by contracts/checklist.yaml -->

## Clarity

- [X] CHK059 Fica claro que PUT substitui o modelo inteiro em vez de mesclar? [Clarity, Spec §FR-128] <!-- Evaluator: Covered by contracts/checklist.yaml -->
- [X] CHK060 A ativação e desativação têm rota própria com corpo `active` booleano? [Clarity, Spec §FR-130] <!-- Evaluator: Covered by contracts/checklist.yaml -->

## Consistency

- [X] CHK061 Os nomes de campo do contrato batem com o data-model e o plan (`item_id`, `kind`, `position`)? [Consistency, Spec §Key Entities] <!-- Evaluator: Covered by plan.md §Requirement Coverage Map -->
- [X] CHK062 Cada requisito P1 tem um stub de aceite rastreável? [Consistency, Spec §Acceptance Test Stubs] <!-- Evaluator: Covered by plan.md §Acceptance Test Stubs -->

# API Quality Checklist: App próprio do prestador (00027)
**Created**: 2026-11-26 | **Feature**: [spec.md](../spec.md)

## Completeness

- [X] CHK017 O contrato declara método, caminho, corpo e respostas das quatro rotas? [Completeness, Spec §Implementation Signals] <!-- Evaluator: Covered by contracts/push.yaml -->
- [X] CHK018 Os estados visíveis de notificação estão definidos sem ambiguidade? [Completeness, Spec §FR-118] <!-- Evaluator: Covered by spec §FR-118 -->
- [X] CHK019 A lista de aparelhos e a remoção individual estão declaradas? [Completeness, Spec §FR-126] <!-- Evaluator: Covered by spec §FR-126 -->
- [X] CHK020 O destino da abertura ao tocar na notificação está especificado? [Completeness, Spec §FR-127] <!-- Evaluator: Covered by spec §FR-127 -->

## Clarity

- [X] CHK021 Fica claro que o service worker não armazena respostas de `/api`? [Clarity, Spec §FR-125] <!-- Evaluator: Covered by spec §FR-125 -->
- [X] CHK022 O que conta como opt-in de push por usuário está definido? [Clarity, Spec §FR-123] <!-- Evaluator: Covered by plan.md §Architecture Decisions -->

## Consistency

- [X] CHK023 A tela e o contrato usam os mesmos nomes de campo (`endpoint`, `keys`, `id`)? [Consistency, Spec §FR-119] <!-- Evaluator: Covered by plan.md §Requirement Coverage Map -->
- [X] CHK024 Cada requisito P1 tem um stub de aceite rastreável? [Consistency, Spec §Acceptance Test Stubs] <!-- Evaluator: Covered by plan.md §Acceptance Test Stubs -->

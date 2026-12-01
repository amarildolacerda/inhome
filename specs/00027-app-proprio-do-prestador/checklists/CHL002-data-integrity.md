# Data Integrity Checklist: App próprio do prestador (00027)
**Created**: 2026-11-26 | **Feature**: [spec.md](../spec.md)

## Completeness

- [X] CHK009 A tabela de inscrições tem dono, endpoint único e datas definidas? [Completeness, Spec §Key Entities] <!-- Evaluator: Covered by spec §Key Entities -->
- [X] CHK010 O rebuild do CHECK do canal preserva linhas e a UNIQUE de dedup? [Completeness, Spec §FR-122] <!-- Evaluator: Covered by plan.md §Data Model Summary -->
- [X] CHK011 A remoção silenciosa de inscrição morta (404/410) está definida? [Completeness, Spec §FR-121] <!-- Evaluator: Covered by spec §FR-121 -->
- [X] CHK012 O par VAPID é gerado uma vez e persistido entre reinícios? [Completeness, Spec §FR-119] <!-- Evaluator: Covered by spec §FR-119 -->

## Clarity

- [X] CHK013 Fica claro que inscrições pertencem ao banco do próprio domínio? [Clarity, Spec §Edge Cases & Boundaries] <!-- Evaluator: Covered by spec §Edge Cases & Boundaries -->
- [X] CHK014 A entrega é declarada como best-effort, sem fila de garantia? [Clarity, Spec §Key Entities] <!-- Evaluator: Covered by spec §Key Entities -->

## Consistency

- [X] CHK015 O push da régua usa a mesma identidade de dedup dos demais canais? [Consistency, Spec §FR-122] <!-- Evaluator: Covered by plan.md §Architecture Decisions -->
- [X] CHK016 Sem opt-in, `in_app` e `email` permanecem com o comportamento anterior? [Consistency, Spec §FR-123] <!-- Evaluator: Covered by spec §FR-123 -->

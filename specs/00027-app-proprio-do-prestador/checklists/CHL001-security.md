# Security Checklist: App próprio do prestador (00027)
**Created**: 2026-11-26 | **Feature**: [spec.md](../spec.md)

## Completeness

- [X] CHK001 As rotas de push exigem JWT e domínio da sessão antes de qualquer leitura? [Completeness, Spec §FR-119] <!-- Evaluator: Covered by spec §FR-119 -->
- [X] CHK002 A chave privada VAPID fica fora do repositório e fora dos artefatos? [Completeness, Spec §FR-119] <!-- Evaluator: Covered by plan.md §Data Model Summary -->
- [X] CHK003 O payload de inscrição é validado estritamente antes de qualquer escrita? [Completeness, Spec §Edge Cases & Boundaries] <!-- Evaluator: Covered by plan.md §Error Handling Strategy -->
- [X] CHK004 Só o dono da sessão enxerga e remove os próprios aparelhos? [Completeness, Spec §FR-126] <!-- Evaluator: Covered by spec §FR-126 -->

## Clarity

- [X] CHK005 Fica claro que o push nunca substitui a autorização de papel do backend? [Clarity, Spec §Assumptions & Risks] <!-- Evaluator: Covered by spec §Assumptions & Risks -->
- [X] CHK006 A permissão negada vira estado orientado, sem laço de repetição? [Clarity, Spec §Edge Cases & Boundaries] <!-- Evaluator: Covered by spec §Edge Cases & Boundaries -->

## Consistency

- [X] CHK007 Os guards seguem o padrão `authenticateToken`, `scopeDomain` e `requireRole` do projeto? [Consistency, Spec §FR-119] <!-- Evaluator: Covered by plan.md §API Surface Summary -->
- [X] CHK008 Nenhum segredo ou token de inscrição é logado ou devolvido em erro? [Consistency, Spec §Edge Cases & Boundaries] <!-- Evaluator: Covered by plan.md §Error Handling Strategy -->

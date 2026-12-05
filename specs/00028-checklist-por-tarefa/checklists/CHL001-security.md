# Security Checklist: Checklist por tarefa (00028)
**Created**: 2026-12-04 | **Feature**: [spec.md](../spec.md)

## Completeness

- [X] CHK039 As rotas de checklist exigem JWT e papel admin/gestor antes de qualquer leitura ou escrita? [Completeness, Spec §FR-128] <!-- Evaluator: Covered by plan.md §API Surface Summary -->
- [X] CHK040 O envio para Revisão valida item obrigatório e foto antes de qualquer gravação? [Completeness, Spec §FR-131] <!-- Evaluator: Covered by spec §FR-131 -->
- [X] CHK041 A foto de item passa pela mesma validação de tipo e tamanho de E003? [Completeness, Spec §FR-132] <!-- Evaluator: Covered by plan.md §Architecture Decisions (AD-004) -->
- [X] CHK042 A leitura das respostas é restrita ao domínio da sessão? [Completeness, Spec §FR-134] <!-- Evaluator: Covered by plan.md §API Surface Summary -->

## Clarity

- [X] CHK043 Fica claro que sem modelo ativo nada muda no fluxo atual? [Clarity, Spec §FR-133] <!-- Evaluator: Covered by spec §FR-133 -->
- [X] CHK044 A isenção da tarefa já em Revisão na ativação está definida sem ambiguidade? [Clarity, Spec §Edge Cases & Boundaries] <!-- Evaluator: Covered by spec §Stress-Test Findings (STF-001) -->

## Consistency

- [X] CHK045 Os códigos de erro novos são estáveis e aditivos, sem substituir os atuais? [Consistency, Spec §FR-131] <!-- Evaluator: Covered by plan.md §Error Handling Strategy -->
- [X] CHK046 Definir é admin/gestor e preencher é do prestador atribuído, como nas demais features? [Consistency, Spec §Assumptions & Risks] <!-- Evaluator: Covered by spec §Assumptions & Risks -->

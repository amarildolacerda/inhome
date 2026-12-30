# Research: Checklist por tarefa

> E026 · 2026-12-04 · Modelo de checklist por finalidade, preenchido no envio para Revisão, sem assinatura no MVP.

## Ancoragem do modelo

- **Decision**: modelo por finalidade do contrato (`purposes`), 3 tabelas novas por domínio, 1 modelo por finalidade.
- **Rationale**: o clarify de 2026-12-04 fixou "por finalidade" como tipo de serviço; tabela própria permite itens ordenados, resposta por tarefa e preservação após remoção, sem JSON opaco.
- **Rejected**: JSON em coluna de `purposes` — sem UNIQUE por item nem integridade referencial; entidade por tipo de serviço — decisão rejeitada no clarify; modelo global — perde a variação por tipo de contrato.
- **Pitfalls**: ativação após tarefa em Revisão não pode virar bloqueio retroativo (STF-001); desativação não pode apagar respostas.
- **Sources**: specs/00028-checklist-por-tarefa/spec.md, backend/src/routes/finalidades.js

## Ponto de preenchimento e validação

- **Decision**: campo `checklist` opcional no `PATCH /tasks/:id/status` quando o destino é Revisão; validação completa antes de qualquer escrita, na mesma transação do `UPDATE status`.
- **Rationale**: é o único caminho nominal Em Progresso → Revisão (E003); atomicidade entrega "nada é gravado" do FR-131 sem endpoint novo de transição.
- **Rejected**: endpoint dedicado de envio — duplica o fluxo de status e exige sincronia entre duas escritas; multipart — o backend é JSON base64 hoje (E003/E014).
- **Pitfalls**: payload maior com fotos de item; fotos validadas por `decodeAndValidate` (E003) antes do INSERT, uma por item (STF-002).
- **Sources**: backend/src/routes/tasks.js, backend/src/middleware/upload.js

## Verificação na conclusão

- **Decision**: `assertChecklistRound` nos três caminhos para Concluída (PATCH, `complete`, `approve`); isenção por `tasks.review_entered_at < checklist_models.activated_at`.
- **Rationale**: FR-131 exige verificação em qualquer caminho; o timestamp resolve a isenção retroativa do STF-001 sem tocar em tarefas existentes na ativação.
- **Rejected**: exigir rodada só no envio — `approve` e `complete` dariam Concluída sem conferência; bloquear por modelo vigente na conclusão — viola STF-004 (completude vale no envio).
- **Sources**: specs/00028-checklist-por-tarefa/spec.md §Stress-Test Findings

## Padrões de qualidade (checklists)

- **Decision**: 3 domínios da fila — Security (guards e limites de upload), Data Integrity (atomicidade e preservação de respostas), API Quality (contrato e códigos estáveis); itens de requisito, não de implementação.
- **Rationale**: sinal do plan (tabelas novas, validação, endpoints novos) mapeia para esses três; MaxChecklistCount 3 do `.github/sddp-config.md`.
- **Sources**: .github/sddp-config.md, .github/sddp/workflows/generate-checklist/WORKFLOW.md, specs/00027-app-proprio-do-prestador/checklists/

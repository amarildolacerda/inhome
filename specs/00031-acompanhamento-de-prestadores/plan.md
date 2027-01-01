# Implementation Plan: Acompanhamento de prestadores (E029)

**Branch**: `dev` (spec em `specs/00031-acompanhamento-de-prestadores/spec.md`) | **Date**: 2027-01-01

## Summary

**Goal**: Indicadores operacionais por prestador ao lado da nota (E024) e kanban por contrato com arrastar validado no servidor.
**Approach**: Estender a leitura de desempenho existente com agregação própria (sem tabela nova) e montar o quadro sobre a transição de status que já existe, reaproveitando o formulário de conclusão e o evento `task:updated`.

## Decisões do dono (2027-01-01)

1. **Quem move**: gestor/admin também movem tarefas no kanban; prestador só as próprias; visitante só lê. Isso muda a regra atual (`assertMover` só aceita o prestador vinculado, FR-010 de E002) — registrar como decisão da E029 e cobrir com teste de papel.
2. **Voltar etapa**: arrastar pode avançar **ou voltar uma etapa** (exceto sair de Concluída, que segue pela reabertura justificada atual). A transição válida passa a ser `±1`; pular etapa continua recusado com `TASK_INVALID_FLOW`. Voltar registra histórico como qualquer transição.

## Architecture Decisions

| ID | Decision | Chosen | Rationale |
|----|----------|--------|-----------|
| AD-001 | Fonte dos indicadores | Consulta agregada nova em `services/providerPerformance.js` | A leitura atual só traz tarefas da janela; abertas/atrasadas podem ser antigas e ficariam fora |
| AD-002 | Rota | Estender `GET /providers/performance` com bloco `indicators` por item | Mesma tela, mesmo período (`days`, padrão 30), mesmos papéis admin/gestor; sem rota nova |
| AD-003 | Kanban | Nova seção no detalhe do contrato, 4 colunas de `Task.FLOW` | Tarefas do contrato já são listadas ali; filtro por prestador no cliente |
| AD-004 | Arrastar | `LongPressDraggable` + `DragTarget`, chamando o PATCH de status existente | Long press coexiste com rolagem da coluna no PWA; servidor continua sendo a autoridade |
| AD-005 | Concluir arrastando | Soltar em Concluída abre o formulário atual; cancelar não chama a API | Checklist (E026) e texto obrigatório seguem no caminho de hoje; sem registro parcial |
| AD-006 | Tempo real | Reaproveitar `emitDomainEvent('task:updated')` já emitido na transição | Nenhum canal novo; outras telas recarregam como hoje |
| AD-007 | Transição ±1 | `Task` aceita avançar ou voltar uma etapa; sair de Concluída só pela reabertura | Decisão do dono; corrigir arrasto errado sem reabrir tarefa |

## Indicadores (definições fechadas)

- **Contratos vinculados**: `COUNT` em `contract_providers` do prestador.
- **Abertas**: tarefas do prestador com status ≠ Concluída (sem limite de janela).
- **Em atraso**: abertas com `due_date < hoje`.
- **Concluídas no período**: `completed_at` dentro da janela (`days`).
- **Taxa no prazo**: concluídas no período com `completed_at <= due_date` ÷ concluídas no período com prazo; sem concluídas com prazo → `null` (tela mostra "—").

## Testing Strategy

- Unitário: agregação com prestadores em estados distintos; taxa `null` sem concluídas; aberta antiga fora da janela continua contando.
- Smoke/rota: indicadores 200 para admin/gestor, 403 para prestador/visitante; período 30 × 90 muda concluídas e taxa.
- Papéis/transição: gestor move tarefa de prestador; prestador não move alheia; voltar uma etapa persiste com histórico; pular etapa e sair de Concluída por arrastar são recusados.
- Widget: arrastar válido persiste; soltar em coluna inválida devolve o cartão; cancelar conclusão mantém status.
- Regressão: suítes de `tasks` e `providerPerformance` verdes.

## Project Structure

```text
~ backend/src/services/providerPerformance.js   # agregação de indicadores
~ backend/src/services/providerPerformance.test.js
~ backend/src/models/Task.js                    # transição ±1
~ backend/src/routes/tasks.js                   # gestor/admin movem (assertMover)
~ frontend/lib/screens/provider_performance_screen.dart  # bloco de indicadores + seletor
~ frontend/lib/screens/contract_detail_screen*.dart      # seção kanban (arquivo próprio se crescer)
+ frontend/test/kanban_test.dart
```

## Implementation Hints

- **[HINT-001]** Ordem: indicadores (backend → tela) antes do kanban; são independentes e o primeiro já entrega valor.
- **[HINT-002]** Gotcha: status no banco é código (`code('tasks.status', ...)`); agregação deve comparar pelo código, não pelo rótulo.
- **[HINT-003]** Gotcha: contrato encerrado/prestador desvinculado = quadro somente leitura (spec); conferir o estado do contrato antes de habilitar o arrastar.
- **[HINT-004]** Medir a agregação com massa de teste (domínio grande) antes do QC, como pede a spec.

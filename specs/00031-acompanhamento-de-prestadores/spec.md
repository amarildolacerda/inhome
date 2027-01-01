---
feature_branch: "00031-acompanhamento-de-prestadores"
created: "2027-01-01"
input: "Wave 20 — E029 (R4 do roadmap: acompanhamento de prestadores)"
spec_type: "product"
spec_maturity: "clarified"
epic_id: "E029"
epic_sources: "{roadmap:R4}"
---

# Spec: Acompanhamento de prestadores — indicadores e kanban por contrato

## Problem Statement

A nota de desempenho (E024) diz quem vai bem, mas não mostra a operação: quantos contratos cada prestador carrega, quantas tarefas estão abertas ou atrasadas e onde cada tarefa está parada. Para ver o fluxo de um contrato é preciso abrir a lista de tarefas e montar o quadro na cabeça; mudar o status exige abrir a tarefa.

## Scope

### Included

- Indicadores por prestador na tela de desempenho existente, período padrão de 30 dias com seletor de período: contratos vinculados, tarefas abertas, tarefas em atraso, concluídas no período e taxa de conclusão no prazo.
- Kanban por contrato com as quatro colunas do fluxo atual (A Fazer → Em Progresso → Revisão → Concluída), cartões com título, responsável, prazo e prioridade, e filtro por prestador.
- Arrastar cartão entre colunas respeitando as transições do fluxo atual, validadas no servidor; soltar em "Concluída" abre o formulário de conclusão (texto, foto e checklist de E026) e cancelar devolve o cartão à coluna anterior.
- Atualização em tempo real pelo canal existente (E009): mover um cartão reflete nas outras telas abertas.
- Leitura dos indicadores restrita a admin/gestor; prestador move só as próprias tarefas no kanban; visitante só lê.

### Excluded

- Reordenar cartões dentro da coluna, limite de WIP e swimlanes.
- SLA configurável por contrato (R11) e qualquer indicador novo de prazo de resposta.
- Nota de desempenho nova ou alteração da nota de E024 — indicadores são leitura operacional ao lado dela.
- Tabela nova de avaliações manuais; agregação sobre `contract_providers` e tarefas existentes.
- Reabertura por arrastar: tarefa concluída volta pelo fluxo atual, com motivo registrado.

### Edge Cases & Boundaries

- Transição inválida ao arrastar (pular etapa ou voltar além do permitido): servidor recusa e o cartão retorna à coluna de origem com aviso.
- Conclusão cancelada ou recusada (checklist obrigatório incompleto, sem evidência): tarefa permanece no status anterior, sem registro parcial.
- Prestador arrastando tarefa de outro: recusado no servidor, mesmo que a tela mostre o cartão.
- Contrato encerrado ou prestador desvinculado: kanban somente leitura, sem arrastar.
- Período sem tarefas concluídas: taxa de conclusão no prazo aparece como "—", nunca 0% ou 100% inventado.
- Domínio grande: agregação dos indicadores em consulta única por prestador, sem N+1 por contrato.

## User Scenarios & Testing

### User Story 1 - Ver a carga de cada prestador (Priority: P1)

Na tela de desempenho, o gestor vê, ao lado da nota, quantos contratos cada prestador tem, quantas tarefas estão abertas e atrasadas e quantas concluiu no período.

**Why this priority**: é o coração do R4 — renovar e reatribuir com dado operacional, não só com nota.

**Independent Test**: abrir a tela de desempenho com prestadores em estados distintos e conferir os cinco indicadores contra as tarefas existentes; trocar o período e ver os números mudarem.

**Acceptance Scenarios**:

1. **Given** prestador com 3 contratos, 5 tarefas abertas, 2 atrasadas e 4 concluídas em 30 dias, **When** o gestor abre a tela de desempenho, **Then** vê esses números ao lado da nota.
2. **Given** período alterado para 90 dias, **When** a tela recarrega, **Then** concluídas e taxa no prazo refletem os 90 dias.
3. **Given** usuário prestador, **When** tenta acessar os indicadores, **Then** recebe 403.

### User Story 2 - Mover tarefa arrastando no kanban (Priority: P1)

No detalhe do contrato, o gestor arrasta um cartão de "A Fazer" para "Em Progresso" e o status muda na hora, para todos que estão vendo.

**Why this priority**: o quadro só vale se mover for mais rápido que abrir a tarefa.

**Independent Test**: arrastar entre colunas vizinhas conferindo status persistido e atualização em outra tela; tentar pular etapa e ver a recusa.

**Acceptance Scenarios**:

1. **Given** tarefa em "A Fazer", **When** arrasta para "Em Progresso", **Then** o status persiste e outra tela aberta atualiza sem recarregar.
2. **Given** tarefa em "A Fazer", **When** arrasta direto para "Revisão", **Then** o servidor recusa e o cartão volta.
3. **Given** prestador logado, **When** arrasta tarefa de outro prestador, **Then** recebe recusa e nada muda.

### User Story 3 - Concluir arrastando, sem perder a evidência (Priority: P1)

O prestador arrasta a tarefa para "Concluída", preenche texto, foto e checklist no formulário que abre, e a tarefa conclui pelo mesmo caminho de hoje.

**Why this priority**: arrastar não pode virar atalho para concluir sem prova.

**Independent Test**: soltar em "Concluída", cancelar e ver o cartão voltar; concluir pelo formulário e conferir evidência e checklist registrados.

**Acceptance Scenarios**:

1. **Given** tarefa em "Revisão", **When** arrasta para "Concluída" e cancela o formulário, **Then** a tarefa segue em "Revisão".
2. **Given** checklist com item obrigatório vazio, **When** tenta concluir pelo formulário, **Then** a conclusão é bloqueada como hoje.
3. **Given** conclusão válida, **When** confirma, **Then** texto, fotos e checklist ficam registrados e o cartão fica em "Concluída".

## Requirements

### Functional Requirements

- **FR-001** [US1]: Indicadores por prestador (contratos vinculados, abertas, atrasadas, concluídas no período, taxa no prazo) agregados de dados existentes, período padrão de 30 dias com seletor.
- **FR-002** [US1]: Indicadores legíveis apenas por admin/gestor do domínio; prestador e visitante recebem 403.
- **FR-003** [US2]: Kanban por contrato com as quatro colunas do fluxo atual, filtro por prestador e cartões com título, responsável, prazo e prioridade.
- **FR-004** [US2]: Arrastar entre colunas chama a mesma transição de status existente, validada no servidor; transição inválida retorna erro e a tela restaura o cartão.
- **FR-005** [US3]: Soltar em "Concluída" abre o formulário de conclusão atual; cancelar ou falhar mantém o status anterior.
- **FR-006** [US2]: Mudança de status pelo kanban emite o evento de tempo real existente para o domínio.
- **FR-007** [US2]: Prestador só move as próprias tarefas; visitante não move nenhuma; contrato encerrado é somente leitura.

### Key Entities

- Nenhuma entidade nova. Leitura agregada sobre prestadores, `contract_providers` e tarefas; escrita apenas pela transição de status e conclusão já existentes.

## Assumptions & Risks

- Decisões do dono em 2027-01-01 (clarify): kanban com arrastar entre colunas; arrastar respeita o fluxo e abre a conclusão; indicadores na tela de desempenho, 30 dias; gestor/admin também movem tarefas (muda FR-010 de E002); arrastar pode avançar ou voltar uma etapa, exceto sair de Concluída, que segue pela reabertura justificada.
- Risco: arrastar em tela pequena (PWA do prestador) — gesto precisa coexistir com rolagem da coluna; validar no aparelho.
- Risco: agregação lenta em domínio com muitas tarefas — medir com massa de teste antes do QC.
- A nota de E024 e os indicadores podem divergir em leitura (nota boa, carga alta); a tela deve deixar claro que são medidas diferentes.

## Implementation Signals

- Backend: rota de leitura agregada junto a `providerPerformance.js`; nenhuma migração.
- Frontend: seção de indicadores em `provider_performance_screen.dart`; quadro novo no detalhe do contrato reaproveitando o formulário de conclusão.
- Testes: unitário da agregação e das transições, smoke da rota com papéis, widget do quadro (arrastar válido, inválido e conclusão cancelada).

## Success Criteria

- **SC-001** [US1]: Gestor confere carga e atraso de todos os prestadores numa tela só, sem abrir contrato por contrato.
- **SC-002** [US2]: Mover uma tarefa de etapa leva um gesto e reflete nas outras telas em tempo real.
- **SC-003** [US3]: Nenhuma tarefa é concluída pelo kanban sem texto, foto e checklist exigidos hoje.
- **SC-004** [US1]: Indicadores batem com a contagem manual das tarefas em qualquer período selecionado.

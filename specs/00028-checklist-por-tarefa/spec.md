---
feature_branch: "00028-checklist-por-tarefa"
created: "2026-12-04"
input: "Wave 17 — R10 checklist (pesquisa nov/2026)"
spec_type: "product"
spec_maturity: "clarified"
epic_id: "E026"
epic_sources: "specs/plan/E026.md; CAP-003"
---

# Feature Specification: Checklist por tarefa

**Feature Branch**: `00028-checklist-por-tarefa` · **Created**: 2026-12-04 · **Status**: Draft · **Spec Type**: product · **Spec Maturity**: clarified · **Epic ID**: E026 · **Product Document**: specs/prd.md

## Problem Statement

A avaliação V3 aponta "checklists de conformidade" como não entregue: a prova de execução é texto livre e fotos opcionais, sem padrão por tipo de serviço. Pode faltar item essencial e o gestor só descobre na reprovação, quando já virou retrabalho.

## Scope

### Included

- Modelo por finalidade: itens com rótulo, tipo (texto ou foto), obrigatoriedade e ordem, criado por admin/gestor.
- Modelo ativo vale para toda tarefa de contrato da finalidade, inclusive as já existentes.
- Envio para Revisão exige rodada completa: item obrigatório sem resposta recusa com erro estável, sem mudar o status; qualquer conclusão exige a rodada.
- Respostas visíveis para admin, gestor e o próprio prestador.
- Sem finalidade ou sem modelo ativo: fluxo atual em qualquer transição.

### Excluded

- Assinatura como resposta — clarify de 2026-12-04 e `PDD-009`.
- Lógica condicional e tipos além de texto/foto.
- Modelo por contrato ou global — é por finalidade.
- Modelos prontos de mercado — admin cria do zero.
- Checklist no relatório de E008 e no dossiê de E021 — sem integração nesta onda.

### Edge Cases & Boundaries

- Sem finalidade ou sem modelo ativo: nenhuma exigência nova em qualquer transição.
- Tarefa já em Revisão na ativação: conclusão sem exigência de rodada (não retroativo).
- Item removido depois de respondido: inativo para envios futuros; resposta permanece visível.
- Modelo editado depois do início: vale o vigente no envio.
- Reabertura e rejeição preservam respostas; novo envio exige rodada completa e substitui a anterior.
- Foto inválida recusa a transição antes de qualquer gravação (limites de E003).
- Item obrigatório faltando: recusa aponta todos os faltantes, nada é gravado.

## User Scenarios & Testing

### User Story 1 - Modelar o checklist da finalidade (Priority: P1)

Admin ou gestor cria itens com rótulo, tipo (texto ou foto) e obrigatoriedade na configuração da finalidade, e ativa o modelo. Sem modelo ativo nada muda nos envios para Revisão — por isso o modelo vem primeiro.

**Why this priority**: sem modelo ativo não há o que preencher; é a base das demais histórias.

**Independent Test**: criar modelo de três itens, ativá-lo e reler na configuração.

**Acceptance Scenarios**:

1. **Given** finalidade "Limpeza" sem modelo, **When** admin salva três itens (dois de foto, um de texto) e ativa, **Then** o modelo aparece ativo com os três itens na ordem.
2. **Given** modelo com rótulo vazio ou tipo desconhecido, **When** admin salva, **Then** a gravação é recusada sem parcial.
3. **Given** modelo ativo, **When** gestor desativa, **Then** envios futuros deixam de exigir respostas e os itens continuam legíveis.

### User Story 2 - Enviar para Revisão respondendo o checklist (Priority: P1)

O prestador, ao mover a tarefa de Em Progresso para Revisão, envia a rodada junto com a declaração de término. Sem rodada completa a transição é recusada; com ela, qualquer conclusão (prestador ou aprovação do gestor) segue com as respostas.

**Why this priority**: é o valor direto da épica — a prova padronizada entregue com o trabalho; sem ela o modelo não produz nada.

**Independent Test**: enviar para Revisão omitindo um item obrigatório (recusa 400) e depois com a rodada completa (entra e conclui).

**Acceptance Scenarios**:

1. **Given** modelo ativo com dois itens obrigatórios, **When** prestador envia respondendo só um, **Then** a resposta é 400 com os itens faltantes, a tarefa permanece em Em Progresso e nada é gravado.
2. **Given** o mesmo modelo, **When** prestador envia respondendo todos, **Then** a tarefa entra em Revisão com as respostas e qualquer conclusão as mantém.
3. **Given** contrato sem finalidade ou sem modelo, **When** prestador envia como hoje, **Then** o comportamento é idêntico ao atual.
4. **Given** item de foto, **When** prestador envia payload de foto inválido, **Then** a transição é recusada antes de qualquer gravação.

### User Story 3 - Conferir as respostas na revisão (Priority: P2)

O gestor, ao decidir sobre a tarefa em Revisão e depois de concluída, lê as respostas do checklist — o mesmo formulário em toda tarefa da finalidade —, base da aprovação ou rejeição.

**Why this priority**: amplia o fluxo de revisão existente; o MVP fecha com modelo e preenchimento (US1+US2).

**Independent Test**: abrir tarefa em Revisão com rodada respondida e ver a resposta de cada item.

**Acceptance Scenarios**:

1. **Given** tarefa em Revisão com respostas, **When** gestor abre, **Then** cada item aparece com sua resposta (texto ou foto) e a marcação de obrigatório.
2. **Given** tarefa reaberta, **When** gestor abre, **Then** as respostas da rodada anterior continuam visíveis.
3. **Given** novo envio após reabertura ou rejeição, **When** prestador envia rodada completa, **Then** a nova rodada substitui a anterior.

## Requirements

### Functional Requirements

- **FR-128** [US1]: Admin e gestor MUST criar e atualizar modelo por finalidade com itens de rótulo, tipo (`text` ou `photo`), obrigatoriedade e ordem.
- **FR-129** [US1]: O sistema MUST recusar modelo sem itens, item sem rótulo ou tipo desconhecido, sem gravação parcial.
- **FR-130** [US1]: Admin e gestor MUST ativar e desativar o modelo; desativado deixa de valer em envios futuros sem apagar itens nem respostas.
- **FR-131** [US2]: Ao enviar a tarefa para Revisão, o sistema MUST exigir resposta para todo item obrigatório do modelo vigente da finalidade; ausente MUST responder 400 com os itens faltantes e código estável, sem mudar o status. Qualquer caminho de conclusão MUST verificar a rodada completa, avaliada contra o modelo vigente no envio; tarefa já em Revisão na ativação MUST concluir sem exigência.
- **FR-132** [US2]: Cada resposta MUST ser gravada com o tipo declarado no item, validada antes de qualquer escrita — foto inválida recusa a transição inteira. Cada item de foto vale uma foto validada como as de E003, sem teto por envio (o teto de 10 fotos continua só para a conclusão).
- **FR-133** [US2]: Contrato sem finalidade ou sem modelo ativo MUST seguir o fluxo atual de E003 em qualquer transição, sem exigência nova.
- **FR-134** [US2]: As respostas MUST ficar visíveis para admin, gestor e para o próprio prestador na leitura da tarefa.
- **FR-135** [US3]: Reabertura e rejeição MUST preservar as respostas; o novo envio para Revisão MUST exigir rodada completa e substituir a anterior.
- **FR-136** [US3]: Edição do modelo, remoção de item ou mudança de finalidade MUST não alterar respostas já gravadas.

### Key Entities

- **Modelo de checklist**: formulário de uma finalidade; ativo ou não; itens ordenados.
- **Item de checklist**: rótulo, tipo (`text` ou `photo`), obrigatoriedade, posição; pode ficar inativo preservando respostas.
- **Resposta de checklist**: valor de um envio para Revisão em um item; última rodada é a válida; por tarefa e item.

## Clarifications

### Session 2026-12-04

- Q: Onde o modelo é definido? -> A: Por finalidade do contrato (`purposes`), sem entidade nova de tipo.
- Q: Assinatura como evidência, dado `PDD-009`? -> A: Sem assinatura no MVP; só texto e foto (decisão do usuário).
- Q: Itens obrigatórios bloqueiam a conclusão? -> A: Sim; envio sem rodada completa responde 400 com os itens faltantes (decisão do usuário).
- Q: Vale para tarefas já existentes? -> A: Sim, todas do contrato, inclusive as anteriores à ativação (decisão do usuário).
- Q: Onde preencher, com três caminhos para Concluída? -> A: Ao enviar para Revisão; os três caminhos exigem a rodada, e tarefa já em Revisão na ativação conclui sem exigência.

## Stress-Test Findings

### Session 2026-12-04

STF-001: [cross-requirement-contradiction] (HIGH) — Affected: FR-131, SC-028 — FR-131 exigia rodada em qualquer caminho de conclusão e o edge case isenta tarefa já em Revisão na ativação

Resolução aplicada: FR-131 qualificada — a verificação vale para transições após a ativação, avaliada contra o modelo vigente no envio; tarefa já em Revisão na ativação conclui sem exigência.

STF-002: [boundary-scale-stress] (MEDIUM) — Affected: FR-132, SC-028 — Fotos de resposta sem teto declarado e interação com as 10 fotos de conclusão de E003

Resolução aplicada: FR-132 declara uma foto por item de foto, validada como as de E003, sem teto por envio; o teto de 10 continua só para a conclusão.

STF-003: [boundary-scale-stress] (MEDIUM) — Affected: FR-128, FR-129 — Sem teto de itens por modelo nem limite de rótulo ou de resposta de texto

Resolução aplicada: Assumptions registra MVP sem teto de itens, rótulo obrigatório não vazio e limite de texto de resposta definido no plan espelhando E003.

STF-004: [concurrent-trigger-ambiguity] (MEDIUM) — Affected: FR-131, FR-136 — Edição do modelo entre envio e conclusão deixa ambíguo contra qual versão a rodada é avaliada

Resolução aplicada: FR-131 fixa completude contra o modelo vigente no momento do envio, coerente com o edge case "vale o vigente no envio".

## Assumptions & Risks

### Assumptions

- Finalidade (`purposes`) é o "tipo de serviço" do contrato — clarify de 2026-12-04.
- Todo modelo é por domínio, com o isolamento das demais tabelas.
- Fotos reutilizam validação e limites de conclusão de E003.
- Definir é de admin/gestor e preencher é do prestador atribuído, matriz de E001.
- MVP sem teto de itens por modelo; rótulo obrigatório não vazio (FR-129); limite de caracteres da resposta de texto definido no plan, espelhando o texto de conclusão de E003.

### Risks

- **Modelo nunca ativado** *(likelihood: medium, impact: low)*: opt-in por finalidade sem quebrar o fluxo atual.
- **Edição durante execução** *(likelihood: medium, impact: low)*: vale o modelo vigente no envio.
- **Payload de fotos no envio** *(likelihood: low, impact: medium)*: somam-se às fotos de conclusão — validação fail-fast e limites de E003.

## Implementation Signals

- `NEW-ENTITY` — modelo, item e resposta de checklist em tabelas por domínio (`purposes`, `tasks`).
- `NEW-API` — CRUD de modelo por finalidade e campo de respostas no envio para Revisão.
- `NEW-UI` — configuração na finalidade, itens no envio e leitura na tarefa.

## Success Criteria

SC-027 [US1]: Admin cria modelo de três itens, ativa e relê os itens na ordem em 100% das tentativas; entradas inválidas são recusadas sem parcial.
SC-028 [US2]: Com dois itens obrigatórios, 100% dos envios sem uma resposta são recusados com 400 e a tarefa permanece em Em Progresso; completando tudo, entra em Revisão com todas as respostas e conclui sem exigência nova.
SC-029 [US2]: Contrato sem finalidade ou sem modelo ativo segue qualquer transição sem diferença em relação ao fluxo atual de E003.
SC-030 [US3]: Após reabertura as respostas permanecem visíveis; o novo envio com rodada completa substitui a anterior em 100% dos casos de teste.

## Glossary

| Term | Definição |
|------|-----------|
| Finalidade | `purposes` — tipo de serviço do contrato, âncora do modelo |
| Modelo de checklist | formulário ativo de uma finalidade, itens ordenados |
| Rodada de respostas | respostas gravadas em um envio; a última é a válida |

## Compliance Check

- **Policy Auditor**: PASS — `project-instructions.md` §I–§IV; sem segredo; `PDD-008` (sem WhatsApp, reajuste ou app nativo) e `PDD-009` (assinatura fora) respeitadas.
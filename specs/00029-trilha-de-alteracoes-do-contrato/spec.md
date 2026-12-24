---
feature_branch: "00029-trilha-de-alteracoes-do-contrato"
created: "2026-12-05"
input: "Wave 18 — E027 trilha de alterações do contrato (R2 do roadmap)"
spec_type: "product"
spec_maturity: "clarified"
epic_id: "E027"
epic_sources: "{PRD:CAP-002}"
---

# Spec: Trilha de alterações do contrato

**Feature Branch**: `00029-trilha-de-alteracoes-do-contrato`
**Created**: 2026-12-05
**Status**: Draft
**Spec Type**: product
**Spec Maturity**: clarified
**Epic ID**: E027
**Epic Sources**: {PRD:CAP-002}
**Product Document**: specs/prd.md

## Problem Statement
Contrato, vigência e status mudam ao longo do tempo, mas quem mudou, o quê e quando só existe no log de servidor — inacessível para quem administra. A auditoria de acesso (E010/E011) registra login e leitura, não mudança de cadastro; o `task_history` cobre tarefas, não contrato. Sem trilha, discute-se "quem encerrou este contrato antes do prazo" sem prova.

## Scope
### Included

- Gravação automática, por campo, de toda mutação efetiva de contrato: criação, mudança de status, datas de vigência e campos de cadastro — com autor, timestamp, valor anterior e valor novo, na mesma transação da mutação.
- Consulta da trilha por contrato para admin e gestor, no detalhe do contrato, mais recente primeiro, com rótulo legível do campo e valores anterior → novo.
- Filtro por campo e autor, com leitura paginada.
- Retrocompatibilidade: contratos existentes passam a registrar a partir da primeira edição posterior; sem backfill.

### Excluded

- Auditoria de acesso (login, leitura, exportação) — já entregue em E010/E011.
- Trilha de tarefas — já coberta por `task_history` (E003) com reabertura justificada.
- Trilha de outros módulos (alertas, documentos, prestadores) — MVP limitado ao contrato.
- Notificações, feed ao vivo e exportação da trilha.
- Retenção/expurgo configurável e hash-chain/WORM — volume de admin não justifica.

### Edge Cases & Boundaries

- Edição sem mudança efetiva (conjunto vazio de campos) não gera entrada.
- Status derivado `atrasado` (calculado na leitura) não gera entrada.
- Edições concorrentes: última escrita vence; o valor anterior é lido na própria transação do `update`, sem coluna de versão.
- `DELETE` do contrato apaga a trilha junto (clarify 2026-12-05): sem eventos órfãos — LGPD, dado que perde a finalidade.
- Vínculo/desvinculo de prestador (`POST/DELETE /:id/providers`) é mutação de cadastro (clarify 2026-12-05): registrado, pois "vínculo de prestadores" é escopo de CAP-002.
- Prestador lê contrato normalmente, mas qualquer leitura da trilha fora de admin/gestor retorna `403`.

## User Scenarios & Testing

### User Story 1 - Registrar cada mudança do contrato (Priority: P1)

Toda vez que um gestor ou admin altera um contrato — cria, muda status, prorroga, edita cadastro — o sistema grava, junto com a alteração, quem mudou, qual campo, de qual valor para qual valor e quando.

**Why this priority**: Sem gravação não existe trilha — é o alicerce; o resto do valor depende dela.

**Independent Test**: Editar um contrato e confirmar, por consulta direta, a entrada com autor, campo, anterior e novo; editar sem mudar nada e confirmar zero entradas.

**Acceptance Scenarios**:

1. **Given** um contrato com término "2026-12-31", **When** o gestor altera para "2027-03-31", **Then** uma entrada é gravada na mesma transação com autor, campo, valor anterior e novo.
2. **Given** um contrato, **When** o admin o cria, **Then** a criação gera entrada com autor e timestamp.
3. **Given** um contrato salvo sem alterações relevantes, **When** o gestor envia o formulário idêntico, **Then** nenhuma entrada é gravada.
4. **Given** um contrato em vigência que cruza a previsão de finalização, **When** a consulta é feita no dia seguinte, **Then** o status derivado `atrasado` não gera entrada na trilha.

### User Story 2 - Consultar a trilha no contrato (Priority: P1)

Admin e gestor abrem o detalhe do contrato e veem a seção "Alterações": timeline do mais recente para o mais antigo, cada linha com autor, data, campo em português e valor anterior → novo. Quem não é admin/gestor recebe 403.

**Why this priority**: Gravar sem exibir não resolve o problema do usuário; juntas, as duas histórias entregam o MVP do R2.

**Independent Test**: Admin abre o contrato e lê a timeline completa; prestador tenta ler a mesma URL e recebe 403.

**Acceptance Scenarios**:

1. **Given** um contrato com três edições registradas, **When** admin abre o detalhe, **Then** vê as três entradas em ordem decrescente com autor, campo e anterior → novo.
2. **Given** um prestador autenticado, **When** ele solicita a trilha do contrato, **Then** recebe `403` e nenhum dado de evento.
3. **Given** um contrato criado antes da entrega, **When** ele é editado pela primeira vez depois dela, **Then** a trilha registra apenas as edições posteriores, sem backfill.

### User Story 3 - Filtrar a trilha por campo e autor (Priority: P2)

Com histórico grande, admin e gestor filtram por campo (só mudanças de status, só datas) e por autor, e rolam a lista paginada sem perder entradas.

**Why this priority**: Melhora a consulta em históricos longos; o MVP funciona sem filtro, com timeline completa.

**Independent Test**: Aplicar filtro de campo/autor e confirmar que só as entradas correspondentes aparecem, sem repetições ou omissões na paginação.

**Acceptance Scenarios**:

1. **Given** trilha com entradas de vários campos e autores, **When** o filtro por campo "status" é aplicado, **Then** só entradas de status são exibidas.
2. **Given** mais entradas que o tamanho da página, **When** o usuário rola até o fim, **Then** a paginação segue sem repetir nem omitir entradas.
3. **Given** filtro sem correspondências, **When** aplicado, **Then** página vazia, sem erro.
4. **Given** trilha com exatamente o tamanho da página (padrão de implementação) ou tamanho + 1, **When** o usuário rola, **Then** uma página cheia com cursor vazio ou divisão 1 + 1, sem repetição nem omissão.

## Requirements
### Functional Requirements
- **FR-137** [US1]: System MUST record an append-only entry for each effective contract mutation — every mutable column of the contract entity, with creation recorded as a single entry — with author, timestamp, field name, previous value and new value, written in the same transaction as the mutation. Append-only exceto a exclusão em cascata do contrato pai, que remove suas linhas de trilha (LGPD, sem órfãos). A rota de vínculo é a única escritora do campo `prestadores`; o diff genérico de colunas o ignora.
- **FR-138** [US1]: System MUST NOT record submissions with no effective field change, nor transitions derived at read time such as status `atrasado`.
- **FR-139** [US1]: System MUST start recording from delivery without backfilling historical changes for contracts that already exist. A migração é aditiva — `CREATE TABLE/INDEX IF NOT EXISTS`, sem `ALTER` de tabelas existentes — reexecutável a cada abertura de domínio, inclusive em bancos legados.
- **FR-140** [US2]: System MUST expose the trail per contract to admin and gestor, newest first, with human-readable field labels and previous → new values.
- **FR-141** [US2]: System MUST reject every trail read outside the admin/gestor roles with `403`, without leaking event data: corpo exato `{ error: 'Forbidden' }`, sem existência do contrato, contagem de entradas nem rótulos de campo. Sem token a leitura responde `401`; contrato inexistente ou fora do domínio do chamador responde `404`. Para papel negado a resposta é idêntica exista o contrato ou não — mesmo status, corpo e latência.
- **FR-142** [US3]: System MUST allow filtering the trail by field and author — both active together, combined with AND, one value each — with keyset pagination on (timestamp, id), id monotonically crescente (autoincrement) ordenado (timestamp DESC, id DESC), que neither repeats nor omits entries.

### Key Entities

- **Evento de alteração de contrato**: registro append-only de uma mudança efetiva — contrato afetado, campo, valor anterior, valor novo, autor e timestamp; nunca é editado nem reescrito. Toda coluna mutável do contrato é rastreável; a criação vira uma entrada única `criação` (anterior `—`, novo = resumo dos campos preenchidos); vínculo/desvinculo de prestador vira uma entrada por prestador no campo `prestadores` (anterior = nome / novo = `—`, ou vice-versa).
- **Contrato** (E002): entidade existente cujas mutações originam os eventos; a trilha é derivada dele e consultada por ele.

## Clarifications

### Session 2026-12-05

- Q: Quais campos do contrato entram na trilha (FR-137/SC-031)? -> A: toda coluna mutável da entidade contrato, sem lista fechada — cobertura completa quando surgirem colunas novas.
- Q: Como o vínculo/desvinculo de prestador vira evento escalar? -> A: uma entrada por prestador no campo `prestadores`, anterior = nome e novo = `—` (ou vice-versa).
- Q: O que a entrada de criação contém? -> A: entrada única `criação`, anterior = `—`, novo = resumo dos campos preenchidos (sem inundar a timeline).
- Q: Qual paginação garante "não repete nem omite" (SC-034)? -> A: keyset/cursor sobre (timestamp, id) — estável sob append concorrente.
- Q: Como combinam os filtros de campo e autor (FR-142)? -> A: os dois ativos ao mesmo tempo, um valor cada, combinados com AND.
- Q: Há limite numérico de volume ou latência da trilha? -> A: não — vale a premissa de baixo volume; sem teto numérico no MVP (mantém a spec tecnologicamente agnóstica).

## Stress-Test Findings

### Session 2026-12-05

STF-001: [cross-requirement-contradiction] (HIGH) — Affected: SC-031, FR-137, US1 — Contagem exata de "uma entrada por campo" em SC-031 conflita com as formas de criação (entrada única) e por-prestador definidas em FR-137/Key Entities

Resolução aplicada: SC-031 qualificada — a regra de contagem por campo exclui a entrada única `criação` e as entradas por prestador de `prestadores`, conforme Key Entities.

STF-002: [cross-requirement-contradiction] (MEDIUM) — Affected: FR-140, FR-142, SC-034 — Ordenação "mais recente primeiro" de FR-140 não fica garantida pelo keyset (timestamp, id) de FR-142 quando o id não é monotônico

Resolução aplicada: FR-142 declara id monotonamente crescente (autoincrement) e ordenação (timestamp DESC, id DESC) = mais recente primeiro.

STF-003: [boundary-scale-stress] (MEDIUM) — Affected: FR-142, SC-034, US3 — Atenção em 0, tamanho exato da página e tamanho + 1 não definidos para a paginação/filtro de SC-034

Resolução aplicada: cenários 3 e 4 adicionados à US3 (página vazia sem erro; página cheia com cursor vazio ou divisão 1 + 1); tamanho da página = padrão de implementação.

STF-004: [concurrent-trigger-ambiguity] (MEDIUM) — Affected: FR-137, SC-031 — Vínculo de prestador poderia ser registrado duas vezes: diff genérico de coluna e regra por-prestador, sem escritor único

Resolução aplicada: FR-137 declara a rota de vínculo como única escritora do campo `prestadores`; o diff genérico de colunas o ignora.

STF-005: [cross-requirement-contradiction] (MEDIUM) — Affected: FR-137, US1 — Garantia append-only de FR-137 contradiz a exclusão em cascata da trilha junto com o contrato (clarify 2026-12-05)

Resolução aplicada: FR-137 ganha exceção explícita — append-only exceto exclusão em cascata do contrato pai (LGPD, sem órfãos).

## Assumptions & Risks
### Assumptions

- Quem muta contrato é sempre admin/gestor (guards de E001); autores da trilha são esses papéis.
- Volume de escrita de contrato é baixo (operação administrativa), sem necessidade de particionamento ou expurgo no MVP.
- Valores anterior/novo repetem dado já presente no contrato; minimização LGPD resolve sem mascaramento extra.
- SQLite/sql.js serializa escritas concorrentes — última escrita vence sem controle otimista.

### Risks

- **Valores anterior/novo contêm dado pessoal do contrato** *(likelihood: medium, impact: medium)*: mitigação — minimização na origem (só contrato, campo, anterior, novo, autor, timestamp; sem IP/user-agent) e leitura restrita a admin/gestor.
- **Exclusão do contrato remove a prova das mudanças** *(likelihood: low, impact: medium)*: mitigação — clarify de 2026-12-05 apaga a trilha junto (LGPD, sem órfãos); MVP aceita acompanhar a vida do contrato.
- **Superfície de `routes/contracts.js` compartilhada com E019/E020/E021** *(likelihood: medium, impact: low)*: mitigação — hooks pontuais nas rotas existentes sem reescrever o fluxo.

## Implementation Signals
- `NEW-ENTITY` — tabela append-only de eventos de alteração de contrato (contrato, campo, anterior, novo, autor, timestamp).
- `NEW-API` — leitura da trilha por contrato com guards de papel; filtro e paginação.
- `NEW-UI` — seção "Alterações" no detalhe do contrato (padrão da seção de documentos de E019).
- `MIGRATION` — DDL preguiçoso em `config/database.js` (padrão `CREATE TABLE IF NOT EXISTS` do repo).

## Success Criteria
### Measurable Outcomes

SC-031 [US1]: 100% das edições efetivas de contrato geram exatamente uma entrada por campo alterado — excluindo a entrada única `criação` e as entradas por prestador de `prestadores`, conforme Key Entities — com autor, campo, anterior e novo, verificável por consulta direta sem inspecionar log de servidor.
SC-032 [US2]: Admin e gestor leem a timeline completa do contrato em até 3 cliques a partir da lista; 100% das tentativas de leitura por papéis diferentes de admin/gestor (prestador, auditor, visitante, system_admin) recebem `403`.
SC-033 [US1]: Edições sem mudança efetiva e transições derivadas (`atrasado`) geram 0 entradas na trilha.
SC-034 [US3]: Filtro por campo e autor retorna 100% das entradas correspondentes e a paginação não repete nem omite nenhuma entrada da trilha.

## Glossary

| Term | Definition |
|------|------------|
| Trilha de alterações | Sequência append-only de eventos de mudança de um contrato, consultável por contrato; não confundir com auditoria de acesso (E010/E011) nem com `task_history`. |
| Mutação efetiva | Alteração de contrato que muda de fato o valor de um campo registrado; envio idêntico não é mutação. |
| Status derivado | Status calculado na leitura (como `atrasado`) a partir de datas, sem escrita no contrato e sem entrada na trilha. |

## Compliance Check

- **Policy Auditor**: PASS — `project-instructions.md` §I–§IV; seções obrigatórias, gramática FR/SC, IDs e frontmatter corretos; 0 marcadores (limite 3); 5 stress-test findings resolvidos; nenhum segredo; `PDD` sem restrição aplicável a esta épica.

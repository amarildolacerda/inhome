---
feature_branch: "00029-trilha-de-alteracoes-do-contrato"
created: "2026-12-05"
input: "Wave 18 — E027 (R2 do roadmap)"
spec_type: "product"
spec_maturity: "clarified"
epic_id: "E027"
epic_sources: "{PRD:CAP-002}"
---

# Spec: Trilha de alterações do contrato

## Problem Statement

Contrato, vigência e status mudam, mas quem mudou, o quê e quando só existe no log do servidor, inacessível a quem administra. Auditoria de acesso (E010/E011) registra login e leitura, não cadastro; `task_history` cobre tarefas, não contrato. Sem trilha, não há prova de quem encerrou o contrato antes do prazo.

## Scope

### Included

- Gravação por campo de toda mutação efetiva de contrato (autor, timestamp, anterior, novo) na mesma transação.
- Consulta por contrato para admin/gestor no detalhe, mais recente primeiro, com rótulo e anterior → novo.
- Filtro por campo e autor com leitura paginada.
- Contratos existentes registram da primeira edição posterior; sem backfill.

### Excluded

- Auditoria de acesso (login, leitura, exportação) — E010/E011.
- Trilha de tarefas — `task_history` (E003).
- Trilha de outros módulos (alertas, documentos, prestadores).
- Notificações, feed ao vivo, exportação, retenção/expurgo configurável e hash-chain/WORM.

### Edge Cases & Boundaries

- Edição sem mudança efetiva (conjunto vazio) não gera entrada.
- Status derivado `atrasado` (na leitura) não gera entrada.
- Edições concorrentes: última escrita vence; valor anterior lido na própria transação.
- `DELETE` do contrato apaga a trilha junto (clarify 2026-12-05): sem órfãos — LGPD.

## User Scenarios & Testing

### User Story 1 - Registrar cada mudança do contrato (Priority: P1)

Gestor ou admin altera um contrato e o sistema grava quem mudou, qual campo, de qual valor para qual valor e quando.

**Why this priority**: Sem gravação não existe trilha — é o alicerce do R2.

**Independent Test**: Editar o contrato e conferir a entrada por consulta direta; editar sem mudar nada e conferir zero entradas.

**Acceptance Scenarios**:

1. **Given** término "2026-12-31" alterado para "2027-03-31", **When** o gestor salva, **Then** entrada na mesma transação com autor, campo, anterior e novo.
2. **Given** um contrato, **When** o admin o cria, **Then** criação gera entrada única com autor e timestamp.
3. **Given** formulário idêntico ao salvo, **When** o gestor o envia, **Then** nenhuma entrada é gravada.

### User Story 2 - Consultar a trilha no contrato (Priority: P1)

Admin e gestor abrem o detalhe e veem "Alterações": timeline do mais recente para o mais antigo, com autor, data, campo em português e anterior → novo; outros papéis recebem 403.

**Why this priority**: Gravar sem exibir não resolve; juntas, as histórias entregam o MVP do R2.

**Independent Test**: Admin abre o contrato e lê a timeline completa; prestador tenta a mesma URL e recebe 403.

**Acceptance Scenarios**:

1. **Given** contrato com três edições, **When** admin abre o detalhe, **Then** vê as três em ordem decrescente com autor, campo e anterior → novo.
2. **Given** prestador autenticado, **When** solicita a trilha, **Then** recebe `403` sem dados de evento.
3. **Given** contrato criado antes da entrega, **When** é editado depois dela, **Then** só as edições posteriores são registradas, sem backfill.

### User Story 3 - Filtrar a trilha por campo e autor (Priority: P2)

Com histórico grande, admin e gestor filtram por campo e autor e rolam a lista paginada sem perder entradas.

**Why this priority**: Melhora a consulta em históricos longos; o MVP funciona sem filtro.

**Independent Test**: Aplicar filtro de campo/autor e confirmar que só as entradas correspondentes aparecem, sem repetições.

**Acceptance Scenarios**:

1. **Given** trilha com vários campos e autores, **When** filtra por campo "status", **Then** só entradas de status são exibidas.
2. **Given** filtro sem correspondências, **When** aplicado, **Then** página vazia, sem erro.
3. **Given** trilha com tamanho exato da página ou tamanho + 1, **When** o usuário rola, **Then** página cheia com cursor vazio ou divisão 1 + 1, sem repetição nem omissão.

## Requirements

### Functional Requirements

- **FR-137** [US1]: System MUST record an append-only entry for each effective contract mutation — every mutable column, creation as a single entry — with author, timestamp, field, previous and new value, in the same transaction. Exceto a cascata do contrato pai, que remove a trilha (LGPD, sem órfãos). A rota de vínculo é a única escritora de `prestadores`; o diff genérico o ignora.
- **FR-138** [US1]: System MUST NOT record submissions with no effective field change, nor transitions derived at read time such as status `atrasado`.
- **FR-139** [US1]: System MUST start recording from delivery without backfilling historical changes for contracts that already exist. Migração aditiva — `CREATE TABLE/INDEX IF NOT EXISTS`, sem `ALTER` — reexecutável a cada abertura de domínio, inclusive legados.
- **FR-140** [US2]: System MUST expose the trail per contract to admin and gestor, newest first, with human-readable field labels and previous → new values.
- **FR-141** [US2]: System MUST reject every trail read outside the admin/gestor roles with `403`, without leaking event data: corpo exato `{ error: 'Forbidden' }`, sem existência do contrato, contagem nem rótulos. Sem token → `401`; contrato inexistente ou fora do domínio → `404`. Papel negado responde idêntico exista o contrato ou não — mesmo status e corpo.
- **FR-142** [US3]: System MUST allow filtering the trail by field and author — both active together (AND, one value each) — with keyset pagination on (timestamp, id), id monotonamente crescente (autoincrement) ordenado (timestamp DESC, id DESC), sem repetir nem omitir entradas.

### Key Entities

- **Evento de alteração de contrato**: registro append-only — contrato, campo, anterior, novo, autor, timestamp; nunca editado. Criação = entrada única (`criação`, anterior `—`, novo = lista dos campos preenchidos, na ordem do formulário); vínculo/desvinculo = entrada por prestador em `prestadores` (nome ↔ `—`).

## Clarifications

### Session 2026-12-05

- Q: Campos na trilha (FR-137)? -> A: toda coluna mutável, sem lista fechada — cobre colunas novas.
- Q: Vínculo/desvinculo vira evento escalar? -> A: uma entrada por prestador em `prestadores`, nome ↔ `—`.
- Q: Conteúdo da entrada de criação? -> A: única `criação`, anterior `—`, novo = lista dos campos preenchidos, na ordem do formulário.
- Q: Paginação sem repetir/omitir (SC-034)? -> A: keyset/cursor (timestamp, id), estável sob append.
- Q: Combinação dos filtros (FR-142)? -> A: dois ativos, um valor cada, AND.
- Q: Limite de volume ou latência? -> A: não — premissa de baixo volume, sem teto no MVP.

## Stress-Test Findings

### Session 2026-12-05

STF-001: [cross-requirement-contradiction] (HIGH) — Affected: SC-031, FR-137, US1 — Contagem de SC-031 conflita com criação única e entradas por prestador
Resolução aplicada: SC-031 qualificada — exclui `criação` e `prestadores`.

STF-002: [cross-requirement-contradiction] (MEDIUM) — Affected: FR-140, FR-142, SC-034 — Ordenação de FR-140 não garantida pelo keyset de FR-142 com id não monotônico

STF-003: [boundary-scale-stress] (MEDIUM) — Affected: FR-142, SC-034, US3 — Fronteiras 0, página exata e página + 1 indefinidas para SC-034

STF-004: [concurrent-trigger-ambiguity] (MEDIUM) — Affected: FR-137, SC-031 — Vínculo de prestador poderia gravar duas vezes: diff genérico e regra por-prestador

STF-005: [cross-requirement-contradiction] (MEDIUM) — Affected: FR-137, US1 — Append-only de FR-137 contradiz a cascata com o contrato (clarify 2026-12-05)

## Assumptions & Risks

### Assumptions

- Quem muta contrato é sempre admin/gestor (guards de E001); autores da trilha são esses papéis.
- Volume de escrita é baixo; sem particionamento ou expurgo no MVP.
- Valores anterior/novo repetem dado já no contrato; minimização LGPD resolve.
- SQLite/sql.js serializa escritas — última escrita vence, sem controle otimista.

### Risks

- **Valores anterior/novo contêm dado pessoal** *(likelihood: medium, impact: medium)*: minimização na origem (sem IP/user-agent) e leitura restrita a admin/gestor.
- **Exclusão do contrato remove a prova das mudanças** *(likelihood: low, impact: medium)*: clarify de 2026-12-05 apaga a trilha junto (LGPD); MVP acompanha a vida do contrato.
- **Superfície de `routes/contracts.js` compartilhada (E019/E020/E021)** *(likelihood: medium, impact: low)*: hooks pontuais nas rotas existentes.

## Implementation Signals

- `NEW-ENTITY` — tabela append-only de eventos de alteração de contrato.
- `NEW-API` — leitura da trilha por contrato com guards de papel; filtro e paginação.
- `NEW-UI` — seção "Alterações" no detalhe do contrato (padrão de E019); catálogo de rótulos PT por coluna.
- `MIGRATION` — DDL preguiçoso em `config/database.js` (`CREATE TABLE IF NOT EXISTS`).

## Success Criteria

### Measurable Outcomes

SC-031 [US1]: 100% das edições efetivas geram exatamente uma entrada por campo alterado — excluindo `criação` e `prestadores`, conforme Key Entities — com autor, campo, anterior e novo, verificável por consulta direta sem log de servidor.
SC-032 [US2]: Admin e gestor leem a timeline completa em até 3 cliques a partir da lista; 100% das leituras por papéis fora de admin/gestor (prestador, auditor, visitante, system_admin) recebem `403`.
SC-033 [US1]: Edições sem mudança efetiva e transições derivadas (`atrasado`) geram 0 entradas na trilha.
SC-034 [US3]: Filtro por campo e autor retorna 100% das entradas correspondentes e a paginação não repete nem omite nenhuma entrada.

## Glossary

| Term | Definition |
|------|------------|
| Trilha de alterações | Sequência append-only de eventos de mudança de contrato; não é auditoria de acesso (E010/E011) nem `task_history`. |
| Mutação efetiva | Alteração que muda o valor de um campo; envio idêntico não é mutação. |

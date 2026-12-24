# Implementation Plan: Trilha de alterações do contrato (E027)

**Branch**: `00029-trilha-de-alteracoes-do-contrato` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

## Summary

**Goal**: Gravar e consultar, por contrato, quem mudou qual campo de qual valor para qual valor e quando.
**Approach**: Tabela append-only na mesma transação das rotas de contrato + endpoint keyset + seção no detalhe.
**Key Constraint**: sql.js sem triggers/`foreign_keys` OFF: diff explícito, cascata manual, sem backfill.

## Technical Context

**Language/Version**: Node.js 24 (repo `>=22`), Dart 3 (`sdk >=3.0.0 <4.0.0`)
**Primary Dependencies**: Express 4.21, sql.js 1.14, jsonwebtoken, Socket.io 4.7; Flutter web
**Storage**: SQLite por domínio via sql.js (`domains/<id>.db`); `contract_history` nova
**Testing**: `node --test` + supertest; `flutter test`; `bash backend/test.sh`; `npm audit`
**Target Platform**: Linux server (API :3001) + Flutter Web (Chrome)
**Project Type**: web | **Project Mode**: brownfield
**Performance Goals**: N/A — volume de admin (clarify Q6)
**Constraints**: gravação na mesma transação da mutação; sem IP/user-agent; sem backfill
**Scale/Scope**: 1 tabela, 1 endpoint, 1 seção de UI

## Instructions Check

GATE: PASS (pré/pós-design) — `project-instructions.md` §I–§IV, aderência ao SAD; sem violação, sem `## Complexity Tracking`.

## Architecture

```mermaid
C4Container
  Person(admin, "Admin e Gestor", "Mutam e consultam")
  Person(prestador, "Prestador", "Sem acesso")
  Container_Boundary(web, "Flutter Web")
    Container(shell, "Detalhe do contrato", "Dart", "Seção Alterações")
  Container_Boundary(api, "API Express")
    Container(routes, "Contract Routes", "Express", "Mutations + GET trail")
    Container(history, "History Service", "Node", "diff, serialização, keyset")
    Container(guards, "Auth Guards", "middleware", "token, escopo, papel")
  ContainerDb(store, "Domain Store", "sql.js/SQLite", "contract_history")
  Rel(admin, shell, "abre")
  Rel(shell, routes, "GET trail")
  Rel(routes, history, "grava e lê")
  Rel(history, store, "transação")
  Rel(routes, guards, "valida")
```

## Architecture Decisions

| ID | Decision | Options Considered | Chosen | Rationale |
|----|----------|--------------------|--------|-----------|
| AD-001 | Onde calcular o diff | trigger / middleware / rotas | diff explícito nas rotas na mesma transação | sql.js sem triggers; rota conhece autor e mudança |
| AD-002 | Quando serializar valores | crudo e traduzir na leitura / pronto | gravar em PT via `serializeHistoryValue` | filtro estável, UI sem tradução |
| AD-003 | Paginação | offset/limit / keyset (created_at, id) | keyset com id autoincrement | estável sob append concorrente (STF-002/003) |
| AD-004 | Exposição da leitura | endpoint novo / reuso em documents | `GET /api/v2/contracts/:id/trail` | domínio do contrato, guards já na rota |
| AD-005 | Cascata da exclusão | ON DELETE CASCADE / DELETE explícito | DELETE explícito em `deleteContract` | `foreign_keys` OFF no sql.js (LGPD) |

## Data Model Summary

| Entity | Key Fields | Relationships | Notes |
|--------|------------|---------------|-------|
| `contract_history` (nova) | id PK AUTOINCREMENT, contract_id, field, prev_value, new_value, author_id, created_at | N:1 contracts, N:1 users | append-only; `field` = coluna mutável \| `criação` \| `prestadores` |
| `contracts` (E002, sem DDL) | mutáveis: name, object, purpose_id, start_date, forecast_date, perpetual, status | has_many history | `updated_at`/`atrasado` nunca geram evento |
| `contract_providers` (sem DDL) | (contract_id, user_id) | N:1 contracts/users | vínculo = 1 evento por prestador; rota é única escritora |

**Detail**: [data-model.md](data-model.md)

## API Surface Summary

| Method | Path | Purpose | Auth | Req/Res Types |
|--------|------|---------|------|---------------|
| GET | `/api/v2/contracts/:id/trail` | Trilha newest-first; filtros field+author (AND); keyset `(created_at,id)` | JWT → `scopeDomain()` → `requireRole('admin','gestor')`; 403 demais papéis | Query `field?`, `author?`, `cursor?`, `limit(1..200)` → `{entries, next_cursor, limit}`; 400–404 |
| — | (interno) rotas `POST /`, `PUT /:id`, `extend`, `close`, `providers`, `DELETE` | Gravação na mesma transação; `criação` única; `prestadores` só na rota de vínculo; cascata no delete | inerente | `TrailEntry{id, field, field_label, old_value?, new_value?, author_id, author_name, created_at}` |
**Detail**: [contracts/](contracts/) — `openapi.yaml` + `write-path.md`

## Testing Strategy

| Tier | Tool | Scope | Mock Boundary | Install |
|------|------|-------|---------------|---------|
| Unit | `node --test` | diff, serialização, keyset, cascata | db em memória | configured |
| Integration | supertest (`routes/contracts.test.js`) | GET trail: 200/400–404, filtros, keyset | domínio de teste | configured |
| UI | `flutter test` | seção Alterações no detalhe | widget mock | configured |
| Security | `npm audit --audit-level=high` | dependências; guards na matriz de papéis | — | configured |
| Coverage | `node --test --experimental-test-coverage` | services/history e rota | — | configured |

## Acceptance Test Stubs

| Req ID | Test File | Stub Blocks (framework-native) | RED Status |
|--------|-----------|----------------------------------|------------|
| FR-137 | `backend/src/services/history.test.js` | `describe('FR-137 grava entrada por campo') / it('registra diff na transação')` | failing-assertion |
| FR-138 | `backend/src/services/history.test.js` | `describe('FR-138 no-op e status derivado') / it('zero entradas')` | failing-assertion |
| FR-139 | `backend/src/services/history.test.js` | `describe('FR-139 sem backfill') / it('só registra após a entrega')` | failing-assertion |
| FR-140 | `backend/src/routes/contracts.test.js` | `describe('FR-140 timeline por contrato') / it('newest-first com rótulos')` | failing-assertion |
| FR-141 | `backend/src/routes/contracts.test.js` | `describe('FR-141 403 fora de admin/gestor') / it('prestador sem dados')` | failing-assertion |

## Error Handling Strategy

| Error Category | Pattern | Response | Retry |
|----------------|---------|----------|-------|
| Validation | fail-fast na query | 400 `{error, code:'TRAIL_CURSOR_INVALID'}` | no |
| Auth | recusa uniforme | 401; 403 `{error:'Forbidden'}` idêntico com ou sem contrato | no |
| Not found | contrato inexistente/outro domínio | 404 `{error}` | no |
| Internal | log em stdout, API segue | 500 `{error}` | no |

### Auditoria de leitura da trilha

- Toda leitura (`GET /:id/trail`, 200 ou 403) gera evento na auditoria de acesso (E010/E011): ator, contrato, timestamp; 1 chamada = 1 linha (teste observável).
- Construir a auditoria segue fora do escopo (spec §Excluded); esta épica só exige que a leitura passe por ela.

## Risk Mitigation

| Risk (from spec) | Likelihood | Impact | Mitigation | Owner |
|-------------------|------------|--------|------------|-------|
| Valores anterior/novo contêm dado pessoal | medium | medium | 6 campos por evento, sem IP/user-agent; leitura só admin/gestor (FR-141) | History Service |
| Exclusão remove a prova das mudanças | low | medium | DELETE explícito (decisão LGPD clarify 2026-12-05); precedente `task_history` | routes/contracts.js |
| Superfície `routes/contracts.js` compartilhada | medium | low | hooks pontuais por handler; sem reescrita; regressão existente segue verde | routes/contracts.js |

## Requirement Coverage Map

| Req ID | Component(s) | File Path(s) | Function(s)/Symbol(s) | Notes |
|--------|--------------|--------------|------------------------|-------|
| FR-137 | History Service, Contract Routes | `backend/src/services/history.js`, `backend/src/routes/contracts.js` | `recordContractEvent(db,event)`, `diffContractFields(before,after)`, `db.transaction` | AD-001/AD-005: diff + atômico |
| FR-138 | History Service | `backend/src/services/history.js` | `diffContractFields` (conjunto vazio → 0 linhas) | AD-001; `updated_at` isento |
| FR-139 | Migração | `backend/src/config/database.js` | `CONTRACT_HISTORY_DDL`, `DOMAIN_INDEXES` | `IF NOT EXISTS`, sem backfill |
| FR-140 | Contract Routes, UI | `backend/src/routes/contracts.js`, `frontend/lib/screens/contract_detail_screen_trail.dart` | `getContractHistory(req,res)`, `listContractHistory(db,contractId,{field,authorId,cursor,limit})` | AD-002/AD-004: rótulos PT |
| FR-141 | Auth Guards | `backend/src/routes/contracts.js` | `requireRole('admin','gestor')`, `scopeDomain()` | 403 sem payload |
| FR-142 | History Service | `backend/src/services/history.js` | `listContractHistory(...,{cursor,limit})` | AD-003/AD-004: keyset; AND 1 valor |

## Project Structure

### Source Code

```text
+ backend/src/services/history.js # diff e keyset
+ frontend/lib/screens/contract_detail_screen_trail.dart
+ frontend/test/contract_trail_section_test.dart
~ backend/src/config/database.js # DDL + índices
~ backend/src/routes/contracts.js # gravação por rota, GET /:id/trail, DELETE cascade
~ frontend/lib/screens/contract_detail_screen.dart # seção nova
```

**Patterns to reuse**: `task_history` (append-only + DDL preguiçoso); guards `authenticateToken → scopeDomain → requireRole`; seções parciais do detalhe (`contract_detail_screen_documents.dart`).
**Tests to extend**: `backend/src/routes/contracts.test.js`; modelo `frontend/test/documents_section_test.dart`.
**Naming**: banco em inglês (`docs/naming-conventions.md`); rótulos de UI em PT.

## Implementation Hints

- **[HINT-001]** Order: DDL e índices em `database.js` antes das rotas; `applySchema` cobre domínios legados sem ALTER.
- **[HINT-002]** Gotcha: sql.js com `foreign_keys` OFF — `deleteContract` precisa do `DELETE FROM contract_history` explícito (ao lado do `task_history`).
- **[HINT-003]** Constraint: ler o diff **antes** do `UPDATE`, dentro do mesmo `db.transaction` da mutação.
- **[HINT-004]** Gotcha: campo `prestadores` fica fora do diff genérico; só a rota de vínculo o grava (STF-004).
- **[HINT-005]** Compatibility: `updated_at` e status derivado `atrasado` nunca viram evento (FR-138).

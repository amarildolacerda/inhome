# Implementation Plan: Edição e abatimento de parcelas (E028)

**Branch**: `00030-edicao-e-abatimento-de-parcelas` | **Date**: 2026-12-29 | **Spec**: [spec.md](spec.md)

## Summary

**Goal**: Editar parcela sem pagamento e encerrar saldo com desconto registrado, sem quebrar derivados.
**Approach**: Tabela de eventos + saldo líquido único no serviço + rotas em transação + sweep que fecha alerta.
**Key Constraint**: sql.js `foreign_keys` OFF: cascata manual; saldo derivado, nunca armazenado.

## Technical Context

**Language/Version**: Node.js 24 (`>=22`), Dart 3 (`>=3.0.0 <4.0.0`)
**Primary Dependencies**: Express 4.21, sql.js 1.14; Flutter web
**Storage**: SQLite por domínio via sql.js; `contract_installment_settlements` nova
**Testing**: `node --test` + supertest; `flutter test`; `bash backend/test.sh`; `npm audit`
**Target Platform**: Linux (API :3001) + Flutter Web (Chrome)
**Project Type**: web | **Project Mode**: brownfield
**Performance Goals**: N/A — volume de admin
**Constraints**: transação única por mutação; motivo 1–200 obrigatório; sem estorno
**Scale/Scope**: 1 tabela, 2 endpoints, 1 seção de UI

## Instructions Check

GATE: PASS — `project-instructions.md` §I–§IV + SAD; sem violação, sem `## Complexity Tracking`.

## Architecture

```mermaid
C4Container
  Person(gestor, "Admin e Gestor", "Editam e abatem")
  Container_Boundary(web, "Flutter Web")
    Container(section, "Seção Financeira", "Dart", "PopupMenu e dialogs")
    Container(card, "Card Painel", "Dart", "Saldo líquido")
  Container_Boundary(api, "API Express")
    Container(routes, "Finance Routes", "Express", "PATCH e settle")
    Container(finance, "Finance Service", "Node", "saldo único")
    Container(sweep, "Alert Sweep", "Node", "fecha ou cria alerta")
    Container(report, "Finance Report", "Node", "CSV e PDF")
    Container(guards, "Auth Guards", "middleware", "admin e gestor")
  ContainerDb(store, "Domain Store", "sql.js/SQLite", "settlements")
  Rel(gestor, section, "edita")
  Rel(section, routes, "chama")
  Rel(card, routes, "GET")
  Rel(routes, finance, "lê e grava")
  Rel(finance, store, "transação")
  Rel(sweep, store, "remove ou cria")
  Rel(report, finance, "mesmos números")
```

## Architecture Decisions

| ID | Decision | Options Considered | Chosen | Rationale |
|----|----------|--------------------|--------|-----------|
| AD-001 | Registro do abatimento | coluna / regravar / tabela | `contract_installment_settlements` | motivo/autor/data exigidos; append-only |
| AD-002 | Status "abatida" | coluna / derivado | derivado em `decorateInstallment` | sem drift; fonte única (FR-152) |
| AD-003 | Fechamento do alerta | UPDATE / DELETE | DELETE no sweep | padrão stale; UNIQUE recria |
| AD-004 | Superfície da edição | POST / PUT / PATCH | PATCH em transação | imutabilidade na escrita (STF-001) |
| AD-005 | Cascata da exclusão | CASCADE / DELETE | DELETE em `deleteInstallment` | `foreign_keys` OFF; eventos e alerta (FR-150) |

## Data Model Summary

| Entity | Key Fields | Relationships | Notes |
|--------|------------|---------------|-------|
| `contract_installment_settlements` (nova) | id PK, installment_id, contract_id, amount_cents, reason, created_by, created_at | N:1 parcela/contrato/usuário | append-only; CHECK amount>0, reason 1–200 |
| `contract_installments` (sem DDL) | derivados: settled_cents, balance_cents, status | has_many settlements | saldo = amount − paid − settled |
| `extracted_alerts` (sem DDL) | source_kind `installment_overdue`, source_id | N:1 contrato | sweep DELETE ao resolver (FR-151) |

**Detail**: [data-model.md](data-model.md)

## API Surface Summary

| Method | Path | Purpose | Auth | Req/Res Types |
|--------|------|---------|------|---------------|
| PATCH | `/api/v2/contracts/:id/finance/installments/:iid` | Edita campos sem pagamento | JWT → scopeDomain → admin,gestor | `{description,amount_cents,due_date}` → `{installment}`; 400 `INSTALLMENT_*` |
| POST | `/api/v2/contracts/:id/finance/installments/:iid/settle` | Abate saldo com motivo | idem | `{amount_cents,reason}` → `{installment,settlement}`; 400 `SETTLEMENT_*` |

**Detail**: [contracts/](contracts/) — `openapi.yaml` + `edit-settle-path.md`

## Testing Strategy

| Tier | Tool | Scope | Mock Boundary | Install |
|------|------|-------|---------------|---------|
| Unit | `node --test` | saldo, status, sweep, relatório | db em memória | ok |
| Integration | supertest | PATCH/settle 200/400, imutabilidade | domínio de teste | ok |
| UI | `flutter test` | PopupMenu, dialogs, chip `abatida` | widget mock | ok |
| Security | `npm audit` | dependências; guards | — | ok |
| Coverage | `node --test --coverage` | service e rotas novas | — | ok |

## Acceptance Test Stubs

| Req ID | Test File | Stub Blocks (framework-native) | RED Status |
|--------|-----------|----------------------------------|------------|
| FR-143 | `routes/finance.test.js` | `describe('FR-143') / it('preserva id e alerta')` | failing-assertion |
| FR-144 | `routes/finance.test.js` | `describe('FR-144') / it('400 INSTALLMENT_IMMUTABLE')` | failing-assertion |
| FR-145 | `routes/finance.test.js` | `describe('FR-145') / it('recusa abaixo do abatido')` | failing-assertion |
| FR-146 | `routes/finance.test.js` | `describe('FR-146') / it('400 fora de limites')` | failing-assertion |
| FR-147 | `services/finance.test.js` | `describe('FR-147') / it('grava motivo e autor')` | failing-assertion |
| FR-148 | `services/finance.test.js` | `describe('FR-148') / it('amount − paid − settled')` | failing-assertion |
| FR-149 | `routes/finance.test.js` | `describe('FR-149') / it('400 acima do saldo')` | failing-assertion |
| FR-150 | `routes/finance.test.js` | `describe('FR-150') / it('remove eventos e alerta')` | failing-assertion |
| FR-151 | `services/financeAlerts.test.js` | `describe('FR-151') / it('fecha alerta resolvido')` | failing-assertion |
| FR-152 | `services/financeReport.test.js` | `describe('FR-152') / it('CSV com Abatido')` | failing-assertion |

## Error Handling Strategy

| Error Category | Pattern | Response | Retry |
|----------------|---------|----------|-------|
| Validation | fail-fast na transação | 400 `{error,code}` (`INSTALLMENT_*`, `SETTLEMENT_*`) | no |
| Auth | recusa uniforme | 401; 403 idêntico | no |
| Not found | fora do escopo | 404 `{error}` | no |
| Internal | log em stdout | 500 `{error}` | no |

## Risk Mitigation

| Risk (from spec) | Likelihood | Impact | Mitigation | Owner |
|-------------------|------------|--------|------------|-------|
| Derivados divergentes | medium | high | saldo único no serviço; teste em cada destino | Finance Service |
| Migração em domínios existentes | low | medium | `CREATE TABLE IF NOT EXISTS` no `migrateSchema` | database.js |
| Regressão de alvos da seção | medium | low | PopupMenu sem reposicionar widgets; `testWidgets` verdes | UI da seção |

## Requirement Coverage Map

| Req ID | Component(s) | File Path(s) | Function(s)/Symbol(s) | Notes |
|--------|--------------|--------------|------------------------|-------|
| FR-143 | Finance Routes | `routes/finance.js` | `updateInstallment(req,res)`, `validateInstallment(body)` | AD-004 |
| FR-144 | Finance Routes | `routes/finance.js` | `updateInstallment` (guard) | mesmos 400 da criação |
| FR-145 | Finance Routes | `routes/finance.js` | `updateInstallment` (settled ≤ valor) | STF-003 |
| FR-146 | Finance Routes | `routes/finance.js` | `settleInstallment(req,res)` | códigos `SETTLEMENT_*` |
| FR-147 | Routes, Migração | `routes/finance.js`, `config/database.js` | `settleInstallment`, `CONTRACT_INSTALLMENT_SETTLEMENTS_DDL` | AD-001; id via `sqlite_sequence` |
| FR-148 | Finance Service | `services/finance.js` | `decorateInstallment(db,row,today)`, `groupedInstallments(db,where,params)` | AD-002; `settled_cents` JOIN |
| FR-149 | Finance Routes | `routes/finance.js` | `postPayment(req,res)` | valida contra `balance_cents` |
| FR-150 | Finance Routes | `routes/finance.js` | `deleteInstallment(req,res)` | DELETE eventos e alerta (AD-005) |
| FR-151 | Alert Sweep | `services/financeAlerts.js` | `runInstallmentSweep(db,today)` | AD-003; DELETE ao resolver |
| FR-152 | Report, Service, UI | `services/financeReport.js`, `services/finance.js`, `contract_detail_screen_finance.dart` | `statusText(item)`, `lines(finance)`, `_FinanceSectionState` | coluna Abatido; chip `abatida` |

## Project Structure

### Source Code

```text
~ backend/src/routes/finance.js              # updateInstallment, settleInstallment, cascata
~ backend/src/services/finance.js            # settled no GROUP BY, saldo e status
~ backend/src/services/financeAlerts.js      # settled na varredura, DELETE ao resolver
~ backend/src/services/financeReport.js      # statusText 'abatida', coluna Abatido
~ backend/src/config/database.js             # DDL e índices no migrateSchema
~ frontend/lib/services/api_service.dart     # updateInstallment, settleInstallment
~ frontend/lib/screens/contract_detail_screen_finance.dart      # PopupMenu, chip
~ frontend/lib/screens/contract_detail_screen_finance_dialogs.dart # dialogs
~ backend/src/{routes,services}/finance*.test.js, finance{Alerts,Report}.test.js
~ frontend/test/finance_section_test.dart    # novos testWidgets
```

**Patterns**: guards `authenticateToken → scopeDomain → requireRole`; `validateInstallment`; `migrateSchema` preguiçoso (E004/E027); dialogs como modelo.
**Tests**: `routes/finance.test.js` (FR-064..070), `services/finance*.test.js`, `finance_section_test.dart`.
**Naming**: banco em inglês; códigos UPPER_SNAKE; rótulos de UI em PT.

## Implementation Hints

- **[HINT-001]** Order: DDL antes das rotas; `migrateSchema` antes de `applySchema` na abertura do domínio.
- **[HINT-002]** Gotcha: `foreign_keys` OFF — delete explícito de eventos e alerta (FR-150).
- **[HINT-003]** Constraint: checagem de `payments` e saldo **dentro** da transação (STF-001).
- **[HINT-004]** Gotcha: `balance_cents` vira líquido em relatório, dashboard e pagamento; teste nos quatro destinos.
- **[HINT-005]** PopupMenu ao lado dos controles atuais, sem deslocar os alvos de `testWidgets`.

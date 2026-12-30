# Tasks: Edição de parcelas e abatimento (00030)

**Input**: `specs/00030-edicao-e-abatimento-de-parcelas/` · **Epic**: E028

## Project Mode

`Brownfield`: Node/Express + sql.js + Flutter Web; 1 tabela nova, 2 endpoints, 1 seção de UI.

## Epic / Capability Map

- `[US1]` → editar parcela sem pagamento preservando id e alerta (FR-143, FR-144, FR-145)
- `[US2]` → abater saldo parcial ou total com evento append-only (FR-146, FR-147, FR-148)
- `[US3]` → manter pagamentos, alertas, resumo e relatórios em saldo líquido (FR-149, FR-150, FR-151, FR-152)

## Brownfield Notes

- Existing flows touched: `backend/src/routes/finance.js`, `backend/src/services/finance.js`, `backend/src/services/financeAlerts.js`, `backend/src/services/financeReport.js`, `backend/src/config/database.js`, `frontend/lib/screens/contract_detail_screen_finance.dart`.
- Compatibility: tabela aditiva `CREATE TABLE/INDEX IF NOT EXISTS`, sem backfill e sem alteração de tabelas existentes.
- Regression focus: criação, pagamento, exclusão, painel, relatório, sweep de alertas e alvos existentes da seção financeira.

## Phase 1: Foundational (Cross-Work-Item Blockers)

- [X] T001 {FR-147,FR-148} Create the settlements DDL and derived balance foundation in backend/src/config/database.js and backend/src/services/finance.js → exports: CONTRACT_INSTALLMENT_SETTLEMENTS_DDL, decorateInstallment [VERIFY: grep "CONTRACT_INSTALLMENT_SETTLEMENTS_DDL" backend/src/config/database.js]
- [X] T002 {FR-143,FR-144} Create acceptance test stubs for installment edit and settlement in backend/src/routes/finance.test.js and backend/src/services/finance.test.js ← plan:AcceptanceTestStubs [VERIFY: grep -E "FR-143|FR-146|FR-149" backend/src/routes/finance.test.js]

## Phase 2: Delivery [US1] - Corrigir parcela sem pagamento (P1) 🎯 MVP

- [X] T003 [US1] {FR-143} Implement updateInstallment and validateInstallment in backend/src/routes/finance.js after:T001,T002 ← T001:decorateInstallment → exports: updateInstallment [VERIFY: grep "updateInstallment" backend/src/routes/finance.js]
- [X] T004 [US1] {FR-144} Guard edit with zero-payment validation inside one db.transaction in backend/src/routes/finance.js after:T003 [VERIFY: cd backend && node --test --test-name-pattern FR-144 src/routes/finance.test.js]
- [X] T005 [US1] {FR-145} Reject an amount below the settled total and allow amount equal to settled in backend/src/routes/finance.js after:T004 [VERIFY: cd backend && node --test --test-name-pattern FR-145 src/routes/finance.test.js]
- [X] T006 [US1] {FR-143} Add PATCH /api/v2/contracts/:id/finance/installments/:iid and API client updateInstallment in backend/src/routes/finance.js and frontend/lib/services/api_service.dart after:T005 ← T003:updateInstallment [VERIFY: grep "updateInstallment" frontend/lib/services/api_service.dart]
- [X] T007 [US1] {FR-143,FR-144,FR-145} [COMPLETES FR-143] Add Editar dialog and PopupMenu action to the finance section in frontend/lib/screens/contract_detail_screen_finance.dart and frontend/lib/screens/contract_detail_screen_finance_dialogs.dart after:T006 [VERIFY: cd frontend && flutter test test/finance_section_test.dart]

## Phase 3: Delivery [US2] - Encerrar saldo com abatimento (P1) 🎯 MVP

- [X] T008 [US2] {FR-146,FR-147} Implement settlement validation and append-only insert in backend/src/routes/finance.js after:T001,T002 ← T001:CONTRACT_INSTALLMENT_SETTLEMENTS_DDL → exports: settleInstallment [VERIFY: grep "settleInstallment" backend/src/routes/finance.js]
- [X] T009 [US2] {FR-146} Reject invalid amount, reason and balance above remaining in backend/src/routes/finance.js after:T008 [VERIFY: cd backend && node --test --test-name-pattern FR-146 src/routes/finance.test.js]
- [X] T010 [US2] {FR-147} Record amount, reason, author and timestamp in contract_installment_settlements and expose the settlement event in backend/src/routes/finance.js after:T009 [VERIFY: cd backend && node --test --test-name-pattern FR-147 src/routes/finance.test.js]
- [X] T011 [US2] {FR-146,FR-147,FR-148} [COMPLETES FR-146] Add POST /settle, API client settleInstallment and Abater dialog in backend/src/routes/finance.js, frontend/lib/services/api_service.dart and frontend/lib/screens/contract_detail_screen_finance_dialogs.dart after:T010 [VERIFY: cd frontend && flutter test test/finance_section_test.dart]

## Phase 4: Delivery [US3] - Consistência de saldo, alertas e relatórios (P1) 🎯 MVP

- [X] T012 [US3] {FR-148,FR-149} Apply liquid balance to payment and installment reads in backend/src/services/finance.js and backend/src/routes/finance.js after:T001 [VERIFY: cd backend && node --test --test-name-pattern FR-149 src/routes/finance.test.js]
- [X] T013 [US3] {FR-149} Reject payments above balance_cents with 400 PAYMENT_EXCEEDS_INSTALLMENT in backend/src/routes/finance.js after:T012 [VERIFY: cd backend && node --test --test-name-pattern FR-149 src/routes/finance.test.js]
- [X] T014 [US3] {FR-150} Keep delete blocked for payments and explicitly cascade settlement events and alerts for zero-payment delete in backend/src/routes/finance.js after:T012 [VERIFY: cd backend && node --test --test-name-pattern FR-150 src/routes/finance.test.js]
- [X] T015 [US3] {FR-151} Update the installment alert sweep to remove resolved overdue alerts and preserve dedup in backend/src/services/financeAlerts.js after:T012 [VERIFY: cd backend && node --test --test-name-pattern FR-151 src/services/financeAlerts.test.js]
- [X] T016 [US3] {FR-152} Add settled totals, Abatido column and abatida status to summary, dashboard, CSV/PDF and UI chip in backend/src/services/financeReport.js and frontend/lib/screens/contract_detail_screen_finance.dart after:T012 [VERIFY: cd frontend && flutter test test/finance_section_test.dart]
- [X] T017 [US3] {FR-148,FR-149,FR-150,FR-151,FR-152} [COMPLETES FR-148] Add cross-surface widget and integration assertions for liquid balance, status and export in backend/src/services/finance.test.js, backend/src/services/financeReport.test.js and frontend/test/finance_section_test.dart after:T013,T014,T015,T016 [VERIFY: bash backend/test.sh]

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T018 Update TECHNICAL.md and README.md with E028 behavior and versioned doc status after:T017 [VERIFY: grep "E028" TECHNICAL.md]
- [X] T019 Run backend, Flutter and security suites after:T018 [VERIFY: bash backend/test.sh] [VERIFY: cd frontend && flutter test] [VERIFY: cd backend && npm audit --audit-level=high]

## Dependencies

Setup is omitted; T001 is the DDL and derived balance foundation; T002 supplies the acceptance stubs.

- US1: T002 → T001 → T003 → T004 → T005 → T006 → T007.
- US2: T001/T002 → T008 → T009 → T010 → T011.
- US3: T001 → T012 → T013/T014/T015/T016 → T017 → T018 → T019.
- `after:T###` / `← T###:Symbol` dependencies require the referenced task `[X]` first.
- A task with `after:T###` or `← T###:Symbol` must not be `[P]`-batched with the referenced task.
- `[VERIFY: <command>]` runs from the repo root before marking the task `[X]`.

# Tasks: Trilha de alterações do contrato (00029)

**Input**: `specs/00029-trilha-de-alteracoes-do-contrato/` · **Epic**: E027

## Project Mode

`Brownfield`: Node/Express + sql.js + Flutter Web; 1 tabela nova, 1 endpoint, 1 seção de UI; hooks pontuais em `backend/src/routes/contracts.js` (E019/E020/E021).

## Epic / Capability Map

- `[US1]` → Gravação da trilha na transação da mutação (FR-137, FR-138, FR-139)
- `[US2]` → Leitura da trilha com guards de papel (FR-140, FR-141)
- `[US3]` → Filtro campo/autor e paginação keyset (FR-142)

## Brownfield Notes

- Existing flows touched: `backend/src/routes/contracts.js`, `backend/src/config/database.js`, contract detail screen.
- Compatibility: migração aditiva `CREATE TABLE/INDEX IF NOT EXISTS`, sem ALTER e sem backfill.
- Regression focus: rotas de mutação de contrato (E019/E020/E021) e `bash backend/test.sh`.

## Phase 1: Foundational (Cross-Work-Item Blockers)

- [X] T001 {FR-142} Implement the keyset trail read listContractHistory in backend/src/services/history.js → exports: listContractHistory [VERIFY: grep "listContractHistory" backend/src/services/history.js]

## Phase 2: Delivery [US1] - Registrar cada mudança do contrato (P1) 🎯 MVP

- [X] T002 [US1] {FR-137,FR-138,FR-139} Create acceptance test stub in `backend/src/services/history.test.js` ← plan:AcceptanceTestStubs [VERIFY: grep -E "FR-137|FR-138|FR-139" backend/src/services/history.test.js]
- [X] T003 [US1] {FR-139} Create the contract_history DDL and keyset indexes in backend/src/config/database.js after:T002 → exports: CONTRACT_HISTORY_DDL [VERIFY: grep "CONTRACT_HISTORY_DDL" backend/src/config/database.js]
- [X] T004 [US1] {FR-137} Implement diffContractFields, serializeHistoryValue and recordContractEvent in backend/src/services/history.js after:T003 → exports: diffContractFields, recordContractEvent [VERIFY: cd backend && node --test --test-name-pattern FR-137 src/services/history.test.js]
- [X] T005 [US1] {FR-138} Skip no-op submissions, updated_at and derived atrasado status in backend/src/services/history.js after:T004 → exports: diffContractFields [VERIFY: cd backend && node --test src/services/history.test.js]
- [X] T006 [US1] {FR-137} Record creation, column diffs inside the UPDATE transaction and status transitions in backend/src/routes/contracts.js after:T004 ← T004:recordContractEvent [VERIFY: grep "recordContractEvent" backend/src/routes/contracts.js]
- [X] T007 [US1] {FR-137} [COMPLETES FR-137] Write prestador link/unlink as the sole prestadores writer and cascade-delete the trail in deleteContract in backend/src/routes/contracts.js after:T006 ← T004:recordContractEvent [VERIFY: grep "contract_history" backend/src/routes/contracts.js]

## Phase 3: Delivery [US2] - Consultar a trilha no contrato (P1) 🎯 MVP

- [X] T008 [US2] {FR-140,FR-141} Create acceptance test stub in `backend/src/routes/contracts.test.js` ← plan:AcceptanceTestStubs [VERIFY: grep -E "FR-140|FR-141" backend/src/routes/contracts.test.js]
- [X] T009 [US2] {FR-140} Add GET /api/v2/contracts/:id/trail newest-first with cursor and PT labels in backend/src/routes/contracts.js after:T001 ← T001:listContractHistory → exports: getContractHistory [VERIFY: cd backend && node --test --test-name-pattern FR-140 src/routes/contracts.test.js]
- [X] T010 [US2] {FR-141} Guard the trail with scopeDomain and requireRole admin/gestor, uniform 401/403/404 bodies and an audit line per read in backend/src/routes/contracts.js after:T009 [VERIFY: cd backend && node --test --test-name-pattern FR-141 src/routes/contracts.test.js]
- [X] T011 [US2] {FR-140} [COMPLETES FR-140] Build the Alterações timeline in frontend/lib/screens/contract_detail_screen_trail.dart and mount it in frontend/lib/screens/contract_detail_screen.dart after:T009 [VERIFY: cd frontend && flutter analyze lib/screens/contract_detail_screen_trail.dart]
- [X] T012 [US2] {FR-140} Add the trail section widget test in frontend/test/contract_trail_section_test.dart after:T011 [VERIFY: cd frontend && flutter test test/contract_trail_section_test.dart]

## Phase 4: Delivery [US3] - Filtrar a trilha por campo e autor (P2)

- [X] T013 [US3] {FR-142} Create acceptance test stub in `backend/src/routes/contracts.test.js` ← plan:AcceptanceTestStubs [VERIFY: grep "FR-142" backend/src/routes/contracts.test.js]
- [X] T014 [US3] {FR-142} Add field/author AND filters to the keyset read in backend/src/services/history.js after:T001 ← T001:listContractHistory → exports: listContractHistory [VERIFY: cd backend && node --test src/services/history.test.js]
- [X] T015 [US3] {FR-142} Validate field, author, cursor and limit query params with 400 TRAIL_CURSOR_INVALID in the trail route `backend/src/routes/contracts.js` after:T009,T014 ← T009:getContractHistory [VERIFY: cd backend && node --test --test-name-pattern FR-142 src/routes/contracts.test.js]
- [X] T016 [US3] {FR-142} [COMPLETES FR-142] Add field/author filters and paginated scroll to the trail section in `frontend/lib/screens/contract_detail_screen_trail.dart` and extend its widget test after:T011,T015 [VERIFY: cd frontend && flutter test test/contract_trail_section_test.dart]

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T017 Update TECHNICAL.md and TODO.md with the E027 contract trail after:T016 [VERIFY: grep "E027" TECHNICAL.md]
- [X] T018 Run backend, Flutter and security suites after:T017 [VERIFY: bash backend/test.sh] [VERIFY: cd frontend && flutter test] [VERIFY: cd backend && npm audit --audit-level=high]

## Dependencies

Setup (if present) → Foundational → Delivery Work Items (by priority) → Polish.

- Setup is omitted; T001 (Foundational) blocks the US2 read endpoint and the US3 filters.
- Delivery phases run in priority order: US1 (P1) → US2 (P1) → US3 (P2); Polish runs last.
- `after:T###` / `← T###:Symbol` dependencies require the referenced task `[X]` first.
- A task with `after:T###` or `← T###:Symbol` must not be `[P]`-batched with the referenced task.
- `[VERIFY: <command>]` runs from the repo root before marking the task `[X]`.

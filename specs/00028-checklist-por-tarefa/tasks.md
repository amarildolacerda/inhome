# Tasks: Checklist por tarefa (00028)

**Input**: `specs/00028-checklist-por-tarefa/` · **Epic**: E026

## Project Mode

`Brownfield`: Node/Express + sql.js + Flutter Web; 0 dependência nova, 3 tabelas novas, `tasks.review_entered_at` aditiva.

## Phase 1: Setup (Repository / Workspace Delta)

- [X] T001 [P] {FR-128,FR-129,FR-130,FR-134} Create checklist route acceptance stubs ← plan:AcceptanceTestStubs [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T002 [P] {FR-131,FR-132,FR-133} Create review-send acceptance stubs in tasks.test.js ← plan:AcceptanceTestStubs [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T003 [P] {FR-131} Create checklist round dialog acceptance stubs in frontend/test/checklist_round_dialog_test.dart [VERIFY: cd frontend && flutter test test/checklist_round_dialog_test.dart]

## Phase 2: Foundational (Cross-Work-Item Blockers)

- [X] T004 {FR-128,FR-131,FR-135} Add checklist_models, checklist_items, checklist_responses and tasks.review_entered_at in backend/src/config/database.js after:T001 [VERIFY: cd backend && node --test src/config/database.test.js]
- [X] T005 {FR-131,FR-132} Implement round helpers in backend/src/routes/checklist.js after:T004 → exports: assertChecklistRound, writeResponses [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T006 {FR-134} Implement the task checklist read helper in backend/src/routes/checklist.js after:T004 → exports: getTaskChecklist [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T007 Mount the checklist routers in backend/src/server.js after:T006 [VERIFY: grep -q "checklist" backend/src/server.js]
- [X] T008 {FR-131} Add the checklist API client in frontend/lib/services/checklist_api.dart after:T003 → exports: ChecklistApi [VERIFY: cd frontend && flutter analyze lib/services/checklist_api.dart]

## Phase 3: Delivery [US1] - Modelar o checklist da finalidade (P1) 🎯 MVP

- [X] T009 [US1] {FR-129} [COMPLETES FR-129] Validate model payload without partial write in backend/src/routes/checklist.js after:T005 → exports: validateModel [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T010 [US1] {FR-128} Implement the model PUT route in backend/src/routes/checklist.js after:T009 → exports: saveChecklist [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T011 [US1] {FR-130} [COMPLETES FR-130] Add activate and deactivate in backend/src/routes/checklist.js after:T010 → exports: setChecklistActive [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T012 [US1] {FR-128} Build the model editor in frontend/lib/screens/finalidades_checklist_editor.dart after:T008 → exports: FinalidadeChecklistEditor [VERIFY: cd frontend && flutter analyze lib/screens/finalidades_checklist_editor.dart]
- [X] T013 [US1] {FR-128} [COMPLETES FR-128] Open the editor from frontend/lib/screens/finalidades_screen.dart after:T012 [VERIFY: grep -q "FinalidadeChecklistEditor" frontend/lib/screens/finalidades_screen.dart]

## Phase 4: Delivery [US2] - Enviar para Revisão respondendo o checklist (P1) 🎯 MVP

- [X] T014 [US2] {FR-131} Enforce the round on the Revisão transition in backend/src/routes/tasks.js after:T005,T007 [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T015 [US2] {FR-132} [COMPLETES FR-132] Validate item photos with decodeAndValidate before any write in backend/src/routes/tasks.js after:T014 [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T016 [US2] {FR-133} [COMPLETES FR-133] Keep the current flow when the purpose has no active model in backend/src/routes/tasks.js after:T014 [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T017 [US2] {FR-131} Add assertChecklistRound to completeTask and approveTask in backend/src/routes/tasks.js after:T014 [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T018 [US2] {FR-134} Register the GET task checklist route in backend/src/routes/checklist.js after:T006,T007 [VERIFY: cd backend && node --test src/routes/checklist.test.js]
- [X] T019 [US2] {FR-131} Build the round dialog in frontend/lib/widgets/checklist_round_dialog.dart after:T008 → exports: ChecklistRoundDialog [VERIFY: cd frontend && flutter test test/checklist_round_dialog_test.dart]
- [X] T020 [US2] {FR-131,FR-134} [COMPLETES FR-131] Collect the round on the status advance in frontend/lib/widgets/task_list_tile.dart after:T019 [VERIFY: cd frontend && flutter test test/checklist_round_dialog_test.dart]

## Phase 5: Delivery [US3] - Conferir as respostas na revisão (P2)

- [X] T021 [US3] {FR-134} Build the responses section in frontend/lib/widgets/task_checklist_section.dart after:T018 → exports: TaskChecklistSection [VERIFY: cd frontend && flutter analyze lib/widgets/task_checklist_section.dart]
- [X] T022 [US3] {FR-134} [COMPLETES FR-134] Render the section in frontend/lib/widgets/task_detail_sheet.dart after:T021 [VERIFY: grep -q "TaskChecklistSection" frontend/lib/widgets/task_detail_sheet.dart]
- [X] T023 [US3] {FR-135} [COMPLETES FR-135] Replace the round on resend after reopen or reject in backend/src/routes/tasks.js after:T014 [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T024 [US3] {FR-136} [COMPLETES FR-136] Preserve responses on model edit or item removal in backend/src/routes/checklist.js after:T011 [VERIFY: cd backend && node --test src/routes/checklist.test.js]

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T025 Add the checklist round flow to backend/test.sh after:T024 [VERIFY: bash backend/test.sh]
- [X] T026 Update TECHNICAL.md, TODO.md and project-plan.md after:T025 [VERIFY: grep -q "E026" TECHNICAL.md]
- [X] T027 Run full backend, Flutter and audit suites after:T026 [VERIFY: cd backend && npm test] [VERIFY: cd frontend && flutter test] [VERIFY: cd backend && npm audit --audit-level=high]

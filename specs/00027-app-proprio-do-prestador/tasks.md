# Tasks: App próprio do prestador (00027)

**Input**: `specs/00027-app-proprio-do-prestador/` · **Epic**: E025

## Project Mode

`Brownfield`: Node/Express + sql.js + Flutter Web; PWA sobre a web app, 1 dependência (`web-push`), 2 tabelas novas.

## Phase 1: Setup (Repository / Workspace Delta)

- [X] T001 [P] {FR-119,FR-126} Create push route acceptance stubs ← plan:AcceptanceTestStubs [VERIFY: cd backend && node --test src/routes/push.test.js]
- [X] T002 [P] {FR-120,FR-121,FR-124} Create push service acceptance stubs ← plan:AcceptanceTestStubs [VERIFY: cd backend && node --test src/services/push.test.js]
- [X] T003 [P] {FR-122,FR-123} Create régua push acceptance stubs ← plan:AcceptanceTestStubs [VERIFY: cd backend && node --test src/services/notificationRules.test.js]
- [X] T004 [P] {FR-116,FR-117,FR-118,FR-125,FR-127} Create PWA and notifications acceptance stubs ← plan:AcceptanceTestStubs [VERIFY: cd frontend && flutter test test/pwa_shell_test.dart test/notifications_screen_test.dart]

## Phase 2: Foundational (Cross-Work-Item Blockers)

- [X] T005 {FR-119,FR-122} Add push_subscriptions, platform_settings and the push channel CHECK in backend/src/config/database.js after:T001 [VERIFY: cd backend && node --test src/config/database.test.js]
- [X] T006 {FR-119} Implement VAPID pair and subscription storage in backend/src/services/push.js after:T005 → exports: publicKey, saveSubscription [VERIFY: cd backend && node --test src/services/push.test.js]
- [X] T007 {FR-119,FR-126} [COMPLETES FR-119] Add guarded push routes in backend/src/routes/push.js after:T006 [VERIFY: cd backend && node --test src/routes/push.test.js]
- [X] T008 Mount push router in backend/src/server.js after:T007 [VERIFY: grep -q "'/api/v2/push'" backend/src/server.js]
- [X] T009 {FR-118} Add PushService interface with web and fake backends in frontend/lib/services/push_service.dart after:T004 → exports: PushState [VERIFY: cd frontend && flutter analyze lib/services/push_service.dart]

## Phase 3: Delivery [US1] - Instalar e abrir como app (P1) 🎯 MVP

- [X] T010 [US1] {FR-116} [COMPLETES FR-116] Add manifest with 192 and 512 px icons in frontend/web/manifest.json after:T004 [VERIFY: cd frontend && flutter test test/pwa_shell_test.dart]
- [X] T011 [US1] {FR-117} [COMPLETES FR-117] Register the app service worker in frontend/web/index.html after:T010 [VERIFY: cd frontend && flutter test test/pwa_shell_test.dart]
- [X] T012 [US1] {FR-125} [COMPLETES FR-125] Cache shell and skip API routes in frontend/web/sw.js after:T011 [VERIFY: cd frontend && flutter test test/pwa_shell_test.dart]

## Phase 4: Delivery [US2] - Ativar notificações e receber tarefa (P1) 🎯 MVP

- [X] T013 [US2] {FR-118} Add the push bridge in frontend/web/push_bridge.js after:T009 [VERIFY: cd frontend && flutter test test/notifications_screen_test.dart]
- [X] T014 [US2] {FR-118} [COMPLETES FR-118] Render activation states in frontend/lib/screens/notifications_screen.dart after:T013 → exports: NotificationsScreen [VERIFY: cd frontend && flutter test test/notifications_screen_test.dart]
- [X] T015 [US2] {FR-120} Send one push per subscription in backend/src/services/push.js after:T006 → exports: sendToUser, notifyAssignment [VERIFY: cd backend && node --test src/services/push.test.js]
- [X] T016 [US2] {FR-120} [COMPLETES FR-120] Hook assignment and reassignment in backend/src/routes/tasks.js after:T015 [VERIFY: cd backend && node --test src/routes/tasks.test.js]
- [X] T017 [US2] {FR-121} [COMPLETES FR-121] Remove dead subscriptions on 404 or 410 in backend/src/services/push.js after:T015 → exports: removeSubscription [VERIFY: cd backend && node --test src/services/push.test.js]
- [X] T018 [US2] Add the notifications rail entry in frontend/lib/main.dart after:T014 [VERIFY: grep -q "NotificationsScreen" frontend/lib/main.dart]

## Phase 5: Delivery [US3] - Receber avisos da régua por push (P1) 🎯 MVP

- [X] T019 [US3] {FR-122} [COMPLETES FR-122] Emit the régua push channel in backend/src/services/notificationRules.js after:T017 [VERIFY: cd backend && node --test src/services/notificationRules.test.js]
- [X] T020 [US3] {FR-123} [COMPLETES FR-123] Gate fan-out on active subscriptions in backend/src/services/notificationRules.js after:T019 [VERIFY: cd backend && node --test src/services/notificationRules.test.js]
- [X] T021 [US3] {FR-124} [COMPLETES FR-124] Isolate send failures in backend/src/services/push.js after:T017 → exports: sendToDomain [VERIFY: cd backend && node --test src/services/push.test.js]

## Phase 6: Delivery [US4] - Gerenciar aparelhos e abrir no destino (P2)

- [X] T022 [US4] {FR-126} [COMPLETES FR-126] List and remove devices in frontend/lib/screens/notifications_screen.dart after:T014 → exports: NotificationsScreen [VERIFY: cd frontend && flutter test test/notifications_screen_test.dart]
- [X] T023 [US4] {FR-127} [COMPLETES FR-127] Open the app at the notification target in frontend/web/sw.js after:T012 [VERIFY: cd frontend && flutter test test/pwa_shell_test.dart]

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T024 Add the push flow to the smoke suite in backend/test.sh after:T022 [VERIFY: bash backend/test.sh]
- [X] T025 Update TECHNICAL.md, TODO.md and project-plan.md after:T024 [VERIFY: grep -q "E025" TECHNICAL.md]
- [X] T026 Run full backend, Flutter and audit suites after:T025 [VERIFY: cd backend && npm test] [VERIFY: cd frontend && flutter test] [VERIFY: cd backend && npm audit --audit-level=high]

# Implementation Plan: App próprio do prestador (00027)

**Branch**: `dev` · **Date**: 2026-11-26 · **Spec**: `spec.md` · **Epic**: E025

## Summary

**Goal**: PWA instalável sobre a web app, com Web Push VAPID próprio para atribuições e avisos da régua.
**Approach**: manifest e service worker próprios, rota de inscrições por domínio, serviço de envio com transporte injetável e canal `push` na régua de E023.
**Key Constraint**: 1 dependência (`web-push`), sem Android SDK, sem FCM, sem mudança no fluxo de origem.

## Technical Context

| Field | Value |
|---|---|
| Language/Version | Dart 3 (Flutter 3.47) + Node.js ≥22 |
| Primary Dependencies | Express, sql.js, Flutter, node:test — **1 nova**: `web-push@4.0.0` |
| Storage | SQLite por domínio: `push_subscriptions` nova; `alert_event_channels` ganha `push`; `platform_settings` no platform DB |
| Testing | `npm test`, `backend/test.sh`, `flutter test/analyze`, `npm audit` |
| Target Platform | Flutter Web (PWA) + API multi-tenant |
| Project Type / Mode | web / brownfield |
| Performance Goals | fan-out por inscrição, timeout de envio 5 s |
| Constraints | entrega best-effort; inscrição só no domínio da sessão; `/api` fora do cache |
| Scale/Scope | 4 US (3 P1), 12 FR (10 P1), serviço, rota, tela e SW |

## Instructions Check

| Rule | Status |
|---|---|
| I — mudanças em `dev`; `main` intocada | PASS |
| II — suíte verde antes de qualquer promoção | PASS |
| III — `TODO.md` lido na entrada | PASS |
| IV — saída concisa e orientada a resultado | PASS |
| Segurança — sem segredo no artefato; JWT e `scopeDomain` reutilizados | PASS |
| Governança — `TECHNICAL.md` registra E025 e as rotas | PASS |

## Architecture

Shell PWA (`sw.js`, `push_bridge.js`) sobre a web app → `/api/v2/push` → `push_subscriptions` → `push.js` (`sendFn` injetável); atribuição e régua acrescentam `push` aos eventos que já emitem.

## Architecture Decisions

| ID | Decision | Options | Chosen | Rationale |
|---|---|---|---|---|
| AD-001 | Forma do app | PWA / app nativo Android | PWA instalável | sem Android SDK no ambiente; entrega "app que carrega o app web" |
| AD-002 | Canal de mensagens | `web-push` VAPID / FCM / só in-app | `web-push` VAPID próprio | sem conta externa; testável com transporte injetado |
| AD-003 | Persistência do par VAPID | `platform_settings` / arquivo / env | tabela `platform_settings` | sobrevive a reinício sem segredo no repo nem em `.env` |
| AD-004 | Identidade do push da régua | canal `push` em `alert_event_channels` / tabela própria | canal `push` com rebuild do CHECK | reaproveita dedup `(contract_id,event_type,step,channel)` |
| AD-005 | Destinatários da régua | todo domínio com inscrição / só criador / papéis fixos | usuários do domínio com inscrição ativa | opt-in implícito pela ativação no app; mesmo público do `in_app` |
| AD-006 | Política de entrega | fila durável / best-effort com transporte injetável | best-effort com `sendFn` | FR-121/FR-124: falha e inscrição morta fora do fluxo de origem |
| AD-007 | Integração Flutter | `PushService` + import condicional / plugin pub / `dart:html` | `PushService` com web e stub | `flutter test` roda em VM sem navegador |
| AD-008 | Superfície da UI | tela no rail / diálogo na toolbar / card no dashboard | tela `Notificações` no rail | mesmo padrão de Chat e Desempenho; admin, gestor e prestador |

## Data Model Summary

Nova tabela por domínio `push_subscriptions(id, user_id, endpoint UNIQUE, p256dh, auth, created_at, last_seen_at)` com índice em `user_id`; `alert_event_channels` é recriada com `CHECK (channel IN ('in_app','email','push'))`, preservando linhas e UNIQUE de dedup; `platform_settings(key, value)` guarda o par VAPID gerado na primeira leitura. Nenhuma coluna legada é removida.

## API Surface Summary

| Method | Path | Purpose | Auth | Req/Res |
|---|---|---|---|---|
| GET | `/api/v2/push/public-key` | chave pública VAPID | JWT | → `{publicKey}` |
| GET | `/api/v2/push/subscriptions` | aparelhos do usuário | JWT · `scopeDomain` | → `{subscriptions}` |
| POST | `/api/v2/push/subscriptions` | grava inscrição do aparelho | JWT · `scopeDomain` | `{endpoint, keys:{p256dh,auth}}` → `201` |
| DELETE | `/api/v2/push/subscriptions/:id` | remove um aparelho | JWT · `scopeDomain` | → `204` |

**Detail**: `contracts/push.yaml`

## Testing Strategy

| Tier | Tool | Scope | Mock Boundary | Install |
|---|---|---|---|---|
| Unit | node:test | VAPID, inscrições, fan-out, 404/410, dedup | `sendFn` injetado | configurado |
| Integration | supertest + `backend/test.sh` | rotas, guards, atribuição, régua | porta isolada | configurado |
| UI | `flutter test/analyze` | estados, aparelhos, bridge, assets PWA | `PushService` fake | configurado |
| Security | `npm audit --audit-level=high` | backend e dependências | — | configurado |

## Acceptance Test Stubs

| Req ID | Test File | Stub Blocks | RED Status |
|---|---|---|---|
| FR-116 | frontend/test/pwa_shell_test.dart | `test('FR-116 manifest')` | failing-assertion |
| FR-117 | frontend/test/pwa_shell_test.dart | `test('FR-117 service worker')` | failing-assertion |
| FR-118 | frontend/test/notifications_screen_test.dart | `test('FR-118 states')` | failing-assertion |
| FR-119 | backend/src/routes/push.test.js | `test('FR-119 vapid key and subscription')` | failing-assertion |
| FR-120 | backend/src/services/push.test.js | `test('FR-120 one push per subscription')` | failing-assertion |
| FR-121 | backend/src/services/push.test.js | `test('FR-121 dead subscription removed')` | failing-assertion |
| FR-122 | backend/src/services/notificationRules.test.js | `test('FR-122 push channel dedup')` | failing-assertion |
| FR-123 | backend/src/services/notificationRules.test.js | `test('FR-123 opt-in leaves channels')` | failing-assertion |
| FR-124 | backend/src/services/push.test.js | `test('FR-124 send failure isolated')` | failing-assertion |
| FR-125 | frontend/test/pwa_shell_test.dart | `test('FR-125 shell cache excludes api')` | failing-assertion |
| FR-126 | backend/src/routes/push.test.js | `test('FR-126 list and remove device')` | failing-assertion |
| FR-127 | frontend/test/pwa_shell_test.dart | `test('FR-127 notificationclick')` | failing-assertion |

## Error Handling Strategy

| Category | Pattern | Response | Retry |
|---|---|---|---|
| Sem JWT ou domínio | guards existentes | 401/403 | no |
| Payload de inscrição inválido | validação estrita antes da escrita | 400 + `code` | no |
| Endpoint 404/410 | apaga a inscrição em silêncio | — | no |
| Falha ou timeout de envio | registra `failed` e segue | — | no |

## Risk Mitigation

| Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|
| Permissão negada | M | M | estado "bloqueadas" com orientação, sem retry | `NotificationsScreen` |
| Shell desatualizado | M | M | cache versionado no SW | `sw.js` |
| Dependência `web-push` | L | L | `sendFn` injetável, teste sem rede | `push.js` |

## Requirement Coverage Map

| Req ID | Component(s) | File Path(s) | Function(s)/Symbol(s) | Notes |
|---|---|---|---|---|
| FR-116 | PWA shell | frontend/web/manifest.json, frontend/web/index.html | manifest, manifest link | AD-001 |
| FR-117 | service worker | frontend/web/sw.js, frontend/web/index.html | push handler, notificationclick handler | AD-001 |
| FR-118 | UI, bridge | frontend/lib/screens/notifications_screen.dart, frontend/lib/services/push_service.dart, frontend/web/push_bridge.js | NotificationsScreen, PushState | AD-007, AD-008 |
| FR-119 | rota, serviço | backend/src/routes/push.js, backend/src/services/push.js, backend/src/config/database.js | publicKey, saveSubscription | AD-002, AD-003 |
| FR-120 | serviço, rota | backend/src/services/push.js, backend/src/routes/tasks.js | sendToUser, notifyAssignment | AD-006 |
| FR-121 | serviço | backend/src/services/push.js | sendToUser, removeSubscription | AD-006 |
| FR-122 | serviço, migração | backend/src/services/notificationRules.js, backend/src/config/database.js | emitRuleReminders, ALERT_EVENT_CHANNELS_DDL | AD-004 |
| FR-123 | serviço | backend/src/services/notificationRules.js, backend/src/services/push.js | emitRuleReminders, sendToDomain | AD-005 |
| FR-124 | serviço | backend/src/services/push.js | sendToUser, sendToDomain | AD-006 |
| FR-125 | service worker | frontend/web/sw.js | fetch handler, cache policy | AD-001 |
| FR-126 | rota, UI | backend/src/routes/push.js, frontend/lib/screens/notifications_screen.dart | listSubscriptions, NotificationsScreen | AD-008 |
| FR-127 | service worker | frontend/web/sw.js | notificationclick handler | AD-001 |

## Project Structure

```text
+ backend/src/services/push.js
+ backend/src/services/push.test.js
+ backend/src/routes/push.js
+ backend/src/routes/push.test.js
~ backend/src/config/database.js
~ backend/src/routes/tasks.js
~ backend/src/services/notificationRules.js
~ backend/src/server.js
+ contracts/push.yaml
+ frontend/web/manifest.json
+ frontend/web/sw.js
+ frontend/web/push_bridge.js
+ frontend/web/icons/icon-192.png, icon-512.png
~ frontend/web/index.html
+ frontend/lib/services/push_service.dart
+ frontend/lib/services/push_service_web.dart
+ frontend/lib/services/push_service_stub.dart
+ frontend/lib/services/push_api.dart
+ frontend/lib/screens/notifications_screen.dart
~ frontend/lib/main.dart
~ backend/test.sh
+ frontend/test/pwa_shell_test.dart
+ frontend/test/notifications_screen_test.dart
```

**Reuso**: `getDomainDb`, `authenticateToken`/`scopeDomain`, `emitRuleReminders`, `ApiService`, navegação por papel.

## Implementation Hints

- **[HINT-001]** Ordem: dependência → DDL/VAPID → serviço → rota → atribuição → régua → bridge/SW → tela → rail.
- **[HINT-002]** `createTask` e `updateTask` chamam `notifyAssignment` após o commit, em `try/catch`.
- **[HINT-003]** Régua: `insertReminder(channel:'push')` antes do envio; sem inscrição a linha fica `skipped` e `in_app`/`email` não mudam.
- **[HINT-004]** `web-push` só é requerido no envio real; testes injetam `sendFn`.
- **[HINT-005]** SW não serve `/api` e versiona o cache pelo sufixo `?v=`.

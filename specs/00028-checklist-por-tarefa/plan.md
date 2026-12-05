# Implementation Plan: Checklist por tarefa (00028)

**Branch**: `dev` · **Date**: 2026-12-04 · **Spec**: `spec.md` · **Epic**: E026

## Summary

**Goal**: Modelo de checklist por finalidade com itens texto/foto, obrigatórios bloqueiam o envio para Revisão e as respostas ficam legíveis na tarefa.
**Approach**: 3 tabelas novas por domínio, CRUD montado em `purposes` e `tasks`, campo `checklist` no PATCH de status e seção de leitura em arquivo novo.
**Key Constraint**: 0 dependência nova; validação de foto reutiliza E003; sem modelo ativo o fluxo atual fica intocado.

## Technical Context

| Field | Value |
|---|---|
| Language/Version | Dart 3 (Flutter 3.47) + Node.js ≥22 |
| Primary Dependencies | Express, sql.js, Flutter, node:test — 0 novas |
| Storage | SQLite por domínio: `checklist_models`, `checklist_items`, `checklist_responses` novas; `tasks.review_entered_at` aditiva |
| Testing | `npm test`, `backend/test.sh`, `flutter test/analyze`, `npm audit` |
| Target Platform | Flutter Web + API multi-tenant |
| Project Type / Mode | web / brownfield |
| Performance Goals | validação síncrona no envio; round em transação única |
| Constraints | sem assinatura (`PDD-009`); sem teto de itens (STF-003); rótulo 1–200, resposta de texto ≤ 4000 caracteres |
| Scale/Scope | 3 US (2 P1), 9 FR (7 P1), 5 rotas, 3 tabelas |

## Instructions Check

| Rule | Status |
|---|---|
| I — mudanças em `dev`; `main` intocada | PASS |
| II — suíte verde antes de qualquer promoção | PASS |
| III — `TODO.md` lido na entrada | PASS |
| IV — saída concisa e orientada a resultado | PASS |
| Segurança — sem segredo no artefato; JWT e `requireRole` reutilizados | PASS |
| Governança — `TECHNICAL.md` registra E026 e as rotas | PASS |

## Architecture

`finalidades_screen` → `checklist.js` (CRUD por finalidade) → `checklist_models`/`checklist_items`; `task_list_tile` ao avançar para Revisão abre `ChecklistRoundDialog` → PATCH `/tasks/:id/status` com `checklist` → `updateTaskStatus` valida e grava `checklist_responses` na mesma transição; conclusão (PATCH, `complete`, `approve`) verifica a rodada; `task_detail_sheet` lê via `TaskChecklistSection`.

## Architecture Decisions

| ID | Decision | Options | Chosen | Rationale |
|---|---|---|---|---|
| AD-001 | Onde vive o modelo | JSON em `purposes` / 3 tabelas novas / entidade por contrato | 3 tabelas por domínio | itens ordenados, respostas por tarefa, item inativo preserva resposta |
| AD-002 | Ponto de preenchimento | campo no PATCH / endpoint dedicado / multipart | campo `checklist` no PATCH de status | gravação e mudança de status na mesma transação (nada parcial) |
| AD-003 | Verificação na conclusão | só no envio / helper nos 3 caminhos | `assertChecklistRound` nos 3 caminhos | FR-131; isenção por `review_entered_at < activated_at` (STF-001) |
| AD-004 | Fotos de resposta | upload novo / reuso de E003 | `decodeAndValidate` + `saveToUploads` | limites e extensões já validados, fail-fast (STF-002) |
| AD-005 | UI | crescer `task_detail_sheet`/`api_service` / arquivos novos | 3 arquivos novos + imports | sheet (746) e api_service (966) já passam do limite |

## Data Model Summary

`checklist_models(id, purpose_id UNIQUE, active, activated_at, created_by, created_at, updated_by, updated_at)`; `checklist_items(id, model_id, label, kind CHECK('text','photo'), required, position, active, created_at)`; `checklist_responses(id, task_id, item_id, text, photo_path, submitted_by, submitted_at, UNIQUE(task_id,item_id))` — envio substitui a rodada (DELETE+INSERT); `tasks` ganha `review_entered_at` (entrada nominal em Revisão, limpa ao sair). Nenhum dado legado apagado.

## API Surface Summary

| Method | Path | Purpose | Auth | Req/Res |
|---|---|---|---|---|
| GET | `/api/v2/purposes/:purposeId/checklist` | modelo + itens | admin/gestor | → `{checklist}` |
| PUT | `/api/v2/purposes/:purposeId/checklist` | salva modelo inteiro | admin/gestor | `{items:[{label,kind,required,position}]}` → `{checklist}` |
| PATCH | `/api/v2/purposes/:purposeId/checklist/status` | ativa/desativa | admin/gestor | `{active}` → `{checklist}` |
| GET | `/api/v2/tasks/:id/checklist` | itens vigentes + respostas | domínio | → `{checklist, responses}` |
| PATCH | `/api/v2/tasks/:id/status` | envio para Revisão com `checklist` | existente | `{status, text?, checklist?:[{item_id,text?,photo?}]}` |

**Detail**: `contracts/checklist.yaml`

## Testing Strategy

| Tier | Tool | Scope | Mock Boundary | Install |
|---|---|---|---|---|
| Unit | node:test | CRUD, validação, round, isenção, 400/403 | domínio isolado | configurado |
| Integration | supertest + `backend/test.sh` | rotas, guards, transição com checklist | porta isolada | configurado |
| UI | `flutter test/analyze` | diálogo de round, seção de leitura | ApiService fake | configurado |
| Security | `npm audit --audit-level=high` | backend e dependências | — | configurado |

## Acceptance Test Stubs

| Req ID | Test File | Stub Blocks | RED Status |
|---|---|---|---|
| FR-128 | backend/src/routes/checklist.test.js | `test('FR-128 save model with items')` | failing-assertion |
| FR-129 | backend/src/routes/checklist.test.js | `test('FR-129 invalid model refused')` | failing-assertion |
| FR-130 | backend/src/routes/checklist.test.js | `test('FR-130 activate and deactivate')` | failing-assertion |
| FR-131 | backend/src/routes/tasks.test.js | `test('FR-131 review send requires round')` | failing-assertion |
| FR-132 | backend/src/routes/tasks.test.js | `test('FR-132 photo item validated before write')` | failing-assertion |
| FR-133 | backend/src/routes/tasks.test.js | `test('FR-133 no model keeps flow')` | failing-assertion |
| FR-134 | backend/src/routes/checklist.test.js | `test('FR-134 responses visible')` | failing-assertion |

## Error Handling Strategy

| Category | Pattern | Response | Retry |
|---|---|---|---|
| Modelo inválido | validação antes do INSERT | 400 `CHECKLIST_MODEL_INVALID` | no |
| Item obrigatório faltando | lista completa de faltantes | 400 `CHECKLIST_RESPONSES_MISSING` + `missing` | no |
| Foto inválida | `decodeAndValidate` antes de escrita | 400 do upload.js | no |
| Conclusão sem rodada exigida | `assertChecklistRound` nos 3 caminhos | 400 `CHECKLIST_ROUND_REQUIRED` | no |
| JWT/guard ausente | guards existentes | 401/403 | no |

## Risk Mitigation

| Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|
| Modelo nunca ativado | M | L | opt-in; fluxo E003 intacto (FR-133) | `checklist.js` |
| Sheet/api acima do limite | H | M | arquivos novos; sheet só importa a seção | `task_checklist_section.dart` |
| Edição durante execução | M | L | completude avaliada no envio (STF-004) | `assertChecklistRound` |
| Payload de fotos maior | L | M | fail-fast e limites de E003 (STF-002) | `upload.js` |

## Requirement Coverage Map

| Req ID | Component(s) | File Path(s) | Function(s)/Symbol(s) | Notes |
|---|---|---|---|---|
| FR-128 | rota, UI | backend/src/routes/checklist.js, frontend/lib/screens/finalidades_checklist_editor.dart | saveChecklist, FinalidadeChecklistEditor | AD-001 |
| FR-129 | rota | backend/src/routes/checklist.js | validateModel | AD-001 |
| FR-130 | rota | backend/src/routes/checklist.js | setChecklistActive | AD-001 |
| FR-131 | rota | backend/src/routes/tasks.js, backend/src/routes/checklist.js | updateTaskStatus, assertChecklistRound | AD-002, AD-003 |
| FR-132 | middleware, rota | backend/src/middleware/upload.js, backend/src/routes/tasks.js | decodeAndValidate, saveToUploads, writeResponses | AD-004 |
| FR-133 | rota | backend/src/routes/tasks.js | updateTaskStatus | AD-003 |
| FR-134 | rota, UI | backend/src/routes/checklist.js, frontend/lib/widgets/task_checklist_section.dart | getTaskChecklist, TaskChecklistSection | AD-005 |
| FR-135 | rota | backend/src/routes/tasks.js | writeResponses, reopenTask | AD-002 |
| FR-136 | dados | backend/src/config/database.js | CHECKLIST_ITEMS_DDL, checklist_responses | AD-001 |

## Project Structure

```text
+ backend/src/routes/checklist.js
+ backend/src/routes/checklist.test.js
~ backend/src/routes/tasks.js
~ backend/src/routes/tasks.test.js
~ backend/src/config/database.js
~ backend/src/server.js
~ backend/test.sh
+ contracts/checklist.yaml
+ frontend/lib/services/checklist_api.dart
+ frontend/lib/screens/finalidades_checklist_editor.dart
+ frontend/lib/widgets/checklist_round_dialog.dart
+ frontend/lib/widgets/task_checklist_section.dart
~ frontend/lib/widgets/task_list_tile.dart
~ frontend/lib/widgets/task_detail_sheet.dart
~ frontend/lib/screens/finalidades_screen.dart
+ frontend/test/checklist_round_dialog_test.dart
```

**Reuso**: `getDomainDb`, `authenticateToken`/`requireRole`, `decodeAndValidate`/`saveToUploads`, `ApiService`, `pickFileForUpload`.

## Implementation Hints

- **[HINT-001]** Ordem: DDL → CRUD de modelo → round no envio → verificação na conclusão → diálogo no tile → seção no sheet → editor na finalidade.
- **[HINT-002]** Envio: `writeResponses` substitui a rodada (DELETE+INSERT) na mesma transação do `UPDATE status`; fotos validadas antes de qualquer escrita.
- **[HINT-003]** `assertChecklistRound` nos 3 caminhos de conclusão: exige respostas só com modelo ativo e `review_entered_at >= activated_at` (isenção STF-001).
- **[HINT-004]** `updateTaskStatus` grava `review_entered_at` ao entrar em Revisão e limpa ao sair; `maintainTaskStatus` (override admin) não exige round.
- **[HINT-005]** Tile: antes do PATCH para Revisão, `GET /tasks/:id/checklist`; sem modelo ativo o fluxo atual segue sem diálogo.

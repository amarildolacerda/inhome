# QC Report: Trilha de alterações do contrato (00029)

**Date**: 2026-12-29T19:21:50Z
**Feature Directory**: specs/00029-trilha-de-alteracoes-do-contrato
**Overall Verdict**: PASS

## QC Scope Baseline
- Baseline Commit: b7abe00a72c9a57b21929850871edf089949148b
- Mode: Full
- Prior Baseline: N/A
- Changed Files: N/A
- Test Selection: Full suite (`bash backend/test.sh`, `cd backend && npm test`, `cd frontend && flutter test`, `cd frontend && flutter analyze`, `cd backend && npm audit --audit-level=high`)
- Scope Safety: primeira execução de QC desta feature, sem `qc-report.md` anterior; spec, plan, tasks, checklists, contratos (`openapi.yaml`, `write-path.md`) e todos os arquivos implementados/testados foram inspecionados ou executados.

## Summary
| Check | Status | Details |
|-------|--------|---------|
| Unit tests | PASS | 310/310 (`cd backend && npm test`) |
| Integration smoke | PASS | 335/335 (`bash backend/test.sh`) |
| Frontend tests | PASS | 137/137 (`cd frontend && flutter test`) |
| Lint / static analysis | PASS | `flutter analyze` — 0 issues; `node --check` nos 3 arquivos backend alterados |
| Security scanning | PASS | `npm audit --audit-level=high` — exit 0 (1 moderate pré-existente, abaixo do limiar) + revisão manual OWASP |
| Checklists | PASS | 75/75 itens `[X]` em 3 arquivos |
| Traceability | PASS | 3/3 work items, 6/6 FR, 4/4 SC |
| Browser runtime | SKIPPED | sem ferramenta de navegador nativa nem MCP neste harness; UI coberta por widget tests |
| Manual testing | N/A | nenhuma SC exige atestado manual; todos os cenários automatizados |
| Promotion gate (§II) | N/A | sem promoção `dev` → `main` neste ciclo; suíte verde registrada acima |

## Test Results — PASSED
- `cd backend && npm test` → tests 310, pass 310, fail 0.
- `bash backend/test.sh` → 335/335 passed.
- `cd frontend && flutter test` → All tests passed (137), inclui `contract_trail_section_test.dart` (4 widgets) e `maintenance_schedule_section_test.dart` (3).
- `cd frontend && flutter analyze` → No issues found.
- Detalhes das suítes novas: `history.test.js` 6/6 (FR-137 ×3 com rollback, FR-138 ×2, FR-139, FR-142 ×3); `contracts.test.js` 24/24 (FR-140 timeline, FR-141 guards+auditoria, FR-142 filtros/keyset/validação, cascata da FR-137 no FR-009).

## Failure Index
| ID | Category | Severity | File:Line | Description | Bug Task |
|----|----------|----------|-----------|-------------|----------|
| — | — | — | — | nenhuma falha em nenhuma suíte | — |

## Code Coverage — 97,97% (`services/history.js`) | PASS (informativo)
- Threshold: não configurado (`.github/sddp-config.md` **Coverage Target** vazio; `project-instructions.md`: "none — no numeric gate").
- Status: SKIPPED (sem meta numérica); resultado informativo de `node --test --experimental-test-coverage src/services/history.test.js`: `history.js` 97,97% linhas, 78,46% branches, 88,89% funções (linhas 50–52 e 64 descobertas); suíte completa 83,50% linhas.
- Uncovered files: sem exigência de lista (sem limiar).

## Static Analysis — PASSED
- Tool: `flutter analyze` (frontend) + `node --check` (backend, sem linter configurado no projeto).
- Critical issues: 0, Warnings: 0.
- Arquivos novos/alterados sem issues: `contract_detail_screen_trail.dart`, `contract_detail_screen.dart`, `api_service.dart`, `contract_trail_section_test.dart`, `history.js`, `contracts.js`, `database.js`.

## Security Audit — PASSED
- Tool: `npm audit --audit-level=high` + revisão manual OWASP Top 10 dos arquivos novos.
- Vulnerabilities found: 0 acima do limiar (1 moderate pré-existente, não bloqueante — limiar `high`, exit 0).
- OWASP Top 10 — revisão dos arquivos novos:
  - Injeção: todas as queries de `services/history.js` e do trail em `routes/contracts.js` usam parâmetros `?` (`listContractHistory`, `recordContractEvent`, filtros `field`/`author`).
  - Broken access control: cadeia `authenticateToken → scopeDomain → auditTrailRead → requireRole('admin','gestor')` em `GET /:id/trail`; 403 `{error:'Forbidden'}` idêntico com ou sem contrato; query validada fail-fast antes do 404 (4 codes `TRAIL_*_INVALID`); limit 1..200.
  - LGPD/dados sensíveis: payload do evento `contract_trail_read` limitado a ator/contrato/timestamp (sem IP/user-agent); cascata `DELETE FROM contract_history WHERE contract_id = ?` no `deleteContract` (sem órfãos).
  - Denial of service: paginação keyset com `limit` obrigatoriamente 1..200 (default 50); sem COUNT por página (fetch limit+1).

## Project Instructions Compliance — PASS
| Principle | Verdict | Notes |
|-----------|---------|-------|
| I. Development on `dev` | PASS | ciclo executado na branch `dev` |
| II. Test-Gated Promotion | PASS | sem promoção neste ciclo; suíte verde medida (310/335/137, analyze 0, audit exit 0) |
| III. Session TODO Intake | PASS | `TODO.md` lido na abertura e atualizado (E027 → implementado, QC pendente) |
| IV. Agent Output Style | PASS | saída concisa em todos os marcos da sessão |
| Required QC Categories: linting | PASS | `flutter analyze` 0 issues |
| Required QC Categories: security scanning | PASS | `npm audit --audit-level=high` exit 0 + revisão OWASP acima |
| Required QC Categories: unit tests before promotion | PASS | 310 unit + 335 smoke + 137 flutter |
| Size budgets | PASS | `spec.md` 10213 B ≤ 10240; `plan.md` 10231 B ≤ 10240; `tasks.md` 6105 B ≤ 6144, 18 tasks ≤ 40 |

- Violations: nenhuma.

## Requirements Traceability — 3/3 work items verified, 6/6 FR verified, 4/4 SC verified
| ID | Type | Status | Evidence |
|----|------|--------|----------|
| US1 | Work Item | PASSED (3/3 cenários) | FR-137/138/139: `history.test.js` (`FR-137 grava entrada por campo…`, `FR-138 no-op, updated_at e status derivado…`, `FR-139 sem backfill…`), hooks em `routes/contracts.js` (criação, UPDATE, prorrogação, encerramento, vínculo/desvinculo, cascata), smoke 335/335 |
| US2 | Work Item | PASSED (2/2 cenários) | FR-140/141: `contracts.test.js` (`FR-140 timeline por contrato newest-first…`, `FR-141 401/403/404 uniformes e uma auditoria por leitura`), UI `contract_detail_screen_trail.dart`, widget `FR-140 admin vê a timeline…` + `FR-141 prestador não recebe a seção…` |
| US3 | Work Item | PASSED (4/4 cenários) | FR-142: `history.test.js` (`FR-142 keyset newest-first…`, `FR-142 filtros field e author…`, `FR-142 cursor…`), `contracts.test.js` (`FR-142 filtros AND, keyset sem repetição…`), widget `FR-142 filtros…` + `FR-142 carregar mais…` |
| SC-031 | Success Criteria | PASSED | entrada por campo com autor/campo/anterior/novo/timestamp: `FR-137` (insert + campos) e `FR-140` (5 entradas exatas com `author_name`/`created_at`); criação = 1 entrada `criação`; cascata verificada no FR-009 (0 linhas após DELETE) |
| SC-032 | Success Criteria | PASSED | admin/gestor → 200; prestador, auditor, visitante, system_admin → 403 `{error:'Forbidden'}` idêntico com/sem contrato; sem token → 401; inexistente → 404 (`FR-141`); seção no detalhe do contrato (lista → detalhe → expandir "Alterações" = 3 cliques) com gate de papel no widget `FR-141` |
| SC-033 | Success Criteria | PASSED | `FR-138` (diff vazio em no-op/`updated_at`/`atrasado`) + asserção de rota: PUT idêntico mantém 5 entradas |
| SC-034 | Success Criteria | PASSED | filtros AND com um valor cada (`FR-142 filtros field e author…` + rota), keyset 2 páginas sobre 3 entradas sem repetição nem omissão (rota), página vazia → `entries: []` sem erro |

## Traceability Gaps
- Nenhum: FR-137..FR-142 aparecem no Requirement Coverage Map do `plan.md`, todos têm ≥1 task `[X]` em `tasks.md` e cobertura de teste automatizada.

## Checklist Fulfillment — 75/75 spot-checked
- 3 arquivos, 75 itens, 0 incompletos (`CHL001-security.md` 26, `CHL002-data-integrity.md` 24, `CHL003-api-quality.md` 25).
- Spot-check [Security]/data-integrity/API-quality: CHK001–010 (papel fechado, 403 uniforme, auditoria por leitura, cascata LGPD) conferidos contra `FR-141`/`FR-140` testes e asserção de cascata; CHK027–040 (transação única, sem backfill, escritor único de `prestadores`) conferidos contra `history.test.js` e hooks em `contracts.js`; CHK051–066 (envelope de erro, 400 de cursor/param repetido/author inválido, `limit` 1..200, página vazia 200) conferidos contra `parseTrailQuery` e o caso `field=status` do teste FR-142.

## Performance — SKIPPED
- Clarify 2026-12-05 fechou "Limite de volume ou latência? -> não — premissa de baixo volume, sem teto no MVP"; nenhum NFR de latência/benchmark na spec. Não é categoria requerida.

## Accessibility — SKIPPED
- Sem alvo WCAG declarado na spec; a seção nova segue os padrões Flutter Web existentes do detalhe do contrato. Precedente: 00024–00028.

## Browser Runtime Validation — SKIPPED
- Mode: Headless CLI supplement — probe neste harness: 0 ferramentas de navegador nativas expostas, 0 servidores MCP de navegador.
- Browser tool: N/A
- App start: Not needed
- Cobertura das UIs feita por widget tests (`contract_trail_section_test.dart` — presença/ocultação da seção, ordenação newest-first, filtros parametrizados, cursor da próxima página) e pela seção existente do detalhe já exercitada pelos testes de E022/E021.

## Manual Testing — Not Required
- Nenhum `manual-test.md` gerado: todas as SC-031..034 são automatizáveis e automatizadas.
- Attestation: N/A

## QC Evidence Manifest
| Path | SHA-256 |
|------|---------|
| TECHNICAL.md | 0cf02ce6119983d910201943248cb82014d702a655d0cee0e19f3d4484028f92 |
| TODO.md | 73427f8297ab71475786e1a1f724c1eeb19da3fa9ce68e08c68971d15f7352c9 |
| backend/package-lock.json | 763e96a4eaf2f7901743bf425ea909c79283f6fa55b2e7c66563a9227de6bc09 |
| backend/package.json | 8d3245ac66c314385ab1a56b2a16a5480edf4c021318153ec70021a4cad43e5b |
| backend/src/config/database.js | 24df37cf9786b11e59cbf0870a5a0054d00e4f1ba19f0306fdd1edfa4a2a9941 |
| backend/src/routes/contracts.js | 633a103cbf66af56dbd1de7df6da74ce0bf66bd79b9d974cebeb183dda7c60e2 |
| backend/src/routes/contracts.test.js | e102080c9711deaf18c597de846ea240462302925c7c00656602f3b1275fc8de |
| backend/src/server.js | 4b25ff3441caaf51d7ed75467e2c09329d9fcfcf330f26fda293dbb297419000 |
| backend/src/services/history.js | adcda46585910d93ec936fc4cb88fb3962fef04b8dec46bbe6729fceb5846c80 |
| backend/src/services/history.test.js | 91377b98a69a45e09b4a63b3206486765f1b4222507edbeb652a97c82f379e91 |
| backend/test.sh | 2fa9baf941e815a4c7299df5b58c25667c62634d19a9211ea4e008a8a704430a |
| docs/roadmap.md | 6cb57212a70259e4542aebe97a89197dfc8a880984fb836b1992efbae305a75b |
| frontend/lib/screens/contract_detail_screen.dart | 7a3b5ca86c75e6e4c62b56e0dc858ddf87c4ad108895394c9ac5bc62e21d1e1d |
| frontend/lib/screens/contract_detail_screen_trail.dart | 07b0970077ca4b873e8b4223f78b2a3678e7ffdf34548aa02290e7eb370eda01 |
| frontend/lib/services/api_service.dart | a51158258dba68dc16eeb260d127f96eb0b763f3272f4061d48f06151cede470 |
| frontend/test/contract_trail_section_test.dart | 7d024ecdf87a6a596321d6c95a768fcb97d9d96dc41924f69d00375363a95eee |
| frontend/test/maintenance_schedule_section_test.dart | 090135c394ee47a9fef20e360c8b7a1d6307cf4d2f06674bc6c69e1cc81ea341 |
| project-instructions.md | 9260be1dac4ab97f553b523ec37daebe3773f8d0d81acc6d8f98a6cd1a39027f |
| specs/00029-trilha-de-alteracoes-do-contrato/checklists/CHL001-security.md | 13b6052c8f9c5a9b3188b13ef3a7b43446e6c9f7ca24115aed08895661429105 |
| specs/00029-trilha-de-alteracoes-do-contrato/checklists/CHL002-data-integrity.md | 9b7610de4665ad4b077fe5b4326e37c3120bc69b330f1e2a0a894177393f9479 |
| specs/00029-trilha-de-alteracoes-do-contrato/checklists/CHL003-api-quality.md | 07f022c6c7b14040e75cbcd46dffee4751f9334a1fec88f64fa36f9974593811 |
| specs/00029-trilha-de-alteracoes-do-contrato/contracts/openapi.yaml | bd70320408e248502e0c6bd560c23797c3af42521a0bcec782436787831d648d |
| specs/00029-trilha-de-alteracoes-do-contrato/contracts/write-path.md | be4b4505f8b5d0ec7b685dd70c0d334ec922c03d1d00d58768980256e8a0963c |
| specs/00029-trilha-de-alteracoes-do-contrato/data-model.md | f858592578d501b4b9bfa782efd5c7437bf3b58876248f3b4f906cf8e587e24c |
| specs/00029-trilha-de-alteracoes-do-contrato/plan.md | 0e1f5758640210615dcd7b5a1b459b8e774d740043c4581a6ce7ba3403bfa294 |
| specs/00029-trilha-de-alteracoes-do-contrato/research.md | 24dc71a4bed6590b47f91d3bcfc7882d8e8dc80955b553ba7c6355188106a01f |
| specs/00029-trilha-de-alteracoes-do-contrato/spec.md | e1cb097460d523d3ded3f5681026758336156df67bdf2e4aa6738fc474d20901 |
| specs/00029-trilha-de-alteracoes-do-contrato/tasks.md | 968ad5a0b495dce942310258dd8c95d18b8c192752361346fe892f98269dcce6 |
| specs/plan/E027.md | b703eb8ef883b3e5bdbb4e5ba3b523d83e5450c3fd34bf1691eab80286739756 |
| specs/project-plan.md | 9465387944c10abcda6d9fe7b9c091d7e1fc134a80dca0ae3503ecb20c0da01d |

## Tool Recommendations
- Nenhuma dependência nova instalada neste QC. Para conferir a seção Alterações em navegador real, rodar `flutter run -d chrome` localmente; nenhum cenário manual é exigido pela spec.

## Bug Context
| Bug Task | Error Output | Stack Trace | Related Test |
|----------|--------------|-------------|--------------|
| — | nenhuma falha | — | — |

## Bug Tasks Generated
- None. Todas as verificações automatizadas passaram; nenhum achado CRITICAL/ERROR.

# QC Report: App próprio do prestador (00027)

**Date**: 2026-12-01T01:57:00Z  
**Feature Directory**: specs/00027-app-proprio-do-prestador  
**Overall Verdict**: BLOCKED
> Motivo: atestado humano pendente — SC-021/SC-026 exigem Chrome real (`manual-test.md` PENDING).

## QC Scope Baseline
- Baseline Commit: cee395bb43ae8e3aaf057756177ada69404f3dbc
- Mode: Full
- Prior Baseline: N/A
- Changed Files: N/A
- Test Selection: Full suite (`bash backend/test.sh`, `npm test`, `flutter test`, `flutter analyze`, `npm audit`, `node --test --experimental-test-coverage`)
- Scope Safety: primeira execução de QC desta feature, sem `qc-report.md` anterior; plano, spec, tarefas, contratos, checklists e todos os arquivos implementados foram inspecionados.

## Summary
| Check | Status | Details |
|-------|--------|---------|
| Unit / integration | PASSED | `bash backend/test.sh` 280/280; `npm test` 290/290 |
| UI | PASSED | `flutter test` 130/130; `flutter analyze` 0 issues |
| Static analysis | PASSED | `flutter analyze` sem issues; Node carrega todos os módulos nos testes |
| Security audit | PASSED | `npm audit --audit-level=high` 0 vulnerabilidades; guards JWT/domínio/papel e VAPID sem segredo no repo |
| Coverage | PASSED | `services/push.js` 90,35% linhas; `routes/push.js` 90,91%; `notificationRules.js` 95,34%; sem alvo numérico configurado |
| Requirements traceability | PASSED | 12/12 FR e 6/6 SC verificados; 4/4 histórias |
| Project instructions | PASSED | nenhuma violação |
| Checklists | PASSED | 24/24 itens spot-checked (categorias [Security]-relevantes CHK001/002/004/008/021 verificados no código) |
| Browser runtime | BLOCKED | probe sem nenhum runtime de navegador; SC-021/SC-026 em `manual-test.md` com atestado PENDING |

## Test Results — PASSED
- Runner: `bash backend/test.sh` — Total: 280, Passed: 280, Failed: 0.
- Runner: `npm test` (`node --test 'src/**/*.test.js'`) — Total: 290, Passed: 290, Failed: 0.
- Runner: `flutter test` — Total: 130, Passed: 130, Failed: 0.
- Runner: `npm audit --audit-level=high` — 0 vulnerabilities.
- Runner: `flutter analyze` — 0 issues.

## Failure Index
| ID | Category | Severity | File:Line | Description | Bug Task |
|----|----------|----------|-----------|-------------|----------|
| — | — | — | — | nenhuma falha nos testes | — |

## Code Coverage — 90,35% (`services/push.js`) | PASSED
- Threshold: Not configured (sem alvo numérico em `project-instructions.md`)
- Status: PASSED — `node --test --experimental-test-coverage` nos arquivos de teste novos.
- `backend/src/services/push.js` — 90,35% linhas, 87,80% branches, 88,89% funções.
- `backend/src/routes/push.js` — 90,91% linhas, 60,00% branches, 100% funções.
- `backend/src/services/notificationRules.js` — 95,34% linhas, 65,98% branches, 87,88% funções.

## Static Analysis — PASSED
- Tool: `flutter analyze`
- Critical issues: 0, Warnings: 0
- Backend: todos os módulos foram carregados e exercitados pela suíte `node --test`; nenhum erro de sintaxe ou import.

## Security Audit — PASSED
- Tool: `npm audit --audit-level=high`
- Vulnerabilities found: 0
- Revisão manual: `backend/src/routes/push.js` aplica `router.use(authenticateToken)`, `router.use(scopeDomain())` e `requireRole(...)` em todas as rotas; list/remove usam `req.user.id` (CHK004). Par VAPID gerado em runtime e persistido em `platform_settings` — nenhuma chave no repositório (CHK002). `frontend/web/sw.js` exclui `/api` e `/uploads` do cache (CHK021). Nenhum segredo gravado em artefato.

## Project Instructions Compliance — PASSED
- I — alterações em `dev`; `main` intocada: PASS.
- II — suíte verde antes de promoção: PASS (280/280 smoke + 290/290 unit + 130/130 flutter; sem promoção neste ciclo).
- III — `TODO.md` lido e atualizado: PASS.
- IV — saída concisa: PASS.
- No violations.

## Requirements Traceability — 4/4 work items verified, 6/6 SC verified
| ID | Type | Status | Notes |
|----|------|--------|-------|
| US1 | Work Item | PASSED (3/3 criteria) | FR-116/FR-117/FR-125: `manifest.json`, registro em `index.html`, política de cache de `sw.js` — `pwa_shell_test.dart` |
| US2 | Work Item | PASSED (4/4 criteria) | FR-118..FR-121: estados na `NotificationsScreen`, CRUD de inscrições, um push por inscrição, remoção em 404/410 |
| US3 | Work Item | PASSED (3/3 criteria) | FR-122..FR-124: canal `push` com dedup, gate por inscrição, falha de envio isolada |
| US4 | Work Item | PASSED (2/2 criteria) | FR-126/FR-127: lista/remoção de aparelhos e `notificationclick` em `sw.js` |
| SC-021 | Success Criteria | PASSED (automated) / PENDING (device) | manifesto e `standalone` verificados por `pwa_shell_test.dart`; instalação real no Chrome Android em `manual-test.md` |
| SC-022 | Success Criteria | PASSED | teste FR-120 garante exatamente um push por inscrição com `sendFn` injetado |
| SC-023 | Success Criteria | PASSED | teste FR-122 cobre dedup por alerta, etapa e canal em sweeps repetidos |
| SC-024 | Success Criteria | PASSED | teste FR-123: sem inscrição, `in_app`/`email` inalterados e nenhum push |
| SC-025 | Success Criteria | PASSED | teste FR-121: 404/410 remove a inscrição e a atribuição conclui |
| SC-026 | Success Criteria | PASSED (code) / PENDING (device) | política de cache e exclusão de `/api` em `sw.js` por `pwa_shell_test.dart`; carga offline real em `manual-test.md` |

## Traceability Gaps
- None. 12 FR mapeados no plano e nas tarefas; 12 stubs de aceite com testes nomeados e executados.

## Checklist Fulfillment — 24/24 spot-checked
- CHK001 — PASSED — `authenticateToken` + `scopeDomain()` + `requireRole` em todas as rotas de push.
- CHK002 — PASSED — par VAPID em `platform_settings` (gerado em runtime; grep sem chave no repo).
- CHK004 — PASSED — `listSubscriptions(db, req.user.id)` e `removeSubscription(db, req.user.id, ...)`.
- CHK008 — PASSED — nenhum segredo ou token de inscrição em log ou corpo de erro.
- CHK021 — PASSED — `sw.js` nunca armazena `/api` nem `/uploads`.
- Demais 19 itens (CHK003, CHK005..CHK007, CHK009..CHK020, CHK022..CHK024) conferidos contra spec/plan/contrato/código — PASSED.

## Performance — PASSED
- Fan-out por inscrição com timeout de envio de 5 s (plan §Technical Context); sem NFR de latência declarado no spec.

## Accessibility — SKIPPED
- `spec.md` não declara NFR de WCAG, acessibilidade, a11y ou leitor de tela.

## Browser Runtime Validation — BLOCKED
- Mode: Manual fallback — probe ativo sem resultado: sem ferramenta browser nativa, 0 servidores/recursos/templates MCP (`list_mcp_resources` vazio), Playwright/Chromium ausentes (`npx playwright` cancelado por pacote não instalado).
- Browser tool: N/A
- App start: `./run.sh` (para o atestado humano)
- Target: `http://localhost:8080` + Chrome Android
- SC-021 (instalação) e SC-026 (shell offline) não têm cobertura executável neste ambiente; cenários em `manual-test.md` com atestado **PENDING**.

## Manual Testing — Required
- Plano: [manual-test.md](manual-test.md) — 12 cenários (instalação, standalone, offline, ativação, push de atribuição e da régua, notificationclick, aparelhos).
- Attestation: **PENDING** — preenchimento humano; autopilot não gera atestado.

## QC Evidence Manifest
| Path | SHA-256 |
|------|---------|
| AGENTS.md | 4a4337eddc5fa250474ae17540b5758e357e9c92f96d69da2c5dc3d667b2702c |
| README.md | 687297752245037855ed9cf20f9f17347bd6ac239e3154bce6b83bcb36a945d6 |
| TECHNICAL.md | 17987151dc5f5a6e50b75ec50a7aa497beaf205c401f0c7e21d1b64c3043a2f4 |
| TODO.md | fbd2e5187627c642c5d8777a1606b96b6246dacbe8158ae4c5bc2856369d21aa |
| backend/package-lock.json | 3cfab6a72f688ff2035c03f1c059f398f747b7e68d0b21e617bd0ee6b7f60e31 |
| backend/package.json | 788893215e568ef9ae20ed0489147c5b65bdf128850829b7c831605a01842003 |
| backend/src/config/database.js | adc09cd9fb04e8e62ca91128997b79978e08cb163835795eb76564977b381fd1 |
| backend/src/routes/push.js | f0fab8044e7e593601af38566a75cd754bf5380b53891181414e927caea25322 |
| backend/src/routes/push.test.js | ba34775059b1108d2006056c8cf806d466e08ee2eeec31c5555eeb197f463a13 |
| backend/src/routes/tasks.js | 2ee4dc25406e853c8da8898d7df0d4cc2228d216c2bf0c52b7c6339cb8e0fccd |
| backend/src/server.js | f9d10af99eee7e92a0b3b349a74696233f8dd8d7f4c370305b635110bda6cc7f |
| backend/src/services/notificationRules.js | 25fc0370ae082dfafd2d4ec7bf043a4ab3ae647f3aa24faa6b1795f8e76a3fd8 |
| backend/src/services/notificationRules.test.js | bbfee0806414c020a19690dc4116c5e216478d7510edf912f0cbe808835f0269 |
| backend/src/services/push.js | dcf4577b416a2af80610c71419d21e8de28ba4494d77f1bb2e09bfffe168074b |
| backend/src/services/push.test.js | 9ae0b023b32428e7594abc7ae239ea6cc2dc76894cf571a5cdc10eb2bd0cad65 |
| backend/test.sh | 761b4142b3cf140befaa0a5013ce1188c1974d9d647be78021c083f4b81a88ce |
| docs/manual-de-uso/README.md | 9cf9b76f09190d3d623178e7c34d2ac04507826009ff26252733187cd110770b |
| docs/manual-de-uso/admin.md | f5230a3f03d64eb19be11e5274c971090b360fcfdb95ce1c85ff3ea0ac2f453a |
| docs/manual-de-uso/auditor.md | db6a1e32eda7baf10940049ccedb53a045709883e7e4c0a472ec5c41c08200c5 |
| docs/manual-de-uso/gestor.md | 5486d32a4ecc99e31f618b4d39b2997a3c7b011035ea5b190f572ecb79e62c08 |
| docs/manual-de-uso/prestador.md | e1e84482524f8d5693e2496a54363fb060554b4f52ef5fe1475b58e2262601da |
| docs/manual-de-uso/system-admin.md | 919eac999fabd54d3eb0f013c7412dff5bf444ce175e452c4bc65dd2017c0179 |
| docs/manual-de-uso/visitante.md | 627a3717ad52105970fa5b1b67f04dfc87413c13f229446086b47b01b6465610 |
| frontend/lib/main.dart | 4fc1cec64e49f7fcd0541e0e2906cf70826a1ba5913cfa405678b1f5cf9d47d2 |
| frontend/lib/screens/notifications_screen.dart | 561ef6d74d726328018cc592d306b6b11e0d4b775012f105c360808d567e66d2 |
| frontend/lib/services/push_api.dart | fcde38d9b2ec8b0dc2323aaf6302ba962c369cde5e54f64d7bc8d552e68ce639 |
| frontend/lib/services/push_service.dart | ad5bd9db0c8fc85d073b34acf47809d38eeb3831aa7a6f7efd157e660de6f147 |
| frontend/lib/services/push_service_stub.dart | 4d17f71a26f2a7c1338f77653667c49f651ba01fb2416bfb3d3af53a5c77f83c |
| frontend/lib/services/push_service_web.dart | 0c1183d4d6da2134d7379d2daee26ac01fea11d04df0122e893e7dd021d6095c |
| frontend/test/notifications_screen_test.dart | 27a57193cc3df95e1a7c8da8be35af13b81e11f6d029dba236212a7aefd144f7 |
| frontend/test/pwa_shell_test.dart | dec226a010f8a97084a96f62f8b47ece5efe928847a11a0adf51845c7977acd4 |
| frontend/test/roles_nav_test.dart | 9fd6fc8d02715212369f9f0c9b40dc0af5bff17cf5252dcbab52d8d35cf3c3a3 |
| frontend/web/icons/icon-192.png | 181a055d04b88bd16b3ad66d02783623f05fc4ea56ba3ab318fb323a6d9c7a9a |
| frontend/web/icons/icon-512-maskable.png | 21e57ec359b2de16a5320f9e1d3d1581ad38c192616177185e2343afe098ce12 |
| frontend/web/icons/icon-512.png | de2adcce22c485c47d1e2bfbbbaa18fa04885fd9e3b97c6aebbf05527c820eb2 |
| frontend/web/index.html | 76779dea7728ad073ef9639c916f27621be3a06ac65501ec7706ec490a3d402a |
| frontend/web/manifest.json | f0c196606b9b1cd3fbd32c7b1890fcb46f4fdf9921e9d2244cbce7b435180d11 |
| frontend/web/push_bridge.js | cbdfc00cfe9a31b8f5ba0b4fab9a11396dc4c05ab1faaef52e3d269ba6e187db |
| frontend/web/sw.js | 0749f5682762f7a3f7a01e7f48686986cca0a0e1e626cf383f9bf3f5aebfe0d0 |
| project-instructions.md | 9260be1dac4ab97f553b523ec37daebe3773f8d0d81acc6d8f98a6cd1a39027f |
| specs/00027-app-proprio-do-prestador/analysis-report.md | 21ea8d6bcad882c7574cd8a24bf65154c7d2d38db757fb7eb023ab029b0aef5b |
| specs/00027-app-proprio-do-prestador/autopilot-log.md | 6f0d425c41cfa76d15465b2613bff1a65db641827a6794465ca4c18c7d068627 |
| specs/00027-app-proprio-do-prestador/checklists/CHL001-security.md | ee3fe0cf38e51aa1f0b2b4206a1a1f09b21aa22574f3c508f6c730c3fb4b5541 |
| specs/00027-app-proprio-do-prestador/checklists/CHL002-data-integrity.md | 79f03ba41a6798cbbcb51245f6ce73584beb878b42a08760840e01f64122b58d |
| specs/00027-app-proprio-do-prestador/checklists/CHL003-api-quality.md | 720da5c708ae8eb80a79e0087a023716cc53bddfa8d800049e4b7d5a7d5a14f8 |
| specs/00027-app-proprio-do-prestador/contracts/push.yaml | e5b8662aee0a6754900f9ccb5ac58a0c498e13466c9a7284c017c050fa0751d0 |
| specs/00027-app-proprio-do-prestador/manual-test.md | 39d17b4115de783b478772e6be103a0b444ea3e53de299e83342111397d2144c |
| specs/00027-app-proprio-do-prestador/plan.md | 8ac848372f4c7fb7b4f32e8e72d03128ad9602cf523dfde33f2d553791b3a04e |
| specs/00027-app-proprio-do-prestador/research.md | 75f8c9f61aff07d522b609f5eddc6ce4bf64090a5c393ce6c295a8a6505a99a9 |
| specs/00027-app-proprio-do-prestador/spec.md | befffd43665258333d79c2005d9048f065be4e84aa0dce0ffda70f5c0707125d |
| specs/00027-app-proprio-do-prestador/tasks.md | c8d28f557e3903a0ead92aa3056ac0d4fde00d8f34013306782fe5dd515192ac |
| specs/plan/E025.md | 1a976b9683571a8129ffe3d315d228363fd099fcf0e1f1599da06783b687b3c6 |
| specs/project-plan.md | 19d5172c8b57b4898af94bf865ed9778f14e17dd2a24147be72bf9ea27851a1e |

## Tool Recommendations
- Para fechar o atestado: instalar `playwright` + Chromium (`npm i -D playwright && npx playwright install chromium`) e rodar os 12 cenários de `manual-test.md`, ou executá-los no Chrome Android real. Nenhuma dependência nova foi instalada neste QC.

## Bug Context
| Bug Task | Error Output | Stack Trace | Related Test |
|----------|--------------|-------------|--------------|
| — | nenhuma falha | — | — |

## Bug Tasks Generated
- None. Todas as verificações automatizadas passaram; o bloqueio é exclusivamente de atestado humano (SC-021/SC-026).

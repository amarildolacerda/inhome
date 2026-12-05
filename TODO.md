# TODO

Custom project TODOs. Agents read this file at session start.

## Pending

- [X] Épico E025 — App próprio do prestador (Wave 16; spec `00027-app-proprio-do-prestador` com as decisões da Clarify de 2026-11-26; registro original em `specs/plan/E025.md`): PWA instalável — manifest, service worker próprio e tela `Notificações` no rail — com Web Push VAPID próprio (`web-push`, sem FCM): push de atribuição/reatribuição de tarefa e dos avisos da régua de E023, gestão de aparelhos por usuário; sem Android SDK no ambiente, então Android nativo e WebView ficaram fora; substitui a integração com WhatsApp, iOS fora. Implementado e promovido a `main` em 2026-12-01 (merge `735cc1b`); QC PASS em 2026-12-05 após waiver do dono ao atestado manual de SC-021/SC-026 (`manual-test.md`, 301 unit / 335 smoke / 133 flutter).
- [X] Épico E026 — Checklist por tarefa (Wave 17 registrada em 2026-12-04, `specs/plan/E026.md`; R10 do roadmap, sétimo item da pesquisa nov/2026): modelo por finalidade do contrato com itens de evidência (texto ou foto), preenchido na conclusão com obrigatórios bloqueando o envio; clarify 2026-12-04 decidiu modelo por finalidade, sem assinatura no MVP (`PDD-009`) e validade para todas as tarefas do contrato; fecha a lacuna "checklists de conformidade" da avaliação V3. Feature `specs/00028-checklist-por-tarefa`. Implementado em 2026-12-04 (backend + frontend + smoke); QC PASS em 2026-12-05 (301 unit / 335 smoke / 133 flutter / analyze 0 / audit 0).

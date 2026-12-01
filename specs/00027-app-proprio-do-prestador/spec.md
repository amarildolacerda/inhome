---
feature_branch: "00027-app-proprio-do-prestador"
created: "2026-11-26"
input: "Wave 16 — app próprio do prestador (revisão PDD-008; R6 do roadmap)"
spec_type: "product"
spec_maturity: "clarified"
epic_id: "E025"
epic_sources: "PRD:CAP-003,CAP-004"
---

# Feature Specification: App próprio do prestador

**Feature Branch**: `00027-app-proprio-do-prestador`  
**Created**: 2026-11-26  
**Status**: Draft  
**Spec Type**: product  
**Spec Maturity**: clarified  
**Epic ID**: E025  
**Epic Sources**: PRD:CAP-003,CAP-004  
**Product Document**: specs/prd.md

## Problem Statement

O prestador não tem app próprio no celular: usa o navegador ou espera mensagem de terceiros. Sem instalação e sem notificação fora do navegador, tarefa atribuída e aviso de prazo chegam tarde — o canal que a revisão de `PDD-008` substituiu por um app que carrega o app web e recebe as mensagens.

## Scope
### Included

- PWA instalável: manifest com nome, cores, ícones e `display: standalone`; instala na tela inicial do Android e abre em tela cheia.
- Service worker próprio: trata `push`/`notificationclick` e serve o shell em cache sem rede.
- Ativação e cancelamento de notificações no app, com estado visível (ativado, bloqueado, indisponível).
- Web Push com chaves VAPID geradas e persistidas pelo backend, sem serviço externo.
- Push de atribuição e reatribuição de tarefa ao usuário com inscrição ativa.
- Push dos avisos do motor E004 pela régua de E023, canal adicional a aplicativo e e-mail opt-in.
- Inscrições por aparelho: várias por usuário, removíveis uma a uma.

### Excluded

- App Android nativo, WebView, iOS, loja e MDM — sem Android SDK no ambiente (`PDD-008`).
- FCM, Firebase ou conta externa de push — o VAPID próprio substitui.
- Push de chat (E016), comentários e novos anexos.
- WhatsApp e reajuste automático — seguem fora na revisão de `PDD-008`.
- Escrita offline — o cache é de leitura do shell.
- Contador não lido, silêncio por horário e som por tipo — a cadência é da régua de E023.

### Edge Cases & Boundaries

- Permissão negada vira estado "notificações bloqueadas" com orientação, sem laço de retry.
- Navegador sem push desabilita a ação com aviso; o resto do app segue funcionando.
- Usuário sem inscrição segue o fluxo normal, sem push e sem erro.
- Inscrição expirada (404/410) é removida em silêncio; a atribuição conclui normalmente.
- Falha de envio é registrada e não interrompe o fluxo de origem.
- Inscrição pertence ao banco do domínio; push nunca alcança usuário de outro domínio.
- Shell só cacheia após primeira carga bem-sucedida; cancelar um aparelho não afeta os demais.

## User Scenarios & Testing
### User Story 1 - Instalar e abrir como app (Priority: P1)

Como prestador, instalo o site na tela inicial do Android e abro em tela cheia, sem barra de navegador.

**Why this priority**: base do app próprio de `PDD-008`; sem instalação não há onde a notificação chamar atenção.

**Independent Test**: publicar o build, abrir no Android, confirmar prompt e ícone; reabrir em tela cheia.

**Acceptance Scenarios**:

1. **Given** build publicado, **When** o usuário abre a URL no Chrome Android, **Then** o manifesto é válido e o navegador oferece instalar.
2. **Given** app instalado, **When** toca no ícone, **Then** abre em `standalone` com as cores do produto e sem barra de navegador.
3. **Given** shell carregado uma vez, **When** fica sem rede e o usuário abre o app, **Then** a interface carrega do cache e pede login.

### User Story 2 - Ativar notificações e receber tarefa atribuída (Priority: P1)

Como prestador, ativo as notificações no app e recebo um push quando uma tarefa é atribuída a mim, com contrato e tarefa no corpo.

**Why this priority**: substituto direto da mensagem no WhatsApp: a tarefa nova chegou.

**Independent Test**: com inscrição ativa, atribuir tarefa e conferir um push; repetir com permissão negada e sem inscrição.

**Acceptance Scenarios**:

1. **Given** usuário no app, **When** ativa notificações e concede permissão, **Then** a inscrição fica registrada e o estado aparece como ativado.
2. **Given** permissão negada, **When** reabre a seção, **Then** o estado é "bloqueadas" com orientação e sem laço de retry.
3. **Given** prestador com inscrição ativa, **When** o gestor atribui uma tarefa, **Then** ele recebe exatamente um push com contrato e tarefa.
4. **Given** prestador sem inscrição, **When** a tarefa é atribuída, **Then** a atribuição conclui sem erro e sem push.

### User Story 3 - Receber avisos da régua por push (Priority: P1)

Como prestador, recebo no celular os lembretes de prazo e vigência que a régua do domínio já emite, junto com o aviso no aplicativo.

**Why this priority**: fecha o canal de mensagens de `PDD-008` com a régua e o dedup já entregues.

**Independent Test**: com régua e inscrição ativas, disparar a janela de um alerta e conferir um push; a segunda execução não duplica.

**Acceptance Scenarios**:

1. **Given** régua ativa e inscrição ativa, **When** a janela do alerta é emitida, **Then** o usuário recebe um push do lembrete.
2. **Given** a mesma emissão verificada de novo, **When** o motor roda outra vez, **Then** nenhum push adicional sai (dedup por alerta, etapa e canal).
3. **Given** usuário sem opt-in, **When** o aviso é emitido, **Then** in-app e e-mail seguem inalterados e nenhum push sai.

### User Story 4 - Gerenciar aparelhos e abrir no destino (Priority: P2)

Como usuário, vejo meus aparelhos inscritos, removo um perdido e, ao tocar na notificação, o app abre no lugar certo.

**Why this priority**: multiplica o uso real sem condicionar o valor das histórias P1.

**Independent Test**: inscrever dois aparelhos, remover um e confirmar que o outro segue recebendo; tocar na notificação e conferir a abertura.

**Acceptance Scenarios**:

1. **Given** dois aparelhos inscritos, **When** o usuário remove um, **Then** o outro continua recebendo push.
2. **Given** uma notificação recebida, **When** o usuário toca nela, **Then** o app abre focado no destino da notificação.

## Requirements
### Functional Requirements
- **FR-116** [US1]: O sistema DEVE servir manifesto PWA com nome, cores do produto, ícones de 192 e 512 px e `display: standalone`.
- **FR-117** [US1]: O sistema DEVE registrar um service worker próprio que trata `push` e `notificationclick` sem substituir a autenticação.
- **FR-118** [US2]: O app DEVE expor ativação e cancelamento de notificações com estado visível (ativado, bloqueado, indisponível).
- **FR-119** [US2]: O backend DEVE expor a chave pública VAPID e gravar inscrições de push por usuário no banco do próprio domínio.
- **FR-120** [US2]: Atribuição ou reatribuição de tarefa DEVE gerar exatamente um push para cada inscrição ativa do usuário atribuído.
- **FR-121** [US2]: Inscrição rejeitada pelo serviço de push (404/410) DEVE ser removida em silêncio sem falhar o fluxo de origem.
- **FR-122** [US3]: Cada emissão de alerta da régua DEVE gerar push como canal adicional, com dedup por alerta, etapa e canal.
- **FR-123** [US3]: Push DEVE ser opt-in por usuário; sem opt-in, aplicativo e e-mail permanecem inalterados.
- **FR-124** [US3]: Falha no envio de push NÃO DEVE interromper a atribuição ou a emissão do aviso que a originou.
- **FR-125** [US1]: O service worker DEVE servir o shell em cache após primeira carga e nunca armazenar respostas de `/api`.
- **FR-126** [US4]: O sistema DEVE listar as inscrições do usuário por aparelho e permitir remover cada uma individualmente.
- **FR-127** [US4]: Tocar na notificação DEVE abrir o app focado no destino da mensagem, substituindo janelas antigas da mesma origem.

### Key Entities
- **PushSubscription**: endpoint do navegador, chaves `p256dh` e `auth`, dono (usuário do domínio) e data de criação; uma por aparelho.
- **Chave VAPID**: par do aplicativo gerado na primeira utilização e persistido pelo backend.
- **Evento de push**: entrega best-effort ligada a um evento de origem (atribuição ou alerta de etapa); não é fila com garantia.

## Clarifications

### Session 2026-11-26

- Q: Como entregar o app no Android sem Android SDK? -> A: PWA instalável sobre a web app existente (decisão do usuário).
- Q: Como o app recebe mensagens? -> A: Web Push com VAPID próprio (`web-push`), sem FCM nem conta externa (decisão do usuário).
- Q: Quais eventos viram push no MVP? -> A: Atribuições de tarefa e avisos da régua E004/E023; chat E016 fica de fora (decisão do usuário).

## Stress-Test Findings

### Session 2026-11-26

STF-006: [boundary-scale-stress] (HIGH) — Affected: FR-116, FR-117 — "App próprio" poderia exigir app nativo e build Android

Resolução aplicada: usuário escolheu PWA instalável na Clarify de 2026-11-26; Excluded declara Android nativo e lojas fora.

STF-007: [concurrent-trigger-ambiguity] (HIGH) — Affected: FR-120, FR-122 — Atribuição e emissão de alerta simultâneos podem duplicar push

Resolução aplicada: push segue a identidade de evento existente (atribuição por evento de tarefa; alerta deduplicado por alerta, etapa e canal) e o envio é best-effort por inscrição.

STF-008: [constraint-impossibility] (MEDIUM) — Affected: FR-121, FR-124 — Indisponibilidade do serviço de push pode quebrar atribuição ou aviso

Resolução aplicada: FR-121 remove inscrição morta sem erro e FR-124 isola a falha do fluxo de origem.

## Assumptions & Risks
### Assumptions

- Android Chrome é o alvo principal; navegadores com push funcionam sem garantia de teste.
- O usuário instala pela tela inicial, sem loja de aplicativo.
- A web app segue sendo a autoridade: o app é casca com notificação, não canal de escrita novo.
- O backend já notifica atribuições e emite alertas; o push é mais um destino desses eventos.

### Risks

- **Permissão negada em massa** *(likelihood: medium, impact: medium)*: sem permissão não há push; mitigar com estado claro em FR-118.
- **Entrega best-effort** *(likelihood: medium, impact: medium)*: push pode atrasar ou perder; o aviso no aplicativo segue como fonte verdadeira.
- **Shell desatualizado** *(likelihood: low, impact: medium)*: cache pode servir build antigo; versionar o cache por build.
- **Dependência `web-push`** *(likelihood: low, impact: low)*: pacote externo; transporte injetável testado sem rede.

## Implementation Signals
- `NEW-API` — chave pública VAPID e CRUD de inscrições de push.
- `NEW-TABLE` — `push_subscriptions` por domínio, migração aditiva.
- `NEW-UI` — seção de notificações com estados e lista de aparelhos.
- `NEW-SW` — `web/sw.js`, `web/manifest.json` e ícones; registro no `index.html`.
- `DEPENDENCY` — `web-push` (backend, npm).
- `EXTERNAL-SERVICE` — nenhum: entrega via VAPID próprio no serviço de push do navegador.

## Success Criteria
### Measurable Outcomes

SC-021 [US1]: Em 100% dos testes de instalação no Chrome Android, o manifesto é aceito e o app abre em `standalone` com ícone e cores do produto.
SC-022 [US2]: 100% das atribuições a usuário com inscrição ativa e permissão concedida geram exatamente um push.
SC-023 [US3]: 100% das emissões da régua geram um push por alerta, etapa e canal; verificações repetidas não geram push adicional.
SC-024 [US3]: 100% dos usuários sem opt-in não recebem push e mantêm in-app e e-mail inalterados.
SC-025 [US2]: 100% das inscrições rejeitadas são removidas e a atribuição conclui sem erro.
SC-026 [US1]: Após a primeira carga, 100% dos testes offline abrem o shell do cache; 100% dos dados vêm da rede.

## Glossary
| Term | Definition |
|------|------------|
| PWA | Site instalável na tela inicial com manifesto e service worker. |
| VAPID | Par de chaves que autentica o envio de Web Push sem serviço externo. |

## Compliance Check

- **Policy Auditor**: PASS — `project-instructions.md` §I–§IV; sem segredo ou dado pessoal; `PDD-008` respeitada (sem WhatsApp, reajuste ou app nativo).

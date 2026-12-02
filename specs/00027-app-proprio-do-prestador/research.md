# Research: App próprio do prestador

> E025 · 2026-11-26 · Entregar app próprio que carrega o app web e recebe mensagens, sem SDK Android e sem conta externa de push.

## Forma do app

- **Decision**: PWA instalável — `web/manifest.json` com `display: standalone`, service worker próprio em `web/sw.js` e registro a partir do `index.html`; instala na tela inicial do Android e abre em tela cheia.
- **Rationale**: o ambiente de build não tem Android SDK e a web app já é Flutter web servida por nginx; o usuário pediu um app que "carrega o app web", que é exatamente o que um PWA entrega.
- **Rejected**: app Android nativo com WebView ou Flutter Android — exigem Android SDK, toolchain de sistema e pipeline de build novo, fora do que este ambiente suporta hoje.
- **Pitfalls**: o `flutter_service_worker.js` gerado pelo build é no-op e se desregistra; o SW nosso precisa ser o registrador final para o `push` sobreviver.
- **Sources**: ../../TECHNICAL.md, frontend/Dockerfile, build local `frontend/build/web`

## Canal de mensagens

- **Decision**: Web Push com chaves VAPID próprias geradas e persistidas pelo backend; dependência `web-push` 4.0.0 no registry npm.
- **Rationale**: entrega de push no navegador não exige conta nem projeto externo — o serviço de push do próprio navegador (FCM no Android Chrome) entrega usando VAPID; tudo testável com transporte injetado.
- **Rejected**: FCM com conta Google e chaves de servidor — dependência externa não disponível neste ambiente; só in-app — não substitui o WhatsApp como o usuário pediu.
- **Pitfalls**: falha de push não pode falhar o fluxo de origem; endpoints expirados precisam ser removidos (404/410).
- **Sources**: https://web.dev/articles/push-notifications-overview, npm registry (`web-push` 4.0.0)

## Eventos que viram push

- **Decision**: atribuição/reatribuição de tarefa ao prestador e emissões do motor de alertas E004 respeitando a régua de E023, como canal adicional aos existentes (aplicativo e e-mail opt-in).
- **Rationale**: é o conjunto que substitui o "chegou mensagem no WhatsApp" do fluxo real: tarefa nova chegou e aviso de prazo/vigência; a dedup por alerta, etapa e canal de E023 já existe e o push entra como mais um canal.
- **Rejected**: push de chat (E016) — amplia escopo de teste sem estar no pedido; push de tudo indiscriminado — vira ruído e abandono rápido.
- **Pitfalls**: duplicar evento entre canais; enviar para usuário sem opt-in.
- **Sources**: backend/src/services/alerts.js, specs/00025-regua-de-notificacao-configuravel/spec.md

## Integração com o frontend Flutter

- **Decision**: lógica de permissão/subscribe/unsubscribe numa API JS exposta no `index.html` (`window.__inhomePush`) e chamada do Dart via `dart:js_interop`, atrás de uma interface `PushService` com implementação web e fake para teste.
- **Rationale**: `PushManager` e `Notification` não existem em Dart puro; isolar numa interface mantém `flutter test` rodando em VM sem navegador.
- **Rejected**: plugins pub de push (flutter web push) — dependência nova pesada e sem necessidade com uma única função JS; tocar `dart:js_interop` espalhado nas telas — difícil de testar.
- **Pitfalls**: conditional import errado quebra `flutter test`; permissão negada precisa virar estado visível, não exceção.
- **Sources**: frontend/lib/, frontend/test/

## Summary

| Topic | Decision | Rationale |
|-------|----------|-----------|
| Forma do app | PWA instalável (manifest + SW próprio) | sem Android SDK; entrega o "app que carrega o app web" |
| Mensagens | Web Push VAPID próprio via `web-push` | sem conta externa; testável com transporte injetado |
| Eventos | Atribuições + avisos da régua E004/E023 | substitui o WhatsApp no fluxo real, com dedup existente |
| Frontend | `PushService` + JS interop isolado | testável em VM, sem plugin externo |

## Sources Index

| URL | Topic | Fetched |
|-----|-------|---------|
| https://web.dev/articles/push-notifications-overview | Canal de mensagens | referenced 2026-11-26 |
| npm registry `web-push@4.0.0` | Canal de mensagens | consulted 2026-11-26 |
| ../../frontend/Dockerfile | Forma do app | local 2026-11-26 |
| ../../TECHNICAL.md | Forma do app | local 2026-11-26 |

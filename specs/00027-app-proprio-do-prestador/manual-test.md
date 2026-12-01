# Manual Test Plan — App próprio do prestador (00027)

**Generated**: 2026-12-01 (QC — nenhum runtime de navegador disponível no
harness: probe não achou ferramenta browser nativa, nem servidor MCP browser,
nem Playwright/Chromium instalado. SC-021 e SC-026 exigem Chrome real com e
sem rede; a validação abaixo é humana).

## Startup & Readiness

1. `./run.sh` (raiz do repositório) — detecta Docker ou sobe backend + frontend.
2. Backend: `curl -fsS http://localhost:3001/api/v2/health` responde 200.
3. Frontend: `http://localhost:8080` (ou 3000) abre a tela de login.
4. Build de produção do Flutter Web: `cd frontend && flutter build web` e
   servir `build/web` — o manifesto e o service worker só valem no build
   publicado (o dev server do Flutter também os serve).

## Target

- App URL: `http://localhost:8080` (dev) ou a URL publicada no Android.
- Requer: Chrome Android para SC-021/SC-022/SC-023/SC-026; desktop com
  Chrome/Edge para os demais.

## Setup comum dos cenários

1. Entrar como admin, criar um prestador e vinculá-lo a um contrato com ao
   menos 2 tarefas (uma em **A Fazer**).
2. Entrar como o prestador no Chrome Android (ou desktop) na mesma conta.
3. Ter a régua de notificação do domínio ativa (Vencimentos → **Ativar
   régua**) para os cenários de lembrete.

## Scenarios

| Scenario | Result |
|---|---|
| Chrome Android oferece instalar a partir do manifesto (SC-021) | PENDING |
| Ícone abre em `standalone`, sem barra de navegador, com cores do produto (SC-021) | PENDING |
| Primeira carga OK → modo avião → app reabre do cache e pede login (SC-026) | PENDING |
| `/api` nunca é servido do cache: dados offline vêm da rede e falham sem conexão (SC-026) | PENDING |
| **Notificações** → **Ativar notificações** → **Permitir** → estado **Notificações ativadas.** (FR-118) | PENDING |
| Gestor atribui tarefa → exatamente um push no aparelho com contrato e tarefa (SC-022) | PENDING |
| Prestador sem inscrição: atribuição conclui sem erro e sem push (FR-120/SC-024) | PENDING |
| Permissão negada → estado **Notificações bloqueadas.** com orientação, sem retry (FR-118) | PENDING |
| Lembrete da régua → push no aparelho; segunda execução não duplica (SC-023) | PENDING |
| Tocar na notificação abre o app focado no destino da mensagem (FR-127) | PENDING |
| **Aparelhos inscritos**: remover um aparelho, o outro continua recebendo (US4) | PENDING |
| **Cancelar notificações** → estado **Notificações não ativadas.** e aparelho sai da lista (FR-118) | PENDING |

## MANUAL VERIFICATION NEEDED

- SC-021 (instalação no Chrome Android) e SC-026 (shell offline) não têm
  cobertura equivalente automatizável neste ambiente (Step 5/6 do QC).
- O bloco de atestação abaixo é exclusivamente humano. Autopilot nunca
  preenche `Status: ATTESTED`.

## Cleanup

1. Desativar notificações no aparelho de teste.
2. Encerrar o stack (`docker compose down` se usado) quando concluir.

## Attestation

- Status: PENDING
- Verifier:
- Verified At (UTC):
- Evidence:

## Scenario Results

| Scenario | Result |
|---|---|
| Chrome Android oferece instalar a partir do manifesto (SC-021) | PENDING |
| Ícone abre em `standalone`, sem barra de navegador (SC-021) | PENDING |
| Shell offline após primeira carga; login aparece (SC-026) | PENDING |
| `/api` fora do cache em modo avião (SC-026) | PENDING |
| Ativação de notificações mostra estado ativado (FR-118) | PENDING |
| Atribuição gera exatamente um push (SC-022) | PENDING |
| Sem inscrição: atribuição sem erro e sem push (FR-120/SC-024) | PENDING |
| Permissão negada vira estado bloqueadas sem retry (FR-118) | PENDING |
| Lembrete da régua por push, sem duplicação (SC-023) | PENDING |
| notificationclick abre no destino (FR-127) | PENDING |
| Remover aparelho preserva os demais (US4) | PENDING |
| Cancelar notificações limpa o aparelho (FR-118) | PENDING |

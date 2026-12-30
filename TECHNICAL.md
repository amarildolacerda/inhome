# Documentação Técnica — Project Manager

## Status do estado atual

- Repositório em desenvolvimento na branch `dev`; produção em `main`.
- Promoção `dev` → `main` em 2026-12-01 (merge `735cc1b`): Waves 11–16 — `E020`–`E025` (specs `00022`–`00027`) — com o fix de dependências `ws`/`engine.io` (`npm audit --audit-level=high` em 0); `APP_VERSION` 0.1.0.
- Promoção `dev` → `main` em 2026-12-29: Waves 17–19 — `E026`–`E028` (specs `00028`–`00030`), com `APP_VERSION` 0.2.0; unitários 311/311, smoke 335/335, Flutter 137/137, análise 0 problemas e `npm audit --audit-level=high` sem vulnerabilidade high.
- Última feature implementada: `E028` — edição sem pagamento e abatimento de parcelas (saldo líquido, evento append-only e alertas resolvidos), implementada em 2026-12-29; navegação do detalhe do contrato organizada em abas.
- Situação: `E015`–`E027` concluídos e validados — E023 fechada em 2026-12-01 como entregue (gap do R8 registrado no roadmap); E025 e E026 com QC PASS em 2026-12-05; E027 com QC PASS em 2026-12-29.

## Arquitetura

```
project-manager/
├── backend/          # API RESTful (Node.js 22+)
├── frontend/         # Interface web (Flutter Web)
├── scripts/          # Scripts de validação SDD Pilot
├── specs/            # Artefatos de especificação
├── docs/             # Documentação institucional
├── data/             # Bancos SQLite por domínio e plataforma
├── uploads/          # Anexos em disco
└── TECHNICAL.md      # Documento técnico do projeto
```

## Stack Tecnológica

| Camada | Tecnologia |
|--------|-----------|
| Frontend | Flutter Web (Dart 3) |
| Backend | Node.js 22+ (Express) |
| Banco de dados | SQLite por domínio (`data/domains/<id>.db`) + `data/platform.db` |
| Real-time | Socket.io |
| Autenticação | JWT (`jsonwebtoken`) com `bcryptjs` |
| Uploads | arquivos em disco em `backend/uploads/` |

## API REST

### Endpoints principais

#### Autenticação e domínio
- `POST /api/v2/auth/login` — autenticação com domínio habilitado
- `POST /api/v2/domains/enable` — habilita um domínio novo
- `GET /api/v2/auth/me` — usuário autenticado

#### Contratos
- `GET /api/v2/contracts` — listar contratos do domínio/escopo
- `GET /api/v2/contracts/:id` — detalhes do contrato
- `POST /api/v2/contracts` — criar contrato
- `PUT /api/v2/contracts/:id` — atualizar contrato
- `DELETE /api/v2/contracts/:id` — remover contrato

Regras do E017:
- `perpetual` é um campo aditivo no contrato.
- `forecast_date` pode permanecer vazia quando `perpetual` for `true`.
- O valor `perpetual` é exportado no payload do dashboard e não dispara `a_vencer` / `incompleto`.

#### Documentos do contrato (E019)

- `GET /api/v2/contracts/:id/documents` — anexos do contrato com origem (`task`/`chat`/`payment`), categoria, análise e alertas; aceita `?category=` e `?source=`.
- `PATCH /api/v2/contracts/:id/documents/:attachmentId` — altera a categoria do anexo existente; 400 para categoria desconhecida.
- `POST /api/v2/contracts/:id/documents/:attachmentId/review` — marca como conferido com autor e data; idempotente.

Somente `admin` e `gestor` do domínio. Nenhuma tabela nova: `attachments` ganha `reviewed_by`/`reviewed_at` por rebuild guardado que preserva ids, categorias, `message_id` e `payment_id`.

#### Importação de acervo (E020)

- `GET /api/v2/contracts/import/template` — CSV versionado com as sete colunas aceitas (`name`, `start_date`, `forecast_date`, `object`, `purpose`, `provider`, `perpetual`).
- `POST /api/v2/contracts/import/preview` — recebe `fileName`, `dataBase64` e `mapping`; com `detectHeaders: true` devolve só os cabeçalhos. Caso contrário classifica cada linha e devolve `total`, `valid`, `invalid` e `errors` por campo. Não grava nada.
- `POST /api/v2/contracts/import/confirm` — revalida o mesmo payload, grava as linhas válidas em uma transação e anexa os PDFs recebidos em `pdfs[]` (`name` + `dataBase64`). Devolve `created`, `skipped`, `attached` e `skippedPdfs`.

Somente `admin` e `gestor` do domínio, com `authenticateToken → scopeDomain → requireRole` antes de ler o payload. CSV e XLSX são lidos por parser embutido (`zlib`), sem dependência nova. Limites: 500 linhas e 4 MB por planilha, 2 MB por PDF. `attachments.contract_id` entra por rebuild guardado; a transação remove do disco os PDFs escritos se o banco reverter.

#### Dossiê documental do prestador (E021)

- `GET /api/v2/providers/:id/dossier` — trabalhadores, documentos e conformidade; aceita `?purposeId=`. Prestador só lê o próprio registro.
- `POST /api/v2/providers/:id/workers` — cadastra trabalhador com `name` e `role`; `PATCH /api/v2/providers/:id/workers/:workerId` alterna `active`.
- `POST /api/v2/providers/:id/documents` — anexa ASO, NR-10, NR-35, certidão ou outro com `type`, `number`, `validUntil`, `fileName` e `dataBase64`; `workerId` opcional (ausente = documento do prestador).
- `PATCH /api/v2/providers/:id/documents/:docId` — altera `number`/`validUntil` e registra conferência com autor e data via `review: {}`; `DELETE` remove o documento e seus alertas.
- `GET|POST /api/v2/providers/requirements` e `DELETE /api/v2/providers/requirements/:reqId` — checklist por finalidade, com `type` e `appliesTo` (`provider` ou `worker`). Item sem `purposeId` é global.

Escrita restrita a `admin` e `gestor`; leitura também para `prestador` no próprio dossiê. Vínculo (`POST /api/v2/contracts/:id/providers`) e atribuição/reatribuição (`POST /api/v2/contracts/:id/tasks`, `PUT /api/v2/tasks/:id`) avaliam o checklist antes de gravar e respondem 400 com `code=PROVIDER_DOCUMENTS_MISSING` e `missing[]` quando falta documento vigente e conferido. Documento que vence depois não desfaz vínculo, tarefa ou histórico. A varredura de E004 publica alertas `provider_document` em `extracted_alerts` e os remove na regularização ou no fim do vínculo.

#### Régua de notificação configurável (E023 — concluída)

- `GET /api/v2/alerts/rules` — réguas ativas e etapas do domínio.
- `PUT /api/v2/alerts/rules/:eventType` — cria ou ajusta régua com até cinco lembretes e intervalo em dias.
- `PATCH /api/v2/alerts/rules/:eventType` — ativa ou desativa sem apagar eventos.
- `GET /api/v2/alerts/panel` — painel acrescido de `rules` e `reminders`.

Duas tabelas por domínio (`notification_rules`, `notification_rule_steps`) e colunas aditivas em `alert_events`, com `alert_event_channels` para a trilha por canal. As etapas derivam das janelas ativas de E004, da menor para a maior, respeitando o intervalo; a configuração é lida uma vez por varredura. Cada lembrete tem identidade estável por `(alerta, evento, etapa, canal)`, com `UNIQUE` antes do envio. Entrega só por aviso no aplicativo (`emitDomainEvent`) e e-mail opt-in de E010 (`notify`); falha de SMTP marca `failed` sem derrubar o aviso interno. Escrita restrita a admin e gestor. WhatsApp segue fora, condicionado a `PDD-008`.

#### Desempenho do prestador (E024 — concluída)

- `GET /api/v2/providers/performance` — nota, componentes e ocorrências por prestador no período.

A nota é calculada sob demanda, sem tabela nova: agrega o vínculo de E002, conclusões e reaberturas de E003, decisões e manutenções de E012 e indicadores de atraso de E017, no domínio corrente. Cada ocorrência carrega `type`, `date`, `taskId` e `reason` opcional, com origem em `task_history`. Leitura restrita a admin e gestor; prestador não acessa a nota nesta épica. SLA configurável, avaliação manual e app mobile seguem fora (`PDD-008`).

#### Agenda de manutenção preventiva (E022 — concluída)

- `GET /api/v2/contracts/:id/maintenance-schedules` — regras e ocorrências geradas do contrato.
- `POST /api/v2/contracts/:id/maintenance-schedules` — cria regra com `title`, `intervalDays` (1–365), `startDate`, `assigneeId` opcional e `leadDays` (0–90).
- `PATCH /api/v2/contracts/:id/maintenance-schedules/:ruleId` — edita ou inativa a regra, registrando autor e data.
- `POST /api/v2/maintenance/sweep` — acionamento manual da varredura, com contadores de criadas e ignoradas.

Duas tabelas por domínio (`maintenance_rules`, `maintenance_occurrences`) com chave estável `UNIQUE(rule_id, due_date)`. A grade é fixa, ancorada em `startDate`; datas passadas e além de 90 dias são ignoradas. Cada ocorrência gera uma tarefa de E003 (`A Fazer`) e um alerta `maintenance_schedule` em `extracted_alerts`, deduplicado por contrato, origem e janela. As janelas efetivas são as do domínio acrescidas de `leadDays`. Geração e sincronização de alertas rodam na mesma transação por domínio, no worker boot/hora e no acionamento manual. Editar ou inativar a regra não apaga tarefas, ocorrências nem histórico.

#### App próprio do prestador (E025 — implementado em 2026-11-26)

- `GET /api/v2/push/public-key` — chave pública VAPID do aplicativo, gerada e persistida na primeira leitura.
- `GET /api/v2/push/subscriptions` — aparelhos inscritos do usuário da sessão.
- `POST /api/v2/push/subscriptions` — grava a inscrição (`endpoint` https, `keys.p256dh` e `keys.auth`); payload inválido responde 400 com `code` estável antes de qualquer escrita.
- `DELETE /api/v2/push/subscriptions/:id` — remove um aparelho do dono; alheio ou inexistente responde 404 com `PUSH_SUBSCRIPTION_NOT_FOUND`.

Todas as rotas exigem JWT, escopo do domínio da sessão e papel admin, gestor ou prestador (mesma matriz da tela). PWA instalável sobre a web app: `frontend/web/manifest.json` com ícones de 192/512 px, `frontend/web/sw.js` (shell em cache `app-shell-v1`, nunca armazena `/api` nem `/uploads`, `notificationclick` abre o destino em janela same-origin) e registro travado em `frontend/web/index.html`. A tela `Notificações` no rail (admin, gestor, prestador) ativa e cancela notificações com estado visível e lista os aparelhos do usuário.

Nova tabela por domínio `push_subscriptions` (endpoint único, índice em `user_id`); o par VAPID fica em `platform_settings` no banco da plataforma; `alert_event_channels` ganhou o canal `push` no CHECK, com as linhas preservadas. Atribuição e reatribuição de tarefa (`notifyAssignment` em `routes/tasks.js`) e a régua de E023 disparam o envio best-effort via `web-push` com `sendFn` injetável e timeout de 5 s; inscrição morta (404/410) é removida em silêncio e falha de envio não interrompe o fluxo de origem. Sem inscrição ativa o canal fica `skipped` e in-app/e-mail não mudam. Android nativo, FCM e WebView ficaram fora na Clarify de 2026-11-26 (`PDD-008`).

#### Checklist por tarefa (E026 — implementado em 2026-12-04)

- `GET /api/v2/purposes/:purposeId/checklist` — modelo da finalidade (`null` quando nunca criado).
- `PUT /api/v2/purposes/:purposeId/checklist` — substitui o modelo inteiro com itens (`label` de 1–200, `kind` `text`|`photo`, `required`, `position`); payload inválido responde 400 `CHECKLIST_MODEL_INVALID` sem gravação parcial.
- `PATCH /api/v2/purposes/:purposeId/checklist/status` — ativa/desativa com `{active: boolean}` sem apagar itens nem respostas; modelo inexistente responde 404 `CHECKLIST_MODEL_NOT_FOUND`.
- `GET /api/v2/tasks/:id/checklist` — itens vigentes + última rodada de respostas; admin/gestor veem tudo, prestador só a própria tarefa (alheia 404).

Rotas em `routes/checklist.js`, montadas em `/api/v2/purposes` e `/api/v2/tasks`; definição exige admin ou gestor. O envio para Revisão (`PATCH /tasks/:id/status` com o campo opcional `checklist`) valida e grava a rodada na mesma transação da mudança de status: obrigatório ausente responde 400 `CHECKLIST_RESPONSES_MISSING` com a lista `missing` e o status não muda, item fora do modelo vigente `CHECKLIST_ITEM_UNKNOWN`, texto acima de 4000 `CHECKLIST_RESPONSE_INVALID` e foto fora do padrão de E003 recusa a transição inteira. Qualquer caminho de conclusão (PATCH, `complete`, `approve`) confere a rodada registrada e responde 400 `CHECKLIST_ROUND_REQUIRED`; a tarefa já em Revisão na ativação do modelo conclui sem exigência (isenção por `review_entered_at < activated_at`). Sair de Revisão (rejeição, reabertura, manutenção) limpa o carimbo de entrada. Contrato sem finalidade ou sem modelo ativo segue o fluxo de E003 sem exigência nova.

Tabelas por domínio `checklist_models`, `checklist_items` (ao substituir o modelo, os itens antigos viram `active = 0` em vez de DELETE — as respostas gravadas sobrevivem a edição ou remoção de item) e `checklist_responses` (`UNIQUE(task_id, item_id)`; reenvio substitui a rodada); `tasks` ganhou a coluna `review_entered_at`. Frontend: `ChecklistRoundDialog` coleta a rodada antes do envio para Revisão, `TaskChecklistSection` exibe as respostas no detalhe da tarefa e `FinalidadeChecklistEditor` (ícone de checklist na lista de finalidades) define o modelo por finalidade.

#### Trilha de alterações do contrato (E027 — implementado em 2026-12-29)

- `GET /api/v2/contracts/:id/trail` — entradas newest-first com `field_label` PT e `old_value` → `new_value`; query opcional `field`, `author`, `cursor` (`created_at|id`) e `limit` (1–200, padrão 50) → `{entries, next_cursor, limit}`. Só admin/gestor: demais papéis recebem 403 `{error:'Forbidden'}` idêntico com ou sem contrato, sem token 401, contrato ausente 404; query inválida responde 400 com code estável `TRAIL_FIELD_INVALID`/`TRAIL_AUTHOR_INVALID`/`TRAIL_CURSOR_INVALID`/`TRAIL_LIMIT_INVALID`.

Gravação na mesma transação das rotas de contrato (`routes/contracts.js` + `services/history.js`): criação gera a entrada única `criação` com o resumo dos campos preenchidos; UPDATE, prorrogação e encerramento gravam o diff por coluna mutável — `updated_at` e o status derivado `atrasado` nunca viram evento e envio idêntico grava 0 entradas; vínculo/desvinculo de prestador escreve `prestadores` (nome ↔ `—`) só pela rota de vínculo; `DELETE` do contrato remove a trilha junto (cascata manual, `foreign_keys` OFF — LGPD). Toda leitura emite o evento `contract_trail_read` (ator, contrato, timestamp) antes do guard de papel; a loja de auditoria de acesso segue fora do escopo (E010/E011). Tabela `contract_history` append-only em `config/database.js` (`CREATE TABLE/INDEX IF NOT EXISTS`, sem backfill — contratos existentes registram da primeira edição posterior), leitura keyset `(created_at, id)` estável sob append. Frontend: `_TrailSection` em `contract_detail_screen_trail.dart` — seção "Alterações" no detalhe com filtros de campo/autor, timeline `autor · data` e "Carregar mais".

#### Tarefas
- `GET /api/v2/tasks` — listar tarefas
- `GET /api/v2/tasks/:id` — detalhe da tarefa
- `POST /api/v2/contracts/:id/tasks` — criar tarefa vinculada ao contrato
- `PATCH /api/v2/tasks/:id/status` — avançar no fluxo de status
- `POST /api/v2/tasks/:id/complete` — concluir tarefa com texto de evidência

#### Dashboard
- `GET /api/v2/dashboard/stats` — métricas do domínio, escopo por papel e contratos

Campos relevantes do contrato no payload:
- `perpetual`
- `tasks_total`
- `tasks_done`
- `tasks_overdue`
- `a_vencer`
- `effective_status`

#### Alertas e vencimentos
- `GET /api/v2/alerts/sweep` — varredura de vencimentos
- `GET /api/v2/alerts/panel` — painel agrupado por janelas
- `GET /api/v2/alerts/windows` — janelas do domínio
- `PUT /api/v2/alerts/windows` — atualização das janelas

### Headers de autenticação

Todas as rotas protegidas exigem:

```
Authorization: <token>
```

### Estrutura de resposta

```json
{
  "data": { ... },
  "error": null
}
```

## Modelos de dados

### Contrato
```json
{
  "id": 1,
  "name": "Contrato X",
  "start_date": "2026-10-01",
  "forecast_date": "",
  "perpetual": true,
  "status": "vigente",
  "effective_status": "vigente",
  "tasks_total": 2,
  "tasks_done": 1,
  "tasks_overdue": 1,
  "a_vencer": false
}
```

### Tarefa
```json
{
  "id": 1,
  "contract_id": 1,
  "title": "Entrega principal",
  "status": "A Fazer",
  "priority": "high",
  "assignee_id": 3,
  "due_date": "2026-11-12"
}
```

## Regras de negócio relevantes

- Contratos perpétuos não entram em `a_vencer` nem em `incompleto`.
- O card do dashboard usa texto explícito (`Perpétuo`) em vez de falso "Incompleto".
- Tarefas vencidas continuam sendo contadas para `tasks_overdue`, mesmo quando o contrato é perpétuo.
- O dashboard pega contagens por contrato diretamente de `tasks`, sem criar nova superfície de API.

## Setup

### Rápido (recomendado)

```bash
./run.sh            # detecta Docker e sobe backend (:3001) + frontend (:80)
./run.sh --local    # sem Docker: npm ci, flutter pub get/build, backend + proxy em :8080
./run.sh --status   # saúde dos serviços
./run.sh --down     # para tudo
```

O script cria `backend/.env` (JWT_SECRET gerado) quando ausente e só reinstala dependências quando `package-lock.json`/`pubspec.*` mudam.

### Pré-requisitos

- Node.js 22+
- Flutter SDK 3.x
- SQLite local por domínio

### Backend

```bash
cd backend
npm install
npm run dev
```

### Frontend

```bash
cd frontend
flutter pub get
flutter run -d chrome
```

### Variáveis de ambiente

| Variável | Descrição | Padrão |
|----------|-----------|--------|
| `PORT` | Porta do backend | `3001` |
| `JWT_SECRET` | Segredo dos tokens | — |
| `DATA_DIR` | Diretório de dados do projeto | `./data` |
| `APP_VERSION` | Versão da aplicação | `0.2.0` |

## Desenvolvimento

### Comandos úteis

```bash
# Backend
cd backend && node --test src/routes/dashboard.test.js
cd backend && npm test

# Frontend
cd frontend && flutter analyze
cd frontend && flutter test
```

### Estrutura do backend

```
backend/src/
├── config/
│   └── database.js      # DDL + migração por domínio
├── middleware/
│   └── auth.js          # JWT + autorização
├── models/
│   ├── Contract.js      # lógica de status e overdue
│   ├── Task.js          # fluxo de tarefas / histórico
│   └── User.js          # usuários do domínio
├── routes/
│   ├── auth.js          # auth + domínio
│   ├── contracts.js     # CRUD de contratos
│   ├── tasks.js         # CRUD de tarefas
│   ├── dashboard.js     # métricas do painel
│   └── alerts.js        # alertas e janelas
└── server.js            # entry point
```

### Estrutura do frontend

```
frontend/lib/
├── models/
│   ├── contract.dart
│   └── task.dart
├── screens/
│   ├── dashboard_screen.dart
│   ├── contracts_screen.dart
│   └── tasks_screen.dart
├── services/
│   └── api_service.dart
└── main.dart
```

## Git workflow

- **Branch `dev`**: desenvolvimento
- **Branch `main`**: produção
- Nenhuma promoção para `main` sem testes e aprovação explícita

## Atualização de documentação

- `TECHNICAL.md`: revisado para refletir o stack real e a feature E017 em desenvolvimento.
- `TECHNICAL.md`: status atualizado para `E015` em progresso em 2026-11-17, após refinamento do plano.
- `TECHNICAL.md`: status atualizado para `E016` em progresso em 2026-11-21, após refinamento do plano.
- `TECHNICAL.md`: status atualizado para `E016` concluído em 2026-11-21, após as suítes verdes e o QC.
- `TECHNICAL.md`: status atualizado para `E019` concluído em 2026-11-23, após as suítes verdes e o QC; endpoints documental adicionados.
- `TECHNICAL.md`: status atualizado para `E022` em progresso em 2026-11-24, após o plano validado; endpoints de agenda documentados.
- `TECHNICAL.md`: status atualizado para `E022` concluído e `E023` em progresso em 2026-11-24, após o plano da régua validado; endpoints da régua documentados.
- `TECHNICAL.md`: status de `E023` reaberto no plano em 2026-11-25; implementação e QC mantidos.
- `TECHNICAL.md`: `E023` fechada em 2026-12-01 como entregue (QC PASS 2026-11-26 na spec `00025`); gap do R8 — canal configurável por etapa, tipos de evento além de `vigência` e régua por perfil — registrado no `docs/roadmap.md` como item futuro, fora do MVP.
- `TECHNICAL.md`: Wave 15 concluída em 2026-11-25 para E024, com endpoint de desempenho do prestador documentado e QC PASS.
- `TECHNICAL.md`: E025 registrado em 2026-11-26 durante a implementação, com as rotas de push, o shell PWA e a tela Notificações documentados.
- `TECHNICAL.md`: promoção `dev` → `main` registrada em 2026-12-01 (merge `735cc1b`, Waves 11–16) e `APP_VERSION` 0.1.0; QC de E025 segue aguardando atestado manual.
- `TECHNICAL.md`: E026 registrado em 2026-12-04 durante a implementação, com as rotas de checklist, o carimbo de entrada em Revisão e os componentes do frontend documentados.
- `TECHNICAL.md`: E025 fechado com QC PASS em 2026-12-05 — waiver do dono ao atestado manual de SC-021/SC-026, QC de 00027 re-executado e `.qc-passed` validado; Progress 26/26.
- `TECHNICAL.md`: E027 registrado em 2026-12-29 durante a implementação, com o endpoint de trilha, a gravação na transação das rotas e a seção Alterações do frontend documentados; QC PASS no mesmo dia (Progress 27/27).
- `TECHNICAL.md`: E028 e a navegação por abas do detalhe do contrato registrados na promoção de 2026-12-29; `APP_VERSION` atualizado para 0.2.0 após unitários 311/311, smoke 335/335, Flutter 137/137, análise 0 problemas e audit sem achado high.
- `README.md`: atualizado com o comportamento de contratos perpétuos e do painel.

---

**Voltar ao [README](./README.md)**

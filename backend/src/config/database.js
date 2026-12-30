'use strict';

const fs = require('fs');
const path = require('path');
const { code, sqlCodes, sqlLegacyCase } = require('./enums');

// ---------------------------------------------------------------------------
// sql.js driver factory (AD-001)
// better-sqlite3 native build failed in this environment, so sql.js (WASM) is
// the driver for both the platform database and every per-domain database.
// Data layout (AD-002, FR-024): data/platform.db + data/domains/<id>.db.
// ---------------------------------------------------------------------------

let SQL = null;

function dataDir() {
  return process.env.DATA_DIR || path.resolve(__dirname, '..', '..', '..', 'data');
}

async function initSqlDriver() {
  if (SQL) return SQL;
  const initSqlJs = require('sql.js');
  const distDir = path.dirname(require.resolve('sql.js'));
  SQL = await initSqlJs({ locateFile: (file) => path.join(distDir, file) });
  return SQL;
}

function assertDriver() {
  if (!SQL) {
    throw new Error('initSqlDriver() must complete before any database access');
  }
}

// Thin wrapper around a sql.js Database: prepared reads, persist-on-write.
class Sqlite {
  constructor(db, filePath, kind) {
    this.db = db;
    this.filePath = filePath;
    this.kind = kind;
    this._inTx = false;
  }

  all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      if (params.length) stmt.bind(normalize(params));
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  get(sql, params = []) {
    return this.all(sql, params)[0] ?? null;
  }

  run(sql, params = []) {
    if (params.length) this.db.run(sql, normalize(params));
    else this.db.run(sql);
    // sql.js export() zera getRowsModified(): capturar antes do persist().
    const changes = this.db.getRowsModified();
    if (!this._inTx) this.persist();
    return { changes };
  }

  // Single persist for bulk writes (used by perf seeding, FR-026).
  runBatch(items) {
    for (const item of items) {
      if (item.params && item.params.length) this.db.run(item.sql, normalize(item.params));
      else this.db.run(item.sql);
    }
    const changes = this.db.getRowsModified();
    if (!this._inTx) this.persist();
    return { changes };
  }

  // FR-009/FR-010 (and FR-008 refinement): all-or-nothing writes. Statements
  // inside the callback skip persist(); the result reaches disk once, on
  // COMMIT. An error rolls everything back — no half-materialized workflow,
  // no orphan suggestion row — and the callback's error propagates.
  transaction(fn) {
    if (this._inTx) return fn(this); // nested call joins the open transaction
    this.db.run('BEGIN');
    this._inTx = true;
    try {
      const out = fn(this);
      this.db.run('COMMIT');
      this._inTx = false;
      this.persist();
      return out;
    } catch (err) {
      try {
        this.db.run('ROLLBACK');
      } catch {
        // ROLLBACK can only fail if the transaction was already gone
      }
      this._inTx = false;
      this.persist();
      throw err;
    }
  }

  persist() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, Buffer.from(this.db.export()));
  }
}

function normalize(params) {
  return params.map((value) => (value === undefined ? null : value));
}

const PLATFORM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS domains (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
    alert_windows TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS system_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'system_admin',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  // 00027 (E025, AD-003): chaveiro do aplicativo. O par VAPID nasce na
  // primeira leitura e fica aqui — sobrevive a reinício, sem segredo no repo
  // nem em .env. CREATE IF NOT EXISTS cobre bancos de plataforma já abertos.
  `CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
];

// E011 (FR-005): single source for the users DDL — used by fresh domain
// creation (DOMAIN_SCHEMA) and by the legacy role-CHECK rebuild in
// migrateSchema: SQLite cannot ALTER a CHECK constraint, so domains created
// before the auditor role rebuild the table in place, same rows and ids.
const USERS_DDL = `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    username TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','gestor','prestador','auditor','visitante')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// 00016 (FR-044/045/050, AD-001/002/007): convites com estado derivado,
// ledger de e-mails consumidos e histórico de acesso append-only. DDL em
// inglês, mesmo padrão das demais tabelas de domínio; token é credencial
// (UNIQUE) e nunca é gravado em log.
const INVITES_DDL = `CREATE TABLE IF NOT EXISTS invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    issued_by INTEGER NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    revoked_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
  )`;

const INVITE_EMAILS_DDL = `CREATE TABLE IF NOT EXISTS invite_emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invite_id INTEGER NOT NULL REFERENCES invites(id),
    email TEXT NOT NULL,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (invite_id, email)
  )`;

const ACCESS_HISTORY_DDL = `CREATE TABLE IF NOT EXISTS access_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL CHECK (event IN ('emission','registration','reevaluation','suspension')),
    invite_id INTEGER NOT NULL REFERENCES invites(id),
    user_id INTEGER REFERENCES users(id),
    author_id INTEGER NOT NULL REFERENCES users(id),
    from_role TEXT,
    to_role TEXT,
    active_before INTEGER CHECK (active_before IN (0,1)),
    active_after INTEGER CHECK (active_after IN (0,1)),
    cause TEXT CHECK (cause IN ('revoked','expired')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// Fase 3 da convenção de nomenclatura (2026-10-12): os 6 enums de dado são
// INTEGER no banco (código estável base 1, fonte única em config/enums.js) e a
// API segue expondo texto PT. Cada DDL abaixo é single source — usado pelo
// CREATE TABLE fresh E pelo rebuild de migração preguiçosa (enumRebuild), do
// mesmo jeito que USERS_DDL amarra o rebuild do role CHECK (E011).
const CONTRACTS_DDL = `CREATE TABLE IF NOT EXISTS contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    object TEXT,
    purpose_id INTEGER REFERENCES purposes(id),
    start_date TEXT NOT NULL,
    forecast_date TEXT NOT NULL,
    perpetual INTEGER NOT NULL DEFAULT 0,
    status INTEGER NOT NULL DEFAULT ${code('contracts.status', 'vigente')} CHECK (status IN ${sqlCodes('contracts.status', 'vigente', 'encerrado')}),
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// 00029 (E027/FR-139): trilha de alterações do contrato — append-only, sem
// backfill e sem ALTER. `field` carrega a coluna mutável, `criação` ou
// `prestadores`; a cascata da exclusão é manual (foreign_keys OFF, AD-005).
const CONTRACT_HISTORY_DDL = `CREATE TABLE IF NOT EXISTS contract_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    field TEXT NOT NULL,
    prev_value TEXT,
    new_value TEXT,
    author_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const TASKS_DDL = `CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    title TEXT NOT NULL,
    description TEXT,
    status INTEGER NOT NULL DEFAULT ${code('tasks.status', 'A Fazer')} CHECK (status IN ${sqlCodes('tasks.status', 'A Fazer', 'Em Progresso', 'Revisão', 'Concluída')}),
    priority TEXT NOT NULL DEFAULT 'medium',
    assignee_id INTEGER REFERENCES users(id),
    due_date TEXT,
    completed_text TEXT,
    completed_at TEXT,
    completed_by INTEGER,
    workflow_version_id INTEGER REFERENCES workflow_versions(id),
    suggestion_item_id INTEGER REFERENCES suggestion_items(id),
    opt_in_by INTEGER REFERENCES users(id),
    opt_in_at TEXT,
    review_entered_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const TASK_SUGGESTIONS_DDL = `CREATE TABLE IF NOT EXISTS task_suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    definitions_id INTEGER NOT NULL REFERENCES contract_definitions(id),
    kind INTEGER NOT NULL DEFAULT ${code('task_suggestions.kind', 'analise')} CHECK (kind IN ${sqlCodes('task_suggestions.kind', 'analise', 'revisao')}),
    status INTEGER NOT NULL DEFAULT ${code('task_suggestions.status', 'pendente')} CHECK (status IN ${sqlCodes('task_suggestions.status', 'pendente', 'analisando', 'sugerido', 'falha', 'aprovada')}),
    refined_from INTEGER REFERENCES task_suggestions(id),
    refine_instructions TEXT,
    error TEXT,
    context_json TEXT,
    started_at TEXT,
    finished_at TEXT,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const WORKFLOW_VERSIONS_DDL = `CREATE TABLE IF NOT EXISTS workflow_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    suggestion_id INTEGER NOT NULL REFERENCES task_suggestions(id),
    status INTEGER NOT NULL DEFAULT ${code('workflow_versions.status', 'ativo')} CHECK (status IN ${sqlCodes('workflow_versions.status', 'ativo', 'substituido')}),
    activated_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const EXECUTION_PLANS_DDL = `CREATE TABLE IF NOT EXISTS execution_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id) UNIQUE,
    status INTEGER NOT NULL DEFAULT ${code('execution_plans.status', 'pendente')} CHECK (status IN ${sqlCodes('execution_plans.status', 'pendente', 'gerado', 'falha')}),
    passos TEXT,
    criterios TEXT,
    riscos TEXT,
    error TEXT,
    requested_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// 00016 (E016): canal por contrato, análise de documento e alertas extraídos.
// DDL em inglês, mesmo padrão das demais tabelas de domínio; chat_messages é
// imutável e extracted_alerts tem a chave de dedup da Clarify do E016.
const CHAT_MESSAGES_DDL = `CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    author_id INTEGER NOT NULL REFERENCES users(id),
    body TEXT NOT NULL CHECK (length(body) <= 4000),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const DOCUMENT_ANALYSES_DDL = `CREATE TABLE IF NOT EXISTS document_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL UNIQUE REFERENCES chat_messages(id),
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    status TEXT NOT NULL CHECK (status IN ('pending','completed','failed')),
    extracted_json TEXT,
    error TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    started_at TEXT,
    finished_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const EXTRACTED_ALERTS_DDL = `CREATE TABLE IF NOT EXISTS extracted_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    source_kind TEXT NOT NULL,
    source_id TEXT NOT NULL,
    title TEXT NOT NULL,
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (contract_id, source_kind, source_id)
  )`;

// 00023 (E021/AD-001): dossiê documental do prestador em tabelas próprias —
// vigência e conferência pertencem ao documento, não ao anexo genérico. Códigos
// INTEGER vêm de enums.js (AD-007), sem literal de enum no SQL.
const PROVIDER_WORKERS_DDL = `CREATE TABLE IF NOT EXISTS provider_workers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id INTEGER NOT NULL REFERENCES users(id),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    role TEXT NOT NULL CHECK (length(role) BETWEEN 1 AND 120),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const PROVIDER_DOCUMENTS_DDL = `CREATE TABLE IF NOT EXISTS provider_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id INTEGER NOT NULL REFERENCES users(id),
    worker_id INTEGER REFERENCES provider_workers(id),
    document_type INTEGER NOT NULL CHECK (document_type IN ${sqlCodes('provider_documents.document_type', 'ASO', 'NR-10', 'NR-35', 'Certidão', 'Outro')}),
    number TEXT NOT NULL CHECK (length(number) BETWEEN 1 AND 120),
    path TEXT NOT NULL,
    valid_until TEXT NOT NULL CHECK (length(valid_until) = 10),
    reviewed_by INTEGER REFERENCES users(id),
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
  )`;

const PURPOSE_DOCUMENT_REQUIREMENTS_DDL = `CREATE TABLE IF NOT EXISTS purpose_document_requirements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purpose_id INTEGER REFERENCES purposes(id),
    document_type INTEGER NOT NULL CHECK (document_type IN ${sqlCodes('provider_documents.document_type', 'ASO', 'NR-10', 'NR-35', 'Certidão', 'Outro')}),
    applies_to INTEGER NOT NULL CHECK (applies_to IN ${sqlCodes('purpose_document_requirements.applies_to', 'provider', 'worker')}),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// 00020 (E018): parcelas e pagamentos por contrato. Valores em centavos
// inteiros (BRL fixo), mesma convenção de DDL em inglês dos domínios. O
// pagamento é imutável na superfície HTTP; o saldo é verificado na rota
// dentro de db.transaction (STF-001).
const CONTRACT_INSTALLMENTS_DDL = `CREATE TABLE IF NOT EXISTS contract_installments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    description TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 200),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    due_date TEXT NOT NULL CHECK (length(due_date) = 10),
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const CONTRACT_PAYMENTS_DDL = `CREATE TABLE IF NOT EXISTS contract_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    installment_id INTEGER NOT NULL REFERENCES contract_installments(id),
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    paid_at TEXT NOT NULL CHECK (length(paid_at) = 10),
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const CONTRACT_INSTALLMENT_SETTLEMENTS_DDL = `CREATE TABLE IF NOT EXISTS contract_installment_settlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    installment_id INTEGER NOT NULL REFERENCES contract_installments(id),
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// Anexo de chat, comprovante de pagamento e documento importado usam a mesma
// tabela, com pais alternativos. SQLite não altera CHECK: rebuild preguiçoso em
// migrateSchema preserva ids e linhas (E016 message_id/chat, E018
// payment_id/payment, E019 reviewed_by/reviewed_at, E020 contract_id da
// importação de acervo).
const ATTACHMENTS_DDL = `CREATE TABLE IF NOT EXISTS attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER REFERENCES tasks(id),
    comment_id INTEGER REFERENCES comments(id),
    message_id INTEGER REFERENCES chat_messages(id),
    payment_id INTEGER REFERENCES contract_payments(id),
    contract_id INTEGER REFERENCES contracts(id),
    kind TEXT NOT NULL DEFAULT 'file' CHECK (kind IN ('photo','file')),
    path TEXT NOT NULL,
    original_name TEXT,
    uploaded_by INTEGER,
    category TEXT NOT NULL DEFAULT 'evidence' CHECK (category IN ('evidence','documentation','chat','payment')),
    reviewed_by INTEGER REFERENCES users(id),
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK (task_id IS NOT NULL OR message_id IS NOT NULL OR payment_id IS NOT NULL OR contract_id IS NOT NULL)
  )`;

// 00024 (E022/AD-001): regra e ocorrência de manutenção preventiva. A grade é
// fixa, ancorada em start_date; a chave (rule_id, due_date) absorve sweeps
// concorrentes sem segunda tarefa (FR-095/FR-096). A antecedência efetiva
// fica na ocorrência para dedup de alertas por janela (AD-006).
const MAINTENANCE_RULES_DDL = `CREATE TABLE IF NOT EXISTS maintenance_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    description TEXT,
    interval_days INTEGER NOT NULL CHECK (interval_days BETWEEN 1 AND 365),
    start_date TEXT NOT NULL CHECK (length(start_date) = 10),
    assignee_id INTEGER REFERENCES users(id),
    lead_days INTEGER NOT NULL DEFAULT 15 CHECK (lead_days BETWEEN 0 AND 90),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_by INTEGER REFERENCES users(id),
    updated_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

const MAINTENANCE_OCCURRENCES_DDL = `CREATE TABLE IF NOT EXISTS maintenance_occurrences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_id INTEGER NOT NULL REFERENCES maintenance_rules(id),
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    due_date TEXT NOT NULL CHECK (length(due_date) = 10),
    task_id INTEGER REFERENCES tasks(id),
    lead_days INTEGER NOT NULL CHECK (lead_days BETWEEN 0 AND 90),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (rule_id, due_date)
  )`;

// 00025 (E023/AD-001): régua de notificação por domínio e tipo de evento.
// Etapas derivadas das janelas de E004 (AD-002); identidade de emissão por
// (alerta, evento, etapa, canal) com UNIQUE antes de qualquer aviso (AD-003).
// Inativação é lógica (AD-004) para preservar eventos já emitidos.
const NOTIFICATION_RULES_DDL = `CREATE TABLE IF NOT EXISTS notification_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL UNIQUE,
    max_reminders INTEGER NOT NULL CHECK (max_reminders BETWEEN 1 AND 5),
    interval_days INTEGER NOT NULL CHECK (interval_days > 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_by INTEGER,
    updated_at TEXT
  )`;

const NOTIFICATION_RULE_STEPS_DDL = `CREATE TABLE IF NOT EXISTS notification_rule_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_id INTEGER NOT NULL REFERENCES notification_rules(id) ON DELETE CASCADE,
    step INTEGER NOT NULL,
    window_days INTEGER NOT NULL CHECK (window_days > 0),
    UNIQUE (rule_id, step),
    UNIQUE (rule_id, window_days)
  )`;

const ALERT_EVENT_CHANNELS_DDL = `CREATE TABLE IF NOT EXISTS alert_event_channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_event_id INTEGER NOT NULL REFERENCES alert_events(id),
    contract_id INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    step INTEGER NOT NULL,
    channel TEXT NOT NULL CHECK (channel IN ('in_app','email','push')),
    status TEXT NOT NULL DEFAULT 'skipped' CHECK (status IN ('skipped','sent','failed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (contract_id, event_type, step, channel)
  )`;

// 00027 (E025, FR-119/FR-126): inscrição Web Push por aparelho, no banco do
// próprio domínio — push nunca alcança usuário de outro domínio. endpoint é
// UNIQUE (a identidade do aparelho) e re-registro do mesmo endpoint só
// atualiza chaves e last_seen_at, preservando o id e o dono da sessão atual.
const PUSH_SUBSCRIPTIONS_DDL = `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// 00028 (E026, FR-128/FR-130): modelo de checklist por finalidade — 1 linha
// por finalidade (UNIQUE), ativação explícita com data para a isenção do
// STF-001 (`review_entered_at < activated_at`). Itens e respostas vivem em
// tabelas próprias; desativação nunca apaga nada (FR-130/FR-136).
const CHECKLIST_MODELS_DDL = `CREATE TABLE IF NOT EXISTS checklist_models (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purpose_id INTEGER NOT NULL UNIQUE REFERENCES purposes(id),
    active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
    activated_at TEXT,
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_by INTEGER,
    updated_at TEXT
  )`;

const CHECKLIST_ITEMS_DDL = `CREATE TABLE IF NOT EXISTS checklist_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model_id INTEGER NOT NULL REFERENCES checklist_models(id),
    label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 200),
    kind TEXT NOT NULL CHECK (kind IN ('text','photo')),
    required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0,1)),
    position INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`;

// Última rodada é a válida: UNIQUE(task_id,item_id) + DELETE+INSERT no envio
// (FR-135). `text` limitado a 4000 (plano, STF-003); foto é path de E003.
const CHECKLIST_RESPONSES_DDL = `CREATE TABLE IF NOT EXISTS checklist_responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    item_id INTEGER NOT NULL REFERENCES checklist_items(id),
    text TEXT CHECK (text IS NULL OR length(text) <= 4000),
    photo_path TEXT,
    submitted_by INTEGER NOT NULL REFERENCES users(id),
    submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(task_id, item_id)
  )`;

const DOMAIN_SCHEMA = [
  USERS_DDL,
  `CREATE TABLE IF NOT EXISTS purposes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  CONTRACTS_DDL,
  // 00029 (E027): trilha de alterações do contrato — cobre domínios novos e
  // a abertura de bancos legados (CREATE IF NOT EXISTS, sem backfill).
  CONTRACT_HISTORY_DDL,
  // 00016: convites, ledger de e-mails e histórico de acesso (CREATE IF NOT
  // EXISTS cobre domínios novos e a abertura de bancos legados).
  INVITES_DDL,
  INVITE_EMAILS_DDL,
  ACCESS_HISTORY_DDL,
  `CREATE TABLE IF NOT EXISTS contract_providers (
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    linked_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (contract_id, user_id)
  )`,
  TASKS_DDL,
  `CREATE TABLE IF NOT EXISTS task_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    user_id INTEGER,
    action TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS task_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    path TEXT NOT NULL,
    uploaded_by INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  CONTRACT_INSTALLMENTS_DDL,
  CONTRACT_PAYMENTS_DDL,
  CONTRACT_INSTALLMENT_SETTLEMENTS_DDL,
  ATTACHMENTS_DDL,
  CHAT_MESSAGES_DDL,
  DOCUMENT_ANALYSES_DDL,
  EXTRACTED_ALERTS_DDL,
  // --- 00003: Workflow Assistido OpenCode (7 tabelas novas) ---
  `CREATE TABLE IF NOT EXISTS contract_definitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL REFERENCES contracts(id),
    version INTEGER NOT NULL,
    finalidade TEXT NOT NULL,
    limitacoes TEXT NOT NULL,
    alvo TEXT NOT NULL,
    escopo TEXT NOT NULL,
    premissas TEXT NOT NULL,
    entregaveis TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (contract_id, version)
  )`,
  TASK_SUGGESTIONS_DDL,
  `CREATE TABLE IF NOT EXISTS suggestion_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    suggestion_id INTEGER NOT NULL REFERENCES task_suggestions(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    justification TEXT NOT NULL,
    ordem INTEGER NOT NULL DEFAULT 0,
    removed INTEGER NOT NULL DEFAULT 0,
    target_task_id INTEGER REFERENCES tasks(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  WORKFLOW_VERSIONS_DDL,
  EXECUTION_PLANS_DDL,
  `CREATE TABLE IF NOT EXISTS revision_conflicts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    suggestion_id INTEGER NOT NULL REFERENCES task_suggestions(id),
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    status_alvo TEXT NOT NULL,
    motivo TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS entity_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('definition','suggestion','execution_plan')),
    entity_id INTEGER NOT NULL,
    version INTEGER NOT NULL,
    snapshot TEXT,
    author_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (entity_type, entity_id, version)
  )`,
  PROVIDER_WORKERS_DDL,
  PROVIDER_DOCUMENTS_DDL,
  PURPOSE_DOCUMENT_REQUIREMENTS_DDL,
  MAINTENANCE_RULES_DDL,
  MAINTENANCE_OCCURRENCES_DDL,
  NOTIFICATION_RULES_DDL,
  NOTIFICATION_RULE_STEPS_DDL,
  ALERT_EVENT_CHANNELS_DDL,
  PUSH_SUBSCRIPTIONS_DDL,
  // 00028 (E026): as 3 tabelas do checklist por finalidade (data-model.md).
  CHECKLIST_MODELS_DDL,
  CHECKLIST_ITEMS_DDL,
  CHECKLIST_RESPONSES_DDL,
];

// FR-026 / HINT-005: index hot paths before paged list queries.
const DOMAIN_INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_contracts_status ON contracts(status)',
  'CREATE INDEX IF NOT EXISTS idx_contracts_purpose ON contracts(purpose_id)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_contract ON tasks(contract_id)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id)',
  // --- 00007 E007: filtered columns without index (p95 / FR-003) ---
  'CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date)',
  'CREATE INDEX IF NOT EXISTS idx_cp_user ON contract_providers(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_comments_task ON comments(task_id)',
  'CREATE INDEX IF NOT EXISTS idx_attachments_task ON attachments(task_id)',
  'CREATE INDEX IF NOT EXISTS idx_attachments_message ON attachments(message_id)',
  // 00020 E018: hot paths do resumo financeiro e do varredor de atraso.
  'CREATE INDEX IF NOT EXISTS idx_attachments_payment ON attachments(payment_id)',
  'CREATE INDEX IF NOT EXISTS idx_installments_contract ON contract_installments(contract_id, due_date)',
  'CREATE INDEX IF NOT EXISTS idx_payments_installment ON contract_payments(installment_id)',
  'CREATE INDEX IF NOT EXISTS idx_payments_contract ON contract_payments(contract_id)',
  'CREATE INDEX IF NOT EXISTS idx_settlements_installment ON contract_installment_settlements(installment_id)',
  'CREATE INDEX IF NOT EXISTS idx_settlements_contract ON contract_installment_settlements(contract_id)',
  'CREATE INDEX IF NOT EXISTS idx_chat_messages_contract ON chat_messages(contract_id, created_at, id)',
  'CREATE INDEX IF NOT EXISTS idx_document_analyses_message ON document_analyses(message_id)',
  'CREATE INDEX IF NOT EXISTS idx_extracted_alerts_contract ON extracted_alerts(contract_id)',
  // --- 00003: hot paths + as duas invariantes de workflow ---
  'CREATE INDEX IF NOT EXISTS idx_contract_definitions_contract ON contract_definitions(contract_id)',
  'CREATE INDEX IF NOT EXISTS idx_task_suggestions_contract ON task_suggestions(contract_id)',
  'CREATE INDEX IF NOT EXISTS idx_task_suggestions_definitions ON task_suggestions(definitions_id)',
  // Só 1 análise em andamento por contrato: revisão durante análise aguarda
  // a anterior (edge case do spec; kind compartilha o mesmo contrato).
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_task_suggestions_analisando ON task_suggestions(contract_id) WHERE status = " +
    code('task_suggestions.status', 'analisando'),
  'CREATE INDEX IF NOT EXISTS idx_suggestion_items_suggestion ON suggestion_items(suggestion_id)',
  'CREATE INDEX IF NOT EXISTS idx_workflow_versions_contract ON workflow_versions(contract_id)',
  // 1 workflow oficial (ativo) por contrato; substituição via UPDATE de status.
  "CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_versions_ativo ON workflow_versions(contract_id) WHERE status = " +
    code('workflow_versions.status', 'ativo'),
  'CREATE INDEX IF NOT EXISTS idx_tasks_workflow_version ON tasks(workflow_version_id)',
  'CREATE INDEX IF NOT EXISTS idx_tasks_suggestion_item ON tasks(suggestion_item_id)',
  'CREATE INDEX IF NOT EXISTS idx_revision_conflicts_suggestion ON revision_conflicts(suggestion_id)',
  'CREATE INDEX IF NOT EXISTS idx_revision_conflicts_task ON revision_conflicts(task_id)',
  // --- 00011 E005: hot sort da página do painel (AD-005) ---
  'CREATE INDEX IF NOT EXISTS idx_contracts_forecast ON contracts(forecast_date)',
  // 00029 (E027/FR-142): keyset (created_at, id) por contrato + filtro autor.
  'CREATE INDEX IF NOT EXISTS idx_contract_history_contract ON contract_history(contract_id, created_at DESC, id DESC)',
  'CREATE INDEX IF NOT EXISTS idx_contract_history_author ON contract_history(contract_id, author_id)',
  'CREATE INDEX IF NOT EXISTS idx_entity_history_entity ON entity_history(entity_type, entity_id)',
  // --- 00016 E015: hot paths de convite/escopo/histórico (data-model.md) ---
  'CREATE INDEX IF NOT EXISTS idx_invites_contract ON invites(contract_id)',
  'CREATE INDEX IF NOT EXISTS idx_access_history_invite ON access_history(invite_id)',
  'CREATE INDEX IF NOT EXISTS idx_access_history_user ON access_history(user_id)',
  // --- 00023 E021: hot paths da guarda, do dossiê e da limpeza de alertas ---
  'CREATE INDEX IF NOT EXISTS idx_provider_workers_provider ON provider_workers(provider_id, active)',
  'CREATE INDEX IF NOT EXISTS idx_provider_documents_provider ON provider_documents(provider_id, document_type, valid_until)',
  'CREATE INDEX IF NOT EXISTS idx_provider_documents_worker ON provider_documents(worker_id, document_type, valid_until)',
  'CREATE INDEX IF NOT EXISTS idx_provider_requirements_purpose ON purpose_document_requirements(purpose_id, active)',
  'CREATE INDEX IF NOT EXISTS idx_extracted_alerts_source ON extracted_alerts(source_kind, source_id)',
  // --- 00024 E022: grade por contrato/regra e limpeza de alertas ---
  'CREATE INDEX IF NOT EXISTS idx_maintenance_rules_contract ON maintenance_rules(contract_id, active)',
  'CREATE INDEX IF NOT EXISTS idx_maintenance_occurrences_rule ON maintenance_occurrences(rule_id, due_date)',
  'CREATE INDEX IF NOT EXISTS idx_maintenance_occurrences_contract ON maintenance_occurrences(contract_id, due_date)',
  // --- 00027 E025: fan-out de push por usuário (FR-120/FR-123) ---
  'CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id)',
  // --- 00028 E026: itens do modelo e leitura da rodada na tarefa ---
  'CREATE INDEX IF NOT EXISTS idx_checklist_items_model ON checklist_items(model_id)',
  'CREATE INDEX IF NOT EXISTS idx_checklist_responses_task ON checklist_responses(task_id)',
];

function ensureIndexes(wrapper) {
  const statements = wrapper.kind === 'platform'
    ? ['CREATE INDEX IF NOT EXISTS idx_domains_status ON domains(status)']
    : DOMAIN_INDEXES;
  for (const sql of statements) wrapper.db.run(sql);
}

function applySchema(wrapper, statements) {
  for (const sql of statements) wrapper.db.run(sql);
}

function tableExists(wrapper, name) {
  return Boolean(
    wrapper.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [name])
  );
}

// Lazy migration hook, run on every open of a domain database. It must run
// BEFORE applySchema: the table renames below need the legacy Portuguese table
// to be the only dictionary/link table present, otherwise CREATE TABLE IF NOT
// EXISTS would land an empty `purposes` beside a populated `finalidades` and
// the rename guard would never fire.
function migrateSchema(wrapper) {
  // 00009 (FR-005): additive lazy migration on the platform side — per-domain
  // alert windows as nullable TEXT (JSON array); NULL means the built-in
  // [90,60,30,15] default, so fresh domains need zero setup. Same guard
  // pattern as `username` on users: PRAGMA table_info + single ALTER.
  if (wrapper.kind === 'platform') {
    if (tableExists(wrapper, 'domains')) {
      const domainColumns = wrapper.all('PRAGMA table_info(domains)').map((column) => column.name);
      if (!domainColumns.includes('alert_windows')) {
        wrapper.run('ALTER TABLE domains ADD COLUMN alert_windows TEXT');
      }
    }
    return;
  }

  if (wrapper.kind !== 'domain') return;

  // E028: abatimentos são eventos aditivos append-only. A tabela é criada
  // antes de applySchema para bancos de domínio já existentes.
  if (!tableExists(wrapper, 'contract_installment_settlements')) {
    wrapper.run(CONTRACT_INSTALLMENT_SETTLEMENTS_DDL);
  }

  // 00009 (FR-001): additive lazy creation of alert_events (Q5 pattern from
  // the purposes/contract_providers renames): runs on every open of a domain
  // database BEFORE applySchema, guarded so it fires exactly once per file.
  // UNIQUE(contract_id, window_days) is the dedup backbone of E004: the row
  // is written BEFORE any email/room side effect (FR-003).
  if (!tableExists(wrapper, 'alert_events')) {
    wrapper.run(
      `CREATE TABLE alert_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contract_id INTEGER NOT NULL,
        window_days INTEGER NOT NULL,
        email_status TEXT NOT NULL CHECK (email_status IN ('sent','failed','skipped')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        event_type TEXT NOT NULL DEFAULT 'vigencia',
        rule_id INTEGER,
        step INTEGER NOT NULL DEFAULT 0,
        UNIQUE(contract_id, window_days)
      )`
    );
  } else {
    // 00025 (E023): colunas aditivas em bancos E004 já abertos. Valores
    // padrão preservam todas as linhas: legado vira evento 'vigencia', sem
    // regra, com step igual à janela (HINT-002).
    const alertColumns = wrapper.all('PRAGMA table_info(alert_events)').map((column) => column.name);
    if (!alertColumns.includes('event_type')) {
      wrapper.run("ALTER TABLE alert_events ADD COLUMN event_type TEXT NOT NULL DEFAULT 'vigencia'");
    }
    if (!alertColumns.includes('rule_id')) {
      wrapper.run('ALTER TABLE alert_events ADD COLUMN rule_id INTEGER');
    }
    if (!alertColumns.includes('step')) {
      wrapper.run('ALTER TABLE alert_events ADD COLUMN step INTEGER NOT NULL DEFAULT 0');
      wrapper.run('UPDATE alert_events SET step = window_days WHERE step = 0');
    }
  }

  // E023: tabelas da régua e da trilha por canal, guardadas por tableExists no
  // mesmo ponto do alert_events (antes de applySchema).
  if (!tableExists(wrapper, 'notification_rules')) wrapper.run(NOTIFICATION_RULES_DDL);
  if (!tableExists(wrapper, 'notification_rule_steps')) wrapper.run(NOTIFICATION_RULE_STEPS_DDL);
  if (!tableExists(wrapper, 'alert_event_channels')) {
    wrapper.run(ALERT_EVENT_CHANNELS_DDL);
    // HINT-002: eventos E004 legados ganham uma linha in_app sem reenviar nada.
    wrapper.run(
      `INSERT OR IGNORE INTO alert_event_channels
         (alert_event_id, contract_id, event_type, step, channel, status)
       SELECT id, contract_id, event_type, step, 'in_app', 'sent' FROM alert_events`
    );
  } else {
    // 00027 (E025, AD-004): alarga o CHECK de canal para `push`. SQLite não
    // altera CHECK, então a tabela é reconstruída no lugar pelo precedente do
    // rebuild de E011: CREATE temporário com o DDL atual, INSERT ... SELECT
    // com as colunas presentes, drop + rename. Linhas, ids e a UNIQUE de dedup
    // (contract_id, event_type, step, channel) sobrevivem. A guarda lê
    // sqlite_master e dispara uma vez por arquivo; bancos novos nascem com o
    // CHECK atual pelo DOMAIN_SCHEMA acima.
    const channelsSql = wrapper.get(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'alert_event_channels'"
    )?.sql;
    if (channelsSql && !channelsSql.includes("'push'")) {
      const present = wrapper
        .all('PRAGMA table_info(alert_event_channels)')
        .map((column) => column.name);
      const temp = 'alert_event_channels_e025';
      wrapper.transaction((tx) => {
        tx.run(
          ALERT_EVENT_CHANNELS_DDL.replace(
            'CREATE TABLE IF NOT EXISTS alert_event_channels',
            `CREATE TABLE ${temp}`
          )
        );
        tx.run(`INSERT INTO ${temp}(${present.join(', ')}) SELECT ${present.join(', ')} FROM alert_event_channels`);
        tx.run('DROP TABLE alert_event_channels');
        tx.run(`ALTER TABLE ${temp} RENAME TO alert_event_channels`);
      });
    }
  }

  // E011 (FR-002/FR-003): classificação corrente de tarefa executada —
  // mesmo padrão do alert_events acima: CREATE TABLE IF NOT EXISTS guardado
  // por tableExists em migrateSchema, antes de applySchema. Dispara uma vez
  // por arquivo; bancos antigos abrem sem linhas (visão vazia, 200) e bancos
  // novos recebem a tabela na abertura de criação.
  if (!tableExists(wrapper, 'task_classifications')) {
    wrapper.run(
      `CREATE TABLE task_classifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL UNIQUE REFERENCES tasks(id),
        state TEXT NOT NULL CHECK (state IN ('atendido plenamente','atendido com resalva','deficiente (a corrigir)')),
        note TEXT,
        classified_by INTEGER NOT NULL REFERENCES users(id),
        classified_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    );
  }

  // English is the table-naming standard: rename the two legacy Portuguese
  // tables in place, preserving every row. ALTER TABLE ... RENAME TO rewrites
  // the REFERENCES clause of dependent tables (contracts -> purposes) and of
  // indexes (idx_cp_user -> contract_providers) to the new name, verified
  // against sql.js / SQLite 3.49.1, so foreign keys keep resolving without
  // touching stored data. Idempotent and side-effect free for databases that
  // are fresh (legacy table never existed) or already migrated (new table
  // exists): each rename fires only when the old name exists and the new one
  // does not.
  const legacyRenames = [
    ['finalidades', 'purposes'],
    ['contract_prestadores', 'contract_providers'],
  ];
  for (const [legacyTable, englishTable] of legacyRenames) {
    if (tableExists(wrapper, legacyTable) && !tableExists(wrapper, englishTable)) {
      wrapper.run(`ALTER TABLE ${legacyTable} RENAME TO ${englishTable}`);
    }
  }

  // English is the column-naming standard: contracts.finalidade_id becomes
  // purpose_id. ALTER TABLE ... RENAME COLUMN (sql.js / SQLite 3.49.1) rewrites
  // the REFERENCES purposes(id) clause in place, so the FK keeps resolving
  // without touching stored data. RENAME COLUMN also rewrites the definition
  // of every dependent index but keeps the index NAME, so the legacy
  // idx_contracts_finalidade is dropped and recreated as idx_contracts_purpose.
  // Guarded by the legacy column itself: fresh files are born with purpose_id
  // and a migrated file skips the block entirely (second open is a no-op).
  if (tableExists(wrapper, 'contracts')) {
    const contractColumns = wrapper.all('PRAGMA table_info(contracts)').map((column) => column.name);
    if (contractColumns.includes('finalidade_id')) {
      wrapper.run('ALTER TABLE contracts RENAME COLUMN finalidade_id TO purpose_id');
      wrapper.run('DROP INDEX IF EXISTS idx_contracts_finalidade');
      wrapper.run('CREATE INDEX IF NOT EXISTS idx_contracts_purpose ON contracts(purpose_id)');
    }
    if (!contractColumns.includes('perpetual')) {
      wrapper.run('ALTER TABLE contracts ADD COLUMN perpetual INTEGER NOT NULL DEFAULT 0');
    }
  }

  // Domain databases created before the username column: SQLite cannot add a
  // UNIQUE constraint through ALTER, so the column lands nullable and
  // uniqueness is enforced app-level in routes/users.js (plus the UNIQUE
  // constraint in DOMAIN_SCHEMA for freshly created databases).
  if (tableExists(wrapper, 'users')) {
    const columns = wrapper.all('PRAGMA table_info(users)').map((column) => column.name);
    if (!columns.includes('username')) {
      wrapper.run('ALTER TABLE users ADD COLUMN username TEXT');
    }

    // E011 (FR-005): widen the role CHECK to accept `auditor`. SQLite cannot
    // ALTER a CHECK constraint, so the table is rebuilt in place: copy rows
    // (ids preserved) into a table with the current DDL, drop the old one,
    // rename the copy. The copy → drop → rename order never rewrites the
    // REFERENCES clauses other tables hold on `users`, with foreign_keys on
    // or off. Runs after the username ALTER above; the guard fires only on
    // schemas frozen before E011 (checked on sqlite_master, so fresh files
    // created by applySchema skip it entirely).
    const usersSql = wrapper.get(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'"
    )?.sql;
    // 00016: o mesmo rebuild também alarga o CHECK para `visitante` em bancos
    // que já tinham `auditor` (guarda aditiva: dispara uma vez por arquivo).
    if (
      usersSql &&
      usersSql.includes("'prestador'") &&
      (!usersSql.includes("'auditor'") || !usersSql.includes("'visitante'"))
    ) {
      wrapper.run(
        USERS_DDL.replace('CREATE TABLE IF NOT EXISTS users', 'CREATE TABLE users_e011')
      );
      wrapper.run(
        `INSERT INTO users_e011(id, name, email, username, password_hash, role, active, created_at, updated_at)
         SELECT id, name, email, username, password_hash, role, active, created_at, updated_at FROM users`
      );
      wrapper.run('DROP TABLE users');
      wrapper.run('ALTER TABLE users_e011 RENAME TO users');
    }
  }

  // 00003 (FR-010/FR-001): additive lazy migration of the 4 workflow columns
  // on `tasks`, same guard pattern as `username`. Pre-00003 tasks keep
  // workflow_version_id IS NULL (outside the workflow); nothing is rewritten
  // or deleted. Runs before applySchema, so on legacy files the new parent
  // tables (workflow_versions, suggestion_items) do not exist yet — SQLite
  // resolves REFERENCES at DML time and sql.js leaves foreign_keys OFF.
  if (tableExists(wrapper, 'tasks')) {
    const taskColumns = wrapper.all('PRAGMA table_info(tasks)').map((column) => column.name);
    const additiveColumns = [
      ['workflow_version_id', 'INTEGER REFERENCES workflow_versions(id)'],
      ['suggestion_item_id', 'INTEGER REFERENCES suggestion_items(id)'],
      ['opt_in_by', 'INTEGER REFERENCES users(id)'],
      ['opt_in_at', 'TEXT'],
    ];
    for (const [name, type] of additiveColumns) {
      if (!taskColumns.includes(name)) {
        wrapper.run(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
      }
    }
  }

  // 00014 (FR-036, AD-004): attachments.category arrives as a lazy additive
  // column — same PRAGMA guard as `username`/workflow columns, one ALTER per
  // file, second open a no-op. Legacy rows land on the 'evidence' default
  // (conclusion photo, 00005); 'documentation' is opt-in through the route
  // (HINT-004: route validation alongside the constraint below).
  if (tableExists(wrapper, 'attachments')) {
    const attachmentColumns = wrapper.all('PRAGMA table_info(attachments)').map((column) => column.name);
    if (!attachmentColumns.includes('category')) {
      wrapper.run(
        `ALTER TABLE attachments ADD COLUMN category TEXT NOT NULL DEFAULT 'evidence' CHECK (category IN ('evidence','documentation'))`
      );
    }

    // 00016 (FR-054/055): widens the category CHECK to 'chat' and adds
    // message_id as an alternative parent. Same copy → drop → rename pattern
    // as the E011 role rebuild: ids and every existing row are preserved.
    const attachmentsSql = wrapper.get(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'attachments'"
    )?.sql;
    if (attachmentsSql && (!attachmentsSql.includes("'chat'") || !attachmentsSql.includes('message_id'))) {
      const present = wrapper
        .all('PRAGMA table_info(attachments)')
        .map((column) => column.name)
        .filter((name) => name !== 'message_id');
      const temp = 'attachments_e016';
      wrapper.transaction((tx) => {
        tx.run(ATTACHMENTS_DDL.replace('CREATE TABLE IF NOT EXISTS attachments', `CREATE TABLE ${temp}`));
        tx.run(`INSERT INTO ${temp}(${present.join(', ')}) SELECT ${present.join(', ')} FROM attachments`);
        tx.run('DROP TABLE attachments');
        tx.run(`ALTER TABLE ${temp} RENAME TO attachments`);
      });
    }

    // 00020 (FR-065): same copy → drop → rename for the `payment` category and
    // the `payment_id` parent. Rows, ids, message_id and `chat` survive. The
    // guard re-reads sqlite_master so it fires once per file, including files
    // that skipped the E016 rebuild because they were already on that schema.
    const currentSql = wrapper.get(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'attachments'"
    )?.sql;
    if (currentSql && (!currentSql.includes("'payment'") || !currentSql.includes('payment_id'))) {
      const present = wrapper
        .all('PRAGMA table_info(attachments)')
        .map((column) => column.name);
      const temp = 'attachments_e018';
      wrapper.transaction((tx) => {
        tx.run(ATTACHMENTS_DDL.replace('CREATE TABLE IF NOT EXISTS attachments', `CREATE TABLE ${temp}`));
        tx.run(`INSERT INTO ${temp}(${present.join(', ')}) SELECT ${present.join(', ')} FROM attachments`);
        tx.run('DROP TABLE attachments');
        tx.run(`ALTER TABLE ${temp} RENAME TO attachments`);
      });
    }

    // 00021 (E019): colunas aditivas de conferência documental. O mesmo
    // copy → drop → rename preserva ids, categorias, message_id e payment_id;
    // a guarda por PRAGMA dispara uma vez por arquivo, inclusive em bancos que
    // já passaram pelos rebuilds de E016/E018.
    const reviewColumns = wrapper.all('PRAGMA table_info(attachments)').map((column) => column.name);
    if (!reviewColumns.includes('reviewed_by') || !reviewColumns.includes('reviewed_at')) {
      const present = wrapper
        .all('PRAGMA table_info(attachments)')
        .map((column) => column.name)
        .filter((name) => name !== 'reviewed_by' && name !== 'reviewed_at');
      const temp = 'attachments_e019';
      wrapper.transaction((tx) => {
        tx.run(ATTACHMENTS_DDL.replace('CREATE TABLE IF NOT EXISTS attachments', `CREATE TABLE ${temp}`));
        tx.run(`INSERT INTO ${temp}(${present.join(', ')}) SELECT ${present.join(', ')} FROM attachments`);
        tx.run('DROP TABLE attachments');
        tx.run(`ALTER TABLE ${temp} RENAME TO attachments`);
      });
    }

    // 00022 (E020): o PDF importado entra como attachments.contract_id. A
    // guarda cobre coluna e CHECK — um banco que já tinha a coluna mas o CHECK
    // antigo também precisa do rebuild, senão o INSERT do importado falha.
    const importedColumns = wrapper.all('PRAGMA table_info(attachments)').map((column) => column.name);
    const importedSql = wrapper.get(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'attachments'"
    )?.sql ?? '';
    if (!importedColumns.includes('contract_id') || !/contract_id\s+REFERENCES\s+contracts/.test(importedSql)) {
      const present = importedColumns.filter((name) => name !== 'contract_id');
      const temp = 'attachments_e020';
      wrapper.transaction((tx) => {
        tx.run(ATTACHMENTS_DDL.replace('CREATE TABLE IF NOT EXISTS attachments', `CREATE TABLE ${temp}`));
        tx.run(`INSERT INTO ${temp}(${present.join(', ')}) SELECT ${present.join(', ')} FROM attachments`);
        tx.run('DROP TABLE attachments');
        tx.run(`ALTER TABLE ${temp} RENAME TO attachments`);
      });
    }
  }

  // Fase 3 da convenção de nomenclatura (2026-10-12): os 6 enums de dado
  // passam a ser INTEGER no banco (código base 1, fonte única em enums.js) e a
  // API continua expondo texto PT (tradução na borda pelo backend). SQLite
  // não altera tipo nem CHECK de coluna, então cada tabela é reconstruída no
  // lugar pelo precedente do rebuild do role CHECK em `users` (E011): CREATE
  // temporário com o DDL atual, INSERT ... SELECT com CASE mapeando cada
  // literal antigo para o seu código, drop + rename. A guarda é o tipo
  // declarado da coluna (PRAGMA table_info): TEXT = legado, INTEGER = já
  // migrado — dispara uma vez por arquivo e a segunda abertura é no-op. O
  // rebuild roda em transação: literal legado fora da tabela (dado corrompido)
  // estoura NOT NULL/CHECK e desfaz tudo, sem deixar tabela pela metade.
  for (const enumTableSpec of ENUM_TABLE_MIGRATIONS) {
    rebuildEnumTable(wrapper, enumTableSpec);
  }

  // 00028 (E026, AD-003): tasks.review_entered_at marca a última entrada
  // nominal em Revisão — a isenção do STF-001 compara com activated_at do
  // modelo. Guarda PRAGMA no mesmo padrão das colunas de workflow; roda depois
  // do rebuild de enum, que já nasce com a coluna no TASKS_DDL atual.
  if (tableExists(wrapper, 'tasks')) {
    const checklistStampColumns = wrapper.all('PRAGMA table_info(tasks)').map((column) => column.name);
    if (!checklistStampColumns.includes('review_entered_at')) {
      wrapper.run('ALTER TABLE tasks ADD COLUMN review_entered_at TEXT');
    }
  }
}

// Fase 3: tabela × colunas de enum a migrar (as 6 colunas do escopo).
const ENUM_TABLE_MIGRATIONS = [
  { table: 'contracts', ddl: CONTRACTS_DDL, enums: { status: 'contracts.status' } },
  { table: 'tasks', ddl: TASKS_DDL, enums: { status: 'tasks.status' } },
  {
    table: 'task_suggestions',
    ddl: TASK_SUGGESTIONS_DDL,
    enums: { kind: 'task_suggestions.kind', status: 'task_suggestions.status' },
  },
  { table: 'workflow_versions', ddl: WORKFLOW_VERSIONS_DDL, enums: { status: 'workflow_versions.status' } },
  { table: 'execution_plans', ddl: EXECUTION_PLANS_DDL, enums: { status: 'execution_plans.status' } },
];

function rebuildEnumTable(wrapper, { table, ddl, enums }) {
  if (!tableExists(wrapper, table)) return;
  const info = wrapper.all(`PRAGMA table_info(${table})`);
  const needsRebuild = info.some(
    (column) => Object.hasOwn(enums, column.name) && String(column.type).toUpperCase() === 'TEXT'
  );
  if (!needsRebuild) return; // fresh file (born INTEGER) or already migrated

  // Colunas presentes no arquivo legado: um tasks pré-00003 não tem as 4
  // colunas do workflow, então a lista vem do PRAGMA e as ausentes caem no
  // DEFAULT da tabela nova (NULL).
  const present = info.map((column) => column.name);
  const selectList = present
    .map((column) =>
      Object.hasOwn(enums, column)
        ? `${sqlLegacyCase(column, enums[column])} AS ${column}`
        : column
    )
    .join(', ');
  const temp = `${table}_enum_tmp`;
  wrapper.transaction((tx) => {
    tx.run(ddl.replace(`CREATE TABLE IF NOT EXISTS ${table}`, `CREATE TABLE ${temp}`));
    tx.run(`INSERT INTO ${temp}(${present.join(', ')}) SELECT ${selectList} FROM ${table}`);
    tx.run(`DROP TABLE ${table}`);
    tx.run(`ALTER TABLE ${temp} RENAME TO ${table}`);
  });
}

function openDb(file, kind, schema) {
  const exists = fs.existsSync(file);
  const db = exists ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  const wrapper = new Sqlite(db, file, kind);
  migrateSchema(wrapper);
  applySchema(wrapper, schema);
  ensureIndexes(wrapper);
  if (!exists) wrapper.persist();
  return wrapper;
}

function seedSystemAdmin(platform) {
  const row = platform.get('SELECT COUNT(*) AS c FROM system_users');
  if (row.c > 0) return;
  const bcrypt = require('bcryptjs');
  const email = process.env.PLATFORM_ADMIN_EMAIL || 'admin@platform.local';
  const password = process.env.PLATFORM_ADMIN_PASSWORD || 'Admin@123';
  platform.run(
    'INSERT INTO system_users(name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    ['Platform Admin', email, bcrypt.hashSync(password, 10), 'system_admin']
  );
}

let platformDb = null;
const domainCache = new Map();

function getPlatformDb() {
  assertDriver();
  if (!platformDb) {
    platformDb = openDb(path.join(dataDir(), 'platform.db'), 'platform', PLATFORM_SCHEMA);
    seedSystemAdmin(platformDb);
  }
  return platformDb;
}

function getDomainDb(domainId) {
  assertDriver();
  const id = Number(domainId);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`invalid domainId: ${domainId}`);
  if (domainCache.has(id)) return domainCache.get(id);
  const file = path.join(dataDir(), 'domains', `${id}.db`);
  const wrapper = openDb(file, 'domain', DOMAIN_SCHEMA);
  domainCache.set(id, wrapper);
  return wrapper;
}

// FR-001: enabling a domain physically creates its database file.
function createDomainDb(domainId) {
  const wrapper = getDomainDb(domainId);
  wrapper.persist();
  return wrapper;
}

// Test/support hook: drop cached handles (new DATA_DIR between suites).
function resetDatabaseCache() {
  platformDb = null;
  domainCache.clear();
  SQL = null;
}

async function initDatabase() {
  await initSqlDriver();
  getPlatformDb();
}

module.exports = {
  initSqlDriver,
  initDatabase,
  getPlatformDb,
  getDomainDb,
  createDomainDb,
  ensureIndexes,
  resetDatabaseCache,
  CHAT_MESSAGES_DDL,
  DOCUMENT_ANALYSES_DDL,
  EXTRACTED_ALERTS_DDL,
  CONTRACT_INSTALLMENTS_DDL,
  CONTRACT_PAYMENTS_DDL,
  CONTRACT_INSTALLMENT_SETTLEMENTS_DDL,
  ATTACHMENTS_DDL,
  PROVIDER_WORKERS_DDL,
  PROVIDER_DOCUMENTS_DDL,
  PURPOSE_DOCUMENT_REQUIREMENTS_DDL,
  MAINTENANCE_RULES_DDL,
  MAINTENANCE_OCCURRENCES_DDL,
  NOTIFICATION_RULES_DDL,
  NOTIFICATION_RULE_STEPS_DDL,
  ALERT_EVENT_CHANNELS_DDL,
  PUSH_SUBSCRIPTIONS_DDL,
};

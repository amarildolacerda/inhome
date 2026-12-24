# Data Model: Trilha de alterações do contrato

> E027 · 2026-12-05 · SQLite por domínio; tabela nova `CREATE TABLE IF NOT EXISTS` em `DOMAIN_SCHEMA` (padrão `task_history`), sem ALTER, sem backfill, cascata de exclusão explícita na rota (sql.js deixa `foreign_keys` OFF).

| Entity | Attributes (name: type, constraints) | Relationships | State Transitions |
|--------|--------------------------------------|---------------|-------------------|
| `contract_history` (nova) | id: INTEGER PK AUTOINCREMENT (monotônico, desempate do keyset), contract_id: INTEGER NOT NULL REFERENCES contracts(id), field: TEXT NOT NULL CHECK (length(field) > 0) — nome de coluna de `contracts` \| `'criação'` \| `'prestadores'`, prev_value: TEXT NULL (`—` na UI), new_value: TEXT NULL, author_id: INTEGER NOT NULL REFERENCES users(id), created_at: TEXT NOT NULL DEFAULT (datetime('now')), CHECK (prev_value IS NOT NULL OR new_value IS NOT NULL) | N:1 `contracts` (cascata LGPD), N:1 `users` (autor); eventos `prestadores` originados pela relação M:N `contract_providers` | — append-only: nunca sofre UPDATE/DELETE; some apenas em cascata com o contrato |
| `contracts` (E002, sem mudança de schema) | colunas mutáveis rastreadas: name, object, purpose_id, start_date, forecast_date, perpetual, status — `id`/`created_by`/`created_at`/`updated_at` nunca geram evento | has_many `contract_history`, has_many `contract_providers` | vigente → encerrado (rotas; `atrasado` é derivado na leitura, sem evento) |
| `contract_providers` (E007, sem mudança de schema) | contract_id: INTEGER PK parte, user_id: INTEGER PK parte, linked_at: TEXT | N:1 `contracts`, N:1 `users` (prestador) | vínculo presente → ausente = 1 evento em `field='prestadores'` por prestador |

**Validation rules**

- `field` aceita qualquer coluna mutável de `contracts` (sem lista fechada — colunas novas entram sozinhas, clarify 2026-12-05) mais os pseudo-campos `'criação'` e `'prestadores'`; CHECK só garante valor não vazio, nunca enum fechado.
- Criação = exatamente 1 linha com `field='criação'`, `prev_value IS NULL`, `new_value` = resumo dos campos preenchidos.
- Vínculo/desvínculo de prestador = 1 linha por prestador em `field='prestadores'`: vínculo `prev_value IS NULL` + `new_value` = nome; desvínculo `prev_value` = nome + `new_value IS NULL`. A rota `POST/DELETE /:id/providers` é a única escritora desse `field`; o diff genérico de colunas o ignora (STF-004).
- Envio sem mudança efetiva (conjunto de campos vazio) grava 0 linhas; diff lido na própria transação do `UPDATE` via `db.transaction` (`database.js:83`), última escrita vence, sem coluna de versão.
- `updated_at` tocado pela própria rotina e status derivado `atrasado` nunca viram evento (FR-138).
- `author_id` = usuário autenticado da mutação (admin/gestor); NOT NULL em todas as entradas.
- `prev_value`/`new_value` gravam o valor pronto para exibição via `serializeHistoryValue(field, value)`: código de enum vira rótulo PT (`label('contracts.status', …)`), `purpose_id` vira nome da finalidade, `perpetual` vira `sim`/`não`, `NULL` vira ausência (UI mostra `—`).
- `created_at` usa `datetime('now')` (resolução de 1 s); empates de timestamp são desempatados por `id DESC`, garantindo ordenação estrita `(created_at DESC, id DESC)`.
- Keyset: `WHERE contract_id = ? [AND field = ?] [AND author_id = ?] AND (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT ?` — filtros de campo e autor combinam com AND, um valor cada (FR-142).
- Índices: `idx_contract_history_contract(contract_id, created_at, id)` (hot path do keyset), `idx_contract_history_field(contract_id, field)`; o filtro por autor acompanha o prefixo do primeiro índice no volume de admin (sem terceiro índice no MVP).
- Cascata: `REFERENCES contracts(id) ON DELETE CASCADE` documenta a intenção, mas sql.js roda com `foreign_keys` OFF — `deleteContract` (`routes/contracts.js:330`) precisa do `DELETE FROM contract_history WHERE contract_id = ?` explícito, junto do `DELETE FROM task_history` da linha 339 (LGPD, sem órfãos).
- Sem backfill para contratos pré-existentes (FR-139); sem IP, user-agent ou payload bruto (minimização LGPD).

**Migration note — `backend/src/config/database.js`**

1. Declarar `const CONTRACT_HISTORY_DDL = \`CREATE TABLE IF NOT EXISTS contract_history (…)\`` junto das outras constantes de DDL (após `entity_history`, ~linha 618), seguindo o padrão de `ACCESS_HISTORY_DDL`/`CONTRACTS_DDL`.
2. Anexar `CONTRACT_HISTORY_DDL` ao fim de `DOMAIN_SCHEMA` (após `CHECKLIST_RESPONSES_DDL`, linha ~631) com comentário `// 00029 (E027): trilha por campo do contrato (data-model.md).`
3. Anexar os dois `CREATE INDEX IF NOT EXISTS` a `DOMAIN_INDEXES` (~linha 695) com comentário `// --- 00029 E027: keyset da trilha por contrato ---`.
4. `applySchema` roda a cada abertura de domínio: `IF NOT EXISTS` cobre domínios novos e bancos legados — sem `PRAGMA table_info`, sem rebuild, sem `ALTER`, sem backfill. Nenhuma alteração em `migrateSchema`.
5. Mudança de comportamento fora do DDL: envolver `UPDATE`/`INSERT` de contrato em `db.transaction` para gravar diff + mutação atomicamente; adicionar o `DELETE` explícito da cascata em `deleteContract`.

<details><summary>ER Diagram (visual reference)</summary>

```mermaid
erDiagram
  CONTRACTS ||--o{ CONTRACT_HISTORY : "gera eventos"
  USERS ||--o{ CONTRACT_HISTORY : "assina autor"
  CONTRACTS ||--o{ CONTRACT_PROVIDERS : "vincula prestador"
  USERS ||--o{ CONTRACT_PROVIDERS : "prestador vinculado"
```

</details>

**Symbols (insumo para o Data Model Summary do `plan.md`)**

| Entity | Key fields | Symbols |
|--------|-----------|---------|
| `contract_history` | contract_id, field, prev_value, new_value, author_id, created_at, id | `CONTRACT_HISTORY_DDL`, `recordContractEvent(db, event)`, `diffContractFields(before, after)`, `serializeHistoryValue(field, value)`, `listContractHistory(db, contractId, { field, authorId, cursor, limit })`, `deleteContractHistory(db, contractId)`, handler `getContractHistory` (`GET /:id/history`) |
| `contracts` | name, object, purpose_id, start_date, forecast_date, perpetual, status | `createContract`, `updateContract`, `extendContract`, `closeContract`, `deleteContract` (`backend/src/routes/contracts.js`) |
| `contract_providers` | contract_id, user_id | `linkPrestador`, `unlinkPrestador` (`backend/src/routes/contracts.js`) |

# Data Model: Edição de parcelas e abatimento (E028)

> `specs/00030-edicao-e-abatimento-de-parcelas` · 2026-12-29 · extensão aditiva do financeiro de E018.

## Entities

### `contract_installment_settlements` (nova, domínio)

Eventos append-only de abatimento — espelho de `contract_payments` para o lado do desconto.

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | INTEGER | PK AUTOINCREMENT | fonte estável via `sqlite_sequence` (padrão da rota de parcelas) |
| `installment_id` | INTEGER | NOT NULL, `REFERENCES contract_installments(id)` | sem cascata declarada — `foreign_keys` OFF (AD-005) |
| `contract_id` | INTEGER | NOT NULL, `REFERENCES contracts(id)` | denormalizado como em `contract_payments`; leitura e alerta por contrato |
| `amount_cents` | INTEGER | NOT NULL, `CHECK (amount_cents > 0)` | centavos inteiros, mesmo domínio de E018 |
| `reason` | TEXT | NOT NULL, `CHECK (length(reason) BETWEEN 1 AND 200)` | motivo obrigatório (FR-146) |
| `created_by` | INTEGER | NOT NULL, `REFERENCES users(id)` | autor do abatimento |
| `created_at` | TEXT | NOT NULL DEFAULT `datetime('now')` | data/hora do evento |

Índices: `idx_settlements_installment ON contract_installment_settlements(installment_id)`, `idx_settlements_contract ON contract_installment_settlements(contract_id)`.

Regras:
- **Append-only** (FR-147): nenhum UPDATE; remoção só em cascata da exclusão da parcela (FR-150, `foreign_keys` OFF → `DELETE` explícito na rota).
- Sem linha de saldo: saldo é sempre derivado (`amount − paid − settled`), nunca armazenado.

### `contract_installments` (E018, sem DDL)

Sem colunas novas — status e saldo derivam na leitura.

| Derived | Formula | Consumers |
|---------|---------|-----------|
| `settled_cents` | `SUM(settlements.amount_cents)` | resumo, painel, alerta, CSV/PDF |
| `balance_cents` | `amount_cents − paid_cents − settled_cents` | pagamento, edição, abatimento, atraso |
| `status` | `settled > 0 && balance ≤ 0 → 'abatida'`; `balance ≤ 0 → 'paga'`; `overdue → 'atrasada'`; senão `'aberta'` | `statusText` do relatório |
| `overdue` | `balance > 0 && due_date < today` | contagem, alerta, chip |

### `contract_payments` (E018, sem DDL)

Imutável. Validade passa a ser contra `balance_cents` líquido (FR-149) — mesma transação do INSERT.

### `extracted_alerts` (E016, sem DDL)

`source_kind = 'installment_overdue'`, `source_id = <installmentId>` (dedup UNIQUE tripla). Passa a ser **removido** quando a condição resolve: saldo zera, parcela deixa de estar vencida (edição de data) ou parcela é excluída — padrão `DELETE` já usado por `maintenanceSchedules.js` para alerta stale. Recriação é possível porque a UNIQUE é por (contract, kind, source).

## State Transitions

```
aberta ──pagamento total──▶ paga            (saldo ≤ 0 via pagamento)
aberta ──abatimento total─▶ abatida         (saldo ≤ 0 via abatimento)
aberta/abatida ──abatimento parcial─▶ abatida parcial (saldo > 0, settled > 0)
atrasada ──(sweep: saldo zera ou data futura)─▶ alerta removido
abatida ──edição de valor (≥ total abatido)─▶ reabre saldo (volta a aberta/atrasada)
qualquer ──pagamento (0 payments)─▶ 400 INSTALLMENT_IMMUTABLE (edição bloqueada)
```

## Invariants

- `settled_cents ≤ amount_cents` sempre (FR-145: novo valor ≥ total abatido; abatimento ≤ saldo).
- `paid_cents + settled_cents ≤ amount_cents` (FR-149 no pagamento; FR-146 no abatimento).
- Exclusão só com `paid_cents = 0` (FR-150); com pagamento: 400 `INSTALLMENT_HAS_PAYMENT`.
- Toda mutação (edição, abatimento, pagamento, exclusão) em `db.transaction` única com a checagem de saldo dentro dela (clarify Q2 / STF-001).

## Migration

Padrão preguiçoso do repositório: `CREATE TABLE IF NOT EXISTS contract_installment_settlements` + índices no hook `migrateSchema(wrapper)` (branch `domain`), antes de `applySchema` — mesma janela do `alert_events` de E004. Sem backfill, sem ALTER em tabela existente, domínios legados ganham a tabela na próxima abertura.

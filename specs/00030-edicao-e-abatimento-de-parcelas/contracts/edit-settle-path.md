# Contrato interno: edição e abatimento de parcelas — E028

> Não é endpoint público. As regras de escrita das duas rotas novas de
> `backend/src/routes/finance.js`; leitura pública em `openapi.yaml`.

## Transação única (clarify Q2 / STF-001)

Toda mutação — edição (FR-143), abatimento (FR-146), pagamento (FR-149),
exclusão (FR-150) — roda em `db.transaction` com a checagem de saldo/imutável
dentro da própria transação. Duas requisições simultâneas nunca divergem: a
segunda encontra o estado já escrito e recebe 400.

## PATCH `/:id/finance/installments/:iid` (FR-143..145)

1. `assertFinanceAccess` + `assertInstallmentScope` (padrão da rota).
2. `SELECT amount_cents, (SELECT COUNT(*) payments), COALESCE(settled)` —
   `payments > 0` → 400 `INSTALLMENT_IMMUTABLE` **dentro** da transação.
3. `validateInstallment(req.body)` — mesma função da criação, mesmos 400.
4. `settled > novo amount` → 400 `INSTALLMENT_AMOUNT_INVALID` (FR-145;
   igual é permitido e mantém saldo zero — STF-003).
5. `UPDATE contract_installments SET description, amount_cents, due_date`.
   Id, `created_by` e eventos não mudam; alerta existente não é reescrito
   agora — o próximo sweep corrige título/data ou remove (FR-151).
6. Responde `{ installment }` decorado pelo serviço.

## POST `/:id/finance/installments/:iid/settle` (FR-146..148)

1. Guards + transação; parcela inexistente → 404.
2. `amount_cents` inteiro > 0, senão 400 `SETTLEMENT_AMOUNT_INVALID`.
3. `reason` trim 1–200, senão 400 `SETTLEMENT_REASON_INVALID`.
4. `amount_cents > balance (amount − paid − settled)` → 400
   `SETTLEMENT_EXCEEDS_BALANCE`; nenhum INSERT nesses ramos.
5. `INSERT contract_installment_settlements (installment_id, contract_id,
   amount_cents, reason, created_by, created_at)` — id lido via
   `sqlite_sequence` (padrão da rota de parcelas).
6. Responde `{ installment, settlement }` com saldo já líquido.

## Derivados — uma única conta (FR-148, FR-152)

`groupedInstallments` passa a somar `settled_cents` (LEFT JOIN na nova
tabela) e `decorateInstallment` calcula
`balance = amount − paid − settled` e `status`
(`settled > 0 && balance ≤ 0 → 'abatida'`; `balance ≤ 0 → 'paga'`;
`overdue → 'atrasada'`; senão `'aberta'`). O mesmo saldo alimenta:

- resumo do contrato e `getDomainFinance` (painel) — `balance_cents` líquido;
- `statusText` do relatório (`financeReport.js`) e linhas CSV/PDF com
  coluna `Abatido`;
- validação do pagamento (`postPayment`): acima do saldo líquido → 400
  `PAYMENT_EXCEEDS_INSTALLMENT` (FR-149);
- varredura de alertas (`financeAlerts.js`, FR-151).

## Exclusão (FR-150)

`deleteInstallment` mantém o bloqueio `INSTALLMENT_HAS_PAYMENT` e, dentro da
transação, remove **antes**: `DELETE FROM contract_installment_settlements
WHERE installment_id = ?` e o alerta da parcela
(`source_kind='installment_overdue' AND source_id=<id>`) — cascata manual
porque `foreign_keys` está OFF (AD-005 do repo). A exclusão deixa de orfar
alerta (Problem Statement).

## Sweep de alertas (FR-151)

`runInstallmentSweep` — a query passa a trazer parcelas vencidas **ou** com
alerta aberto, com `paid` e `settled` somados. Por parcela, em ordem:

1. `paid + settled ≥ amount` ou `due_date ≥ today` (edição tirou do atraso):
   se houver alerta aberto → `DELETE` (fecha; padrão de stale de
   `maintenanceSchedules.js`) — dedup UNIQUE permite recriação futura.
2. Contrato não vigente: skip, histórico permanece (regra de E018).
3. Caso contrário: cria/atualiza alerta como hoje (mesma UNIQUE tripla).

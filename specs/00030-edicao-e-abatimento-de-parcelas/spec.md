---
feature_branch: "00030-edicao-e-abatimento-de-parcelas"
created: "2026-12-29"
input: "Wave 19 — E028 (gap do TODO financeiro)"
spec_type: "product"
spec_maturity: "clarified"
epic_id: "E028"
epic_sources: "{PRD:CAP-002,CAP-007}"
---

# Spec: Edição de parcelas sem pagamento e abatimento

## Problem Statement

No financeiro só dá para incluir e excluir parcela: corrigir valor, data ou descrição exige excluir e recriar, perdendo o id e orfando o alerta. Parcela impagável fica atrasada eterna e gera alerta para sempre.

## Scope

### Included

- Edição de descrição, valor e vencimento de parcela sem pagamento, preservando id e alertas.
- Abatimento (desconto) do saldo, parcial ou total, com motivo, autor e data; evento imutável.
- Saldo derivado (valor − pago − abatido) em resumo, painel, alertas e CSV/PDF.
- Imutabilidade pós-pagamento, exclusão bloqueada e parcela zerada sem pagamento.

### Excluded

- Estorno de abatimento — remover/inverter evento; correção do saldo é por edição (valor ≥ abatido) ou exclusão sem pagamento.
- Edição de pagamentos — imutabilidade de E018 mantida.
- Trilha em `contract_history` (E027) e autor/data de edição — ficam nos eventos de abatimento.
- Gateway, conciliação, NF-e (PDD-009), reajuste (PDD-008), aprovação em dois níveis.

### Edge Cases & Boundaries

- Abatimento acima do saldo, valor ≤ 0 ou motivo fora de 1–200: 400; edição com pagamento: 400 `INSTALLMENT_IMMUTABLE`; valor novo abaixo do abatido: 400.
- Parcela zerada: pagamento acima do saldo → 400; status "abatida", não "paga".
- Abatimentos parciais seguidos enquanto houver saldo; totalmente abatida aceita valor ≥ abatido; exclusão remove parcela e eventos só sem pagamento.
- Contrato encerrado segue E018; limite de 500 parcelas e papéis inalterados.
- Toda mutação financeira roda em transação única com verificação de saldo dentro dela.

## User Scenarios & Testing

### User Story 1 - Corrigir parcela sem pagamento (Priority: P1)

O gestor edita valor, data ou descrição de parcela errada na linha, sem excluir: id e alerta preservados.

**Why this priority**: pedido central do TODO do dono.

**Independent Test**: editar valor sem pagamento conferindo id/alerta; com pagamento, 400.

**Acceptance Scenarios**:

1. **Given** parcela de R$ 1.000,00 sem pagamento, **When** edita o valor para R$ 900,00, **Then** volta a mesma parcela, mesmo id e alerta.
2. **Given** parcela com um pagamento, **When** edita o vencimento, **Then** recebe 400 `INSTALLMENT_IMMUTABLE`.
3. **Given** parcela abatida em R$ 100,00, **When** tenta valor de R$ 80,00, **Then** recebe 400.

### User Story 2 - Encerrar parcela com desconto (Priority: P1)

O cliente não vai pagar a parcela vencida; o gestor informa o motivo e abate o saldo (ou parte dele). Saldo cai na hora, parcela sai das atrasadas, motivo com autor e data.

**Why this priority**: parcela impagável não fica atrasada para sempre.

**Independent Test**: abater saldo total de atrasada: saldo zerado, alerta fechado, "abatida"; parcial, resto em aberto.

**Acceptance Scenarios**:

1. **Given** parcela de R$ 500,00 vencida sem pagamento, **When** abate R$ 500,00 com motivo "desconto comercial", **Then** saldo zera, sai das atrasadas, alerta fecha (sweep).
2. **Given** parcela de R$ 1.000,00 com R$ 600,00 pagos, **When** abate R$ 200,00 com motivo, **Then** saldo vira R$ 200,00 e segue em aberto.
3. **Given** saldo de R$ 200,00, **When** abate R$ 300,00 ou deixa o motivo vazio, **Then** recebe 400.

### User Story 3 - Números consistentes com abatimento (Priority: P1)

Resumo, painel, alertas e CSV/PDF contam o abatido: saldo bate em todos os destinos, saldo zerado aparece como "abatida", nenhum pagamento passa do saldo.

**Why this priority**: derivação inconsistente faz a tela mentir ou o alerta voltar.

**Independent Test**: comparar saldo entre detalhe, painel e CSV após abatimento; pagar acima e receber 400.

**Acceptance Scenarios**:

1. **Given** parcela de R$ 500,00 abatida em R$ 200,00, **When** exporta o CSV, **Then** resumo: previsto R$ 500,00, abatido R$ 200,00, saldo R$ 300,00.
2. **Given** saldo de R$ 100,00, **When** chega pagamento de R$ 150,00, **Then** 400 `PAYMENT_EXCEEDS_INSTALLMENT`.
3. **Given** parcela sem pagamento, **When** é excluída após abatimento, **Then** parcela e eventos somem do resumo.

## Requirements

### Functional Requirements

- **FR-143** [US1]: System MUST allow admin/gestor to edit description, amount and due date of an installment with zero payments through a dedicated endpoint, checking zero payments inside the write transaction, preserving id, alert linkage and settlement history.
- **FR-144** [US1]: System MUST reject any edit when the installment has a payment with 400 `INSTALLMENT_IMMUTABLE`, validating fields exactly as creation (same 400 codes).
- **FR-145** [US1]: System MUST reject an edit whose new amount is below the total already settled with 400; equal is allowed and keeps balance zero, keeping settled ≤ amount.
- **FR-146** [US2]: System MUST record a settlement of a positive amount not above the remaining balance with a mandatory 1–200 character reason, rejecting violations with 400 (`SETTLEMENT_EXCEEDS_BALANCE`, `SETTLEMENT_AMOUNT_INVALID`, `SETTLEMENT_REASON_INVALID`).
- **FR-147** [US2]: System MUST store each settlement as an append-only event with amount, reason, author and timestamp, never edited or deleted individually.
- **FR-148** [US2]: System MUST compute liquid balance as amount − payments − settlements server-side in the transaction and expose it in every installment read.
- **FR-149** [US3]: System MUST validate payments against the liquid balance, rejecting excess with 400 `PAYMENT_EXCEEDS_INSTALLMENT`.
- **FR-150** [US3]: System MUST keep deletion blocked only while payments exist; with zero payments deletion succeeds and removes the installment's settlement events with it — cascade is the only path that removes events.
- **FR-151** [US3]: System MUST derive overdue from liquid balance and due date, skip balance ≤ 0 in the alert sweep, and close the open overdue alert at the next sweep when balance reaches zero or the installment stops being overdue, preserving per-installment dedup.
- **FR-152** [US3]: System MUST report status "abatida" when balance is zero through settlement, add settled totals to summary and CSV/PDF, and keep dashboard aggregates on the same liquid balance.

## Clarifications

### Session 2026-12-29

- Q: Parcela totalmente abatida aceita valor editado? -> A: Sim, se novo valor ≥ total abatido; imutabilidade é só pós-pagamento.
- Q: Saldo divergente em mutações simultâneas? -> A: Transação única com verificação de saldo dentro (padrão E018).
- Q: Limite do motivo? -> A: 1–200 caracteres, padrão da descrição de parcela.
- Q: Alerta quando a edição tira a parcela do atraso? -> A: Sweep fecha o alerta quando ela deixa de estar vencida com saldo > 0; dedup mantido.
- Q: Onde ficam Editar e Abater? -> A: PopupMenu na linha com dialogs (pré-preenche; abatimento pede motivo).
- Q: Edição gera registro? -> A: Sem registro no MVP — autor/data ficam nos eventos de abatimento.

## Stress-Test Findings

### Session 2026-12-29

STF-001: [concurrent-trigger-ambiguity] (HIGH) — Affected: FR-143, FR-144, US1 — Imutabilidade fora da transação permite editar sobre pagamento concorrente
Resolução aplicada: FR-143 — verificação de zero payments na escrita.

STF-002: [cross-requirement-contradiction] (MEDIUM) — Affected: FR-147, FR-150, US2 — Append-only x remoção em cascata na exclusão da parcela
Resolução aplicada: FR-150 — cascata é o único caminho de remoção.

STF-003: [boundary-scale-stress] (MEDIUM) — Affected: FR-145, SC-035, US1 — Fronteira novo valor = abatido (permitido) vs 1 centavo abaixo (400)
Resolução aplicada: FR-145 — igual ao abatido mantém saldo zero.

STF-004: [cross-requirement-contradiction] (MEDIUM) — Affected: FR-151, SC-037, US2 — Fechamento do alerta no próximo sweep x cenário US2.1 imediato
Resolução aplicada: FR-151 — fechamento no próximo sweep.

## Key Entities

- **Parcela**: linha prevista com descrição, valor, vencimento e situação derivada (pago, saldo, atrasada, abatida); editável só sem pagamento.
- **Pagamento**: liquidação de parcela, imutável após gravação (E018).
- **Abatimento**: evento de baixa por desconto com valor, motivo, autor e data; imutável.

## Assumptions & Risks

### Assumptions

- Abatimento parcial/total usam o mesmo fluxo; UI pré-preenche o saldo (decisão do dono).
- Motivo é texto livre do `admin`/`gestor`, sem aprovação em dois níveis no MVP.
- Migração segue o padrão preguiçoso (`IF NOT EXISTS` na abertura do domínio).

### Risks

- **Derivados divergentes** *(likelihood: medium, impact: high)*: destino deixar de somar abatido — saldo único + teste por destino.
- **Migração em domínios existentes** *(likelihood: low, impact: medium)*: tabela nova não nascer — `IF NOT EXISTS`.
- **Regressão de alvos da seção financeira** *(likelihood: medium, impact: low)*: botões novos deslocarem taps de teste.

## Implementation Signals

- `NEW-ENTITY` — tabela de eventos de abatimento (valor, motivo, autor, data).
- `NEW-API` — PATCH de parcela e POST de abatimento em `/:id/finance/installments`, papéis `admin`/`gestor`.
- `NEW-UI` — PopupMenu na linha (Editar, Abater, Excluir conforme elegibilidade) com dialogs e chip.
- `MIGRATION` — criação aditiva da tabela no schema (`IF NOT EXISTS`, sem backfill).

## Success Criteria

### Measurable Outcomes

SC-035 [US1]: O gestor corrige valor, data ou descrição de parcela sem pagamento mantendo id e alerta; a mesma operação com pagamento falha sem alteração.
SC-036 [US1]: Nenhuma parcela com pagamento registrado tem campos alterados por interface ou API.
SC-037 [US2]: Após abatimento total, saldo zera em todas as leituras e a parcela sai das atrasadas; após parcial, o resto bate em tela, painel e exportação.
SC-038 [US3]: Parcela zerada por abatimento aparece como "abatida" no CSV/PDF, não gera alerta novo e recusa pagamento acima do saldo.

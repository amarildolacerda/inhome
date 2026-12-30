# Research: Edição de parcelas e abatimento

> E028 · 2026-12-29 · escrituração de abatimento, imutabilidade pós-pagamento, UX de edição + checklists Security/Data Integrity/API Quality.

## Escrituração de abatimento (write-off)

- **Decision**: abatimento é evento próprio com motivo, autor e data; aceita parcial (deixa saldo em aberto) ou total (encerra); saldo sempre derivado de valor − pago − abatido.
- **Rationale**: prática contábil trata write-off parcial como fração do saldo mantendo a fatura aberta pelo resto; aprovação e motivo documentados são o controle auditável.
- **Rejected**: editar o valor da parcela para "simular" desconto — apaga a diferença sem prova; misturar abatimento com pagamento — corrompe indicadores de pago.
- **Pitfalls**: abatido conta como pago no relatório se o status não for derivado; aceitar abatimento acima do saldo cria saldo negativo.
- **Sources**: https://www.daylit.com/blog/bad-debt-expense, https://docs.frappe.io/erpnext/accounting-for-bad-debts

## Imutabilidade pós-pagamento e pós-abatimento

- **Decision**: campos da parcela só mudam com zero pagamentos; evento abatido não se edita nem se estorna no MVP; correção por exclusão apenas quando não há pagamento.
- **Rationale**: ERPNext orienta não editar/cancelar write-off já lançado (recuperação vira entrada nova); Cambridge exige autoridade formal para baixa — registro fechado é a garantia.
- **Rejected**: estorno/reativação — exige estado novo, fluxo de aprovação e mais casos de teste sem pedido do dono; librar edição com pagamento — quebra a imutabilidade de E018.
- **Pitfalls**: id da parcela é a chave do alerta (`source_id`) — excluir e recriar orfa o alerta; edição que zera o saldo precisa sair da contagem de atrasadas na hora.
- **Sources**: https://docs.frappe.io/erpnext/accounting-for-bad-debts, https://www.finance.admin.cam.ac.uk/policy-and-procedures/financial-procedures/chapter-8a-external-trading-and-credit-control/debt/writing-off

## UX de edição e encerramento no detalhe do contrato

- **Decision**: ações por parcela (pagar, editar, abater, excluir) com elegibilidade visível; diálogo de edição pré-preenche os três campos; abatimento pede motivo; chip de status distingue aberta, atrasada, paga e abatida.
- **Rationale**: a correção nasce na linha da parcela; ações bloqueadas ficam ocultas em vez de errar para depois; status por cor sozinho não comunica o motivo do encerramento.
- **Rejected**: dialog único com tudo — vira formulário confuso; esconder parcela abatida — some do previsto e quebra conferência.
- **Pitfalls**: saldo líquido deve aparecer junto do valor original; português consistente nos rótulos; alvos de teste existentes da seção financeira não podem se deslocar.
- **Sources**: specs/00020-previsibilidade-financeira/spec.md, frontend/lib/screens/contract_detail_screen_finance.dart

## Consistência de derivados (resumo, alertas, relatório)

- **Decision**: uma única conta de saldo alimenta resumo do contrato, painel do domínio, varredura de alertas e status do CSV/PDF; alerta só nasce com saldo > 0 vencido e fecha quando o saldo zera.
- **Rationale**: E018 já unifica leituras no serviço; adicionar coluna de abatido exige derivar em todos os destinos, senão números divergem entre tela e exportação.
- **Rejected**: recalcular saldo por caminho (relatório com regra própria) — origem de bug silencioso; apagar histórico de alerta ao abater — perde rastro.
- **Pitfalls**: varredura existente usa pago ≥ valor — precisa somar abatido; status "paga" mentiria para parcela abatida sem dinheiro; pagamento pós-abatimento tem de respeitar o saldo líquido.
- **Sources**: specs/00020-previsibilidade-financeira/spec.md, backend/src/services/financeAlerts.js

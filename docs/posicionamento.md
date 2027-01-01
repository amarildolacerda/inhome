# Posicionamento de produto — inhome

Data: 2027-01-01. Base: `docs/pesquisa-mercado-2026-11.md`,
`docs/roadmap.md` e estado entregue até a E028 (versão 0.2.0).
Documento de decisão, não de marketing: cada diferencial abaixo precisa
de medição em uso real para virar argumento de venda.

## Tese

Os CLMs grandes nasceram para o jurídico: redação, assinatura,
repositório. O inhome nasceu para **depois da assinatura, no campo**:
o contrato vira tarefa, a tarefa vira prova com foto e checklist, e o
prestador só trabalha com documento vigente.

A pesquisa de nov/2026 confirma a migração de valor do mercado para
pós-assinatura — obrigações, renovações, dados que viram decisão — e,
no Brasil, para conformidade documental de terceiros (ASO, NRs,
certidões) com alerta e bloqueio.

Frase de posicionamento:

> O sistema que não deixa terceiro sem documento trabalhar e prova o
> que foi feito.

## Diferenciais, em ordem de defesa

### 1. Conformidade que bloqueia, não que avisa

ASO, NR-10, NR-35 e certidões vencidos impedem vínculo e atribuição
(E021), apontando o que falta. CLM alerta; sistema de SST controla
documento sem executar contrato. O inhome junta os dois — é o fosso
brasileiro do produto.

Medir: quantos vínculos/atribuições bloqueados por documento vencido;
quantos vencimentos regularizados antes do bloqueio.

### 2. Prova de execução completa

Conclusão com texto e foto (E003), checklist por finalidade (E026),
reabertura justificada, trilha de alterações do contrato (E027),
auditoria e classificação (E011) e nota de desempenho do prestador
(E024). Na disputa ou na renovação, o gestor tem dossiê, não memória.

Medir: tarefas concluídas com evidência completa; reaberturas por
prestador; uso da nota em decisão de renovação/reatribuição.

### 3. Onboarding pelo acervo

Importação de planilha CSV/XLSX com prévia linha a linha e PDFs em
massa (E020) ataca a maior barreira de adoção da categoria. A
reclamação número um dos concorrentes é setup pesado e curva de
aprendizado íngreme.

Medir: tempo do primeiro login ao painel populado; contratos
importados por cliente; fecha a HYP-002, aberta desde set/2026.

### 4. Simplicidade de implantação

Roda local (Docker ou direto), domínio isolado por cliente, extrator
de documentos determinístico e local, sem IA externa e sem custo por
documento. Para a empresa média que não quer projeto de seis meses,
isso é argumento de venda.

Medir: tempo de implantação; custo total por domínio; incidentes de
suporte nos primeiros 30 dias.

## O que o produto não é

Fora de escopo por decisão registrada, não por falta de tempo:
fiscal/NFS-e, empenho e Lei 14.133, redação jurídica de cláusulas,
assinatura ICP-Brasil própria (integra parceiro, PDD-009), IA
generativa externa, WhatsApp como canal de terceiro (substituído pelo
app próprio com push, PDD-008) e reajuste automático (PDD-008).

## Onde o mercado pode pegar

- **Offline do prestador**: padrão de categoria em field service; o
  PWA atual exige conexão. Pode ser eliminatório para prestador em
  campo sem sinal.
- **WhatsApp**: canal esperado pelo mercado brasileiro (ERPs cobram
  por mensagem). A decisão pelo app próprio é defensável, mas precisa
  ser revalidada com o primeiro cliente real.
- **Busca no conteúdo dos PDFs e SLA por contrato**: itens do R11
  (P3) que aparecem em checklist de compra; entram com demanda
  registrada, não por antecipação.

## Próximo passo de produto

Parar de adicionar largura e aprofundar o fosso:

1. Cliente piloto real, com importação do acervo dele (fecha HYP-002).
2. Medir os quatro diferenciais acima por 60–90 dias.
3. Só então decidir, com dado, entre offline, WhatsApp e os itens P3
   do R11 — e escrever a página de venda com os números medidos.

Diferencial que não é medido vira só feature.

# inhome — Gestão de Contratos de Terceiros

**O contrato foi assinado. E depois?**

É no pós-assinatura que a gestão de terceiros falha: tarefa executada sem prova, documento do prestador vencido descoberto na auditoria, parcela paga sem conferência, vencimento percebido tarde demais. O inhome existe para esse trecho — o trabalho de campo, documentado e sob controle.

- **Conformidade que bloqueia**: sem ASO, NR-10, NR-35 ou certidão vigente, o prestador não é vinculado nem recebe tarefa — o sistema aponta o que falta antes, não depois.
- **Prova de execução**: cada tarefa concluída carrega texto, fotos e checklist; o relatório do contrato em PDF sai pronto para auditoria.
- **Comece pelo acervo**: importe a planilha e os PDFs que você já tem e entre operando, sem recadastrar contrato a contrato.
- **No bolso da equipe**: PWA instalável com push — o prestador recebe a tarefa e conclui do celular, sem aplicativo de loja.

Organize contratos de terceiros, acompanhe o trabalho contratado e mantenha a execução documentada — tudo em um só lugar.

## Para quem é

- **Gestores** que administram contratos e precisam ver prazos, prestadores e o que está em andamento
- **Prestadores de serviço** que executam as tarefas do contrato e registram a conclusão com fotos
- **Administradores** que controlam usuários, finalidades e o andamento geral do contrato

## O que você pode fazer

### Contratos sob controle
- Cadastre o contrato com objeto, finalidade, data de início e previsão de término
- Vincule os prestadores que participam do contrato
- Contratos perpétuos podem manter a previsão vazia e continuam fora de indicadores de incompleto e de alerta de vencimento
- Prorrogue ou encerre quando necessário
- Contrato vencido aparece sinalizado como atrasado — sem travar o trabalho em andamento
- **Importação de acervo**: traga uma planilha CSV ou XLSX com até 500 contratos, confira a prévia linha a linha e confirme de uma vez, anexando os PDFs em massa

### Tarefas com registro do que foi feito
- Crie tarefas no contrato e atribua a quem vai executar
- Acompanhe o fluxo: **A Fazer → Em Progresso → Revisão → Concluída**
- Na conclusão, o prestador descreve o que feito e anexa fotos como evidência
- **Manutenção preventiva recorrente**: cadastre uma regra por contrato (título, intervalo, início e antecedência); o sistema gera a próxima visita na data certa e avisa no painel, sem reancorar a grade quando a tarefa é concluída
- Precisou refazer? O gestor reabre a tarefa com o motivo registrado no histórico
- Comentários e anexos ficam junto da tarefa
- **Dossiê do prestador**: ASO, NR-10, NR-35 e certidões com validade e conferência; sem documento vigente, vínculo e atribuição são recusados apontando o que falta

### Visão clara do que importa
- **Busca e filtros** por contrato, status, prioridade, prestador, finalidade e prazo
- **Painel (dashboard)** com o andamento do domínio; cada prestador vê só o que é seu
- **Contratos perpétuos** aparecem como "Perpétuo" no cartão e continuam sem falso sinal de incompleto, embora as tarefas atrasadas continue contando no painel
- **Relatório em PDF** por contrato: o que foi feito, quem executou, datas e fotos
- **Vencimentos próximos**: tela agrupa os contratos pelas janelas de alerta (90/60/30/15, configuráveis por domínio) e destaca quem já foi alertado
- **Desempenho do prestador**: nota de 0 a 100 com pontualidade, conclusão no prazo e ocorrências do período, para admin e gestor

### Trabalho em equipe no mesmo ritmo
- Atualizações aparecem na tela dos outros na hora, sem precisar recarregar
- **Chat do contrato**: mensagens e anexos no canal do contrato, com cards de alertas, próximas execuções e executadas
- Documentos anexados ao chat são analisados localmente: prazos, multas, seguros, riscos e local de execução alimentam o painel de alertas
- Avisos por e-mail (opcional) em atribuição, conclusão, reabertura e vencimento
- **Régua de notificação**: cada tipo de alerta avisa no aplicativo e por e-mail na frequência e na janela que o domínio configurou
- **App próprio no celular (PWA)**: instale o site na tela inicial e ative as notificações; tarefa atribuída e avisos da régua chegam como push, e o toque abre o app no destino certo

### Tema claro ou escuro, como você preferir
- O app abre em **tema escuro** por padrão, mesmo com o sistema operacional no modo claro
- O botão de tema na barra superior alterna para o claro na hora, em todas as telas abertas
- A escolha fica salva no dispositivo e volta na próxima sessão, sem voltar a seguir o sistema

## Como funciona na prática

1. O administrador da plataforma habilita o **domínio** (área de cada cliente) e cria o primeiro usuário administrador
2. O admin do domínio cadastra usuários e o dicionário de finalidades
3. O gestor cria o contrato, vincula prestadores e distribui as tarefas
4. O prestador executa e conclui com texto e fotos
5. O gestor acompanha pelo painel, reabre se preciso e gera o relatório do contrato
6. O auditor pode consultar e comentar a execução da tarefa classificando como satisfatorio, deficiente, .... (pensar) 

## Quem pode o quê

| Ação | system_admin | admin | gestor | prestador |
|------|:---:|:---:|:---:|:---:|
| Habilitar/suspender domínio | ✅ | ❌ | ❌ | ❌ |
| Gerenciar usuários e finalidades | ❌ | ✅ | ❌ | ❌ |
| Criar contratos, prorrogar, encerrar | ❌ | ✅ | ✅ | ❌ |
| Criar e atribuir tarefas | ❌ | ✅ | ✅ | ❌ |
| Concluir tarefa com texto e fotos | ❌ | ❌ | ❌ | só as suas |
| Reabrir tarefa com motivo | ❌ | ✅ | ✅ | ❌ |
| Relatório PDF | ❌ | ✅ | ✅ | ❌ |
| Dashboard | ❌ | completo | completo | só as suas tarefas |
| Vencimentos (painel + janelas) | ❌ | ✅ | ✅ | ❌ |
| Chat do contrato (mensagens e cards) | ❌ | ✅ | ✅ | ✅ (contratos vinculados) |
| Agenda de manutenção (regras e ocorrências) | ❌ | ✅ | ✅ | ❌ |
| Importar contratos (CSV/XLSX) | ❌ | ✅ | ✅ | ❌ |
| Dossiê do prestador (documentos) | ❌ | ✅ | ✅ | só o próprio |
| Régua de notificação (frequência e canais) | ❌ | ✅ | ✅ | ❌ |
| Desempenho do prestador (nota) | ❌ | ✅ | ✅ | ❌ |
| Notificações do app (push e aparelhos) | ❌ | ✅ | ✅ | ✅ |
| Convite temporário (link de visitante) | ❌ | ✅ | ✅ | ❌ |

Cada cliente (domínio) tem os dados separados: o que acontece em um domínio não aparece em outro. Suspender um domínio bloqueia o acesso, mas **nunca apaga** os dados.

## Documentação

- [Escopo aprovado](docs/approved-scope-draft.md) — regras de negócio em detalhe
- [Manual de uso](docs/manual-de-uso/README.md) — um manual por papel (system admin, admin, gestor, prestador, auditor, visitante)
- [Documentação técnica](TECHNICAL.md) — para a equipe de desenvolvimento
- [Workflow SDD](docs/sdd-pilot.md) — processo de desenvolvimento deste repositório
- [Plano de épicas](specs/project-plan.md) — ondas, épicas e status de entrega
- [Roadmap](docs/roadmap.md) — prioridades e hipóteses em aberto

## Rodar o projeto

```sh
./run.sh            # detecta Docker e sobe backend + frontend
./run.sh --local    # sem Docker: npm + flutter, frontend em http://localhost:8080
./run.sh --status   # saúde dos serviços
./run.sh --down     # para tudo
```

## Entregas por feature workspace

- **00015-redesign-dashboard** (E013 — Redesign visual do dashboard): painel com faixa de KPIs por status (vigente/a vencer/atrasado/encerrado), fila de contratos ordenada por urgência com vencimento e responsável, filtros e busca no corpo, escopo por papel; backend expõe `contracts[]`, `responsavel`, `a_vencer` e `stats.contractsAVencer` em `GET /api/v2/dashboard/stats`.
- **00016-convite-visitante** (E015 — Convite temporário e papel visitante): admin e gestor emitem link com validade, o convidado se cadastra como visitante e vê só as tarefas dos contratos do convite; reavaliação muda o papel ou suspende o acesso com histórico.
- **00018-tema-escuro-por-padrao-alternancia** (E014 — Tema escuro por padrão): o app nasce em tema escuro, oferece alternância na toolbar e persiste a escolha em SharedPreferences; a preferência é lida antes da primeira renderização e o claro continua utilizável nos tokens de E006/E013.
- **00019-dashboard-indicadores-de-contrato-perpetuo** (E017 — Indicadores do painel): contratos perpétuos são sinalizados explicitamente, ignorados em "Incompleto" e em janelas de vencimento, mas continuam contabilizando tarefas atrasadas no painel e nos indicadores de execução.
- **00017-chat-colaborativo-contrato** (E016 — Chat colaborativo por contrato): canal com mensagens, anexos e cards de alertas, próximas execuções e executadas; ações no card restritas à própria tarefa. A extração local de prazos, multas, seguros, riscos e local de execução alimenta alertas deduplicados, com retry manual e atualização em tempo real pela sala do domínio.
- **00021-gestao-documental-contrato** (E019 — Gestão documental do contrato): biblioteca no detalhe do contrato com os anexos já enviados via tarefa, chat ou comprovante de pagamento. Filtros por categoria e origem, resumo da análise e dos alertas extraídos, troca de categoria e marcação de conferido com autor e data. Nenhum arquivo é duplicado; apenas admin e gestor veem e alteram a biblioteca.
- **00020-previsibilidade-financeira** (E018 — Previsibilidade financeira por contrato): parcelas previstas e pagamentos com comprovante opcional, valores em centavos (BRL fixo). Painel e detalhe de contrato mostram previsto, pago, saldo e atrasadas; parcelas vencidas alimentam alertas deduplicados no motor E004. Exportação CSV/PDF autenticada. Dados financeiros restritos a admin/gestor.
- **00030-edicao-e-abatimento-de-parcelas** (E028 — Correção e abatimento financeiro): parcelas sem pagamento podem ser corrigidas pelo PopupMenu sem perder id ou alerta; pagamentos tornam a parcela imutável. Abatimentos parcial/total ficam registrados com motivo, autor e data, reduzem o saldo líquido e fecham alertas vencidos; resumo, painel, CSV/PDF e pagamentos usam o mesmo saldo.
- **00022-importacao-acervo** (E020 — Importação de acervo): modelo CSV com sete colunas, prévia somente leitura com erros por linha e campo, e confirmação em transação única que anexa PDFs em massa; parser embutido sem dependência nova, limites de 500 linhas e 4 MB, restrito a admin/gestor.
- **00023-dossie-documental-do-prestador** (E021 — Dossiê documental do prestador): trabalhadores, ASO, NR-10, NR-35 e certidões com vigência e conferência, checklist por finalidade e bloqueio explícito (`PROVIDER_DOCUMENTS_MISSING`) no vínculo e na atribuição. Alertas de vencimento deduplicados; escrita admin/gestor, leitura também do próprio prestador.
- **00024-agenda-de-manutencao-preventiva-recorrente** (E022 — Agenda de manutenção preventiva): regra por contrato com título, intervalo, início, responsável e antecedência; grade fixa gera uma tarefa por ocorrência, idempotente por regra e data. Alertas deduplicados por contrato, origem e janela no motor E004, removidos na conclusão, inativação ou encerramento. Detalhe do contrato lista regras e ocorrências; escrita e varredura restritas a admin/gestor.
- **00025-regua-de-notificacao-configuravel** (E023 — Régua de notificação configurável): frequência e momentos por domínio e tipo de evento sobre as janelas de alerta de E004, com entrega no aplicativo e por e-mail opt-in e dedup por alerta, etapa e canal. WhatsApp permanece fora; escrita restrita a admin/gestor.
- **00026-desempenho-do-prestador** (E024 — Desempenho do prestador): nota de 0 a 100 por prestador e período com componentes de pontualidade, conclusão no prazo e ocorrências derivadas de reaberturas, manutenções e decisões, sem tabela de avaliação manual; leitura restrita a admin/gestor.
- **00027-app-proprio-do-prestador** (E025 — App próprio do prestador): PWA instalável com manifesto, service worker próprio (shell em cache, `/api` fora do cache) e Web Push de VAPID gerado pelo backend; push de atribuição/reatribuição de tarefa e dos avisos da régua, tela `Notificações` no rail para ativar, cancelar e gerenciar aparelhos. Sem Android nativo, sem FCM e sem WhatsApp.

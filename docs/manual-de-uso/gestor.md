# Manual de uso — Gestor

Este manual cobre as telas do gestor: quem conduz os contratos, distribui tarefas, aprova entregas e configura os avisos do domínio.

Menu lateral do gestor, nesta ordem: **Dashboard**, **Vencimentos**, **Projetos**, **Usuários**, **Convites**, **Importar**, **Dossiê**, **Desempenho**, **Chat**, **Notificações**, **Auditoria**.

---

## 1. Dashboard

- Painel do domínio: indicadores de contratos e tarefas, fila de contratos por urgência, filtros e busca.
- Clique em um indicador ou contrato para abrir o detalhe.
- Ao lado do nome do contrato aparece o responsável e a previsão de vencimento.

## 2. Vencimentos

Tela dos contratos que estão perto do fim e da configuração de aviso.

### 2.1 Janelas de alerta

1. Clique em **Editar janelas**.
2. Em **Dias até o vencimento (separados por vírgula)**, digita os valores, por exemplo `90,60,30,15`.
3. Clique em **Salvar**. Aparece **Janelas atualizadas**.
4. **Restaurar padrão** volta para `90,60,30,15`.

Os contratos são agrupados em **Até X dias**, **Fora das janelas** e **Sem previsão**. Cada linha mostra se o domínio já foi **Alertado** ou está **Sem alerta**.

### 2.2 Régua de notificação

Logo abaixo, na seção **Régua de notificação**:

- **Editar régua** abre a configuração: **Intervalo em dias** e **Lembretes (1–5)** com as janelas correspondentes.
- **Ativar régua** / **Desativar régua** ligam e desligam o envio, sem apagar os lembretes já emitidos.
- A régua mostra **Ativa** ou **Inativa**, quem criou, quem atualizou e quando.
- **Lembretes emitidos** mostra a trilha do que já saiu.

O lembrete sai no aplicativo e por e-mail para quem tem e-mail opt-in, e por push para quem ativou notificações no celular (seção 9).

## 3. Projetos

Tela dos contratos. É onde você trabalha o dia a dia.

### 3.1 Criar contrato

1. Clique em **Novo Contrato**.
2. Preencha **Nome**, **Objeto**, **Início** e **Previsão** (a previsão pode ficar vazia em contrato perpétuo).
3. Escolha a finalidade, se houver.
4. Clique em **Criar**.
5. Campos obrigatórios vazios mostram **Informe o nome**, **Informe a data de início** ou **Informe a data de previsão**.

### 3.2 Abrir um contrato

Clique no contrato. A tela de detalhe traz, nesta ordem:

- **Prestadores**: **Vincular prestador** adiciona; **Desvincular** remove.
  - Com tarefa em aberto, o desvincular é recusado em **Há tarefas em aberto que impedem o desvincular**.
  - Sem dossiê em conformidade, o vínculo é recusado em **PROVIDER_DOCUMENTS_MISSING**, com a lista do que falta.
- **Tarefas** com o botão **Nova Tarefa**: título, descrição, prioridade e responsável.
- **Workflow assistido**: gera sugestões de tarefas a partir do contrato.
- **Financeiro**: parcelas, pagamentos, previsto, pago e saldo, com download em CSV e PDF.
- **Documentos**: biblioteca com anexos, filtros por categoria e origem, análise e marcação de conferido.
- **Agenda**: regras de manutenção recorrente (título, intervalo, início, responsável, antecedência) e as ocorrências geradas.
- **Chat** do contrato, no menu lateral.

### 3.3 Aprovar e rejeitar tarefas

Na tarefa em estado **Revisão**, no detalhe da tarefa, sob **Decisão do gestor**:

- **Aprovar** → **Tarefa aprovada e concluída**, estado vira **Concluída**.
- **Rejeitar** → o sistema pede **Motivo**; a tarefa volta para **Em Progresso** com o motivo no histórico.
- Fora de **Revisão**, a decisão é recusada em **Só tarefas em Revisão aceitam aprovação ou rejeição**.

### 3.4 Outras ações na tarefa

- **Atualizar responsável**: troca o prestador da tarefa (**Novo responsável**). O novo responsável precisa estar vinculado ao contrato.
- **Manutenção**: no bloco **Manutenção**, escolha em **Novo estado** um dos quatro estados (inclusive **Em Progresso**, quando a tarefa precisa voltar a ser executada) e preencha **Motivo** (até 500 caracteres). O campo pergunta **Por que o estado muda fora do fluxo?** e, quando o destino é Em Progresso, **Por que a tarefa volta a Em Progresso?**. Confirme em **Aplicar manutenção** → **Manutenção registrada**. O motivo fica no **Histórico**.
- **Anexos** e **Histórico** ficam no mesmo detalhe, para conferir o que o prestador entregou (as fotos aparecem em **Anexos** com etiqueta **Evidência**).

### 3.5 Excluir contrato

A exclusão de contrato é de admin. No menu **Projetos**, gestor vê **Somente admin pode excluir** ao tentar excluir.

## 4. Usuários

- Lista os usuários do domínio com papel e situação (**Ativo**).
- **Novo usuário** é de admin; gestor edita.
- **Editar usuário**: ajuste de nome, papel e senha. Deixe a senha em branco para manter a atual: **Deixe em branco para manter a senha atual**.
- **Histórico de acesso** mostra quando a conta entrou.
- Para visitante, a edição abre com **Papel** (**Visitante**, **Prestador** ou **Auditor**) e a chave **Ativo**: **Desligue para suspender o visitante**. A troca de papel fica registrada no histórico com autor e data.
- **Excluir usuário** é de admin.

## 5. Convites

Serve para trazer visitantes para um contrato.

1. Clique em **Novo convite**.
2. Escolha **Contrato** (sem contrato cadastrado, aparece **Cadastre um contrato antes de emitir convites**).
3. Defina a **Validade**.
4. Clique em **Emitir**.
5. Clique em **Copiar link**. O aviso **Copie o link agora. O token não será exibido novamente.** é literal: guarde o link na hora.
6. Entregue o link. Quem abre faz o cadastro e vira visitante daquele contrato.
7. **Revogar convite** corta o acesso antes da validade.

A lista **Convites do domínio** mostra contrato, validade, cadastros feitos, emissor e situação.

## 6. Importar

Importação de acervo em cinco etapas, indicadas por **Etapa X de 5**:

1. **Baixar template** — planilha com as sete colunas aceitas.
2. **Escolher planilha** — CSV ou XLSX, até 500 linhas e 4 MB.
3. **Associe cada coluna da planilha a um campo do contrato** — mapeamento manual quando os cabeçalhos não batem.
4. **Prévia** — mostra linhas válidas e **Inválidas: N** com o erro por campo. **Nada é gravado nesta etapa.**
5. **Confirmar** — grava em transação única; **Escolher PDFs** anexa documentos em massa.

## 7. Dossiê

Conformidade documental dos prestadores.

- Selecione o prestador. A tela mostra **Dossiê do prestador** com **Em conformidade** ou **Documentação pendente**.
- **Adicionar trabalhador** cadastre quem executa (**Nome** e **Função**); **Ativar**/**Desativar** alterna o trabalhador.
- **Anexar documento** grava **ASO**, **NR-10**, **NR-35**, **Certidão** ou **Outro**, com **Número** e validade.
- **Conferir** marca o documento revisado, com autor e data. Documento conferido é o que destrava vínculo e atribuição.
- **Checklist** define o que cada finalidade exige, para o prestador ou para o trabalhador.

Sem documento vigente e conferido, **Vincular prestador** e **Nova Tarefa** respondem **PROVIDER_DOCUMENTS_MISSING**.

## 8. Desempenho

1. **Filtrar por prestador**, **Data de referência (AAAA-MM-DD)** e período em **Dias**.
2. Clique em **Aplicar**.
3. Cada prestador aparece com a nota e os componentes: **Pontualidade**, **Conclusão no prazo** e contagem de ocorrências (atraso, manutenção, reabertura, rejeição).
4. Cada ocorrência traz a tarefa e o motivo.
5. Navegação por página: **Página X de Y** com **Anterior**/**Próxima**.

Sem execução no período: **Nenhum prestador com execução no período selecionado.**

## 9. Notificações

Ativação de push no seu próprio aparelho, igual ao manual do prestador (seções 7.1 a 7.5): **Ativar notificações**, estados (**ativadas**, **bloqueadas**, **indisponíveis**, **não ativadas**) e **Aparelhos inscritos** com **Remover aparelho**.

Para o domínio, o que decide o envio é a **Régua de notificação** da tela **Vencimentos** (seção 2.2). Quem tem inscrição ativa recebe push além do aviso no aplicativo e do e-mail.

## 10. Chat

Selecione o contrato, envie mensagens e anexos. Os cards mostram alertas, próximas execuções e executadas, com ações rápidas (como **Concluir**) sobre a própria tarefa. Documento anexado ao chat alimenta a análise local de prazos, multas, seguros, riscos e local.

## 11. Auditoria

- **Tarefas executadas para auditoria**, filtradas por estado (**Concluída**, **Revisão**).
- Abra a tarefa para ver **Anexos** e **Histórico**.
- Em **Classificação**, escolha o estado e escreva **Nota (até 500 caracteres, opcional)**.
- Clique em **Salvar classificação**. Aparece **Classificação registrada**.

A classificação fica registrada com autor e data; ela não altera o estado da tarefa.

## 12. O que o gestor não faz

- Não cria nem exclui usuário (admin).
- Não gerencia o dicionário de finalidades (admin).
- Não exclui contrato (admin).
- Não habilita nem suspende domínio (system_admin).
- Não aprova nem rejeita tarefa de contrato fora do seu escopo: a regra de acesso é por domínio e por contrato.

Em caso de dúvida sobre escopo, o menu já mostra só as telas que lhe cabem.

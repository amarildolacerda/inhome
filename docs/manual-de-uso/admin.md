# Manual de uso — Admin

Este manual é do admin de domínio: o responsável por montar e manter a área do cliente. O admin tem tudo o que o gestor tem (ver [Manual do gestor](gestor.md)) e mais três coisas: criar e excluir usuários, gerenciar o dicionário de finalidades e excluir contratos.

Menu lateral do admin, nesta ordem: **Dashboard**, **Vencimentos**, **Projetos**, **Usuários**, **Convites**, **Finalidades**, **Importar**, **Dossiê**, **Desempenho**, **Chat**, **Notificações**, **Auditoria**.

---

## 1. Usuários

Tela **Usuários**.

### 1.1 Criar usuário

1. Clique em **Novo usuário**.
2. Preencha **Nome**, **Email** e **Senha**.
3. Em **Papel**, escolha **Administrador**, **Gestor** ou **Prestador**.
4. Confirme em **Criar**. O usuário novo aparece na lista com situação **Ativo**.

Regras: email precisa conter `@` (aviso **Email deve conter @**), senha com no mínimo 6 caracteres e papel obrigatório (aviso **Selecione o papel**).

Conta de visitante e de auditor não é criada aqui: nasce pelo convite (seção 5) e o papel é trocado depois, na edição (seção 1.2).

### 1.2 Editar usuário

1. Clique no usuário → **Editar usuário**.
2. Ajuste nome, papel ou senha. Para manter a senha atual, deixe o campo em branco: **Deixe em branco para manter a senha atual**.
3. Para um visitante, a edição abre em formato próprio: o campo **Papel** oferece **Visitante**, **Prestador** ou **Auditor**, e a chave **Ativo** liga ou desliga o acesso (**Desligue para suspender o visitante**).
4. Clique em **Salvar**.

### 1.3 Excluir usuário

1. Clique no usuário → **Excluir**.
2. Confirme em **Excluir usuário**. A exclusão é permanente.

Exclusão é exclusiva do admin. Gestor edita, mas não exclui.

### 1.4 Histórico de acesso

No menu do usuário, **Histórico de acesso** mostra quando a conta entrou, com autor e data.

## 2. Finalidades

A finalidade é o dicionário de tipos de contrato do domínio. Ela aparece na criação do contrato e filtra o Dossiê.

- **Nova finalidade**: digite **Nome da finalidade** e clique em **Criar**.
- Nome repetido é recusado: **Já existe uma finalidade com esse nome.**
- **Editar finalidade** altera o nome; **Retirar** remove, com confirmação **Retirar finalidade**.
- Contrato já criado mantém a referência mesmo se a finalidade sair da lista.

Só admin cria, edita e retira finalidades. Gestor apenas lê a lista.

## 3. Projetos

Mesma tela do gestor, com uma diferença: admin também **exclui contrato** (**Excluir contrato**, com confirmação). Os gestores vêm **Somente admin pode excluir**.

Todo o restante é igual ao [Manual do gestor, seção 3](gestor.md#3-projetos): criar e prorrogar contratos, vincular e desvincular prestadores, criar tarefas, aprovar e rejeitar (**Decisão do gestor**), reatribuir, aplicar manutenção, workflow assistido, financeiro, documentos, agenda de manutenção e relatório.

## 4. Vencimentos

Igual ao gestor: janelas de alerta (**Editar janelas**, valores como `90,60,30,15`) e **Régua de notificação** (**Editar régua**, **Ativar régua**, **Desativar régua**, **Lembretes (1–5)**). Detalhes no [Manual do gestor, seção 2](gestor.md#2-vencimentos).

## 5. Convites

Igual ao gestor: **Novo convite** com contrato e validade, **Emitir**, **Copiar link** (o token não é exibido de novo) e **Revogar convite**. Detalhes no [Manual do gestor, seção 5](gestor.md#5-convites).

## 6. Importar

Importação de acervo em cinco etapas, com prévia antes de gravar. Detalhes no [Manual do gestor, seção 6](gestor.md#6-importar).

## 7. Dossiê

Trabalhadores, documentos (ASO, NR-10, NR-35, certidão), conferência e checklist por finalidade. Sem documento vigente e conferido, vínculo e atribuição são recusados com **PROVIDER_DOCUMENTS_MISSING**. Detalhes no [Manual do gestor, seção 7](gestor.md#7-dossiê).

## 8. Desempenho

Nota de 0 a 100 por prestador e período, com pontualidade, conclusão no prazo e ocorrências. Detalhes no [Manual do gestor, seção 8](gestor.md#8-desempenho).

## 9. Chat, Notificações e Auditoria

- **Chat**: canal por contrato, com mensagens, anexos e cards de alertas, próximas e executadas.
- **Notificações**: ativação de push no seu aparelho, com estados e **Aparelhos inscritos** (mesmo procedimento das seções 7.1 a 7.5 do [Manual do prestador](prestador.md#7-notificações-avisos-no-celular)).
- **Auditoria**: classificação das tarefas executadas em **atendido plenamente**, **atendido com resalva** ou **deficiente (a corrigir)**, com nota de até 500 caracteres. Detalhes no [Manual do auditor](auditor.md).

## 10. Limites do admin de domínio

- Não habilita nem suspende domínio: isso é de **system_admin**. Seu acesso é sempre do seu domínio para dentro.
- Não mexe em dados de outro domínio. A separação é automática e não tem exceção.
- Não vê dados de negócio com o papel system_admin: as rotas de negócio recusam o system_admin com 403.

Para abrir um novo domínio de cliente, peça ao system_admin ([Manual do system admin](system-admin.md)).

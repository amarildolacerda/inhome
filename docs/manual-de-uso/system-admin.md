# Manual de uso — System admin

Este manual é do administrador da plataforma: quem abre, suspende e reabilita domínios (áreas de cliente). O system_admin não entra nos dados de negócio de nenhum domínio.

Menu lateral do system admin: **Domínios**. É a única entrada.

---

## 1. Entrar

Use a conta de administrador da plataforma criada na instalação do sistema (o email e a senha estão nas variáveis de ambiente `PLATFORM_ADMIN_EMAIL` e `PLATFORM_ADMIN_PASSWORD`). Digite email e senha e clique em **Entrar**.

## 2. Habilitar um domínio novo

Um domínio é a área de um cliente: seus usuários, contratos e tarefas ficam separados dos outros.

1. Clique em **Habilitar Domínio**.
2. Preencha:
   - **Nome do domínio** (aviso **Informe o nome do domínio** se ficar vazio)
   - **Nome do primeiro admin** (aviso **Informe o nome do primeiro admin**)
   - **Email do admin** (aviso **Email inválido** se não tiver `@`)
   - **Senha do admin** (mínimo de 6 caracteres, aviso **Mínimo 6 caracteres**)
3. Clique em **Habilitar**.
4. O domínio entra na lista com situação **Ativo**.

Com isso, o admin criado já consegue entrar e montar o domínio: usuários, contratos e tudo mais (ver [Manual do admin](admin.md)).

## 3. Suspender e reabilitar

Na linha do domínio:

- **Suspender**: o domínio passa a **Suspenso**. Login de qualquer usuário do domínio é recusado e as sessões já abertas também deixam de funcionar.
- **Reabilitar**: o domínio volta a **Ativo** e o acesso volta exatamente como estava.

Importante: suspender **não apaga nada**. Contratos, tarefas, usuários e histórico ficam no lugar; só o acesso é bloqueado. Reabilitar restaura a entrada sem perda.

## 4. O que o system_admin não faz

- Não vê contratos, tarefas, usuários ou relatórios de domínio algum. As rotas de negócio recusam esse papel com 403, por definição.
- Não entra no dia a dia do cliente: isso é papel do admin e do gestor de cada domínio (manuais [admin](admin.md) e [gestor](gestor.md)).
- Não troca o admin de um domínio por aqui: isso é feito dentro do próprio domínio, na tela **Usuários**.

Se um cliente pedir um novo domínio, repita a seção 2 e entregue as credenciais do primeiro admin pelo canal seguro de sempre.

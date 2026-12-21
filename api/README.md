# Barbershow API

Este diretório contém as migrações PostgreSQL e a Edge Function do Supabase. O Supabase hospeda autenticação, banco e endpoints RPC; não é necessário um servidor Express. A chave administrativa é usada somente pela função de convite no servidor e nunca pelo frontend.

## Banco de dados

No SQL Editor do projeto, execute as migrações nesta ordem:

1. [`20261219170000_initial_schema.sql`](./supabase/migrations/20261219170000_initial_schema.sql)
2. [`20261219203000_staff_scope_and_business_features.sql`](./supabase/migrations/20261219203000_staff_scope_and_business_features.sql)
3. [`20261219214000_access_control_and_invites.sql`](./supabase/migrations/20261219214000_access_control_and_invites.sql)
4. [`20261221010000_invite_co_managers.sql`](./supabase/migrations/20261221010000_invite_co_managers.sql)
5. [`20261222010000_reset_barbershop_for_reinvite.sql`](./supabase/migrations/20261222010000_reset_barbershop_for_reinvite.sql)

Se as quatro primeiras já foram executadas, execute somente a quinta. Ela é uma migração nova, criada sem modificar os arquivos já aplicados. Execute-a uma única vez.

A terceira migração configura permissões por funcionário, leitura financeira agregada e validações de gravação no PostgreSQL. A quarta permite listar outros gerentes em **Acessos**. Funcionários recebem apenas informações do profissional vinculado; os módulos visíveis e editáveis podem ser configurados na tela **Acessos**.

## Convites por e-mail

A Edge Function `invite-staff` valida a sessão da gerente, verifica o profissional e vincula a conta à barbearia. Para contas novas, o Supabase envia um link de convite seguro para o funcionário definir a própria senha. Para contas já existentes, a função vincula a conta sem enviar uma senha; ela pode usar sua senha atual ou solicitar recuperação no login.

Implante pelo Supabase CLI:

```sh
cd api
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy invite-staff
supabase secrets set FRONTEND_URL="https://flpsza.github.io/barbershow/"
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são disponibilizadas pelo ambiente de Edge Functions do Supabase. A chave `service_role` deve permanecer somente nesse ambiente; nunca a copie para `.env.local`, Actions ou código React.

No Supabase, configure:

- **Authentication → URL Configuration**: Site URL do frontend e Redirect URLs para `https://flpsza.github.io/barbershow/**` e `http://localhost:5173/**`.
- **Authentication → SMTP Settings**: SMTP de produção. O serviço de e-mail padrão do Supabase é limitado para testes e pode não entregar convites a qualquer endereço.
- **Authentication → Email Templates → Invite user**: mantenha o link de confirmação/invite do Supabase (por exemplo `{{ .ConfirmationURL }}`). A função define o redirecionamento para a tela de criação de senha.

A gerente entra no frontend, abre **Acessos** e escolhe **Funcionário** ou **Gerente**. Funcionários precisam ser associados a um profissional ativo; gerentes recebem acesso completo e não precisam desse vínculo. Cada conta fica vinculada a uma única barbearia. O usuário pode sair e entrar novamente para carregar o novo acesso; as gravações continuam sendo validadas no banco.

Para disponibilizar o reset completo de equipe em **Ajustes**, aplique a quinta migração e implante também a função administrativa:

```sh
supabase functions deploy reset-barbershop
```

Ela valida a sessão e a função de gerente antes de excluir contas Auth de funcionários. A conta da gerente é preservada. Se a exclusão de alguma conta falhar, a função não limpa os dados da barbearia; as contas já excluídas são informadas para que a gerente possa repetir a operação. O reset apaga os profissionais e os dados operacionais, mas mantém a barbearia e suas configurações.

## Frontend

O frontend usa somente a Project URL e a chave pública `anon`/`publishable`. Configure-as em `frontend/.env.local` como `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. A senha do banco não é usada pelo frontend.

Quando `api/` for separado como o repositório `barber-api`, as migrações e a função poderão ser versionadas/deployadas independentemente. O Supabase continua hospedando a API e o banco.

# Barbershow API

Este diretório contém as migrações PostgreSQL e a Edge Function do Supabase. O Supabase hospeda autenticação, banco e endpoints RPC; não é necessário um servidor Express. A chave administrativa é usada somente pela função de convite no servidor e nunca pelo frontend.

## Banco de dados

No SQL Editor do projeto, execute as migrações nesta ordem:

1. [`20261219170000_initial_schema.sql`](./supabase/migrations/20261219170000_initial_schema.sql)
2. [`20261219203000_staff_scope_and_business_features.sql`](./supabase/migrations/20261219203000_staff_scope_and_business_features.sql)
3. [`20261219214000_access_control_and_invites.sql`](./supabase/migrations/20261219214000_access_control_and_invites.sql)

Se as duas primeiras já foram executadas, execute somente a terceira. Ela é uma migração nova e aditiva, criada sem modificar os arquivos já aplicados. Execute-a uma única vez.

A terceira migração configura permissões por funcionário, leitura financeira agregada e validações de gravação no PostgreSQL. Faturamento, pagamentos/renovações e edição de planos permanecem exclusivos da gerente. Funcionários recebem apenas informações do profissional vinculado; os módulos visíveis e editáveis podem ser configurados na tela **Acessos**.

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

A gerente entra no frontend, abre **Acessos**, informa o e-mail e associa um profissional. Cada conta fica vinculada a um único profissional e barbearia. O funcionário pode sair e entrar novamente para carregar permissões atualizadas; as gravações continuam sendo validadas no banco.

## Frontend

O frontend usa somente a Project URL e a chave pública `anon`/`publishable`. Configure-as em `frontend/.env.local` como `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. A senha do banco não é usada pelo frontend.

Quando `api/` for separado como o repositório `barber-api`, as migrações e a função poderão ser versionadas/deployadas independentemente. O Supabase continua hospedando a API e o banco.

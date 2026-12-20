# Barbershow

O código está organizado em dois projetos, prontos para serem separados em repositórios:

- [`frontend/`](./frontend/): React, TypeScript, Vite e Ant Design; contém a interface e o workflow do GitHub Pages.
- [`api/`](./api/): esquema, funções RPC e políticas RLS do Supabase. O próprio Supabase fornece Auth, PostgreSQL e API REST/RPC; não é necessário manter um servidor Express.

Por enquanto, as duas pastas ainda fazem parte deste repositório Git. As pastas estão preparadas para serem publicadas depois como `barber-front` e `barber-api`; nenhum repositório remoto novo foi criado.

## Acesso da gerente e da equipe

O frontend é um único endereço usado pela gerente e por todos os funcionários. No repositório atual, a URL esperada do GitHub Pages é `https://flpsza.github.io/barbershow/`, depois que o Pages estiver configurado. Não existe uma URL separada `/ar-barbearia`: o login identifica a barbearia pelo vínculo da conta no banco.

1. A gerente cria uma conta usando **e-mail e senha**, escolhe **Criar uma barbearia** e informa **AR BARBEARIA**. Essa primeira conta recebe o papel interno `owner` (gerente) e cria o espaço compartilhado.
2. Execute as três migrações em ordem e implante a Edge Function, conforme [api/README.md](./api/README.md).
3. Na tela **Acessos**, a gerente informa o e-mail do funcionário e associa a um profissional. Um endereço seguro chega por e-mail para que ele defina sua própria senha; senhas não são enviadas por e-mail. Contas já existentes podem ser vinculadas ao profissional escolhido.

A gerente vê tudo e configura, individualmente, os módulos e ações de cada funcionário. Funcionários podem operar sua agenda e editar serviços conforme as permissões; faturar, registrar pagamentos/renovações e alterar planos são ações exclusivas da gerente. A equipe vê apenas a agenda e o caixa do profissional vinculado; o Financeiro, quando habilitado, mostra somente valores agregados. As restrições são aplicadas também nas funções PostgreSQL, não apenas nos menus.

O Supabase Auth usa o e-mail como identificador de login. Funcionários podem redefinir a senha na tela de entrada ou alterá-la pelo botão no cabeçalho; nunca compartilhem a senha da gerente.

## Variáveis do frontend

No arquivo `frontend/.env.local`:

- `VITE_SUPABASE_URL`: a **Project URL** exibida em Supabase → **Project Settings → API**, normalmente `https://<project-ref>.supabase.co`.
- `VITE_SUPABASE_ANON_KEY`: a chave pública **anon** ou **publishable**, no mesmo painel.

Não coloque o ID sozinho no campo de URL nem a senha do banco nesse arquivo. Valores `VITE_*` são incluídos no JavaScript público. O `.env` que existe na raiz do workspace não é lido pelo Vite dentro de `frontend/`; preencha `frontend/.env.local` com a chave pública correta. Os comandos de desenvolvimento/build validam o formato da chave e bloqueiam valores incorretos.

Consulte [frontend/README.md](./frontend/README.md) e [api/README.md](./api/README.md) para detalhes de desenvolvimento, deploy e configuração do Supabase.

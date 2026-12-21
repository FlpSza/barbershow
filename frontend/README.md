# Barbershow

Aplicação de gestão de barbearia feita com React, TypeScript, Vite e Ant Design. Inclui agenda com etiquetas coloridas, caixa, fiado com pagamentos parciais, clientes, equipe, estoque, financeiro, assinaturas com créditos mensais, autoagenda e ajustes com backup JSON. Os dados compartilhados usam Supabase Auth e PostgreSQL com RLS e RPCs.

## Requisitos e desenvolvimento

Use Node.js 22.12+ e npm.

```sh
npm ci
cp .env.example .env.local
# preencha as duas variáveis do Supabase em .env.local
npm run dev
```

Scripts disponíveis:

- `npm run dev`: inicia o Vite.
- `npm run typecheck`: verifica os tipos TypeScript.
- `npm run build`: executa o typecheck e cria o site de produção em `dist/`.
- `npm run preview`: serve localmente a versão construída.

## Configuração do Supabase

1. Crie um projeto no [Supabase](https://supabase.com/).
2. No SQL Editor, execute as migrações em ordem: [`20261219170000_initial_schema.sql`](../api/supabase/migrations/20261219170000_initial_schema.sql), [`20261219203000_staff_scope_and_business_features.sql`](../api/supabase/migrations/20261219203000_staff_scope_and_business_features.sql), [`20261219214000_access_control_and_invites.sql`](../api/supabase/migrations/20261219214000_access_control_and_invites.sql), [`20261221010000_invite_co_managers.sql`](../api/supabase/migrations/20261221010000_invite_co_managers.sql) e [`20261222010000_reset_barbershop_for_reinvite.sql`](../api/supabase/migrations/20261222010000_reset_barbershop_for_reinvite.sql). Se já executou as quatro primeiras, execute apenas a quinta.
3. Copie a Project URL e a chave **publicável** (ou `anon`) em **Project Settings → API**.
4. Defina em `.env.local`:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
   ```

5. Configure **Authentication → URL Configuration** com a URL publicada do frontend. Inclua também `https://flpsza.github.io/barbershow/**` e `http://localhost:5173/**` em Redirect URLs.

6. Implante a Edge Function de convite e configure `FRONTEND_URL` como descrito em [api/README.md](../api/README.md). O SMTP de produção também precisa estar configurado em **Authentication → SMTP Settings** para os e-mails de convite e recuperação.

`VITE_SUPABASE_ANON_KEY` deve ser a chave pública **anon** legada ou a chave **publishable** do projeto, copiada de **Project Settings → API**. Não é a senha do banco de dados. **Nunca** use a senha do banco, `service_role` ou outra chave secreta em variáveis `VITE_*`, no bundle, em Actions ou no repositório. Esses valores são incluídos no JavaScript entregue ao navegador. A autorização aos dados continua sendo aplicada pelas funções SQL.

A gerente cria sua própria conta e a barbearia. Depois, em **Acessos**, informa o e-mail do funcionário e associa um profissional. O funcionário recebe um link seguro para definir a própria senha. Contas já existentes podem ser vinculadas e usam sua senha atual (ou a recuperação de senha). O funcionário pode alterar a senha pelo cabeçalho ou usar **Esqueci minha senha** na tela de entrada.

Em **Equipe**, a gerente pode arquivar um profissional inativo para ocultá-lo da lista. O histórico e o vínculo de acesso permanecem; arquivar não apaga a conta nem envia outro convite. Para associar a conta a outro profissional ativo, use **Acessos**.

Na primeira entrada após esta atualização, a gerente deve aguardar a sincronização: serviços antigos sem identificador recebem um identificador e são salvos na nuvem. Se um funcionário entrar antes dessa correção, o sistema pedirá que a gerente acesse a barbearia primeiro. Em **Acessos**, selecione um usuário pelo nome ou e-mail para editar suas permissões.

**Não use o reset em Ajustes → Dados e backups por enquanto.** O fluxo atual não garante a exclusão consistente das contas Auth e dos vínculos quando há operações simultâneas ou falhas. Ele precisa ser corrigido e validado antes de ser usado para recomeçar a equipe.

Os comandos `npm run dev` e `npm run build` verificam o formato da chave e interrompem a execução se ela não for uma chave pública reconhecida. Se a senha do banco foi colocada em uma variável `VITE_*` e o site foi publicado, troque essa senha no painel Supabase.

## GitHub Pages

O Vite deriva o `base` do nome do repositório durante o build: no repositório atual, a URL prevista é `https://flpsza.github.io/barbershow/`. O workflow em [`../.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) publica a pasta `frontend/` enquanto os dois projetos estiverem neste repositório. Ao separar `frontend/` em seu próprio repositório, o workflow incluído em [`frontend/.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) passa a ser o workflow ativo na raiz desse novo repositório.

No repositório, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` como **Actions secrets** antes do deploy. Em **Settings → Pages**, selecione **GitHub Actions** como origem. Essas variáveis são compiladas no bundle e, portanto, devem conter apenas valores públicos; as RLS policies são indispensáveis.

## Instalar no iPhone

Depois que a versão atualizada estiver publicada no GitHub Pages, use o botão de instalação na tela de login/cadastro ou no cabeçalho após entrar para ver as instruções. No iPhone, abra `https://flpsza.github.io/barbershow/` no Safari, toque em **Compartilhar → Adicionar à Tela de Início** e confirme em **Adicionar**. O ícone Barbershow aparecerá na tela inicial e abrirá o sistema em modo de app.

O service worker mantém os arquivos estáticos do app disponíveis para carregamento, mas login, agenda e demais dados continuam dependendo de conexão com a internet.

## Dados, sincronização e limitações

O estado da barbearia é sincronizado como um documento JSON por `shop_id`. Cada gravação usa uma revisão esperada; se outro dispositivo salvar primeiro, o app bloqueia novas gravações e pede que a pessoa faça um backup antes de atualizar ou tentar novamente. Use regularmente **Ajustes → Dados → Baixar backup JSON**. Arquivos locais antigos podem ser restaurados; se o navegador ainda tiver dados da versão anterior, use **Importar cache legado deste navegador** para migrá-los explicitamente (essa ação substitui os dados compartilhados atuais).

Ao abrir a comanda de um agendamento, o app consulta a versão mais recente na nuvem e mostra os serviços e a observação registrados. Aguarde a sincronização no aparelho que alterou a agenda antes de faturar em outro.

Após executar a terceira migração, a gerente administra, em **Acessos**, a visualização e a edição de cada módulo por funcionário. Faturamento, pagamentos/renovações e alterações de planos são sempre exclusivos da gerente. Funcionários recebem apenas os dados do profissional associado; quando o Financeiro é habilitado, os valores da equipe aparecem agregados, sem os lançamentos individuais de despesas. O PostgreSQL aplica as mesmas restrições nas RPCs e gravações. Permissões alteradas passam a valer no próximo carregamento do espaço do funcionário.

Cadastre planos em **Assinaturas** como gerente. A duração pode ser configurada entre 1 e 12 meses. Somente a gerente registra adesões, renovações e pagamentos. Créditos cobrem apenas os serviços selecionados no plano, são consumidos ao concluir a comanda e expiram mensalmente; faltas e cancelamentos não consomem crédito. Fiados são saldos por cliente, com pagamentos parciais no Caixa.

Cadastros, autenticação e sincronização dependem de conexão à internet. O Pages publica o frontend estático; não existe chave administrativa ou servidor privilegiado no navegador.

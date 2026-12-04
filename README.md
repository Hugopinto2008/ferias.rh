# Nexora.rh — Sistema de Gestão de Férias

Aplicação estática para GitHub Pages. O login e os perfis usam Supabase; o WampServer não é necessário para executar a versão publicada.

## Publicar no GitHub Pages

1. Cria um projeto no Supabase.
2. No SQL Editor do Supabase, executa o conteúdo de `supabase/schema.sql`.
3. Cria a conta inicial de administrador em Authentication → Users. O trigger cria um perfil inativo com papel `Colaborador`; ativa e promove essa conta no passo seguinte.
4. Promove a conta de administrador no SQL Editor, substituindo o e-mail:

    ```sql
    update public.profiles
    set role = 'Administrador', is_active = true
    where id = (select id from auth.users where email = 'admin@exemplo.pt');
    ```

5. Permite novos registos nas definições de Authentication do Supabase. Os colaboradores podem então criar a própria conta na área de acesso dos funcionários. As contas novas ficam inativas até um administrador as ativar em **Equipa → Editar perfil**. O calendário dos colaboradores mostra apenas nomes e datas de férias aprovadas, nunca notas nem outros tipos de ausência.
6. Em Project Settings → API, copia o Project URL e a chave pública `anon`/publishable para `supabase-config.js`. Não coloques a chave `service_role` neste ficheiro nem no frontend.
7. No GitHub, abre Settings → Pages e escolhe **GitHub Actions** como origem.
8. Envia as alterações para a branch `main` ou `master`. O workflow `.github/workflows/pages.yml` publica apenas `index.html`, `app.js`, `styles.css` e `supabase-config.js`; os ficheiros PHP não são publicados.

O endereço será `https://<utilizador>.github.io/<repositorio>/`. A primeira publicação aparece no separador Actions do repositório.

## Contas e dados

- A entrada em `index.html` separa Administração e Funcionários; o papel é obtido da tabela `profiles` no Supabase.
- Os colaboradores podem registar-se no ecrã de acesso; um administrador ativa cada conta na página **Equipa**. Para adicionar um administrador, cria primeiro o utilizador em Supabase Authentication → Users e ativa/promove o perfil no SQL Editor. Atribui `Responsável` ou `Administrador` apenas pelo painel seguro do Supabase.
- A chave pública Supabase pode estar no frontend; a proteção dos dados depende das políticas RLS instaladas pelo SQL.
- Contas reais: pedidos, decisões, notificações e definições da empresa são sincronizados pelo Supabase. O modo de demonstração continua a usar `localStorage` localmente.
- O trigger cria os perfis novos como inativos e com papel `Colaborador`; a chave `service_role` nunca deve ser colocada no frontend.
- Os ficheiros PHP e o esquema MySQL continuam no repositório para a versão local antiga, mas não são executados nem incluídos no deploy do Pages.

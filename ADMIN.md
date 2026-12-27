# Acesso administrativo

- Catálogo público: /
- Painel: /admin (também /api/admin usa a mesma autenticação)
- Configure ADMIN_USER, ADMIN_PASSWORD e SESSION_SECRET nas variáveis de ambiente da Vercel, Production. SESSION_SECRET deve ser uma chave aleatória privada de pelo menos 32 caracteres.
- Sessão assinada de 8 horas, cookie HttpOnly/Secure/SameSite=Strict. Senha e segredo nunca são enviados ao navegador. A troca de senha, usuário ou segredo invalida sessões anteriores. A proteção de tentativas de login é local à instância da função; para proteção distribuída, configure rate limiting na Vercel.
- Cadastros e aprovações ainda são locais (IndexedDB) no navegador usado pelo administrador. Exporte catalog.json e publique na raiz do repositório para disponibilizar o catálogo aos clientes. As simulações visuais de produto podem ficar no repositório público conforme autorizado pelo proprietário; não envie dados privados de clientes.
- Teste: abra /admin em janela anônima, verifique credenciais incorretas, login correto, sair e acesso direto /api/admin. A aba Admin não deve existir no catálogo público.

## Simulações pendentes

- 30 variações de caixas, kits, chaveiros e quadros estão em data/admin-variations.json, com imagens em images/variacoes.
- O painel autenticado carrega essa lista em Aprovações. Todas iniciam como pending e kind mockup, com preço sob consulta.
- Aprovar ou rejeitar grava a decisão no IndexedDB do navegador. Recarregar preserva a decisão. Não há sincronização das decisões entre dispositivos.
- As imagens e seus arquivos no GitHub são públicos. O catálogo público não lê a lista pendente. Para publicar os aprovados, exporte o catálogo aprovado e atualize catalog.json.
- As caixas abertas das variações usam tampa removível, sem fechaduras ou ferragens.

## Reaproveitar produtos

- Em Produtos, clique em Duplicar para abrir uma cópia editável com nome, preço, categoria, descrição, origem e fotos. O original permanece intacto.
- Escolha Caixas ou Kits e edite os dados. Selecionar novas fotos substitui todas as fotos reaproveitadas.
- Enviar cópia para aprovação salva um novo produto pendente neste navegador. Cancelar cópia descarta o cadastro.
- Salve ou corrija as alterações da tabela antes de duplicar. A publicação continua pelo catálogo exportado.
- Testes: `node tests/admin.test.cjs` e `node tests/admin-duplicate.browser.cjs` (Chrome instalado; use CHROME_PATH para outro caminho). O teste de navegador usa credenciais, banco e perfil temporários, sem acessar produção.

## Categorias e filtros

- Caixas e Kits são as duas categorias do cadastro, do catálogo e da fila de aprovações. Chaveiros e quadros foram agrupados em Kits.
- O catálogo usa os botões Todos, Caixas e Kits; a contagem acompanha a seleção.
- Na aba Aprovações, combine o status Pendente/Rejeitado com a categoria. As 30 simulações continuam pendentes até a decisão do administrador.

## Ações na página inicial

- A sessão do admin libera Catálogo pendente e Remover do catálogo na página inicial. Visitantes não acessam a fila nem as ações. Após o login, a navegação retorna à página inicial.
- Configure CATALOG_GITHUB_TOKEN na Vercel, Production: token fine-grained restrito a fluxograficoof-jpg/quadrosporamor, Contents: Read and write. Redeploy após configurar. Não use prefixo público nesta variável.
- Aprovar e remover gravam catalog.json pelo servidor, com sessão validada, checagem de origem e controle de concorrência pelo SHA. A alteração vale para todos os visitantes. O navegador não recebe o token. Cada alteração gera um commit e pode disparar o deploy conectado.
- Sem essa credencial, o catálogo permanece legível e os novos botões de gravação ficam desabilitados.
- A fila inicial também inclui os produtos pendentes do IndexedDB deste navegador. Aprovar uma cópia com fotos locais envia as imagens para catalog.json; o limite total da solicitação é 3 MB.
- Testes: node tests/home-admin.browser.cjs e node tests/catalog-store.test.cjs usam armazenamento remoto simulado, sem alterar o GitHub de produção.

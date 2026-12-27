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

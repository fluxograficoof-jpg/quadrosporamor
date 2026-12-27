# Acesso administrativo

- Catálogo público: /
- Painel: /admin (também /api/admin usa a mesma autenticação)
- Configure ADMIN_USER, ADMIN_PASSWORD e SESSION_SECRET nas variáveis de ambiente da Vercel, Production. SESSION_SECRET deve ser uma chave aleatória privada de pelo menos 32 caracteres.
- Sessão assinada de 8 horas, cookie HttpOnly/Secure/SameSite=Strict. Senha e segredo nunca são enviados ao navegador. A troca de senha, usuário ou segredo invalida sessões anteriores. A proteção de tentativas de login é local à instância da função; para proteção distribuída, configure rate limiting na Vercel.
- Cadastros e aprovações ainda são locais (IndexedDB) no navegador usado pelo administrador. Exporte catalog.json e publique na raiz do repositório para disponibilizar o catálogo aos clientes. Não coloque dados pendentes no repositório público.
- Teste: abra /admin em janela anônima, verifique credenciais incorretas, login correto, sair e acesso direto /api/admin. A aba Admin não deve existir no catálogo público.

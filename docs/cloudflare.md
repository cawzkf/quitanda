# Publicar o Quitanda no Cloudflare

O código já contém Worker, banco D1, migrações, rotas da API e configuração de assets. Nenhum recurso remoto foi criado e nenhuma versão foi publicada durante o desenvolvimento.

## Relação com a AWS

| Necessidade | Referência na AWS | Usado no Quitanda |
| --- | --- | --- |
| API e regras no servidor | Lambda + API Gateway | Workers |
| Interface e arquivos públicos | S3 + CloudFront | Workers Static Assets |
| Banco relacional gerenciado | RDS | D1, com semântica SQLite |
| Arquivos privados, se forem necessários depois | S3 | R2, ainda não necessário |

A comparação é funcional; D1 não é uma instância PostgreSQL/MySQL. Nesta versão os extratos são lidos no navegador e apenas os lançamentos são persistidos, então não é necessário criar R2.

## Desenvolvimento

```powershell
cd app
npm ci
npm run dev
```

Abra http://127.0.0.1:5173/. A API usa 8787. O banco emulado local é independente do banco que será criado na nuvem. Contas e dados de teste locais não são publicados por `wrangler deploy`.

## Primeira publicação

1. Acesse ou crie a conta Cloudflare responsável pelo projeto.
2. Na pasta `app`, autentique o Wrangler:

   ```powershell
   npx wrangler login
   ```

3. Crie o banco remoto:

   ```powershell
   npx wrangler d1 create quitanda
   ```

4. Copie o `database_id` retornado para o binding `DB` de `app/wrangler.jsonc`, substituindo o UUID preenchido com zeros. Mantenha `database_name` como `quitanda`.
5. Aplique as migrações no banco remoto:

   ```powershell
   npm run db:remote
   ```

6. Publique quando estiver pronto:

   ```powershell
   npm run deploy
   ```

O script verifica se o banco foi configurado, executa os dois typechecks e o build e então publica o Worker junto com os assets de `dist`. O Wrangler retorna o endereço da versão publicada.

Se o nome do Worker já estiver sendo usado na sua conta, ajuste `name` na configuração. Um domínio próprio pode ser associado depois. Não inclua credenciais em arquivos versionados nem envie tokens pelo chat.

## Atualizações posteriores

```powershell
npm run build
npm run lint
npm test
npm run test:e2e
npm run db:remote
npm run deploy
```

Aplique migrações antes de publicar código que dependa delas. O comando de migração só executa migrações pendentes. O banco existente não é substituído pelo conteúdo local.

Para validar apenas o empacotamento, sem publicar:

```powershell
npm run build
npx wrangler deploy --dry-run --outdir .wrangler/dry-run
```

## Rotas e acesso

- Frontend e API ficam no mesmo domínio.
- `/api` e `/api/*` executam o Worker antes do fallback da SPA.
- A API usa respostas JSON e retorna erros próprios, inclusive 401, 403, 404 e 409.
- As rotas do navegador usam `#`; o convite fica no fragmento da URL e não é enviado nos access logs do servidor.
- Cookies de sessão são HttpOnly e SameSite=Lax, com Secure em HTTPS.
- Respostas de API usam `Cache-Control: no-store`.
- Headers dos arquivos públicos ficam em `app/public/_headers`.
- Datas financeiras seguem America/Manaus; a apresentação usa pt-BR.

## Proteção da implementação

O navegador recebe o JavaScript da interface e seus arquivos públicos. A hospedagem não torna esse código secreto. As regras financeiras e consultas ao banco ficam em `app/worker/` e não entram no bundle do frontend. Isso preserva a implementação do servidor, mas não impede que alguém observe o comportamento do aplicativo.

A integração bancária opcional usa os Workers Secrets `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`, sem prefixo `VITE_`. `PLUGGY_SANDBOX` é uma configuração do servidor e usa testes sintéticos por padrão. Para webhooks autenticados, configure também `PLUGGY_WEBHOOK_SECRET`; sem ele, use sincronização manual e o agendamento de lotes a cada hora. A instalação, o consentimento e os limites estão descritos em [Open Finance](open-finance.md). Não coloque PDFs, documentos pessoais, banco local ou credenciais dentro de `public/`. A aplicação continua funcionando com importação manual quando a integração não está configurada.

## Limites e referências

O piloto usa autenticação própria com senha, sem recuperação/verificação por e-mail. Validar o fluxo de identidade antes de abrir inscrições amplamente. O custo de scrypt deve ser medido no plano Workers escolhido; não foi prometido funcionamento de autenticação dentro do limite de CPU de um plano gratuito.

Preços e limites dependem do plano e do consumo; não foi estimado custo mensal.

- [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [SPA e roteamento](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
- [D1](https://developers.cloudflare.com/d1/)
- [Migrações D1](https://developers.cloudflare.com/d1/reference/migrations/)
- [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

# Publicar num servidor próprio (VPS)

O mesmo código da API roda fora do Cloudflare Workers com o servidor Node em `app/node/`. O D1 vira um arquivo SQLite no disco, o cron da Pluggy vira um timer de hora em hora e o front é servido pelo próprio servidor. Tudo sobe com Docker.

O acesso público passa por um **Cloudflare Tunnel**: o servidor não abre porta nenhuma, não disputa as portas 80/443 com outros projetos e o HTTPS fica por conta do Cloudflare.

## Pré-requisitos

- Domínio com o DNS no Cloudflare (plano Free).
- Servidor com Docker e Docker Compose. O app usa até 384 MB de RAM e o túnel até 128 MB.
- Acesso ao código no servidor (`git clone` do repositório remoto).

## Primeira instalação

No servidor:

```bash
git clone <url-do-repositório> quitanda
cd quitanda/app
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production
```

Em `.env.production`:

| Variável | Valor |
| --- | --- |
| `QUITANDA_PUBLIC_ORIGIN` | Endereço público exato, por exemplo `https://app.seudominio.com.br`. O login recusa pedidos de outra origem. |
| `QUITANDA_CLIENT_IP_HEADER` | `cf-connecting-ip`. Só é seguro porque todo acesso chega pelo túnel; a porta 8787 fica presa em `127.0.0.1`. |
| `PLUGGY_*` | Credenciais da Pluggy, se houver. Sem elas, o Open Finance fica desativado e a importação manual continua funcionando. |
| `QUITANDA_BACKUP_KEEP` | Opcional. Quantas cópias diárias guardar (padrão 14). `0` desliga o backup. |

### Túnel

1. No Cloudflare: **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**. Dê um nome (por exemplo `quitanda`) e copie o token mostrado no comando de instalação.
2. Em **Public hostnames**, adicione `app.seudominio.com.br` apontando para o serviço `http://quitanda:8787`.
3. No servidor, grave o token em `app/.env` (lido só pelo Compose, fora do Git):

```bash
echo "TUNNEL_TOKEN=<token>" > .env
chmod 600 .env
```

### Subir

```bash
docker compose --profile tunnel up -d --build
docker compose ps
docker compose logs --tail 20 quitanda
```

Na primeira subida o log mostra `Applied migrations: ...`. Depois disso, abra o endereço público e crie as contas.

Se a Pluggy estiver configurada, o webhook é `https://app.seudominio.com.br/api/banking/webhook`.

## Atualizar

```bash
cd quitanda
git pull
cd app
docker compose --profile tunnel up -d --build
docker compose logs --tail 20 quitanda
```

As migrações novas são aplicadas sozinhas ao subir. O banco fica no volume `quitanda-data` e não é afetado pelo rebuild.

## Backup

O servidor grava uma cópia consistente do banco por dia em `/data/backups/quitanda-AAAA-MM-DD.sqlite`, dentro do volume, e mantém as 14 mais recentes. A cópia é feita com `VACUUM INTO`, sem parar o app.

Essas cópias ficam no mesmo disco do servidor: protegem contra erro de uso, não contra perda do servidor. Para ter uma cópia fora dele, copie a pasta periodicamente:

```bash
docker compose cp quitanda:/data/backups ./backups
```

e leve `./backups` para outro lugar (por exemplo `scp` para o seu computador).

### Restaurar

```bash
docker compose stop quitanda
docker compose run --rm --no-deps --entrypoint sh quitanda -c \
  "cp /data/backups/quitanda-AAAA-MM-DD.sqlite /data/quitanda.sqlite && rm -f /data/quitanda.sqlite-wal /data/quitanda.sqlite-shm"
docker compose start quitanda
```

## Conferir

```bash
docker compose ps
curl -s http://127.0.0.1:8787/api/health
docker compose exec quitanda ls -la /data/backups
```

`docker compose ps` mostra `healthy` quando a API responde.

## Rodar sem Docker (desenvolvimento)

```powershell
cd app
npm run build
npm run build:node
$env:QUITANDA_PUBLIC_ORIGIN = 'http://127.0.0.1:8787'
npm run start:node
```

O banco fica em `app/data/`. Para os testes de navegador usarem esse servidor no lugar do wrangler, suba-o na porta 8787 com `QUITANDA_PUBLIC_ORIGIN=http://127.0.0.1:5173` e `QUITANDA_CLIENT_IP_HEADER=cf-connecting-ip`, e o Vite com `npm run dev:ui`.

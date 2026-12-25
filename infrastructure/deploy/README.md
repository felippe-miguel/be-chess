# Deploy numa VM

Caddy (HTTPS), web, API e Postgres, definidos em `docker-compose.prod.yml`. As
imagens são construídas pelo GitHub Actions (tag `v*`), nunca na VM. Todos os
comandos abaixo rodam na raiz do repositório clonado na VM.

## Preparar a VM (Ubuntu)

1. Docker e compose: `curl -fsSL https://get.docker.com | sudo sh`, depois
   `sudo usermod -aG docker $USER` e entrar de novo.
2. Firewall, no provedor e na máquina: só SSH, 80 e 443.
   `sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable`
   (portas publicadas pelo Docker ignoram o ufw; aqui só o Caddy publica).
3. Em VM de 1 GB, criar 1–2 GB de swap.
4. Apontar o DNS do domínio para o IP da VM.

## Primeiro deploy

```sh
git clone <url-do-repositorio> bechess && cd bechess
cp infrastructure/deploy/.env.example infrastructure/deploy/.env
chmod 600 infrastructure/deploy/.env   # e preencha
bash infrastructure/deploy/deploy.sh v1.0.0
```

Pacote privado no GHCR exige antes `docker login ghcr.io` com um token
`read:packages`.

## Convite e senha

```sh
alias dc='docker compose -f docker-compose.prod.yml --env-file infrastructure/deploy/.env'
dc exec api node dist/admin.mjs create-invite --days 7
dc exec api node dist/admin.mjs reset-password pessoa@example.com
```

## Backup

`bash infrastructure/deploy/backup.sh` grava um dump e apaga os excedentes. Para
a cópia fora da VM, instale o `rclone`, rode `rclone config` e preencha
`RCLONE_REMOTE` (a retenção no destino é configurada lá). No `crontab -e`:

```
30 4 * * * bash $HOME/bechess/infrastructure/deploy/backup.sh >>$HOME/backup.log 2>&1
```

Confira de tempos em tempos com `bash infrastructure/deploy/test-restore.sh`.
Para restaurar de verdade: `bash infrastructure/deploy/restore.sh <arquivo>`.

## Atualizar e voltar versão

`git pull` e `bash infrastructure/deploy/deploy.sh <tag>`. Se a versão nova não
ficar saudável, o script volta à anterior sozinho. Para voltar à mão, rode-o com
a tag antiga. Migrations não são desfeitas: se a versão antiga não funcionar com
o banco novo, restaure o backup feito antes do deploy.

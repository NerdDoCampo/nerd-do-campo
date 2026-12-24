# Nerd do Campo

Sistema gratuito para organizar time de futebol amador/pelada:
presença, sorteio, partidas, artilharia, mensalidades e caixa.
Produção: https://nerddocampo.com.br · Dev: https://nerd-do-campo-dev.vercel.app

## Stack

React 18 (Create React App) + Supabase (Postgres, Auth, Storage,
Edge Functions), hospedagem na Vercel. Node 24.x (`engines` no
`package.json`).

## Como rodar

```bash
npm ci
npm start          # desenvolvimento
CI=true npm test -- --watchAll=false --coverage
CI=true npm run build
```

## Onde estão as coisas

- `src/` — telas (público, Admin, Super, Confirmar, Craque, Conheça)
  e testes (`*.test.js` ao lado do código).
- `docs/banco/` — estrutura do banco versionada (snapshot + deltas
  SQL por versão, ordem e decisões do dono no README da pasta).
- `docs/manuais/` — manuais do usuário (PT/EN/ES) e do Super,
  regenerados a cada versão por `gerar_manuais.py` (manifest de hash).
- `docs/ci/` — como o CI e a trava de deploy funcionam.
- `scripts/` — contrato tela×banco, trava de deploy, ensaio da cadeia
  SQL, conferência banco vivo × cadeia e backup diário criptografado (retenção 14).
- `supabase/` — Edge Functions e restauração.

## Processo

Branch por versão → CI → dev → bateria → sim do dono → produção.
Nada vai para produção sem o sim do dono. Delta SQL de cada versão é
idempotente, ensaiado no CI (`scripts/ensaiar-sql.sh`) e aplicado no
dev antes de produção.

A Vercel no plano Hobby aceita 100 deploys/dia em janela móvel de
24h (os dois projetos somam, inclusive os cancelados pelo
`ignoreCommand`). Se o status do commit no GitHub disser
"Deployment rate limited", é cota, não código: esperar a janela
liberar e disparar com um commit real mínimo, sem `--force-empty`.

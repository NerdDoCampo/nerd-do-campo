# CI (integração contínua)

Ativo em `.github/workflows/ci.yml`: push em qualquer branch e pull
request rodam os dois jobs. Push novo cancela a rodada anterior da
mesma branch/PR; push e PR da mesma branch caem no mesmo grupo de
concurrency (v1.112, B4), então o mesmo commit não roda em dobro —
sobrevive a rodada mais nova. `permissions: contents: read`.

## Job `testes-e-build`

- `npm ci` (lockfile), manuais na versão do `package.json`, contrato
  tela×banco (`scripts/validar-contrato.mjs`: colunas de
  select/filtros/order/on_conflict, embeds com FK, chaves de
  insert/update e argumentos de RPC contra o schema ordenado de
  `docs/banco` — snapshot de produção + deltas na ordem do ensaio;
  dinâmico só pela allowlist contada do script, fail-closed) +
  testes do validador e da trava de deploy (`node --test
  scripts/validar-contrato.test.mjs scripts/trava-deploy.test.mjs`,
  negativos de rename de coluna/argumento e de CI vermelho), manifest de hashes dos
  manuais (`scripts/validar-manuais.mjs`, sem `--atualizar`: o manifest
  só é gerado por `docs/manuais/gerar_manuais.py` junto com os PDFs).
- Parse (pglast pinado **com hash**, `scripts/requirements.txt` +
  `--require-hashes`) de todos os SQL versionados.
- Trava de pins (`scripts/validar-pins.mjs`, v1.112 B3): imagem do
  Postgres por tag+digest, pglast com hash e `xlsx` com integrity no
  lockfile; regredir qualquer um quebra aqui. Testes dela e do
  manifest de manuais (entrada extra no manifest também quebra, B2)
  rodam no `node --test` dos scripts.
- Artefatos (v1.112, B4): `coverage/coverage-summary.json` e o audit
  high sobem como artefato do run (14 dias, mesmo com falha).
- Edge Functions: `deno lint` + `deno check` nas 5 funções + `deno test`
  das recusas (`supabase/functions/recusas.test.ts`).
- Testes de lógica sem rede dos scripts de processo:
  `conferir-banco-vivo.test.py` (conferência por conteúdo completa,
  v1.110), `backup_semanal.test.py` e `e2e-rls-dev.test.py`.
- `npm audit`: **critical bloqueia**; high é aviso no resumo (CRA
  encerrado, teto assumido do dono) + Dependabot.
- Testes com **cobertura mínima travada** (threshold no `package.json`,
  abaixo do medido; v1.109: medido 92,07/83,00/91,16/94,26
  statements/branches/functions/lines, trava global 91/82/90/93 +
  trava por arquivo nos fracos históricos: configuracao, Confirmar,
  Craque, Admin, publico, Conheca, acompanhar, modalAcessivel) e
  build com warning virando erro.
- Contrato também cobre as Edge Functions (cadeias supabase-js
  `.from()`/`.rpc()` + fetch REST) e, parcial, as chaves jsonb de
  `p_dados`/`p_linhas` contra as chaves lidas no corpo SQL (v1.97).
- **Trava de deploy (v1.97, C4):** branch protection/required checks
  em `main` exigem permissão Administration no token GitHub (o atual
  tem Contents/Workflows; PUT protection e POST rulesets retornam
  403, testado em 2026-12-21). A trava equivalente é
  `scripts/trava-deploy.mjs` como `ignoreCommand` da Vercel: em
  produção espera `testes-e-build` + `sql-executado` verdes no commit
  e pula o deploy (fail-closed) se vermelho/cancelado/timeout.
  Escape do dono: `TRAVA_DEPLOY=off` nas envs da Vercel. Se um dia o
  dono conceder Administration ou ativar required checks no GitHub,
  a trava do script vira redundante (pode ficar).
- Pins: actions por SHA (checkout/setup-node/setup-deno/upload-artifact),
  Node exato, Deno exato, pglast exato com hash, Postgres por
  tag+digest. Dependabot cobre npm, actions e pip (`/scripts`);
  Deno e a imagem do Postgres são atualização manual (ao trocar a
  tag, pegar o digest novo no registry e trocar os dois juntos).
- `xlsx` vem por tarball do CDN da SheetJS
  (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`): é a
  distribuição oficial da versão 0.20.x (não vai pro npm). O que trava
  o conteúdo é o `integrity` sha512 no `package-lock.json`, conferido
  pelo `npm ci` — tarball trocado no CDN reprova a instalação, e a
  trava de pins reprova se o integrity sumir ou divergir da URL.
  Dependabot não atualiza URL de tarball: versão nova do xlsx é troca
  manual da URL no `package.json` + `npm install` p/ regerar o
  lockfile, conferindo a versão no site da SheetJS antes.

## Job `sql-executado`

Postgres efêmero (imagem pinada) executando a cadeia de restauração:
stubs do Supabase → snapshot de produção → seed → deltas na ordem até o
atual → reaplicação do delta novo (idempotência), tudo com
`ON_ERROR_STOP=1` (`scripts/ensaiar-sql.sh`). No fim, asserts que
falham: contagens mínimas de tabelas/policies/funções, RLS ligado em
todas as tabelas públicas, coluna/constraint do delta atual, policy
pública com filtro `interno` e views wrapper legíveis por `anon`
filtrando público/aprovado (views `_base` sem leitura anon).

## Workflow `e2e-dev` (v1.110, semanal desde a v1.111)

`.github/workflows/e2e-dev.yml` (agendado semanal + `workflow_dispatch`,
não roda no push): E2E real de RLS contra o banco **dev** via REST/Auth
(`scripts/e2e-rls-dev.py`, 17 cenários anon/authenticated/demo; o
resumo separa PASS/SKIP/FAIL, SKIP não conta como ok).
Exige secrets `E2E_*` só do dev no GitHub (lista no arquivo do
workflow); sem eles o job falha dizendo o que falta, e o script
recusa o ref de produção. Limite honesto: não é trava de merge —
regressão de RLS aparece em até 7 dias, na rodada agendada. A
conferência banco vivo completa (grants de coluna, buckets, default
ACL, Auth, Edge × repo) roda no cron semanal da máquina do dono
(`scripts/conferir-banco-vivo.py`), também fora do CI por exigir o
conector Supabase.

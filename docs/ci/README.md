# CI (integração contínua)

Ativo em `.github/workflows/ci.yml`: push em qualquer branch e pull
request rodam os quatro jobs (`testes-e-build`, `sql-executado`,
`e2e-navegador`, `e2e-rls-dev`). Push novo cancela a rodada anterior da
mesma branch/PR; push e PR da mesma branch caem no mesmo grupo de
concurrency (v1.112, B4), então o mesmo commit não roda em dobro —
sobrevive a rodada mais nova. `permissions: contents: read`.

## Job `testes-e-build`

- `npm ci` (lockfile), versão ancorada (`scripts/validar-versao.mjs`,
  v1.113 B2+B3 + v1.125 B7: fallback hardcoded dos 3 arquivos do src,
  `CACHE_NAME` do sw.js, `<title>` dos 4 manuais, carimbo do ensaio
  SQL, carimbo do último delta da cadeia e versão do
  `package-lock.json` na versão do `package.json` —
  substituiu os greps substring), contrato
  tela×banco (`scripts/validar-contrato.mjs`: colunas de
  select/filtros/order/on_conflict, embeds com FK, chaves de
  insert/update e argumentos de RPC contra o schema ordenado de
  `docs/banco` — snapshot de produção + deltas na ordem do ensaio;
  dinâmico só pela allowlist contada do script, fail-closed; a cadeia
  SQL vem da fonte única `docs/banco/cadeia.json`, v1.113 A1) +
  testes dos scripts de processo (`node --test` de
  validar-contrato/cadeia-banco/conferir-deploy/trava-deploy/
  validar-manuais/validar-pins/validar-versao/validar-bundle/
  importar-cidades-ibge/podar-i18n/validar-raiz/sw/e2e-navegador/mudanca-banco `.test.mjs`,
  negativos de rename, lista hardcoded, chunk 404, CI vermelho, pin
  frouxo, versão esquecida, SQL na raiz, SW lento/offline e contagem
  IBGE fora da faixa), manifest de hashes dos
  manuais (`scripts/validar-manuais.mjs`, sem `--atualizar`: o manifest
  só é gerado por `docs/manuais/gerar_manuais.py` junto com os PDFs).
- Parse (pglast pinado **com hash**, `scripts/requirements.txt` +
  `--require-hashes`) de todos os SQL versionados.
- Trava de pins (`scripts/validar-pins.mjs`, v1.112 B3 + v1.113 B1):
  imagem do Postgres por tag+digest, `--require-hashes` na linha do
  pip (comentário não conta), pglast com hashes completos, `xlsx`
  obrigatoriamente tarball https com integrity (voltar p/ npm quebra),
  todo `uses:` dos workflows por SHA de 40 hex, Deno exato e gerador
  de manuais pinado (`scripts/requirements-manuais.txt`).
- Artefatos (v1.112, B4): `coverage-summary.json`,
  `coverage-final.json` (detalhe por linha, v1.113) e o audit high
  sobem como artefato do run (14 dias, mesmo com falha).
- Edge Functions: `deno lint` + `deno check` nas 5 funções + `deno test`
  das recusas (`supabase/functions/recusas.test.ts`).
- Testes de lógica sem rede dos scripts de processo:
  `conferir-banco-vivo.test.py` (conferência por conteúdo completa,
  v1.110), `backup_semanal.test.py`, `e2e-rls-dev.test.py` e
  `push-helpers.test.py` (v1.125 A1: recusas dos helpers de push —
  branch local exata `dev`/`main`, árvore limpa, base coerente,
  `--dry-run`; helper mora fora do repo, no CI o teste pula com
  aviso e a prova roda na máquina do dono). Fluxo de push desde a
  v1.125: trabalho na branch da versão, fast-forward para a branch
  local `dev` (teste) ou `main` (produção, só com o sim do dono) e
  push a partir dela — branch errada/árvore suja recusa antes da API.
- `npm audit`: **critical bloqueia**; high é aviso no resumo (CRA
  encerrado, teto assumido do dono) + Dependabot.
- Testes com **cobertura mínima travada** (threshold no `package.json`
  — é a fonte da trava, não este README; medido na v1.121:
  93,35/84,43/92,81/95,70 statements/branches/functions/lines,
  trava global no `package.json` + trava por arquivo nos fracos
  históricos: configuracao, Confirmar, Craque, Admin, publico,
  Conheca, acompanhar, modalAcessivel) e build com warning virando
  erro.
- Raiz sem SQL solto (`scripts/validar-raiz.mjs`, v1.116 M1): nenhum
  `*.sql` na raiz do repo — SQL versionado mora em `docs/banco`
  (`*.sql.txt` dentro/fora da cadeia); cópia histórica na raiz (já
  aconteceu via cherry-pick em `main`/`dev`) quebra o CI.
- Orçamento de bundle (`scripts/validar-bundle.mjs build`, v1.115 +
  v1.116 B1): main/total JS/total CSS/shell pré-cacheado/público
  (build fora de `static/`: manuais PDF, ícones, `sw.js`) e total
  geral gzip, tetos ~10% sobre o medido no script; sourcemap em
  qualquer canto do build quebra.
- Contrato também cobre as Edge Functions (cadeias supabase-js
  `.from()`/`.rpc()` + fetch REST) e, parcial, as chaves jsonb de
  `p_dados`/`p_linhas` contra as chaves lidas no corpo SQL (v1.97).
- **Trava de deploy (v1.97, C4):** branch protection/required checks
  em `main` exigem permissão Administration no token GitHub (o atual
  tem Contents/Workflows; PUT protection e POST rulesets retornam
  403, testado em 2026-12-21). A trava equivalente é
  `scripts/trava-deploy.mjs` como `ignoreCommand` da Vercel: em
  produção espera `testes-e-build` + `sql-executado` + `e2e-navegador`
  + `e2e-rls-dev` (v1.121) verdes no commit
  e pula o deploy (fail-closed) se vermelho/cancelado/timeout.
  Escape do dono: `TRAVA_DEPLOY=off` nas envs da Vercel (desde a
  v1.113 grita ALERTA no log do build; fetch da API com timeout de
  15s e paginação dos check-runs). Se um dia o
  dono conceder Administration ou ativar required checks no GitHub,
  a trava do script vira redundante (pode ficar).
- Pins: actions por SHA (checkout/setup-node/setup-deno/upload-artifact,
  conferido pela trava em todos os workflows), Deno exato, pglast
  exato com hash, Postgres por tag+digest. **Node é faixa `24.x`**
  (não exato — corrigido na v1.113; `engines` idem) e o runner é
  `ubuntu-latest` flutuante. Dependabot cobre npm, actions e pip
  (`/scripts`); Deno e a imagem do Postgres são atualização manual
  (ao trocar a tag, pegar o digest novo no registry e trocar os
  dois juntos).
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

Postgres efêmero (imagem pinada) executando a cadeia de restauração
da fonte única `docs/banco/cadeia.json` (v1.113, A1): stubs do
Supabase → snapshot → seed → **dado sujo** plausível de produção
(`scripts/ensaio-dado-sujo.sql.txt`, v1.124 M5: temporada com datas
invertidas igual às 2 de produção, craque de outro time, link de
token curto, telefone/valor nas colunas velhas) → deltas na ordem
até o atual → **reaplicação da cadeia inteira** (todos os deltas,
não só o último) e do seed, tudo com `ON_ERROR_STOP=1`
(`scripts/ensaiar-sql.sh`). Asserts e fixture de resposta rodam
depois da reaplicação, sobre o estado final. No fim,
asserts que falham: contagens com piso perto do real
(tabelas/views/funções/policies/triggers/buckets/seed/sequences),
RLS ligado em todas as tabelas públicas, asserts dos deltas
(incl. v1.112: 10 views `_base` com `security_invoker` e constraints
validadas — com o dado sujo, a guardada `ck_temporada_datas` segue
**não** validada e a linha invertida sobrevive, provando a guarda),
policy pública com filtro `interno` e views wrapper legíveis por
`anon` filtrando público/aprovado. A fixture de resposta
(`scripts/fixture-resposta.sql.txt`) gera a resposta real de 29
chaves de RPC (v1.124 M2: leituras Super/admin + retornos com chave
lida; escrita com retorno ignorado declarada fora em
`contrato-resposta.json`, inventário das 42 RPCs da tela em
`validar-resposta.test.py`) e valida contra o contrato. Limite:
dado sujo é sintético — não prova delta contra o dado **real** de
produção (restauração com backup real segue local).

## Job `e2e-navegador` (v1.117, auditoria v1.115 cruzamento M2)

Smoke de navegador real (Playwright/Chromium headless shell) contra o
build local servido por `e2e/servidor.mjs` (fallback de SPA igual à
Vercel), rodando a cada push: conheça + service worker registrado +
demo→login, rota inexistente 404, confirmar presença de ponta a
ponta (escolher nome → vou → registrado, corpo da RPC conferido),
link inválido explicado, voto do craque de ponta a ponta e login do
admin com credencial errada e login autenticado salvando jogador
(v1.120, corpo da escrita conferido). A API é interceptada na rede
(`e2e/apoio.js`): o build do job usa
`REACT_APP_SUPABASE_URL=https://e2e.supabase.co` e chave falsa —
nenhum segredo, nenhum banco tocado, recurso externo abortado
(hermético); chamada não declarada responde 500 e reprova o cenário
(v1.124 M4: match de rota exato, `console.error`, resposta ≥500 e
request falhada da API/local reprovam; mocks de RPC em
`e2e/mocks-rpc.json` validados contra o contrato de resposta).
Os 7 cenários rodam em **desktop e mobile** (390×844, touch —
projetos no `playwright.config.js`); WebKit/Safari segue fora
(custo de CI p/ sistema gratuito).
Cenário pulado não sai verde: `forbidOnly`, retries 0, trava
`scripts/e2e-navegador.test.mjs` (sem `.skip`/`.only`, mínimo de
cenários, job sem `continue-on-error` nem `secrets.`) e o job entra
na trava de deploy. Local: build com as envs falsas acima +
`npm run test:e2e` (antes, `npx playwright install --only-shell
chromium`). O que ele NÃO prova: RLS/isolamento real (segue no
`e2e-dev` semanal contra o dev) nem dado real de produção.

## Workflow `e2e-dev` (v1.110, semanal desde a v1.111)

`.github/workflows/e2e-dev.yml` (agendado semanal + `workflow_dispatch`,
não roda no push): E2E real de RLS contra o banco **dev** via REST/Auth
(`scripts/e2e-rls-dev.py`, 24 cenários anon/authenticated/demo; o
resumo separa PASS/SKIP/FAIL e, desde a v1.113, SKIP de cenário
obrigatório **falha** a rodada — demo fora do ar não sai verde).
Exige secrets `E2E_*` só do dev no GitHub (lista no arquivo do
workflow); sem eles o job falha dizendo o que falta, e o script
recusa o ref de produção. Desde a v1.121 o mesmo E2E roda **na
trava**: job `e2e-rls-dev` do `ci.yml` em todo push/PR — sem
mudança de banco passa direto com aviso; com mudança em
`docs/banco/`, `supabase/`, no próprio E2E ou no `ci.yml`
(v1.122: diff contra o `before` do push/base do PR via
`scripts/mudanca-banco.mjs`, não só o último commit), executa
contra o dev antes do build de produção. Desde a v1.125 (A2) o
primeiro cenário confere `versao_banco` do dev == versão do
`package.json` do commit (`E2E_VERSAO_MODO=igual` na trava;
`minima` no semanal, onde o dev pode estar à frente da `main`):
delta esquecido no dev reprova, não sai verde sobre schema velho.
O semanal segue como
rede de fundo (pega mudança fora do repo, ex.: painel). A
conferência banco vivo completa (grants de coluna, buckets, default
ACL, Auth, Edge × repo) roda no cron semanal da máquina do dono
(`scripts/conferir-banco-vivo.py`), também fora do CI por exigir o
conector Supabase.

## Workflow `conferir-deploy` (vigia, v1.113)

Depois do CI verde de `main`/`dev`, `scripts/conferir-deploy.mjs`
confere o domínio por ~25min: versão do `/sw.js` ≥ a do commit,
página com raiz, **todos** os chunks `.js/.css` do asset-manifest
baixando, bundle com o projeto Supabase do ambiente e anon key
extraível, e a API pública do Supabase respondendo dado
(`tipo_time` com a anon do bundle, ou secret de leitura por ambiente
`SUPABASE_ANON_KEY_LEITURA_MAIN`/`_DEV` se o dono cadastrar).
Desde a v1.122 (cruzamento M3) o vigia também exige o carimbo
`config_sistema.versao_banco` (só cobrado de commit ≥ 1.122.0, p/
não alarmar a produção v1.121 antes da promoção) e sonda Edge sem
token esperando 401/403 (404 = Edge não deployada): delta/Edge
esquecidos na janela de promoção não passam verdes. Desde a
v1.125 (cruzamento B2) a sonda cobre as **5 Edge** e o carimbo tem
que ser **igual** à versão servida no `sw.js` (antes `≥` mascarava
promoção parcial); versão servida maior que a do commit passa como
superada desde que front e banco estejam na mesma versão.
Falhou = e-mail do GitHub. Lógica testada sem rede em
`scripts/conferir-deploy.test.mjs` (CI de push).

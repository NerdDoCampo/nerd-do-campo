# CI (integração contínua)

Ativo em `.github/workflows/ci.yml`: push em qualquer branch e pull
request rodam os dois jobs. Push novo cancela a rodada anterior da
mesma branch/PR. `permissions: contents: read`.

## Job `testes-e-build`

- `npm ci` (lockfile), manuais na versão do `package.json`, contrato
  tela×banco (`scripts/validar-contrato.mjs`: colunas de
  select/filtros/order/on_conflict, embeds com FK, chaves de
  insert/update e argumentos de RPC contra o schema ordenado de
  `docs/banco` — snapshot de produção + deltas na ordem do ensaio;
  dinâmico só pela allowlist contada do script, fail-closed) +
  testes do validador (`node --test
  scripts/validar-contrato.test.mjs`, negativos de rename de
  coluna/argumento), manifest de hashes dos
  manuais (`scripts/validar-manuais.mjs`, sem `--atualizar`: o manifest
  só é gerado por `docs/manuais/gerar_manuais.py` junto com os PDFs).
- Parse (pglast pinado) de todos os SQL versionados.
- Edge Functions: `deno lint` + `deno check` nas 4 funções + `deno test`
  das recusas (`supabase/functions/recusas.test.ts`).
- `npm audit`: **critical bloqueia**; high é aviso no resumo (CRA
  encerrado, teto assumido do dono) + Dependabot.
- Testes com **cobertura mínima travada** (threshold no `package.json`,
  abaixo do medido; v1.91: medido 24,55/22,06/23,08/28,22, trava
  23/20/21/26) e build com warning virando erro.
- Pins: actions por SHA (checkout/setup-node/setup-deno), Node exato,
  Deno exato, pglast exato.

## Job `sql-executado`

Postgres efêmero (imagem pinada) executando a cadeia de restauração:
stubs do Supabase → snapshot de produção → seed → deltas na ordem até o
atual → reaplicação do delta novo (idempotência), tudo com
`ON_ERROR_STOP=1` (`scripts/ensaiar-sql.sh`). No fim, asserts que
falham: contagens mínimas de tabelas/policies/funções, RLS ligado em
todas as tabelas públicas, coluna/constraint do delta atual, policy
pública com filtro `interno` e views wrapper legíveis por `anon`
filtrando público/aprovado (views `_base` sem leitura anon).

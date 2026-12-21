#!/usr/bin/env bash
# v1.89 ensaio de restauracao: snapshot producao v1.74 + seed + deltas na
# ordem, num Postgres efemero (CI) com stubs do Supabase. Falha = cadeia
# quebrada. Uso: PSQL="psql -h ... -U ... -d ..." bash scripts/ensaiar-sql.sh
set -euo pipefail
PSQL=${PSQL:-psql}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# Extensoes gerenciadas pelo Supabase nao existem no Postgres puro:
# pg_net/supabase_vault saem (stub cobre o trigger); pgcrypto/uuid-ossp
# nao sao usados pelas funcoes (gen_random_uuid e do nucleo desde o PG13).
sed -e '/^create extension/d' -e 's/, maintain//g' \
    docs/banco/schema-producao.sql.txt > "$TMP/snapshot.sql"

rodar() {
  echo "== $1"
  sed -e 's/__NOTIFICACAO_SECRET__/ensaio-ci/g' \
      -e 's/<PROJECT-REF>/ensaio/g' \
      -e 's/<SUBSTITUIR-TOKEN-NA-RESTAURACAO>/ensaio/g' "$1" > "$TMP/atual.sql"
  $PSQL -v ON_ERROR_STOP=1 -q -f "$TMP/atual.sql"
}

rodar scripts/ensaio-sql-bootstrap.sql.txt
rodar "$TMP/snapshot.sql"
rodar docs/banco/seed.sql.txt
for d in v175-integridade v176-transacoes v178-performance v180-negociados \
         v181-seguranca v1811-p0-vitrine v182-numero-nao-mente \
         v184-banco-reproduzivel v185-autocadastro-freio v186-leitura-modulo \
         v1861-fechamento-fino v187-porta-entrada v1871-bateria-dev \
         v188-fechamento v189-fechamento; do
  rodar "docs/banco/$d.sql.txt"
done
# Idempotencia do delta novo: reaplicar nao pode quebrar.
rodar docs/banco/v189-fechamento.sql.txt
$PSQL -v ON_ERROR_STOP=1 -q -t -c \
  "select 'tabelas_public=' || count(*) from pg_tables where schemaname='public';"
$PSQL -v ON_ERROR_STOP=1 -q -t -c \
  "select 'coluna_interno=' || count(*) from information_schema.columns where table_schema='public' and table_name='time' and column_name='interno';"
echo "ENSAIO_SQL_OK"

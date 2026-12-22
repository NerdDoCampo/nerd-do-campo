#!/usr/bin/env bash
# v1.89/v1.90 ensaio de restauracao: snapshot producao v1.74 + seed + deltas na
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
         v188-fechamento v189-fechamento v190-fechamento v198-bordas v199-medios \
         v1100-processo v1102-contato-admins v1103-contato-email \
         v1104-fechamento-contato v1105-medios-contato \
         v1108-medios-auditoria; do
  rodar "docs/banco/$d.sql.txt"
done
# Idempotencia do delta novo: reaplicar nao pode quebrar.
rodar docs/banco/v1108-medios-auditoria.sql.txt
# v1.90 asserts que FALHAM (antes era so impressao): contagens, RLS,
# policy/funcao com interno, e filtro das views wrapper anon
# (toda view legivel por anon filtra publico/aprovado; _base sem anon).
$PSQL -v ON_ERROR_STOP=1 -q <<'SQL'
do $$
declare n int;
begin
  select count(*) into n from pg_tables where schemaname='public';
  if n < 46 then raise exception 'tabelas_public=% (esperado >=46)', n; end if;
  select count(*) into n from pg_tables where schemaname='public' and rowsecurity=false;
  if n <> 0 then raise exception 'tabelas sem RLS: %', n; end if;
  select count(*) into n from pg_policies where schemaname='public';
  if n < 120 then raise exception 'policies=% (esperado >=120)', n; end if;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
   where ns.nspname='public';
  if n < 50 then raise exception 'funcoes=% (esperado >=50)', n; end if;
  select count(*) into n from information_schema.columns
   where table_schema='public' and table_name='time' and column_name='interno';
  if n <> 1 then raise exception 'coluna_interno=% (esperado 1)', n; end if;
  if not exists (select 1 from pg_constraint where conname='ck_time_interno_nao_publico') then
    raise exception 'constraint ck_time_interno_nao_publico ausente';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
                  and policyname='sel_time_pub' and qual ilike '%interno%') then
    raise exception 'sel_time_pub sem filtro interno';
  end if;
  if pg_get_functiondef('public.temporada_publica(integer)'::regprocedure) not ilike '%interno%' then
    raise exception 'temporada_publica sem filtro interno';
  end if;
  -- wrappers: view com select anon precisa filtrar publico/aprovado
  select count(*) into n from pg_views v
   where v.schemaname='public'
     and to_regclass('public.'||quote_ident(v.viewname)) is not null
     and has_table_privilege('anon', to_regclass('public.'||quote_ident(v.viewname)), 'select')
     and v.definition not ilike '%publico%' and v.definition not ilike '%aprovado%'
     and v.definition not ilike '%publica_base%';
  if n <> 0 then raise exception 'views anon sem filtro publico/aprovado: %', n; end if;
  select count(*) into n from pg_views v
   where v.schemaname='public' and v.viewname like '%\_base'
     and to_regclass('public.'||quote_ident(v.viewname)) is not null
     and has_table_privilege('anon', to_regclass('public.'||quote_ident(v.viewname)), 'select');
  if n <> 0 then raise exception 'views _base legiveis por anon: %', n; end if;
  -- v1.98 asserts: base publica sem anon, cota e limpar campo presentes
  if has_table_privilege('anon', 'public.vw_estatisticas_jogadores_publica_base', 'select') then
    raise exception 'base publica legivel por anon';
  end if;
  select count(*) into n from pg_trigger where tgname = 'zz_trg_cota_time';
  if n < 10 then raise exception 'triggers cota=% (esperado >=10; 18 apos v1.100)', n; end if;
  if to_regprocedure('public.limpar_campo_modulo(text,integer,text)') is null then
    raise exception 'limpar_campo_modulo ausente';
  end if;
  if (select definition from pg_views where viewname = 'vw_estatisticas_jogadores')
       not ilike '%publica_base%' then
    raise exception 'wrapper estatisticas sem base publica';
  end if;
  -- v1.99 assert (B4): proteger_time_modulo libera service_role
  if pg_get_functiondef('public.proteger_time_modulo()'::regprocedure) not ilike '%service_role%' then
    raise exception 'proteger_time_modulo sem service_role (delta v1.99 virou no-op?)';
  end if;
  -- v1.100 asserts: cota nas filhas (18 triggers), teto log_erro,
  -- imagem_referencias e excecao de sessao SQL direta
  select count(*) into n from pg_trigger where tgname = 'zz_trg_cota_time';
  if n <> 18 then raise exception 'triggers cota=% (esperado 18)', n; end if;
  if not exists (select 1 from pg_constraint where conname = 'ck_log_erro_tamanhos') then
    raise exception 'ck_log_erro_tamanhos ausente';
  end if;
  if to_regprocedure('public.imagem_referencias(text)') is null then
    raise exception 'imagem_referencias ausente';
  end if;
  if pg_get_functiondef('public.proteger_time_modulo()'::regprocedure) not ilike '%session_user%' then
    raise exception 'proteger_time_modulo sem excecao session_user (v1.100)';
  end if;
  -- v1.103 asserts: canal no log, RPCs presentes e registrar so service_role
  select count(*) into n from information_schema.columns
   where table_schema='public' and table_name='contato_admin_log' and column_name='canal';
  if n <> 1 then raise exception 'coluna_canal_log=% (esperado 1)', n; end if;
  if to_regprocedure('public.contato_canal_disponivel(integer)') is null then
    raise exception 'contato_canal_disponivel ausente';
  end if;
  -- v1.105: registrar ganhou p_idempotencia; estado/idempotencia no
  -- log, finalizar so service_role, orfa contato_disponivel fora e
  -- TRAVA dos locks atomicos (remover pg_advisory_xact_lock quebra).
  if to_regprocedure('public.registrar_contato_email(uuid,integer,text)') is null then
    raise exception 'registrar_contato_email(uuid,integer,text) ausente';
  end if;
  if has_function_privilege('anon', 'public.registrar_contato_email(uuid,integer,text)', 'execute')
     or has_function_privilege('authenticated', 'public.registrar_contato_email(uuid,integer,text)', 'execute') then
    raise exception 'registrar_contato_email executavel fora do service_role';
  end if;
  if has_function_privilege('anon', 'public.finalizar_contato_email(uuid,bigint,boolean)', 'execute')
     or has_function_privilege('authenticated', 'public.finalizar_contato_email(uuid,bigint,boolean)', 'execute') then
    raise exception 'finalizar_contato_email executavel fora do service_role';
  end if;
  if has_function_privilege('anon', 'public.contato_admin_time(integer)', 'execute') then
    raise exception 'contato_admin_time executavel por anon';
  end if;
  select count(*) into n from information_schema.columns
   where table_schema='public' and table_name='contato_admin_log'
     and column_name in ('estado','idempotencia');
  if n <> 2 then raise exception 'colunas estado/idempotencia=% (esperado 2)', n; end if;
  -- v1.106: trava COMPLETA dos locks (auditoria v1.105 cruzamento
  -- M1): padroes separados chamador x destino, com a chave de cada
  -- lock. Remover so o lock do chamador (ou so o do destino) quebra;
  -- contagem >= 2 em registrar impede um padrao satisfazer os dois.
  if pg_get_functiondef('public.contato_admin_time(integer)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato:%' then
    raise exception 'contato_admin_time sem lock do chamador (contato:)';
  end if;
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato:%' then
    raise exception 'registrar_contato_email sem lock do chamador (contato:)';
  end if;
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato-destino:%' then
    raise exception 'registrar_contato_email sem lock do destino (contato-destino:)';
  end if;
  select count(*) into n from regexp_matches(
    pg_get_functiondef('public.registrar_contato_email(uuid,integer,text)'::regprocedure),
    'pg_advisory_xact_lock', 'g');
  if n < 2 then
    raise exception 'registrar_contato_email locks=% (esperado >= 2)', n;
  end if;
  if to_regprocedure('public.contato_disponivel(integer)') is not null then
    raise exception 'contato_disponivel orfa ainda existe';
  end if;
  -- v1.108: pendente orfao expira (15 min), zap com teto global por
  -- destino + lock do destino, definir serializa com o destino.
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text)'::regprocedure)
       not ilike '%15 minutes%' then
    raise exception 'registrar_contato_email sem expiracao do pendente (v1.108)';
  end if;
  if pg_get_functiondef('public.contato_admin_time(integer)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato-destino:%' then
    raise exception 'contato_admin_time sem lock do destino (v1.108)';
  end if;
  if pg_get_functiondef('public.contato_admin_time(integer)'::regprocedure)
       not ilike '%canal = ''whatsapp''%' then
    raise exception 'contato_admin_time sem teto global whatsapp/destino (v1.108)';
  end if;
  if pg_get_functiondef('public.definir_contato_admin(integer,boolean,text,text)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato-destino:%' then
    raise exception 'definir_contato_admin sem lock do destino (v1.108)';
  end if;
  raise notice 'asserts ensaio ok';
end $$;
SQL
echo "ENSAIO_SQL_OK"

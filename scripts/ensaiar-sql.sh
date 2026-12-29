#!/usr/bin/env bash
# v1.89/v1.90 ensaio de restauracao: snapshot producao v1.74 + seed + deltas na
# ordem, num Postgres efemero (CI) com stubs do Supabase. Falha = cadeia
# quebrada. Uso: PSQL="psql -h ... -U ... -d ..." bash scripts/ensaiar-sql.sh
set -euo pipefail
PSQL=${PSQL:-psql}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# FONTE UNICA da cadeia: docs/banco/cadeia.json (v1.113, A1 da
# auditoria v1.112 -- a lista hardcoded daqui ficou sem o delta
# v1.112 e o CI nunca o executou). Snapshot = 1o da cadeia; deltas =
# resto, na ordem; idempotencia reaplica o ULTIMO delta da lista
# (derivado, nao hardcoded: delta novo entra no cadeia.json e ja
# ganha ensaio + reaplicacao).
mapfile -t CADEIA < <(python3 -c \
  "import json; print('\n'.join(json.load(open('docs/banco/cadeia.json'))['cadeia']))")
[ "${#CADEIA[@]}" -ge 2 ] || { echo "cadeia.json vazio/curto demais"; exit 1; }
SNAPSHOT="${CADEIA[0]}"
ULTIMO_DELTA="${CADEIA[-1]}"
echo "cadeia: ${#CADEIA[@]} arquivos, snapshot=$SNAPSHOT, ultimo delta=$ULTIMO_DELTA"

# Extensoes gerenciadas pelo Supabase nao existem no Postgres puro:
# pg_net/supabase_vault saem (stub cobre o trigger); pgcrypto/uuid-ossp
# nao sao usados pelas funcoes (gen_random_uuid e do nucleo desde o PG13).
sed -e '/^create extension/d' -e 's/, maintain//g' \
    "docs/banco/$SNAPSHOT" > "$TMP/snapshot.sql"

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
# v1.124 (cruzamento M5): dado sujo plausivel de producao ANTES dos
# deltas (temporada invertida, craque de outro time, link curto/
# expirado, telefone/valor nas colunas velhas) -- delta que quebra
# com linha real reprova aqui, nao na aplicacao em producao.
echo "== dado sujo (scripts/ensaio-dado-sujo.sql.txt)"
rodar scripts/ensaio-dado-sujo.sql.txt
for d in "${CADEIA[@]:1}"; do
  rodar "docs/banco/$d"
done
# v1.124 (cruzamento M5): idempotencia da CADEIA INTEIRA, nao so do
# ultimo delta -- reaplicar qualquer delta antigo (restauracao
# parcial, operador rodando arquivo errado) nao pode quebrar nem
# regredir definicao (os asserts + fixture abaixo rodam DEPOIS da
# reaplicacao, sobre o estado final). Snapshot nao reaplica: e a
# base, nao delta.
echo "== idempotencia: reaplicando a cadeia inteira (${#CADEIA[@]} arquivos)"
for d in "${CADEIA[@]:1}"; do
  rodar "docs/banco/$d"
done
# v1.113 (M6 parcial): seed reaplicado apos os deltas tambem nao pode
# quebrar nem duplicar (on conflict do nothing + setval no fim dele).
echo "== idempotencia: reaplicando seed"
rodar docs/banco/seed.sql.txt
# v1.90 asserts que FALHAM (antes era so impressao): contagens, RLS,
# policy/funcao com interno, e filtro das views wrapper anon
# (toda view legivel por anon filtra publico/aprovado; _base sem anon).
$PSQL -v ON_ERROR_STOP=1 -q <<'SQL'
do $$
declare n int;
begin
  select count(*) into n from pg_tables where schemaname='public';
  if n < 47 then raise exception 'tabelas_public=% (esperado >=47)', n; end if;
  select count(*) into n from pg_tables where schemaname='public' and rowsecurity=false;
  if n <> 0 then raise exception 'tabelas sem RLS: %', n; end if;
  select count(*) into n from pg_policies where schemaname='public';
  if n < 154 then raise exception 'policies_public=% (esperado >=154)', n; end if;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
   where ns.nspname='public';
  if n < 105 then raise exception 'funcoes=% (esperado >=105)', n; end if;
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
  -- v1.131 (banco M2): 18 + solicitacao_admin/time_interno/
  -- tipo_movimento/encontro_jogo = 22
  if n <> 22 then raise exception 'triggers cota=% (esperado 22)', n; end if;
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
  if to_regprocedure('public.registrar_contato_email(uuid,integer,text,text)') is null then
    raise exception 'registrar_contato_email(uuid,integer,text,text) ausente';
  end if;
  if has_function_privilege('anon', 'public.registrar_contato_email(uuid,integer,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public.registrar_contato_email(uuid,integer,text,text)', 'execute') then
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
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text,text)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato:%' then
    raise exception 'registrar_contato_email sem lock do chamador (contato:)';
  end if;
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text,text)'::regprocedure)
       not ilike '%pg_advisory_xact_lock%contato-destino:%' then
    raise exception 'registrar_contato_email sem lock do destino (contato-destino:)';
  end if;
  select count(*) into n from regexp_matches(
    pg_get_functiondef('public.registrar_contato_email(uuid,integer,text,text)'::regprocedure),
    'pg_advisory_xact_lock', 'g');
  if n < 2 then
    raise exception 'registrar_contato_email locks=% (esperado >= 2)', n;
  end if;
  if to_regprocedure('public.contato_disponivel(integer)') is not null then
    raise exception 'contato_disponivel orfa ainda existe';
  end if;
  -- v1.108: pendente orfao expira (15 min), zap com teto global por
  -- destino + lock do destino, definir serializa com o destino.
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text,text)'::regprocedure)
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

  -- v1.113 (M6 parcial) + v1.125 (cruzamento B1): piso = real
  -- (antes real-2: apagar 2 objetos passava). Contagens da cadeia
  -- v1.126: 47 tabelas, 27 views, 105 funcoes (104 da v1.125 +
  -- cota_storage_bytes), 154+17 policies, 77 triggers publicos
  -- (+1 no storage), 4 buckets. Delta que muda contagem atualiza.
  select count(*) into n from pg_views where schemaname='public';
  if n < 27 then raise exception 'views=% (esperado >=27)', n; end if;
  select count(*) into n from pg_trigger t
   join pg_class c on c.oid=t.tgrelid
   join pg_namespace ns on ns.oid=c.relnamespace
   where ns.nspname='public' and not t.tgisinternal;
  if n < 77 then raise exception 'triggers=% (esperado >=77)', n; end if;
  select count(*) into n from storage.buckets;
  if n <> 4 then raise exception 'buckets=% (esperado 4)', n; end if;
  select count(*) into n from pg_policies where schemaname='storage';
  if n < 17 then raise exception 'policies_storage=% (esperado >=17)', n; end if;
  -- seed: catalogos presentes e sem duplicar na reaplicacao
  select count(*) into n from public.tipo_time;
  if n < 6 then raise exception 'seed tipo_time=% (esperado >=6)', n; end if;
  select count(*) into n from public.posicao;
  if n < 42 then raise exception 'seed posicao=% (esperado >=42)', n; end if;
  select count(*) into n from public.config_sistema;
  if n < 25 then raise exception 'seed config_sistema=% (esperado >=25; real 27)', n; end if;
  -- v1.115 (M6): toda chave de config que o codigo le nasce no seed
  select count(*) into n from public.config_sistema where chave in
    ('atividade_dias_ativo','atividade_dias_risco','autocadastro_ativo',
     'cadastro_time_ativo','filtro_data_publico_ativo',
     'raio_busca_padrao_km','sistema_manutencao');
  if n <> 7 then
    raise exception 'seed config essencial=% (esperado 7 chaves lidas pelo codigo)', n;
  end if;
  if not exists (select 1 from public.jogador where id_jogador=0) then
    raise exception 'seed jogador 0 (adversario) ausente';
  end if;
  -- sequences apos o setval do seed: proximo id nao colide com o seed
  if (select last_value from public.tipo_time_id_tipo_time_seq)
       < (select max(id_tipo_time) from public.tipo_time) then
    raise exception 'sequence tipo_time atras do seed (setval nao rodou?)';
  end if;
  if (select last_value from public.posicao_id_posicao_seq)
       < (select max(id_posicao) from public.posicao) then
    raise exception 'sequence posicao atras do seed (setval nao rodou?)';
  end if;
  if (select last_value from public.jogador_id_jogador_seq)
       < (select max(id_jogador) from public.jogador) then
    raise exception 'sequence jogador atras do seed (setval nao rodou?)';
  end if;
  -- v1.112 (asserts novos na v1.113, A1): views *_base com
  -- security_invoker e as constraints validadas do delta v1112.
  -- v1.126 M2c tirou o invoker das 3 bases de estatisticas
  -- (timeout anon na pagina publica; assert proprio abaixo):
  -- restam 7 com invoker.
  select count(*) into n from pg_class c
   join pg_namespace ns on ns.oid=c.relnamespace
   where ns.nspname='public' and c.relkind='v'
     and c.relname in ('vw_craque_ano_base',
       'vw_premiacao_lavagem_base','vw_premiacao_rodizio_base',
       'vw_turma_aproveitamento_base','vw_turma_goleadas_base',
       'vw_turma_jogador_base')
     and coalesce(c.reloptions::text,'') ilike '%security_invoker=true%';
  if n <> 6 then
    raise exception 'views _base security_invoker=% (esperado 6 pos v1.127 vw_gols)', n;
  end if;
  select count(*) into n from pg_constraint
   where conname in ('ck_avaliacao_textos','ck_encontro_observacao',
       'ck_evento_observacoes','ck_jogador_forca_faixa',
       'ck_partida_observacoes','ck_solicitacao_admin_tamanho',
       'ck_usuario_permissao_modulo','ck_temporada_datas')
     and convalidated;
  -- v1.124 (M5): o dado sujo tem temporada invertida igual a de
  -- producao, entao a guardada ck_temporada_datas NAO valida (7
  -- validadas) e a linha suja sobrevive -- prova a guarda da
  -- v1.112 contra dado realista, nao so contra banco vazio.
  if n <> 7 then
    raise exception 'constraints validadas v1.112=% (esperado 7 com dado sujo)', n;
  end if;
  if exists (select 1 from pg_constraint
             where conname='ck_temporada_datas' and convalidated) then
    raise exception 'ck_temporada_datas validou com temporada invertida (guarda v1.112 quebrou)';
  end if;
  if not exists (select 1 from public.temporada
                 where id_temporada=990201 and data_inicio > data_fim) then
    raise exception 'temporada invertida do dado sujo sumiu/foi alterada';
  end if;
  -- dado sujo: craque de outro time anulado, links sujos apagados,
  -- telefone/valor movidos p/ modulo (coluna velha nula).
  if exists (select 1 from public.partida
             where id_partida=990201 and id_craque is not null) then
    raise exception 'craque de outro time nao foi anulado (v1.86)';
  end if;
  if exists (select 1 from public.link_confirmacao where id_link=990201) then
    raise exception 'link sujo de token curto nao foi apagado (v1.86)';
  end if;
  -- link_craque expirado do dado sujo FICA (expirado nao e invalido;
  -- quem barra e a RPC pelo expira_em) -- assert so do curto.
  if not exists (select 1 from public.time_contato_modulo
                 where id_time=990201 and telefone='11999990000')
     or not exists (select 1 from public.time_financeiro_modulo
                    where id_time=990201 and valor_mensalidade=50.00) then
    raise exception 'telefone/valor do dado sujo nao moveram p/ modulo (v1.86)';
  end if;
  -- v1.116 barata (M1+B1+B5+B7): canal so logado, avaliacao_resumo
  -- fechada, hash na idempotencia, definir com travas demo/senha,
  -- storage com prefixo limitado (cast nao estoura).
  if has_function_privilege('anon', 'public.contato_canal_disponivel(integer)', 'execute') then
    raise exception 'contato_canal_disponivel executavel por anon (v1.116 M1)';
  end if;
  if not has_function_privilege('authenticated', 'public.contato_canal_disponivel(integer)', 'execute') then
    raise exception 'contato_canal_disponivel nao executavel por authenticated (v1.116 M1)';
  end if;
  if has_table_privilege('anon', 'public.avaliacao_resumo', 'select')
     or has_table_privilege('authenticated', 'public.avaliacao_resumo', 'select') then
    raise exception 'avaliacao_resumo legivel fora do service_role (v1.116 B1)';
  end if;
  select count(*) into n from information_schema.columns
   where table_schema='public' and table_name='contato_admin_log'
     and column_name='hash_mensagem';
  if n <> 1 then raise exception 'coluna hash_mensagem=% (esperado 1; v1.116 B5)', n; end if;
  if to_regprocedure('public.registrar_contato_email(uuid,integer,text)') is not null then
    raise exception 'registrar_contato_email de 3 args ainda existe (v1.116 B5)';
  end if;
  if pg_get_functiondef('public.registrar_contato_email(uuid,integer,text,text)'::regprocedure)
       not ilike '%idempotencia_conflito%' then
    raise exception 'registrar_contato_email sem conflito de hash (v1.116 B5)';
  end if;
  if pg_get_functiondef('public.definir_contato_admin(integer,boolean,text,text)'::regprocedure)
       not ilike '%eh_conta_demo%'
     or pg_get_functiondef('public.definir_contato_admin(integer,boolean,text,text)'::regprocedure)
       not ilike '%senha_provisoria_pendente%' then
    raise exception 'definir_contato_admin sem trava demo/senha (v1.116 M1)';
  end if;
  if pg_get_functiondef('public.storage_pode_escrever(text,text)'::regprocedure)
       not ilike '%[0-9]{1,9}%' then
    raise exception 'storage_pode_escrever sem limite de digitos (v1.116 B7)';
  end if;
  -- v1.121 (freio de link + B6): colunas do freio, token_hash sem
  -- SELECT p/ authenticated/anon (grant por coluna), freio nao
  -- zeravel pela API e RPCs com o erro muitas_respostas.
  select count(*) into n from information_schema.columns
   where table_schema='public'
     and table_name in ('link_confirmacao','link_craque')
     and column_name in ('freio_janela','freio_contador');
  if n <> 4 then raise exception 'colunas freio=% (esperado 4; v1.121)', n; end if;
  if has_column_privilege('authenticated','public.link_confirmacao','token_hash','select')
     or has_column_privilege('authenticated','public.link_craque','token_hash','select')
     or has_column_privilege('anon','public.link_confirmacao','token_hash','select')
     or has_column_privilege('anon','public.link_craque','token_hash','select') then
    raise exception 'token_hash legivel fora do service_role (v1.121 B6)';
  end if;
  if not has_column_privilege('authenticated','public.link_confirmacao','id_link','select')
     or not has_column_privilege('authenticated','public.link_craque','token_hash','update') then
    raise exception 'grant por coluna quebrou criar/rotacionar link (v1.121 B6)';
  end if;
  if has_column_privilege('authenticated','public.link_confirmacao','freio_contador','update')
     or has_column_privilege('authenticated','public.link_craque','freio_contador','update') then
    raise exception 'freio zeravel pela API (v1.121)';
  end if;
  if pg_get_functiondef('public.confirmacao_responder(text,integer,text,text,text)'::regprocedure)
       not ilike '%muitas_respostas%'
     or pg_get_functiondef('public.craque_votar(text,integer,text,integer)'::regprocedure)
       not ilike '%muitas_respostas%' then
    raise exception 'RPC de link sem freio de rajada (v1.121)';
  end if;
  -- v1.122 barata: default EXECUTE fechado (funcao nova nao nasce
  -- executavel por PUBLIC/anon), carimbo versao_banco, barrier nas
  -- 11 views legiveis, grants residuais revogados e retencao
  -- completa no limpar_logs_antigos.
  execute 'create function public.__prova_default_v1122() returns int language sql as $prova$ select 1 $prova$';
  if has_function_privilege('anon', 'public.__prova_default_v1122()', 'execute')
     or has_function_privilege('authenticated', 'public.__prova_default_v1122()', 'execute') then
    raise exception 'funcao nova nasce executavel por anon/authenticated (v1.122 M1)';
  end if;
  execute 'drop function public.__prova_default_v1122()';
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
   where ns.nspname='public'
     and (p.proacl is null or exists (select 1 from unnest(p.proacl) a
           where split_part(a::text,'=',1)=''));
  if n <> 0 then raise exception 'funcoes com EXECUTE via PUBLIC: % (v1.122 M1)', n; end if;
  if (select valor from public.config_sistema where chave='versao_banco')
       is distinct from '1.132.0' then
    raise exception 'versao_banco ausente/divergente (v1.129 carimbo)';
  end if;
  -- v1.128 baixos de banco: guarda anon de turma com interno=false,
  -- RPC de token VOLATILE (fora de GET), indices de voto_craque e
  -- tetos ck_v1128 validados no ensaio.
  select count(*) into n from pg_views where schemaname='public'
    and viewname in ('vw_turma_aproveitamento','vw_turma_goleadas',
                     'vw_turma_jogador','vw_turma_lavagens')
    and definition ilike '%interno = false%';
  if n <> 4 then raise exception 'views turma sem interno=false: %/4 (v1.128 B5)', n; end if;
  select count(*) into n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
   where ns.nspname='public' and p.proname in ('confirmacao_dados','craque_apurar')
     and p.provolatile = 'v';
  if n <> 2 then raise exception 'RPC de token nao VOLATILE: %/2 (v1.128 B2)', n; end if;
  select count(*) into n from pg_indexes where schemaname='public'
    and indexname in ('idx_voto_craque_votante','idx_voto_craque_votado');
  if n <> 2 then raise exception 'indices voto_craque: %/2 (v1.128 B4)', n; end if;
  select count(*) into n from pg_constraint
   where connamespace='public'::regnamespace
     and conname like 'ck_v1128%' and convalidated;
  if n <> 6 then raise exception 'tetos ck_v1128 validados: %/6 (v1.128 B8)', n;
  end if;
  -- v1.129 banco M2: nenhuma view wrapper chama pode_modulo por
  -- linha; todas usam o conjunto times_com_modulo.
  select count(*) into n from pg_views where schemaname='public'
    and definition ilike '%pode_modulo%';
  if n <> 0 then raise exception 'views com pode_modulo por linha: % (v1.129 M2)', n; end if;
  select count(*) into n from pg_views where schemaname='public'
    and definition ilike '%times_com_modulo%';
  if n <> 11 then raise exception 'views com times_com_modulo: %/11 (v1.129 M2)', n; end if;
  -- v1.131 banco M2: cota residual (tabelas novas, teto reduzido,
  -- storage por bucket, teto de times por dono)
  select count(*) into n from information_schema.triggers
   where trigger_schema='public' and trigger_name='zz_trg_cota_time'
     and event_object_table in ('solicitacao_admin','time_interno',
                                'tipo_movimento','encontro_jogo');
  if n <> 4 then raise exception 'cota tabelas novas: %/4 (v1.131 M2)', n; end if;
  if not exists (select 1 from pg_trigger
                  where tgname='zz_trg_cota_times_dono') then
    raise exception 'zz_trg_cota_times_dono ausente (v1.131 M2)';
  end if;
  if pg_get_functiondef('public.cota_storage_bytes()'::regprocedure)
       not ilike '%104857600%'
     or pg_get_functiondef('public.cota_storage_bytes()'::regprocedure)
       not ilike '%20971520%' then
    raise exception 'cota_storage_bytes sem teto por bucket (v1.131 M2)';
  end if;
  if pg_get_functiondef('public.cota_time_excedida()'::regprocedure)
       not ilike '%encontro_jogo%' then
    raise exception 'cota_time_excedida sem ramo encontro_jogo (v1.131 M2)';
  end if;
  if not exists (select 1 from pg_policies where schemaname='public'
                  and tablename='config_sistema'
                  and policyname='sel_config_sistema'
                  and qual ilike '%versao_banco%') then
    raise exception 'sel_config_sistema sem versao_banco (v1.122 M3)';
  end if;
  select count(*) into n from pg_class c
   join pg_namespace ns on ns.oid=c.relnamespace
   where ns.nspname='public' and c.relkind='v'
     and c.relname in ('avaliacao_publica','vw_craque_ano',
       'vw_estatisticas_jogadores','vw_gols_partida',
       'vw_premiacao_lavagem','vw_premiacao_rodizio',
       'vw_stats_temporada','vw_turma_aproveitamento',
       'vw_turma_goleadas','vw_turma_jogador','vw_turma_lavagens')
     and coalesce(c.reloptions::text,'') ilike '%security_barrier=true%';
  if n <> 11 then
    raise exception 'views security_barrier=% (esperado 11; v1.122 B1)', n;
  end if;
  if has_table_privilege('authenticated','public.avaliacao','delete')
     or has_table_privilege('authenticated','public.voto_craque','select') then
    raise exception 'grant residual avaliacao/voto_craque (v1.122 B2)';
  end if;
  if pg_get_functiondef('public.limpar_logs_antigos()'::regprocedure)
       not ilike '%tentativa_autocadastro%'
     or pg_get_functiondef('public.limpar_logs_antigos()'::regprocedure)
       not ilike '%contato_admin_log%' then
    raise exception 'limpar_logs_antigos sem retencao completa (v1.122 B7)';
  end if;
  -- v1.125 barata: freio com relogio do servidor + lock, redacao
  -- ampliada, unicidade do link, fallback atomico so service_role
  -- e mensagens sem oraculo/sqlerrm.
  if pg_get_functiondef('public.freio_log_erro()'::regprocedure)
       not ilike '%new.criado_em := now()%'
     or pg_get_functiondef('public.freio_log_erro()'::regprocedure)
       not ilike '%pg_advisory_xact_lock%log_erro_freio%'
     or pg_get_functiondef('public.freio_avaliacao()'::regprocedure)
       not ilike '%new.criado_em := now()%' then
    raise exception 'freio log_erro/avaliacao sem criado_em do servidor (v1.125 M1/B5)';
  end if;
  if pg_get_functiondef('public.log_redigir(jsonb,text)'::regprocedure)
       not ilike '%jsonb_object_agg%'
     or pg_get_functiondef('public.log_redigir(jsonb,text)'::regprocedure)
       not ilike '%k = any (case p_tabela%'
     or pg_get_functiondef('public.log_redigir(jsonb,text)'::regprocedure)
       ilike '%token_hash%'
     or pg_get_functiondef('public.log_redigir(jsonb,text)'::regprocedure)
       ilike '%aceita_contato%' then
    raise exception 'log_redigir sem allowlist ou expondo segredo (v1.132 B8)';
  end if;
  if not exists (select 1 from pg_indexes where schemaname='public'
                  and indexname='link_craque_tipo_id_ref_key'
                  and indexdef ilike 'CREATE UNIQUE INDEX%') then
    raise exception 'link_craque sem unique (tipo,id_ref) (v1.125 B3)';
  end if;
  if to_regprocedure('public.registrar_solicitacao_fallback(jsonb)') is null
     or has_function_privilege('anon',
          'public.registrar_solicitacao_fallback(jsonb)', 'execute')
     or has_function_privilege('authenticated',
          'public.registrar_solicitacao_fallback(jsonb)', 'execute') then
    raise exception 'registrar_solicitacao_fallback fora do service_role (v1.125 B7)';
  end if;
  if pg_get_functiondef('public.validar_tenant()'::regprocedure)
       ilike '%aponta para time%'
     or pg_get_functiondef('public.importar_jogadores(integer,jsonb)'::regprocedure)
       ilike '%sqlerrm using%'
     or pg_get_functiondef('public.salvar_partida_gols(text,jsonb)'::regprocedure)
       not ilike '%invalid_text_representation%' then
    raise exception 'mensagem crua de tenant/importacao/cast (v1.125 B8)';
  end if;
  -- v1.126 telas+cotas (banco M2): teto de bytes do storage com
  -- lock por prefixo no INSERT e no UPDATE, e checks de
  -- comprimento do texto livre (58, validadas no ensaio).
  -- v1.131: teto virou por bucket (jogadores 104857600).
  if pg_get_functiondef('public.cota_storage_bytes()'::regprocedure)
       not ilike '%pg_advisory_xact_lock%cota_storage:%'
     or pg_get_functiondef('public.cota_storage_bytes()'::regprocedure)
       not ilike '%104857600%'
     or pg_get_functiondef('public.cota_storage_bytes()'::regprocedure)
       not ilike '%cota_storage_excedida%' then
    raise exception 'cota_storage_bytes sem lock/teto/erro (v1.126 M2)';
  end if;
  if not exists (select 1 from pg_trigger
                  where tgname = 'zz_trg_cota_storage_bytes'
                    and tgrelid = 'storage.objects'::regclass
                    and (tgtype & 4) <> 0 and (tgtype & 16) <> 0) then
    raise exception 'trigger cota storage sem insert+update (v1.126 M2)';
  end if;
  select count(*) into n from pg_constraint
   where conname like 'ck_v1126_%' and contype = 'c' and convalidated;
  if n <> 58 then
    raise exception 'checks texto livre v1.126=% (esperado 58 validadas)', n;
  end if;
  -- v1.126 M2c: bases de estatisticas sem security_invoker (com
  -- invoker a pagina publica anon estoura statement timeout);
  -- wrappers guardam e base nao tem grant anon/authenticated.
  select count(*) into n from pg_class c
    join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public'
     and c.relname in ('vw_stats_temporada_base',
                       'vw_estatisticas_jogadores_base',
                       'vw_estatisticas_jogadores_publica_base')
     and coalesce(c.reloptions::text, '') not like '%security_invoker=true%'
     and not has_table_privilege('anon', c.oid, 'select')
     and not has_table_privilege('authenticated', c.oid, 'select');
  if n <> 3 then
    raise exception 'bases estatisticas v1.126 M2c=% (esperado 3 sem invoker e sem grant)', n;
  end if;
  -- v1.127: vw_gols_partida_base sem invoker/sem grant direto e
  -- wrapper com ramo anon separado; v1.129: ramo logado por
  -- conjunto times_com_modulo (sem pode_modulo por linha).
  if coalesce((select reloptions::text from pg_class
                where oid = 'public.vw_gols_partida_base'::regclass), '')
       like '%security_invoker=true%'
     or has_table_privilege('anon', 'public.vw_gols_partida_base', 'select')
     or has_table_privilege('authenticated', 'public.vw_gols_partida_base', 'select')
     or pg_get_viewdef('public.vw_gols_partida'::regclass, true)
          not ilike '%auth.role() = any (array[''anon''::text, ''authenticated''::text])%'
     or pg_get_viewdef('public.vw_gols_partida'::regclass, true)
          not ilike '%interno = false%'
     or pg_get_viewdef('public.vw_gols_partida'::regclass, true)
          not ilike '%times_com_modulo%' then
    raise exception 'vw_gols_partida v1.132 sem ramo publico/guarda';
  end if;
  raise notice 'asserts ensaio ok';
end $$;
SQL
# v1.121 (cruzamento M1): fixture de RESPOSTA gerada neste banco
# efemero (dado sintetico, rollback no fim) e validada contra o
# formato que o front consome -- renomear chave de retorno no
# delta quebra aqui, nao na tela do usuario.
echo "== fixture de resposta das RPCs (contrato de resposta)"
$PSQL -v ON_ERROR_STOP=1 -qAt -f scripts/fixture-resposta.sql.txt > "$TMP/fixture-resposta.json"
python3 scripts/validar-resposta.py "$TMP/fixture-resposta.json"
echo "ENSAIO_SQL_OK"

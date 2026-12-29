#!/usr/bin/env python3
"""Conferencia banco vivo x repo (v1.100; v1.107 por conteudo; v1.110 completa).

Somente leitura. Compara o catalogo de DEV e PRODUCAO (tabelas, views,
funcoes, policies, triggers + contagem de linhas por tabela) entre si
e com o esperado da cadeia versionada em docs/banco (snapshot + deltas).

Uso (na maquina do dono, com o conector custom.supabase conectado):
  python3 scripts/conferir-banco-vivo.py [--json|--invariantes]
  python3 scripts/conferir-banco-vivo.py --gerar-base
      (NAO grava: lista o que mudaria na base e sai 2; v1.108)
  python3 scripts/conferir-banco-vivo.py --gerar-base \
      --confirmar-divergencia-conferida
      (regrava docs/banco/conteudo-conhecido.json a partir do vivo;
       a flag e a confirmacao explicita de que a divergencia foi
       conferida e o novo estado -- inclusive legado so-de-um-lado --
       e aceito; sem ela nada e abencoado em silencio)

v1.107: alem dos nomes, compara o CONTEUDO normalizado (hash) de
funcoes, views, policies e triggers. v1.108: tambem tabelas
(colunas/tipos/defaults/constraints/indices/flag RLS/dono), grants
(ACL de tabela/view/funcao), permissive da policy, tgenabled do
trigger e opcoes da view (security_invoker); a normalizacao preserva
caixa/espaco DENTRO de literal ('Ativo' != 'ativo'): dev x producao e vivo x base
conhecida versionada no repo. Legado conhecido (so-producao, storage,
trigger de notificacao) fica rotulado na base e NAO gera alarme;
mudanca de conteudo num objeto conhecido, objeto novo ou sumido gera
divergencia (exit 2). Segredo/URL do trigger de notificacao sao
redigidos antes do hash (nunca impressos nem gravados).

v1.110 (auditoria v1.108 banco M1): cobertura completa do entorno --
grants de COLUNA (pg_attribute.attacl, a superficie publica real),
config dos buckets de storage (publico/limite/MIME), pg_default_acl
(grant futuro automatico), event triggers, extensoes, publicacao
realtime, config de Auth (Management API; segredo fora do hash, so a
presenca entra) e Edge Functions deployadas x repo: a fonte original
sai do sourcemap embutido no bundle (sourcesContent) e o hash dela e
comparado com supabase/functions/<slug>/ (index.ts + manual.ts) e o
verify_jwt com supabase/config.toml. ACL nula (default do Postgres:
em funcao, EXECUTE p/ PUBLIC) e distinguida de ACL vazia (ninguem) --
antes as duas viravam []. A normalizacao nao remove mais cast fora de
literal (x::text != x); as 3 policies solicitacao_admin dev x prod
que so diferem por (id_time)::integer x id_time ficam rotuladas
divergencia_conhecida na base. Defasagem conhecida Edge x repo
(ex.: manual-super aguardando deploy) fica rotulada
repo_divergencia_conhecida por ambiente, sem alarme; mudanca nova
alarma. Baixar o bundle das 5 funcoes x 2 ambientes custa ~45 MB por
rodada semanal -- aceito e documentado.

Saida: divergencia = lista clara + exit 2. Sem divergencia = exit 0.
NAO bloqueia deploy (decisao do escopo v1.100): e alarme semanal.
Agendamento: cron semanal na maquina do dono (ver docs/banco/README.md);
no GitHub Actions nao ha credencial do Supabase, entao nao roda la.

Regras de divergencia:
- objeto da cadeia ausente em dev ou producao  -> DIVERGENCIA
- dev != producao (objeto so de um lado)       -> DIVERGENCIA
  (durante a janela dev-antes-de-producao isso e esperado: o relatorio
   marca os objetos do delta mais novo como "pendente conhecido")
- objeto vivo fora da cadeia (legado)          -> AVISO, nao falha
  (fotografia antiga em docs/banco/diff-dev-prod.md)
- contagem de linhas difere entre ambientes    -> so informa (dado
  legitimo difere; nao e divergencia de estrutura)
Sem credencial no codigo: usa o conector custom.supabase (surrogate).
Nao imprime dado pessoal: so nomes de objetos e contagens.
"""
import hashlib, json, os, re, sys, urllib.request, urllib.error

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
try:
    from dynamic_credentials import add_surrogate_to_request, read_json_response
except ImportError:  # CI sem conector: testes de logica pura rodam
    add_surrogate_to_request = read_json_response = None

PROD = "nxztffulmvohduvudbhg"
DEV = "rvkzzmguvooeqjossjzb"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Objetos do delta mais novo ainda nao aplicados em producao entram
# aqui p/ o relatorio rotular "pendente conhecido" (continua exit 2).
PENDENTE_CONHECIDO = set()
# (v1.110: vazio -- a v1.108 ja esta em producao; o rotulo antigo era
# ruido. Delta novo aguardando producao entra aqui so durante a
# janela dev-antes-de-producao e sai na promocao.)

# FONTE UNICA docs/banco/cadeia.json (v1.113, A1 da auditoria v1.112:
# as 3 copias da lista divergiram e esta ficou sem o delta v1.112).
# Contrato e ensaio leem o mesmo arquivo; delta novo entra la.
with open(os.path.join(RAIZ, "docs", "banco", "cadeia.json"),
          encoding="utf-8") as _f:
    CADEIA_BANCO = json.load(_f)["cadeia"]

CATALOGO_SQL = """
select jsonb_build_object(
 'tabelas', (select coalesce(jsonb_agg(tablename order by 1),'[]')
               from pg_tables where schemaname='public'),
 'views', (select coalesce(jsonb_agg(viewname order by 1),'[]')
             from pg_views where schemaname='public'),
 'funcoes', (select coalesce(jsonb_agg(distinct p.proname),'[]')
               from pg_proc p join pg_namespace n on n.oid=p.pronamespace
              where n.nspname='public'),
 'policies', (select coalesce(jsonb_agg(schemaname||'.'||tablename||'.'||policyname order by 1),'[]')
                from pg_policies where schemaname in ('public','storage')),
 'triggers', (select coalesce(jsonb_agg(distinct event_object_table||'.'||trigger_name),'[]')
                from information_schema.triggers where trigger_schema='public'),
 'contagens', (select coalesce(jsonb_object_agg(relname, reltuples::bigint),'{}')
                 from pg_class c join pg_namespace n on n.oid=c.relnamespace
                where n.nspname='public' and c.relkind='r')
) as catalogo;
"""


def query(ref, sql):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, "custom.supabase", allowed_hosts=["api.supabase.com"])
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return read_json_response(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"ERRO {e.code} em {ref}: {e.read().decode()[:500]}")


def catalogo(ref):
    return query(ref, CATALOGO_SQL)[0]["catalogo"]


def esperado_da_cadeia():
    """Nomes de objetos criados pela cadeia docs/banco (snapshot+deltas),
    ja descontando os DROP posteriores da propria cadeia."""
    pasta = os.path.join(RAIZ, "docs", "banco")
    # v1.108 (cruzamento M4): ordem EXPLICITA da cadeia (a mesma de
    # validar-contrato.mjs/ensaiar-sql.sh). Ordenar por nome punha
    # v11xx antes de v18x e incluia v173/v1731 (pre-snapshot).
    arquivos = list(CADEIA_BANCO)
    esp = {"tabelas": set(), "views": set(), "funcoes": set(),
           "policies": set(), "triggers": set()}
    cria = [
        ("tabelas", r'create table (?:if not exists )?public\."?(\w+)"?'),
        ("views", r'create (?:or replace )?view public\."?(\w+)"?'),
        ("funcoes", r'create (?:or replace )?function public\."?(\w+)"?'),
        ("policies", r'create policy "?([\w-]+)"? on (\w+)\."?(\w+)"?'),
        ("triggers", r'create trigger "?([\w-]+)"?[^;]*? on public\."?(\w+)"?'),
    ]
    apaga = [
        ("tabelas", r'drop table (?:if exists )?public\."?(\w+)"?'),
        ("views", r'drop view (?:if exists )?public\."?(\w+)"?'),
        ("funcoes", r'drop function (?:if exists )?public\."?(\w+)"?'),
        ("policies", r'drop policy (?:if exists )?"?([\w-]+)"? on (\w+)\."?(\w+)"?'),
        ("triggers", r'drop trigger (?:if exists )?"?([\w-]+)"? on public\."?(\w+)"?'),
    ]
    for nome in arquivos:
        texto = open(os.path.join(pasta, nome), encoding="utf-8", errors="ignore").read().lower()
        eventos = []
        for chave, padrao in cria:
            for m in re.finditer(padrao, texto, re.S):
                eventos.append((m.start(), chave, m, True))
        for chave, padrao in apaga:
            for m in re.finditer(padrao, texto, re.S):
                eventos.append((m.start(), chave, m, False))
        for _, chave, m, criando in sorted(eventos):
            if chave == "policies":
                obj = f"{m.group(2)}.{m.group(3)}.{m.group(1)}"
            elif chave == "triggers":
                if m.group(1).endswith("_") or "%" in m.group(1):
                    continue  # nome dinamico de loop; declarado abaixo
                obj = f"{m.group(2)}.{m.group(1)}"
            else:
                obj = m.group(1)
            (esp[chave].add if criando else esp[chave].discard)(obj)
    # Objetos criados em loop dinamico (sem CREATE literal com nome
    # final): cota v1.98/v1.100 e trg_log_acao. Declarados aqui.
    for t in ("jogador", "temporada", "adversario", "campo", "evento",
              "partida", "encontro", "link_confirmacao", "link_craque",
              "usuario_time", "participacao", "gol", "encontro_participacao",
              "mensalidade", "movimento_caixa", "evento_vendedor",
              "confirmacao_presenca", "voto_craque",
              # v1.131 (banco M2): tabelas sem cota ganharam trigger
              "solicitacao_admin", "time_interno", "tipo_movimento",
              "encontro_jogo"):
        esp["triggers"].add(f"{t}.zz_trg_cota_time")
    for t in ("config_sistema", "evento", "jogador", "mensalidade",
              "movimento_caixa", "solicitacao_admin", "solicitacao_time",
              "temporada", "time", "tipo_movimento", "usuario_permissao",
              "usuario_time"):
        esp["triggers"].add(f"{t}.trg_log_acao")
    return esp


# Divergencias reais ja conhecidas (legado so-de-producao, fotografia
# docs/banco/diff-dev-prod.md de 2026-12-16): rotuladas, mas seguem
# divergencia (exit 2) ate o dono decidir reconciliar dev x producao.
LEGADO_CONHECIDO = {
    "views:vw_calendario", "funcoes:fn_log_generico",
    "funcoes:fn_validar_camisa_partida", "funcoes:fn_validar_data_partida",
    "funcoes:fn_validar_gol_duplicado",
    "funcoes:fn_validar_participacao_cancelada",
    "funcoes:fn_validar_periodo_gol",
    "triggers:gol.trg_validar_gol_duplicado",
    "triggers:gol.trg_validar_periodo_gol",
    "triggers:participacao.trg_validar_camisa_partida",
    "triggers:participacao.trg_validar_participacao_cancelada",
    "triggers:partida.trg_validar_data_partida",
}


# v1.108 (banco M3/cruzamento M2): conteudo = corpo de funcao/view/
# policy/trigger E o estado de seguranca em volta: colunas/tipos/
# defaults/constraints/indices/flag RLS/dono da tabela, ACL (grants)
# de tabela/view/funcao, permissive da policy, tgenabled do trigger
# (desabilitado nao passa mais como igual) e opcoes da view.
CATEGORIAS_CONTEUDO = ("funcoes", "views", "policies", "triggers",
                       "tabelas", "grants", "grants_coluna", "buckets",
                       "default_acl", "event_triggers", "extensoes",
                       "realtime", "auth_config", "edge_functions")
CONTEUDO_SQL = """
select jsonb_build_object(
 'funcoes', (select coalesce(jsonb_object_agg(
   p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
   pg_get_functiondef(p.oid)),'{}')
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'),
 'views', (select coalesce(jsonb_object_agg(c.relname,
   jsonb_build_object(
     'definicao', pg_get_viewdef(c.oid,true),
     'opcoes', coalesce(c.reloptions,'{}'),
     'dono', pg_get_userbyid(c.relowner))),'{}')
   from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='v'),
 'policies', (select coalesce(jsonb_object_agg(
   schemaname||'.'||tablename||'.'||policyname,
   jsonb_build_object('cmd',cmd,'roles',roles,'qual',qual,
                      'with_check',with_check,
                      'permissive',permissive)),'{}')
   from pg_policies where schemaname in ('public','storage')),
 'triggers', (select coalesce(jsonb_object_agg(
   c.relname||'.'||t.tgname,
   jsonb_build_object('definicao', pg_get_triggerdef(t.oid,true),
                      'tgenabled', t.tgenabled)),'{}')
   from pg_trigger t join pg_class c on c.oid=t.tgrelid
   join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and not t.tgisinternal),
 'tabelas', (select coalesce(jsonb_object_agg(c.relname,
   jsonb_build_object(
     'rls', c.relrowsecurity, 'rls_forcada', c.relforcerowsecurity,
     'dono', pg_get_userbyid(c.relowner),
     'colunas', (select coalesce(jsonb_agg(jsonb_build_object(
        'nome', a.attname,
        'tipo', format_type(a.atttypid, a.atttypmod),
        'notnull', a.attnotnull,
        'default', pg_get_expr(d.adbin, d.adrelid),
        'identidade', a.attidentity, 'gerada', a.attgenerated)
        order by a.attnum),'[]')
       from pg_attribute a
       left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
     'constraints', (select coalesce(jsonb_agg(jsonb_build_object(
        'nome', con.conname, 'tipo', con.contype,
        'definicao', pg_get_constraintdef(con.oid),
        'validada', con.convalidated) order by con.conname),'[]')
       from pg_constraint con where con.conrelid=c.oid),
     'indices', (select coalesce(jsonb_agg(jsonb_build_object(
        'nome', i.relname, 'definicao', pg_get_indexdef(i.oid),
        'unico', ix.indisunique, 'valido', ix.indisvalid)
        order by i.relname),'[]')
       from pg_index ix join pg_class i on i.oid=ix.indexrelid
      where ix.indrelid=c.oid))),'{}')
   from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r'),
 'grants', (select coalesce(jsonb_object_agg(chave, acl),'{}') from (
   -- v1.110: ACL nula (default do Postgres) != ACL vazia (ninguem).
   -- Nula vira {"acl_nula":true}; vazia continua []. Sem isso, funcao
   -- nova sem revoke (EXECUTE p/ PUBLIC) tinha o hash de uma trancada.
   select (case when c.relkind='S' then 'sequencia:' else 'tabela:' end)
          ||c.relname as chave,
          case when c.relacl is null then '{"acl_nula":true}'::jsonb
               else coalesce((select jsonb_agg(x::text order by x::text)
                                from unnest(c.relacl) x),'[]'::jsonb) end as acl
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','v','S')
   union all
   select 'funcao:'||p.proname||'('
          ||pg_get_function_identity_arguments(p.oid)||')',
          case when p.proacl is null then '{"acl_nula":true}'::jsonb
               else coalesce((select jsonb_agg(x::text order by x::text)
                                from unnest(p.proacl) x),'[]'::jsonb) end
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public') g),
 'grants_coluna', (select coalesce(jsonb_object_agg(
   c.relname||'.'||a.attname,
   coalesce((select jsonb_agg(x::text order by x::text)
               from unnest(a.attacl) x),'[]'::jsonb)),'{}')
   from pg_attribute a join pg_class c on c.oid=a.attrelid
   join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','v')
    and a.attnum>0 and not a.attisdropped and a.attacl is not null),
 'buckets', (select coalesce(jsonb_object_agg(id, jsonb_build_object(
   'nome', name, 'publico', public, 'limite_bytes', file_size_limit,
   'mimes', (select coalesce(jsonb_agg(m order by m),'[]')
               from unnest(coalesce(allowed_mime_types,'{}')) m),
   'avif_autodetection', avif_autodetection, 'tipo', type,
   'versioning_status', versioning_status)),'{}')
   from storage.buckets),
 'default_acl', (select coalesce(jsonb_object_agg(
   pg_get_userbyid(d.defaclrole)||'|'||coalesce(n.nspname,'(global)')
   ||'|'||d.defaclobjtype::text,
   case when d.defaclacl is null then '{"acl_nula":true}'::jsonb
        else coalesce((select jsonb_agg(x::text order by x::text)
                         from unnest(d.defaclacl) x),'[]'::jsonb) end),'{}')
   from pg_default_acl d
   left join pg_namespace n on n.oid=d.defaclnamespace),
 'event_triggers', (select coalesce(jsonb_object_agg(e.evtname,
   jsonb_build_object('evento', e.evtevent,
     'funcao', fn.nspname||'.'||p.proname, 'enabled', e.evtenabled,
     'tags', coalesce(e.evttags,'{}'))),'{}')
   from pg_event_trigger e join pg_proc p on p.oid=e.evtfoid
   join pg_namespace fn on fn.oid=p.pronamespace),
 'extensoes', (select coalesce(jsonb_object_agg(e.extname,
   jsonb_build_object('versao', e.extversion, 'schema', n.nspname)),'{}')
   from pg_extension e join pg_namespace n on n.oid=e.extnamespace),
 'realtime', jsonb_build_object('supabase_realtime',
   (select coalesce(jsonb_agg(schemaname||'.'||tablename order by 1),'[]')
      from pg_publication_tables where pubname='supabase_realtime'))
) as conteudo;
"""

# v1.118 (auditoria v1.115 banco M3): invariante de objeto futuro.
# v1.122 (auditoria v1.121 banco M1): a invariante cobre tambem o
# default GLOBAL de EXECUTE (funcao nova nascia executavel por
# PUBLIC pelo default embutido do Postgres, mesmo com o
# default_acl de postgres/public/f enxuto), funcao em public com
# EXECUTE via PUBLIC (proacl nula ou entrada =X) e SECURITY
# DEFINER sem search_path -- regerar a base nao abencoa nenhum.
# O default_acl de supabase_admin em public concede tudo a
# anon/authenticated e nao da p/ revogar (42501, gerenciado pelo
# Supabase); tabela criada pelo painel nasce aberta. A conferencia
# por hash ja alarma objeto NOVO, mas regerar a base abencoaria o
# estado -- esta invariante reprova mesmo com base regerada:
# tabela public sem RLS, ou default_acl do papel postgres em
# public concedendo a anon/authenticated/PUBLIC.
INVARIANTES_SQL = r"""
select jsonb_build_object(
 'tabelas_sem_rls', (select coalesce(jsonb_agg(c.relname order by 1),'[]')
   from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r'
    and not c.relrowsecurity),
 'default_acl_postgres_public', (select coalesce(jsonb_object_agg(
   d.defaclobjtype::text,
   case when d.defaclacl is null then '{"acl_nula":true}'::jsonb
        else coalesce((select jsonb_agg(x::text order by x::text)
                         from unnest(d.defaclacl) x),'[]'::jsonb) end),'{}')
   from pg_default_acl d
   join pg_namespace n on n.oid=d.defaclnamespace
  where n.nspname='public'
    and pg_get_userbyid(d.defaclrole)='postgres'),
 -- v1.122 M1: default global de funcao do papel postgres. Sem
 -- linha em pg_default_acl (null aqui) vale o embutido do
 -- Postgres: EXECUTE p/ PUBLIC em funcao nova. O delta v1122
 -- grava a linha fechada ({postgres=X}); acl com =X/anon/
 -- authenticated reprova.
 'default_acl_global_funcoes', (select
   case when d.defaclacl is null then '{"acl_nula":true}'::jsonb
        else coalesce((select jsonb_agg(x::text order by x::text)
                         from unnest(d.defaclacl) x),'[]'::jsonb) end
   from pg_default_acl d
  where d.defaclnamespace = 0 and d.defaclobjtype = 'f'
    and pg_get_userbyid(d.defaclrole)='postgres'),
 'funcoes_public_execute', (select coalesce(jsonb_agg(
   p.proname||'('||pg_get_function_identity_arguments(p.oid)||')'
   order by 1),'[]')
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and (p.proacl is null or exists (select 1 from unnest(p.proacl) a
          where split_part(a::text,'=',1)=''))),
 -- v1.129 (banco M1): objeto em public com dono que nao e
 -- postgres (criado pelo painel como supabase_admin nasce com
 -- default_acl aberto) e policy permissiva (qual/with_check
 -- true) fora das 3 tabelas de referencia publicas.
 'objetos_dono_estranho', (select coalesce(jsonb_agg(x order by x),'[]')
   from (select c.relname||' ('||pg_get_userbyid(c.relowner)||')' as x
           from pg_class c join pg_namespace n on n.oid=c.relnamespace
          where n.nspname='public' and c.relkind in ('r','v','m','S')
            and pg_get_userbyid(c.relowner) <> 'postgres'
         union all
         select p.proname||'() ('||pg_get_userbyid(p.proowner)||')'
           from pg_proc p join pg_namespace n on n.oid=p.pronamespace
          where n.nspname='public'
            and pg_get_userbyid(p.proowner) <> 'postgres') s),
 'policies_permissivas', (select coalesce(jsonb_agg(
   tablename||'.'||policyname||' '||cmd order by 1),'[]')
   from pg_policies
  where schemaname='public' and (qual = 'true' or with_check = 'true')
    and not (tablename in ('cidade','tipo_time','posicao')
             and cmd = 'SELECT')),
 'definer_sem_search_path', (select coalesce(jsonb_agg(
   p.proname||'('||pg_get_function_identity_arguments(p.oid)||')'
   order by 1),'[]')
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef
    and coalesce(array_to_string(p.proconfig,','),'')
        not ilike '%search_path%'),
 -- v1.131 (auditoria v1.129 banco M1, residual): policy ampla sem
 -- literal true (auth.role()='authenticated' sozinho, auth.uid()
 -- is not null sozinho) -- a v1.129 so pegava qual/with_check true.
 'policies_amplas', (select coalesce(jsonb_agg(
   schemaname||'.'||tablename||'.'||policyname||' '||cmd order by 1),'[]')
   from pg_policies
  where schemaname in ('public','storage')
    and (coalesce(qual,'') ~ '^\(?\s*auth\.role\(\)\s*=\s*''(authenticated|anon)''::text\s*\)?$'
      or coalesce(with_check,'') ~ '^\(?\s*auth\.role\(\)\s*=\s*''(authenticated|anon)''::text\s*\)?$'
      or coalesce(qual,'') ~ '^\(?\s*auth\.uid\(\)\s+is\s+not\s+null\s*\)?$'
      or coalesce(with_check,'') ~ '^\(?\s*auth\.uid\(\)\s+is\s+not\s+null\s*\)?$')),
 -- v1.131 (banco M1): grant amplo novo em tabela existente --
 -- destrutivo (TRUNCATE/REFERENCES/TRIGGER/MAINTAIN) p/
 -- anon/authenticated/PUBLIC, ou escrita anon fora do log_erro.
 'grants_amplos', (select coalesce(jsonb_agg(x order by x),'[]') from (
   select c.relname||' '||a.privilege_type||' p/ '
          ||coalesce(r.rolname,'PUBLIC') as x
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
     cross join lateral aclexplode(c.relacl) a
     left join pg_roles r on r.oid=a.grantee
    where n.nspname='public' and c.relkind in ('r','v','S')
      and (r.rolname in ('anon','authenticated') or a.grantee = 0)
      and (a.privilege_type in ('TRUNCATE','REFERENCES','TRIGGER','MAINTAIN')
        or (r.rolname = 'anon'
            and a.privilege_type in ('INSERT','UPDATE','DELETE')
            and not (c.relname = 'log_erro'
                     and a.privilege_type = 'INSERT')))) g),
 -- v1.131 (banco M1): nomes vivos p/ cruzar com base conhecida +
 -- cadeia no Python -- objeto criado pelo painel (policy/trigger/
 -- bucket/tabela/view/funcao) fora dos dois bloqueia o push, nao
 -- espera a conferencia semanal. Objeto do delta entra pela cadeia
 -- (dev antes da base regerada nao se bloqueia).
 'catalogo_nomes', jsonb_build_object(
   'tabelas', (select coalesce(jsonb_agg(tablename order by 1),'[]')
                 from pg_tables where schemaname='public'),
   'views', (select coalesce(jsonb_agg(viewname order by 1),'[]')
               from pg_views where schemaname='public'),
   'funcoes', (select coalesce(jsonb_agg(distinct p.proname),'[]')
                 from pg_proc p join pg_namespace n
                   on n.oid=p.pronamespace
                where n.nspname='public'),
   'policies', (select coalesce(jsonb_agg(
                  schemaname||'.'||tablename||'.'||policyname
                  order by 1),'[]')
                  from pg_policies
                 where schemaname in ('public','storage')),
   'triggers', (select coalesce(jsonb_agg(distinct
                  event_object_table||'.'||trigger_name),'[]')
                  from information_schema.triggers
                 where trigger_schema='public'),
   'buckets', (select coalesce(jsonb_agg(id order by 1),'[]')
                 from storage.buckets))
) as invariantes;
"""


def avaliar_invariantes(ambiente, bruto, base=None, cadeia=None):
    """Divergencias da invariante M3 (pura, testavel sem rede)."""
    divergencias = []
    for tabela in bruto.get("tabelas_sem_rls") or []:
        divergencias.append(
            f"invariante {ambiente}: tabela public.{tabela} SEM RLS "
            f"(objeto novo nasceu aberto -- fechar antes de aceitar)")
    for objtype, acl in sorted(
            (bruto.get("default_acl_postgres_public") or {}).items()):
        if isinstance(acl, dict):  # acl_nula = default do Postgres
            divergencias.append(
                f"invariante {ambiente}: default_acl postgres/public/"
                f"{objtype} nula (default aberto do Postgres)")
            continue
        for item in acl or []:
            grantee = str(item).split("=", 1)[0]
            if grantee in ("anon", "authenticated", ""):
                divergencias.append(
                    f"invariante {ambiente}: default_acl postgres/"
                    f"public/{objtype} concede a "
                    f"{grantee or 'PUBLIC'} ({item})")
    # v1.122 (banco M1): default global de EXECUTE. Chave ausente
    # = consulta antiga (teste de logica), nao alarma; presente e
    # null = sem linha global = default embutido aberto.
    if "default_acl_global_funcoes" in bruto:
        acl_global = bruto.get("default_acl_global_funcoes")
        if acl_global is None:
            divergencias.append(
                f"invariante {ambiente}: default global de EXECUTE "
                f"ausente (funcao nova nasce executavel por PUBLIC; "
                f"delta v1122 nao aplicado?)")
        elif isinstance(acl_global, dict):
            divergencias.append(
                f"invariante {ambiente}: default global de EXECUTE "
                f"com acl nula (default aberto do Postgres)")
        else:
            for item in acl_global or []:
                grantee = str(item).split("=", 1)[0]
                if grantee in ("anon", "authenticated", ""):
                    divergencias.append(
                        f"invariante {ambiente}: default global de "
                        f"EXECUTE concede a {grantee or 'PUBLIC'} "
                        f"({item})")
    for funcao in bruto.get("funcoes_public_execute") or []:
        divergencias.append(
            f"invariante {ambiente}: funcao public.{funcao} "
            f"executavel via PUBLIC (revoke + grant nomeado)")
    for objeto in bruto.get("objetos_dono_estranho") or []:
        divergencias.append(
            f"invariante {ambiente}: objeto public.{objeto} com dono "
            f"que nao e postgres (criado fora do delta, default_acl "
            f"do supabase_admin nasce aberto -- fechar/remover)")
    for policy in bruto.get("policies_permissivas") or []:
        divergencias.append(
            f"invariante {ambiente}: policy permissiva {policy} "
            f"(qual/with_check true fora das tabelas de referencia)")
    for funcao in bruto.get("definer_sem_search_path") or []:
        divergencias.append(
            f"invariante {ambiente}: SECURITY DEFINER "
            f"public.{funcao} sem search_path fixo")
    for policy in bruto.get("policies_amplas") or []:
        divergencias.append(
            f"invariante {ambiente}: policy ampla {policy} "
            f"(auth.role()/auth.uid() sozinho nao e regra de acesso)")
    for grant in bruto.get("grants_amplos") or []:
        divergencias.append(
            f"invariante {ambiente}: grant amplo {grant} "
            f"(destrutivo ou escrita anon fora do log_erro)")
    # v1.131 (banco M1): objeto vivo fora da base conhecida E da
    # cadeia = criado fora do fluxo (painel). So com base+cadeia
    # (teste de logica antigo sem catalogo nao alarma).
    catalogo = bruto.get("catalogo_nomes")
    if catalogo and base is not None and cadeia is not None:
        for categoria in ("tabelas", "views", "funcoes", "policies",
                          "triggers", "buckets"):
            conhecidos = set()
            for nome, entrada in (base.get(categoria) or {}).items():
                if isinstance(entrada, dict) and ambiente in entrada:
                    conhecidos.add(nome.split("(", 1)[0]
                                   if categoria == "funcoes" else nome)
            conhecidos |= set(cadeia.get(categoria) or ())
            for obj in catalogo.get(categoria) or []:
                if obj in conhecidos:
                    continue
                if f"{categoria}:{obj}" in LEGADO_CONHECIDO:
                    continue
                divergencias.append(
                    f"invariante {ambiente}: {categoria}:{obj} fora "
                    f"da base conhecida e da cadeia (objeto criado "
                    f"fora do delta -- fechar/remover ou versionar)")
    return divergencias


def invariantes(ref, ambiente):
    bruto = query(ref, INVARIANTES_SQL)[0]["invariantes"]
    # v1.131 (banco M1): base conhecida + cadeia p/ o cruzamento de
    # nomes. BASE_CONTEUDO e definido abaixo neste modulo; a leitura
    # e em tempo de chamada, nao de import.
    try:
        with open(BASE_CONTEUDO, encoding="utf-8") as f:
            base = json.load(f).get("objetos") or {}
    except Exception:
        base = {}
    return avaliar_invariantes(ambiente, bruto, base=base,
                               cadeia=esperado_da_cadeia())


BASE_CONTEUDO = os.path.join(RAIZ, "docs", "banco", "conteudo-conhecido.json")


_LITERAL_OU_IDENT = re.compile(r"'(?:[^']|'')*'|\"(?:[^\"]|\"\")*\"")


def _normalizar_fora_de_literal(trecho):
    # v1.110: cast e parenteses NAO sao mais removidos -- x::text e x
    # podem divergir (tipo/operador) e mascarar era o residuo do M1.
    # So caixa e espaco fora de literal sao cosmeticos.
    trecho = re.sub(r"\s+", " ", trecho).lower()
    return re.sub(r"\s*([=<>(),])\s*", r"\1", trecho)


def _normalizar_texto(texto):
    texto = re.sub(r"https://[a-z0-9]+\.supabase\.co", "https://<projeto>", texto)
    # Segredo do trigger de notificacao fora da conta (tambem com
    # aspas escapadas, quando o valor vem dentro de um dict/JSON).
    texto = re.sub(r'(x-notificacao-secret\\?"\s*:\s*\\?")[^"\\]*(\\?")',
                   r"\1<segredo>\2", texto)
    partes, pos = [], 0
    for m in _LITERAL_OU_IDENT.finditer(texto):
        partes.append(_normalizar_fora_de_literal(texto[pos:m.start()]))
        partes.append(m.group(0))  # literal/ident: byte a byte
        pos = m.end()
    partes.append(_normalizar_fora_de_literal(texto[pos:]))
    return "".join(partes).strip().rstrip(";")


def _normalizar_valor(valor):
    if isinstance(valor, str):
        return _normalizar_texto(valor)
    if isinstance(valor, dict):
        return {k: _normalizar_valor(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_normalizar_valor(v) for v in valor]
    return valor


def normalizar(valor):
    """Hash estavel do conteudo (v1.108; v1.110 sem remover cast):
    caixa/espaco so FORA de literal e de identificador entre aspas --
    'Ativo' e
    'ativo' sao valores diferentes e NAO podem dar o mesmo hash
    (auditoria v1.107 banco M3/cruzamento M1), idem 'a  b' x 'a b'.
    Dict/lista normaliza cada string (policy/trigger/tabela), nao o
    JSON escapado. Segredo/URL de projeto fora da conta."""
    if isinstance(valor, str):
        texto = _normalizar_texto(valor)
    else:
        texto = json.dumps(_normalizar_valor(valor), sort_keys=True,
                           ensure_ascii=False)
    return hashlib.sha256(texto.encode()).hexdigest()


def api_get(caminho, binario=False):
    req = urllib.request.Request("https://api.supabase.com" + caminho,
                                 method="GET")
    add_surrogate_to_request(req, "custom.supabase",
                             allowed_hosts=["api.supabase.com"])
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read() if binario else read_json_response(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"ERRO {e.code} em {caminho}: "
                         f"{e.read().decode()[:300]}")


# v1.110: config de Auth entra no hash SEM segredo: chave cujo nome
# indica segredo vira so presenca (true/false) -- ligar um provedor
# alarma, mas o valor nunca entra no hash gravado na base (hash de
# config com senha dentro seria atacavel offline). site_url e
# uri_allow_list entram: sao seguranca (redirect) e a diferenca
# legitima dev x producao fica rotulada divergencia_conhecida.
_AUTH_SEGREDO = re.compile(
    r"secret|_pass$|api_key|auth_token|account_sid|service_sid|"
    r"content_sid|_secrets$")


def auth_config_saneada(bruta):
    saneada = {}
    for chave, valor in sorted(bruta.items()):
        if _AUTH_SEGREDO.search(chave):
            saneada[chave] = {"configurado": bool(valor)}
        else:
            saneada[chave] = valor
    return saneada


def extrair_fontes_edge(bundle):
    """Fonte original da Edge deployada, do sourcemap embutido no
    bundle ESZIP (sourcesContent). O corpo executavel e JS transpilado
    e nao compara com o repo; o sourcemap guarda o .ts original byte a
    byte (provado na v1.110: funcoes iguais ao repo batem exatas).
    Fail-closed: sem source/index.ts, levanta -- conferir nao pode
    abencoar o que nao conseguiu ler."""
    texto = bundle.decode("utf-8", errors="replace")
    fontes, pos = {}, 0
    while True:
        m = re.search(r'\{"version":\s*3', texto[pos:])
        if not m:
            break
        i = pos + m.start()
        try:
            mapa, _ = json.JSONDecoder().raw_decode(texto[i:])
        except ValueError:
            pos = i + 10
            continue
        for nome, conteudo_fonte in zip(mapa.get("sources", []),
                                        mapa.get("sourcesContent", [])):
            if nome.startswith("source/") and conteudo_fonte is not None:
                fontes[nome[len("source/"):]] = conteudo_fonte
        pos = i + 10
    if "index.ts" not in fontes:
        raise SystemExit("ERRO: bundle da Edge sem source/index.ts no "
                         "sourcemap -- conferencia nao pode prosseguir")
    return fontes


def hash_fontes(fontes):
    """Hash de um conjunto {arquivo: conteudo} da Edge (repo ou vivo)."""
    h = hashlib.sha256()
    for nome in sorted(fontes):
        h.update(nome.encode())
        h.update(b"\0")
        h.update(fontes[nome].encode())
        h.update(b"\0")
    return h.hexdigest()


def edge_repo():
    """{slug: hash das fontes no repo} + verify_jwt do config.toml."""
    pasta = os.path.join(RAIZ, "supabase", "functions")
    hashes = {}
    for slug in sorted(os.listdir(pasta)):
        caminho = os.path.join(pasta, slug)
        if not os.path.isdir(caminho) or slug == "node_modules":
            continue
        fontes = {}
        for nome in sorted(os.listdir(caminho)):
            if nome.endswith(".ts") and not nome.endswith(".test.ts"):
                with open(os.path.join(caminho, nome),
                          encoding="utf-8") as f:
                    fontes[nome] = f.read()
        if "index.ts" in fontes:
            hashes[slug] = hash_fontes(fontes)
    verify = {}
    config = open(os.path.join(RAIZ, "supabase", "config.toml"),
                  encoding="utf-8").read()
    for m in re.finditer(r"\[functions\.([\w-]+)\]\s*\nverify_jwt\s*=\s*"
                         r"(true|false)", config):
        verify[m.group(1)] = m.group(2) == "true"
    return hashes, verify


_EDGE_CACHE = {}


def edge_vivo(ref):
    """{slug: hash} do deployado: verify_jwt + status + fontes.
    Cacheia tambem o hash so das fontes (comparacao com o repo) e o
    verify_jwt vivo (comparacao com o config.toml)."""
    if ref not in _EDGE_CACHE:
        detalhe = {}
        for fn in api_get(f"/v1/projects/{ref}/functions"):
            slug = fn["slug"]
            bundle = api_get(f"/v1/projects/{ref}/functions/{slug}/body",
                             binario=True)
            fontes = extrair_fontes_edge(bundle)
            detalhe[slug] = {
                "fontes_sha256": hash_fontes(fontes),
                "verify_jwt": fn.get("verify_jwt"),
                "hash": normalizar({
                    "verify_jwt": fn.get("verify_jwt"),
                    "status": fn.get("status"),
                    "fontes_sha256": hash_fontes(fontes),
                }),
            }
        _EDGE_CACHE[ref] = detalhe
    return {slug: d["hash"] for slug, d in _EDGE_CACHE[ref].items()}


def edge_fontes_vivo(ref):
    edge_vivo(ref)
    return {slug: d["fontes_sha256"]
            for slug, d in _EDGE_CACHE[ref].items()}


def edge_verify_vivo(ref):
    edge_vivo(ref)
    return {slug: d["verify_jwt"] for slug, d in _EDGE_CACHE[ref].items()}


def conteudo(ref):
    bruto = query(ref, CONTEUDO_SQL)[0]["conteudo"]
    resultado = {chave: {obj: normalizar(v) for obj, v in objetos.items()}
                 for chave, objetos in bruto.items()}
    auth = api_get(f"/v1/projects/{ref}/config/auth")
    resultado["auth_config"] = {
        "config": normalizar(auth_config_saneada(auth))}
    resultado["edge_functions"] = edge_vivo(ref)
    return resultado


def gerar_base(dev_c, prod_c, repo_edge=None, fontes_dev=None,
               fontes_prod=None):
    base = {"_nota": "hashes normalizados do conteudo vivo aceito "
                      "(v1.110, cobertura completa); regerar so com "
                      "--confirmar-divergencia-conferida",
            "objetos": {}}
    for chave in CATEGORIAS_CONTEUDO:
        base["objetos"][chave] = {}
        dev_ch, prod_ch = dev_c.get(chave, {}), prod_c.get(chave, {})
        for obj in sorted(set(dev_ch) | set(prod_ch)):
            entrada = {}
            if obj in dev_ch:
                entrada["dev"] = dev_ch[obj]
            if obj in prod_ch:
                entrada["producao"] = prod_ch[obj]
            if obj not in dev_ch or obj not in prod_ch:
                entrada["legado_conhecido"] = True
            elif dev_ch[obj] != prod_ch[obj] and \
                    f"{chave}:{obj}" not in PENDENTE_CONHECIDO:
                # Divergencia dev x producao conferida e aceita na
                # regeracao (ex.: nome de indice legado): rotulada,
                # sem alarme permanente; mudanca nova vs base alarma.
                # Pendente conhecido NAO rotula: segue alarmando ate
                # a producao receber o delta.
                entrada["divergencia_conhecida"] = True
            if chave == "edge_functions" and repo_edge is not None:
                # v1.110: hash do repo na regeracao + ambientes cuja
                # defasagem deployado x repo foi conferida e aceita
                # (ex.: manual-super aguardando deploy). Repo mudar
                # depois alarma ate redeploy + regerar a base.
                entrada["repo"] = repo_edge.get(obj)
                defasados = [amb for amb, fontes in
                             (("dev", fontes_dev or {}),
                              ("producao", fontes_prod or {}))
                             if obj in fontes and repo_edge.get(obj)
                             and fontes[obj] != repo_edge[obj]]
                if defasados:
                    entrada["repo_divergencia_conhecida"] = defasados
            base["objetos"][chave][obj] = entrada
    with open(BASE_CONTEUDO, "w", encoding="utf-8") as f:
        json.dump(base, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    total = sum(len(v) for v in base["objetos"].values())
    print(f"BASE GRAVADA {BASE_CONTEUDO} objetos={total}")


def conferir_conteudo(dev_c, prod_c, repo_edge=None, fontes_dev=None,
                      fontes_prod=None):
    """Divergencias de conteudo; legado conhecido nao alarma.
    repo_edge/fontes_*: comparacao Edge deployada x repo (v1.110)."""
    divergencias, conhecidos = [], []
    if not os.path.exists(BASE_CONTEUDO):
        return ["conteudo: base conhecida ausente (rodar --gerar-base)"], []
    with open(BASE_CONTEUDO, encoding="utf-8") as f:
        base = json.load(f)["objetos"]
    for chave in CATEGORIAS_CONTEUDO:
        esperado = base.get(chave, {})
        dev_ch, prod_ch = dev_c.get(chave, {}), prod_c.get(chave, {})
        for obj in sorted(set(dev_ch) & set(prod_ch)):
            if dev_ch[obj] != prod_ch[obj]:
                if esperado.get(obj, {}).get("divergencia_conhecida"):
                    conhecidos.append(f"{chave}:{obj} (divergencia conhecida)")
                    continue
                rotulo = " (pendente conhecido)" if f"{chave}:{obj}" in PENDENTE_CONHECIDO else ""
                divergencias.append(
                    f"conteudo {chave}:{obj} difere dev x producao{rotulo}")
        for obj in sorted(set(esperado) | set(dev_ch) | set(prod_ch)):
            esp = esperado.get(obj)
            if esp is None:
                divergencias.append(f"conteudo {chave}:{obj} NOVO fora da base")
                continue
            for amb, vivo in (("dev", dev_ch), ("producao", prod_ch)):
                if amb in esp and vivo.get(obj) != esp[amb]:
                    divergencias.append(
                        f"conteudo {chave}:{obj} mudou em {amb} vs base")
                elif amb not in esp and obj in vivo:
                    divergencias.append(
                        f"conteudo {chave}:{obj} apareceu em {amb} fora da base")
            if esp.get("legado_conhecido"):
                conhecidos.append(f"{chave}:{obj}")
    if repo_edge is not None:
        esperado = base.get("edge_functions", {})
        for slug in sorted(set(repo_edge) | set(esperado)):
            esp = esperado.get(slug, {})
            if esp.get("repo") != repo_edge.get(slug):
                divergencias.append(
                    f"edge_functions:{slug} repo mudou desde a base "
                    f"(redeploy dev+producao e regerar a base, ou "
                    f"confirmar a defasagem)")
            for amb, fontes in (("dev", fontes_dev or {}),
                                ("producao", fontes_prod or {})):
                if slug in fontes and slug in repo_edge \
                        and fontes[slug] != repo_edge[slug]:
                    if amb in esp.get("repo_divergencia_conhecida", []):
                        conhecidos.append(
                            f"edge_functions:{slug} defasada do repo "
                            f"em {amb} (conhecida)")
                    else:
                        divergencias.append(
                            f"edge_functions:{slug} deployada difere "
                            f"do repo em {amb}")
    return divergencias, conhecidos


def main():
    # v1.129 (banco M1): so invariantes (2 consultas, sem baixar
    # bundle Edge) -- os helpers de push rodam isto antes de
    # empurrar e RECUSAM com invariante quebrada: a conferencia
    # semanal vira bloqueio de deploy, nao so alarme.
    if "--invariantes" in sys.argv:
        div = invariantes(DEV, "dev") + invariantes(PROD, "producao")
        for d in div:
            print(f"  - {d}")
        print("invariantes: " + ("QUEBRADAS" if div else "ok (dev+producao)"))
        return 2 if div else 0
    como_json = "--json" in sys.argv
    dev, prod = catalogo(DEV), catalogo(PROD)
    dev_c, prod_c = conteudo(DEV), conteudo(PROD)
    div_invariantes = (invariantes(DEV, "dev") +
                       invariantes(PROD, "producao"))
    repo_edge, verify_repo = edge_repo()
    fontes_dev, fontes_prod = edge_fontes_vivo(DEV), edge_fontes_vivo(PROD)
    if "--gerar-base" in sys.argv:
        # v1.108 (banco M3): regerar rotula legado so-de-um-lado e
        # abencoa o estado vivo -- so com confirmacao explicita, e
        # mostrando antes o que mudaria em relacao a base atual.
        div, _ = conferir_conteudo(dev_c, prod_c, repo_edge,
                                   fontes_dev, fontes_prod)
        so_um_lado = [f"{c}:{o}" for c in CATEGORIAS_CONTEUDO
                      for o in sorted(set(dev_c.get(c, {}))
                                      ^ set(prod_c.get(c, {})))]
        print(f"--gerar-base: {len(div)} divergencia(s) vs base atual; "
              f"{len(so_um_lado)} objeto(s) so de um lado virariam "
              f"legado_conhecido: {', '.join(so_um_lado) or 'nenhum'}")
        for d in div:
            print(f"  - {d}")
        if div_invariantes:
            print("NAO GRAVADO: invariante M3 quebrada -- regerar a "
                  "base nao abencoa objeto aberto:")
            for d in div_invariantes:
                print(f"  - {d}")
            return 2
        if "--confirmar-divergencia-conferida" not in sys.argv:
            print("NAO GRAVADO: confira a lista acima e repita com "
                  "--confirmar-divergencia-conferida para aceitar.")
            return 2
        gerar_base(dev_c, prod_c, repo_edge, fontes_dev, fontes_prod)
        return 0
    esperado = esperado_da_cadeia()
    divergencias, avisos, conhecidos_nome = [], [], []
    for chave in ("tabelas", "views", "funcoes", "policies", "triggers"):
        d, p, e = set(dev[chave]), set(prod[chave]), esperado[chave]
        for obj in sorted(e - d):
            if f"{chave}:{obj}" in LEGADO_CONHECIDO:
                conhecidos_nome.append(f"{chave}:{obj} ausente no dev")
            else:
                divergencias.append(f"{chave}:{obj} da cadeia AUSENTE no dev")
        for obj in sorted(e - p):
            rotulo = " (pendente conhecido)" if f"{chave}:{obj}" in PENDENTE_CONHECIDO else ""
            divergencias.append(f"{chave}:{obj} da cadeia AUSENTE em producao{rotulo}")
        for obj in sorted(d - p):
            rotulo = " (pendente conhecido)" if f"{chave}:{obj}" in PENDENTE_CONHECIDO else ""
            divergencias.append(f"{chave}:{obj} so no dev{rotulo}")
        for obj in sorted(p - d):
            if f"{chave}:{obj}" in LEGADO_CONHECIDO:
                conhecidos_nome.append(f"{chave}:{obj} so em producao")
            else:
                divergencias.append(f"{chave}:{obj} so em producao")
        for obj in sorted((d | p) - e):
            conhecidos_nome.append(f"{chave}:{obj} fora da cadeia")
    div_conteudo, conhecidos_conteudo = conferir_conteudo(
        dev_c, prod_c, repo_edge, fontes_dev, fontes_prod)
    divergencias.extend(div_conteudo)
    divergencias.extend(div_invariantes)
    # v1.110: verify_jwt vivo x config.toml do repo, nos dois ambientes.
    for amb, ref in (("dev", DEV), ("producao", PROD)):
        vivo = edge_verify_vivo(ref)
        for slug in sorted(set(verify_repo) | set(vivo)):
            if verify_repo.get(slug) != vivo.get(slug):
                divergencias.append(
                    f"edge_functions:{slug} verify_jwt em {amb} "
                    f"({vivo.get(slug)}) difere do config.toml "
                    f"({verify_repo.get(slug)})")
    resumo = {c: {"dev": len(dev[c]), "producao": len(prod[c]),
                  "cadeia": len(esperado[c])}
              for c in ("tabelas", "views", "funcoes", "policies", "triggers")}
    if como_json:
        print(json.dumps({"resumo": resumo, "divergencias": divergencias,
                          "conhecidos": sorted(set(conhecidos_nome + conhecidos_conteudo)),
                          "avisos": avisos,
                          "contagens_dev": dev["contagens"],
                          "contagens_producao": prod["contagens"]},
                         ensure_ascii=False, indent=1))
    else:
        print("Banco vivo x cadeia (somente leitura)")
        for c, r in resumo.items():
            print(f"  {c}: dev={r['dev']} producao={r['producao']} cadeia={r['cadeia']}")
        for c in CATEGORIAS_CONTEUDO:
            if c not in resumo:
                print(f"  {c}: dev={len(dev_c.get(c, {}))} "
                      f"producao={len(prod_c.get(c, {}))} (conteudo)")
        tot_d = sum(v for v in dev["contagens"].values() if v and v > 0)
        tot_p = sum(v for v in prod["contagens"].values() if v and v > 0)
        print(f"  linhas (estimativa pg_class): dev~{tot_d} producao~{tot_p}")
        for a in avisos:
            print(f"  AVISO {a}")
        conhecidos = sorted(set(conhecidos_nome + conhecidos_conteudo))
        if conhecidos:
            print(f"  legado conhecido rotulado ({len(conhecidos)}, sem alarme): "
                  + ", ".join(conhecidos))
        if divergencias:
            print(f"DIVERGENCIAS ({len(divergencias)}):")
            for d in divergencias:
                print(f"  - {d}")
        else:
            print("SEM DIVERGENCIA NOVA: nomes e conteudo conferem (legado rotulado a parte).")
    return 2 if divergencias else 0


if __name__ == "__main__":
    sys.exit(main())

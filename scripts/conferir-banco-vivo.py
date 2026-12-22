#!/usr/bin/env python3
"""Conferencia banco vivo x repo (v1.100; v1.107 por conteudo).

Somente leitura. Compara o catalogo de DEV e PRODUCAO (tabelas, views,
funcoes, policies, triggers + contagem de linhas por tabela) entre si
e com o esperado da cadeia versionada em docs/banco (snapshot + deltas).

Uso (na maquina do dono, com o conector custom.supabase conectado):
  python3 scripts/conferir-banco-vivo.py [--json]
  python3 scripts/conferir-banco-vivo.py --gerar-base
      (regrava docs/banco/conteudo-conhecido.json a partir do vivo;
       so depois de conferir a divergencia e aceitar o novo estado)

v1.107: alem dos nomes, compara o CONTEUDO normalizado (hash) de
funcoes, views, policies e triggers: dev x producao e vivo x base
conhecida versionada no repo. Legado conhecido (so-producao, storage,
trigger de notificacao) fica rotulado na base e NAO gera alarme;
mudanca de conteudo num objeto conhecido, objeto novo ou sumido gera
divergencia (exit 2). Segredo/URL do trigger de notificacao sao
redigidos antes do hash (nunca impressos nem gravados).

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
PENDENTE_CONHECIDO = {
    "funcoes:imagem_referencias",
    "triggers:participacao.zz_trg_cota_time",
    "triggers:gol.zz_trg_cota_time",
    "triggers:encontro_participacao.zz_trg_cota_time",
    "triggers:mensalidade.zz_trg_cota_time",
    "triggers:movimento_caixa.zz_trg_cota_time",
    "triggers:evento_vendedor.zz_trg_cota_time",
    "triggers:confirmacao_presenca.zz_trg_cota_time",
    "triggers:voto_craque.zz_trg_cota_time",
}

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
    arquivos = ["schema-producao.sql.txt"] + sorted(
        f for f in os.listdir(pasta) if re.match(r"v\d+.*\.sql\.txt$", f))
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
              "confirmacao_presenca", "voto_craque"):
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


CONTEUDO_SQL = """
select jsonb_build_object(
 'funcoes', (select coalesce(jsonb_object_agg(
   p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
   pg_get_functiondef(p.oid)),'{}')
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'),
 'views', (select coalesce(jsonb_object_agg(viewname,
   pg_get_viewdef(('public.'||quote_ident(viewname))::regclass,true)),'{}')
   from pg_views where schemaname='public'),
 'policies', (select coalesce(jsonb_object_agg(
   schemaname||'.'||tablename||'.'||policyname,
   jsonb_build_object('cmd',cmd,'roles',roles,'qual',qual,
                      'with_check',with_check)),'{}')
   from pg_policies where schemaname in ('public','storage')),
 'triggers', (select coalesce(jsonb_object_agg(
   c.relname||'.'||t.tgname, pg_get_triggerdef(t.oid,true)),'{}')
   from pg_trigger t join pg_class c on c.oid=t.tgrelid
   join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and not t.tgisinternal)
) as conteudo;
"""

BASE_CONTEUDO = os.path.join(RAIZ, "docs", "banco", "conteudo-conhecido.json")


def normalizar(valor):
    """Hash estavel do conteudo: espacos, caixa, cast redundante e
    segredo/URL de projeto (trigger de notificacao) fora da conta."""
    texto = valor if isinstance(valor, str) else json.dumps(
        valor, sort_keys=True, ensure_ascii=False)
    texto = re.sub(r"https://[a-z0-9]+\.supabase\.co", "https://<projeto>", texto)
    texto = re.sub(r'("x-notificacao-secret"\s*:\s*")[^"]*(")',
                   r"\1<segredo>\2", texto)
    texto = re.sub(r"::(integer|bigint|text|boolean)\b", "", texto)
    texto = re.sub(r"\(([a-z_][a-z0-9_]*)\)", r"\1", texto)
    texto = re.sub(r"\s+", " ", texto).strip().lower().rstrip(";")
    return hashlib.sha256(texto.encode()).hexdigest()


def conteudo(ref):
    bruto = query(ref, CONTEUDO_SQL)[0]["conteudo"]
    return {chave: {obj: normalizar(v) for obj, v in objetos.items()}
            for chave, objetos in bruto.items()}


def gerar_base(dev_c, prod_c):
    base = {"_nota": "hashes normalizados do conteudo vivo aceito "
                      "(v1.107); regerar so apos conferir divergencia",
            "objetos": {}}
    for chave in ("funcoes", "views", "policies", "triggers"):
        base["objetos"][chave] = {}
        for obj in sorted(set(dev_c[chave]) | set(prod_c[chave])):
            entrada = {}
            if obj in dev_c[chave]:
                entrada["dev"] = dev_c[chave][obj]
            if obj in prod_c[chave]:
                entrada["producao"] = prod_c[chave][obj]
            if obj not in dev_c[chave] or obj not in prod_c[chave]:
                entrada["legado_conhecido"] = True
            base["objetos"][chave][obj] = entrada
    with open(BASE_CONTEUDO, "w", encoding="utf-8") as f:
        json.dump(base, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    total = sum(len(v) for v in base["objetos"].values())
    print(f"BASE GRAVADA {BASE_CONTEUDO} objetos={total}")


def conferir_conteudo(dev_c, prod_c):
    """Divergencias de conteudo; legado conhecido nao alarma."""
    divergencias, conhecidos = [], []
    if not os.path.exists(BASE_CONTEUDO):
        return ["conteudo: base conhecida ausente (rodar --gerar-base)"], []
    with open(BASE_CONTEUDO, encoding="utf-8") as f:
        base = json.load(f)["objetos"]
    for chave in ("funcoes", "views", "policies", "triggers"):
        esperado = base.get(chave, {})
        for obj in sorted(set(dev_c[chave]) & set(prod_c[chave])):
            if dev_c[chave][obj] != prod_c[chave][obj]:
                divergencias.append(
                    f"conteudo {chave}:{obj} difere dev x producao")
        for obj in sorted(set(esperado) | set(dev_c[chave]) | set(prod_c[chave])):
            esp = esperado.get(obj)
            if esp is None:
                divergencias.append(f"conteudo {chave}:{obj} NOVO fora da base")
                continue
            for amb, vivo in (("dev", dev_c[chave]), ("producao", prod_c[chave])):
                if amb in esp and vivo.get(obj) != esp[amb]:
                    divergencias.append(
                        f"conteudo {chave}:{obj} mudou em {amb} vs base")
                elif amb not in esp and obj in vivo:
                    divergencias.append(
                        f"conteudo {chave}:{obj} apareceu em {amb} fora da base")
            if esp.get("legado_conhecido"):
                conhecidos.append(f"{chave}:{obj}")
    return divergencias, conhecidos


def main():
    como_json = "--json" in sys.argv
    dev, prod = catalogo(DEV), catalogo(PROD)
    dev_c, prod_c = conteudo(DEV), conteudo(PROD)
    if "--gerar-base" in sys.argv:
        gerar_base(dev_c, prod_c)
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
    div_conteudo, conhecidos_conteudo = conferir_conteudo(dev_c, prod_c)
    divergencias.extend(div_conteudo)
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

#!/usr/bin/env python3
"""v1.115 (auditoria v1.112 cruzamento M8): restauracao COMPLETA provada.

O ensaio diario do backup prova DADO (schema isolado no dev). Este
prova o SISTEMA num Postgres do zero: cadeia versionada (snapshot +
seed + deltas, via scripts/ensaiar-sql.sh) + dados do pacote do
backup restaurados nas tabelas reais de public + sequences +
auth_usuarios_sem_senha em auth.users (sem senha, declarado) +
conferencia de estrutura (tabelas/views/funcoes/policies/RLS/
buckets) e de dado (contagem+hash por tabela contra o manifesto).

Uso:
  # prova real (local, Postgres efemero ja de pe e VAZIO):
  PSQL="psql -h localhost -U postgres -d restauracao" \
    python3 scripts/ensaio-restauracao-completa.py \
      --backup ~/workspace/nerd-do-campo/backups/backup-....json.gz.cms
  # CI: banco ja ensaiado pela cadeia; pacote sintetico dele mesmo,
  # apaga os dados e restaura (round-trip completo sem dado real):
  PSQL="psql -h localhost -U postgres -d ensaio" \
    python3 scripts/ensaio-restauracao-completa.py --sintetico

Limites declarados (nao provados aqui): senha de Auth (backup nao
exporta hash; usuario redefine), arquivos do Storage (inventario;
assumido pelo dono), Edge Functions/envs/Vercel (versionados no
repo, redeploy a parte -- ver docs/banco/README.md).
"""
import argparse, json, os, shlex, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from backup_semanal import ler_pacote, hash_rows, conferir_fk_orfa, conferir_carimbo


def psql(sql, tuplas=False):
    cmd = shlex.split(os.environ.get("PSQL", "psql"))
    args = cmd + ["-v", "ON_ERROR_STOP=1", "-q"]
    if tuplas:
        args += ["-t", "-A"]
    r = subprocess.run(args, input=sql, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit(f"psql falhou: {r.stderr.strip()[-1200:]}")
    return r.stdout.strip()


def tabelas_public():
    saida = psql("select table_name from information_schema.tables "
                 "where table_schema='public' and table_type='BASE TABLE' "
                 "order by 1;", tuplas=True)
    return [l for l in saida.splitlines() if l]


def dump_tabela(tabela):
    saida = psql(
        "select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) "
        f'from public."{tabela}" x;', tuplas=True)
    return json.loads(saida or "[]")


def pacote_sintetico():
    tabelas = {t: dump_tabela(t) for t in tabelas_public()}
    seqs = json.loads(psql(
        "select coalesce(jsonb_agg(jsonb_build_object('nome', sequencename,"
        " 'ultimo', last_value)), '[]'::jsonb) from pg_sequences "
        "where schemaname='public';", tuplas=True) or "[]")
    versao = psql("select valor from public.config_sistema "
                  "where chave='versao_banco';", tuplas=True)
    return {
        "versao_banco": versao or None,
        "tabelas": tabelas,
        "manifesto": {t: {"linhas": len(r), "sha256": hash_rows(r)}
                      for t, r in tabelas.items()},
        "sequences": seqs,
        "auth_usuarios_sem_senha": [],
        "storage_objetos": [],
    }


def restaurar_dados(pacote):
    """Apaga o conteudo de public e carrega o pacote. session_
    replication_role=replica desliga FK/trigger durante a carga
    (ordem das tabelas nao importa); a conferencia de FK orfa do
    pacote roda antes, em conferir_fk_orfa."""
    nomes = tabelas_public()
    faltando = [t for t in pacote["tabelas"] if t not in nomes]
    if faltando:
        raise SystemExit(f"tabelas do pacote sem estrutura restaurada: {faltando}")
    comandos = ["begin;", "set local session_replication_role = replica;"]
    for t in nomes:
        comandos.append(f'truncate table public."{t}" cascade;')
    for t, rows in pacote["tabelas"].items():
        if not rows:
            continue
        literal = json.dumps(rows, ensure_ascii=False).replace("'", "''")
        comandos.append(
            f'insert into public."{t}" overriding system value select * from '
            f"jsonb_populate_recordset(null::public.\"{t}\", '{literal}'::jsonb);")
    for s in pacote.get("sequences") or []:
        if s.get("ultimo") is not None:
            comandos.append(
                f"select setval('public.\"{s['nome']}\"', {int(s['ultimo'])});")
    # Auth sem senha: identidade volta, senha o usuario redefine.
    for u in pacote.get("auth_usuarios_sem_senha") or []:
        comandos.append(
            "insert into auth.users (id, email, created_at) values "
            f"('{u['id']}', '{str(u.get('email') or '').replace(chr(39), chr(39)*2)}', "
            f"'{u.get('created_at') or 'now()'}') on conflict (id) do nothing;")
    comandos.append("commit;")
    # Constraint validada na cadeia mas violada por dado real (ex.:
    # ck_temporada_datas, guardada na v1.112 e nao validada em
    # producao): restaurar de verdade exige rebaixar p/ NOT VALID,
    # igual ao estado de origem -- nao apagar o dado nem a regra.
    # Cada rebaixamento e reportado; regra continua valendo p/ linha
    # nova (NOT VALID so dispensa a linha antiga).
    rebaixadas = []
    for _ in range(10):
        try:
            psql("\n".join(comandos))
            for tabela, nome, ddl in rebaixadas:
                psql(f'alter table public."{tabela}" add constraint '
                     f'"{nome}" {ddl} not valid;')
            return [f"{t}.{n}" for t, n, _ in rebaixadas]
        except SystemExit as e:
            import re
            m = re.search(r'violates check constraint "([^"]+)"', str(e))
            if not m:
                raise
            nome = m.group(1)
            definicao = psql(
                "select c.relname || '|' || pg_get_constraintdef(con.oid) "
                "from pg_constraint con join pg_class c on c.oid=con.conrelid "
                "join pg_namespace n on n.oid=c.relnamespace "
                f"where n.nspname='public' and con.conname='{nome}';",
                tuplas=True)
            tabela, ddl = definicao.split("|", 1)
            # NOT VALID ainda barra INSERT novo: derruba durante a
            # carga e recria NOT VALID depois (linha antiga fica,
            # linha nova volta a ser barrada, igual a origem).
            psql(f'alter table public."{tabela}" drop constraint "{nome}";')
            rebaixadas.append((tabela, nome, ddl))
            print(f"AVISO constraint rebaixada p/ NOT VALID (dado real "
                  f"viola, igual a origem): {tabela}.{nome}")
    raise SystemExit("constraints violadas demais (>10) na restauracao")


def hash_canonico(rows):
    # numeric volta do Postgres como 0.0 onde a origem tinha 0 (mesmo
    # valor, outra representacao JSON): normaliza numero integral.
    def norm(v):
        if isinstance(v, float) and v.is_integer():
            return int(v)
        if isinstance(v, dict):
            return {k: norm(x) for k, x in v.items()}
        if isinstance(v, list):
            return [norm(x) for x in v]
        return v
    return hash_rows([norm(r) for r in rows])


def conferir(pacote):
    falhas = []
    for t, esperado in pacote["manifesto"].items():
        rows = dump_tabela(t)
        if len(rows) != esperado["linhas"] or \
                hash_canonico(rows) != hash_canonico(pacote["tabelas"][t]):
            falhas.append(f"tabela {t}: contagem/hash nao confere apos restaurar")
    # estrutura: pisos = contagem real da cadeia (v1.130, cruzamento
    # B1 da v1.129: funcoes 105->106 (contagem da cadeia v1.129;
    # policies da cadeia sao 154 -- 159 era banco vivo, o ensaio
    # mediu e reprovou o piso errado); delta que cria
    # funcao/policy sobe o piso junto, senao a folga reabre)
    estrutura = psql("""
select (select count(*) from pg_tables where schemaname='public'),
       (select count(*) from pg_tables where schemaname='public' and not rowsecurity),
       (select count(*) from pg_views where schemaname='public'),
       (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
         where n.nspname='public'),
       (select count(*) from pg_policies where schemaname='public'),
       (select count(*) from storage.buckets),
       (select count(*) from auth.users);""", tuplas=True)
    tab, sem_rls, views, funcoes, policies, buckets, auth = (
        int(x) for x in estrutura.split("|"))
    if tab < 47: falhas.append(f"tabelas={tab} (<47)")
    if sem_rls: falhas.append(f"tabelas sem RLS={sem_rls}")
    if views < 27: falhas.append(f"views={views} (<27)")
    if funcoes < 107: falhas.append(f"funcoes={funcoes} (<107)")  # v1.131: +cota_times_dono
    if policies < 154: falhas.append(f"policies={policies} (<154)")
    if buckets != 4: falhas.append(f"buckets={buckets} (!=4)")
    esperado_auth = len(pacote.get("auth_usuarios_sem_senha") or [])
    if esperado_auth and auth < esperado_auth:
        falhas.append(f"auth.users={auth} (<{esperado_auth} do pacote)")
    return falhas, dict(tabelas=tab, views=views, funcoes=funcoes,
                        policies=policies, buckets=buckets, auth=auth)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--backup", help="arquivo .json.gz.cms do backup real")
    ap.add_argument("--sintetico", action="store_true",
                    help="pacote do banco atual (CI, apos a cadeia)")
    ap.add_argument("--aceitar-versao-antiga", action="store_true",
                    help="restaura pacote mais antigo/sem carimbo que a "
                         "cadeia (seed de tabela nova se perde)")
    args = ap.parse_args()
    if bool(args.backup) == args.sintetico:
        raise SystemExit("use --backup ARQUIVO ou --sintetico")
    if args.backup:
        # Banco do zero: cadeia completa primeiro (snapshot+seed+deltas)
        r = subprocess.run(["bash", "scripts/ensaiar-sql.sh"],
                           capture_output=True, text=True)
        print(r.stdout[-2000:])
        if r.returncode != 0:
            raise SystemExit(f"cadeia falhou: {r.stderr[-800:]}")
        pacote = ler_pacote(os.path.expanduser(args.backup))
        origem = os.path.basename(args.backup)
    else:
        pacote = pacote_sintetico()
        origem = "sintetico (banco ensaiado)"
    # v1.128 (M3): carimbo do pacote x cadeia aplicada, ANTES do
    # truncate -- pacote de geracao antiga nao apaga seed em silencio.
    versao_cadeia = psql("select valor from public.config_sistema "
                         "where chave='versao_banco';", tuplas=True)
    problemas = conferir_carimbo(pacote, versao_cadeia,
                                 aceitar_antiga=args.aceitar_versao_antiga)
    if problemas:
        raise SystemExit("RESTAURACAO RECUSADA (carimbo): "
                         + "; ".join(problemas))
    fora = [t for t in tabelas_public() if t not in pacote["tabelas"]]
    if fora:
        print(f"AVISO tabelas da cadeia fora do pacote (ficam vazias "
              f"apos o truncate): {fora}")
    print(f"carimbo pacote={pacote.get('versao_banco')} "
          f"cadeia={versao_cadeia} confere")
    falhas = conferir_fk_orfa(pacote) if pacote.get("fks") else []
    rebaixadas = restaurar_dados(pacote)
    falhas_conf, estrutura = conferir(pacote)
    falhas += falhas_conf
    if falhas:
        raise SystemExit(f"RESTAURACAO COMPLETA FALHOU: {falhas}")
    total = sum(m["linhas"] for m in pacote["manifesto"].values())
    print(f"RESTAURACAO COMPLETA OK origem={origem} "
          f"tabelas_dado={len(pacote['manifesto'])} linhas={total} "
          f"estrutura={estrutura} sequences="
          f"{len([s for s in pacote.get('sequences') or [] if s.get('ultimo') is not None])} "
          f"storage_inventario={len(pacote.get('storage_objetos') or [])} "
          f"(arquivos nao restaurados: assumido) auth_sem_senha="
          f"{len(pacote.get('auth_usuarios_sem_senha') or [])} "
          f"constraints_not_valid={rebaixadas}")


if __name__ == "__main__":
    main()

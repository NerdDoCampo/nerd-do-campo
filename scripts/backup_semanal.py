#!/usr/bin/env python3
"""Backup semanal do Nerd do Campo (producao) + ensaio de restauracao no dev.

v1.100 (auditoria v1.99 banco M1): exportacao atomica, arquivo
criptografado, permissoes fechadas, retencao so apos ensaio verde,
ensaio com FK/sequences/hash e manifesto externo assinado.

Uso:
  python3 backup_semanal.py tudo     # backup + ensaio local + copia
                                     # externa (Gmail do sistema) +
                                     # ensaio da copia externa + retencao
                                     # (so poda se tudo verde)
  python3 backup_semanal.py externo [arquivo]  # envia copia externa
  python3 backup_semanal.py ensaio-externo     # baixa a mais nova do
                                     # Gmail e ensaia a restauracao
  python3 backup_semanal.py backup   # so exporta (NAO poda retencao)
  python3 backup_semanal.py ensaio [arquivo]  # ensaia o mais novo (ou o dado);
                                     # le tambem backup antigo em claro
                                     # (.json.gz) p/ compatibilidade
  python3 backup_semanal.py gerar-chaves  # cria o par de chaves se faltar

Como funciona:
- Atomico: a lista de tabelas vem numa chamada; TODOS os dados
  (tabelas + sequences + inventario storage + auth sem senha + catalogo
  de FKs) vem numa UNICA instrucao SQL = um unico snapshot do Postgres,
  sem escrita cruzando a exportacao (filha sem pai etc.).
- Criptografia: gzip -> openssl cms -encrypt (AES-256-CBC, chave de
  sessao envolvida pela chave publica RSA-3072). Arquivo .json.gz.cms.
  A chave publica/certificado fica em .backup-chaves/ (o cron so
  precisa dela p/ criptografar); a privada fica FORA do diretorio de
  backups, em .backup-chaves/privada.pem com permissao 600, e so e
  usada no ensaio/assinatura. PENDENTE DO DONO: copiar a chave privada
  (e os backups) p/ fora desta maquina — sem isso, perder a maquina
  perde backup e chave juntos; com a privada fora, o ensaio semanal
  passa a ser manual (documentado no relatorio v1.100).
- Manifesto externo: <arquivo>.manifest.json (contagens, sha256 do
  arquivo criptografado, snapshot) + <arquivo>.manifest.sig (assinatura
  RSA da chave privada; ensaio verifica com a publica).
- Permissoes: diretorio de backups 700, arquivos 600.
- Copia externa (v1.107): o arquivo criptografado + manifesto +
  assinatura vao por e-mail para a propria caixa do sistema
  (nerddocampo10@gmail.com, Gmail conectado; ~264 KB, longe do teto
  de 25 MB). A chave privada NUNCA vai nesse e-mail: ela fica nesta
  maquina e a copia dela e passo do dono em lugar separado da caixa
  (gerenciador de senhas/pen drive). Retencao externa: 8 mensagens,
  as mais velhas vao para a lixeira do Gmail (recuperavel 30 dias).
- Retencao: 8 mais novos, podada SOMENTE depois de ensaio verde do
  backup recem-gerado E da copia externa (modo tudo).
- Ensaio: descriptografa, verifica manifesto/assinatura/hash, confere
  FK orfa dentro do pacote (falha se FK validada tiver orfao), restaura
  num schema isolado e unico do dev (ensaio_backup_<pid>), confere
  contagem+hash por tabela, recria as sequences com setval e confere
  o valor, e apaga o schema SEMPRE (finally). Schemas de ensaio
  esquecidos de rodadas mortas sao limpos no inicio do ensaio.
- Sem credencial no codigo: conector custom.supabase (surrogate).
  Producao somente leitura (exportacao); ensaio escreve so no dev.
- Nao exporta senha/hash de auth; storage e inventario (nao os arquivos).
  DDL continua versionado no repo (docs/banco).
"""
import gzip, hashlib, io, json, os, re, subprocess, sys, tempfile, urllib.request, urllib.error
from datetime import datetime, timezone

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
try:
    from dynamic_credentials import add_surrogate_to_request, read_json_response
except ImportError:  # CI sem conector: testes de logica pura rodam
    add_surrogate_to_request = read_json_response = None

PROD = "nxztffulmvohduvudbhg"
DEV = "rvkzzmguvooeqjossjzb"
BASE = os.path.dirname(os.path.abspath(__file__))
# No repo (scripts/) a base de dados continua sendo ~/workspace/nerd-do-campo
if os.path.basename(BASE) == "scripts":
    BASE = os.path.expanduser("~/workspace/nerd-do-campo")
DIR = os.path.join(BASE, "backups")
DIR_CHAVES = os.path.join(BASE, ".backup-chaves")
CHAVE_PRIVADA = os.path.join(DIR_CHAVES, "privada.pem")
CERT_PUBLICO = os.path.join(DIR_CHAVES, "publica-cert.pem")
RETENCAO = 8
GMAIL_CLI = "/opt/hatch/bin/hatch_gws_cli"
GMAIL_CONTA = "3415a06600064e018129a6f7033a52e3"  # nerddocampo10@gmail.com
GMAIL_DESTINO = "nerddocampo10@gmail.com"
ASSUNTO_EXTERNO = "[BACKUP-NERD]"


def query(ref, sql):
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode(), method="POST")
    req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, "custom.supabase", allowed_hosts=["api.supabase.com"])
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return read_json_response(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"ERRO {e.code} em {ref}: {e.read().decode()[:500]}")


def hash_rows(rows):
    canon = sorted(json.dumps(r, sort_keys=True, ensure_ascii=False) for r in rows)
    return hashlib.sha256("\n".join(canon).encode()).hexdigest()


def garantir_diretorios():
    os.makedirs(DIR, exist_ok=True)
    os.chmod(DIR, 0o700)
    os.makedirs(DIR_CHAVES, exist_ok=True)
    os.chmod(DIR_CHAVES, 0o700)


def gerar_chaves():
    garantir_diretorios()
    if os.path.exists(CHAVE_PRIVADA) and os.path.exists(CERT_PUBLICO):
        print("CHAVES OK ja existem (privada fora do diretorio de backups, 600)")
        return
    subprocess.run(["openssl", "genrsa", "-out", CHAVE_PRIVADA, "3072"],
                   check=True, capture_output=True)
    os.chmod(CHAVE_PRIVADA, 0o600)
    subprocess.run(["openssl", "req", "-new", "-x509", "-key", CHAVE_PRIVADA,
                    "-out", CERT_PUBLICO, "-days", "3650",
                    "-subj", "/CN=nerd-do-campo-backup"],
                   check=True, capture_output=True)
    os.chmod(CERT_PUBLICO, 0o644)
    print("CHAVES GERADAS: copie a chave privada p/ FORA desta maquina "
          "(pendente do dono); sem ela o backup criptografado nao abre.")


def openssl(args, entrada):
    r = subprocess.run(["openssl"] + args, input=entrada, capture_output=True)
    if r.returncode != 0:
        raise SystemExit(f"ERRO openssl {args[0]}: {r.stderr.decode()[:300]}")
    return r.stdout


def criptografar(dados_gzip):
    return openssl(["cms", "-encrypt", "-binary", "-aes-256-cbc",
                    "-outform", "DER", CERT_PUBLICO], dados_gzip)


def descriptografar(dados_cms):
    return openssl(["cms", "-decrypt", "-binary", "-inform", "DER",
                    "-inkey", CHAVE_PRIVADA], dados_cms)


def assinar(dados):
    return openssl(["dgst", "-sha256", "-sign", CHAVE_PRIVADA], dados)


def verificar_assinatura(dados, assinatura):
    pub = openssl(["x509", "-in", CERT_PUBLICO, "-pubkey", "-noout"], b"")
    with open("/tmp/.ndc-pub.pem", "wb") as f:
        f.write(pub)
    with open("/tmp/.ndc-sig.bin", "wb") as f:
        f.write(assinatura)
    r = subprocess.run(["openssl", "dgst", "-sha256", "-verify", "/tmp/.ndc-pub.pem",
                        "-signature", "/tmp/.ndc-sig.bin"],
                       input=dados, capture_output=True)
    return r.returncode == 0


def tabelas(ref):
    rows = query(ref, "select table_name from information_schema.tables "
                      "where table_schema='public' and table_type='BASE TABLE' order by 1")
    return [r["table_name"] for r in rows]


def exportar_atomico():
    """Uma unica instrucao SQL com tudo = um snapshot consistente."""
    nomes = tabelas(PROD)
    partes = ", ".join(
        f"'{t}', (select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) "
        f'from public."{t}" x)' for t in nomes)
    sql = f"""
select jsonb_build_object(
  'snapshot', pg_current_snapshot()::text,
  'tabelas', jsonb_build_object({partes}),
  'sequences', (select coalesce(jsonb_agg(jsonb_build_object(
        'nome', sequencename, 'ultimo', last_value,
        'incremento', increment_by) order by sequencename),'[]')
      from pg_sequences where schemaname='public'),
  'storage_objetos', (select coalesce(jsonb_agg(jsonb_build_object(
        'bucket_id', bucket_id, 'name', name,
        'bytes', metadata->>'size') order by bucket_id, name),'[]')
      from storage.objects),
  'auth_usuarios_sem_senha', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'email', email, 'created_at', created_at)
        order by created_at),'[]') from auth.users),
  'fks', (select coalesce(jsonb_agg(jsonb_build_object(
        'nome', con.conname, 'tabela', cl.relname,
        'colunas', (select jsonb_agg(a.attname order by k.ord)
                      from unnest(con.conkey) with ordinality k(attnum, ord)
                      join pg_attribute a on a.attrelid=con.conrelid
                       and a.attnum=k.attnum),
        'ref_tabela', rf.relname,
        'ref_colunas', (select jsonb_agg(a.attname order by k.ord)
                      from unnest(con.confkey) with ordinality k(attnum, ord)
                      join pg_attribute a on a.attrelid=con.confrelid
                       and a.attnum=k.attnum),
        'validada', con.convalidated)),'[]')
      from pg_constraint con
      join pg_class cl on cl.oid=con.conrelid
      join pg_class rf on rf.oid=con.confrelid
      join pg_namespace n on n.oid=cl.relnamespace
      join pg_namespace nr on nr.oid=rf.relnamespace
     where con.contype='f' and n.nspname='public' and nr.nspname='public')
) as pacote;
"""
    return query(PROD, sql)[0]["pacote"]


def backup():
    garantir_diretorios()
    gerar_chaves()
    bruto = exportar_atomico()
    dados = bruto["tabelas"]
    manifesto = {t: {"linhas": len(rows), "sha256": hash_rows(rows)}
                 for t, rows in dados.items()}
    pacote = {
        "versao_formato": 2,
        "gerado_em": datetime.now(timezone.utc).isoformat(),
        "origem": "producao",
        "snapshot": bruto["snapshot"],
        "tabelas": dados, "manifesto": manifesto,
        "sequences": bruto["sequences"],
        "fks": bruto["fks"],
        "storage_objetos": bruto["storage_objetos"],
        "auth_usuarios_sem_senha": bruto["auth_usuarios_sem_senha"],
        "schema_ddl": "repo docs/banco/schema-producao.sql.txt + deltas v1xx",
    }
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb") as f:
        f.write(json.dumps(pacote, ensure_ascii=False).encode())
    cifrado = criptografar(buf.getvalue())
    nome = f"backup-{datetime.now().strftime('%Y-%m-%d-%H%M')}.json.gz.cms"
    caminho = os.path.join(DIR, nome)
    tmp = caminho + ".tmp"
    with open(tmp, "wb") as f:
        f.write(cifrado)
    os.chmod(tmp, 0o600)
    os.replace(tmp, caminho)
    externo = {
        "arquivo": nome, "gerado_em": pacote["gerado_em"],
        "snapshot": bruto["snapshot"],
        "sha256_arquivo": hashlib.sha256(cifrado).hexdigest(),
        "bytes": len(cifrado),
        "tabelas": len(manifesto),
        "linhas": sum(m["linhas"] for m in manifesto.values()),
        "sequences": len(bruto["sequences"]),
        "storage_objetos": len(bruto["storage_objetos"]),
        "auth_usuarios": len(bruto["auth_usuarios_sem_senha"]),
        "manifesto_tabelas": manifesto,
    }
    manifesto_bytes = json.dumps(externo, ensure_ascii=False, indent=1).encode()
    with open(caminho + ".manifest.json", "wb") as f:
        f.write(manifesto_bytes)
    os.chmod(caminho + ".manifest.json", 0o600)
    with open(caminho + ".manifest.sig", "wb") as f:
        f.write(assinar(manifesto_bytes))
    os.chmod(caminho + ".manifest.sig", 0o600)
    print(f"BACKUP OK {nome} criptografado tabelas={externo['tabelas']} "
          f"linhas={externo['linhas']} sequences={externo['sequences']} "
          f"storage={externo['storage_objetos']} auth={externo['auth_usuarios']} "
          f"bytes={externo['bytes']} snapshot={bruto['snapshot']}")
    return caminho


def arquivos_backup():
    if not os.path.isdir(DIR):
        return []
    return sorted(f for f in os.listdir(DIR)
                  if f.startswith("backup-")
                  and (f.endswith(".json.gz.cms") or f.endswith(".json.gz")))


def podar_retencao():
    """So chamar DEPOIS de ensaio verde (modo tudo)."""
    arquivos = arquivos_backup()
    for velho in arquivos[:-RETENCAO]:
        for sufixo in ("", ".manifest.json", ".manifest.sig"):
            alvo = os.path.join(DIR, velho + sufixo)
            if os.path.exists(alvo):
                os.remove(alvo)
        print(f"RETENCAO podou {velho}")
    # permissoes fechadas tambem nos que ficam (incl. legado em claro)
    for f in arquivos_backup():
        os.chmod(os.path.join(DIR, f), 0o600)


def ler_pacote(caminho):
    bruto = open(caminho, "rb").read()
    if caminho.endswith(".cms"):
        # manifesto externo + assinatura + hash do arquivo
        man_path, sig_path = caminho + ".manifest.json", caminho + ".manifest.sig"
        if os.path.exists(man_path) and os.path.exists(sig_path):
            man_bytes = open(man_path, "rb").read()
            if not verificar_assinatura(man_bytes, open(sig_path, "rb").read()):
                raise SystemExit("ENSAIO FALHOU assinatura do manifesto nao confere")
            externo = json.loads(man_bytes)
            if externo["sha256_arquivo"] != hashlib.sha256(bruto).hexdigest():
                raise SystemExit("ENSAIO FALHOU sha256 do arquivo != manifesto externo")
            print("manifesto externo: assinatura e sha256 conferem")
        else:
            print("AVISO sem manifesto externo/assinatura ao lado do arquivo")
        gzip_bytes = descriptografar(bruto)
    else:
        print("AVISO backup antigo em claro (.json.gz) — compatibilidade de leitura")
        gzip_bytes = bruto
    return json.loads(gzip.decompress(gzip_bytes))


def conferir_fk_orfa(pacote):
    """Orfao dentro do pacote: falha em FK validada, avisa em NOT VALID."""
    falhas, avisos = [], []
    tabelas_dados = pacote["tabelas"]
    for fk in pacote.get("fks") or []:
        pai = tabelas_dados.get(fk["ref_tabela"])
        filho = tabelas_dados.get(fk["tabela"])
        if pai is None or filho is None:
            continue
        chaves_pai = {tuple(str(r.get(c)) for c in fk["ref_colunas"]) for r in pai}
        orfaos = 0
        for r in filho:
            valores = [r.get(c) for c in fk["colunas"]]
            if any(v is None for v in valores):
                continue
            if tuple(str(v) for v in valores) not in chaves_pai:
                orfaos += 1
        if orfaos:
            msg = f"{fk['tabela']}.{','.join(fk['colunas'])} -> {fk['ref_tabela']}: {orfaos} orfao(s)"
            (falhas if fk.get("validada") else avisos).append(msg)
    for a in avisos:
        print(f"AVISO FK nao validada com orfao no pacote: {a}")
    return falhas


def dump_tabela(ref, schema, tabela):
    rows = query(ref, f"select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as dados "
                      f'from "{schema}"."{tabela}" t')
    return rows[0]["dados"]


def ensaio(caminho=None):
    garantir_diretorios()
    if not caminho:
        arquivos = arquivos_backup()
        if not arquivos:
            raise SystemExit("sem backup para ensaiar")
        caminho = os.path.join(DIR, arquivos[-1])
    pacote = ler_pacote(caminho)
    falhas = conferir_fk_orfa(pacote)
    if not pacote.get("fks"):
        print("AVISO pacote sem catalogo de FK (formato antigo): FK nao conferida")
    schema = f"ensaio_backup_{os.getpid()}"
    # limpa schemas de ensaio esquecidos (processo morto no meio)
    query(DEV, "do $$ declare s text; begin "
               "for s in select nspname from pg_namespace "
               "where nspname like 'ensaio\\_backup%' loop "
               "execute 'drop schema if exists ' || quote_ident(s) || ' cascade'; "
               "end loop; end $$;")
    query(DEV, f'create schema "{schema}";')
    try:
        for t, rows in pacote["tabelas"].items():
            query(DEV, f'create table "{schema}"."{t}" (like public."{t}" including defaults);')
            if rows:
                literal = json.dumps(rows, ensure_ascii=False).replace("'", "''")
                query(DEV, f"insert into \"{schema}\".\"{t}\" "
                           f"select * from jsonb_populate_recordset(null::\"{schema}\".\"{t}\", '{literal}'::jsonb);")
            restaurado = dump_tabela(DEV, schema, t)
            esperado = pacote["manifesto"][t]
            if len(restaurado) != esperado["linhas"] or hash_rows(restaurado) != esperado["sha256"]:
                falhas.append(f"tabela {t}: contagem/hash nao confere")
        # sequences: recria com setval e confere o ultimo valor
        seqs = [s for s in pacote.get("sequences") or [] if s.get("ultimo") is not None]
        if seqs:
            comandos = []
            for s in seqs:
                comandos.append(f'create sequence "{schema}"."{s["nome"]}";')
                comandos.append(f"select setval('\"{schema}\".\"{s['nome']}\"', {int(s['ultimo'])});")
            query(DEV, " ".join(comandos))
            conferidas = query(DEV,
                "select sequencename, last_value from pg_sequences "
                f"where schemaname='{schema}'")
            mapa = {r["sequencename"]: r["last_value"] for r in conferidas}
            for s in seqs:
                if mapa.get(s["nome"]) != s["ultimo"]:
                    falhas.append(f"sequence {s['nome']}: {mapa.get(s['nome'])} != {s['ultimo']}")
            print(f"sequences conferidas: {len(seqs)}")
        elif pacote.get("sequences") is not None:
            print("sequences: nenhuma com valor (todas virgens)")
        else:
            print("AVISO pacote sem sequences (formato antigo)")
    finally:
        query(DEV, f'drop schema if exists "{schema}" cascade;')
    if falhas:
        raise SystemExit(f"ENSAIO FALHOU {falhas}")
    total = sum(m["linhas"] for m in pacote["manifesto"].values())
    print(f"ENSAIO OK {os.path.basename(caminho)} tabelas={len(pacote['manifesto'])} "
          f"linhas={total} contagem+hash+FK+sequences conferem; "
          f"schema de ensaio apagado do dev")



def gmail(*args):
    r = subprocess.run([GMAIL_CLI, "gmail", *args, "--account", GMAIL_CONTA],
                       capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        raise SystemExit(f"ERRO gmail {args[0]}: {(r.stderr or r.stdout)[:400]}")
    return r.stdout


def impressao_digital_chave():
    r = subprocess.run(["openssl", "x509", "-in", CERT_PUBLICO, "-noout",
                        "-fingerprint", "-sha256"], capture_output=True, text=True)
    return r.stdout.strip().split("=", 1)[-1] if r.returncode == 0 else "?"


def enviar_externo(caminho=None):
    """Copia criptografada para fora da maquina (Gmail do sistema).
    A chave privada NAO vai junto: separacao arquivo x chave."""
    garantir_diretorios()
    if not caminho:
        arquivos = arquivos_backup()
        if not arquivos:
            raise SystemExit("sem backup para enviar")
        caminho = os.path.join(DIR, arquivos[-1])
    nome = os.path.basename(caminho)
    if not nome.endswith(".cms"):
        raise SystemExit("copia externa so de arquivo criptografado (.cms)")
    manifesto = json.load(open(caminho + ".manifest.json", encoding="utf-8"))
    assunto = f"{ASSUNTO_EXTERNO} {nome}"
    corpo = (
        "Copia externa do backup semanal do Nerd do Campo (criptografado, "
        "AES-256 + RSA-3072).\n"
        f"Arquivo: {nome}\nGerado em: {manifesto['gerado_em']}\n"
        f"Tabelas: {manifesto['tabelas']}  Linhas: {manifesto['linhas']}  "
        f"Bytes: {manifesto['bytes']}\n"
        f"SHA-256 do arquivo: {manifesto['sha256_arquivo']}\n"
        f"Impressao digital da chave publica: {impressao_digital_chave()}\n"
        "A chave privada NAO esta neste e-mail (fica separada, com o dono). "
        "Sem ela este anexo nao abre. Retencao: 8 copias nesta caixa.")
    gmail("+send", "--to", GMAIL_DESTINO, "--subject", assunto,
          "--body", corpo, "--attach", caminho,
          "--attach", caminho + ".manifest.json",
          "--attach", caminho + ".manifest.sig")
    # confirma que a mensagem existe na caixa (nao confia so no envio)
    achados = listar_externos()
    if not any(nome in (m.get("subject") or "") for m in achados):
        raise SystemExit("ERRO copia externa nao encontrada na caixa apos envio")
    print(f"EXTERNO OK {nome} enviado para {GMAIL_DESTINO} e confirmado na caixa")
    return nome


def listar_externos():
    saida = gmail("+triage", "--query",
                  f"subject:{ASSUNTO_EXTERNO} has:attachment",
                  "--max", "30", "--format", "json")
    try:
        dados = json.loads(saida)
    except json.JSONDecodeError:
        return []
    if isinstance(dados, dict):
        dados = dados.get("messages") or dados.get("results") or []
    return dados if isinstance(dados, list) else []


def podar_externo():
    """Retencao externa: 8 mais novas; velhas para a lixeira."""
    mensagens = listar_externos()
    # +triage devolve da mais nova para a mais velha
    for velha in mensagens[RETENCAO:]:
        mid = velha.get("id") or velha.get("message_id")
        if mid:
            gmail("+trash", "--message-id", str(mid))
            print(f"RETENCAO EXTERNA lixeira: {velha.get('subject')}")


def ensaio_externo():
    """Baixa a copia externa mais nova do Gmail e ensaia dela."""
    mensagens = listar_externos()
    if not mensagens:
        raise SystemExit("sem copia externa na caixa para ensaiar")
    mid = mensagens[0].get("id") or mensagens[0].get("message_id")
    leitura = gmail("+read", "--id", str(mid), "--format", "json")
    # referencias de download dos anexos vem no texto do +read
    refs = re.findall(r"([0-9a-f]{10,}/\d+)", leitura)
    if not refs:
        raise SystemExit("ERRO anexos da copia externa sem referencia de download")
    destino = tempfile.mkdtemp(prefix="ensaio-externo-tmp-", dir=BASE)
    args = []
    for ref in dict.fromkeys(refs):
        args += ["--ref", ref]
    gmail("+save-attachment", *args, "--dir", destino)
    baixados = [f for f in os.listdir(destino) if f.endswith(".cms")]
    if not baixados:
        raise SystemExit("ERRO copia externa baixada sem arquivo .cms")
    caminho = os.path.join(destino, sorted(baixados)[-1])
    print(f"copia externa baixada: {os.path.basename(caminho)}")
    try:
        ensaio(caminho)
    finally:
        for f in os.listdir(destino):
            os.remove(os.path.join(destino, f))
        os.rmdir(destino)
    print("ENSAIO EXTERNO OK restauracao a partir da copia fora da maquina")


if __name__ == "__main__":
    modo = sys.argv[1] if len(sys.argv) > 1 else "tudo"
    if modo == "backup":
        backup()
    elif modo == "ensaio":
        ensaio(sys.argv[2] if len(sys.argv) > 2 else None)
    elif modo == "externo":
        enviar_externo(sys.argv[2] if len(sys.argv) > 2 else None)
    elif modo == "ensaio-externo":
        ensaio_externo()
    elif modo == "gerar-chaves":
        gerar_chaves()
    else:
        caminho = backup()
        ensaio(caminho)
        enviar_externo(caminho)
        ensaio_externo()
        podar_retencao()  # so depois dos ensaios verdes
        podar_externo()
        print("RETENCAO OK local+externa (podada apos ensaios verdes)")

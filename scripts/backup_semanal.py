#!/usr/bin/env python3
"""Backup diario do Nerd do Campo (v1.111; era semanal, RPO de ate 7 dias) (producao) + ensaio de restauracao no dev.

v1.100 (auditoria v1.99 banco M1): exportacao atomica, arquivo
criptografado, permissoes fechadas, retencao so apos ensaio verde,
ensaio com FK/sequences/hash e manifesto externo assinado.

Uso:
  python3 backup_semanal.py tudo     # backup + ensaio local + copia
                                     # externa (Gmail do sistema) +
                                     # ensaio da copia externa + retencao
                                     # (so poda se tudo verde)
  python3 backup_semanal.py externo [arquivo]  # envia copia externa
  python3 backup_semanal.py ensaio-externo [nome]  # baixa do Gmail a
                                     # copia DESSE arquivo (sem nome:
                                     # a mais nova) e ensaia dela
  python3 backup_semanal.py backup   # so exporta (NAO poda retencao)
  python3 backup_semanal.py ensaio [arquivo] [--permitir-claro]
                                     [--aceitar-legado]
                                     # ensaia o mais novo (ou o dado);
                                     # backup antigo em claro (.json.gz)
                                     # so com --permitir-claro explicito;
                                     # assinatura legada (certificado de
                                     # criptografia) so com
                                     # --aceitar-legado explicito (v1.130)
  python3 backup_semanal.py gerar-chaves  # cria o par de chaves se faltar
  python3 backup_semanal.py conferir-copia  # repo x copia do cron
                                     # identicas? (v1.115 M8)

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
  usada no ensaio/assinatura. O dono ja pegou a copia da chave
  privada p/ fora desta maquina (2026-12-22); a copia local segue
  p/ o ensaio diario automatico.
- Manifesto externo: <arquivo>.manifest.json (contagens, sha256 do
  arquivo criptografado, snapshot) + <arquivo>.manifest.sig (assinatura
  RSA da chave privada; ensaio verifica com a publica).
- Permissoes: diretorio de backups 700, arquivos 600.
- Copia externa (v1.107; v1.108 amarrada): o arquivo criptografado +
  manifesto + assinatura vao por e-mail para a propria caixa do
  sistema (nerddocampo10@gmail.com, Gmail conectado; ~264 KB, longe
  do teto de 25 MB). A chave privada NUNCA vai nesse e-mail: a copia
  dela fica com o dono, em lugar separado da caixa. O ensaio externo
  baixa a mensagem do arquivo recem-enviado (nome exato no assunto,
  nao "a mais nova"), confere o sha256 baixado contra o enviado e
  exige manifesto+assinatura ao lado (fail-closed: sem eles, ou com
  hash divergente, nao ensaia nem poda). Retencao externa: 14
  mensagens (2 semanas de backup diario), as mais velhas vao para
  a lixeira do Gmail (recuperavel 30 dias), relistando ate caber.
- Retencao (v1.127, cruzamento M2): geracoes -- 14 diarios + 1 por
  semana ISO (8 semanas) + 1 por mes (6 meses), local e externo;
  corrupcao logica descoberta tarde tem ponto de retorno alem das
  2 semanas. Trava de sanidade: queda brusca de tabelas/linhas vs
  manifesto anterior bloqueia a PODA (backup novo fica, antigos
  nao sao apagados) ate conferencia humana. Podada SOMENTE depois
  de ensaio verde do backup recem-gerado E da copia externa.
- Carimbo DDL (v1.127, M3): pacote e manifesto externo gravam
  versao_banco lido na exportacao + versao_formato; restaurar sabe
  ate qual delta a cadeia deve ir.
- Assinatura (v1.127, M1 parcial; v1.128 fecha a verificacao):
  chave de ASSINATURA separada da de criptografia
  (assinatura-privada.pem/publica.pem, geradas se faltarem, sem
  tocar na chave do dono); manifesto novo (versao_formato >= 3)
  assina E verifica SO com ela -- assinatura legada (certificado de
  criptografia) vale apenas p/ formato antigo, entao vazar a chave
  que descriptografa nao forja manifesto novo. Residual declarado:
  as duas privadas seguem na mesma maquina p/ o ensaio diario
  automatico; a copia externa da chave de criptografia ja esta com
  o dono.
- Sanidade (v1.128, M2): alem do total -20%, compara POR TABELA
  (critica -20%, qualquer tabela zerada ou -50% com volume) contra o
  anterior E contra a referencia de ~7 dias (queda gradual de
  19%/dia nao passa), e crescimento explosivo do total alarma.
- Carimbo (v1.128, M3): versao_banco ausente REPROVA o backup (nao
  grava pacote sem carimbo); a restauracao completa confere o
  carimbo do pacote contra o da cadeia aplicada.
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
# v1.127 (M1): assinatura com chave propria, separada da que
# descriptografa -- vazar uma nao forja manifesto nem abre backup.
CHAVE_ASSINATURA_PRIVADA = os.path.join(DIR_CHAVES, "assinatura-privada.pem")
CHAVE_ASSINATURA_PUBLICA = os.path.join(DIR_CHAVES, "assinatura-publica.pem")
RETENCAO = 14  # v1.111 diario: 14 copias = 2 semanas
RETENCAO_SEMANAL = 8   # v1.127 (M2): 1 por semana ISO, 8 semanas
RETENCAO_MENSAL = 6    # v1.127 (M2): 1 por mes, 6 meses
QUEDA_LINHAS_ALARME = 0.20  # sanidade: -20% de linhas vs anterior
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


def gerar_chaves_assinatura():
    """Par de assinatura separado (M1); nunca sobrescreve existente."""
    garantir_diretorios()
    if os.path.exists(CHAVE_ASSINATURA_PRIVADA) and \
            os.path.exists(CHAVE_ASSINATURA_PUBLICA):
        return
    if os.path.exists(CHAVE_ASSINATURA_PRIVADA) or \
            os.path.exists(CHAVE_ASSINATURA_PUBLICA):
        raise SystemExit("ERRO par de assinatura incompleto em "
                         ".backup-chaves: restaure o que falta")
    subprocess.run(["openssl", "genrsa", "-out",
                    CHAVE_ASSINATURA_PRIVADA, "3072"],
                   check=True, capture_output=True)
    os.chmod(CHAVE_ASSINATURA_PRIVADA, 0o600)
    subprocess.run(["openssl", "rsa", "-in", CHAVE_ASSINATURA_PRIVADA,
                    "-pubout", "-out", CHAVE_ASSINATURA_PUBLICA],
                   check=True, capture_output=True)
    os.chmod(CHAVE_ASSINATURA_PUBLICA, 0o644)
    print("CHAVE DE ASSINATURA GERADA (separada da de criptografia)")


def gerar_chaves():
    garantir_diretorios()
    gerar_chaves_assinatura()
    if os.path.exists(CHAVE_PRIVADA) and os.path.exists(CERT_PUBLICO):
        print("CHAVES OK ja existem (privada fora do diretorio de backups, 600)")
        return
    if os.path.exists(CHAVE_PRIVADA) or os.path.exists(CERT_PUBLICO):
        # v1.108: regenerar sobrescreveria a privada e os backups
        # antigos ficariam indecifraveis. Recusa, nao adivinha.
        raise SystemExit("ERRO par de chaves incompleto em .backup-chaves: "
                         "restaure o arquivo que falta; nao regenero por cima")
    subprocess.run(["openssl", "genrsa", "-out", CHAVE_PRIVADA, "3072"],
                   check=True, capture_output=True)
    os.chmod(CHAVE_PRIVADA, 0o600)
    subprocess.run(["openssl", "req", "-new", "-x509", "-key", CHAVE_PRIVADA,
                    "-out", CERT_PUBLICO, "-days", "3650",
                    "-subj", "/CN=nerd-do-campo-backup"],
                   check=True, capture_output=True)
    os.chmod(CERT_PUBLICO, 0o644)
    print("CHAVES GERADAS: copie a chave privada p/ FORA desta maquina; "
          "sem ela o backup criptografado nao abre.")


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
    gerar_chaves_assinatura()
    return openssl(["dgst", "-sha256", "-sign",
                    CHAVE_ASSINATURA_PRIVADA], dados)


def verificar_assinatura(dados, assinatura, versao_formato=None,
                         aceitar_legado=False):
    # v1.130 (auditoria v1.129 cruzamento M1): o legado NAO vale mais
    # pelo versao_formato que o proprio manifesto declara (quem vaza
    # so a chave de descriptografia forjava manifesto formato 2 e
    # assinava com o certificado legado). Legado so com flag
    # explicita do operador (--aceitar-legado, arquivo antigo
    # conferido a mao); o caminho normal verifica SO com a chave de
    # assinatura, qualquer que seja o formato declarado.
    if os.path.exists(CHAVE_ASSINATURA_PUBLICA):
        pub = open(CHAVE_ASSINATURA_PUBLICA, "rb").read()
        if _verificar_com_pub(dados, assinatura, pub):
            return True
    if not aceitar_legado:
        return False
    if versao_formato is not None and versao_formato >= 3:
        return False
    pub = openssl(["x509", "-in", CERT_PUBLICO, "-pubkey", "-noout"], b"")
    return _verificar_com_pub(dados, assinatura, pub)


def _verificar_com_pub(dados, assinatura, pub):
    # v1.108: temporarios unicos (caminho fixo em /tmp era previsivel).
    with tempfile.TemporaryDirectory(prefix="ndc-assinatura-") as tmp:
        pub_path = os.path.join(tmp, "pub.pem")
        sig_path = os.path.join(tmp, "sig.bin")
        with open(pub_path, "wb") as f:
            f.write(pub)
        with open(sig_path, "wb") as f:
            f.write(assinatura)
        r = subprocess.run(["openssl", "dgst", "-sha256", "-verify", pub_path,
                            "-signature", sig_path],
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
    # v1.127 (M3): carimbo do DDL vigente na exportacao.
    versao_banco = next(
        (r.get("valor") for r in dados.get("config_sistema", [])
         if r.get("chave") == "versao_banco"), None)
    # v1.128 (M3): pacote sem carimbo nao prova ate qual delta a
    # cadeia deve ir -- reprova em vez de gravar versao_banco=None.
    if not versao_banco:
        raise SystemExit("BACKUP FALHOU config_sistema sem versao_banco "
                         "(carimbo ausente; nada foi gravado)")
    manifesto = {t: {"linhas": len(rows), "sha256": hash_rows(rows)}
                 for t, rows in dados.items()}
    pacote = {
        "versao_formato": 3,
        "versao_banco": versao_banco,
        "gerado_em": datetime.now(timezone.utc).isoformat(),
        "origem": "producao",
        "snapshot": bruto["snapshot"],
        "tabelas": dados, "manifesto": manifesto,
        "sequences": bruto["sequences"],
        "fks": bruto["fks"],
        "storage_objetos": bruto["storage_objetos"],
        "auth_usuarios_sem_senha": bruto["auth_usuarios_sem_senha"],
        "schema_ddl": ("repo docs/banco/schema-producao.sql.txt + "
                       f"deltas ate versao_banco={versao_banco}"),
    }
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb") as f:
        f.write(json.dumps(pacote, ensure_ascii=False).encode())
    cifrado = criptografar(buf.getvalue())
    nome = f"backup-{datetime.now().strftime('%Y-%m-%d-%H%M%S')}.json.gz.cms"
    caminho = os.path.join(DIR, nome)
    tmp = caminho + ".tmp"
    with open(tmp, "wb") as f:
        f.write(cifrado)
    os.chmod(tmp, 0o600)
    os.replace(tmp, caminho)
    externo = {
        "arquivo": nome, "gerado_em": pacote["gerado_em"],
        "versao_banco": versao_banco, "versao_formato": 3,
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


# v1.128 (M2): tabelas cuja queda parcial some no total (config,
# vinculo, cadastro) -- piso por tabela, nao so total -20%.
TABELAS_CRITICAS = ("config_sistema", "time", "temporada", "jogador",
                    "usuario_time", "mensalidade_vigencia",
                    "jogador_mensalidade_vigencia")
CRESCIMENTO_ALARME = 1.0  # total dobrando de um dia p/ outro alarma


def _alarmes_contra(novo, referencia, rotulo):
    alarmes = []
    if not referencia:
        return alarmes
    if novo["tabelas"] < referencia["tabelas"]:
        alarmes.append(
            f"tabelas {referencia['tabelas']}->{novo['tabelas']} ({rotulo})")
    antes, agora = referencia["linhas"], novo["linhas"]
    if antes > 0 and agora < antes * (1 - QUEDA_LINHAS_ALARME):
        alarmes.append(f"linhas {antes}->{agora} "
                       f"(-{100 * (1 - agora / antes):.0f}%, {rotulo})")
    if antes > 0 and agora > antes * (1 + CRESCIMENTO_ALARME):
        alarmes.append(f"linhas {antes}->{agora} "
                       f"(+{100 * (agora / antes - 1):.0f}%, crescimento "
                       f"explosivo, {rotulo})")
    # Por tabela (manifesto_tabelas): critica -20%, qualquer tabela
    # zerada ou -50% com volume alarma mesmo com total estavel
    # (log_erro crescendo escondia a tabela apagada).
    man_novo = novo.get("manifesto_tabelas") or {}
    man_ref = referencia.get("manifesto_tabelas") or {}
    for tabela, ref in man_ref.items():
        ref_linhas = ref.get("linhas", 0)
        if ref_linhas <= 0:
            continue
        if tabela not in man_novo:
            alarmes.append(f"tabela {tabela} sumiu ({rotulo})")
            continue
        agora_t = man_novo[tabela].get("linhas", 0)
        if agora_t == 0:
            alarmes.append(f"tabela {tabela} zerou "
                           f"({ref_linhas}->0, {rotulo})")
        elif tabela in TABELAS_CRITICAS and \
                agora_t < ref_linhas * (1 - QUEDA_LINHAS_ALARME):
            alarmes.append(f"tabela critica {tabela} "
                           f"{ref_linhas}->{agora_t} ({rotulo})")
        elif ref_linhas >= 10 and agora_t < ref_linhas * 0.5:
            alarmes.append(f"tabela {tabela} {ref_linhas}->{agora_t} "
                           f"(-{100 * (1 - agora_t / ref_linhas):.0f}%, {rotulo})")
    return alarmes


def conferir_sanidade(novo, anterior, referencia_semanal=None):
    """M2: queda brusca/gradual ou crescimento explosivo = suspeito.
    novo/anterior/referencia: manifesto externo {tabelas, linhas,
    manifesto_tabelas}. Compara contra o anterior E contra a
    referencia de ~7 dias (a quarentena nao dura so um dia: queda de
    19%/dia passa no anterior e alarma na semanal)."""
    alarmes = _alarmes_contra(novo, anterior, "anterior")
    alarmes += _alarmes_contra(novo, referencia_semanal, "semanal")
    return alarmes


def manifestos_anteriores(excluir=None):
    """Manifestos externos existentes, do mais novo p/ o mais velho."""
    saida = []
    for nome in reversed(arquivos_backup()):
        if nome == excluir:
            continue
        caminho = os.path.join(DIR, nome + ".manifest.json")
        if os.path.exists(caminho):
            try:
                saida.append(json.load(open(caminho, encoding="utf-8")))
            except Exception:
                continue
    return saida


def manifesto_anterior(excluir=None):
    """Manifesto externo do backup anterior ao recem-gerado."""
    anteriores = manifestos_anteriores(excluir)
    return anteriores[0] if anteriores else None


def conferir_carimbo(pacote, versao_cadeia, aceitar_antiga=False):
    """M3 (v1.128): carimbo do pacote x carimbo da cadeia aplicada.
    Devolve lista de problemas (vazia = ok). Pacote mais NOVO que a
    cadeia recusa sempre (estrutura nao alcanca o dado); pacote
    antigo/sem carimbo so passa com aceitar_antiga explicito (a
    restauracao apaga seed de tabela criada depois dele)."""
    def tupla(v):
        try:
            return tuple(int(x) for x in str(v).split("."))
        except Exception:
            return None
    versao_pacote = pacote.get("versao_banco")
    if not versao_pacote:
        return [] if aceitar_antiga else [
            "pacote sem versao_banco (formato antigo): restauracao "
            "exige --aceitar-versao-antiga explicito"]
    if tupla(versao_pacote) is None or tupla(versao_cadeia) is None:
        return [f"versao ilegivel pacote={versao_pacote!r} "
                f"cadeia={versao_cadeia!r}"]
    if tupla(versao_pacote) > tupla(versao_cadeia):
        return [f"pacote v{versao_pacote} mais novo que a cadeia "
                f"aplicada v{versao_cadeia}: aplique os deltas ate o "
                "carimbo do pacote antes de restaurar"]
    if tupla(versao_pacote) < tupla(versao_cadeia) and not aceitar_antiga:
        return [f"pacote v{versao_pacote} mais antigo que a cadeia "
                f"v{versao_cadeia}: tabela criada depois dele perde o "
                "seed no truncate; use --aceitar-versao-antiga se for "
                "a geracao certa"]
    return []


def arquivos_backup():
    if not os.path.isdir(DIR):
        return []
    return sorted(f for f in os.listdir(DIR)
                  if f.startswith("backup-")
                  and (f.endswith(".json.gz.cms") or f.endswith(".json.gz")))


def selecionar_manter(nomes):
    """Geracoes M2: 14 diarios + 1/semana ISO (8) + 1/mes (6).
    nomes ordenados do mais velho p/ o mais novo (backup-AAAA-MM-DD...)."""
    manter = set(nomes[-RETENCAO:])
    semanas, meses = {}, {}
    for nome in nomes:  # o mais novo de cada semana/mes vence
        m = re.match(r"backup-(\d{4})-(\d{2})-(\d{2})", nome)
        if not m:
            manter.add(nome)  # nome fora do padrao: nao poda no escuro
            continue
        from datetime import date
        d = date(int(m[1]), int(m[2]), int(m[3]))
        semanas[d.isocalendar()[:2]] = nome
        meses[(d.year, d.month)] = nome
    manter.update(list(semanas.values())[-RETENCAO_SEMANAL:])
    manter.update(list(meses.values())[-RETENCAO_MENSAL:])
    return manter


def podar_retencao():
    """So chamar DEPOIS de ensaio verde (modo tudo)."""
    arquivos = arquivos_backup()
    manter = selecionar_manter(arquivos)
    for velho in [a for a in arquivos if a not in manter]:
        for sufixo in ("", ".manifest.json", ".manifest.sig"):
            alvo = os.path.join(DIR, velho + sufixo)
            if os.path.exists(alvo):
                os.remove(alvo)
        print(f"RETENCAO podou {velho}")
    # permissoes fechadas tambem nos que ficam (incl. legado em claro)
    for f in arquivos_backup():
        os.chmod(os.path.join(DIR, f), 0o600)


def ler_pacote(caminho, permitir_claro=False, aceitar_legado=False):
    bruto = open(caminho, "rb").read()
    if caminho.endswith(".cms"):
        # v1.108 fail-closed: manifesto + assinatura sao OBRIGATORIOS.
        # Sem eles nao ha prova de integridade -- nao descriptografa
        # "no aviso" (auditoria v1.107 banco M2).
        man_path, sig_path = caminho + ".manifest.json", caminho + ".manifest.sig"
        if not (os.path.exists(man_path) and os.path.exists(sig_path)):
            raise SystemExit("ENSAIO FALHOU sem manifesto/assinatura ao lado "
                             "do arquivo (fail-closed)")
        man_bytes = open(man_path, "rb").read()
        externo = json.loads(man_bytes)
        if not verificar_assinatura(man_bytes, open(sig_path, "rb").read(),
                                    externo.get("versao_formato"),
                                    aceitar_legado=aceitar_legado):
            raise SystemExit("ENSAIO FALHOU assinatura do manifesto nao confere")
        if externo.get("arquivo") != os.path.basename(caminho):
            raise SystemExit("ENSAIO FALHOU manifesto e de outro arquivo: "
                             f"{externo.get('arquivo')}")
        if externo["sha256_arquivo"] != hashlib.sha256(bruto).hexdigest():
            raise SystemExit("ENSAIO FALHOU sha256 do arquivo != manifesto externo")
        print("manifesto externo: assinatura e sha256 conferem")
        gzip_bytes = descriptografar(bruto)
        # v1.130 (M1): formato/carimbo do pacote CRUZAM com o do
        # manifesto -- manifesto rebaixado nao casa com pacote novo.
        pacote_cruzado = json.loads(gzip.decompress(gzip_bytes))
        if pacote_cruzado.get("versao_formato") != externo.get("versao_formato"):
            raise SystemExit(
                "ENSAIO FALHOU versao_formato pacote="
                f"{pacote_cruzado.get('versao_formato')} != manifesto="
                f"{externo.get('versao_formato')} (rebaixamento?)")
        if (externo.get("versao_banco") and
                pacote_cruzado.get("versao_banco") != externo.get("versao_banco")):
            raise SystemExit(
                "ENSAIO FALHOU versao_banco pacote="
                f"{pacote_cruzado.get('versao_banco')} != manifesto="
                f"{externo.get('versao_banco')}")
        return pacote_cruzado
    else:
        if not permitir_claro:
            raise SystemExit("ENSAIO FALHOU backup em claro (.json.gz) recusado; "
                             "use --permitir-claro so p/ arquivo legado conferido")
        print("AVISO backup antigo em claro (.json.gz) — leitura explicita")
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


def ensaio(caminho=None, permitir_claro=False, aceitar_legado=False):
    garantir_diretorios()
    if not caminho:
        arquivos = arquivos_backup()
        if not arquivos:
            raise SystemExit("sem backup para ensaiar")
        caminho = os.path.join(DIR, arquivos[-1])
    pacote = ler_pacote(caminho, permitir_claro=permitir_claro,
                        aceitar_legado=aceitar_legado)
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


def selecionar_mensagem_externa(mensagens, nome):
    """Mensagem da copia DESSE arquivo (assunto exato), nao a mais
    nova da caixa (v1.108: atraso de indexacao nao ensaia a anterior)."""
    assunto = f"{ASSUNTO_EXTERNO} {nome}"
    for m in mensagens:
        if (m.get("subject") or "").strip() == assunto:
            return m
    return None


def selecionar_poda_externa(mensagens, retencao=RETENCAO):
    """Mensagens fora das geracoes (lista vem da mais nova p/ a
    velha; o nome do arquivo vai no assunto)."""
    nomes = []
    for m in mensagens:
        assunto = (m.get("subject") or "").replace(ASSUNTO_EXTERNO, "").strip()
        nomes.append(assunto)
    manter = selecionar_manter(sorted(nomes))
    # diarios: os `retencao` mais novos da lista tambem ficam
    manter.update(nomes[:retencao])
    return [m for m, nome in zip(mensagens, nomes) if nome not in manter]


def enviar_externo(caminho=None):
    """Copia criptografada para fora da maquina (Gmail do sistema).
    A chave privada NAO vai junto: separacao arquivo x chave.
    Devolve {nome, sha256, id} do que foi enviado, p/ o ensaio
    externo baixar exatamente esse arquivo."""
    garantir_diretorios()
    if not caminho:
        arquivos = arquivos_backup()
        if not arquivos:
            raise SystemExit("sem backup para enviar")
        caminho = os.path.join(DIR, arquivos[-1])
    nome = os.path.basename(caminho)
    if not nome.endswith(".cms"):
        raise SystemExit("copia externa so de arquivo criptografado (.cms)")
    # Fail-closed antes de enviar: sem manifesto/assinatura nao sai.
    for sufixo in (".manifest.json", ".manifest.sig"):
        if not os.path.exists(caminho + sufixo):
            raise SystemExit(f"copia externa recusada: falta {nome}{sufixo}")
    man_bytes = open(caminho + ".manifest.json", "rb").read()
    manifesto = json.loads(man_bytes)
    if not verificar_assinatura(man_bytes,
                                open(caminho + ".manifest.sig", "rb").read(),
                                manifesto.get("versao_formato")):
        raise SystemExit("copia externa recusada: assinatura do manifesto nao confere")
    sha = hashlib.sha256(open(caminho, "rb").read()).hexdigest()
    if manifesto.get("sha256_arquivo") != sha or manifesto.get("arquivo") != nome:
        raise SystemExit("copia externa recusada: manifesto nao bate com o arquivo")
    assunto = f"{ASSUNTO_EXTERNO} {nome}"
    corpo = (
        "Copia externa do backup diario do Nerd do Campo (criptografado, "
        "AES-256 + RSA-3072).\n"
        f"Arquivo: {nome}\nGerado em: {manifesto['gerado_em']}\n"
        f"Tabelas: {manifesto['tabelas']}  Linhas: {manifesto['linhas']}  "
        f"Bytes: {manifesto['bytes']}\n"
        f"SHA-256 do arquivo: {sha}\n"
        f"Impressao digital da chave publica: {impressao_digital_chave()}\n"
        "A chave privada NAO esta neste e-mail (fica separada, com o dono). "
        f"Sem ela este anexo nao abre. Retencao: geracoes (14 diarios + semanal/mensal).")
    gmail("+send", "--to", GMAIL_DESTINO, "--subject", assunto,
          "--body", corpo, "--attach", caminho,
          "--attach", caminho + ".manifest.json",
          "--attach", caminho + ".manifest.sig")
    # Confirma a mensagem DESSE arquivo na caixa (nao confia so no envio).
    msg = selecionar_mensagem_externa(listar_externos(), nome)
    if not msg:
        raise SystemExit("ERRO copia externa nao encontrada na caixa apos envio")
    print(f"EXTERNO OK {nome} enviado para {GMAIL_DESTINO} e confirmado na caixa")
    return {"nome": nome, "sha256": sha,
            "id": msg.get("id") or msg.get("message_id")}


def listar_externos():
    saida = gmail("+triage", "--query",
                  f"subject:{ASSUNTO_EXTERNO} has:attachment",
                  "--max", "100", "--format", "json")
    try:
        dados = json.loads(saida)
    except json.JSONDecodeError:
        return []
    if isinstance(dados, dict):
        dados = dados.get("messages") or dados.get("results") or []
    return dados if isinstance(dados, list) else []


def podar_externo():
    """Retencao externa: RETENCAO mais novas; velhas para a lixeira.
    Relista apos podar (teto da listagem nao deixa resto p/ tras)."""
    for _ in range(10):
        mensagens = listar_externos()
        velhas = selecionar_poda_externa(mensagens)
        if not velhas:
            return
        for velha in velhas:
            mid = velha.get("id") or velha.get("message_id")
            if mid:
                gmail("+trash", "--message-id", str(mid))
                print(f"RETENCAO EXTERNA lixeira: {velha.get('subject')}")
    raise SystemExit("ERRO retencao externa nao convergiu (geracoes)")


def ensaio_externo(nome=None, sha256_esperado=None):
    """Baixa a copia externa DESSE arquivo e ensaia dela (v1.108).
    Sem nome: a mais nova da caixa (uso manual). Com nome/sha (modo
    tudo): so vale a mensagem do arquivo recem-enviado, com o hash
    baixado igual ao enviado -- senao falha antes de podar."""
    mensagens = listar_externos()
    if not mensagens:
        raise SystemExit("sem copia externa na caixa para ensaiar")
    if nome:
        msg = selecionar_mensagem_externa(mensagens, nome)
        if not msg:
            raise SystemExit(f"ERRO copia externa de {nome} nao esta na caixa "
                             "(nao ensaio outra no lugar)")
    else:
        msg = mensagens[0]
        nome = (msg.get("subject") or "").replace(ASSUNTO_EXTERNO, "").strip()
    mid = msg.get("id") or msg.get("message_id")
    leitura = gmail("+read", "--id", str(mid), "--format", "json")
    # referencias de download dos anexos vem no texto do +read
    refs = re.findall(r"([0-9a-f]{10,}/\d+)", leitura)
    if not refs:
        raise SystemExit("ERRO anexos da copia externa sem referencia de download")
    destino = tempfile.mkdtemp(prefix="ensaio-externo-tmp-", dir=BASE)
    try:
        args = []
        for ref in dict.fromkeys(refs):
            args += ["--ref", ref]
        gmail("+save-attachment", *args, "--dir", destino)
        caminho = os.path.join(destino, nome)
        if not os.path.exists(caminho):
            raise SystemExit(f"ERRO copia externa baixada sem o arquivo {nome} "
                             f"(veio: {sorted(os.listdir(destino))})")
        # Manifesto+assinatura obrigatorios tambem na copia baixada.
        for sufixo in (".manifest.json", ".manifest.sig"):
            if not os.path.exists(caminho + sufixo):
                raise SystemExit(f"ERRO copia externa sem {nome}{sufixo} "
                                 "(fail-closed, nao ensaia)")
        sha_baixado = hashlib.sha256(open(caminho, "rb").read()).hexdigest()
        if sha256_esperado and sha_baixado != sha256_esperado:
            raise SystemExit("ERRO sha256 da copia baixada != arquivo enviado "
                             "(nao e a copia recem-enviada)")
        print(f"copia externa baixada: {nome} sha256 confere")
        ensaio(caminho)
    finally:
        for f in os.listdir(destino):
            os.remove(os.path.join(destino, f))
        os.rmdir(destino)
    print("ENSAIO EXTERNO OK restauracao a partir da copia fora da maquina")


def limpar_logs():
    """v1.119 (auditoria v1.118 banco M4): retencao de logs nao tinha
    chamador. Roda no modo tudo, DEPOIS do backup+ensaios+poda (o
    backup do dia guarda os logs antes da limpeza). Falha aqui nao
    derruba o backup ja verde: vira aviso alto no relatorio do cron."""
    try:
        r = query(PROD, "select public.limpar_logs_antigos() as r")
        dados = (r[0].get("r") if r else None) or {}
        print(f"RETENCAO LOGS OK acao={dados.get('log_acao_apagados')} "
              f"erro={dados.get('log_erro_apagados')}")
        return dados
    except SystemExit as e:
        print(f"AVISO ALTO: limpeza de logs falhou: {e}")
        return None


def conferir_copia_cron():
    """v1.115 (M8): a copia do repo e a que o cron roda eram identicas
    por disciplina, sem trava. Compara sha256 das duas; divergencia
    = erro (modo conferir-copia) / aviso alto (modo tudo, p/ nao
    bloquear o backup do dia por divergencia de script)."""
    aqui = os.path.abspath(__file__)
    candidatos = [
        os.path.expanduser("~/workspace/nerd-do-campo/backup_semanal.py"),
        os.path.expanduser(
            "~/workspace/nerd-do-campo-repo/scripts/backup_semanal.py"),
    ]
    outros = [c for c in candidatos if os.path.abspath(c) != aqui]
    if not outros or not os.path.exists(outros[0]):
        return None  # fora da maquina do dono (CI): nada a conferir
    def sha(caminho):
        return hashlib.sha256(open(caminho, "rb").read()).hexdigest()
    return sha(aqui) == sha(outros[0])


if __name__ == "__main__":
    modo = sys.argv[1] if len(sys.argv) > 1 else "tudo"
    if modo == "backup":
        backup()
    elif modo == "ensaio":
        args = [a for a in sys.argv[2:]
                if a not in ("--permitir-claro", "--aceitar-legado")]
        ensaio(args[0] if args else None,
               permitir_claro="--permitir-claro" in sys.argv,
               aceitar_legado="--aceitar-legado" in sys.argv)
    elif modo == "externo":
        enviar_externo(sys.argv[2] if len(sys.argv) > 2 else None)
    elif modo == "ensaio-externo":
        ensaio_externo(sys.argv[2] if len(sys.argv) > 2 else None)
    elif modo == "gerar-chaves":
        gerar_chaves()
    elif modo == "conferir-copia":
        igual = conferir_copia_cron()
        if igual is False:
            raise SystemExit("COPIA DIVERGENTE: repo x cron do backup "
                             "diferem; sincronizar antes de confiar")
        print("COPIA OK repo e cron identicos" if igual
              else "COPIA nao conferivel aqui (sem a outra copia)")
    else:
        if conferir_copia_cron() is False:
            print("AVISO ALTO: copia do backup no repo diverge da do "
                  "cron; sincronizar (backup do dia segue mesmo assim)")
        caminho = backup()
        ensaio(caminho)
        envio = enviar_externo(caminho)
        # Amarrado ao recem-enviado: nome exato + sha256 (v1.108).
        ensaio_externo(envio["nome"], envio["sha256"])
        # v1.127 (M2): sanidade vs manifesto anterior bloqueia a poda.
        man = json.load(open(caminho + ".manifest.json", encoding="utf-8"))
        anteriores = manifestos_anteriores(
            excluir=os.path.basename(caminho))
        alarmes = conferir_sanidade(
            man, anteriores[0] if anteriores else None,
            anteriores[6] if len(anteriores) > 6 else None)
        if alarmes:
            raise SystemExit(
                "SANIDADE: queda brusca vs backup anterior ("
                + "; ".join(alarmes) + ") -- poda BLOQUEADA, backups "
                "antigos preservados; conferir antes de podar")
        podar_retencao()  # so depois dos ensaios verdes
        podar_externo()
        print("RETENCAO OK local+externa (podada apos ensaios verdes)")
        limpar_logs()

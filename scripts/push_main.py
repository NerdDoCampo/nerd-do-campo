import sys
# Trava de inspecao (2026-12-24): --help/-h e argumento desconhecido param aqui,
# antes de qualquer chamada. Sem isso, chamar com --help executava o push
# (foi o que inverteu a ordem na v1.119). Uso real: sem argumento,
# --force-empty ou --dry-run (v1.125: so confere as travas e lista, nao empurra).
if sys.argv[1:] in (["--help"], ["-h"]):
    print("Uso: push_main.py [--force-empty|--dry-run|--aceitar-divergencia-remota]  # empurra o repo local para main (producao)")
    sys.exit(0)
if sys.argv[1:] not in ([], ["--force-empty"], ["--dry-run"], ["--aceitar-divergencia-remota"]):
    print("Argumento desconhecido:", sys.argv[1:], "- nada foi empurrado.")
    sys.exit(2)
# v1.125 (auditoria v1.124 cruzamento A1): travas ANTES de qualquer chamada
# a API -- branch local esperada exata, arvore limpa (modificado nao
# commitado e untracked nao-ignorado recusam), base coerente (mensagem do
# HEAD e carimbo versao_banco do ultimo delta da cadeia na versao do
# package.json). Arvore errada nao sobe mais com CI verde sobre ela.
# v1.128 (auditoria v1.127 cruzamento M9): helper versionado no repo
# (scripts/push_dev.py e push_main.py; a copia do conector delega p/
# ca) e ancestralidade conferida antes de sobrescrever: a arvore
# remota precisa ser a arvore de algum commit ancestral do HEAD
# local (hotfix remoto da mesma versao nao e revertido em silencio)
# e deleted nao-vazio exige --aceitar-divergencia-remota explicito.
# Fluxo: trabalho na branch da versao, fast-forward para a branch local
# main e push a partir dela. Testes: scripts/push-helpers.test.py no repo
# (recusas sem empurrar; NDC_REPO_ROOT aponta o repo de teste).
import json, os, re, subprocess
ROOT = os.environ.get("NDC_REPO_ROOT") or os.path.expanduser("~/workspace/nerd-do-campo-repo")
def git(*args):
    return subprocess.check_output(["git", "-C", ROOT, *args], text=True).strip()
def recusar(motivo):
    print("RECUSADO (nada foi empurrado):", motivo)
    sys.exit(2)
try:
    branch_local = git("branch", "--show-current")
except Exception as e:
    recusar(f"repo local ilegivel em {ROOT}: {e}")
if branch_local != "main":
    recusar(f"branch local '{branch_local or '(destacada)'}' != esperada 'main' "
            f"(fast-forward da branch da versao para dev antes do push)")
sujo = git("status", "--porcelain=v1", "--untracked-files=all")
if sujo:
    recusar("arvore suja (modificado nao commitado ou untracked):\n"
            + "\n".join(sujo.splitlines()[:20]))
try:
    versao = json.load(open(os.path.join(ROOT, "package.json")))["version"]
    mensagem = git("log", "-1", "--format=%s")
    cadeia = json.load(open(os.path.join(ROOT, "docs/banco/cadeia.json")))["cadeia"]
    delta = open(os.path.join(ROOT, "docs/banco", cadeia[-1])).read()
except Exception as e:
    recusar(f"base ilegivel (package.json/cadeia/delta): {e}")
if not re.fullmatch(r"\d+\.\d+\.\d+", str(versao)):
    recusar(f"versao do package.json invalida: {versao!r}")
if f"v{versao}" not in mensagem:
    recusar(f"mensagem do HEAD sem v{versao}: {mensagem!r} (commit nao e desta versao?)")
if f"'versao_banco', '{versao}'" not in delta:
    recusar(f"ultimo delta da cadeia ({cadeia[-1]}) sem carimbo versao_banco={versao}")
# v1.129 (banco M1): invariantes do banco vivo BLOQUEIAM o push
# (objeto futuro aberto/policy permissiva/dono estranho). Antes a
# conferencia era semanal e so alarmava.
# v1.130 (auditoria v1.129 cruzamento M6): NDC_REPO_ROOT apontando
# p/ o repo REAL nao pula mais a conferencia (era bypass por
# ambiente); so repo temporario de teste (caminho != repo real)
# pula. Timeout vira recusa nomeada, nao traceback. Dry-run tambem
# confere (declarado: e a prova antes do push de verdade).
REPO_REAL = os.path.realpath(os.path.expanduser("~/workspace/nerd-do-campo-repo"))
if os.path.realpath(ROOT) == REPO_REAL:
    try:
        conf = subprocess.run(
            [sys.executable, os.path.join(ROOT, "scripts/conferir-banco-vivo.py"),
             "--invariantes"], capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        recusar("invariantes do banco vivo: conferencia estourou 180s "
                "(rede/banco fora do ar?) -- nada foi empurrado")
    if conf.returncode != 0:
        recusar("invariantes do banco vivo quebradas (conferencia "
                "v1.129 M1):\n" + (conf.stdout + conf.stderr)[-1500:])
    print("invariantes banco vivo ok (dev+producao)")
arquivos = [f for f in git("ls-files", "-z").split("\0") if f and not f.endswith(".sql")]
if "--dry-run" in sys.argv:
    print(f"dry-run ok: branch=main versao={versao} arquivos={len(arquivos)} "
          f"mensagem={mensagem!r} - nada foi empurrado.")
    sys.exit(0)
import base64, hashlib, urllib.request, urllib.error
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response
REPO = "/repos/NerdDoCampo/nerd-do-campo"
# Dois projetos Vercel no mesmo repo (producao=main, dev=dev). vercel.json tem
# ignoreCommand por VERCEL_ENV: so o projeto cuja branch de producao e esta constroi;
# o outro pula o preview. Hobby = 100 deployments/dia (janela movel 24h): cada push
# conta, --force-empty tambem. Nao usar --force-empty pra "acordar" dominio; se o
# dominio atrasar, conferir status do commit no GitHub (rate limited) antes de repetir.
def api(method, path, obj=None):
    data = json.dumps(obj).encode() if obj is not None else None
    req = urllib.request.Request("https://api.github.com" + path, data=data, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    if data: req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, "custom.github", allowed_hosts=["api.github.com"])
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return r.status, read_json_response(r)
    except urllib.error.HTTPError as e:
        print("ERR", method, path, e.code, e.read().decode()[:500]); sys.exit(1)
# modos do indice (100644/100755) preservados; antes tudo virava 100644
modos = {}
for linha in git("ls-files", "-s", "-z").split("\0"):
    if not linha:
        continue
    meta, caminho = linha.split("\t", 1)
    modos[caminho] = meta.split()[0]
    if modos[caminho] not in ("100644", "100755"):
        recusar(f"modo nao suportado {modos[caminho]} em {caminho} "
                "(symlink/submodulo nao sobe pelo helper)")
files = arquivos
def blob_sha(p):
    d = open(os.path.join(ROOT, p), "rb").read()
    return hashlib.sha1(b"blob " + str(len(d)).encode() + b"\0" + d).hexdigest(), d
s, branch = api("GET", REPO + "/branches/main")
dev_sha = branch["commit"]["sha"]; tree_sha = branch["commit"]["commit"]["tree"]["sha"]
print("main", dev_sha)
s, tree = api("GET", REPO + f"/git/trees/{tree_sha}?recursive=1")
if tree.get("truncated"):
    recusar("arvore remota truncada pela API (deleted sairia errado)")
remote = {t["path"]: t["sha"] for t in tree["tree"] if t["type"] == "blob"}
# base remota: nunca empurrar versao MENOR que a que ja esta na branch
# (arvore velha por cima da nova). Igual passa (base regerada/docs).
if "package.json" in remote:
    s, blob = api("GET", REPO + f"/git/blobs/{remote['package.json']}")
    versao_remota = json.loads(base64.b64decode(blob["content"]))["version"]
    if tuple(map(int, versao_remota.split("."))) > tuple(map(int, versao.split("."))):
        recusar(f"base remota main ja esta na v{versao_remota} > local v{versao}")
changed = []
for f in files:
    sha, d = blob_sha(f)
    if remote.get(f) != sha: changed.append((f, d))
deleted = [p for p in remote if p not in set(files) and not p.endswith(".sql")]
print("changed", len(changed), [c[0] for c in changed], "deleted", deleted)
# v1.128 (M9): ancestralidade -- arvore remota tem que ser conhecida
# localmente (arvore de ancestral do HEAD). Remoto divergente da
# mesma versao (hotfix fora do fluxo) recusa antes de qualquer blob.
arvores_conhecidas = set(git("log", "--format=%T", "HEAD").splitlines())
aceitar_divergencia = "--aceitar-divergencia-remota" in sys.argv
if tree_sha not in arvores_conhecidas and not aceitar_divergencia:
    recusar(f"arvore remota {tree_sha[:12]} nao e ancestral conhecida "
            "do HEAD local (hotfix remoto?); conferir o remoto e, se "
            "for p/ sobrescrever mesmo, rodar com "
            "--aceitar-divergencia-remota")
if deleted and not aceitar_divergencia:
    recusar(f"deleted nao vazio {deleted}: apagar arquivo do remoto "
            "exige --aceitar-divergencia-remota explicito")
if "--force-empty" in sys.argv: print("AVISO: --force-empty consome cota de deployment da Vercel (Hobby 100/dia)")
if not changed and not deleted and "--force-empty" not in sys.argv: print("nada a empurrar"); sys.exit(0)
entries = []
for f, d in changed:
    s, b = api("POST", REPO + "/git/blobs", {"content": base64.b64encode(d).decode(), "encoding": "base64"})
    entries.append({"path": f, "mode": modos.get(f, "100644"), "type": "blob", "sha": b["sha"]})
    print("blob", f)
entries += [{"path": p, "mode": "100644", "type": "blob", "sha": None} for p in deleted]
s, newtree = api("POST", REPO + "/git/trees", {"base_tree": tree_sha, "tree": entries}) if entries else (200, {"sha": tree_sha})
s, commit = api("POST", REPO + "/git/commits", {"message": mensagem, "tree": newtree["sha"], "parents": [dev_sha]})
print("commit", commit["sha"])
s, ref = api("PATCH", REPO + "/git/refs/heads/main", {"sha": commit["sha"], "force": False})
print("ref atualizado", ref["object"]["sha"])
# verificacao pos-push: arvore remota == local (exceto .sql, fora do ZIP/push
# por regra), incluindo EXTRA remoto que nao existe local (v1.125 A1).
s, tree2 = api("GET", REPO + f"/git/trees/{newtree['sha']}?recursive=1")
if tree2.get("truncated"):
    print("verificacao impossivel: arvore truncada"); sys.exit(2)
remote2 = {t["path"]: t["sha"] for t in tree2["tree"] if t["type"] == "blob"}
div = [f for f in files if remote2.get(f) != blob_sha(f)[0]]
div += [p for p in remote2 if p not in set(files) and not p.endswith(".sql")]
print("verificacao divergencias", div)
if div: sys.exit(2)

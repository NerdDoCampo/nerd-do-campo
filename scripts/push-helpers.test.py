#!/usr/bin/env python3
"""Testes dos helpers de push (v1.125, auditoria v1.124 cruzamento A1).

Os helpers moram FORA do repo (~/workspace/custom-connectors/
custom.github/bin/push_dev.py e push_main.py, com credencial do
conector) e empurram a arvore local para dev/main. Antes nao tinham
teste nenhum e empurravam qualquer arvore: branch errada, edicao
pela metade e arquivo novo nao rastreado subiam em silencio.

Aqui so RECUSAS e --dry-run sao exercitados, contra um repo git de
mentira (NDC_REPO_ROOT): nenhum teste empurra nada nem chama a API
(as travas rodam antes de importar a credencial). No CI os helpers
nao existem (fora do checkout): o teste pula com aviso explicito --
a prova real roda na maquina do dono, onde os helpers vivem.
"""
import json, os, subprocess, sys, tempfile, unittest

HELPERS = os.environ.get(
    "PUSH_HELPERS_DIR",
    os.path.expanduser("~/workspace/custom-connectors/custom.github/bin"))


def git(repo, *args):
    subprocess.run(["git", "-C", repo, *args], check=True,
                   capture_output=True, text=True)


def repo_de_mentira(branch="dev", versao="1.125.0", mensagem=None,
                    carimbo=None):
    """Repo limpo e coerente na branch pedida; devolve o caminho."""
    repo = tempfile.mkdtemp(prefix="ndc-push-test-")
    git(repo, "init", "-q", "-b", branch)
    git(repo, "config", "user.email", "teste@example.com")
    git(repo, "config", "user.name", "Teste")
    with open(os.path.join(repo, "package.json"), "w") as f:
        json.dump({"name": "nerd-do-campo", "version": versao}, f)
    os.makedirs(os.path.join(repo, "docs", "banco"))
    with open(os.path.join(repo, "docs", "banco", "cadeia.json"), "w") as f:
        json.dump({"cadeia": ["schema.sql.txt", "v1125.sql.txt"]}, f)
    with open(os.path.join(repo, "docs", "banco", "v1125.sql.txt"), "w") as f:
        f.write("insert into config_sistema values "
                f"('versao_banco', '{carimbo or versao}');\n")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", mensagem or f"v{versao} teste")
    return repo


def rodar_helper(alvo, repo, *args):
    env = {**os.environ, "NDC_REPO_ROOT": repo}
    r = subprocess.run(
        [sys.executable, os.path.join(HELPERS, f"push_{alvo}.py"), *args],
        capture_output=True, text=True, env=env, timeout=60)
    return r.returncode, r.stdout + r.stderr


@unittest.skipUnless(
    os.path.exists(os.path.join(HELPERS, "push_dev.py")),
    "helpers fora do repo nao existem neste ambiente (CI): "
    "prova roda na maquina do dono")
class PushHelpersTest(unittest.TestCase):
    def test_help_e_argumento_desconhecido_nao_empurram(self):
        repo = repo_de_mentira()
        for alvo in ("dev", "main"):
            codigo, saida = rodar_helper(alvo, repo, "--help")
            self.assertEqual(codigo, 0, saida)
            self.assertIn("Uso:", saida)
            codigo, saida = rodar_helper(alvo, repo, "--qualquer")
            self.assertEqual(codigo, 2, saida)
            self.assertIn("nada foi empurrado", saida)

    def test_branch_errada_recusa_antes_da_api(self):
        # repo na branch da versao (fluxo de trabalho): push direto
        # dela recusa; o certo e fast-forward p/ dev/main locais.
        repo = repo_de_mentira(branch="v1125-barata")
        for alvo in ("dev", "main"):
            codigo, saida = rodar_helper(alvo, repo)
            self.assertEqual(codigo, 2, saida)
            self.assertIn("branch local 'v1125-barata'", saida)
        # dev local nao serve p/ main e vice-versa
        codigo, saida = rodar_helper("main", repo_de_mentira(branch="dev"))
        self.assertEqual(codigo, 2, saida)
        self.assertIn("esperada 'main'", saida)

    def test_arvore_suja_recusa(self):
        repo = repo_de_mentira()
        with open(os.path.join(repo, "package.json"), "a") as f:
            f.write("\n")
        codigo, saida = rodar_helper("dev", repo)
        self.assertEqual(codigo, 2, saida)
        self.assertIn("arvore suja", saida)

    def test_untracked_recusa_mas_ignorado_nao(self):
        repo = repo_de_mentira()
        with open(os.path.join(repo, ".gitignore"), "w") as f:
            f.write("ignorado.txt\n")
        git(repo, "add", ".gitignore")
        git(repo, "commit", "-qm", "v1.125.0 gitignore")
        with open(os.path.join(repo, "ignorado.txt"), "w") as f:
            f.write("x")
        codigo, saida = rodar_helper("dev", repo, "--dry-run")
        self.assertEqual(codigo, 0, saida)
        with open(os.path.join(repo, "novo.txt"), "w") as f:
            f.write("x")
        codigo, saida = rodar_helper("dev", repo)
        self.assertEqual(codigo, 2, saida)
        self.assertIn("novo.txt", saida)

    def test_base_incoerente_recusa(self):
        # mensagem do HEAD de outra versao
        repo = repo_de_mentira(mensagem="v1.124.0 base velha")
        codigo, saida = rodar_helper("dev", repo)
        self.assertEqual(codigo, 2, saida)
        self.assertIn("mensagem do HEAD", saida)
        # carimbo do ultimo delta atras do package.json
        repo = repo_de_mentira(carimbo="1.124.0")
        codigo, saida = rodar_helper("dev", repo)
        self.assertEqual(codigo, 2, saida)
        self.assertIn("versao_banco=1.125.0", saida)

    def test_dry_run_limpo_passa_sem_empurrar(self):
        for alvo in ("dev", "main"):
            repo = repo_de_mentira(branch=alvo)
            codigo, saida = rodar_helper(alvo, repo, "--dry-run")
            self.assertEqual(codigo, 0, saida)
            self.assertIn(f"dry-run ok: branch={alvo} versao=1.125.0", saida)
            self.assertIn("nada foi empurrado", saida)


if __name__ == "__main__":
    unittest.main()

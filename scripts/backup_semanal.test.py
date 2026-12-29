#!/usr/bin/env python3
"""Testes do backup externo (v1.108), sem rede/Gmail real.

Cobre o que a auditoria v1.107 apontou sem teste (cruzamento M3) e
sem amarra (banco M2): ensaio externo baixa o arquivo recem-enviado
(nome exato + sha256), manifesto/assinatura obrigatorios
(fail-closed), claro recusado sem flag e selecao da poda externa.
"""
import gzip, hashlib, importlib.util, json, os, tempfile, unittest

spec = importlib.util.spec_from_file_location(
    "bs", os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "backup_semanal.py"))
bs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bs)


def pacote_gzip(pacote=None):
    return gzip.compress(json.dumps(pacote or {"tabelas": {}}).encode())


class LerPacoteTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(lambda: [os.remove(os.path.join(self.dir, f))
                                 for f in os.listdir(self.dir)])
        self.nome = "backup-2026-12-22-090000.json.gz.cms"
        self.caminho = os.path.join(self.dir, self.nome)
        with open(self.caminho, "wb") as f:
            f.write(b"cifrado-fake")
        self._verificar = bs.verificar_assinatura
        self._descriptografar = bs.descriptografar
        bs.verificar_assinatura = lambda dados, sig, formato=None, aceitar_legado=False: True
        bs.descriptografar = lambda dados: pacote_gzip()
        self.addCleanup(setattr, bs, "verificar_assinatura", self._verificar)
        self.addCleanup(setattr, bs, "descriptografar", self._descriptografar)

    def manifesto(self, sha=None, arquivo=None):
        man = {"arquivo": arquivo or self.nome,
               "sha256_arquivo": sha or hashlib.sha256(b"cifrado-fake").hexdigest()}
        with open(self.caminho + ".manifest.json", "w") as f:
            json.dump(man, f)
        with open(self.caminho + ".manifest.sig", "wb") as f:
            f.write(b"assinatura")

    def test_sem_manifesto_recusa(self):
        with self.assertRaises(SystemExit):
            bs.ler_pacote(self.caminho)

    def test_sha_divergente_recusa(self):
        self.manifesto(sha="0" * 64)
        with self.assertRaises(SystemExit):
            bs.ler_pacote(self.caminho)

    def test_manifesto_de_outro_arquivo_recusa(self):
        self.manifesto(arquivo="backup-outro.json.gz.cms")
        with self.assertRaises(SystemExit):
            bs.ler_pacote(self.caminho)

    def test_assinatura_ruim_recusa(self):
        self.manifesto()
        bs.verificar_assinatura = lambda dados, sig, formato=None, aceitar_legado=False: False
        with self.assertRaises(SystemExit):
            bs.ler_pacote(self.caminho)

    def test_com_manifesto_ok(self):
        self.manifesto()
        self.assertEqual(bs.ler_pacote(self.caminho), {"tabelas": {}})

    def test_formato_pacote_divergente_do_manifesto_recusa(self):
        # v1.130 (M1): manifesto rebaixado (formato 2) com pacote
        # formato 3 nao casa -- recusa mesmo com assinatura "ok".
        man = {"arquivo": self.nome, "versao_formato": 2,
               "sha256_arquivo": hashlib.sha256(b"cifrado-fake").hexdigest()}
        with open(self.caminho + ".manifest.json", "w") as f:
            json.dump(man, f)
        with open(self.caminho + ".manifest.sig", "wb") as f:
            f.write(b"assinatura")
        bs.descriptografar = lambda dados: pacote_gzip(
            {"versao_formato": 3, "tabelas": {}})
        with self.assertRaises(SystemExit):
            bs.ler_pacote(self.caminho)

    def test_claro_recusado_sem_flag(self):
        claro = os.path.join(self.dir, "backup-2026-01-01.json.gz")
        with open(claro, "wb") as f:
            f.write(pacote_gzip())
        with self.assertRaises(SystemExit):
            bs.ler_pacote(claro)
        self.assertEqual(bs.ler_pacote(claro, permitir_claro=True),
                         {"tabelas": {}})


class ExternoTest(unittest.TestCase):
    def mensagens(self):
        return [
            {"id": "nova-errada",
             "subject": "[BACKUP-NERD] backup-2026-12-22-100000.json.gz.cms"},
            {"id": "esperada",
             "subject": "[BACKUP-NERD] backup-2026-12-22-090000.json.gz.cms"},
        ]

    def test_seleciona_pelo_nome_exato_nao_a_mais_nova(self):
        msg = bs.selecionar_mensagem_externa(
            self.mensagens(), "backup-2026-12-22-090000.json.gz.cms")
        self.assertEqual(msg["id"], "esperada")
        self.assertIsNone(bs.selecionar_mensagem_externa(
            self.mensagens(), "backup-inexistente.json.gz.cms"))

    def test_poda_seleciona_alem_da_retencao(self):
        # v1.127 (M2): geracoes -- 14 diarios + semanal/mensal.
        self.assertEqual(bs.RETENCAO, 14)
        # 40 dias seguidos (mais novo primeiro): poda so quem nao e
        # diario recente nem representante da semana/mes.
        from datetime import date, timedelta
        dias = [date(2026, 12, 29) - timedelta(days=i) for i in range(40)]
        msgs = [{"id": str(i), "subject":
                 f"[BACKUP-NERD] backup-{d.isoformat()}-090000.json.gz.cms"}
                for i, d in enumerate(dias)]
        poda = {m["id"] for m in bs.selecionar_poda_externa(msgs)}
        self.assertFalse(poda & {str(i) for i in range(14)})
        self.assertTrue(poda)  # dias do meio sem geracao podam
        # representante mensal de novembro fica (ponto de retorno)
        nov = [i for i, d in enumerate(dias) if d.month == 11]
        self.assertNotIn(str(min(nov)), poda)
        self.assertEqual(bs.selecionar_poda_externa(msgs[:14]), [])

    def test_sanidade_queda_brusca_alarma(self):
        ant = {"tabelas": 47, "linhas": 19000}
        self.assertEqual(bs.conferir_sanidade(
            {"tabelas": 47, "linhas": 19100}, ant), [])
        self.assertTrue(bs.conferir_sanidade(
            {"tabelas": 47, "linhas": 9000}, ant))
        self.assertTrue(bs.conferir_sanidade(
            {"tabelas": 40, "linhas": 19100}, ant))
        self.assertEqual(bs.conferir_sanidade(
            {"tabelas": 1, "linhas": 1}, None), [])

    def test_sanidade_por_tabela_e_semanal(self):
        # v1.128 (M2): tabela critica zerada some no total se log cresce
        ant = {"tabelas": 47, "linhas": 19000, "manifesto_tabelas": {
            "config_sistema": {"linhas": 40}, "jogador": {"linhas": 500},
            "log_erro": {"linhas": 100}}}
        novo = {"tabelas": 47, "linhas": 19100, "manifesto_tabelas": {
            "config_sistema": {"linhas": 0}, "jogador": {"linhas": 500},
            "log_erro": {"linhas": 300}}}
        alarmes = bs.conferir_sanidade(novo, ant)
        self.assertTrue(any("config_sistema" in a for a in alarmes), alarmes)
        # queda gradual: -19% vs anterior passa, vs semanal alarma
        gradual = {"tabelas": 47, "linhas": 15390}
        self.assertEqual(bs.conferir_sanidade(
            gradual, {"tabelas": 47, "linhas": 19000}), [])
        self.assertTrue(bs.conferir_sanidade(
            gradual, {"tabelas": 47, "linhas": 19000},
            {"tabelas": 47, "linhas": 30000}))
        # crescimento explosivo alarma
        self.assertTrue(bs.conferir_sanidade(
            {"tabelas": 47, "linhas": 50000},
            {"tabelas": 47, "linhas": 19000}))
        # tabela que sumiu do manifesto alarma
        sumiu = {"tabelas": 47, "linhas": 19100, "manifesto_tabelas": {
            "jogador": {"linhas": 500}}}
        self.assertTrue(bs.conferir_sanidade(sumiu, ant))

    def test_assinatura_legada_so_formato_antigo(self):
        # v1.128 (M1): formato >=3 nao aceita a chave de criptografia
        import subprocess as sp
        with tempfile.TemporaryDirectory() as tmp:
            def chave(nome):
                priv = os.path.join(tmp, nome + ".pem")
                sp.run(["openssl", "genrsa", "-out", priv, "2048"],
                       check=True, capture_output=True)
                return priv
            priv_cripto = chave("cripto")
            priv_assinatura = chave("assinatura")
            cert = os.path.join(tmp, "cert.pem")
            sp.run(["openssl", "req", "-new", "-x509", "-key", priv_cripto,
                    "-out", cert, "-days", "1", "-subj", "/CN=teste"],
                   check=True, capture_output=True)
            pub_assinatura = os.path.join(tmp, "assinatura-pub.pem")
            sp.run(["openssl", "rsa", "-in", priv_assinatura, "-pubout",
                    "-out", pub_assinatura], check=True, capture_output=True)
            dados = b"manifesto"
            sig_legada = bs.openssl(
                ["dgst", "-sha256", "-sign", priv_cripto], dados)
            sig_nova = bs.openssl(
                ["dgst", "-sha256", "-sign", priv_assinatura], dados)
            orig = (bs.CHAVE_ASSINATURA_PUBLICA, bs.CERT_PUBLICO)
            bs.CHAVE_ASSINATURA_PUBLICA, bs.CERT_PUBLICO = \
                pub_assinatura, cert
            try:
                self.assertTrue(bs.verificar_assinatura(dados, sig_nova, 3))
                self.assertFalse(bs.verificar_assinatura(dados, sig_legada, 3))
                # v1.130 (cruzamento M1): formato declarado no
                # manifesto NAO rebaixa mais -- legado so com flag
                # explicita do operador.
                self.assertFalse(bs.verificar_assinatura(dados, sig_legada, 2))
                self.assertFalse(bs.verificar_assinatura(dados, sig_legada, None))
                self.assertTrue(bs.verificar_assinatura(
                    dados, sig_legada, 2, aceitar_legado=True))
                self.assertFalse(bs.verificar_assinatura(
                    dados, sig_legada, 3, aceitar_legado=True))
            finally:
                bs.CHAVE_ASSINATURA_PUBLICA, bs.CERT_PUBLICO = orig

    def test_conferir_carimbo(self):
        # v1.128 (M3)
        self.assertEqual(bs.conferir_carimbo(
            {"versao_banco": "1.128.0"}, "1.128.0"), [])
        self.assertTrue(bs.conferir_carimbo(
            {"versao_banco": "1.129.0"}, "1.128.0"))
        self.assertTrue(bs.conferir_carimbo(
            {"versao_banco": "1.127.0"}, "1.128.0"))
        self.assertEqual(bs.conferir_carimbo(
            {"versao_banco": "1.127.0"}, "1.128.0",
            aceitar_antiga=True), [])
        self.assertTrue(bs.conferir_carimbo({}, "1.128.0"))
        self.assertEqual(bs.conferir_carimbo(
            {}, "1.128.0", aceitar_antiga=True), [])

    def _ensaio_externo_falso(self, conteudo, com_manifesto=True):
        """ensaio_externo com gmail/ensaio falsos; devolve capturas."""
        nome = "backup-2026-12-22-090000.json.gz.cms"
        capturas = {}
        gmail_original, ensaio_original = bs.gmail, bs.ensaio
        listar_original, base_original = bs.listar_externos, bs.BASE
        bs.BASE = tempfile.mkdtemp()
        bs.listar_externos = self.mensagens

        def gmail_falso(*args):
            if args[0] == "+read":
                capturas["leu"] = args[args.index("--id") + 1]
                return "anexos abcdef012345/1 abcdef012345/2 abcdef012345/3"
            if args[0] == "+save-attachment":
                destino = args[args.index("--dir") + 1]
                with open(os.path.join(destino, nome), "wb") as f:
                    f.write(conteudo)
                if com_manifesto:
                    for sufixo in (".manifest.json", ".manifest.sig"):
                        with open(os.path.join(destino, nome + sufixo), "wb") as f:
                            f.write(b"{}")
                return ""
            raise AssertionError(args)

        bs.gmail = gmail_falso
        bs.ensaio = lambda caminho: capturas.update(ensaiou=caminho)
        self.addCleanup(setattr, bs, "gmail", gmail_original)
        self.addCleanup(setattr, bs, "ensaio", ensaio_original)
        self.addCleanup(setattr, bs, "listar_externos", listar_original)
        self.addCleanup(setattr, bs, "BASE", base_original)
        return nome, capturas

    def test_ensaio_externo_amarrado_ao_enviado(self):
        conteudo = b"cifrado-enviado"
        nome, capturas = self._ensaio_externo_falso(conteudo)
        bs.ensaio_externo(nome, hashlib.sha256(conteudo).hexdigest())
        self.assertEqual(capturas["leu"], "esperada")  # nao a mais nova
        self.assertTrue(capturas["ensaiou"].endswith(nome))

    def test_ensaio_externo_sha_diferente_falha_sem_ensaiar(self):
        nome, capturas = self._ensaio_externo_falso(b"outra-copia")
        with self.assertRaises(SystemExit):
            bs.ensaio_externo(nome, hashlib.sha256(b"enviado").hexdigest())
        self.assertNotIn("ensaiou", capturas)

    def test_ensaio_externo_sem_manifesto_falha(self):
        conteudo = b"cifrado"
        nome, capturas = self._ensaio_externo_falso(conteudo,
                                                    com_manifesto=False)
        with self.assertRaises(SystemExit):
            bs.ensaio_externo(nome, hashlib.sha256(conteudo).hexdigest())
        self.assertNotIn("ensaiou", capturas)

    def test_ensaio_externo_arquivo_ausente_na_caixa_falha(self):
        self._ensaio_externo_falso(b"x")
        with self.assertRaises(SystemExit):
            bs.ensaio_externo("backup-que-nao-foi.json.gz.cms", "0" * 64)


class ConferirCopiaTest(unittest.TestCase):
    def test_sem_outra_copia_nao_alarma(self):
        # No CI nao existe ~/workspace/...: None, nao False.
        original = os.path.exists
        try:
            bs.os.path.exists = lambda c: False
            self.assertIsNone(bs.conferir_copia_cron())
        finally:
            bs.os.path.exists = original


class LimparLogsTest(unittest.TestCase):
    def test_limpa_e_reporta(self):
        original = bs.query
        try:
            bs.query = lambda ref, sql: [{"r": {
                "log_acao_apagados": 3, "log_erro_apagados": 21}}]
            self.assertEqual(bs.limpar_logs()["log_erro_apagados"], 21)
        finally:
            bs.query = original

    def test_falha_nao_derruba_backup(self):
        original = bs.query
        try:
            def boom(ref, sql):
                raise SystemExit("ERRO 500")
            bs.query = boom
            self.assertIsNone(bs.limpar_logs())
        finally:
            bs.query = original


if __name__ == "__main__":
    unittest.main()

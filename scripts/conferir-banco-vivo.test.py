#!/usr/bin/env python3
"""Testes da conferencia por conteudo (v1.107; v1.108 literal/cobertura), sem rede."""
import importlib.util, json, os, tempfile, unittest

spec = importlib.util.spec_from_file_location(
    "cbv", os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "conferir-banco-vivo.py"))
cbv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cbv)


class ConteudoTest(unittest.TestCase):
    def base_tmp(self, objetos):
        fd, caminho = tempfile.mkstemp(suffix=".json")
        with os.fdopen(fd, "w") as f:
            json.dump({"objetos": objetos}, f)
        cbv.BASE_CONTEUDO = caminho
        self.addCleanup(os.remove, caminho)

    def test_normalizar_ignora_cast_paren_e_segredo(self):
        a = cbv.normalizar("pode_modulo((id_time)::integer, 'time'::text)")
        b = cbv.normalizar("pode_modulo(id_time, 'time')")
        self.assertEqual(a, b)
        t1 = cbv.normalizar('https://aaa.supabase.co {"x-notificacao-secret":"segredo1"}')
        t2 = cbv.normalizar('https://bbb.supabase.co {"x-notificacao-secret":"segredo2"}')
        self.assertEqual(t1, t2)

    def test_normalizar_preserva_literal(self):
        # v1.108: caixa/espaco DENTRO de literal mudam semantica.
        self.assertNotEqual(cbv.normalizar("status='Ativo'"),
                            cbv.normalizar("status='ativo'"))
        self.assertNotEqual(cbv.normalizar("'a  b'"),
                            cbv.normalizar("'a b'"))
        self.assertNotEqual(cbv.normalizar("'x::text'"),
                            cbv.normalizar("'x'"))
        # Fora do literal, caixa/espaco seguem ignorados.
        self.assertEqual(cbv.normalizar("SELECT  A WHERE b='Ativo'"),
                         cbv.normalizar("select a where b = 'Ativo'"))

    def test_categorias_novas_alarmam(self):
        # v1.108: tabelas (colunas/RLS) e grants entram na conferencia.
        h = cbv.normalizar({"rls": True})
        self.base_tmp({"tabelas": {"time": {"dev": h, "producao": h}},
                       "grants": {"tabela:time": {"dev": h, "producao": h}}})
        dev = {"tabelas": {"time": h}, "grants": {"tabela:time": h}}
        prod = {"tabelas": {"time": cbv.normalizar({"rls": False})},
                "grants": {"tabela:time": h}}
        div, _ = cbv.conferir_conteudo(dev, prod)
        self.assertTrue(any("tabelas:time difere" in d for d in div))
        self.assertTrue(any("tabelas:time mudou em producao" in d
                            for d in div))

    def test_dict_normaliza_string_e_redige_segredo(self):
        # Policy/trigger vem dict: cast cosmetico nao alarma, literal
        # alarma, segredo/URL do trigger fora do hash.
        a = cbv.normalizar({"qual": "pode_modulo((id_time)::integer, 'time'::text)"})
        b = cbv.normalizar({"qual": "pode_modulo(id_time, 'time')"})
        self.assertEqual(a, b)
        self.assertNotEqual(cbv.normalizar({"qual": "status='Ativo'"}),
                            cbv.normalizar({"qual": "status='ativo'"}))
        t1 = cbv.normalizar({"definicao": "http_request('https://aaa.supabase.co/x', "
                             "'{\"x-notificacao-secret\":\"segredo1\"}')"})
        t2 = cbv.normalizar({"definicao": "http_request('https://bbb.supabase.co/x', "
                             "'{\"x-notificacao-secret\":\"segredo2\"}')"})
        self.assertEqual(t1, t2)

    def test_divergencia_conhecida_nao_alarma_mas_mudanca_alarma(self):
        h_dev, h_prod = cbv.normalizar("dev"), cbv.normalizar("prod")
        self.base_tmp({"tabelas": {"time": {
            "dev": h_dev, "producao": h_prod,
            "divergencia_conhecida": True}}})
        dev = {"tabelas": {"time": h_dev}}
        prod = {"tabelas": {"time": h_prod}}
        div, conhecidos = cbv.conferir_conteudo(dev, prod)
        self.assertEqual(div, [])
        self.assertTrue(any("divergencia conhecida" in c for c in conhecidos))
        prod["tabelas"]["time"] = cbv.normalizar("mudou")
        div, _ = cbv.conferir_conteudo(dev, prod)
        self.assertTrue(any("mudou em producao" in d for d in div))

    def test_cadeia_ordem_explicita(self):
        # v1.108 (M4): sem pre-snapshot, v11xx depois de v19x.
        self.assertNotIn("v173-isolamento.sql.txt", cbv.CADEIA_BANCO)
        self.assertLess(cbv.CADEIA_BANCO.index("v199-medios.sql.txt"),
                        cbv.CADEIA_BANCO.index("v1105-medios-contato.sql.txt"))

    def test_legado_conhecido_nao_alarma_e_mudanca_alarma(self):
        h = cbv.normalizar("create function x() as $$ select 1 $$")
        self.base_tmp({"funcoes": {"legada()": {"producao": h,
                                                 "legado_conhecido": True}},
                       "views": {}, "policies": {}, "triggers": {}})
        vazio = {"funcoes": {}, "views": {}, "policies": {}, "triggers": {}}
        prod = {"funcoes": {"legada()": h}, "views": {},
                "policies": {}, "triggers": {}}
        div, conhecidos = cbv.conferir_conteudo(vazio, prod)
        self.assertEqual(div, [])
        self.assertEqual(conhecidos, ["funcoes:legada()"])
        prod["funcoes"]["legada()"] = cbv.normalizar("outra coisa")
        div, _ = cbv.conferir_conteudo(vazio, prod)
        self.assertTrue(any("mudou em producao" in d for d in div))

    def test_objeto_novo_e_diferenca_dev_prod_alarma(self):
        self.base_tmp({"funcoes": {}, "views": {}, "policies": {}, "triggers": {}})
        dev = {"funcoes": {"nova()": "a"}, "views": {},
               "policies": {}, "triggers": {}}
        prod = {"funcoes": {"nova()": "b"}, "views": {},
                "policies": {}, "triggers": {}}
        div, _ = cbv.conferir_conteudo(dev, prod)
        self.assertTrue(any("NOVO" in d for d in div))
        self.assertTrue(any("difere dev x producao" in d for d in div))


if __name__ == "__main__":
    unittest.main()

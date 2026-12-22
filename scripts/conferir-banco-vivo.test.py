#!/usr/bin/env python3
"""Testes da conferencia por conteudo (v1.107), sem rede."""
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

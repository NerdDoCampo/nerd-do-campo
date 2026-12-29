#!/usr/bin/env python3
"""Testes da conferencia por conteudo (v1.107; v1.108 literal;
v1.110 cobertura completa), sem rede."""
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

    def test_normalizar_cast_nao_mascara_e_segredo_fora(self):
        # v1.110: cast fora de literal NAO e removido (x::text != x).
        a = cbv.normalizar("pode_modulo((id_time)::integer, 'time'::text)")
        b = cbv.normalizar("pode_modulo(id_time, 'time')")
        self.assertNotEqual(a, b)
        self.assertNotEqual(cbv.normalizar("x::boolean"),
                            cbv.normalizar("x"))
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
        # Policy/trigger vem dict: cast alarma (v1.110), literal
        # alarma, segredo/URL do trigger fora do hash.
        a = cbv.normalizar({"qual": "pode_modulo((id_time)::integer, 'time'::text)"})
        b = cbv.normalizar({"qual": "pode_modulo(id_time, 'time')"})
        self.assertNotEqual(a, b)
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
        # v1.113 (A1): fonte unica docs/banco/cadeia.json -- o delta
        # v1.112 (que faltava aqui) esta dentro, depois do v1.108.
        self.assertNotIn("v173-isolamento.sql.txt", cbv.CADEIA_BANCO)
        self.assertLess(cbv.CADEIA_BANCO.index("v199-medios.sql.txt"),
                        cbv.CADEIA_BANCO.index("v1105-medios-contato.sql.txt"))
        self.assertIn("v1112-baixos.sql.txt", cbv.CADEIA_BANCO)
        self.assertLess(cbv.CADEIA_BANCO.index("v1108-medios-auditoria.sql.txt"),
                        cbv.CADEIA_BANCO.index("v1112-baixos.sql.txt"))
        import json as _json
        with open(os.path.join(cbv.RAIZ, "docs", "banco", "cadeia.json"),
                  encoding="utf-8") as f:
            self.assertEqual(cbv.CADEIA_BANCO, _json.load(f)["cadeia"])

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


    def test_acl_nula_difere_de_vazia(self):
        # v1.110 (banco M1): ACL nula = default do Postgres (funcao:
        # EXECUTE p/ PUBLIC); vazia = ninguem. Hashes diferentes.
        self.assertNotEqual(cbv.normalizar({"acl_nula": True}),
                            cbv.normalizar([]))
        self.assertIn("grants_coluna", cbv.CATEGORIAS_CONTEUDO)
        for cat in ("buckets", "default_acl", "event_triggers",
                    "extensoes", "realtime", "auth_config",
                    "edge_functions"):
            self.assertIn(cat, cbv.CATEGORIAS_CONTEUDO)
        # O SQL distingue nula de vazia e le attacl/buckets/default_acl.
        for trecho in ("acl_nula", "attacl", "storage.buckets",
                       "pg_default_acl", "pg_event_trigger",
                       "pg_extension", "pg_publication_tables"):
            self.assertIn(trecho, cbv.CONTEUDO_SQL)

    def test_categorias_v1110_alarmam(self):
        # Grant de coluna novo, bucket publico virando, default_acl e
        # auth mudando: tudo alarma contra a base.
        h = cbv.normalizar(["anon=r/postgres"])
        self.base_tmp({
            "grants_coluna": {"time.nome": {"dev": h, "producao": h}},
            "buckets": {"escudos": {"dev": h, "producao": h}},
            "default_acl": {"postgres|public|r": {"dev": h,
                                                   "producao": h}},
            "auth_config": {"config": {"dev": h, "producao": h}},
        })
        dev = {"grants_coluna": {"time.nome": h,
                                 "time.telefone": h},
               "buckets": {"escudos": h},
               "default_acl": {"postgres|public|r": h},
               "auth_config": {"config": h}}
        prod = {"grants_coluna": {"time.nome": h},
                "buckets": {"escudos": cbv.normalizar({"publico": False})},
                "default_acl": {"postgres|public|r":
                                cbv.normalizar(["anon=arwd/postgres"])},
                "auth_config": {"config": cbv.normalizar({"x": 1})}}
        div, _ = cbv.conferir_conteudo(dev, prod)
        self.assertTrue(any("grants_coluna:time.telefone NOVO" in d
                            for d in div))
        self.assertTrue(any("buckets:escudos mudou em producao" in d
                            for d in div))
        self.assertTrue(any("default_acl" in d for d in div))
        self.assertTrue(any("auth_config:config mudou" in d for d in div))

    def test_auth_saneada_sem_segredo(self):
        bruta = {"smtp_pass": "segredo-real", "site_url": "https://x",
                 "external_google_secret": None,
                 "external_google_enabled": False, "jwt_exp": 3600}
        saneada = cbv.auth_config_saneada(bruta)
        self.assertEqual(saneada["smtp_pass"], {"configurado": True})
        self.assertEqual(saneada["external_google_secret"],
                         {"configurado": False})
        self.assertNotIn("segredo-real", json.dumps(saneada))
        # Trocar so o segredo nao muda o hash; ligar o provedor muda.
        outra = dict(bruta, smtp_pass="outro-segredo")
        self.assertEqual(cbv.normalizar(saneada),
                         cbv.normalizar(cbv.auth_config_saneada(outra)))
        ligada = dict(bruta, external_google_enabled=True,
                      external_google_secret="abc")
        self.assertNotEqual(
            cbv.normalizar(saneada),
            cbv.normalizar(cbv.auth_config_saneada(ligada)))

    def test_extrair_fontes_edge_do_sourcemap(self):
        mapa = {"version": 3, "sources": ["source/index.ts",
                                          "source/manual.ts",
                                          "npm:foo"],
                "sourcesContent": ["export const a=1;\n", "<html>",
                                   "dependencia"]}
        bundle = (b"ESZIP2.3 lixo " + json.dumps(mapa).encode()
                  + b" resto")
        fontes = cbv.extrair_fontes_edge(bundle)
        self.assertEqual(fontes, {"index.ts": "export const a=1;\n",
                                  "manual.ts": "<html>"})
        with self.assertRaises(SystemExit):
            cbv.extrair_fontes_edge(b"bundle sem sourcemap")

    def test_edge_repo_defasagem_conhecida_e_alarme(self):
        h_vivo = cbv.normalizar({"verify_jwt": True})
        repo = {"manual-super": "hash-repo"}
        self.base_tmp({"edge_functions": {"manual-super": {
            "dev": h_vivo, "producao": h_vivo, "repo": "hash-repo",
            "repo_divergencia_conhecida": ["producao"]}}})
        dev = {"edge_functions": {"manual-super": h_vivo}}
        prod = {"edge_functions": {"manual-super": h_vivo}}
        # Producao defasada conhecida: sem alarme. Dev defasado novo:
        # alarma. Repo mudado desde a base: alarma.
        div, conhecidos = cbv.conferir_conteudo(
            dev, prod, repo, {"manual-super": "hash-repo"},
            {"manual-super": "hash-antigo"})
        self.assertEqual(div, [])
        self.assertTrue(any("defasada do repo em producao" in c
                            for c in conhecidos))
        div, _ = cbv.conferir_conteudo(
            dev, prod, repo, {"manual-super": "hash-antigo"},
            {"manual-super": "hash-repo"})
        self.assertTrue(any("difere do repo em dev" in d for d in div))
        div, _ = cbv.conferir_conteudo(
            dev, prod, {"manual-super": "hash-novo"},
            {"manual-super": "hash-novo"},
            {"manual-super": "hash-novo"})
        self.assertTrue(any("repo mudou desde a base" in d for d in div))


class InvariantesV1122Test(unittest.TestCase):
    # v1.122 (banco M1): default global de EXECUTE, funcao via
    # PUBLIC e definer sem search_path reprovam mesmo com a base
    # regerada; estado fechado passa.
    def test_default_global_ausente_ou_aberto_alarma(self):
        base = {"tabelas_sem_rls": [],
                "default_acl_postgres_public": {}}
        ausente = cbv.avaliar_invariantes(
            "producao", {**base, "default_acl_global_funcoes": None})
        self.assertEqual(len(ausente), 1)
        self.assertIn("default global de EXECUTE ausente", ausente[0])
        aberto = cbv.avaliar_invariantes(
            "dev", {**base, "default_acl_global_funcoes":
                    ["=X/postgres", "postgres=X/postgres"]})
        self.assertEqual(len(aberto), 1)
        self.assertIn("concede a PUBLIC", aberto[0])
        anon = cbv.avaliar_invariantes(
            "dev", {**base, "default_acl_global_funcoes":
                    ["anon=X/postgres"]})
        self.assertEqual(len(anon), 1)
        fechado = cbv.avaliar_invariantes(
            "dev", {**base, "default_acl_global_funcoes":
                    ["postgres=X/postgres"]})
        self.assertEqual(fechado, [])

    def test_funcao_public_e_definer_sem_search_path_alarmam(self):
        div = cbv.avaliar_invariantes("dev", {
            "tabelas_sem_rls": [],
            "default_acl_postgres_public": {},
            "default_acl_global_funcoes": ["postgres=X/postgres"],
            "funcoes_public_execute": ["nova()"],
            "definer_sem_search_path": ["perigosa(integer)"]})
        self.assertEqual(len(div), 2)
        self.assertTrue(any("executavel via PUBLIC" in d for d in div))
        self.assertTrue(any("sem search_path" in d for d in div))
        # A consulta coleta os tres sinais novos.
        for trecho in ("default_acl_global_funcoes",
                       "funcoes_public_execute",
                       "definer_sem_search_path", "defaclnamespace = 0"):
            self.assertIn(trecho, cbv.INVARIANTES_SQL)


class InvariantesV1131Test(unittest.TestCase):
    # v1.131 (auditoria v1.129 banco M1 residual): policy ampla sem
    # literal true, grant amplo e objeto fora da base/cadeia
    # reprovam na invariante (bloqueiam o push).
    def test_policy_ampla_e_grant_amplo_alarmam(self):
        div = cbv.avaliar_invariantes("dev", {
            "tabelas_sem_rls": [],
            "default_acl_postgres_public": {},
            "policies_amplas": ["public.campo.tmp SELECT"],
            "grants_amplos": ["campo TRUNCATE p/ authenticated"]})
        self.assertEqual(len(div), 2)
        self.assertTrue(any("policy ampla" in d for d in div))
        self.assertTrue(any("grant amplo" in d for d in div))
        for trecho in ("policies_amplas", "grants_amplos",
                       "catalogo_nomes", "aclexplode"):
            self.assertIn(trecho, cbv.INVARIANTES_SQL)

    def test_objeto_fora_da_base_e_cadeia_alarma(self):
        base = {"tabelas": {"campo": {"dev": "h", "producao": "h"}},
                "views": {}, "funcoes": {"f(integer)": {"dev": "h"}},
                "policies": {}, "triggers": {}, "buckets": {}}
        cadeia = {"tabelas": {"campo"}, "views": set(),
                  "funcoes": {"f", "nova_da_cadeia"}, "policies": set(),
                  "triggers": {"campo.zz_trg_cota_time"},
                  "buckets": set()}
        bruto = {"tabelas_sem_rls": [],
                 "default_acl_postgres_public": {},
                 "catalogo_nomes": {
                     "tabelas": ["campo", "tmp_painel"],
                     "views": [], "funcoes": ["f", "nova_da_cadeia"],
                     "policies": ["public.campo.tmp"],
                     "triggers": ["campo.zz_trg_cota_time"],
                     "buckets": ["bucket_novo"]}}
        div = cbv.avaliar_invariantes("dev", bruto, base=base,
                                      cadeia=cadeia)
        self.assertEqual(len(div), 3)
        self.assertTrue(any("tabelas:tmp_painel" in d for d in div))
        self.assertTrue(any("policies:public.campo.tmp" in d
                            for d in div))
        self.assertTrue(any("buckets:bucket_novo" in d for d in div))
        # Sem base/cadeia (chamada antiga) nao alarma nome.
        self.assertEqual(cbv.avaliar_invariantes("dev", bruto), [])



if __name__ == "__main__":
    unittest.main()


class InvariantesTest(unittest.TestCase):
    def test_tabela_sem_rls_alarma(self):
        div = cbv.avaliar_invariantes("dev", {
            "tabelas_sem_rls": ["nova"],
            "default_acl_postgres_public": {
                "r": ["postgres=arwdDxtm/postgres",
                      "service_role=arwdDxtm/postgres"]}})
        self.assertEqual(len(div), 1)
        self.assertIn("public.nova SEM RLS", div[0])

    def test_default_postgres_aberto_alarma_e_fechado_passa(self):
        aberto = cbv.avaliar_invariantes("producao", {
            "tabelas_sem_rls": [],
            "default_acl_postgres_public": {
                "r": ["anon=arwdDxtm/postgres"],
                "f": {"acl_nula": True}}})
        self.assertEqual(len(aberto), 2)
        fechado = cbv.avaliar_invariantes("producao", {
            "tabelas_sem_rls": [],
            "default_acl_postgres_public": {
                "r": ["postgres=arwdDxtm/postgres",
                      "service_role=arwdDxtm/postgres"],
                "f": ["postgres=X/postgres",
                      "service_role=X/postgres"]}})
        self.assertEqual(fechado, [])

#!/usr/bin/env python3
"""Testes de logica do E2E RLS (v1.110), sem rede: transporte mockado
prova que cenario barrado/permitido e julgado certo e que producao e
recusada. O E2E de verdade roda contra o dev (workflow semanal + manual)."""
import importlib.util, json, os, unittest

spec = importlib.util.spec_from_file_location(
    "e2e", os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "e2e-rls-dev.py"))
e2e = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e2e)

VERSAO = json.load(open(os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "package.json"))
)["version"]
CFG = {"url": "https://devref.supabase.co", "anon": "anon",
       "email": "teste@example.com", "password": "x",
       "id_time": 59, "id_time_outro": 60,
       "demo_email": "vemtestar@nerddocampo.com.br",
       "demo_password": "teste2026",
       "versao_esperada": VERSAO, "versao_modo": "igual"}


def transporte_saudavel(metodo, url, cabecalhos, corpo):
    """Banco dev saudavel simulado: RLS barrando o que deve barrar."""
    token = cabecalhos["Authorization"]
    try:
        dados = json.loads(corpo) if corpo else {}
    except (ValueError, UnicodeDecodeError):
        dados = {}  # upload binario (storage)
    if "config_sistema" in url:
        return 200, json.dumps([{"valor": VERSAO}])
    if "/auth/v1/token" in url:
        uid = "uid-demo" if "vemtestar" in dados["email"] else "uid-1"
        return 200, json.dumps({"access_token": "tok-" + uid,
                                "user": {"id": uid}})
    if "tipo_time" in url:
        return 200, json.dumps([{"id_tipo_time": 2}])
    if "vw_estatisticas_jogadores" in url:
        return 200, json.dumps([{"id_jogador": 1, "id_time": 60,
                                 "jogador": "Ze"}])
    if metodo == "GET" and "/rest/v1/time?" in url and "limit=200" in url:
        return 200, json.dumps([{"id_time": 10, "publico": True,
                                 "status": "Ativo"}])
    if "usuario_time" in url:
        if token == "Bearer anon":
            return 401, json.dumps({"code": "42501"})
        uid = "uid-demo" if "tok-uid-demo" in token else "uid-1"
        return 200, json.dumps([{"user_id": uid, "id_time": 59,
                                 "role": "admin"}])
    if metodo == "POST" and url.endswith("/rest/v1/jogador"):
        if token == "Bearer tok-uid-1" and dados.get("id_time") == 59:
            return 201, json.dumps([{"id_jogador": 999}])
        return 403, json.dumps({"code": "42501"})
    if metodo == "DELETE" and "id_jogador=eq.999" in url:
        return 200, json.dumps([{"id_jogador": 999}])
    if metodo == "DELETE" and "jogador" in url:
        return 200, "[]"
    if metodo == "GET" and "jogador?id_jogador=eq.999" in url:
        return 200, "[]"
    if metodo == "PATCH" and "/rest/v1/time" in url:
        return 200, "[]"
    if "rpc/salvar_mensalidade_caixa" in url:
        return 403, json.dumps({"code": "42501"})
    if metodo == "GET" and "/rest/v1/time?" in url:
        return 200, json.dumps([{"id_time": 59, "nome": "[DEMO] X"}])
    if "rpc/definir_contato_admin" in url:
        return 403, json.dumps({"code": "42501"})
    if "rpc/confirmacao_dados" in url or "rpc/craque_dados" in url:
        return 200, json.dumps({"erro": "link_invalido"})
    if "rpc/salvar_mensalidade_caixa" in url:
        return 403, json.dumps({"code": "42501"})
    if "rpc/time_admin" in url:
        if dados.get("p_id_time") == 59:
            return 200, json.dumps({"id_time": 59, "nome": "Teste"})
        return 200, "null"
    if "rpc/contato_canal_disponivel" in url:
        # v1.116 (M1): anon recusado, logado responde o canal
        if token == "Bearer anon":
            return 403, json.dumps({"code": "42501"})
        return 200, json.dumps("email")
    if "/rest/v1/avaliacao_resumo" in url:
        # v1.116 (B1): nem anon nem logado leem
        return 403, json.dumps({"code": "42501"})
    if any(t in url for t in ("jogador_contato", "jogador_dados_privados",
                              "mensalidade_time", "movimento_caixa",
                              "/rest/v1/mensalidade?")) or \
            url.endswith("/rest/v1/mensalidade"):
        # v1.132 sentinela: dono semeia/le a propria; anon/demo fora
        if token.endswith("uid-1"):
            if metodo == "POST":
                return 201, json.dumps([{"id_jogador": 999}])
            if metodo == "DELETE":
                return 200, "[]"
            if "id_jogador=eq.999" in url:
                return 200, json.dumps([{"id_jogador": 999}])
            return 200, "[]"
        return 403, json.dumps({"code": "42501"})
    if metodo == "DELETE" and url.endswith("/storage/v1/object/escudos"):
        prefixo = (dados.get("prefixes") or [""])[0]
        if prefixo.startswith("59/"):
            return 200, json.dumps([{"name": prefixo}])
        return 200, "[]"
    if "/storage/v1/object/escudos/59/" in url:
        return (200, "{}") if metodo == "POST" else (403, "{}")
    if "/storage/v1/object/" in url:
        return 403, json.dumps({"code": "42501"})
    if "/rest/v1/temporada" in url:
        return 200, json.dumps([{"id_temporada": 777}])
    if metodo == "POST" and url.endswith("/rest/v1/partida"):
        return 403, json.dumps({"code": "42501"})
    if "/functions/v1/contato-email" in url:
        return 403, json.dumps({"ok": False, "erro": "sem_optin"})
    if metodo == "DELETE" and "jogador" in url:
        return 200, "[]"
    if metodo == "GET" and "jogador?id_jogador" in url:
        return 200, "[]"
    return 500, "{}"


class E2ETest(unittest.TestCase):
    def test_banco_saudavel_tudo_pass(self):
        cliente = e2e.Cliente(CFG["url"], CFG["anon"],
                              transporte_saudavel)
        resultados = e2e.rodar(cliente, CFG)
        falhas = [n for n, ok, _ in resultados if ok is not True]
        self.assertEqual(falhas, [])
        self.assertGreaterEqual(len(resultados), 32)
        self.assertEqual(resultados[0][0],
                         "dev_versao_banco_igual_ao_commit")

    def test_rls_aberta_falha(self):
        # Se anon conseguir inserir, o cenario tem que FAIL (nao PASS).
        def aberto(metodo, url, cabecalhos, corpo):
            if metodo == "POST" and url.endswith("/rest/v1/jogador") \
                    and cabecalhos["Authorization"] == "Bearer anon":
                return 201, json.dumps([{"id_jogador": 1}])
            return transporte_saudavel(metodo, url, cabecalhos, corpo)
        cliente = e2e.Cliente(CFG["url"], CFG["anon"], aberto)
        resultados = dict((n, ok) for n, ok, _ in e2e.rodar(cliente, CFG))
        self.assertFalse(resultados["anon_nao_insere_jogador"])

    def test_token_invalido_vazando_e_edge_aberta_falham(self):
        def vazando(metodo, url, cabecalhos, corpo):
            if "rpc/confirmacao_dados" in url:
                return 200, json.dumps({"id_time": 59, "jogadores": []})
            if "/functions/v1/contato-email" in url:
                return 200, json.dumps({"ok": True})
            return transporte_saudavel(metodo, url, cabecalhos, corpo)
        cliente = e2e.Cliente(CFG["url"], CFG["anon"], vazando)
        resultados = dict((n, ok) for n, ok, _ in e2e.rodar(cliente, CFG))
        self.assertFalse(resultados["anon_token_confirmar_invalido_recusado"])
        self.assertTrue(resultados["anon_token_craque_invalido_recusado"])
        self.assertFalse(resultados["auth_edge_contato_recusada_sem_enviar"])

    def test_producao_recusada_e_config_faltando(self):
        env = {"E2E_SUPABASE_URL":
               f"https://{e2e.REF_PRODUCAO}.supabase.co",
               "E2E_SUPABASE_ANON_KEY": "a", "E2E_EMAIL": "e",
               "E2E_PASSWORD": "p", "E2E_ID_TIME": "59",
               "E2E_ID_TIME_OUTRO": "60"}
        cfg, erro = e2e.config_do_ambiente(env)
        self.assertIsNone(cfg)
        self.assertIn("PRODUCAO", erro)
        cfg, erro = e2e.config_do_ambiente({})
        self.assertIsNone(cfg)
        self.assertIn("faltando", erro)
        env["E2E_SUPABASE_URL"] = "https://devref.supabase.co"
        cfg, erro = e2e.config_do_ambiente(env)
        self.assertIsNone(erro)
        self.assertEqual(cfg["id_time"], 59)


    def test_dev_atrasado_reprova_e_para(self):
        # A2: dev sem o delta novo (carimbo velho) = FAIL imediato,
        # sem rodar o resto sobre o schema errado.
        def atrasado(metodo, url, cabecalhos, corpo):
            if "config_sistema" in url:
                return 200, json.dumps([{"valor": "0.0.1"}])
            return transporte_saudavel(metodo, url, cabecalhos, corpo)
        cliente = e2e.Cliente(CFG["url"], CFG["anon"], atrasado)
        resultados = e2e.rodar(cliente, CFG)
        self.assertEqual(len(resultados), 1)
        self.assertFalse(resultados[0][1])
        self.assertEqual(e2e.codigo_saida(resultados), 1)
        # modo minima (semanal): dev a frente passa, atras nao
        cfg = {**CFG, "versao_modo": "minima"}
        resultados = e2e.rodar(
            e2e.Cliente(CFG["url"], CFG["anon"], transporte_saudavel), cfg)
        self.assertTrue(resultados[0][1])


class BarradoEResumoTest(unittest.TestCase):
    """v1.112 (B6): 204 sem corpo e barrado; SKIP nao conta como ok."""

    def test_barrado(self):
        self.assertTrue(e2e._barrado(401, {"code": "42501"}))
        self.assertTrue(e2e._barrado(403, None))
        self.assertTrue(e2e._barrado(200, []))
        self.assertTrue(e2e._barrado(204, None))
        self.assertTrue(e2e._barrado(204, ""))
        self.assertFalse(e2e._barrado(200, [{"id": 1}]))
        self.assertFalse(e2e._barrado(200, None))
        self.assertFalse(e2e._barrado(201, [{"id": 1}]))

    def test_skip_obrigatorio_falha_saida(self):
        # v1.113 (M2): SKIP nao sai verde -- demo fora do ar (4 SKIP)
        # tem que derrubar o workflow semanal, nao passar calado.
        self.assertEqual(e2e.codigo_saida([("a", True, "")]), 0)
        self.assertEqual(e2e.codigo_saida(
            [("a", True, ""), ("demo_le_time_demo", None, "sem login")]), 1)
        self.assertEqual(e2e.codigo_saida([("a", False, "")]), 1)
        # integracao: login demo recusado -> 4 SKIP -> exit 1
        def sem_demo(metodo, url, cabecalhos, corpo):
            if "/auth/v1/token" in url and b"vemtestar" in (corpo or b""):
                return 400, json.dumps({"error": "invalid_grant"})
            return transporte_saudavel(metodo, url, cabecalhos, corpo)
        cliente = e2e.Cliente(CFG["url"], CFG["anon"], sem_demo)
        resultados = e2e.rodar(cliente, CFG)
        self.assertEqual(sum(1 for _, ok, _ in resultados if ok is None), 6)
        self.assertEqual(e2e.codigo_saida(resultados), 1)

    def test_resumo_separa_skip(self):
        r = [("a", True, ""), ("b", None, "sem demo"), ("c", False, "")]
        self.assertEqual(e2e.resumo(r),
                         "E2E RLS dev: 1 PASS, 1 SKIP, 1 FAIL de 3 cenarios")


if __name__ == "__main__":
    unittest.main()



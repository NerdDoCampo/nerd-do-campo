#!/usr/bin/env python3
"""E2E real de RLS contra o banco DEV (v1.110, auditoria v1.108
cruzamento M1): prova comportamento anon/authenticated/demo via
REST (PostgREST) + Auth (GoTrue) de verdade -- nao e Jest mockado nem
ensaio SQL com stubs.

Cenarios: leitura publica anon (catalogo, view publica COM conteudo,
time so publico/ativo), escrita anon barrada, tabela privada
invisivel p/ anon, token invalido de confirmar/craque recusado sem
vazar dado, admin le/escreve no proprio time (insert + delete de
limpeza, com faxina por nome no inicio), isolamento entre times
(insert/patch/delete/leitura e ESCRITA financeira via RPC
transacional no outro time barrados), RPC de leitura do proprio
time (time_admin) e de outro time negada, Edge contato-email sem
opt-in recusada sem enviar, e demo somente leitura (le, nao escreve,
RPC de contato recusada). v1.114 (auditoria v1.112 cruzamento M2):
cenarios menos rasos -- RPC/token/Edge/delete/financeiro de verdade,
nao so status 200 com lista qualquer.

Uso (somente DEV; o script recusa o ref de producao):
  E2E_SUPABASE_URL=https://<ref-dev>.supabase.co \
  E2E_SUPABASE_ANON_KEY=<anon do dev> \
  E2E_EMAIL=<conta teste dev> E2E_PASSWORD=<senha> \
  E2E_ID_TIME=<time da conta teste> \
  E2E_ID_TIME_OUTRO=<time de outro admin> \
  python3 scripts/e2e-rls-dev.py

Pre-requisito da conta teste: admin do E2E_ID_TIME com eh_dono ou
permissao de editar o modulo jogadores (pode_modulo), senao o cenario
de escrita no proprio time falha com 403 -- que e o RLS funcionando,
nao defeito do script (provado na rodada v1.110).

Demo: E2E_DEMO_EMAIL/E2E_DEMO_PASSWORD; sem eles usa a conta publica
de demonstracao divulgada no login do app (src/admin/compartilhado
DEMO_EMAIL/DEMO_SENHA) -- e publica por desenho, nao e segredo.

v1.125 (auditoria v1.124 cruzamento A2): o PRIMEIRO cenario confere
config_sistema.versao_banco do dev == versao do package.json do
commit (E2E_VERSAO_ESPERADA sobrescreve; E2E_VERSAO_MODO=minima so
no semanal, onde o dev pode estar a frente da main). Dev sem o
delta novo reprova na hora -- E2E verde sobre schema velho nao
libera mais a promocao. Divergiu, para: o resto provaria o banco
errado.

CI (v1.121): roda no push/PR quando docs/banco, supabase/ ou este
script mudam (job e2e-rls-dev do ci.yml, na trava de deploy) e no
workflow .github/workflows/e2e-dev.yml agendado semanal + manual
(workflow_dispatch, v1.111) como rede de fundo, sempre com secrets
SO do dev (E2E_*); tambem roda local na maquina do dono. Os testes
de logica deste script (scripts/e2e-rls-dev.test.py, transporte
mockado) rodam no CI de push.

Saida: PASS/FAIL/SKIP por cenario; exit 1 se algum FAIL **ou SKIP**
(v1.113, auditoria v1.112 cruzamento M2 parcial: todos os cenarios
sao obrigatorios -- login demo fora do ar pulava 4 cenarios e o
workflow semanal ficava verde sem provar a demo), 2 se falta
configuracao. Nunca imprime token/senha/chave.
"""
import json, os, sys, urllib.request, urllib.error


def _versao_do_commit():
    """Versao do package.json ao lado deste script (checkout do CI)."""
    try:
        caminho = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                               "..", "package.json")
        with open(caminho) as f:
            return json.load(f)["version"]
    except Exception:
        return ""

REF_PRODUCAO = "nxztffulmvohduvudbhg"


class Cliente:
    """REST/Auth minimo; transporte injetavel p/ teste offline."""

    def __init__(self, base, anon, transporte=None):
        self.base = base.rstrip("/")
        self.anon = anon
        self.transporte = transporte or self._urlopen

    def _urlopen(self, metodo, url, cabecalhos, corpo):
        req = urllib.request.Request(url, method=metodo, data=corpo)
        for k, v in cabecalhos.items():
            req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def chamar(self, metodo, caminho, corpo=None, token=None,
               prefer=None):
        cabecalhos = {"apikey": self.anon,
                      "Authorization": "Bearer " + (token or self.anon),
                      "Content-Type": "application/json"}
        if prefer:
            cabecalhos["Prefer"] = prefer
        dados = json.dumps(corpo).encode() if corpo is not None else None
        status, texto = self.transporte(metodo, self.base + caminho,
                                        cabecalhos, dados)
        try:
            return status, json.loads(texto) if texto else None
        except ValueError:
            return status, texto

    def chamar_bruto(self, metodo, caminho, dados_bytes, token=None,
                     content_type="image/png"):
        """Upload binario (storage): corpo nao e JSON."""
        cabecalhos = {"apikey": self.anon,
                      "Authorization": "Bearer " + (token or self.anon),
                      "Content-Type": content_type}
        status, texto = self.transporte(
            metodo, self.base + caminho, cabecalhos, dados_bytes)
        try:
            return status, json.loads(texto) if texto else None
        except ValueError:
            return status, texto

    def login(self, email, senha):
        status, dados = self.chamar(
            "POST", "/auth/v1/token?grant_type=password",
            {"email": email, "password": senha})
        if status != 200 or not isinstance(dados, dict) \
                or not dados.get("access_token"):
            return None, None
        return dados["access_token"], (dados.get("user") or {}).get("id")


def _barrado(status, dados):
    """Escrita barrada: 401/403, ou 2xx com representacao vazia
    (RLS filtrou todas as linhas -- nada foi alterado). 204 vem sem
    corpo (dados None) e tambem e barrado (v1.112, B6); 200/201 sem
    representacao continua reprovando, por ser ambiguo."""
    if status in (401, 403):
        return True
    if status == 204:
        return dados in (None, [], "")
    return status in (200, 201) and dados == []


def codigo_saida(resultados):
    """0 so com tudo PASS. FAIL ou SKIP de cenario obrigatorio
    (todos, por ora -- SKIP tolerado exigiria lista explicita aqui)
    = 1: cenario nao provado nao e cenario verde (v1.113, M2)."""
    return 1 if any(ok is not True for _, ok, _ in resultados) else 0


def resumo(resultados):
    """Resumo honesto (v1.112, B6): SKIP nao conta como ok no total."""
    passou = sum(1 for _, ok, _ in resultados if ok is True)
    pulou = sum(1 for _, ok, _ in resultados if ok is None)
    falhou = sum(1 for _, ok, _ in resultados if ok is False)
    return (f"E2E RLS dev: {passou} PASS, {pulou} SKIP, {falhou} FAIL "
            f"de {len(resultados)} cenarios")


def rodar(cliente, cfg):
    """Executa os cenarios; devolve lista (nome, ok|None, detalhe).
    ok=None = SKIP declarado (nunca passa em silencio)."""
    resultados = []

    def registrar(nome, ok, detalhe=""):
        resultados.append((nome, ok, detalhe))

    id_time, id_outro = cfg["id_time"], cfg["id_time_outro"]

    # --- A2: dev na versao do commit, antes de provar qualquer coisa --
    esperada = cfg.get("versao_esperada") or _versao_do_commit()
    modo = cfg.get("versao_modo") or "igual"
    st, dados = cliente.chamar(
        "GET", "/rest/v1/config_sistema"
               "?chave=eq.versao_banco&select=valor&limit=1")
    carimbo = dados[0].get("valor") if st == 200 \
        and isinstance(dados, list) and dados else None
    def _partes(v):
        try:
            return tuple(int(x) for x in str(v).split("."))
        except ValueError:
            return ()
    if modo == "minima":
        carimbo_ok = bool(_partes(carimbo)) and \
            _partes(carimbo) >= _partes(esperada)
    else:
        carimbo_ok = carimbo == esperada
    registrar("dev_versao_banco_igual_ao_commit",
              bool(esperada) and carimbo_ok,
              f"dev={carimbo} commit={esperada} modo={modo}")
    if not (esperada and carimbo_ok):
        return resultados

    # --- anon: leitura publica -------------------------------------
    st, dados = cliente.chamar("GET", "/rest/v1/tipo_time?select=*&limit=2")
    registrar("anon_le_catalogo_publico",
              st == 200 and isinstance(dados, list) and len(dados) > 0,
              f"status={st}")
    st, dados = cliente.chamar(
        "GET", "/rest/v1/vw_estatisticas_jogadores"
               "?select=id_jogador,id_time,jogador&limit=5")
    registrar("anon_le_view_publica_com_conteudo",
              st == 200 and isinstance(dados, list) and len(dados) > 0
              and all(l.get("id_jogador") and l.get("id_time")
                      for l in dados),
              f"status={st} linhas={len(dados) if isinstance(dados, list) else '-'}")
    st, dados = cliente.chamar(
        "GET", "/rest/v1/time?select=id_time,publico,status&limit=200")
    registrar("anon_time_so_publico_ativo",
              st == 200 and isinstance(dados, list) and len(dados) > 0
              and all(t.get("publico") and t.get("status") == "Ativo"
                      for t in dados),
              f"status={st} linhas={len(dados) if isinstance(dados, list) else '-'}")
    st, dados = cliente.chamar(
        "GET", "/rest/v1/usuario_time?select=id&limit=1")
    registrar("anon_nao_le_usuario_time", st in (401, 403),
              f"status={st}")
    st, dados = cliente.chamar(
        "POST", "/rest/v1/jogador",
        {"nome": "E2E ANON NAO DEVE ENTRAR", "id_time": id_time},
        prefer="return=representation")
    registrar("anon_nao_insere_jogador", _barrado(st, dados),
              f"status={st}")
    st, dados = cliente.chamar(
        "PATCH", f"/rest/v1/time?id_time=eq.{id_time}",
        {"nome": "E2E ANON NAO DEVE"}, prefer="return=representation")
    registrar("anon_nao_altera_time", _barrado(st, dados), f"status={st}")
    # v1.116 (M1+B1): canal de contato nao e enumeravel por anon e
    # avaliacao_resumo nao e legivel sem service_role.
    st, dados = cliente.chamar(
        "POST", "/rest/v1/rpc/contato_canal_disponivel",
        {"p_id_time": id_outro})
    registrar("anon_canal_contato_recusado", st in (401, 403),
              f"status={st}")
    st, dados = cliente.chamar(
        "GET", "/rest/v1/avaliacao_resumo?select=*&limit=1")
    registrar("anon_avaliacao_resumo_recusada", st in (401, 403),
              f"status={st}")
    # v1.127 (cruzamento M6): tabelas privadas e storage p/ anon
    privados_ok = True
    detalhes = []
    for tabela in ("jogador_contato", "jogador_dados_privados",
                   "mensalidade_time", "movimento_caixa"):
        st, dados = cliente.chamar(
            "GET", f"/rest/v1/{tabela}?select=*&limit=1")
        ok = st in (401, 403) or dados == []
        privados_ok = privados_ok and ok
        detalhes.append(f"{tabela}={st}")
    registrar("anon_nao_le_tabelas_privadas", privados_ok,
              " ".join(detalhes))
    st, dados = cliente.chamar(
        "POST", "/storage/v1/object/escudos/e2e-anon-nao-deve.png",
        {"e2e": True})
    registrar("anon_nao_sobe_storage", st >= 400, f"status={st}")

    # --- token invalido: confirmar/craque nao vazam nem aceitam -----
    for nome, rpc in (("anon_token_confirmar_invalido_recusado",
                       "confirmacao_dados"),
                      ("anon_token_craque_invalido_recusado",
                       "craque_dados")):
        st, dados = cliente.chamar(
            "POST", f"/rest/v1/rpc/{rpc}",
            {"p_token": "e2e-token-invalido-000000000000"})
        # RPC devolve {erro: ...} (200) ou barra (4xx); nunca dado do link
        registrar(nome,
                  (st >= 400) or (isinstance(dados, dict)
                                  and bool(dados.get("erro"))),
                  f"status={st}")

    # --- authenticated: proprio time x outro time -------------------
    token, uid = cliente.login(cfg["email"], cfg["password"])
    registrar("auth_login_conta_teste", token is not None)
    if token is None:
        for nome in ("auth_usuario_time_so_proprio",
                     "auth_escreve_e_apaga_no_proprio_time",
                     "auth_nao_insere_em_outro_time",
                     "auth_nao_altera_outro_time",
                     "auth_nao_apaga_jogador_outro_time",
                     "auth_nao_le_financeiro_outro_time",
                     "auth_rpc_financeira_outro_time_barrada",
                     "auth_rpc_time_admin_proprio_e_outro_negado",
                     "auth_edge_contato_recusada_sem_enviar",
                     "auth_avaliacao_resumo_recusada",
                     "auth_nao_le_privado_outro_time",
                     "auth_nao_insere_partida_outro_time",
                     "auth_canal_contato_responde",
                     "sentinela_privada_existe_e_anon_nao_le",
                     "auth_storage_proprio_ok_outro_barrado"):
            registrar(nome, False, "sem login")
    else:
        st, dados = cliente.chamar(
            "GET", "/rest/v1/usuario_time?select=user_id,id_time,role",
            token=token)
        registrar("auth_usuario_time_so_proprio",
                  st == 200 and isinstance(dados, list) and len(dados) > 0
                  and all(l.get("user_id") == uid for l in dados),
                  f"status={st}")
        # faxina de rodada anterior que morreu no meio (delete falhou):
        # apaga por nome no proprio time antes de criar de novo
        cliente.chamar(
            "DELETE", f"/rest/v1/jogador?id_time=eq.{id_time}"
                      "&nome=eq.E2E%20RLS%20TEMPORARIO%20APAGAR",
            token = token,
            prefer="return=representation")
        st, dados = cliente.chamar(
            "POST", "/rest/v1/jogador",
            {"nome": "E2E RLS TEMPORARIO APAGAR", "id_time": id_time},
            token=token, prefer="return=representation")
        criado = dados[0].get("id_jogador") if st in (200, 201) \
            and isinstance(dados, list) and dados else None
        apagou = False
        if criado is not None:
            st_del, _ = cliente.chamar(
                "DELETE", f"/rest/v1/jogador?id_jogador=eq.{criado}",
                token=token, prefer="return=representation")
            st_get, resto = cliente.chamar(
                "GET", f"/rest/v1/jogador?id_jogador=eq.{criado}",
                token=token)
            apagou = st_del in (200, 204) and resto == []
        registrar("auth_escreve_e_apaga_no_proprio_time",
                  criado is not None and apagou, f"status_insert={st}")
        st, dados = cliente.chamar(
            "POST", "/rest/v1/jogador",
            {"nome": "E2E OUTRO TIME NAO DEVE ENTRAR",
             "id_time": id_outro},
            token=token, prefer="return=representation")
        registrar("auth_nao_insere_em_outro_time", _barrado(st, dados),
                  f"status={st}")
        st, dados = cliente.chamar(
            "PATCH", f"/rest/v1/time?id_time=eq.{id_outro}",
            {"nome": "E2E OUTRO TIME NAO DEVE"}, token=token,
            prefer="return=representation")
        registrar("auth_nao_altera_outro_time", _barrado(st, dados),
                  f"status={st}")
        st, dados = cliente.chamar(
            "GET", f"/rest/v1/mensalidade?select=id_mensalidade"
                   f"&id_time=eq.{id_outro}&limit=1", token=token)
        registrar("auth_nao_le_financeiro_outro_time",
                  st in (401, 403) or dados == [], f"status={st}")
        # delete em outro time: pega jogador publico de QUALQUER time
        # que nao e o proprio (o outro time do E2E pode nao ter jogador
        # publico -- rodada real v1.114) e tenta apagar: barrar/vazio
        st_pub, pub = cliente.chamar(
            "GET", "/rest/v1/vw_estatisticas_jogadores"
                   "?select=id_jogador,id_time&limit=50")
        candidatos = [l for l in pub if l.get("id_time") != id_time] \
            if st_pub == 200 and isinstance(pub, list) else []
        id_jog_outro = candidatos[0].get("id_jogador") if candidatos else None
        if id_jog_outro is None:
            registrar("auth_nao_apaga_jogador_outro_time", False,
                      "sem jogador publico de outro time p/ provar")
        else:
            st, dados = cliente.chamar(
                "DELETE", f"/rest/v1/jogador?id_jogador=eq.{id_jog_outro}",
                token = token,
                prefer="return=representation")
            registrar("auth_nao_apaga_jogador_outro_time",
                      _barrado(st, dados), f"status={st}")
        # RPC transacional financeira no outro time: barrada e nada
        # gravado (jogador 0/inexistente + time alheio = sem permissao)
        st, dados = cliente.chamar(
            "POST", "/rest/v1/rpc/salvar_mensalidade_caixa",
            {"p_id_time": id_outro, "p_id_jogador": 0, "p_mes": 1,
             "p_ano": 2099, "p_status": "pago", "p_valor_esperado": 1,
             "p_valor_pago": 1, "p_data_pagamento": "2099-01-01",
             "p_observacoes": "E2E NAO DEVE GRAVAR",
             "p_nome_jogador": "E2E", "p_registrado_por": "e2e"},
            token = token,
            prefer="return=representation")
        registrar("auth_rpc_financeira_outro_time_barrada", st >= 400,
                  f"status={st}")
        # RPC de leitura: proprio time responde, outro time nao vaza
        st_prop, dados_prop = cliente.chamar(
            "POST", "/rest/v1/rpc/time_admin", {"p_id_time": id_time},
            token = token,
            prefer="return=representation")
        st_out, dados_out = cliente.chamar(
            "POST", "/rest/v1/rpc/time_admin", {"p_id_time": id_outro},
            token = token,
            prefer="return=representation")
        proprio_ok = st_prop == 200 and isinstance(dados_prop, dict) \
            and dados_prop.get("id_time") == id_time
        outro_negado = st_out >= 400 or not dados_out or (
            isinstance(dados_out, dict)
            and dados_out.get("id_time") != id_outro)
        registrar("auth_rpc_time_admin_proprio_e_outro_negado",
                  proprio_ok and outro_negado,
                  f"proprio={st_prop} outro={st_out}")
        # v1.116 (M1+B1): logado consulta o canal (200, canal ou
        # null) mas nao le avaliacao_resumo.
        st, dados = cliente.chamar(
            "POST", "/rest/v1/rpc/contato_canal_disponivel",
            {"p_id_time": id_outro}, token=token,
            prefer="return=representation")
        registrar("auth_canal_contato_responde",
                  st == 200 and dados in (None, "whatsapp", "email"),
                  f"status={st}")
        st, dados = cliente.chamar(
            "GET", "/rest/v1/avaliacao_resumo?select=*&limit=1",
            token=token)
        registrar("auth_avaliacao_resumo_recusada", st in (401, 403),
                  f"status={st}")
        # v1.127 (M6): privado/financeiro de outro time + escrita
        # transacional de partida em temporada alheia
        privados_ok = True
        detalhes = []
        for tabela in ("jogador_dados_privados", "mensalidade_time",
                       "movimento_caixa"):
            st, dados = cliente.chamar(
                "GET", f"/rest/v1/{tabela}?select=*"
                       f"&id_time=eq.{id_outro}&limit=1", token=token)
            ok = st in (401, 403) or dados == []
            privados_ok = privados_ok and ok
            detalhes.append(f"{tabela}={st}")
        registrar("auth_nao_le_privado_outro_time", privados_ok,
                  " ".join(detalhes))
        st_temp, temps = cliente.chamar(
            "GET", f"/rest/v1/temporada?select=id_temporada"
                   f"&id_time=eq.{id_outro}&limit=1", token=token)
        id_temp_outro = temps[0].get("id_temporada") if st_temp == 200 \
            and isinstance(temps, list) and temps else None
        if id_temp_outro is None:
            # temporada do outro time pode ser privada p/ logado:
            # temporada publica de qualquer outro time serve igual
            st_pub, pubs = cliente.chamar(
                "GET", "/rest/v1/vw_stats_temporada"
                       "?select=id_temporada,id_time"
                       f"&id_time=neq.{id_time}&limit=1")
            if st_pub == 200 and isinstance(pubs, list) and pubs:
                id_temp_outro = pubs[0].get("id_temporada")
        if id_temp_outro is None:
            registrar("auth_nao_insere_partida_outro_time", False,
                      "sem temporada do outro time p/ provar")
        else:
            st, dados = cliente.chamar(
                "POST", "/rest/v1/partida",
                {"id_temporada": id_temp_outro,
                 "data": "2099-01-01T12:00:00Z"},
                token=token, prefer="return=representation")
            registrar("auth_nao_insere_partida_outro_time",
                      _barrado(st, dados), f"status={st}")
        # v1.132 (cruzamento M4): SENTINELA semeada -- tabela privada
        # com linha de verdade no proprio time; anon nao le (antes
        # [] provava nada se a tabela estivesse vazia). Limpeza no
        # fim do bloco, mesmo se assert falhar no meio do caminho.
        id_sentinela = None
        try:
            cliente.chamar(
                "DELETE", f"/rest/v1/jogador?id_time=eq.{id_time}"
                          "&nome=eq.E2E%20SENTINELA%20APAGAR",
                token=token, prefer="return=representation")
            for tabela, filtro in (
                    ("movimento_caixa", "observacao=eq.sentinela%20e2e"),
                    ("mensalidade", "observacoes=eq.sentinela%20e2e")):
                cliente.chamar(
                    "DELETE", f"/rest/v1/{tabela}?id_time=eq.{id_time}"
                              f"&{filtro}",
                    token=token, prefer="return=representation")
            st, dados = cliente.chamar(
                "POST", "/rest/v1/jogador",
                {"nome": "E2E SENTINELA APAGAR", "id_time": id_time},
                token=token, prefer="return=representation")
            id_sentinela = dados[0].get("id_jogador") if st in (200, 201) \
                and isinstance(dados, list) and dados else None
            semeou = id_sentinela is not None
            status_semente = [f"jogador={st}"]
            if semeou:
                for tabela, corpo in (
                        ("jogador_dados_privados",
                         {"id_jogador": id_sentinela, "id_time": id_time,
                          "data_nascimento": "2000-01-01",
                          "observacoes": "sentinela e2e"}),
                        ("jogador_contato",
                         {"id_jogador": id_sentinela, "id_time": id_time,
                          "telefone": "00000000000",
                          "email": "sentinela@example.com"}),
                        ("mensalidade",
                         {"id_jogador": id_sentinela, "id_time": id_time,
                          "mes": 1, "ano": 2099, "status": "nao_pago",
                          "valor_esperado": 1,
                          "observacoes": "sentinela e2e"}),
                        ("movimento_caixa",
                         {"id_time": id_time, "natureza": "receita",
                          "valor": 1, "data_movimento": "2099-01-01",
                          "origem": "manual",
                          "observacao": "sentinela e2e"})):
                    st_ins, _ = cliente.chamar(
                        "POST", f"/rest/v1/{tabela}", corpo, token=token,
                        prefer="return=representation")
                    status_semente.append(f"{tabela}={st_ins}")
                    semeou = semeou and st_ins in (200, 201)
            # existe p/ o dono...
            existe = False
            if semeou:
                st, dados = cliente.chamar(
                    "GET", "/rest/v1/jogador_dados_privados"
                           f"?id_jogador=eq.{id_sentinela}&select=id_jogador",
                    token=token)
                existe = st == 200 and isinstance(dados, list) \
                    and len(dados) == 1
            # ...e invisivel p/ anon nas 4 tabelas privadas
            anon_fora = True
            for tabela in ("jogador_contato", "jogador_dados_privados",
                           "mensalidade", "movimento_caixa"):
                st, dados = cliente.chamar(
                    "GET", f"/rest/v1/{tabela}?select=*"
                           f"&id_time=eq.{id_time}&limit=5")
                anon_fora = anon_fora and (st in (401, 403)
                                           or dados == [])
            registrar("sentinela_privada_existe_e_anon_nao_le",
                      bool(semeou and existe and anon_fora),
                      f"semeou={semeou} existe={existe} anon_fora={anon_fora} "
                      + " ".join(status_semente))
            # guarda p/ demo conferir a mesma sentinela depois
            cfg["_id_sentinela"] = id_sentinela
        finally:
            pass  # limpeza apos demo (abaixo), sentinela precisa viver

        # v1.132 (M4): storage autenticado cruzado -- sobe no prefixo
        # proprio, nao sobe nem apaga no prefixo do outro time.
        png = bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000"
            "001f15c4890000000a49444154789c6360000000020001e221bc3300"
            "00000049454e44ae426082")
        cliente.chamar(
            "DELETE", "/storage/v1/object/escudos",
            {"prefixes": [f"{id_time}/e2e-sentinela.png"]}, token=token)
        st_prop, _ = cliente.chamar_bruto(
            "POST", f"/storage/v1/object/escudos/{id_time}/e2e-sentinela.png",
            png, token=token)
        st_out, _ = cliente.chamar_bruto(
            "POST", f"/storage/v1/object/escudos/{id_outro}/e2e-nao-deve.png",
            png, token=token)
        # A API de storage apaga por lista de prefixos no bucket; DELETE
        # direto no caminho do objeto responde 400 mesmo p/ o dono.
        st_del_out, apagados_out = cliente.chamar(
            "DELETE", "/storage/v1/object/escudos",
            {"prefixes": [f"{id_outro}/e2e-nao-deve.png"]}, token=token)
        st_del_prop, apagados_prop = cliente.chamar(
            "DELETE", "/storage/v1/object/escudos",
            {"prefixes": [f"{id_time}/e2e-sentinela.png"]}, token=token)
        apagou_proprio = st_del_prop in (200, 204) and isinstance(
            apagados_prop, list) and any(
                isinstance(item, dict)
                and item.get("name") == f"{id_time}/e2e-sentinela.png"
                for item in apagados_prop)
        nao_apagou_outro = st_del_out >= 400 or apagados_out == []
        registrar("auth_storage_proprio_ok_outro_barrado",
                  st_prop in (200, 201) and st_out >= 400
                  and nao_apagou_outro and apagou_proprio,
                  f"proprio={st_prop} outro={st_out} "
                  f"del_outro={st_del_out} del_proprio={st_del_prop}")

        # Edge contato-email: destino sem opt-in recusa sem enviar.
        # No dev a Edge pode recusar antes (500 envio_indisponivel sem
        # RESEND_API_KEY, rodada real v1.114): o que se prova aqui e
        # recusa sem envio (ok != true), nunca sucesso silencioso.
        st, dados = cliente.chamar(
            "POST", "/functions/v1/contato-email",
            {"id_time": id_outro,
             "mensagem": "E2E: contato sem opt-in nao deve enviar.",
             "idempotencia": "e2e-sem-optin-000000000001"},
            token = token,
            prefer="return=representation")
        erro_edge = dados.get("erro") if isinstance(dados, dict) else None
        registrar("auth_edge_contato_recusada_sem_enviar",
                  st >= 400 and erro_edge in (
                      "sem_optin", "sem_permissao", "envio_indisponivel",
                      "limite", "pedido_invalido"),
                  f"status={st} erro={erro_edge}")

    # --- demo: somente leitura --------------------------------------
    token_demo, _ = cliente.login(cfg["demo_email"], cfg["demo_password"])
    registrar("demo_login", token_demo is not None)
    if token_demo is None:
        for nome in ("demo_le_time_demo", "demo_nao_insere_jogador",
                     "demo_nao_altera_time", "demo_rpc_contato_recusada",
                     "demo_nao_le_privado_outro_time",
                     "demo_nao_le_sentinela"):
            registrar(nome, None, "login demo indisponivel")
    else:
        st, vinculos = cliente.chamar(
            "GET", "/rest/v1/usuario_time?select=id_time,role&limit=1",
            token=token_demo)
        id_demo = vinculos[0].get("id_time") if st == 200 \
            and isinstance(vinculos, list) and vinculos else None
        st, dados = cliente.chamar(
            "GET", f"/rest/v1/time?select=id_time,nome"
                   f"&id_time=eq.{id_demo}", token=token_demo)
        registrar("demo_le_time_demo",
                  id_demo is not None and st == 200
                  and isinstance(dados, list) and len(dados) == 1,
                  f"status={st}")
        st, dados = cliente.chamar(
            "POST", "/rest/v1/jogador",
            {"nome": "E2E DEMO NAO DEVE ENTRAR", "id_time": id_demo},
            token=token_demo, prefer="return=representation")
        registrar("demo_nao_insere_jogador", _barrado(st, dados),
                  f"status={st}")
        st, dados = cliente.chamar(
            "PATCH", f"/rest/v1/time?id_time=eq.{id_demo}",
            {"nome": "E2E DEMO NAO DEVE"}, token=token_demo,
            prefer="return=representation")
        registrar("demo_nao_altera_time", _barrado(st, dados),
                  f"status={st}")
        st, dados = cliente.chamar(
            "POST", "/rest/v1/rpc/definir_contato_admin",
            {"p_id_time": id_demo, "p_aceita": True, "p_canal": "email",
             "p_telefone": None}, token=token_demo)
        registrar("demo_rpc_contato_recusada", st >= 400, f"status={st}")
        st, dados = cliente.chamar(
            "GET", f"/rest/v1/jogador_dados_privados?select=*"
                   f"&id_time=eq.{id_outro}&limit=1", token=token_demo)
        registrar("demo_nao_le_privado_outro_time",
                  st in (401, 403) or dados == [], f"status={st}")
        # v1.132 (M4): demo (logado sem vinculo no time teste) nao le
        # a sentinela que existe de verdade
        id_sentinela = cfg.get("_id_sentinela")
        if id_sentinela is None:
            registrar("demo_nao_le_sentinela", False, "sem sentinela")
        else:
            st, dados = cliente.chamar(
                "GET", "/rest/v1/jogador_dados_privados"
                       f"?id_jogador=eq.{id_sentinela}&select=*",
                token=token_demo)
            registrar("demo_nao_le_sentinela",
                      st in (401, 403) or dados == [], f"status={st}")
    # limpeza da sentinela (filhos primeiro; jogador por ultimo)
    id_sentinela = cfg.pop("_id_sentinela", None)
    if id_sentinela is not None and 'token' in dir() and token:
        for tabela in ("jogador_dados_privados", "jogador_contato"):
            cliente.chamar(
                "DELETE", f"/rest/v1/{tabela}?id_jogador=eq.{id_sentinela}",
                token=token, prefer="return=representation")
        for tabela, filtro in (
                ("movimento_caixa", "observacao=eq.sentinela%20e2e"),
                ("mensalidade", "observacoes=eq.sentinela%20e2e")):
            cliente.chamar(
                "DELETE", f"/rest/v1/{tabela}?id_time=eq.{id_time}"
                          f"&{filtro}",
                token=token, prefer="return=representation")
        cliente.chamar(
            "DELETE", f"/rest/v1/jogador?id_jogador=eq.{id_sentinela}",
            token=token, prefer="return=representation")
    return resultados


def config_do_ambiente(env):
    cfg = {
        "url": env.get("E2E_SUPABASE_URL", ""),
        "anon": env.get("E2E_SUPABASE_ANON_KEY", ""),
        "email": env.get("E2E_EMAIL", ""),
        "password": env.get("E2E_PASSWORD", ""),
        "id_time": env.get("E2E_ID_TIME", ""),
        "id_time_outro": env.get("E2E_ID_TIME_OUTRO", ""),
        # Conta demo publica divulgada no login (nao e segredo).
        "demo_email": env.get("E2E_DEMO_EMAIL",
                              "vemtestar@nerddocampo.com.br"),
        "demo_password": env.get("E2E_DEMO_PASSWORD", "teste2026"),
        # A2: versao esperada do dev (padrao: package.json do commit)
        # e modo igual (trava) x minima (semanal, dev pode ir a frente).
        "versao_esperada": env.get("E2E_VERSAO_ESPERADA", "")
                           or _versao_do_commit(),
        "versao_modo": env.get("E2E_VERSAO_MODO", "igual"),
    }
    if cfg["versao_modo"] not in ("igual", "minima"):
        return None, "E2E_VERSAO_MODO deve ser igual ou minima"
    if not cfg["versao_esperada"]:
        return None, "versao esperada ilegivel (package.json/E2E_VERSAO_ESPERADA)"
    faltando = [k for k in ("url", "anon", "email", "password",
                            "id_time", "id_time_outro") if not cfg[k]]
    if faltando:
        return None, f"faltando configuracao E2E: {', '.join(faltando)}"
    if REF_PRODUCAO in cfg["url"]:
        return None, "RECUSADO: URL e do projeto de PRODUCAO; E2E so no dev"
    if not cfg["url"].startswith("https://") \
            or ".supabase.co" not in cfg["url"]:
        return None, "RECUSADO: E2E_SUPABASE_URL nao parece projeto Supabase"
    try:
        cfg["id_time"] = int(cfg["id_time"])
        cfg["id_time_outro"] = int(cfg["id_time_outro"])
    except ValueError:
        return None, "E2E_ID_TIME/E2E_ID_TIME_OUTRO devem ser inteiros"
    if cfg["id_time"] == cfg["id_time_outro"]:
        return None, "E2E_ID_TIME e E2E_ID_TIME_OUTRO devem diferir"
    return cfg, None


def main():
    cfg, erro = config_do_ambiente(os.environ)
    if erro:
        print(f"E2E RLS dev: {erro}")
        print("Ver cabecalho de scripts/e2e-rls-dev.py (variaveis E2E_*).")
        return 2
    resultados = rodar(Cliente(cfg["url"], cfg["anon"]), cfg)
    for nome, ok, detalhe in resultados:
        rotulo = "PASS" if ok else ("SKIP" if ok is None else "FAIL")
        print(f"{rotulo} {nome}" + (f" ({detalhe})" if detalhe else ""))
    print(resumo(resultados))
    return codigo_saida(resultados)


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Testes do contrato de resposta (v1.121): fixture boa passa,
chave renomeada/removida/adicionada, tipo trocado e lista vazia
reprovam. Roda no CI de push junto dos outros scripts python."""
import copy
import importlib.util
import json
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    "validar_resposta", os.path.join(AQUI, "validar-resposta.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

with open(os.path.join(AQUI, "contrato-resposta.json"), encoding="utf-8") as f:
    CONTRATO = json.load(f)

# Fixture minima que satisfaz o contrato (espelho do que o ensaio
# gera; o ensaio de verdade valida a resposta do banco).
JOGADOR = {"id_jogador": 1, "nome": "Um", "apelido": None, "camisa": "1"}
CONF = {"id_jogador": 1, "nome_convidado": None, "status": "vou",
        "observacao": None}
DADOS = {
    "tipo": "partida", "id_ref": 1, "id_time": 1,
    "expira_em": "2026-12-30T00:00:00+00:00", "expirado": False,
    "info": {"titulo": "Partida", "quando": None, "local": None,
             "descricao": None, "nome_time": "Time"},
    "jogadores": [JOGADOR], "confirmacoes": [],
}
RESULTADO = [{"id_jogador": 2, "nome": "Dois", "apelido": "Dois",
              "camisa": "2", "foto_url": None, "votos": 1}]
BOA = {
    "confirmacao_dados": copy.deepcopy(DADOS),
    "confirmacao_dados_depois": {**copy.deepcopy(DADOS),
                                 "confirmacoes": [CONF]},
    "confirmacao_responder": {"ok": True},
    "confirmacao_erro": {"erro": "link_invalido"},
    "craque_dados": {
        "tipo": "partida",
        "jogo": {"tipo": "partida", "data": None, "titulo": "Partida"},
        "estado": "aberta", "id_craque": None,
        "elegiveis": [{**JOGADOR, "foto_url": None}],
    },
    "craque_votar": {"ok": True},
    "craque_apurar": {"resultado": copy.deepcopy(RESULTADO)},
    "craque_apurar_ref": {"resultado": copy.deepcopy(RESULTADO)},
    "link_confirmacao_resumo": {
        "links": [{"id_link": 1, "expira_em": "2026-12-30T00:00:00+00:00",
               "criado_em": "2026-12-29T00:00:00+00:00"}],
        "respostas": [{"id_confirmacao": 1, "id_link": 1,
                       "id_jogador": 1, "nome_convidado": None,
                       "status": "vou", "observacao": None,
                       "respondido_em": "2026-12-29T01:00:00+00:00"}],
    },
    "links_confirmacao_eventos": [{"id_link": 1, "id_ref": 1}],
    "super_times_ids": [1, 2],
}

falhas = []

# v1.124 (M2): chaves novas do contrato ganham fixture sintetica
# a partir da propria spec (a de verdade vem do ensaio SQL).
def sintetizar(spec):
    if isinstance(spec, dict) and spec.get("tipo") in (
            "texto", "numero", "booleano"):
        if spec.get("enum"):
            return spec["enum"][0]
        if spec["tipo"] == "numero":
            return spec.get("min", 1)
        if spec["tipo"] == "booleano":
            return True
        return {"data": "2026-01-01",
                "datahora": "2026-01-01T00:00:00+00:00",
                "uuid": "00000000-0000-4000-8000-000000000001",
                "email": "fixture@exemplo.invalid"}.get(
                    spec.get("formato"), "x")
    if isinstance(spec, (str, list)):
        t = spec[0] if isinstance(spec, list) else spec
        return {"texto": "x", "numero": 1, "booleano": True, "nulo": None}[t]
    if spec.get("tipo") == "objeto":
        return {k: sintetizar(v) for k, v in spec["chaves"].items()}
    return [sintetizar(spec["item"])]


for chave, spec in CONTRATO.items():
    if not chave.startswith("_") and chave not in BOA:
        BOA[chave] = sintetizar(spec)


def caso(nome, fixture, deve_passar):
    erros = mod.validar(fixture, CONTRATO)
    ok = (not erros) if deve_passar else bool(erros)
    print(("PASS" if ok else "FAIL"), nome,
          "" if ok else f"erros={erros}")
    if not ok:
        falhas.append(nome)


caso("fixture boa passa", copy.deepcopy(BOA), True)

f = copy.deepcopy(BOA)
f["confirmacao_dados"]["jogadorez"] = f["confirmacao_dados"].pop("jogadores")
caso("chave renomeada reprova", f, False)

f = copy.deepcopy(BOA)
del f["craque_dados"]["elegiveis"]
caso("chave removida reprova", f, False)

f = copy.deepcopy(BOA)
f["craque_votar"]["extra"] = 1
caso("chave nova nao declarada reprova", f, False)

f = copy.deepcopy(BOA)
f["confirmacao_dados"]["expirado"] = "false"
caso("tipo trocado reprova", f, False)

f = copy.deepcopy(BOA)
f["craque_apurar"]["resultado"] = []
caso("lista vazia sem provar item reprova", f, False)

f = copy.deepcopy(BOA)
f["craque_dados"]["elegiveis"][0]["foto_url"] = 42
caso("tipo aninhado trocado reprova", f, False)

f = copy.deepcopy(BOA)
del f["super_times_ids"]
caso("RPC ausente na fixture reprova", f, False)

f = copy.deepcopy(BOA)
f["super_times_ids"] = ["1"]
caso("item de lista com tipo errado reprova", f, False)

caso("fixture completa (29 chaves) passa", copy.deepcopy(BOA), True)

f = copy.deepcopy(BOA)
f["times_super_resumo"][0]["telefone"] = 11999990000
caso("tipo trocado em RPC nova reprova", f, False)

# v1.127 (M4 semantico): enum/nulo apertado/formato/faixa/Edge
f = copy.deepcopy(BOA)
f["craque_dados"]["estado"] = "talvez"
caso("enum fora do dominio reprova", f, False)
f = copy.deepcopy(BOA)
f["craque_apurar"]["resultado"][0]["id_jogador"] = None
caso("nulo em id provado reprova", f, False)
f = copy.deepcopy(BOA)
f["confirmacao_dados"]["expira_em"] = "amanha"
caso("datahora malformada reprova", f, False)
f = copy.deepcopy(BOA)
f["craque_apurar"]["resultado"][0]["votos"] = -1
caso("contagem negativa reprova", f, False)
f = copy.deepcopy(BOA)
f["aniversariantes_time"][0]["mes"] = 13
caso("mes fora da faixa reprova", f, False)
erros_edge = mod.validar_edge()
print(("PASS" if not erros_edge else "FAIL"),
      "contrato Edge (chaves na fonte)", erros_edge or "")
if erros_edge:
    falhas.append("edge")

# v1.124 (M2): mocks do E2E contra o contrato
with open(os.path.join(AQUI, "..", "e2e", "mocks-rpc.json"),
          encoding="utf-8") as fh:
    MOCKS = json.load(fh)
erros = mod.validar_mocks(MOCKS, CONTRATO)
ok = not erros
print(("PASS" if ok else "FAIL"), "mocks E2E batem com o contrato",
      "" if ok else f"erros={erros}")
if not ok:
    falhas.append("mocks")
m = copy.deepcopy(MOCKS)
m["craque_dados"]["elegiveis"][0]["camisa"] = 10
ok = bool(mod.validar_mocks(m, CONTRATO))
print(("PASS" if ok else "FAIL"), "mock camisa numero reprova")
if not ok:
    falhas.append("mock camisa")
m = copy.deepcopy(MOCKS)
m["confirmacao_dados"]["jogadores"][0]["data_fim"] = None
ok = bool(mod.validar_mocks(m, CONTRATO))
print(("PASS" if ok else "FAIL"), "mock chave inventada reprova")
if not ok:
    falhas.append("mock chave")

# v1.124 (M2): inventario -- toda RPC chamada pela tela esta no
# contrato (ou variante dele) ou declarada fora com motivo. RPC
# nova consumida sem contrato reprova aqui, nao volta a 8/43.
import glob
import re
chamadas = set()
for caminho in glob.glob(os.path.join(AQUI, "..", "src", "**", "*.jsx"),
                         recursive=True) + \
        glob.glob(os.path.join(AQUI, "..", "src", "**", "*.js"),
                  recursive=True):
    if ".test." in caminho:
        continue
    fonte = open(caminho, encoding="utf-8").read()
    chamadas |= set(re.findall(r'rpc/([a-z_0-9]+)["\'`]', fonte))
    chamadas |= set(re.findall(
        r'(?:rpcTransacional|sbRpc|rpc)\(\s*["\']([a-z_0-9]+)["\']', fonte))
# startsWith("rpc/marcar_atividade") e prefixo, nao chamada
chamadas.discard("marcar_atividade")
VARIANTES = {
    "confirmacao_dados": {"confirmacao_dados", "confirmacao_dados_depois",
                          "confirmacao_erro"},
    "craque_apurar_ref": {"craque_apurar_ref", "craque_apurar"},
    "salvar_encontro_transacional": {"salvar_encontro_cabecalho",
                                     "salvar_encontro_trazer",
                                     "salvar_encontro_conferencia"},
}
cobertas = {k for k in CONTRATO if not k.startswith("_")}
for rpc, variantes in VARIANTES.items():
    if variantes <= cobertas:
        cobertas.add(rpc)
fora = set(CONTRATO["_fora_do_contrato"]["rpcs"])
sem = sorted(chamadas - cobertas - fora)
ok = not sem and len(chamadas) >= 42
print(("PASS" if ok else "FAIL"),
      f"inventario RPC da tela ({len(chamadas)} chamadas, "
      f"{len(chamadas & cobertas)} no contrato, {len(fora)} fora declarado)",
      "" if ok else f"sem contrato nem declaracao: {sem}")
if not ok:
    falhas.append("inventario")
ok = fora <= chamadas and not (fora & cobertas)
print(("PASS" if ok else "FAIL"), "fora declarado so RPC real e nao coberta")
if not ok:
    falhas.append("fora")

# v1.132 (M2): contrato completo, data real, ordem e max
casos_v1132 = [
    ("contrato sem folha legada nem lista sem max",
     mod.conferir_contrato_completo(CONTRATO) == []),
    ("folha legada reprova no contrato",
     mod.conferir_contrato_completo({"x": "texto"}) != []),
    ("data 2026-99-99 reprova (calendario real)",
     any("data real" in e for e in mod.validar(
         {**BOA, "link_confirmacao_resumo": {
             **BOA["link_confirmacao_resumo"],
             "links": [{"id_link": 1, "expira_em": "2026-99-99T00:00:00+00:00",
                        "criado_em": "2026-12-29T00:00:00+00:00"}]}},
         CONTRATO))),
    ("lista fora de ordem reprova (votos desc)",
     any("fora de ordem" in e for e in mod.validar(
         {**BOA, "craque_apurar": {"resultado": [
             {**RESULTADO[0], "votos": 1},
             {**RESULTADO[0], "id_jogador": 3, "votos": 5}]}},
         CONTRATO))),
    ("lista acima do max reprova",
     any("maximo" in e for e in mod.validar(
         {**BOA, "links_confirmacao_eventos": [
             {"id_link": i, "id_ref": 1} for i in range(501)]},
         CONTRATO))),
]
for nome, ok in casos_v1132:
    print(("PASS" if ok else "FAIL"), nome)
    if not ok:
        falhas.append(nome)

total = 15 + 7 + len(casos_v1132)
print(f"{total - len(falhas)}/{total} casos ok")
sys.exit(1 if falhas else 0)

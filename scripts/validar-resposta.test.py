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
        "links": [{"id_link": 1, "expira_em": "x", "criado_em": "y"}],
        "respostas": [{"id_confirmacao": 1, "id_link": 1,
                       "id_jogador": 1, "nome_convidado": None,
                       "status": "vou", "observacao": None,
                       "respondido_em": "z"}],
    },
    "links_confirmacao_eventos": [{"id_link": 1, "id_ref": 1}],
    "super_times_ids": [1, 2],
}

falhas = []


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

print(f"{9 - len(falhas)}/9 casos ok")
sys.exit(1 if falhas else 0)

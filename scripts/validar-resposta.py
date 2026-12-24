#!/usr/bin/env python3
"""v1.121 contrato de RESPOSTA (auditoria v1.118 cruzamento M1).

Valida a fixture gerada no Postgres efemero do ensaio
(scripts/fixture-resposta.sql.txt, chamada por ensaiar-sql.sh)
contra scripts/contrato-resposta.json: o formato que o front
consome das RPCs de link/Super. Chave renomeada, removida ou
adicionada, tipo trocado e lista vazia onde a fixture prova item
quebram o CI -- antes retorno de RPC so existia nos mocks do Jest
e renomear chave no delta passava verde quebrando a tela.

Uso: python3 scripts/validar-resposta.py <fixture.json>
Testes: scripts/validar-resposta.test.py (rodam no CI de push).
"""
import json
import os
import sys

CONTRATO = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "contrato-resposta.json")


def tipo_de(valor):
    if valor is None:
        return "nulo"
    if isinstance(valor, bool):
        return "booleano"
    if isinstance(valor, (int, float)):
        return "numero"
    if isinstance(valor, str):
        return "texto"
    if isinstance(valor, list):
        return "lista"
    if isinstance(valor, dict):
        return "objeto"
    return type(valor).__name__


def conferir(valor, spec, caminho, erros, exigir_min=True):
    """spec: 'texto' | ['texto','nulo'] | {tipo: objeto|lista, ...}"""
    if isinstance(spec, (str, list)):
        aceitos = [spec] if isinstance(spec, str) else spec
        if tipo_de(valor) not in aceitos:
            erros.append(
                f"{caminho}: tipo {tipo_de(valor)} fora de {aceitos}")
        return
    if spec.get("tipo") == "objeto":
        if not isinstance(valor, dict):
            erros.append(f"{caminho}: esperado objeto, veio {tipo_de(valor)}")
            return
        esperadas = set(spec["chaves"])
        reais = set(valor)
        for chave in sorted(esperadas - reais):
            erros.append(f"{caminho}.{chave}: chave ausente na resposta")
        for chave in sorted(reais - esperadas):
            erros.append(
                f"{caminho}.{chave}: chave nova nao declarada no contrato")
        for chave in sorted(esperadas & reais):
            conferir(valor[chave], spec["chaves"][chave],
                     f"{caminho}.{chave}", erros, exigir_min)
        return
    if spec.get("tipo") == "lista":
        if not isinstance(valor, list):
            erros.append(f"{caminho}: esperado lista, veio {tipo_de(valor)}")
            return
        minimo = spec.get("min", 0) if exigir_min else 0
        if len(valor) < minimo:
            erros.append(
                f"{caminho}: {len(valor)} itens, esperado >= {minimo} "
                "(fixture nao provou o formato do item)")
        for i, item in enumerate(valor):
            conferir(item, spec["item"], f"{caminho}[{i}]", erros, exigir_min)
        return
    erros.append(f"{caminho}: spec desconhecida {spec!r}")


def validar(fixture, contrato):
    erros = []
    if not isinstance(fixture, dict):
        return ["fixture nao e objeto JSON"]
    esperadas = {k for k in contrato if not k.startswith("_")}
    for chave in sorted(esperadas - set(fixture)):
        erros.append(f"{chave}: RPC ausente na fixture")
    for chave in sorted(set(fixture) - esperadas):
        erros.append(f"{chave}: fixture sem contrato declarado")
    for chave in sorted(esperadas & set(fixture)):
        conferir(fixture[chave], contrato[chave], chave, erros)
    return erros


def validar_mocks(mocks, contrato):
    """v1.124 (M2): mocks do E2E (e2e/mocks-rpc.json) contra o mesmo
    contrato -- mock inventado (camisa numero, chave a mais/menos)
    reprova. Lista vazia vale no mock (min e da fixture do banco)."""
    erros = []
    if not isinstance(mocks, dict):
        return ["mocks nao e objeto JSON"]
    for chave in sorted(mocks):
        if chave not in contrato or chave.startswith("_"):
            erros.append(f"{chave}: mock de RPC sem contrato declarado")
        else:
            conferir(mocks[chave], contrato[chave], chave, erros,
                     exigir_min=False)
    return erros


def main(argv):
    mocks = len(argv) == 3 and argv[1] == "--mocks"
    if len(argv) != 2 and not mocks:
        print("uso: validar-resposta.py [--mocks] <arquivo.json>")
        return 2
    with open(argv[2] if mocks else argv[1], encoding="utf-8") as f:
        fixture = json.load(f)
    with open(CONTRATO, encoding="utf-8") as f:
        contrato = json.load(f)
    erros = validar_mocks(fixture, contrato) if mocks else validar(fixture, contrato)
    if erros:
        print("CONTRATO DE RESPOSTA QUEBRADO:")
        for erro in erros:
            print(" -", erro)
        return 1
    if mocks:
        print(f"mocks E2E ok ({len(fixture)} RPCs: {', '.join(sorted(fixture))})")
        return 0
    rpcs = [k for k in contrato if not k.startswith("_")]
    print(f"contrato de resposta ok ({len(rpcs)} RPCs: {', '.join(rpcs)})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

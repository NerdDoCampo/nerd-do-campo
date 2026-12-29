#!/usr/bin/env python3
"""v1.132 (auditoria v1.129 cruzamento M5): politica de dependencias
com prazo. Le a saida JSON do `npm audit` (stdin ou arquivo) e a
allowlist scripts/audit-allowlist.json:

- critical: reprova sempre (como antes).
- high: so passa se estiver na allowlist com motivo e validade
  futura (maximo 90 dias da emissao declarada); vencida reprova --
  high em transitiva nao fica indefinidamente como aviso.
- entrada da allowlist sem high correspondente: aviso (limpar),
  nao reprova (o pacote pode ter sido atualizado).

Uso: npm audit --json | python3 scripts/validar-audit.py
     python3 scripts/validar-audit.py audit.json
Testes: scripts/validar-audit.test.py
"""
import datetime
import json
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))


def avaliar(audit, allowlist, hoje=None):
    hoje = hoje or datetime.date.today()
    erros, avisos = [], []
    vulns = audit.get("vulnerabilities") or {}
    permitidos = {p["pacote"]: p for p in allowlist.get("permitidos", [])}
    for pacote, info in sorted(vulns.items()):
        severidade = info.get("severity")
        if severidade == "critical":
            erros.append(f"{pacote}: critical bloqueia (sem allowlist)")
        elif severidade == "high":
            entrada = permitidos.get(pacote)
            if not entrada:
                erros.append(
                    f"{pacote}: high fora da allowlist "
                    "(corrigir ou declarar com motivo+validade)")
                continue
            try:
                validade = datetime.date.fromisoformat(entrada["validade"])
                emissao = datetime.date.fromisoformat(entrada["emissao"])
            except (KeyError, ValueError):
                erros.append(f"{pacote}: allowlist sem emissao/validade "
                             "ISO valida")
                continue
            if not entrada.get("motivo"):
                erros.append(f"{pacote}: allowlist sem motivo")
            if (validade - emissao).days > 90:
                erros.append(f"{pacote}: validade >90 dias da emissao "
                             "(prazo maximo da politica)")
            if validade < hoje:
                erros.append(f"{pacote}: allowlist vencida em "
                             f"{entrada['validade']} (reler o advisory)")
    for pacote in sorted(set(permitidos) - set(vulns)):
        avisos.append(f"{pacote}: na allowlist sem high atual (limpar)")
    return erros, avisos


def main(argv):
    bruto = open(argv[1], encoding="utf-8").read() if len(argv) > 1 \
        else sys.stdin.read()
    try:
        audit = json.loads(bruto)
    except ValueError:
        print("validar-audit: saida do npm audit nao e JSON "
              "(registry fora do ar?) -- fail-closed")
        return 1
    if "vulnerabilities" not in audit:
        print("validar-audit: JSON sem 'vulnerabilities' "
              "(npm audit falhou?) -- fail-closed")
        return 1
    with open(os.path.join(AQUI, "audit-allowlist.json"),
              encoding="utf-8") as f:
        allowlist = json.load(f)
    erros, avisos = avaliar(audit, allowlist)
    for aviso in avisos:
        print("AVISO:", aviso)
    if erros:
        print("AUDIT REPROVADO:")
        for erro in erros:
            print(" -", erro)
        return 1
    meta = (audit.get("metadata") or {}).get("vulnerabilities") or {}
    print(f"audit ok (high dentro da allowlist valida): {meta}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

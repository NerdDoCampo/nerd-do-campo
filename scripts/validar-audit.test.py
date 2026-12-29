#!/usr/bin/env python3
"""Testes da politica de audit com prazo (v1.132 M5), sem rede."""
import datetime
import importlib.util
import os
import unittest

spec = importlib.util.spec_from_file_location(
    "validar_audit", os.path.join(os.path.dirname(
        os.path.abspath(__file__)), "validar-audit.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
HOJE = datetime.date(2026, 12, 29)


def audit(**vulns):
    return {"vulnerabilities": {
        k: {"severity": v} for k, v in vulns.items()}}


class AuditTest(unittest.TestCase):
    def test_sem_high_passa(self):
        erros, _ = mod.avaliar(audit(foo="moderate"), {"permitidos": []},
                               HOJE)
        self.assertEqual(erros, [])

    def test_critical_bloqueia_mesmo_na_allowlist(self):
        allow = {"permitidos": [{"pacote": "foo", "motivo": "x",
                                 "emissao": "2026-12-01",
                                 "validade": "2027-02-01"}]}
        erros, _ = mod.avaliar(audit(foo="critical"), allow, HOJE)
        self.assertEqual(len(erros), 1)

    def test_high_fora_da_allowlist_reprova(self):
        erros, _ = mod.avaliar(audit(foo="high"), {"permitidos": []},
                               HOJE)
        self.assertEqual(len(erros), 1)

    def test_high_na_allowlist_valida_passa(self):
        allow = {"permitidos": [{"pacote": "foo", "motivo": "transitiva CRA",
                                 "emissao": "2026-12-01",
                                 "validade": "2027-02-15"}]}
        erros, _ = mod.avaliar(audit(foo="high"), allow, HOJE)
        self.assertEqual(erros, [])

    def test_allowlist_vencida_reprova(self):
        allow = {"permitidos": [{"pacote": "foo", "motivo": "x",
                                 "emissao": "2026-09-01",
                                 "validade": "2026-11-30"}]}
        erros, _ = mod.avaliar(audit(foo="high"), allow, HOJE)
        self.assertTrue(any("vencida" in e for e in erros))

    def test_validade_acima_de_90_dias_reprova(self):
        allow = {"permitidos": [{"pacote": "foo", "motivo": "x",
                                 "emissao": "2026-12-01",
                                 "validade": "2027-12-01"}]}
        erros, _ = mod.avaliar(audit(foo="high"), allow, HOJE)
        self.assertTrue(any("90 dias" in e for e in erros))


if __name__ == "__main__":
    unittest.main(verbosity=1)

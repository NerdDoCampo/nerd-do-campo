/**
 * v1.110 medios da auditoria v1.108 (banco M1 + cruzamento M1):
 * travas de processo -- conferencia banco vivo completa, E2E real de
 * RLS manual no dev (fora do push) e logica dos dois scripts no CI.
 * O comportamento de verdade e provado pelos scripts Python
 * (conferir-banco-vivo.test.py / e2e-rls-dev.test.py no CI e a
 * rodada real contra o dev); aqui fica a trava de que nada disso
 * some em silencio numa versao futura.
 */
import fs from "fs";
import path from "path";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("v1.110 conferencia completa + E2E real", () => {
  test("conferencia cobre grants de coluna, buckets, default ACL, Auth e Edge", () => {
    const script = ler("scripts/conferir-banco-vivo.py");
    for (const trecho of ["grants_coluna", "attacl", "storage.buckets",
      "pg_default_acl", "event_triggers", "extensoes", "realtime",
      "auth_config", "edge_functions", "acl_nula",
      "extrair_fontes_edge", "repo_divergencia_conhecida"]) {
      expect(script).toContain(trecho);
    }
    // Cast fora de literal nao e mais mascarado.
    expect(script).not.toContain('re.sub(r"::(integer|bigint|text|boolean)');
    const base = JSON.parse(ler("docs/banco/conteudo-conhecido.json"));
    for (const cat of ["grants_coluna", "buckets", "default_acl",
      "auth_config", "edge_functions"]) {
      expect(Object.keys(base.objetos[cat] || {}).length)
        .toBeGreaterThan(0);
    }
    expect(Object.keys(base.objetos.grants_coluna).length)
      .toBeGreaterThanOrEqual(143);
  });

  test("E2E real e manual no dev, recusa producao e logica roda no CI", () => {
    const e2e = ler("scripts/e2e-rls-dev.py");
    expect(e2e).toContain("REF_PRODUCAO");
    expect(e2e).toContain("anon_nao_insere_jogador");
    expect(e2e).toContain("auth_nao_insere_em_outro_time");
    expect(e2e).toContain("demo_nao_insere_jogador");
    const workflow = ler(".github/workflows/e2e-dev.yml");
    expect(workflow).toContain("workflow_dispatch");
    expect(workflow).not.toContain("push:");
    expect(workflow).toContain("secrets.E2E_SUPABASE_URL");
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toContain("python3 scripts/e2e-rls-dev.test.py");
    expect(ci).toContain("python3 scripts/conferir-banco-vivo.test.py");
  });
});

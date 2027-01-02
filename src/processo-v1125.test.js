/**
 * v1.125 (auditoria rigorosa v1.124, 1a de 3, barata processo+abuso):
 * A1 travas/testes do helper de push, A2 versao_banco do dev na
 * trava E2E, banco M1/B1/B3/B5/B7/B8, cruzamento B1/B2/B7,
 * telas M5/M8. Fonte (a prova executada mora nos testes de script,
 * no ensaio SQL do CI e nos negativos no dev).
 */
import fs from "fs";
import path from "path";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("v1.125 A1/A2 processo", () => {
  test("teste dos helpers no repo e no CI (recusas sem empurrar)", () => {
    const teste = ler("scripts/push-helpers.test.py");
    expect(teste).toContain("test_branch_errada_recusa_antes_da_api");
    expect(teste).toContain("test_arvore_suja_recusa");
    expect(teste).toContain("test_untracked_recusa_mas_ignorado_nao");
    expect(teste).toContain("test_base_incoerente_recusa");
    expect(teste).toContain("test_dry_run_limpo_passa_sem_empurrar");
    expect(ler(".github/workflows/ci.yml"))
      .toContain("python3 scripts/push-helpers.test.py");
  });
  test("E2E RLS confere versao_banco do dev == commit (igual na trava)", () => {
    const e2e = ler("scripts/e2e-rls-dev.py");
    expect(e2e).toContain("dev_versao_banco_igual_ao_commit");
    expect(e2e).toContain("config_sistema");
    expect(ler(".github/workflows/ci.yml")).toContain("E2E_VERSAO_MODO: igual");
    expect(ler(".github/workflows/e2e-dev.yml"))
      .toContain("E2E_VERSAO_MODO: minima");
  });
  test("cruzamento B1 pisos do ensaio = real, B7 validar-versao completo", () => {
    const ensaio = ler("scripts/ensaiar-sql.sh");
    expect(ensaio).toContain("n < 47");
    expect(ensaio).toContain("n < 154");
    expect(ensaio).toContain("n < 105"); // v1.126: +cota_storage_bytes
    expect(ensaio).toContain("n < 27");
    expect(ensaio).toContain("n < 77");
    expect(ensaio).toContain("is distinct from '1.133.0'");
    const validar = ler("scripts/validar-versao.mjs");
    expect(validar).toContain("scripts/ensaiar-sql.sh");
    expect(validar).toContain("__ultimo_delta__");
    expect(validar).toContain("package-lock.json");
  });
  test("cruzamento B2 vigia sonda 5 Edge e carimbo igual ao servido", () => {
    const vigia = ler("scripts/conferir-deploy.mjs");
    for (const edge of ["criar-time-self", "criar-usuario-time",
                        "notificar-solicitacao", "manual-super",
                        "contato-email"]) {
      expect(vigia).toContain(`"${edge}"`);
    }
    expect(vigia).toContain("String(versaoBanco) !== servida");
    expect(vigia).toContain("promocao parcial");
  });
});

describe("v1.125 banco M1/B1/B3/B5/B7/B8 (delta)", () => {
  const delta = ler("docs/banco/v1125-barata.sql.txt");
  test("carimbo + cadeia", () => {
    expect(delta).toContain("'versao_banco', '1.125.0'");
    expect(ler("docs/banco/cadeia.json")).toContain('"v1125-barata.sql.txt"');
  });
  test("M1/B5 criado_em do servidor com lock", () => {
    expect(delta).toContain("new.criado_em := now()");
    expect(delta).toContain("pg_advisory_xact_lock(hashtext('log_erro_freio'))");
    expect(delta).toContain("interval '5 minutes'");
    expect(delta).toContain("hashtext('avaliacao:'");
  });
  test("B1 redacao token_hash/contato, B3 unique+lock+votado ativo", () => {
    expect(delta).toContain("- 'token_hash'");
    expect(delta).toContain("- 'aceita_contato' - 'canal_contato'");
    expect(delta).toContain("create unique index if not exists link_craque_tipo_id_ref_key");
    expect(delta).toContain("from link_craque where id_link = v_link.id_link for update");
    expect(delta).toContain("coalesce(p_id_votado, 0) <= 0");
  });
  test("B7 fallback atomico so service_role", () => {
    expect(delta).toContain("registrar_solicitacao_fallback");
    expect(delta).toContain("pg_advisory_xact_lock(hashtext('solicitacao_fallback'))");
    expect(delta).toContain("grant execute on function public.registrar_solicitacao_fallback(jsonb)");
  });
  test("B8 mensagens genericas sem sqlerrm/id_time", () => {
    expect(delta).toContain("raise exception 'registro_de_outro_time'");
    expect(delta).not.toContain("aponta para time %");
    expect(delta).not.toContain("sqlerrm using");
    expect(delta).toContain("when '22P02' then 'valor invalido'");
    expect(delta).toContain("when invalid_text_representation");
  });
  test("Edge B7: nomeSeguro, chave na chamada, timeout, fallback RPC", () => {
    const notificar = ler("supabase/functions/notificar-solicitacao/index.ts");
    expect(notificar).toContain("export const nomeSeguro");
    expect(notificar).toContain('const resendApiKey = Deno.env.get("RESEND_API_KEY")');
    expect(notificar).toContain("fetchComTimeout");
    expect(notificar).not.toContain('const RESEND_API_KEY = Deno.env.get');
    const self = ler("supabase/functions/criar-time-self/index.ts");
    expect(self).toContain('.rpc("registrar_solicitacao_fallback"');
    expect(self).toContain("errHistorico");
  });
});

describe("v1.125 telas M5/M8", () => {
  test("M5 trocar imagem com data-guarda", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).toContain(
      '<button data-guarda="imagem" onClick={() => { if (!uploading) inputRef.current?.click(); }}');
  });
  test("M8 limpar filtros limpa UF/cidade/raio tambem", () => {
    const app = ler("src/App.jsx");
    expect(app).toContain(
      'setDataRef(""); setUfRef(""); setCidadeRef(""); setRaioRef("");');
  });
});

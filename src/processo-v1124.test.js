/**
 * v1.124 (auditoria v1.121, 3a de 3, processo cruzamento):
 * M2 contrato de resposta estendido + mocks validados,
 * M4 E2E mobile/console, M5 ensaio SQL cadeia inteira com
 * dado sujo. Fonte (a prova executada mora no CI: ensaio SQL,
 * validar-resposta e Playwright desktop+mobile).
 */
import fs from "fs";
import path from "path";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("v1.124 M5 ensaio cadeia inteira com dado sujo", () => {
  test("delta craque outro time + carimbo 1.124.0 na cadeia", () => {
    const delta = ler("docs/banco/v1124-processo.sql.txt");
    expect(delta).toContain("'versao_banco', '1.124.0'");
    expect(delta).toContain("update public.partida p set id_craque = null");
    expect(delta).toContain("update public.encontro e set id_craque = null");
    expect(ler("docs/banco/cadeia.json")).toContain('"v1124-processo.sql.txt"');
    expect(ler("scripts/ensaiar-sql.sh")).toContain("is distinct from '1.124.0'");
  });
  test("ensaio semeia dado sujo e reaplica todos os deltas", () => {
    const ensaio = ler("scripts/ensaiar-sql.sh");
    expect(ensaio).toContain("ensaio-dado-sujo.sql.txt");
    expect(ensaio).toContain("reaplicando a cadeia inteira");
    expect(ensaio).toContain("ck_temporada_datas validou com temporada invertida");
    const sujo = ler("scripts/ensaio-dado-sujo.sql.txt");
    expect(sujo).toContain("Temporada invertida");
    expect(sujo).toContain("date '2026-12-31', date '2026-01-01'");
  });
  test("guardas de reaplicacao nos deltas antigos", () => {
    expect(ler("docs/banco/v186-leitura-modulo.sql.txt"))
      .toContain("column_name='token'");
    expect(ler("docs/banco/v187-porta-entrada.sql.txt"))
      .toContain('"Bearer ?[^"]*"');
  });
});

describe("v1.124 M2 contrato estendido + mocks", () => {
  test("contrato cobre leituras Super/admin e declara fora", () => {
    const contrato = JSON.parse(ler("scripts/contrato-resposta.json"));
    for (const rpc of ["times_super_resumo", "listar_usuarios_time",
      "totais_mensalidade_sistema", "avaliacoes_super",
      "aniversariantes_time", "time_admin", "temporadas_admin",
      "contato_admin_time", "salvar_encontro_trazer",
      "salvar_encontro_conferencia", "encerrar_evento"]) {
      expect(contrato[rpc]).toBeTruthy();
    }
    expect(contrato._fora_do_contrato.rpcs).toContain("salvar_partida_gols");
    const fixture = ler("scripts/fixture-resposta.sql.txt");
    expect(fixture).toContain("public.times_super_resumo()");
    expect(fixture).toContain("public.contato_admin_time(990122)");
  });
  test("mocks E2E no formato real (camisa texto, ok true)", () => {
    const mocks = JSON.parse(ler("e2e/mocks-rpc.json"));
    expect(mocks.craque_dados.elegiveis[0].camisa).toBe("10");
    expect(mocks.confirmacao_responder).toEqual({ ok: true });
    expect(mocks.craque_votar).toEqual({ ok: true });
    expect(mocks.confirmacao_dados.jogadores[0]).not.toHaveProperty("data_fim");
    expect(ler("e2e/smoke.spec.js")).toContain("mocks-rpc.json");
  });
});

describe("v1.124 M4 E2E mobile/console", () => {
  test("projetos desktop+mobile e apoio reprova console/500", () => {
    const config = ler("playwright.config.js");
    expect(config).toContain('name: "mobile"');
    expect(config).toContain("width: 390, height: 844");
    expect(config).toContain("hasTouch: true");
    const apoio = ler("e2e/apoio.js");
    expect(apoio).toContain("console.error");
    expect(apoio).toContain("res.status() >= 500");
    expect(apoio).not.toContain("caminho.startsWith(k)");
  });
});

/**
 * Bordas v1.98 (auditoria v1.95 banco M2-M6/B2-B4 + baixos de telas).
 * SQL conferido no delta versionado; comportamento do front com mock.
 */
import fs from "fs";
import path from "path";
import { limparCamposModulo } from "./admin/compartilhado";
import { chaveErroBanco } from "./regras";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const sql = ler("docs/banco/v198-bordas.sql.txt");

describe("M2 estatistica publica so de temporada publica", () => {
  test("base publica filtra temporada publica e time publico nao interno", () => {
    expect(sql).toContain("vw_estatisticas_jogadores_publica_base");
    expect(sql).toMatch(/te\.publico = true/g);
    expect(sql).toContain("t.interno = false");
    expect(sql).toContain("auth.role() = 'anon'");
  });
  test("base publica sem grant para anon/authenticated", () => {
    expect(sql).toContain(
      "revoke all on public.vw_estatisticas_jogadores_publica_base from public, anon, authenticated");
  });
});

describe("M3 cota por time generosa", () => {
  test("tetos muito acima do uso real e erro proprio", () => {
    expect(sql).toContain("cota_time_excedida");
    expect(sql).toContain("('jogador', 1000)");
    expect(sql).toContain("('partida', 5000)");
    expect(sql).toContain("cota_storage_insert");
    expect(chaveErroBanco('{"code":"54000","message":"cota_time_excedida:jogador:1000"}', 400))
      .toBe("erro_banco.limite");
  });
});

describe("M4 apagar campo de modulo", () => {
  test("RPC com whitelist e permissao de editar", () => {
    expect(sql).toContain("limpar_campo_modulo");
    expect(sql).toContain("campo_invalido");
    expect(sql).toContain("'editar'");
  });
  test("front so chama a RPC para campo que tinha valor e foi limpo", async () => {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts) => {
      chamadas.push({ url: String(url), body: JSON.parse(opts.body) });
      return { ok: true, status: 200, text: async () => '{"ok":true}' };
    });
    const limpos = await limparCamposModulo("time", 7,
      { telefone: "51999990000", observacoes: "obs", financeiro: "" },
      { telefone: "", observacoes: "obs nova", financeiro: "" },
      ["telefone", "observacoes", "financeiro"]);
    expect(limpos).toEqual(["telefone"]);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].url).toContain("rpc/limpar_campo_modulo");
    expect(chamadas[0].body).toEqual(
      { p_entidade: "time", p_id: 7, p_campo: "telefone" });
  });
  test("telas chamam limparCamposModulo ao salvar", () => {
    expect(ler("src/admin/configuracao.jsx")).toContain('limparCamposModulo("time"');
    expect(ler("src/admin/cadastros.jsx")).toContain('limparCamposModulo("adversario"');
    expect(ler("src/admin/cadastros.jsx")).toContain('limparCamposModulo("temporada"');
  });
});

describe("B2/B3/B4 baixos do banco", () => {
  test("whitelist de papel, dono nao vira viewer, senha fail-closed", () => {
    expect(sql).toContain("p_role not in ('admin','viewer')");
    expect(sql).toContain("Dono do time nao pode virar viewer");
    expect(sql).not.toContain("sqlerrm");
    expect(sql).toContain("ck_usuario_permissao_modulo");
    expect(sql).toContain("ck_jogador_forca_faixa");
  });
  test("redacao maior e retencao de logs", () => {
    expect(sql).toContain("- 'contato' - 'observacoes' - 'email_responsavel'");
    expect(sql).toContain("limpar_logs_antigos");
    expect(sql).toContain("interval '180 days'");
  });
  test("oraculo fechado: inexistente responde sem_permissao", () => {
    expect(sql).toContain("v_id_time is null or not pode_modulo");
    expect(sql).not.toContain("return json_build_object('resultado', '[]'::json)");
  });
  test("M5/M6 limites do plano documentados no delta", () => {
    expect(sql).toContain("entitlement_required");
    expect(sql).toContain("sem PITR");
  });
});

describe("baixos de telas/cruzamento", () => {
  test("Craque: erro com role=alert e escolha com aria-pressed", () => {
    const craque = ler("src/Craque.jsx");
    expect(craque).toContain('role="alert"');
    expect(craque).toContain("aria-pressed={euId ? escolhido : undefined}"); // v1.113: sou-eu separado do voto
  });
  test("lightbox tem botao fechar nos dois lugares", () => {
    expect(ler("src/App.jsx")).toContain('aria-label={t("comum.fechar")} onClick={() => setImgAmpliada(null)}');
    expect(ler("src/admin/compartilhado.jsx")).toContain('aria-label={t("comum.fechar")} onClick={() => setImgAmpliada(null)}');
  });
  test("menu ativo: borderLeft nao e anulado por border none", () => {
    const admin = ler("src/Admin.jsx");
    expect(admin).not.toContain('border:"none", borderRight:"none"');
    expect(admin).toContain('borderTop:"none", borderRight:"none", borderBottom:"none"');
  });
  test("mensalidades sem tablist pela metade", () => {
    const m = ler("src/admin/mensalidades.jsx");
    expect(m).not.toContain('role="tablist"');
    expect(m).not.toContain('role="tab"');
    expect(m).toContain('aria-current={abaRel===a.id ? "page" : undefined}');
  });
  test("sem 100vh nas telas e estado vazio de jogadores traduzido", () => {
    const arquivos = [];
    (function varrer(dir) {
      for (const nome of fs.readdirSync(dir)) {
        const p = path.join(dir, nome);
        if (fs.statSync(p).isDirectory()) varrer(p);
        else if (nome.endsWith(".jsx")) arquivos.push(p);
      }
    })(path.join(process.cwd(), "src"));
    for (const p of arquivos) expect(fs.readFileSync(p, "utf8")).not.toContain("100vh");
    expect(ler("src/admin/cadastros.jsx")).toContain("cadjogadores.busca_vazia_titulo");
    expect(ler("src/admin/cadastros.jsx")).not.toContain("Nenhum jogador encontrado");
  });
});

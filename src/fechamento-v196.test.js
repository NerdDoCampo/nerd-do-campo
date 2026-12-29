/**
 * Fechamento v1.96 (auditorias v1.95): trava os altos de acessibilidade
 * A1 (foco de teclado), A2 (ordenação só no mouse), A3 (campos sem nome
 * acessível) e o M1 do banco (foto/escudo/uniforme enumerável).
 * O C1 (headers da observação do Super) é conferido no fetch em
 * super-interacao.test.js.
 */
import fs from "fs";
import path from "path";
import { uploadImagem, setIdTimeAtivoGlobal } from "./admin/compartilhado";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const jsx = [];
(function varrer(dir) {
  for (const nome of fs.readdirSync(dir)) {
    const p = path.join(dir, nome);
    if (fs.statSync(p).isDirectory()) varrer(p);
    else if (nome.endsWith(".jsx")) jsx.push(p);
  }
})(path.join(process.cwd(), "src"));

describe("A1 foco de teclado visível (público + RecuperarSenha)", () => {
  test("index.html: :focus-visible com !important e exceção só p/ diálogo", () => {
    const html = ler("public/index.html");
    expect(html).toContain(":focus-visible { outline: 2px solid #E8A020 !important;");
    expect(html).toContain('[role="dialog"]:focus-visible { outline: none !important; }');
  });
  test("App.jsx: outline none só no container de modal", () => {
    const ofensores = ler("src/App.jsx").split("\n")
      .filter(l => l.includes('outline:"none"') && !l.includes('role="dialog"'));
    expect(ofensores).toEqual([]);
  });
  test("RecuperarSenha.jsx: nenhum outline none", () => {
    expect(ler("src/RecuperarSenha.jsx")).not.toContain('outline: "none"');
  });
});

describe("A2 ordenação por teclado (Super + eventos)", () => {
  test("nenhum <th onClick> no front", () => {
    const ofensores = jsx.filter(p => /<th[^>]*\bonClick=/.test(fs.readFileSync(p, "utf8")));
    expect(ofensores.map(p => path.relative(process.cwd(), p))).toEqual([]);
  });
  test("Super e eventos: scope + aria-sort + botão de ordenar", () => {
    const sup = ler("src/Super.jsx");
    expect(sup).toContain('aria-sort={campo && ordemCampo===campo');
    expect(sup).toContain("aria-label={`Ordenar por ${h}`}");
    const ev = ler("src/admin/eventos.jsx");
    expect(ev).toContain('aria-sort={ativo ?'); // v1.129 ThOrdenavel
    expect(ev).toContain('rotuloOrdenar={tr("publico.ordenar_por"'); // v1.129 ThOrdenavel
  });
});

describe("A3 campos repetidos com nome acessível", () => {
  test("vendedores do evento: campo + nome da pessoa", () => {
    const ev = ler("src/admin/eventos.jsx");
    for (const chave of ["eventos.vendidos", "eventos.meta_un", "eventos.complemento_rs"]) {
      expect(ev).toContain(`rotulo={\`\${tr("${chave}")} — \${nomeVend(v)}\`}`); // v1.127 CampoInline
    }
  });
  test("avaliação, link de presença e placar A/B distintos", () => {
    expect(ler("src/admin/acompanhar.jsx")).toContain('aria-label={t("avaliar.experiencia")}');
    expect(ler("src/admin/jogos.jsx")).toContain('aria-label={tr("link.url_aria")}');
    const enc = ler("src/admin/encontros.jsx");
    expect(enc).toContain('label={`${tr("comum.placar")} ${tr("encontro.time_a_label")}`}');
    expect(enc).toContain('label={`${tr("comum.placar")} ${tr("encontro.time_b_label")}`}');
    for (const dic of [PT, EN, ES]) expect(dic["link.url_aria"]).toBeTruthy();
  });
  test("Super: filtros, textareas e selecionar-todos nomeados", () => {
    const sup = ler("src/Super.jsx");
    for (const nome of [
      "Filtrar por nome do time", "Filtrar por e-mail",
      "Mensagem para o novo admin", "Senha provisória forte do acesso",
      "Observações para o solicitante", "Corpo do e-mail",
      "Ativo até quantos dias", "Em risco acima de quantos dias",
      "Valor mensal do nível", "Quando aplicar o nível",
      "Raio de busca padrão em quilômetros", "Observação interna de",
      "Observação interna do time",
      "Filtrar mensalidades por nome do time", "Buscar por telefone",
      'aria-label="Selecionar todos os não pagos"',
    ]) expect(sup).toContain(nome);
  });
});

describe("M1 upload com sufixo aleatório de 128 bits", () => {
  test("mesmo nome base gera caminhos diferentes e não enumeráveis", async () => {
    setIdTimeAtivoGlobal(7);
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => "{}", json: async () => ({}) }));
    const file = new File(["x"], "foto.png", { type: "image/png" });
    const u1 = await uploadImagem("jogadores", file, "jogador_5");
    const u2 = await uploadImagem("jogadores", file, "jogador_5");
    expect(u1).toMatch(/\/jogadores\/7\/jogador_5_[0-9a-f]{32}\.png\?t=/);
    expect(u2).toMatch(/\/jogadores\/7\/jogador_5_[0-9a-f]{32}\.png\?t=/);
    expect(u1.split("?")[0]).not.toBe(u2.split("?")[0]);
    // escudo/uniforme passam pelo mesmo caminho central
    const u3 = await uploadImagem("escudos", file, "time_7");
    const u4 = await uploadImagem("uniformes", file, "uniforme_1_9");
    expect(u3).toMatch(/\/escudos\/7\/time_7_[0-9a-f]{32}\.png\?t=/);
    expect(u4).toMatch(/\/uniformes\/7\/uniforme_1_9_[0-9a-f]{32}\.png\?t=/);
    setIdTimeAtivoGlobal(null);
  });
});

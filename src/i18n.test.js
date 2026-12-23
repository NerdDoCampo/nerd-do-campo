import { manualDoIdioma, aplicarVars } from "./i18n";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";
import { MENU_BASE } from "./admin/menu";

test("manual por idioma aponta pro PDF certo", () => {
  expect(manualDoIdioma("pt", "1.72.0")).toBe("/manual.pdf?v=1.72.0");
  expect(manualDoIdioma("en", "1.72.0")).toBe("/manual-en.pdf?v=1.72.0");
  expect(manualDoIdioma("es", "1.72.0")).toBe("/manual-es.pdf?v=1.72.0");
  expect(manualDoIdioma("xx", "1.72.0")).toBe("/manual.pdf?v=1.72.0");
});

test("dicionários com paridade total de chaves", () => {
  const pt = Object.keys(PT).sort();
  expect(Object.keys(EN).sort()).toEqual(pt);
  expect(Object.keys(ES).sort()).toEqual(pt);
});

test("placeholders e valores: nenhum vazio, {vars} iguais nos 3 idiomas", () => {
  const vars = (txt) => [...String(txt).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
  // v1.112 (auditoria v1.110 cruzamento B1): vazio nao passa em nenhum
  // idioma -- antes so o PT era conferido e EN/ES vazios (sem
  // placeholder) passavam, virando texto em branco na tela.
  const vazios = [];
  for (const chave of Object.keys(PT)) {
    for (const [idioma, dic] of [["pt", PT], ["en", EN], ["es", ES]])
      if (String(dic[chave] ?? "").trim() === "") vazios.push(`${idioma}:${chave}`);
    expect(vars(EN[chave])).toEqual(vars(PT[chave]));
    expect(vars(ES[chave])).toEqual(vars(PT[chave]));
  }
  expect(vazios).toEqual([]);
});

test("toda chave literal t(\"...\") usada no codigo existe no PT (v1.112 B1)", () => {
  // Chave digitada errada nao quebra nada em runtime: cai no fallback e
  // mostra a chave crua. Aqui a varredura dos fontes pega o erro.
  // Cobre t("chave"), t("chave", {vars}) e ternario t(cond ? "a" : "b");
  // concatenacao t("prefixo." + id) e chave dinamica t(cfg.chave) ficam
  // fora (prefixo nao e chave; dinamica nao e literal).
  const fs = require("fs");
  const path = require("path");
  const usadas = new Set();
  const varrer = (dir) => {
    for (const nome of fs.readdirSync(dir)) {
      const caminho = path.join(dir, nome);
      if (fs.statSync(caminho).isDirectory()) { if (nome !== "i18n") varrer(caminho); continue; }
      if (!/\.(js|jsx)$/.test(nome) || nome.includes(".test.")) continue;
      const fonte = fs.readFileSync(caminho, "utf8");
      for (const m of fonte.matchAll(/\bt\(\s*"([^"]+)"\s*[,)]/g)) usadas.add(m[1]);
      for (const m of fonte.matchAll(/\bt\([^)]*\?\s*"([^"]+)"\s*:\s*"([^"]+)"\s*[,)]/g)) {
        usadas.add(m[1]); usadas.add(m[2]);
      }
    }
  };
  varrer(__dirname);
  expect(usadas.size).toBeGreaterThan(500); // varredura nao pode vir vazia
  const faltando = [...usadas].filter((chave) => !(chave in PT)).sort();
  expect(faltando).toEqual([]);
});

test("placeholder repetido substitui todos e $& nao corrompe (v1.78)", () => {
  expect(aplicarVars("{n} de {n} times", { n: 3 })).toBe("3 de 3 times");
  expect(aplicarVars("valor {v}", { v: "$&{v}" })).toBe("valor $&{v}");
  expect(aplicarVars("sem {x}", {})).toBe("sem {x}");
  expect(aplicarVars("nulo {x}", { x: null })).toBe("nulo ");
});

test("hint do menu existe nos 3 idiomas para todo id (v1.90)", () => {
  for (const item of MENU_BASE) {
    const chave = `menu.hint.${item.id}`;
    expect(PT[chave]).toBeTruthy();
    expect(EN[chave]).toBeTruthy();
    expect(ES[chave]).toBeTruthy();
  }
});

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
  for (const chave of Object.keys(PT)) {
    expect(String(PT[chave]).trim()).not.toBe("");
    expect(vars(EN[chave])).toEqual(vars(PT[chave]));
    expect(vars(ES[chave])).toEqual(vars(PT[chave]));
  }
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

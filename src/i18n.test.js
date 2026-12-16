import { manualDoIdioma } from "./i18n";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

test("manual por idioma aponta pro PDF certo", () => {
  expect(manualDoIdioma("pt", "1.71.0")).toBe("/manual.pdf?v=1.71.0");
  expect(manualDoIdioma("en", "1.71.0")).toBe("/manual-en.pdf?v=1.71.0");
  expect(manualDoIdioma("es", "1.71.0")).toBe("/manual-es.pdf?v=1.71.0");
  expect(manualDoIdioma("xx", "1.71.0")).toBe("/manual.pdf?v=1.71.0");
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

import { manualDoIdioma } from "./i18n";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

test("manual por idioma aponta pro PDF certo", () => {
  expect(manualDoIdioma("pt", "1.70.0")).toBe("/manual.pdf?v=1.70.0");
  expect(manualDoIdioma("en", "1.70.0")).toBe("/manual-en.pdf?v=1.70.0");
  expect(manualDoIdioma("es", "1.70.0")).toBe("/manual-es.pdf?v=1.70.0");
  expect(manualDoIdioma("xx", "1.70.0")).toBe("/manual.pdf?v=1.70.0");
});

test("dicionários com paridade total de chaves", () => {
  const pt = Object.keys(PT).sort();
  expect(Object.keys(EN).sort()).toEqual(pt);
  expect(Object.keys(ES).sort()).toEqual(pt);
});

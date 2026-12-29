// v1.113 (B2+B3): negativos da trava de versao -- fallback esquecido,
// CACHE_NAME velho e manual com changelog novo/cabecalho velho quebram.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FALLBACKS, MANUAIS, errosDeVersao } from "./validar-versao.mjs";

const bom = () => Object.fromEntries([
  ...FALLBACKS.map((p) => [p, 'const V = process.env.REACT_APP_VERSION || "1.113.0";']),
  ["public/sw.js", "const CACHE_NAME = 'nerd-do-campo-1.113.0';"],
  ...MANUAIS.map((p) => [p, "<title>Manual v1.113.0</title><p>v1.113.0 changelog</p>"]),
  ["scripts/ensaiar-sql.sh", "is distinct from '1.113.0'"],
  ["__ultimo_delta__", "('versao_banco', '1.113.0')"],
  ["package-lock.json", JSON.stringify(
    { version: "1.113.0", packages: { "": { version: "1.113.0" } } })],
]);

test("tudo na versao passa", () =>
  assert.deepEqual(errosDeVersao("1.113.0", bom()), []));

test("fallback esquecido num dos 3 quebra", () => {
  const textos = bom();
  textos["src/Super.jsx"] = 'const V = process.env.REACT_APP_VERSION || "1.112.0";';
  const erros = errosDeVersao("1.113.0", textos);
  assert.equal(erros.length, 1);
  assert.match(erros[0], /src\/Super\.jsx.*1\.112\.0/);
});

test("fallback sumido quebra (nao passa em silencio)", () => {
  const textos = bom();
  textos["src/i18n.js"] = "export function manualDoIdioma(c) {}";
  assert.equal(errosDeVersao("1.113.0", textos).length, 1);
});

test("CACHE_NAME velho quebra mesmo com a versao citada no arquivo", () => {
  const textos = bom();
  textos["public/sw.js"] =
    "// v1.113.0\nconst CACHE_NAME = 'nerd-do-campo-1.112.0';";
  assert.equal(errosDeVersao("1.113.0", textos).length, 1);
});

test("manual changelog novo com title velho quebra (B3)", () => {
  const textos = bom();
  textos[MANUAIS[0]] =
    "<title>Manual do Usuario v1.112.0</title><p>v1.113.0: novidade</p>";
  const erros = errosDeVersao("1.113.0", textos);
  assert.equal(erros.length, 1);
  assert.match(erros[0], /<title>/);
});

test("carimbo do ensaio/delta/lock velho quebra (B7 v1.125)", () => {
  for (const [arquivo, conteudo] of [
    ["scripts/ensaiar-sql.sh", "is distinct from '1.112.0'"],
    ["__ultimo_delta__", "('versao_banco', '1.112.0')"],
    ["package-lock.json", JSON.stringify(
      { version: "1.112.0", packages: { "": { version: "1.113.0" } } })],
  ]) {
    const textos = bom();
    textos[arquivo] = conteudo;
    assert.equal(errosDeVersao("1.113.0", textos).length, 1, arquivo);
  }
});

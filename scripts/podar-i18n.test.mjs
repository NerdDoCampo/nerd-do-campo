// v1.115 (B-T7): deteccao de chave morta respeita prefixo dinamico.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chavesMortas, chavesDoDicionario } from "./podar-i18n.mjs";

test("morta sai; usada e dinamica ficam", () => {
  const fontes = 't("comum.salvar"); t(`menu.hint.${id}`); t("premio." + tipo);';
  assert.deepEqual(
    chavesMortas(
      ["comum.salvar", "comum.morta", "menu.hint.inicio", "premio.ouro"],
      fontes),
    ["comum.morta"]);
});

test("extrai chaves do dicionario", () => {
  assert.deepEqual(
    chavesDoDicionario('{\n  "a.b": "x",\n  "c": "y",\n}'),
    ["a.b", "c"]);
});

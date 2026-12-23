// v1.116 (M1): .sql na raiz quebra; resto da raiz nao.
import { test } from "node:test";
import assert from "node:assert/strict";
import { errosRaiz } from "./validar-raiz.mjs";

test("avaliacoes.sql/sorteio_times.sql na raiz quebram", () => {
  const erros = errosRaiz(["package.json", "avaliacoes.sql", "sorteio_times.sql"]);
  assert.equal(erros.length, 2);
  assert.match(erros[0], /avaliacoes\.sql na raiz/);
  assert.match(erros[1], /docs\/banco/);
});

test("raiz limpa passa, inclusive .sql.txt e caixa alta reprova", () => {
  assert.deepEqual(errosRaiz(["package.json", "README.md", "docs", "public"]), []);
  assert.equal(errosRaiz(["DELTA.SQL"]).length, 1);
});

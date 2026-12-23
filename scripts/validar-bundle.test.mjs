// v1.115 (M7): orcamento de bundle -- estouro e sourcemap quebram.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validarBundle } from "./validar-bundle.mjs";

function buildFake({ mainBytes = 1000, extra = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "bundle-"));
  mkdirSync(join(dir, "static", "js"), { recursive: true });
  mkdirSync(join(dir, "static", "css"), { recursive: true });
  writeFileSync(join(dir, "static", "js", "main.abc.js"), "x".repeat(mainBytes));
  writeFileSync(join(dir, "static", "css", "main.abc.css"), "y".repeat(100));
  for (const [nome, conteudo] of Object.entries(extra))
    writeFileSync(join(dir, "static", "js", nome), conteudo);
  writeFileSync(join(dir, "asset-manifest.json"), JSON.stringify({
    files: { "main.js": "/static/js/main.abc.js" },
    entrypoints: ["static/js/main.abc.js", "static/css/main.abc.css"],
  }));
  return dir;
}

test("build dentro do orcamento passa e mede", () => {
  const { erros, medidas } = validarBundle(buildFake());
  assert.deepEqual(erros, []);
  assert.ok(medidas.mainGzip > 0 && medidas.shellCru === 1100);
});

test("main acima do teto e sourcemap quebram", () => {
  const dir = buildFake({ extra: { "main.abc.js.map": "{}" } });
  const { erros } = validarBundle(dir, { mainGzip: 10, totalJsGzip: 10, shellCru: 10 });
  assert.ok(erros.some((e) => /main gzip .* > orcamento/.test(e)));
  assert.ok(erros.some((e) => /sourcemap no build/.test(e)));
  assert.ok(erros.some((e) => /shell pre-cacheado/.test(e)));
});

test("sem build quebra com mensagem clara", () => {
  const { erros } = validarBundle(join(tmpdir(), "nao-existe-ndc"));
  assert.ok(erros.some((e) => /build nao rodou/.test(e)));
});

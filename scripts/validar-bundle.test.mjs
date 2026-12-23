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

test("v1.116 B1: CSS e publico entram no total e tem teto proprio", () => {
  const dir = buildFake();
  writeFileSync(join(dir, "manual.pdf"), "p".repeat(5000));
  writeFileSync(join(dir, "sw.js"), "s".repeat(500));
  const { erros, medidas } = validarBundle(dir);
  assert.deepEqual(erros, []);
  assert.ok(medidas.totalCssGzip > 0 && medidas.arquivosCss === 1);
  assert.equal(medidas.publicoCru, 5500);
  assert.equal(medidas.totalGeralGzip,
    medidas.totalJsGzip + medidas.totalCssGzip + medidas.publicoGzip);
  const apertado = validarBundle(dir, {
    mainGzip: 1e9, totalJsGzip: 1e9, totalCssGzip: 1, shellCru: 1e9,
    publicoCru: 100, totalGeralGzip: 1,
  });
  assert.ok(apertado.erros.some((e) => /total CSS gzip .* > orcamento/.test(e)));
  assert.ok(apertado.erros.some((e) => /publico cru .* > orcamento/.test(e)));
  assert.ok(apertado.erros.some((e) => /total geral gzip .* > orcamento/.test(e)));
});

test("v1.116 B1: sourcemap fora de static/js tambem quebra", () => {
  const dir = buildFake();
  writeFileSync(join(dir, "static", "css", "main.abc.css.map"), "{}");
  const { erros } = validarBundle(dir);
  assert.ok(erros.some((e) => /sourcemap no build: static\/css/.test(e)));
});

test("v1.122 B3: midia em static/ fora js/css entra no total geral", () => {
  const dir = buildFake();
  mkdirSync(join(dir, "static", "media"), { recursive: true });
  // conteudo incompressivel o bastante p/ gzip nao sumir com ele
  writeFileSync(join(dir, "static", "media", "foto.png"),
    Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 37) % 251)));
  const { erros, medidas } = validarBundle(dir);
  assert.deepEqual(erros, []);
  assert.equal(medidas.arquivosMidia, 1);
  assert.ok(medidas.midiaGzip > 0);
  assert.equal(medidas.totalGeralGzip,
    medidas.totalJsGzip + medidas.totalCssGzip
    + medidas.publicoGzip + medidas.midiaGzip);
});

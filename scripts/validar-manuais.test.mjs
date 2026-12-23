// v1.112 (B2): negativos do manifest -- extra, faltando, hash trocado
// e versao errada quebram; manifest exato passa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ARQUIVOS, errosDoManifest } from "./validar-manuais.mjs";

const hashDe = (p) => "hash-" + p;
const bom = () => ({
  versao: "1.112.0",
  arquivos: Object.fromEntries(ARQUIVOS.map((p) => [p, hashDe(p)])),
});

test("manifest exato passa", () =>
  assert.deepEqual(errosDoManifest(bom(), "1.112.0", hashDe), []));
test("entrada extra no manifest quebra", () => {
  const man = bom(); man.arquivos["docs/manuais/extra.html"] = "x";
  assert.match(errosDoManifest(man, "1.112.0", hashDe).join(), /extra no manifest/);
});
test("arquivo fora do manifest quebra", () => {
  const man = bom(); delete man.arquivos[ARQUIVOS[0]];
  assert.equal(errosDoManifest(man, "1.112.0", hashDe).length, 1);
});
test("hash divergente quebra", () => {
  const man = bom(); man.arquivos[ARQUIVOS[4]] = "velho";
  assert.equal(errosDoManifest(man, "1.112.0", hashDe).length, 1);
});
test("versao errada quebra", () =>
  assert.equal(errosDoManifest(bom(), "1.113.0", hashDe).length, 1));
test("arquivo ausente quebra", () =>
  assert.match(errosDoManifest(bom(), "1.112.0", () => null).join(), /ausente/));

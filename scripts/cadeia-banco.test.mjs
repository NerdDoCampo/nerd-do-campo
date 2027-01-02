// v1.113 (auditoria v1.112 cruzamento A1): trava da fonte unica da
// cadeia SQL. As 3 copias (contrato, ensaio, conferencia banco-vivo)
// divergiram e o delta v1.112 nunca foi executado no CI. Agora os 3
// leem docs/banco/cadeia.json; este teste quebra se alguem voltar a
// hardcodar lista de delta num deles, se delta novo ficar fora da
// cadeia/fora_da_cadeia, ou se a ordem perder snapshot/delta novo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CADEIA_BANCO, FORA_DA_CADEIA } from "./validar-contrato.mjs";

const ler = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const cadeiaJson = JSON.parse(ler("docs/banco/cadeia.json"));

test("cadeia.json e a lista que o contrato exporta, sem duplicado", () => {
  assert.deepEqual(CADEIA_BANCO, cadeiaJson.cadeia);
  assert.deepEqual(FORA_DA_CADEIA, cadeiaJson.fora_da_cadeia);
  assert.equal(new Set(CADEIA_BANCO).size, CADEIA_BANCO.length);
  assert.equal(CADEIA_BANCO[0], "schema-producao.sql.txt");
  // delta mais novo dentro da cadeia (o furo do A1 era ele fora)
  assert.ok(CADEIA_BANCO.includes("v1112-baixos.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1112-baixos.sql.txt") >
            CADEIA_BANCO.indexOf("v1108-medios-auditoria.sql.txt"));
  // v1.133: delta origem-acessos (so carimbo) e o ultimo
  assert.equal(CADEIA_BANCO[CADEIA_BANCO.length - 1],
               "v1133-origem-acessos.sql.txt");
  assert.ok(CADEIA_BANCO.indexOf("v1133-origem-acessos.sql.txt") >
            CADEIA_BANCO.indexOf("v1132-profundidade.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1132-profundidade.sql.txt") >
            CADEIA_BANCO.indexOf("v1131-telas-banco.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1131-telas-banco.sql.txt") >
            CADEIA_BANCO.indexOf("v1130-barata.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1130-barata.sql.txt") >
            CADEIA_BANCO.indexOf("v1129-telas-banco.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1129-telas-banco.sql.txt") >
            CADEIA_BANCO.indexOf("v1125-barata.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1125-barata.sql.txt") >
            CADEIA_BANCO.indexOf("v1124-processo.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1124-processo.sql.txt") >
            CADEIA_BANCO.indexOf("v1123-telas.sql.txt") &&
            CADEIA_BANCO.indexOf("v1123-telas.sql.txt") >
            CADEIA_BANCO.indexOf("v1122-barata.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1122-barata.sql.txt") >
            CADEIA_BANCO.indexOf("v1121-freio-link-token-hash.sql.txt"));
  assert.ok(CADEIA_BANCO.indexOf("v1118-token-hash.sql.txt") >
            CADEIA_BANCO.indexOf("v1116-barata.sql.txt"));
  assert.ok(!CADEIA_BANCO.includes("v173-isolamento.sql.txt"));
});

test("todo .sql.txt de docs/banco esta na cadeia ou fora dela, contado", () => {
  const presentes = readdirSync(new URL("../docs/banco", import.meta.url))
    .filter((n) => n.endsWith(".sql.txt"));
  for (const nome of presentes)
    assert.ok(CADEIA_BANCO.includes(nome) || nome in FORA_DA_CADEIA,
      `${nome} fora da cadeia e de fora_da_cadeia (delta novo esquecido?)`);
  for (const nome of [...CADEIA_BANCO, ...Object.keys(FORA_DA_CADEIA)])
    assert.ok(presentes.includes(nome), `${nome} na lista mas nao existe`);
  for (const nome of CADEIA_BANCO)
    assert.ok(!(nome in FORA_DA_CADEIA), `${nome} nos dois lados`);
});

test("os 3 consumidores leem cadeia.json, sem lista hardcoded de delta", () => {
  for (const arquivo of ["scripts/validar-contrato.mjs",
                         "scripts/ensaiar-sql.sh",
                         "scripts/conferir-banco-vivo.py"]) {
    const texto = ler(arquivo);
    assert.ok(texto.includes("cadeia.json"),
      `${arquivo} nao le docs/banco/cadeia.json`);
    // nome de delta hardcoded = copia da lista voltando (o A1 de novo).
    // Asserts do ensaio citam objetos (views/constraints), nao arquivos.
    const hardcoded = texto.match(/v1\d{2,3}-[a-z0-9-]+\.sql\.txt/g) ?? [];
    assert.deepEqual(hardcoded, [],
      `${arquivo} com delta hardcoded: ${hardcoded.join(", ")}`);
  }
  // ensaio deriva snapshot/ultimo delta da lista (idempotencia do novo)
  const ensaio = ler("scripts/ensaiar-sql.sh");
  assert.ok(ensaio.includes('ULTIMO_DELTA="${CADEIA[-1]}"'));
  assert.ok(ensaio.includes("security_invoker"));
  assert.ok(ensaio.includes("convalidated"));
});

// v1.122 (cruzamento M1): negativos do diff do E2E RLS -- delta
// fora do ultimo commit, ci.yml alterado, before zerado e diff
// quebrado tem que disparar o E2E (fail-closed); push so de tela
// nao dispara.
import { test } from "node:test";
import assert from "node:assert/strict";
import { baseDoDiff, decidir, mudouBanco } from "./mudanca-banco.mjs";

const SHA = "a".repeat(40);

test("padrao: banco/supabase/ci.yml/e2e disparam, tela nao", () => {
  assert.ok(mudouBanco(["docs/banco/v1122-barata.sql.txt"]));
  assert.ok(mudouBanco(["supabase/functions/manual-super/index.ts"]));
  assert.ok(mudouBanco([".github/workflows/ci.yml"]));
  assert.ok(mudouBanco(["scripts/e2e-rls-dev.py"]));
  assert.ok(mudouBanco(["scripts/mudanca-banco.mjs"]));
  assert.ok(mudouBanco(["scripts/fixture-resposta.sql.txt"]));
  assert.equal(mudouBanco(["src/Admin.jsx", "docs/ci/README.md"]), false);
  assert.equal(mudouBanco([]), false);
});

test("base: push usa before, PR usa base, zerado/ausente = null", () => {
  assert.equal(baseDoDiff({ EVENT_NAME: "push", BEFORE_SHA: SHA }), SHA);
  assert.equal(
    baseDoDiff({ EVENT_NAME: "pull_request", BASE_SHA: SHA, BEFORE_SHA: "b".repeat(40) }),
    SHA);
  assert.equal(baseDoDiff({ EVENT_NAME: "push", BEFORE_SHA: "0".repeat(40) }), null);
  assert.equal(baseDoDiff({ EVENT_NAME: "push", BEFORE_SHA: "" }), null);
  assert.equal(baseDoDiff({}), null);
});

test("push multi-commit: delta no commit 1 dispara mesmo com tela no ultimo", () => {
  // O diff e before..HEAD (todos os commits do push), nao HEAD^..HEAD.
  let baseUsada = null;
  const r = decidir({
    env: { EVENT_NAME: "push", BEFORE_SHA: SHA },
    listarArquivos: (base) => {
      baseUsada = base;
      return ["docs/banco/v1122-barata.sql.txt", "src/Super.jsx"];
    },
  });
  assert.equal(baseUsada, SHA);
  assert.equal(r.mudou, true);
});

test("sem base confiavel ou diff quebrado: fail-closed (roda o E2E)", () => {
  const semBase = decidir({
    env: { EVENT_NAME: "push", BEFORE_SHA: "0".repeat(40) },
    listarArquivos: () => { throw new Error("nao devia chamar"); },
  });
  assert.equal(semBase.mudou, true);
  const quebrado = decidir({
    env: { EVENT_NAME: "push", BEFORE_SHA: SHA },
    listarArquivos: () => { throw new Error("unknown revision"); },
  });
  assert.equal(quebrado.mudou, true);
  assert.match(quebrado.motivo, /trata como mudanca/);
});

test("push so de tela nao dispara", () => {
  const r = decidir({
    env: { EVENT_NAME: "push", BEFORE_SHA: SHA },
    listarArquivos: () => ["src/Admin.jsx"],
  });
  assert.equal(r.mudou, false);
});

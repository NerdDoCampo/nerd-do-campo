// v1.112 (B3): negativos da trava de pins -- tag sem digest, pip sem
// hash e tarball sem integrity tem que quebrar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { errosDePins } from "./validar-pins.mjs";

const BOM = {
  ciYml: "image: postgres:17.2@sha256:" + "a".repeat(64)
    + "\npython3 -m pip install -q --require-hashes -r scripts/requirements.txt"
    + "\ndeno-version: v2.9.9",
  workflows: { ".github/workflows/ci.yml":
    "- uses: actions/checkout@" + "c".repeat(40) + " # v4.2.2" },
  requirements: "pglast==7.25 \\\n"
    + Array.from({ length: 12 }, (_, i) =>
        "    --hash=sha256:" + "abcdef012345"[i].repeat(64)).join(" \\\n"),
  requirementsManuais: "fpdf2==2.8.2\nPillow==11.0.0",
  packageJson: { dependencies: { xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz" } },
  packageLock: { packages: { "node_modules/xlsx": {
    resolved: "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz",
    integrity: "sha512-abc",
  } } },
};

test("pins bons passam", () => assert.deepEqual(errosDePins(BOM), []));
test("postgres so por tag quebra", () =>
  assert.equal(errosDePins({ ...BOM, ciYml: BOM.ciYml.replace(/@sha256:[0-9a-f]+/, "") }).length, 1));
test("pip sem --require-hashes quebra", () =>
  assert.equal(errosDePins({ ...BOM, ciYml: BOM.ciYml.replace("--require-hashes", "") }).length, 1));
test("requirements sem hash quebra", () =>
  assert.equal(errosDePins({ ...BOM, requirements: "pglast==7.25" }).length, 1));
test("xlsx sem integrity quebra", () => {
  const lock = structuredClone(BOM.packageLock);
  delete lock.packages["node_modules/xlsx"].integrity;
  assert.equal(errosDePins({ ...BOM, packageLock: lock }).length, 1);
});
test("xlsx resolved divergente quebra", () => {
  const lock = structuredClone(BOM.packageLock);
  lock.packages["node_modules/xlsx"].resolved = "https://outro.example/x.tgz";
  assert.equal(errosDePins({ ...BOM, packageLock: lock }).length, 1);
});

// v1.113 (B1): bypasses que passavam na regex de presenca.
test("require-hashes so em comentario quebra", () => {
  const ciYml = BOM.ciYml.replace(
    "python3 -m pip install -q --require-hashes -r scripts/requirements.txt",
    "# pip install --require-hashes -r scripts/requirements.txt\n"
    + "python3 -m pip install -q -r scripts/requirements.txt");
  assert.equal(errosDePins({ ...BOM, ciYml }).length, 1);
});
test("xlsx voltando p/ npm quebra (checagem nao some)", () => {
  const packageJson = { dependencies: { xlsx: "^0.18.5" } };
  assert.equal(errosDePins({ ...BOM, packageJson }).length, 1);
});
test("uses por tag quebra; por SHA passa", () => {
  const workflows = { ".github/workflows/x.yml": "- uses: actions/checkout@v4" };
  assert.equal(errosDePins({ ...BOM, workflows }).length, 1);
});
test("deno em faixa quebra", () => {
  const ciYml = BOM.ciYml.replace("v2.9.9", "2.x");
  assert.equal(errosDePins({ ...BOM, ciYml }).length, 1);
});
test("pglast com hash unico/malformado quebra", () => {
  assert.ok(errosDePins({ ...BOM,
    requirements: "pglast==7.25 --hash=sha256:" + "b".repeat(64) }).length >= 1);
  assert.ok(errosDePins({ ...BOM,
    requirements: BOM.requirements + " --hash=sha256:xyz" }).length >= 1);
});
test("gerador de manuais sem pin exato quebra", () => {
  assert.equal(errosDePins({ ...BOM,
    requirementsManuais: "fpdf2>=2.8\nPillow" }).length, 2);
});

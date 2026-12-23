// v1.112 (B3): negativos da trava de pins -- tag sem digest, pip sem
// hash e tarball sem integrity tem que quebrar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { errosDePins } from "./validar-pins.mjs";

const BOM = {
  ciYml: "image: postgres:17.2@sha256:" + "a".repeat(64) + "\npip install --require-hashes -r scripts/requirements.txt",
  requirements: "pglast==7.25 \\\n    --hash=sha256:" + "b".repeat(64),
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

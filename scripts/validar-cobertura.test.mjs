import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirCobertura } from "./validar-cobertura.mjs";
const base = { thresholds: { global: { statements: 93, branches: 84, functions: 92, lines: 95 },
  "./src/a.js": { statements: 90, branches: 80, functions: 90, lines: 90 } } };
const pkg = () => JSON.parse(JSON.stringify({ jest: { coverageThreshold: base.thresholds } }));
test("piso igual/acima passa", () => {
  assert.deepEqual(conferirCobertura(pkg(), base, ["src/a.js"]), []);
});
test("baixar piso reprova", () => {
  const p = pkg(); p.jest.coverageThreshold.global.branches = 70;
  assert.match(conferirCobertura(p, base, ["src/a.js"])[0], /abaixo do ratchet/);
});
test("remover piso reprova", () => {
  const p = pkg(); delete p.jest.coverageThreshold["./src/a.js"];
  assert.ok(conferirCobertura(p, base, ["src/a.js"]).length >= 1);
});
test("arquivo novo sem piso reprova", () => {
  assert.match(conferirCobertura(pkg(), base, ["src/a.js", "src/novo.js"])[0], /sem piso/);
});

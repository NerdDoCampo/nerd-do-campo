// Testes da trava de deploy (v1.97, C4). Rodar: node --test scripts/trava-deploy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { decidir, main } from "./trava-deploy.mjs";

const run = (name, status, conclusion, id = 1) => ({ name, status, conclusion, id });
const verde = [run("testes-e-build", "completed", "success"), run("sql-executado", "completed", "success", 2)];

test("decidir: verde constroi, vermelho pula, pendente espera", () => {
  assert.equal(decidir(verde).acao, "build");
  assert.equal(decidir([run("testes-e-build", "completed", "failure"), verde[1]]).acao, "pular");
  assert.equal(decidir([run("testes-e-build", "completed", "cancelled"), verde[1]]).acao, "pular");
  assert.equal(decidir([run("testes-e-build", "in_progress", null), verde[1]]).acao, "esperar");
  assert.equal(decidir([]).acao, "esperar");
  // re-run mais novo verde vence o vermelho antigo
  assert.equal(decidir([run("testes-e-build", "completed", "failure", 1),
    run("testes-e-build", "completed", "success", 3), verde[1]]).acao, "build");
});

test("main: semantica do ignoreCommand", async () => {
  const calado = () => {};
  assert.equal(await main({}, async () => verde, calado), 1); // local constroi
  assert.equal(await main({ VERCEL_ENV: "preview" }, async () => verde, calado), 0);
  assert.equal(await main({ VERCEL_ENV: "production", TRAVA_DEPLOY: "off" }, async () => [], calado), 1);
  assert.equal(await main({ VERCEL_ENV: "production" }, async () => verde, calado), 0); // sem SHA: fail-closed
  assert.equal(await main(
    { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abc" }, async () => verde, calado), 1);
  assert.equal(await main(
    { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abc" },
    async () => [run("testes-e-build", "completed", "failure"), verde[1]], calado), 0);
});

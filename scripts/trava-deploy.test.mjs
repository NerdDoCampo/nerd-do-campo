// Testes da trava de deploy (v1.97, C4). Rodar: node --test scripts/trava-deploy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { decidir, main } from "./trava-deploy.mjs";

const run = (name, status, conclusion, id = 1) => ({ name, status, conclusion, id });
const verde = [run("testes-e-build", "completed", "success"), run("sql-executado", "completed", "success", 2), run("e2e-navegador", "completed", "success", 3), run("e2e-rls-dev", "completed", "success", 4)];

test("decidir: verde constroi, vermelho pula, pendente espera", () => {
  assert.equal(decidir(verde).acao, "build");
  assert.equal(decidir([run("testes-e-build", "completed", "failure"), verde[1]]).acao, "pular");
  assert.equal(decidir([run("testes-e-build", "completed", "cancelled"), verde[1]]).acao, "pular");
  assert.equal(decidir([run("testes-e-build", "in_progress", null), verde[1]]).acao, "esperar");
  assert.equal(decidir([]).acao, "esperar");
  // re-run mais novo verde vence o vermelho antigo
  assert.equal(decidir([run("testes-e-build", "completed", "failure", 1),
    run("testes-e-build", "completed", "success", 4), verde[1], verde[2], verde[3]]).acao, "build");
  // v1.117: navegador vermelho pula; navegador ausente espera
  assert.equal(decidir([verde[0], verde[1], verde[3], run("e2e-navegador", "completed", "failure", 5)]).acao, "pular");
  assert.equal(decidir([verde[0], verde[1], verde[3]]).acao, "esperar");
  // v1.121: RLS vermelho pula; RLS ausente espera (job existe sempre)
  assert.equal(decidir([verde[0], verde[1], verde[2], run("e2e-rls-dev", "completed", "failure", 6)]).acao, "pular");
  assert.equal(decidir([verde[0], verde[1], verde[2]]).acao, "esperar");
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

// v1.100 (M3): poll espacado, espera maior que o timeout do CI,
// token opcional e alerta destacado em todo pular de producao.
import { ESPERA_MAX_MS, POLL_MS, alertaPular, buscarCheckRuns } from "./trava-deploy.mjs";

test("v1.100: poll 30s e espera >= 20min", () => {
  assert.equal(POLL_MS, 30 * 1000);
  assert.ok(ESPERA_MAX_MS >= 20 * 60 * 1000);
});

test("v1.100: pular em producao imprime ALERTA; preview nao", async () => {
  const linhas = [];
  const log = (s) => linhas.push(s);
  assert.equal(await main({ VERCEL_ENV: "production" }, async () => verde, log), 0);
  assert.ok(linhas.some((l) => l.includes("ALERTA DEPLOY PULADO")));
  linhas.length = 0;
  assert.equal(await main(
    { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abc" },
    async () => [run("testes-e-build", "completed", "failure"), verde[1]], log), 0);
  assert.ok(linhas.some((l) => l.includes("ALERTA DEPLOY PULADO")));
  linhas.length = 0;
  assert.equal(await main({ VERCEL_ENV: "preview" }, async () => verde, log), 0);
  assert.ok(!linhas.some((l) => l.includes("ALERTA")));
  const soltas = [];
  alertaPular((s) => soltas.push(s), "motivo x");
  assert.ok(soltas.join("\n").includes("motivo x"));
});

test("v1.100: token opcional vira Authorization; sem token nao exige", async () => {
  let headers;
  const fetchFake = async (url, opts) => {
    headers = opts.headers;
    return { ok: true, json: async () => ({ check_runs: verde }) };
  };
  assert.deepEqual(await buscarCheckRuns("abc", "tok123", fetchFake), verde);
  assert.equal(headers.Authorization, "Bearer tok123");
  await buscarCheckRuns("abc", "", fetchFake);
  assert.equal(headers.Authorization, undefined);
});

test("v1.100: erro de API retenta ate o timeout, nao pula na 5a", async () => {
  let chamadas = 0;
  const linhas = [];
  const r = await main(
    { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abc" },
    async () => { chamadas++; throw new Error("GitHub API 403"); },
    (s) => linhas.push(s),
    { esperaMaxMs: 3000, pollMs: 5 });
  assert.equal(r, 0);
  assert.ok(chamadas > 5, `chamadas=${chamadas}`);
  assert.ok(linhas.some((l) => l.includes("ALERTA DEPLOY PULADO")));
  // erro transitorio depois verde: constroi
  let n = 0;
  const r2 = await main(
    { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abc" },
    async () => { if (++n < 3) throw new Error("GitHub API 403"); return verde; },
    () => {}, { esperaMaxMs: 5000, pollMs: 5 });
  assert.equal(r2, 1);
});

// v1.113 (M4): timeout no fetch, paginacao dos check-runs e escape
// TRAVA_DEPLOY=off gritando no log.
import { TIMEOUT_FETCH_MS } from "./trava-deploy.mjs";

test("v1.113: buscarCheckRuns passa signal de timeout e pagina", async () => {
  assert.ok(TIMEOUT_FETCH_MS > 0 && TIMEOUT_FETCH_MS <= 30 * 1000);
  const urls = [];
  let signal;
  const paginaCheia = Array.from({ length: 100 },
    (_, i) => run("outro", "completed", "success", i + 1));
  const fetchFake = async (url, opts) => {
    urls.push(url); signal = opts.signal;
    const lote = /[?&]page=1(&|$)/.test(url) ? paginaCheia : verde;
    return { ok: true, json: async () => ({ total_count: 100 + verde.length, check_runs: lote }) };
  };
  const runs = await buscarCheckRuns("abc", "", fetchFake);
  assert.equal(runs.length, 100 + verde.length);
  assert.ok(/[?&]page=1(&|$)/.test(urls[0]) && /[?&]page=2(&|$)/.test(urls[1]));
  assert.ok(signal instanceof AbortSignal);
  // pagina curta nao busca a proxima
  let chamadas = 0;
  await buscarCheckRuns("abc", "", async () => {
    chamadas++;
    return { ok: true, json: async () => ({ total_count: 3, check_runs: verde }) };
  });
  assert.equal(chamadas, 1);
});

test("v1.113: TRAVA_DEPLOY=off constroi mas grita ALERTA", async () => {
  const linhas = [];
  const r = await main({ VERCEL_ENV: "production", TRAVA_DEPLOY: "off" },
                       async () => [], (s) => linhas.push(s));
  assert.equal(r, 1);
  assert.ok(linhas.some((l) => l.includes("ALERTA TRAVA DE DEPLOY DESLIGADA")));
});

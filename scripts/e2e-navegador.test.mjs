// v1.117 (auditoria v1.115 cruzamento M2): cenario de navegador
// pulado nao pode sair verde. Esta trava (rodada no CI junto dos
// testes de processo) reprova .skip/.only/fixme nos specs, exige o
// minimo de cenarios e confere que o job do CI roda o Playwright
// sem continue-on-error (falha de cenario = CI vermelho).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ler = (p) => readFileSync(path.join(raiz, p), "utf8");

test("specs do navegador sem skip/only/fixme e com cenarios minimos", () => {
  const specs = readdirSync(path.join(raiz, "e2e")).filter((f) => f.endsWith(".spec.js"));
  assert.ok(specs.length >= 1, "nenhum spec de navegador em e2e/");
  let cenarios = 0;
  for (const spec of specs) {
    const fonte = ler(path.join("e2e", spec));
    assert.ok(!/\btest\.(skip|only|fixme)\b/.test(fonte), `${spec} tem cenario pulado/focado`);
    assert.ok(!/\bdescribe\.(skip|only)\b/.test(fonte), `${spec} tem suite pulada/focada`);
    cenarios += (fonte.match(/\btest\(/g) || []).length;
  }
  assert.ok(cenarios >= 7, `smoke de navegador com ${cenarios} cenarios (< 7)`);
});

test("config do Playwright barra only e nao mascara com retry", () => {
  const config = ler("playwright.config.js");
  assert.match(config, /forbidOnly:\s*true/);
  assert.match(config, /retries:\s*0/);
  // v1.124 (M4): projeto mobile 390x844 com touch ao lado do desktop
  assert.match(config, /name:\s*"mobile"/);
  assert.match(config, /width:\s*390,\s*height:\s*844/);
  assert.match(config, /hasTouch:\s*true/);
  assert.match(config, /name:\s*"desktop"/);
});

test("apoio reprova console.error/500 e casa rota exata (v1.124 M4)", () => {
  const apoio = ler("e2e/apoio.js");
  assert.match(apoio, /console\.error/);
  assert.match(apoio, /status\(\) >= 500/);
  assert.match(apoio, /requestfailed/);
  assert.ok(!apoio.includes("caminho.startsWith(k)"),
    "match de rota por prefixo casava rota errada");
  // mocks de RPC do smoke vem do JSON validado contra o contrato
  const smoke = ler("e2e/smoke.spec.js");
  assert.match(smoke, /mocks-rpc\.json/);
  assert.ok(!/camisa:\s*\d/.test(smoke), "camisa numero no mock (banco devolve texto)");
});

test("job do CI roda o navegador sem continue-on-error", () => {
  const ci = ler(".github/workflows/ci.yml");
  const inicio = ci.indexOf("e2e-navegador:");
  assert.ok(inicio >= 0, "job e2e-navegador nao existe no CI");
  // v1.121: job e2e-rls-dev vem depois (esse sim usa secrets do dev);
  // o recorte do navegador para nele.
  const fim = ci.indexOf("\n  e2e-rls-dev:", inicio);
  const job = ci.slice(inicio, fim > inicio ? fim : undefined);
  assert.match(job, /playwright install/);
  assert.match(job, /npm run test:e2e/);
  assert.ok(!job.includes("continue-on-error"), "job e2e-navegador nao pode mascarar falha");
  // build do E2E com host/chave falsos: nenhum segredo de producao/dev
  assert.match(job, /REACT_APP_SUPABASE_URL:\s*https:\/\/e2e\.supabase\.co/);
  assert.ok(!job.includes("secrets."), "job e2e-navegador nao pode usar segredo");
});

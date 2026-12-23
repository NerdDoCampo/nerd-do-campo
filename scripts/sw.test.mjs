// v1.116 (auditoria v1.115 cruzamento M5): SW executado de verdade
// em vm com caches/fetch falsos -- prazo de rede com fallback ao
// cache, teto de JS/CSS runtime e precache allSettled. Prazo/tetos
// sao encurtados no fonte carregado (constantes declaradas no sw.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const FONTE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8")
  .replace(/TIMEOUT_REDE_MS = \d+/, "TIMEOUT_REDE_MS = 30")
  .replace(/MAX_CODIGO = \d+/, "MAX_CODIGO = 2")
  .replace(/MAX_ESTATICOS = \d+/, "MAX_ESTATICOS = 2");

const resp = (corpo, ok = true) => ({
  ok, corpo, clone() { return resp(corpo, ok); },
  async json() { return JSON.parse(corpo); },
});
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function montarSw(fetchFalso) {
  const ouvintes = {};
  const entradas = new Map(); // url -> resposta
  const chave = (r) => (typeof r === "string" ? "https://app.exemplo" + r : r.url);
  const cache = {
    async add(u) {
      const r = await fetchFalso({ url: chave(u), method: "GET" });
      if (!r.ok) throw new Error("404 " + u);
      entradas.set(chave(u), r);
    },
    async put(r, resposta) { entradas.set(chave(r), resposta); },
    async match(r) { return entradas.get(chave(r)); },
    async keys() { return [...entradas.keys()].map((url) => ({ url })); },
    async delete(r) { return entradas.delete(chave(r)); },
  };
  const caches = {
    async open() { return cache; },
    async match(r) { return cache.match(r); },
    async keys() { return ["nerd-do-campo-1.115.0"]; },
    async delete() { return true; },
  };
  const self = {
    addEventListener: (nome, fn) => { ouvintes[nome] = fn; },
    skipWaiting() {}, clients: { claim: async () => {} },
  };
  const fetchNorm = (r) => fetchFalso(typeof r === "string" ? { url: chave(r), method: "GET" } : r);
  vm.runInNewContext(FONTE, { self, caches, fetch: fetchNorm, URL, console, setTimeout });
  const dispararFetch = (url, mode = "cors", method = "GET") => {
    let promessa = null;
    ouvintes.fetch({ request: { url, mode, method },
      respondWith: (p) => { promessa = p; } });
    return promessa;
  };
  return { ouvintes, entradas, dispararFetch };
}

test("install: 404 num estatico nao reprova o precache (allSettled)", async () => {
  const { ouvintes, entradas } = montarSw(async (req) => {
    if (req.url.endsWith("/logo.webp")) return resp("nao", false);
    if (req.url.endsWith("/asset-manifest.json"))
      return resp(JSON.stringify({ entrypoints: ["static/js/main.js"] }));
    return resp("ok:" + req.url);
  });
  let instalacao;
  ouvintes.install({ waitUntil: (p) => { instalacao = p; } });
  await instalacao;
  assert.ok(entradas.has("https://app.exemplo/index.html"));
  assert.ok(entradas.has("https://app.exemplo/static/js/main.js"));
  assert.ok(!entradas.has("https://app.exemplo/logo.webp"));
});

test("navegacao lenta com cache responde cache; rede tardia atualiza", async () => {
  let liberar;
  const { entradas, dispararFetch } = montarSw(
    () => new Promise((r) => { liberar = () => r(resp("novo")); }));
  entradas.set("https://app.exemplo/admin", resp("cacheado"));
  const r = await dispararFetch("https://app.exemplo/admin", "navigate");
  assert.equal(r.corpo, "cacheado");
  liberar();
  await espera(10);
  assert.equal(entradas.get("https://app.exemplo/admin").corpo, "novo");
});

test("JS lento sem cache espera a rede em vez de falhar no prazo", async () => {
  const { dispararFetch } = montarSw(async () => { await espera(80); return resp("chunk"); });
  const r = await dispararFetch("https://app.exemplo/static/js/x.js");
  assert.equal(r.corpo, "chunk");
});

test("offline: navegacao cai p/ shell; chunk sem cache reprova", async () => {
  const { entradas, dispararFetch } = montarSw(async () => { throw new Error("sem rede"); });
  entradas.set("https://app.exemplo/index.html", resp("shell"));
  const r = await dispararFetch("https://app.exemplo/admin", "navigate");
  assert.equal(r.corpo, "shell");
  await assert.rejects(
    dispararFetch("https://app.exemplo/static/js/x.js"), /offline/);
});

test("teto de JS/CSS runtime e de estaticos poda os mais antigos", async () => {
  const { entradas, dispararFetch } = montarSw(async (req) => resp("ok:" + req.url));
  entradas.set("https://app.exemplo/index.html", resp("shell"));
  for (const n of ["a", "b", "c"])
    await dispararFetch(`https://app.exemplo/static/js/${n}.js`);
  await espera(10);
  const js = [...entradas.keys()].filter((u) => u.endsWith(".js"));
  assert.equal(js.length, 2);
  assert.ok(!js.some((u) => u.endsWith("/a.js")));
  for (const n of ["a", "b", "c"])
    await dispararFetch(`https://app.exemplo/foto-${n}.webp`);
  await espera(10);
  const fotos = [...entradas.keys()].filter((u) => u.endsWith(".webp"));
  assert.equal(fotos.length, 2);
  assert.ok(entradas.has("https://app.exemplo/index.html")); // shell nunca poda
});

test("POST nao intercepta e Supabase nunca cacheia", async () => {
  const { entradas, dispararFetch } = montarSw(async () => resp("api"));
  assert.equal(dispararFetch("https://app.exemplo/x", "cors", "POST"), null);
  const r = await dispararFetch("https://xyz.supabase.co/rest/v1/time");
  assert.equal(r.corpo, "api");
  await espera(10);
  assert.equal(entradas.size, 0);
});

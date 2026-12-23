// v1.117: apoio do smoke de navegador. A API e interceptada na
// rede: o build do E2E aponta p/ https://e2e.supabase.co (host que
// nao existe) e cada cenario declara as respostas que espera.
// Chamada nao declarada responde 500 e fica registrada -- tela que
// passa a depender de endpoint novo quebra o smoke em vez de passar
// em silencio. Recurso externo (fonte/analytics) e abortado: o
// smoke e hermetico e nao depende de rede de terceiro.
const { expect } = require("@playwright/test");

const HOST_API = "e2e.supabase.co";

// rotas: { "rpc/confirmacao_dados": { corpo } | { status, corpo } | (req) => ... }
// Devolve a lista de chamadas { metodo, caminho, corpo } p/ assert.
async function mockApi(page, rotas = {}) {
  const chamadas = [];
  // context.route (nao page.route): o service worker intercepta GET
  // da API e reemite o fetch dele -- page.route nao ve essa chamada
  // e o mock furava depois que o SW assumia a pagina (v1.120, fluxo
  // autenticado: login POST passava, leituras GET morriam no DNS).
  await page.context().route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") {
      return route.continue();
    }
    if (url.hostname !== HOST_API) return route.abort();
    const caminho = url.pathname.replace(/^\/rest\/v1\//, "").replace(/^\/auth\/v1\//, "auth/");
    let corpoReq = null;
    try { corpoReq = route.request().postDataJSON(); } catch { /* sem corpo JSON */ }
    chamadas.push({ metodo: route.request().method(), caminho, corpo: corpoReq, busca: url.search });
    const chave = Object.keys(rotas).find((k) => caminho === k || caminho.startsWith(k));
    if (!chave) {
      return route.fulfill({
        status: 500, contentType: "application/json",
        body: JSON.stringify({ message: `e2e: rota nao declarada ${caminho}` }),
      });
    }
    const def = typeof rotas[chave] === "function"
      ? rotas[chave]({ metodo: route.request().method(), caminho, corpo: corpoReq, busca: url.search })
      : rotas[chave];
    return route.fulfill({
      status: def.status || 200,
      contentType: "application/json",
      body: JSON.stringify(def.corpo ?? {}),
    });
  });
  return chamadas;
}

// Erro de JS nao tratado na pagina reprova o cenario no fim.
function coletarErros(page) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e?.message || e)));
  return () => expect(erros, "erros de JS nao tratados na pagina").toEqual([]);
}

module.exports = { mockApi, coletarErros };

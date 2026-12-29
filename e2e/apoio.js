// v1.117: apoio do smoke de navegador. A API e interceptada na
// rede: o build do E2E aponta p/ https://e2e.supabase.co (host que
// nao existe) e cada cenario declara as respostas que espera.
// Chamada nao declarada responde 500 e fica registrada -- tela que
// passa a depender de endpoint novo quebra o smoke em vez de passar
// em silencio (v1.124: coletarErros reprova >=500/console.error,
// match de rota e EXATO -- prefixo casava rota errada). Recurso
// externo (fonte/analytics) e abortado: o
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
    const chave = Object.prototype.hasOwnProperty.call(rotas, caminho) ? caminho : null;
    if (!chave) {
      return route.fulfill({
        status: 500, contentType: "application/json",
        body: JSON.stringify({ message: `e2e: rota nao declarada ${caminho}` }),
      });
    }
    const def = typeof rotas[chave] === "function"
      ? rotas[chave]({ metodo: route.request().method(), caminho, corpo: corpoReq, busca: url.search })
      : rotas[chave];
    // v1.132 (cruzamento M3): mock confere a PERGUNTA, nao so devolve
    // corpo -- metodo/select/filtro errados reprovam (500 registrado)
    // em vez de passar com o mesmo corpo. espera: { metodo,
    // select_contem: [..], busca_contem: [..] }.
    if (def.espera) {
      const busca = decodeURIComponent(url.search);
      const metodoOk = !def.espera.metodo
        || route.request().method() === def.espera.metodo;
      const selectOk = (def.espera.select_contem || [])
        .every((trecho) => busca.includes(trecho));
      const buscaOk = (def.espera.busca_contem || [])
        .every((trecho) => busca.includes(trecho));
      if (!metodoOk || !selectOk || !buscaOk) {
        return route.fulfill({
          status: 500, contentType: "application/json",
          body: JSON.stringify({ message:
            `e2e: pergunta fora do esperado ${caminho}${busca}` }),
        });
      }
    }
    // v1.132 (M3): paginacao de verdade -- def.paginas = [lote1,
    // lote2...] responde por offset da query com content-range,
    // igual ao PostgREST; tela que nao pagina nao ve o lote 2.
    let corpo = def.corpo ?? {};
    const cabecalhos = { ...(def.cabecalhos || {}) };
    if (Array.isArray(def.paginas)) {
      const params = new URLSearchParams(url.search);
      const offset = Number(params.get("offset") || 0);
      const limite = Number(params.get("limit") || def.paginas[0].length);
      const todos = def.paginas.flat();
      corpo = todos.slice(offset, offset + limite);
      cabecalhos["content-range"] =
        `${offset}-${offset + corpo.length - 1}/${todos.length}`;
    }
    return route.fulfill({
      status: def.status || 200,
      contentType: "application/json",
      headers: cabecalhos,
      body: JSON.stringify(corpo),
    });
  });
  return chamadas;
}

// v1.124 (cruzamento M4): erro de JS, console.error, resposta
// >=500 (API mockada ou servidor local -- rota nao declarada
// responde 500) e request falhada da API/local reprovam o cenario.
// Antes so pageerror: tela que tolerava o 500 passava verde.
// Recurso externo abortado de proposito nao conta (hermetico).
function coletarErros(page) {
  const erros = [];
  page.on("pageerror", (e) => erros.push(`pageerror: ${e?.message || e}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    // recurso externo abortado de proposito (fonte/analytics)
    // gera console.error generico; o que reprova e erro da
    // pagina/API local (500 da API tem entrada propria acima).
    const origem = msg.location()?.url || "";
    if (origem && !origem.includes("127.0.0.1") && !origem.includes(HOST_API)) return;
    if (!origem && msg.text().includes("ERR_FAILED")) return;
    // "Failed to load resource" duplica o HTTP (capturado acima
    // se >=500); 400 esperado (login errado) nao e erro de pagina.
    if (msg.text().startsWith("Failed to load resource")) return;
    erros.push(`console.error: ${msg.text()}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) erros.push(`HTTP ${res.status()}: ${res.url()}`);
  });
  page.on("requestfailed", (req) => {
    const url = new URL(req.url());
    if (url.hostname === HOST_API || url.hostname === "127.0.0.1") {
      erros.push(`request falhou: ${req.method()} ${req.url()} ${req.failure()?.errorText || ""}`);
    }
  });
  return () => expect(erros, "erros na pagina (JS/console/500/rede)").toEqual([]);
}

module.exports = { mockApi, coletarErros };

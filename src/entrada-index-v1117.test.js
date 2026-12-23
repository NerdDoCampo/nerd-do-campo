/**
 * v1.117 (auditoria v1.115 cruzamento M4): src/index.js estava em
 * 0% -- a fiacao que decide tela/erro/SW/analytics nao tinha teste
 * direto (a decisao em entrada.js tinha). Aqui a fiacao roda de
 * verdade com as telas mockadas na fronteira do lazy: roteamento
 * por pathname/hash, titulo, skip-link, Error Boundary (fatal x
 * chunk offline), monitor de erros (dedup/cota/ruido/demo/token
 * fora do log), registro do SW e analytics fora do dominio oficial.
 */
import React, { act } from "react";
import { assentar, esperarAte } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

// Comportamento das telas mockadas, controlado por teste.
const mockTela = { erro: null };
jest.mock("./supabaseConfig", () => ({
  SUPABASE_URL: "https://api.teste",
  SUPABASE_KEY: "anon-teste",
  SUPABASE_CONFIGURADO: true,
}));
const mockCriarTela = (nome) => {
  const ReactMock = require("react");
  return {
    __esModule: true,
    default: function TelaMock() {
      if (mockTela.erro) throw mockTela.erro;
      return ReactMock.createElement("main", { id: "conteudo" },
        ReactMock.createElement("h1", null, `tela-${nome}`));
    },
  };
};
jest.mock("./App", () => mockCriarTela("app"));
jest.mock("./Admin", () => mockCriarTela("admin"));
jest.mock("./Super", () => mockCriarTela("super"));
jest.mock("./RecuperarSenha", () => mockCriarTela("recuperar"));
jest.mock("./Confirmar", () => mockCriarTela("confirmar"));
jest.mock("./Craque", () => mockCriarTela("craque"));
jest.mock("./Conheca", () => mockCriarTela("conheca"));

let renderCapturado = null;
let containerRaiz = null;
jest.mock("react-dom/client", () => ({
  createRoot: (container) => {
    containerRaiz = container;
    return { render: (elemento) => { renderCapturado = elemento; } };
  },
}));

async function importarEntrada(rota) {
  jest.resetModules();
  renderCapturado = null;
  document.body.innerHTML = '<div id="root"></div>';
  window.history.replaceState(null, "", rota);
  const modulo = await import("./index");
  expect(containerRaiz).toBe(document.getElementById("root"));
  expect(renderCapturado).toBeTruthy();
  // renderiza de verdade a arvore capturada (StrictMode > ErroFatal >
  // Suspense > tela lazy) num root real
  const { createRoot } = jest.requireActual("react-dom/client");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(renderCapturado); });
  await assentar(container);
  return { modulo, container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}

describe("v1.117 fiacao do index.js (M4)", () => {
  const fetchOriginal = global.fetch;
  let erroConsole;
  beforeEach(() => {
    mockTela.erro = null;
    sessionStorage.clear(); localStorage.clear();
    global.fetch = jest.fn(async () => ({ ok: true, status: 201, text: async () => "" }));
    erroConsole = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    global.fetch = fetchOriginal;
    erroConsole.mockRestore();
    document.body.innerHTML = "";
    delete window.__ndcAnalytics;
  });

  test.each([
    ["/", "tela-app"],
    ["/admin", "tela-admin"],
    ["/super", "tela-super"],
    ["/conheca", "tela-conheca"],
    ["/confirmar?t=abc", "tela-confirmar"],
    ["/craque?t=abc", "tela-craque"],
    ["/#access_token=xyz&type=recovery", "tela-recuperar"],
  ])("rota %s monta %s com titulo da rota", async (rota, esperado) => {
    const { container, desmontar } = await importarEntrada(rota);
    await esperarAte(() => container.textContent.includes(esperado));
    expect(document.title).toMatch(/Nerd do Campo/);
    desmontar();
  });

  test("rota desconhecida monta 404 com saidas e skip-link foca o conteudo", async () => {
    const { container, desmontar } = await importarEntrada("/nao-existe");
    await esperarAte(() => container.textContent.includes("Página não encontrada"));
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("/");
    expect(links).toContain("/conheca");
    const skip = container.querySelector(".ndc-skip-link");
    expect(skip).toBeTruthy();
    await act(async () => { skip.click(); });
    expect(document.activeElement).toBe(container.querySelector("#conteudo"));
    desmontar();
  });

  test("erro de render vira tela fatal com recarregar e loga origem render", async () => {
    mockTela.erro = new Error("boom de render v1117");
    const { container, desmontar } = await importarEntrada("/conheca");
    await esperarAte(() => container.textContent.includes("Algo deu errado"));
    expect([...container.querySelectorAll("button")]
      .some((b) => b.textContent.includes("Recarregar"))).toBe(true);
    const logs = global.fetch.mock.calls
      .filter(([u]) => String(u).includes("/rest/v1/log_erro"))
      .map(([, opts]) => JSON.parse(opts.body));
    // window.onerror e componentDidCatch disputam; o dedup mantem o
    // primeiro -- o que importa e o erro registrado uma vez so.
    expect(logs.some((l) => l.mensagem.includes("boom de render v1117")
      && ["render", "window.onerror"].includes(l.origem))).toBe(true);
    desmontar();
  });

  test("erro de chunk offline nao e tela fatal: mensagem propria com tentar de novo", async () => {
    mockTela.erro = new Error("Loading chunk 42 failed");
    const { container, desmontar } = await importarEntrada("/admin");
    await esperarAte(() => container.textContent.length > 20);
    expect(container.textContent).not.toContain("Algo deu errado");
    expect(container.textContent).toMatch(/Nova versão|Sem conexão/);
    desmontar();
  });

  test("reportarErro: dedup, ruido de extensao, cota e token fora do log", async () => {
    const { modulo, desmontar } = await importarEntrada("/confirmar?t=TOKEN-SECRETO");
    const { reportarErro } = modulo;
    reportarErro("falha v1117 um", "stack", "teste");
    reportarErro("falha v1117 um", "stack", "teste"); // dedup
    reportarErro("window.ethereum is undefined", "", "teste"); // ruido
    let logs = global.fetch.mock.calls.filter(([u]) => String(u).includes("log_erro"));
    expect(logs).toHaveLength(1);
    const corpo = JSON.parse(logs[0][1].body);
    expect(corpo.app).toBe("confirmar");
    expect(corpo.url).not.toContain("TOKEN-SECRETO");
    expect(corpo.origem).toBe("teste");
    // cota de 5 por sessao: mais 6 erros distintos, so 4 entram
    for (let i = 2; i <= 7; i++) reportarErro(`falha v1117 ${i}`, "", "teste");
    logs = global.fetch.mock.calls.filter(([u]) => String(u).includes("log_erro"));
    expect(logs).toHaveLength(5);
    desmontar();
  });

  test("reportarErro: sessao demo nao polui o log do Super", async () => {
    const { modulo, desmontar } = await importarEntrada("/admin");
    const payload = btoa(JSON.stringify({ email: "vemtestar@nerddocampo.com.br" }))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    sessionStorage.setItem("ndc_token", `cabecalho.${payload}.assinatura`);
    modulo.reportarErro("erro da demo v1117", "", "teste");
    expect(global.fetch.mock.calls.filter(([u]) => String(u).includes("log_erro")))
      .toHaveLength(0);
    desmontar();
  });

  test("service worker registra no load; analytics nao carrega fora do dominio oficial", async () => {
    const register = jest.fn(async () => ({}));
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register }, configurable: true,
    });
    const { desmontar } = await importarEntrada("/conheca");
    await act(async () => { window.dispatchEvent(new Event("load")); });
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
    expect(window.__ndcAnalytics).toBeFalsy();
    desmontar();
  });
});

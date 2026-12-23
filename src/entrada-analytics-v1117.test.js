/**
 * v1.117 (M4): analytics so no dominio oficial, rota publica e sem
 * sessao -- a fiacao do index.js nesse cenario (o cenario fora do
 * dominio esta em entrada-index-v1117.test.js). O jsdom do CRA nao
 * aceita URL por docblock, entao o location e simulado na fronteira.
 */
import { act } from "react";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
jest.mock("./supabaseConfig", () => ({
  SUPABASE_URL: "https://api.teste",
  SUPABASE_KEY: "anon-teste",
  SUPABASE_CONFIGURADO: true,
}));
jest.mock("./Conheca", () => {
  const ReactMock = require("react");
  return {
    __esModule: true,
    default: () => ReactMock.createElement("main", { id: "conteudo" }, "conheca-mock"),
  };
});
let renderCapturado = null;
jest.mock("react-dom/client", () => ({
  createRoot: () => ({ render: (elemento) => { renderCapturado = elemento; } }),
}));

async function importarEntrada() {
  jest.resetModules();
  renderCapturado = null;
  document.body.innerHTML = '<div id="root"></div>';
  document.head.innerHTML = "";
  const urlOficial = new URL("https://nerddocampo.com.br/conheca?utm=teste");
  Object.defineProperty(window, "location", {
    value: { pathname: urlOficial.pathname, hash: urlOficial.hash,
      hostname: urlOficial.hostname, href: urlOficial.href,
      search: urlOficial.search, origin: urlOficial.origin,
      reload: () => {}, assign: () => {}, replace: () => {} },
    configurable: true,
  });
  delete window.__ndcAnalytics;
  delete window.dataLayer;
  delete window.gtag;
  await import("./index");
  const { createRoot } = jest.requireActual("react-dom/client");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(renderCapturado); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}

describe("v1.117 analytics no dominio oficial (M4)", () => {
  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    global.fetch = jest.fn(async () => ({ ok: true, status: 201, text: async () => "" }));
  });
  afterEach(() => { document.body.innerHTML = ""; });

  test("rota publica sem sessao carrega gtag com page_view sanitizado", async () => {
    const { desmontar } = await importarEntrada();
    expect(window.__ndcAnalytics).toBe(true);
    const script = document.querySelector('script[src*="googletagmanager"]');
    expect(script).toBeTruthy();
    expect(script.async).toBe(true);
    const eventos = (window.dataLayer || []).map((a) => Array.from(a));
    const config = eventos.find((e) => e[0] === "config");
    expect(config).toBeTruthy();
    expect(config[2].send_page_view).toBe(false);
    expect(config[2].page_location).toContain("nerddocampo.com.br/conheca");
    expect(config[2].page_location).not.toContain("utm");
    desmontar();
  });

  test("com sessao logada nao carrega analytics nem no dominio oficial", async () => {
    sessionStorage.setItem("ndc_token", "token-de-teste");
    const { desmontar } = await importarEntrada();
    expect(window.__ndcAnalytics).toBeFalsy();
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
    desmontar();
  });
});

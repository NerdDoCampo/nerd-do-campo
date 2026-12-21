/**
 * Smoke de render das entradas (v1.89): home, Conheca, login e links
 * invalidos com fetch mockado, no padrao createRoot+act existente.
 * Comportamento real: diretorio sem time interno/demo, vitrine com
 * imagem casando com o titulo, link invalido com saida.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import Conheca from "./Conheca";
import Confirmar from "./Confirmar";
import Craque from "./Craque";
import { IdiomaProvider } from "./i18n";
import { Login } from "./admin/compartilhado";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const timeBase = (id, nome, extra = {}) => ({
  id_time: id, nome, escudo_url: null, id_campo: null, data_fundacao: "2020-01-01",
  publico: true, id_tipo_time: 1, id_cidade_sede: null, status: "Ativo", interno: false,
  destaque: false, temporada: [{ id_temporada: id, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31", publico: true }],
  ...extra,
});
function mockFetch() {
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("config_sistema")) return respostaJson([{ valor: u.includes("cadastro") ? "true" : "false" }]);
    if (u.includes("/time?")) return respostaJson([
      timeBase(1, "Time Real FC"),
      timeBase(2, "TESTE AUDITORIA - APAGAR", { interno: true }),
      timeBase(3, "[DEMO] Futebol de Campo 1"),
      timeBase(4, "Time Inativo FC", { status: "Inativo" }),
    ]);
    if (u.includes("rpc/")) return respostaJson({ erro: "link_invalido" });
    return respostaJson([]);
  });
}
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(elemento); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}

describe("entradas renderizam (v1.89)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { mockFetch(); window.history.replaceState(null, "", "/"); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("home lista time real e esconde interno, demo e inativo", async () => {
    const { container, desmontar } = await montar(<App />);
    expect(container.textContent).toContain("Time Real FC");
    expect(container.textContent).not.toContain("TESTE AUDITORIA");
    expect(container.textContent).not.toContain("[DEMO]");
    expect(container.textContent).not.toContain("Time Inativo FC");
    // vitrine: sem imagem trocada (calendario/eventos sem captura = placeholder)
    const imgs = [...container.querySelectorAll("img")].map(i => i.getAttribute("src"));
    expect(imgs).not.toContain("/recurso-estatisticas.webp");
    expect(imgs).not.toContain("/recurso-whatsapp.webp");
    expect(imgs).toContain("/recurso-presenca.webp");
    expect(imgs).toContain("/recurso-financeiro.webp");
    desmontar();
  });

  test("conheca renderiza com CTA de cadastro", async () => {
    const { container, desmontar } = await montar(<Conheca />);
    expect(container.textContent).toContain("Criar meu time grátis");
    desmontar();
  });

  test("login renderiza e vitrine casa titulo com imagem", async () => {
    const { container, desmontar } = await montar(
      <IdiomaProvider><Login onLogin={() => {}} /></IdiomaProvider>
    );
    expect(container.querySelector('input[type="email"], input[name="email"]')).not.toBeNull();
    const porAlt = {};
    container.querySelectorAll("img").forEach(i => { porAlt[i.alt] = i.getAttribute("src"); });
    expect(porAlt["Ficha completa da partida"]).toBe("/recurso-presenca.webp");
    expect(porAlt["Financeiro robusto"]).toBe("/recurso-financeiro.webp");
    expect(porAlt["Calendário e adversários"]).toBeUndefined();
    expect(porAlt["Eventos e venda de cartões"]).toBeUndefined();
    desmontar();
  });

  test("confirmar sem token orienta e oferece saida", async () => {
    window.history.replaceState(null, "", "/confirmar");
    const { container, desmontar } = await montar(<Confirmar />);
    expect(container.textContent).toContain("Peça um novo link");
    expect(container.querySelector('a[href="/conheca"]')).not.toBeNull();
    desmontar();
  });

  test("confirmar com falha de rede oferece tentar de novo, sem culpar o link (v1.90)", async () => {
    window.history.replaceState(null, "", "/confirmar?t=abc");
    global.fetch = jest.fn(async () => { throw new Error("Failed to fetch"); });
    const { container, desmontar } = await montar(<Confirmar />);
    expect(container.textContent).toContain("falha de conexão");
    expect(container.textContent).not.toContain("Peça um novo link");
    const retry = [...container.querySelectorAll("button")].find(b => /Tentar de novo/.test(b.textContent));
    expect(retry).toBeTruthy();
    desmontar();
  });

  test("craque sem token orienta e oferece saida", async () => {
    window.history.replaceState(null, "", "/craque");
    const { container, desmontar } = await montar(<Craque />);
    expect(container.textContent).toContain("Peça um novo link");
    expect(container.querySelector('a[href="/conheca"]')).not.toBeNull();
    desmontar();
  });
});

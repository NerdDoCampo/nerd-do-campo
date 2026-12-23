/**
 * Telas v1.101 (auditoria v1.99 T-1..T-7): testes de COMPORTAMENTO
 * renderizado (nao so string): banner offline acima da barra, tela de
 * chunk offline com retry, URL push/replace sem duplicar, grafico com
 * valor no toque/foco + tabela visivel, toast 44px, soft-404.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { AvisoOffline, TelaChunkOffline } from "./offline";
import { urlComParams, aplicarHistorico, ehErroChunk, abaSuperValida, abaPublicaValida } from "./navegacao";
import { GraficoMensal } from "./admin/financeiro";
import { Toast } from "./admin/compartilhado";
import { classificarRota } from "./regras";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(elemento); });
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}

describe("T-2 helpers de URL/historico", () => {
  test("urlComParams grava, remove com null e preserva hash", () => {
    expect(urlComParams("http://x/admin?modulo=caixa&partida=9#topo", { modulo: "inicio", partida: null }))
      .toBe("/admin?modulo=inicio#topo");
    expect(urlComParams("/admin", { modulo: null })).toBe("/admin");
    expect(urlComParams("/?time=3&aba=gols", { time: null, aba: null })).toBe("/");
  });
  test("aplicarHistorico: push empilha, replace troca, identica nao escreve", () => {
    const chamadas = [];
    const win = {
      location: { pathname: "/admin", search: "?modulo=caixa", hash: "" },
      history: {
        pushState: (...a) => chamadas.push(["push", a[2]]),
        replaceState: (...a) => chamadas.push(["replace", a[2]]),
      },
    };
    expect(aplicarHistorico("push", "/admin?modulo=caixa", win)).toBe(false);
    expect(aplicarHistorico("push", "/admin?modulo=partidas", win)).toBe(true);
    expect(aplicarHistorico("replace", "/admin", win)).toBe(true);
    expect(chamadas).toEqual([["push", "/admin?modulo=partidas"], ["replace", "/admin"]]);
    expect(aplicarHistorico("push", "/x", null)).toBe(false);
  });
  test("abas validas com fallback", () => {
    expect(abaSuperValida("erros")).toBe("erros");
    expect(abaSuperValida("lixo")).toBe("times");
    expect(abaPublicaValida("gols")).toBe(4);
    expect(abaPublicaValida("lixo")).toBe(0);
    expect(abaPublicaValida(null)).toBe(0);
  });
  test("Admin/publico/Super usam irPara/irAba com replace onde manda a auditoria", () => {
    const adm = ler("src/Admin.jsx");
    expect(adm).toContain('irPara(primeiro.id, { modo: "replace" })');
    expect(adm).toContain('irPara("inicio", { modo: "replace" })');
    expect(adm).toContain("abrirPartida");
    expect(adm).toContain("document.title = `${t(MENU_LABEL_KEY[menu]");
    expect(ler("src/App.jsx")).toContain('aplicarHistorico("push", urlComParams(window.location.href, { time: tm?.id_time');
    expect(ler("src/Super.jsx")).toContain("abaSuperValida");
  });
});

describe("T-1 offline", () => {
  const onLineOriginal = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
  afterEach(() => {
    if (onLineOriginal) Object.defineProperty(window.navigator, "onLine", onLineOriginal);
  });
  test("banner neutro acima da barra inferior, some quando volta a conexao", async () => {
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    const { container, desmontar } = await montar(<IdiomaProvider><AvisoOffline /></IdiomaProvider>);
    const banner = container.querySelector('[role="alert"]');
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain("Sem conexão — confira sua internet.");
    expect(banner.textContent).not.toContain("já carregou");
    expect(banner.className).toContain("ndc-aviso-offline");
    expect(banner.querySelector("style").textContent).toContain("bottom:calc(88px + env(safe-area-inset-bottom))");
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    desmontar();
  });
  test("texto neutro e chaves novas nos 3 idiomas", () => {
    for (const dic of [PT, EN, ES]) {
      expect(dic["comum.sem_conexao"]).toBeTruthy();
      expect(dic["comum.offline_titulo"]).toBeTruthy();
      expect(dic["comum.offline_texto"]).toBeTruthy();
      expect(dic["relfin.ver_valores"]).toBeTruthy();
      expect(dic["relfin.ocultar_valores"]).toBeTruthy();
    }
    expect(PT["comum.sem_conexao"]).not.toContain("carregou");
  });
  test("ehErroChunk reconhece falha de pacote lazy e nao erro comum", () => {
    expect(ehErroChunk(Object.assign(new Error("Loading chunk admin-caixa failed"), { name: "ChunkLoadError" }))).toBe(true);
    expect(ehErroChunk(new Error("Failed to fetch dynamically imported module"))).toBe(true);
    expect(ehErroChunk(new Error("Importing a module script failed"))).toBe(true);
    expect(ehErroChunk(new Error("cannot read property x"))).toBe(false);
    expect(ehErroChunk(null)).toBe(false);
  });
  test("tela de chunk offline: botao e evento online disparam retry", async () => {
    const tentar = jest.fn();
    const { container, desmontar } = await montar(<IdiomaProvider><TelaChunkOffline onTentar={tentar} /></IdiomaProvider>);
    // v1.115 (B-T8): online -> texto de nova versao (teste anterior
    // deixou onLine=false; declara o estado em vez de herdar)
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(container.textContent).toContain(PT["comum.nova_versao_titulo"]);
    await act(async () => { container.querySelector("button").click(); });
    expect(tentar).toHaveBeenCalledTimes(2);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(tentar).toHaveBeenCalledTimes(3);
    desmontar();
  });
  test("sw: precache de chunks do manifesto, cache.put so ok, teto de estaticos", () => {
    const sw = ler("public/sw.js");
    expect(sw).toContain("asset-manifest.json");
    expect(sw).toContain("Promise.allSettled");
    expect(sw).toContain("MAX_ESTATICOS");
    // os dois ramos de cache.put estao guardados por response.ok
    expect(sw.match(/response && response\.ok/g)).toHaveLength(2);
  });
});

describe("T-3 grafico financeiro tocavel", () => {
  const tr = (chave, vars) => {
    let txt = PT[chave] || chave;
    for (const [k, v] of Object.entries(vars || {})) txt = txt.replace(`{${k}}`, v);
    return txt;
  };
  test("tocar/focar na barra mostra valor; ver valores abre tabela visivel", async () => {
    const porMes = [["2026-01", { rec: 100, desp: 40 }], ["2026-02", { rec: 50, desp: 80 }]];
    const { container, desmontar } = await montar(
      <GraficoMensal porMes={porMes} maxMes={100} fm={(v) => `R$ ${v}`} fmtMesAno={(ma) => ma} tr={tr} />
    );
    const botoes = [...container.querySelectorAll("button")];
    const barraFev = botoes.find((b) => b.getAttribute("aria-label")?.startsWith("2026-02"));
    expect(barraFev).toBeTruthy();
    expect(container.querySelector('[role="status"]')).toBeNull();
    await act(async () => { barraFev.click(); });
    const status = container.querySelector('[role="status"]');
    expect(status.textContent).toContain("2026-02");
    expect(status.textContent).toContain("R$ 50");
    expect(status.textContent).toContain("R$ 80");
    expect(barraFev.getAttribute("aria-pressed")).toBe("true");
    // foco de teclado tambem mostra
    const barraJan = botoes.find((b) => b.getAttribute("aria-label")?.startsWith("2026-01"));
    await act(async () => { barraJan.focus(); barraJan.dispatchEvent(new Event("focusin", { bubbles: true })); });
    expect(container.querySelector('[role="status"]').textContent).toContain("R$ 100");
    // tabela: fechada sr-only, aberta visivel com os mesmos valores
    const tabela = container.querySelector("table");
    expect(tabela.className).toContain("sr-only");
    const ver = botoes.find((b) => b.textContent.includes("Ver valores"));
    expect(ver.getAttribute("aria-expanded")).toBe("false");
    await act(async () => { ver.click(); });
    expect(ver.getAttribute("aria-expanded")).toBe("true");
    expect(tabela.className).not.toContain("sr-only");
    expect(tabela.textContent).toContain("R$ 100");
    expect(tabela.querySelector('th[scope="row"]')).toBeTruthy();
    desmontar();
  });
});

describe("T-4/T-5/T-6 baratos", () => {
  test("fechar do toast com alvo 44px (renderizado)", async () => {
    const { container, desmontar } = await montar(
      <IdiomaProvider><Toast msg="ok" type="success" onClose={() => {}} /></IdiomaProvider>
    );
    const fechar = container.querySelector("button");
    expect(fechar.style.minWidth).toBe("44px");
    expect(fechar.style.minHeight).toBe("44px");
    desmontar();
  });
  test("pointer:coarse sem limite de largura no index", () => {
    const html = ler("public/index.html");
    expect(html).toContain("@media (pointer: coarse)");
    expect(html).toContain('button[role="switch"]::after');
  });
  test("Super: h2 de secao e os 2 cliques viraram botao", () => {
    const sup = ler("src/Super.jsx");
    expect((sup.match(/<h2/g) || []).length).toBeGreaterThanOrEqual(5);
    expect(sup).toContain("Editar observação interna de");
    expect(sup).not.toContain('<div onClick={() => setEditando(true)}');
    expect(sup).toContain('"aria-label": x.faixa && onVerRisco');
  });
});

describe("T-7 soft-404", () => {
  test("rewrite so das rotas conhecidas de classificarRota", () => {
    const vercel = JSON.parse(ler("vercel.json"));
    const fontes = vercel.rewrites.map((r) => r.source);
    for (const rota of ["admin", "super", "conheca", "confirmar", "craque"]) {
      expect(classificarRota("/" + rota)).toBe(rota);
      expect(fontes).toContain("/" + rota);
      // v1.112 (B-T4): subrota inexistente e 404 de verdade, sem :path*
      expect(fontes).not.toContain(`/${rota}/:path*`);
    }
    // catch-all final serve o shell com status 404 de verdade
    const ultimo = vercel.rewrites[vercel.rewrites.length - 1];
    expect(ultimo).toEqual({ source: "/(.*)", destination: "/index.html", statusCode: 404 });
    expect(classificarRota("/administrador")).toBe("404");
    expect(fontes.some((f) => f.startsWith("/administrador"))).toBe(false);
  });
});

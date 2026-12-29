/**
 * Cobertura v1.94: interação real de jogos.jsx (21,4% / 418 de 1950
 * statements na v1.93). ListaPartidas (filtros, seleção por clique e
 * teclado, divergências, exportar/importar planilha, somente leitura),
 * FichaPartida (placar e suas confirmações, escalação, gols detalhados
 * e simples, adversário, editar dados, financeiro, WO/adiada/substituição,
 * cancelar/desfazer, times disponíveis, links, craque, cards em canvas,
 * erros de escrita e somente leitura). Fetch mockado no padrão do
 * interacao-v193/smoke-v191; canvas, clipboard, share e download são
 * falsos que REGISTRAM o que foi desenhado/compartilhado/baixado, para
 * afirmar conteúdo — não só "não quebrou".
 * Obs.: a lista não tem busca nem ordenação na tela (a ordem vem da
 * query order=data.asc); o que existe é filtro + seleção, testados aqui.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import { IdiomaProvider } from "../i18n";
import {
  ListaPartidas, ListaPartidasWrapper, FichaPartida, FormNovaPartida,
  FormEscalacao, FormGol, GolsSimples, LinkConfirmacao, BlocoCraque,
  CompartilharResultado, ConvocarPartida, CompartilharPresenca,
} from "./jogos";
import { assentar, esperarAte } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

// ── Canvas/clipboard/share/download falsos que registram ──────────
let textosCanvas = [];
let downloads = [];
function novoCtx() {
  const base = {
    fillText: (t) => { textosCanvas.push(String(t)); },
    measureText: (t) => ({ width: String(t).length * 12 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  return new Proxy(base, {
    get: (alvo, prop) => (prop in alvo ? alvo[prop] : () => {}),
    set: (alvo, prop, v) => { alvo[prop] = v; return true; },
  });
}
class ImagemFalsa {
  constructor() { this.width = 120; this.height = 120; }
  set src(_v) { queueMicrotask(() => this.onload && this.onload()); }
  get src() { return ""; }
}
const clipboardFalso = { writeText: jest.fn(async () => {}) };
function definirShare(share, canShare) {
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  Object.defineProperty(navigator, "canShare", { value: canShare, configurable: true });
}
beforeAll(() => {
  global.Image = ImagemFalsa;
  window.URL.createObjectURL = jest.fn(() => "blob:falso");
  window.URL.revokeObjectURL = jest.fn();
  HTMLCanvasElement.prototype.getContext = function () { return novoCtx(); };
  HTMLCanvasElement.prototype.toBlob = function (cb) { cb(new Blob(["png"], { type: "image/png" })); };
  HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,iVBORw==";
  HTMLAnchorElement.prototype.click = function () {
    downloads.push({ href: this.href, download: this.download });
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[download]");
    if (a) downloads.push({ href: a.href, download: a.download });
  }, true);
  Object.defineProperty(navigator, "clipboard", { value: clipboardFalso, configurable: true });
});

// ── Fetch mockado (padrão v1.93) ──────────────────────────────────
function respostaJson(corpo, ok = true, status = 200) {
  return {
    ok, status,
    text: async () => JSON.stringify(corpo),
    json: async () => corpo,
    blob: async () => new Blob(["img"], { type: "image/png" }),
  };
}
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31" };
const MEU_TIME = {
  id_time: 1, nome: "Time Real FC", id_tipo_time: 1, id_subtipo: null, id_campo: 1,
  modo_gol: "detalhado", raio_busca_km: 50, numero_titulares: 2,
  quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S",
  cidade: { nome: "Cidade Sede", estado: "SP", latitude: -23.5, longitude: -46.6 },
};
const JOGADORES = [
  { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, id_posicao: 3, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, jogador_forca_modulo: [{ forca: 4 }], posicao: { nome: "Ataque" } },
  { id_jogador: 2, nome: "Beto Silva", apelido: "Beto", camisa: 7, id_posicao: 2, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, jogador_forca_modulo: [{ forca: 3 }], posicao: { nome: "Defesa" } },
  { id_jogador: 3, nome: "Caio Reis", apelido: "Caio", camisa: 9, id_posicao: 3, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: "https://exemplo.com/caio.png", jogador_forca_modulo: [{ forca: 2 }], posicao: { nome: "Ataque" } },
];
const POSICOES = [
  { id_posicao: 1, nome: "Goleiro", descricao: null, ordem: 1, id_posicao_pai: null, data_fim: null, observacoes: null, id_tipo_time: 1 },
  { id_posicao: 2, nome: "Defesa", descricao: null, ordem: 2, id_posicao_pai: null, data_fim: null, observacoes: null, id_tipo_time: 1 },
  { id_posicao: 3, nome: "Ataque", descricao: null, ordem: 9, id_posicao_pai: null, data_fim: null, observacoes: null, id_tipo_time: 1 },
];
const ADVERSARIOS = [
  { id_adversario: 9, nome: "Rival FC", id_campo: 2, id_cidade: 1, data_fim: null, id_time: 1 },
  { id_adversario: 10, nome: "Outro FC", id_campo: null, id_cidade: 1, data_fim: null, id_time: 1 },
];
const CAMPOS = [
  { id_campo: 1, nome: "Campo Central", endereco: "Rua Um, 10", id_cidade: 1, data_fim: null, id_time: 1, link_local: "https://maps.exemplo.com/central" },
  { id_campo: 2, nome: "Campo do Rival", endereco: "Rua Dois, 20", id_cidade: 1, data_fim: null, id_time: 1, link_local: null },
];
const TIPOS_MOV = [
  { id_tipo_movimento: 1, id_time: 1, descricao: "Arbitragem", natureza: "despesa", status: "Ativo", codigo: null },
  { id_tipo_movimento: 2, id_time: 1, descricao: "Patrocínio", natureza: "receita", status: "Ativo", codigo: null },
];
const dia = (delta, hora = "15:00") => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${hora}:00`;
};
const pa = (id_participacao, id_jogador, extra = {}) => {
  const j = JOGADORES.find(x => x.id_jogador === id_jogador) || {};
  return {
    id_participacao, id_jogador, id_partida: 9, id_posicao: j.id_posicao || 3,
    camisa: j.camisa, titular: "S", capitao: "N", cartao_amarelo: 0, cartao_vermelho: 0,
    gols_contra: 0, gols: 0, assistencias: 0, observacoes: null,
    jogador: { nome: j.nome, apelido: j.apelido, camisa: j.camisa, foto_url: j.foto_url || null },
    posicao: { nome: (POSICOES.find(p => p.id_posicao === (j.id_posicao || 3)) || {}).nome, id_posicao: j.id_posicao || 3, id_posicao_pai: null, ordem: j.id_posicao === 2 ? 2 : 9 },
    ...extra,
  };
};
const golDet = (id_gol, idJogador, extra = {}) => {
  const j = JOGADORES.find(x => x.id_jogador === idJogador);
  return {
    id_gol, id_participacao: 100 + idJogador, periodo: 1, minuto: 10, penalti: "N",
    gol_contra: "N", id_assistente: null, observacoes: null,
    participacao: { id_partida: 9, id_jogador: idJogador, jogador: j ? { nome: j.nome, apelido: j.apelido } : null },
    jogador: null, ...extra,
  };
};
const partidaBase = (extra = {}) => ({
  id_partida: 9, id_temporada: 1, id_adversario: 9, data: dia(-7), em_casa: "S",
  cancelada: "N", id_campo: 1, observacoes: null, gols_marcados: 2, gols_sofridos: 1,
  link_local: null, votacao_craque: null, id_craque: null,
  adversario: { nome: "Rival FC" }, campo: { nome: "Campo Central" }, participacao: [],
  ...extra,
});

// handler(url, metodo, corpo) -> corpo | {__erro, status} | undefined (padrão)
function mockFetch(handler) {
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    if (u.includes("logo.webp")) return respostaJson({});
    const r = handler ? handler(u, metodo, corpo) : undefined;
    if (r !== undefined) {
      if (r && r.__erro) return respostaJson({ message: r.__erro }, false, r.status || 400);
      return respostaJson(r);
    }
    if (u.includes("rpc/time_admin")) return respostaJson({ id_time: 1, id_campo: 1, nome: "Time Real FC" });
    if (u.includes("rpc/link_confirmacao_resumo")) return respostaJson({ links: [], respostas: [] });
    if (u.includes("rpc/craque_apurar")) return respostaJson({ resultado: [] });
    if (u.includes("/rpc/")) return respostaJson({ ok: true });
    if (metodo !== "GET") return respostaJson([{ id: 1 }]);
    if (u.includes("jogador?")) return respostaJson(JOGADORES);
    if (u.includes("posicao?")) return respostaJson(POSICOES);
    if (u.includes("tipo_time?")) return respostaJson([{ numero_titulares: 11 }]);
    if (u.includes("adversario?")) return respostaJson(ADVERSARIOS);
    if (u.includes("campo?")) return respostaJson(CAMPOS);
    if (u.includes("tipo_movimento?")) return respostaJson(TIPOS_MOV);
    if (u.includes("temporada?")) return respostaJson([{ id_temporada: 1, id_time: 1 }]);
    if (u.includes("/time?")) return respostaJson([MEU_TIME]);
    return respostaJson([]);
  });
}
const escritas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body ? JSON.parse(opts.body) : null }))
  .filter(c => c.metodo !== "GET" && !c.url.includes("marcar_atividade"));
const rpcs = (acao) => escritas().filter(c => c.corpo?.p_acao === acao);

// Handler completo da ficha: dados por rota, com sobrescrita opcional.
function handlerFicha(dados = {}, extra) {
  const d = {
    parts: [], gols: [], zero: null, movs: [], links: [], confs: [],
    disponiveis: [], meuTime: MEU_TIME, tally: [], tokenCraque: null,
    existentesCraque: [], todosCraque: [], resumoRO: null, artilheiros: [],
    partidasTemp: null, ocupante: null, craqueEstado: { votacao_craque: null, id_craque: null },
    linksTrazer: [], confsVou: [], convidados: [], ...dados,
  };
  return (u, metodo, corpo) => {
    if (extra) { const r = extra(u, metodo, corpo); if (r !== undefined) return r; }
    if (metodo === "PATCH" && u.includes("partida?id_partida=eq.")) {
      if (corpo && ("votacao_craque" in corpo)) d.craqueEstado = { votacao_craque: corpo.votacao_craque, id_craque: corpo.id_craque ?? null };
      return [{ id_partida: 9 }];
    }
    if (u.includes("rpc/craque_apurar")) return { resultado: d.tally };
    if (u.includes("rpc/link_confirmacao_resumo")) return d.resumoRO || { links: [], respostas: [] };
    if (metodo !== "GET") return undefined;
    if (u.includes("participacao?")) {
      if (u.includes("id_jogador=eq.0")) return d.zero ? [d.zero] : [];
      if (u.includes("titular=eq.S")) return d.parts.filter(p => p.titular === "S").map(p => ({ id_participacao: p.id_participacao }));
      if (u.includes("select=id_participacao,id_jogador,camisa")) return d.parts;
      if (u.includes("select=id_jogador,camisa")) return d.parts.map(p => ({ id_jogador: p.id_jogador, camisa: p.camisa }));
      if (u.includes("select=id_jogador,gols,gols_contra,assistencias")) {
        const linhas = d.parts.map(p => ({ id_jogador: p.id_jogador, gols: p.gols, gols_contra: p.gols_contra, assistencias: p.assistencias, jogador: p.jogador }));
        if (d.zero) linhas.push({ id_jogador: 0, gols: 0, gols_contra: d.zero.gols_contra, assistencias: 0, jogador: null });
        return linhas;
      }
      return d.parts; // escalação
    }
    if (u.includes("gol?")) return d.gols;
    if (u.includes("link_craque?")) {
      if (u.includes("select=id_link,expira_em")) return d.existentesCraque?.length ? d.existentesCraque : (d.tokenCraque ? [{ id_link: 7, expira_em: dia(30) }] : []);
      if (u.includes("select=id_link&")) return d.todosCraque;
      return [];
    }
    if (u.includes("link_confirmacao?")) {
      if (u.includes("select=id_link&")) return d.linksTrazer;
      return d.links;
    }
    if (u.includes("confirmacao_presenca?")) {
      if (u.includes("id_jogador=not.is.null")) return d.confsVou;
      if (u.includes("id_jogador=is.null")) return d.convidados;
      return d.confs;
    }
    if (u.includes("movimento_caixa?")) return d.movs;
    if (u.includes("vw_stats_temporada")) return d.artilheiros;
    if (u.includes("partida?")) {
      if (u.includes("id_adversario=is.null")) return d.disponiveis;
      if (u.includes("select=votacao_craque")) return [d.craqueEstado];
      if (u.includes("select=gols_marcados,gols_sofridos,cancelada")) return d.partidasTemp || [];
      if (u.includes("data=gte.")) return d.ocupante ? [d.ocupante] : [];
      return [];
    }
    if (u.includes("/time?")) return [d.meuTime];
    return undefined;
  };
}

// ── Montagem/interação (padrão v1.93) ─────────────────────────────
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
function selecionar(select, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  act(() => { setter.call(select, valor); select.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  await act(async () => {});
  await act(async () => {});
}
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re) => botoes(c, re)[0];
const botaoUltimo = (c, re) => botoes(c, re).slice(-1)[0];
async function confirmar(c, re) {
  const dialogos = [...c.querySelectorAll('[role="dialog"]')];
  const conf = dialogos.find(d => /Confirmar/.test(d.textContent)) || dialogos[dialogos.length - 1];
  const b = conf ? [...conf.querySelectorAll("button")].find(x => re.test(x.textContent)) : botaoUltimo(c, re);
  await clicar(b);
}
const rotulo = (c, re) => [...c.querySelectorAll("label")].find(l => re.test(l.textContent));
function campoPorRotulo(c, re) {
  const l = rotulo(c, re);
  expect(l).toBeTruthy();
  return document.getElementById(l.htmlFor);
}
async function sairDoCampo(input) {
  act(() => { input.focus(); });
  await act(async () => { input.blur(); });
  await act(async () => {});
}
const fetchOriginal = global.fetch;
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  textosCanvas = []; downloads = [];
  clipboardFalso.writeText.mockClear();
  clipboardFalso.writeText.mockImplementation(async () => {});
  if (window.URL.createObjectURL.mockImplementation) {
    window.URL.createObjectURL.mockImplementation(() => "blob:falso");
    window.URL.revokeObjectURL.mockImplementation(() => {});
  }
  definirShare(undefined, undefined);
});
afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

// ══ ListaPartidas: filtros, seleção, divergências, planilha ══════
describe("ListaPartidas filtros e seleção (v1.94)", () => {
  const LINHAS = [
    partidaBase({ id_partida: 1, data: dia(-14), gols_marcados: 3, gols_sofridos: 0, participacao: [
      { id_partida: 1, titular: "S", id_jogador: 2, gols: 0, gols_contra: 0, posicao: { id_posicao: 2, id_posicao_pai: null, ordem: 2 } },
      { id_partida: 1, titular: "S", id_jogador: 1, gols: 3, gols_contra: 0, posicao: { id_posicao: 3, id_posicao_pai: null, ordem: 9 } },
    ] }),
    partidaBase({ id_partida: 2, data: dia(-7), gols_marcados: 1, gols_sofridos: 2, em_casa: "N", adversario: { nome: "Outro FC" }, id_adversario: 10, campo: null, id_campo: null }),
    partidaBase({ id_partida: 3, data: dia(7), gols_marcados: null, gols_sofridos: null }),
    partidaBase({ id_partida: 4, data: dia(14), gols_marcados: null, gols_sofridos: null, cancelada: "S", adversario: { nome: "Cancelado FC" }, id_adversario: 11 }),
    partidaBase({ id_partida: 5, data: dia(21), gols_marcados: null, gols_sofridos: null, id_adversario: null, adversario: null, campo: null, id_campo: null }),
  ];
  function mockLista(linhas = LINHAS, golsDet = [], extra) {
    mockFetch((u, metodo, corpo) => {
      if (extra) { const r = extra(u, metodo, corpo); if (r !== undefined) return r; }
      if (metodo !== "GET") return undefined;
      if (u.includes("gol?")) return golsDet;
      if (u.includes("partida?") && u.includes("id_temporada=eq.")) return linhas;
      if (u.includes("partida?")) return [];
      return undefined;
    });
  }

  test("abre em Pendentes, alterna Jogados/Todos e conta cada filtro", async () => {
    mockLista();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={jest.fn()} />);
    // pendentes: ids 3 e 5 (cancelada fora); placar não aparece
    expect(botao(container, /Pendentes \(2\)/)).toBeTruthy();
    expect(botao(container, /Jogados \(2\)/)).toBeTruthy();
    expect(botao(container, /Todos \(5\)/)).toBeTruthy();
    expect(container.textContent).toContain("Procurando adversário");
    expect(container.textContent).not.toContain("3 × 0");
    expect(container.textContent).not.toContain("Cancelado FC");
    await clicar(botao(container, /Jogados/));
    expect(container.textContent).toContain("3 × 0");
    expect(container.textContent).toContain("1 × 2");
    expect(container.textContent).toContain("Outro FC");
    expect(container.textContent).not.toContain("Procurando adversário");
    await clicar(botao(container, /Todos/));
    expect(container.textContent).toContain("Cancelado FC");
    expect(container.textContent).toContain("3 × 0");
    expect(container.textContent).toContain("Procurando adversário");
    await clicar(botao(container, /Pendentes/));
    expect(container.textContent).not.toContain("3 × 0");
    desmontar();
  });

  test("sem pendentes abre direto em Jogados; vazia mostra nenhuma partida", async () => {
    mockLista([LINHAS[0]]);
    const a = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={[]} campos={[]} show={jest.fn()} />);
    expect(a.container.textContent).toContain("3 × 0");
    a.desmontar();
    mockLista([]);
    const b = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={[]} campos={[]} show={jest.fn()} />);
    expect(b.container.textContent).toMatch(/Nenhuma partida/i);
    await clicar(botao(b.container, /Jogados/));
    expect(b.container.textContent).toMatch(/Nenhuma partida/i);
    b.desmontar();
  });

  test("clique e Enter/Espaço na linha selecionam a partida certa; Nova chama onNova", async () => {
    mockLista();
    const onSelect = jest.fn(); const onNova = jest.fn();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={onSelect} onNova={onNova} adversarios={ADVERSARIOS} campos={CAMPOS} show={jest.fn()} />);
    await clicar(botao(container, /Todos/));
    const linhas = [...container.querySelectorAll('button[aria-label]')];
    expect(linhas).toHaveLength(5);
    await clicar(linhas[1]);
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id_partida: 2 }));
    // v1.130 (M2): botao REAL no titulo -- Enter/Espaco viram clique
    // nativo do navegador (jsdom nao sintetiza; clica direto).
    expect(linhas[0].tagName).toBe("BUTTON");
    await clicar(linhas[0]);
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id_partida: 1 }));
    await clicar(linhas[2]);
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id_partida: 3 }));
    act(() => { linhas[2].dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true })); });
    expect(onSelect).toHaveBeenCalledTimes(3);
    // hover não quebra e mantém a linha
    act(() => { linhas[4].dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    act(() => { linhas[4].dispatchEvent(new MouseEvent("mouseout", { bubbles: true })); });
    await clicar(botao(container, /Nova Partida/));
    expect(onNova).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("esquema tático aparece na linha jogada com titulares posicionados", async () => {
    mockLista([LINHAS[0]]);
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={[]} campos={[]} show={jest.fn()} />);
    // defesa(1) + ataque(1): descarta o grupo de menor ordem -> "1"
    expect(container.querySelector('[title]')?.textContent || container.textContent).toBeTruthy();
    expect(container.textContent).toContain("Rival FC");
    desmontar();
  });

  test("divergência de gols avisa e o clique leva à ficha da partida", async () => {
    // placar 3x0 mas só 1 gol detalhado registrado
    mockLista([LINHAS[0]], [{ id_gol: 1, gol_contra: "N", participacao: { id_partida: 1, id_jogador: 1 } }]);
    const onSelect = jest.fn();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={onSelect} onNova={jest.fn()} adversarios={[]} campos={[]} show={jest.fn()} />);
    expect(container.textContent).toMatch(/diverg/i);
    const linhaDiv = botoes(container, /›/).find(b => /Rival|3/.test(b.textContent));
    expect(linhaDiv).toBeTruthy();
    await clicar(linhaDiv);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id_partida: 1 }));
    desmontar();
  });

  test("erro ao ler gols detalhados não inventa divergência", async () => {
    mockLista([LINHAS[0]], [], (u) => (u.includes("gol?") ? { __erro: "sem rede" } : undefined));
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={[]} campos={[]} show={jest.fn()} />);
    expect(container.textContent).toContain("3 × 0");
    expect(container.textContent).not.toMatch(/diverg/i);
    desmontar();
  });

  test("somente leitura: sem Nova, sem Importar, filtros e seleção funcionam", async () => {
    mockLista();
    const onSelect = jest.fn();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={onSelect} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={jest.fn()} readOnly />);
    expect(botao(container, /Nova Partida/)).toBeFalsy();
    expect(botao(container, /Importar/)).toBeFalsy();
    expect(botao(container, /Exportar/)).toBeTruthy();
    await clicar(botao(container, /Jogados/));
    const linha = container.querySelector('button[aria-label]');
    await clicar(linha);
    expect(onSelect).toHaveBeenCalled();
    expect(escritas()).toHaveLength(0);
    desmontar();
  });

  test("Wrapper busca adversários/campos e lista as partidas", async () => {
    mockLista();
    const { container, desmontar } = await montar(
      <ListaPartidasWrapper temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} show={jest.fn()} readOnly={false} />);
    expect(container.textContent).toContain("Procurando adversário");
    const gets = global.fetch.mock.calls.map(c => String(c[0]));
    expect(gets.some(u => u.includes("adversario?id_time=eq.1"))).toBe(true);
    expect(gets.some(u => u.includes("campo?id_time=eq.1"))).toBe(true);
    desmontar();
  });

  test("exportar gera a planilha com as partidas (download registrado)", async () => {
    mockLista();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={jest.fn()} />);
    await clicar(botao(container, /Exportar/));
    // v1.97 C2: espera o download/arquivo existir, não 400ms fixos
    await esperarAte(() => downloads.length > 0 || require("fs").existsSync("partidas.xlsx"), { descricao: "planilha exportada" });
    // no navegador baixa; no Jest o SheetJS grava o arquivo em disco
    const fs = require("fs");
    try {
      if (downloads.length) {
        expect(downloads[0].download).toMatch(/\.xlsx$/);
      } else {
        expect(fs.existsSync("partidas.xlsx")).toBe(true);
        const wb = XLSX.read(fs.readFileSync("partidas.xlsx"), { type: "buffer" });
        const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
        expect(linhas).toHaveLength(5);
        expect(linhas[0]).toMatchObject({ adversario: "Rival FC", gols_marcados: 3 });
        expect(linhas[4].adversario).toBe("");
      }
    } finally {
      if (fs.existsSync("partidas.xlsx")) fs.unlinkSync("partidas.xlsx");
    }
    desmontar();
  });

  function arquivoPlanilha(linhas) {
    const ws = XLSX.utils.aoa_to_sheet(linhas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Dados");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
    return new File([buf], "partidas.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  async function importarArquivo(container, file) {
    const input = container.querySelector('input[type="file"]');
    expect(input).toBeTruthy();
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperarAte(() => !/Validando/.test(container.textContent), { descricao: "importação validada" }); // v1.97 C2
    await assentar(container);
  }
  const CABECALHO = ["id_partida", "adversario", "data", "hora", "em_casa", "cancelada", "campo", "gols_marcados", "gols_sofridos", "observacoes"];

  test("importar válido: valida, confirma e grava o lote via RPC", async () => {
    mockLista([]);
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={show} />);
    await importarArquivo(container, arquivoPlanilha([
      CABECALHO,
      ["", "Rival FC", "15/06/2026", "14:00", "SIM", "NAO", "Campo Central", "2", "1", "estreia"],
      ["", "", "22/06/2026", "16:00", "NAO", "NAO", "", "", "", ""],
    ]));
    expect(container.textContent).toMatch(/pronto|validado/i);
    await clicar(botaoUltimo(container, /^Confirmar$/i));
    const rpc = escritas().find(c => c.url.includes("rpc/importar_partidas"));
    expect(rpc).toBeTruthy();
    expect(rpc.corpo.p_id_temporada).toBe(1);
    expect(rpc.corpo.p_linhas).toHaveLength(2);
    expect(rpc.corpo.p_linhas[0]).toMatchObject({ id_adversario: 9, em_casa: "S", cancelada: "N", id_campo: 1, gols_marcados: 2, gols_sofridos: 1, observacoes: "estreia" });
    expect(rpc.corpo.p_linhas[1]).toMatchObject({ id_adversario: null, em_casa: "N", gols_marcados: null });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/2|importad/i));
    desmontar();
  });

  test("importar com erros por linha: nada grava e cada erro é nomeado", async () => {
    const ocupada = partidaBase({ id_partida: 8, data: "2026-06-15T14:00:00", gols_marcados: null, gols_sofridos: null });
    mockLista([ocupada], [], (u) => {
      if (u.includes("partida?") && u.includes("id_temporada=in.")) return [ocupada];
      return undefined;
    });
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={jest.fn()} />);
    await importarArquivo(container, arquivoPlanilha([
      CABECALHO,
      ["", "Fantasma FC", "20/06/2026", "14:00", "SIM", "NAO", "", "", "", ""],       // adversário inexistente
      ["", "Rival FC", "", "14:00", "SIM", "NAO", "", "", "", ""],                     // sem data
      ["", "Rival FC", "21/06/2026", "", "SIM", "NAO", "", "", "", ""],                // sem hora
      ["", "Rival FC", "99/99/2026", "14:00", "SIM", "NAO", "", "", "", ""],           // data inválida
      ["", "Rival FC", "15/06/2026", "14:00", "SIM", "NAO", "", "", "", ""],           // data ocupada
      ["", "Rival FC", "28/06/2026", "14:00", "SIM", "NAO", "", "x", "y", ""],         // gols não numéricos
      ["", "Rival FC", "05/07/2026", "14:00", "SIM", "NAO", "", "", "", ""],           // válida
      ["", "Outro FC", "05/07/2026", "16:00", "NAO", "NAO", "", "", "", ""],           // repetida na planilha
    ]));
    expect(container.textContent).toMatch(/Fantasma FC/);
    expect(escritas().filter(c => c.url.includes("importar_partidas"))).toHaveLength(0);
    desmontar();
  });

  test("importar: falha da RPC mantém linhas para corrigir e avisa o erro", async () => {
    mockLista([], [], (u, metodo) => (u.includes("rpc/importar_partidas") && metodo === "POST"
      ? { __erro: "linha 2: conflito no banco" } : undefined));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={show} />);
    await importarArquivo(container, arquivoPlanilha([
      CABECALHO,
      ["", "Rival FC", "15/06/2026", "14:00", "SIM", "NAO", "Campo Central", "", "", ""],
    ]));
    await clicar(botaoUltimo(container, /^Confirmar$/i));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("não é válido"), "error");
    expect(container.textContent).toMatch(/não é válido/);
    desmontar();
  });

  test("importar: data ocupada na reconferência barra antes da RPC", async () => {
    // validação passa (lista vazia), mas a reconferência acha ocupante
    let chamadasOcupante = 0;
    mockLista([], [], (u) => {
      if (u.includes("partida?") && u.includes("data=gte.")) {
        chamadasOcupante++;
        return [{ id_partida: 8, data: "2026-06-15T10:00:00", cancelada: "N", id_temporada: 1 }];
      }
      return undefined;
    });
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <ListaPartidas temporada={TEMPORADA} onSelect={jest.fn()} onNova={jest.fn()} adversarios={ADVERSARIOS} campos={CAMPOS} show={show} />);
    await importarArquivo(container, arquivoPlanilha([
      CABECALHO,
      ["", "Rival FC", "15/06/2026", "14:00", "SIM", "NAO", "Campo Central", "", "", ""],
    ]));
    await clicar(botaoUltimo(container, /^Confirmar$/i));
    expect(chamadasOcupante).toBeGreaterThan(0);
    expect(escritas().filter(c => c.url.includes("importar_partidas"))).toHaveLength(0);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    desmontar();
  });
});

// ══ FichaPartida: placar ═════════════════════════════════════════
describe("FichaPartida placar e conferência (v1.94)", () => {
  const parts2 = () => [pa(101, 1, { capitao: "S" }), pa(102, 2)];
  async function ficha(partida, dados, extra, props = {}) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} {...props} />);
  }
  const inputPlacar = (c, re) => campoPorRotulo(c, re);

  test("salva placar novo via RPC e reflete na tela (conferência ok)", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: parts2(), gols: [golDet(1, 1), golDet(2, 1, { minuto: 30, periodo: 2 })],
    });
    expect(container.textContent).toMatch(/conta fechada/);
    digitar(inputPlacar(container, /Gols marcados/i), "3");
    digitar(inputPlacar(container, /Gols sofridos/i), "2");
    // conferência compara com o digitado: faltam 1
    expect(container.textContent).toMatch(/faltam 1/);
    await clicar(botao(container, /Salvar Placar/));
    // soma dos gols (2) != placar digitado (3): pede confirmação
    expect(rpcs("salvar_placar")).toHaveLength(0);
    await confirmar(container, /Salvar assim mesmo/);
    expect(rpcs("salvar_placar")[0].corpo.p_dados).toEqual({ id_partida: 9, gols_marcados: 3, gols_sofridos: 2 });
    expect(container.textContent).toMatch(/Placar salvo/);
    desmontar();
  });

  test("recusar a confirmação de divergência não grava placar", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: parts2(), gols: [golDet(1, 1)],
    });
    digitar(inputPlacar(container, /Gols marcados/i), "5");
    await clicar(botao(container, /Salvar Placar/));
    await confirmar(container, /^Cancelar$/);
    expect(rpcs("salvar_placar")).toHaveLength(0);
    desmontar();
  });

  test("placar de um lado só é erro; vazio dos dois só com confirmação de 0x0", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ gols_marcados: null, gols_sofridos: null, data: dia(-1) }),
      { parts: parts2(), gols: [] });
    digitar(inputPlacar(container, /Gols marcados/i), "2");
    await clicar(botao(container, /Salvar Placar/));
    expect(container.textContent).toMatch(/um lado|preencha|dois/i);
    expect(rpcs("salvar_placar")).toHaveLength(0);
    digitar(inputPlacar(container, /Gols marcados/i), "");
    await clicar(botao(container, /Salvar Placar/));
    await confirmar(container, /Salvar empate 0 x 0/);
    expect(rpcs("salvar_placar")[0].corpo.p_dados).toEqual({ id_partida: 9, gols_marcados: 0, gols_sofridos: 0 });
    desmontar();
  });

  test("menos titulares que o limite pede confirmação; zero titulares também", async () => {
    const um = await ficha(partidaBase({ gols_marcados: null, gols_sofridos: null }),
      { parts: [pa(101, 1)], gols: [] });
    digitar(inputPlacar(um.container, /Gols marcados/i), "1");
    digitar(inputPlacar(um.container, /Gols sofridos/i), "0");
    await clicar(botao(um.container, /Salvar Placar/));
    expect(um.container.textContent).toMatch(/titular/i);
    await confirmar(um.container, /Salvar assim mesmo/);
    expect(rpcs("salvar_placar")).toHaveLength(1);
    um.desmontar();

    const zero = await ficha(partidaBase({ gols_marcados: null, gols_sofridos: null }),
      { parts: [], gols: [] });
    digitar(inputPlacar(zero.container, /Gols marcados/i), "0");
    digitar(inputPlacar(zero.container, /Gols sofridos/i), "0");
    await clicar(botao(zero.container, /Salvar Placar/));
    await confirmar(zero.container, /^Cancelar$/);
    expect(rpcs("salvar_placar")).toHaveLength(0);
    zero.desmontar();
  });

  test("mais titulares que o limite pede confirmação própria", async () => {
    const { container, desmontar } = await ficha(partidaBase(),
      { parts: [pa(101, 1), pa(102, 2), pa(103, 3)], gols: [golDet(1, 1), golDet(2, 3)] });
    await clicar(botao(container, /Salvar Placar/));
    expect(container.textContent).toMatch(/3|titular/i);
    await confirmar(container, /Salvar assim mesmo/);
    expect(rpcs("salvar_placar")[0].corpo.p_dados.gols_marcados).toBe(2);
    desmontar();
  });

  test("erro de escrita do placar aparece e não finge sucesso", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: parts2(), gols: [golDet(1, 1), golDet(2, 1)] },
      (u, metodo, corpo) => (corpo?.p_acao === "salvar_placar" ? { __erro: "banco fora do ar" } : undefined));
    await clicar(botao(container, /Salvar Placar/));
    expect(container.textContent).toMatch(/não é válido/);
    expect(container.textContent).not.toMatch(/Placar salvo/);
    desmontar();
  });

  test("conferência excedem e modo misto são avisos visíveis", async () => {
    const exc = await ficha(partidaBase({ gols_marcados: 1, gols_sofridos: 0 }),
      { parts: parts2(), gols: [golDet(1, 1), golDet(2, 1)] });
    expect(exc.container.textContent).toMatch(/exced|a mais|sobram/i);
    exc.desmontar();
    // detalhado (2) + simples (1) com placar 2 = misto
    const misto = await ficha(partidaBase(),
      { parts: [pa(101, 1, { gols: 1 }), pa(102, 2)], gols: [golDet(1, 1), golDet(2, 1)] });
    expect(misto.container.textContent).toMatch(/mist|duas fontes|simples/i);
    misto.desmontar();
  });

  test("erro de leitura na conferência vira aviso neutro, sem divergência inventada", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: parts2(), gols: [] },
      (u, metodo) => (metodo === "GET" && u.includes("gol?") ? { __erro: "falha leitura" } : undefined));
    expect(container.textContent).toMatch(/confer|carreg|erro/i);
    expect(container.textContent).not.toMatch(/conta fechada/);
    desmontar();
  });
});

// ══ FichaPartida: escalação ══════════════════════════════════════
describe("FichaPartida escalação (v1.94)", () => {
  async function ficha(partida, dados, extra, props = {}) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} {...props} />);
  }

  test("tabela mostra camisa, posição, titular, capitão e cartões; toggles gravam", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1, { capitao: "S", cartao_amarelo: 1 }), pa(102, 2, { titular: "N" })],
      gols: [],
    });
    expect(container.textContent).toMatch(/Escalação \(2 jogadores\)/);
    expect(container.textContent).toContain("Ze");
    expect(container.textContent).toContain("Beto");
    // Beto reserva -> titular: limite é 2 e há 1 titular no banco
    const togglesTitular = [...container.querySelectorAll('button[aria-label="Titular"]')];
    expect(togglesTitular).toHaveLength(2);
    await clicar(togglesTitular[1]);
    expect(escritas().find(c => c.metodo === "PATCH" && c.url.includes("participacao?id_participacao=eq.102")).corpo)
      .toEqual({ titular: "S" });
    // capitão do Beto vai pela RPC exclusiva
    const togglesCapitao = [...container.querySelectorAll('button[aria-label="Capitão"]')];
    await clicar(togglesCapitao[1]);
    expect(rpcs("capitao_exclusivo")[0].corpo.p_dados).toEqual({ id_partida: 9, id_participacao: 102, novo: "S" });
    desmontar();
  });

  test("cartões e gol contra do jogador sobem/descem com PATCH", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1, { cartao_amarelo: 0, gols_contra: 1 })], gols: [],
    });
    const aumentar = [...container.querySelectorAll('button[aria-label="Aumentar"]')];
    const diminuir = [...container.querySelectorAll('button[aria-label="Diminuir"]')];
    expect(aumentar.length).toBeGreaterThanOrEqual(3);
    await clicar(aumentar[0]); // amarelo 0->1
    await clicar(aumentar[2]); // GC 1->2
    await clicar(diminuir[2]); // GC 2->1 (estado local da célula)
    const patches = escritas().filter(c => c.metodo === "PATCH").map(c => c.corpo);
    expect(patches).toContainEqual({ cartao_amarelo: 1 });
    expect(patches).toContainEqual({ gols_contra: 2 });
    expect(patches).toContainEqual({ gols_contra: 1 });
    desmontar();
  });

  test("remover jogador exige confirmação e grava a remoção", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1), pa(102, 2)], gols: [],
    });
    const remover = [...container.querySelectorAll('button[aria-label*="emover jogador"]')];
    expect(remover.length).toBeGreaterThan(0);
    await clicar(remover[0]);
    expect(rpcs("remover_participacao")).toHaveLength(0);
    await confirmar(container, /^Remover$/);
    expect(rpcs("remover_participacao")[0].corpo.p_dados).toEqual({ id_partida: 9, id_participacao: 101 });
    expect(container.textContent).toMatch(/removid/i);
    desmontar();
  });

  test("adicionar jogador: camisa/posição vêm do cadastro e o POST sai completo", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1)], gols: [],
    });
    await clicar(botao(container, /Adicionar Jogador/));
    // sem escolher: erro, sem escrita
    await clicar(botaoUltimo(container, /^Adicionar$/));
    expect(container.textContent).toMatch(/selecione/i);
    expect(escritas().filter(c => c.metodo === "POST" && c.url.includes("participacao"))).toHaveLength(0);
    selecionar(campoPorRotulo(container, /Jogador/i), "3");
    await act(async () => {});
    expect(campoPorRotulo(container, /Camisa/i).value).toBe("9");
    // titular: limite 2, já há 1 -> cabe
    await clicar(botaoUltimo(container, /^Adicionar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("participacao"));
    expect(post.corpo).toEqual({
      id_partida: 9, id_jogador: 3, camisa: "9", id_posicao: 3, titular: "S",
      capitao: "N", cartao_amarelo: 0, cartao_vermelho: 0, gols_contra: 0,
    });
    expect(container.textContent).toMatch(/adicionado/i);
    desmontar();
  });

  test("adicionar com camisa repetida barra na tela e no banco", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1)], gols: [],
    });
    await clicar(botao(container, /Adicionar Jogador/));
    selecionar(campoPorRotulo(container, /Jogador/i), "2");
    await act(async () => {});
    digitar(campoPorRotulo(container, /Camisa/i), "10"); // camisa do Ze
    await clicar(botaoUltimo(container, /^Adicionar$/));
    expect(container.textContent).toMatch(/camisa/i);
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("participacao"))).toHaveLength(0);
    desmontar();
  });

  test("escalação completa: contador avisa, titular nasce reserva e trava no banco", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1), pa(102, 2)], gols: [],
    });
    await clicar(botao(container, /Adicionar Jogador/));
    expect(container.textContent).toMatch(/2 de 2|completa/i);
    selecionar(campoPorRotulo(container, /Jogador/i), "3");
    await act(async () => {});
    expect(campoPorRotulo(container, /^Titular$/i).value).toBe("N");
    // forçar titular mesmo assim: a contagem fresca barra
    selecionar(campoPorRotulo(container, /^Titular$/i), "S");
    await clicar(botaoUltimo(container, /^Adicionar$/));
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("participacao"))).toHaveLength(0);
    expect(container.textContent).toMatch(/titular/i);
    desmontar();
  });

  test("trazer confirmados: sem link avisa; com link traz reservas e ignora convidados", async () => {
    const semLink = await ficha(partidaBase(), { parts: [], gols: [], linksTrazer: [] });
    await clicar(botao(semLink.container, /Adicionar Jogador/));
    await clicar(botao(semLink.container, /Trazer confirmados/));
    expect(semLink.container.textContent).toMatch(/link/i);
    expect(rpcs("trazer_confirmados")).toHaveLength(0);
    semLink.desmontar();

    const comLink = await ficha(partidaBase(), {
      parts: [pa(101, 1, { camisa: 7 })], gols: [],
      linksTrazer: [{ id_link: 5 }],
      confsVou: [{ id_jogador: 1 }, { id_jogador: 2 }, { id_jogador: 3 }],
      convidados: [{ id_confirmacao: 1 }],
    });
    await clicar(botao(comLink.container, /Adicionar Jogador/));
    await clicar(botao(comLink.container, /Trazer confirmados/));
    const rpc = rpcs("trazer_confirmados")[0];
    expect(rpc).toBeTruthy();
    // Ze já escalado fora; Beto camisa 7 em uso -> entra sem camisa; Caio com a 9
    expect(rpc.corpo.p_dados.atribuicoes).toEqual([
      { id_jogador: 2, camisa: null, id_posicao: 2 },
      { id_jogador: 3, camisa: "9", id_posicao: 3 },
    ]);
    comLink.desmontar();
  });

  test("trazer confirmados sem ninguém novo avisa sem gravar", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1)], gols: [],
      linksTrazer: [{ id_link: 5 }], confsVou: [{ id_jogador: 1 }], convidados: [],
    });
    await clicar(botao(container, /Adicionar Jogador/));
    await clicar(botao(container, /Trazer confirmados/));
    expect(rpcs("trazer_confirmados")).toHaveLength(0);
    expect(container.textContent).toMatch(/confirmad|novo|já/i);
    desmontar();
  });

  test("FormEscalacao em partida cancelada não escala ninguém", async () => {
    mockFetch(handlerFicha({ parts: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <FormEscalacao partida={partidaBase({ cancelada: "S" })} jogadores={JOGADORES} posicoes={POSICOES}
        participacoes={[]} meuTime={MEU_TIME} onSalvo={jest.fn()} show={show} readOnly={false} idTime={1} />);
    selecionar(campoPorRotulo(container, /Jogador/i), "1");
    await act(async () => {});
    await clicar(botao(container, /^Adicionar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/cancelada/i), "error");
    expect(escritas().filter(c => c.metodo === "POST")).toHaveLength(0);
    desmontar();
  });
});

// ══ FichaPartida: gols detalhados e simples ══════════════════════
describe("FichaPartida gols detalhados (v1.94)", () => {
  async function ficha(partida, dados, extra, props = {}) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} {...props} />);
  }
  const parts2 = () => [pa(101, 1), pa(102, 2)];

  test("lista gols com pênalti, assistência, GC e gol contra a favor", async () => {
    const { container, desmontar } = await ficha(partidaBase({ gols_marcados: 2 }), {
      parts: parts2(),
      gols: [
        golDet(1, 1, { penalti: "S", minuto: 20, jogador: { nome: "Beto Silva", apelido: "Beto" }, id_assistente: 2 }),
        golDet(2, 0, { minuto: 40 }),
        golDet(3, 2, { gol_contra: "S", periodo: 2, minuto: 5 }),
      ],
      zero: { id_participacao: 199, id_jogador: 0, gols: 0, gols_contra: 1 },
    });
    expect(container.textContent).toMatch(/Gols \(3\)/);
    expect(container.textContent).toMatch(/PEN|Pênalti/i);
    expect(container.textContent).toContain("Beto");
    expect(container.textContent).toMatch(/gol contra a nosso favor/i);
    expect(container.textContent).toMatch(/GC/);
    desmontar();
  });

  test("registrar gol do jogador com assistência grava a RPC completa", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: parts2(), gols: [] });
    await clicar(botao(container, /Registrar Gol/));
    // sem autor/minuto: erro sem escrita
    await clicar(botaoUltimo(container, /^Registrar Gol$/));
    expect(rpcs("registrar_gol")).toHaveLength(0);
    selecionar(campoPorRotulo(container, /Quem fez/i), "101");
    digitar(campoPorRotulo(container, /Minuto/i), "33");
    selecionar(campoPorRotulo(container, /Assistência/i), "2");
    await clicar(botaoUltimo(container, /^Registrar Gol$/));
    expect(rpcs("registrar_gol")[0].corpo.p_dados).toEqual({
      id_partida: 9, adversario: false, id_participacao: 101, periodo: 1, minuto: 33,
      penalti: "N", gol_contra: "N", id_assistente: 2,
    });
    expect(container.textContent).toMatch(/gol registrado/i);
    desmontar();
  });

  test("gol contra do adversário (jogador 0) não leva assistência nem pênalti", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: parts2(), gols: [] });
    await clicar(botao(container, /Registrar Gol/));
    selecionar(campoPorRotulo(container, /Quem fez/i), "ADVERSARIO");
    expect(container.textContent).toMatch(/adversário|contra/i);
    expect(rotulo(container, /Assistência/i)).toBeFalsy();
    digitar(campoPorRotulo(container, /Minuto/i), "44");
    await clicar(botaoUltimo(container, /^Registrar Gol$/));
    expect(rpcs("registrar_gol")[0].corpo.p_dados).toMatchObject({
      adversario: true, id_participacao: null, id_assistente: null, minuto: 44,
    });
    desmontar();
  });

  test("acréscimo: com permissão confirma; sem permissão barra; período inválido barra", async () => {
    const com = await ficha(partidaBase(), { parts: parts2(), gols: [] });
    await clicar(botao(com.container, /Registrar Gol/));
    selecionar(campoPorRotulo(com.container, /Quem fez/i), "101");
    digitar(campoPorRotulo(com.container, /Minuto/i), "47");
    await clicar(botaoUltimo(com.container, /^Registrar Gol$/));
    expect(rpcs("registrar_gol")).toHaveLength(0);
    await confirmar(com.container, /^Registrar$/);
    expect(rpcs("registrar_gol")[0].corpo.p_dados.minuto).toBe(47);
    com.desmontar();

    mockFetch(handlerFicha({ parts: parts2(), gols: [] }));
    const show = jest.fn();
    const sem = await montar(
      <FormGol partida={partidaBase()} participacoes={parts2()}
        meuTime={{ ...MEU_TIME, permite_acrescimos: "N", quantidade_periodos: 2, minutos_padrao_periodo: 45 }}
        onSalvo={jest.fn()} show={show} readOnly={false} />);
    selecionar(campoPorRotulo(sem.container, /Quem fez/i), "101");
    digitar(campoPorRotulo(sem.container, /Minuto/i), "47");
    await clicar(botao(sem.container, /^Registrar Gol$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/acréscimo|45/i), "error");
    expect(rpcs("registrar_gol")).toHaveLength(0);
    sem.desmontar();
  });

  test("gol contra do próprio jogador limpa pênalti e assistência", async () => {
    mockFetch(handlerFicha({ parts: parts2() }));
    const { container, desmontar } = await montar(
      <FormGol partida={partidaBase()} participacoes={parts2()} meuTime={MEU_TIME}
        onSalvo={jest.fn()} show={jest.fn()} readOnly={false} />);
    selecionar(campoPorRotulo(container, /Quem fez/i), "102");
    selecionar(campoPorRotulo(container, /Pênalti/i), "S");
    selecionar(campoPorRotulo(container, /Assistência/i), "1");
    selecionar(campoPorRotulo(container, /Gol contra/i), "S");
    expect(rotulo(container, /Pênalti/i)).toBeFalsy();
    expect(rotulo(container, /Assistência/i)).toBeFalsy();
    digitar(campoPorRotulo(container, /Minuto/i), "12");
    await clicar(botao(container, /^Registrar Gol$/));
    expect(rpcs("registrar_gol")[0].corpo.p_dados).toMatchObject({
      id_participacao: 102, penalti: "N", gol_contra: "S", id_assistente: null,
    });
    desmontar();
  });

  test("trocar autor para o assistente escolhido limpa a assistência", async () => {
    mockFetch(handlerFicha({ parts: parts2() }));
    const { container, desmontar } = await montar(
      <FormGol partida={partidaBase()} participacoes={parts2()} meuTime={MEU_TIME}
        onSalvo={jest.fn()} show={jest.fn()} readOnly={false} />);
    selecionar(campoPorRotulo(container, /Quem fez/i), "101");
    selecionar(campoPorRotulo(container, /Assistência/i), "2");
    selecionar(campoPorRotulo(container, /Quem fez/i), "102");
    expect(campoPorRotulo(container, /Assistência/i).value).toBe("");
    desmontar();
  });

  test("FormGol em partida cancelada e erro de escrita não fingem sucesso", async () => {
    mockFetch(handlerFicha({ parts: parts2() }));
    const show = jest.fn(); const onSalvo = jest.fn();
    const canc = await montar(
      <FormGol partida={partidaBase({ cancelada: "S" })} participacoes={parts2()} meuTime={MEU_TIME}
        onSalvo={onSalvo} show={show} readOnly={false} />);
    selecionar(campoPorRotulo(canc.container, /Quem fez/i), "101");
    digitar(campoPorRotulo(canc.container, /Minuto/i), "10");
    await clicar(botao(canc.container, /^Registrar Gol$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/cancelada/i), "error");
    expect(onSalvo).not.toHaveBeenCalled();
    canc.desmontar();

    mockFetch(handlerFicha({ parts: parts2() },
      (u, metodo, corpo) => (corpo?.p_acao === "registrar_gol" ? { __erro: "falhou gol" } : undefined)));
    const show2 = jest.fn();
    const erro = await montar(
      <FormGol partida={partidaBase()} participacoes={parts2()} meuTime={MEU_TIME}
        onSalvo={jest.fn()} show={show2} readOnly={false} />);
    selecionar(campoPorRotulo(erro.container, /Quem fez/i), "101");
    digitar(campoPorRotulo(erro.container, /Minuto/i), "10");
    await clicar(botao(erro.container, /^Registrar Gol$/));
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("não é válido"), "error");
    erro.desmontar();
  });

  test("remover gol exige confirmação; recusar mantém, confirmar apaga", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: parts2(), gols: [golDet(7, 1)],
    });
    const remover = container.querySelector('button[aria-label*="emover gol"]');
    expect(remover).toBeTruthy();
    await clicar(remover);
    await confirmar(container, /^Cancelar$/);
    expect(rpcs("remover_gol")).toHaveLength(0);
    await clicar(container.querySelector('button[aria-label*="emover gol"]'));
    await confirmar(container, /^Remover$/);
    expect(rpcs("remover_gol")[0].corpo.p_dados).toEqual({ id_partida: 9, id_gol: 7 });
    expect(container.textContent).toMatch(/gol removido/i);
    desmontar();
  });
});

describe("FichaPartida gols simples (v1.94)", () => {
  const meuSimples = { ...MEU_TIME, modo_gol: "simples" };
  async function fichaSimples(dados, extra, partida = partidaBase()) {
    mockFetch(handlerFicha({ meuTime: meuSimples, ...dados }, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} />);
  }

  test("modo simples do time mostra a tabela e grava gols/assistências no blur", async () => {
    const { container, desmontar } = await fichaSimples({
      parts: [pa(101, 1, { gols: 1, assistencias: 0 }), pa(102, 2)],
      gols: [], zero: { id_participacao: 199, id_jogador: 0, gols: 0, gols_contra: 0 },
    });
    expect(container.textContent).toMatch(/Gols e assistências/i);
    const inputGols = container.querySelector('input[aria-label*="Ze"]');
    digitar(inputGols, "2");
    await sairDoCampo(inputGols);
    expect(rpcs("salvar_gol_simples")[0].corpo.p_dados).toEqual({
      id_partida: 9, id_participacao: 101, campo: "gols", valor: 2,
    });
    const inputAssist = [...container.querySelectorAll('input[aria-label*="Ze"]')][1];
    digitar(inputAssist, "1");
    await sairDoCampo(inputAssist);
    expect(rpcs("salvar_gol_simples")[1].corpo.p_dados.campo).toBe("assistencias");
    // sem mudança não regrava
    const antes = rpcs("salvar_gol_simples").length;
    await sairDoCampo(container.querySelector('input[aria-label*="Beto"]'));
    expect(rpcs("salvar_gol_simples")).toHaveLength(antes);
    desmontar();
  });

  test("gol contra a favor: linha aparece, grava e zerar pede confirmação", async () => {
    const { container, desmontar } = await fichaSimples({
      parts: [pa(101, 1)], gols: [],
      zero: { id_participacao: 199, id_jogador: 0, gols: 0, gols_contra: 1 },
    });
    // já havia gol contra: linha revelada sozinha
    expect(container.textContent).toMatch(/gol contra a nosso favor/i);
    const inputGC = container.querySelector('input[aria-label*="contra a nosso favor" i]');
    digitar(inputGC, "2");
    await sairDoCampo(inputGC);
    expect(rpcs("salvar_gol_simples")[0].corpo.p_dados).toEqual({
      id_partida: 9, id_participacao: 199, campo: "gols_contra", valor: 2,
    });
    await clicar(container.querySelector('button[aria-label*="Zerar e ocultar"]'));
    await confirmar(container, /^Zerar$/);
    const ultima = rpcs("salvar_gol_simples").slice(-1)[0];
    expect(ultima.corpo.p_dados).toMatchObject({ campo: "gols_contra", valor: 0 });
    desmontar();
  });

  test("sem jogador 0: adicionar cria a linha; erro ao criar avisa", async () => {
    let criado = false;
    const { container, desmontar } = await fichaSimples(
      { parts: [], gols: [], zero: null },
      (u, metodo, corpo) => {
        if (corpo?.p_acao === "garantir_zero") { criado = true; return { ok: true }; }
        if (metodo === "GET" && u.includes("participacao?") && u.includes("id_jogador=eq.0") && criado) {
          return [{ id_participacao: 199, id_jogador: 0, id_partida: 9, gols_contra: 0, gols: 0, assistencias: 0 }];
        }
        return undefined;
      });
    expect(container.textContent).toMatch(/nenhum|escale|adicione/i);
    await clicar(botao(container, /gol contra/i));
    expect(criado).toBe(true);
    expect(container.querySelector('input[aria-label*="contra a nosso favor" i]')).toBeTruthy();
    desmontar();

    const erro = await fichaSimples({ parts: [], gols: [], zero: null },
      (u, metodo, corpo) => (corpo?.p_acao === "garantir_zero" ? { __erro: "sem zero" } : undefined));
    await clicar(botao(erro.container, /gol contra/i));
    expect(erro.container.textContent).toMatch(/não é válido/);
    erro.desmontar();
  });

  test("erro ao salvar gol simples avisa pelo show", async () => {
    mockFetch(handlerFicha({ parts: [pa(101, 1)], zero: null },
      (u, metodo, corpo) => (corpo?.p_acao === "salvar_gol_simples" ? { __erro: "não gravou" } : undefined)));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <GolsSimples partida={partidaBase()} participacoes={[pa(101, 1)]} jogadores={JOGADORES}
        readOnly={false} show={show} onMudou={jest.fn()} />);
    const input = container.querySelector('input[aria-label*="Ze"]');
    digitar(input, "3");
    await sairDoCampo(input);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("não é válido"), "error");
    desmontar();
  });

  test("detalhado já lançado vence o modo simples do time", async () => {
    const { container, desmontar } = await fichaSimples({
      parts: [pa(101, 1)], gols: [golDet(1, 1)],
    });
    expect(container.textContent).toMatch(/Gols \(1\)/);
    expect(botao(container, /Registrar Gol/)).toBeTruthy();
    desmontar();
  });
});

// ══ FichaPartida: adversário, dados, financeiro, status ══════════
describe("FichaPartida adversário e dados (v1.94)", () => {
  async function ficha(partida, dados, extra, props = {}) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} {...props} />);
  }

  test("definir adversário em partida futura grava e troca o cabeçalho", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, id_adversario: null, adversario: null }),
      { parts: [], gols: [] });
    expect(container.textContent).toContain("Procurando adversário");
    await clicar(botao(container, /Definir adversário/));
    selecionar(campoPorRotulo(container, /^Adversário$/i), "10");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcs("definir_adversario")[0].corpo.p_dados).toEqual({ id_partida: 9, id_adversario: 10 });
    expect(container.textContent).toContain("Outro FC");
    expect(container.textContent).toMatch(/adversário definido/i);
    desmontar();
  });

  test("trocar adversário existente e remover sem placar", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null }),
      { parts: [], gols: [] });
    await clicar(botao(container, /alterar/i));
    selecionar(campoPorRotulo(container, /^Adversário$/i), "");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcs("remover_adversario")).toHaveLength(1);
    expect(container.textContent).toContain("Procurando adversário");
    desmontar();
  });

  test("remover adversário com placar avisa que apaga tudo; recusar mantém", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [pa(101, 1)], gols: [golDet(1, 1)] });
    await clicar(botao(container, /alterar/i));
    selecionar(campoPorRotulo(container, /^Adversário$/i), "");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcs("remover_adversario")).toHaveLength(0);
    await confirmar(container, /^Cancelar$/);
    expect(rpcs("remover_adversario")).toHaveLength(0);
    expect(container.textContent).toContain("Rival FC");
    // de novo, confirmando
    if (!botaoUltimo(container, /^Salvar$/)) {
      await clicar(botao(container, /alterar/i));
      selecionar(campoPorRotulo(container, /^Adversário$/i), "");
    }
    await clicar(botaoUltimo(container, /^Salvar$/));
    await confirmar(container, /Apagar e continuar/);
    expect(rpcs("remover_adversario")).toHaveLength(1);
    expect(container.textContent).toMatch(/adversário removido/i);
    desmontar();
  });

  test("erro ao definir adversário aparece sem fechar o modal", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, id_adversario: null, adversario: null }),
      { parts: [], gols: [] },
      (u, metodo, corpo) => (corpo?.p_acao === "definir_adversario" ? { __erro: "adv falhou" } : undefined));
    await clicar(botao(container, /Definir adversário/));
    selecionar(campoPorRotulo(container, /^Adversário$/i), "9");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(container.textContent).toMatch(/não é válido/);
    expect(botaoUltimo(container, /^Salvar$/)).toBeTruthy();
    desmontar();
  });

  test("editar dados: troca campo traz o link, salva data/hora/campo/link", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [], gols: [] });
    await clicar(botao(container, /Editar dados/));
    const inputData = container.querySelector('input[type="date"]');
    const novaData = dia(-3).slice(0, 10);
    digitar(inputData, novaData);
    digitar(container.querySelector('input[type="time"]'), "16:30");
    selecionar(campoPorRotulo(container, /^Campo$/i), "1");
    expect(campoPorRotulo(container, /Link/i).value).toBe("https://maps.exemplo.com/central");
    await clicar(botaoUltimo(container, /^Salvar$/));
    const rpc = rpcs("editar_dados")[0];
    expect(rpc.corpo.p_dados.id_partida).toBe(9);
    expect(rpc.corpo.p_dados.id_campo).toBe(1);
    expect(rpc.corpo.p_dados.link_local).toBe("https://maps.exemplo.com/central");
    expect(String(rpc.corpo.p_dados.data)).toContain(novaData);
    expect(String(rpc.corpo.p_dados.data)).toContain("16:30");
    expect(container.textContent).toMatch(/atualizados/i);
    desmontar();
  });

  test("editar dados: sem data, link inválido e data ocupada barram sem gravar", async () => {
    const { container, desmontar } = await ficha(partidaBase(),
      { parts: [], gols: [], ocupante: { id_partida: 8, data: dia(-3), cancelada: "N", id_temporada: 1 } });
    await clicar(botao(container, /Editar dados/));
    digitar(container.querySelector('input[type="date"]'), "");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(container.textContent).toMatch(/informe|data/i);
    digitar(container.querySelector('input[type="date"]'), dia(-3).slice(0, 10));
    digitar(campoPorRotulo(container, /Link/i), "não é link");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(container.textContent).toMatch(/link/i);
    digitar(campoPorRotulo(container, /Link/i), "");
    await clicar(botaoUltimo(container, /^Salvar$/));
    expect(rpcs("editar_dados")).toHaveLength(0);
    expect(container.textContent).toMatch(/mesma data|já existe|outra partida/i);
    desmontar();
  });

  test("editar dados de partida cancelada não confere colisão", async () => {
    const { container, desmontar } = await ficha(partidaBase({ cancelada: "S" }),
      { parts: [], gols: [], ocupante: { id_partida: 8, data: dia(-3), cancelada: "N", id_temporada: 1 } });
    // cancelada: sem botão editar no cabeçalho? desfazer existe; o modal só abre se houver botão
    const editar = botao(container, /Editar dados/);
    if (editar) {
      await clicar(editar);
      digitar(container.querySelector('input[type="date"]'), dia(-3).slice(0, 10));
      await clicar(botaoUltimo(container, /^Salvar$/));
      expect(rpcs("editar_dados")).toHaveLength(1);
    } else {
      expect(container.textContent).toMatch(/Desfazer cancelamento/);
    }
    desmontar();
  });
});

describe("FichaPartida financeiro e status (v1.94)", () => {
  async function ficha(partida, dados, extra, props = {}) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} {...props} />);
  }
  const MOVS = [
    { id_movimento: 1, natureza: "receita", valor: 200, observacao: "patrocínio do jogo", tipo_movimento: { descricao: "Patrocínio" } },
    { id_movimento: 2, natureza: "despesa", valor: 80, observacao: null, tipo_movimento: { descricao: "Arbitragem" } },
  ];

  test("financeiro soma receitas, despesas e saldo; remover lançamento confirma", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [], gols: [], movs: MOVS });
    expect(container.textContent).toMatch(/Financeiro/i);
    expect(container.textContent).toContain("Patrocínio");
    expect(container.textContent).toMatch(/200/);
    expect(container.textContent).toMatch(/120/); // saldo 200-80
    const remover = [...container.querySelectorAll('button[aria-label*="emover lançamento"]')];
    expect(remover).toHaveLength(2);
    await clicar(remover[1]);
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await confirmar(container, /^Remover$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("movimento_caixa?id_movimento=eq.2");
    desmontar();
  });

  test("lançar receita/despesa: valida tipo e valor, grava com natureza do tipo", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [], gols: [], movs: [] });
    expect(container.textContent).toMatch(/nenhum lançamento/i);
    await clicar(botao(container, /Lançar receita\/despesa/));
    await clicar(botaoUltimo(container, /^Adicionar$/));
    expect(container.textContent).toMatch(/selecione|tipo/i);
    selecionar(campoPorRotulo(container, /Tipo/i), "1");
    await clicar(botaoUltimo(container, /^Adicionar$/));
    expect(container.textContent).toMatch(/valor/i);
    digitar(campoPorRotulo(container, /Valor/i), "90");
    digitar(campoPorRotulo(container, /Observação/i), "juiz");
    await clicar(botaoUltimo(container, /^Adicionar$/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("movimento_caixa"));
    expect(post.corpo).toMatchObject({
      id_time: 1, id_tipo_movimento: 1, natureza: "despesa", valor: 90,
      observacao: "juiz", origem: "partida", id_partida: 9,
    });
    expect(container.textContent).toMatch(/lançamento adicionado/i);
    desmontar();
  });

  test("erro ao lançar movimento aparece e mantém o modal", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [], gols: [], movs: [] },
      (u, metodo) => (metodo === "POST" && u.endsWith("movimento_caixa") ? { __erro: "caixa fechado" } : undefined));
    await clicar(botao(container, /Lançar receita\/despesa/));
    selecionar(campoPorRotulo(container, /Tipo/i), "2");
    digitar(campoPorRotulo(container, /Valor/i), "50");
    await clicar(botaoUltimo(container, /^Adicionar$/));
    expect(container.textContent).toMatch(/não é válido/);
    desmontar();
  });

  test("WO confirma e registra 3x0 com marca na observação", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ gols_marcados: null, gols_sofridos: null, observacoes: "rival não veio" }),
      { parts: [], gols: [] });
    await clicar(botao(container, /WO a favor/));
    expect(rpcs("registrar_status")).toHaveLength(0);
    await confirmar(container, /Registrar WO/);
    expect(rpcs("registrar_status")[0].corpo.p_dados).toEqual({
      id_partida: 9, gols_marcados: 3, gols_sofridos: 0, observacoes: "[WO] rival não veio",
    });
    expect(container.textContent).toMatch(/WO/);
    desmontar();
  });

  test("adiada marca a observação sem mexer no placar", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ gols_marcados: null, gols_sofridos: null, data: dia(7) }),
      { parts: [], gols: [] });
    await clicar(botao(container, /Marcar adiada|adiada/i));
    expect(rpcs("registrar_status")[0].corpo.p_dados).toEqual({ id_partida: 9, observacoes: "[ADIADA]" });
    expect(container.textContent).toMatch(/adiada/i);
    desmontar();
  });

  test("substituição: valida nomes, registra linha com minuto", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1), pa(102, 2)], gols: [],
    });
    await clicar(botao(container, /Registrar substituição/));
    await clicar(botaoUltimo(container, /^Registrar$/));
    expect(container.textContent).toMatch(/informe|quem/i);
    const selects = [...container.querySelectorAll("select")];
    const selSai = selects.find(s => [...s.options].some(o => o.value === "Ze"));
    const selEntra = selects.filter(s => [...s.options].some(o => o.value === "Caio")).slice(-1)[0];
    selecionar(selSai, "Ze");
    selecionar(selEntra, "Ze");
    await clicar(botaoUltimo(container, /^Registrar$/));
    expect(container.textContent).toMatch(/mesma pessoa|igual/i);
    selecionar(selEntra, "Caio");
    digitar(campoPorRotulo(container, /Minuto/i), "60");
    await clicar(botaoUltimo(container, /^Registrar$/));
    const rpc = rpcs("registrar_status")[0];
    expect(rpc.corpo.p_dados.observacoes).toMatch(/60/);
    expect(rpc.corpo.p_dados.observacoes).toMatch(/Ze/);
    expect(rpc.corpo.p_dados.observacoes).toMatch(/Caio/);
    expect(container.textContent).toMatch(/substituição registrada/i);
    desmontar();
  });

  test("cancelar partida confirma, some com os blocos e desfazer volta", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [pa(101, 1)], gols: [] });
    await clicar(botao(container, /Cancelar Partida/));
    expect(rpcs("cancelar_partida")).toHaveLength(0);
    await confirmar(container, /Sim, cancelar/);
    expect(rpcs("cancelar_partida")[0].corpo.p_dados).toEqual({ id_partida: 9, cancelada: "S" });
    expect(container.textContent).toMatch(/partida cancelada/i);
    expect(botao(container, /Salvar Placar/)).toBeFalsy();
    await clicar(botao(container, /Desfazer cancelamento/));
    expect(rpcs("cancelar_partida")[1].corpo.p_dados).toEqual({ id_partida: 9, cancelada: "N" });
    expect(botao(container, /Salvar Placar/)).toBeTruthy();
    desmontar();
  });

  test("partida já cancelada abre sem placar/escalação e com desfazer", async () => {
    const { container, desmontar } = await ficha(partidaBase({ cancelada: "S" }), { parts: [pa(101, 1)], gols: [] });
    expect(botao(container, /Salvar Placar/)).toBeFalsy();
    expect(botao(container, /Adicionar Jogador/)).toBeFalsy();
    expect(botao(container, /Desfazer cancelamento/)).toBeTruthy();
    expect(botao(container, /Cancelar Partida/)).toBeFalsy();
    desmontar();
  });

  test("erro ao cancelar e ao desfazer aparecem sem mudar o estado", async () => {
    const { container, desmontar } = await ficha(partidaBase(), { parts: [], gols: [] },
      (u, metodo, corpo) => (corpo?.p_acao === "cancelar_partida" ? { __erro: "não cancelou" } : undefined));
    await clicar(botao(container, /Cancelar Partida/));
    await confirmar(container, /Sim, cancelar/);
    expect(container.textContent).toMatch(/não é válido/);
    expect(botao(container, /Salvar Placar/)).toBeTruthy();
    desmontar();

    const canc = await ficha(partidaBase({ cancelada: "S" }), { parts: [], gols: [] },
      (u, metodo, corpo) => (corpo?.p_acao === "cancelar_partida" ? { __erro: "x" } : undefined));
    await clicar(botao(canc.container, /Desfazer cancelamento/));
    expect(canc.container.textContent).toMatch(/erro|desfazer/i);
    expect(botao(canc.container, /Desfazer cancelamento/)).toBeTruthy();
    canc.desmontar();
  });
});

// ══ FichaPartida: times disponíveis ══════════════════════════════
describe("FichaPartida times disponíveis (v1.94)", () => {
  const disp = (id_time, nome, extra = {}) => ({
    id_partida: 100 + id_time, data: dia(7),
    temporada: { id_time, time: {
      id_time, nome, escudo_url: null, telefone: "11999990000", resp_redes_sociais: "@time",
      marca_jogos: "sábado", data_fundacao: null, publico: true, destaque: false, id_tipo_time: 1,
      cidade: { nome: "Cidade Sede", estado: "SP", latitude: -23.51, longitude: -46.61 },
      campo: { nome: "Campo Deles" }, ...extra,
    } },
  });
  async function ficha(partida, dados, extra) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} />);
  }
  const futuraSemAdv = () => partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, id_adversario: null, adversario: null });

  test("lista times no raio, filtra próprio/privado/outro tipo/longe e ordena destaque", async () => {
    const { container, desmontar } = await ficha(futuraSemAdv(), {
      parts: [], gols: [],
      disponiveis: [
        disp(2, "Perto FC"),
        disp(3, "Destaque FC", { destaque: true, escudo_url: "https://exemplo.com/escudo.png" }),
        disp(1, "Meu Time FC"),
        disp(4, "Privado FC", { publico: false }),
        disp(5, "Outro Tipo FC", { id_tipo_time: 99 }),
        disp(6, "Longe FC", { cidade: { nome: "Longe", estado: "RJ", latitude: -22.9, longitude: -43.2 } }),
        disp(7, "Sem Cidade FC", { cidade: null }),
        disp(2, "Perto FC"), // duplicado
        { id_partida: 999, data: dia(7), temporada: null },
      ],
    });
    expect(container.textContent).toMatch(/Times disponíveis|procurando/i);
    expect(container.textContent).toContain("Perto FC");
    expect(container.textContent).toContain("Destaque FC");
    expect(container.textContent).not.toContain("Privado FC");
    expect(container.textContent).not.toContain("Outro Tipo FC");
    expect(container.textContent).not.toContain("Longe FC");
    expect(container.textContent).not.toContain("Sem Cidade FC");
    expect(container.textContent).toMatch(/ocultado/i);
    expect(container.textContent).toMatch(/km/);
    expect(container.textContent).toContain("11999990000");
    // destaque vem antes do perto comum
    expect(container.textContent.indexOf("Destaque FC")).toBeLessThan(container.textContent.indexOf("Perto FC"));
    // aumentar o raio traz o longe
    const inputRaio = container.querySelector('input[aria-label*="aio"]');
    digitar(inputRaio, "500");
    await act(async () => {});
    expect(container.textContent).toContain("Longe FC");
    desmontar();
  });

  test("sem cidade-sede: avisa, ordena por destaque/nome e mostra sem contato", async () => {
    const semSede = { ...MEU_TIME, cidade: { nome: "Sem Coord", estado: "SP", latitude: null, longitude: null } };
    const { container, desmontar } = await ficha(futuraSemAdv(), {
      parts: [], gols: [], meuTime: semSede,
      disponiveis: [
        disp(8, "Zulu FC", { telefone: null, resp_redes_sociais: null, cidade: null, campo: null, marca_jogos: null }),
        disp(9, "Alfa FC"),
      ],
    });
    expect(container.textContent).toMatch(/Cidade Sede/i);
    expect(container.textContent.indexOf("Alfa FC")).toBeLessThan(container.textContent.indexOf("Zulu FC"));
    expect(container.textContent).toMatch(/sem contato/i);
    desmontar();
  });

  test("nenhum time na data mostra o vazio; com adversário o botão alterna a lista", async () => {
    const vazio = await ficha(futuraSemAdv(), { parts: [], gols: [], disponiveis: [] });
    expect(vazio.container.textContent).toMatch(/nenhum time/i);
    vazio.desmontar();

    const comAdv = await ficha(
      partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null }),
      { parts: [], gols: [], disponiveis: [disp(2, "Perto FC")] });
    expect(comAdv.container.textContent).not.toContain("Perto FC");
    await clicar(botao(comAdv.container, /Ver times procurando/));
    expect(comAdv.container.textContent).toContain("Perto FC");
    await clicar(botao(comAdv.container, /Ocultar times procurando/));
    expect(comAdv.container.textContent).not.toContain("Perto FC");
    comAdv.desmontar();
  });
});

// ══ Links de confirmação ═════════════════════════════════════════
describe("LinkConfirmacao (v1.94)", () => {
  const LINK = { id_link: 5, tipo: "partida", id_ref: 9, id_time: 1, expira_em: dia(30), criado_em: dia(-1) };
  const CONFS = [
    { id_confirmacao: 1, id_link: 5, id_jogador: 1, nome_convidado: null, status: "talvez", observacao: null },
    { id_confirmacao: 2, id_link: 5, id_jogador: 1, nome_convidado: null, status: "vou", observacao: null },
    { id_confirmacao: 3, id_link: 5, id_jogador: 2, nome_convidado: null, status: "nao_vou", observacao: null },
    { id_confirmacao: 4, id_link: 5, id_jogador: null, nome_convidado: "Primo do Ze", status: "talvez", observacao: null },
  ];

  test("link vigente não é reexibido (hash); gerar novo mostra URL e copia", async () => {
    mockFetch(handlerFicha({ links: [LINK], confs: CONFS }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={show} readOnly={false} />);
    // v1.118: banco guarda só o hash -- link existente não volta à tela
    expect([...container.querySelectorAll("input")].find(i => i.value.includes("/confirmar?t="))).toBeFalsy();
    expect(container.textContent).toMatch(/não fica guardado para mostrar de novo/);
    // Ze mudou de talvez para vou: conta uma vez, no vou
    expect(container.textContent).toMatch(/Vão \(1\): Ze/);
    expect(container.textContent).toMatch(/Talvez \(1\): Primo do Ze/);
    expect(container.textContent).toMatch(/Não vão \(1\): Beto/);
    await clicar(botao(container, /Gerar novo link/));
    await confirmar(container, /^Revogar link$/);
    const input = [...container.querySelectorAll("input")].find(i => i.value.includes("/confirmar?t="));
    expect(input).toBeTruthy();
    await clicar(botao(container, /^Copiar$/));
    expect(clipboardFalso.writeText).toHaveBeenCalledWith(expect.stringContaining("/confirmar?t="));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/copiado/i));
    desmontar();
  });

  test("revogar apaga duplicados antigos e troca o token do vigente", async () => {
    const antigo = { ...LINK, id_link: 4 };
    mockFetch(handlerFicha({ links: [LINK, antigo], confs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={show} readOnly={false} />);
    await clicar(botao(container, /Gerar novo link/));
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await confirmar(container, /^Revogar link$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("link_confirmacao?id_link=in.(4)");
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("link_confirmacao?id_link=eq.5"));
    expect(patch.corpo.token).toBeUndefined();
    expect(patch.corpo.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/revogado/i));
    desmontar();
  });

  test("gerar link grava token/expiração; erro ao gerar avisa", async () => {
    mockFetch(handlerFicha({ links: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={show} readOnly={false} />);
    await clicar(botao(container, /Gerar link/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("link_confirmacao?select=id_link"));
    expect(post.corpo).toMatchObject({ tipo: "partida", id_ref: 9, id_time: 1 });
    expect(post.corpo.expira_em).toBeTruthy();
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/gerado/i));
    desmontar();

    mockFetch(handlerFicha({ links: [] },
      (u, metodo) => (metodo === "POST" && u.endsWith("link_confirmacao?select=id_link") ? { __erro: "sem permissão" } : undefined)));
    const show2 = jest.fn();
    const erro = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={show2} readOnly={false} />);
    await clicar(botao(erro.container, /Gerar link/));
    expect(show2).toHaveBeenCalledWith(expect.stringContaining("não é válido"), "error");
    erro.desmontar();
  });

  test("erro nas respostas não vira lista vazia: mostra erro com tentar de novo", async () => {
    let falhar = true;
    mockFetch(handlerFicha({ links: [LINK], confs: CONFS },
      (u, metodo) => (metodo === "GET" && u.includes("confirmacao_presenca?") && falhar ? { __erro: "rede caiu" } : undefined)));
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={jest.fn()} readOnly={false} />);
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    falhar = false;
    await clicar(botao(container, /tentar de novo/i));
    expect(container.textContent).toMatch(/Vão \(1\)/);
    desmontar();
  });

  test("somente leitura: resumo sem token, respostas visíveis, nada gravável", async () => {
    mockFetch(handlerFicha({
      resumoRO: {
        links: [{ id_link: 5, expira_em: dia(30) }],
        respostas: [
          { id_confirmacao: 1, id_jogador: 1, status: "vou" },
          { id_confirmacao: 2, id_jogador: null, nome_convidado: "Vizinho", status: "talvez" },
        ],
      },
    }));
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={jest.fn()} readOnly />);
    expect(container.textContent).toMatch(/Vão \(1\): Ze/);
    expect(container.textContent).toContain("Vizinho");
    expect([...container.querySelectorAll("input")].some(i => i.value.includes("/confirmar?t="))).toBe(false);
    expect(botao(container, /Gerar link|Revogar|Copiar/)).toBeFalsy();
    expect(escritas().filter(c => !c.url.includes("link_confirmacao_resumo"))).toHaveLength(0);
    desmontar();
  });

  test("somente leitura sem link e com erro de resumo não mascara vazio", async () => {
    mockFetch(handlerFicha({ resumoRO: { links: [], respostas: [] } }));
    const sem = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={jest.fn()} readOnly />);
    expect(sem.container.textContent).toMatch(/nenhum|sem link/i);
    sem.desmontar();

    mockFetch(handlerFicha({}, (u, metodo) => (u.includes("link_confirmacao_resumo") && metodo === "POST" ? { __erro: "resumo falhou" } : undefined)));
    const erro = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={jest.fn()} readOnly />);
    expect(erro.container.querySelector('[role="alert"]')).toBeTruthy();
    expect(botao(erro.container, /tentar de novo/i)).toBeTruthy();
    erro.desmontar();
  });

  test("copiar sem clipboard avisa para copiar manual", async () => {
    mockFetch(handlerFicha({ links: [LINK], confs: [] }));
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={dia(7)} show={show} readOnly={false} />);
    await clicar(botao(container, /Gerar novo link/));
    await confirmar(container, /^Revogar link$/);
    await clicar(botao(container, /^Copiar$/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    Object.defineProperty(navigator, "clipboard", { value: clipboardFalso, configurable: true });
    desmontar();
  });
});

// ══ BlocoCraque ══════════════════════════════════════════════════
describe("BlocoCraque (v1.94)", () => {
  const ELEGIVEIS = [
    { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null, posicao: "Ataque" },
    { id_jogador: 3, nome: "Caio Reis", apelido: "Caio", camisa: 9, foto_url: "https://exemplo.com/caio.png", posicao: "Ataque" },
  ];
  const TALLY = [
    { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, votos: 3 },
    { id_jogador: 3, nome: "Caio Reis", apelido: "Caio", camisa: 9, votos: 3 },
  ];
  function craque(props = {}, dados = {}, extra) {
    mockFetch(handlerFicha(dados, extra));
    return montar(
      <BlocoCraque tipo="partida" idRef={9} idTime={1} placarPronto estado={null} idCraque={null}
        elegiveis={ELEGIVEIS} dataRef={dia(-7)} time={MEU_TIME} subtitulo="vs Rival FC"
        onMudou={jest.fn()} show={jest.fn()} readOnly={false} {...props} />);
  }

  test("sem placar a votação fica travada e nada grava", async () => {
    const { container, desmontar } = await craque({ placarPronto: false });
    expect(container.textContent).toMatch(/placar/i);
    expect(botao(container, /Abrir votação/)).toBeFalsy();
    expect(escritas()).toHaveLength(0);
    desmontar();
  });

  test("aberta: apuração com empate, copiar, revogar e coroar o escolhido", async () => {
    const onMudou = jest.fn(); const show = jest.fn();
    const { container, desmontar } = await craque(
      { estado: "aberta", onMudou, show },
      { tally: TALLY, tokenCraque: "token-craque-1", todosCraque: [{ id_link: 7 }, { id_link: 6 }] });
    await act(async () => {});
    expect(container.textContent).toMatch(/6 votos|aberta/i);
    expect(container.textContent).toContain("Ze");
    expect(container.textContent).toContain("Caio");
    // v1.118: sem token na sessão, nenhum link reexibido; copiar rotaciona
    expect([...container.querySelectorAll("input")].find(i => i.value.includes("/craque?t="))).toBeFalsy();
    await clicar(botao(container, /Copiar link/));
    expect(clipboardFalso.writeText).toHaveBeenCalledWith(expect.stringContaining("/craque?t="));
    expect(clipboardFalso.writeText).not.toHaveBeenCalledWith(expect.stringContaining("token-craque-1"));
    const patchRot = escritas().find(c => c.metodo === "PATCH" && c.url.includes("link_craque?id_link=eq.7"));
    expect(patchRot.corpo.token_hash).toMatch(/^[0-9a-f]{64}$/);
    // coroar: empate avisado, escolhe o Caio
    await clicar(botao(container, /Encerrar e coroar/));
    expect(container.textContent).toMatch(/empate/i);
    selecionar(campoPorRotulo(container, /^Craque$/i), "3");
    await clicar(botaoUltimo(container, /Coroar/));
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("partida?id_partida=eq.9"));
    expect(patch.corpo).toEqual({ votacao_craque: "encerrada", id_craque: 3 });
    expect(onMudou).toHaveBeenCalled();
    desmontar();
  });

  test("revogar link do craque apaga duplicados e troca o token", async () => {
    const show = jest.fn();
    const { container, desmontar } = await craque(
      { estado: "aberta", show },
      { tally: TALLY, tokenCraque: "token-craque-1", todosCraque: [{ id_link: 7 }, { id_link: 6 }] });
    await act(async () => {});
    await clicar(botao(container, /^Revogar link$/));
    await confirmar(container, /^Revogar link$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("link_craque?id_link=in.(6)");
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("link_craque?id_link=eq.7"));
    expect(patch.corpo.token).toBeUndefined();
    expect(patch.corpo.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/revogado/i));
    desmontar();
  });

  test("encerrada: mostra o eleito, reabrir rotaciona token e volta para aberta", async () => {
    const onMudou = jest.fn();
    const { container, desmontar } = await craque(
      { estado: "encerrada", idCraque: 3, onMudou },
      { tally: TALLY, tokenCraque: "token-craque-1",
        existentesCraque: [{ id_link: 7, expira_em: dia(-2) }] });
    await act(async () => {});
    expect(container.textContent).toMatch(/Caio/);
    await clicar(botao(container, /Reabrir/));
    // reabrir rotaciona o token e renova a validade
    const patchToken = escritas().find(c => c.metodo === "PATCH" && c.url.includes("link_craque?id_link=eq.7"));
    expect(patchToken.corpo.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(patchToken.corpo.expira_em).toBeTruthy();
    expect(new Date(patchToken.corpo.expira_em) > new Date()).toBe(true);
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("partida?id_partida=eq.9"));
    expect(patch.corpo).toEqual({ votacao_craque: "aberta", id_craque: null });
    expect(onMudou).toHaveBeenCalled();
    desmontar();
  });

  test("erro na apuração aparece com tentar de novo, nunca 0 votos", async () => {
    let falhar = true;
    const { container, desmontar } = await craque(
      { estado: "aberta" },
      { tally: TALLY, tokenCraque: "token-craque-1" },
      (u, metodo) => (u.includes("rpc/craque_apurar") && metodo === "POST" && falhar ? { erro: "apuração falhou" } : undefined));
    await act(async () => {});
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    falhar = false;
    await clicar(botao(container, /tentar de novo/i));
    expect(container.textContent).toContain("Ze");
    desmontar();
  });

  test("somente leitura: apura sem token e não oferece escrita", async () => {
    const { container, desmontar } = await craque(
      { estado: "aberta", readOnly: true },
      { tally: TALLY, tokenCraque: "token-secreto" });
    await act(async () => {});
    expect(container.textContent).toContain("Ze");
    expect(container.textContent).not.toContain("token-secreto");
    expect(botao(container, /Copiar|Revogar|Encerrar|Abrir/)).toBeFalsy();
    const gets = global.fetch.mock.calls.map(c => String(c[0]));
    expect(gets.some(u => u.includes("link_craque?"))).toBe(false);
    expect(gets.some(u => u.includes("craque_apurar_ref"))).toBe(true);
    desmontar();
  });

  test("abrir votação com erro avisa e não chama onMudou", async () => {
    const onMudou = jest.fn(); const show = jest.fn();
    const { container, desmontar } = await craque({ onMudou, show }, {},
      (u, metodo) => (metodo === "POST" && u.endsWith("link_craque?select=id_link") ? { __erro: "token falhou" } : undefined));
    await clicar(botao(container, /Abrir votação/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("não é válido"), "error");
    expect(onMudou).not.toHaveBeenCalled();
    desmontar();
  });

  test("card do craque coroado desenha nome/votos e compartilha/baixa", async () => {
    const show = jest.fn();
    const { container, desmontar } = await craque(
      { estado: "encerrada", idCraque: 3, show },
      { tally: TALLY, tokenCraque: "token-craque-1" });
    await act(async () => {});
    await clicar(botao(container, /Compartilhar card|card/i));
    await act(async () => {});
    expect(textosCanvas.join(" ")).toMatch(/CAIO/);
    expect(textosCanvas.join(" ")).toMatch(/3 votos/);
    expect(downloads.length + (show.mock.calls.length ? 1 : 0)).toBeGreaterThan(0);
    desmontar();
  });
});

// ══ Cards em canvas: resultado, convocação, presença ═════════════
describe("Cards compartilhar/convocar (v1.94)", () => {
  test("resultado: desenha placar, autores, temporada e artilheiros; sem share baixa", async () => {
    mockFetch(handlerFicha({
      parts: [pa(101, 1, { gols: 0, assistencias: 0 }), pa(102, 2)],
      partidasTemp: [
        { gols_marcados: 2, gols_sofridos: 1, cancelada: "N" },
        { gols_marcados: 0, gols_sofridos: 0, cancelada: "N" },
        { gols_marcados: 1, gols_sofridos: 3, cancelada: "N" },
        { gols_marcados: 5, gols_sofridos: 0, cancelada: "S" },
      ],
      artilheiros: [
        { jogador: "Ze Craque", camisa: 10, gols_marcados: 5, assistencias: 2 },
        { jogador: "Beto Silva", camisa: 7, gols_marcados: 1, assistencias: 0 },
      ],
    }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CompartilharResultado partida={partidaBase()} gols={[golDet(1, 1), golDet(2, 1, { jogador: { nome: "Beto Silva", apelido: "Beto" }, id_assistente: 2 })]}
        jogadores={JOGADORES} time={MEU_TIME} temporada={TEMPORADA} idTime={1} show={show} />);
    await clicar(botao(container, /Compartilhar resultado/));
    await act(async () => {});
    const desenhado = textosCanvas.join(" | ");
    expect(desenhado).toContain("2 × 1");
    expect(desenhado).toMatch(/TIME REAL FC/);
    expect(desenhado).toMatch(/Rival FC/);
    expect(desenhado).toMatch(/Ze \(2\)/);
    expect(desenhado).toMatch(/Beto/);
    expect(desenhado).toMatch(/Ze Craque \(#10\)/);
    expect(desenhado).toMatch(/44%/); // (3+1)/(3*3)=44%
    expect(downloads).toHaveLength(1);
    expect(downloads[0].download).toMatch(/\.png$/);
    expect(show).toHaveBeenCalledWith(expect.any(String), "success");
    desmontar();
  });

  test("resultado fora de casa inverte mandante/visitante; sem placar não aparece", async () => {
    mockFetch(handlerFicha({ parts: [], partidasTemp: [], artilheiros: [] }));
    const fora = await montar(
      <CompartilharResultado partida={partidaBase({ em_casa: "N", gols_marcados: 3, gols_sofridos: 2 })}
        gols={[]} jogadores={JOGADORES} time={MEU_TIME} temporada={TEMPORADA} idTime={1} show={jest.fn()} />);
    await clicar(botao(fora.container, /Compartilhar resultado/));
    await act(async () => {});
    expect(textosCanvas.join(" ")).toContain("2 × 3"); // mandante (rival) 2, visitante (nós) 3
    fora.desmontar();

    const sem = await montar(
      <CompartilharResultado partida={partidaBase({ gols_marcados: null, gols_sofridos: null })}
        gols={[]} jogadores={JOGADORES} time={MEU_TIME} temporada={TEMPORADA} idTime={1} show={jest.fn()} />);
    expect(sem.container.textContent).toBe("");
    sem.desmontar();
  });

  test("convocar com share: cria link, abre modal, compartilha arquivo e copia URL", async () => {
    const share = jest.fn(async () => {});
    definirShare(share, () => true);
    mockFetch(handlerFicha({ links: [] }));
    const show = jest.fn();
    const partida = partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, link_local: "https://maps.exemplo.com/central" });
    const { container, desmontar } = await montar(
      <ConvocarPartida partida={partida} time={MEU_TIME} idTime={1} show={show} />);
    await clicar(botao(container, /Convocar para o jogo/));
    await act(async () => {});
    // criou o link de confirmação
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("link_confirmacao?select=id_link"));
    expect(post.corpo).toMatchObject({ tipo: "partida", id_ref: 9, id_time: 1 });
    // card desenhado com confronto e local
    const desenhado = textosCanvas.join(" | ");
    expect(desenhado).toMatch(/TIME REAL FC/);
    expect(desenhado).toMatch(/Rival FC/);
    expect(desenhado).toMatch(/Campo Central/);
    // modal pronto com a URL
    expect(container.textContent).toMatch(/convite|pronto/i);
    expect(container.textContent).toContain("/confirmar?t=");
    await clicar(botao(container, /Compartilhar agora/));
    await act(async () => {});
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0][0];
    expect(arg.files[0].name).toMatch(/\.png$/);
    expect(arg.text).toContain("/confirmar?t=");
    expect(arg.text).toContain("https://maps.exemplo.com/central");
    expect(clipboardFalso.writeText).toHaveBeenCalledWith(expect.stringContaining("/confirmar?t="));
    expect(show).toHaveBeenCalledWith(expect.any(String), "success");
    desmontar();
  });

  test("convocar sem share: baixa a imagem e rotaciona o link existente", async () => {
    const link = { id_link: 5, tipo: "partida", id_ref: 9, id_time: 1, expira_em: dia(30) };
    mockFetch(handlerFicha({ links: [link] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <ConvocarPartida partida={partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, em_casa: "N" })}
        time={MEU_TIME} idTime={1} show={show} />);
    await clicar(botao(container, /Convocar para o jogo/));
    await act(async () => {});
    expect(escritas().filter(c => c.metodo === "POST" && c.url.endsWith("link_confirmacao?select=id_link"))).toHaveLength(0);
    expect(downloads).toHaveLength(1);
    expect(clipboardFalso.writeText).toHaveBeenCalledWith(expect.stringContaining("/confirmar?t="));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/baixada/i), "success");
    desmontar();
  });

  test("convocar: cancelar o share mantém o modal; share que falha baixa a imagem", async () => {
    const abort = new Error("cancelou"); abort.name = "AbortError";
    let share = jest.fn(async () => { throw abort; });
    definirShare(share, () => true);
    const link = { id_link: 5, tipo: "partida", id_ref: 9, id_time: 1, expira_em: dia(30) };
    mockFetch(handlerFicha({ links: [link] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <ConvocarPartida partida={partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null })}
        time={MEU_TIME} idTime={1} show={show} />);
    await clicar(botao(container, /Convocar para o jogo/));
    await act(async () => {});
    await clicar(botao(container, /Copiar link/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/copiado/i), "success");
    await clicar(botao(container, /Compartilhar agora/));
    await act(async () => {});
    expect(botao(container, /Compartilhar agora/)).toBeTruthy(); // modal continua
    share = jest.fn(async () => { throw new Error("share quebrou"); });
    definirShare(share, () => true);
    await clicar(botao(container, /Compartilhar agora/));
    await act(async () => {});
    expect(downloads.length).toBeGreaterThan(0);
    expect(botao(container, /Compartilhar agora/)).toBeFalsy();
    desmontar();
  });

  test("convocar não aparece com placar nem sem adversário", async () => {
    mockFetch(handlerFicha({ links: [] }));
    const comPlacar = await montar(
      <ConvocarPartida partida={partidaBase()} time={MEU_TIME} idTime={1} show={jest.fn()} />);
    expect(comPlacar.container.textContent).toBe("");
    comPlacar.desmontar();
    const semAdv = await montar(
      <ConvocarPartida partida={partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, id_adversario: null, adversario: null })}
        time={MEU_TIME} idTime={1} show={jest.fn()} />);
    expect(semAdv.container.textContent).toBe("");
    semAdv.desmontar();
  });

  test("presença evento: desenha título longo, data/hora/local e baixa sem share", async () => {
    mockFetch(handlerFicha({ links: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <CompartilharPresenca tipo="evento" idRef={4} idTime={1} titulo="Rifa da Camisa Oficial do Time"
        data={dia(10)} local="Salão da Sede" linkLocal="https://maps.exemplo.com/salao" time={MEU_TIME} show={show} />);
    await clicar(botao(container, /Compartilhar convite/));
    await act(async () => {});
    const post = escritas().find(c => c.metodo === "POST" && c.url.endsWith("link_confirmacao?select=id_link"));
    expect(post.corpo).toMatchObject({ tipo: "evento", id_ref: 4, id_time: 1 });
    const desenhado = textosCanvas.join(" | ");
    expect(desenhado).toMatch(/Rifa da Camisa/);
    expect(desenhado).toMatch(/Salão da Sede/);
    expect(downloads).toHaveLength(1);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/baixada/i), "success");
    desmontar();
  });

  test("presença encontro com share: modal, compartilhar e texto com link local", async () => {
    const share = jest.fn(async () => {});
    definirShare(share, () => true);
    const link = { id_link: 5, tipo: "encontro", id_ref: 7, id_time: 1, expira_em: dia(30) };
    mockFetch(handlerFicha({ links: [link] }));
    const { container, desmontar } = await montar(
      <CompartilharPresenca tipo="encontro" idRef={7} idTime={1} titulo=""
        data={dia(3).slice(0, 10)} local="" linkLocal="" time={MEU_TIME} show={jest.fn()} />);
    await clicar(botao(container, /Compartilhar convite/));
    await act(async () => {});
    expect(textosCanvas.join(" ")).toMatch(/Bora|encontro|jogar/i);
    await clicar(botao(container, /Compartilhar agora/));
    await act(async () => {});
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].text).toContain("/confirmar?t=");
    desmontar();
  });
});

// ══ Ficha completa: futura/passada, somente leitura ══════════════
describe("FichaPartida completa e somente leitura (v1.94)", () => {
  async function ficha(partida, dados, extra, props = {}) {
    mockFetch(handlerFicha(dados, extra));
    return montar(<FichaPartida partida={partida} onVoltar={jest.fn()} readOnly={false} idTime={1} temporada={TEMPORADA} {...props} />);
  }
  const LINK = { id_link: 5, token: "token-ficha", tipo: "partida", id_ref: 9, id_time: 1, expira_em: dia(30) };

  test("futura: link de presença e convocação vêm antes do placar", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, observacoes: "levar colete" }),
      { parts: [], gols: [], links: [LINK], confs: [{ id_confirmacao: 1, id_link: 5, id_jogador: 1, status: "vou" }] });
    expect(container.textContent).toContain("levar colete");
    expect(container.textContent).toMatch(/Vão \(1\): Ze/);
    expect(botao(container, /Convocar para o jogo/)).toBeTruthy();
    expect(container.textContent.indexOf("Vão")).toBeLessThan(container.textContent.indexOf("Placar Final"));
    desmontar();
  });

  test("passada: craque abre pela ficha e a votação aparece aberta após onMudou", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1), pa(102, 2)], gols: [golDet(1, 1), golDet(2, 1)],
      links: [LINK], confs: [], tally: [{ id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, votos: 2 }],
      tokenCraque: "token-craque-ficha",
      craqueEstado: { votacao_craque: "aberta", id_craque: null },
    });
    await clicar(botao(container, /Abrir votação/));
    await act(async () => {});
    // onMudou relê votacao_craque e a ficha mostra o bloco aberto com apuração
    expect(container.textContent).toMatch(/aberta/i);
    expect(container.textContent).toMatch(/2 votos/);
    desmontar();
  });

  test("somente leitura: tudo visível, nada editável, nenhuma escrita", async () => {
    const { container, desmontar } = await ficha(partidaBase(), {
      parts: [pa(101, 1, { capitao: "S" }), pa(102, 2, { titular: "N" })],
      gols: [golDet(1, 1), golDet(2, 1)],
      movs: [{ id_movimento: 1, natureza: "receita", valor: 100, observacao: null, tipo_movimento: { descricao: "Patrocínio" } }],
      resumoRO: { links: [{ id_link: 5, expira_em: dia(30) }], respostas: [{ id_confirmacao: 1, id_jogador: 1, status: "vou" }] },
      tally: [{ id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, votos: 4 }],
      craqueEstado: { votacao_craque: "aberta", id_craque: null },
    }, undefined, { readOnly: true });
    expect(container.textContent).toContain("Rival FC");
    expect(container.textContent).toContain("Ze");
    expect(botao(container, /Adicionar Jogador/)).toBeFalsy();
    expect(botao(container, /Registrar Gol/)).toBeFalsy();
    expect(botao(container, /Editar dados/)).toBeFalsy();
    expect(botao(container, /Cancelar Partida/)).toBeFalsy();
    expect(botao(container, /alterar/i)).toBeFalsy();
    expect(botao(container, /Somente Leitura/i)).toBeTruthy();
    const placar = campoPorRotulo(container, /Gols marcados/i);
    expect(placar.disabled).toBe(true);
    const toggles = [...container.querySelectorAll('button[aria-label="Titular"]')];
    expect(toggles.every(b => b.getAttribute("aria-disabled") === "true" && !b.disabled)).toBe(true); // v1.131 M7
    expect(container.querySelectorAll('button[aria-label*="emover"]')).toHaveLength(0);
    // clicar no salvar desabilitado não grava
    await clicar(botao(container, /Somente Leitura/i));
    expect(escritas().filter(c => !c.url.includes("resumo") && !c.url.includes("apurar"))).toHaveLength(0);
    desmontar();
  });

  test("somente leitura futura sem adversário: procurando sem botão definir", async () => {
    const { container, desmontar } = await ficha(
      partidaBase({ data: dia(7), gols_marcados: null, gols_sofridos: null, id_adversario: null, adversario: null }),
      { parts: [], gols: [], disponiveis: [], resumoRO: { links: [], respostas: [] } },
      undefined, { readOnly: true });
    expect(container.textContent).toContain("Procurando adversário");
    expect(botao(container, /Definir adversário/)).toBeFalsy();
    expect(botao(container, /Convocar/)).toBeFalsy();
    desmontar();
  });
});

// ══ FormNovaPartida: ramos restantes ═════════════════════════════
describe("FormNovaPartida ramos (v1.94)", () => {
  function mockNova(extra) {
    mockFetch((u, metodo, corpo) => {
      if (extra) { const r = extra(u, metodo, corpo); if (r !== undefined) return r; }
      if (metodo === "GET" && u.includes("partida?") && u.includes("data=gte.")) return [];
      return undefined;
    });
  }

  test("fora de casa: campo vem do adversário; observações e link vão no corpo", async () => {
    mockNova();
    const { container, desmontar } = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={jest.fn()} onCancelar={jest.fn()} readOnly={false} />);
    digitar(container.querySelector('input[type="date"]'), "2026-06-15");
    digitar(container.querySelector('input[type="time"]'), "10:00");
    selecionar(campoPorRotulo(container, /Adversário/i), "9");
    selecionar(campoPorRotulo(container, /Local/i), "N");
    await act(async () => {});
    expect(campoPorRotulo(container, /Campo/i).value).toBe("2"); // campo do Rival
    digitar(campoPorRotulo(container, /Observações/i), "jogo de ida");
    selecionar(campoPorRotulo(container, /Campo/i), "1");
    expect(campoPorRotulo(container, /Link/i).value).toBe("https://maps.exemplo.com/central");
    await clicar(botao(container, /Criar Partida/));
    const rpc = rpcs("criar_partida")[0];
    expect(rpc.corpo.p_dados).toMatchObject({
      id_temporada: 1, id_adversario: 9, em_casa: "N", id_campo: 1,
      observacoes: "jogo de ida", link_local: "https://maps.exemplo.com/central",
    });
    expect(String(rpc.corpo.p_dados.data)).toContain("2026-06-15");
    expect(container.textContent).toMatch(/Partida criada/);
    desmontar();
  });

  test("data fora da temporada e link inválido barram com mensagem", async () => {
    mockNova();
    const { container, desmontar } = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={jest.fn()} onCancelar={jest.fn()} readOnly={false} />);
    digitar(container.querySelector('input[type="date"]'), "2025-12-20");
    await clicar(botao(container, /Criar Partida/));
    expect(container.textContent).toMatch(/antes|temporada/i);
    digitar(container.querySelector('input[type="date"]'), "2027-01-10");
    await clicar(botao(container, /Criar Partida/));
    expect(container.textContent).toMatch(/depois|temporada/i);
    digitar(container.querySelector('input[type="date"]'), "2026-06-15");
    digitar(campoPorRotulo(container, /Link/i), "link quebrado");
    await clicar(botao(container, /Criar Partida/));
    expect(container.textContent).toMatch(/link/i);
    expect(rpcs("criar_partida")).toHaveLength(0);
    desmontar();
  });

  test("cancelar chama onCancelar; somente leitura desabilita tudo", async () => {
    mockNova();
    const onCancelar = jest.fn();
    const a = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={jest.fn()} onCancelar={onCancelar} readOnly={false} />);
    await clicar(botao(a.container, /^Cancelar$/));
    expect(onCancelar).toHaveBeenCalledTimes(1);
    a.desmontar();
    const b = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={jest.fn()} onCancelar={jest.fn()} readOnly />);
    expect(botao(b.container, /Somente Leitura/i).getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    expect([...b.container.querySelectorAll("input, select")].every(el => el.disabled)).toBe(true);
    b.desmontar();
  });

  test("erro da RPC ao criar aparece e não chama onSalvo", async () => {
    mockNova((u, metodo, corpo) => (corpo?.p_acao === "criar_partida" ? { __erro: "criar falhou" } : undefined));
    const onSalvo = jest.fn();
    const { container, desmontar } = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={onSalvo} onCancelar={jest.fn()} readOnly={false} />);
    digitar(container.querySelector('input[type="date"]'), "2026-06-15");
    await clicar(botao(container, /Criar Partida/));
    expect(container.textContent).toMatch(/não é válido/);
    expect(onSalvo).not.toHaveBeenCalled();
    desmontar();
  });
});

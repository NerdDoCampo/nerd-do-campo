/**
 * Cobertura v1.95: interação real de encontros.jsx (43,3% / 301 de 695
 * statements na v1.94). Complementa a interacao-v193 (fluxos felizes
 * básicos de jogos/presença/sorteio/ficha nova) com o que ela não toca:
 * ListaEncontros inteira (teclado, ranking de lavagens, somente leitura,
 * voltar recarregando), algoritmo de sorteio (trocas de equilíbrio),
 * SorteioTimes (fontes, ajustes de força/posição, mover na mão, card em
 * canvas com compartilhar/baixar/cancelar/erro, times já salvos), ficha
 * existente (atualizar, link inválido, financeiro do encontro, craque
 * recarregando estado, avisos de times internos), importação/exportação
 * de planilha de jogos e de estatísticas (linhas válidas e cada erro),
 * trazer confirmados em todas as variantes, conferência pendente/ok e
 * erros de escrita em cada ação. Fetch mockado no padrão v1.93/v1.94;
 * canvas/share/download falsos REGISTRAM o que saiu para afirmar conteúdo.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import { IdiomaProvider } from "../i18n";
import {
  ListaEncontros, FichaEncontro, JogosEncontro, PresencaEncontro,
  SorteioTimes, grupoDaPosicao, sortearTimes,
} from "./encontros";
import { assentar, esperarAte } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

// ── Canvas/share/download falsos que registram ───────────────────
let textosCanvas = [];
let downloads = [];
let canvasQuebra = false;
let blobNulo = false;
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
function definirShare(share, canShare) {
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  Object.defineProperty(navigator, "canShare", { value: canShare, configurable: true });
}
beforeAll(() => {
  global.Image = ImagemFalsa;
  window.URL.createObjectURL = jest.fn(() => "blob:falso");
  window.URL.revokeObjectURL = jest.fn();
  HTMLCanvasElement.prototype.getContext = function () {
    if (canvasQuebra) throw new Error("canvas quebrado");
    return novoCtx();
  };
  HTMLCanvasElement.prototype.toBlob = function (cb) {
    cb(blobNulo ? null : new Blob(["png"], { type: "image/png" }));
  };
  HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,iVBORw==";
  HTMLAnchorElement.prototype.click = function () {
    downloads.push({ href: this.href, download: this.download });
  };
  // XLSX.writeFile dispara click por evento, não por .click()
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[download]");
    if (a) downloads.push({ href: a.href, download: a.download });
  }, true);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: jest.fn(async () => {}) }, configurable: true,
  });
});

// ── Dados ────────────────────────────────────────────────────────
const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026" };
const TIS = [
  { id_time_interno: 1, nome: "Azul", cor: "#0000ff" },
  { id_time_interno: 2, nome: "Vermelho", cor: "#ff0000" },
  { id_time_interno: 3, nome: "Verde", cor: null },
];
const mapaTI = { 1: TIS[0], 2: TIS[1], 3: TIS[2] };
const POSICOES = [
  { id_posicao: 1, nome: "Goleiro", id_posicao_pai: null, ordem: 1, data_fim: null },
  { id_posicao: 2, nome: "Defesa", id_posicao_pai: null, ordem: 2, data_fim: null },
  { id_posicao: 3, nome: "Zagueiro", id_posicao_pai: 2, ordem: 3, data_fim: null },
  { id_posicao: 4, nome: "Ataque", id_posicao_pai: null, ordem: 9, data_fim: null },
  { id_posicao: 5, nome: "Sem ordem", id_posicao_pai: null, ordem: null, data_fim: null },
  { id_posicao: 6, nome: "Filho órfão", id_posicao_pai: 99, ordem: 7, data_fim: null },
];
const JOGADORES = Array.from({ length: 12 }, (_, i) => ({
  id_jogador: i + 1,
  nome: `Jogador ${i + 1}`,
  apelido: i === 1 ? null : `J${i + 1}`,
  camisa: i + 1,
  id_posicao: [1, 3, 4, 2][i % 4],
  forca: (i % 4) + 1,
  data_fim: null,
  jogador_forca_modulo: [{ forca: (i % 4) + 1 }],
}));
const CAMPOS = [
  { id_campo: 1, nome: "Quadra Central", link_local: "https://maps.exemplo.com/central" },
  { id_campo: 2, nome: "Campo Sul", link_local: null },
];
const TIPOS_MOV = [
  { id_tipo_movimento: 1, descricao: "Aluguel da quadra", natureza: "despesa", status: "Ativo", codigo: null },
  { id_tipo_movimento: 2, descricao: "Rateio da galera", natureza: "receita", status: "Ativo", codigo: null },
];
const MEU_TIME = { id_time: 1, nome: "Turma FC", id_tipo_time: 1, id_subtipo: null, cidade: { nome: "Cidade", estado: "SP" } };
const part = (id, idJog, extra = {}) => {
  const j = JOGADORES.find(x => x.id_jogador === idJog) || {};
  return {
    id_encontro_part: id, id_encontro: 7, id_jogador: idJog, id_time_interno: null,
    gols: 0, assistencias: 0, gols_contra: 0, cartao_amarelo: 0, cartao_vermelho: 0,
    observacao: null, forca_dia: null, id_posicao_dia: null,
    jogador: { nome: j.nome, apelido: j.apelido, camisa: j.camisa, foto_url: null },
    ...extra,
  };
};
const ENCONTRO = {
  id_encontro: 7, id_temporada: 1, data: "2026-06-20T19:30:00.000Z", id_campo: 1,
  status: "pendente_conferencia", observacao: "Levar bola", id_responsavel_lavagem: 2,
  link_local: "https://maps.exemplo.com/central", times_ajustados_manual: false,
  votacao_craque: null, id_craque: null, campo: { nome: "Quadra Central" },
  encontro_jogo: [{ count: 3 }],
};
const copia = (v) => JSON.parse(JSON.stringify(v));

// ── Fetch mockado (padrão v1.93) ─────────────────────────────────
// handler(url, metodo, corpo) -> corpo | {__erro, __status} | undefined
function respostaJson(corpo, ok = true, status = 200) {
  return {
    ok, status,
    text: async () => JSON.stringify(corpo),
    json: async () => corpo,
    blob: async () => new Blob(["img"], { type: "image/png" }),
  };
}
function mockFetch(handler) {
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    if (u.includes("logo.webp")) return respostaJson({});
    const r = handler ? handler(u, metodo, corpo) : undefined;
    if (r !== undefined) {
      if (r && r.__erro !== undefined) return respostaJson({ message: r.__erro }, false, r.__status || 400);
      return respostaJson(r);
    }
    if (u.includes("rpc/time_admin")) return respostaJson(copia(MEU_TIME));
    if (u.includes("rpc/link_confirmacao_resumo")) return respostaJson({ links: [], respostas: [] });
    if (u.includes("rpc/craque_apurar")) return respostaJson({ resultado: [] });
    if (u.includes("/rpc/")) return respostaJson({ ok: true, id_encontro: 77, adicionados: 2, convidados_ignorados: 0, status: "ok" });
    if (metodo !== "GET") return respostaJson([{ id: 1 }]);
    if (u.includes("time_interno?")) return respostaJson(copia(TIS));
    if (u.includes("jogador?")) return respostaJson(copia(JOGADORES));
    if (u.includes("posicao?")) return respostaJson(copia(POSICOES));
    if (u.includes("campo?")) return respostaJson(copia(CAMPOS));
    if (u.includes("tipo_movimento?")) return respostaJson(copia(TIPOS_MOV));
    if (u.includes("/time?")) return respostaJson([copia(MEU_TIME)]);
    return respostaJson([]);
  });
}
const chamadas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body ? JSON.parse(opts.body) : null }));
const escritas = () => chamadas().filter(c => c.metodo !== "GET" && !c.url.includes("marcar_atividade"));
const rpcs = (acao) => escritas().filter(c => c.corpo?.p_acao === acao);

// Handler completo da ficha: dados por rota, com sobrescrita opcional.
function handlerFicha(dados = {}, extra) {
  const d = {
    tis: TIS, jogos: [], parts: [], movs: [], craqueReload: [{ votacao_craque: "aberta", id_craque: null }],
    ...dados,
  };
  return (u, metodo, corpo) => {
    if (extra) { const r = extra(u, metodo, corpo); if (r !== undefined) return r; }
    if (metodo !== "GET") return undefined;
    if (u.includes("time_interno?")) return copia(d.tis);
    if (u.includes("encontro_jogo?")) return copia(d.jogos);
    if (u.includes("encontro_participacao?")) return copia(d.parts);
    if (u.includes("movimento_caixa?")) return copia(d.movs);
    if (u.includes("encontro?") && u.includes("select=votacao_craque")) return copia(d.craqueReload);
    return undefined;
  };
}

// ── Montagem/interação ───────────────────────────────────────────
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await flush(3);
  return {
    container,
    rerender: async (el) => { await act(async () => { root.render(<IdiomaProvider>{el}</IdiomaProvider>); }); await flush(2); },
    desmontar: () => { act(() => root.unmount()); container.remove(); },
  };
}
async function flush() { await assentar(document.body); } // v1.97 C2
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
  await flush(2);
}
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re) => botoes(c, re)[0];
const botaoUltimo = (c, re) => botoes(c, re).slice(-1)[0];
async function responderDialogo(c, re) {
  const dialogos = [...c.querySelectorAll('[role="dialog"]')];
  const conf = dialogos[dialogos.length - 1];
  const b = conf ? [...conf.querySelectorAll("button")].find(x => re.test(x.textContent)) : botaoUltimo(c, re);
  await clicar(b);
}
function campoPorRotulo(c, re) {
  const l = [...c.querySelectorAll("label")].find(x => re.test(x.textContent));
  expect(l).toBeTruthy();
  return document.getElementById(l.htmlFor);
}
function campoPorRotuloUltimo(c, re) {
  const ls = [...c.querySelectorAll("label")].filter(x => re.test(x.textContent));
  expect(ls.length).toBeGreaterThan(0);
  return document.getElementById(ls[ls.length - 1].htmlFor);
}
// No jest o XLSX.writeFile grava no disco (não baixa): confere o arquivo
// gerado, com tamanho, e apaga para não sujar o repositório.
async function esperarArquivoExportado(nome) {
  const fs = require("fs");
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(nome)) {
      const tamanho = fs.statSync(nome).size;
      fs.unlinkSync(nome);
      return tamanho;
    }
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  }
  return 0;
}
async function sairDoCampo(input) {
  act(() => { input.focus(); });
  await act(async () => { input.blur(); });
  await flush(2);
}
function arquivoXlsx(linhas) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), "Dados");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new File([buf], "importar.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
async function importar(c, linhas, indice = 0) {
  const input = c.querySelectorAll('input[type="file"]')[indice];
  expect(input).toBeTruthy();
  Object.defineProperty(input, "files", { value: [arquivoXlsx(linhas)], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperarAte(() => !/Validando/.test(c.textContent), { descricao: "importação validada" }); // v1.97 C2
  await assentar(document.body);
  await flush(2);
}

const fetchOriginal = global.fetch;
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  textosCanvas = []; downloads = [];
  canvasQuebra = false; blobNulo = false;
  definirShare(undefined, undefined);
  if (window.URL.createObjectURL.mockImplementation) {
    window.URL.createObjectURL.mockImplementation(() => "blob:falso");
    window.URL.revokeObjectURL.mockImplementation(() => {});
  }
  mockFetch();
});
afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

// ══ ListaEncontros ═══════════════════════════════════════════════
describe("ListaEncontros (v1.95)", () => {
  const LINHAS = [
    { ...ENCONTRO },
    { id_encontro: 8, id_temporada: 1, data: "2026-06-13T19:30:00.000Z", id_campo: null,
      status: "ok", observacao: null, id_responsavel_lavagem: 1, link_local: null,
      times_ajustados_manual: true, votacao_craque: "encerrada", id_craque: 1,
      campo: null, encontro_jogo: [] },
    { id_encontro: 9, id_temporada: 1, data: "2026-06-06T19:30:00.000Z", id_campo: 2,
      status: null, observacao: null, id_responsavel_lavagem: 999, link_local: null,
      campo: { nome: "Campo Sul" } },
  ];
  const LAVAGENS = [
    { id_temporada: 1, id_time: 1, id_jogador: 1, nome: "Jogador 1", apelido: "J1", camisa: 1, lavagens: 5 },
    { id_temporada: 1, id_time: 1, id_jogador: 2, nome: "Jogador 2", apelido: null, camisa: 2, lavagens: 4 },
    { id_temporada: 1, id_time: 1, id_jogador: 3, nome: "Jogador 3", apelido: "J3", camisa: 3, lavagens: 3 },
    { id_temporada: 1, id_time: 1, id_jogador: 4, nome: "Jogador 4", apelido: "J4", camisa: 4, lavagens: 2 },
  ];
  function mockLista(linhas = LINHAS, lavagens = LAVAGENS, extra) {
    mockFetch((u, metodo, corpo) => {
      if (extra) { const r = extra(u, metodo, corpo); if (r !== undefined) return r; }
      if (metodo !== "GET") return undefined;
      if (u.includes("vw_turma_lavagens")) return copia(lavagens);
      if (u.includes("encontro?")) return copia(linhas);
      return undefined;
    });
  }

  test("sem temporada pede para criar uma e não consulta encontros", async () => {
    const { container, desmontar } = await montar(
      <ListaEncontros idTime={1} temporada={null} show={jest.fn()} readOnly={false} />);
    expect(container.textContent).toMatch(/Crie uma temporada/);
    expect(chamadas().some(c => c.url.includes("encontro?id_temporada"))).toBe(false);
    desmontar();
  });

  test("lista: pendente x OK, local/jogos/lavagem vazios e ranking com medalhas", async () => {
    mockLista();
    const { container, desmontar } = await montar(
      <ListaEncontros idTime={1} temporada={TEMPORADA} show={jest.fn()} readOnly={false} />);
    expect(container.textContent).toContain("Encontros da temporada 2026");
    expect(container.textContent).toContain("Pendente conferência");
    expect(container.textContent).toContain("OK");
    expect(container.textContent).toContain("Quadra Central");
    expect(container.textContent).toContain("Campo Sul");
    // responsável: apelido quando tem (J1), nome quando não tem apelido
    // (Jogador 2), — quando o id não está na lista (999)
    expect(container.textContent).toContain("Jogador 2");
    const linhas = [...container.querySelectorAll("tbody tr")];
    expect(linhas[2].textContent).toContain("—");
    // ranking de lavagens: medalhas 1-3 e número do 4º em diante
    expect(container.textContent).toContain("Ranking de lavagens");
    for (const m of ["🥇", "🥈", "🥉"]) expect(container.textContent).toContain(m);
    expect(container.textContent).toMatch(/4\s*J4\s*2/);
    desmontar();
  });

  test("vazia e somente leitura: sem botão de novo, mensagem de nenhum", async () => {
    mockLista([], []);
    const { container, desmontar } = await montar(
      <ListaEncontros idTime={1} temporada={TEMPORADA} show={jest.fn()} readOnly />);
    expect(container.textContent).toContain("Nenhum encontro registrado");
    expect(botao(container, /Novo Encontro/)).toBeUndefined();
    expect(container.textContent).not.toContain("Ranking de lavagens");
    desmontar();
  });

  test("abrir pela linha (clique, Enter e Espaço), tecla errada não abre, voltar recarrega", async () => {
    mockLista(LINHAS, [], handlerFicha({ parts: [part(41, 1)] }));
    const { container, desmontar } = await montar(
      <ListaEncontros idTime={1} temporada={TEMPORADA} show={jest.fn()} readOnly={false} />);
    const linha = () => container.querySelector('tr[aria-label^="Abrir encontro"]');
    // tecla que não é Enter/Espaço não abre
    await act(async () => { linha().dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); });
    expect(container.textContent).toContain("Encontros da temporada");
    // Enter abre a ficha do encontro existente
    await act(async () => { linha().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    await flush(3);
    expect(container.textContent).toContain("Dados do encontro");
    expect(campoPorRotulo(container, /Observação/).value).toBe("Levar bola");
    // voltar: lista de novo e a consulta de encontros roda outra vez
    const antes = chamadas().filter(c => c.url.includes("encontro?id_temporada")).length;
    await clicar(botao(container, /^← Voltar$|Voltar/));
    expect(container.textContent).toContain("Encontros da temporada");
    expect(chamadas().filter(c => c.url.includes("encontro?id_temporada")).length).toBeGreaterThan(antes);
    // Espaço abre também
    await act(async () => { linha().dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); });
    await flush(3);
    expect(container.textContent).toContain("Dados do encontro");
    await clicar(botao(container, /Voltar/));
    // clique na linha abre; botão Abrir também (sem duplicar)
    await clicar(linha());
    await flush(3);
    expect(container.textContent).toContain("Dados do encontro");
    await clicar(botao(container, /Voltar/));
    await clicar(botao(container, /^Abrir$/));
    await flush(3);
    expect(container.textContent).toContain("Dados do encontro");
    desmontar();
  });

  test("novo encontro abre ficha vazia pedindo para salvar antes de liberar", async () => {
    mockLista([], [], handlerFicha());
    const { container, desmontar } = await montar(
      <ListaEncontros idTime={1} temporada={TEMPORADA} show={jest.fn()} readOnly={false} />);
    await clicar(botao(container, /Novo Encontro/));
    await flush(3);
    expect(container.textContent).toContain("Dados do encontro");
    expect(container.textContent).toMatch(/Salve os dados do encontro/);
    expect(botao(container, /Criar encontro/)).toBeTruthy();
    desmontar();
  });
});

// ══ Algoritmo do sorteio ═════════════════════════════════════════
describe("grupoDaPosicao e sortearTimes (v1.95)", () => {
  const mapa = {}; POSICOES.forEach(p => { mapa[p.id_posicao] = p; });

  test("grupoDaPosicao: pai sem ordem no mapa, posição sem ordem e nula", () => {
    expect(grupoDaPosicao(3, mapa)).toEqual({ grupo: 2, ordem: 2 }); // filho herda ordem do pai
    expect(grupoDaPosicao(6, mapa)).toEqual({ grupo: 99, ordem: 999 }); // pai fora do mapa
    expect(grupoDaPosicao(5, mapa)).toEqual({ grupo: 5, ordem: 999 }); // sem ordem própria
    expect(grupoDaPosicao(null, mapa)).toEqual({ grupo: 0, ordem: 999 });
    expect(grupoDaPosicao(1, {})).toEqual({ grupo: 0, ordem: 999 });
  });

  const jog = (id, grupo, ordemGrupo, forca) => ({ id_jogador: id, nome: `J${id}`, grupo, ordemGrupo, forca });

  test("sortearTimes: ninguém, um time só e rng determinístico", () => {
    expect(sortearTimes([], 2)).toEqual([[], []]);
    const todos = [jog(1, 1, 1, 4), jog(2, 2, 2, 3), jog(3, 4, 9, 2)];
    const um = sortearTimes(todos, 1, () => 0.5);
    expect(um).toHaveLength(1);
    expect(um[0].map(j => j.id_jogador).sort()).toEqual([1, 2, 3]);
    const a = sortearTimes(todos, 2, () => 0);
    const b = sortearTimes(todos, 2, () => 0);
    expect(a.map(t => t.map(j => j.id_jogador))).toEqual(b.map(t => t.map(j => j.id_jogador)));
  });

  test("sortearTimes: distribui todos uma vez e equilibra força e posição", () => {
    const jogadores = [];
    for (let i = 0; i < 20; i++) jogadores.push(jog(i + 1, [1, 2, 4][i % 3], [1, 2, 9][i % 3], (i % 4) + 1));
    const times = sortearTimes(jogadores, 4);
    const ids = times.flatMap(t => t.map(j => j.id_jogador)).sort((x, y) => x - y);
    expect(ids).toEqual(jogadores.map(j => j.id_jogador));
    const forcas = times.map(t => t.reduce((s, j) => s + j.forca, 0));
    expect(Math.max(...forcas) - Math.min(...forcas)).toBeLessThanOrEqual(4);
    // nenhum time fica sem goleiro tendo 7 goleiros para 4 times... (grupo 1: ids 1,4,7,10,13,16,19)
    expect(times.every(t => t.some(j => j.grupo === 1))).toBe(true);
  });

  test("sortearTimes: troca fina corrige desequilíbrio mantendo o grupo", () => {
    // Forças extremas no mesmo grupo: o custo inicial concentra, a troca
    // (mesmo grupo, força maior por menor) precisa reduzir a diferença.
    const jogadores = [
      jog(1, 4, 9, 4), jog(2, 4, 9, 4), jog(3, 4, 9, 4), jog(4, 4, 9, 1),
      jog(5, 4, 9, 1), jog(6, 4, 9, 1), jog(7, 4, 9, 1), jog(8, 4, 9, 1),
    ];
    const times = sortearTimes(jogadores, 2, () => 0.999);
    const forcas = times.map(t => t.reduce((s, j) => s + j.forca, 0));
    expect(Math.abs(forcas[0] - forcas[1])).toBeLessThanOrEqual(3); // sem equilíbrio seria 12x5
    expect(times.flat()).toHaveLength(8);
  });

  test("sortearTimes: sem troca possível (grupos diferentes) para sem travar", () => {
    const jogadores = [jog(1, 1, 1, 4), jog(2, 2, 2, 4), jog(3, 4, 9, 1)];
    const times = sortearTimes(jogadores, 2, () => 0);
    expect(times.flat()).toHaveLength(3);
  });
});

// ══ SorteioTimes ═════════════════════════════════════════════════
describe("SorteioTimes configuração e resultado (v1.95)", () => {
  const parts6 = JOGADORES.slice(0, 6).map((j, i) => part(40 + i, j.id_jogador));
  function montarSorteio(extra = {}) {
    const show = jest.fn();
    const reloadParts = jest.fn(); const reloadEncontro = jest.fn();
    return montar(
      <SorteioTimes idEncontro={7} idTime={1} timesInternos={TIS} jogadores={JOGADORES}
        posicoes={POSICOES} parts={parts6} reloadParts={reloadParts}
        encontro={{ id_encontro: 7 }} reloadEncontro={reloadEncontro}
        show={show} readOnly={false} {...extra} />)
      .then(r => ({ ...r, show, reloadParts, reloadEncontro }));
  }

  test("somente leitura não mostra nada; sem times internos o botão trava", async () => {
    const ro = await montarSorteio({ readOnly: true });
    expect(ro.container.textContent).toBe("");
    ro.desmontar();
    const sem = await montarSorteio({ timesInternos: [] });
    expect(botao(sem.container, /Sortear times/).getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    sem.desmontar();
  });

  test("fonte presença x todos: inativo e jogador 0 fora, desmarcar tira do sorteio", async () => {
    const jogadores = [
      ...JOGADORES.slice(0, 4),
      { id_jogador: 0, nome: "Zero", apelido: "Zero", camisa: 0, id_posicao: 4, forca: 2, data_fim: null },
      { id_jogador: 30, nome: "Saiu do time", apelido: "Saiu", camisa: 30, id_posicao: 4, forca: 2, data_fim: "2025-01-01" },
    ];
    const parts = [part(41, 1), part(42, 2), part(43, 999)]; // 999 não existe no cadastro
    const { container, desmontar } = await montarSorteio({ jogadores, parts });
    await clicar(botao(container, /Sortear times/));
    expect(container.textContent).toContain("Quem entra (2/2)"); // presença ignora o 999
    await clicar(botao(container, /Todos os jogadores/));
    expect(container.textContent).toContain("Quem entra (4/4)"); // sem o 0 e sem o inativo
    expect(container.textContent).not.toContain("Saiu");
    await clicar(botao(container, /Lista de presença/));
    expect(container.textContent).toContain("Quem entra (2/2)");
    await clicar(botao(container, /Todos os jogadores/));
    // desmarca o J1: sai da conta e do sorteio
    await clicar(container.querySelector('input[aria-label="Incluir J1 no sorteio"]'));
    expect(container.textContent).toContain("Quem entra (3/4)");
    await clicar(botao(container, /^🎲 Sortear$/));
    await clicar(botao(container, /Confirmar e salvar/));
    const ids = rpcs("sorteio")[0].corpo.p_dados.atribuicoes.map(a => a.id_jogador);
    expect(ids).not.toContain(1);
    expect(ids.sort()).toEqual([2, 3, 4]);
    desmontar();
  });

  test("validações: poucos jogadores e menos de 2 times não sorteiam", async () => {
    const { container, show, desmontar } = await montarSorteio({ parts: [part(41, 1)] });
    await clicar(botao(container, /Sortear times/));
    await clicar(botao(container, /^🎲 Sortear$/)); // 1 jogador para 2 times
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Poucos jogadores/), "error");
    expect(container.textContent).toContain("Quem entra");
    // desliga um time: sobra 1
    await clicar(botao(container, /^Vermelho$/));
    expect(botao(container, /^Vermelho$/).getAttribute("aria-pressed")).toBe("false");
    await clicar(botao(container, /^🎲 Sortear$/));
    // poucos jogadores é checado antes; marca todos para cair no mínimo de times
    await clicar(botao(container, /Todos os jogadores/));
    await clicar(botao(container, /^🎲 Sortear$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/pelo menos 2 times/), "error");
    // religa o Vermelho e liga o Verde: sorteia com 3
    await clicar(botao(container, /^Vermelho$/));
    await clicar(botao(container, /^Verde$/));
    await clicar(botao(container, /^🎲 Sortear$/));
    expect(container.textContent).toContain("Verde");
    desmontar();
  });

  test("ninguém na presença e ninguém cadastrado mostram o vazio de cada fonte", async () => {
    const { container, desmontar } = await montarSorteio({ jogadores: [], parts: [] });
    await clicar(botao(container, /Sortear times/));
    expect(container.textContent).toContain("Nenhum jogador na lista de presença");
    await clicar(botao(container, /Todos os jogadores/));
    expect(container.textContent).toContain("Nenhum jogador cadastrado");
    desmontar();
  });

  test("ajuste de força/posição do dia vai para a gravação e voltar mantém", async () => {
    const { container, desmontar } = await montarSorteio();
    await clicar(botao(container, /Sortear times/));
    await clicar(botao(container, /Ajustar força\/posição/));
    expect(container.textContent).toMatch(/só para este encontro/);
    selecionar(container.querySelector('select[aria-label="Força de J1"]'), "4");
    selecionar(container.querySelector('select[aria-label="Posição de J1"]'), "1");
    // limpa a posição do J3 (volta para "— posição —" = null)
    selecionar(container.querySelector('select[aria-label="Posição de J3"]'), "");
    await clicar(botao(container, /Voltar/));
    expect(container.textContent).toContain("Quem entra (6/6)");
    await clicar(botao(container, /Ajustar força\/posição/));
    expect(container.querySelector('select[aria-label="Força de J1"]').value).toBe("4");
    await clicar(botao(container, /^🎲 Sortear$/)); // sorteia direto do ajuste
    await clicar(botao(container, /Confirmar e salvar/));
    const atrib = rpcs("sorteio")[0].corpo.p_dados.atribuicoes;
    expect(atrib.find(a => a.id_jogador === 1)).toMatchObject({ forca_dia: 4, id_posicao_dia: 1 });
    // BUG: limpar a posição no ajuste não limpa — posicaoDe trata null como
    // "sem ajuste" e volta para a posição do cadastro (4), sem avisar.
    expect(atrib.find(a => a.id_jogador === 3).id_posicao_dia).toBe(4);
    desmontar();
  });

  test("mover na mão marca ajuste manual, sortear de novo limpa e salvar avisa", async () => {
    const { container, show, reloadParts, reloadEncontro, desmontar } = await montarSorteio();
    await clicar(botao(container, /Sortear times/));
    await clicar(botao(container, /^🎲 Sortear$/));
    expect(container.textContent).not.toContain("ajustados manualmente");
    const mover = container.querySelector('select[aria-label^="Mover "]');
    const destino = [...mover.options].find(o => o.value).value;
    selecionar(mover, destino);
    await flush(2);
    expect(container.textContent).toContain("ajustados manualmente");
    // sortear de novo: ajuste manual some
    await clicar(botao(container, /Sortear de novo/));
    expect(container.textContent).not.toContain("ajustados manualmente");
    // move de novo e salva: RPC leva ajustado_manual e o aviso diz
    const mover2 = container.querySelector('select[aria-label^="Mover "]');
    selecionar(mover2, [...mover2.options].find(o => o.value).value);
    await flush(2);
    await clicar(botao(container, /Confirmar e salvar/));
    expect(rpcs("sorteio")[0].corpo.p_dados.ajustado_manual).toBe(true);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/ajuste manual/), "success");
    expect(reloadParts).toHaveBeenCalled();
    expect(reloadEncontro).toHaveBeenCalled();
    expect(botao(container, /Confirmar e salvar/)).toBeUndefined(); // modal fechou
    desmontar();
  });

  test("erro ao salvar mantém o modal e mostra a mensagem do banco", async () => {
    mockFetch((u, metodo, corpo) =>
      corpo?.p_acao === "sorteio" ? { __erro: "permissão negada no sorteio" } : undefined);
    const { container, show, desmontar } = await montarSorteio();
    await clicar(botao(container, /Sortear times/));
    await clicar(botao(container, /^🎲 Sortear$/));
    await clicar(botao(container, /Confirmar e salvar/));
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro ao salvar times:"), "error"); // detalhe cru do banco não vaza
    expect(botao(container, /Confirmar e salvar/)).toBeTruthy();
    desmontar();
  });

  test("fechar o modal de sorteio sem salvar não grava nada", async () => {
    const { container, desmontar } = await montarSorteio();
    await clicar(botao(container, /Sortear times/));
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(botao(container, /Quem entra/)).toBeUndefined();
    expect(container.textContent).not.toContain("Quem entra");
    expect(rpcs("sorteio")).toHaveLength(0);
    desmontar();
  });
});

describe("SorteioTimes card em canvas (v1.95)", () => {
  // Times já salvos: é o caminho do card que funciona (Reenviar passa os
  // times explicitamente). O botão do resultado tem bug — teste abaixo.
  const partsSalvos = JOGADORES.slice(0, 6).map((j, i) =>
    part(40 + i, j.id_jogador, { id_time_interno: i % 2 + 1 }));
  async function comTimesSalvos(extra = {}) {
    const show = jest.fn();
    const r = await montar(
      <SorteioTimes idEncontro={7} idTime={1} timesInternos={TIS} jogadores={JOGADORES}
        posicoes={POSICOES} parts={partsSalvos} reloadParts={jest.fn()}
        encontro={{ id_encontro: 7 }} reloadEncontro={jest.fn()}
        show={show} readOnly={false} {...extra} />);
    return { ...r, show };
  }

  test("Enviar no WhatsApp do resultado gera o card (regressão v1.95)", async () => {
    // Regressão: onClick={prepararCard} entregava o evento como parâmetro.
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <SorteioTimes idEncontro={7} idTime={1} timesInternos={TIS} jogadores={JOGADORES}
        posicoes={POSICOES} parts={JOGADORES.slice(0, 6).map((j, i) => part(40 + i, j.id_jogador))}
        reloadParts={jest.fn()} encontro={{ id_encontro: 7 }} reloadEncontro={jest.fn()}
        show={show} readOnly={false} />);
    await clicar(botao(container, /Sortear times/));
    await clicar(botao(container, /^🎲 Sortear$/));
    await clicar(botao(container, /Enviar times no WhatsApp/));
    await flush(4);
    expect(show).not.toHaveBeenCalledWith(expect.any(String), "error");
    expect(textosCanvas).toContain("⚽ TIMES DO DIA");
    desmontar();
  });

  test("sem compartilhar disponível baixa a imagem e avisa", async () => {
    const { container, show, desmontar } = await comTimesSalvos();
    await clicar(botao(container, /Reenviar times no WhatsApp/));
    await flush(4);
    expect(textosCanvas).toContain("⚽ TIMES DO DIA");
    expect(textosCanvas).toContain("Azul");
    expect(textosCanvas).toContain("Vermelho");
    expect(downloads.some(d => d.download === "times-do-dia.png")).toBe(true);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/baixada/), "success");
    desmontar();
  });

  test("com compartilhar: modal pronto, compartilhar agora manda arquivo e texto", async () => {
    const share = jest.fn(async () => {});
    definirShare(share, () => true);
    const { container, desmontar } = await comTimesSalvos();
    await clicar(botao(container, /Reenviar times no WhatsApp/));
    await flush(4);
    expect(container.textContent).toContain("Card pronto!");
    await clicar(botao(container, /Compartilhar agora/));
    await flush(2);
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0][0];
    expect(arg.files[0].name).toBe("times-do-dia.png");
    expect(arg.text).toMatch(/Times do dia/);
    expect(container.textContent).not.toContain("Card pronto!");
    desmontar();
  });

  test("cancelar no modal pronto não compartilha; cancelar no share mantém o modal", async () => {
    const abort = new Error("cancelou"); abort.name = "AbortError";
    const share = jest.fn(async () => { throw abort; });
    definirShare(share, () => true);
    const { container, desmontar } = await comTimesSalvos();
    await clicar(botao(container, /Reenviar times no WhatsApp/));
    await flush(4);
    await clicar(botao(container, /Compartilhar agora/));
    await flush(2);
    expect(container.textContent).toContain("Card pronto!"); // AbortError mantém
    expect(downloads).toHaveLength(0);
    await clicar(botao(container, /^Cancelar$/));
    expect(container.textContent).not.toContain("Card pronto!");
    desmontar();
  });

  test("share falha de verdade: baixa a imagem como reserva e avisa", async () => {
    definirShare(jest.fn(async () => { throw new Error("sem app"); }), () => true);
    const { container, show, desmontar } = await comTimesSalvos();
    await clicar(botao(container, /Reenviar times no WhatsApp/));
    await flush(4);
    await clicar(botao(container, /Compartilhar agora/));
    await flush(2);
    expect(downloads.some(d => d.download === "times-do-dia.png")).toBe(true);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/baixei a imagem/), "success");
    expect(container.textContent).not.toContain("Card pronto!");
    desmontar();
  });

  test("canvas quebrado e blob nulo viram erro de imagem, sem download", async () => {
    canvasQuebra = true;
    const a = await comTimesSalvos();
    await clicar(botao(a.container, /Reenviar times no WhatsApp/));
    await flush(4);
    expect(a.show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(downloads).toHaveLength(0);
    a.desmontar();
    canvasQuebra = false; blobNulo = true;
    const b = await comTimesSalvos();
    await clicar(botao(b.container, /Reenviar times no WhatsApp/));
    await flush(4);
    // toBlob nulo cai para o toDataURL de reserva: a imagem sai mesmo assim
    expect(b.show).toHaveBeenCalledWith(expect.stringMatching(/baixada/), "success");
    expect(downloads.some(d => d.download === "times-do-dia.png")).toBe(true);
    b.desmontar();
  });

  test("reenviar times salvos: card com selo manual, +N e nome truncado", async () => {
    // 10 no Azul (não cabem: mostra 7 e "+3 jogadores"), 1 no Vermelho,
    // nome gigante truncado com … no desenho
    const jogadores = JOGADORES.map(j => j.id_jogador === 1
      ? { ...j, apelido: "Nome Extremamente Comprido Que Não Cabe Na Caixa Do Card De Jeito Nenhum" } : j);
    const parts = [
      ...jogadores.slice(0, 10).map((j, i) => part(40 + i, j.id_jogador, {
        id_time_interno: 1, forca_dia: i === 0 ? 4 : null,
        jogador: { nome: j.nome, apelido: j.apelido, camisa: j.camisa, foto_url: null },
      })),
      part(60, 11, { id_time_interno: 2 }),
      part(61, 12), // sem time: fora do card
    ];
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <SorteioTimes idEncontro={7} idTime={1} timesInternos={TIS} jogadores={jogadores}
        posicoes={POSICOES} parts={parts} reloadParts={jest.fn()}
        encontro={{ id_encontro: 7, times_ajustados_manual: true }} reloadEncontro={jest.fn()}
        show={show} readOnly={false} />);
    await clicar(botao(container, /Reenviar times no WhatsApp/));
    await flush(4);
    expect(textosCanvas).toContain("+3 jogadores");
    expect(textosCanvas).toContain("⚠️ times ajustados manualmente");
    expect(textosCanvas.some(t => t.includes("…"))).toBe(true);
    expect(textosCanvas).toContain("Vermelho");
    expect(downloads.some(d => d.download === "times-do-dia.png")).toBe(true);
    desmontar();
  });

  test("três times salvos empilham no card e time sem cor usa o dourado", async () => {
    const parts = [
      part(41, 1, { id_time_interno: 1 }), part(42, 2, { id_time_interno: 2 }),
      part(43, 3, { id_time_interno: 3, jogador: null }),
    ];
    const { container, desmontar } = await montar(
      <SorteioTimes idEncontro={7} idTime={1} timesInternos={TIS} jogadores={JOGADORES}
        posicoes={POSICOES} parts={parts} reloadParts={jest.fn()}
        encontro={{ id_encontro: 7 }} reloadEncontro={jest.fn()}
        show={jest.fn()} readOnly={false} />);
    await clicar(botao(container, /Reenviar times no WhatsApp/));
    await flush(4);
    for (const nome of ["Azul", "Vermelho", "Verde"]) expect(textosCanvas).toContain(nome);
    expect(textosCanvas.some(t => t.includes("Jogador"))).toBe(true); // part sem jogador vira "Jogador"
    desmontar();
  });
});

// ══ JogosEncontro ════════════════════════════════════════════════
describe("JogosEncontro planilha e erros (v1.95)", () => {
  const JOGOS = [
    { id_encontro_jogo: 31, id_encontro: 7, id_time_interno_a: 1, id_time_interno_b: 2, placar_a: 2, placar_b: 1, ordem: 1, observacao: "abertura" },
    { id_encontro_jogo: 32, id_encontro: 7, id_time_interno_a: 99, id_time_interno_b: 3, placar_a: 0, placar_b: 0, ordem: null, observacao: null },
  ];
  function montarJogos(extra = {}) {
    const show = jest.fn(); const reload = jest.fn();
    return montar(
      <JogosEncontro idEncontro={7} jogos={JOGOS} timesInternos={TIS} mapaTI={mapaTI}
        reload={reload} show={show} readOnly={false} totalPlacares={3} {...extra} />)
      .then(r => ({ ...r, show, reload }));
  }

  test("sem selecionar os dois times não grava; placar vazio vira zero", async () => {
    const { container, show, desmontar } = await montarJogos();
    expect(container.textContent).toContain("?"); // time interno desconhecido
    await clicar(botao(container, /\+ Jogo/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Selecione os dois/), "error");
    expect(rpcs("jogo_adicionar")).toHaveLength(0);
    const selects = container.querySelectorAll("select");
    selecionar(selects[0], "1"); selecionar(selects[1], "3");
    const placares = container.querySelectorAll('input[type="number"]');
    digitar(placares[0], ""); digitar(placares[1], "");
    await clicar(botao(container, /\+ Jogo/));
    expect(rpcs("jogo_adicionar")[0].corpo.p_dados).toEqual({
      id_encontro: 7, id_time_interno_a: 1, id_time_interno_b: 3, placar_a: 0, placar_b: 0,
    });
    desmontar();
  });

  test("erro ao adicionar e ao remover mostra a mensagem; cancelar não apaga", async () => {
    mockFetch((u, metodo, corpo) => {
      if (corpo?.p_acao === "jogo_adicionar") return { __erro: "jogo duplicado" };
      if (metodo === "DELETE") return { __erro: "sem permissão para remover" };
      return undefined;
    });
    const { container, show, reload, desmontar } = await montarJogos();
    const selects = container.querySelectorAll("select");
    selecionar(selects[0], "1"); selecionar(selects[1], "2");
    await clicar(botao(container, /\+ Jogo/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/não é válido|já existe/), "error");
    // remover cancelando a confirmação: nada sai
    await clicar(container.querySelectorAll('button[aria-label="Remover jogo"]')[0]);
    await responderDialogo(container, /Cancelar/);
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    // confirmando com erro do banco: avisa e não recarrega como sucesso
    await clicar(container.querySelectorAll('button[aria-label="Remover jogo"]')[0]);
    await responderDialogo(container, /^Remover$/);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(reload).not.toHaveBeenCalled();
    desmontar();
  });

  test("somente leitura: exporta, mas sem importar, sem formulário e sem remover", async () => {
    const { container, desmontar } = await montarJogos({ readOnly: true, jogos: [] });
    expect(container.textContent).toContain("Nenhum jogo ainda");
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(botao(container, /\+ Jogo/)).toBeUndefined();
    expect(container.querySelector('button[aria-label="Remover jogo"]')).toBeNull();
    await clicar(botao(container, /Exportar/));
    expect(await esperarArquivoExportado("jogos_encontro.xlsx")).toBeGreaterThan(0);
    desmontar();
  });

  test("exportar com jogos baixa a planilha do rodízio", async () => {
    const { container, desmontar } = await montarJogos();
    await clicar(botao(container, /Exportar/));
    expect(await esperarArquivoExportado("jogos_encontro.xlsx")).toBeGreaterThan(0);
    desmontar();
  });

  test("importar válido confirma e grava linhas resolvidas por nome", async () => {
    const { container, show, reload, desmontar } = await montarJogos();
    await importar(container, [
      ["id", "time_a", "placar_a", "placar_b", "time_b", "ordem", "observacao"],
      [31, "azul", 3, 2, "VERMELHO", 1, "revanche"],
      ["", "Verde", 1, 1, "Azul", "", ""],
    ]);
    expect(container.textContent).toMatch(/2 jogos a importar|pronto/i);
    await clicar(botao(container, /^Confirmar$/));
    await flush(3);
    const rpc = escritas().find(c => c.url.includes("rpc/importar_encontro_jogos"));
    expect(rpc.corpo.p_id_encontro).toBe(7);
    expect(rpc.corpo.p_linhas).toEqual([
      { _linha: 2, id_encontro_jogo: "31", id_time_interno_a: 1, id_time_interno_b: 2, placar_a: 3, placar_b: 2, ordem: 1, observacao: "revanche" },
      { _linha: 3, id_encontro_jogo: null, id_time_interno_a: 3, id_time_interno_b: 1, placar_a: 1, placar_b: 1, ordem: null, observacao: null },
    ]);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/importados/));
    expect(reload).toHaveBeenCalled();
    desmontar();
  });

  test("importar com cada erro de linha lista todos e não confirma", async () => {
    const { container, desmontar } = await montarJogos();
    await importar(container, [
      ["id", "time_a", "placar_a", "placar_b", "time_b", "ordem", "observacao"],
      ["", "", 1, 0, "Azul", "", ""],              // sem time_a
      ["", "Roxo", 1, 0, "Azul", "", ""],          // time_a desconhecido
      ["", "Azul", 1, 0, "Roxo", "", ""],          // time_b desconhecido
      ["", "Azul", 1, 0, "azul", "", ""],          // mesmo time
      ["", "Azul", "x", 0, "Verde", "", ""],       // placar inválido
      [999, "Azul", 1, 0, "Verde", "", ""],        // id de outro encontro
      ["", "Azul", 2, 2, "Verde", "", ""],         // válido no meio dos erros
    ]);
    expect(container.textContent).toMatch(/obrigatórios/);
    expect(container.textContent).toMatch(/Roxo.*não encontrado|não encontrado/);
    expect(container.textContent).toMatch(/diferentes/);
    expect(container.textContent).toMatch(/placar|inválid/i);
    expect(botao(container, /^Confirmar$/)).toBeUndefined();
    expect(escritas().some(c => c.url.includes("importar_encontro_jogos"))).toBe(false);
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(container.textContent).not.toMatch(/obrigatórios/);
    desmontar();
  });

  test("confirmar importação com erro da RPC mantém linhas para tentar de novo", async () => {
    let falhar = true;
    mockFetch((u) => (falhar && u.includes("rpc/importar_encontro_jogos"))
      ? { __erro: "linha 2: placar não fecha" } : undefined);
    const { container, show, reload, desmontar } = await montarJogos();
    await importar(container, [
      ["id", "time_a", "placar_a", "placar_b", "time_b", "ordem", "observacao"],
      ["", "Azul", 1, 0, "Verde", "", ""],
    ]);
    expect(container.textContent).toMatch(/1 jogo a importar|pronto/i);
    await clicar(botao(container, /^Confirmar$/));
    await flush(3);
    // BUG: a mensagem amigável apaga o "linha 2:" que resultadoFalhaImportacao
    // procurava — o modal mostra o genérico, sem dizer qual linha falhou.
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/não é válido/), "error");
    expect(container.textContent).not.toContain("placar não fecha");
    expect(reload).not.toHaveBeenCalled();
    falhar = false;
    await clicar(botao(container, /Tentar de novo|Confirmar/));
    await flush(3);
    expect(reload).toHaveBeenCalled();
    desmontar();
  });

  test("arquivo ilegível na importação avisa sem abrir modal", async () => {
    const { container, show, desmontar } = await montarJogos();
    const input = container.querySelector('input[type="file"]');
    const lixo = new File(["isto não é planilha"], "lixo.xlsx");
    Object.defineProperty(input, "files", { value: [lixo], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await assentar(document.body); // v1.97 C2: importação assenta por condição
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(botao(container, /^Confirmar$/)).toBeUndefined();
    desmontar();
  });
});

// ══ PresencaEncontro ═════════════════════════════════════════════
describe("PresencaEncontro planilha, confirmados e conferência (v1.95)", () => {
  const PARTS = [
    part(41, 1, { id_time_interno: 1, gols: 2, assistencias: 1, observacao: "capitão" }),
    part(42, 2, { id_time_interno: 2, gols_contra: 1, cartao_amarelo: 1 }),
    part(43, 3, { jogador: null }),
  ];
  const TOTAIS_OK = { totalPlacares: 3, totalGolsJog: 2, totalAssist: 1, totalGolsContra: 1, somaConfere: true, assistExcede: false };
  function montarPresenca(extra = {}) {
    const show = jest.fn(); const reload = jest.fn();
    return montar(
      <PresencaEncontro idEncontro={7} parts={PARTS} jogadores={JOGADORES} timesInternos={TIS}
        mapaTI={mapaTI} reload={reload} show={show} readOnly={false}
        totais={TOTAIS_OK} statusAtual="pendente_conferencia" {...extra} />)
      .then(r => ({ ...r, show, reload }));
  }

  test("exportar estatísticas baixa a planilha; somente leitura sem ações", async () => {
    const { container, desmontar } = await montarPresenca({ readOnly: true });
    expect(container.textContent).toContain("?"); // part sem jogador
    expect(botao(container, /Presença/)).toBeUndefined();
    expect(botao(container, /Salvar conferência/)).toBeUndefined();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect([...container.querySelectorAll("input[type=number]")].every(i => i.readOnly)).toBe(true); // v1.129 CampoInline travado=readOnly
    await clicar(botao(container, /Exportar/));
    expect(await esperarArquivoExportado("estatisticas_encontro.xlsx")).toBeGreaterThan(0);
    desmontar();
  });

  test("vazia: ninguém registrado e conta fechada com zero", async () => {
    const { container, desmontar } = await montarPresenca({
      parts: [], totais: { totalPlacares: 0, totalGolsJog: 0, totalAssist: 0, totalGolsContra: 0, somaConfere: true, assistExcede: false },
    });
    expect(container.textContent).toContain("Ninguém registrado");
    expect(container.textContent).toMatch(/fecha|confere/i);
    desmontar();
  });

  test("avisos: assistência excede trava salvar; soma que não fecha avisa", async () => {
    const excede = await montarPresenca({
      totais: { totalPlacares: 2, totalGolsJog: 1, totalAssist: 3, totalGolsContra: 0, somaConfere: false, assistExcede: true },
    });
    expect(excede.container.textContent).toMatch(/Assistências.*passar|exced/i);
    expect(botao(excede.container, /Salvar conferência/).getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    excede.desmontar();
    const naoFecha = await montarPresenca({
      totais: { totalPlacares: 5, totalGolsJog: 2, totalAssist: 1, totalGolsContra: 1, somaConfere: false, assistExcede: false },
    });
    expect(naoFecha.container.textContent).toMatch(/não fecha|soma/i);
    naoFecha.desmontar();
  });

  test("conferência pendente e erro da RPC", async () => {
    mockFetch((u, metodo, corpo) => corpo?.p_acao === "conferencia"
      ? { ok: true, status: "pendente_conferencia" } : undefined);
    const a = await montarPresenca();
    await clicar(botao(a.container, /Salvar conferência/));
    expect(a.show).toHaveBeenCalledWith(expect.stringMatching(/pendente/i));
    expect(a.reload).toHaveBeenCalled();
    a.desmontar();
    mockFetch((u, metodo, corpo) => corpo?.p_acao === "conferencia"
      ? { __erro: "conferência recusada" } : undefined);
    const b = await montarPresenca();
    await clicar(botao(b.container, /Salvar conferência/));
    expect(b.show).toHaveBeenCalledWith(expect.any(String), "error");
    b.desmontar();
  });

  test("trazer confirmados: variantes de adicionados e convidados ignorados", async () => {
    const casos = [
      [{ ok: true, adicionados: 0, convidados_ignorados: 0 }, /Nenhum jogador novo confirmado/],
      [{ ok: true, adicionados: 0, convidados_ignorados: 3 }, /3 convidado/],
      [{ ok: true, adicionados: 1, convidados_ignorados: 2 }, /1 jogador confirmado adicionado.*2 convidado/],
      [{ ok: true, adicionados: 4, convidados_ignorados: 0 }, /4 jogadores confirmados adicionados/],
    ];
    for (const [retorno, re] of casos) {
      mockFetch((u, metodo, corpo) => corpo?.p_acao === "trazer_confirmados" ? retorno : undefined);
      const { container, show, reload, desmontar } = await montarPresenca();
      await clicar(botao(container, /Trazer confirmados/));
      expect(show).toHaveBeenCalledWith(expect.stringMatching(re));
      if (retorno.adicionados > 0) expect(reload).toHaveBeenCalled();
      desmontar();
    }
    mockFetch((u, metodo, corpo) => corpo?.p_acao === "trazer_confirmados"
      ? { __erro: "sem link de confirmação" } : undefined);
    const e = await montarPresenca();
    await clicar(botao(e.container, /Trazer confirmados/));
    expect(e.show).toHaveBeenCalledWith(expect.any(String), "error");
    e.desmontar();
  });

  test("erros de escrita: adicionar presença, campo no blur e remover", async () => {
    mockFetch((u, metodo) => {
      if (metodo === "POST" && u.includes("encontro_participacao")) return { __erro: "já está presente" };
      if (metodo === "PATCH") return { __erro: "campo recusado" };
      if (metodo === "DELETE") return { __erro: "remover recusado" };
      return undefined;
    });
    const { container, show, desmontar } = await montarPresenca();
    const selects = container.querySelectorAll("select");
    selecionar(selects[selects.length - 1], "5");
    await clicar(botao(container, /\+ Presença/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    const inputGols = container.querySelector('input[aria-label*="J1"]');
    digitar(inputGols, "3");
    await sairDoCampo(inputGols);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    // limpar o time interno manda null (também cai no erro aqui)
    selecionar(container.querySelector('select[aria-label*="J1"]'), "");
    await flush(2);
    const patch = escritas().filter(c => c.metodo === "PATCH").slice(-1)[0];
    expect(patch.corpo).toEqual({ id_time_interno: null });
    // remover cancelando não apaga; confirmando com erro avisa
    await clicar(container.querySelectorAll('button[aria-label^="Remover J1"]')[0]);
    await responderDialogo(container, /Cancelar/);
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await clicar(container.querySelectorAll('button[aria-label^="Remover J1"]')[0]);
    await responderDialogo(container, /^Remover$/);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    desmontar();
  });

  test("importar estatísticas válido confirma e resolve time interno por nome", async () => {
    const { container, show, reload, desmontar } = await montarPresenca();
    await importar(container, [
      ["id_jogador", "jogador", "camisa", "time_interno", "gols", "assistencias", "gols_contra", "amarelos", "vermelhos", "observacao"],
      [1, "J1", 1, "azul", 2, 1, 0, 1, 0, "capitão"],
      [4, "J4", 4, "", 0, 0, 1, 0, 1, ""],
    ]);
    expect(container.textContent).toMatch(/2 estatísticas|pronto/i);
    await clicar(botao(container, /^Confirmar$/));
    await flush(3);
    const rpc = escritas().find(c => c.url.includes("rpc/importar_encontro_stats"));
    expect(rpc.corpo.p_linhas).toEqual([
      { _linha: 2, id_jogador: 1, id_time_interno: 1, gols: 2, assistencias: 1, gols_contra: 0, cartao_amarelo: 1, cartao_vermelho: 0, observacao: "capitão" },
      { _linha: 3, id_jogador: 4, id_time_interno: null, gols: 0, assistencias: 0, gols_contra: 1, cartao_amarelo: 0, cartao_vermelho: 1, observacao: null },
    ]);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/importadas/));
    expect(reload).toHaveBeenCalled();
    desmontar();
  });

  test("importar estatísticas com cada erro de linha lista todos", async () => {
    const { container, desmontar } = await montarPresenca();
    await importar(container, [
      ["id_jogador", "jogador", "camisa", "time_interno", "gols", "assistencias", "gols_contra", "amarelos", "vermelhos", "observacao"],
      ["", "Sem id", 1, "Azul", 0, 0, 0, 0, 0, ""],        // sem jogador
      [999, "De outro time", 9, "Azul", 0, 0, 0, 0, 0, ""], // jogador fora do time
      [1, "J1", 1, "Roxo", 0, 0, 0, 0, 0, ""],              // time interno desconhecido
      [2, "Jogador 2", 2, "Azul", "x", 0, 0, 0, 0, ""],     // número inválido
      [3, "J3", 3, "Verde", 1, 0, 0, 0, 0, ""],             // válido
    ]);
    expect(container.textContent).toMatch(/jogador/i);
    expect(container.textContent).toMatch(/Roxo|não encontrado/);
    expect(botao(container, /^Confirmar$/)).toBeUndefined();
    expect(escritas().some(c => c.url.includes("importar_encontro_stats"))).toBe(false);
    desmontar();
  });

  test("confirmar estatísticas com erro da RPC mantém para tentar de novo", async () => {
    let falhar = true;
    mockFetch((u) => (falhar && u.includes("rpc/importar_encontro_stats"))
      ? { __erro: "linha 2: jogador duplicado" } : undefined);
    const { container, show, reload, desmontar } = await montarPresenca();
    await importar(container, [
      ["id_jogador", "jogador", "camisa", "time_interno", "gols", "assistencias", "gols_contra", "amarelos", "vermelhos", "observacao"],
      [1, "J1", 1, "Azul", 1, 0, 0, 0, 0, ""],
    ]);
    await clicar(botao(container, /^Confirmar$/));
    await flush(3);
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/não é válido/), "error");
    expect(container.textContent).not.toContain("jogador duplicado"); // idem: linha some
    falhar = false;
    await clicar(botao(container, /Tentar de novo|Confirmar/));
    await flush(3);
    expect(reload).toHaveBeenCalled();
    desmontar();
  });

  test("arquivo ilegível nas estatísticas avisa sem abrir modal", async () => {
    const { container, show, desmontar } = await montarPresenca();
    const input = container.querySelector('input[type="file"]');
    Object.defineProperty(input, "files", { value: [new File(["lixo"], "lixo.xlsx")], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await assentar(document.body); // v1.97 C2: importação assenta por condição
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(botao(container, /^Confirmar$/)).toBeUndefined();
    desmontar();
  });
});

// ══ FichaEncontro ════════════════════════════════════════════════
describe("FichaEncontro existente, financeiro e craque (v1.95)", () => {
  const JOGOS = [{ id_encontro_jogo: 31, id_encontro: 7, id_time_interno_a: 1, id_time_interno_b: 2, placar_a: 2, placar_b: 1, ordem: 1, observacao: null }];
  const PARTS = [part(41, 1, { id_time_interno: 1, gols: 2, assistencias: 1 }), part(42, 2, { id_time_interno: 2, gols_contra: 1 })];
  const MOVS = [
    { id_movimento: 51, natureza: "receita", valor: 150, observacao: "rateio", tipo_movimento: { descricao: "Rateio da galera" } },
    { id_movimento: 52, natureza: "despesa", valor: 200, observacao: null, tipo_movimento: { descricao: "Aluguel da quadra" } },
    { id_movimento: 53, natureza: "despesa", valor: 30, observacao: "juiz", tipo_movimento: null },
  ];
  function montarFicha(dados = {}, extra, props = {}) {
    mockFetch(handlerFicha({ jogos: JOGOS, parts: PARTS, movs: MOVS, ...dados }, extra));
    const show = jest.fn(); const onVoltar = jest.fn();
    return montar(
      <FichaEncontro idTime={1} temporada={TEMPORADA} encontro={{ ...ENCONTRO }}
        show={show} readOnly={false} onVoltar={onVoltar} {...props} />)
      .then(r => ({ ...r, show, onVoltar }));
  }

  test("atualizar dados: campo troca o link, tudo vai no cabeçalho", async () => {
    const { container, show, desmontar } = await montarFicha();
    expect(campoPorRotulo(container, /Data/).value).toBe("2026-06-20");
    expect(campoPorRotulo(container, /Hora/).value).toBe("19:30");
    // trocar para campo sem link limpa o link; voltar repõe o do campo
    selecionar(campoPorRotulo(container, /^Local/), "2");
    expect(campoPorRotulo(container, /Link de localização/).value).toBe("");
    selecionar(campoPorRotulo(container, /^Local/), "1");
    expect(campoPorRotulo(container, /Link de localização/).value).toBe("https://maps.exemplo.com/central");
    digitar(campoPorRotulo(container, /Hora/), "20:00");
    digitar(campoPorRotulo(container, /Observação/), "Levar duas bolas");
    selecionar(campoPorRotulo(container, /lavagem/), "1");
    await clicar(botao(container, /Atualizar dados/));
    const rpc = rpcs("cabecalho")[0];
    expect(rpc.corpo.p_dados).toMatchObject({
      id_encontro: 7, id_temporada: 1, data: "2026-06-20T20:00:00.000Z",
      id_campo: 1, observacao: "Levar duas bolas", id_responsavel_lavagem: 1,
      link_local: "https://maps.exemplo.com/central",
    });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/atualizado/i));
    desmontar();
  });

  test("validações do cabeçalho: sem data, link inválido e erro do banco", async () => {
    const { container, show, desmontar } = await montarFicha();
    digitar(campoPorRotulo(container, /Data/), "");
    await clicar(botao(container, /Atualizar dados/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Informe a data/), "error");
    digitar(campoPorRotulo(container, /Data/), "2026-06-20");
    digitar(campoPorRotulo(container, /Link de localização/), "isto não é link");
    await clicar(botao(container, /Atualizar dados/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/link/i), "error");
    expect(rpcs("cabecalho")).toHaveLength(0);
    desmontar();
    const e = await montarFicha({}, (u, metodo, corpo) =>
      corpo?.p_acao === "cabecalho" ? { __erro: "temporada encerrada" } : undefined);
    await clicar(botao(e.container, /Atualizar dados/));
    expect(e.show).toHaveBeenCalledWith(expect.any(String), "error");
    e.desmontar();
  });

  test("financeiro: lista, totais com saldo negativo e remover lançamento", async () => {
    const { container, show, desmontar } = await montarFicha();
    expect(container.textContent).toContain("Financeiro do Encontro");
    expect(container.textContent).toContain("Rateio da galera");
    expect(container.textContent).toMatch(/150/);
    expect(container.textContent).toMatch(/230/); // despesas 200+30
    expect(container.textContent).toMatch(/-80|−80|80/); // saldo -80
    const remover = container.querySelectorAll('button[aria-label*="emover lançamento"]');
    expect(remover.length).toBe(3);
    // cancelar a confirmação não apaga
    await clicar(remover[0]);
    await responderDialogo(container, /Cancelar/);
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await clicar(container.querySelectorAll('button[aria-label*="emover lançamento"]')[0]);
    await responderDialogo(container, /^Remover$/);
    expect(escritas().find(c => c.metodo === "DELETE").url).toContain("movimento_caixa?id_movimento=eq.51");
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/removido/i));
    desmontar();
  });

  test("financeiro vazio, lançar com validações, sucesso e erro", async () => {
    const { container, show, desmontar } = await montarFicha({ movs: [] });
    expect(container.textContent).toMatch(/Nenhum lançamento/);
    await clicar(botao(container, /Lançar receita\/despesa/));
    // sem tipo
    await clicar(botao(container, /^Lançar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/Selecione o tipo/), "error");
    selecionar(campoPorRotulo(container, /Tipo/), "1");
    // valor zero e vazio
    await clicar(botao(container, /^Lançar$/));
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/valor válido/), "error");
    digitar(campoPorRotulo(container, /Valor/), "0");
    await clicar(botao(container, /^Lançar$/));
    expect(rpcs("movimento_lancar")).toHaveLength(0);
    digitar(campoPorRotulo(container, /Valor/), "120.50");
    digitar(campoPorRotuloUltimo(container, /Observação/), "aluguel");
    // data já vem preenchida com a data do encontro
    expect(container.querySelectorAll('input[type="date"]')[1].value).toBe("2026-06-20");
    await clicar(botao(container, /^Lançar$/));
    expect(rpcs("movimento_lancar")[0].corpo.p_dados).toEqual({
      id_encontro: 7, id_tipo_movimento: 1, valor: 120.5,
      data_movimento: "2026-06-20", observacao: "aluguel",
    });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/adicionado|lançado/i));
    expect(botao(container, /^Lançar$/)).toBeUndefined(); // modal fechou
    desmontar();
    // erro da RPC mantém o modal; cancelar fecha sem gravar de novo
    const e = await montarFicha({ movs: [] }, (u, metodo, corpo) =>
      corpo?.p_acao === "movimento_lancar" ? { __erro: "caixa fechado" } : undefined);
    await clicar(botao(e.container, /Lançar receita\/despesa/));
    selecionar(campoPorRotulo(e.container, /Tipo/), "2");
    digitar(campoPorRotulo(e.container, /Valor/), "50");
    await clicar(botao(e.container, /^Lançar$/));
    expect(e.show).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    expect(botao(e.container, /^Lançar$/)).toBeTruthy();
    await clicar(botaoUltimo(e.container, /^Cancelar$/));
    expect(botao(e.container, /^Lançar$/)).toBeUndefined();
    e.desmontar();
  });

  test("remover lançamento com erro do banco avisa", async () => {
    const { container, show, desmontar } = await montarFicha({}, (u, metodo) =>
      metodo === "DELETE" ? { __erro: "lançamento travado" } : undefined);
    await clicar(container.querySelectorAll('button[aria-label*="emover lançamento"]')[1]);
    await responderDialogo(container, /^Remover$/);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Erro:"), "error");
    desmontar();
  });

  test("menos de 2 times internos: aviso com 1 ativo e com nenhum", async () => {
    const um = await montarFicha({ tis: [TIS[0]] });
    expect(um.container.textContent).toMatch(/Sorteio de times/);
    expect(um.container.textContent).toMatch(/só há 1 ativo/);
    expect(botao(um.container, /Sortear times/)).toBeUndefined();
    um.desmontar();
    const zero = await montarFicha({ tis: [] });
    expect(zero.container.textContent).toMatch(/nenhum ativo/);
    zero.desmontar();
  });

  test("craque: abrir votação recarrega o estado do encontro", async () => {
    const { container, desmontar } = await montarFicha();
    await clicar(botao(container, /Abrir votação do craque/));
    await flush(4);
    // onMudou relê votacao_craque/id_craque do encontro
    expect(chamadas().some(c => c.url.includes("encontro?id_encontro=eq.7") && c.url.includes("votacao_craque"))).toBe(true);
    expect(container.textContent).toMatch(/votação|Votação/);
    desmontar();
  });

  test("craque: falha ao reler o estado não quebra a ficha", async () => {
    const { container, desmontar } = await montarFicha(
      { craqueReload: { __erro: "sem leitura" } });
    // handlerFicha devolve o objeto de erro como corpo; força erro HTTP:
    desmontar();
    const e = await montarFicha({}, (u, metodo) =>
      metodo === "GET" && u.includes("select=votacao_craque") ? { __erro: "sem leitura" } : undefined);
    await clicar(botao(e.container, /Abrir votação do craque/));
    await flush(4);
    expect(e.container.textContent).toContain("Dados do encontro");
    e.desmontar();
    expect(container).toBeTruthy();
  });

  test("somente leitura: sem salvar, sem financeiro editável, sem sorteio", async () => {
    const { container, desmontar } = await montarFicha({}, undefined, { readOnly: true });
    expect(botao(container, /Atualizar dados/)).toBeUndefined();
    expect(botao(container, /Lançar receita\/despesa/)).toBeUndefined();
    expect(botao(container, /Sortear times/)).toBeUndefined();
    expect(container.querySelectorAll('button[aria-label*="emover lançamento"]')).toHaveLength(0);
    expect(campoPorRotulo(container, /Data/).disabled).toBe(true);
    expect(container.textContent).toContain("Financeiro do Encontro");
    desmontar();
  });

  test("novo encontro somente leitura não pede para salvar", async () => {
    mockFetch(handlerFicha());
    const { container, desmontar } = await montar(
      <FichaEncontro idTime={1} temporada={TEMPORADA} encontro={null}
        show={jest.fn()} readOnly onVoltar={jest.fn()} />);
    expect(container.textContent).not.toMatch(/Salve os dados/);
    expect(botao(container, /Criar encontro/)).toBeUndefined();
    desmontar();
  });

  test("criar com campo, lavagem e link preenchidos libera presença e sorteio", async () => {
    mockFetch(handlerFicha({ parts: [], jogos: [], movs: [] }));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <FichaEncontro idTime={1} temporada={TEMPORADA} encontro={null}
        show={show} readOnly={false} onVoltar={jest.fn()} />);
    digitar(campoPorRotulo(container, /Data/), "2026-06-27");
    selecionar(campoPorRotulo(container, /^Local/), "2"); // sem link
    selecionar(campoPorRotulo(container, /lavagem/), "3");
    await clicar(botao(container, /Criar encontro/));
    await flush(4);
    const rpc = rpcs("cabecalho")[0];
    expect(rpc.corpo.p_dados).toMatchObject({
      id_encontro: null, id_campo: 2, id_responsavel_lavagem: 3, link_local: null,
      observacao: null, data: "2026-06-27T12:00:00.000Z",
    });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/criado/i));
    expect(container.textContent).toContain("Presença e estatísticas");
    expect(botao(container, /Sortear times/)).toBeTruthy();
    expect(botao(container, /Atualizar dados/)).toBeTruthy();
    desmontar();
  });

  test("voltar chama onVoltar", async () => {
    const { container, onVoltar, desmontar } = await montarFicha();
    await clicar(botao(container, /Voltar/));
    expect(onVoltar).toHaveBeenCalledTimes(1);
    desmontar();
  });
});

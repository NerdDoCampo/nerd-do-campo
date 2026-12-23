/**
 * Interação/escrita v1.93: jogos.jsx (11,5%) e encontros.jsx (7,9%) —
 * a v1.91 cobriu render; aqui cada teste clica/digita e confere a
 * ESCRITA que sai (método, rota e corpo) + o retorno na tela/show.
 * Fetch mockado no mesmo padrão do smoke-v191 (respostaJson).
 * PATCH/DELETE devolvem linha (exigirLinhas) e RPC devolve {ok:true}
 * (rpcTransacional), como o banco real.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import {
  ToggleCell, NumCell, CamisaCell, PosicaoCell, GolsSimples,
  FormNovaPartida, LinkConfirmacao, BlocoCraque,
} from "./jogos";
import { assentar, esperarAte } from "../espera-teste";
import {
  grupoDaPosicao, JogosEncontro, PresencaEncontro, SorteioTimes, FichaEncontro,
} from "./encontros";

global.IS_REACT_ACT_ENVIRONMENT = true;
// jsdom nao traz crypto.getRandomValues; navegador real traz (token de link)
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
// handler(url, metodo, corpo) -> corpo da resposta (ou undefined = padrão)
function mockFetch(handler) {
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    const r = handler ? handler(u, metodo, corpo) : undefined;
    if (r !== undefined) return respostaJson(r);
    if (u.includes("rpc/time_admin")) return respostaJson({ id_time: 1, id_campo: 1, nome: "Time Real FC" });
    if (u.includes("/rpc/")) return respostaJson({ ok: true, id_encontro: 77, adicionados: 2, convidados_ignorados: 0, status: "ok" });
    if (metodo === "PATCH" || metodo === "DELETE" || metodo === "POST") return respostaJson([{ id: 1 }]);
    return respostaJson([]);
  });
}
const escritas = () => global.fetch.mock.calls
  .map(([url, opts = {}]) => ({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body ? JSON.parse(opts.body) : null }))
  .filter(c => c.metodo !== "GET");

async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
function selecionar(select, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  act(() => { setter.call(select, valor); select.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function sairDoCampo(input) {
  act(() => { input.focus(); });
  await act(async () => { input.blur(); });
  await act(async () => {});
}
async function clicar(el) { await act(async () => { el.click(); }); await act(async () => {}); }
const botao = (container, re) => [...container.querySelectorAll("button")].find(b => re.test(b.textContent));
async function confirmarDialogo(container, re = /Remover/) {
  const b = botao(container, re);
  expect(b).toBeTruthy();
  await clicar(b);
}

describe("jogos: células de escalação gravam (v1.93)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("ToggleCell titular: confere limite no banco e grava PATCH", async () => {
    mockFetch((u) => u.includes("participacao?") && u.includes("titular=eq.S")
      ? [{ id_participacao: 91 }] : undefined);
    const show = jest.fn(); const reload = jest.fn();
    const pa = { id_participacao: 5, id_partida: 9, titular: "N" };
    const { container, desmontar } = await montar(
      <ToggleCell pa={pa} field="titular" reload={reload} show={show} limiteTitulares={2} titularesAtuais={1} idTime={1} />);
    const btn = container.querySelector("button");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    await clicar(btn);
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.url).toContain("participacao?id_participacao=eq.5");
    expect(patch.corpo).toEqual({ titular: "S" });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(reload).toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
    desmontar();
  });

  test("ToggleCell titular: limite cheio barra sem gravar", async () => {
    mockFetch((u) => u.includes("participacao?") && u.includes("titular=eq.S")
      ? [{ id_participacao: 91 }, { id_participacao: 92 }] : undefined);
    const show = jest.fn(); const reload = jest.fn();
    const pa = { id_participacao: 5, id_partida: 9, titular: "N" };
    const { container, desmontar } = await montar(
      <ToggleCell pa={pa} field="titular" reload={reload} show={show} limiteTitulares={2} titularesAtuais={2} idTime={1} />);
    await clicar(container.querySelector("button"));
    expect(escritas().filter(c => c.metodo === "PATCH")).toHaveLength(0);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("2"), "error");
    expect(container.querySelector("button").getAttribute("aria-pressed")).toBe("false");
    desmontar();
  });

  test("ToggleCell capitão exclusivo vai pela RPC transacional", async () => {
    mockFetch();
    const pa = { id_participacao: 5, id_partida: 9, capitao: "N" };
    const { container, desmontar } = await montar(
      <ToggleCell pa={pa} field="capitao" exclusivo reload={jest.fn()} show={jest.fn()} />);
    await clicar(container.querySelector("button"));
    const rpc = escritas().find(c => c.url.includes("rpc/salvar_partida_gols"));
    expect(rpc.corpo).toEqual({ p_acao: "capitao_exclusivo", p_dados: { id_partida: 9, id_participacao: 5, novo: "S" } });
    desmontar();
  });

  test("NumCell: 2º amarelo grava também o vermelho e avisa", async () => {
    mockFetch();
    const show = jest.fn(); const reload = jest.fn();
    const pa = { id_participacao: 5, cartao_amarelo: 1, cartao_vermelho: 0 };
    const { container, desmontar } = await montar(
      <NumCell pa={pa} field="cartao_amarelo" reload={reload} show={show} />);
    await clicar(container.querySelector('[aria-label="Aumentar"]') || [...container.querySelectorAll("button")][1]);
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.corpo).toEqual({ cartao_amarelo: 2, cartao_vermelho: 1 });
    expect(show).toHaveBeenCalledWith(expect.stringMatching(/amarelo|vermelho/i));
    expect(reload).toHaveBeenCalled();
    desmontar();
  });

  test("CamisaCell: troca livre grava; camisa em uso barra e avisa quem usa", async () => {
    let dono = null;
    mockFetch((u) => u.includes("participacao?") && u.includes("select=id_participacao,id_jogador,camisa")
      ? (dono ? [dono] : []) : undefined);
    const show = jest.fn(); const reload = jest.fn();
    const pa = { id_participacao: 5, id_partida: 9, camisa: 10 };
    const { container, desmontar } = await montar(
      <CamisaCell pa={pa} reload={reload} show={show} readOnly={false} />);
    await clicar(container.querySelector('[role="button"]'));
    let input = container.querySelector("input");
    digitar(input, "7");
    await act(async () => { input.blur(); });
    await act(async () => {});
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.corpo).toEqual({ camisa: "7" }); // camisaNormalizada: "07" = 7
    expect(reload).toHaveBeenCalled();
    // agora a 9 já é do Ze: não grava e volta o valor
    dono = { id_participacao: 6, id_jogador: 2, camisa: 9, jogador: { nome: "Ze Craque", apelido: "Ze" } };
    await clicar(container.querySelector('[role="button"]'));
    input = container.querySelector("input");
    digitar(input, "9");
    await act(async () => { input.blur(); });
    await act(async () => {});
    expect(escritas().filter(c => c.metodo === "PATCH")).toHaveLength(1);
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Ze"), "error");
    desmontar();
  });

  test("PosicaoCell: escolher posição grava PATCH com id numérico", async () => {
    mockFetch();
    const reload = jest.fn();
    const pa = { id_participacao: 5, id_posicao: 1, posicao: { nome: "Ataque" } };
    const posicoes = [
      { id_posicao: 1, nome: "Ataque", id_posicao_pai: null, ordem: 9 },
      { id_posicao: 2, nome: "Defesa", id_posicao_pai: null, ordem: 2 },
    ];
    const { container, desmontar } = await montar(
      <PosicaoCell pa={pa} posicoes={posicoes} reload={reload} show={jest.fn()} readOnly={false} />);
    await clicar(container.querySelector('[role="button"]'));
    selecionar(container.querySelector("select"), "2");
    await act(async () => {});
    const patch = escritas().find(c => c.metodo === "PATCH");
    expect(patch.corpo).toEqual({ id_posicao: 2 });
    expect(reload).toHaveBeenCalled();
    desmontar();
  });
});

describe("jogos: gols simples, nova partida, link e craque (v1.93)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("GolsSimples: sair do campo grava gol simples e avisa mudança", async () => {
    mockFetch((u) => u.includes("id_jogador=eq.0") ? [] : undefined);
    const onMudou = jest.fn();
    const partida = { id_partida: 9 };
    const parts = [{ id_participacao: 5, id_jogador: 1, gols: 0, assistencias: 1 }];
    const jogadores = [{ id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10 }];
    const { container, desmontar } = await montar(
      <GolsSimples partida={partida} participacoes={parts} jogadores={jogadores} readOnly={false} show={jest.fn()} onMudou={onMudou} />);
    const inputGols = container.querySelector('input[aria-label*="Ze"]');
    expect(inputGols).not.toBeNull();
    digitar(inputGols, "2");
    await sairDoCampo(inputGols);
    const rpc = escritas().find(c => c.url.includes("rpc/salvar_partida_gols"));
    expect(rpc.corpo).toEqual({ p_acao: "salvar_gol_simples", p_dados: { id_partida: 9, id_participacao: 5, campo: "gols", valor: 2 } });
    expect(onMudou).toHaveBeenCalled();
    desmontar();
  });

  test("GolsSimples: adicionar gol contra cria jogador 0 e revela a linha", async () => {
    let zeroCriado = false;
    mockFetch((u, metodo, corpo) => {
      if (u.includes("rpc/salvar_partida_gols") && corpo?.p_acao === "garantir_zero") {
        zeroCriado = true;
        return { ok: true };
      }
      if (u.includes("id_jogador=eq.0")) {
        return zeroCriado
          ? [{ id_participacao: 99, id_jogador: 0, id_partida: 9, gols_contra: 0, gols: 0, assistencias: 0 }]
          : [];
      }
      return undefined;
    });
    const { container, desmontar } = await montar(
      <GolsSimples partida={{ id_partida: 9 }} participacoes={[]} jogadores={[]} readOnly={false} show={jest.fn()} onMudou={jest.fn()} />);
    await clicar(botao(container, /gol contra/i));
    await act(async () => {});
    expect(zeroCriado).toBe(true);
    expect(container.textContent).toMatch(/gol contra/i);
    expect(container.querySelectorAll('input[type="number"]').length).toBeGreaterThan(0);
    desmontar();
  });

  const TEMPORADA = { id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31" };
  function mockNovaPartida(ocupante) {
    mockFetch((u) => {
      if (u.includes("adversario?")) return [{ id_adversario: 9, nome: "Rival FC", id_campo: 1 }];
      if (u.includes("campo?")) return [{ id_campo: 1, nome: "Campo Central", link_local: null }];
      if (u.includes("temporada?") && u.includes("select=id_temporada")) return [{ id_temporada: 1 }];
      if (u.includes("partida?") && u.includes("data=gte.")) return ocupante ? [ocupante] : [];
      return undefined;
    });
  }

  test("FormNovaPartida: sem data não grava; completa cria via RPC", async () => {
    mockNovaPartida(null);
    const onSalvo = jest.fn();
    const { container, desmontar } = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={onSalvo} onCancelar={jest.fn()} readOnly={false} />);
    await clicar(botao(container, /Criar Partida/));
    expect(escritas().filter(c => c.corpo?.p_acao === "criar_partida")).toHaveLength(0);
    expect(container.textContent).toMatch(/preencha|data/i);
    const inputData = container.querySelector('input[type="date"]');
    digitar(inputData, "2026-06-15");
    await clicar(botao(container, /Criar Partida/));
    const rpc = escritas().find(c => c.corpo?.p_acao === "criar_partida");
    expect(rpc).toBeTruthy();
    expect(rpc.corpo.p_dados.id_temporada).toBe(1);
    expect(rpc.corpo.p_dados.id_campo).toBe(1); // campo principal auto-preenchido
    expect(rpc.corpo.p_dados.id_adversario).toBeNull(); // procurando adversário
    expect(container.textContent).toMatch(/Partida criada/);
    await esperarAte(() => onSalvo.mock.calls.length > 0, { descricao: "onSalvo após criar partida" }); // v1.97 C2
    expect(onSalvo).toHaveBeenCalled();
    desmontar();
  });

  test("FormNovaPartida: mesma data ocupada barra a criação", async () => {
    mockNovaPartida({ id_partida: 3, data: "2026-06-15T14:00:00", cancelada: "N", id_temporada: 1 });
    const { container, desmontar } = await montar(
      <FormNovaPartida temporada={TEMPORADA} onSalvo={jest.fn()} onCancelar={jest.fn()} readOnly={false} />);
    digitar(container.querySelector('input[type="date"]'), "2026-06-15");
    await clicar(botao(container, /Criar Partida/));
    expect(escritas().filter(c => c.corpo?.p_acao === "criar_partida")).toHaveLength(0);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    desmontar();
  });

  test("LinkConfirmacao: gerar grava token_hash com tipo/ref/time", async () => {
    mockFetch();
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <LinkConfirmacao tipo="partida" idRef={9} idTime={1} dataRef={null} show={show} readOnly={false} />);
    await clicar(botao(container, /Gerar link/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("link_confirmacao"));
    expect(post).toBeTruthy();
    expect(post.corpo.tipo).toBe("partida");
    expect(post.corpo.id_ref).toBe(9);
    expect(post.corpo.id_time).toBe(1);
    expect(post.corpo.token).toBeUndefined(); // v1.118: só o hash vai ao banco
    expect(post.corpo.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(show).toHaveBeenCalled();
    desmontar();
  });

  test("BlocoCraque: abrir votação cria token e abre na partida", async () => {
    mockFetch();
    const show = jest.fn(); const onMudou = jest.fn();
    const { container, desmontar } = await montar(
      <BlocoCraque tipo="partida" idRef={9} idTime={1} placarPronto estado={null} idCraque={null}
        elegiveis={[{ id_jogador: 1, nome: "Ze Craque", apelido: "Ze" }]} dataRef={null}
        time={{ nome: "Time Real FC" }} subtitulo="" onMudou={onMudou} show={show} readOnly={false} />);
    await clicar(botao(container, /Abrir votação/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("link_craque"));
    expect(post.corpo).toMatchObject({ tipo: "partida", id_ref: 9, id_time: 1 });
    const patch = escritas().find(c => c.metodo === "PATCH" && c.url.includes("partida?id_partida=eq.9"));
    expect(patch.corpo).toEqual({ votacao_craque: "aberta", id_craque: null });
    expect(onMudou).toHaveBeenCalled();
    desmontar();
  });
});

describe("encontros: jogos, presença, sorteio e ficha (v1.93)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); mockFetch(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  const TIS = [
    { id_time_interno: 1, nome: "Azul", cor: "#00f" },
    { id_time_interno: 2, nome: "Vermelho", cor: "#f00" },
  ];
  const mapaTI = { 1: TIS[0], 2: TIS[1] };

  test("grupoDaPosicao: filho agrupa no pai, órfã cai no grupo 0", () => {
    const mapa = {
      1: { id_posicao: 1, id_posicao_pai: null, ordem: 2 },
      2: { id_posicao: 2, id_posicao_pai: 1, ordem: 5 },
    };
    expect(grupoDaPosicao(2, mapa)).toEqual({ grupo: 1, ordem: 2 });
    expect(grupoDaPosicao(1, mapa)).toEqual({ grupo: 1, ordem: 2 });
    expect(grupoDaPosicao(99, mapa)).toEqual({ grupo: 0, ordem: 999 });
  });

  test("JogosEncontro: mesmo time barra; jogo válido grava; remover confirma e apaga", async () => {
    const show = jest.fn(); const reload = jest.fn();
    const jogos = [{ id_encontro_jogo: 31, id_time_interno_a: 1, id_time_interno_b: 2, placar_a: 2, placar_b: 1 }];
    const { container, desmontar } = await montar(
      <JogosEncontro idEncontro={7} jogos={jogos} timesInternos={TIS} mapaTI={mapaTI}
        reload={reload} show={show} readOnly={false} totalPlacares={3} />);
    const selects = container.querySelectorAll("select");
    selecionar(selects[0], "1");
    selecionar(selects[1], "1");
    await clicar(botao(container, /\+ Jogo/));
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");
    expect(escritas()).toHaveLength(0);
    selecionar(selects[1], "2");
    const placares = container.querySelectorAll('input[type="number"]');
    digitar(placares[0], "3");
    digitar(placares[1], "2");
    await clicar(botao(container, /\+ Jogo/));
    const rpc = escritas().find(c => c.corpo?.p_acao === "jogo_adicionar");
    expect(rpc.corpo.p_dados).toEqual({ id_encontro: 7, id_time_interno_a: 1, id_time_interno_b: 2, placar_a: 3, placar_b: 2 });
    expect(reload).toHaveBeenCalled();
    // remover: confirmação antes do DELETE
    await clicar(container.querySelector('button[aria-label*="emover"]') || botao(container, /^✕$/));
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await confirmarDialogo(container);
    const del = escritas().find(c => c.metodo === "DELETE");
    expect(del.url).toContain("encontro_jogo?id_encontro_jogo=eq.31");
    desmontar();
  });

  test("PresencaEncontro: presença, gol no blur, time interno e conferência gravam", async () => {
    const show = jest.fn(); const reload = jest.fn();
    const parts = [{ id_encontro_part: 41, id_jogador: 1, id_time_interno: 1, gols: 0, assistencias: 0, gols_contra: 0, cartao_amarelo: 0, cartao_vermelho: 0, jogador: { nome: "Ze Craque", apelido: "Ze", camisa: 10 } }];
    const jogadores = [
      { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10 },
      { id_jogador: 2, nome: "Beto", apelido: "Beto", camisa: 7 },
    ];
    const totais = { totalPlacares: 2, totalGolsJog: 2, totalAssist: 1, totalGolsContra: 0, somaConfere: true, assistExcede: false };
    const { container, desmontar } = await montar(
      <PresencaEncontro idEncontro={7} parts={parts} jogadores={jogadores} timesInternos={TIS} mapaTI={mapaTI}
        reload={reload} show={show} readOnly={false} totais={totais} statusAtual="pendente_conferencia" />);
    // gol do Ze no blur -> PATCH
    const inputGols = container.querySelector('input[aria-label*="Ze"]');
    digitar(inputGols, "2");
    await sairDoCampo(inputGols);
    expect(escritas().find(c => c.metodo === "PATCH").corpo).toEqual({ gols: 2 });
    // trocar time interno -> PATCH numérico
    const selTime = container.querySelector('select[aria-label*="Ze"]');
    selecionar(selTime, "2");
    await act(async () => {});
    expect(escritas().filter(c => c.metodo === "PATCH")[1].corpo).toEqual({ id_time_interno: 2 });
    // adicionar presença do Beto -> POST zerado
    const selects = container.querySelectorAll("select");
    selecionar(selects[selects.length - 1], "2");
    await clicar(botao(container, /Presença/));
    const post = escritas().find(c => c.metodo === "POST" && c.url.includes("encontro_participacao"));
    expect(post.corpo).toEqual({ id_encontro: 7, id_jogador: 2, id_time_interno: null, gols: 0, assistencias: 0, gols_contra: 0, cartao_amarelo: 0, cartao_vermelho: 0 });
    // trazer confirmados + salvar conferência via RPC
    await clicar(botao(container, /Trazer confirmados/));
    expect(escritas().some(c => c.corpo?.p_acao === "trazer_confirmados")).toBe(true);
    await clicar(botao(container, /Salvar conferência/));
    expect(escritas().some(c => c.corpo?.p_acao === "conferencia")).toBe(true);
    expect(reload.mock.calls.length).toBeGreaterThanOrEqual(4);
    desmontar();
  });

  test("PresencaEncontro: remover presença exige confirmação", async () => {
    const reload = jest.fn();
    const parts = [{ id_encontro_part: 41, id_jogador: 1, id_time_interno: 1, gols: 0, assistencias: 0, gols_contra: 0, cartao_amarelo: 0, cartao_vermelho: 0, jogador: { nome: "Ze Craque", apelido: "Ze", camisa: 10 } }];
    const totais = { totalPlacares: 0, totalGolsJog: 0, totalAssist: 0, totalGolsContra: 0, somaConfere: true, assistExcede: false };
    const { container, desmontar } = await montar(
      <PresencaEncontro idEncontro={7} parts={parts} jogadores={[]} timesInternos={TIS} mapaTI={mapaTI}
        reload={reload} show={jest.fn()} readOnly={false} totais={totais} statusAtual="ok" />);
    await clicar(botao(container, /^✕$/));
    expect(escritas().filter(c => c.metodo === "DELETE")).toHaveLength(0);
    await confirmarDialogo(container);
    expect(escritas().find(c => c.metodo === "DELETE").url)
      .toContain("encontro_participacao?id_encontro_part=eq.41");
    expect(reload).toHaveBeenCalled();
    desmontar();
  });

  test("SorteioTimes: sortear e confirmar grava todos uma vez só", async () => {
    const show = jest.fn(); const reloadParts = jest.fn();
    const jogadores = Array.from({ length: 6 }, (_, i) => ({
      id_jogador: i + 1, nome: `Jogador ${i + 1}`, apelido: `J${i + 1}`,
      camisa: i + 1, id_posicao: (i % 2) + 1, forca: (i % 4) + 1, data_fim: null,
    }));
    const parts = jogadores.map(j => ({ id_jogador: j.id_jogador, id_time_interno: null }));
    const posicoes = [
      { id_posicao: 1, nome: "Defesa", id_posicao_pai: null, ordem: 2 },
      { id_posicao: 2, nome: "Ataque", id_posicao_pai: null, ordem: 9 },
    ];
    const { container, desmontar } = await montar(
      <SorteioTimes idEncontro={7} idTime={1} timesInternos={TIS} jogadores={jogadores} posicoes={posicoes}
        parts={parts} reloadParts={reloadParts} encontro={{ id_encontro: 7 }} reloadEncontro={jest.fn()}
        show={show} readOnly={false} />);
    await clicar(botao(container, /Sortear times/));
    await clicar(botao(container, /^🎲 Sortear$/));
    expect(container.textContent).toContain("Azul");
    expect(container.textContent).toContain("Vermelho");
    await clicar(botao(container, /Confirmar e salvar/));
    const rpc = escritas().find(c => c.corpo?.p_acao === "sorteio");
    expect(rpc).toBeTruthy();
    const ids = rpc.corpo.p_dados.atribuicoes.map(a => a.id_jogador).sort((a, b) => a - b);
    expect(ids).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(rpc.corpo.p_dados.atribuicoes.map(a => a.id_time_interno))).toEqual(new Set([1, 2]));
    expect(show).toHaveBeenCalledWith(expect.any(String), "success");
    expect(reloadParts).toHaveBeenCalled();
    desmontar();
  });

  test("FichaEncontro nova: criar grava cabeçalho e libera o resto", async () => {
    mockFetch((u) => {
      if (u.includes("time_interno?")) return TIS;
      if (u.includes("/time?")) return [{ id_time: 1, nome: "Turma FC", id_tipo_time: 1, id_subtipo: null, cidade: { nome: "Cidade", estado: "SP" } }];
      if (u.includes("campo?")) return [{ id_campo: 1, nome: "Quadra Central", link_local: null }];
      if (u.includes("jogador?")) return [{ id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, id_posicao: 1, jogador_forca_modulo: [{ forca: 3 }] }];
      if (u.includes("posicao?")) return [{ id_posicao: 1, nome: "Ataque", id_posicao_pai: null, ordem: 9, data_fim: null }];
      return undefined;
    });
    const show = jest.fn();
    const temporada = { id_temporada: 1, id_time: 1, nome: "2026" };
    const { container, desmontar } = await montar(
      <FichaEncontro idTime={1} temporada={temporada} encontro={null} show={show} readOnly={false} onVoltar={jest.fn()} />);
    // sem data: não grava
    await clicar(botao(container, /Criar encontro/));
    expect(escritas().filter(c => c.corpo?.p_acao === "cabecalho")).toHaveLength(0);
    digitar(container.querySelector('input[type="date"]'), "2026-06-20");
    await clicar(botao(container, /Criar encontro/));
    await act(async () => {});
    const rpc = escritas().find(c => c.corpo?.p_acao === "cabecalho");
    expect(rpc.corpo.p_dados.id_encontro).toBeNull();
    expect(rpc.corpo.p_dados.id_temporada).toBe(1);
    expect(show).toHaveBeenCalled();
    // id 77 volta da RPC: presença/sorteio/jogos liberam
    expect(container.textContent).toMatch(/Presença|presença/);
    desmontar();
  });
});

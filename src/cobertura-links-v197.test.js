/**
 * v1.97 (C3): links públicos por token — Confirmar e Craque, arquivos
 * fracos atrás do global (31%/34% statements, branches 16%/12%).
 * Caminho do convidado: escolher quem é, responder, erros do RPC,
 * expirado, convidado, votação, já votou, encerrada/coroado.
 * Espera por condição (espera-teste), nunca microtask fixa (C2).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import Confirmar, { ehLinkConfirmacao } from "./Confirmar";
import Craque, { ehLinkCraque } from "./Craque";
import { esperarAte, assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(elemento); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re) => botoes(c, re)[0];
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  await assentar(document.body);
}
function digitar(input, valor) {
  const proto = input.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
const chamadasRpc = () => global.fetch.mock.calls.map(([url, opts = {}]) => ({
  url: String(url), corpo: opts.body ? JSON.parse(opts.body) : null,
}));

const JOGADORES = [
  { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", data_fim: null },
  { id_jogador: 2, nome: "Beto Silva", apelido: null, data_fim: null },
  { id_jogador: 3, nome: "Inativo Fora", apelido: "Fora", data_fim: "2026-01-01" },
];
function dadosConfirmar(extra = {}) {
  return {
    tipo: "partida",
    info: { titulo: "Partida vs Rival FC", nome_time: "Time Real FC", quando: "2099-12-20T14:00:00", local: "Em casa · Campo Central", descricao: "Em casa" },
    jogadores: JOGADORES,
    confirmacoes: [
      { id_jogador: 1, status: "vou", observacao: "chego cedo" },
      { id_jogador: null, nome_convidado: "Maria", status: "talvez", observacao: null },
      { id_jogador: null, nome_convidado: "Paulo", status: "nao_vou", observacao: null },
    ],
    ...extra,
  };
}
function mockConfirmar({ dados = dadosConfirmar(), resposta = {}, erroHttp = null } = {}) {
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("rpc/confirmacao_dados")) return erroHttp ? respostaJson({ message: "boom" }, false, erroHttp) : respostaJson(dados);
    if (u.includes("rpc/confirmacao_responder")) return respostaJson(resposta);
    return respostaJson([]);
  });
}

describe("Confirmar (link de presença) v1.97", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/confirmar?t=tok123"); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("ehLinkConfirmacao reconhece a rota", () => {
    expect(ehLinkConfirmacao()).toBe(true);
    window.history.replaceState(null, "", "/craque?t=x");
    expect(ehLinkConfirmacao()).toBe(false);
  });

  test("lista jogadores ativos, traduz título/local e mostra quem respondeu", async () => {
    mockConfirmar();
    const { container, desmontar } = await montar(<Confirmar />);
    expect(container.textContent).toContain("Rival FC");
    expect(container.textContent).toContain("Time Real FC");
    expect(container.textContent).toContain("Campo Central");
    expect(container.textContent).toContain("Ze");
    expect(container.textContent).toContain("Beto Silva");
    expect(container.textContent).not.toContain("Inativo Fora");
    expect(container.textContent).toContain("Maria");
    expect(container.textContent).toContain("chego cedo");
    desmontar();
  });

  test("jogador responde vou com observação: RPC recebe token/id/status", async () => {
    mockConfirmar();
    const { container, desmontar } = await montar(<Confirmar />);
    await clicar(botao(container, /Beto Silva/));
    // sem status, enviar avisa e não chama o RPC de resposta
    await clicar(botao(container, /^Confirmar$/));
    expect(chamadasRpc().some(c => c.url.includes("confirmacao_responder"))).toBe(false);
    await clicar(botao(container, /Vou/));
    const obs = container.querySelector('input[aria-label*="observa" i], input[placeholder*="observa" i]') || [...container.querySelectorAll("input")].slice(-1)[0];
    digitar(obs, "levo a bola");
    await clicar(botao(container, /^Confirmar$/));
    const resp = chamadasRpc().find(c => c.url.includes("confirmacao_responder"));
    expect(resp.corpo).toMatchObject({ p_token: "tok123", p_id_jogador: 2, p_nome_convidado: null, p_status: "vou", p_observacao: "levo a bola" });
    expect(container.textContent).toMatch(/registrada|confirmada/i);
    desmontar();
  });

  test("convidado responde com nome; voltar retorna à lista", async () => {
    mockConfirmar();
    const { container, desmontar } = await montar(<Confirmar />);
    await clicar(botao(container, /convidado/i));
    await clicar(botao(container, /Voltar/i));
    expect(botao(container, /Beto Silva/)).toBeTruthy();
    await clicar(botao(container, /convidado/i));
    const nome = [...container.querySelectorAll("input")][0];
    digitar(nome, "João Visitante");
    await clicar(botao(container, /Talvez/));
    await clicar(botao(container, /^Confirmar$/));
    const resp = chamadasRpc().find(c => c.url.includes("confirmacao_responder"));
    expect(resp.corpo).toMatchObject({ p_id_jogador: null, p_nome_convidado: "João Visitante", p_status: "talvez" });
    desmontar();
  });

  test("erro do RPC ao responder vira mensagem (limite de convidados)", async () => {
    mockConfirmar({ resposta: { erro: "limite_convidados" } });
    const { container, desmontar } = await montar(<Confirmar />);
    await clicar(botao(container, /convidado/i));
    digitar([...container.querySelectorAll("input")][0], "Extra");
    await clicar(botao(container, /Vou/));
    await clicar(botao(container, /^Confirmar$/));
    expect(container.textContent).toContain("muitas respostas de convidados");
    desmontar();
  });

  test("link expirado no carregamento e link inválido têm saídas", async () => {
    mockConfirmar({ dados: { erro: "link_expirado" } });
    const a = await montar(<Confirmar />);
    expect(a.container.textContent).toMatch(/expirou/i);
    expect(a.container.querySelector('a[href="/conheca"]')).not.toBeNull();
    a.desmontar();
    mockConfirmar({ dados: { erro: "outro" } });
    const b = await montar(<Confirmar />);
    expect(b.container.textContent).toMatch(/inválido|expirado/i);
    b.desmontar();
  });

  test("confirmação vencida mostra aviso e esconde a escolha", async () => {
    mockConfirmar({ dados: dadosConfirmar({ expirado: true }) });
    const { container, desmontar } = await montar(<Confirmar />);
    expect(container.textContent).toMatch(/expirou/i);
    expect(botao(container, /Beto Silva/)).toBeUndefined();
    desmontar();
  });

  test("falha de rede no envio não perde a tela (erro visível)", async () => {
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes("confirmacao_dados")) return respostaJson(dadosConfirmar());
      throw new Error("Failed to fetch");
    });
    const { container, desmontar } = await montar(<Confirmar />);
    await clicar(botao(container, /Ze/));
    await clicar(botao(container, /^Confirmar$/));
    expect(container.textContent).toMatch(/não consegui|falha|tente/i);
    desmontar();
  });
});

const ELEGIVEIS = [
  { id_jogador: 1, nome: "Ze Craque", apelido: "Ze", camisa: 10, foto_url: null },
  { id_jogador: 2, nome: "Beto Silva", apelido: null, camisa: 5, foto_url: "https://exemplo/foto.png" },
  { id_jogador: 3, nome: "Caio", apelido: null, camisa: null, foto_url: null },
];
function mockCraque({ dados, resposta = {} } = {}) {
  global.fetch = jest.fn(async (url) => {
    const u = String(url);
    if (u.includes("rpc/craque_dados")) return respostaJson(dados);
    if (u.includes("rpc/craque_votar")) return respostaJson(resposta);
    return respostaJson([]);
  });
}
const dadosCraque = (extra = {}) => ({
  estado: "aberta", jogo: { titulo: "Time Real x Rival", data: "2026-12-20", tipo: "partida" },
  elegiveis: ELEGIVEIS, ...extra,
});

describe("Craque (link de votação) v1.97", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { window.history.replaceState(null, "", "/craque?t=voto1"); localStorage.clear(); });
  afterEach(() => { global.fetch = fetchOriginal; });

  test("ehLinkCraque reconhece a rota", () => {
    expect(ehLinkCraque()).toBe(true);
    window.history.replaceState(null, "", "/confirmar?t=x");
    expect(ehLinkCraque()).toBe(false);
  });

  test("vota: primeiro quem sou eu (bloqueia votar em si), depois o craque", async () => {
    mockCraque({ dados: dadosCraque() });
    const { container, desmontar } = await montar(<Craque />);
    expect(container.textContent).toContain("Time Real x Rival");
    await clicar(botao(container, /Ze/));
    const eu = botao(container, /Ze/);
    expect(eu.getAttribute("aria-disabled")).toBe("true"); // v1.129 Md5: nao vota em si
    await clicar(botao(container, /Beto Silva/));
    await clicar(botao(container, /Confirmar meu voto/i));
    const voto = chamadasRpc().find(c => c.url.includes("craque_votar"));
    expect(voto.corpo).toMatchObject({ p_token: "voto1", p_id_votante: 1, p_id_votado: 2 });
    expect(container.textContent).toMatch(/registrado/i);
    expect(Number(localStorage.getItem("ndc_craque_voto1"))).toBeGreaterThan(0); // v1.127 marca com instante
    desmontar();
  });

  test("já votou neste aparelho: avisa e oferece não-sou-eu (v1.127 M9)", async () => {
    localStorage.setItem("ndc_craque_voto1", String(Date.now()));
    mockCraque({ dados: dadosCraque() });
    const { container, desmontar } = await montar(<Craque />);
    expect(container.textContent).toMatch(/já votou/i);
    expect(botao(container, /Confirmar voto/i)).toBeUndefined();
    expect(botao(container, /Não sou eu/i)).toBeTruthy();
    desmontar();
  });

  test("não sou eu libera votar no aparelho compartilhado (v1.127 M9)", async () => {
    localStorage.setItem("ndc_craque_voto1", String(Date.now()));
    mockCraque({ dados: dadosCraque() });
    const { container, desmontar } = await montar(<Craque />);
    expect(container.textContent).toMatch(/já votou/i);
    await clicar(botao(container, /Não sou eu/i));
    expect(localStorage.getItem("ndc_craque_voto1")).toBeNull();
    await clicar(botao(container, /Ze/));
    await clicar(botao(container, /Beto Silva/));
    await clicar(botao(container, /Confirmar meu voto/i));
    expect(container.textContent).toMatch(/registrado/i);
    desmontar();
  });

  test("marca legada/vencida não bloqueia (v1.127 M9)", async () => {
    localStorage.setItem("ndc_craque_voto1", "1"); // formato antigo
    mockCraque({ dados: dadosCraque() });
    const { container, desmontar } = await montar(<Craque />);
    expect(container.textContent).not.toMatch(/já votou/i);
    expect(localStorage.getItem("ndc_craque_voto1")).toBeNull();
    desmontar();
  });

  test("erro ja_votou do servidor marca o aparelho e avisa", async () => {
    mockCraque({ dados: dadosCraque(), resposta: { erro: "ja_votou" } });
    const { container, desmontar } = await montar(<Craque />);
    await clicar(botao(container, /Ze/));
    await clicar(botao(container, /Caio/));
    await clicar(botao(container, /Confirmar meu voto/i));
    expect(container.textContent).toMatch(/já votou/i);
    expect(Number(localStorage.getItem("ndc_craque_voto1"))).toBeGreaterThan(0); // v1.127 marca com instante
    desmontar();
  });

  test("votação encerrada coroa o craque (com e sem foto/camisa)", async () => {
    mockCraque({ dados: dadosCraque({ estado: "encerrada", id_craque: 2 }) });
    const a = await montar(<Craque />);
    expect(a.container.textContent).toContain("Beto Silva");
    expect(a.container.textContent).toMatch(/encerrada/i);
    a.desmontar();
    mockCraque({ dados: dadosCraque({ estado: "encerrada", id_craque: 99 }) });
    const b = await montar(<Craque />);
    expect(b.container.textContent.length).toBeGreaterThan(10);
    expect(b.container.textContent).not.toContain("Beto Silva");
    b.desmontar();
  });

  test("link expirado e falha de rede têm mensagens próprias", async () => {
    mockCraque({ dados: { erro: "link_expirado" } });
    const a = await montar(<Craque />);
    expect(a.container.textContent).toMatch(/expirou|encerrada/i);
    a.desmontar();
    global.fetch = jest.fn(async () => { throw new Error("Failed to fetch"); });
    const b = await montar(<Craque />);
    expect(b.container.textContent).toContain("falha de conexão");
    expect(botao(b.container, /Tentar de novo/)).toBeTruthy();
    b.desmontar();
  });
});

describe("espera-teste (C2)", () => {
  test("esperarAte espera a condição virar verdade e devolve o valor", async () => {
    let pronto = false;
    setTimeout(() => { pronto = "chegou"; }, 60);
    await expect(esperarAte(() => pronto, { descricao: "flag" })).resolves.toBe("chegou");
  });
  test("esperarAte estoura com erro nomeado, não assert confuso", async () => {
    await expect(esperarAte(() => { throw new Error("ainda não"); }, { timeout: 60, descricao: "elemento X" }))
      .rejects.toThrow(/elemento X.*ainda não/);
  });
  test("esperarAte/assentar funcionam sob timers falsos do Jest", async () => {
    jest.useFakeTimers();
    try {
      let pronto = false;
      setTimeout(() => { pronto = true; }, 100);
      await esperarAte(() => pronto, { descricao: "timer falso" });
      const div = document.createElement("div");
      div.textContent = "parado";
      document.body.appendChild(div);
      await assentar(div);
      div.remove();
    } finally { jest.useRealTimers(); }
  });
  test("assentar espera o DOM parar de mudar", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    let n = 0;
    const iv = setInterval(() => { div.textContent = String(++n); if (n >= 5) clearInterval(iv); }, 3);
    await assentar(div);
    expect(div.textContent).toBe("5");
    div.remove();
  });
});

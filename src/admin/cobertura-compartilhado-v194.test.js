/**
 * Cobertura v1.94: compartilhado.jsx (40,7% / 479 de 1.177 statements
 * na v1.93). Complementa compartilhado.test.js (card/token/importação
 * transacional), componentes.test.js (Btn/EstadoVazio/Input/ErroLeitura/
 * Modal sujo/useConfirm duplo/Login semântico) e integracao.test.js
 * (getAll, paginação sem limit, useQuery geração/reload/banner) sem
 * repetir esses cenários: aqui entram helpers puros, sb/sbAuth/sessão
 * (401+refresh, demo somente leitura), regras com banco mockado
 * (titulares, camisa, jogador 0, mesma data, tipo do sistema,
 * movimento único), upload/import/export reais (planilha gerada e
 * relida), compartilhar/baixar, logo com cache e os componentes e
 * modais restantes (Toast, MenuAcoes, ModalImportacao,
 * BotoesImportExport, ImageUpload, SeletorTemporada, avaliações,
 * vitrine, troca de senha provisória e fluxos do Login).
 * Fetch é sempre mockado: nenhum teste toca a rede.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import { IdiomaProvider } from "../i18n";
import * as comp from "./compartilhado";
import { assentar } from "../espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
if (!global.crypto || !global.crypto.getRandomValues) {
  Object.defineProperty(global, "crypto", { value: require("crypto").webcrypto });
}

const {
  C, UFS_BR, NIVEIS_FORCA, DEMO_EMAIL, APP_VERSION,
  calcularEsquema, distanciaKm, hojeLocalYMD, temporadaPadrao,
  agoraParede, fmtDataParede, fmtHoraParede, fmtDataP, fmtHoraP,
  fmtDataA, fmtHoraA, fmtData, fmtHora, resultadoP, resultadoA, resultado,
  extrairURL, linkLocalValido, normalizarLink, calcularIdade, sortData,
  _semAcento, nomeNormalizado, tiposSemDuplicar, nomePosicaoLimpo,
  posicaoMesclada, nomePosicaoExibicao, descricaoPosicaoExibicao,
  nomeTipoMovExibicao, nomeMes, posicoesSelecionaveis, posicoesSomenteAtivas,
  erroCaixaAmigavel, fmtMoeda, fmtNumeroExport, _corAvatar, _iniciais,
  resultadoFalhaImportacao, gerarTokenSeguro, desenharLogoCard,
  canvasParaBlob, gerarBlobCard, baixarBlob, podeCompartilharArquivo,
  compartilharArquivo, compartilharCanvas, achatarPrivado, exigirLinhas,
  mensagemCamisaDuplicada, mensagemPartidaMesmaData,
  sb, sbAuth, api, fetchComTimeout, emailUsuarioLogado, ehDemoLogado,
  escritaBloqueadaDemo, buscarUsuarioAtual, renovarToken, encerrarSessao,
  revogarSessaoAtual, obterSessionToken, limparTokensSessao,
  setIdTimeAtivoGlobal, _carimbarAtividade, _escrita, rpcTransacional,
  timeAdmin, temporadasAdmin, obterTipoMovimentoSistema,
  sincronizarMovimentoUnico, resolverLimiteTitulares, contarTitularesBanco,
  camisaEmUsoBanco, garantirParticipacaoJogadorZero, partidaMesmaDataDoTime,
  carregarTodasCidades, uploadImagem, carregarXLSX, exportarExcel, lerExcel,
  f, Card, EstadoVazio, Btn, Input, Select, Spinner, Toast, Modal,
  useToast, useConfirm, MenuAcoes, useQuery, ErroLeitura, AvisoErroLeitura,
  _avisarLeitura, Badge, BadgeP, BadgeA, ImageUpload, BotoesImportExport,
  ModalImportacao, SeletorTemporada, BlocoAvaliacoesLogin, VitrineCaptacao,
  TrocarSenhaProvisoria, Login,
} = comp;

// ── Infra ────────────────────────────────────────────────────────
function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  return {
    container, root,
    rerender: (el) => act(() => { root.render(<IdiomaProvider>{el}</IdiomaProvider>); }),
    desmontar: () => { act(() => root.unmount()); container.remove(); },
  };
}
const flush = async () => { await assentar(document.body); }; // v1.97 C2
async function clicar(el) { await act(async () => { el.click(); }); }
const botoes = (c) => [...c.querySelectorAll("button")];
const botaoPorTexto = (c, re) => botoes(c).find(b => re.test(b.textContent));
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function selecionar(select, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
  act(() => {
    setter.call(select, valor);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
function escolherArquivo(input, arquivo) {
  Object.defineProperty(input, "files", { value: arquivo ? [arquivo] : [], configurable: true });
  act(() => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}

function resposta(corpo, { ok = true, status = 200 } = {}) {
  return {
    ok, status,
    text: async () => (typeof corpo === "string" ? corpo : JSON.stringify(corpo)),
    json: async () => (typeof corpo === "string" ? JSON.parse(corpo) : corpo),
    blob: async () => new Blob(["img"], { type: "image/png" }),
  };
}
let handlerFetch = async () => resposta([]);
const fetchOriginal = global.fetch;
beforeEach(() => {
  handlerFetch = async () => resposta([]);
  global.fetch = jest.fn((url, opts) => handlerFetch(String(url), opts || {}));
  setIdTimeAtivoGlobal(null);
});
afterEach(() => {
  global.fetch = fetchOriginal;
  setIdTimeAtivoGlobal(null);
  jest.useRealTimers();
  document.body.innerHTML = "";
});
// Fila de respostas na ordem das chamadas (erro = instância de Error).
function fila(...itens) {
  const restam = [...itens];
  handlerFetch = async () => {
    if (!restam.length) throw new Error("fetch além do roteiro do teste");
    const item = restam.shift();
    if (item instanceof Error) throw item;
    return item;
  };
  return restam;
}
const urlsChamadas = () => global.fetch.mock.calls.map(c => String(c[0]));
const jwt = (email) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none" })}.${b64({ email })}.assinatura`;
};
// Módulo novo (cache de logo/sessão zerados) sem renderizar componente dele.
function moduloNovo({ token, refresh } = {}) {
  jest.resetModules();
  sessionStorage.clear();
  if (token) sessionStorage.setItem("ndc_token", token);
  if (refresh) sessionStorage.setItem("ndc_refresh", refresh);
  return require("./compartilhado");
}

// ── Helpers puros ────────────────────────────────────────────────
describe("constantes e helpers puros", () => {
  test("constantes do sistema", () => {
    expect(UFS_BR).toHaveLength(27);
    expect(UFS_BR).toContain("RS");
    expect(C.gold).toBe("#E8A020");
    expect(NIVEIS_FORCA[4].nome).toBe("Craque");
    expect(DEMO_EMAIL).toContain("@");
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(window.__NDC_VERSAO).toBe(APP_VERSION);
  });

  test("calcularEsquema: flat, pai pelo mapa, pai embutido e sem ordem", () => {
    const tit = (pos) => ({ titular: "S", posicao: pos });
    expect(calcularEsquema([], {})).toBeNull();
    expect(calcularEsquema(null, null)).toBeNull();
    expect(calcularEsquema([{ titular: "N", posicao: { id_posicao: 1, ordem: 1 } }], {})).toBeNull();
    // só o grupo do goleiro: sem esquema
    expect(calcularEsquema([tit({ id_posicao: 1, ordem: 1 })], {})).toBeNull();
    // 1-2-1 flat (ordem fora de sequência na lista)
    expect(calcularEsquema([
      tit({ id_posicao: 4, ordem: 4 }),
      tit({ id_posicao: 1, ordem: 1 }),
      tit({ id_posicao: 2, ordem: 2 }), tit({ id_posicao: 2, ordem: 2 }),
    ], {})).toBe("2-1");
    // filha resolve a ordem do pai pelo mapa; outra pelo pai embutido
    expect(calcularEsquema([
      tit({ id_posicao: 1, ordem: 1 }),
      tit({ id_posicao: 21, id_posicao_pai: 2 }), tit({ id_posicao: 22, id_posicao_pai: 2 }),
      tit({ id_posicao: 31, id_posicao_pai: 3, pai: { ordem: 3 } }),
      tit({ id_posicao: 9 }), // sem ordem: 999, último grupo
    ], { 2: { ordem: 2 } })).toBe("2-1-1");
    // pai sem mapa e sem embutido cai em 999
    expect(calcularEsquema([
      tit({ id_posicao: 1, ordem: 1 }),
      tit({ id_posicao: 21, id_posicao_pai: 2 }),
    ], {})).toBe("1");
  });

  test("distanciaKm: inválidos, zero e SP→RJ", () => {
    expect(distanciaKm(null, 0, 0, 0)).toBeNull();
    expect(distanciaKm("x", 0, 0, 0)).toBeNull();
    expect(distanciaKm(-23.55, -46.63, -23.55, -46.63)).toBe(0);
    const spRj = distanciaKm(-23.55, -46.63, -22.91, -43.17);
    expect(spRj).toBeGreaterThan(340);
    expect(spRj).toBeLessThan(380);
  });

  test("hojeLocalYMD e agoraParede no relógio de São Paulo", () => {
    expect(hojeLocalYMD()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const agora = agoraParede();
    expect(agora).toBeInstanceOf(Date);
    expect(Math.abs(Date.now() - agora.getTime())).toBeLessThan(4 * 3600 * 1000);
  });

  test("temporadaPadrao: atual marcada, período de hoje, futura, passada", () => {
    const hoje = hojeLocalYMD();
    const ano = Number(hoje.slice(0, 4));
    expect(temporadaPadrao([])).toBeNull();
    expect(temporadaPadrao(null)).toBeNull();
    expect(temporadaPadrao([null, undefined])).toBeNull();
    const marcada = { id_temporada: 9, data_inicio: "2000-01-01", atual: "S" };
    expect(temporadaPadrao([{ id_temporada: 1, data_inicio: hoje }, marcada])).toBe(marcada);
    expect(temporadaPadrao([{ id_temporada: 2, eh_atual: true }]).id_temporada).toBe(2);
    // sobreposição contendo hoje: vence o início mais recente
    const antiga = { id_temporada: 3, data_inicio: `${ano - 1}-01-01`, data_fim: `${ano + 1}-12-31` };
    const recente = { id_temporada: 4, data_inicio: `${ano}-01-01` }; // sem fim
    expect(temporadaPadrao([antiga, recente]).id_temporada).toBe(4);
    // nenhuma contém hoje: a próxima a começar
    const futuraLonge = { id_temporada: 5, data_inicio: `${ano + 2}-01-01` };
    const futuraPerto = { id_temporada: 6, data_inicio: `${ano + 1}-01-01` };
    const passada = { id_temporada: 7, data_inicio: `${ano - 2}-01-01`, data_fim: `${ano - 2}-12-31` };
    expect(temporadaPadrao([futuraLonge, passada, futuraPerto]).id_temporada).toBe(6);
    // todas passadas: a mais recente
    expect(temporadaPadrao([passada, { id_temporada: 8, data_inicio: `${ano - 1}-06-01`, data_fim: `${ano - 1}-12-31` }]).id_temporada).toBe(8);
  });

  test("data/hora da parede: literal, sem deslocar fuso; inválida vira —", () => {
    expect(fmtHoraParede("2026-12-20T14:05:00")).toBe("14:05");
    expect(fmtHoraParede("2026-12-20T14:05:00+00:00")).toBe("14:05");
    expect(fmtDataParede("2026-12-20T14:05:00")).toContain("2026");
    expect(fmtDataParede(null)).toBe("—");
    expect(fmtHoraParede("lixo")).toBe("—");
    expect(fmtDataP("2026-01-02T10:00:00")).toBe(fmtDataParede("2026-01-02T10:00:00"));
    expect(fmtHoraP("2026-01-02T10:00:00")).toBe("10:00");
    expect(fmtDataA("2026-01-02T10:00:00")).toContain("2026");
    expect(fmtHoraA("2026-01-02T10:00:00")).toBe("10:00");
    expect(fmtData("2026-01-02T10:00:00")).toContain("2026");
    expect(fmtHora("2026-01-02T10:00:00")).toBe("10:00");
    expect(fmtDataParede("2026-12-20T14:05:00", { day: "2-digit" })).toContain("20");
  });

  test("resultado/resultadoP/resultadoA: todos os desfechos", () => {
    for (const fn of [resultadoP, resultadoA, resultado]) {
      expect(fn({ cancelada: "S", gols_marcados: 3, gols_sofridos: 0 }).cor).toBe(C.dim);
      expect(fn({ gols_marcados: null, gols_sofridos: null }).label).toBeTruthy();
      expect(fn({ gols_marcados: 2, gols_sofridos: 1 }).cor).toBe(C.win);
      expect(fn({ gols_marcados: 0, gols_sofridos: 1 }).cor).toBe(C.loss);
      expect(fn({ gols_marcados: 1, gols_sofridos: 1 }).cor).toBe(C.draw);
    }
    // resultado() trata undefined como pendente; P/A tratam como aguardando
    expect(resultado({}).label).not.toBe(resultado({ gols_marcados: 1, gols_sofridos: 1 }).label);
  });

  test("link de localização: extrai, valida e normaliza", () => {
    expect(extrairURL(null)).toBeNull();
    expect(extrairURL("   ")).toBeNull();
    expect(extrairURL("quadra do bairro")).toBeNull();
    expect(extrairURL("chega por https://maps.exemplo.com/q1 ok")).toBe("https://maps.exemplo.com/q1");
    expect(extrairURL("maps.exemplo.com/q1")).toBe("https://maps.exemplo.com/q1");
    expect(linkLocalValido("")).toBe(true);
    expect(linkLocalValido(null)).toBe(true);
    expect(linkLocalValido("sem link nenhum")).toBe(false);
    expect(linkLocalValido("exemplo.com/campo")).toBe(true);
    expect(normalizarLink("ver exemplo.com/campo")).toBe("https://exemplo.com/campo");
    expect(normalizarLink("nada")).toBeNull();
  });

  test("calcularIdade: limites e aniversário", () => {
    expect(calcularIdade(null)).toBeNull();
    expect(calcularIdade("não-data")).toBeNull();
    const hoje = new Date();
    const iso = (d) => d.toISOString().slice(0, 10);
    const faz30Hoje = new Date(hoje.getFullYear() - 30, hoje.getMonth(), hoje.getDate());
    expect(calcularIdade(iso(faz30Hoje))).toBe(30);
    const faz30Amanha = new Date(hoje.getFullYear() - 30, hoje.getMonth(), hoje.getDate() + 1);
    expect(calcularIdade(iso(faz30Amanha))).toBe(29);
    expect(calcularIdade(`${hoje.getFullYear() + 1}-01-01`)).toBeNull(); // futuro
    expect(calcularIdade("1880-01-01")).toBeNull(); // 130+
  });

  test("sortData: número, texto, vazio por último, chave aninhada", () => {
    const dados = [{ nome: "bia", camisa: "10" }, { nome: "Ana", camisa: "2" }, { nome: "", camisa: "" }];
    expect(sortData(dados, null, true)).toEqual(dados);
    expect(sortData(null, "nome", true)).toEqual([]);
    expect(sortData(dados, "camisa", true).map(d => d.camisa)).toEqual(["2", "10", ""]);
    expect(sortData(dados, "camisa", false).map(d => d.camisa)).toEqual(["10", "2", ""]);
    expect(sortData(dados, "nome", true).map(d => d.nome)).toEqual(["Ana", "bia", ""]);
    expect(sortData(dados, "nome", false).map(d => d.nome)).toEqual(["bia", "Ana", ""]);
    const aninhado = [{ j: { gols: 3 } }, { j: { gols: 3 } }, { j: null }];
    expect(sortData(aninhado, "j.gols", true).map(d => d.j?.gols ?? null)).toEqual([3, 3, null]);
    expect(sortData([{ n: "a" }, { n: "a" }], "n", true)).toHaveLength(2);
  });

  test("normalização de nome e tipos sem duplicar", () => {
    expect(_semAcento("Fútébol ÇÃ")).toBe("futebol ca");
    expect(_semAcento(null)).toBe("");
    expect(nomeNormalizado("  Futebol   de  Campo ")).toBe("futebol de campo");
    const tipos = [
      { id_tipo_time: 5, descricao: "Futebol de Campo" },
      { id_tipo_time: 3, descricao: "futebol  de campo" }, // duplicado com posições
      { id_tipo_time: 8, descricao: "Futsal" },
      { id_tipo_time: 9, descricao: "Futsal", eh_turma_fechada: true }, // outro tipo
      { id_tipo_time: 7, descricao: "Society" },
      { id_tipo_time: 6, descricao: "society" }, // empate: menor id
    ];
    const sem = tiposSemDuplicar(tipos, { 3: 11, 5: 0 });
    expect(sem.map(t => t.id_tipo_time)).toEqual([3, 8, 9, 6]);
    expect(tiposSemDuplicar(null, null)).toEqual([]);
  });

  test("posições: nome limpo, exibição traduzida e selecionáveis", () => {
    expect(nomePosicaoLimpo("Goleiro (duplicada mesclada em #1)")).toBe("Goleiro");
    expect(nomePosicaoLimpo("Meia (duplicada mesclada em #2) (duplicada mesclada em #3)")).toBe("Meia");
    expect(nomePosicaoLimpo(null)).toBe("");
    expect(posicaoMesclada({ nome: "Zagueiro (duplicado mesclado em #4)" })).toBe(true);
    expect(posicaoMesclada({ nome: "Zagueiro" })).toBe(false);
    expect(posicaoMesclada(null)).toBe(false);
    const t = (chave) => `T:${chave}`;
    expect(nomePosicaoExibicao(t, "Goleiro")).toBe("T:posicao.goleiro");
    expect(nomePosicaoExibicao(t, "Meio-Campo (duplicada mesclada em #1)")).toBe("T:posicao.meio_campo");
    expect(nomePosicaoExibicao(t, "Posição do time")).toBe("Posição do time");
    expect(descricaoPosicaoExibicao(t, "Linha defensiva")).toBe("T:posicao.grupo_defensiva");
    expect(descricaoPosicaoExibicao(t, "ZAG")).toBe("T:posicao.sigla_zagueiro");
    expect(descricaoPosicaoExibicao(t, "Outra coisa")).toBe("Outra coisa");
    expect(descricaoPosicaoExibicao(t, null)).toBe("");
    expect(nomeTipoMovExibicao(t, "Mensalidade")).toBe("T:fin.tipo_mensalidade");
    expect(nomeTipoMovExibicao(t, "Gasolina / Transporte")).toBe("T:fin.tipo_gasolina_transporte");
    expect(nomeTipoMovExibicao(t, "Doação")).toBe("T:fin.tipo_doacao");
    expect(nomeTipoMovExibicao(t, "Custom do time")).toBe("Custom do time");
    expect(nomeTipoMovExibicao(t, null)).toBeNull();
    expect(nomeMes("pt", 1)).toBe("Janeiro");
    expect(nomeMes("en", 12, "short")).toBe("Dec");
    expect(nomeMes("xx", 6)).toBe("Junho"); // idioma desconhecido cai no pt
  });

  test("posicoesSelecionaveis: ativa vence mesclada, inativa some, pai remapeia", () => {
    const lista = [
      { id_posicao: 1, nome: "Goleiro", ordem: 1, data_fim: null },
      { id_posicao: 2, nome: "Goleiro (duplicada mesclada em #1)", ordem: 1, data_fim: "2026-01-01" },
      { id_posicao: 3, nome: "Defesa", ordem: 2, data_fim: null },
      { id_posicao: 4, nome: "Zagueiro", ordem: 3, id_posicao_pai: 30, data_fim: null }, // pai mesclado
      { id_posicao: 30, nome: "Defesa (duplicada mesclada em #3)", ordem: 2, data_fim: "2026-01-01" },
      { id_posicao: 5, nome: "Extinta", ordem: 9, data_fim: "2020-01-01" }, // inativa comum
      { id_posicao: 6, nome: "Só Mesclada (duplicada mesclada em #6)", ordem: 8, data_fim: "2026-01-01" },
      { id_posicao: 7, nome: "", ordem: 0 },
      null,
      { id_posicao: 8, nome: "Órfã", ordem: 7, id_posicao_pai: 999, data_fim: null },
    ];
    const sel = posicoesSelecionaveis(lista);
    expect(sel.map(p => p.nome)).toEqual(["Goleiro", "Defesa", "Zagueiro", "Órfã", "Só Mesclada"]);
    expect(sel.find(p => p.nome === "Zagueiro").id_posicao_pai).toBe(3);
    expect(sel.find(p => p.nome === "Órfã").id_posicao_pai).toBeNull();
    expect(posicoesSomenteAtivas(lista).map(p => p.nome))
      .toEqual(["Goleiro", "Defesa", "Zagueiro", "Órfã"]);
    expect(posicoesSelecionaveis(null)).toEqual([]);
    // empate de nota: pai de alguém vence; depois ordem; depois id
    const empate = posicoesSelecionaveis([
      { id_posicao: 20, nome: "Meia", ordem: 5, data_fim: null },
      { id_posicao: 21, nome: "meia", ordem: 6, data_fim: null },
      { id_posicao: 22, nome: "Ponta", ordem: 5, id_posicao_pai: 21, data_fim: null },
    ]);
    expect(empate.find(p => nomeNormalizado(p.nome) === "meia").id_posicao).toBe(21);
  });

  test("erroCaixaAmigavel, moeda, número de exportação, avatar", () => {
    const t = (chave) => chave;
    expect(erroCaixaAmigavel(new Error("23514 movimento_caixa_origem_check"), t)).toBe("fin.erro_caixa_sql");
    expect(erroCaixaAmigavel({ detalheCru: "23503 foreign key" }, t)).toBe("fin.erro_caixa_tipo");
    expect(erroCaixaAmigavel(new Error("row-level security"), t)).toBe("fin.erro_caixa_permissao");
    expect(erroCaixaAmigavel(new Error("outro"), t)).toBe("fin.erro_caixa_generico");
    expect(erroCaixaAmigavel(null, t)).toBe("fin.erro_caixa_generico");
    expect(fmtMoeda(null)).toBe("—");
    expect(fmtMoeda(10)).toContain("10");
    expect(fmtMoeda(10, "en")).toContain("10");
    expect(fmtNumeroExport(1.5, "en")).toBe("1.50");
    expect(fmtNumeroExport(1.5, "pt")).toBe("1,50");
    expect(fmtNumeroExport(null, "pt")).toBe("0,00");
    expect(_corAvatar("Ze")).toBe(_corAvatar("Ze"));
    expect(_corAvatar("")).toMatch(/^#/);
    expect(_corAvatar(null)).toMatch(/^#/);
    expect(_iniciais("Ze Craque Silva")).toBe("ZC");
    expect(_iniciais("Ze")).toBe("Z");
    expect(_iniciais("")).toBe("?");
    expect(_iniciais(null)).toBe("?");
  });

  test("resultadoFalhaImportacao: linha do erro, _linha e padrão", () => {
    const r1 = resultadoFalhaImportacao(
      { _dados: [{ _linha: 7, nome: "Novo" }], erros: [], validos: 1 },
      new Error("falhou sem linha"));
    expect(r1.erros[0].linha).toBe(7);
    expect(r1.resumo).toEqual({ upd: 0, new: 1 });
    const r2 = resultadoFalhaImportacao({ _dados: [{ id_campo: 3 }] }, "texto cru");
    expect(r2.erros[0]).toEqual({ linha: 2, mensagem: "texto cru" });
    expect(r2.resumo).toEqual({ upd: 1, new: 0 });
    const r3 = resultadoFalhaImportacao(null, null);
    expect(r3._dados).toEqual([]);
    expect(r3.validos).toBe(0);
  });

  test("gerarTokenSeguro sem randomUUID usa getRandomValues", () => {
    const uuidOriginal = global.crypto.randomUUID;
    const spy = jest.spyOn(global.crypto, "getRandomValues")
      .mockImplementation((b) => { b.fill(0xab); return b; });
    global.crypto.randomUUID = undefined;
    try {
      expect(gerarTokenSeguro()).toBe("ab".repeat(16));
      expect(spy).toHaveBeenCalled();
    } finally {
      global.crypto.randomUUID = uuidOriginal;
      spy.mockRestore();
    }
  });

  test("achatarPrivado e exigirLinhas", () => {
    expect(achatarPrivado([
      { id: 1, privado: [{ forca: 4 }] },
      { id: 2, privado: { forca: 2 } },
      { id: 3, privado: [] },
      { id: 4 },
    ], "privado")).toEqual([
      { id: 1, forca: 4 }, { id: 2, forca: 2 }, { id: 3 }, { id: 4 },
    ]);
    expect(achatarPrivado(null, "privado")).toEqual([]);
    expect(exigirLinhas([{ id: 1 }])).toEqual([{ id: 1 }]);
    expect(() => exigirLinhas([], "nada")).toThrow("nada");
    expect(() => exigirLinhas(null)).toThrow();
  });

  test("mensagens de camisa duplicada e mesma data", () => {
    const tr = (chave, vars) => `${chave}|${JSON.stringify(vars || {})}`;
    expect(mensagemCamisaDuplicada("07", { jogador: { apelido: "Ze", nome: "Jose" } }, tr))
      .toContain('"camisa":"7"');
    expect(mensagemCamisaDuplicada(7, { jogador: { nome: "Jose" } }, tr)).toContain("Jose");
    expect(mensagemCamisaDuplicada(7, null, tr)).toContain("camisa_duplicada_outro");
    expect(mensagemCamisaDuplicada("", null, tr)).toContain('"camisa":""');
    expect(mensagemCamisaDuplicada(7, null)).toContain("7"); // tradutor salvo
    expect(mensagemPartidaMesmaData({ id_temporada: 2 }, 1, tr)).toContain("mesma_data_outra");
    expect(mensagemPartidaMesmaData({ id_temporada: 1 }, 1, tr)).toContain('"outra":""');
    expect(mensagemPartidaMesmaData(null, null)).toBeTruthy();
  });
});

// ── Logo, canvas e compartilhar ──────────────────────────────────
describe("carregarLogo (módulo novo por cenário)", () => {
  const ImageOriginal = global.Image;
  let resultadosImg = [];
  class ImgFalsa {
    set src(v) {
      this._src = v;
      const r = resultadosImg.length ? resultadosImg.shift() : "load";
      if (r === "nunca") return;
      queueMicrotask(() => { if (r === "load") this.onload && this.onload(); else this.onerror && this.onerror(); });
    }
    get src() { return this._src; }
  }
  beforeEach(() => {
    global.Image = ImgFalsa;
    resultadosImg = [];
    window.URL.createObjectURL = jest.fn(() => "blob:logo");
    window.URL.revokeObjectURL = jest.fn();
  });
  afterEach(() => { global.Image = ImageOriginal; });

  test("via fetch+blob de imagem; segunda chamada usa o cache", async () => {
    const mod = moduloNovo();
    handlerFetch = async () => resposta({});
    const img = await mod.carregarLogo();
    expect(img).toBeInstanceOf(ImgFalsa);
    expect(mod.logoCacheAtual()).toBe(img);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await expect(mod.carregarLogo()).resolves.toBe(img);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test("chamadas concorrentes dividem a mesma promessa", async () => {
    const mod = moduloNovo();
    let liberar;
    handlerFetch = () => new Promise(r => { liberar = () => r(resposta({})); });
    const p1 = mod.carregarLogo();
    const p2 = mod.carregarLogo();
    expect(p1).toBe(p2);
    liberar();
    await expect(p1).resolves.toBeInstanceOf(ImgFalsa);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test("fetch falha: fallback direto com crossOrigin", async () => {
    const mod = moduloNovo();
    handlerFetch = async () => { throw new Error("sem rede"); };
    const img = await mod.carregarLogo();
    expect(img).toBeInstanceOf(ImgFalsa);
    expect(img.crossOrigin).toBe("anonymous");
    expect(img.src).toBe("/logo.webp");
  });

  test("blob que não é imagem e res não-ok caem no fallback; erro vira null", async () => {
    const mod = moduloNovo();
    handlerFetch = async () => ({
      ok: true, status: 200,
      blob: async () => new Blob(["texto"], { type: "text/plain" }),
    });
    await expect(mod.carregarLogo()).resolves.toBeInstanceOf(ImgFalsa);

    const mod2 = moduloNovo();
    resultadosImg = ["error"];
    handlerFetch = async () => resposta("nada", { ok: false, status: 404 });
    await expect(mod2.carregarLogo()).resolves.toBeNull();
    expect(mod2.logoCacheAtual()).toBeNull();
  });

  test("imagem do blob quebra: revoga a URL e tenta o fallback", async () => {
    const mod = moduloNovo();
    resultadosImg = ["error", "load"];
    handlerFetch = async () => resposta({});
    await expect(mod.carregarLogo()).resolves.toBeInstanceOf(ImgFalsa);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith("blob:logo");
  });

  test("fallback que nunca responde expira em 4s e devolve null", async () => {
    jest.useFakeTimers();
    const mod = moduloNovo();
    resultadosImg = ["nunca"];
    handlerFetch = async () => { throw new Error("sem rede"); };
    const p = mod.carregarLogo();
    for (let i = 0; i < 10; i++) await Promise.resolve(); // chega no fallback
    jest.advanceTimersByTime(4000);
    await expect(p).resolves.toBeNull();
  });
});

describe("desenharLogoCard, canvasParaBlob e gerarBlobCard", () => {
  function ctxFalso() {
    const chamadas = [];
    const ctx = { chamadas };
    for (const m of ["save", "restore", "beginPath", "arc", "fill", "clip", "drawImage", "fillText", "stroke"]) {
      ctx[m] = (...args) => chamadas.push([m, ...args]);
    }
    return ctx;
  }
  test("com logo desenha a imagem recortada; sem logo, emoji", () => {
    const ctx = ctxFalso();
    desenharLogoCard(ctx, { largura: 10 }, 100, 100, 40);
    expect(ctx.chamadas.some(c => c[0] === "drawImage")).toBe(true);
    expect(ctx.chamadas.some(c => c[0] === "clip")).toBe(true);
    expect(ctx.textAlign).toBe("left");
    const ctx2 = ctxFalso();
    desenharLogoCard(ctx2, null, 100, 100, 40);
    expect(ctx2.chamadas).toContainEqual(["fillText", "⚽", 100, 100 + 40 * 0.32]);
    const ctx3 = ctxFalso();
    desenharLogoCard(ctx3, null, 0, 0, 10, "🏆");
    expect(ctx3.chamadas.some(c => c[0] === "fillText" && c[1] === "🏆")).toBe(true);
  });

  test("canvasParaBlob: toDataURL de reserva e falhas", async () => {
    const b64 = Buffer.from("png-falso").toString("base64");
    const semToBlob = { toBlob: (cb) => cb(null), toDataURL: () => `data:image/png;base64,${b64}` };
    const blob = await canvasParaBlob(semToBlob);
    expect(blob.type).toBe("image/png");
    expect(blob.size).toBe(9);
    const toBlobLanca = { toBlob: () => { throw new Error("tainted"); }, toDataURL: () => `data:image/png;base64,${b64}` };
    await expect(canvasParaBlob(toBlobLanca)).resolves.toBeTruthy();
    await expect(canvasParaBlob({ toBlob: (cb) => cb(new Blob([])), toDataURL: () => "data:image/png" }))
      .resolves.toBeNull();
  });

  test("gerarBlobCard: canvas pronto, retry que falha e desenhar que lança", async () => {
    const pronto = { toBlob: (cb) => cb(new Blob(["png"])) };
    await expect(gerarBlobCard(pronto)).resolves.toBeTruthy();
    let tentativas = 0;
    const sempreQuebra = async () => {
      tentativas += 1;
      return { toBlob: (cb) => cb(null), toDataURL: () => { throw new Error("tainted"); } };
    };
    await expect(gerarBlobCard(sempreQuebra)).resolves.toBeNull();
    expect(tentativas).toBe(2);
    let n = 0;
    const lancaNaRetry = async () => {
      n += 1;
      if (n === 2) throw new Error("desenho quebrou");
      return { toBlob: (cb) => cb(null), toDataURL: () => { throw new Error("tainted"); } };
    };
    await expect(gerarBlobCard(lancaNaRetry)).resolves.toBeNull();
  });
});

describe("baixar e compartilhar arquivo", () => {
  const clickOriginal = HTMLAnchorElement.prototype.click;
  let downloads = [];
  beforeEach(() => {
    downloads = [];
    window.URL.createObjectURL = jest.fn(() => "blob:card");
    window.URL.revokeObjectURL = jest.fn();
    HTMLAnchorElement.prototype.click = function () {
      downloads.push({ href: this.href, download: this.download });
    };
  });
  afterEach(() => {
    HTMLAnchorElement.prototype.click = clickOriginal;
    for (const k of ["share", "canShare"]) {
      Object.defineProperty(navigator, k, { value: undefined, configurable: true });
    }
  });
  const definirShare = (share, canShare) => {
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: canShare, configurable: true });
  };

  test("baixarBlob clica no link e revoga depois", () => {
    jest.useFakeTimers();
    expect(baixarBlob(new Blob(["x"]), "card.png")).toBe(true);
    expect(downloads).toEqual([{ href: "blob:card", download: "card.png" }]);
    expect(window.URL.revokeObjectURL).not.toHaveBeenCalled();
    jest.advanceTimersByTime(4000);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith("blob:card");
  });

  test("podeCompartilharArquivo: sem API, com API e canShare lançando", () => {
    const arquivo = new File(["x"], "card.png", { type: "image/png" });
    expect(podeCompartilharArquivo(arquivo)).toBe(false);
    expect(podeCompartilharArquivo(null)).toBe(false);
    definirShare(jest.fn(), () => true);
    expect(podeCompartilharArquivo(arquivo)).toBe(true);
    definirShare(jest.fn(), () => { throw new Error("não"); });
    expect(podeCompartilharArquivo(arquivo)).toBe(false);
  });

  test("compartilharArquivo: share com e sem texto, cancelado, erro cai p/ download", async () => {
    const share = jest.fn(async () => {});
    definirShare(share, () => true);
    await expect(compartilharArquivo(new Blob(["x"]), "a.png", "olha")).resolves.toBe("share");
    expect(share.mock.calls[0][0].text).toBe("olha");
    expect(share.mock.calls[0][0].files[0].name).toBe("a.png");
    await expect(compartilharArquivo(new Blob(["x"]), "a.png")).resolves.toBe("share");
    expect(share.mock.calls[1][0].text).toBeUndefined();

    const abort = new Error("cancelou"); abort.name = "AbortError";
    definirShare(jest.fn(async () => { throw abort; }), () => true);
    await expect(compartilharArquivo(new Blob(["x"]), "a.png")).resolves.toBe("cancelado");
    expect(downloads).toHaveLength(0);

    definirShare(jest.fn(async () => { throw new Error("outro"); }), () => true);
    await expect(compartilharArquivo(new Blob(["x"]), "a.png")).resolves.toBe("download");
    expect(downloads).toHaveLength(1);
  });

  test("compartilharArquivo sem share baixa; download impossível devolve false", async () => {
    await expect(compartilharArquivo(new Blob(["x"]), "a.png")).resolves.toBe("download");
    window.URL.createObjectURL = jest.fn(() => { throw new Error("sem blob"); });
    await expect(compartilharArquivo(new Blob(["x"]), "a.png")).resolves.toBe(false);
  });

  test("compartilharCanvas: share, download avisa, sem blob avisa erro", async () => {
    const show = jest.fn();
    definirShare(jest.fn(async () => {}), () => true);
    const canvas = { toBlob: (cb) => cb(new Blob(["png"])) };
    await expect(compartilharCanvas(canvas, "a.png", "txt", show)).resolves.toBe(true);
    expect(show).not.toHaveBeenCalled();

    definirShare(undefined, undefined);
    await expect(compartilharCanvas(canvas, "a.png", null, show)).resolves.toBe(true);
    expect(show).toHaveBeenCalledWith(expect.any(String), "success");

    show.mockClear();
    const quebrado = { toBlob: (cb) => cb(null), toDataURL: () => { throw new Error("tainted"); } };
    await expect(compartilharCanvas(quebrado, "a.png", null, show)).resolves.toBe(false);
    expect(show).toHaveBeenCalledWith(expect.any(String), "error");

    // desenhar que lança e sem callback show: false sem quebrar
    await expect(compartilharCanvas(async () => { throw new Error("x"); }, "a.png"))
      .resolves.toBe(false);
  });
});

// ── sb / sbAuth / sessão ─────────────────────────────────────────
describe("fetchComTimeout e sbAuth", () => {
  test("fetchComTimeout repassa opções com signal e aborta no teto", async () => {
    handlerFetch = async () => resposta({ ok: 1 });
    await fetchComTimeout("https://exemplo.com/x", { method: "POST" }, 1000);
    const [, opts] = global.fetch.mock.calls[0];
    expect(opts.method).toBe("POST");
    expect(opts.signal).toBeInstanceOf(AbortSignal);

    handlerFetch = (url, o) => new Promise((_, rej) => {
      o.signal.addEventListener("abort", () => rej(new Error("aborted")));
    });
    await expect(fetchComTimeout("https://exemplo.com/lento", {}, 5)).rejects.toThrow("aborted");
  });

  test("sbAuth devolve dados + status; json inválido vira objeto vazio", async () => {
    fila(resposta({ access_token: "abc" }));
    await expect(sbAuth("token?grant_type=password", { email: "a@b.c" }))
      .resolves.toEqual({ access_token: "abc", _status: 200, _ok: true });
    expect(urlsChamadas()[0]).toContain("/auth/v1/token?grant_type=password");
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ email: "a@b.c" });

    handlerFetch = async () => ({
      ok: false, status: 400,
      json: async () => { throw new Error("não é json"); },
      text: async () => "erro",
    });
    await expect(sbAuth("recover", {})).resolves.toEqual({ _status: 400, _ok: false });
  });
});

describe("sb: leitura, erro amigável, rede e paginação com limit", () => {
  test("GET devolve JSON, corpo vazio devolve null, headers certos", async () => {
    fila(resposta([{ id: 1 }]));
    await expect(sb("time?select=id_time&limit=1")).resolves.toEqual([{ id: 1 }]);
    const [, opts] = global.fetch.mock.calls[0];
    expect(opts.headers["Content-Type"]).toBe("application/json");
    expect(opts.headers.Prefer).toBe("return=representation");
    expect(opts.headers.Authorization).toMatch(/^Bearer /);
    global.fetch.mockClear();
    fila(resposta(""));
    await expect(sb("time?select=id_time&limit=1", { prefer: "count=exact" }))
      .resolves.toBeNull();
    expect(global.fetch.mock.calls[0][1].headers.Prefer).toBe("count=exact");
    fila(resposta(""));
    await expect(sb("time?select=id_time&limit=1", { headers: { "X-Extra": "1" } }))
      .resolves.toBeNull();
    expect(global.fetch.mock.calls[1][1].headers["X-Extra"]).toBe("1");
  });

  test("erro HTTP vira erro amigável com detalhe cru guardado", async () => {
    fila(resposta(JSON.stringify({ code: "23505", message: "duplicate key" }), { ok: false, status: 409 }));
    const erro = await sb("jogador", { method: "POST", body: "{}" }).catch(e => e);
    expect(erro).toBeInstanceOf(Error);
    expect(erro.message).not.toContain("duplicate key");
    expect(erro.code).toBe("23505");
    expect(erro.status).toBe(409);
    expect(erro.detalheCru).toContain("23505");
  });

  test("falha de rede vira erro de banco status 0, nunca crua", async () => {
    fila(new Error("Load failed"));
    const erro = await sb("time?limit=1").catch(e => e);
    expect(erro.status).toBe(0);
    expect(erro.message).not.toContain("Load failed");
  });

  test("limit acima de 1.000 pagina até o total pedido", async () => {
    const lote = (n, ini) => Array.from({ length: n }, (_, i) => ({ id: ini + i }));
    fila(resposta(lote(1000, 0)), resposta(lote(1000, 1000)), resposta(lote(500, 2000)));
    const todos = await sb("jogador?select=id&limit=2500");
    expect(todos).toHaveLength(2500);
    expect(urlsChamadas()).toHaveLength(3);
    expect(urlsChamadas()[2]).toContain("limit=500");
    expect(urlsChamadas()[2]).toContain("offset=2000");
  });

  test("paginação devolve lote não-array como veio", async () => {
    fila(resposta({ total: 3 }));
    await expect(sb("jogador?select=id")).resolves.toEqual({ total: 3 });
  });
});

describe("sessão: token, usuário atual, refresh, revogar, encerrar", () => {
  test("sem sessão: e-mail null, não é demo, escrita livre, nada a revogar", async () => {
    limparTokensSessao();
    expect(obterSessionToken()).toBeNull();
    expect(emailUsuarioLogado()).toBeNull();
    expect(ehDemoLogado()).toBe(false);
    expect(escritaBloqueadaDemo("jogador", "POST")).toBe(false);
    await expect(buscarUsuarioAtual()).resolves.toBeNull();
    await expect(revogarSessaoAtual()).resolves.toBeUndefined();
    await expect(renovarToken()).resolves.toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("token malformado no storage não quebra o e-mail", () => {
    expect(moduloNovo({ token: "sem-pontos" }).emailUsuarioLogado()).toBeNull();
    expect(moduloNovo({ token: "a.!!!.c" }).emailUsuarioLogado()).toBeNull();
    const semEmail = `h.${Buffer.from(JSON.stringify({ sub: "1" })).toString("base64url")}.s`;
    expect(moduloNovo({ token: semEmail }).emailUsuarioLogado()).toBeNull();
    const mod = moduloNovo({ token: jwt("gestor@time.com") });
    expect(mod.emailUsuarioLogado()).toBe("gestor@time.com");
    expect(mod.obterSessionToken()).toBe(jwt("gestor@time.com"));
  });

  test("buscarUsuarioAtual: ok, não-ok e rede fora", async () => {
    const mod = moduloNovo({ token: jwt("gestor@time.com") });
    fila(resposta({ id: "u1", email: "gestor@time.com" }));
    await expect(mod.buscarUsuarioAtual()).resolves.toEqual({ id: "u1", email: "gestor@time.com" });
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toContain("Bearer ");
    fila(resposta({}, { ok: false, status: 401 }));
    await expect(mod.buscarUsuarioAtual()).resolves.toBeNull();
    fila(new Error("Load failed"));
    await expect(mod.buscarUsuarioAtual()).resolves.toBeNull();
  });

  test("renovarToken: sucesso gira os tokens e é single-flight", async () => {
    const mod = moduloNovo({ token: "velho", refresh: "refresh-1" });
    let liberar;
    handlerFetch = () => new Promise(r => {
      liberar = () => r(resposta({ access_token: jwt("gestor@time.com"), refresh_token: "refresh-2" }));
    });
    const p1 = mod.renovarToken();
    const p2 = mod.renovarToken();
    expect(p1).toBe(p2);
    liberar();
    await expect(p1).resolves.toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("ndc_token")).toBe(jwt("gestor@time.com"));
    expect(sessionStorage.getItem("ndc_refresh")).toBe("refresh-2");
    expect(mod.emailUsuarioLogado()).toBe("gestor@time.com");
  });

  test("renovarToken: sem access_token ou com rede fora devolve false", async () => {
    const mod = moduloNovo({ token: "velho", refresh: "refresh-1" });
    fila(resposta({ error: "invalid_grant" }, { ok: false, status: 400 }));
    await expect(mod.renovarToken()).resolves.toBe(false);
    fila(new Error("Load failed"));
    await expect(mod.renovarToken()).resolves.toBe(false);
    // sucesso sem refresh novo mantém o refresh atual
    fila(resposta({ access_token: jwt("gestor@time.com") }));
    await expect(mod.renovarToken()).resolves.toBe(true);
    expect(sessionStorage.getItem("ndc_refresh")).toBe("refresh-1");
  });

  test("sb 401 renova e repete uma vez; sem renovar, encerra a sessão", async () => {
    const mod = moduloNovo({ token: jwt("gestor@time.com"), refresh: "refresh-1" });
    fila(
      resposta("expirou", { ok: false, status: 401 }),
      resposta({ access_token: jwt("gestor@time.com"), refresh_token: "refresh-2" }),
      resposta([{ id: 1 }]),
    );
    await expect(mod.sb("time?limit=1")).resolves.toEqual([{ id: 1 }]);
    expect(urlsChamadas()[1]).toContain("grant_type=refresh_token");

    const eventos = [];
    const ouvinte = () => eventos.push("expirou");
    window.addEventListener("ndc-sessao-expirada", ouvinte);
    fila(
      resposta("expirou", { ok: false, status: 401 }),
      resposta({ error: "invalid_grant" }, { ok: false, status: 400 }),
    );
    await expect(mod.sb("time?limit=1")).rejects.toThrow(/sessão expirou/i);
    window.removeEventListener("ndc-sessao-expirada", ouvinte);
    expect(eventos).toEqual(["expirou"]);
    expect(mod.obterSessionToken()).toBeNull();
    expect(sessionStorage.getItem("ndc_token")).toBeNull();
  });

  test("encerrarSessao limpa storage e avisa; revogar é best-effort com teto", async () => {
    const mod = moduloNovo({ token: jwt("gestor@time.com"), refresh: "refresh-1" });
    sessionStorage.setItem("ndc_id_time", "7");
    fila(resposta({}));
    await mod.revogarSessaoAtual();
    expect(urlsChamadas()[0]).toContain("/auth/v1/logout?scope=local");

    fila(new Error("Load failed"));
    await expect(mod.revogarSessaoAtual()).resolves.toBeUndefined();

    jest.useFakeTimers();
    handlerFetch = () => new Promise(() => {}); // nunca responde
    const p = mod.revogarSessaoAtual();
    jest.advanceTimersByTime(2000);
    await expect(p).resolves.toBeUndefined();
    jest.useRealTimers();

    mod.encerrarSessao();
    expect(sessionStorage.getItem("ndc_refresh")).toBeNull();
    expect(sessionStorage.getItem("ndc_id_time")).toBeNull();
  });
});

describe("demo somente leitura", () => {
  test("escrita bloqueada, leitura e RPC de leitura livres, upload barrado", async () => {
    const mod = moduloNovo({ token: jwt(DEMO_EMAIL) });
    expect(mod.ehDemoLogado()).toBe(true);
    expect(mod.escritaBloqueadaDemo("jogador", "POST")).toBe(true);
    expect(mod.escritaBloqueadaDemo("jogador?id=eq.1", "patch")).toBe(true);
    expect(mod.escritaBloqueadaDemo("jogador", "GET")).toBe(false);
    expect(mod.escritaBloqueadaDemo("jogador")).toBe(false);
    expect(mod.escritaBloqueadaDemo("rpc/time_admin", "POST")).toBe(false);
    expect(mod.escritaBloqueadaDemo("rpc/time_admin?x=1", "POST")).toBe(false);
    expect(mod.escritaBloqueadaDemo("rpc/outra", "POST")).toBe(true);
    await expect(mod.sb("jogador", { method: "POST", body: "{}" }))
      .rejects.toThrow(/demonstração/i);
    expect(global.fetch).not.toHaveBeenCalled();
    fila(resposta({ id_time: 1 }));
    await expect(mod.sb("rpc/time_admin", { method: "POST", body: "{}" }))
      .resolves.toEqual({ id_time: 1 });
    mod.setIdTimeAtivoGlobal(7);
    await expect(mod.uploadImagem("escudos", { name: "a.png", type: "image/png" }, "escudo"))
      .rejects.toThrow(/demonstração/i);
    // carimbo de atividade não dispara na demo
    global.fetch.mockClear();
    mod._carimbarAtividade();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

// ── api e regras com banco mockado ───────────────────────────────
describe("api: escrita sem linha, carimbo e RPCs", () => {
  test("patch/delete sem linha atingida é erro, salvo permitirZero", async () => {
    fila(resposta([{ id: 1 }]));
    await expect(api.patch("jogador?id_jogador=eq.1", { nome: "Ze" })).resolves.toEqual([{ id: 1 }]);
    expect(global.fetch.mock.calls[0][1].method).toBe("PATCH");
    fila(resposta([]));
    await expect(api.patch("jogador?id_jogador=eq.99", { nome: "Ze" })).rejects.toThrow(/nada foi alterado/i);
    fila(resposta([]));
    await expect(api.delete("jogador?id_jogador=eq.99", { permitirZero: true })).resolves.toEqual([]);
    fila(resposta([{ id: 2 }]));
    await expect(api.delete("jogador?id_jogador=eq.2")).resolves.toEqual([{ id: 2 }]);
    fila(resposta([]));
    await expect(_escrita("jogador", { method: "PATCH", body: "{}" }, true)).resolves.toEqual([]);
  });

  test("post carimba atividade do time ativo, menos o próprio carimbo", async () => {
    setIdTimeAtivoGlobal(7);
    handlerFetch = async () => resposta([{ id: 1 }]);
    await api.post("jogador", { nome: "Ze" });
    await flush();
    expect(urlsChamadas().some(u => u.includes("rpc/marcar_atividade_time"))).toBe(true);
    const carimbo = global.fetch.mock.calls.find(c => String(c[0]).includes("marcar_atividade"));
    expect(JSON.parse(carimbo[1].body)).toEqual({ p_id_time: 7 });

    global.fetch.mockClear();
    await api.post("rpc/marcar_atividade_time", { p_id_time: 7 });
    expect(urlsChamadas()).toHaveLength(1);

    // sem time ativo, _carimbarAtividade é no-op
    setIdTimeAtivoGlobal(null);
    global.fetch.mockClear();
    _carimbarAtividade();
    expect(global.fetch).not.toHaveBeenCalled();
    setIdTimeAtivoGlobal("abc"); // NaN vira null no Number? id truthy: Number("abc")=NaN
    setIdTimeAtivoGlobal(0);
    _carimbarAtividade();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("falha do carimbo não derruba a escrita principal", async () => {
    setIdTimeAtivoGlobal(7);
    handlerFetch = async (url) => {
      if (url.includes("marcar_atividade")) throw new Error("Load failed");
      return resposta([{ id: 1 }]);
    };
    await expect(api.post("jogador", { nome: "Ze" })).resolves.toEqual([{ id: 1 }]);
    await flush();
  });

  test("getAll com lote não-array e rpcTransacional/timeAdmin/temporadasAdmin", async () => {
    fila(resposta({ total: 1 }));
    await expect(api.getAll("jogador?select=id")).resolves.toEqual({ total: 1 });
    global.fetch.mockClear();
    fila(resposta({ ok: true, id: 5 }));
    await expect(rpcTransacional("importar_jogadores", { p: 1 })).resolves.toEqual({ ok: true, id: 5 });
    expect(urlsChamadas()[0]).toContain("rpc/importar_jogadores");
    fila(resposta({ ok: false }));
    await expect(rpcTransacional("importar_jogadores", {})).rejects.toThrow(/nada foi alterado/i);
    fila(resposta(null));
    await expect(rpcTransacional("importar_jogadores", {})).rejects.toThrow();
    fila(resposta({ id_time: 7, nome: "Time" }));
    await expect(timeAdmin(7)).resolves.toEqual([{ id_time: 7, nome: "Time" }]);
    fila(resposta(null));
    await expect(timeAdmin(7)).resolves.toEqual([]);
    fila(resposta([{ id_temporada: 1 }]));
    await expect(temporadasAdmin(7)).resolves.toEqual([{ id_temporada: 1 }]);
  });
});

describe("obterTipoMovimentoSistema e sincronizarMovimentoUnico", () => {
  test("acha por código; sem código acha por nome", async () => {
    fila(resposta([{ id_tipo_movimento: 11 }]));
    await expect(obterTipoMovimentoSistema(7, "mensalidade", "Mensalidade")).resolves.toBe(11);
    expect(urlsChamadas()[0]).toContain("codigo=eq.mensalidade");

    global.fetch.mockClear();
    fila(resposta([]), resposta([{ id_tipo_movimento: 12 }]));
    await expect(obterTipoMovimentoSistema(7, "mensalidade", "Mensalidade")).resolves.toBe(12);
    expect(urlsChamadas()[1]).toContain("descricao=eq.Mensalidade");

    // coluna codigo ainda não existe: erro cai para o nome
    fila(resposta("coluna não existe", { ok: false, status: 400 }),
         resposta([{ id_tipo_movimento: 13 }]));
    await expect(obterTipoMovimentoSistema(7, "mensalidade", "Mensalidade")).resolves.toBe(13);
  });

  test("cria quando não existe (array ou objeto) e relê em conflito", async () => {
    fila(resposta([]), resposta([]), resposta([{ id_tipo_movimento: 21 }]));
    await expect(obterTipoMovimentoSistema(7, "rifa", "Rifa")).resolves.toBe(21);
    const criacao = global.fetch.mock.calls[2];
    expect(criacao[1].method).toBe("POST");
    expect(JSON.parse(criacao[1].body)).toMatchObject({ descricao: "Rifa", codigo: "rifa", id_time: 7 });

    fila(resposta([]), new Error("Load failed"), resposta({ id_tipo_movimento: 22 }));
    await expect(obterTipoMovimentoSistema(7, "rifa", "Rifa")).resolves.toBe(22);

    // outra aba criou: POST conflita, relê por código
    fila(resposta([]), resposta([]),
         resposta(JSON.stringify({ code: "23505" }), { ok: false, status: 409 }),
         resposta([{ id_tipo_movimento: 23 }]));
    await expect(obterTipoMovimentoSistema(7, "rifa", "Rifa")).resolves.toBe(23);

    // tudo falha: null sem bloquear a receita
    fila(resposta([]), resposta([]), new Error("Load failed"), new Error("Load failed"));
    await expect(obterTipoMovimentoSistema(7, "rifa", "Rifa")).resolves.toBeNull();

    // criação sem id devolve null
    fila(resposta([]), resposta([]), resposta([]));
    await expect(obterTipoMovimentoSistema(7, "rifa", "Rifa")).resolves.toBeNull();
  });

  test("sincronizarMovimentoUnico: existente atualiza, novo cria", async () => {
    fila(resposta([{ id_movimento: 5 }, { id_movimento: 6 }]), resposta([{ id_movimento: 5 }]));
    await sincronizarMovimentoUnico("id_mensalidade", 9, { valor: 50 });
    expect(urlsChamadas()[1]).toContain("id_movimento=eq.5"); // só o mais antigo
    expect(global.fetch.mock.calls[1][1].method).toBe("PATCH");

    global.fetch.mockClear();
    fila(resposta([]), resposta([{ id_movimento: 7 }]));
    await sincronizarMovimentoUnico("id_mensalidade", 9, { valor: 50 });
    expect(global.fetch.mock.calls[1][1].method).toBe("POST");
  });

  test("sincronizarMovimentoUnico: duplicado vira update; outro erro propaga", async () => {
    fila(resposta([]),
         resposta(JSON.stringify({ code: "23505", message: "duplicate key uniq_mov" }), { ok: false, status: 409 }),
         resposta([{ id_movimento: 8 }]),
         resposta([{ id_movimento: 8 }]));
    await sincronizarMovimentoUnico("id_mensalidade", 9, { valor: 50 });
    expect(global.fetch.mock.calls[3][1].method).toBe("PATCH");

    // duplicado mas reler não acha: propaga o erro original
    fila(resposta([]),
         resposta(JSON.stringify({ code: "23505", message: "duplicate key" }), { ok: false, status: 409 }),
         resposta([]));
    await expect(sincronizarMovimentoUnico("id_mensalidade", 9, { valor: 50 })).rejects.toThrow();

    fila(resposta([]), resposta("boom", { ok: false, status: 500 }));
    await expect(sincronizarMovimentoUnico("id_mensalidade", 9, { valor: 50 })).rejects.toThrow();
  });
});

describe("titulares, camisa, jogador 0 e mesma data", () => {
  test("resolverLimiteTitulares: pronto, do time, da modalidade, sem nada, rede fora", async () => {
    await expect(resolverLimiteTitulares(7, 11)).resolves.toBe(11);
    await expect(resolverLimiteTitulares(null, null)).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();

    fila(resposta([{ numero_titulares: 7, id_tipo_time: 1, id_subtipo: null }]));
    await expect(resolverLimiteTitulares(7, null)).resolves.toBe(7);

    global.fetch.mockClear();
    fila(resposta([{ numero_titulares: null, id_tipo_time: 1, id_subtipo: 2 }]),
         resposta([{ numero_titulares: 5 }]));
    await expect(resolverLimiteTitulares(7, 0)).resolves.toBe(5);
    expect(urlsChamadas()[1]).toContain("id_tipo_time=eq.2"); // subtipo manda

    fila(resposta([{ numero_titulares: null, id_tipo_time: null, id_subtipo: null }]));
    await expect(resolverLimiteTitulares(7, null)).resolves.toBeNull();

    fila(resposta([]));
    await expect(resolverLimiteTitulares(7, null)).resolves.toBeNull();

    fila(new Error("Load failed"));
    await expect(resolverLimiteTitulares(7, null)).resolves.toBeNull();
  });

  test("contarTitularesBanco exclui a própria participação", async () => {
    fila(resposta([{ id_participacao: 1 }, { id_participacao: 2 }, { id_participacao: 3 }]));
    await expect(contarTitularesBanco(10, 2)).resolves.toBe(2);
    expect(urlsChamadas()[0]).toContain("titular=eq.S");
    fila(resposta(null));
    await expect(contarTitularesBanco(10, null)).resolves.toBe(0);
  });

  test("camisaEmUsoBanco: vazia não bloqueia, 07 = 7, excluir a si mesmo", async () => {
    await expect(camisaEmUsoBanco(10, "", null)).resolves.toBeNull();
    await expect(camisaEmUsoBanco(null, 7, null)).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    const linhas = [
      { id_participacao: 1, camisa: "07", jogador: { nome: "Ze" } },
      { id_participacao: 2, camisa: 10, jogador: { nome: "Beto" } },
    ];
    fila(resposta(linhas));
    await expect(camisaEmUsoBanco(10, 7, null)).resolves.toMatchObject({ id_participacao: 1 });
    fila(resposta(linhas));
    await expect(camisaEmUsoBanco(10, " 7 ", 1)).resolves.toBeNull();
    fila(resposta(null));
    await expect(camisaEmUsoBanco(10, 7, null)).resolves.toBeNull();
  });

  test("garantirParticipacaoJogadorZero: existente, criada e colisões", async () => {
    await expect(garantirParticipacaoJogadorZero(null)).rejects.toThrow();
    fila(resposta([{ id_participacao: 1, id_jogador: 0 }]));
    await expect(garantirParticipacaoJogadorZero(10)).resolves.toMatchObject({ id_participacao: 1 });

    global.fetch.mockClear();
    fila(resposta([]), resposta([{ id_participacao: 2, id_jogador: 0 }]));
    await expect(garantirParticipacaoJogadorZero(10)).resolves.toMatchObject({ id_participacao: 2 });
    expect(JSON.parse(global.fetch.mock.calls[1][1].body))
      .toEqual({ id_partida: 10, id_jogador: 0, titular: "N" });

    fila(resposta([]), resposta({ id_participacao: 3, id_jogador: 0 }));
    await expect(garantirParticipacaoJogadorZero(10)).resolves.toMatchObject({ id_participacao: 3 });

    // POST colide com o trigger: relê e devolve a existente
    fila(resposta([]), resposta("duplicate", { ok: false, status: 409 }),
         resposta([{ id_participacao: 4, id_jogador: 0 }]));
    await expect(garantirParticipacaoJogadorZero(10)).resolves.toMatchObject({ id_participacao: 4 });

    // POST falha de verdade e reler não acha: propaga
    fila(resposta([]), resposta("boom", { ok: false, status: 500 }), resposta([]));
    await expect(garantirParticipacaoJogadorZero(10)).rejects.toThrow();

    // POST sem linha, reler acha
    fila(resposta([]), resposta([]), resposta([{ id_participacao: 5, id_jogador: 0 }]));
    await expect(garantirParticipacaoJogadorZero(10)).resolves.toMatchObject({ id_participacao: 5 });

    // POST sem linha e reler não acha: erro próprio
    fila(resposta([]), resposta([]), resposta([]));
    await expect(garantirParticipacaoJogadorZero(10)).rejects.toThrow();
  });

  test("partidaMesmaDataDoTime: ocupante, exclusões, cancelada e sem vínculo", async () => {
    await expect(partidaMesmaDataDoTime({ idTime: 7, dataDia: null })).resolves.toBeNull();
    await expect(partidaMesmaDataDoTime({ dataDia: "2026-12-20" })).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();

    fila(resposta([{ id_temporada: 1 }]), resposta([
      { id_partida: 100, cancelada: "S", id_temporada: 1 },
      { id_partida: 101, cancelada: "N", id_temporada: 1 },
    ]));
    await expect(partidaMesmaDataDoTime({ idTime: 7, dataDia: "2026-12-20" }))
      .resolves.toMatchObject({ id_partida: 101 });
    expect(urlsChamadas()[1]).toContain("data=gte.2026-12-20T00:00:00");

    // excluindo a ocupante (edição da própria partida): livre
    fila(resposta([{ id_temporada: 1 }]),
         resposta([{ id_partida: 101, cancelada: null, id_temporada: 1 }]));
    await expect(partidaMesmaDataDoTime({ idTime: 7, dataDia: "2026-12-20", excluirIds: [101] }))
      .resolves.toBeNull();

    // resolve o time pela temporada
    global.fetch.mockClear();
    fila(resposta([{ id_time: 7 }]), resposta([{ id_temporada: 1 }]), resposta([]));
    await expect(partidaMesmaDataDoTime({ idTemporada: 1, dataDia: "2026-12-20" })).resolves.toBeNull();
    expect(urlsChamadas()[0]).toContain("temporada?id_temporada=eq.1");

    // temporada sem time / time sem temporadas
    fila(resposta([]));
    await expect(partidaMesmaDataDoTime({ idTemporada: 99, dataDia: "2026-12-20" })).resolves.toBeNull();
    fila(resposta([]));
    await expect(partidaMesmaDataDoTime({ idTime: 7, dataDia: "2026-12-20" })).resolves.toBeNull();
  });

  test("carregarTodasCidades pagina e respeita o teto de segurança", async () => {
    const lote = (n) => Array.from({ length: n }, (_, i) => ({ id_cidade: i, nome: `C${i}`, estado: "RS" }));
    fila(resposta(lote(1000)), resposta(lote(2)));
    await expect(carregarTodasCidades()).resolves.toHaveLength(1002);
    expect(urlsChamadas()[1]).toContain("offset=1000");

    fila(resposta([]));
    await expect(carregarTodasCidades()).resolves.toEqual([]);

    global.fetch.mockClear();
    handlerFetch = async () => resposta(lote(1000));
    await expect(carregarTodasCidades()).resolves.toHaveLength(8000);
    expect(global.fetch).toHaveBeenCalledTimes(8);
  });
});

// ── Upload e planilha ────────────────────────────────────────────
describe("uploadImagem", () => {
  test("sem time ativo barra; sucesso monta caminho prefixado e sanitizado", async () => {
    const file = new File(["x"], "Foto Final.PNG", { type: "image/png" });
    await expect(uploadImagem("escudos", file, "escudo")).rejects.toThrow(/upload/i);
    expect(global.fetch).not.toHaveBeenCalled();

    setIdTimeAtivoGlobal(7);
    fila(resposta({ Key: "ok" }));
    const url = await uploadImagem("escudos", file, "escudo do time!");
    expect(urlsChamadas()[0]).toMatch(/\/storage\/v1\/object\/escudos\/7\/escudo_do_time__[0-9a-f]{32}\.png$/);
    expect(global.fetch.mock.calls[0][1].headers["x-upsert"]).toBe("true");
    expect(url).toMatch(/\/storage\/v1\/object\/public\/escudos\/7\/escudo_do_time__[0-9a-f]{32}\.png\?t=/);
  });

  test("nome gerado quando não informado; erro do storage vira mensagem", async () => {
    setIdTimeAtivoGlobal(7);
    fila(resposta({}));
    const url = await uploadImagem("fotos", new File(["x"], "a.webp", { type: "image/webp" }));
    expect(url).toMatch(/\/fotos\/7\/imagem_[0-9a-f]{32}\.webp\?t=/);
    fila(resposta("negado", { ok: false, status: 403 }));
    await expect(uploadImagem("fotos", new File(["x"], "a.webp", { type: "image/webp" }), "x"))
      .rejects.toThrow(/upload/i);
  });
});

function arquivoPlanilha(linhas, nome = "importar.xlsx") {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  XLSX.utils.book_append_sheet(wb, ws, "Dados");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new File([buf], nome, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

describe("planilha: carregarXLSX, exportarExcel e lerExcel reais", () => {
  test("carregarXLSX devolve a biblioteca e reaproveita a promessa", async () => {
    const lib = await carregarXLSX();
    expect(lib.utils.aoa_to_sheet).toBeInstanceOf(Function);
    await expect(carregarXLSX()).resolves.toBe(lib);
  });

  test("exportarExcel gera arquivo relível com instruções e referência", async () => {
    // No Node o XLSX.writeFile grava em disco (no navegador baixa):
    // exporta numa pasta temporária e relê o arquivo gerado.
    const fs = require("fs");
    const os = require("os");
    const path = require("path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ndc-planilha-"));
    const cwdOriginal = process.cwd();
    process.chdir(dir);
    try {
      await exportarExcel(
        [
          { nome: "Ze", gols: 3, obs: "=2+2" },
          { nome: null, gols: 0, obs: "ok" },
        ],
        [
          { key: "nome", label: "nome", width: 30, descricao: "Nome do jogador" },
          { key: "gols", label: "gols", format: (v) => String(v) },
          { key: "obs", label: "obs" },
        ],
        "jogadores",
        ["Preencha uma linha por jogador."],
        { nome: "Cidades", colunas: ["cidade", "uf"], dados: [["Porto Alegre", "RS"]], larguras: [25, 6] },
      );
      await exportarExcel([{ nome: "Beto" }], [{ key: "nome", label: "nome" }], "simples",
        null, { colunas: ["cidade"], dados: [["Canoas"]] });
      await exportarExcel([], [{ key: "nome", label: "nome" }], "vazio", null,
        { colunas: ["cidade"], dados: [] });
      expect(fs.readdirSync(dir).sort()).toEqual(["jogadores.xlsx", "simples.xlsx", "vazio.xlsx"]);
      const wb = XLSX.read(fs.readFileSync(path.join(dir, "jogadores.xlsx")), { type: "buffer" });
      expect(wb.SheetNames).toHaveLength(3);
      const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
      expect(linhas[0]).toEqual({ nome: "Ze", gols: "3", obs: "'=2+2" }); // fórmula neutralizada
      expect(linhas[1].nome).toBe("");
      const instrucoes = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[1]], { header: 1 });
      expect(JSON.stringify(instrucoes)).toContain("Preencha uma linha por jogador.");
      expect(JSON.stringify(instrucoes)).toContain("nome: Nome do jogador");
      const cidades = XLSX.utils.sheet_to_json(wb.Sheets.Cidades, { defval: "", raw: false });
      expect(cidades).toEqual([{ cidade: "Porto Alegre", uf: "RS" }]);
      const wbSimples = XLSX.read(fs.readFileSync(path.join(dir, "simples.xlsx")), { type: "buffer" });
      expect(wbSimples.SheetNames).toHaveLength(2); // dados + referência sem nome/larguras
    } finally {
      process.chdir(cwdOriginal);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test("lerExcel: linhas úteis, id espalhado e linha vazia fora", async () => {
    const arquivo = arquivoPlanilha([
      ["id", "nome", "gols"],
      ["5", "Ze", "3"],
      ["", "", ""],
      ["", "Beto", "1"],
    ]);
    const linhas = await lerExcel(arquivo);
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toMatchObject({ nome: "Ze", id_jogador: "5", id_partida: "5", id_evento: "5" });
    expect(linhas[1].nome).toBe("Beto");
    expect(linhas[1].id_jogador).toBeUndefined();
  });

  test("lerExcel: vazio, cabeçalho estranho, gigante, linhas e colunas demais", async () => {
    await expect(lerExcel(arquivoPlanilha([["nome"]]))).rejects.toThrow(/vazio/i);
    await expect(lerExcel(arquivoPlanilha([["xyz", "abc"], ["1", "2"]])))
      .rejects.toThrow(/não reconhecido|formato/i);
    await expect(lerExcel({ size: 6 * 1024 * 1024 })).rejects.toThrow(/5 MB/i);
    const muitas = [["nome"], ...Array.from({ length: 1001 }, (_, i) => [`J${i}`])];
    await expect(lerExcel(arquivoPlanilha(muitas))).rejects.toThrow(/1\.000 linhas/i);
    const largas = [["nome", ...Array.from({ length: 50 }, (_, i) => `c${i}`)],
                    ["Ze", ...Array.from({ length: 50 }, () => "x")]];
    await expect(lerExcel(arquivoPlanilha(largas))).rejects.toThrow(/colunas/i);
  });

  test("lerExcel: arquivo corrompido e erro de leitura", async () => {
    const corrompido = new File(["isto não é planilha"], "x.xlsx");
    await expect(lerExcel(corrompido)).rejects.toThrow();
    const FileReaderOriginal = global.FileReader;
    global.FileReader = class {
      readAsArrayBuffer() { queueMicrotask(() => this.onerror && this.onerror()); }
    };
    try {
      await expect(lerExcel(arquivoPlanilha([["nome"], ["Ze"]]))).rejects.toThrow(/ler/i);
    } finally {
      global.FileReader = FileReaderOriginal;
    }
  });
});

// ── Componentes-base ─────────────────────────────────────────────
describe("átomos: f, Card, EstadoVazio, Btn, Input, Select, Spinner, Toast, Badge", () => {
  test("f cria elemento com estilo base + extra; Card aplica classe e estilo", () => {
    const Div = f("div", { color: "red", padding: 4 });
    const { container, desmontar } = montar(
      <><Div style={{ padding: 8 }} title="oi">texto</Div>
        <Card className="minha" style={{ padding: 12 }}>conteúdo</Card></>);
    const div = container.querySelector('div[title="oi"]');
    expect(div.textContent).toBe("texto");
    expect(div.style.color).toBe("red");
    expect(div.style.padding).toBe("8px");
    const card = container.querySelector(".minha");
    expect(card.textContent).toBe("conteúdo");
    expect(card.style.padding).toBe("12px");
    desmontar();
  });

  test("EstadoVazio sem ação não mostra botão; Btn variantes e sem onClick", async () => {
    const { container, desmontar } = montar(
      <>
        <EstadoVazio icone="📭" titulo="Nada aqui" texto="Volte depois." />
        <Btn variant="danger">Apagar</Btn>
        <Btn variant="secondary">Voltar</Btn>
        <Btn>Sem ação</Btn>
      </>);
    expect(container.textContent).toContain("Nada aqui");
    const [apagar, voltar, semAcao] = botoes(container);
    expect(apagar.style.background).not.toBe(voltar.style.background);
    await clicar(semAcao); // sem onClick: não quebra
    desmontar();
  });

  test("Input data/hora ganha lang e aria-label; número e maxLength próprio", () => {
    const { container, desmontar } = montar(
      <>
        <Input label="Data do jogo" type="date" />
        <Input type="time" />
        <Input label="Camisa" type="number" maxLength={2} />
        <Input placeholder="busca" type="search" />
      </>);
    const [data, hora, camisa, busca] = container.querySelectorAll("input");
    expect(data.lang).toBeTruthy();
    expect(data.getAttribute("aria-label")).toContain("Data do jogo");
    expect(hora.getAttribute("aria-label")).toBeTruthy();
    expect(camisa.maxLength).toBe(2);
    expect(busca.maxLength).toBe(500);
    desmontar();
  });

  test("Select com label, erro e sem label", () => {
    const { container, desmontar } = montar(
      <>
        <Select label="Posição" error="Escolha uma">
          <option value="">—</option><option value="1">Goleiro</option>
        </Select>
        <Select aria-label="Temporada"><option value="1">2026</option></Select>
      </>);
    const [posicao, temporada] = container.querySelectorAll("select");
    const label = container.querySelector("label");
    expect(label.htmlFor).toBe(posicao.id);
    expect(posicao.getAttribute("aria-invalid")).toBe("true");
    expect(container.querySelector('[role="alert"]').textContent).toBe("Escolha uma");
    expect(temporada.getAttribute("aria-invalid")).toBeNull();
    desmontar();
  });

  test("Spinner anuncia carregando; Toast sucesso, erro, fechar e vazio", async () => {
    const onClose = jest.fn();
    const { container, rerender, desmontar } = montar(
      <><Spinner /><Toast msg="Salvo!" type="success" onClose={onClose} /></>);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(container.textContent).toContain("Salvo!");
    await clicar(container.querySelector("button"));
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Toast msg="Deu ruim" type="error" />);
    expect(container.querySelector('[role="alert"]').textContent).toContain("Deu ruim");
    expect(container.querySelector("button")).toBeNull();
    rerender(<Toast msg="" type="success" />);
    expect(container.textContent).toBe("");
    desmontar();
  });

  test("Badge, BadgeP e BadgeA mostram o rótulo na cor", () => {
    const { container, desmontar } = montar(
      <><Badge label="Vitória" cor={C.win} /><BadgeP label="Empate" cor={C.draw} />
        <BadgeA label="Derrota" cor={C.loss} /></>);
    expect(container.textContent).toContain("Vitória");
    expect(container.textContent).toContain("Empate");
    expect(container.textContent).toContain("Derrota");
    desmontar();
  });
});

describe("useToast e useConfirm", () => {
  test("useToast mostra, fecha no botão, expira e substitui a mensagem", async () => {
    jest.useFakeTimers();
    let apiToast;
    function Sonda() {
      apiToast = useToast();
      return apiToast.toast
        ? <Toast msg={apiToast.toast.msg} type={apiToast.toast.type} onClose={apiToast.close} />
        : <div>sem toast</div>;
    }
    const { container, desmontar } = montar(<Sonda />);
    act(() => { apiToast.show("Primeiro"); });
    expect(container.textContent).toContain("Primeiro");
    act(() => { apiToast.show("Erro longo", "error"); });
    expect(container.textContent).toContain("Erro longo");
    await clicar(container.querySelector("button"));
    expect(container.textContent).toBe("sem toast");
    act(() => { apiToast.show("Vai expirar"); });
    act(() => { jest.advanceTimersByTime(20000); });
    expect(container.textContent).toBe("sem toast");
    desmontar();
  });

  test("useConfirm: cancelar, perigoso com texto próprio e fechar no X", async () => {
    let apiConfirm;
    function Sonda() {
      apiConfirm = useConfirm();
      return <div>{apiConfirm.dialogo}</div>;
    }
    const { container, desmontar } = montar(<Sonda />);
    let p;
    act(() => { p = apiConfirm.confirmar("Remover o jogador?", { titulo: "Remover", perigoso: true, textoOk: "Remover" }); });
    expect(container.textContent).toContain("Remover o jogador?");
    await clicar(botaoPorTexto(container, /cancelar/i));
    await expect(p).resolves.toBe(false);

    act(() => { p = apiConfirm.confirmar("Tem certeza?"); });
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    await expect(p).resolves.toBe(false);
    desmontar();
  });

  test("useConfirm desmontado resolve false (sem promessa pendurada)", async () => {
    let apiConfirm;
    function Sonda() {
      apiConfirm = useConfirm();
      return <div>{apiConfirm.dialogo}</div>;
    }
    const { desmontar } = montar(<Sonda />);
    let p;
    act(() => { p = apiConfirm.confirmar("E agora?"); });
    desmontar();
    await expect(p).resolves.toBe(false);
  });
});

describe("Modal: overlay, tamanhos e guarda de campos", () => {
  test("clique no fundo fecha; clique dentro não; tamanhos", async () => {
    const onClose = jest.fn();
    const { container, rerender, desmontar } = montar(
      <Modal title="Editar" onClose={onClose} size="lg"><div>corpo</div></Modal>);
    const overlay = container.querySelector(".ndc-modal-overlay");
    await clicar(container.querySelector('[role="dialog"]'));
    expect(onClose).not.toHaveBeenCalled();
    act(() => { overlay.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<Modal title="Pequeno" onClose={onClose} size="sm"><div>x</div></Modal>);
    expect(container.textContent).toContain("Pequeno");
    rerender(<Modal title="Estranho" onClose={onClose} size="xxl"><div>x</div></Modal>);
    expect(container.textContent).toContain("Estranho");
    desmontar();
  });

  test("busca e campo sem-guarda não seguram o fechar; checkbox segura", async () => {
    const onClose = jest.fn();
    const { container, rerender, desmontar } = montar(
      <Modal title="Filtrar" onClose={onClose}>
        <Input label="Busca" type="search" defaultValue="" />
        <input data-sem-guarda="1" defaultValue="a" aria-label="livre" />
      </Modal>);
    const [busca, livre] = container.querySelectorAll("input");
    act(() => { busca.focus(); });
    digitar(busca, "ze");
    digitar(livre, "b");
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).toHaveBeenCalledTimes(1);

    onClose.mockClear();
    rerender(
      <Modal title="Opções" onClose={onClose}>
        <label><input type="checkbox" /> Público</label>
      </Modal>);
    const caixa = container.querySelector('input[type="checkbox"]');
    act(() => { caixa.focus(); });
    await clicar(caixa);
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain("descarta as alterações");
    desmontar();
  });

  test("fechar sem mexer em nada fecha direto", async () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <Modal title="Editar" onClose={onClose}><Input label="Nome" defaultValue="Ze" /></Modal>);
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });
});

describe("MenuAcoes", () => {
  test("sem ações não renderiza; abre, escolhe, fecha fora e no Escape", async () => {
    const vazio = montar(<MenuAcoes acoes={[null, false]} />);
    expect(vazio.container.textContent).toBe("");
    vazio.desmontar();

    const editar = jest.fn();
    const apagar = jest.fn();
    const { container, desmontar } = montar(
      <MenuAcoes acoes={[
        { label: "Editar", onClick: editar },
        null,
        { label: "Apagar", onClick: apagar, perigoso: true },
      ]} />);
    const gatilho = container.querySelector("button");
    expect(gatilho.getAttribute("aria-expanded")).toBe("false");
    await clicar(gatilho);
    expect(gatilho.getAttribute("aria-expanded")).toBe("true");
    const itens = container.querySelectorAll('[role="menuitem"]');
    expect(itens).toHaveLength(2);
    await clicar(itens[0]);
    expect(editar).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="menu"]')).toBeNull();

    await clicar(gatilho);
    act(() => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(container.querySelector('[role="menu"]')).toBeNull();

    await clicar(gatilho);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(container.querySelector('[role="menu"]')).toBeNull();

    await clicar(gatilho);
    await clicar(gatilho); // alterna e fecha
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(apagar).not.toHaveBeenCalled();
    desmontar();
  });
});

describe("useQuery/AvisoErroLeitura: refreshing e tentar de novo global", () => {
  test("refreshing durante reload com dado; banner chama as leituras falhadas", async () => {
    let chamadas = 0;
    let liberarReload;
    const fetcher = jest.fn(() => {
      chamadas += 1;
      if (chamadas === 1) return Promise.resolve([{ n: 1 }]);
      if (chamadas === 2) return Promise.reject(new Error("sem rede"));
      return new Promise(r => { liberarReload = () => r([{ n: 3 }]); });
    });
    let atual;
    function Sonda() {
      atual = useQuery(fetcher, []);
      return <div>{atual.refreshing ? "atualizando" : atual.error ? `erro:${atual.error}` : `ok:${JSON.stringify(atual.data)}`}</div>;
    }
    const { container, desmontar } = montar(<><AvisoErroLeitura /><Sonda /></>);
    await flush();
    expect(container.textContent).toContain('ok:[{"n":1}]');
    await act(async () => { await atual.reload(); });
    expect(container.textContent).toContain("erro:sem rede");
    const banner = container.querySelector('[role="alert"]');
    expect(banner).not.toBeNull();
    // tentar de novo pelo banner dispara a leitura registrada
    await clicar(botaoPorTexto(container, /tentar/i));
    expect(chamadas).toBe(3);
    expect(container.textContent).toContain("atualizando");
    await act(async () => { liberarReload(); });
    expect(container.textContent).toContain('ok:[{"n":3}]');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    desmontar();
  });

  test("ErroLeitura sem onRetry só avisa; _avisarLeitura dispara o evento", () => {
    const { container, desmontar } = montar(<ErroLeitura />);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.querySelector("button")).toBeNull();
    desmontar();
    const ouvinte = jest.fn();
    window.addEventListener("ndc-erro-leitura", ouvinte);
    _avisarLeitura();
    window.removeEventListener("ndc-erro-leitura", ouvinte);
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });
});

describe("SeletorTemporada", () => {
  const temporadas = (n) => Array.from({ length: n }, (_, i) => ({
    id_temporada: i + 1, nome: `Temporada ${i + 1}`, publico: i !== 1,
  }));
  test("vazia não renderiza; até 4 vira pílulas clicáveis", async () => {
    const onSelect = jest.fn();
    const { container, rerender, desmontar } = montar(
      <SeletorTemporada temporadas={[]} temporadaSel={null} onSelect={onSelect} />);
    expect(container.textContent).toBe("");
    rerender(<SeletorTemporada temporadas={temporadas(3)}
      temporadaSel={{ id_temporada: 2 }} onSelect={onSelect} />);
    const pilulas = botoes(container);
    expect(pilulas).toHaveLength(3);
    expect(pilulas[1].getAttribute("aria-pressed")).toBe("true"); // v1.126 M1
    expect(pilulas[1].textContent).toContain("🔒"); // não pública
    expect(pilulas[0].textContent).toContain("🌐");
    await clicar(pilulas[2]);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id_temporada: 3 }));
    desmontar();
  });

  test("mais de 4 vira dropdown", () => {
    const onSelect = jest.fn();
    const { container, desmontar } = montar(
      <SeletorTemporada temporadas={temporadas(6)}
        temporadaSel={{ id_temporada: 1 }} onSelect={onSelect} />);
    const select = container.querySelector("select");
    expect(select).not.toBeNull();
    selecionar(select, "5");
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id_temporada: 5 }));
    desmontar();
  });
});

// ── Upload/import/export na tela ─────────────────────────────────
describe("ImageUpload", () => {
  test("sem imagem escolhe pelo botão; formato e tamanho barrados inline", async () => {
    const onUpload = jest.fn();
    const { container, desmontar } = montar(
      <ImageUpload label="Escudo" value="" onUpload={onUpload} bucket="escudos" nomeArquivo="escudo" />);
    expect(container.textContent).toContain("Escudo");
    const input = container.querySelector('input[type="file"]');
    const clickSpy = jest.spyOn(input, "click");
    await clicar(botoes(container)[0]);
    expect(clickSpy).toHaveBeenCalled();

    escolherArquivo(input, new File(["x"], "doc.pdf", { type: "application/pdf" }));
    await flush();
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/imagens JPG/i);
    expect(onUpload).not.toHaveBeenCalled();

    const grande = new File([new Uint8Array(12 * 1024 * 1024 + 1)], "foto.png", { type: "image/png" });
    escolherArquivo(input, grande);
    await flush();
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/muito grande/i);

    escolherArquivo(input, null); // cancelar o seletor não faz nada
    await flush();
    expect(onUpload).not.toHaveBeenCalled();
    desmontar();
  });

  test("sucesso chama onUpload com a URL; remover limpa", async () => {
    setIdTimeAtivoGlobal(7);
    handlerFetch = async () => resposta({});
    const onUpload = jest.fn();
    const { container, rerender, desmontar } = montar(
      <ImageUpload value="" onUpload={onUpload} bucket="escudos" nomeArquivo="escudo" />);
    const input = container.querySelector('input[type="file"]');
    escolherArquivo(input, new File(["x"], "foto.png", { type: "image/png" }));
    await flush();
    expect(onUpload).toHaveBeenCalledWith(expect.stringMatching(/\/escudos\/7\/escudo_[0-9a-f]{32}\.png/));

    rerender(<ImageUpload value="https://exemplo.com/escudo.png" onUpload={onUpload}
      bucket="escudos" nomeArquivo="escudo" />);
    expect(container.querySelector("img")).not.toBeNull();
    await clicar(botaoPorTexto(container, /remover/i));
    expect(onUpload).toHaveBeenLastCalledWith("");
    desmontar();
  });

  test("erro de rede não aparece cru; erro comum mostra a mensagem", async () => {
    setIdTimeAtivoGlobal(7);
    const onUpload = jest.fn();
    const { container, desmontar } = montar(
      <ImageUpload value="" onUpload={onUpload} bucket="escudos" nomeArquivo="escudo" />);
    const input = container.querySelector('input[type="file"]');
    handlerFetch = async () => { throw new Error("Load failed"); };
    escolherArquivo(input, new File(["x"], "foto.png", { type: "image/png" }));
    await flush();
    const alerta = container.querySelector('[role="alert"]');
    expect(alerta).not.toBeNull();
    expect(alerta.textContent).not.toContain("Load failed");
    expect(onUpload).not.toHaveBeenCalled();

    handlerFetch = async () => resposta("negado", { ok: false, status: 403 });
    escolherArquivo(input, new File(["x"], "foto.png", { type: "image/png" }));
    await flush();
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/upload/i);
    desmontar();
  });

  test("somente leitura mostra a imagem sem botões nem input", () => {
    const { container, desmontar } = montar(
      <ImageUpload label="Foto" value="https://exemplo.com/f.png" onUpload={() => {}}
        bucket="fotos" readOnly />);
    expect(container.querySelector("img")).not.toBeNull();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(botoes(container)).toHaveLength(0);
    desmontar();
  });
});

describe("BotoesImportExport", () => {
  test("exportar uma vez só enquanto roda; importar entrega o arquivo", async () => {
    let liberar;
    const onExportar = jest.fn(() => new Promise(r => { liberar = r; }));
    const onImportar = jest.fn();
    const { container, desmontar } = montar(
      <BotoesImportExport onExportar={onExportar} onImportar={onImportar} loadingImport={false} />);
    const [exportar, importar] = botoes(container);
    await clicar(exportar);
    expect(onExportar).toHaveBeenCalledTimes(1);
    expect(exportar.disabled).toBe(false); // v1.131 M7: aria-disabled, foco nao cai
    expect(exportar.getAttribute("aria-disabled")).toBe("true");
    await clicar(exportar);
    expect(onExportar).toHaveBeenCalledTimes(1);
    await act(async () => { liberar(); });
    expect(exportar.getAttribute("aria-disabled")).toBeNull();

    const input = container.querySelector('input[type="file"]');
    const clickSpy = jest.spyOn(input, "click");
    await clicar(importar);
    expect(clickSpy).toHaveBeenCalled();
    const arquivo = arquivoPlanilha([["nome"], ["Ze"]]);
    escolherArquivo(input, arquivo);
    expect(onImportar).toHaveBeenCalledWith(arquivo);
    escolherArquivo(input, null);
    expect(onImportar).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("validando trava exportar/importar; somente leitura esconde importar", async () => {
    const onExportar = jest.fn(async () => {});
    const { container, rerender, desmontar } = montar(
      <BotoesImportExport onExportar={onExportar} onImportar={() => {}} loadingImport />);
    const [exportar, importar] = botoes(container);
    expect(importar.disabled).toBe(false); // v1.131 M7
    expect(importar.getAttribute("aria-disabled")).toBe("true");
    await clicar(exportar);
    expect(onExportar).not.toHaveBeenCalled();

    rerender(<BotoesImportExport onExportar={onExportar} onImportar={() => {}}
      loadingImport={false} readOnly />);
    expect(botoes(container)).toHaveLength(1);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    desmontar();
  });
});

describe("ModalImportacao", () => {
  test("sem resultado ou somente leitura não renderiza", () => {
    const { container, rerender, desmontar } = montar(
      <ModalImportacao resultado={null} onClose={() => {}} onConfirmar={() => {}} />);
    expect(container.textContent).toBe("");
    rerender(<ModalImportacao resultado={{ erros: [], validos: 1 }} readOnly
      onClose={() => {}} onConfirmar={() => {}} />);
    expect(container.textContent).toBe("");
    desmontar();
  });

  test("válido com resumo confirma uma vez só e pode cancelar", async () => {
    let liberar;
    const onConfirmar = jest.fn(() => new Promise(r => { liberar = r; }));
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <ModalImportacao resultado={{ erros: [], validos: 3, resumo: { upd: 1, new: 2 } }}
        onClose={onClose} onConfirmar={onConfirmar} salvando={false} />);
    expect(container.textContent).toContain("3");
    const confirmar = botaoPorTexto(container, /confirmar/i);
    await clicar(confirmar);
    expect(onConfirmar).toHaveBeenCalledTimes(1);
    await clicar(confirmar);
    expect(onConfirmar).toHaveBeenCalledTimes(1);
    // ocupado não fecha
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { liberar(); });
    await clicar(botaoPorTexto(container, /cancelar/i));
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("válido singular com mensagem; salvando trava tudo", async () => {
    const onConfirmar = jest.fn(async () => {});
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <ModalImportacao resultado={{ erros: [], validos: 1, mensagem: "1 jogador pronto" }}
        onClose={onClose} onConfirmar={onConfirmar} salvando />);
    expect(container.textContent).toContain("1 jogador pronto");
    const confirmar = botoes(container).find(b => b.getAttribute("aria-disabled") === "true" && /importando/i.test(b.textContent));
    expect(confirmar).toBeTruthy();
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).not.toHaveBeenCalled();
    expect(onConfirmar).not.toHaveBeenCalled();
    desmontar();
  });

  test("erros listam linha e mensagem, sem confirmar", async () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <ModalImportacao
        resultado={{ erros: [{ linha: 3, mensagem: "nome vazio" }, { linha: 5, mensagem: "camisa repetida" }], validos: 0 }}
        onClose={onClose} onConfirmar={() => {}} salvando={false} />);
    expect(container.textContent).toContain("nome vazio");
    expect(container.textContent).toContain("camisa repetida");
    expect(botaoPorTexto(container, /confirmar/i)).toBeUndefined();
    await clicar(container.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("parcial com válidos oferece tentar de novo; sem válidos, não", async () => {
    const onConfirmar = jest.fn(async () => {});
    const onClose = jest.fn();
    const { container, rerender, desmontar } = montar(
      <ModalImportacao
        resultado={{ erros: [{ linha: 3, mensagem: "falhou" }], validos: 2, _parcial: true }}
        onClose={onClose} onConfirmar={onConfirmar} salvando={false} />);
    await clicar(botaoPorTexto(container, /tentar/i));
    expect(onConfirmar).toHaveBeenCalledTimes(1);
    rerender(
      <ModalImportacao
        resultado={{ erros: [{ linha: 3, mensagem: "falhou" }], validos: 0, _parcial: true }}
        onClose={onClose} onConfirmar={onConfirmar} salvando={false} />);
    expect(botaoPorTexto(container, /tentar/i)).toBeUndefined();
    desmontar();
  });
});

// ── Avaliações, vitrine, troca de senha e Login ──────────────────
describe("BlocoAvaliacoesLogin", () => {
  const dia = 86400000;
  const aval = (id, extra = {}) => ({
    id, nota: 5, texto: `Avaliação ${id}`, publicar_identidade: true,
    nome_exibicao: `Gestor ${id}`, nome_time: `Time ${id}`, escudo_url: null,
    criado_em: new Date(Date.now() - dia).toISOString(), ...extra,
  });
  const responderAvals = (lista) => {
    handlerFetch = async (url) => {
      if (url.includes("avaliacao_publica")) return resposta(lista);
      return resposta([]);
    };
  };

  test("menos de 3 avaliações não aparece", async () => {
    responderAvals([aval(1), aval(2)]);
    const { container, desmontar } = montar(<BlocoAvaliacoesLogin />);
    await flush();
    expect(container.textContent).toBe("");
    desmontar();
  });

  test("média, identidades, tempos relativos e ver todas", async () => {
    responderAvals([
      aval(1, { nota: 5, escudo_url: "https://exemplo.com/escudo.png", criado_em: new Date().toISOString() }),
      aval(2, { nota: 4, criado_em: new Date(Date.now() - dia).toISOString() }),
      aval(3, { nota: 5, publicar_identidade: false, criado_em: new Date(Date.now() - 5 * dia).toISOString() }),
      aval(4, { nota: 3, nome_exibicao: null, nome_time: null, criado_em: new Date(Date.now() - 90 * dia).toISOString() }),
    ]);
    const { container, desmontar } = montar(<BlocoAvaliacoesLogin />);
    await flush();
    expect(container.textContent).toContain("4,3"); // média de 5+4+5+3
    expect(container.textContent).toContain("Avaliação 1");
    expect(container.textContent).not.toContain("Avaliação 4"); // só 3 de início
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    act(() => { img.dispatchEvent(new Event("error")); });
    expect(img.style.display).toBe("none");
    await clicar(botaoPorTexto(container, /ver|todas/i));
    expect(container.textContent).toContain("Avaliação 4");
    desmontar();
  });

  test("erro ao carregar oferece tentar de novo e recupera", async () => {
    let tentativas = 0;
    handlerFetch = async (url) => {
      if (!url.includes("avaliacao_publica")) return resposta([]);
      tentativas += 1;
      if (tentativas === 1) return resposta("boom", { ok: false, status: 500 });
      return resposta([aval(1), aval(2), aval(3)]);
    };
    const { container, desmontar } = montar(<BlocoAvaliacoesLogin />);
    await flush();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    await clicar(botaoPorTexto(container, /tentar/i));
    await flush();
    expect(container.textContent).toContain("Avaliação 1");
    desmontar();
  });
});

describe("VitrineCaptacao (além do teclado já coberto)", () => {
  test("clique amplia, foco marca contorno, imagem quebrada vira aviso", async () => {
    const { container, desmontar } = montar(<VitrineCaptacao />);
    const miniaturas = container.querySelectorAll('[role="button"]');
    expect(miniaturas.length).toBeGreaterThan(0);
    act(() => { miniaturas[0].focus(); });
    act(() => { miniaturas[0].dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
    act(() => { miniaturas[0].dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    // tecla sem ação não abre
    act(() => { miniaturas[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true })); });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    const img = miniaturas[0].querySelector("img");
    act(() => { img.dispatchEvent(new Event("error")); });
    expect(img.style.display).toBe("none");
    await clicar(miniaturas[0]);
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    await clicar(container.querySelector('[role="dialog"]'));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    desmontar();
  });
});

describe("TrocarSenhaProvisoria", () => {
  function montarTroca(props = {}) {
    const onDone = jest.fn();
    const onSair = jest.fn();
    const tela = montar(<TrocarSenhaProvisoria onDone={onDone} onSair={onSair} {...props} />);
    // v1.132 (B2): primeiro campo e a senha atual (reautenticacao)
    const [atual, nova, confirma] = tela.container.querySelectorAll('input[type="password"]');
    digitar(atual, "provisoria123");
    return { ...tela, onDone, onSair, atual, nova, confirma };
  }

  test("senha fraca e confirmação diferente barram sem chamar a rede", async () => {
    const { container, nova, confirma, onDone, desmontar } = montarTroca();
    digitar(nova, "curta1");
    digitar(confirma, "curta1");
    await clicar(botaoPorTexto(container, /trocar|salvar|definir/i));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();

    digitar(nova, "senha-longa-1");
    digitar(confirma, "senha-longa-2");
    await clicar(botaoPorTexto(container, /trocar|salvar|definir/i));
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/coincid|igual/i);
    expect(onDone).not.toHaveBeenCalled();
    desmontar();
  });

  test("sucesso: Auth aceita, RPC baixa a marca, onDone; Enter também salva", async () => {
    handlerFetch = async (url, opts) => {
      if (url.includes("/auth/v1/user")) return resposta({ id: "u1" });
      if (url.includes("rpc/senha_provisoria_trocada")) return resposta({ ok: true });
      return resposta([]);
    };
    const { container, nova, confirma, onDone, desmontar } = montarTroca();
    digitar(nova, "senha-longa-1");
    digitar(confirma, "senha-longa-1");
    await act(async () => {
      confirma.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    const put = global.fetch.mock.calls.find(c => String(c[0]).includes("/auth/v1/user"));
    expect(put[1].method).toBe("PUT");
    expect(JSON.parse(put[1].body)).toEqual({ password: "senha-longa-1", current_password: "provisoria123" }) // v1.132 B2;
    desmontar();
  });

  test("Auth recusa e rede fora mostram erro sem baixar a marca", async () => {
    handlerFetch = async () => resposta({}, { ok: false, status: 422 });
    const t1 = montarTroca();
    digitar(t1.nova, "senha-longa-1");
    digitar(t1.confirma, "senha-longa-1");
    await clicar(botaoPorTexto(t1.container, /trocar|salvar|definir/i));
    await flush();
    expect(t1.container.querySelector('[role="alert"]')).not.toBeNull();
    expect(t1.onDone).not.toHaveBeenCalled();
    expect(urlsChamadas().some(u => u.includes("senha_provisoria_trocada"))).toBe(false);
    t1.desmontar();

    handlerFetch = async () => { throw new Error("Load failed"); };
    const t2 = montarTroca();
    digitar(t2.nova, "senha-longa-1");
    digitar(t2.confirma, "senha-longa-1");
    await clicar(botaoPorTexto(t2.container, /trocar|salvar|definir/i));
    await flush();
    const alerta = t2.container.querySelector('[role="alert"]');
    expect(alerta).not.toBeNull();
    expect(alerta.textContent).not.toContain("Load failed");
    t2.desmontar();
  });

  test("senha aceita mas marca falha: tentar de novo só chama a RPC", async () => {
    let rpcChamadas = 0;
    handlerFetch = async (url) => {
      if (url.includes("/auth/v1/user")) return resposta({ id: "u1" });
      if (url.includes("rpc/senha_provisoria_trocada")) {
        rpcChamadas += 1;
        if (rpcChamadas === 1) return resposta("boom", { ok: false, status: 500 });
        return resposta({ ok: true });
      }
      return resposta([]);
    };
    const { container, nova, confirma, onDone, onSair, desmontar } = montarTroca();
    digitar(nova, "senha-longa-1");
    digitar(confirma, "senha-longa-1");
    await clicar(botaoPorTexto(container, /trocar|salvar|definir/i));
    await flush();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(nova.disabled).toBe(true); // senha já aceita: campo trava
    await clicar(botaoPorTexto(container, /tentar/i));
    await flush();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(urlsChamadas().filter(u => u.includes("/auth/v1/user"))).toHaveLength(1);
    await clicar(botaoPorTexto(container, /sair/i));
    expect(onSair).toHaveBeenCalledTimes(1);
    desmontar();
  });
});

describe("Login: fluxos completos", () => {
  // Login também monta vitrine + avaliações (api.get avaliacao_publica).
  function roteiroLogin(respostaAuth) {
    handlerFetch = async (url) => {
      if (url.includes("avaliacao_publica")) return resposta([]);
      if (url.includes("/auth/v1/")) {
        if (respostaAuth instanceof Error) throw respostaAuth;
        return respostaAuth;
      }
      return resposta([]);
    };
  }
  function montarLogin(props = {}) {
    const onLogin = jest.fn();
    const tela = montar(<Login onLogin={onLogin} {...props} />);
    const email = tela.container.querySelector('input[autocomplete="username"]');
    const senha = tela.container.querySelector('input[autocomplete="current-password"]');
    return { ...tela, onLogin, email, senha };
  }

  test("credenciais erradas e erro de servidor têm mensagens distintas", async () => {
    roteiroLogin(resposta({ error: "invalid" }, { ok: false, status: 400 }));
    const t1 = montarLogin();
    digitar(t1.email, "gestor@time.com");
    digitar(t1.senha, "errada");
    await act(async () => {
      t1.container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(t1.container.querySelector('[role="alert"]').textContent).toMatch(/e-mail|senha|credencia/i);
    expect(t1.onLogin).not.toHaveBeenCalled();
    t1.desmontar();

    roteiroLogin(resposta({}, { ok: false, status: 500 }));
    const t2 = montarLogin();
    await act(async () => {
      t2.container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(t2.container.querySelector('[role="alert"]')).not.toBeNull();
    t2.desmontar();

    roteiroLogin(new Error("Load failed"));
    const t3 = montarLogin();
    await act(async () => {
      t3.container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(t3.container.querySelector('[role="alert"]').textContent).not.toContain("Load failed");
    t3.desmontar();
  });

  test("sucesso guarda tokens e chama onLogin; olho mostra a senha; aviso inicial", async () => {
    roteiroLogin(resposta({ access_token: jwt("gestor@time.com"), refresh_token: "refresh-9" }));
    const { container, email, senha, onLogin, desmontar } = montarLogin({ aviso: "Sessão encerrada" });
    expect(container.textContent).toContain("Sessão encerrada");
    digitar(email, "gestor@time.com");
    digitar(senha, "minha-senha");
    const olho = botoes(container).find(b => /mostrar|ocultar/i.test(b.getAttribute("aria-label") || ""));
    await clicar(olho);
    expect(container.querySelector('input[autocomplete="current-password"]').type).toBe("text");
    await clicar(olho);
    expect(container.querySelector('input[autocomplete="current-password"]').type).toBe("password");
    await act(async () => {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flush();
    expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({ refresh_token: "refresh-9" }));
    expect(sessionStorage.getItem("ndc_token")).toBe(jwt("gestor@time.com"));
    expect(sessionStorage.getItem("ndc_refresh")).toBe("refresh-9");
    expect(emailUsuarioLogado()).toBe("gestor@time.com");
    encerrarSessao();
    desmontar();
  });

  test("botão da demonstração entra com a conta demo", async () => {
    roteiroLogin(resposta({ access_token: jwt(DEMO_EMAIL), refresh_token: "refresh-demo" }));
    const { container, onLogin, desmontar } = montarLogin();
    await flush();
    const botaoDemo = botoes(container).find(b => /demonstra|testar|demo/i.test(b.textContent));
    expect(botaoDemo).toBeTruthy();
    await clicar(botaoDemo);
    await flush();
    expect(onLogin).toHaveBeenCalled();
    expect(ehDemoLogado()).toBe(true);
    const chamadaAuth = global.fetch.mock.calls.find(c => String(c[0]).includes("grant_type=password"));
    expect(JSON.parse(chamadaAuth[1].body).email).toBe(DEMO_EMAIL);
    encerrarSessao();
    desmontar();
  });

  test("recuperar senha: e-mail inválido, envio ok, falha e fechar", async () => {
    roteiroLogin(resposta({}));
    const { container, email, desmontar } = montarLogin();
    digitar(email, "gestor@time.com");
    await clicar(botaoPorTexto(container, /esqueci/i));
    const modal = container.querySelector('[role="dialog"]');
    expect(modal).not.toBeNull();
    const campoRec = modal.querySelector('input[type="email"]');
    expect(campoRec.value).toBe("gestor@time.com");

    digitar(campoRec, "sem-arroba");
    await clicar(botaoPorTexto(modal, /enviar/i));
    await flush();
    expect(modal.textContent).toMatch(/válid/i);

    digitar(campoRec, " Gestor@Time.com ");
    await act(async () => {
      campoRec.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await flush();
    expect(modal.textContent).toMatch(/enviad|verifique|caixa/i);
    const recover = global.fetch.mock.calls.find(c => String(c[0]).includes("/auth/v1/recover"));
    expect(JSON.parse(recover[1].body).email).toBe("gestor@time.com");

    roteiroLogin(resposta({}, { ok: false, status: 500 }));
    await clicar(botaoPorTexto(modal, /enviar/i));
    await flush();
    expect(modal.textContent).toMatch(/não foi|erro|tente/i);

    await clicar(botaoPorTexto(modal, /fechar/i));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    desmontar();
  });
});

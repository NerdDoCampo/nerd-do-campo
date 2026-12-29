/**
 * Cobertura v1.95: interação real de App.jsx (22% / 187 de 848 statements
 * na v1.94). Home pública (hero/lightbox, busca por nome, demo, filtros de
 * tipo/data/raio, avaliações, erro+vazio), visão pública do time (abas
 * visão/calendário+ficha/elenco/estatísticas/gols, turma fechada,
 * compartilhar, troca de temporada), autocadastro (validações dos 2
 * passos, cidade encadeada, descarte, sucesso com login automático,
 * fallback pendente, erros da Edge/rede) e deep link ?time=/?cadastro=1,
 * manutenção e erro de leitura. Fetch mockado no padrão v1.94
 * (createRoot+act, handler por rota que registra as escritas).
 * Obs.: o formulário de login não mora em App.jsx (é /admin); aqui o
 * login coberto é o automático do autocadastro + os links p/ área do gestor.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

// ── Fetch mockado (padrão v1.94) ──────────────────────────────────
function respostaJson(corpo, ok = true, status = 200) {
  return {
    ok, status,
    text: async () => (typeof corpo === "string" ? corpo : JSON.stringify(corpo)),
    json: async () => corpo,
  };
}
const dia = (delta, hora = "15:00") => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${hora}:00`;
};
const soDia = (delta) => dia(delta).slice(0, 10);

const TIPOS = [
  { id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", eh_turma_fechada: false },
  { id_tipo_time: 2, descricao: "Futsal", status: "Ativo", eh_turma_fechada: false },
  { id_tipo_time: 3, descricao: "futebol  de campo", status: "Ativo", eh_turma_fechada: false }, // duplicado
  { id_tipo_time: 4, descricao: "Turma Fechada", status: "Ativo", eh_turma_fechada: true },
  { id_tipo_time: 5, descricao: "Society", status: "Ativo", eh_turma_fechada: false },
];
const POSICOES_TIPO = [
  { id_tipo_time: 1, nome: "Goleiro", data_fim: null },
  { id_tipo_time: 1, nome: "Ataque", data_fim: null },
  { id_tipo_time: 1, nome: "Defesa (duplicada mesclada em #9)", data_fim: null }, // não conta
  { id_tipo_time: 2, nome: "Fixo", data_fim: "2020-01-01" }, // encerrada, não conta
];
const CIDADES = [
  { id_cidade: 10, nome: "Porto Alegre", estado: "RS", latitude: -30.03, longitude: -51.23 },
  { id_cidade: 11, nome: "Canoas", estado: "RS", latitude: -29.92, longitude: -51.18 },
  { id_cidade: 12, nome: "Sem Coordenada", estado: "RS", latitude: null, longitude: null },
  { id_cidade: 20, nome: "São Paulo", estado: "SP", latitude: -23.55, longitude: -46.63 },
];
const tempHome = (id, extra = {}) => ({
  id_temporada: id, nome: "2026", data_inicio: soDia(-300), data_fim: soDia(60), publico: true, ...extra,
});
const timeHome = (id, nome, extra = {}) => ({
  id_time: id, nome, escudo_url: null, id_campo: null, data_fundacao: "2010-05-01",
  publico: true, id_tipo_time: 1, id_cidade_sede: 10, status: "Ativo", interno: false,
  destaque: false, temporada: [tempHome(100 + id)], ...extra,
});
const TIMES_HOME = () => [
  timeHome(1, "Real FC", {
    destaque: true, escudo_url: "https://exemplo.com/escudo.png", id_campo: 5,
    marca_jogos: "Sábados 15h", telefone: "(51) 99999-0000", resp_redes_sociais: "@realfc",
  }),
  timeHome(2, "Águia Azul", { id_tipo_time: 2, id_cidade_sede: 11 }),
  timeHome(3, "[DEMO] Futebol de Campo 1"),
  timeHome(4, "Turma da Sexta", { id_tipo_time: 4 }),
  timeHome(5, "Time Privado FC", { temporada: [tempHome(105, { publico: false })] }),
  timeHome(6, "Teste FC"), // nome "teste" sem flag interno: continua visível
];
const TEMPORADAS = {
  1: [
    { id_temporada: 101, id_time: 1, nome: "2026", data_inicio: soDia(-300), data_fim: soDia(60), publico: true,
      escudo_url: "https://exemplo.com/escudo-temp.png", uniforme_1_url: "https://exemplo.com/u1.png",
      uniforme_2_url: "https://exemplo.com/u2.png", uniforme_3_url: null, tecnico: "Prof. Carlos", presidente: "Dona Maria" },
    { id_temporada: 100, id_time: 1, nome: "2025", data_inicio: soDia(-660), data_fim: soDia(-301), publico: true,
      escudo_url: null, uniforme_1_url: null, uniforme_2_url: null, uniforme_3_url: null, tecnico: null, presidente: null },
  ],
  4: [
    { id_temporada: 104, id_time: 4, nome: "2026", data_inicio: soDia(-300), data_fim: soDia(60), publico: true,
      escudo_url: null, uniforme_1_url: null, uniforme_2_url: null, uniforme_3_url: null, tecnico: null, presidente: null },
  ],
};
const partida = (id, delta, extra = {}) => ({
  id_partida: id, id_temporada: 101, id_adversario: 50 + id, data: dia(delta), em_casa: "S",
  cancelada: "N", id_campo: 5, gols_marcados: null, gols_sofridos: null,
  adversario: { nome: `Rival ${id} FC` }, campo: { nome: "Arena Central" }, ...extra,
});
const PARTIDAS_101 = () => [
  partida(1, -21, { gols_marcados: 3, gols_sofridos: 1 }),
  partida(2, -14, { em_casa: "N", gols_marcados: 0, gols_sofridos: 2, campo: null, id_campo: null }),
  partida(3, -7, { gols_marcados: 1, gols_sofridos: 1 }),
  partida(4, -3, { cancelada: "S", gols_marcados: 5, gols_sofridos: 0 }),
  partida(5, 7, { em_casa: "N" }),
  partida(6, 14, { id_adversario: null, adversario: null, campo: null, id_campo: null }),
];
const stat = (id, jogador, extra = {}) => ({
  id_temporada: 101, id_jogador: id, camisa: id, jogador, nome_completo: jogador,
  posicao: "Ataque", id_time: 1, foto_url: null, total_partidas: 3, partidas_titular: 3,
  partidas_reserva: 0, partidas_capitao: 0, cartoes_amarelos: 0, cartoes_vermelhos: 0,
  gols_marcados: 0, gols_penalti: 0, gols_contra: 0, gols_1tempo: 0, gols_2tempo: 0,
  assistencias: 0, minuto_medio_gol: null, ...extra,
});
const STATS = () => [
  stat(9, "Zé Craque", { camisa: 9, gols_marcados: 5, gols_1tempo: 2, gols_2tempo: 3, gols_penalti: 1, assistencias: 2, partidas_capitao: 2 }),
  stat(7, "Beto Silva", { camisa: 7, posicao: "Defesa (duplicada mesclada em #3)", gols_marcados: 3, assistencias: 4, cartoes_amarelos: 1 }),
  stat(1, "Caio Reis", { camisa: 1, posicao: "Goleiro", gols_marcados: 3, gols_contra: 1, cartoes_vermelhos: 1 }),
  stat(10, "Duda Melo", { camisa: 10, posicao: "Meio-Campo", assistencias: 4, partidas_titular: 1, partidas_reserva: 2 }),
  stat(4, "Sem Posição", { camisa: 4, posicao: null }),
];
const JOGADORES = () => [
  { id_jogador: 9, nome: "José Craque", apelido: "Zé", camisa: 9, id_posicao: 3, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: "https://exemplo.com/ze.png", posicao: { nome: "Ataque", ordem: 9 } },
  { id_jogador: 10, nome: "Duda Melo", apelido: null, camisa: "10", id_posicao: 3, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, posicao: { nome: "Ataque", ordem: 9 } },
  { id_jogador: 7, nome: "Beto Silva", apelido: "Beto", camisa: 7, id_posicao: 2, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, posicao: { nome: "Defesa", ordem: 2 } },
  { id_jogador: 1, nome: "Caio Reis", apelido: null, camisa: 1, id_posicao: 1, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, posicao: { nome: "Goleiro", ordem: 1 } },
  { id_jogador: 4, nome: "Fred Sem Posição", apelido: null, camisa: 4, id_posicao: null, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, posicao: null },
  { id_jogador: 8, nome: "Eva Inativa", apelido: null, camisa: 8, id_posicao: 3, data_inicio: "2020-01-01", data_fim: "2024-01-01", id_time: 1, foto_url: null, posicao: { nome: "Ataque", ordem: 9 } },
];
const AVALS = () => {
  const agora = Date.now();
  const av = (id, nota, texto, dias, extra = {}) => ({
    id, nota, texto, publicar_identidade: true, nome_exibicao: `Gestor ${id}`,
    nome_time: `Time ${id} FC`, escudo_url: null,
    criado_em: new Date(agora - dias * 86400000).toISOString(), ...extra,
  });
  return [
    av(1, 5, "Organizou nossa pelada de verdade.", 0, { escudo_url: "https://exemplo.com/av1.png" }),
    av(2, 4, "Financeiro finalmente sob controle.", 1),
    av(3, 5, "Presença sem discussão no grupo.", 10, { publicar_identidade: false }),
    av(4, 3, "Bom, mas quero mais relatórios.", 90),
    av(5, 5, "Sorteio justo toda semana.", 120),
  ];
};

// handler(url, metodo, corpo) -> corpo | {__erro,status} | {__throw} | undefined (padrão)
// dados: sobrescreve qualquer massa padrão (times, config, partidas101...)
function mockFetch(dados = {}, handler) {
  const d = {
    times: TIMES_HOME(), tipos: TIPOS, cidades: CIDADES, campos: [{ id_campo: 5, nome: "Arena Central" }],
    config: { cadastro_time_ativo: "true", filtro_data_publico_ativo: "true", sistema_manutencao: "false" },
    avals: AVALS(), temporadas: TEMPORADAS, partidas101: PARTIDAS_101(), partidasOutras: [],
    stats: STATS(), jogadores: JOGADORES(), participacoes: [], golsFicha: [],
    golsPublicos: [], partsSimples: [], turmaAprov: [], turmaJogs: [], goleadas: [], encontros: [],
    criarTime: { success: true }, token: { access_token: "tok-novo", refresh_token: "ref-novo" },
    ...dados,
  };
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    const metodo = (opts.method || "GET").toUpperCase();
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    if (handler) {
      const r = handler(u, metodo, corpo);
      if (r !== undefined) {
        if (r && r.__throw) throw r.__throw;
        if (r && r.__erro) return respostaJson({ message: r.__erro }, false, r.status || 400);
        return respostaJson(r, !(r && r.__status >= 400), (r && r.__status) || 200);
      }
    }
    if (u.includes("functions/v1/criar-time-self")) {
      const r = typeof d.criarTime === "function" ? d.criarTime(corpo) : d.criarTime;
      return respostaJson(r, !(r && r.__status >= 400), (r && r.__status) || 200);
    }
    if (u.includes("auth/v1/token")) {
      if (d.token && d.token.__throw) throw d.token.__throw;
      return respostaJson(d.token);
    }
    if (u.includes("config_sistema")) {
      const chave = (u.match(/chave=eq\.([a-z_]+)/) || [])[1];
      const valor = d.config[chave];
      return respostaJson(valor === undefined ? [] : [{ valor }]);
    }
    if (u.includes("avaliacao_publica")) return respostaJson(d.avals);
    if (u.includes("vw_turma_aproveitamento")) return respostaJson(d.turmaAprov);
    if (u.includes("vw_turma_jogador")) return respostaJson(d.turmaJogs);
    if (u.includes("vw_turma_goleadas")) return respostaJson(d.goleadas);
    if (u.includes("encontro?")) {
      if (u.includes("select=id_encontro&")) return respostaJson(d.encontros.map(e => ({ id_encontro: e.id_encontro })));
      return respostaJson(d.encontros);
    }
    if (u.includes("vw_stats_temporada")) {
      if (u.includes("gols_marcados=gt.0")) return respostaJson(d.stats.filter(s => s.gols_marcados > 0).sort((a, b) => b.gols_marcados - a.gols_marcados).slice(0, 5));
      if (u.includes("assistencias=gt.0")) return respostaJson(d.stats.filter(s => s.assistencias > 0).sort((a, b) => b.assistencias - a.assistencias).slice(0, 5));
      return respostaJson(d.stats);
    }
    if (u.includes("vw_gols_partida")) return respostaJson(d.golsPublicos);
    if (u.includes("participacao?")) {
      if (u.includes("select=id_partida,id_jogador,gols")) return respostaJson(d.partsSimples);
      return respostaJson(d.participacoes);
    }
    if (u.includes("/gol?")) return respostaJson(d.golsFicha);
    if (u.includes("jogador?")) return respostaJson(d.jogadores);
    if (u.includes("posicao?")) return respostaJson(POSICOES_TIPO);
    if (u.includes("tipo_time?")) {
      const id = (u.match(/id_tipo_time=eq\.(\d+)/) || [])[1];
      if (id) { const tp = d.tipos.find(t => String(t.id_tipo_time) === id); return respostaJson(tp ? [{ eh_turma_fechada: tp.eh_turma_fechada }] : []); }
      return respostaJson(d.tipos);
    }
    if (u.includes("cidade?")) {
      const uf = (u.match(/estado=eq\.([A-Z]{2})/) || [])[1];
      if (uf) return respostaJson(d.cidades.filter(c => c.estado === uf));
      const ids = (u.match(/id_cidade=in\.\(([^)]*)\)/) || [])[1];
      if (ids) return respostaJson(d.cidades.filter(c => ids.split(",").includes(String(c.id_cidade))));
      return respostaJson(d.cidades);
    }
    if (u.includes("campo?")) return respostaJson(d.campos);
    if (u.includes("temporada?")) {
      const idTime = (u.match(/id_time=eq\.(\d+)/) || [])[1];
      return respostaJson(d.temporadas[idTime] || []);
    }
    if (u.includes("partida?")) {
      const idTemp = (u.match(/id_temporada=eq\.(\d+)/) || [])[1];
      const lista = idTemp === "101" ? d.partidas101 : d.partidasOutras;
      if (u.includes("gols_marcados=not.is.null")) return respostaJson(lista.filter(p => p.cancelada !== "S" && p.gols_marcados !== null));
      return respostaJson(lista);
    }
    if (u.includes("/time?")) {
      const id = (u.match(/id_time=eq\.(\d+)/) || [])[1];
      if (id) {
        const tm = d.times.find(t => String(t.id_time) === id);
        if (!tm) return respostaJson([]);
        if (u.includes("select=id_tipo_time")) return respostaJson([{ id_tipo_time: tm.id_tipo_time }]);
        return respostaJson([tm]);
      }
      return respostaJson(d.times);
    }
    return respostaJson([]);
  });
  return d;
}
const chamadas = () => global.fetch.mock.calls.map(([url, opts = {}]) => ({
  url: String(url), metodo: (opts.method || "GET").toUpperCase(),
  corpo: opts.body ? JSON.parse(opts.body) : null,
}));
const escritas = () => chamadas().filter(c => c.metodo !== "GET");

// ── Montagem/interação (padrão v1.94) ─────────────────────────────
async function montar() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<App />); });
  await assentar(container); // v1.97 C2
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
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
  await flush();
}
function tecla(el, key) {
  act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
}
function mouse(el, tipo) {
  act(() => { el.dispatchEvent(new MouseEvent(tipo, { bubbles: true })); });
}
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
const botao = (c, re) => botoes(c, re)[0];
// v1.126 M12: card nao e botao gigante; o nome e o botao real.
const cardTime = (c, nome) => [...c.querySelectorAll("button")].find(el => el.textContent.trim() === nome);
const porAria = (c, rotulo) => c.querySelector(`[aria-label="${rotulo}"]`);
// Dentro do modal: "Estado"/"Cidade" também existem no filtro da home.
const noModal = (c, rotulo) => c.querySelector('[role="dialog"]').querySelector(`[aria-label="${rotulo}"]`);
async function abrirTime(c, nome = "Real FC") {
  await clicar(cardTime(c, nome));
  expect(c.textContent).toContain("Visão Geral");
}
async function irAba(c, re) { await clicar(botao(c, re)); }

const fetchOriginal = global.fetch;
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear();
  window.history.replaceState(null, "", "/");
  document.title = "";
  delete navigator.share; delete navigator.canShare;
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: jest.fn(async () => {}) }, configurable: true,
  });
});
afterEach(() => {
  global.fetch = fetchOriginal;
  document.body.innerHTML = "";
  jest.useRealTimers();
});

// ══ Home pública: diretório, busca e filtros ═════════════════════
describe("home pública (v1.95)", () => {
  test("lista destaque e normais com cidade/campo/contato; demo e temporada privada fora", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Time em destaque");
    expect(c.textContent).toContain("⭐ Oficial");
    expect(c.textContent).toContain("Todos os times");
    expect(c.textContent).toContain("Fundado em 2010");
    expect(c.textContent).toContain("Marca jogos:");
    expect(c.textContent).toContain("(51) 99999-0000");
    expect(c.textContent).toContain("@realfc");
    expect(c.textContent).toContain("Porto Alegre — RS");
    expect(c.textContent).toContain("Arena Central");
    expect(c.textContent).toContain("Águia Azul");
    expect(c.textContent).toContain("Canoas — RS");
    expect(c.textContent).toContain("Teste FC"); // sem flag interno, nome não esconde
    expect(c.textContent).not.toContain("[DEMO]");
    expect(c.textContent).not.toContain("Time Privado FC"); // sem temporada pública
    // links de entrada: gestor (login), conheça, demo, contato
    expect(c.querySelectorAll('a[href="/admin"]').length).toBeGreaterThanOrEqual(3);
    expect(c.querySelector('a[href="/conheca"]')).toBeTruthy();
    expect(c.querySelector('a[href="mailto:nerddocampo10@gmail.com"]')).toBeTruthy();
    expect(c.querySelector('a[href="https://wa.me/5551994418950"]')).toBeTruthy();
    expect(document.title).toContain("Nerd do Campo");
    desmontar();
  });

  test("busca por nome ignora acento/caixa; sem resultado limpa filtros e volta", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    const busca = porAria(c, "🔍 Buscar time pelo nome...");
    digitar(busca, "  aguia ");
    expect(cardTime(c, "Águia Azul")).toBeTruthy();
    expect(cardTime(c, "Real FC")).toBeFalsy();
    digitar(busca, "nao existe esse time");
    expect(c.textContent).toContain("Nenhum time encontrado com esses filtros.");
    await clicar(botao(c, /Limpar filtros/));
    expect(cardTime(c, "Real FC")).toBeTruthy();
    expect(busca.value).toBe("");
    desmontar();
  });

  test("toggle mostrar demo revela [DEMO] e esconde de novo", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    const chk = c.querySelector('input[type="checkbox"]');
    await clicar(chk);
    expect(cardTime(c, "[DEMO] Futebol de Campo 1")).toBeTruthy();
    await clicar(chk);
    expect(cardTime(c, "[DEMO] Futebol de Campo 1")).toBeFalsy();
    desmontar();
  });

  test("filtro de tipo sem duplicar botão e filtra por descrição (duplicado entra junto)", async () => {
    const times = TIMES_HOME();
    times.push(timeHome(7, "Campo Duplicado FC", { id_tipo_time: 3 }));
    mockFetch({ times });
    const { container: c, desmontar } = await montar();
    expect(botoes(c, /^Futebol de Campo$/i)).toHaveLength(1);
    await clicar(botao(c, /^Futsal$/));
    expect(cardTime(c, "Águia Azul")).toBeTruthy();
    expect(cardTime(c, "Real FC")).toBeFalsy();
    await clicar(botao(c, /^Futebol de Campo$/i));
    expect(cardTime(c, "Real FC")).toBeTruthy();
    // descrição do duplicado difere em caixa/espaço: o filtro por nome exato o exclui
    expect(cardTime(c, "Campo Duplicado FC")).toBeFalsy();
    await clicar(botao(c, /^Todos$/));
    expect(cardTime(c, "Campo Duplicado FC")).toBeTruthy();
    desmontar();
  });

  test("filtro de data dentro/fora da temporada e limpar", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    const input = porAria(c, "Filtrar por data");
    digitar(input, soDia(400));
    expect(c.textContent).toContain("Nenhum time encontrado");
    expect(c.textContent).toContain("Times com temporada ativa em");
    await clicar(botao(c, /✕ Limpar/));
    expect(cardTime(c, "Real FC")).toBeTruthy();
    digitar(input, soDia(0));
    expect(cardTime(c, "Real FC")).toBeTruthy();
    desmontar();
  });

  test("filtro de data desligado na config some da tela", async () => {
    mockFetch({ config: { cadastro_time_ativo: "true", filtro_data_publico_ativo: "false", sistema_manutencao: "false" } });
    const { container: c, desmontar } = await montar();
    expect(porAria(c, "Filtrar por data")).toBeNull();
    expect(cardTime(c, "Real FC")).toBeTruthy();
    desmontar();
  });

  test("filtro de raio: UF→cidade→km dentro/fora, sem coordenadas avisa, limpar restaura", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    const selUf = porAria(c, "Estado");
    const selCidade = porAria(c, "Cidade");
    const inputRaio = porAria(c, "Raio km");
    expect(selCidade.disabled).toBe(true);
    selecionar(selUf, "RS");
    await flush();
    expect(selCidade.disabled).toBe(false);
    expect([...selCidade.options].map(o => o.textContent)).toContain("Porto Alegre");
    selecionar(selCidade, "10"); // Porto Alegre
    digitar(inputRaio, "5"); // só quem está em POA
    expect(cardTime(c, "Real FC")).toBeTruthy();
    expect(cardTime(c, "Águia Azul")).toBeFalsy(); // Canoas ~14km
    expect(c.textContent).toContain("Times até 5 km da cidade escolhida");
    digitar(inputRaio, "50");
    expect(cardTime(c, "Águia Azul")).toBeTruthy();
    // cidade sem coordenadas: aviso e ninguém passa no raio
    selecionar(selCidade, "12");
    expect(c.textContent).toContain("não tem coordenadas cadastradas");
    await clicar(botoes(c, /✕ Limpar/).slice(-1)[0]);
    expect(selUf.value).toBe("");
    expect(cardTime(c, "Águia Azul")).toBeTruthy();
    desmontar();
  });

  test("card abre pelo botao do nome (clique/teclado nativo); foco/hover não quebram; voltar retorna à home", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    const card = cardTime(c, "Real FC");
    act(() => { card.focus(); });
    expect(card.style.outline).toContain("2px");
    mouse(card, "mouseover"); mouse(card, "mouseout");
    act(() => { card.blur(); });
    await clicar(card); // Enter/Espaco em <button> real = click nativo
    await flush();
    expect(c.textContent).toContain("Visão Geral");
    expect(window.location.search).toBe("?time=1");
    expect(document.title).toBe("Real FC — Nerd do Campo");
    await clicar(porAria(c, "← Voltar"));
    expect(cardTime(c, "Real FC")).toBeTruthy();
    expect(window.location.search).toBe("");
    await clicar(cardTime(c, "Águia Azul"));
    await flush();
    expect(c.textContent).toContain("Águia Azul");
    desmontar();
  });

  test("hero: lightbox abre por clique e teclado, imagem quebrada vira placeholder, fecha fora", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("O sistema completo para o seu time amador");
    expect(c.textContent).toContain("R$");
    expect(c.textContent).toContain("(ZERO)");
    const thumb = [...c.querySelectorAll("[aria-label]")].find(el => /Ficha completa da partida — 🔍 ampliar/.test(el.getAttribute("aria-label")));
    await clicar(thumb);
    const dialogo = c.querySelector('[role="dialog"]');
    expect(dialogo).toBeTruthy();
    expect(dialogo.textContent).toContain("Toque fora da imagem para fechar");
    // erro na imagem ampliada: placeholder aparece
    const imgGrande = dialogo.querySelector("img");
    act(() => { imgGrande.dispatchEvent(new Event("error")); });
    expect(imgGrande.style.display).toBe("none");
    await clicar(imgGrande);
    await clicar(imgGrande.nextSibling); // placeholder também não fecha
    expect(c.querySelector('[role="dialog"]')).toBeTruthy(); // clique na imagem não fecha
    await clicar(dialogo);
    expect(c.querySelector('[role="dialog"]')).toBeNull();
    // teclado + foco na miniatura
    const thumb2 = [...c.querySelectorAll("[aria-label]")].find(el => /Financeiro robusto — 🔍 ampliar/.test(el.getAttribute("aria-label")));
    act(() => { thumb2.focus(); });
    tecla(thumb2, "Enter");
    await flush();
    expect(c.querySelector('[role="dialog"]')).toBeTruthy();
    tecla(document, "Escape");
    await flush();
    expect(c.querySelector('[role="dialog"]')).toBeNull();
    // miniatura quebrada na grade também cai no placeholder
    const imgThumb = [...c.querySelectorAll("img")].find(i => i.getAttribute("src") === "/recurso-presenca.webp");
    act(() => { imgThumb.dispatchEvent(new Event("error")); });
    expect(imgThumb.style.display).toBe("none");
    desmontar();
  });

  test("cadastro desligado na config: sem hero e sem CTA, diretório segue", async () => {
    mockFetch({ config: { cadastro_time_ativo: "false", filtro_data_publico_ativo: "true", sistema_manutencao: "false" } });
    const { container: c, desmontar } = await montar();
    expect(c.textContent).not.toContain("Quero o meu time aqui");
    expect(c.textContent).not.toContain("Gostou do que viu?");
    expect(cardTime(c, "Real FC")).toBeTruthy();
    expect(c.textContent).toContain("Abrir a demonstração");
    desmontar();
  });

  test("config do cadastro com erro não desliga o CTA em silêncio", async () => {
    mockFetch({}, (u) => (u.includes("cadastro_time_ativo") ? { __erro: "boom", status: 500 } : undefined));
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Quero o meu time aqui");
    desmontar();
  });

  test("erro ao carregar times mostra tentar de novo e recupera (sem fingir vazio)", async () => {
    let falhar = true;
    mockFetch({}, (u) => {
      if (falhar && u.includes("/time?") && !u.includes("id_time=eq.")) return { __erro: "Failed to fetch", status: 0 };
      return undefined;
    });
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Não foi possível carregar os times agora");
    expect(c.textContent).not.toContain("Nenhum time encontrado");
    falhar = false;
    await clicar(botoes(c, /Tentar de novo/).slice(-1)[0]);
    expect(cardTime(c, "Real FC")).toBeTruthy();
    desmontar();
  });

  test("erro de rede cru nunca aparece: banner de leitura com tentar de novo", async () => {
    let falhar = true;
    mockFetch({}, (u) => {
      if (falhar && u.includes("avaliacao_publica")) return { __throw: new Error("Load failed") };
      return undefined;
    });
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Não foi possível carregar os dados");
    expect(c.textContent).not.toContain("Load failed");
    expect(c.textContent).toContain("Não foi possível carregar as avaliações agora.");
    await clicar(botoes(c, /Tentar de novo/)[0]); // banner global: tenta tudo de novo (ainda falhando)
    expect(c.textContent).toContain("Não foi possível carregar os dados");
    falhar = false;
    await clicar(botoes(c, /Tentar de novo/).slice(-1)[0]); // retry do bloco de avaliações
    expect(c.textContent).toContain("O que os gestores estão achando");
    expect(c.textContent).not.toContain("Não foi possível carregar os dados");
    desmontar();
  });

  test("avaliações: média, 3 recentes, identidade oculta, tempos relativos e ver todas", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("O que os gestores estão achando");
    expect(c.textContent).toContain("4,4"); // (5+4+5+3+5)/5 localizado pt-BR (v1.119)
    expect(c.textContent).toContain("5 avaliações");
    expect(c.textContent).toContain("Organizou nossa pelada");
    expect(c.textContent).toContain("hoje");
    expect(c.textContent).toContain("há 1 dia");
    expect(c.textContent).toContain("há 10 dias");
    expect(c.textContent).toContain("Gestor de time amador");
    expect(c.textContent).toContain("identidade não divulgada");
    expect(c.textContent).not.toContain("Sorteio justo");
    // escudo da avaliação quebrada some sem quebrar o bloco
    const imgAv = [...c.querySelectorAll("img")].find(i => i.getAttribute("src") === "https://exemplo.com/av1.png");
    act(() => { imgAv.dispatchEvent(new Event("error")); });
    expect(imgAv.style.display).toBe("none");
    await clicar(botao(c, /Ver todas as 5 avaliações/));
    expect(c.textContent).toContain("Sorteio justo toda semana.");
    expect(c.textContent).toContain("Bom, mas quero mais relatórios.");
    desmontar();
  });

  test("menos de 3 avaliações: bloco escondido", async () => {
    mockFetch({ avals: AVALS().slice(0, 2) });
    const { container: c, desmontar } = await montar();
    expect(c.textContent).not.toContain("O que os gestores estão achando");
    expect(cardTime(c, "Real FC")).toBeTruthy();
    desmontar();
  });

  test("troca de idioma no seletor traduz a home (EN) e volta (PT)", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await clicar(porAria(c, "EN — English"));
    await flush(); await flush();
    expect([...c.querySelectorAll("input")].some(i => /Search team by name/.test(i.placeholder || ""))).toBe(true);
    expect(sessionStorage.getItem("nerd_idioma")).toBe("en");
    await clicar(porAria(c, "PT — Português"));
    await flush();
    expect([...c.querySelectorAll("input")].some(i => /Buscar time pelo nome/.test(i.placeholder || ""))).toBe(true);
    desmontar();
  });

  test("paginação da lista pública: 1000 + resto busca a página seguinte", async () => {
    const muitosCampos = Array.from({ length: 1000 }, (_, i) => ({ id_campo: 1000 + i, nome: `Campo ${i}` }));
    let pagina = 0;
    mockFetch({}, (u) => {
      if (u.includes("campo?")) { pagina += 1; return pagina === 1 ? muitosCampos : [{ id_campo: 5, nome: "Arena Central" }]; }
      return undefined;
    });
    const { container: c, desmontar } = await montar();
    expect(pagina).toBe(2);
    expect(chamadas().some(x => x.url.includes("campo?") && x.url.includes("offset=1000"))).toBe(true);
    expect(c.textContent).toContain("Arena Central"); // veio da 2ª página
    desmontar();
  });
});

// ══ Visão pública do time: abas ══════════════════════════════════
describe("visão pública do time (v1.95)", () => {
  test("visão geral: números da temporada, último/próximo jogo, artilharia e assistências com empate", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    // jogadas: 3 (V,E,D) — cancelada fora; pontos 4; gols 4x4; aprov 44%
    expect(c.textContent).toContain("44%");
    expect(c.textContent).toContain("Último Jogo");
    expect(c.textContent).toContain("Rival 3 FC");
    expect(c.textContent).toContain("1 × 1");
    expect(c.textContent).toContain("Empate");
    expect(c.textContent).toContain("Próximo Jogo");
    expect(c.textContent).toContain("Rival 5 FC");
    expect(c.textContent).toContain("Aguardando");
    expect(c.textContent).toContain("Artilheiros");
    expect(c.textContent).toContain("Zé Craque");
    expect(c.textContent).toContain("Assistências");
    expect(c.textContent).toContain("Duda Melo");
    // identidade da temporada
    expect([...c.querySelectorAll("img")].some(i => i.alt === "Escudo")).toBe(true);
    expect(c.textContent).toContain("Uniforme 1");
    expect(c.textContent).toContain("Uniforme 2");
    expect(c.textContent).not.toContain("Uniforme 3");
    desmontar();
  });

  test("visão geral vazia: nenhum jogo, sem agendados, aprov 0%", async () => {
    mockFetch({ partidas101: [], stats: [] });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    expect(c.textContent).toContain("Nenhum jogo realizado ainda");
    expect(c.textContent).toContain("Sem jogos agendados");
    expect(c.textContent).toContain("0%");
    desmontar();
  });

  test("próximo jogo sem adversário mostra A definir; último sem campo não inventa local", async () => {
    mockFetch({
      partidas101: [
        partida(1, -7, { gols_marcados: 2, gols_sofridos: 0, campo: null, id_campo: null, adversario: null, id_adversario: null }),
        partida(2, 7, { adversario: null, id_adversario: null, campo: null, id_campo: null }),
      ],
    });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    expect(c.textContent).toContain("Adversário não informado");
    expect(c.textContent).toContain("A definir");
    expect(c.textContent).toContain("Vitória");
    desmontar();
  });

  test("troca de temporada recarrega os dados da escolhida", async () => {
    mockFetch({ partidasOutras: [partida(9, -30, { id_temporada: 100, gols_marcados: 7, gols_sofridos: 0, adversario: { nome: "Antigo FC" } })] });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    const sel = porAria(c, "Selecionar temporada");
    expect(sel.value).toBe("101");
    selecionar(sel, "100");
    await flush();
    expect(c.textContent).toContain("Antigo FC");
    expect(c.textContent).toContain("7 × 0");
    expect(chamadas().some(x => x.url.includes("partida?id_temporada=eq.100"))).toBe(true);
    selecionar(sel, "101");
    await flush();
    expect(c.textContent).toContain("Rival 3 FC");
    desmontar();
  });

  test("temporada padrão: futura mais próxima quando nenhuma contém hoje; passada mais recente no fim", async () => {
    const temporadas = { 1: [
      { id_temporada: 201, id_time: 1, nome: "Futura Longe", data_inicio: soDia(90), data_fim: soDia(200), publico: true },
      { id_temporada: 200, id_time: 1, nome: "Futura Perto", data_inicio: soDia(30), data_fim: soDia(80), publico: true },
    ] };
    mockFetch({ temporadas, partidasOutras: [] });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    expect(porAria(c, "Selecionar temporada").value).toBe("200");
    desmontar();

    const passadas = { 1: [
      { id_temporada: 301, id_time: 1, nome: "Antiga", data_inicio: soDia(-900), data_fim: soDia(-700), publico: true },
      { id_temporada: 300, id_time: 1, nome: "Recente", data_inicio: soDia(-400), data_fim: soDia(-100), publico: true },
    ] };
    window.history.replaceState(null, "", "/");
    mockFetch({ temporadas: passadas, partidasOutras: [] });
    const segundo = await montar();
    await abrirTime(segundo.container);
    expect(porAria(segundo.container, "Selecionar temporada").value).toBe("300");
    segundo.desmontar();
  });

  test("time sem temporada pública: mensagem propria, sem spinner eterno (v1.126 M7)", async () => {
    mockFetch({ temporadas: { 1: [] } });
    const { container: c, desmontar } = await montar();
    await clicar(cardTime(c, "Real FC"));
    expect(c.textContent).toContain("ainda não tem uma temporada pública");
    expect(c.textContent).not.toContain("Carregando");
    desmontar();
  });

  test("calendário: abre em pendentes (com procurando), filtros contam e alternam", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await irAba(c, /Calendário/);
    expect(c.textContent).toContain("Pendentes (2)");
    expect(c.textContent).toContain("Jogados (3)");
    expect(c.textContent).toContain("Todos (6)");
    expect(c.textContent).toContain("🔍 Procurando adversário"); // futuro sem adversário
    expect(c.textContent).toContain("2 partidas exibidas");
    await clicar(botao(c, /Jogados \(3\)/));
    expect(c.textContent).toContain("Rival 1 FC");
    expect(c.textContent).toContain("3 × 1");
    expect(c.textContent).toContain("Vitória");
    expect(c.textContent).toContain("Derrota");
    await clicar(botao(c, /^Todos \(6\)$/));
    expect(c.textContent).toContain("Cancelado");
    expect(c.textContent).toContain("6 partidas exibidas");
    await clicar(botao(c, /^Em Casa$/));
    expect(c.textContent).not.toContain("Rival 2 FC"); // fora
    await clicar(botao(c, /^Fora$/));
    expect(c.textContent).toContain("Rival 2 FC");
    expect(c.textContent).not.toContain("Rival 1 FC");
    desmontar();
  });

  test("ficha da partida: gols detalhados (pênalti, GC, gol contra a favor), titulares/reservas/capitão", async () => {
    mockFetch({
      participacoes: [
        { id_participacao: 1, id_jogador: 9, camisa: 9, titular: "S", capitao: "S", jogador: { nome: "José Craque", apelido: "Zé", camisa: 9, foto_url: "https://exemplo.com/ze.png" }, posicao: { nome: "Ataque" } },
        { id_participacao: 2, id_jogador: 7, camisa: 7, titular: "S", capitao: "N", jogador: { nome: "Beto Silva", apelido: "Beto", camisa: 7, foto_url: null }, posicao: { nome: "Defesa" } },
        { id_participacao: 3, id_jogador: 1, camisa: 1, titular: "N", capitao: "N", jogador: { nome: "Caio Reis", apelido: null, camisa: 1, foto_url: null }, posicao: { nome: "Goleiro" } },
      ],
      golsFicha: [
        { id_gol: 1, periodo: 1, minuto: 10, penalti: "S", gol_contra: "N", participacao: { id_jogador: 9, jogador: { nome: "José Craque", apelido: "Zé" } } },
        { id_gol: 2, periodo: 2, minuto: 30, penalti: "N", gol_contra: "S", participacao: { id_jogador: 7, jogador: { nome: "Beto Silva", apelido: "Beto" } } },
        { id_gol: 3, periodo: 2, minuto: 40, penalti: "N", gol_contra: "N", participacao: { id_jogador: 0, jogador: null } },
      ],
    });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await irAba(c, /Calendário/);
    await clicar(botao(c, /Jogados/));
    const linha = porAria(c, "Abrir ficha da partida contra Rival 1 FC");
    mouse(linha, "mouseover"); mouse(linha, "mouseout");
    await clicar(linha);
    expect(c.textContent).toContain("Rival 1 FC");
    expect(c.textContent).toContain("3 × 1");
    expect(c.textContent).toContain("(P)");
    expect(c.textContent).toContain("(GC)");
    expect(c.textContent).toContain("Gol contra a nosso favor");
    expect(c.textContent).toContain("1° · 10'");
    expect(c.textContent).toContain("Titulares (2)");
    expect(c.textContent).toContain("Reservas (1)");
    expect(c.textContent).toContain("©");
    await clicar(botao(c, /Voltar ao Calendário/));
    expect(c.textContent).toContain("Jogados (3)");
    desmontar();
  });

  test("ficha abre por teclado; pendente não abre; modo simples mostra totais por jogador", async () => {
    mockFetch({
      participacoes: [
        { id_participacao: 1, id_jogador: 9, camisa: 9, titular: "S", capitao: "N", gols: 2, assistencias: 1, jogador: { nome: "José Craque", apelido: "Zé", camisa: 9, foto_url: null }, posicao: { nome: "Ataque" } },
        { id_participacao: 2, id_jogador: 10, camisa: 10, titular: "S", capitao: "N", gols: 0, assistencias: 2, jogador: { nome: "Duda Melo", apelido: null, camisa: 10, foto_url: null }, posicao: { nome: "Meio-Campo" } },
      ],
      golsFicha: [],
    });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await irAba(c, /Calendário/);
    // pendente: linha sem botão, clique não abre ficha
    const linhas = [...c.querySelectorAll("tbody tr")];
    await clicar(linhas[0]);
    expect(c.textContent).toContain("Pendentes (2)");
    await clicar(botao(c, /Jogados/));
    tecla(porAria(c, "Abrir ficha da partida contra Rival 2 FC"), "Enter");
    await flush();
    expect(c.textContent).toContain("2 gols · 1 assist.");
    expect(c.textContent).toContain("2 assist.");
    desmontar();
  });

  test("elenco: comissão, uniformes, grupos por ordem da posição, inativo fora, contagem de ativos", async () => {
    const jogadores = JOGADORES();
    jogadores.push(
      { id_jogador: 21, nome: "Camisa B", apelido: null, camisa: "B", id_posicao: 3, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, posicao: { nome: "Ataque", ordem: 9 } },
      { id_jogador: 22, nome: "Camisa A", apelido: null, camisa: "A", id_posicao: 3, data_inicio: "2020-01-01", data_fim: null, id_time: 1, foto_url: null, posicao: { nome: "Ataque", ordem: 9 } },
    );
    mockFetch({ jogadores });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await irAba(c, /Elenco/);
    expect(c.textContent).toContain("Prof. Carlos");
    expect(c.textContent).toContain("Dona Maria");
    expect(c.textContent).toContain("Uniformes");
    expect(c.textContent).toContain("Jogadores ativos");
    expect(c.textContent).toContain("José Craque"); // apelido + nome
    expect(c.textContent).not.toContain("Eva Inativa");
    const texto = c.textContent;
    expect(texto.indexOf("Goleiro")).toBeLessThan(texto.indexOf("Defesa"));
    expect(texto.indexOf("Defesa")).toBeLessThan(texto.indexOf("Ataque"));
    // jogador ativo sem posição conta nos ativos mas não aparece em grupo nenhum
    expect(texto).not.toContain("Fred Sem Posição");
    expect(texto.indexOf("Camisa A")).toBeLessThan(texto.indexOf("Camisa B"));
    desmontar();
  });

  test("estatísticas: ordena por coluna, alterna direção, posição duplicada limpa", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await irAba(c, /Estatísticas/);
    expect(c.textContent).toContain("Estatísticas dos Jogadores");
    expect(c.textContent).toContain("Defesa");
    expect(c.textContent).not.toContain("duplicada mesclada");
    const ordemNomes = () => [...c.querySelectorAll("tbody tr")].map(tr => tr.querySelector(".td-titulo").textContent);
    expect(ordemNomes()[0]).toBe("Zé Craque"); // gols desc
    await clicar(porAria(c, "Ordenar por Gols"));
    expect(ordemNomes()[0]).toBe("Duda Melo"); // asc: 0 gols primeiro (empate estável)
    await clicar(porAria(c, "Ordenar por Assist."));
    expect(["Beto Silva", "Duda Melo"]).toContain(ordemNomes()[0]); // 4 assist desc
    const linhaStat = c.querySelector("tbody tr");
    mouse(linhaStat, "mouseover"); mouse(linhaStat, "mouseout");
    await clicar(porAria(c, "Ordenar por Jogador"));
    expect(c.textContent).toContain("PJ=Partidas");
    desmontar();
  });

  test("gols: detalhado + simples, badges GC/P, assistente, filtro por partida, cancelada fora", async () => {
    mockFetch({
      golsPublicos: [
        { id_gol: 1, periodo: 1, minuto: 10, gol_contra: "N", penalti: "S", id_partida: 1, data_partida: dia(-21), adversario: "Rival 1 FC", jogador: "Zé", camisa: 9, assistente: "Beto" },
        { id_gol: 2, periodo: 2, minuto: 30, gol_contra: "S", penalti: "N", id_partida: 1, data_partida: dia(-21), adversario: "Rival 1 FC", jogador: "Beto", camisa: 7, assistente: null },
        { id_gol: 3, periodo: 1, minuto: 5, gol_contra: "N", penalti: "N", id_partida: 4, data_partida: dia(-3), adversario: "Rival 4 FC", jogador: "Fantasma", camisa: 9, assistente: null },
      ],
      partsSimples: [
        { id_partida: 3, id_jogador: 9, gols: 1, assistencias: 0, gols_contra: 0, camisa: 9, jogador: { nome: "José Craque", apelido: "Zé", camisa: 9 } },
        { id_partida: 3, id_jogador: 0, gols: 1, assistencias: 0, gols_contra: 0, camisa: 0, jogador: null },
      ],
    });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await irAba(c, /^⚽Gols$/);
    expect(c.textContent).toContain("Todos os jogos (4 gols)");
    expect(c.textContent).not.toContain("Fantasma"); // partida cancelada
    expect(c.textContent).toContain("🅰️ Beto");
    expect(c.textContent).toContain("Gol contra a nosso favor");
    expect(c.textContent).toContain("4 gols exibidos");
    const linhaGol = c.querySelector("tbody tr");
    mouse(linhaGol, "mouseover"); mouse(linhaGol, "mouseout");
    const sel = porAria(c, "Filtrar:");
    selecionar(sel, "1");
    await flush();
    expect(c.textContent).toContain("2 gols exibidos");
    expect(c.textContent).not.toContain("Gol contra a nosso favor");
    selecionar(sel, "2"); // jogada sem gol
    await flush();
    expect(c.textContent).toContain("0 gols exibidos");
    desmontar();
  });

  test("compartilhar com navigator.share; abortar não mostra erro", async () => {
    mockFetch();
    const share = jest.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await clicar(botao(c, /Compartilhar/));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({
      title: "Real FC", url: expect.stringContaining("?time=1"),
    }));
    expect(c.textContent).toContain("Link compartilhado");
    share.mockImplementation(async () => { const e = new Error("abort"); e.name = "AbortError"; throw e; });
    await clicar(botao(c, /Compartilhar/));
    expect(c.textContent).not.toContain("Não deu para compartilhar");
    desmontar();
  });

  test("compartilhar sem share copia link; falha do clipboard avisa", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirTime(c);
    await clicar(botao(c, /Compartilhar/));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining("?time=1"));
    expect(c.textContent).toContain("Link do time copiado");
    navigator.clipboard.writeText.mockImplementation(async () => { throw new Error("negado"); });
    await clicar(botao(c, /Compartilhar/));
    expect(c.textContent).toContain("Não deu para compartilhar. Tente de novo.");
    desmontar();
  });
});

// ══ Turma fechada (visão própria) ════════════════════════════════
describe("turma fechada pública (v1.95)", () => {
  const TURMA = {
    turmaAprov: [
      { id_time_interno: 1, nome: "Time Azul", cor: "#1565C0", jogos: 10, vitorias: 6, empates: 2, derrotas: 2, gols_pro: 30, gols_contra: 18, aproveitamento: 67 },
      { id_time_interno: 2, nome: "Time Vermelho", cor: null, jogos: 10, vitorias: 2, empates: 2, derrotas: 6, gols_pro: 18, gols_contra: 30, aproveitamento: 27 },
    ],
    turmaJogs: [
      { id_jogador: 1, nome: "Ana Souza", apelido: "Ana", camisa: 9, presencas: 10, gols: 12, assistencias: 3, gols_contra: 0, amarelos: 1, vermelhos: 0, media_gols: 1.2 },
      { id_jogador: 2, nome: "Bia Lima", apelido: null, camisa: 7, presencas: 9, gols: 12, assistencias: 8, gols_contra: 1, amarelos: 0, vermelhos: 0, media_gols: 1.33 },
      { id_jogador: 3, nome: "Cris Reis", apelido: "Cris", camisa: 5, presencas: 8, gols: 4, assistencias: 8, gols_contra: 0, amarelos: 2, vermelhos: 1, media_gols: 0.5 },
      { id_jogador: 4, nome: "Dani Melo", apelido: null, camisa: 3, presencas: 7, gols: 1, assistencias: 1, gols_contra: 0, amarelos: 0, vermelhos: 0, media_gols: 0.14 },
      { id_jogador: 5, nome: "Eva Prado", apelido: null, camisa: 2, presencas: 6, gols: 0, assistencias: 0, gols_contra: 0, amarelos: 0, vermelhos: 0, media_gols: 0 },
    ],
    goleadas: [
      { id_encontro_jogo: 1, data: dia(-7), nome_a: "Time Azul", cor_a: "#1565C0", nome_b: "Time Vermelho", cor_b: null, placar_a: 8, placar_b: 1 },
      { id_encontro_jogo: 2, data: null, nome_a: "Time Vermelho", cor_a: null, nome_b: "Time Azul", cor_b: "#1565C0", placar_a: 6, placar_b: 0 },
    ],
    encontros: [
      { id_encontro: 1, data: dia(-7), campo: { nome: "Ginásio Central" } },
      { id_encontro: 2, data: dia(7), campo: { nome: "Ginásio Central" } },
    ],
  };

  test("aproveitamento, rankings com empate/medalha, goleadas e encontros", async () => {
    mockFetch(TURMA);
    const { container: c, desmontar } = await montar();
    await abrirTime(c, "Turma da Sexta");
    expect(c.textContent).toContain("Último encontro");
    expect(c.textContent).toContain("Próximo encontro");
    expect(c.textContent).toContain("Ginásio Central");
    expect(c.textContent).toContain("Aproveitamento dos times internos");
    expect(c.textContent).toContain("67%");
    expect(c.textContent).toContain("30:18");
    expect(c.textContent).toContain("Artilheiros");
    expect(c.textContent).toContain("🥇"); // Ana e Bia empatadas em 12
    expect(c.textContent).toContain("Assistências");
    expect(c.textContent).toContain("Ranking de presença");
    expect(c.textContent).toContain("Média de gols por presença");
    expect(c.textContent).toContain("1.33");
    expect(c.textContent).toContain("Placares marcantes");
    expect(c.textContent).toContain("8 × 1");
    desmontar();
  });

  test("estatísticas da turma vêm dos encontros, não da view de partidas", async () => {
    mockFetch(TURMA);
    const { container: c, desmontar } = await montar();
    await abrirTime(c, "Turma da Sexta");
    await irAba(c, /Estatísticas/);
    expect(c.textContent).toContain("Ana");
    expect(c.textContent).not.toContain("Zé Craque");
    desmontar();
  });

  test("turma sem nada: mensagem de sem encontros", async () => {
    mockFetch({ turmaAprov: [], turmaJogs: [], goleadas: [], encontros: [] });
    const { container: c, desmontar } = await montar();
    await abrirTime(c, "Turma da Sexta");
    expect(c.textContent).toContain("Ainda não há encontros registrados nesta temporada.");
    desmontar();
  });

  test("turma só com encontro futuro: sem último, com próximo", async () => {
    mockFetch({ ...TURMA, encontros: [{ id_encontro: 2, data: dia(7), campo: null }] });
    const { container: c, desmontar } = await montar();
    await abrirTime(c, "Turma da Sexta");
    expect(c.textContent).toContain("Ainda não há encontros registrados");
    expect(c.textContent).toContain("Próximo encontro");
    desmontar();
  });
});

// ══ Autocadastro (modal) + login automático ══════════════════════
async function abrirModal(c) {
  await clicar(botao(c, /Quero o meu time aqui/));
  expect(c.textContent).toContain("Passo 1 de 2");
}
async function passo1Enfrenta(c, { cidade = true } = {}) {
  digitar(c.querySelector("#cad-nome-time"), "Novo Time FC");
  await clicar(botao(c, /Enfrentamos outros times/));
  selecionar(porAria(c, "Modalidade"), "1");
  if (cidade) {
    selecionar(noModal(c, "Estado"), "RS");
    await flush();
    digitar(noModal(c, "Cidade"), "porto");
    await clicar(botao(c, /Porto Alegre - RS/));
  }
  await clicar(botao(c, /Próximo/));
  expect(c.textContent).toContain("Passo 2 de 2");
}
async function passo2(c, { nome = "Maria Gestora", email = "Maria@Exemplo.com", telefone = "(51) 99999-0000", senha = "senha123" } = {}) {
  if (nome !== null) digitar(c.querySelector("#cad-nome-resp"), nome);
  if (email !== null) digitar(c.querySelector("#cad-email"), email);
  if (telefone !== null) digitar(c.querySelector("#cad-telefone"), telefone);
  if (senha !== null) digitar(c.querySelector("#cad-senha"), senha);
}

describe("autocadastro (v1.95)", () => {
  test("validações do passo 1 em ordem: nome, modo de jogo, modalidade", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await clicar(botao(c, /Próximo/));
    expect(c.textContent).toContain("Nome do time é obrigatório.");
    digitar(c.querySelector("#cad-nome-time"), "Novo Time FC");
    expect(c.textContent).not.toContain("Nome do time é obrigatório."); // corrigir limpa o erro
    await clicar(botao(c, /Próximo/));
    expect(c.textContent).toContain("Escolha como seu time joga.");
    await clicar(botao(c, /Enfrentamos outros times/));
    await clicar(botao(c, /Próximo/));
    expect(c.textContent).toContain("Escolha a modalidade.");
    // modalidades sem duplicar e sem turma fechada na lista
    const opcoes = [...porAria(c, "Modalidade").options].map(o => o.textContent);
    expect(opcoes.filter(o => /futebol de campo/i.test(o))).toHaveLength(1);
    expect(opcoes).not.toContain("Turma Fechada");
    desmontar();
  });

  test("jogamos entre nós: exige modalidade da turma e grava tipo turma + subtipo", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    digitar(c.querySelector("#cad-nome-time"), "Pelada da Firma");
    await clicar(botao(c, /Jogamos entre nós/));
    await clicar(botao(c, /Próximo/));
    expect(c.textContent).toContain("Escolha a modalidade da turma");
    selecionar(porAria(c, "Qual a modalidade da turma?"), "2"); // Futsal
    await clicar(botao(c, /Próximo/));
    await passo2(c);
    expect(c.textContent).toContain("Turma Fechada"); // resumo mostra o tipo
    await clicar(botao(c, /Criar meu time agora/));
    const envio = escritas().find(x => x.url.includes("criar-time-self"));
    expect(envio.corpo).toMatchObject({ nome_time: "Pelada da Firma", id_tipo_time: 4, id_subtipo: 2 });
    expect(c.textContent).toContain("Seu time está no ar!");
    desmontar();
  });

  test("cidade encadeada: sem UF desabilitada, busca sem resultado, trocar UF limpa", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    const inputCidade = noModal(c, "Cidade");
    expect(inputCidade.disabled).toBe(true);
    expect(inputCidade.placeholder).toContain("Escolha o estado primeiro");
    selecionar(noModal(c, "Estado"), "RS");
    await flush();
    digitar(inputCidade, "cidade que nao existe");
    expect(c.textContent).toContain("Nenhuma cidade com esse nome neste estado.");
    digitar(inputCidade, "canoas");
    await clicar(botao(c, /Canoas - RS/));
    expect(inputCidade.value).toBe("Canoas");
    selecionar(noModal(c, "Estado"), "SP");
    await flush();
    expect(inputCidade.value).toBe("");
    digitar(inputCidade, "sao paulo"); // sem acento acha São Paulo
    expect(botao(c, /São Paulo - SP/)).toBeTruthy();
    desmontar();
  });

  test("fechar limpo fecha; sujo pede descarte (continuar e descartar); Escape idem", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await clicar(porAria(c, "Fechar"));
    expect(c.querySelector('[role="dialog"]')).toBeNull();
    await abrirModal(c);
    digitar(c.querySelector("#cad-nome-time"), "Rascunho FC");
    await clicar(porAria(c, "Fechar"));
    expect(c.textContent).toContain("descarta as alterações");
    await clicar(botao(c, /Continuar editando/));
    expect(c.querySelector("#cad-nome-time").value).toBe("Rascunho FC");
    tecla(document, "Escape");
    await flush();
    expect(c.textContent).toContain("descarta as alterações");
    await clicar(botao(c, /^Descartar alterações$/));
    expect(c.querySelector('[role="dialog"]')).toBeNull();
    desmontar();
  });

  test("validações do passo 2: responsável, e-mail, telefone, senha; mostrar senha; voltar", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await passo1Enfrenta(c);
    expect(c.textContent).toContain("Porto Alegre - RS"); // resumo
    expect(c.textContent).toContain("Futebol de Campo");
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("Nome do responsável é obrigatório.");
    digitar(c.querySelector("#cad-nome-resp"), "Maria Gestora");
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("E-mail é obrigatório.");
    digitar(c.querySelector("#cad-email"), "maria-sem-arroba");
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("E-mail inválido.");
    digitar(c.querySelector("#cad-email"), "maria@exemplo.com");
    digitar(c.querySelector("#cad-telefone"), "9999");
    digitar(c.querySelector("#cad-senha"), "senha123");
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("Telefone inválido");
    digitar(c.querySelector("#cad-telefone"), "51999990000");
    digitar(c.querySelector("#cad-senha"), "soletraaa");
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("pelo menos 8 caracteres, com letra e número");
    // mostrar/ocultar senha
    const inputSenha = c.querySelector("#cad-senha");
    expect(inputSenha.type).toBe("password");
    await clicar(porAria(c, "Mostrar senha"));
    expect(inputSenha.type).toBe("text");
    await clicar(porAria(c, "Ocultar senha"));
    expect(inputSenha.type).toBe("password");
    const hp = c.querySelector('input[name="website"]');
    digitar(hp, "http://spam.exemplo");
    expect(hp.value).toBe("http://spam.exemplo");
    // voltar preserva o passo 1
    await clicar(botao(c, /← Voltar/));
    expect(c.textContent).toContain("Passo 1 de 2");
    expect(c.querySelector("#cad-nome-time").value).toBe("Novo Time FC");
    expect(escritas().filter(x => x.url.includes("criar-time-self"))).toHaveLength(0);
    desmontar();
  });

  test("sucesso: payload limpo, login automático grava sessão e entra no painel", async () => {
    jest.useFakeTimers();
    mockFetch();
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await passo1Enfrenta(c);
    await passo2(c);
    expect(c.querySelector("#cad-telefone").value).toBe("51999990000"); // máscara só dígitos
    await clicar(botao(c, /Criar meu time agora/));
    const envio = escritas().find(x => x.url.includes("criar-time-self"));
    expect(envio.corpo).toMatchObject({
      nome_time: "Novo Time FC", id_tipo_time: 1, id_subtipo: null,
      cidade: "Porto Alegre - RS", id_cidade: 10, nome_responsavel: "Maria Gestora",
      email: "maria@exemplo.com", telefone: "51999990000", hp: "",
    });
    expect(typeof envio.corpo.t0).toBe("number");
    const login = escritas().find(x => x.url.includes("auth/v1/token"));
    expect(login.corpo).toEqual({ email: "maria@exemplo.com", password: "senha123" });
    expect(sessionStorage.getItem("ndc_token")).toBe("tok-novo");
    expect(sessionStorage.getItem("ndc_refresh")).toBe("ref-novo");
    expect(c.textContent).toContain("Seu time está no ar!");
    expect(c.textContent).toContain("Entrando no painel do seu time");
    desmontar();
  });

  test("sucesso sem token (ou login falhando) limpa sessão antiga, não carrega demo", async () => {
    jest.useFakeTimers();
    sessionStorage.setItem("ndc_token", "tok-demo");
    sessionStorage.setItem("ndc_refresh", "ref-demo");
    mockFetch({ token: {} });
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await passo1Enfrenta(c, { cidade: false });
    await passo2(c, { telefone: null });
    await clicar(botao(c, /Criar meu time agora/));
    expect(sessionStorage.getItem("ndc_token")).toBeNull();
    expect(sessionStorage.getItem("ndc_refresh")).toBeNull();
    expect(c.textContent).toContain("Seu time está no ar!");
    desmontar();

    sessionStorage.setItem("ndc_token", "tok-demo");
    mockFetch({ token: { __throw: new Error("Failed to fetch") } });
    const segundo = await montar();
    await abrirModal(segundo.container);
    await passo1Enfrenta(segundo.container, { cidade: false });
    await passo2(segundo.container, { telefone: null });
    await clicar(botao(segundo.container, /Criar meu time agora/));
    expect(sessionStorage.getItem("ndc_token")).toBeNull();
    segundo.desmontar();
  });

  test("fallback pendente: solicitação enviada com aviso de spam e fechar", async () => {
    mockFetch({ criarTime: { success: true, fallback: true } });
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await passo1Enfrenta(c, { cidade: false });
    await passo2(c);
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("Solicitação enviada!");
    expect(c.textContent).toContain("Novo Time FC");
    expect(c.textContent).toContain("Maria@Exemplo.com");
    expect(c.textContent).toContain("procure no SPAM");
    expect(escritas().some(x => x.url.includes("auth/v1/token"))).toBe(false);
    await clicar(botao(c, /^Fechar$/));
    expect(c.querySelector('[role="dialog"]')).toBeNull();
    desmontar();
  });

  test.each([
    [{ success: false, error: "User already registered", __status: 409 }, "Confira o e-mail e a senha"],
    [{ success: false, error: "rate limit exceeded", __status: 429 }, "Muitas tentativas"],
    [{ success: false, error: "password too short", __status: 422 }, "Senha fraca"],
    [{ success: false, error: "qualquer outra coisa", __status: 500 }, "O servidor não respondeu"],
    [{ success: false, error: "erro estranho", __status: 400 }, "Confira os dados e tente de novo"],
  ])("erro da Edge vira mensagem amigável, nunca crua: %s", async (respostaEdge, trecho) => {
    mockFetch({ criarTime: respostaEdge });
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await passo1Enfrenta(c, { cidade: false });
    await passo2(c);
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain(trecho);
    expect(c.textContent).not.toContain(respostaEdge.error);
    expect(c.textContent).toContain("Passo 2 de 2"); // continua no formulário
    desmontar();
  });

  test("falha de rede no envio: mensagem de servidor, formulário preservado", async () => {
    mockFetch({}, (u) => (u.includes("criar-time-self") ? { __throw: new Error("Failed to fetch") } : undefined));
    const { container: c, desmontar } = await montar();
    await abrirModal(c);
    await passo1Enfrenta(c, { cidade: false });
    await passo2(c);
    await clicar(botao(c, /Criar meu time agora/));
    expect(c.textContent).toContain("O servidor não respondeu agora");
    expect(c.textContent).not.toContain("Failed to fetch");
    expect(c.querySelector("#cad-email").value).toBe("Maria@Exemplo.com");
    desmontar();
  });

  test("CTA do rodapé também abre o cadastro", async () => {
    mockFetch();
    const { container: c, desmontar } = await montar();
    await clicar(botao(c, /Cadastrar meu Time/));
    expect(c.textContent).toContain("Passo 1 de 2");
    desmontar();
  });
});

// ══ Deep link, manutenção e erros de entrada ═════════════════════
describe("deep link e manutenção (v1.95)", () => {
  test("?time= válido abre direto na visão pública do time", async () => {
    window.history.replaceState(null, "", "/?time=1");
    mockFetch();
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Real FC");
    expect(c.textContent).toContain("Visão Geral");
    expect(window.location.search).toBe("?time=1");
    desmontar();
  });

  test("?time= inexistente avisa sem culpar a rede e OK dispensa", async () => {
    window.history.replaceState(null, "", "/?time=999");
    mockFetch();
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Esse link de time não foi encontrado");
    expect(cardTime(c, "Real FC")).toBeTruthy(); // home segue utilizável
    await clicar(botao(c, /^OK$/));
    expect(c.textContent).not.toContain("Esse link de time não foi encontrado");
    desmontar();
  });

  test("?time= com falha de rede diz que não conferiu (não 'não encontrado')", async () => {
    window.history.replaceState(null, "", "/?time=1");
    mockFetch({}, (u) => (u.includes("/time?") && u.includes("id_time=eq.1") && u.includes("select=id_time,nome")
      ? { __throw: new Error("Load failed") } : undefined));
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Não foi possível conferir seu acesso agora");
    expect(c.textContent).not.toContain("Esse link de time não foi encontrado");
    expect(c.textContent).not.toContain("Load failed");
    await clicar(botao(c, /^OK$/));
    expect(cardTime(c, "Real FC")).toBeTruthy();
    desmontar();
  });

  test("?cadastro=1 abre o modal direto e fechar limpa o parâmetro", async () => {
    window.history.replaceState(null, "", "/?cadastro=1");
    mockFetch();
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Passo 1 de 2");
    expect(window.location.search).toBe("?cadastro=1");
    await clicar(porAria(c, "Fechar"));
    expect(c.querySelector('[role="dialog"]')).toBeNull();
    expect(window.location.search).toBe("");
    desmontar();
  });

  test("manutenção ligada mostra a tela de manutenção", async () => {
    mockFetch({ config: { cadastro_time_ativo: "true", filtro_data_publico_ativo: "true", sistema_manutencao: "true" } });
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Sistema em Manutenção");
    expect(c.textContent).toContain("nerddocampo.com.br");
    expect(cardTime(c, "Real FC")).toBeFalsy();
    desmontar();
  });

  test("erro ao conferir manutenção não trava a home nem finge manutenção (v1.115 B-T6)", async () => {
    mockFetch({}, (u) => (u.includes("sistema_manutencao") ? { __erro: "boom", status: 503 } : undefined));
    const { container: c, desmontar } = await montar();
    // vitrine renderiza (consulta auxiliar nao e ponto unico de falha)
    expect(c.textContent).not.toContain("Sistema em Manutenção");
    expect(c.textContent).not.toContain("Não foi possível conferir seu acesso agora");
    desmontar();
  });

  test("resposta não-lista da home não quebra a tela (erro tratado)", async () => {
    mockFetch({}, (u) => (u.includes("/time?") && !u.includes("id_time=eq.") ? { __erro: "permission denied", status: 403 } : undefined));
    const { container: c, desmontar } = await montar();
    expect(c.textContent).toContain("Não foi possível carregar os times agora");
    expect(c.textContent).not.toContain("permission denied");
    desmontar();
  });
});

/**
 * v1.109 medios da auditoria v1.108 (telas M-1/M-2/M-3 + cruzamento M2):
 * - opt-in pessoal editavel mesmo sem editar/ver Meu Time (demo nao);
 * - guarda unica sair-sem-salvar: irPara/trocarTime/Voltar/Sair/
 *   beforeunload, confirmacao estilizada (sem window.confirm);
 * - testes reais nos arquivos fracos (Conheca, acompanhar,
 *   modalAcessivel) p/ sustentar a trava de cobertura por arquivo.
 */
import React, { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { ConfigTime, ContatoAdmins } from "./admin/configuracao";
import AdminAppCompleto from "./Admin";
import Conheca from "./Conheca";
import { TourBoasVindas, EscolherModoGol, AniversariantesDoMes, PaginaDicas, PaginaAjuda, PaginaIndique, DicasDoDia } from "./admin/acompanhar";
import { useModalAcessivel, elementosFocaveis } from "./modalAcessivel";
import { limparTokensSessao } from "./admin/compartilhado";
import { assentar, esperarAte } from "./espera-teste";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
async function montar(elemento, comIdioma = true) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(comIdioma ? <IdiomaProvider>{elemento}</IdiomaProvider> : elemento); });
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
  expect(input).toBeTruthy();
  const proto = input.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}
function campoPorLabel(c, re) {
  const label = [...c.querySelectorAll("label")].find(l => re.test(l.textContent));
  expect(label).toBeTruthy();
  return c.querySelector(`[id="${label.htmlFor}"]`);
}
const jwt = (email) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none" })}.${b64({ email, sub: "u1" })}.assinatura`;
};
const TIME = {
  id_time: 1, nome: "Time Real FC", telefone: "51999998888", escudo_url: null,
  id_campo: 1, id_cidade_sede: 1, id_tipo_time: 1, id_subtipo: null,
  valor_mensalidade: 50, saldo_inicial: 100, data_fundacao: "2020-01-01",
  numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45,
  permite_acrescimos: "S", tecnico: null, presidente: null, vice_presidente: null,
  financeiro: null, vice_financeiro: null, marca_jogos: null, resp_redes_sociais: null,
  resp_eventos: null, raio_busca_km: 50, observacoes: null, publico: true,
  modo_gol: "detalhado", status: "Ativo",
};
const TIPOS = [
  { id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", numero_titulares: 11, quantidade_periodos: 2, minutos_padrao_periodo: 45, permite_acrescimos: "S", eh_turma_fechada: false },
];
const VINCULO_CONTATO = { role: "admin", telefone: "51999998888", aceita_contato: true, canal_contato: "whatsapp" };

// fetch generico do painel/config: contato ligado, resto minimo.
function mockBase(opcoes = {}) {
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url); const metodo = (opts.method || "GET").toUpperCase();
    if (u.includes("auth/v1/token")) return respostaJson({ access_token: jwt(opcoes.email || "gestor@exemplo.com"), refresh_token: "r", user: { id: "u1", email: opcoes.email || "gestor@exemplo.com" } });
    if (u.includes("auth/v1/logout")) return respostaJson({});
    if (u.includes("auth/v1/user")) return respostaJson({ id: "u1", email: opcoes.email || "gestor@exemplo.com" });
    if (u.includes("config_sistema")) return respostaJson([{ valor: "false" }]);
    if (u.includes("rpc/definir_contato_admin")) return respostaJson({ ok: true });
    if (u.includes("usuario_time?") && u.includes("aceita_contato")) return respostaJson([VINCULO_CONTATO]);
    if (u.includes("usuario_time?")) return respostaJson(opcoes.vinculos ?? [{
      id: 1, user_id: "u1", id_time: 1, role: "admin", deve_trocar_senha: false,
      eh_dono: opcoes.ehDono !== false,
      time: { id_time: 1, nome: "Time Real FC", status: "Ativo", id_tipo_time: 1, publico: true },
    }]);
    if (u.includes("usuario_permissao?")) return respostaJson(opcoes.permissoes ?? []);
    if (u.includes("rpc/time_admin")) {
      const corpo = opts.body ? JSON.parse(opts.body) : {};
      return respostaJson({ ...TIME, id_time: corpo.p_id_time || 1, nome: corpo.p_id_time === 2 ? "Segundo FC" : "Time Real FC" });
    }
    if (u.includes("rpc/temporadas_admin")) return respostaJson([{ id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31", publico: true }]);
    if (u.includes("rpc/aniversariantes_time")) return respostaJson(opcoes.aniversariantes ?? []);
    if (u.includes("rpc/")) return respostaJson([]);
    if (u.includes("mensalidade_vigencia")) return respostaJson([{ ano_inicio: 2026, mes_inicio: 1, valor: 50, origem: "inicial" }]);
    if (u.includes("solicitacao_admin")) return respostaJson([]);
    if (u.includes("campo?")) return respostaJson([{ id_campo: 1, nome: "Campo Central", endereco: "Rua Um", id_cidade: 1, data_fim: null, observacoes: null, id_time: 1, link_local: null }]);
    if (u.includes("cidade?")) return respostaJson([{ id_cidade: 1, nome: "Cidade Sede", estado: "RS" }]);
    if (u.includes("tipo_time")) return respostaJson(TIPOS);
    if (u.includes("posicao?")) return respostaJson([{ id_tipo_time: 1, nome: "Goleiro", data_fim: null }]);
    if (u.includes("time?id_time=") && metodo === "PATCH") return respostaJson([TIME]);
    if (metodo !== "GET") return respostaJson([]);
    return respostaJson([]);
  });
}
const chamadasRpcContato = () => global.fetch.mock.calls
  .filter(([u]) => String(u).includes("rpc/definir_contato_admin"))
  .map(([, o]) => JSON.parse(o.body));

describe("M-1 opt-in sempre editavel pelo proprio admin (v1.109)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); limparTokensSessao(); });
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("ConfigTime somente leitura: config travada, contato desliga e salva", async () => {
    mockBase();
    // token vive no modulo compartilhado: login real primeiro p/ sessao valer
    localStorage.setItem("ndc_tour_visto", "1");
    window.history.replaceState(null, "", "/admin");
    const login = await montar(<AdminAppCompleto />, false);
    await esperarAte(() => login.container.querySelector('input[type="email"]'), { descricao: "login" });
    digitar(login.container.querySelector('input[type="email"]'), "gestor@exemplo.com");
    digitar(login.container.querySelector('input[type="password"]'), "senha-do-gestor");
    await clicar(botao(login.container, /^Entrar$/));
    await esperarAte(() => botoes(login.container, /Meu Time/).length > 0, { descricao: "menu" });
    login.desmontar();
    const { container, desmontar } = await montar(
      <ConfigTime idTime={1} show={jest.fn()} readOnly onPendenteSemSalvar={jest.fn()} />);
    expect(campoPorLabel(container, /Nome do Time/).disabled).toBe(true);
    await esperarAte(() => container.querySelector('button[role="switch"][aria-label*="Aceito"]'), { descricao: "switch contato" });
    const sw = container.querySelector('button[role="switch"][aria-label*="Aceito"]');
    expect(sw).toBeTruthy();
    expect(sw.disabled).toBe(false);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await clicar(sw); // desligar salva na hora
    expect(chamadasRpcContato()).toEqual([
      // v1.114: desligar grava so aceita=false (null preserva canal/telefone)
      expect.objectContaining({ p_id_time: 1, p_aceita: false, p_canal: null, p_telefone: null }),
    ]);
    desmontar();
  });

  test("demo nao ve a secao de contato", async () => {
    mockBase({ email: "vemtestar@nerddocampo.com.br" });
    sessionStorage.setItem("ndc_token", jwt("vemtestar@nerddocampo.com.br"));
    const { container, desmontar } = await montar(<ContatoAdmins idTime={1} show={jest.fn()} />);
    expect(container.textContent).not.toContain("Aceito ser chamado");
    desmontar();
  });

  test("sem ver Meu Time: menu ganha Contato e revogar funciona", async () => {
    mockBase({
      ehDono: false,
      permissoes: [
        { modulo: "inicio", pode_ver: true, pode_editar: false },
        { modulo: "partidas", pode_ver: true, pode_editar: false },
      ],
    });
    localStorage.setItem("ndc_tour_visto", "1");
    window.history.replaceState(null, "", "/admin");
    const { container, desmontar } = await montar(<AdminAppCompleto />, false);
    await esperarAte(() => container.querySelector('input[type="email"]'), { descricao: "login" });
    digitar(container.querySelector('input[type="email"]'), "gestor@exemplo.com");
    digitar(container.querySelector('input[type="password"]'), "senha-do-gestor");
    await clicar(botao(container, /^Entrar$/));
    await esperarAte(() => botoes(container, /Contato de outros admins/).length > 0, { descricao: "item contato" });
    expect(botoes(container, /Meu Time/)).toHaveLength(0);
    await clicar(botoes(container, /Contato de outros admins/).find(b => b.closest("nav")));
    await esperarAte(() => container.querySelector('button[role="switch"][aria-label*="Aceito"]'), { descricao: "secao contato" });
    const sw = container.querySelector('button[role="switch"][aria-label*="Aceito"]');
    expect(sw.disabled).toBe(false);
    await clicar(sw);
    expect(chamadasRpcContato()[0]).toMatchObject({ p_aceita: false });
    desmontar();
  });
});

describe("M-2/M-3 guarda unica sair sem salvar (v1.109)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear(); limparTokensSessao();
    localStorage.setItem("ndc_tour_visto", "1");
    window.history.replaceState(null, "", "/admin");
  });
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  async function abrirMeuTimeDirty(opcoes = {}) {
    mockBase(opcoes);
    const m = await montar(<AdminAppCompleto />, false);
    await esperarAte(() => m.container.querySelector('input[type="email"]'), { descricao: "login" });
    digitar(m.container.querySelector('input[type="email"]'), "gestor@exemplo.com");
    digitar(m.container.querySelector('input[type="password"]'), "senha-do-gestor");
    await clicar(botao(m.container, /^Entrar$/));
    if (opcoes.vinculos) { // multi-time: login pede escolher; escolhe o 1
      await esperarAte(() => m.container.querySelector("select.header-time-select"), { descricao: "seletor de time" });
      digitar(m.container.querySelector("select.header-time-select"), "1");
      await assentar(m.container);
    }
    await esperarAte(() => botoes(m.container, /Meu Time/).length > 0, { descricao: "menu" });
    await clicar(botoes(m.container, /Meu Time/).find(b => b.closest("nav")));
    await esperarAte(() => campoPorLabel(m.container, /Nome do Time/), { descricao: "config" });
    digitar(campoPorLabel(m.container, /Nome do Time/), "Nome Editado Sem Salvar");
    await assentar(m.container);
    return m;
  }
  const dialogoAberto = (c) => /ainda não salvou/.test(c.textContent);
  // dialogo da guarda renderiza no topo da casca: e o primeiro Sair/Cancelar
  const btnDialogo = (c, re) => botoes(c, re)[0];

  test("irPara: cancelar fica em Meu Time, confirmar descarta e navega", async () => {
    const { container, desmontar } = await abrirMeuTimeDirty();
    await clicar(botoes(container, /Jogadores/).find(b => b.closest("nav")));
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo guarda" });
    expect(container.textContent).toContain(PT["config.sair_sem_salvar"]);
    await clicar(btnDialogo(container, /^Cancelar$/));
    expect(campoPorLabel(container, /Nome do Time/).value).toBe("Nome Editado Sem Salvar");
    await clicar(botoes(container, /Jogadores/).find(b => b.closest("nav")));
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo 2" });
    await clicar(btnDialogo(container, /^Sair$/));
    await esperarAte(() => !container.querySelector('label') || !/Nome do Time/.test(container.textContent), { descricao: "saiu" });
    expect(window.location.search).toContain("modulo=jogadores");
    desmontar();
  });

  test("Voltar do navegador (popstate): cancelar reverte a URL, confirmar sai", async () => {
    const { container, desmontar } = await abrirMeuTimeDirty();
    expect(window.location.search).toContain("modulo=time");
    await act(async () => {
      window.history.pushState(null, "", "/admin?modulo=jogadores");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo popstate" });
    await clicar(btnDialogo(container, /^Cancelar$/));
    await assentar(container);
    expect(window.location.search).toContain("modulo=time");
    expect(campoPorLabel(container, /Nome do Time/).value).toBe("Nome Editado Sem Salvar");
    await act(async () => {
      window.history.pushState(null, "", "/admin?modulo=jogadores");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo popstate 2" });
    await clicar(btnDialogo(container, /^Sair$/));
    await assentar(container);
    expect(window.location.search).toContain("modulo=jogadores");
    expect(container.textContent).not.toContain("Nome do Time");
    desmontar();
  });

  test("Sair/logout: cancelar mantem sessao, confirmar desloga", async () => {
    const { container, desmontar } = await abrirMeuTimeDirty();
    await clicar(botao(container, /^Sair$/));
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo logout" });
    await clicar(btnDialogo(container, /^Cancelar$/));
    expect(campoPorLabel(container, /Nome do Time/)).toBeTruthy();
    await clicar(botao(container, /^Sair$/));
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo logout 2" });
    await clicar(btnDialogo(container, /^Sair$/));
    await esperarAte(() => container.querySelector('input[type="email"]'), { descricao: "login apos sair" });
    desmontar();
  });

  test("trocarTime: cancelar mantem o time, confirmar troca", async () => {
    const vinculos = [1, 2].map(id => ({
      id, user_id: "u1", id_time: id, role: "admin", deve_trocar_senha: false, eh_dono: true,
      time: { id_time: id, nome: id === 1 ? "Time Real FC" : "Segundo FC", status: "Ativo", id_tipo_time: 1, publico: true },
    }));
    const { container, desmontar } = await abrirMeuTimeDirty({ vinculos });
    const seletor = container.querySelector("select.header-time-select");
    expect(seletor).toBeTruthy();
    digitar(seletor, "2");
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo trocar time" });
    await clicar(btnDialogo(container, /^Cancelar$/));
    await assentar(container);
    expect(container.querySelector("select.header-time-select").value).toBe("1");
    expect(campoPorLabel(container, /Nome do Time/).value).toBe("Nome Editado Sem Salvar");
    digitar(container.querySelector("select.header-time-select"), "2");
    await esperarAte(() => dialogoAberto(container), { descricao: "dialogo trocar 2" });
    await clicar(btnDialogo(container, /^Sair$/));
    await assentar(container);
    expect(container.querySelector("select.header-time-select").value).toBe("2");
    desmontar();
  });

  test("beforeunload armado com config dirty e desarmado ao salvar/limpar", async () => {
    mockBase();
    sessionStorage.setItem("ndc_token", jwt("gestor@exemplo.com"));
    const onPendente = jest.fn();
    const { container, desmontar } = await montar(
      <ConfigTime idTime={1} show={jest.fn()} readOnly={false} onPendenteSemSalvar={onPendente} />);
    const disparar = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(disparar()).toBe(false);
    digitar(campoPorLabel(container, /Nome do Time/), "Outro Nome");
    await assentar(container);
    expect(onPendente).toHaveBeenCalledWith({ config: true, contato: false });
    expect(disparar()).toBe(true);
    desmontar();
    expect(onPendente).toHaveBeenLastCalledWith({ config: false, contato: false });
    expect(disparar()).toBe(false);
  });

  test("sem window.confirm no fluxo e chaves i18n nos 3 idiomas", () => {
    expect(ler("src/Admin.jsx")).not.toContain("window.confirm");
    for (const dic of [PT, EN, ES]) {
      expect(dic["config.sair_sem_salvar"]).toBeTruthy();
      expect(dic["menu.hint.contato"]).toBeTruthy();
    }
  });
});

describe("arquivos fracos: testes reais (cruzamento M2)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); limparTokensSessao(); });
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("Conheca: depoimentos com media, ver todas e identidade oculta", async () => {
    const aval = (id, extra = {}) => ({
      id, nota: 5, texto: `Depoimento ${id}`, publicar_identidade: true,
      nome_exibicao: `Gestor ${id}`, nome_time: `Time ${id}`, escudo_url: null,
      criado_em: new Date().toISOString(), ...extra,
    });
    global.fetch = jest.fn(async () => respostaJson([
      aval(1), aval(2, { nota: 4 }), aval(3), aval(4, { publicar_identidade: false }),
    ]));
    const { container, desmontar } = await montar(<Conheca />, false);
    await esperarAte(() => /Depoimento 1/.test(container.textContent), { descricao: "depoimentos" });
    expect(container.textContent).toContain("4,8"); // media (5+4+5+5)/4 localizada (v1.128 Md2)
    expect(container.textContent).not.toContain("Depoimento 4");
    await clicar(botao(container, /Ver todas|ver todas/i));
    expect(container.textContent).toContain("Depoimento 4");
    desmontar();
  });

  test("Conheca: erro nas avaliacoes mostra tentar de novo e recarrega", async () => {
    let falhar = true;
    global.fetch = jest.fn(async () => falhar
      ? respostaJson({ message: "boom" }, false, 500)
      : respostaJson([]));
    const { container, desmontar } = await montar(<Conheca />, false);
    await esperarAte(() => container.querySelector('[role="alert"]'), { descricao: "erro avaliacoes" });
    falhar = false;
    await clicar(botao(container, /Tentar de novo/i));
    await esperarAte(() => !container.querySelector('[role="alert"]'), { descricao: "erro limpo" });
    desmontar();
  });

  test("acompanhar: tour avanca, comeca e chama onIr; pular fecha", async () => {
    const onFechar = jest.fn(); const onIr = jest.fn();
    const a = await montar(<TourBoasVindas ehTurmaFechada={false} onFechar={onFechar} onIr={onIr} />);
    await clicar(botao(a.container, /Próximo/));
    await clicar(botao(a.container, /Próximo/));
    await clicar(botao(a.container, /Começar|Bora|Vamos/));
    expect(onFechar).toHaveBeenCalled();
    expect(onIr).toHaveBeenCalledWith("inicio");
    a.desmontar();
    const onFechar2 = jest.fn();
    const b = await montar(<TourBoasVindas ehTurmaFechada onFechar={onFechar2} onIr={jest.fn()} />);
    await clicar(botao(b.container, /Pular/));
    expect(onFechar2).toHaveBeenCalled();
    b.desmontar();
  });

  test("acompanhar: escolher modo de gol salva e some; erro avisa", async () => {
    mockBase();
    const show = jest.fn(); const onDefinido = jest.fn();
    const a = await montar(<EscolherModoGol idTime={1} time={{ modo_gol: null }} show={show} onDefinido={onDefinido} />);
    await clicar(botao(a.container, /Simples/));
    const patch = global.fetch.mock.calls.find(([u, o]) => String(u).includes("time?id_time=eq.1") && (o.method || "").toUpperCase() === "PATCH");
    expect(JSON.parse(patch[1].body)).toEqual({ modo_gol: "simples" });
    expect(onDefinido).toHaveBeenCalledWith("simples");
    a.desmontar();
    global.fetch = jest.fn(async () => respostaJson({ message: "boom" }, false, 500));
    const show2 = jest.fn();
    const b = await montar(<EscolherModoGol idTime={1} time={{ modo_gol: null }} show={show2} onDefinido={jest.fn()} />);
    await clicar(botao(b.container, /Detalhado/));
    expect(show2).toHaveBeenCalledWith(expect.any(String), "error");
    b.desmontar();
    const c = await montar(<EscolherModoGol idTime={1} time={{ modo_gol: "simples" }} show={jest.fn()} />);
    expect(c.container.textContent).toBe("");
    c.desmontar();
  });

  test("acompanhar: aniversariantes do mes, hoje destacado, vazio some", async () => {
    const hoje = new Date();
    mockBase({ aniversariantes: [
      { id_jogador: 1, nome: "Ze", apelido: "Zezinho", camisa: 10, foto_url: null, dia: hoje.getDate(), mes: hoje.getMonth() + 1 },
      { id_jogador: 2, nome: "Fora", apelido: null, camisa: null, foto_url: null, dia: 1, mes: (hoje.getMonth() + 6) % 12 + 1 },
    ] });
    const a = await montar(<AniversariantesDoMes idTime={1} />);
    await esperarAte(() => /Zezinho/.test(a.container.textContent), { descricao: "aniversariante" });
    expect(a.container.textContent).toContain("#10");
    expect(a.container.textContent).not.toContain("Fora");
    a.desmontar();
    mockBase({ aniversariantes: [] });
    const b = await montar(<AniversariantesDoMes idTime={1} />);
    await assentar(b.container);
    expect(b.container.textContent).toBe("");
    b.desmontar();
  });

  test("acompanhar: dicas, ajuda e indique renderizam conteudo real", async () => {
    const onNavegar = jest.fn();
    const a = await montar(<><PaginaDicas ehTurmaFechada={false} /><DicasDoDia ehTurmaFechada={false} onNavegar={onNavegar} quantas={2} /></>);
    expect(a.container.textContent.length).toBeGreaterThan(200);
    a.desmontar();
    const b = await montar(<PaginaAjuda />);
    expect(b.container.textContent).toMatch(/manual/i);
    b.desmontar();
    Object.assign(navigator, { clipboard: { writeText: jest.fn(async () => {}) } });
    const show = jest.fn();
    const c = await montar(<PaginaIndique show={show} />);
    expect(c.container.textContent.length).toBeGreaterThan(50);
    const copiar = botoes(c.container, /Copiar|compartilhar|WhatsApp/i)[0];
    if (copiar) await clicar(copiar);
    c.desmontar();
  });

  test("modalAcessivel: Escape fecha, Tab prende, pilha so topo, foco volta", async () => {
    const onClose = jest.fn();
    function ModalTeste({ rotulo, onClose: fechar }) {
      const ref = useRef(null);
      useModalAcessivel(ref, fechar);
      return (
        <div ref={ref} tabIndex={-1} role="dialog" aria-label={rotulo}>
          <button>{rotulo} um</button><button>{rotulo} dois</button>
        </div>
      );
    }
    const abridor = document.createElement("button");
    abridor.textContent = "abrir";
    document.body.appendChild(abridor);
    abridor.focus();
    const { container, desmontar } = await montar(<ModalTeste rotulo="A" onClose={onClose} />, false);
    expect(document.body.style.overflow).toBe("hidden");
    const btns = [...container.querySelectorAll("button")];
    // jsdom nao tem layout: getClientRects vazio esconderia os focaveis
    btns.forEach(b => { b.getClientRects = () => [{ width: 10, height: 10 }]; });
    expect(elementosFocaveis(container)).toHaveLength(2);
    btns[1].focus();
    await act(async () => {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(btns[0]);
    await act(async () => {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(abridor);
    abridor.remove();
  });

  test("modalAcessivel: modal dentro de modal, Escape so fecha o de cima", async () => {
    const fecharA = jest.fn(); const fecharB = jest.fn();
    function ModalTeste({ rotulo, onClose, children }) {
      const ref = useRef(null);
      useModalAcessivel(ref, onClose);
      return <div ref={ref} tabIndex={-1} role="dialog" aria-label={rotulo}><button>{rotulo}</button>{children}</div>;
    }
    function Aninhado() {
      const [abertoB, setAbertoB] = React.useState(false);
      return (
        <ModalTeste rotulo="A" onClose={fecharA}>
          <button onClick={() => setAbertoB(true)}>abrir B</button>
          {abertoB && <ModalTeste rotulo="B" onClose={fecharB} />}
        </ModalTeste>
      );
    }
    const { container, desmontar } = await montar(<Aninhado />, false);
    await clicar(botao(container, /abrir B/));
    await act(async () => {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(fecharB).toHaveBeenCalledTimes(1);
    expect(fecharA).not.toHaveBeenCalled();
    desmontar();
  });
});

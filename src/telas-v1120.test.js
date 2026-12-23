/**
 * v1.120 (auditoria v1.118, 2a de 3): reload sem desmontar
 * (loading so sem dado, refreshing com dado, manterAnterior na
 * busca), foto com resize, guarda do modal enxergando botao
 * (data-guarda) e rascunho de sessao expirada (digitado+rota,
 * sem senha, so p/ mesmo e-mail via amarracao no chamador).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { useQuery, dimensoesRedimensionadas, redimensionarImagem } from "./admin/compartilhado";
import { ModalBase } from "./modalBase";
import {
  capturarCamposFormulario, restaurarCamposFormulario,
  salvarRascunhoSessao, lerRascunhoSessao, limparRascunhoSessao,
  RASCUNHO_SESSAO_CHAVE,
} from "./navegacao";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;

function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(elemento); });
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
async function flush() { await act(async () => { await assentar(); }); }

describe("useQuery v1.120: reload nao desmonta", () => {
  test("com dado, reload e refreshing (loading=false) e o dado fica", async () => {
    let chamadas = 0;
    let liberar;
    const fetcher = jest.fn(() => {
      chamadas += 1;
      if (chamadas === 1) return Promise.resolve([{ n: 1 }]);
      return new Promise((r) => { liberar = () => r([{ n: 2 }]); });
    });
    let atual;
    function Sonda() {
      atual = useQuery(fetcher, []);
      return <div>{atual.loading ? "spinner" : atual.refreshing ? `atualizando:${atual.data[0].n}` : `ok:${atual.data[0].n}`}</div>;
    }
    const { container, desmontar } = montar(<Sonda />);
    expect(container.textContent).toContain("spinner"); // primeira leitura, sem dado
    await flush();
    expect(container.textContent).toContain("ok:1");
    let promessa;
    act(() => { promessa = atual.reload(); });
    expect(container.textContent).toContain("atualizando:1"); // sem Spinner, dado presente
    await act(async () => { liberar(); await promessa; });
    expect(container.textContent).toContain("ok:2");
    desmontar();
  });

  test("manterAnterior: troca de dependencia mantem lista anterior ate a nova chegar", async () => {
    let liberar;
    const fetcher = jest.fn((termo) => (termo === "a"
      ? Promise.resolve(["A"])
      : new Promise((r) => { liberar = () => r(["B"]); })));
    let atual;
    function Sonda({ termo }) {
      atual = useQuery(() => fetcher(termo), [termo], { manterAnterior: true });
      return <div>{atual.loading ? "spinner" : `${atual.refreshing ? "atualizando:" : "ok:"}${(atual.data || []).join(",")}`}</div>;
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => { root.render(<Sonda termo="a" />); });
    await flush();
    expect(container.textContent).toContain("ok:A");
    act(() => { root.render(<Sonda termo="b" />); });
    // busca nova em curso: lista anterior visivel (foco nao cai), sem Spinner
    expect(container.textContent).toContain("atualizando:A");
    await act(async () => { liberar(); await assentar(); });
    expect(container.textContent).toContain("ok:B");
    act(() => root.unmount());
    container.remove();
  });

  test("sem manterAnterior, troca de dependencia aposenta o dado (v1.82 segue)", async () => {
    function Sonda({ termo }) {
      const q = useQuery(() => Promise.resolve([termo]), [termo]);
      return <div>{q.loading ? "spinner" : `ok:${(q.data || []).join(",")}`}</div>;
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => { root.render(<Sonda termo="a" />); });
    await flush();
    expect(container.textContent).toContain("ok:a");
    act(() => { root.render(<Sonda termo="b" />); });
    expect(container.textContent).toContain("spinner");
    await flush();
    expect(container.textContent).toContain("ok:b");
    act(() => root.unmount());
    container.remove();
  });
});

describe("foto com resize (M-T4)", () => {
  test("dimensoes: maior lado vira 512 mantendo proporcao; pequena nao mexe", () => {
    expect(dimensoesRedimensionadas(4000, 3000)).toEqual({ largura: 512, altura: 384, reduziu: true });
    expect(dimensoesRedimensionadas(300, 900)).toEqual({ largura: 171, altura: 512, reduziu: true });
    expect(dimensoesRedimensionadas(400, 300)).toEqual({ largura: 400, altura: 300, reduziu: false });
    expect(dimensoesRedimensionadas(0, 0).reduziu).toBe(false);
  });

  test("gif e arquivo sem decodificador voltam como vieram", async () => {
    const gif = new File(["x"], "a.gif", { type: "image/gif" });
    await expect(redimensionarImagem(gif)).resolves.toBe(gif);
    const jpg = new File(["x"], "a.jpg", { type: "image/jpeg" });
    const antes = global.createImageBitmap;
    delete global.createImageBitmap;
    await expect(redimensionarImagem(jpg)).resolves.toBe(jpg);
    if (antes) global.createImageBitmap = antes;
    await expect(redimensionarImagem(null)).resolves.toBeNull();
  });

  test("foto grande vira WebP de 512px menor que o original", async () => {
    const original = new File([new Uint8Array(900 * 1024)], "foto.jpg", { type: "image/jpeg" });
    global.createImageBitmap = jest.fn(async () => ({ width: 4000, height: 3000, close: jest.fn() }));
    const ctx = { drawImage: jest.fn() };
    const canvasProto = window.HTMLCanvasElement.prototype;
    const getContextAntes = canvasProto.getContext;
    const toBlobAntes = canvasProto.toBlob;
    canvasProto.getContext = () => ctx;
    canvasProto.toBlob = function (cb, tipo) { cb(new Blob([new Uint8Array(40 * 1024)], { type: tipo })); };
    try {
      const saida = await redimensionarImagem(original);
      expect(saida).not.toBe(original);
      expect(saida.type).toBe("image/webp");
      expect(saida.name).toBe("foto.webp");
      expect(saida.size).toBeLessThan(original.size);
      expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 384);
    } finally {
      canvasProto.getContext = getContextAntes;
      canvasProto.toBlob = toBlobAntes;
      delete global.createImageBitmap;
    }
  });

  test("se o reduzido nao ficar menor, sobe o original", async () => {
    const original = new File([new Uint8Array(1024)], "foto.png", { type: "image/png" });
    global.createImageBitmap = jest.fn(async () => ({ width: 2000, height: 1000, close: jest.fn() }));
    const canvasProto = window.HTMLCanvasElement.prototype;
    const getContextAntes = canvasProto.getContext;
    const toBlobAntes = canvasProto.toBlob;
    canvasProto.getContext = () => ({ drawImage: jest.fn() });
    canvasProto.toBlob = function (cb, tipo) { cb(new Blob([new Uint8Array(4096)], { type: tipo })); };
    try {
      await expect(redimensionarImagem(original)).resolves.toBe(original);
    } finally {
      canvasProto.getContext = getContextAntes;
      canvasProto.toBlob = toBlobAntes;
      delete global.createImageBitmap;
    }
  });
});

describe("guarda do modal enxerga botao (M-T5)", () => {
  const paleta = { border: "#000", cream: "#fff", dim: "#aaa", gold: "#fc0", loss: "#f00", win: "#0f0", surf2: "#111" };
  const textos = { fechar: "Fechar", descartarTitulo: "Descartar?", continuarEditando: "Continuar", descartar: "Descartar" };
  const Btn = ({ children, onClick }) => <button onClick={onClick}>{children}</button>;
  const Card = ({ children, className, style }) => <div className={className} style={style}>{children}</div>;

  test("remover imagem (data-guarda) e fechar pede confirmacao", async () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <ModalBase title="Jogador" onClose={onClose} paleta={paleta} textos={textos} Btn={Btn} Card={Card}>
        <label htmlFor="nome-x">Nome</label>
        <input id="nome-x" defaultValue="Ana" />
        <button data-guarda="imagem">✕ Remover</button>
      </ModalBase>
    );
    const remover = [...container.querySelectorAll("button")].find((b) => b.textContent.includes("Remover"));
    await act(async () => { remover.click(); });
    const fechar = container.querySelector('button[aria-label="Fechar"]');
    await act(async () => { fechar.click(); });
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Descartar?");
    desmontar();
  });

  test("sem mexer em nada, fechar fecha direto", async () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <ModalBase title="Jogador" onClose={onClose} paleta={paleta} textos={textos} Btn={Btn} Card={Card}>
        <label htmlFor="nome-y">Nome</label>
        <input id="nome-y" defaultValue="Ana" />
        <button>Botao comum</button>
      </ModalBase>
    );
    const fechar = container.querySelector('button[aria-label="Fechar"]');
    await act(async () => { fechar.click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });
});

describe("rascunho de sessao expirada (M-T7)", () => {
  beforeEach(() => { document.body.innerHTML = ""; sessionStorage.clear(); });

  test("captura digitado por rotulo, sem senha/busca, e restaura no formulario novo", () => {
    document.body.innerHTML = `
      <main>
        <label for="n1">Nome</label><input id="n1" value="Time Novo FC" />
        <label for="s1">Senha</label><input id="s1" type="password" value="segredo" />
        <input type="search" aria-label="Buscar" value="termo" />
        <label for="c1">Publico</label><input id="c1" type="checkbox" checked />
        <label for="v1">Vazio</label><input id="v1" value="" />
      </main>`;
    const campos = capturarCamposFormulario();
    expect(campos).toEqual([
      { rotulo: "Nome", ocorrencia: 0, tipo: "text", valor: "Time Novo FC" },
      { rotulo: "Publico", ocorrencia: 0, tipo: "checkbox", marcado: true },
    ]);
    // formulario remontado (pos-relogin), campos limpos
    document.body.innerHTML = `
      <main>
        <label for="n2">Nome</label><input id="n2" value="" />
        <label for="c2">Publico</label><input id="c2" type="checkbox" />
      </main>`;
    const ouvidos = [];
    document.querySelector("main").addEventListener("input", (e) => ouvidos.push(e.target.id));
    expect(restaurarCamposFormulario(campos)).toBe(2);
    expect(document.getElementById("n2").value).toBe("Time Novo FC");
    expect(document.getElementById("c2").checked).toBe(true);
    expect(ouvidos).toContain("n2"); // React controlado ouve o evento
  });

  test("salvar/ler/limpar com validade de 2h", () => {
    expect(lerRascunhoSessao()).toBeNull();
    salvarRascunhoSessao({ email: "a@b.com", menu: "jogadores", campos: [] });
    expect(lerRascunhoSessao().menu).toBe("jogadores");
    const velho = JSON.parse(sessionStorage.getItem(RASCUNHO_SESSAO_CHAVE));
    velho.em = Date.now() - 3 * 60 * 60 * 1000;
    sessionStorage.setItem(RASCUNHO_SESSAO_CHAVE, JSON.stringify(velho));
    expect(lerRascunhoSessao()).toBeNull();
    limparRascunhoSessao();
    expect(sessionStorage.getItem(RASCUNHO_SESSAO_CHAVE)).toBeNull();
  });
});

describe("Admin logado v1.120: gaveta mobile e sessao expirada", () => {
  const jwt = (email) => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    return `${b64({ alg: "none" })}.${b64({ email, sub: "u1" })}.assinatura`;
  };
  const respostaJson = (corpo) => ({ ok: true, status: 200, text: async () => JSON.stringify(corpo), json: async () => corpo });
  const TIME = { id_time: 1, nome: "Time Real FC", escudo_url: null, id_campo: 1, id_cidade_sede: 1,
    id_tipo_time: 1, id_subtipo: null, publico: true, status: "Ativo", modo_gol: "detalhado", raio_busca_km: 50 };
  function mockAdmin() {
    global.fetch = jest.fn(async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("auth/v1/token")) return respostaJson({ access_token: jwt("gestor@exemplo.com"), refresh_token: "r", user: { id: "u1", email: "gestor@exemplo.com" } });
      if (u.includes("auth/v1/logout")) return respostaJson({});
      if (u.includes("auth/v1/user")) return respostaJson({ id: "u1", email: "gestor@exemplo.com" });
      if (u.includes("config_sistema")) return respostaJson([{ valor: "false" }]);
      if (u.includes("usuario_time?")) return respostaJson([{ id: 1, user_id: "u1", id_time: 1, role: "admin",
        deve_trocar_senha: false, eh_dono: true, time: { id_time: 1, nome: "Time Real FC", status: "Ativo", id_tipo_time: 1, publico: true } }]);
      if (u.includes("rpc/time_admin")) return respostaJson(TIME);
      if (u.includes("rpc/temporadas_admin")) return respostaJson([{ id_temporada: 1, id_time: 1, nome: "2026", data_inicio: "2026-01-01", data_fim: "2026-12-31", publico: true }]);
      if (u.includes("tipo_time")) return respostaJson([{ id_tipo_time: 1, descricao: "Futebol de Campo", eh_turma_fechada: false }]);
      return respostaJson([]);
    });
  }
  const botoes = (c, re) => [...c.querySelectorAll("button")].filter((b) => re.test(b.textContent));
  async function clicar(el) { expect(el).toBeTruthy(); await act(async () => { el.click(); }); await assentar(document.body); }
  function digitar(input, valor) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
  }
  async function logar(container) {
    digitar(container.querySelector('input[type="email"]'), "gestor@exemplo.com");
    digitar(container.querySelector('input[type="password"]'), "senha-do-gestor");
    await clicar(botoes(container, /^Entrar$/)[0]);
    await assentar(document.body);
  }

  test("gaveta aberta trava fundo/scroll e Tab; fechar restaura. Expirar preserva rota+digitado e relogin recoloca", async () => {
    const AdminAppCompleto = require("./Admin").default;
    const { limparTokensSessao } = require("./admin/compartilhado");
    const fetchOriginal = global.fetch;
    const matchMediaOriginal = window.matchMedia;
    window.matchMedia = (q) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} });
    sessionStorage.clear(); localStorage.clear(); limparTokensSessao();
    localStorage.setItem("ndc_tour_visto", "1");
    window.history.replaceState(null, "", "/admin?modulo=jogadores");
    mockAdmin();
    const { container, desmontar } = montar(<AdminAppCompleto />);
    await assentar(document.body);
    await logar(container);
    expect(botoes(container, /Jogadores/).length).toBeGreaterThan(0);
    // abre a gaveta (botao hamburguer do header)
    const abrir = container.querySelector('button[aria-controls="menu-lateral"]');
    await clicar(abrir);
    const main = container.querySelector("main");
    expect(document.body.style.overflow).toBe("hidden");
    expect(main.inert).toBe(true);
    expect(container.querySelector("header").inert).toBe(true);
    // Tab fora da gaveta e puxado p/ dentro
    const sidebar = container.querySelector("#menu-lateral");
    const primeiro = sidebar.querySelector("button");
    act(() => { document.body.focus(); });
    const ev = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    act(() => { document.dispatchEvent(ev); });
    expect(sidebar.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(primeiro);
    // Tab no ultimo volta p/ primeiro; Shift+Tab no primeiro vai p/ ultimo
    const focaveis = [...sidebar.querySelectorAll("button, a[href], select, input, [tabindex]")].filter((el) => !el.disabled);
    const ultimo = focaveis[focaveis.length - 1];
    act(() => { ultimo.focus(); });
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(primeiro);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(ultimo);
    // fecha pelo backdrop
    await clicar(container.querySelector(".menu-backdrop"));
    expect(document.body.style.overflow).toBe("");
    expect(main.inert).toBe(false);
    // vai p/ Jogadores pelo menu, digita na busca e a sessao expira
    await clicar(botoes(container, /Jogadores/).find((b) => b.closest("nav")));
    await assentar(document.body);
    const busca = container.querySelector('input[aria-label*="Buscar"]') || container.querySelector("main input");
    if (busca) digitar(busca, "ana");
    await act(async () => { window.dispatchEvent(new CustomEvent("ndc-sessao-expirada")); });
    await assentar(document.body);
    expect(container.querySelector('input[type="email"]')).toBeTruthy(); // voltou ao login
    const rascunho = lerRascunhoSessao();
    expect(rascunho.email).toBe("gestor@exemplo.com");
    expect(rascunho.menu).toBe("jogadores");
    // relogin do mesmo e-mail: volta p/ jogadores (nao Inicio)
    await logar(container);
    expect(window.location.search).toContain("modulo=jogadores");
    expect(botoes(container, /Novo Jogador/).length).toBeGreaterThan(0);
    desmontar();
    global.fetch = fetchOriginal;
    window.matchMedia = matchMediaOriginal;
    document.body.style.overflow = "";
  });
});

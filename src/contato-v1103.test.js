/**
 * v1.103 contato por e-mail pelo sistema: canal disponivel, envio p/ a
 * Edge Function contato-email com corpo/token certos, erro limite vira
 * chave i18n, formulario (curta nao envia, sucesso fecha, erro mantem
 * aberto) e botao do buscar adversario conforme o canal.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { canalContatoTime, enviarContatoEmail, FormularioContatoEmail } from "./contato";
import { chaveErroContato } from "./regras";
import { IdiomaProvider } from "./i18n";
import { assentar, esperarAte } from "./espera-teste";
import PT from "./i18n/pt";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const jwt = (email, sub) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none" })}.${b64({ email, sub })}.assinatura`;
};

describe("canalContatoTime / enviarContatoEmail", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; });

  test("canal vem da RPC; sem opt-in = null sem erro; falha = erro visivel (v1.105)", async () => {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      chamadas.push({ url: String(url), corpo: JSON.parse(opts.body) });
      return respostaJson("email");
    });
    await expect(canalContatoTime(7, "tok")).resolves.toEqual({ canal: "email", erro: false });
    expect(chamadas[0].url).toContain("rpc/contato_canal_disponivel");
    expect(chamadas[0].corpo).toEqual({ p_id_time: 7 });
    global.fetch = jest.fn(async () => respostaJson("whatsapp"));
    await expect(canalContatoTime(7, "tok")).resolves.toEqual({ canal: "whatsapp", erro: false });
    global.fetch = jest.fn(async () => respostaJson(null));
    await expect(canalContatoTime(7, "tok")).resolves.toEqual({ canal: null, erro: false });
    global.fetch = jest.fn(async () => respostaJson({ message: "boom" }, false, 500));
    await expect(canalContatoTime(7, "tok")).resolves.toEqual({ canal: null, erro: true });
    global.fetch = jest.fn(async () => { throw new Error("rede"); });
    await expect(canalContatoTime(7, "tok")).resolves.toEqual({ canal: null, erro: true });
    // v1.116 (M1): sem sessao nem consulta (anon perdeu a RPC no banco)
    global.fetch = jest.fn(async () => { throw new Error("nao devia chamar"); });
    await expect(canalContatoTime(7)).resolves.toEqual({ canal: null, erro: false });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("envio chama a Edge com token e corpo {id_time, mensagem} aparada", async () => {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      chamadas.push({ url: String(url), headers: opts.headers, corpo: JSON.parse(opts.body) });
      return respostaJson({ ok: true });
    });
    await expect(enviarContatoEmail(9, "  Olá! Bora jogar?  ", "tok-admin")).resolves.toBe(true);
    expect(chamadas[0].url).toContain("functions/v1/contato-email");
    expect(chamadas[0].headers.Authorization).toBe("Bearer tok-admin");
    expect(chamadas[0].corpo).toEqual({ id_time: 9, mensagem: "Olá! Bora jogar?" });
  });

  test("erro limite da Edge vira codigo e chave i18n do limite", async () => {
    global.fetch = jest.fn(async () => respostaJson({ ok: false, erro: "limite_contato" }, false, 429));
    await expect(enviarContatoEmail(9, "Olá! Bora jogar?", "tok")).rejects.toThrow("limite_contato");
    expect(chaveErroContato("limite_contato")).toBe("contato.erro_limite");
    expect(chaveErroContato("mensagem_invalida")).toBe("contato.erro_mensagem");
    global.fetch = jest.fn(async () => respostaJson({ ok: false, erro: "contato_indisponivel" }, false, 404));
    await expect(enviarContatoEmail(9, "Olá! Bora jogar?", "tok")).rejects.toThrow("contato_indisponivel");
  });
});

describe("FormularioContatoEmail", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  async function montar({ mensagemInicial = "", respostaEdge }) {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      chamadas.push({ url: String(url), corpo: opts.body ? JSON.parse(opts.body) : null });
      return respostaEdge;
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const onFechar = jest.fn(); const onSucesso = jest.fn(); const onErro = jest.fn();
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <FormularioContatoEmail idTimeDestino={7} nomeTime="Time Destino"
            mensagemInicial={mensagemInicial} token="tok-admin"
            onFechar={onFechar} onSucesso={onSucesso} onErro={onErro} />
        </IdiomaProvider>);
    });
    await assentar(container);
    const botaoEnviar = () => [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.email_enviar"]));
    return { container, chamadas, onFechar, onSucesso, onErro, botaoEnviar,
      desmontar: () => { act(() => root.unmount()); container.remove(); } };
  }

  test("mensagem pre-preenchida envia p/ a Edge e fecha com sucesso", async () => {
    const m = await montar({ mensagemInicial: "Olá! Bora marcar um jogo?",
      respostaEdge: respostaJson({ ok: true }) });
    expect(m.container.querySelector("textarea").value).toBe("Olá! Bora marcar um jogo?");
    expect(m.container.textContent).toContain(PT["contato.email_desc"].slice(0, 30));
    await act(async () => { m.botaoEnviar().click(); });
    await esperarAte(() => m.onFechar.mock.calls.length > 0, { descricao: "formulario fechou" });
    const edge = m.chamadas.find(c => c.url.includes("functions/v1/contato-email"));
    expect(edge.corpo).toEqual(expect.objectContaining({ id_time: 7, mensagem: "Olá! Bora marcar um jogo?" }));
    expect(edge.corpo.idempotencia).toBeTruthy();
    expect(m.onSucesso).toHaveBeenCalled();
    expect(m.onErro).not.toHaveBeenCalled();
    m.desmontar();
  });

  test("mensagem curta nao chama a Edge e mostra o erro", async () => {
    const m = await montar({ mensagemInicial: "oi", respostaEdge: respostaJson({ ok: true }) });
    await act(async () => { m.botaoEnviar().click(); });
    await assentar(m.container);
    expect(m.chamadas).toHaveLength(0);
    expect(m.container.textContent).toContain(PT["contato.erro_mensagem"]);
    expect(m.onFechar).not.toHaveBeenCalled();
    m.desmontar();
  });

  test("erro limite chama onErro e mantem o formulario aberto", async () => {
    const m = await montar({ mensagemInicial: "Olá! Bora marcar um jogo?",
      respostaEdge: respostaJson({ ok: false, erro: "limite_contato" }, false, 429) });
    await act(async () => { m.botaoEnviar().click(); });
    await esperarAte(() => m.onErro.mock.calls.length > 0, { descricao: "onErro chamado" });
    expect(chaveErroContato(m.onErro.mock.calls[0][0].message)).toBe("contato.erro_limite");
    // v1.104: e o erro aparece dentro do formulario, nao so no toast.
    expect(m.container.textContent).toContain(PT["contato.erro_limite"]);
    expect(m.onFechar).not.toHaveBeenCalled();
    expect(m.container.querySelector("textarea").value).toBe("Olá! Bora marcar um jogo?");
    m.desmontar();
  });
});

describe("BotaoContatoAdversario (buscar adversario)", () => {
  const fetchOriginal = global.fetch;
  const openOriginal = window.open;
  afterEach(() => { global.fetch = fetchOriginal; window.open = openOriginal; document.body.innerHTML = ""; });

  async function montar(canal) {
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      const u = String(url);
      chamadas.push({ url: u, corpo: opts.body ? JSON.parse(opts.body) : null });
      if (u.includes("rpc/contato_canal_disponivel")) return respostaJson(canal);
      if (u.includes("rpc/contato_admin_time")) return respostaJson({ ok: true, canal: "whatsapp", telefone: "51999998888" });
      if (u.includes("functions/v1/contato-email")) return respostaJson({ ok: true });
      return respostaJson([]);
    });
    // v1.104: a aba abre em branco no clique e navega apos a RPC.
    window.open = jest.fn(() => ({ location: null, close: jest.fn() }));
    const { BotaoContatoAdversario } = require("./admin/jogos");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const show = jest.fn();
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <BotaoContatoAdversario disp={{ id_time: 7, nome: "Time Destino" }}
            mensagem="Olá! Sou do Meu Time, bora jogar sábado?" show={show} />
        </IdiomaProvider>);
    });
    await assentar(container);
    return { container, chamadas, show,
      desmontar: () => { act(() => root.unmount()); container.remove(); } };
  }

  test("canal email: botao abre formulario pre-preenchido e envia", async () => {
    const m = await montar("email");
    const botao = [...m.container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.chamar_email"]));
    expect(botao).toBeTruthy();
    await act(async () => { botao.click(); });
    await assentar(m.container);
    expect(m.container.querySelector("textarea").value)
      .toBe("Olá! Sou do Meu Time, bora jogar sábado?");
    const enviar = [...m.container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.email_enviar"]));
    await act(async () => { enviar.click(); });
    await esperarAte(() => m.show.mock.calls.length > 0, { descricao: "toast de sucesso" });
    const edge = m.chamadas.find(c => c.url.includes("functions/v1/contato-email"));
    expect(edge.corpo).toEqual(expect.objectContaining({ id_time: 7, mensagem: "Olá! Sou do Meu Time, bora jogar sábado?" }));
    expect(m.show).toHaveBeenCalledWith(PT["contato.email_enviado"]);
    m.desmontar();
  });

  test("canal whatsapp: botao segue chamando no zap", async () => {
    const m = await montar("whatsapp");
    const botao = [...m.container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.chamar_zap"]));
    expect(botao).toBeTruthy();
    await act(async () => { botao.click(); });
    await esperarAte(
      () => window.open.mock.results[0]?.value?.location,
      { descricao: "wa.me abriu" });
    expect(window.open.mock.calls[0][0]).toBe("");
    expect(window.open.mock.results[0].value.location)
      .toContain("https://wa.me/5551999998888");
    m.desmontar();
  });

  test("sem canal: nenhum botao", async () => {
    const m = await montar(null);
    expect(m.container.querySelectorAll("button")).toHaveLength(0);
    m.desmontar();
  });
});

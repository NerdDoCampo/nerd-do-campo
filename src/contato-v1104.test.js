/**
 * v1.104 fechamento dos altos da auditoria v1.103 (telas):
 * A1 erro do e-mail aparece DENTRO do formulario (role=alert), nao so
 *    no toast de quem chamou (no perfil publico o toast fica atras do
 *    modal e expira invisivel);
 * A2 zap abre a aba em branco no clique, antes da RPC que consome o
 *    teto: bloqueada pelo navegador = aviso e NENHUMA chamada ao banco;
 *    com a aba aberta, ela navega p/ o wa.me quando a RPC volta.
 * O alto de banco (teto atomico com advisory lock) e provado no dev
 * com rajada paralela (relatorio da versao), fora da suite unitaria.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { FormularioContatoEmail, abrirAbaContato, navegarAbaContato, fecharAbaContato } from "./contato";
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

describe("A1: erro do e-mail visivel dentro do formulario", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("limite atingido mostra o erro no modal (role=alert), formulario segue aberto", async () => {
    global.fetch = jest.fn(async () =>
      respostaJson({ ok: false, erro: "limite_contato" }, false, 429));
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const onFechar = jest.fn();
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <FormularioContatoEmail idTimeDestino={7} nomeTime="Time Destino"
            mensagemInicial="Olá! Bora marcar um jogo?" token="tok"
            onFechar={onFechar} onSucesso={jest.fn()} />
        </IdiomaProvider>);
    });
    await assentar(container);
    const enviar = [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.email_enviar"]));
    await act(async () => { enviar.click(); });
    await esperarAte(
      () => container.textContent.includes(PT["contato.erro_limite"]),
      { descricao: "erro do limite visivel no modal" });
    const alerta = container.querySelector('[role="alert"]');
    expect(alerta).toBeTruthy();
    expect(alerta.textContent).toContain(PT["contato.erro_limite"]);
    expect(onFechar).not.toHaveBeenCalled();
    expect(container.querySelector("textarea").value)
      .toBe("Olá! Bora marcar um jogo?");
    act(() => root.unmount()); container.remove();
  });
});

describe("A2: aba do zap aberta no clique, teto so com aba aberta", () => {
  const fetchOriginal = global.fetch;
  const openOriginal = window.open;
  afterEach(() => {
    global.fetch = fetchOriginal; window.open = openOriginal;
    document.body.innerHTML = "";
  });

  async function montarBotao() {
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      const u = String(url);
      chamadas.push(u);
      if (u.includes("rpc/contato_canal_disponivel")) return respostaJson("whatsapp");
      if (u.includes("rpc/contato_admin_time"))
        return respostaJson({ ok: true, canal: "whatsapp", telefone: "51999998888" });
      return respostaJson([]);
    });
    const { BotaoContatoAdversario } = require("./admin/jogos");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const show = jest.fn();
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <BotaoContatoAdversario disp={{ id_time: 7, nome: "Time Destino" }}
            mensagem="Olá! Bora jogar sábado?" show={show} />
        </IdiomaProvider>);
    });
    await assentar(container);
    const botao = [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.chamar_zap"]));
    expect(botao).toBeTruthy();
    return { container, chamadas, show, botao,
      desmontar: () => { act(() => root.unmount()); container.remove(); } };
  }

  test("popup bloqueado: aviso de pop-up e a RPC do teto NAO e chamada", async () => {
    window.open = jest.fn(() => null);
    const m = await montarBotao();
    await act(async () => { m.botao.click(); });
    await esperarAte(() => m.show.mock.calls.length > 0,
      { descricao: "aviso de popup bloqueado" });
    expect(m.show).toHaveBeenCalledWith(PT["contato.erro_popup"], "error");
    expect(m.chamadas.some(u => u.includes("rpc/contato_admin_time"))).toBe(false);
    m.desmontar();
  });

  test("aba aberta no clique navega p/ o wa.me apos a RPC", async () => {
    const aba = { location: null, opener: {}, close: jest.fn() };
    window.open = jest.fn(() => aba);
    const m = await montarBotao();
    await act(async () => { m.botao.click(); });
    await esperarAte(() => aba.location,
      { descricao: "aba navegou p/ o wa.me" });
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    expect(aba.opener).toBeNull();
    expect(aba.location).toContain("https://wa.me/5551999998888");
    expect(aba.close).not.toHaveBeenCalled();
    m.desmontar();
  });

  test("helpers: abrir/navegar/fechar toleram bloqueio e aba morta", () => {
    window.open = jest.fn(() => null);
    expect(abrirAbaContato()).toBeNull();
    window.open = jest.fn(() => { throw new Error("bloqueado"); });
    expect(abrirAbaContato()).toBeNull();
    const aba = { location: null, close: jest.fn() };
    expect(navegarAbaContato(aba, "https://wa.me/5551")).toBe(true);
    expect(aba.location).toBe("https://wa.me/5551");
    expect(navegarAbaContato(null, "https://wa.me/5551")).toBe(false);
    fecharAbaContato(aba);
    expect(aba.close).toHaveBeenCalled();
    fecharAbaContato(null);
  });
});

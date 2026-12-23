/**
 * v1.106 residuos do contato (auditoria v1.105):
 * - proprio time esconde o botao; "Tentar de novo" refaz e recupera;
 * - aviso nao salvo renderizado + beforeunload armado com pendencia;
 * - desligar o opt-in salva na hora (sair sem salvar nao expoe);
 * - timeout cobre a leitura do corpo (fetchComTimeoutECorpo aborta
 *   res.json() pendurado).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BotaoContatoAdmin } from "./App";
import { fetchComTimeoutECorpo } from "./regras";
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
const botaoPorTexto = (container, texto) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent.includes(texto));

describe("BotaoContatoAdmin estados novos (v1.106)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => {
    global.fetch = fetchOriginal;
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  async function montar(fetchImpl) {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      chamadas.push(String(url));
      return fetchImpl(String(url), opts, chamadas);
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <BotaoContatoAdmin time={{ id_time: 7, nome: "Time Destino" }} mostrarToast={jest.fn()} />
        </IdiomaProvider>
      );
    });
    await assentar();
    return { container, root, chamadas };
  }

  test("proprio time: botao some (fetch usuario_time exercitado)", async () => {
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const { container, chamadas } = await montar(async (u) => {
      if (u.includes("rpc/contato_canal_disponivel")) return respostaJson("email");
      if (u.includes("usuario_time?")) return respostaJson([{ id: 1 }]);
      return respostaJson({});
    });
    await esperarAte(() => !botaoPorTexto(container, PT["contato.chamar_email"]));
    expect(chamadas.some((u) => u.includes("usuario_time?"))).toBe(true);
    expect(container.textContent).not.toContain(PT["contato.chamar_email"]);
  });

  test("tentar de novo refaz a consulta e o botao aparece", async () => {
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    let consultas = 0;
    const { container } = await montar(async (u) => {
      if (u.includes("rpc/contato_canal_disponivel")) {
        consultas += 1;
        return consultas === 1
          ? respostaJson({ message: "boom" }, false, 500)
          : respostaJson("email");
      }
      if (u.includes("usuario_time?")) return respostaJson([]);
      return respostaJson({});
    });
    const retry = botaoPorTexto(container, PT["contato.tentar_de_novo"]);
    expect(retry).toBeTruthy();
    await act(async () => { retry.click(); });
    await esperarAte(() => !!botaoPorTexto(container, PT["contato.chamar_email"]));
    expect(consultas).toBe(2);
  });
});

describe("ContatoAdmins nao salvo / desligar salva na hora (v1.106)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => {
    global.fetch = fetchOriginal;
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  async function montar(vinculo, onAlterado) {
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const chamadas = [];
    let atual = { ...vinculo };
    global.fetch = jest.fn(async (url, opts = {}) => {
      const u = String(url);
      const corpo = opts.body ? JSON.parse(opts.body) : null;
      chamadas.push({ url: u, metodo: (opts.method || "GET").toUpperCase(), corpo });
      if (u.includes("rpc/marcar_atividade")) return respostaJson({});
      if (u.includes("rpc/definir_contato_admin")) {
        // v1.114: null = preservar canal/telefone do banco (RPC)
        atual = { ...atual, aceita_contato: corpo.p_aceita, canal_contato: corpo.p_canal ?? atual.canal_contato, telefone: corpo.p_telefone ?? atual.telefone };
        return respostaJson({ ok: true });
      }
      if (u.includes("usuario_time?")) return respostaJson([atual]);
      return respostaJson([]);
    });
    const { ContatoAdmins } = require("./admin/configuracao");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const show = jest.fn();
    await act(async () => {
      root.render(<IdiomaProvider><ContatoAdmins idTime={7} show={show} onAlterado={onAlterado} /></IdiomaProvider>);
    });
    await assentar(container);
    return { container, chamadas, show, desmontar: () => { act(() => root.unmount()); container.remove(); } };
  }

  test("ligar sem salvar mostra aviso, avisa o pai e arma beforeunload", async () => {
    const onAlterado = jest.fn();
    const { container, desmontar } = await montar(
      { role: "admin", telefone: "51999998888", aceita_contato: false, canal_contato: "whatsapp" }, onAlterado);
    const sw = container.querySelector('[role="switch"]');
    await act(async () => { sw.click(); });
    await assentar(container);
    expect(container.textContent).toContain(PT["contato.nao_salvo"]);
    expect(onAlterado).toHaveBeenCalledWith(true);
    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    desmontar();
    const depois = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(depois);
    expect(depois.defaultPrevented).toBe(false);
  });

  test("desligar salva imediatamente pela RPC, sem tocar Salvar contato", async () => {
    const { container, chamadas, desmontar } = await montar(
      { role: "admin", telefone: "51999998888", aceita_contato: true, canal_contato: "whatsapp" }, jest.fn());
    const sw = container.querySelector('[role="switch"]');
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await act(async () => { sw.click(); });
    await esperarAte(() => chamadas.some((c) => c.url.includes("rpc/definir_contato_admin")));
    const chamada = chamadas.find((c) => c.url.includes("rpc/definir_contato_admin"));
    expect(chamada.corpo.p_aceita).toBe(false);
    await assentar(container);
    expect(container.textContent).not.toContain(PT["contato.nao_salvo"]);
    desmontar();
  });
});

describe("fetchComTimeoutECorpo (v1.106)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; });

  test("corpo pendurado e abortado pelo teto, nao prende a tela", async () => {
    global.fetch = jest.fn(async (url, opts = {}) => ({
      ok: true, status: 200,
      json: () => new Promise((_, rejeitar) => {
        opts.signal.addEventListener("abort", () => {
          const e = new Error("aborted"); e.name = "AbortError"; rejeitar(e);
        });
      }),
    }));
    await expect(
      fetchComTimeoutECorpo("https://exemplo.invalid/x", {}, (res) => res.json(), 30)
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  test("corpo rapido devolve o valor lido", async () => {
    global.fetch = jest.fn(async () => respostaJson({ ok: true }));
    await expect(
      fetchComTimeoutECorpo("https://exemplo.invalid/x", {}, (res) => res.json(), 1000)
    ).resolves.toEqual({ ok: true });
  });
});

/**
 * v1.114 (auditoria v1.112 telas M-T6): ContatoAdmins com erro de
 * leitura visivel + revogar acessivel; desligar nao vaza edicao.
 * Arquivo separado: compartilhado carrega SESSION_TOKEN do
 * sessionStorage na importacao (require apos gravar o token).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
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
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const botao = (c, texto) => [...c.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
function digitar(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(el, valor);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("v1.114 ContatoAdmins erro visivel + revogar (M-T6)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; sessionStorage.clear(); });

  async function montarContato(fetchImpl) {
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      const u = String(url);
      const corpo = opts.body ? JSON.parse(opts.body) : null;
      chamadas.push({ url: u, corpo });
      if (u.includes("rpc/marcar_atividade")) return respostaJson({});
      return fetchImpl(u, corpo, chamadas);
    });
    const show = jest.fn();
    // SESSION_TOKEN nasce do sessionStorage na carga do modulo
    // compartilhado: require aqui (token ja gravado), nunca no topo.
    const { ContatoAdmins } = require("./admin/configuracao");
    const r = await montar(<ContatoAdmins idTime={7} show={show} onAlterado={jest.fn()} />);
    return { ...r, chamadas, show };
  }

  test("leitura falhou: secao nao some, retry e desligar acessiveis", async () => {
    let leituras = 0;
    const { container, chamadas, desmontar } = await montarContato(async (u) => {
      if (u.includes("usuario_time?")) { leituras += 1; return respostaJson({ message: "boom" }, false, 500); }
      if (u.includes("rpc/definir_contato_admin")) return respostaJson({ ok: true });
      return respostaJson([]);
    });
    expect(container.textContent).toContain(PT["contato.erro_leitura"]);
    expect(botao(container, PT["contato.tentar_de_novo"])).toBeTruthy();
    const desligar = botao(container, PT["contato.desligar_sem_leitura"]);
    expect(desligar).toBeTruthy();
    await act(async () => { desligar.click(); });
    await esperarAte(() => chamadas.some((c) => c.url.includes("rpc/definir_contato_admin")));
    const chamada = chamadas.find((c) => c.url.includes("rpc/definir_contato_admin"));
    expect(chamada.corpo).toMatchObject({ p_id_time: 7, p_aceita: false, p_canal: null, p_telefone: null });
    expect(leituras).toBeGreaterThanOrEqual(1);
    desmontar();
  });

  test("retry recupera a secao quando a leitura volta", async () => {
    let leituras = 0;
    const { container, desmontar } = await montarContato(async (u) => {
      if (u.includes("usuario_time?")) {
        leituras += 1;
        return leituras === 1
          ? respostaJson({ message: "boom" }, false, 500)
          : respostaJson([{ role: "admin", telefone: "51999998888", aceita_contato: true, canal_contato: "whatsapp" }]);
      }
      return respostaJson([]);
    });
    await act(async () => { botao(container, PT["contato.tentar_de_novo"]).click(); });
    await esperarAte(() => !!container.querySelector('[role="switch"]'));
    expect(container.querySelector('[role="switch"]').getAttribute("aria-checked")).toBe("true");
    desmontar();
  });

  test("desligar nao vaza canal/telefone editados e nao salvos", async () => {
    const { container, chamadas, desmontar } = await montarContato(async (u) => {
      if (u.includes("usuario_time?")) return respostaJson([{ role: "admin", telefone: "51999998888", aceita_contato: true, canal_contato: "whatsapp" }]);
      if (u.includes("rpc/definir_contato_admin")) return respostaJson({ ok: true });
      return respostaJson([]);
    });
    const tel = [...container.querySelectorAll("input")].find((i) => i.value.includes("99999"));
    expect(tel).toBeTruthy();
    await act(async () => { digitar(tel, "51888887777"); });
    await assentar(container);
    await act(async () => { container.querySelector('[role="switch"]').click(); });
    await esperarAte(() => chamadas.some((c) => c.url.includes("rpc/definir_contato_admin")));
    const chamada = chamadas.find((c) => c.url.includes("rpc/definir_contato_admin"));
    expect(chamada.corpo.p_aceita).toBe(false);
    expect(chamada.corpo.p_canal).toBeNull();
    expect(chamada.corpo.p_telefone).toBeNull();
    desmontar();
  });
});


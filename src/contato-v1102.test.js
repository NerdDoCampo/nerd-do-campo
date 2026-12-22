/**
 * v1.102 contato entre admins: link wa.me, mapa de erro da RPC e a
 * secao de opt-in renderizada (salvar chama definir_contato_admin com
 * o corpo certo; viewer nao ve a secao).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { linkWhatsApp, chaveErroContato } from "./regras";
import { assentar } from "./espera-teste";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

global.IS_REACT_ACT_ENVIRONMENT = true;

describe("linkWhatsApp", () => {
  test("sem DDI ganha 55 e mensagem vai codificada", () => {
    expect(linkWhatsApp("51999998888", "Olá! Bora?"))
      .toBe("https://wa.me/5551999998888?text=Ol%C3%A1!%20Bora%3F");
    expect(linkWhatsApp("(51) 3333-4444", "")).toBe("https://wa.me/555133334444");
  });
  test("com DDI mantem; invalido devolve null", () => {
    expect(linkWhatsApp("5551999998888", "")).toBe("https://wa.me/5551999998888");
    expect(linkWhatsApp("123", "oi")).toBeNull();
    expect(linkWhatsApp("", "oi")).toBeNull();
    expect(linkWhatsApp(null, "oi")).toBeNull();
    expect(linkWhatsApp("111999998888", "oi")).toBeNull(); // 12 digitos sem 55
  });
});

describe("chaveErroContato", () => {
  test("codigos da RPC viram chave i18n, resto generico", () => {
    expect(chaveErroContato("limite_contato")).toBe("contato.erro_limite");
    expect(chaveErroContato("contato_indisponivel")).toBe("contato.erro_indisponivel");
    expect(chaveErroContato("telefone_invalido")).toBe("contato.erro_telefone");
    expect(chaveErroContato("sem_permissao")).toBe("contato.erro_sem_permissao");
    expect(chaveErroContato("boom")).toBe("contato.erro_generico");
  });
  test("chaves contato.* existem nos 3 idiomas", () => {
    const chaves = Object.keys(PT).filter(k => k.startsWith("contato."));
    expect(chaves.length).toBeGreaterThan(10);
    chaves.forEach(k => { expect(EN[k]).toBeTruthy(); expect(ES[k]).toBeTruthy(); });
  });
});

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const jwt = (email, sub) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none" })}.${b64({ email, sub })}.assinatura`;
};

describe("ContatoAdmins (opt-in)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  async function montar(vinculo) {
    // Token antes do primeiro require: compartilhado le a sessao na carga.
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      const u = String(url);
      chamadas.push({ url: u, metodo: (opts.method || "GET").toUpperCase(),
        corpo: opts.body ? JSON.parse(opts.body) : null });
      if (u.includes("rpc/marcar_atividade")) return respostaJson({});
      if (u.includes("rpc/definir_contato_admin")) return respostaJson({ ok: true });
      if (u.includes("usuario_time?")) return respostaJson(vinculo ? [vinculo] : []);
      return respostaJson([]);
    });
    const { IdiomaProvider } = require("./i18n");
    const { ContatoAdmins } = require("./admin/configuracao");
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const show = jest.fn();
    await act(async () => {
      root.render(<IdiomaProvider><ContatoAdmins idTime={7} show={show}/></IdiomaProvider>);
    });
    await assentar(container);
    return { container, chamadas, show,
      desmontar: () => { act(() => root.unmount()); container.remove(); } };
  }

  test("admin liga o opt-in e salva pela RPC com telefone do cadastro", async () => {
    const { container, chamadas, show, desmontar } = await montar(
      { role: "admin", telefone: "51999998888", aceita_contato: false, canal_contato: "whatsapp" });
    expect(container.textContent).toContain(PT["contato.titulo"]);
    const sw = container.querySelector('[role="switch"]');
    expect(sw.getAttribute("aria-checked")).toBe("false");
    await act(async () => { sw.click(); });
    await assentar(container);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    const salvar = [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes(PT["contato.salvar"]));
    await act(async () => { salvar.click(); });
    await assentar(container);
    const rpc = chamadas.find(c => c.url.includes("rpc/definir_contato_admin"));
    expect(rpc.corpo).toEqual({ p_id_time: 7, p_aceita: true,
      p_canal: "whatsapp", p_telefone: "51999998888" });
    expect(show).toHaveBeenCalledWith(PT["contato.salvo"]);
    desmontar();
  });

  test("viewer (demo) nao ve a secao", async () => {
    const { container, desmontar } = await montar(
      { role: "viewer", telefone: null, aceita_contato: false, canal_contato: "whatsapp" });
    expect(container.textContent).not.toContain(PT["contato.titulo"]);
    desmontar();
  });
});

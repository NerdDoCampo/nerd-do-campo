/**
 * v1.105 medios do contato (auditoria v1.104, telas/cruzamento):
 * - botao do perfil publico com estados certos: visitante convidado a
 *   entrar (sem RPC), demo avisada cedo (sem formulario), erro de
 *   consulta com tentar de novo (botao nao some em silencio);
 * - formulario manda chave de idempotencia e retry reusa a mesma.
 * Banco (teto por destino, estado, locks) provado no dev + asserts
 * no ensaio SQL do CI.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BotaoContatoAdmin } from "./App";
import { FormularioContatoEmail } from "./contato";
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

async function montarBotao({ canal = "email", erroConsulta = false } = {}) {
  const chamadas = [];
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = String(url);
    chamadas.push(u);
    if (u.includes("rpc/contato_canal_disponivel")) {
      return erroConsulta
        ? respostaJson({ message: "boom" }, false, 500)
        : respostaJson(canal);
    }
    if (u.includes("usuario_time?")) return respostaJson([]);
    return respostaJson({});
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const toast = jest.fn();
  await act(async () => {
    root.render(
      <IdiomaProvider>
        <BotaoContatoAdmin time={{ id_time: 7, nome: "Time Destino" }} mostrarToast={toast} />
      </IdiomaProvider>
    );
  });
  await assentar();
  return { container, root, chamadas, toast };
}
const botaoPorTexto = (container, texto) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent.includes(texto));

describe("BotaoContatoAdmin (perfil publico)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => {
    global.fetch = fetchOriginal;
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  test("visitante clica e ganha convite p/ entrar, sem RPC de contato", async () => {
    const { container, chamadas } = await montarBotao();
    const btn = botaoPorTexto(container, PT["contato.chamar_email"]);
    expect(btn).toBeTruthy();
    await act(async () => { btn.click(); });
    await assentar();
    expect(container.textContent).toContain(PT["contato.precisa_login_email"]);
    expect(container.querySelector('a[href="/admin"]')).toBeTruthy();
    expect(chamadas.some((u) => u.includes("contato_admin_time"))).toBe(false);
    expect(container.querySelector("textarea")).toBeNull();
  });

  test("demo e avisada cedo, sem abrir formulario", async () => {
    sessionStorage.setItem("ndc_token", jwt("vemtestar@nerddocampo.com.br", "demo-1"));
    const { container } = await montarBotao();
    const btn = botaoPorTexto(container, PT["contato.chamar_email"]);
    await act(async () => { btn.click(); });
    await assentar();
    expect(container.textContent).toContain(PT["contato.demo_nao_pode"]);
    expect(container.querySelector("textarea")).toBeNull();
  });

  test("erro de consulta mostra aviso com tentar de novo (nao some)", async () => {
    const { container } = await montarBotao({ erroConsulta: true });
    expect(container.textContent).toContain(PT["contato.erro_consulta"]);
    expect(botaoPorTexto(container, PT["contato.tentar_de_novo"])).toBeTruthy();
  });
});

describe("FormularioContatoEmail idempotencia", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("retry apos falha reusa a mesma chave de idempotencia", async () => {
    const corpos = [];
    let tentativa = 0;
    global.fetch = jest.fn(async (url, opts = {}) => {
      corpos.push(JSON.parse(opts.body));
      tentativa += 1;
      return tentativa === 1
        ? respostaJson({ ok: false, erro: "envio_falhou" }, false, 502)
        : respostaJson({ ok: true });
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const onFechar = jest.fn();
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <FormularioContatoEmail idTimeDestino={7} nomeTime="Time Destino"
            mensagemInicial="Olá! Bora marcar um amistoso?" token="tok"
            onFechar={onFechar} onSucesso={() => {}} />
        </IdiomaProvider>
      );
    });
    await assentar();
    const enviar = botaoPorTexto(container, PT["contato.email_enviar"]);
    await act(async () => { enviar.click(); });
    await esperarAte(() => container.textContent.includes(PT["contato.erro_envio"]));
    await act(async () => { enviar.click(); });
    await esperarAte(() => onFechar.mock.calls.length > 0);
    expect(corpos).toHaveLength(2);
    expect(corpos[0].idempotencia).toBeTruthy();
    expect(corpos[1].idempotencia).toBe(corpos[0].idempotencia);
  });
});

/**
 * Interação v1.93: RecuperarSenha (antes 0% — nenhum teste tocava a tela).
 * Fluxo real com fetch mockado: validações não chamam a rede, sucesso
 * grava via PUT /auth/v1/user + baixa a marca de senha provisória e
 * limpa o token do hash; erro do servidor e erro de rede (Safari
 * "Load failed") viram mensagem amigável, nunca texto cru.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import RecuperarSenha, { ehLinkRecuperacao } from "./RecuperarSenha";

global.IS_REACT_ACT_ENVIRONMENT = true;

function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function montar() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<RecuperarSenha />); });
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
async function preencherEEnviar(container, senha, confirma) {
  digitar(container.querySelector("#rec-nova-senha"), senha);
  digitar(container.querySelector("#rec-confirma-senha"), confirma);
  await act(async () => { container.querySelector('button[type="submit"]').click(); });
  await act(async () => {});
}

describe("RecuperarSenha: interação e escrita (v1.93)", () => {
  const fetchOriginal = global.fetch;
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => {
    global.fetch = fetchOriginal;
    window.history.replaceState(null, "", "/");
  });

  test("ehLinkRecuperacao só aceita hash de recovery com token", () => {
    window.history.replaceState(null, "", "/admin#access_token=abc&type=recovery");
    expect(ehLinkRecuperacao()).toBe(true);
    window.history.replaceState(null, "", "/admin#access_token=abc&type=signup");
    expect(ehLinkRecuperacao()).toBe(false);
    window.history.replaceState(null, "", "/admin");
    expect(ehLinkRecuperacao()).toBe(false);
  });

  test("sem token no hash: link inválido e botão travado (sem escrita)", async () => {
    global.fetch = jest.fn();
    window.history.replaceState(null, "", "/admin");
    const { container, desmontar } = await montar();
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/Link inválido ou expirado/);
    expect(container.querySelector('button[type="submit"]').getAttribute("aria-disabled")).toBe("true"); // v1.129 Md5: sem disabled nativo
    expect(global.fetch).not.toHaveBeenCalled();
    desmontar();
  });

  test("senha fraca e senhas diferentes barram antes da rede", async () => {
    global.fetch = jest.fn();
    window.history.replaceState(null, "", "/admin#access_token=tok123&type=recovery");
    const { container, desmontar } = await montar();
    await preencherEEnviar(container, "abc1", "abc1"); // curta: <8
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/pelo menos 8 caracteres, com letra e número/);
    await preencherEEnviar(container, "senha123", "senha124");
    expect(container.querySelector('[role="alert"]').textContent).toMatch(/não coincidem/);
    expect(global.fetch).not.toHaveBeenCalled();
    desmontar();
  });

  test("sucesso: PUT da senha com o token, baixa provisória, limpa hash", async () => {
    global.fetch = jest.fn(async () => respostaJson({}));
    window.history.replaceState(null, "", "/admin#access_token=tok123&type=recovery");
    const { container, desmontar } = await montar();
    await preencherEEnviar(container, "senha123", "senha123");
    expect(container.textContent).toContain("Senha redefinida com sucesso!");
    expect(container.querySelector('a[href="/admin"]')).not.toBeNull();
    const chamadas = global.fetch.mock.calls;
    expect(chamadas).toHaveLength(2);
    expect(String(chamadas[0][0])).toContain("/auth/v1/user");
    expect(chamadas[0][1].method).toBe("PUT");
    expect(JSON.parse(chamadas[0][1].body)).toEqual({ password: "senha123" });
    expect(chamadas[0][1].headers.Authorization).toBe("Bearer tok123");
    expect(String(chamadas[1][0])).toContain("/rest/v1/rpc/senha_provisoria_trocada");
    expect(chamadas[1][1].method).toBe("POST");
    expect(window.location.hash).toBe("");
    desmontar();
  });

  test("erro do servidor (token expirado) traduz, sem JSON cru", async () => {
    global.fetch = jest.fn(async () => respostaJson({ msg: "invalid token, expired" }, false, 401));
    window.history.replaceState(null, "", "/admin#access_token=tok123&type=recovery");
    const { container, desmontar } = await montar();
    await preencherEEnviar(container, "senha123", "senha123");
    const alerta = container.querySelector('[role="alert"]').textContent;
    expect(alerta).not.toContain("invalid token");
    expect(alerta.length).toBeGreaterThan(10);
    expect(container.textContent).not.toContain("Senha redefinida com sucesso!");
    desmontar();
  });

  test("erro de rede do Safari (Load failed) vira mensagem de conexão", async () => {
    global.fetch = jest.fn(async () => { throw new TypeError("Load failed"); });
    window.history.replaceState(null, "", "/admin#access_token=tok123&type=recovery");
    const { container, desmontar } = await montar();
    await preencherEEnviar(container, "senha123", "senha123");
    const alerta = container.querySelector('[role="alert"]').textContent;
    expect(alerta).not.toContain("Load failed");
    expect(alerta).toMatch(/servidor não respondeu|internet|conex/i);
    // botão volta a ficar utilizável para tentar de novo
    expect(container.querySelector('button[type="submit"]').disabled).toBe(false);
    desmontar();
  });
});

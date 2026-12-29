/**
 * v1.131 (auditoria geral v1.129, 2a de 3, telas+banco): celulas
 * inline camisa/posicao no padrao CampoInline (M3), tabela->card
 * com thead sr-only (M6) e disabled nativo residual fora (M7).
 * Banco M1/M2 provados no dev + scripts/conferir-banco-vivo.test.py.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { CamisaCell, PosicaoCell, ToggleCell, NumCell } from "./admin/jogos";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<IdiomaProvider>{elemento}</IdiomaProvider>);
  });
  return { container, root };
}
async function desmontar({ container, root }) {
  await act(async () => root.unmount());
  container.remove();
}
function tecla(el, key) {
  el.dispatchEvent(new window.KeyboardEvent("keydown",
    { key, bubbles: true, cancelable: true }));
}

describe("v1.131 M3 celulas inline camisa/posicao", () => {
  const pa = { id_participacao: 1, id_partida: 1, camisa: "9",
    id_posicao: 2, posicao: { nome: "Atacante" },
    jogador: { apelido: "Ze", nome: "Jose" } };

  test("camisa: botao real com jogador+valor, Escape cancela e foco volta", async () => {
    const show = jest.fn(); const reload = jest.fn();
    const m = await montar(
      <CamisaCell pa={pa} reload={reload} show={show} readOnly={false} />);
    const btn = m.container.querySelector("button");
    expect(btn).toBeTruthy();
    expect(btn.getAttribute("role")).toBeNull();
    expect(btn.getAttribute("aria-label")).toContain("Ze");
    expect(btn.getAttribute("aria-label")).toContain("9");
    await act(async () => { btn.focus(); btn.click(); });
    const input = m.container.querySelector("input");
    expect(input).toBeTruthy();
    expect(document.activeElement).toBe(input);
    await act(async () => {
      input.value = "10";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
      tecla(input, "Escape");
    });
    // Escape nao salva: sem reload/show e o botao volta com o foco
    expect(reload).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
    const btn2 = m.container.querySelector("button");
    expect(btn2.textContent).toContain("9");
    expect(document.activeElement).toBe(btn2);
    await desmontar(m);
  });

  test("posicao: botao real com jogador+valor, Escape fecha e foco volta", async () => {
    const posicoes = [{ id_posicao: 2, nome: "Atacante" },
                      { id_posicao: 3, nome: "Goleiro" }];
    const m = await montar(
      <PosicaoCell pa={pa} posicoes={posicoes} reload={jest.fn()}
        show={jest.fn()} readOnly={false} />);
    const btn = m.container.querySelector("button");
    expect(btn.getAttribute("role")).toBeNull();
    expect(btn.getAttribute("aria-label")).toContain("Ze");
    expect(btn.getAttribute("aria-label")).toContain("Atacante");
    await act(async () => { btn.focus(); btn.click(); });
    const select = m.container.querySelector("select");
    expect(select).toBeTruthy();
    expect(select.getAttribute("aria-label")).toContain("Ze");
    await act(async () => { tecla(select, "Escape"); });
    const btn2 = m.container.querySelector("button");
    expect(document.activeElement).toBe(btn2);
    await desmontar(m);
  });
});

describe("v1.131 M6 tabela->card mantem cabecalho p/ leitor de tela", () => {
  test("Admin/App/Super: thead sr-only, nunca display:none", () => {
    for (const f of ["src/Admin.jsx", "src/App.jsx", "src/Super.jsx"]) {
      const s = ler(f);
      expect(s).not.toContain(".tabela-cards thead{display:none}");
      expect(s).toContain(".tabela-cards thead{position:absolute");
      expect(s).toContain("clip-path:inset(50%)");
    }
  });
});

describe("v1.131 M7 disabled nativo residual fora dos envios", () => {
  test("pontos da auditoria usam aria-disabled + guarda", () => {
    const app = ler("src/App.jsx");
    expect(app).not.toContain(" disabled={chamando}");
    expect(app).not.toContain(" disabled={saving}");
    expect(app).toContain("aria-disabled={chamando || undefined}");
    const acomp = ler("src/admin/acompanhar.jsx");
    expect(acomp).not.toContain(" disabled={salvando}");
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).not.toContain(" disabled={ocupado}");
    expect(comp).not.toContain(" disabled={exportando || loadingImport}");
    expect(comp).not.toContain(" disabled={loadingImport}");
    expect(comp).not.toContain(" disabled={uploading}");
    const jogos = ler("src/admin/jogos.jsx");
    expect(jogos).not.toContain("onClick={toggle} disabled=");
    expect(jogos).not.toContain("change(val + 1)} disabled=");
    expect(jogos).not.toContain("change(val - 1)} disabled=");
  });

  test("toggle/num readOnly: aria-disabled, sem atributo disabled, clique nao grava", async () => {
    const pa = { id_participacao: 1, titular: "S", cartao_amarelo: 0 };
    const m = await montar(<>
      <ToggleCell pa={pa} field="titular" reload={jest.fn()}
        show={jest.fn()} readOnly />
      <NumCell pa={pa} field="cartao_amarelo" reload={jest.fn()}
        show={jest.fn()} readOnly />
    </>);
    const botoes = [...m.container.querySelectorAll("button")];
    expect(botoes.length).toBe(3);
    for (const b of botoes) {
      expect(b.hasAttribute("disabled")).toBe(false);
      expect(b.getAttribute("aria-disabled")).toBe("true");
    }
    await act(async () => { botoes[0].focus(); botoes[0].click(); });
    expect(document.activeElement).toBe(botoes[0]); // foco nao cai
    await desmontar(m);
  });
});

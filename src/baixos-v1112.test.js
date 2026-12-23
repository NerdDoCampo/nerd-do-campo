/**
 * v1.112 baixos da auditoria v1.110 (telas):
 * Enter submete modal pelo primario, snapshot por chave nao alarma
 * campo tardio, soft-404 de subrota, fontes >=12, historico replace.
 */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { Modal, Btn } from "./admin/compartilhado";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}

describe("baixos v1.112", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  test("Enter num input clica o primario, nao o secundario", async () => {
    const salvar = jest.fn(); const cancelar = jest.fn();
    const { container, desmontar } = await montar(
      <Modal title="Teste" onClose={() => {}}>
        <input aria-label="Nome" defaultValue="x" />
        <Btn variant="secondary" onClick={cancelar}>Cancelar</Btn>
        <Btn onClick={salvar}>Salvar</Btn>
      </Modal>);
    const input = container.querySelector("input");
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(salvar).toHaveBeenCalledTimes(1);
    expect(cancelar).not.toHaveBeenCalled();
    desmontar();
  });

  test("campo que aparece depois da foto nao gera descarte falso", async () => {
    const onClose = jest.fn();
    function Harness() {
      const [extra, setExtra] = useState(false);
      return (
        <Modal title="Teste" onClose={onClose}>
          <input aria-label="Nome" defaultValue="x" />
          {extra && <input aria-label="Extra" defaultValue="preenchido" />}
          <button type="button" onClick={() => setExtra(true)}>mostrar</button>
        </Modal>
      );
    }
    const { container, desmontar } = await montar(<Harness />);
    const nome = container.querySelector('input[aria-label="Nome"]');
    await act(async () => { nome.focus(); });
    const mostrar = [...container.querySelectorAll("button")].find(b => b.textContent === "mostrar");
    await act(async () => { mostrar.click(); });
    const fechar = container.querySelector(".ndc-modal-fechar");
    await act(async () => { fechar.click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("contratos estaticos: subrota 404, fonte minima, replace", () => {
    const vercel = JSON.parse(ler("vercel.json"));
    expect(vercel.rewrites.some(r => r.source.includes(":path*"))).toBe(false);
    expect(vercel.rewrites.some(r => r.statusCode === 404)).toBe(true);
    const admin = ler("src/Admin.jsx");
    expect(admin).toContain('aplicarHistorico("replace", urlComParams(window.location.href, saindoNova');
    expect(admin).not.toContain('label:"Contato de outros admins"');
    for (const f of ["src/Admin.jsx", "src/App.jsx", "src/Super.jsx", "src/Conheca.jsx"]) {
      expect(ler(f)).not.toMatch(/fontSize:\s*11(?=[,\s}])/);
    }
  });
});

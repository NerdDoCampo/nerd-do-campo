/**
 * v1.132 (auditoria geral v1.129, 3a de 3, profundidade): baixos de
 * telas B2/B4/B5/B6/B12/B15/B16 + banco B2 (reautenticacao) +
 * assinatura sem opacity (axe color-contrast). Contrato/E2E/RLS/
 * dependencias provados nos scripts e no E2E de navegador.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider, SeletorIdioma } from "./i18n";
import { EstadoVazio, TrocarSenhaProvisoria, C } from "./admin/compartilhado";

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

test("B6 seletor de idioma mostra PT/EN/ES escrito, nao so bandeira", async () => {
  const m = await montar(<SeletorIdioma C={C} />);
  const textos = [...m.container.querySelectorAll("button")]
    .map((b) => b.textContent.trim());
  expect(textos).toEqual(expect.arrayContaining(["PT", "EN", "ES"]));
  await desmontar(m);
});

test("B2 EstadoVazio usa h3 (nao injeta h2 dentro do modulo)", async () => {
  const m = await montar(
    <EstadoVazio icone="⚽" titulo="Nada aqui" texto="Sem itens." />);
  expect(m.container.querySelector("h3")?.textContent).toBe("Nada aqui");
  expect(m.container.querySelector("h2")).toBeNull();
  // icone decorativo fora do SR (B5)
  expect(m.container.querySelector('[aria-hidden="true"]')).toBeTruthy();
  await desmontar(m);
});

test("B2 troca de senha provisoria pede a senha atual (reautenticacao)", async () => {
  const m = await montar(
    <TrocarSenhaProvisoria onDone={() => {}} onSair={() => {}} />);
  const rotulos = [...m.container.querySelectorAll("label")]
    .map((l) => l.textContent);
  expect(rotulos.some((r) => /atual/i.test(r))).toBe(true);
  expect(ler("src/admin/compartilhado.jsx"))
    .toContain("current_password: atual");
  await desmontar(m);
});

test("B4 forced-colors e B16 metadados por idioma existem", () => {
  expect(ler("public/index.html")).toContain("forced-colors: active");
  expect(ler("src/i18n.js")).toContain("og:locale");
  expect(ler("src/i18n.js")).toContain("home.subtitulo");
});

test("assinatura intacta sem opacity que derrubava contraste (axe)", () => {
  const app = ler("src/App.jsx");
  expect(app).toContain("Designed by Caxpa Augsten");
  expect(app).not.toContain('letterSpacing:"0.08em", opacity:0.85');
});

test("B12 logo do hero com dimensao e prioridade; B15 alvos 24px", () => {
  const app = ler("src/App.jsx");
  expect(app).toContain('width="120" height="120" fetchPriority="high"');
  expect(ler("src/admin/mensalidades.jsx")).toContain("minHeight:24");
  expect(ler("src/admin/cadastros.jsx")).toContain("minHeight:24");
});

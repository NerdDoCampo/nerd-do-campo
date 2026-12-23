/**
 * v1.115 acessibilidade mecanica (auditoria v1.112 telas B-T1..B-T10):
 * manifest honesto, th com scope, titulos do Conheca, MenuAcoes por
 * teclado, seletor de idioma em erro, offline x nova versao,
 * parametro invalido detectavel, Enter so em campo de texto.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { MenuAcoes, Modal, Btn } from "./admin/compartilhado";
import { TelaChunkOffline } from "./offline";
import { parametroInvalido, ABAS_PUBLICAS } from "./navegacao";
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

describe("a11y v1.115", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  test("manifest declara o tamanho real dos screenshots", () => {
    const manifest = JSON.parse(ler("public/manifest.json"));
    for (const shot of manifest.screenshots) {
      const buf = fs.readFileSync(path.join(process.cwd(), "public", shot.src));
      // PNG IHDR: largura/altura nos bytes 16..24
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      expect(shot.sizes).toBe(`${w}x${h}`);
    }
  });

  test("todo th de tela tem scope", () => {
    const arquivos = [];
    const andar = (dir) => {
      for (const nome of fs.readdirSync(dir)) {
        const caminho = path.join(dir, nome);
        if (fs.statSync(caminho).isDirectory()) andar(caminho);
        else if (nome.endsWith(".jsx")) arquivos.push(caminho);
      }
    };
    andar(path.join(process.cwd(), "src"));
    const semScope = [];
    for (const arquivo of arquivos) {
      const texto = fs.readFileSync(arquivo, "utf8");
      for (const m of texto.matchAll(/<th(?=[\s>])[^>]*>/g))
        if (!/\bscope=/.test(m[0])) semScope.push(`${arquivo}: ${m[0].slice(0, 60)}`);
    }
    expect(semScope).toEqual([]);
  });

  test("Conheca tem hierarquia h2/h3 e toque coarse tem largura", () => {
    const conheca = ler("src/Conheca.jsx");
    expect(conheca).toContain("<h2");
    expect(conheca).toContain("<h3");
    expect(ler("public/index.html")).toContain("button { min-width: 44px; }");
  });

  test("Craque e Confirmar mostram seletor de idioma tambem em erro", () => {
    for (const arquivo of ["src/Craque.jsx", "src/Confirmar.jsx"]) {
      const texto = ler(arquivo);
      const ocorrencias = (texto.match(/<SeletorIdioma/g) || []).length;
      expect(ocorrencias).toBeGreaterThanOrEqual(3);
    }
  });

  test("MenuAcoes: abre com foco no item, seta navega, Esc devolve foco", async () => {
    const acao = jest.fn();
    const { container, desmontar } = await montar(
      <MenuAcoes acoes={[{ label: "Editar", onClick: acao }, { label: "Excluir", onClick: () => {}, perigoso: true }]} />);
    const botao = container.querySelector('button[aria-haspopup="menu"]');
    await act(async () => { botao.click(); });
    const itens = [...container.querySelectorAll('[role="menuitem"]')];
    expect(itens).toHaveLength(2);
    expect(document.activeElement).toBe(itens[0]);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(itens[1]);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(botao);
    desmontar();
  });

  test("chunk que falhou ONLINE diz nova versao, nao sem conexao", async () => {
    const { container, desmontar } = await montar(<TelaChunkOffline onTentar={() => {}} />);
    expect(container.textContent).toContain("Nova versão");
    desmontar();
  });

  test("parametro invalido: presente fora da lista avisa, ausente nao", () => {
    expect(parametroInvalido("xyz", ABAS_PUBLICAS)).toBe(true);
    expect(parametroInvalido("gols", ABAS_PUBLICAS)).toBe(false);
    expect(parametroInvalido(null, ABAS_PUBLICAS)).toBe(false);
    expect(parametroInvalido("", ABAS_PUBLICAS)).toBe(false);
  });

  test("Enter em campo date nao submete; em texto clica o primario seguinte", async () => {
    const primeiro = jest.fn(); const segundo = jest.fn();
    const { container, desmontar } = await montar(
      <Modal title="Teste" onClose={() => {}}>
        <input aria-label="Data" type="date" defaultValue="2026-01-01" />
        <Btn onClick={primeiro}>Adicionar</Btn>
        <input aria-label="Nome" defaultValue="x" />
        <Btn onClick={segundo}>Salvar</Btn>
      </Modal>);
    const data = container.querySelector('input[aria-label="Data"]');
    await act(async () => {
      data.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(primeiro).not.toHaveBeenCalled();
    expect(segundo).not.toHaveBeenCalled();
    const nome = container.querySelector('input[aria-label="Nome"]');
    await act(async () => {
      nome.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(segundo).toHaveBeenCalledTimes(1);
    expect(primeiro).not.toHaveBeenCalled();
    desmontar();
  });
});

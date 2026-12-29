/**
 * Testes de componente (v1.71) sem biblioteca nova: React DOM + act,
 * renderizando os componentes-base reais do painel no jsdom.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { IdiomaProvider } from "../i18n";
import { Btn, EstadoVazio, Input, ErroLeitura, Modal, useConfirm, Login } from "./compartilhado";
import { sortearTimes } from "./encontros";

global.IS_REACT_ACT_ENVIRONMENT = true;

function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  return {
    container,
    desmontar: () => { act(() => root.unmount()); container.remove(); },
  };
}

describe("componentes-base do painel", () => {
  test("Btn dispara onClick e respeita disabled", () => {
    const onClick = jest.fn();
    const { container, desmontar } = montar(
      <><Btn onClick={onClick}>Salvar</Btn><Btn onClick={onClick} disabled>Apagar</Btn></>
    );
    const [salvar, apagar] = container.querySelectorAll("button");
    act(() => { salvar.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(apagar.getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    act(() => { apagar.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("EstadoVazio mostra título/texto e ação clicável", () => {
    const onAcao = jest.fn();
    const { container, desmontar } = montar(
      <EstadoVazio icone="⚽" titulo="Nenhum jogador" texto="Cadastre o elenco." acaoLabel="Cadastrar" onAcao={onAcao} />
    );
    expect(container.textContent).toContain("Nenhum jogador");
    expect(container.textContent).toContain("Cadastre o elenco.");
    act(() => { container.querySelector("button").click(); });
    expect(onAcao).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("Input liga label ao campo e anuncia erro (aria-invalid + alert)", () => {
    const { container, desmontar } = montar(
      <Input label="Nome do jogador" error="Informe o nome" defaultValue="" />
    );
    const input = container.querySelector("input");
    const label = container.querySelector("label");
    expect(label.htmlFor).toBe(input.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const erro = container.querySelector('[role="alert"]');
    expect(erro.textContent).toBe("Informe o nome");
    expect(input.getAttribute("aria-describedby")).toBe(erro.id);
    desmontar();
  });

  test("ErroLeitura oferece tentar de novo (sem sucesso falso silencioso)", () => {
    const onRetry = jest.fn();
    const { container, desmontar } = montar(<ErroLeitura onRetry={onRetry} />);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    act(() => { container.querySelector("button").click(); });
    expect(onRetry).toHaveBeenCalledTimes(1);
    desmontar();
  });
});

describe("tela não mente (v1.77)", () => {
  test("Btn assíncrono trava duplo clique até terminar", async () => {
    let liberar;
    const onClick = jest.fn(() => new Promise(r => { liberar = r; }));
    const { container, desmontar } = montar(<Btn onClick={onClick}>Salvar</Btn>);
    const btn = container.querySelector("button");
    act(() => { btn.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    act(() => { btn.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    await act(async () => { liberar(); });
    expect(btn.getAttribute("aria-disabled")).toBeNull();
    desmontar();
  });

  test("segunda confirmação resolve a primeira com false", async () => {
    let apiConfirm = null;
    function Sonda() {
      apiConfirm = useConfirm();
      return <div>{apiConfirm.dialogo}</div>;
    }
    const { container, desmontar } = montar(<Sonda />);
    let p1, p2;
    act(() => { p1 = apiConfirm.confirmar("Primeira?"); });
    act(() => { p2 = apiConfirm.confirmar("Segunda?"); });
    await expect(p1).resolves.toBe(false);
    expect(container.textContent).toContain("Segunda?");
    const botoes = [...container.querySelectorAll("button")];
    const confirmar = botoes[botoes.length - 1];
    act(() => { confirmar.click(); });
    await expect(p2).resolves.toBe(true);
    desmontar();
  });

  test("Modal com campo alterado pede confirmação antes de fechar", () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <Modal title="Editar" onClose={onClose}><Input label="Nome" defaultValue="A" /></Modal>
    );
    const input = container.querySelector("input");
    act(() => { input.focus(); });
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, "B");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const fechar = container.querySelector('button[aria-label="Fechar"]');
    act(() => { fechar.click(); });
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain("descarta as alterações");
    const continuar = [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes("Continuar editando"));
    act(() => { continuar.click(); });
    expect(onClose).not.toHaveBeenCalled();
    act(() => { fechar.click(); });
    const descartar = [...container.querySelectorAll("button")]
      .find(b => b.textContent.includes("Descartar alterações"));
    act(() => { descartar.click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("Modal bloqueado não fecha", () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <Modal title="Salvando" onClose={onClose} bloqueado><div>...</div></Modal>
    );
    const fechar = container.querySelector('button[aria-label="Fechar"]');
    expect(fechar.getAttribute("aria-disabled")).toBe("true"); // v1.129 Md5
    act(() => { fechar.click(); });
    expect(onClose).not.toHaveBeenCalled();
    desmontar();
  });
});

describe("performance e fechamento (v1.78)", () => {
  test("Login e form semantico com autocomplete e submit", () => {
    const { container, desmontar } = montar(<Login onLogin={() => {}} />);
    const form = container.querySelector("form");
    expect(form).not.toBeNull();
    expect(container.querySelector('input[autocomplete="username"]')).not.toBeNull();
    expect(container.querySelector('input[autocomplete="current-password"]')).not.toBeNull();
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    desmontar();
  });

  test("sorteio Fisher-Yates: todos entram uma vez, rng deterministico", () => {
    const jogadores = Array.from({ length: 10 }, (_, i) => ({
      id_jogador: i + 1, nome: `J${i + 1}`, grupo: i % 2, ordemGrupo: i % 2, forca: (i % 5) + 1,
    }));
    let semente = 42;
    const rng = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
    const times = sortearTimes(jogadores, 2, rng);
    const ids = times.flat().map(j => j.id_jogador).sort((a, b) => a - b);
    expect(ids).toEqual([1,2,3,4,5,6,7,8,9,10]);
    expect(Math.abs(times[0].length - times[1].length)).toBeLessThanOrEqual(2);
  });
});

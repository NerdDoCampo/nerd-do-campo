/**
 * v1.111 medios da auditoria v1.110 (barata):
 * - guarda fora do caminho principal: modalidade da turma marca
 *   pendencia, switches role=switch no snapshot do Modal (admin e
 *   Super), Nova Partida com pendencia/beforeunload/cancelar;
 * - vigia de deploy confere pagina+bundle+Supabase e nao alarma
 *   versao superada; E2E agendado semanal; backup diario retencao 14.
 */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { Modal } from "./admin/compartilhado";
import { FormNovaPartida } from "./admin/jogos";
import { assentar, esperarAte } from "./espera-teste";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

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
const botoes = (c, re) => [...c.querySelectorAll("button")].filter(b => re.test(b.textContent));
async function clicar(el) {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
  await assentar(document.body);
}
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("guarda fora do caminho principal (v1.111)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; });

  test("Modal: mexer so num switch pede confirmacao ao fechar", async () => {
    const onClose = jest.fn();
    function Harness() {
      const [on, setOn] = useState(false);
      return (
        <Modal title="Permissoes" onClose={onClose}>
          <button type="button" role="switch" aria-checked={on} aria-label="Pode ver"
            onClick={() => setOn(v => !v)}>switch</button>
        </Modal>
      );
    }
    const { container, desmontar } = await montar(<Harness />);
    const sw = container.querySelector('[role="switch"]');
    await act(async () => { sw.focus(); });
    await clicar(sw);
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await clicar(container.querySelector(".ndc-modal-fechar"));
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain(PT["comum.descartar_alteracoes"]);
    await clicar(botoes(container, /Continuar editando/)[0]);
    expect(onClose).not.toHaveBeenCalled();
    await clicar(container.querySelector(".ndc-modal-fechar"));
    await clicar(botoes(container, /Descartar/)[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("Modal sem mexer fecha direto (switch no snapshot nao gera falso positivo)", async () => {
    const onClose = jest.fn();
    const { container, desmontar } = await montar(
      <Modal title="Permissoes" onClose={onClose}>
        <button type="button" role="switch" aria-checked={true} aria-label="Pode ver">switch</button>
      </Modal>);
    await clicar(container.querySelector(".ndc-modal-fechar"));
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("Nova Partida: digitar marca pendencia, beforeunload arma, cancelar confirma", async () => {
    global.fetch = jest.fn(async () => ({
      ok: true, status: 200,
      text: async () => "[]", json: async () => [],
    }));
    const onPendente = jest.fn();
    const onCancelar = jest.fn();
    const temporada = { id_temporada: 1, id_time: 1, data_inicio: "2026-01-01", data_fim: "2026-12-31" };
    const { container, desmontar } = await montar(
      <FormNovaPartida temporada={temporada} onSalvo={jest.fn()} onCancelar={onCancelar}
        onPendenteSemSalvar={onPendente} />);
    await esperarAte(() => container.querySelector('input[type="date"]'), { descricao: "form" });
    const disparar = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(disparar()).toBe(false);
    digitar(container.querySelector('input[type="date"]'), "2026-06-15");
    await assentar(container);
    expect(onPendente).toHaveBeenCalledWith(true);
    expect(disparar()).toBe(true);
    // cancelar pede confirmacao; continuar editando mantem o form
    await clicar(botoes(container, /^Cancelar$/)[0]);
    await esperarAte(() => container.textContent.includes(PT["jogos.sair_sem_salvar"]), { descricao: "dialogo" });
    expect(onCancelar).not.toHaveBeenCalled();
    await clicar(botoes(container, /^Cancelar$/)[0]);
    expect(onCancelar).not.toHaveBeenCalled();
    // cancelar de novo e descartar: sai e limpa a pendencia
    await clicar(botoes(container, /^Cancelar$/)[0]);
    await esperarAte(() => container.textContent.includes(PT["jogos.sair_sem_salvar"]), { descricao: "dialogo 2" });
    await clicar(botoes(container, /Descartar/)[0]);
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onPendente).toHaveBeenLastCalledWith(false);
    desmontar();
    expect(disparar()).toBe(false);
  });

  test("modalidade da turma marca dirty e Super tambem enxerga switch", () => {
    const cfg = ler("src/admin/configuracao.jsx");
    const trecho = cfg.slice(cfg.indexOf("function aplicarSubtipo"), cfg.indexOf("function aplicarSubtipo") + 300);
    expect(trecho).toContain("setDirty(true)");
    // v1.114: guarda unica em modalBase (Admin e Super importam)
    for (const arq of ["src/admin/compartilhado.jsx", "src/Super.jsx"]) {
      expect(ler(arq)).toContain("modalBase");
    }
    expect(ler("src/modalBase.jsx")).toContain('[role=\\"switch\\"]');
    expect(ler("src/modalBase.jsx")).toContain("aria-checked");
    for (const dic of [PT, EN, ES]) expect(dic["jogos.sair_sem_salvar"]).toBeTruthy();
  });
});

describe("vigia/E2E/backup (v1.111)", () => {
  test("vigia confere pagina, bundle e Supabase; versao superada nao alarma", () => {
    const y = ler(".github/workflows/conferir-deploy.yml") + ler("scripts/conferir-deploy.mjs");
    expect(y).toContain("asset-manifest.json");
    expect(y).toContain('id="root"');
    expect(y).toContain("nxztffulmvohduvudbhg");
    expect(y).toContain("rvkzzmguvooeqjossjzb");
    expect(y).toMatch(/maior_ou_igual|maiorOuIgual|superada/);
    expect(y).toContain("cancel-in-progress: true");
    expect(y).toContain("www.nerddocampo.com.br");
    expect(ler("vercel.json")).toContain('"installCommand": "npm ci"');
  });

  test("E2E agendado semanal e backup diario com retencao 14", () => {
    const e2e = ler(".github/workflows/e2e-dev.yml");
    expect(e2e).toContain("schedule:");
    expect(e2e).toContain('cron: "41 7 * * 1"');
    expect(e2e).toContain("workflow_dispatch:");
    const bk = ler("scripts/backup_semanal.py");
    expect(bk).toContain("RETENCAO = 14");
    expect(bk).toContain("backup diario");
    expect(bk).not.toContain("backup semanal do Nerd");
  });
});

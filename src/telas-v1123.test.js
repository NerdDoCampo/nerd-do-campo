/**
 * v1.123 (auditoria v1.121, 2a de 3, telas): M-T1 modal bloqueado
 * salvando, M-T2 refreshing visivel, M-T5 cadastro publico, M-T6
 * guarda completa. Renderizado: modal nao fecha/cancela salvando
 * (explicito e detectado pelo aria-busy do Btn), linha removida
 * entra na guarda, indicador de atualizando. Fonte: adocao
 * bloqueado={saving}/data-guarda/propsAtualizando e cadastro.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { Btn, Modal } from "./admin/compartilhado";
import {
  propsAtualizando, SinalAtualizando, IndicadorAtualizando,
  registrarAtualizando, totalAtualizando,
} from "./atualizando";
import { assentar } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const botaoPorTexto = (container, texto) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent.includes(texto));

describe("v1.123 M-T1 modal nao fecha salvando", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  test("detectado pelo aria-busy do Btn: X e Cancelar nao agem, aria-busy no dialogo", async () => {
    const onClose = jest.fn();
    let liberar;
    const salvar = () => new Promise((res) => { liberar = res; });
    const { container, desmontar } = montar(
      <Modal title="Editar" onClose={onClose}>
        <input aria-label="Nome" defaultValue="Alfa" />
        <Btn variant="secondary" onClick={onClose}>Cancelar</Btn>
        <Btn onClick={salvar}>Salvar</Btn>
      </Modal>
    );
    act(() => { botaoPorTexto(container, "Salvar").click(); });
    await assentar();
    const dialogo = container.querySelector('[role="dialog"]');
    expect(dialogo.getAttribute("aria-busy")).toBe("true");
    const fechar = container.querySelector('button[aria-label="Fechar"]');
    expect(fechar.getAttribute("aria-disabled")).toBe("true"); // v1.129 Md5
    act(() => { botaoPorTexto(container, "Cancelar").click(); });
    act(() => { fechar.click(); });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { liberar(); });
    await assentar();
    expect(dialogo.getAttribute("aria-busy")).toBeNull();
    act(() => { botaoPorTexto(container, "Cancelar").click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("bloqueado={saving} explicito nos CRUDs e Cancelar desabilitado (fonte)", () => {
    const cadastros = ler("src/admin/cadastros.jsx");
    expect((cadastros.match(/bloqueado=\{saving\}/g) || []).length).toBeGreaterThanOrEqual(7);
    expect(cadastros).toContain('disabled={saving} onClick={() => setModal(null)}');
    for (const arq of ["src/admin/eventos.jsx", "src/admin/financeiro.jsx",
      "src/admin/mensalidades.jsx", "src/admin/configuracao.jsx", "src/Super.jsx"]) {
      expect(ler(arq)).toContain("bloqueado={saving}");
    }
    expect(ler("src/admin/encontros.jsx")).toContain("bloqueado={savingMovEnc}");
    expect(ler("src/admin/jogos.jsx")).toContain("bloqueado={savingAdv}");
    expect(ler("src/admin/jogos.jsx")).toContain("bloqueado={!!modalSubst.salvando}");
    expect(ler("src/modalBase.jsx")).toContain('button[aria-busy="true"]');
  });
});

describe("v1.123 M-T6 guarda completa", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  test("linha dinamica removida: fechar pede confirmacao de descarte", async () => {
    const onClose = jest.fn();
    function Linhas() {
      const [linhas, setLinhas] = React.useState(["a", "b"]);
      return (
        <Modal title="Linhas" onClose={onClose}>
          {linhas.map((l) => (
            <div key={l}>
              <input aria-label={`Linha ${l}`} defaultValue={l} />
              <button onClick={() => setLinhas((atual) => atual.filter((x) => x !== l))}>
                Remover {l}
              </button>
            </div>
          ))}
        </Modal>
      );
    }
    const { container, desmontar } = montar(<Linhas />);
    await assentar();
    act(() => { botaoPorTexto(container, "Remover b").click(); });
    await assentar();
    act(() => { container.querySelector('button[aria-label="Fechar"]').click(); });
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain("descarta as alterações");
    desmontar();
  });

  test("temporada: 4 remover com data-guarda e escudo com value (fonte)", () => {
    const cadastros = ler("src/admin/cadastros.jsx");
    for (const marca of ["escudo-temporada", "uniforme-1", "uniforme-2", "uniforme-3"]) {
      expect(cadastros).toContain(`data-guarda="${marca}"`);
    }
    expect(cadastros).toContain('bucket="escudos" value={form.escudo_url}');
    expect(ler("src/Super.jsx")).toContain('data-guarda="comprovante"');
  });

  test("Super Config inline: pendencia, beforeunload e troca de aba (fonte)", () => {
    const sup = ler("src/Super.jsx");
    expect(sup).toContain("pendenteConfig");
    expect(sup).toContain("onPendenteSemSalvar");
    expect(sup).toContain("Alterações não salvas nesta tela");
    expect(sup).toContain("confirmarSaidaConfig");
    expect(sup).toContain('window.addEventListener("beforeunload", avisar)');
  });
});

describe("v1.123 M-T2 refreshing visivel", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  test("propsAtualizando: aria-busy + opacidade so quando ativo", () => {
    const ativo = propsAtualizando(true, { padding: 0 });
    expect(ativo["aria-busy"]).toBe(true);
    expect(ativo["data-atualizando"]).toBe(true);
    expect(ativo.style.opacity).toBe(0.65);
    expect(ativo.style.padding).toBe(0);
    const parado = propsAtualizando(false, { padding: 0 });
    expect(parado["aria-busy"]).toBeUndefined();
    expect(parado.style.opacity).toBeUndefined();
  });

  test("SinalAtualizando so aparece ativo, com role=status", () => {
    const { container, desmontar } = montar(
      <><SinalAtualizando ativo={false} rotulo="Atualizando…" />
        <SinalAtualizando ativo rotulo="Atualizando…" /></>
    );
    const sinais = container.querySelectorAll("[data-sinal-atualizando]");
    expect(sinais).toHaveLength(1);
    expect(sinais[0].getAttribute("role")).toBe("status");
    expect(sinais[0].textContent).toContain("Atualizando…");
    desmontar();
  });

  test("registro global conta por token e indicador aparece apos o atraso", async () => {
    jest.useFakeTimers();
    try {
      const { container, desmontar } = montar(<IndicadorAtualizando rotulo="Atualizando…" />);
      expect(container.querySelector("[data-indicador-atualizando]")).toBeNull();
      const token = {};
      act(() => { registrarAtualizando(token, true); });
      expect(totalAtualizando()).toBe(1);
      act(() => { jest.advanceTimersByTime(300); });
      expect(container.querySelector("[data-indicador-atualizando]")).not.toBeNull();
      act(() => { registrarAtualizando(token, false); });
      expect(totalAtualizando()).toBe(0);
      expect(container.querySelector("[data-indicador-atualizando]")).toBeNull();
      desmontar();
    } finally {
      jest.useRealTimers();
    }
  });

  test("adocao: useQuery registra e listas usam o helper (fonte)", () => {
    for (const arq of ["src/admin/compartilhado.jsx", "src/Super.jsx", "src/App.jsx"]) {
      expect(ler(arq)).toContain("useRegistrarAtualizando(refreshing)");
      expect(ler(arq)).toContain("IndicadorAtualizando");
    }
    expect(ler("src/Admin.jsx")).toContain('IndicadorAtualizando rotulo={t("comum.atualizando")}');
    for (const arq of ["src/admin/cadastros.jsx", "src/admin/financeiro.jsx",
      "src/admin/mensalidades.jsx", "src/admin/encontros.jsx"]) {
      expect(ler(arq)).toContain("propsAtualizando(");
    }
    expect(ler("src/admin/eventos.jsx")).toContain("SinalAtualizando");
  });
});

describe("v1.123 M-T5 cadastro publico (fonte)", () => {
  const app = ler("src/App.jsx");

  test("cidade digitada sem selecionar bloqueia; nome exato seleciona", () => {
    expect(app).toContain("resolverCidadeDigitada");
    expect(app).toContain('t("cadastro.erro.cidade_selecione")');
    expect(app).toContain('id="cad-cidade"');
    for (const idioma of ["pt", "en", "es"]) {
      expect(ler(`src/i18n/${idioma}.js`)).toContain('"cadastro.erro.cidade_selecione"');
      expect(ler(`src/i18n/${idioma}.js`)).toContain('"comum.atualizando"');
    }
  });

  test("resumo da turma mostra a modalidade (subtipo)", () => {
    expect(app).toContain("sub.descricao");
    expect(app).toContain('t("cadastro.entre_si_tit")');
  });

  test("form por passo (Enter avanca/envia), foco no passo e erro por campo", () => {
    expect(app).toContain("onSubmit={e => { e.preventDefault(); avancar(); }}");
    expect(app).toContain('if (!saving) enviar();');
    expect(app).toContain("refTituloPasso");
    expect(app).toContain('id="cad-erro" role="alert"');
    expect(app).toContain('aria-invalid={campoErro === "cad-cidade" || undefined}');
    expect(app).not.toContain("form.data_fundacao");
  });

  test("delta so carimbo versao_banco 1.123.0 na cadeia", () => {
    const delta = ler("docs/banco/v1123-telas.sql.txt");
    expect(delta).toContain("'versao_banco', '1.123.0'");
    expect(ler("docs/banco/cadeia.json")).toContain('"v1123-telas.sql.txt"');
    expect(ler("scripts/ensaiar-sql.sh")).toContain("is distinct from '1.132.0'"); // v1.124: carimbo avancou
  });
});

describe("v1.123 M-T5 cadastro renderizado", () => {
  const TIPOS_CAD = [
    { id_tipo_time: 1, descricao: "Futebol de Campo", status: "Ativo", eh_turma_fechada: false },
    { id_tipo_time: 2, descricao: "Futsal", status: "Ativo", eh_turma_fechada: false },
    { id_tipo_time: 4, descricao: "Turma Fechada", status: "Ativo", eh_turma_fechada: true },
  ];
  const CIDADES_CAD = [
    { id_cidade: 10, nome: "Porto Alegre", estado: "RS" },
    { id_cidade: 11, nome: "Canoas", estado: "RS" },
  ];
  function mockCadastro() {
    global.fetch = jest.fn(async (url) => {
      const u = String(url);
      const corpo = u.includes("tipo_time?") ? TIPOS_CAD
        : u.includes("cidade?") ? CIDADES_CAD
        : u.includes("posicao?") ? [] : [];
      return { ok: true, status: 200, text: async () => JSON.stringify(corpo), json: async () => corpo };
    });
  }
  const digitar = (input, valor) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    act(() => { setter.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  const selecionar = (select, valor) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
    act(() => { setter.call(select, valor); select.dispatchEvent(new Event("change", { bubbles: true })); });
  };

  test("cidade digitada sem selecionar bloqueia com foco; exata seleciona; resumo da turma com modalidade", async () => {
    mockCadastro();
    const { ModalSolicitacao } = require("./App");
    const { container: c, desmontar } = montar(<ModalSolicitacao onClose={() => {}} />);
    await assentar(c);
    digitar(c.querySelector("#cad-nome-time"), "Pelada FC");
    await act(async () => { botaoPorTexto(c, "Jogamos entre nós").click(); });
    selecionar(c.querySelector("#cad-subtipo"), "2");
    selecionar([...c.querySelectorAll("select")].find((s) => s.getAttribute("aria-label") === "Estado"), "RS");
    await assentar(c);
    digitar(c.querySelector("#cad-cidade"), "porto");
    await act(async () => { botaoPorTexto(c, "Próximo").click(); });
    await assentar(c);
    expect(c.textContent).toContain("Passo 1 de 2");
    expect(c.textContent).toContain("não selecionou nenhuma da lista");
    expect(c.querySelector("#cad-cidade").getAttribute("aria-invalid")).toBe("true");
    expect(c.querySelector("#cad-erro")).not.toBeNull();
    // nome exato (sem acento/caixa) seleciona sozinho e avanca
    digitar(c.querySelector("#cad-cidade"), "porto alegre");
    await act(async () => { c.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await assentar(c);
    expect(c.textContent).toContain("Passo 2 de 2");
    expect(c.textContent).toContain("Futsal — Jogamos entre nós");
    expect(c.textContent).toContain("Porto Alegre - RS");
    expect(document.activeElement.textContent).toContain("Dados do Responsável");
    desmontar();
  });

  test("useRegistrarAtualizando liga/desliga o registro global", async () => {
    const { useRegistrarAtualizando } = require("./atualizando");
    function Sonda({ ativo }) {
      useRegistrarAtualizando(ativo);
      return null;
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => { root.render(<Sonda ativo />); });
    expect(totalAtualizando()).toBe(1);
    act(() => { root.render(<Sonda ativo={false} />); });
    expect(totalAtualizando()).toBe(0);
    act(() => { root.render(<Sonda ativo />); });
    expect(totalAtualizando()).toBe(1);
    act(() => { root.unmount(); });
    expect(totalAtualizando()).toBe(0);
    container.remove();
  });

  test("confirmacao dentro do modal nao e barrada pelo salvamento", async () => {
    const { useConfirm } = require("./admin/compartilhado");
    const onClose = jest.fn();
    function ComConfirmacao() {
      const { confirmar, dialogo } = useConfirm();
      return (
        <Modal title="Vendedores" onClose={onClose}>
          <Btn onClick={async () => { if (await confirmar("Remover?")) onClose(); }}>Remover</Btn>
          {dialogo}
        </Modal>
      );
    }
    const { container, desmontar } = montar(<ComConfirmacao />);
    await act(async () => { botaoPorTexto(container, "Remover").click(); });
    await assentar(container);
    expect(container.textContent).toContain("Remover?");
    await act(async () => { botaoPorTexto(container, "Confirmar").click(); });
    await assentar(container);
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });
});

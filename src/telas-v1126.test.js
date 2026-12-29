/**
 * v1.126 (auditoria rigorosa v1.124, 2a de 3, telas/acessibilidade
 * + cotas): telas M1 filtros aria-pressed, M2 foco ao salvar
 * (Btn aria-disabled + trava), M3 confirmacao/descarte com foco +
 * aria-describedby + Escape cancela o alerta, M7 pagina publica
 * com erro de temporadas explicavel e retry local, M11 titulos
 * h1/h2/nome de dialogo/progressbar, M12 card publico acessivel +
 * tel:; banco M2 teto de bytes do storage + checks de texto.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { Btn, Modal, useConfirm } from "./admin/compartilhado";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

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
const botoes = (c) => [...c.querySelectorAll("button")];
const porTexto = (c, txt) => botoes(c).find((b) => b.textContent.includes(txt));

describe("v1.126 M2 Btn nao derruba o foco ao salvar", () => {
  test("disabled vira aria-disabled: focavel, clique barrado", () => {
    const onClick = jest.fn();
    const { container, desmontar } = montar(
      <Btn disabled onClick={onClick}>Salvar</Btn>);
    const btn = porTexto(container, "Salvar");
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    act(() => { btn.focus(); });
    expect(document.activeElement).toBe(btn);
    act(() => { btn.click(); });
    expect(onClick).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(btn);
    desmontar();
  });

  test("acao assincrona em voo: aria-busy, foco mantido, 2o clique barrado", async () => {
    let liberar;
    const onClick = jest.fn(() => new Promise((r) => { liberar = r; }));
    const { container, desmontar } = montar(
      <Btn onClick={onClick}>Salvar</Btn>);
    const btn = porTexto(container, "Salvar");
    act(() => { btn.focus(); });
    act(() => { btn.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute("aria-busy")).toBe("true");
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn.disabled).toBe(false);
    expect(document.activeElement).toBe(btn);
    act(() => { btn.click(); });
    expect(onClick).toHaveBeenCalledTimes(1);
    await act(async () => { liberar(); });
    expect(btn.getAttribute("aria-busy")).toBeNull();
    expect(document.activeElement).toBe(btn);
    desmontar();
  });

  test("copia do Super segue o mesmo padrao", () => {
    const super_ = ler("src/Super.jsx");
    expect(super_).toContain("aria-disabled={travado || undefined}");
    expect(super_).not.toContain("disabled={travado}");
    expect(ler("src/admin/compartilhado.jsx"))
      .not.toContain("disabled={travado}");
  });
});

describe("v1.126 M3 descarte com foco, descricao e Escape", () => {
  test("alerta recebe foco no botao seguro; Escape cancela o alerta e devolve o foco", () => {
    const onClose = jest.fn();
    const { container, desmontar } = montar(
      <Modal title="Editar" onClose={onClose}>
        <input aria-label="Nome" defaultValue="antes" />
      </Modal>);
    const campo = container.querySelector("input");
    act(() => {
      campo.focus();
      campo.value = "depois";
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const fechar = container.querySelector(".ndc-modal-fechar");
    act(() => { fechar.focus(); fechar.click(); });
    const alerta = container.querySelector('[role="alertdialog"]');
    expect(alerta).not.toBeNull();
    const descId = alerta.getAttribute("aria-labelledby"); // v1.129 Md5 nome proprio
    expect(descId).toBeTruthy();
    expect(document.getElementById(descId).textContent)
      .toMatch(/descarta|alter/i);
    // foco no botao seguro (continuar editando), nao no destrutivo
    expect(document.activeElement.textContent).toMatch(/continuar/i);
    expect(onClose).not.toHaveBeenCalled();
    // Escape cancela o ALERTA (modal segue aberto), foco volta ao X
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(fechar);
    // fechar de novo reabre o alerta; descartar fecha de verdade
    act(() => { fechar.click(); });
    expect(container.querySelector('[role="alertdialog"]')).not.toBeNull();
    act(() => { porTexto(container, "Descartar").click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("titulo do modal e h2 e nomeia o dialogo (M11)", () => {
    const { container, desmontar } = montar(
      <Modal title="Editar jogador" onClose={() => {}}><p>x</p></Modal>);
    const dialogo = container.querySelector('[role="dialog"]');
    const titulo = container.querySelector("h2");
    expect(titulo.textContent).toBe("Editar jogador");
    expect(dialogo.getAttribute("aria-labelledby")).toBe(titulo.id);
    desmontar();
  });

  test("modal sem titulo visivel ganha nome por ariaLabel (M11)", () => {
    const { container, desmontar } = montar(
      <Modal title="" ariaLabel="Bem-vindo" onClose={() => {}}><p>x</p></Modal>);
    const dialogo = container.querySelector('[role="dialog"]');
    expect(dialogo.getAttribute("aria-label")).toBe("Bem-vindo");
    expect(dialogo.getAttribute("aria-labelledby")).toBeNull();
    desmontar();
  });
});

function HarnessConfirmar({ perigoso }) {
  const { confirmar, dialogo } = useConfirm();
  return (
    <div>
      <button type="button"
        onClick={() => confirmar("Apagar o registro?", { perigoso })}>
        Pedir
      </button>
      {dialogo}
    </div>
  );
}

describe("v1.126 M3 confirmacao descrita e com foco seguro", () => {
  test("destrutiva: aria-describedby = mensagem, foco no Cancelar", async () => {
    jest.useFakeTimers();
    try {
      const { container, desmontar } = montar(<HarnessConfirmar perigoso />);
      act(() => { porTexto(container, "Pedir").click(); });
      const dialogo = container.querySelector('[role="dialog"]');
      const descId = dialogo.getAttribute("aria-describedby");
      expect(descId).toBeTruthy();
      expect(document.getElementById(descId).textContent)
        .toContain("Apagar o registro?");
      act(() => { jest.runOnlyPendingTimers(); });
      expect(document.activeElement.textContent).toMatch(/cancelar/i);
      desmontar();
    } finally { jest.useRealTimers(); }
  });

  test("comum: foco no Confirmar", async () => {
    jest.useFakeTimers();
    try {
      const { container, desmontar } = montar(
        <HarnessConfirmar perigoso={false} />);
      act(() => { porTexto(container, "Pedir").click(); });
      act(() => { jest.runOnlyPendingTimers(); });
      expect(document.activeElement.textContent).toMatch(/confirmar/i);
      desmontar();
    } finally { jest.useRealTimers(); }
  });
});

describe("v1.126 M1/M7/M11/M12 (fonte)", () => {
  test("M1 filtros com aria-pressed em todos os modulos", () => {
    const casos = [
      ["src/App.jsx", 'aria-pressed={tipoFiltro==="todos"}'],
      ["src/App.jsx", "aria-pressed={tipoFiltro===tp.descricao}"],
      ["src/App.jsx", "aria-pressed={filtro===v}"],
      ["src/admin/financeiro.jsx", "aria-pressed={filtroOrigem===k}"],
      ["src/admin/mensalidades.jsx", "aria-pressed={filtroStatus===k}"],
      ["src/admin/jogos.jsx", "aria-pressed={filtro===v}"],
      ["src/admin/publico.jsx", "aria-pressed={filtro===v}"],
      ["src/admin/eventos.jsx", 'aria-pressed={novoTipo==="atleta"}'],
      ["src/admin/cadastros.jsx", "aria-pressed={_sk===k}"],
      ["src/admin/compartilhado.jsx", "aria-pressed={on}"],
      ["src/Super.jsx", "aria-pressed={filtro===id}"],
      ["src/Super.jsx", "aria-pressed={filtroStatus===k}"],
      ["src/Super.jsx", "aria-pressed={filtroApp===k}"],
      ["src/Super.jsx", "aria-pressed={filtro===k}"],
      ["src/Super.jsx", "aria-pressed={sel}"],
    ];
    for (const [arq, trecho] of casos) expect(ler(arq)).toContain(trecho);
    // temporada em pilulas nao usa mais aria-current="true"
    expect(ler("src/admin/compartilhado.jsx"))
      .not.toContain('aria-current={on ? "true" : undefined}');
  });

  test("M7 erro de temporadas com explicacao e retry local", () => {
    const app = ler("src/App.jsx");
    expect(app).toContain("error: erroTemporadas, reload: reloadTemporadas");
    expect(app).toContain('t("publico.erro_carregar_temporadas")');
    expect(app).toContain('t("publico.sem_temporada_publica")');
    expect(app).toContain("reloadTemporadas && reloadTemporadas()");
  });

  test("M11 h1 login/troca, dialogos nomeados, progressbar, secoes", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).toContain('<h1 style={{ fontSize: 24');
    expect(comp).toContain('<h1 style={{ fontSize:21');
    const acompanhar = ler("src/admin/acompanhar.jsx");
    expect(acompanhar).toContain('ariaLabel={t("tour.bemvindo")}');
    expect(acompanhar).toContain('role="progressbar"');
    expect(acompanhar).toContain("aria-valuenow={pct}");
    expect(ler("src/admin/eventos.jsx"))
      .toContain('ariaLabel={tr("eventos.rel_vendas_titulo")}');
    const admin = ler("src/Admin.jsx");
    for (const chave of ["menu.mensalidades", "menu.caixa",
                         "menu.eventos", "menu.tiposmov", "menu.visaoapp"]) {
      expect(admin).toContain(`secTitle(t("${chave}"))`);
    }
    expect(ler("src/modalBase.jsx")).toContain("<h2 id={titleId}");
    expect(ler("src/contato.jsx")).toContain("<h2 id={tituloId}");
  });

  test("M12 card publico: sem botao gigante, nome-botao e tel:", () => {
    const app = ler("src/App.jsx");
    expect(app).not.toContain('role="button" tabIndex={0} aria-label={time.nome}');
    expect(app).toContain("href={`tel:${String(time.telefone)");
    expect(app).toContain('t("cardtime.ligar_para"');
  });

  test("i18n das chaves novas nos 3 idiomas", () => {
    for (const arq of ["src/i18n/pt.js", "src/i18n/en.js", "src/i18n/es.js"]) {
      const dic = ler(arq);
      for (const chave of ["publico.erro_carregar_temporadas",
                           "publico.sem_temporada_publica",
                           "cardtime.ligar_para",
                           "inicio.progresso_config"]) {
        expect(dic).toContain(`"${chave}"`);
      }
    }
  });
});

describe("v1.126 banco M2 cotas (delta)", () => {
  const delta = ler("docs/banco/v1126-telas-cotas.sql.txt");
  test("carimbo + cadeia", () => {
    expect(delta).toContain("'versao_banco', '1.126.0'");
    expect(ler("docs/banco/cadeia.json"))
      .toContain('"v1126-telas-cotas.sql.txt"');
  });
  test("storage: soma metadata size por prefixo com lock, insert+update", () => {
    expect(delta).toContain("cota_storage_bytes");
    expect(delta).toContain("metadata ->> 'size'");
    expect(delta).toContain("pg_advisory_xact_lock(");
    expect(delta).toContain("'cota_storage:' || new.bucket_id");
    expect(delta).toContain("209715200");
    expect(delta).toContain("before insert or update on storage.objects");
    expect(delta).toContain("o.id is distinct from new.id");
    expect(delta).toContain("cota_storage_excedida");
    expect(ler("src/regras.js")).toContain("cota_storage_excedida");
  });
  test("checks de comprimento do texto livre, guardados", () => {
    for (const trecho of [
      "('evento', 'nome', 200)",
      "('time_interno', 'nome', 100)",
      "('jogador', 'foto_url', 2048)",
      "('time', 'escudo_url', 2048)",
      "('campo', 'link_local', 2048)",
      "('jogador_contato', 'email', 254)",
      "('jogador_contato', 'telefone', 20)",
      "('mensalidade', 'observacoes', 5000)",
      "not valid",
      "validate constraint",
    ]) expect(delta).toContain(trecho);
  });
  test("ensaio cobra funcao/trigger/checks e carimbo novo", () => {
    const ensaio = ler("scripts/ensaiar-sql.sh");
    expect(ensaio).toContain("n < 105");
    expect(ensaio).toContain("is distinct from '1.130.0'");
    expect(ensaio).toContain("zz_trg_cota_storage_bytes");
    expect(ensaio).toContain("ck_v1126_%");
  });
});

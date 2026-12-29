/**
 * v1.129 (auditoria rigorosa v1.127, 2a de 3, telas+banco):
 * Md1 campo inline, Md3 320px, Md4 selecao por cor, Md5 foco,
 * Md6 impressao, Md8 estados secundarios, banco M1/M2.
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { CampoInline, Btn, parseNumeroInline } from "./admin/compartilhado";
import { elementosFocaveis } from "./modalAcessivel";
import { AvisoSecundario, Gols, Estatisticas, VisaoGeral, VisaoGeralTurma, temporadaPadrao } from "./App";
import { esperarAte } from "./espera-teste";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
function digitar(input, valor) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, "value").set;
  act(() => {
    setter.call(input, valor);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("v1.129 Md1 CampoInline", () => {
  test("parse milhar pt/en e teto local", async () => {
    expect(parseNumeroInline("1.234,56")).toBe(1234.56);
    expect(parseNumeroInline("1,234.56")).toBe(1234.56);
    expect(parseNumeroInline("12,50")).toBe(12.5);
    const onSalvar = jest.fn(async () => {});
    const { container, desmontar } = montar(
      <CampoInline valor={2} rotulo="Gols" onSalvar={onSalvar} />);
    const input = container.querySelector("input");
    expect(input.getAttribute("max")).toBe("999");
    act(() => { input.focus(); });
    digitar(input, "1000"); // acima do teto do banco: nao vai
    await act(async () => { input.blur(); });
    expect(onSalvar).not.toHaveBeenCalled();
    expect(input.value).toBe("2");
    const status = container.querySelector('[role="alert"]');
    expect(status).not.toBeNull();
    expect(status.style.fontSize).toBe("12px");
    desmontar();
  });

  test("Escape nao vaza (stopPropagation) e reverte", () => {
    const onSalvar = jest.fn(async () => {});
    const { container, desmontar } = montar(
      <div onKeyDown={() => { throw new Error("vazou pro modal"); }}>
        <CampoInline valor={3} rotulo="Gols" onSalvar={onSalvar} />
      </div>);
    const input = container.querySelector("input");
    act(() => { input.focus(); });
    digitar(input, "8");
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown",
        { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(input.value).toBe("3");
    expect(onSalvar).not.toHaveBeenCalled();
    desmontar();
  });

  test("componentes interativos fora do render (sem remontar)", () => {
    expect(ler("src/admin/jogos.jsx")).toContain("export function NumInputGols");
    expect(ler("src/admin/jogos.jsx")).not.toContain("const NumInput =");
    expect(ler("src/admin/eventos.jsx")).toContain("export function ThOrdenavel");
    expect(ler("src/admin/configuracao.jsx")).toContain("export function SwPermissao");
    expect(ler("src/admin/acompanhar.jsx")).toContain("export function OpcaoModoGol");
    // evento encerrado durante edicao: throw p/ CampoInline reverter
    expect(ler("src/admin/eventos.jsx")).toContain('throw new Error("evento_encerrado")');
  });
});

describe("v1.129 Md3/Md4/Md5 telas", () => {
  test("320px: cabecalhos quebram, raio empilha", () => {
    const app = ler("src/App.jsx");
    expect(app).toContain("ndc-header-home");
    expect(app).toContain("ndc-header-time-temporada");
    // bateria visual: a 500px o nome truncava p/ "N…" e o seletor
    // cortava — a quebra do cabecalho vale ate 720px, nao so 480px
    expect(app).toContain("@media(max-width:720px)");
    expect(app).toContain(".ndc-header-time-nome{flex:1 1 180px !important;}");
    expect(app).toContain(".ndc-raio-grid{grid-template-columns:1fr 1fr !important;}");
  });

  test("selecao nao e so cor", () => {
    expect(ler("src/admin/eventos.jsx")).toContain("aria-pressed={ativo}");
    expect(ler("src/admin/publico.jsx")).toContain("aria-pressed={temporadaSel?.id_temporada === tp.id_temporada}");
    expect(ler("src/admin/publico.jsx")).toContain('aria-current={aba===i ? "page" : undefined}');
    expect(ler("src/admin/acompanhar.jsx")).toContain("aria-expanded={!!aberto}");
    expect(ler("src/admin/mensalidades.jsx")).toContain('role="group" aria-label={tr("mensal.aba_mensal")}');
    // craque: toggle so na etapa de voto
    expect(ler("src/Craque.jsx")).toContain("aria-pressed={euId ? escolhido : undefined}");
  });

  test("sem disabled nativo nos envios (foco nao cai)", () => {
    for (const f of ["src/contato.jsx", "src/Confirmar.jsx", "src/Craque.jsx",
                     "src/RecuperarSenha.jsx"]) {
      expect(ler(f)).not.toMatch(/(?<!aria-)disabled=\{(enviando|salvando)/);
    }
    expect(ler("src/Super.jsx")).not.toContain("disabled={exportandoCsv}");
    expect(ler("src/modalBase.jsx")).not.toContain("disabled={bloqueadoEfetivo}");
    expect(ler("src/admin/compartilhado.jsx")).toContain("entrandoRef");
    expect(ler("src/admin/compartilhado.jsx")).not.toContain("handleLogin(DEMO_EMAIL, DEMO_SENHA); }} disabled={loading}");
  });

  test("Btn anuncia motivo da trava", () => {
    const { container, desmontar } = montar(
      <Btn disabled motivoTravado="Preencha o nome">Salvar</Btn>);
    const btn = container.querySelector("button");
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    const id = btn.getAttribute("aria-describedby");
    expect(id).toBeTruthy();
    expect(document.getElementById(id).textContent).toBe("Preencha o nome");
    desmontar();
  });

  test("modal: alertdialog com nome, confirmacao com nome proprio", () => {
    const base = ler("src/modalBase.jsx");
    expect(base).toContain('role="alertdialog" aria-labelledby={descarteTituloId}');
    expect(base).toContain("ariaLabel={estado.titulo || String(estado.msg");
    expect(ler("src/contato.jsx")).toContain('role="alertdialog" aria-labelledby={descarteTituloId}');
  });

  test("focaveis incluem summary/contenteditable/midia/iframe", () => {
    const div = document.createElement("div");
    div.innerHTML = "<summary>x</summary><div contenteditable='true'></div>" +
      "<video controls></video><iframe></iframe><button>ok</button>";
    document.body.appendChild(div);
    div.querySelectorAll("*").forEach(el => { el.getClientRects = () => [{}]; });
    const focaveis = elementosFocaveis(div);
    expect(focaveis.length).toBe(5);
    div.remove();
    expect(ler("src/modalAcessivel.js")).toContain("el.inert = true");
  });
});

describe("v1.129 Md6 impressao + Md8 estados", () => {
  test("grafico nao apaga, modal nao trunca, @page", () => {
    const fin = ler("src/admin/financeiro.jsx");
    expect(fin).toContain("grafico-barra");
    expect(fin).toContain("print-color-adjust: exact");
    expect(fin).toContain("@page{size:landscape;margin:10mm;}");
    expect(fin).toContain("@supports not selector(:has(div))");
    const ev = ler("src/admin/eventos.jsx");
    expect(ev).toContain(".ndc-modal-overlay, .ndc-modal-card, .ndc-modal-card-inner");
    expect(ev).toContain("max-height:none !important");
    expect(ev).toContain("@page { size:landscape; margin:10mm; }");
  });

  test("secundarias esperam e erro local com retry", () => {
    const app = ler("src/App.jsx");
    expect(app).toContain("function AvisoSecundario");
    expect(app).toContain("if (loading || lPart || lSimples) return <Spinner />;");
    expect(app).toContain("if (eGols || ePart || eSimples)");
    expect(app).toContain("if (l1 || l2 || l3 || l4) return <Spinner />;");
    expect(app).toContain("if (loading || lTurma || lEnc) return <Spinner />;");
  });

  test("AvisoSecundario renderiza erro com retry clicavel", () => {
    const onRetry = jest.fn();
    const { container, desmontar } = montar(<AvisoSecundario onRetry={onRetry} />);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    act(() => { container.querySelector("button").click(); });
    expect(onRetry).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("temporadaPadrao: atual, contendo hoje, futura, passada", () => {
    const dia = (off) => new Date(Date.now() + off * 864e5).toISOString().slice(0, 10);
    expect(temporadaPadrao([])).toBeNull();
    expect(temporadaPadrao([null])).toBeNull();
    const marcada = { id_temporada: 9, atual: true, data_inicio: dia(-400), data_fim: dia(-300) };
    expect(temporadaPadrao([{ id_temporada: 1, data_inicio: dia(-30), data_fim: dia(30) }, marcada]))
      .toBe(marcada);
    const recente = { id_temporada: 2, data_inicio: dia(-10), data_fim: dia(30) };
    expect(temporadaPadrao([{ id_temporada: 1, data_inicio: dia(-30), data_fim: dia(30) }, recente]))
      .toBe(recente);
    const proxima = { id_temporada: 3, data_inicio: dia(10), data_fim: dia(100) };
    expect(temporadaPadrao([{ id_temporada: 4, data_inicio: dia(50), data_fim: dia(100) }, proxima]))
      .toBe(proxima);
    const ultima = { id_temporada: 5, data_inicio: dia(-100), data_fim: dia(-10) };
    expect(temporadaPadrao([{ id_temporada: 6, data_inicio: dia(-300), data_fim: dia(-200) }, ultima]))
      .toBe(ultima);
  });

  test("Gols/Estatisticas/Turma: erro secundario com retry (Md8)", async () => {
    const fetchOriginal = global.fetch;
    let chamadas = 0;
    global.fetch = jest.fn(async () => {
      chamadas += 1;
      return { ok: false, status: 500, text: async () => "erro", json: async () => ({}) };
    });
    try {
      for (const elemento of [
        <Gols temporada={{ id_temporada: 1 }} />,
        <Estatisticas time={{ id_time: 1 }} temporada={{ id_temporada: 1 }} />,
        <VisaoGeralTurma temporada={{ id_temporada: 1 }} />,
        <VisaoGeral temporada={{ id_temporada: 1 }} />,
      ]) {
        const { container, desmontar } = montar(elemento);
        const botao = await esperarAte(
          () => container.querySelector('[role="alert"] button'),
          { descricao: "aviso secundario com retry" });
        const antes = chamadas;
        await act(async () => { botao.click(); });
        await esperarAte(() => chamadas > antes, { descricao: "retry refez consultas" });
        desmontar();
      }
    } finally { global.fetch = fetchOriginal; }
  });

  test("confirmar/craque: sucesso visivel com foco", () => {
    const conf = ler("src/Confirmar.jsx");
    expect(conf).toContain("carregar(true)");
    expect(conf).toContain("okRef");
    const craque = ler("src/Craque.jsx");
    expect(craque).toContain("avisoJaVotou");
    expect(craque).toContain("tituloJaVotouRef");
  });
});

describe("v1.129 banco M1/M2", () => {
  test("delta: conjunto de times, 11 views, carimbo", () => {
    const sql = ler("docs/banco/v1129-telas-banco.sql.txt");
    expect(sql).toContain("create or replace function public.times_com_modulo");
    expect(sql).toContain("'versao_banco', '1.129.0'");
    expect(sql).not.toContain("pode_modulo(b.id_time");
    expect((sql.match(/times_com_modulo\('/g) || []).length).toBe(11);
    // premiacao segue sem SELECT p/ anon
    expect(sql).not.toContain("grant select on table public.vw_premiacao_base to anon");
    expect(ler("docs/banco/cadeia.json")).toContain("v1129-telas-banco.sql.txt");
  });

  test("invariantes novas + trava nos helpers", () => {
    const conf = ler("scripts/conferir-banco-vivo.py");
    expect(conf).toContain("objetos_dono_estranho");
    expect(conf).toContain("policies_permissivas");
    expect(conf).toContain('"--invariantes" in sys.argv');
    for (const h of ["scripts/push_dev.py", "scripts/push_main.py"]) {
      expect(ler(h)).toContain('"--invariantes"');
      expect(ler(h)).toContain("invariantes do banco vivo quebradas");
    }
  });
});

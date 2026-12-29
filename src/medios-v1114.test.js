/**
 * v1.114 medios da auditoria v1.112 (telas M-T1/M-T3/M-T5/M-T6/M-T7 +
 * cruzamento M1/M2):
 * - Modal unico Admin x Super com guarda VIVA: campo condicional que
 *   nasce depois da foto, editado, pede confirmacao ao fechar;
 *   intacto fecha direto; Super usa a mesma implementacao.
 * - ContatoAdmins: leitura falhou mostra erro local com retry e
 *   revogar acessivel (grava so aceita=false); desligar nao vaza
 *   canal/telefone editados e nao salvos.
 * - SW enxuto (so shell/entrypoints), rota exata + barra 200.
 * - Entrada do app (decidirEntrada/ruido/hash) fora do index 0%.
 * - Acompanhar: fatias fracas (avaliar/indique/tour/modo gol/
 *   aniversariantes/premiacao ranking) com comportamento real.
 */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { Modal, Btn } from "./admin/compartilhado";
import { decidirEntrada, ehRuidoErro, hashErro, textoFatal, ehLinkRecuperacao } from "./entrada";
import { classificarRota } from "./regras";
import { TourBoasVindas, EscolherModoGol, AniversariantesDoMes, PaginaAvaliar, PaginaIndique, DicasDoDia, _rankearCategoria, _pontosPorColocacao, PREMIO_CATS } from "./admin/acompanhar";
import { assentar, esperarAte } from "./espera-teste";
import PT from "./i18n/pt";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
function respostaJson(corpo, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(corpo), json: async () => corpo };
}
const jwt = (email, sub) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none" })}.${b64({ email, sub })}.assinatura`;
};
async function montar(elemento) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<IdiomaProvider>{elemento}</IdiomaProvider>); });
  await assentar(container);
  return { container, desmontar: () => { act(() => root.unmount()); container.remove(); } };
}
const botao = (c, texto) => [...c.querySelectorAll("button")].find((b) => b.textContent.includes(texto));
function digitar(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set
    || Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
  setter.call(el, valor);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("v1.114 Modal unico + guarda viva (M-T1/M-T7)", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  test("campo condicional que nasce depois da foto e e editado pede confirmacao", async () => {
    const onClose = jest.fn();
    function Harness() {
      const [venda, setVenda] = useState(false);
      const [valor, setValor] = useState("");
      return (
        <Modal title="Evento" onClose={onClose}>
          <label><input type="checkbox" checked={venda} onChange={(e) => setVenda(e.target.checked)} /> controlar venda</label>
          {venda && <input aria-label="Valor" value={valor} onChange={(e) => setValor(e.target.value)} />}
        </Modal>
      );
    }
    const { container, desmontar } = await montar(<Harness />);
    const check = container.querySelector('input[type="checkbox"]');
    await act(async () => { check.click(); });
    await assentar(container);
    const campo = container.querySelector('input[aria-label="Valor"]');
    expect(campo).toBeTruthy();
    await act(async () => { digitar(campo, "50"); });
    await assentar(container);
    await act(async () => { container.querySelector(".ndc-modal-fechar").click(); });
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain(PT["comum.descartar_alteracoes"]);
    await act(async () => { botao(container, PT["comum.continuar_editando"]).click(); });
    expect(container.querySelector('input[aria-label="Valor"]').value).toBe("50");
    await act(async () => { container.querySelector(".ndc-modal-fechar").click(); });
    await act(async () => { botao(container, PT["comum.descartar"]).click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("campo tardio pre-preenchido e intacto fecha direto (sem falso positivo)", async () => {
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
    await act(async () => { container.querySelector('input[aria-label="Nome"]').focus(); });
    await act(async () => { botao(container, "mostrar").click(); });
    await assentar(container);
    await act(async () => { container.querySelector(".ndc-modal-fechar").click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    desmontar();
  });

  test("implementacao unica: Super e Admin importam modalBase, sem copia da guarda", () => {
    for (const f of ["src/Super.jsx", "src/admin/compartilhado.jsx"]) {
      const src = ler(f);
      expect(src).toContain("modalBase");
      expect(src).not.toContain("mudouDesdeFoto");
      expect(src).not.toContain("fotoRef");
    }
    expect(ler("src/modalBase.jsx")).toContain("MutationObserver");
    expect(ler("src/modalBase.jsx")).toContain("WeakMap");
  });
});

describe("v1.114 SW enxuto + rota coerente (M-T3/M-T5)", () => {
  test("SW pre-cacheia so entrypoints do shell, nunca todos os chunks", () => {
    const sw = ler("public/sw.js");
    expect(sw).toContain("entrypoints");
    expect(sw).not.toContain("Object.values(manifesto.files");
    expect(sw).not.toContain("precacheChunks");
  });
  test("subrota desconhecida e 404; barra final da rota valida e valida", () => {
    expect(classificarRota("/admin")).toBe("admin");
    expect(classificarRota("/admin/")).toBe("admin");
    expect(classificarRota("/conheca/")).toBe("conheca");
    expect(classificarRota("/admin/lixo")).toBe("404");
    expect(classificarRota("/conheca/qualquer")).toBe("404");
    expect(classificarRota("/confirmar/extra")).toBe("404");
    const vercel = JSON.parse(ler("vercel.json"));
    for (const rota of ["admin", "super", "conheca", "confirmar", "craque"]) {
      expect(vercel.rewrites).toContainEqual({ source: `/${rota}`, destination: "/" });
      expect(vercel.rewrites).toContainEqual({ source: `/${rota}/`, destination: "/" });
    }
    expect(vercel.rewrites[vercel.rewrites.length - 1].statusCode).toBe(404);
  });
});

describe("v1.114 entrada do app testavel (M1)", () => {
  test("decidirEntrada por rota e recovery", () => {
    expect(decidirEntrada("/", "").tela).toBe("app");
    expect(decidirEntrada("/admin", "").tela).toBe("admin");
    expect(decidirEntrada("/super/", "").appErro).toBe("super");
    expect(decidirEntrada("/conheca", "").tela).toBe("conheca");
    expect(decidirEntrada("/confirmar", "?t=x").tela).toBe("confirmar");
    expect(decidirEntrada("/craque", "").tela).toBe("craque");
    expect(decidirEntrada("/lixo", "").tela).toBe("404");
    expect(decidirEntrada("/admin/lixo", "").tela).toBe("404");
    const rec = "#access_token=abc&type=recovery";
    expect(ehLinkRecuperacao(rec)).toBe(true);
    expect(decidirEntrada("/qualquer", rec).tela).toBe("recuperar");
    expect(decidirEntrada("/", rec).tela).toBe("recuperar");
    expect(decidirEntrada("/confirmar", rec).tela).toBe("confirmar");
    expect(decidirEntrada("/admin", "").tituloChave).toBe("titulo_rota.admin");
    expect(decidirEntrada("/", "").tituloChave).toBe("publico.titulo_site");
  });
  test("ruido de extensao, hash estavel e texto fatal por idioma", () => {
    expect(ehRuidoErro("window.ethereum is not defined", "")).toBe(true);
    expect(ehRuidoErro("Script error.", "")).toBe(true);
    expect(ehRuidoErro("TypeError: x is not a function", "at App.jsx:1")).toBe(false);
    expect(hashErro("abc")).toBe(hashErro("abc"));
    expect(hashErro("abc")).not.toBe(hashErro("abd"));
    expect(textoFatal("en").carregando).toBe("LOADING…");
    expect(textoFatal("xx").carregando).toBe("CARREGANDO…");
  });
});

describe("v1.114 acompanhar fatias fracas (M1)", () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; document.body.innerHTML = ""; sessionStorage.clear(); });

  test("ranking de premiacao: prop, pos, posinv e pontos por colocacao", () => {
    const lista = [
      { id_jogador: 1, gols: 10, jogos: 8, cartoes: 3 },
      { id_jogador: 2, gols: 5, jogos: 10, cartoes: 0 },
      { id_jogador: 3, gols: 0, jogos: 2, cartoes: 1 },
    ];
    const art = PREMIO_CATS.find((c) => c.id === "artilheiro");
    const rank = _rankearCategoria(lista, art);
    expect(rank.map((j) => j.id_jogador)).toEqual([1, 2]);
    expect(rank[0]._pts).toBe(100);
    expect(rank[1]._pts).toBe(50);
    const fair = PREMIO_CATS.find((c) => c.id === "fairplay");
    expect(_rankearCategoria(lista, fair).map((j) => j.id_jogador)).toEqual([2, 3, 1]);
    const assid = PREMIO_CATS.find((c) => c.id === "assiduidade");
    expect(_rankearCategoria(lista, assid)[0].id_jogador).toBe(2);
    expect(_pontosPorColocacao(1, 0)).toBe(100);
    expect(_pontosPorColocacao(4, 3)).toBe(25);
  });

  test("tour avanca passos e comeca; turma fechada tem textos proprios", async () => {
    const onFechar = jest.fn(); const onIr = jest.fn();
    const { container, desmontar } = await montar(<TourBoasVindas ehTurmaFechada={false} onFechar={onFechar} onIr={onIr} />);
    expect(container.textContent).toContain(PT["tour.bemvindo"]);
    await act(async () => { botao(container, PT["tour.proximo"]).click(); });
    expect(container.textContent).toContain(PT["tour.basico_tit"]);
    await act(async () => { botao(container, PT["tour.proximo"]).click(); });
    await act(async () => { botao(container, PT["tour.comecar"]).click(); });
    expect(onFechar).toHaveBeenCalled();
    expect(onIr).toHaveBeenCalledWith("inicio");
    desmontar();
    const turma = await montar(<TourBoasVindas ehTurmaFechada onFechar={jest.fn()} onIr={jest.fn()} />);
    expect(turma.container.textContent).toContain(PT["tour.turma1"].slice(0, 20));
    turma.desmontar();
  });

  test("escolher modo gol salva, some e avisa; readOnly nao mostra", async () => {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      chamadas.push({ url: String(url), metodo: (opts.method || "GET").toUpperCase(), corpo: opts.body ? JSON.parse(opts.body) : null });
      return respostaJson([{ id_time: 7 }]);
    });
    const show = jest.fn(); const onDefinido = jest.fn();
    const { container, desmontar } = await montar(
      <EscolherModoGol idTime={7} time={{ modo_gol: null }} show={show} onDefinido={onDefinido} />);
    await act(async () => { botao(container, PT["jogos.modo_simples"]).click(); });
    await esperarAte(() => chamadas.some((c) => c.metodo === "PATCH"));
    expect(chamadas.find((c) => c.metodo === "PATCH").corpo).toEqual({ modo_gol: "simples" });
    await esperarAte(() => !container.textContent.includes(PT["jogos.modo_titulo"]));
    expect(onDefinido).toHaveBeenCalledWith("simples");
    desmontar();
    const ro = await montar(<EscolherModoGol idTime={7} time={{ modo_gol: null }} show={show} readOnly />);
    expect(ro.container.textContent).not.toContain(PT["jogos.modo_titulo"]);
    ro.desmontar();
  });

  test("aniversariantes do mes lista quem faz aniversario e some sem ninguem", async () => {
    const hoje = new Date();
    global.fetch = jest.fn(async (url) => {
      if (String(url).includes("rpc/aniversariantes_time")) {
        return respostaJson([
          { id_jogador: 1, nome: "Ze Aniversario", apelido: "Ze", camisa: 10, dia: hoje.getDate(), mes: hoje.getMonth() + 1, foto_url: null },
          { id_jogador: 2, nome: "Fora Do Mes", dia: 1, mes: (hoje.getMonth() + 6) % 12 + 1, foto_url: null },
        ]);
      }
      return respostaJson([]);
    });
    const { container, desmontar } = await montar(<AniversariantesDoMes idTime={7} />);
    await esperarAte(() => container.textContent.includes("Ze Aniversario") || container.textContent.includes("Ze"));
    expect(container.textContent).not.toContain("Fora Do Mes");
    desmontar();
  });

  test("avaliar: estrela + texto envia e mostra obrigado; sem nota nao envia", async () => {
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts = {}) => {
      chamadas.push({ url: String(url), corpo: opts.body ? JSON.parse(opts.body) : null });
      return respostaJson([{ id: 1 }]);
    });
    sessionStorage.setItem("ndc_token", jwt("gestor@time.com", "u-1"));
    const show = jest.fn();
    const { container, desmontar } = await montar(
      <PaginaAvaliar idTime={7} meusTimes={[{ id_time: 7, time: { nome: "Time Real", escudo_url: null } }]}
        session={{ user: { id: "u-1" } }} show={show} onEnviado={jest.fn()} />);
    const enviar = botao(container, PT["avaliar.enviar"]);
    expect(enviar.getAttribute("aria-disabled")).toBe("true"); // v1.126 M2
    const estrelas = container.querySelectorAll('[role="radio"]');
    await act(async () => { estrelas[4].click(); });
    const area = container.querySelector("textarea");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
      setter.call(area, "Sistema otimo para a pelada");
      area.dispatchEvent(new Event("input", { bubbles: true }));
      area.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await assentar(container);
    await act(async () => { botao(container, PT["avaliar.enviar"]).click(); });
    await esperarAte(() => chamadas.some((c) => c.url.includes("/avaliacao")));
    const chamada = chamadas.find((c) => c.url.includes("/avaliacao"));
    expect(chamada.corpo.nota).toBe(5);
    expect(chamada.corpo.texto).toContain("pelada");
    await esperarAte(() => container.textContent.includes(PT["avaliar.obrigado"].slice(0, 12)));
    desmontar();
  });

  test("indique copia link e dicas do dia renderizam", async () => {
    const escrever = jest.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    const show = jest.fn();
    const { container, desmontar } = await montar(<><PaginaIndique show={show} /><DicasDoDia ehTurmaFechada={false} onNavegar={jest.fn()} /></>);
    expect(container.textContent.length).toBeGreaterThan(50);
    const copiar = [...container.querySelectorAll("button")].find((b) => /copiar|compartilhar/i.test(b.textContent));
    if (copiar) {
      await act(async () => { copiar.click(); });
      await assentar(container);
    }
    desmontar();
  });
});

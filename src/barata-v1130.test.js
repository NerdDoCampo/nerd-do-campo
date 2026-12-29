/**
 * v1.130 (auditoria geral v1.129, 1a de 3, barata): modal com fundo
 * inerte de verdade (M1), role=button fora de linha/card (M2),
 * contraste de borda de campo (M4), aria-required/aria-pressed
 * (M5/M8) e XS (scroll-padding, manifest, tela fatal, extrato).
 */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import fs from "fs";
import path from "path";
import { IdiomaProvider } from "./i18n";
import { inertizarFundo, restaurarFundo } from "./modalAcessivel";
import { Input, Select, C } from "./admin/compartilhado";

global.IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

function contraste(a, b) {
  const lum = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [la, lb] = [lum(a), lum(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe("v1.130 M1 fundo do modal inerte em cada nivel", () => {
  test("header/main/menu fora do modal ficam inertes; restaurar devolve", () => {
    document.body.innerHTML =
      '<div id="root"><header id="h">menu</header><main id="m">' +
      '<div id="overlay"><div role="dialog" id="dlg"><button>ok</button></div></div>' +
      "</main><footer id=\"f\">rodape</footer></div>";
    const dlg = document.getElementById("dlg");
    const inertes = inertizarFundo(dlg);
    // o fundo REAL (dentro do #root) sai da arvore -- era o defeito
    expect(document.getElementById("h").inert).toBe(true);
    expect(document.getElementById("f").inert).toBe(true);
    expect(document.getElementById("m").inert).toBeFalsy();
    expect(document.getElementById("overlay").inert).toBeFalsy();
    expect(dlg.inert).toBeFalsy();
    restaurarFundo(inertes);
    expect(document.getElementById("h").inert).toBe(false);
    expect(document.getElementById("f").inert).toBe(false);
    document.body.innerHTML = "";
  });

  test("modal dentro de modal: fechar o de dentro nao reabre o fundo", () => {
    document.body.innerHTML =
      '<div id="root"><main id="m"><div id="fora">fundo</div>' +
      '<div id="dlg1"><div id="conteudo1">x</div>' +
      '<div id="dlg2" role="dialog">y</div></div></main></div>';
    const fora = inertizarFundo(document.getElementById("dlg1"));
    expect(document.getElementById("fora").inert).toBe(true);
    const dentro = inertizarFundo(document.getElementById("dlg2"));
    expect(document.getElementById("conteudo1").inert).toBe(true);
    restaurarFundo(dentro);
    expect(document.getElementById("conteudo1").inert).toBe(false);
    expect(document.getElementById("fora").inert).toBe(true); // segue fechado
    restaurarFundo(fora);
    expect(document.getElementById("fora").inert).toBe(false);
    document.body.innerHTML = "";
  });
});

describe("v1.130 M4/M5 campo: contraste e obrigatorio", () => {
  test("borderCampo >= 3:1 sobre surf2 e surface (WCAG 1.4.11)", () => {
    expect(contraste(C.borderCampo, C.surf2)).toBeGreaterThanOrEqual(3);
    expect(contraste(C.borderCampo, C.surface)).toBeGreaterThanOrEqual(3);
    expect(contraste(C.border, C.surf2)).toBeLessThan(2); // o defeito antigo
  });

  test("Input/Select com * no rotulo ganham aria-required", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <IdiomaProvider>
          <Input label="Nome *" value="" onChange={() => {}} />
          <Input label="Apelido" value="" onChange={() => {}} />
          <Select label="Posicao *"><option value="a">A</option></Select>
        </IdiomaProvider>
      );
    });
    const inputs = container.querySelectorAll("input");
    expect(inputs[0].getAttribute("aria-required")).toBe("true");
    expect(inputs[1].getAttribute("aria-required")).toBeNull();
    expect(container.querySelector("select").getAttribute("aria-required")).toBe("true");
    expect(inputs[0].style.border).toContain("#4a9a6b"); // borderCampo
    act(() => root.unmount());
    container.remove();
  });
});

describe("v1.130 M2/M8/XS (padrao no fonte)", () => {
  test("linha de mensalidade e card de partida sem role=button", () => {
    expect(ler("src/admin/mensalidades.jsx")).not.toContain('role="button"');
    const jogos = ler("src/admin/jogos.jsx");
    // v1.131 (M3): celulas inline camisa/posicao tambem viraram
    // botao real -- nao sobra role=button em jogos.jsx
    expect(jogos.match(/role="button"/g)).toBeNull();
    expect(jogos).toContain('aria-label={tr("jogos.abrir_partida_aria"');
  });

  test("status da mensalidade anuncia selecao (aria-pressed)", () => {
    expect(ler("src/admin/mensalidades.jsx"))
      .toContain("aria-pressed={formPag.status===k}");
  });

  test("buscas de cadastros com nome acessivel", () => {
    const cad = ler("src/admin/cadastros.jsx");
    expect(cad.match(/aria-label=\{t\("comum\.buscar_nome"\)\}/g)).toHaveLength(3);
  });

  test("XS: scroll-padding, placeholder, manifest, tela fatal, extrato", () => {
    const html = ler("public/index.html");
    expect(html).toContain("scroll-padding-top");
    expect(html).toContain("::placeholder");
    expect(html).toContain("color-scheme: dark");
    expect(JSON.parse(ler("public/manifest.json")).orientation).toBe("any");
    const idx = ler("src/index.js");
    expect(idx).toContain('<main id="conteudo" role="alert"');
    expect(idx).toContain('role="status"');
    const fin = ler("src/admin/financeiro.jsx");
    expect(fin).not.toContain("color:#777");
    expect(fin).toContain("<caption");
    // assinatura pessoal intacta (decisao do dono 2026-12-29)
    expect(fin).toContain("Designed by Caxpa Augsten");
  });

  test("MenuAcoes: Tab fecha, aria-controls, roving tabindex", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).toContain('e.key === "Tab"');
    expect(comp).toContain("aria-controls={aberto ? menuId : undefined}");
    expect(comp).toContain("tabIndex={i === 0 ? 0 : -1}");
  });
});

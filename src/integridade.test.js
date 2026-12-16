/**
 * Integridade do repositório (v1.71): versão única em todos os pontos
 * do bump, menu sem id repetido e chaves do menu existentes no PT.
 * Se um bump esquecer um arquivo, este teste quebra no CI.
 */
import fs from "fs";
import path from "path";
import PT from "./i18n/pt";
import { MENU_BASE, MENU_LABEL_KEY, MENU_GRUPO_KEY } from "./admin/menu";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const versao = JSON.parse(ler("package.json")).version;

describe("versão consistente (bump completo)", () => {
  test("package-lock acompanha o package.json", () => {
    const lock = JSON.parse(ler("package-lock.json"));
    expect(lock.version).toBe(versao);
    expect(lock.packages[""].version).toBe(versao);
  });

  test("fallbacks de versão e cache do service worker", () => {
    expect(ler("src/admin/compartilhado.jsx")).toContain(`|| "${versao}"`);
    expect(ler("src/Super.jsx")).toContain(`|| "${versao}"`);
    expect(ler("public/sw.js")).toContain(`nerd-do-campo-${versao}`);
  });

  test("links dos manuais apontam pra versão atual", () => {
    expect(ler("src/admin/acompanhar.jsx")).toContain(`manualDoIdioma(idioma, "${versao}")`);
    expect(ler("src/Conheca.jsx")).toContain(`manualDoIdioma(idioma, "${versao}")`);
    expect(ler("src/Super.jsx")).toContain(`/manual-super.pdf?v=${versao}`);
  });

  test("título e versão dos manuais HTML", () => {
    for (const arq of ["manual-usuario.html", "manual-usuario-en.html", "manual-usuario-es.html", "manual-super.html"]) {
      const html = ler(`docs/manuais/${arq}`);
      expect(html).toContain(`v${versao}</title>`);
      expect(html).toContain(`${versao} · 2026`);
    }
  });
});

describe("menu do painel íntegro", () => {
  test("ids únicos e toda chave de rótulo/grupo existe no dicionário PT", () => {
    const ids = MENU_BASE.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MENU_BASE) {
      expect(PT[MENU_LABEL_KEY[m.id]]).toBeTruthy();
      if (m.grupo) expect(PT[MENU_GRUPO_KEY[m.grupo]]).toBeTruthy();
    }
  });
});

describe("contrato de consulta (v1.78)", () => {
  test("nenhum select=* nem embed (*) no front", () => {
    const arquivos = [];
    const andar = (dir) => {
      for (const e of fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) andar(rel);
        else if (/\.(js|jsx)$/.test(e.name) && !e.name.endsWith(".test.js")) arquivos.push(rel);
      }
    };
    andar("src");
    const ofensores = arquivos.filter(a => /select=\*|\(\*\)/.test(ler(a)));
    expect(ofensores).toEqual([]);
  });
});

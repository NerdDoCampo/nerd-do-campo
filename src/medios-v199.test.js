/**
 * Medios baratos v1.99 (auditoria v1.98): idioma/switches 44px,
 * grafico acessivel, Admin com modulo na URL, RecuperarSenha no
 * i18n, offline (shell em cache + aviso) e foto legada (apagar
 * objeto antigo + faxina). Trava regressao de cada item.
 */
import fs from "fs";
import path from "path";
import { apagarObjetoImagem, setIdTimeAtivoGlobal } from "./admin/compartilhado";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("M1/M2 alvo de toque idioma e switches", () => {
  test("seletor de idioma com minWidth/minHeight 44", () => {
    expect(ler("src/i18n.js")).toContain("minWidth: 44, minHeight: 44");
  });
  test("switch: trilha intacta, toque expande via ::after no mobile", () => {
    const html = ler("public/index.html");
    expect(html).toContain('button[role="switch"] { min-height: 0 !important; min-width: 0 !important; }');
    expect(html).toContain('button[role="switch"]::after');
  });
});

describe("M3 grafico mes a mes acessivel", () => {
  test("valores em tabela sr-only com caption e escopos", () => {
    const fin = ler("src/admin/financeiro.jsx");
    // v1.101: tabela do grafico recolhivel (sr-only fechada) em GraficoMensal
    expect(fin).toContain('"sr-only grafico-valores"');
    expect(fin).toContain('<caption>{tr("relfin.mes_a_mes")}</caption>');
    expect(fin).toContain('scope="row"');
  });
});

describe("M4 Admin com modulo na URL", () => {
  test("init de ?modulo= validado, pushState e popstate", () => {
    const adm = ler("src/Admin.jsx");
    expect(adm).toContain('get("modulo")');
    // v1.101: push centralizado em navegacao.js (irPara/aplicarHistorico)
    expect(adm).toContain("irPara");
    expect(ler("src/navegacao.js")).toContain("pushState");
    expect(adm).toContain('addEventListener("popstate"');
    expect(adm).toContain("validos.includes(m)"); // v1.101: + fallback partida/nova
  });
});

describe("M5 RecuperarSenha no i18n", () => {
  test("provider + seletor + paleta padrao, sem traduzirSalvo", () => {
    const rec = ler("src/RecuperarSenha.jsx");
    expect(rec).toContain("<IdiomaProvider>");
    expect(rec).toContain("<SeletorIdioma");
    expect(rec).toContain('gold: "#E8A020"');
    expect(rec).not.toContain("traduzirSalvo");
  });
});

describe("M6 offline", () => {
  test("sw cacheia shell e assets bons, fallback de navegacao", () => {
    const sw = ler("public/sw.js");
    expect(sw).toContain("'/index.html'");
    expect(sw).toContain("cache.put(event.request, clone)");
    expect(sw).toContain("caches.match('/index.html')");
  });
  test("aviso de sem conexao em qualquer rota, i18n nos 3", () => {
    expect(ler("src/index.js")).toContain("AvisoOffline");
    // v1.101: componente mora em offline.jsx
    expect(ler("src/offline.jsx")).toContain("comum.sem_conexao");
    for (const dic of [PT, EN, ES]) {
      expect(dic["comum.sem_conexao"]).toBeTruthy();
      expect(dic["relfin.grafico_mes"]).toBeTruthy();
    }
  });
});

describe("R1 foto legada / objeto antigo", () => {
  test("ImageUpload agenda apagar antiga ao trocar e ao remover (v1.100 M2: fila, nao na hora)", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).toContain("agendarApagarImagem(bucket, antiga)");
    expect(comp).not.toContain("apagarObjetoImagem(bucket, antiga)");
  });
  test("delta libera service_role no trigger e faxina existe", () => {
    expect(ler("docs/banco/v199-medios.sql.txt")).toContain("auth.role() = 'service_role'");
    const faxina = ler("scripts/faxina_fotos_legadas.py");
    expect(faxina).toContain("/storage/v1/object/move");
    expect(faxina).toContain("token_hex(16)");
  });
  test("apagarObjetoImagem: so prefixo do time ativo, DELETE", async () => {
    setIdTimeAtivoGlobal(7);
    const chamadas = [];
    global.fetch = jest.fn(async (url, opts) => { chamadas.push([url, opts]); return { ok: true }; });
    const base = "https://x.supabase.co/storage/v1/object/public/jogadores/";
    await expect(apagarObjetoImagem("jogadores", base + "7/jogador_1_abc.png?t=1")).resolves.toBe(true);
    expect(chamadas[0][1].method).toBe("DELETE");
    await expect(apagarObjetoImagem("jogadores", base + "8/jogador_1.png")).resolves.toBe(false);
    await expect(apagarObjetoImagem("jogadores", base + "jogador_1.png")).resolves.toBe(false);
    expect(chamadas).toHaveLength(1);
    setIdTimeAtivoGlobal(null);
  });
});

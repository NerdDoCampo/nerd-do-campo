/**
 * Processo v1.100 (auditoria v1.99: banco M2/M3/M4, cruzamento
 * M1/M3/M4, baixos B2/B4/B5/B7). Trava regressao de cada item.
 */
import fs from "fs";
import path from "path";
import {
  enfileirarApagarImagem, pendentesVencidas, agendarApagarImagem,
  processarFilaImagens, IMAGEM_FILA_CHAVE, IMAGEM_FILA_IDADE_MS,
} from "./admin/compartilhado";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("M2 banco: imagem antiga so apaga sem referencia e apos save", () => {
  test("fila: enfileira sem duplicar e so vence apos a idade minima", () => {
    let fila = enfileirarApagarImagem([], "escudos", "url-a", 1000);
    fila = enfileirarApagarImagem(fila, "escudos", "url-a", 2000);
    expect(fila).toHaveLength(1);
    expect(pendentesVencidas(fila, 1000 + IMAGEM_FILA_IDADE_MS - 1)).toHaveLength(0);
    expect(pendentesVencidas(fila, 1000 + IMAGEM_FILA_IDADE_MS)).toHaveLength(1);
    expect(enfileirarApagarImagem(fila, "", "")).toBe(fila);
  });

  test("processar: apaga so com zero referencias; referenciada sai sem apagar", async () => {
    const agora = Date.now();
    localStorage.setItem(IMAGEM_FILA_CHAVE, JSON.stringify([
      { bucket: "escudos", url: "url-livre", em: agora - IMAGEM_FILA_IDADE_MS - 1 },
      { bucket: "escudos", url: "url-herdada", em: agora - IMAGEM_FILA_IDADE_MS - 1 },
      { bucket: "escudos", url: "url-nova", em: agora },
    ]));
    const apagadas = [];
    const n = await processarFilaImagens({
      agora,
      contarReferencias: async (url) => (url === "url-herdada" ? 2 : 0),
      apagar: async (bucket, url) => { apagadas.push(url); return true; },
    });
    expect(n).toBe(1);
    expect(apagadas).toEqual(["url-livre"]);
    const restante = JSON.parse(localStorage.getItem(IMAGEM_FILA_CHAVE));
    expect(restante.map((i) => i.url)).toEqual(["url-nova"]);
  });

  test("processar: RPC fora mantem a fila (SQL ainda nao aplicado)", async () => {
    const agora = Date.now();
    localStorage.setItem(IMAGEM_FILA_CHAVE, JSON.stringify([
      { bucket: "jogadores", url: "url-x", em: agora - IMAGEM_FILA_IDADE_MS - 1 },
    ]));
    const n = await processarFilaImagens({
      agora,
      contarReferencias: async () => { throw new Error("404"); },
      apagar: async () => true,
    });
    expect(n).toBe(0);
    expect(JSON.parse(localStorage.getItem(IMAGEM_FILA_CHAVE))).toHaveLength(1);
  });

  test("agendar grava na fila local", () => {
    localStorage.removeItem(IMAGEM_FILA_CHAVE);
    agendarApagarImagem("uniformes", "url-u");
    const fila = JSON.parse(localStorage.getItem(IMAGEM_FILA_CHAVE));
    expect(fila).toHaveLength(1);
    expect(fila[0].bucket).toBe("uniformes");
  });
});

describe("M3/M4 banco: delta v1.100", () => {
  const sql = ler("docs/banco/v1100-processo.sql.txt");
  test("log_erro com teto igual ao front", () => {
    expect(sql).toContain("ck_log_erro_tamanhos");
    expect(sql).toContain("char_length(coalesce(mensagem,'')) <= 500");
    expect(sql).toContain("char_length(coalesce(stack,'')) <= 4000");
  });
  test("cota nas tabelas filhas + imagem_referencias + session_user", () => {
    for (const t of ["participacao", "gol", "encontro_participacao",
                     "mensalidade", "movimento_caixa", "evento_vendedor",
                     "confirmacao_presenca", "voto_craque"]) {
      expect(sql).toContain(`('${t}',`);
    }
    expect(sql).toContain("create or replace function public.imagem_referencias");
    expect(sql).toContain("session_user in ('postgres','supabase_admin')");
  });
  test("ensaio SQL afirma delta v1.99 e v1.100 (B4)", () => {
    const ensaio = ler("scripts/ensaiar-sql.sh");
    expect(ensaio).toContain("cadeia.json"); // v1.113 fonte unica
    expect(ensaio).toContain("ck_log_erro_tamanhos");
    expect(ensaio).toContain("imagem_referencias");
  });
});

describe("M1/M3/M4 cruzamento: processo", () => {
  test("trava: poll 30s, espera >=20min, token opcional, alerta", () => {
    const trava = ler("scripts/trava-deploy.mjs");
    expect(trava).toContain("POLL_MS = 30 * 1000");
    expect(trava).toContain("ESPERA_MAX_MS = 22 * 60 * 1000");
    expect(trava).toContain("GITHUB_TOKEN_READONLY");
    expect(trava).toContain("ALERTA DEPLOY PULADO");
  });
  test("workflow conferir-deploy pos-CI so main/dev", () => {
    const wf = ler(".github/workflows/conferir-deploy.yml");
    expect(wf).toContain("workflow_run");
    expect(wf).toContain("branches: [main, dev]");
    expect(wf).toContain("scripts/conferir-deploy.mjs");
    expect(ler("scripts/conferir-deploy.mjs")).toContain("nerddocampo.com.br");
  });
  test("dependabot ignora major react/react-dom enquanto CRA (M4)", () => {
    const dep = ler(".github/dependabot.yml");
    expect(dep).toContain("dependency-name: react");
    expect(dep).toContain("dependency-name: react-dom");
    expect(dep).toContain("version-update:semver-major");
  });
  test("CI confere CACHE_NAME x versao (B7) e engines node 24 (B2; 20 descontinuado na Vercel)", () => {
    expect(ler(".github/workflows/ci.yml")).toContain("validar-versao.mjs");
    const pkg = JSON.parse(ler("package.json"));
    expect(pkg.engines.node).toBe("24.x");
    expect(ler("public/sw.js")).toContain(`nerd-do-campo-${pkg.version}`);
  });
  test("conferir-banco-vivo e backup criptografado existem e sao somente-leitura na producao", () => {
    const conf = ler("scripts/conferir-banco-vivo.py");
    expect(conf).toContain("Somente leitura");
    expect(conf).toContain("return 2 if divergencias else 0");
    const bk = ler("scripts/backup_semanal.py");
    expect(bk).toContain("pg_current_snapshot");
    expect(bk).toContain("cms");
    expect(bk).toContain("podar_retencao()  # so depois dos ensaios verdes");
  });
});

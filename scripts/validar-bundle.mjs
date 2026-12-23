// v1.115 (auditoria v1.112 cruzamento M7): orcamento de bundle no CI.
// Antes chunk podia dobrar sem alarme e sourcemap ia p/ producao
// (~5MB de fonte legivel). Orcamentos com folga declarada sobre o
// medido na v1.114 (main ~100KB gzip, total JS ~578KB gzip, shell
// pre-cacheado ~327KB crus): crescer alem da folga quebra e exige
// decisao consciente (subir o teto aqui, com motivo).
//
// v1.116 (auditoria v1.115 cruzamento B1): escopo fechado -- CSS e
// public/ (manuais PDF ~900KB, icones, og-image, sw.js) entram no
// total, sourcemap e procurado no build inteiro (antes so static/js)
// e os tetos apertam p/ ~10% sobre o medido na v1.115 (main 97,3KB
// gzip, total JS 566,6KB, shell 317KB crus, CSS 0 -- nao ha
// static/css hoje, o CSS vai no JS --, publico ~1622KB crus e total
// geral ~1990KB gzip). Teto de CSS e guarda: se CSS separado voltar,
// 32KB gzip e o ponto de decisao consciente.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

export const ORCAMENTO = {
  mainGzip: 107 * 1024,
  totalJsGzip: 625 * 1024,
  totalCssGzip: 32 * 1024,
  shellCru: 350 * 1024, // entrypoints que o SW pre-cacheia (M-T3)
  publicoCru: 1780 * 1024, // build fora de static/ (public/ + sw.js + index)
  totalGeralGzip: 2190 * 1024, // JS + CSS + publico, gzip
};

function arquivosRecursivos(dir) {
  const saida = [];
  for (const nome of readdirSync(dir, { withFileTypes: true })) {
    const caminho = join(dir, nome.name);
    if (nome.isDirectory()) saida.push(...arquivosRecursivos(caminho));
    else saida.push(caminho);
  }
  return saida;
}

export function validarBundle(dirBuild, orcamento = ORCAMENTO) {
  const erros = [];
  const manifestoPath = join(dirBuild, "asset-manifest.json");
  if (!existsSync(manifestoPath))
    return { erros: [`sem ${manifestoPath} (build nao rodou?)`], medidas: {} };
  const manifesto = JSON.parse(readFileSync(manifestoPath, "utf8"));
  const tamanho = (rel) => {
    const caminho = join(dirBuild, rel.replace(/^\//, ""));
    if (!existsSync(caminho)) { erros.push(`arquivo do manifest sumiu: ${rel}`); return null; }
    const dados = readFileSync(caminho);
    return { cru: dados.length, gzip: gzipSync(dados).length };
  };
  const main = manifesto.files?.["main.js"] ? tamanho(manifesto.files["main.js"]) : null;
  if (!main) erros.push("asset-manifest sem main.js");
  let totalJsGzip = 0, arquivosJs = 0, totalCssGzip = 0, arquivosCss = 0;
  let publicoCru = 0, publicoGzip = 0, arquivosPublico = 0;
  let midiaGzip = 0, arquivosMidia = 0; // v1.122: static/ fora js/css
  for (const caminho of arquivosRecursivos(dirBuild)) {
    const rel = relative(dirBuild, caminho);
    if (rel.endsWith(".map")) {
      erros.push(`sourcemap no build: ${rel} (GENERATE_SOURCEMAP=false)`);
      continue;
    }
    if (rel === "asset-manifest.json") continue;
    const dados = readFileSync(caminho);
    if (rel.startsWith(join("static", "js")) && rel.endsWith(".js")) {
      arquivosJs++;
      totalJsGzip += gzipSync(dados).length;
    } else if (rel.startsWith(join("static", "css")) && rel.endsWith(".css")) {
      arquivosCss++;
      totalCssGzip += gzipSync(dados).length;
    } else if (!rel.startsWith("static")) {
      arquivosPublico++;
      publicoCru += dados.length;
      publicoGzip += gzipSync(dados).length;
    } else {
      // v1.122 (auditoria v1.121 cruzamento B3): midia importada em
      // static/ (imagem/fonte) entra no total geral -- antes um
      // import grande escapava de todos os tetos.
      arquivosMidia++;
      midiaGzip += gzipSync(dados).length;
    }
  }
  let shellCru = 0;
  for (const entrada of manifesto.entrypoints || []) {
    if (!/\.(js|css)$/.test(entrada)) continue;
    const t = tamanho(entrada);
    if (t) shellCru += t.cru;
  }
  const totalGeralGzip = totalJsGzip + totalCssGzip + publicoGzip + midiaGzip;
  const medidas = {
    mainGzip: main?.gzip ?? 0, totalJsGzip, totalCssGzip, shellCru,
    publicoCru, publicoGzip, midiaGzip, totalGeralGzip,
    arquivosJs, arquivosCss, arquivosPublico, arquivosMidia,
  };
  const confere = (nome, medido, teto) => {
    if (medido > teto) erros.push(`${nome} ${medido} > orcamento ${teto}`);
  };
  confere("main gzip", medidas.mainGzip, orcamento.mainGzip);
  confere("total JS gzip", totalJsGzip, orcamento.totalJsGzip);
  confere("total CSS gzip", totalCssGzip, orcamento.totalCssGzip);
  confere("shell pre-cacheado cru", shellCru, orcamento.shellCru);
  confere("publico cru", publicoCru, orcamento.publicoCru);
  confere("total geral gzip", totalGeralGzip, orcamento.totalGeralGzip);
  return { erros, medidas };
}

function main() {
  const { erros, medidas } = validarBundle(process.argv[2] || "build");
  if (erros.length) {
    console.error(`Bundle QUEBRADO (${erros.length}):`);
    for (const e of erros) console.error(` - ${e}`);
    process.exit(1);
  }
  const kb = (n) => (n / 1024).toFixed(1);
  console.log(
    `Bundle ok: main ${kb(medidas.mainGzip)}KB gzip (teto ${ORCAMENTO.mainGzip / 1024}KB), ` +
    `total JS ${kb(medidas.totalJsGzip)}KB gzip em ${medidas.arquivosJs} arquivos ` +
    `(teto ${ORCAMENTO.totalJsGzip / 1024}KB), CSS ${kb(medidas.totalCssGzip)}KB gzip ` +
    `em ${medidas.arquivosCss} arquivos (teto ${ORCAMENTO.totalCssGzip / 1024}KB), ` +
    `shell pre-cacheado ${kb(medidas.shellCru)}KB crus (teto ${ORCAMENTO.shellCru / 1024}KB), ` +
    `publico ${kb(medidas.publicoCru)}KB crus em ${medidas.arquivosPublico} arquivos ` +
    `(teto ${ORCAMENTO.publicoCru / 1024}KB), total geral ${kb(medidas.totalGeralGzip)}KB gzip ` +
    `(teto ${ORCAMENTO.totalGeralGzip / 1024}KB), sem sourcemap.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

// v1.115 (auditoria v1.112 cruzamento M7): orcamento de bundle no CI.
// Antes chunk podia dobrar sem alarme e sourcemap ia p/ producao
// (~5MB de fonte legivel). Orcamentos com folga declarada sobre o
// medido na v1.114 (main ~100KB gzip, total JS ~578KB gzip, shell
// pre-cacheado ~327KB crus): crescer alem da folga quebra e exige
// decisao consciente (subir o teto aqui, com motivo).
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

export const ORCAMENTO = {
  mainGzip: 120 * 1024,
  totalJsGzip: 650 * 1024,
  shellCru: 400 * 1024, // entrypoints que o SW pre-cacheia (M-T3)
};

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
  let totalJsGzip = 0, arquivosJs = 0;
  const dirJs = join(dirBuild, "static", "js");
  if (existsSync(dirJs)) {
    for (const nome of readdirSync(dirJs)) {
      if (nome.endsWith(".map"))
        erros.push(`sourcemap no build: static/js/${nome} (GENERATE_SOURCEMAP=false)`);
      if (!nome.endsWith(".js")) continue;
      arquivosJs++;
      totalJsGzip += gzipSync(readFileSync(join(dirJs, nome))).length;
    }
  }
  let shellCru = 0;
  for (const entrada of manifesto.entrypoints || []) {
    if (!/\.(js|css)$/.test(entrada)) continue;
    const t = tamanho(entrada);
    if (t) shellCru += t.cru;
  }
  const medidas = {
    mainGzip: main?.gzip ?? 0, totalJsGzip, shellCru, arquivosJs,
  };
  if (medidas.mainGzip > orcamento.mainGzip)
    erros.push(`main gzip ${medidas.mainGzip} > orcamento ${orcamento.mainGzip}`);
  if (totalJsGzip > orcamento.totalJsGzip)
    erros.push(`total JS gzip ${totalJsGzip} > orcamento ${orcamento.totalJsGzip}`);
  if (shellCru > orcamento.shellCru)
    erros.push(`shell pre-cacheado cru ${shellCru} > orcamento ${orcamento.shellCru}`);
  return { erros, medidas };
}

function main() {
  const { erros, medidas } = validarBundle(process.argv[2] || "build");
  if (erros.length) {
    console.error(`Bundle QUEBRADO (${erros.length}):`);
    for (const e of erros) console.error(` - ${e}`);
    process.exit(1);
  }
  console.log(
    `Bundle ok: main ${(medidas.mainGzip / 1024).toFixed(1)}KB gzip ` +
    `(teto ${ORCAMENTO.mainGzip / 1024}KB), total JS ` +
    `${(medidas.totalJsGzip / 1024).toFixed(1)}KB gzip em ${medidas.arquivosJs} arquivos ` +
    `(teto ${ORCAMENTO.totalJsGzip / 1024}KB), shell pre-cacheado ` +
    `${(medidas.shellCru / 1024).toFixed(1)}KB crus (teto ${ORCAMENTO.shellCru / 1024}KB), sem sourcemap.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

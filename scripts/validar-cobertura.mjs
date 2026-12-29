// v1.127 (auditoria v1.124 cruzamento M7): ratchet de cobertura.
// Baixar threshold no mesmo commit que baixa a cobertura era
// silencioso; 14 arquivos nao tinham piso proprio. Agora todo
// arquivo de src/ tem piso no package.json e nenhum piso pode
// ficar abaixo do baseline versionado (scripts/cobertura-ratchet.json)
// sem atualizar o baseline de proposito (revisao ve o diff).
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
export function conferirCobertura(pkg, baseline, arquivosSrc) {
  const erros = [];
  const thr = pkg?.jest?.coverageThreshold || {};
  for (const [alvo, pisos] of Object.entries(baseline.thresholds)) {
    if (!thr[alvo]) { erros.push(`${alvo}: piso removido do package.json`); continue; }
    for (const metrica of ["statements", "branches", "functions", "lines"]) {
      if ((thr[alvo][metrica] ?? -1) < pisos[metrica]) {
        erros.push(`${alvo}.${metrica}: piso ${thr[alvo][metrica]} abaixo do ratchet ${pisos[metrica]}`);
      }
    }
  }
  for (const arquivo of arquivosSrc) {
    if (!thr[`./${arquivo}`]) erros.push(`${arquivo}: sem piso de cobertura proprio`);
  }
  return erros;
}
function listarSrc(dir, prefixo = "src") {
  const saida = [];
  for (const e of readdirSync(join(raiz, dir), { withFileTypes: true })) {
    if (e.isDirectory()) saida.push(...listarSrc(join(dir, e.name), `${prefixo}/${e.name}`));
    else if (/\.(js|jsx)$/.test(e.name) && !/\.test\./.test(e.name)
      && e.name !== "setupTests.js" && e.name !== "espera-teste.js") {
      saida.push(`${prefixo}/${e.name}`);
    }
  }
  return saida;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pkg = JSON.parse(readFileSync(join(raiz, "package.json"), "utf8"));
  const baseline = JSON.parse(readFileSync(join(raiz, "scripts/cobertura-ratchet.json"), "utf8"));
  const erros = conferirCobertura(pkg, baseline, listarSrc("src"));
  if (erros.length) { console.error("COBERTURA RATCHET QUEBRADO:\n - " + erros.join("\n - ")); process.exit(1); }
  console.log(`cobertura ratchet ok (${Object.keys(baseline.thresholds).length} pisos, todo src com piso)`);
}

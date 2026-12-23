// v1.88 trava de regeneracao dos manuais: manifest com sha256 das
// fontes HTML e das saidas (PDFs + manual.ts do Super). Editar HTML
// sem rodar gerar_manuais.py, ou PDF velho de outra versao, quebra aqui.
// v1.112 (auditoria v1.110 cruzamento B2): entrada EXTRA no manifest
// tambem quebra -- antes era ignorada, entao arquivo fora da lista
// oficial podia entrar no manifest sem ninguem conferir.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const ARQUIVOS = [
  "docs/manuais/manual-usuario.html", "docs/manuais/manual-usuario-en.html",
  "docs/manuais/manual-usuario-es.html", "docs/manuais/manual-super.html",
  "public/manual.pdf", "public/manual-en.pdf", "public/manual-es.pdf",
  "supabase/functions/manual-super/manual.ts",
];

// hashDe(p) -> sha256 hex, ou null se o arquivo nao existe.
export function errosDoManifest(man, versao, hashDe) {
  const erros = [];
  if (man.versao !== versao) erros.push(`manifest v${man.versao} != package v${versao} (regenerar manuais)`);
  const noManifest = man.arquivos ?? {};
  for (const p of Object.keys(noManifest))
    if (!ARQUIVOS.includes(p)) erros.push(`${p} extra no manifest (fora da lista oficial de manuais)`);
  for (const p of ARQUIVOS) {
    const h = hashDe(p);
    if (h === null) erros.push(`${p} ausente`);
    else if (noManifest[p] !== h) erros.push(`${p} divergiu do manifest (regenerar manuais)`);
  }
  return erros;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hash = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
  const versao = JSON.parse(readFileSync("package.json", "utf8")).version;
  // v1.90: sem --atualizar. O manifest so e (re)gerado por
  // docs/manuais/gerar_manuais.py junto com os PDFs/manual.ts; validar
  // nunca abencoa saida velha.
  if (process.argv.includes("--atualizar")) {
    console.error("Use python3 docs/manuais/gerar_manuais.py (gera PDFs + manifest juntos).");
    process.exit(1);
  }
  const erros = [];
  if (!existsSync("docs/manuais/manifest.json")) erros.push("docs/manuais/manifest.json ausente");
  else {
    const man = JSON.parse(readFileSync("docs/manuais/manifest.json", "utf8"));
    erros.push(...errosDoManifest(man, versao, (p) => (existsSync(p) ? hash(p) : null)));
  }
  const superTs = existsSync(ARQUIVOS[7]) ? readFileSync(ARQUIVOS[7], "utf8") : "";
  if (!superTs.includes(`v${versao}`)) erros.push(`manual.ts do Super sem v${versao}`);
  if (erros.length) { console.error("Manuais fora de sincronia:\n- " + erros.join("\n- ")); process.exit(1); }
  console.log(`Manuais ok: fontes e saidas sincronizadas na v${versao}.`);
}

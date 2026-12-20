// v1.88 trava de regeneracao dos manuais: manifest com sha256 das
// fontes HTML e das saidas (PDFs + manual.ts do Super). Editar HTML
// sem rodar gerar_manuais.py, ou PDF velho de outra versao, quebra aqui.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const ARQUIVOS = [
  "docs/manuais/manual-usuario.html", "docs/manuais/manual-usuario-en.html",
  "docs/manuais/manual-usuario-es.html", "docs/manuais/manual-super.html",
  "public/manual.pdf", "public/manual-en.pdf", "public/manual-es.pdf",
  "supabase/functions/manual-super/manual.ts",
];
const hash = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const versao = JSON.parse(readFileSync("package.json", "utf8")).version;
if (process.argv.includes("--atualizar")) {
  const arquivos = Object.fromEntries(ARQUIVOS.map((p) => [p, hash(p)]));
  writeFileSync("docs/manuais/manifest.json",
    JSON.stringify({ versao, arquivos }, null, 2) + "\n");
  console.log(`Manifest dos manuais atualizado para v${versao}.`);
  process.exit(0);
}
const erros = [];
if (!existsSync("docs/manuais/manifest.json")) erros.push("docs/manuais/manifest.json ausente");
else {
  const man = JSON.parse(readFileSync("docs/manuais/manifest.json", "utf8"));
  if (man.versao !== versao) erros.push(`manifest v${man.versao} != package v${versao} (regenerar manuais)`);
  for (const p of ARQUIVOS) {
    if (!existsSync(p)) erros.push(`${p} ausente`);
    else if (man.arquivos?.[p] !== hash(p)) erros.push(`${p} divergiu do manifest (regenerar manuais)`);
  }
}
const superTs = existsSync(ARQUIVOS[7]) ? readFileSync(ARQUIVOS[7], "utf8") : "";
if (!superTs.includes(`v${versao}`)) erros.push(`manual.ts do Super sem v${versao}`);
if (erros.length) { console.error("Manuais fora de sincronia:\n- " + erros.join("\n- ")); process.exit(1); }
console.log(`Manuais ok: fontes e saidas sincronizadas na v${versao}.`);

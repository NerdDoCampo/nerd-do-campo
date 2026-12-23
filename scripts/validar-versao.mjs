// v1.113 (auditoria v1.112 cruzamento B2+B3): a versao mora em varios
// lugares e so alguns tinham trava. Bump que esquecesse o fallback
// hardcoded num dos 3 arquivos do src, ou manual com changelog novo e
// cabecalho velho (grep "v$V" substring passava), nao quebrava CI
// nenhum. Agora tudo ancora na versao do package.json:
//   - fallback `|| "X.Y.Z"` nos 3 arquivos (compartilhado/Super/i18n);
//   - CACHE_NAME do public/sw.js (exato, nao substring);
//   - <title> dos 4 manuais HTML terminando em vX.Y.Z (ancora, nao
//     substring solta no corpo/changelog).
// O manifest de hashes dos manuais segue em validar-manuais.mjs.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const FALLBACKS = [
  "src/admin/compartilhado.jsx", "src/Super.jsx", "src/i18n.js",
];
export const MANUAIS = [
  "docs/manuais/manual-usuario.html", "docs/manuais/manual-usuario-en.html",
  "docs/manuais/manual-usuario-es.html", "docs/manuais/manual-super.html",
];

// textos: {caminho: conteudo}. Devolve lista de erros (vazia = ok).
export function errosDeVersao(versao, textos) {
  const erros = [];
  for (const arquivo of FALLBACKS) {
    const achados = [...(textos[arquivo] ?? "")
      .matchAll(/\|\|\s*"(\d+\.\d+\.\d+)"/g)].map((m) => m[1]);
    if (!achados.length)
      erros.push(`${arquivo}: fallback de versao (|| "X.Y.Z") nao encontrado`);
    for (const achada of achados)
      if (achada !== versao)
        erros.push(`${arquivo}: fallback v${achada} != package v${versao} (bump esqueceu este arquivo)`);
  }
  const sw = textos["public/sw.js"] ?? "";
  if (!new RegExp(`CACHE_NAME\\s*=\\s*['"]nerd-do-campo-${versao.replaceAll(".", "\\.")}['"]`).test(sw))
    erros.push(`public/sw.js: CACHE_NAME fora da v${versao} (usuario preso em shell velho)`);
  for (const manual of MANUAIS) {
    const titulo = (textos[manual] ?? "").match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
    if (!titulo.endsWith(`v${versao}`))
      erros.push(`${manual}: <title> "${titulo}" nao termina em v${versao} (cabecalho velho?)`);
  }
  return erros;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const versao = JSON.parse(readFileSync("package.json", "utf8")).version;
  const textos = Object.fromEntries(
    [...FALLBACKS, "public/sw.js", ...MANUAIS]
      .map((p) => [p, readFileSync(p, "utf8")]));
  const erros = errosDeVersao(versao, textos);
  if (erros.length) { console.error("Versao divergente:\n- " + erros.join("\n- ")); process.exit(1); }
  console.log(`Versao ok: fallbacks do src, CACHE_NAME e <title> dos manuais na v${versao}.`);
}

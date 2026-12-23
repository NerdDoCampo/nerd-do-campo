// v1.117 (auditoria v1.115 cruzamento M2): servidor estatico minimo
// p/ o smoke de navegador (Playwright) servir o build/ local com
// fallback de SPA, igual a Vercel: rota sem arquivo cai no
// index.html; arquivo com extensao que nao existe e 404 de verdade
// (chunk quebrado nao pode virar HTML silencioso).
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "build");
const porta = Number(process.env.E2E_PORT || 4173);
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

async function arquivoDe(urlPath) {
  const limpo = decodeURIComponent(urlPath).replace(/\.\.+/g, "");
  const alvo = path.join(raiz, limpo);
  if (!alvo.startsWith(raiz)) return null;
  try {
    const st = await stat(alvo);
    if (st.isFile()) return alvo;
  } catch { /* nao existe: fallback abaixo */ }
  if (path.extname(limpo)) return null;
  return path.join(raiz, "index.html");
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const arquivo = await arquivoDe(url.pathname);
    if (!arquivo) { res.writeHead(404); res.end("nao encontrado"); return; }
    const corpo = await readFile(arquivo);
    res.writeHead(200, {
      "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(corpo);
  } catch (e) {
    res.writeHead(500); res.end(String(e?.message || e));
  }
}).listen(porta, "127.0.0.1", () => {
  console.log(`e2e servindo build/ em http://127.0.0.1:${porta}`);
});

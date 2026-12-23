// v1.114 (auditoria v1.112 cruzamento M1): decisao de entrada do app
// fora do index.js (que era 0% de cobertura e nao importavel em teste
// sem montar a arvore inteira). index.js so fia: rota -> tela lazy,
// monitor de erros, SW, analytics. Regra pura mora aqui, testada.
import { classificarRota } from "./regras";

export function ehLinkRecuperacao(hash) {
  const h = String(hash || "");
  return h.includes("type=recovery") && h.includes("access_token=");
}

// pathname+hash -> { rota, tela, appErro, tituloChave }
// tela: qual lazy montar; recuperacao vence 404 (link de e-mail pode
// cair em qualquer path com o hash de recovery).
export function decidirEntrada(pathname, hash) {
  const rota = classificarRota(pathname);
  const recuperacao = ehLinkRecuperacao(hash);
  const tela = recuperacao && rota === "404" ? "recuperar"
    : rota === "404" ? "404"
    : rota === "craque" ? "craque"
    : rota === "confirmar" ? "confirmar"
    : recuperacao ? "recuperar"
    : rota === "super" ? "super"
    : rota === "admin" ? "admin"
    : rota === "conheca" ? "conheca"
    : "app";
  const appErro = tela === "craque" ? "craque"
    : tela === "confirmar" ? "confirmar"
    : tela === "recuperar" ? "recuperar"
    : tela === "super" ? "super"
    : tela === "admin" ? "admin"
    : tela === "conheca" ? "conheca"
    : "publico";
  const titulos = { admin: "titulo_rota.admin", super: "titulo_rota.super", conheca: "titulo_rota.conheca", confirmar: "titulo_rota.confirmar", craque: "titulo_rota.craque", "404": "titulo_rota.404" };
  const tituloChave = recuperacao ? "titulo_rota.recuperar" : (titulos[rota] || "publico.titulo_site");
  return { rota, recuperacao, tela, appErro, tituloChave };
}

// Ruído de EXTENSÕES/RECURSOS do navegador (não é erro do nosso código).
const RUIDO = [
  "window.ethereum", "ethereum.selectedAddress", "selectedAddress",
  "__firefox__", "firefox__reader", "reader",
  "evmAsk", "web3", "metamask", "solana", "phantom",
  "chrome-extension://", "moz-extension://", "safari-extension://", "safari-web-extension://",
  "ResizeObserver loop", "Non-Error promise rejection",
];
export function ehRuidoErro(msg, stack) {
  const alvo = (String(msg || "") + " " + String(stack || "")).toLowerCase();
  if (/^script error\.?$/i.test(String(msg || "").trim()) && !stack) return true;
  return RUIDO.some((p) => alvo.includes(p.toLowerCase()));
}

export function hashErro(s) {
  let h = 0;
  const texto = String(s || "");
  for (let i = 0; i < texto.length; i++) h = (h * 31 + texto.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

// Textos da tela fatal/carregamento (fora do React, sem dicionário).
export const TEXTOS_FATAL = {
  pt: { titulo: "Ops! Algo deu errado por aqui.", texto: "O erro já foi registrado automaticamente e vamos corrigir. Recarregar a página geralmente resolve — seus dados estão salvos na nuvem.", recarregar: "🔄 Recarregar", carregando: "CARREGANDO…" },
  en: { titulo: "Oops! Something went wrong here.", texto: "The error was logged automatically and we will fix it. Reloading the page usually solves it — your data is saved in the cloud.", recarregar: "🔄 Reload", carregando: "LOADING…" },
  es: { titulo: "¡Uy! Algo salió mal por acá.", texto: "El error ya se registró automáticamente y lo vamos a corregir. Recargar la página suele resolverlo: tus datos están guardados en la nube.", recarregar: "🔄 Recargar", carregando: "CARGANDO…" },
};
export function textoFatal(idioma) {
  return TEXTOS_FATAL[idioma] || TEXTOS_FATAL.pt;
}

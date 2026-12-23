import React from "react";
import { useIdioma } from "./i18n";

// v1.101 (T-1): aviso de offline acima da barra inferior mobile
// (Admin/Craque/publico tem barra ~64px + safe-area; toast ja usa
// 88px). Antes bottom:12 cobria a navegacao justamente offline.
// Em telas largas volta para perto da base. Texto neutro: nao promete
// "mostrando o que ja carregou" onde nada carregou.
export function AvisoOffline() {
  const { t } = useIdioma();
  const [offline, setOffline] = React.useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  React.useEffect(() => {
    const off = () => setOffline(true);
    const on = () => setOffline(false);
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => { window.removeEventListener("offline", off); window.removeEventListener("online", on); };
  }, []);
  if (!offline) return null;
  return (
    <div role="alert" className="ndc-aviso-offline" style={{ position: "fixed", left: 12, right: 12, zIndex: 10001, background: "#E8A020", color: "#0B3D2E", borderRadius: 10, padding: "12px 16px", fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", fontWeight: 700, fontSize: 14, textAlign: "center", boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
      <style>{`.ndc-aviso-offline{bottom:calc(88px + env(safe-area-inset-bottom));}@media (min-width:769px) and (min-height:601px){.ndc-aviso-offline{bottom:calc(12px + env(safe-area-inset-bottom));left:auto;max-width:480px;}}`}</style>
      <span aria-hidden="true">📴 </span>{t("comum.sem_conexao")}
    </div>
  );
}

// v1.101 (T-1): pacote lazy nao baixou (offline/modulo nunca aberto).
// Mensagem propria trilíngue + retry automatico quando a conexao
// volta (evento online) e botao manual. Recarregar offline nao resolve,
// entao o texto nao manda recarregar: manda conferir a conexao.
export function TelaChunkOffline({ onTentar }) {
  const { t } = useIdioma();
  // v1.115 (auditoria v1.112 telas B-T8): chunk velho pos-deploy com
  // internet funcionando nao e "sem conexao" -- e nova versao.
  const [online, setOnline] = React.useState(
    () => typeof navigator === "undefined" || navigator.onLine !== false);
  React.useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  React.useEffect(() => {
    const on = () => { if (onTentar) onTentar(); };
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [onTentar]);
  return (
    <div role="alert" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0B3D2E", color: "#F0E8D0", fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", padding: 24, textAlign: "center" }}>
      <div aria-hidden="true" style={{ fontSize: 54, marginBottom: 14 }}>📴</div>
      <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>{t(online ? "comum.nova_versao_titulo" : "comum.offline_titulo")}</div>
      <div style={{ fontSize: 14, color: "#A8C3B2", maxWidth: 430, lineHeight: 1.6, marginBottom: 24 }}>{t(online ? "comum.nova_versao_texto" : "comum.offline_texto")}</div>
      <button type="button" onClick={() => onTentar && onTentar()}
        style={{ background: "#E8A020", color: "#0B3D2E", border: "none", borderRadius: 10, fontFamily: "inherit", fontWeight: 800, fontSize: 15, padding: "13px 32px", minHeight: 44, cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {t("shell.tentar_de_novo")}
      </button>
    </div>
  );
}

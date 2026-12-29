// v1.103 contato por e-mail pelo sistema entre admins: formulario
// compartilhado pelo perfil publico (App.jsx) e pelo buscar adversario
// (admin/jogos.jsx). O endereco do admin destino nunca chega aqui: a
// mensagem vai p/ a Edge Function contato-email, que resolve o destino
// no banco (RPC so service_role) e envia com reply-to do chamador.
import React, { useEffect, useRef, useState } from "react";
import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";
import { useIdioma } from "./i18n";
import { chaveErroContato, fetchComTimeoutECorpo } from "./regras";
import { useModalAcessivel } from "./modalAcessivel";

// Mesma paleta do App/admin (identidade do sistema).
const C = {
  bg: "#0B3D2E", surface: "#103D2A", surf2: "#14422E",
  border: "#1F5C3E", borderCampo: "#4A9A6B", gold: "#E8A020", cream: "#F0E8D0", dim: "#A8C3B2",
};

// Canal que o time destino aceitou ('whatsapp'|'email'|null), sem dado
// pessoal. v1.105 (M4 telas): erro de rede/RPC NAO vira "sem opt-in" em
// silencio -- devolve {canal:null, erro:true} p/ a tela mostrar aviso
// com tentar de novo. Nunca inventa canal. Timeout (M2): rede
// pendurada nao trava a consulta.
// v1.116 (M1): a RPC nao e mais executavel por anon (metadado de
// opt-in nao e enumeravel sem login). Sem sessao nem consulta: canal
// null sem erro, o botao simplesmente nao aparece p/ visitante.
export async function canalContatoTime(idTime, token) {
  if (!token) return { canal: null, erro: false };
  try {
    const canal = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/rpc/contato_canal_disponivel`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_id_time: Number(idTime) }),
    }, async (res) => {
      if (!res.ok) { await res.text().catch(() => ""); return "__erro__"; }
      return res.json().catch(() => null);
    });
    if (canal === "__erro__") return { canal: null, erro: true };
    return { canal: canal === "whatsapp" || canal === "email" ? canal : null, erro: false };
  } catch (e) { return { canal: null, erro: true }; }
}

// v1.104 (auditoria v1.103 A2): a aba do zap abre em branco NO CLIQUE,
// antes da RPC que consome o teto diario. Se o navegador bloquear
// (window.open = null), quem chama nem chama a RPC: nada acontece e o
// teto nao e gasto. Com a aba aberta, basta navegar nela quando a RPC
// voltar com o telefone; em erro, fecha a aba.
export function abrirAbaContato() {
  try {
    const aba = window.open("", "_blank");
    if (aba) { try { aba.opener = null; } catch (e) {} }
    return aba || null;
  } catch (e) { return null; }
}
export function navegarAbaContato(aba, link) {
  if (!aba || !link || aba.closed) return false;
  try { aba.location = link; return true; } catch (e) { return false; }
}
export function fecharAbaContato(aba) {
  try { if (aba) aba.close(); } catch (e) {}
}

// Envia pela Edge Function com o token do admin logado. Erro vira
// Error(codigo) p/ a tela traduzir via chaveErroContato (nunca cru).
export async function enviarContatoEmail(idTimeDestino, mensagem, token, idempotencia) {
  // v1.105: timeout (modal nao prende em "Enviando...") + chave de
  // idempotencia do formulario (retry apos falha nao duplica e-mail
  // nem cobra o teto duas vezes).
  const { ok, status, dados } = await fetchComTimeoutECorpo(`${SUPABASE_URL}/functions/v1/contato-email`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id_time: Number(idTimeDestino), mensagem: String(mensagem || "").trim(), idempotencia: idempotencia || undefined }),
  }, async (res) => ({ ok: res.ok, status: res.status, dados: await res.json().catch(() => null) }));
  if (!ok || dados?.ok !== true) throw new Error(dados?.erro || String(status));
  return true;
}

export function FormularioContatoEmail({ idTimeDestino, nomeTime, mensagemInicial = "", token, onFechar, onSucesso, onErro }) {
  const { t } = useIdioma();
  const [mensagem, setMensagem] = useState(mensagemInicial);
  const [enviando, setEnviando] = useState(false);
  const [erroLocal, setErroLocal] = useState("");
  const idempotenciaRef = useRef(null);
  if (!idempotenciaRef.current) {
    idempotenciaRef.current = (typeof crypto !== "undefined" && crypto.randomUUID)
      ? crypto.randomUUID() : `contato-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  const ref = useRef(null);
  const tituloId = React.useId();
  const campoId = React.useId();
  // v1.113 (auditoria v1.112 telas M-T2): unico modal de escrita fora
  // do Modal compartilhado -- ganha a mesma guarda de descarte.
  // Texto diferente do inicial (modelo pre-preenchido intacto fecha
  // direto) pede confirmacao dentro do modal; vale p/ overlay, Esc
  // e Cancelar. Enviando nem fecha; sucesso fecha direto (onFechar).
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  // v1.126 (telas M3): mesmo padrão do ModalBase — alerta de descarte
  // recebe foco no botão seguro, é descrito pelo título e Escape
  // cancela o alerta (não re-dispara fechar), devolvendo o foco.
  const descarteRef = useRef(null);
  const descarteTituloId = React.useId();
  const focoAntesDescarteRef = useRef(null);
  useEffect(() => {
    if (!confirmarDescarte) return;
    focoAntesDescarteRef.current = document.activeElement;
    descarteRef.current?.querySelector("button")?.focus();
  }, [confirmarDescarte]);
  const cancelarDescarte = () => {
    setConfirmarDescarte(false);
    const alvo = focoAntesDescarteRef.current;
    if (alvo && alvo !== document.body && document.contains(alvo)) alvo.focus();
  };
  const tentarFechar = () => {
    if (enviando) return;
    if (confirmarDescarte) { cancelarDescarte(); return; }
    if (mensagem !== mensagemInicial) { setConfirmarDescarte(true); return; }
    onFechar();
  };
  useModalAcessivel(ref, enviando ? null : tentarFechar);

  async function enviar() {
    const texto = mensagem.trim();
    if (texto.length < 10 || texto.length > 1000) {
      setErroLocal(t("contato.erro_mensagem"));
      return;
    }
    setErroLocal("");
    setEnviando(true);
    try {
      await enviarContatoEmail(idTimeDestino, texto, token, idempotenciaRef.current);
      onSucesso?.();
      onFechar();
    } catch (e) {
      // v1.104 (auditoria v1.103 A1): o erro aparece DENTRO do formulario
      // (role=alert), nunca so no toast de quem chamou -- no perfil
      // publico o toast fica atras do modal e expira invisivel. Modal
      // fica aberto com a mensagem p/ tentar de novo sem redigitar.
      setErroLocal(t(chaveErroContato(e?.message || e)));
      if (onErro) onErro(e);
    } finally { setEnviando(false); }
  }

  const botao = {
    border: "none", borderRadius: 10, fontFamily: "inherit", fontWeight: 800,
    fontSize: 14, padding: "12px 22px", minHeight: 44, cursor: "pointer",
    textTransform: "uppercase", letterSpacing: "0.04em",
  };
  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) tentarFechar(); }}
      style={{ position: "fixed", inset: 0, background: "#00000088", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 600, padding: 16 }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={tituloId}
        style={{ background: C.surface, borderRadius: 16, padding: 24, maxWidth: 520, width: "100%", maxHeight: "90dvh", overflowY: "auto", border: `1px solid ${C.border}`, outline: "none", boxSizing: "border-box" }}>
        <h2 id={tituloId} style={{ fontSize: 17, fontWeight: 800, color: C.cream, margin: "0 0 8px" }}>
          {t("contato.email_titulo", { time: nomeTime || "" })}
        </h2>
        <div style={{ fontSize: 13, color: C.dim, lineHeight: 1.5, marginBottom: 14 }}>
          {t("contato.email_desc")}
        </div>
        <label htmlFor={campoId} style={{ display: "block", fontSize: 12, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 6 }}>
          {t("contato.email_mensagem")}
        </label>
        {confirmarDescarte && (
          <div ref={descarteRef} role="alertdialog" aria-labelledby={descarteTituloId} style={{ background: "#E5393522", border: "1px solid #E5393555", borderRadius: 8, padding: "12px 16px", marginBottom: 14 }}>
            <div id={descarteTituloId} style={{ color: "#FF9E94", fontWeight: 700, marginBottom: 10 }}>⚠️ {t("contato.descartar_mensagem")}</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button type="button" onClick={cancelarDescarte}
                style={{ ...botao, background: C.surf2, color: C.cream }}>
                {t("comum.continuar_editando")}
              </button>
              <button type="button" onClick={() => { setConfirmarDescarte(false); onFechar(); }}
                style={{ ...botao, background: "#C62828", color: "#fff" }}>
                {t("comum.descartar")}
              </button>
            </div>
          </div>
        )}
        <textarea id={campoId} value={mensagem} maxLength={1000} rows={5} readOnly={enviando} aria-busy={enviando || undefined}
          onChange={(e) => { setMensagem(e.target.value); if (e.target.value === mensagemInicial) setConfirmarDescarte(false); }}
          style={{ width: "100%", boxSizing: "border-box", background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius: 8, padding: "10px 12px", color: C.cream, fontFamily: "inherit", fontSize: 14, lineHeight: 1.5, resize: "vertical" }} />
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 6, minHeight: 18 }}>
          <span role={erroLocal ? "alert" : undefined} style={{ fontSize: 13, color: "#FF9E94" }}>{erroLocal}</span>
          <span style={{ fontSize: 13, color: C.dim, flexShrink: 0 }}>{mensagem.trim().length}/1000</span>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 12 }}>
          <button type="button" onClick={() => { if (!enviando) tentarFechar(); }} aria-disabled={enviando || undefined}
            style={{ ...botao, background: C.surf2, color: C.cream }}>
            {t("comum.cancelar")}
          </button>
          <button type="button" onClick={() => { if (!enviando) enviar(); }} aria-disabled={enviando || undefined} aria-busy={enviando || undefined}
            style={{ ...botao, background: enviando ? C.surf2 : C.gold, color: enviando ? C.dim : "#0B3D2E" }}>
            {enviando ? t("login.enviando") : t("contato.email_enviar")}
          </button>
        </div>
      </div>
    </div>
  );
}

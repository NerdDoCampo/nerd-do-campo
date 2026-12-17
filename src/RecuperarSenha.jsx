import { useState, useEffect } from "react";
import { fetchComTimeout } from "./regras";
import { traduzirSalvo } from "./i18n";

const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || "https://nxztffulmvohduvudbhg.supabase.co";
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54enRmZnVsbXZvaGR1dnVkYmhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0ODY5ODMsImV4cCI6MjA5NTA2Mjk4M30.CwEmjukApMTJhkbKh1jlp4Q-IYrM26u-5SYx9p20nsg";

const C = {
  bg: "#0B3D2E", surface: "#0F4A38", surf2: "#13594360", border: "#1d6b50",
  gold: "#E8B84B", cream: "#F5F0E1", dim: "#A8C3B2", loss: "#FF9E94", win: "#81C784",
};

// Detecta se a URL atual é um link de recuperação de senha do Supabase.
// O Supabase retorna no HASH: #access_token=...&type=recovery&...
export function ehLinkRecuperacao() {
  const hash = window.location.hash || "";
  return hash.includes("type=recovery") && hash.includes("access_token=");
}

function lerTokenDoHash() {
  const hash = (window.location.hash || "").replace(/^#/, "");
  const params = new URLSearchParams(hash);
  return params.get("access_token");
}

export default function RecuperarSenha() {
  const [token, setToken] = useState(null);
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [sucesso, setSucesso] = useState(false);

  useEffect(() => {
    const t = lerTokenDoHash();
    if (t) setToken(t);
    else setErro(traduzirSalvo("recuperar.link_invalido"));
  }, []);

  async function salvar() {
    setErro(null);
    if (!senha || senha.length < 6) { setErro(traduzirSalvo("recuperar.senha_curta")); return; }
    if (senha !== confirma) { setErro(traduzirSalvo("recuperar.nao_coincidem")); return; }
    if (!token) { setErro(traduzirSalvo("recuperar.token_ausente")); return; }

    setSalvando(true);
    try {
      // Atualiza a senha do usuário usando o token de recuperação como autenticação.
      const res = await fetchComTimeout(`${SUPABASE_URL}/auth/v1/user`, {
        method: "PUT",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: senha }),
      });
      if (!res.ok) {
        const txt = await res.text();
        let msg = traduzirSalvo("recuperar.erro_redefinir");
        try { const j = JSON.parse(txt); msg = j.msg || j.error_description || j.message || msg; } catch { /* best-effort: falha aqui não deve travar o fluxo */ }
        if (res.status === 401 || res.status === 403) msg = traduzirSalvo("recuperar.link_expirou");
        throw new Error(msg);
      }
      // Se era senha provisória, a redefinição também baixa a marca de troca.
      try {
        await fetchComTimeout(`${SUPABASE_URL}/rest/v1/rpc/senha_provisoria_trocada`, {
          method: "POST",
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: "{}",
        });
      } catch { /* best-effort: o painel pede a troca de novo se a marca ficar */ }
      setSucesso(true);
      // Limpa o hash da URL (remove o token)
      window.history.replaceState(null, "", window.location.pathname);
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  }

  const inputStyle = {
    background: C.surf2, border: `1px solid ${C.border}`, borderRadius: 8,
    padding: "11px 14px", color: C.cream, fontFamily: "inherit", fontSize: 15,
    outline: "none", width: "100%", boxSizing: "border-box",
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.cream, fontFamily: "system-ui, sans-serif", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ width: "100%", maxWidth: 400, background: C.surface, borderRadius: 16, padding: 32, border: `1px solid ${C.border}` }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>🔑</div>
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{traduzirSalvo("recuperar.titulo")}</h1>
          <div style={{ fontSize: 13, color: C.dim, marginTop: 4 }}>Nerd do Campo</div>
        </div>

        {sucesso ? (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>✅</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.win, marginBottom: 8 }}>{traduzirSalvo("recuperar.sucesso")}</div>
            <div style={{ fontSize: 14, color: C.dim, marginBottom: 24 }}>
              {traduzirSalvo("recuperar.sucesso_desc")}
            </div>
            <a href="/admin" style={{ display: "inline-block", background: C.gold, color: "#0B3D2E", textDecoration: "none", borderRadius: 8, padding: "11px 24px", fontWeight: 800, fontSize: 14 }}>
              {traduzirSalvo("recuperar.ir_login")}
            </a>
          </div>
        ) : (
          <form onSubmit={e => { e.preventDefault(); salvar(); }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 13, color: C.dim }}>{traduzirSalvo("recuperar.escolha")}</div>
            <div>
              <label htmlFor="rec-nova-senha" style={{ fontSize: 11, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{traduzirSalvo("recuperar.nova_senha")}</label>
              <input id="rec-nova-senha" name="nova-senha" autoComplete="new-password" type="password" value={senha} onChange={e => setSenha(e.target.value)} placeholder={traduzirSalvo("recuperar.minimo")} style={{ ...inputStyle, marginTop: 6, minHeight: 44, boxSizing: "border-box" }} />
            </div>
            <div>
              <label htmlFor="rec-confirma-senha" style={{ fontSize: 11, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{traduzirSalvo("recuperar.confirmar")}</label>
              <input id="rec-confirma-senha" name="confirma-senha" autoComplete="new-password" type="password" value={confirma} onChange={e => setConfirma(e.target.value)} placeholder={traduzirSalvo("recuperar.repita")} style={{ ...inputStyle, marginTop: 6, minHeight: 44, boxSizing: "border-box" }} />
            </div>
            {erro && (
              <div role="alert" style={{ background: `${C.loss}22`, border: `1px solid ${C.loss}55`, color: C.loss, borderRadius: 8, padding: "10px 14px", fontSize: 13 }}>
                {erro}
              </div>
            )}
            <button type="submit" disabled={salvando || !token}
              style={{ background: C.gold, color: "#0B3D2E", border: "none", borderRadius: 8, padding: "12px", fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: salvando || !token ? "default" : "pointer", opacity: salvando || !token ? 0.6 : 1 }}>
              {salvando ? traduzirSalvo("comum.salvando") : traduzirSalvo("recuperar.botao")}
            </button>
            <a href="/admin" style={{ textAlign: "center", color: C.dim, fontSize: 13, textDecoration: "none" }}>
              {traduzirSalvo("recuperar.voltar_login")}
            </a>
          </form>
        )}
      </div>
    </div>
  );
}

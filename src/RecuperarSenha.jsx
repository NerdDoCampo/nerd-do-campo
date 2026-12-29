import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";
import { useState, useEffect } from "react";
import { fetchComTimeoutECorpo, chaveErroAuth, senhaAceitavel, ehErroRede } from "./regras";
import { IdiomaProvider, useIdioma, SeletorIdioma } from "./i18n";


// v1.99 (M5): paleta padrao do sistema (igual admin/compartilhado)
const C = {
  bg: "#0B3D2E", surface: "#103D2A", surf2: "#14422E", border: "#1F5C3E", borderCampo: "#4A9A6B",
  gold: "#E8A020", cream: "#F0E8D0", dim: "#A8C3B2", loss: "#FF9E94", win: "#81C784",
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
  return (<IdiomaProvider><RecuperarSenhaConteudo/></IdiomaProvider>);
}

function RecuperarSenhaConteudo() {
  const { t } = useIdioma();
  const [token, setToken] = useState(null);
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [sucesso, setSucesso] = useState(false);

  useEffect(() => {
    const tok = lerTokenDoHash();
    if (tok) { setToken(tok); window.history.replaceState(null, "", window.location.pathname); }
    else setErro(t("recuperar.link_invalido"));
  }, [t]);

  async function salvar() {
    setErro(null);
    if (!senhaAceitavel(senha)) { setErro(t("recuperar.senha_curta")); return; }
    if (senha !== confirma) { setErro(t("recuperar.nao_coincidem")); return; }
    if (!token) { setErro(t("recuperar.token_ausente")); return; }

    setSalvando(true);
    try {
      // Atualiza a senha do usuário usando o token de recuperação como autenticação.
      // v1.108: corpo lido com o timer armado (erro nao prende).
      const res = await fetchComTimeoutECorpo(`${SUPABASE_URL}/auth/v1/user`, {
        method: "PUT",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: senha }),
      }, async (r) => ({ ok: r.ok, status: r.status, txt: await r.text() }));
      if (!res.ok) {
        throw new Error(t(chaveErroAuth(res.txt, res.status))); // txt cru so p/ classificar
      }
      // Se era senha provisória, a redefinição também baixa a marca de troca.
      try {
        await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/rpc/senha_provisoria_trocada`, {
          method: "POST",
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: "{}",
        }, async (r) => { await r.text().catch(() => ""); });
      } catch { /* best-effort: o painel pede a troca de novo se a marca ficar */ }
      setSucesso(true);
      // Limpa o hash da URL (remove o token)
      window.history.replaceState(null, "", window.location.pathname);
    } catch (e) {
      // v1.90: rede/timeout nunca cru; erro do servidor ja veio traduzido.
      setErro(ehErroRede(e)
        ? t(chaveErroAuth(e.message, 0)) : e.message);
    } finally {
      setSalvando(false);
    }
  }

  const inputStyle = {
    background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius: 8,
    padding: "11px 14px", color: C.cream, fontFamily: "inherit", fontSize: 15,
    width: "100%", boxSizing: "border-box",
  };

  return (
    <main id="conteudo" style={{ minHeight: "100dvh", background: C.bg, color: C.cream, fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ width: "100%", maxWidth: 400, background: C.surface, borderRadius: 16, padding: 32, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
          <SeletorIdioma C={C} tamanho={13} />
        </div>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <img src="/logo.webp" alt="" width="64" height="64" style={{ borderRadius: "50%", marginBottom: 8 }} />
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{t("recuperar.titulo")}</h1>
          <div style={{ fontSize: 13, color: C.dim, marginTop: 4 }}>Nerd do Campo</div>
        </div>

        {sucesso ? (
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>✅</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.win, marginBottom: 8 }}>{t("recuperar.sucesso")}</div>
            <div style={{ fontSize: 14, color: C.dim, marginBottom: 24 }}>
              {t("recuperar.sucesso_desc")}
            </div>
            <a href="/admin" style={{ display: "inline-block", background: C.gold, color: "#0B3D2E", textDecoration: "none", borderRadius: 8, padding: "11px 24px", fontWeight: 800, fontSize: 14 }}>
              {t("recuperar.ir_login")}
            </a>
          </div>
        ) : (
          <form onSubmit={e => { e.preventDefault(); salvar(); }} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ fontSize: 13, color: C.dim }}>{t("recuperar.escolha")}</div>
            <div>
              <label htmlFor="rec-nova-senha" style={{ fontSize: 12, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{t("recuperar.nova_senha")}</label>
              <input id="rec-nova-senha" name="nova-senha" autoComplete="new-password" type="password" value={senha} onChange={e => setSenha(e.target.value)} placeholder={t("recuperar.minimo")} style={{ ...inputStyle, marginTop: 6, minHeight: 44, boxSizing: "border-box" }} />
            </div>
            <div>
              <label htmlFor="rec-confirma-senha" style={{ fontSize: 12, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{t("recuperar.confirmar")}</label>
              <input id="rec-confirma-senha" name="confirma-senha" autoComplete="new-password" type="password" value={confirma} onChange={e => setConfirma(e.target.value)} placeholder={t("recuperar.repita")} style={{ ...inputStyle, marginTop: 6, minHeight: 44, boxSizing: "border-box" }} />
            </div>
            {erro && (
              <div role="alert" style={{ background: `${C.loss}22`, border: `1px solid ${C.loss}55`, color: C.loss, borderRadius: 8, padding: "10px 14px", fontSize: 13 }}>
                {erro}
              </div>
            )}
            <button type="submit" aria-disabled={salvando || !token || undefined} aria-busy={salvando || undefined}
              style={{ background: C.gold, color: "#0B3D2E", border: "none", borderRadius: 8, padding: "12px", fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: salvando || !token ? "default" : "pointer", opacity: salvando || !token ? 0.6 : 1 }}>
              {salvando ? t("comum.salvando") : t("recuperar.botao")}
            </button>
            <a href="/admin" style={{ textAlign: "center", color: C.dim, fontSize: 13, textDecoration: "none" }}>
              {t("recuperar.voltar_login")}
            </a>
          </form>
        )}
      </div>
    </main>
  );
}

import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";
import React, { useState, useEffect, useRef } from "react";
import { fetchComTimeoutECorpo, criarErroBanco } from "./regras";
import { IdiomaProvider, useIdioma, SeletorIdioma, localeSalvo, traduzirSalvo } from "./i18n";

const localeNerd = localeSalvo; // idioma DESTA aba (não vaza entre abas)


const C = {
  bg: "#0B3D2E", surface: "#103D2A", surf2: "#14422E",
  border: "#1F5C3E", borderCampo: "#4A9A6B", gold: "#E8A020", cream: "#F0E8D0",
  dim: "#A8C3B2", win: "#81C784", loss: "#FF9E94",
};

async function rpc(fn, body) {
  // v1.108: teto cobre a leitura do corpo (cabecalho entregue e
  // corpo pendurado nao prende a tela em carregando/enviando).
  let pacote;
  try {
    pacote = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, async (res) => ({ ok: res.ok, status: res.status, txt: await res.text() }));
  } catch (e) { throw criarErroBanco(String(e?.message || e), 0, traduzirSalvo); } // v1.92 rede nunca cru
  if (!pacote.ok) throw criarErroBanco(pacote.txt, pacote.status, traduzirSalvo);
  return pacote.txt ? JSON.parse(pacote.txt) : null;
}

export function ehLinkCraque() {
  return window.location.pathname === "/craque" || window.location.pathname === "/craque/"; // v1.114 rota exata (M-T5)
}

const iniciais = (j) => ((j.apelido || j.nome || "?").trim().slice(0, 2)).toUpperCase();

export default function Craque() {
  return <IdiomaProvider><CraqueInner /></IdiomaProvider>;
}
function CraqueInner() {
  const { t } = useIdioma();
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [erroRede, setErroRede] = useState(false); // v1.90 rede != link morto
  const [euId, setEuId] = useState(null);     // quem sou eu (identificação)
  const [votado, setVotado] = useState(null); // em quem estou votando
  const [enviando, setEnviando] = useState(false);
  const [okMsg, setOkMsg] = useState("");
  const tituloSucessoRef = useRef(null);
  const tituloJaVotouRef = useRef(null); // v1.129 Md8
  const [avisoJaVotou, setAvisoJaVotou] = useState("");
  // v1.116 (B-T4): sucesso substitui o formulario; foco vai ao titulo
  // novo em vez de cair no body.
  useEffect(() => { if (okMsg) tituloSucessoRef.current?.focus(); }, [okMsg]);

  const token = new URLSearchParams(window.location.search).get("t") || "";
  // v1.127 (auditoria v1.124 telas M9): marca de voto com prazo e
  // saida p/ aparelho compartilhado. Antes era "1" para sempre:
  // outra pessoa no mesmo aparelho via "ja votou" sem saida e o
  // token ficava retido indefinidamente. Marca nova guarda o
  // instante; expira em 30 dias (votacao encerrada limpa na hora).
  const [trocouPessoa, setTrocouPessoa] = useState(false);
  const jaVotouLocal = () => {
    if (trocouPessoa) return false;
    try {
      const bruto = localStorage.getItem("ndc_craque_" + token);
      if (!bruto) return false;
      const quando = Number(bruto);
      if (!quando || Date.now() - quando > 30 * 86400000) {
        localStorage.removeItem("ndc_craque_" + token);
        return false;
      }
      return true;
    } catch { return false; }
  };
  const marcarVotou = () => {
    try { localStorage.setItem("ndc_craque_" + token, String(Date.now())); } catch {}
  };

  async function carregar() {
    setLoading(true); setErro(""); setErroRede(false);
    try {
      if (!token) { setErro(t("confirmar.link_invalido")); setLoading(false); return; }
      const r = await rpc("craque_dados", { p_token: token });
      if (r?.erro) setErro(r.erro === "link_expirado" ? t("craque.votacao_expirou") : t("confirmar.link_invalido_expirado"));
      else setDados(r);
    } catch { setErroRede(true); setErro(t("confirmar.erro_carregar")); }
    finally { setLoading(false); }
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, []);

  const enviandoRef = useRef(false); // v1.129 Md5
  async function votar() {
    if (enviandoRef.current) return;
    if (!euId) { setErro(t("craque.toque_nome")); return; }
    if (!votado) { setErro(t("craque.escolha")); return; }
    enviandoRef.current = true;
    setEnviando(true); setErro(""); setOkMsg("");
    try {
      const r = await rpc("craque_votar", { p_token: token, p_id_votante: euId, p_nome_convidado: null, p_id_votado: votado });
      if (r?.erro) {
        const msgs = { votacao_fechada: t("craque.fechada"), voto_proprio: t("craque.voto_proprio"), ja_votou: t("craque.ja_votou"), votado_invalido: t("craque.votado_invalido"), votante_invalido: t("craque.votado_invalido"), nome_convidado_obrigatorio: t("confirmar.nome_convidado_obrig"), link_expirado: t("craque.votacao_expirou"), limite_convidados: t("confirmar.limite_convidados"), muitas_respostas: t("confirmar.muitas_respostas") };
        setErro(msgs[r.erro] || t("craque.erro_registrar"));
        if (r.erro === "ja_votou") {
          // Md8: a tela "ja votou" substitui o formulario -- a
          // mensagem vai junto e o foco pousa nela (nao no body).
          marcarVotou();
          setAvisoJaVotou(msgs.ja_votou);
          setTimeout(() => tituloJaVotouRef.current?.focus(), 0);
        }
      } else {
        marcarVotou();
        setOkMsg(t("craque.registrado"));
      }
    } catch { setErro(t("craque.erro_registrar")); }
    finally { enviandoRef.current = false; setEnviando(false); }
  }

  const wrap = { minHeight: "100dvh", background: C.bg, color: C.cream, fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", display: "flex", flexDirection: "column", alignItems: "center", padding: "24px 16px" };
  const card = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 16, padding: 24, width: "100%", maxWidth: 460 };

  if (loading) return <main id="conteudo" style={wrap}><div style={{ marginBottom: 10 }}><SeletorIdioma C={C} /></div><div style={{ marginTop: 60, color: C.dim }} role="status" aria-live="polite">{t("comum.carregando")}</div></main>;
  if (erro && !dados) return <main id="conteudo" style={wrap}><div style={{ marginBottom: 10 }}><SeletorIdioma C={C} /></div><div style={{ ...card, textAlign: "center", marginTop: 40 }}><div style={{ fontSize: 44, marginBottom: 12 }}>{erroRede ? "📡" : "🔒"}</div><div role="alert" style={{ fontSize: 16, fontWeight:700 }}>{erro}</div><p style={{ color:C.dim, fontSize:14, lineHeight:1.6 }}>{erroRede ? t("link.erro_rede_orientacao") : t("link.orientacao")}</p><div style={{ display:"flex", gap:10, justifyContent:"center", flexWrap:"wrap" }}>{erroRede && <button onClick={carregar} style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:8, padding:"11px 20px", fontWeight:800, fontFamily:"inherit", cursor:"pointer" }}>{t("shell.tentar_de_novo")}</button>}<a href="/conheca" style={{ background:erroRede ? "none" : C.gold, color:erroRede ? C.gold : "#0B3D2E", border:erroRede ? `1px solid ${C.gold}` : "none", borderRadius:8, padding:"11px 20px", fontWeight:800, textDecoration:"none" }}>{t("link.conhecer")}</a><a href="/" style={{ border:`1px solid ${C.gold}`, color:C.gold, borderRadius:8, padding:"11px 20px", fontWeight:800, textDecoration:"none" }}>{t("link.ir_inicio")}</a></div></div></main>;

  const jogo = dados?.jogo || {};
  const elegiveis = dados?.elegiveis || [];
  const encerrada = dados?.estado === "encerrada";
  const _mData = String(jogo.data||"").match(/^(\d{4})-(\d{2})-(\d{2})/); // data literal (hora da parede)
  const dataFmt = _mData ? new Date(Date.UTC(+_mData[1],+_mData[2]-1,+_mData[3])).toLocaleDateString(localeNerd(),{timeZone:"UTC"}) : "";

  // votação encerrada: mostra o craque coroado
  if (encerrada) {
    try { localStorage.removeItem("ndc_craque_" + token); } catch {}
    const craque = elegiveis.find(j => j.id_jogador === dados.id_craque);
    return (
      <main id="conteudo" style={wrap}>
        <div style={{ marginBottom: 10 }}><SeletorIdioma C={C} /></div>
        <div style={{ ...card, textAlign: "center", marginTop: 10 }}>
          <h1 style={{ fontSize: 13, color: C.gold, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", margin: 0 }}>{jogo.tipo === "encontro" ? t("craque.do_encontro") : t("craque.da_partida")}</h1>
          <div style={{ fontSize: 54, margin: "10px 0" }}>🏆</div>
          {craque ? (
            <>
              {craque.foto_url
                ? <img loading="lazy" decoding="async" src={craque.foto_url} alt="" style={{ width: 100, height: 100, borderRadius: "50%", objectFit: "cover", border: `3px solid ${C.gold}`, margin: "0 auto 12px", display: "block" }} onError={e => { e.currentTarget.style.display = "none"; }} />
                : <div style={{ width: 100, height: 100, borderRadius: "50%", background: C.surf2, border: `3px solid ${C.gold}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 800, margin: "0 auto 12px" }}>{iniciais(craque)}</div>}
              <div style={{ fontSize: 26, fontWeight: 900 }}>{craque.apelido || craque.nome}</div>
              {craque.camisa != null && <div style={{ fontSize: 13, color: C.dim }}>{t("craque.camisa", { n: craque.camisa })}</div>}
            </>
          ) : <div style={{ color: C.dim }}>{t("craque.definido_time")}</div>}
          <div style={{ fontSize: 13, color: C.dim, marginTop: 14, borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>{jogo.titulo} {dataFmt && `· ${dataFmt}`}</div>
          <div style={{ fontSize: 13, color: C.gold, marginTop: 8, fontWeight: 700 }}>{t("craque.encerrada")}</div>
        </div>
      </main>
    );
  }

  // votou com sucesso
  if (okMsg) return (
    <main id="conteudo" style={wrap}><div style={{ marginBottom: 10 }}><SeletorIdioma C={C} /></div><div style={{ ...card, textAlign: "center", marginTop: 40 }}>
      <div style={{ fontSize: 48, marginBottom: 12 }}>🏆</div>
      <div ref={tituloSucessoRef} tabIndex={-1} role="status" style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>{okMsg}</div>
      <div style={{ fontSize: 13, color: C.dim }}>{t("craque.resultado_depois")}</div>
    </div></main>
  );

  return (
    <main id="conteudo" style={wrap}>
      <div style={{ marginBottom: 10 }}><SeletorIdioma C={C} /></div>
      <h1 style={{ fontSize: 22, fontWeight: 900, color: C.gold, margin: "0 0 4px" }}>🏆 {jogo.tipo === "encontro" ? t("craque.do_encontro") : t("craque.da_partida")}</h1>
      <div style={{ fontSize: 13, color: C.dim, marginBottom: 20 }}>{jogo.titulo} {dataFmt && `· ${dataFmt}`}</div>

      <div style={card}>
        {jaVotouLocal() ? (
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: 40, marginBottom: 10 }}>✅</div>
            <div ref={tituloJaVotouRef} tabIndex={-1} role="status" style={{ fontSize: 16, fontWeight: 700 }}>{avisoJaVotou || t("craque.ja_votou")}</div>
            <div style={{ fontSize: 13, color: C.dim, marginTop: 6 }}>{t("craque.valeu")}</div>
            <p style={{ fontSize: 13, color: C.dim, lineHeight: 1.6, marginTop: 14 }}>{t("craque.trocar_pessoa_aviso")}</p>
            <button type="button"
              onClick={() => { try { localStorage.removeItem("ndc_craque_" + token); } catch {} setTrocouPessoa(true); setEuId(null); setVotado(null); setErro(""); }}
              style={{ background: "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "11px 18px", minHeight: 44, fontWeight: 800, fontFamily: "inherit", fontSize: 13, cursor: "pointer", marginTop: 6 }}>
              {t("craque.nao_sou_eu_aparelho")}
            </button>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>{t("craque.quem")}</div>
            <div style={{ fontSize: 13, color: C.dim, marginBottom: 16 }}>
              {euId ? t("craque.agora") : t("craque.primeiro")}
            </div>
            {/* v1.113 (auditoria v1.112 telas M-T4): identidade nao e
                mais irreversivel -- aviso de quem se identificou +
                trocar (zera identidade e voto, que podia virar voto
                em si mesmo) sem recarregar a pagina. */}
            {euId && (() => {
              const eu = elegiveis.find(j => j.id_jogador === euId);
              return (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius: 10, padding: "10px 12px", marginBottom: 12 }}>
                  <span role="status" style={{ flex: 1, minWidth: 180, fontSize: 13, color: C.cream, lineHeight: 1.5 }}>
                    {t("craque.identificado_como", { nome: eu?.apelido || eu?.nome || "" })}
                  </span>
                  <button type="button" aria-disabled={enviando || undefined}
                    onClick={() => { if (!enviando) { setEuId(null); setVotado(null); setErro(""); } }}
                    style={{ background: "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "10px 14px", minHeight: 44, fontWeight: 800, fontFamily: "inherit", fontSize: 13, cursor: enviando ? "default" : "pointer" }}>
                    {t("craque.nao_sou_eu")}
                  </button>
                </div>
              );
            })()}
            {elegiveis.length === 0 && (
              <div role="status" style={{ color: C.dim, fontSize: 14, lineHeight: 1.6, textAlign: "center", padding: "12px 4px" }}>{t("craque.sem_elegiveis")}</div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {elegiveis.map(j => {
                const souEu = euId === j.id_jogador;
                const escolhido = votado === j.id_jogador;
                const bloqueado = euId && souEu; // não vota em si mesmo
                return (
                  // v1.113 (M-T4): aria-pressed e SO o voto; "sou eu"
                  // vai no rotulo, sem misturar os dois estados.
                  <button key={j.id_jogador} type="button" aria-disabled={bloqueado || undefined} aria-pressed={euId ? escolhido : undefined}
                    aria-label={`${j.apelido || j.nome}${souEu ? t("craque.voce") : ""}${escolhido ? ` — ${t("craque.seu_voto")}` : ""}`}
                    onClick={() => { if (!euId) { setEuId(j.id_jogador); setErro(""); } else if (!souEu) { setVotado(j.id_jogador); setErro(""); } }}
                    style={{
                      display: "flex", alignItems: "center", gap: 11, padding: "11px 12px", borderRadius: 10,
                      border: `1px solid ${escolhido ? C.gold : C.border}`, background: escolhido ? C.gold + "1f" : C.surf2,
                      color: C.cream, cursor: bloqueado ? "default" : "pointer", opacity: bloqueado ? 0.4 : 1,
                      fontFamily: "inherit", textAlign: "left", width: "100%",
                    }}>
                    {j.foto_url
                      ? <img loading="lazy" decoding="async" src={j.foto_url} alt="" style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} onError={e => { e.currentTarget.style.display = "none"; }} />
                      : <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#245038", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{iniciais(j)}</span>}
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{j.apelido || j.nome}{souEu ? t("craque.voce") : ""}</span>
                    {j.camisa != null && <span style={{ fontSize: 13, color: C.gold, fontWeight: 800 }}>#{j.camisa}</span>}
                  </button>
                );
              })}
            </div>

            {erro && <div role="alert" style={{ color: C.loss, fontSize: 13, marginTop: 12, textAlign: "center" }}>{erro}</div>}

            <button type="button" onClick={votar} aria-disabled={enviando || !euId || !votado || undefined} aria-busy={enviando || undefined}
              style={{
                position: "sticky", bottom: 12, zIndex: 10, minHeight: 52,
                boxShadow: "0 6px 24px #00000088",
                width: "100%", marginTop: 16, padding: 14, borderRadius: 10, border: "none",
                background: (!euId || !votado) ? C.surf2 : C.gold, color: (!euId || !votado) ? C.dim : "#0B3D2E",
                fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: (!euId || !votado) ? "default" : "pointer", textTransform: "uppercase",
              }}>
              {enviando ? t("craque.registrando") : t("craque.confirmar_voto")}
            </button>
          </>
        )}
      </div>
    </main>
  );
}

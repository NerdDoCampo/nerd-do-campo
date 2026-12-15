import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { IdiomaProvider, useIdioma, SeletorIdioma, localeAtual, traduzirSalvo, localeSalvo} from "./i18n";
const localeNerd = localeSalvo; // idioma DESTA aba (não vaza entre abas)
const APP_VERSION = process.env.REACT_APP_VERSION || "1.55.0";
if (typeof window !== "undefined") window.__NDC_VERSAO = APP_VERSION; // usado pelo monitor de erros (index.js)
const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

// Paleta de cores do sistema — declarada no topo para evitar "Cannot access 'C' before initialization"
// Conta pública de demonstração — divulgada no login, no /conheca e no app público.
const DEMO_EMAIL = "vemtestar@nerddocampo.com.br";
const DEMO_SENHA = "teste2026";

const C = {
  bg:      "#0B3D2E", surface: "#103D2A", surf2: "#174D36",
  border:  "#1F5C3E", gold: "#E8A020",    cream: "#F0E8D0",
  dim:     "#8FAF9A",
  // win/loss são cores de TEXTO (contraste AA sobre os fundos escuros).
  // winBg/lossBg são as versões saturadas, para FUNDOS de botão/preenchimento.
  win:     "#6FCF73", winBg: "#4CAF50",
  loss:    "#FF8A80", lossBg: "#E53935",
  draw:    "#E8A020",
};

// Níveis de força do jogador (para o sorteio de times da turma fechada)
const NIVEIS_FORCA = { 1:{nome:"Iniciante", estrelas:"⭐"}, 2:{nome:"Mediano", estrelas:"⭐⭐"}, 3:{nome:"Bom", estrelas:"⭐⭐⭐"}, 4:{nome:"Craque", estrelas:"⭐⭐⭐⭐"} };

// Carrega a logo do sistema uma única vez (cache em memória) para uso nos cards.
let _logoCache = undefined; // undefined = não tentou; null = falhou/sem logo; Image = ok
let _logoPromise = null;
let _cardSemFoto = false; // retry de card sem foto externa (se ela contaminar o canvas)
function carregarLogo() {
  if (_logoCache !== undefined) return Promise.resolve(_logoCache);
  if (_logoPromise) return _logoPromise;
  _logoPromise = (async () => {
    // Via fetch+blob: a imagem vira blob: da mesma origem e NUNCA contamina
    // (taint) o canvas — mesmo se /logo.webp redirecionar p/ outro domínio.
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      const res = await fetch("/logo.webp", ctrl ? { signal: ctrl.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0 && String(blob.type || "").startsWith("image/")) {
          const img = await new Promise(resolve => {
            const i = new Image();
            const u = window.URL.createObjectURL(blob);
            i.onload = () => resolve(i);
            i.onerror = () => { window.URL.revokeObjectURL(u); resolve(null); };
            i.src = u;
          });
          if (img) { _logoCache = img; return img; }
        }
      }
    } catch (e) { /* cai para o fallback abaixo */ }
    const img = await new Promise(resolve => {
      const i = new Image();
      i.crossOrigin = "anonymous"; // sem CORS válido, onerror -> sem logo (não contamina)
      const timer = setTimeout(() => resolve(null), 4000);
      i.onload = () => { clearTimeout(timer); resolve(i); };
      i.onerror = () => { clearTimeout(timer); resolve(null); };
      i.src = "/logo.webp";
    });
    _logoCache = img;
    return img;
  })();
  return _logoPromise;
}

// Desenha a logo redonda com borda dourada e sombra no centro (cx,cy), raio r.
// Se a logo não carregou, faz fallback: círculo + emoji (o visual antigo).
function desenharLogoCard(ctx, logo, cx, cy, r, emojiFallback) {
  const GOLD = "#E8A020", SURF = "#174D36", CREAM = "#F0E8D0";
  ctx.save();
  // sombra
  ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  ctx.fillStyle = SURF; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.fill();
  ctx.restore();
  if (logo) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI*2); ctx.clip();
    ctx.drawImage(logo, cx - (r-4), cy - (r-4), (r-4)*2, (r-4)*2);
    ctx.restore();
  } else {
    ctx.font = (r*0.9) + "px Arial"; ctx.textAlign = "center"; ctx.fillStyle = CREAM;
    ctx.fillText(emojiFallback || "⚽", cx, cy + r*0.32);
  }
  // borda dourada
  ctx.strokeStyle = GOLD; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.stroke();
  ctx.textAlign = "left";
}


// Calcula o esquema tático (ex: "4-4-2") a partir das participações de uma partida.
// Usa a posição cadastrada NA PARTIDA. Considera só titulares (titular = 'S') com posição.
// Resolve o grupo (posição-pai; se plana, a própria); descarta o grupo de menor ordem
// (goleiro); ordena pela ordem do grupo. mapaPos: { id_posicao: {ordem, id_posicao_pai} }
// vindo das posições do tipo do time (para resolver a ordem do pai sem self-join).
function calcularEsquema(participacoes, mapaPos) {
  const titulares = (participacoes || []).filter(p => p.titular === "S" && p.posicao);
  if (titulares.length === 0) return null;
  const mp = mapaPos || {};
  const grupos = {}; // idGrupo -> { ordem, count }
  titulares.forEach(p => {
    const pos = p.posicao;
    const temPai = !!pos.id_posicao_pai;
    const idGrupo = temPai ? pos.id_posicao_pai : pos.id_posicao;
    // ordem do grupo: se tem pai, a ordem do pai (via mapa); senão, a ordem da própria
    let ordem;
    if (temPai) {
      ordem = (mp[pos.id_posicao_pai]?.ordem != null) ? mp[pos.id_posicao_pai].ordem
            : (pos.pai?.ordem != null ? pos.pai.ordem : 999);
    } else {
      ordem = (pos.ordem != null) ? pos.ordem : 999;
    }
    if (!grupos[idGrupo]) grupos[idGrupo] = { ordem, count: 0 };
    grupos[idGrupo].count++;
  });
  const ordenados = Object.values(grupos).sort((a, b) => a.ordem - b.ordem);
  const semGoleiro = ordenados.slice(1); // descarta o 1º grupo (menor ordem = goleiro)
  if (semGoleiro.length === 0) return null;
  return semGoleiro.map(g => g.count).join("-");
}
// Distância em km entre dois pontos (lat/long) — fórmula de Haversine
function distanciaKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some(v => v == null || isNaN(Number(v)))) return null;
  const R = 6371; // raio da Terra em km
  const rad = (g) => (Number(g) * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon/2)**2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

// ── Supabase ──────────────────────────────────────────────────
const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || "https://nxztffulmvohduvudbhg.supabase.co";
const ANON = process.env.REACT_APP_SUPABASE_ANON || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54enRmZnVsbXZvaGR1dnVkYmhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0ODY5ODMsImV4cCI6MjA5NTA2Mjk4M30.CwEmjukApMTJhkbKh1jlp4Q-IYrM26u-5SYx9p20nsg";

let SESSION_TOKEN = sessionStorage.getItem("ndc_token") || null;
let REFRESH_TOKEN = sessionStorage.getItem("ndc_refresh") || null;

// Extrai o e-mail do usuário logado a partir do token JWT (payload base64).
// Usado para registrar quem lançou cada movimento de caixa.
function emailUsuarioLogado() {
  try {
    if (!SESSION_TOKEN) return null;
    const payload = SESSION_TOKEN.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(decodeURIComponent(escape(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))));
    return json.email || null;
  } catch { return null; }
}

async function sbAuth(path, body) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

// Busca o usuário atual a partir do access_token (usado ao reidratar após refresh da página).
async function buscarUsuarioAtual() {
  if (!SESSION_TOKEN) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}` },
    });
    if (!res.ok) return null;
    return await res.json(); // { id, email, ... }
  } catch (e) { return null; }
}

// Renova o access_token usando o refresh_token. Retorna true se renovou.
async function renovarToken() {
  if (!REFRESH_TOKEN) return false;
  try {
    const res = await sbAuth("token?grant_type=refresh_token", { refresh_token: REFRESH_TOKEN });
    if (res?.access_token) {
      SESSION_TOKEN = res.access_token;
      sessionStorage.setItem("ndc_token", res.access_token);
      if (res.refresh_token) { REFRESH_TOKEN = res.refresh_token; sessionStorage.setItem("ndc_refresh", res.refresh_token); }
      return true;
    }
  } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  return false;
}

// Limpa a sessão e força relogin (chamado quando o refresh falha).
function encerrarSessao() {
  SESSION_TOKEN = null; REFRESH_TOKEN = null;
  sessionStorage.removeItem("ndc_token");
  sessionStorage.removeItem("ndc_refresh");
  sessionStorage.removeItem("ndc_id_time");
  window.dispatchEvent(new CustomEvent("ndc-sessao-expirada"));
}

async function sb(path, opts = {}, _jaTentou = false) {
  const headers = {
    apikey: ANON,
    Authorization: `Bearer ${SESSION_TOKEN || ANON}`,
    "Content-Type": "application/json",
    Prefer: opts.prefer || "return=representation",
    ...opts.headers,
  };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers, ...opts });
  if (res.status === 401 && !_jaTentou && SESSION_TOKEN) {
    const renovou = await renovarToken();
    if (renovou) return sb(path, opts, true);
    encerrarSessao();
    throw new Error("Sua sessão expirou. Faça login novamente.");
  }
  if (!res.ok) { const e = await res.text(); throw new Error(e); }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
}

// time ativo atual (atualizado pelo app) — usado para carimbar última atividade
let _idTimeAtivo = null;
function setIdTimeAtivoGlobal(id) { _idTimeAtivo = id ? Number(id) : null; }
// dispara o carimbo de atividade sem bloquear a operação (fire-and-forget)
function _carimbarAtividade() {
  if (!_idTimeAtivo) return;
  try {
    sb("rpc/marcar_atividade_time", { method:"POST", body: JSON.stringify({ p_id_time: _idTimeAtivo }) })
      .catch(()=>{}); // silencioso: não atrapalha a ação principal se falhar
  } catch(e) { /* silencioso */ }
}
async function _escrita(path, opts, permitirZero) {
  const res = await sb(path, { ...opts, prefer: "return=representation" });
  // Sucesso falso: PATCH/DELETE sem linha atingida (RLS/id errado) é erro,
  // salvo limpeza em massa explicitamente marcada com permitirZero.
  if (!permitirZero) exigirLinhas(res, traduzirSalvo("comum.nada_alterado"));
  return res;
}
const api = {
  get:    (path)         => sb(path),
  // PostgREST corta em 1.000 linhas sem avisar: pagina até acabar.
  getAll: async (path) => {
    const todos = []; const pagina = 1000;
    for (let offset = 0; ; offset += pagina) {
      const sep = path.includes("?") ? "&" : "?";
      const lote = await sb(`${path}${sep}limit=${pagina}&offset=${offset}`);
      if (!Array.isArray(lote)) return lote;
      todos.push(...lote);
      if (lote.length < pagina) return todos;
    }
  },
  post:   (path, body)   => { const r = sb(path, { method: "POST",   body: JSON.stringify(body) }); if (!String(path).startsWith("rpc/marcar_atividade")) _carimbarAtividade(); return r; },
  patch:  (path, body, opts) => { const r = _escrita(path, { method: "PATCH", body: JSON.stringify(body) }, opts?.permitirZero); _carimbarAtividade(); return r; },
  delete: (path, opts)   => { const r = _escrita(path, { method: "DELETE" }, opts?.permitirZero); _carimbarAtividade(); return r; },
};
// PostgREST: PATCH/DELETE que não atinge nenhuma linha (RLS, id errado) volta
// 200/204 com [] — sem isto o app mostra "sucesso" e nada muda (botão silencioso).
function exigirLinhas(res, msg) {
  if (!Array.isArray(res) || res.length === 0) throw new Error(msg || "Nada foi alterado — você pode não ter permissão para esta ação neste time.");
  return res;
}

// ── Upload de imagem para Supabase Storage ────────────────────
async function uploadImagem(bucket, file, nomeArquivo) {
  const ext  = file.name.split(".").pop();
  const nome = nomeArquivo || `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const path = `${nome}.${ext}`;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${SESSION_TOKEN}`,
      "Content-Type": file.type,
      "x-upsert": "true",
    },
    body: file,
  });
  if (!res.ok) throw new Error("Erro ao fazer upload da imagem");
  // Cache-bust na URL para garantir que o browser carregue a imagem nova
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}?t=${Date.now()}`;
}

// ── Componente de upload de imagem ────────────────────────────
function ImageUpload({ label, value, onUpload, bucket, nomeArquivo }) {
  const { t } = useIdioma();
  const [uploading, setUploading] = useState(false);
  const [erro, setErro] = useState(null); // erro inline: melhor que alert() (não bloqueia a página)
  const inputRef = React.useRef();

  async function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setErro(null);
    if (!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)) {
      setErro(t("comum.imagem_formato")); return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErro(t("comum.imagem_grande")); return;
    }
    setUploading(true);
    try {
      const url = await uploadImagem(bucket, file, nomeArquivo);
      onUpload(url);
    } catch(e) { setErro(t("comum.imagem_erro", { msg: e.message })); }
    finally { setUploading(false); }
  }

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
      {label && <label style={{ fontSize:11, color:"#8FAF9A", textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{label}</label>}
      {erro && <div role="alert" style={{ fontSize:12, color:"#FF8A80", background:"#FF8A8018", border:"1px solid #FF8A8055", borderRadius:8, padding:"7px 10px" }}>⚠️ {erro}</div>}
      <div style={{ display:"flex", alignItems:"center", gap:12 }}>
        {value ? (
          <img src={value} alt="preview" style={{ width:64, height:64, borderRadius:8, objectFit:"cover", border:"2px solid #1F5C3E" }}/>
        ) : (
          <div style={{ width:64, height:64, borderRadius:8, background:"#174D36", border:"2px dashed #1F5C3E", display:"flex", alignItems:"center", justifyContent:"center", fontSize:24 }}>📷</div>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          <button onClick={() => inputRef.current?.click()} disabled={uploading}
            style={{ background:"#174D36", border:"1px solid #1F5C3E", borderRadius:8, padding:"7px 14px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:uploading?"not-allowed":"pointer", textTransform:"uppercase" }}>
            {uploading ? t("comum.enviando") : value ? t("comum.trocar_imagem") : t("comum.escolher_imagem")}
          </button>
          {value && (
            <button onClick={() => onUpload("")}
              style={{ background:"none", border:"none", color:"#E53935", fontSize:12, cursor:"pointer", fontFamily:"inherit", textAlign:"left" }}>
              ✕ {t("comum.remover")}
            </button>
          )}
        </div>
      </div>
      <input ref={inputRef} type="file" accept="image/*" onChange={handleFile} style={{ display:"none" }}/>
    </div>
  );
}

// ── Paleta ────────────────────────────────────────────────────



// ── Helpers v1.42: data local, temporada padrão, validações, compartilhar ──
function hojeLocalYMD() {
  try { return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()); }
  catch(e){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
}
function temporadaPadrao(lista) {
  const l=(lista||[]).filter(Boolean); if(!l.length) return null;
  const hoje=hojeLocalYMD();
  const ini=t=>String(t.data_inicio||"").slice(0,10), fim=t=>String(t.data_fim||"").slice(0,10);
  const atual=l.find(t=>t.atual===true||t.atual==="S"||t.eh_atual===true);
  if(atual) return atual;
  // ATUAL = período que contém hoje (mesma regra do selo ATUAL em Temporadas).
  // Se houver sobreposição, vence a de início mais recente — sem depender da
  // ordem em que a query devolveu a lista.
  const contem=l.filter(t=>ini(t)&&ini(t)<=hoje&&(!fim(t)||fim(t)>=hoje))
    .sort((a,b)=>ini(b).localeCompare(ini(a)));
  if(contem.length) return contem[0];
  // Nenhuma contém hoje: a próxima a começar; se todas já acabaram, a mais recente.
  const futuras=l.filter(t=>ini(t)>hoje).sort((a,b)=>ini(a).localeCompare(ini(b)));
  if(futuras.length) return futuras[0];
  return [...l].sort((a,b)=>ini(b).localeCompare(ini(a)))[0];
}
function telefoneValido(v){ if(!v||!String(v).trim()) return true; const d=String(v).replace(/\D/g,""); return d.length>=10&&d.length<=13; }
function emailValido(v){ if(!v||!String(v).trim()) return true; return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()); }
async function canvasParaBlob(canvas){
  if(!canvas) return null;
  const blob = await new Promise(res=>{ try{ canvas.toBlob(b=>res(b&&b.size?b:null),"image/png"); }catch(e){ res(null); } });
  if(blob) return blob;
  // Fallback: toDataURL -> Blob (navegadores onde toBlob devolve null).
  // Se o canvas estiver contaminado (tainted), toDataURL lança -> null.
  try{
    const dataUrl = canvas.toDataURL("image/png");
    const b64 = dataUrl.split(",")[1];
    if(!b64) return null;
    const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
    const b = new Blob([bytes], { type: "image/png" });
    return b.size ? b : null;
  }catch(e){ return null; }
}
// Gera o blob do card. `desenhar` pode ser o canvas pronto ou uma função que
// desenha. Se a 1ª tentativa falhar (ex.: imagem externa contaminou o canvas),
// redesenha SEM logo e SEM foto externa — a imagem sai mesmo assim.
async function gerarBlobCard(desenhar){
  const canvas = typeof desenhar === "function" ? await desenhar() : desenhar;
  let blob = await canvasParaBlob(canvas);
  if(!blob && typeof desenhar === "function"){
    const logoSalva = _logoCache;
    _logoCache = null; _cardSemFoto = true;
    try{ blob = await canvasParaBlob(await desenhar()); }
    catch(e){ blob = null; }
    finally{ _logoCache = logoSalva; _cardSemFoto = false; }
  }
  return blob;
}
function baixarBlob(blob, nomeArquivo){
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>window.URL.revokeObjectURL(url), 4000); // revogar na hora cancela o download em alguns navegadores
  return true;
}
function podeCompartilharArquivo(arquivo){
  try{ return !!(arquivo && navigator.share && navigator.canShare && navigator.canShare({ files:[arquivo] })); }
  catch(e){ return false; }
}
// Compartilha o arquivo se der; senão baixa. Retorna "share" | "download" | "cancelado" | false.
async function compartilharArquivo(blob, nomeArquivo, texto){
  let arquivo = null;
  try{ arquivo = new File([blob], nomeArquivo, { type:"image/png" }); }catch(e){ arquivo = null; }
  if(podeCompartilharArquivo(arquivo)){
    try{ await navigator.share(texto ? { files:[arquivo], text:texto } : { files:[arquivo] }); return "share"; }
    catch(e){ if(e && e.name === "AbortError") return "cancelado"; /* outro erro: cai p/ download */ }
  }
  try{ baixarBlob(blob, nomeArquivo); return "download"; }catch(e){ return false; }
}
async function compartilharCanvas(canvasOuDesenhar, nomeArquivo, texto, show){
  let blob = null;
  try{ blob = await gerarBlobCard(canvasOuDesenhar); }catch(e){ blob = null; }
  if(!blob){ show&&show(traduzirSalvo("link.erro_imagem"),"error"); return false; }
  const r = await compartilharArquivo(blob, nomeArquivo, texto);
  if(r === "download") show&&show(traduzirSalvo("comum.imagem_baixada_anexar"),"success");
  if(!r) show&&show(traduzirSalvo("link.erro_imagem"),"error");
  return r === "share" || r === "download";
}

// ── Limite de titulares (P0-9): vale em TODOS os caminhos ──
function limiteTitularesValido(v){ const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; }
// Se o limite não veio pronto (time ainda carregando ou numero_titulares vazio),
// busca do time e, se vazio, da modalidade (tipo_time do subtipo/tipo).
async function resolverLimiteTitulares(idTime, limiteAtual){
  const pronto = limiteTitularesValido(limiteAtual);
  if(pronto || !idTime) return pronto;
  try{
    const t = (await api.get(`time?id_time=eq.${idTime}&select=numero_titulares,id_tipo_time,id_subtipo&limit=1`))?.[0];
    const doTime = limiteTitularesValido(t?.numero_titulares);
    if(doTime) return doTime;
    const idTipo = t?.id_subtipo || t?.id_tipo_time;
    if(idTipo){
      const tipo = (await api.get(`tipo_time?id_tipo_time=eq.${idTipo}&select=numero_titulares&limit=1`))?.[0];
      return limiteTitularesValido(tipo?.numero_titulares);
    }
  }catch(e){ /* sem limite resolvido: não trava por erro de rede */ }
  return null;
}
// Conta titulares direto no banco (a lista da tela pode estar desatualizada:
// toggle não recarregava e dava para ligar o 12º, 13º... em sequência).
async function contarTitularesBanco(idPartida, excluirIdParticipacao){
  const rows = await api.get(`participacao?id_partida=eq.${idPartida}&titular=eq.S&id_jogador=gt.0&select=id_participacao`);
  return (rows||[]).filter(r => String(r.id_participacao) !== String(excluirIdParticipacao)).length;
}

// ── REGRA 2: camisa única na partida (jogador real; camisa vazia não bloqueia) ──
// "07", 7 e " 7 " são a mesma camisa. Vazio/null/0? 0 é camisa digitada: só
// vazio de verdade (null/""/espaços) fica fora da unicidade.
function camisaNormalizada(v){
  if(v===null||v===undefined) return null;
  const t=String(v).trim();
  if(!t) return null;
  return /^\d+$/.test(t) ? String(Number(t)) : t.toUpperCase();
}
// Consulta fresca no banco (a lista da tela pode estar velha). Devolve a
// participação que já usa a camisa, ou null. Erro de rede PROPAGA: quem chama
// não salva sem conferir, senão a regra furava em silêncio.
async function camisaEmUsoBanco(idPartida, camisa, excluirIdParticipacao){
  const alvo=camisaNormalizada(camisa);
  if(!alvo || !idPartida) return null;
  const rows=await api.get(`participacao?id_partida=eq.${idPartida}&id_jogador=gt.0&select=id_participacao,id_jogador,camisa,jogador(nome,apelido)`);
  return (rows||[]).find(r=>String(r.id_participacao)!==String(excluirIdParticipacao) && camisaNormalizada(r.camisa)===alvo) || null;
}
function mensagemCamisaDuplicada(camisa, dono, tr){
  const traduz = tr || traduzirSalvo;
  const nome=dono?.jogador?.apelido||dono?.jogador?.nome;
  const por = nome ? traduz("jogos.camisa_duplicada_por", { nome }) : traduz("jogos.camisa_duplicada_outro");
  return traduz("jogos.camisa_duplicada", { camisa: camisaNormalizada(camisa)||camisa, por });
}

// ── REGRA 11: participação do jogador 0 (adversário) garantida ──
// Idempotente: se já existe (trigger no banco, criação manual ou importação),
// devolve a existente; se a criação colidir com o trigger/unicidade, relê.
// Erro de verdade PROPAGA — quem chama avisa, sem perder a partida já criada.
async function garantirParticipacaoJogadorZero(idPartida){
  if(!idPartida) throw new Error(traduzirSalvo("jogos.jogador_zero_sem_id"));
  const buscar=async()=>(await api.get(`participacao?id_partida=eq.${idPartida}&id_jogador=eq.0&select=*&limit=1`))?.[0]||null;
  const existente=await buscar();
  if(existente) return existente;
  try{
    const nova=await api.post("participacao",{id_partida:idPartida,id_jogador:0,titular:"N"});
    const criada=Array.isArray(nova)?nova[0]:nova;
    if(criada?.id_participacao) return criada;
  }catch(e){
    const depois=await buscar().catch(()=>null);
    if(depois) return depois;
    throw e;
  }
  const relida=await buscar();
  if(relida) return relida;
  throw new Error(traduzirSalvo("jogos.jogador_zero_erro"));
}

// ── REGRA 13: mensalidade coerente com os valores ──
// "Pago devendo metade" não existe: pago com valor_pago < valor_esperado
// vira PARCIAL (ou NÃO PAGO, se pagou zero); parcial que cobre o esperado
// vira PAGO. Vale ao SALVAR (todos os caminhos) e ao LER (registro antigo
// gravado como pago devendo já aparece pendente/inadimplente, sem precisar
// regravar). Isento/não pago não são reclassificados por valor.
function normalizarStatusMensalidade(status, valorEsperado, valorPago){
  const esp=Number(valorEsperado)||0, pg=Number(valorPago)||0;
  if(status==="pago" && esp>0 && pg+0.005<esp) return pg>0 ? "parcial" : "nao_pago";
  if(status==="parcial"){
    if(esp>0 && pg+0.005>=esp) return "pago";
    if(pg<=0) return "nao_pago";
  }
  return status;
}

// ── REGRA 10: uma partida por data por TIME (todas as temporadas) ──
// Partida não tem id_time direto: o vínculo é via temporada. Cancelada não
// conta (nem como ocupante, nem — quem chama decide — como candidata).
// Devolve a partida que ocupa o dia, ou null. Erro de rede PROPAGA: salvar
// sem conferir furava a regra em silêncio.
async function partidaMesmaDataDoTime({ idTime, idTemporada, dataDia, excluirIds }){
  if(!dataDia) return null;
  let idT=idTime||null;
  if(!idT && idTemporada){
    const t=(await api.get(`temporada?id_temporada=eq.${idTemporada}&select=id_time&limit=1`))?.[0];
    idT=t?.id_time||null;
  }
  if(!idT) return null;
  const temporadas=await api.get(`temporada?id_time=eq.${idT}&select=id_temporada`);
  const ids=(temporadas||[]).map(t=>t.id_temporada).filter(Boolean);
  if(!ids.length) return null;
  const rows=await api.get(`partida?id_temporada=in.(${ids.join(",")})&data=gte.${dataDia}T00:00:00&data=lte.${dataDia}T23:59:59&or=(cancelada.eq.N,cancelada.is.null)&select=id_partida,data,cancelada,id_temporada`);
  const excluir=new Set((excluirIds||[]).filter(Boolean).map(String));
  return (rows||[]).find(r=>r.cancelada!=="S" && !excluir.has(String(r.id_partida))) || null;
}
function mensagemPartidaMesmaData(ocupante, idTemporadaAtual, tr){
  const traduz = tr || traduzirSalvo;
  const outra=ocupante && idTemporadaAtual && String(ocupante.id_temporada)!==String(idTemporadaAtual);
  return traduz("jogos.mesma_data", { outra: outra ? traduz("jogos.mesma_data_outra") : "" });
}

// ── Tratamento de DATA/HORA — "hora da parede" (convenção única) ──
// A hora digitada (ex.: 14:00) é a hora exibida em TODO lugar: lista, ficha,
// imagem e link público. Não é um instante com fuso; é texto de relógio.
// Gravação: montarDataHoraUTC monta "YYYY-MM-DDTHH:MM:00.000Z".
// Leitura: NUNCA passar o valor do banco direto para `new Date(...)`.
//   O banco pode devolver sem fuso ("2026-12-20T14:00:00", coluna timestamp)
//   ou com Z/offset ("...T14:00:00+00:00", timestamptz). Sem fuso, o JS
//   interpreta como hora LOCAL do navegador e formatar em UTC somava +3h
//   no Brasil (bug P0-4: admin 17:00, link público 14:00). Por isso a
//   leitura extrai os componentes literais da string (ano/mês/dia/hora/
//   minuto) e ignora o sufixo de fuso: nos dois formatos, os componentes
//   são exatamente a hora da parede gravada. Dado antigo gravado como
//   instante convertido (14h digitado -> 17:00Z) não tem como ser
//   distinguido de um 17h digitado; ele continua exibindo o que está
//   gravado, sem deslocamento novo.
function partesParede(ts) {
  const m = String(ts || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return { ano:+m[1], mes:+m[2], dia:+m[3], hora:+(m[4]||0), minuto:+(m[5]||0), temHora: m[4] !== undefined };
}
// Date "de mentira" em UTC com os componentes da parede — só para formatar
// (toLocale* com timeZone:"UTC") e comparar; nunca é instante real.
function dataParede(ts) {
  const p = partesParede(ts);
  return p ? new Date(Date.UTC(p.ano, p.mes-1, p.dia, p.hora, p.minuto)) : null;
}
// "Agora" na parede de São Paulo, no mesmo relógio de dataParede (comparações).
function agoraParede() {
  try {
    const partes = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(new Date());
    const v = {}; partes.forEach(x => { v[x.type] = x.value; });
    return new Date(Date.UTC(+v.year, +v.month-1, +v.day, (+v.hour)%24, +v.minute));
  } catch(e) { return new Date(); }
}
// Monta o timestamp para salvar: data (YYYY-MM-DD) + hora (HH:MM) -> ISO com Z
function montarDataHoraUTC(dataYMD, horaHM) {
  if (!dataYMD) return null;
  const h = (horaHM && /^\d{1,2}:\d{2}$/.test(horaHM)) ? horaHM : "00:00";
  const [hh, mm] = h.split(":");
  return `${dataYMD}T${hh.padStart(2,"0")}:${mm}:00.000Z`;
}
// Lê a hora (HH:MM) literal, sem conversão de fuso
function horaDeTS(ts) {
  const p = partesParede(ts);
  return p ? `${String(p.hora).padStart(2,"0")}:${String(p.minuto).padStart(2,"0")}` : "";
}
// Lê a data (YYYY-MM-DD) literal, sem conversão de fuso
function dataDeTS(ts) {
  return ts ? String(ts).slice(0,10) : "";
}
function fmtDataParede(ts, opcoes) {
  const d = dataParede(ts);
  return d ? d.toLocaleDateString(localeNerd(), { ...(opcoes||{}), timeZone:"UTC" }) : "—";
}
function fmtHoraParede(ts) {
  const d = dataParede(ts);
  return d ? d.toLocaleTimeString(localeNerd(), { hour:"2-digit", minute:"2-digit", timeZone:"UTC" }) : "—";
}
// Funções auxiliares compartilhadas
function fmtDataP(ts) { return fmtDataParede(ts); }
function fmtHoraP(ts) { return fmtHoraParede(ts); }
function resultadoP(p) {
  if (p.cancelada === "S") return { label:traduzirSalvo("jogos.res_cancelado"), cor:C.dim };
  if (p.gols_marcados === null) return { label:traduzirSalvo("jogos.res_aguardando"), cor:C.gold };
  if (p.gols_marcados > p.gols_sofridos) return { label:traduzirSalvo("jogos.res_vitoria"), cor:C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label:traduzirSalvo("jogos.res_derrota"), cor:C.loss };
  return { label:traduzirSalvo("jogos.res_empate"), cor:C.draw };
}
function BadgeP({ label, cor }) {
  return <span style={{ background:cor+"22", color:cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:11, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}




// ══════════════════════════════════════════════════════════════
// VISÃO DO APP PÚBLICO — espelhada no admin
// ══════════════════════════════════════════════════════════════

function fmtDataA(ts) { return fmtDataParede(ts); }
// valida link de localização: aceita vazio, ou texto que CONTENHA uma URL
function extrairURL(v) {
  if (!v) return null;
  const t = String(v).trim();
  if (!t) return null;
  // procura uma URL http(s) dentro do texto
  const m = t.match(/https?:\/\/[^\s]+/i);
  if (m) return m[0];
  // sem protocolo: procura algo tipo dominio.xx/...
  const m2 = t.match(/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?/i);
  if (m2) return `https://${m2[0]}`;
  return null;
}
function linkLocalValido(v) {
  if (!v || !String(v).trim()) return true; // vazio é permitido (campo opcional)
  return extrairURL(v) !== null;
}
// normaliza o link para salvar: extrai a URL e garante o https://
function normalizarLink(v) {
  return extrairURL(v); // retorna a URL pronta, ou null se não achar
}
function fmtHoraA(ts) { return fmtHoraParede(ts); }
function resultadoA(p) {
  if (p.cancelada === "S") return { label:traduzirSalvo("jogos.res_cancelado"), cor:C.dim };
  if (p.gols_marcados === null) return { label:traduzirSalvo("jogos.res_aguardando"), cor:C.gold };
  if (p.gols_marcados > p.gols_sofridos) return { label:traduzirSalvo("jogos.res_vitoria"), cor:C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label:traduzirSalvo("jogos.res_derrota"), cor:C.loss };
  return { label:traduzirSalvo("jogos.res_empate"), cor:C.draw };
}
function BadgeA({ label, cor }) {
  return <span style={{ background:cor+"22", color:cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:11, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}

function VisaoGeral({ temporada }) {
  const { t } = useIdioma();
  const { data: partidas, loading } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=*,adversario(nome),campo:id_campo(nome)&order=data.asc`),
    [temporada.id_temporada]
  );
  const { data: topGols }   = useQuery(() => sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=*&gols_marcados=gt.0&order=gols_marcados.desc&limit=5`), [temporada.id_temporada]);
  const { data: topAssist } = useQuery(() => sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=*&assistencias=gt.0&order=assistencias.desc&limit=5`), [temporada.id_temporada]);
  const { data: turmaJogsVG } = useQuery(() => sb(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=*`).catch(()=>[]), [temporada.id_temporada]);
  const { data: encontrosVG } = useQuery(() => sb(`encontro?id_temporada=eq.${temporada.id_temporada}&select=id_encontro,data,campo:id_campo(nome)&order=data.asc`).catch(()=>[]), [temporada.id_temporada]);
  const { data: jogosVG } = useQuery(() => sb(`encontro_jogo?select=id_encontro_jogo,placar_a,placar_b,encontro!inner(id_temporada)&encontro.id_temporada=eq.${temporada.id_temporada}`).catch(()=>[]), [temporada.id_temporada]);

  if (loading) return <Spinner />;
  const ehTurmaVG = (encontrosVG||[]).length>0;
  const topGolsEfetivo = ehTurmaVG ? [...(turmaJogsVG||[])].filter(j=>(j.gols||0)>0).sort((a,b)=>b.gols-a.gols).slice(0,5).map(j=>({jogador:j.apelido||j.nome,camisa:j.camisa||"",posicao:t((j.presencas||0)!==1?"publico.presenca_plur":"publico.presenca_sing",{n:j.presencas||0}),gols_marcados:j.gols})) : topGols;
  const topAssistEfetivo = ehTurmaVG ? [...(turmaJogsVG||[])].filter(j=>(j.assistencias||0)>0).sort((a,b)=>b.assistencias-a.assistencias).slice(0,5).map(j=>({jogador:j.apelido||j.nome,camisa:j.camisa||"",posicao:t((j.presencas||0)!==1?"publico.presenca_plur":"publico.presenca_sing",{n:j.presencas||0}),assistencias:j.assistencias})) : topAssist;

  const jogadas = (partidas||[]).filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
  const v  = jogadas.filter(p => p.gols_marcados > p.gols_sofridos).length;
  const e  = jogadas.filter(p => p.gols_marcados === p.gols_sofridos).length;
  const d  = jogadas.filter(p => p.gols_marcados < p.gols_sofridos).length;
  const gm = jogadas.reduce((a,p) => a + (p.gols_marcados||0), 0);
  const gs = jogadas.reduce((a,p) => a + (p.gols_sofridos||0), 0);
  const pts = v*3+e;
  const pct = jogadas.length > 0 ? Math.round((pts/(jogadas.length*3))*100) : 0;
  const ultima  = [...jogadas].reverse()[0];
  const proxima = (partidas||[]).find(p => p.cancelada !== "S" && p.gols_marcados === null);
  const _hojeVG = hojeLocalYMD();
  const _encsVG = [...(encontrosVG||[])].sort((a,b)=>String(a.data).localeCompare(String(b.data)));
  const ultimoEncVG  = [..._encsVG].reverse().find(e => String(e.data).slice(0,10) <= _hojeVG);
  const proximoEncVG = _encsVG.find(e => String(e.data).slice(0,10) > _hojeVG);
  const maxGols   = topGols?.[0]?.gols_marcados || 1;
  const maxAssist = topAssist?.[0]?.assistencias || 1;

  const StatCard = ({ label, value, cor }) => (
    <Card style={{ textAlign:"center", padding:"18px 10px" }}>
      <div style={{ fontSize:36, fontWeight:800, color:cor||C.gold, lineHeight:1 }}>{value}</div>
      <div style={{ fontSize:11, color:C.dim, marginTop:6, textTransform:"uppercase", letterSpacing:"0.1em" }}>{label}</div>
    </Card>
  );

  const RankList = ({ items, valKey, cor }) => {
    const max = items?.[0]?.[valKey] || 1;
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {(items||[]).filter(j=>(j[valKey]||0)>0).map((j,i,arr) => (
          <div key={i} style={{ display:"flex", alignItems:"center", gap:10 }}>
            <span style={{ fontSize:13, color:cor, fontWeight:800, width:18, textAlign:"center" }}>{1+arr.filter(x=>(x[valKey]||0)>(j[valKey]||0)).length}</span>
            <div style={{ width:34, height:34, borderRadius:"50%", background:C.surf2, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:cor, fontSize:13 }}>{j.camisa||"?"}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontWeight:700, fontSize:13 }}>{j.jogador}</div>
              <div style={{ fontSize:11, color:C.dim }}>{nomePosicaoExibicao(t, j.posicao)}</div>
            </div>
            <span style={{ fontSize:22, fontWeight:800, color:cor }}>{j[valKey]}</span>
            <div style={{ width:60, height:5, background:C.surf2, borderRadius:3, overflow:"hidden" }}>
              <div style={{ width:`${(j[valKey]/max)*100}%`, height:"100%", background:cor, borderRadius:3 }}/>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const uniformes = [
    { url: temporada?.uniforme_1_url, label:t("publico.uniforme_n",{n:1}) },
    { url: temporada?.uniforme_2_url, label:t("publico.uniforme_n",{n:2}) },
    { url: temporada?.uniforme_3_url, label:t("publico.uniforme_n",{n:3}) },
  ].filter(u => u.url);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      {(temporada?.escudo_url || uniformes.length > 0) && (
        <Card style={{ padding:"16px 20px" }}>
          <div style={{ display:"flex", alignItems:"center", gap:20, flexWrap:"wrap" }}>
            {temporada?.escudo_url && (
              <img src={temporada.escudo_url} alt={t("publico.escudo")}
                style={{ width:88, height:88, borderRadius:"50%", objectFit:"cover", border:`3px solid ${C.gold}` }}/>
            )}
            {uniformes.length > 0 && (
              <div style={{ display:"flex", gap:16, flexWrap:"wrap" }}>
                {uniformes.map(u => (
                  <div key={u.label} style={{ textAlign:"center" }}>
                    <img src={u.url} alt={u.label}
                      style={{ width:72, height:72, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.border}`, display:"block", marginBottom:4 }}/>
                    <div style={{ fontSize:10, color:C.dim }}>{u.label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}
      <style>{`.stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}@media(max-width:480px){.stat-grid{grid-template-columns:repeat(2,1fr)}}`}</style>
      {ehTurmaVG ? (<>
      <div className="stat-grid">
        <StatCard label={t("publico.encontros")} value={(encontrosVG||[]).length}/>
        <StatCard label={t("publico.jogos_rodizio")} value={(jogosVG||[]).length}/>
        <StatCard label={t("publico.gols")} value={(turmaJogsVG||[]).reduce((a,j)=>a+(j.gols||0),0)}/>
        <StatCard label={t("publico.presencas")} value={(turmaJogsVG||[]).reduce((a,j)=>a+(j.presencas||0),0)}/>
      </div>
      </>) : (<>
      <div className="stat-grid">
        <StatCard label={t("publico.jogos")} value={jogadas.length}/>
        <StatCard label={t("publico.vitorias")} value={v} cor={C.win}/>
        <StatCard label={t("publico.empates")} value={e} cor={C.draw}/>
        <StatCard label={t("publico.derrotas")} value={d} cor={C.loss}/>
      </div>
      <div className="stat-grid">
        <StatCard label={t("publico.pontos")} value={pts} cor={C.gold}/>
        <StatCard label={t("publico.gols_pro")} value={gm}/>
        <StatCard label={t("publico.gols_contra")} value={gs} cor={C.dim}/>
        <StatCard label={t("publico.aprov_curto")} value={`${pct}%`} cor={pct>=60?C.win:pct>=40?C.draw:C.loss}/>
      </div>
      </>)}

      <style>{`.duo-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:480px){.duo-grid{grid-template-columns:1fr}}`}</style>
      <div className="duo-grid">
        <Card>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{ehTurmaVG ? t("inicio.ultimo_encontro") : t("publico.ultimo_jogo")}</div>
          {ehTurmaVG ? (ultimoEncVG ? (<>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{fmtDataA(ultimoEncVG.data)} · {fmtHoraA(ultimoEncVG.data)}</div>
            {ultimoEncVG.campo?.nome && <div style={{ fontSize:12, color:C.dim }}>🏟️ {ultimoEncVG.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("publico.turma_sem_encontros")}</div>) : ultima ? (<>
            <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>{fmtDataA(ultima.data)} · {ultima.em_casa==="S"?t("jogos.em_casa").replace("🏠 ",""):t("jogos.fora").replace("✈️ ","")}</div>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{ultima.adversario?.nome || t("publico.a_definir")}</div>
            <div style={{ display:"flex", alignItems:"center", gap:12 }}>
              <span style={{ fontSize:32, fontWeight:800, color:C.gold }}>{ultima.gols_marcados} × {ultima.gols_sofridos}</span>
              <BadgeA {...resultadoA(ultima)}/>
            </div>
            <div style={{ fontSize:12, color:C.dim, marginTop:6 }}>🏟️ {ultima.campo?.nome}</div>
          </>) : <div style={{color:C.dim}}>{t("publico.nenhum_jogo")}</div>}
        </Card>
        <Card>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{ehTurmaVG ? t("inicio.proximo_encontro") : t("publico.proximo_jogo")}</div>
          {ehTurmaVG ? (proximoEncVG ? (<>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{fmtDataA(proximoEncVG.data)} · {fmtHoraA(proximoEncVG.data)}</div>
            {proximoEncVG.campo?.nome && <div style={{ fontSize:12, color:C.dim }}>🏟️ {proximoEncVG.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("inicio.nenhum_encontro")}</div>) : proxima ? (<>
            <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>{fmtDataA(proxima.data)} · {fmtHoraA(proxima.data)} · {proxima.em_casa==="S"?t("jogos.em_casa").replace("🏠 ",""):t("jogos.fora").replace("✈️ ","")}</div>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{proxima.adversario?.nome||t("publico.a_definir")}</div>
            <div style={{ fontSize:12, color:C.dim }}>🏟️ {proxima.campo?.nome}</div>
            <div style={{ marginTop:12, padding:"8px 14px", background:C.gold+"22", border:`1px solid ${C.gold}55`, borderRadius:8, display:"inline-block" }}>
              <span style={{ color:C.gold, fontWeight:700, fontSize:13 }}>⏰ {t("jogos.res_aguardando")}</span>
            </div>
          </>) : <div style={{color:C.dim}}>{t("publico.sem_jogos_agendados")}</div>}
        </Card>
      </div>

      <div className="duo-grid">
        <Card><div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.artilheiros")}</div><RankList items={topGolsEfetivo} valKey="gols_marcados" cor={C.gold}/></Card>
        <Card><div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.assistencias")}</div><RankList items={topAssistEfetivo} valKey="assistencias" cor={C.win}/></Card>
      </div>
    </div>
  );
}

function FichaPartidaPublica({ partida, onVoltar }) {
  const { t: tr, t } = useIdioma();
  const { data: participacoes, loading: loadPart } = useQuery(
    () => sb(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=*,jogador(nome,apelido,camisa,foto_url),posicao(nome)&order=titular.desc,camisa.asc`),
    [partida.id_partida]
  );
  const { data: gols, loading: loadGols } = useQuery(
    () => sb(`gol?select=*,participacao!inner(id_jogador,jogador(nome,apelido,camisa))&participacao.id_partida=eq.${partida.id_partida}&participacao.id_jogador=gt.0&order=periodo.asc,minuto.asc`),
    [partida.id_partida]
  );

  const res = resultadoA(partida);
  const titulares = (participacoes||[]).filter(p => p.titular === "S");
  const reservas  = (participacoes||[]).filter(p => p.titular === "N");

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <button onClick={onVoltar} style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textAlign:"left", padding:0, display:"flex", alignItems:"center", gap:6 }}>
        {tr("jogos.voltar_calendario")}
      </button>

      {/* Cabeçalho da partida */}
      <Card style={{ padding:20 }}>
        <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>
          {fmtDataA(partida.data)} · {fmtHoraA(partida.data)} · {partida.em_casa==="S"?t("jogos.em_casa"):t("jogos.fora")}
        </div>
        <div style={{ fontSize:24, fontWeight:800, textTransform:"uppercase", marginBottom:12 }}>{partida.adversario?.nome || t("jogos.procurando_adversario")}</div>
        <div style={{ display:"flex", alignItems:"center", gap:16, marginBottom:8 }}>
          <span style={{ fontSize:42, fontWeight:800, color:C.gold }}>{partida.gols_marcados} × {partida.gols_sofridos}</span>
          <BadgeA {...res}/>
        </div>
        <div style={{ fontSize:12, color:C.dim }}>🏟️ {partida.campo?.nome}</div>
        {partida.observacoes && <div style={{ fontSize:12, color:C.dim, marginTop:6 }}>📝 {partida.observacoes}</div>}
      </Card>

      {/* Gols */}
      {(gols||[]).length > 0 && (
        <Card>
          <div style={{fontSize:11,color:C.gold,textTransform:"uppercase",fontWeight:700,marginBottom:14,borderLeft:"3px solid "+C.gold,paddingLeft:10}}>⚽ {t("publico.gols")}</div>
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {(gols||[]).map((g,i) => {
              const j = g.participacao?.jogador;
              const nome = j?.apelido || j?.nome || "—";
              return (
                <div key={i} style={{ display:"flex", alignItems:"center", gap:12, padding:"8px 0", borderBottom:i<gols.length-1?`1px solid ${C.border}`:"none" }}>
                  <span style={{ fontSize:20 }}>⚽</span>
                  <div style={{ flex:1 }}>
                    <span style={{ fontWeight:700, color:C.gold }}>{nome}</span>
                    {g.gol_contra==="S" && <span style={{ marginLeft:6, fontSize:11, color:C.loss }}>(GC)</span>}
                    {g.penalti==="S" && <span style={{ marginLeft:6, fontSize:11, color:C.draw }}>(P)</span>}
                  </div>
                  <span style={{ fontSize:13, color:C.dim }}>{g.periodo}° · {g.minuto}'</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Gols — modo simplificado: totais por jogador (a tabela gol fica vazia nesse modo) */}
      {(gols||[]).length === 0 && (participacoes||[]).some(p => Number(p.gols)>0 || Number(p.assistencias)>0) && (
        <Card>
          <div style={{fontSize:11,color:C.gold,textTransform:"uppercase",fontWeight:700,marginBottom:14,borderLeft:"3px solid "+C.gold,paddingLeft:10}}>⚽ {t("publico.gols")}</div>
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {(participacoes||[]).filter(p => Number(p.gols)>0 || Number(p.assistencias)>0).map((p,i,arr) => {
              const nome = p.jogador?.apelido || p.jogador?.nome || "—";
              return (
                <div key={p.id_participacao} style={{ display:"flex", alignItems:"center", gap:12, padding:"8px 0", borderBottom:i<arr.length-1?`1px solid ${C.border}`:"none" }}>
                  <span style={{ fontSize:20 }}>⚽</span>
                  <div style={{ flex:1 }}><span style={{ fontWeight:700, color:C.gold }}>{nome}</span></div>
                  <span style={{ fontSize:13, color:C.dim }}>
                    {Number(p.gols)>0 ? t(Number(p.gols)>1?"publico.gol_plur":"publico.gol_sing",{n:p.gols}) : ""}
                    {Number(p.gols)>0 && Number(p.assistencias)>0 ? " · " : ""}
                    {Number(p.assistencias)>0 ? t("publico.assist_n",{n:p.assistencias}) : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
      {/* Escalação */}
      {titulares.length > 0 && (
        <Card>
          <div style={{fontSize:11,color:C.gold,textTransform:"uppercase",fontWeight:700,marginBottom:14,borderLeft:"3px solid "+C.gold,paddingLeft:10}}>{t("publico.escalacao")}</div>
          <div style={{ marginBottom:16 }}>
            <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:8 }}>
              {t("publico.titulares")} ({titulares.length})
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))", gap:8 }}>
              {titulares.map(p => (
                <div key={p.id_participacao} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 10px", background:C.surf2, borderRadius:8 }}>
                  {p.jogador?.foto_url
                    ? <img src={p.jogador.foto_url} alt={p.jogador.nome} style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", flexShrink:0 }}/>
                    : <div style={{ width:32, height:32, borderRadius:"50%", background:C.border, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:C.gold, fontSize:12, flexShrink:0 }}>{p.camisa}</div>
                  }
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:12, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.jogador?.apelido||p.jogador?.nome}</div>
                    <div style={{ fontSize:10, color:C.dim }}>{nomePosicaoExibicao(tr, p.posicao?.nome)}</div>
                  </div>
                  {p.capitao==="S" && <span title={t("publico.capitao")} style={{ fontSize:14, marginLeft:"auto" }}>©</span>}
                </div>
              ))}
            </div>
          </div>
          {reservas.length > 0 && (
            <div>
              <div style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.dim}`, paddingLeft:8 }}>
                {t("publico.reservas")} ({reservas.length})
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))", gap:8 }}>
                {reservas.map(p => (
                  <div key={p.id_participacao} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 10px", background:C.surf2, borderRadius:8, opacity:0.7 }}>
                    <div style={{ width:28, height:28, borderRadius:"50%", background:C.border, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:C.dim, fontSize:11, flexShrink:0 }}>{p.camisa}</div>
                    <div style={{ minWidth:0 }}>
                      <div style={{ fontWeight:700, fontSize:12, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.jogador?.apelido||p.jogador?.nome}</div>
                      <div style={{ fontSize:10, color:C.dim }}>{nomePosicaoExibicao(tr, p.posicao?.nome)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}


function Calendario({ temporada }) {
  const { t } = useIdioma();
  const [filtro, setFiltro] = useState("pendentes");
  const [partidaSel, setPartidaSel] = useState(null);
  const { data: partidas, loading } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=*,adversario(nome),campo:id_campo(nome)&order=data.asc`),
    [temporada.id_temporada]
  );
  if (loading) return <Spinner />;

  if (partidaSel) return <FichaPartidaPublica partida={partidaSel} onVoltar={() => setPartidaSel(null)}/>;

  const all = partidas||[];
  const jogados   = all.filter(p => p.cancelada!=="S" && p.gols_marcados!==null);
  const pendentes = all.filter(p => p.cancelada!=="S" && p.gols_marcados===null);
  const lista = filtro==="jogados"?jogados:filtro==="pendentes"?pendentes:filtro==="casa"?all.filter(p=>p.em_casa==="S"):filtro==="fora"?all.filter(p=>p.em_casa==="N"):all;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[["todos",t("jogos.filtro_todos",{n:all.length})],["jogados",t("jogos.filtro_jogados",{n:jogados.length})],["pendentes",t("jogos.filtro_pendentes",{n:pendentes.length})],["casa",t("jogos.em_casa").replace("🏠 ","")],["fora",t("jogos.fora").replace("✈️ ","")]].map(([v,l]) => (
          <button key={v} onClick={()=>setFiltro(v)} style={{ background:filtro===v?C.gold:C.surf2, color:filtro===v?"#0B3D2E":C.dim, border:"none", padding:"6px 14px", borderRadius:8, fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>{l}</button>
        ))}
      </div>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ overflowX:"auto" }}>
          <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[t("publico.data"),t("publico.hora"),t("publico.adversario"),t("publico.local"),t("publico.campo"),t("publico.placar"),t("publico.resultado")].map(h => <th key={h} style={{ padding:"12px 14px", textAlign:"left", fontSize:11, textTransform:"uppercase", letterSpacing:"0.08em", color:C.dim, fontWeight:700, whiteSpace:"nowrap" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {lista.map((p,i) => {
                const res = resultadoA(p);
                const procurando = !p.id_adversario && p.cancelada !== "S";
                const bgBase = procurando ? "rgba(232,160,32,0.12)" : (i%2===0?C.surface:C.bg);
                return (
                  <tr key={p.id_partida}
                    onClick={() => { if (p.gols_marcados !== null && p.cancelada !== "S") setPartidaSel(p); }}
                    style={{ background:bgBase, cursor: p.gols_marcados !== null && p.cancelada !== "S" ? "pointer" : "default", borderLeft: procurando ? `3px solid ${C.gold}` : "3px solid transparent" }}
                    onMouseEnter={e=>{ e.currentTarget.style.background=C.surf2; }}
                    onMouseLeave={e=>e.currentTarget.style.background=bgBase}>
                    <td data-label={t("publico.data")} style={{ padding:"12px 14px", fontWeight:600, whiteSpace:"nowrap" }}>{fmtDataA(p.data)}</td>
                    <td data-label={t("publico.hora")} style={{ padding:"12px 14px", color:C.dim }}>{fmtHoraA(p.data)}</td>
                    <td className="td-titulo" style={{ padding:"12px 14px", fontWeight:700, color: procurando ? C.gold : C.cream }}>{procurando ? t("jogos.procurando_adversario") : (p.adversario?.nome||t("publico.a_definir"))}</td>
                    <td data-label={t("publico.local")} style={{ padding:"12px 14px" }}>
                      <span style={{ padding:"2px 8px", borderRadius:4, fontSize:12, fontWeight:700, background:p.em_casa==="S"?C.gold+"22":C.surf2, color:p.em_casa==="S"?C.gold:C.dim }}>
                        {p.em_casa==="S"?t("jogos.casa_curto"):t("jogos.fora")}
                      </span>
                    </td>
                    <td data-label={t("publico.campo")} style={{ padding:"12px 14px", color:C.dim, fontSize:12, maxWidth:160, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.campo?.nome}</td>
                    <td data-label={t("publico.placar")} style={{ padding:"12px 14px", fontWeight:800, fontSize:16, whiteSpace:"nowrap", color:p.gols_marcados!==null?C.cream:C.dim }}>
                      {p.cancelada==="S"?"—":p.gols_marcados!==null?`${p.gols_marcados} × ${p.gols_sofridos}`:"— × —"}
                    </td>
                    <td data-label={t("publico.resultado")} style={{ padding:"12px 14px" }}><BadgeA {...res}/></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding:"10px 16px", borderTop:`1px solid ${C.border}`, fontSize:12, color:C.dim }}>{t(lista.length!==1?"publico.partidas_exibidas_plur":"publico.partidas_exibidas_sing",{n:lista.length})}</div>
      </Card>
    </div>
  );
}

function Elenco({ time, temporada }) {
  const { t: tr, t } = useIdioma();
  const { data: jogadores, loading } = useQuery(
    () => sb(`jogador?id_jogador=gt.0&id_time=eq.${time.id_time}&select=*,posicao(nome,ordem)&order=camisa.asc`),
    [time.id_time]
  );
  if (loading) return <Spinner />;
  const ativos = (jogadores||[]).filter(j => !j.data_fim);
  const grupos = [...new Set(ativos.map(j => nomePosicaoLimpo(j.posicao?.nome)).filter(Boolean))]
    .sort((a, b) => {
      const ordemA = ativos.find(j => nomePosicaoLimpo(j.posicao?.nome) === a)?.posicao?.ordem ?? 999;
      const ordemB = ativos.find(j => nomePosicaoLimpo(j.posicao?.nome) === b)?.posicao?.ordem ?? 999;
      return ordemA - ordemB;
    });
  const uniformes = [
    { url: temporada?.uniforme_1_url, label:t("publico.uniforme_n",{n:1}) },
    { url: temporada?.uniforme_2_url, label:t("publico.uniforme_n",{n:2}) },
    { url: temporada?.uniforme_3_url, label:t("publico.uniforme_n",{n:3}) },
  ].filter(u => u.url);
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      {/* Comissão da temporada */}
      {(temporada?.tecnico || temporada?.presidente) && (
        <Card>
          <div style={{ display:"flex", gap:24, flexWrap:"wrap" }}>
            {temporada.tecnico && (
              <div>
                <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:2 }}>{t("publico.tecnico")}</div>
                <div style={{ fontWeight:700, color:C.cream }}>{temporada.tecnico}</div>
              </div>
            )}
            {temporada.presidente && (
              <div>
                <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:2 }}>{t("publico.presidente")}</div>
                <div style={{ fontWeight:700, color:C.cream }}>{temporada.presidente}</div>
              </div>
            )}
          </div>
        </Card>
      )}
      {/* Uniformes da temporada */}
      {uniformes.length > 0 && (
        <Card>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", fontWeight:700, marginBottom:12 }}>{t("publico.uniformes")}</div>
          <div style={{ display:"flex", gap:20, flexWrap:"wrap" }}>
            {uniformes.map(u => (
              <div key={u.label} style={{ textAlign:"center" }}>
                <img src={u.url} alt={u.label}
                  style={{ width:130, height:130, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.border}`, display:"block", marginBottom:6 }}/>
                <div style={{ fontSize:11, color:C.dim }}>{u.label}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card style={{ padding:"14px 20px", display:"inline-flex", gap:20 }}>
        <div style={{ textAlign:"center" }}>
          <div style={{ fontSize:28, fontWeight:800, color:C.gold }}>{ativos.length}</div>
          <div style={{ fontSize:11, color:C.dim, textTransform:"uppercase" }}>{t("publico.jogadores_ativos")}</div>
        </div>
      </Card>
      {grupos.map(grupo => {
        const jogs = ativos.filter(j => nomePosicaoLimpo(j.posicao?.nome) === grupo)
          .sort((a, b) => {
            const na = Number(a.camisa), nb = Number(b.camisa);
            if (!isNaN(na) && !isNaN(nb)) return na - nb;
            return String(a.camisa||"").localeCompare(String(b.camisa||""));
          });
        return (
          <div key={grupo}>
            <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{nomePosicaoExibicao(tr, grupo)}</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(190px,1fr))", gap:10 }}>
              {jogs.map(j => (
                <div key={j.id_jogador} style={{ background:C.surface, borderRadius:12, padding:"14px 16px", display:"flex", alignItems:"center", gap:14, border:`1px solid ${C.border}` }}>
                  {j.foto_url
                    ? <img src={j.foto_url} alt={j.nome} style={{ width:44, height:44, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }}/>
                    : <div style={{ width:44, height:44, borderRadius:"50%", background:C.surf2, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:C.gold, fontSize:18, flexShrink:0 }}>{j.camisa}</div>
                  }
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:14, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{j.apelido||j.nome}</div>
                    {j.apelido && <div style={{ fontSize:11, color:C.dim, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{j.nome}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Estatisticas({ time, temporada }) {
  const { t } = useIdioma();
  const [sortKey, setSortKey] = useState("gols_marcados");
  const [asc, setAsc] = useState(false);
  const { data: stats, loading } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=*`) : sb(`vw_estatisticas_jogadores?id_time=eq.${time.id_time}&select=*`),
    [temporada?.id_temporada, time.id_time]
  );
  // Craque do Ano: coroações na temporada (junta o nome do jogador)
  const { data: craquesAno } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_craque_ano?id_temporada=eq.${temporada.id_temporada}&select=id_jogador,titulos,jogador:id_jogador(nome,apelido,camisa,foto_url)&order=titulos.desc`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  const { data: turmaJogs } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=*`).catch(()=>[]) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  if (loading) return <Spinner />;
  const _mapaStats={}; (stats||[]).forEach(j=>{_mapaStats[j.id_jogador]={...j};});
  (turmaJogs||[]).forEach(j=>{ const atual=_mapaStats[j.id_jogador]||{id_jogador:j.id_jogador,jogador:j.apelido||j.nome,camisa:j.camisa||"",posicao:"",total_partidas:0,partidas_titular:0,partidas_reserva:0,partidas_capitao:0,gols_marcados:0,assistencias:0,gols_contra:0,cartoes_amarelos:0,cartoes_vermelhos:0};
    atual.total_partidas=(atual.total_partidas||0)+(j.presencas||0);
    atual.gols_marcados=(atual.gols_marcados||0)+(j.gols||0);
    atual.assistencias=(atual.assistencias||0)+(j.assistencias||0);
    atual.gols_contra=(atual.gols_contra||0)+(j.gols_contra||0);
    atual.cartoes_amarelos=(atual.cartoes_amarelos||0)+(j.cartoes_amarelos||j.cartao_amarelo||0);
    atual.cartoes_vermelhos=(atual.cartoes_vermelhos||0)+(j.cartoes_vermelhos||j.cartao_vermelho||0);
    _mapaStats[j.id_jogador]=atual; });
  const sorted = Object.values(_mapaStats).sort((a,b) => {
    const va=a[sortKey]??0; const vb=b[sortKey]??0;
    return asc?va-vb:vb-va;
  });
  const COLS = [
    { key:"camisa",           label:"#",       align:"center" },
    { key:"jogador",          label:t("publico.jogador"), align:"left", style:{fontWeight:700} },
    { key:"posicao",          label:t("publico.posicao"), align:"left", style:{color:C.dim,fontSize:13} },
    { key:"total_partidas",   label:t("publico.stats_pj"),      align:"center" },
    { key:"partidas_titular", label:t("publico.stats_tit"),     align:"center" },
    { key:"partidas_reserva", label:t("publico.stats_res"),     align:"center", style:{color:C.dim} },
    { key:"partidas_capitao", label:t("publico.stats_cap"),     align:"center", style:{color:C.gold} },
    { key:"gols_marcados",    label:t("publico.gols"),    align:"center", style:{color:C.gold,fontWeight:800} },
    { key:"gols_1tempo",      label:t("publico.stats_1t"),     align:"center", style:{color:C.dim} },
    { key:"gols_2tempo",      label:t("publico.stats_2t"),     align:"center", style:{color:C.dim} },
    { key:"gols_penalti",     label:t("publico.stats_pen"),     align:"center" },
    { key:"assistencias",     label:t("publico.assist_curto"), align:"center", style:{color:C.win,fontWeight:700} },
    { key:"gols_contra",      label:t("publico.stats_gc"),      align:"center", style:{color:C.loss} },
    { key:"cartoes_amarelos", label:"🟨",      align:"center" },
    { key:"cartoes_vermelhos",label:"🟥",      align:"center", style:{color:C.loss} },
  ];
  return (
    <Card style={{ padding:0, overflow:"hidden" }}>
      {(craquesAno||[]).length > 0 && (
        <div style={{ padding:"20px 24px", borderBottom:`1px solid ${C.border}` }}>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.craque_ano")}</div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:12 }}>
            {(craquesAno||[]).slice(0,5).map((c, i) => (
              <div key={c.id_jogador} style={{ display:"flex", alignItems:"center", gap:10, background:C.surf2, borderRadius:10, padding:"10px 14px", border:`1px solid ${i===0?C.gold:C.border}` }}>
                <span style={{ fontSize:16, fontWeight:800, color:i===0?C.gold:C.dim, minWidth:22, textAlign:"center" }}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":(i+1)}</span>
                {c.jogador?.foto_url
                  ? <img src={c.jogador.foto_url} alt="" style={{ width:36, height:36, borderRadius:"50%", objectFit:"cover" }} />
                  : <span style={{ width:36, height:36, borderRadius:"50%", background:"#245038", display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, fontSize:13 }}>{((c.jogador?.apelido||c.jogador?.nome||"?").slice(0,2)).toUpperCase()}</span>}
                <div>
                  <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>{c.jogador?.apelido || c.jogador?.nome || "—"}</div>
                  <div style={{ fontSize:12, color:C.gold, fontWeight:700 }}>{c.titulos} {c.titulos===1?"título":"títulos"}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{ padding:"20px 24px 12px", borderBottom:`1px solid ${C.border}` }}>
        <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.estatisticas_jogadores")}</div>
      </div>
      <div style={{ overflowX:"auto" }}>
        <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {COLS.map(c => (
              <th key={c.key} scope="col" tabIndex={0} aria-sort={sortKey===c.key?(asc?"ascending":"descending"):undefined} title={c.key==="cartoes_amarelos"?t("jogos.col_amarelo_title"):c.key==="cartoes_vermelhos"?t("jogos.col_vermelho_title"):undefined} onClick={()=>{if(sortKey===c.key)setAsc(!asc);else{setSortKey(c.key);setAsc(false);}}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();if(sortKey===c.key)setAsc(!asc);else{setSortKey(c.key);setAsc(false);}}}}
                style={{ padding:"12px 14px", textAlign:c.align||"left", fontSize:11, textTransform:"uppercase", letterSpacing:"0.08em", color:sortKey===c.key?C.gold:C.dim, fontWeight:700, cursor:"pointer", userSelect:"none", whiteSpace:"nowrap" }}>
                {c.label} {sortKey===c.key?(asc?"↑":"↓"):""}
              </th>
            ))}
          </tr></thead>
          <tbody>
            {sorted.map((j,i) => (
              <tr key={i} style={{ background:i%2===0?C.surface:C.bg }}
                onMouseEnter={e=>e.currentTarget.style.background=C.surf2}
                onMouseLeave={e=>e.currentTarget.style.background=i%2===0?C.surface:C.bg}>
                {COLS.map(c => <td key={c.key} data-label={c.label} className={c.key==="jogador"?"td-titulo":undefined} style={{ padding:"12px 14px", textAlign:c.align||"left", ...(c.style||{}) }}>{c.key==="posicao" ? (nomePosicaoExibicao(t, j[c.key]) || "—") : (j[c.key]??"—")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding:"12px 24px", borderTop:`1px solid ${C.border}`, fontSize:12, color:C.dim }}>
        {t("publico.legenda_stats")}</div>
    </Card>
  );
}

function Gols({ temporada }) {
  const { t } = useIdioma();
  const [filtroPartida, setFiltroPartida] = useState("todos");
  const { data: gols, loading } = useQuery(() => sb(`vw_gols_partida?id_temporada=eq.${temporada.id_temporada}&select=*&order=data_partida.asc,periodo.asc,minuto.asc`), [temporada.id_temporada]);
  const { data: partidas } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,data,adversario(nome)&or=(cancelada.eq.N,cancelada.is.null)&gols_marcados=not.is.null&order=data.asc`),
    [temporada.id_temporada]
  );
  if (loading) return <Spinner />;
  const idsValidas = new Set((partidas||[]).map(x=>x.id_partida));
  const golsValidos = (gols||[]).filter(g=>idsValidas.has(g.id_partida)); // cancelada fora
  const lista = filtroPartida==="todos"?golsValidos:golsValidos.filter(g=>g.id_partida===Number(filtroPartida));
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
        <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("publico.filtrar")}</span>
        <select value={filtroPartida} onChange={e=>setFiltroPartida(e.target.value)} style={{ background:C.surf2, color:C.cream, border:`1px solid ${C.border}`, borderRadius:8, padding:"6px 14px", fontFamily:"inherit", fontSize:13 }}>
          <option value="todos">{t("publico.todos_jogos",{n:golsValidos.length})}</option>
          {(partidas||[]).map(p => {
            const qtd = golsValidos.filter(g=>g.id_partida===p.id_partida).length;
            return <option key={p.id_partida} value={p.id_partida}>{fmtDataA(p.data)} — {p.adversario?.nome || t("publico.a_definir")} ({t(qtd!==1?"publico.gol_plur":"publico.gol_sing",{n:qtd})})</option>;
          })}
        </select>
      </div>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ overflowX:"auto" }}>
          <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[t("publico.data"),t("publico.adversario"),t("publico.jogador"),t("publico.periodo"),t("publico.minuto"),t("publico.penalti"),t("publico.gol_contra"),t("publico.assistente")].map(h => <th key={h} style={{ padding:"12px 14px", textAlign:"left", fontSize:11, textTransform:"uppercase", letterSpacing:"0.08em", color:C.dim, fontWeight:700, whiteSpace:"nowrap" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {lista.map((g,i) => (
                <tr key={i} style={{ background:i%2===0?C.surface:C.bg }}
                  onMouseEnter={e=>e.currentTarget.style.background=C.surf2}
                  onMouseLeave={e=>e.currentTarget.style.background=i%2===0?C.surface:C.bg}>
                  <td data-label={t("publico.data")} style={{ padding:"12px 14px", color:C.dim, fontSize:13, whiteSpace:"nowrap" }}>{fmtDataA(g.data_partida)}</td>
                  <td data-label={t("publico.adversario")} style={{ padding:"12px 14px", fontWeight:700 }}>{g.adversario}</td>
                  <td className="td-titulo" style={{ padding:"12px 14px" }}>
                    <span style={{ color:C.gold, fontWeight:700 }}>⚽ {g.jogador}</span>
                    {g.gol_contra==="Sim" && <span style={{ marginLeft:6 }}><BadgeA label="GC" cor={C.loss}/></span>}
                    {g.penalti==="Sim" && <span style={{ marginLeft:6 }}><BadgeA label="P" cor={C.draw}/></span>}
                  </td>
                  <td data-label={t("publico.periodo")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.periodo}°</td>
                  <td data-label={t("publico.minuto")} style={{ padding:"12px 14px", textAlign:"center", fontWeight:700 }}>{g.minuto}'</td>
                  <td data-label={t("publico.penalti")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.penalti==="Sim"?<BadgeA label={t("comum.sim")} cor={C.draw}/>:<span style={{color:C.dim,fontSize:13}}>{t("comum.nao")}</span>}</td>
                  <td data-label={t("publico.gol_contra")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.gol_contra==="Sim"?<BadgeA label={t("comum.sim")} cor={C.loss}/>:<span style={{color:C.dim,fontSize:13}}>{t("comum.nao")}</span>}</td>
                  <td data-label={t("publico.assistente")} style={{ padding:"12px 14px", color:g.assistente?C.win:C.dim }}>{g.assistente?`🅰️ ${g.assistente}`:"—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding:"10px 16px", borderTop:`1px solid ${C.border}`, fontSize:12, color:C.dim }}>{t(lista.length!==1?"publico.gols_exibidos_plur":"publico.gols_exibidos_sing",{n:lista.length})}</div>
      </Card>
    </div>
  );
}


function VisaoAppPublico({ time, temporadas, onNavegar }) {
  const { t: tr } = useIdioma();
  const [aba, setAba] = useState(0);
  const [temporadaSel, setTemporadaSel] = useState(null);
  const [manual, setManual] = useState(null); // {idTime,idTemporada} escolhido à mão
  useEffect(() => {
    const lista = temporadas || [];
    if (!lista.length) { if (temporadaSel) setTemporadaSel(null); return; }
    const escolhida = manual && manual.idTime === time?.id_time
      ? lista.find(tp => tp.id_temporada === manual.idTemporada) : null;
    // Sem escolha manual deste time: sempre a ATUAL (reavalia quando a lista
    // muda — ex.: temporada nova criada — e ao trocar de time).
    setTemporadaSel(escolhida || temporadaPadrao(lista));
    // eslint-disable-next-line
  }, [temporadas, manual, time?.id_time]);

  const TABS_P = [
    { chave:"publico.tab_visao", icon:"📊" },
    { chave:"publico.tab_calendario",  icon:"📅" },
    { chave:"publico.tab_elenco",      icon:"👕" },
    { chave:"publico.tab_estatisticas",icon:"📈" },
    { chave:"publico.tab_gols",        icon:"⚽" },
  ];

  // sem nenhuma temporada cadastrada: a Visão App não tem o que mostrar.
  // (temporadas === undefined = ainda carregando; array vazio = realmente não tem)
  if (Array.isArray(temporadas) && temporadas.length === 0) {
    return (
      <EstadoVazio icone="📅" titulo={tr("publico.nenhuma_temporada")}
        texto={tr("publico.visao_sem_temporada")}
        acaoLabel={onNavegar ? tr("publico.criar_temporada") : null} onAcao={onNavegar ? () => onNavegar("temporadas") : null}/>
    );
  }

  if (!temporadaSel) return <Spinner/>;

  const screens = [
    <VisaoGeral    key="vg"   temporada={temporadaSel}/>,
    <Calendario    key="cal"  temporada={temporadaSel}/>,
    <Elenco        key="el"   time={time} temporada={temporadaSel}/>,
    <Estatisticas  key="st"   time={time} temporada={temporadaSel}/>,
    <Gols          key="gols" temporada={temporadaSel}/>,
  ];

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <Card style={{ padding:"16px 20px", background:C.surf2, border:`1px solid ${C.gold}44` }}>
        {/* Cabeçalho */}
        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
          <span style={{ fontSize:18 }}>👁️</span>
          <div>
            <div style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase" }}>{tr("publico.visao_app_publico")}</div>
            <div style={{ fontSize:11, color:C.dim }}>{tr("publico.como_publico_ve",{nome:time?.nome||""})}</div>
          </div>
        </div>

        {/* Seletor de temporada — sempre visível */}
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:6 }}>{tr("comum.temporada")}</div>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            {(temporadas||[]).map(tp => (
              <button key={tp.id_temporada}
                onClick={() => { setManual({ idTime: time?.id_time, idTemporada: tp.id_temporada }); setTemporadaSel(tp); }}
                style={{ background: temporadaSel?.id_temporada === tp.id_temporada ? C.gold : C.surface,
                  color: temporadaSel?.id_temporada === tp.id_temporada ? "#0B3D2E" : C.cream,
                  border:`1px solid ${temporadaSel?.id_temporada === tp.id_temporada ? C.gold : C.border}`,
                  borderRadius:8, padding:"6px 14px", fontFamily:"inherit", fontWeight:700,
                  fontSize:12, cursor:"pointer", textTransform:"uppercase",
                  display:"flex", alignItems:"center", gap:6 }}>
                {tp.publico !== false ? "🌐" : "🔒"} {tp.nome}
              </button>
            ))}
            {!(temporadas||[]).length && <span style={{ color:C.dim, fontSize:12 }}>{tr("publico.nenhuma_temporada")}</span>}
          </div>
        </div>

        {/* Abas */}
        <div style={{ display:"flex", gap:6, flexWrap:"wrap", borderTop:`1px solid ${C.border}`, paddingTop:12 }}>
          {TABS_P.map((tab,i) => (
            <button key={tab.chave} onClick={() => setAba(i)}
              style={{ background: aba===i ? C.gold : "transparent", color: aba===i ? "#0B3D2E" : C.dim,
                border:`1px solid ${aba===i ? C.gold : C.border}`, borderRadius:8, padding:"6px 14px",
                fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase",
                display:"flex", alignItems:"center", gap:5 }}>
              {tab.icon} {tr(tab.chave)}
            </button>
          ))}
        </div>
      </Card>
      {screens[aba]}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// MÓDULO IMPORTAÇÃO / EXPORTAÇÃO
// ══════════════════════════════════════════════════════════════

// Carrega TODAS as cidades da base nacional (paginando o limite de 1000 do PostgREST).
// Usado nas planilhas (aba de referência) e na validação de importação por nome+UF.
async function carregarTodasCidades() {
  const todas = [];
  let offset = 0;
  const pag = 1000;
  // Limite de segurança: ~6 páginas cobrem os 5570 municípios do Brasil.
  for (let i = 0; i < 8; i++) {
    const lote = await api.get(`cidade?select=id_cidade,nome,estado&order=estado.asc,nome.asc&limit=${pag}&offset=${offset}`);
    if (!lote || lote.length === 0) break;
    todas.push(...lote);
    if (lote.length < pag) break;
    offset += pag;
  }
  return todas;
}

// v1.52: biblioteca de planilha (XLSX) sob demanda — antes o script da CDN
// bloqueava o carregamento de TODAS as páginas, mesmo sem importar/exportar.
let _xlsxPromise = null;
function carregarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!_xlsxPromise) {
    _xlsxPromise = new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
      el.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error("xlsx")));
      el.onerror = () => { _xlsxPromise = null; reject(new Error("xlsx")); };
      document.head.appendChild(el);
    });
  }
  return _xlsxPromise;
}

async function exportarExcel(dados, colunas, nomeArquivo, instrucoes, abaReferencia) {
  let XLSX;
  try { XLSX = await carregarXLSX(); } catch { alert(traduzirSalvo("comum.recarregue_funcao")); return; }
  const wb = XLSX.utils.book_new();
  const header = colunas.map(c => c.label);
  const rows = dados.map(row => colunas.map(c => {
    const val = row[c.key];
    if (val === null || val === undefined) return "";
    if (c.format) return c.format(val);
    return val;
  }));
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  ws["!cols"] = colunas.map(c => ({ wch: c.width || 20 }));
  XLSX.utils.book_append_sheet(wb, ws, traduzirSalvo("comum.aba_dados"));
  if (instrucoes) {
    const wsInst = XLSX.utils.aoa_to_sheet([
      [traduzirSalvo("comum.instrucoes_titulo")], [""],
      ...instrucoes.map(i => [i]), [""], [traduzirSalvo("comum.colunas_titulo")],
      ...colunas.map(c => [`${c.label}: ${c.descricao||""}`]),
    ]);
    wsInst["!cols"] = [{ wch: 80 }];
    XLSX.utils.book_append_sheet(wb, wsInst, traduzirSalvo("comum.aba_instrucoes"));
  }
  // Aba de referência opcional (ex: lista de cidades válidas com UF, para consulta)
  if (abaReferencia && abaReferencia.dados && abaReferencia.dados.length) {
    const wsRef = XLSX.utils.aoa_to_sheet([abaReferencia.colunas, ...abaReferencia.dados]);
    wsRef["!cols"] = (abaReferencia.larguras || abaReferencia.colunas.map(()=>25)).map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, wsRef, abaReferencia.nome || traduzirSalvo("comum.aba_referencia"));
  }
  XLSX.writeFile(wb, `${nomeArquivo}.xlsx`);
}

async function lerExcel(file) {
  let XLSX;
  try { XLSX = await carregarXLSX(); } catch { throw new Error(traduzirSalvo("comum.excel_indisponivel")); }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array", cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: "", raw: false });
        const uteis = (rows||[]).filter(r=>Object.values(r).some(v=>String(v||"").trim()!==""));
        if(!uteis.length) { reject(new Error(traduzirSalvo("comum.arquivo_vazio"))); return; }
        const cabecalhos = Object.keys(uteis[0]||{});
        if(!cabecalhos.some(c=>["nome","descricao","data"].includes(String(c).trim().toLowerCase()))) { reject(new Error(traduzirSalvo("comum.formato_nao_reconhecido", { cols: cabecalhos.join(", ")||"—" }))); return; }
        uteis.forEach(r=>{ if(r.id!==undefined&&r.id!==""){ ["id_jogador","id_adversario","id_campo","id_temporada","id_partida","id_time_interno","id_evento"].forEach(k=>{ if(r[k]===undefined||r[k]==="") r[k]=r.id; }); } });
        resolve(uteis);
      } catch (err) { reject(err?.message?.includes("importado")||err?.message?.includes("imported")||err?.message?.includes("importó")?err:new Error(traduzirSalvo("comum.arquivo_vazio"))); }
    };
    reader.onerror = () => reject(new Error(traduzirSalvo("comum.erro_ler_arquivo")));
    reader.readAsArrayBuffer(file);
  });
}

function BotoesImportExport({ onExportar, onImportar, loadingImport }) {
  const { t } = useIdioma();
  const inputRef = React.useRef();
  return (
    <div style={{ display:"flex", gap:8 }}>
      <button onClick={onExportar} style={{ background:"#174D36", border:"1px solid #1F5C3E", borderRadius:8, padding:"7px 14px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>
        📥 {t("comum.exportar")} / {t("comum.modelo")}
      </button>
      <button onClick={() => inputRef.current?.click()} disabled={loadingImport} style={{ background:"#174D36", border:"1px solid #1F5C3E", borderRadius:8, padding:"7px 14px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:loadingImport?"not-allowed":"pointer", textTransform:"uppercase" }}>
        📤 {loadingImport?t("comum.validando"):t("comum.importar")}
      </button>
      <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={e => { if(e.target.files[0]) onImportar(e.target.files[0]); e.target.value=""; }} style={{ display:"none" }}/>
      <span style={{ fontSize:11, color:"#8FAF9A", alignSelf:"center" }}>{t("comum.importar_dica")}</span>
    </div>
  );
}

// Importação parcial sem duplicar: cada linha é independente; as que
// gravam saem da lista (e ganham o id criado), as que falham ficam para
// corrigir e confirmar de novo sem recriar as que já entraram.
async function processarImportacao(dados, processarLinha) {
  const restantes = []; const erros = []; let ok = 0;
  for (let i = 0; i < (dados||[]).length; i++) {
    const row = dados[i];
    try { await processarLinha(row); ok++; }
    catch (e) { restantes.push(row); erros.push({ linha: row._linha || i + 2, mensagem: e.message }); }
  }
  return { ok, restantes, erros };
}
function resultadoParcialImportacao(resultado, res) {
  return { ...resultado, _parcial: true, _dados: res.restantes, erros: res.erros, validos: res.restantes.length,
    resumo: { upd: res.restantes.filter(r => r.id_partida || r.id_jogador || r.id_adversario || r.id_campo || r.id || r.id_posicao || r.id_temporada).length,
              new: res.restantes.filter(r => !(r.id_partida || r.id_jogador || r.id_adversario || r.id_campo || r.id || r.id_posicao || r.id_temporada)).length } };
}

function ModalImportacao({ resultado, onClose, onConfirmar, salvando }) {
  const { t } = useIdioma();
  if (!resultado) return null;
  const { erros, validos, mensagem, resumo } = resultado;
  const temErros = (erros && erros.length > 0) || !validos;
  return (
    <div style={{ position:"fixed", inset:0, background:"#00000088", display:"flex", alignItems:"center", justifyContent:"center", zIndex:600, padding:24 }}>
      <div style={{ background:"#103D2A", borderRadius:12, border:"1px solid #1F5C3E", width:"100%", maxWidth:600, maxHeight:"80vh", display:"flex", flexDirection:"column" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"16px 20px", borderBottom:"1px solid #1F5C3E" }}>
          <span style={{ fontWeight:700, fontSize:16, textTransform:"uppercase", color:temErros?"#E53935":"#4CAF50" }}>
            {temErros?t("comum.nada_importar"):`✅ ${t("comum.pronto_importar")}`}
          </span>
          <button onClick={onClose} aria-label={t("comum.fechar")} style={{ background:"none", border:"none", color:"#8FAF9A", fontSize:20, cursor:"pointer" }}>✕</button>
        </div>
        <div style={{ padding:20, overflowY:"auto", display:"flex", flexDirection:"column", gap:16 }}>
          {temErros ? (
            <>
              <div style={{ background:"#E5393522", border:"1px solid #E5393555", borderRadius:8, padding:"12px 16px" }}>
                <div style={{ color:"#E53935", fontWeight:700, marginBottom:4 }}>⚠️ {t(erros.length!==1?"comum.import_erro_plur":"comum.import_erro_sing", { n: erros.length })}</div>
                <div style={{ fontSize:12, color:"#8FAF9A" }}>{t("comum.corrija_planilha")}</div>
              </div>
              {resultado._parcial && validos > 0 && (
                <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
                  <button onClick={onClose} style={{ background:"#174D36", border:"1px solid #1F5C3E", borderRadius:8, padding:"9px 18px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>{t("comum.cancelar")}</button>
                  <button onClick={onConfirmar} disabled={salvando} style={{ background:"#E8A020", border:"none", borderRadius:8, padding:"9px 18px", color:"#0B3D2E", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:salvando?"not-allowed":"pointer", textTransform:"uppercase" }}>
                    {salvando?t("comum.importando"):t("link.tentar_novo")}
                  </button>
                </div>
              )}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {erros.map((e,i) => (
                  <div key={i} style={{ background:"#174D36", borderRadius:6, padding:"8px 12px", fontSize:13 }}>
                    <span style={{ color:"#E8A020", fontWeight:700 }}>{t("comum.linha_n", { n: e.linha })}</span>{" "}
                    <span style={{ color:"#F0E8D0" }}>{e.mensagem}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ background:"#4CAF5022", border:"1px solid #4CAF5055", borderRadius:8, padding:"12px 16px" }}>
                <div style={{ color:"#4CAF50", fontWeight:700, marginBottom:4 }}>✅ {t(validos!==1?"comum.import_validado_plur":"comum.import_validado_sing", { n: validos })}</div>
                <div style={{ fontSize:12, color:"#8FAF9A" }}>{resumo ? t("comum.resumo_upd_new", resumo) : mensagem}</div>
              </div>
              <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
                <button onClick={onClose} style={{ background:"#174D36", border:"1px solid #1F5C3E", borderRadius:8, padding:"9px 18px", color:"#F0E8D0", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>{t("comum.cancelar")}</button>
                <button onClick={onConfirmar} disabled={salvando} style={{ background:"#E8A020", border:"none", borderRadius:8, padding:"9px 18px", color:"#0B3D2E", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:salvando?"not-allowed":"pointer", textTransform:"uppercase" }}>
                  {salvando?t("comum.importando"):t("comum.confirmar")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════

// ── Ordenação — função utilitária pura (sem hooks) ───────────
// Calcula a idade (anos completos) a partir da data de nascimento até hoje.
function calcularIdade(dataNasc) {
  if (!dataNasc) return null;
  const nasc = new Date(String(dataNasc).slice(0,10) + "T00:00:00");
  if (isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade >= 0 && idade < 130 ? idade : null;
}

function sortData(dados, sortKey, asc) {
  if (!sortKey) return [...(dados||[])];
  return [...(dados||[])].sort((a, b) => {
    function getVal(obj, key) {
      if (!key) return "";
      const parts = key.split(".");
      let v = obj;
      for (const p of parts) v = v?.[p];
      return v ?? "";
    }
    const rawA = getVal(a, sortKey);
    const rawB = getVal(b, sortKey);
    // Comparação numérica quando ambos são números (ex: camisa, ordem)
    const numA = Number(rawA), numB = Number(rawB);
    const ambosNum = rawA !== "" && rawB !== "" && !isNaN(numA) && !isNaN(numB);
    if (ambosNum) {
      if (numA < numB) return asc ? -1 : 1;
      if (numA > numB) return asc ? 1 : -1;
      return 0;
    }
    // Vazios sempre por último
    if (rawA === "" && rawB !== "") return 1;
    if (rawA !== "" && rawB === "") return -1;
    const va = String(rawA).toLowerCase();
    const vb = String(rawB).toLowerCase();
    if (va < vb) return asc ? -1 : 1;
    if (va > vb) return asc ? 1 : -1;
    return 0;
  });
}

function ThSortable({ colKey, sortKey, asc, onSort, children }) {
  const ativo = sortKey === colKey;
  return (
    <th onClick={() => colKey && onSort(colKey)}
      style={{ padding:"10px 14px", textAlign:"left", fontSize:11,
        color: ativo ? C.gold : C.dim, textTransform:"uppercase",
        fontWeight:700, whiteSpace:"nowrap",
        cursor: colKey ? "pointer" : "default",
        userSelect:"none" }}>
      {children}{colKey ? (ativo ? (asc ? " ↑" : " ↓") : " ↕") : ""}
    </th>
  );
}




// ── Atoms ─────────────────────────────────────────────────────
const f = (tag, base) => ({ children, style: s = {}, ...p }) =>
  { const T = tag; return <T style={{ ...base, ...s }} {...p}>{children}</T>; };

function Card({ children, style: s = {}, className }) {
  return <div className={className} style={{ background: C.surface, borderRadius: 12, border: `1px solid ${C.border}`, ...s }}>{children}</div>;
}
// Estado vazio reutilizável: ícone + título + texto orientativo + ação opcional
function EstadoVazio({ icone, titulo, texto, acaoLabel, onAcao }) {
  return (
    <Card style={{ padding:"40px 24px", textAlign:"center" }}>
      <div style={{ fontSize:48, marginBottom:12 }}>{icone}</div>
      <div style={{ fontSize:17, fontWeight:700, color:C.cream, marginBottom:6 }}>{titulo}</div>
      <div style={{ fontSize:14, color:C.dim, marginBottom: acaoLabel?20:0, maxWidth:400, marginLeft:"auto", marginRight:"auto", lineHeight:1.5 }}>{texto}</div>
      {acaoLabel && onAcao && <Btn onClick={onAcao}>{acaoLabel}</Btn>}
    </Card>
  );
}
function Btn({ children, variant = "primary", onClick, disabled, style: s = {}, type = "button" }) {
  const bg = disabled ? C.surf2 : variant === "primary" ? C.gold : variant === "danger" ? C.lossBg : C.surf2;
  const color = disabled ? C.dim : variant === "primary" ? "#0B3D2E" : variant === "danger" ? "#FFFFFF" : C.cream;
  return (
    <button type={type} onClick={onClick} disabled={disabled} style={{ background: bg, color, border: "none", borderRadius: 8, padding: "9px 18px", fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: disabled ? "not-allowed" : "pointer", textTransform: "uppercase", letterSpacing: "0.06em", transition: "opacity 0.15s", ...s }}>
      {children}
    </button>
  );
}
function Input({ label, error, style: s = {}, ...p }) {
  const { t: trInput, idioma: idiomaInput } = useIdioma();
  const id = React.useId();
  const errId = `${id}-err`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, ...s }}>
      {label && <label htmlFor={id} style={{ fontSize: 11, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{label}</label>}
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined}
        {...(p.type === "date" ? { lang: localeAtual(idiomaInput), title: p.title || trInput("comum.mostrar_seletor_datas"), "aria-label": p["aria-label"] || (label ? `${label} (${trInput("comum.data_dia_mes_ano")})` : trInput("comum.data_dia_mes_ano")) }
          : p.type === "time" ? { lang: localeAtual(idiomaInput), title: p.title || trInput("comum.mostrar_seletor_horas"), "aria-label": p["aria-label"] || (label ? `${label} (${trInput("comum.hora_minuto")})` : trInput("comum.hora_minuto")) } : {})}
        {...p} style={{ background: C.surf2, border: `1px solid ${error ? C.loss : C.border}`, borderRadius: 8, padding: "9px 12px", color: C.cream, fontFamily: "inherit", fontSize: 14, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
      {error && <span id={errId} role="alert" style={{ color: C.loss, fontSize: 12 }}>{error}</span>}
    </div>
  );
}
function Select({ label, children, error, style: s = {}, ...p }) {
  const id = React.useId();
  const errId = `${id}-err`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0, ...s }}>
      {label && <label htmlFor={id} style={{ fontSize: 11, color: C.dim, textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700 }}>{label}</label>}
      <select id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined}
        {...p} style={{ background: C.surf2, border: `1px solid ${error ? C.loss : C.border}`, borderRadius: 8, padding: "9px 12px", color: C.cream, fontFamily: "inherit", fontSize: 14, width: "100%", minWidth: 0, boxSizing: "border-box" }}>
        {children}
      </select>
      {error && <span id={errId} role="alert" style={{ color: C.loss, fontSize: 12 }}>{error}</span>}
    </div>
  );
}
function Spinner() {
  const { t } = useIdioma();
  return (
    <div role="status" aria-label={t("geral.carregando")} style={{ display: "flex", justifyContent: "center", alignItems: "center", padding: 60 }}>
      <div style={{ width: 36, height: 36, border: `3px solid ${C.border}`, borderTop: `3px solid ${C.gold}`, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
function Toast({ msg, type, onClose }) {
  const { t } = useIdioma();
  if (!msg) return null;
  const cor = type === "error" ? C.loss : C.win;
  return (
    <div role={type === "error" ? "alert" : "status"} aria-live={type === "error" ? "assertive" : "polite"}
      style={{ position: "fixed", bottom: 24, right: 16, left: 16, margin: "0 0 0 auto", maxWidth: 480, width: "fit-content",
        background: C.surf2, border: `1px solid ${cor}`, borderRadius: 10, padding: "12px 16px", color: cor,
        fontWeight: 700, fontSize: 14, zIndex: 9999, boxShadow: "0 4px 20px #00000088",
        display: "flex", alignItems: "center", gap: 12 }}>
      <span>{type === "error" ? "❌" : "✅"} {msg}</span>
      {onClose && (
        <button onClick={onClose} aria-label={t("comum.fechar_aviso")}
          style={{ background: "none", border: "none", color: C.dim, fontSize: 16, cursor: "pointer", padding: 4, lineHeight: 1, flexShrink: 0 }}>
          ✕
        </button>
      )}
    </div>
  );
}
// pilha de modais abertos — garante que o Escape feche só o modal de cima (ex: confirmação dentro de outro modal)
const _modalStack = [];
function Modal({ title, children, onClose, size = "md" }) {
  const { t } = useIdioma();
  const ref = React.useRef(null);
  const titleId = React.useId();
  const larguras = { sm: 420, md: 560, lg: 760 };

  React.useEffect(() => {
    const meuId = {};
    _modalStack.push(meuId);
    const anterior = document.activeElement;
    const overflowOriginal = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // trava o scroll do fundo (importante no iOS)
    ref.current?.focus();
    const onKey = (e) => { if (e.key === "Escape" && _modalStack[_modalStack.length - 1] === meuId) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => {
      const i = _modalStack.indexOf(meuId);
      if (i >= 0) _modalStack.splice(i, 1);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflowOriginal;
      anterior?.focus?.(); // devolve o foco a quem abriu
    };
  }, []);

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="ndc-modal-overlay"
      style={{ position: "fixed", inset: 0, background: "#00000088", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 500, padding: 24 }}>
      <style>{`
        @media(max-width:768px){
          .ndc-modal-card{ max-width:92vw !important; width:100% !important; max-height:90dvh !important; }
          .ndc-modal-overlay{ padding:12px !important; }
          .ndc-modal-fechar{min-width:44px; min-height:44px;}
        }
      `}</style>
      <Card className="ndc-modal-card" style={{ width: "100%", maxWidth: larguras[size] || 560, maxHeight: "90vh", overflowY: "auto" }}>
        <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} style={{ outline: "none" }} className="ndc-modal-card-inner">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${C.border}` }}>
            <span id={titleId} style={{ fontWeight: 700, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.06em" }}>{title}</span>
            <button className="ndc-modal-fechar" onClick={onClose} aria-label={t("comum.fechar")} style={{ background: "none", border: "none", color: C.dim, fontSize: 20, cursor: "pointer", lineHeight: 1, padding: 8, margin: -8 }}>✕</button>
          </div>
          <div style={{ padding: 20 }}>{children}</div>
        </div>
      </Card>
    </div>
  );
}

function useToast() {
  const [toast, setToast] = useState(null);
  const timerRef = React.useRef(null);
  const close = () => { if (timerRef.current) clearTimeout(timerRef.current); setToast(null); };
  const show = (msg, type = "success") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ msg, type });
    // Erros ficam mais tempo; mensagens longas ganham tempo proporcional à leitura.
    const base = type === "error" ? 7000 : 4000;
    const leitura = String(msg || "").length * 60;
    const dur = Math.min(base + leitura, type === "error" ? 16000 : 9000);
    timerRef.current = setTimeout(() => setToast(null), dur);
  };
  return { toast, show, close };
}

// ── Confirmação estilizada: substitui o window.confirm() nativo ──
// Uso: const { confirmar, dialogo } = useConfirm();  →  renderize {dialogo} no JSX
//      if (!(await confirmar("Remover?", { perigoso:true, textoOk:"Remover" }))) return;
function useConfirm() {
  const { t } = useIdioma();
  const [estado, setEstado] = useState(null); // { msg, resolve, titulo?, perigoso?, textoOk? }
  const confirmar = (msg, opts = {}) => new Promise((resolve) => setEstado({ msg, resolve, ...opts }));
  const responder = (ok) => { const e = estado; setEstado(null); e?.resolve(ok); };

  const dialogo = estado ? (
    <Modal title={estado.titulo || t("comum.confirmar")} onClose={() => responder(false)} size="sm">
      <div style={{ fontSize: 14, color: C.cream, whiteSpace: "pre-line", marginBottom: 20, lineHeight: 1.5 }}>
        {estado.msg}
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="secondary" onClick={() => responder(false)}>{t("comum.cancelar")}</Btn>
        <Btn variant={estado.perigoso ? "danger" : "primary"} onClick={() => responder(true)}>
          {estado.textoOk || t("comum.confirmar")}
        </Btn>
      </div>
    </Modal>
  ) : null;
  return { confirmar, dialogo };
}

// ── Menu "⋯" para ações secundárias (evita fileiras com 8 botões) ──
function MenuAcoes({ acoes }) {
  const { t } = useIdioma();
  const [aberto, setAberto] = useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const itens = (acoes || []).filter(Boolean);
  if (!itens.length) return null;
  return (
    <div ref={ref} style={{ position: "relative", display: "inline-block" }}>
      <button onClick={() => setAberto(v => !v)} aria-label={t("comum.mais_acoes")} aria-expanded={aberto} aria-haspopup="menu"
        style={{ background: aberto ? C.surf2 : "none", border: `1px solid ${C.border}`, borderRadius: 8, color: C.cream,
          fontFamily: "inherit", fontSize: 16, fontWeight: 800, padding: "5px 12px", cursor: "pointer", lineHeight: 1 }}>
        ⋯
      </button>
      {aberto && (
        <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", background: C.surf2,
          border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: "0 8px 24px #00000088", zIndex: 200,
          minWidth: 190, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {itens.map((a, i) => (
            <button key={i} role="menuitem" onClick={() => { setAberto(false); a.onClick(); }}
              style={{ background: "none", border: "none", borderTop: i > 0 ? `1px solid ${C.border}55` : "none",
                color: a.perigoso ? C.loss : C.cream, fontFamily: "inherit", fontSize: 13, fontWeight: 700,
                padding: "11px 16px", cursor: "pointer", textAlign: "left", whiteSpace: "nowrap" }}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const _leiturasFalhadas = new Set();
function _avisarLeitura() { try { window.dispatchEvent(new CustomEvent("ndc-erro-leitura")); } catch(e) {} }
function useQuery(fetcher, deps = []) {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const _seq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++_seq.current;
    setLoading(true); setError(null);
    try {
      const r = await fetcher();
      if (_seq.current === seq) { setData(r); _leiturasFalhadas.delete(load); _avisarLeitura(); }
      return r;
    } catch (e) {
      if (_seq.current === seq) { setError(e.message); _leiturasFalhadas.add(load); _avisarLeitura(); }
      return null;
    } finally { if (_seq.current === seq) setLoading(false); }
  }, deps);
  useEffect(() => { setData(null); load(); }, [load]);
  useEffect(() => () => { _leiturasFalhadas.delete(load); }, [load]);
  return { data, loading, error, reload: load };
}
function ErroLeitura({ onRetry }) {
  const { t } = useIdioma();
  return (
    <div role="alert" style={{ background:"#E5393522", border:"1px solid #E5393555", borderRadius:12, padding:"18px 20px", display:"flex", flexDirection:"column", gap:12, alignItems:"flex-start" }}>
      <div style={{ color:"#FF8A80", fontWeight:700 }}>⚠️ {t("comum.erro_leitura")}</div>
      {onRetry && <Btn onClick={onRetry}>{t("link.tentar_novo")}</Btn>}
    </div>
  );
}
function AvisoErroLeitura() {
  const { t } = useIdioma();
  const [, setTick] = useState(0);
  useEffect(() => {
    const h = () => setTick(x => x + 1);
    window.addEventListener("ndc-erro-leitura", h);
    return () => window.removeEventListener("ndc-erro-leitura", h);
  }, []);
  if (_leiturasFalhadas.size === 0) return null;
  return (
    <div role="alert" style={{ position:"fixed", top:12, left:12, right:12, zIndex:10000, margin:"0 auto", maxWidth:720,
      background:"#3D1414", border:"1px solid #E53935", borderRadius:12, padding:"12px 16px",
      display:"flex", gap:12, alignItems:"center", justifyContent:"space-between", boxShadow:"0 8px 30px #00000088" }}>
      <span style={{ color:"#FFCDD2", fontSize:13, fontWeight:700 }}>⚠️ {t("comum.erro_leitura")}</span>
      <Btn onClick={() => { [..._leiturasFalhadas].forEach(fn => fn()); }} style={{ flexShrink:0 }}>{t("link.tentar_novo")}</Btn>
    </div>
  );
}

const _semAcento = (s) => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Nome comparável: sem acento/caixa/espaço repetido ("Futebol  de Campo" = "futebol de campo").
const nomeNormalizado = (s) => _semAcento(s).trim().replace(/\s+/g, " ");
// Tipos sem duplicar por nome normalizado (+ turma fechada é outro tipo).
// Entre duplicados, fica o que TEM posições (o órfão sem posições era o que
// aparecia primeiro no cadastro e deixava o time sem posição nenhuma);
// empate: mais posições, depois menor id. qtdPosicoes: {id_tipo_time: n}.
function tiposSemDuplicar(tipos, qtdPosicoes) {
  const porChave = new Map();
  (tipos||[]).forEach(tp => {
    const chave = nomeNormalizado(tp.descricao) + "|" + (tp.eh_turma_fechada ? "turma" : "normal");
    const atual = porChave.get(chave);
    const qtd = (qtdPosicoes||{})[tp.id_tipo_time] || 0;
    const qtdAtual = atual ? ((qtdPosicoes||{})[atual.id_tipo_time] || 0) : -1;
    if (!atual || qtd > qtdAtual || (qtd === qtdAtual && tp.id_tipo_time < atual.id_tipo_time)) porChave.set(chave, tp);
  });
  return [...porChave.values()].sort((a,b) => String(a.descricao).localeCompare(String(b.descricao), "pt-BR"));
}

// Posições: a mesclagem de duplicadas (SQL v1.42.1) inativa a duplicada e
// renomeia para "Goleiro (duplicada mesclada em #1)". Nenhuma lista de seleção
// pode mostrar isso: só posição ativa, nome limpo e uma por nome. Se o grupo
// só tiver mescladas (canônica sumiu/inativou), entra UMA representante com o
// nome limpo para a posição não desaparecer da tela até o SQL da v1.42.2
// reativar a canônica e migrar as referências.
const RE_POSICAO_MESCLADA = /\s*\(duplicad[ao] mesclad[ao] em #\d+\)\s*$/i;
function nomePosicaoLimpo(nome) {
  let n = String(nome || "").trim();
  while (RE_POSICAO_MESCLADA.test(n)) n = n.replace(RE_POSICAO_MESCLADA, "").trim();
  return n;
}
function posicaoMesclada(pos) { return RE_POSICAO_MESCLADA.test(String(pos?.nome || "")); }
// Nome padrão conhecido (banco em PT) -> chave; exibição traduzida, dado intacto.
const POSICAO_NOME_KEY = {
  "goleiro":"posicao.goleiro", "defesa":"posicao.defesa", "meio":"posicao.meio",
  "meio-campo":"posicao.meio_campo", "meio campo":"posicao.meio_campo", "ataque":"posicao.ataque",
  "lateral direito":"posicao.lateral_direito", "lateral esquerdo":"posicao.lateral_esquerdo",
  "zagueiro":"posicao.zagueiro", "volante":"posicao.volante", "meia":"posicao.meia",
  "meia central":"posicao.meia_central", "meia direito":"posicao.meia_direito",
  "meia esquerdo":"posicao.meia_esquerdo", "meia atacante":"posicao.meia_atacante",
  "ponta direita":"posicao.ponta_direita", "ponta esquerda":"posicao.ponta_esquerda",
  "centroavante":"posicao.centroavante", "atacante":"posicao.atacante",
  "fixo":"posicao.fixo", "ala":"posicao.ala", "ala direita":"posicao.ala_direita",
  "ala esquerda":"posicao.ala_esquerda", "pivo":"posicao.pivo",
};
function nomePosicaoExibicao(t, nome) {
  const limpo = nomePosicaoLimpo(nome);
  const chave = POSICAO_NOME_KEY[nomeNormalizado(limpo)];
  return chave ? t(chave) : limpo;
}
// Descrição do grupo (linha do gol/defensiva/meio/ofensiva) e sigla padrão
// conhecida (GOL, ZAG, VOL...) -> exibição traduzida, dado do banco intacto.
const POSICAO_DESCRICAO_KEY = {
  "linha do gol":"posicao.grupo_gol", "linha defensiva":"posicao.grupo_defensiva",
  "linha de meio":"posicao.grupo_meio", "linha do meio":"posicao.grupo_meio",
  "linha de meio-campo":"posicao.grupo_meio", "linha ofensiva":"posicao.grupo_ofensiva",
  "gol":"posicao.sigla_goleiro", "ld":"posicao.sigla_lateral_direito",
  "le":"posicao.sigla_lateral_esquerdo", "zag":"posicao.sigla_zagueiro",
  "vol":"posicao.sigla_volante", "mc":"posicao.sigla_meia_central",
  "md":"posicao.sigla_meia_direito", "me":"posicao.sigla_meia_esquerdo",
  "mei":"posicao.sigla_meia_atacante", "pd":"posicao.sigla_ponta_direita",
  "pe":"posicao.sigla_ponta_esquerda", "ca":"posicao.sigla_centroavante",
  "ata":"posicao.sigla_atacante", "fix":"posicao.sigla_fixo",
  "ala":"posicao.sigla_ala", "ald":"posicao.sigla_ala_direita",
  "ale":"posicao.sigla_ala_esquerda", "piv":"posicao.sigla_pivo",
  "def":"posicao.sigla_defesa", "ataque":"posicao.sigla_ataque",
};
function descricaoPosicaoExibicao(t, descricao) {
  const limpa = String(descricao || "").trim();
  const chave = POSICAO_DESCRICAO_KEY[nomeNormalizado(limpa)];
  return chave ? t(chave) : limpa;
}
// Tipo de movimento padrão conhecido (criado pelo sistema) -> exibição
// traduzida; nome customizado do time continua como está no banco.
const TIPO_MOV_NOME_KEY = {
  "mensalidade":"fin.tipo_mensalidade", "venda de cartoes":"fin.tipo_venda_cartoes",
  "doacao":"fin.tipo_doacao", "patrocinio":"fin.tipo_patrocinio", "rifa":"fin.tipo_rifa",
  "venda alimentos/bebidas":"fin.tipo_venda_alimentos_bebidas",
  "venda de alimentos/bebidas":"fin.tipo_venda_alimentos_bebidas",
  "venda alimentos e bebidas":"fin.tipo_venda_alimentos_bebidas",
  "venda de alimentos e bebidas":"fin.tipo_venda_alimentos_bebidas",
  "aluguel campo":"fin.tipo_aluguel_campo", "aluguel do campo":"fin.tipo_aluguel_campo",
  "aluguel de campo":"fin.tipo_aluguel_campo", "aluguel quadra":"fin.tipo_aluguel_campo",
  "aluguel onibus":"fin.tipo_aluguel_onibus", "aluguel de onibus":"fin.tipo_aluguel_onibus",
  "aluguel do onibus":"fin.tipo_aluguel_onibus",
  "gasolina/transporte":"fin.tipo_gasolina_transporte", "gasolina":"fin.tipo_gasolina_transporte",
  "transporte":"fin.tipo_gasolina_transporte", "gasolina e transporte":"fin.tipo_gasolina_transporte",
  "transporte/gasolina":"fin.tipo_gasolina_transporte", "combustivel":"fin.tipo_gasolina_transporte",
  "combustivel/transporte":"fin.tipo_gasolina_transporte", "transporte/combustivel":"fin.tipo_gasolina_transporte",
  "gasolina/combustivel":"fin.tipo_gasolina_transporte",
  "lavagem uniforme":"fin.tipo_lavagem_uniforme", "lavagem de uniforme":"fin.tipo_lavagem_uniforme",
  "lavagem dos uniformes":"fin.tipo_lavagem_uniforme", "lavagem coletes":"fin.tipo_lavagem_uniforme",
  "lavagem de coletes":"fin.tipo_lavagem_uniforme",
  "material esportivo":"fin.tipo_material_esportivo",
  "pagamento juiz":"fin.tipo_pagamento_juiz", "pagamento do juiz":"fin.tipo_pagamento_juiz",
  "pagamento de juiz":"fin.tipo_pagamento_juiz", "pagamento arbitro":"fin.tipo_pagamento_juiz",
  "pagamento do arbitro":"fin.tipo_pagamento_juiz", "arbitragem":"fin.tipo_pagamento_juiz",
  "premiacao":"fin.tipo_premiacao",
};
function nomeTipoMovExibicao(t, nome) {
  if (!nome) return nome;
  const chave = TIPO_MOV_NOME_KEY[nomeNormalizado(nome).replace(/\s*\/\s*/g, "/")];
  return chave ? t(chave) : nome;
}
// Nome do mês no idioma atual (longo ou curto), sem mudar a data.
function nomeMes(idioma, mes, formato) {
  try {
    const txt = new Intl.DateTimeFormat(localeAtual(idioma), { month: formato || "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(2024, mes - 1, 1)));
    return (txt.charAt(0).toUpperCase() + txt.slice(1)).replace(/\.$/, "");
  } catch (e) { return String(mes); }
}
function posicoesSelecionaveis(lista) {
  const todas = (lista || []).filter(pos => pos && nomePosicaoLimpo(pos.nome));
  const idsPai = new Set(todas.filter(pos => pos.id_posicao_pai).map(pos => pos.id_posicao_pai));
  const grupos = new Map();
  todas.forEach(pos => {
    const chave = nomeNormalizado(nomePosicaoLimpo(pos.nome));
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(pos);
  });
  const escolhidas = [];
  grupos.forEach(grupo => {
    const ordenado = [...grupo].sort((a, b) => {
      const nota = (x) => (!x.data_fim && !posicaoMesclada(x)) ? 0 : (!posicaoMesclada(x) ? 1 : 2);
      if (nota(a) !== nota(b)) return nota(a) - nota(b);
      const paiA = idsPai.has(a.id_posicao) ? 0 : 1, paiB = idsPai.has(b.id_posicao) ? 0 : 1;
      if (paiA !== paiB) return paiA - paiB;
      const ordA = a.ordem ?? 999, ordB = b.ordem ?? 999;
      if (ordA !== ordB) return ordA - ordB;
      return (a.id_posicao || 0) - (b.id_posicao || 0);
    });
    const esc = ordenado[0];
    // Inativa comum (sem mescla no grupo) não é selecionável.
    if (esc.data_fim && !grupo.some(posicaoMesclada)) return;
    escolhidas.push({ ...esc, nome: nomePosicaoLimpo(esc.nome) });
  });
  // Filha cujo pai era a duplicada mesclada passa a apontar para a representante.
  const porId = new Map(todas.map(pos => [pos.id_posicao, pos]));
  const repPorChave = new Map(escolhidas.map(pos => [nomeNormalizado(pos.nome), pos]));
  return escolhidas.map(pos => {
    if (!pos.id_posicao_pai || escolhidas.some(x => x.id_posicao === pos.id_posicao_pai)) return pos;
    const pai = porId.get(pos.id_posicao_pai);
    const rep = pai ? repPorChave.get(nomeNormalizado(nomePosicaoLimpo(pai.nome))) : null;
    return { ...pos, id_posicao_pai: rep && rep.id_posicao !== pos.id_posicao ? rep.id_posicao : null };
  }).sort((a, b) => ((a.ordem ?? 999) - (b.ordem ?? 999)) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}
// Tela de consulta: só ativas de verdade (mesclada/inativa nem como representante).
function posicoesSomenteAtivas(lista) { return posicoesSelecionaveis(lista).filter(pos => !pos.data_fim); }
// Erro do caixa em português claro, sem código/constraint crus para o gestor.
function erroCaixaAmigavel(e, t) {
  const m = String(e?.message || e || "");
  if (/23514|movimento_caixa_origem_check/.test(m)) return t("fin.erro_caixa_sql");
  if (/23503|foreign key/i.test(m)) return t("fin.erro_caixa_tipo");
  if (/row-level security|42501|permission denied/i.test(m)) return t("fin.erro_caixa_permissao");
  return t("fin.erro_caixa_generico");
}
function fmtData(ts) { return fmtDataParede(ts); }
function fmtHora(ts) { return fmtHoraParede(ts); }
function resultado(p) {
  if (p.cancelada === "S")      return { label: traduzirSalvo("jogos.res_cancelado"), cor: C.dim };
  if (p.gols_marcados === null || p.gols_marcados === undefined) return { label: traduzirSalvo("jogos.res_pendente"),  cor: C.dim };
  if (p.gols_marcados > p.gols_sofridos) return { label: traduzirSalvo("jogos.res_vitoria"), cor: C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label: traduzirSalvo("jogos.res_derrota"), cor: C.loss };
  return { label: traduzirSalvo("jogos.res_empate"), cor: C.draw };
}
function Badge({ label, cor }) {
  return <span style={{ background: cor+"22", color: cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:11, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}

// ── LOGIN ─────────────────────────────────────────────────────
// Bloco de avaliações no login do admin (mesmo conceito do público).
// Só aparece com 3+ aprovadas. Reutiliza o padrão de exibição.
function BlocoAvaliacoesLogin() {
  const { t, idioma } = useIdioma();
  const { data: avals } = useQuery(
    () => api.get(`avaliacao?status=eq.aprovado&select=id,nota,texto,publicar_identidade,nome_exibicao,nome_time,criado_em,time(nome,escudo_url)&order=criado_em.desc`),
    []
  );
  const [verTodas, setVerTodas] = useState(false);
  const lista = avals || [];
  if (lista.length < 3) return null;

  const mediaNum = lista.reduce((s, a) => s + a.nota, 0) / lista.length;
  const media = mediaNum.toLocaleString(localeAtual(idioma), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const mostrar = verTodas ? lista.slice(0, 30) : lista.slice(0, 3);
  const estrelas = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  function tempoRel(iso) {
    const d = new Date(iso), dias = Math.floor((new Date() - d) / 86400000);
    if (dias === 0) return t("aval.hoje");
    if (dias === 1) return t("aval.ha_1_dia");
    if (dias < 30) return t("aval.ha_dias", { n: dias });
    return d.toLocaleDateString(localeNerd(), { month: "short", year: "numeric" });
  }

  return (
    <div style={{ width:"100%", maxWidth:760, margin:"26px auto 0", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.border}`, borderRadius:16, padding:"28px 24px" }}>
      <div style={{ fontSize:21, fontWeight:800, color:C.cream, textAlign:"center", marginBottom:18 }}>{t("aval.titulo")} 💬</div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:16, marginBottom:22, paddingBottom:18, borderBottom:`1px solid ${C.border}` }}>
        <div style={{ fontSize:52, fontWeight:900, color:C.gold, lineHeight:1 }}>{media}</div>
        <div>
          <div style={{ fontSize:24, color:C.gold, letterSpacing:2 }}>{estrelas(Math.round(mediaNum))}</div>
          <div style={{ fontSize:13, color:C.dim, marginTop:3 }}>{lista.length} {t("aval.count")}</div>
        </div>
      </div>
      {mostrar.map(av => {
        const escudo = av.time?.escudo_url;
        return (
          <div key={av.id} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", marginBottom:12 }}>
            <div style={{ fontSize:16, color:C.gold, letterSpacing:1, marginBottom:9 }}>{estrelas(av.nota)}</div>
            <div style={{ fontSize:14, color:C.cream, lineHeight:1.55, marginBottom:12 }}>"{av.texto}"</div>
            <div style={{ display:"flex", alignItems:"center", gap:11 }}>
              {av.publicar_identidade && escudo
                ? <img src={escudo} alt="" style={{ width:40, height:40, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }} onError={e=>{e.currentTarget.style.display="none";}}/>
                : <div style={{ width:40, height:40, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:900, color:C.cream, flexShrink:0 }}>{av.publicar_identidade ? (av.nome_time?.[0]||"?").toUpperCase() : "?"}</div>}
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:800, color:C.cream }}>{av.publicar_identidade ? (av.nome_exibicao || t("aval.gestor")) : t("aval.gestor_amador")}</div>
                <div style={{ fontSize:13, color:C.dim }}>{av.publicar_identidade ? (av.nome_time || av.time?.nome || "") : t("aval.identidade_oculta")}</div>
              </div>
              <div style={{ fontSize:12, color:C.dim, whiteSpace:"nowrap" }}>{tempoRel(av.criado_em)}</div>
            </div>
          </div>
        );
      })}
      {lista.length > 3 && !verTodas && (
        <div style={{ textAlign:"center", marginTop:8 }}>
          <button onClick={() => setVerTodas(true)}
            style={{ background:"none", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:10, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 28px", cursor:"pointer" }}>
            {t("aval.ver_todas")} {lista.length} {t("aval.count")}
          </button>
        </div>
      )}
    </div>
  );
}

// Vitrine de captação — CÓPIA FIEL da seção do app público (mesmos 5 recursos
// com miniaturas clicáveis, lightbox, preço e botões). Usada na tela de login
// do admin, para quem cai no /admin sem ter visto o público.
function VitrineCaptacao() {
  const { t } = useIdioma();
  const [imgAmpliada, setImgAmpliada] = useState(null);
  return (
    <div style={{ width:"100%", maxWidth:820, margin:"32px auto 0" }}>
      <div style={{ marginBottom:24, background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.border}`, borderRadius:16, padding:"32px 28px", textAlign:"center" }}>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:10, lineHeight:1.3 }}>
          {t("home.hero.titulo")}
        </div>
        <div style={{ fontSize:14, color:C.dim, marginBottom:28, maxWidth:560, margin:"0 auto 28px", lineHeight:1.6 }}>
          {t("login.vitrine_desc")}
        </div>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(125px, 1fr))", gap:14, marginBottom:30, maxWidth:760, marginLeft:"auto", marginRight:"auto" }}>
          {[
            ["📅", t("home.hero.item1_tit"), t("home.hero.item1_desc"), "/recurso-estatisticas.webp"],
            ["📋", t("home.hero.item2_tit"), t("home.hero.item2_desc"), "/recurso-financeiro.webp"],
            ["💰", t("home.hero.item3_tit"), t("home.hero.item3_desc"), "/recurso-presenca.webp"],
            ["🎟️", t("home.hero.item4_tit"), t("home.hero.item4_desc"), "/recurso-whatsapp.webp"],
            ["🔒", t("home.hero.item5_tit"), t("home.hero.item5_desc"), "/recurso-privacidade.webp"],
          ].map(([ic, tit, desc, img]) => (
            <div key={tit} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"18px 16px", textAlign:"left", display:"flex", flexDirection:"column", height:"100%" }}>
              <div style={{ fontSize:26, marginBottom:8 }}>{ic}</div>
              <div style={{ fontSize:14, fontWeight:800, color:C.gold, marginBottom:6 }}>{tit}</div>
              <div style={{ fontSize:12, color:C.dim, lineHeight:1.5, marginBottom:12, flex:1 }}>{desc}</div>
              <div onClick={() => setImgAmpliada({ src: img, titulo: tit })}
                style={{ position:"relative", borderRadius:8, overflow:"hidden", cursor:"pointer", border:`1px solid ${C.border}`, aspectRatio:"16/10", background:C.surf2 }}>
                <img src={img} alt={tit} loading="lazy" decoding="async"
                  onError={e => { e.currentTarget.style.display="none"; e.currentTarget.nextSibling.style.display="flex"; }}
                  style={{ width:"100%", height:"100%", objectFit:"cover", display:"block" }}/>
                <div style={{ display:"none", width:"100%", height:"100%", alignItems:"center", justifyContent:"center", flexDirection:"column", gap:4, color:C.dim, fontSize:11, textAlign:"center", padding:8 }}>
                  <span style={{ fontSize:22, opacity:0.6 }}>{ic}</span>
                  <span>{t("home.hero.img_em_breve")}</span>
                </div>
                <div style={{ position:"absolute", bottom:6, right:6, background:"#000000aa", color:C.cream, fontSize:10, padding:"2px 7px", borderRadius:6 }}>{t("home.hero.ampliar")}</div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:5, marginBottom:8, flexWrap:"wrap" }}>
          <span style={{ fontSize:15, color:C.dim, marginRight:6 }}>{t("home.preco.pergunta")}</span>
          <span style={{ fontSize:30, fontWeight:900, color:C.cream }}>R$</span>
          <span style={{ fontSize:38, lineHeight:1 }} role="img" aria-label={t("login.zero")}>⚽</span>
          <span style={{ fontSize:30, fontWeight:900, color:C.cream }}>,00</span>
          <span style={{ fontSize:15, color:C.gold, fontWeight:800, marginLeft:6 }}>{t("home.preco.zero")}</span>
        </div>
        <div style={{ fontSize:12, color:C.dim, marginBottom:24 }}>{t("home.preco.legenda")}</div>

        <div style={{ display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap" }}>
          <a href="/?cadastro=1" style={{ background:C.gold, border:"none", borderRadius:10, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"13px 28px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em", boxShadow:`0 6px 20px ${C.gold}44`, textDecoration:"none", display:"inline-block" }}>
            {t("home.cta.principal")}
          </a>
          <a href="/conheca" style={{ background:"none", border:`1px solid ${C.gold}`, borderRadius:10, color:C.gold, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"13px 28px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em", textDecoration:"none", display:"inline-block" }}>
            {t("home.cta.ver_tudo")}
          </a>
        </div>
      </div>

      {imgAmpliada && (
        <div onClick={() => setImgAmpliada(null)}
          style={{ position:"fixed", inset:0, background:"#000000dd", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:20, cursor:"zoom-out" }}>
          <div style={{ maxWidth:"100%", maxHeight:"100%", textAlign:"center" }}>
            <div style={{ color:C.gold, fontSize:15, fontWeight:800, marginBottom:10 }}>{imgAmpliada.titulo}</div>
            <img src={imgAmpliada.src} alt={imgAmpliada.titulo} style={{ maxWidth:"100%", maxHeight:"80vh", borderRadius:10, border:`2px solid ${C.gold}` }}/>
            <div style={{ color:C.dim, fontSize:12, marginTop:10 }}>{t("login.toque_fechar")}</div>
          </div>
        </div>
      )}
    </div>
  );
}


// v1.55: admin criado com senha provisória só entra no painel depois de
// trocar a senha. A marca fica no vínculo (usuario_time.deve_trocar_senha)
// e só é baixada pela RPC depois que o Auth aceita a nova senha.
function TrocarSenhaProvisoria({ onDone, onSair }) {
  const { t } = useIdioma();
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [senhaAceita, setSenhaAceita] = useState(false); // Auth ok, falta baixar a marca

  async function salvar() {
    setErro("");
    if (!senhaAceita) {
      if (nova.length < 10 || !/[A-Za-z]/.test(nova) || !/\d/.test(nova)) { setErro(t("login.troca_fraca")); return; }
      if (nova !== confirma) { setErro(t("login.troca_nao_coincidem")); return; }
    }
    setSalvando(true);
    let aceita = senhaAceita;
    try {
      if (!aceita) {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          method: "PUT",
          headers: { apikey: ANON, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ password: nova }),
        });
        if (!res.ok) throw new Error(t("login.troca_erro"));
        aceita = true; setSenhaAceita(true);
      }
      await api.post("rpc/senha_provisoria_trocada", {});
      onDone();
    } catch (e) {
      setErro(aceita ? t("login.troca_marca_erro") : (e.message || t("login.troca_erro")));
    } finally { setSalvando(false); }
  }

  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"flex-start", padding:16, paddingTop:48, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <style>{`@media(max-width:768px){button{min-height:44px;} input{min-height:44px;box-sizing:border-box;}}`}</style>
      <div style={{ width:"100%", maxWidth:380, display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
        <SeletorIdioma C={C}/>
      </div>
      <Card style={{ width:"100%", maxWidth:380, padding:"32px 24px" }}>
        <div style={{ textAlign:"center", marginBottom:20 }}>
          <div style={{ fontSize:40, marginBottom:10 }}>🔑</div>
          <div style={{ fontSize:21, fontWeight:800, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("login.troca_titulo")}</div>
          <div style={{ fontSize:13, color:C.dim, marginTop:10, lineHeight:1.6 }}>{t("login.troca_texto")}</div>
        </div>
        <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
          <Input label={t("login.troca_nova")} type="password" value={nova} onChange={e => setNova(e.target.value)} placeholder={t("login.troca_minimo")} autoComplete="new-password" disabled={senhaAceita} />
          <Input label={t("login.troca_confirmar")} type="password" value={confirma} onChange={e => setConfirma(e.target.value)} placeholder={t("login.troca_repita")} autoComplete="new-password" disabled={senhaAceita}
            onKeyDown={e => e.key === "Enter" && salvar()} />
          {erro && <div role="alert" style={{ color:C.loss, fontSize:13, textAlign:"center", lineHeight:1.5 }}>{erro}</div>}
          <Btn onClick={salvar} disabled={salvando} style={{ marginTop:4, padding:"12px" }}>
            {salvando ? t("comum.salvando") : senhaAceita ? t("login.troca_tentar_novo") : t("login.troca_botao")}
          </Btn>
          <button onClick={onSair} style={{ background:"none", border:"none", color:C.dim, fontSize:13, cursor:"pointer", fontFamily:"inherit", textDecoration:"underline" }}>
            {t("login.troca_sair")}
          </button>
        </div>
      </Card>
    </div>
  );
}

function Login({ onLogin, aviso }) {
  const { t } = useIdioma();
  const [email, setEmail]   = useState("");
  const [senha, setSenha]   = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro]     = useState(aviso || "");
  const [loading, setLoading] = useState(false);
  const [modalRecuperar, setModalRecuperar] = useState(false);
  const [emailRec, setEmailRec] = useState("");
  const [enviandoRec, setEnviandoRec] = useState(false);
  const [msgRec, setMsgRec] = useState(null);

  async function handleLogin(emailArg, senhaArg) {
    const mail = typeof emailArg === "string" ? emailArg : email;
    const pass = typeof senhaArg === "string" ? senhaArg : senha;
    setErro(""); setLoading(true);
    const res = await sbAuth("token?grant_type=password", { email: mail, password: pass });
    setLoading(false);
    if (res.access_token) {
      SESSION_TOKEN = res.access_token;
      sessionStorage.setItem("ndc_token", res.access_token);
      if (res.refresh_token) { REFRESH_TOKEN = res.refresh_token; sessionStorage.setItem("ndc_refresh", res.refresh_token); }
      onLogin(res);
    }
    else setErro(t("login.erro_credenciais"));
  }

  async function enviarRecuperacao() {
    setMsgRec(null);
    if (!emailRec || !emailRec.includes("@")) { setMsgRec({ tipo:"error", txt:t("login.email_invalido") }); return; }
    setEnviandoRec(true);
    try {
      // Dispara o e-mail de recuperação. O redirect_to leva o usuário de volta
      // à raiz do app, onde a tela de redefinição de senha assume.
      await sbAuth("recover", { email: emailRec.trim().toLowerCase(), redirect_to: window.location.origin });
      // O Supabase responde OK mesmo se o e-mail não existir (por segurança). Mensagem genérica.
      setMsgRec({ tipo:"ok", txt:t("login.recuperacao_enviada") });
    } catch (e) {
      setMsgRec({ tipo:"error", txt:t("login.recuperacao_erro") });
    } finally {
      setEnviandoRec(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: C.bg, display: "flex", flexDirection:"column", alignItems: "center", justifyContent: "flex-start", padding: 16, paddingTop:48, fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <style>{`html,body{overflow-x:clip;max-width:100vw;} @media(max-width:768px){button{min-height:44px;} input,select,textarea{min-height:44px;max-width:100%;box-sizing:border-box;}}`}</style>
      <style>{`:focus-visible{outline:2px solid ${C.gold} !important;outline-offset:2px;border-radius:8px;}`}</style>
      <div style={{ width:"100%", maxWidth:380, display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
        <SeletorIdioma C={C}/>
      </div>
      <Card style={{ width: "100%", maxWidth: 380, padding: "32px 24px" }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ display:"inline-block", position:"relative", marginBottom:16 }}>
            <div style={{ position:"absolute", inset:-10, borderRadius:"50%",
              background:`radial-gradient(circle, ${C.gold}33 0%, transparent 70%)`,
              filter:"blur(8px)" }}/>
            <img src="/logo.webp" alt="Nerd do Campo"
              style={{ width:88, height:88, borderRadius:"50%", objectFit:"cover",
                border:`3px solid ${C.gold}`, position:"relative",
                boxShadow:`0 8px 28px ${C.gold}44` }}/>
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: C.cream, textTransform: "uppercase", letterSpacing: "0.08em" }}>Nerd do Campo</div>
          <div style={{ fontSize: 12, color: C.gold, marginTop: 4, textTransform: "uppercase", letterSpacing: "0.12em" }}>{t("login.painel_admin")}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label={t("login.email")} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@seutime.com" />
          <div style={{ position:"relative" }}>
            <Input label={t("login.senha")} type={mostrarSenha ? "text" : "password"} value={senha} onChange={e => setSenha(e.target.value)} placeholder="••••••••"
              onKeyDown={e => e.key === "Enter" && handleLogin()} style={{ width:"100%" }} />
            <button type="button" onClick={() => setMostrarSenha(v => !v)}
              aria-label={mostrarSenha ? t("login.ocultar_senha") : t("login.mostrar_senha")} title={mostrarSenha ? t("login.ocultar_senha") : t("login.mostrar_senha")}
              style={{ position:"absolute", right:10, bottom:7, background:"none", border:"none", cursor:"pointer", fontSize:17, padding:4, lineHeight:1, color:C.dim }}>
              {mostrarSenha ? "🧤" : "⚽"}
            </button>
          </div>
          {erro && <div style={{ color: C.loss, fontSize: 13, textAlign: "center" }}>{erro}</div>}
          <Btn onClick={handleLogin} disabled={loading} style={{ marginTop: 8, padding: "12px" }}>
            {loading ? t("login.entrando") : t("login.entrar")}
          </Btn>
          <button onClick={() => { setModalRecuperar(true); setEmailRec(email); setMsgRec(null); }}
            style={{ background:"none", border:"none", color:C.dim, fontSize:13, cursor:"pointer", fontFamily:"inherit", marginTop:4, textDecoration:"underline" }}>
            {t("login.esqueci_senha")}
          </button>
        </div>
        <div style={{ textAlign:"center", marginTop:24, fontSize:11, color:C.dim, letterSpacing:"0.08em" }}>
          ⚽ Designed by Caxpa Augsten
        </div>
      </Card>

      {/* Conta de demonstração: entra com um toque, sem digitar nada */}
      <div style={{ width:"100%", maxWidth:380, marginTop:14, border:`1px dashed ${C.gold}`, background:`${C.gold}12`, borderRadius:12, padding:"14px 16px" }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginBottom:5 }}>{t("login.demo_titulo")}</div>
        <div style={{ fontSize:12, color:C.cream, lineHeight:1.5, marginBottom:10 }}>
          {t("login.demo_texto")}
        </div>
        <div style={{fontSize:12,color:C.dim,lineHeight:1.5,marginBottom:10}}>{t("login.demo_um_toque")}</div>
        <button onClick={() => { setEmail(DEMO_EMAIL); setSenha(DEMO_SENHA); handleLogin(DEMO_EMAIL, DEMO_SENHA); }} disabled={loading}
          style={{ width:"100%", background:C.gold, color:"#0B3D2E", border:"none", borderRadius:7, padding:"10px 8px", fontSize:12.5, fontWeight:700, cursor:loading?"default":"pointer", fontFamily:"inherit" }}>
          {loading ? t("login.entrando") : t("login.demo_botao")}
        </button>
        <div style={{ fontSize:10.5, color:C.dim, marginTop:8, fontStyle:"italic", lineHeight:1.4 }}>
          {t("login.demo_aviso")}
        </div>
      </div>

      <VitrineCaptacao />
      <BlocoAvaliacoesLogin />
      <div style={{ textAlign:"center", marginTop:20, marginBottom:8 }}>
        <a href="/" style={{ color:C.gold, textDecoration:"none", fontWeight:700, fontSize:14, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 22px", display:"inline-block" }}>{t("login.ver_times_publico")}</a>
      </div>

      {modalRecuperar && (
        <Modal title={t("login.recuperar_senha")} onClose={() => setModalRecuperar(false)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ fontSize:13, color:C.dim }}>
              {t("login.recuperar_instrucao")}
            </div>
            <Input label={t("login.email")} type="email" value={emailRec} onChange={e => setEmailRec(e.target.value)} placeholder={t("comum.email_ph")}
              onKeyDown={e => e.key === "Enter" && enviarRecuperacao()} />
            {msgRec && (
              <div style={{ fontSize:13, borderRadius:8, padding:"10px 14px",
                background: msgRec.tipo === "ok" ? `${C.win}22` : `${C.loss}22`,
                border: `1px solid ${msgRec.tipo === "ok" ? C.win : C.loss}55`,
                color: msgRec.tipo === "ok" ? C.win : C.loss }}>
                {msgRec.txt}
              </div>
            )}
            <div style={{fontSize:12,color:C.dim,lineHeight:1.5}}>{t("login.recuperar_whats_antes")}<a href="https://wa.me/5551994418950?text=Oi!%20N%C3%A3o%20consigo%20recuperar%20minha%20senha%20do%20Nerd%20do%20Campo." target="_blank" rel="noopener noreferrer" style={{color:C.win,fontWeight:700}}>(51) 99441-8950</a>{t("login.recuperar_whats_depois")}</div>

            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:4 }}>
              <Btn variant="secondary" onClick={() => setModalRecuperar(false)}>{t("login.fechar")}</Btn>
              <Btn onClick={enviarRecuperacao} disabled={enviandoRec}>{enviandoRec ? t("login.enviando") : t("login.enviar_link")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── LISTA DE PARTIDAS ─────────────────────────────────────────
function ListaPartidas({ temporada, onSelect, onNova, adversarios, campos, show: onShow }) {
  const { t: tr } = useIdioma();
  const { data: partidas, loading, reload } = useQuery(
    () => api.get(`partida?id_temporada=eq.${temporada.id_temporada}&select=*,adversario(nome),campo:id_campo(nome),participacao(titular,id_jogador,posicao(id_posicao,id_posicao_pai,ordem))&order=data.asc`),
    [temporada.id_temporada]
  );
  // Tipo do time e posições do tipo — para resolver a ordem do pai no esquema tático
  const { data: _timeLista } = useQuery(() => temporada?.id_time ? api.get(`time?id_time=eq.${temporada.id_time}&select=id_tipo_time,id_subtipo,id_campo&limit=1`) : Promise.resolve([]), [temporada]);
  const _tipoLista = _timeLista?.[0]?.id_subtipo || _timeLista?.[0]?.id_tipo_time;
  const { data: _posLista } = useQuery(() => _tipoLista ? api.get(`posicao?id_tipo_time=eq.${_tipoLista}&data_fim=is.null&select=id_posicao,id_posicao_pai,ordem`) : Promise.resolve([]), [_tipoLista]);
  const mapaPosLista = {};
  (_posLista || []).forEach(p => { mapaPosLista[p.id_posicao] = p; });

  const [filtro, setFiltro] = useState("pendentes");
  // Se não há pendentes mas há jogados, abre direto em "Jogados" (só na primeira carga)
  const _ajustouFiltro = React.useRef(false);
  useEffect(() => {
    if (_ajustouFiltro.current || !partidas) return;
    _ajustouFiltro.current = true;
    const pend = partidas.filter(p => p.cancelada !== "S" && p.gols_marcados === null).length;
    const jog  = partidas.filter(p => p.cancelada !== "S" && p.gols_marcados !== null).length;
    if (pend === 0 && jog > 0) setFiltro("jogados");
  }, [partidas]);
  const [loadingImportPartida, setLoadingImportPartida] = useState(false);
  const [resultadoImportPartida, setResultadoImportPartida] = useState(null);

  const all      = partidas || [];
  const pendentes = all.filter(p => p.cancelada !== "S" && p.gols_marcados === null);
  const jogados   = all.filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
  const lista = filtro === "pendentes" ? pendentes : filtro === "jogados" ? jogados : all;

  async function confirmarImportPartidas() {
    let falhasJogadorZero = 0;
    try {
      // REGRA 10 (confirmação): reconfere contra o banco antes de gravar
      // qualquer linha (outra aba/temporada pode ter ocupado o dia depois
      // da validação da planilha). Linhas da própria planilha são excluídas
      // para permitir trocar datas entre elas; cancelada não conta.
      const idsLote = resultadoImportPartida._dados.map(r => r.id_partida).filter(Boolean);
      for (const row of resultadoImportPartida._dados) {
        if (String(row.cancelada||"NAO").toUpperCase() === "SIM") continue;
        const pt = String(row.data||"").split("/");
        if (pt.length !== 3) continue;
        const diaChave = `${pt[2]}-${pt[1].padStart(2,"0")}-${pt[0].padStart(2,"0")}`;
        const ocupante = await partidaMesmaDataDoTime({ idTime: temporada?.id_time, idTemporada: temporada?.id_temporada, dataDia: diaChave, excluirIds: idsLote });
        if (ocupante) throw new Error(tr("jogos.import_cancelada_mesma_data", { msg: mensagemPartidaMesmaData(ocupante, temporada?.id_temporada, tr), data: String(row.data).trim() }));
      }
      // REGRA 1 (importação): partida em casa sem campo na planilha usa o
      // campo principal do time (antes pegava o do adversário ou nenhum).
      let idCampoPrincipal = _timeLista?.[0]?.id_campo || null;
      if (!idCampoPrincipal && temporada?.id_time) {
        try { idCampoPrincipal = (await api.get(`time?id_time=eq.${temporada.id_time}&select=id_campo&limit=1`))?.[0]?.id_campo || null; } catch (e) { /* segue sem; campo da planilha/adversário ainda vale */ }
      }
      const _totalPartidas = resultadoImportPartida._dados.length;
      const _resImp = await processarImportacao(resultadoImportPartida._dados, async (row) => {
        const adv = row._adv;
        const campo = (campos||[]).find(c => c.nome.toUpperCase() === String(row.campo||"").trim().toUpperCase());
        const partes = String(row.data||"").split("/");
        const dia = partes[0]?.padStart(2,"0") || "01";
        const mes = partes[1]?.padStart(2,"0") || "01";
        const ano = partes[2] || new Date().getFullYear();
        const hora = String(row.hora||"00:00");
        const dataISO = montarDataHoraUTC(`${ano}-${mes}-${dia}`, hora); // mesma convenção da tela (hora da parede com Z)
        const gm = row["gols_marcados"] !== "" ? Number(row["gols_marcados"]) : null;
        const gs = row["gols_sofridos"] !== "" ? Number(row["gols_sofridos"]) : null;
        const emCasaImport = String(row.em_casa||"NAO").toUpperCase()==="SIM";
        const body = {
          id_temporada: temporada.id_temporada,
          id_adversario: adv?.id_adversario || null,
          data: dataISO,
          em_casa: emCasaImport?"S":"N",
          cancelada: String(row.cancelada||"NAO").toUpperCase()==="SIM"?"S":"N",
          // Campo explícito da planilha vence (pode ser neutro); sem ele,
          // em casa = campo principal do time, fora = campo do adversário.
          id_campo: campo?.id_campo || (emCasaImport ? idCampoPrincipal : adv?.id_campo) || null,
          gols_marcados: gm,
          gols_sofridos: gs,
          observacoes: row.observacoes||null,
        };
        let idPartidaImportada = row.id_partida || null;
        if (row.id_partida) await api.patch(`partida?id_partida=eq.${row.id_partida}`, body);
        else {
          const criada = await api.post("partida", body);
          idPartidaImportada = Array.isArray(criada) ? criada[0]?.id_partida : criada?.id_partida;
          row.id_partida = idPartidaImportada; // retry vira atualização, não duplica
        }
        // REGRA 11 (importação): toda partida importada/atualizada ganha a
        // participação do jogador 0 — sem ela o modo simples de gols não
        // tinha a linha do gol contra do adversário. Falha aqui não desfaz
        // a importação, mas é contada e avisada no fim (nada de silêncio).
        try { await garantirParticipacaoJogadorZero(idPartidaImportada); }
        catch (e) { falhasJogadorZero++; }
      });
      if (_resImp.erros.length) {
        setResultadoImportPartida(resultadoParcialImportacao(resultadoImportPartida, _resImp));
        onShow && onShow(tr("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error");
        reload(); return;
      }
      onShow && onShow(falhasJogadorZero
        ? tr(_totalPartidas === 1 ? "jogos.importadas_sem_zero_sing" : "jogos.importadas_sem_zero_plur", { n: _totalPartidas, falhas: falhasJogadorZero })
        : tr(_totalPartidas === 1 ? "jogos.importadas_sing" : "jogos.importadas_plur", { n: _totalPartidas }), falhasJogadorZero ? "error" : undefined);
      setResultadoImportPartida(null); reload();
    } catch(e) { onShow && onShow(e.message, "error"); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {[["pendentes", tr("jogos.filtro_pendentes", { n: pendentes.length })], ["jogados", tr("jogos.filtro_jogados", { n: jogados.length })], ["todos", tr("jogos.filtro_todos", { n: all.length })]].map(([v, l]) => (
            <button key={v} onClick={() => setFiltro(v)} style={{ background: filtro === v ? C.gold : C.surf2, color: filtro === v ? "#0B3D2E" : C.dim, border: "none", padding: "6px 14px", borderRadius: 8, fontFamily: "inherit", fontWeight: 700, fontSize: 12, cursor: "pointer", textTransform: "uppercase" }}>{l}</button>
          ))}
        </div>
        <div style={{ display:"flex", gap:8 }}>
          <BotoesImportExport
            onExportar={() => exportarExcel(
              (partidas||[]).map(p => ({
                id_partida: p.id_partida,
                adversario: p.adversario?.nome||"",
                data: p.data ? (() => { const pp = partesParede(p.data); return pp ? `${String(pp.dia).padStart(2,"0")}/${String(pp.mes).padStart(2,"0")}/${pp.ano}` : ""; })() : "", // planilha sempre DD/MM/AAAA literal (o import espera esse formato)
                hora: horaDeTS(p.data),
                em_casa: p.em_casa==="S"?"SIM":"NAO",
                cancelada: p.cancelada==="S"?"SIM":"NAO",
                campo: p.campo?.nome||"",
                gols_marcados: p.gols_marcados??(""),
                gols_sofridos: p.gols_sofridos??(""),
                observacoes: p.observacoes||"",
              })),
              [
                { key:"id_partida",    label:"id",            width:8,  descricao:tr("jogos.planilha_id_desc") },
                { key:"adversario",    label:"adversario",    width:25, descricao:tr("jogos.planilha_adversario_desc") },
                { key:"data",          label:"data",          width:14, descricao:tr("jogos.planilha_data_desc") },
                { key:"hora",          label:"hora",          width:8,  descricao:tr("jogos.planilha_hora_desc") },
                { key:"em_casa",       label:"em_casa",       width:8,  descricao:tr("jogos.planilha_sim_nao_desc") },
                { key:"cancelada",     label:"cancelada",     width:8,  descricao:tr("jogos.planilha_sim_nao_desc") },
                { key:"campo",         label:"campo",         width:25, descricao:tr("jogos.planilha_campo_desc") },
                { key:"gols_marcados", label:"gols_marcados", width:12, descricao:tr("jogos.planilha_gols_marcados_desc") },
                { key:"gols_sofridos", label:"gols_sofridos", width:12, descricao:tr("jogos.planilha_gols_sofridos_desc") },
                { key:"observacoes",   label:"observacoes",   width:40, descricao:tr("jogos.planilha_obs_desc") },
              ],
              tr("jogos.arquivo_partidas"),
              [tr("jogos.planilha_inst1"), tr("jogos.planilha_inst2"), tr("jogos.planilha_inst3"), tr("jogos.planilha_inst4")]
            )}
            onImportar={async (file) => {
              setLoadingImportPartida(true);
              try {
                const rows = await lerExcel(file);
                const erros = []; const validos = [];
                // REGRA 10 (import): 1 partida por data no TIME (todas as
                // temporadas; cancelada não conta). Partidas já cadastradas que
                // aparecem na planilha valem pela data da planilha (permite trocar datas entre linhas).
                const diaDe = (txt) => {
                  const pt = String(txt||"").trim().split("/");
                  if (pt.length !== 3 || pt[2].length !== 4) return null;
                  const [d, m, a] = pt.map(Number);
                  if (!d || !m || !a || m > 12 || d > 31) return null;
                  return `${pt[2]}-${pt[1].padStart(2,"0")}-${pt[0].padStart(2,"0")}`;
                };
                const idsNaPlanilha = new Set(rows.map(r => String(r["id_partida"]||"").trim()).filter(Boolean));
                // REGRA 10 (import): ocupadas = partidas não canceladas de
                // TODAS as temporadas do time, não só da temporada aberta.
                let partidasDoTime = partidas || [];
                if (temporada?.id_time) {
                  const tempsDoTime = await api.get(`temporada?id_time=eq.${temporada.id_time}&select=id_temporada`);
                  const idsTemps = (tempsDoTime||[]).map(temp => temp.id_temporada).filter(Boolean);
                  if (idsTemps.length) {
                    partidasDoTime = await api.get(`partida?id_temporada=in.(${idsTemps.join(",")})&or=(cancelada.eq.N,cancelada.is.null)&select=id_partida,data,cancelada,id_temporada`) || [];
                  }
                }
                const ocupadas = new Set((partidasDoTime||[])
                  .filter(pp => pp.cancelada !== "S" && pp.data && !idsNaPlanilha.has(String(pp.id_partida)))
                  .map(pp => String(pp.data).slice(0,10)));
                const diasNaPlanilha = {};
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  const advNome = String(row["adversario"]||"").trim();
                  let advOk = null;
                  if (advNome) {
                    advOk = (adversarios||[]).find(a => a.nome.toUpperCase() === advNome.toUpperCase());
                    if (!advOk) { erros.push({ linha, mensagem: tr("jogos.import_adv_nao_encontrado", { nome: advNome }) }); return; }
                  }
                  if (!String(row["data"]||"").trim()) { erros.push({ linha, mensagem: tr("comum.campo_obrigatorio_nome", { campo: "data" }) }); return; }
                  if (!String(row["hora"]||"").trim()) { erros.push({ linha, mensagem: tr("comum.campo_obrigatorio_nome", { campo: "hora" }) }); return; }
                  const diaChave = diaDe(row["data"]);
                  if (!diaChave) { erros.push({ linha, mensagem: tr("jogos.import_data_invalida") }); return; }
                  if (String(row["cancelada"]||"NAO").toUpperCase() !== "SIM") {
                    if (ocupadas.has(diaChave)) { erros.push({ linha, mensagem: tr("jogos.import_ja_existe_data", { data: String(row["data"]).trim() }) }); return; }
                    if (diasNaPlanilha[diaChave]) { erros.push({ linha, mensagem: tr("jogos.import_data_repetida", { linha: diasNaPlanilha[diaChave] }) }); return; }
                    diasNaPlanilha[diaChave] = linha;
                  }
                  const gm = row["gols_marcados"] !== "" ? Number(row["gols_marcados"]) : null;
                  const gs = row["gols_sofridos"] !== "" ? Number(row["gols_sofridos"]) : null;
                  if (gm !== null && isNaN(gm)) erros.push({ linha, mensagem: tr("jogos.import_gols_marcados_numero") });
                  if (gs !== null && isNaN(gs)) erros.push({ linha, mensagem: tr("jogos.import_gols_sofridos_numero") });
                  if (!erros.find(e => e.linha === linha)) validos.push({...row, _adv: advOk});
                });
                setResultadoImportPartida({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_partida).length, new: validos.filter(r=>!r.id_partida).length }, _dados: validos });
              } catch(e) { onShow(e.message, "error"); } finally { setLoadingImportPartida(false); }
            }}
            loadingImport={loadingImportPartida}
          />
          <Btn onClick={onNova}>{tr("jogos.nova_partida_btn")}</Btn>
        </div>
      </div>

      <ModalImportacao resultado={resultadoImportPartida} onClose={() => setResultadoImportPartida(null)} onConfirmar={confirmarImportPartidas} salvando={false}/>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {lista.map(p => {
          const res = resultado(p);
          const esq = calcularEsquema(p.participacao, mapaPosLista);
          const pendente = p.gols_marcados === null && p.cancelada !== "S";
          const procurando = !p.id_adversario && p.cancelada !== "S";
          return (
            <div key={p.id_partida}
              onClick={() => { onSelect(p); }}
              role="button" tabIndex={0} aria-label={tr("jogos.abrir_partida_aria", { nome: p.adversario?.nome || tr("jogos.procurando_adversario"), data: fmtData(p.data) })}
              onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(p); } }}
              style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 16, cursor: "pointer", transition: "background 0.15s", background: procurando ? "rgba(232,160,32,0.10)" : C.surface, borderRadius: 12, border: procurando ? `1px solid ${C.gold}` : `1px solid ${C.border}` }}
              onMouseEnter={e => e.currentTarget.style.background = procurando ? "rgba(232,160,32,0.16)" : C.surf2}
              onMouseLeave={e => e.currentTarget.style.background = procurando ? "rgba(232,160,32,0.10)" : C.surface}>
              <div style={{ minWidth: 80 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: pendente ? C.gold : C.cream }}>{fmtData(p.data)}</div>
                <div style={{ fontSize: 12, color: C.dim }}>{fmtHora(p.data)}</div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 15, color: procurando ? C.gold : C.cream }}>{procurando ? tr("jogos.procurando_adversario") : (p.adversario?.nome || tr("comum.a_definir"))}</div>
                <div style={{ fontSize: 12, color: C.dim }}>{p.em_casa === "S" ? tr("jogos.casa_curto") : tr("jogos.fora")}{p.campo?.nome ? ` · ${p.campo.nome}` : ""}</div>
              </div>
              <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                {p.gols_marcados !== null
                  ? <span style={{ fontSize: 20, fontWeight: 800, color: C.gold }}>{p.gols_marcados} × {p.gols_sofridos}</span>
                  : <span style={{ fontSize: 13, color: C.gold }}>⏰ {tr("jogos.res_aguardando")}</span>}
                <Badge label={res.label} cor={res.cor} />
                {esq && <span title={tr("jogos.esquema_tatico")} style={{ fontSize: 11, fontWeight: 800, color: C.gold, letterSpacing: "1px", border: `1px solid ${C.border}`, borderRadius: 5, padding: "1px 7px" }}>{esq}</span>}
              </div>
              <div style={{ color: C.dim, fontSize: 18 }}>›</div>
            </div>
          );
        })}
        {lista.length === 0 && <div style={{ textAlign: "center", color: C.dim, padding: 40 }}>{tr("jogos.nenhuma_partida")}</div>}
      </div>
    </div>
  );
}

// Wrapper que busca adversarios e campos para passar à ListaPartidas
function ListaPartidasWrapper({ temporada, onSelect, onNova, show, readOnly }) {
  const { data: adversarios } = useQuery(() => temporada?.id_time ? api.get(`adversario?id_time=eq.${temporada.id_time}&select=*&order=nome.asc`) : Promise.resolve([]), [temporada]);
  const { data: campos }      = useQuery(() => temporada?.id_time ? api.get(`campo?id_time=eq.${temporada.id_time}&select=*&order=nome.asc`) : Promise.resolve([]), [temporada]);
  return <ListaPartidas temporada={temporada} onSelect={onSelect} onNova={onNova} adversarios={adversarios} campos={campos} show={show}/>;
}

// ── FORM NOVA PARTIDA ─────────────────────────────────────────
function FormNovaPartida({ temporada, onSalvo, onCancelar, readOnly = false }) {
  const { t: tr } = useIdioma();
  const { data: adversarios } = useQuery(() => temporada?.id_time ? api.get(`adversario?id_time=eq.${temporada.id_time}&select=*&order=nome.asc`) : Promise.resolve([]), [temporada]);
  const { data: campos }      = useQuery(() => temporada?.id_time ? api.get(`campo?id_time=eq.${temporada.id_time}&select=*&order=nome.asc`) : Promise.resolve([]), [temporada]);
  const { data: time }        = useQuery(() => temporada?.id_time ? api.get(`time?id_time=eq.${temporada.id_time}&select=*&limit=1`) : Promise.resolve([]), [temporada]);

  const [form, setForm] = useState({ data: "", horario: "14:00", id_adversario: "", em_casa: "S", id_campo: "", observacoes: "", link_local: "" });
  const [saving, setSaving] = useState(false);
  const { toast, show, close } = useToast();

  // REGRA 1: auto-preenche campo conforme casa/fora (em casa = campo
  // principal do time, fora = campo do adversário; select permite neutro)
  useEffect(() => {
    if (form.em_casa === "S" && time?.[0]?.id_campo) {
      setForm(f => ({ ...f, id_campo: String(time[0].id_campo) }));
    } else if (form.em_casa === "N" && form.id_adversario) {
      const adv = (adversarios || []).find(a => String(a.id_adversario) === form.id_adversario);
      if (adv?.id_campo) setForm(f => ({ ...f, id_campo: String(adv.id_campo) }));
    }
  }, [form.em_casa, form.id_adversario, time, adversarios]);

  async function salvar() {
    if (!form.data || !form.id_campo) { show(tr("jogos.preencha_data_campo"), "error"); return; }
    if (!linkLocalValido(form.link_local)) { show(tr("comum.link_invalido_recebido", { link: String(form.link_local).slice(0,60) }), "error"); return; }
    // Validar que a data está dentro do intervalo da temporada
    if (temporada?.data_inicio && form.data < temporada.data_inicio.split("T")[0]) {
      show(tr("jogos.data_antes_temporada", { data: fmtDataParede(temporada.data_inicio) }), "error"); return;
    }
    if (temporada?.data_fim && form.data > temporada.data_fim.split("T")[0]) {
      show(tr("jogos.data_depois_temporada", { data: fmtDataParede(temporada.data_fim) }), "error"); return;
    }
    setSaving(true);
    try {
      // REGRA 10: não permitir 2 partidas na mesma data para o mesmo TIME,
      // em qualquer temporada dele (cancelada não conta).
      const ocupante = await partidaMesmaDataDoTime({ idTime: temporada?.id_time, idTemporada: temporada?.id_temporada, dataDia: form.data });
      if (ocupante) {
        show(mensagemPartidaMesmaData(ocupante, temporada?.id_temporada, tr), "error");
        setSaving(false); return;
      }

      const dataTs = montarDataHoraUTC(form.data, form.horario);
      const nova = await api.post("partida", {
        id_temporada: temporada.id_temporada,
        id_adversario: form.id_adversario ? Number(form.id_adversario) : null,
        data: dataTs,
        em_casa: form.em_casa,
        id_campo: Number(form.id_campo),
        observacoes: form.observacoes,
        link_local: normalizarLink(form.link_local),
        cancelada: "N",
      });
      // REGRA 11: registrar automaticamente a participação do jogador 0
      // (adversário). Se falhar, a partida NÃO se perde — mas avisa na tela
      // (antes era silêncio total e o modo simples ficava sem a linha).
      const idPartida = Array.isArray(nova) ? nova[0]?.id_partida : nova?.id_partida;
      let avisoJogadorZero = null;
      try { await garantirParticipacaoJogadorZero(idPartida); }
      catch (e) { avisoJogadorZero = e; }
      if (avisoJogadorZero) {
        show(tr("jogos.partida_criada_sem_zero"), "error");
        setTimeout(onSalvo, 3500);
      } else {
        show(form.id_adversario ? tr("jogos.partida_criada") : tr("jogos.partida_criada_procurando"));
        setTimeout(onSalvo, 800);
      }
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Ao escolher/trocar o campo, traz o link de localização do campo (trocar campo sobrescreve o link).
  function selecionarCampo(idc) {
    const c = (campos || []).find(x => String(x.id_campo) === String(idc));
    setForm(f => ({ ...f, id_campo: idc, link_local: c?.link_local || "" }));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Toast {...(toast || { msg: null })} onClose={close} />
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label={tr("jogos.data_obrigatoria_label")} type="date" value={form.data} onChange={e => set("data", e.target.value)} />
        <Input label={tr("jogos.horario_obrigatorio_label")} type="time" value={form.horario} onChange={e => set("horario", e.target.value)} />
      </div>
      <Select label={tr("jogos.adversario_opcional_label")} value={form.id_adversario} onChange={e => set("id_adversario", e.target.value)}>
        <option value="">{tr("jogos.procurando_adversario")}</option>
        {(adversarios || []).map(a => <option key={a.id_adversario} value={a.id_adversario}>{a.nome}</option>)}
      </Select>
      <Select label={tr("jogos.local_label")} value={form.em_casa} onChange={e => set("em_casa", e.target.value)}>
        <option value="S">{tr("jogos.em_casa")}</option>
        <option value="N">{tr("jogos.fora")}</option>
      </Select>
      <Select label={tr("jogos.campo_obrigatorio_label")} value={form.id_campo} onChange={e => selecionarCampo(e.target.value)}>
        <option value="">{tr("comum.selecione")}</option>
        {(campos || []).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
      </Select>
      <Input label={tr("comum.observacoes")} value={form.observacoes} onChange={e => set("observacoes", e.target.value)} placeholder={tr("jogos.obs_placeholder")} />
      <Input label={tr("comum.link_local_opcional")} value={form.link_local} onChange={e => set("link_local", e.target.value)} placeholder="https://maps.google.com/..." />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn variant="secondary" onClick={onCancelar}>{tr("comum.cancelar")}</Btn>
        <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("jogos.criar_partida")}</Btn>
      </div>
    </div>
  );
}

// ── FICHA DA PARTIDA ──────────────────────────────────────────
// ── Compartilhar resultado: desenha um card no canvas e compartilha a imagem ──
function CompartilharResultado({ partida, gols, jogadores, time, temporada, idTime, show }) {
  const { t: tr } = useIdioma();
  const [gerando, setGerando] = useState(false);

  // dados extras para o resumo da temporada
  const { data: partidasTemp } = useQuery(
    () => temporada?.id_temporada ? api.get(`partida?id_temporada=eq.${temporada.id_temporada}&select=gols_marcados,gols_sofridos,cancelada`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  const { data: artilheiros } = useQuery(
    () => temporada?.id_temporada ? api.get(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=*&order=gols_marcados.desc&limit=3`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  // Modo simplificado grava gols/assistências em participacao (não cria registros na tabela gol).
  const { data: participacoesPartida } = useQuery(
    () => partida?.id_partida ? api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=gols,assistencias,jogador(nome,apelido)`) : Promise.resolve([]),
    [partida?.id_partida]
  );

  function nomeCurto(j) { return (j?.apelido || j?.nome || "").trim(); }

  // agrupa gols e assistências do jogo por jogador → "Fulano (2), Beltrano"
  function listaGols() {
    const cont = {};
    if ((gols||[]).length > 0) {
      // modo detalhado: um registro por gol (autor = participacao.jogador)
      (gols||[]).forEach(g => { const n = nomeCurto(g.participacao?.jogador); if (n) cont[n] = (cont[n]||0) + 1; });
    } else {
      // modo simplificado: total de gols por jogador em participacao.gols
      (participacoesPartida||[]).forEach(p => { const q = Number(p.gols)||0; if (q>0) { const n = nomeCurto(p.jogador); if (n) cont[n] = (cont[n]||0) + q; } });
    }
    return Object.entries(cont).map(([n,q]) => q>1 ? `${n} (${q})` : n).join(", ");
  }
  function listaAssist() {
    const cont = {};
    if ((gols||[]).length > 0) {
      // modo detalhado: assistente via id_assistente do registro de gol
      const mapaJog = {};
      (jogadores||[]).forEach(j => { mapaJog[j.id_jogador] = j; });
      (gols||[]).forEach(g => {
        const a = g.id_assistente;
        if (!a) return;
        const nome = nomeCurto(mapaJog[a]);
        if (nome) cont[nome] = (cont[nome]||0) + 1;
      });
    } else {
      // modo simplificado: total de assistências por jogador em participacao.assistencias
      (participacoesPartida||[]).forEach(p => { const q = Number(p.assistencias)||0; if (q>0) { const n = nomeCurto(p.jogador); if (n) cont[n] = (cont[n]||0) + q; } });
    }
    return Object.entries(cont).map(([n,q]) => q>1 ? `${n} (${q})` : n).join(", ");
  }

  async function desenharCard() {
    const W = 1080, H = 1350;
    await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");

    // fundo gradiente
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B3D2E"); grad.addColorStop(0.6, "#08321F"); grad.addColorStop(1, "#05130D");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#8FAF9A", SURF = "#103D2A", WIN = "#4CAF50", LOSS = "#E53935";
    function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

    // estatísticas da temporada
    const jogadas = (partidasTemp||[]).filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
    const V = jogadas.filter(p => p.gols_marcados > p.gols_sofridos).length;
    const E = jogadas.filter(p => p.gols_marcados === p.gols_sofridos).length;
    const D = jogadas.filter(p => p.gols_marcados < p.gols_sofridos).length;
    const J = jogadas.length;
    const aprov = J > 0 ? Math.round(((V*3 + E) / (J*3)) * 100) : 0;

    const PAD = 56;
    let y = 56;

    // header: escudo + nome
    desenharLogoCard(ctx, _logoCache, PAD+58, y+58, 58, "⚽");
    ctx.textAlign = "left";
    ctx.fillStyle = CREAM; ctx.font = "800 44px Arial";
    ctx.fillText((time?.nome || tr("comum.meu_time_caps")).toUpperCase().slice(0,22), PAD+140, y+50);
    ctx.fillStyle = DIM; ctx.font = "22px Arial";
    const cidade = time?.cidade?.nome ? `${time.cidade.nome} — ${time.cidade.estado||""}` : "";
    ctx.fillText(`${cidade}${cidade?" · ":""}${temporada?.nome||""}`.slice(0,46), PAD+140, y+92);
    y += 150;

    // bloco resultado
    const emCasa = partida.em_casa === "S";
    const nomeTime = time?.nome || tr("comum.meu_time");
    const nomeAdv = partida.adversario?.nome || tr("comum.adversario");
    const mandante = emCasa ? nomeTime : nomeAdv;
    const visitante = emCasa ? nomeAdv : nomeTime;
    const golsCasa = emCasa ? partida.gols_marcados : partida.gols_sofridos;
    const golsVis  = emCasa ? partida.gols_sofridos : partida.gols_marcados;

    const blocoH = 320;
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, blocoH, 24); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; rr(PAD, y, W-PAD*2, blocoH, 24); ctx.stroke();

    // tag
    ctx.fillStyle = GOLD; rr(PAD+34, y+30, 330, 50, 25); ctx.fill();
    ctx.fillStyle = "#0B3D2E"; ctx.font = "800 22px Arial"; ctx.textAlign = "center";
    ctx.fillText(tr("jogos.card_resultado_titulo"), PAD+34+165, y+63);

    // placar
    const cy = y + 150;
    ctx.fillStyle = GOLD; ctx.font = "800 92px Arial"; ctx.textAlign = "center";
    ctx.fillText(`${golsCasa} × ${golsVis}`, W/2, cy+20);
    // nomes ajustados por pixel para não encostar no placar
    const caberNome = (txt, base, maxW) => {
      let s = base; ctx.font = `800 ${s}px Arial`;
      while (ctx.measureText(txt).width > maxW && s > 16) { s--; ctx.font = `800 ${s}px Arial`; }
      if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
      return txt;
    };
    ctx.fillStyle = CREAM; ctx.textAlign = "center";
    ctx.fillText(caberNome(mandante, 32, 300), W*0.23, cy-10);
    ctx.fillText(caberNome(visitante, 32, 300), W*0.77, cy-10);
    ctx.fillStyle = DIM; ctx.font = "18px Arial";
    ctx.fillText(tr("jogos.card_mandante"), W*0.23, cy+22);
    ctx.fillText(tr("jogos.card_visitante"), W*0.77, cy+22);
    const dataFmt = partida.data ? fmtDataParede(partida.data,{day:"2-digit",month:"2-digit"}) : "";
    ctx.fillText(`${dataFmt}${partida.campo?.nome ? " · "+partida.campo.nome : ""}`.slice(0,40), W/2, cy+62);

    // gols e assistências — encolhe a fonte pra caber na largura do card (nunca vaza a borda)
    const maxLinha = W - PAD*2 - 100;
    // Desenha "Rótulo valor" centralizado (rótulo dourado, valor creme), encolhendo pra caber.
    // Sem emoji nas duas linhas: o measureText não é confiável com emoji (🅰️ vaza no iPhone).
    function linhaRotulada(rotulo, valor, base, cyy) {
      let s = base;
      const larg = (txt) => { ctx.font = `${s}px Arial`; return ctx.measureText(txt).width; };
      while (s > 13 && larg(`${rotulo} ${valor}`) > maxLinha) s--;
      let v = valor;
      if (larg(`${rotulo} ${v}`) > maxLinha) {
        while (v.length > 2 && larg(`${rotulo} ${v}…`) > maxLinha) v = v.slice(0, -1);
        v = v + "…";
      }
      ctx.font = `${s}px Arial`;
      const rotL = `${rotulo} `;
      const totalW = ctx.measureText(rotL + v).width;
      const rotW = ctx.measureText(rotL).width;
      const x0 = W/2 - totalW/2;
      ctx.textAlign = "left";
      ctx.fillStyle = GOLD; ctx.font = `700 ${s}px Arial`; ctx.fillText(rotL, x0, cyy);
      ctx.fillStyle = CREAM; ctx.font = `${s}px Arial`; ctx.fillText(v, x0 + rotW, cyy);
    }
    const g = listaGols(); const a = listaAssist();
    if (g) linhaRotulada(tr("jogos.card_gols"), g, 22, y+blocoH-46);
    if (a) linhaRotulada(tr("jogos.card_assist"), a, 22, y+blocoH-16);
    ctx.textAlign = "center";
    y += blocoH + 28;

    // título temporada
    ctx.fillStyle = GOLD; ctx.font = "800 22px Arial"; ctx.textAlign = "center";
    ctx.fillText(tr("jogos.card_temporada_titulo"), W/2, y+8); y += 38;

    // 4 contadores
    const sw = (W-PAD*2-48)/4;
    const stats = [[tr("jogos.card_jogos"),J,GOLD],[tr("jogos.card_vitorias"),V,WIN],[tr("jogos.card_empates"),E,GOLD],[tr("jogos.card_derrotas"),D,LOSS]];
    stats.forEach((s,i) => {
      const sx = PAD + i*(sw+16);
      ctx.fillStyle = SURF; rr(sx, y, sw, 130, 18); ctx.fill();
      ctx.fillStyle = s[2]; ctx.font = "800 50px Arial"; ctx.textAlign = "center";
      ctx.fillText(String(s[1]), sx+sw/2, y+62);
      ctx.fillStyle = DIM; ctx.font = "18px Arial";
      ctx.fillText(s[0], sx+sw/2, y+100);
    });
    y += 154;

    // aproveitamento
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 130, 18); ctx.fill();
    ctx.fillStyle = DIM; ctx.font = "18px Arial"; ctx.textAlign = "left";
    ctx.fillText(tr("jogos.card_aproveitamento"), PAD+28, y+34);
    // barra
    const barX = PAD+28, barY = y+52, barW = W-PAD*2-56, barH = 22;
    ctx.fillStyle = "#0B3D2E"; rr(barX, barY, barW, barH, 11); ctx.fill();
    const fillW = Math.max(barH, barW * aprov/100);
    const bg = ctx.createLinearGradient(barX, 0, barX+fillW, 0);
    bg.addColorStop(0, GOLD); bg.addColorStop(1, WIN);
    ctx.fillStyle = bg; rr(barX, barY, fillW, barH, 11); ctx.fill();
    ctx.fillStyle = GOLD; ctx.font = "800 40px Arial"; ctx.textAlign = "right";
    ctx.fillText(`${aprov}%`, W-PAD-28, y+118);
    y += 158;

    // artilheiros
    const artH = 60 + (artilheiros?.length||0)*54;
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, artH, 18); ctx.fill();
    ctx.fillStyle = DIM; ctx.font = "20px Arial"; ctx.textAlign = "left";
    ctx.fillText(tr("jogos.card_artilheiros"), PAD+32, y+38);
    let ay = y + 78;
    (artilheiros||[]).slice(0,3).forEach((art,i) => {
      ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(PAD+50, ay-8, 19, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = "#0B3D2E"; ctx.font = "800 20px Arial"; ctx.textAlign = "center";
      ctx.fillText(String(i+1), PAD+50, ay-1);
      ctx.fillStyle = CREAM; ctx.font = "700 28px Arial"; ctx.textAlign = "left";
      // A view vw_stats_temporada expõe o nome em `jogador` (não apelido/nome)
      const nomeArt = (art.jogador || art.apelido || art.nome || "—").trim();
      const rotuloArt = art.camisa ? `${nomeArt} (#${art.camisa})` : nomeArt;
      ctx.fillText(rotuloArt.slice(0,24), PAD+85, ay);
      ctx.fillStyle = GOLD; ctx.font = "800 24px Arial"; ctx.textAlign = "right";
      ctx.fillText(tr((art.gols_marcados||0) === 1 ? "jogos.card_gols_n_sing" : "jogos.card_gols_n_plur", { n: art.gols_marcados||0 }), W-PAD-130, ay);
      ctx.fillStyle = DIM; ctx.font = "18px Arial";
      ctx.fillText(tr("jogos.card_assist_n", { n: art.assistencias||0 }), W-PAD-32, ay);
      ay += 54;
    });

    // rodapé marca
    ctx.fillStyle = CREAM; ctx.font = "800 30px Arial"; ctx.textAlign = "center";
    ctx.fillText("⚽ NERD DO CAMPO", W/2, H-72);
    ctx.fillStyle = GOLD; ctx.font = "22px Arial";
    ctx.fillText("nerddocampo.com.br", W/2, H-38);

    return canvas;
  }

  async function compartilhar() {
    setGerando(true);
    try {
      await compartilharCanvas(desenharCard,`${tr("jogos.arquivo_resultado")}.png`,null,show);
    } catch (e) {
      if (e.name !== "AbortError") show && show(tr("link.erro_imagem"), "error");
    } finally { setGerando(false); }
  }

  // só aparece se a partida tem placar
  if (partida.gols_marcados === null || partida.gols_marcados === undefined) return null;

  return (
    <Btn onClick={compartilhar} disabled={gerando} style={{ fontSize:13, padding:"8px 16px" }}>
      {gerando ? tr("comum.gerando") : tr("jogos.compartilhar_resultado")}
    </Btn>
  );
}

// ── Convocar para a próxima partida: card de convocação + link de presença ──
function ConvocarPartida({ partida, time, idTime, show }) {
  const { t: tr, idioma } = useIdioma();
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState(null); // { arquivo, texto, url, copiou } quando pronto p/ compartilhar

  // busca o link de confirmação desta partida (se já existir)
  const { data: links, reload } = useQuery(
    () => partida?.id_partida ? api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=*&limit=1`) : Promise.resolve([]),
    [partida?.id_partida]
  );
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/confirmar?t=` : "/confirmar?t=";

  // garante que existe um link; se não, cria e retorna o token
  async function garantirLink() {
    if (links?.[0]?.token) return links[0].token;
    // Pode haver um link criado por outro componente (ex: seção do link) que esta
    // query ainda não recarregou. Buscamos direto antes de tentar criar.
    try {
      const existentes = await api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=token&limit=1`);
      if (existentes?.[0]?.token) { reload(); return existentes[0].token; }
    } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
    const token = (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g,"") : (Math.random().toString(36).slice(2)+Date.now().toString(36)));
    const expira = partida.data ? new Date(dataParede(partida.data).getTime() + 16*24*60*60*1000).toISOString() : null; // 16 dias após a data (regra original de 1 dia + 15 dias para ajustes pós-jogo)
    try {
      await api.post("link_confirmacao", { token, tipo:"partida", id_ref: partida.id_partida, id_time: idTime, expira_em: expira });
    } catch(e) {
      // corrida: alguém criou nesse meio tempo. Busca o que existe.
      const existentes = await api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=token&limit=1`);
      if (existentes?.[0]?.token) { reload(); return existentes[0].token; }
      throw e;
    }
    reload();
    return token;
  }

  async function desenharCard() {
    const W = 1080, H = 1350;
    await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B3D2E"); grad.addColorStop(0.6, "#08321F"); grad.addColorStop(1, "#05130D");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#8FAF9A", SURF = "#103D2A";
    function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

    const PAD = 56; let y = 56;
    // header
    desenharLogoCard(ctx, _logoCache, PAD+58, y+58, 58, "⚽");
    ctx.textAlign = "left"; ctx.fillStyle = CREAM; ctx.font = "800 44px Arial";
    ctx.fillText((time?.nome||tr("link.card_meu_time")).toUpperCase().slice(0,22), PAD+140, y+50);
    ctx.fillStyle = DIM; ctx.font = "22px Arial";
    const cidade = time?.cidade?.nome ? `${time.cidade.nome} — ${time.cidade.estado||""}` : "";
    ctx.fillText(cidade.slice(0,46), PAD+140, y+92);
    y += 165;

    // chamada
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; rr(W/2-180, y, 360, 56, 28); ctx.fill();
    ctx.fillStyle = "#0B3D2E"; ctx.font = "800 24px Arial"; ctx.fillText(tr("jogos.card_proximo_jogo"), W/2, y+37);
    y += 100;
    ctx.fillStyle = CREAM; ctx.font = "800 60px Arial"; ctx.fillText(tr("jogos.card_dia_de_bola"), W/2, y+20);
    y += 90;

    // confronto
    const emCasa = partida.em_casa === "S";
    const nomeTime = time?.nome || tr("comum.meu_time");
    const nomeAdv = partida.adversario?.nome || tr("comum.adversario");
    const mandante = emCasa ? nomeTime : nomeAdv;
    const visitante = emCasa ? nomeAdv : nomeTime;
    const blocoH = 230;
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, blocoH, 28); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; rr(PAD, y, W-PAD*2, blocoH, 28); ctx.stroke();
    // ajusta texto para caber numa largura (encolhe fonte, depois trunca)
    const caber = (txt, base, maxW, weight="") => {
      let s = base; ctx.font = `${weight}${s}px Arial`;
      while (ctx.measureText(txt).width > maxW && s > 14) { s--; ctx.font = `${weight}${s}px Arial`; }
      if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
      return txt;
    };
    ctx.fillStyle = CREAM; ctx.textAlign = "center";
    ctx.fillText(caber(mandante, 38, 340, "800 "), W*0.27, y+105);
    ctx.fillText(caber(visitante, 38, 340, "800 "), W*0.73, y+105);
    ctx.fillStyle = GOLD; ctx.font = "800 54px Arial"; ctx.fillText("×", W/2, y+118);
    ctx.fillStyle = DIM; ctx.font = "20px Arial";
    ctx.fillText(emCasa?tr("jogos.card_mandante_casa"):tr("jogos.card_visitante"), W*0.27, y+150);
    ctx.fillText(emCasa?tr("jogos.card_visitante"):tr("jogos.card_mandante_casa"), W*0.73, y+150);
    y += blocoH + 34;

    // infos: data, horário, local
    const dt = dataParede(partida.data); // hora da parede (ver convenção no topo)
    const diaSemana = dt ? new Intl.DateTimeFormat(localeAtual(idioma), { weekday:"long", timeZone:"UTC" }).format(dt) : "";
    const dias = [diaSemana];
    const dataTxt = dt ? `${dias[0].charAt(0).toUpperCase()+dias[0].slice(1)}, ${dt.toLocaleDateString(localeAtual(idioma),{day:"2-digit",month:"2-digit",timeZone:"UTC"})}` : tr("link.card_a_definir");
    const horaBase = dt ? dt.toLocaleTimeString(localeAtual(idioma),{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}) : "";
    const horaTxt = dt ? (idioma === "pt" ? horaBase.replace(":","h") : horaBase) : tr("link.card_a_definir");
    const localTxt = partida.campo?.nome || (emCasa ? (cidade||tr("link.card_a_definir")) : tr("jogos.card_fora"));
    const infos = [["📅",tr("link.card_data"),dataTxt],["⏰",tr("link.card_horario"),horaTxt],["📍",tr("link.card_local"),localTxt]];
    infos.forEach(([ic,lbl,val]) => {
      ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 96, 18); ctx.fill();
      ctx.fillStyle = "#0B3D2E"; ctx.beginPath(); ctx.arc(PAD+58, y+48, 32, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PAD+58, y+48, 32, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = CREAM; ctx.font = "30px Arial"; ctx.textAlign = "center"; ctx.fillText(ic, PAD+58, y+59);
      ctx.textAlign = "left";
      ctx.fillStyle = DIM; ctx.font = "19px Arial"; ctx.fillText(lbl, PAD+115, y+38);
      ctx.fillStyle = CREAM; ctx.textAlign = "left"; ctx.fillText(caber(String(val), 32, W-PAD*2-160, "800 "), PAD+115, y+72);
      y += 112;
    });
    y += 8;

    // chamada de presença
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 130, 18); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(PAD, y, W-PAD*2, 130, 18); ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; ctx.font = "800 38px Arial"; ctx.fillText(tr("link.card_voce_vai"), W/2, y+58);
    ctx.fillStyle = CREAM; ctx.font = "22px Arial"; ctx.fillText(tr("link.card_confirme"), W/2, y+96);

    // rodapé
    ctx.fillStyle = CREAM; ctx.font = "800 30px Arial"; ctx.fillText("⚽ NERD DO CAMPO", W/2, H-72);
    ctx.fillStyle = GOLD; ctx.font = "22px Arial"; ctx.fillText("nerddocampo.com.br", W/2, H-38);
    return canvas;
  }

  async function convocar() {
    setGerando(true);
    try {
      const token = await garantirLink();
      const url = urlBase + token;
      const blob = await gerarBlobCard(desenharCard);
      if (!blob) throw new Error(tr("link.erro_imagem"));
      let arquivo = null;
      try { arquivo = new File([blob], `${tr("jogos.arquivo_convocacao")}.png`, { type: "image/png" }); } catch (e) { arquivo = null; }
      const texto = tr("jogos.convocar_texto", { url }) + (partida.link_local && partida.link_local.trim() ? tr("jogos.convocar_texto_local", { local: partida.link_local.trim() }) : "");

      const podeShare = podeCompartilharArquivo(arquivo);
      if (podeShare) {
        // Copia o link agora (o WhatsApp descarta o texto quando há imagem junto).
        let copiou = false;
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); copiou = true; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        // Abre o modal de confirmação: o usuário lê com calma e dispara o share quando quiser.
        setPronto({ arquivo, blob, texto, url, copiou });
      } else {
        // fallback: baixa a imagem e copia o link
        baixarBlob(blob, `${tr("jogos.arquivo_convocacao")}.png`);
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        show && show(tr("link.imagem_baixada"), "success");
      }
    } catch (e) {
      if (e.name !== "AbortError") show && show(tr("link.erro_imagem"), "error");
    } finally { setGerando(false); }
  }

  // Compartilhamento real, disparado pelo botão do modal (no gesto do usuário).
  async function compartilharAgora() {
    if (!pronto) return;
    // Copia o link AGORA, dentro do toque (no iOS, copiar fora do gesto falha silenciosamente).
    let linkCopiado = false;
    if (navigator?.clipboard && pronto.url) {
      try { await navigator.clipboard.writeText(pronto.url); linkCopiado = true; } catch { /* best-effort */ }
    }
    let compartilhou = false;
    try {
      await navigator.share({ files: [pronto.arquivo], text: pronto.texto });
      compartilhou = true;
    } catch (e) {
      if (e && e.name === "AbortError") return; // cancelou: mantém o modal p/ tentar de novo
      // share falhou de verdade: baixa a imagem em vez de sumir em silêncio
      try { if (pronto.blob) baixarBlob(pronto.blob, `${tr("jogos.arquivo_convite")}.png`); } catch (e2) { /* segue p/ aviso */ }
      setPronto(null);
      show && show(tr("link.sem_compartilhar"), "success");
      return;
    }
    setPronto(null);
    if (compartilhou && pronto.url) {
      show && show(linkCopiado ? tr("link.imagem_enviada_copiado") : tr("link.imagem_enviada"), "success");
    }
  }

  // só faz sentido para partida futura (sem placar) e com adversário definido
  if (partida.gols_marcados !== null && partida.gols_marcados !== undefined) return null;
  if (!partida.id_adversario) return null;

  return (
    <>
      <Btn onClick={convocar} disabled={gerando} style={{ fontSize:13, padding:"8px 16px" }}>
        {gerando ? tr("comum.gerando") : tr("jogos.convocar_btn")}
      </Btn>
      {pronto && (
        <Modal title={tr("link.convite_pronto")} onClose={() => setPronto(null)}>
          <div style={{ fontSize:14, color:C.cream, lineHeight:1.6, marginBottom:8 }}>
            {tr("link.convite_pronto_desc")}
          </div>
          <div style={{ background:C.surf2, border:`1px solid ${C.gold}55`, borderRadius:10, padding:"14px 16px", marginBottom:18 }}>
            <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:6 }}>{tr("link.importante")}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>
              {tr("link.importante_desc_antes")}<b>{tr("link.importante_desc_negrito")}</b>{tr("link.importante_desc_depois")}
            </div>
            {pronto.url && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:10 }}>
                <div style={{ flex:1, fontSize:11, color:C.dim, background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{pronto.url}</div>
                <Btn variant="secondary" style={{ fontSize:11, padding:"7px 12px", whiteSpace:"nowrap" }}
                  onClick={async () => { try { await navigator.clipboard.writeText(pronto.url); show && show(tr("link.copiado"), "success"); } catch { show && show(tr("link.erro_copiar_manual"), "error"); } }}>
                  {tr("link.copiar_link")}
                </Btn>
              </div>
            )}
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="secondary" onClick={() => setPronto(null)} style={{ flex:1 }}>{tr("comum.cancelar")}</Btn>
            <Btn onClick={compartilharAgora} style={{ flex:2 }}>{tr("link.compartilhar_agora")}</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

// ── Card de presença genérico (evento ou encontro): imagem + link ──
function CompartilharPresenca({ tipo, idRef, idTime, titulo, data, local, linkLocal, time, show }) {
  const { t: tr, idioma } = useIdioma();
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState(null);
  const { data: links, reload } = useQuery(
    () => (tipo && idRef) ? api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=*&limit=1`) : Promise.resolve([]),
    [tipo, idRef]
  );
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/confirmar?t=` : "/confirmar?t=";

  async function garantirLink() {
    if (links?.[0]?.token) return links[0].token;
    try {
      const existentes = await api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=token&limit=1`);
      if (existentes?.[0]?.token) { reload(); return existentes[0].token; }
    } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
    const token = (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g,"") : (Math.random().toString(36).slice(2)+Date.now().toString(36)));
    const expira = data ? new Date(dataParede(data).getTime() + 16*24*60*60*1000).toISOString() : null; // 16 dias após a data (1 dia original + 15 dias para ajustes pós-jogo)
    try {
      await api.post("link_confirmacao", { token, tipo, id_ref: idRef, id_time: idTime, expira_em: expira });
    } catch(e) {
      const existentes = await api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=token&limit=1`);
      if (existentes?.[0]?.token) { reload(); return existentes[0].token; }
      throw e;
    }
    reload();
    return token;
  }

  async function desenharCard() {
    const W = 1080, H = 1350;
    await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B3D2E"); grad.addColorStop(0.6, "#08321F"); grad.addColorStop(1, "#05130D");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#8FAF9A", SURF = "#103D2A";
    function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

    const ehEvento = tipo === "evento";
    const PAD = 56; let y = 56;
    // header
    desenharLogoCard(ctx, _logoCache, PAD+58, y+58, 58, ehEvento?"🎉":"⚽");
    ctx.textAlign = "left"; ctx.fillStyle = CREAM; ctx.font = "800 44px Arial";
    ctx.fillText((time?.nome||tr("link.card_meu_time")).toUpperCase().slice(0,22), PAD+140, y+50);
    ctx.fillStyle = DIM; ctx.font = "22px Arial";
    const cidade = time?.cidade?.nome ? `${time.cidade.nome} — ${time.cidade.estado||""}` : "";
    ctx.fillText(cidade.slice(0,46), PAD+140, y+92);
    y += 175;

    // tag + título
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; rr(W/2-200, y, 400, 56, 28); ctx.fill();
    ctx.fillStyle = "#0B3D2E"; ctx.font = "800 24px Arial";
    ctx.fillText(ehEvento ? tr("link.card_evento") : tr("link.card_encontro"), W/2, y+37);
    y += 110;
    // título (nome do evento, ou "Bora jogar!" para encontro)
    ctx.fillStyle = CREAM; ctx.font = "800 58px Arial";
    const tituloShow = (titulo && titulo.trim()) ? titulo.trim() : (ehEvento ? tr("link.card_titulo_evento") : tr("link.card_titulo_encontro"));
    // quebra título em até 2 linhas se longo
    const palavras = tituloShow.split(" "); let linha = "", linhas = [];
    palavras.forEach(p => { const teste = linha ? linha+" "+p : p; if (teste.length > 18 && linha) { linhas.push(linha); linha = p; } else linha = teste; });
    if (linha) linhas.push(linha);
    linhas.slice(0,2).forEach((l,i) => { ctx.fillText(l, W/2, y + i*64); });
    y += linhas.slice(0,2).length*64 + 30;

    // infos: data, (hora), (local)
    const dt = dataParede(data); // hora da parede (ver convenção no topo)
    const temHora = data && String(data).length > 10; // TIMESTAMPTZ tem hora; DATE não
    const diaSemana = dt ? new Intl.DateTimeFormat(localeAtual(idioma), { weekday:"long", timeZone:"UTC" }).format(dt) : "";
    const dataTxt = dt ? `${diaSemana.charAt(0).toUpperCase()+diaSemana.slice(1)}, ${dt.toLocaleDateString(localeAtual(idioma),{day:"2-digit",month:"2-digit",timeZone:"UTC"})}` : tr("link.card_a_definir");
    const infos = [["📅",tr("link.card_data"),dataTxt]];
    if (temHora && dt) { const hb = dt.toLocaleTimeString(localeAtual(idioma),{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}); infos.push(["⏰",tr("link.card_horario"), idioma === "pt" ? hb.replace(":","h") : hb]); }
    if (local && local.trim()) infos.push(["📍",tr("link.card_local"), local.trim()]);

    const caber = (txt, base, maxW, weight="") => {
      let s = base; ctx.font = `${weight}${s}px Arial`;
      while (ctx.measureText(txt).width > maxW && s > 14) { s--; ctx.font = `${weight}${s}px Arial`; }
      if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
      return txt;
    };
    infos.forEach(([ic,lbl,val]) => {
      ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 100, 18); ctx.fill();
      ctx.fillStyle = "#0B3D2E"; ctx.beginPath(); ctx.arc(PAD+60, y+50, 34, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PAD+60, y+50, 34, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = CREAM; ctx.font = "32px Arial"; ctx.textAlign = "center"; ctx.fillText(ic, PAD+60, y+62);
      ctx.textAlign = "left";
      ctx.fillStyle = DIM; ctx.font = "20px Arial"; ctx.fillText(lbl, PAD+120, y+40);
      ctx.fillStyle = CREAM; ctx.textAlign = "left"; ctx.fillText(caber(String(val), 34, W-PAD*2-170, "800 "), PAD+120, y+76);
      y += 120;
    });
    y += 20;

    // chamada de presença
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 140, 18); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(PAD, y, W-PAD*2, 140, 18); ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; ctx.font = "800 40px Arial"; ctx.fillText(tr("link.card_voce_vai"), W/2, y+62);
    ctx.fillStyle = CREAM; ctx.font = "24px Arial"; ctx.fillText(tr("link.card_confirme"), W/2, y+104);

    // rodapé
    ctx.fillStyle = CREAM; ctx.font = "800 30px Arial"; ctx.fillText("⚽ NERD DO CAMPO", W/2, H-72);
    ctx.fillStyle = GOLD; ctx.font = "22px Arial"; ctx.fillText("nerddocampo.com.br", W/2, H-38);
    return canvas;
  }

  async function compartilhar() {
    setGerando(true);
    try {
      const token = await garantirLink();
      const url = urlBase + token;
      const blob = await gerarBlobCard(desenharCard);
      if (!blob) throw new Error(tr("link.erro_imagem"));
      let arquivo = null;
      try { arquivo = new File([blob], "convite-nerd-do-campo.png", { type: "image/png" }); } catch (e) { arquivo = null; }
      const texto = `${tr("link.texto_compartilhar")}\n${url}` + (linkLocal && linkLocal.trim() ? `\n\n${tr("link.texto_local", { local: linkLocal.trim() })}` : "");
      const podeShare = podeCompartilharArquivo(arquivo);
      if (podeShare) {
        let copiou = false;
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); copiou = true; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        setPronto({ arquivo, blob, texto, url, copiou });
      } else {
        baixarBlob(blob, "convite-nerd-do-campo.png");
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        show && show(tr("link.imagem_baixada"), "success");
      }
    } catch (e) {
      if (e.name !== "AbortError") show && show(tr("link.erro_imagem"), "error");
    } finally { setGerando(false); }
  }

  async function compartilharAgora() {
    if (!pronto) return;
    // Copia o link AGORA, dentro do toque (no iOS, copiar fora do gesto falha silenciosamente).
    let linkCopiado = false;
    if (navigator?.clipboard && pronto.url) {
      try { await navigator.clipboard.writeText(pronto.url); linkCopiado = true; } catch { /* best-effort */ }
    }
    let compartilhou = false;
    try {
      await navigator.share({ files: [pronto.arquivo], text: pronto.texto });
      compartilhou = true;
    } catch (e) {
      if (e && e.name === "AbortError") return; // cancelou: mantém o modal p/ tentar de novo
      // share falhou de verdade: baixa a imagem em vez de sumir em silêncio
      try { if (pronto.blob) baixarBlob(pronto.blob, `${tr("jogos.arquivo_convite")}.png`); } catch (e2) { /* segue p/ aviso */ }
      setPronto(null);
      show && show(tr("link.sem_compartilhar"), "success");
      return;
    }
    setPronto(null);
    if (compartilhou && pronto.url) {
      show && show(linkCopiado ? tr("link.imagem_enviada_copiado") : tr("link.imagem_enviada"), "success");
    }
  }

  return (
    <>
      <Btn onClick={compartilhar} disabled={gerando} style={{ fontSize:13, padding:"8px 16px" }}>
        {gerando ? tr("link.gerando") : tr("link.compartilhar_convite")}
      </Btn>
      {pronto && (
        <Modal title={tr("link.convite_pronto")} onClose={() => setPronto(null)}>
          <div style={{ fontSize:14, color:C.cream, lineHeight:1.6, marginBottom:8 }}>
            {tr("link.convite_pronto_desc")}
          </div>
          <div style={{ background:C.surf2, border:`1px solid ${C.gold}55`, borderRadius:10, padding:"14px 16px", marginBottom:18 }}>
            <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:6 }}>{tr("link.importante")}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>
              {tr("link.importante_desc_antes")}<b>{tr("link.importante_desc_negrito")}</b>{tr("link.importante_desc_depois")}
            </div>
            {pronto.url && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:10 }}>
                <div style={{ flex:1, fontSize:11, color:C.dim, background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{pronto.url}</div>
                <Btn variant="secondary" style={{ fontSize:11, padding:"7px 12px", whiteSpace:"nowrap" }}
                  onClick={async () => { try { await navigator.clipboard.writeText(pronto.url); show && show(tr("link.copiado"), "success"); } catch { show && show(tr("link.erro_copiar_manual"), "error"); } }}>
                  {tr("link.copiar_link")}
                </Btn>
              </div>
            )}
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="secondary" onClick={() => setPronto(null)} style={{ flex:1 }}>{tr("comum.cancelar")}</Btn>
            <Btn onClick={compartilharAgora} style={{ flex:2 }}>{tr("link.compartilhar_agora")}</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

// ── Lançamento simples de gols/assistências (modo simples) ──
// REGRA 8: jogador 0 só registra gol contra do adversário (a nosso favor).
// REGRA 11: se a participação 0 não existir (partida importada/antiga), ela
// é criada sob demanda ao adicionar a linha — nunca fica indisponível.
// Edita participacao.gols / .assistencias por jogador; jogador 0 só edita
// gols_contra (sem período/minuto neste modo — REGRA 7 vale no detalhado).
function GolsSimples({ partida, participacoes, jogadores, readOnly, show, onMudou }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [salvandoId, setSalvandoId] = useState(null);
  // a participação do jogador 0 não vem na query de escalação (que filtra
  // id_jogador>0), então buscamos à parte. Normalmente já existe (criação
  // manual/importação/trigger); se não existir, criamos sob demanda abaixo.
  const { data: zeroData, reload: reloadZero } = useQuery(
    () => api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=eq.0&select=*&limit=1`),
    [partida.id_partida]
  );
  const partZero = zeroData?.[0];
  const [mostrarZero, setMostrarZero] = useState(false);
  // revela a linha automaticamente se já houver gol contra registrado
  useEffect(() => { if (Number(partZero?.gols_contra || 0) > 0) setMostrarZero(true); }, [partZero]);

  // mapa de jogador para exibir nome/camisa
  const mapaJog = {};
  (jogadores || []).forEach(j => { mapaJog[j.id_jogador] = j; });

  // participações reais (jogadores)
  const reais = (participacoes || []).filter(p => p.id_jogador > 0);

  function nomeDe(p) {
    const j = mapaJog[p.id_jogador];
    return j ? (j.apelido || j.nome) : tr("comum.jogador_n", { n: p.id_jogador });
  }

  async function salvarCampo(p, campo, valor) {
    setSalvandoId(p.id_participacao + campo);
    try {
      await api.patch(`participacao?id_participacao=eq.${p.id_participacao}`, { [campo]: Number(valor)||0 });
      if (onMudou) onMudou();
      reloadZero();
    } catch (e) { show(tr("comum.erro_salvar_detalhe", { msg: e.message }), "error"); }
    finally { setSalvandoId(null); }
  }

  const [criandoZero, setCriandoZero] = useState(false);
  // "Adicionar gol contra a nosso favor": revela a linha; se a participação
  // do jogador 0 ainda não existe, cria agora (REGRA 11 sob demanda).
  async function adicionarGolContra() {
    if (partZero) { setMostrarZero(true); return; }
    setCriandoZero(true);
    try {
      await garantirParticipacaoJogadorZero(partida.id_partida);
      await reloadZero();
      setMostrarZero(true);
    } catch (e) { show(tr("jogos.erro_criar_linha_gol_contra", { msg: e.message }), "error"); }
    finally { setCriandoZero(false); }
  }
  async function removerGolContra() {
    if (!partZero) return;
    if (!(await confirmar(tr("jogos.zerar_gol_contra_confirma"), { perigoso:true, textoOk:tr("jogos.zerar") }))) return;
    try {
      await api.patch(`participacao?id_participacao=eq.${partZero.id_participacao}`, { gols_contra: 0 });
      setMostrarZero(false);
      reloadZero();
      if (onMudou) onMudou();
    } catch (e) { show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  const NumInput = ({ p, campo, valor, rotulo }) => (
    <input type="number" min="0" step="1" disabled={readOnly} defaultValue={valor || 0} aria-label={rotulo}
      key={`${p.id_participacao}-${campo}-${valor}`}
      onBlur={e => { const n = Number(e.target.value)||0; if (n !== (Number(valor)||0)) salvarCampo(p, campo, n); }}
      style={{ width:54, textAlign:"center", background: readOnly?C.bg:C.surf2, border:`1px solid ${C.border}`,
        borderRadius:6, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"6px 4px" }}/>
  );

  return (
    <Card style={{ padding:"20px 24px" }}>
      {dialogo}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:8 }}>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700 }}>
          {tr("jogos.gols_assist_titulo")}
        </div>
        {!readOnly && !mostrarZero && (
          <Btn variant="secondary" onClick={adicionarGolContra} disabled={criandoZero} style={{ fontSize:12 }}>
            {criandoZero ? tr("jogos.criando_linha") : tr("jogos.add_gol_contra_favor")}
          </Btn>
        )}
      </div>

      {reais.length === 0 && !(partZero && mostrarZero) ? (
        <div style={{ color:C.dim, fontSize:13 }}>{tr("jogos.gols_simples_vazio")}</div>
      ) : (
        <div style={{ overflowX:"auto" }}>
          <table style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              <th style={{ padding:"8px 12px", textAlign:"left", fontSize:11, textTransform:"uppercase", color:C.dim, fontWeight:700 }}>{tr("comum.jogador")}</th>
              <th style={{ padding:"8px 12px", textAlign:"center", fontSize:11, textTransform:"uppercase", color:C.dim, fontWeight:700 }}>{tr("comum.gols")}</th>
              <th style={{ padding:"8px 12px", textAlign:"center", fontSize:11, textTransform:"uppercase", color:C.dim, fontWeight:700 }}>{tr("comum.assist_curta")}</th>
            </tr></thead>
            <tbody>
              {reais.map((p, i) => (
                <tr key={p.id_participacao} style={{ background: i%2===0?C.surface:C.bg }}>
                  <td style={{ padding:"8px 12px", color:C.cream, fontWeight:600 }}>
                    {nomeDe(p)}{mapaJog[p.id_jogador]?.camisa ? <span style={{ color:C.dim, fontWeight:400 }}> · #{mapaJog[p.id_jogador].camisa}</span> : ""}
                  </td>
                  <td style={{ padding:"8px 12px", textAlign:"center" }}><NumInput p={p} campo="gols" valor={p.gols} rotulo={tr("jogos.gols_de_aria", { nome: nomeDe(p) })} /></td>
                  <td style={{ padding:"8px 12px", textAlign:"center" }}><NumInput p={p} campo="assistencias" valor={p.assistencias} rotulo={tr("jogos.assist_de_aria", { nome: nomeDe(p) })} /></td>
                </tr>
              ))}
              {/* Linha do gol contra a nosso favor (jogador 0), só a coluna de gol contra */}
              {partZero && mostrarZero && (
                <tr style={{ background: C.gold+"11" }}>
                  <td style={{ padding:"8px 12px", color:C.win, fontWeight:700 }}>
                    {tr("jogos.gol_contra_favor")}
                    {!readOnly && <button onClick={removerGolContra} aria-label={tr("jogos.remover_linha_gol_contra_aria")} style={{ marginLeft:8, background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:13 }}>✕</button>}
                  </td>
                  <td style={{ padding:"8px 12px", textAlign:"center" }}><NumInput p={partZero} campo="gols_contra" valor={partZero.gols_contra} rotulo={tr("jogos.gol_contra_favor_aria")} /></td>
                  <td style={{ padding:"8px 12px", textAlign:"center", color:C.dim }}>—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize:11, color:C.dim, marginTop:10 }}>
        {tr("jogos.gols_simples_nota")}
      </div>
    </Card>
  );
}


function FichaPartida({ partida: p0, onVoltar, readOnly, idTime, temporada }) {
  const { t: tr, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [partida, setPartida] = useState(p0);
  const [editDados, setEditDados] = useState(null); // {data, hora, id_campo, link_local} quando editando
  async function salvarDadosPartida() {
    if (!editDados.data) { show(tr("jogos.informe_data"), "error"); return; }
    if (!linkLocalValido(editDados.link_local)) { show(tr("comum.link_invalido_recebido", { link: String(editDados.link_local).slice(0,60) }), "error"); return; }
    try {
      // REGRA 10 (também na edição): não colidir com outra partida do TIME
      // (qualquer temporada) na mesma data. Exclui a própria partida; se
      // esta está cancelada, ela não ocupa o dia e a edição é livre.
      if (partida.cancelada !== "S") {
        const ocupante = await partidaMesmaDataDoTime({ idTime, idTemporada: partida.id_temporada, dataDia: editDados.data, excluirIds: [partida.id_partida] });
        if (ocupante) {
          show(mensagemPartidaMesmaData(ocupante, partida.id_temporada, tr), "error");
          return;
        }
      }
      const novaData = montarDataHoraUTC(editDados.data, editDados.hora || "12:00");
      const body = {
        data: novaData,
        id_campo: editDados.id_campo ? Number(editDados.id_campo) : null,
        link_local: normalizarLink(editDados.link_local),
      };
      await api.patch(`partida?id_partida=eq.${partida.id_partida}`, body);
      setPartida(u => ({ ...u, ...body }));
      setEditDados(null);
      show(tr("jogos.dados_atualizados"));
    } catch (e) { show(e.message, "error"); }
  }
  const { toast, show, close } = useToast();

  const { data: jogadores }     = useQuery(() => idTime ? api.get(`jogador?id_jogador=gt.0&id_time=eq.${idTime}&select=*,posicao(nome)&order=camisa.asc`) : Promise.resolve([]), [idTime]);
  // Meu time: tipo, raio padrão e coordenadas da cidade-sede — declarado ANTES das queries que usam meuTipoTime (evita TDZ no bundle de produção)
  const { data: meuTimeData } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_time,nome,id_tipo_time,id_subtipo,modo_gol,raio_busca_km,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,cidade:id_cidade_sede(nome,estado,latitude,longitude)&limit=1`) : Promise.resolve([]), [idTime]);
  const meuTime = meuTimeData?.[0];
  const meuTipoTime = meuTime?.id_tipo_time;
  const meuTipoPosicoes = meuTime?.id_subtipo || meuTime?.id_tipo_time; // posições vêm do subtipo na turma
  const minhaCidade = meuTime?.cidade; // {nome, estado, latitude, longitude}
  const { data: _posicoesFicha } = useQuery(() => meuTipoPosicoes ? api.get(`posicao?id_tipo_time=eq.${meuTipoPosicoes}&select=*&order=ordem.asc`) : Promise.resolve([]), [meuTipoPosicoes]);
  const posicoes = posicoesSelecionaveis(_posicoesFicha);
  // Limite de titulares: o do time; se vazio, o da modalidade (subtipo/tipo).
  const { data: _tipoTitData } = useQuery(() => meuTipoPosicoes ? api.get(`tipo_time?id_tipo_time=eq.${meuTipoPosicoes}&select=numero_titulares&limit=1`) : Promise.resolve([]), [meuTipoPosicoes]);
  const limiteTitularesFicha = limiteTitularesValido(meuTime?.numero_titulares) ?? limiteTitularesValido(_tipoTitData?.[0]?.numero_titulares);
  const { data: advsFicha } = useQuery(() => idTime ? api.get(`adversario?id_time=eq.${idTime}&select=id_adversario,nome&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const { data: camposFicha } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo,nome,link_local&order=nome.asc`) : Promise.resolve([]), [idTime]);
  // Raio ajustável na tela (inicia com o padrão do time; ajuste é temporário, não salva)
  const [raioKm, setRaioKm] = useState(null);
  useEffect(() => { if (meuTime?.raio_busca_km != null && raioKm === null) setRaioKm(meuTime.raio_busca_km); }, [meuTime]);
  // Buscar times disponíveis na mesma data (partida em branco, público, mesmo tipo)
  const dataPartida = partida.data ? partida.data.split("T")[0] : null;
  const semAdversario = !(partida.id_adversario); // partida "procurando" se não tem adversário
  // A ordem dos blocos acompanha o estado: antes do jogo, convocar; depois, lançar placar/escalação/gols
  const jaAconteceu = partida.data ? dataParede(partida.data) < agoraParede() : false;
  const [verProcurando, setVerProcurando] = useState(false); // botão: ver times procurando jogo mesmo com adversário definido
  const mostrarDisponiveis = (semAdversario || verProcurando) && !!dataPartida;
  const { data: disponiveis, loading: loadingDisp } = useQuery(
    () => mostrarDisponiveis
      ? api.get(`partida?id_adversario=is.null&cancelada=eq.N&data=gte.${dataPartida}T00:00:00&data=lte.${dataPartida}T23:59:59&select=id_partida,data,temporada(id_time,time(id_time,nome,escudo_url,telefone,resp_redes_sociais,marca_jogos,data_fundacao,publico,destaque,id_tipo_time,cidade:id_cidade_sede(nome,estado,latitude,longitude),campo:id_campo(nome)))`)
      : Promise.resolve([]),
    [mostrarDisponiveis, dataPartida]
  );
  const [modalAdv, setModalAdv] = useState(false);
  const [advSel, setAdvSel] = useState("");
  const [savingAdv, setSavingAdv] = useState(false);
  const { data: participacoes, reload: reloadPart } = useQuery(
    () => api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=*,jogador(nome,apelido,camisa,foto_url),posicao(nome,id_posicao,id_posicao_pai,ordem)&order=camisa.asc`),
    [partida.id_partida]
  );
  // Esquema tático dos titulares (ex: 4-4-2), pela posição cadastrada nesta partida.
  const mapaPosicoes = {};
  [...(_posicoesFicha || []), ...(posicoes || [])].forEach(p => { mapaPosicoes[p.id_posicao] = p; });
  const esquemaTatico = calcularEsquema(participacoes, mapaPosicoes);
  const { data: gols, reload: reloadGols } = useQuery(
    () => api.get(`gol?select=*,participacao!inner(id_partida,id_jogador,jogador(nome,apelido)),jogador(nome,apelido)&participacao.id_partida=eq.${partida.id_partida}&order=periodo.asc,minuto.asc`),
    [partida.id_partida]
  );
  const idTimeP = idTime; // recebido por prop (filtrado pelo usuário logado)
  const { data: tiposMovP } = useQuery(() => idTimeP ? api.get(`tipo_movimento?id_time=eq.${idTimeP}&status=eq.Ativo&select=*&order=descricao.asc`) : Promise.resolve([]), [idTimeP]);
  const { data: movsPartida, reload: reloadMovsP } = useQuery(
    () => partida?.id_partida ? api.get(`movimento_caixa?origem=eq.partida&id_partida=eq.${partida.id_partida}&select=*,tipo_movimento(descricao)&order=id_movimento.asc`) : Promise.resolve([]),
    [partida.id_partida]
  );
  const [modalMovP, setModalMovP] = useState(false);
  const [formMovP, setFormMovP] = useState({});
  const [savingMovP, setSavingMovP] = useState(false);

  const [savingPlacar, setSavingPlacar] = useState(false);
  const [placar, setPlacar] = useState({ gols_marcados: p0.gols_marcados ?? "", gols_sofridos: p0.gols_sofridos ?? "" });
  const [modalEscalacao, setModalEscalacao] = useState(false);
  const [modalSubst, setModalSubst] = useState(null); // {sai, entra, minuto, erro, salvando}
  const [modalGol, setModalGol] = useState(false);
  const [editGol, setEditGol] = useState(null);

  async function salvarPlacar() {
    // Placar vazio NÃO é 0x0: Number("") vira 0 e a partida pendente fechava
    // como empate sem ninguém decidir. Vazio dos dois lados só salva como
    // empate com confirmação explícita; um lado só vazio é erro de digitação.
    const gmVazio = placar.gols_marcados === "" || placar.gols_marcados === null || placar.gols_marcados === undefined;
    const gsVazio = placar.gols_sofridos === "" || placar.gols_sofridos === null || placar.gols_sofridos === undefined;
    if (gmVazio !== gsVazio) { show(tr("jogos.placar_um_lado"), "error"); return; }
    if (gmVazio && gsVazio) {
      if (!(await confirmar(tr("jogos.placar_vazio_empate_confirma"), { textoOk: tr("jogos.salvar_empate_00") }))) return;
    }
    // REGRA 9 (parte 2): MENOS titulares que o parametrizado — inclusive
    // ZERO — só salva o placar com confirmação explícita.
    const numeroTitulares = limiteTitularesFicha;
    if (numeroTitulares) {
      const titularesEscalados = (participacoes || []).filter(p => p.titular === "S" && p.id_jogador > 0).length;
      if (titularesEscalados > numeroTitulares) {
        if (!(await confirmar(tr("jogos.titulares_mais_confirma", { atuais: titularesEscalados, limite: numeroTitulares }), { textoOk:tr("jogos.salvar_assim_mesmo") }))) return;
      }
      if (titularesEscalados < numeroTitulares) {
        const texto = titularesEscalados === 0
          ? tr("jogos.titulares_zero_confirma", { limite: numeroTitulares })
          : tr("jogos.titulares_menos_confirma", { atuais: titularesEscalados, limite: numeroTitulares });
        if (!(await confirmar(texto, { textoOk:tr("jogos.salvar_assim_mesmo") }))) return;
      }
    }
    const gm=gmVazio?0:Number(placar.gols_marcados), gs=gsVazio?0:Number(placar.gols_sofridos);
    if(!Number.isInteger(gm)||!Number.isInteger(gs)||gm<0||gs<0){show(tr("jogos.placar_inteiro"),"error");return;}
    const somaGols=(participacoes||[]).reduce((sum,x)=>sum+(x.gols||0),0)+(gols||[]).length;
    const somaContra=(participacoes||[]).reduce((sum,x)=>sum+(x.gols_contra||0),0);
    if((somaGols>0&&somaGols!==gm)||(somaContra>0&&somaContra!==gs)){
      if(!(await confirmar(tr("jogos.placar_nao_bate_confirma", { gm, gs, soma: somaGols, contra: somaContra ? tr("jogos.placar_nao_bate_contra", { n: somaContra }) : "" }),{textoOk:tr("jogos.salvar_assim_mesmo")}))) return;
    }
    setSavingPlacar(true);
    try {
      await api.patch(`partida?id_partida=eq.${partida.id_partida}`, {
        gols_marcados: gm,
        gols_sofridos: gs,
      });
      setPlacar({ gols_marcados: gm, gols_sofridos: gs });
      setPartida(u => ({ ...u, gols_marcados: gm, gols_sofridos: gs }));
      show(tr("jogos.placar_salvo"));
    } catch (e) { show(e.message, "error"); }
    finally { setSavingPlacar(false); }
  }

  async function cancelarPartida() {
    if (!(await confirmar(tr("jogos.cancelar_partida_confirma"), { perigoso:true, textoOk:tr("jogos.sim_cancelar") }))) return;
    try {
      await api.patch(`partida?id_partida=eq.${partida.id_partida}`, { cancelada: "S" });
      setPartida(u => ({ ...u, cancelada: "S" }));
      show(tr("jogos.partida_cancelada_msg"));
    } catch (e) { show(e.message, "error"); }
  }

  async function definirAdversario() {
    const novoId = advSel ? Number(advSel) : null;
    const temPlacar = (partida.gols_marcados !== null && partida.gols_marcados !== undefined);
    // Ao remover adversário de partida com placar/gols, avisar que tudo será apagado
    if (!novoId && temPlacar) {
      if (!(await confirmar(tr("jogos.remover_adv_com_placar_confirma"), { perigoso:true, textoOk:tr("jogos.apagar_continuar") }))) return;
    }
    setSavingAdv(true);
    try {
      if (novoId) {
        // Definir/trocar adversário (não mexe em placar/escalação)
        await api.patch(`partida?id_partida=eq.${partida.id_partida}`, { id_adversario: novoId });
        const adv = (advsFicha || []).find(a => String(a.id_adversario) === String(advSel));
        setPartida(u => ({ ...u, id_adversario: novoId, adversario: adv ? { nome: adv.nome } : u.adversario }));
        show(tr("jogos.adversario_definido"));
      } else {
        // Remover adversário: apaga gols + participações + zera placar e remove o campo
        const parts = await api.get(`participacao?id_partida=eq.${partida.id_partida}&select=id_participacao`);
        const ids = (parts || []).map(p => p.id_participacao);
        if (ids.length) {
          // 1) deletar gols dessas participações
          await api.delete(`gol?id_participacao=in.(${ids.join(",")})`, { permitirZero:true });
          // 2) deletar as participações
          await api.delete(`participacao?id_partida=eq.${partida.id_partida}`, { permitirZero:true });
        }
        // 3) zerar adversário, placar, campo e link da partida (o link vem do campo)
        await api.patch(`partida?id_partida=eq.${partida.id_partida}`, {
          id_adversario: null, id_campo: null, gols_marcados: null, gols_sofridos: null, link_local: null,
        });
        setPartida(u => ({ ...u, id_adversario: null, adversario: null, id_campo: null, gols_marcados: null, gols_sofridos: null, link_local: null }));
        setPlacar({ gols_marcados: "", gols_sofridos: "" });
        show(tr("jogos.adversario_removido"));
      }
      setModalAdv(false); setAdvSel("");
    } catch (e) { show(e.message, "error"); }
    finally { setSavingAdv(false); }
  }

  async function removerGol(id_gol) {
    if (!(await confirmar(tr("jogos.remover_gol_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try {
      await api.delete(`gol?id_gol=eq.${id_gol}`);
      show(tr("jogos.gol_removido")); reloadGols();
    } catch (e) { show(e.message, "error"); }
  }

  function abrirMovP() {
    setFormMovP({ id_tipo_movimento:"", valor:"", data_movimento: (partida.data ? partida.data.split("T")[0] : hojeLocalYMD()), observacao:"" });
    setModalMovP(true);
  }
  async function salvarMovP() {
    const tipo = (tiposMovP||[]).find(tp => String(tp.id_tipo_movimento)===String(formMovP.id_tipo_movimento));
    if (!tipo) { show(tr("eventos.selecione_tipo"), "error"); return; }
    if (!formMovP.valor || Number(formMovP.valor)<=0) { show(tr("eventos.valor_valido"), "error"); return; }
    setSavingMovP(true);
    try {
      await api.post(`movimento_caixa`, {
        id_time: idTimeP, id_tipo_movimento: tipo.id_tipo_movimento, natureza: tipo.natureza,
        valor: Number(formMovP.valor), data_movimento: formMovP.data_movimento,
        observacao: formMovP.observacao||null, origem:"partida", id_partida: partida.id_partida,
        registrado_por: emailUsuarioLogado(),
      });
      show(tr("eventos.lancamento_adicionado")); setModalMovP(false); reloadMovsP();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
    finally { setSavingMovP(false); }
  }
  async function removerMovP(m) {
    if (!(await confirmar(tr("eventos.remover_lancamento_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`); show(tr("comum.removido")); reloadMovsP(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  async function removerParticipacao(id) {
    if (!(await confirmar(tr("jogos.remover_jogador_partida_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try {
      await api.delete(`participacao?id_participacao=eq.${id}`);
      show(tr("jogos.jogador_removido")); reloadPart();
    } catch (e) { show(e.message, "error"); }
  }

  const res = resultado(partida);
  const cancelada = partida.cancelada === "S";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Toast {...(toast || { msg: null })} onClose={close} />
      {dialogo}

      {/* Cabeçalho da partida */}
      <Card style={{ padding: "20px 24px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 12, color: C.dim, marginBottom: 4 }}>{fmtData(partida.data)} · {fmtHora(partida.data)} · {partida.em_casa === "S" ? tr("jogos.em_casa") : tr("jogos.fora")}</div>
            {partida.id_adversario ? (
              <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {partida.adversario?.nome || tr("comum.adversario")}
                {!readOnly && <button onClick={() => { setAdvSel(String(partida.id_adversario || "")); setModalAdv(true); }} title={tr("jogos.trocar_remover_adv_title")} style={{ background: "none", border: `1px solid ${C.border}`, color: C.dim, borderRadius: 6, padding: "2px 8px", fontFamily: "inherit", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{tr("jogos.alterar")}</button>}
              </div>
            ) : (
              <div style={{ marginBottom: 6 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: C.gold }}>{tr("jogos.procurando_adversario")}</div>
                {!readOnly && <button onClick={() => { setAdvSel(""); setModalAdv(true); }} style={{ marginTop: 6, background: "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "4px 12px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{tr("jogos.definir_adversario_btn")}</button>}
              </div>
            )}
            <div style={{ fontSize: 13, color: C.dim }}>🏟️ {partida.campo?.nome || (partida.id_campo ? p0.campo?.nome : "")}</div>
            {partida.observacoes && <div style={{ fontSize: 13, color: C.dim, marginTop: 4 }}>📝 {partida.observacoes}</div>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
            <Badge label={res.label} cor={res.cor} />
            {esquemaTatico && (
              <div title={tr("jogos.esquema_title")} style={{ background: C.surf2, border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "4px 12px", fontSize: 14, fontWeight: 800, letterSpacing: "2px" }}>
                {esquemaTatico}
              </div>
            )}
            {!cancelada && (
              <CompartilharResultado partida={partida} gols={gols} jogadores={jogadores} time={meuTimeData?.[0]} temporada={temporada} idTime={idTime} show={show}/>
            )}
            {!cancelada && !readOnly && (
              <Btn variant="secondary" style={{ fontSize: 11, padding: "6px 12px" }} onClick={()=>setEditDados({ data: dataDeTS(partida.data), hora: horaDeTS(partida.data), id_campo: partida.id_campo ? String(partida.id_campo) : "", link_local: partida.link_local || "" })}>{tr("jogos.editar_dados_btn")}</Btn>
            )}
          </div>
        </div>
      </Card>

      {/* Botão: ver times procurando jogo nesta data (quando a partida JÁ tem adversário) */}
      {!cancelada && !semAdversario && dataPartida && (
        <button onClick={() => setVerProcurando(v => !v)}
          style={{ alignSelf: "flex-start", background: verProcurando ? C.surf2 : "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "8px 14px", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          {verProcurando ? tr("jogos.ocultar_times_procurando") : tr("jogos.ver_times_procurando")}
        </button>
      )}

      {/* Link de confirmação de presença + convite para o WhatsApp (antes do jogo: primeira ação da tela) */}
      {!cancelada && !jaAconteceu && (
        <Card style={{ background:C.surf2, display:"flex", flexDirection:"column", gap:14 }}>
          <LinkConfirmacao tipo="partida" idRef={partida.id_partida} idTime={idTime} dataRef={partida.data} show={show} embutido readOnly={readOnly} />
          {!readOnly && <ConvocarPartida partida={partida} time={meuTimeData?.[0]} idTime={idTime} show={show}/>}
        </Card>
      )}

      {/* Placar */}
      {!cancelada && (
        <Card style={{ padding: "20px 24px" }}>
          <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 16 }}>{tr("jogos.placar_final")}</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
            <Input label={tr("jogos.gols_marcados_label")} type="number" min="0" value={placar.gols_marcados}
              onChange={e => setPlacar(p => ({ ...p, gols_marcados: e.target.value }))} style={{ width: 140 }} />
            <div style={{ fontSize: 28, fontWeight: 800, color: C.dim, marginBottom: 2 }}>×</div>
            <Input label={tr("jogos.gols_sofridos_label")} type="number" min="0" value={placar.gols_sofridos}
              onChange={e => setPlacar(p => ({ ...p, gols_sofridos: e.target.value }))} style={{ width: 140 }} />
            <Btn onClick={salvarPlacar} disabled={savingPlacar}>
              {savingPlacar ? tr("comum.salvando") : tr("jogos.salvar_placar")}
            </Btn>
          </div>
        </Card>
      )}

      {/* Escalação */}
      {!cancelada && (
        <Card style={{ padding: "20px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>
              {tr((participacoes || []).length === 1 ? "jogos.escalacao_titulo_sing" : "jogos.escalacao_titulo_plur", { n: (participacoes || []).length })}
            </div>
            <Btn onClick={() => setModalEscalacao(true)}>{tr("jogos.add_jogador_btn")}</Btn>
          </div>
          {(participacoes || []).length === 0
            ? <div style={{ color: C.dim, fontSize: 13 }}>{tr("jogos.nenhum_jogador_add")}</div>
            : (
              <div style={{ overflowX: "auto" }}>
                <table className="tabela-cards" style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: C.surf2 }}>
                      {[["#", null], [tr("comum.jogador"), null], [tr("jogos.col_posicao"), null], [tr("jogos.col_titular"), null], [tr("jogos.col_capitao"), null], ["🟨", tr("jogos.col_amarelo_title")], ["🟥", tr("jogos.col_vermelho_title")], [tr("jogos.badge_gc"), tr("jogos.col_gc_title")], ["", null]].map(([h, tit], hi) => (
                        <th key={hi} title={tit || undefined} style={{ padding: "10px 12px", textAlign: "left", fontSize: 11, color: C.dim, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(participacoes || []).map((pa, i) => (
                      <tr key={pa.id_participacao} style={{ background: i % 2 === 0 ? C.surface : C.bg }}>
                        <td data-label="#" style={{ padding: "10px 12px" }}><CamisaCell pa={pa} reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td className="td-titulo" style={{ padding: "10px 12px", fontWeight: 700 }}>{pa.jogador?.apelido || pa.jogador?.nome}</td>
                        <td data-label={tr("jogos.col_posicao")} style={{ padding: "10px 12px" }}><PosicaoCell pa={pa} posicoes={posicoes} reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td data-label={tr("jogos.col_titular")} style={{ padding: "10px 12px", textAlign: "center" }}><ToggleCell pa={pa} field="titular" reload={reloadPart} show={show} idTime={idTime} limiteTitulares={limiteTitularesFicha} titularesAtuais={(participacoes||[]).filter(x=>x.titular==="S"&&x.id_jogador>0).length} /></td>
                        <td data-label={tr("jogos.col_capitao")} style={{ padding: "10px 12px", textAlign: "center" }}><ToggleCell pa={pa} field="capitao" reload={reloadPart} show={show} exclusivo /></td>
                        <td data-label="🟨" style={{ padding: "10px 12px", textAlign: "center" }}><NumCell pa={pa} field="cartao_amarelo" reload={reloadPart} show={show} /></td>
                        <td data-label="🟥" style={{ padding: "10px 12px", textAlign: "center" }}><NumCell pa={pa} field="cartao_vermelho" reload={reloadPart} show={show} /></td>
                        <td data-label={tr("jogos.badge_gc")} style={{ padding: "10px 12px", textAlign: "center" }}><NumCell pa={pa} field="gols_contra" reload={reloadPart} show={show} /></td>
                        <td className="td-acoes" style={{ padding: "10px 12px" }}>
                          <button onClick={() => !readOnly && removerParticipacao(pa.id_participacao)} aria-label={tr("jogos.remover_jogador_aria")} style={{ background: "none", border: "none", color: C.loss, cursor: "pointer", fontSize: 16 }}>✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Card>
      )}

      {/* Gols */}
      {!cancelada && (() => {
        // Modo implícito do jogo: se já há gols detalhados, é detalhado.
        // Senão, segue o modo do time. Turma fechada e modo nulo caem no detalhado (comportamento atual).
        const temGolDetalhado = (gols || []).length > 0;
        const modoSimples = meuTime?.modo_gol === "simples" && !temGolDetalhado;
        if (modoSimples) {
          return (
            <GolsSimples
              partida={partida}
              participacoes={participacoes || []}
              jogadores={jogadores || []}
              readOnly={readOnly}
              show={show}
              onMudou={() => reloadPart()}
            />
          );
        }
        return (
        <Card style={{ padding: "20px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>
              {tr("jogos.gols_titulo", { n: (gols || []).length })}
            </div>
            <Btn onClick={() => { setEditGol(null); setModalGol(true); }}>{tr("jogos.registrar_gol_btn")}</Btn>
          </div>
          {(gols || []).length === 0
            ? <div style={{ color: C.dim, fontSize: 13 }}>{tr("jogos.nenhum_gol")}</div>
            : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(gols || []).map(g => {
                  const j = g.participacao?.jogador;
                  const ehAdv = g.participacao?.id_jogador === 0;
                  const nome = ehAdv ? tr("comum.adversario") : (j?.apelido || j?.nome || "?");
                  const assist = g.jogador;
                  return (
                    <div key={g.id_gol} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: C.surf2, borderRadius: 8 }}>
                      <span style={{ fontSize: 18 }}>⚽</span>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 700, color: C.gold }}>{nome}</span>
                        {ehAdv ? <Badge label={tr("jogos.gol_contra_favor")} cor={C.win} style={{ marginLeft: 6 }} />
                               : g.gol_contra === "S" && <Badge label={tr("jogos.badge_gc")} cor={C.loss} style={{ marginLeft: 6 }} />}
                        {!ehAdv && g.penalti === "S" && <Badge label={tr("jogos.badge_pen")} cor={C.draw} style={{ marginLeft: 6 }} />}
                        {assist && <span style={{ color: C.win, fontSize: 13, marginLeft: 8 }}>🅰️ {assist.apelido || assist.nome}</span>}
                      </div>
                      <span style={{ color: C.dim, fontSize: 13 }}>{tr("jogos.periodo_minuto", { periodo: g.periodo, minuto: g.minuto })}</span>
                      <button onClick={() => !readOnly && removerGol(g.id_gol)} aria-label={tr("jogos.remover_gol_aria")} style={{ background: "none", border: "none", color: C.loss, cursor: "pointer", fontSize: 16 }}>✕</button>
                    </div>
                  );
                })}
              </div>
            )
          }
        </Card>
        );
      })()}

      {/* Times disponíveis nesta data (quando procurando adversário OU quando o admin clica em "ver times procurando") */}
      {mostrarDisponiveis && partida.cancelada !== "S" && (() => {
        // Sei calcular distância? (meu time precisa ter cidade-sede com coordenadas)
        const temCoordenadas = !!(minhaCidade?.latitude != null && minhaCidade?.longitude != null);
        const raioAtual = raioKm ?? 50;
        // Filtra: público, mesmo tipo, não o próprio time; dedupe; calcula distância
        const vistos = new Set();
        let times = [];
        for (const pt of (disponiveis || [])) {
          const disp = pt.temporada?.time;
          if (!disp) continue;
          if (disp.id_time === idTime) continue;
          if (disp.publico === false) continue;
          if (meuTipoTime && disp.id_tipo_time !== meuTipoTime) continue;
          if (vistos.has(disp.id_time)) continue;
          vistos.add(disp.id_time);
          const dist = temCoordenadas ? distanciaKm(minhaCidade.latitude, minhaCidade.longitude, disp.cidade?.latitude, disp.cidade?.longitude) : null;
          times.push({ ...disp, _dist: dist });
        }
        // Se sei calcular distância, filtra pelo raio. Times sem coordenada calculável
        // (sem cidade-sede definida) são ocultados, pois não dá para saber se estão no raio.
        let semLocalizacao = 0;
        if (temCoordenadas) {
          semLocalizacao = times.filter(disp => disp._dist == null).length;
          times = times.filter(disp => disp._dist != null && disp._dist <= raioAtual);
          // Destaque primeiro; depois por distância
          times.sort((a, b) => (b.destaque === true) - (a.destaque === true) || a._dist - b._dist);
        } else {
          // Sem coordenadas: ao menos destaque vem primeiro, depois alfabético
          times.sort((a, b) => (b.destaque === true) - (a.destaque === true) || (a.nome || "").localeCompare(b.nome || ""));
        }
        return (
          <Card style={{ padding: "20px 24px", marginTop: 16 }}>
            <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 4 }}>
              {tr("jogos.times_disponiveis_titulo")}
            </div>
            <div style={{ fontSize: 12, color: C.dim, marginBottom: 12 }}>
              {tr("jogos.times_disponiveis_desc", { data: fmtData(partida.data) })}
            </div>
            {!temCoordenadas && (
              <div style={{ fontSize: 12, color: C.gold, background: C.gold + "18", border: `1px solid ${C.gold}55`, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                {tr("jogos.sem_cidade_sede_aviso")}
              </div>
            )}
            {temCoordenadas && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: C.dim }}>{tr("jogos.raio_busca")}</span>
                <input type="number" min="1" step="5" value={raioAtual} aria-label={tr("jogos.raio_aria")} onChange={e => setRaioKm(Number(e.target.value) || 1)}
                  style={{ width: 80, background: C.surf2, border: `1px solid ${C.border}`, borderRadius: 8, color: C.cream, fontFamily: "inherit", fontSize: 13, padding: "6px 10px" }} />
                <span style={{ fontSize: 12, color: C.dim }}>{tr("jogos.km_a_partir_de", { cidade: minhaCidade.nome })}</span>
              </div>
            )}
            {temCoordenadas && semLocalizacao > 0 && (
              <div style={{ fontSize: 11, color: C.dim, marginBottom: 12, fontStyle: "italic" }}>
                {tr(semLocalizacao === 1 ? "jogos.ocultos_sem_cidade_sing" : "jogos.ocultos_sem_cidade_plur", { n: semLocalizacao })}
              </div>
            )}
            {loadingDisp ? <Spinner /> : times.length === 0 ? (
              <div style={{ color: C.dim, fontSize: 13 }}>{temCoordenadas ? tr("jogos.nenhum_time_raio", { raio: raioAtual }) : tr("jogos.nenhum_time_data")}</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px,1fr))", gap: 12 }}>
                {times.map(disp => (
                  <div key={disp.id_time} style={{ background: C.surface, borderRadius: 12, padding: "18px 16px", border: `1px solid ${C.border}`, textAlign: "center" }}>
                    {disp.escudo_url
                      ? <img src={disp.escudo_url} alt={tr("jogos.escudo_de_alt", { nome: disp.nome })} style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover", border: `2px solid ${C.gold}`, margin: "0 auto 10px", display: "block" }} />
                      : <div style={{ width: 56, height: 56, borderRadius: "50%", background: C.surf2, border: `2px solid ${C.gold}`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px", fontSize: 22 }}>⚽</div>
                    }
                    <div style={{ fontSize: 15, fontWeight: 800, textTransform: "uppercase", marginBottom: 6 }}>{disp.nome}</div>
                    {disp._dist != null && <div style={{ fontSize: 12, color: C.gold, fontWeight: 700, marginBottom: 4 }}>📏 ~{disp._dist} km</div>}
                    {disp.cidade && <div style={{ fontSize: 12, color: C.dim, marginBottom: 3 }}>📍 <span style={{ color: C.cream }}>{disp.cidade.nome}{disp.cidade.estado ? ` — ${disp.cidade.estado}` : ""}</span></div>}
                    {disp.campo && <div style={{ fontSize: 12, color: C.dim, marginBottom: 3 }}>🏟️ <span style={{ color: C.cream }}>{disp.campo.nome}</span></div>}
                    {disp.marca_jogos && <div style={{ fontSize: 12, color: C.dim, marginBottom: 3 }}>📋 <span style={{ color: C.cream }}>{disp.marca_jogos}</span></div>}
                    {disp.telefone && <div style={{ fontSize: 13, color: C.dim, marginBottom: 2 }}>📞 <span style={{ color: C.cream, fontWeight: 700 }}>{disp.telefone}</span></div>}
                    {disp.resp_redes_sociais && <div style={{ fontSize: 12, color: C.dim }}>📱 <span style={{ color: C.cream }}>{disp.resp_redes_sociais}</span></div>}
                    {!disp.telefone && !disp.resp_redes_sociais && <div style={{ fontSize: 11, color: C.dim, fontStyle: "italic" }}>{tr("jogos.sem_contato")}</div>}
                  </div>
                ))}
              </div>
            )}
          </Card>
        );
      })()}

      {/* Financeiro da Partida */}
      {partida.cancelada !== "S" && (() => {
        const receitas = (movsPartida||[]).filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
        const despesas = (movsPartida||[]).filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
        const saldo = receitas - despesas;
        return (
          <Card style={{ padding:"20px 24px", marginTop:16 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:8 }}>
              <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700 }}>
                {tr("jogos.fin_partida_titulo")}
              </div>
              {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"5px 12px" }} onClick={abrirMovP}>{tr("jogos.lancar_receita_despesa")}</Btn>}
            </div>
            {(movsPartida||[]).length === 0 ? (
              <div style={{ color:C.dim, fontSize:13 }}>{tr("jogos.nenhum_lancamento_partida")}</div>
            ) : (
              <>
                <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:14 }}>
                  {(movsPartida||[]).map(m => (
                    <div key={m.id_movimento} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${C.border}`, fontSize:13 }}>
                      <span style={{ color:C.cream }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao)}{m.observacao?<span style={{ color:C.dim }}> — {m.observacao}</span>:""}</span>
                      <span style={{ display:"flex", gap:12, alignItems:"center" }}>
                        <span style={{ color: m.natureza==="receita"?C.win:C.loss, fontWeight:700 }}>{m.natureza==="receita"?"+":"−"} {fmtMoeda(m.valor, idioma)}</span>
                        {!readOnly && <button onClick={()=>removerMovP(m)} aria-label={tr("jogos.remover_lancamento_aria")} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:14 }}>✕</button>}
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ display:"flex", gap:16, justifyContent:"flex-end", fontSize:13 }}>
                  <span style={{ color:C.win }}>{tr("jogos.receitas_valor", { valor: fmtMoeda(receitas, idioma) })}</span>
                  <span style={{ color:C.loss }}>{tr("jogos.despesas_valor", { valor: fmtMoeda(despesas, idioma) })}</span>
                  <span style={{ fontWeight:800, color: saldo>=0?C.gold:C.loss }}>{tr("jogos.saldo_valor", { valor: fmtMoeda(saldo, idioma) })}</span>
                </div>
              </>
            )}
          </Card>
        );
      })()}

      {/* Link de confirmação + convite (depois do jogo: desce para o fim, sem atrapalhar o lançamento) */}
      {!cancelada && jaAconteceu && (
        <Card style={{ background:C.surf2, display:"flex", flexDirection:"column", gap:14 }}>
          <LinkConfirmacao tipo="partida" idRef={partida.id_partida} idTime={idTime} dataRef={partida.data} show={show} embutido readOnly={readOnly} />
          {!readOnly && <ConvocarPartida partida={partida} time={meuTimeData?.[0]} idTime={idTime} show={show}/>}
        </Card>
      )}

      {/* Craque da Partida — votação da galera (só depois do placar salvo) */}
      {!cancelada && (
        <BlocoCraque tipo="partida" idRef={partida.id_partida} idTime={idTime}
          placarPronto={partida.gols_marcados !== null && partida.gols_marcados !== undefined}
          estado={partida.votacao_craque} idCraque={partida.id_craque}
          time={meuTimeData?.[0]} subtitulo={partida.adversario?.nome ? tr("jogos.subtitulo_vs", { nome: partida.adversario.nome }) : tr("jogos.subtitulo_partida")}
          elegiveis={(participacoes||[]).map(pt => ({ id_jogador: pt.id_jogador, nome: pt.jogador?.nome, apelido: pt.jogador?.apelido, camisa: pt.camisa ?? pt.jogador?.camisa, foto_url: pt.jogador?.foto_url, posicao: nomePosicaoLimpo(pt.posicao?.nome) }))}
          dataRef={partida.data} show={show} readOnly={readOnly}
          onMudou={async () => { try { const r = await api.get(`partida?id_partida=eq.${partida.id_partida}&select=votacao_craque,id_craque&limit=1`); if (r?.[0]) setPartida(u => ({ ...u, ...r[0] })); } catch {} }} />
      )}

      {/* Status especial + substituições */}
      {!readOnly && (
        <Card style={{padding:"16px 20px"}}>
          <div style={{fontSize:13,color:C.gold,textTransform:"uppercase",letterSpacing:"0.1em",fontWeight:700,marginBottom:10}}>{tr("jogos.status_subst_titulo")}</div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
            {cancelada ? (
              <Btn variant="secondary" style={{fontSize:11}} onClick={async()=>{ try{ await api.patch(`partida?id_partida=eq.${partida.id_partida}`,{cancelada:"N"}); setPartida(u=>({...u,cancelada:"N"})); show(tr("jogos.cancelamento_desfeito")); }catch(e){ show(tr("jogos.erro_desfazer"),"error"); } }}>{tr("jogos.desfazer_cancelamento")}</Btn>
            ) : (<>
              <Btn variant="secondary" style={{fontSize:11}} onClick={async()=>{ if(!(await confirmar(tr("jogos.wo_confirma"),{textoOk:tr("jogos.registrar_wo")})))return; const obs=`[WO] ${partida.observacoes||""}`.trim(); try{ await api.patch(`partida?id_partida=eq.${partida.id_partida}`,{gols_marcados:3,gols_sofridos:0,observacoes:obs}); setPartida(u=>({...u,gols_marcados:3,gols_sofridos:0,observacoes:obs})); setPlacar({gols_marcados:3,gols_sofridos:0}); show(tr("jogos.wo_registrado")); }catch(e){ show(tr("jogos.wo_erro"),"error"); } }}>{tr("jogos.wo_btn")}</Btn>
              <Btn variant="secondary" style={{fontSize:11}} onClick={async()=>{ const obs=`[ADIADA] ${partida.observacoes||""}`.trim(); try{ await api.patch(`partida?id_partida=eq.${partida.id_partida}`,{observacoes:obs}); setPartida(u=>({...u,observacoes:obs})); show(tr("jogos.adiada_msg")); }catch(e){ show(tr("jogos.adiada_erro"),"error"); } }}>{tr("jogos.adiada_btn")}</Btn>
              <Btn variant="secondary" style={{fontSize:11}} onClick={()=>setModalSubst({ sai:"", entra:"", minuto:"", erro:"", salvando:false })}>{tr("jogos.subst_btn")}</Btn>
            </>)}
          </div>
          {partida.observacoes && <div style={{fontSize:12,color:C.dim}}>📝 {partida.observacoes}</div>}
          <div style={{fontSize:11,color:C.dim,marginTop:6}}>{tr("jogos.comissao_nota")}</div>
        </Card>
      )}
      {!cancelada && !readOnly && (
        <div style={{ display:"flex", justifyContent:"flex-end", marginTop:8, paddingTop:16, borderTop:`1px solid ${C.border}` }}>
          <Btn variant="danger" style={{ fontSize: 11, padding: "8px 16px" }} onClick={cancelarPartida}>{tr("jogos.cancelar_partida_btn")}</Btn>
        </div>
      )}

      {/* Modais */}
      {modalSubst && (
        <Modal title={tr("jogos.subst_modal_titulo")} onClose={() => setModalSubst(null)} size="sm">
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <Select label={tr("jogos.quem_saiu")} value={modalSubst.sai} onChange={e=>setModalSubst(m=>({...m, sai:e.target.value, erro:""}))}>
              <option value="">{tr("comum.selecione")}</option>
              {(participacoes||[]).map(pt => <option key={pt.id_participacao} value={pt.jogador?.apelido || pt.jogador?.nome || ""}>{pt.jogador?.apelido || pt.jogador?.nome}</option>)}
            </Select>
            <Input label={tr("jogos.quem_saiu_fora_lista")} value={modalSubst.sai} onChange={e=>setModalSubst(m=>({...m, sai:e.target.value, erro:""}))} placeholder={tr("jogos.nome_quem_saiu_ph")}/>
            <Select label={tr("jogos.quem_entrou")} value={modalSubst.entra} onChange={e=>setModalSubst(m=>({...m, entra:e.target.value, erro:""}))}>
              <option value="">{tr("comum.selecione")}</option>
              {(jogadores||[]).map(j => <option key={j.id_jogador} value={j.apelido || j.nome}>{j.apelido || j.nome}</option>)}
            </Select>
            <Input label={tr("jogos.quem_entrou_fora_lista")} value={modalSubst.entra} onChange={e=>setModalSubst(m=>({...m, entra:e.target.value, erro:""}))} placeholder={tr("jogos.nome_quem_entrou_ph")}/>
            <Input label={tr("jogos.minuto_opcional")} type="number" min="0" value={modalSubst.minuto} onChange={e=>setModalSubst(m=>({...m, minuto:e.target.value}))}/>
            {modalSubst.erro && <div role="alert" style={{fontSize:13,color:C.loss,background:C.loss+"18",border:`1px solid ${C.loss}55`,borderRadius:8,padding:"8px 10px"}}>❌ {modalSubst.erro}</div>}
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <Btn variant="secondary" onClick={()=>setModalSubst(null)}>{tr("comum.cancelar")}</Btn>
              <Btn disabled={modalSubst.salvando} onClick={async()=>{
                const sai=modalSubst.sai.trim(), entra=modalSubst.entra.trim(), min=modalSubst.minuto.trim();
                if(!sai || !entra){ setModalSubst(m=>({...m, erro:tr("jogos.subst_informe")})); return; }
                if(sai.toLowerCase()===entra.toLowerCase()){ setModalSubst(m=>({...m, erro:tr("jogos.subst_mesma_pessoa")})); return; }
                const linha=`Substituição${min?` ${min}'`:""}: saiu ${sai}, entrou ${entra}.`;
                const obs=[partida.observacoes,linha].filter(Boolean).join(" ");
                setModalSubst(m=>({...m, salvando:true, erro:""}));
                try{
                  exigirLinhas(await api.patch(`partida?id_partida=eq.${partida.id_partida}`,{observacoes:obs}), tr("jogos.subst_nao_registrada"));
                  setPartida(u=>({...u,observacoes:obs})); setModalSubst(null); show(tr("jogos.subst_registrada"));
                }catch(e){ setModalSubst(m=>({...m, salvando:false, erro:tr("jogos.subst_erro_registrar", { msg: e.message })})); show(tr("jogos.subst_erro"),"error"); }
              }}>{modalSubst.salvando ? tr("comum.registrando") : tr("comum.registrar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {editDados && (
        <Modal title={tr("jogos.editar_dados_titulo")} onClose={() => setEditDados(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("comum.data")} type="date" value={editDados.data} onChange={e=>setEditDados(d=>({...d, data:e.target.value}))}/>
              <Input label={tr("comum.horario")} type="time" value={editDados.hora} onChange={e=>setEditDados(d=>({...d, hora:e.target.value}))}/>
            </div>
            <Select label={tr("comum.campo")} value={editDados.id_campo} onChange={e=>{ const c=(camposFicha||[]).find(x=>String(x.id_campo)===String(e.target.value)); setEditDados(d=>({...d, id_campo:e.target.value, link_local: c?.link_local || ""})); }}>
              <option value="">{tr("jogos.sem_campo_definido")}</option>
              {(camposFicha||[]).map(c=><option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
            </Select>
            <Input label={tr("comum.link_local_opcional")} placeholder="https://maps.google.com/..." value={editDados.link_local} onChange={e=>setEditDados(d=>({...d, link_local:e.target.value}))}/>
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <Btn variant="secondary" onClick={()=>setEditDados(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarDadosPartida}>{tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {modalAdv && (
        <Modal title={partida.id_adversario || p0.id_adversario ? tr("jogos.trocar_remover_adv_titulo") : tr("jogos.definir_adv_titulo")} onClose={() => setModalAdv(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Select label={tr("comum.adversario")} value={advSel} onChange={e => setAdvSel(e.target.value)}>
              <option value="">{tr("jogos.procurando_adv_opcao")}</option>
              {(advsFicha || []).map(a => <option key={a.id_adversario} value={a.id_adversario}>{a.nome}</option>)}
            </Select>
            <div style={{ fontSize: 12, color: C.dim }}>{tr("jogos.adv_modal_dica")}</div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Btn variant="secondary" onClick={() => setModalAdv(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={definirAdversario} disabled={savingAdv}>{savingAdv ? tr("comum.salvando") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {modalMovP && (
        <Modal title={tr("jogos.lancar_mov_partida_titulo")} onClose={() => setModalMovP(false)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Select label={tr("jogos.tipo_receita_despesa_label")} value={formMovP.id_tipo_movimento} onChange={e=>setFormMovP(f=>({...f,id_tipo_movimento:e.target.value}))}>
              <option value="">{tr("comum.selecione")}</option>
              <optgroup label={tr("comum.receitas")}>
                {(tiposMovP||[]).filter(tp=>tp.natureza==="receita").map(tp=><option key={tp.id_tipo_movimento} value={tp.id_tipo_movimento}>{nomeTipoMovExibicao(tr, tp.descricao)}</option>)}
              </optgroup>
              <optgroup label={tr("comum.despesas")}>
                {(tiposMovP||[]).filter(tp=>tp.natureza==="despesa").map(tp=><option key={tp.id_tipo_movimento} value={tp.id_tipo_movimento}>{nomeTipoMovExibicao(tr, tp.descricao)}</option>)}
              </optgroup>
            </Select>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("comum.valor_rs")} type="number" min="0" step="0.01" value={formMovP.valor||""} onChange={e=>setFormMovP(f=>({...f,valor:e.target.value}))}/>
              <Input label={tr("comum.data")} type="date" value={formMovP.data_movimento||""} onChange={e=>setFormMovP(f=>({...f,data_movimento:e.target.value}))}/>
            </div>
            <Input label={tr("comum.observacao")} value={formMovP.observacao||""} onChange={e=>setFormMovP(f=>({...f,observacao:e.target.value}))}/>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" onClick={()=>setModalMovP(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarMovP} disabled={savingMovP}>{savingMovP?tr("comum.salvando"):tr("comum.adicionar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {modalEscalacao && (
        <Modal title={tr("jogos.add_jogador_titulo")} onClose={() => setModalEscalacao(false)}>
          <FormEscalacao
            partida={partida}
            jogadores={jogadores || []}
            posicoes={posicoes || []}
            participacoes={participacoes || []}
            meuTime={meuTime ? { ...meuTime, numero_titulares: limiteTitularesFicha } : meuTime}
            idTime={idTime}
            onSalvo={() => { setModalEscalacao(false); reloadPart(); show(tr("jogos.jogador_adicionado")); }}
            show={show}
            readOnly={readOnly}
          />
        </Modal>
      )}
      {modalGol && (
        <Modal title={tr("jogos.registrar_gol_titulo")} onClose={() => setModalGol(false)}>
          <FormGol
            partida={partida}
            participacoes={participacoes || []}
            meuTime={meuTime}
            onSalvo={() => { setModalGol(false); reloadGols(); show(tr("jogos.gol_registrado")); }}
            show={show}
            readOnly={readOnly}
          />
        </Modal>
      )}
    </div>
  );
}

// ── Células editáveis da escalação ────────────────────────────
function ToggleCell({ pa, field, reload, show, exclusivo = false, limiteTitulares=null, titularesAtuais=0, idTime=null }) {
  const { t: tr } = useIdioma();
  const [val, setVal]     = useState(pa[field]);
  const [saving, setSaving] = useState(false);
  // sem isso, um toggle "exclusivo" (capitão) não refletiria nas OUTRAS linhas
  // quando o reload trouxer o valor "N" atualizado — cada célula guarda seu
  // próprio estado local e não resincroniza sozinha com a prop.
  useEffect(() => { setVal(pa[field]); }, [pa[field]]);
  async function toggle() {
    if (saving) return;
    setSaving(true);
    const novo = val === "S" ? "N" : "S";
    try {
      if (field === "titular" && novo === "S") {
        // Limite do time/modalidade + contagem FRESCA no banco: a lista da
        // tela não recarregava entre toggles e o 12º titular passava.
        const limite = await resolverLimiteTitulares(idTime, limiteTitulares);
        if (limite) {
          let atuais = titularesAtuais;
          try { atuais = await contarTitularesBanco(pa.id_partida, pa.id_participacao); } catch (e) { /* usa a contagem da tela */ }
          if (atuais >= limite) {
            show(tr("jogos.titulares_completo_toggle", { limite, atuais }), "error");
            setSaving(false); reload && reload(); return;
          }
        }
      }
      // campo exclusivo (ex: capitão): só um por partida — desmarca os outros antes
      if (exclusivo && novo === "S" && pa.id_partida) {
        await api.patch(`participacao?id_partida=eq.${pa.id_partida}&id_participacao=neq.${pa.id_participacao}`, { [field]: "N" }, { permitirZero:true });
      }
      await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { [field]: novo });
      setVal(novo);
      reload && reload(); // contagem de titulares/capitão da tela precisa refletir já
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }
  return (
    <button onClick={toggle} disabled={saving} aria-pressed={val === "S"} aria-label={field === "titular" ? tr("jogos.col_titular") : tr("jogos.col_capitao")} style={{ background: val === "S" ? C.win + "33" : C.surf2, border: `1px solid ${val === "S" ? C.win : C.border}`, borderRadius: 6, padding: "3px 10px", color: val === "S" ? C.win : C.dim, fontFamily: "inherit", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
      {val === "S" ? tr("comum.sim") : tr("comum.nao")}
    </button>
  );
}
function NumCell({ pa, field, reload, show }) {
  const { t: tr } = useIdioma();
  const [val, setVal]     = useState(pa[field] || 0);
  const [saving, setSaving] = useState(false);
  // Sem isto, o vermelho gravado pelo 2º amarelo só aparecia ao reabrir a
  // ficha: o reload traz pa.cartao_vermelho novo, mas a célula guardava o
  // estado local inicial (mesmo motivo do useEffect no ToggleCell).
  useEffect(() => { setVal(pa[field] || 0); }, [pa[field]]);
  async function change(novo) {
    if (novo < 0) return;
    setSaving(true);
    try {
      const extra = field==="cartao_amarelo"&&novo>=2 ? {cartao_vermelho: Math.max(1,pa.cartao_vermelho||0)} : {};
      await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { [field]: novo, ...extra });
      setVal(novo); if(extra.cartao_vermelho) { show(tr("jogos.segundo_amarelo")); reload&&reload(); }
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <button onClick={() => change(val - 1)} disabled={val <= 0 || saving} aria-label={tr("jogos.diminuir_aria")} style={{ background: C.surf2, border: `1px solid ${C.border}`, borderRadius: 4, width: 22, height: 22, color: C.dim, cursor: "pointer", fontFamily: "inherit", fontWeight: 700 }}>−</button>
      <span style={{ minWidth: 16, textAlign: "center", fontWeight: 700, color: val > 0 ? C.cream : C.dim }}>{val}</span>
      <button onClick={() => change(val + 1)} disabled={saving} aria-label={tr("jogos.aumentar_aria")} style={{ background: C.surf2, border: `1px solid ${C.border}`, borderRadius: 4, width: 22, height: 22, color: C.dim, cursor: "pointer", fontFamily: "inherit", fontWeight: 700 }}>+</button>
    </div>
  );
}

// ── FORM ESCALAÇÃO ────────────────────────────────────────────
// Célula editável de camisa (input inline)
function CamisaCell({ pa, reload, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [val, setVal] = useState(pa.camisa || "");
  const [editando, setEditando] = useState(false);
  useEffect(() => { if (!editando) setVal(pa.camisa || ""); }, [pa.camisa, editando]);
  async function salvar() {
    setEditando(false);
    const nova = camisaNormalizada(val);
    if (nova === camisaNormalizada(pa.camisa)) { setVal(pa.camisa || ""); return; }
    try {
      // REGRA 2 (edição inline): mesma trava do adicionar — camisa vazia não
      // bloqueia; repetida volta para o valor antigo com mensagem clara.
      const dono = await camisaEmUsoBanco(pa.id_partida, nova, pa.id_participacao);
      if (dono) { show(mensagemCamisaDuplicada(nova, dono, tr), "error"); setVal(pa.camisa || ""); reload && reload(); return; }
      exigirLinhas(await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { camisa: nova }), tr("jogos.camisa_erro_trocar"));
      reload();
    } catch (e) { show(tr("jogos.camisa_erro_conferir", { msg: e.message }), "error"); setVal(pa.camisa || ""); reload && reload(); }
  }
  if (readOnly) return <span style={{ fontWeight:800, color:C.gold }}>{pa.camisa}</span>;
  return editando
    ? <input autoFocus value={val} aria-label={tr("jogos.camisa_editar_aria")} onChange={e => setVal(e.target.value)} onBlur={salvar} onKeyDown={e => e.key==="Enter" && salvar()}
        style={{ width:42, background:C.bg, border:`1px solid ${C.gold}`, borderRadius:4, color:C.cream, fontSize:13, padding:"4px 6px", fontFamily:"inherit", textAlign:"center" }} />
    : <span onClick={() => setEditando(true)} role="button" tabIndex={0} aria-label={tr("jogos.camisa_editar_aria")} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setEditando(true); } }} style={{ fontWeight:800, color:C.gold, cursor:"pointer", borderBottom:`1px dotted ${C.gold}66` }}>{pa.camisa || "—"}</span>;
}
// REGRA 3: posição padrão do cadastro, editável inline (select)
function PosicaoCell({ pa, posicoes, reload, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [editando, setEditando] = useState(false);
  async function muda(novo) {
    setEditando(false);
    try { await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { id_posicao: novo ? Number(novo) : null }); reload(); }
    catch (e) { show(e.message, "error"); }
  }
  if (readOnly) return <span style={{ color:C.dim, fontSize:13 }}>{nomePosicaoExibicao(tr, pa.posicao?.nome)}</span>;
  const selecionaveis = posicoesSelecionaveis(posicoes);
  const idsComFilhas = new Set(selecionaveis.filter(p => p.id_posicao_pai).map(p => p.id_posicao_pai));
  const opcoes = selecionaveis.filter(p => p.id_posicao_pai || !idsComFilhas.has(p.id_posicao));
  return editando
    ? <select autoFocus defaultValue={pa.id_posicao || ""} aria-label={tr("jogos.posicao_selecionar_aria")} onChange={e => muda(e.target.value)} onBlur={() => setEditando(false)}
        style={{ background:C.bg, border:`1px solid ${C.gold}`, borderRadius:4, color:C.cream, fontSize:12, padding:"4px 6px", fontFamily:"inherit" }}>
        <option value="">—</option>
        {opcoes.map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(tr, p.nome)}</option>)}
      </select>
    : <span onClick={() => setEditando(true)} role="button" tabIndex={0} aria-label={tr("jogos.posicao_editar_aria")} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setEditando(true); } }} style={{ color:C.dim, fontSize:13, cursor:"pointer", borderBottom:`1px dotted ${C.dim}66` }}>{nomePosicaoExibicao(tr, pa.posicao?.nome) || "—"}</span>;
}

function FormEscalacao({ partida, jogadores, posicoes, participacoes, meuTime, onSalvo, show, readOnly = false, idTime = null }) {
  const { t: tr } = useIdioma();
  const jaEscalados = new Set((participacoes).map(p => p.id_jogador));
  const disponiveis = jogadores.filter(j => !jaEscalados.has(j.id_jogador));

  const numeroTitulares = limiteTitularesValido(meuTime?.numero_titulares);
  const titularesAtuais = (participacoes || []).filter(p => p.titular === "S" && p.id_jogador > 0).length;
  const escalacaoCompleta = !!(numeroTitulares && titularesAtuais >= numeroTitulares);

  const [form, setForm] = useState({ id_jogador: "", camisa: "", id_posicao: "", titular: escalacaoCompleta ? "N" : "S", capitao: "N" });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Traz confirmados "Vou" (jogadores cadastrados) como reservas. Convidados ignorados.
  // Entram como reserva (titular "N") para não estourar o limite de titulares; o admin promove.
  async function trazerConfirmados() {
    setSaving(true);
    try {
      const links = await api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=id_link&limit=1`);
      if (!links?.[0]) { show(tr("jogos.sem_link_partida"), "error"); setSaving(false); return; }
      const confs = await api.get(`confirmacao_presenca?id_link=eq.${links[0].id_link}&status=eq.vou&id_jogador=not.is.null&select=id_jogador`);
      let escaladosAgora = jaEscalados;
      // REGRA 2 (trazer confirmados em lote): camisas já usadas na partida,
      // conferidas frescas no banco; o lote também não duplica entre si.
      const camisasUsadas = new Set((participacoes||[]).map(x => camisaNormalizada(x.camisa)).filter(Boolean));
      try {
        const atuais = await api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=id_jogador,camisa`);
        escaladosAgora = new Set((atuais||[]).map(x => x.id_jogador));
        camisasUsadas.clear();
        (atuais||[]).forEach(x => { const c = camisaNormalizada(x.camisa); if (c) camisasUsadas.add(c); });
      } catch (e) { /* usa a lista da tela */ }
      const aAdicionar = (confs||[]).filter(c => !escaladosAgora.has(c.id_jogador));
      const convidados = await api.get(`confirmacao_presenca?id_link=eq.${links[0].id_link}&status=eq.vou&id_jogador=is.null&select=id_confirmacao`);
      if (aAdicionar.length === 0) {
        show((convidados||[]).length > 0 ? tr("jogos.confirmados_ja_escalados_convidados", { n: convidados.length }) : tr("jogos.nenhum_confirmado_novo"));
        setSaving(false); return;
      }
      const semCamisa = [];
      for (const c of aAdicionar) {
        const jog = jogadores.find(j => j.id_jogador === c.id_jogador);
        let camisa = camisaNormalizada(jog?.camisa);
        if (camisa && camisasUsadas.has(camisa)) {
          // Não perde o confirmado por causa do número: entra SEM camisa
          // (vazia não bloqueia) e o aviso diz quem precisa de número novo.
          semCamisa.push(tr("jogos.sem_camisa_item", { nome: jog?.apelido || jog?.nome || tr("comum.jogador"), camisa }));
          camisa = null;
        } else if (camisa) camisasUsadas.add(camisa);
        await api.post("participacao", {
          id_partida: partida.id_partida, id_jogador: c.id_jogador,
          camisa, id_posicao: jog?.id_posicao || null,
          titular: "N", capitao: "N", cartao_amarelo: 0, cartao_vermelho: 0, gols_contra: 0,
        });
      }
      const aviso = (convidados||[]).length > 0 ? tr("jogos.convidados_ignorados_sufixo", { n: convidados.length }) : "";
      const avisoCamisa = semCamisa.length ? tr("jogos.sem_camisa_aviso", { lista: semCamisa.join(", ") }) : "";
      show(tr(aAdicionar.length === 1 ? "jogos.confirmados_add_sing" : "jogos.confirmados_add_plur", { n: aAdicionar.length }) + aviso + avisoCamisa, semCamisa.length ? "error" : undefined);
      onSalvo();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  // REGRA 2/3: camisa e posição vêm do cadastro do jogador (editáveis aqui).
  useEffect(() => {
    if (form.id_jogador) {
      const j = jogadores.find(j => j.id_jogador === Number(form.id_jogador));
      if (j) setForm(f => ({ ...f, camisa: j.camisa || "", id_posicao: j.id_posicao ? String(j.id_posicao) : "" }));
    }
  }, [form.id_jogador]);

  async function salvar() {
    if (!form.id_jogador) { show(tr("jogos.selecione_jogador"), "error"); return; }

    // REGRA 12: não escalar em partida cancelada
    if (partida.cancelada === "S") { show(tr("jogos.partida_cancelada_sem_jogadores"), "error"); return; }

    // REGRA 2: camisa não pode repetir na mesma partida (vazia não bloqueia)
    const camisaNova = camisaNormalizada(form.camisa);
    if (camisaNova) {
      const donoTela = (participacoes || []).find(p => p.id_jogador > 0 && camisaNormalizada(p.camisa) === camisaNova);
      if (donoTela) { show(mensagemCamisaDuplicada(camisaNova, donoTela, tr), "error"); return; }
    }

    setSaving(true);
    try {
      if (camisaNova) {
        const dono = await camisaEmUsoBanco(partida.id_partida, camisaNova, null);
        if (dono) { show(mensagemCamisaDuplicada(camisaNova, dono, tr), "error"); setSaving(false); return; }
      }
      // REGRA 9: número de titulares do time/modalidade, contagem fresca no banco
      if (form.titular === "S") {
        const limite = await resolverLimiteTitulares(idTime, numeroTitulares);
        if (limite) {
          let atuais = titularesAtuais;
          try { atuais = await contarTitularesBanco(partida.id_partida, null); } catch (e) { /* usa a contagem da tela */ }
          if (atuais >= limite) {
            show(tr("jogos.titulares_completo_add", { limite, atuais }), "error");
            setSaving(false); return;
          }
        }
      }
      await api.post("participacao", {
        id_partida: partida.id_partida,
        id_jogador: Number(form.id_jogador),
        camisa: camisaNova,
        id_posicao: form.id_posicao ? Number(form.id_posicao) : null,
        titular: form.titular,
        capitao: form.capitao,
        cartao_amarelo: 0, cartao_vermelho: 0, gols_contra: 0,
      });
      onSalvo();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {numeroTitulares && (
        <div style={{ fontSize: 12, color: escalacaoCompleta ? C.gold : C.dim, background: C.surf2, borderRadius: 8, padding: "8px 12px" }}>
          {tr("jogos.titulares_contador", { atuais: titularesAtuais, limite: numeroTitulares })}{escalacaoCompleta ? tr("jogos.titulares_completa_nota") : ""}
        </div>
      )}
      <Select label={tr("jogos.jogador_obrigatorio_label")} value={form.id_jogador} onChange={e => set("id_jogador", e.target.value)}>
        <option value="">{tr("comum.selecione")}</option>
        {disponiveis.map(j => <option key={j.id_jogador} value={j.id_jogador}>#{j.camisa} — {j.apelido || j.nome}</option>)}
      </Select>
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label={tr("jogos.camisa_label")} value={form.camisa} onChange={e => set("camisa", e.target.value)} />
        <Select label={tr("jogos.col_posicao")} value={form.id_posicao} onChange={e => set("id_posicao", e.target.value)}>
          <option value="">{tr("comum.selecione")}</option>
          {(() => {
            // IDs que são grupos-pai (têm filhas) — esses não são selecionáveis, só organizam.
            const selecionaveis = posicoesSelecionaveis(posicoes);
            const idsComFilhas = new Set(selecionaveis.filter(p => p.id_posicao_pai).map(p => p.id_posicao_pai));
            // Selecionáveis: posições planas (sem pai e sem filhas) + posições filhas.
            return selecionaveis
              .filter(p => p.id_posicao_pai || !idsComFilhas.has(p.id_posicao))
              .map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(tr, p.nome)}</option>);
          })()}
        </Select>
      </div>
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Select label={tr("jogos.col_titular")} value={form.titular} onChange={e => set("titular", e.target.value)}>
          <option value="S" disabled={escalacaoCompleta}>{escalacaoCompleta ? tr("jogos.sim_completo") : tr("comum.sim")}</option><option value="N">{tr("comum.nao")}</option>
        </Select>
        <Select label={tr("jogos.col_capitao")} value={form.capitao} onChange={e => set("capitao", e.target.value)}>
          <option value="N">{tr("comum.nao")}</option><option value="S">{tr("comum.sim")}</option>
        </Select>
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("comum.adicionar")}</Btn>
        {!readOnly && <Btn variant="secondary" onClick={trazerConfirmados} disabled={saving}>{tr("comum.trazer_confirmados")}</Btn>}
      </div>
    </div>
  );
}

// ── FORM GOL ──────────────────────────────────────────────────
function FormGol({ partida, participacoes, meuTime, onSalvo, show, readOnly = false }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [form, setForm] = useState({ id_participacao: "", periodo: "1", minuto: "", penalti: "N", gol_contra: "N", id_assistente: "" });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Parâmetros do time (com defaults seguros caso não definidos)
  const qtdPeriodos   = meuTime?.quantidade_periodos || 2;
  const minPorPeriodo = meuTime?.minutos_padrao_periodo || 45;
  const permiteAcres  = (meuTime?.permite_acrescimos || "N") === "S";

  // REGRA 11/7/8: garante a participação do jogador 0 (só gol contra do
  // adversário, com período/minuto neste modo detalhado) e devolve o id.
  async function obterParticipacaoAdversario() {
    const zero = await garantirParticipacaoJogadorZero(partida.id_partida);
    return zero?.id_participacao;
  }

  async function salvar() {
    const ehAdversario = form.id_participacao === "ADVERSARIO";
    if ((!form.id_participacao) || !form.minuto) { show(tr("jogos.selecione_autor_minuto"), "error"); return; }

    // REGRA 12: não registrar em partida cancelada
    if (partida.cancelada === "S") { show(tr("jogos.partida_cancelada_sem_gols"), "error"); return; }

    const periodo = Number(form.periodo);
    const minuto  = Number(form.minuto);

    // REGRA 6: período não pode passar do número de períodos do time
    if (periodo > qtdPeriodos) {
      show(tr("jogos.periodo_invalido_qtd", { qtd: qtdPeriodos, periodo }), "error"); return;
    }
    if (periodo < 1) { show(tr("jogos.periodo_invalido"), "error"); return; }

    // REGRA 4: acréscimos — gol após o tempo padrão do período
    if (minuto > minPorPeriodo) {
      if (!permiteAcres) {
        show(tr("jogos.sem_acrescimos", { min: minPorPeriodo }), "error"); return;
      } else {
        if (!(await confirmar(tr("jogos.acrescimo_confirma", { minuto, min: minPorPeriodo }), { textoOk:tr("comum.registrar") }))) return;
      }
    }

    setSaving(true);
    try {
      let idParticipacao;
      if (ehAdversario) {
        idParticipacao = await obterParticipacaoAdversario();
        if (!idParticipacao) throw new Error(tr("jogos.erro_gol_adversario"));
      } else {
        idParticipacao = Number(form.id_participacao);
      }
      await api.post("gol", {
        id_participacao: idParticipacao,
        periodo: periodo,
        minuto: minuto,
        penalti: (ehAdversario || form.gol_contra === "S") ? "N" : form.penalti,
        gol_contra: ehAdversario ? "S" : form.gol_contra,
        id_assistente: (!ehAdversario && form.gol_contra !== "S" && form.id_assistente) ? Number(form.id_assistente) : null,
      });
      onSalvo();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  const ehAdversario = form.id_participacao === "ADVERSARIO";

  // A assistência só pode ser de quem ESTÁ ESCALADO nesta partida (mesmo critério
  // do autor do gol) e nunca do próprio autor — ninguém assiste o próprio gol.
  const idJogadorAutor = participacoes.find(pa => String(pa.id_participacao) === String(form.id_participacao))?.id_jogador;
  const assistentesElegiveis = participacoes.filter(pa => !idJogadorAutor || pa.id_jogador !== idJogadorAutor);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {dialogo}
      <Select label={tr("jogos.quem_fez_gol_label")} value={form.id_participacao}
        onChange={e => {
          const v = e.target.value;
          // se o novo autor era o assistente escolhido, limpa a assistência
          const novoAutor = participacoes.find(pa => String(pa.id_participacao) === String(v))?.id_jogador;
          setForm(f => ({ ...f, id_participacao: v,
            id_assistente: (novoAutor && String(f.id_assistente) === String(novoAutor)) ? "" : f.id_assistente }));
        }}>
        <option value="">{tr("comum.selecione")}</option>
        {participacoes.map(pa => <option key={pa.id_participacao} value={pa.id_participacao}>#{pa.camisa} — {pa.jogador?.apelido || pa.jogador?.nome}</option>)}
        <option value="ADVERSARIO">{tr("jogos.gol_contra_adv_opcao")}</option>
      </Select>
      {ehAdversario && (
        <div style={{ fontSize: 12, color: C.dim, background: C.surf2, borderRadius: 8, padding: "8px 12px" }}>
          {tr("jogos.gol_adv_nota")}
        </div>
      )}
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Select label={tr("jogos.periodo_label")} value={form.periodo} onChange={e => set("periodo", e.target.value)}>
          {Array.from({ length: qtdPeriodos }, (_, i) => i + 1).map(n => <option key={n} value={n}>{tr("jogos.periodo_n", { n })}</option>)}
        </Select>
        <Input label={tr("jogos.minuto_padrao_label", { min: minPorPeriodo })} type="number" min="1" value={form.minuto} onChange={e => set("minuto", e.target.value)} />
      </div>
      {!ehAdversario && (
        <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {form.gol_contra !== "S" && (
            <Select label={tr("jogos.penalti_label")} value={form.penalti} onChange={e => set("penalti", e.target.value)}>
              <option value="N">{tr("comum.nao")}</option><option value="S">{tr("comum.sim")}</option>
            </Select>
          )}
          <Select label={tr("jogos.gol_contra_label")} value={form.gol_contra}
            onChange={e => {
              const v = e.target.value;
              // gol contra não é pênalti nem tem assistência: limpa os dois
              setForm(f => ({ ...f, gol_contra: v, penalti: v === "S" ? "N" : f.penalti, id_assistente: v === "S" ? "" : f.id_assistente }));
            }}>
            <option value="N">{tr("comum.nao")}</option><option value="S">{tr("comum.sim")}</option>
          </Select>
        </div>
      )}
      {!ehAdversario && form.gol_contra !== "S" && (
        <Select label={tr("jogos.assistencia_opcional_label")} value={form.id_assistente} onChange={e => set("id_assistente", e.target.value)}>
          <option value="">{tr("jogos.sem_assistencia")}</option>
          {assistentesElegiveis.map(pa => <option key={pa.id_participacao} value={pa.id_jogador}>#{pa.camisa} — {pa.jogador?.apelido || pa.jogador?.nome}</option>)}
        </Select>
      )}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("jogos.registrar_gol_titulo")}</Btn>
      </div>
    </div>
  );
}

// ── APP ADMIN ─────────────────────────────────────────────────
const MENU_BASE = [
  { id:"inicio",      label:"Início",      icon:"🏠", grupo:"",            hint:"O vestiário do seu time. Comece por aqui." },
  { id:"time",        label:"Meu Time",    icon:"⚙️", grupo:"Configurar",  hint:"Escudo, cores, regras do jogo. A identidade do time mora aqui." },
  { id:"temporadas",  label:"Temporadas",  icon:"📆", grupo:"Configurar",  hint:"Cada ano, uma história. Organize as campanhas do time." },
  { id:"campos",      label:"Campos",      icon:"🏟️", grupo:"Cadastros",   hint:"Onde a bola vai rolar. Cadastre os campos e nunca mais responda 'é aonde mesmo?'." },
  { id:"posicoes",    label:"Posições",    icon:"🎯", grupo:"Cadastros",   hint:"Quem é zaga, quem é ataque. Monte o time dos seus sonhos." },
  { id:"adversarios", label:"Adversários", icon:"⚔️", grupo:"Cadastros",   hint:"Conheça quem vem aí. Todo rival tem seu cadastro." },
  { id:"jogadores",   label:"Jogadores",   icon:"👕", grupo:"Cadastros",   hint:"Os craques (e os pernas de pau também). Seu elenco completo." },
  { id:"premiacao",   label:"Premiação",   icon:"🏆", grupo:"Cadastros",   hint:"A Lenda do Ano e os craques de cada categoria. Você define o peso de cada uma." },
  { id:"partidas",    label:"Partidas",    icon:"📅", grupo:"Jogos",       hint:"Aqui o jogo acontece. Escale, marque o placar, registre os gols." },
  { id:"tiposmov",    label:"Tipos de Movimentação", icon:"🏷️", grupo:"Financeiro", hint:"Organize as entradas e saídas. Cada real no seu lugar." },
  { id:"mensalidades",label:"Mensalidades", icon:"💰", grupo:"Financeiro", hint:"Quem tá em dia e quem tá devendo. Você vai saber na hora." },
  { id:"caixa",       label:"Caixa",        icon:"💵", grupo:"Financeiro", hint:"O cofre do time. Bateu o olho, sabe quanto tem." },
  { id:"eventos",     label:"Eventos",      icon:"🎉", grupo:"Financeiro", hint:"Churrasco, rifa, confraternização. Organize e arrecade sem dor de cabeça." },
  { id:"relatorio",   label:"Relatório",    icon:"📊", grupo:"Financeiro", hint:"Os números não mentem. A saúde financeira do time em gráficos." },
  { id:"app",         label:"Visão App",   icon:"👁️", grupo:"Acompanhar", hint:"Espie como a torcida vê seu time no site público." },
  { id:"dicas",       label:"Dicas",       icon:"💡", grupo:"Acompanhar", hint:"Segredinhos pra tirar o máximo do sistema. Dá uma espiada." },
  { id:"indique",     label:"Indique o app", icon:"🎁", grupo:"Acompanhar", hint:"Conhece outro time na pelada? Chama pra cá!" },
  { id:"avaliar",     label:"Avaliar o app", icon:"⭐", grupo:"Acompanhar", hint:"Curtiu? Deixa sua nota. Reclamação também é bem-vinda!" },
  { id:"ajuda",       label:"Ajuda",        icon:"❓", grupo:"Acompanhar", hint:"Empacou? A gente te dá a assistência." },
];

// Rótulo de cada item do menu, por chave de tradução. O campo `label` acima
// (em português) fica como está — é usado só como fallback e em qualquer
// lugar do código que ainda compare pelo texto original. A EXIBIÇÃO na
// barra lateral usa este mapa + t(), então muda com o idioma escolhido.
const MENU_LABEL_KEY = {
  inicio:"menu.inicio", time:"menu.meutime", temporadas:"menu.temporadas",
  campos:"menu.campos", posicoes:"menu.posicoes", adversarios:"menu.adversarios",
  jogadores:"menu.jogadores", premiacao:"menu.premiacao", partidas:"menu.partidas",
  tiposmov:"menu.tiposmov", mensalidades:"menu.mensalidades", caixa:"menu.caixa",
  eventos:"menu.eventos", relatorio:"menu.relatorio", app:"menu.visaoapp",
  dicas:"menu.dicas", indique:"menu.indique", avaliar:"menu.avaliar", ajuda:"menu.ajuda", times_internos:"menu.times_internos",
};
// Grupo (português, chave interna — usada em comparação de lógica) → chave de tradução
const MENU_GRUPO_KEY = {
  "Configurar":"menu.grupo.configurar", "Cadastros":"menu.grupo.cadastros", "Jogos":"menu.grupo.jogos",
  "Financeiro":"menu.grupo.financeiro", "Acompanhar":"menu.grupo.acompanhar",
};


// ══════════════════════════════════════════════════════════════
// PÁGINA DE INÍCIO / ONBOARDING
// ══════════════════════════════════════════════════════════════
// ── Tour de boas-vindas: modal exibido na primeira entrada ──
function TourBoasVindas({ ehTurmaFechada, onFechar, onIr }) {
  const { t } = useIdioma();
  const [passo, setPasso] = useState(0);
  const telas = ehTurmaFechada ? [
    { ic:"👋", tit:t("tour.bemvindo"), txt:t("tour.turma1") },
    { ic:"📋", tit:t("tour.basico_tit"), txt:t("tour.turma2") },
    { ic:"📲", tit:t("tour.compartilhe_tit"), txt:t("tour.turma3") },
  ] : [
    { ic:"👋", tit:t("tour.bemvindo"), txt:t("tour.time1") },
    { ic:"📋", tit:t("tour.basico_tit"), txt:t("tour.time2") },
    { ic:"📲", tit:t("tour.compartilhe_tit"), txt:t("tour.time3") },
  ];
  const ultima = passo === telas.length - 1;
  const tela = telas[passo];
  return (
    <Modal title="" onClose={onFechar}>
      <div style={{ textAlign:"center", padding:"8px 4px" }}>
        <div style={{ fontSize:56, marginBottom:16 }}>{tela.ic}</div>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:12 }}>{tela.tit}</div>
        <div style={{ fontSize:15, color:C.dim, lineHeight:1.6, marginBottom:24, maxWidth:420, marginLeft:"auto", marginRight:"auto" }}>{tela.txt}</div>
        {/* indicadores de passo */}
        <div style={{ display:"flex", gap:8, justifyContent:"center", marginBottom:24 }}>
          {telas.map((_,i) => (
            <span key={i} style={{ width: i===passo?24:8, height:8, borderRadius:4, background: i===passo?C.gold:C.border, transition:"all 0.3s" }}/>
          ))}
        </div>
        <div style={{ display:"flex", gap:10, justifyContent:"center" }}>
          {!ultima && <Btn variant="secondary" onClick={onFechar}>{t("tour.pular")}</Btn>}
          {ultima ? (
            <Btn onClick={() => { onFechar(); onIr && onIr("inicio"); }}>{t("tour.comecar")}</Btn>
          ) : (
            <Btn onClick={() => setPasso(p => p+1)}>{t("tour.proximo")}</Btn>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ── Escolha do modo de registro de gols (simples × detalhado) ──
// Aparece quando o time ainda não definiu o modo (modo_gol nulo).
// Neutro entre as opções; avisa que pode ser alterado depois.
function EscolherModoGol({ idTime, time, show, onDefinido, compacto }) {
  const { t: tr } = useIdioma();
  const [salvando, setSalvando] = useState(false);
  const [definido, setDefinido] = useState(null);
  // Some na hora ao escolher: quem renderiza decide por time.modo_gol, que é
  // dado velho até o pai recarregar — sem este estado o card permanecia.
  if (definido || time?.modo_gol) return null;
  async function definir(modo) {
    setSalvando(true);
    try {
      await api.patch(`time?id_time=eq.${idTime}`, { modo_gol: modo });
      setDefinido(modo);
      show(tr("jogos.modo_definido", { modo: modo === "simples" ? tr("jogos.modo_simples") : tr("jogos.modo_detalhado") }));
      if (onDefinido) onDefinido(modo);
    } catch (e) {
      show(tr("jogos.modo_erro_salvar"), "error");
    } finally { setSalvando(false); }
  }

  const Opcao = ({ modo, titulo, desc, arte }) => (
    <button onClick={() => definir(modo)} disabled={salvando}
      style={{ flex:1, minWidth:230, textAlign:"left", padding:"16px 18px", borderRadius:12,
        border:`1px solid ${C.border}`, background:C.surf2, color:C.cream, cursor: salvando?"wait":"pointer",
        fontFamily:"inherit", transition:"all 0.15s" }}
      onMouseEnter={e=>{ if(!salvando){ e.currentTarget.style.borderColor=C.gold; e.currentTarget.style.background=C.gold+"15"; }}}
      onMouseLeave={e=>{ e.currentTarget.style.borderColor=C.border; e.currentTarget.style.background=C.surf2; }}>
      <div style={{ fontSize:15, fontWeight:800, color:C.gold, marginBottom:6 }}>{titulo}</div>
      <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12 }}>{desc}</div>
      {arte}
    </button>
  );

  // Ilustração do modo SIMPLES: uma mini tabela de totais por jogador
  const linhasSimples = [["Dudu","2","1"],["Pedrinho","1","—"],["Sidnei","1","2"]];
  const arteSimples = (
    <svg viewBox="0 0 300 172" width="100%" style={{ display:"block", borderRadius:8 }} role="img" aria-label={tr("jogos.modo_simples_aria")}>
      <rect x="0" y="0" width="300" height="172" rx="10" fill={C.bg}/>
      <rect x="10" y="10" width="280" height="30" rx="6" fill={C.surf2}/>
      <text x="22" y="30" fill={C.dim} fontSize="12" fontWeight="700" fontFamily="Arial">{tr("jogos.modo_simples_arte_jogador")}</text>
      <text x="212" y="30" fill={C.gold} fontSize="14" fontFamily="Arial" textAnchor="middle">⚽</text>
      <text x="262" y="30" fill={C.gold} fontSize="12" fontWeight="700" fontFamily="Arial" textAnchor="middle">🅰️</text>
      {linhasSimples.map((r,i) => {
        const y = 58 + i*32;
        return (
          <g key={i}>
            <text x="22" y={y+4} fill={C.cream} fontSize="13" fontWeight="600" fontFamily="Arial">{r[0]}</text>
            <text x="212" y={y+4} fill={C.cream} fontSize="14" fontWeight="800" fontFamily="Arial" textAnchor="middle">{r[1]}</text>
            <text x="262" y={y+4} fill={r[2]==="—"?C.dim:C.cream} fontSize="14" fontWeight="800" fontFamily="Arial" textAnchor="middle">{r[2]}</text>
            {i<linhasSimples.length-1 && <line x1="10" y1={y+16} x2="290" y2={y+16} stroke={C.border} strokeWidth="1"/>}
          </g>
        );
      })}
      <text x="150" y="164" fill={C.gold} fontSize="11" fontWeight="700" fontFamily="Arial" textAnchor="middle">{tr("jogos.modo_simples_arte_nota")}</text>
    </svg>
  );

  // Ilustração do modo DETALHADO: linha do tempo de cada gol
  const golsDet = [
    { t:1, min:"12'", nome:"Dudu", tag:tr("jogos.modo_assist_de", { nome: "Pedrinho" }) },
    { t:1, min:"33'", nome:"Sidnei", tag:"" },
    { t:2, min:"25'", nome:"Dudu", tag:tr("jogos.modo_penalti_tag") },
  ];
  const arteDetalhado = (
    <svg viewBox="0 0 300 172" width="100%" style={{ display:"block", borderRadius:8 }} role="img" aria-label={tr("jogos.modo_detalhado_aria")}>
      <rect x="0" y="0" width="300" height="172" rx="10" fill={C.bg}/>
      {(() => {
        let y = 24; const nodes = []; let tempoAtual = "";
        golsDet.forEach((g,i) => {
          if (g.t !== tempoAtual) {
            tempoAtual = g.t;
            nodes.push(<text key={"h"+i} x="16" y={y} fill={C.gold} fontSize="10" fontWeight="700" fontFamily="Arial" letterSpacing="0.5">{tr("jogos.modo_tempo_n", { n: g.t })}</text>);
            y += 20;
          }
          nodes.push(
            <g key={"g"+i}>
              <rect x="16" y={y-13} width="38" height="20" rx="5" fill={C.surf2} stroke={C.gold} strokeWidth="1"/>
              <text x="35" y={y+1} fill={C.gold} fontSize="12" fontWeight="800" fontFamily="Arial" textAnchor="middle">{g.min}</text>
              <text x="64" y={y+1} fill={C.cream} fontSize="13" fontWeight="700" fontFamily="Arial">⚽ {g.nome}</text>
              {g.tag && <text x="150" y={y+1} fill={C.dim} fontSize="11" fontFamily="Arial">· {g.tag}</text>}
            </g>
          );
          y += 30;
        });
        return nodes;
      })()}
      <text x="150" y="164" fill={C.gold} fontSize="11" fontWeight="700" fontFamily="Arial" textAnchor="middle">{tr("jogos.modo_detalhado_arte_nota")}</text>
    </svg>
  );

  return (
    <Card style={{ padding: compacto?18:24, marginBottom:20, border:`1px solid ${C.gold}55` }}>
      <div style={{ fontSize: compacto?15:17, fontWeight:800, color:C.cream, marginBottom:6 }}>
        {tr("jogos.modo_titulo")}
      </div>
      <div style={{ fontSize:13, color:C.dim, marginBottom:16, lineHeight:1.5 }}>
        {tr("jogos.modo_desc")}
      </div>
      <div style={{ display:"flex", gap:12, flexWrap:"wrap" }}>
        <Opcao modo="simples" titulo={tr("jogos.modo_simples")} arte={arteSimples}
          desc={tr("jogos.modo_simples_desc")} />
        <Opcao modo="detalhado" titulo={tr("jogos.modo_detalhado")} arte={arteDetalhado}
          desc={tr("jogos.modo_detalhado_desc")} />
      </div>
    </Card>
  );
}


// ── Aniversariantes do mês (e do próximo, nos últimos 5 dias) ──
function AniversariantesDoMes({ idTime }) {
  const { t, idioma } = useIdioma();
  const { data: jogadores } = useQuery(
    () => idTime ? api.get(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&data_fim=is.null&data_nascimento=not.is.null&select=id_jogador,nome,apelido,camisa,foto_url,data_nascimento`) : Promise.resolve([]),
    [idTime]
  );

  const hoje = new Date();
  const diaHoje = hoje.getDate();
  const mesAtual = hoje.getMonth() + 1; // 1-12
  // último dia do mês atual
  const ultimoDiaMes = new Date(hoje.getFullYear(), mesAtual, 0).getDate();
  const estaNosUltimos5 = (ultimoDiaMes - diaHoje) < 5; // faltam menos de 5 dias p/ acabar o mês
  const proxMes = mesAtual === 12 ? 1 : mesAtual + 1;
  const mesNome = (m) => { const x = nomeMes(idioma, m); return idioma === "pt" ? x.charAt(0).toLowerCase() + x.slice(1) : x; };

  // extrai dia/mês do nascimento (YYYY-MM-DD), ignorando ano e fuso
  function diaMes(dn) {
    const [, m, d] = (dn || "").split("-").map(Number);
    return { dia: d, mes: m };
  }
  // monta a lista: mês atual sempre; próximo mês só nos últimos 5 dias
  const mesesMostrar = estaNosUltimos5 ? [mesAtual, proxMes] : [mesAtual];

  const lista = (jogadores || [])
    .map(j => ({ ...j, ...diaMes(j.data_nascimento) }))
    .filter(j => mesesMostrar.includes(j.mes))
    .sort((a, b) => (a.mes - b.mes) || (a.dia - b.dia));

  if (!jogadores) return null;           // ainda carregando
  if (lista.length === 0) return null;   // ninguém faz aniversário no período: não ocupa espaço

  const ehHoje = (j) => j.dia === diaHoje && j.mes === mesAtual;

  return (
    <Card style={{ padding:20, marginBottom:20 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14 }}>
        <span style={{ fontSize:22 }}>🎂</span>
        <div style={{ fontSize:15, fontWeight:800, color:C.cream }}>
          {t("inicio.aniversariantes")} {estaNosUltimos5 ? <span style={{ color:C.dim, fontWeight:600, fontSize:13 }}>{t("inicio.aniv_de_e", { mes: mesNome(mesAtual), mes2: mesNome(proxMes) })}</span> : <span style={{ color:C.dim, fontWeight:600, fontSize:13 }}>{t("inicio.aniv_de", { mes: mesNome(mesAtual) })}</span>}
        </div>
      </div>
      <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
        {lista.map(j => (
          <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:12, padding:"8px 10px", borderRadius:8, background: ehHoje(j) ? C.gold+"22" : "transparent", border: ehHoje(j) ? `1px solid ${C.gold}55` : "1px solid transparent" }}>
            <div style={{ width:36, height:36, borderRadius:"50%", background:C.surf2, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", overflow:"hidden", fontSize:16 }}>
              {j.foto_url ? <img src={j.foto_url} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }}/> : "👤"}
            </div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:14, fontWeight:700, color:C.cream, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                {j.apelido || j.nome}{j.camisa ? <span style={{ color:C.dim, fontWeight:400 }}> · #{j.camisa}</span> : ""}
              </div>
              <div style={{ fontSize:12, color: ehHoje(j) ? C.gold : C.dim }}>
                {String(j.dia).padStart(2,"0")}/{String(j.mes).padStart(2,"0")} {ehHoje(j) ? t("inicio.aniv_hoje") : `· ${mesNome(j.mes)}`}

              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PaginaInicio({ dados, onNavegar, idTime, time, show, onModoGolDefinido }) {
  const { t } = useIdioma();
  const { cidades, campos, posicoes, adversarios, jogadores, temporadas, partidas, ehTurmaFechada, timesInternos, encontros } = dados;
  // Ao trocar de time as queries voltam a null (useQuery limpa o dado velho).
  // Sem esta trava o checklist "regredia" para 0% e a Home virava onboarding
  // até as respostas chegarem. Dado null = ainda carregando, não "não tem".
  if (dados.carregando) return <Spinner />;

  // v1.54 ativação: ordem pelo caminho até o valor, terminando na primeira
  // partida/encontro. Posições saiu da lista: vem pré-cadastrada pela
  // modalidade, então nascia "concluída" sem o gestor fazer nada.
  // Critério útil: elenco mínimo para jogar, temporada vigente/futura,
  // partida/encontro não cancelado. A ordem é sugestão — nada fica travado.
  const jogadoresAtivos = (jogadores||[]).filter(j => !j.data_fim).length;
  const minJogadores = ehTurmaFechada ? 8 : 5;
  const hojeEtapa = hojeLocalYMD();
  const temporadaUtil = (temporadas||[]).some(tp => !tp.data_fim || String(tp.data_fim).slice(0,10) >= hojeEtapa);
  const etapaJogadores = {
    titulo: t("menu.jogadores"), icone: "👕", menu: "jogadores",
    descricao: t(ehTurmaFechada ? "inicio.turma_jog_desc" : "inicio.jog_desc"),
    exemplo: t("inicio.jog_ex"),
    detalhe: t("inicio.etapa_jogadores_contagem", { n: jogadoresAtivos, min: minJogadores }),
    concluido: jogadoresAtivos >= minJogadores, obrigatorio: true,
    dica: t(ehTurmaFechada ? "inicio.turma_jog_dica" : "inicio.jog_dica"),
  };
  const etapaTemporada = {
    titulo: t("inicio.etapa_temporada"), icone: "📆", menu: "temporadas",
    descricao: t(ehTurmaFechada ? "inicio.turma_temp_desc" : "inicio.temp_desc"),
    exemplo: t(ehTurmaFechada ? "inicio.temp_ex" : "inicio.temp_ex2"),
    concluido: temporadaUtil, obrigatorio: true,
    dica: t(ehTurmaFechada ? "inicio.turma_temp_dica" : "inicio.temp_dica"),
  };
  const etapas = (ehTurmaFechada ? [
    etapaJogadores,
    etapaTemporada,
    {
      titulo: t("menu.times_internos"), icone: "🎽", menu: "times_internos",
      descricao: t("inicio.turma_ti_desc"),
      exemplo: t("inicio.turma_ti_ex"),
      detalhe: t("inicio.etapa_times_contagem", { n: (timesInternos||[]).length, min: 2 }),
      concluido: (timesInternos||[]).length >= 2, obrigatorio: true,
      dica: t("inicio.turma_ti_dica"),
    },
    {
      titulo: t("menu.encontros"), icone: "📅", menu: "partidas",
      descricao: t("inicio.turma_enc_desc"),
      exemplo: t("inicio.turma_enc_ex"),
      concluido: (encontros||[]).some(e => e.status !== "cancelado"), obrigatorio: true,
      dica: t("inicio.turma_enc_dica"),
    },
  ] : [
    etapaJogadores,
    etapaTemporada,
    {
      titulo: t("menu.campos"), icone: "🏟️", menu: "campos",
      descricao: t("inicio.campos_desc"),
      exemplo: t("inicio.campos_ex"),
      concluido: (campos||[]).length > 0, obrigatorio: true,
      dica: t("inicio.campos_dica"),
    },
    {
      titulo: t("menu.adversarios"), icone: "⚔️", menu: "adversarios",
      descricao: t("inicio.adv_desc"),
      exemplo: t("inicio.adv_ex"),
      concluido: (adversarios||[]).length > 0, obrigatorio: true,
      dica: t("inicio.adv_dica"),
    },
    {
      titulo: t("menu.partidas"), icone: "📅", menu: "partidas",
      descricao: t("inicio.part_desc"),
      exemplo: t("inicio.part_ex"),
      concluido: (partidas||[]).some(pp => pp.cancelada !== "S"), obrigatorio: true,
      dica: t("inicio.part_dica"),
    },
  ]).map((etapa, i) => ({ ...etapa, numero: i + 1 }));


  const concluidas = etapas.filter(e => e.concluido).length;
  const pct = Math.round((concluidas / etapas.length) * 100);
  const proxima = etapas.find(e => !e.concluido);
  const configurado = pct === 100;

  // ── Dados operacionais (para a Home pós-configuração) ──
  const agora = agoraParede(); // relógio da parede (SP), comparável com dataParede()
  const hojeYMD = hojeLocalYMD();
  const partidasValidas = (partidas || []).filter(p => p.cancelada !== "S");
  const proximaPartida = !ehTurmaFechada ? partidasValidas.find(p => p.data && dataParede(p.data) >= agora) : null;
  const pendentesPlacar = !ehTurmaFechada ? partidasValidas.filter(p => p.data && dataParede(p.data) < agora && p.gols_marcados === null) : [];
  const ultimoResultado = !ehTurmaFechada ? [...partidasValidas].reverse().find(p => p.gols_marcados !== null) : null;
  const encontrosLista = (encontros || []);
  const proximoEncontro = ehTurmaFechada ? encontrosLista.find(e => e.data && String(e.data).split("T")[0] >= hojeYMD) : null;
  const ultimoEncontro  = ehTurmaFechada ? [...encontrosLista].reverse().find(e => e.data && String(e.data).split("T")[0] < hojeYMD) : null;
  const resUlt = ultimoResultado ? (
    ultimoResultado.gols_marcados > ultimoResultado.gols_sofridos ? { label:t("inicio.vitoria"), cor:C.win } :
    ultimoResultado.gols_marcados < ultimoResultado.gols_sofridos ? { label:t("inicio.derrota"), cor:C.loss } :
    { label:t("inicio.empate"), cor:C.draw }
  ) : null;

  if (configurado) return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

      {/* Escolha do modo de registro de gols (só para times normais que ainda não definiram) */}
      {!ehTurmaFechada && time && !time.modo_gol && (
        <EscolherModoGol idTime={idTime} time={time} show={show} onDefinido={onModoGolDefinido} />
      )}

      {/* ── Card herói: o próximo compromisso do time ── */}
      {(!ehTurmaFechada ? proximaPartida : proximoEncontro) ? (
        <Card style={{ padding:"24px 28px", background:"linear-gradient(135deg,#103D2A,#174D36)", border:`1px solid ${C.gold}55` }}>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:6 }}>
            {ehTurmaFechada ? t("inicio.proximo_encontro") : t("inicio.proxima_partida")}
          </div>
          {!ehTurmaFechada ? (
            <>
              <div style={{ fontSize:24, fontWeight:800, color:C.cream, marginBottom:4 }}>
                {proximaPartida.id_adversario ? (proximaPartida.adversario?.nome || t("inicio.adversario")) : t("inicio.procurando_adv")}
              </div>
              <div style={{ fontSize:14, color:C.dim, marginBottom:16 }}>
                📅 {fmtData(proximaPartida.data)} · {fmtHora(proximaPartida.data)}
              </div>
            </>
          ) : (
            <div style={{ fontSize:24, fontWeight:800, color:C.cream, marginBottom:16 }}>
              📅 {fmtDataA(proximoEncontro.data)}
            </div>
          )}
          <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
            <Btn onClick={() => onNavegar("partidas")}>{ehTurmaFechada ? t("inicio.abrir_encontro") : t("inicio.abrir_partida")}</Btn>
            <span style={{ alignSelf:"center", fontSize:12, color:C.dim }}>
              {ehTurmaFechada ? t("inicio.organize_presenca") : t("inicio.convoque")}
            </span>
          </div>
        </Card>
      ) : (
        <Card style={{ padding:"24px 28px", background:"linear-gradient(135deg,#103D2A,#174D36)" }}>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:6 }}>{t("inicio.agenda")}</div>
          <div style={{ fontSize:20, fontWeight:800, color:C.cream, marginBottom:12 }}>{ehTurmaFechada ? t("inicio.nenhum_encontro") : t("inicio.nenhuma_partida")}</div>
          <Btn onClick={() => onNavegar("partidas")}>+ {ehTurmaFechada ? t("inicio.registrar_encontro") : t("inicio.marcar_partida")}</Btn>
        </Card>
      )}

      {/* ── Pendências: partidas passadas sem placar ── */}
      {pendentesPlacar.length > 0 && (
        <button onClick={() => onNavegar("partidas")}
          style={{ textAlign:"left", background:C.gold+"14", border:`1px solid ${C.gold}`, borderRadius:12,
            padding:"16px 20px", cursor:"pointer", fontFamily:"inherit", color:C.cream,
            display:"flex", alignItems:"center", gap:14 }}>
          <span style={{ fontSize:24 }} aria-hidden="true">⚠️</span>
          <span style={{ flex:1 }}>
            <span style={{ fontWeight:800, color:C.gold }}>{t(pendentesPlacar.length === 1 ? "inicio.sem_placar_sing" : "inicio.sem_placar_plur", { n: pendentesPlacar.length })}</span>
            <span style={{ display:"block", fontSize:12, color:C.dim, marginTop:2 }}>{t("inicio.lancar_resultados")}</span>
          </span>
          <span style={{ color:C.gold, fontSize:20 }} aria-hidden="true">›</span>
        </button>
      )}

      {/* ── Último resultado ── */}
      {!ehTurmaFechada && ultimoResultado && (
        <Card style={{ padding:"18px 22px", display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
          <div style={{ flex:1, minWidth:180 }}>
            <div style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:4 }}>{t("inicio.ultimo_resultado")}</div>
            <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>
              <span style={{ color:resUlt.cor }}>{ultimoResultado.gols_marcados} × {ultimoResultado.gols_sofridos}</span>
              {" "}vs {ultimoResultado.adversario?.nome || t("inicio.adversario")}
            </div>
            <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>{fmtData(ultimoResultado.data)}</div>
          </div>
          <Badge label={resUlt.label} cor={resUlt.cor} />
        </Card>
      )}
      {ehTurmaFechada && ultimoEncontro && (
        <Card style={{ padding:"18px 22px" }}>
          <div style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:4 }}>{t("inicio.ultimo_encontro")}</div>
          <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>📅 {fmtDataA(ultimoEncontro.data)}</div>
        </Card>
      )}

      {/* Dicas do dia (rodízio diário) */}
      <DicasDoDia ehTurmaFechada={ehTurmaFechada} onNavegar={onNavegar} />

      {/* Aniversariantes do mês */}
      <AniversariantesDoMes idTime={idTime} />

      {/* Checklist de configuração: recolhido, para consulta */}
      <details>
        <summary style={{ cursor:"pointer", fontSize:12, color:C.dim, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", listStyle:"none", padding:"4px 0" }}>
          {t("inicio.rever_etapas")} <span style={{ color:C.win }}>({concluidas}/{etapas.length} ✓)</span>
        </summary>
        <div style={{ display:"flex", flexDirection:"column", gap:6, marginTop:10 }}>
          {etapas.map(etapa => (
            <button key={etapa.numero} onClick={() => onNavegar(etapa.menu)}
              style={{ textAlign:"left", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10,
                padding:"10px 16px", cursor:"pointer", fontFamily:"inherit", color:C.cream, fontSize:13,
                display:"flex", alignItems:"center", gap:10 }}>
              <span aria-hidden="true">{etapa.concluido ? "✅" : etapa.icone}</span>
              <span style={{ fontWeight:700 }}>{etapa.titulo}</span>
              <span style={{ marginLeft:"auto", color:C.gold }} aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      </details>

      {/* Convite para avaliar o app */}
      <Card style={{ padding:"20px 24px", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.gold}55` }}>
        <div style={{ display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
          <div style={{ fontSize:34 }} aria-hidden="true">⭐</div>
          <div style={{ flex:1, minWidth:200 }}>
            <div style={{ fontWeight:800, fontSize:16, color:C.cream, marginBottom:4 }}>{t("inicio.gostando")}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{t("inicio.deixe_avaliacao")}</div>
          </div>
          <Btn onClick={() => onNavegar("avaliar")} style={{ fontSize:13, whiteSpace:"nowrap" }}>{t("inicio.avaliar_app")}</Btn>
        </div>
      </Card>
    </div>
  );

  // ── Modo onboarding: a configuração ainda não terminou ──
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

      {/* Escolha do modo de registro de gols (só para times normais que ainda não definiram) */}
      {!ehTurmaFechada && time && !time.modo_gol && (
        <EscolherModoGol idTime={idTime} time={time} show={show} onDefinido={onModoGolDefinido} />
      )}

      {/* Header de boas-vindas */}
      <Card style={{ padding:"24px 28px", background:"linear-gradient(135deg,#103D2A,#174D36)" }}>
        <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:6 }}>
          {t("inicio.bemvindo")}
        </div>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:12 }}>
          {pct === 100 ? t("inicio.config_completa") : t("inicio.configure_passos", { n: etapas.length })}
        </div>

        {/* Barra de progresso */}
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:12 }}>
          <div style={{ flex:1, height:10, background:C.bg, borderRadius:5, overflow:"hidden" }}>
            <div style={{ width:`${pct}%`, height:"100%", background:C.gold, borderRadius:5, transition:"width 0.4s" }}/>
          </div>
          <span style={{ fontSize:14, fontWeight:800, color:C.gold, minWidth:40 }}>{pct}%</span>
        </div>

        <div style={{ fontSize:13, color:C.dim }}>
          {t("inicio.etapas_concluidas", { n: concluidas, total: etapas.length })}
          {proxima && <> · <span style={{ color:C.cream }}>{t("inicio.proxima_etapa", { titulo: proxima.titulo })}</span></>}
        </div>
        {pct === 100 && (
          <div style={{ marginTop:14, padding:"12px 16px", background:`${C.win}22`, border:`1px solid ${C.win}66`, borderRadius:10, fontSize:14, color:C.cream, fontWeight:600 }}>
            {t("inicio.tudo_pronto")}
          </div>
        )}
      </Card>

      {/* Aniversariantes do mês */}
      <AniversariantesDoMes idTime={idTime} />

      {/* Dicas do dia (rodízio diário) */}
      <DicasDoDia ehTurmaFechada={ehTurmaFechada} onNavegar={onNavegar} />

      {/* Lista de etapas */}
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {etapas.map((etapa) => {
          const bloqueado = false; // v1.54: ordem livre, a lista é sugestão

          return (
            <button key={etapa.numero}
              onClick={() => !bloqueado && onNavegar(etapa.menu)}
              disabled={bloqueado}
              style={{
                background: etapa.concluido ? C.surf2 : C.surface,
                border: `1px solid ${etapa.concluido ? C.win+"55" : bloqueado ? C.border : C.gold+"44"}`,
                borderRadius: 12,
                padding: "16px 20px",
                cursor: bloqueado ? "not-allowed" : "pointer",
                opacity: bloqueado ? 0.5 : 1,
                display: "flex",
                alignItems: "center",
                gap: 16,
                transition: "all 0.15s",
                width: "100%",
                textAlign: "left",
                fontFamily: "inherit",
                color: "inherit",
                fontSize: "inherit",
              }}
              onMouseEnter={e => { if (!bloqueado) e.currentTarget.style.background = C.surf2; }}
              onMouseLeave={e => { e.currentTarget.style.background = etapa.concluido ? C.surf2 : C.surface; }}
            >
              {/* Número/check */}
              <div style={{
                width: 44, height: 44, borderRadius: "50%", flexShrink: 0,
                background: etapa.concluido ? C.win+"33" : bloqueado ? C.surf2 : C.gold+"22",
                border: `2px solid ${etapa.concluido ? C.win : bloqueado ? C.border : C.gold}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: etapa.concluido ? 20 : 18,
              }}>
                {etapa.concluido ? "✅" : bloqueado ? "🔒" : etapa.icone}
              </div>

              {/* Conteúdo */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 3 }}>
                  <span style={{ fontWeight: 800, fontSize: 15, color: etapa.concluido ? C.win : C.cream }}>
                    {etapa.numero}. {etapa.titulo}
                  </span>
                  {etapa.concluido && (
                    <span style={{ fontSize: 11, color: C.win, background: C.win+"22", border:`1px solid ${C.win}44`, borderRadius:4, padding:"1px 6px", fontWeight:700 }}>
                      {t("inicio.concluido")}
                    </span>
                  )}
                  {!etapa.concluido && !bloqueado && proxima?.numero === etapa.numero && (
                    <span style={{ fontSize: 11, color: C.gold, background: C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:4, padding:"1px 6px", fontWeight:700 }}>
                      {t("inicio.proximo_badge")}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13, color: C.dim, marginBottom: 3 }}>{etapa.descricao}{etapa.detalhe ? <> · <span style={{ color: etapa.concluido ? C.win : C.gold, fontWeight:700 }}>{etapa.detalhe}</span></> : null}</div>
                <div style={{ fontSize: 11, color: C.dim, fontStyle: "italic" }}>{etapa.exemplo}</div>
                {!etapa.concluido && !bloqueado && (
                  <div style={{ fontSize: 11, color: C.gold, marginTop: 4 }}>ℹ️ {etapa.dica}</div>
                )}
              </div>

              {/* Seta */}
              {!bloqueado && (
                <span style={{ color: etapa.concluido ? C.win : C.gold, fontSize: 20, flexShrink: 0 }} aria-hidden="true">›</span>
              )}
            </button>
          );
        })}
      </div>

      {pct === 100 && (
        <Card style={{ padding:"20px 24px", textAlign:"center", background:C.win+"11", border:`1px solid ${C.win}44` }}>
          <div style={{ fontSize:32, marginBottom:8 }}>🎉</div>
          <div style={{ fontWeight:800, fontSize:18, color:C.win, marginBottom:6 }}>{t("inicio.sistema_configurado")}</div>
          <div style={{ fontSize:13, color:C.dim }}>
            {t("inicio.agora_partidas_antes")}<strong style={{color:C.cream}}>{t("menu.partidas")}</strong>{t("inicio.agora_partidas_depois")}
          </div>
        </Card>
      )}

      {/* Convite para avaliar o app */}
      <Card style={{ padding:"20px 24px", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.gold}55` }}>
        <div style={{ display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
          <div style={{ fontSize:34 }}>⭐</div>
          <div style={{ flex:1, minWidth:200 }}>
            <div style={{ fontWeight:800, fontSize:16, color:C.cream, marginBottom:4 }}>{t("inicio.gostando")}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{t("inicio.deixe_avaliacao")}</div>
          </div>
          <Btn onClick={() => onNavegar("avaliar")} style={{ fontSize:13, whiteSpace:"nowrap" }}>{t("inicio.avaliar_app")}</Btn>
        </div>
      </Card>
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// CONTROLE DE MENSALIDADES
// ══════════════════════════════════════════════════════════════

const STATUS_CFG = {
  pago:      { chave:"mensal.status_pago",     cor: C.win,  icon:"✅" },
  parcial:   { chave:"mensal.status_parcial",  cor: C.gold, icon:"⚠️" },
  nao_pago:  { chave:"mensal.status_nao_pago", cor: C.loss, icon:"❌" },
  isento:    { chave:"mensal.status_isento",   cor: C.dim,  icon:"🔵" },
};

// Moeda sempre em BRL (valor não muda); só a formatação segue o idioma.
function fmtMoeda(v, idioma) {
  if (v == null) return "—";
  const loc = idioma ? localeAtual(idioma) : localeNerd();
  return new Intl.NumberFormat(loc, { style: "currency", currency: "BRL" }).format(Number(v));
}
// Número decimal para CSV/exportação, separador conforme o idioma.
function fmtNumeroExport(v, idioma) {
  const txt = Number(v || 0).toFixed(2);
  const loc = idioma ? localeAtual(idioma) : localeNerd();
  return loc.startsWith("en") ? txt : txt.replace(".", ",");
}

function CrudMensalidades({ idTime, show, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const hoje = new Date();
  const [mesSel, setMesSel]   = useState(hoje.getMonth() + 1);
  const [anoSel, setAnoSel]   = useState(hoje.getFullYear());
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [modalJog, setModalJog] = useState(null);
  const [formPag, setFormPag]   = useState({});
  const [saving, setSaving]     = useState(false);
  const [abaRel, setAbaRel]     = useState("mensal"); // mensal | inadimplentes
  const { confirmar, dialogo } = useConfirm();

  const { data: times }     = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_time,nome,valor_mensalidade&limit=1`) : Promise.resolve([]), [idTime]);
  const time = times?.[0];

  const { data: jogadores } = useQuery(
    () => api.getAll(`jogador?id_time=eq.${time?.id_time}&id_jogador=gt.0&select=id_jogador,nome,apelido,camisa,foto_url,data_inicio,data_fim,telefone&order=nome.asc,id_jogador.asc`),
    [time?.id_time]
  );

  const { data: pagamentos, reload: reloadPag, error: erroPag } = useQuery(
    () => api.getAll(`mensalidade?id_time=eq.${time?.id_time}&mes=eq.${mesSel}&ano=eq.${anoSel}&select=*&order=id_mensalidade.asc`),
    [time?.id_time, mesSel, anoSel]
  );

  // Relatório — inadimplentes: qualquer saldo devedor até o mês ATUAL
  // (não pago ou parcial). O rótulo promete "todos em dia" — pendência
  // do mês corrente também entra, senão o gestor para de cobrar.
  const { data: todasMens, reload: reloadTodasMens, error: erroTodasMens } = useQuery(
    () => api.getAll(`mensalidade?id_time=eq.${time?.id_time}&select=*&order=ano.desc,mes.desc,id_mensalidade.desc`),
    [time?.id_time]
  );

  const _mesNum = (ano,mes)=>ano*12+mes;
  const _elegivel = (j,mes,ano) => {
    const ini=j.data_inicio?String(j.data_inicio).slice(0,7):null;
    const fim=j.data_fim?String(j.data_fim).slice(0,7):null;
    const ref=`${ano}-${String(mes).padStart(2,"0")}`;
    // Inativo (já saiu) não é cobrado do mês da saída em diante;
    // meses anteriores à saída seguem cobráveis (histórico).
    if (fim && String(j.data_fim).slice(0,10) <= hojeLocalYMD() && ref >= fim) return false;
    return (!ini||ref>=ini)&&(!fim||ref<=fim);
  };
  const _inicioCobranca = (()=>{ const regs=(todasMens||[]).map(m=>_mesNum(m.ano,m.mes)); const atual=_mesNum(hoje.getFullYear(),hoje.getMonth()+1); return regs.length?Math.min(...regs,atual):atual; })();
  const cobrancasMes = (mes,ano) => {
    if(_mesNum(ano,mes)<_inicioCobranca) return [];
    return (jogadores||[]).filter(j=>_elegivel(j,mes,ano)).map(j=>{
      const pag=(todasMens||[]).find(m=>m.id_jogador===j.id_jogador&&m.mes===mes&&m.ano===ano)||null;
      const esp=pag?.valor_esperado??(time?.valor_mensalidade||0), pg=pag?.valor_pago||0;
      // REGRA 13 (leitura): pago antigo devendo aparece como parcial/não pago
      return {...j,pag,status:normalizarStatusMensalidade(pag?.status||"nao_pago",esp,pg),valor_esperado:esp,valor_pago:pg,mes,ano};
    });
  };
  const jogadoresComStatus = cobrancasMes(mesSel,anoSel);

  const filtrados = filtroStatus === "todos"
    ? jogadoresComStatus
    : jogadoresComStatus.filter(j => j.status === filtroStatus);

  // Totais do mês
  const totalEsperado = jogadoresComStatus
    .filter(j => j.status !== "isento")
    .reduce((s, j) => s + (j.pag?.valor_esperado || time?.valor_mensalidade || 0), 0);
  const totalRecebido = jogadoresComStatus
    .reduce((s, j) => s + (j.pag?.valor_pago || 0), 0);
  const totalPendente = jogadoresComStatus
    .filter(j => j.status === "nao_pago" || j.status === "parcial")
    .reduce((s, j) => s + Math.max(0,(j.valor_esperado||0)-(j.valor_pago||0)), 0);

  const inadimplentes = (jogadores||[]).map(j=>{
    const debitos=[]; const atual=_mesNum(hoje.getFullYear(),hoje.getMonth()+1);
    for(let n=_inicioCobranca;n<=atual;n++){ const ano=Math.floor((n-1)/12),mes=n-ano*12; const c=cobrancasMes(mes,ano).find(x=>x.id_jogador===j.id_jogador); if(c&&(c.status==="nao_pago"||c.status==="parcial")&&Math.max(0,c.valor_esperado-c.valor_pago)>0) debitos.push({...c,_mesNum:n,valor_esperado:c.valor_esperado,valor_pago:c.valor_pago}); }
    const qualifica=debitos.length>0; // inclui o mês atual
    return {...j,debitos,qualifica,totalDev:debitos.reduce((sum,m)=>sum+Math.max(0,m.valor_esperado-m.valor_pago),0)};
  }).filter(j=>j.qualifica);

  if (erroPag || erroTodasMens) return <ErroLeitura onRetry={() => { reloadPag(); reloadTodasMens(); }}/>;

  function abrirModal(jog) {
    const valorPadrao = time?.valor_mensalidade || 0;
    setFormPag({
      id_jogador:     jog.id_jogador,
      id_time:        time?.id_time,
      mes:            mesSel,
      ano:            anoSel,
      status:         jog.status || jog.pag?.status || "nao_pago",
      valor_esperado: jog.pag?.valor_esperado ?? valorPadrao,
      valor_pago:     jog.pag?.valor_pago ?? 0,
      data_pagamento: jog.pag?.data_pagamento || null,
      observacoes:    jog.pag?.observacoes || "",
      _jog: jog,
    });
    setModalJog(jog);
  }

  function setFP(k, v) { setFormPag(f => ({ ...f, [k]: v })); }

  // Sincroniza o movimento de caixa de uma mensalidade (Opção A)
  // pago/parcial → cria ou atualiza movimento de receita; nao_pago/isento → remove
  async function sincronizarMovimentoMensalidade(id_mensalidade, dados, nomeJogador) {
    if (!id_mensalidade) return;
    try {
      const existentes = await api.get(`movimento_caixa?id_mensalidade=eq.${id_mensalidade}&select=id_movimento`);
      const temMov = existentes && existentes.length > 0;
      const geraReceita = (dados.status === "pago" || dados.status === "parcial") && Number(dados.valor_pago) > 0;

      if (geraReceita) {
        // achar o tipo "Mensalidade" (receita) do time
        const tipos = await api.get(`tipo_movimento?id_time=eq.${dados.id_time}&natureza=eq.receita&descricao=eq.Mensalidade&select=id_tipo_movimento&limit=1`);
        const idTipo = tipos?.[0]?.id_tipo_movimento || null;
        const body = {
          id_time: dados.id_time, id_tipo_movimento: idTipo, natureza: "receita",
          valor: Number(dados.valor_pago), data_movimento: dados.data_pagamento || hojeLocalYMD(),
          observacao: `Mensalidade ${String(dados.mes).padStart(2,"0")}/${dados.ano}${nomeJogador?` — ${nomeJogador}`:""}`,
          origem: "mensalidade", id_mensalidade,
          registrado_por: emailUsuarioLogado(),
        };
        if (temMov) await api.patch(`movimento_caixa?id_mensalidade=eq.${id_mensalidade}`, body);
        else await api.post(`movimento_caixa`, body);
      } else if (temMov) {
        // status virou nao_pago/isento → remove o movimento
        await api.delete(`movimento_caixa?id_mensalidade=eq.${id_mensalidade}`, { permitirZero:true });
      }
    } catch(e) {
      // Não bloqueia o fluxo principal da mensalidade (que já foi salva),
      // mas avisa que o lançamento no caixa não foi sincronizado.
      console.warn("Falha ao sincronizar movimento da mensalidade:", e?.message);
      show(tr("mensal.erro_caixa_sync"), "error");
    }
  }

  async function salvarPagamento() {
    const esp=Number(formPag.valor_esperado)||0, pgBruto=Number(formPag.valor_pago)||0;
    if(esp<0||pgBruto<0){show(tr("mensal.valores_negativos"),"error");return;}
    if(formPag.status==="parcial"&&pgBruto<=0){show(tr("mensal.parcial_sem_valor"),"error");return;}
    // REGRA 13 (salvar): status final sai dos valores, não só do botão —
    // pago menor que o esperado vira parcial (zero vira não pago) e
    // parcial que cobre o esperado vira pago.
    const statusFinal=normalizarStatusMensalidade(formPag.status,esp,pgBruto);
    const pg=(statusFinal==="nao_pago"||statusFinal==="isento")?0:pgBruto;
    const dataPag=(statusFinal==="pago"||statusFinal==="parcial")?(formPag.data_pagamento||hojeLocalYMD()):null;
    setSaving(true);
    try {
      const body = {
        id_jogador:    formPag.id_jogador,
        id_time:       formPag.id_time,
        mes:           formPag.mes,
        ano:           formPag.ano,
        status:        statusFinal,
        valor_esperado: esp,
        valor_pago:    pg,
        data_pagamento: dataPag,
        observacoes:   formPag.observacoes || null,
        atualizado_em: new Date().toISOString(),
      };

      const existe = modalJog.pag?.id_mensalidade;
      let idMens = existe;
      if (existe) {
        await api.patch(`mensalidade?id_mensalidade=eq.${existe}`, body);
      } else {
        const criado = await api.post(`mensalidade`, body);
        idMens = Array.isArray(criado) ? criado?.[0]?.id_mensalidade : criado?.id_mensalidade;
      }
      await sincronizarMovimentoMensalidade(idMens, body, modalJog.apelido || modalJog.nome);
      show(statusFinal!==formPag.status
        ? (statusFinal==="parcial" ? tr("mensal.salvo_parcial", { pago: fm(pg), esperado: fm(esp), falta: fm(Math.max(0,esp-pg)) })
          : statusFinal==="nao_pago" ? tr("mensal.salvo_nao_pago")
          : tr("mensal.salvo_pago"))
        : tr("mensal.pagamento_salvo"));
      setModalJog(null); reloadPag(); reloadTodasMens && reloadTodasMens();
    } catch(e) { show(tr("mensal.erro_salvar_pagamento"), "error"); }
    finally { setSaving(false); }
  }

  async function marcarPago(jog, opts = {}) {
    const valorPadrao = time?.valor_mensalidade || 0;
    const espPago = jog.pag?.valor_esperado ?? valorPadrao;
    const body = {
      id_jogador: jog.id_jogador, id_time: time?.id_time,
      // REGRA 13: um clique paga o esperado inteiro; status passa pela
      // mesma normalização dos outros caminhos (nunca "pago devendo").
      mes: mesSel, ano: anoSel, status: normalizarStatusMensalidade("pago", espPago, espPago),
      valor_esperado: espPago, valor_pago: espPago,
      data_pagamento: hojeLocalYMD(),
      atualizado_em: new Date().toISOString(),
    };
    try {
      let idMens = jog.pag?.id_mensalidade;
      if (idMens) {
        exigirLinhas(await api.patch(`mensalidade?id_mensalidade=eq.${idMens}`, body), tr("mensal.erro_marcar_pago_nome", { nome: jog.apelido||jog.nome }));
      } else {
        const criado = exigirLinhas(await api.post(`mensalidade`, body));
        idMens = criado?.[0]?.id_mensalidade;
      }
      await sincronizarMovimentoMensalidade(idMens, body, jog.apelido || jog.nome);
      if (!opts.silencioso) { show(tr("mensal.marcado_pago_nome", { nome: jog.apelido||jog.nome })); reloadPag(); reloadTodasMens && reloadTodasMens(); }
    } catch(e) {
      // Em lote, quem chama precisa saber da falha — engolir aqui fazia o
      // "marcar todos" contar falha como sucesso.
      if (opts.silencioso) throw e;
      show(tr("mensal.erro_marcar_pago", { msg: e.message }), "error");
    }
  }

  async function marcarTodosPagos(){
    const alvo=jogadoresComStatus.filter(j=>j.status==="nao_pago"||j.status==="parcial");
    if(!alvo.length){show(tr("mensal.ninguem_pendente"),"success");return;}
    if(!(await confirmar(tr(alvo.length===1 ? "mensal.marcar_todos_confirma_sing" : "mensal.marcar_todos_confirma_plur", { n: alvo.length }), { textoOk: tr("mensal.marcar_todos_ok") }))) return;
    setSaving(true); let ok=0; const falhas=[];
    for(const j of alvo){ try{ await marcarPago(j, { silencioso:true }); ok++; }catch(e){ falhas.push(j.apelido||j.nome); } }
    setSaving(false); reloadPag(); reloadTodasMens && reloadTodasMens();
    show(falhas.length ? tr(ok===1 ? "mensal.marcados_falhas_sing" : "mensal.marcados_falhas_plur", { n: ok, nomes: falhas.join(", ") }) : tr(ok===1 ? "mensal.marcados_sing" : "mensal.marcados_plur", { n: ok }), falhas.length?"error":"success");
  }
  if (!time) return <Spinner/>;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}

      {/* Abas */}
      <div style={{ display:"flex", gap:8 }}>
        {[{ id:"mensal", label:tr("mensal.aba_mensal") }, { id:"inadimplentes", label:tr("mensal.aba_inadimplentes") }, { id:"relatorio", label:tr("mensal.aba_relatorio") }].map(a => (
          <button key={a.id} onClick={() => setAbaRel(a.id)}
            style={{ background: abaRel===a.id ? C.gold : C.surface, color: abaRel===a.id ? "#0B3D2E" : C.dim,
              border:`1px solid ${abaRel===a.id ? C.gold : C.border}`, borderRadius:8, padding:"8px 18px",
              fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>
            {a.label}
          </button>
        ))}
      </div>

      {/* ── ABA MENSAL ── */}
      {abaRel === "mensal" && (<>
        {/* Seletor mês/ano + cards resumo */}
        <Card style={{ padding:"16px 20px" }}>
          <div style={{ display:"flex", alignItems:"center", gap:16, flexWrap:"wrap", justifyContent:"space-between" }}>
            <div style={{ display:"flex", alignItems:"center", gap:10 }}>
              <button onClick={() => { let m=mesSel-1, a=anoSel; if(m<1){m=12;a--;} setMesSel(m); setAnoSel(a); }} aria-label={tr("mensal.mes_anterior")}
                style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.dim, cursor:"pointer", padding:"10px 16px", fontFamily:"inherit", fontSize:16 }}>‹</button>
              <div style={{ textAlign:"center", minWidth:160 }}>
                <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>{nomeMes(idioma, mesSel)} {anoSel}</div>
                <div style={{ fontSize:11, color:C.dim }}>{tr("mensal.padrao", { valor: fm(time?.valor_mensalidade) })}</div>
              </div>
              <button onClick={() => { let m=mesSel+1, a=anoSel; if(m>12){m=1;a++;} setMesSel(m); setAnoSel(a); }} aria-label={tr("mensal.proximo_mes")}
                style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.dim, cursor:"pointer", padding:"10px 16px", fontFamily:"inherit", fontSize:16 }}>›</button>
              {(mesSel !== hoje.getMonth()+1 || anoSel !== hoje.getFullYear()) && (
                <button onClick={() => { setMesSel(hoje.getMonth()+1); setAnoSel(hoje.getFullYear()); }}
                  style={{ background:C.gold+"22", border:`1px solid ${C.gold}`, borderRadius:8, color:C.gold, cursor:"pointer", padding:"10px 14px", fontFamily:"inherit", fontSize:12, fontWeight:700, textTransform:"uppercase" }}>{tr("comum.hoje")}</button>
              )}
            </div>
            <div style={{ display:"flex", gap:12, flex:"1 1 280px" }}>
              {[
                { label:tr("mensal.esperado"), valor: fm(totalEsperado), cor: C.cream },
                { label:tr("mensal.recebido"), valor: fm(totalRecebido), cor: C.win },
                { label:tr("mensal.pendente"), valor: fm(totalPendente), cor: totalPendente>0 ? C.loss : C.win },
              ].map(s => (
                <div key={s.label} style={{ textAlign:"center", background:C.surf2, borderRadius:8, padding:"10px 16px", flex:1 }}>
                  <div style={{ fontSize:16, fontWeight:800, color:s.cor }}>{s.valor}</div>
                  <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase" }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Filtros de status */}
        <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
          {!readOnly && <Btn onClick={marcarTodosPagos} disabled={saving} style={{fontSize:11,padding:"6px 14px"}}>{tr("mensal.marcar_todos_pagos")}</Btn>}
          {[["todos",tr("comum.todos"),C.cream], ...Object.entries(STATUS_CFG).map(([k,v])=>[k,tr(v.chave),v.cor])].map(([k,l,c]) => (
            <button key={k} onClick={() => setFiltroStatus(k)}
              style={{ background: filtroStatus===k ? c+"33" : C.surface, color: filtroStatus===k ? c : C.dim,
                border:`1px solid ${filtroStatus===k ? c : C.border}`, borderRadius:8, padding:"5px 14px",
                fontFamily:"inherit", fontWeight:700, fontSize:11, cursor:"pointer", textTransform:"uppercase" }}>
              {l} {k !== "todos" && `(${jogadoresComStatus.filter(j=>j.status===k).length})`}
            </button>
          ))}
        </div>

        {/* Tabela de jogadores — separada em Pendentes e Quitados */}
        {(() => {
          const Linha = ({ j, i }) => {
            const cfg = STATUS_CFG[j.status] || STATUS_CFG.nao_pago;
            const esperado = j.pag?.valor_esperado ?? (time?.valor_mensalidade||0);
            const pago     = j.pag?.valor_pago || 0;
            const saldo    = esperado - pago;
            return (
              <tr key={j.id_jogador} style={{ background:i%2===0?C.surface:C.bg, transition:"background 0.1s" }}>
                <td data-label="#" style={{ padding:"11px 14px", color:C.dim, fontSize:12 }}>{j.camisa||"—"}</td>
                <td className="td-titulo" style={{ padding:"11px 14px", fontWeight:700 }}>
                  {j.apelido ? <>{j.apelido} <span style={{ color:C.dim, fontWeight:400, fontSize:11 }}>({j.nome})</span></> : j.nome}
                </td>
                <td data-label={tr("comum.status")} style={{ padding:"11px 14px" }}>
                  <span style={{ background:cfg.cor+"22", color:cfg.cor, border:`1px solid ${cfg.cor}44`, borderRadius:6, padding:"2px 10px", fontSize:11, fontWeight:700, whiteSpace:"nowrap", display:"inline-block" }}>
                    {cfg.icon} {tr(cfg.chave)}
                  </span>
                </td>
                <td data-label={tr("mensal.esperado")} style={{ padding:"11px 14px", color:C.dim }}>{j.status==="isento" ? "—" : fm(esperado)}</td>
                <td data-label={tr("mensal.status_pago")} style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{pago>0 ? fm(pago) : "—"}</td>
                <td data-label={tr("comum.saldo")} style={{ padding:"11px 14px", color: saldo>0 ? C.loss : C.win, fontWeight:700 }}>
                  {j.status==="isento" ? "—" : saldo>0 ? `-${fm(saldo)}` : saldo<0 ? tr("mensal.credito", { valor: fm(-saldo) }) : "✓"}
                </td>
                <td className="td-acoes" style={{ padding:"11px 14px", display:"flex", gap:8 }}>
                  {!readOnly && j.status !== "pago" && j.status !== "isento" && (
                    <Btn style={{ fontSize:11, padding:"4px 10px", background:C.winBg, color:"white" }}
                      onClick={() => marcarPago(j)}>{tr("mensal.pago_btn")}</Btn>
                  )}
                  <Btn variant="secondary" style={{ fontSize:11, padding:"4px 10px" }}
                    onClick={() => !readOnly && abrirModal(j)}
                    disabled={readOnly}>
                    {readOnly ? tr("comum.ver") : tr("comum.detalhes")}
                  </Btn>
                </td>
              </tr>
            );
          };
          const Tabela = ({ titulo, cor, dados }) => (
            <div>
              <div style={{ fontSize:11, color:cor, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${cor}`, paddingLeft:10 }}>{titulo} ({dados.length})</div>
              <Card style={{ padding:0, overflow:"hidden" }}>
                <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
                  <thead><tr style={{ background:C.surf2 }}>
                    {["#",tr("comum.jogador"),tr("comum.status"),tr("mensal.esperado"),tr("mensal.status_pago"),tr("comum.saldo"),tr("comum.acoes")].map(h => (
                      <th key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:11, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {dados.length === 0
                      ? <tr><td className="td-vazio" colSpan={7} style={{ padding:"18px 14px", textAlign:"center", color:C.dim, fontSize:13 }}>{tr("mensal.nenhum_nesta_situacao")}</td></tr>
                      : dados.map((j, i) => <Linha key={j.id_jogador} j={j} i={i} />)}
                  </tbody>
                </table></div>
              </Card>
            </div>
          );
          // Pendentes = não pagos + parciais (ainda devem). Quitados = pagos + isentos.
          const pendentes = filtrados.filter(j => j.status === "nao_pago" || j.status === "parcial");
          const quitados  = filtrados.filter(j => j.status === "pago" || j.status === "isento");
          // Se o usuário filtrou por um status específico, mostra uma tabela só (respeita o filtro)
          if (filtroStatus !== "todos") {
            return <Tabela titulo={tr("mensal.jogadores")} cor={C.gold} dados={filtrados} />;
          }
          return (
            <div style={{ display:"flex", flexDirection:"column", gap:24 }}>
              <Tabela titulo={tr("mensal.pendentes_titulo")} cor={C.loss} dados={pendentes} />
              <Tabela titulo={tr("mensal.pagos_isentos_titulo")} cor={C.win} dados={quitados} />
            </div>
          );
        })()}
      </>)}

      {/* ── ABA INADIMPLENTES ── */}
      {abaRel === "inadimplentes" && (
        <Card style={{ padding:0, overflow:"hidden" }}>
          <div style={{ padding:"16px 20px", borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ fontSize:15, fontWeight:700, color:C.cream }}>{tr("mensal.inadimplentes_titulo")}</div>
            <span style={{ background:C.loss+"22", color:C.loss, border:`1px solid ${C.loss}44`, borderRadius:8, padding:"4px 14px", fontSize:13, fontWeight:800 }}>
              {tr(inadimplentes.length===1 ? "mensal.jogadores_n_sing" : "mensal.jogadores_n_plur", { n: inadimplentes.length })}
            </span>
          </div>
          {inadimplentes.length === 0 ? (
            <div style={{ padding:32, textAlign:"center", color:C.win, fontSize:15, fontWeight:700 }}>
              {tr("mensal.nenhum_inadimplente")}
            </div>
          ) : (
            <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
              <thead><tr style={{ background:C.surf2 }}>
                {[tr("comum.jogador"),tr("mensal.meses_aberto"),tr("mensal.debito_total"),tr("comum.detalhes")].map(h => (
                  <th key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:11, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {inadimplentes.map((j,i) => (
                  <tr key={j.id_jogador} style={{ background:i%2===0?C.surface:C.bg }}>
                    <td className="td-titulo" style={{ padding:"12px 14px", fontWeight:700, color:C.cream }}>
                      {j.apelido||j.nome}
                    </td>
                    <td data-label={tr("mensal.meses_aberto")} style={{ padding:"12px 14px" }}>
                      <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                        {j.debitos.map(d => (
                          <span key={`${d.ano}-${d.mes}`} style={{ background:C.loss+"22", color:C.loss, border:`1px solid ${C.loss}44`, borderRadius:6, padding:"2px 8px", fontSize:11, fontWeight:700 }}>
                            {nomeMes(idioma, d.mes, "short")}/{d.ano}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td data-label={tr("mensal.debito_total")} style={{ padding:"12px 14px", color:C.loss, fontWeight:800, fontSize:15 }}>
                      {fm(j.totalDev)}
                    </td>
                    <td style={{ padding:"12px 14px" }}>
                      <span style={{ fontSize:11, color:C.dim }}>{tr(j.debitos.length===1 ? "mensal.meses_n_sing" : "mensal.meses_n_plur", { n: j.debitos.length })}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>
      )}

      {/* ── ABA RELATÓRIO ── */}
      {abaRel === "relatorio" && (
        <Card style={{ padding:20 }}>
          <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:16 }}>{tr("mensal.relatorio_mes_ano", { ano: anoSel })}</div>
          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
            <button onClick={() => setAnoSel(a=>a-1)} aria-label={tr("mensal.ano_anterior")}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", fontFamily:"inherit", fontSize:16 }}>‹</button>
            <div style={{ fontSize:16, fontWeight:800, color:C.cream, minWidth:80, textAlign:"center" }}>{anoSel}</div>
            <button onClick={() => setAnoSel(a=>a+1)} aria-label={tr("mensal.proximo_ano")}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", fontFamily:"inherit", fontSize:16 }}>›</button>
          </div>
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[tr("mensal.mes"),tr("mensal.pagos"),tr("mensal.parciais"),tr("mensal.nao_pagos"),tr("mensal.isentos"),tr("mensal.arrecadado"),tr("mensal.pendente")].map(h => (
                <th key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:11, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {[1,2,3,4,5,6,7,8,9,10,11,12].map((mesNum, idx) => { const mes = nomeMes(idioma, mesNum);
                const m = idx + 1;
                const mens = cobrancasMes(m,anoSel);
                const pagos    = mens.filter(p=>p.status==="pago").length;
                const parciais = mens.filter(p=>p.status==="parcial").length;
                const nao_pagos= mens.filter(p=>p.status==="nao_pago").length;
                const isentos  = mens.filter(p=>p.status==="isento").length;
                const arrec    = mens.reduce((s,p)=>s+(p.valor_pago||0), 0);
                const pend     = mens.filter(p=>p.status!=="isento").reduce((s,p)=>s+Math.max(0,(p.valor_esperado||0)-(p.valor_pago||0)), 0);
                const ehAtual  = m===mesSel && anoSel===hoje.getFullYear();
                return (
                  <tr key={m} style={{ background: ehAtual ? C.gold+"11" : idx%2===0?C.surface:C.bg,
                    cursor:"pointer" }} onClick={() => { setMesSel(m); setAbaRel("mensal"); }}>
                    <td className="td-titulo" style={{ padding:"11px 14px", fontWeight: ehAtual ? 800 : 400, color: ehAtual ? C.gold : C.cream }}>
                      {mes} {ehAtual && tr("mensal.atual")}
                    </td>
                    <td data-label={tr("mensal.pagos")} style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{pagos}</td>
                    <td data-label={tr("mensal.parciais")} style={{ padding:"11px 14px", color:C.gold }}>{parciais}</td>
                    <td data-label={tr("mensal.nao_pagos")} style={{ padding:"11px 14px", color:C.loss }}>{nao_pagos}</td>
                    <td data-label={tr("mensal.isentos")} style={{ padding:"11px 14px", color:C.dim }}>{isentos}</td>
                    <td data-label={tr("mensal.arrecadado")} style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{arrec>0?fm(arrec):"—"}</td>
                    <td data-label={tr("mensal.pendente")} style={{ padding:"11px 14px", color:pend>0?C.loss:C.dim }}>{pend>0?fm(pend):"—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          <div style={{ fontSize:11, color:C.dim, marginTop:8, fontStyle:"italic" }}>
            {tr("mensal.clique_mes")}
          </div>
        </Card>
      )}

      {/* Modal de detalhes/edição */}
      {modalJog && (
        <Modal title={tr("mensal.modal_titulo", { nome: modalJog.apelido||modalJog.nome, mes: nomeMes(idioma, mesSel), ano: anoSel })}
          onClose={() => setModalJog(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            {/* Status */}
            <div>
              <div style={{ fontSize:11, color:C.dim, textTransform:"uppercase", marginBottom:8 }}>{tr("comum.status")}</div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {Object.entries(STATUS_CFG).map(([k,v]) => (
                  <button key={k} onClick={() => {
                    setFP("status", k);
                    if (k === "pago") { setFP("valor_pago", formPag.valor_esperado); if(!formPag.data_pagamento) setFP("data_pagamento", hojeLocalYMD()); }
                    if (k === "isento") { setFP("valor_pago", 0); }
                    if (k === "nao_pago") setFP("valor_pago", 0);
                  }}
                    style={{ background: formPag.status===k ? v.cor+"33" : C.surface,
                      color: formPag.status===k ? v.cor : C.dim,
                      border:`2px solid ${formPag.status===k ? v.cor : C.border}`,
                      borderRadius:8, padding:"8px 16px", fontFamily:"inherit", fontWeight:700,
                      fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>
                    {v.icon} {tr(v.chave)}
                  </button>
                ))}
              </div>
            </div>
            {/* Valores */}
            {formPag.status !== "isento" && (
              <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                <Input label={tr("mensal.valor_esperado_rs")} type="number" min="0" step="0.01"
                  value={formPag.valor_esperado||""} onChange={e => setFP("valor_esperado", e.target.value)}/>
                <Input label={formPag.status==="parcial" ? tr("mensal.valor_pago_parcial_rs") : tr("mensal.valor_pago_rs")}
                  type="number" min="0" step="0.01"
                  value={formPag.valor_pago||""} onChange={e => setFP("valor_pago", e.target.value)}/>
              </div>
            )}
            {formPag.status !== "isento" && formPag.status !== "nao_pago" && (
              <Input label={tr("mensal.data_pagamento")} type="date"
                value={formPag.data_pagamento||""} onChange={e => setFP("data_pagamento", e.target.value)}/>
            )}
            <Input label={tr("comum.observacoes")} value={formPag.observacoes||""}
              onChange={e => setFP("observacoes", e.target.value)}/>
            {/* Saldo */}
            {formPag.status !== "isento" && (
              <div style={{ background: C.surf2, borderRadius:8, padding:"12px 16px", display:"flex", justifyContent:"space-between" }}>
                <span style={{ color:C.dim }}>{tr("mensal.saldo_devedor")}</span>
                <span style={{ fontWeight:800, fontSize:15, color:
                  (formPag.valor_esperado||0)-(formPag.valor_pago||0) > 0 ? C.loss : C.win }}>
                  {fm((formPag.valor_esperado||0)-(formPag.valor_pago||0))}
                </span>
              </div>
            )}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:4 }}>
              <Btn variant="secondary" onClick={() => setModalJog(null)}>{tr("comum.fechar")}</Btn>
              {!readOnly && <Btn onClick={salvarPagamento} disabled={saving}>{saving?tr("comum.salvando"):tr("comum.salvar")}</Btn>}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// PÁGINA DE AJUDA
// ══════════════════════════════════════════════════════════════
function PaginaAvaliar({ idTime, meusTimes, session, show, onEnviado }) {
  const { t } = useIdioma();
  const [nota, setNota] = useState(0);
  const [hover, setHover] = useState(0);
  const [texto, setTexto] = useState("");
  const [publicar, setPublicar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  // Time atual do admin (para snapshot de nome do time e preview do escudo)
  const vinculo = (meusTimes || []).find(vt => vt.id_time === idTime) || (meusTimes || [])[0];
  const nomeTime = vinculo?.time?.nome || t("avaliar.meu_time");
  const escudoUrl = vinculo?.time?.escudo_url || null;
  const meuNome = (typeof emailUsuarioLogado === "function" ? emailUsuarioLogado() : null) || t("aval.gestor");
  // nome de exibição: usa a parte antes do @ do email como fallback amigável
  const nomeExib = meuNome.includes("@") ? meuNome.split("@")[0] : meuNome;

  async function enviar() {
    if (!nota) { show(t("avaliar.erro_nota"), "error"); return; }
    if (!texto.trim()) { show(t("avaliar.erro_texto"), "error"); return; }
    if (texto.trim().length > 500) { show(t("avaliar.erro_tamanho"), "error"); return; }
    setEnviando(true);
    try {
      await api.post("avaliacao", {
        user_id: session?.user?.id,
        id_time: idTime || vinculo?.id_time || null,
        nota,
        texto: texto.trim(),
        publicar_identidade: publicar,
        nome_exibicao: publicar ? nomeExib : null,
        nome_time: publicar ? nomeTime : null,
        status: "pendente",
      });
      setEnviado(true);
      onEnviado && onEnviado();
    } catch (e) {
      show(t("avaliar.erro_enviar") + (e.message || e), "error");
    } finally { setEnviando(false); }
  }

  if (enviado) {
    return (
      <Card>
        <div style={{ textAlign:"center", padding:"30px 20px" }}>
          <div style={{ fontSize:52, marginBottom:16 }}>🎉</div>
          <div style={{ fontSize:20, fontWeight:800, color:C.cream, marginBottom:10 }}>{t("avaliar.enviada")}</div>
          <div style={{ fontSize:14, color:C.dim, maxWidth:440, margin:"0 auto", lineHeight:1.6 }}>
            {t("avaliar.obrigado")}
          </div>
        </div>
      </Card>
    );
  }

  const estrelaAtiva = hover || nota;
  return (
    <Card>
      <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:6 }}>{t("avaliar.titulo")}</div>
      <div style={{ fontSize:14, color:C.dim, marginBottom:26, lineHeight:1.5 }}>
        {t("avaliar.intro")}
      </div>

      <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:10 }}>{t("avaliar.que_nota")}</div>
      <div style={{ marginBottom:6 }}>
        {[1,2,3,4,5].map(n => (
          <span key={n} onClick={() => setNota(n)} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
            style={{ fontSize:44, cursor:"pointer", color: n <= estrelaAtiva ? C.gold : C.border, letterSpacing:6, transition:"color .1s" }}>★</span>
        ))}
      </div>
      <div style={{ fontSize:12, color:C.dim, marginBottom:24 }}>{nota ? t("avaliar.deu_nota", { n: nota }) : t("avaliar.toque_estrelas")}</div>

      <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:10 }}>{t("avaliar.experiencia")}</div>
      <textarea value={texto} onChange={e => setTexto(e.target.value.slice(0,500))} rows={4}
        placeholder={t("avaliar.placeholder")}
        style={{ width:"100%", background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"14px 16px", resize:"vertical", boxSizing:"border-box", lineHeight:1.5 }}/>
      <div style={{ fontSize:11, color:C.dim, textAlign:"right", marginTop:4, marginBottom:22 }}>{texto.length} / 500</div>

      <label style={{ display:"flex", alignItems:"flex-start", gap:12, background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:16, marginBottom:14, cursor:"pointer" }}>
        <input type="checkbox" checked={publicar} onChange={e => setPublicar(e.target.checked)} style={{ width:20, height:20, marginTop:2, flexShrink:0, accentColor:C.gold }}/>
        <div style={{ fontSize:13, color:C.cream, lineHeight:1.5 }}>
          <b style={{ color:C.gold }}>{t("avaliar.publicar")}</b><br/>
          {t("avaliar.publicar_desc")}
          <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:10, paddingTop:10, borderTop:`1px solid ${C.border}` }}>
            {publicar && escudoUrl
              ? <img src={escudoUrl} alt="" style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }} onError={e => { e.currentTarget.style.display="none"; }}/>
              : <div style={{ width:32, height:32, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:900, color:C.cream }}>{publicar ? (nomeTime[0]||"?").toUpperCase() : "?"}</div>}
            <div style={{ fontSize:12, color:C.dim }}>
              {t("avaliar.aparecer_como")} <b style={{ color:C.cream }}>{publicar ? `${nomeExib} · ${nomeTime}` : t("aval.gestor_amador")}</b>
            </div>
          </div>
        </div>
      </label>

      <div style={{ background:`${C.gold}1F`, border:`1px solid ${C.gold}`, borderRadius:10, padding:"14px 16px", fontSize:13, color:C.cream, lineHeight:1.5, marginBottom:22 }}>
        {t("avaliar.analise")}
      </div>

      <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
        <Btn onClick={enviar} disabled={enviando || !texto.trim() || !nota}>{enviando ? t("login.enviando") : t("avaliar.enviar")}</Btn>
      </div>
    </Card>
  );
}

function PaginaIndique({ show }) {
  const { t } = useIdioma();
  const recursos = [
    ["📅", t("home.hero.item1_tit"), t("home.hero.item1_desc")],
    ["📋", t("home.hero.item2_tit"), t("home.hero.item2_desc")],
    ["📊", t("indique.estatisticas_tit"), t("indique.estatisticas_desc")],
    ["💰", t("home.hero.item3_tit"), t("home.hero.item3_desc")],
    ["🧾", t("menu.mensalidades"), t("indique.mensalidades_desc")],
    ["🎟️", t("home.hero.item4_tit"), t("home.hero.item4_desc")],
    ["✅", t("indique.presenca_tit"), t("indique.presenca_desc")],
    ["🎲", t("indique.sorteio_tit"), t("indique.sorteio_desc")],
    ["🔒", t("home.hero.item5_tit"), t("home.hero.item5_desc")],
  ];
  function copiarLink() {
    try { navigator.clipboard.writeText("https://nerddocampo.com.br"); show && show(t("indique.link_copiado"), "success"); }
    catch { show && show("nerddocampo.com.br", "success"); }
  }
  async function compartilhar() {
    const texto = t("indique.texto_share");
    try { if (navigator.share) { await navigator.share({ text: texto }); return; } } catch { /* cancelou */ }
    copiarLink();
  }
  return (
    <Card>
      <div style={{ textAlign:"center", marginBottom:24 }}>
        <div style={{ fontSize:20, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("indique.titulo")}</div>
        <div style={{ fontSize:14, color:C.dim, maxWidth:560, margin:"0 auto", lineHeight:1.6 }}>
          {t("indique.intro")}
        </div>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(150px, 1fr))", gap:12, marginBottom:28 }}>
        {recursos.map(([ic, tit, desc]) => (
          <div key={tit} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 14px", textAlign:"left" }}>
            <div style={{ fontSize:24, marginBottom:6 }}>{ic}</div>
            <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginBottom:4 }}>{tit}</div>
            <div style={{ fontSize:12, color:C.dim, lineHeight:1.5 }}>{desc}</div>
          </div>
        ))}
      </div>

      <div style={{ textAlign:"center", marginBottom:24 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:5, marginBottom:6, flexWrap:"wrap" }}>
          <span style={{ fontSize:14, color:C.dim, marginRight:6 }}>{t("home.preco.pergunta")}</span>
          <span style={{ fontSize:26, fontWeight:900, color:C.cream }}>R$</span>
          <span style={{ fontSize:32, lineHeight:1 }} role="img" aria-label={t("login.zero")}>⚽</span>
          <span style={{ fontSize:26, fontWeight:900, color:C.cream }}>,00</span>
          <span style={{ fontSize:14, color:C.gold, fontWeight:800, marginLeft:6 }}>{t("home.preco.zero")}</span>
        </div>
        <div style={{ fontSize:12, color:C.dim }}>{t("home.preco.legenda")}</div>
      </div>

      <div style={{ display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap" }}>
        <Btn onClick={compartilhar} style={{ fontSize:14 }}>{t("indique.compartilhar")}</Btn>
        <a href="/conheca" target="_blank" rel="noopener noreferrer" style={{ background:"none", border:`1px solid ${C.gold}`, borderRadius:10, color:C.gold, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 24px", cursor:"pointer", textDecoration:"none", display:"inline-block" }}>
          {t("indique.ver_apresentacao")}
        </a>
        <a href="/?cadastro=1" target="_blank" rel="noopener noreferrer" style={{ background:C.gold, border:"none", borderRadius:10, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 24px", cursor:"pointer", textDecoration:"none", display:"inline-block" }}>
          {t("indique.solicitar_time")}
        </a>
      </div>
      <div style={{ textAlign:"center", marginTop:18, fontSize:12, color:C.dim, fontStyle:"italic" }}>
        {t("indique.rodape")}
      </div>
    </Card>
  );
}

const DICAS = [
  { ic:"📥", id:"planilha" },
  { ic:"📅", id:"use_o_que_precisar" },
  { ic:"📲", id:"imagens_grupo" },
  { ic:"🏆", id:"elege_craque" },
  { ic:"👑", id:"craque_ano" },
  { ic:"✅", id:"presenca_link" },
  { ic:"⚽", id:"escalacao" },
  { ic:"🎯", id:"gols_assistencia" },
  { ic:"💰", id:"mensalidade" },
  { ic:"💵", id:"caixa" },
  { ic:"🎉", id:"eventos" },
  { ic:"📊", id:"vitrine" },
  { ic:"👥", id:"um_login" },
  { ic:"🎂", id:"idade" },
  { ic:"📈", id:"relatorio" },
  { ic:"📍", id:"link_local" },
  { ic:"📅", id:"remarcou" },
  { ic:"🕐", id:"horario" },
];
const DICAS_TURMA = [
  { ic:"🎽", id:"times_internos" },
  { ic:"🧺", id:"lavagem" },
  { ic:"🤝", id:"financeiro_encontro" },
];

// Duas dicas por dia, girando pela data: no dia seguinte entram as próximas da lista.
// Estável dentro do mesmo dia (abrir várias vezes mostra as mesmas) e sem guardar nada.
function DicasDoDia({ ehTurmaFechada, onNavegar, quantas = 2 }) {
  const { t } = useIdioma();
  const lista = ehTurmaFechada ? [...DICAS, ...DICAS_TURMA] : DICAS;
  const hoje = new Date();
  const diaAno = Math.floor((hoje - new Date(hoje.getFullYear(), 0, 0)) / 86400000);
  const inicio = (diaAno * quantas) % lista.length;
  const doDia = Array.from({ length: Math.min(quantas, lista.length) }, (_, k) => lista[(inicio + k) % lista.length]);

  return (
    <Card style={{ padding:"14px 18px", border:`1px solid ${C.gold}55` }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
        <span style={{ fontSize:11, color:C.gold, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em" }}>{t("dicas.voce_sabia")}</span>
        {onNavegar && (
          <button onClick={() => onNavegar("dicas")}
            style={{ background:"none", border:"none", color:C.dim, fontSize:11, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit", padding:0 }}>
            {t("dicas.ver_todas")}
          </button>
        )}
      </div>
      {doDia.map((dica, i) => (
        <div key={dica.id} style={{ display:"flex", gap:11, alignItems:"flex-start", padding:"9px 0", borderTop: i === 0 ? "none" : `1px solid ${C.border}` }}>
          <span style={{ fontSize:20, flexShrink:0, lineHeight:1.2 }} aria-hidden="true">{dica.ic}</span>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:C.gold, marginBottom:2 }}>{t(`dicas.${dica.id}_tit`)}</div>
            <div style={{ fontSize:12, color:C.cream, lineHeight:1.45 }}>{t(`dicas.${dica.id}_curta`)}</div>
          </div>
        </div>
      ))}
      <div style={{ borderTop:`1px solid ${C.border}`, marginTop:4, paddingTop:9, fontSize:11, color:C.dim, textAlign:"center", fontStyle:"italic" }}>
        {t("dicas.volte_amanha")}
      </div>
    </Card>
  );
}

// ── Premiação / Lenda do Ano ──────────────────────────────────
// Categorias que somam pontos na Lenda. As "por colocação" (Fair Play e
// Assiduidade) pontuam pela posição; as demais, proporcional ao valor
// (valor/líder × 100). Cavalo do Ano fica FORA da Lenda (troféu de zoeira).
const PREMIO_CATS = [
  { id:"craque",        peso:"peso_craque",        ic:"⭐", nome:"Craque do Ano",  sub:"votos da galera",    campo:"craque_titulos",  modo:"prop", unidade:"voto" },
  { id:"artilheiro",    peso:"peso_artilheiro",    ic:"🥅", nome:"Artilheiro",      sub:"gols na temporada",  campo:"gols",            modo:"prop", unidade:"gol" },
  { id:"garcom",        peso:"peso_garcom",        ic:"🅰️", nome:"Garçom",          sub:"assistências",       campo:"assistencias",    modo:"prop", unidade:"assist." },
  { id:"assiduidade",   peso:"peso_assiduidade",   ic:"🎯", nome:"Assiduidade",     sub:"presença nos jogos", campo:"jogos",           modo:"pos",  unidade:"jogo" },
  { id:"fairplay",      peso:"peso_fairplay",      ic:"🕊️", nome:"Fair Play",       sub:"menos cartões",      campo:"cartoes",         modo:"posinv", unidade:"cartão" },
  { id:"aproveitamento",peso:"peso_aproveitamento",ic:"📈", nome:"Aproveitamento",  sub:"% de vitórias",      campo:"aproveitamento_pct", modo:"prop", unidade:"%" },
  { id:"rodizio",       peso:"peso_rodizio",       ic:"🍊", nome:"Rei do rodízio",  sub:"turma fechada",      campo:"vitorias_internas", modo:"prop", unidade:"vitória", tf:true },
  { id:"lavagem",       peso:"peso_lavagem",       ic:"🧺", nome:"Colega da lavagem", sub:"turma fechada",    campo:"lavagens",        modo:"prop", unidade:"lavagem", tf:true },
];

// Pontos de posição: 1º=100 e cai proporcional até o último colocado.
function _pontosPorColocacao(n, i) { return n <= 1 ? 100 : Math.round((100 * (n - i)) / n); }

// Calcula os pontos (0–100) de uma categoria para uma lista de jogadores já filtrada.
function _rankearCategoria(lista, cat) {
  const comValor = lista
    .map(j => ({ ...j, _valor: Number(j[cat.campo] || 0) }))
    .filter(j => cat.modo === "posinv" ? true : j._valor > 0); // no fair play, zero cartão é o melhor
  if (cat.modo === "prop") {
    const lider = Math.max(...comValor.map(j => j._valor), 0);
    const rank = comValor
      .map(j => ({ ...j, _pts: lider > 0 ? Math.round((100 * j._valor) / lider) : 0 }))
      .sort((a, b) => b._valor - a._valor);
    return rank;
  }
  // "pos": mais é melhor (assiduidade). "posinv": menos é melhor (fair play).
  const ordenada = [...comValor].sort((a, b) =>
    cat.modo === "posinv" ? a._valor - b._valor : b._valor - a._valor);
  const n = ordenada.length;
  return ordenada.map((j, i) => ({ ...j, _pts: _pontosPorColocacao(n, i) }));
}

function PaginaPremiacao({ idTime, temporada, ehTurmaFechada, show, readOnly }) {
  const { t } = useIdioma();
  const { data: cfgRaw, loading: loadCfg, reload: reloadCfg } = useQuery(
    () => idTime ? api.get(`premiacao_config?id_time=eq.${idTime}&select=*`) : Promise.resolve([]), [idTime]);
  const { data: base, loading: loadBase } = useQuery(
    () => temporada?.id_temporada ? api.get(`vw_premiacao_base?id_temporada=eq.${temporada.id_temporada}&select=*`) : Promise.resolve([]),
    [temporada?.id_temporada]);
  const { data: rodizio } = useQuery(
    () => (ehTurmaFechada && temporada?.id_temporada) ? api.get(`vw_premiacao_rodizio?id_temporada=eq.${temporada.id_temporada}&select=*`) : Promise.resolve([]),
    [temporada?.id_temporada, ehTurmaFechada]);
  const { data: turmaJogsPremio } = useQuery(
    () => (ehTurmaFechada && temporada?.id_temporada) ? api.get(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=*`).catch(()=>[]) : Promise.resolve([]),
    [temporada?.id_temporada, ehTurmaFechada]);
  const { data: lavagem } = useQuery(
    () => (ehTurmaFechada && temporada?.id_temporada) ? api.get(`vw_premiacao_lavagem?id_temporada=eq.${temporada.id_temporada}&select=*`) : Promise.resolve([]),
    [temporada?.id_temporada, ehTurmaFechada]);

  const PADRAO = { peso_craque:5, peso_artilheiro:4, peso_garcom:3, peso_assiduidade:2, peso_fairplay:1, peso_aproveitamento:2, peso_rodizio:0, peso_lavagem:0, minimo_jogos:5 };
  const [cfg, setCfg] = useState(PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [abertos, setAbertos] = useState({});
  useEffect(() => { if (cfgRaw) setCfg(cfgRaw[0] ? { ...PADRAO, ...cfgRaw[0] } : PADRAO); }, [cfgRaw]);

  // junta rodízio e lavagem (turma fechada) na base por jogador
  const jogadores = useMemo(() => {
    const mapaR = {}; (rodizio||[]).forEach(r => { mapaR[r.id_jogador] = r.vitorias_internas; });
    const mapaL = {}; (lavagem||[]).forEach(l => { mapaL[l.id_jogador] = l.lavagens; });
    const mapa={}; (base||[]).forEach(j=>{mapa[j.id_jogador]={...j};});
    (turmaJogsPremio||[]).forEach(j=>{ const a=mapa[j.id_jogador]||{id_jogador:j.id_jogador,nome:j.nome,apelido:j.apelido,foto_url:j.foto_url,jogos:0,gols:0,assistencias:0,cartoes:0,craque_titulos:0,aproveitamento_pct:0};
      a.jogos=(a.jogos||0)+(j.presencas||0); a.gols=(a.gols||0)+(j.gols||0); a.assistencias=(a.assistencias||0)+(j.assistencias||0);
      a.cartoes=(a.cartoes||0)+(j.cartoes_amarelos||j.cartao_amarelo||0)+(j.cartoes_vermelhos||j.cartao_vermelho||0);
      if(!a.nome)a.nome=j.nome; if(!a.apelido)a.apelido=j.apelido; mapa[j.id_jogador]=a; });
    return Object.values(mapa).map(j => ({ ...j, vitorias_internas: mapaR[j.id_jogador]||j.vitorias_internas||0, lavagens: mapaL[j.id_jogador]||0 }));
  }, [base, rodizio, lavagem, turmaJogsPremio]);

  const catsAtivas = PREMIO_CATS.filter(c => (!c.tf || ehTurmaFechada) && Number(cfg[c.peso]||0) > 0);

  // filtra pelo mínimo de jogos e monta rankings + lenda
  const { lenda, porCategoria } = useMemo(() => {
    const elegiveis = jogadores.filter(j => Number(j.jogos||0) >= Number(cfg.minimo_jogos||0));
    const porCategoria = {};
    const pontosLenda = {}; // id_jogador -> soma ponderada
    catsAtivas.forEach(cat => {
      const rank = _rankearCategoria(elegiveis, cat);
      porCategoria[cat.id] = rank;
      const peso = Number(cfg[cat.peso]||0);
      rank.forEach(j => { pontosLenda[j.id_jogador] = (pontosLenda[j.id_jogador]||0) + j._pts * peso; });
    });
    const lenda = elegiveis
      .map(j => ({ ...j, _total: Math.round(pontosLenda[j.id_jogador]||0) }))
      .filter(j => j._total > 0)
      .sort((a, b) => b._total - a._total);
    return { lenda, porCategoria };
  }, [jogadores, cfg, catsAtivas]);

  // Cavalo do Ano — mais cartões, fora da lenda, COM o mesmo mínimo
  const cavalo = useMemo(() =>
    [...jogadores].filter(j => Number(j.cartoes||0) > 0 && Number(j.jogos||0) >= Number(cfg.minimo_jogos||0)).sort((a, b) => b.cartoes - a.cartoes).slice(0, 5),
  [jogadores, cfg.minimo_jogos]);
  const temPontuacaoSemMinimo = (cat) => jogadores.some(j => Number(j[cat.campo]||0) > 0 && Number(j.jogos||0) < Number(cfg.minimo_jogos||0));

  async function salvar() {
    setSalvando(true);
    const body = {
      id_time: idTime,
      peso_craque:cfg.peso_craque, peso_artilheiro:cfg.peso_artilheiro, peso_garcom:cfg.peso_garcom,
      peso_assiduidade:cfg.peso_assiduidade, peso_fairplay:cfg.peso_fairplay, peso_aproveitamento:cfg.peso_aproveitamento,
      peso_rodizio:cfg.peso_rodizio, peso_lavagem:cfg.peso_lavagem, minimo_jogos:cfg.minimo_jogos,
      atualizado_em: new Date().toISOString(),
    };
    try {
      await sb(`premiacao_config?on_conflict=id_time`, { method:"POST", body: JSON.stringify(body), prefer: "resolution=merge-duplicates" });
      show && show(t("premio.config_salva")); reloadCfg && reloadCfg();
    } catch { show && show(t("premio.erro_salvar"), "error"); }
    setSalvando(false);
  }

  function passo(campo, delta, max = 10) {
    setCfg(c => ({ ...c, [campo]: Math.max(0, Math.min(max, Number(c[campo]||0) + delta)) }));
  }

  if (loadCfg || loadBase) return <Spinner/>;
  if (!temporada?.id_temporada) return <EstadoVazio icone="📆" titulo={t("premio.sem_temporada_titulo")} texto={t("premio.sem_temporada_texto")} />;

  const avatar = (j, tam = 40) => j.foto_url
    ? <img src={j.foto_url} alt="" style={{ width:tam, height:tam, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
    : <div style={{ width:tam, height:tam, borderRadius:"50%", background:_corAvatar(j.nome), display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:tam*0.34 }}>{_iniciais(j.nome)}</div>;
  const nomeJ = j => j.apelido || j.nome || "—";

  const Stepper = ({ campo, max = 10 }) => (
    <span style={{ display:"flex", alignItems:"center", flexShrink:0 }}>
      <button onClick={() => passo(campo, -1, max)} disabled={readOnly} style={{ width:30, height:30, border:`1px solid ${C.border}`, background:C.surf2, color:C.cream, fontSize:17, fontWeight:700, cursor:readOnly?"default":"pointer", borderRadius:"7px 0 0 7px" }}>−</button>
      <span style={{ width:38, height:30, borderTop:`1px solid ${C.border}`, borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:800, color:Number(cfg[campo])>0?C.gold:C.dim, background:C.bg }}>{cfg[campo]}</span>
      <button onClick={() => passo(campo, +1, max)} disabled={readOnly} style={{ width:30, height:30, border:`1px solid ${C.border}`, background:C.surf2, color:C.cream, fontSize:17, fontWeight:700, cursor:readOnly?"default":"pointer", borderRadius:"0 7px 7px 0" }}>+</button>
    </span>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>🏆 {t("premio.titulo")}</div>

      {/* CONFIG */}
      <Card style={{ padding:"14px 16px" }}>
        <div style={{ fontSize:11, color:C.gold, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>{t("premio.peso_titulo")}</div>
        <div style={{ fontSize:12, color:C.dim, marginBottom:10, lineHeight:1.4 }}>{t("premio.peso_explica")}</div>
        {PREMIO_CATS.filter(c => !c.tf || ehTurmaFechada).map(cat => (
          <div key={cat.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 0", borderBottom:`1px solid ${C.border}` }}>
            <span style={{ fontSize:19, width:26, textAlign:"center", flexShrink:0 }} aria-hidden="true">{cat.ic}</span>
            <span style={{ flex:1, fontSize:13.5, color:C.cream, fontWeight:600 }}>{t(`premio.${cat.id}.nome`)}<small style={{ display:"block", color:C.dim, fontSize:11, fontWeight:400 }}>{t(`premio.${cat.id}.sub`)}</small></span>
            <Stepper campo={cat.peso}/>
          </div>
        ))}
        <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:12, paddingTop:12, borderTop:`1px dashed ${C.border}` }}>
          <span style={{ flex:1, fontSize:13, color:C.cream, fontWeight:600 }}>🎮 {t("premio.minimo_jogos")}</span>
          <Stepper campo="minimo_jogos" max={100}/>
        </div>
        {!readOnly && (
          <button onClick={salvar} disabled={salvando} style={{ marginTop:12, width:"100%", background:C.gold, color:"#0B3D2E", border:"none", borderRadius:8, padding:11, fontSize:13, fontWeight:800, cursor:salvando?"default":"pointer" }}>
            {salvando ? t("comum.salvando") : t("premio.salvar_config")}
          </button>
        )}
      </Card>

      {/* LENDA DO ANO */}
      <Card style={{ padding:"14px 16px" }}>
        <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:12 }}>
          <span style={{ fontSize:20 }}>👑</span>
          <span style={{ fontSize:15, fontWeight:800, color:C.gold }}>{t("premio.lenda_titulo")} {temporada?.nome ? `· ${temporada.nome}` : ""}</span>
        </div>
        {lenda.length === 0 ? (
          <div style={{ fontSize:13, color:C.dim, padding:"8px 0" }}>{jogadores.length && !jogadores.some(j=>Number(j.jogos||0)>=Number(cfg.minimo_jogos||0)) ? t("premio.lenda_minimo",{n:cfg.minimo_jogos}) : t("premio.lenda_vazio")}</div>
        ) : (
          <>
            <div style={{ display:"flex", alignItems:"flex-end", gap:8, justifyContent:"center", marginBottom:8 }}>
              {[lenda[1], lenda[0], lenda[2]].map((j, k) => j ? (
                <div key={j.id_jogador} style={{ flex:1, textAlign:"center", background:C.surf2, borderRadius:"10px 10px 0 0", padding: k===1?"16px 4px 8px":"10px 4px 8px" }}>
                  <div style={{ fontSize:24 }}>{k===1?"🥇":k===0?"🥈":"🥉"}</div>
                  <div style={{ margin:"4px auto" }}>{avatar(j, k===1?48:40)}</div>
                  <div style={{ fontSize:12, fontWeight:700, color:C.cream, lineHeight:1.15 }}>{nomeJ(j)}</div>
                  <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginTop:3 }}>{j._total}</div>
                </div>
              ) : <div key={k} style={{ flex:1 }}/>) }
            </div>
            {lenda.slice(3).map((j, i) => (
              <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 0", borderBottom: i===lenda.slice(3).length-1?"none":`1px solid ${C.border}`, fontSize:13 }}>
                <span style={{ width:20, color:C.dim, fontWeight:800, textAlign:"center" }}>{1+lenda.filter(x=>x._total>j._total).length}</span>
                <span style={{ flex:1, color:C.cream, fontWeight:600 }}>{nomeJ(j)}</span>
                <span style={{ color:C.gold, fontWeight:800 }}>{j._total}</span>
              </div>
            ))}
          </>
        )}
      </Card>

      {/* CATEGORIAS */}
      {catsAtivas.length > 0 && (
        <div style={{ fontSize:11, color:C.gold, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em", margin:"2px 4px" }}>{t("premio.melhor_categoria")}</div>
      )}
      {catsAtivas.map(cat => {
        const rank = porCategoria[cat.id] || [];
        const aberto = abertos[cat.id];
        return (
          <Card key={cat.id} style={{ padding:0, overflow:"hidden" }}>
            <button onClick={() => setAbertos(a => ({ ...a, [cat.id]: !a[cat.id] }))}
              style={{ width:"100%", display:"flex", alignItems:"center", gap:8, padding:"11px 14px", background:C.surf2, border:"none", cursor:"pointer", fontFamily:"inherit" }}>
              <span style={{ fontSize:17 }}>{cat.ic}</span>
              <span style={{ flex:1, textAlign:"left", fontSize:13.5, fontWeight:700, color:C.cream }}>{t(`premio.${cat.id}.nome`)}</span>
              <span style={{ fontSize:11, color:C.gold, fontWeight:800, background:"rgba(232,160,32,.14)", borderRadius:20, padding:"2px 9px" }}>{t("premio.peso_n", { n: cfg[cat.peso] })}</span>
              <span style={{ color:C.dim, fontSize:12 }}>{aberto?"▲":"▼"}</span>
            </button>
            {aberto && (
              <div style={{ padding:"4px 14px 8px" }}>
                {rank.length === 0 ? <div style={{ fontSize:12, color:C.dim, padding:"8px 0" }}>{temPontuacaoSemMinimo(cat) ? t("premio.ninguem_minimo",{n:cfg.minimo_jogos}) : t("premio.ninguem")}</div> :
                  rank.map((j, i) => (
                    <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 0", borderBottom: i===rank.length-1?"none":`1px solid ${C.border}`, fontSize:13 }}>
                      <span style={{ width:22, textAlign:"center", fontWeight:800, color: i===0?C.gold:C.dim }}>{(1+rank.filter(x=>x._valor>j._valor).length)===1?"🥇":1+rank.filter(x=>x._valor>j._valor).length}</span>
                      <span style={{ flex:1, color:C.cream, fontWeight:600 }}>{nomeJ(j)} <span style={{ color:C.dim, fontSize:12 }}>· {j._valor}{cat.unidade==="%"?"%":` ${t(j._valor!==1 ? `premio.${cat.id}.un_p` : `premio.${cat.id}.un_s`)}`}</span></span>
                      <span style={{ color:C.gold, fontWeight:800 }}>{j._pts}</span>
                    </div>
                  ))}
              </div>
            )}
          </Card>
        );
      })}

      {/* CAVALO DO ANO */}
      {cavalo.length > 0 && (
        <div style={{ border:`1px dashed ${C.loss}`, background:"rgba(229,57,53,.08)", borderRadius:12, padding:"13px 15px" }}>
          <div style={{ fontSize:14, fontWeight:800, color:"#ff6b66", marginBottom:3 }}>🐴 {t("premio.cavalo_titulo")}</div>
          <div style={{ fontSize:11, color:C.dim, marginBottom:10 }}>{t("premio.cavalo_sub")} {t("premio.cavalo_minimo",{n:cfg.minimo_jogos})}</div>
          {cavalo.map((j, i) => (
            <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 0", borderBottom: i===cavalo.length-1?"none":"1px solid rgba(229,57,53,.2)", fontSize:13 }}>
              <span style={{ width:22, textAlign:"center", fontWeight:800, color:"#ff6b66" }}>{i===0?"🐴":i+1}</span>
              <span style={{ flex:1, color:C.cream, fontWeight:600 }}>{nomeJ(j)}</span>
              <span style={{ color:"#ff6b66", fontWeight:800 }}>{j.amarelos}🟨{Number(j.vermelhos)>0?` · ${j.vermelhos}🟥`:""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PaginaDicas({ ehTurmaFechada }) {
  const { t } = useIdioma();
  const lista = ehTurmaFechada ? [...DICAS, ...DICAS_TURMA] : DICAS;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16, maxWidth:720 }}>
      <div style={{ marginBottom:4 }}>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em" }}>
          {t("dicas.voce_sabia")}
        </div>
        <div style={{ fontSize:13, color:C.dim, marginTop:6, lineHeight:1.6 }}>
          {t("dicas.intro")}
        </div>
      </div>
      {lista.map((dica, i) => (
        <Card key={i} style={{ padding:20, display:"flex", gap:16, alignItems:"flex-start" }}>
          <div style={{ fontSize:30, lineHeight:1, flexShrink:0 }}>{dica.ic}</div>
          <div>
            <div style={{ fontSize:15, fontWeight:800, color:C.gold, marginBottom:5 }}>{t(`dicas.${dica.id}_tit`)}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>{t(`dicas.${dica.id}_desc`)}</div>
          </div>
        </Card>
      ))}
    </div>
  );
}

function PaginaAjuda() {
  const { t } = useIdioma();
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:24, maxWidth:640 }}>
      <Card style={{ padding:32, textAlign:"center" }}>
        <div style={{ fontSize:48, marginBottom:16 }}>📖</div>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:8, textTransform:"uppercase", letterSpacing:"0.06em" }}>
          {t("ajuda.manual_titulo")}
        </div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:24, lineHeight:1.7 }}>
          {t("ajuda.manual_desc")}
        </div>
        <a href="/manual.pdf?v=1.55.0" target="_blank" rel="noopener noreferrer"
          style={{ display:"inline-flex", alignItems:"center", gap:10,
            background:C.gold, color:"#0B3D2E", borderRadius:10,
            padding:"14px 28px", fontFamily:"inherit", fontWeight:800,
            fontSize:14, textDecoration:"none", textTransform:"uppercase",
            letterSpacing:"0.06em", cursor:"pointer" }}>
          {t("ajuda.baixar_manual")}
        </a>
      </Card>

      <Card style={{ padding:24 }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase",
          letterSpacing:"0.08em", marginBottom:16, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          {t("ajuda.faq_titulo")}
        </div>
        {[
          [t("ajuda.faq1_p"), t("ajuda.faq1_r")],
          [t("ajuda.faq2_p"), t("ajuda.faq2_r")],
          [t("ajuda.faq3_p"), t("ajuda.faq3_r")],
          [t("ajuda.faq4_p"), t("ajuda.faq4_r")],
          [t("ajuda.faq5_p"), t("ajuda.faq5_r")],
        ].map(([p, resp], i) => (
          <div key={i} style={{ borderBottom:`1px solid ${C.border}`, paddingBottom:12, marginBottom:12 }}>
            <div style={{ fontSize:13, fontWeight:700, color:C.cream, marginBottom:4 }}>❓ {p}</div>
            <div style={{ fontSize:12, color:C.dim, lineHeight:1.6 }}>{resp}</div>
          </div>
        ))}
      </Card>

      <Card style={{ padding:20, textAlign:"center" }}>
        <div style={{ fontSize:12, color:C.dim }}>
          {t("ajuda.ainda_duvidas")}
        </div>
        <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginTop:6 }}>
          nerddocampo10@gmail.com
        </div>
        <div style={{ fontSize:13, color:C.win, fontWeight:700, marginTop:6 }}>
          {t("footer.whatsapp")} <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, textDecoration:"none" }}>(51) 99441-8950</a>
        </div>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// MÓDULO FINANCEIRO — Tipos de Movimento
// ══════════════════════════════════════════════════════════════
function CrudTiposMov({ idTime, show, readOnly }) {
  const { t: tr } = useIdioma();
  // idTime recebido por prop (filtrado pelo usuário logado no componente pai)
  const { data: tipos, loading, reload } = useQuery(
    () => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&select=*&order=natureza.asc,descricao.asc`) : Promise.resolve([]),
    [idTime]
  );
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  function abrirNovo() { setForm({ descricao:"", natureza:"despesa", status:"Ativo" }); setModal("novo"); }
  function abrirEditar(item) { setForm({ ...item }); setModal("editar"); }
  function set(k,v){ setForm(f=>({ ...f, [k]:v })); }

  async function salvar() {
    if (!form.descricao?.trim()) { show(tr("tiposmov.informe_descricao"), "error"); return; }
    const dup=(tipos||[]).find(x=>x.descricao.trim().toLowerCase()===form.descricao.trim().toLowerCase()&&x.natureza===form.natureza&&x.id_tipo_movimento!==form.id_tipo_movimento);
    if(dup){ show(tr("tiposmov.ja_existe", { nome: nomeTipoMovExibicao(tr, dup.descricao), natureza: tr(form.natureza==="receita" ? "comum.receita" : "comum.despesa") }),"error"); return; }
    setSaving(true);
    try {
      const body = { descricao: form.descricao.trim(), natureza: form.natureza, status: form.status||"Ativo", id_time: idTime };
      if (modal === "editar") await api.patch(`tipo_movimento?id_tipo_movimento=eq.${form.id_tipo_movimento}`, body);
      else await api.post(`tipo_movimento`, body);
      show(tr("tiposmov.salvo")); setModal(null); reload();
    } catch(e){ show(tr("tiposmov.erro_salvar"), "error"); }
    finally { setSaving(false); }
  }

  async function alternarStatus(item) {
    const novo = item.status === "Ativo" ? "Inativo" : "Ativo";
    try { await api.patch(`tipo_movimento?id_tipo_movimento=eq.${item.id_tipo_movimento}`, { status: novo }); show(tr("tiposmov.status_nome", { nome: nomeTipoMovExibicao(tr, item.descricao), status: tr(novo==="Ativo" ? "comum.ativo" : "comum.inativo") })); reload(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  if (loading) return <Spinner/>;
  const receitas = (tipos||[]).filter(item => item.natureza === "receita");
  const despesas = (tipos||[]).filter(item => item.natureza === "despesa");

  const Tabela = ({ titulo, lista, cor }) => (
    <Card style={{ padding:0, overflow:"hidden" }}>
      <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`, fontSize:14, fontWeight:700, color:cor }}>{titulo} ({lista.length})</div>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <tbody>
          {lista.map((item,i) => (
            <tr key={item.id_tipo_movimento} style={{ background:i%2===0?C.surface:C.bg, opacity: item.status==="Inativo"?0.5:1 }}>
              <td style={{ padding:"10px 16px", fontWeight:600, color:C.cream }}>
                {nomeTipoMovExibicao(tr, item.descricao)} {item.status==="Inativo" && <span style={{ fontSize:10, color:C.dim }}>{tr("tiposmov.inativo_tag")}</span>}
              </td>
              <td style={{ padding:"10px 16px", textAlign:"right", display:"flex", gap:6, justifyContent:"flex-end" }}>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"4px 10px" }} onClick={()=>abrirEditar(item)}>{tr("comum.editar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"4px 10px", color: item.status==="Ativo"?C.loss:C.win }} onClick={()=>alternarStatus(item)}>{item.status==="Ativo"?tr("comum.inativar"):tr("comum.ativar")}</Btn>}
              </td>
            </tr>
          ))}
          {lista.length===0 && <tr><td style={{ padding:16, color:C.dim, fontSize:12 }}>{tr("tiposmov.nenhum")}</td></tr>}
        </tbody>
      </table></div>
    </Card>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {!readOnly && <div><Btn onClick={abrirNovo}>{tr("tiposmov.novo_btn")}</Btn></div>}
      <Tabela titulo={tr("tiposmov.receitas_titulo")} lista={receitas} cor={C.win}/>
      <Tabela titulo={tr("tiposmov.despesas_titulo")} lista={despesas} cor={C.loss}/>
      {modal && (
        <Modal title={modal==="novo"?tr("tiposmov.modal_novo"):tr("tiposmov.modal_editar")} onClose={()=>setModal(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={tr("comum.descricao")} value={form.descricao||""} onChange={e=>set("descricao",e.target.value)} placeholder={tr("tiposmov.descricao_ph")}/>
            <Select label={tr("tiposmov.natureza")} value={form.natureza} onChange={e=>set("natureza",e.target.value)}>
              <option value="despesa">{tr("comum.despesa")}</option>
              <option value="receita">{tr("comum.receita")}</option>
            </Select>
            {modal==="editar" && (
              <Select label={tr("comum.status")} value={form.status} onChange={e=>set("status",e.target.value)}>
                <option value="Ativo">{tr("comum.ativo")}</option>
                <option value="Inativo">{tr("comum.inativo")}</option>
              </Select>
            )}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" onClick={()=>setModal(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving||readOnly}>{saving?tr("comum.salvando"):tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// MÓDULO FINANCEIRO — Caixa (saldo + extrato cronológico)
// ══════════════════════════════════════════════════════════════
function CrudCaixa({ idTime, show, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  // idTime recebido por prop (filtrado pelo usuário logado no componente pai)
  const { data: timeData } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=saldo_inicial,nome`) : Promise.resolve([]), [idTime]);
  const saldoInicial = Number(timeData?.[0]?.saldo_inicial || 0);

  const { data: movimentos, loading, reload, error: erroMovs } = useQuery(
    () => idTime ? api.getAll(`movimento_caixa?id_time=eq.${idTime}&select=*,tipo_movimento(descricao),evento(nome,id_temporada),partida(data,adversario(nome)),encontro(data)&order=data_movimento.asc,id_movimento.asc`) : Promise.resolve([]),
    [idTime]
  );
  const { data: temporadas } = useQuery(() => idTime ? api.get(`temporada?id_time=eq.${idTime}&select=*&order=data_inicio.desc`) : Promise.resolve([]), [idTime]);
  const [filtroOrigem, setFiltroOrigem] = useState("todos");
  const [filtroTemporada, setFiltroTemporada] = useState("todas");
  const [filtroNatureza, setFiltroNatureza] = useState("todas");
  const [filtroTipo, setFiltroTipo] = useState("todos");
  const [buscaObs, setBuscaObs] = useState("");
  const [dataDe, setDataDe] = useState("");
  const [dataAte, setDataAte] = useState("");
  const [modalManual, setModalManual] = useState(null);
  const [formManual, setFormManual] = useState({});
  const [erroManual, setErroManual] = useState("");
  const [salvandoManual, setSalvandoManual] = useState(false);
  const { confirmar, dialogo } = useConfirm();
  const { data: tiposManual } = useQuery(() => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&status=eq.Ativo&select=*&order=descricao.asc`) : Promise.resolve([]), [idTime]);

  if (loading) return <Spinner/>;
  if (erroMovs) return <ErroLeitura onRetry={reload}/>;

  const movs = movimentos || [];
  const totalReceitas = movs.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
  const totalDespesas = movs.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
  const saldoAtual = saldoInicial + totalReceitas - totalDespesas;

  // Aplicar filtros (origem, temporada via evento, intervalo de datas, natureza, tipo)
  const filtrados = movs.filter(m => {
    if (filtroOrigem !== "todos" && m.origem !== filtroOrigem) return false;
    if (filtroNatureza !== "todas" && m.natureza !== filtroNatureza) return false;
    if (filtroTipo !== "todos" && String(m.id_tipo_movimento) !== String(filtroTipo)) return false;
    if (filtroTemporada !== "todas") {
      // só movimentos de eventos daquela temporada (mensalidade/partida não têm temporada direta)
      if (m.origem !== "evento" || String(m.evento?.id_temporada) !== String(filtroTemporada)) return false;
    }
    if (dataDe && m.data_movimento < dataDe) return false;
    if (dataAte && m.data_movimento > dataAte) return false;
    if (buscaObs.trim()) {
      const termos = buscaObs.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const alvo = ((m.observacao || "") + " " + (m.tipo_movimento?.descricao || "")).toLowerCase();
      // precisa conter TODAS as palavras (em qualquer ordem)
      if (!termos.every(termo => alvo.includes(termo))) return false;
    }
    return true;
  });

  // Tipos presentes nos movimentos (para o dropdown), respeitando a natureza escolhida
  const tiposDisponiveis = Array.from(
    new Map(
      movs
        .filter(m => filtroNatureza === "todas" || m.natureza === filtroNatureza)
        .filter(m => m.id_tipo_movimento && m.tipo_movimento?.descricao)
        .map(m => [m.id_tipo_movimento, m.tipo_movimento.descricao])
    ).entries()
  ).sort((a,b) => a[1].localeCompare(b[1]));

  // Extrato com saldo acumulado
  const temFiltro = filtroOrigem!=="todos" || filtroNatureza!=="todas" || filtroTipo!=="todos" || filtroTemporada!=="todas" || !!dataDe || !!dataAte || !!buscaObs.trim();
  let acc = saldoInicial;
  const extrato = filtrados.map(m => {
    const delta = m.natureza==="receita" ? Number(m.valor||0) : -Number(m.valor||0);
    acc += delta;
    return { ...m, saldoAcc: acc, delta };
  });

  function origemLabel(m) {
    if (m.origem==="mensalidade") return tr("caixa.origem_mensalidade");
    if (m.origem==="evento") return `🎉 ${m.evento?.nome || tr("menu.eventos")}`;
    if (m.origem==="venda_evento") return `🎟️ ${m.evento?.nome || tr("fin.tipo_venda_cartoes")}`;
    if (m.origem==="partida") return `📅 vs ${m.partida?.adversario?.nome || tr("caixa.origem_adversario")}`;
    if (m.origem==="encontro") return `${tr("caixa.origem_encontro")}${m.encontro?.data ? " " + fmtDataParede(m.encontro.data) : ""}`;
    return m.origem==="manual" ? tr("caixa.origem_manual") : m.origem;
  }

  function origemTexto(m) {
    if (m.origem==="mensalidade") return tr("fin.tipo_mensalidade");
    if (m.origem==="evento") return tr("caixa.origem_texto_evento", { nome: m.evento?.nome || "" });
    if (m.origem==="venda_evento") return tr("caixa.origem_texto_venda", { nome: m.evento?.nome || "" });
    if (m.origem==="partida") return tr("caixa.origem_texto_partida", { nome: m.partida?.adversario?.nome || "" });
    if (m.origem==="encontro") return m.encontro?.data ? tr("caixa.origem_texto_encontro_data", { data: fmtDataParede(m.encontro.data) }) : tr("caixa.origem_texto_encontro");
    return m.origem==="manual" ? tr("caixa.origem_texto_manual") : m.origem;
  }

  // Monta as linhas do extrato (recalcula saldo acumulado sobre o filtrado)
  function linhasRelatorio() {
    let a = saldoInicial;
    return filtrados.map(m => {
      a += m.natureza==="receita" ? Number(m.valor||0) : -Number(m.valor||0);
      return {
        [tr("comum.data")]: new Date(m.data_movimento+"T12:00:00").toLocaleDateString(localeAtual(idioma)),
        [tr("comum.descricao")]: nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao) || "",
        [tr("comum.origem")]: origemTexto(m),
        [tr("comum.tipo")]: m.natureza==="receita" ? tr("comum.receita") : tr("comum.despesa"),
        [tr("comum.valor")]: Number(m.valor||0),
        [tr("comum.saldo")]: a,
        [tr("comum.observacao")]: m.observacao || "",
        [tr("comum.lancado_por")]: m.registrado_por || "",
      };
    });
  }

  const nomeArq = `${tr("caixa.arquivo_extrato")}_${timeData?.[0]?.nome?.replace(/\s+/g,"_") || tr("relfin.time")}`;

  async function exportarExcel() {
    let XLSX;
    try { XLSX = await carregarXLSX(); } catch { show(tr("fin.recarregue_funcao"), "error"); return; }
    const linhas = linhasRelatorio();
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhas);
    XLSX.utils.book_append_sheet(wb, ws, tr("caixa.aba_extrato"));
    // Resumo
    const resumo = [
      { [tr("caixa.campo")]: tr("caixa.saldo_inicial"), [tr("comum.valor")]: saldoInicial },
      { [tr("caixa.campo")]: tr("caixa.total_receitas"), [tr("comum.valor")]: filtrados.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0) },
      { [tr("caixa.campo")]: tr("caixa.total_despesas"), [tr("comum.valor")]: filtrados.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0) },
      { [tr("caixa.campo")]: tr("caixa.saldo_final"), [tr("comum.valor")]: linhas.length ? linhas[linhas.length-1][tr("comum.saldo")] : saldoInicial },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), tr("caixa.aba_resumo"));
    XLSX.writeFile(wb, `${nomeArq}.xlsx`);
  }

  function exportarCSV() {
    const linhas = linhasRelatorio();
    if (!linhas.length) { show(tr("caixa.nenhum_exportar"), "error"); return; }
    const cab = Object.keys(linhas[0]);
    const csv = [cab.join(";")].concat(
      linhas.map(l => cab.map(k => {
        let v = l[k];
        if (typeof v === "number") v = fmtNumeroExport(v, idioma);
        return `"${String(v).replace(/"/g,'""')}"`;
      }).join(";"))
    ).join("\n");
    const blob = new Blob(["\uFEFF"+csv], { type:"text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${nomeArq}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 4000);
  }

  function exportarPDF() {
    const linhas = linhasRelatorio();
    const totR = filtrados.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
    const totD = filtrados.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
    const saldoFim = linhas.length ? linhas[linhas.length-1][tr("comum.saldo")] : saldoInicial;
    const brl = v => fm(v);
    const escHtml = v => String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    const linhasHtml = linhas.map(l => `<tr>
      <td>${escHtml(l[tr("comum.data")])}</td><td>${escHtml(l[tr("comum.descricao")])}</td><td>${escHtml(l[tr("comum.origem")])}</td>
      <td style="color:${l[tr("comum.tipo")]===tr("comum.receita")?"#2e7d32":"#c62828"}">${l[tr("comum.tipo")]}</td>
      <td style="text-align:right">${brl(l[tr("comum.valor")])}</td>
      <td style="text-align:right">${brl(l[tr("comum.saldo")])}</td>
      <td>${escHtml(l[tr("comum.observacao")])}</td><td>${escHtml(l[tr("comum.lancado_por")]||"")}</td></tr>`).join("");
    const periodo = (dataDe||dataAte) ? tr("caixa.periodo_intervalo", { de: dataDe?new Date(dataDe+"T12:00:00").toLocaleDateString(localeAtual(idioma)):tr("caixa.inicio"), ate: dataAte?new Date(dataAte+"T12:00:00").toLocaleDateString(localeAtual(idioma)):tr("comum.hoje") }) : tr("caixa.periodo_completo");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${tr("caixa.extrato_titulo")}</title>
      <style>
        body{font-family:Arial,sans-serif;color:#222;padding:24px;}
        h1{color:#0B3D2E;font-size:20px;margin:0;}
        .sub{color:#777;font-size:12px;margin:4px 0 16px;}
        .resumo{display:flex;gap:16px;margin-bottom:16px;flex-wrap:wrap;}
        .box{border:1px solid #ccc;border-radius:8px;padding:10px 16px;}
        .box b{display:block;font-size:16px;}
        .box span{font-size:11px;color:#777;text-transform:uppercase;}
        table{width:100%;border-collapse:collapse;font-size:11px;}
        th{background:#0B3D2E;color:#fff;padding:6px 8px;text-align:left;}
        td{padding:5px 8px;border-bottom:1px solid #eee;}
        tr:nth-child(even) td{background:#f7f7f5;}
        .assinatura{margin-top:24px;text-align:center;color:#E8A020;font-size:11px;}
      </style></head><body>
      <h1>⚽ ${tr("caixa.extrato_titulo")} — ${timeData?.[0]?.nome || ""}</h1>
      <div class="sub">${periodo} · ${tr("caixa.gerado_em", { data: new Date().toLocaleDateString(localeAtual(idioma)) })}</div>
      <div class="resumo">
        <div class="box"><span>${tr("caixa.saldo_inicial")}</span><b>${brl(saldoInicial)}</b></div>
        <div class="box"><span>${tr("comum.receitas")}</span><b style="color:#2e7d32">${brl(totR)}</b></div>
        <div class="box"><span>${tr("comum.despesas")}</span><b style="color:#c62828">${brl(totD)}</b></div>
        <div class="box"><span>${tr("caixa.saldo_final")}</span><b style="color:#0B3D2E">${brl(saldoFim)}</b></div>
      </div>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table><thead><tr>
        <th>${tr("comum.data")}</th><th>${tr("comum.descricao")}</th><th>${tr("comum.origem")}</th><th>${tr("comum.tipo")}</th>
        <th style="text-align:right">${tr("comum.valor")}</th><th style="text-align:right">${tr("comum.saldo")}</th><th>${tr("comum.obs_curta")}</th><th>${tr("comum.lancado_por")}</th>
      </tr></thead><tbody>${linhasHtml || `<tr><td colspan="8" style="text-align:center;padding:16px">${tr("caixa.nenhum_movimento")}</td></tr>`}</tbody></table></div>
      <div class="assinatura">⚽ Designed by Caxpa Augsten — Nerd do Campo</div>
      </body></html>`;
    const w = window.open("", "_blank");
    if (!w) { show(tr("fin.permita_popups"), "error"); return; }
    w.document.write(html); w.document.close();
    setTimeout(() => w.print(), 400);
  }

  async function salvarManual() {
    const falhar = (msg) => { setErroManual(msg); show(msg, "error"); };
    setErroManual("");
    // Aceita "50,00" e "1.234,56" (teclado brasileiro), não só "50.00".
    const bruto = String(formManual.valor ?? "").trim();
    const v = Number(bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto);
    if (!formManual.id_tipo_movimento) { falhar((tiposManual||[]).length ? tr("caixa.escolha_tipo") : tr("caixa.sem_tipo_cadastre")); return; }
    if (!(v > 0)) { falhar(tr("caixa.valor_maior_zero")); return; }
    if (!formManual.data_movimento) { falhar(tr("caixa.informe_data")); return; }
    const tp = (tiposManual||[]).find(x => String(x.id_tipo_movimento) === String(formManual.id_tipo_movimento));
    const body = { id_time:idTime, id_tipo_movimento:Number(formManual.id_tipo_movimento), natureza:tp?.natureza||formManual.natureza, valor:Math.round(v*100)/100, data_movimento:formManual.data_movimento, observacao:formManual.observacao||null, origem:"manual", registrado_por:emailUsuarioLogado() };
    setSalvandoManual(true);
    try {
      if (modalManual === "editar") exigirLinhas(await api.patch(`movimento_caixa?id_movimento=eq.${formManual.id_movimento}`, body), tr("caixa.nao_alterado"));
      else exigirLinhas(await api.post("movimento_caixa", body), tr("caixa.nao_criado"));
      // Limpa filtros: senão o lançamento salva mas some da lista filtrada
      // e parece que o botão não fez nada.
      setFiltroOrigem("todos"); setFiltroNatureza("todas"); setFiltroTipo("todos"); setFiltroTemporada("todas"); setDataDe(""); setDataAte(""); setBuscaObs("");
      show(tr("caixa.salvo")); setModalManual(null); reload();
    } catch(e) { falhar(erroCaixaAmigavel(e, tr)); }
    finally { setSalvandoManual(false); }
  }

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      {/* Cards de saldo */}
      <div style={{ display:"flex", gap:12, flexWrap:"wrap" }}>
        {[
          { label:tr("caixa.saldo_inicial"), valor:saldoInicial, cor:C.dim },
          { label:tr("comum.receitas"), valor:totalReceitas, cor:C.win },
          { label:tr("comum.despesas"), valor:totalDespesas, cor:C.loss },
          { label:tr("caixa.saldo_atual"), valor:saldoAtual, cor: saldoAtual>=0?C.gold:C.loss, destaque:true },
        ].map(c => (
          <div key={c.label} style={{ flex:1, minWidth:140, background: c.destaque?C.gold+"11":C.surface,
            border:`1px solid ${c.destaque?C.gold:C.border}`, borderRadius:12, padding:"16px 20px" }}>
            <div style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:4 }}>{c.label}</div>
            <div style={{ fontSize:20, fontWeight:800, color:c.cor }}>{fm(c.valor)}</div>
          </div>
        ))}
      </div>

      {/* Filtro de origem */}
      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
        {[["todos",tr("comum.todos")],["partida",tr("caixa.filtro_partidas")],["evento",tr("caixa.filtro_eventos")],["mensalidade",tr("caixa.filtro_mensalidades")],["encontro",tr("caixa.filtro_encontros")],["manual",tr("caixa.filtro_manuais")]].map(([k,l]) => (
          <button key={k} onClick={()=>setFiltroOrigem(k)}
            style={{ background: filtroOrigem===k?C.gold:C.surface, color: filtroOrigem===k?"#0B3D2E":C.dim,
              border:`1px solid ${filtroOrigem===k?C.gold:C.border}`, borderRadius:8, padding:"6px 14px",
              fontFamily:"inherit", fontWeight:700, fontSize:11, cursor:"pointer", textTransform:"uppercase" }}>{l}</button>
        ))}
      </div>

      {/* Filtros temporada + datas + exportação — recolhíveis, com contador de filtros ativos */}
      <Card style={{ padding:"14px 16px" }}>
        <details open={typeof window !== "undefined" && window.innerWidth > 768}>
        <summary style={{ cursor:"pointer", fontSize:12, color:C.gold, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", listStyle:"none", display:"flex", alignItems:"center", gap:8 }}>
          {tr("caixa.filtros_exportacao")}
          {(() => { const n = [filtroTemporada!=="todas", filtroNatureza!=="todas", filtroTipo!=="todos", !!dataDe, !!dataAte, !!buscaObs.trim()].filter(Boolean).length;
            return n > 0 ? <span style={{ background:C.gold, color:"#0B3D2E", borderRadius:10, padding:"1px 8px", fontSize:11 }}>{tr(n===1 ? "caixa.filtros_ativos_sing" : "caixa.filtros_ativos_plur", { n })}</span> : null; })()}
          <span style={{ marginLeft:"auto", color:C.dim, fontSize:11, textTransform:"none", fontWeight:400 }}>{tr("caixa.toque_abrir_fechar")}</span>
        </summary>
        <div style={{ marginBottom:12, marginTop:12 }}>
          <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.buscar_obs")}</div>
          <input type="text" value={buscaObs} onChange={e=>setBuscaObs(e.target.value)}
            placeholder={tr("caixa.buscar_obs_ph")} aria-label={tr("caixa.buscar_obs")}
            style={{ width:"100%", background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"9px 12px" }}/>
        </div>
        <div style={{ display:"flex", gap:12, flexWrap:"wrap", alignItems:"flex-end" }}>
          <div style={{ minWidth:130 }}>
            <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.receita_despesa")}</div>
            <select value={filtroNatureza} onChange={e=>{ setFiltroNatureza(e.target.value); setFiltroTipo("todos"); }}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}>
              <option value="todas">{tr("caixa.ambos")}</option>
              <option value="receita">{tr("caixa.so_receitas")}</option>
              <option value="despesa">{tr("caixa.so_despesas")}</option>
            </select>
          </div>
          <div style={{ minWidth:170 }}>
            <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.tipo_movimento")}</div>
            <select value={filtroTipo} onChange={e=>setFiltroTipo(e.target.value)}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}>
              <option value="todos">{tr("caixa.todos_tipos")}</option>
              {tiposDisponiveis.map(([id,desc])=><option key={id} value={id}>{nomeTipoMovExibicao(tr, desc)}</option>)}
            </select>
          </div>
          <div style={{ minWidth:160 }}>
            <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.temporada_eventos")}</div>
            <select value={filtroTemporada} onChange={e=>setFiltroTemporada(e.target.value)}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}>
              <option value="todas">{tr("comum.todas")}</option>
              {(temporadas||[]).map(temp=><option key={temp.id_temporada} value={temp.id_temporada}>{temp.nome}</option>)}
            </select>
          </div>
          <div>
            <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.de")}</div>
            <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.de")} (${tr("comum.data_dia_mes_ano")})`} value={dataDe} onChange={e=>setDataDe(e.target.value)}
              style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}/>
          </div>
          <div>
            <div style={{ fontSize:10, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.ate")}</div>
            <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.ate")} (${tr("comum.data_dia_mes_ano")})`} value={dataAte} onChange={e=>setDataAte(e.target.value)}
              style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}/>
          </div>
          {(filtroTemporada!=="todas"||dataDe||dataAte||filtroNatureza!=="todas"||filtroTipo!=="todos"||buscaObs) && (
            <Btn variant="secondary" style={{ fontSize:11, padding:"8px 12px" }}
              onClick={()=>{ setFiltroTemporada("todas"); setDataDe(""); setDataAte(""); setFiltroNatureza("todas"); setFiltroTipo("todos"); setBuscaObs(""); }}>{tr("comum.limpar")}</Btn>
          )}
          <div style={{ flex:1 }}/>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
            <Btn variant="secondary" style={{ fontSize:11, padding:"8px 12px" }} onClick={exportarExcel}>📊 Excel</Btn>
            <Btn variant="secondary" style={{ fontSize:11, padding:"8px 12px" }} onClick={exportarCSV}>📄 CSV</Btn>
            <Btn variant="secondary" style={{ fontSize:11, padding:"8px 12px" }} onClick={exportarPDF}>{tr("comum.imprimir_pdf")}</Btn>
          </div>
        </div>
        </details>
      </Card>

      {/* Extrato cronológico */}
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`, display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
          <span style={{ fontSize:14, fontWeight:700, color:C.cream }}>{tr("caixa.extrato_movimentos")}</span>
          {!readOnly && <Btn style={{fontSize:11,padding:"6px 12px"}} onClick={()=>{setFormManual({natureza:"despesa",valor:"",data_movimento:hojeLocalYMD(),observacao:"",id_tipo_movimento:""});setErroManual("");setModalManual("novo");}}>{tr("caixa.lancamento_manual_btn")}</Btn>}
          <span style={{ fontSize:12, color:C.dim }}>
            {filtrados.length} {tr("caixa.mov_abrev")} ·
            <span style={{ color:C.win }}> +{fm(filtrados.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0))}</span> ·
            <span style={{ color:C.loss }}> −{fm(filtrados.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0))}</span>
          </span>
        </div>
        <div style={{ overflowX:"auto" }}>
          <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[tr("comum.data"),tr("comum.descricao"),tr("comum.origem"),tr("comum.valor"), temFiltro?tr("caixa.acum_selecao"):tr("comum.saldo"),tr("comum.obs_curta"),tr("comum.lancado_por"),""].map(h=>(
                <th key={h} className={(h===tr("comum.obs_curta")||h===tr("comum.lancado_por"))?"col-ocultar-mobile":undefined} style={{ padding:"10px 14px", textAlign:"left", fontSize:11, color:C.dim, textTransform:"uppercase", fontWeight:700, whiteSpace:"nowrap" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {extrato.map((m,i) => (
                <tr key={m.id_movimento} style={{ background:i%2===0?C.surface:C.bg }}>
                  <td data-label={tr("comum.data")} style={{ padding:"10px 14px", color:C.dim, fontSize:12, whiteSpace:"nowrap" }}>{new Date(m.data_movimento+"T12:00:00").toLocaleDateString(localeAtual(idioma))}</td>
                  <td className="td-titulo" style={{ padding:"10px 14px", color:C.cream, fontWeight:700 }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao) || "—"}</td>
                  <td data-label={tr("comum.origem")} style={{ padding:"10px 14px", color:C.dim, fontSize:12 }}>{origemLabel(m)}</td>
                  <td data-label={tr("comum.valor")} style={{ padding:"10px 14px", fontWeight:700, whiteSpace:"nowrap", color: m.natureza==="receita"?C.win:C.loss }}>
                    {m.natureza==="receita"?"+":"−"} {fm(m.valor)}
                  </td>
                  <td data-label={temFiltro?tr("caixa.acum_selecao"):tr("comum.saldo")} style={{ padding:"10px 14px", fontWeight:700, whiteSpace:"nowrap", color: m.saldoAcc>=0?C.cream:C.loss }}>{fm(m.saldoAcc)}</td>
                  <td className="col-ocultar-mobile" style={{ padding:"10px 14px", color:C.dim, fontSize:11, maxWidth:160 }}>{m.observacao || "—"}</td>
                  <td className="col-ocultar-mobile" style={{ padding:"10px 14px", color:C.dim, fontSize:11, whiteSpace:"nowrap" }}>{m.registrado_por || "—"}</td>
                  <td className="td-acoes" style={{ padding:"10px 14px", whiteSpace:"nowrap" }}>{!readOnly && m.origem==="manual" && (<>
                    <Btn variant="secondary" style={{fontSize:10,padding:"3px 8px"}} onClick={()=>{setFormManual({...m,data_movimento:String(m.data_movimento).slice(0,10)});setErroManual("");setModalManual("editar");}}>{tr("comum.editar")}</Btn>{" "}
                    <Btn variant="secondary" style={{fontSize:10,padding:"3px 8px",color:C.loss}} onClick={async()=>{ if(!(await confirmar(tr("caixa.excluir_manual_confirma"), { perigoso:true, textoOk:tr("comum.excluir") })))return; try{ exigirLinhas(await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`, { prefer:"return=representation" }), tr("caixa.nao_excluido")); show(tr("caixa.excluido")); reload(); }catch(e){ show(erroCaixaAmigavel(e, tr),"error"); } }}>{tr("comum.excluir")}</Btn>
                  </>)}</td>
                </tr>
              ))}
              {extrato.length===0 && <tr><td className="td-vazio" colSpan={7} style={{ padding:24, textAlign:"center", color:C.dim }}>{tr("caixa.nenhum_registrado")}</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      {modalManual && (
        <Modal title={modalManual==="novo"?tr("caixa.modal_novo_manual"):tr("caixa.modal_editar_manual")} onClose={()=>setModalManual(null)}>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <Select label={tr("comum.tipo")} value={formManual.id_tipo_movimento||""} onChange={e=>{const tp=(tiposManual||[]).find(x=>String(x.id_tipo_movimento)===e.target.value); setFormManual(f=>({...f,id_tipo_movimento:e.target.value,natureza:tp?.natureza||f.natureza}));}}>
              <option value="">{tr("comum.selecione")}</option>
              <optgroup label={tr("comum.receitas")}>{(tiposManual||[]).filter(x=>x.natureza==="receita").map(x=><option key={x.id_tipo_movimento} value={x.id_tipo_movimento}>{nomeTipoMovExibicao(tr, x.descricao)}</option>)}</optgroup>
              <optgroup label={tr("comum.despesas")}>{(tiposManual||[]).filter(x=>x.natureza==="despesa").map(x=><option key={x.id_tipo_movimento} value={x.id_tipo_movimento}>{nomeTipoMovExibicao(tr, x.descricao)}</option>)}</optgroup>
            </Select>
            <div className="form-grid-2" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
              <Input label={tr("comum.valor_rs")} type="text" inputMode="decimal" placeholder={tr("caixa.valor_ph")} value={formManual.valor||""} onChange={e=>setFormManual(f=>({...f,valor:e.target.value}))}/>
              <Input label={tr("comum.data")} type="date" value={formManual.data_movimento||""} onChange={e=>setFormManual(f=>({...f,data_movimento:e.target.value}))}/>
            </div>
            <Input label={tr("comum.observacao")} value={formManual.observacao||""} onChange={e=>setFormManual(f=>({...f,observacao:e.target.value}))}/>
            {(tiposManual||[]).length === 0 && <div role="alert" style={{fontSize:12,color:C.gold,background:C.gold+"18",border:`1px solid ${C.gold}55`,borderRadius:8,padding:"8px 10px"}}>{tr("caixa.sem_tipo_ativo")}</div>}
            {erroManual && <div role="alert" style={{fontSize:13,color:C.loss,background:C.loss+"18",border:`1px solid ${C.loss}55`,borderRadius:8,padding:"8px 10px"}}>❌ {erroManual}</div>}
            <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
              <Btn variant="secondary" onClick={()=>setModalManual(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarManual} disabled={salvandoManual}>{salvandoManual ? tr("comum.salvando") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {temFiltro && (
        <div style={{ fontSize:11, color:C.gold, fontStyle:"italic" }}>
          {tr("caixa.filtro_acum_aviso")}
        </div>
      )}
      <div style={{ fontSize:11, color:C.dim, fontStyle:"italic" }}>
        {tr("caixa.dica_origens")}
      </div>
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// MÓDULO FINANCEIRO — Eventos (arrecadações)
// ══════════════════════════════════════════════════════════════
// ── Relatório Financeiro do time (para o admin) ──
function RelatorioFinanceiro({ idTime, show }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const hoje = new Date();
  const { data: timeData } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=saldo_inicial,nome`) : Promise.resolve([]), [idTime]);
  const { data: temporadas } = useQuery(() => idTime ? api.get(`temporada?id_time=eq.${idTime}&select=*&order=data_inicio.desc`) : Promise.resolve([]), [idTime]);
  const { data: movimentos, loading, error: erroMovs, reload: reloadMovs } = useQuery(
    () => idTime ? api.getAll(`movimento_caixa?id_time=eq.${idTime}&select=*,tipo_movimento(descricao),evento(nome),partida(data,adversario(nome)),encontro(data)&order=data_movimento.asc,id_movimento.asc`) : Promise.resolve([]),
    [idTime]
  );

  const saldoInicial = Number(timeData?.[0]?.saldo_inicial || 0);
  const nomeTime = timeData?.[0]?.nome || tr("relfin.time");

  // filtros de período
  const [modoPeriodo, setModoPeriodo] = useState("tudo"); // tudo | temporada | intervalo
  const [tempSel, setTempSel] = useState("");
  const [dataIni, setDataIni] = useState("");
  const [dataFim, setDataFim] = useState("");

  const movs = movimentos || [];

  // aplica o filtro de período
  const movsFiltrados = useMemo(() => {
    return movs.filter(m => {
      const d = (m.data_movimento || "").slice(0,10);
      if (modoPeriodo === "intervalo") {
        if (dataIni && d < dataIni) return false;
        if (dataFim && d > dataFim) return false;
      }
      if (modoPeriodo === "temporada" && tempSel) {
        const temp = (temporadas||[]).find(x => String(x.id_temporada) === String(tempSel));
        if (temp) {
          if (temp.data_inicio && d < temp.data_inicio.slice(0,10)) return false;
          if (temp.data_fim && d > temp.data_fim.slice(0,10)) return false;
        }
      }
      return true;
    });
  }, [movs, modoPeriodo, tempSel, dataIni, dataFim, temporadas]);

  // totais
  const receitas = movsFiltrados.filter(m => m.natureza === "receita");
  const despesas = movsFiltrados.filter(m => m.natureza === "despesa");
  const totalRec = receitas.reduce((s,m) => s + Number(m.valor||0), 0);
  const totalDesp = despesas.reduce((s,m) => s + Number(m.valor||0), 0);
  const saldoPeriodo = totalRec - totalDesp;
  // saldo considerando inicial só faz sentido em "tudo"
  const saldoComInicial = saldoInicial + totalRec - totalDesp;

  // agrupamento por categoria (tipo de movimento)
  function agrupaPorCategoria(lista) {
    const mapa = {};
    lista.forEach(m => {
      const cat = nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao) || tr("relfin.sem_categoria");
      mapa[cat] = (mapa[cat] || 0) + Number(m.valor||0);
    });
    return Object.entries(mapa).sort((a,b) => b[1] - a[1]);
  }
  const recPorCat = agrupaPorCategoria(receitas);
  const despPorCat = agrupaPorCategoria(despesas);

  // agrupamento mês a mês
  const porMes = useMemo(() => {
    const mapa = {};
    movsFiltrados.forEach(m => {
      const mesAno = (m.data_movimento || "").slice(0,7); // YYYY-MM
      if (!mesAno) return;
      if (!mapa[mesAno]) mapa[mesAno] = { rec:0, desp:0 };
      if (m.natureza === "receita") mapa[mesAno].rec += Number(m.valor||0);
      else mapa[mesAno].desp += Number(m.valor||0);
    });
    return Object.entries(mapa).sort((a,b) => a[0].localeCompare(b[0]));
  }, [movsFiltrados]);

  const maxMes = Math.max(1, ...porMes.map(([,v]) => Math.max(v.rec, v.desp)));
  const fmtMesAno = (ma) => { const [a,m] = ma.split("-"); return `${nomeMes(idioma, Number(m), "short").toLowerCase()}/${a.slice(2)}`; };

  const labelPeriodo = modoPeriodo === "tudo" ? tr("relfin.todo_historico")
    : modoPeriodo === "temporada" ? (temporadas||[]).find(temp=>String(temp.id_temporada)===String(tempSel))?.nome || tr("comum.temporada")
    : tr("relfin.periodo_intervalo", { de: dataIni ? new Date(dataIni+"T12:00:00").toLocaleDateString(localeAtual(idioma)) : tr("relfin.inicio"), ate: dataFim ? new Date(dataFim+"T12:00:00").toLocaleDateString(localeAtual(idioma)) : tr("comum.hoje") });

  // ── exportações ──
  function exportarCSV() {
    if (!movsFiltrados.length) { show(tr("relfin.nada_exportar")); return; }
    const linhas = movsFiltrados.map(m => ({
      [tr("comum.data")]: m.data_movimento ? new Date(String(m.data_movimento).slice(0,10)+"T12:00:00").toLocaleDateString(localeAtual(idioma)) : "",
      [tr("relfin.csv_natureza")]: tr(m.natureza==="receita" ? "comum.receita" : "comum.despesa"),
      [tr("relfin.csv_categoria")]: nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao) || "",
      [tr("comum.valor")]: fmtNumeroExport(m.valor, idioma),
      [tr("comum.origem")]: m.evento?.nome || (m.partida ? tr("relfin.csv_partida", { nome: m.partida?.adversario?.nome||"" }) : ""),
      [tr("comum.observacao")]: m.observacao || "",
    }));
    const cols = Object.keys(linhas[0]);
    const esc = (v) => `"${String(v).replace(/"/g,'""')}"`;
    const csv = [cols.join(";"), ...linhas.map(l => cols.map(c => esc(l[c])).join(";"))].join("\n");
    const blob = new Blob(["\ufeff"+csv], { type:"text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${tr("relfin.arquivo")}-${nomeTime.replace(/\s+/g,"-")}-${hojeLocalYMD()}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => window.URL.revokeObjectURL(url), 4000);
    show(tr(linhas.length===1 ? "relfin.exportados_sing" : "relfin.exportados_plur", { n: linhas.length }));
  }
  function exportarPDF() { window.print(); }

  if (loading) return <div style={{ color:C.dim, padding:20 }}>{tr("relfin.carregando")}</div>;
  if (erroMovs) return <ErroLeitura onRetry={reloadMovs}/>;

  return (
    <div className="relatorio-print">
      {/* CSS de impressão: esconde menu/botões, mostra só o relatório */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .relatorio-print, .relatorio-print * { visibility: visible; }
          .relatorio-print { position: absolute; left: 0; top: 0; width: 100%; padding: 20px; background: #fff !important; color: #000 !important; }
          .no-print { display: none !important; }
          .relatorio-print .card-rel { border: 1px solid #ccc !important; background: #fff !important; color: #000 !important; page-break-inside: avoid; }
          .relatorio-print .txt-claro { color: #000 !important; }
          .relatorio-print .txt-dim { color: #444 !important; }
        }
      `}</style>

      {/* cabeçalho + ações */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:12, marginBottom:18 }}>
        <div>
          <div style={{ fontSize:20, fontWeight:800, color:C.cream }} className="txt-claro">{tr("relfin.titulo")}</div>
          <div style={{ fontSize:13, color:C.dim }} className="txt-dim">{nomeTime} · {labelPeriodo}</div>
        </div>
        <div style={{ display:"flex", gap:8 }} className="no-print">
          <Btn variant="secondary" onClick={exportarCSV}>⬇ CSV</Btn>
          <Btn onClick={exportarPDF}>{tr("comum.imprimir_pdf")}</Btn>
        </div>
      </div>

      {/* filtro de período */}
      <Card style={{ padding:16, marginBottom:16 }}>
        <div className="no-print" style={{ display:"flex", gap:10, flexWrap:"wrap", alignItems:"center" }}>
          <select value={modoPeriodo} onChange={e=>setModoPeriodo(e.target.value)}
            style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px", cursor:"pointer" }}>
            <option value="tudo">{tr("relfin.todo_historico")}</option>
            <option value="temporada">{tr("relfin.por_temporada")}</option>
            <option value="intervalo">{tr("relfin.intervalo_datas")}</option>
          </select>
          {modoPeriodo === "temporada" && (
            <select value={tempSel} onChange={e=>setTempSel(e.target.value)}
              style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px", cursor:"pointer" }}>
              <option value="">{tr("relfin.selecione_temporada")}</option>
              {(temporadas||[]).map(temp => <option key={temp.id_temporada} value={temp.id_temporada}>{temp.nome}</option>)}
            </select>
          )}
          {modoPeriodo === "intervalo" && (
            <>
              <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.de")} (${tr("comum.data_dia_mes_ano")})`} value={dataIni} onChange={e=>setDataIni(e.target.value)}
                style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px" }}/>
              <span style={{ color:C.dim }}>{tr("relfin.ate")}</span>
              <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.ate")} (${tr("comum.data_dia_mes_ano")})`} value={dataFim} onChange={e=>setDataFim(e.target.value)}
                style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px" }}/>
            </>
          )}
        </div>
      </Card>

      {/* 1) RESUMO */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))", gap:12, marginBottom:16 }}>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:12, color:C.dim }} className="txt-dim">{tr("comum.receitas")}</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.win }}>{fm(totalRec)}</div>
        </Card>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:12, color:C.dim }} className="txt-dim">{tr("comum.despesas")}</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.loss }}>{fm(totalDesp)}</div>
        </Card>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:12, color:C.dim }} className="txt-dim">{tr("relfin.saldo_periodo")}</div>
          <div style={{ fontSize:22, fontWeight:800, color: saldoPeriodo>=0?C.win:C.loss }}>{fm(saldoPeriodo)}</div>
        </Card>
        {modoPeriodo === "tudo" && (
          <Card style={{ padding:18 }} className="card-rel">
            <div style={{ fontSize:12, color:C.dim }} className="txt-dim">{tr("relfin.saldo_atual_inicial")}</div>
            <div style={{ fontSize:22, fontWeight:800, color: saldoComInicial>=0?C.win:C.loss }}>{fm(saldoComInicial)}</div>
          </Card>
        )}
      </div>

      {/* 2) MENSAL com gráfico */}
      <Card style={{ padding:20, marginBottom:16 }} className="card-rel">
        <div style={{ fontSize:14, fontWeight:700, color:C.cream, marginBottom:16 }} className="txt-claro">{tr("relfin.mes_a_mes")}</div>
        {porMes.length === 0 ? <div style={{ color:C.dim, fontSize:13 }}>{tr("relfin.sem_lancamentos")}</div> : (
          <div style={{ display:"flex", alignItems:"flex-end", gap:12, height:180, overflowX:"auto", paddingBottom:8 }}>
            {porMes.map(([ma,v]) => (
              <div key={ma} style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4, minWidth:48 }}>
                <div style={{ display:"flex", alignItems:"flex-end", gap:3, height:140 }}>
                  <div title={tr("relfin.receita_tooltip", { valor: fm(v.rec) })} style={{ width:14, height:`${Math.max(2,(v.rec/maxMes)*140)}px`, background:C.win, borderRadius:"3px 3px 0 0" }}/>
                  <div title={tr("relfin.despesa_tooltip", { valor: fm(v.desp) })} style={{ width:14, height:`${Math.max(2,(v.desp/maxMes)*140)}px`, background:C.loss, borderRadius:"3px 3px 0 0" }}/>
                </div>
                <div style={{ fontSize:10, color:C.dim }} className="txt-dim">{fmtMesAno(ma)}</div>
              </div>
            ))}
          </div>
        )}
        <div style={{ display:"flex", gap:16, marginTop:10, fontSize:11, color:C.dim }} className="txt-dim">
          <span><span style={{ display:"inline-block", width:10, height:10, background:C.win, borderRadius:2, marginRight:5 }}/>{tr("comum.receitas")}</span>
          <span><span style={{ display:"inline-block", width:10, height:10, background:C.loss, borderRadius:2, marginRight:5 }}/>{tr("comum.despesas")}</span>
        </div>
      </Card>

      {/* 3) POR CATEGORIA */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))", gap:16 }}>
        <Card style={{ padding:20 }} className="card-rel">
          <div style={{ fontSize:14, fontWeight:700, color:C.win, marginBottom:14 }}>{tr("relfin.receitas_categoria")}</div>
          {recPorCat.length === 0 ? <div style={{ color:C.dim, fontSize:13 }}>{tr("relfin.nenhuma_receita")}</div> :
            recPorCat.map(([cat,val]) => (
              <div key={cat} style={{ marginBottom:10 }}>
                <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, marginBottom:4 }}>
                  <span style={{ color:C.cream }} className="txt-claro">{cat}</span>
                  <span style={{ color:C.win, fontWeight:700 }}>{fm(val)}</span>
                </div>
                <div style={{ height:6, background:C.bg, borderRadius:3, overflow:"hidden" }}>
                  <div style={{ width:`${(val/totalRec)*100}%`, height:"100%", background:C.win }}/>
                </div>
              </div>
            ))}
        </Card>
        <Card style={{ padding:20 }} className="card-rel">
          <div style={{ fontSize:14, fontWeight:700, color:C.loss, marginBottom:14 }}>{tr("relfin.despesas_categoria")}</div>
          {despPorCat.length === 0 ? <div style={{ color:C.dim, fontSize:13 }}>{tr("relfin.nenhuma_despesa")}</div> :
            despPorCat.map(([cat,val]) => (
              <div key={cat} style={{ marginBottom:10 }}>
                <div style={{ display:"flex", justifyContent:"space-between", fontSize:13, marginBottom:4 }}>
                  <span style={{ color:C.cream }} className="txt-claro">{cat}</span>
                  <span style={{ color:C.loss, fontWeight:700 }}>{fm(val)}</span>
                </div>
                <div style={{ height:6, background:C.bg, borderRadius:3, overflow:"hidden" }}>
                  <div style={{ width:`${(val/totalDesp)*100}%`, height:"100%", background:C.loss }}/>
                </div>
              </div>
            ))}
        </Card>
      </div>
    </div>
  );
}

// ── Gestão de vendedores de um evento (venda por quantidade) ──
// Fases 2 e 3: controle de quem vendeu quanto, meta, complemento e status.
// NÃO mexe no caixa (isso é a Fase 4).
function GestaoVendedores({ evento, idTime, show, readOnly, onClose }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const { confirmar, dialogo } = useConfirm();
  const valorUnit = Number(evento.valor_unitario || 0);
  const metaPadrao = Number(evento.meta_padrao || 0);
  const eventoEncerrado = evento.status === "encerrado";

  const { data: vendedores, reload } = useQuery(
    () => api.get(`evento_vendedor?id_evento=eq.${evento.id_evento}&select=*&order=id_evento_vendedor.asc`),
    [evento.id_evento]
  );
  // atletas do time (para o seletor) — ativos
  const { data: jogadores } = useQuery(
    () => api.get(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&data_fim=is.null&select=id_jogador,nome,apelido,camisa&order=nome.asc`),
    [idTime]
  );

  const [novoTipo, setNovoTipo] = useState("atleta"); // atleta | convidado
  const [novoJogador, setNovoJogador] = useState("");
  const [novoNome, setNovoNome] = useState("");
  const [salvando, setSalvando] = useState(false);

  const lista = vendedores || [];
  const mapaJog = {};
  (jogadores || []).forEach(j => { mapaJog[j.id_jogador] = j; });

  // nome de exibição de um vendedor
  function nomeVend(v) {
    if (v.nome_convidado) return v.nome_convidado;
    const j = mapaJog[v.id_jogador];
    if (j) return j.apelido || j.nome;
    if (v.id_jogador) return tr("eventos.atleta"); // ainda carregando o nome
    return tr("eventos.vendedor_removido"); // atleta apagado do banco: linha órfã, admin ajusta
  }
  // valores derivados de um vendedor
  function calc(v) {
    const arrecadadoVenda = Number(v.vendidos || 0) * valorUnit;
    const complemento = Number(v.complemento || 0);
    const metaValor = Number(v.meta_unidades || 0) * valorUnit;
    const entregue = arrecadadoVenda + complemento;
    const faltante = metaValor > 0 ? Math.max(0, metaValor - entregue) : 0;
    return { arrecadadoVenda, complemento, metaValor, entregue, faltante };
  }

  // totais do topo
  const tot = lista.reduce((acc, v) => {
    const c = calc(v);
    acc.cartoes += Number(v.vendidos || 0);
    acc.arrecadado += c.entregue;
    if (Number(v.meta_unidades || 0) > 0 && c.faltante === 0) acc.bateram += 1;
    if (v.status === "aberto") acc.abertos += 1;
    return acc;
  }, { cartoes: 0, arrecadado: 0, bateram: 0, abertos: 0 });

  async function adicionar() {
    if (novoTipo === "atleta") {
      if (!novoJogador) { show(tr("eventos.escolha_atleta"), "error"); return; }
      if (lista.some(v => String(v.id_jogador) === String(novoJogador))) { show(tr("eventos.atleta_ja_lista"), "error"); return; }
    } else {
      const nome = novoNome.trim();
      if (!nome) { show(tr("eventos.informe_convidado"), "error"); return; }
      if (lista.some(v => (v.nome_convidado || "").toLowerCase() === nome.toLowerCase())) { show(tr("eventos.convidado_ja_existe"), "error"); return; }
    }
    setSalvando(true);
    try {
      const body = {
        id_evento: evento.id_evento, id_time: idTime,
        id_jogador: novoTipo === "atleta" ? Number(novoJogador) : null,
        nome_convidado: novoTipo === "convidado" ? novoNome.trim() : null,
        meta_unidades: metaPadrao, vendidos: 0, complemento: 0, status: "aberto",
      };
      await api.post("evento_vendedor", body);
      setNovoJogador(""); setNovoNome("");
      reload();
    } catch (e) { show(tr("eventos.erro_adicionar", { msg: e.message }), "error"); }
    finally { setSalvando(false); }
  }

  // adiciona de uma vez todos os atletas ativos que ainda não estão na lista
  async function adicionarTodos() {
    const faltantes = (jogadores || []).filter(j => !lista.some(v => String(v.id_jogador) === String(j.id_jogador)));
    if (faltantes.length === 0) { show(tr("eventos.todos_atletas_lista")); return; }
    if (!(await confirmar(tr(faltantes.length===1 ? "eventos.adicionar_todos_confirma_sing" : "eventos.adicionar_todos_confirma_plur", { n: faltantes.length, meta: metaPadrao }), { textoOk: tr("eventos.adicionar_todos_ok") }))) return;
    setSalvando(true);
    try {
      const corpo = faltantes.map(j => ({
        id_evento: evento.id_evento, id_time: idTime,
        id_jogador: j.id_jogador, nome_convidado: null,
        meta_unidades: metaPadrao, vendidos: 0, complemento: 0, status: "aberto",
      }));
      await api.post("evento_vendedor", corpo); // PostgREST aceita array = insert em lote
      reload();
      show(tr(faltantes.length===1 ? "eventos.atletas_adicionados_sing" : "eventos.atletas_adicionados_plur", { n: faltantes.length }));
    } catch (e) { show(tr("eventos.erro_adicionar_massa", { msg: e.message }), "error"); }
    finally { setSalvando(false); }
  }

  async function atualizarCampo(v, campo, valor) {
    try {
      await api.patch(`evento_vendedor?id_evento_vendedor=eq.${v.id_evento_vendedor}`, { [campo]: valor, atualizado_em: new Date().toISOString() });
      reload();
    } catch (e) { show(tr("eventos.erro_atualizar", { msg: e.message }), "error"); }
  }

  // ── Fase 4: integração com o caixa ──
  // Espelha o padrão da mensalidade: acertar gera receita; reabrir remove.
  // O vínculo id_evento_vendedor permite achar/atualizar/remover o lançamento certo.
  function montarObservacaoVenda(v) {
    const c = calc(v);
    const partes = [`${Number(v.vendidos||0)} cartões`];
    if (c.complemento > 0) partes.push(`+ ${fm(c.complemento)} complemento`);
    let obs = `Venda de cartões — ${evento.nome} — ${nomeVend(v)} (${partes.join(" ")})`;
    if (c.faltante > 0) obs += ` — faltaram ${fm(c.faltante)}`;
    return obs;
  }
  async function lancarReceitaVendedor(v) {
    const c = calc(v);
    // acha (ou cria) o lançamento de receita vinculado a este vendedor
    const existentes = await api.get(`movimento_caixa?id_evento_vendedor=eq.${v.id_evento_vendedor}&select=id_movimento`);
    const temMov = existentes && existentes.length > 0;
    // tipo de receita "Venda de cartões": busca; se não existir no time, cria na hora
    let idTipo = null;
    try {
      const tEspec = await api.get(`tipo_movimento?id_time=eq.${idTime}&natureza=eq.receita&descricao=eq.${encodeURIComponent("Venda de cartões")}&select=id_tipo_movimento&limit=1`);
      idTipo = tEspec?.[0]?.id_tipo_movimento || null;
      if (!idTipo) {
        const criado = await api.post(`tipo_movimento`, { descricao:"Venda de cartões", natureza:"receita", status:"Ativo", id_time: idTime });
        idTipo = Array.isArray(criado) ? criado?.[0]?.id_tipo_movimento : criado?.id_tipo_movimento;
      }
    } catch(e) { idTipo = null; } // se falhar, lança sem categoria (não bloqueia a receita)
    const body = {
      id_time: idTime, id_tipo_movimento: idTipo, natureza: "receita",
      valor: c.entregue,
      data_movimento: evento.data_evento || hojeLocalYMD(),
      observacao: montarObservacaoVenda(v),
      origem: "venda_evento", id_evento: evento.id_evento, id_evento_vendedor: v.id_evento_vendedor,
      registrado_por: emailUsuarioLogado(),
    };
    if (temMov) await api.patch(`movimento_caixa?id_evento_vendedor=eq.${v.id_evento_vendedor}`, body);
    else await api.post(`movimento_caixa`, body);
  }
  async function removerReceitaVendedor(v) {
    await api.delete(`movimento_caixa?id_evento_vendedor=eq.${v.id_evento_vendedor}`, { permitirZero:true });
  }

  async function acertar(v) {
    const c = calc(v);
    let msg = tr("eventos.acertar_confirma", { nome: nomeVend(v), valor: fm(c.entregue) });
    if (c.faltante > 0) msg += tr("eventos.acertar_faltante", { meta: fm(c.metaValor), falta: fm(c.faltante) });
    if (!(await confirmar(msg, { perigoso:true, textoOk: tr("comum.confirmar") }))) return;
    try {
      // 1º lança no caixa; só marca acertado se o lançamento der certo (transacional)
      await lancarReceitaVendedor(v);
      await api.patch(`evento_vendedor?id_evento_vendedor=eq.${v.id_evento_vendedor}`, { status:"acertado", atualizado_em: new Date().toISOString() });
      reload();
      show(tr("eventos.acertado_caixa", { nome: nomeVend(v) }));
    } catch (e) {
      // o caixa falhou: o status permanece "aberto", sem inconsistência.
      // tenta desfazer um eventual lançamento parcial, por garantia.
      try { await removerReceitaVendedor(v); } catch(_) {}
      reload();
      show(tr("eventos.erro_acertar"), "error");
    }
  }
  async function reabrir(v) {
    if (!(await confirmar(tr("eventos.reabrir_confirma", { nome: nomeVend(v), valor: fm(calc(v).entregue) }), { perigoso:true, textoOk: tr("comum.reabrir") }))) return;
    try {
      await removerReceitaVendedor(v);
      await api.patch(`evento_vendedor?id_evento_vendedor=eq.${v.id_evento_vendedor}`, { status:"aberto", atualizado_em: new Date().toISOString() });
      reload();
      show(tr("eventos.reaberto_nome", { nome: nomeVend(v) }));
    } catch (e) {
      reload();
      show(tr("eventos.erro_reabrir"), "error");
    }
  }
  async function remover(v) {
    if (v.status === "acertado") { show(tr("eventos.reabra_antes_remover"), "error"); return; }
    if (!(await confirmar(tr("eventos.remover_confirma", { nome: nomeVend(v) }), { perigoso:true, textoOk: tr("comum.remover") }))) return;
    try {
      await api.delete(`evento_vendedor?id_evento_vendedor=eq.${v.id_evento_vendedor}`);
      reload();
    } catch (e) { show(tr("eventos.erro_remover", { msg: e.message }), "error"); }
  }

  return (
    <Modal title={tr("eventos.vendedores_titulo", { nome: evento.nome })} onClose={onClose}>
      {dialogo}
      <div style={{ display:"flex", flexDirection:"column", gap:14, minWidth:0 }}>
        {/* Totais */}
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))", gap:10 }}>
          <div style={{ background:C.surf2, borderRadius:8, padding:"10px 12px" }}>
            <div style={{ fontSize:11, color:C.dim }}>{tr("eventos.unidades_vendidas")}</div>
            <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>{tot.cartoes}</div>
          </div>
          <div style={{ background:C.surf2, borderRadius:8, padding:"10px 12px" }}>
            <div style={{ fontSize:11, color:C.dim }}>{tr("eventos.arrecadado")}</div>
            <div style={{ fontSize:18, fontWeight:800, color:C.win }}>{fm(tot.arrecadado)}</div>
          </div>
          <div style={{ background:C.surf2, borderRadius:8, padding:"10px 12px" }}>
            <div style={{ fontSize:11, color:C.dim }}>{tr("eventos.bateram_meta")}</div>
            <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>{tot.bateram}</div>
          </div>
          <div style={{ background:C.surf2, borderRadius:8, padding:"10px 12px" }}>
            <div style={{ fontSize:11, color:C.dim }}>{tr("eventos.em_aberto")}</div>
            <div style={{ fontSize:18, fontWeight:800, color: tot.abertos>0?C.gold:C.cream }}>{tot.abertos}</div>
          </div>
        </div>
        <div style={{ fontSize:12, color:C.dim }}>{tr("eventos.valor_unidade")} <b style={{ color:C.cream }}>{fm(valorUnit)}</b>{metaPadrao>0 && <> · {tr("eventos.meta_padrao")} <b style={{ color:C.cream }}>{metaPadrao} {tr("eventos.un_abrev")}</b></>}</div>

        {/* Adicionar vendedor */}
        {!readOnly && !eventoEncerrado && (
          <div style={{ background:C.surf2, borderRadius:8, padding:12, display:"flex", flexDirection:"column", gap:10 }}>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={()=>setNovoTipo("atleta")} style={{ flex:1, padding:"7px", borderRadius:6, border:`1px solid ${novoTipo==="atleta"?C.gold:C.border}`, background: novoTipo==="atleta"?C.gold+"22":"transparent", color:C.cream, fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer" }}>{tr("eventos.atleta")}</button>
              <button onClick={()=>setNovoTipo("convidado")} style={{ flex:1, padding:"7px", borderRadius:6, border:`1px solid ${novoTipo==="convidado"?C.gold:C.border}`, background: novoTipo==="convidado"?C.gold+"22":"transparent", color:C.cream, fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer" }}>{tr("eventos.convidado")}</button>
            </div>
            {novoTipo === "atleta" ? (
              <Select label="" value={novoJogador} onChange={e=>setNovoJogador(e.target.value)}>
                <option value="">{tr("eventos.selecione_atleta")}</option>
                {(jogadores||[]).filter(j => !lista.some(v => String(v.id_jogador)===String(j.id_jogador))).map(j => (
                  <option key={j.id_jogador} value={j.id_jogador}>{j.apelido || j.nome}{j.camisa?` (#${j.camisa})`:""}</option>
                ))}
              </Select>
            ) : (
              <Input label="" placeholder={tr("eventos.nome_convidado")} aria-label={tr("eventos.nome_convidado")} value={novoNome} onChange={e=>setNovoNome(e.target.value)}/>
            )}
            <Btn onClick={adicionar} disabled={salvando}>{salvando?tr("eventos.adicionando"):tr("eventos.adicionar_vendedor")}</Btn>
            {novoTipo === "atleta" && (
              <Btn variant="secondary" onClick={adicionarTodos} disabled={salvando} style={{ fontSize:13 }}>
                {tr("eventos.adicionar_todos_atletas")}
              </Btn>
            )}
          </div>
        )}

        {/* Lista de vendedores */}
        {lista.length === 0 ? (
          <div style={{ textAlign:"center", color:C.dim, fontSize:13, padding:"20px 0" }}>{tr("eventos.nenhum_vendedor")}</div>
        ) : lista.map(v => {
          const c = calc(v);
          const acertado = v.status === "acertado";
          const travado = acertado || readOnly || eventoEncerrado;
          return (
            <div key={v.id_evento_vendedor} style={{ border:`1px solid ${acertado?C.win+"55":C.border}`, borderRadius:8, padding:12, background: acertado?C.win+"11":"transparent" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, marginBottom:8 }}>
                <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>
                  {nomeVend(v)}
                  {v.nome_convidado && <span style={{ fontSize:11, color:C.gold, marginLeft:6 }}>{tr("eventos.convidado_tag")}</span>}
                  {acertado && <span style={{ fontSize:11, color:C.win, marginLeft:6 }}>{tr("eventos.acertado_tag")}</span>}
                </div>
                <div style={{ fontSize:15, fontWeight:800, color:C.win }}>{fm(c.entregue)}</div>
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:8, marginBottom:8 }}>
                <div>
                  <div style={{ fontSize:10, color:C.dim, marginBottom:2 }}>{tr("eventos.vendidos")}</div>
                  <input key={`vend-${v.id_evento_vendedor}-${v.vendidos}-${v.status}`} type="number" min="0" step="1" disabled={travado} defaultValue={v.vendidos||0}
                    onBlur={e=>{ const n=Number(e.target.value)||0; if(n!==Number(v.vendidos||0)) atualizarCampo(v,"vendidos",n); }}
                    style={{ width:"100%", background: travado?C.bg:C.surf2, border:`1px solid ${C.border}`, borderRadius:6, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"6px 8px" }}/>
                </div>
                <div>
                  <div style={{ fontSize:10, color:C.dim, marginBottom:2 }}>{tr("eventos.meta_un")}</div>
                  <input key={`meta-${v.id_evento_vendedor}-${v.meta_unidades}-${v.status}`} type="number" min="0" step="1" disabled={travado} defaultValue={v.meta_unidades||0}
                    onBlur={e=>{ const n=Number(e.target.value)||0; if(n!==Number(v.meta_unidades||0)) atualizarCampo(v,"meta_unidades",n); }}
                    style={{ width:"100%", background: travado?C.bg:C.surf2, border:`1px solid ${C.border}`, borderRadius:6, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"6px 8px" }}/>
                </div>
                <div>
                  <div style={{ fontSize:10, color:C.dim, marginBottom:2 }}>{tr("eventos.complemento_rs")}</div>
                  <input key={`comp-${v.id_evento_vendedor}-${v.complemento}-${v.status}`} type="number" min="0" step="0.01" disabled={travado} defaultValue={v.complemento||0}
                    onBlur={e=>{ const n=Number(e.target.value)||0; if(n!==Number(v.complemento||0)) atualizarCampo(v,"complemento",n); }}
                    style={{ width:"100%", background: travado?C.bg:C.surf2, border:`1px solid ${C.border}`, borderRadius:6, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"6px 8px" }}/>
                </div>
              </div>
              {/* linha informativa de meta/faltante */}
              <div style={{ fontSize:11, color:C.dim, marginBottom: travado&&!acertado?0:8 }}>
                {c.metaValor>0
                  ? <>{tr("eventos.venda_complemento_meta", { venda: fm(c.arrecadadoVenda), complemento: fm(c.complemento), meta: fm(c.metaValor) })}{c.faltante>0 ? <span style={{ color:C.loss }}> {tr("eventos.faltam", { valor: fm(c.faltante) })}</span> : <span style={{ color:C.win }}> {tr("eventos.meta_ok")}</span>}</>
                  : <>{tr("eventos.venda_complemento_sem_meta", { venda: fm(c.arrecadadoVenda), complemento: fm(c.complemento) })}</>}
              </div>
              {/* ações */}
              {!readOnly && !eventoEncerrado && (
                <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
                  {!acertado && <Btn variant="secondary" style={{ fontSize:11, padding:"5px 12px" }} onClick={()=>remover(v)}>{tr("comum.remover")}</Btn>}
                  {acertado
                    ? <Btn variant="secondary" style={{ fontSize:11, padding:"5px 12px" }} onClick={()=>reabrir(v)}>{tr("eventos.reabrir_btn")}</Btn>
                    : <Btn style={{ fontSize:11, padding:"5px 12px" }} onClick={()=>acertar(v)}>{tr("eventos.acertar")}</Btn>}
                </div>
              )}
            </div>
          );
        })}

        <div style={{ display:"flex", justifyContent:"flex-end" }}>
          <Btn variant="secondary" onClick={onClose}>{tr("comum.fechar")}</Btn>
        </div>
      </div>
    </Modal>
  );
}


// ── Relatório de vendas do evento (fase 5, só-leitura) ──
// Retrato das vendas por vendedor. Lê evento_vendedor; NÃO olha o caixa.
function RelatorioVendas({ evento, idTime, onClose }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const valorUnit = Number(evento.valor_unitario || 0);
  const { data: vendedores } = useQuery(
    () => api.get(`evento_vendedor?id_evento=eq.${evento.id_evento}&select=*&order=id_evento_vendedor.asc`),
    [evento.id_evento]
  );
  const { data: jogadores } = useQuery(
    () => api.get(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&select=id_jogador,nome,apelido,camisa&order=nome.asc`),
    [idTime]
  );
  const [ordem, setOrdem] = useState("nome"); // nome | vendidos | arrecadado | status

  const mapaJog = {};
  (jogadores || []).forEach(j => { mapaJog[j.id_jogador] = j; });
  function nomeVend(v) {
    if (v.nome_convidado) return v.nome_convidado;
    const j = mapaJog[v.id_jogador];
    if (j) return j.apelido || j.nome;
    if (v.id_jogador) return tr("eventos.atleta");
    return tr("eventos.removido");
  }
  function calc(v) {
    const venda = Number(v.vendidos || 0) * valorUnit;
    const complemento = Number(v.complemento || 0);
    const metaValor = Number(v.meta_unidades || 0) * valorUnit;
    const entregue = venda + complemento;
    const faltante = metaValor > 0 ? Math.max(0, metaValor - entregue) : 0;
    const bateu = metaValor > 0 && faltante === 0;
    return { venda, complemento, metaValor, entregue, faltante, bateu };
  }

  const linhas = (vendedores || []).map(v => ({ v, nome: nomeVend(v), ...calc(v) }));
  const ordenadas = [...linhas].sort((a, b) => {
    if (ordem === "vendidos") return Number(b.v.vendidos||0) - Number(a.v.vendidos||0);
    if (ordem === "arrecadado") return b.entregue - a.entregue;
    if (ordem === "status") return (a.v.status||"").localeCompare(b.v.status||"");
    return a.nome.localeCompare(b.nome);
  });

  const tot = linhas.reduce((acc, l) => {
    acc.cartoes += Number(l.v.vendidos || 0);
    acc.venda += l.venda;
    acc.complemento += l.complemento;
    acc.entregue += l.entregue;
    if (Number(l.v.meta_unidades||0) > 0) { acc.comMeta += 1; if (l.bateu) acc.bateram += 1; }
    if (l.v.status === "acertado") acc.acertados += 1; else acc.abertos += 1;
    return acc;
  }, { cartoes:0, venda:0, complemento:0, entregue:0, comMeta:0, bateram:0, acertados:0, abertos:0 });

  const dataStr = evento.data_evento ? new Date(evento.data_evento+"T12:00:00").toLocaleDateString(localeAtual(idioma)) : tr("eventos.sem_data");

  function exportarCSV() {
    if (!linhas.length) return;
    const cols = [tr("eventos.vendedor"),tr("comum.tipo"),tr("eventos.vendidos"),tr("eventos.csv_venda_rs"),tr("eventos.csv_complemento_rs"),tr("eventos.csv_meta_un"),tr("eventos.csv_meta_rs"),tr("eventos.csv_entregue_rs"),tr("eventos.csv_falta_rs"),tr("comum.status")];
    const esc = (x) => `"${String(x).replace(/"/g,'""')}"`;
    const fmt = (n) => fmtNumeroExport(n, idioma);
    const rows = ordenadas.map(l => [
      l.nome, l.v.nome_convidado ? tr("eventos.convidado_tag") : tr("eventos.atleta_tag"),
      l.v.vendidos||0, fmt(l.venda), fmt(l.complemento),
      l.v.meta_unidades||0, fmt(l.metaValor), fmt(l.entregue),
      fmt(l.faltante), tr(l.v.status==="acertado" ? "eventos.acertado" : "eventos.aberto"),
    ]);
    const csv = [cols.join(";"), ...rows.map(r => r.map(esc).join(";"))].join("\n");
    const blob = new Blob(["\ufeff"+csv], { type:"text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${tr("eventos.arquivo_vendas")}-${(evento.nome||tr("eventos.arquivo_evento")).replace(/\s+/g,"-")}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => window.URL.revokeObjectURL(url), 4000);
  }
  function exportarPDF() { window.print(); }

  const Th = ({ children, k, alin }) => (
    <th onClick={k?()=>setOrdem(k):undefined}
      style={{ padding:"8px 10px", textAlign: alin||"left", fontSize:11, color:C.dim, textTransform:"uppercase", fontWeight:700, cursor:k?"pointer":"default", whiteSpace:"nowrap" }}>
      {children}{k && ordem===k ? " ▾" : ""}
    </th>
  );

  return (
    <Modal title="" onClose={onClose}>
      <div className="rel-vendas">
        <style>{`
          @media print {
            body * { visibility: hidden; }
            .rel-vendas, .rel-vendas * { visibility: visible; }
            .rel-vendas { position:absolute; left:0; top:0; width:100%; padding:20px; background:#fff !important; color:#000 !important; }
            .rel-vendas .no-print { display:none !important; }
            .rel-vendas .clr { color:#000 !important; }
            .rel-vendas table { color:#000 !important; }
          }
        `}</style>

        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:10, marginBottom:16 }}>
          <div>
            <div style={{ fontSize:18, fontWeight:800, color:C.cream }} className="clr">{tr("eventos.rel_vendas_titulo")}</div>
            <div style={{ fontSize:13, color:C.dim }} className="clr">{evento.nome} · {dataStr} · {fm(valorUnit)}{tr("eventos.por_unidade")}</div>
          </div>
          <div style={{ display:"flex", gap:8 }} className="no-print">
            <Btn variant="secondary" onClick={exportarCSV}>⬇ CSV</Btn>
            <Btn onClick={exportarPDF}>{tr("comum.imprimir_pdf")}</Btn>
          </div>
        </div>

        {/* Totais */}
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))", gap:10, marginBottom:16 }}>
          {[
            { l:tr("eventos.unidades"), v:tot.cartoes, c:C.cream },
            { l:tr("eventos.arrecadado"), v:fm(tot.entregue), c:C.win },
            { l:tr("eventos.sendo_venda"), v:fm(tot.venda), c:C.cream },
            { l:tr("eventos.complementos"), v:fm(tot.complemento), c:C.cream },
            { l:tr("eventos.bateram_meta_curto"), v:`${tot.bateram}/${tot.comMeta}`, c:C.cream },
            { l:tr("eventos.em_aberto"), v:tot.abertos, c: tot.abertos>0?C.gold:C.cream },
          ].map((x,i)=>(
            <div key={i} style={{ background:C.surf2, borderRadius:8, padding:"10px 12px" }} className="clr">
              <div style={{ fontSize:11, color:C.dim }} className="clr">{x.l}</div>
              <div style={{ fontSize:17, fontWeight:800, color:x.c }} className="clr">{x.v}</div>
            </div>
          ))}
        </div>

        {/* Tabela */}
        {linhas.length === 0 ? (
          <div style={{ textAlign:"center", color:C.dim, fontSize:13, padding:"20px 0" }}>{tr("eventos.nenhum_vendedor_evento")}</div>
        ) : (
          <div style={{ overflowX:"auto" }}>
            <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
              <thead><tr style={{ background:C.surf2 }}>
                <Th k="nome">{tr("eventos.vendedor")}</Th>
                <Th k="vendidos" alin="right">{tr("eventos.vendidos")}</Th>
                <Th alin="right">{tr("eventos.venda")}</Th>
                <Th alin="right">{tr("eventos.compl_curto")}</Th>
                <Th alin="right">{tr("eventos.meta")}</Th>
                <Th k="arrecadado" alin="right">{tr("eventos.entregue")}</Th>
                <Th alin="right">{tr("eventos.falta")}</Th>
                <Th k="status">{tr("comum.status")}</Th>
              </tr></thead>
              <tbody>
                {ordenadas.map((l,i) => (
                  <tr key={l.v.id_evento_vendedor} style={{ background: i%2===0?C.surface:C.bg }} className="clr">
                    <td data-label={tr("eventos.vendedor")} className="clr td-titulo" style={{ padding:"8px 10px", color:C.cream, fontWeight:600 }}>
                      {l.nome}{l.v.nome_convidado && <span style={{ fontSize:10, color:C.gold, marginLeft:5 }}>{tr("eventos.convidado_tag")}</span>}
                    </td>
                    <td data-label={tr("eventos.vendidos")} className="clr" style={{ padding:"8px 10px", textAlign:"right", color:C.cream }}>{l.v.vendidos||0}</td>
                    <td data-label={tr("eventos.venda")} className="clr" style={{ padding:"8px 10px", textAlign:"right", color:C.dim }}>{fm(l.venda)}</td>
                    <td data-label={tr("eventos.compl_curto")} className="clr" style={{ padding:"8px 10px", textAlign:"right", color:C.dim }}>{l.complemento>0?fm(l.complemento):"—"}</td>
                    <td data-label={tr("eventos.meta")} className="clr" style={{ padding:"8px 10px", textAlign:"right", color:C.dim }}>{l.metaValor>0?fm(l.metaValor):"—"}</td>
                    <td data-label={tr("eventos.entregue")} className="clr" style={{ padding:"8px 10px", textAlign:"right", color:C.win, fontWeight:700 }}>{fm(l.entregue)}</td>
                    <td data-label={tr("eventos.falta")} className="clr" style={{ padding:"8px 10px", textAlign:"right", color: l.faltante>0?C.loss:C.dim }}>{l.faltante>0?fm(l.faltante):"—"}</td>
                    <td data-label={tr("comum.status")} className="clr" style={{ padding:"8px 10px" }}>
                      {l.v.status==="acertado"
                        ? <span style={{ color:C.win, fontSize:12, fontWeight:700 }}>{tr("eventos.acertado_tag")}</span>
                        : <span style={{ color:C.gold, fontSize:12 }}>{tr("eventos.aberto")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ display:"flex", justifyContent:"flex-end", marginTop:16 }} className="no-print">
          <Btn variant="secondary" onClick={onClose}>{tr("comum.fechar")}</Btn>
        </div>
      </div>
    </Modal>
  );
}


function CrudEventos({ idTime, show, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const { confirmar, dialogo } = useConfirm();
  // idTime recebido por prop (filtrado pelo usuário logado no componente pai)
  const { data: _timeEvento } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_time,nome,cidade:id_cidade_sede(nome,estado)&limit=1`) : Promise.resolve([]), [idTime]);
  const { data: eventos, loading, reload, error: erroEventos } = useQuery(
    () => idTime ? api.getAll(`evento?id_time=eq.${idTime}&select=*,temporada(nome)&order=data_evento.desc,id_evento.desc`) : Promise.resolve([]),
    [idTime]
  );
  const { data: temporadas } = useQuery(() => idTime ? api.get(`temporada?id_time=eq.${idTime}&select=*&order=data_inicio.desc`) : Promise.resolve([]), [idTime]);
  const { data: tiposMov } = useQuery(() => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&status=eq.Ativo&select=*&order=descricao.asc`) : Promise.resolve([]), [idTime]);
  const { data: movsEvento, reload: reloadMovs, error: erroMovsEvento } = useQuery(
    () => idTime ? api.getAll(`movimento_caixa?id_time=eq.${idTime}&origem=in.(evento,venda_evento)&select=*,tipo_movimento(descricao)&order=id_movimento.asc`) : Promise.resolve([]),
    [idTime]
  );
  // Confirmações de presença por evento (contador nos cards). tipo="evento", id_ref=id_evento.
  const { data: _linksEvento } = useQuery(() => idTime ? api.get(`link_confirmacao?tipo=eq.evento&id_time=eq.${idTime}&select=id_link,id_ref`) : Promise.resolve([]), [idTime]);
  const _idLinksEv = (_linksEvento||[]).map(l=>l.id_link).join(",");
  const { data: _confsEvento } = useQuery(() => _idLinksEv ? api.get(`confirmacao_presenca?id_link=in.(${_idLinksEv})&select=id_link,status`) : Promise.resolve([]), [_idLinksEv]);
  const confirmadosPorEvento = useMemo(() => {
    const linkToEv = {}; (_linksEvento||[]).forEach(l => { linkToEv[l.id_link] = l.id_ref; });
    const m = {};
    (_confsEvento||[]).forEach(c => {
      const ev = linkToEv[c.id_link]; if (ev == null) return;
      if (!m[ev]) m[ev] = { vou:0, talvez:0, nao:0 };
      if (c.status === "vou") m[ev].vou++;
      else if (c.status === "talvez") m[ev].talvez++;
      else if (c.status === "nao_vou") m[ev].nao++;
    });
    return m;
  }, [_linksEvento, _confsEvento]);

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [detalhe, setDetalhe] = useState(null); // evento aberto para ver/lançar movimentos
  const [vendedoresDe, setVendedoresDe] = useState(null); // evento cujo controle de venda está aberto
  const [relatorioDe, setRelatorioDe] = useState(null); // evento cujo relatório de vendas está aberto
  const [processando, setProcessando] = useState(null); // texto do overlay enquanto processa em lote (ex: encerrar com vendedores)
  const [linkEvento, setLinkEvento] = useState(null); // evento cujo link de confirmação está aberto
  const [formMov, setFormMov] = useState({});
  // Filtros inteligentes
  const [filtroTipo, setFiltroTipo] = useState("todos");     // todos | financeiro | presenca
  const [filtroStatus, setFiltroStatus] = useState("todos"); // todos | andamento | encerrado
  const [buscaEv, setBuscaEv] = useState("");

  function abrirNovo() {
    setForm({ nome:"", data_evento:hojeLocalYMD(), link_local:"", meta:"", modo:"detalhado", resultado_direto:"", id_temporada: temporadaPadrao(temporadas)?.id_temporada || "", observacoes:"", eh_financeiro:true, controla_venda:false, valor_unitario:"", meta_padrao:"" });
    setModal("novo");
  }
  function set(k,v){ setForm(f=>({ ...f, [k]:v })); }

  function resultadoCalculado(idEvento) {
    const ms = (movsEvento||[]).filter(m=>m.id_evento===idEvento);
    const r = ms.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
    const d = ms.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
    return r - d;
  }

  async function salvar() {
    if (!form.nome?.trim()) { show(tr("eventos.informe_nome"), "error"); return; }
    if (!linkLocalValido(form.link_local)) { show(tr("eventos.link_invalido", { trecho: String(form.link_local).slice(0,60) }), "error"); return; }
    setSaving(true);
    try {
      const ehFin = form.eh_financeiro !== false; // default true
      const controlaVenda = ehFin && !!form.controla_venda; // venda só faz sentido em evento financeiro
      const body = {
        nome: form.nome.trim(), data_evento: form.data_evento||null,
        link_local: normalizarLink(form.link_local),
        eh_financeiro: ehFin,
        meta: ehFin ? (Number(form.meta)||0) : 0,
        modo: ehFin ? form.modo : "detalhado",
        resultado_direto: (ehFin && form.modo==="direto") ? (Number(form.resultado_direto)||0) : null,
        controla_venda: controlaVenda,
        valor_unitario: controlaVenda ? (Number(form.valor_unitario)||0) : 0,
        meta_padrao: controlaVenda ? (Number(form.meta_padrao)||0) : 0,
        id_temporada: form.id_temporada?Number(form.id_temporada):null,
        observacoes: form.observacoes||null, id_time: idTime,
      };
      if (modal==="editar") await api.patch(`evento?id_evento=eq.${form.id_evento}`, body);
      else await api.post(`evento`, body);
      show(tr("eventos.salvo")); setModal(null); reload();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
    finally { setSaving(false); }
  }

  function abrirEditar(ev) {
    if (ev.status==="encerrado") { show(tr("eventos.encerrado_nao_edita"), "error"); return; }
    setForm({ ...ev, meta:ev.meta||"", resultado_direto:ev.resultado_direto||"", eh_financeiro: ev.eh_financeiro !== false, controla_venda: !!ev.controla_venda, valor_unitario: ev.valor_unitario||"", meta_padrao: ev.meta_padrao||"" }); setModal("editar");
  }

  async function encerrar(ev) {
    // Se o evento controla venda, verifica vendedores ainda em aberto.
    // Erro de leitura NÃO vira "nenhum vendedor": aborta sem encerrar.
    let vendAbertos = [];
    if (ev.controla_venda) {
      try {
        vendAbertos = await api.getAll(`evento_vendedor?id_evento=eq.${ev.id_evento}&status=eq.aberto&select=*&order=id_evento_vendedor.asc`) || [];
      } catch(e) { show(tr("eventos.erro_buscar_vendedores"), "error"); return; }
    }
    const resultado = ev.modo==="direto" ? Number(ev.resultado_direto||0) : resultadoCalculado(ev.id_evento);
    const atingiu = resultado >= Number(ev.meta||0);
    const valorUnit = Number(ev.valor_unitario||0);
    const entregueDe = (v) => Number(v.vendidos||0)*valorUnit + Number(v.complemento||0);
    const totalAbertos = vendAbertos.reduce((s,v)=>s+entregueDe(v),0);

    let msg = tr("eventos.encerrar_confirma", { nome: ev.nome, resultado: fm(resultado), meta: fm(ev.meta), status: atingiu ? tr("eventos.meta_atingida") : tr("eventos.abaixo_meta") });
    if (vendAbertos.length > 0) {
      msg += tr(vendAbertos.length===1 ? "eventos.vendedores_abertos_aviso_sing" : "eventos.vendedores_abertos_aviso_plur", { n: vendAbertos.length, valor: fm(totalAbertos) });
    }
    if (!(await confirmar(msg, { perigoso:true, textoOk: tr("comum.confirmar") }))) return;
    if (vendAbertos.length > 0) setProcessando(tr(vendAbertos.length===1 ? "eventos.processando_sing" : "eventos.processando_plur", { n: vendAbertos.length }));
    try {
      // acerta cada vendedor em aberto: lança no caixa + marca acertado
      // processa cada vendedor de forma resiliente; conta sucessos e falhas
      let okCount = 0; const falhas = [];
      for (const v of vendAbertos) {
        try {
          const entregue = entregueDe(v);
          const metaValor = Number(v.meta_unidades||0)*valorUnit;
          const faltante = metaValor>0 ? Math.max(0, metaValor-entregue) : 0;
          let nome = v.nome_convidado || "Atleta";
          if (!v.nome_convidado && v.id_jogador) {
            try { const j = await api.get(`jogador?id_jogador=eq.${v.id_jogador}&select=nome,apelido&limit=1`); nome = j?.[0]?.apelido || j?.[0]?.nome || "Atleta"; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
          }
          const partes = [`${Number(v.vendidos||0)} cartões`];
          if (Number(v.complemento||0) > 0) partes.push(`+ ${fm(v.complemento)} complemento`);
          let obs = `Venda de cartões — ${ev.nome} — ${nome} (${partes.join(" ")})`;
          if (faltante > 0) obs += ` — faltaram ${fm(faltante)}`;
          let idTipo = null;
          try {
            const t = await api.get(`tipo_movimento?id_time=eq.${idTime}&natureza=eq.receita&descricao=eq.${encodeURIComponent("Venda de cartões")}&select=id_tipo_movimento&limit=1`);
            idTipo = t?.[0]?.id_tipo_movimento || null;
            if (!idTipo) {
              const cr = await api.post(`tipo_movimento`, { descricao:"Venda de cartões", natureza:"receita", status:"Ativo", id_time: idTime });
              idTipo = Array.isArray(cr) ? cr?.[0]?.id_tipo_movimento : cr?.id_tipo_movimento;
            }
          } catch(e){ idTipo = null; }
          const existe = await api.get(`movimento_caixa?id_evento_vendedor=eq.${v.id_evento_vendedor}&select=id_movimento`);
          const body = { id_time:idTime, id_tipo_movimento:idTipo, natureza:"receita", valor:entregue,
            data_movimento: ev.data_evento || hojeLocalYMD(), observacao:obs,
            origem:"venda_evento", id_evento:ev.id_evento, id_evento_vendedor:v.id_evento_vendedor, registrado_por: emailUsuarioLogado() };
          // lança no caixa PRIMEIRO; só marca acertado se o lançamento deu certo
          if (existe && existe.length>0) await api.patch(`movimento_caixa?id_evento_vendedor=eq.${v.id_evento_vendedor}`, body);
          else await api.post(`movimento_caixa`, body);
          await api.patch(`evento_vendedor?id_evento_vendedor=eq.${v.id_evento_vendedor}`, { status:"acertado", atualizado_em:new Date().toISOString() });
          okCount++;
        } catch(errV) {
          falhas.push(v); // este vendedor não foi processado; segue para os demais
        }
      }
      // Só encerra o evento se TODOS os vendedores foram acertados com sucesso.
      if (falhas.length > 0) {
        setProcessando(null);
        reload();
        show(tr("eventos.encerrar_falhas", { ok: okCount, falhas: falhas.length }), "error");
        return;
      }
      // Resultado final recalculado DEPOIS do acerto dos vendedores
      // (lançamentos novos entram); erro aqui também não encerra.
      let resultadoFinal = resultado;
      if (ev.modo !== "direto") {
        const movsFinais = await api.getAll(`movimento_caixa?id_evento=eq.${ev.id_evento}&select=natureza,valor&order=id_movimento.asc`);
        resultadoFinal = (movsFinais||[]).reduce((acc,m) => acc + (m.natureza==="receita" ? Number(m.valor||0) : -Number(m.valor||0)), 0);
      }
      await api.patch(`evento?id_evento=eq.${ev.id_evento}`, { status:"encerrado", resultado_final:resultadoFinal, meta_atingida:resultadoFinal >= Number(ev.meta||0) });
      setProcessando(null);
      show(vendAbertos.length>0 ? tr(vendAbertos.length===1 ? "eventos.encerrado_vendedores_sing" : "eventos.encerrado_vendedores_plur", { n: vendAbertos.length }) : tr("eventos.encerrado_ok")); reload();
    } catch(e){ setProcessando(null); show(tr("eventos.erro_encerrar", { msg: e.message }), "error"); reload(); }
  }

  async function reabrir(ev) {
    if (!(await confirmar(tr("eventos.reabrir_confirma_evento", { nome: ev.nome, modo: tr(ev.modo==="direto" ? "eventos.modo_digitado" : "eventos.modo_calculado") }), { textoOk: tr("comum.reabrir") }))) return;
    try {
      await api.patch(`evento?id_evento=eq.${ev.id_evento}`, { status:"aberto", resultado_final:null, meta_atingida:null });
      show(tr("eventos.reaberto_ok")); reload();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  async function excluir(ev) {
    const temMov = (movsEvento||[]).some(m=>m.id_evento===ev.id_evento);
    if (temMov) { show(tr("eventos.tem_lancamentos"), "error"); return; }
    if (!(await confirmar(tr("eventos.excluir_confirma", { nome: ev.nome }), { perigoso:true, textoOk: tr("comum.excluir") }))) return;
    try { await api.delete(`evento?id_evento=eq.${ev.id_evento}`); show(tr("eventos.excluido")); reload(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  // Lançar movimento dentro de um evento detalhado
  function abrirLancar(ev) {
    setFormMov({ id_evento:ev.id_evento, id_tipo_movimento:"", valor:"", data_movimento:ev.data_evento||hojeLocalYMD(), observacao:"" });
    setDetalhe(ev);
  }
  function setM(k,v){ setFormMov(f=>({ ...f, [k]:v })); }

  async function salvarMov() {
    const tipo = (tiposMov||[]).find(item=>String(item.id_tipo_movimento)===String(formMov.id_tipo_movimento));
    if (!tipo) { show(tr("eventos.selecione_tipo"), "error"); return; }
    if (!formMov.valor || Number(formMov.valor)<=0) { show(tr("eventos.valor_valido"), "error"); return; }
    setSaving(true);
    try {
      await api.post(`movimento_caixa`, {
        id_time: idTime, id_tipo_movimento: tipo.id_tipo_movimento, natureza: tipo.natureza,
        valor: Number(formMov.valor), data_movimento: formMov.data_movimento,
        observacao: formMov.observacao||null, origem:"evento", id_evento: formMov.id_evento,
        registrado_por: emailUsuarioLogado(),
      });
      show(tr("eventos.lancamento_adicionado")); setFormMov(f=>({ ...f, valor:"", observacao:"" })); reloadMovs();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
    finally { setSaving(false); }
  }

  async function removerMov(m) {
    if (!(await confirmar(tr("eventos.remover_lancamento_confirma"), { perigoso:true, textoOk: tr("comum.remover") }))) return;
    try { await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`); show(tr("eventos.removido_ok")); reloadMovs(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  if (loading) return <Spinner/>;
  if (erroEventos || erroMovsEvento) return <ErroLeitura onRetry={() => { reload(); reloadMovs(); }}/>;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      {!readOnly && <div><Btn onClick={abrirNovo}>{tr("eventos.novo_btn")}</Btn></div>}

      {(eventos||[]).length === 0 && !loading && (
        <EstadoVazio icone="🎉" titulo={tr("eventos.vazio_titulo")}
          texto={tr("eventos.vazio_texto")}
          acaoLabel={!readOnly ? tr("eventos.criar_primeiro") : null} onAcao={!readOnly ? abrirNovo : null}/>
      )}

      {/* ── Filtros inteligentes ── */}
      {(eventos||[]).length > 0 && (() => {
        const cnt = {
          todos: (eventos||[]).length,
          financeiro: (eventos||[]).filter(e=>e.eh_financeiro!==false).length,
          presenca: (eventos||[]).filter(e=>e.eh_financeiro===false).length,
          andamento: (eventos||[]).filter(e=>e.status!=="encerrado").length,
          encerrado: (eventos||[]).filter(e=>e.status==="encerrado").length,
        };
        const chip = (ativo, label, onClick, key) => (
          <button key={key} onClick={onClick} style={{ background: ativo?C.gold:C.surf2, color: ativo?"#0B3D2E":C.dim, border:`1px solid ${ativo?C.gold:C.border}`, borderRadius:7, padding:"6px 12px", fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap" }}>{label}</button>
        );
        return (
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            <Input placeholder={tr("eventos.buscar_ph")} value={buscaEv} onChange={e=>setBuscaEv(e.target.value)} aria-label={tr("eventos.buscar_aria")} style={{ maxWidth:320 }} />
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
              <span style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, marginRight:2 }}>{tr("eventos.filtro_tipo")}</span>
              {chip(filtroTipo==="todos", tr("eventos.todos_n", { n: cnt.todos }), ()=>setFiltroTipo("todos"), "t-todos")}
              {chip(filtroTipo==="financeiro", tr("eventos.arrecadacao_n", { n: cnt.financeiro }), ()=>setFiltroTipo("financeiro"), "t-fin")}
              {chip(filtroTipo==="presenca", tr("eventos.presenca_n", { n: cnt.presenca }), ()=>setFiltroTipo("presenca"), "t-pres")}
            </div>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
              <span style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, marginRight:2 }}>{tr("eventos.filtro_situacao")}</span>
              {chip(filtroStatus==="todos", tr("comum.todas"), ()=>setFiltroStatus("todos"), "s-todos")}
              {chip(filtroStatus==="andamento", tr("eventos.em_andamento_n", { n: cnt.andamento }), ()=>setFiltroStatus("andamento"), "s-and")}
              {chip(filtroStatus==="encerrado", tr("eventos.encerrados_n", { n: cnt.encerrado }), ()=>setFiltroStatus("encerrado"), "s-enc")}
            </div>
          </div>
        );
      })()}

      {/* ── Lista filtrada + agrupada ── */}
      {(eventos||[]).length > 0 && (() => {
        const _norm = (s) => _semAcento(String(s||""));
        const filtrados = (eventos||[]).filter(ev => {
          const ehFin = ev.eh_financeiro !== false;
          if (filtroTipo==="financeiro" && !ehFin) return false;
          if (filtroTipo==="presenca" && ehFin) return false;
          const encerrado = ev.status==="encerrado";
          if (filtroStatus==="andamento" && encerrado) return false;
          if (filtroStatus==="encerrado" && !encerrado) return false;
          if (buscaEv.trim() && !_norm(ev.nome).includes(_norm(buscaEv))) return false;
          return true;
        });
        if (filtrados.length === 0) {
          return <div style={{ textAlign:"center", color:C.dim, fontSize:14, padding:"30px 16px", background:C.surface, border:`1px solid ${C.border}`, borderRadius:12 }}>{tr("eventos.nenhum_filtro")}</div>;
        }
        const emAndamento = filtrados.filter(ev => ev.status!=="encerrado");
        const encerrados  = filtrados.filter(ev => ev.status==="encerrado");
        

        const renderEventoCard = (ev) => {
          const ehFin = ev.eh_financeiro !== false; // eventos antigos (sem o campo) = financeiros
          const encerrado = ev.status==="encerrado";
          const resultado = encerrado ? Number(ev.resultado_final||0)
            : ev.modo==="direto" ? Number(ev.resultado_direto||0) : resultadoCalculado(ev.id_evento);
          const meta = Number(ev.meta||0);
          const atingiu = resultado >= meta;
          const pct = meta>0 ? Math.round((resultado/meta)*100) : null;
          const movs = (movsEvento||[]).filter(m=>m.id_evento===ev.id_evento && m.origem==="evento"); // só avulsos
          const conf = confirmadosPorEvento[ev.id_evento] || { vou:0, talvez:0, nao:0 };
          const d = ev.data_evento ? new Date(ev.data_evento+"T12:00:00") : null;

          // badge de tipo/situação
          const badge = encerrado ? { txt:tr("eventos.badge_encerrado"), bg:C.surf2, cor:C.dim, bd:C.border }
                       : ehFin    ? { txt:tr("eventos.badge_arrecadacao"), bg:C.gold+"22", cor:C.gold, bd:C.gold }
                                  : { txt:tr("eventos.badge_presenca"), bg:C.surf2, cor:C.dim, bd:C.border };

          return (
            <Card key={ev.id_evento} style={{ padding:14, display:"flex", gap:13, opacity: encerrado ? 0.72 : 1 }}>
              {/* Tile de data */}
              <div style={{ width:52, flexShrink:0, borderRadius:10, overflow:"hidden", border:`1px solid ${C.border}`, textAlign:"center", alignSelf:"flex-start" }}>
                <div style={{ background:C.gold, color:"#0B3D2E", fontSize:10, fontWeight:800, textTransform:"uppercase", padding:"2px 0", letterSpacing:"0.05em" }}>{d ? nomeMes(idioma, d.getMonth()+1, "short") : "—"}</div>
                <div style={{ background:C.surf2, color:C.cream, fontSize:22, fontWeight:800, padding:"5px 0 6px" }}>{d ? String(d.getDate()).padStart(2,"0") : "—"}</div>
              </div>

              <div style={{ flex:1, minWidth:0 }}>
                {/* Nome + badge */}
                <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                  <span style={{ fontSize:16, fontWeight:800, color:C.cream }}>{ev.nome}</span>
                  <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:badge.bg, color:badge.cor, border:`1px solid ${badge.bd}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{badge.txt}</span>
                </div>
                <div style={{ fontSize:12, color:C.dim, marginTop:3 }}>
                  {ev.temporada?.nome || tr("comum.sem_temporada")}
                  {ehFin && ` · ${tr(ev.modo==="direto" ? "eventos.resultado_direto_curto" : "eventos.detalhado_curto")}`}
                </div>

                {/* Financeiro: barra de progresso da meta */}
                {ehFin && meta>0 && (
                  <div style={{ marginTop:11 }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:5 }}>
                      <span style={{ fontSize:17, fontWeight:800, color:C.cream }}>{fm(resultado)} <span style={{ fontSize:12, fontWeight:600, color:C.dim }}>/ {fm(meta)}</span></span>
                      <span style={{ fontSize:12, fontWeight:800, color: atingiu?C.win:C.gold }}>{pct}%</span>
                    </div>
                    <div style={{ height:9, background:C.surf2, borderRadius:6, overflow:"hidden" }}>
                      <div style={{ height:"100%", width:`${Math.min(Math.max(pct,0),100)}%`, borderRadius:6, background: atingiu ? "linear-gradient(90deg,#4CAF50,#6FCF73)" : "linear-gradient(90deg,#E8A020,#f0b84a)" }}/>
                    </div>
                    <div style={{ fontSize:11, fontWeight:700, marginTop:6, color: atingiu?C.win:C.dim }}>
                      {atingiu ? (resultado>meta ? tr("eventos.meta_superada", { valor: fm(resultado-meta) }) : tr("eventos.meta_atingida")) : tr("eventos.faltam_meta", { valor: fm(meta-resultado) })}
                    </div>
                  </div>
                )}
                {/* Financeiro sem meta definida: mostra só o resultado */}
                {ehFin && meta<=0 && (
                  <div style={{ fontSize:18, fontWeight:800, color: resultado>=0?C.win:C.loss, marginTop:8 }}>{fm(resultado)} <span style={{ fontSize:11, color:C.dim, fontWeight:600 }}>{tr("eventos.sem_meta")}</span></div>
                )}

                {/* Presença: contador de confirmados */}
                {!ehFin && (
                  <div style={{ marginTop:10, fontSize:14, color:C.cream, fontWeight:700, display:"flex", gap:12, flexWrap:"wrap", alignItems:"center" }}>
                    {(conf.vou+conf.talvez+conf.nao) === 0
                      ? <span style={{ color:C.dim, fontWeight:400, fontSize:13 }}>{tr("eventos.sem_confirmacoes")}</span>
                      : <>
                          <span>✅ <b style={{ color:C.win }}>{conf.vou}</b> {tr("eventos.confirmados_n")}</span>
                          {conf.talvez>0 && <span style={{ color:C.dim, fontWeight:400, fontSize:13 }}>🤔 {conf.talvez} {tr("eventos.talvez_n")}</span>}
                          {conf.nao>0 && <span style={{ color:C.dim, fontWeight:400, fontSize:13 }}>❌ {conf.nao} {tr("eventos.nao_n")}</span>}
                        </>}
                  </div>
                )}

                {/* Movimentos do evento (modo detalhado) — só financeiro */}
                {ehFin && ev.modo==="detalhado" && movs.length>0 && (
                  <div style={{ marginTop:12, background:C.surf2, borderRadius:8, padding:"10px 14px" }}>
                    {movs.map(m => (
                      <div key={m.id_movimento} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"4px 0", fontSize:12 }}>
                        <span style={{ color:C.dim }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao)}{m.observacao?` — ${m.observacao}`:""}</span>
                        <span style={{ display:"flex", gap:10, alignItems:"center" }}>
                          <span style={{ color: m.natureza==="receita"?C.win:C.loss, fontWeight:700 }}>{m.natureza==="receita"?"+":"−"} {fm(m.valor)}</span>
                          {!readOnly && !encerrado && <button onClick={()=>removerMov(m)} aria-label={tr("eventos.remover_lancamento_aria")} title={tr("eventos.remover_lancamento_aria")} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:14 }}>✕</button>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Ações */}
                {!readOnly && (
                  <div style={{ display:"flex", gap:8, marginTop:13, flexWrap:"wrap", alignItems:"center" }}>
                    {ehFin && !encerrado && ev.modo==="detalhado" && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px" }} onClick={()=>abrirLancar(ev)}>{tr("eventos.lancar_btn")}</Btn>}
                    {ehFin && !encerrado && ev.controla_venda && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px" }} onClick={()=>setVendedoresDe(ev)}>{tr("eventos.vendedores_btn")}</Btn>}
                    {ehFin && encerrado && ev.controla_venda && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px" }} onClick={()=>setRelatorioDe(ev)}>{tr("eventos.relatorio_btn")}</Btn>}
                    {!ehFin && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px" }} onClick={()=>setLinkEvento(ev)}>{tr("eventos.link_confirmacao_btn")}</Btn>}
                    <span style={{ marginLeft:"auto" }}>
                      <MenuAcoes acoes={[
                        !encerrado && { label:tr("eventos.editar_evento"), onClick:()=>abrirEditar(ev) },
                        ehFin && { label:tr("eventos.link_confirmacao_btn"), onClick:()=>setLinkEvento(ev) },
                        ehFin && !encerrado && ev.controla_venda && { label:tr("eventos.relatorio_vendas_menu"), onClick:()=>setRelatorioDe(ev) },
                        ehFin && !encerrado && { label:tr("eventos.encerrar_evento"), onClick:()=>encerrar(ev) },
                        ehFin && encerrado && { label:tr("eventos.reabrir_evento"), onClick:()=>reabrir(ev) },
                        (!movs.length && !(movsEvento||[]).some(m=>m.id_evento===ev.id_evento)) && { label:tr("eventos.excluir_evento_menu"), perigoso:true, onClick:()=>excluir(ev) },
                      ]}/>
                    </span>
                  </div>
                )}
              </div>
            </Card>
          );
        };

        return (
          <>
            {emAndamento.length > 0 && (
              <div>
                <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{tr("eventos.em_andamento", { n: emAndamento.length })}</div>
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>{emAndamento.map(renderEventoCard)}</div>
              </div>
            )}
            {encerrados.length > 0 && (
              <div>
                <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{tr("eventos.encerrados", { n: encerrados.length })}</div>
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>{encerrados.map(renderEventoCard)}</div>
              </div>
            )}
          </>
        );
      })()}

      {/* Modal criar/editar evento */}
      {modal && (
        <Modal title={modal==="novo"?tr("eventos.modal_novo"):tr("eventos.modal_editar")} onClose={()=>setModal(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={tr("eventos.nome_evento")} value={form.nome||""} onChange={e=>set("nome",e.target.value)} placeholder={tr("eventos.nome_evento_ph")}/>
            <Input label={tr("comum.data")} type="date" value={form.data_evento||""} onChange={e=>set("data_evento",e.target.value)}/>
            <Input label={tr("eventos.link_local_opcional")} placeholder="https://maps.google.com/..." value={form.link_local||""} onChange={e=>set("link_local",e.target.value)}/>
            <Select label={tr("comum.temporada")} value={form.id_temporada} onChange={e=>set("id_temporada",e.target.value)}>
              <option value="">{tr("eventos.sem_vinculo")}</option>
              {(temporadas||[]).map(temp=><option key={temp.id_temporada} value={temp.id_temporada}>{temp.nome}</option>)}
            </Select>

            {/* tipo do evento: financeiro (arrecadação) ou só presença */}
            <label style={{ display:"flex", alignItems:"flex-start", gap:10, padding:"12px 14px", background:C.surf2, border:`1px solid ${form.eh_financeiro!==false?C.gold+"55":C.border}`, borderRadius:8, cursor:"pointer" }}>
              <input type="checkbox" checked={form.eh_financeiro!==false} onChange={e=>set("eh_financeiro", e.target.checked)} style={{ width:18, height:18, marginTop:1, cursor:"pointer", flexShrink:0 }}/>
              <div>
                <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>{tr("eventos.controla_dinheiro")}</div>
                <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>{tr("eventos.controla_dinheiro_desc")}</div>
              </div>
            </label>

            {form.eh_financeiro!==false && (<>
              <Input label={tr("eventos.meta_rs")} type="number" min="0" step="0.01" value={form.meta||""} onChange={e=>set("meta",e.target.value)}/>
              <Select label={tr("eventos.modo_apuracao")} value={form.modo} onChange={e=>set("modo",e.target.value)}>
                <option value="detalhado">{tr("eventos.modo_detalhado")}</option>
                <option value="direto">{tr("eventos.modo_direto")}</option>
              </Select>
              {form.modo==="direto" && (
                <Input label={tr("eventos.resultado_final_rs")} type="number" step="0.01" value={form.resultado_direto||""} onChange={e=>set("resultado_direto",e.target.value)}/>
              )}

              {/* controle de venda por quantidade (rifa/cartões) */}
              <label style={{ display:"flex", alignItems:"flex-start", gap:10, padding:"12px 14px", background:C.surf2, border:`1px solid ${form.controla_venda?C.gold+"55":C.border}`, borderRadius:8, cursor:"pointer" }}>
                <input type="checkbox" checked={!!form.controla_venda} onChange={e=>set("controla_venda", e.target.checked)} style={{ width:18, height:18, marginTop:1, cursor:"pointer", flexShrink:0 }}/>
                <div>
                  <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>{tr("eventos.controlar_venda")}</div>
                  <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>{tr("eventos.controlar_venda_desc")}</div>
                </div>
              </label>
              {form.controla_venda && (
                <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                  <Input label={tr("eventos.valor_unidade_rs")} type="number" min="0" step="0.01" value={form.valor_unitario||""} onChange={e=>set("valor_unitario",e.target.value)} placeholder={tr("eventos.valor_unidade_ph")}/>
                  <Input label={tr("eventos.meta_padrao_unidades")} type="number" min="0" step="1" value={form.meta_padrao||""} onChange={e=>set("meta_padrao",e.target.value)} placeholder={tr("eventos.meta_padrao_ph")}/>
                </div>
              )}
            </>)}
            <Input label={tr("comum.observacoes")} value={form.observacoes||""} onChange={e=>set("observacoes",e.target.value)}/>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" onClick={()=>setModal(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving||readOnly}>{saving?tr("comum.salvando"):tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal lançar movimento no evento */}
      {linkEvento && (
        <Modal title={tr("eventos.confirmacao_presenca_titulo", { nome: linkEvento.nome })} onClose={()=>setLinkEvento(null)}>
          <LinkConfirmacao tipo="evento" idRef={linkEvento.id_evento} idTime={idTime} dataRef={linkEvento.data_evento} show={show} />
          <div style={{ marginTop:14, display:"flex", justifyContent:"flex-end" }}>
            <CompartilharPresenca tipo="evento" idRef={linkEvento.id_evento} idTime={idTime} titulo={linkEvento.nome} data={linkEvento.data_evento} linkLocal={linkEvento.link_local} time={_timeEvento?.[0]} show={show} />
          </div>
        </Modal>
      )}
      {processando && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.6)", zIndex:9999, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:16 }}>
          <div style={{ width:48, height:48, border:`4px solid ${C.surf2}`, borderTopColor:C.gold, borderRadius:"50%", animation:"ndcspin 0.8s linear infinite" }}/>
          <div style={{ color:C.cream, fontSize:15, fontWeight:700, textAlign:"center", maxWidth:300, padding:"0 20px" }}>{processando}</div>
          <div style={{ color:C.dim, fontSize:12 }}>{tr("fin.aguardando")}</div>
          <style>{`@keyframes ndcspin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}
      {vendedoresDe && (
        <GestaoVendedores evento={vendedoresDe} idTime={idTime} show={show} readOnly={readOnly} onClose={()=>setVendedoresDe(null)} />
      )}
      {relatorioDe && (
        <RelatorioVendas evento={relatorioDe} idTime={idTime} onClose={()=>setRelatorioDe(null)} />
      )}
      {detalhe && (
        <Modal title={tr("eventos.lancar_em_titulo", { nome: detalhe.nome })} onClose={()=>setDetalhe(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Select label={tr("eventos.tipo_receita_despesa")} value={formMov.id_tipo_movimento} onChange={e=>setM("id_tipo_movimento",e.target.value)}>
              <option value="">{tr("comum.selecione")}</option>
              <optgroup label={tr("comum.receitas")}>
                {(tiposMov||[]).filter(item=>item.natureza==="receita").map(item=><option key={item.id_tipo_movimento} value={item.id_tipo_movimento}>{nomeTipoMovExibicao(tr, item.descricao)}</option>)}
              </optgroup>
              <optgroup label={tr("comum.despesas")}>
                {(tiposMov||[]).filter(item=>item.natureza==="despesa").map(item=><option key={item.id_tipo_movimento} value={item.id_tipo_movimento}>{nomeTipoMovExibicao(tr, item.descricao)}</option>)}
              </optgroup>
            </Select>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("comum.valor_rs")} type="number" min="0" step="0.01" value={formMov.valor||""} onChange={e=>setM("valor",e.target.value)}/>
              <Input label={tr("comum.data")} type="date" value={formMov.data_movimento||""} onChange={e=>setM("data_movimento",e.target.value)}/>
            </div>
            <Input label={tr("comum.observacao")} value={formMov.observacao||""} onChange={e=>setM("observacao",e.target.value)}/>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" onClick={()=>setDetalhe(null)}>{tr("comum.fechar")}</Btn>
              <Btn onClick={salvarMov} disabled={saving}>{saving?tr("comum.salvando"):tr("comum.adicionar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}


export default function AdminAppCompleto() {
  return (
    <IdiomaProvider>
      <AdminAppConteudo/>
    </IdiomaProvider>
  );
}

function AdminAppConteudo() {
  const { t } = useIdioma();
  const [session, setSession]       = useState(SESSION_TOKEN ? {access_token: SESSION_TOKEN} : null);
  const [sessaoExpirou, setSessaoExpirou] = useState(false);
  const [idTime, setIdTime]         = useState(() => {
    // recupera o time escolhido na sessão (sobrevive ao refresh da página)
    try { const v = sessionStorage.getItem("ndc_id_time"); return v ? Number(v) : null; } catch(e) { return null; }
  });
  useEffect(() => { setIdTimeAtivoGlobal(idTime); }, [idTime]);
  const [meusTimes, setMeusTimes]   = useState([]); // vínculos do admin (pode ter vários times)
  // persiste o time escolhido para sobreviver ao refresh (multi-time)
  useEffect(() => {
    try {
      if (idTime) sessionStorage.setItem("ndc_id_time", String(idTime));
      else sessionStorage.removeItem("ndc_id_time");
    } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  }, [idTime]);
  const [timeInativo, setTimeInativo] = useState(false);
  const [deveTrocarSenha, setDeveTrocarSenha] = useState(null); // null = ainda conferindo o vínculo
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [menu, setMenu] = useState("inicio");
  const [menuAberto, setMenuAberto] = useState(false); // gaveta do menu no mobile
  // tour de boas-vindas: mostra uma vez por navegador
  const [mostrarTour, setMostrarTour] = useState(false);
  useEffect(() => {
    try {
      if (idTime && !localStorage.getItem("ndc_tour_visto")) setMostrarTour(true);
    } catch(e) { /* localStorage indisponível: simplesmente não mostra */ }
  }, [idTime]);
  function fecharTour() {
    setMostrarTour(false);
    try { localStorage.setItem("ndc_tour_visto", "1"); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  }

  useEffect(() => {
    const handler = () => { setSessaoExpirou(true); setSession(null); setDeveTrocarSenha(false); };
    window.addEventListener("ndc-sessao-expirada", handler);
    return () => window.removeEventListener("ndc-sessao-expirada", handler);
  }, []);

  const [partida, setPartida]   = useState(null);
  const [novaPartida, setNovaPartida] = useState(false);
  const { toast, show, close }  = useToast();

  // Verificar manutenção do sistema
  const { data: todosTimesSuper } = useQuery(() =>
    isSuperadmin ? api.get(`time?select=id_time,nome,observacao_super&order=nome.asc`) : Promise.resolve([]),
    [isSuperadmin]
  );
  const { data: manutCfg, loading: loadManut } = useQuery(() =>
    api.get(`config_sistema?chave=eq.sistema_manutencao&select=valor&limit=1`)
  );
  const emManutencao = ["true","1"].includes(String(manutCfg?.[0]?.valor ?? "").trim().toLowerCase());

  // Após refresh, o session é reconstruído só com o token (sem user.id).
  // Busca o usuário pelo token e completa o session, para o seletor de times reaparecer.
  useEffect(() => {
    if (session && !session.user?.id) {
      buscarUsuarioAtual().then(u => {
        if (u?.id) setSession(s => ({ ...(s||{}), user: u }));
        else setDeveTrocarSenha(false);
      });
    }
  }, [session]);

  // Buscar time do usuário logado
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return; // espera o id do usuário estar disponível (evita query com user_id vazio = erro 400)
    api.get(`usuario_time?user_id=eq.${uid}&select=*,time(*)`)
      .then(data => {
        if (data?.length) {
          setDeveTrocarSenha(data.some(ut => ut.deve_trocar_senha === true));
          // Superadmin: vê tudo (tem vínculo com role superadmin)
          const sa = data.find(ut => ut.role === 'superadmin');
          if (sa) {
            setIsSuperadmin(true);
            // Mantém o time que o super estava observando se a página foi atualizada.
            // Sem time salvo, começa vendo tudo (null).
            let timeSalvo = null;
            try { const v = sessionStorage.getItem("ndc_id_time"); timeSalvo = v ? Number(v) : null; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
            setIdTime(timeSalvo || null);
            return;
          }
          // Admin comum: pode ter vínculo com VÁRIOS times.
          // Considera só os times ativos.
          const ativos = data.filter(ut => ut.time?.status !== 'Inativo');
          if (ativos.length === 0) {
            // todos os times do usuário estão inativos
            setTimeInativo(true);
            return;
          }
          setMeusTimes(ativos);
          if (ativos.length === 1) {
            // só um time: entra direto nele
            setIdTime(ativos[0].id_time);
          } else if (ativos.length > 1) {
            // vários times: se havia um escolhido (restaurado da sessão) e ele
            // ainda é um time válido do usuário, mantém; senão, deixa escolher.
            setIdTime(prev => {
              if (prev && ativos.some(ut => ut.id_time === prev)) return prev;
              return null;
            });
          }
        } else {
          setDeveTrocarSenha(false);
        }
      }).catch(() => setDeveTrocarSenha(false));
  }, [session]);

  const { data: times, reload: reloadTimes, error: _errTimes }      = useQuery(() => 
    idTime ? api.get(`time?id_time=eq.${idTime}&select=*&limit=1`) : Promise.resolve([]),
    [session, idTime]
  );

  // Flag de turma fechada — query simples na tipo_time (sem embedding, evita
  // ambiguidade de FK). Fica aqui junto dos demais hooks, ANTES de returns condicionais.
  const _idTipoTime = times?.[0]?.id_tipo_time;
  const { data: _tipoDoTime, error: _errTipoDoTime } = useQuery(() =>
    _idTipoTime ? api.get(`tipo_time?id_tipo_time=eq.${_idTipoTime}&select=eh_turma_fechada&limit=1`) : Promise.resolve([]),
    [_idTipoTime]
  );

  const { data: permissoesRaw } = useQuery(() =>
    session?.user?.id && idTime
      ? api.get(`usuario_permissao?user_id=eq.${session.user.id}&id_time=eq.${idTime}&select=*`)
      : Promise.resolve([]),
    [session, idTime]
  );

  const perms = React.useMemo(() => {
    const mapa = {};
    const linhas = permissoesRaw || [];
    // Quem é o dono/criador? Não há role "dono" no vínculo (todos são "admin"):
    // o criador é quem recebeu TODOS os módulos liberados (ver+editar) na criação
    // do time — no autocadastro (Edge Function) ou na aprovação pelo Super.
    // Times criados antes de um módulo existir (ex.: premiacao/times_internos)
    // têm linhas parciais: faltam os módulos novos. Tratar "módulo sem linha =
    // sem acesso" para esse usuário trancava o próprio criador fora da
    // Premiação/Times Internos (P0-5 da bateria v1.42). Regra:
    //  - superadmin, nenhuma linha, ou TODAS as linhas ver+editar = dono:
    //    acesso total, inclusive a módulos sem linha (novos).
    //  - qualquer linha restrita = admin convidado: valem as linhas, e módulo
    //    sem linha = sem acesso (fail-closed, P0-8).
    //  - permissões ainda carregando (null): nada liberado até saber quem é.
    const ehDono = isSuperadmin || linhas.length === 0 || linhas.every(p => p.pode_ver && p.pode_editar);
    ["inicio","app","partidas","jogadores","adversarios","campos","posicoes","temporadas","time","mensalidades","caixa","eventos","tiposmov","premiacao","times_internos"]
      .forEach(m => {
        if (permissoesRaw === null) { mapa[m] = { ver: false, editar: false }; return; }
        if (ehDono) { mapa[m] = { ver: true, editar: true }; return; }
        const p = linhas.find(x => x.modulo === m);
        mapa[m] = p ? { ver: !!p.pode_ver, editar: !!p.pode_editar } : { ver: false, editar: false };
      });
    return mapa;
  }, [permissoesRaw, isSuperadmin]);

  function canVer(modulo)  { return perms[modulo]?.ver    !== false; }
  function canEdit(modulo) { return perms[modulo]?.editar !== false; }

  // Redirecionar para o primeiro menu permitido após carregar permissões
  useEffect(() => {
    if (!permissoesRaw) return;
    if (!canVer(menu)) {
      const primeiro = MENU_BASE.find(m => canVer(m.id));
      if (primeiro) setMenu(primeiro.id);
    }
  }, [permissoesRaw]);

  const { data: temporadas, reload: reloadTemporadas, error: _errTemporadas } = useQuery(() => idTime ? api.get(`temporada?id_time=eq.${idTime}&select=*&order=data_inicio.desc`) : Promise.resolve([]), [session, idTime]);
  // Dados para onboarding
  const { data: _cidades }    = useQuery(() => api.get(`cidade?select=id_cidade&limit=1`), [session]);
  const { data: _campos, reload: _reloadCampos, error: _errCampos }     = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo&limit=1`) : Promise.resolve([]), [session, idTime]);
  const { data: _posicoes }   = useQuery(() => api.get(`posicao?select=id_posicao&limit=1`), [session]);
  const { data: _adversarios, reload: _reloadAdversarios, error: _errAdversarios } = useQuery(() => idTime ? api.get(`adversario?id_time=eq.${idTime}&select=id_adversario&limit=1`) : Promise.resolve([]), [session, idTime]);
  const { data: _jogadores, reload: _reloadJogadores, error: _errJogadores }  = useQuery(() => idTime ? api.get(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&select=id_jogador,data_fim&limit=500`) : Promise.resolve([]), [session, idTime]);
  const _idsTemp = (temporadas||[]).map(t=>t.id_temporada).join(",");
  // Dados ricos (com limite defensivo): alimentam tanto o checklist quanto a Home operacional
  const { data: _partidas, reload: _reloadPartidas, error: _errPartidas }   = useQuery(() => _idsTemp ? api.get(`partida?id_temporada=in.(${_idsTemp})&select=id_partida,data,cancelada,gols_marcados,gols_sofridos,id_adversario,adversario(nome)&order=data.asc&limit=500`) : Promise.resolve([]), [_idsTemp]);
  const { data: _timesInternos, reload: _reloadTimesInternos, error: _errTimesInternos } = useQuery(() => idTime ? api.get(`time_interno?id_time=eq.${idTime}&select=id_time_interno&limit=50`) : Promise.resolve([]), [session, idTime]);
  const { data: _encontros, reload: _reloadEncontros, error: _errEncontros }  = useQuery(() => _idsTemp ? api.get(`encontro?id_temporada=in.(${_idsTemp})&select=id_encontro,data,status&order=data.asc&limit=500`) : Promise.resolve([]), [_idsTemp]);
  // Ao voltar para o Início, refaz a busca de partidas/encontros — assim o que foi
  // cadastrado durante a sessão aparece na agenda sem precisar relogar.
  useEffect(() => {
    if (menu === "inicio" || menu === "partidas" || menu === "premiacao" || menu === "app") {
      reloadTemporadas && reloadTemporadas();
      _reloadCampos && _reloadCampos(); _reloadAdversarios && _reloadAdversarios();
      _reloadJogadores && _reloadJogadores(); _reloadTimesInternos && _reloadTimesInternos();
      _reloadPartidas && _reloadPartidas(); _reloadEncontros && _reloadEncontros();
    }
  }, [menu]);
  const [temporadaSel, setTemporadaSel] = useState(null);
  // Escolha manual vale só para o time em que foi feita. Sem escolha manual,
  // Partidas/Encontros abrem SEMPRE na temporada ATUAL: reavalia a cada lista
  // nova (temporada criada/editada, reload ao trocar de menu, troca de time).
  // Antes, uma seleção antiga ainda "válida" (ex.: 2025) ficava para sempre,
  // mesmo depois de existir a temporada atual (2026).
  const [temporadaManual, setTemporadaManual] = useState(null); // {idTime,idTemporada}
  function selecionarTemporada(t) {
    setTemporadaManual(t ? { idTime, idTemporada: t.id_temporada } : null);
    setTemporadaSel(t);
  }
  useEffect(() => {
    const lista = temporadas || [];
    if (lista.length === 0) { if (temporadaSel) setTemporadaSel(null); return; }
    const escolhida = temporadaManual && temporadaManual.idTime === idTime
      ? lista.find(t => t.id_temporada === temporadaManual.idTemporada) : null;
    setTemporadaSel(escolhida || temporadaPadrao(lista));
    // eslint-disable-next-line
  }, [temporadas, temporadaManual, idTime]);

  if (loadManut) return <div style={{minHeight:"100vh",background:C.bg,color:C.cream,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif"}}>{t("shell.carregando")}</div>;

  // Sistema em manutenção — bloqueia tudo, exceto superadmin já logado
  if (emManutencao && !isSuperadmin) {
    return (
      <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
        <div style={{ textAlign:"center", maxWidth:420 }}>
          <div style={{ fontSize:64, marginBottom:20 }}>🔧</div>
          <div style={{ fontSize:26, fontWeight:800, color:C.cream, marginBottom:14, textTransform:"uppercase", letterSpacing:"0.06em" }}>
            {t("manut.titulo")}
          </div>
          <div style={{ fontSize:15, color:C.dim, lineHeight:1.7 }}>
            {t("manut.texto")}
          </div>
          <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginTop:24 }}>
            nerddocampo.com.br
          </div>
        </div>
      </div>
    );
  }

  if (!session) return <Login onLogin={(r) => { setSessaoExpirou(false); setDeveTrocarSenha(null); setSession(r); }} aviso={sessaoExpirou ? t("shell.sessao_expirou") : ""} />;

  if (deveTrocarSenha === null) return <div style={{minHeight:"100vh",background:C.bg,color:C.cream,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif"}}>{t("shell.carregando")}</div>;

  if (deveTrocarSenha) return (
    <TrocarSenhaProvisoria
      onDone={() => setDeveTrocarSenha(false)}
      onSair={() => { SESSION_TOKEN = null; REFRESH_TOKEN = null; sessionStorage.removeItem("ndc_token"); sessionStorage.removeItem("ndc_refresh"); setDeveTrocarSenha(false); setSession(null); }}
    />
  );

  // Bloqueio de time inativo
  if (timeInativo) {
    return (
      <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
        <div style={{ background:C.surface, borderRadius:16, padding:40, maxWidth:420, textAlign:"center", border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:56, marginBottom:16 }}>🔒</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:12, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("shell.acesso_suspenso")}</div>
          <div style={{ fontSize:14, color:C.dim, lineHeight:1.7, marginBottom:24 }}>
            {t("shell.acesso_inativo_antes")}<b style={{ color:C.loss }}>{t("shell.inativo")}</b>{t("shell.acesso_inativo_depois")}
          </div>
          <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>
            nerddocampo10@gmail.com
          </div>
          <div style={{ fontSize:13, color:C.win, fontWeight:700, marginBottom:24 }}>
            📱 WhatsApp: <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, textDecoration:"none" }}>(51) 99441-8950</a>
          </div>
          <button onClick={() => { SESSION_TOKEN=null; REFRESH_TOKEN=null; sessionStorage.removeItem("ndc_token"); sessionStorage.removeItem("ndc_refresh"); setSession(null); setTimeInativo(false); }}
            style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase" }}>
            {t("menu.sair")}
          </button>
        </div>
      </div>
    );
  }

  const time = times?.[0];
  const ehTurmaFechada = !!_tipoDoTime?.[0]?.eh_turma_fechada;

  function navMenu(id) { setMenu(id); setPartida(null); setNovaPartida(false); setMenuAberto(false); try { window.scrollTo({ top: 0 }); } catch (e) { /* sem janela: ignora */ } }
  // Menu base + item de Times Internos (só para turma fechada). Aditivo: times tradicionais não veem.
  const MENU_COM_TURMA = ehTurmaFechada
    ? (() => {
        // Turma fechada: remove Adversários (não há adversário externo),
        // renomeia Partidas→Encontros e adiciona Times Internos.
        const base = MENU_BASE
          .filter(m => m.id !== "adversarios")
          .map(m => m.id === "partidas" ? { ...m, label:t("menu.encontros"), icon:"📅" } : m);
        const idx = base.findIndex(m => m.id === "jogadores");
        const item = { id:"times_internos", label:t("menu.times_internos"), icon:"🆚", grupo:"Cadastros", hint:t("menu.hint.times_internos") };
        if (idx >= 0) base.splice(idx + 1, 0, item); else base.push(item);
        return base;
      })()
    : MENU_BASE;
  // o Relatório Financeiro herda a permissão do Caixa (mesma fonte e sensibilidade de dados)
  const permDoModulo = (id) => id === "relatorio" ? "caixa" : id;
  const MENU = MENU_COM_TURMA.filter(m => canVer(permDoModulo(m.id)));

  const secTitle = (label) => (
    <div style={{ fontSize:18, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:20, display:"flex", alignItems:"center", gap:10 }}>
      <div style={{ width:4, height:24, background:C.gold, borderRadius:2 }}/>
      {label}
    </div>
  );

  return (
    <div style={{ minHeight:"100vh", background:C.bg, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif", color:C.cream, display:"flex", flexDirection:"column", overflowX:"clip", maxWidth:"100vw" }}>
      <style>{`
        /* Nada rola a página inteira de lado. 'clip' (não 'hidden') impede a rolagem lateral
           SEM criar container de rolagem — assim o header 'sticky' continua fixo no topo. */
        html, body { overflow-x:clip; max-width:100vw; }
        /* ── Foco visível para navegação por teclado (WCAG 2.4.7) — não aparece no toque/clique ── */
        :focus-visible{outline:2px solid ${C.gold} !important;outline-offset:2px;border-radius:8px;}
        /* ── Navegação mobile: retrato (largura) OU paisagem de celular (altura baixa) ── */
        @media (max-width:768px), (max-height:600px) and (orientation:landscape){
          .admin-header{padding:0 12px !important; gap:8px !important;}
          .header-time-nome{display:none !important;}
          /* Header enxuto no mobile: título, versão, badges e link do site saem */
          .header-versao{display:none !important;}
          .header-link-publico{display:none !important;}
          .header-titulo{display:none !important;}
          .header-badge{display:none !important;}
          .header-sair-desktop{display:none !important;}
          .header-idioma-desktop{display:none !important;}
          /* Seletor de time (super/meus times) não pode empurrar nada pra fora */
          .header-time-select{max-width:150px !important;}
          /* Colunas secundárias de tabelas densas somem em telas pequenas */
          .col-ocultar-mobile{display:none !important;}
          .footer-tip-desktop{display:none !important;}
          .admin-layout{flex-direction:column !important;}
          /* Botão ☰, cabeçalho e rodapé da gaveta */
          .menu-toggle{display:flex !important; align-items:center; justify-content:center;}
          .menu-gaveta-head{display:flex !important;}
          .menu-gaveta-footer{display:block !important;}
          /* GAVETA: coluna estreita que desliza da esquerda. Tudo empilhado, largura travada. */
          .admin-sidebar{
            position:fixed !important; left:0 !important; top:0 !important;
            height:100dvh !important; max-height:none !important; width:82vw !important; max-width:300px !important;
            display:block !important; padding:14px 0 !important;
            transform:translateX(-100%); transition:transform .25s ease; z-index:200;
            border-right:1px solid ${C.border}; overflow-y:auto !important; overflow-x:hidden !important;
            box-shadow:4px 0 24px #0009;
          }
          .admin-sidebar.aberta{transform:translateX(0);}
          .admin-sidebar .menu-grupo{display:block !important; width:100% !important;}
          .admin-sidebar .menu-grupo-titulo{display:block !important;}
          .admin-sidebar button{width:100% !important; white-space:normal !important; flex-shrink:0;}
          .admin-main{padding:16px 12px 96px !important;}
          .admin-main table{max-width:100%;}
          input, select, textarea{max-width:100% !important; box-sizing:border-box !important;}
          /* ── v1.47 mobile opção A: alvos de toque ≥44px e respiro ── */
          .admin-main button, .admin-sidebar button{min-height:44px;}
          .admin-main input:not([type=checkbox]):not([type=radio]), .admin-main select, .admin-main textarea{min-height:44px;}
          .menu-toggle{min-width:44px; min-height:44px;}
          .header-time-select{min-height:44px; font-size:13px !important;}
          .header-time-unico{display:block !important; max-width:38vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
          /* Rodapé não-fixo no mobile (barra inferior ocupa o lugar) */
          .admin-footer{position:static !important; padding-bottom:88px !important;}
          /* ── Tabelas → cards empilhados (opção A). Mesma tabela/handlers;
                só a apresentação muda. Rótulo da coluna vem de data-label. ── */
          .tabela-cards{display:block; width:100%;}
          .tabela-cards thead{display:none;}
          .tabela-cards tbody{display:block; padding:10px;}
          .tabela-cards tr{display:block; background:${C.surface} !important; border:1px solid ${C.border};
            border-radius:12px; padding:10px 14px; margin-bottom:10px;}
          .tabela-cards tr:last-child{margin-bottom:0;}
          .tabela-cards td{display:flex !important; align-items:center; justify-content:space-between;
            gap:12px; padding:6px 0 !important; border:none !important; text-align:right;
            white-space:normal !important; max-width:none !important;}
          .tabela-cards td::before{content:attr(data-label); font-size:10px; color:${C.dim};
            text-transform:uppercase; letter-spacing:0.06em; font-weight:700; text-align:left; flex-shrink:0;}
          .tabela-cards td:not([data-label])::before, .tabela-cards td[data-label=""]::before{content:none;}
          .tabela-cards td.td-titulo{font-size:16px; justify-content:flex-start;}
          .tabela-cards td.td-titulo::before{content:none;}
          .tabela-cards td.td-acoes{justify-content:flex-start; gap:8px; padding-top:10px !important; flex-wrap:wrap;}
          .tabela-cards caption{display:block;}
          .tabela-cards td{overflow-wrap:anywhere;}
          .admin-main input[type=checkbox], .admin-main input[type=radio]{width:22px; height:22px; flex-shrink:0;}
          .admin-main img{max-width:100%;}
          .tabela-cards td.td-acoes::before{content:none;}
          .tabela-cards td.td-acoes button{flex:1; min-height:48px;}
          .tabela-cards td.td-vazio{justify-content:center; text-align:center;}
          .tabela-cards td.col-ocultar-mobile{display:none !important;}
          .tabela-cards td input[type=number]{width:72px !important; text-align:center;}
          /* ── Barra inferior de navegação (só mobile) ── */
          .barra-inferior{display:flex !important;}
        }
        .barra-inferior{display:none; position:fixed; left:0; right:0; bottom:0; z-index:120;
          background:#091F15; border-top:1px solid ${C.border}; padding:6px 4px calc(6px + env(safe-area-inset-bottom));
          box-shadow:0 -4px 20px #00000066;}
        .barra-inferior button{flex:1; min-height:52px; background:none; border:none; cursor:pointer;
          display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px;
          font-family:inherit; font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:${C.dim};}
        .barra-inferior button.ativo{color:${C.gold};}
        /* ── Empilhamento de campos: só telas realmente estreitas (retrato/celular pequeno) ── */
        @media(max-width:560px){
          .form-grid-2, .form-grid-3, .form-grid-auto{grid-template-columns:1fr !important;}
          .campo-flex{min-width:100% !important; flex:1 1 100% !important;}
          .presenca-acoes{flex-direction:column !important; align-items:stretch !important;}
          .presenca-acoes > *{width:100% !important; min-width:0 !important;}
        }
        /* Grids reutilizáveis (desktop) */
        .form-grid-2{display:grid; grid-template-columns:1fr 1fr; gap:12px;}
        /* Campos do encontro: grid que se adapta — nunca estoura nem sobrepõe.
           auto-fit + minmax garante colunas que encolhem até caber. */
        .campos-encontro{display:flex; flex-direction:column; gap:14px; max-width:420px;}
        .campos-encontro > *{width:100%;}
        .form-grid-3{display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;}
        .form-grid-auto{display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px;}
      `}</style>
      <AvisoErroLeitura/>
      <Toast {...(toast||{msg:null})} onClose={close} />

      {/* Header */}
      <header className="admin-header" style={{ background:"#091F15", borderBottom:`3px solid ${C.gold}`, padding:"0 24px", display:"flex", alignItems:"center", gap:16, height:64, position:"sticky", top:0, zIndex:100, boxShadow:"0 4px 20px #00000066" }}>
        <button className="menu-toggle" aria-label={t("header.abrir_menu")} aria-expanded={menuAberto} onClick={() => setMenuAberto(true)}
          style={{ display:"none", background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontSize:20, lineHeight:1, padding:"5px 11px", cursor:"pointer", flexShrink:0 }}>☰</button>
        <img src="/logo.webp" alt="Nerd do Campo" style={{ width:36, height:36, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
        <div className="header-titulo" style={{ fontSize:18, fontWeight:800, letterSpacing:"0.06em", textTransform:"uppercase", color:C.cream }}>Nerd do Campo</div>
        <div className="header-badge" style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", background:C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:6, padding:"2px 8px" }}>Admin</div>
        {process.env.REACT_APP_ENV === "development" && (
          <div className="header-badge" style={{ fontSize:10, color:"#ff6b6b", textTransform:"uppercase", letterSpacing:"0.1em", background:"#ff6b6b22", border:"1px solid #ff6b6b44", borderRadius:6, padding:"2px 8px", fontWeight:700 }}>
            🧪 DEV
          </div>
        )}
        <div className="header-versao" style={{ fontSize:10, color:C.dim, letterSpacing:"0.05em" }}>
          v{APP_VERSION}
        </div>
        {emailUsuarioLogado()===DEMO_EMAIL && (
          <div className="header-badge" title={t("header.demonstracao_titulo")} style={{ fontSize:10, color:"#0B3D2E", textTransform:"uppercase", letterSpacing:"0.05em", background:C.gold, borderRadius:6, padding:"2px 8px", fontWeight:800 }}>{t("header.demonstracao")}</div>
        )}
        <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:12 }}>
          {isSuperadmin && (
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <span className="header-badge" style={{ fontSize:11, color:C.gold, fontWeight:700, textTransform:"uppercase" }}>👑 Super</span>
              <select className="header-time-select" value={idTime||""} onChange={e => { const v=e.target.value; setIdTime(v?Number(v):null); setTemporadaSel(null); setTemporadaManual(null); setMenu("inicio"); setPartida(null); setNovaPartida(false); }}
                style={{ background:C.surf2, color: idTime?C.cream:C.gold, border:`1px solid ${idTime?C.border:C.gold}`, borderRadius:8, padding:"6px 10px", fontFamily:"inherit", fontSize:12, fontWeight:700 }}>
                <option value="">{t("header.selecione_time")}</option>
                {(todosTimesSuper||[]).map(tm=>{
                  const obs = (tm.observacao_super||"").trim();
                  const obsCurta = obs.length > 45 ? obs.slice(0,45)+"…" : obs;
                  return <option key={tm.id_time} value={tm.id_time}>{tm.nome}{obsCurta ? ` — ${obsCurta}` : ""}</option>;
                })}
              </select>
            </div>
          )}
          {!isSuperadmin && meusTimes.length > 1 && (
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <span className="header-badge" style={{ fontSize:11, color:C.gold, fontWeight:700, textTransform:"uppercase" }}>{t("header.meus_times")}</span>
              <select className="header-time-select" value={idTime||""} onChange={e => { const v=e.target.value; setIdTime(v?Number(v):null); setTemporadaSel(null); setTemporadaManual(null); setMenu("inicio"); setPartida(null); setNovaPartida(false); }}
                style={{ background:C.surf2, color: idTime?C.cream:C.gold, border:`1px solid ${idTime?C.border:C.gold}`, borderRadius:8, padding:"6px 10px", fontFamily:"inherit", fontSize:12, fontWeight:700 }}>
                <option value="">{t("header.selecione_time")}</option>
                {meusTimes.map(ut=><option key={ut.id_time} value={ut.id_time}>{ut.time?.nome || t("shell.time_n", { n: ut.id_time })}</option>)}
              </select>
            </div>
          )}
          {time?.escudo_url
            ? <img src={time.escudo_url} alt={time.nome} style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
            : null
          }
          <span className={(isSuperadmin || meusTimes.length > 1) ? "header-time-nome" : "header-time-nome header-time-unico"} style={{ fontSize:12, color:C.dim }}>{time?.nome || ""}</span>
          {isSuperadmin && time?.observacao_super && (
            <span title={time.observacao_super}
              style={{ fontSize:11, color:C.gold, background:C.gold+"22", border:`1px solid ${C.gold}66`, borderRadius:6, padding:"2px 8px", maxWidth:260, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", cursor:"help" }}>
              📝 {time.observacao_super}
            </span>
          )}
          <span className="header-idioma-desktop"><SeletorIdioma C={C} tamanho={12}/></span>
          <a className="header-link-publico" href="/" target="_blank" rel="noopener noreferrer" title={t("header.abrir_site_publico")} style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontFamily:"inherit", fontSize:11, fontWeight:700, padding:"6px 12px", textDecoration:"none", whiteSpace:"nowrap" }}>{t("header.ver_site_publico")}</a>
          <span className="header-sair-desktop"><Btn variant="danger" style={{ fontSize:11, padding:"6px 12px" }} onClick={() => { SESSION_TOKEN=null; REFRESH_TOKEN=null; sessionStorage.removeItem("ndc_token"); sessionStorage.removeItem("ndc_refresh"); setSession(null); }}>{t("menu.sair")}</Btn></span>
        </div>
      </header>

      <div className="admin-layout" style={{ display:"flex", flex:1 }}>
        {/* Fundo escuro que fecha a gaveta no mobile */}
        {menuAberto && <div className="menu-backdrop" onClick={() => setMenuAberto(false)} aria-hidden="true"
          style={{ position:"fixed", inset:0, background:"#000000aa", zIndex:150 }}/>}
        {/* Sidebar / gaveta */}
        <nav aria-label={t("header.menu_principal")} className={`admin-sidebar${menuAberto ? " aberta" : ""}`} style={{ width:210, background:"#091F15", borderRight:`1px solid ${C.border}`, padding:"16px 0", flexShrink:0, position:"sticky", top:64, height:"calc(100vh - 64px)", overflowY:"auto" }}>
          {/* Cabeçalho da gaveta (só aparece no mobile) */}
          <div className="menu-gaveta-head" style={{ display:"none", alignItems:"center", justifyContent:"space-between", padding:"4px 16px 12px", borderBottom:`1px solid ${C.border}`, marginBottom:8 }}>
            <span style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em" }}>{t("header.menu")}</span>
            <button aria-label={t("header.fechar_menu")} onClick={() => setMenuAberto(false)} style={{ background:"none", border:"none", color:C.dim, fontSize:22, cursor:"pointer", lineHeight:1, padding:4 }}>✕</button>
          </div>
          {/* Item sem grupo: Início */}
          {MENU.filter(m => m.grupo === "").map(m => (
            <button key={m.id} onClick={() => navMenu(m.id)} title={t("menu.hint." + m.id)} aria-current={menu===m.id ? "page" : undefined} style={{
              display:"flex", alignItems:"center", gap:10, width:"100%", padding:"10px 20px",
              background: menu===m.id ? C.gold+"22" : "transparent",
              borderLeft: menu===m.id ? `3px solid ${C.gold}` : "3px solid transparent",
              border:"none", borderRight:"none", color: menu===m.id ? C.gold : C.cream,
              fontFamily:"inherit", fontWeight:700, fontSize:12, textTransform:"uppercase",
              letterSpacing:"0.06em", cursor:"pointer", textAlign:"left", transition:"all 0.15s",
            }}>
              <span aria-hidden="true">{m.icon}</span><span>{t(MENU_LABEL_KEY[m.id] || m.id)}</span>
            </button>
          ))}
          <div style={{ height:1, background:C.border, margin:"8px 0" }}/>
          {["Configurar","Cadastros","Jogos","Financeiro","Acompanhar"].map(grupo => {
            const itens = MENU.filter(m => m.grupo === grupo);
            if (!itens.length) return null;
            return (
              <div key={grupo} className="menu-grupo">
                <div className="menu-grupo-titulo" style={{ fontSize:10, color:C.dim, textTransform:"uppercase", letterSpacing:"0.12em", fontWeight:700, padding:"12px 20px 6px" }}>{t(MENU_GRUPO_KEY[grupo] || grupo)}</div>
                {itens.map(m => (
                  <button key={m.id} onClick={() => navMenu(m.id)} title={t("menu.hint." + m.id)} aria-current={menu===m.id ? "page" : undefined} style={{
                    display:"flex", alignItems:"center", gap:10, width:"100%", padding:"10px 20px",
                    background: menu===m.id ? C.gold+"22" : "transparent",
                    borderLeft: menu===m.id ? `3px solid ${C.gold}` : "3px solid transparent",
                    border:"none", borderRight:"none", color: menu===m.id ? C.gold : C.dim,
                    fontFamily:"inherit", fontWeight:700, fontSize:12, textTransform:"uppercase",
                    letterSpacing:"0.06em", cursor:"pointer", textAlign:"left", transition:"all 0.15s",
                  }}>
                    <span aria-hidden="true">{m.icon}</span><span>{t(MENU_LABEL_KEY[m.id] || m.id)}</span>
                  </button>
                ))}
              </div>
            );
          })}
          {/* Rodapé da gaveta: Sair sempre acessível no mobile (no desktop fica no header) */}
          <div className="menu-gaveta-footer" style={{ display:"none", padding:"14px 16px", borderTop:`1px solid ${C.border}`, marginTop:8 }}>
            {time?.nome && <div style={{ fontSize:12, color:C.dim, marginBottom:10 }}>{t("header.time")} <span style={{ color:C.cream, fontWeight:700 }}>{time.nome}</span></div>}
            <div style={{ fontSize:11, color:C.dim, lineHeight:1.5, marginBottom:10 }}>{t("footer.bug_curto_antes")} <b style={{color:C.cream}}>{t("footer.bug_negrito")}</b>{t("footer.bug_curto_depois")}<br/><a href="mailto:nerddocampo10@gmail.com?subject=Feedback%20Nerd%20do%20Campo" style={{ color:C.gold, fontWeight:700, textDecoration:"none" }}>nerddocampo10@gmail.com</a></div>
            <div style={{ fontSize:11, color:C.dim, lineHeight:1.5, marginBottom:10 }}>📱 WhatsApp: <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, fontWeight:700, textDecoration:"none" }}>(51) 99441-8950</a></div>
            <div style={{ marginBottom:12 }}><SeletorIdioma C={C} tamanho={13}/></div>
            <a href="/" target="_blank" rel="noopener noreferrer" style={{ display:"block", textAlign:"center", background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontSize:12, fontWeight:700, padding:"9px 12px", textDecoration:"none", marginBottom:8 }}>{t("header.ver_site_publico")}</a>
            <Btn variant="danger" style={{ width:"100%", fontSize:12 }} onClick={() => { SESSION_TOKEN=null; REFRESH_TOKEN=null; sessionStorage.removeItem("ndc_token"); sessionStorage.removeItem("ndc_refresh"); setSession(null); }}>{t("menu.sair")}</Btn>
          </div>
        </nav>

        {/* Conteúdo */}
        <main className="admin-main" style={{ flex:1, padding:"28px 28px", minWidth:0, maxWidth:1150, margin:"0 auto", width:"100%" }}>
          {isSuperadmin && !idTime ? (
            <div style={{ textAlign:"center", padding:"60px 20px", color:C.dim }}>
              <div style={{ fontSize:48, marginBottom:16 }}>👑</div>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("shell.modo_super")}</div>
              <div style={{ fontSize:14, maxWidth:420, margin:"0 auto", lineHeight:1.6 }}>
                {t("shell.super_antes")}<b style={{ color:C.gold }}>👑 Super</b>{t("shell.super_meio")}<b>/super</b>.
              </div>
            </div>
          ) : !isSuperadmin && meusTimes.length > 1 && !idTime ? (
            <div style={{ textAlign:"center", padding:"60px 20px", color:C.dim }}>
              <div style={{ fontSize:48, marginBottom:16 }}>⚽</div>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("shell.gerencia_times", { n: meusTimes.length })}</div>
              <div style={{ fontSize:14, maxWidth:420, margin:"0 auto", lineHeight:1.6 }}>
                {t("header.selecione_time_menu")} <b style={{ color:C.gold }}>{t("header.meus_times")}</b> {t("header.no_topo")}
                {t("shell.comecar_gerenciar")}
              </div>
            </div>
          ) : (<>
          {/* Badge somente leitura */}
          {menu !== "inicio" && menu !== "app" && menu !== "dicas" && menu !== "ajuda" && !canEdit(menu) && (
            <div style={{ background:C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:8,
              padding:"8px 16px", marginBottom:16, display:"flex", alignItems:"center", gap:8, fontSize:12 }}>
              <span style={{ fontSize:16 }}>👁️</span>
              <span style={{ color:C.gold, fontWeight:700 }}>{t("shell.somente_leitura")}</span>
              <span style={{ color:C.dim }}>{t("shell.somente_leitura_desc")}</span>
            </div>
          )}
          {menu === "inicio" && (
            <PaginaInicio
              key={idTime}
              dados={{ cidades:_cidades, campos:_campos, posicoes:_posicoes, adversarios:_adversarios, jogadores:_jogadores, temporadas, partidas:_partidas, ehTurmaFechada, timesInternos:_timesInternos, encontros:_encontros,
                carregando: ([times, temporadas, _campos, _adversarios, _jogadores, _partidas, _timesInternos, _encontros].some(d => d === null)
                  || (times?.[0]?.id_tipo_time && _tipoDoTime === null))
                  && ![_errTimes,_errTipoDoTime,_errTemporadas,_errCampos,_errAdversarios,_errJogadores,_errPartidas,_errTimesInternos,_errEncontros].some(Boolean) }}
              onNavegar={setMenu}
              idTime={idTime}
              time={time}
              show={show}
              onModoGolDefinido={() => reloadTimes && reloadTimes()}
            />)}
          {mostrarTour && <TourBoasVindas ehTurmaFechada={ehTurmaFechada} onFechar={fecharTour} onIr={setMenu} />}
          {menu === "app" && (
            <VisaoAppPublico time={(times||[])[0]} temporadas={temporadas} onNavegar={setMenu}/>
          )}
          {/* Turma fechada: "Partidas" vira "Encontros" */}
          {menu === "partidas" && ehTurmaFechada && (<>{secTitle(t("menu.encontros"))}
            <SeletorTemporada temporadas={temporadas} temporadaSel={temporadaSel} onSelect={selecionarTemporada}/>
            <ListaEncontros idTime={idTime} temporada={temporadaSel} show={show} readOnly={!canEdit("partidas")} />
          </>)}
          {menu === "partidas" && !ehTurmaFechada && !temporadaSel && (
            <Card style={{ padding:32, textAlign:"center" }}>
              <div style={{ fontSize:40, marginBottom:12 }}>📆</div>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("shell.sem_temporada")}</div>
              <div style={{ fontSize:14, color:C.dim, marginBottom:20, maxWidth:420, margin:"0 auto 20px" }}>
                {t("shell.sem_temporada_desc")}
              </div>
              {canEdit("temporadas")
                ? <Btn onClick={() => navMenu("temporadas")}>{t("shell.criar_primeira_temporada")}</Btn>
                : <div style={{ fontSize:12, color:C.dim }}>{t("shell.pedir_admin_temporada")}</div>}
            </Card>
          )}
          {menu === "partidas" && !ehTurmaFechada && !partida && !novaPartida && temporadaSel && (<>
            {secTitle(t("menu.partidas"))}
            <SeletorTemporada temporadas={temporadas} temporadaSel={temporadaSel} onSelect={selecionarTemporada}/>
            <ListaPartidasWrapper temporada={temporadaSel} onSelect={p=>{setPartida(p);}} onNova={()=>setNovaPartida(true)} show={show} />
          </>)}

          {menu === "partidas" && !ehTurmaFechada && novaPartida && temporadaSel && (<>
            <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:20 }}>
              {secTitle(t("tela.nova_partida"))}
              <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", marginTop:-20 }} onClick={()=>setNovaPartida(false)}>{t("comum.voltar")}</Btn>
            </div>
            <Card style={{ padding:24 }}>
              <FormNovaPartida temporada={temporadaSel} onSalvo={()=>setNovaPartida(false)} onCancelar={()=>setNovaPartida(false)} readOnly={!canEdit("partidas")} />
            </Card>
          </>)}

          {menu === "partidas" && !ehTurmaFechada && partida && !novaPartida && (<>
            <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:20 }}>
              {secTitle(t("tela.ficha_partida"))}
              <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", marginTop:-20 }} onClick={()=>setPartida(null)}>{t("comum.voltar")}</Btn>
            </div>
            <FichaPartida partida={partida} onVoltar={()=>setPartida(null)} readOnly={!canEdit("partidas")} idTime={idTime} temporada={temporadaSel}/>
          </>)}

          {menu === "jogadores"   && (<>{secTitle(t("menu.jogadores"))}<CrudJogadores idTime={idTime} show={show} readOnly={!canEdit("jogadores")} /></>)}
          {menu === "adversarios" && (<>{secTitle(t("menu.adversarios"))}<CrudAdversarios idTime={idTime} show={show} readOnly={!canEdit("adversarios")} /></>)}
          {menu === "campos"      && (<>{secTitle(t("menu.campos"))}<CrudCampos idTime={idTime} show={show} readOnly={!canEdit("campos")} /></>)}
          {menu === "posicoes"    && (<>{secTitle(t("menu.posicoes"))}<CrudPosicoes idTime={idTime} show={show} readOnly={!canEdit("posicoes")} /></>)}
          {menu === "times_internos" && (<>{secTitle(t("menu.times_internos"))}<CrudTimesInternos idTime={idTime} show={show} readOnly={!canEdit("times_internos")} /></>)}
          {menu === "temporadas"  && (<>{secTitle(t("menu.temporadas"))}<CrudTemporadas idTime={idTime} show={show} readOnly={!canEdit("temporadas")} ehTurmaFechada={ehTurmaFechada} onMudou={reloadTemporadas} /></>)}
          {menu === "premiacao"   && (<PaginaPremiacao idTime={idTime} temporada={temporadaSel} ehTurmaFechada={ehTurmaFechada} show={show} readOnly={!canEdit("premiacao")} />)}
          {menu === "mensalidades" && (<CrudMensalidades idTime={idTime} show={show} readOnly={!canEdit("mensalidades")}/>)}
          {menu === "caixa"         && (<CrudCaixa idTime={idTime} show={show} readOnly={!canEdit("caixa")}/>)}
          {menu === "relatorio"     && (canVer("caixa") ? <RelatorioFinanceiro idTime={idTime} show={show}/> : <EstadoVazio icone="🔒" titulo={t("fin.sem_acesso_titulo")} texto={t("fin.sem_acesso_texto")}/>)}
          {menu === "eventos"       && (<CrudEventos idTime={idTime} show={show} readOnly={!canEdit("eventos")}/>)}
          {menu === "tiposmov"      && (<CrudTiposMov idTime={idTime} show={show} readOnly={!canEdit("tiposmov")}/>)}
          {menu === "dicas"         && (<PaginaDicas ehTurmaFechada={ehTurmaFechada}/>)}
          {menu === "indique"       && (<PaginaIndique show={show}/>)}
          {menu === "avaliar"       && (<PaginaAvaliar idTime={idTime} meusTimes={meusTimes} session={session} show={show} onEnviado={() => {}}/>)}
          {menu === "ajuda"         && (<PaginaAjuda/>)}
          {menu === "time"        && (<>{secTitle(t("tela.config_time"))}<ConfigTime idTime={idTime} show={show} readOnly={!canEdit("time")} /></>)}
          </>)}
        </main>
      </div>
      <footer className="admin-footer" style={{ position:"sticky", bottom:0, zIndex:90, background:"#091F15", borderTop:`1px solid ${C.border}`,
        padding:"8px 20px", textAlign:"center", fontSize:12, color:C.dim, lineHeight:1.5 }}>
        <div>
          {t("footer.bug_antes")} <b style={{color:C.cream}}>{t("footer.bug_negrito")}</b>{t("footer.bug_depois")}{" "}
          <a href="mailto:nerddocampo10@gmail.com?subject=Feedback%20Nerd%20do%20Campo" style={{ color:C.gold, fontWeight:700, textDecoration:"none" }}>nerddocampo10@gmail.com</a>
        </div>
        <div style={{ marginTop:5 }}>
          {t("footer.whatsapp")}{" "}
          <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, fontWeight:700, textDecoration:"none" }}>(51) 99441-8950</a>
        </div>
        <div className="footer-tip-desktop" style={{ marginTop:6, paddingTop:6, borderTop:`1px solid ${C.border}66` }}>
          {t("footer.admins_antes")} <b style={{color:C.cream}}>{t("footer.admins_negrito1")}</b>{t("footer.admins_meio")} <b style={{color:C.cream}}>{t("footer.admins_negrito2")}</b> {t("footer.admins_ou")} <b style={{color:C.cream}}>{t("footer.admins_negrito3")}</b>.
          {canEdit("time") && <>{t("footer.admins_solicitar")}</>}
        </div>
      </footer>
      {/* Barra inferior mobile: Início / Jogos / Financeiro / Mais (gaveta).
          Respeita permissão (só itens do MENU) e tipo do time (Encontros na turma). */}
      <nav className="barra-inferior" aria-label={t("header.menu_principal")}>
        {MENU.some(m => m.id === "inicio") && (
          <button className={menu === "inicio" ? "ativo" : ""} aria-current={menu === "inicio" ? "page" : undefined} onClick={() => navMenu("inicio")}>
            <span aria-hidden="true" style={{ fontSize:18 }}>🏠</span>{t("menu.inicio")}
          </button>
        )}
        {MENU.some(m => m.id === "partidas") && (
          <button className={menu === "partidas" ? "ativo" : ""} aria-current={menu === "partidas" ? "page" : undefined} onClick={() => navMenu("partidas")}>
            <span aria-hidden="true" style={{ fontSize:18 }}>⚽</span>{ehTurmaFechada ? t("menu.encontros") : t("menu.grupo.jogos")}
          </button>
        )}
        {MENU.some(m => m.id === "mensalidades") && (
          <button className={["mensalidades","caixa","eventos","tiposmov","relatorio"].includes(menu) ? "ativo" : ""} aria-current={menu === "mensalidades" ? "page" : undefined} onClick={() => navMenu("mensalidades")}>
            <span aria-hidden="true" style={{ fontSize:18 }}>💰</span>{t("menu.grupo.financeiro")}
          </button>
        )}
        <button aria-haspopup="true" aria-expanded={menuAberto} onClick={() => setMenuAberto(true)}>
          <span aria-hidden="true" style={{ fontSize:18 }}>•••</span>{t("menu.mais")}
        </button>
      </nav>
    </div>
  );
}


// ── CRUD JOGADORES ────────────────────────────────────────────

// cor determinística p/ avatar sem foto (a partir do nome)
function _corAvatar(txt) {
  const cores = ["#c0392b","#2c3e50","#27ae60","#8e44ad","#d35400","#16a085","#2980b9","#b03a5b"];
  let h = 0; for (const c of String(txt||"?")) h = (h*31 + c.charCodeAt(0)) >>> 0;
  return cores[h % cores.length];
}
function _iniciais(nome) {
  const p = String(nome||"?").trim().split(/\s+/);
  return ((p[0]?.[0]||"") + (p[1]?.[0]||"")).toUpperCase() || "?";
}
// Seletor de temporada usado dentro das telas que dependem dela (Partidas/Encontros).
// Regra: até 4 temporadas mostra pílulas; acima disso, dropdown compacto.
function SeletorTemporada({ temporadas, temporadaSel, onSelect }) {
  const { t: tr } = useIdioma();
  const lista = temporadas || [];
  if (lista.length === 0) return null;
  if (lista.length <= 4) {
    return (
      <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:16 }}>
        <span style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, marginRight:2 }}>{tr("comum.temporada")}:</span>
        {lista.map(tp => {
          const on = temporadaSel?.id_temporada === tp.id_temporada;
          return (
            <button key={tp.id_temporada} onClick={() => onSelect(tp)} aria-current={on ? "true" : undefined}
              style={{ background: on?C.gold:C.surf2, color: on?"#0B3D2E":C.cream, border:`1px solid ${on?C.gold:C.border}`, borderRadius:20, padding:"7px 16px", fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", gap:6 }}>
              {tp.publico !== false ? "🌐" : "🔒"} {tp.nome}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16, flexWrap:"wrap" }}>
      <span style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{tr("comum.temporada")}:</span>
      <select value={temporadaSel?.id_temporada||""} onChange={e => onSelect(lista.find(t=>t.id_temporada===Number(e.target.value)))} aria-label={tr("comum.selecionar_temporada")}
        style={{ background:C.surf2, color:C.cream, border:`1px solid ${C.gold}`, borderRadius:10, padding:"8px 14px", fontFamily:"inherit", fontSize:14, fontWeight:700 }}>
        {lista.map(tp => <option key={tp.id_temporada} value={tp.id_temporada}>{tp.nome}</option>)}
      </select>
    </div>
  );
}
function TabelaJogadores({ grupo, lista, onEditar, onInativar, onReativar, readOnly, mapaPosJog }) {
  const { t } = useIdioma();
  if (!lista.length) return null;
  const inativoGrupo = grupo === "Inativos";
  return (
    <div>
      <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{inativoGrupo ? t("cadjogadores.grupo_inativos") : grupo === "Ativos" ? t("cadjogadores.grupo_ativos") : grupo} ({lista.length})</div>
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {lista.map((j) => {
          const nomeExib = j.apelido || j.nome;
          const nomeForcaJ = NIVEIS_FORCA[j.forca||2] ? t("cadjogadores.forca_nome_" + (j.forca||2)) : "";
          const posTxt = j.posicao?.nome ? (j.posicao.id_posicao_pai && mapaPosJog[j.posicao.id_posicao_pai] ? `${nomePosicaoExibicao(t, mapaPosJog[j.posicao.id_posicao_pai])} › ${nomePosicaoExibicao(t, j.posicao.nome)}` : nomePosicaoExibicao(t, j.posicao.nome)) : null;
          const idade = calcularIdade(j.data_nascimento);
          const fmtData = (d) => { if (!d) return "—"; const s = String(d); return new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString(localeNerd()); };
          const forcaTxt = `${NIVEIS_FORCA[j.forca||2]?.estrelas || "⭐⭐"} ${nomeForcaJ}`.trim();
          // Todos os campos do cadastro — sempre exibidos, na mesma ordem, independente da ordenação
          const campos = [
            [t("cadjogadores.lbl_nome_completo"), j.nome || "—"],
            [t("cadjogadores.lbl_apelido"), j.apelido || "—"],
            [t("cadjogadores.lbl_camisa_n"), (j.camisa != null && j.camisa !== "") ? j.camisa : "—"],
            [t("cadjogadores.lbl_posicao"), posTxt || "—"],
            [t("cadjogadores.lbl_forca"), forcaTxt],
            [t("cadjogadores.lbl_nascimento"), j.data_nascimento ? `${fmtData(j.data_nascimento)}${idade != null ? ` · ${t("cadjogadores.anos", { n: idade })}` : ""}` : "—"],
            [t("cadjogadores.lbl_telefone"), j.telefone || "—"],
            [t("cadjogadores.lbl_email"), j.email || "—"],
            [t("cadjogadores.lbl_entrada"), fmtData(j.data_inicio)],
          ];
          if (j.data_fim) campos.push([t("cadjogadores.lbl_saida"), fmtData(j.data_fim)]);
          return (
            <Card key={j.id_jogador} style={{ padding:12, opacity: inativoGrupo ? 0.7 : 1 }}>
              {/* Topo: identidade rápida + ações */}
              <div style={{ display:"flex", alignItems:"center", gap:13 }}>
                <div style={{ position:"relative", flexShrink:0 }}>
                  {j.foto_url
                    ? <img src={j.foto_url} alt={nomeExib} style={{ width:50, height:50, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.border}` }}/>
                    : <div style={{ width:50, height:50, borderRadius:"50%", background:_corAvatar(j.nome), display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:17 }}>{_iniciais(j.nome)}</div>}
                  {j.camisa != null && j.camisa !== "" && (
                    <span style={{ position:"absolute", bottom:-3, right:-3, background:C.gold, color:"#0B3D2E", fontSize:11, fontWeight:800, minWidth:22, height:22, borderRadius:11, display:"flex", alignItems:"center", justifyContent:"center", border:`2px solid ${C.surface}`, padding:"0 4px" }}>{j.camisa}</span>)}
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{nomeExib}</span>
                    {posTxt && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{posTxt}</span>}
                    <span title={nomeForcaJ || undefined} style={{ color:C.gold, letterSpacing:"1px", fontSize:12 }}>{NIVEIS_FORCA[j.forca||2]?.estrelas || "⭐⭐"}</span>
                  </div>
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:8, flexShrink:0 }}>
                  <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px" }} onClick={() => onEditar(j)}>{t("comum.editar")}</Btn>
                  {!j.data_fim && !readOnly && <Btn variant="danger" style={{ fontSize:11, padding:"6px 12px" }} onClick={() => onInativar(j)}>{t("comum.inativar")}</Btn>}
                  {j.data_fim && !readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", color:C.win, borderColor:C.win }} onClick={() => onReativar(j)}>{t("comum.reativar")}</Btn>}
                </div>
              </div>

              {/* Todos os dados do cadastro — sempre visíveis */}
              <div style={{ marginTop:12, paddingTop:12, borderTop:`1px solid ${C.border}`, display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(150px, 1fr))", gap:"8px 14px" }}>
                {campos.map(([label, valor]) => (
                  <div key={label} style={{ minWidth:0 }}>
                    <span style={{ fontSize:9, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, display:"block" }}>{label}</span>
                    <span style={{ fontSize:13, color:C.cream, display:"block", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }} title={String(valor)}>{valor}</span>
                  </div>
                ))}
              </div>
              {/* Observações em largura cheia */}
              <div style={{ marginTop:8 }}>
                <span style={{ fontSize:9, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, display:"block" }}>{t("comum.observacoes")}</span>
                <span style={{ fontSize:13, color: j.observacoes ? C.cream : C.dim, display:"block" }}>{j.observacoes || "—"}</span>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}


function CrudJogadores({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [busca, setBusca] = useState("");
  const _idTimeJ = idTime; // recebido por prop (filtrado pelo usuário logado)
  // Tipo de time, para filtrar as posições disponíveis
  const { data: _timeInfo } = useQuery(() => _idTimeJ ? api.get(`time?id_time=eq.${_idTimeJ}&select=id_tipo_time,id_subtipo&limit=1`) : Promise.resolve([]), [_idTimeJ]);
  const _tipoTimeJ = _timeInfo?.[0]?.id_subtipo || _timeInfo?.[0]?.id_tipo_time;
  const { data: jogadores, loading, reload } = useQuery(() => 
    _idTimeJ ? api.get(`jogador?id_jogador=gt.0&id_time=eq.${_idTimeJ}&select=*,posicao(nome,ordem,id_posicao_pai)&order=camisa.asc`) : Promise.resolve([]),
    [_idTimeJ]
  );
  // Todas as posições (para resolver nome do grupo pai no front) e só as do tipo (para o select)
  const { data: todasPosicoes } = useQuery(() => api.get(`posicao?select=id_posicao,nome&order=nome.asc`));
  const mapaPosJog = React.useMemo(() => {
    const m = {}; (todasPosicoes||[]).forEach(p => { m[p.id_posicao] = nomePosicaoLimpo(p.nome); }); return m;
  }, [todasPosicoes]);
  // Posições do tipo de time: só ativas/únicas com nome limpo (mesclada não entra)
  const { data: _posicoesJog } = useQuery(() => _tipoTimeJ ? api.get(`posicao?id_tipo_time=eq.${_tipoTimeJ}&select=*&order=ordem.asc,nome.asc`) : Promise.resolve([]), [_tipoTimeJ]);
  const posicoes = posicoesSelecionaveis(_posicoesJog);
  const posicoesLista = posicoes;
  const [modal, setModal] = useState(null);
  const [form, setForm]   = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function abrirNovo() { setForm({ nome:"", apelido:"", camisa:"", id_posicao:"", forca:2, telefone:"", email:"", data_nascimento:"", data_inicio:"", observacoes:"" }); setModal("novo"); }
  function abrirEditar(j) { setForm({ ...j, id_posicao: j.id_posicao ? String(j.id_posicao) : "", forca: j.forca || 2 }); setModal(j); }

  // ── Colar lista de nomes (v1.54 ativação): um por linha, prévia com
  // duplicados marcados (já cadastrado ou repetido na lista) e fora do envio.
  const [modalColar, setModalColar] = useState(false);
  const [textoColar, setTextoColar] = useState("");
  const [salvandoColar, setSalvandoColar] = useState(false);
  const nomesColados = (() => {
    const existentes = new Set((jogadores||[]).flatMap(j => [nomeNormalizado(j.nome), nomeNormalizado(j.apelido)]).filter(Boolean));
    const vistos = new Set();
    return textoColar.split(/\r?\n/)
      .map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
      .filter(Boolean)
      .map(nome => {
        const chave = nomeNormalizado(nome);
        const duplicado = existentes.has(chave) || vistos.has(chave);
        vistos.add(chave);
        return { nome, duplicado };
      });
  })();
  const novosColados = nomesColados.filter(n => !n.duplicado);
  async function salvarColados() {
    if (!novosColados.length) return;
    setSalvandoColar(true);
    const falhas = [];
    let ok = 0;
    for (const item of novosColados) {
      try { await api.post("jogador", { nome: item.nome, forca: 2, id_time: idTime || null }); ok++; }
      catch (e) { falhas.push(item.nome); }
    }
    setSalvandoColar(false);
    reload();
    if (falhas.length) {
      setTextoColar(falhas.join("\n"));
      show(t("cadjogadores.colar_parcial", { ok, falhas: falhas.length }), "error");
    } else {
      show(t("cadjogadores.colar_criados", { n: ok }));
      setTextoColar(""); setModalColar(false);
    }
  }

  async function salvar() {
    if (!form.nome?.trim()) { show(t("comum.nome_obrigatorio"), "error"); return; }
    if (form.telefone && !telefoneValido(form.telefone)) { show(t("comum.telefone_invalido"), "error"); return; }
    if (form.email && !emailValido(form.email)) { show(t("comum.email_invalido"), "error"); return; }
    if (form.camisa && String(form.camisa).trim() && !form.data_fim) {
      const dono=(jogadores||[]).find(j=>!j.data_fim&&camisaNormalizada(j.camisa)===camisaNormalizada(form.camisa)&&j.id_jogador!==form.id_jogador);
      if(dono){ show(t("cadjogadores.camisa_de_outro",{n:form.camisa,nome:dono.apelido||dono.nome}),"error"); return; }
    }
    if (form.data_nascimento && String(form.data_nascimento).slice(0,10) > hojeLocalYMD()) { show(t("comum.nascimento_futuro"),"error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome.trim(), apelido: form.apelido||null, camisa: form.camisa||null, id_posicao: form.id_posicao ? Number(form.id_posicao) : null, forca: Number(form.forca)||2, telefone: form.telefone||null, email: form.email||null, data_nascimento: form.data_nascimento||null, data_inicio: form.data_inicio||null, observacoes: form.observacoes||null, foto_url: form.foto_url||null, id_time: idTime||null };
      if (modal === "novo") await api.post("jogador", body);
      else await api.patch(`jogador?id_jogador=eq.${form.id_jogador}`, body);
      show(modal === "novo" ? t("cadjogadores.criado") : t("cadjogadores.atualizado")); setModal(null); reload();
    } catch (e) { show(t("cadjogadores.erro_salvar"), "error"); } finally { setSaving(false); }
  }

  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const [_sk, _setSk] = useState("camisa");
  const [_asc, _setAsc] = useState(true);

  async function confirmarImport() {
    setSaving(true);
    try {
      const id_time_val = idTime || null;
      const _resImp = await processarImportacao(resultadoImport._dados, async (row) => {
        const pos = (_idTimeJ ? posicoes : posicoes||[]).find ? 
          posicoes.find(p => nomeNormalizado(p.nome) === nomeNormalizado(row.posicao)) : null;
        const body = {
          nome: String(row.nome||"").trim(),
          apelido: row.apelido||null,
          camisa: row.camisa ? String(row.camisa) : null,
          id_posicao: pos?.id_posicao || null,
          telefone: row.telefone||null,
          email: row.email||null,
          data_inicio: row.data_inicio||null,
          data_fim: row.data_fim||null,
          observacoes: row.observacoes||null,
          id_time: id_time_val,
        };
        if (row.id_jogador) await api.patch(`jogador?id_jogador=eq.${row.id_jogador}`, body);
        else { const _criado = await api.post("jogador", body); row.id_jogador = (Array.isArray(_criado) ? _criado[0]?.id_jogador : _criado?.id_jogador) || row.id_jogador; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(t("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(t("cadjogadores.importados", { n: resultadoImport._dados.length })); setResultadoImport(null); reload();
    } catch(e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  async function inativar(j) {
    if (!(await confirmar(t("cadjogadores.inativar_confirma", { nome: j.apelido || j.nome }), { perigoso:true, textoOk:t("comum.inativar") }))) return;
    try { await api.patch(`jogador?id_jogador=eq.${j.id_jogador}`, { data_fim: hojeLocalYMD() }); show(t("cadjogadores.inativado")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  async function reativar(j) {
    if (!(await confirmar(t("cadjogadores.reativar_confirma", { nome: j.apelido || j.nome }), { textoOk:t("comum.reativar") }))) return;
    try { await api.patch(`jogador?id_jogador=eq.${j.id_jogador}`, { data_fim: null }); show(t("cadjogadores.reativado")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  if (loading) return <Spinner />;
  const _comIdade = (jogadores||[]).map(j => ({ ...j, idade_sort: calcularIdade(j.data_nascimento) ?? -1 }));
  const _filtrados = busca.trim()
    ? _comIdade.filter(j => _semAcento(j.nome).includes(_semAcento(busca)) || _semAcento(j.apelido).includes(_semAcento(busca)) || String(j.camisa||"").includes(busca.trim()))
    : _comIdade;
  const ativos   = _filtrados.filter(j => !j.data_fim);
  const inativos = _filtrados.filter(j =>  j.data_fim);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport
          onExportar={() => exportarExcel(
            (jogadores||[]).filter(j=>!j.data_fim).map(j => ({...j, posicao_nome: nomePosicaoLimpo(j.posicao?.nome)})),
            [
              { key:"id_jogador",    label:"id",          width:8,  descricao:"NÃO altere. Vazio = novo." },
              { key:"nome",          label:"nome",        width:25, descricao:"Nome completo. OBRIGATÓRIO." },
              { key:"apelido",       label:"apelido",     width:20, descricao:"Apelido/nome de guerra." },
              { key:"camisa",        label:"camisa",      width:8,  descricao:"Número da camisa." },
              { key:"posicao_nome",  label:"posicao",     width:20, descricao:"Nome exato da posição cadastrada." },
              { key:"telefone",      label:"telefone",    width:18, descricao:"Telefone do jogador." },
              { key:"email",         label:"email",       width:30, descricao:"E-mail do jogador." },
              { key:"data_inicio",   label:"data_inicio", width:14, descricao:"Data de entrada no time (AAAA-MM-DD)." },
              { key:"data_fim",      label:"data_fim",    width:14, descricao:"Data de saída do time (AAAA-MM-DD). Preencher para inativar." },
              { key:"observacoes",   label:"observacoes", width:40, descricao:"Observações sobre o jogador." },
            ],
            "jogadores",
            ["- id preenchido = atualiza", "- id vazio = cria novo", "- Posição deve estar cadastrada no sistema"]
          )}
          onImportar={async (file) => {
            setLoadingImport("jogadores");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              // camisa normalizada -> dono (ativo); importação não fura
              // duplicidade nem em linha nova nem em atualização
              const camisasVistas = new Map((jogadores||[]).filter(j=>!j.data_fim&&camisaNormalizada(j.camisa)).map(j=>[camisaNormalizada(j.camisa), String(j.id_jogador)]));
              rows.forEach((row, i) => {
                const linha = i + 2;
                const nome = String(row["nome"]||"").trim();
                if (!nome) { erros.push({ linha, mensagem: t("comum.campo_nome_obrigatorio") }); return; }
                const posNome = String(row["posicao"]||"").trim();
                if (posNome && !posicoesLista.find(p => nomeNormalizado(p.nome) === nomeNormalizado(posNome)))
                  erros.push({ linha, mensagem: t("cadjogadores.erro_posicao", { pos: posNome }) });
                const camisa = row["camisa"] ? String(row["camisa"]).trim() : null;
                const camisaNorm = camisaNormalizada(camisa);
                const linhaInativa = !!String(row["data_fim"]||"").trim();
                if (camisaNorm && !linhaInativa) {
                  const donoId = camisasVistas.get(camisaNorm);
                  if (donoId && donoId !== String(row["id_jogador"]||""))
                    erros.push({ linha, mensagem: t("cadjogadores.erro_camisa", { camisa }) });
                  else camisasVistas.set(camisaNorm, String(row["id_jogador"]||`linha${linha}`));
                }
                if (row["telefone"] && !telefoneValido(row["telefone"])) erros.push({ linha, mensagem: "Telefone inválido (DDD + número)." });
                if (row["email"] && !emailValido(row["email"])) erros.push({ linha, mensagem: "E-mail inválido." });
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_jogador).length, new: validos.filter(r=>!r.id_jogador).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="jogadores"}
        />
        {!readOnly && (
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            <Btn variant="secondary" onClick={() => setModalColar(true)}>{t("cadjogadores.colar_btn")}</Btn>
            <Btn onClick={abrirNovo}>{t("cadjogadores.novo_btn")}</Btn>
          </div>
        )}
      </div>
      <Input placeholder={`🔍 ${t("comum.buscar_nome")}`} value={busca} onChange={e => setBusca(e.target.value)}
        aria-label={t("comum.buscar_lista")} style={{ maxWidth:320 }} />
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      {(ativos.length > 0 || inativos.length > 0) && (
        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <span style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{t("comum.ordenar")}</span>
          {[["camisa",t("cadjogadores.ord_camisa")],["apelido",t("cadjogadores.ord_nome")],["idade_sort",t("cadjogadores.ord_idade")],["forca",t("cadjogadores.lbl_forca")]].map(([k,lbl]) => (
            <button key={k} onClick={()=>{ if(_sk===k)_setAsc(a=>!a); else {_setSk(k); _setAsc(true);} }}
              style={{ background:_sk===k?C.gold:C.surf2, color:_sk===k?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", fontFamily:"inherit", fontSize:11, fontWeight:700, cursor:"pointer" }}>
              {lbl}{_sk===k ? (_asc?" ↑":" ↓") : ""}
            </button>
          ))}
        </div>
      )}
      {ativos.length === 0 && inativos.length === 0 && !loading && (
        busca.trim()
          ? <EstadoVazio icone="🔍" titulo="Nenhum jogador encontrado" texto={`Nada para "${busca}". Confira a escrita ou limpe a busca.`} acaoLabel="Limpar busca" onAcao={()=>setBusca("")}/>
          : <EstadoVazio icone="👟" titulo={t("cadjogadores.vazio_titulo")}
              texto={t("cadjogadores.vazio_texto")}
              acaoLabel={!readOnly ? t("cadjogadores.cadastrar_primeiro") : null} onAcao={!readOnly ? abrirNovo : null}/>
      )}
      {ativos.length > 0 && (
        <TabelaJogadores grupo="Ativos" lista={sortData(ativos, _sk, _asc)}
          onEditar={abrirEditar} onInativar={inativar} onReativar={reativar} readOnly={readOnly} mapaPosJog={mapaPosJog}/>
      )}
      {inativos.length > 0 && (
        <TabelaJogadores grupo="Inativos" lista={sortData(inativos, _sk, _asc)}
          onEditar={abrirEditar} onInativar={inativar} onReativar={reativar} readOnly={readOnly} mapaPosJog={mapaPosJog}/>
      )}
      {modalColar && (
        <Modal title={t("cadjogadores.colar_titulo")} onClose={() => setModalColar(false)} size="lg">
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{t("cadjogadores.colar_texto")}</div>
            <textarea value={textoColar} onChange={e => setTextoColar(e.target.value)} rows={8}
              placeholder={t("cadjogadores.colar_ph")} aria-label={t("cadjogadores.colar_titulo")}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream,
                fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box", outline:"none", resize:"vertical" }}/>
            {nomesColados.length > 0 && (
              <>
                <div style={{ fontSize:12, color:C.dim }}>
                  {t("cadjogadores.colar_resumo", { novos: novosColados.length, duplicados: nomesColados.length - novosColados.length })}
                </div>
                <div style={{ maxHeight:220, overflowY:"auto", display:"flex", flexDirection:"column", gap:4 }}>
                  {nomesColados.map((item, i) => (
                    <div key={i} style={{ display:"flex", alignItems:"center", gap:8, fontSize:13,
                      color: item.duplicado ? C.dim : C.cream, textDecoration: item.duplicado ? "line-through" : "none",
                      background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, padding:"6px 10px" }}>
                      <span aria-hidden="true">{item.duplicado ? "⚠️" : "✅"}</span>
                      <span style={{ flex:1, minWidth:0, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.nome}</span>
                      {item.duplicado && <span style={{ fontSize:11, color:C.gold, flexShrink:0 }}>{t("cadjogadores.colar_duplicado")}</span>}
                    </div>
                  ))}
                </div>
              </>
            )}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:4 }}>
              <Btn variant="secondary" onClick={() => setModalColar(false)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvarColados} disabled={salvandoColar || !novosColados.length}>
                {salvandoColar ? t("comum.salvando") : t("cadjogadores.colar_salvar", { n: novosColados.length })}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {modal && (
        <Modal title={modal === "novo" ? t("cadjogadores.modal_novo") : t("cadjogadores.modal_editar")} onClose={() => setModal(null)} size="lg">
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <ImageUpload
              label={t("cadjogadores.foto")}
              value={form.foto_url||""}
              onUpload={url => set("foto_url", url)}
              bucket="jogadores"
              nomeArquivo={`jogador_${form.id_jogador||"novo_"+Date.now()}`}
            />
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
              <Input label={t("cadjogadores.lbl_apelido")} value={form.apelido||""} onChange={e => set("apelido", e.target.value)} />
            </div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={t("cadjogadores.camisa")} value={form.camisa||""} onChange={e => set("camisa", e.target.value)} />
              <Select label={t("cadjogadores.lbl_posicao")} value={form.id_posicao||""} onChange={e => set("id_posicao", e.target.value)}>
                <option value="">{t("comum.selecione")}</option>
                {(() => {
                  const idsComFilhas = new Set(posicoes.filter(p => p.id_posicao_pai).map(p => p.id_posicao_pai));
                  return posicoes
                    .filter(p => p.id_posicao_pai || !idsComFilhas.has(p.id_posicao))
                    .map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(t, p.nome)}</option>);
                })()}
              </Select>
              <Select label={t("cadjogadores.forca_sorteio")} value={form.forca||2} onChange={e => set("forca", e.target.value)}>
                <option value={1}>{NIVEIS_FORCA[1].estrelas} {t("cadjogadores.forca_nome_1")}</option>
                <option value={2}>{NIVEIS_FORCA[2].estrelas} {t("cadjogadores.forca_nome_2")}</option>
                <option value={3}>{NIVEIS_FORCA[3].estrelas} {t("cadjogadores.forca_nome_3")}</option>
                <option value={4}>{NIVEIS_FORCA[4].estrelas} {t("cadjogadores.forca_nome_4")}</option>
              </Select>
            </div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={t("cadjogadores.data_nascimento")} type="date" value={form.data_nascimento ? String(form.data_nascimento).split("T")[0] : ""} onChange={e => set("data_nascimento", e.target.value)} />
            </div>
            {posicoes.length === 0 && (
              <div style={{ fontSize:12, color:C.gold, marginTop:-4 }}>
                {t("cadjogadores.sem_posicao")}
              </div>
            )}
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={t("cadjogadores.lbl_telefone")} value={form.telefone||""} onChange={e => set("telefone", e.target.value)} />
              <Input label={t("cadjogadores.lbl_email")} type="email" value={form.email||""} onChange={e => set("email", e.target.value)} />
            </div>
            <Input label={t("cadjogadores.data_inicio")} type="date" value={form.data_inicio||""} onChange={e => set("data_inicio", e.target.value)} />
            <Input label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}


async function excluirCadastro({tabela,idCol,id,nome,show,reload,onMudou,confirmar,tr}) {
  // Confirmação estilizada (useConfirm), NÃO window.confirm: diálogo nativo é
  // dispensado em silêncio em webview/navegador automatizado e o botão parecia morto.
  if (!confirmar) { show(tr("comum.excluir_sem_confirmacao"), "error"); return; }
  const ok = await confirmar(tr("comum.excluir_confirma", { nome }), { perigoso:true, textoOk: tr("comum.excluir") });
  if (!ok) return;
  try {
    exigirLinhas(await api.delete(`${tabela}?${idCol}=eq.${id}`, { prefer:"return=representation" }),
      tr("comum.excluir_nao_excluido", { nome }));
    show(tr("comum.excluido_nome", { nome })); reload&&reload(); onMudou&&onMudou();
  } catch(e){
    const fk = /23503|foreign key|violates/i.test(e.message||"");
    show(fk ? tr("comum.excluir_com_historico", { nome })
            : tr("comum.excluir_erro", { nome, msg: e.message }), "error");
    reload&&reload();
  }
}

// ── CRUD ADVERSÁRIOS ──────────────────────────────────────────
function CrudAdversarios({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [busca, setBusca] = useState("");
  const _idTimeA = idTime; // recebido por prop (filtrado pelo usuário logado)
  const { data: adversarios, loading, reload } = useQuery(() => 
    _idTimeA ? api.get(`adversario?id_time=eq.${_idTimeA}&select=*,campo:id_campo(nome),cidade(nome,estado)&order=nome.asc`) : Promise.resolve([]),
    [_idTimeA]
  );
  const [_sk] = useState("nome"); const [_asc] = useState(true);
  const { data: campos }  = useQuery(() => _idTimeA ? api.get(`campo?id_time=eq.${_idTimeA}&select=*&order=nome.asc`) : Promise.resolve([]), [_idTimeA]);
  const [ufAdv, setUfAdv] = useState("RS");
  const { data: cidades } = useQuery(() => ufAdv ? api.get(`cidade?estado=eq.${ufAdv}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [ufAdv]);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImport() {
    setSaving(true);
    try {
      const id_time_val = idTime || null;
      const _resImp = await processarImportacao(resultadoImport._dados, async (row) => {
        const campo = (campos||[]).find(c => c.nome.toUpperCase() === String(row.campo||"").trim().toUpperCase());
        const body = { nome: String(row.nome||"").trim(), id_campo: campo?.id_campo||null, contato: row.contato||null, observacoes: row.observacoes||null, id_time: id_time_val };
        if (row.id_adversario) await api.patch(`adversario?id_adversario=eq.${row.id_adversario}`, body);
        else { const _criado = await api.post("adversario", body); row.id_adversario = (Array.isArray(_criado) ? _criado[0]?.id_adversario : _criado?.id_adversario) || row.id_adversario; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(t("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(t("comum.registros_importados", { n: resultadoImport._dados.length })); setResultadoImport(null); reload();
    } catch(e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  function abrirNovo() { setForm({ nome:"", id_campo:"", id_cidade:"", contato:"", observacoes:"" }); setModal("novo"); }
  function abrirEditar(a) { setForm({ ...a, id_campo: a.id_campo?String(a.id_campo):"", id_cidade: a.id_cidade?String(a.id_cidade):"" }); setModal(a); if (a.id_cidade) { api.get(`cidade?id_cidade=eq.${a.id_cidade}&select=estado&limit=1`).then(d => { if (d?.[0]?.estado) setUfAdv(d[0].estado); }).catch(()=>{}); } }

  async function salvar() {
    if (!form.nome?.trim()) { show(t("comum.nome_obrigatorio"), "error"); return; }
    if (form.contato && String(form.contato).trim()) {
      const c = String(form.contato).trim();
      const okContato = c.includes("@") ? emailValido(c) : telefoneValido(c);
      if (!okContato) { show(t(c.includes("@") ? "comum.email_invalido" : "comum.telefone_invalido"), "error"); return; }
    }
    setSaving(true);
    try {
      const body = { nome: form.nome.trim(), id_campo: form.id_campo?Number(form.id_campo):null, id_cidade: form.id_cidade?Number(form.id_cidade):null, contato: form.contato||null, observacoes: form.observacoes||null, id_time: idTime||null };
      if (modal === "novo") await api.post("adversario", body);
      else await api.patch(`adversario?id_adversario=eq.${form.id_adversario}`, body);
      show(t("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport
          onExportar={() => exportarExcel(
            (adversarios||[]).filter(a=>!a.data_fim).map(a => ({...a, campo: a.campo?.nome||""})),
            [
              { key:"id_adversario", label:"id",          width:8,  descricao:"NÃO altere. Vazio = novo." },
              { key:"nome",          label:"nome",        width:30, descricao:"Nome do adversário. OBRIGATÓRIO." },
              { key:"campo",         label:"campo",       width:30, descricao:"Nome exato do campo cadastrado." },
              { key:"contato",       label:"contato",     width:25, descricao:"Telefone ou nome do contato." },
              { key:"observacoes",   label:"observacoes", width:40, descricao:"Observações sobre o adversário." },
            ],
            "adversarios",
            ["- id preenchido = atualiza", "- id vazio = cria novo", "- Campo deve estar cadastrado"]
          )}
          onImportar={async (file) => {
            setLoadingImport("adversarios");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              rows.forEach((row, i) => {
                const linha = i + 2;
                const nome = String(row["nome"]||"").trim();
                if (!nome) { erros.push({ linha, mensagem: t("comum.campo_nome_obrigatorio") }); return; }
                const campoNome = String(row["campo"]||"").trim();
                if (campoNome && !(campos||[]).find(c => c.nome.toUpperCase() === campoNome.toUpperCase()))
                  erros.push({ linha, mensagem: t("cadadversarios.erro_campo_nao_encontrado", { campo: campoNome }) });
                const contatoImp = String(row["contato"]||"").trim();
                if (contatoImp && !(contatoImp.includes("@") ? emailValido(contatoImp) : telefoneValido(contatoImp)))
                  erros.push({ linha, mensagem: t(contatoImp.includes("@") ? "comum.email_invalido" : "comum.telefone_invalido") });
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_adversario).length, new: validos.filter(r=>!r.id_adversario).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="adversarios"}
        />
        {!readOnly && <Btn onClick={abrirNovo}>{t("cadadversarios.novo_btn")}</Btn>}
      </div>
      <Input placeholder={`🔍 ${t("comum.buscar_nome")}`} value={busca} onChange={e => setBusca(e.target.value)}
        aria-label={t("comum.buscar_lista")} style={{ maxWidth:320 }} />
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <Card style={{ padding:0, overflow:"hidden" }}>
        {(adversarios||[]).length === 0 && !loading && (
          <EstadoVazio icone="👥" titulo={t("cadadversarios.vazio_titulo")}
            texto={t("cadadversarios.vazio_texto")}
            acaoLabel={!readOnly ? t("cadadversarios.cadastrar") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:10, padding:(adversarios||[]).length?14:0 }}>
          {(sortData((adversarios||[]).filter(a => !busca.trim() || _semAcento(a.nome).includes(_semAcento(busca))), _sk, _asc)||[]).map((a) => {
            const inativo = !!a.data_fim;
            return (
              <Card key={a.id_adversario} style={{ padding:12, display:"flex", alignItems:"center", gap:13, opacity: inativo ? 0.6 : 1 }}>
                <div style={{ width:48, height:48, borderRadius:12, background:C.surf2, border:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, flexShrink:0 }}>🆚</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{a.nome}</span>
                    {a.cidade && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{a.cidade.nome}/{a.cidade.estado}</span>}
                    {inativo && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{t("comum.inativo")}</span>}
                  </div>
                  {(a.campo?.nome || a.contato) && (
                    <div style={{ display:"flex", gap:14, flexWrap:"wrap", marginTop:4, fontSize:12, color:C.dim }}>
                      {a.campo?.nome && <span>📍 {a.campo.nome}</span>}
                      {a.contato && <span>📞 {a.contato}</span>}
                    </div>
                  )}
                  {a.observacoes && <div style={{ fontSize:12, color:C.dim, marginTop:3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }} title={a.observacoes}>{a.observacoes}</div>}
                </div>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0 }} onClick={() => abrirEditar(a)}>{t("comum.editar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"adversario",idCol:"id_adversario",id:a.id_adversario,nome:a.nome,show,reload,confirmar,tr:t})}>{t("comum.excluir")}</Btn>}
              </Card>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? t("cadadversarios.modal_novo") : t("cadadversarios.modal_editar")} onClose={() => setModal(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Select label={t("cadadversarios.campo")} value={form.id_campo||""} onChange={e => set("id_campo", e.target.value)}>
              <option value="">{t("comum.selecione")}</option>
              {(campos||[]).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
            </Select>
            <Select label={t("comum.estado_uf")} value={ufAdv} onChange={e => { setUfAdv(e.target.value); set("id_cidade", ""); }}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <Select label={t("comum.cidade")} value={form.id_cidade||""} onChange={e => set("id_cidade", e.target.value)}>
              <option value="">{cidades === null ? t("comum.carregando") : t("comum.selecione")}</option>
              {(cidades||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
            </Select>
            <Input label={t("cadadversarios.contato")} value={form.contato||""} onChange={e => set("contato", e.target.value)} />
            <Input label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CRUD CAMPOS ───────────────────────────────────────────────
function CrudCampos({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [busca, setBusca] = useState("");
  const { data: campos, loading, reload } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=*,cidade(nome,estado)&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const [ufCampo, setUfCampo] = useState("RS");
  const { data: cidades } = useQuery(() => ufCampo ? api.get(`cidade?estado=eq.${ufCampo}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [ufCampo]);
  // Base nacional completa (para a planilha de referência e validação da importação por nome+UF)
  const [cidadesBR, setCidadesBR] = useState([]);
  useEffect(() => { carregarTodasCidades().then(setCidadesBR).catch(()=>{}); }, []);
  const [_sk] = useState("nome"); const [_asc] = useState(true);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImport() {
    setSaving(true);
    try {
      const _resImp = await processarImportacao(resultadoImport._dados, async (row) => {
        const cidadeNome = String(row.cidade||"").trim().toUpperCase();
        const ufRow = String(row.uf||"").trim().toUpperCase();
        let cidade = null;
        if (cidadeNome) {
          let cand = (cidadesBR||[]).filter(c => c.nome.toUpperCase() === cidadeNome);
          if (ufRow) cand = cand.filter(c => (c.estado||"").toUpperCase() === ufRow);
          cidade = cand[0] || null;
        }
        const body = { nome: String(row.nome||"").trim(), endereco: row.endereco||null, id_cidade: cidade?.id_cidade||null, id_time: idTime||null };
        if (row.id_campo) await api.patch(`campo?id_campo=eq.${row.id_campo}`, body);
        else { const _criado = await api.post("campo", body); row.id_campo = (Array.isArray(_criado) ? _criado[0]?.id_campo : _criado?.id_campo) || row.id_campo; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(t("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(t("comum.registros_importados", { n: resultadoImport._dados.length })); setResultadoImport(null); reload();
    } catch(e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  function abrirNovo() { setForm({ nome:"", endereco:"", id_cidade:"", observacoes:"" }); setModal("novo"); }
  function abrirEditar(c) { setForm({ ...c, id_cidade: c.id_cidade?String(c.id_cidade):"" }); setModal(c); if (c.id_cidade) { api.get(`cidade?id_cidade=eq.${c.id_cidade}&select=estado&limit=1`).then(d => { if (d?.[0]?.estado) setUfCampo(d[0].estado); }).catch(()=>{}); } }

  async function salvar() {
    if (!form.nome) { show(t("comum.nome_obrigatorio"), "error"); return; }
    if (form.link_local && !linkLocalValido(form.link_local)) { show(t("cadcampos.link_invalido"), "error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome, endereco: form.endereco||null, id_cidade: form.id_cidade?Number(form.id_cidade):null, link_local: form.link_local ? normalizarLink(form.link_local) : null, observacoes: form.observacoes||null, id_time: idTime||null };
      if (modal === "novo") await api.post("campo", body);
      else await api.patch(`campo?id_campo=eq.${form.id_campo}`, body);
      show(t("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport
          onExportar={() => exportarExcel(
            (campos||[]).map(c => ({...c, cidade: c.cidade ? `${c.cidade.nome}` : "", uf: c.cidade ? c.cidade.estado : ""})),
            [
              { key:"id_campo",  label:"id",       width:8,  descricao:"NÃO altere. Vazio = novo registro." },
              { key:"nome",      label:"nome",     width:30, descricao:"Nome do campo. OBRIGATÓRIO." },
              { key:"endereco",  label:"endereco", width:40, descricao:"Endereço do campo." },
              { key:"uf",        label:"uf",       width:8,  descricao:"Sigla do estado (ex: RS). Ajuda a localizar a cidade certa." },
              { key:"cidade",    label:"cidade",   width:25, descricao:"Nome oficial da cidade." },
            ],
            "campos",
            ["- id preenchido = atualiza", "- id vazio = cria novo", "- Preencha UF + cidade com o nome oficial da cidade para evitar ambiguidade (ex: duas cidades com o mesmo nome em estados diferentes)"]
          )}
          onImportar={async (file) => {
            setLoadingImport("campos");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              rows.forEach((row, i) => {
                const linha = i + 2;
                const nome = String(row["nome"]||"").trim();
                if (!nome) { erros.push({ linha, mensagem: t("comum.campo_nome_obrigatorio") }); return; }
                const cidadeNome = String(row["cidade"]||"").trim();
                const ufRow = String(row["uf"]||"").trim().toUpperCase();
                if (cidadeNome) {
                  // Valida contra a base NACIONAL (não só o UF do dropdown da tela).
                  let candidatos = (cidadesBR||[]).filter(c => c.nome.toUpperCase() === cidadeNome.toUpperCase());
                  if (ufRow) candidatos = candidatos.filter(c => (c.estado||"").toUpperCase() === ufRow);
                  if (candidatos.length === 0) {
                    erros.push({ linha, mensagem: t("cadcampos.erro_cidade_nao_encontrada", { cidade: cidadeNome, uf: ufRow ? ` (${ufRow})` : "" }) });
                  } else if (candidatos.length > 1) {
                    erros.push({ linha, mensagem: t("cadcampos.erro_cidade_ambigua", { cidade: cidadeNome }) });
                  }
                }
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_campo).length, new: validos.filter(r=>!r.id_campo).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="campos"}
        />
        {!readOnly && <Btn onClick={abrirNovo}>{t("cadcampos.novo_btn")}</Btn>}
      </div>
      <Input placeholder={`🔍 ${t("comum.buscar_nome")}`} value={busca} onChange={e => setBusca(e.target.value)}
        aria-label={t("comum.buscar_lista")} style={{ maxWidth:320 }} />
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <Card style={{ padding:0, overflow:"hidden" }}>
        {(campos||[]).length === 0 && !loading && (
          <EstadoVazio icone="📍" titulo={t("cadcampos.vazio_titulo")}
            texto={t("cadcampos.vazio_texto")}
            acaoLabel={!readOnly ? t("cadcampos.cadastrar") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:10, padding:(campos||[]).length?14:0 }}>
          {(sortData((campos||[]).filter(c => !busca.trim() || _semAcento(c.nome).includes(_semAcento(busca)) || _semAcento(c.cidade?.nome).includes(_semAcento(busca))), _sk, _asc)||[]).map((c) => {
            const inativo = !!c.data_fim;
            return (
              <Card key={c.id_campo} style={{ padding:12, display:"flex", alignItems:"center", gap:13, opacity: inativo ? 0.6 : 1 }}>
                <div style={{ width:48, height:48, borderRadius:12, background:C.surf2, border:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, flexShrink:0 }}>📍</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{c.nome}</span>
                    {c.cidade && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{c.cidade.nome}/{c.cidade.estado}</span>}
                    {inativo && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{t("comum.inativo")}</span>}
                  </div>
                  {c.endereco && <div style={{ fontSize:12, color:C.dim, marginTop:4 }}>{c.endereco}</div>}
                  {c.link_local && <a href={c.link_local} target="_blank" rel="noopener noreferrer" style={{ fontSize:12, color:C.gold, marginTop:4, display:"inline-block", textDecoration:"none" }}>🔗 {t("comum.abrir_mapa")}</a>}
                </div>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0 }} onClick={() => abrirEditar(c)}>{t("comum.editar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"campo",idCol:"id_campo",id:c.id_campo,nome:c.nome,show,reload,confirmar,tr:t})}>{t("comum.excluir")}</Btn>}
              </Card>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? t("cadcampos.modal_novo") : t("cadcampos.modal_editar")} onClose={() => setModal(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Input label={t("cadcampos.endereco")} value={form.endereco||""} onChange={e => set("endereco", e.target.value)} />
            <Input label={t("cadcampos.link_label")} value={form.link_local||""} onChange={e => set("link_local", e.target.value)} placeholder="https://maps.google.com/..." />
            <div style={{ fontSize:11, color:C.dim, marginTop:-4 }}>{t("cadcampos.link_dica")}</div>
            <Select label={t("comum.estado_uf")} value={ufCampo} onChange={e => { setUfCampo(e.target.value); set("id_cidade", ""); }}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <Select label={t("comum.cidade")} value={form.id_cidade||""} onChange={e => set("id_cidade", e.target.value)}>
              <option value="">{cidades === null ? t("comum.carregando") : t("comum.selecione")}</option>
              {(cidades||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
            </Select>
            <Input label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CRUD TIMES INTERNOS (turma fechada) ──────────────────────
// Times internos pertencem ao TIME (histórico plurianual). Só os
// sem data_fim aparecem ao montar um jogo do encontro. Tela isolada,
// usada apenas quando o time é do tipo turma fechada.
function CrudTimesInternos({ idTime, show, readOnly }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const { data: times, loading, reload } = useQuery(() => idTime ? api.get(`time_interno?id_time=eq.${idTime}&select=*&order=data_fim.asc.nullsfirst,nome.asc`) : Promise.resolve([]), [idTime]);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImport() {
    const dados = resultadoImport?._dados || [];
    setSaving(true);
    try {
      const _resImp = await processarImportacao(dados, async (row) => {
        const body = {
          nome: String(row["nome"]||"").trim(),
          cor: String(row["cor"]||"").trim() || null,
          data_inicio: row["data_inicio"] || null,
          data_fim: row["data_fim"] || null,
          observacao: String(row["observacao"]||"").trim() || null,
          id_time: idTime,
        };
        if (row["id"]) await api.patch(`time_interno?id_time_interno=eq.${row["id"]}`, body);
        else { const _criado = await api.post("time_interno", body); row["id"] = (Array.isArray(_criado) ? _criado[0]?.id_time_interno : _criado?.id_time_interno) || row["id"]; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(tr("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(tr("comum.importacao_concluida")); setResultadoImport(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }


  function abrirNovo() { setForm({ nome:"", cor:"#E8A020", data_inicio:"", data_fim:"", observacao:"" }); setModal("novo"); }
  function abrirEditar(ti) {
    setForm({
      ...ti,
      data_inicio: ti.data_inicio ? String(ti.data_inicio).split("T")[0] : "",
      data_fim:    ti.data_fim ? String(ti.data_fim).split("T")[0] : "",
      cor: ti.cor || "#E8A020",
      observacao: ti.observacao || "",
    });
    setModal(ti);
  }

  async function salvar() {
    if (!form.nome || !form.nome.trim()) { show(tr("comum.nome_obrigatorio"), "error"); return; }
    setSaving(true);
    try {
      const body = {
        nome: form.nome.trim(),
        cor: form.cor || null,
        data_inicio: form.data_inicio || null,
        data_fim: form.data_fim || null,
        observacao: form.observacao || null,
        id_time: idTime || null,
      };
      if (modal === "novo") await api.post("time_interno", body);
      else await api.patch(`time_interno?id_time_interno=eq.${form.id_time_interno}`, body);
      show(tr("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        {dialogo}
        <div style={{ fontSize:12, color:C.dim }}>{tr("timesint.descricao")}</div>
        <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
          <BotoesImportExport
            onExportar={() => exportarExcel(
              (times||[]),
              [
                { key:"id_time_interno", label:"id",          width:8,  descricao:tr("timesint.planilha_id_desc") },
                { key:"nome",            label:"nome",        width:25, descricao:tr("timesint.planilha_nome_desc") },
                { key:"cor",             label:"cor",         width:12, descricao:tr("timesint.planilha_cor_desc") },
                { key:"data_inicio",     label:"data_inicio", width:14, descricao:tr("timesint.planilha_inicio_desc") },
                { key:"data_fim",        label:"data_fim",    width:14, descricao:tr("timesint.planilha_fim_desc") },
                { key:"observacao",      label:"observacao",  width:30, descricao:tr("timesint.planilha_obs_desc") },
              ],
              tr("timesint.arquivo"),
              [tr("timesint.planilha_inst1"), tr("timesint.planilha_inst2"), tr("timesint.planilha_inst3")]
            )}
            onImportar={async (file) => {
              setLoadingImport("ti");
              try {
                const rows = await lerExcel(file);
                const erros = []; const validos = [];
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  if (!String(row["nome"]||"").trim()) { erros.push({ linha, mensagem: tr("comum.campo_nome_obrigatorio") }); return; }
                  validos.push(row);
                });
                setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r["id"]).length, new: validos.filter(r=>!r["id"]).length }, _dados: validos });
              } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
            }}
            loadingImport={loadingImport==="ti"}
          />
          {!readOnly && <Btn onClick={abrirNovo}>{tr("timesint.novo_btn")}</Btn>}
        </div>
      </div>
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <Card style={{ padding:0, overflow:"hidden" }}>
        {(times||[]).length === 0 && !loading && (
          <EstadoVazio icone="🎽" titulo={tr("timesint.vazio_titulo")}
            texto={tr("timesint.vazio_texto")}
            acaoLabel={!readOnly ? tr("timesint.cadastrar_btn") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:10, padding:(times||[]).length?14:0 }}>
          {(times||[]).map((ti) => {
            const inativo = !!ti.data_fim;
            return (
              <Card key={ti.id_time_interno} style={{ padding:12, display:"flex", alignItems:"center", gap:13, opacity: inativo ? 0.6 : 1 }}>
                {/* Avatar na cor real do time interno */}
                <div style={{ width:48, height:48, borderRadius:"50%", background:ti.cor||C.surf2, border:`2px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, flexShrink:0 }}>🎽</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{ti.nome}</span>
                    {inativo
                      ? <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{tr("timesint.encerrado")}</span>
                      : <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.win+"22", color:C.win, border:`1px solid ${C.win}` }}>{tr("comum.ativo")}</span>}
                  </div>
                  <div style={{ fontSize:12, color:C.dim, marginTop:4 }}>
                    {inativo
                      ? `${ti.data_inicio ? fmtDataParede(ti.data_inicio) : "—"} — ${fmtDataParede(ti.data_fim)}`
                      : (ti.data_inicio ? tr("timesint.desde_data", { data: fmtDataParede(ti.data_inicio) }) : "—")}
                  </div>
                </div>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0 }} onClick={() => abrirEditar(ti)}>{tr("comum.editar")}</Btn>}
                {!readOnly && !ti.data_fim && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={async()=>{ if(!(await confirmar(tr("timesint.encerrar_confirma", { nome: ti.nome }), { perigoso:true, textoOk:tr("timesint.encerrar") })))return; try{ exigirLinhas(await api.patch(`time_interno?id_time_interno=eq.${ti.id_time_interno}`,{data_fim:hojeLocalYMD()}), tr("timesint.encerrar_erro_sem_permissao")); show(tr("timesint.encerrado_msg")); reload(); }catch(e){ show(tr("timesint.encerrar_erro", { msg: e.message }),"error"); } }}>{tr("timesint.encerrar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"time_interno",idCol:"id_time_interno",id:ti.id_time_interno,nome:ti.nome,show,reload,confirmar,tr})}>{tr("comum.excluir")}</Btn>}
              </Card>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? tr("timesint.modal_novo") : tr("timesint.modal_editar")} onClose={() => setModal(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={tr("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} placeholder={tr("timesint.nome_placeholder")} />
            <div>
              <label style={{ display:"block", fontSize:12, color:C.dim, marginBottom:6 }}>{tr("timesint.cor")}</label>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <input type="color" aria-label={tr("timesint.cor_aria")} value={form.cor||"#E8A020"} onChange={e => set("cor", e.target.value)} style={{ width:48, height:38, border:`1px solid ${C.border}`, borderRadius:8, background:C.surf2, cursor:"pointer" }} />
                <Input value={form.cor||""} onChange={e => set("cor", e.target.value)} placeholder="#E8A020" style={{ flex:1 }} />
              </div>
            </div>
            <Input label={tr("timesint.data_inicio")} type="date" value={form.data_inicio||""} onChange={e => set("data_inicio", e.target.value)} />
            <Input label={tr("timesint.encerrado_em_label")} type="date" value={form.data_fim||""} onChange={e => set("data_fim", e.target.value)} />
            <Input label={tr("comum.observacao")} value={form.observacao||""} onChange={e => set("observacao", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" onClick={() => setModal(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── ENCONTROS (turma fechada) ────────────────────────────────
// Lista de encontros (como a lista de partidas) → abre a ficha do dia.
// A ficha tem: jogos do rodízio (placar entre times internos) +
// estatísticas agregadas por jogador no dia + validações.
function ListaEncontros({ idTime, temporada, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [encontroSel, setEncontroSel] = useState(null);
  const [novo, setNovo] = useState(false);
  const { data: encontros, loading, reload } = useQuery(
    () => temporada?.id_temporada
      ? api.get(`encontro?id_temporada=eq.${temporada.id_temporada}&select=*,campo:id_campo(nome)&order=data.desc`)
      : Promise.resolve([]),
    [temporada]
  );
  const { data: lavagens } = useQuery(    () => temporada?.id_temporada
      ? api.get(`vw_turma_lavagens?id_temporada=eq.${temporada.id_temporada}&select=*&order=lavagens.desc`)
      : Promise.resolve([]),
    [temporada]
  );
  const { data: jogadoresLista } = useQuery(
    () => idTime ? api.get(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&select=id_jogador,nome,apelido`) : Promise.resolve([]),
    [idTime]
  );
  const nomeResponsavel = (id) => {
    if (!id) return null;
    const j = (jogadoresLista||[]).find(x => x.id_jogador === id);
    return j ? (j.apelido || j.nome) : null;
  };

  if (!temporada) return <Card><div style={{ padding:20, color:C.dim }}>{tr("encontro.sem_temporada")}</div></Card>;
  if (encontroSel || novo) {
    return <FichaEncontro idTime={idTime} temporada={temporada} encontro={encontroSel} show={show} readOnly={readOnly}
             onVoltar={() => { setEncontroSel(null); setNovo(false); reload(); }} />;
  }
  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <div style={{ fontSize:12, color:C.dim }}>{tr("encontro.lista_desc", { temporada: temporada.nome || "" })}</div>
        {!readOnly && <Btn onClick={() => setNovo(true)}>{tr("encontro.novo_btn")}</Btn>}
      </div>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {[tr("comum.data"),tr("comum.local"),tr("encontro.col_jogos"),tr("encontro.col_lavagem"),tr("encontro.col_situacao"),""].map((h,hi) => <th key={hi} style={{ padding:"10px 14px", textAlign:"left", fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {(encontros||[]).map((e,i) => (
              <tr key={e.id_encontro} style={{ background: i%2===0?C.surface:C.bg, cursor:"pointer" }} onClick={() => setEncontroSel(e)} tabIndex={0} aria-label={tr("encontro.abrir_aria", { data: fmtData(e.data) })} onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setEncontroSel(e); } }}>
                <td className="td-titulo" style={{ padding:"11px 14px", fontWeight:700, whiteSpace:"nowrap" }}>{fmtData(e.data)} {fmtHora(e.data)}</td>
                <td data-label={tr("comum.local")} style={{ padding:"11px 14px", color:C.dim, fontSize:12 }}>{e.campo?.nome || "—"}</td>
                <td data-label={tr("encontro.col_jogos")} style={{ padding:"11px 14px", color:C.dim, fontSize:12 }}>{e._njogos != null ? e._njogos : ""}</td>
                <td data-label={tr("encontro.col_lavagem")} style={{ padding:"11px 14px", color:C.dim, fontSize:12 }}>{nomeResponsavel(e.id_responsavel_lavagem) || "—"}</td>
                <td data-label={tr("encontro.col_situacao")} style={{ padding:"11px 14px", fontSize:12 }}>
                  {e.status === "pendente_conferencia"
                    ? <span style={{ background:C.gold+"22", color:C.gold, fontWeight:700, padding:"2px 8px", borderRadius:5, fontSize:11 }}>{tr("encontro.pendente_conferencia")}</span>
                    : <span style={{ color:C.win }}>OK</span>}
                </td>
                <td className="td-acoes" style={{ padding:"11px 14px" }}><Btn variant="secondary" style={{ fontSize:11, padding:"5px 10px" }} onClick={(ev) => { ev.stopPropagation(); setEncontroSel(e); }}>{tr("encontro.abrir")}</Btn></td>
              </tr>
            ))}
            {(encontros||[]).length === 0 && (
              <tr><td className="td-vazio" colSpan={6} style={{ padding:"20px 14px", textAlign:"center", color:C.dim, fontSize:13 }}>{tr("encontro.nenhum")}</td></tr>
            )}
          </tbody>
        </table></div>
      </Card>

      {(lavagens||[]).length > 0 && (
        <Card style={{ padding:0, overflow:"hidden" }}>
          <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`, fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase", letterSpacing:"0.06em" }}>{tr("encontro.ranking_lavagens")}</div>
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {["#",tr("comum.jogador"),tr("encontro.col_lavagens")].map((h,i) => <th key={i} style={{ padding:"8px 12px", textAlign:i===0?"center":"left", fontSize:10, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {(lavagens||[]).map((j,i) => (
                <tr key={j.id_jogador} style={{ borderBottom:`1px solid ${C.border}` }}>
                  <td style={{ padding:"8px 12px", textAlign:"center", fontWeight:800, color:C.gold }}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":(i+1)}</td>
                  <td style={{ padding:"8px 12px", fontWeight:700 }}>{j.apelido || j.nome}</td>
                  <td style={{ padding:"8px 12px" }}>{j.lavagens}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}

// Gera/exibe o link público de confirmação de presença (encontro/evento/partida).
// Reutilizável: recebe tipo, idRef, idTime e a data (para definir expiração).
function LinkConfirmacao({ tipo, idRef, idTime, dataRef, show, embutido, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  // Busca TODOS os links deste item (pode haver duplicado antigo): o vigente é
  // o mais recente, mas as respostas de qualquer um deles contam na lista.
  const { data: links, reload } = useQuery(
    () => (tipo && idRef) ? api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=*&order=id_link.desc`) : Promise.resolve([]),
    [tipo, idRef]
  );
  const [gerando, setGerando] = useState(false);
  const [revogando, setRevogando] = useState(false);
  const link = links?.[0];
  const idsLinks = (links || []).map(l => l.id_link).filter(Boolean);
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/confirmar?t=` : "/confirmar?t=";

  async function gerar() {
    setGerando(true);
    try {
      const token = (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g,"") : (Math.random().toString(36).slice(2)+Date.now().toString(36)+Math.random().toString(36).slice(2)));
      const expira = dataRef && dataParede(dataRef) ? new Date(dataParede(dataRef).getTime() + 16*24*60*60*1000).toISOString() : null; // 16 dias após a data (1 dia original + 15 dias para ajustes pós-jogo)
      exigirLinhas(await api.post("link_confirmacao", { token, tipo, id_ref: idRef, id_time: idTime, expira_em: expira }), tr("link.erro_criar"));
      show(tr("link.gerado")); reload();
    } catch (e) { show(tr("link.erro_gerar", { erro: e.message }), "error"); } finally { setGerando(false); }
  }
  function copiar() {
    const url = urlBase + link.token;
    if (navigator?.clipboard) navigator.clipboard.writeText(url).then(() => show(tr("link.copiado"))).catch(() => show(tr("link.erro_copiar"),"error"));
    else show(tr("link.copie_manual"),"error");
  }
  async function revogar() {
    if (!(await confirmar(tr("link.revogar_confirmar"), { perigoso:true, textoOk:tr("link.revogar_btn") }))) return;
    setRevogando(true);
    try {
      const novo = (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g,"") : (Math.random().toString(36).slice(2)+Date.now().toString(36)));
      exigirLinhas(await api.patch(`link_confirmacao?id_link=eq.${link.id_link}`, { token:novo }),
        tr("link.erro_revogar_sem_permissao"));
      show(tr("link.revogado"));
      reload(); reloadConfs();
    } catch(e) { show(tr("link.erro_revogar", { erro: e.message }), "error"); }
    finally { setRevogando(false); }
  }
  // Respostas do link: select=* sem embed/ordenação por coluna incerta e SEM
  // engolir erro — antes qualquer falha virava [] e a lista sumia em silêncio.
  const { data: confsLink, error: erroConfs, loading: carregandoConfs, reload: reloadConfs } = useQuery(
    () => idsLinks.length ? api.get(`confirmacao_presenca?id_link=in.(${idsLinks.join(",")})&select=*`) : Promise.resolve([]),
    [idsLinks.join(",")]
  );
  const idsJogadores = [...new Set((confsLink || []).map(c => c.id_jogador).filter(Boolean))];
  const { data: jogadoresConfs } = useQuery(
    () => idsJogadores.length ? api.get(`jogador?id_jogador=in.(${idsJogadores.join(",")})&select=id_jogador,nome,apelido`) : Promise.resolve([]),
    [idsJogadores.join(",")]
  );
  const nomeJogador = (id) => { const j = (jogadoresConfs || []).find(x => String(x.id_jogador) === String(id)); return j?.apelido || j?.nome || null; };
  // Última resposta de cada pessoa (jogador ou convidado pelo nome).
  const respostas = (() => {
    const porPessoa = {};
    [...(confsLink || [])].sort((a,b) => (a.id_confirmacao||0) - (b.id_confirmacao||0)).forEach(c => {
      const chave = c.id_jogador ? `j${c.id_jogador}` : `c${String(c.nome_convidado || c.nome || "").trim().toLowerCase()}`;
      porPessoa[chave] = c;
    });
    return Object.values(porPessoa);
  })();
  const rotulo = (c) => c.id_jogador
    ? (nomeJogador(c.id_jogador) || tr("link.jogador"))
    : `${c.nome_convidado || c.nome || tr("link.convidado")} ${tr("link.convidado_tag")}`;
  const grupos = [
    { status:"vou",     titulo:tr("link.vao"),     cor:C.win },
    { status:"talvez",  titulo:tr("link.talvez"),  cor:C.gold },
    { status:"nao_vou", titulo:tr("link.nao_vao"), cor:C.loss },
  ].map(g => ({ ...g, lista: respostas.filter(c => c.status === g.status) }));

  const Wrap = embutido ? "div" : Card;
  return (
    <Wrap style={embutido ? {} : { background:C.surf2 }}>
      {dialogo}
      <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:10 }}>{tr("link.titulo")}</div>
      {!link ? (
        readOnly
          ? <div style={{ fontSize:13, color:C.dim }}>{tr("link.nenhum")}</div>
          : (
            <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
              <div style={{ fontSize:13, color:C.dim, flex:1, minWidth:180 }}>{tr("link.gerar_desc")}</div>
              <Btn onClick={gerar} disabled={gerando}>{gerando ? tr("link.gerando") : tr("link.gerar_btn")}</Btn>
            </div>
          )
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
          {!readOnly && (
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <input readOnly value={urlBase + link.token} onFocus={e => e.target.select()}
                style={{ flex:1, minWidth:200, background:C.bg, border:`1px solid ${C.border}`, borderRadius:6, color:C.cream, fontSize:12, padding:"8px 10px", fontFamily:"monospace" }} />
              <Btn onClick={copiar}>{tr("link.copiar")}</Btn>
              <Btn variant="secondary" style={{color:C.loss}} onClick={revogar} disabled={revogando}>{revogando ? tr("link.revogando") : tr("link.revogar_btn")}</Btn>
            </div>
          )}
          {/* Presença confirmada pelo link — sempre visível na ficha */}
          <div style={{ fontSize:12, color:C.dim, lineHeight:1.7 }}>
            <b style={{ color:C.cream }}>{tr(respostas.length === 1 ? "link.presenca_sing" : "link.presenca_plur", { n: respostas.length })}</b><br/>
            {erroConfs ? (
              <span role="alert" style={{ color:C.loss }}>{tr("link.erro_respostas", { erro: erroConfs })} <button onClick={reloadConfs} style={{ background:"none", border:"none", color:C.gold, cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:700, padding:0 }}>{tr("link.tentar_novo")}</button></span>
            ) : carregandoConfs && !confsLink ? tr("link.carregando_respostas")
            : respostas.length === 0 ? tr("link.nenhuma_resposta")
            : grupos.filter(g => g.lista.length > 0).map(g => (
                <span key={g.status}><b style={{color:g.cor}}>{g.titulo} ({g.lista.length}):</b> {g.lista.map(rotulo).join(", ")}<br/></span>
              ))}
          </div>
          <div style={{ fontSize:11, color:C.dim }}>
            {link.expira_em ? tr("link.expira", { data: `${new Date(link.expira_em).toLocaleDateString(localeAtual(idioma))} ${new Date(link.expira_em).toLocaleTimeString(localeAtual(idioma),{hour:"2-digit",minute:"2-digit"})}` }) : tr("link.sem_expiracao")} {tr("link.qualquer_pessoa")}
          </div>
        </div>
      )}
    </Wrap>
  );
}

// ── SORTEIO DE TIMES (turma fechada) ──────────────────────────
// Distribui jogadores entre os times internos escolhidos, equilibrando
// POSIÇÃO e FORÇA juntas. Posição/força podem ser ajustadas só para o
// encontro (sem alterar o cadastro). Algoritmo validado em testes.

// Resolve o grupo de posição (id do pai, ou o próprio) e a ordem do grupo.
function grupoDaPosicao(idPosicao, mapaPos) {
  const p = mapaPos[idPosicao];
  if (!p) return { grupo: 0, ordem: 999 };
  const temPai = !!p.id_posicao_pai;
  const grupo = temPai ? p.id_posicao_pai : idPosicao;
  let ordem;
  if (temPai) ordem = (mapaPos[p.id_posicao_pai]?.ordem != null) ? mapaPos[p.id_posicao_pai].ordem : 999;
  else ordem = (p.ordem != null) ? p.ordem : 999;
  return { grupo, ordem };
}

// jogadores: [{id_jogador, nome, grupo, forca}] já resolvidos
// nTimes: quantidade de times. Retorna array de arrays de id_jogador.
function sortearTimes(jogadores, nTimes) {
  const times = Array.from({ length: nTimes }, () => []);
  // ordena por grupo (ordem) e dentro do grupo por força desc, com embaralhamento
  const baralhado = [...jogadores].sort(() => Math.random() - 0.5);
  baralhado.sort((a, b) => (a.ordemGrupo - b.ordemGrupo) || (b.forca - a.forca));
  for (const jog of baralhado) {
    // custo ponderado: posição (peso 3) + força (peso 1) + total (peso 0.5)
    let alvo = 0, menor = Infinity;
    for (let i = 0; i < nTimes; i++) {
      const qtdGrupo = times[i].filter(x => x.grupo === jog.grupo).length;
      const somaForca = times[i].reduce((s, x) => s + x.forca, 0);
      const custo = qtdGrupo * 3 + somaForca * 1.0 + times[i].length * 0.5;
      if (custo < menor) { menor = custo; alvo = i; }
    }
    times[alvo].push(jog);
  }
  // ajuste fino: trocas que reduzem a diferença de força mantendo a posição
  for (let iter = 0; iter < 50; iter++) {
    const forcas = times.map(eq => eq.reduce((s, x) => s + x.forca, 0));
    let maxi = 0, mini = 0;
    forcas.forEach((f, i) => { if (f > forcas[maxi]) maxi = i; if (f < forcas[mini]) mini = i; });
    if (forcas[maxi] - forcas[mini] <= 1) break;
    let troca = null, melhorDif = forcas[maxi] - forcas[mini];
    for (const a of times[maxi]) for (const b of times[mini]) {
      if (a.grupo === b.grupo && a.forca > b.forca) {
        const nd = Math.abs((forcas[maxi] - a.forca + b.forca) - (forcas[mini] - b.forca + a.forca));
        if (nd < melhorDif) { melhorDif = nd; troca = [a, b]; }
      }
    }
    if (!troca) break;
    const [a, b] = troca;
    times[maxi] = times[maxi].filter(x => x !== a); times[maxi].push(b);
    times[mini] = times[mini].filter(x => x !== b); times[mini].push(a);
  }
  return times;
}

function SorteioTimes({ idEncontro, idTime, timesInternos, jogadores, posicoes, parts, reloadParts, encontro, reloadEncontro, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [aberto, setAberto] = useState(false);
  const [passo, setPasso] = useState("config"); // config | ajuste | resultado
  const [fonte, setFonte] = useState("presenca"); // presenca | todos
  const [timesEscolhidos, setTimesEscolhidos] = useState([]); // ids de time_interno
  const [selecionados, setSelecionados] = useState({}); // id_jogador -> bool
  const [ajustes, setAjustes] = useState({}); // id_jogador -> {forca, id_posicao}
  const [resultado, setResultado] = useState(null); // [{id_time_interno, jogadores:[...]}]
  const [salvando, setSalvando] = useState(false);
  const [ajustadoManual, setAjustadoManual] = useState(false);
  const [prontoShare, setProntoShare] = useState(null); // {arquivo, texto} para compartilhar o card

  const mapaPos = useMemo(() => { const m = {}; (posicoes||[]).forEach(p => { m[p.id_posicao] = p; }); return m; }, [posicoes]);
  const mapaJog = useMemo(() => { const m = {}; (jogadores||[]).forEach(j => { m[j.id_jogador] = j; }); return m; }, [jogadores]);
  const mapaTI = useMemo(() => { const m = {}; (timesInternos||[]).forEach(ti => { m[ti.id_time_interno] = ti; }); return m; }, [timesInternos]);

  // jogadores candidatos conforme a fonte
  const candidatos = useMemo(() => {
    if (fonte === "presenca") {
      return (parts || []).map(p => mapaJog[p.id_jogador]).filter(Boolean);
    }
    return jogadores || [];
  }, [fonte, parts, jogadores, mapaJog]);

  // inicia seleção: todos marcados por padrão
  function abrir() {
    const sel = {};
    candidatos.forEach(j => { sel[j.id_jogador] = true; });
    setSelecionados(sel);
    setTimesEscolhidos((timesInternos || []).slice(0, 2).map(ti => ti.id_time_interno));
    setAjustes({});
    setResultado(null);
    setPasso("config");
    setAberto(true);
  }

  function forcaDe(idJog) {
    if (ajustes[idJog]?.forca != null) return ajustes[idJog].forca;
    return mapaJog[idJog]?.forca || 2;
  }
  function posicaoDe(idJog) {
    if (ajustes[idJog]?.id_posicao != null) return ajustes[idJog].id_posicao;
    return mapaJog[idJog]?.id_posicao || null;
  }

  function executarSorteio() {
    const ativos = candidatos.filter(j => selecionados[j.id_jogador]);
    if (ativos.length < timesEscolhidos.length) { show(tr("encontro.sorteio_poucos_jogadores"), "error"); return; }
    if (timesEscolhidos.length < 2) { show(tr("encontro.sorteio_min_times"), "error"); return; }
    const prep = ativos.map(j => {
      const idPos = posicaoDe(j.id_jogador);
      const g = grupoDaPosicao(idPos, mapaPos);
      return { id_jogador: j.id_jogador, nome: j.apelido || j.nome, grupo: g.grupo, ordemGrupo: g.ordem, forca: forcaDe(j.id_jogador) };
    });
    const sorteado = sortearTimes(prep, timesEscolhidos.length);
    setResultado(timesEscolhidos.map((idTI, i) => ({ id_time_interno: idTI, jogadores: sorteado[i] })));
    setAjustadoManual(false);
    setPasso("resultado");
  }

  // troca manual: move um jogador de um time para outro (marca como ajustado)
  function moverJogador(idJog, deTI, paraTI) {
    setAjustadoManual(true);
    setResultado(prev => prev.map(eq => {
      if (eq.id_time_interno === deTI) return { ...eq, jogadores: eq.jogadores.filter(j => j.id_jogador !== idJog) };
      if (eq.id_time_interno === paraTI) { const j = prev.find(x => x.id_time_interno === deTI).jogadores.find(x => x.id_jogador === idJog); return { ...eq, jogadores: [...eq.jogadores, j] }; }
      return eq;
    }));
  }

  // grava: preenche id_time_interno em cada encontro_participacao; cria participações que faltam
  async function salvar() {
    setSalvando(true);
    try {
      const partPorJog = {}; (parts || []).forEach(p => { partPorJog[p.id_jogador] = p; });
      for (const time of resultado) {
        for (const jog of time.jogadores) {
          const existente = partPorJog[jog.id_jogador];
          if (existente) {
            await api.patch(`encontro_participacao?id_encontro_part=eq.${existente.id_encontro_part}`, { id_time_interno: time.id_time_interno });
          } else {
            await api.post("encontro_participacao", { id_encontro: idEncontro, id_jogador: jog.id_jogador, id_time_interno: time.id_time_interno, gols:0, assistencias:0, gols_contra:0, cartao_amarelo:0, cartao_vermelho:0 });
          }
        }
      }
      await api.patch(`encontro?id_encontro=eq.${idEncontro}`, { times_ajustados_manual: !!ajustadoManual });
      show(ajustadoManual ? tr("encontro.sorteio_salvo_manual") : tr("encontro.sorteio_salvo"), "success");
      reloadParts && reloadParts();
      reloadEncontro && reloadEncontro();
      setAberto(false);
    } catch (e) { show(tr("encontro.sorteio_erro_salvar", { msg: e.message||e }), "error"); }
    finally { setSalvando(false); }
  }

  // Desenha o card "Times do dia" e prepara para compartilhar
  // Reconstrói os times já salvos (a partir dos parts com id_time_interno)
  const timesSalvos = useMemo(() => {
    const comTime = (parts || []).filter(p => p.id_time_interno);
    if (!comTime.length) return null;
    const porTime = {};
    comTime.forEach(p => {
      const fdia = p.forca_dia != null ? p.forca_dia : (mapaJog[p.id_jogador]?.forca || 2);
      (porTime[p.id_time_interno] = porTime[p.id_time_interno] || []).push({
        id_jogador: p.id_jogador,
        nome: p.jogador?.apelido || p.jogador?.nome || tr("comum.jogador"),
        forca: fdia,
      });
    });
    const ids = Object.keys(porTime).map(Number);
    if (ids.length < 1) return null;
    return ids.map(id => ({ id_time_interno: id, jogadores: porTime[id] }));
  }, [parts, mapaJog]);

  async function prepararCard(timesParaCard) {
    try {
      const W = 1080, H = 1350;
      await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      const BG="#0B3D2E", SURF="#174D36", GOLD="#E8A020", CREAM="#F0E8D0", DIM="#8FAF9A", BORDER="#1F5C3E";
      const grad = ctx.createLinearGradient(0,0,0,H);
      grad.addColorStop(0,"#0B3D2E"); grad.addColorStop(1,"#15402C");
      ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);
      // logo no topo (com borda dourada e sombra) + título
      desenharLogoCard(ctx, _logoCache, W/2, 110, 64, "⚽");
      ctx.textAlign = "center";
      ctx.fillStyle = GOLD; ctx.font = "900 60px Arial";
      ctx.fillText(tr("encontro.card_times_dia"), W/2, 245);
      ctx.fillStyle = DIM; ctx.font = "28px Arial";
      ctx.fillText(tr("encontro.card_sorteio_sub"), W/2, 288);
      // colunas dos times (até 2 lado a lado; se 3+, empilha)
      const times = timesParaCard || resultado || [];
      const nCols = Math.min(times.length, 2);
      const colW = (W - 120) / nCols;
      const startY = 350;
      times.forEach((time, idx) => {
        const ti = mapaTI[time.id_time_interno];
        const col = idx % nCols;
        const row = Math.floor(idx / nCols);
        const x = 60 + col * colW;
        const y = startY + row * 520;
        // caixa
        ctx.fillStyle = SURF; ctx.strokeStyle = ti?.cor || GOLD; ctx.lineWidth = 4;
        const bw = colW - 20;
        ctx.fillRect(x, y, bw, 480);
        ctx.strokeRect(x, y, bw, 480);
        // ajusta um texto para caber numa largura (encolhe fonte, depois trunca com …)
        const caber = (txt, base, maxW, weight="") => {
          let s = base; ctx.font = `${weight}${s}px Arial`;
          while (ctx.measureText(txt).width > maxW && s > 15) { s--; ctx.font = `${weight}${s}px Arial`; }
          if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
          return txt;
        };
        // nome do time (cabe na caixa)
        ctx.fillStyle = ti?.cor || GOLD; ctx.textAlign = "center";
        ctx.fillText(caber(ti?.nome || tr("encontro.card_time"), 40, bw - 30, "800 "), x + bw/2, y + 56);
        // jogadores (apelido de preferência; nome truncado pra não vazar)
        ctx.fillStyle = CREAM; ctx.textAlign = "left";
        const cabemNaCaixa = Math.floor((470 - 110) / 42); // quantos cabem antes de estourar a caixa
        time.jogadores.forEach((j, i) => {
          const jy = y + 110 + i * 42;
          if (i < cabemNaCaixa - (time.jogadores.length > cabemNaCaixa ? 1 : 0)) {
            const nomeJ = (j.apelido || j.nome || "").trim();
            ctx.fillText("• " + caber(nomeJ, 30, bw - 60), x + 30, jy);
          }
        });
        // se sobraram jogadores além do que cabe, indica "+N"
        const cabemReal = cabemNaCaixa - (time.jogadores.length > cabemNaCaixa ? 1 : 0);
        if (time.jogadores.length > cabemReal) {
          ctx.fillStyle = DIM; ctx.font = "italic 26px Arial"; ctx.textAlign = "left";
          ctx.fillText(tr(time.jogadores.length - cabemReal === 1 ? "encontro.card_mais_jogadores_sing" : "encontro.card_mais_jogadores_plur", { n: time.jogadores.length - cabemReal }), x + 30, y + 110 + cabemReal * 42);
        }
      });
      // selo de ajuste manual (causa intriga)
      const mostrarSelo = ajustadoManual || (timesParaCard && encontro?.times_ajustados_manual);
      if (mostrarSelo) {
        ctx.fillStyle = GOLD; ctx.font = "italic 26px Arial"; ctx.textAlign = "center";
        ctx.fillText(tr("encontro.card_ajustados_manual"), W/2, H - 120);
      }
      // rodapé
      ctx.fillStyle = DIM; ctx.font = "26px Arial"; ctx.textAlign = "center";
      ctx.fillText(tr("encontro.card_gostou"), W/2, H - 70);
      ctx.fillText(tr("encontro.card_nao_gostou"), W/2, H - 38);

      const blob = await gerarBlobCard(canvas);
      if (!blob) throw new Error(tr("link.erro_imagem"));
      let arquivo = null;
      try { arquivo = new File([blob], `${tr("encontro.arquivo_times_dia")}.png`, { type: "image/png" }); } catch (e) { arquivo = null; }
      const texto = tr("encontro.card_texto_compartilhar");
      if (podeCompartilharArquivo(arquivo)) {
        setProntoShare({ arquivo, blob, texto });
      } else {
        baixarBlob(blob, `${tr("encontro.arquivo_times_dia")}.png`);
        show(tr("encontro.card_imagem_baixada"), "success");
      }
    } catch (e) { show(tr("link.erro_imagem"), "error"); }
  }

  async function compartilharCardAgora() {
    if (!prontoShare) return;
    try { await navigator.share({ files: [prontoShare.arquivo], text: prontoShare.texto }); }
    catch (e) {
      if (e && e.name === "AbortError") return; // cancelou: mantém o modal
      try { if (prontoShare.blob) baixarBlob(prontoShare.blob, `${tr("encontro.arquivo_times_dia")}.png`); show(tr("encontro.card_sem_compartilhar"), "success"); }
      catch (e2) { show(tr("link.erro_imagem"), "error"); }
    }
    setProntoShare(null);
  }

  if (readOnly) return null;

  return (
    <>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", justifyContent:"flex-end" }}>
        {timesSalvos && <Btn variant="secondary" onClick={() => prepararCard(timesSalvos)} style={{ fontSize:13, padding:"8px 16px", borderColor:"#25D366", color:"#25D366" }}>{tr("encontro.reenviar_whatsapp")}</Btn>}
        <Btn onClick={abrir} disabled={!(timesInternos||[]).length} style={{ fontSize:13, padding:"8px 16px" }}>{tr("encontro.sortear_times_btn")}</Btn>
      </div>
      {aberto && (
        <Modal title={tr("encontro.sortear_times_btn")} onClose={() => setAberto(false)}>
          {passo === "config" && (
            <div>
              <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>{tr("encontro.sorteio_de_onde")}</div>
              <div style={{ display:"flex", gap:8, marginBottom:18 }}>
                <Btn variant={fonte==="presenca"?"primary":"secondary"} onClick={() => { setFonte("presenca"); }} style={{ flex:1, fontSize:13 }}>{tr("encontro.fonte_presenca")}</Btn>
                <Btn variant={fonte==="todos"?"primary":"secondary"} onClick={() => { setFonte("todos"); }} style={{ flex:1, fontSize:13 }}>{tr("encontro.fonte_todos")}</Btn>
              </div>

              <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>{tr("encontro.quais_times")}</div>
              <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:18 }}>
                {(timesInternos||[]).map(ti => {
                  const on = timesEscolhidos.includes(ti.id_time_interno);
                  return <button key={ti.id_time_interno} aria-pressed={on} onClick={() => setTimesEscolhidos(prev => on ? prev.filter(x=>x!==ti.id_time_interno) : [...prev, ti.id_time_interno])}
                    style={{ padding:"8px 14px", borderRadius:8, border:`2px solid ${on?(ti.cor||C.gold):C.border}`, background: on?(ti.cor||C.gold):"transparent", color: on?"#0B3D2E":C.dim, fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>{ti.nome}</button>;
                })}
              </div>

              <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>{tr("encontro.quem_entra", { sel: candidatos.filter(j=>selecionados[j.id_jogador]).length, total: candidatos.length })}</div>
              <div style={{ maxHeight:220, overflowY:"auto", border:`1px solid ${C.border}`, borderRadius:8, padding:8, marginBottom:16 }}>
                {candidatos.length === 0 && <div style={{ color:C.dim, fontSize:13, padding:8 }}>{fonte==="presenca"?tr("encontro.nenhum_na_presenca"):tr("encontro.nenhum_cadastrado")}</div>}
                {candidatos.map(j => (
                  <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:8, padding:"6px 4px", borderBottom:`1px solid ${C.border}33` }}>
                    <input type="checkbox" aria-label={tr("encontro.incluir_jogador_aria", { nome: j.apelido || j.nome })} checked={!!selecionados[j.id_jogador]} onChange={e => setSelecionados(s => ({ ...s, [j.id_jogador]: e.target.checked }))} />
                    <span style={{ flex:1, fontSize:13, color:C.cream }}>{j.apelido || j.nome}</span>
                    <span style={{ fontSize:12, color:C.dim }}>{NIVEIS_FORCA[forcaDe(j.id_jogador)]?.estrelas}</span>
                  </div>
                ))}
              </div>
              <div style={{ display:"flex", gap:10 }}>
                <Btn variant="secondary" onClick={() => setPasso("ajuste")} style={{ flex:1, fontSize:13 }}>{tr("encontro.ajustar_forca_posicao")}</Btn>
                <Btn onClick={executarSorteio} style={{ flex:1 }}>{tr("encontro.sortear_btn")}</Btn>
              </div>
            </div>
          )}

          {passo === "ajuste" && (
            <div>
              <div style={{ fontSize:13, color:C.dim, marginBottom:12, lineHeight:1.5 }}>{tr("encontro.ajuste_desc_antes")}<b>{tr("encontro.ajuste_desc_negrito")}</b>{tr("encontro.ajuste_desc_depois")}</div>
              <div style={{ maxHeight:340, overflowY:"auto" }}>
                {candidatos.filter(j=>selecionados[j.id_jogador]).map(j => (
                  <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:8, padding:"8px 4px", borderBottom:`1px solid ${C.border}33` }}>
                    <span style={{ flex:1, fontSize:13, color:C.cream }}>{j.apelido || j.nome}</span>
                    <select value={forcaDe(j.id_jogador)} aria-label={tr("encontro.forca_aria", { nome: j.apelido || j.nome })} onChange={e => setAjustes(a => ({ ...a, [j.id_jogador]: { ...a[j.id_jogador], forca: Number(e.target.value) } }))}
                      style={{ background:C.bg, color:C.cream, border:`1px solid ${C.border}`, borderRadius:6, padding:"4px 6px", fontSize:12, fontFamily:"inherit" }}>
                      {[1,2,3,4].map(n => <option key={n} value={n}>{tr("cadjogadores.forca_nome_" + n)}</option>)}
                    </select>
                    <select value={posicaoDe(j.id_jogador)||""} aria-label={tr("encontro.posicao_aria", { nome: j.apelido || j.nome })} onChange={e => setAjustes(a => ({ ...a, [j.id_jogador]: { ...a[j.id_jogador], id_posicao: e.target.value?Number(e.target.value):null } }))}
                      style={{ background:C.bg, color:C.cream, border:`1px solid ${C.border}`, borderRadius:6, padding:"4px 6px", fontSize:12, fontFamily:"inherit", maxWidth:120 }}>
                      <option value="">{tr("encontro.posicao_placeholder")}</option>
                      {posicoesSelecionaveis(posicoes).map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(tr, p.nome)}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <div style={{ display:"flex", gap:10, marginTop:14 }}>
                <Btn variant="secondary" onClick={() => setPasso("config")} style={{ flex:1, fontSize:13 }}>{tr("comum.voltar")}</Btn>
                <Btn onClick={executarSorteio} style={{ flex:1 }}>{tr("encontro.sortear_btn")}</Btn>
              </div>
            </div>
          )}

          {passo === "resultado" && resultado && (
            <div>
              {ajustadoManual && (
                <div style={{ background:`${C.gold}22`, border:`1px solid ${C.gold}`, borderRadius:8, padding:"8px 12px", marginBottom:12, fontSize:12, color:C.gold, fontWeight:700, textAlign:"center" }}>
                  {tr("encontro.card_ajustados_manual")}
                </div>
              )}
              <div style={{ display:"grid", gridTemplateColumns:`repeat(${Math.min(resultado.length,2)}, 1fr)`, gap:12, marginBottom:14 }}>
                {resultado.map((time, idxTime) => {
                  const ti = mapaTI[time.id_time_interno];
                  const somaForca = time.jogadores.reduce((s,j)=>s+(j.forca||2),0);
                  return (
                    <div key={time.id_time_interno} style={{ background:C.surf2, border:`2px solid ${ti?.cor||C.border}`, borderRadius:10, padding:12 }}>
                      <div style={{ fontWeight:800, color:ti?.cor||C.gold, fontSize:15, marginBottom:8, textAlign:"center" }}>{ti?.nome || tr("encontro.card_time")}</div>
                      {time.jogadores.map(j => (
                        <div key={j.id_jogador} style={{ fontSize:13, color:C.cream, padding:"3px 0", display:"flex", justifyContent:"space-between", alignItems:"center", gap:6 }}>
                          <span style={{ flex:1 }}>{j.nome}</span>
                          <span style={{ color:C.dim, fontSize:11 }}>{NIVEIS_FORCA[j.forca]?.estrelas}</span>
                          {/* mover para outro time */}
                          {resultado.length > 1 && (
                            <select value="" onChange={e => { if (e.target.value) moverJogador(j.id_jogador, time.id_time_interno, Number(e.target.value)); }}
                              title={tr("encontro.mover_time_title")} aria-label={tr("encontro.mover_time_aria", { nome: j.nome })}
                              style={{ background:C.bg, color:C.dim, border:`1px solid ${C.border}`, borderRadius:5, fontSize:11, padding:"2px 4px", cursor:"pointer", fontFamily:"inherit" }}>
                              <option value="">↔</option>
                              {resultado.filter(eq => eq.id_time_interno !== time.id_time_interno).map(eq => (
                                <option key={eq.id_time_interno} value={eq.id_time_interno}>→ {mapaTI[eq.id_time_interno]?.nome}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      ))}
                      <div style={{ fontSize:11, color:C.dim, marginTop:8, textAlign:"center", borderTop:`1px solid ${C.border}`, paddingTop:6 }}>{tr(time.jogadores.length === 1 ? "encontro.jogadores_forca_sing" : "encontro.jogadores_forca_plur", { n: time.jogadores.length, forca: somaForca })}</div>
                    </div>
                  );
                })}
              </div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:8 }}>
                <Btn variant="secondary" onClick={executarSorteio} style={{ flex:1, fontSize:13 }}>{tr("encontro.sortear_de_novo")}</Btn>
              </div>
              <Btn onClick={prepararCard} style={{ width:"100%", marginBottom:8, background:"#25D366", color:"#0B3D2E" }}>{tr("encontro.enviar_whatsapp")}</Btn>
              <Btn variant="secondary" onClick={() => salvar()} disabled={salvando} style={{ width:"100%" }}>{salvando?tr("comum.salvando"):tr("encontro.confirmar_salvar_times")}</Btn>
              <div style={{ fontSize:11, color:C.dim, marginTop:10, textAlign:"center", lineHeight:1.5 }}>{tr("encontro.sorteio_nota")}<br/>{tr("encontro.sorteio_nota2")}</div>
            </div>
          )}
        </Modal>
      )}
      {prontoShare && (
        <Modal title={tr("encontro.card_pronto_titulo")} onClose={() => setProntoShare(null)}>
          <div style={{ fontSize:14, color:C.cream, lineHeight:1.6, marginBottom:18 }}>
            {tr("encontro.card_pronto_desc")}
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="secondary" onClick={() => setProntoShare(null)} style={{ flex:1 }}>{tr("comum.cancelar")}</Btn>
            <Btn onClick={compartilharCardAgora} style={{ flex:2 }}>{tr("link.compartilhar_agora")}</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

function FichaEncontro({ idTime, temporada, encontro, show, readOnly, onVoltar }) {
  const { t: tr, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const ehNovo = !encontro;
  const [idEncontro, setIdEncontro] = useState(encontro?.id_encontro || null);
  const [craqueEnc, setCraqueEnc] = useState({ votacao_craque: encontro?.votacao_craque ?? null, id_craque: encontro?.id_craque ?? null });
  const [cabecalho, setCabecalho] = useState({
    data: dataDeTS(encontro?.data),
    hora: horaDeTS(encontro?.data),
    id_campo: encontro?.id_campo ? String(encontro.id_campo) : "",
    observacao: encontro?.observacao || "",
    id_responsavel_lavagem: encontro?.id_responsavel_lavagem ? String(encontro.id_responsavel_lavagem) : "",
    link_local: encontro?.link_local || "",
  });
  const [savingCab, setSavingCab] = useState(false);

  // Times internos ativos (sem data_fim) + campos + jogadores ativos
  const { data: timesInternos } = useQuery(() => idTime ? api.get(`time_interno?id_time=eq.${idTime}&data_fim=is.null&select=id_time_interno,nome,cor&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const { data: _timeEnc } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_time,nome,id_tipo_time,id_subtipo,cidade:id_cidade_sede(nome,estado)&limit=1`) : Promise.resolve([]), [idTime]);
  const { data: campos } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo,nome,link_local&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const { data: jogadores } = useQuery(() => idTime ? api.get(`jogador?id_jogador=gt.0&id_time=eq.${idTime}&select=id_jogador,nome,apelido,camisa,id_posicao,forca&order=camisa.asc`) : Promise.resolve([]), [idTime]);
  // Posições do tipo do time (com hierarquia pai) para agrupar GOL/DEF/MEI/ATA no sorteio
  const _tipoEnc = _timeEnc?.[0]?.id_subtipo || _timeEnc?.[0]?.id_tipo_time;
  const { data: _posicoesEnc } = useQuery(() => _tipoEnc ? api.get(`posicao?id_tipo_time=eq.${_tipoEnc}&select=id_posicao,nome,id_posicao_pai,ordem,data_fim&order=ordem.asc`) : Promise.resolve([]), [_tipoEnc]);
  const posicoesEnc = posicoesSelecionaveis(_posicoesEnc);

  // Jogos e participações do encontro (quando já existe)
  const { data: jogos, reload: reloadJogos } = useQuery(() => idEncontro ? api.get(`encontro_jogo?id_encontro=eq.${idEncontro}&select=*&order=ordem.asc.nullslast,id_encontro_jogo.asc`) : Promise.resolve([]), [idEncontro]);
  const { data: parts, reload: reloadParts } = useQuery(() => idEncontro ? api.get(`encontro_participacao?id_encontro=eq.${idEncontro}&select=*,jogador(nome,apelido,camisa,foto_url)&order=id_encontro_part.asc`) : Promise.resolve([]), [idEncontro]);

  // ── Financeiro do encontro (aluguel da quadra, juiz, rateio da galera...) ──
  const { data: tiposMovEnc } = useQuery(() => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&status=eq.Ativo&select=*&order=descricao.asc`) : Promise.resolve([]), [idTime]);
  const { data: movsEnc, reload: reloadMovsEnc } = useQuery(() => idEncontro ? api.get(`movimento_caixa?origem=eq.encontro&id_encontro=eq.${idEncontro}&select=*,tipo_movimento(descricao)&order=id_movimento.asc`) : Promise.resolve([]), [idEncontro]);
  const [modalMovEnc, setModalMovEnc] = useState(false);
  const [formMovEnc, setFormMovEnc] = useState({});
  const [savingMovEnc, setSavingMovEnc] = useState(false);
  function abrirMovEnc() {
    setFormMovEnc({ id_tipo_movimento:"", valor:"", data_movimento: (cabecalho.data || hojeLocalYMD()), observacao:"" });
    setModalMovEnc(true);
  }
  async function salvarMovEnc() {
    const tipo = (tiposMovEnc||[]).find(tp => String(tp.id_tipo_movimento)===String(formMovEnc.id_tipo_movimento));
    if (!tipo) { show(tr("eventos.selecione_tipo"), "error"); return; }
    if (!formMovEnc.valor || Number(formMovEnc.valor)<=0) { show(tr("eventos.valor_valido"), "error"); return; }
    setSavingMovEnc(true);
    try {
      await api.post(`movimento_caixa`, {
        id_time: idTime, id_tipo_movimento: tipo.id_tipo_movimento, natureza: tipo.natureza,
        valor: Number(formMovEnc.valor), data_movimento: formMovEnc.data_movimento,
        observacao: formMovEnc.observacao||null, origem:"encontro", id_encontro: idEncontro,
        registrado_por: emailUsuarioLogado(),
      });
      show(tr("eventos.lancamento_adicionado")); setModalMovEnc(false); reloadMovsEnc();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
    finally { setSavingMovEnc(false); }
  }
  async function removerMovEnc(m) {
    if (!(await confirmar(tr("eventos.remover_lancamento_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`); show(tr("comum.removido")); reloadMovsEnc(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  const mapaTI = {}; (timesInternos||[]).forEach(ti => { mapaTI[ti.id_time_interno] = ti; });

  // ── Salvar cabeçalho (cria o encontro) ──
  async function salvarCabecalho() {
    if (!cabecalho.data) { show(tr("encontro.informe_data"), "error"); return; }
    if (!linkLocalValido(cabecalho.link_local)) { show(tr("comum.link_invalido_recebido", { link: String(cabecalho.link_local).slice(0,60) }), "error"); return; }
    setSavingCab(true);
    try {
      const _dataHora = montarDataHoraUTC(cabecalho.data, cabecalho.hora || "12:00");
      const body = { id_temporada: temporada.id_temporada, data: _dataHora, id_campo: cabecalho.id_campo ? Number(cabecalho.id_campo) : null, observacao: cabecalho.observacao || null, id_responsavel_lavagem: cabecalho.id_responsavel_lavagem ? Number(cabecalho.id_responsavel_lavagem) : null, link_local: normalizarLink(cabecalho.link_local) };
      if (idEncontro) { await api.patch(`encontro?id_encontro=eq.${idEncontro}`, body); show(tr("encontro.atualizado")); }
      else {
        const r = await api.post("encontro", body);
        const novoId = Array.isArray(r) ? r[0]?.id_encontro : r?.id_encontro;
        setIdEncontro(novoId); show(tr("encontro.criado_msg"));
      }
    } catch (e) { show(e.message, "error"); } finally { setSavingCab(false); }
  }

  // ── Totais e validações ──
  const totalPlacares = (jogos||[]).reduce((s,j) => s + (j.placar_a||0) + (j.placar_b||0), 0);
  const totalGolsJog  = (parts||[]).reduce((s,p) => s + (p.gols||0), 0);
  const totalAssist   = (parts||[]).reduce((s,p) => s + (p.assistencias||0), 0);
  const totalGolsContra = (parts||[]).reduce((s,p) => s + (p.gols_contra||0), 0);
  const somaConfere = totalPlacares === (totalGolsJog + totalGolsContra);
  const assistExcede = totalAssist > totalGolsJog;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <Btn variant="secondary" onClick={onVoltar} style={{ alignSelf:"flex-start" }}>{tr("comum.voltar")}</Btn>

      {/* Cabeçalho do encontro */}
      <Card>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14 }}>{tr("encontro.dados_titulo")}</div>
        <div className="campos-encontro">
          <Input label={tr("jogos.data_obrigatoria_label")} type="date" value={cabecalho.data} onChange={e => setCabecalho(c => ({ ...c, data: e.target.value }))} />
          <Input label={tr("encontro.hora_label")} type="time" value={cabecalho.hora} onChange={e => setCabecalho(c => ({ ...c, hora: e.target.value }))} />
          <Select label={tr("comum.local")} value={cabecalho.id_campo} onChange={e => { const cp=(campos||[]).find(x=>String(x.id_campo)===String(e.target.value)); setCabecalho(c => ({ ...c, id_campo: e.target.value, link_local: cp?.link_local || "" })); }}>
            <option value="">—</option>
            {(campos||[]).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
          </Select>
          <Input label={tr("comum.observacao")} value={cabecalho.observacao} onChange={e => setCabecalho(c => ({ ...c, observacao: e.target.value }))} />
          <Input label={tr("comum.link_local_opcional")} placeholder="https://maps.google.com/..." value={cabecalho.link_local} onChange={e => setCabecalho(c => ({ ...c, link_local: e.target.value }))} />
          <Select label={tr("encontro.responsavel_lavagem_label")} value={cabecalho.id_responsavel_lavagem} onChange={e => setCabecalho(c => ({ ...c, id_responsavel_lavagem: e.target.value }))}>
            <option value="">—</option>
            {(jogadores||[]).map(j => <option key={j.id_jogador} value={j.id_jogador}>{j.apelido || j.nome}</option>)}
          </Select>
        </div>
        {!readOnly && <div style={{ marginTop:12 }}><Btn onClick={salvarCabecalho} disabled={savingCab}>{savingCab ? tr("comum.salvando") : idEncontro ? tr("encontro.atualizar_dados") : tr("encontro.criar_encontro")}</Btn></div>}
      </Card>

      {!idEncontro && <Card><div style={{ padding:16, color:C.dim, fontSize:13 }}>{tr("encontro.salve_para_liberar")}</div></Card>}

      {idEncontro && (
        <>
          {!readOnly && <LinkConfirmacao tipo="encontro" idRef={idEncontro} idTime={idTime} dataRef={cabecalho.data ? montarDataHoraUTC(cabecalho.data, cabecalho.hora || "12:00") : null} show={show} />}
          {!readOnly && idEncontro && (
            <div style={{ marginTop:14, display:"flex", justifyContent:"flex-end" }}>
              <CompartilharPresenca tipo="encontro" idRef={idEncontro} idTime={idTime} titulo="" data={cabecalho.data ? montarDataHoraUTC(cabecalho.data, cabecalho.hora || "12:00") : null} linkLocal={cabecalho.link_local} time={_timeEnc?.[0]} show={show} />
            </div>
          )}
          {/* Ordem do ritual da pelada: 1) quem veio (presença) → 2) sortear os times → 3) lançar os jogos */}
          <PresencaEncontro idEncontro={idEncontro} parts={parts||[]} jogadores={jogadores||[]} timesInternos={timesInternos||[]} mapaTI={mapaTI} reload={reloadParts} show={show} readOnly={readOnly}
            totais={{ totalPlacares, totalGolsJog, totalAssist, totalGolsContra, somaConfere, assistExcede }} statusAtual={encontro?.status} />
          {!readOnly && idEncontro && (timesInternos||[]).length < 2 && (
            <Card style={{ padding:16, fontSize:13, color:C.dim, lineHeight:1.6 }}>
              {tr("encontro.sorteio_sem_times_antes")}<b style={{ color:C.cream }}>{tr("encontro.sorteio_sem_times_negrito")}</b>{tr("encontro.sorteio_sem_times_meio")}
              <b style={{ color:C.cream }}>{tr("encontro.sorteio_sem_times_menu")}</b>{tr("encontro.sorteio_sem_times_fim")}
              {(timesInternos||[]).length === 1 ? tr("encontro.sorteio_um_ativo") : tr("encontro.sorteio_nenhum_ativo")}
            </Card>
          )}
          {!readOnly && idEncontro && (timesInternos||[]).length >= 2 && (
            <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
              <SorteioTimes idEncontro={idEncontro} idTime={idTime} timesInternos={timesInternos||[]} jogadores={jogadores||[]} posicoes={posicoesEnc} parts={parts||[]} reloadParts={reloadParts} encontro={encontro} reloadEncontro={reloadParts} show={show} readOnly={readOnly} />
            </div>
          )}
          <JogosEncontro idEncontro={idEncontro} jogos={jogos||[]} timesInternos={timesInternos||[]} mapaTI={mapaTI} reload={reloadJogos} show={show} readOnly={readOnly} totalPlacares={totalPlacares} />

          {/* Financeiro do encontro (aluguel, juiz, rateio da galera...) */}
          {(() => {
            const receitas = (movsEnc||[]).filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
            const despesas = (movsEnc||[]).filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
            const saldo = receitas - despesas;
            return (
              <Card style={{ padding:"20px 24px" }}>
                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:8 }}>
                  <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700 }}>
                    {tr("jogos.fin_encontro_titulo")}
                  </div>
                  {!readOnly && <Btn variant="secondary" style={{ fontSize:11, padding:"5px 12px" }} onClick={abrirMovEnc}>{tr("jogos.lancar_receita_despesa")}</Btn>}
                </div>
                {(movsEnc||[]).length === 0 ? (
                  <div style={{ color:C.dim, fontSize:13 }}>{tr("jogos.nenhum_lancamento_encontro")}</div>
                ) : (
                  <>
                    <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:14 }}>
                      {(movsEnc||[]).map(m => (
                        <div key={m.id_movimento} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${C.border}`, fontSize:13 }}>
                          <span style={{ color:C.cream }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao)}{m.observacao?<span style={{ color:C.dim }}> — {m.observacao}</span>:""}</span>
                          <span style={{ display:"flex", gap:12, alignItems:"center" }}>
                            <span style={{ color: m.natureza==="receita"?C.win:C.loss, fontWeight:700 }}>{m.natureza==="receita"?"+":"−"} {fmtMoeda(m.valor, idioma)}</span>
                            {!readOnly && <button onClick={()=>removerMovEnc(m)} aria-label={tr("jogos.remover_lancamento_aria")} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:14 }}>✕</button>}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div style={{ display:"flex", gap:16, justifyContent:"flex-end", fontSize:13 }}>
                      <span style={{ color:C.win }}>{tr("jogos.receitas_valor", { valor: fmtMoeda(receitas, idioma) })}</span>
                      <span style={{ color:C.loss }}>{tr("jogos.despesas_valor", { valor: fmtMoeda(despesas, idioma) })}</span>
                      <span style={{ fontWeight:800, color: saldo>=0?C.gold:C.loss }}>{tr("jogos.saldo_valor", { valor: fmtMoeda(saldo, idioma) })}</span>
                    </div>
                  </>
                )}
              </Card>
            );
          })()}

          {modalMovEnc && (
            <Modal title={tr("encontro.lancar_fin_titulo")} onClose={() => setModalMovEnc(false)}>
              <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
                <Select label={tr("encontro.tipo_obrigatorio_label")} value={formMovEnc.id_tipo_movimento} onChange={e => setFormMovEnc(f => ({ ...f, id_tipo_movimento: e.target.value }))}>
                  <option value="">{tr("comum.selecione")}</option>
                  {(tiposMovEnc||[]).map(tp => <option key={tp.id_tipo_movimento} value={tp.id_tipo_movimento}>{nomeTipoMovExibicao(tr, tp.descricao)} ({tp.natureza === "receita" ? tr("comum.receita") : tr("comum.despesa")})</option>)}
                </Select>
                <Input label={tr("encontro.valor_obrigatorio_label")} type="number" inputMode="decimal" value={formMovEnc.valor} onChange={e => setFormMovEnc(f => ({ ...f, valor: e.target.value }))} placeholder={tr("encontro.valor_placeholder")} />
                <Input label={tr("comum.data")} type="date" value={formMovEnc.data_movimento} onChange={e => setFormMovEnc(f => ({ ...f, data_movimento: e.target.value }))} />
                <Input label={tr("comum.observacao")} value={formMovEnc.observacao} onChange={e => setFormMovEnc(f => ({ ...f, observacao: e.target.value }))} placeholder={tr("encontro.obs_fin_placeholder")} />
                <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
                  <Btn variant="secondary" onClick={() => setModalMovEnc(false)}>{tr("comum.cancelar")}</Btn>
                  <Btn onClick={salvarMovEnc} disabled={savingMovEnc}>{savingMovEnc ? tr("comum.salvando") : tr("encontro.lancar_btn")}</Btn>
                </div>
              </div>
            </Modal>
          )}

          {/* Craque do Encontro — votação da galera (só depois de ter jogos com placar) */}
          <BlocoCraque tipo="encontro" idRef={idEncontro} idTime={idTime}
            placarPronto={totalPlacares > 0}
            estado={craqueEnc.votacao_craque} idCraque={craqueEnc.id_craque}
            time={{ nome: _timeEnc?.[0]?.nome || tr("comum.meu_time") }} subtitulo={cabecalho.local || tr("encontro.subtitulo_padrao")}
            elegiveis={(parts||[]).map(pt => ({ id_jogador: pt.id_jogador, nome: pt.jogador?.nome, apelido: pt.jogador?.apelido, camisa: pt.camisa ?? pt.jogador?.camisa, foto_url: pt.jogador?.foto_url }))}
            dataRef={cabecalho.data} show={show} readOnly={readOnly}
            onMudou={async () => { try { const r = await api.get(`encontro?id_encontro=eq.${idEncontro}&select=votacao_craque,id_craque&limit=1`); if (r?.[0]) setCraqueEnc(r[0]); } catch {} }} />
        </>
      )}
    </div>
  );
}

// Jogos do rodízio (placar entre times internos)
function JogosEncontro({ idEncontro, jogos, timesInternos, mapaTI, reload, show, readOnly, totalPlacares }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [form, setForm] = useState({ a:"", b:"", pa:"0", pb:"0" });
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);

  function exportarJogosFn() {
    const dados = (jogos||[]).map(j => ({
      id_encontro_jogo: j.id_encontro_jogo,
      time_a: mapaTI[j.id_time_interno_a]?.nome || "", placar_a: j.placar_a||0,
      placar_b: j.placar_b||0, time_b: mapaTI[j.id_time_interno_b]?.nome || "",
      ordem: j.ordem||"", observacao: j.observacao||"",
    }));
    exportarExcel(dados, [
      { key:"id_encontro_jogo", label:"id",       width:8,  descricao:tr("encontro.planilha_jogo_id_desc") },
      { key:"time_a",   label:"time_a",   width:16, descricao:tr("encontro.planilha_time_a_desc") },
      { key:"placar_a", label:"placar_a", width:10, descricao:tr("encontro.planilha_placar_a_desc") },
      { key:"placar_b", label:"placar_b", width:10, descricao:tr("encontro.planilha_placar_b_desc") },
      { key:"time_b",   label:"time_b",   width:16, descricao:tr("encontro.planilha_time_b_desc") },
      { key:"ordem",    label:"ordem",    width:8,  descricao:tr("encontro.planilha_ordem_desc") },
      { key:"observacao", label:"observacao", width:30, descricao:tr("encontro.planilha_obs_desc") },
    ], tr("encontro.arquivo_jogos"),
    [tr("encontro.planilha_jogos_inst1"), tr("encontro.planilha_jogos_inst2"), tr("encontro.planilha_jogos_inst3")]);
  }

  async function confirmarImport() {
    const dados = resultadoImport?._dados || [];
    setSaving(true);
    try {
      const _resImp = await processarImportacao(dados, async (row) => {
        const na = String(row["time_a"]||"").trim().toUpperCase();
        const nb = String(row["time_b"]||"").trim().toUpperCase();
        const ta = (timesInternos||[]).find(ti => ti.nome.toUpperCase() === na);
        const tb = (timesInternos||[]).find(ti => ti.nome.toUpperCase() === nb);
        if (!ta || !tb) return;
        const body = {
          id_encontro: idEncontro, id_time_interno_a: ta.id_time_interno, id_time_interno_b: tb.id_time_interno,
          placar_a: Number(row["placar_a"])||0, placar_b: Number(row["placar_b"])||0,
          ordem: row["ordem"] ? Number(row["ordem"]) : null, observacao: String(row["observacao"]||"").trim()||null,
        };
        if (row["id"]) await api.patch(`encontro_jogo?id_encontro_jogo=eq.${row["id"]}`, body);
        else { const _criado = await api.post("encontro_jogo", body); row["id"] = (Array.isArray(_criado) ? _criado[0]?.id_encontro_jogo : _criado?.id_encontro_jogo) || row["id"]; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(tr("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(tr("encontro.jogos_importados")); setResultadoImport(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  async function addJogo() {
    if (!form.a || !form.b) { show(tr("encontro.selecione_dois_times"), "error"); return; }
    if (form.a === form.b) { show(tr("encontro.times_diferentes"), "error"); return; }
    setSaving(true);
    try {
      await api.post("encontro_jogo", { id_encontro: idEncontro, id_time_interno_a: Number(form.a), id_time_interno_b: Number(form.b), placar_a: Number(form.pa)||0, placar_b: Number(form.pb)||0, ordem: (jogos.length+1) });
      setForm({ a:"", b:"", pa:"0", pb:"0" }); show(tr("encontro.jogo_adicionado")); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  async function removerJogo(id) {
    if (!(await confirmar(tr("encontro.remover_jogo_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`encontro_jogo?id_encontro_jogo=eq.${id}`); show(tr("encontro.jogo_removido")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  return (
    <Card>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{tr("encontro.jogos_dia_titulo")}</div>
        {!readOnly && (
          <BotoesImportExport
            onExportar={exportarJogosFn}
            onImportar={async (file) => {
              setLoadingImport("jogos");
              try {
                const rows = await lerExcel(file);
                const erros = []; let validos = 0;
                const tiNomes = new Set((timesInternos||[]).map(ti => ti.nome.toUpperCase()));
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  const na = String(row["time_a"]||"").trim().toUpperCase();
                  const nb = String(row["time_b"]||"").trim().toUpperCase();
                  if (!na || !nb) { erros.push({ linha, mensagem: tr("encontro.import_times_obrigatorios") }); return; }
                  if (!tiNomes.has(na)) { erros.push({ linha, mensagem: tr("encontro.import_time_nao_encontrado", { nome: row["time_a"] }) }); return; }
                  if (!tiNomes.has(nb)) { erros.push({ linha, mensagem: tr("encontro.import_time_nao_encontrado", { nome: row["time_b"] }) }); return; }
                  if (na === nb) { erros.push({ linha, mensagem: tr("encontro.times_diferentes") }); return; }
                  validos++;
                });
                setResultadoImport({ erros, validos, mensagem: tr(validos === 1 ? "encontro.import_jogos_msg_sing" : "encontro.import_jogos_msg_plur", { n: validos }), _dados: rows });
              } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
            }}
            loadingImport={loadingImport==="jogos"}
          />
        )}
      </div>
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      {jogos.map(j => (
        <div key={j.id_encontro_jogo} style={{ display:"flex", alignItems:"center", gap:8, background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 12px", marginBottom:6 }}>
          <span style={{ display:"inline-block", width:12, height:12, borderRadius:"50%", background:mapaTI[j.id_time_interno_a]?.cor||C.dim }} />
          <span style={{ fontSize:13 }}>{mapaTI[j.id_time_interno_a]?.nome || "?"}</span>
          <span style={{ fontWeight:800, color:C.gold, fontSize:15 }}>{j.placar_a}</span>
          <span style={{ color:C.dim, fontSize:11 }}>x</span>
          <span style={{ fontWeight:800, color:C.gold, fontSize:15 }}>{j.placar_b}</span>
          <span style={{ fontSize:13 }}>{mapaTI[j.id_time_interno_b]?.nome || "?"}</span>
          <span style={{ display:"inline-block", width:12, height:12, borderRadius:"50%", background:mapaTI[j.id_time_interno_b]?.cor||C.dim }} />
          {!readOnly && <button aria-label={tr("encontro.remover_jogo_aria")} style={{ marginLeft:"auto", background:C.surf2, border:"none", borderRadius:8, color:C.cream, fontFamily:"inherit", fontWeight:700, fontSize:11, padding:"4px 8px", cursor:"pointer" }} onClick={() => removerJogo(j.id_encontro_jogo)}>✕</button>}
        </div>
      ))}
      {jogos.length === 0 && <div style={{ color:C.dim, fontSize:13, marginBottom:8 }}>{tr("encontro.nenhum_jogo")}</div>}
      {!readOnly && (
        <div style={{ display:"flex", gap:8, alignItems:"flex-end", marginTop:8, flexWrap:"wrap" }}>
          <Select label={tr("encontro.time_a_label")} value={form.a} onChange={e => setForm(f => ({ ...f, a:e.target.value }))} style={{ minWidth:120 }}>
            <option value="">—</option>{timesInternos.map(ti => <option key={ti.id_time_interno} value={ti.id_time_interno}>{ti.nome}</option>)}
          </Select>
          <Input label={tr("comum.placar")} type="number" min="0" value={form.pa} onChange={e => setForm(f => ({ ...f, pa:e.target.value }))} style={{ width:70 }} />
          <Input label={tr("comum.placar")} type="number" min="0" value={form.pb} onChange={e => setForm(f => ({ ...f, pb:e.target.value }))} style={{ width:70 }} />
          <Select label={tr("encontro.time_b_label")} value={form.b} onChange={e => setForm(f => ({ ...f, b:e.target.value }))} style={{ minWidth:120 }}>
            <option value="">—</option>{timesInternos.map(ti => <option key={ti.id_time_interno} value={ti.id_time_interno}>{ti.nome}</option>)}
          </Select>
          <Btn onClick={addJogo} disabled={saving}>{tr("encontro.add_jogo_btn")}</Btn>
        </div>
      )}
      <div style={{ fontSize:12, color:C.dim, marginTop:10 }}>{tr("encontro.total_gols_placares")} <b style={{ color:C.gold }}>{totalPlacares}</b></div>
    </Card>
  );
}

// Presença + estatísticas agregadas do jogador no dia
function PresencaEncontro({ idEncontro, parts, jogadores, timesInternos, mapaTI, reload, show, readOnly, totais, statusAtual }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [addJog, setAddJog] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const jaPresentes = new Set((parts||[]).map(p => p.id_jogador));
  const disponiveis = (jogadores||[]).filter(j => !jaPresentes.has(j.id_jogador));

  // Exporta as estatísticas do dia (com nome do jogador e do time interno resolvidos)
  function exportarStats() {
    const dados = (parts||[]).map(p => ({
      id_jogador: p.id_jogador,
      jogador: p.jogador?.apelido || p.jogador?.nome || "",
      camisa: p.jogador?.camisa || "",
      time_interno: mapaTI[p.id_time_interno]?.nome || "",
      gols: p.gols||0, assistencias: p.assistencias||0, gols_contra: p.gols_contra||0,
      amarelos: p.cartao_amarelo||0, vermelhos: p.cartao_vermelho||0, observacao: p.observacao||"",
    }));
    exportarExcel(dados, [
      { key:"id_jogador",   label:"id_jogador",   width:10, descricao:tr("encontro.planilha_stats_id_desc") },
      { key:"jogador",      label:"jogador",      width:22, descricao:tr("encontro.planilha_jogador_desc") },
      { key:"camisa",       label:"camisa",       width:8,  descricao:tr("encontro.planilha_camisa_desc") },
      { key:"time_interno", label:"time_interno", width:16, descricao:tr("encontro.planilha_ti_desc") },
      { key:"gols",         label:"gols",         width:8,  descricao:tr("encontro.planilha_gols_dia_desc") },
      { key:"assistencias", label:"assistencias", width:12, descricao:tr("encontro.planilha_assist_dia_desc") },
      { key:"gols_contra",  label:"gols_contra",  width:12, descricao:tr("encontro.planilha_gc_dia_desc") },
      { key:"amarelos",     label:"amarelos",     width:10, descricao:tr("encontro.planilha_amarelos_desc") },
      { key:"vermelhos",    label:"vermelhos",    width:10, descricao:tr("encontro.planilha_vermelhos_desc") },
      { key:"observacao",   label:"observacao",   width:30, descricao:tr("encontro.planilha_obs_desc") },
    ], tr("encontro.arquivo_stats"),
    [tr("encontro.planilha_stats_inst1"), tr("encontro.planilha_stats_inst2"), tr("encontro.planilha_stats_inst3")]);
  }

  async function confirmarImport() {
    const dados = resultadoImport?._dados || [];
    setSaving(true);
    try {
      const _resImp = await processarImportacao(dados, async (row) => {
        const idJog = Number(row["id_jogador"]); if (!idJog) return;
        const tiNome = String(row["time_interno"]||"").trim().toUpperCase();
        const ti = (timesInternos||[]).find(ti2 => ti2.nome.toUpperCase() === tiNome);
        const existente = row.id_encontro_part ? { id_encontro_part: row.id_encontro_part } : (parts||[]).find(p => p.id_jogador === idJog);
        const body = {
          id_encontro: idEncontro, id_jogador: idJog,
          id_time_interno: ti ? ti.id_time_interno : (existente?.id_time_interno || null),
          gols: Number(row["gols"])||0, assistencias: Number(row["assistencias"])||0,
          gols_contra: Number(row["gols_contra"])||0, cartao_amarelo: Number(row["amarelos"])||0,
          cartao_vermelho: Number(row["vermelhos"])||0, observacao: String(row["observacao"]||"").trim()||null,
        };
        if (existente) await api.patch(`encontro_participacao?id_encontro_part=eq.${existente.id_encontro_part}`, body);
        else { const _criado = await api.post("encontro_participacao", body); row.id_encontro_part = Array.isArray(_criado) ? _criado[0]?.id_encontro_part : _criado?.id_encontro_part; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(tr("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(tr("encontro.stats_importadas")); setResultadoImport(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }


  async function adicionarPresenca() {
    if (!addJog) return;
    setSaving(true);
    try {
      await api.post("encontro_participacao", { id_encontro: idEncontro, id_jogador: Number(addJog), id_time_interno: null, gols:0, assistencias:0, gols_contra:0, cartao_amarelo:0, cartao_vermelho:0 });
      setAddJog(""); show(tr("encontro.presenca_registrada")); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  // Traz os confirmados "Vou" (jogadores cadastrados) como presença. Convidados são ignorados.
  async function trazerConfirmados() {
    setSaving(true);
    try {
      const links = await api.get(`link_confirmacao?tipo=eq.encontro&id_ref=eq.${idEncontro}&select=id_link&limit=1`);
      if (!links?.[0]) { show(tr("encontro.sem_link_encontro"), "error"); setSaving(false); return; }
      const confs = await api.get(`confirmacao_presenca?id_link=eq.${links[0].id_link}&status=eq.vou&id_jogador=not.is.null&select=id_jogador`);
      const jaPresentesSet = new Set((parts||[]).map(p => p.id_jogador));
      const aAdicionar = (confs||[]).filter(c => !jaPresentesSet.has(c.id_jogador));
      const convidados = await api.get(`confirmacao_presenca?id_link=eq.${links[0].id_link}&status=eq.vou&id_jogador=is.null&select=id_confirmacao`);
      if (aAdicionar.length === 0) {
        show((convidados||[]).length > 0 ? tr("encontro.confirmados_ja_lista_convidados", { n: convidados.length }) : tr("jogos.nenhum_confirmado_novo"));
        setSaving(false); return;
      }
      for (const c of aAdicionar) {
        await api.post("encontro_participacao", { id_encontro: idEncontro, id_jogador: c.id_jogador, id_time_interno: null, gols:0, assistencias:0, gols_contra:0, cartao_amarelo:0, cartao_vermelho:0 });
      }
      const aviso = (convidados||[]).length > 0 ? tr("encontro.convidados_ignorados_cadastro_sufixo", { n: convidados.length }) : "";
      show(tr(aAdicionar.length === 1 ? "encontro.confirmados_add_sing" : "encontro.confirmados_add_plur", { n: aAdicionar.length }) + aviso); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  async function atualizarCampo(p, campo, valor) {
    try { await api.patch(`encontro_participacao?id_encontro_part=eq.${p.id_encontro_part}`, { [campo]: campo==="id_time_interno" ? (valor?Number(valor):null) : (Number(valor)||0) }); reload(); }
    catch (e) { show(e.message, "error"); }
  }
  async function removerPresenca(id) {
    if (!(await confirmar(tr("encontro.remover_jogador_encontro_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`encontro_participacao?id_encontro_part=eq.${id}`); show(tr("comum.removido")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  // Salvar status (conferência): aplica regra de bloqueio e marca pendência
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  async function salvarConferencia() {
    if (totais.assistExcede) { show(tr("encontro.assist_excede_erro"), "error"); return; }
    setSalvandoStatus(true);
    try {
      const novoStatus = totais.somaConfere ? "ok" : "pendente_conferencia";
      await api.patch(`encontro?id_encontro=eq.${idEncontro}`, { status: novoStatus });
      show(totais.somaConfere ? tr("encontro.conferido_ok") : tr("encontro.pendente_salvo"));
    } catch (e) { show(e.message, "error"); } finally { setSalvandoStatus(false); }
  }

  return (
    <Card>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{tr("encontro.presenca_stats_titulo")}</div>
        {!readOnly && (
          <BotoesImportExport
            onExportar={exportarStats}
            onImportar={async (file) => {
              setLoadingImport("stats");
              try {
                const rows = await lerExcel(file);
                const erros = []; let validos = 0;
                const tiNomes = new Set((timesInternos||[]).map(ti => ti.nome.toUpperCase()));
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  if (!Number(row["id_jogador"])) return; // ignora linha sem jogador
                  const ti = String(row["time_interno"]||"").trim().toUpperCase();
                  if (ti && !tiNomes.has(ti)) { erros.push({ linha, mensagem: tr("encontro.import_ti_nao_encontrado", { nome: row["time_interno"] }) }); return; }
                  validos++;
                });
                setResultadoImport({ erros, validos, mensagem: tr(validos === 1 ? "encontro.import_stats_msg_sing" : "encontro.import_stats_msg_plur", { n: validos }), _dados: rows.filter(row2 => Number(row2["id_jogador"])) });
              } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
            }}
            loadingImport={loadingImport==="stats"}
          />
        )}
      </div>
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <thead><tr style={{ background:C.surf2 }}>
          {[[tr("comum.jogador"),null],[tr("encontro.col_time_interno"),null],[tr("comum.gols"),null],[tr("comum.assist_curta"),null],[tr("encontro.col_g_contra"),tr("jogos.col_gc_title")],["🟨",tr("jogos.col_amarelo_title")],["🟥",tr("jogos.col_vermelho_title")],["",null]].map(([h,tit],hi) => <th key={hi} title={tit || undefined} style={{ padding:"7px 8px", textAlign:"left", fontSize:10, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>)}
        </tr></thead>
        <tbody>
          {(parts||[]).map(p => (
            <tr key={p.id_encontro_part} style={{ borderBottom:`1px solid ${C.border}` }}>
              <td className="td-titulo" style={{ padding:"6px 8px", fontWeight:700, whiteSpace:"nowrap" }}>{p.jogador?.apelido || p.jogador?.nome || "?"}</td>
              <td data-label={tr("encontro.col_time_interno")} style={{ padding:"6px 8px" }}>
                <select disabled={readOnly} value={p.id_time_interno||""} aria-label={tr("encontro.time_interno_de_aria", { nome: p.jogador?.apelido || p.jogador?.nome || "" })} onChange={e => atualizarCampo(p, "id_time_interno", e.target.value)} style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:5, color:C.cream, padding:"4px", fontSize:12 }}>
                  <option value="">—</option>{timesInternos.map(ti => <option key={ti.id_time_interno} value={ti.id_time_interno}>{ti.nome}</option>)}
                </select>
              </td>
              {["gols","assistencias","gols_contra","cartao_amarelo","cartao_vermelho"].map(campo => (
                <td key={campo} data-label={{ gols: tr("comum.gols"), assistencias: tr("comum.assist_curta"), gols_contra: tr("encontro.col_g_contra"), cartao_amarelo: "🟨", cartao_vermelho: "🟥" }[campo] || campo} style={{ padding:"6px 8px" }}>
                  <input disabled={readOnly} type="number" min="0" defaultValue={p[campo]||0} aria-label={tr("encontro.campo_de_aria", { campo: { gols: tr("comum.gols"), assistencias: tr("comum.assistencias"), gols_contra: tr("jogos.col_gc_title"), cartao_amarelo: tr("jogos.col_amarelo_title"), cartao_vermelho: tr("jogos.col_vermelho_title") }[campo] || campo, nome: p.jogador?.apelido || p.jogador?.nome || "" })} onBlur={e => atualizarCampo(p, campo, e.target.value)} style={{ width:46, background:C.surf2, border:`1px solid ${C.border}`, borderRadius:5, color:C.cream, padding:"4px", fontSize:12 }} />
                </td>
              ))}
              <td className="td-acoes" style={{ padding:"6px 8px" }}>{!readOnly && <button aria-label={tr("encontro.remover_presenca_aria", { nome: p.jogador?.apelido || p.jogador?.nome || "" })} style={{ background:C.surf2, border:"none", borderRadius:8, color:C.cream, fontFamily:"inherit", fontWeight:700, fontSize:11, padding:"3px 7px", cursor:"pointer" }} onClick={() => removerPresenca(p.id_encontro_part)}>✕</button>}</td>
            </tr>
          ))}
          {(parts||[]).length === 0 && <tr><td className="td-vazio" colSpan={8} style={{ padding:"14px 8px", textAlign:"center", color:C.dim, fontSize:13 }}>{tr("encontro.ninguem_registrado")}</td></tr>}
        </tbody>
      </table></div>

      {!readOnly && (
        <div className="presenca-acoes" style={{ display:"flex", gap:8, alignItems:"flex-end", marginTop:10, flexWrap:"wrap" }}>
          <Select label={tr("encontro.add_presente_label")} value={addJog} onChange={e => setAddJog(e.target.value)} style={{ minWidth:200, flex:1 }}>
            <option value="">{tr("encontro.selecione_jogador_ph")}</option>
            {disponiveis.map(j => <option key={j.id_jogador} value={j.id_jogador}>#{j.camisa} — {j.apelido || j.nome}</option>)}
          </Select>
          <Btn onClick={adicionarPresenca} disabled={saving || !addJog}>{tr("encontro.presenca_btn")}</Btn>
          <Btn variant="secondary" onClick={trazerConfirmados} disabled={saving}>{tr("comum.trazer_confirmados")}</Btn>
        </div>
      )}
      <div style={{ fontSize:12, color:C.dim, marginTop:6 }}>{tr("encontro.presenca_nota")}</div>

      {/* Validações */}
      <div style={{ marginTop:16, display:"flex", flexDirection:"column", gap:8 }}>
        <div style={{ fontSize:12, color:C.dim }}>
          {tr("encontro.totais_linha")} <b style={{ color:C.gold }}>{totais.totalPlacares}</b> · {tr("encontro.totais_jogadores")} <b style={{ color:C.gold }}>{totais.totalGolsJog}</b> {tr("encontro.totais_gols")} <b style={{ color:C.gold }}>{totais.totalGolsContra}</b> {tr(totais.totalGolsContra === 1 ? "encontro.totais_gol_contra_sing" : "encontro.totais_gol_contra_plur")} <b style={{ color:C.gold }}>{totais.totalGolsJog + totais.totalGolsContra}</b> · {tr("encontro.totais_assist")} <b style={{ color:C.gold }}>{totais.totalAssist}</b>
        </div>
        {totais.assistExcede && (
          <div style={{ background:C.loss+"18", border:`1px solid ${C.loss}`, borderRadius:7, padding:"10px 12px", fontSize:12, color:"#ff8a87" }}>
            {tr("encontro.assist_excede_aviso", { assist: totais.totalAssist, gols: totais.totalGolsJog })}
          </div>
        )}
        {!totais.somaConfere && !totais.assistExcede && (
          <div style={{ background:C.gold+"18", border:`1px solid ${C.gold}`, borderRadius:7, padding:"10px 12px", fontSize:12, color:C.gold }}>
            {tr("encontro.soma_nao_fecha_aviso", { placares: totais.totalPlacares, soma: totais.totalGolsJog + totais.totalGolsContra })}
          </div>
        )}
        {totais.somaConfere && !totais.assistExcede && (
          <div style={{ background:C.win+"18", border:`1px solid ${C.win}`, borderRadius:7, padding:"10px 12px", fontSize:12, color:C.win }}>{tr("encontro.conta_fecha")}</div>
        )}
        {!readOnly && (
          <div><Btn onClick={salvarConferencia} disabled={salvandoStatus || totais.assistExcede}>{salvandoStatus ? tr("comum.salvando") : tr("encontro.salvar_conferencia")}</Btn></div>
        )}
      </div>
    </Card>
  );
}

// ── CRUD POSIÇÕES ─────────────────────────────────────────────
function CrudPosicoes({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  // Tela de CONSULTA: o admin apenas visualiza as posições do tipo do seu time.
  // A gestão de posições é feita pelo super admin (no cadastro do Tipo de Time).
  const { data: _timeInfoP } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_tipo_time,id_subtipo&limit=1`) : Promise.resolve([]), [idTime]);
  const _tipoTimeP = _timeInfoP?.[0]?.id_subtipo || _timeInfoP?.[0]?.id_tipo_time;
  const { data: _tiposP } = useQuery(() => api.get(`tipo_time?select=id_tipo_time,descricao`));
  const _tipoNomeP = (_tiposP||[]).find(tp => String(tp.id_tipo_time) === String(_tipoTimeP))?.descricao;
  const { data: posicoes, loading, reload } = useQuery(() =>
    _tipoTimeP ? api.get(`posicao?id_tipo_time=eq.${_tipoTimeP}&select=*&order=ordem.asc,nome.asc`) : Promise.resolve([]), [_tipoTimeP]
  );
  // Mapa id_posicao → nome, para resolver o grupo pai no front (evita self-join frágil do PostgREST)
  const posicoesAtivas = posicoesSomenteAtivas(posicoes);
  const qtdOcultas = (posicoes||[]).length - posicoesAtivas.length;
  const mapaPosicoes = React.useMemo(() => {
    const m = {};
    (posicoes||[]).forEach(p => { m[p.id_posicao] = nomePosicaoLimpo(p.nome); });
    return m;
  }, [posicoes]);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);

  async function confirmarImportPosicoes() {
    setSaving(true);
    try {
      // Posição só entra se ainda não existir uma com o mesmo nome (normalizado)
      // neste tipo — reimportar a planilha não duplica. E sempre com id_tipo_time:
      // sem ele a posição nascia órfã e nunca aparecia para time nenhum.
      const existentes = new Set(posicoesSelecionaveis(posicoes).map(p => nomeNormalizado(p.nome)));
      let importadas = 0, puladas = 0;
      const _resImp = await processarImportacao(resultadoImport._dados, async (row) => {
        const nome = String(row.nome||"").trim();
        if (!nome) { puladas++; return; }
        if (!row.id_posicao && existentes.has(nomeNormalizado(nome))) { puladas++; return; }
        const body = { nome, id_posicao_pai: row.id_grupo ? Number(row.id_grupo) : null, ordem: row.ordem ? Number(row.ordem) : null, descricao: row.descricao||null, id_tipo_time: _tipoTimeP || null };
        if (row.id_posicao) await api.patch(`posicao?id_posicao=eq.${row.id_posicao}`, body);
        else { const _criado = await api.post("posicao", body); row.id_posicao = (Array.isArray(_criado) ? _criado[0]?.id_posicao : _criado?.id_posicao) || row.id_posicao; }
        existentes.add(nomeNormalizado(nome)); importadas++;
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(t("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(puladas
        ? `${importadas} posição(ões) importada(s); ${puladas} pulada(s) por já existir(em) com esse nome.`
        : t("comum.registros_importados", { n: importadas }));
      setResultadoImport(null); reload();
    } catch(e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function abrirNovo() { setForm({ nome:"", descricao:"", ordem:"", id_posicao_pai:"" }); setModal("novo"); }
  function abrirEditar(p) { setForm({ ...p, id_posicao_pai: p.id_posicao_pai ? String(p.id_posicao_pai) : "" }); setModal(p); }

  async function salvar() {
    if (!form.nome?.trim()) { show(t("comum.nome_obrigatorio"), "error"); return; }
    // Não duplicar posição no mesmo tipo (nome normalizado), nem ao renomear.
    const repetida = posicoesAtivas.find(p => nomeNormalizado(p.nome) === nomeNormalizado(form.nome) && p.id_posicao !== form.id_posicao);
    if (repetida) { show(`Já existe a posição "${repetida.nome}" neste tipo de time.`, "error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome.trim(), descricao: form.descricao || null, ordem: form.ordem ? Number(form.ordem) : null, id_posicao_pai: form.id_posicao_pai ? Number(form.id_posicao_pai) : null, id_tipo_time: _tipoTimeP || null };
      if (modal === "novo") await api.post("posicao", body);
      else await api.patch(`posicao?id_posicao=eq.${form.id_posicao}`, body);
      show(t("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  async function inativar(p) {
    if (!(await confirmar(t("cadposicoes.inativar_confirma", { nome: p.nome }), { perigoso:true, textoOk:t("comum.inativar") }))) return;
    try { await api.patch(`posicao?id_posicao=eq.${p.id_posicao}`, { data_fim: hojeLocalYMD() }); show(t("comum.inativado")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  if (loading) return <Spinner />;

  const grupos = posicoesAtivas.filter(p => !p.id_posicao_pai);
  const filhas  = posicoesAtivas.filter(p =>  p.id_posicao_pai);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ background:C.surf2, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", fontSize:13, color:C.dim }}>
        ℹ️ {t("cadposicoes.info_antes")}{_tipoNomeP ? <> (<b style={{color:C.cream}}>{_tipoNomeP}</b>)</> : ""} {t("cadposicoes.info_depois")}
      </div>
      {qtdOcultas > 0 && (
        <div style={{ fontSize:12, color:C.dim }}>ℹ️ {t("cadposicoes.ocultas", { n: qtdOcultas })}</div>
      )}
      {posicoesAtivas.length === 0 && (
        <div style={{ fontSize:13, color:C.gold, background:C.gold+"18", border:`1px solid ${C.gold}55`, borderRadius:8, padding:"10px 12px" }}>{t("cadposicoes.nenhuma_ativa")}</div>
      )}
      {[t("cadposicoes.grupos"), t("cadposicoes.detalhadas")].map((titulo, gi) => {
        const lista = gi === 0 ? grupos : filhas;
        if (!lista.length) return null;
        return (
          <div key={titulo}>
            <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{titulo}</div>
            <Card style={{ padding:0, overflow:"hidden" }}>
              <div style={{ display:"flex", flexDirection:"column", gap:8, padding:14 }}>
                {lista.map((p) => {
                  const inativo = !!p.data_fim;
                  return (
                    <div key={p.id_posicao} style={{ display:"flex", alignItems:"center", gap:12, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"10px 12px", opacity: inativo ? 0.55 : 1 }}>
                      <div style={{ width:28, height:28, borderRadius:7, background:C.surf2, border:`1px solid ${C.border}`, color:C.gold, fontWeight:800, fontSize:14, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>{p.ordem ?? "—"}</div>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                          <span style={{ fontWeight:700, fontSize:15, color:C.cream }}>{nomePosicaoExibicao(t, p.nome)}</span>
                          {mapaPosicoes[p.id_posicao_pai] && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{nomePosicaoExibicao(t, mapaPosicoes[p.id_posicao_pai])}</span>}
                          {inativo && <span style={{ fontSize:10, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{t("comum.inativa")}</span>}
                        </div>
                        {p.descricao && <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>{descricaoPosicaoExibicao(t, p.descricao)}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        );
      })}
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImportPosicoes} salvando={saving}/>
      {modal && (
        <Modal title={modal === "novo" ? t("cadposicoes.modal_novo") : t("cadposicoes.modal_editar")} onClose={() => setModal(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Input label={t("cadposicoes.descricao_label")} value={form.descricao||""} onChange={e => set("descricao", e.target.value)} placeholder={t("cadposicoes.descricao_placeholder")} />
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={t("cadposicoes.ordem")} type="number" min="1" value={form.ordem||""} onChange={e => set("ordem", e.target.value)} />
              <Select label={t("cadposicoes.grupo_pai")} value={form.id_posicao_pai||""} onChange={e => set("id_posicao_pai", e.target.value)}>
                <option value="">{t("cadposicoes.e_grupo")}</option>
                {grupos.map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(t, p.nome)}</option>)}
              </Select>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CRUD TEMPORADAS ───────────────────────────────────────────
function CrudTemporadas({ idTime, show, readOnly, ehTurmaFechada, onMudou }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const { data: temporadas, loading, reload } = useQuery(() =>
    idTime ? api.get(`temporada?id_time=eq.${idTime}&select=*&order=data_inicio.desc`) : Promise.resolve([]),
    [idTime]
  );
  const { data: times, reload: reloadTimesCrud } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=*&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const [_sk, _setSk] = useState("data_inicio"); const [_asc, _setAsc] = useState(false);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);

  async function confirmarImportTemporadas() {
    setSaving(true);
    try {
      const id_time_val = idTime || null;
      const _resImp = await processarImportacao(resultadoImport._dados, async (row) => {
        const body = { nome: String(row.nome||"").trim(), data_inicio: row.data_inicio||null, data_fim: row.data_fim||null, publico: row.publico !== "NAO" && row.publico !== false, tecnico: row.tecnico||null, presidente: row.presidente||null, vice_presidente: row.vice_presidente||null, financeiro: row.financeiro||null, vice_financeiro: row.vice_financeiro||null, marca_jogos: row.marca_jogos||null, resp_redes_sociais: row.resp_redes_sociais||null, resp_eventos: row.resp_eventos||null, id_time: id_time_val,
          // REGRA 5 (importação): temporada NOVA nasce com o escudo padrão
          // do time (ou o da planilha, se vier). Atualização não mexe no
          // escudo já cadastrado da temporada.
          ...(row.id_temporada ? {} : { escudo_url: row.escudo_url || times?.[0]?.escudo_url || null }) };
        if (row.id_temporada) await api.patch(`temporada?id_temporada=eq.${row.id_temporada}`, body);
        else { const _criado = await api.post("temporada", body); row.id_temporada = (Array.isArray(_criado) ? _criado[0]?.id_temporada : _criado?.id_temporada) || row.id_temporada; }
      });
      if (_resImp.erros.length) { setResultadoImport(resultadoParcialImportacao(resultadoImport, _resImp)); show(tr("comum.import_parcial", { ok: _resImp.ok, falhas: _resImp.erros.length }), "error"); reload(); return; }
      show(tr(resultadoImport._dados.length === 1 ? "temporada.importadas_sing" : "temporada.importadas_plur", { n: resultadoImport._dados.length })); setResultadoImport(null); reload(); onMudou && onMudou();
    } catch(e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function abrirNovo() {
    const t = times?.[0];
    // Trava: time normal precisa definir o modo de registro de gols antes de criar temporada.
    if (!ehTurmaFechada && t && !t.modo_gol) {
      show(tr("temporada.erro_modo_gol"), "error");
      return;
    }
    const ultima = temporadas?.[0]; // mais recente (ordenado por data_inicio desc)
    setForm({ nome:"", id_time: t ? String(t.id_time) : "", data_inicio:"", data_fim:"", publico: true,
      // REGRA 5 (cadastro manual): mantém a herança da última temporada,
      // caindo no escudo padrão do time — decisão mantida na v1.43.
      escudo_url: ultima?.escudo_url || t?.escudo_url || null,
      uniforme_1_url: ultima?.uniforme_1_url || null,
      uniforme_2_url: ultima?.uniforme_2_url || null,
      uniforme_3_url: ultima?.uniforme_3_url || null,
      tecnico: t?.tecnico||"", presidente: t?.presidente||"", vice_presidente: t?.vice_presidente||"", financeiro: t?.financeiro||"", vice_financeiro: t?.vice_financeiro||"", marca_jogos: t?.marca_jogos||"", resp_redes_sociais: t?.resp_redes_sociais||"", resp_eventos: t?.resp_eventos||"", observacoes:"" });
    setModal("novo");
  }
  function abrirEditar(t) { setForm({ ...t, publico: t.publico !== false, uniforme_1_url: t.uniforme_1_url||null, uniforme_2_url: t.uniforme_2_url||null, uniforme_3_url: t.uniforme_3_url||null, escudo_url: t.escudo_url||null, id_time: t.id_time ? String(t.id_time) : "" }); setModal(t); }

  async function salvar() {
    if (!form.nome || !form.data_inicio || !form.data_fim) { show(tr("temporada.erro_obrigatorios"), "error"); return; }
    if (String(form.data_inicio).slice(0,10) > String(form.data_fim).slice(0,10)) { show(tr("temporada.erro_datas"), "error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome, id_time: idTime || (form.id_time ? Number(form.id_time) : null), data_inicio: form.data_inicio, data_fim: form.data_fim, publico: form.publico !== false, uniforme_1_url: form.uniforme_1_url||null, uniforme_2_url: form.uniforme_2_url||null, uniforme_3_url: form.uniforme_3_url||null, escudo_url: form.escudo_url||null, tecnico: form.tecnico||null, presidente: form.presidente||null, vice_presidente: form.vice_presidente||null, financeiro: form.financeiro||null, vice_financeiro: form.vice_financeiro||null, marca_jogos: form.marca_jogos||null, resp_redes_sociais: form.resp_redes_sociais||null, resp_eventos: form.resp_eventos||null, observacoes: form.observacoes||null };
      if (modal === "novo") await api.post("temporada", body);
      else await api.patch(`temporada?id_temporada=eq.${form.id_temporada}`, body);
      show(tr("comum.salvo")); setModal(null); reload(); onMudou && onMudou();
    } catch (e) { show(tr("temporada.erro_salvar"), "error"); }
    finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {/* Modo de gols pendente: o admin resolve aqui mesmo antes de criar temporada */}
      {!ehTurmaFechada && times?.[0] && !times[0].modo_gol && !readOnly && (
        <EscolherModoGol idTime={idTime} time={times[0]} show={show} onDefinido={()=>reloadTimesCrud()} compacto />
      )}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport
          onExportar={() => exportarExcel(
            temporadas||[],
            [
              { key:"id_temporada",      label:"id",                width:8,  descricao:tr("temporada.planilha_id") },
              { key:"nome",              label:"nome",              width:25, descricao:tr("temporada.planilha_nome") },
              { key:"data_inicio",       label:"data_inicio",       width:14, descricao:tr("temporada.planilha_inicio") },
              { key:"data_fim",          label:"data_fim",          width:14, descricao:tr("temporada.planilha_fim") },
              { key:"tecnico",           label:"tecnico",           width:20, descricao:tr("temporada.planilha_tecnico") },
              { key:"presidente",        label:"presidente",        width:20, descricao:tr("temporada.planilha_presidente") },
              { key:"vice_presidente",   label:"vice_presidente",   width:20, descricao:tr("temporada.planilha_vice_presidente") },
              { key:"financeiro",        label:"financeiro",        width:20, descricao:tr("temporada.planilha_financeiro") },
              { key:"vice_financeiro",   label:"vice_financeiro",   width:20, descricao:tr("temporada.planilha_vice_financeiro") },
              { key:"marca_jogos",       label:"marca_jogos",       width:20, descricao:tr("temporada.planilha_marca_jogos") },
              { key:"resp_redes_sociais",label:"resp_redes_sociais",width:20, descricao:tr("temporada.planilha_redes") },
              { key:"resp_eventos",      label:"resp_eventos",      width:20, descricao:tr("temporada.planilha_eventos") },
            ],
            "temporadas",
            [tr("temporada.planilha_inst1"), tr("temporada.planilha_inst2"), tr("temporada.planilha_inst3")]
          )}
          onImportar={async (file) => {
            setLoadingImport("temporadas");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              rows.forEach((row, i) => {
                const linha = i + 2;
                if (!String(row["nome"]||"").trim()) erros.push({ linha, mensagem: tr("temporada.campo_obrigatorio", { campo: "nome" }) });
                if (!String(row["data_inicio"]||"").trim()) erros.push({ linha, mensagem: tr("temporada.campo_obrigatorio", { campo: "data_inicio" }) });
                if (!String(row["data_fim"]||"").trim()) erros.push({ linha, mensagem: tr("temporada.campo_obrigatorio", { campo: "data_fim" }) });
                const _dIni = String(row["data_inicio"]||"").slice(0,10), _dFim = String(row["data_fim"]||"").slice(0,10);
                if (/^\d{4}-\d{2}-\d{2}$/.test(_dIni) && /^\d{4}-\d{2}-\d{2}$/.test(_dFim) && _dIni > _dFim)
                  erros.push({ linha, mensagem: tr("temporada.erro_datas") });
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_temporada).length, new: validos.filter(r=>!r.id_temporada).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="temporadas"}
        />
        {!readOnly && <Btn onClick={abrirNovo}>+ {tr("temporada.nova")}</Btn>}
      </div>
      {dialogo}
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImportTemporadas} salvando={saving}/>
      <Card style={{ padding:0, overflow:"hidden" }}>
        {(temporadas||[]).length === 0 && !loading && (
          <EstadoVazio icone="📆" titulo={tr("temporada.vazia_titulo")}
            texto={tr("temporada.vazia_texto")}
            acaoLabel={!readOnly ? tr("temporada.criar") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        {/* Ordenação compacta */}
        {(temporadas||[]).length > 1 && (
          <div style={{ display:"flex", alignItems:"center", gap:8, padding:"12px 16px", borderBottom:`1px solid ${C.border}` }}>
            <span style={{ fontSize:11, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{tr("comum.ordenar")}</span>
            <button onClick={()=>{_setSk("data_inicio"); _setAsc(false);}} style={{ background: _sk==="data_inicio"&&!_asc?C.gold:C.surf2, color: _sk==="data_inicio"&&!_asc?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", fontFamily:"inherit", fontSize:11, fontWeight:700, cursor:"pointer" }}>{tr("temporada.mais_recentes")}</button>
            <button onClick={()=>{_setSk("data_inicio"); _setAsc(true);}} style={{ background: _sk==="data_inicio"&&_asc?C.gold:C.surf2, color: _sk==="data_inicio"&&_asc?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", fontFamily:"inherit", fontSize:11, fontWeight:700, cursor:"pointer" }}>{tr("temporada.mais_antigas")}</button>
            <button onClick={()=>{_setSk("nome"); _setAsc(true);}} style={{ background: _sk==="nome"?C.gold:C.surf2, color: _sk==="nome"?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", fontFamily:"inherit", fontSize:11, fontWeight:700, cursor:"pointer" }}>{tr("comum.nome_label").replace(" *","")}</button>
          </div>
        )}

        {/* Lista de temporadas em cards (2 linhas cada) */}
        <div style={{ display:"flex", flexDirection:"column", gap:12, padding:16 }}>
          {(sortData(temporadas, _sk, _asc)||[]).map((t) => {
            const h = hojeLocalYMD();
            const ini = t.data_inicio ? String(t.data_inicio).split("T")[0] : null;
            const fim = t.data_fim ? String(t.data_fim).split("T")[0] : null;
            const atual = ini && ini <= h && (!fim || fim >= h);
            const fmt = (d) => d ? new Date(String(d).slice(0,10)+"T12:00:00Z").toLocaleDateString(localeNerd(),{timeZone:"UTC"}) : "—";
            const uniformes = [
              { url: t.uniforme_1_url, label:tr("temporada.uniforme_n", { n: 1 }), curto:tr("temporada.uniforme_curto", { n: 1 }) },
              { url: t.uniforme_2_url, label:tr("temporada.uniforme_n", { n: 2 }), curto:tr("temporada.uniforme_curto", { n: 2 }) },
              { url: t.uniforme_3_url, label:tr("temporada.uniforme_n", { n: 3 }), curto:tr("temporada.uniforme_curto", { n: 3 }) },
            ].filter(u => u.url);
            const comissao = [
              [tr("temporada.tecnico"), t.tecnico], [tr("temporada.presidente"), t.presidente], [tr("temporada.vice_pres"), t.vice_presidente],
              [tr("temporada.financeiro"), t.financeiro], [tr("temporada.vice_fin"), t.vice_financeiro], [tr("temporada.marca_jogos"), t.marca_jogos],
              [tr("temporada.redes"), t.resp_redes_sociais], [tr("temporada.eventos"), t.resp_eventos],
            ].filter(([,v]) => v);
            return (
              <div key={t.id_temporada} style={{ background:C.surface, border:`1px solid ${atual?C.gold:C.border}`, borderRadius:12, overflow:"hidden" }}>
                {/* Linha 1 — identidade: escudo + nome + período + ações */}
                <div style={{ display:"flex", alignItems:"center", gap:14, padding:14, background: atual ? C.gold+"11" : "transparent" }}>
                  {t.escudo_url
                    ? <img src={t.escudo_url} alt={tr("temporada.escudo_alt", { nome: t.nome })} style={{ width:56, height:56, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }}/>
                    : <div style={{ width:56, height:56, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:26, flexShrink:0 }}>🏆</div>
                  }
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                      <span style={{ fontWeight:800, fontSize:17, color:C.gold }}>{t.nome}</span>
                      {atual && <span style={{ fontSize:10, background:C.gold+"22", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:4, padding:"1px 6px", fontWeight:700 }}>{tr("temporada.atual")}</span>}
                      <span title={t.publico !== false ? tr("temporada.publica") : tr("temporada.privada")} style={{ fontSize:13 }}>{t.publico !== false ? "🌐" : "🔒"}</span>
                    </div>
                    <div style={{ fontSize:12, color:C.dim, marginTop:3 }}>{fmt(t.data_inicio)} &nbsp;—&nbsp; {fmt(t.data_fim)}</div>
                  </div>
                  {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"7px 14px", flexShrink:0 }} onClick={() => abrirEditar(t)}>{tr("comum.editar")}</Btn>}
                  {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"7px 14px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"temporada",idCol:"id_temporada",id:t.id_temporada,nome:t.nome,show,reload,onMudou,confirmar,tr})}>{tr("comum.excluir")}</Btn>}
                </div>

                {/* Linha 2 — uniformes em destaque + comissão */}
                {(uniformes.length > 0 || comissao.length > 0) && (
                  <div style={{ display:"flex", gap:16, flexWrap:"wrap", padding:"12px 14px", borderTop:`1px solid ${C.border}`, alignItems:"flex-start" }}>
                    {uniformes.length > 0 && (
                      <div style={{ display:"flex", gap:12 }}>
                        {uniformes.map((u,ui) => (
                          <div key={ui} style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
                            <img src={u.url} alt={u.label} style={{ width:46, height:46, objectFit:"contain", background:C.surf2, borderRadius:8, border:`1px solid ${C.border}`, padding:3 }}/>
                            <span style={{ fontSize:9, color:C.dim }}>{u.curto}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {comissao.length > 0 && (
                      <div style={{ flex:1, minWidth:180, display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(130px, 1fr))", gap:"6px 14px" }}>
                        {comissao.map(([label,val]) => (
                          <div key={label} style={{ minWidth:0 }}>
                            <span style={{ fontSize:9, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, display:"block" }}>{label}</span>
                            <span style={{ fontSize:13, color:C.cream, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", display:"block" }} title={val}>{val}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? tr("temporada.nova") : tr("temporada.editar")} onClose={() => setModal(null)} size="lg">
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={tr("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} placeholder={tr("temporada.nome_placeholder")} />
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("temporada.data_inicio")} type="date" value={form.data_inicio||""} onChange={e => set("data_inicio", e.target.value)} />
              <Input label={tr("temporada.data_fim")}   type="date" value={form.data_fim||""}    onChange={e => set("data_fim",    e.target.value)} />
            </div>
            <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4 }}>{tr("temporada.comissao")}</div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("temporada.tecnico")}          value={form.tecnico||""}          onChange={e => set("tecnico",          e.target.value)} />
              <Input label={tr("temporada.presidente")}       value={form.presidente||""}       onChange={e => set("presidente",       e.target.value)} />
              <Input label={tr("temporada.vice_presidente")}  value={form.vice_presidente||""}  onChange={e => set("vice_presidente",  e.target.value)} />
              <Input label={tr("temporada.financeiro")}       value={form.financeiro||""}       onChange={e => set("financeiro",       e.target.value)} />
              <Input label={tr("temporada.vice_financeiro")}  value={form.vice_financeiro||""}  onChange={e => set("vice_financeiro",  e.target.value)} />
              <Input label={tr("temporada.marca_jogos")}      value={form.marca_jogos||""}      onChange={e => set("marca_jogos",      e.target.value)} />
              <Input label={tr("temporada.resp_redes")}      value={form.resp_redes_sociais||""} onChange={e => set("resp_redes_sociais", e.target.value)} />
              <Input label={tr("temporada.resp_eventos")}    value={form.resp_eventos||""}     onChange={e => set("resp_eventos",     e.target.value)} />
            </div>
            <Input label={tr("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />

            {/* Escudo da temporada */}
            <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4 }}>{tr("temporada.escudo_temporada")}</div>
            <div style={{ display:"flex", alignItems:"center", gap:16 }}>
              {form.escudo_url
                ? <img src={form.escudo_url} alt={tr("temporada.escudo")} style={{ width:64, height:64, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
                : <div style={{ width:64, height:64, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24 }}>🏆</div>
              }
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <ImageUpload bucket="escudos" onUpload={url => set("escudo_url", url)} style={{ fontSize:11 }}/>
                {form.escudo_url && <button onClick={() => !readOnly && set("escudo_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:11 }}>✕ {tr("comum.remover")}</button>}
                <div style={{ fontSize:10, color:C.dim }}>{tr("temporada.escudo_opcional")}</div>
              </div>
            </div>

            {/* Uniformes */}
            <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4 }}>{tr("temporada.uniformes")}</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(90px, 1fr))", gap:12 }}>
              {/* Uniforme 1 */}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ fontSize:11, color:C.dim, fontWeight:700 }}>👕 {tr("temporada.uniforme_n", { n: 1 })}</div>
                {form.uniforme_1_url && (
                  <img src={form.uniforme_1_url} alt={tr("temporada.uniforme_n", { n: 1 })}
                    style={{ width:"100%", height:80, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.border}` }}/>
                )}
                <ImageUpload bucket="uniformes" value={form.uniforme_1_url} onUpload={url => set("uniforme_1_url", url)} nomeArquivo={`uniforme_1_${form.id_temporada||'novo'}`}/>
                {form.uniforme_1_url && (
                  <button onClick={() => !readOnly && set("uniforme_1_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:11 }}>✕ {tr("comum.remover")}</button>
                )}
              </div>
              {/* Uniforme 2 */}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ fontSize:11, color:C.dim, fontWeight:700 }}>👕 {tr("temporada.uniforme_n", { n: 2 })}</div>
                {form.uniforme_2_url && (
                  <img src={form.uniforme_2_url} alt={tr("temporada.uniforme_n", { n: 2 })}
                    style={{ width:"100%", height:80, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.border}` }}/>
                )}
                <ImageUpload bucket="uniformes" value={form.uniforme_2_url} onUpload={url => set("uniforme_2_url", url)} nomeArquivo={`uniforme_2_${form.id_temporada||'novo'}`}/>
                {form.uniforme_2_url && (
                  <button onClick={() => !readOnly && set("uniforme_2_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:11 }}>✕ {tr("comum.remover")}</button>
                )}
              </div>
              {/* Uniforme 3 */}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ fontSize:11, color:C.dim, fontWeight:700 }}>🧤 {tr("temporada.uniforme_n", { n: 3 })}</div>
                {form.uniforme_3_url && (
                  <img src={form.uniforme_3_url} alt={tr("temporada.uniforme_n", { n: 3 })}
                    style={{ width:"100%", height:80, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.border}` }}/>
                )}
                <ImageUpload bucket="uniformes" value={form.uniforme_3_url} onUpload={url => set("uniforme_3_url", url)} nomeArquivo={`uniforme_3_${form.id_temporada||'novo'}`}/>
                {form.uniforme_3_url && (
                  <button onClick={() => !readOnly && set("uniforme_3_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:11 }}>✕ {tr("comum.remover")}</button>
                )}
              </div>
            </div>

            {/* Toggle público temporada */}
            <div style={{ background: form.publico !== false ? C.win+"11" : C.loss+"11", border:`1px solid ${form.publico !== false ? C.win+"44" : C.loss+"44"}`, borderRadius:10, padding:"14px 16px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:12 }}>
              <div>
                <div style={{ fontWeight:700, fontSize:13, color: form.publico !== false ? C.win : C.loss, marginBottom:2 }}>
                  {form.publico !== false ? tr("temporada.publica_titulo") : tr("temporada.privada_titulo")}
                </div>
                <div style={{ fontSize:11, color:C.dim }}>
                  {form.publico !== false ? tr("temporada.aparece_publico") : tr("temporada.nao_aparece_publico")}
                </div>
              </div>
              <button onClick={() => set("publico", form.publico === false ? true : false)}
                style={{ flexShrink:0, width:48, height:26, borderRadius:13, border:"none", cursor:"pointer", position:"relative", background: form.publico !== false ? C.win : C.dim, transition:"background 0.2s" }}>
                <span style={{ position:"absolute", top:3, left: form.publico !== false ? 24 : 3, width:20, height:20, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
              </button>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" onClick={() => setModal(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CONFIGURAÇÕES DO TIME ─────────────────────────────────────
const MODULOS_ADMIN = [
  { id:"inicio", ic:"🏠", chave:"menu.inicio" },
  { id:"app", ic:"👁️", chave:"menu.visaoapp" },
  { id:"partidas", ic:"📅", chave:"menu.partidas" },
  { id:"jogadores", ic:"👕", chave:"menu.jogadores" },
  { id:"premiacao", ic:"🏆", chave:"menu.premiacao" },
  { id:"adversarios", ic:"⚔️", chave:"menu.adversarios" },
  { id:"campos", ic:"🏟️", chave:"menu.campos" },
  { id:"posicoes", ic:"🎯", chave:"menu.posicoes" },
  { id:"temporadas", ic:"📆", chave:"menu.temporadas" },
  { id:"time", ic:"⚙️", chave:"menu.meutime" },
  { id:"mensalidades", ic:"💰", chave:"menu.mensalidades" },
  { id:"caixa", ic:"💵", chave:"menu.caixa" },
  { id:"eventos", ic:"🎉", chave:"menu.eventos" },
  { id:"tiposmov", ic:"🏷️", chave:"menu.tiposmov" },
  { id:"times_internos", ic:"🆚", chave:"menu.times_internos" },
];

// Admin logado solicita um novo administrador para o time (com permissões por módulo).
// Vira uma solicitação pendente que o Super aprova no painel dele.
function ModalSolicitarAdmin({ idTime, onClose, show }) {
  const { t } = useIdioma();
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [saving, setSaving] = useState(false);
  const [perms, setPerms] = useState(() => {
    const m = {}; MODULOS_ADMIN.forEach(x => { m[x.id] = { pode_ver: ["inicio","app","partidas","jogadores","premiacao"].includes(x.id), pode_editar: false }; }); return m;
  });
  function toggle(modulo, campo) {
    setPerms(prev => ({ ...prev, [modulo]: {
      ...prev[modulo], [campo]: !prev[modulo][campo],
      ...(campo === "pode_ver" && prev[modulo].pode_ver ? { pode_editar: false } : {}),
      ...(campo === "pode_editar" && !prev[modulo].pode_editar ? { pode_ver: true } : {}),
    }}));
  }
  function todos(ver, editar) {
    const m = {}; MODULOS_ADMIN.forEach(x => { m[x.id] = { pode_ver: ver, pode_editar: editar }; }); setPerms(m);
  }
  async function enviar() {
    const em = email.trim().toLowerCase();
    const tel = telefone.replace(/\D/g, "");
    if (!/\S+@\S+\.\S+/.test(em)) { show(t("soladmin.erro_email"), "error"); return; }
    if (tel.length < 10) { show(t("soladmin.erro_telefone"), "error"); return; }
    setSaving(true);
    try {
      await api.post("solicitacao_admin", {
        id_time: idTime,
        email: em,
        telefone: tel,
        permissoes: MODULOS_ADMIN.map(m => ({ modulo: m.id, pode_ver: perms[m.id].pode_ver, pode_editar: perms[m.id].pode_editar })),
        status: "pendente",
        solicitado_por: emailUsuarioLogado() || null,
      });
      show(t("soladmin.enviada"));
      onClose();
    } catch (e) { show(t("soladmin.erro_enviar"), "error"); }
    finally { setSaving(false); }
  }
  const Sw = ({ on, onClick }) => (
    <button type="button" onClick={onClick} aria-pressed={on}
      style={{ width:38, height:22, borderRadius:11, border:"none", cursor:"pointer", position:"relative", background: on ? C.win : C.surf2, transition:"background .15s" }}>
      <span style={{ position:"absolute", top:2, left: on ? 18 : 2, width:18, height:18, borderRadius:"50%", background:"#fff", transition:"left .15s" }}/>
    </button>
  );
  return (
    <Modal title={t("soladmin.titulo")} onClose={onClose}>
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>
          {t("soladmin.intro_antes")}<b style={{color:C.cream}}>{t("soladmin.ver")}</b>{t("soladmin.intro_meio")}<b style={{color:C.cream}}>{t("soladmin.editar")}</b>{t("soladmin.intro_depois")}
        </div>
        <Input label={t("soladmin.email_label")} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder={t("soladmin.email_placeholder")}/>
        <Input label={t("soladmin.telefone_label")} value={telefone} onChange={e=>setTelefone(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={13} placeholder={t("soladmin.telefone_placeholder")}/>
        <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
          <Btn variant="secondary" style={{ fontSize:11, padding:"5px 12px" }} onClick={()=>todos(true,true)}>{t("soladmin.liberar_tudo")}</Btn>
          <Btn variant="secondary" style={{ fontSize:11, padding:"5px 12px", color:C.loss }} onClick={()=>todos(false,false)}>{t("soladmin.bloquear_tudo")}</Btn>
        </div>
        <div style={{ border:`1px solid ${C.border}`, borderRadius:10, overflow:"hidden" }}>
          <div style={{ display:"flex", background:C.surf2, padding:"8px 12px", fontSize:11, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>
            <span style={{ flex:1 }}>{t("soladmin.modulo")}</span><span style={{ width:60, textAlign:"center" }}>{t("soladmin.ver")}</span><span style={{ width:60, textAlign:"center" }}>{t("comum.editar")}</span>
          </div>
          {MODULOS_ADMIN.map((m,i) => (
            <div key={m.id} style={{ display:"flex", alignItems:"center", padding:"9px 12px", background: i%2===0?C.surface:C.bg, borderTop:`1px solid ${C.border}` }}>
              <span style={{ flex:1, fontSize:13, color:C.cream, fontWeight:600 }}>{m.ic} {t(m.chave)}</span>
              <span style={{ width:60, display:"flex", justifyContent:"center" }}><Sw on={perms[m.id].pode_ver} onClick={()=>toggle(m.id,"pode_ver")}/></span>
              <span style={{ width:60, display:"flex", justifyContent:"center" }}><Sw on={perms[m.id].pode_editar} onClick={()=>toggle(m.id,"pode_editar")}/></span>
            </div>
          ))}
        </div>
        <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
          <Btn variant="secondary" onClick={onClose}>{t("comum.cancelar")}</Btn>
          <Btn onClick={enviar} disabled={saving}>{saving ? t("login.enviando") : t("soladmin.enviar")}</Btn>
        </div>
      </div>
    </Modal>
  );
}

function ConfigTime({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const { data: times, loading, reload } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=*&limit=1`) : Promise.resolve([]), [idTime]);
  const { data: campos  } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=*&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const [ufSede, setUfSede] = useState("RS");
  const { data: cidades } = useQuery(() => ufSede ? api.get(`cidade?estado=eq.${ufSede}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [ufSede]);
  const { data: tipos   } = useQuery(() => api.get(`tipo_time?select=*&status=eq.Ativo&order=descricao.asc`));
  // Quantas posições cada tipo tem — entre tipos duplicados ("Futebol de Campo"
  // x2), o select mostra só o que tem posições, nunca o órfão vazio.
  const { data: _posPorTipo } = useQuery(() => api.get(`posicao?select=id_tipo_time,nome,data_fim`).catch(() => []));
  const [form, setForm]   = useState(null);
  const [saving, setSaving] = useState(false);
  const [tipoOriginal, setTipoOriginal] = useState("");
  const [subtipoOriginal, setSubtipoOriginal] = useState("");
  const [confirmaTroca, setConfirmaTroca] = useState(null); // {qtd, motivo:'tipo'|'subtipo'} quando precisa confirmar
  const [textoConfirma, setTextoConfirma] = useState("");
  const [dirty, setDirty] = useState(false); // há alterações não salvas?
  const [pedirAdmin, setPedirAdmin] = useState(false); // modal de solicitar novo admin
  const { data: solicitacoesPend, reload: reloadSolic } = useQuery(() => idTime ? api.get(`solicitacao_admin?id_time=eq.${idTime}&status=eq.pendente&select=id_solicitacao,email,criado_em&order=criado_em.desc`).catch(()=>[]) : Promise.resolve([]), [idTime]);
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setDirty(true); };
  // É turma fechada? (pelo tipo selecionado no form)
  const tipoSelecionado = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(form?.id_tipo_time));
  const ehTurmaFechada = !!tipoSelecionado?.eh_turma_fechada;
  const _qtdPosPorTipo = {};
  (_posPorTipo||[]).forEach(p => { if (p.id_tipo_time && !p.data_fim && !posicaoMesclada(p)) _qtdPosPorTipo[p.id_tipo_time] = (_qtdPosPorTipo[p.id_tipo_time]||0) + 1; });
  const tiposUnicos = tiposSemDuplicar(tipos, _qtdPosPorTipo);
  // Se o time já está num tipo duplicado/órfão, ele continua na lista (pelo valor
  // atual) para a troca ser decisão do usuário, não efeito colateral silencioso.
  const tiposDoSelect = [...tiposUnicos];
  [form?.id_tipo_time, form?.id_subtipo].forEach(idAtual => {
    const atual = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(idAtual));
    if (atual && !tiposDoSelect.some(tp => tp.id_tipo_time === atual.id_tipo_time)) tiposDoSelect.push(atual);
  });
  const subtiposDisponiveis = tiposDoSelect.filter(tp => !tp.eh_turma_fechada);

  useEffect(() => {
    if (times?.[0] && !form) {
      const tm = times[0];
      setForm({ ...tm, id_campo: tm.id_campo ? String(tm.id_campo) : "", id_cidade_sede: tm.id_cidade_sede ? String(tm.id_cidade_sede) : "", id_tipo_time: tm.id_tipo_time ? String(tm.id_tipo_time) : "", id_subtipo: tm.id_subtipo ? String(tm.id_subtipo) : "", data_fundacao: tm.data_fundacao ? tm.data_fundacao.split("T")[0] : "" });
      setTipoOriginal(tm.id_tipo_time ? String(tm.id_tipo_time) : "");
      setSubtipoOriginal(tm.id_subtipo ? String(tm.id_subtipo) : "");
      // Descobre a UF da cidade-sede atual para pré-selecionar o dropdown de estado
      if (tm.id_cidade_sede) {
        api.get(`cidade?id_cidade=eq.${tm.id_cidade_sede}&select=estado&limit=1`)
          .then(d => { if (d?.[0]?.estado) setUfSede(d[0].estado); })
          .catch(() => {});
      }
    }
  }, [times]);

  function aplicarTipo(id_tipo) {
    const tipo = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(id_tipo));
    if (!tipo) return;
    setDirty(true);
    setForm(f => ({ ...f,
      id_tipo_time: String(id_tipo),
      numero_titulares: tipo.numero_titulares,
      quantidade_periodos: tipo.quantidade_periodos,
      minutos_padrao_periodo: tipo.minutos_padrao_periodo,
      permite_acrescimos: tipo.permite_acrescimos,
    }));
  }

  async function salvar() {
    if (!form?.nome?.trim()) { show(t("config.erro_nome"), "error"); return; }
    if (form.telefone && !telefoneValido(form.telefone)) { show(t("comum.telefone_invalido"), "error"); return; }
    if (form.data_fundacao && form.data_fundacao > hojeLocalYMD()) { show(t("config.erro_fundacao"), "error"); return; }
    if (form.valor_mensalidade !== "" && form.valor_mensalidade != null && !(Number(form.valor_mensalidade) >= 0)) { show(t("config.erro_mensalidade_neg"), "error"); return; }
    if (form.saldo_inicial !== "" && form.saldo_inicial != null && !(Number(form.saldo_inicial) >= 0)) { show(t("config.erro_saldo_neg"), "error"); return; }
    const _tit=Number(form.numero_titulares), _per=Number(form.quantidade_periodos), _min=Number(form.minutos_padrao_periodo);
    if (form.numero_titulares && (!Number.isInteger(_tit)||_tit<1||_tit>15)) { show(t("config.erro_titulares"), "error"); return; }
    if (form.quantidade_periodos && (!Number.isInteger(_per)||_per<1||_per>4)) { show(t("config.erro_periodos"), "error"); return; }
    if (form.minutos_padrao_periodo && (!Number.isInteger(_min)||_min<1||_min>90)) { show(t("config.erro_minutos"), "error"); return; }
    if (form.raio_busca_km && !(Number(form.raio_busca_km)>0&&Number(form.raio_busca_km)<=500)) { show(t("config.erro_raio"), "error"); return; }
    const _mensOriginal = times?.[0]?.valor_mensalidade;
    if (_mensOriginal != null && form.valor_mensalidade !== "" && Number(form.valor_mensalidade) !== Number(_mensOriginal)) {
      if (!(await confirmar(t("config.trocar_mensalidade", { de: fmtMoeda(_mensOriginal), para: fmtMoeda(form.valor_mensalidade) }), { textoOk:t("config.trocar_mensalidade_ok") }))) return;
    }
    // Detecta troca de tipo OU de subtipo — ambas zeram posições dos jogadores
    const tipoMudou = tipoOriginal && form.id_tipo_time && String(form.id_tipo_time) !== String(tipoOriginal);
    const subtipoMudou = ehTurmaFechada && form.id_subtipo && String(form.id_subtipo) !== String(subtipoOriginal);
    if ((tipoMudou || subtipoMudou) && !confirmaTroca) {
      try {
        const jogs = await api.get(`jogador?id_jogador=gt.0&id_time=eq.${form.id_time}&id_posicao=not.is.null&select=id_jogador`);
        setTextoConfirma("");
        setConfirmaTroca({ qtd: (jogs||[]).length, motivo: tipoMudou ? "tipo" : "subtipo" });
      } catch {
        setConfirmaTroca({ qtd: 0, motivo: tipoMudou ? "tipo" : "subtipo" });
      }
      return;
    }
    await salvarDefinitivo(false);
  }

  function aplicarSubtipo(id_sub) {
    const sub = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(id_sub));
    setForm(f => ({ ...f,
      id_subtipo: String(id_sub),
      ...(sub ? {
        numero_titulares: sub.numero_titulares,
        quantidade_periodos: sub.quantidade_periodos,
        minutos_padrao_periodo: sub.minutos_padrao_periodo,
        permite_acrescimos: sub.permite_acrescimos,
      } : {}),
    }));
  }

  async function salvarDefinitivo(zerarPosicoes) {
    setSaving(true);
    try {
      const body = {
        nome: form.nome, telefone: form.telefone||null,
        escudo_url: form.escudo_url||null,
        id_campo: form.id_campo ? Number(form.id_campo) : null,
        id_cidade_sede: form.id_cidade_sede ? Number(form.id_cidade_sede) : null,
        id_tipo_time: form.id_tipo_time ? Number(form.id_tipo_time) : null,
        id_subtipo: (ehTurmaFechada && form.id_subtipo) ? Number(form.id_subtipo) : null,
        valor_mensalidade: form.valor_mensalidade ? Number(form.valor_mensalidade) : null,
        saldo_inicial: form.saldo_inicial ? Number(form.saldo_inicial) : 0,
        data_fundacao: form.data_fundacao||null,
        numero_titulares: form.numero_titulares ? Number(form.numero_titulares) : null,
        quantidade_periodos: form.quantidade_periodos ? Number(form.quantidade_periodos) : null,
        minutos_padrao_periodo: form.minutos_padrao_periodo ? Number(form.minutos_padrao_periodo) : null,
        permite_acrescimos: form.permite_acrescimos||"N",
        tecnico: form.tecnico||null, presidente: form.presidente||null,
        vice_presidente: form.vice_presidente||null, financeiro: form.financeiro||null,
        vice_financeiro: form.vice_financeiro||null, marca_jogos: form.marca_jogos||null,
        resp_redes_sociais: form.resp_redes_sociais||null, resp_eventos: form.resp_eventos||null,
        raio_busca_km: form.raio_busca_km ? Number(form.raio_busca_km) : 50,
        observacoes: form.observacoes||null, publico: form.publico !== false
      };
      // Modo de registro de gols: só para time normal e nunca grava nulo
      // (regra: depois de definido, não volta a ficar indefinido).
      if (!ehTurmaFechada && (form.modo_gol === "simples" || form.modo_gol === "detalhado")) {
        body.modo_gol = form.modo_gol;
      }
      await api.patch(`time?id_time=eq.${form.id_time}`, body);
      // Se trocou o tipo de time: zera a posição dos jogadores (cadastro atual),
      // preservando o histórico das partidas (participacao não é tocada).
      if (zerarPosicoes) {
        try {
          await api.patch(`jogador?id_time=eq.${form.id_time}&id_jogador=gt.0`, { id_posicao: null }, { permitirZero:true });
          show(t("config.tipo_alterado"));
        } catch(e) {
          show(t("config.erro_limpar_posicoes"), "error");
        }
      } else {
        show(t("config.salvas"));
        setDirty(false);
      }
      setTipoOriginal(form.id_tipo_time ? String(form.id_tipo_time) : "");
      setSubtipoOriginal(form.id_subtipo ? String(form.id_subtipo) : "");
      setConfirmaTroca(null); setTextoConfirma("");
      reload();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  if (loading) return <Spinner />;
  if (!form) return (
    <Card style={{ padding:24, textAlign:"center" }}>
      <div style={{ fontSize:14, color:C.dim }}>{t("config.erro_carregar")}</div>
    </Card>
  );

  return (
    <Card style={{ padding:24 }}>
      <style>{`
        .identidade-row{display:flex;align-items:flex-start;gap:20px}
        .cfg-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .cfg-grid-auto{display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:12px}
        .identidade-row .cfg-grid-2{flex:1}
        @media(max-width:480px){
          .identidade-row{flex-direction:column;align-items:center}
          .identidade-row .cfg-grid-2{width:100%}
          .cfg-grid-2{grid-template-columns:1fr}
          .cfg-grid-auto{grid-template-columns:1fr}
        }
      `}</style>
      {dialogo}
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

        {/* Identidade do Time */}
        <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.identidade")}</div>
        <div className="identidade-row">
          <ImageUpload label={t("temporada.escudo")} value={form.escudo_url||""} onUpload={url => set("escudo_url", url)} bucket="escudos" nomeArquivo={`time_${form.id_time}`}/>
          <div className="cfg-grid-2">
            <Input label={t("config.nome_time")} value={form.nome||""} onChange={e => set("nome", e.target.value)}/>
            <div><Input label={t("config.telefone")} value={form.telefone||""} onChange={e => set("telefone", e.target.value)}/>{form.publico!==false&&<div style={{fontSize:11,color:C.gold,marginTop:4}}>{t("config.telefone_publico")}</div>}</div>
            <Input label={t("config.data_fundacao")} type="date" value={form.data_fundacao||""} onChange={e => set("data_fundacao", e.target.value)}/>
            <Select label={t("config.estado_uf")} value={ufSede} onChange={e => { setUfSede(e.target.value); set("id_cidade_sede", ""); }}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <Select label={t("config.cidade_sede")} value={form.id_cidade_sede||""} onChange={e => set("id_cidade_sede", e.target.value)}>
              <option value="">{cidades === null ? t("comum.carregando") : t("comum.selecione")}</option>
              {(cidades||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
            </Select>
            <Select label={t("config.campo_principal")} value={form.id_campo||""} onChange={e => set("id_campo", e.target.value)}>
              <option value="">{t("comum.selecione")}</option>
              {(campos||[]).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
            </Select>
            <Input label={t("config.valor_mensalidade")} type="number" min="0" step="0.01" value={form.valor_mensalidade||""} onChange={e => set("valor_mensalidade", e.target.value)}/>
            <Input label={t("config.raio_busca")} type="number" min="1" step="1" value={form.raio_busca_km ?? 50} onChange={e => set("raio_busca_km", e.target.value)}/>
            {!ehTurmaFechada && (
              <Select label={t("config.registro_gols")} value={form.modo_gol||""} onChange={e => set("modo_gol", e.target.value)}>
                <option value="" disabled>{t("config.selecione_ellipsis")}</option>
                <option value="simples">{t("config.modo_simples")}</option>
                <option value="detalhado">{t("config.modo_detalhado")}</option>
              </Select>
            )}
            <Input label={t("config.saldo_inicial")} type="number" step="0.01" value={form.saldo_inicial||""} onChange={e => set("saldo_inicial", e.target.value)}/>
          </div>
        </div>

        {/* Tipo de Time */}
        <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.tipo_time")}</div>
        <div className="cfg-grid-2" style={{ alignItems:"end" }}>
          <Select label={t("config.tipo_time")} value={form.id_tipo_time||""} onChange={e => aplicarTipo(e.target.value)}>
            <option value="">{t("comum.selecione")}</option>
            {tiposDoSelect.map(tp => <option key={tp.id_tipo_time} value={tp.id_tipo_time}>{tp.descricao}</option>)}
          </Select>
          <div style={{ fontSize:11, color:C.dim, fontStyle:"italic", paddingBottom:4 }}>
            {t("config.tipo_dica")}
          </div>
        </div>

        {ehTurmaFechada && (
          <div className="cfg-grid-2" style={{ alignItems:"end" }}>
            <Select label={t("config.modalidade")} value={form.id_subtipo||""} onChange={e => aplicarSubtipo(e.target.value)}>
              <option value="">{t("config.selecione_modalidade")}</option>
              {subtiposDisponiveis.map(tp => <option key={tp.id_tipo_time} value={tp.id_tipo_time}>{tp.descricao}</option>)}
            </Select>
            <div style={{ fontSize:11, color:C.dim, fontStyle:"italic", paddingBottom:4 }}>
              {t("config.modalidade_dica")}
            </div>
          </div>
        )}

        {/* Regras do Jogo */}
        <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.regras_jogo")}</div>
        <div className="cfg-grid-auto">
          <Input label={t("config.num_titulares")}    type="number" min="1" value={form.numero_titulares||""} onChange={e => set("numero_titulares", e.target.value)} />
          <Input label={t("config.qtd_periodos")}   type="number" min="1" value={form.quantidade_periodos||""} onChange={e => set("quantidade_periodos", e.target.value)} />
          <Input label={t("config.min_periodo")} type="number" min="1" value={form.minutos_padrao_periodo||""} onChange={e => set("minutos_padrao_periodo", e.target.value)} />
          <Select label={t("config.permite_acrescimos")} value={form.permite_acrescimos||"N"} onChange={e => set("permite_acrescimos", e.target.value)}>
            <option value="N">{t("comum.nao")}</option>
            <option value="S">{t("comum.sim")}</option>
          </Select>
        </div>

        <details open={!!(form.tecnico||form.presidente||form.vice_presidente||form.financeiro||form.vice_financeiro||form.marca_jogos||form.resp_redes_sociais||form.resp_eventos)}>
          <summary style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4, borderLeft:`3px solid ${C.gold}`, paddingLeft:10, cursor:"pointer", listStyle:"none" }}>
            {t("config.comissao_atual")} <span style={{ color:C.dim, fontWeight:400, textTransform:"none" }}>{t("config.toque_expandir")}</span>
          </summary>
          <div className="cfg-grid-2" style={{ marginTop:14 }}>
            <Input label={t("temporada.tecnico")}         value={form.tecnico||""}         onChange={e => set("tecnico",          e.target.value)} />
            <Input label={t("temporada.presidente")}      value={form.presidente||""}      onChange={e => set("presidente",       e.target.value)} />
            <Input label={t("temporada.vice_presidente")} value={form.vice_presidente||""} onChange={e => set("vice_presidente",  e.target.value)} />
            <Input label={t("temporada.financeiro")}      value={form.financeiro||""}      onChange={e => set("financeiro",       e.target.value)} />
            <Input label={t("temporada.vice_financeiro")} value={form.vice_financeiro||""} onChange={e => set("vice_financeiro",  e.target.value)} />
            <Input label={t("temporada.marca_jogos")}     value={form.marca_jogos||""}     onChange={e => set("marca_jogos",      e.target.value)} />
            <Input label={t("temporada.resp_redes")}     value={form.resp_redes_sociais||""} onChange={e => set("resp_redes_sociais", e.target.value)} />
            <Input label={t("temporada.resp_eventos")}   value={form.resp_eventos||""}    onChange={e => set("resp_eventos",     e.target.value)} />
          </div>
        </details>
        <Input label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
        {/* Toggle público/privado */}
        <div style={{ background: form.publico !== false ? C.win+"11" : C.loss+"11", border:`1px solid ${form.publico !== false ? C.win+"44" : C.loss+"44"}`, borderRadius:10, padding:"16px 20px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:16 }}>
          <div>
            <div style={{ fontWeight:700, fontSize:14, color: form.publico !== false ? C.win : C.loss, marginBottom:4 }}>
              {form.publico !== false ? t("config.perfil_publico") : t("config.perfil_privado")}
            </div>
            <div style={{ fontSize:12, color:C.dim, lineHeight:1.5 }}>
              {form.publico !== false
                ? t("config.perfil_publico_desc")
                : t("config.perfil_privado_desc")}
            </div>
          </div>
          <button
            onClick={() => set("publico", form.publico === false ? true : false)}
            style={{ flexShrink:0, width:52, height:28, borderRadius:14, border:"none", cursor:"pointer", position:"relative", background: form.publico !== false ? C.win : C.dim, transition:"background 0.2s" }}>
            <span style={{ position:"absolute", top:3, left: form.publico !== false ? 26 : 3, width:22, height:22, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
          </button>
        </div>

        {/* Barra de salvar: fica visível (sticky) assim que houver alteração — sem precisar rolar até o fim */}
        {(dirty || saving) && !readOnly ? (
          <div style={{ position:"sticky", bottom:0, background:"#091F15ee", backdropFilter:"blur(4px)",
            borderTop:`1px solid ${C.gold}`, borderRadius:"0 0 12px 12px", padding:"12px 16px",
            display:"flex", alignItems:"center", justifyContent:"flex-end", gap:10, zIndex:50,
            margin:"8px -24px -24px -24px" }}>
            <span style={{ marginRight:"auto", fontSize:12, color:C.gold, fontWeight:700 }}>{t("config.alteracoes_nao_salvas")}</span>
            <Btn onClick={salvar} disabled={saving}>{saving ? t("comum.salvando") : t("config.salvar_config")}</Btn>
          </div>
        ) : (
          <div style={{ display:"flex", justifyContent:"flex-end", marginTop:8 }}>
            <Btn onClick={salvar} disabled={saving || readOnly}>{readOnly ? t("comum.somente_leitura") : t("config.salvar_config")}</Btn>
          </div>
        )}
      </div>

      {confirmaTroca && (
        <Modal title={confirmaTroca.motivo === "subtipo" ? t("config.trocar_modalidade_titulo") : t("config.trocar_tipo_titulo")} onClose={() => { setConfirmaTroca(null); setTextoConfirma(""); }}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ background:`${C.loss}1A`, border:`1px solid ${C.loss}55`, borderRadius:8, padding:"12px 14px", fontSize:14, color:C.cream, lineHeight:1.5 }}>
              {confirmaTroca.motivo === "subtipo"
                ? <>{t("config.troca_modalidade_antes")}<b>{t("config.posicoes_removidas")}</b></>
                : <>{t("config.troca_tipo_antes")}<b>{t("config.posicoes_removidas")}</b></>}
              {confirmaTroca.qtd > 0 ? <>{t("config.afeta_sing")}<b>{t("config.afeta_jogadores", { n: confirmaTroca.qtd })}</b>{t("config.afeta_depois")}</> : "."}
              <br/><br/>
              {t("config.recadastrar_antes")}<b>{t("config.recadastrar_negrito")}</b>{t("config.recadastrar_meio")}{confirmaTroca.motivo === "subtipo" ? t("config.nova_modalidade") : t("config.novo_tipo")}{t("config.historico_preservado")}
              <br/><br/>
              <b>{t("config.nao_desfeita")}</b>
            </div>
            <div>
              <div style={{ fontSize:13, color:C.dim, marginBottom:6 }}>{t("config.digite_antes")}<b style={{color:C.gold}}>TROCAR</b>{t("config.digite_depois")}</div>
              <Input value={textoConfirma} onChange={e => setTextoConfirma(e.target.value)} placeholder={t("config.digite_placeholder")}/>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" onClick={() => { setConfirmaTroca(null); setTextoConfirma(""); }}>{t("comum.cancelar")}</Btn>
              <Btn variant="danger" disabled={textoConfirma.trim().toUpperCase() !== "TROCAR" || saving}
                onClick={() => salvarDefinitivo(true)}>
                {saving ? t("comum.salvando") : t("config.confirmar_troca")}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {!readOnly && (
        <div style={{ marginTop:24, paddingTop:20, borderTop:`1px solid ${C.border}` }}>
          <div style={{ fontSize:11, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:8, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.admins_time")}</div>
          <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12 }}>
            {t("config.admins_desc")}
          </div>
          <Btn onClick={() => setPedirAdmin(true)}>{t("config.solicitar_admin")}</Btn>
          {(solicitacoesPend||[]).map(sol=>(
            <div key={sol.id_solicitacao} style={{display:"flex",gap:10,alignItems:"center",marginTop:10,fontSize:13,color:C.dim}}>
              <span>{t("config.solicitacao_pendente")} <b style={{color:C.cream}}>{sol.email}</b></span>
              <Btn variant="secondary" style={{fontSize:11,padding:"4px 10px",color:C.loss}} onClick={async()=>{ if(!(await confirmar(t("config.cancelar_solicitacao_q", { email: sol.email }), { perigoso:true, textoOk:t("config.cancelar_solicitacao") })))return; try{ await api.patch(`solicitacao_admin?id_solicitacao=eq.${sol.id_solicitacao}`,{status:"cancelada"}); show(t("config.solicitacao_cancelada")); reloadSolic(); }catch(e){ try{ await api.delete(`solicitacao_admin?id_solicitacao=eq.${sol.id_solicitacao}`); show(t("config.solicitacao_cancelada")); reloadSolic(); }catch(e2){ show(t("config.erro_cancelar_solicitacao"),"error"); } } }}>{t("config.cancelar_solicitacao")}</Btn>
            </div>
          ))}
        </div>
      )}
      {pedirAdmin && <ModalSolicitarAdmin idTime={idTime} show={show} onClose={() => setPedirAdmin(false)}/>}
    </Card>
  );
}

// ============================================================================
// Craque da Partida / Encontro — votação da galera (bloco compartilhado)
// tipo: "partida" | "encontro" · placarPronto: trava (não abre sem placar salvo)
// ============================================================================
function BlocoCraque({ tipo, idRef, idTime, placarPronto, estado, idCraque, elegiveis, dataRef, time, subtitulo, onMudou, show, readOnly }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [token, setToken] = useState(null);
  const [tally, setTally] = useState(null);
  const [abrindo, setAbrindo] = useState(false);
  const [modalCoroar, setModalCoroar] = useState(false);
  const [escolhaCraque, setEscolhaCraque] = useState(null);
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/craque?t=` : "/craque?t=";

  // busca token existente do craque
  async function carregarToken() {
    try {
      const r = await api.get(`link_craque?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=token&limit=1`);
      if (r?.[0]?.token) setToken(r[0].token);
    } catch { /* best-effort */ }
  }
  useEffect(() => { if (idRef) carregarToken(); /* eslint-disable-next-line */ }, [idRef]);

  // apuração (quando aberta/encerrada)
  async function apurar(tk) {
    const tkUso = tk || token; if (!tkUso) return;
    try {
      const r = await api.post("rpc/craque_apurar", { p_token: tkUso });
      if (!r?.erro) setTally(r.resultado || []);
    } catch { /* best-effort */ }
  }
  useEffect(() => { if (token && (estado === "aberta" || estado === "encerrada")) apurar(token); /* eslint-disable-next-line */ }, [token, estado]);

  async function garantirToken() {
    if (token) return token;
    const existentes = await api.get(`link_craque?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=token&limit=1`);
    if (existentes?.[0]?.token) { setToken(existentes[0].token); return existentes[0].token; }
    const novo = (crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, "") : (Math.random().toString(36).slice(2) + Date.now().toString(36)));
    const expira = dataRef ? new Date(dataParede(dataRef).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString() : null;
    await api.post("link_craque", { token: novo, tipo, id_ref: idRef, id_time: idTime, expira_em: expira });
    setToken(novo);
    return novo;
  }

  async function abrirVotacao() {
    setAbrindo(true);
    try {
      await garantirToken();
      const tabela = tipo === "partida" ? "partida" : "encontro";
      const idCol = tipo === "partida" ? "id_partida" : "id_encontro";
      await api.patch(`${tabela}?${idCol}=eq.${idRef}`, { votacao_craque: "aberta", id_craque: null });
      show(tr("craque.votacao_aberta_msg"));
      onMudou && onMudou();
    } catch (e) { show(tr("craque.erro_abrir", { msg: e.message }), "error"); }
    finally { setAbrindo(false); }
  }

  async function reabrir() {
    try {
      const tabela = tipo === "partida" ? "partida" : "encontro";
      const idCol = tipo === "partida" ? "id_partida" : "id_encontro";
      await api.patch(`${tabela}?${idCol}=eq.${idRef}`, { votacao_craque: "aberta", id_craque: null });
      show(tr("craque.votacao_reaberta")); onMudou && onMudou();
    } catch (e) { show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  function abrirCoroar() {
    const ord = [...(tally || [])].sort((a, b) => b.votos - a.votos);
    setEscolhaCraque(ord?.[0]?.id_jogador || null);
    setModalCoroar(true);
  }

  async function coroar() {
    if (!escolhaCraque) { show(tr("craque.escolha_craque"), "error"); return; }
    try {
      const tabela = tipo === "partida" ? "partida" : "encontro";
      const idCol = tipo === "partida" ? "id_partida" : "id_encontro";
      await api.patch(`${tabela}?${idCol}=eq.${idRef}`, { votacao_craque: "encerrada", id_craque: escolhaCraque });
      show(tr("craque.coroado_msg")); setModalCoroar(false); onMudou && onMudou();
    } catch (e) { show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  async function copiarLink() {
    try {
      const tk = await garantirToken();
      await navigator.clipboard.writeText(urlBase + tk);
      show(tr("craque.link_copiado"));
    } catch { show(tr("craque.erro_copiar"), "error"); }
  }

  const inic = (j) => ((j.apelido || j.nome || "?").trim().slice(0, 2)).toUpperCase();
  const ord = [...(tally || [])].sort((a, b) => b.votos - a.votos);

  // ── Card compartilhável do craque coroado (canvas, padrão dos outros cards) ──
  const [gerandoCard, setGerandoCard] = useState(false);
  function carregarFoto(url) {
    return new Promise((resolve) => {
      if (!url || _cardSemFoto) { resolve(null); return; }
      const img = new Image(); img.crossOrigin = "anonymous";
      const timer = setTimeout(() => resolve(null), 4000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = url;
    });
  }
  async function desenharCardCraque() {
    const W = 1080, H = 1080;
    await carregarLogo();
    const craque = (elegiveis || []).find(j => j.id_jogador === idCraque);
    const votos = ord.find(x => x.id_jogador === idCraque)?.votos || 0;
    const foto = await carregarFoto(craque?.foto_url);
    const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(W/2, 360, 60, W/2, 360, 820);
    grad.addColorStop(0, "#0a4030"); grad.addColorStop(1, "#00332a");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#8FAF9A", SURF = "#174D36";
    ctx.textAlign = "center";

    // cabeçalho
    ctx.fillStyle = GOLD; ctx.font = "800 44px Arial";
    ctx.fillText(tr(tipo === "encontro" ? "craque.card_titulo_encontro" : "craque.card_titulo_partida"), W/2, 92);
    ctx.fillStyle = DIM; ctx.font = "26px Arial";
    const dataFmt = dataRef ? fmtDataParede(dataRef) : "";
    ctx.fillText([subtitulo, dataFmt].filter(Boolean).join(" · ").slice(0, 48), W/2, 134);

    // foto circular com borda dourada
    const cx = W/2, cy = 360, r = 150;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.closePath(); ctx.clip();
    if (foto) {
      const s = Math.max((2*r)/foto.width, (2*r)/foto.height);
      const dw = foto.width*s, dh = foto.height*s;
      ctx.drawImage(foto, cx-dw/2, cy-dh/2, dw, dh);
    } else {
      ctx.fillStyle = SURF; ctx.fillRect(cx-r, cy-r, 2*r, 2*r);
      ctx.fillStyle = CREAM; ctx.font = "800 110px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(craque ? inic(craque) : "🏆", cx, cy+4); ctx.textBaseline = "alphabetic";
    }
    ctx.restore();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.stroke();
    // medalha
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(cx+r-20, cy+r-20, 46, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#00332a"; ctx.font = "44px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("🏆", cx+r-20, cy+r-16); ctx.textBaseline = "alphabetic";

    // nome
    ctx.fillStyle = CREAM; ctx.font = "800 80px Arial"; ctx.textAlign = "center";
    ctx.fillText((craque ? (craque.apelido || craque.nome) : "—").toUpperCase().slice(0, 18), W/2, 620);
    ctx.fillStyle = DIM; ctx.font = "30px Arial";
    const sub = [craque?.posicao ? nomePosicaoExibicao(tr, craque.posicao) : null, craque?.camisa != null ? tr("craque.camisa_n", { n: craque.camisa }) : null].filter(Boolean).join(" · ");
    if (sub) ctx.fillText(sub, W/2, 664);

    // selo de votos
    ctx.font = "700 34px Arial";
    const txt = tr(votos === 1 ? "craque.card_votos_sing" : "craque.card_votos_plur", { n: votos });
    const tw = ctx.measureText(txt).width + 76;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    const bx = W/2 - tw/2, by = 716, bh = 74;
    ctx.beginPath(); ctx.moveTo(bx+37, by); ctx.arcTo(bx+tw, by, bx+tw, by+bh, 37); ctx.arcTo(bx+tw, by+bh, bx, by+bh, 37); ctx.arcTo(bx, by+bh, bx, by, 37); ctx.arcTo(bx, by, bx+tw, by, 37); ctx.closePath();
    ctx.fillStyle = "rgba(232,160,32,0.15)"; ctx.fill(); ctx.stroke();
    ctx.fillStyle = CREAM; ctx.fillText(txt, W/2, by+49);

    // frase
    ctx.fillStyle = DIM; ctx.font = "28px Arial";
    ctx.fillText(tr("craque.card_frase"), W/2, 860);

    // rodapé marca
    desenharLogoCard(ctx, _logoCache, 90, H-92, 40, "⚽");
    ctx.textAlign = "left";
    ctx.fillStyle = GOLD; ctx.font = "800 30px Arial"; ctx.fillText(time?.nome || "Nerd do Campo", 150, H-96);
    ctx.fillStyle = DIM; ctx.font = "24px Arial"; ctx.fillText("nerddocampo.com.br", 150, H-60);
    ctx.textAlign = "center";
    return canvas;
  }
  async function compartilharCard() {
    setGerandoCard(true);
    try {
      await compartilharCanvas(desenharCardCraque,`${tr("craque.arquivo_card")}.png`,null,show);
    } catch (e) { if (e?.name !== "AbortError") show(tr("craque.card_erro"), "error"); }
    finally { setGerandoCard(false); }
  }

  const maxVotos = ord?.[0]?.votos || 1;
  const empatados = ord.filter(x => x.votos === maxVotos);
  const craqueObj = (elegiveis || []).find(j => j.id_jogador === idCraque);

  return (
    <Card style={{ padding: "20px 24px" }}>
      {dialogo}
      <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 14 }}>
        {tr(tipo === "encontro" ? "craque.titulo_encontro" : "craque.titulo_partida")}
      </div>

      {/* Sem placar: trava */}
      {!placarPronto && (estado == null || estado === undefined) ? (
        <div style={{ color: C.dim, fontSize: 13 }}>
          {tr("craque.travado_antes")}<b style={{ color: C.cream }}>{tr("craque.travado_negrito")}</b>{tr("craque.travado_depois")}
        </div>
      ) : estado == null || estado === undefined ? (
        <>
          <div style={{ color: C.dim, fontSize: 13, marginBottom: 14 }}>{tr("craque.abrir_desc")}</div>
          {!readOnly && <Btn onClick={abrirVotacao} disabled={abrindo}>{abrindo ? tr("craque.abrindo") : tr("craque.abrir_btn")}</Btn>}
        </>
      ) : estado === "aberta" ? (
        <>
          <div style={{ background: C.surf2, borderRadius: 8, padding: "10px 12px", fontSize: 12, color: C.dim, marginBottom: 14 }}>
            {tr("craque.aberta_status_antes")}<b style={{ color: C.win }}>{tr("craque.aberta_negrito")}</b>{tr((tally || []).reduce((s, x) => s + Number(x.votos), 0) === 1 ? "craque.aberta_votos_sing" : "craque.aberta_votos_plur", { n: (tally || []).reduce((s, x) => s + Number(x.votos), 0) })}
          </div>
          {ord.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
              {ord.map((x, i) => (
                <div key={x.id_jogador} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 26, textAlign: "center", fontWeight: 800, color: i === 0 ? C.gold : C.dim }}>{i === 0 ? "🥇" : (i + 1)}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 3 }}>
                      <span style={{ color: C.cream, fontWeight: 600 }}>{x.apelido || x.nome}{x.camisa != null ? ` #${x.camisa}` : ""}</span>
                      <span style={{ color: C.gold, fontWeight: 800 }}>{x.votos}</span>
                    </div>
                    <div style={{ height: 9, background: C.surf2, borderRadius: 5, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${(x.votos / maxVotos) * 100}%`, background: C.gold, borderRadius: 5 }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {token && <input readOnly value={urlBase+token} aria-label={tr("craque.link_aria")} onFocus={e=>e.target.select()} style={{width:"100%",boxSizing:"border-box",background:C.bg,border:`1px solid ${C.border}`,borderRadius:6,color:C.cream,fontSize:12,padding:"8px 10px",fontFamily:"monospace",marginBottom:10}}/>}
          <div style={{fontSize:11,color:C.dim,marginBottom:10}}>{tr("craque.qualquer_pessoa_vota")}</div>
          {!readOnly && (
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="secondary" style={{ flex: 1 }} onClick={copiarLink}>{tr("craque.copiar_link_btn")}</Btn>
              <Btn variant="secondary" style={{ flex: 1, color:C.loss }} onClick={async()=>{ if(!(await confirmar(tr("craque.revogar_confirma"), { perigoso:true, textoOk:tr("craque.revogar_btn") })))return; try{ const novo=(crypto?.randomUUID?crypto.randomUUID().replace(/-/g,""):(Math.random().toString(36).slice(2)+Date.now().toString(36))); exigirLinhas(await api.patch(`link_craque?tipo=eq.${tipo}&id_ref=eq.${idRef}`,{token:novo}), tr("craque.revogar_sem_permissao")); setToken(novo); show(tr("craque.revogado_msg")); }catch(e){ show(tr("craque.revogar_erro", { msg: e.message }),"error"); } }}>{tr("craque.revogar_btn")}</Btn>
              <Btn style={{ flex: 1 }} onClick={abrirCoroar} disabled={ord.length === 0}>{tr("craque.encerrar_coroar_btn")}</Btn>
            </div>
          )}
        </>
      ) : (
        <>
          {/* encerrada */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            {craqueObj?.foto_url
              ? <img src={craqueObj.foto_url} alt={tr("craque.foto_alt", { nome: craqueObj.apelido || craqueObj.nome || "" })} style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover", border: `2px solid ${C.gold}` }} />
              : <span style={{ width: 52, height: 52, borderRadius: "50%", background: C.surf2, border: `2px solid ${C.gold}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800 }}>{craqueObj ? inic(craqueObj) : "🏆"}</span>}
            <div>
              <div style={{ fontSize: 11, color: C.gold, fontWeight: 700, textTransform: "uppercase" }}>{tr("craque.eleito_label")}</div>
              <div style={{ fontSize: 18, fontWeight: 900, color: C.cream }}>{craqueObj ? (craqueObj.apelido || craqueObj.nome) : "—"}</div>
            </div>
          </div>
          {!readOnly && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Btn style={{ flex: 1, minWidth: 160 }} onClick={compartilharCard} disabled={gerandoCard}>{gerandoCard ? tr("comum.gerando") : tr("craque.compartilhar_card_btn")}</Btn>
              <Btn variant="secondary" style={{ flex: 1, minWidth: 120 }} onClick={reabrir}>{tr("craque.reabrir_btn")}</Btn>
              <Btn variant="secondary" style={{ flex: 1, minWidth: 120 }} onClick={copiarLink}>{tr("craque.link_btn")}</Btn>
            </div>
          )}
        </>
      )}

      {modalCoroar && (
        <Modal title={tr("craque.modal_coroar_titulo")} onClose={() => setModalCoroar(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {empatados.length > 1 && (
              <div style={{ background: C.surf2, borderRadius: 8, padding: "10px 12px", fontSize: 12, color: C.gold }}>
                {tr(maxVotos === 1 ? "craque.empate_sing" : "craque.empate_plur", { n: maxVotos })}
              </div>
            )}
            <Select label={tr("craque.craque_label")} value={escolhaCraque || ""} onChange={e => setEscolhaCraque(Number(e.target.value))}>
              <option value="">{tr("comum.selecione")}</option>
              {ord.map(x => <option key={x.id_jogador} value={x.id_jogador}>{tr(x.votos === 1 ? "craque.opcao_votos_sing" : "craque.opcao_votos_plur", { nome: x.apelido || x.nome, n: x.votos })}</option>)}
            </Select>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Btn variant="secondary" onClick={() => setModalCoroar(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={coroar}>{tr("craque.coroar_btn")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}

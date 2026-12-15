// ── Regras puras do Nerd do Campo (v1.56, alicerce de testes) ──
// Lógica extraída do Admin.jsx/index.js SEM mudar comportamento, para
// poder ser testada automaticamente (src/regras.test.js). Nada aqui
// acessa rede, DOM ou estado: entrada -> saída.

// Limite de titulares: só inteiro positivo vale; resto é "sem limite".
export function limiteTitularesValido(v){ const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; }

// Camisa única na partida: "07", 7 e " 7 " são a mesma camisa.
// Vazio/null fica fora da unicidade; 0 é camisa digitada.
export function camisaNormalizada(v){
  if(v===null||v===undefined) return null;
  const t=String(v).trim();
  if(!t) return null;
  return /^\d+$/.test(t) ? String(Number(t)) : t.toUpperCase();
}
export function camisaDuplicada(participacoes, camisa, excluirIdParticipacao){
  const alvo=camisaNormalizada(camisa);
  if(!alvo) return null;
  return (participacoes||[]).find(r=>String(r.id_participacao)!==String(excluirIdParticipacao) && Number(r.id_jogador)>0 && camisaNormalizada(r.camisa)===alvo) || null;
}

// Mensalidade coerente com os valores: "pago devendo metade" vira
// parcial (ou nao_pago se pagou zero); parcial que cobre vira pago.
// Isento/nao_pago não são reclassificados por valor.
export function normalizarStatusMensalidade(status, valorEsperado, valorPago){
  const esp=Number(valorEsperado)||0, pg=Number(valorPago)||0;
  if(status==="pago" && esp>0 && pg+0.005<esp) return pg>0 ? "parcial" : "nao_pago";
  if(status==="parcial"){
    if(esp>0 && pg+0.005>=esp) return "pago";
    if(pg<=0) return "nao_pago";
  }
  return status;
}

// ── Data/hora "da parede": a hora digitada é a hora exibida ──
// Leitura extrai os componentes literais e ignora sufixo de fuso,
// senão timestamp sem fuso somava +3h no Brasil.
export function partesParede(ts) {
  const m = String(ts || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return { ano:+m[1], mes:+m[2], dia:+m[3], hora:+(m[4]||0), minuto:+(m[5]||0), temHora: m[4] !== undefined };
}
export function dataParede(ts) {
  const p = partesParede(ts);
  return p ? new Date(Date.UTC(p.ano, p.mes-1, p.dia, p.hora, p.minuto)) : null;
}
export function montarDataHoraUTC(dataYMD, horaHM) {
  if (!dataYMD) return null;
  const h = (horaHM && /^\d{1,2}:\d{2}$/.test(horaHM)) ? horaHM : "00:00";
  const [hh, mm] = h.split(":");
  return `${dataYMD}T${hh.padStart(2,"0")}:${mm}:00.000Z`;
}
export function horaDeTS(ts) {
  const p = partesParede(ts);
  return p ? `${String(p.hora).padStart(2,"0")}:${String(p.minuto).padStart(2,"0")}` : "";
}
export function dataDeTS(ts) {
  return ts ? String(ts).slice(0,10) : "";
}

// Validações de contato (vazio é válido: campo opcional).
export function telefoneValido(v){ if(!v||!String(v).trim()) return true; const d=String(v).replace(/\D/g,""); return d.length>=10&&d.length<=13; }
export function emailValido(v){ if(!v||!String(v).trim()) return true; return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim()); }

// ── Caixa ──
export function totaisCaixa(movimentos, saldoInicial){
  const movs=movimentos||[];
  const totalReceitas=movs.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
  const totalDespesas=movs.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
  const inicial=Number(saldoInicial)||0;
  return { totalReceitas, totalDespesas, saldoAtual: inicial + totalReceitas - totalDespesas };
}
export function extratoAcumulado(movimentos, saldoInicial){
  let acc=Number(saldoInicial)||0;
  return (movimentos||[]).map(m=>{
    const delta=m.natureza==="receita" ? Number(m.valor||0) : -Number(m.valor||0);
    acc+=delta;
    return { ...m, saldoAcc: acc, delta };
  });
}

// ── Gols/assistências: duas fontes, comportamento atual do card ──
// Se há registro detalhado (tabela gol), ele manda; senão vale o
// modo simples (participacao.gols/.assistencias). Jogador 0 é o
// adversário (gol contra) e não entra na lista de autores do time
// quando a participação vem filtrada id_jogador>0 de quem chama.
export function contarGolsPorNome(golsDetalhados, participacoes, nomeDe){
  const cont={};
  if((golsDetalhados||[]).length>0){
    (golsDetalhados||[]).forEach(g=>{ const n=nomeDe(g.participacao?.jogador); if(n) cont[n]=(cont[n]||0)+1; });
  } else {
    (participacoes||[]).forEach(p=>{ const q=Number(p.gols)||0; if(q>0){ const n=nomeDe(p.jogador); if(n) cont[n]=(cont[n]||0)+q; } });
  }
  return cont;
}
export function contarAssistPorNome(golsDetalhados, participacoes, jogadores, nomeDe){
  const cont={};
  if((golsDetalhados||[]).length>0){
    const mapa={}; (jogadores||[]).forEach(j=>{ mapa[j.id_jogador]=j; });
    (golsDetalhados||[]).forEach(g=>{ if(!g.id_assistente) return; const n=nomeDe(mapa[g.id_assistente]); if(n) cont[n]=(cont[n]||0)+1; });
  } else {
    (participacoes||[]).forEach(p=>{ const q=Number(p.assistencias)||0; if(q>0){ const n=nomeDe(p.jogador); if(n) cont[n]=(cont[n]||0)+q; } });
  }
  return cont;
}

// ── Sanitização de token (Analytics/log, v1.55) ──
export function sanitizarTextoLog(valor) {
  return String(valor || '')
    .replace(/([?&#](?:t|token|access_token|refresh_token|code|senha|password)=)[^&#\s'"]+/gi, '$1[removido]')
    .replace(/\b(access_token|refresh_token|token|senha|password)\s*[:=]\s*[^\s,;]+/gi, '$1=[removido]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [removido]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[jwt-removido]');
}
export function urlSegura(href) {
  try {
    const u = new URL(href);
    const q = new URLSearchParams();
    ['time', 'cadastro'].forEach((k) => { if (u.searchParams.has(k)) q.set(k, u.searchParams.get(k)); });
    const qs = q.toString();
    return {
      page_location: u.origin + u.pathname + (qs ? `?${qs}` : ''),
      page_path: u.pathname + (qs ? `?${qs}` : ''),
    };
  } catch { return { page_location: '', page_path: '' }; }
}

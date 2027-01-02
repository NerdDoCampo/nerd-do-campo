// ── Regras puras do Nerd do Campo (v1.56, alicerce de testes) ──
// Lógica extraída do Admin.jsx/index.js SEM mudar comportamento, para
// poder ser testada automaticamente (src/regras.test.js). Nada aqui
// acessa rede, DOM ou estado: entrada -> saída.

// fetch com teto de espera (v1.86.1): rede pendurada não trava tela
// pública nem envio para sempre. AbortError = erro de rede.
export async function fetchComTimeout(url, opts = {}, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(timer); }
}

// v1.106 (auditoria v1.105 M-2): o teto cobre tambem a LEITURA DO
// CORPO. fetchComTimeout limpa o timer quando os cabecalhos chegam;
// rede que entrega cabecalho e pendura o corpo prendia o modal em
// "Enviando...". Aqui ler(res) roda com o timer ainda armado: o abort
// derruba res.json()/res.text() pendurado.
export async function fetchComTimeoutECorpo(url, opts = {}, ler, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    return await ler(res);
  } finally { clearTimeout(timer); }
}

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
const _cent = (v) => Math.round((Number(v)||0)*100)/100;
const _deltaMov = (m) => m.natureza==="receita" ? (Number(m.valor)||0)
  : m.natureza==="despesa" ? -(Number(m.valor)||0) : 0;
const _dataMov = (m) => String(m?.data_movimento||"").slice(0,10);

export function totaisCaixa(movimentos, saldoInicial){
  const movs=movimentos||[];
  const totalReceitas=movs.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
  const totalDespesas=movs.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
  const inicial=Number(saldoInicial)||0;
  return { totalReceitas, totalDespesas, saldoAtual: inicial + totalReceitas - totalDespesas };
}

// v1.61 fase 3: saldo atual só até hoje; futuro é previsão separada.
// Sem data válida conta como realizado (não some do saldo).
export function resumoCaixa(movimentos, saldoInicial, hojeYMD){
  const hoje=String(hojeYMD||"").slice(0,10);
  let rec=0, desp=0, prevRec=0, prevDesp=0, qtdFuturos=0;
  (movimentos||[]).forEach(m=>{
    const v=Number(m.valor)||0; if(!v) return;
    const futuro=hoje && _dataMov(m) > hoje;
    if(futuro){ qtdFuturos++; if(m.natureza==="receita") prevRec+=v; else if(m.natureza==="despesa") prevDesp+=v; }
    else if(m.natureza==="receita") rec+=v;
    else if(m.natureza==="despesa") desp+=v;
  });
  const inicial=Number(saldoInicial)||0;
  const saldoAtual=_cent(inicial+rec-desp);
  const previstoLiquido=_cent(prevRec-prevDesp);
  return { saldoInicial:_cent(inicial), totalReceitas:_cent(rec), totalDespesas:_cent(desp),
    saldoAtual, previstoReceitas:_cent(prevRec), previstoDespesas:_cent(prevDesp),
    previstoLiquido, saldoProjetado:_cent(saldoAtual+previstoLiquido), qtdFuturos };
}

// v1.61 fase 3: relatório por período que fecha a conta.
// abertura = inicial + tudo antes de `de`; fechamento = abertura + entradas - saídas.
export function resumoPeriodo(movimentos, saldoInicial, { de=null, ate=null }={}){
  let abertura=Number(saldoInicial)||0, entradas=0, saidas=0;
  const dentro=[];
  (movimentos||[]).forEach(m=>{
    const d=_dataMov(m);
    if(de && d && d < de){ abertura+=_deltaMov(m); return; }
    if(ate && d && d > ate) return;
    dentro.push(m);
    if(m.natureza==="receita") entradas+=Number(m.valor)||0;
    else if(m.natureza==="despesa") saidas+=Number(m.valor)||0;
  });
  abertura=_cent(abertura); entradas=_cent(entradas); saidas=_cent(saidas);
  return { abertura, entradas, saidas, saldoPeriodo:_cent(entradas-saidas),
    fechamento:_cent(abertura+entradas-saidas), movimentos:dentro };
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
// modo simples (participacao.gols/.assistencias).
// Regra do dono: jogador 0 é o adversário — gol dele é gol NOSSO feito
// por jogador deles (gol contra a nosso favor) e conta nos marcados,
// agrupado sob `rotuloGolContraFavor`. Gol contra do PRÓPRIO jogador
// (gol_contra="S" / participacao.gols_contra) é só informativo da
// temporada: não entra em cálculo nenhum, nem como gol do autor.
export function contarGolsPorNome(golsDetalhados, participacoes, nomeDe, rotuloGolContraFavor){
  const cont={};
  const soma=(n,q)=>{ if(n && q>0) cont[n]=(cont[n]||0)+q; };
  if((golsDetalhados||[]).length>0){
    (golsDetalhados||[]).forEach(g=>{
      const idJog=g.participacao?.id_jogador;
      if(idJog===0) soma(rotuloGolContraFavor,1);
      else if(g.gol_contra!=="S") soma(nomeDe(g.participacao?.jogador),1);
    });
  } else {
    (participacoes||[]).forEach(p=>{
      if(p.id_jogador===0) soma(rotuloGolContraFavor, Number(p.gols_contra)||0);
      else soma(nomeDe(p.jogador), Number(p.gols)||0);
    });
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
// v1.133: origem da divulgação no Analytics sem abrir vazamento —
// marcações utm_* só com valor saneado (minúsculas/números/hífen/
// sublinhado, até 40) e page_referrer só com a origem (domínio),
// sem caminho nem parâmetros. Token e todo o resto seguem fora.
const UTM_OK = /^[a-z0-9_-]{1,40}$/;
export function urlSegura(href, referrer) {
  try {
    const u = new URL(href);
    const q = new URLSearchParams();
    ['time', 'cadastro'].forEach((k) => { if (u.searchParams.has(k)) q.set(k, u.searchParams.get(k)); });
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach((k) => {
      const v = u.searchParams.get(k);
      if (v && UTM_OK.test(v)) q.set(k, v);
    });
    const qs = q.toString();
    let page_referrer = '';
    try {
      const r = new URL(referrer);
      if (r.protocol === 'https:' || r.protocol === 'http:') page_referrer = r.origin + '/';
    } catch { page_referrer = ''; }
    return {
      page_location: u.origin + u.pathname + (qs ? `?${qs}` : ''),
      page_path: u.pathname + (qs ? `?${qs}` : ''),
      page_referrer,
    };
  } catch { return { page_location: '', page_path: '', page_referrer: '' }; }
}

// ── Financeiro v1.59 fase 1: base histórica (cálculo paralelo) ──
// Vigência de valor + marco explícito + saldo consolidado do jogador.
// v1.60 fase 2: alimenta Mensalidades/Inadimplentes (saldo do jogador).
export function mesNumero(ano, mes){ return Number(ano)*12 + Number(mes); }
export function anoMesDeNumero(n){ const ano=Math.floor((n-1)/12); return { ano, mes:n-ano*12 }; }

// Valor vigente naquele mês: última vigência com início <= mês.
// v1.67: mês ANTES da primeira vigência conhecida usa o valor dessa
// primeira vigência (o mais antigo que se conhece), nunca o valor atual —
// recuar o marco não pode cobrar o passado pelo preço de hoje. Só sem
// nenhuma vigência (base histórica inexistente) cai no valor atual.
export function valorVigenteMensalidade(vigencias, ano, mes, valorAtual){
  const alvo=mesNumero(ano,mes);
  let melhor=null, primeira=null;
  (vigencias||[]).forEach(v=>{
    const n=mesNumero(v.ano_inicio ?? v.ano, v.mes_inicio ?? v.mes);
    if(!primeira || n<primeira.n) primeira={ n, valor:Number(v.valor)||0 };
    if(n<=alvo && (!melhor || n>melhor.n)) melhor={ n, valor:Number(v.valor)||0 };
  });
  if(melhor) return melhor.valor;
  return primeira ? primeira.valor : (Number(valorAtual)||0);
}

// ── v1.62: mensalidade individual do jogador (exceção com vigência) ──
// Vigência individual: última com início <= mês manda. valor null é a
// "volta ao valor do time" a partir daquele mês; valor 0 é isento
// explícito. Sem vigência individual aplicável, vale o valor do time.
// Retorna undefined = sem exceção naquele mês; null = exceção encerrada
// (volta ao time); número = valor individual (0 inclusive).
export function excecaoVigenteJogador(vigenciasJogador, ano, mes){
  const alvo=mesNumero(ano,mes);
  let melhor=null;
  (vigenciasJogador||[]).forEach(v=>{
    const n=mesNumero(v.ano_inicio ?? v.ano, v.mes_inicio ?? v.mes);
    if(n<=alvo && (!melhor || n>melhor.n)) melhor={ n, valor:(v.valor===null||v.valor===undefined)?null:Number(v.valor)||0 };
  });
  return melhor ? melhor.valor : undefined;
}
// Valor que o jogador deve naquele mês: exceção individual quando há
// (0 = isento), senão o valor vigente do time.
export function valorVigenteJogador(vigenciasJogador, vigencias, ano, mes, valorAtual){
  const exc=excecaoVigenteJogador(vigenciasJogador, ano, mes);
  return (exc===undefined || exc===null)
    ? valorVigenteMensalidade(vigencias, ano, mes, valorAtual)
    : exc;
}

// Saldo consolidado: devido (registro manda; sem registro, valor vigente
// do jogador — exceção individual ou time; isento deve 0) e pago somados
// do marco até `ate`. Saldo = pago - devido: negativo deve, positivo é
// crédito que abate meses seguintes.
export function saldoJogadorMensalidade({ marco, ate, vigencias, vigenciasJogador, valorAtual, registros, elegivelMes }){
  const ini=mesNumero(marco.ano, marco.mes), fim=mesNumero(ate.ano, ate.mes);
  const porMes={};
  // Duplicado pré-existente (antes da trava única v1.67): vale o registro
  // mais recente (maior id), deterministicamente — tela e saldo leem o mesmo.
  (registros||[]).forEach(r=>{ const n=mesNumero(r.ano,r.mes);
    if(!porMes[n] || (Number(r.id_mensalidade)||0) >= (Number(porMes[n].id_mensalidade)||0)) porMes[n]=r; });
  let devido=0, pago=0; const meses=[];
  for(let n=ini;n<=fim;n++){
    const { ano, mes }=anoMesDeNumero(n);
    if(elegivelMes && !elegivelMes(mes,ano)) continue;
    const reg=porMes[n]||null;
    const status=reg?.status||"nao_pago";
    const esp=reg?.valor_esperado ?? valorVigenteJogador(vigenciasJogador,vigencias,ano,mes,valorAtual);
    const dev=status==="isento" ? 0 : (Number(esp)||0);
    const pg=status==="isento"||status==="nao_pago" ? 0 : (Number(reg?.valor_pago)||0);
    devido+=dev; pago+=pg;
    meses.push({ ano, mes, status, devido:dev, pago:pg, saldoAcumulado:pago-devido });
  }
  const saldo=Math.round((pago-devido)*100)/100;
  // Composição FIFO: pagamentos quitam os meses mais antigos primeiro.
  let restantePago=pago; const mesesAbertos=[];
  meses.forEach(m=>{ const coberto=Math.min(m.devido,Math.max(0,restantePago)); restantePago-=coberto;
    const restante=Math.round((m.devido-coberto)*100)/100;
    if(restante>0.005) mesesAbertos.push({ ...m, restante }); });
  return { devido:Math.round(devido*100)/100, pago:Math.round(pago*100)/100, saldo,
           deve:Math.max(0,-saldo), credito:Math.max(0,saldo), meses, mesesAbertos };
}

// Decisão do dono (v1.65): temporada nova nasce com o escudo PADRÃO DO
// TIME, nunca herdando o escudo (possivelmente comemorativo) da última
// temporada. Na importação, escudo explícito da planilha vence; sem ele,
// vale o padrão do time. Sem escudo do time, nasce sem escudo.
export function escudoNovaTemporada(time, escudoExplicito){
  return escudoExplicito || time?.escudo_url || null;
}

// Status da solicitação de novo admin (confirmado pelo dono na v1.65):
// pendente -> aprovado | recusado (superadmin) ou cancelada (quem pediu,
// pelo admin do time). Cancelada é estado final e fica no histórico;
// só solicitação pendente pode ser cancelada.
export const STATUS_SOLICITACAO_ADMIN = ["pendente","aprovado","recusado","cancelada"];
export function podeCancelarSolicitacaoAdmin(status){ return status === "pendente"; }

// ── v1.68 dados que mentem rodada 2 ──
// Conferência do placar (regra do dono): confere SÓ os marcados contra
// gols_marcados. Sofrido vem só do placar (gols_sofridos) — nunca é
// somado de registro nenhum. Detalhado manda quando existe (não soma
// com o simples, senão dobra). Jogador 0 (adversário): gol dele é gol
// nosso feito por jogador deles, conta nos marcados. Gol contra do
// próprio jogador é só informativo da temporada e não entra na conta.
export function somaPlacarConferencia(participacoes, golsDetalhados){
  const parts = participacoes || [];
  const det = golsDetalhados || [];
  if (det.length) {
    let marcados = 0;
    det.forEach(g => {
      const idJog = g.id_jogador ?? g.participacao?.id_jogador;
      if (idJog === 0 || g.gol_contra !== "S") marcados++;
    });
    return { marcados };
  }
  return {
    marcados: parts.reduce((s,p)=>s+(p.id_jogador===0
      ? (Number(p.gols_contra)||0)
      : (Number(p.gols)||0)),0),
  };
}
// Evento aberto cuja data já passou não está "em andamento": está vencido
// aguardando encerramento. Data vazia/futura = em andamento normal.
export function eventoVencido(evento, hojeYMD){
  if (!evento || evento.status === "encerrado") return false;
  const d = String(evento.data_evento || "").slice(0,10);
  return !!d && !!hojeYMD && d < hojeYMD;
}
// Confirmação de presença encerra no fim do dia do jogo/encontro/evento:
// responder depois não muda presença nenhuma. quando = ISO/data parede.
export function confirmacaoVencida(quando, agora){
  if (!quando) return false;
  const m = String(quando).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return false;
  const fim = new Date(+m[1], +m[2]-1, +m[3]+1); // meia-noite local seguinte
  return (agora || new Date()) >= fim;
}
// Cabeçalhos que o lerExcel aceita: inclui os que as próprias exportações
// geram (jogos do encontro e estatísticas do dia), fechando exportar→importar.
export const CABECALHOS_IMPORTACAO = ["nome","descricao","data","time_a","time_b","jogador","id_jogador"];
export function cabecalhoImportacaoValido(cabecalhos){
  return (cabecalhos||[]).some(c => CABECALHOS_IMPORTACAO.includes(String(c).trim().toLowerCase()));
}
// Inteiro >= 0 de planilha: vazio = 0; negativo/decimal/texto = null (erro).
export function inteiroPlanilha(v){
  if (v === "" || v === null || v === undefined) return 0;
  const n = Number(String(v).replace(",", "."));
  return Number.isInteger(n) && n >= 0 ? n : null;
}

// ── v1.71.1 hotfix bateria ──
// Próxima partida do Início: partida JÁ JOGADA (placar lançado, inclusive
// hoje/seed futuro) nunca é "próxima" — ela é o último resultado. Vale a
// primeira não cancelada, sem placar, de agora em diante (ordem da lista).
export function proximaPartidaInicio(partidas, agora){
  return (partidas||[]).find(p => p && p.cancelada !== "S"
    && (p.gols_marcados === null || p.gols_marcados === undefined)
    && p.data && dataParede(p.data) >= agora) || null;
}
// Aba GOLS pública: mais recente primeiro (data decrescente); dentro da
// mesma partida, ordem do jogo (período/minuto crescente).
export function ordenarGolsPublico(gols){
  return [...(gols||[])].sort((a,b)=>{
    const da=String(a?.data_partida||""), db=String(b?.data_partida||"");
    if(da!==db) return db.localeCompare(da);
    const pa=Number(a?.periodo)||0, pb=Number(b?.periodo)||0;
    if(pa!==pb) return pa-pb;
    return (Number(a?.minuto)||0)-(Number(b?.minuto)||0);
  });
}

// ── v1.72 segurança crítica ──
// Permissão FAIL-CLOSED: dono só com marca explícita (usuario_time.eh_dono,
// migrada dos donos legados no SQL v1.72) ou superadmin. Zero linhas de
// permissão = nenhum módulo (antes virava dono). Convidado vale a linha
// exata; módulo sem linha = negado. Role "viewer" nunca edita, mesmo com
// linha pode_editar ou marca de dono.
export const MODULOS_PERMISSAO = ["inicio","app","partidas","jogadores","adversarios","campos","posicoes","temporadas","time","mensalidades","caixa","eventos","tiposmov","premiacao","times_internos"];
export function resolverPermissoes({ linhas, ehDono, role, isSuperadmin } = {}){
  const mapa = {};
  const lista = linhas || [];
  MODULOS_PERMISSAO.forEach(m => {
    if (isSuperadmin) { mapa[m] = { ver:true, editar:true }; return; }
    if (ehDono === true) { mapa[m] = { ver:true, editar: role !== "viewer" }; return; }
    const p = lista.find(x => x && x.modulo === m);
    mapa[m] = p
      ? { ver: p.pode_ver === true, editar: role !== "viewer" && p.pode_editar === true }
      : { ver:false, editar:false };
  });
  return mapa;
}
// Analytics (script de terceiro) só no domínio oficial, em rota pública
// sem token e sem sessão logada: nunca em dev/preview/local, /admin,
// /super, /confirmar, /craque nem link de recuperação de senha. Assim
// bateria e conferência no ambiente de teste não viram "usuário" (v1.86.2).
export const DOMINIOS_ANALYTICS = ["nerddocampo.com.br", "www.nerddocampo.com.br"];
export function dominioPermiteAnalytics(hostname){
  return DOMINIOS_ANALYTICS.includes(String(hostname || "").trim().toLowerCase().replace(/\.$/, ""));
}
export function rotaPermiteAnalytics(pathname, hash, hostname, logado){
  if (!dominioPermiteAnalytics(hostname) || logado) return false;
  const p = String(pathname || "/");
  const h = String(hash || "");
  if (h.includes("type=recovery") && h.includes("access_token=")) return false;
  return !(p.startsWith("/admin") || p.startsWith("/super")
        || p.startsWith("/confirmar") || p.startsWith("/craque"));
}

// ── v1.74.0 hotfix bateria ──
// Estatísticas: campo e turma são modos EXCLUDENTES da mesma temporada.
// Somar vw_stats_temporada + vw_turma_jogador dobrava PJ/gols/assistências
// quando as duas fontes tinham linha do mesmo jogador. Turma só entra
// quando a temporada é de turma (tem encontro); senão vale só o campo.
export function agregarEstatisticas(stats, turmaJogs, ehTurma){
  if (!ehTurma) return [...(stats||[])];
  return (turmaJogs||[]).map(j => ({
    id_jogador: j.id_jogador,
    jogador: j.apelido || j.nome,
    camisa: j.camisa || "",
    posicao: "",
    total_partidas: j.presencas || 0,
    partidas_titular: 0, partidas_reserva: 0, partidas_capitao: 0,
    gols_marcados: j.gols || 0,
    gols_1tempo: 0, gols_2tempo: 0, gols_penalti: 0,
    assistencias: j.assistencias || 0,
    gols_contra: j.gols_contra || 0,
    cartoes_amarelos: j.cartoes_amarelos || j.amarelos || 0,
    cartoes_vermelhos: j.cartoes_vermelhos || j.vermelhos || 0,
  }));
}
// Aba GOLS pública: gol detalhado (tabela gol) e gol simples
// (participacao.gols) são fontes alternativas POR PARTIDA. Partida com
// detalhe mostra só o detalhe; partida só com simples ganha linha-resumo
// por jogador (qtd, sem período/minuto inventados). Gol contra simples
// vira linha própria (informativo); jogador 0 = gol nosso feito por
// jogador adversário (nome resolvido na tela via ehAdversario).
export function montarGolsPublico(detalhados, participacoes, partidasValidas){
  const validas = new Map((partidasValidas||[]).map(p => [p.id_partida, p]));
  const det = (detalhados||[]).filter(g => validas.has(g.id_partida));
  const comDetalhe = new Set(det.map(g => g.id_partida));
  const simples = [];
  (participacoes||[]).forEach(p => {
    if (!validas.has(p.id_partida) || comDetalhe.has(p.id_partida)) return;
    const base = {
      id_partida: p.id_partida,
      data_partida: validas.get(p.id_partida)?.data,
      adversario: validas.get(p.id_partida)?.adversario?.nome || validas.get(p.id_partida)?.adversario || null,
      jogador: p.jogador?.apelido || p.jogador?.nome || null,
      camisa: p.jogador?.camisa ?? p.camisa ?? null,
      ehAdversario: Number(p.id_jogador) === 0,
      simples: true, periodo: null, minuto: null, penalti: "N", assistente: null,
    };
    if (Number(p.gols) > 0) simples.push({ ...base, qtd: Number(p.gols),
      assistencias: Number(p.assistencias) || 0, gol_contra: "N" });
    if (Number(p.gols_contra) > 0 && Number(p.id_jogador) > 0)
      simples.push({ ...base, qtd: Number(p.gols_contra), assistencias: 0, gol_contra: "S" });
  });
  return ordenarGolsPublico([...det, ...simples]);
}
// Expiração do link de confirmação: a regra é "encerra no fim do dia do
// jogo/encontro/evento" (confirmacaoVencida). O expira_em gravado precisa
// ser esse mesmo instante — meia-noite de São Paulo do dia seguinte —,
// senão o texto "Expira em ..." mostrava outra data/hora que a regra
// (link legado de turma exibia 31/12 para encontro de 15/12 já fechado).
// Sem data do item: +7 dias a partir de agora.
export function expiracaoLinkConfirmacao(dataRef, agora){
  const p = partesParede(dataRef);
  if (!p) return new Date((agora || new Date()).getTime() + 7*24*60*60*1000).toISOString();
  // Meia-noite do dia seguinte em America/Sao_Paulo (UTC-3, sem horário
  // de verão desde 2019) = 03:00 UTC.
  return new Date(Date.UTC(p.ano, p.mes-1, p.dia+1, 3, 0)).toISOString();
}
// Expiração EFETIVA para exibir: o menor entre o expira_em gravado e o
// fim do dia do item (link legado com validade longa já está fechado
// pela regra, e o texto precisa dizer isso).
export function expiracaoEfetivaLink(expiraEm, dataRef){
  const regra = partesParede(dataRef) ? expiracaoLinkConfirmacao(dataRef) : null;
  if (!expiraEm) return regra;
  if (!regra) return expiraEm;
  return new Date(expiraEm) <= new Date(regra) ? expiraEm : regra;
}

// v1.75: público é opt-in. Na importação de temporadas, só SIM/true/1
// explícito publica; vazio, NAO ou qualquer outra coisa nasce privado
// (antes o padrão era público e expunha elenco/telefone por omissão).
export function publicoImportado(v){
  if (v === true || v === 1) return true;
  const t = String(v ?? "").trim().toUpperCase();
  return t === "SIM" || t === "S" || t === "TRUE" || t === "1";
}

// ── v1.77 tela não mente ──
// CSV/planilha: célula de texto começando com = + - @ (ou tab/CR antes)
// vira fórmula no Excel/Sheets de quem recebe. Prefixa apóstrofo, que a
// planilha mostra como texto. Número de verdade continua número.
export function celulaPlanilhaSegura(v){
  if (typeof v !== "string") return v;
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}
export function celulaCsv(v){
  const seguro = celulaPlanilhaSegura(v ?? "");
  return '"' + String(seguro).replace(/"/g, '""') + '"';
}
export function montarCsv(colunas, linhas, separador = ";"){
  return [colunas.map(celulaCsv).join(separador),
    ...(linhas || []).map(l => l.map(celulaCsv).join(separador))].join("\n");
}
// Parser de planilha com teto: arquivo gigante/linhas demais travava a
// aba com o token na memória (DoS local) e a importação já barra >1.000.
export const PLANILHA_MAX_BYTES = 5 * 1024 * 1024;
export const PLANILHA_MAX_LINHAS = 1000;
export const PLANILHA_MAX_COLUNAS = 50;
export function erroArquivoPlanilha({ tamanho, linhas, colunas } = {}){
  if (Number(tamanho) > PLANILHA_MAX_BYTES) return "tamanho";
  if (Number(linhas) > PLANILHA_MAX_LINHAS) return "linhas";
  if (Number(colunas) > PLANILHA_MAX_COLUNAS) return "colunas";
  return null;
}
// Paginação PostgREST sem truncamento silencioso: leitura de lista sem
// limit (ou com limit acima do teto de 1.000) pagina até acabar ou até
// o limit pedido. limit pequeno (top 5, limit=1) e página explícita
// (offset presente, ex.: getAll) ficam como estão.
export const PAGINA_POSTGREST = 1000;
export function planoPaginacao(path, metodo){
  if (metodo && String(metodo).toUpperCase() !== "GET") return null;
  const p = String(path || "");
  if (p.startsWith("rpc/")) return null;
  const q = p.split("?")[1] || "";
  const params = new URLSearchParams(q);
  if (params.has("offset")) return null;
  const limitBruto = params.get("limit");
  const limit = limitBruto === null ? null : Number(limitBruto);
  if (limit !== null && (!Number.isFinite(limit) || limit <= PAGINA_POSTGREST)) return null;
  return { total: limit, pagina: PAGINA_POSTGREST };
}
// v1.86: paginação sem ordem única duplica/perde linha entre páginas
// (empate no order, ex. nome/criado_em). Toda página ganha desempate
// pela PK da tabela/view conhecida; view sem PK usa as chaves dela.
export const PK_PAGINACAO = {
  time:"id_time", temporada:"id_temporada", jogador:"id_jogador",
  partida:"id_partida", encontro:"id_encontro", evento:"id_evento",
  mensalidade:"id_mensalidade", movimento_caixa:"id_movimento",
  avaliacao:"id", log_erro:"id", usuario_time:"id", cidade:"id_cidade",
  adversario:"id_adversario", campo:"id_campo", posicao:"id_posicao",
  tipo_time:"id_tipo_time", time_interno:"id_time_interno",
  participacao:"id_participacao", encontro_participacao:"id_encontro_part",
  evento_vendedor:"id_evento_vendedor", solicitacao_admin:"id",
  solicitacao_time:"id", mensalidade_time:"id_mensalidade_time",
  vw_stats_temporada:"id_temporada.asc,id_jogador",
  vw_premiacao_base:"id_temporada.asc,id_jogador",
  vw_estatisticas_jogadores:"id_jogador",
};
export function ordemUnica(path){
  let p = String(path || "");
  const tabela = p.split("?")[0].split("/").pop();
  const pk = PK_PAGINACAO[tabela];
  if (!pk) return p;
  const ordem = (p.match(/[?&]order=([^&]*)/) || [])[1] || "";
  const colunas = ordem.split(",").map(s => s.split(".")[0]);
  const faltam = pk.split(",").map(s => s.split(".")[0]).filter(c => !colunas.includes(c));
  if (!faltam.length) return p;
  const desempate = faltam.map(c => c + ".asc").join(",");
  if (ordem) return p.replace(/([?&]order=)([^&]*)/, "$1$2," + desempate);
  return p + (p.includes("?") ? "&" : "?") + "order=" + desempate;
}
export function caminhoPagina(path, offset, pagina){
  // Preserva a query crua (in.(1,2), embeds com parênteses): só troca/
  // acrescenta limit e offset, sem recodificar o resto.
  let p = ordemUnica(path);
  p = /([?&])limit=\d+/.test(p) ? p.replace(/([?&])limit=\d+/, "$1limit=" + pagina)
    : p + (p.includes("?") ? "&" : "?") + "limit=" + pagina;
  p = /([?&])offset=\d+/.test(p) ? p.replace(/([?&])offset=\d+/, "$1offset=" + offset)
    : p + "&offset=" + offset;
  return p;
}

// Preço zero da vitrine (bola no lugar do zero): símbolo e separador
// seguem o idioma — EN "$⚽.00", ES "$⚽,00" (pesos), PT "R$⚽,00".
// Antes era R$ fixo mesmo com o texto dizendo ZERO dollars/pesos.
export function precoZeroPartes(idioma){
  if (idioma === "en") return { simbolo:"$", separador:".00" };
  if (idioma === "es") return { simbolo:"$", separador:",00" };
  return { simbolo:"R$", separador:",00" };
}

// ── v1.80 pontos negociados ──
// Demo pública somente leitura (decisão do dono): a conta demo enxerga
// a vitrine e não grava nada — trava no banco (pode_modulo) e na tela.
export const DEMO_EMAIL_REGRA = "vemtestar@nerddocampo.com.br";
export function ehContaDemo(email){
  return String(email || "").trim().toLowerCase() === DEMO_EMAIL_REGRA;
}
// Conferência de gols da partida: SÓ AVISA, nunca bloqueia (decisão do
// dono). Fonte única por partida: havendo detalhe, ele manda e o simples
// residual é modo misto (divergência a arrumar, não soma). Jogador 0
// conta nos marcados; gol contra do próprio jogador é informativo.
export function conferenciaGolsPartida(partida, participacoes, golsDetalhados){
  const parts = participacoes || [];
  const det = golsDetalhados || [];
  const simples = parts.reduce((s,p)=>s+(Number(p.id_jogador)===0
    ? (Number(p.gols_contra)||0) : (Number(p.gols)||0)),0);
  const { marcados } = somaPlacarConferencia(parts, det);
  const fonte = det.length ? "detalhado" : (simples > 0 ? "simples" : "nenhuma");
  const modoMisto = det.length > 0 && simples > 0;
  const placar = partida?.gols_marcados;
  let status;
  if (partida?.cancelada === "S") status = "cancelada";
  else if (placar === null || placar === undefined) status = "sem_placar";
  else if (marcados === Number(placar) && !modoMisto) status = "ok";
  else if (marcados < Number(placar)) status = "faltam";
  else if (marcados > Number(placar)) status = "excedem";
  else status = "misto";
  return { marcados, placar: placar ?? null,
    diferenca: placar === null || placar === undefined ? null : marcados - Number(placar),
    fonte, modoMisto, status,
    divergente: ["faltam","excedem","misto"].includes(status) };
}
// Relatório de divergências da temporada: partidas jogadas cuja conta
// de autores não fecha com o placar (ou modo misto). Um clique na tela
// leva pra ficha; nada aqui bloqueia salvar.
export function relatorioDivergenciasGols(partidas, participacoes, golsDetalhados){
  const partsPor = {}, detPor = {};
  (participacoes||[]).forEach(p => { (partsPor[p.id_partida] ||= []).push(p); });
  (golsDetalhados||[]).forEach(g => {
    const id = g.id_partida ?? g.participacao?.id_partida;
    if (id !== null && id !== undefined) (detPor[id] ||= []).push(g);
  });
  return (partidas||[])
    .map(p => ({ partida: p,
      ...conferenciaGolsPartida(p, partsPor[p.id_partida] || [], detPor[p.id_partida] || []) }))
    .filter(r => r.divergente);
}
// Conta ÚNICA de artilharia: mesma regra em público, Visão App,
// premiação e compartilhar — fonte única POR PARTIDA (detalhe manda,
// simples da mesma partida é ignorado), só partida jogada não
// cancelada, jogador 0 fora da artilharia (é gol nosso de adversário,
// entra na conferência do placar, não no ranking), gol contra do
// próprio jogador só informativo (coluna própria, fora dos gols).
export function contaUnicaArtilharia(partidas, participacoes, golsDetalhados){
  const validas = new Map((partidas||[])
    .filter(p => p && p.cancelada !== "S" && p.gols_marcados !== null && p.gols_marcados !== undefined)
    .map(p => [p.id_partida, p]));
  const detPor = {};
  (golsDetalhados||[]).forEach(g => {
    const id = g.id_partida ?? g.participacao?.id_partida;
    if (validas.has(id)) (detPor[id] ||= []).push(g);
  });
  const conta = {};
  const linha = (id) => (conta[id] ||= { id_jogador: id, gols: 0, assistencias: 0, gols_contra: 0 });
  const partsPor = {};
  (participacoes||[]).forEach(p => {
    if (validas.has(p.id_partida)) (partsPor[p.id_partida] ||= []).push(p);
  });
  validas.forEach((_, idPartida) => {
    const det = detPor[idPartida] || [];
    if (det.length) {
      det.forEach(g => {
        const idJog = g.id_jogador ?? g.participacao?.id_jogador;
        if (idJog && Number(idJog) > 0) {
          if (g.gol_contra === "S") linha(idJog).gols_contra++;
          else linha(idJog).gols++;
        }
        if (g.id_assistente && Number(g.id_assistente) > 0) linha(g.id_assistente).assistencias++;
      });
    } else {
      (partsPor[idPartida] || []).forEach(p => {
        if (!p.id_jogador || Number(p.id_jogador) <= 0) return;
        linha(p.id_jogador).gols += Number(p.gols) || 0;
        linha(p.id_jogador).assistencias += Number(p.assistencias) || 0;
        linha(p.id_jogador).gols_contra += Number(p.gols_contra) || 0;
      });
    }
  });
  return Object.values(conta).sort((a,b) =>
    b.gols - a.gols || b.assistencias - a.assistencias || a.id_jogador - b.id_jogador);
}

// ── v1.91 erro de rede reconhecido em qualquer navegador ──
// Safari/iOS diz "Load failed" e "The network connection was lost";
// Chrome diz "Failed to fetch"; Firefox, "NetworkError...". Sem isso o
// texto cru em ingles vazava na tela (autocadastro/Super no Safari).
export function ehErroRede(bruto) {
  const txt = String(bruto?.message || bruto || "");
  return /failed to fetch|load failed|network connection (was )?lost|networkerror|network request failed|internet connection appears to be offline|err_(network|internet_disconnected|connection)|fetch failed|abort|timeout|timed out/i.test(txt);
}

// ── v1.87 erro amigável central ──
// O PostgREST devolve JSON em inglês com nome de constraint; isso nunca
// chega ao gestor. sb() traduz pela categoria e guarda o cru em
// erro.detalheCru/erro.code só para lógica interna (retry/fallback).
export function chaveErroBanco(bruto, status) {
  const txt = String(bruto || "");
  let code = "";
  try { code = String(JSON.parse(txt)?.code || ""); } catch (e) { /* texto puro */ }
  const tudo = `${code} ${txt}`;
  if (/23505|duplicate key|already exists/i.test(tudo)) return "erro_banco.duplicado";
  if (/23503|foreign key/i.test(tudo)) return "erro_banco.referencia";
  if (/cota_time_excedida|cota_storage_excedida|avaliacao_limite|avaliacao_demo|demo_somente_leitura|conta demo protegida/i.test(tudo)) return "erro_banco.limite";
  if (/42501|sem_permissao|permission denied|row-level security|acesso negado/i.test(tudo) || status === 401 || status === 403) return "erro_banco.permissao";
  if (/23514|23502|22P02|check constraint|invalid input|violates/i.test(tudo) || status === 400 || status === 422) return "erro_banco.dados_invalidos";
  if (/PGRST116/i.test(tudo) || status === 404) return "erro_banco.nao_encontrado";
  if (status >= 500 || status === 0 || ehErroRede(tudo)) return "erro_banco.servidor";
  return "erro_banco.generico";
}
export function criarErroBanco(bruto, status, traduzir) {
  const txt = String(bruto || "");
  let code = "";
  try { code = String(JSON.parse(txt)?.code || ""); } catch (e) { /* texto puro */ }
  const erro = new Error(traduzir(chaveErroBanco(txt, status)));
  erro.code = code;
  erro.status = status;
  erro.detalheCru = txt;
  return erro;
}

// ── v1.91 Super: erro amigavel em PT preservando o detalhe ──
// O Super e so do dono (fora do i18n): a tela mostra a categoria em
// portugues + o detalhe tecnico (message/error do servidor ou o texto
// cru da rede, ex. "Load failed"), sem JSON cru inteiro na cara dele.
const MSG_ERRO_SUPER = {
  "erro_banco.duplicado": "Esse registro já existe. Confira se não foi cadastrado antes.",
  "erro_banco.referencia": "Não deu pra concluir: esse registro está ligado a outros dados.",
  "erro_banco.permissao": "Sem permissão para fazer isso (sessão ou regra do banco).",
  "erro_banco.dados_invalidos": "Algum dado informado não é válido. Confira e tente de novo.",
  "erro_banco.nao_encontrado": "Registro não encontrado. Atualize a página e tente de novo.",
  "erro_banco.limite": "Limite atingido por agora. Tente de novo mais tarde.",
  "erro_banco.servidor": "O servidor não respondeu como esperado. Tente de novo em instantes.",
  "erro_banco.generico": "Não deu pra concluir agora. Tente de novo.",
};
export function criarErroSuper(bruto, status) {
  const txt = String(bruto?.message || bruto || "");
  let detalhe = txt;
  try {
    const j = JSON.parse(txt);
    detalhe = String(j?.message || j?.error_description || j?.error || j?.msg || txt);
    if (j?.code) detalhe += ` (código ${j.code})`;
  } catch (e) { /* texto puro */ }
  const base = ehErroRede(txt)
    ? "Sem conexão com o servidor. Confira sua internet e tente de novo."
    : (MSG_ERRO_SUPER[chaveErroBanco(txt, status)] || MSG_ERRO_SUPER["erro_banco.generico"]);
  const det = detalhe.trim().slice(0, 300);
  const erro = new Error(det && !base.includes(det) ? `${base} Detalhe: ${det}` : base);
  erro.status = status;
  erro.detalheCru = txt;
  return erro;
}


// ── v1.89 rotas exatas + 404 ──
// Prefixo solto fazia /administrador abrir o admin e rota digitada errada
// cair na home sem aviso. Rota conhecida = exata ou prefixo com "/".
export function classificarRota(pathname) {
  // v1.114 (M-T5): rota conhecida e EXATA (+ barra final opcional,
  // que o vercel.json reescreve com 200). Subrota desconhecida
  // (/admin/lixo, /conheca/qualquer) e 404 de verdade -- antes
  // renderizava a tela valida com HTTP 404 (soft-404 invertido).
  const p = String(pathname || "/").replace(/\/+$/, "") || "/";
  if (p === "/") return "app";
  for (const nome of ["admin", "super", "conheca", "confirmar", "craque"]) {
    if (p === "/" + nome) return nome;
  }
  return "404";
}

// ── v1.89 ultimo/proximo jogo sem mentir ──
// Proximo = primeiro sem placar com data >= hoje; passado sem placar nao e
// proximo. Ultimo = ultimo com placar e data <= hoje; futuro com placar
// (lancado adiantado) nao e ultimo. Datas comparadas pela parede (YMD).
export function ultimaEProximaPartida(partidas, hojeYMD) {
  const lista = [...(partidas || [])]
    .filter(p => p && p.cancelada !== "S")
    .sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));
  const dia = (p) => String(p.data || "").slice(0, 10);
  const ultima = [...lista].reverse().find(p => p.gols_marcados !== null && p.gols_marcados !== undefined && dia(p) <= hojeYMD) || null;
  const proxima = lista.find(p => (p.gols_marcados === null || p.gols_marcados === undefined) && dia(p) >= hojeYMD) || null;
  return { ultima, proxima };
}

// ── v1.89 diretorio da home: time interno/teste e inativo fora ──
// `interno` e flag do banco (v189), nao regex no nome: time real chamado
// "Teste FC" nao some. [DEMO] segue no toggle mostrarDemo.
export function timeVisivelDiretorio(time, mostrarDemo) {
  if (!time) return false;
  if (time.interno === true) return false;
  if (String(time.status || "").toLowerCase() === "inativo") return false;
  if (!mostrarDemo && /\[\s*demo\s*\]/i.test(String(time.nome || ""))) return false;
  return true;
}

// ── v1.89 erro amigavel de Auth/Edge (nunca cru na tela) ──
// Mapeia status/texto conhecido para chave i18n; o cru fica so no log.
export function chaveErroAuth(bruto, status) {
  const txt = String(bruto || "");
  if (status === 401 || status === 403 || /invalid.*(token|jwt)|expired|expirad/i.test(txt)) return "erro_auth.link_expirado";
  if (/password.*(short|least|length|characters|letter|number|digit|required)|senha.*(curta|caracteres|letra|numero|número)|weak/i.test(txt)) return "erro_auth.senha_fraca";
  if (/rate limit|too many|muitas tentativas/i.test(txt) || status === 429) return "erro_auth.muitas_tentativas";
  if (/already|registered|exists|ja.*cadastrad/i.test(txt) || status === 409) return "erro_auth.dados_conferir";
  if (status >= 500 || status === 0 || ehErroRede(txt)) return "erro_auth.servidor";
  return "erro_auth.generico";
}
export const SENHA_MINIMA = 8;
// v1.90 complexidade minima: 8+ com letra E numero (Auth
// password_required_characters letras:numeros + Edge alinhadas).
// Senha antiga so-letras/so-numeros segue valida no login; a regra
// vale na criacao/troca/reset.
export function senhaAceitavel(senha) {
  const s = String(senha || "");
  return s.length >= SENHA_MINIMA && s.length <= 72 && /[A-Za-z]/.test(s) && /\d/.test(s);
}

// ── v1.90 "procurando adversario" so no futuro sem placar ──
// Jogo jogado (com placar) ou passado sem adversario nao esta
// procurando ninguem: exibe "adversario nao informado" (M-4).
export function procurandoAdversario(partida, hojeYMD) {
  if (!partida || partida.cancelada === "S") return false;
  if (partida.id_adversario || partida.adversario?.nome) return false;
  if (partida.gols_marcados !== null && partida.gols_marcados !== undefined) return false;
  return String(partida.data || "").slice(0, 10) >= String(hojeYMD || "");
}

// ── v1.102 contato entre admins: link wa.me a partir do telefone ──
// Telefone do cadastro vem sem DDI (10/11 digitos) ou com 55 (12/13).
// Fora disso nao inventa link: devolve null e a tela avisa.
export function linkWhatsApp(telefone, mensagem) {
  const d = String(telefone || "").replace(/\D/g, "");
  let numero = null;
  if (d.length === 10 || d.length === 11) numero = "55" + d;
  else if ((d.length === 12 || d.length === 13) && d.startsWith("55")) numero = d;
  if (!numero) return null;
  const texto = String(mensagem || "").trim();
  return "https://wa.me/" + numero + (texto ? "?text=" + encodeURIComponent(texto) : "");
}
// Erro da RPC de contato -> chave i18n (nunca cru na tela).
export function chaveErroContato(bruto) {
  const txt = String(bruto || "");
  if (/limite_contato/.test(txt)) return "contato.erro_limite";
  if (/contato_indisponivel/.test(txt)) return "contato.erro_indisponivel";
  if (/telefone_invalido/.test(txt)) return "contato.erro_telefone";
  if (/mensagem_invalida/.test(txt)) return "contato.erro_mensagem";
  if (/sem_permissao/.test(txt)) return "contato.erro_sem_permissao";
  if (/envio_em_curso|envio_falhou|envio_indisponivel|idempotencia_conflito/.test(txt)) return "contato.erro_envio";
  return "contato.erro_generico";
}

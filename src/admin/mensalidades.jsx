import React, { useState } from "react";
import { useIdioma } from "../i18n";
import { normalizarStatusMensalidade, saldoJogadorMensalidade, anoMesDeNumero, valorVigenteMensalidade, valorVigenteJogador, excecaoVigenteJogador, mesNumero } from "../regras";
import { mesAnoParede } from "../navegacao";
import { C, emailUsuarioLogado, api, timeAdmin, sb, exigirLinhas, hojeLocalYMD, f, Card, Btn, Input, Spinner, Modal, useConfirm, useQuery, SinalAtualizando, propsAtualizando, ErroLeitura, nomeMes, fmtMoeda, obterTipoMovimentoSistema, sincronizarMovimentoUnico } from "./compartilhado";

export const STATUS_CFG = {
  pago:      { chave:"mensal.status_pago",     cor: C.win,  icon:"✅" },
  parcial:   { chave:"mensal.status_parcial",  cor: C.gold, icon:"⚠️" },
  nao_pago:  { chave:"mensal.status_nao_pago", cor: C.loss, icon:"❌" },
  isento:    { chave:"mensal.status_isento",   cor: C.dim,  icon:"🔵" },
};

// Moeda sempre em BRL (valor não muda); só a formatação segue o idioma.
export function CrudMensalidades({ idTime, show, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const hoje = new Date();
  const parede = mesAnoParede(hoje); // v1.122 B-T6: mes da parede SP
  const [mesSel, setMesSel]   = useState(parede.mes);
  const [anoSel, setAnoSel]   = useState(parede.ano);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [modalJog, setModalJog] = useState(null);
  const [formPag, setFormPag]   = useState({});
  const [saving, setSaving]     = useState(false);
  const [abaRel, setAbaRel]     = useState("mensal"); // mensal | inadimplentes
  const [modalMarco, setModalMarco] = useState(false);
  const [marcoForm, setMarcoForm] = useState({ mes:1, ano:parede.ano });
  const { confirmar, dialogo } = useConfirm();

  const { data: times }     = useQuery(() => idTime ? timeAdmin(idTime) : Promise.resolve([]), [idTime]);
  const time = times?.[0];

  const { data: jogadores } = useQuery(
    () => time?.id_time ? api.getAll(`jogador?id_time=eq.${time.id_time}&id_jogador=gt.0&select=id_jogador,nome,apelido,camisa,foto_url,data_inicio,data_fim&order=nome.asc,id_jogador.asc`) : Promise.resolve([]),
    [time?.id_time]
  );

  const { data: pagamentos, refreshing: refreshingPag, reload: reloadPag, error: erroPag } = useQuery(
    () => time?.id_time ? api.getAll(`mensalidade?id_time=eq.${time.id_time}&mes=eq.${mesSel}&ano=eq.${anoSel}&select=id_mensalidade,id_jogador,id_time,mes,ano,status,valor_esperado,valor_pago,data_pagamento,observacoes,criado_em,atualizado_em&order=id_mensalidade.asc`) : Promise.resolve([]),
    [time?.id_time, mesSel, anoSel]
  );

  // Relatório — inadimplentes: qualquer saldo devedor até o mês ATUAL
  // (não pago ou parcial). O rótulo promete "todos em dia" — pendência
  // do mês corrente também entra, senão o gestor para de cobrar.
  const { data: todasMens, reload: reloadTodasMens, error: erroTodasMens } = useQuery(
    () => time?.id_time ? api.getAll(`mensalidade?id_time=eq.${time.id_time}&select=id_mensalidade,id_jogador,id_time,mes,ano,status,valor_esperado,valor_pago,data_pagamento,observacoes,criado_em,atualizado_em&order=ano.desc,mes.desc,id_mensalidade.desc`) : Promise.resolve([]),
    [time?.id_time]
  );

  // Base histórica (vigências + marco + exceção individual). v1.67:
  // falha de leitura NÃO cai em silêncio no comportamento antigo (valor
  // atual para todo o passado) — vira erro de leitura com tentar de novo.
  const { data: baseHistorica, reload: reloadBase, error: erroBase } = useQuery(
    () => time?.id_time ? Promise.all([
      api.getAll(`mensalidade_vigencia?id_time=eq.${time.id_time}&select=ano_inicio,mes_inicio,valor&order=ano_inicio.asc,mes_inicio.asc`),
      timeAdmin(time.id_time),
      api.getAll(`jogador_mensalidade_vigencia?id_time=eq.${time.id_time}&select=id_jogador,ano_inicio,mes_inicio,valor&order=ano_inicio.asc,mes_inicio.asc,id_jogador.asc`),
    ]).then(([vigencias, marco, vigJogadores]) => ({ vigencias: vigencias||[], vigJogadores: vigJogadores||[],
          marco: marco?.[0]?.cobranca_desde_ano ? { ano:marco[0].cobranca_desde_ano, mes:marco[0].cobranca_desde_mes } : null }))
      : Promise.resolve(null),
    [time?.id_time]
  );

  const _mesNum = (ano,mes)=>mesNumero(ano,mes);
  const _elegivel = (j,mes,ano) => {
    const ini=j.data_inicio?String(j.data_inicio).slice(0,7):null;
    const fim=j.data_fim?String(j.data_fim).slice(0,7):null;
    const ref=`${ano}-${String(mes).padStart(2,"0")}`;
    if (fim && String(j.data_fim).slice(0,10) <= hojeLocalYMD() && ref >= fim) return false;
    return (!ini||ref>=ini)&&(!fim||ref<=fim);
  };
  // v1.60 fase 2: marco explícito + valor vigente do mês + saldo consolidado.
  // Sem base histórica (SQL v1.59 não rodado) cai no deduzido/valor atual.
  const _marcoDeduzido = (()=>{ const regs=(todasMens||[]).map(m=>_mesNum(m.ano,m.mes)); const atual=_mesNum(hoje.getFullYear(),hoje.getMonth()+1); return anoMesDeNumero(regs.length?Math.min(...regs,atual):atual); })();
  const marco = baseHistorica?.marco || _marcoDeduzido;
  const _inicioCobranca = _mesNum(marco.ano, marco.mes);
  const valorMes = (mes,ano) => baseHistorica
    ? valorVigenteMensalidade(baseHistorica.vigencias, ano, mes, time?.valor_mensalidade||0)
    : (time?.valor_mensalidade||0);
  const vigJogDe = (j) => (baseHistorica?.vigJogadores||[]).filter(v=>v.id_jogador===j.id_jogador);
  // Valor que o jogador deve no mês: exceção individual (0=isento) ou time.
  const valorJogMes = (j,mes,ano) => valorVigenteJogador(vigJogDe(j), baseHistorica?.vigencias||[], ano, mes, time?.valor_mensalidade||0);
  const saldoDe = (j, ateAno, ateMes, marcoUso=marco) => saldoJogadorMensalidade({
    marco:marcoUso, ate:{ ano:ateAno, mes:ateMes },
    vigencias:baseHistorica?.vigencias||[], vigenciasJogador:vigJogDe(j), valorAtual:time?.valor_mensalidade||0,
    registros:(todasMens||[]).filter(m=>m.id_jogador===j.id_jogador),
    elegivelMes:(mes,ano)=>_elegivel(j,mes,ano),
  });
  const cobrancasMes = (mes,ano) => {
    if(_mesNum(ano,mes)<_inicioCobranca) return [];
    return (jogadores||[]).filter(j=>_elegivel(j,mes,ano)).map(j=>{
      const pag=(todasMens||[]).filter(m=>m.id_jogador===j.id_jogador&&m.mes===mes&&m.ano===ano)
        .sort((a,b)=>(Number(b.id_mensalidade)||0)-(Number(a.id_mensalidade)||0))[0]||null;
      const excecao=excecaoVigenteJogador(vigJogDe(j),ano,mes);
      const esp=pag?.valor_esperado??valorJogMes(j,mes,ano), pg=pag?.valor_pago||0;
      let status=normalizarStatusMensalidade(pag?.status||"nao_pago",esp,pg);
      // Exceção individual zero sem registro = isento explícito
      if(!pag && excecao===0) status="isento";
      const saldoTotal=saldoDe(j,ano,mes);
      const ant=anoMesDeNumero(_mesNum(ano,mes)-1);
      const saldoAnterior=_mesNum(ano,mes)>_inicioCobranca ? saldoDe(j,ant.ano,ant.mes) : { saldo:0, deve:0, credito:0 };
      // Crédito anterior que cobre o mês: quitado, não pendente.
      if((status==="nao_pago"||status==="parcial") && saldoTotal.deve<=0.005 && saldoTotal.devido>0) status="pago";
      return {...j,pag,status,valor_esperado:esp,valor_pago:pg,mes,ano,saldoTotal,saldoAnterior,excecaoIndividual:(excecao===undefined||excecao===null)?null:excecao};
    });
  };
  const jogadoresComStatus = cobrancasMes(mesSel,anoSel);
  const filtrados = filtroStatus === "todos" ? jogadoresComStatus : jogadoresComStatus.filter(j => j.status === filtroStatus);
  const totalEsperado = jogadoresComStatus.filter(j => j.status !== "isento").reduce((s,j)=>s+(j.valor_esperado||0),0);
  const totalRecebido = jogadoresComStatus.reduce((s,j)=>s+(j.valor_pago||0),0);
  const totalPendente = jogadoresComStatus.reduce((s,j)=>s+(j.saldoTotal?.deve||0),0);
  const totalCredito = jogadoresComStatus.reduce((s,j)=>s+(j.saldoTotal?.credito||0),0);
  const inadimplentes = (jogadores||[]).map(j=>{
    const saldo=saldoDe(j,hoje.getFullYear(),hoje.getMonth()+1);
    return {...j, saldo, debitos:saldo.mesesAbertos, totalDev:saldo.deve};
  }).filter(j=>j.totalDev>0.005).sort((a,b)=>b.totalDev-a.totalDev);

  async function salvarMarco(){
    const novo={ ano:Number(marcoForm.ano), mes:Number(marcoForm.mes) };
    if(!novo.ano || novo.mes<1 || novo.mes>12){ show(tr("mensal.marco_invalido"),"error"); return; }
    if(_mesNum(novo.ano,novo.mes) > _mesNum(hoje.getFullYear(),hoje.getMonth()+1)){ show(tr("mensal.marco_futuro"),"error"); return; }
    const saldosAntes=(jogadores||[]).map(j=>saldoDe(j,hoje.getFullYear(),hoje.getMonth()+1));
    const saldosDepois=(jogadores||[]).map(j=>saldoDe(j,hoje.getFullYear(),hoje.getMonth()+1,novo));
    const afetados=saldosDepois.filter((d,i)=>Math.abs(d.saldo-saldosAntes[i].saldo)>0.005).length;
    const totalAntes=saldosAntes.reduce((s,v)=>s+v.deve,0), totalDepois=saldosDepois.reduce((s,v)=>s+v.deve,0);
    const creditoAntes=saldosAntes.reduce((s,v)=>s+v.credito,0), creditoDepois=saldosDepois.reduce((s,v)=>s+v.credito,0);
    if(!(await confirmar(tr("mensal.marco_aviso",{ mes:nomeMes(idioma,novo.mes), ano:novo.ano, n:afetados, antes:fm(totalAntes), depois:fm(totalDepois), creditoAntes:fm(creditoAntes), creditoDepois:fm(creditoDepois) }),{ textoOk:tr("mensal.marco_salvar") }))) return;
    setSaving(true);
    try{
      await api.patch(`time?id_time=eq.${time.id_time}`,{ cobranca_desde_ano:novo.ano, cobranca_desde_mes:novo.mes });
      show(tr("mensal.marco_salvo")); setModalMarco(false); reloadBase && reloadBase();
    }catch(e){ show(tr("mensal.marco_erro"),"error"); }
    finally{ setSaving(false); }
  }

  if (erroPag || erroTodasMens || erroBase) return <ErroLeitura onRetry={() => { reloadPag(); reloadTodasMens(); reloadBase && reloadBase(); }}/>;

  function abrirModal(jog) {
    const valorPadrao = valorJogMes(jog,mesSel,anoSel);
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

  // Sincroniza o movimento de caixa de uma mensalidade (fallback sem RPC).
  // v1.67: erro PROPAGA — quem chama não mostra sucesso por cima.
  async function sincronizarMovimentoMensalidade(id_mensalidade, dados, nomeJogador) {
    if (!id_mensalidade) throw new Error("mensalidade sem id");
    const geraReceita = (dados.status === "pago" || dados.status === "parcial") && Number(dados.valor_pago) > 0;
    if (geraReceita) {
      const idTipo = await obterTipoMovimentoSistema(dados.id_time, "mensalidade", "Mensalidade");
      const body = {
        id_time: dados.id_time, id_tipo_movimento: idTipo, natureza: "receita",
        valor: Number(dados.valor_pago), data_movimento: dados.data_pagamento || hojeLocalYMD(),
        observacao: `Mensalidade ${String(dados.mes).padStart(2,"0")}/${dados.ano}${nomeJogador?` — ${nomeJogador}`:""}`,
        origem: "mensalidade", id_mensalidade,
        registrado_por: emailUsuarioLogado(),
      };
      await sincronizarMovimentoUnico("id_mensalidade", id_mensalidade, body);
    } else {
      await api.delete(`movimento_caixa?id_mensalidade=eq.${id_mensalidade}`, { permitirZero:true });
    }
  }

  // v1.67: mensalidade + caixa numa transação só (RPC). Duas abas salvando
  // o mesmo jogador/mês: a trava única (id_jogador, mes, ano) faz a segunda
  // atualizar o mesmo registro — nunca duplica registro nem movimento.
  // Sem a RPC (banco ainda sem o SQL v1.67), cai no upsert + sincronização
  // com erro propagado.
  async function salvarMensalidadeComCaixa(body, nomeJogador, idExistente) {
    try {
      const r = await sb("rpc/salvar_mensalidade_caixa", { method:"POST", body: JSON.stringify({
        p_id_time: body.id_time, p_id_jogador: body.id_jogador, p_mes: body.mes, p_ano: body.ano,
        p_status: body.status, p_valor_esperado: body.valor_esperado, p_valor_pago: body.valor_pago,
        p_data_pagamento: body.data_pagamento, p_observacoes: body.observacoes ?? null,
        p_nome_jogador: nomeJogador || null, p_registrado_por: emailUsuarioLogado(),
      })});
      return r?.id_mensalidade;
    } catch(e) {
      if (!/PGRST202|salvar_mensalidade_caixa|schema cache|Could not find/i.test(e?.detalheCru || e?.message || "")) throw e;
    }
    let idMens = idExistente;
    try {
      const salvo = exigirLinhas(await sb("mensalidade?on_conflict=id_jogador,mes,ano",
        { method:"POST", prefer:"resolution=merge-duplicates,return=representation", body: JSON.stringify(body) }));
      idMens = salvo?.[0]?.id_mensalidade;
    } catch(e) {
      if (!/on_conflict|unique|constraint/i.test(e?.detalheCru || e?.message || "")) throw e;
      if (idMens) { await api.patch(`mensalidade?id_mensalidade=eq.${idMens}`, body); }
      else { const criado = exigirLinhas(await api.post(`mensalidade`, body)); idMens = criado?.[0]?.id_mensalidade; }
    }
    try {
      await sincronizarMovimentoMensalidade(idMens, body, nomeJogador);
    } catch(e) {
      const erro = new Error(tr("mensal.erro_caixa_sync")); erro.syncCaixa = true; throw erro;
    }
    return idMens;
  }

  async function salvarPagamento() {
    const esp=Number(formPag.valor_esperado)||0, pgBruto=Number(formPag.valor_pago)||0;
    if(esp<0||pgBruto<0){show(tr("mensal.valores_negativos"),"error");return;}
    if(formPag.status==="parcial"&&pgBruto<=0){show(tr("mensal.parcial_sem_valor"),"error");return;}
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
      await salvarMensalidadeComCaixa(body, modalJog.apelido || modalJog.nome, modalJog.pag?.id_mensalidade);
      show(statusFinal!==formPag.status
        ? (statusFinal==="parcial" ? tr("mensal.salvo_parcial", { pago: fm(pg), esperado: fm(esp), falta: fm(Math.max(0,esp-pg)) })
          : statusFinal==="nao_pago" ? tr("mensal.salvo_nao_pago")
          : tr("mensal.salvo_pago"))
        : tr("mensal.pagamento_salvo"));
      setModalJog(null);
    } catch(e) { show(e.syncCaixa ? e.message : tr("mensal.erro_salvar_pagamento"), "error"); }
    finally { setSaving(false); reloadPag(); reloadTodasMens && reloadTodasMens(); }
  }

  async function marcarPago(jog, opts = {}) {
    const espPago = jog.pag?.valor_esperado ?? valorJogMes(jog,mesSel,anoSel);
    const falta = jog.saldoTotal?.deve ?? Math.max(0, espPago-(jog.pag?.valor_pago||0));
    const pagoTotal = (jog.pag?.valor_pago||0) + falta;
    const body = {
      id_jogador: jog.id_jogador, id_time: time?.id_time,
      mes: mesSel, ano: anoSel, status: normalizarStatusMensalidade("pago", espPago, pagoTotal),
      valor_esperado: espPago, valor_pago: pagoTotal,
      data_pagamento: hojeLocalYMD(),
      observacoes: jog.pag?.observacoes || null,
      atualizado_em: new Date().toISOString(),
    };
    try {
      await salvarMensalidadeComCaixa(body, jog.apelido || jog.nome, jog.pag?.id_mensalidade);
      if (!opts.silencioso) { show(tr("mensal.marcado_pago_nome", { nome: jog.apelido||jog.nome })); reloadPag(); reloadTodasMens && reloadTodasMens(); }
    } catch(e) {
      if (opts.silencioso) throw e;
      show(e.syncCaixa ? e.message : tr("mensal.erro_marcar_pago", { msg: e.message }), "error");
      reloadPag(); reloadTodasMens && reloadTodasMens();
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
  // Sem dado carregado, spinner — nunca cards zerados como se fosse real.
  if (!time || !jogadores || !pagamentos || !todasMens || !baseHistorica) return <Spinner/>;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}

      {/* Abas */}
      <div role="group" aria-label={tr("mensal.aba_mensal")} style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[{ id:"mensal", label:tr("mensal.aba_mensal") }, { id:"inadimplentes", label:tr("mensal.aba_inadimplentes") }, { id:"relatorio", label:tr("mensal.aba_relatorio") }].map(a => (
          <button key={a.id} type="button" aria-current={abaRel===a.id ? "page" : undefined} onClick={() => setAbaRel(a.id)}
            style={{ background: abaRel===a.id ? C.gold : C.surface, color: abaRel===a.id ? "#0B3D2E" : C.dim,
              border:`1px solid ${abaRel===a.id ? C.gold : C.border}`, borderRadius:8, padding:"8px 18px", minHeight:44,
              fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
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
                <div style={{ fontSize:12, color:C.dim }}>{tr("mensal.padrao_mes", { valor: fm(valorMes(mesSel,anoSel)) })}</div>
                <div style={{ fontSize:12, color:C.dim }}>{tr("mensal.cobrando_desde", { mes:nomeMes(idioma,marco.mes), ano:marco.ano })}
                  {!readOnly && baseHistorica?.marco && <button onClick={()=>{ setMarcoForm({ mes:marco.mes, ano:marco.ano }); setModalMarco(true); }} style={{ background:"none", border:"none", color:C.gold, cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:700, padding:"2px 4px" }}>{tr("comum.editar")}</button>}
                </div>
              </div>
              <button onClick={() => { let m=mesSel+1, a=anoSel; if(m>12){m=1;a++;} setMesSel(m); setAnoSel(a); }} aria-label={tr("mensal.proximo_mes")}
                style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.dim, cursor:"pointer", padding:"10px 16px", fontFamily:"inherit", fontSize:16 }}>›</button>
              {(mesSel !== hoje.getMonth()+1 || anoSel !== hoje.getFullYear()) && (
                <button onClick={() => { setMesSel(hoje.getMonth()+1); setAnoSel(hoje.getFullYear()); }}
                  style={{ background:C.gold+"22", border:`1px solid ${C.gold}`, borderRadius:8, color:C.gold, cursor:"pointer", padding:"10px 14px", fontFamily:"inherit", fontSize:13, fontWeight:700, textTransform:"uppercase" }}>{tr("comum.hoje")}</button>
              )}
            </div>
            <div style={{ display:"flex", gap:12, flex:"1 1 280px" }}>
              {[
                { label:tr("mensal.esperado_mes"), valor: fm(totalEsperado), cor: C.cream },
                { label:tr("mensal.recebido_mes"), valor: fm(totalRecebido), cor: C.win },
                { label:tr("mensal.pendente_acumulado"), valor: fm(totalPendente), cor: totalPendente>0 ? C.loss : C.win },
                ...(totalCredito>0.005 ? [{ label:tr("mensal.credito_total"), valor: fm(totalCredito), cor: C.gold }] : []),
              ].map(s => (
                <div key={s.label} style={{ textAlign:"center", background:C.surf2, borderRadius:8, padding:"10px 16px", flex:1 }}>
                  <div style={{ fontSize:16, fontWeight:800, color:s.cor }}>{s.valor}</div>
                  <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase" }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Filtros de status */}
        <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
          {!readOnly && <Btn onClick={marcarTodosPagos} disabled={saving} style={{fontSize:12,padding:"6px 14px"}}>{tr("mensal.marcar_todos_pagos")}</Btn>}
          {[["todos",tr("comum.todos"),C.cream], ...Object.entries(STATUS_CFG).map(([k,v])=>[k,tr(v.chave),v.cor])].map(([k,l,c]) => (
            <button key={k} type="button" aria-pressed={filtroStatus===k} onClick={() => setFiltroStatus(k)}
              style={{ background: filtroStatus===k ? c+"33" : C.surface, color: filtroStatus===k ? c : C.dim,
                border:`1px solid ${filtroStatus===k ? c : C.border}`, borderRadius:8, padding:"5px 14px", minHeight:24,
                fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>
              {l} {k !== "todos" && `(${jogadoresComStatus.filter(j=>j.status===k).length})`}
            </button>
          ))}
        </div>

        {/* Tabela de jogadores — separada em Pendentes e Quitados */}
        {(() => {
          const Linha = ({ j, i }) => {
            const cfg = STATUS_CFG[j.status] || STATUS_CFG.nao_pago;
            const esperado = j.valor_esperado ?? valorMes(mesSel,anoSel);
            const pago     = j.pag?.valor_pago || 0;
            const saldo    = esperado - pago;
            return (
              <tr key={j.id_jogador} style={{ background:i%2===0?C.surface:C.bg, transition:"background 0.1s" }}>
                <td data-label="#" style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{j.camisa||"—"}</td>
                <td className="td-titulo" style={{ padding:"11px 14px", fontWeight:700 }}>
                  {j.apelido ? <>{j.apelido} <span style={{ color:C.dim, fontWeight:400, fontSize:12 }}>({j.nome})</span></> : j.nome}
                </td>
                <td data-label={tr("comum.status")} style={{ padding:"11px 14px" }}>
                  <span style={{ background:cfg.cor+"22", color:cfg.cor, border:`1px solid ${cfg.cor}44`, borderRadius:6, padding:"2px 10px", fontSize:12, fontWeight:700, whiteSpace:"nowrap", display:"inline-block" }}>
                    {cfg.icon} {tr(cfg.chave)}
                  </span>
                </td>
                <td data-label={tr("mensal.esperado")} style={{ padding:"11px 14px", color:C.dim }}>{j.status==="isento" && j.excecaoIndividual!==0 ? "—" : fm(esperado)}{j.excecaoIndividual!=null && <span style={{ marginLeft:6, background:C.gold+"22", color:C.gold, border:`1px solid ${C.gold}44`, borderRadius:6, padding:"1px 7px", fontSize:12, fontWeight:700, whiteSpace:"nowrap" }}>{tr("mensal.individual")}</span>}</td>
                <td data-label={tr("mensal.status_pago")} style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{pago>0 ? fm(pago) : "—"}</td>
                <td data-label={tr("mensal.saldo_total")} style={{ padding:"11px 14px", color: (j.saldoTotal?.deve||0)>0 ? C.loss : C.win, fontWeight:700 }}>
                  {j.status==="isento" && !(j.saldoTotal?.deve>0) ? "—" : (j.saldoTotal?.deve||0)>0 ? `-${fm(j.saldoTotal.deve)}` : (j.saldoTotal?.credito||0)>0 ? tr("mensal.credito", { valor: fm(j.saldoTotal.credito) }) : "✓"}
                </td>
                <td className="td-acoes" style={{ padding:"11px 14px", display:"flex", gap:8 }}>
                  {!readOnly && j.status !== "pago" && j.status !== "isento" && (
                    <Btn style={{ fontSize:12, padding:"4px 10px", background:C.winBg, color:"white" }}
                      onClick={() => marcarPago(j)}>{tr("mensal.pago_btn")}</Btn>
                  )}
                  <Btn variant="secondary" style={{ fontSize:12, padding:"4px 10px" }}
                    onClick={() => abrirModal(j)}>
                    {readOnly ? tr("comum.ver") : tr("comum.detalhes")}
                  </Btn>
                </td>
              </tr>
            );
          };
          const Tabela = ({ titulo, cor, dados }) => (
            <div>
              <div style={{ fontSize:12, color:cor, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${cor}`, paddingLeft:10 }}>{titulo} ({dados.length})</div>
              <Card {...propsAtualizando(refreshingPag, { padding:0, overflow:"hidden" })}>
                <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
                  <thead><tr style={{ background:C.surf2 }}>
                    {["#",tr("comum.jogador"),tr("comum.status"),tr("mensal.esperado"),tr("mensal.status_pago"),tr("mensal.saldo_total"),tr("comum.acoes")].map(h => (
                      <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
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
        <Card {...propsAtualizando(refreshingPag, { padding:0, overflow:"hidden" })}>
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
                  <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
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
                          <span key={`${d.ano}-${d.mes}`} style={{ background:C.loss+"22", color:C.loss, border:`1px solid ${C.loss}44`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700 }}>
                            {nomeMes(idioma, d.mes, "short")}/{d.ano} · {fm(d.restante)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td data-label={tr("mensal.debito_total")} style={{ padding:"12px 14px", color:C.loss, fontWeight:800, fontSize:15 }}>
                      {fm(j.totalDev)}
                    </td>
                    <td style={{ padding:"12px 14px" }}>
                      <span style={{ fontSize:12, color:C.dim }}>{tr(j.debitos.length===1 ? "mensal.meses_n_sing" : "mensal.meses_n_plur", { n: j.debitos.length })}</span>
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
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", minHeight:24, minWidth:24, fontFamily:"inherit", fontSize:16 }}>‹</button>
            <div style={{ fontSize:16, fontWeight:800, color:C.cream, minWidth:80, textAlign:"center" }}>{anoSel}</div>
            <button onClick={() => setAnoSel(a=>a+1)} aria-label={tr("mensal.proximo_ano")}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", minHeight:24, minWidth:24, fontFamily:"inherit", fontSize:16 }}>›</button>
          </div>
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[tr("mensal.mes"),tr("mensal.pagos"),tr("mensal.parciais"),tr("mensal.nao_pagos"),tr("mensal.isentos"),tr("mensal.arrecadado"),tr("mensal.pendente_acumulado")].map(h => (
                <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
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
                // Pendente = saldo acumulado até aquele mês (crédito e parcial
                // antigo já abatidos), o mesmo número da aba mensal/inadimplentes.
                // Mês futuro não é inadimplência: fica sem pendente.
                const futuro   = _mesNum(anoSel,m) > _mesNum(hoje.getFullYear(),hoje.getMonth()+1);
                const pend     = futuro ? null : mens.reduce((s,p)=>s+(p.saldoTotal?.deve||0), 0);
                const ehAtual  = m===hoje.getMonth()+1 && anoSel===hoje.getFullYear();
                // v1.130 (telas M2): linha SEM role=button -- o
                // aria-label apagava os 7 valores p/ o leitor de
                // tela. Botao real na 1a celula; linha clicavel
                // so p/ mouse.
                return (
                  <tr key={m}
                    style={{ background: ehAtual ? C.gold+"11" : idx%2===0?C.surface:C.bg,
                    cursor:"pointer" }} onClick={() => { setMesSel(m); setAbaRel("mensal"); }}>
                    <td className="td-titulo" style={{ padding:"11px 14px", fontWeight: ehAtual ? 800 : 400, color: ehAtual ? C.gold : C.cream }}>
                      <button type="button" aria-label={tr("mensal.abrir_mes", { mes, ano: anoSel })}
                        onClick={e => { e.stopPropagation(); setMesSel(m); setAbaRel("mensal"); }}
                        style={{ background:"none", border:"none", padding:0, font:"inherit", fontWeight:"inherit", color:"inherit", cursor:"pointer", textAlign:"left" }}>
                        {mes} {ehAtual && tr("mensal.atual")}
                      </button>
                    </td>
                    <td data-label={tr("mensal.pagos")} style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{pagos}</td>
                    <td data-label={tr("mensal.parciais")} style={{ padding:"11px 14px", color:C.gold }}>{parciais}</td>
                    <td data-label={tr("mensal.nao_pagos")} style={{ padding:"11px 14px", color:C.loss }}>{nao_pagos}</td>
                    <td data-label={tr("mensal.isentos")} style={{ padding:"11px 14px", color:C.dim }}>{isentos}</td>
                    <td data-label={tr("mensal.arrecadado")} style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{arrec>0?fm(arrec):"—"}</td>
                    <td data-label={tr("mensal.pendente_acumulado")} style={{ padding:"11px 14px", color:pend>0?C.loss:C.dim }}>{pend>0?fm(pend):"—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          <div style={{ fontSize:12, color:C.dim, marginTop:8, fontStyle:"italic" }}>
            {tr("mensal.clique_mes")}
          </div>
        </Card>
      )}

      {!readOnly && modalMarco && (
        <Modal title={tr("mensal.marco_titulo")} onClose={()=>setModalMarco(false)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{tr("mensal.marco_desc")}</div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("mensal.mes")} type="number" min="1" max="12" value={marcoForm.mes} onChange={e=>setMarcoForm(f=>({...f,mes:e.target.value}))}/>
              <Input label={tr("mensal.ano")} type="number" min="2000" max="2100" value={marcoForm.ano} onChange={e=>setMarcoForm(f=>({...f,ano:e.target.value}))}/>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={()=>setModalMarco(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarMarco} disabled={saving}>{saving?tr("comum.salvando"):tr("mensal.marco_salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {/* Modal de detalhes/edição */}
      {modalJog && (
        <Modal title={tr("mensal.modal_titulo", { nome: modalJog.apelido||modalJog.nome, mes: nomeMes(idioma, mesSel), ano: anoSel })}
          onClose={() => setModalJog(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            {modalJog.excecaoIndividual!=null && (
              <div style={{ background:C.gold+"18", border:`1px solid ${C.gold}44`, borderRadius:8, padding:"10px 14px", fontSize:13, color:C.cream }}>
                {tr("mensal.individual_aviso", { valor: fm(modalJog.excecaoIndividual) })}
              </div>
            )}
            {/* Status */}
            <div>
              <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:8 }}>{tr("comum.status")}</div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {Object.entries(STATUS_CFG).map(([k,v]) => (
                  <button key={k} type="button" aria-pressed={formPag.status===k} disabled={readOnly} onClick={() => {
                    setFP("status", k);
                    if (k === "pago") { setFP("valor_pago", formPag.valor_esperado); if(!formPag.data_pagamento) setFP("data_pagamento", hojeLocalYMD()); }
                    if (k === "isento") { setFP("valor_pago", 0); }
                    if (k === "nao_pago") setFP("valor_pago", 0);
                  }}
                    style={{ background: formPag.status===k ? v.cor+"33" : C.surface,
                      color: formPag.status===k ? v.cor : C.dim,
                      border:`2px solid ${formPag.status===k ? v.cor : C.border}`,
                      borderRadius:8, padding:"8px 16px", fontFamily:"inherit", fontWeight:700,
                      fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
                    {v.icon} {tr(v.chave)}
                  </button>
                ))}
              </div>
            </div>
            {/* Valores */}
            {formPag.status !== "isento" && (
              <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                <Input label={tr("mensal.valor_esperado_rs")} type="number" min="0" step="0.01" disabled={readOnly}
                  value={formPag.valor_esperado||""} onChange={e => setFP("valor_esperado", e.target.value)}/>
                <Input label={formPag.status==="parcial" ? tr("mensal.valor_pago_parcial_rs") : tr("mensal.valor_pago_rs")}
                  type="number" min="0" step="0.01" disabled={readOnly}
                  value={formPag.valor_pago||""} onChange={e => setFP("valor_pago", e.target.value)}/>
              </div>
            )}
            {formPag.status !== "isento" && formPag.status !== "nao_pago" && (
              <Input label={tr("mensal.data_pagamento")} type="date" disabled={readOnly}
                value={formPag.data_pagamento||""} onChange={e => setFP("data_pagamento", e.target.value)}/>
            )}
            <Input label={tr("comum.observacoes")} disabled={readOnly} value={formPag.observacoes||""}
              onChange={e => setFP("observacoes", e.target.value)}/>
            {/* Saldo do mês + saldo total do jogador (parcial/crédito) */}
            {formPag.status !== "isento" && (() => {
              const esp=Number(formPag.valor_esperado)||0, pg=Number(formPag.valor_pago)||0;
              const ant=modalJog.saldoAnterior?.saldo||0;
              const projetado=ant + pg - esp;
              return (
              <div style={{ background: C.surf2, borderRadius:8, padding:"12px 16px", display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ display:"flex", justifyContent:"space-between" }}>
                  <span style={{ color:C.dim }}>{tr("mensal.saldo_anterior")}</span>
                  <span style={{ fontWeight:700, color: ant<0?C.loss:C.win }}>{ant<0?`-${fm(-ant)}`:ant>0?tr("mensal.credito",{valor:fm(ant)}):fm(0)}</span>
                </div>
                <div style={{ display:"flex", justifyContent:"space-between" }}>
                  <span style={{ color:C.dim }}>{tr("mensal.falta_quitar_total")}</span>
                  <span style={{ fontWeight:800, fontSize:15, color: projetado<0?C.loss:C.win }}>
                    {projetado<0?fm(-projetado):projetado>0?tr("mensal.credito",{valor:fm(projetado)}):"✓"}
                  </span>
                </div>
              </div>); })()}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:4 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModalJog(null)}>{tr("comum.fechar")}</Btn>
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

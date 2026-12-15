import React, { useState } from "react";
import { useIdioma } from "../i18n";
import { normalizarStatusMensalidade, saldoJogadorMensalidade, anoMesDeNumero } from "../regras";
import { C, emailUsuarioLogado, api, exigirLinhas, hojeLocalYMD, f, Card, Btn, Input, Spinner, Modal, useConfirm, useQuery, ErroLeitura, nomeMes, fmtMoeda } from "./compartilhado";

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

  // Fase 1 v1.59 (invisível): base histórica + cálculo novo em paralelo.
  // Busca tolerante: sem a tabela/colunas (SQL ainda não rodado) cai no
  // comportamento antigo sem quebrar a tela. Nada aqui muda o que é exibido.
  const { data: baseHistorica } = useQuery(
    () => time?.id_time ? Promise.all([
      api.get(`mensalidade_vigencia?id_time=eq.${time.id_time}&select=ano_inicio,mes_inicio,valor&order=ano_inicio.asc,mes_inicio.asc`).catch(()=>null),
      api.get(`time?id_time=eq.${time.id_time}&select=cobranca_desde_ano,cobranca_desde_mes&limit=1`).catch(()=>null),
    ]).then(([vigencias, marco]) => (vigencias && marco?.[0]?.cobranca_desde_ano)
      ? { vigencias, marco:{ ano:marco[0].cobranca_desde_ano, mes:marco[0].cobranca_desde_mes } } : null)
      : Promise.resolve(null),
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

  // Comparação antes/depois agregada (sem dado pessoal no log): dívida
  // total pelo cálculo antigo x saldo consolidado novo. Divergência
  // esperada só onde há crédito/parcial atravessando meses.
  if (baseHistorica && jogadores && todasMens) {
    const ate={ ano:hoje.getFullYear(), mes:hoje.getMonth()+1 };
    const novo=(jogadores||[]).reduce((s,j)=>s+saldoJogadorMensalidade({
      marco:baseHistorica.marco, ate, vigencias:baseHistorica.vigencias,
      valorAtual:time?.valor_mensalidade||0,
      registros:(todasMens||[]).filter(m=>m.id_jogador===j.id_jogador),
      elegivelMes:(mes,ano)=>_elegivel(j,mes,ano),
    }).deve,0);
    const antigo=inadimplentes.reduce((s,j)=>s+j.totalDev,0);
    if (Math.abs(novo-antigo)>0.005) console.info("[financeiro v1.59] dívida antes/depois", { antigo, novo, marco:anoMesDeNumero(_inicioCobranca) });
  }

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

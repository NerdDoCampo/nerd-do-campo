import React, { useState, useMemo } from "react";
import { useIdioma, localeAtual } from "../i18n";
import { extratoAcumulado, resumoCaixa, resumoPeriodo, montarCsv, celulaPlanilhaSegura } from "../regras";
import { C, emailUsuarioLogado, api, timeAdmin, temporadasAdmin, exigirLinhas, hojeLocalYMD, fmtDataParede, carregarXLSX, exportarExcel, f, Card, Btn, Input, Select, Spinner, Modal, useConfirm, useQuery, SinalAtualizando, propsAtualizando, ErroLeitura, nomeTipoMovExibicao, nomeMes, erroCaixaAmigavel, fmtMoeda, fmtNumeroExport } from "./compartilhado";

export function CrudTiposMov({ idTime, show, readOnly }) {
  const { t: tr } = useIdioma();
  // idTime recebido por prop (filtrado pelo usuário logado no componente pai)
  const { data: tipos, loading, refreshing, reload } = useQuery(
    () => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&select=id_tipo_movimento,id_time,descricao,natureza,status,criado_em,codigo&order=natureza.asc,descricao.asc`) : Promise.resolve([]),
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
    <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
      <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`, fontSize:14, fontWeight:700, color:cor }}>{titulo} ({lista.length})</div>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <tbody>
          {lista.map((item,i) => (
            <tr key={item.id_tipo_movimento} style={{ background:i%2===0?C.surface:C.bg, opacity: item.status==="Inativo"?0.5:1 }}>
              <td style={{ padding:"10px 16px", fontWeight:600, color:C.cream }}>
                {nomeTipoMovExibicao(tr, item.descricao)} {item.status==="Inativo" && <span style={{ fontSize:12, color:C.dim }}>{tr("tiposmov.inativo_tag")}</span>}
              </td>
              <td style={{ padding:"10px 16px", textAlign:"right", display:"flex", gap:6, justifyContent:"flex-end" }}>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"4px 10px" }} onClick={()=>abrirEditar(item)}>{tr("comum.editar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"4px 10px", color: item.status==="Ativo"?C.loss:C.win }} onClick={()=>alternarStatus(item)}>{item.status==="Ativo"?tr("comum.inativar"):tr("comum.ativar")}</Btn>}
              </td>
            </tr>
          ))}
          {lista.length===0 && <tr><td style={{ padding:16, color:C.dim, fontSize:13 }}>{tr("tiposmov.nenhum")}</td></tr>}
        </tbody>
      </table></div>
    </Card>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {!readOnly && <div><Btn onClick={abrirNovo}>{tr("tiposmov.novo_btn")}</Btn></div>}
      {refreshing && <div><SinalAtualizando ativo rotulo={tr("comum.atualizando")}/></div>}
      <Tabela titulo={tr("tiposmov.receitas_titulo")} lista={receitas} cor={C.win}/>
      <Tabela titulo={tr("tiposmov.despesas_titulo")} lista={despesas} cor={C.loss}/>
      {!readOnly && modal && (
        <Modal title={modal==="novo"?tr("tiposmov.modal_novo"):tr("tiposmov.modal_editar")} onClose={()=>setModal(null)} bloqueado={saving}>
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
              <Btn variant="secondary" disabled={saving} onClick={()=>setModal(null)}>{tr("comum.cancelar")}</Btn>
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
export function CrudCaixa({ idTime, show, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  // idTime recebido por prop (filtrado pelo usuário logado no componente pai)
  const { data: timeData } = useQuery(() => idTime ? timeAdmin(idTime) : Promise.resolve([]), [idTime]);
  const saldoInicial = Number(timeData?.[0]?.saldo_inicial || 0);

  const { data: movimentos, loading, refreshing, reload, error: erroMovs } = useQuery(
    () => idTime ? api.getAll(`movimento_caixa?id_time=eq.${idTime}&select=id_movimento,id_time,id_tipo_movimento,natureza,valor,data_movimento,observacao,origem,id_partida,id_evento,id_mensalidade,criado_em,registrado_por,id_evento_vendedor,id_encontro,tipo_movimento(descricao),evento(nome,id_temporada),partida(data,adversario(nome)),encontro(data)&order=data_movimento.asc,id_movimento.asc`) : Promise.resolve([]),
    [idTime]
  );
  const { data: temporadas } = useQuery(() => idTime ? temporadasAdmin(idTime) : Promise.resolve([]), [idTime]);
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
  const { data: tiposManual } = useQuery(() => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&status=eq.Ativo&select=id_tipo_movimento,id_time,descricao,natureza,status,criado_em,codigo&order=descricao.asc`) : Promise.resolve([]), [idTime]);

  if (loading) return <Spinner/>;
  if (erroMovs) return <ErroLeitura onRetry={reload}/>;

  const movs = movimentos || [];
  const hoje = hojeLocalYMD();
  const resumo = resumoCaixa(movs, saldoInicial, hoje);
  const { totalReceitas, totalDespesas, saldoAtual } = resumo;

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
  const temFiltroSelecao = filtroOrigem!=="todos" || filtroNatureza!=="todas" || filtroTipo!=="todos" || filtroTemporada!=="todas" || !!buscaObs.trim();
  const temFiltro = temFiltroSelecao || !!dataDe || !!dataAte;
  // Abertura real: saldo inicial + tudo antes do período. Com filtro de
  // seleção (categoria/origem/busca) o acumulado é só da seleção (começa 0).
  const aberturaExtrato = temFiltroSelecao ? 0 : resumoPeriodo(movs, saldoInicial, { de: dataDe || null }).abertura;
  const entradasSel = filtrados.filter(m=>m.natureza==="receita").reduce((acc,m)=>acc+Number(m.valor||0),0);
  const saidasSel = filtrados.filter(m=>m.natureza==="despesa").reduce((acc,m)=>acc+Number(m.valor||0),0);
  const fechamentoExtrato = Math.round((aberturaExtrato + entradasSel - saidasSel)*100)/100;
  const extrato = extratoAcumulado(filtrados, aberturaExtrato);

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
    let a = aberturaExtrato;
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
    const linhas = linhasRelatorio().map(l => Object.fromEntries(
      Object.entries(l).map(([k, v]) => [k, celulaPlanilhaSegura(v)])));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhas);
    XLSX.utils.book_append_sheet(wb, ws, tr("caixa.aba_extrato"));
    // Resumo
    const linhasResumo = [
      { [tr("caixa.campo")]: tr("caixa.saldo_abertura"), [tr("comum.valor")]: aberturaExtrato },
      { [tr("caixa.campo")]: tr("caixa.entradas"), [tr("comum.valor")]: entradasSel },
      { [tr("caixa.campo")]: tr("caixa.saidas"), [tr("comum.valor")]: saidasSel },
      { [tr("caixa.campo")]: tr("caixa.saldo_fechamento"), [tr("comum.valor")]: fechamentoExtrato },
      ...(!temFiltro && resumo.qtdFuturos > 0 ? [
        { [tr("caixa.campo")]: tr("caixa.previsto_futuro"), [tr("comum.valor")]: resumo.previstoLiquido },
        { [tr("caixa.campo")]: tr("caixa.saldo_projetado"), [tr("comum.valor")]: resumo.saldoProjetado },
      ] : []),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasResumo), tr("caixa.aba_resumo"));
    XLSX.writeFile(wb, `${nomeArq}.xlsx`);
  }

  function exportarCSV() {
    const linhas = linhasRelatorio();
    if (!linhas.length) { show(tr("caixa.nenhum_exportar"), "error"); return; }
    const cab = Object.keys(linhas[0]);
    const linhaResumo = (rotulo, saldo) => ({ [tr("comum.data")]:"", [tr("comum.descricao")]:rotulo, [tr("comum.origem")]:"", [tr("comum.tipo")]:"", [tr("comum.valor")]:"", [tr("comum.saldo")]:saldo, [tr("comum.observacao")]:"", [tr("comum.lancado_por")]:"" });
    const todas = [linhaResumo(tr("caixa.saldo_abertura"), aberturaExtrato), ...linhas, linhaResumo(tr("caixa.saldo_fechamento"), fechamentoExtrato)];
    // v1.77: montarCsv neutraliza célula que viraria fórmula (= + - @).
    const csv = montarCsv(cab, todas.map(l => cab.map(k => {
      const v = l[k];
      return typeof v === "number" ? fmtNumeroExport(v, idioma) : v;
    })));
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
    const saldoFim = fechamentoExtrato;
    const brl = v => fm(v);
    const escHtml = v => String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
    const linhasHtml = linhas.map(l => `<tr>
      <td>${escHtml(l[tr("comum.data")])}</td><td>${escHtml(l[tr("comum.descricao")])}</td><td>${escHtml(l[tr("comum.origem")])}</td>
      <td style="color:${l[tr("comum.tipo")]===tr("comum.receita")?"#2e7d32":"#c62828"}">${escHtml(l[tr("comum.tipo")])}</td>
      <td style="text-align:right">${brl(l[tr("comum.valor")])}</td>
      <td style="text-align:right">${brl(l[tr("comum.saldo")])}</td>
      <td>${escHtml(l[tr("comum.observacao")])}</td><td>${escHtml(l[tr("comum.lancado_por")]||"")}</td></tr>`).join("");
    const periodo = (dataDe||dataAte) ? tr("caixa.periodo_intervalo", { de: dataDe?new Date(dataDe+"T12:00:00").toLocaleDateString(localeAtual(idioma)):tr("caixa.inicio"), ate: dataAte?new Date(dataAte+"T12:00:00").toLocaleDateString(localeAtual(idioma)):tr("comum.hoje") }) : tr("caixa.periodo_completo");
    const html = `<!DOCTYPE html><html lang="${localeAtual(idioma)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${escHtml(tr("caixa.extrato_titulo"))}</title>
      <style>
        @page{size:landscape;margin:10mm;}
        body{font-family:Arial,sans-serif;color:#222;padding:24px;}
        thead{display:table-header-group;} tr{page-break-inside:avoid;}
        @media print{body{padding:0;} div{overflow:visible !important;}}
        h1{color:#0B3D2E;font-size:20px;margin:0;}
        .sub{color:#595959;font-size:13px;margin:4px 0 16px;}
        .resumo{display:flex;gap:16px;margin-bottom:16px;flex-wrap:wrap;}
        .box{border:1px solid #ccc;border-radius:8px;padding:10px 16px;}
        .box b{display:block;font-size:16px;}
        .box span{font-size:12px;color:#595959;text-transform:uppercase;}
        table{width:100%;border-collapse:collapse;font-size:12px;}
        th{background:#0B3D2E;color:#fff;padding:6px 8px;text-align:left;}
        td{padding:5px 8px;border-bottom:1px solid #eee;}
        tr:nth-child(even) td{background:#f7f7f5;}
        .assinatura{margin-top:24px;text-align:center;color:#E8A020;font-size:12px;}
      </style></head><body>
      <h1>⚽ ${escHtml(tr("caixa.extrato_titulo"))} — ${escHtml(timeData?.[0]?.nome || "")}</h1>
      <div class="sub">${escHtml(periodo)} · ${escHtml(tr("caixa.gerado_em", { data: new Date().toLocaleDateString(localeAtual(idioma)) }))}</div>
      <div class="resumo">
        <div class="box"><span>${tr("caixa.saldo_abertura")}</span><b>${brl(aberturaExtrato)}</b></div>
        <div class="box"><span>${tr("caixa.entradas")}</span><b style="color:#2e7d32">${brl(totR)}</b></div>
        <div class="box"><span>${tr("caixa.saidas")}</span><b style="color:#c62828">${brl(totD)}</b></div>
        <div class="box"><span>${tr("caixa.saldo_fechamento")}</span><b style="color:#0B3D2E">${brl(saldoFim)}</b></div>
      </div>
      <div style="overflow-x:auto"><table><caption style="text-align:left;font-weight:700;padding:6px 8px">${escHtml(tr("caixa.extrato_titulo"))} — ${escHtml(periodo)}</caption><thead><tr>
        <th scope="col">${tr("comum.data")}</th><th scope="col">${tr("comum.descricao")}</th><th scope="col">${tr("comum.origem")}</th><th scope="col">${tr("comum.tipo")}</th>
        <th scope="col" style="text-align:right">${tr("comum.valor")}</th><th scope="col" style="text-align:right">${tr("comum.saldo")}</th><th scope="col">${tr("comum.obs_curta")}</th><th scope="col">${tr("comum.lancado_por")}</th>
      </tr></thead><tbody>${linhasHtml || `<tr><td colspan="8" style="text-align:center;padding:16px">${tr("caixa.nenhum_movimento")}</td></tr>`}</tbody></table></div>
      <div class="assinatura">⚽ Designed by Caxpa Augsten — Nerd do Campo</div>
      </body></html>`;
    // v1.66: sem document.write na mesma origem (XSS armazenado via nome do
    // time lia token da sessão). Documento vai por Blob com CSP própria e
    // todo dado do banco escapado acima.
    const blobUrl = window.URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const w = window.open(blobUrl, "_blank");
    if (!w) { window.URL.revokeObjectURL(blobUrl); show(tr("fin.permita_popups"), "error"); return; }
    setTimeout(() => { try { w.print(); } catch (e) { /* usuário imprime na mão */ } }, 600);
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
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
          { label:tr("caixa.saldo_inicial"), valor:saldoInicial, cor:C.dim,
            sub: timeData?.[0]?.saldo_inicial_data ? tr("caixa.saldo_inicial_em", { data: new Date(String(timeData[0].saldo_inicial_data).slice(0,10)+"T12:00:00").toLocaleDateString(localeAtual(idioma)) }) : null },
          { label:tr("comum.receitas"), valor:totalReceitas, cor:C.win },
          { label:tr("comum.despesas"), valor:totalDespesas, cor:C.loss },
          { label:tr("caixa.saldo_atual"), valor:saldoAtual, cor: saldoAtual>=0?C.gold:C.loss, destaque:true },
          { label:tr("caixa.previsto_futuro"), valor:resumo.previstoLiquido, cor: resumo.previstoLiquido>=0?C.win:C.loss,
            sub: `+${fm(resumo.previstoReceitas)} / −${fm(resumo.previstoDespesas)}` },
          { label:tr("caixa.saldo_projetado"), valor:resumo.saldoProjetado, cor: resumo.saldoProjetado>=0?C.cream:C.loss },
        ].map(c => (
          <div key={c.label} style={{ flex:1, minWidth:140, background: c.destaque?C.gold+"11":C.surface,
            border:`1px solid ${c.destaque?C.gold:C.border}`, borderRadius:12, padding:"16px 20px" }}>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", marginBottom:4 }}>{c.label}</div>
            <div style={{ fontSize:20, fontWeight:800, color:c.cor }}>{fm(c.valor)}</div>
            {c.sub && <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>{c.sub}</div>}
          </div>
        ))}
      </div>
      {resumo.qtdFuturos > 0 && (
        <div style={{ fontSize:13, color:C.gold, background:C.gold+"14", border:`1px solid ${C.gold}44`, borderRadius:8, padding:"8px 12px" }}>
          {tr("caixa.futuro_aviso", { n: resumo.qtdFuturos, valor: fm(resumo.previstoLiquido), projetado: fm(resumo.saldoProjetado) })}
        </div>
      )}

      {/* Filtro de origem */}
      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
        {[["todos",tr("comum.todos")],["partida",tr("caixa.filtro_partidas")],["evento",tr("caixa.filtro_eventos")],["mensalidade",tr("caixa.filtro_mensalidades")],["encontro",tr("caixa.filtro_encontros")],["manual",tr("caixa.filtro_manuais")]].map(([k,l]) => (
          <button key={k} type="button" aria-pressed={filtroOrigem===k} onClick={()=>setFiltroOrigem(k)}
            style={{ background: filtroOrigem===k?C.gold:C.surface, color: filtroOrigem===k?"#0B3D2E":C.dim,
              border:`1px solid ${filtroOrigem===k?C.gold:C.border}`, borderRadius:8, padding:"6px 14px",
              fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>{l}</button>
        ))}
      </div>

      {/* Filtros temporada + datas + exportação — recolhíveis, com contador de filtros ativos */}
      <Card style={{ padding:"14px 16px" }}>
        <details open={typeof window !== "undefined" && window.innerWidth > 768}>
        <summary style={{ cursor:"pointer", fontSize:13, color:C.gold, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", listStyle:"none", display:"flex", alignItems:"center", gap:8 }}>
          {tr("caixa.filtros_exportacao")}
          {(() => { const n = [filtroTemporada!=="todas", filtroNatureza!=="todas", filtroTipo!=="todos", !!dataDe, !!dataAte, !!buscaObs.trim()].filter(Boolean).length;
            return n > 0 ? <span style={{ background:C.gold, color:"#0B3D2E", borderRadius:10, padding:"1px 8px", fontSize:12 }}>{tr(n===1 ? "caixa.filtros_ativos_sing" : "caixa.filtros_ativos_plur", { n })}</span> : null; })()}
          <span style={{ marginLeft:"auto", color:C.dim, fontSize:12, textTransform:"none", fontWeight:400 }}>{tr("caixa.toque_abrir_fechar")}</span>
        </summary>
        <div style={{ marginBottom:12, marginTop:12 }}>
          <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.buscar_obs")}</div>
          <input type="text" value={buscaObs} onChange={e=>setBuscaObs(e.target.value)}
            placeholder={tr("caixa.buscar_obs_ph")} aria-label={tr("caixa.buscar_obs")}
            style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"9px 12px" }}/>
        </div>
        <div style={{ display:"flex", gap:12, flexWrap:"wrap", alignItems:"flex-end" }}>
          <div style={{ minWidth:130 }}>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.receita_despesa")}</div>
            <select value={filtroNatureza} aria-label={tr("caixa.receita_despesa")} onChange={e=>{ setFiltroNatureza(e.target.value); setFiltroTipo("todos"); }}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}>
              <option value="todas">{tr("caixa.ambos")}</option>
              <option value="receita">{tr("caixa.so_receitas")}</option>
              <option value="despesa">{tr("caixa.so_despesas")}</option>
            </select>
          </div>
          <div style={{ minWidth:170 }}>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.tipo_movimento")}</div>
            <select value={filtroTipo} aria-label={tr("caixa.tipo_movimento")} onChange={e=>setFiltroTipo(e.target.value)}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}>
              <option value="todos">{tr("caixa.todos_tipos")}</option>
              {tiposDisponiveis.map(([id,desc])=><option key={id} value={id}>{nomeTipoMovExibicao(tr, desc)}</option>)}
            </select>
          </div>
          <div style={{ minWidth:160 }}>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.temporada_eventos")}</div>
            <select value={filtroTemporada} aria-label={tr("caixa.temporada_eventos")} onChange={e=>setFiltroTemporada(e.target.value)}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}>
              <option value="todas">{tr("comum.todas")}</option>
              {(temporadas||[]).map(temp=><option key={temp.id_temporada} value={temp.id_temporada}>{temp.nome}</option>)}
            </select>
          </div>
          <div>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.de")}</div>
            <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.de")} (${tr("comum.data_dia_mes_ano")})`} value={dataDe} onChange={e=>setDataDe(e.target.value)}
              style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}/>
          </div>
          <div>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>{tr("caixa.ate")}</div>
            <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.ate")} (${tr("comum.data_dia_mes_ano")})`} value={dataAte} onChange={e=>setDataAte(e.target.value)}
              style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"8px 10px" }}/>
          </div>
          {(filtroTemporada!=="todas"||dataDe||dataAte||filtroNatureza!=="todas"||filtroTipo!=="todos"||buscaObs) && (
            <Btn variant="secondary" style={{ fontSize:12, padding:"8px 12px" }}
              onClick={()=>{ setFiltroTemporada("todas"); setDataDe(""); setDataAte(""); setFiltroNatureza("todas"); setFiltroTipo("todos"); setBuscaObs(""); }}>{tr("comum.limpar")}</Btn>
          )}
          <div style={{ flex:1 }}/>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
            <Btn variant="secondary" style={{ fontSize:12, padding:"8px 12px" }} onClick={exportarExcel}>📊 Excel</Btn>
            <Btn variant="secondary" style={{ fontSize:12, padding:"8px 12px" }} onClick={exportarCSV}>📄 CSV</Btn>
            <Btn variant="secondary" style={{ fontSize:12, padding:"8px 12px" }} onClick={exportarPDF}>{tr("comum.imprimir_pdf")}</Btn>
          </div>
        </div>
        </details>
      </Card>

      {/* Extrato cronológico */}
      <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
        <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`, display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
          <span style={{ fontSize:14, fontWeight:700, color:C.cream }}>{tr("caixa.extrato_movimentos")}</span>
          {!readOnly && <Btn style={{fontSize:12,padding:"6px 12px"}} onClick={()=>{setFormManual({natureza:"despesa",valor:"",data_movimento:hojeLocalYMD(),observacao:"",id_tipo_movimento:""});setErroManual("");setModalManual("novo");}}>{tr("caixa.lancamento_manual_btn")}</Btn>}
          <span style={{ fontSize:13, color:C.dim }}>
            {filtrados.length} {tr("caixa.mov_abrev")} ·
            <span style={{ color:C.win }}> +{fm(filtrados.filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0))}</span> ·
            <span style={{ color:C.loss }}> −{fm(filtrados.filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0))}</span>
          </span>
        </div>
        <div style={{ overflowX:"auto" }}>
          <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[tr("comum.data"),tr("comum.descricao"),tr("comum.origem"),tr("comum.valor"), temFiltro?tr("caixa.acum_selecao"):tr("comum.saldo"),tr("comum.obs_curta"),tr("comum.lancado_por"),""].map(h=>(
                <th scope="col" key={h} className={(h===tr("comum.obs_curta")||h===tr("comum.lancado_por"))?"col-ocultar-mobile":undefined} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700, whiteSpace:"nowrap" }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {extrato.map((m,i) => (
                <tr key={m.id_movimento} style={{ background:i%2===0?C.surface:C.bg }}>
                  <td data-label={tr("comum.data")} style={{ padding:"10px 14px", color:C.dim, fontSize:13, whiteSpace:"nowrap" }}>{new Date(m.data_movimento+"T12:00:00").toLocaleDateString(localeAtual(idioma))}{String(m.data_movimento).slice(0,10) > hoje && <span style={{ marginLeft:6, fontSize:12, fontWeight:700, color:C.gold, border:`1px solid ${C.gold}66`, borderRadius:5, padding:"1px 5px", textTransform:"uppercase" }}>{tr("caixa.previsto_tag")}</span>}</td>
                  <td className="td-titulo" style={{ padding:"10px 14px", color:C.cream, fontWeight:700 }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao) || "—"}</td>
                  <td data-label={tr("comum.origem")} style={{ padding:"10px 14px", color:C.dim, fontSize:13 }}>{origemLabel(m)}</td>
                  <td data-label={tr("comum.valor")} style={{ padding:"10px 14px", fontWeight:700, whiteSpace:"nowrap", color: m.natureza==="receita"?C.win:C.loss }}>
                    {m.natureza==="receita"?"+":"−"} {fm(m.valor)}
                  </td>
                  <td data-label={temFiltro?tr("caixa.acum_selecao"):tr("comum.saldo")} style={{ padding:"10px 14px", fontWeight:700, whiteSpace:"nowrap", color: m.saldoAcc>=0?C.cream:C.loss }}>{fm(m.saldoAcc)}</td>
                  <td className="col-ocultar-mobile" style={{ padding:"10px 14px", color:C.dim, fontSize:12, maxWidth:160 }}>{m.observacao || "—"}</td>
                  <td className="col-ocultar-mobile" style={{ padding:"10px 14px", color:C.dim, fontSize:12, whiteSpace:"nowrap" }}>{m.registrado_por || "—"}</td>
                  <td className="td-acoes" style={{ padding:"10px 14px", whiteSpace:"nowrap" }}>{!readOnly && m.origem==="manual" && (<>
                    <Btn variant="secondary" style={{fontSize:12,padding:"3px 8px"}} onClick={()=>{setFormManual({...m,data_movimento:String(m.data_movimento).slice(0,10)});setErroManual("");setModalManual("editar");}}>{tr("comum.editar")}</Btn>{" "}
                    <Btn variant="secondary" style={{fontSize:12,padding:"3px 8px",color:C.loss}} onClick={async()=>{ if(!(await confirmar(tr("caixa.excluir_manual_confirma"), { perigoso:true, textoOk:tr("comum.excluir") })))return; try{ exigirLinhas(await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`, { prefer:"return=representation" }), tr("caixa.nao_excluido")); show(tr("caixa.excluido")); reload(); }catch(e){ show(erroCaixaAmigavel(e, tr),"error"); } }}>{tr("comum.excluir")}</Btn>
                  </>)}</td>
                </tr>
              ))}
              {extrato.length===0 && <tr><td className="td-vazio" colSpan={7} style={{ padding:24, textAlign:"center", color:C.dim }}>{tr("caixa.nenhum_registrado")}</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      {!readOnly && modalManual && (
        <Modal title={modalManual==="novo"?tr("caixa.modal_novo_manual"):tr("caixa.modal_editar_manual")} onClose={()=>setModalManual(null)} bloqueado={salvandoManual}>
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
            {(tiposManual||[]).length === 0 && <div role="alert" style={{fontSize:13,color:C.gold,background:C.gold+"18",border:`1px solid ${C.gold}55`,borderRadius:8,padding:"8px 10px"}}>{tr("caixa.sem_tipo_ativo")}</div>}
            {erroManual && <div role="alert" style={{fontSize:13,color:C.loss,background:C.loss+"18",border:`1px solid ${C.loss}55`,borderRadius:8,padding:"8px 10px"}}>❌ {erroManual}</div>}
            <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
              <Btn variant="secondary" disabled={salvandoManual} onClick={()=>setModalManual(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarManual} disabled={salvandoManual}>{salvandoManual ? tr("comum.salvando") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {temFiltro && (
        <div style={{ fontSize:12, color:C.gold, fontStyle:"italic" }}>
          {tr("caixa.filtro_acum_aviso")}
        </div>
      )}
      <div style={{ fontSize:12, color:C.dim, fontStyle:"italic" }}>
        {tr("caixa.dica_origens")}
      </div>
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// MÓDULO FINANCEIRO — Eventos (arrecadações)
// ══════════════════════════════════════════════════════════════
// ── Relatório Financeiro do time (para o admin) ──

// v1.101 (T-3): grafico mes a mes com valor no toque/clique/foco
// (antes so title/hover, invisivel no celular) + tabela visivel
// recolhivel "ver valores" com os mesmos dados da sr-only da v1.99.
// Fechada, a tabela segue sr-only (leitor de tela); aberta ou na
// impressao, aparece de verdade.
export function GraficoMensal({ porMes, maxMes, fm, fmtMesAno, tr }) {
  const [sel, setSel] = useState(null);
  const [verValores, setVerValores] = useState(false);
  const selecionado = (porMes || []).find(([ma]) => ma === sel);
  return (<>
    <style>{`@media print{.grafico-valores{position:static !important;width:auto !important;height:auto !important;overflow:visible !important;clip:auto !important;white-space:normal !important;}}`}</style>
    <div style={{ display:"flex", alignItems:"flex-end", gap:12, height:180, overflowX:"auto", paddingBottom:8 }}>
      {porMes.map(([ma,v]) => (
        <button key={ma} type="button"
          aria-label={`${fmtMesAno(ma)}: ${tr("relfin.receita_tooltip", { valor: fm(v.rec) })}, ${tr("relfin.despesa_tooltip", { valor: fm(v.desp) })}`}
          aria-pressed={sel === ma}
          onClick={() => setSel(ma)} onFocus={() => setSel(ma)}
          style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4, minWidth:48, minHeight:44, background: sel === ma ? C.surf2 : "none", border:`1px solid ${sel === ma ? C.gold : "transparent"}`, borderRadius:8, cursor:"pointer", fontFamily:"inherit", padding:"4px 2px" }}>
          <span style={{ display:"flex", alignItems:"flex-end", gap:3, height:140 }}>
            <span className="grafico-barra" title={tr("relfin.receita_tooltip", { valor: fm(v.rec) })} style={{ width:14, height:`${Math.max(2,(v.rec/maxMes)*140)}px`, background:C.win, borderRadius:"3px 3px 0 0" }}/>
            <span className="grafico-barra" title={tr("relfin.despesa_tooltip", { valor: fm(v.desp) })} style={{ width:14, height:`${Math.max(2,(v.desp/maxMes)*140)}px`, background:C.loss, borderRadius:"3px 3px 0 0" }}/>
          </span>
          <span style={{ fontSize:12, color:C.dim }} className="txt-dim">{fmtMesAno(ma)}</span>
        </button>
      ))}
    </div>
    {selecionado && (
      <div role="status" style={{ fontSize:13, color:C.cream, marginTop:6 }} className="txt-claro">
        <strong>{fmtMesAno(selecionado[0])}</strong>{" · "}
        <span style={{ color:C.win, fontWeight:700 }}>{tr("relfin.receita_tooltip", { valor: fm(selecionado[1].rec) })}</span>{" · "}
        <span style={{ color:C.loss, fontWeight:700 }}>{tr("relfin.despesa_tooltip", { valor: fm(selecionado[1].desp) })}</span>
      </div>
    )}
    <button type="button" className="no-print" aria-expanded={verValores} onClick={() => setVerValores(v => !v)}
      style={{ marginTop:10, background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontFamily:"inherit", fontWeight:700, fontSize:13, padding:"8px 14px", minHeight:44, cursor:"pointer" }}>
      {tr(verValores ? "relfin.ocultar_valores" : "relfin.ver_valores")}
    </button>
    <table className={verValores ? "grafico-valores" : "sr-only grafico-valores"}
      style={verValores
        ? { width:"100%", borderCollapse:"collapse", fontSize:13, marginTop:12, color:C.cream }
        : { position:"absolute", width:1, height:1, overflow:"hidden", clip:"rect(0 0 0 0)", whiteSpace:"nowrap" }}>
      <caption>{tr("relfin.mes_a_mes")}</caption>
      <thead><tr><th scope="col" style={{ textAlign:"left", padding:"6px 8px" }}>{tr("relfin.grafico_mes")}</th><th scope="col" style={{ textAlign:"right", padding:"6px 8px" }}>{tr("comum.receitas")}</th><th scope="col" style={{ textAlign:"right", padding:"6px 8px" }}>{tr("comum.despesas")}</th></tr></thead>
      <tbody>{porMes.map(([ma,v]) => (
        <tr key={ma}><th scope="row" style={{ textAlign:"left", padding:"6px 8px" }}>{fmtMesAno(ma)}</th><td style={{ textAlign:"right", padding:"6px 8px" }}>{fm(v.rec)}</td><td style={{ textAlign:"right", padding:"6px 8px" }}>{fm(v.desp)}</td></tr>
      ))}</tbody>
    </table>
  </>);
}

export function RelatorioFinanceiro({ idTime, show }) {
  const { t: tr, idioma } = useIdioma();
  const fm = (v) => fmtMoeda(v, idioma);
  const hoje = new Date();
  const { data: timeData } = useQuery(() => idTime ? timeAdmin(idTime) : Promise.resolve([]), [idTime]);
  const { data: temporadas } = useQuery(() => idTime ? temporadasAdmin(idTime) : Promise.resolve([]), [idTime]);
  const { data: movimentos, loading, error: erroMovs, reload: reloadMovs } = useQuery(
    () => idTime ? api.getAll(`movimento_caixa?id_time=eq.${idTime}&select=id_movimento,id_time,id_tipo_movimento,natureza,valor,data_movimento,observacao,origem,id_partida,id_evento,id_mensalidade,criado_em,registrado_por,id_evento_vendedor,id_encontro,tipo_movimento(descricao),evento(nome),partida(data,adversario(nome)),encontro(data)&order=data_movimento.asc,id_movimento.asc`) : Promise.resolve([]),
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

  // totais + abertura/fechamento do período (v1.61 fase 3)
  const receitas = movsFiltrados.filter(m => m.natureza === "receita");
  const despesas = movsFiltrados.filter(m => m.natureza === "despesa");
  const tempBounds = modoPeriodo === "temporada" && tempSel
    ? (temporadas||[]).find(x => String(x.id_temporada) === String(tempSel)) : null;
  const bounds = modoPeriodo === "intervalo" ? { de: dataIni || null, ate: dataFim || null }
    : tempBounds ? { de: tempBounds.data_inicio?.slice(0,10) || null, ate: tempBounds.data_fim?.slice(0,10) || null }
    : { de: null, ate: null };
  const resumoPer = resumoPeriodo(movs, saldoInicial, bounds);
  const totalRec = resumoPer.entradas;
  const totalDesp = resumoPer.saidas;
  const saldoPeriodo = resumoPer.saldoPeriodo;
  const hojeRel = hojeLocalYMD();
  const futurosPeriodo = movsFiltrados.filter(m => String(m.data_movimento||"").slice(0,10) > hojeRel);
  const previstoPeriodo = Math.round(futurosPeriodo.reduce((acc,m) => acc + (m.natureza==="receita" ? Number(m.valor||0) : -Number(m.valor||0)), 0)*100)/100;
  const saldoAtualHoje = resumoCaixa(movs, saldoInicial, hojeRel).saldoAtual;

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
    let acc = resumoPer.abertura;
    const linhas = movsFiltrados.map(m => {
      acc += m.natureza==="receita" ? Number(m.valor||0) : -Number(m.valor||0);
      return {
        [tr("comum.data")]: m.data_movimento ? new Date(String(m.data_movimento).slice(0,10)+"T12:00:00").toLocaleDateString(localeAtual(idioma)) : "",
        [tr("relfin.csv_natureza")]: tr(m.natureza==="receita" ? "comum.receita" : "comum.despesa"),
        [tr("relfin.csv_categoria")]: nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao) || "",
        [tr("comum.valor")]: fmtNumeroExport(m.valor, idioma),
        [tr("comum.saldo")]: fmtNumeroExport(Math.round(acc*100)/100, idioma),
        [tr("comum.origem")]: m.evento?.nome || (m.partida ? tr("relfin.csv_partida", { nome: m.partida?.adversario?.nome||"" }) : ""),
        [tr("comum.observacao")]: m.observacao || "",
      };
    });
    const linhaResumo = (rotulo, saldo) => ({ [tr("comum.data")]:"", [tr("relfin.csv_natureza")]:"", [tr("relfin.csv_categoria")]:rotulo, [tr("comum.valor")]:"", [tr("comum.saldo")]:fmtNumeroExport(saldo, idioma), [tr("comum.origem")]:"", [tr("comum.observacao")]:"" });
    const todas = [linhaResumo(tr("relfin.saldo_abertura"), resumoPer.abertura), ...linhas, linhaResumo(tr("relfin.saldo_fechamento"), resumoPer.fechamento)];
    const cols = Object.keys(linhas[0]);
    const csv = montarCsv(cols, todas.map(l => cols.map(c => l[c])));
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
          /* v1.127 (M6): display:none no resto (visibility gerava
             paginas em branco) e cores escuras legiveis no papel
             (win/loss/gold da tela tem ~2:1 sobre branco). */
          body *:not(:has(.relatorio-print)):not(.relatorio-print):not(.relatorio-print *) { display: none !important; }
          .relatorio-print { position: static; width: 100%; padding: 20px; background: #fff !important; color: #000 !important; }
          .no-print { display: none !important; }
          .relatorio-print .card-rel { border: 1px solid #ccc !important; background: #fff !important; color: #000 !important; page-break-inside: avoid; }
          .relatorio-print .txt-claro { color: #000 !important; }
          .relatorio-print .txt-dim { color: #444 !important; }
          .relatorio-print *:not(.grafico-barra) { color: #1a1a1a !important; background: transparent !important; border-color: #ccc !important; }
          .relatorio-print .txt-dim { color: #444 !important; }
          /* v1.129 (Md6): a cor da barra E o dado -- nao apagar. */
          .relatorio-print .grafico-barra { -webkit-print-color-adjust: exact; print-color-adjust: exact; border: 1px solid #555 !important; }
          .relatorio-print table { page-break-inside: auto; }
          .relatorio-print thead { display: table-header-group; }
          .relatorio-print tr { page-break-inside: avoid; }
        }
        @page { margin: 12mm; }
        /* Md6: sem :has() (navegador antigo) a regra de esconder o
           resto cai; o relatorio ao menos sai estatico e legivel. */
        @supports not selector(:has(div)) {
          @media print {
            .relatorio-print { position: static; width: 100%; background: #fff !important; color: #000 !important; }
            .relatorio-print .no-print { display: none !important; }
          }
        }
      `}</style>

      {/* cabeçalho + ações */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:12, marginBottom:18 }}>
        <div>
          <h2 style={{ fontSize:20, fontWeight:800, color:C.cream, margin:0 }} className="txt-claro">{tr("relfin.titulo")}</h2>
          <div style={{ fontSize:13, color:C.dim }} className="txt-dim">{nomeTime} · {labelPeriodo}</div>
        </div>
        <div style={{ display:"flex", gap:8 }} className="no-print">
          <Btn variant="secondary" onClick={exportarCSV}>⬇ CSV</Btn>
          <Btn onClick={exportarPDF}>{tr("comum.imprimir_pdf")}</Btn>
        </div>
      </div>

      {/* filtro de período */}
      <Card style={{ padding:16, marginBottom:16 }} className="no-print">
        <div className="no-print" style={{ display:"flex", gap:10, flexWrap:"wrap", alignItems:"center" }}>
          <select value={modoPeriodo} aria-label={tr("relfin.periodo_aria")} onChange={e=>setModoPeriodo(e.target.value)}
            style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px", cursor:"pointer" }}>
            <option value="tudo">{tr("relfin.todo_historico")}</option>
            <option value="temporada">{tr("relfin.por_temporada")}</option>
            <option value="intervalo">{tr("relfin.intervalo_datas")}</option>
          </select>
          {modoPeriodo === "temporada" && (
            <select value={tempSel} aria-label={tr("relfin.selecione_temporada")} onChange={e=>setTempSel(e.target.value)}
              style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px", cursor:"pointer" }}>
              <option value="">{tr("relfin.selecione_temporada")}</option>
              {(temporadas||[]).map(temp => <option key={temp.id_temporada} value={temp.id_temporada}>{temp.nome}</option>)}
            </select>
          )}
          {modoPeriodo === "intervalo" && (
            <>
              <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.de")} (${tr("comum.data_dia_mes_ano")})`} value={dataIni} onChange={e=>setDataIni(e.target.value)}
                style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px" }}/>
              <span style={{ color:C.dim }}>{tr("relfin.ate")}</span>
              <input type="date" lang={localeAtual(idioma)} title={tr("comum.mostrar_seletor_datas")} aria-label={`${tr("caixa.ate")} (${tr("comum.data_dia_mes_ano")})`} value={dataFim} onChange={e=>setDataFim(e.target.value)}
                style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"9px 12px" }}/>
            </>
          )}
        </div>
      </Card>

      {/* 1) RESUMO */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))", gap:12, marginBottom:16 }}>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:13, color:C.dim }} className="txt-dim">{tr("relfin.saldo_abertura")}</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.cream }} className="txt-claro">{fm(resumoPer.abertura)}</div>
        </Card>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:13, color:C.dim }} className="txt-dim">{tr("relfin.entradas")}</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.win }}>{fm(totalRec)}</div>
        </Card>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:13, color:C.dim }} className="txt-dim">{tr("relfin.saidas")}</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.loss }}>{fm(totalDesp)}</div>
        </Card>
        <Card style={{ padding:18 }} className="card-rel">
          <div style={{ fontSize:13, color:C.dim }} className="txt-dim">{tr("relfin.saldo_fechamento")}</div>
          <div style={{ fontSize:22, fontWeight:800, color: resumoPer.fechamento>=0?C.win:C.loss }}>{fm(resumoPer.fechamento)}</div>
          <div style={{ fontSize:12, color:C.dim }} className="txt-dim">{tr("relfin.saldo_periodo")}: {fm(saldoPeriodo)}</div>
        </Card>
      </div>
      {futurosPeriodo.length > 0 && (
        <div style={{ fontSize:13, color:C.gold, background:C.gold+"14", border:`1px solid ${C.gold}44`, borderRadius:8, padding:"8px 12px", marginBottom:16 }}>
          {tr("relfin.futuro_aviso", { valor: fm(previstoPeriodo), atual: fm(saldoAtualHoje) })}
        </div>
      )}

      {/* 2) MENSAL com gráfico */}
      <Card style={{ padding:20, marginBottom:16 }} className="card-rel">
        <div style={{ fontSize:14, fontWeight:700, color:C.cream, marginBottom:16 }} className="txt-claro">{tr("relfin.mes_a_mes")}</div>
        {porMes.length === 0 ? <div style={{ color:C.dim, fontSize:13 }}>{tr("relfin.sem_lancamentos")}</div> : (
          <GraficoMensal porMes={porMes} maxMes={maxMes} fm={fm} fmtMesAno={fmtMesAno} tr={tr} />
        )}
        <div style={{ display:"flex", gap:16, marginTop:10, fontSize:12, color:C.dim }} className="txt-dim">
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

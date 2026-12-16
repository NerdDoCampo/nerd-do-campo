import React, { useState, useMemo } from "react";
import { useIdioma, localeAtual } from "../i18n";
import { eventoVencido } from "../regras";
import { C, emailUsuarioLogado, api, hojeLocalYMD, temporadaPadrao, linkLocalValido, normalizarLink, f, Card, EstadoVazio, Btn, Input, Select, Spinner, Modal, useConfirm, MenuAcoes, useQuery, ErroLeitura, _semAcento, nomeTipoMovExibicao, nomeMes, resultado, fmtMoeda, fmtNumeroExport, obterTipoMovimentoSistema, sincronizarMovimentoUnico } from "./compartilhado";
import { CompartilharPresenca, LinkConfirmacao } from "./jogos";

export function GestaoVendedores({ evento, idTime, show, readOnly, onClose }) {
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
    if (eventoEncerrado) { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
    if (eventoEncerrado) { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
    const partes = [tr("eventos.obs_cartoes", { n: Number(v.vendidos||0) })];
    if (c.complemento > 0) partes.push(tr("eventos.obs_complemento", { valor: fm(c.complemento) }));
    let obs = tr("eventos.obs_venda", { evento: evento.nome, nome: nomeVend(v), partes: partes.join(" ") });
    if (c.faltante > 0) obs += tr("eventos.obs_faltaram", { valor: fm(c.faltante) });
    return obs;
  }
  async function lancarReceitaVendedor(v) {
    const c = calc(v);
    // acha (ou cria) o lançamento de receita vinculado a este vendedor
    // tipo do sistema pelo código interno (cria se não existir no time)
    const idTipo = await obterTipoMovimentoSistema(idTime, "venda_cartoes", "Venda de cartões");
    const body = {
      id_time: idTime, id_tipo_movimento: idTipo, natureza: "receita",
      valor: c.entregue,
      data_movimento: evento.data_evento || hojeLocalYMD(),
      observacao: montarObservacaoVenda(v),
      origem: "venda_evento", id_evento: evento.id_evento, id_evento_vendedor: v.id_evento_vendedor,
      registrado_por: emailUsuarioLogado(),
    };
    await sincronizarMovimentoUnico("id_evento_vendedor", v.id_evento_vendedor, body);
  }
  async function removerReceitaVendedor(v) {
    await api.delete(`movimento_caixa?id_evento_vendedor=eq.${v.id_evento_vendedor}`, { permitirZero:true });
  }

  async function acertar(v) {
    if (eventoEncerrado) { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
    if (eventoEncerrado) { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
    if (eventoEncerrado) { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
export function RelatorioVendas({ evento, idTime, onClose }) {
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


export function CrudEventos({ idTime, show, readOnly }) {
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
      if (modal==="editar") {
        await api.patch(`evento?id_evento=eq.${form.id_evento}`, body);
        // v1.67: mudar valor unitário/data/nome de evento aberto muda o
        // "entregue" de quem já acertou — resincroniza o caixa de cada
        // vendedor acertado, senão evento e caixa dessincronizam em silêncio.
        if (controlaVenda) {
          try {
            const acertados = await api.getAll(`evento_vendedor?id_evento=eq.${form.id_evento}&status=eq.acertado&select=*&order=id_evento_vendedor.asc`) || [];
            for (const v of acertados) {
              let nome = v.nome_convidado || tr("eventos.atleta");
              if (!v.nome_convidado && v.id_jogador) {
                try { const j = await api.get(`jogador?id_jogador=eq.${v.id_jogador}&select=nome,apelido&limit=1`); nome = j?.[0]?.apelido || j?.[0]?.nome || tr("eventos.atleta"); } catch (e) { /* nome é só observação */ }
              }
              const entregue = Number(v.vendidos||0)*body.valor_unitario + Number(v.complemento||0);
              const metaValor = Number(v.meta_unidades||0)*body.valor_unitario;
              const faltante = metaValor>0 ? Math.max(0, metaValor-entregue) : 0;
              const partes = [tr("eventos.obs_cartoes", { n: Number(v.vendidos||0) })];
              if (Number(v.complemento||0) > 0) partes.push(tr("eventos.obs_complemento", { valor: fm(v.complemento) }));
              let obs = tr("eventos.obs_venda", { evento: body.nome, nome, partes: partes.join(" ") });
              if (faltante > 0) obs += tr("eventos.obs_faltaram", { valor: fm(faltante) });
              const idTipo = await obterTipoMovimentoSistema(idTime, "venda_cartoes", "Venda de cartões");
              await sincronizarMovimentoUnico("id_evento_vendedor", v.id_evento_vendedor, {
                id_time:idTime, id_tipo_movimento:idTipo, natureza:"receita", valor:entregue,
                data_movimento: body.data_evento || hojeLocalYMD(), observacao:obs,
                origem:"venda_evento", id_evento:form.id_evento, id_evento_vendedor:v.id_evento_vendedor,
                registrado_por: emailUsuarioLogado() });
            }
          } catch(e) {
            show(tr("eventos.erro_resincronizar"), "error");
            setModal(null); reload(); return;
          }
        }
      }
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
          let nome = v.nome_convidado || tr("eventos.atleta");
          if (!v.nome_convidado && v.id_jogador) {
            try { const j = await api.get(`jogador?id_jogador=eq.${v.id_jogador}&select=nome,apelido&limit=1`); nome = j?.[0]?.apelido || j?.[0]?.nome || tr("eventos.atleta"); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
          }
          const partes = [tr("eventos.obs_cartoes", { n: Number(v.vendidos||0) })];
          if (Number(v.complemento||0) > 0) partes.push(tr("eventos.obs_complemento", { valor: fm(v.complemento) }));
          let obs = tr("eventos.obs_venda", { evento: ev.nome, nome, partes: partes.join(" ") });
          if (faltante > 0) obs += tr("eventos.obs_faltaram", { valor: fm(faltante) });
          const idTipo = await obterTipoMovimentoSistema(idTime, "venda_cartoes", "Venda de cartões");
          const body = { id_time:idTime, id_tipo_movimento:idTipo, natureza:"receita", valor:entregue,
            data_movimento: ev.data_evento || hojeLocalYMD(), observacao:obs,
            origem:"venda_evento", id_evento:ev.id_evento, id_evento_vendedor:v.id_evento_vendedor, registrado_por: emailUsuarioLogado() };
          // lança no caixa PRIMEIRO; só marca acertado se o lançamento deu certo
          await sincronizarMovimentoUnico("id_evento_vendedor", v.id_evento_vendedor, body);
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
      await api.patch(`evento?id_evento=eq.${ev.id_evento}`, { status:"aberto", resultado_final:null, meta_atingida:null, reaberto_em:new Date().toISOString(), reaberto_por:emailUsuarioLogado() });
      show(tr("eventos.reaberto_ok")); reload();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  async function excluir(ev) {
    if (ev.status==="encerrado") { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
    if (detalhe?.status==="encerrado") { show(tr("eventos.encerrado_reabra_antes"), "error"); return; }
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
          const vencido = eventoVencido(ev, hojeLocalYMD());
          const badge = encerrado ? { txt:tr("eventos.badge_encerrado"), bg:C.surf2, cor:C.dim, bd:C.border }
                       : vencido   ? { txt:tr("eventos.badge_vencido"), bg:C.loss+"22", cor:"#ff8a87", bd:C.loss }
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
                  {ev.reaberto_em && <> · {tr("eventos.reaberto_em", { data: new Date(ev.reaberto_em).toLocaleDateString(localeAtual(idioma)), quem: ev.reaberto_por || "—" })}</>}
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
                        (!encerrado && !movs.length && !(movsEvento||[]).some(m=>m.id_evento===ev.id_evento)) && { label:tr("eventos.excluir_evento_menu"), perigoso:true, onClick:()=>excluir(ev) },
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



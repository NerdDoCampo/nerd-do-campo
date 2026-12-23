// v1.123 (auditoria v1.121 telas M-T2): refreshing visivel.
// A v1.120 manteve o dado presente no reload (sem desmontar a tela),
// mas quase nenhuma tela lia `refreshing`: lista velha clicavel e
// identica ate a resposta chegar, sem marca de "atualizando".
// Padrao unico em 3 pecas:
//  1. registro global: cada useQuery (Admin/Super/App) registra o
//     proprio refreshing aqui; a casca mostra a barrinha+pill.
//  2. propsAtualizando(refreshing): aria-busy + opacidade leve no
//     conteiner da lista (helper p/ adocao mecanica nos CRUDs).
//  3. SinalAtualizando: pill inline "Atualizando..." p/ cabecalho
//     de lista, role=status p/ leitor de tela.
import React, { useState, useEffect } from "react";

const _ativos = new Set();
const _ouvintes = new Set();
function _avisar() { _ouvintes.forEach((fn) => { try { fn(_ativos.size); } catch (e) { /* ouvinte quebrado nao derruba leitura */ } }); }

// Registra uma leitura em refreshing; devolve a baixa. Token unico
// por useQuery (identidade, nao contador: baixa dupla nao zera outro).
export function registrarAtualizando(token, ativo) {
  const antes = _ativos.size;
  if (ativo) _ativos.add(token); else _ativos.delete(token);
  if (_ativos.size !== antes) _avisar();
}
export function totalAtualizando() { return _ativos.size; }

// Hook p/ dentro do useQuery: sincroniza o refreshing da consulta.
export function useRegistrarAtualizando(refreshing) {
  const [token] = useState(() => ({}));
  useEffect(() => {
    registrarAtualizando(token, !!refreshing);
    return () => registrarAtualizando(token, false);
  }, [token, refreshing]);
}

// Props do conteiner da lista enquanto o dado velho esta na tela.
// Nao bloqueia clique de proposito (busca/filtro seguem usaveis);
// o sinal e visual + aria-busy, e a barrinha global reforca.
export function propsAtualizando(refreshing, style = {}) {
  return {
    "aria-busy": refreshing || undefined,
    "data-atualizando": refreshing || undefined,
    style: { ...style, opacity: refreshing ? 0.65 : style.opacity, transition: "opacity 0.2s" },
  };
}

export function SinalAtualizando({ ativo, rotulo, cor = "#E8A020", fundo = "#0B3D2E" }) {
  if (!ativo) return null;
  return (
    <span role="status" data-sinal-atualizando="true"
      style={{ display: "inline-flex", alignItems: "center", gap: 6, background: fundo,
        border: `1px solid ${cor}88`, color: cor, borderRadius: 999, padding: "3px 10px",
        fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>
      <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%",
        border: `2px solid ${cor}55`, borderTop: `2px solid ${cor}`,
        animation: "ndc-girar 0.8s linear infinite", display: "inline-block" }} />
      <style>{`@keyframes ndc-girar{to{transform:rotate(360deg)}}`}</style>
      {rotulo}
    </span>
  );
}

// Barrinha global da casca (Admin/Super/App): aparece so se o
// refreshing passar de 250ms (reload rapido nao pisca na tela).
export function IndicadorAtualizando({ rotulo, cor = "#E8A020", fundo = "#0B3D2E" }) {
  const [total, setTotal] = useState(totalAtualizando());
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const ouvinte = (n) => setTotal(n);
    _ouvintes.add(ouvinte);
    setTotal(totalAtualizando());
    return () => { _ouvintes.delete(ouvinte); };
  }, []);
  useEffect(() => {
    if (!total) { setVisivel(false); return undefined; }
    const id = setTimeout(() => setVisivel(true), 250);
    return () => clearTimeout(id);
  }, [total]);
  if (!visivel) return null;
  return (
    <div role="status" data-indicador-atualizando="true"
      style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 10001, pointerEvents: "none" }}>
      <div aria-hidden="true" style={{ height: 3, background: `${cor}33`, overflow: "hidden" }}>
        <div style={{ height: "100%", width: "40%", background: cor, animation: "ndc-barrinha 1.1s ease-in-out infinite" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>
        <SinalAtualizando ativo rotulo={rotulo} cor={cor} fundo={fundo} />
      </div>
      <style>{`@keyframes ndc-barrinha{0%{transform:translateX(-100%)}100%{transform:translateX(350%)}}`}</style>
    </div>
  );
}

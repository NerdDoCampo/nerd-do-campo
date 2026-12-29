import { useEffect, useRef } from "react";

// ── Acessibilidade de modal (v1.69) ─────────────────────────────
// Um hook só para todos os modais (Admin, Super, cadastro público,
// importação): foco inicial dentro do diálogo, armadilha de Tab /
// Shift+Tab, Escape fecha (quando fechar é seguro — quem chama passa
// onClose nulo para bloquear) e devolução do foco a quem abriu.
// Pilha compartilhada: com modal dentro de modal, só o de cima
// responde ao teclado.

// v1.129 (Md5): summary/contenteditable/midia/iframe tambem sao
// focaveis -- fora do seletor, Tab escapava da armadilha.
const SELETOR_FOCAVEL =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), textarea:not([disabled]), summary, ' +
  '[contenteditable]:not([contenteditable="false"]), ' +
  'audio[controls], video[controls], iframe, ' +
  '[tabindex]:not([tabindex="-1"])';

export function elementosFocaveis(container) {
  if (!container || typeof container.querySelectorAll !== "function") return [];
  return Array.from(container.querySelectorAll(SELETOR_FOCAVEL)).filter(
    (el) => el.getClientRects && el.getClientRects().length > 0
  );
}

// Para onde o Tab deve ir quando ele sairia do diálogo.
// indiceAtual: posição do foco entre os focáveis (-1 = container/fora).
// Retorna o índice de destino, ou null para deixar o navegador seguir
// o fluxo natural (foco no meio da lista).
export function destinoTab(total, indiceAtual, shift) {
  if (total <= 0) return null;
  if (indiceAtual < 0) return shift ? total - 1 : 0;
  if (shift && indiceAtual === 0) return total - 1;
  if (!shift && indiceAtual === total - 1) return 0;
  return null;
}


// v1.130 (M1): inertiza todo irmao de cada ancestral do dialogo
// (header/main/menu fora do modal saem da arvore de acessibilidade
// e do Tab). Devolve [elemento, inertAnterior] p/ restaurar exato
// -- modal dentro de modal: o de dentro registra antes=true e nao
// reabre o fundo ao fechar.
export function inertizarFundo(dialogo) {
  const inertes = [];
  const vistos = new Set();
  let no = dialogo;
  while (no && no.parentElement) {
    [...no.parentElement.children].forEach((el) => {
      if (el === no || vistos.has(el) ||
          el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
      vistos.add(el);
      inertes.push([el, el.inert]);
      try { el.inert = true; } catch (e) { /* navegador antigo */ }
    });
    if (no.parentElement === document.body) break;
    no = no.parentElement;
  }
  return inertes;
}

export function restaurarFundo(inertes) {
  (inertes || []).forEach(([el, antes]) => {
    try { el.inert = !!antes; } catch (e) { /* idem */ }
  });
}

const _pilha = [];

export function useModalAcessivel(ref, onClose, ativo = true) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    if (!ativo) return undefined;
    const meuId = {};
    _pilha.push(meuId);
    const anterior = typeof document !== "undefined" ? document.activeElement : null;
    const overflowOriginal = document.body.style.overflow;
    // v1.130 (auditoria v1.129 telas M1): fundo inerte de verdade.
    // A v1.129 marcava so os irmaos do ancestral de topo -- sem
    // portal, o topo e o #root e o fundo real seguia navegavel pelo
    // cursor virtual do leitor de tela. Agora inertiza os irmaos em
    // CADA nivel, do dialogo ate o body.
    const inertes = inertizarFundo(ref.current);
    document.body.style.overflow = "hidden"; // trava o scroll do fundo (iOS)
    try { ref.current?.focus({ preventScroll: true }); }
    catch (e) { ref.current?.focus?.(); }

    const onKey = (e) => {
      if (_pilha[_pilha.length - 1] !== meuId) return; // só o modal de cima
      if (e.key === "Escape") {
        if (onCloseRef.current) { e.preventDefault(); onCloseRef.current(); }
        return;
      }
      if (e.key !== "Tab") return;
      const focaveis = elementosFocaveis(ref.current);
      if (focaveis.length === 0) {
        e.preventDefault();
        try { ref.current?.focus({ preventScroll: true }); } catch (err) { /* sem foco possível */ }
        return;
      }
      const destino = destinoTab(focaveis.length, focaveis.indexOf(document.activeElement), e.shiftKey);
      if (destino !== null) {
        e.preventDefault();
        focaveis[destino].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      const i = _pilha.indexOf(meuId);
      if (i >= 0) _pilha.splice(i, 1);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflowOriginal;
      restaurarFundo(inertes);
      // Devolve o foco a quem abriu (se ele ainda existir na página).
      if (anterior && anterior !== document.body && document.contains(anterior)) {
        try { anterior.focus({ preventScroll: true }); }
        catch (e) { anterior.focus?.(); }
      }
    };
  }, [ativo, ref]);
}

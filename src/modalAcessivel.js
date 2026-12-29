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
    // v1.129 (Md5): fundo inerte -- cursor virtual do leitor de tela
    // nao sai do dialogo. Marca os irmaos do ancestral de topo do
    // modal e restaura o estado anterior ao fechar.
    let topo = ref.current;
    while (topo && topo.parentElement && topo.parentElement !== document.body)
      topo = topo.parentElement;
    const inertes = [];
    if (topo && topo.parentElement === document.body) {
      [...document.body.children].forEach((el) => {
        if (el === topo || el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
        inertes.push([el, el.inert]);
        try { el.inert = true; } catch (e) { /* navegador antigo */ }
      });
    }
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
      inertes.forEach(([el, antes]) => {
        try { el.inert = !!antes; } catch (e) { /* idem */ }
      });
      // Devolve o foco a quem abriu (se ele ainda existir na página).
      if (anterior && anterior !== document.body && document.contains(anterior)) {
        try { anterior.focus({ preventScroll: true }); }
        catch (e) { anterior.focus?.(); }
      }
    };
  }, [ativo, ref]);
}

// v1.97 (C2): espera por CONDIÇÃO nos testes, nunca por contagem fixa de
// microtasks. O flush(n) antigo (n × act vazio) acabava antes do render
// sob CPU disputada/instrumentação de cobertura: 36 falhas numa rodada,
// verde na seguinte (auditoria v1.95). Aqui cada volta é uma macrotask
// dentro de act(): promessas, import() preguiçoso e timers curtos têm
// chance real de concluir, e a espera só termina quando a condição vale
// (ou o teto estoura com erro nomeado, em vez de assert confuso depois).
import { act } from "react";

// Com timers falsos do Jest (testes de revoke/toast), setTimeout real
// nunca dispara: avança o relógio falso em vez de esperar de verdade.
const dormir = async (ms) => {
  if (typeof jest !== "undefined" && setTimeout.clock) {
    jest.advanceTimersByTime(ms);
    return;
  }
  await new Promise((r) => setTimeout(r, ms));
};

// Espera até condicao() devolver valor truthy (devolve esse valor).
// condicao pode lançar enquanto o elemento não existe: continua tentando.
export async function esperarAte(condicao, opcoes = {}) {
  const { timeout = 8000, intervalo = 10, descricao = "condição do teste" } = opcoes;
  const inicio = Date.now();
  let ultimoErro = null;
  for (;;) {
    try {
      const valor = condicao();
      if (valor) return valor;
      ultimoErro = null;
    } catch (e) {
      ultimoErro = e;
    }
    if (Date.now() - inicio >= timeout) {
      const detalhe = ultimoErro ? ` Último erro: ${ultimoErro.message}` : "";
      throw new Error(`esperarAte: ${descricao} não aconteceu em ${timeout}ms.${detalhe}`);
    }
    await act(async () => { await dormir(intervalo); });
  }
}

// Espera a tela assentar: innerHTML igual por `estaveis` voltas seguidas
// (cada volta é macrotask em act, então render pendente aparece e zera a
// contagem). Substitui o flush(n) de microtasks nas montagens/cliques.
// Não espera timer longo de propósito (debounce/revoke): para esses, o
// teste espera a condição observável com esperarAte.
export async function assentar(raiz, opcoes = {}) {
  const alvo = raiz || document.body;
  const { timeout = 8000, intervalo = 5, estaveis = 2 } = opcoes;
  const inicio = Date.now();
  let anterior = null;
  let iguais = 0;
  for (;;) {
    const atual = alvo.innerHTML;
    if (atual === anterior) {
      iguais += 1;
      if (iguais >= estaveis) return;
    } else {
      anterior = atual;
      iguais = 0;
    }
    if (Date.now() - inicio >= timeout) {
      throw new Error(`assentar: tela não estabilizou em ${timeout}ms (DOM mudando sem parar?).`);
    }
    await act(async () => { await dormir(intervalo); });
  }
}

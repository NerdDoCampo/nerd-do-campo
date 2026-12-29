// v1.89 recusas das Edge Functions (comportamento, sem rede/banco):
// sem secret -> 401, nao-super -> 403, demo -> 403, senha curta -> 400,
// CORS so para origem oficial/dev.
import { handler as notificar, segredoConfere, chaveIdempotenciaAviso, nomeSeguro } from "./notificar-solicitacao/index.ts";
import { handler as manualSuper, corsHeaders } from "./manual-super/index.ts";
import { validarEntradasAutocadastro, ipCliente } from "./criar-time-self/index.ts";
import { handler as criarUsuario } from "./criar-usuario-time/index.ts";
import { handler as contatoEmail, hashMensagem, type EmailContato } from "./contato-email/index.ts";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}
const req = (url: string, init: RequestInit = {}) => new Request(url, init);

Deno.test("notificar sem secret configurado falha fechado (401)", async () => {
  Deno.env.delete("NOTIFICACAO_SECRET");
  const r = await notificar(req("http://x/notificar", { method: "POST", body: "{}" }));
  assert(r.status === 401, `esperava 401, veio ${r.status}`);
});

Deno.test("notificar com secret errado recusa (401) e comparacao e exata", async () => {
  Deno.env.set("NOTIFICACAO_SECRET", "segredo-certo");
  const r = await notificar(req("http://x/notificar", {
    method: "POST",
    headers: { "x-notificacao-secret": "segredo-errado" },
    body: "{}",
  }));
  assert(r.status === 401, `esperava 401, veio ${r.status}`);
  assert(segredoConfere("abc", "abc"), "igual confere");
  assert(!segredoConfere("abc", "abd"), "diferente nao confere");
  assert(!segredoConfere("", ""), "vazio nunca confere (fail-closed)");
  // v1.116 (B4): prefixo igual com tamanho diferente nao confere
  assert(!segredoConfere("segredo-certo", "segredo"), "prefixo maior nao confere");
  assert(!segredoConfere("segredo", "segredo-certo"), "prefixo menor nao confere");
  assert(!segredoConfere("abc", ""), "segredo vazio nunca confere");
  // v1.116 (B4): chave de dedupe estavel por id+tipo, distinta entre tipos
  assert(chaveIdempotenciaAviso(42, false) === chaveIdempotenciaAviso(42, false), "replay mesma chave");
  assert(chaveIdempotenciaAviso(42, false) !== chaveIdempotenciaAviso(42, true), "tipo muda a chave");
  assert(chaveIdempotenciaAviso(42, false) !== chaveIdempotenciaAviso(43, false), "id muda a chave");
  Deno.env.delete("NOTIFICACAO_SECRET");
});

Deno.test("manual-super sem token 401, nao-super 403, demo 403, super 200", async () => {
  const semToken = await manualSuper(req("http://x/manual-super"));
  assert(semToken.status === 401, `sem token: ${semToken.status}`);
  const deps = (email: string, superOk: boolean) => ({
    getUser: () => Promise.resolve({ email, id: "u1" }),
    ehSuper: () => Promise.resolve(superOk),
  });
  const auth = { headers: { Authorization: "Bearer token" } };
  const naoSuper = await manualSuper(req("http://x/manual-super", auth), deps("gestor@exemplo.com", false));
  assert(naoSuper.status === 403, `nao-super: ${naoSuper.status}`);
  const demo = await manualSuper(req("http://x/manual-super", auth), deps("vemtestar@nerddocampo.com.br", true));
  assert(demo.status === 403, `demo: ${demo.status}`);
  const ok = await manualSuper(req("http://x/manual-super", auth), deps("dono@exemplo.com", true));
  assert(ok.status === 200, `super: ${ok.status}`);
  assert((await ok.text()).length > 100, "manual tem conteudo");
});

Deno.test("criar-usuario-time sem token recusa antes de qualquer banco (401)", async () => {
  const r = await criarUsuario(req("http://x/criar-usuario-time", { method: "POST", body: "{}" }));
  assert(r.status === 401, `esperava 401, veio ${r.status}`);
});

Deno.test("autocadastro: senha 7 recusa, 8 aceita, demo e honeypot recusam", () => {
  const base = { nome_time: "Time\nTeste\r\nBcc: x@y.z", email: "a@b.com", senha: "abcd1234", telefone: "51999998888", hp: "", t0: Date.now() - 10000 };
  assert(validarEntradasAutocadastro(base) === null, "valido passa");
  assert(validarEntradasAutocadastro({ ...base, senha: "abcd123" })?.status === 400, "senha 7 recusa");
  assert(validarEntradasAutocadastro({ ...base, senha: "12345678" })?.status === 400, "senha so numeros recusa (v1.90)");
  assert(validarEntradasAutocadastro({ ...base, senha: "abcdefgh" })?.status === 400, "senha so letras recusa (v1.90)");
  assert(validarEntradasAutocadastro({ ...base, email: "vemtestar@nerddocampo.com.br" })?.status === 403, "demo recusa");
  assert(validarEntradasAutocadastro({ ...base, hp: "bot" })?.status === 400, "honeypot recusa");
  assert(validarEntradasAutocadastro({ ...base, t0: 1000 }, 2000)?.status === 400, "rapido demais recusa");
  assert(validarEntradasAutocadastro({ ...base, t0: 0 })?.status === 400, "t0 zero nao pula o freio (v1.132)");
  assert(validarEntradasAutocadastro({ ...base, t0: Date.now() + 60000 })?.status === 400, "t0 futuro recusa (v1.132)");
});

Deno.test("CORS: origem oficial/dev ecoa, origem estranha nao recebe ACAO", () => {
  const oficial = corsHeaders(req("http://x/", { headers: { Origin: "https://nerddocampo.com.br" } }));
  assert(oficial["Access-Control-Allow-Origin"] === "https://nerddocampo.com.br", "oficial ecoa");
  const dev = corsHeaders(req("http://x/", { headers: { Origin: "https://nerd-do-campo-dev.vercel.app" } }));
  assert(dev["Access-Control-Allow-Origin"] === "https://nerd-do-campo-dev.vercel.app", "dev ecoa");
  const estranha = corsHeaders(req("http://x/", { headers: { Origin: "https://site-malicioso.example" } }));
  assert(!("Access-Control-Allow-Origin" in estranha), "estranha sem ACAO");
});

Deno.test("ipCliente: cf-connecting-ip vence; x-forwarded-for usa o ultimo (v1.90)", () => {
  const comCf = req("http://x/", { headers: { "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1, 198.51.100.2" } });
  assert(ipCliente(comCf) === "203.0.113.9", "cf vence");
  const forjado = req("http://x/", { headers: { "x-forwarded-for": "1.1.1.1, 198.51.100.2" } });
  assert(ipCliente(forjado) === "198.51.100.2", "ultimo da lista, nao o forjado");
  assert(ipCliente(req("http://x/")) === "desconhecido", "sem header");
});

Deno.test("contato-email: sem token 401, mensagem curta 400, demo 403, sem secret 500 sem registrar", async () => {
  const corpo = JSON.stringify({ id_time: 7, mensagem: "Olá! Bora marcar um jogo amistoso?" });
  const semToken = await contatoEmail(req("http://x/contato-email", { method: "POST", body: corpo }));
  assert(semToken.status === 401, `sem token: ${semToken.status}`);
  let registrou = false;
  const deps = (email: string, resendApiKey = "chave-teste") => ({
    getUser: () => Promise.resolve({ email, id: "u1" }),
    registrar: () => { registrou = true; return Promise.reject(new Error("nao devia registrar")); },
    finalizar: () => Promise.resolve(),
    enviar: () => Promise.reject(new Error("nao devia enviar")),
    resendApiKey,
  });
  const auth = { Authorization: "Bearer token", "Content-Type": "application/json" };
  const curta = await contatoEmail(req("http://x/contato-email", {
    method: "POST", headers: auth, body: JSON.stringify({ id_time: 7, mensagem: "oi" }),
  }), deps("gestor@exemplo.com"));
  assert(curta.status === 400, `mensagem curta: ${curta.status}`);
  assert((await curta.json()).erro === "mensagem_invalida", "codigo mensagem_invalida");
  const demo = await contatoEmail(req("http://x/contato-email", {
    method: "POST", headers: auth, body: corpo,
  }), deps("vemtestar@nerddocampo.com.br"));
  assert(demo.status === 403, `demo: ${demo.status}`);
  const semSecret = await contatoEmail(req("http://x/contato-email", {
    method: "POST", headers: auth, body: corpo,
  }), deps("gestor@exemplo.com", ""));
  assert(semSecret.status === 500, `sem secret: ${semSecret.status}`);
  assert(!registrou, "nenhuma recusa pode registrar/consumir teto");
});

Deno.test("contato-email: sucesso envia com reply-to do chamador e nao expoe destino; limite vira 429", async () => {
  const enviados: EmailContato[] = [];
  const chavesIdempotencia: Array<string | undefined> = [];
  const finalizados: Array<[number, boolean]> = [];
  const deps = (registrar: () => Promise<never> | Promise<{
    id_log?: number; ja_enviado?: boolean;
    email_destino: string; nome_time_destino: string;
    email_chamador: string; nome_time_chamador: string;
  }>, enviarOk = true) => ({
    getUser: () => Promise.resolve({ email: "chamador@exemplo.com", id: "u1" }),
    registrar,
    finalizar: (_u: string, idLog: number, enviado: boolean) => {
      finalizados.push([idLog, enviado]); return Promise.resolve();
    },
    enviar: (email: EmailContato, _chave: string, idempotencia?: string) => {
      if (!enviarOk) return Promise.reject(new Error("envio_falhou"));
      enviados.push(email); chavesIdempotencia.push(idempotencia);
      return Promise.resolve();
    },
    resendApiKey: "chave-teste",
  });
  const auth = { Authorization: "Bearer token", "Content-Type": "application/json" };
  const corpo = JSON.stringify({ id_time: 7, mensagem: "Olá! <b>Bora</b> marcar um jogo?", idempotencia: "form-123" });
  const ok = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.resolve({
      id_log: 42,
      email_destino: "destino@exemplo.com", nome_time_destino: "Time Destino",
      email_chamador: "chamador@exemplo.com", nome_time_chamador: "Time Chamador",
    })));
  assert(ok.status === 200, `sucesso: ${ok.status}`);
  const textoOk = await ok.text();
  assert(!textoOk.includes("destino@exemplo.com"), "resposta nunca expoe o e-mail destino");
  assert(enviados.length === 1, "um e-mail enviado");
  assert(chavesIdempotencia[0] === "contato-u1-form-123", "chave de idempotencia repassada ao envio (v1.108)");
  assert(enviados[0].to === "destino@exemplo.com", "destino resolvido pela RPC");
  assert(enviados[0].replyTo === "chamador@exemplo.com", "reply-to e o chamador");
  assert(enviados[0].subject.includes("Time Chamador"), "assunto identifica o time chamador");
  assert(enviados[0].html.includes("&lt;b&gt;Bora&lt;/b&gt;"), "mensagem escapada no HTML");
  assert(enviados[0].html.includes("não foi exposto"), "aviso de endereco nao exposto");
  assert(enviados[0].html.includes("Links dentro da mensagem"), "aviso anti-phishing de links");
  assert(finalizados.some(([id, env]) => id === 42 && env), "sucesso confirma o registro");
  const limite = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.reject(new Error("limite_contato"))));
  assert(limite.status === 429, `limite: ${limite.status}`);
  assert((await limite.json()).erro === "limite_contato", "codigo limite_contato");
  const semPermissao = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.reject(new Error("sem_permissao"))));
  assert(semPermissao.status === 403, `sem permissao: ${semPermissao.status}`);
  // v1.105: falha do Resend estorna (finalizar false) e retry ja
  // enviado nao reenvia.
  const falhou = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.resolve({
      id_log: 43,
      email_destino: "destino@exemplo.com", nome_time_destino: "Time Destino",
      email_chamador: "chamador@exemplo.com", nome_time_chamador: "Time Chamador",
    }), false));
  assert(falhou.status === 502, `falha envio: ${falhou.status}`);
  assert(finalizados.some(([id, env]) => id === 43 && !env), "falha estorna o registro");
  const antes = enviados.length;
  const retry = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.resolve({
      id_log: 42, ja_enviado: true,
      email_destino: "destino@exemplo.com", nome_time_destino: "Time Destino",
      email_chamador: "chamador@exemplo.com", nome_time_chamador: "Time Chamador",
    })));
  assert(retry.status === 200, `retry ja enviado: ${retry.status}`);
  assert(enviados.length === antes, "retry nao duplica e-mail");
});

Deno.test("notificar: id nao numerico 400 e erro de envio generico sem detalhe (v1.116 B4)", async () => {
  Deno.env.set("NOTIFICACAO_SECRET", "segredo-certo");
  Deno.env.set("SUPABASE_URL", "http://banco-teste");
  // v1.125 (B7): chave lida na chamada -- setar depois da carga do
  // modulo tem que bastar p/ o envio ser tentado.
  Deno.env.set("RESEND_API_KEY", "chave-teste");
  const fetchOriginal = globalThis.fetch;
  const cabecalhosResend: Array<Record<string, string>> = [];
  const corposResend: Array<Record<string, unknown>> = [];
  const sinaisResend: unknown[] = [];
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    if (String(url).includes("api.resend.com")) {
      cabecalhosResend.push((init?.headers ?? {}) as Record<string, string>);
      corposResend.push(JSON.parse(String(init?.body ?? "{}")));
      sinaisResend.push(init?.signal);
      return Promise.resolve(new Response("detalhe-interno-resend", { status: 500 }));
    }
    return Promise.resolve(new Response(JSON.stringify([{
      id: 42, origem: "manual", status: "pendente", nome_time: "Time\nTeste\r\nBcc: x@y.z",
      cidade: "Cidade", nome_responsavel: "Resp", email_responsavel: "r@exemplo.com",
      telefone: "51999998888", criado_em: "2026-12-23T12:00:00Z",
    }]), { status: 200, headers: { "Content-Type": "application/json" } }));
  }) as typeof fetch;
  try {
    const auth = { "x-notificacao-secret": "segredo-certo", "Content-Type": "application/json" };
    const idRuim = await notificar(req("http://x/notificar", {
      method: "POST", headers: auth, body: JSON.stringify({ record: { id: "42 or 1=1" } }),
    }));
    assert(idRuim.status === 400, `id nao numerico: ${idRuim.status}`);
    const r = await notificar(req("http://x/notificar", {
      method: "POST", headers: auth, body: JSON.stringify({ record: { id: 42 } }),
    }));
    assert(r.status === 500, `falha de envio: ${r.status}`);
    const texto = await r.text();
    assert(!texto.includes("detalhe-interno-resend"), "corpo do Resend nao vaza");
    assert(!texto.includes("RESEND_API_KEY"), "nome do secret nao vaza");
    assert(cabecalhosResend.length === 1, "envio tentado com chave lida na chamada");
    assert(cabecalhosResend[0]["Idempotency-Key"] === "notificar-solicitacao-42-pendente",
      "dedupe via Idempotency-Key do Resend");
    // B7: assunto sem quebra de linha e fetch com timeout (signal)
    assert(!/[\r\n]/.test(String(corposResend[0].subject)), "assunto sem quebra de linha");
    assert(String(corposResend[0].subject).includes("Time Teste Bcc: x@y.z"),
      "nomeSeguro achata a quebra em espaco");
    assert(sinaisResend[0] instanceof AbortSignal, "fetch do Resend com timeout");
    assert(nomeSeguro("  a\nb  ") === "a b", "nomeSeguro direto");
  } finally {
    globalThis.fetch = fetchOriginal;
    Deno.env.delete("NOTIFICACAO_SECRET");
    Deno.env.delete("SUPABASE_URL");
    Deno.env.delete("RESEND_API_KEY");
  }
});

Deno.test("contato-email: hash da mensagem amarra a idempotencia; conflito vira 409 (v1.116 B5)", async () => {
  const hashes: string[] = [];
  const deps = (registrar: () => Promise<never> | Promise<{
    id_log?: number; ja_enviado?: boolean;
    email_destino: string; nome_time_destino: string;
    email_chamador: string; nome_time_chamador: string;
  }>) => ({
    getUser: () => Promise.resolve({ email: "chamador@exemplo.com", id: "u1" }),
    registrar: (_u: string, _t: number, _i: string, hash: string) => {
      hashes.push(hash); return registrar();
    },
    finalizar: () => Promise.resolve(),
    enviar: () => Promise.resolve(),
    resendApiKey: "chave-teste",
  });
  const auth = { Authorization: "Bearer token", "Content-Type": "application/json" };
  const mensagem = "Olá! Bora marcar um jogo amistoso?";
  const corpo = JSON.stringify({ id_time: 7, mensagem, idempotencia: "form-999" });
  const ok = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.resolve({
      id_log: 44,
      email_destino: "destino@exemplo.com", nome_time_destino: "Time Destino",
      email_chamador: "chamador@exemplo.com", nome_time_chamador: "Time Chamador",
    })));
  assert(ok.status === 200, `sucesso: ${ok.status}`);
  assert(hashes[0] === await hashMensagem(mensagem), "hash sha256 da mensagem repassado a RPC");
  assert(/^[0-9a-f]{64}$/.test(hashes[0]), "hash em hex de 64");
  const conflito = await contatoEmail(req("http://x/contato-email", { method: "POST", headers: auth, body: corpo }),
    deps(() => Promise.reject(new Error("idempotencia_conflito"))));
  assert(conflito.status === 409, `conflito: ${conflito.status}`);
  assert((await conflito.json()).erro === "idempotencia_conflito", "codigo idempotencia_conflito");
});

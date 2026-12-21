// v1.89 recusas das Edge Functions (comportamento, sem rede/banco):
// sem secret -> 401, nao-super -> 403, demo -> 403, senha curta -> 400,
// CORS so para origem oficial/dev.
import { handler as notificar, segredoConfere } from "./notificar-solicitacao/index.ts";
import { handler as manualSuper, corsHeaders } from "./manual-super/index.ts";
import { validarEntradasAutocadastro, ipCliente } from "./criar-time-self/index.ts";
import { handler as criarUsuario } from "./criar-usuario-time/index.ts";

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
  const base = { nome_time: "Time Teste", email: "a@b.com", senha: "abcd1234", telefone: "51999998888", hp: "", t0: 0 };
  assert(validarEntradasAutocadastro(base) === null, "valido passa");
  assert(validarEntradasAutocadastro({ ...base, senha: "abcd123" })?.status === 400, "senha 7 recusa");
  assert(validarEntradasAutocadastro({ ...base, senha: "12345678" })?.status === 400, "senha so numeros recusa (v1.90)");
  assert(validarEntradasAutocadastro({ ...base, senha: "abcdefgh" })?.status === 400, "senha so letras recusa (v1.90)");
  assert(validarEntradasAutocadastro({ ...base, email: "vemtestar@nerddocampo.com.br" })?.status === 403, "demo recusa");
  assert(validarEntradasAutocadastro({ ...base, hp: "bot" })?.status === 400, "honeypot recusa");
  assert(validarEntradasAutocadastro({ ...base, t0: 1000 }, 2000)?.status === 400, "rapido demais recusa");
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

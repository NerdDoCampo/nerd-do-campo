// Testes do validador de contrato tela x banco (v1.92, parte B).
// Rodar: node --test scripts/validar-contrato.test.mjs (CI roda junto
// de `node scripts/validar-contrato.mjs` sobre o repo real).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  montarSchema, validarFontes, conferirAllowlist, conferirRlsDeltas,
} from "./validar-contrato.mjs";

const SNAPSHOT = `
create table public.cidade (id_cidade integer, nome text, estado text);
create table public."time" (
  id_time integer, nome text, id_cidade_sede integer);
create table public.jogador (
  id_jogador integer, id_time integer, nome text, camisa integer);
alter table public."time" add constraint time_cidade_fkey
  foreign key (id_cidade_sede) references cidade(id_cidade);
alter table public.jogador add constraint jogador_time_fkey
  foreign key (id_time) references "time"(id_time);
create or replace view public.vw_time as
  select id_time, nome as apelido from public."time";
create or replace view public.vw_time_pub as
  select b.* from public.vw_time b;
create or replace function public.salvar_time(
  p_id_time integer, p_nome text, p_obs text default null)
returns void language plpgsql as $$ begin end $$;
`;

const schemaCom = (...deltas) => {
  const schema = montarSchema([
    { nome: "snapshot.sql.txt", texto: SNAPSHOT },
    ...deltas.map((texto, i) => ({ nome: `delta${i}.sql.txt`, texto })),
  ]);
  assert.deepEqual(schema.erros, [], "schema sintetico sem erros");
  return schema;
};
const errosFront = (schema, texto) =>
  validarFontes(schema, [{ nome: "src/x.jsx", texto }]).erros;
const ok = (schema, texto) => assert.deepEqual(errosFront(schema, texto), []);
const quebra = (schema, texto, padrao) => {
  const erros = errosFront(schema, texto);
  assert.ok(erros.some((e) => padrao.test(e)),
    `esperava erro ${padrao}, veio: ${JSON.stringify(erros)}`);
};

test("caminho completo: select/embed/filtro/order/on_conflict/or", () => {
  const s = schemaCom("alter table public.time add column interno boolean;");
  ok(s, "api.get(`time?select=id_time,nome,cidade:id_cidade_sede(nome,estado),jogador(nome,camisa)&interno=eq.false&nome=ilike.*a*&or=(interno.eq.true,nome.is.null)&order=nome.asc,id_time.desc`)");
  ok(s, "sb(`time?on_conflict=id_time`, { method:\"POST\", body: JSON.stringify({ id_time: 1, nome: \"x\", interno: false }) })");
  ok(s, "api.get(`jogador?select=nome,time(nome,cidade:id_cidade_sede(estado))&time.nome=eq.x`)");
  ok(s, "api.get(`vw_time_pub?select=id_time,apelido&order=apelido.asc`)");
});

test("NEGATIVO rename de coluna: uso antigo quebra em toda posicao", () => {
  const s = schemaCom("alter table public.time rename column nome to nome_time;");
  quebra(s, "api.get(`time?select=id_time,nome`)", /select em time: coluna 'nome' inexistente/);
  quebra(s, "api.get(`time?nome=eq.x&select=id_time`)", /filtro em time: coluna 'nome' inexistente/);
  quebra(s, "api.get(`time?select=id_time&order=nome.asc`)", /order em time: coluna 'nome' inexistente/);
  quebra(s, "sb(`time?on_conflict=nome`, { method:\"POST\", body: JSON.stringify({ nome_time: \"x\" }) })",
    /on_conflict em time: coluna 'nome' inexistente/);
  quebra(s, "api.post(\"time\", { nome: \"x\" })", /insert\/update em time: chave 'nome' inexistente/);
  quebra(s, "api.patch(`time?id_time=eq.1`, { nome: \"x\" })", /chave 'nome' inexistente/);
  ok(s, "api.get(`time?select=id_time,nome_time&order=nome_time.asc`)");
  ok(s, "api.post(\"time\", { nome_time: \"x\" })");
});

test("NEGATIVO rename de argumento RPC: arg antigo quebra", () => {
  const s = schemaCom(`
    create or replace function public.salvar_time(
      p_id_time integer, p_nome_time text, p_obs text default null)
    returns void language plpgsql as $$ begin end $$;`);
  quebra(s, "rpcTransacional(\"salvar_time\", { p_id_time: 1, p_nome: \"x\" })",
    /RPC 'salvar_time': argumento\(s\) desconhecido\(s\): p_nome; argumento\(s\) obrigatorio\(s\) ausente\(s\): p_nome_time/);
  ok(s, "rpcTransacional(\"salvar_time\", { p_id_time: 1, p_nome_time: \"x\" })");
  ok(s, "api.post(\"rpc/salvar_time\", { p_id_time: 1, p_nome_time: \"x\", p_obs: \"y\" })");
  // v1.105: sbRpc literal do perfil publico valida igual (M1 cruzamento)
  quebra(s, "sbRpc(\"salvar_time\", { p_id_time: 1, p_nome: \"x\" }, token)",
    /argumento\(s\) desconhecido\(s\): p_nome/);
  quebra(s, "sbRpc(\"salvar_inexistente\", { p_id_time: 1 }, token)",
    /RPC 'salvar_inexistente'/);
  ok(s, "sbRpc(\"salvar_time\", { p_id_time: 1, p_nome_time: \"x\" }, token)");
});

test("RPC: obrigatorio ausente, desconhecido e default dispensado", () => {
  const s = schemaCom();
  quebra(s, "rpc(\"salvar_time\", { p_nome: \"x\" })", /obrigatorio\(s\) ausente\(s\): p_id_time/);
  quebra(s, "rpc(\"salvar_time\", { p_id_time: 1, p_nome: \"x\", p_extra: 1 })",
    /desconhecido\(s\): p_extra/);
  quebra(s, "rpc(\"nao_existe\", {})", /RPC 'nao_existe' inexistente/);
  ok(s, "sb(\"rpc/salvar_time\", { method:\"POST\", body: JSON.stringify({ p_id_time: 1, p_nome: \"x\" }) })");
  ok(s, "fetch(`${U}/rest/v1/rpc/salvar_time`, { method:\"POST\", body: JSON.stringify({ p_id_time: 1, p_nome: \"x\", p_obs: null }) })");
});

test("insert/update: literal, const body local, lote map e mutacao", () => {
  const s = schemaCom();
  ok(s, "api.post(\"jogador\", { id_time: 1, nome: \"x\", camisa: 9 })");
  ok(s, "const body = { nome: \"x\" }; body.camisa = 9; api.patch(`jogador?id_jogador=eq.1`, body);");
  ok(s, "api.post(\"jogador\", lista.map(j => ({ id_time: 1, nome: j.nome })))");
  ok(s, "api.post(\"jogador\", [{ nome: \"a\" }, { nome: \"b\", camisa: 1 }])");
  quebra(s, "const body = { apelido: \"x\" }; api.post(\"jogador\", body);",
    /chave 'apelido' inexistente/);
  quebra(s, "api.post(\"jogador\", lista.map(j => ({ apelido: j.nome })))",
    /chave 'apelido' inexistente/);
  quebra(s, "api.post(\"vw_time\", { id_time: 1 })", /escrita em view 'vw_time'/);
});

test("embed sem FK e embed inexistente quebram", () => {
  const s = schemaCom();
  quebra(s, "api.get(`cidade?select=nome,jogador(nome)`)",
    /embed cidade -> jogador: sem FK/);
  quebra(s, "api.get(`time?select=nome,planeta(nome)`)",
    /embed time\.planeta: relacao\/coluna FK\/constraint inexistente/);
  quebra(s, "api.get(`time?select=nome,jogador(apelido)`)",
    /select em jogador: coluna 'apelido' inexistente/);
});

test("cadeia ordenada: delta habilita, drop e replace de view mudam", () => {
  quebra(schemaCom(), "api.get(`time?select=interno`)",
    /coluna 'interno' inexistente/);
  ok(schemaCom("alter table public.time add column if not exists interno boolean;"),
    "api.get(`time?select=interno`)");
  const sDrop = schemaCom("alter table public.jogador drop column camisa;");
  quebra(sDrop, "api.get(`jogador?select=camisa`)", /coluna 'camisa' inexistente/);
  const sView = schemaCom(`
    create or replace view public.vw_time as
      select id_time, nome from public."time";
    create or replace view public.vw_time_pub as
      select b.* from public.vw_time b;`);
  quebra(sView, "api.get(`vw_time_pub?select=apelido`)", /coluna 'apelido' inexistente/);
  ok(sView, "api.get(`vw_time_pub?select=id_time,nome`)");
  const sDropFn = schemaCom("drop function public.salvar_time(integer, text, text);");
  quebra(sDropFn, "rpc(\"salvar_time\", { p_id_time: 1, p_nome: \"x\" })",
    /RPC 'salvar_time' inexistente/);
});

test("FK guardada em do $$ habilita embed", () => {
  const s = schemaCom(`
    create table public.partida (id_partida integer, id_craque integer);
    do $$ begin
      if not exists (select 1 from pg_constraint where conname='partida_craque_fkey') then
        alter table public.partida add constraint partida_craque_fkey
          foreign key (id_craque) references public.jogador(id_jogador);
      end if;
    end $$;`);
  ok(s, "api.get(`partida?select=id_partida,jogador(nome)`)");
});

test("dinamico: sem allowlist quebra; contada passa; divergencia quebra", () => {
  const s = schemaCom();
  const { dinamicos, erros } = validarFontes(s, [{
    nome: "src/x.jsx",
    texto: "api.patch(`jogador?id_jogador=eq.1`, { [campo]: 1 });",
  }]);
  assert.deepEqual(erros, []);
  assert.equal(dinamicos.length, 1);
  assert.ok(conferirAllowlist(dinamicos, []).some((e) => /sem allowlist/.test(e)));
  const allow = [{
    arquivo: "src/x.jsx", tipo: "chave-dinamica", trecho: "campo",
    quantidade: 1, motivo: "teste",
  }];
  assert.deepEqual(conferirAllowlist(dinamicos, allow), []);
  assert.ok(conferirAllowlist(dinamicos,
    [{ ...allow[0], quantidade: 2 }]).some((e) => /contagem divergente/.test(e)));
  assert.ok(conferirAllowlist([], allow).some((e) => /allowlist velha/.test(e)));
});

test("fail-closed: DDL, alter, operador e parametro desconhecidos", () => {
  const s1 = montarSchema([{ nome: "d.sql.txt", texto:
    "create materialized view public.mv as select 1 as id;" }]);
  assert.ok(s1.erros.some((e) => /nao reconhecido/.test(e)), JSON.stringify(s1.erros));
  const s2 = montarSchema([
    { nome: "snapshot.sql.txt", texto: SNAPSHOT },
    { nome: "d.sql.txt", texto: "alter table public.time frobnicate nome;" },
  ]);
  assert.ok(s2.erros.some((e) => /acao nao reconhecida/.test(e)), JSON.stringify(s2.erros));
  const s = schemaCom();
  quebra(s, "api.get(`time?nome=parece.x&select=id_time`)",
    /sem operador conhecido/);
  quebra(s, "api.get(`time?solto&select=id_time`)", /sem '='/);
  quebra(s, "api.get(`time?select=nome()`)",
    /item nao reconhecido|embed time\.nome/);
  quebra(s, "api.get(`planeta?select=id`)", /recurso 'planeta' inexistente/);
});

// v1.97 (C5): Edge Functions (supabase-js) + jsonb parcial
import { validarEdge } from "./validar-contrato.mjs";
const errosEdge = (schema, texto) =>
  validarEdge(schema, [{ nome: "supabase/functions/x/index.ts", texto }]).erros;

test("edge: cadeia supabase-js valida e negativos quebram", () => {
  const s = schemaCom();
  assert.deepEqual(errosEdge(s,
    `await admin.from("jogador").select("id_jogador,nome").eq("id_time", 1).limit(1);
     await admin.from("jogador").insert({ id_time: 1, nome: "x" }).select("id_jogador").single();
     await admin.from("time").delete().eq("id_time", 1);
     await admin.rpc("salvar_time", { p_id_time: 1, p_nome: "x" });`), []);
  assert.ok(errosEdge(s, `admin.from("jogador").select("apelido")`)
    .some((e) => /select em jogador: coluna 'apelido' inexistente/.test(e)));
  assert.ok(errosEdge(s, `admin.from("jogador").insert({ apelido: "x" })`)
    .some((e) => /insert\/update em jogador: chave 'apelido' inexistente/.test(e)));
  assert.ok(errosEdge(s, `admin.from("jogador").eq("apelido", 1)`)
    .some((e) => /eq em jogador: coluna 'apelido' inexistente/.test(e)));
  assert.ok(errosEdge(s, `admin.from("sumiu").select("id")`)
    .some((e) => /relacao inexistente/.test(e)));
  assert.ok(errosEdge(s, `admin.rpc("salvar_time", { p_id_time: 1, p_nome: "x", p_extra: 1 })`)
    .some((e) => /argumento\(s\) desconhecido\(s\): p_extra/.test(e)));
  assert.ok(errosEdge(s, `admin.from("jogador").metodoNovo("nome")`)
    .some((e) => /nao reconhecido \(fail-closed\)/.test(e)));
});

test("jsonb parcial: chave de p_dados nao lida no corpo SQL quebra", () => {
  const s = schemaCom(`
create or replace function public.salvar_coisa(p_dados jsonb)
returns void language plpgsql as $f$
begin
  perform (p_dados ->> 'nome');
end $f$;`);
  ok(s, `rpcTransacional("salvar_coisa", { p_dados: { nome: "x" } })`);
  quebra(s, `rpcTransacional("salvar_coisa", { p_dados: { apelido: "x" } })`,
    /jsonb salvar_coisa\.p_dados: chave 'apelido' nao e lida/);
});

// v1.115 (auditoria v1.112 cruzamento M5): furos declarados
import { validarLiteraisForaRest } from "./validar-contrato.mjs";

test("M5 bucket/auth/functions fora do REST: valido passa, errado quebra", () => {
  const s = schemaCom(
    "insert into storage.buckets (id, name, public) values ('escudos', 'escudos', true);");
  s.edgeFunctions = new Set(["contato-email"]);
  ok(s, "fetch(`${SUPABASE_URL}/storage/v1/object/escudos/time_1.png`, { method: 'POST' })");
  quebra(s, "fetch(`${SUPABASE_URL}/storage/v1/object/planeta/time_1.png`, { method: 'POST' })",
    /bucket 'planeta' inexistente/);
  ok(s, "fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST' })");
  quebra(s, "fetch(`${SUPABASE_URL}/auth/v1/magia`, { method: 'POST' })",
    /endpoint fora da lista fechada/);
  ok(s, "fetch(`${SUPABASE_URL}/functions/v1/contato-email`, { method: 'POST' })");
  quebra(s, "fetch(`${SUPABASE_URL}/functions/v1/inexistente`, { method: 'POST' })",
    /Edge nao versionada/);
  const lit = validarLiteraisForaRest(s, [{ nome: "src/x.jsx",
    texto: '<ImageUpload bucket="planeta" />; sbAuth("magia", {})' }]);
  assert.ok(lit.erros.some((e) => /bucket="planeta" inexistente/.test(e)));
  assert.ok(lit.erros.some((e) => /sbAuth\("magia/.test(e)));
});

test("M5 jsonb sem chaves extraidas vira dinamico contado, nao silencio", () => {
  const s = schemaCom(`
create or replace function public.salvar_opaco(p_dados jsonb)
returns void language plpgsql as $f$
begin
  perform jsonb_populate_record(null::jogador, p_dados);
end $f$;`);
  const r = validarFontes(s, [{ nome: "src/x.jsx",
    texto: `rpcTransacional("salvar_opaco", { p_dados: { nome: "x" } })` }]);
  assert.ok(r.dinamicos.some((d) => d.tipo === "jsonb-sem-chaves" &&
    d.trecho === "salvar_opaco.p_dados"),
    `esperava dinamico jsonb-sem-chaves, veio ${JSON.stringify(r.dinamicos)}`);
});

test("M5 tipo literal em tabela critica: string em numeric quebra", () => {
  const s = schemaCom(
    "create table public.movimento_caixa (id integer, valor numeric, descricao text, pago boolean);");
  ok(s, `api.post("movimento_caixa", { valor: 10.5, descricao: "x", pago: true })`);
  quebra(s, `api.post("movimento_caixa", { valor: "10.5" })`,
    /tipo literal em movimento_caixa\.valor: string nao cabe em numeric/);
  quebra(s, `api.patch("movimento_caixa?id=eq.1", { pago: "sim" })`,
    /tipo literal em movimento_caixa\.pago/);
  // fora da lista critica, literal nao e conferido (limite declarado)
  ok(s, `api.post("jogador", { camisa: "10" })`);
});

test("v1.118 M3: delta que cria tabela sem RLS no mesmo arquivo quebra", () => {
  assert.deepEqual(conferirRlsDeltas([{ nome: "d.sql.txt", texto:
    "create table public.nova (id integer);" }]).length, 1);
  assert.deepEqual(conferirRlsDeltas([{ nome: "d.sql.txt", texto:
    "create table if not exists public.nova (id integer);\n" +
    "alter table public.nova enable row level security;" }]), []);
  // RLS de OUTRA tabela nao cobre a criada.
  assert.deepEqual(conferirRlsDeltas([{ nome: "d.sql.txt", texto:
    "create table public.nova (id integer);\n" +
    "alter table public.outra enable row level security;" }]).length, 1);
});

// NERD DO CAMPO — Edge Function: manual-super (v1.81)
// Manual do Super Admin NAO fica mais em public/ (era baixavel sem login).
// So superadmin logado recebe o HTML; o conteudo vem de manual.ts,
// gerado por docs/manuais/gerar_manuais.py a partir de manual-super.html.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { MANUAL_SUPER_HTML } from "./manual.ts";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS"
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return new Response("metodo invalido", { status: 405, headers: CORS });
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
  if (!token) return new Response("sem token", { status: 401, headers: CORS });
  const asUser = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: userData, error } = await asUser.auth.getUser();
  if (error || !userData?.user) return new Response("token invalido", { status: 401, headers: CORS });
  if ((userData.user.email || "").toLowerCase() === "vemtestar@nerddocampo.com.br") {
    return new Response("acesso negado", { status: 403, headers: CORS });
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false }
  });
  const { data: perm } = await admin.from("usuario_time").select("role")
    .eq("user_id", userData.user.id).eq("role", "superadmin").limit(1);
  if (!perm?.length) return new Response("acesso negado", { status: 403, headers: CORS });
  return new Response(MANUAL_SUPER_HTML, {
    status: 200,
    headers: { ...CORS, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  });
});

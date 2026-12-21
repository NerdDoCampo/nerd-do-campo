// NERD DO CAMPO — Edge Function: manual-super (v1.89)
// Manual do Super Admin NAO fica em public/ (era baixavel sem login).
// So superadmin logado recebe o HTML; conteudo vem de manual.ts gerado.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { MANUAL_SUPER_HTML } from "./manual.ts";
// v1.89 CORS restrito: so dominio oficial + dev. Origem estranha nao recebe
// Access-Control-Allow-Origin (navegador bloqueia a leitura da resposta).
const ORIGENS_OK = new Set([
  "https://nerddocampo.com.br",
  "https://www.nerddocampo.com.br",
  "https://nerd-do-campo-dev.vercel.app",
]);
export function corsHeaders(req: Request): Record<string, string> {
  const origem = req.headers.get("Origin") || "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
  if (ORIGENS_OK.has(origem)) h["Access-Control-Allow-Origin"] = origem;
  return h;
}

type Deps = {
  getUser: (token: string) => Promise<{ email?: string; id?: string } | null>;
  ehSuper: (userId: string) => Promise<boolean>;
};
function depsReais(): Deps {
  return {
    getUser: async (token) => {
      const asUser = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data, error } = await asUser.auth.getUser();
      return error || !data?.user ? null : { email: data.user.email, id: data.user.id };
    },
    ehSuper: async (userId) => {
      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
        auth: { persistSession: false },
      });
      const { data: perm } = await admin.from("usuario_time").select("role")
        .eq("user_id", userId).eq("role", "superadmin").limit(1);
      return !!perm?.length;
    },
  };
}
export async function handler(req: Request, deps?: Deps): Promise<Response> {
  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return new Response("metodo invalido", { status: 405, headers: cors });
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
  if (!token) return new Response("sem token", { status: 401, headers: cors });
  const d = deps ?? depsReais();
  const user = await d.getUser(token);
  if (!user?.id) return new Response("token invalido", { status: 401, headers: cors });
  if ((user.email || "").toLowerCase() === "vemtestar@nerddocampo.com.br") {
    return new Response("acesso negado", { status: 403, headers: cors });
  }
  if (!(await d.ehSuper(user.id))) return new Response("acesso negado", { status: 403, headers: cors });
  return new Response(MANUAL_SUPER_HTML, {
    status: 200,
    headers: { ...cors, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
if (import.meta.main) Deno.serve((req) => handler(req));

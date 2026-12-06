import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

/** Aceita o cron (x-cron-secret) ou um usuário logado que esteja em app_admins. */
export async function autorizar(req: Request, db: SupabaseClient): Promise<boolean> {
  const recebido = req.headers.get("x-cron-secret");
  if (recebido) {
    // segredo do cron fica numa tabela sem acesso público (só service role / postgres)
    const { data: s } = await db.from("segredos").select("valor").eq("chave", "cron").maybeSingle();
    if (s?.valor && recebido === s.valor) return true;
  }
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!token) return false;
  const { data } = await db.auth.getUser(token);
  const email = data.user?.email;
  if (!email) return false;
  const { data: a } = await db.from("app_admins").select("email").eq("email", email).maybeSingle();
  return !!a;
}

export async function lerConfig(db: SupabaseClient): Promise<Record<string, any>> {
  const { data } = await db.from("config").select("chave, valor");
  return Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor]));
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Monta o texto da oferta a partir do modelo salvo em config.modelo_texto */
export function montarTexto(modelo: string, o: Record<string, any>): string {
  const dePor = o.preco_original && o.preco && o.preco < o.preco_original
    ? `~De ${brl(Number(o.preco_original))}~\n💰 *Por ${brl(Number(o.preco))}* (${Math.round((1 - o.preco / o.preco_original) * 100)}% OFF)`
    : o.preco ? `💰 *Por ${brl(Number(o.preco))}*` : "";
  return modelo
    .replaceAll("{titulo}", o.titulo ?? "")
    .replaceAll("{de_por}", dePor)
    .replaceAll("{cupom}", o.cupom ? `🎟️ Cupom: *${o.cupom}*` : "")
    .replaceAll("{loja}", o.loja ?? "")
    .replaceAll("{link}", o.link_afiliado || o.link_produto || "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

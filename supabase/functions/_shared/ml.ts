import { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const ML_REDIRECT = `${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-oauth`;

async function guardar(db: SupabaseClient, chave: string, valor: string) {
  await db.from("segredos").upsert({ chave, valor });
}

/** Troca o code (OAuth) ou o refresh_token por um access_token e guarda o novo refresh_token. */
export async function tokenML(db: SupabaseClient, code?: string): Promise<string | null> {
  const id = Deno.env.get("ML_CLIENT_ID"), secret = Deno.env.get("ML_CLIENT_SECRET");
  if (!id || !secret) return null;
  let params: Record<string, string>;
  if (code) {
    params = { grant_type: "authorization_code", client_id: id, client_secret: secret, code, redirect_uri: ML_REDIRECT };
  } else {
    const { data } = await db.from("segredos").select("valor").eq("chave", "ml_refresh").maybeSingle();
    if (!data?.valor) return null; // conta ainda não conectada
    params = { grant_type: "refresh_token", client_id: id, client_secret: secret, refresh_token: data.valor };
  }
  const r = await fetch("https://api.mercadolibre.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(params),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Mercado Livre (token) ${r.status}: ${j.message ?? j.error ?? ""}`);
  if (j.refresh_token) await guardar(db, "ml_refresh", j.refresh_token);
  return j.access_token ?? null;
}

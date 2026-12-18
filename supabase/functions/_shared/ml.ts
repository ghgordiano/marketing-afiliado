import { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const ML_REDIRECT = `${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-oauth`;

async function guardar(db: SupabaseClient, chave: string, valor: string) {
  await db.from("segredos").upsert({ chave, valor });
}

/** Troca o code (OAuth) ou o refresh_token por um access_token e guarda o novo refresh_token. */
export async function tokenML(db: SupabaseClient, code?: string): Promise<string | null> {
  const id = (Deno.env.get("ML_CLIENT_ID") ?? "").trim(), secret = (Deno.env.get("ML_CLIENT_SECRET") ?? "").trim();
  if (!id || !secret) {
    if (code) throw new Error("Falta o secret ML_CLIENT_SECRET (ou ML_CLIENT_ID) no Supabase");
    return null;
  }
  if (!/^\d+$/.test(id)) throw new Error("ML_CLIENT_ID deve ser só o número do aplicativo (ex.: 589683100075937)");
  // access_token ainda válido (vale 6 h): usa sem renovar
  if (!code) {
    const { data: acc } = await db.from("segredos").select("valor").eq("chave", "ml_access").maybeSingle();
    if (acc?.valor) {
      const [tok, exp] = acc.valor.split("|");
      if (Number(exp) > Date.now() + 60_000) return tok;
    }
  }
  let params: Record<string, string>;
  if (code) {
    params = { grant_type: "authorization_code", client_id: id, client_secret: secret, code, redirect_uri: ML_REDIRECT };
  } else {
    const { data } = await db.from("segredos").select("valor").eq("chave", "ml_refresh").maybeSingle();
    if (!data?.valor) return null; // conta ainda não conectada (ou o app não tem a permissão offline_access)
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
  if (j.access_token) await guardar(db, "ml_access", `${j.access_token}|${Date.now() + (Number(j.expires_in ?? 21600) * 1000)}`);
  if (code && !j.refresh_token) console.warn("ML não devolveu refresh_token: ative a permissão offline_access no app");
  return j.access_token ?? null;
}

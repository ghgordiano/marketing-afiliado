// Carlitos Tevez: cuida do Instagram (@top.ofertas2k) pela API oficial com login do Instagram.
// Ações: "testar" (lê o perfil), "metricas" (guarda o dia em instagram_diario; roda todo dia às 23h50).
// Secret: INSTAGRAM_TOKEN (token de longa duração). O token renovado fica em segredos.ig_token.
import { admin, autorizar, cors, json } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";

// Token do login com Instagram (começa com "IG") usa graph.instagram.com e /me.
// Token de usuário do sistema do login unificado (começa com "EAA") usa graph.facebook.com e o ID da conta.
const IG_USER_ID = Deno.env.get("INSTAGRAM_USER_ID") ?? "17841412722994500"; // @top.ofertas2k
const ehTokenIG = (t: string) => t.startsWith("IG");
const base = (t: string) => (ehTokenIG(t) ? "https://graph.instagram.com" : "https://graph.facebook.com/v23.0");

async function token(db: any): Promise<string> {
  const { data } = await db.from("segredos").select("valor").eq("chave", "ig_token").maybeSingle();
  const t = (data?.valor ?? Deno.env.get("INSTAGRAM_TOKEN") ?? "").trim().replace(/^["']|["']$/g, "");
  if (!t) throw new Error("Falta o secret INSTAGRAM_TOKEN no Supabase");
  return t;
}

async function ig(path: string, t: string, params: Record<string, string> = {}) {
  const u = new URL(`${base(t)}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("access_token", t);
  const r = await fetch(u);
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`Instagram ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** Tokens de longa duração valem 60 dias: renova e guarda o novo no banco */
async function renovar(db: any, t: string) {
  if (!ehTokenIG(t)) return; // token de usuário do sistema não expira
  try {
    const j = await ig("refresh_access_token", t, { grant_type: "ig_refresh_token" });
    if (j.access_token) await db.from("segredos").upsert({ chave: "ig_token", valor: j.access_token });
  } catch (e) { console.error("renovar token:", e); }
}

async function perfil(t: string) {
  if (ehTokenIG(t)) return await ig("me", t, { fields: "user_id,username,name,account_type,followers_count,follows_count,media_count" });
  const p = await ig(IG_USER_ID, t, { fields: "id,username,name,followers_count,follows_count,media_count" });
  return { ...p, user_id: p.id };
}

/** Soma de um dia (ontem→hoje) das métricas de conta; cada uma isolada para uma falha não derrubar as outras */
async function insights(t: string, userId: string) {
  const fim = Math.floor(Date.now() / 1000), ini = fim - 86400;
  const out: Record<string, number | null> = {};
  for (const m of ["reach", "profile_views", "website_clicks", "total_interactions"]) {
    try {
      const j = await ig(`${userId}/insights`, t, { metric: m, period: "day", metric_type: "total_value", since: String(ini), until: String(fim) });
      out[m] = j.data?.[0]?.total_value?.value ?? null;
    } catch (e) { console.error("insight", m, e); out[m] = null; }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);
  const body = await req.json().catch(() => ({}));
  const acao = body.acao ?? "testar";

  try {
    const t = await token(db);
    const p = await perfil(t);
    if (acao === "testar") return json({ ok: true, perfil: p });

    const ins = await insights(t, p.user_id ?? p.id);
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const linha = {
      dia, username: p.username, seguidores: p.followers_count ?? null, seguindo: p.follows_count ?? null, posts: p.media_count ?? null,
      alcance: ins.reach, visitas_perfil: ins.profile_views, cliques_link: ins.website_clicks, interacoes: ins.total_interactions,
      atualizado_em: new Date().toISOString(),
    };
    await db.from("instagram_diario").upsert(linha);
    await renovar(db, t);
    await registrar(db, "Social media", "Atualizou as métricas do Instagram",
      `@${p.username}: ${p.followers_count ?? 0} seguidores, alcance do dia ${ins.reach ?? "—"}, cliques no link ${ins.website_clicks ?? "—"}`);
    return json({ ok: true, metricas: linha });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (acao !== "testar") await registrar(db, "Social media", "Não conseguiu ler o Instagram", msg);
    return json({ ok: false, erro: msg }, 200);
  }
});

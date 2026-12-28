// Carlitos Tevez: cuida do Instagram (@top.ofertas2k) pela API oficial com login do Instagram.
// Ações: "testar" (lê o perfil), "metricas" (guarda o dia em instagram_diario; roda todo dia às 23h50),
//        "previa" (gera arte + legenda de uma oferta, sem publicar), "publicar" (posta a próxima da fila; só com config.instagram_ligado),
//        "publicar_post" (imagem/carrossel avulso) e "publicar_reels" (vídeo MP4) — esses dois só por pedido do diretor.
// Secret: INSTAGRAM_TOKEN (token de longa duração). O token renovado fica em segredos.ig_token.
import { admin, autorizar, cors, json, lerConfig } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";
import { gerarArte } from "../_shared/arte.ts";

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

const brl = (v: number) => "R$ " + v.toFixed(2).replace(".", ",");
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

function legenda(modelo: string, o: Record<string, any>): string {
  const p = Number(o.preco), po = Number(o.preco_original);
  const dePor = o.preco_original && o.preco && p < po
    ? `💸 De ${brl(po)} por ${brl(p)} (${Math.round((1 - p / po) * 100)}% OFF)`
    : o.preco ? `💸 Por ${brl(p)}` : "";
  const tags = ["ofertas", "promocao", "achadinhos", "descontos", semAcento(o.plataforma === "awin" ? "nike" : String(o.plataforma ?? "")), o.nicho ? semAcento(o.nicho) : ""]
    .filter(Boolean).map((t) => "#" + t);
  return modelo
    .replaceAll("{titulo}", o.titulo ?? "")
    .replaceAll("{de_por}", dePor)
    .replaceAll("{cupom}", o.cupom ? `🎟️ Cupom: ${o.cupom}` : "")
    .replaceAll("{hashtags}", [...new Set(tags)].join(" "))
    .replace(/\n{3,}/g, "\n\n").trim();
}

/** Gera a arte (JPEG) da oferta, guarda no Storage público e grava URL + legenda na oferta */
async function previa(db: any, ofertaId: string) {
  const { data: o, error } = await db.from("ofertas").select("*").eq("id", ofertaId).single();
  if (error || !o) throw new Error("Oferta não encontrada");
  if (!o.imagem_url) throw new Error("A oferta não tem foto do produto");
  const r = await fetch(o.imagem_url);
  if (!r.ok) throw new Error(`Não consegui baixar a foto do produto (${r.status})`);
  const jpg = await gerarArte({ titulo: o.titulo, preco: o.preco && Number(o.preco), preco_original: o.preco_original && Number(o.preco_original),
    desconto_pct: o.desconto_pct && Number(o.desconto_pct), foto: new Uint8Array(await r.arrayBuffer()) });
  const caminho = `${o.id}.jpg`;
  const up = await db.storage.from("instagram").upload(caminho, jpg, { contentType: "image/jpeg", upsert: true });
  if (up.error) throw new Error("Storage: " + up.error.message);
  const url = db.storage.from("instagram").getPublicUrl(caminho).data.publicUrl + `?v=${Date.now()}`;
  const cfg = await lerConfig(db);
  const texto = legenda(String(cfg.instagram_legenda ?? "🔥 {titulo}\n\n{de_por}\n\n👉 Link na bio!"), o);
  await db.from("ofertas").update({ ig_imagem_url: url, ig_legenda: texto }).eq("id", o.id);
  return { imagem_url: url, legenda: texto };
}

/** Publica a próxima oferta da fila (maior nota). Respeita o interruptor e o limite diário. */
async function publicar(db: any, t: string) {
  const cfg = await lerConfig(db);
  if (cfg.instagram_ligado !== true) return { ok: false, desligado: true, msg: "Publicação no Instagram está desligada" };
  // meia-noite de hoje em Brasília (UTC-3, sem horário de verão desde 2019)
  const agoraBR = new Date(Date.now() - 3 * 3600000);
  const meiaNoite = new Date(Date.UTC(agoraBR.getUTCFullYear(), agoraBR.getUTCMonth(), agoraBR.getUTCDate(), 3));
  const { count } = await db.from("ofertas").select("id", { count: "exact", head: true })
    .eq("ig_status", "publicado").gte("ig_publicado_em", meiaNoite.toISOString());
  if ((count ?? 0) >= Number(cfg.instagram_por_dia ?? 5)) return { ok: false, msg: "Limite do dia atingido" };

  const { data: o } = await db.from("ofertas").select("id, titulo, ig_imagem_url, ig_legenda")
    .eq("ig_status", "fila").order("nota_ia", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  if (!o) return { ok: false, msg: "Fila do Instagram vazia" };
  try {
    const pv = o.ig_imagem_url && o.ig_legenda ? { imagem_url: o.ig_imagem_url, legenda: o.ig_legenda } : await previa(db, o.id);
    const conta = ehTokenIG(t) ? "me" : IG_USER_ID;
    const post = async (path: string, params: Record<string, string>) => {
      const r = await fetch(`${base(t)}/${path}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: t }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(`Instagram ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
      return j;
    };
    const cont = await post(`${conta}/media`, { image_url: pv.imagem_url, caption: pv.legenda });
    // o contêiner precisa estar FINISHED antes de publicar
    for (let i = 0; i < 10; i++) {
      const st = await ig(cont.id, t, { fields: "status_code" });
      if (st.status_code === "FINISHED") break;
      if (st.status_code === "ERROR") throw new Error("Instagram recusou a imagem");
      await new Promise((r) => setTimeout(r, 3000));
    }
    const pub = await post(`${conta}/media_publish`, { creation_id: cont.id });
    await db.from("ofertas").update({ ig_status: "publicado", ig_media_id: pub.id, ig_publicado_em: new Date().toISOString(), ig_erro: null }).eq("id", o.id);
    await registrar(db, "Social media", "Publicou uma oferta no Instagram", o.titulo);
    return { ok: true, media_id: pub.id };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    await db.from("ofertas").update({ ig_status: "erro", ig_erro: msg }).eq("id", o.id);
    await registrar(db, "Social media", "Não conseguiu publicar no Instagram", `${o.titulo}: ${msg}`);
    return { ok: false, erro: msg };
  }
}

/** Publica um post avulso (1 imagem ou carrossel de 2 a 10) a partir de URLs públicas de JPEG. Só por pedido do usuário. */
async function publicarPost(db: any, t: string, imagens: string[], legenda: string) {
  if (!imagens.length || imagens.length > 10) throw new Error("Envie de 1 a 10 imagens");
  const conta = ehTokenIG(t) ? "me" : IG_USER_ID;
  const post = async (path: string, params: Record<string, string>) => {
    const r = await fetch(`${base(t)}/${path}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: t }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(`Instagram ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
    return j;
  };
  const pronto = async (id: string) => {
    for (let i = 0; i < 15; i++) {
      const st = await ig(id, t, { fields: "status_code" });
      if (st.status_code === "FINISHED") return;
      if (st.status_code === "ERROR") throw new Error("Instagram recusou uma imagem");
      await new Promise((r) => setTimeout(r, 2000));
    }
  };
  let criacao: string;
  if (imagens.length === 1) {
    criacao = (await post(`${conta}/media`, { image_url: imagens[0], caption: legenda })).id;
  } else {
    const filhos: string[] = [];
    for (const u of imagens) filhos.push((await post(`${conta}/media`, { image_url: u, is_carousel_item: "true" })).id);
    for (const f of filhos) await pronto(f);
    criacao = (await post(`${conta}/media`, { media_type: "CAROUSEL", children: filhos.join(","), caption: legenda })).id;
  }
  await pronto(criacao);
  const pub = await post(`${conta}/media_publish`, { creation_id: criacao });
  const info = await ig(pub.id, t, { fields: "permalink" }).catch(() => ({}));
  await registrar(db, "Social media", `Publicou ${imagens.length > 1 ? "um carrossel" : "um post"} no Instagram`, legenda.split("\n")[0]);
  return { ok: true, media_id: pub.id, link: (info as any).permalink ?? null };
}

/** Publica um Reels a partir da URL pública de um MP4 (vertical 9:16). Só por pedido do usuário. */
async function publicarReels(db: any, t: string, video: string, legenda: string, capaSeg = 1) {
  if (!video) throw new Error("Informe a URL do vídeo");
  const conta = ehTokenIG(t) ? "me" : IG_USER_ID;
  const post = async (path: string, params: Record<string, string>) => {
    const r = await fetch(`${base(t)}/${path}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: t }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(`Instagram ${r.status}: ${j.error?.message ?? JSON.stringify(j).slice(0, 200)}`);
    return j;
  };
  const cont = await post(`${conta}/media`, { media_type: "REELS", video_url: video, caption: legenda, share_to_feed: "true", thumb_offset: String(capaSeg * 1000) });
  // o Instagram baixa e processa o vídeo: espera até ~2 minutos
  let st = "";
  for (let i = 0; i < 40; i++) {
    st = (await ig(cont.id, t, { fields: "status_code" })).status_code;
    if (st === "FINISHED") break;
    if (st === "ERROR") throw new Error("Instagram recusou o vídeo");
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (st !== "FINISHED") throw new Error("O Instagram ainda está processando o vídeo; tente publicar de novo em alguns minutos");
  const pub = await post(`${conta}/media_publish`, { creation_id: cont.id });
  const info = await ig(pub.id, t, { fields: "permalink" }).catch(() => ({}));
  await registrar(db, "Social media", "Publicou um Reels no Instagram", legenda.split("\n")[0]);
  return { ok: true, media_id: pub.id, link: (info as any).permalink ?? null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);
  const body = await req.json().catch(() => ({}));
  const acao = body.acao ?? "testar";

  try {
    if (acao === "previa") {
      if (!body.oferta_id) return json({ ok: false, erro: "Informe oferta_id" });
      return json({ ok: true, ...(await previa(db, body.oferta_id)) });
    }
    const t = await token(db);
    if (acao === "publicar") return json(await publicar(db, t));
    if (acao === "publicar_reels") return json(await publicarReels(db, t, String(body.video ?? ""), String(body.legenda ?? ""), Number(body.capa_seg ?? 1)));
    if (acao === "publicar_post") return json(await publicarPost(db, t, body.imagens ?? [], String(body.legenda ?? "")));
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
    if (acao === "metricas") await registrar(db, "Social media", "Não conseguiu ler o Instagram", msg);
    return json({ ok: false, erro: msg }, 200);
  }
});

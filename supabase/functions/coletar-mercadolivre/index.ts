// Busca ofertas no Mercado Livre (API oficial de busca) e grava em public.ofertas.
// Secrets opcionais: ML_CLIENT_ID, ML_CLIENT_SECRET (developers.mercadolivre.com.br > Minhas aplicações).
// O link de afiliado do ML não tem API: fica vazio e o painel pede para colar o link gerado na Central de Afiliados.
import { admin, autorizar, cors, json, lerConfig, montarTexto } from "../_shared/comum.ts";

async function tokenApp(): Promise<string | null> {
  const id = Deno.env.get("ML_CLIENT_ID"), secret = Deno.env.get("ML_CLIENT_SECRET");
  if (!id || !secret) return null;
  const r = await fetch("https://api.mercadolibre.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  });
  if (!r.ok) throw new Error(`Mercado Livre (token) ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).access_token ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  try {
    const cfg = await lerConfig(db);
    const palavras: string[] = cfg.palavras_busca ?? [];
    const descMin = Number(cfg.desconto_minimo ?? 0);
    const porPalavra = Number(cfg.ofertas_por_palavra ?? 10);
    const token = await tokenApp();
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    let gravadas = 0;

    for (const q of palavras) {
      const url = `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(q)}&limit=50`;
      const r = await fetch(url, { headers });
      if (!r.ok) {
        const dica = r.status === 403 || r.status === 401
          ? " — crie uma aplicação em developers.mercadolivre.com.br e salve ML_CLIENT_ID e ML_CLIENT_SECRET nos secrets"
          : "";
        throw new Error(`Mercado Livre ${r.status}${dica}`);
      }
      const j = await r.json();
      const linhas = (j.results ?? [])
        .filter((it: any) => it.original_price && it.price < it.original_price)
        .map((it: any) => {
          const o: Record<string, any> = {
            plataforma: "mercadolivre", id_externo: it.id, titulo: it.title,
            preco: it.price, preco_original: it.original_price,
            loja: it.seller?.nickname ?? null,
            imagem_url: (it.thumbnail ?? "").replace(/-I\.(jpg|webp)$/, "-O.$1").replace(/^http:/, "https:"),
            link_produto: it.permalink, link_afiliado: null, origem: "api",
          };
          o.texto = montarTexto(cfg.modelo_texto ?? "{titulo}\n{de_por}\n{link}", o);
          return { o, desc: (1 - it.price / it.original_price) * 100 };
        })
        .filter((x: any) => x.desc >= descMin)
        .sort((a: any, b: any) => b.desc - a.desc)
        .slice(0, porPalavra)
        .map((x: any) => x.o);

      if (linhas.length) {
        const { error, count } = await db.from("ofertas")
          .upsert(linhas, { onConflict: "plataforma,id_externo", ignoreDuplicates: true, count: "exact" });
        if (error) throw error;
        gravadas += count ?? 0;
      }
    }
    return json({ ok: true, loja: "mercadolivre", novas: gravadas });
  } catch (e) {
    return json({ ok: false, loja: "mercadolivre", erro: String((e as Error)?.message ?? e) }, 200);
  }
});

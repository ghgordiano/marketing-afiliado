// Busca ofertas no Mercado Livre (API oficial de busca) e grava em public.ofertas.
// Secrets: ML_CLIENT_ID, ML_CLIENT_SECRET (developers.mercadolivre.com.br) + conta conectada pelo painel (Configurações).
// O link de afiliado do ML não tem API: fica vazio e o painel pede para colar o link gerado na Central de Afiliados.
import { admin, autorizar, cors, json, lerConfig, montarTexto } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";
import { tokenML } from "../_shared/ml.ts";
import { buscasDoDia } from "../_shared/nichos.ts";

/** Mais vendidos por categoria (destaques do ML) com nome e foto do catálogo. A API não devolve preço para terceiros. */
async function maisVendidos(db: any) {
  const tk = await tokenML(db);
  if (!tk) throw new Error("Conecte a conta do Mercado Livre em Configurações");
  const h = { Accept: "application/json", Authorization: `Bearer ${tk}` };
  const cfg = await lerConfig(db);
  const cats: { id: string; nome: string }[] = cfg.ml_categorias ?? [];
  const porCat = Number(cfg.ml_por_categoria ?? 15);
  const resumo: Record<string, number> = {};
  for (const c of cats) {
    const r = await fetch(`https://api.mercadolibre.com/highlights/MLB/category/${c.id}`, { headers: h });
    if (!r.ok) { resumo[c.nome] = 0; continue; }
    const itens = ((await r.json()).content ?? []).filter((x: any) => x.type === "PRODUCT").slice(0, porCat);
    const linhas = [];
    for (const it of itens) {
      const p = await fetch(`https://api.mercadolibre.com/products/${it.id}`, { headers: h });
      if (!p.ok) continue;
      const j = await p.json();
      if (!j.name) continue;
      linhas.push({
        id: it.id, categoria_id: c.id, categoria: c.nome, posicao: it.position, nome: j.name,
        imagem_url: (j.pictures?.[0]?.url ?? j.pictures?.[0]?.secure_url ?? null)?.replace(/^http:/, "https:") ?? null,
        atualizado_em: new Date().toISOString(),
      });
    }
    // a lista é do dia: sai o que deixou de ser destaque (menos o que o usuário já cadastrou)
    await db.from("ml_mais_vendidos").delete().eq("categoria_id", c.id).eq("cadastrada", false).not("id", "in", `(${linhas.map((l) => l.id).join(",") || "x"})`);
    if (linhas.length) await db.from("ml_mais_vendidos").upsert(linhas, { onConflict: "id" });
    resumo[c.nome] = linhas.length;
  }
  await registrar(db, "Garimpeiro", "Atualizou os mais vendidos do Mercado Livre",
    Object.entries(resumo).map(([k, v]) => `${k}: ${v}`).join(", "));
  return { ok: true, por_categoria: resumo };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  try {
    const body = await req.json().catch(() => ({}));
    if (body.acao === "diagnostico") {
      // testa quais rotas da API o ML libera para a conta conectada (só status e um trecho da resposta)
      const tk = await tokenML(db);
      const h: Record<string, string> = { Accept: "application/json", ...(tk ? { Authorization: `Bearer ${tk}` } : {}) };
      const rotas: string[] = Array.isArray(body.rotas) ? body.rotas.filter((r: string) => r.startsWith("/") && !r.startsWith("/users")) : [
        "/users/me", "/sites/MLB/search?q=tenis&limit=2", "/products/search?status=active&site_id=MLB&q=tenis&limit=2",
        "/highlights/MLB/category/MLB1276", "/sites/MLB/categories", "/trends/MLB",
      ];
      const out: Record<string, unknown> = { conectado: !!tk };
      for (const r of rotas) {
        const resp = await fetch(`https://api.mercadolibre.com${r}`, { headers: h });
        const t = await resp.text();
        out[r] = r === "/users/me" ? { status: resp.status } : { status: resp.status, trecho: t.slice(0, Math.min(Number(body.tam ?? 220), 4000)) }; // dados pessoais ficam de fora
      }
      return json(out);
    }
    if (body.acao === "mais_vendidos") return json(await maisVendidos(db));
    const cfg = await lerConfig(db);
    const buscas = await buscasDoDia(db, cfg, body.nicho_id);
    const palavras = buscas.map((b) => b.palavra);
    const descMin = Number(cfg.desconto_minimo ?? 0);
    const porPalavra = Number(cfg.ofertas_por_palavra ?? 10);
    const token = await tokenML(db);
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    let gravadas = 0;

    for (const { nicho, palavra: q } of buscas) {
      const url = `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(q)}&limit=50`;
      const r = await fetch(url, { headers });
      if (!r.ok) {
        const dica = r.status === 403 || r.status === 401
          ? (token ? " — o ML recusou a busca mesmo com a conta conectada" : " — conecte sua conta do Mercado Livre em Configurações")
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
            link_produto: it.permalink, link_afiliado: null, origem: "api", nicho,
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
    await registrar(db, "Garimpeiro", `Trouxe ${gravadas} oferta(s) nova(s) do Mercado Livre`, `${palavras.length} palavra(s)-chave pesquisada(s)`);
    return json({ ok: true, loja: "mercadolivre", novas: gravadas });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    await registrar(db, "Garimpeiro", "Não conseguiu buscar no Mercado Livre", msg);
    return json({ ok: false, loja: "mercadolivre", erro: msg }, 200);
  }
});

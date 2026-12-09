// Busca ofertas na Shopee Affiliate Open API (GraphQL) e grava em public.ofertas.
// Secrets: SHOPEE_APP_ID, SHOPEE_SECRET (painel affiliate.shopee.com.br > Open API)
import { admin, autorizar, cors, json, lerConfig, montarTexto } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";
import { buscasDoDia } from "../_shared/nichos.ts";

const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

async function sha256(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function shopee(query: string, variables: Record<string, unknown>) {
  const appId = Deno.env.get("SHOPEE_APP_ID"), secret = Deno.env.get("SHOPEE_SECRET");
  if (!appId || !secret) throw new Error("Shopee ainda sem credenciais (SHOPEE_APP_ID e SHOPEE_SECRET) — aguardando aprovação da Open API");
  const payload = JSON.stringify({ query, variables });
  const ts = Math.floor(Date.now() / 1000);
  const sig = await sha256(`${appId}${ts}${payload}${secret}`);
  const r = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${sig}` },
    body: payload,
  });
  const j = await r.json();
  if (j.errors?.length) throw new Error("Shopee: " + JSON.stringify(j.errors));
  return j.data;
}

const QUERY = `query ($keyword: String, $page: Int, $limit: Int, $sortType: Int) {
  productOfferV2(keyword: $keyword, page: $page, limit: $limit, sortType: $sortType) {
    nodes { itemId productName priceMin priceMax priceDiscountRate commissionRate sales ratingStar imageUrl shopName productLink offerLink }
  }
}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  try {
    const body = await req.json().catch(() => ({}));
    const cfg = await lerConfig(db);
    const buscas = await buscasDoDia(db, cfg, body.nicho_id);
    const palavras = buscas.map((b) => b.palavra);
    const porPalavra = Number(cfg.ofertas_por_palavra ?? 10);
    const descMin = Number(cfg.desconto_minimo ?? 0);
    let gravadas = 0;

    const falhas: string[] = [];
    for (const { nicho, palavra: keyword } of buscas) {
      // sortType 2 = mais vendidos. A Shopee às vezes devolve "System Error" (10000): tenta 2 vezes e segue
      let data: any = null;
      for (let tentativa = 1; tentativa <= 2 && !data; tentativa++) {
        try { data = await shopee(QUERY, { keyword, page: 1, limit: 20, sortType: 2 }); }
        catch (e) {
          if (String((e as Error)?.message).includes("sem credenciais")) throw e;
          if (tentativa === 2) { falhas.push(keyword); console.error("Shopee", keyword, e); }
          else await new Promise((r) => setTimeout(r, 1500));
        }
      }
      if (!data) continue;
      const linhas = (data?.productOfferV2?.nodes ?? [])
        .map((n: any) => {
          const preco = Number(n.priceMin);
          const desc = Number(n.priceDiscountRate ?? 0); // % de desconto informado pela Shopee
          const original = desc > 0 && desc < 100 ? Math.round((preco / (1 - desc / 100)) * 100) / 100 : null;
          const o: Record<string, any> = {
            plataforma: "shopee", id_externo: String(n.itemId), titulo: n.productName,
            preco, preco_original: original,
            comissao_pct: n.commissionRate != null ? Number(n.commissionRate) * 100 : null,
            vendas: n.sales ?? null, avaliacao: n.ratingStar ? Number(n.ratingStar) : null,
            loja: n.shopName, imagem_url: n.imageUrl, link_produto: n.productLink,
            link_afiliado: n.offerLink, origem: "api", nicho,
          };
          o.texto = montarTexto(cfg.modelo_texto ?? "{titulo}\n{de_por}\n{link}", o);
          return { o, desc };
        })
        .filter((x: any) => x.desc >= descMin)
        .sort((a: any, b: any) => b.desc - a.desc)
        .slice(0, porPalavra)
        .map((x: any) => x.o);

      if (linhas.length) {
        // não sobrescreve status/texto de ofertas já revisadas: ignora duplicadas
        const { error, count } = await db.from("ofertas")
          .upsert(linhas, { onConflict: "plataforma,id_externo", ignoreDuplicates: true, count: "exact" });
        if (error) throw error;
        gravadas += count ?? 0;
      }
    }
    if (falhas.length === palavras.length && palavras.length) throw new Error("A Shopee não respondeu a nenhuma palavra-chave (System Error). Tente mais tarde.");
    await registrar(db, "Garimpeiro", `Trouxe ${gravadas} oferta(s) nova(s) da Shopee`,
      `${palavras.length - falhas.length} de ${palavras.length} palavra(s)-chave pesquisada(s)` + (falhas.length ? ` · a Shopee falhou em: ${falhas.join(", ")}` : ""));
    return json({ ok: true, loja: "shopee", novas: gravadas, falhas });
  } catch (e) {
    const msg = String(e?.message ?? e);
    await registrar(db, "Garimpeiro", "Não conseguiu buscar na Shopee", msg);
    return json({ ok: false, loja: "shopee", erro: msg }, 200);
  }
});

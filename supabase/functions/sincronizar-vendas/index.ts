// Sincroniza as vendas (conversões) da Shopee Affiliate Open API para public.vendas.
// Roda todo dia de madrugada e pelo botão "Atualizar vendas" do painel.
import { admin, autorizar, cors, json } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";

const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

async function sha256(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function shopee(query: string, variables: Record<string, unknown>) {
  const appId = Deno.env.get("SHOPEE_APP_ID"), secret = Deno.env.get("SHOPEE_SECRET");
  if (!appId || !secret) throw new Error("Shopee sem credenciais");
  const payload = JSON.stringify({ query, variables });
  const ts = Math.floor(Date.now() / 1000);
  const sig = await sha256(`${appId}${ts}${payload}${secret}`);
  const r = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${sig}` },
    body: payload,
  });
  const j = await r.json();
  if (j.errors?.length) throw new Error("Shopee: " + JSON.stringify(j.errors).slice(0, 900));
  return j.data;
}

// A Shopee rejeita variáveis com tipo Int64: os valores vão direto na consulta
const consulta = (start: number, end: number, scrollId: string | null) => `{
  conversionReport(purchaseTimeStart: ${start}, purchaseTimeEnd: ${end}, limit: 500${scrollId ? `, scrollId: ${JSON.stringify(scrollId)}` : ""}) {
    nodes {
      purchaseTime clickTime conversionId totalCommission
      orders { orderId orderStatus
        items { itemId itemName itemPrice qty itemTotalCommission displayItemStatus imageUrl }
      }
    }
    pageInfo { hasNextPage scrollId }
  }
}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);
  const body = await req.json().catch(() => ({}));
  const dias = Math.min(Number(body.dias ?? 30), 90);
  const end = Math.floor(Date.now() / 1000), start = end - dias * 86400;

  try {
    let scrollId: string | null = null, paginas = 0;
    const linhas: Record<string, unknown>[] = [];
    do {
      const data = await shopee(consulta(start, end, scrollId), {});
      const rep = data?.conversionReport;
      for (const n of rep?.nodes ?? []) {
        for (const o of n.orders ?? []) {
          for (const it of o.items ?? []) {
            linhas.push({
              plataforma: "shopee", pedido_id: String(o.orderId), item_id: String(it.itemId),
              produto: it.itemName, imagem_url: it.imageUrl ?? null,
              quantidade: Number(it.qty ?? 1), valor_compra: Number(it.itemPrice ?? 0) * Number(it.qty ?? 1),
              comissao: Number(it.itemTotalCommission ?? 0),
              status: String(it.displayItemStatus ?? o.orderStatus ?? ""),
              data_compra: n.purchaseTime ? new Date(Number(n.purchaseTime) * 1000).toISOString() : null,
              data_clique: n.clickTime ? new Date(Number(n.clickTime) * 1000).toISOString() : null,
              origem: "api",
            });
          }
        }
      }
      scrollId = rep?.pageInfo?.hasNextPage ? rep.pageInfo.scrollId : null;
      paginas++;
    } while (scrollId && paginas < 20);

    if (linhas.length) {
      const { error } = await db.from("vendas").upsert(linhas, { onConflict: "plataforma,pedido_id,item_id" });
      if (error) throw error;
    }
    await registrar(db, "Gerente", "Atualizou as vendas da Shopee", `${linhas.length} item(ns) vendido(s) nos últimos ${dias} dias`);
    return json({ ok: true, itens: linhas.length });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    return json({ ok: false, erro: msg }, 200);
  }
});

// Gera (ou regenera) o texto de uma oferta. Com ANTHROPIC_API_KEY usa IA; sem ela, usa o modelo fixo.
import { admin, autorizar, cors, json, lerConfig, montarTexto } from "../_shared/comum.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  const { oferta_id, usar_ia } = await req.json();
  const { data: o } = await db.from("ofertas").select("*").eq("id", oferta_id).single();
  if (!o) return json({ erro: "oferta não encontrada" }, 404);
  const cfg = await lerConfig(db);
  let texto = montarTexto(cfg.modelo_texto, o);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (usar_ia && key) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("ANTHROPIC_MODEL") ?? "claude-haiku-5-5",
        max_tokens: 400,
        messages: [{
          role: "user",
          content: `Reescreva esta oferta para um grupo de promoções no WhatsApp, em português do Brasil.
Regras: no máximo 6 linhas; use *negrito* do WhatsApp; 1 a 3 emojis; não invente preço, desconto, cupom ou característica que não esteja no texto; mantenha o link exatamente igual, numa linha própria; termine com "_Preço sujeito a alteração._". Responda só com o texto final.

${texto}`,
        }],
      }),
    });
    const j = await r.json();
    const novo = j?.content?.[0]?.text?.trim();
    const link = o.link_afiliado || o.link_produto;
    if (novo && (!link || novo.includes(link))) texto = novo; // só aceita se o link foi preservado
  }

  await db.from("ofertas").update({ texto }).eq("id", oferta_id);
  return json({ ok: true, texto });
});

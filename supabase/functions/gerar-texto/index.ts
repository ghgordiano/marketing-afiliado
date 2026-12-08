// Gera (ou regenera) o texto de uma oferta. Com ANTHROPIC_API_KEY o Redator usa IA; sem ela, usa o modelo fixo.
import { admin, autorizar, cors, json, lerConfig, montarTexto } from "../_shared/comum.ts";
import { perguntarTexto, REGRAS_REDATOR, temIA } from "../_shared/ia.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  const { oferta_id, usar_ia } = await req.json();
  const { data: o } = await db.from("ofertas").select("*").eq("id", oferta_id).single();
  if (!o) return json({ erro: "oferta não encontrada" }, 404);
  const cfg = await lerConfig(db);
  let texto = montarTexto(cfg.modelo_texto, o);

  if (usar_ia) {
    if (!temIA()) return json({ erro: "A IA ainda não está ligada: falta a chave ANTHROPIC_API_KEY no Supabase" }, 400);
    try {
      const novo = await perguntarTexto(REGRAS_REDATOR, texto);
      const link = o.link_afiliado || o.link_produto;
      if (novo && (!link || novo.includes(link))) texto = novo; // só aceita se o link foi preservado
    } catch (e) {
      return json({ erro: "Falha ao gerar com IA: " + String((e as Error)?.message ?? e) }, 502);
    }
  }

  await db.from("ofertas").update({ texto, texto_ia: !!usar_ia }).eq("id", oferta_id);
  return json({ ok: true, texto });
});

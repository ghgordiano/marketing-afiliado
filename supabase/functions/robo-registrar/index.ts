// O robô do WhatsApp (Evolution API) avisa o endereço onde está rodando.
// Usado quando ele roda no computador do usuário atrás de um túnel da Cloudflare, cujo endereço muda a cada início.
// Autenticação: o cabeçalho "x-robo-chave" precisa ser igual ao secret EVOLUTION_APIKEY.
import { admin, cors, json } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const chave = Deno.env.get("EVOLUTION_APIKEY");
  if (!chave) return json({ ok: false, erro: "Falta o secret EVOLUTION_APIKEY no Supabase" }, 400);
  if (req.headers.get("x-robo-chave") !== chave) return json({ ok: false, erro: "chave do robô não confere" }, 401);

  const db = admin();
  const body = await req.json().catch(() => ({}));
  if (body.desligar) {
    await db.from("segredos").delete().eq("chave", "evolution_url");
    await registrar(db, "Publicador", "Robô do WhatsApp desligado", "O computador avisou que o robô parou.");
    return json({ ok: true });
  }
  const url = String(body.url ?? "").trim().replace(/\/$/, "");
  if (!/^https:\/\/[a-z0-9-]+\.(trycloudflare\.com|sslip\.io)$/i.test(url)) return json({ ok: false, erro: "endereço inválido" }, 400);

  // confere se o robô responde nesse endereço antes de guardar
  try {
    const r = await fetch(url, { headers: { apikey: chave } });
    if (!r.ok) throw new Error(String(r.status));
  } catch (e) {
    return json({ ok: false, erro: "o robô não respondeu nesse endereço: " + (e as Error).message }, 400);
  }
  await db.from("segredos").upsert({ chave: "evolution_url", valor: url });
  await registrar(db, "Publicador", "Robô do WhatsApp ligado", "Rodando no computador do diretor");
  return json({ ok: true });
});

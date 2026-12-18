// Conecta a conta do Mercado Livre ao robô (OAuth).
// POST (painel, logado) -> devolve a URL de autorização do ML.
// GET ?code=&state= (volta do ML) -> troca o code por token, guarda o refresh_token e volta ao painel.
import { admin, autorizar, cors, json } from "../_shared/comum.ts";
import { ML_REDIRECT, tokenML } from "../_shared/ml.ts";

const PAINEL = Deno.env.get("PAINEL_URL") ?? "https://ghgordiano.github.io/marketing-afiliado/";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();

  if (req.method === "POST") {
    if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);
    const id = Deno.env.get("ML_CLIENT_ID");
    if (!id) return json({ erro: "Falta salvar ML_CLIENT_ID e ML_CLIENT_SECRET nos secrets do Supabase" }, 400);
    const state = crypto.randomUUID();
    await db.from("segredos").upsert({ chave: "ml_state", valor: state });
    const url = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${id}` +
      `&redirect_uri=${encodeURIComponent(ML_REDIRECT)}&state=${state}`;
    return json({ url });
  }

  const u = new URL(req.url);
  const code = u.searchParams.get("code"), state = u.searchParams.get("state");
  const { data: s } = await db.from("segredos").select("valor").eq("chave", "ml_state").maybeSingle();
  let resultado = "ok";
  if (!code || !state || state !== s?.valor) resultado = "invalido";
  else {
    try {
      const tok = await tokenML(db, code);
      await db.from("segredos").delete().eq("chave", "ml_state");
      const { data: rf } = await db.from("segredos").select("chave").eq("chave", "ml_refresh").maybeSingle();
      resultado = !tok ? "erro" : rf ? "ok" : "sem_renovacao";
    } catch (e) {
      console.error(e);
      resultado = "erro&motivo=" + encodeURIComponent(String((e as Error)?.message ?? e).slice(0, 160));
    }
  }
  return Response.redirect(`${PAINEL}?ml=${resultado}`, 302);
});

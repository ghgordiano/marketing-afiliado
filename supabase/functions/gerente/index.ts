// Gerente: fecha o dia com um relatório para o diretor (todo dia às 21h30, Brasília).
import { admin, autorizar, cors, json, lerConfig } from "../_shared/comum.ts";
import { perguntarTexto, registrar, temIA } from "../_shared/ia.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  const cfg = await lerConfig(db);
  const inicio = new Date(); inicio.setUTCHours(3, 0, 0, 0);
  if (inicio > new Date()) inicio.setUTCDate(inicio.getUTCDate() - 1);
  const desde = inicio.toISOString();
  const conta = async (q: any) => (await q).count ?? 0;

  const n = {
    coletadas: await conta(db.from("ofertas").select("id", { count: "exact", head: true }).gte("criado_em", desde)),
    avaliadas: await conta(db.from("ofertas").select("id", { count: "exact", head: true }).gte("curado_em", desde)),
    aprovadas_diretor: await conta(db.from("ofertas").select("id", { count: "exact", head: true }).eq("decisao", "usuario").in("status", ["aprovada", "enviada"]).gte("decidido_em", desde)),
    descartadas: await conta(db.from("ofertas").select("id", { count: "exact", head: true }).eq("status", "descartada").gte("decidido_em", desde)),
    aprovadas_piloto: await conta(db.from("ofertas").select("id", { count: "exact", head: true }).eq("decisao", "piloto").gte("decidido_em", desde)),
    enviadas: await conta(db.from("disparos").select("id", { count: "exact", head: true }).eq("status", "enviado").gte("enviado_em", desde)),
    erros: await conta(db.from("disparos").select("id", { count: "exact", head: true }).eq("status", "erro").gte("criado_em", desde)),
    esperando: await conta(db.from("ofertas").select("id", { count: "exact", head: true }).eq("status", "nova")),
  };
  const { data: desemp } = await db.rpc("desempenho_curador");
  const total = desemp?.total ?? 0, acertos = desemp?.acertos ?? 0;
  const taxa = total ? Math.round((acertos / total) * 100) : null;

  let texto = `Coletadas: ${n.coletadas} · Avaliadas: ${n.avaliadas} · Aprovadas pelo senhor: ${n.aprovadas_diretor}` +
    ` · Pelo piloto: ${n.aprovadas_piloto} · Descartadas: ${n.descartadas} · Enviadas: ${n.enviadas}` +
    ` · Erros de envio: ${n.erros} · Esperando escolha: ${n.esperando}` +
    (taxa != null ? ` · Concordância do Curador com o senhor: ${taxa}% (${acertos}/${total})` : "");

  if (temIA()) {
    try {
      texto = await perguntarTexto(
        `Você é o Gerente de uma pequena operação de ofertas de afiliado no WhatsApp e escreve o fechamento do dia para o dono, a quem chama de "senhor".
Escreva em português, no máximo 5 frases curtas: o que aconteceu, um ponto de atenção (se houver) e uma sugestão prática para amanhã.
Use só os números fornecidos; não invente dados. Modo atual: ${cfg.modo_autonomia === "automatico" ? "piloto automático" : "o diretor aprova tudo"}.
Se a concordância do Curador for de 85% ou mais com pelo menos 30 decisões, sugira ligar o piloto automático.`,
        JSON.stringify({ ...n, concordancia_curador: taxa, decisoes_avaliadas: total }));
    } catch (e) { console.error("Gerente:", e); }
  }
  await registrar(db, "Gerente", "Relatório do dia", texto);
  return json({ ok: true, relatorio: texto });
});

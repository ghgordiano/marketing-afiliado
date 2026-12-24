// Fila do "robô leve": o programa no computador do diretor (Node.js + Baileys) consulta esta função a cada minuto.
// Não precisa de túnel nem de porta aberta: é o robô que pergunta "tem oferta para enviar?" e depois avisa o resultado.
// Autenticação: cabeçalho "x-robo-chave" igual ao secret ROBO_CHAVE.
// Ações (POST { acao }): "proxima", "resultado", "grupos", "status".
import { admin, cors, json, lerConfig } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";

const horaSP = () => Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const chave = Deno.env.get("ROBO_CHAVE");
  if (!chave) return json({ ok: false, erro: "Falta o secret ROBO_CHAVE no Supabase" }, 400);
  if (req.headers.get("x-robo-chave") !== chave) return json({ ok: false, erro: "chave do robô não confere" }, 401);

  const db = admin();
  const body = await req.json().catch(() => ({}));
  await db.from("segredos").upsert({ chave: "robo_visto", valor: new Date().toISOString() });

  if (body.acao === "status") {
    const novo = body.conectado ? `conectado${body.numero ? ":" + body.numero : ""}` : "desconectado";
    const { data: ant } = await db.from("segredos").select("valor").eq("chave", "robo_status").maybeSingle();
    await db.from("segredos").upsert({ chave: "robo_status", valor: novo });
    if (ant?.valor !== novo) {
      await registrar(db, "Publicador", body.conectado ? "Robô do WhatsApp conectado" : "Robô do WhatsApp desconectado",
        body.conectado ? "Rodando no computador do diretor" : (body.motivo ?? null));
    }
    return json({ ok: true });
  }

  if (body.acao === "grupos") {
    const lista = (body.grupos ?? []).slice(0, 500).map((g: any) => ({
      jid: String(g.jid), nome: String(g.nome ?? g.jid).slice(0, 200), tipo: g.tipo === "canal" ? "canal" : "grupo",
      admin: g.admin ?? null, atualizado_em: new Date().toISOString(),
    })).filter((g: any) => /@(g\.us|newsletter)$/.test(g.jid));
    if (lista.length) await db.from("robo_grupos").upsert(lista);
    return json({ ok: true, total: lista.length });
  }

  if (body.acao === "resultado") {
    const { data: it } = await db.from("disparos").select("id, oferta_id, destino_id, tentativas, destinos(nome), ofertas(titulo)").eq("id", body.id).maybeSingle();
    if (!it) return json({ ok: false, erro: "envio não encontrado" }, 404);
    const d: any = it.destinos, of: any = it.ofertas;
    if (body.jid_resolvido) await db.from("destinos").update({ jid: body.jid_resolvido }).eq("id", it.destino_id);
    if (body.ok) {
      await db.from("disparos").update({ status: "enviado", enviado_em: new Date().toISOString(), erro: null }).eq("id", it.id);
      await db.from("ofertas").update({ status: "enviada" }).eq("id", it.oferta_id);
      await registrar(db, "Publicador", `Enviou "${of?.titulo ?? "oferta"}"`, `Para ${d?.nome ?? "destino"}`);
    } else {
      const msg = String(body.erro ?? "erro desconhecido").slice(0, 500);
      const desistiu = it.tentativas >= 3;
      await db.from("disparos").update({ status: desistiu ? "erro" : "pendente", erro: msg }).eq("id", it.id);
      if (desistiu) await registrar(db, "Publicador", `Não conseguiu enviar "${of?.titulo ?? "oferta"}"`, msg);
    }
    return json({ ok: true });
  }

  // acao "proxima": entrega o próximo envio, respeitando horário, limite diário, intervalo e o Revisor
  const cfg = await lerConfig(db);
  const urgente = await db.from("disparos").select("id").eq("status", "pendente").eq("urgente", true).limit(1).maybeSingle();
  const temUrgente = !!urgente.data;
  if (!temUrgente) {
    const j = cfg.janela_envio ?? { inicio: 0, fim: 24 };
    const h = horaSP();
    if (h < j.inicio || h >= j.fim) return json({ ok: true, motivo: "fora da janela de envio" });
    const inicioDia = new Date(); inicioDia.setUTCHours(3, 0, 0, 0);
    if (inicioDia > new Date()) inicioDia.setUTCDate(inicioDia.getUTCDate() - 1);
    const { count } = await db.from("disparos").select("id", { count: "exact", head: true }).eq("status", "enviado").gte("enviado_em", inicioDia.toISOString());
    if ((count ?? 0) >= Number(cfg.limite_diario ?? 40)) return json({ ok: true, motivo: "limite diário atingido" });
    const { data: ult } = await db.from("disparos").select("enviado_em").eq("status", "enviado").order("enviado_em", { ascending: false }).limit(1).maybeSingle();
    if (ult?.enviado_em && Date.now() - new Date(ult.enviado_em).getTime() < Number(cfg.intervalo_minutos ?? 5) * 60_000)
      return json({ ok: true, motivo: "aguardando intervalo" });
  }

  let q = db.from("disparos").select("id, texto, imagem_url, oferta_id, destino_id, tentativas, destinos(nome, jid, ativo), ofertas(titulo, plataforma, id_externo)")
    .eq("status", "pendente").lte("agendado_para", new Date().toISOString());
  if (temUrgente) q = q.eq("urgente", true);
  const { data: item } = await q.order("agendado_para").limit(1).maybeSingle();
  if (!item) return json({ ok: true, motivo: "fila vazia" });

  const { data: trava } = await db.from("disparos").update({ status: "enviando", tentativas: item.tentativas + 1, urgente: false })
    .eq("id", item.id).eq("status", "pendente").select("id");
  if (!trava?.length) return json({ ok: true, motivo: "item já em envio" });
  const d: any = item.destinos, of: any = item.ofertas;

  const dias = Number(cfg.repeticao_dias ?? 7);
  if (of?.id_externo && dias > 0) {
    const desde = new Date(Date.now() - dias * 86400_000).toISOString();
    const { data: iguais } = await db.from("ofertas").select("id").eq("plataforma", of.plataforma).eq("id_externo", of.id_externo);
    const { count } = await db.from("disparos").select("id", { count: "exact", head: true })
      .in("oferta_id", (iguais ?? []).map((x: any) => x.id)).eq("destino_id", item.destino_id).eq("status", "enviado").gte("enviado_em", desde);
    if ((count ?? 0) > 0) {
      const motivo = `Barrado pelo Revisor: este produto já foi enviado para "${d?.nome}" nos últimos ${dias} dias`;
      await db.from("disparos").update({ status: "cancelado", erro: motivo }).eq("id", item.id);
      await registrar(db, "Revisor", `Barrou "${of.titulo}"`, motivo);
      return json({ ok: true, motivo });
    }
  }
  if (!d?.ativo) {
    await db.from("disparos").update({ status: "cancelado", erro: "destino inativo" }).eq("id", item.id);
    return json({ ok: true, motivo: "destino inativo" });
  }
  return json({ ok: true, item: { id: item.id, jid: d.jid, texto: item.texto, imagem_url: item.imagem_url } });
});

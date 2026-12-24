// Robô de disparo: pega o próximo item da fila e envia ao WhatsApp via Evolution API.
// Chamado a cada minuto pelo pg_cron, ou pelo painel ({ disparo_id } para "enviar agora").
// Secrets: EVOLUTION_APIKEY, EVOLUTION_INSTANCIA (padrão "topofertas") e EVOLUTION_URL.
// Quando o robô roda no computador do usuário (túnel da Cloudflare), o endereço muda a cada início:
// o script local avisa a função robo-registrar, que guarda o endereço em segredos.evolution_url (tem prioridade).
import { admin, autorizar, cors, json, lerConfig } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";

let urlRobo: string | null = null;
async function enviar(jid: string, texto: string, imagem?: string | null) {
  const urlBase = urlRobo ?? Deno.env.get("EVOLUTION_URL");
  if (!urlBase) throw new Error("Robô do WhatsApp desligado ou não configurado (ligue o robô no computador)");
  const base = urlBase.replace(/\/$/, "");
  const inst = Deno.env.get("EVOLUTION_INSTANCIA") ?? "topofertas";
  const headers = { "Content-Type": "application/json", apikey: Deno.env.get("EVOLUTION_APIKEY")! };
  const [rota, corpo] = imagem
    ? [`message/sendMedia/${inst}`, { number: jid, mediatype: "image", media: imagem, caption: texto }]
    : [`message/sendText/${inst}`, { number: jid, text: texto }];
  const r = await fetch(`${base}/${rota}`, { method: "POST", headers, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`Evolution ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

function horaSP() {
  return Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);

  const body = await req.json().catch(() => ({}));
  const cfg = await lerConfig(db);
  const manual = !!body.disparo_id;
  const { data: rob } = await db.from("segredos").select("valor").eq("chave", "evolution_url").maybeSingle();
  urlRobo = rob?.valor ?? null;
  // Sem Evolution configurada: quem envia é o "robô leve" do computador (função robo-fila), que consulta a fila sozinho.
  if (!urlRobo && !Deno.env.get("EVOLUTION_URL")) {
    if (manual) {
      await db.from("disparos").update({ urgente: true, agendado_para: new Date().toISOString() }).eq("id", body.disparo_id).eq("status", "pendente");
      return json({ ok: true, motivo: "O robô do computador envia em até 1 minuto (se estiver ligado)" });
    }
    return json({ ok: true, motivo: "a fila é atendida pelo robô do computador" });
  }

  if (!manual) {
    const j = cfg.janela_envio ?? { inicio: 0, fim: 24 };
    const h = horaSP();
    if (h < j.inicio || h >= j.fim) return json({ ok: true, motivo: "fora da janela de envio" });

    const inicioDia = new Date(); inicioDia.setUTCHours(3, 0, 0, 0); // 00h em São Paulo
    if (inicioDia > new Date()) inicioDia.setUTCDate(inicioDia.getUTCDate() - 1);
    const { count } = await db.from("disparos").select("id", { count: "exact", head: true })
      .eq("status", "enviado").gte("enviado_em", inicioDia.toISOString());
    if ((count ?? 0) >= Number(cfg.limite_diario ?? 40)) return json({ ok: true, motivo: "limite diário atingido" });

    const { data: ult } = await db.from("disparos").select("enviado_em").eq("status", "enviado")
      .order("enviado_em", { ascending: false }).limit(1).maybeSingle();
    const gap = Number(cfg.intervalo_minutos ?? 5) * 60_000;
    if (ult?.enviado_em && Date.now() - new Date(ult.enviado_em).getTime() < gap)
      return json({ ok: true, motivo: "aguardando intervalo" });
  }

  let q = db.from("disparos").select("id, texto, imagem_url, oferta_id, destino_id, tentativas, destinos(nome, jid, ativo), ofertas(titulo, plataforma, id_externo)")
    .eq("status", "pendente");
  q = manual ? q.eq("id", body.disparo_id) : q.lte("agendado_para", new Date().toISOString())
    .order("agendado_para").limit(1);
  const { data: item } = await q.maybeSingle();
  if (!item) return json({ ok: true, motivo: "fila vazia" });

  // trava o item (evita envio duplo se duas execuções coincidirem)
  const { data: trava } = await db.from("disparos").update({ status: "enviando", tentativas: item.tentativas + 1 })
    .eq("id", item.id).eq("status", "pendente").select("id");
  if (!trava?.length) return json({ ok: true, motivo: "item já em envio" });

  const d: any = item.destinos, of: any = item.ofertas;

  // Revisor de qualidade: barra repetição do mesmo produto no mesmo destino
  const dias = Number(cfg.repeticao_dias ?? 7);
  if (of?.id_externo && dias > 0) {
    const desde = new Date(Date.now() - dias * 86400_000).toISOString();
    const { data: iguais } = await db.from("ofertas").select("id")
      .eq("plataforma", of.plataforma).eq("id_externo", of.id_externo);
    const ids = (iguais ?? []).map((x: any) => x.id);
    const { count } = await db.from("disparos").select("id", { count: "exact", head: true })
      .in("oferta_id", ids).eq("destino_id", item.destino_id).eq("status", "enviado").gte("enviado_em", desde);
    if ((count ?? 0) > 0) {
      const motivo = `Barrado pelo Revisor: este produto já foi enviado para "${d?.nome}" nos últimos ${dias} dias`;
      await db.from("disparos").update({ status: "cancelado", erro: motivo }).eq("id", item.id);
      await registrar(db, "Revisor", `Barrou "${of.titulo}"`, motivo);
      return json({ ok: true, motivo });
    }
  }

  try {
    if (!d?.ativo) throw new Error("destino inativo");
    await enviar(d.jid, item.texto, item.imagem_url);
    await db.from("disparos").update({ status: "enviado", enviado_em: new Date().toISOString(), erro: null }).eq("id", item.id);
    await db.from("ofertas").update({ status: "enviada" }).eq("id", item.oferta_id);
    await registrar(db, "Publicador", `Enviou "${of?.titulo ?? "oferta"}"`, `Para ${d.nome}`);
    return json({ ok: true, enviado: item.id });
  } catch (e) {
    const msg = String(e?.message ?? e);
    // até 3 tentativas, depois fica como erro
    const desistiu = item.tentativas + 1 >= 3;
    await db.from("disparos").update({ status: desistiu ? "erro" : "pendente", erro: msg }).eq("id", item.id);
    if (desistiu) await registrar(db, "Publicador", `Não conseguiu enviar "${of?.titulo ?? "oferta"}"`, msg);
    return json({ erro: msg }, 500);
  }
});

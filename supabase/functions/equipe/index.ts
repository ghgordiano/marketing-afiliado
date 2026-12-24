// A equipe trabalhando em sequência: Curador -> Redator -> Homem de confiança (Renato Augusto).
// Chamada pelo pg_cron (de hora em hora, 07h–22h) e pelo botão "Rodar equipe agora" do painel.
import { admin, autorizar, cors, json, lerConfig } from "../_shared/comum.ts";
import { perguntarJSON, perguntarTexto, registrar, REGRAS_REDATOR, temIA } from "../_shared/ia.ts";

const LOTE_CURADOR = 100;
const LOTE_REDATOR = 10;

type Avaliacao = { id: string; nota: number; motivo: string };

async function curador(db: any, cfg: Record<string, any>) {
  const { data: novas } = await db.from("ofertas")
    .select("id, plataforma, titulo, preco, preco_original, desconto_pct, comissao_pct, vendas, avaliacao, loja, score, link_afiliado, nicho")
    .eq("status", "nova").is("nota_ia", null).order("score", { ascending: false }).limit(LOTE_CURADOR);
  if (!novas?.length) return 0;

  let avaliacoes: Avaliacao[];
  if (temIA()) {
    // Histórico das decisões do diretor: é assim que o Curador aprende o gosto do grupo
    const { data: hist } = await db.from("ofertas")
      .select("titulo, preco, desconto_pct, plataforma, status")
      .eq("decisao", "usuario").order("decidido_em", { ascending: false }).limit(40);
    const historico = (hist ?? []).map((h: any) =>
      `- ${h.status === "descartada" ? "DESCARTOU" : "APROVOU"}: ${h.titulo} (R$ ${h.preco}, ${Math.round(h.desconto_pct)}% off, ${h.plataforma})`).join("\n");

    const sistema = `Você é o Curador de um grupo de ofertas de afiliado no WhatsApp.
Perfil do grupo: ${cfg.nicho ?? "ofertas variadas"}.
Dê a cada oferta uma nota de 0 a 100 para "vale a pena publicar no grupo", considerando: desconto real, preço final atraente, apelo do produto para o perfil do grupo, reputação (vendas, avaliação) e comissão.
Desconfie de descontos inflados (preço "de" irreal) e de produtos genéricos sem avaliação.
${historico ? `Decisões recentes do dono do grupo (aprenda o gosto dele):\n${historico}` : "Ainda não há decisões do dono do grupo; use bom senso."}
O motivo deve ter uma frase curta, em português, citando o fator decisivo.`;

    const pedido = "Avalie estas ofertas:\n" + novas.map((o: any) =>
      `id=${o.id} | ${o.plataforma}${o.nicho ? ` | nicho ${o.nicho}` : ""} | ${o.titulo} | por R$ ${o.preco}${o.preco_original ? ` (de R$ ${o.preco_original}, ${Math.round(o.desconto_pct)}% off)` : ""}` +
      `${o.comissao_pct != null ? ` | comissão ${o.comissao_pct}%` : ""}${o.vendas != null ? ` | ${o.vendas} vendas` : ""}${o.avaliacao ? ` | nota ${o.avaliacao}` : ""}`).join("\n");

    const r = await perguntarJSON<{ avaliacoes: Avaliacao[] }>(sistema, pedido, {
      type: "object",
      properties: {
        avaliacoes: {
          type: "array",
          items: {
            type: "object",
            properties: { id: { type: "string" }, nota: { type: "integer" }, motivo: { type: "string" } },
            required: ["id", "nota", "motivo"],
            additionalProperties: false,
          },
        },
      },
      required: ["avaliacoes"],
      additionalProperties: false,
    });
    const validos = new Set(novas.map((o: any) => o.id));
    avaliacoes = r.avaliacoes.filter((a) => validos.has(a.id));
  } else {
    // Sem IA: nota automática = desconto (peso 50) + comissão (20) + vendas (20) + avaliação (10).
    // Lojas que não informam comissão, vendas ou avaliação (Nike, Mercado Livre) não perdem esses pontos:
    // a nota é calculada só com os fatores disponíveis, na mesma proporção (0 a 100).
    avaliacoes = novas.map((o: any) => {
      let pontos = Math.min(50, Number(o.desconto_pct ?? 0) * 0.625), peso = 50;
      const partes = [`${Math.round(Number(o.desconto_pct ?? 0))}% de desconto`];
      if (o.comissao_pct != null) {
        pontos += Math.min(20, (Math.min(Number(o.comissao_pct), 15) / 15) * 20); peso += 20;
        partes.push(`comissão de ${Number(o.comissao_pct).toFixed(0)}%`);
      }
      if (o.vendas != null) {
        pontos += Math.min(20, (Math.log10(Number(o.vendas) + 1) / 4) * 20); peso += 20;
        partes.push(`${o.vendas} vendas`);
      }
      if (o.avaliacao) {
        pontos += Math.max(0, Math.min(10, ((Number(o.avaliacao) - 3.5) / 1.5) * 10)); peso += 10;
        partes.push(`avaliação ${o.avaliacao}`);
      }
      const extra = peso < 100 ? " (a loja não informa vendas/avaliação; nota pelos dados disponíveis)" : "";
      return { id: o.id, nota: Math.round((pontos / peso) * 100), motivo: `Nota automática: ${partes.join(", ")}.${extra}` };
    });
  }

  for (const a of avaliacoes) {
    await db.from("ofertas").update({
      nota_ia: Math.max(0, Math.min(100, Math.round(a.nota))), motivo_ia: a.motivo, curado_em: new Date().toISOString(),
    }).eq("id", a.id);
  }
  const corte = Number(cfg.auto_nota_min ?? 80);
  const altas = avaliacoes.filter((a) => a.nota >= corte).length;
  await registrar(db, "Curador", `Avaliou ${avaliacoes.length} oferta(s)`,
    `${altas} com nota ${corte} ou mais${temIA() ? "" : " · sem IA: notas automáticas"}`);
  return avaliacoes.length;
}

async function redator(db: any, cfg: Record<string, any>) {
  if (!temIA()) return 0;
  const minimo = Math.max(40, Number(cfg.auto_nota_min ?? 80) - 30);
  const { data: lista } = await db.from("ofertas").select("id, texto, link_afiliado, link_produto")
    .eq("status", "nova").eq("texto_ia", false).gte("nota_ia", minimo)
    .order("nota_ia", { ascending: false }).limit(LOTE_REDATOR);
  let feitos = 0;
  for (const o of lista ?? []) {
    if (!o.texto) continue;
    try {
      const novo = await perguntarTexto(REGRAS_REDATOR, o.texto);
      const link = o.link_afiliado || o.link_produto;
      const ok = novo && (!link || novo.includes(link)); // só aceita se o link foi preservado
      await db.from("ofertas").update(ok ? { texto: novo, texto_ia: true } : { texto_ia: true }).eq("id", o.id);
      if (ok) feitos++;
    } catch (e) { console.error("Redator:", e); }
  }
  if (feitos) await registrar(db, "Redator", `Escreveu ${feitos} texto(s)`, "Para as ofertas mais bem avaliadas pelo Curador");
  return feitos;
}

// Renato Augusto, o "homem de confiança": escolhe sozinho as melhores ofertas do dia (padrão 5)
// e manda para a fila em horários espalhados (padrão 9h, 12h, 15h, 18h e 21h).
// Varia nicho, loja e produto, e trata como um só os "gêmeos" (mesmo produto em outra cor ou versão masculina/feminina).
const nomeBase = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\s+-\s+[^-]*$/, "")
  .replace(/\b(masculin[oa]|feminin[oa]|unissex|infantil|juvenil|adulto)\b/g, "")
  .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

async function piloto(db: any, cfg: Record<string, any>) {
  if (cfg.modo_autonomia !== "automatico") return 0;
  const inicio = new Date(); inicio.setUTCHours(3, 0, 0, 0); // 00h em Brasília
  if (inicio > new Date()) inicio.setUTCDate(inicio.getUTCDate() - 1);
  const { data: hoje } = await db.from("ofertas").select("titulo, nicho, plataforma")
    .eq("decisao", "piloto").gte("decidido_em", inicio.toISOString());
  const restante = Number(cfg.auto_max_dia ?? 5) - (hoje?.length ?? 0);
  if (restante <= 0) return 0;

  const { data: cand } = await db.from("ofertas").select("id, titulo, nota_ia, nicho, plataforma, id_externo, desconto_pct")
    .eq("status", "nova").gte("nota_ia", Number(cfg.auto_nota_min ?? 80))
    .gte("desconto_pct", Number(cfg.auto_desconto_min ?? 30)).not("link_afiliado", "is", null).not("texto", "is", null)
    .order("nota_ia", { ascending: false }).order("desconto_pct", { ascending: false }).limit(80);

  const porNicho: Record<string, number> = {}, porLoja: Record<string, number> = {};
  const bases = new Set<string>();
  for (const h of hoje ?? []) {
    porNicho[h.nicho ?? "-"] = (porNicho[h.nicho ?? "-"] ?? 0) + 1;
    porLoja[h.plataforma] = (porLoja[h.plataforma] ?? 0) + 1;
    bases.add(nomeBase(h.titulo ?? ""));
  }
  const vistos = new Set<string>();
  const escolhidas: any[] = [];
  // 1ª passada com variedade (até 2 por nicho e 3 por loja); 2ª completa se faltar. Gêmeos nunca.
  for (const rigido of [true, false]) {
    for (const o of cand ?? []) {
      if (escolhidas.length >= restante) break;
      const chave = `${o.plataforma}:${o.id_externo ?? o.id}`, base = nomeBase(o.titulo ?? "");
      if (vistos.has(chave) || bases.has(base) || escolhidas.includes(o)) continue;
      const n = o.nicho ?? "-";
      if (rigido && ((porNicho[n] ?? 0) >= 2 || (porLoja[o.plataforma] ?? 0) >= 3)) continue;
      vistos.add(chave); bases.add(base); escolhidas.push(o);
      porNicho[n] = (porNicho[n] ?? 0) + 1; porLoja[o.plataforma] = (porLoja[o.plataforma] ?? 0) + 1;
    }
  }

  // horários do dia (Brasília): a 1ª escolha do dia vai no 1º horário, a 2ª no 2º...; horário já passado = agora
  const horarios: number[] = Array.isArray(cfg.auto_horarios) && cfg.auto_horarios.length ? cfg.auto_horarios.map(Number) : [9, 12, 15, 18, 21];
  const quando = (k: number) => {
    const h = horarios[Math.min(k, horarios.length - 1)];
    const t = new Date(inicio.getTime() + h * 3600_000);
    return t > new Date() ? t : new Date();
  };

  let aprovadas = 0;
  for (const o of escolhidas) {
    const hora = quando((hoje?.length ?? 0) + aprovadas);
    await db.from("ofertas").update({ decisao: "piloto", decidido_em: new Date().toISOString() }).eq("id", o.id);
    const { error } = await db.rpc("enfileirar_oferta", { p_oferta: o.id, p_quando: hora.toISOString() });
    if (error) { await db.from("ofertas").update({ decisao: null }).eq("id", o.id); continue; }
    aprovadas++;
    const hBR = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(hora);
    await registrar(db, "Homem de confiança", `Escolheu "${o.titulo}"`, `Nota ${o.nota_ia} · ${Math.round(o.desconto_pct)}% off · sai por volta das ${hBR}`);
  }
  return aprovadas;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);
  const cfg = await lerConfig(db);
  const resultado: Record<string, unknown> = {};
  for (const [nome, etapa] of [["curador", curador], ["redator", redator], ["piloto", piloto]] as const) {
    try { resultado[nome] = await etapa(db, cfg); }
    catch (e) {
      const msg = String((e as Error)?.message ?? e);
      resultado[nome] = { erro: msg };
      await registrar(db, nome === "piloto" ? "Homem de confiança" : nome[0].toUpperCase() + nome.slice(1), "Encontrou um problema", msg);
    }
  }
  return json({ ok: true, ...resultado });
});

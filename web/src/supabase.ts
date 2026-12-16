import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
);

export type Plataforma = "shopee" | "mercadolivre" | "amazon" | "awin";
export type Oferta = {
  id: string; plataforma: Plataforma; id_externo: string | null;
  titulo: string; preco: number | null; preco_original: number | null; desconto_pct: number;
  comissao_pct: number | null; vendas: number | null; avaliacao: number | null; loja: string | null;
  imagem_url: string | null; link_produto: string | null; link_afiliado: string | null; cupom: string | null;
  texto: string | null; score: number; status: "nova" | "aprovada" | "enviada" | "descartada";
  origem: string; criado_em: string; nota_ia: number | null; motivo_ia: string | null; nicho: string | null;
  ig_status?: "fila" | "publicado" | "erro" | null;
  ig_imagem_url?: string | null;
  ig_legenda?: string | null;
  ig_erro?: string | null;
};
export type Destino = { id: string; nome: string; tipo: "grupo" | "canal"; jid: string; ativo: boolean };
export type Disparo = {
  id: string; oferta_id: string; destino_id: string; texto: string; agendado_para: string;
  status: "pendente" | "enviando" | "enviado" | "erro" | "cancelado"; erro: string | null; enviado_em: string | null;
  ofertas?: { titulo: string; plataforma: Plataforma } | null; destinos?: { nome: string; tipo: string } | null;
};

export async function chamarFuncao(nome: string, body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke(nome, { body });
  if (error) {
    let msg = error.message;
    try { msg = (await (error as { context: Response }).context.json()).erro ?? msg; } catch { /* sem corpo */ }
    throw new Error(msg);
  }
  return data;
}

export const brl = (v: number | null) =>
  v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const NOME_PLAT: Record<Plataforma, string> = { shopee: "Shopee", mercadolivre: "Mercado Livre", amazon: "Amazon", awin: "Nike" };

export function detectarPlataforma(url: string): Plataforma | null {
  if (/shopee\.com|shp\.ee|s\.shopee/i.test(url)) return "shopee";
  if (/mercadoli[vb]re|mlb|meli\.la/i.test(url)) return "mercadolivre";
  if (/amazon\.|amzn\.to/i.test(url)) return "amazon";
  return null;
}

/** Acrescenta a tag de associado da Amazon ao link (ex.: seutag-20) */
export function linkAmazon(url: string, tag: string) {
  try {
    const u = new URL(url);
    if (!/amazon\./i.test(u.hostname) || !tag) return url;
    u.searchParams.set("tag", tag);
    return u.toString();
  } catch { return url; }
}

/** Formata *negrito*, _itálico_ e ~riscado~ como o WhatsApp mostra */
export function whatsHtml(t: string) {
  const esc = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc
    .replace(/\*([^*\n]+)\*/g, "<b>$1</b>")
    .replace(/(^|\s)_([^_\n]+)_/g, "$1<i>$2</i>")
    .replace(/~([^~\n]+)~/g, "<s>$1</s>")
    .replace(/\n/g, "<br>");
}

/** Mesmo modelo usado nas Edge Functions, para pré-visualizar no navegador */
export function montarTexto(modelo: string, o: Partial<Oferta>): string {
  const p = o.preco != null ? Number(o.preco) : null, po = o.preco_original != null ? Number(o.preco_original) : null;
  const dePor = p && po && p < po
    ? `~De ${brl(po)}~\n💰 *Por ${brl(p)}* (${Math.round((1 - p / po) * 100)}% OFF)`
    : p ? `💰 *Por ${brl(p)}*` : "";
  return modelo
    .replaceAll("{titulo}", o.titulo ?? "")
    .replaceAll("{de_por}", dePor)
    .replaceAll("{cupom}", o.cupom ? `🎟️ Cupom: *${o.cupom}*` : "")
    .replaceAll("{loja}", o.loja ?? "")
    .replaceAll("{link}", o.link_afiliado || o.link_produto || "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

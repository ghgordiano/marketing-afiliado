// Acesso ao Claude para os agentes que precisam de julgamento (Curador, Redator, Gerente).
// Secret: ANTHROPIC_API_KEY. Modelo: ANTHROPIC_MODEL (padrão claude-opus-5-5).
import Anthropic from "npm:@anthropic-ai/sdk";
import { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const temIA = () => !!Deno.env.get("ANTHROPIC_API_KEY");
const MODELO = () => Deno.env.get("ANTHROPIC_MODEL") ?? "claude-opus-5-5";

let cliente: Anthropic | null = null;
const claude = () => (cliente ??= new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") }));

/** Pede ao Claude uma resposta que siga um JSON Schema e devolve o objeto já lido. */
export async function perguntarJSON<T>(sistema: string, pedido: string, schema: Record<string, unknown>): Promise<T> {
  const r = await claude().beta.messages.create({
    model: MODELO(),
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    system: sistema,
    messages: [{ role: "user", content: pedido }],
  } as any);
  if (r.stop_reason === "refusal") throw new Error("O modelo recusou a tarefa");
  if (r.stop_reason === "max_tokens") throw new Error("Resposta do modelo veio incompleta");
  const texto = r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  return JSON.parse(texto) as T;
}

/** Pede um texto livre ao Claude. */
export async function perguntarTexto(sistema: string, pedido: string): Promise<string> {
  const r = await claude().beta.messages.create({
    model: MODELO(),
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: sistema,
    messages: [{ role: "user", content: pedido }],
  } as any);
  if (r.stop_reason === "refusal") throw new Error("O modelo recusou a tarefa");
  return r.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
}

/** Registra uma ação na linha do tempo da equipe. */
export async function registrar(db: SupabaseClient, agente: string, acao: string, detalhe?: string) {
  await db.from("atividades").insert({ agente, acao, detalhe: detalhe ?? null });
}

export const REGRAS_REDATOR = `Você é o Redator de um grupo de promoções no WhatsApp, em português do Brasil.
Reescreva a oferta seguindo estas regras:
- no máximo 6 linhas; use *negrito* do WhatsApp; 1 a 3 emojis;
- não invente preço, desconto, cupom, frete, prazo ou característica que não esteja no texto original;
- mantenha o link exatamente igual, numa linha própria;
- termine com "_Preço sujeito a alteração._".
Responda só com o texto final.`;

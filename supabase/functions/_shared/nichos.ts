import { SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Busca = { nicho: string | null; palavra: string };

/** Lista o que o Garimpeiro deve pesquisar: palavras dos nichos ativos (ou de um nicho escolhido).
 *  Sem nenhum nicho cadastrado, usa as palavras antigas de config.palavras_busca. */
export async function buscasDoDia(db: SupabaseClient, cfg: Record<string, any>, nichoId?: string): Promise<Busca[]> {
  let q = db.from("nichos").select("id, nome, palavras, ativo");
  q = nichoId ? q.eq("id", nichoId) : q.eq("ativo", true);
  const { data } = await q;
  if (data?.length) return data.flatMap((n: any) => (n.palavras ?? []).map((p: string) => ({ nicho: n.nome, palavra: p })));
  if (nichoId) return [];
  return (cfg.palavras_busca ?? []).map((p: string) => ({ nicho: null, palavra: p }));
}

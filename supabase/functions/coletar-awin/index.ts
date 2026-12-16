// Garro na Awin: lê os feeds de produtos dos anunciantes aprovados (Nike BR e outros) e grava as ofertas.
// Secret: AWIN_FEED_KEY (código de 32 caracteres do link "Download da Lista de Feed", em Ferramentas → Crie um Feed).
// Ações: "listar" (feeds disponíveis, sem expor a chave), "amostra" (cabeçalho + 2 linhas de um feed), "coletar" (padrão).
import { admin, autorizar, cors, json, lerConfig, montarTexto } from "../_shared/comum.ts";
import { registrar } from "../_shared/ia.ts";

const PUBLISHER = "3186266";

function chave(): string {
  // aceita a chave pura ou o link inteiro colado por engano: pega o trecho de 32 caracteres hexadecimais
  const bruto = Deno.env.get("AWIN_FEED_KEY") ?? "";
  const k = bruto.match(/[a-f0-9]{32}/i)?.[0];
  if (!k) throw new Error(bruto ? `AWIN_FEED_KEY fora do formato: tem ${bruto.trim().length} caracteres, esperado um código de 32 letras (a-f) e números`
    : "Falta o secret AWIN_FEED_KEY no Supabase");
  return k;
}
const esconder = (t: string) => t.replaceAll(chave(), "***");

/** CSV com aspas, vírgulas e quebras de linha dentro dos campos */
function lerCSV(texto: string): string[][] {
  const linhas: string[][] = [];
  let campo = "", linha: string[] = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") { linha.push(campo); campo = ""; }
    else if (c === "\n") { linha.push(campo.replace(/\r$/, "")); linhas.push(linha); linha = []; campo = ""; }
    else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.length > 1 || l[0]);
}

const objetos = (m: string[][]) => m.slice(1).map((l) => Object.fromEntries(m[0].map((h, i) => [h.trim(), l[i] ?? ""])));

async function baixar(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Awin ${r.status}`);
  const gz = /compression\/gzip/.test(url) || (r.headers.get("content-type") ?? "").includes("gzip");
  if (!gz) return await r.text();
  return await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).text();
}

async function feeds() {
  const url = `https://ui.awin.com/productdata-darwin-download/publisher/${PUBLISHER}/${chave()}/1/feedList`;
  return objetos(lerCSV(await baixar(url)));
}

const num = (v: string | undefined) => {
  if (!v) return null;
  const n = Number(String(v).replace(/[^\d.,]/g, "").replace(/,(?=\d{1,2}$)/, ".").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
// só as colunas que usamos: o feed completo traz descrição longa e ~90 colunas, pesado demais para processar
const COLUNAS = ["aw_deep_link", "product_name", "aw_product_id", "merchant_product_id", "merchant_image_url", "aw_image_url",
  "search_price", "store_price", "rrp_price", "product_price_old", "merchant_deep_link", "merchant_category", "in_stock", "brand_name"];
const enxuto = (url: string) => url.replace(/\/columns\/[^/]+\//, `/columns/${encodeURIComponent(COLUNAS.join(","))}/`);

const pegar = (o: Record<string, string>, ...nomes: string[]) => { for (const n of nomes) if (o[n]) return o[n]; return ""; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = admin();
  if (!(await autorizar(req, db))) return json({ erro: "não autorizado" }, 401);
  const body = await req.json().catch(() => ({}));
  const acao = body.acao ?? "coletar";

  try {
    const lista = await feeds();
    const resumo = lista.map((f) => ({
      anunciante: f["Advertiser Name"], id_anunciante: f["Advertiser ID"], status: f["Membership Status"],
      feed_id: f["Feed ID"], feed: f["Feed Name"], idioma: f["Language"], produtos: f["No of products"], atualizado: f["Last Imported"],
    }));
    if (acao === "listar") return json({ ok: true, colunas: Object.keys(lista[0] ?? {}), feeds: resumo });

    // um feed por anunciante (alguns, como a Nike, têm 3 cópias): fica o atualizado mais recentemente
    const porAnunc = new Map<string, Record<string, string>>();
    for (const f of lista.filter((f) => /^(active|joined)$/i.test((f["Membership Status"] ?? "").trim()) && f["URL"] && /portug/i.test(f["Language"] ?? ""))) {
      const atual = porAnunc.get(f["Advertiser ID"]);
      if (!atual || (f["Last Imported"] ?? "") > (atual["Last Imported"] ?? "")) porAnunc.set(f["Advertiser ID"], f);
    }
    // só as lojas que o usuário aprovou (config.awin_anunciantes): a lista da Awin marca como "active" lojas em que ele não entrou
    const { data: cfgLojas } = await db.from("config").select("valor").eq("chave", "awin_anunciantes").maybeSingle();
    const permitidas: string[] = Array.isArray(cfgLojas?.valor) ? cfgLojas!.valor : ["Nike BR"];
    const ativos = [...porAnunc.values()].filter((f) => permitidas.some((n) => n.toLowerCase() === (f["Advertiser Name"] ?? "").toLowerCase()));
    if (acao === "amostra") {
      const f = lista.find((x) => body.feed_id && x["Feed ID"] === String(body.feed_id)) ?? ativos[0];
      if (!f) return json({ ok: false, erro: "Nenhum feed ativo", feeds: resumo });
      const m = lerCSV(await baixar(enxuto(f["URL"])));
      return json({ ok: true, feed: f["Feed Name"], url_modelo: esconder(f["URL"]), cabecalho: m[0], linhas: m.slice(1, 3), total: m.length - 1 });
    }

    // coletar: produtos com desconto, em estoque, os maiores descontos primeiro
    const cfg = await lerConfig(db);
    const descMin = Number(cfg.desconto_minimo ?? 20);
    const porAnunciante = Number(cfg.awin_por_anunciante ?? 30);
    // nicho pelo título: se bater com o nome ou as palavras de um nicho (ex.: "Corinthians"), a oferta entra nele; ativos têm prioridade
    const { data: nichos } = await db.from("nichos").select("nome, palavras, ativo").order("ativo", { ascending: false });
    const semAc = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[;,]+$/, "").trim().toLowerCase();
    const nichoDe = (titulo: string) => (nichos ?? []).find((n: any) =>
      [n.nome, ...(n.palavras ?? [])].some((w: string) => w && semAc(titulo).includes(semAc(w))))?.nome ?? null;
    let gravadas = 0;
    const porLoja: Record<string, number> = {};
    for (const f of ativos) {
      const prods = objetos(lerCSV(await baixar(enxuto(f["URL"]))));
      const candidatos = prods.map((p) => {
        const preco = num(pegar(p, "search_price", "store_price", "sale_price", "price"));
        const original = num(pegar(p, "rrp_price", "product_price_old", "base_price", "price"));
        return {
          plataforma: "awin", id_externo: `${f["Advertiser ID"]}-${pegar(p, "aw_product_id", "merchant_product_id", "id")}`,
          titulo: pegar(p, "product_name", "title").slice(0, 300),
          preco, preco_original: original && preco && original > preco ? original : null,
          loja: f["Advertiser Name"], imagem_url: pegar(p, "merchant_image_url", "aw_image_url", "large_image", "image_link") || null,
          link_produto: pegar(p, "merchant_deep_link", "link") || null, link_afiliado: pegar(p, "aw_deep_link") || null,
          estoque: pegar(p, "in_stock", "availability"),
        };
      }).filter((o) => o.titulo && o.preco && o.link_afiliado && !/^(0|no|out of stock|false)$/i.test(o.estoque))
        .map((o) => ({ ...o, desc: o.preco_original ? (1 - o.preco! / o.preco_original) * 100 : 0 }))
        .filter((o) => o.desc >= descMin)
        .sort((a, b) => b.desc - a.desc)
        // tamanhos e cores do mesmo produto viram uma oferta só (mesma foto ou mesmo nome sem o número do tamanho)
        .filter(((vistos) => (o: { titulo: string; imagem_url: string | null }) => {
          // "Tênis X Roxo 39" e "Tênis X Vermelho 40" → "tênis x" (tira tamanho e a cor antes dele); "Camisa Y - preto" → "camisa y"
          let base = o.titulo.toLowerCase().replace(/\s+-\s+[^-]+$/, "").trim();
          const tam = /\s+(tam\.?\s*)?(\d{1,2}|pp|p|m|g|gg|xg|xgg)$/i;
          if (tam.test(base)) base = base.replace(tam, "").replace(/\s+\S+$/, "");
          if (vistos.has(base) || (o.imagem_url && vistos.has(o.imagem_url))) return false;
          vistos.add(base); if (o.imagem_url) vistos.add(o.imagem_url);
          return true;
        })(new Set<string>()))
        .slice(0, porAnunciante);

      for (const c of candidatos) {
        const { estoque: _e, desc: _d, ...o } = c;
        // nicho só para as escolhidas (calcular para o catálogo inteiro estoura o limite do servidor)
        const nicho = nichoDe(o.titulo) ?? f["Advertiser Name"].replace(/ BR$/, ""); // ex.: "Corinthians" ou "Nike"
        const linha = { ...o, nicho, origem: "api", texto: montarTexto(String(cfg.modelo_texto ?? "{titulo}\n{de_por}\n{link}"), { ...o, link_afiliado: o.link_afiliado }) };
        const { error } = await db.from("ofertas").upsert(linha, { onConflict: "plataforma,id_externo", ignoreDuplicates: true });
        if (!error) gravadas++; else console.error("upsert", error.message);
      }
      porLoja[f["Advertiser Name"]] = candidatos.length;
    }
    await registrar(db, "Garimpeiro", "Garimpou ofertas na Awin",
      Object.entries(porLoja).map(([l, n]) => `${l}: ${n}`).join(", ") || "Nenhum feed ativo");
    return json({ ok: true, gravadas, por_loja: porLoja });
  } catch (e) {
    let msg = String((e as Error)?.message ?? e);
    try { msg = esconder(msg); } catch { /* sem chave */ }
    if (acao === "coletar") await registrar(db, "Garimpeiro", "Não conseguiu garimpar na Awin", msg);
    return json({ ok: false, erro: msg });
  }
});

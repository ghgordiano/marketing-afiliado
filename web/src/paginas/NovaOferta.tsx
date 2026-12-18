import { useEffect, useState } from "react";
import { detectarPlataforma, linkAmazon, montarTexto, NOME_PLAT, supabase, type Plataforma } from "../supabase";

/** Cadastro manual: serve para Mercado Livre e Amazon (e Shopee sem API). */
type Campos = {
  plataforma: Plataforma; link_produto: string; link_afiliado: string; titulo: string;
  preco: string; preco_original: string; cupom: string; imagem_url: string; loja: string;
};

export default function NovaOferta({ fechar, inicial, aoSalvar }: { fechar: () => void; inicial?: Partial<Campos>; aoSalvar?: () => Promise<void> }) {
  const [f, setF] = useState<Campos>({
    plataforma: "mercadolivre", link_produto: "", link_afiliado: "", titulo: "",
    preco: "", preco_original: "", cupom: "", imagem_url: "", loja: "", ...inicial,
  });
  const [cfg, setCfg] = useState<{ modelo: string; tag: string }>({ modelo: "{titulo}\n\n{de_por}\n{cupom}\n{link}", tag: "" });
  const [erro, setErro] = useState("");

  useEffect(() => {
    supabase.from("config").select("chave, valor").in("chave", ["modelo_texto", "amazon_tag"]).then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor]));
      setCfg({ modelo: m.modelo_texto ?? cfg.modelo, tag: m.amazon_tag ?? "" });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((v) => ({ ...v, [k]: e.target.value }));

  function aoColarLink(e: React.ChangeEvent<HTMLInputElement>) {
    const url = e.target.value.trim();
    const p = detectarPlataforma(url);
    setF((v) => ({
      ...v, link_produto: url, plataforma: p ?? v.plataforma,
      link_afiliado: p === "amazon" && cfg.tag ? linkAmazon(url, cfg.tag) : v.link_afiliado,
    }));
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    const o = {
      plataforma: f.plataforma, titulo: f.titulo.trim(), link_produto: f.link_produto || null,
      link_afiliado: f.link_afiliado || null, preco: f.preco ? Number(f.preco.replace(",", ".")) : null,
      preco_original: f.preco_original ? Number(f.preco_original.replace(",", ".")) : null,
      cupom: f.cupom || null, imagem_url: f.imagem_url || null, loja: f.loja || null, origem: "manual",
    };
    const { error } = await supabase.from("ofertas").insert({ ...o, texto: montarTexto(cfg.modelo, o) });
    if (error) setErro(error.message); else { await aoSalvar?.(); fechar(); }
  }

  return (
    <div className="modal" onClick={fechar}>
      <form className="janela" onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <div className="barra"><h2>Adicionar oferta</h2><button type="button" className="link" onClick={fechar}>Fechar ✕</button></div>
        <label>Link do produto<input value={f.link_produto} onChange={aoColarLink} placeholder="Cole aqui o link da Shopee, Mercado Livre ou Amazon" /></label>
        <div className="linha">
          <label>Loja
            <select value={f.plataforma} onChange={set("plataforma")}>
              {Object.entries(NOME_PLAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Vendedor (opcional)<input value={f.loja} onChange={set("loja")} /></label>
        </div>
        <label>Link de afiliado
          <input value={f.link_afiliado} onChange={set("link_afiliado")} required
            placeholder={f.plataforma === "mercadolivre" ? "Gere em afiliados.mercadolivre.com.br > Gerador de link" : f.plataforma === "amazon" ? "Preenchido com sua tag de associado" : "Link curto do painel de afiliados"} />
        </label>
        <label>Título<input value={f.titulo} onChange={set("titulo")} required /></label>
        <div className="linha">
          <label>Preço atual (R$)<input value={f.preco} onChange={set("preco")} inputMode="decimal" /></label>
          <label>Preço anterior (R$)<input value={f.preco_original} onChange={set("preco_original")} inputMode="decimal" /></label>
          <label>Cupom<input value={f.cupom} onChange={set("cupom")} /></label>
        </div>
        <label>URL da imagem (opcional)<input value={f.imagem_url} onChange={set("imagem_url")} placeholder="Botão direito na foto > Copiar endereço da imagem" /></label>
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes"><button className="primario">Salvar oferta</button></div>
      </form>
    </div>
  );
}

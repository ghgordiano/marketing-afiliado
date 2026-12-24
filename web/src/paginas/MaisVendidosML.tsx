import { useCallback, useEffect, useState } from "react";
import { chamarFuncao, supabase } from "../supabase";
import NovaOferta from "./NovaOferta";

type Item = { id: string; categoria: string; posicao: number; nome: string; imagem_url: string | null; cadastrada: boolean; atualizado_em: string };

/** Mais vendidos do Mercado Livre: a API não libera preço, então o senhor confere no site, gera o link no Hub e cadastra. */
export default function MaisVendidosML() {
  const [itens, setItens] = useState<Item[]>([]);
  const [cat, setCat] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [cadastrar, setCadastrar] = useState<Item | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("ml_mais_vendidos").select("*").order("categoria").order("posicao");
    setItens((data ?? []) as Item[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function atualizar() {
    setOcupado(true); setAviso("Buscando os mais vendidos no Mercado Livre…");
    try {
      const r = await chamarFuncao("coletar-mercadolivre", { acao: "mais_vendidos" });
      setAviso(r.ok ? "Lista atualizada: " + Object.entries(r.por_categoria).map(([k, v]) => `${k}: ${v}`).join(" · ") : r.erro);
      carregar();
    } catch (e) { setAviso((e as Error).message); }
    setOcupado(false);
  }

  function abrirHub(i: Item) {
    // abre a janela primeiro: o navegador bloqueia janelas abertas depois de uma espera (como copiar texto)
    window.open("https://www.mercadolivre.com.br/afiliados/hub", "_blank", "noopener");
    navigator.clipboard.writeText(`https://www.mercadolivre.com.br/p/${i.id}`).catch(() => {});
    setAviso("Link do produto copiado. No Hub, use o gerador de links, cole, copie o link de afiliado e volte para cadastrar.");
  }

  const cats = [...new Set(itens.map((i) => i.categoria))];
  const lista = itens.filter((i) => !cat || i.categoria === cat);
  const quando = itens[0] ? new Date(itens[0].atualizado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Mais vendidos · Mercado Livre</h1>
          <p className="sub">Os campeões de venda de cada categoria, atualizados todo dia às 07h15{quando && ` (última: ${quando})`}. Siga os 3 passos de cada produto: o Mercado Livre não informa o preço por API, então ele é conferido no site.</p>
        </div>
        <div className="acoes"><button onClick={atualizar} disabled={ocupado}>{ocupado ? "Atualizando…" : "Atualizar agora"}</button></div>
      </div>
      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}

      <div className="filtros">
        <div className="pilulas">
          <button className={!cat ? "ativa" : ""} onClick={() => setCat("")}>Todas</button>
          {cats.map((c) => <button key={c} className={cat === c ? "ativa" : ""} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      </div>

      {lista.length === 0 ? <p className="vazio">Nenhum item ainda. Clique em “Atualizar agora”.</p> : (
        <div className="grade">
          {lista.map((i) => (
            <article key={i.id} className="cartao ml-item">
              <span className="ml-pos">#{i.posicao}</span>
              {i.imagem_url ? <img src={i.imagem_url} alt="" loading="lazy" /> : <div className="ml-semfoto">sem foto</div>}
              <span className="tag">{i.categoria}</span>
              <h3>{i.nome}</h3>
              <div className="acoes">
                <a className="botao" href={`https://www.mercadolivre.com.br/p/${i.id}`} target="_blank" rel="noreferrer">1. Ver preço</a>
                <button onClick={() => abrirHub(i)}>2. Gerar link</button>
                <button className="primario" onClick={() => setCadastrar(i)} disabled={i.cadastrada}>{i.cadastrada ? "Cadastrada ✓" : "3. Cadastrar"}</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {cadastrar && (
        <NovaOferta
          inicial={{ plataforma: "mercadolivre", titulo: cadastrar.nome, imagem_url: cadastrar.imagem_url ?? "", link_produto: `https://www.mercadolivre.com.br/p/${cadastrar.id}` }}
          aoSalvar={async () => { await supabase.from("ml_mais_vendidos").update({ cadastrada: true }).eq("id", cadastrar.id); }}
          fechar={() => { setCadastrar(null); carregar(); }}
        />
      )}
    </section>
  );
}

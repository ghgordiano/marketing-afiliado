import { useCallback, useEffect, useState } from "react";
import { brl, chamarFuncao, NOME_PLAT, supabase, type Oferta } from "../supabase";
import Revisar from "./Revisar";
import NovaOferta from "./NovaOferta";

const STATUS = ["nova", "aprovada", "enviada", "descartada"] as const;

export default function Ofertas() {
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [status, setStatus] = useState<string>("nova");
  const [plat, setPlat] = useState<string>("");
  const [descMin, setDescMin] = useState(0);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<Oferta | null>(null);
  const [nova, setNova] = useState(false);
  const [aviso, setAviso] = useState("");
  const [coletando, setColetando] = useState(false);

  const carregar = useCallback(async () => {
    let q = supabase.from("ofertas").select("*").order("score", { ascending: false }).limit(200);
    if (status) q = q.eq("status", status);
    if (plat) q = q.eq("plataforma", plat);
    if (descMin > 0) q = q.gte("desconto_pct", descMin);
    if (busca.trim()) q = q.ilike("titulo", `%${busca.trim()}%`);
    const { data, error } = await q;
    if (error) setAviso(error.message); else setOfertas(data as Oferta[]);
  }, [status, plat, descMin, busca]);

  useEffect(() => { carregar(); }, [carregar]);

  async function coletar() {
    setColetando(true); setAviso("Buscando ofertas na Shopee e no Mercado Livre…");
    const partes: string[] = [];
    for (const [fn, nome] of [["coletar-shopee", "Shopee"], ["coletar-mercadolivre", "Mercado Livre"]]) {
      try {
        const r = await chamarFuncao(fn, {});
        partes.push(r.ok ? `${nome}: ${r.novas} nova(s)` : `${nome}: ${r.erro}`);
      } catch (e) { partes.push(`${nome}: ${(e as Error).message}`); }
    }
    setAviso(partes.join(" · "));
    carregar();
    setColetando(false);
  }

  async function descartar(o: Oferta) {
    await supabase.from("ofertas").update({ status: "descartada" }).eq("id", o.id);
    carregar();
  }

  return (
    <section>
      <div className="barra">
        <h1>Ofertas</h1>
        <div className="acoes">
          <button onClick={coletar} disabled={coletando}>{coletando ? "Buscando…" : "Buscar ofertas agora"}</button>
          <button className="primario" onClick={() => setNova(true)}>+ Adicionar oferta</button>
        </div>
      </div>

      <div className="filtros">
        <div className="pilulas">
          {STATUS.map((s) => (
            <button key={s} className={status === s ? "ativa" : ""} onClick={() => setStatus(s)}>{s}</button>
          ))}
          <button className={status === "" ? "ativa" : ""} onClick={() => setStatus("")}>todas</button>
        </div>
        <select value={plat} onChange={(e) => setPlat(e.target.value)}>
          <option value="">Todas as lojas</option>
          {Object.entries(NOME_PLAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="inline">Desconto mín.
          <input type="number" min={0} max={95} value={descMin} onChange={(e) => setDescMin(Number(e.target.value))} />%
        </label>
        <input placeholder="Buscar pelo nome…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}

      {ofertas.length === 0 ? (
        <p className="vazio">Nenhuma oferta aqui. O robô busca ofertas todo dia às 07h. Use “Buscar ofertas agora” ou “Adicionar oferta”.</p>
      ) : (
        <div className="grade">
          {ofertas.map((o) => (
            <article key={o.id} className="oferta">
              <div className="img">
                {o.imagem_url ? <img src={o.imagem_url} alt="" loading="lazy" /> : <span>sem imagem</span>}
                {o.desconto_pct > 0 && <span className="selo">-{Math.round(o.desconto_pct)}%</span>}
              </div>
              <div className="corpo">
                <span className={`plat ${o.plataforma}`}>{NOME_PLAT[o.plataforma]}</span>
                <h3 title={o.titulo}>{o.titulo}</h3>
                <div className="precos">
                  {o.preco_original && o.preco_original > (o.preco ?? 0) && <s>{brl(o.preco_original)}</s>}
                  <strong>{brl(o.preco)}</strong>
                </div>
                <div className="meta">
                  <span title="Pontuação (desconto, comissão, vendas, avaliação)">★ {Number(o.score).toFixed(0)}</span>
                  {o.comissao_pct != null && <span>comissão {Number(o.comissao_pct).toFixed(1)}%</span>}
                  {o.vendas != null && <span>{o.vendas} vendas</span>}
                  {!o.link_afiliado && <span className="erro">sem link de afiliado</span>}
                </div>
                <div className="botoes">
                  <button className="primario" onClick={() => setAberta(o)}>Revisar e enviar</button>
                  {o.status !== "descartada" && <button onClick={() => descartar(o)}>Descartar</button>}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {aberta && <Revisar oferta={aberta} fechar={() => { setAberta(null); carregar(); }} />}
      {nova && <NovaOferta fechar={() => { setNova(false); carregar(); }} />}
    </section>
  );
}

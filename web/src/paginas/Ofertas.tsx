import { useCallback, useEffect, useState } from "react";
import { brl, chamarFuncao, NOME_PLAT, supabase, type Oferta } from "../supabase";
import Revisar from "./Revisar";
import NovaOferta from "./NovaOferta";

const STATUS = [["nova", "Novas"], ["aprovada", "Aprovadas"], ["enviada", "Enviadas"], ["descartada", "Descartadas"], ["", "Todas"]] as const;
const TITULO: Record<string, string> = {
  nova: "Esperando sua escolha", aprovada: "Aprovadas para envio", enviada: "Já enviadas", descartada: "Descartadas", "": "Todas as ofertas",
};

export default function Ofertas() {
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [status, setStatus] = useState<string>("nova");
  const [plat, setPlat] = useState<string>("");
  const [nicho, setNicho] = useState<string>("");
  const [nichos, setNichos] = useState<string[]>([]);
  const [descMin, setDescMin] = useState(0);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<Oferta | null>(null);
  const [nova, setNova] = useState(false);
  const [aviso, setAviso] = useState("");
  const [coletando, setColetando] = useState(false);

  const carregar = useCallback(async () => {
    let q = supabase.from("ofertas").select("*").order("nota_ia", { ascending: false, nullsFirst: false }).order("score", { ascending: false }).limit(200);
    if (status) q = q.eq("status", status);
    if (plat) q = q.eq("plataforma", plat);
    if (nicho) q = q.eq("nicho", nicho);
    if (descMin > 0) q = q.gte("desconto_pct", descMin);
    if (busca.trim()) q = q.ilike("titulo", `%${busca.trim()}%`);
    const { data, error } = await q;
    if (error) setAviso(error.message); else setOfertas(data as Oferta[]);
  }, [status, plat, nicho, descMin, busca]);

  useEffect(() => {
    supabase.from("nichos").select("nome").order("nome").then(({ data }) => setNichos((data ?? []).map((n) => n.nome)));
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function coletar() {
    setColetando(true); setAviso("Buscando ofertas na Shopee, no Mercado Livre e na Nike…");
    const partes: string[] = [];
    for (const [fn, nome] of [["coletar-shopee", "Shopee"], ["coletar-mercadolivre", "Mercado Livre"], ["coletar-awin", "Nike"]]) {
      try {
        const r = await chamarFuncao(fn, {});
        partes.push(r.ok ? `${nome}: ${r.novas ?? r.gravadas ?? 0} nova(s)` : `${nome}: ${r.erro}`);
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
        <div>
          <h1>{TITULO[status]}</h1>
          <p className="sub">{ofertas.length === 1 ? "1 oferta" : `${ofertas.length} ofertas`}, as de maior nota do Seedorf primeiro. Toque em “Revisar e enviar” para conferir o texto e publicar.</p>
        </div>
        <div className="acoes">
          <button onClick={coletar} disabled={coletando}>{coletando ? "Buscando…" : "Buscar ofertas agora"}</button>
          <button className="primario" onClick={() => setNova(true)}>Adicionar oferta</button>
        </div>
      </div>

      <div className="filtros">
        <div className="pilulas">
          {STATUS.map(([s, rotulo]) => (
            <button key={s} className={status === s ? "ativa" : ""} aria-pressed={status === s} onClick={() => setStatus(s)}>{rotulo}</button>
          ))}
        </div>
        <select value={nicho} onChange={(e) => setNicho(e.target.value)} aria-label="Filtrar por nicho">
          <option value="">Todos os nichos</option>
          {nichos.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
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
        <div className="vazio">
          <svg viewBox="0 0 64 64" aria-hidden="true"><path d="M6 10h30l22 22-26 26L6 32z" fill="#FFD23F" stroke="#13233A" strokeWidth="3" strokeLinejoin="round"/><circle cx="20" cy="24" r="5" fill="#13233A"/></svg>
          <h2>Nenhuma oferta por aqui</h2>
          <p>O robô procura ofertas todo dia às 7h. Para não esperar, busque agora ou cadastre uma oferta que o senhor encontrou.</p>
          <div className="acoes centro">
            <button onClick={coletar} disabled={coletando}>Buscar ofertas agora</button>
            <button className="primario" onClick={() => setNova(true)}>Adicionar oferta</button>
          </div>
        </div>
      ) : (
        <div className="grade">
          {ofertas.map((o) => (
            <article key={o.id} className="oferta">
              <div className="img">
                {o.imagem_url ? <img src={o.imagem_url} alt="" loading="lazy" /> : <span>sem foto</span>}
                {o.desconto_pct > 0 && <span className="selo" aria-label={`${Math.round(o.desconto_pct)}% de desconto`}>−{Math.round(o.desconto_pct)}%</span>}
                <div className="etiqueta">
                  {o.preco_original && o.preco_original > (o.preco ?? 0) && <s>de {brl(o.preco_original)}</s>}
                  <strong>{brl(o.preco)}</strong>
                </div>
              </div>
              <div className="corpo">
                <div className="etiquetas">
                  <span className={`plat ${o.plataforma}`}>{o.plataforma === "awin" ? (o.loja ?? "Nike").replace(/ BR$/, "") : NOME_PLAT[o.plataforma]}</span>
                  {o.nicho && <span className="tag">{o.nicho}</span>}
                </div>
                <h3 title={o.titulo}>{o.titulo}</h3>
                {o.nota_ia != null ? (
                  <p className="curador" title={o.motivo_ia ?? ""}>
                    <span className={`nota-ia ${o.nota_ia >= 80 ? "alta" : o.nota_ia >= 50 ? "media" : "baixa"}`}>{o.nota_ia}</span>
                    {o.motivo_ia}
                  </p>
                ) : o.status === "nova" && (
                  <p className="curador aguardando">Aguardando a avaliação do Seedorf (ele avalia de hora em hora)</p>
                )}
                <div className="meta">
                  {o.comissao_pct != null && <span title="Quanto o senhor ganha por venda">{Number(o.comissao_pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% de comissão</span>}
                  {o.vendas != null && <span>{o.vendas.toLocaleString("pt-BR")} vendidos</span>}
                  {o.avaliacao != null && Number(o.avaliacao) > 0 && <span>★ {Number(o.avaliacao).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</span>}
                  {!o.link_afiliado && <span className="erro">sem link de afiliado</span>}
                </div>
                <div className="botoes">
                  <button className="enviar" onClick={() => setAberta(o)}>Revisar e enviar</button>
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

import { useCallback, useEffect, useState } from "react";
import { chamarFuncao, supabase } from "../supabase";

type Dia = {
  dia: string; username: string | null; seguidores: number | null; seguindo: number | null; posts: number | null;
  alcance: number | null; visitas_perfil: number | null; cliques_link: number | null; interacoes: number | null;
};

const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const dataCurta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export default function Instagram() {
  const [dias, setDias] = useState<Dia[]>([]);
  const [aviso, setAviso] = useState("");
  const [atualizando, setAtualizando] = useState(false);
  const [fila, setFila] = useState<{ id: string; titulo: string; ig_imagem_url: string | null; ig_status: string; ig_erro: string | null }[]>([]);
  const [ligado, setLigado] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("instagram_diario").select("*").order("dia", { ascending: false }).limit(30);
    setDias((data ?? []) as Dia[]);
    const f = await supabase.from("ofertas").select("id, titulo, ig_imagem_url, ig_status, ig_erro")
      .in("ig_status", ["fila", "erro"]).order("nota_ia", { ascending: false, nullsFirst: false }).limit(30);
    setFila((f.data ?? []) as typeof fila);
    const c = await supabase.from("config").select("valor").eq("chave", "instagram_ligado").maybeSingle();
    setLigado(c.data?.valor === true);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function atualizar() {
    setAtualizando(true); setAviso("Carlitos Tevez está lendo o Instagram…");
    try {
      const r = await chamarFuncao("instagram", { acao: "metricas" });
      setAviso(r.ok ? "Métricas atualizadas." : `Instagram: ${r.erro}`);
      carregar();
    } catch (e) { setAviso("Erro: " + (e as Error).message); }
    setAtualizando(false);
  }

  const hoje = dias[0], semana = dias[7];
  const ganho = hoje?.seguidores != null && semana?.seguidores != null ? hoje.seguidores - semana.seguidores : null;
  const maxSeg = Math.max(1, ...dias.map((d) => d.seguidores ?? 0));

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Instagram {hoje?.username && <a className="arroba" href={`https://www.instagram.com/${hoje.username}/`} target="_blank" rel="noreferrer">@{hoje.username}</a>}</h1>
          <p className="sub">Carlitos Tevez atualiza estes números todo dia às 23h50.</p>
        </div>
        <div className="acoes"><button onClick={atualizar} disabled={atualizando}>{atualizando ? "Atualizando…" : "Atualizar agora"}</button></div>
      </div>
      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}

      <div className="status">
        <div className="kpi"><span className="kpi-num">{n(hoje?.seguidores)}</span>
          <span className="kpi-rot">seguidores{ganho != null && ` · ${ganho >= 0 ? "+" : ""}${ganho} em 7 dias`}</span></div>
        <div className="kpi"><span className="kpi-num">{n(hoje?.alcance)}</span><span className="kpi-rot">contas alcançadas hoje</span></div>
        <div className="kpi"><span className="kpi-num">{n(hoje?.visitas_perfil)}</span><span className="kpi-rot">visitas ao perfil hoje</span></div>
        <div className="kpi"><span className="kpi-num">{n(hoje?.cliques_link)}</span><span className="kpi-rot">cliques no link da bio hoje</span></div>
      </div>

      <h2 className="secao">Publicação automática</h2>
      <div className="cartao">
        <p><strong>{ligado ? "🟢 Ligada" : "⚪ Desligada"}</strong>{" · "}
          {ligado ? "Carlitos Tevez publica as ofertas da fila (maior nota primeiro), até 5 por dia."
            : "Nada é publicado. Ela será ligada no lançamento, junto com o canal novo do WhatsApp."}</p>
        <p className="dica">Para colocar uma oferta na fila: abra a oferta em “Ofertas” → “Gerar prévia do post” → “Colocar na fila do Instagram”.</p>
      </div>
      {fila.length > 0 && (
        <>
          <h2 className="secao">Fila do Instagram ({fila.length})</h2>
          <div className="ig-fila">
            {fila.map((o) => (
              <figure key={o.id}>
                {o.ig_imagem_url && <img src={o.ig_imagem_url} alt="" loading="lazy" />}
                <figcaption>{o.ig_status === "erro" ? `⚠️ ${o.ig_erro ?? "erro"}` : o.titulo.slice(0, 60)}</figcaption>
              </figure>
            ))}
          </div>
        </>
      )}

      {dias.length === 0 ? (
        <p className="vazio">Ainda sem dados. Clique em “Atualizar agora”.</p>
      ) : (
        <>
          {dias.length >= 2 && <h2 className="secao">Crescimento de seguidores</h2>}
          {dias.length >= 2 && <div className="grafico-barras" role="img" aria-label="Seguidores por dia">
            {[...dias].reverse().map((d) => (
              <div key={d.dia} className="barra-dia" title={`${dataCurta(d.dia)}: ${n(d.seguidores)} seguidores`}>
                <span style={{ height: `${((d.seguidores ?? 0) / maxSeg) * 100}%` }} />
                <small>{dataCurta(d.dia)}</small>
              </div>
            ))}
          </div>}
          <h2 className="secao">Dia a dia</h2>
          <table>
            <thead><tr><th>Dia</th><th>Seguidores</th><th>Posts</th><th>Alcance</th><th>Visitas ao perfil</th><th>Cliques no link</th><th>Interações</th></tr></thead>
            <tbody>
              {dias.map((d) => (
                <tr key={d.dia}><td>{dataCurta(d.dia)}</td><td>{n(d.seguidores)}</td><td>{n(d.posts)}</td><td>{n(d.alcance)}</td>
                  <td>{n(d.visitas_perfil)}</td><td>{n(d.cliques_link)}</td><td>{n(d.interacoes)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="dica">Alcance, visitas e cliques só aparecem quando o perfil tem posts e atividade. Contas novas mostram “—” nos primeiros dias.</p>
        </>
      )}
    </section>
  );
}

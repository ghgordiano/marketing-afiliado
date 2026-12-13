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

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("instagram_diario").select("*").order("dia", { ascending: false }).limit(30);
    setDias((data ?? []) as Dia[]);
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

      {dias.length === 0 ? (
        <p className="vazio">Ainda sem dados. Clique em “Atualizar agora”.</p>
      ) : (
        <>
          <h2 className="secao">Crescimento de seguidores</h2>
          <div className="grafico-barras" role="img" aria-label="Seguidores por dia">
            {[...dias].reverse().map((d) => (
              <div key={d.dia} className="barra-dia" title={`${dataCurta(d.dia)}: ${n(d.seguidores)} seguidores`}>
                <span style={{ height: `${((d.seguidores ?? 0) / maxSeg) * 100}%` }} />
                <small>{dataCurta(d.dia)}</small>
              </div>
            ))}
          </div>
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

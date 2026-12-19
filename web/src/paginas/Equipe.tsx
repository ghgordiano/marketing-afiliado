import { useCallback, useEffect, useState } from "react";
import { chamarFuncao, supabase } from "../supabase";
import { APELIDOS, EQUIPE } from "../equipe";

type Atividade = { id: number; agente: string; acao: string; detalhe: string | null; criado_em: string };
type Regras = { modo_autonomia: string; auto_nota_min: number; auto_desconto_min: number; auto_max_dia: number; repeticao_dias: number; nicho: string };

const apelido = (cargo: string) => APELIDOS[cargo] ?? cargo;
/** Troca os cargos citados nos textos dos agentes pelos nomes da equipe */
const comNomes = (t: string) => t
  .replace(/\b(pelo|o|do) Curador\b/g, (_m, p) => `${p === "o" ? "" : p + " "}${APELIDOS.Curador}`.trim())
  .replace(/\bCurador\b/g, APELIDOS.Curador)
  .replace(/\bpelo Revisor\b/g, `por ${APELIDOS.Revisor}`)
  .replace(/\bRevisor\b/g, APELIDOS.Revisor);


const quando = (d: string) => {
  const dt = new Date(d), hoje = new Date();
  const h = dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return dt.toDateString() === hoje.toDateString() ? `hoje, ${h}` : `${dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${h}`;
};

export default function Equipe() {
  const [atividades, setAtividades] = useState<Atividade[]>([]);
  const [regras, setRegras] = useState<Regras | null>(null);
  const [desemp, setDesemp] = useState<{ total: number; acertos: number } | null>(null);
  const [rodando, setRodando] = useState(false);
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(async () => {
    const [a, c, d] = await Promise.all([
      supabase.from("atividades").select("*").order("criado_em", { ascending: false }).limit(60),
      supabase.from("config").select("chave, valor").in("chave", ["modo_autonomia", "auto_nota_min", "auto_desconto_min", "auto_max_dia", "repeticao_dias", "nicho"]),
      supabase.rpc("desempenho_curador"),
    ]);
    setAtividades((a.data ?? []) as Atividade[]);
    setRegras(Object.fromEntries((c.data ?? []).map((r) => [r.chave, r.valor])) as Regras);
    setDesemp(d.data as { total: number; acertos: number });
  }, []);

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, [carregar]);

  async function rodar() {
    setRodando(true); setAviso("A equipe está trabalhando…");
    try {
      const r = await chamarFuncao("equipe", {});
      const n = (v: unknown) => (typeof v === "number" ? v : 0);
      setAviso(`Pronto: Seedorf avaliou ${n(r.curador)}, Doutor Sócrates escreveu ${n(r.redator)} e o piloto aprovou ${n(r.piloto)}.`);
      carregar();
    } catch (e) { setAviso("Erro: " + (e as Error).message); }
    setRodando(false);
  }

  async function salvar(novas: Partial<Regras>) {
    const final = { ...regras!, ...novas };
    setRegras(final);
    const { error } = await supabase.from("config").upsert(Object.entries(novas).map(([chave, valor]) => ({ chave, valor })));
    setAviso(error ? error.message : "Regras salvas.");
  }

  if (!regras) return null;
  const auto = regras.modo_autonomia === "automatico";
  const taxa = desemp?.total ? Math.round((desemp.acertos / desemp.total) * 100) : null;
  const pronto = (desemp?.total ?? 0) >= 30 && (taxa ?? 0) >= 85;
  const relatorio = atividades.find((a) => a.agente === "Gerente" && a.acao === "Relatório do dia");
  const ultimaDe = (nome: string) => atividades.find((a) => a.agente === nome);

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Equipe</h1>
          <p className="sub">Os robôs que trabalham por trás do painel: o que cada um faz, quando trabalha e o que fez por último. O senhor é o diretor.</p>
        </div>
        <div className="acoes"><button className="primario" onClick={rodar} disabled={rodando}>{rodando ? "Trabalhando…" : "Rodar equipe agora"}</button></div>
      </div>
      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}

      <div className="equipe-topo">
        <div className={`cartao autonomia ${auto ? "ligado" : ""}`}>
          <h3>Modo de trabalho</h3>
          <div className="pilulas larga">
            <button className={!auto ? "ativa" : ""} aria-pressed={!auto} onClick={() => salvar({ modo_autonomia: "manual" })}>O diretor aprova tudo</button>
            <button className={auto ? "ativa" : ""} aria-pressed={auto} onClick={() => {
              if (!pronto && !confirm("Seedorf ainda não tem histórico suficiente para concordar com o senhor. Ligar o piloto automático mesmo assim?")) return;
              salvar({ modo_autonomia: "automatico" });
            }}>Piloto automático</button>
          </div>
          <p className="dica">{auto
            ? `O piloto envia sozinho até ${regras.auto_max_dia} ofertas por dia com nota ${regras.auto_nota_min}+ e desconto de ${regras.auto_desconto_min}%+. As demais esperam o senhor.`
            : "Nada é enviado sem o senhor tocar em “Revisar e enviar”. Cada escolha ensina o Seedorf."}</p>
          <div className="linha">
            <label>Nota mínima<input type="number" min={50} max={100} value={regras.auto_nota_min} onChange={(e) => setRegras({ ...regras, auto_nota_min: Number(e.target.value) })} onBlur={() => salvar({ auto_nota_min: regras.auto_nota_min })} /></label>
            <label>Desconto mínimo (%)<input type="number" min={0} max={95} value={regras.auto_desconto_min} onChange={(e) => setRegras({ ...regras, auto_desconto_min: Number(e.target.value) })} onBlur={() => salvar({ auto_desconto_min: regras.auto_desconto_min })} /></label>
            <label>Máximo por dia<input type="number" min={1} max={50} value={regras.auto_max_dia} onChange={(e) => setRegras({ ...regras, auto_max_dia: Number(e.target.value) })} onBlur={() => salvar({ auto_max_dia: regras.auto_max_dia })} /></label>
          </div>
        </div>

        <div className="cartao aprendizado">
          <h3>Aprendizado do Seedorf <span className="tag">Curador</span></h3>
          <div className="medidor">
            <span className="medidor-num">{taxa != null ? `${taxa}%` : "–"}</span>
            <span className="kpi-rot">de concordância com as suas decisões{desemp?.total ? ` (${desemp.acertos} de ${desemp.total})` : ""}</span>
          </div>
          <div className="barra-progresso" role="progressbar" aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.min(desemp?.total ?? 0, 30)}>
            <span style={{ width: `${Math.min(100, ((desemp?.total ?? 0) / 30) * 100)}%` }} />
          </div>
          <p className="dica">{pronto
            ? "Seedorf já pensa como o senhor. Pode ligar o piloto automático com segurança."
            : `Faltam ${Math.max(0, 30 - (desemp?.total ?? 0))} decisões para medir com confiança. A recomendação para ligar o piloto é 85% ou mais.`}</p>
          <label>Perfil do grupo (Seedorf usa para dar as notas)
            <textarea rows={2} value={regras.nicho} onChange={(e) => setRegras({ ...regras, nicho: e.target.value })} onBlur={() => salvar({ nicho: regras.nicho })} />
          </label>
        </div>
      </div>

      {relatorio && (
        <div className="cartao relatorio">
          <h3>Último relatório do dia <span className="tag">{quando(relatorio.criado_em)}</span></h3>
          <p>{comNomes(relatorio.detalhe ?? "")}</p>
        </div>
      )}

      <h2 className="secao">Como a equipe trabalha</h2>
      <ol className="fluxo">
        {EQUIPE.filter((m) => m.cargo !== "Gerente").map((m) => (
          <li key={m.cargo} className={m.situacao}><span className="avatar">{m.sigla}</span><strong>{m.nome}</strong><span>{m.resumo}</span></li>
        ))}
        <li className="voce"><span className="avatar">GH</span><strong>O senhor</strong><span>Aprova e acompanha.</span></li>
      </ol>

      <h2 className="secao">Quem faz o quê</h2>
      <div className="membros">
        {EQUIPE.map((m) => {
          const ult = ultimaDe(m.cargo);
          return (
            <article key={m.cargo} className={`membro ${m.situacao}`}>
              <header>
                <span className="avatar">{m.sigla}</span>
                <div><strong>{m.nome}</strong><span className="cargo">{m.cargo}{m.situacao === "voce" ? " · o senhor" : ""}</span></div>
                <span className={`selo-status ${m.situacao}`}>{m.situacao === "ativo" ? "Trabalhando" : m.situacao === "aguardando" ? "Aguardando" : "Diretor"}</span>
              </header>
              <ul>{m.faz.map((f) => <li key={f}>{f}</li>)}</ul>
              <dl>
                <dt>Quando</dt><dd>{m.quando}</dd>
                <dt>Usa</dt><dd>{m.usa}</dd>
              </dl>
              {m.obs && <p className="dica">{m.obs}</p>}
              <span className="ultima">{ult ? `Último: ${comNomes(ult.acao)} · ${quando(ult.criado_em)}` : "Ainda sem atividade registrada"}</span>
            </article>
          );
        })}
        <article className={`membro ${auto ? "ativo" : "aguardando"}`}>
          <header>
            <span className="avatar">PA</span>
            <div><strong>Piloto automático</strong><span className="cargo">Modo de trabalho</span></div>
            <span className={`selo-status ${auto ? "ativo" : "aguardando"}`}>{auto ? "Ligado" : "Desligado"}</span>
          </header>
          <ul><li>Aprova sozinho as ofertas com nota e desconto acima das regras</li><li>Só liga quando o senhor escolher, no quadro “Modo de trabalho” acima</li></ul>
        </article>
      </div>

      <h2 className="secao">Linha do tempo</h2>
      {atividades.length === 0 ? <p className="vazio">A equipe ainda não registrou nenhuma atividade. Clique em “Rodar equipe agora” para começar.</p> : (
        <ol className="linha-tempo">
          {atividades.map((a) => (
            <li key={a.id}>
              <time>{quando(a.criado_em)}</time>
              <div><strong>{apelido(a.agente)}</strong> {a.acao}{a.detalhe && <span className="detalhe">{comNomes(a.detalhe)}</span>}</div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import { supabase, type Destino } from "../supabase";

export default function Destinos() {
  const [lista, setLista] = useState<Destino[]>([]);
  const [f, setF] = useState({ nome: "", tipo: "grupo" as "grupo" | "canal", jid: "" });
  const [erro, setErro] = useState("");
  const [achados, setAchados] = useState<{ jid: string; nome: string; tipo: string }[]>([]);
  const [robo, setRobo] = useState<{ status: string | null; visto: string | null } | null>(null);

  const carregar = useCallback(async () => {
    const [{ data }, g, r] = await Promise.all([
      supabase.from("destinos").select("*").order("nome"),
      supabase.from("robo_grupos").select("jid, nome, tipo").order("nome"),
      supabase.rpc("robo_estado"),
    ]);
    setLista((data ?? []) as Destino[]);
    setAchados(g.data ?? []);
    setRobo((r.data as { status: string | null; visto: string | null }) ?? null);
  }, []);
  useEffect(() => { carregar(); const t = setInterval(carregar, 30000); return () => clearInterval(t); }, [carregar]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    const jid = f.jid.trim();
    const sufixo = f.tipo === "grupo" ? "@g.us" : "@newsletter";
    const linkCanal = f.tipo === "canal" && /whatsapp\.com\/channel\/[A-Za-z0-9]+/.test(jid);
    if (!jid.endsWith(sufixo) && !linkCanal) return setErro(f.tipo === "canal" ? "Cole o link do canal (https://whatsapp.com/channel/...)" : "O ID de um grupo termina com @g.us. Use a lista de grupos encontrados pelo robô, acima.");
    const { error } = await supabase.from("destinos").insert({ ...f, jid });
    if (error) setErro(error.message); else { setF({ nome: "", tipo: f.tipo, jid: "" }); carregar(); }
  }
  async function adicionarAchado(g: { jid: string; nome: string; tipo: string }) {
    const { error } = await supabase.from("destinos").insert({ nome: g.nome, tipo: g.tipo, jid: g.jid });
    if (error) setErro(error.message); else carregar();
  }
  async function alternar(d: Destino) {
    await supabase.from("destinos").update({ ativo: !d.ativo }).eq("id", d.id); carregar();
  }
  async function remover(d: Destino) {
    if (!confirm(`Remover "${d.nome}"? O histórico de disparos dele também será apagado.`)) return;
    await supabase.from("destinos").delete().eq("id", d.id); carregar();
  }

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Grupos e canais do WhatsApp</h1>
          <p className="sub">Para onde o robô envia as ofertas. O cadastro é feito uma vez, quando o WhatsApp do robô estiver conectado (chip e servidor).</p>
        </div>
      </div>
      {(() => {
        const online = robo?.visto && Date.now() - new Date(robo.visto).getTime() < 3 * 60_000 && robo.status?.startsWith("conectado");
        return (
          <div className={`cartao robo-estado ${online ? "on" : "off"}`}>
            <strong>{online ? "🟢 Robô do WhatsApp conectado" : "⚪ Robô do WhatsApp desligado"}</strong>
            <span className="dica">{online
              ? `Número ${robo!.status!.split(":")[1] ?? ""} · consulta a fila a cada minuto.`
              : robo?.visto ? `Visto pela última vez em ${new Date(robo.visto).toLocaleString("pt-BR")}. Abra o iniciar-robo.bat no computador.`
              : "Ainda não foi ligado. Instale o robô no computador (Node.js + iniciar-robo.bat)."}</span>
          </div>
        );
      })()}

      {achados.filter((g) => !lista.some((d) => d.jid === g.jid)).length > 0 && (
        <>
          <h2 className="secao">Grupos encontrados pelo robô</h2>
          <p className="dica">São os grupos em que o número do projeto está. Clique em “Adicionar” para o robô passar a enviar ofertas para ele.</p>
          <div className="achados">
            {achados.filter((g) => !lista.some((d) => d.jid === g.jid)).map((g) => (
              <div key={g.jid} className="cartao achado">
                <div><strong>{g.nome}</strong><span className="tag">{g.tipo}</span></div>
                <button className="primario" onClick={() => adicionarAchado(g)}>Adicionar</button>
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="secao">Adicionar manualmente</h2>
      <form className="cartao linha" onSubmit={adicionar}>
        <label>Nome<input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required placeholder="Ofertas VIP #1" /></label>
        <label>Tipo
          <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as "grupo" | "canal" })}>
            <option value="grupo">Grupo</option><option value="canal">Canal</option>
          </select>
        </label>
        <label className="cresce">{f.tipo === "canal" ? "Link do canal" : "ID do grupo"}
          <input value={f.jid} onChange={(e) => setF({ ...f, jid: e.target.value })} required
            placeholder={f.tipo === "grupo" ? "120363000000000000@g.us" : "https://whatsapp.com/channel/..."} />
        </label>
        <button className="primario">Adicionar</button>
      </form>
      {erro && <p className="erro">{erro}</p>}
      <details className="dica">
        <summary>Como descobrir o ID do grupo ou canal</summary>
        No painel da Evolution API, abra a instância e liste os grupos (<code>GET /group/fetchAllGroups/&lt;instância&gt;</code>) ou os canais (<code>/newsletter</code>). O número do robô precisa ser administrador do grupo ou canal. Com o robô leve ligado, os grupos aparecem sozinhos na lista acima; para o canal, basta colar o link.
      </details>
      <table>
        <thead><tr><th>Nome</th><th>Tipo</th><th>ID</th><th>Ativo</th><th></th></tr></thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={5} className="dica">Nenhum grupo ou canal cadastrado ainda. Eles entram aqui quando o robô do WhatsApp for conectado.</td></tr>}
          {lista.map((d) => (
            <tr key={d.id}>
              <td>{d.nome}</td><td><span className="tag">{d.tipo}</span></td><td><code>{d.jid}</code></td>
              <td><input type="checkbox" checked={d.ativo} onChange={() => alternar(d)} /></td>
              <td><button onClick={() => remover(d)}>Remover</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import { supabase, type Destino } from "../supabase";

export default function Destinos() {
  const [lista, setLista] = useState<Destino[]>([]);
  const [f, setF] = useState({ nome: "", tipo: "grupo" as "grupo" | "canal", jid: "" });
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const { data } = await supabase.from("destinos").select("*").order("nome");
    setLista((data ?? []) as Destino[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    const jid = f.jid.trim();
    const sufixo = f.tipo === "grupo" ? "@g.us" : "@newsletter";
    if (!jid.endsWith(sufixo)) return setErro(`O ID de um ${f.tipo} termina com ${sufixo}`);
    const { error } = await supabase.from("destinos").insert({ ...f, jid });
    if (error) setErro(error.message); else { setF({ nome: "", tipo: f.tipo, jid: "" }); carregar(); }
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
      <form className="cartao linha" onSubmit={adicionar}>
        <label>Nome<input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required placeholder="Ofertas VIP #1" /></label>
        <label>Tipo
          <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as "grupo" | "canal" })}>
            <option value="grupo">Grupo</option><option value="canal">Canal</option>
          </select>
        </label>
        <label className="cresce">ID no WhatsApp
          <input value={f.jid} onChange={(e) => setF({ ...f, jid: e.target.value })} required
            placeholder={f.tipo === "grupo" ? "120363000000000000@g.us" : "120363000000000000@newsletter"} />
        </label>
        <button className="primario">Adicionar</button>
      </form>
      {erro && <p className="erro">{erro}</p>}
      <details className="dica">
        <summary>Como descobrir o ID do grupo ou canal</summary>
        No painel da Evolution API, abra a instância e liste os grupos (<code>GET /group/fetchAllGroups/&lt;instância&gt;</code>) ou os canais (<code>/newsletter</code>). O número do robô precisa ser administrador do grupo ou canal. Na hora de conectar, o Claude faz isso pelo senhor.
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

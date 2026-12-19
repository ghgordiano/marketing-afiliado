import { useCallback, useEffect, useState } from "react";
import { chamarFuncao, NOME_PLAT, supabase, type Disparo } from "../supabase";

const fmt = (d: string | null) => d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export default function Fila() {
  const [itens, setItens] = useState<Disparo[]>([]);
  const [filtro, setFiltro] = useState("pendente");
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(async () => {
    let q = supabase.from("disparos")
      .select("*, ofertas(titulo, plataforma), destinos(nome, tipo)")
      .order(filtro === "pendente" ? "agendado_para" : "criado_em", { ascending: filtro === "pendente" })
      .limit(200);
    if (filtro) q = q.eq("status", filtro);
    const { data } = await q;
    setItens((data ?? []) as Disparo[]);
  }, [filtro]);

  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 15000);
    return () => clearInterval(t);
  }, [carregar]);

  async function cancelar(id: string) {
    await supabase.from("disparos").update({ status: "cancelado" }).eq("id", id).eq("status", "pendente");
    carregar();
  }
  async function reenviar(id: string) {
    await supabase.from("disparos").update({ status: "pendente", tentativas: 0, erro: null }).eq("id", id);
    carregar();
  }
  async function enviarAgora(id: string) {
    setAviso("Enviando…");
    try { await chamarFuncao("disparar", { disparo_id: id }); setAviso("Enviado!"); }
    catch (e) { setAviso("Erro: " + (e as Error).message); }
    carregar();
  }

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Fila de envio</h1>
          <p className="sub">Ofertas aprovadas esperando a vez de sair pelo robô do WhatsApp, com o horário e o resultado de cada envio.</p>
        </div>
      </div>
      <div className="filtros">
        <div className="pilulas">
          {([["pendente", "Na fila"], ["enviado", "Enviadas"], ["erro", "Com erro"], ["cancelado", "Canceladas"], ["", "Todas"]] as const).map(([s, rotulo]) => (
            <button key={s} className={filtro === s ? "ativa" : ""} onClick={() => setFiltro(s)}>{rotulo}</button>
          ))}
        </div>
      </div>
      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}
      {itens.length === 0 ? <p className="vazio">{filtro === "pendente" ? "Nenhuma oferta na fila. Elas entram aqui quando o senhor aprova uma oferta para o robô do WhatsApp (disponível depois do chip e do servidor)." : "Nada por aqui."}</p> : (
        <table>
          <thead><tr><th>Oferta</th><th>Destino</th><th>Agendado</th><th>Enviado</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {itens.map((d) => (
              <tr key={d.id}>
                <td><span className={`plat ${d.ofertas?.plataforma}`}>{d.ofertas ? NOME_PLAT[d.ofertas.plataforma] : ""}</span> {d.ofertas?.titulo}</td>
                <td>{d.destinos?.nome} <span className="tag">{d.destinos?.tipo}</span></td>
                <td>{fmt(d.agendado_para)}</td>
                <td>{fmt(d.enviado_em)}</td>
                <td><span className={`st ${d.status}`}>{d.status}</span>{d.erro && <div className="erro pequeno">{d.erro}</div>}</td>
                <td className="acoes">
                  {d.status === "pendente" && <><button onClick={() => enviarAgora(d.id)}>Enviar agora</button><button onClick={() => cancelar(d.id)}>Cancelar</button></>}
                  {(d.status === "erro" || d.status === "cancelado") && <button onClick={() => reenviar(d.id)}>Recolocar na fila</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

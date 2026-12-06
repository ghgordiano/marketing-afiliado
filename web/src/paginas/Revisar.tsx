import { useEffect, useState } from "react";
import { chamarFuncao, NOME_PLAT, supabase, whatsHtml, type Destino, type Oferta } from "../supabase";

export default function Revisar({ oferta, fechar }: { oferta: Oferta; fechar: () => void }) {
  const [texto, setTexto] = useState(oferta.texto ?? "");
  const [comImagem, setComImagem] = useState(!!oferta.imagem_url);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [quando, setQuando] = useState("");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    supabase.from("destinos").select("*").eq("ativo", true).order("nome").then(({ data }) => {
      setDestinos((data ?? []) as Destino[]);
      setMarcados((data ?? []).map((d) => d.id));
    });
  }, []);

  async function gerar(usarIa: boolean) {
    setOcupado(true); setMsg(usarIa ? "Gerando texto com IA…" : "");
    try {
      await supabase.from("ofertas").update({ texto }).eq("id", oferta.id);
      const r = await chamarFuncao("gerar-texto", { oferta_id: oferta.id, usar_ia: usarIa });
      setTexto(r.texto); setMsg("");
    } catch (e) { setMsg((e as Error).message); }
    setOcupado(false);
  }

  async function enfileirar(agora: boolean) {
    if (!marcados.length) return setMsg("Escolha pelo menos um grupo ou canal.");
    if (!texto.trim()) return setMsg("O texto está vazio.");
    setOcupado(true); setMsg("");
    try {
      const upd = await supabase.from("ofertas").update({ texto }).eq("id", oferta.id);
      if (upd.error) throw upd.error;
      const p_quando = quando ? new Date(quando).toISOString() : new Date().toISOString();
      const { error } = await supabase.rpc("enfileirar_oferta", { p_oferta: oferta.id, p_destinos: marcados, p_quando });
      if (error) throw error;
      if (!comImagem) {
        await supabase.from("disparos").update({ imagem_url: null })
          .eq("oferta_id", oferta.id).eq("status", "pendente");
      }
      if (agora) {
        const { data: fila } = await supabase.from("disparos").select("id")
          .eq("oferta_id", oferta.id).eq("status", "pendente").in("destino_id", marcados);
        for (const d of fila ?? []) await chamarFuncao("disparar", { disparo_id: d.id });
        setMsg("Enviado!");
      } else {
        setMsg(quando ? "Agendado." : "Adicionado à fila. O robô envia respeitando o intervalo configurado.");
      }
      setTimeout(fechar, 900);
    } catch (e) { setMsg((e as Error).message); }
    setOcupado(false);
  }

  const alternar = (id: string) => setMarcados((m) => m.includes(id) ? m.filter((x) => x !== id) : [...m, id]);

  return (
    <div className="modal" onClick={fechar}>
      <div className="janela larga" onClick={(e) => e.stopPropagation()}>
        <div className="barra">
          <h2>Revisar oferta · {NOME_PLAT[oferta.plataforma]}</h2>
          <button className="link" onClick={fechar}>Fechar ✕</button>
        </div>
        <div className="colunas">
          <div>
            <label>Texto da mensagem
              <textarea rows={11} value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <div className="acoes">
              <button onClick={() => gerar(false)} disabled={ocupado}>Refazer pelo modelo</button>
              <button onClick={() => gerar(true)} disabled={ocupado}>✨ Reescrever com IA</button>
            </div>
            {oferta.imagem_url && (
              <label className="inline"><input type="checkbox" checked={comImagem} onChange={(e) => setComImagem(e.target.checked)} /> Enviar com a foto do produto</label>
            )}
            <p className="dica">Link de afiliado: {oferta.link_afiliado
              ? <a href={oferta.link_afiliado} target="_blank" rel="noreferrer">{oferta.link_afiliado}</a>
              : <b className="erro">não definido — o texto usará o link comum do produto (sem comissão)</b>}</p>

            <h4>Enviar para</h4>
            {destinos.length === 0 && <p className="dica">Cadastre um grupo ou canal na aba “Grupos e canais”.</p>}
            {destinos.map((d) => (
              <label key={d.id} className="inline">
                <input type="checkbox" checked={marcados.includes(d.id)} onChange={() => alternar(d.id)} />
                {d.nome} <span className="tag">{d.tipo}</span>
              </label>
            ))}
            <label>Agendar para (opcional)
              <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
            </label>
            {msg && <p className="aviso">{msg}</p>}
            <div className="acoes">
              <button className="primario" onClick={() => enfileirar(false)} disabled={ocupado}>{quando ? "Agendar" : "Colocar na fila"}</button>
              {!quando && <button onClick={() => enfileirar(true)} disabled={ocupado}>Enviar agora</button>}
            </div>
          </div>
          <div>
            <h4>Prévia no WhatsApp</h4>
            <div className="whats">
              <div className="balao">
                {comImagem && oferta.imagem_url && <img src={oferta.imagem_url} alt="" />}
                <div dangerouslySetInnerHTML={{ __html: whatsHtml(texto) }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { chamarFuncao, NOME_PLAT, supabase, whatsHtml, type Destino, type Oferta } from "../supabase";

export default function Revisar({ oferta, fechar }: { oferta: Oferta; fechar: () => void }) {
  const [texto, setTexto] = useState(oferta.texto ?? "");
  const [linkAf, setLinkAf] = useState(oferta.link_afiliado ?? "");
  const [comImagem, setComImagem] = useState(!!oferta.imagem_url);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [quando, setQuando] = useState("");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [abriuWhats, setAbriuWhats] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [igImagem, setIgImagem] = useState(oferta.ig_imagem_url ?? "");
  const [igLegenda, setIgLegenda] = useState(oferta.ig_legenda ?? "");
  const [igStatus, setIgStatus] = useState(oferta.ig_status ?? null);
  const [igMsg, setIgMsg] = useState("");

  useEffect(() => {
    supabase.from("destinos").select("*").eq("ativo", true).order("nome").then(({ data }) => {
      setDestinos((data ?? []) as Destino[]);
      setMarcados((data ?? []).map((d) => d.id));
    });
  }, []);

  /** Troca, no texto, o link antigo pelo de afiliado e salva na oferta */
  function aplicarLink(novo: string) {
    const antigo = linkAf || oferta.link_produto || "";
    setLinkAf(novo);
    if (novo && antigo && texto.includes(antigo)) setTexto(texto.replaceAll(antigo, novo));
  }

  async function gerarLinkML() {
    if (oferta.link_produto) await navigator.clipboard.writeText(oferta.link_produto).catch(() => {});
    window.open("https://www.mercadolivre.com.br/l/afiliados-gerar-link", "_blank");
  }

  async function gerar(usarIa: boolean) {
    setOcupado(true); setMsg(usarIa ? "Gerando texto com IA…" : "");
    try {
      await supabase.from("ofertas").update({ texto, link_afiliado: linkAf || null }).eq("id", oferta.id);
      const r = await chamarFuncao("gerar-texto", { oferta_id: oferta.id, usar_ia: usarIa });
      setTexto(r.texto); setMsg("");
    } catch (e) { setMsg((e as Error).message); }
    setOcupado(false);
  }

  async function enfileirar(agora: boolean) {
    if (!marcados.length) return setMsg("Escolha pelo menos um grupo ou canal.");
    if (!texto.trim()) return setMsg("O texto está vazio.");
    if (!linkAf && !confirm("Esta oferta está sem link de afiliado (não gera comissão). Enviar mesmo assim?")) return;
    setOcupado(true); setMsg("");
    try {
      const upd = await supabase.from("ofertas").update({ texto, link_afiliado: linkAf || null }).eq("id", oferta.id);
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
        let aviso = "Enviado!";
        for (const d of fila ?? []) { const r = await chamarFuncao("disparar", { disparo_id: d.id }); if (r?.motivo) aviso = r.motivo; }
        setMsg(aviso);
      } else {
        setMsg(quando ? "Agendado." : "Adicionado à fila. O robô envia respeitando o intervalo configurado.");
      }
      setTimeout(fechar, 900);
    } catch (e) { setMsg((e as Error).message); }
    setOcupado(false);
  }

  /** Envio manual: abre o WhatsApp do próprio usuário com o texto pronto (sem API, sem risco ao número) */
  async function abrirWhatsApp() {
    await supabase.from("ofertas").update({ texto, link_afiliado: linkAf || null }).eq("id", oferta.id);
    // Deixa o texto também na área de transferência: se algum emoji chegar quebrado, basta apagar e colar
    await navigator.clipboard.writeText(texto).catch(() => {});
    const t = encodeURIComponent(texto);
    // O wa.me passa por redirecionamentos que quebram emojis; vai direto ao app (celular) ou ao WhatsApp Web (computador)
    const celular = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    window.open(celular ? `whatsapp://send?text=${t}` : `https://web.whatsapp.com/send?text=${t}`, "_blank", "noopener");
    setAbriuWhats(true);
  }

  async function copiarTexto() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch { setMsg("Não foi possível copiar. Selecione o texto e use Ctrl + C."); }
  }

  async function marcarEnviada() {
    setOcupado(true);
    const { error } = await supabase.from("ofertas")
      .update({ status: "enviada", texto, link_afiliado: linkAf || null }).eq("id", oferta.id);
    if (error) { setMsg(error.message); setOcupado(false); return; }
    await supabase.from("atividades").insert({ agente: "Publicador", acao: `Enviou "${oferta.titulo}"`, detalhe: "Envio manual pelo WhatsApp do diretor" });
    fechar();
  }

  /** Carlitos Tevez: gera a arte e a legenda do post (não publica nada) */
  async function previaInstagram() {
    setIgMsg("Carlitos Tevez está montando a arte…");
    try {
      const r = await chamarFuncao("instagram", { acao: "previa", oferta_id: oferta.id });
      if (!r.ok) throw new Error(r.erro);
      setIgImagem(r.imagem_url); setIgLegenda(r.legenda); setIgMsg("");
    } catch (e) { setIgMsg((e as Error).message); }
  }

  async function filaInstagram(entrar: boolean) {
    const novo = entrar ? "fila" : null;
    const { error } = await supabase.from("ofertas").update({ ig_status: novo, ig_legenda: igLegenda || null }).eq("id", oferta.id);
    if (error) return setIgMsg(error.message);
    setIgStatus(novo);
    setIgMsg(entrar ? "Na fila do Instagram. O Carlitos publica quando a publicação estiver ligada." : "Retirada da fila do Instagram.");
  }

  const alternar = (id: string) => setMarcados((m) => m.includes(id) ? m.filter((x) => x !== id) : [...m, id]);

  return (
    <div className="modal" onClick={fechar}>
      <div className="janela larga" onClick={(e) => e.stopPropagation()}>
        <div className="barra">
          <div>
            <h2>Revisar oferta · {NOME_PLAT[oferta.plataforma]}</h2>
            {oferta.nota_ia != null && (
              <p className="curador" style={{ marginTop: ".5rem" }}>
                <span className={`nota-ia ${oferta.nota_ia >= 80 ? "alta" : oferta.nota_ia >= 50 ? "media" : "baixa"}`}>{oferta.nota_ia}</span>
                <span>Seedorf: {oferta.motivo_ia}</span>
              </p>
            )}
          </div>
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
            {oferta.imagem_url && destinos.length > 0 && (
              <label className="inline"><input type="checkbox" checked={comImagem} onChange={(e) => setComImagem(e.target.checked)} /> Enviar com a foto do produto</label>
            )}
            <label>Link de afiliado
              <input value={linkAf} onChange={(e) => aplicarLink(e.target.value)}
                placeholder={oferta.plataforma === "mercadolivre" ? "Cole aqui o link gerado na Central de Afiliados do ML" : "Link de afiliado"} />
            </label>
            {!linkAf && (
              <p className="dica erro">Sem link de afiliado esta venda não gera comissão.
                {oferta.plataforma === "mercadolivre" && oferta.link_produto && <> Clique em <button type="button" onClick={gerarLinkML}>Copiar link e abrir o gerador do ML</button>, cole no gerador e traga o link de volta aqui.</>}
              </p>
            )}

            <h4>Envio automático pelo robô</h4>
            {destinos.length === 0 && <p className="dica">Disponível quando o WhatsApp do robô estiver conectado e houver um grupo ou canal cadastrado em “Grupos e canais”. Por enquanto, use o envio pelo seu WhatsApp, ao lado.</p>}
            {destinos.map((d) => (
              <label key={d.id} className="inline">
                <input type="checkbox" checked={marcados.includes(d.id)} onChange={() => alternar(d.id)} />
                {d.nome} <span className="tag">{d.tipo}</span>
              </label>
            ))}
            {destinos.length > 0 && (
              <label>Agendar para (opcional)
                <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
              </label>
            )}
            {msg && <p className="aviso">{msg}</p>}
            {destinos.length > 0 && (
              <div className="acoes">
                <button className="enviar" onClick={() => enfileirar(false)} disabled={ocupado}>{quando ? "Agendar" : "Colocar na fila"}</button>
                {!quando && <button onClick={() => enfileirar(true)} disabled={ocupado}>Enviar agora</button>}
              </div>
            )}
          </div>
          <div>
            <h4>Como vai aparecer no WhatsApp</h4>
            <div className="whats">
              <div className="balao">
                {comImagem && destinos.length > 0 && oferta.imagem_url && <img src={oferta.imagem_url} alt="" />}
                <div dangerouslySetInnerHTML={{ __html: whatsHtml(texto) }} />
              </div>
            </div>

            <div className="cartao envio-manual">
              <h4>Enviar pelo seu WhatsApp</h4>
              <p className="dica">Abre o WhatsApp com o texto e o link prontos. Escolha o grupo e toque em enviar. Para o canal, use “Copiar texto” e cole.</p>
              <div className="acoes">
                <button className="enviar" onClick={abrirWhatsApp} disabled={ocupado || !texto.trim()}>Enviar pelo meu WhatsApp</button>
                <button onClick={copiarTexto} disabled={!texto.trim()}>{copiado ? "Copiado!" : "Copiar texto"}</button>
              </div>
              {abriuWhats && (
                <div className="confirmar-envio">
                  <span className="dica">O texto também foi copiado. Se algum emoji aparecer como �, apague a mensagem e cole com Ctrl + V.</span>
                  <span>Já enviou no grupo?</span>
                  <button className="primario" onClick={marcarEnviada} disabled={ocupado}>Marcar como enviada</button>
                </div>
              )}
              {!linkAf && <p className="dica erro">Atenção: sem link de afiliado, essa venda não gera comissão.</p>}
            </div>

            <div className="cartao envio-manual">
              <h4>Instagram · Carlitos Tevez</h4>
              {!igImagem && <p className="dica">Gera a arte do post (foto, preço e selo de desconto) e a legenda. Nada é publicado.</p>}
              {igImagem && <img className="ig-previa" src={igImagem} alt="Prévia do post no Instagram" />}
              {igImagem && (
                <label>Legenda
                  <textarea rows={7} value={igLegenda} onChange={(e) => setIgLegenda(e.target.value)} />
                </label>
              )}
              {igMsg && <p className="aviso">{igMsg}</p>}
              <div className="acoes">
                <button onClick={previaInstagram} disabled={!oferta.imagem_url}>{igImagem ? "Refazer arte" : "Gerar prévia do post"}</button>
                {igImagem && igStatus !== "publicado" && (igStatus === "fila"
                  ? <button onClick={() => filaInstagram(false)}>Tirar da fila do Instagram</button>
                  : <button className="primario" onClick={() => filaInstagram(true)}>Colocar na fila do Instagram</button>)}
              </div>
              {igStatus === "publicado" && <p className="dica">Já publicada no Instagram.</p>}
              {igStatus === "erro" && oferta.ig_erro && <p className="dica erro">Última tentativa falhou: {oferta.ig_erro}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

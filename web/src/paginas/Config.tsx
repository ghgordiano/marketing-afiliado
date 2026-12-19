import { useEffect, useState } from "react";
import { chamarFuncao, montarTexto, supabase, whatsHtml } from "../supabase";

const RETORNO_ML: Record<string, string> = {
  ok: "✅ Conta do Mercado Livre conectada! A coleta diária já pode buscar ofertas lá.",
  erro: "Não foi possível concluir a conexão com o Mercado Livre. Confira o Client ID, a Secret Key e a URI de redirecionamento.",
  invalido: "A conexão com o Mercado Livre expirou ou veio incompleta. Tente de novo.",
  sem_renovacao: "⚠️ Conectou, mas o Mercado Livre não liberou a renovação automática. No DevCenter, em Editar → Permissões, marque \"offline_access\" (acesso sem estar logado) e conecte de novo.",
};

type Cfg = {
  intervalo_minutos: number; limite_diario: number; janela_envio: { inicio: number; fim: number };
  palavras_busca: string[]; ofertas_por_palavra: number; desconto_minimo: number; modelo_texto: string; amazon_tag: string;
};

const EXEMPLO = {
  titulo: "Fone de Ouvido Bluetooth TWS com Cancelamento de Ruído", preco: 59.9, preco_original: 129.9,
  cupom: "PROMO10", link_afiliado: "https://s.shopee.com.br/exemplo",
};

export default function Config() {
  const [c, setC] = useState<Cfg | null>(null);
  const [palavras, setPalavras] = useState("");
  const [msg, setMsg] = useState(() => {
    const q = new URLSearchParams(location.search);
    const r = q.get("ml"), motivo = q.get("motivo");
    if (r) history.replaceState(null, "", location.pathname);
    return r ? (RETORNO_ML[r] ?? "") + (motivo ? ` Motivo: ${motivo}` : "") : "";
  });

  async function conectarML() {
    try {
      const { url } = await chamarFuncao("ml-oauth", {});
      location.href = url;
    } catch (e) { setMsg((e as Error).message); }
  }

  useEffect(() => {
    supabase.from("config").select("chave, valor").then(({ data }) => {
      const m = Object.fromEntries((data ?? []).map((r) => [r.chave, r.valor])) as Cfg;
      m.amazon_tag ??= "";
      m.ofertas_por_palavra ??= 10;
      setC(m); setPalavras((m.palavras_busca ?? []).join("\n"));
    });
  }, []);

  if (!c) return null;

  async function salvar() {
    const final = { ...c!, palavras_busca: palavras.split("\n").map((p) => p.trim()).filter(Boolean) };
    const linhas = Object.entries(final).map(([chave, valor]) => ({ chave, valor }));
    const { error } = await supabase.from("config").upsert(linhas);
    setMsg(error ? error.message : "Configurações salvas.");
  }

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Configurações</h1>
          <p className="sub">Regras de envio, busca de ofertas, contas das lojas e o modelo do texto. Depois de mudar, clique em Salvar.</p>
        </div>
        <button className="primario" onClick={salvar}>Salvar</button>
      </div>
      {msg && <p className="aviso" onClick={() => setMsg("")}>{msg}</p>}
      <div className="colunas">
        <div className="cartao">
          <h3>Envio pelo WhatsApp</h3>
          <p className="dica">Valem quando o robô do WhatsApp estiver conectado (chip e servidor). Até lá, o envio é manual.</p>
          <div className="linha">
            <label>Intervalo entre envios (min)<input type="number" min={1} value={c.intervalo_minutos} onChange={(e) => setC({ ...c, intervalo_minutos: Number(e.target.value) })} /></label>
            <label>Limite por dia<input type="number" min={1} value={c.limite_diario} onChange={(e) => setC({ ...c, limite_diario: Number(e.target.value) })} /></label>
          </div>
          <div className="linha">
            <label>Envia a partir de (h)<input type="number" min={0} max={23} value={c.janela_envio.inicio} onChange={(e) => setC({ ...c, janela_envio: { ...c.janela_envio, inicio: Number(e.target.value) } })} /></label>
            <label>Até (h)<input type="number" min={1} max={24} value={c.janela_envio.fim} onChange={(e) => setC({ ...c, janela_envio: { ...c.janela_envio, fim: Number(e.target.value) } })} /></label>
          </div>
          <p className="dica">Intervalos maiores e limite diário baixo reduzem o risco de bloqueio do número.</p>

          <h3>Busca automática de ofertas</h3>
          <p className="dica">Todo dia às 07h o Garro busca na Shopee (pelas palavras dos <b>Nichos</b> ativos) e na Nike, e coloca as melhores em “Escolher ofertas”.</p>
          <label>Ofertas por palavra-chave<input type="number" min={1} max={30} value={c.ofertas_por_palavra} onChange={(e) => setC({ ...c, ofertas_por_palavra: Number(e.target.value) })} /></label>
          <label>Desconto mínimo para entrar na lista (%)<input type="number" min={0} max={95} value={c.desconto_minimo} onChange={(e) => setC({ ...c, desconto_minimo: Number(e.target.value) })} /></label>

          <h3>Mercado Livre</h3>
          <p className="dica">A conta conectada traz os “Mais vendidos ML” todo dia. Se o Mercado Livre desconectar no futuro, é só conectar de novo.</p>
          <button type="button" onClick={conectarML}>Conectar conta do Mercado Livre</button>

          <h3>Amazon</h3>
          <p className="dica">Todo link da Amazon cadastrado no painel recebe esta tag sozinho, para a comissão cair na sua conta.</p>
          <label>Tag de associado<input value={c.amazon_tag} onChange={(e) => setC({ ...c, amazon_tag: e.target.value })} placeholder="seunome-20" /></label>
        </div>
        <div className="cartao">
          <h3>Modelo do texto</h3>
          <p className="dica">É o texto que o Doutor Sócrates monta para cada oferta no WhatsApp. As palavras entre chaves são trocadas pelos dados da oferta: <code>{"{titulo}"}</code> <code>{"{de_por}"}</code> <code>{"{cupom}"}</code> <code>{"{loja}"}</code> <code>{"{link}"}</code></p>
          <textarea rows={9} value={c.modelo_texto} onChange={(e) => setC({ ...c, modelo_texto: e.target.value })} />
          <h4>Prévia</h4>
          <div className="whats"><div className="balao" dangerouslySetInnerHTML={{ __html: whatsHtml(montarTexto(c.modelo_texto, EXEMPLO)) }} /></div>
        </div>
      </div>
    </section>
  );
}

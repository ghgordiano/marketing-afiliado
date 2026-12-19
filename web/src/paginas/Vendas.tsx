import { useCallback, useEffect, useMemo, useState } from "react";
import { brl, chamarFuncao, supabase } from "../supabase";

type Venda = {
  id: string; plataforma: string; pedido_id: string; produto: string | null; imagem_url: string | null;
  quantidade: number; valor_compra: number | null; comissao: number | null; status: string | null;
  data_compra: string | null; origem: string;
};

const LOJAS: Record<string, string> = {
  shopee: "Shopee", mercadolivre: "Mercado Livre", amazon: "Amazon", magalu: "Magalu", casasbahia: "Casas Bahia", outra: "Outra",
};
const PERIODOS = [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]] as const;

/** Status que a loja já confirmou (a comissão vai ser paga) */
const confirmada = (s: string | null) => /conclu|complet|valid|aprov|pago|paid/i.test(s ?? "");
const cancelada = (s: string | null) => /cancel|invalid|recus|devolv/i.test(s ?? "");

/** Situação da venda em português (a Shopee manda em inglês) */
function situacao(s: string | null) {
  const t = (s ?? "").toUpperCase();
  if (!t || t === "PENDING" || t === "UNPAID") return "Pendente";
  if (/COMPLET|CONFIRM|PAID|SETTLED|VALID/.test(t)) return "Confirmada";
  if (/CANCEL|INVALID|FAIL|REJECT/.test(t)) return "Cancelada";
  return s!.charAt(0).toUpperCase() + s!.slice(1).toLowerCase();
}

export default function Vendas() {
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [dias, setDias] = useState("30");
  const [aviso, setAviso] = useState("");
  const [atualizando, setAtualizando] = useState(false);
  const [nova, setNova] = useState(false);
  const [f, setF] = useState({ plataforma: "mercadolivre", produto: "", valor_compra: "", comissao: "", data_compra: new Date().toISOString().slice(0, 10) });

  const carregar = useCallback(async () => {
    const desde = new Date(Date.now() - Number(dias) * 86400_000).toISOString();
    const { data } = await supabase.from("vendas").select("*").gte("data_compra", desde).order("data_compra", { ascending: false }).limit(500);
    setVendas((data ?? []) as Venda[]);
  }, [dias]);
  useEffect(() => { carregar(); }, [carregar]);

  const resumo = useMemo(() => {
    const validas = vendas.filter((v) => !cancelada(v.status));
    const soma = (l: Venda[], k: "comissao" | "valor_compra") => l.reduce((t, v) => t + Number(v[k] ?? 0), 0);
    const pedidos = new Set(validas.map((v) => `${v.plataforma}-${v.pedido_id}`)).size;
    const contagem: Record<string, { produto: string; qtd: number; comissao: number }> = {};
    for (const v of validas) {
      const k = v.produto ?? "Sem nome";
      contagem[k] ??= { produto: k, qtd: 0, comissao: 0 };
      contagem[k].qtd += v.quantidade; contagem[k].comissao += Number(v.comissao ?? 0);
    }
    return {
      comissao: soma(validas, "comissao"),
      confirmada: soma(validas.filter((v) => confirmada(v.status)), "comissao"),
      vendido: soma(validas, "valor_compra"),
      pedidos,
      top: Object.values(contagem).sort((a, b) => b.comissao - a.comissao).slice(0, 5),
    };
  }, [vendas]);

  async function atualizar() {
    setAtualizando(true); setAviso("Buscando as vendas na Shopee…");
    try {
      const r = await chamarFuncao("sincronizar-vendas", { dias: Number(dias) });
      setAviso(r.ok ? `Shopee atualizada: ${r.itens} item(ns) vendido(s) no período.` : `Shopee: ${r.erro}`);
      carregar();
    } catch (e) { setAviso("Erro: " + (e as Error).message); }
    setAtualizando(false);
  }

  async function salvarManual(e: React.FormEvent) {
    e.preventDefault();
    const num = (t: string) => (t ? Number(t.replace(",", ".")) : null);
    const { error } = await supabase.from("vendas").insert({
      plataforma: f.plataforma, pedido_id: `manual-${Date.now()}`, produto: f.produto.trim(),
      valor_compra: num(f.valor_compra), comissao: num(f.comissao), status: "Lançada à mão",
      data_compra: new Date(`${f.data_compra}T12:00:00`).toISOString(), origem: "manual",
    });
    if (error) return setAviso(error.message);
    setNova(false); setF({ ...f, produto: "", valor_compra: "", comissao: "" }); setAviso("Venda lançada."); carregar();
  }

  async function remover(v: Venda) {
    if (!confirm(`Apagar a venda “${v.produto}”?`)) return;
    await supabase.from("vendas").delete().eq("id", v.id); carregar();
  }

  const data = (d: string | null) => d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "—";

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Vendas</h1>
          <p className="sub">Compras feitas pelos seus links de afiliado. A Shopee atualiza sozinha todo dia às 6h30.</p>
        </div>
        <div className="acoes">
          <button onClick={atualizar} disabled={atualizando}>{atualizando ? "Atualizando…" : "Atualizar Shopee agora"}</button>
          <button className="primario" onClick={() => setNova(true)}>Lançar venda</button>
        </div>
      </div>

      <div className="filtros">
        <div className="pilulas">
          {PERIODOS.map(([v, r]) => <button key={v} className={dias === v ? "ativa" : ""} aria-pressed={dias === v} onClick={() => setDias(v)}>{r}</button>)}
        </div>
      </div>
      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}

      <div className="status vendas-resumo">
        <div className="kpi"><span className="kpi-num">{brl(resumo.comissao)}</span><span className="kpi-rot">de comissão no período</span></div>
        <div className="kpi"><span className="kpi-num">{brl(resumo.confirmada)}</span><span className="kpi-rot">já confirmada pelas lojas</span></div>
        <div className="kpi"><span className="kpi-num">{resumo.pedidos}</span><span className="kpi-rot">pedido(s) pelos seus links</span></div>
        <div className="kpi"><span className="kpi-num">{brl(resumo.vendido)}</span><span className="kpi-rot">vendidos para o seu público</span></div>
      </div>

      {vendas.length === 0 ? (
        <div className="vazio">
          <h2>Nenhuma venda no período ainda</h2>
          <p>As vendas da Shopee aparecem aqui sozinhas. Para Mercado Livre e outras lojas, confira o painel de afiliados de cada uma e use “Lançar venda”.</p>
          <p className="dica">No Mercado Livre: Hub de afiliados → “Ir para Métricas”.</p>
        </div>
      ) : (
        <div className="colunas vendas-colunas">
          <table>
            <thead><tr><th>Data</th><th>Produto</th><th>Loja</th><th>Compra</th><th>Comissão</th><th>Situação</th><th></th></tr></thead>
            <tbody>
              {vendas.map((v) => (
                <tr key={v.id} className={cancelada(v.status) ? "cancelada" : ""}>
                  <td>{data(v.data_compra)}</td>
                  <td>{v.produto}{v.quantidade > 1 && <span className="tag">×{v.quantidade}</span>}</td>
                  <td>{LOJAS[v.plataforma] ?? v.plataforma}</td>
                  <td>{brl(v.valor_compra)}</td>
                  <td><strong>{brl(v.comissao)}</strong></td>
                  <td><span className={`st ${confirmada(v.status) ? "enviado" : cancelada(v.status) ? "erro" : "pendente"}`}>{situacao(v.status)}</span></td>
                  <td>{v.origem === "manual" && <button className="link" onClick={() => remover(v)}>Apagar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="cartao">
            <h3>Produtos que mais renderam</h3>
            <ol className="ranking">
              {resumo.top.map((t) => <li key={t.produto}><span>{t.produto}</span><strong>{brl(t.comissao)}</strong></li>)}
            </ol>
            <p className="dica">Use isso para escolher os próximos nichos e ofertas.</p>
          </div>
        </div>
      )}

      {nova && (
        <div className="modal" onClick={() => setNova(false)}>
          <form className="janela" onClick={(e) => e.stopPropagation()} onSubmit={salvarManual}>
            <div className="barra"><h2>Lançar venda</h2><button type="button" className="link" onClick={() => setNova(false)}>Fechar ✕</button></div>
            <p className="dica">Para lojas sem integração automática. Copie os dados do painel de afiliados da loja.</p>
            <div className="linha">
              <label>Loja
                <select value={f.plataforma} onChange={(e) => setF({ ...f, plataforma: e.target.value })}>
                  {Object.entries(LOJAS).filter(([k]) => k !== "shopee").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label>Data da compra<input type="date" value={f.data_compra} onChange={(e) => setF({ ...f, data_compra: e.target.value })} required /></label>
            </div>
            <label>Produto<input value={f.produto} onChange={(e) => setF({ ...f, produto: e.target.value })} required /></label>
            <div className="linha">
              <label>Valor da compra (R$)<input inputMode="decimal" value={f.valor_compra} onChange={(e) => setF({ ...f, valor_compra: e.target.value })} /></label>
              <label>Sua comissão (R$)<input inputMode="decimal" value={f.comissao} onChange={(e) => setF({ ...f, comissao: e.target.value })} required /></label>
            </div>
            <div className="acoes"><button className="primario">Salvar venda</button></div>
          </form>
        </div>
      )}
    </section>
  );
}

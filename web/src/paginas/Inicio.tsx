import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { EQUIPE } from "../equipe";

type Ir = (aba: string) => void;
type Dados = { porLoja: Record<string, number>; nichosAtivos: number; destinos: number; amazonTag: string; igLigado: boolean; vendas: number; comissao: number; mlConectado: boolean };

/** Visão geral: de onde vêm as ofertas, por onde saem e o que depende do senhor. */
export default function Inicio({ irPara }: { irPara: Ir }) {
  const [d, setD] = useState<Dados | null>(null);

  useEffect(() => {
    (async () => {
      try {
      const [of, ni, de, cf, ve] = await Promise.all([
        supabase.from("ofertas").select("plataforma").eq("status", "nova"),
        supabase.from("nichos").select("id", { count: "exact", head: true }).eq("ativo", true),
        supabase.from("destinos").select("id", { count: "exact", head: true }).eq("ativo", true),
        supabase.from("config").select("chave, valor").in("chave", ["amazon_tag", "instagram_ligado"]),
        supabase.from("vendas").select("comissao, status"),
      ]);
      const porLoja: Record<string, number> = {};
      for (const o of of.data ?? []) porLoja[o.plataforma] = (porLoja[o.plataforma] ?? 0) + 1;
      const cfg = Object.fromEntries((cf.data ?? []).map((r) => [r.chave, r.valor]));
      const validas = (ve.data ?? []).filter((v) => !/cancel/i.test(v.status ?? ""));
      const { count: ml } = await supabase.from("ml_mais_vendidos").select("id", { count: "exact", head: true });
      setD({
        porLoja, nichosAtivos: ni.count ?? 0, destinos: de.count ?? 0, amazonTag: cfg.amazon_tag ?? "",
        igLigado: cfg.instagram_ligado === true, vendas: validas.length,
        comissao: validas.reduce((s, v) => s + Number(v.comissao ?? 0), 0), mlConectado: (ml ?? 0) > 0,
      });
      } catch {
        // sem conexão com o banco: mostra a página com os números zerados em vez de ficar em branco
        setD({ porLoja: {}, nichosAtivos: 0, destinos: 0, amazonTag: "", igLigado: false, vendas: 0, comissao: 0, mlConectado: false });
      }
    })();
  }, []);

  if (!d) return null;
  const lojas = [
    { nome: "Shopee", modo: "Automática", cls: "auto", texto: "O Garro busca todo dia pelos nichos ativos.", n: d.porLoja.shopee ?? 0, aba: "ofertas" },
    { nome: "Nike", modo: "Automática", cls: "auto", texto: "Maiores baixas de preço da loja oficial, via Awin.", n: d.porLoja.awin ?? 0, aba: "ofertas" },
    { nome: "Mercado Livre", modo: "Cadastro rápido", cls: "rapido", texto: "Mais vendidos do dia; o senhor confere o preço e gera o link.", n: d.porLoja.mercadolivre ?? 0, aba: "ml" },
    { nome: "Amazon", modo: "Cadastro rápido", cls: "rapido", texto: d.amazonTag ? `Cole o link em “Adicionar oferta”: a tag ${d.amazonTag} entra sozinha.` : "Falta a tag de associado.", n: d.porLoja.amazon ?? 0, aba: "ofertas" },
  ];
  const canais = [
    { nome: "WhatsApp", cls: d.destinos ? "auto" : "pendente", modo: d.destinos ? "Envio automático" : "Envio manual", texto: d.destinos ? `${d.destinos} grupo(s)/canal(is) cadastrado(s).` : "Aguardando chip e servidor. Envie pelo botão “Enviar pelo meu WhatsApp”.", aba: "destinos" },
    { nome: "Instagram", cls: d.igLigado ? "auto" : "rapido", modo: d.igLigado ? "Publicação automática" : "Conectado · publica sob comando", texto: "@top.ofertas2k, métricas diárias pelo Carlitos Tevez.", aba: "instagram" },
  ];
  const pendencias = [
    { feito: d.nichosAtivos > 0, texto: "Ativar pelo menos um nicho, para a Shopee buscar ofertas", aba: "nichos" },
    { feito: d.destinos > 0, texto: "Chip do TOP Ofertas no celular antigo, com WhatsApp Business e o canal novo" },
    { feito: d.destinos > 0, texto: "Servidor (VPS) para o robô do WhatsApp" },
    { feito: false, texto: "Dados fiscais e de pagamento na Amazon Associados" },
  ];

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Visão geral</h1>
          <p className="sub">De onde vêm as ofertas, por onde elas saem e o que depende do senhor.</p>
        </div>
        <div className="acoes"><button className="primario" onClick={() => irPara("ofertas")}>Escolher ofertas</button></div>
      </div>

      <h2 className="secao">Como funciona</h2>
      <ol className="fluxo passos">
        <li><span className="num">1</span><strong>Garimpar</strong><span>Garro busca nas lojas</span></li>
        <li><span className="num">2</span><strong>Avaliar</strong><span>Seedorf dá a nota</span></li>
        <li><span className="num">3</span><strong>Escrever</strong><span>Doutor Sócrates monta o texto</span></li>
        <li className="voce"><span className="num">4</span><strong>Aprovar</strong><span>O senhor escolhe</span></li>
        <li><span className="num">5</span><strong>Publicar</strong><span>WhatsApp e Instagram</span></li>
        <li><span className="num">6</span><strong>Vender</strong><span>Comissões na aba Vendas</span></li>
      </ol>

      <div className="inicio-grade">
        <div>
          <h2 className="secao">De onde vêm as ofertas</h2>
          <div className="lista-cartoes">
            {lojas.map((l) => (
              <button key={l.nome} className="cartao linha-cartao" onClick={() => irPara(l.aba)}>
                <div><strong>{l.nome}</strong><span className={`selo-status ${l.cls}`}>{l.modo}</span></div>
                <p className="dica">{l.texto}</p>
                <span className="contagem">{l.n} esperando</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <h2 className="secao">Por onde saem</h2>
          <div className="lista-cartoes">
            {canais.map((c) => (
              <button key={c.nome} className="cartao linha-cartao" onClick={() => irPara(c.aba)}>
                <div><strong>{c.nome}</strong><span className={`selo-status ${c.cls}`}>{c.modo}</span></div>
                <p className="dica">{c.texto}</p>
              </button>
            ))}
          </div>
          <h2 className="secao">Resultados</h2>
          <button className="cartao linha-cartao" onClick={() => irPara("vendas")}>
            <div><strong>{d.vendas} venda(s)</strong><span className="selo-status auto">{d.comissao.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em comissões</span></div>
            <p className="dica">Shopee atualiza sozinha todo dia às 06h30. As outras lojas o senhor lança na aba Vendas.</p>
          </button>
        </div>
      </div>

      <h2 className="secao">Pendências do diretor</h2>
      <ul className="pendencias cartao">
        {pendencias.map((p) => (
          <li key={p.texto} className={p.feito ? "feito" : ""}>
            <span className="check" aria-hidden="true">{p.feito ? "✓" : ""}</span>
            <span>{p.texto}</span>
            {p.aba && !p.feito && <button className="link" onClick={() => irPara(p.aba!)}>Resolver</button>}
          </li>
        ))}
      </ul>

      <h2 className="secao">A equipe</h2>
      <div className="mini-equipe">
        {EQUIPE.map((m) => (
          <button key={m.cargo} className={`mini ${m.situacao}`} onClick={() => irPara("equipe")} title={m.faz.join(" · ")}>
            <span className="avatar">{m.sigla}</span>
            <span><strong>{m.nome}</strong><small>{m.resumo}</small></span>
          </button>
        ))}
      </div>
    </section>
  );
}

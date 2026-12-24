import { useCallback, useEffect, useState } from "react";
import { chamarFuncao, supabase } from "../supabase";

type Nicho = { id: string; nome: string; palavras: string[]; ativo: boolean };

const SUGESTOES = ["Pets", "Bebês e mamães", "Games", "Fitness", "Cozinha", "Ferramentas", "Maquiagem", "Papelaria"];

export default function Nichos() {
  const [nichos, setNichos] = useState<Nicho[]>([]);
  const [contagem, setContagem] = useState<Record<string, number>>({});
  const [editando, setEditando] = useState<Record<string, string>>({});
  const [novo, setNovo] = useState({ nome: "", palavras: "" });
  const [aviso, setAviso] = useState("");
  const [buscando, setBuscando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [{ data: n }, { data: o }] = await Promise.all([
      supabase.from("nichos").select("*").order("ativo", { ascending: false }).order("nome"),
      supabase.from("ofertas").select("nicho").eq("status", "nova").not("nicho", "is", null),
    ]);
    setNichos((n ?? []) as Nicho[]);
    const c: Record<string, number> = {};
    for (const r of o ?? []) c[r.nicho as string] = (c[r.nicho as string] ?? 0) + 1;
    setContagem(c);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  // aceita uma palavra por linha ou separadas por vírgula / ponto e vírgula; tira pontuação solta nas pontas
  const separar = (t: string) => [...new Set(t.split(/[\n,;]/).map((p) => p.replace(/^[\s.:;,-]+|[\s.:;,-]+$/g, "").replace(/\s+/g, " ")).filter(Boolean))];

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    const palavras = separar(novo.palavras);
    if (!palavras.length) return setAviso("Inclua pelo menos uma palavra-chave.");
    const { error } = await supabase.from("nichos").insert({ nome: novo.nome.trim(), palavras });
    if (error) return setAviso(error.code === "23505" ? "Já existe um nicho com esse nome." : error.message);
    setNovo({ nome: "", palavras: "" }); setAviso(`Nicho criado. O Garro começa a buscar nele amanhã às 7h, ou agora mesmo em “Buscar agora”.`);
    carregar();
  }

  async function salvarPalavras(n: Nicho) {
    const texto = editando[n.id];
    if (texto === undefined) return;
    const palavras = separar(texto);
    await supabase.from("nichos").update({ palavras }).eq("id", n.id);
    setEditando((e) => { const c = { ...e }; delete c[n.id]; return c; });
    setAviso(`Palavras de “${n.nome}” salvas.`); carregar();
  }

  async function alternar(n: Nicho) {
    await supabase.from("nichos").update({ ativo: !n.ativo }).eq("id", n.id); carregar();
  }

  async function remover(n: Nicho) {
    if (!confirm(`Remover o nicho “${n.nome}”? As ofertas já encontradas continuam no painel.`)) return;
    await supabase.from("nichos").delete().eq("id", n.id); carregar();
  }

  async function buscarAgora(n: Nicho) {
    setBuscando(n.id); setAviso(`O Garro está buscando ofertas de “${n.nome}”…`);
    const partes: string[] = [];
    for (const [fn, loja] of [["coletar-shopee", "Shopee"], ["coletar-mercadolivre", "Mercado Livre"]]) {
      try {
        const r = await chamarFuncao(fn, { nicho_id: n.id });
        partes.push(r.ok ? `${loja}: ${r.novas} nova(s)` : `${loja}: ${r.erro}`);
      } catch (e) { partes.push(`${loja}: ${(e as Error).message}`); }
    }
    setAviso(`${n.nome} · ${partes.join(" · ")}`); setBuscando(null); carregar();
  }

  const ativos = nichos.filter((n) => n.ativo).length;

  return (
    <section>
      <div className="barra">
        <div>
          <h1>Nichos</h1>
          <p className="sub">{ativos} nicho(s) ativo(s). Todo dia às 7h o Garro busca ofertas com as palavras-chave de cada nicho ativo.</p>
        </div>
      </div>
      {aviso && <p className="aviso" onClick={() => setAviso("")}>{aviso}</p>}

      <div className="nichos">
        {nichos.map((n) => (
          <article key={n.id} className={`nicho ${n.ativo ? "" : "pausado"}`}>
            <div className="nicho-topo">
              <h3>{n.nome}</h3>
              <label className="interruptor" title={n.ativo ? "Pausar este nicho" : "Ativar este nicho"}>
                <input type="checkbox" checked={n.ativo} onChange={() => alternar(n)} />
                <span>{n.ativo ? "Ativo" : "Pausado"}</span>
              </label>
            </div>
            <p className="dica">{contagem[n.nome] ? `${contagem[n.nome]} oferta(s) esperando sua escolha` : "Nenhuma oferta nova no momento"}</p>
            <label>Palavras-chave (uma por linha ou separadas por vírgula)
              <textarea rows={4} value={editando[n.id] ?? n.palavras.join("\n")}
                onChange={(e) => setEditando({ ...editando, [n.id]: e.target.value })} />
            </label>
            <div className="acoes">
              {editando[n.id] !== undefined && <button className="primario" onClick={() => salvarPalavras(n)}>Salvar palavras</button>}
              <button onClick={() => buscarAgora(n)} disabled={buscando !== null || !n.palavras.length}>{buscando === n.id ? "Buscando…" : "Buscar agora"}</button>
              <button className="link" onClick={() => remover(n)}>Remover</button>
            </div>
          </article>
        ))}

        <form className="nicho novo" onSubmit={criar}>
          <h3>Novo nicho</h3>
          <label>Nome<input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} required placeholder="Ex.: Pets" /></label>
          <label>Palavras-chave<textarea rows={4} value={novo.palavras} onChange={(e) => setNovo({ ...novo, palavras: e.target.value })} placeholder={"ração gato\narranhador\ncaminha pet"} /></label>
          <p className="dica">Ideias: {SUGESTOES.map((s, i) => (
            <button key={s} type="button" className="link sugestao" onClick={() => setNovo({ ...novo, nome: s })}>{s}{i < SUGESTOES.length - 1 ? "," : ""}</button>
          ))}</p>
          <div className="acoes"><button className="primario">Criar nicho</button></div>
        </form>
      </div>
      <p className="dica">Dica: palavras específicas trazem ofertas melhores. “sabonete facial vitamina c” funciona melhor que só “sabonete”.</p>
    </section>
  );
}

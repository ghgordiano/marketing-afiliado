import { useEffect, useState } from "react";
import { supabase } from "./supabase";

type Numeros = { novas: number; fila: number; hoje: number; ultimo: string | null };

/** Próxima coleta automática: todo dia às 07:07 em Brasília (10:07 UTC) */
function proximaColeta() {
  const agora = new Date();
  const p = new Date(agora);
  p.setUTCHours(10, 7, 0, 0);
  if (p <= agora) p.setUTCDate(p.getUTCDate() + 1);
  const hoje = p.toDateString() === agora.toDateString();
  return `${hoje ? "hoje" : "amanhã"}, 07h`;
}

const hora = (d: string) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Faixa de status ao vivo: o que a equipe de robôs está fazendo agora */
export default function Status({ irPara }: { irPara: (aba: "ofertas" | "fila") => void }) {
  const [n, setN] = useState<Numeros | null>(null);

  useEffect(() => {
    async function carregar() {
      const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
      const [novas, fila, hoje, ultimo] = await Promise.all([
        supabase.from("ofertas").select("id", { count: "exact", head: true }).eq("status", "nova"),
        supabase.from("disparos").select("id", { count: "exact", head: true }).eq("status", "pendente"),
        supabase.from("disparos").select("id", { count: "exact", head: true }).eq("status", "enviado").gte("enviado_em", inicio.toISOString()),
        supabase.from("disparos").select("enviado_em").eq("status", "enviado").order("enviado_em", { ascending: false }).limit(1).maybeSingle(),
      ]);
      setN({ novas: novas.count ?? 0, fila: fila.count ?? 0, hoje: hoje.count ?? 0, ultimo: ultimo.data?.enviado_em ?? null });
    }
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <section className="status" aria-label="Situação do robô">
      <button className="kpi" onClick={() => irPara("ofertas")}>
        <span className="kpi-num">{n?.novas ?? "–"}</span>
        <span className="kpi-rot">ofertas esperando sua escolha</span>
      </button>
      <button className="kpi" onClick={() => irPara("fila")}>
        <span className="kpi-num">{n?.fila ?? "–"}</span>
        <span className="kpi-rot">na fila para enviar</span>
      </button>
      <div className="kpi">
        <span className="kpi-num">{n?.hoje ?? "–"}</span>
        <span className="kpi-rot">{n?.ultimo ? `enviadas hoje, a última às ${hora(n.ultimo)}` : "enviadas hoje"}</span>
      </div>
      <div className="kpi">
        <span className="kpi-num pequeno-num">{proximaColeta()}</span>
        <span className="kpi-rot">próxima busca automática de ofertas</span>
      </div>
    </section>
  );
}

import Marca from "./Marca";
import Status from "./Status";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import Ofertas from "./paginas/Ofertas";
import Fila from "./paginas/Fila";
import Destinos from "./paginas/Destinos";
import Config from "./paginas/Config";
import Equipe from "./paginas/Equipe";
import Nichos from "./paginas/Nichos";
import Vendas from "./paginas/Vendas";
import Instagram from "./paginas/Instagram";
import MaisVendidosML from "./paginas/MaisVendidosML";
import Inicio from "./paginas/Inicio";
import Login from "./paginas/Login";
import TrocarSenha from "./paginas/TrocarSenha";

const ICONES: Record<string, string> = {
  inicio: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  ofertas: "M4 7h9l7 7-6 6-7-7V7zM8 10.5a1 1 0 1 0 0-.01",
  ml: "M3 12l4-4 4 3 5-5 5 5M3 19h18",
  instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.5 6.5h0",
  vendas: "M4 19V10M10 19V5M16 19v-7M21 19H3",
  nichos: "M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v6H4zM13 14h7v6h-7z",
  equipe: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.7-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.5M18 14c2 .6 3 2.3 3 5",
  fila: "M5 7h14M5 12h14M5 17h9",
  destinos: "M5 6h14v9H9l-4 3V6z",
  config: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v2M12 19v2M4.2 7l1.8 1M18 16l1.8 1M4.2 17l1.8-1M18 8l1.8-1",
};

const GRUPOS = [
  { titulo: "", abas: [["inicio", "Visão geral"]] },
  { titulo: "Ofertas", abas: [["ofertas", "Escolher ofertas"], ["ml", "Mais vendidos ML"], ["fila", "Fila de envio"]] },
  { titulo: "Divulgação", abas: [["instagram", "Instagram"], ["destinos", "Grupos e canais"]] },
  { titulo: "Resultados", abas: [["vendas", "Vendas"]] },
  { titulo: "Ajustes", abas: [["nichos", "Nichos"], ["equipe", "Equipe"], ["config", "Configurações"]] },
] as const;
type Aba = (typeof GRUPOS)[number]["abas"][number][0];

export default function App() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [aba, setAba] = useState<Aba>(new URLSearchParams(location.search).has("ml") ? "config" : "inicio");
  const [trocarSenha, setTrocarSenha] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      setSessao(s);
      if (evento === "PASSWORD_RECOVERY") setTrocarSenha(true); // veio do link "esqueci minha senha"
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (sessao === undefined) return null;
  if (!sessao) return <Login />;

  return (
    <div className="app">
      <aside className="lateral">
        <Marca />
        <nav aria-label="Seções">
          {GRUPOS.map((g) => (
            <div key={g.titulo || "topo"} className="grupo">
              {g.titulo && <span className="grupo-titulo">{g.titulo}</span>}
              {g.abas.map(([k, r]) => (
                <button key={k} className={aba === k ? "ativa" : ""} aria-current={aba === k ? "page" : undefined} onClick={() => setAba(k)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[k]} /></svg>
                  {r}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="robo">
          <span className="pulso" aria-hidden="true" />
          <div>
            <strong>Equipe trabalhando</strong>
            <span>Buscas às 7h · notas de hora em hora · relatório às 21h30</span>
          </div>
        </div>
        <div className="conta">
          <span title={sessao.user.email}>{sessao.user.email}</span>
          <button className="link" onClick={() => setTrocarSenha(true)}>Alterar senha</button>
          <button className="link" onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </aside>
      <main>
        <Status irPara={setAba} />
        {aba === "inicio" && <Inicio irPara={(a) => setAba(a as Aba)} />}
        {aba === "ofertas" && <Ofertas />}
        {aba === "nichos" && <Nichos />}
        {aba === "vendas" && <Vendas />}
        {aba === "instagram" && <Instagram />}
        {aba === "ml" && <MaisVendidosML />}
        {aba === "equipe" && <Equipe />}
        {aba === "fila" && <Fila />}
        {aba === "destinos" && <Destinos />}
        {aba === "config" && <Config />}
      </main>
      {trocarSenha && <TrocarSenha fechar={() => setTrocarSenha(false)} />}
    </div>
  );
}

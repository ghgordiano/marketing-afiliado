import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import Ofertas from "./paginas/Ofertas";
import Fila from "./paginas/Fila";
import Destinos from "./paginas/Destinos";
import Config from "./paginas/Config";
import Login from "./paginas/Login";

const ABAS = [
  ["ofertas", "Ofertas"], ["fila", "Fila de disparo"], ["destinos", "Grupos e canais"], ["config", "Configurações"],
] as const;
type Aba = (typeof ABAS)[number][0];

export default function App() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [aba, setAba] = useState<Aba>("ofertas");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (sessao === undefined) return null;
  if (!sessao) return <Login />;

  return (
    <div className="app">
      <header className="topo">
        <div className="marca"><span className="logo">MA</span> MARKETING AFILIADO</div>
        <nav>
          {ABAS.map(([k, r]) => (
            <button key={k} className={aba === k ? "ativa" : ""} onClick={() => setAba(k)}>{r}</button>
          ))}
        </nav>
        <button className="link" onClick={() => supabase.auth.signOut()}>Sair</button>
      </header>
      <main>
        {aba === "ofertas" && <Ofertas />}
        {aba === "fila" && <Fila />}
        {aba === "destinos" && <Destinos />}
        {aba === "config" && <Config />}
      </main>
    </div>
  );
}

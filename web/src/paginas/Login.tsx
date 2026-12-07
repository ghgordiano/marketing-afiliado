import Marca from "../Marca";
import { useState } from "react";
import { supabase } from "../supabase";

const URL_PAINEL = window.location.origin + window.location.pathname;

export default function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState<{ tipo: "erro" | "aviso"; texto: string } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [esqueci, setEsqueci] = useState(false);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true); setMsg(null);
    if (esqueci) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: URL_PAINEL });
      setMsg(error
        ? { tipo: "erro", texto: "Não foi possível enviar: " + error.message }
        : { tipo: "aviso", texto: "Se o e-mail estiver cadastrado, chegará um link em instantes (veja também o spam). Clique nele para criar a nova senha." });
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) setMsg({ tipo: "erro", texto: "E-mail ou senha inválidos." });
    }
    setCarregando(false);
  }

  return (
    <div className="login">
      <form onSubmit={entrar} className="cartao">
        <Marca />
        <p className="sub">Escolha as ofertas. O robô publica no WhatsApp.</p>
        <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
        {!esqueci && (
          <label>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" /></label>
        )}
        {msg && <p className={msg.tipo}>{msg.texto}</p>}
        <button className="primario" disabled={carregando}>
          {carregando ? "Aguarde…" : esqueci ? "Enviar link para criar nova senha" : "Entrar"}
        </button>
        <button type="button" className="link" onClick={() => { setEsqueci(!esqueci); setMsg(null); }}>
          {esqueci ? "Voltar para o login" : "Esqueci minha senha"}
        </button>
      </form>
    </div>
  );
}

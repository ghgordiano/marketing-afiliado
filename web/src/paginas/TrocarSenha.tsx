import { useState } from "react";
import { supabase } from "../supabase";

export default function TrocarSenha({ fechar }: { fechar: () => void }) {
  const [senha, setSenha] = useState("");
  const [conf, setConf] = useState("");
  const [msg, setMsg] = useState<{ tipo: "erro" | "aviso"; texto: string } | null>(null);
  const [ver, setVer] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (senha.length < 8) return setMsg({ tipo: "erro", texto: "Use pelo menos 8 caracteres." });
    if (senha !== conf) return setMsg({ tipo: "erro", texto: "As duas senhas não são iguais." });
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) setMsg({ tipo: "erro", texto: error.message });
    else { setMsg({ tipo: "aviso", texto: "Senha alterada! Use-a no próximo login." }); setTimeout(fechar, 1500); }
  }

  return (
    <div className="modal" onClick={fechar}>
      <form className="janela" style={{ width: "min(420px, 100%)" }} onClick={(e) => e.stopPropagation()} onSubmit={salvar}>
        <div className="barra"><h2>Definir nova senha</h2><button type="button" className="link" onClick={fechar}>Fechar ✕</button></div>
        <label>Nova senha<input type={ver ? "text" : "password"} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" required /></label>
        <label>Repita a nova senha<input type={ver ? "text" : "password"} value={conf} onChange={(e) => setConf(e.target.value)} autoComplete="new-password" required /></label>
        <label className="inline"><input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar senha</label>
        {msg && <p className={msg.tipo}>{msg.texto}</p>}
        <div className="acoes"><button className="primario">Salvar senha</button></div>
      </form>
    </div>
  );
}

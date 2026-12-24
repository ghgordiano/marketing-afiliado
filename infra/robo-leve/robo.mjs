// Robô leve do WhatsApp do TOP Ofertas 2K.
// Conecta no WhatsApp do número do projeto como "aparelho conectado" (igual ao WhatsApp Web), consulta a fila do
// sistema a cada minuto e envia as ofertas aprovadas. Não precisa de Docker, túnel nem porta aberta.
import fs from "node:fs";
import crypto from "node:crypto";
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from "baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";

const FILA = "https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/robo-fila";
const INTERVALO_MS = 60_000;

// chave do robô: criada na primeira vez e guardada em chave.txt (precisa ser salva no Supabase como ROBO_CHAVE)
if (!fs.existsSync("chave.txt")) {
  const chave = crypto.randomBytes(24).toString("hex");
  fs.writeFileSync("chave.txt", chave);
  console.log("\n=== PRIMEIRA VEZ ===");
  console.log("Salve esta chave no Supabase (Edge Functions -> Secrets) com o nome ROBO_CHAVE:");
  console.log("\n   " + chave + "\n");
  console.log("Nao cole essa chave em chats. Ela tambem fica no arquivo chave.txt desta pasta.\n");
}
const CHAVE = fs.readFileSync("chave.txt", "utf8").trim();
const hora = () => new Date().toLocaleTimeString("pt-BR");
const log = (...a) => console.log(`[${hora()}]`, ...a);

async function sistema(acao, dados = {}) {
  const r = await fetch(FILA, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-robo-chave": CHAVE },
    body: JSON.stringify({ acao, ...dados }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.erro ?? `sistema respondeu ${r.status}`);
  return j;
}

let sock = null, conectado = false, ocupado = false;

async function enviarGrupos() {
  try {
    const grupos = Object.values(await sock.groupFetchAllParticipating());
    const lista = grupos.map((g) => ({ jid: g.id, nome: g.subject, tipo: "grupo" }));
    await sistema("grupos", { grupos: lista });
    log(`Grupos enviados ao painel: ${lista.length}`);
  } catch (e) { log("Nao consegui listar os grupos:", e.message); }
}

/** Link de canal (whatsapp.com/channel/CODIGO) vira o ID interno do canal */
async function resolverDestino(jid) {
  const m = String(jid).match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)/);
  if (!m) return { jid, resolvido: null };
  const meta = await sock.newsletterMetadata("invite", m[1]);
  return { jid: meta.id, resolvido: meta.id };
}

async function ciclo() {
  if (!conectado || ocupado) return;
  ocupado = true;
  try {
    const r = await sistema("proxima");
    if (!r.item) return;
    const it = r.item;
    try {
      const { jid, resolvido } = await resolverDestino(it.jid);
      const msg = it.imagem_url ? { image: { url: it.imagem_url }, caption: it.texto } : { text: it.texto };
      await sock.sendMessage(jid, msg);
      await sistema("resultado", { id: it.id, ok: true, jid_resolvido: resolvido });
      log("Enviado:", it.texto.split("\n")[0].slice(0, 70));
    } catch (e) {
      await sistema("resultado", { id: it.id, ok: false, erro: e.message }).catch(() => {});
      log("Falhou o envio:", e.message);
    }
  } catch (e) {
    log("Fila:", e.message);
  } finally { ocupado = false; }
}

async function conectar() {
  const { state, saveCreds } = await useMultiFileAuthState("sessao");
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  sock = makeWASocket({ auth: state, version, logger: pino({ level: "silent" }), browser: Browsers.windows("Desktop"), markOnlineOnConnect: false });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log("\nEscaneie o QR Code com o WhatsApp do numero do projeto:");
      console.log("WhatsApp > Configuracoes > Dispositivos conectados > Conectar dispositivo\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      conectado = true;
      const numero = (sock.user?.id ?? "").split(":")[0].split("@")[0];
      log(`=== ROBO CONECTADO (${numero}) === Deixe esta janela aberta.`);
      await sistema("status", { conectado: true, numero }).catch((e) => log("Aviso ao sistema falhou:", e.message));
      await enviarGrupos();
    }
    if (connection === "close") {
      conectado = false;
      const codigo = lastDisconnect?.error?.output?.statusCode;
      const saiu = codigo === DisconnectReason.loggedOut;
      await sistema("status", { conectado: false, motivo: saiu ? "Desconectado pelo celular" : `Conexao caiu (${codigo ?? "?"})` }).catch(() => {});
      if (saiu) {
        log("O WhatsApp desconectou este aparelho. Apague a pasta 'sessao' e rode de novo para gerar outro QR Code.");
        process.exit(1);
      }
      log("Conexao caiu, reconectando em 5 segundos...");
      setTimeout(conectar, 5000);
    }
  });
}

await conectar();
setInterval(ciclo, INTERVALO_MS);
setInterval(() => conectado && enviarGrupos(), 6 * 3600_000); // atualiza a lista de grupos a cada 6 h
process.on("SIGINT", async () => { await sistema("status", { conectado: false, motivo: "Robô fechado no computador" }).catch(() => {}); process.exit(0); });

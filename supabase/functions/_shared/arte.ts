// Arte do post do Instagram: foto do produto num cartão branco, preço "de/por", selo de desconto e assinatura TOP Ofertas 2K.
// Saída: JPEG 1080x1350 (formato retrato 4:5, o que mais ocupa a tela no feed). O Instagram só aceita JPEG pela API.
import { Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts"; // versão Deno (WASM); a do npm tenta carregar binário nativo e falha no Supabase

const FONTE_FORTE = "https://fonts.gstatic.com/s/archivo/v25/k3k6o8UDI-1M0wlSV9XAw6lQkqWY8Q82sJaRE-NWIDdgffTTtDRp8A.ttf"; // Archivo 800
const FONTE_MEDIA = "https://fonts.gstatic.com/s/archivo/v25/k3k6o8UDI-1M0wlSV9XAw6lQkqWY8Q82sJaRE-NWIDdgffTTBjNp8A.ttf"; // Archivo 500

const W = 1080, H = 1350;
const NAVY = 0x0b1226ff, NAVY_2 = 0x16224aff, LARANJA = 0xff7a1aff, AMBAR = 0xffc247ff, BRANCO = 0xffffffff, CINZA = 0xaab4ccff, VERMELHO = 0xe5383bff;

export type DadosArte = { titulo: string; preco: number | null; preco_original: number | null; desconto_pct: number | null; foto: Uint8Array; loja?: string | null };

let fontes: Promise<[Uint8Array, Uint8Array]> | null = null;
function carregarFontes() {
  fontes ??= Promise.all([FONTE_FORTE, FONTE_MEDIA].map(async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer()))) as Promise<[Uint8Array, Uint8Array]>;
  return fontes;
}

const brl = (v: number) => "R$ " + v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Quebra o título em até `max` linhas que caibam na largura, com reticências no fim se sobrar texto */
async function linhas(titulo: string, fonte: Uint8Array, tam: number, largura: number, max: number): Promise<string[]> {
  const limpo = titulo.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/\s+/g, " ").trim();
  const palavras = limpo.split(" ");
  const out: string[] = [];
  let atual = "";
  const cabe = async (t: string) => (await Image.renderText(fonte, tam, t, BRANCO)).width <= largura;
  for (let i = 0; i < palavras.length; i++) {
    const tentativa = atual ? `${atual} ${palavras[i]}` : palavras[i];
    if (await cabe(tentativa)) { atual = tentativa; continue; }
    out.push(atual);
    atual = palavras[i];
    if (out.length === max) {
      let ultima = out[max - 1];
      while (ultima.length > 3 && !(await cabe(ultima + "…"))) ultima = ultima.slice(0, -1).trimEnd();
      out[max - 1] = ultima + "…";
      return out;
    }
  }
  if (atual) out.push(atual);
  return out.slice(0, max);
}

/** Retângulo de cantos arredondados (preenche pixel a pixel só nos cantos) */
function cartao(w: number, h: number, r: number, cor: number): Image {
  const img = new Image(w, h).fill(cor);
  for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) {
    const dentro = (r - x - 0.5) ** 2 + (r - y - 0.5) ** 2 <= r * r;
    if (!dentro) for (const [px, py] of [[x, y], [w - 1 - x, y], [x, h - 1 - y], [w - 1 - x, h - 1 - y]]) img.setPixelAt(px + 1, py + 1, 0x00000000);
  }
  return img;
}

function circulo(d: number, cor: number): Image {
  const img = new Image(d, d).fill(0x00000000);
  const r = d / 2;
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) if ((x + 0.5 - r) ** 2 + (y + 0.5 - r) ** 2 <= r * r) img.setPixelAt(x + 1, y + 1, cor);
  return img;
}

export async function gerarArte(d: DadosArte): Promise<Uint8Array> {
  const [forte, media] = await carregarFontes();
  const arte = new Image(W, H).fill(NAVY);

  // brilho laranja suave atrás do cartão (faixas de opacidade crescente)
  const brilho = circulo(1000, 0xff7a1a10);
  arte.composite(brilho, (W - 1000) / 2, -120);
  arte.composite(circulo(760, 0xff7a1a10), (W - 760) / 2, 0);

  // topo: marca
  const marca = await Image.renderText(forte, 46, "TOP OFERTAS", BRANCO);
  const dois = await Image.renderText(forte, 46, " 2K", LARANJA);
  const xm = (W - marca.width - dois.width) / 2;
  arte.composite(marca, xm, 48);
  arte.composite(dois, xm + marca.width, 48);

  // cartão branco com a foto do produto
  const CX = 90, CY = 130, CW = 900, CH = 760;
  arte.composite(cartao(CW, CH, 40, BRANCO), CX, CY);
  const foto = await Image.decode(d.foto) as Image;
  foto.contain(CW - 60, CH - 60);
  arte.composite(foto, CX + (CW - foto.width) / 2, CY + (CH - foto.height) / 2);

  // selo de desconto no canto do cartão
  const pct = Math.round(Number(d.desconto_pct ?? 0));
  if (pct >= 5) {
    const selo = circulo(200, VERMELHO);
    const t1 = await Image.renderText(forte, 64, `-${pct}%`, BRANCO);
    const t2 = await Image.renderText(forte, 26, "OFF", BRANCO);
    selo.composite(t1, (200 - t1.width) / 2, 46);
    selo.composite(t2, (200 - t2.width) / 2, 122);
    arte.composite(selo, CX + CW - 170, CY - 40);
  }

  // título (até 2 linhas)
  let y = CY + CH + 36;
  for (const l of await linhas(d.titulo, media, 42, W - 160, 2)) {
    const t = await Image.renderText(media, 42, l, BRANCO);
    arte.composite(t, 80, y);
    y += 52;
  }

  // preço: "de R$ X" riscado e "por R$ Y" grande em âmbar
  y += 14;
  const temDe = d.preco_original && d.preco && d.preco < d.preco_original;
  let xPor = 80;
  if (temDe) {
    const de = await Image.renderText(media, 36, `de ${brl(Number(d.preco_original))}`, CINZA);
    arte.composite(de, 80, y + 30);
    arte.composite(new Image(de.width - 50, 3).fill(CINZA), 80 + 50, y + 30 + Math.round(de.height * 0.55));
    xPor = 80 + de.width + 36;
  }
  if (d.preco) {
    const por = await Image.renderText(forte, 30, "por", AMBAR);
    const valor = await Image.renderText(forte, 92, brl(Number(d.preco)), AMBAR);
    const x0 = xPor;
    arte.composite(por, x0, y + 36);
    arte.composite(valor, x0 + por.width + 14, y);
  }

  // rodapé
  arte.composite(new Image(W, 96).fill(NAVY_2), 0, H - 96);
  const rod = await Image.renderText(forte, 34, "LINK NA BIO  •  CANAL NO WHATSAPP", BRANCO);
  arte.composite(rod, (W - rod.width) / 2, H - 96 + (96 - rod.height) / 2);
  arte.composite(new Image(W, 6).fill(LARANJA), 0, H - 96);

  return await arte.encodeJPEG(88);
}

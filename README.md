# MARKETING AFILIADO

Painel para garimpar ofertas da **Shopee, Mercado Livre e Amazon**, revisar o texto e mandar um robô
disparar no **WhatsApp** (grupos e/ou canais), com link de afiliado.

```
 Shopee Open API ──(a cada 2h)──▶ coletar-shopee ─┐
 Cadastro manual (ML / Amazon) ───────────────────┤
                                                  ▼
                              Supabase (ofertas, destinos, fila)
                                                  │ você revisa e aprova no painel
                                                  ▼
             pg_cron (1/min) ─▶ disparar ─▶ Evolution API ─▶ WhatsApp (grupo @g.us / canal @newsletter)
```

| Parte | Onde roda | Pasta |
|---|---|---|
| Painel (React + Vite) | GitHub Pages | `web/` |
| Banco, login, fila, agendamento | Supabase (Postgres + Auth + pg_cron) | `supabase/migrations/` |
| Coleta Shopee, texto com IA, disparo | Supabase Edge Functions | `supabase/functions/` |
| Conexão com o WhatsApp | Evolution API em uma VPS | (externo) |

## Passo a passo

### 1. Supabase
1. Crie o projeto (região `sa-east-1`, São Paulo).
2. Rode `supabase/migrations/001_schema.sql` (SQL Editor ou `supabase db push`).
3. **Authentication → Users → Add user**: crie seu usuário com senha. Depois, em **Authentication → Sign In / Providers**, desative *Allow new users to sign up*.
4. Libere seu e-mail no painel: `insert into app_admins (email) values ('seu@email.com');`
5. Publique as funções: `supabase functions deploy coletar-shopee disparar gerar-texto`
6. **Edge Functions → Secrets**:
   | Secret | De onde vem |
   |---|---|
   | `SHOPEE_APP_ID`, `SHOPEE_SECRET` | affiliate.shopee.com.br → Open API |
   | `EVOLUTION_URL`, `EVOLUTION_APIKEY`, `EVOLUTION_INSTANCIA` | sua instalação da Evolution API |
   | `ANTHROPIC_API_KEY` (opcional) | console.anthropic.com — botão “Reescrever com IA” |
7. Rode `002_cron.sql` (troque o ID do projeto nas URLs) e `003_seguranca.sql`. O segredo interno do robô é gerado sozinho no banco.

### 2. WhatsApp (Evolution API)
1. Use um **chip dedicado** (nunca o seu número pessoal), de preferência com WhatsApp Business.
2. Suba a Evolution API v2 numa VPS (Docker). Crie uma instância e leia o QR Code com o celular do chip.
3. Coloque o número como **admin** do grupo e do canal.
4. Pegue os IDs (`GET /group/fetchAllGroups/<instância>?getParticipants=false`) e cadastre-os na aba **Grupos e canais**.

### 3. Painel no GitHub Pages
1. Suba este repositório no GitHub.
2. (Opcional) **Settings → Secrets and variables → Actions → Variables**: `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` — sem elas, usa o projeto atual.
3. **Settings → Pages → Source: GitHub Actions**. O workflow publica a cada push em `main`.
4. Em Supabase → **Authentication → URL Configuration**, adicione a URL do Pages.

Rodar localmente: `cd web && cp .env.example .env.local` (preencha) e `npm install && npm run dev`.

## Como cada loja entra
- **Shopee** — busca diária automática (07h) pela Open API de afiliados: busca por palavras-chave, já vem com `offerLink` (link de afiliado), comissão e vendas.
- **Mercado Livre** — busca diária automática pela API oficial (precisa dos secrets `ML_CLIENT_ID` e `ML_CLIENT_SECRET`, de uma aplicação em developers.mercadolivre.com.br). O link de afiliado não tem API: na revisão, o painel copia o link do produto e abre o gerador; cole o link gerado no campo “Link de afiliado”.
- **Amazon** — manual: cole o link do produto e o painel acrescenta sua tag (`?tag=seunome-20`). Busca automática exige a **Creators API** (substituta da PA-API 5), liberada só depois de vendas qualificadas.

## Equipe de agentes
| Agente | Função | Quando |
|---|---|---|
| Garimpeiro | `coletar-shopee` e `coletar-mercadolivre` | todo dia às 7h |
| Curador | nota 0–100 + motivo, aprendendo com as decisões do diretor (`equipe`) | de hora em hora, 7h–22h |
| Redator | reescreve o texto das melhores ofertas sem inventar dados (`equipe`) | logo após o Curador |
| Revisor | barra produto repetido no mesmo destino (`disparar`) | a cada envio |
| Publicador | envia via Evolution API (`disparar`) | a cada minuto |
| Piloto automático | aprova sozinho as ofertas que passam nas regras (`equipe`) | só no modo automático |
| Gerente | relatório do dia (`gerente`) | 21h30 |

Os agentes com IA usam o secret `ANTHROPIC_API_KEY` (modelo em `ANTHROPIC_MODEL`, padrão `claude-opus-5-5`). Sem a chave, o Curador dá notas automáticas e o Redator fica parado.

## Regras do robô
- Envia 1 mensagem por vez, respeitando **intervalo**, **limite diário** e **janela de horário** (Configurações).
- 3 tentativas por envio; depois fica como **erro** na fila, com o motivo.
- “Enviar agora” ignora intervalo e janela.

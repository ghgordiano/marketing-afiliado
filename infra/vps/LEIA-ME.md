# Robô do WhatsApp na VPS (Evolution API)

1. Contrate uma VPS com **Ubuntu 24.04** (ex.: Hostinger KVM 1).
2. Abra o terminal da VPS (no painel da Hostinger: **Terminal do navegador**) e cole:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/ghgordiano/marketing-afiliado/main/infra/vps/instalar.sh | bash
   ```

3. Ao final aparecem 3 valores. Salve no Supabase (**Edge Functions → Secrets**):
   `EVOLUTION_URL`, `EVOLUTION_APIKEY`, `EVOLUTION_INSTANCIA`.
4. Abra o endereço `/manager` mostrado, entre com a chave e escaneie o QR Code com o
   **WhatsApp Business do número do projeto** (Configurações → Dispositivos conectados → Conectar dispositivo).

O que o script faz: instala o Docker, sobe a Evolution API (versão fixa), um banco Postgres, um Redis
e o Caddy (HTTPS automático com endereço `IP.sslip.io`), libera só SSH/HTTP/HTTPS no firewall e
cria a instância `topofertas`. Os dados ficam em `/opt/evolution/DADOS.txt` (só o root lê).

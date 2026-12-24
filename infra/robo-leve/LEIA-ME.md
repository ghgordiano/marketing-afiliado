# Robô leve do WhatsApp (Windows)

1. Instale o **Node.js LTS**: https://nodejs.org (Avançar até concluir).
2. Extraia esta pasta (ex.: `C:\robo-topofertas`) e dê dois cliques em **iniciar-robo.bat**.
3. Na primeira vez aparece a **chave do robô**: salve no Supabase como `ROBO_CHAVE` (Edge Functions → Secrets).
4. Escaneie o **QR Code** com o WhatsApp do número do projeto (Configurações → Dispositivos conectados → Conectar dispositivo).
5. Deixe a janela aberta e o computador sem suspender. O robô consulta a fila a cada minuto e envia as ofertas aprovadas.

Para desligar: feche a janela. A sessão fica salva na pasta `sessao` (não precisa escanear de novo).

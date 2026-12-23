# Robô do WhatsApp no computador (Windows)

Pré-requisito: **Docker Desktop** instalado e aberto (ícone da baleia verde).

1. Baixe esta pasta `infra/pc` para o computador (ex.: `C:\robo-topofertas`).
2. Clique com o botão direito em `iniciar-robo.ps1` → **Executar com o PowerShell**.
3. Na primeira vez aparece a **chave do robô**: salve no Supabase como `EVOLUTION_APIKEY` e aperte ENTER.
4. Abra `http://localhost:8080/manager`, entre com a chave, abra a instância `topofertas` e escaneie o QR Code
   com o WhatsApp do número do projeto (Configurações → Dispositivos conectados → Conectar dispositivo).
5. Deixe a janela aberta e o computador sem suspender. O script avisa o sistema do endereço sozinho, inclusive se o túnel cair.

Para desligar: feche a janela ou rode `parar-robo.ps1`.

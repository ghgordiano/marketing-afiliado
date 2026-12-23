# Liga o robô do WhatsApp neste computador e avisa o sistema MARKETING AFILIADO do endereço.
# Uso: clique com o botão direito no arquivo -> "Executar com o PowerShell" (deixe a janela aberta).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$SUPABASE = "https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/robo-registrar"
$INSTANCIA = "topofertas"

function Novo-Segredo([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)   # aleatorio seguro
  -join ($b | ForEach-Object { "{0:x2}" -f $_ })
}

# 1) primeira vez: cria as configurações e a chave do robô
if (-not (Test-Path ".env")) {
  $chave = Novo-Segredo 24; $senha = Novo-Segredo 16
@"
SERVER_URL=http://localhost:8080
AUTHENTICATION_API_KEY=$chave
DEL_INSTANCE=false
LANGUAGE=pt-BR
DATABASE_PROVIDER=postgresql
DATABASE_CONNECTION_URI=postgresql://evolution:$senha@postgres:5432/evolution?schema=evolution_api
DATABASE_SAVE_DATA_INSTANCE=true
DATABASE_SAVE_DATA_NEW_MESSAGE=false
DATABASE_SAVE_MESSAGE_UPDATE=false
DATABASE_SAVE_DATA_CONTACTS=false
DATABASE_SAVE_DATA_CHATS=false
CACHE_REDIS_ENABLED=true
CACHE_REDIS_URI=redis://redis:6379/6
CACHE_LOCAL_ENABLED=false
POSTGRES_DB=evolution
POSTGRES_USER=evolution
POSTGRES_PASSWORD=$senha
"@ | Set-Content -Encoding ascii ".env"
  Write-Host ""
  Write-Host "=== PRIMEIRA VEZ ===" -ForegroundColor Yellow
  Write-Host "Salve esta chave no Supabase (Edge Functions -> Secrets) com o nome EVOLUTION_APIKEY:" -ForegroundColor Yellow
  Write-Host $chave -ForegroundColor Cyan
  Write-Host "Nao cole essa chave em chats. Ela tambem fica no arquivo .env desta pasta." -ForegroundColor Yellow
  Read-Host "Depois de salvar no Supabase, aperte ENTER para continuar"
}
$chave = (Get-Content ".env" | Where-Object { $_ -like "AUTHENTICATION_API_KEY=*" }) -replace "AUTHENTICATION_API_KEY=", ""

# 2) Docker
try { docker info *> $null } catch { Write-Host "Abra o Docker Desktop, espere ficar verde e rode este arquivo de novo." -ForegroundColor Red; Read-Host "ENTER para sair"; exit 1 }
Write-Host ">> Ligando o robo (na primeira vez baixa uns 500 MB)..."
docker compose up -d

Write-Host ">> Esperando o robo responder..."
for ($i = 0; $i -lt 60; $i++) {
  try { Invoke-WebRequest "http://localhost:8080" -UseBasicParsing -TimeoutSec 3 *> $null; break } catch { Start-Sleep 3 }
}
try {
  Invoke-RestMethod -Method Post "http://localhost:8080/instance/create" -Headers @{ apikey = $chave } -ContentType "application/json" `
    -Body (@{ instanceName = $INSTANCIA; integration = "WHATSAPP-BAILEYS"; qrcode = $true } | ConvertTo-Json) *> $null
} catch { }  # ja existe

# 3) tunel da Cloudflare (gratis, sem abrir portas no roteador)
if (-not (Test-Path "cloudflared.exe")) {
  Write-Host ">> Baixando o cloudflared (oficial da Cloudflare)..."
  Invoke-WebRequest "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile "cloudflared.exe" -UseBasicParsing
}

function Abrir-Tunel {
  if (Test-Path "tunel.log") { Remove-Item "tunel.log" -Force }
  $p = Start-Process -FilePath ".\cloudflared.exe" -ArgumentList "tunnel","--no-autoupdate","--url","http://localhost:8080" `
        -RedirectStandardError "tunel.log" -WindowStyle Hidden -PassThru
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep 2
    $m = Select-String -Path "tunel.log" -Pattern "https://[a-z0-9-]+\.trycloudflare\.com" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { return @{ proc = $p; url = $m.Matches[0].Value } }
  }
  throw "O tunel nao abriu. Veja o arquivo tunel.log"
}

function Avisar-Sistema($url) {
  $r = Invoke-RestMethod -Method Post $SUPABASE -Headers @{ "x-robo-chave" = $chave } -ContentType "application/json" -Body (@{ url = $url } | ConvertTo-Json)
  if (-not $r.ok) { throw "O sistema recusou: $($r.erro)" }
}

$t = Abrir-Tunel
Start-Sleep 5
Avisar-Sistema $t.url
Write-Host ""
Write-Host "=== ROBO LIGADO ===" -ForegroundColor Green
Write-Host "Painel do robo (QR Code): http://localhost:8080/manager   (entre com a chave EVOLUTION_APIKEY)"
Write-Host "Deixe esta janela aberta e o computador sem suspender. Para desligar: feche a janela ou rode parar-robo.ps1"

# 4) vigia: se o tunel cair, abre outro e avisa o sistema de novo
while ($true) {
  Start-Sleep 60
  if ($t.proc.HasExited) {
    Write-Host ">> Tunel caiu, reabrindo..." -ForegroundColor Yellow
    try { $t = Abrir-Tunel; Start-Sleep 5; Avisar-Sistema $t.url; Write-Host ">> Reconectado." -ForegroundColor Green } catch { Write-Host $_ -ForegroundColor Red }
  }
}

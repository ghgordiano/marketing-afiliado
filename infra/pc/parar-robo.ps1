# Desliga o robô do WhatsApp neste computador e avisa o sistema.
Set-Location $PSScriptRoot
$chave = (Get-Content ".env" | Where-Object { $_ -like "AUTHENTICATION_API_KEY=*" }) -replace "AUTHENTICATION_API_KEY=", ""
try { Invoke-RestMethod -Method Post "https://lxajsbdloqmzrigeizxi.supabase.co/functions/v1/robo-registrar" -Headers @{ "x-robo-chave" = $chave } -ContentType "application/json" -Body '{"desligar":true}' | Out-Null } catch { }
Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
docker compose stop
Write-Host "Robo desligado."

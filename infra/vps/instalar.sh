#!/usr/bin/env bash
# Instala o robô do WhatsApp (Evolution API) numa VPS Ubuntu nova, com HTTPS automático.
# Uso (no terminal da VPS, como root):
#   curl -fsSL https://raw.githubusercontent.com/ghgordiano/marketing-afiliado/main/infra/vps/instalar.sh | bash
# Ao final, mostra os 3 valores para salvar nos secrets do Supabase.
set -euo pipefail

DIR=/opt/evolution
VERSAO=v2.3.8                     # versão fixa da Evolution API (evoapicloud/evolution-api)
INSTANCIA=topofertas

if [ -f "$DIR/.env" ]; then
  echo "Já instalado em $DIR. Para ver os dados de novo: cat $DIR/DADOS.txt"; exit 0
fi

echo ">> Atualizando o sistema e instalando o Docker…"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null
apt-get install -y ca-certificates curl openssl ufw >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null

IP=$(curl -fsS https://api.ipify.org)
DOMINIO="${IP//./-}.sslip.io"     # endereço com HTTPS sem precisar comprar domínio
CHAVE=$(openssl rand -hex 24)
SENHA_BD=$(openssl rand -hex 16)

mkdir -p "$DIR" && cd "$DIR"
cat > .env <<ENV
SERVER_URL=https://$DOMINIO
AUTHENTICATION_API_KEY=$CHAVE
DEL_INSTANCE=false
LANGUAGE=pt-BR
DATABASE_PROVIDER=postgresql
DATABASE_CONNECTION_URI=postgresql://evolution:$SENHA_BD@postgres:5432/evolution?schema=evolution_api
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
POSTGRES_PASSWORD=$SENHA_BD
ENV
chmod 600 .env

cat > docker-compose.yml <<YML
services:
  api:
    image: evoapicloud/evolution-api:$VERSAO
    restart: always
    env_file: .env
    depends_on: [postgres, redis]
    volumes: [instancias:/evolution/instances]
  postgres:
    image: postgres:15
    restart: always
    env_file: .env
    volumes: [bd:/var/lib/postgresql/data]
  redis:
    image: redis:7
    restart: always
    command: redis-server --appendonly yes
    volumes: [cache:/data]
  caddy:
    image: caddy:2
    restart: always
    ports: ["80:80", "443:443"]
    command: caddy reverse-proxy --from $DOMINIO --to api:8080
    volumes: [caddy:/data]
volumes: { instancias: {}, bd: {}, cache: {}, caddy: {} }
YML

echo ">> Liberando só SSH e HTTPS no firewall…"
ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw --force enable >/dev/null

echo ">> Subindo o robô (pode levar 1 a 2 minutos)…"
docker compose up -d >/dev/null

for i in $(seq 1 60); do
  curl -fsS "https://$DOMINIO" >/dev/null 2>&1 && break; sleep 5
done

echo ">> Criando a instância do WhatsApp \"$INSTANCIA\"…"
curl -fsS -X POST "https://$DOMINIO/instance/create" -H "apikey: $CHAVE" -H "Content-Type: application/json" \
  -d "{\"instanceName\":\"$INSTANCIA\",\"integration\":\"WHATSAPP-BAILEYS\",\"qrcode\":true}" >/dev/null || true

cat > DADOS.txt <<TXT
Salve estes 3 secrets no Supabase (Edge Functions -> Secrets):
  EVOLUTION_URL       = https://$DOMINIO
  EVOLUTION_APIKEY    = $CHAVE
  EVOLUTION_INSTANCIA = $INSTANCIA

Para conectar o WhatsApp (QR Code):
  1. Abra https://$DOMINIO/manager
  2. Entre com a chave acima (EVOLUTION_APIKEY)
  3. Abra a instância "$INSTANCIA" e escaneie o QR Code com o WhatsApp Business do número do projeto
     (WhatsApp Business -> Configurações -> Dispositivos conectados -> Conectar dispositivo)
TXT
chmod 600 DADOS.txt
echo; echo "================ PRONTO ================"; cat DADOS.txt
